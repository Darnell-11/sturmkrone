// 6.0: SturmkroneDB – die Datenbank des Spiels im Browser (IndexedDB, Schema 6). Eigenes, schlankes Modul statt einer Bibliothek: öffnen, Schema anlegen,
// Vorgänge in EINER Transaktion (alles oder nichts), Verbindungen sauber abgeben, wenn ein anderer Tab das Schema erneuert.
import type { SaveStoreName } from './saveParts';

export const DB_NAME = 'SturmkroneDB';
export const DB_SCHEMA = 6;
export type StoreName = SaveStoreName | 'safeBackups';

/** Alle Bereiche mit ihren Suchwegen (Schlüssel ist überall `id`) */
export const DB_STORES: Record<StoreName, readonly string[]> = {
  profiles: ['slot', 'updated'],
  worldState: ['slot'],
  crewAndFleet: ['slot'],
  inventoryAndLoot: ['slot'],
  expeditions: ['slot'],
  storyAndRaids: ['slot'],
  safeBackups: ['kind', 'slot', 'at'],
};

export type DbFailure = 'fehlt' | 'gesperrt' | 'wartet' | 'zeit' | 'voll' | 'fehler';
export class DbError extends Error {
  constructor(readonly reason: DbFailure, message = '') { super(message || reason); this.name = 'DbError'; }
}

const failureOf = (e: unknown): DbFailure => {
  if (e instanceof DbError) return e.reason;
  const n = (e as { name?: string } | null)?.name ?? '';
  return n === 'QuotaExceededError' ? 'voll' : n === 'SecurityError' || n === 'InvalidAccessError' ? 'gesperrt' : 'fehler';
};
export const asDbError = (e: unknown): DbError => (e instanceof DbError ? e : new DbError(failureOf(e), String((e as Error)?.message ?? e)));

/** Eine Anfrage als Promise. `ignore`: Fehler mit diesem Namen brechen die Transaktion nicht ab und liefern `undefined` */
export function ask<T>(req: IDBRequest<T>, ignore?: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = (e) => {
      if (ignore && req.error?.name === ignore) { e.preventDefault(); e.stopPropagation(); resolve(undefined); } else reject(req.error);
    };
  });
}

/** Der Browser-Zugang; in manchen privaten Fenstern wirft schon das Lesen von `indexedDB` */
export function browserIdb(): IDBFactory | null {
  try { return typeof indexedDB !== 'undefined' && indexedDB ? indexedDB : null; } catch { return null; }
}

export class SturmkroneDb {
  private closed = false;

  private constructor(private db: IDBDatabase) {
    // Ein anderer Tab möchte das Schema erneuern oder die Datenbank löschen: Verbindung sofort abgeben (sonst hängt der andere Tab)
    db.onversionchange = () => this.close();
    db.onclose = () => { this.closed = true; };
  }

  static open(factory: IDBFactory | null, name = DB_NAME, timeoutMs = 4000): Promise<SturmkroneDb> {
    return SturmkroneDb.connect(factory, name, timeoutMs, DB_SCHEMA).catch((e) => {
      // Die Datenbank stammt aus einer neueren Spielversion: mit deren Schema öffnen, solange alle Bereiche da sind
      if ((e as { name?: string })?.name === 'VersionError') return SturmkroneDb.connect(factory, name, timeoutMs, undefined);
      throw asDbError(e);
    });
  }

  private static connect(factory: IDBFactory | null, name: string, timeoutMs: number, version: number | undefined): Promise<SturmkroneDb> {
    return new Promise((resolve, reject) => {
      if (!factory) { reject(new DbError('fehlt')); return; }
      let done = false, blocked = false;
      let req: IDBOpenDBRequest;
      try { req = version === undefined ? factory.open(name) : factory.open(name, version); } catch (e) { reject(asDbError(e)); return; }
      const timer = setTimeout(() => { if (!done) { done = true; reject(new DbError(blocked ? 'wartet' : 'zeit')); } }, timeoutMs);
      req.onblocked = () => { blocked = true; };
      req.onupgradeneeded = () => {
        // legt an, was fehlt – gleich, von welchem Schema man kommt; Vorhandenes bleibt unberührt
        const db = req.result, tx = req.transaction!;
        for (const [store, indexes] of Object.entries(DB_STORES)) {
          const os = db.objectStoreNames.contains(store) ? tx.objectStore(store) : db.createObjectStore(store, { keyPath: 'id' });
          for (const i of indexes) if (!os.indexNames.contains(i)) os.createIndex(i, i);
        }
      };
      req.onerror = (e) => { e.preventDefault(); clearTimeout(timer); if (!done) { done = true; reject(req.error ?? new DbError('fehler')); } };
      req.onsuccess = () => {
        clearTimeout(timer);
        const db = req.result;
        const ok = Object.keys(DB_STORES).every((s) => db.objectStoreNames.contains(s));
        if (done || !ok) { db.close(); if (!done) { done = true; reject(new DbError('fehler', 'Bereiche fehlen')); } return; }
        done = true;
        resolve(new SturmkroneDb(db));
      };
    });
  }

  get isClosed() { return this.closed; }
  get schema() { return this.db.version; }
  close() { if (!this.closed) { this.closed = true; this.db.close(); } }

  /** Alles in `body` gilt gemeinsam oder gar nicht. Erfüllt erst, wenn die Transaktion wirklich abgeschlossen ist. */
  run<T>(stores: readonly StoreName[], mode: IDBTransactionMode, body: (store: (n: StoreName) => IDBObjectStore) => Promise<T> | T): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let tx: IDBTransaction;
      try {
        // `strict`: erst melden, wenn die Daten auf der Platte liegen (kostet im Hintergrund, nie im Bild)
        tx = this.db.transaction([...stores], mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
      } catch (e) { this.closed = true; reject(asDbError(e)); return; }
      let result: T, cause: unknown = null;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(asDbError(cause ?? tx.error));
      tx.onerror = (e) => { cause ??= tx.error ?? (e.target as IDBRequest | null)?.error; };
      const fail = (e: unknown) => { cause ??= e; try { tx.abort(); } catch { reject(asDbError(cause)); } };
      try { Promise.resolve(body((n) => tx.objectStore(n))).then((r) => { result = r; }, fail); } catch (e) { fail(e); }
    });
  }
}
