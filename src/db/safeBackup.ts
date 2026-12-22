// 6.0: Sicherungen, die kein Update und kein Klick überschreibt.
//  · Ur-Sicherung: beim allerersten Start von 6.0 der komplette vorhandene Spielstand (alle Plätze, ihre Sicherungen, Einstellungen) Byte für Byte, BEVOR
//    eine Migration läuft – im Browser-Speicher unter `SAFE_KEY` und in der Datenbank (`safeBackups`). Einmal geschrieben, nie ersetzt oder gelöscht.
//  · Rollende Sicherungen: je Platz die letzten drei Stände (Spielbeginn, alle 15 Minuten, vor jedem Import, Wiederherstellen und Löschen).
import { isRecord } from '../core/sanitize';
import { SETTINGS_KEY } from '../core/settings';
import type { KeyValueStore } from '../core/storage';
import { LEGACY_KEY } from '../core/save/legacy';
import { backupKey, SLOTS, slotKey } from '../core/save/slotKeys';
import { headOf, type IndexedDbAdapter } from './persistence';
import { sha256 } from './sha256';
import { ask } from './sturmkroneDb';

export const SAFE_KEY = 'sturmkrone_safe_backup_v50a4';
/** Merker, wenn der Platz im Browser-Speicher nicht reichte: die Ur-Sicherung liegt nur in der Datenbank (Wert = Prüfsumme) */
export const SAFE_IN_DB_KEY = 'sturmkrone_safe_backup_v50a4_datenbank';
export const SAFE_FORMAT = 'sturmkrone-notfall-backup';
const UR_ID = 'ur:v50a4';
export const ROLL_KEEP = 3;

/** Was ein gesicherter Eintrag enthält, soweit es sich lesen ließ */
export interface UrEntry { key: string; slot: number | null; saveVersion: number | null; gameVersion: string | null; name: string | null; level: number | null; updated: number | null; bytes: number }
export interface UrBackup {
  format: typeof SAFE_FORMAT;
  v: 1;
  /** Zeitpunkt der Sicherung (Wanduhr) */
  at: number;
  /** Spielversion, die gesichert hat */
  by: string;
  /** SHA-256 über alle gesicherten Einträge */
  sum: string;
  /** erkannte Versionen – ehrlich aus den Ständen gelesen, nicht angenommen */
  entries: UrEntry[];
  /** die Einträge selbst, Zeichen für Zeichen wie vorgefunden */
  items: Record<string, string>;
}

/** Alles, was zu den Spielständen gehört: Plätze, ihre Sicherungen, Einstellungen, Stand aus 1.0 */
export const SAFE_KEYS: readonly string[] = [...SLOTS.flatMap((s) => [slotKey(s), backupKey(s)]), SETTINGS_KEY, LEGACY_KEY];

export const urSum = (items: Record<string, string>) => sha256(JSON.stringify(Object.keys(items).sort().map((k) => [k, items[k]])));

const parse = (text: string): unknown => { try { return JSON.parse(text); } catch { return undefined; } };
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === 'string' ? v : null);

function describe(key: string, text: string): UrEntry {
  const slot = SLOTS.find((s) => key === slotKey(s) || key === backupKey(s)) ?? null;
  const d = parse(text), r = isRecord(d) ? d : {}, m = isRecord(r.meta) ? r.meta : {}, p = isRecord(r.player) ? r.player : {};
  return { key, slot, saveVersion: slot !== null ? num(r.version) : null, gameVersion: str(m.gameVersion), name: str(p.name), level: num(p.level), updated: num(m.updated), bytes: text.length };
}

/** Liegt etwas aus der Zeit vor 6.0 da? (6.0 gibt jedem Stand, den es schreibt, eine Revision; die Sicherung eines Platzes zählt nur ohne lesbaren Hauptstand) */
function hasBefore60(items: Record<string, string>): boolean {
  if (items[LEGACY_KEY] !== undefined) return true;
  return SLOTS.some((s) => {
    const main = items[slotKey(s)], d = main === undefined ? undefined : parse(main);
    return isRecord(d) ? headOf(s, d).rev === 0 : main !== undefined || (items[backupKey(s)] !== undefined && headOf(s, parse(items[backupKey(s)])).rev === 0);
  });
}

export function verifyUr(raw: unknown): UrBackup | null {
  if (!isRecord(raw) || raw.format !== SAFE_FORMAT || !isRecord(raw.items) || typeof raw.sum !== 'string' || typeof raw.at !== 'number' || !Array.isArray(raw.entries)) return null;
  if (!Object.entries(raw.items).every(([k, v]) => SAFE_KEYS.includes(k) && typeof v === 'string')) return null;
  return urSum(raw.items) === raw.sum ? (raw as UrBackup) : null;
}

/** neu = gerade angelegt · da = lag schon vor · leer = es gab nichts zu sichern · voll = passte nicht in den Browser-Speicher · defekt = vorhandene Kopie beschädigt */
export type UrLocalState = 'neu' | 'da' | 'leer' | 'voll' | 'defekt';

/**
 * Ur-Sicherung im Browser-Speicher einfrieren. Läuft als Allererstes beim Start, ohne Wartezeit: danach darf migriert und gespeichert werden.
 * Passt sie nicht hinein, kommt sie trotzdem zurück – dann trägt die Datenbank sie allein.
 */
export function freezeUr(store: KeyValueStore, by: string, now = Date.now()): { state: UrLocalState; backup: UrBackup | null } {
  const old = store.getItem(SAFE_KEY);
  if (old !== null) {
    const b = verifyUr(parse(old));
    return b ? { state: 'da', backup: b } : { state: 'defekt', backup: null };
  }
  const items: Record<string, string> = {};
  for (const k of SAFE_KEYS) { const t = store.getItem(k); if (t !== null) items[k] = t; }
  if (!hasBefore60(items)) return { state: 'leer', backup: null };
  if (store.getItem(SAFE_IN_DB_KEY) !== null) return { state: 'voll', backup: null };
  const backup: UrBackup = { format: SAFE_FORMAT, v: 1, at: now, by, sum: urSum(items), entries: Object.entries(items).map(([k, t]) => describe(k, t)), items };
  return { state: writeUr(store, backup) ? 'neu' : 'voll', backup };
}

/** Schreibt die Ur-Sicherung und liest sie zur Kontrolle zurück; ein halb geschriebener Eintrag bleibt nie liegen */
export function writeUr(store: KeyValueStore, backup: UrBackup): boolean {
  const text = JSON.stringify(backup);
  try {
    store.setItem(SAFE_KEY, text);
    if (store.getItem(SAFE_KEY) === text) return true;
  } catch { /* zu wenig Platz */ }
  try { store.removeItem(SAFE_KEY); } catch { /* nichts zu tun */ }
  return false;
}

export type RollReason = 'start' | 'zeit' | 'import' | 'zurueck' | 'geloescht' | 'fenster' | 'abgleich';
export interface RollInfo { id: string; slot: number; at: number; rev: number; reason: RollReason; name: string; level: number; playTime: number; gameVersion: string }
interface RollRecord extends RollInfo { kind: 'roll'; text: string; sum: string }
interface UrRecord { id: string; kind: 'ur'; slot: 0; at: number; backup: UrBackup }

/** Der Bereich `safeBackups` der Datenbank. Für die Ur-Sicherung gibt es hier bewusst keinen Weg zum Ändern oder Löschen. */
export class SafeVault {
  constructor(private db: IndexedDbAdapter) {}

  /** Ur-Sicherung ablegen, falls noch keine da ist; eine andere, ebenfalls echte (Browser-Speicher zwischendurch geleert) kommt daneben */
  async keepUr(b: UrBackup): Promise<void> {
    await this.db.use((d) => d.run(['safeBackups'], 'readwrite', async (s) => {
      const st = s('safeBackups');
      const have = (await ask(st.index('kind').getAll('ur'))) as UrRecord[];
      if (have.some((r) => r.backup.sum === b.sum)) return;
      const rec: UrRecord = { id: have.length ? `${UR_ID}:${b.sum.slice(0, 12)}` : UR_ID, kind: 'ur', slot: 0, at: b.at, backup: b };
      // `add` statt `put`: selbst wenn ein zweiter Tab schneller war, wird nie etwas ersetzt
      await ask(st.add(rec), 'ConstraintError');
    }));
  }

  /** Alle unversehrten Ur-Sicherungen, die älteste zuerst */
  async urs(): Promise<UrBackup[]> {
    const all = (await this.db.use((d) => d.run(['safeBackups'], 'readonly', (s) => ask(s('safeBackups').index('kind').getAll('ur'))))) as UrRecord[];
    return all.map((r) => verifyUr(r.backup)).filter((b): b is UrBackup => !!b).sort((a, b) => a.at - b.at);
  }

  /** Rollende Sicherung anlegen (gleich wie die letzte: nichts tun) und auf die drei jüngsten des Platzes kürzen */
  async roll(slot: number, text: string, reason: RollReason, at = Date.now()): Promise<boolean> {
    const d = parse(text);
    if (!isRecord(d)) return false;
    const p = isRecord(d.player) ? d.player : {}, m = isRecord(d.meta) ? d.meta : {}, sum = sha256(text), rev = headOf(slot, d).rev;
    const rec: RollRecord = {
      id: `roll:${slot}:${at}:${rev}`, kind: 'roll', slot, at, rev, reason, text, sum,
      name: str(p.name) ?? '', level: num(p.level) ?? 0, playTime: num(m.playTime) ?? 0, gameVersion: str(m.gameVersion) ?? '',
    };
    await this.db.use((db) => db.run(['safeBackups'], 'readwrite', async (s) => {
      const st = s('safeBackups');
      const have = ((await ask(st.index('slot').getAll(slot))) as RollRecord[]).filter((r) => r.kind === 'roll').sort(youngest);
      if (have[0]?.sum === sum) return;
      await ask(st.put(rec));
      for (const r of have.slice(ROLL_KEEP - 1)) await ask(st.delete(r.id));
    }));
    return true;
  }

  private async records(): Promise<RollRecord[]> {
    const all = (await this.db.use((d) => d.run(['safeBackups'], 'readonly', (s) => ask(s('safeBackups').index('kind').getAll('roll'))))) as RollRecord[];
    return all.sort(youngest);
  }

  async rolls(): Promise<RollInfo[]> {
    return (await this.records()).map(({ id, slot, at, rev, reason, name, level, playTime, gameVersion }) => ({ id, slot, at, rev, reason, name, level, playTime, gameVersion }));
  }

  /** Text einer rollenden Sicherung (nur mit passender Prüfsumme) */
  async rollText(id: string): Promise<string | null> {
    const r = (await this.records()).find((x) => x.id === id);
    return r && sha256(r.text) === r.sum ? r.text : null;
  }

  /** Jüngste unversehrte Sicherung eines Platzes */
  async newest(slot: number): Promise<string | null> {
    for (const r of await this.records()) if (r.slot === slot && sha256(r.text) === r.sum) return r.text;
    return null;
  }
}

const youngest = (a: { at: number; rev: number }, b: { at: number; rev: number }) => b.at - a.at || b.rev - a.rev;
