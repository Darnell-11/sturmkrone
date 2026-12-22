// 6.0: Wohin Spielstände dauerhaft geschrieben werden. `PersistenceAdapter` ist die gemeinsame Schnittstelle: `IndexedDbAdapter` (Datenbank im Browser, immer
// aktiv) und `RemoteSyncAdapter` (Abgleich mit einem Server für den späteren Mehrspieler-Betrieb – ruht, solange weder Adresse noch Anmeldung da sind).
// Jeder Stand trägt eine Revision: der höhere gültige Stand gewinnt, ein älterer überschreibt nie einen neueren.
import { isRecord } from '../core/sanitize';
import { joinSave, SAVE_STORES, splitSave, type SavePart, type SaveParts, type SaveStoreName } from './saveParts';
import { sha256 } from './sha256';
import { asDbError, ask, SturmkroneDb, type DbFailure } from './sturmkroneDb';

export interface SaveHead { slot: number; rev: number; updated: number }
export interface SaveDoc extends SaveHead { save: Record<string, unknown> }
export type SaveOutcome = { ok: true; rev: number } | { ok: false; reason: DbFailure | 'veraltet' | 'ruht' | 'offline'; rev?: number };
export type LoadOutcome = { ok: true; doc: SaveDoc } | { ok: false; reason: 'leer' | 'defekt' | DbFailure | 'ruht' | 'offline' };

export interface PersistenceAdapter {
  readonly kind: 'indexeddb' | 'remote';
  readonly active: boolean;
  /** Bereit machen; false = steht nicht zur Verfügung (das Spiel läuft trotzdem) */
  open(): Promise<boolean>;
  heads(): Promise<SaveHead[]>;
  load(slot: number): Promise<LoadOutcome>;
  save(doc: SaveDoc): Promise<SaveOutcome>;
  /** Stand löschen, sofern er nicht neuer ist als `rev` */
  remove(slot: number, rev: number): Promise<boolean>;
  /** Alles Wartende jetzt übertragen */
  flush(): Promise<void>;
  close(): void;
}

/** a neuer als b? Erst zählt die Revision, bei Gleichstand (Stände älterer Spielversionen zählen sie nicht weiter) der Zeitpunkt. */
export const isNewer = (a: SaveHead, b: SaveHead) => a.rev !== b.rev ? a.rev > b.rev : a.updated > b.updated;

/** Revision und Zeitpunkt aus einem rohen Stand */
export function headOf(slot: number, save: unknown): SaveHead {
  const m = isRecord(save) && isRecord(save.meta) ? save.meta : {};
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return { slot, rev: Math.max(0, Math.floor(n(m.rev))), updated: n(m.updated) };
}

// ---------- Datenbank im Browser ----------

interface PartRecord { id: string; slot: number; rev: number; updated: number; sum: string; data: SavePart }
interface ProfileRecord extends PartRecord { sums: Record<SaveStoreName, string>; name: string; saveVersion: number }

export const slotId = (slot: number) => `slot:${slot}`;
const SETTINGS_ID = 'settings';

export class IndexedDbAdapter implements PersistenceAdapter {
  readonly kind = 'indexeddb' as const;
  private db: SturmkroneDb | null = null;
  private opening: Promise<SturmkroneDb> | null = null;
  /** Warum die Datenbank nicht zur Verfügung steht (null = sie steht) */
  failure: DbFailure | null = null;

  constructor(private factory: IDBFactory | null, private name?: string, private timeoutMs = 4000) {}

  get active() { return !!this.db && !this.db.isClosed; }

  async open(): Promise<boolean> {
    try { await this.conn(); return true; } catch { return false; }
  }

  /** Offene Verbindung (nach einem Schema-Wechsel in einem anderen Tab wird neu geöffnet) */
  conn(): Promise<SturmkroneDb> {
    if (this.db && !this.db.isClosed) return Promise.resolve(this.db);
    return (this.opening ??= SturmkroneDb.open(this.factory, this.name, this.timeoutMs).then(
      (d) => { this.db = d; this.failure = null; return d; },
      (e) => { this.failure = asDbError(e).reason; throw e; },
    ).finally(() => { this.opening = null; }));
  }

  /** Einmal neu verbinden, falls der Browser die Verbindung verloren hat (Handy im Hintergrund, Schema-Wechsel) */
  async use<T>(body: (db: SturmkroneDb) => Promise<T>): Promise<T> {
    const d = await this.conn();
    try { return await body(d); } catch (e) {
      if (!d.isClosed) throw e;
      return body(await this.conn());
    }
  }

  async heads(): Promise<SaveHead[]> {
    const all = await this.use((d) => d.run(['profiles'], 'readonly', async (s) => (await ask(s('profiles').getAll())) as ProfileRecord[]));
    return all.filter((r) => r.id.startsWith('slot:')).map(({ slot, rev, updated }) => ({ slot, rev, updated }));
  }

  async load(slot: number): Promise<LoadOutcome> {
    try {
      const recs = await this.use((d) => d.run(SAVE_STORES, 'readonly', (s) => Promise.all(SAVE_STORES.map((n) => ask(s(n).get(slotId(slot))) as Promise<PartRecord | undefined>))));
      const head = recs[0] as ProfileRecord | undefined;
      if (!head) return { ok: false, reason: recs.some(Boolean) ? 'defekt' : 'leer' };
      const parts = {} as SaveParts;
      for (let i = 0; i < SAVE_STORES.length; i++) {
        const r = recs[i], n = SAVE_STORES[i];
        // jeder Bereich muss da sein, zur selben Revision gehören und zu seiner Prüfsumme passen
        if (!r || !isRecord(r.data) || r.rev !== head.rev || r.sum !== head.sums?.[n] || sha256(JSON.stringify(r.data)) !== r.sum) return { ok: false, reason: 'defekt' };
        parts[n] = r.data;
      }
      return { ok: true, doc: { slot, rev: head.rev, updated: head.updated, save: joinSave(parts) } };
    } catch (e) { return { ok: false, reason: asDbError(e).reason }; }
  }

  async save(doc: SaveDoc): Promise<SaveOutcome> {
    const parts = splitSave(doc.save);
    const sums = {} as Record<SaveStoreName, string>;
    for (const n of SAVE_STORES) sums[n] = sha256(JSON.stringify(parts[n]));
    const { slot, rev, updated } = doc, id = slotId(slot);
    const p = isRecord(doc.save.player) ? doc.save.player : {};
    try {
      return await this.use((d) => d.run<SaveOutcome>(SAVE_STORES, 'readwrite', async (s) => {
        const old = (await ask(s('profiles').get(id))) as ProfileRecord | undefined;
        if (old && isNewer(old, doc)) return { ok: false, reason: 'veraltet', rev: old.rev };
        const profile: ProfileRecord = { id, slot, rev, updated, sum: sums.profiles, data: parts.profiles, sums, name: String(p.name ?? ''), saveVersion: Number(doc.save.version) || 0 };
        await Promise.all(SAVE_STORES.map((n) => ask(s(n).put(n === 'profiles' ? profile : { id, slot, rev, updated, sum: sums[n], data: parts[n] } satisfies PartRecord))));
        return { ok: true, rev };
      }));
    } catch (e) { return { ok: false, reason: asDbError(e).reason }; }
  }

  async remove(slot: number, rev: number): Promise<boolean> {
    try {
      return await this.use((d) => d.run(SAVE_STORES, 'readwrite', async (s) => {
        const old = (await ask(s('profiles').get(slotId(slot)))) as ProfileRecord | undefined;
        if (old && old.rev > rev) return false;
        await Promise.all(SAVE_STORES.map((n) => ask(s(n).delete(slotId(slot)))));
        return true;
      }));
    } catch { return false; }
  }

  /** Einstellungen des Geräts (Klang, Grafik, HUD, Tasten) als Text, wie sie im Browser-Speicher stehen */
  async saveSettings(text: string, updated: number): Promise<boolean> {
    try { await this.use((d) => d.run(['profiles'], 'readwrite', (s) => ask(s('profiles').put({ id: SETTINGS_ID, updated, sum: sha256(text), text })))); return true; } catch { return false; }
  }

  async loadSettings(): Promise<string | null> {
    try {
      const r = (await this.use((d) => d.run(['profiles'], 'readonly', (s) => ask(s('profiles').get(SETTINGS_ID))))) as { text?: string; sum?: string } | undefined;
      return r && typeof r.text === 'string' && sha256(r.text) === r.sum ? r.text : null;
    } catch { return null; }
  }

  async flush() { /* jeder Aufruf von `save` wartet schon auf die abgeschlossene Transaktion */ }
  close() { this.db?.close(); this.db = null; }
}

// ---------- Abgleich mit einem Server ----------

export interface RemoteConfig { url: string; key: string }
/** Wer angemeldet ist; das Spiel hält nur den kurzlebigen Schein im Arbeitsspeicher, nie im Spielstand */
export interface RemoteSession { player: string; token: string }

/**
 * Adresse und öffentlicher Schlüssel kommen allein aus der Umgebung beim Bauen (`VITE_SYNC_URL`, `VITE_SYNC_PUBLIC_KEY`), nie aus dem Code.
 * Ohne beide Angaben oder mit einer unverschlüsselten Adresse (außer auf dem eigenen Rechner) bleibt der Abgleich aus.
 */
export function remoteConfig(env: Record<string, unknown> | undefined): RemoteConfig | null {
  const url = typeof env?.VITE_SYNC_URL === 'string' ? env.VITE_SYNC_URL.trim().replace(/\/+$/, '') : '';
  const key = typeof env?.VITE_SYNC_PUBLIC_KEY === 'string' ? env.VITE_SYNC_PUBLIC_KEY.trim() : '';
  if (!url || !key) return null;
  try {
    const u = new URL(url);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    return u.protocol === 'https:' || (local && u.protocol === 'http:') ? { url, key } : null;
  } catch { return null; }
}

export type PushReply = { state: 'ok'; rev: number } | { state: 'konflikt'; doc: SaveDoc };
/** Was der Server können muss. Fehler werden geworfen (`offline` = später noch einmal). */
export interface RemoteTransport {
  heads(s: RemoteSession): Promise<SaveHead[]>;
  pull(s: RemoteSession, slot: number): Promise<SaveDoc | null>;
  /** `base` = Revision, auf der dieser Stand aufbaut; trägt der Server eine andere, antwortet er mit seinem Stand (`konflikt`) */
  push(s: RemoteSession, doc: SaveDoc, base: number): Promise<PushReply>;
  remove(s: RemoteSession, slot: number, rev: number): Promise<void>;
}

const cleanHead = (v: unknown): SaveHead | null =>
  isRecord(v) && Number.isInteger(v.slot) && Number.isInteger(v.rev) && v.rev >= 0 && typeof v.updated === 'number' && Number.isFinite(v.updated) ? { slot: v.slot, rev: v.rev, updated: v.updated } : null;
const cleanDoc = (v: unknown): SaveDoc | null => {
  const h = cleanHead(v);
  return h && isRecord((v as SaveDoc).save) ? { ...h, save: (v as SaveDoc).save } : null;
};

/**
 * Übertragung über HTTP (passt auf eine kleine Server-Funktion vor jeder Datenbank): `GET /saves` → Köpfe, `GET /saves/:platz` → Stand (404 = keiner),
 * `PUT /saves/:platz` mit `If-Match: <Revision>` → `{ rev }` oder 409 mit dem Stand des Servers, `DELETE /saves/:platz?rev=`.
 */
export class HttpTransport implements RemoteTransport {
  constructor(private cfg: RemoteConfig, private fetcher: typeof fetch = (...a) => fetch(...a)) {}

  private async call(s: RemoteSession, path: string, init: RequestInit = {}): Promise<Response> {
    const r = await this.fetcher(`${this.cfg.url}/saves${path}`, {
      ...init,
      headers: { apikey: this.cfg.key, authorization: `Bearer ${s.token}`, 'content-type': 'application/json', ...(init.headers as Record<string, string> | undefined) },
    });
    if (!r.ok && r.status !== 404 && r.status !== 409) throw new Error(`Server antwortet mit ${r.status}`);
    return r;
  }

  async heads(s: RemoteSession) {
    const r = await this.call(s, '');
    const list: unknown = r.ok ? await r.json() : [];
    return Array.isArray(list) ? list.map(cleanHead).filter((h): h is SaveHead => !!h) : [];
  }

  async pull(s: RemoteSession, slot: number) {
    const r = await this.call(s, `/${slot}`);
    return r.ok ? cleanDoc(await r.json()) : null;
  }

  async push(s: RemoteSession, doc: SaveDoc, base: number): Promise<PushReply> {
    const r = await this.call(s, `/${doc.slot}`, { method: 'PUT', headers: { 'if-match': String(base) }, body: JSON.stringify(doc) });
    const body: unknown = await r.json();
    if (r.status === 409) {
      const other = cleanDoc(body);
      if (!other) throw new Error('Konflikt ohne lesbaren Stand');
      return { state: 'konflikt', doc: other };
    }
    if (!r.ok) throw new Error(`Server antwortet mit ${r.status}`);
    return { state: 'ok', rev: isRecord(body) && Number.isInteger(body.rev) ? body.rev : doc.rev };
  }

  async remove(s: RemoteSession, slot: number, rev: number) { await this.call(s, `/${slot}?rev=${rev}`, { method: 'DELETE' }); }
}

export interface RemoteHooks {
  /** Der Server hat einen neueren Stand (anderes Gerät) – der eigene wurde nicht übertragen */
  onNewer?(doc: SaveDoc): void;
  /** Dieser Stand wurde durch einen neueren ersetzt; bitte aufheben, damit nichts verloren geht */
  onReplaced?(doc: SaveDoc): void;
  /** Wecker (Tests setzen eine eigene Uhr ein) */
  later?(fn: () => void, ms: number): void;
}

interface Waiting { doc: SaveDoc | null; rev: number; tries: number }
const RETRY_MIN = 2_000, RETRY_MAX = 5 * 60_000;

/**
 * Abgleich mit Warteschlange: je Platz wartet höchstens der jüngste Stand (ältere werden zusammengefasst), gesendet wird nacheinander. Ohne Netz
 * bleibt die Schlange stehen und versucht es mit wachsendem Abstand erneut. Bei einem Konflikt gewinnt der neuere Stand; der unterlegene geht an
 * `onReplaced` bzw. `onNewer` und landet dort in den Sicherungen.
 */
export class RemoteSyncAdapter implements PersistenceAdapter {
  readonly kind = 'remote' as const;
  private session: RemoteSession | null = null;
  private queue = new Map<number, Waiting>();
  /** Zuletzt vom Server bestätigte Revision je Platz */
  private base = new Map<number, number>();
  private pumping: Promise<void> | null = null;
  private timer = false;

  constructor(private transport: RemoteTransport | null, private hooks: RemoteHooks = {}) {}

  static fromEnv(env: Record<string, unknown> | undefined, hooks?: RemoteHooks): RemoteSyncAdapter {
    const cfg = remoteConfig(env);
    return new RemoteSyncAdapter(cfg ? new HttpTransport(cfg) : null, hooks);
  }

  get configured() { return !!this.transport; }
  get active() { return !!this.transport && !!this.session; }
  /** Plätze, deren Stand noch übertragen werden muss */
  get waiting(): number[] { return [...this.queue.keys()]; }

  /** Anmeldung setzen (null = abmelden: die Schlange bleibt stehen, nichts wird gesendet) */
  signIn(session: RemoteSession | null) {
    if (session?.player !== this.session?.player) this.base.clear();
    this.session = session;
    if (this.active) void this.flush();
  }

  async open(): Promise<boolean> { return this.active; }

  async heads(): Promise<SaveHead[]> {
    if (!this.active) return [];
    const list = await this.transport!.heads(this.session!);
    for (const h of list) this.base.set(h.slot, h.rev);
    return list;
  }

  async load(slot: number): Promise<LoadOutcome> {
    if (!this.active) return { ok: false, reason: 'ruht' };
    try {
      const doc = await this.transport!.pull(this.session!, slot);
      if (!doc) return { ok: false, reason: 'leer' };
      this.base.set(slot, doc.rev);
      return { ok: true, doc };
    } catch { return { ok: false, reason: 'offline' }; }
  }

  /** Reiht den Stand ein; übertragen wird im Hintergrund (`flush` wartet darauf) */
  async save(doc: SaveDoc): Promise<SaveOutcome> {
    if (!this.transport) return { ok: false, reason: 'ruht' };
    const w = this.queue.get(doc.slot);
    if (w?.doc && isNewer(w.doc, doc)) return { ok: false, reason: 'veraltet', rev: w.doc.rev };
    this.queue.set(doc.slot, { doc, rev: doc.rev, tries: 0 });
    if (!this.active) return { ok: false, reason: 'ruht' };
    void this.flush();
    return { ok: true, rev: doc.rev };
  }

  async remove(slot: number, rev: number): Promise<boolean> {
    if (!this.transport) return false;
    this.queue.set(slot, { doc: null, rev, tries: 0 });
    if (this.active) void this.flush();
    return this.active;
  }

  flush(): Promise<void> {
    if (!this.active) return Promise.resolve();
    return (this.pumping ??= this.pump().finally(() => { this.pumping = null; }));
  }

  private async pump() {
    while (this.active && this.queue.size) {
      const [slot, w] = this.queue.entries().next().value as [number, Waiting];
      const s = this.session!, t = this.transport!;
      try {
        if (!w.doc) await t.remove(s, slot, w.rev);
        else {
          const r = await t.push(s, w.doc, this.base.get(slot) ?? 0);
          if (r.state === 'ok') this.base.set(slot, r.rev);
          else {
            this.base.set(slot, r.doc.rev);
            if (!isNewer(w.doc, r.doc)) this.hooks.onNewer?.(r.doc);
            else {
              // der eigene Stand ist neuer: den des Servers aufheben und auf dessen Revision aufbauend noch einmal senden
              this.hooks.onReplaced?.(r.doc);
              if (this.queue.get(slot) === w) {
                if (++w.tries < 6) continue;
                throw new Error('Konflikt löst sich nicht');
              }
            }
          }
        }
        // inzwischen kann ein jüngerer Stand eingereiht sein: der bleibt in der Schlange
        if (this.queue.get(slot) === w) this.queue.delete(slot);
      } catch {
        this.retry(++w.tries);
        return;
      }
    }
  }

  private retry(tries: number) {
    if (this.timer) return;
    this.timer = true;
    const ms = Math.min(RETRY_MAX, RETRY_MIN * 2 ** Math.min(10, tries - 1));
    (this.hooks.later ?? ((fn, wait) => { setTimeout(fn, wait); }))(() => { this.timer = false; void this.flush(); }, ms);
  }

  close() { this.session = null; }
}
