// 6.0 – Laden mit Vorausgriff: eine Reihe von Dateien wird streng der Reihe nach verarbeitet, die nächsten sind dabei schon unterwegs.
// Ohne ihn wartete jede Datei die ganze Laufzeit zum Server ab (140 Dateien × 30 ms = mehrere Sekunden Stillstand).

/**
 * `get(key)` in der Reihenfolge von `keys` aufrufen: startet diese und die folgenden Anfragen, höchstens `n` zugleich. Der Fehler einer Datei erscheint genau
 * dort, wo sie abgeholt wird; die anderen laufen weiter. Ein Schlüssel außerhalb der Reihe wird einfach direkt geladen.
 */
export function loadAhead<K, T>(keys: readonly K[], load: (key: K) => Promise<T>, n: number): (key: K) => Promise<T> {
  const at = new Map(keys.map((k, i) => [k, i] as const)), run = new Map<number, Promise<T>>(), width = Math.max(1, Math.floor(n));
  let next = 0;
  const start = (to: number): void => {
    for (; next < to && next < keys.length; next++) {
      const k = keys[next], p = (async () => load(k))();
      p.catch(() => { /* wird beim Abholen gemeldet */ });
      run.set(next, p);
    }
  };
  return async (key) => {
    const i = at.get(key);
    if (i === undefined) return load(key);
    start(i + width);
    const p = run.get(i);
    if (!p) return load(key);
    run.delete(i);
    try { return await p; } finally { start(i + 1 + width); }
  };
}
