// 6.0: Datenbank, Ur-Sicherung, Sicherungen, Abgleich, Import/Export und Server-Abgleich (src/db, src/core/save/saveManager.ts)
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { MemoryStore, type KeyValueStore } from '../src/core/storage';
import { SETTINGS_KEY } from '../src/core/settings';
import { SaveManager } from '../src/core/save/saveManager';
import { backupKey, goneKey, SLOTS, slotKey } from '../src/core/save/slotKeys';
import { createSave, SAVE_VERSION, type SaveData } from '../src/core/save/types';
import { sha256 } from '../src/db/sha256';
import { joinSave, PART_PATHS, SAVE_STORES, splitSave } from '../src/db/saveParts';
import { DB_NAME, DB_SCHEMA, DB_STORES, SturmkroneDb } from '../src/db/sturmkroneDb';
import { headOf, HttpTransport, IndexedDbAdapter, isNewer, remoteConfig, RemoteSyncAdapter, type RemoteSession, type RemoteTransport, type SaveDoc, type SaveHead } from '../src/db/persistence';
import { freezeUr, SAFE_IN_DB_KEY, SAFE_KEY, SafeVault, urSum, verifyUr } from '../src/db/safeBackup';
import { SaveSystem } from '../src/db/saveSystem';
import { safeDataHtml, urCharacters, urVersionText } from '../src/ui/safeDataScreen';

const V = '6.0.0-test';
const T0 = Date.UTC(2026, 11, 22, 3, 0, 0);
type Any = Record<string, any>;

/** Reicher, „gespielter“ Stand mit Werten in allen Bereichen */
function played(name = 'Kira', gold = 4711): SaveData {
  const s = createSave(name, 'pirat', '5.0a-4', T0) as SaveData & Any;
  s.player.gold = gold;
  s.player.level = 42;
  s.meta.playTime = 7200;
  (s as Any).armada ??= {};
  (s as Any).armada.expeditions = [{ id: 'x1', ship: 'a', endsAt: T0 + 3_600_000, startedAt: T0 - 60_000 }];
  (s as Any).armada.logs = [{ at: T0, shipName: 'Möwe' }];
  (s as Any).zukunft = { feld: [1, { tief: true }] };
  (s as Any).progress.unbekannt = { a: null };
  return s;
}

/** Stand, wie ihn 5.0a-4 (Version 29) schrieb: ohne Revision, mit eigenwilliger Formatierung */
function old29(name = 'Kira'): string {
  const s = played(name) as Any;
  s.version = 29;
  return JSON.stringify(s, null, 1);
}

class TinyStore extends MemoryStore {
  constructor(public limit: number) { super(); }
  size = new Map<string, number>();
  override setItem(k: string, v: string) {
    const rest = [...this.size].reduce((n, [key, len]) => (key === k ? n : n + len), 0);
    if (rest + v.length > this.limit) throw Object.assign(new Error('voll'), { name: 'QuotaExceededError' });
    super.setItem(k, v); this.size.set(k, v.length);
  }
  override removeItem(k: string) { super.removeItem(k); this.size.delete(k); }
}

function sys(store: KeyValueStore, factory: IDBFactory | null, clock = { t: T0 }) {
  return new SaveSystem({ store, persistent: true, factory, version: V, now: () => clock.t, timeoutMs: 300 });
}
const play = async (store: KeyValueStore, factory: IDBFactory | null, clock = { t: T0 }) => {
  const s = sys(store, factory, clock);
  await s.boot();
  return { s, m: new SaveManager(s.store, V, s), clock };
};

describe('Prüfsumme', () => {
  it('stimmt mit SHA-256 überein (leer, Umlaute, Emojis, Blockgrenzen, lang)', () => {
    for (const t of ['', 'abc', 'Käpt’n Ärger 🏴‍☠️', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(63), 'x'.repeat(64), 'x'.repeat(65), 'ü'.repeat(4099), JSON.stringify(played())]) {
      expect(sha256(t)).toBe(createHash('sha256').update(t, 'utf8').digest('hex'));
    }
  });
});

describe('Aufteilung auf die Bereiche', () => {
  it('setzt jeden Stand verlustfrei wieder zusammen – auch unbekannte Felder und einen ganz neuen Stand', () => {
    for (const s of [played(), createSave('Neu', 'marine', V), { version: 1, player: { name: 'Karg' } }, {}]) {
      const plain = JSON.parse(JSON.stringify(s)) as Record<string, unknown>;
      const before = JSON.stringify(plain);
      const parts = splitSave(plain);
      expect(joinSave(JSON.parse(JSON.stringify(parts)))).toEqual(plain);
      expect(JSON.stringify(plain)).toBe(before);
    }
  });

  it('legt Gold, Welt, Flotte, Expeditionen und Geschichte in ihre Bereiche, nichts doppelt', () => {
    const p = splitSave(JSON.parse(JSON.stringify(played())));
    expect(p.inventoryAndLoot['player.gold']).toBe(4711);
    expect((p.profiles.player as Any).gold).toBeUndefined();
    expect(p.worldState.world).toBeTruthy();
    expect(p.crewAndFleet.ship).toBeTruthy();
    expect((p.expeditions['armada.expeditions'] as Any[])[0].endsAt).toBe(T0 + 3_600_000);
    expect(p.storyAndRaids.progress).toBeTruthy();
    expect(p.profiles.zukunft).toEqual({ feld: [1, { tief: true }] });
    const all = Object.values(PART_PATHS).flat();
    expect(new Set(all).size).toBe(all.length);
  });

  it('übersteht 300 zufällige Stände', () => {
    let seed = 7;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const val = (d: number): unknown => { const x = r(); return x < 0.2 ? null : x < 0.4 ? Math.floor(r() * 1e6) : x < 0.55 ? 't' + r() : x < 0.65 ? r() < 0.5 : d <= 0 ? 0 : x < 0.8 ? Array.from({ length: Math.floor(r() * 4) }, () => val(d - 1)) : obj(d - 1); };
    const keys = ['player', 'gold', 'progress', 'economy', 'world', 'roster', 'letters', 'ship', 'cosmetics', 'armada', 'expeditions', 'logs', 'meta', 'x'];
    const obj = (d: number): Any => Object.fromEntries(keys.filter(() => r() < 0.45).map((k) => [k, val(d)]));
    for (let i = 0; i < 300; i++) { const s = obj(3); expect(joinSave(splitSave(s))).toEqual(s); }
  });
});

describe('Datenbank', () => {
  it('heißt SturmkroneDB, Schema 6, mit allen sieben Bereichen', async () => {
    const d = await SturmkroneDb.open(new IDBFactory());
    expect(DB_NAME).toBe('SturmkroneDB');
    expect(d.schema).toBe(DB_SCHEMA);
    expect(DB_SCHEMA).toBe(6);
    expect(Object.keys(DB_STORES).sort()).toEqual(['crewAndFleet', 'expeditions', 'inventoryAndLoot', 'profiles', 'safeBackups', 'storyAndRaids', 'worldState']);
    d.close();
  });

  it('ein Fehler mitten im Vorgang lässt alles, wie es war', async () => {
    const d = await SturmkroneDb.open(new IDBFactory());
    await expect(d.run(['profiles', 'worldState'], 'readwrite', (s) => { s('profiles').put({ id: 'a' }); s('worldState').put({ id: 'a' }); throw new Error('Strom weg'); })).rejects.toThrow('Strom weg');
    expect(await d.run(['profiles'], 'readonly', (s) => new Promise((r) => { const q = s('profiles').count(); q.onsuccess = () => r(q.result); }))).toBe(0);
    d.close();
  });

  it('gibt die Verbindung frei, wenn ein anderes Fenster sie braucht, und verbindet sich danach neu', async () => {
    const f = new IDBFactory(), a = new IndexedDbAdapter(f);
    expect(await a.save({ slot: 1, rev: 1, updated: T0, save: played() as Any })).toEqual({ ok: true, rev: 1 });
    await new Promise<void>((ok, bad) => { const q = f.open(DB_NAME, DB_SCHEMA + 1); q.onsuccess = () => { q.result.close(); ok(); }; q.onerror = () => bad(q.error); q.onblocked = () => bad(new Error('blockiert')); });
    // danach trägt die Datenbank ein höheres Schema: das Spiel arbeitet damit weiter
    const r = await a.load(1);
    expect(r.ok && r.doc.rev).toBe(1);
  });

  it('meldet fehlende, gesperrte und hängende Datenbanken statt abzustürzen', async () => {
    const none = new IndexedDbAdapter(null);
    expect(await none.open()).toBe(false);
    expect(none.failure).toBe('fehlt');
    const denied = new IndexedDbAdapter({ open() { throw Object.assign(new Error('nein'), { name: 'SecurityError' }); } } as unknown as IDBFactory);
    expect(await denied.open()).toBe(false);
    expect(denied.failure).toBe('gesperrt');
    const hang = new IndexedDbAdapter({ open: () => ({}) } as unknown as IDBFactory, undefined, 20);
    expect(await hang.open()).toBe(false);
    expect(hang.failure).toBe('zeit');
  });
});

describe('IndexedDbAdapter', () => {
  it('speichert, lädt tief gleich, lehnt ältere Stände ab und löscht', async () => {
    const a = new IndexedDbAdapter(new IDBFactory()), save = JSON.parse(JSON.stringify(played())) as Any;
    expect((await a.load(1)).ok).toBe(false);
    await a.save({ slot: 1, rev: 5, updated: T0, save });
    const r = await a.load(1);
    expect(r.ok && r.doc.save).toEqual(save);
    expect(await a.save({ slot: 1, rev: 4, updated: T0 + 9e6, save })).toEqual({ ok: false, reason: 'veraltet', rev: 5 });
    expect(await a.heads()).toEqual([{ slot: 1, rev: 5, updated: T0 }]);
    expect(await a.remove(1, 4)).toBe(false);
    expect(await a.remove(1, 5)).toBe(true);
    expect(await a.load(1)).toEqual({ ok: false, reason: 'leer' });
  });

  it('erkennt einen beschädigten Bereich an der Prüfsumme', async () => {
    const f = new IDBFactory(), a = new IndexedDbAdapter(f);
    await a.save({ slot: 2, rev: 1, updated: T0, save: played() as Any });
    await (await a.conn()).run(['inventoryAndLoot'], 'readwrite', (s) => { const st = s('inventoryAndLoot'), q = st.get('slot:2'); q.onsuccess = () => { q.result.data['player.gold'] = 9e9; st.put(q.result); }; });
    expect(await a.load(2)).toEqual({ ok: false, reason: 'defekt' });
  });

  it('merkt sich die Einstellungen', async () => {
    const a = new IndexedDbAdapter(new IDBFactory());
    expect(await a.loadSettings()).toBeNull();
    await a.saveSettings('{"volume":1}', T0);
    expect(await a.loadSettings()).toBe('{"volume":1}');
    expect(await a.heads()).toEqual([]);
  });
});

describe('Ur-Sicherung', () => {
  it('friert alles Zeichen für Zeichen ein und wird nie überschrieben', () => {
    const st = new MemoryStore(), raw = old29();
    st.setItem(slotKey(1), raw); st.setItem(backupKey(1), '{kaputt'); st.setItem(SETTINGS_KEY, '{"fov":1}');
    const r = freezeUr(st, V, T0);
    expect(r.state).toBe('neu');
    expect(r.backup!.items).toEqual({ [slotKey(1)]: raw, [backupKey(1)]: '{kaputt', [SETTINGS_KEY]: '{"fov":1}' });
    expect(r.backup!.entries.find((e) => e.key === slotKey(1))).toMatchObject({ slot: 1, saveVersion: 29, gameVersion: '5.0a-4', name: 'Kira', level: 42 });
    const kept = st.getItem(SAFE_KEY);
    st.setItem(slotKey(1), '{}');
    expect(freezeUr(st, V, T0 + 1).state).toBe('da');
    expect(st.getItem(SAFE_KEY)).toBe(kept);
    expect(verifyUr(JSON.parse(kept!))!.sum).toBe(urSum(r.backup!.items));
  });

  it('nennt ehrlich die vorgefundene Version (auch 5.0b)', () => {
    const st = new MemoryStore(), s = played() as Any;
    s.meta.gameVersion = '5.0b';
    st.setItem(slotKey(2), JSON.stringify(s));
    const b = freezeUr(st, V, T0).backup!;
    expect(urVersionText(b)).toBe('5.0b');
    expect(urCharacters(b)).toBe('Kira (Platz 2, Stufe 42)');
  });

  it('entsteht nicht ohne alten Stand – auch nicht aus einem Stand, den 6.0 selbst geschrieben hat', () => {
    const st = new MemoryStore();
    expect(freezeUr(st, V).state).toBe('leer');
    st.setItem(SETTINGS_KEY, '{}');
    expect(freezeUr(st, V).state).toBe('leer');
    new SaveManager(st, V).save(1, createSave('Neu', 'pirat', V));
    expect(freezeUr(st, V).state).toBe('leer');
  });

  it('läuft vor jeder Migration: Browser-Speicher und Datenbank tragen denselben Originaltext', async () => {
    const st = new MemoryStore(), f = new IDBFactory(), raw = old29();
    st.setItem(slotKey(1), raw);
    const { s, m } = await play(st, f);
    const d = m.load(1).data!;
    expect(d.version).toBe(SAVE_VERSION);
    m.claim(1); m.save(1, d); await s.flush();
    expect(JSON.parse(st.getItem(slotKey(1))!).version).toBe(SAVE_VERSION);
    expect(JSON.parse(st.getItem(SAFE_KEY)!).items[slotKey(1)]).toBe(raw);
    expect((await s.vault.urs()).map((b) => b.items[slotKey(1)])).toEqual([raw]);
    expect(s.status()).toMatchObject({ db: null, urLocal: 'neu', urDb: true });
  });

  it('überlebt Löschen aller Plätze, geleerten Browser-Speicher und weitere Starts', async () => {
    const st = new MemoryStore(), f = new IDBFactory(), raw = old29();
    st.setItem(slotKey(1), raw);
    const a = await play(st, f);
    for (const x of SLOTS) a.m.delete(x);
    await a.s.flush();
    const sum = (await a.s.urBackups())[0].sum;
    const empty = new MemoryStore();
    const b = await play(empty, f);
    expect((await b.s.urBackups()).map((x) => x.sum)).toEqual([sum]);
    expect(verifyUr(JSON.parse(empty.getItem(SAFE_KEY)!))!.items[slotKey(1)]).toBe(raw);
  });

  it('eine zweite echte Sicherung kommt neben die erste, nie an ihre Stelle', async () => {
    const db = new IndexedDbAdapter(new IDBFactory()), v = new SafeVault(db);
    const mk = (n: string, at: number) => { const st = new MemoryStore(); st.setItem(slotKey(1), old29(n)); return freezeUr(st, V, at).backup!; };
    const a = mk('Erste', T0), b = mk('Zweite', T0 + 5);
    await v.keepUr(a); await v.keepUr(b); await v.keepUr(a);
    expect((await v.urs()).map((x) => urCharacters(x))).toEqual(['Erste (Platz 1, Stufe 42)', 'Zweite (Platz 1, Stufe 42)']);
  });

  it('ohne Platz im Browser-Speicher trägt sie die Datenbank – und bleibt beim nächsten Start dieselbe', async () => {
    const raw = old29(), st = new TinyStore(raw.length + 900), f = new IDBFactory();
    st.setItem(slotKey(1), raw);
    const a = await play(st, f);
    expect(a.s.status()).toMatchObject({ urLocal: 'voll', urDb: true });
    expect(st.getItem(SAFE_KEY)).toBeNull();
    expect(st.getItem(SAFE_IN_DB_KEY)).toBe((await a.s.urBackups())[0].sum);
    const b = await play(st, f);
    expect((await b.s.urBackups()).map((x) => x.items[slotKey(1)])).toEqual([raw]);
    expect(safeDataHtml(b.s.status(), await b.s.urBackups(), [], true)).toContain('vollständig in der Datenbank');
  });

  it('eine beschädigte Kopie im Browser-Speicher heilt aus der Datenbank', async () => {
    const st = new MemoryStore(), f = new IDBFactory();
    st.setItem(slotKey(1), old29());
    await play(st, f);
    const good = st.getItem(SAFE_KEY)!;
    st.setItem(SAFE_KEY, good.replace('4711', '9999'));
    await play(st, f);
    expect(st.getItem(SAFE_KEY)).toBe(good);
  });

  it('der Code kennt keinen Weg, sie zu löschen', () => {
    const src = readFileSync('src/db/safeBackup.ts', 'utf8');
    // gelöscht wird nur, was als rollende Sicherung (`kind === 'roll'`) gelesen wurde
    expect(src.match(/\.delete\(/g)).toHaveLength(1);
    expect(src).toContain("filter((r) => r.kind === 'roll')");
    expect(src).not.toContain('.clear(');
  });
});

describe('Rollende Sicherungen', () => {
  it('hält je Platz die letzten drei und legt Gleiches nicht doppelt ab', async () => {
    const v = new SafeVault(new IndexedDbAdapter(new IDBFactory()));
    for (let i = 1; i <= 5; i++) await v.roll(1, JSON.stringify(played('K', i)), 'zeit', T0 + i);
    await v.roll(1, JSON.stringify(played('K', 5)), 'zeit', T0 + 9);
    await v.roll(2, JSON.stringify(played('L', 1)), 'start', T0);
    const list = await v.rolls();
    expect(list.filter((r) => r.slot === 1).map((r) => r.at - T0)).toEqual([5, 4, 3]);
    expect(list.filter((r) => r.slot === 2)).toHaveLength(1);
    expect(JSON.parse((await v.newest(1))!).player.gold).toBe(5);
    expect(await v.roll(1, 'kein json', 'zeit')).toBe(false);
  });

  it('entsteht beim Betreten der Welt und danach alle 15 Minuten', async () => {
    const st = new MemoryStore(), f = new IDBFactory();
    st.setItem(slotKey(1), old29());
    const { s, m, clock } = await play(st, f);
    const d = m.load(1).data!;
    m.claim(1); await s.flush();
    expect((await s.rollBackups()).map((r) => r.reason)).toEqual(['start']);
    clock.t += 5 * 60_000; d.player.gold++; m.save(1, d); await s.flush(); await s.flush();
    expect(await s.rollBackups()).toHaveLength(1);
    clock.t += 11 * 60_000; d.player.gold++; m.save(1, d); await s.flush(); await s.flush();
    expect((await s.rollBackups()).map((r) => r.reason)).toEqual(['zeit', 'start']);
  });
});

describe('Abgleich beim Start', () => {
  it('lädt nach geleertem Browser-Speicher alles aus der Datenbank – samt Expeditionen und Einstellungen', async () => {
    const st = new MemoryStore(), f = new IDBFactory();
    st.setItem(slotKey(3), old29()); st.setItem(SETTINGS_KEY, '{"textScale":1.3}');
    const a = await play(st, f);
    const d = a.m.load(3).data!;
    a.m.claim(3); a.m.save(3, d); await a.s.flush();
    const want = a.m.load(3).data!;
    const empty = new MemoryStore();
    const b = await play(empty, f, { t: T0 + 3 * 86_400_000 });
    const got = b.m.load(3).data as SaveData & Any;
    expect(got).toEqual(want);
    expect(got.armada?.expeditions ?? got.armada).toEqual((want as Any).armada?.expeditions ?? (want as Any).armada);
    expect(empty.getItem(SETTINGS_KEY)).toBe('{"textScale":1.3}');
  });

  it('der neuere Stand gewinnt in beide Richtungen', async () => {
    const st = new MemoryStore(), f = new IDBFactory();
    const a = await play(st, f);
    const d = played('Kira', 1);
    a.m.save(1, d); await a.s.flush();
    const older = st.getItem(slotKey(1))!;
    d.player.gold = 2; a.m.save(1, d); await a.s.flush();
    // Browser-Speicher auf älterem Stand (z. B. aus einer Gerätesicherung)
    st.setItem(slotKey(1), older);
    const b = await play(st, f);
    expect(b.m.load(1).data!.player.gold).toBe(2);
    // Fenster schnell geschlossen: der Spiegel ist weiter als die Datenbank
    const e = b.m.load(1).data!; e.player.gold = 3; b.m.save(1, e);
    const c = await play(st, f);
    await c.s.flush();
    const r = await c.s.db.load(1);
    expect(r.ok && (r.doc.save as Any).player.gold).toBe(3);
  });

  it('kaputter Spiegel: Datenbank, sonst Platz-Sicherung, sonst rollende Sicherung', async () => {
    const st = new MemoryStore(), f = new IDBFactory();
    const a = await play(st, f);
    const d = played('Kira', 10);
    a.m.save(1, d); await a.s.flush();
    await a.s.vault.roll(1, st.getItem(slotKey(1))!, 'zeit', T0);
    st.setItem(slotKey(1), '{"halb'); st.removeItem(backupKey(1));
    expect((await play(st, f)).m.load(1).data!.player.gold).toBe(10);
    // beide Fassungen kaputt
    st.setItem(slotKey(1), '{"halb'); st.removeItem(backupKey(1));
    const db = new IndexedDbAdapter(f);
    await (await db.conn()).run(['worldState'], 'readwrite', (s) => { s('worldState').delete('slot:1'); });
    const b = await play(st, f);
    expect(b.m.load(1).data!.player.gold).toBe(10);
    expect(b.m.load(1).error).toBeUndefined();
  });

  it('ein kaputter Hauptstand überschreibt nie die heile Platz-Sicherung', () => {
    const st = new MemoryStore(), m = new SaveManager(st, V);
    const good = JSON.stringify(played('Heil', 5));
    st.setItem(slotKey(1), '{"halb'); st.setItem(backupKey(1), good);
    const d = m.load(1).data!;
    m.claim(1); m.save(1, d);
    expect(st.getItem(backupKey(1))).toBe(good);
    expect(m.load(1).data!.player.name).toBe('Heil');
  });

  it('Gelöschtes bleibt gelöscht, auch wenn das Fenster sofort zuging; der letzte Stand liegt in den Sicherungen', async () => {
    const st = new MemoryStore(), f = new IDBFactory();
    const a = await play(st, f);
    a.m.save(2, played()); await a.s.flush();
    // Löschen ohne Datenbank (sie hängt gerade): nur der Vermerk bleibt
    const cut = new SaveSystem({ store: st, persistent: true, factory: null, version: V });
    new SaveManager(cut.store, V, cut).delete(2);
    expect(st.getItem(goneKey(2))).not.toBeNull();
    const b = await play(st, f);
    expect(b.m.load(2).data).toBeNull();
    expect(await b.s.db.heads()).toEqual([]);
    expect(st.getItem(goneKey(2))).toBeNull();
    // und ein neuer Charakter im selben Platz setzt sich durch
    b.m.save(2, createSave('Neu', 'pirat', V)); await b.s.flush();
    expect((await play(new MemoryStore(), f)).m.load(2).data!.player.name).toBe('Neu');
    // mit Datenbank gelöscht: Sicherung vorhanden
    b.m.save(3, played('Weg')); b.m.delete(3); await b.s.flush();
    expect((await b.s.rollBackups()).find((r) => r.slot === 3)).toMatchObject({ reason: 'geloescht', name: 'Weg' });
  });

  it('ohne Datenbank läuft alles über den Browser-Speicher weiter', async () => {
    const st = new MemoryStore();
    st.setItem(slotKey(1), old29());
    const { s, m } = await play(st, null);
    const d = m.load(1).data!; m.claim(1); d.player.gold = 77;
    expect(m.save(1, d)).toBe(true);
    await s.flush();
    expect(s.status()).toMatchObject({ db: 'fehlt', local: 'ok', urLocal: 'neu', urDb: false });
    expect(m.load(1).data!.player.gold).toBe(77);
    expect(await s.urBackups()).toHaveLength(1);
  });

  it('privates Fenster ohne Browser-Speicher: die Datenbank reicht', async () => {
    const f = new IDBFactory();
    const a = new SaveSystem({ store: new MemoryStore(), persistent: false, factory: f, version: V });
    expect(a.persistent).toBe(false);
    await a.boot();
    expect(a.persistent).toBe(true);
  });

  it('kommt die Datenbank erst später, bleibt der gespielte Stand gültig und die Fassung der Datenbank wandert in die Sicherungen', async () => {
    const st = new MemoryStore(), f = new IDBFactory();
    const a = await play(st, f);
    const d = played('Kira', 1);
    for (let i = 1; i <= 4; i++) { d.player.gold = i; a.m.save(1, d); }
    await a.s.flush();
    const mirror = new MemoryStore();
    const old = played('Kira', 500) as Any; old.meta.rev = 1; mirror.setItem(slotKey(1), JSON.stringify(old));
    let late = false;
    const slow = { open: (...x: [string, number?]) => { if (!late) throw Object.assign(new Error(''), { name: 'UnknownError' }); return f.open(...x); } } as unknown as IDBFactory;
    const b = await play(mirror, slow);
    const run = b.m.load(1).data!;
    expect(run.player.gold).toBe(500);
    late = true;
    run.player.gold = 501; b.m.claim(1); b.m.save(1, run);
    await b.s.flush(); await b.s.flush();
    const r = await b.s.db.load(1);
    expect(r.ok && (r.doc.save as Any).player.gold).toBe(501);
    expect((await b.s.rollBackups()).some((x) => x.reason === 'abgleich')).toBe(true);
    // das laufende Spiel zählt über der angehobenen Revision weiter
    run.player.gold = 502; b.m.save(1, run); await b.s.flush();
    const q = await b.s.db.load(1);
    expect(q.ok && (q.doc.save as Any).player.gold).toBe(502);
  });
});

describe('Voller Browser-Speicher', () => {
  it('erst weicht die Platz-Sicherung, dann trägt die Datenbank den Stand', async () => {
    const base = JSON.stringify(played()).length, st = new TinyStore(base * 1.6 | 0), f = new IDBFactory();
    const { s, m } = await play(st, f);
    const d = played();
    expect(m.save(1, d)).toBe(true);
    d.player.gold = 2; expect(m.save(1, d)).toBe(true);
    expect(st.getItem(backupKey(1))).toBeNull();
    expect(m.load(1).data!.player.gold).toBe(2);
    st.limit = 100;
    d.player.gold = 3; expect(m.save(1, d)).toBe(true);
    expect(s.status().local).toBe('voll');
    expect(m.load(1).data!.player.gold).toBe(3);
    await s.flush();
    const r = await s.db.load(1);
    expect(r.ok && (r.doc.save as Any).player.gold).toBe(3);
  });

  it('ohne Datenbank meldet das Speichern den Fehler (keine stille Lüge)', async () => {
    const { m } = await play(new TinyStore(200), null);
    expect(m.save(1, played())).toBe(false);
  });
});

describe('Zwei Fenster', () => {
  it('bemerkt fremde Stände, sichert sie und hält die Revisionen steigend', async () => {
    const st = new MemoryStore(), f = new IDBFactory();
    st.setItem(slotKey(1), old29());
    const a = await play(st, f), b = await play(st, f);
    let told = 0;
    a.s.onForeign = () => { told++; };
    const da = a.m.load(1).data!, db = b.m.load(1).data!;
    a.m.claim(1); b.m.claim(1);
    da.player.gold = 100; a.m.save(1, da); await a.s.flush();
    db.player.gold = 200; b.m.save(1, db); await b.s.flush();
    da.player.gold = 101; a.m.save(1, da); await a.s.flush();
    da.player.gold = 102; a.m.save(1, da); await a.s.flush();
    expect(told).toBe(1);
    expect(JSON.parse(st.getItem(slotKey(1))!).meta.rev).toBeGreaterThanOrEqual(4);
    const golds = await Promise.all((await a.s.rollBackups()).map(async (r) => JSON.parse((await a.s.rollText(r.id))!).player.gold));
    expect(golds).toContain(200);
    const r = await a.s.db.load(1);
    expect(r.ok && (r.doc.save as Any).player.gold).toBe(102);
  });
});

describe('Bündeln', () => {
  it('viele Änderungen ergeben wenige Schreibvorgänge; flush schreibt sofort', async () => {
    const { s, m } = await play(new MemoryStore(), new IDBFactory());
    let n = 0;
    const save = s.db.save.bind(s.db);
    s.db.save = (d) => { n++; return save(d); };
    const d = played();
    for (let i = 0; i < 50; i++) { d.player.gold = i; m.save(1, d); }
    expect(n).toBe(0);
    expect(await s.flush()).toBe(true);
    expect(n).toBe(1);
    const r = await s.db.load(1);
    expect(r.ok && (r.doc.save as Any).player.gold).toBe(49);
    d.player.gold = 50; m.save(1, d);
    await new Promise((ok) => setTimeout(ok, 1500));
    expect(n).toBe(2);
  });
});

describe('Wiederherstellen', () => {
  it('Notfall-Backup: alter Stand und Einstellungen zurück, jetziger Stand gesichert, danach schreibt das laufende Spiel nichts mehr', async () => {
    const st = new MemoryStore(), f = new IDBFactory(), raw = old29();
    st.setItem(slotKey(1), raw); st.setItem(SETTINGS_KEY, '{"textScale":1.15}');
    const { s, m, clock } = await play(st, f);
    const d = m.load(1).data!;
    m.claim(1); d.player.gold = 1; m.save(1, d); await s.flush();
    m.save(2, played('Später')); st.setItem(SETTINGS_KEY, '{}');
    clock.t += 1000;
    expect(await s.restoreUr((await s.urBackups())[0])).toEqual([1]);
    d.player.gold = 2; m.save(1, d); m.delete(3);          // das alte Spiel tickt noch einmal
    await s.flush();
    const next = await play(st, f);
    const back = JSON.parse(st.getItem(slotKey(1))!), orig = JSON.parse(raw);
    expect(back.version).toBe(29);
    delete back.meta.rev;
    expect(back).toEqual(orig);
    expect(next.m.load(1).data!.player.gold).toBe(4711);
    expect(next.m.load(2).data!.player.name).toBe('Später');
    expect(st.getItem(SETTINGS_KEY)).toBe('{"textScale":1.15}');
    const golds = await Promise.all((await next.s.rollBackups()).filter((r) => r.reason === 'zurueck').map(async (r) => JSON.parse((await next.s.rollText(r.id))!).player.gold));
    expect(golds).toEqual([1]);
    expect(await next.s.urBackups()).toHaveLength(1);
    // auch aus der Datenbank allein ist es der wiederhergestellte Stand
    expect((await play(new MemoryStore(), f)).m.load(1).data!.player.gold).toBe(4711);
  });

  it('rollende Sicherung zurückholen; eine unbekannte ändert nichts', async () => {
    const st = new MemoryStore(), f = new IDBFactory();
    const { s, m, clock } = await play(st, f);
    const d = played('Kira', 1);
    m.save(1, d); m.claim(1); await s.flush();
    clock.t += 1000; d.player.gold = 2; m.save(1, d); await s.flush();
    expect(await s.restoreRoll('gibt es nicht')).toBeNull();
    d.player.gold = 3; expect(m.save(1, d)).toBe(true);
    expect(m.load(1).data!.player.gold).toBe(3);
    const first = (await s.rollBackups()).find((r) => r.reason === 'start')!;
    expect(await s.restoreRoll(first.id)).toBe(1);
    expect((await play(st, f)).m.load(1).data!.player.gold).toBe(1);
  });

  it('exportierte Notfall-Sicherung wird erkannt, eine veränderte abgelehnt', () => {
    const st = new MemoryStore();
    st.setItem(slotKey(1), old29());
    const b = freezeUr(st, V, T0).backup!;
    expect(SaveSystem.readUrFile(JSON.stringify(b, null, 2))).toEqual(b);
    expect(SaveSystem.readUrFile(JSON.stringify(b).replace('4711', '4712'))).toBe('defekt');
    expect(SaveSystem.readUrFile(JSON.stringify({ ...b, items: { ...b.items, fremd: 'x' } }))).toBe('defekt');
    expect(SaveSystem.readUrFile('{}')).toBeNull();
    expect(SaveSystem.readUrFile('nichts')).toBeNull();
  });
});

describe('Export und Import', () => {
  const m = new SaveManager(new MemoryStore(), V);

  it('Export → Import ergibt denselben Stand', () => {
    const s = createSave('Fynn', 'pirat', V);
    const r = m.importJson(m.exportJson(s));
    expect(r.ok && r.data).toEqual(s);
  });

  it('nimmt Dateien bis 5.0b (ohne Prüfsumme) weiter an', () => {
    const r = m.importJson(JSON.stringify({ format: 'sturmkrone-spielstand', exported: 'x', data: JSON.parse(old29()) }));
    expect(r.ok && r.data.player.gold).toBe(4711);
  });

  it('lehnt Verändertes, Abgeschnittenes, Fremdes und Neueres ab', () => {
    const s = createSave('Fynn', 'pirat', V), file = m.exportJson(s);
    const bad = [
      file.replace('"name": "Fynn"', '"name": "Finn"'), file.slice(0, -40), '', '[]', 'null', '{"format":"sturmkrone-spielstand"}',
      JSON.stringify({ ...s, player: null }), JSON.stringify({ ...s, player: { name: 5 } }), JSON.stringify({ ...s, version: 2.5 }), JSON.stringify({ ...s, version: -1 }),
      JSON.stringify({ ...s, version: SAVE_VERSION + 1 }), 'x'.repeat(25 * 1024 * 1024),
    ];
    for (const t of bad) expect(m.importJson(t).ok, t.slice(0, 60)).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Abgleich mit einem Server (Attrappe)
// ---------------------------------------------------------------------------------------------------------------

class FakeServer implements RemoteTransport {
  docs = new Map<number, SaveDoc>();
  offline = false;
  log: string[] = [];
  private gate(what: string) { this.log.push(what); if (this.offline) throw new Error('kein Netz'); }
  async heads(): Promise<SaveHead[]> { this.gate('heads'); return [...this.docs.values()].map(({ slot, rev, updated }) => ({ slot, rev, updated })); }
  async pull(_s: RemoteSession, slot: number) { this.gate(`pull ${slot}`); return this.docs.get(slot) ?? null; }
  async push(_s: RemoteSession, doc: SaveDoc, base: number) {
    this.gate(`push ${doc.slot}@${doc.rev}/${base}`);
    const have = this.docs.get(doc.slot);
    if (have && have.rev !== base) return { state: 'konflikt' as const, doc: have };
    this.docs.set(doc.slot, doc);
    return { state: 'ok' as const, rev: doc.rev };
  }
  async remove(_s: RemoteSession, slot: number) { this.gate(`remove ${slot}`); this.docs.delete(slot); }
}
const ME: RemoteSession = { player: 'p1', token: 't' };
const doc = (slot: number, rev: number, gold = rev): SaveDoc => ({ slot, rev, updated: T0 + rev, save: JSON.parse(JSON.stringify(played('Kira', gold))) });

describe('RemoteSyncAdapter', () => {
  it('ruht ohne Konfiguration und ohne Anmeldung – es geht keine Anfrage hinaus', async () => {
    expect(remoteConfig(undefined)).toBeNull();
    expect(remoteConfig({ VITE_SYNC_URL: 'https://x.example' })).toBeNull();
    expect(remoteConfig({ VITE_SYNC_URL: 'http://x.example', VITE_SYNC_PUBLIC_KEY: 'k' })).toBeNull();
    expect(remoteConfig({ VITE_SYNC_URL: 'https://x.example/', VITE_SYNC_PUBLIC_KEY: 'k' })).toEqual({ url: 'https://x.example', key: 'k' });
    const off = RemoteSyncAdapter.fromEnv({});
    expect([off.configured, off.active, await off.open()]).toEqual([false, false, false]);
    expect(await off.save(doc(1, 1))).toEqual({ ok: false, reason: 'ruht' });
    expect(off.waiting).toEqual([]);
    const srv = new FakeServer(), r = new RemoteSyncAdapter(srv);
    await r.save(doc(1, 1)); await r.flush();
    expect(srv.log).toEqual([]);
    expect(r.waiting).toEqual([1]);
    r.signIn(ME); await r.flush();
    expect(srv.docs.get(1)!.rev).toBe(1);
  });

  it('fasst Wartendes zusammen und holt Verpasstes nach, sobald das Netz zurück ist', async () => {
    const srv = new FakeServer(), wake: [() => void, number][] = [];
    const r = new RemoteSyncAdapter(srv, { later: (fn, ms) => wake.push([fn, ms]) });
    r.signIn(ME);
    srv.offline = true;
    await r.save(doc(1, 1)); await r.flush();
    await r.save(doc(1, 2)); await r.save(doc(1, 3)); await r.save(doc(2, 1)); await r.flush();
    expect(r.waiting.sort()).toEqual([1, 2]);
    expect(wake).toHaveLength(1);
    expect(wake[0][1]).toBe(2000);
    srv.offline = false; srv.log = [];
    wake[0][0](); await r.flush();
    expect(r.waiting).toEqual([]);
    expect(srv.docs.get(1)!.rev).toBe(3);
    expect(srv.log.filter((l) => l.startsWith('push 1'))).toEqual(['push 1@3/0']);
  });

  it('Konflikt: der neuere Stand gewinnt, der unterlegene geht an die Sicherungen', async () => {
    const srv = new FakeServer(), replaced: number[] = [], newer: number[] = [];
    const r = new RemoteSyncAdapter(srv, { onReplaced: (d) => replaced.push(d.rev), onNewer: (d) => newer.push(d.rev) });
    srv.docs.set(1, doc(1, 4)); srv.docs.set(2, doc(2, 9));
    r.signIn(ME);
    await r.save(doc(1, 7)); await r.save(doc(2, 3)); await r.flush();
    expect([srv.docs.get(1)!.rev, srv.docs.get(2)!.rev]).toEqual([7, 9]);
    expect([replaced, newer]).toEqual([[4], [9]]);
    expect(await r.save(doc(1, 8))).toEqual({ ok: true, rev: 8 });
    await r.remove(2, 9); await r.flush();
    expect(srv.docs.has(2)).toBe(false);
  });

  it('spricht den HTTP-Vertrag und lässt keine kaputten Antworten durch', async () => {
    const calls: [string, RequestInit][] = [];
    const answer: { status: number; body: unknown }[] = [];
    const t = new HttpTransport({ url: 'https://x.example', key: 'öffentlich' }, (async (u: string, i: RequestInit) => { calls.push([u, i]); const a = answer.shift()!; return { ok: a.status < 300, status: a.status, json: async () => a.body }; }) as unknown as typeof fetch);
    answer.push({ status: 200, body: [{ slot: 1, rev: 2, updated: 3 }, { slot: 'x' }, null] });
    expect(await t.heads(ME)).toEqual([{ slot: 1, rev: 2, updated: 3 }]);
    answer.push({ status: 404, body: {} });
    expect(await t.pull(ME, 2)).toBeNull();
    answer.push({ status: 200, body: { rev: 5 } });
    expect(await t.push(ME, doc(1, 5), 2)).toEqual({ state: 'ok', rev: 5 });
    expect(calls[2][0]).toBe('https://x.example/saves/1');
    expect(calls[2][1].headers).toMatchObject({ 'if-match': '2', authorization: 'Bearer t', apikey: 'öffentlich' });
    answer.push({ status: 409, body: doc(1, 6) });
    expect((await t.push(ME, doc(1, 5), 2)).state).toBe('konflikt');
    answer.push({ status: 409, body: { unsinn: 1 } });
    await expect(t.push(ME, doc(1, 5), 2)).rejects.toThrow();
    answer.push({ status: 500, body: {} });
    await expect(t.heads(ME)).rejects.toThrow('500');
  });

  it('nach der Anmeldung: neuerer Server-Stand kommt herein (eigener gesichert), eigener neuerer geht hinaus', async () => {
    const srv = new FakeServer(), st = new MemoryStore(), f = new IDBFactory();
    const far = doc(1, 50, 5000); (far.save.meta as Any).rev = 50; srv.docs.set(1, far);
    const remote = new RemoteSyncAdapter(srv);
    const s = new SaveSystem({ store: st, persistent: true, factory: f, version: V, remote, now: () => T0 });
    await s.boot();
    const m = new SaveManager(s.store, V, s);
    m.save(1, played('Kira', 1)); m.save(2, played('Zwei', 2)); await s.flush();
    expect(await s.signIn(ME)).toEqual([1]);
    await remote.flush();
    expect(m.load(1).data!.player.gold).toBe(5000);
    expect((await s.rollBackups()).find((r) => r.slot === 1)).toMatchObject({ reason: 'abgleich' });
    expect((srv.docs.get(2)!.save as Any).player.name).toBe('Zwei');
  });
});

describe('Einbindung', () => {
  it('Reihenfolge der Revisionen', () => {
    expect(isNewer({ slot: 1, rev: 2, updated: 0 }, { slot: 1, rev: 1, updated: 9 })).toBe(true);
    expect(isNewer({ slot: 1, rev: 0, updated: 5 }, { slot: 1, rev: 0, updated: 4 })).toBe(true);
    expect(isNewer({ slot: 1, rev: 1, updated: 5 }, { slot: 1, rev: 1, updated: 5 })).toBe(false);
    expect(headOf(1, { meta: { rev: 'x', updated: NaN } })).toEqual({ slot: 1, rev: 0, updated: 0 });
  });

  it('main.ts friert ein, bevor irgendetwas geladen oder gebaut wird; das Spiel wartet auf den Abgleich', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    const freeze = main.indexOf('saveSystem().boot()'), wait = main.indexOf('await savesReady'), game = main.indexOf('new Game(');
    expect(freeze).toBeGreaterThan(0);
    expect(freeze).toBeLessThan(wait);
    expect(wait).toBeLessThan(game);
    expect(main.slice(main.indexOf('async function boot'), freeze)).not.toContain('await ');
  });

  it('Kaperbrief, Schiffskauf, Enter-Sieg, Raid-Ende und Editor schreiben sofort in die Datenbank', () => {
    const g = readFileSync('src/core/game.ts', 'utf8'), body = (head: string) => { const i = g.indexOf(head); return g.slice(i, g.indexOf('\n  }', i)); };
    for (const h of ['  shipyardSelect(tier', '  private boardPrize(', '  private raidEnded(', '  private applyLook(']) expect(body(h), h).toContain('this.persistNow()');
    expect(readFileSync('src/ui/menus.ts', 'utf8')).toMatch(/c\.pull\([\s\S]{0,200}g\.persistNow\(\)/);
  });

  it('im Code steht kein Schlüssel und keine Adresse eines Servers', () => {
    for (const f of ['persistence', 'saveSystem', 'safeBackup', 'sturmkroneDb']) expect(readFileSync(`src/db/${f}.ts`, 'utf8')).not.toMatch(/https?:\/\/|eyJ[A-Za-z0-9]/);
  });

  it('alle Bereiche der Aufteilung sind Bereiche der Datenbank', () => { for (const s of SAVE_STORES) expect(DB_STORES[s]).toBeTruthy(); });
});
