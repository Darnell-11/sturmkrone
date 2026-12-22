import type { KeyValueStore } from '../storage';
import { isRecord } from '../sanitize';
import { sha256 } from '../../db/sha256';
import { isLegacy10, LEGACY_KEY } from './legacy';
import { migrateSave, type MigrationResult } from './migrations';
import { backupKey, goneKey, SLOTS, slotKey } from './slotKeys';
import type { SaveData } from './types';

const EXPORT_FORMAT = 'sturmkrone-spielstand';
/** Größer ist kein Spielstand (ein voller Stand hat rund 0,2 MB) */
const IMPORT_MAX = 24 * 1024 * 1024;

export interface SlotInfo {
  slot: number;
  data: SaveData | null;
  /** Gesetzt, wenn im Platz etwas liegt, das sich nicht lesen ließ */
  error?: string;
}

/**
 * 6.0: Anschluss der Datenbank (src/db/saveSystem.ts). Der Spielstand-Verwalter schreibt weiter sofort und ohne Wartezeit in den Browser-Speicher (Spiegel) und
 * meldet jede Änderung hier; die Datenbank zieht im Hintergrund nach. Ohne Anschluss (Tests, Node) verhält er sich wie zuvor.
 */
export interface SaveVault {
  /** Revision, die der nächste Stand dieses Platzes übertreffen muss */
  floor(slot: number): number;
  wrote(slot: number, text: string, rev: number, updated: number): void;
  removed(slot: number, rev: number, text: string | null): void;
  /** Der Platz wird ab jetzt gespielt */
  opened(slot: number, text: string): void;
  /** In diesem Platz lag ein Stand, den ein anderes Fenster geschrieben hat; er wird gleich überschrieben */
  foreign(slot: number, text: string): void;
}

/** Revision eines gespeicherten Textes (0 = von vor 6.0), null = nicht lesbar */
const revIn = (text: string | null): number | null => {
  if (text === null) return null;
  try { const r = JSON.parse(text)?.meta?.rev; return typeof r === 'number' && Number.isFinite(r) ? Math.max(0, Math.floor(r)) : 0; } catch { return null; }
};

export class SaveManager {
  /** Zuletzt selbst geschriebener bzw. übernommener Text je Platz – weicht der Spiegel davon ab, war ein anderes Fenster am Werk */
  private own = new Map<number, string>();
  private revs = new Map<number, number>();

  constructor(private store: KeyValueStore, private gameVersion: string, private vault: SaveVault | null = null) {}

  private read(key: string): MigrationResult | null {
    const text = this.store.getItem(key);
    if (text === null) return null;
    try {
      return migrateSave(JSON.parse(text), this.gameVersion);
    } catch {
      return { ok: false, error: 'Der Spielstand ist beschädigt.' };
    }
  }

  /** Lädt einen Platz. Ist der Hauptstand kaputt, wird die Sicherung versucht. */
  load(slot: number): SlotInfo {
    const main = this.read(slotKey(slot));
    if (main?.ok) return { slot, data: main.data };
    const backup = this.read(backupKey(slot));
    if (backup?.ok) return { slot, data: backup.data, error: main ? 'Hauptstand beschädigt – Sicherung geladen.' : undefined };
    if (!main) return { slot, data: null };
    return { slot, data: null, error: main.error };
  }

  list(): SlotInfo[] {
    return SLOTS.map((s) => this.load(s));
  }

  /** 6.0: ab jetzt spielt dieses Fenster den Platz (danach fällt auf, wenn ein anderes Fenster hineinschreibt) */
  claim(slot: number) {
    const text = this.store.getItem(slotKey(slot)), rev = revIn(text);
    if (text === null || rev === null) return;
    this.own.set(slot, text);
    this.revs.set(slot, Math.max(this.revs.get(slot) ?? 0, rev));
    this.vault?.opened(slot, text);
  }

  save(slot: number, data: SaveData, now = Date.now()): boolean {
    const key = slotKey(slot), prev = this.store.getItem(key), own = this.own.get(slot);
    let rev = Math.max(this.revs.get(slot) ?? 0, this.vault?.floor(slot) ?? 0);
    let good = prev !== null;
    if (prev !== own) {
      const r = revIn(prev);
      good = r !== null;   // ein kaputter Hauptstand darf die heile Sicherung nicht überschreiben
      rev = Math.max(rev, r ?? 0);
      if (own !== undefined && prev !== null && good) this.vault?.foreign(slot, prev);
    }
    data.meta.updated = now;
    data.meta.gameVersion = this.gameVersion;
    data.meta.rev = ++rev;
    const text = JSON.stringify(data);
    let ok = true;
    try {
      if (prev !== null && good) this.store.setItem(backupKey(slot), prev);
      this.store.setItem(key, text);
    } catch {
      ok = false;
    }
    if (ok) this.own.set(slot, text);
    this.revs.set(slot, rev);
    this.vault?.wrote(slot, text, rev, now);
    return ok;
  }

  delete(slot: number) {
    const text = this.store.getItem(slotKey(slot)) ?? this.store.getItem(backupKey(slot));
    const rev = Math.max(this.revs.get(slot) ?? 0, this.vault?.floor(slot) ?? 0, revIn(text) ?? 0);
    if (this.vault) { try { this.store.setItem(goneKey(slot), String(rev)); } catch { /* voll: die Datenbank löscht trotzdem gleich */ } }
    this.store.removeItem(slotKey(slot));
    this.store.removeItem(backupKey(slot));
    this.own.delete(slot);
    this.revs.set(slot, rev);
    this.vault?.removed(slot, rev, text);
  }

  exportJson(data: SaveData): string {
    return JSON.stringify({ format: EXPORT_FORMAT, exported: new Date().toISOString(), gameVersion: this.gameVersion, saveVersion: data.version, sum: sha256(JSON.stringify(data)), data }, null, 2);
  }

  /** Nimmt eine exportierte Datei, einen rohen 2.0-Stand oder einen 1.0-Stand an. Ein beschädigter oder veränderter Stand kommt nie herein. */
  importJson(text: string): MigrationResult {
    const bad = (error: string): MigrationResult => ({ ok: false, error });
    if (text.length > IMPORT_MAX) return bad('Die Datei ist zu groß für einen Spielstand.');
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return bad('Die Datei ist keine gültige Spielstand-Datei.');
    }
    if (isRecord(raw) && raw.format === EXPORT_FORMAT) {
      const { sum, data } = raw;
      // Dateien bis 5.0b tragen keine Prüfsumme
      if (sum !== undefined && sum !== sha256(JSON.stringify(data ?? null))) return bad('Die Datei ist unvollständig oder wurde verändert – sie wird nicht übernommen.');
      raw = data;
    }
    const old10: boolean = isLegacy10(raw);
    if (!old10 && isRecord(raw) && typeof raw.version === 'number') {
      if (!Number.isInteger(raw.version) || raw.version < 1) return bad('Unbekanntes Spielstand-Format.');
      if (!isRecord(raw.player) || typeof raw.player.name !== 'string') return bad('In der Datei fehlt der Charakter – sie wird nicht übernommen.');
    }
    try {
      return migrateSave(raw, this.gameVersion);
    } catch {
      return bad('Der Spielstand in der Datei ist beschädigt.');
    }
  }

  /** Spielstand aus Sturmkrone 1.0 auf derselben Web-Adresse, falls vorhanden. */
  findLegacy(): SaveData | null {
    const r = this.read(LEGACY_KEY);
    return r?.ok ? r.data : null;
  }
}
