// Patch 4.9.8a-Rescue – „Geschlossener Baugrund“: ein Höhenfeld-Gelände, aus dem Zellen herausgenommen werden (unter Stützmauern, an
// Treppen), bleibt trotzdem wasserdicht.
//
// Das Geländenetz ist ein einseitiges Höhenfeld; darunter liegt kein Boden (das Meer ist unter dem Inselkern ausgespart). Eine ausgelassene
// Zelle lag bisher als ebene Platte 3 cm unter ihrem tiefsten Eckpunkt – an den Kanten zu den Nachbarn blieb ein senkrechter Spalt offen,
// durch den man bis auf den türkisen Meeresgrund sah (4.9.8a-Final). Jetzt schließt jede ausgelassene Zelle ihre vier Kanten mit einer
// senkrechten Schürze: zu gezeichneten (und nicht gezeichneten) Nachbarn von der Platte genau bis zu den gemeinsamen Eckhöhen, zu
// ausgelassenen Nachbarn von der tieferen bis zur höheren Platte. Alle Kanten treffen sich in denselben Eckpunkten – das Netz ist bis auf
// die Unterkante des Felsrumpfs geschlossen (`auditWatertight`, Test `tests/ankerWatertight.test.ts`).
//
// Rein (ohne three.js): Listen hinein, Listen heraus. Wiederverwendbar für jede Insel mit Raster in cm (`GroundGrid`).

/** Höhenraster in cm mit Zellen-Auslass (Zelle k = Eckpunkt k und seine Nachbarn +1, +nx, +nx+1) */
export interface GroundGrid {
  readonly nx: number;
  readonly nz: number;
  readonly x0: number;
  readonly z0: number;
  readonly h: ArrayLike<number>;
  readonly skip: ArrayLike<number>;
}

/** Puffer eines Netzes (Lage, Normale, Farbe, Indizes) */
export interface MeshLists {
  pos: number[];
  nor: number[];
  col: number[];
  idx: number[];
}

export const BAUGRUND = {
  /** Platte einer ausgelassenen Zelle unter ihrem tiefsten Eckpunkt (m) */
  plateDrop: 0.03,
  /** Schürzen etwas dunkler als der Grund (senkrechter Erd- bzw. Felsanschnitt) */
  skirtShade: 0.62,
  /** dunkle Sicherheitsplatte unter dem Stadtkern: Höhe (m), Rastergröße (Feldzellen), Mindesthöhe aller Feldpunkte im Block (m), Farbe */
  underY: -2.5,
  underCell: 8,
  underMin: 0.3,
  underCol: [0.12, 0.11, 0.1] as readonly [number, number, number],
} as const;

/** wird die Zelle gezeichnet (ein Eckpunkt über der Wasserlinie `seaCut` in cm)? */
export function drawnCell(g: GroundGrid, i: number, j: number, seaCut: number): boolean {
  if (i < 0 || j < 0 || i >= g.nx - 1 || j >= g.nz - 1) return false;
  const k = j * g.nx + i, h = g.h;
  return Math.max(h[k], h[k + 1], h[k + g.nx], h[k + g.nx + 1]) > seaCut;
}

/** Höhe der Platte einer ausgelassenen Zelle (m) */
export function plateY(g: GroundGrid, k: number): number {
  const h = g.h;
  return Math.min(h[k], h[k + 1], h[k + g.nx], h[k + g.nx + 1]) * 0.01 - BAUGRUND.plateDrop;
}

/**
 * Senkrechtes Viereck auf der Rasterkante A → B von unten (ya0, yb0) bis oben (ya1, yb1); die Vorderseite zeigt in (ox, oz).
 * Dieselbe Umlauf-Regel wie der Felsrumpf in `ankerTerrain.ts`.
 */
function wall(out: MeshLists, ax: number, az: number, ya0: number, ya1: number, bx: number, bz: number, yb0: number, yb1: number, ox: number, oz: number, c: readonly number[]): void {
  const b = out.pos.length / 3;
  out.pos.push(ax, ya1, az, bx, yb1, bz, bx, yb0, bz, ax, ya0, az);
  for (let q = 0; q < 4; q++) { out.nor.push(ox, 0, oz); out.col.push(c[0], c[1], c[2]); }
  const ex = bx - ax, ez = bz - az, cr = ez * ox - ex * oz;
  if (cr > 0) out.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); else out.idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
}

/**
 * Eine ausgelassene Zelle (i, j) geschlossen zeichnen: ebene Platte plus Schürzen an allen vier Kanten. `tint` = Farbe des Grunds an der Zelle.
 * Die Eckpunkte liegen exakt auf den Rasterpunkten (x0 + i, h · 0,01, z0 + j) wie die gezeichneten Nachbarn.
 */
export function pushClosedCell(g: GroundGrid, i: number, j: number, seaCut: number, tint: readonly number[], out: MeshLists): void {
  const { nx, x0, z0, h } = g, k = j * nx + i, y = plateY(g, k), b = out.pos.length / 3;
  out.pos.push(x0 + i, y, z0 + j, x0 + i + 1, y, z0 + j, x0 + i, y, z0 + j + 1, x0 + i + 1, y, z0 + j + 1);
  for (let q = 0; q < 4; q++) { out.nor.push(0, 1, 0); out.col.push(tint[0], tint[1], tint[2]); }
  out.idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
  const s = BAUGRUND.skirtShade, c = [tint[0] * s, tint[1] * s, tint[2] * s];
  // Kanten: [Nachbar di, dj, Ecke A (ia, ja), Ecke B (ib, jb), Richtung in die Zelle]
  const E: readonly (readonly number[])[] = [
    [0, -1, i, j, i + 1, j, 0, 1],
    [0, 1, i, j + 1, i + 1, j + 1, 0, -1],
    [-1, 0, i, j, i, j + 1, 1, 0],
    [1, 0, i + 1, j, i + 1, j + 1, -1, 0],
  ];
  for (const [di, dj, ia, ja, ib, jb, ox, oz] of E) {
    const ni = i + di, nj = j + dj, nk = nj * nx + ni;
    const nSkip = drawnCell(g, ni, nj, seaCut) && !!g.skip[nk];
    if (nSkip) {
      // zwei Platten: die tiefere zeichnet die Stufe bis zur höheren
      const yn = plateY(g, nk);
      if (yn > y) wall(out, x0 + ia, z0 + ja, y, yn, x0 + ib, z0 + jb, y, yn, ox, oz, c);
      continue;
    }
    // gezeichneter Nachbar (oder Rand, dort setzt der Felsrumpf an den Eckhöhen an): bis genau auf die gemeinsamen Eckpunkte
    wall(out, x0 + ia, z0 + ja, y, h[ja * nx + ia] * 0.01, x0 + ib, z0 + jb, y, h[jb * nx + ib] * 0.01, ox, oz, c);
  }
}

/**
 * Dunkle Sicherheitsplatte unter dem Kern: je Block von `underCell` × `underCell` Feldzellen ein Viereck auf `underY`, wo alle Feldpunkte
 * des Blocks über `underMin` liegen (nur unter festem Land, nie unter Strand oder Wasser). Ein zweites Netz unter dem geschlossenen
 * Baugrund – es zeigt sich nur, wenn trotzdem einmal ein Spalt aufgeht. Liefert die Zahl der Blöcke.
 */
export function pushUnderbody(g: GroundGrid, out: MeshLists): number {
  const { nx, nz, x0, z0, h } = g, B = BAUGRUND.underCell, lim = BAUGRUND.underMin * 100, y = BAUGRUND.underY, c = BAUGRUND.underCol;
  let n = 0;
  for (let bj = 0; bj + B < nz; bj += B) for (let bi = 0; bi + B < nx; bi += B) {
    let ok = true;
    for (let j = bj; j <= bj + B && ok; j++) for (let i = bi; i <= bi + B && ok; i++) ok = h[j * nx + i] > lim;
    if (!ok) continue;
    const b = out.pos.length / 3;
    out.pos.push(x0 + bi, y, z0 + bj, x0 + bi + B, y, z0 + bj, x0 + bi, y, z0 + bj + B, x0 + bi + B, y, z0 + bj + B);
    for (let q = 0; q < 4; q++) { out.nor.push(0, 1, 0); out.col.push(c[0], c[1], c[2]); }
    out.idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    n++;
  }
  return n;
}

/** Ergebnis von `auditWatertight` */
export interface WatertightReport {
  /** Kanten insgesamt */
  edges: number;
  /** offene Kanten (nur ein Dreieck) über der Unterkante */
  open: number;
  /** Kanten mit mehr als zwei Dreiecken */
  over: number;
  /** Lage einiger offener Kanten (Mitte) */
  samples: [number, number, number][];
}

/**
 * Kanten-Prüfung eines Netzes aus mehreren Teilen (Lage + Indizes je Teil): jede Kante, die nicht auf der Unterkante `floorY` liegt, muss
 * an genau zwei Dreiecken hängen. Ecken werden auf 1 mm gerastert (gleiche Rasterpunkte aus verschiedenen Kacheln fallen zusammen).
 */
export function auditWatertight(parts: readonly { pos: ArrayLike<number>; idx: ArrayLike<number> }[], floorY: number): WatertightReport {
  const vid = new Map<string, number>(), cnt = new Map<string, number>(), mid = new Map<string, [number, number, number]>();
  // senkrechte Kanten getrennt: wo drei Schürzen an einer Ecke stehen (Platte, Nachbarplatte, Grund), teilen sie dieselbe Senkrechte
  // in verschieden lange Stücke (T-Stoß) – dicht ist sie, wenn jede Höhe dort von einer geraden Zahl Kanten gedeckt ist
  const vert = new Map<string, number[]>();
  const q = (v: number) => Math.round(v * 1000);
  const key = (p: ArrayLike<number>, i: number) => `${q(p[i * 3])},${q(p[i * 3 + 1])},${q(p[i * 3 + 2])}`;
  for (const { pos, idx } of parts) {
    const id = new Int32Array(pos.length / 3);
    for (let i = 0; i < id.length; i++) {
      const k = key(pos, i);
      let v = vid.get(k);
      if (v === undefined) { v = vid.size; vid.set(k, v); }
      id[i] = v;
    }
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      // Dreiecke ohne Fläche zählen nicht
      if (id[a] === id[b] || id[b] === id[c] || id[a] === id[c]) continue;
      for (const [u, w] of [[a, b], [b, c], [c, a]]) {
        if (q(pos[u * 3]) === q(pos[w * 3]) && q(pos[u * 3 + 2]) === q(pos[w * 3 + 2])) {
          const lk = `${q(pos[u * 3])},${q(pos[u * 3 + 2])}`, y0 = q(pos[u * 3 + 1]), y1 = q(pos[w * 3 + 1]);
          let list = vert.get(lk);
          if (!list) vert.set(lk, (list = []));
          list.push(Math.min(y0, y1), Math.max(y0, y1));
          continue;
        }
        const p = id[u], q2 = id[w], e = p < q2 ? `${p}:${q2}` : `${q2}:${p}`;
        cnt.set(e, (cnt.get(e) ?? 0) + 1);
        // (Mitte in x/z, höhere Ecke in y: nur Kanten ganz auf der Unterkante sind erlaubt offen)
        if (!mid.has(e)) mid.set(e, [(pos[u * 3] + pos[w * 3]) / 2, Math.max(pos[u * 3 + 1], pos[w * 3 + 1]), (pos[u * 3 + 2] + pos[w * 3 + 2]) / 2]);
      }
    }
  }
  let open = 0, over = 0;
  const samples: [number, number, number][] = [];
  for (const [e, n] of cnt) {
    if (n === 2) continue;
    const m = mid.get(e)!;
    if (n > 2) { over++; continue; }
    if (m[1] <= floorY + 0.01) continue;
    open++;
    if (samples.length < 20) samples.push(m);
  }
  // Senkrechten: Deckung je Teilstück zwischen allen Bruchpunkten
  for (const [lk, list] of vert) {
    const ys = [...new Set(list)].sort((a, b) => a - b);
    for (let s = 0; s + 1 < ys.length; s++) {
      const y0 = ys[s], y1 = ys[s + 1];
      let c = 0;
      for (let r = 0; r < list.length; r += 2) if (list[r] <= y0 && list[r + 1] >= y1) c++;
      if (c % 2 === 0) continue;
      if (y1 <= Math.round(floorY * 1000) + 10) continue;
      open++;
      if (samples.length < 20) { const [x, z] = lk.split(',').map((v) => +v / 1000); samples.push([x, y1 / 1000, z]); }
    }
  }
  return { edges: cnt.size + vert.size, open, over, samples };
}
