// 6.0: hält Browser-Speicher (Spiegel, sofort und ohne Wartezeit) und Datenbank (maßgeblich, im Hintergrund) zusammen.
// Beim Start: 1. Ur-Sicherung einfrieren, bevor irgendetwas schreibt · 2. Datenbank öffnen, Ur-Sicherung auch dort ablegen · 3. Fassungen vergleichen: der
// neuere gültige Stand gewinnt, kaputte fallen auf die Sicherungen zurück · 4. erst danach lädt das Spiel. Beim Spielen: jede Änderung steht sofort im
// Spiegel, die Datenbank folgt gebündelt (Debounce) bzw. bei wichtigen Momenten sofort (`flush`). Ohne Datenbank (privates Fenster, gesperrt) läuft alles weiter.
import { isRecord } from '../core/sanitize';
import { SETTINGS_KEY } from '../core/settings';
import { browserStore, type KeyValueStore } from '../core/storage';
import { isLegacy10 } from '../core/save/legacy';
import type { SaveVault } from '../core/save/saveManager';
import { backupKey, goneKey, SLOTS, slotKey } from '../core/save/slotKeys';
import { headOf, IndexedDbAdapter, isNewer, RemoteSyncAdapter, type RemoteSession, type SaveDoc, type SaveHead } from './persistence';
import { freezeUr, SAFE_FORMAT, SAFE_IN_DB_KEY, SAFE_KEY, SafeVault, verifyUr, writeUr, type RollInfo, type RollReason, type UrBackup, type UrLocalState } from './safeBackup';
import { browserIdb, type DbFailure } from './sturmkroneDb';

/** So lange wartet eine Änderung auf weitere, bevor sie in die Datenbank geht – und höchstens so lange insgesamt (Millisekunden) */
const DEBOUNCE = 1200, MAX_WAIT = 6000;
/** Abstand der rollenden Sicherungen beim Spielen */
const ROLL_EVERY = 15 * 60_000;
/** Ein frisch begonnener Charakter braucht noch keine Sicherung (Spielzeit in Sekunden) */
const ROLL_MIN_PLAY = 60;

interface Pending { text: string; rev: number; updated: number }

/** Schreibt in den Browser-Speicher; ist er voll, weicht erst die Sicherung des Platzes, dann hält die Datenbank den Stand allein */
class MirrorStore implements KeyValueStore {
  private held = new Map<string, string>();
  /** Nach einer Wiederherstellung schreibt das laufende Spiel nichts mehr (die Seite lädt gleich neu) */
  sealed = false;
  constructor(private base: KeyValueStore, private safe: () => boolean) {}
  /** Stände, die nur in der Datenbank liegen, weil der Browser-Speicher voll ist */
  get overflow() { return this.held.size > 0; }
  getItem(k: string) { return this.held.get(k) ?? this.base.getItem(k); }
  removeItem(k: string) { this.held.delete(k); this.base.removeItem(k); }
  setItem(k: string, v: string) { if (!this.sealed) this.put(k, v); }
  /** Wie `setItem`, aber auch während einer Wiederherstellung (nur für diese Datei) */
  put(k: string, v: string) {
    try { this.base.setItem(k, v); this.held.delete(k); return; } catch (e) {
      const slot = SLOTS.find((s) => k === slotKey(s));
      if (slot === undefined) {
        // die Sicherung eines Platzes darf fehlen, alles andere meldet den Fehler weiter
        if (SLOTS.some((s) => k === backupKey(s))) { this.base.removeItem(k); return; }
        throw e;
      }
      this.base.removeItem(backupKey(slot));
      try { this.base.setItem(k, v); this.held.delete(k); return; } catch { /* auch ohne Sicherung kein Platz */ }
      if (!this.safe()) throw e;
      this.held.set(k, v);
    }
  }
}

export interface SaveStatus {
  /** Browser-Speicher: bleibt erhalten · voll · flüchtig (privates Fenster) */
  local: 'ok' | 'voll' | 'fluechtig';
  /** Datenbank: `null` = läuft, sonst der Grund, warum nicht */
  db: DbFailure | null;
  /** Wann die Datenbank zuletzt einen Stand übernommen hat (Wanduhr, 0 = in dieser Sitzung noch nicht) */
  dbAt: number;
  /** Liegt noch etwas, das nur im Browser-Speicher steht? */
  waiting: boolean;
  urLocal: UrLocalState;
  /** Liegt die Ur-Sicherung in der Datenbank? */
  urDb: boolean;
  /** Abgleich mit einem Server eingerichtet und angemeldet? */
  remote: boolean;
}

export interface SaveSystemOptions {
  store: KeyValueStore;
  persistent: boolean;
  factory: IDBFactory | null;
  version: string;
  remote?: RemoteSyncAdapter;
  /** Zeitlimit beim Öffnen der Datenbank (ms) */
  timeoutMs?: number;
  dbName?: string;
  now?: () => number;
}

const parseSave = (text: string | null): Record<string, unknown> | null => {
  if (text === null) return null;
  try { const d: unknown = JSON.parse(text); return isRecord(d) && (typeof d.version === 'number' || isLegacy10(d)) ? d : null; } catch { return null; }
};

export class SaveSystem implements SaveVault {
  readonly store: MirrorStore;
  readonly db: IndexedDbAdapter;
  readonly vault: SafeVault;
  readonly remote: RemoteSyncAdapter;
  /** Ein anderes Fenster hat in den gerade gespielten Platz geschrieben (höchstens einmal je Sitzung und Platz) */
  onForeign: ((slot: number) => void) | null = null;

  private ur: { state: UrLocalState; backup: UrBackup | null };
  private urDb = false;
  private floors = new Map<number, number>();
  private dirty = new Map<number, Pending>();
  private gone = new Map<number, number>();
  private rolls: { slot: number; text: string; reason: RollReason }[] = [];
  private rolledAt = new Map<number, number>();
  private foreignSeen = new Set<number>();
  private settingsDirty = false;
  private booted = false;
  private failure: DbFailure | null = null;
  private dbAt = 0;
  private work: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private since = 0;
  private now: () => number;

  constructor(private o: SaveSystemOptions) {
    this.now = o.now ?? Date.now;
    // Zuallererst, ohne Wartezeit: was jetzt im Browser-Speicher liegt, wird eingefroren
    try { this.ur = freezeUr(o.store, o.version, this.now()); } catch { this.ur = { state: 'leer', backup: null }; }
    this.db = new IndexedDbAdapter(o.factory, o.dbName, o.timeoutMs);
    this.vault = new SafeVault(this.db);
    this.store = new MirrorStore(o.store, () => this.db.active);
    this.remote = o.remote ?? new RemoteSyncAdapter(null);
  }

  /** Dauerhaft speicherbar (Browser-Speicher oder Datenbank)? */
  get persistent() { return this.o.persistent || this.db.active; }

  // ---------- Start ----------

  /** Vor dem Laden des Spiels: Datenbank öffnen, Ur-Sicherung ablegen, Fassungen vergleichen. Wirft nie. */
  boot(): Promise<void> { return this.queue(() => this.connect(true)); }

  /** Reiht einen Schritt ein: alle Datenbank-Arbeiten laufen nacheinander, keine wirft nach außen */
  private queue(job: () => Promise<void>): Promise<void> {
    return (this.work = this.work.then(job).catch(() => { this.failure = this.db.failure ?? 'fehler'; }));
  }

  /** `adopt`: das Spiel hat noch nichts geladen – neuere Stände aus der Datenbank dürfen in den Spiegel */
  private async connect(adopt: boolean) {
    if (this.booted) return;
    if (!(await this.db.open())) { this.failure = this.db.failure; return; }
    this.failure = null;
    await this.placeUr();
    await this.reconcile(adopt);
    this.booted = true;
    if (this.dirty.size || this.settingsDirty) this.schedule();
  }

  private async placeUr() {
    if (this.ur.backup) await this.vault.keepUr(this.ur.backup);
    let list = await this.vault.urs();
    if (this.ur.state === 'voll' && !this.ur.backup && !list.length) {
      // der Merker zeigt auf eine Datenbank, die es nicht mehr gibt: neu einfrieren
      this.o.store.removeItem(SAFE_IN_DB_KEY);
      this.ur = freezeUr(this.o.store, this.o.version, this.now());
      if (this.ur.backup) { await this.vault.keepUr(this.ur.backup); list = await this.vault.urs(); }
    }
    this.urDb = list.length > 0;
    if (!this.urDb) return;
    if (this.ur.state === 'voll') { try { this.o.store.setItem(SAFE_IN_DB_KEY, list[0].sum); } catch { /* wirklich voll */ } }
    // fehlt die Kopie im Browser-Speicher oder ist sie beschädigt, kommt sie aus der Datenbank zurück
    if ((this.ur.state === 'leer' || this.ur.state === 'defekt') && this.o.store.getItem(SAFE_IN_DB_KEY) === null) {
      const damaged = this.ur.state === 'defekt' ? this.o.store.getItem(SAFE_KEY) : null;
      if (writeUr(this.o.store, list[0])) this.ur = { state: 'da', backup: list[0] };
      else if (damaged !== null) { try { this.o.store.setItem(SAFE_KEY, damaged); } catch { /* die Datenbank trägt sie */ } }
    }
  }

  private async reconcile(adopt: boolean) {
    const heads = new Map((await this.db.heads()).map((h) => [h.slot, h]));
    for (const slot of SLOTS) {
      const text = this.store.getItem(slotKey(slot)), mine = parseSave(text), m = mine ? headOf(slot, mine) : null;
      let d = heads.get(slot);
      const gone = this.readGone(slot);
      if (gone !== null) {
        if (!d || d.rev > gone || await this.db.remove(slot, gone)) this.store.removeItem(goneKey(slot));
        if (d && d.rev <= gone) d = undefined;
      }
      this.raise(slot, Math.max(gone ?? 0, d?.rev ?? 0, m?.rev ?? 0));
      if (d && (!m || isNewer(d, m))) await this.fromDb(slot, d, text, mine, adopt);
      else if (m && text !== null && (!d || isNewer(m, d))) this.mark(slot, { text, rev: m.rev, updated: m.updated });
      else if (!m && text !== null && adopt && !parseSave(this.store.getItem(backupKey(slot)))) await this.fromRolls(slot);
    }
    await this.syncSettings(adopt);
  }

  /** Die Datenbank kennt einen neueren Stand als der Spiegel (oder der Spiegel fehlt bzw. ist kaputt) */
  private async fromDb(slot: number, d: SaveHead, text: string | null, mine: Record<string, unknown> | null, adopt: boolean) {
    const r = await this.db.load(slot);
    if (!r.ok) {
      if (r.reason !== 'defekt') return;
      // Datenbank-Fassung beschädigt: der Spiegel gilt und überschreibt sie; fehlt er, helfen die Sicherungen
      if (mine && text !== null) this.reissue(slot, text, d.rev);
      else if (adopt && !parseSave(this.store.getItem(backupKey(slot)))) await this.fromRolls(slot);
      return;
    }
    const doc = JSON.stringify(r.doc.save);
    if (adopt) {
      // die unterlegene Fassung bleibt als Sicherung, wenn sie ein anderer Charakter ist oder später gespielt wurde (Fenster mit alter Spielversion)
      if (mine && text !== null) {
        if (createdOf(mine) !== createdOf(r.doc.save) || headOf(slot, mine).updated > d.updated) await this.vault.roll(slot, text, 'abgleich', this.now());
        this.store.put(backupKey(slot), text);
      }
      this.store.put(slotKey(slot), doc);
    } else if (mine && text !== null) {
      // zu spät zum Übernehmen (das Spiel läuft schon mit dem Spiegel): Fassung der Datenbank aufheben, der Spiegel wird die neuere
      await this.vault.roll(slot, doc, 'abgleich', this.now());
      this.reissue(slot, this.store.getItem(slotKey(slot)) ?? text, d.rev);
    }
  }

  private async fromRolls(slot: number) {
    const t = await this.vault.newest(slot);
    if (t !== null) this.reissue(slot, t, this.floor(slot));
  }

  private async syncSettings(adopt: boolean) {
    const text = this.o.store.getItem(SETTINGS_KEY);
    if (text !== null && isRecordText(text)) { await this.db.saveSettings(text, this.now()); this.settingsDirty = false; return; }
    const kept = adopt ? await this.db.loadSettings() : null;
    if (kept !== null) this.store.put(SETTINGS_KEY, kept);
  }

  /** Denselben Stand unter einer höheren Revision neu ausgeben (Spiegel und Datenbank) */
  private reissue(slot: number, text: string, floor: number): boolean {
    const d = parseSave(text);
    if (!d) return false;
    const rev = Math.max(floor, this.floor(slot), headOf(slot, d).rev) + 1;
    // ein Stand aus 1.0 hat noch keine Kopfdaten – er wird erst beim Laden umgewandelt und bleibt, wie er ist
    const old10: boolean = isLegacy10(d);
    const out = old10 ? text : JSON.stringify({ ...d, meta: { ...(isRecord(d.meta) ? d.meta : {}), rev } });
    this.store.put(slotKey(slot), out);
    this.raise(slot, rev);
    if (!old10) this.mark(slot, { text: out, rev, updated: headOf(slot, d).updated });
    return true;
  }

  private readGone(slot: number): number | null {
    const t = this.store.getItem(goneKey(slot));
    return t === null ? null : Math.max(0, Math.floor(Number(t)) || 0);
  }

  private raise(slot: number, rev: number) { this.floors.set(slot, Math.max(this.floor(slot), rev)); }

  // ---------- Anschluss des Spielstand-Verwalters ----------

  floor(slot: number): number { return this.floors.get(slot) ?? this.readGone(slot) ?? 0; }

  wrote(slot: number, text: string, rev: number, updated: number) {
    if (this.store.sealed) return;
    this.raise(slot, rev);
    this.mark(slot, { text, rev, updated });
  }

  opened(slot: number, text: string) { this.wantRoll(slot, text, 'start'); }

  foreign(slot: number, text: string) {
    if (this.store.sealed || this.foreignSeen.has(slot)) return;
    this.foreignSeen.add(slot);
    this.wantRoll(slot, text, 'fenster');
    this.onForeign?.(slot);
  }

  removed(slot: number, rev: number, text: string | null) {
    this.dirty.delete(slot);
    this.raise(slot, rev);
    this.gone.set(slot, rev);
    if (text !== null) this.wantRoll(slot, text, 'geloescht');
    void this.flush();
  }

  /** Die Einstellungen haben sich geändert (sie stehen schon im Spiegel) */
  settingsChanged() { if (this.store.sealed) return; this.settingsDirty = true; this.schedule(); }

  private wantRoll(slot: number, text: string, reason: RollReason) {
    const d = parseSave(text), m = d && isRecord(d.meta) ? d.meta : null;
    if (d && !isLegacy10(d) && !(typeof m?.playTime === 'number' && m.playTime >= ROLL_MIN_PLAY)) return;
    this.rolls.push({ slot, text, reason });
    this.rolledAt.set(slot, this.now());
    this.schedule();
  }

  private mark(slot: number, p: Pending) { this.gone.delete(slot); this.dirty.set(slot, p); this.schedule(); }

  // ---------- Schreiben ----------

  private schedule() {
    const t = this.now();
    if (this.timer !== null) clearTimeout(this.timer); else this.since = t;
    const wait = Math.max(0, Math.min(DEBOUNCE, this.since + MAX_WAIT - t));
    this.timer = setTimeout(() => {
      this.timer = null;
      // in einer Lücke zwischen zwei Bildern, damit das Zerlegen nie ein Bild kostet
      const idle = (globalThis as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => void }).requestIdleCallback;
      if (idle) idle(() => { void this.flush(); }, { timeout: 1500 }); else void this.flush();
    }, wait);
  }

  /** Alles Wartende jetzt in die Datenbank. `true` = nichts steht mehr aus. */
  async flush(): Promise<boolean> {
    if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
    await this.queue(() => this.drain());
    return this.failure === null && !this.dirty.size;
  }

  private async drain() {
    if (!this.booted) {
      // Datenbank beim Start nicht bereit: später noch einmal versuchen, nur nicht, wenn es sie hier gar nicht gibt
      if (this.failure === 'fehlt') return;
      await this.connect(false);
      if (!this.booted) return;
    }
    for (const r of this.rolls.splice(0)) await this.vault.roll(r.slot, r.text, r.reason, this.now());
    for (const [slot, rev] of [...this.gone]) if (await this.db.remove(slot, rev)) { this.gone.delete(slot); this.store.removeItem(goneKey(slot)); void this.remote.remove(slot, rev); }
    for (const [slot, p] of [...this.dirty]) {
      const save = parseSave(p.text);
      if (!save || isLegacy10(save)) { this.dirty.delete(slot); continue; }
      const doc: SaveDoc = { slot, rev: p.rev, updated: p.updated, save };
      const r = await this.db.save(doc);
      if (r.ok) {
        this.failure = null;
        this.dbAt = this.now();
        if (this.dirty.get(slot) === p) this.dirty.delete(slot);
        void this.remote.save(doc);
        if (this.now() - (this.rolledAt.get(slot) ?? 0) >= ROLL_EVERY) this.wantRoll(slot, p.text, this.rolledAt.has(slot) ? 'zeit' : 'start');
      } else if (r.reason === 'veraltet') {
        if (this.dirty.get(slot) === p) this.dirty.delete(slot);
        await this.outdated(slot, p, r.rev ?? p.rev);
      } else if (r.reason !== 'ruht' && r.reason !== 'offline') this.failure = r.reason;
    }
    if (this.settingsDirty) {
      this.settingsDirty = false;
      const t = this.o.store.getItem(SETTINGS_KEY);
      if (t !== null) await this.db.saveSettings(t, this.now());
    }
  }

  /** In der Datenbank steht schon etwas Neueres: ist der Spiegel noch unserer, wird er mit höherer Revision neu ausgegeben, sonst war ein anderes Fenster schneller */
  private async outdated(slot: number, p: Pending, rev: number) {
    this.raise(slot, rev);
    if (this.store.getItem(slotKey(slot)) !== p.text) return;
    const other = await this.db.load(slot);
    if (other.ok) await this.vault.roll(slot, JSON.stringify(other.doc.save), 'abgleich', this.now());
    this.reissue(slot, p.text, rev);
  }

  // ---------- Sicherungen für die Oberfläche ----------

  status(): SaveStatus {
    return {
      local: !this.o.persistent ? 'fluechtig' : this.store.overflow ? 'voll' : 'ok',
      db: this.failure ?? (this.booted ? null : 'wartet'),
      dbAt: this.dbAt, waiting: this.dirty.size > 0, urLocal: this.ur.state, urDb: this.urDb, remote: this.remote.active,
    };
  }

  /** Alle Ur-Sicherungen (Datenbank, sonst Browser-Speicher), die älteste zuerst */
  async urBackups(): Promise<UrBackup[]> {
    const list = await this.vault.urs().catch((): UrBackup[] => []);
    const mine = this.ur.backup;
    return mine && !list.some((b) => b.sum === mine.sum) ? [...list, mine].sort((a, b) => a.at - b.at) : list;
  }

  rollBackups(): Promise<RollInfo[]> { return this.vault.rolls().catch((): RollInfo[] => []); }
  rollText(id: string): Promise<string | null> { return this.vault.rollText(id).catch(() => null); }

  /** Ist diese Datei eine exportierte Notfall-Sicherung? `null` = nein, `'defekt'` = ja, aber beschädigt oder verändert */
  static readUrFile(text: string): UrBackup | 'defekt' | null {
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { return null; }
    return isRecord(raw) && raw.format === SAFE_FORMAT ? verifyUr(raw) ?? 'defekt' : null;
  }

  /** Vor dem Überschreiben eines Platzes (Import): den jetzigen Stand sichern */
  async secure(slot: number, reason: RollReason = 'import'): Promise<void> {
    const t = this.store.getItem(slotKey(slot));
    if (t !== null) await this.queue(async () => { await this.connect(false); if (this.booted) await this.vault.roll(slot, t, reason, this.now()); });
  }

  /**
   * Ur-Sicherung zurückholen: jeder gesicherte Platz bekommt seinen Stand von damals (Inhalt unverändert, nur mit neuer Revision, damit er als der neueste
   * gilt), dazu die Einstellungen. Was jetzt dort liegt, wird vorher gesichert; Plätze, die es damals nicht gab, bleiben unberührt.
   */
  async restoreUr(b: UrBackup): Promise<number[]> {
    const done: number[] = [];
    this.store.sealed = true;
    try {
      for (const slot of SLOTS) {
        const text = [b.items[slotKey(slot)], b.items[backupKey(slot)]].find((t) => t !== undefined && parseSave(t));
        if (text !== undefined && await this.putBack(slot, text)) done.push(slot);
      }
      const settings = b.items[SETTINGS_KEY];
      if (done.length && settings !== undefined && isRecordText(settings)) { this.store.put(SETTINGS_KEY, settings); this.settingsDirty = true; }
      await this.flush();
    } finally { if (!done.length) this.store.sealed = false; }
    return done;
  }

  /** Rollende Sicherung in ihren Platz zurückholen (der jetzige Stand wird vorher gesichert) */
  async restoreRoll(id: string): Promise<number | null> {
    const info = (await this.rollBackups()).find((r) => r.id === id), text = info ? await this.rollText(id) : null;
    if (!info || text === null) return null;
    this.store.sealed = true;
    let ok = false;
    try { ok = await this.putBack(info.slot, text); if (ok) await this.flush(); } finally { if (!ok) this.store.sealed = false; }
    return ok ? info.slot : null;
  }

  private async putBack(slot: number, text: string): Promise<boolean> {
    if (!parseSave(text)) return false;
    const now = this.store.getItem(slotKey(slot));
    if (now !== null) {
      await this.secure(slot, 'zurueck');
      if (parseSave(now)) this.store.put(backupKey(slot), now);
    }
    return this.reissue(slot, text, this.floor(slot));
  }

  // ---------- Abgleich mit einem Server (ruht ohne Adresse und Anmeldung) ----------

  /**
   * Nach der Anmeldung im Hauptmenü: neuere Stände des Servers übernehmen (die eigenen werden vorher gesichert), eigene neuere hochladen.
   * Liefert die übernommenen Plätze.
   */
  async signIn(session: RemoteSession | null): Promise<number[]> {
    this.remote.signIn(session);
    if (!this.remote.active) return [];
    const taken: number[] = [];
    let heads: SaveHead[];
    try { heads = await this.remote.heads(); } catch { return taken; }
    for (const slot of SLOTS) {
      const text = this.store.getItem(slotKey(slot)), mine = parseSave(text), h = heads.find((x) => x.slot === slot);
      if (h && (!mine || isNewer(h, headOf(slot, mine)))) {
        const r = await this.remote.load(slot);
        if (!r.ok || !parseSave(JSON.stringify(r.doc.save))) continue;
        if (text !== null) { await this.secure(slot, 'abgleich'); if (mine) this.store.put(backupKey(slot), text); }
        const doc = JSON.stringify(r.doc.save);
        this.store.put(slotKey(slot), doc);
        this.wrote(slot, doc, r.doc.rev, r.doc.updated);
        taken.push(slot);
      } else if (mine && !isLegacy10(mine)) { const m = headOf(slot, mine); if (!h || isNewer(m, h)) void this.remote.save({ ...m, save: mine }); }
    }
    await this.flush();
    return taken;
  }

  /** Stand eines anderen Geräts bzw. ein ersetzter Stand: in die Sicherungen, damit nichts verloren geht */
  keepRemote(doc: SaveDoc) {
    this.raise(doc.slot, doc.rev);
    this.wantRoll(doc.slot, JSON.stringify(doc.save), 'abgleich');
  }
}

const createdOf = (d: Record<string, unknown>) => (isRecord(d.meta) ? d.meta.created : undefined);
const isRecordText = (t: string) => { try { return isRecord(JSON.parse(t)); } catch { return false; } };

/**
 * Den Browser bitten, die Daten des Spiels bei Platznot nicht von selbst zu räumen. Chrome, Edge und Safari entscheiden still; Firefox würde mitten im
 * Ladebildschirm nachfragen – dort bleibt es bei der Voreinstellung.
 */
export function keepStorage() {
  try {
    if (/Firefox/i.test(navigator.userAgent) || !navigator.storage?.persist) return;
    void navigator.storage.persisted().then((on) => on || navigator.storage.persist()).catch(() => { /* nur eine Bitte */ });
  } catch { /* nur eine Bitte */ }
}

let system: SaveSystem | null = null;

/** Die eine Speicher-Schicht der Seite. Der erste Aufruf friert die Ur-Sicherung ein – er steht ganz am Anfang von `main.ts`. */
export function saveSystem(): SaveSystem {
  if (system) return system;
  const { store, persistent } = browserStore();
  const remote = RemoteSyncAdapter.fromEnv(import.meta.env as Record<string, unknown> | undefined, { onNewer: (d) => system?.keepRemote(d), onReplaced: (d) => system?.keepRemote(d) });
  return (system = new SaveSystem({ store, persistent, factory: browserIdb(), version: __APP_VERSION__, remote }));
}
