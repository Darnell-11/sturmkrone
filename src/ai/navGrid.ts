import { coastK, type Blocker, type WalkIsland } from '../world/islandGround';
import { ROOF, roofHeight } from '../world/roofFields';

/**
 * Begehbarkeits-Netz (NavMesh als Raster) einer Insel für Gegner und Crew.
 *  - Zellen 0,6 m (Festland: 1 m); gesperrt sind Meer (außerhalb der Küstenlinie) und alle runden Hindernisse (Häuser, Felsen, Bäume, Kisten)
 *  - Freiraum je Zelle (Abstand zum nächsten Hindernis in Metern, Chamfer-Distanztransformation):
 *    jede Figur plant mit ihrem eigenen Radius, große Gegner nehmen keine engen Gassen
 *  - A*-Suche (8 Nachbarn, keine Ecken schneiden) mit vorab angelegten Puffern – keine Speicheranforderung je Suche
 *  - Weg wird mit Sichtlinien geglättet (String Pulling), die Figur läuft direkte Linien statt Zickzack
 */
/**
 * Rechteck-Kollider im Raster: Dünne Wände (Hausmauern, Festungsmauern, Zäune, oft 0,2 m) trafen früher nur jede dritte Zellmitte und ließen
 * Lücken, durch die die Wegfindung Pfade plante, die an der echten Wand endeten (Offiziere und Trupps hingen fest). Jetzt zählt jede Seite
 * mindestens eine halbe Zelle: die Wand ist im Raster lückenlos, dicke Kollider bleiben unverändert.
 */
export function inThinBox(b: { x: number; z: number; hw?: number; hd?: number; yaw?: number }, x: number, z: number, cell: number): boolean {
  const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0);
  const dx = x - b.x, dz = z - b.z;
  // Konservativ: gesperrt ist jede Zelle, die der Quader berührt (die Zelle als Quadrat, ihre Ausdehnung entlang der Quader-Achsen kommt dazu).
  // Nur die Zellmitte zu prüfen ließ zwischen zwei aneinanderstoßenden Mauerstücken (0,1 bis 0,3 m Fuge) ein Zellband frei:
  // die Wegfindung plante durch die „Tür“, die echte Wand hielt die Figur auf (Burgring der Raids, Offiziere und Trupps hingen davor fest).
  const ext = cell * 0.5 * (Math.abs(c) + Math.abs(s));
  return Math.abs(dx * c - dz * s) <= (b.hw ?? 0) + ext && Math.abs(dx * s + dz * c) <= (b.hd ?? 0) + ext;
}

/** 6.0: Kästchen (m) der Kollider-Suche für die genaue Prüfung kurzer Strecken */
const NEAR = 8;
const NONE: readonly Blocker[] = [];

/** Liegt der Punkt im Kollider (`pad` = Zugabe in m)? */
function inBlocker(b: Blocker, x: number, z: number, pad: number): boolean {
  const dx = x - b.x, dz = z - b.z;
  if (b.hw === undefined) return dx * dx + dz * dz < (b.r + pad) ** 2;
  if (dx * dx + dz * dz > (b.r + pad) ** 2) return false;
  const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0);
  return Math.abs(dx * c - dz * s) < b.hw + pad && Math.abs(dx * s + dz * c) < (b.hd ?? 0) + pad;
}

/** 6.0: Gebiete für so viele verschiedene Figurengrößen merken; ab so vielen Feldern prüft die Suche, ob das Ziel erreichbar ist */
const ZONE_KEEP = 4;
const ZONE_PROBE = 2500;

export class NavGrid {
  readonly cell: number;
  readonly ox: number;
  readonly oz: number;
  readonly w: number;
  readonly h: number;
  /** Freiraum in Metern (0 = gesperrt) */
  readonly clear: Float32Array;
  // A*-Puffer (Marke statt Löschen: seen[i] === search heißt „in dieser Suche angefasst“)
  private g: Float32Array;
  private f: Float32Array;
  private parent: Int32Array;
  private seen: Uint32Array;
  private closed: Uint32Array;
  private heap: Int32Array;
  private heapN = 0;
  private search = 0;
  private tmp: Int32Array;

  constructor(readonly island: WalkIsland, cell?: number) {
    // große Länder (Festland) mit gröberem Raster: sonst über eine Million Zellen und ein spürbarer Ruck beim Landgang
    // Mega-Inseln (über 250 m Radius): 1,6 m, sonst wären es über eine Million Zellen
    // Kaiser-Zitadellen (über 450 m, 4.5D): 2 m; 6.0: Raid-Festungen (310 m) 1,25 m, sonst schließt das Raster einzelne Gassen der Straßensperren
    this.cell = cell ?? (island.r > 450 ? 2 : island.r > 330 ? 1.6 : island.r > 250 ? 1.25 : island.r > 150 ? 1 : 0.6);
    let cmax = 0;
    for (let i = 0; i < 64; i++) cmax = Math.max(cmax, coastK(island.coast, (i / 64) * Math.PI * 2));
    const R = island.r * cmax * 1.06 + 2;
    this.ox = island.x - R;
    this.oz = island.z - R;
    this.w = this.h = Math.ceil((R * 2) / this.cell);
    const n = this.w * this.h;
    this.clear = new Float32Array(n);
    this.g = new Float32Array(n);
    this.f = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.seen = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    this.heap = new Int32Array(n);
    this.tmp = new Int32Array(512);
    this.rasterize();
  }

  private rasterize() {
    const { w, h, cell, island } = this;
    const INF = 1e9;
    const d = this.clear;
    // 1. Land innerhalb der Küste (die Figuren dürfen bis 104 % der Küste laufen, geplant wird bis 101 %)
    // 6.0: Winkel und Küstenfaktor nur im Küstenband rechnen (tief im Land und weit draußen steht das Ergebnis fest)
    let k0 = Infinity, k1 = 0;
    for (let i = 0; i < 256; i++) { const k = coastK(island.coast, (i / 256) * Math.PI * 2); if (k < k0) k0 = k; if (k > k1) k1 = k; }
    const in2 = (island.r * k0 * 0.95) ** 2, out2 = (island.r * k1 * 1.08) ** 2;
    for (let j = 0; j < h; j++) {
      const z = this.oz + (j + 0.5) * cell;
      for (let i = 0; i < w; i++) {
        const x = this.ox + (i + 0.5) * cell;
        const dx = x - island.x, dz = z - island.z, r2 = dx * dx + dz * dz;
        if (r2 < in2) { d[j * w + i] = INF; continue; }
        if (r2 > out2) { d[j * w + i] = 0; continue; }
        const r = Math.sqrt(r2);
        const edge = island.r * coastK(island.coast, Math.atan2(dz, dx)) * 1.01;
        d[j * w + i] = r < edge ? INF : 0;
      }
    }
    // 2. Hindernisse einbrennen
    for (const b of island.blockers) {
      const i0 = Math.max(0, Math.floor((b.x - b.r - this.ox) / cell)), i1 = Math.min(w - 1, Math.floor((b.x + b.r - this.ox) / cell));
      const j0 = Math.max(0, Math.floor((b.z - b.r - this.oz) / cell)), j1 = Math.min(h - 1, Math.floor((b.z + b.r - this.oz) / cell));
      for (let j = j0; j <= j1; j++) {
        const z = this.oz + (j + 0.5) * cell;
        for (let i = i0; i <= i1; i++) {
          const x = this.ox + (i + 0.5) * cell;
          if (b.hw !== undefined ? inThinBox(b, x, z, cell) : (x - b.x) ** 2 + (z - b.z) ** 2 < Math.max(b.r, cell * 0.5) ** 2) d[j * w + i] = 0;
        }
      }
    }
    // 6.0: das Feld unter der Mitte eines Kolliders ist immer gesperrt – kleine Fässer und Pfosten trafen im groben Raster großer Inseln keine Feldmitte
    // und standen dann in einem „freien“ Feld: zwei Fässer nebeneinander wurden zur Falle
    for (const b of island.blockers) { const i = this.ci(b.x), j = this.cj(b.z); if (i >= 0 && j >= 0 && i < w && j < h) d[j * w + i] = 0; }
    this.burnGaps();
    this.burnRoofs();
    // 3. Abstand zum nächsten gesperrten Feld (zwei Durchgänge, Gewichte 1 und √2)
    const D = Math.SQRT2;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (d[k] === 0) continue;
      let v = d[k];
      if (i > 0) v = Math.min(v, d[k - 1] + 1);
      if (j > 0) {
        v = Math.min(v, d[k - w] + 1);
        if (i > 0) v = Math.min(v, d[k - w - 1] + D);
        if (i < w - 1) v = Math.min(v, d[k - w + 1] + D);
      }
      if (i === 0 || j === 0 || i === w - 1 || j === h - 1) v = Math.min(v, 1);
      d[k] = v;
    }
    for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) {
      const k = j * w + i;
      if (d[k] === 0) continue;
      let v = d[k];
      if (i < w - 1) v = Math.min(v, d[k + 1] + 1);
      if (j < h - 1) {
        v = Math.min(v, d[k + w] + 1);
        if (i < w - 1) v = Math.min(v, d[k + w + 1] + D);
        if (i > 0) v = Math.min(v, d[k + w - 1] + D);
      }
      d[k] = v;
    }
    // in Meter: Abstand Zellmitte zu Hindernis-Zellrand
    for (let k = 0; k < d.length; k++) if (d[k] > 0) d[k] = (d[k] - 0.5) * cell;
  }

  /**
   * 6.0: Dach- und Treppenflanken einbrennen. Wer am Boden steht, prallt nicht nur an Kollidern ab, sondern auch an jeder Fläche eines Bauwerks, die
   * höher als eine Stufe über seinen Füßen liegt (`roofWall`: Wange einer Mauertreppe, tief gezogenes Dach). Das Raster kannte nur die Kollider: Wege
   * führten in die Lücke zwischen Mauer und Treppe, dort schoben sich beide Regeln gegenseitig den Läufer zu und er kam nie an.
   */
  private burnRoofs() {
    const { island, cell, w, h, clear: d } = this, roofs = island.roofs;
    if (!roofs?.length) return;
    const o = cell * 0.5;
    for (const r of roofs) {
      const i0 = Math.max(0, this.ci(r.x - r.r)), i1 = Math.min(w - 1, this.ci(r.x + r.r)), j0 = Math.max(0, this.cj(r.z - r.r)), j1 = Math.min(h - 1, this.cj(r.z + r.r));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * w + i;
        if (d[k] === 0) continue;
        const x = this.ox + (i + 0.5) * cell, z = this.oz + (j + 0.5) * cell, y = island.field ? island.field(x - island.x, z - island.z) : r.y;
        if (y < r.eave - ROOF.step) continue;
        const top = y + ROOF.step;
        if (roofHeight(r, x, z) > top || roofHeight(r, x - o, z - o) > top || roofHeight(r, x + o, z - o) > top || roofHeight(r, x - o, z + o) > top || roofHeight(r, x + o, z + o) > top) d[k] = 0;
      }
    }
  }

  /**
   * 6.0: Lücken zwischen zwei runden Hindernissen (Stämme, Felsen, Fässer), durch die keine Figur passt, sind zu: im groben Raster galt ein Feld dazwischen
   * als frei, der Weg führte hindurch und die Figur blieb zwischen den Stämmen stecken.
   */
  private burnGaps() {
    const { cell, w, h, clear: d } = this;
    if (cell < 0.9) return;
    for (const b of this.island.blockers) {
      if (b.hw !== undefined) continue;
      for (let bi = -1; bi <= 1; bi++) for (let bj = -1; bj <= 1; bj++) for (const o of this.blockersAt(b.x + bi * NEAR, b.z + bj * NEAR)) {
        if (o === b || o.hw !== undefined || o.x < b.x || (o.x === b.x && o.z <= b.z)) continue;
        const dx = o.x - b.x, dz = o.z - b.z, l = Math.hypot(dx, dz), gap = l - b.r - o.r;
        if (gap <= 0 || gap >= 0.86) continue;
        for (let s = b.r; s <= l - o.r + 0.2; s += 0.2) { const i = this.ci(b.x + (dx / l) * s), j = this.cj(b.z + (dz / l) * s); if (i >= 0 && j >= 0 && i < w && j < h) d[j * w + i] = 0; }
      }
    }
  }

  private near: Map<number, Blocker[]> | null = null;
  private blockersAt(x: number, z: number): readonly Blocker[] {
    if (!this.near) {
      this.near = new Map();
      for (const b of this.island.blockers) for (let i = Math.floor((b.x - b.r - this.ox) / NEAR); i <= Math.floor((b.x + b.r - this.ox) / NEAR); i++) for (let j = Math.floor((b.z - b.r - this.oz) / NEAR); j <= Math.floor((b.z + b.r - this.oz) / NEAR); j++) {
        const k = i * 4096 + j, l = this.near.get(k);
        if (l) l.push(b); else this.near.set(k, [b]);
      }
    }
    return this.near.get(Math.floor((x - this.ox) / NEAR) * 4096 + Math.floor((z - this.oz) / NEAR)) ?? NONE;
  }

  /** 6.0: führt die kurze Strecke durch keinen Kollider (genau gerechnet, nicht im Raster)? */
  private passes(ax: number, az: number, bx: number, bz: number): boolean {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2));
    for (let s = 1; s <= n; s++) {
      const x = ax + ((bx - ax) * s) / n, z = az + ((bz - az) * s) / n;
      for (const b of this.blockersAt(x, z)) if (inBlocker(b, x, z, 0.12) && !inBlocker(b, ax, az, 0.12)) return false;
    }
    return true;
  }

  private ci(x: number) { return Math.floor((x - this.ox) / this.cell); }
  private cj(z: number) { return Math.floor((z - this.oz) / this.cell); }

  /** Freiraum an einem Punkt (Meter; 0 außerhalb) */
  clearAt(x: number, z: number) {
    const i = this.ci(x), j = this.cj(z);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return 0;
    return this.clear[j * this.w + i];
  }

  /** Freie Sichtlinie / freier Gang für eine Figur mit diesem Radius? */
  lineClear(ax: number, az: number, bx: number, bz: number, radius: number) {
    const { cell, w, h, clear } = this, need = radius * 0.9;
    // 6.0: jedes Feld prüfen, das die Strecke berührt (vorher Stichproben alle halbe Feldbreite: die Linie schnitt gesperrte Ecken, und zwischen zwei
    // Fässern oder an einer Mauerecke lief die Figur gegen das Hindernis)
    const px = (ax - this.ox) / cell, pz = (az - this.oz) / cell, dx = (bx - ax) / cell, dz = (bz - az) / cell;
    let i = Math.floor(px), j = Math.floor(pz);
    const ei = Math.floor(px + dx), ej = Math.floor(pz + dz), si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
    const ti = dx !== 0 ? Math.abs(1 / dx) : Infinity, tj = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let mi = dx !== 0 ? (dx > 0 ? i + 1 - px : px - i) * ti : Infinity, mj = dz !== 0 ? (dz > 0 ? j + 1 - pz : pz - j) * tj : Infinity;
    // Sichtlinien (Radius fast 0) zählen das eigene Feld nicht: wer an einer Mauer lehnt, sieht trotzdem hinaus
    let first = need < 0.1;
    for (let n = Math.abs(ei - i) + Math.abs(ej - j); ; n--) {
      if (!first && (i < 0 || j < 0 || i >= w || j >= h || clear[j * w + i] < need)) return false;
      first = false;
      if (n <= 0) return true;
      if (mi < mj) { mi += ti; i += si; } else { mj += tj; j += sj; }
    }
  }

  /** Nächstes begehbares Feld (Spiralsuche) – Zellindex oder −1 */
  private nearestCell(x: number, z: number, need: number, maxRing = 8, side = false) {
    const i0 = this.ci(x), j0 = this.cj(z);
    // 6.0: auf derselben Seite der Wand bleiben – das nächste freie Feld lag oft jenseits der Mauer, an der der Läufer steht: der Weg begann dann drüben
    if (side && this.clearAt(x, z) < need) for (let r = 1; r <= Math.min(maxRing, 5); r++) {
      let best = -1, bd = Infinity;
      for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) {
        if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r || i < 0 || j < 0 || i >= this.w || j >= this.h) continue;
        const k = j * this.w + i;
        if (this.clear[k] < need) continue;
        const cx = this.ox + (i + 0.5) * this.cell, cz = this.oz + (j + 0.5) * this.cell, dd = Math.hypot(cx - x, cz - z);
        if (dd < bd && this.passes(x, z, cx, cz)) { bd = dd; best = k; }
      }
      if (best >= 0) return best;
    }
    for (let r = 0; r <= maxRing; r++) {
      let best = -1, bd = Infinity;
      for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) {
        if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue;
        if (i < 0 || j < 0 || i >= this.w || j >= this.h) continue;
        const k = j * this.w + i;
        if (this.clear[k] < need) continue;
        const dd = (i - i0) ** 2 + (j - j0) ** 2;
        if (dd < bd) { bd = dd; best = k; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  /** Begehbaren Punkt in der Nähe in out schreiben (z. B. Spawn oder Patrouillenziel) */
  snap(x: number, z: number, radius: number, out: { x: number; z: number }) {
    const k = this.nearestCell(x, z, radius * 0.9, 12);
    if (k < 0) { out.x = x; out.z = z; return false; }
    out.x = this.ox + ((k % this.w) + 0.5) * this.cell;
    out.z = this.oz + (Math.floor(k / this.w) + 0.5) * this.cell;
    return true;
  }

  // ---------- Zusammenhängende Gebiete ----------

  /**
   * 6.0: Gebietsnummer je Feld für einen Freiraum (0 = gesperrt). Diagonale Schritte verlangen zwei freie Nachbarn, also reicht die Vierer-Nachbarschaft.
   * Ein unerreichbares Ziel (Schütze auf dem Wehrgang, Punkt im Haus, Schiff auf See) ließ die Suche sonst die halbe Insel absuchen (60 000 Felder, rund 10 ms).
   */
  private readonly zones: { need: number; id: Uint16Array }[] = [];
  /** Felder der letzten Suche (Messung, Tests) */
  nodes = 0;
  private zonesOf(need: number, make: boolean): Uint16Array | null {
    const at = this.zones.findIndex((q) => q.need === need);
    if (at >= 0) { const q = this.zones[at]; if (at > 0) { this.zones.splice(at, 1); this.zones.unshift(q); } return q.id; }
    if (!make) return null;
    const { w, h, clear, heap: stack } = this, id = new Uint16Array(w * h);
    let nr = 0;
    for (let k0 = 0; k0 < id.length; k0++) {
      if (id[k0] || clear[k0] < need) continue;
      if (nr < 65535) nr++;
      let n = 0;
      stack[n++] = k0; id[k0] = nr;
      while (n > 0) {
        const k = stack[--n], i = k % w;
        if (i > 0 && !id[k - 1] && clear[k - 1] >= need) { id[k - 1] = nr; stack[n++] = k - 1; }
        if (i < w - 1 && !id[k + 1] && clear[k + 1] >= need) { id[k + 1] = nr; stack[n++] = k + 1; }
        if (k >= w && !id[k - w] && clear[k - w] >= need) { id[k - w] = nr; stack[n++] = k - w; }
        if (k < w * (h - 1) && !id[k + w] && clear[k + w] >= need) { id[k + w] = nr; stack[n++] = k + w; }
      }
    }
    this.zones.unshift({ need, id });
    if (this.zones.length > ZONE_KEEP) this.zones.length = ZONE_KEEP;
    return id;
  }

  /** Feld des Gebiets `zone`, das dem Feld `t` am nächsten liegt (`s` liegt im Gebiet und begrenzt die Suche) */
  private nearestInZone(id: Uint16Array, zone: number, t: number, s: number): number {
    const { w, h } = this, i0 = t % w, j0 = Math.floor(t / w);
    let best = s, bd = ((s % w) - i0) ** 2 + (Math.floor(s / w) - j0) ** 2;
    for (let r = 1; r * r < bd; r++) {
      for (let j = Math.max(0, j0 - r); j <= Math.min(h - 1, j0 + r); j++) {
        const edge = j === j0 - r || j === j0 + r;
        for (let i = i0 - r; i <= i0 + r; i += edge ? 1 : r * 2) {
          if (i < 0 || i >= w || id[j * w + i] !== zone) continue;
          const dd = (i - i0) ** 2 + (j - j0) ** 2;
          if (dd < bd) { bd = dd; best = j * w + i; }
        }
      }
    }
    return best;
  }

  // ---------- A* ----------

  private push(k: number) {
    const hp = this.heap, f = this.f;
    let i = this.heapN++;
    hp[i] = k;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (f[hp[p]] <= f[k]) break;
      hp[i] = hp[p]; hp[p] = k; i = p;
    }
  }

  private pop() {
    const hp = this.heap, f = this.f;
    const top = hp[0];
    const last = hp[--this.heapN];
    let i = 0;
    const n = this.heapN;
    if (n > 0) {
      hp[0] = last;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < n && f[hp[l]] < f[hp[m]]) m = l;
        if (r < n && f[hp[r]] < f[hp[m]]) m = r;
        if (m === i) break;
        hp[i] = hp[m]; hp[m] = last; i = m;
      }
    }
    return top;
  }

  /**
   * Weg von (sx, sz) nach (tx, tz) für eine Figur mit Radius r. Ergebnis (geglättete Wegpunkte ohne Start) in out.
   * Ist das Ziel unerreichbar, führt der Weg zum erreichbaren Feld, das dem Ziel am nächsten liegt.
   */
  findPath(sx: number, sz: number, tx: number, tz: number, radius: number, out: NavPath, maxNodes = 60000): boolean {
    out.n = 0; out.i = 0;
    const need = radius * 0.9;
    const s = this.nearestCell(sx, sz, need, 4, true);
    let t = this.nearestCell(tx, tz, need, 8, true);
    if (s < 0 || t < 0) return false;
    const w = this.w;
    // liegt das Ziel in einem anderen Gebiet, geht der Weg gleich zum nächstgelegenen Feld des eigenen
    let reach = true;
    const other = (id: Uint16Array) => { if (id[t] === id[s]) return false; t = this.nearestInZone(id, id[s], t, s); reach = false; return true; };
    const known = this.zonesOf(need, false);
    if (known) other(known);
    const tI = t % w, tJ = Math.floor(t / w);
    const hOf = (k: number) => { const dx = Math.abs((k % w) - tI), dz = Math.abs(Math.floor(k / w) - tJ); return (dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz)); };
    const id = ++this.search;
    const { g, f, parent, seen, closed, clear } = this;
    this.heapN = 0;
    // leicht gewichtete Heuristik (1,2): deutlich weniger Knoten um Festungsmauern herum, Wege höchstens ein paar Prozent länger
    const HW = 1.2;
    g[s] = 0; f[s] = HW * hOf(s); parent[s] = -1; seen[s] = id;
    this.push(s);
    let best = s, bestH = hOf(s), nodes = 0;
    let found = false;
    let probe = !known;
    while (this.heapN > 0 && nodes++ < maxNodes) {
      // lange Suche: einmal nachsehen, ob es überhaupt einen Weg gibt (die Gebiete entstehen erst hier, die meisten Wege brauchen sie nie)
      if (probe && nodes > ZONE_PROBE) {
        probe = false;
        // die Gebiete nutzen den Stapel der Suche: offene Felder verwerfen und mit dem erreichbaren Ziel neu beginnen, sonst weitersuchen
        const open = this.heap.slice(0, this.heapN), n = this.heapN, id = this.zonesOf(need, true)!;
        if (other(id)) {
          if (t === s) { found = true; break; }
          return this.findPath(sx, sz, tx, tz, radius, out, maxNodes);
        }
        this.heap.set(open); this.heapN = n;
      }
      const k = this.pop();
      if (closed[k] === id) continue;
      closed[k] = id;
      if (k === t) { found = true; break; }
      const h = (f[k] - g[k]) / HW;
      if (h < bestH) { bestH = h; best = k; }
      const i = k % w, j = (k - i) / w;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= w || nj >= this.h) continue;
        const nk = nj * w + ni;
        if (clear[nk] < need || closed[nk] === id) continue;
        // diagonal nur, wenn beide Nachbarn frei sind (keine Ecken schneiden)
        if (di && dj && (clear[j * w + ni] < need || clear[nj * w + i] < need)) continue;
        const ng = g[k] + (di && dj ? Math.SQRT2 : 1);
        if (seen[nk] === id && ng >= g[nk]) continue;
        seen[nk] = id; g[nk] = ng; parent[nk] = k;
        f[nk] = ng + HW * hOf(nk);
        this.push(nk);
      }
    }
    this.nodes = nodes;
    if (!found) t = best;
    else if (!reach) found = false;
    // Zellkette rückwärts einsammeln
    const chain = this.chain(t);
    if (chain < 1) return found;
    // Glätten: vom aktuellen Anker aus den weitesten noch sichtbaren Punkt nehmen
    const cx = (k: number) => this.ox + ((k % w) + 0.5) * this.cell;
    const cz = (k: number) => this.oz + (Math.floor(k / w) + 0.5) * this.cell;
    let ax = sx, az = sz, a = 0;
    const last = chain - 1;
    // 6.0: wer an einer Wand oder in einer Ecke steht (eigenes Feld gesperrt), geht zuerst auf das freie Startfeld hinaus
    if (this.clearAt(sx, sz) < need) { ax = cx(this.tmp[0]); az = cz(this.tmp[0]); out.push(ax, az); }
    while (a < last && out.n < NavPath.MAX) {
      let pick = a + 1;
      for (let b = last; b > a + 1; b--) {
        if (this.lineClear(ax, az, cx(this.tmp[b]), cz(this.tmp[b]), radius)) { pick = b; break; }
      }
      ax = cx(this.tmp[pick]); az = cz(this.tmp[pick]);
      out.push(ax, az);
      a = pick;
    }
    // genaues Ziel als letzter Punkt, wenn erreichbar
    if (found && out.n < NavPath.MAX && this.lineClear(ax, az, tx, tz, radius)) out.push(tx, tz);
    return found;
  }

  /** Zellkette Start→Ziel in tmp (Länge zurück); lange Ketten werden ausgedünnt */
  private chain(t: number) {
    let n = 0;
    for (let k = t; k >= 0; k = this.parent[k]) n++;
    const step = Math.max(1, Math.ceil(n / this.tmp.length));
    let m = Math.ceil(n / step);
    const len = m;
    let idx = 0;
    for (let k = t; k >= 0; k = this.parent[k], idx++) {
      if (idx % step === 0 && m > 0) this.tmp[--m] = k;
    }
    return len;
  }
}

/** Wegpunkte einer Figur (fester Speicher) */
export class NavPath {
  static readonly MAX = 48;
  readonly pts = new Float32Array(NavPath.MAX * 2);
  n = 0;
  i = 0;
  push(x: number, z: number) { this.pts[this.n * 2] = x; this.pts[this.n * 2 + 1] = z; this.n++; }
}

// ---------- Netze je Insel (die zwei zuletzt benutzten bleiben im Speicher) ----------
const cache: NavGrid[] = [];
const blockerCount = new WeakMap<NavGrid, number>();

export function navForIsland(isl: WalkIsland): NavGrid {
  let n = cache.find((c) => c.island === isl);
  // neu bauen, wenn inzwischen Hindernisse dazugekommen sind (Insel-Ausstattung wird nachgeladen)
  if (n && blockerCount.get(n) !== isl.blockers.length) { cache.splice(cache.indexOf(n), 1); n = undefined; }
  if (!n) {
    n = new NavGrid(isl);
    blockerCount.set(n, isl.blockers.length);
    cache.unshift(n);
    if (cache.length > 2) cache.length = 2;
  } else if (cache[0] !== n) { cache.splice(cache.indexOf(n), 1); cache.unshift(n); }
  return n;
}

/** Begehbarkeits-Netz einer Insel freigeben (die Insel wird abgebaut: Streaming); beim nächsten Gebrauch entsteht es neu */
export function releaseNavForIsland(isl: WalkIsland): void {
  const i = cache.findIndex((c) => c.island === isl);
  if (i >= 0) cache.splice(i, 1);
}

/**
 * Lenkt eine Figur zu einem Ziel: bei freier Sicht direkt, sonst über den A*-Weg (alle 0,5 s oder bei
 * deutlich verschobenem Ziel neu geplant). Ergebnis: Richtung (Einheitsvektor) in out, Restweg als Rückgabe.
 */
/** Sekunden ohne Fortschritt, nach denen ein Offizier oder Trupp aus einer Klemme befreit wird (Treppen, Planken, schmale Tore, Masten) */
export const WEDGE_AFTER = 2.5;

/** Boden, den `unstick` kennt: wie `Ground.constrain` */
export interface UnstickGround { constrain(x: number, z: number, r?: number, y?: number): { x: number; z: number } }

/**
 * Befreiung aus einer Klemme: sucht in der Nähe einen freien Punkt, der dem Ziel nicht ferner liegt (zum Ziel hin und seitlich, 2,2 und 3,6 m),
 * sonst setzt er auf das Ziel, wenn es höchstens 12 m weg und begehbar ist. Liefert den neuen Standort oder null.
 */
export function unstick(ground: UnstickGround, x: number, z: number, gx: number, gz: number, r: number, y: number, out: { x: number; z: number } = { x: 0, z: 0 }): { x: number; z: number } | null {
  const base = Math.atan2(gx - x, gz - z), cur = Math.hypot(gx - x, gz - z);
  let best = Infinity, found = false;
  for (const dist of [2.2, 3.6]) for (const da of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4]) {
    const px = x + Math.sin(base + da) * dist, pz = z + Math.cos(base + da) * dist;
    const c = ground.constrain(px, pz, r, y);
    if (Math.hypot(c.x - px, c.z - pz) > 0.15) continue;
    const d = Math.hypot(gx - c.x, gz - c.z);
    if (d > cur + 1 || d >= best) continue;
    best = d; out.x = c.x; out.z = c.z; found = true;
  }
  if (found) return out;
  if (cur < 12) {
    const c = ground.constrain(gx, gz, r, y);
    if (Math.hypot(c.x - gx, c.z - gz) < 3) { out.x = c.x; out.z = c.z; return out; }
  }
  return null;
}

export class NavAgent {
  readonly path = new NavPath();
  private repath = 0;
  private gx = NaN;
  private gz = NaN;
  private direct = true;
  /** Hängt die Figur fest (kaum Fortschritt trotz Bewegung)? */
  private stuckT = 0;
  private lx = 0;
  private lz = 0;
  /** Zeit ohne nennenswerten Fortschritt trotz Bewegungswunsch (sinkt nur langsam): ab `WEDGE_AFTER` gilt die Figur als verkeilt */
  private wedgeT = 0;
  get wedged() { return this.wedgeT > WEDGE_AFTER; }
  clearWedge() { this.wedgeT = 0; this.stuckT = 0; this.repath = 0; }

  steer(nav: NavGrid | null, x: number, z: number, gx: number, gz: number, radius: number, dt: number, out: { x: number; z: number }): number {
    const dist = Math.hypot(gx - x, gz - z);
    out.x = 0; out.z = 0;
    if (dist < 0.05) return 0;
    this.repath -= dt;
    // Feststecken erkennen: kaum bewegt seit der letzten Planung
    const moved = Math.hypot(x - this.lx, z - this.lz);
    this.lx = x; this.lz = z;
    this.stuckT = moved < 0.2 * dt ? this.stuckT + dt : Math.max(0, this.stuckT - dt);
    this.wedgeT = moved < 0.2 * dt ? this.wedgeT + dt : Math.max(0, this.wedgeT - dt * 2);
    if (!nav) { out.x = (gx - x) / dist; out.z = (gz - z) / dist; return dist; }
    const goalMoved = Math.hypot(gx - this.gx, gz - this.gz) > Math.max(1.2, dist * 0.15);
    if (this.repath <= 0 || goalMoved || this.stuckT > 0.6) {
      this.repath = 0.45 + Math.random() * 0.2;
      this.gx = gx; this.gz = gz;
      this.stuckT = 0;
      this.direct = nav.lineClear(x, z, gx, gz, radius);
      if (!this.direct) nav.findPath(x, z, gx, gz, radius, this.path);
    }
    if (this.direct || this.path.n === 0) { out.x = (gx - x) / dist; out.z = (gz - z) / dist; return dist; }
    const p = this.path;
    // nächsten Wegpunkt überspringen, sobald er erreicht oder der übernächste schon frei sichtbar ist
    while (p.i < p.n) {
      const wx = p.pts[p.i * 2], wz = p.pts[p.i * 2 + 1];
      const d = Math.hypot(wx - x, wz - z);
      if (d < 0.45 + radius * 0.5) { p.i++; continue; }
      if (p.i + 1 < p.n && d < 2.5 && nav.lineClear(x, z, p.pts[p.i * 2 + 2], p.pts[p.i * 2 + 3], radius)) { p.i++; continue; }
      break;
    }
    if (p.i >= p.n) { out.x = (gx - x) / dist; out.z = (gz - z) / dist; return dist; }
    const wx = p.pts[p.i * 2] - x, wz = p.pts[p.i * 2 + 1] - z;
    const wd = Math.hypot(wx, wz) || 1;
    out.x = wx / wd; out.z = wz / wd;
    let rest = wd;
    for (let k = p.i; k + 1 < p.n; k++) rest += Math.hypot(p.pts[k * 2 + 2] - p.pts[k * 2], p.pts[k * 2 + 3] - p.pts[k * 2 + 1]);
    return rest;
  }

  /** Plan verwerfen (z. B. nach Rückstoß oder Zielwechsel) */
  reset() { this.repath = 0; this.path.n = 0; this.path.i = 0; }
}
