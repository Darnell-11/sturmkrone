/**
 * Patch 4.9.8b – Wegenetz des Insellebens (rein, ohne three.js): Linienzüge des Blueprints (Gassen, Treppen, Kai, Stege, Hallen) werden in
 * Knoten ≤ `STEP` m zerlegt; Punkte verschiedener Linien, die sich auf `JOIN` m nahekommen, werden ein Knoten (Kreuzung). Die Suche (A*)
 * nutzt vorab angelegte Puffer – nichts Neues je Suche. Dass jede Kante frei von Hindernissen ist und keine Stufe über 0,45 m hat, prüft
 * `tests/islandLife.test.ts` gegen die offline gebaute Stadt.
 */
import type { LifeNavDef } from './islandLifeBlueprint';

export const NAV = { step: 2.5, join: 1.3 } as const;

export class LifeNav {
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly n: number;
  /** Nachbarn als CSR-Liste (Kanten ungerichtet) */
  readonly adjStart: Int32Array;
  readonly adj: Int32Array;
  /** Kanten als Paare (für Prüfungen) */
  readonly edges: Int32Array;
  private g: Float32Array;
  private f: Float32Array;
  private parent: Int32Array;
  private state: Uint8Array;
  private stack: Int32Array;

  constructor(def: LifeNavDef) {
    const xs: number[] = [], zs: number[] = [], E: [number, number][] = [];
    // Kreuzungen nur zwischen verschiedenen Linien: innerhalb einer Linie bleibt jeder Knick erhalten (Umwege an Treppenfüßen, Absätzen)
    let base = 0;
    const join = def.join ?? NAV.join;
    const node = (x: number, z: number) => {
      for (let i = 0; i < xs.length; i++) if (Math.hypot(xs[i] - x, zs[i] - z) < (i < base ? join : 0.05)) return i;
      xs.push(x); zs.push(z);
      return xs.length - 1;
    };
    for (const p of def.paths) {
      base = xs.length;
      let prev = -1;
      for (let i = 0; i < p.pts.length; i++) {
        const [x, z] = p.pts[i];
        if (i > 0) {
          const [ax, az] = p.pts[i - 1], len = Math.hypot(x - ax, z - az), k = Math.max(1, Math.ceil(len / NAV.step));
          for (let j = 1; j < k; j++) { const t = j / k, m = node(ax + (x - ax) * t, az + (z - az) * t); if (m !== prev) { E.push([prev, m]); prev = m; } }
        }
        const m = node(x, z);
        if (prev >= 0 && m !== prev) E.push([prev, m]);
        prev = m;
      }
    }
    this.n = xs.length;
    this.x = Float32Array.from(xs); this.z = Float32Array.from(zs);
    const seen = new Set<string>(), uniq: [number, number][] = [];
    for (const [a, b] of E) { const k = a < b ? `${a},${b}` : `${b},${a}`; if (!seen.has(k)) { seen.add(k); uniq.push([a, b]); } }
    this.edges = new Int32Array(uniq.length * 2);
    uniq.forEach(([a, b], i) => { this.edges[i * 2] = a; this.edges[i * 2 + 1] = b; });
    const deg = new Int32Array(this.n);
    for (const [a, b] of uniq) { deg[a]++; deg[b]++; }
    this.adjStart = new Int32Array(this.n + 1);
    for (let i = 0; i < this.n; i++) this.adjStart[i + 1] = this.adjStart[i] + deg[i];
    this.adj = new Int32Array(this.adjStart[this.n]);
    const fill = this.adjStart.slice(0, this.n);
    for (const [a, b] of uniq) { this.adj[fill[a]++] = b; this.adj[fill[b]++] = a; }
    this.g = new Float32Array(this.n); this.f = new Float32Array(this.n);
    this.parent = new Int32Array(this.n); this.state = new Uint8Array(this.n); this.stack = new Int32Array(this.n);
  }

  /** nächster Knoten zu (x, z) */
  nearest(x: number, z: number): number {
    let best = -1, bd = Infinity;
    for (let i = 0; i < this.n; i++) { const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  }

  /**
   * Weg von (sx, sz) nach (tx, tz): Knoten-Folge des Netzes plus Ziel, flach als x, z in `out` (Länge = 2 × Punkte); gibt die Zahl der
   * Punkte zurück (0 = kein Weg). Liegen Start und Ziel am selben Knoten, geht es direkt.
   */
  path(sx: number, sz: number, tx: number, tz: number, out: Float32Array): number {
    const a = this.nearest(sx, sz), b = this.nearest(tx, tz);
    if (a < 0 || b < 0) return 0;
    let n = 0;
    const put = (x: number, z: number) => { if (n * 2 + 1 < out.length) { out[n * 2] = x; out[n * 2 + 1] = z; n++; } };
    if (a === b || Math.hypot(tx - sx, tz - sz) < 2.2) { put(tx, tz); return n; }
    const { g, f, parent, state } = this;
    state.fill(0);
    g[a] = 0; f[a] = Math.hypot(this.x[a] - this.x[b], this.z[a] - this.z[b]); parent[a] = -1; state[a] = 1;
    for (;;) {
      // offener Knoten mit kleinstem f (das Netz hat einige Hundert Knoten – lineare Suche reicht)
      let cur = -1, cf = Infinity;
      for (let i = 0; i < this.n; i++) if (state[i] === 1 && f[i] < cf) { cf = f[i]; cur = i; }
      if (cur < 0) return 0;
      if (cur === b) break;
      state[cur] = 2;
      for (let k = this.adjStart[cur]; k < this.adjStart[cur + 1]; k++) {
        const m = this.adj[k];
        if (state[m] === 2) continue;
        const ng = g[cur] + Math.hypot(this.x[m] - this.x[cur], this.z[m] - this.z[cur]);
        if (state[m] === 1 && ng >= g[m]) continue;
        g[m] = ng; f[m] = ng + Math.hypot(this.x[m] - this.x[b], this.z[m] - this.z[b]); parent[m] = cur; state[m] = 1;
      }
    }
    let k = 0;
    for (let c = b; c >= 0; c = parent[c]) this.stack[k++] = c;
    // vom Start: den ersten Knoten überspringen, wenn der zweite näher liegt (kein Zurücklaufen)
    let i0 = k - 1;
    if (i0 >= 1) {
      const c0 = this.stack[i0], c1 = this.stack[i0 - 1];
      const d0 = Math.hypot(this.x[c1] - sx, this.z[c1] - sz), seg = Math.hypot(this.x[c1] - this.x[c0], this.z[c1] - this.z[c0]);
      if (d0 < seg) i0--;
    }
    for (let i = i0; i >= 0; i--) put(this.x[this.stack[i]], this.z[this.stack[i]]);
    put(tx, tz);
    return n;
  }

  /** Zahl der Zusammenhangskomponenten (Test: 1 = jedes Ziel ist erreichbar) */
  components(): number {
    const lab = new Int32Array(this.n).fill(-1);
    let c = 0;
    for (let s = 0; s < this.n; s++) {
      if (lab[s] >= 0) continue;
      let top = 0; this.stack[top++] = s; lab[s] = c;
      while (top) {
        const v = this.stack[--top];
        for (let k = this.adjStart[v]; k < this.adjStart[v + 1]; k++) { const m = this.adj[k]; if (lab[m] < 0) { lab[m] = c; this.stack[top++] = m; } }
      }
      c++;
    }
    return c;
  }
}
