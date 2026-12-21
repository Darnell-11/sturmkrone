/**
 * 5.0a-3: Zugang zu allen Decks – reine Prüfung ohne three.js (Node-Tests und Prüfrunde im Browser).
 *
 * - **Antrittsflächen:** vor jeder Antrittskante (Niedergang oben und unten, Achterdeck- und Back-Treppen oben und unten) liegt eine ebene
 *   Fläche `DECK_ACCESS.landing` tief und mindestens so breit (seitlich verschiebbar, solange sie die ganze Treppe umfasst). Darin steht keine
 *   Requisite; ein Mast (Bauteil, nicht verschiebbar) darf erst hinter der Standfläche `stand` beginnen.
 * - **Lauftest:** der Spieler-Zylinder (r = 0,35 m) läuft ohne Sprung vom Steuerrad über die Achterdeck-Treppe, das Hauptdeck und den
 *   Niedergang ins Unterdeck (Zone 3) zur Plankenkiste und zu den Lecks, wieder hinauf zu den Lenzpumpen und zurück ans Steuerrad – mit
 *   derselben Bewegung wie `PlayerFoot.move` (freier Läufer, `constrain` mit Fußhöhe) und derselben Bodenhaftung wie die Engine
 *   (`groundFollow`: Absturz ab `stepDown`). Hängenbleiben = kein Fortschritt zum nächsten Wegpunkt in `stallT` Sekunden.
 * Die Wege plant ein Rasterpfad (`cell`) mit `planClear` Abstand zu jeder Wand; gelaufen wird mit dem echten `DeckGround.constrain`.
 */
import { DeckGround, type DeckWall, type ForeDeck, type QuarterDeck } from './islandGround';
import { lowerHalfAt, type LowerDeck } from '../data/shipSockets';
import { ACTION_TUNING } from '../data/actionKit';
import { DECK_LANDING } from '../data/shipGoldMaster';

export const DECK_ACCESS = {
  /** Tiefe und Mindestbreite der freien Antrittsfläche vor jeder Treppe (m) */
  landing: DECK_LANDING.depth,
  /** Standfläche vor der Kante, die auch ein Mast frei lassen muss (Spieler-Durchmesser + Rand) */
  stand: DECK_LANDING.stand,
  /** Spieler-Zylinder (`PlayerFoot.radius`) */
  playerR: 0.35,
  /** Abstand der geplanten Wege zu jeder Wand; Rückfall für enge Stellen */
  planClear: 0.42,
  planClearMin: 0.37,
  /** Rasterweite der Wegplanung */
  cell: 0.05,
  /** Antrittsfläche beginnt so weit vor der Kante (die Kante selbst trägt Süll oder Vorderwand) */
  edgeSkip: 0.08,
  /** Höhen-Toleranz „eben“ */
  levelTol: 0.03,
  /** Hängenbleiben: in so vielen Sekunden weniger als `stallMin` näher an den Wegpunkt */
  stallT: 1.2,
  stallMin: 0.05,
  /** Gehtempo des Lauftests (Joggen der Engine) und Logiktakt */
  speed: ACTION_TUNING.run,
  dt: 1 / 60,
  /** Reichweite zum Arbeitspunkt eines Lecks (Spiel 1,35 m, hier mit 5 cm Rand) */
  leakReach: 1.3,
} as const;

/** Achsenparalleler Kasten im Schiffsraum (Mitte, halbe Ausdehnung) */
export interface DeckBox { cx: number; cz: number; hx: number; hz: number; cabin?: boolean }

/** Alles, was die Prüfung vom Schiff braucht (Schiffsraum; aus dem `ShipModel` oder einer Aufnahme) */
export interface DeckData {
  L: number;
  deckY: number;
  halfWidth(z: number): number;
  blockers: DeckBox[];
  quarter?: QuarterDeck | null;
  fore?: ForeDeck | null;
  lower?: LowerDeck | null;
  /** Bauteile (Mastkragen) unter den Blockern: dürfen hinter der Standfläche stehen */
  masts?: DeckBox[];
  /** Wegziele: Steuerrad (z der Radachse), Lenzpumpen-Stand, Plankenkiste-Stand, Lecks als Arbeitspunkte (`leakWorkPoint`, Schiffsraum, y absolut) */
  helmZ: number;
  pumps: { x: number; z: number }[];
  crate: { x: number; z: number } | null;
  leaks: { x: number; y: number; z: number }[];
}

export interface StairEnd {
  id: string;
  zone: 0 | 1 | 3;
  /** Mitte der Antrittskante, Breite der Treppe, Kante (z) und Richtung von der Treppe weg (±z) */
  x: number; w: number; edge: number; dir: 1 | -1;
  /** Höhe der Fläche vor der Kante über dem Hauptdeck */
  level: number;
  /** Gegenende derselben Treppe und der Lauf dazwischen (z der anderen Kante) */
  other: string; run: [number, number];
}

export interface LandingResult {
  id: string;
  ok: boolean;
  /** Seitliche Verschiebung der Fläche, freie Tiefe vor der Kante (bis zur ersten Wand in Treppenbreite), Mast-Abstand */
  off: number; free: number; mast: number | null;
  /** Grund (deutsch), wenn nicht ok */
  why: string;
}

export interface WalkLeg { from: string; to: string; ok: boolean; t: number; len: number; why: string; at?: [number, number] }
export interface WalkResult { ok: boolean; legs: WalkLeg[]; snags: number; falls: number; jumps: 0; time: number; dist: number; minClear: number }

/** Ein `DeckGround` auf einem ruhenden Schiff im Ursprung (Kurs 0, kein Seegang): Welt = Schiffsraum, y = Höhe im Schiffsraum */
export function staticDeck(d: DeckData): DeckGround {
  const group = { position: { y: 0 }, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, updateMatrixWorld() {} };
  return new DeckGround({
    x: 0, z: 0, heading: 0, cls: { L: d.L },
    model: { deckY: d.deckY, group, halfWidth: (z: number) => d.halfWidth(z), quarter: d.quarter ?? undefined, fore: d.fore ?? null, blockers: d.blockers, lower: d.lower ?? null },
  });
}

/** Alle Antrittskanten (Niedergang, Achterdeck-Treppen, Back-Treppen; je oben und unten) */
export function stairEnds(d: DeckData): StairEnd[] {
  const out: StairEnd[] = [];
  const lo = d.lower;
  if (lo) {
    const st = lo.stair, s = st.zTop >= st.zBot ? 1 : -1;
    out.push({ id: 'Niedergang oben', zone: 0, x: st.x, w: st.w, edge: st.zTop, dir: s as 1 | -1, level: 0, other: 'Niedergang unten', run: [st.zTop, st.zBot] });
    out.push({ id: 'Niedergang unten', zone: 3, x: st.x, w: st.w, edge: st.zBot, dir: -s as 1 | -1, level: lo.drop, other: 'Niedergang oben', run: [st.zBot, st.zTop] });
  }
  const q = d.quarter;
  if (q) {
    q.stairX.forEach((sx, i) => {
      const n = q.stairX.length > 1 ? ` ${sx < 0 ? 'Stb' : 'Bb'}` : '';
      const fx = sx + Math.sign(sx) * (q.flare ?? 0);
      out.push({ id: `Achterdeck${n} unten`, zone: 0, x: fx, w: q.stairW, edge: q.z1 + q.stairLen, dir: 1, level: 0, other: `Achterdeck${n} oben`, run: [q.z1 + q.stairLen, q.z1] });
      out.push({ id: `Achterdeck${n} oben`, zone: 1, x: sx, w: q.stairW, edge: q.z1, dir: -1, level: q.top, other: `Achterdeck${n} unten`, run: [q.z1, q.z1 + q.stairLen] });
      void i;
    });
  }
  const f = d.fore;
  if (f) {
    for (const sx of f.stairX) {
      const n = f.stairX.length > 1 ? ` ${sx < 0 ? 'Stb' : 'Bb'}` : '';
      out.push({ id: `Back${n} unten`, zone: 0, x: sx, w: f.stairW, edge: f.z0 - f.stairLen, dir: -1, level: 0, other: `Back${n} oben`, run: [f.z0 - f.stairLen, f.z0] });
      out.push({ id: `Back${n} oben`, zone: 0, x: sx, w: f.stairW, edge: f.z0, dir: 1, level: f.top, other: `Back${n} unten`, run: [f.z0, f.z0 - f.stairLen] });
    }
  }
  return out;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 - 1e-6 && b0 < a1 - 1e-6;

/** Gehört die Wand zur Treppe selbst (Wangen, Süll, Rückseite, Geländer am Lauf)? */
function ownWall(w: DeckWall, e: StairEnd): boolean {
  const xa = e.x - e.w / 2 - 0.2, xb = e.x + e.w / 2 + 0.2;
  const za = Math.min(e.run[0], e.run[1]) - 0.2, zb = Math.max(e.run[0], e.run[1]) + 0.2;
  return w.cx - w.hx >= xa && w.cx + w.hx <= xb && w.cz - w.hz >= za && w.cz + w.hz <= zb;
}

// ein Mast ist jeder Kasten um eine Mastmitte in Kragengröße (das Spiel legt zum Kragen noch die Mastsäule des Modells mit ±3 cm)
const isMast = (w: DeckWall, masts: readonly DeckBox[]) => masts.some((m) => Math.abs(m.cx - w.cx) < 1e-3 && Math.abs(m.cz - w.cz) < 1e-3 && Math.abs(m.hx - w.hx) < 0.06 && Math.abs(w.hx - w.hz) < 1e-3);

/** Grenze des begehbaren Bodens (|x|) einer Zone an z; −1 = außerhalb */
function bound(d: DeckData, zone: number, z: number): number {
  if (zone === 3) { const lo = d.lower; return lo && z >= lo.z0 && z <= lo.z1 ? lowerHalfAt(lo, z) : -1; }
  const q = d.quarter;
  if (zone === 1) return q && z <= q.z1 && z >= q.z0 + 0.35 ? d.halfWidth(z) * 0.86 : -1;
  if (q && z < q.z1 - 1e-6) return -1;
  return z <= d.L / 2 * 0.93 ? d.halfWidth(z) * 0.85 : -1;
}

/** Höhe über dem Hauptdeck, auf der ein Läufer mit Fußhöhe `lvl` an (x, z) steht */
function levelAt(g: DeckGround, d: DeckData, x: number, z: number, lvl: number): number { return g.height(x, z, d.deckY + lvl + 0.05) - d.deckY; }

/** Antrittsfläche einer Kante prüfen */
export function landingOf(g: DeckGround, d: DeckData, e: StairEnd, walls: readonly DeckWall[]): LandingResult {
  const K = DECK_ACCESS, masts = d.masts ?? [];
  const W = Math.max(K.landing, e.w);
  const z0 = e.edge + e.dir * K.edgeSkip, z1 = e.edge + e.dir * K.landing;
  const za = Math.min(z0, z1), zb = Math.max(z0, z1);
  // freie Tiefe in Treppenbreite und Mast-Abstand (über alle Wände, die nicht zur Treppe gehören)
  let free: number = K.landing, mast: number | null = null;
  for (const w of walls) {
    if (ownWall(w, e) || !overlap(w.cx - w.hx, w.cx + w.hx, e.x - e.w / 2, e.x + e.w / 2)) continue;
    const near = e.dir > 0 ? w.cz - w.hz - e.edge : e.edge - (w.cz + w.hz);
    if (near < -0.02 || near >= K.landing) continue;
    if (isMast(w, masts)) mast = mast === null ? near : Math.min(mast, near);
    free = Math.min(free, Math.max(0, near));
  }
  const span = Math.max(0, (W - e.w) / 2);
  let why = '';
  for (let k = 0; k <= Math.round(span / 0.05) * 2; k++) {
    const off = span === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.05;
    if (Math.abs(off) > span + 1e-6) continue;
    const xa = e.x + off - W / 2, xb = e.x + off + W / 2;
    let bad = '';
    // Boden: innerhalb der Bordwand und eben
    for (let z = za; z <= zb + 1e-6 && !bad; z += 0.1) {
      const b = bound(d, e.zone, z);
      if (b < 0 || Math.max(Math.abs(xa), Math.abs(xb)) > b + 1e-3) bad = `Bordwand/Schott bei z ${z.toFixed(2)}`;
      for (let x = xa; x <= xb + 1e-6 && !bad; x += 0.1) {
        const lv = levelAt(g, d, x, z, e.level);
        if (Math.abs(lv - e.level) > K.levelTol) bad = `nicht eben bei (${x.toFixed(2)}, ${z.toFixed(2)}): ${lv.toFixed(2)} statt ${e.level.toFixed(2)}`;
      }
    }
    if (!bad) for (const w of walls) {
      if (ownWall(w, e) || !overlap(w.cx - w.hx, w.cx + w.hx, xa, xb) || !overlap(w.cz - w.hz, w.cz + w.hz, za, zb)) continue;
      if (isMast(w, masts)) {
        const near = e.dir > 0 ? w.cz - w.hz - e.edge : e.edge - (w.cz + w.hz);
        if (near >= K.stand - 1e-6) continue;
        bad = `Mast schon ${near.toFixed(2)} m vor der Kante`;
      } else bad = `Hindernis (${w.cx.toFixed(2)}, ${w.cz.toFixed(2)} ± ${w.hx.toFixed(2)}/${w.hz.toFixed(2)})`;
      break;
    }
    if (!bad) return { id: e.id, ok: true, off, free, mast, why: '' };
    if (!why) why = bad;
  }
  return { id: e.id, ok: false, off: 0, free, mast, why };
}

/** Alle Antrittsflächen eines Schiffs */
export function landingAudit(d: DeckData, g = staticDeck(d)): LandingResult[] {
  const byZone = new Map<number, DeckWall[]>();
  return stairEnds(d).map((e) => {
    let w = byZone.get(e.zone);
    if (!w) { w = g.wallsIn(e.zone); byZone.set(e.zone, w); }
    return landingOf(g, d, e, w);
  });
}

// ---------------------------------------------------------------- Wegplanung (Raster je Zone) und Lauf

interface Grid { zone: number; lvl: number; x0: number; z0: number; nx: number; nz: number; clear: Float32Array }

/** Abstand eines Punkts zur nächsten Wand (Kasten) */
function wallDist(walls: readonly DeckWall[], x: number, z: number): number {
  let m = Infinity;
  for (const w of walls) {
    const dx = Math.max(0, Math.abs(x - w.cx) - w.hx), dz = Math.max(0, Math.abs(z - w.cz) - w.hz);
    m = Math.min(m, Math.hypot(dx, dz));
  }
  return m;
}

/** Freiraum je Rasterzelle einer Zone (Wände, Bordwand, Ebene) */
function gridOf(g: DeckGround, d: DeckData, zone: 0 | 1 | 3, lvl: number): Grid {
  const C = DECK_ACCESS.cell, L = d.L;
  let hw = 0;
  for (let z = -L / 2; z <= L / 2; z += 0.5) hw = Math.max(hw, d.halfWidth(z));
  const x0 = -hw, z0 = -L / 2, nx = Math.ceil((2 * hw) / C) + 1, nz = Math.ceil(L / C) + 1;
  const walls = g.wallsIn(zone);
  const clear = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    const z = z0 + j * C, b = bound(d, zone, z);
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * C;
      let c = b < 0 ? 0 : Math.max(0, b - Math.abs(x));
      if (c > 0 && Math.abs(levelAt(g, d, x, z, lvl) - lvl) > DECK_ACCESS.levelTol) c = 0;
      if (c > 0) c = Math.min(c, wallDist(walls, x, z));
      clear[j * nx + i] = c;
    }
  }
  // Abstand zu Höhenwechseln (Treppenlöcher, Rampen, Kastell-Kanten): als Hindernis mit derselben Distanz wie Wände
  const flat = new Uint8Array(nx * nz);
  for (let k = 0; k < nx * nz; k++) flat[k] = clear[k] > 0 ? 1 : 0;
  const R = Math.ceil(0.5 / C);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (!flat[k]) continue;
    let m = clear[k];
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= nz || flat[jj * nx + ii]) continue;
      const dd = Math.hypot(di, dj) * C - C / 2;
      if (dd < m) m = Math.max(0, dd);
    }
    clear[k] = m;
  }
  return { zone, lvl, x0, z0, nx, nz, clear };
}

function cellOf(G: Grid, x: number, z: number): number {
  const i = Math.round((x - G.x0) / DECK_ACCESS.cell), j = Math.round((z - G.z0) / DECK_ACCESS.cell);
  return i < 0 || j < 0 || i >= G.nx || j >= G.nz ? -1 : j * G.nx + i;
}
const posOf = (G: Grid, k: number): [number, number] => [G.x0 + (k % G.nx) * DECK_ACCESS.cell, G.z0 + Math.floor(k / G.nx) * DECK_ACCESS.cell];

/** Nächste Zelle mit Freiraum ≥ need um (x, z) (Suche im Umkreis von 1,5 m) */
function snap(G: Grid, x: number, z: number, need: number, maxR = 1.5): number {
  let best = -1, bd = Infinity;
  const R = Math.ceil(maxR / DECK_ACCESS.cell), c = cellOf(G, x, z), R2 = (maxR / DECK_ACCESS.cell) ** 2;
  if (c < 0) return -1;
  const ci = c % G.nx, cj = Math.floor(c / G.nx);
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
    const i = ci + di, j = cj + dj;
    if (i < 0 || j < 0 || i >= G.nx || j >= G.nz) continue;
    const k = j * G.nx + i;
    if (G.clear[k] < need) continue;
    const dd = di * di + dj * dj;
    if (dd <= R2 && dd < bd) { bd = dd; best = k; }
  }
  return best;
}

/** A* auf dem Raster (8 Nachbarn) mit Mindest-Freiraum; Ergebnis als Wegpunkte (geglättet über Sichtlinien) */
function plan(G: Grid, a: number, b: number, need: number): [number, number][] | null {
  if (a < 0 || b < 0) return null;
  const N = G.nx * G.nz, gs = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const [bx, bz] = posOf(G, b);
  const h = (k: number) => { const [x, z] = posOf(G, k); return Math.hypot(x - bx, z - bz); };
  // binärer Heap über (f, k)
  const heap: number[] = [], fs: number[] = [];
  const push = (k: number, f: number) => { heap.push(k); fs.push(f); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (fs[p] <= fs[i]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; [fs[p], fs[i]] = [fs[i], fs[p]]; i = p; } };
  const pop = () => {
    const k = heap[0], lk = heap.pop()!, lf = fs.pop()!;
    if (heap.length) { heap[0] = lk; fs[0] = lf; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && fs[l] < fs[m]) m = l; if (r < heap.length && fs[r] < fs[m]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; [fs[m], fs[i]] = [fs[i], fs[m]]; i = m; } }
    return k;
  };
  gs[a] = 0; push(a, h(a));
  const C = DECK_ACCESS.cell;
  while (heap.length) {
    const k = pop();
    if (done[k]) continue;
    done[k] = 1;
    if (k === b) break;
    const i = k % G.nx, j = Math.floor(k / G.nx);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= G.nx || jj >= G.nz) continue;
      const n = jj * G.nx + ii;
      if (done[n] || G.clear[n] < need) continue;
      const ng = gs[k] + C * (di && dj ? Math.SQRT2 : 1);
      if (ng < gs[n]) { gs[n] = ng; from[n] = k; push(n, ng + h(n)); }
    }
  }
  if (!done[b]) return null;
  const cells: number[] = [];
  for (let k = b; k >= 0; k = from[k]) cells.push(k);
  cells.reverse();
  // Sichtlinien-Glättung (Raster-Prüfung entlang der Strecke)
  const sees = (p: number, q: number) => {
    const [x0, z0] = posOf(G, p), [x1, z1] = posOf(G, q);
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (C / 2));
    for (let s = 1; s < n; s++) { const c = cellOf(G, x0 + (x1 - x0) * s / n, z0 + (z1 - z0) * s / n); if (c < 0 || G.clear[c] < need) return false; }
    return true;
  };
  const out: [number, number][] = [posOf(G, cells[0])];
  let cur = 0;
  while (cur < cells.length - 1) {
    let nxt = cells.length - 1;
    while (nxt > cur + 1 && !sees(cells[cur], cells[nxt])) nxt--;
    out.push(posOf(G, cells[nxt]));
    cur = nxt;
  }
  return out;
}

/** Fußpunkt vor einer Antrittskante: auf der Treppenachse, so weit vorn wie möglich (0,36 … 0,8 m) mit dem meisten Freiraum */
function standPoint(G: Grid, e: StairEnd): [number, number] {
  let best: [number, number] = [e.x, e.edge + e.dir * 0.4], bc = -1;
  for (let t = 0.36; t <= 0.8 + 1e-6; t += 0.04) {
    const z = e.edge + e.dir * t, c = cellOf(G, e.x, z);
    const cl = c < 0 ? 0 : Math.min(G.clear[c], 0.5);
    if (cl > bc + 1e-3) { bc = cl; best = [e.x, z]; }
  }
  return best;
}

/** Lauf eines Spieler-Zylinders (ohne Sprung) über eine Wegpunkt-Folge; Zustand (x, y, z) wird fortgeschrieben */
function walkLeg(g: DeckGround, st: { x: number; y: number; z: number }, pts: readonly [number, number][], out: WalkLeg, minClear: { v: number }, walls: (zone: number) => readonly DeckWall[]) {
  const K = DECK_ACCESS, T = ACTION_TUNING;
  let t = 0, len = 0;
  for (let n = 0; n < pts.length; n++) {
    const [tx, tz] = pts[n], last = n === pts.length - 1, reach = last ? 0.12 : 0.25;
    let best = Math.hypot(tx - st.x, tz - st.z), since = 0;
    for (let guard = 0; guard < 60 * 40; guard++) {
      const dx = tx - st.x, dz = tz - st.z, dl = Math.hypot(dx, dz);
      if (dl <= reach) break;
      const step = Math.min(dl, K.speed * K.dt);
      // wie `PlayerFoot.move`: freier Läufer mit Fußhöhe, kleine Schritte direkt über `constrain`
      const c = g.constrain(st.x + (dx / dl) * step, st.z + (dz / dl) * step, K.playerR, st.y, true);
      len += Math.hypot(c.x - st.x, c.z - st.z);
      st.x = c.x; st.z = c.z;
      // Bodenhaftung wie `ActionCombatEngine.groundFollow`
      const h = g.height(st.x, st.z, st.y);
      if (h < st.y - T.stepDown) { out.ok = false; out.why = `Absturz ${(st.y - h).toFixed(2)} m`; out.at = [st.x, st.z]; out.t = t; out.len = len; return; }
      st.y += (h - st.y) * Math.min(1, K.dt * 18);
      t += K.dt;
      const zn = g.zoneAt(st.x, st.z, st.y);
      minClear.v = Math.min(minClear.v, wallDist(walls(zn), st.x, st.z));
      const nd = Math.hypot(tx - st.x, tz - st.z);
      if (nd < best - K.stallMin) { best = nd; since = 0; } else if ((since += K.dt) > K.stallT) {
        out.ok = false; out.why = `hängt fest ${nd.toFixed(2)} m vor dem Wegpunkt`; out.at = [st.x, st.z]; out.t = t; out.len = len; return;
      }
    }
  }
  out.t = t; out.len = len;
}

/**
 * Lauftest eines Schiffs: Steuerrad → Achterdeck-Treppe → Hauptdeck → Niedergang → Unterdeck (Kiste, Lecks) → zurück hinauf → Lenzpumpen →
 * Achterdeck-Treppe → Steuerrad. Ohne Sprung; jeder Abschnitt einzeln protokolliert.
 */
export function walkAudit(d: DeckData, g = staticDeck(d)): WalkResult {
  const K = DECK_ACCESS;
  const ends = stairEnds(d), end = (id: string) => ends.find((e) => e.id === id)!;
  const q = d.quarter, lo = d.lower;
  const grids = new Map<number, Grid>();
  const gridFor = (zone: 0 | 1 | 3) => {
    let G = grids.get(zone);
    if (!G) { G = gridOf(g, d, zone, zone === 1 ? q?.top ?? 0 : zone === 3 ? lo?.drop ?? 0 : 0); grids.set(zone, G); }
    return G;
  };
  const wallCache = new Map<number, DeckWall[]>();
  const walls = (zone: number) => { let w = wallCache.get(zone); if (!w) { w = g.wallsIn(zone); wallCache.set(zone, w); } return w; };
  const legs: WalkLeg[] = [];
  const minClear = { v: Infinity };
  // Start: am Steuerrad (wie `SeaWorld.goDeck`: Radachse − 0,15 m, aus den Wänden geschoben)
  const zone0: 0 | 1 = q ? 1 : 0;
  const lvl0 = zone0 === 1 ? q!.top : 0;
  const s0 = g.constrain(0, d.helmZ - 0.15, K.playerR, d.deckY + lvl0, true);
  const st = { x: s0.x, y: d.deckY + lvl0, z: s0.z };
  const helm: [number, number] = [st.x, st.z];
  let here = 'Steuerrad';
  // Weg in der aktuellen Zone zu einem Ziel (geplant), danach laufen
  const go = (zone: 0 | 1 | 3, to: [number, number], name: string) => {
    const G = gridFor(zone);
    const leg: WalkLeg = { from: here, to: name, ok: true, t: 0, len: 0, why: '' };
    let path: [number, number][] | null = null;
    for (const need of [K.planClear, K.planClearMin]) {
      path = plan(G, snap(G, st.x, st.z, need), snap(G, to[0], to[1], need), need);
      if (path) break;
    }
    if (!path) { leg.ok = false; leg.why = 'kein Weg mit Freiraum ≥ 0,37 m (Rasterplanung)'; leg.at = [st.x, st.z]; legs.push(leg); here = name; return false; }
    path.push(to);
    walkLeg(g, st, path, leg, minClear, walls);
    legs.push(leg); here = name;
    return leg.ok;
  };
  // Treppe: geradeaus auf der Achse vom Fußpunkt der einen Kante zum Fußpunkt der anderen
  const stair = (a: StairEnd, b: StairEnd) => {
    const Gb = gridFor(b.zone);
    const leg: WalkLeg = { from: a.id, to: b.id, ok: true, t: 0, len: 0, why: '' };
    const sb = standPoint(Gb, b);
    walkLeg(g, st, [[a.x, a.edge + a.dir * 0.2], [b.x, b.edge - b.dir * 0.2], sb], leg, minClear, walls);
    const zn = g.zoneAt(st.x, st.z, st.y);
    if (leg.ok && zn !== b.zone) { leg.ok = false; leg.why = `endet in Zone ${zn} statt ${b.zone}`; }
    legs.push(leg); here = b.id;
    return leg.ok;
  };
  const toEnd = (e: StairEnd) => go(e.zone, standPoint(gridFor(e.zone), e), e.id);
  const qTop = ends.find((e) => e.id.startsWith('Achterdeck') && e.id.endsWith('oben'));
  const qBot = qTop ? end(qTop.other) : null;
  const nTop = ends.find((e) => e.id === 'Niedergang oben'), nBot = ends.find((e) => e.id === 'Niedergang unten');
  run: {
    if (qTop && qBot) { if (!toEnd(qTop) || !stair(qTop, qBot)) break run; }
    if (!nTop || !nBot) break run;
    if (!toEnd(nTop) || !stair(nTop, nBot)) break run;
    if (d.crate) go(3, [d.crate.x, d.crate.z], 'Plankenkiste');
    for (let i = 0; i < d.leaks.length; i++) {
      const lk = d.leaks[i], G3 = gridFor(3);
      // Reichweite wie im Spiel (`REACH_BREACH` 1,35 m in damageControlLive) mit 5 cm Rand
      const k = snap(G3, lk.x, lk.z, K.playerR + 0.02, K.leakReach);
      if (k < 0) { legs.push({ from: here, to: `Leck ${i + 1}`, ok: false, t: 0, len: 0, why: 'kein Stand in Reichweite des Lecks' }); continue; }
      go(3, posOf(G3, k), `Leck ${i + 1}`);
    }
    if (!toEnd(nBot) || !stair(nBot, nTop)) break run;
    d.pumps.forEach((pm, i) => { const G0 = gridFor(0); const k = snap(G0, pm.x, pm.z, K.playerR + 0.02); if (k >= 0) go(0, posOf(G0, k), `Lenzpumpe ${i + 1}`); });
    if (qTop && qBot) { if (!toEnd(qBot) || !stair(qBot, qTop)) break run; go(1, helm, 'Steuerrad'); }
  }
  const bad = legs.filter((l) => !l.ok);
  return {
    ok: bad.length === 0 && legs.length > 0, legs, snags: bad.filter((l) => l.why.startsWith('hängt') || l.why.startsWith('kein')).length,
    falls: bad.filter((l) => l.why.startsWith('Absturz')).length, jumps: 0,
    time: legs.reduce((s, l) => s + l.t, 0), dist: legs.reduce((s, l) => s + l.len, 0), minClear: minClear.v,
  };
}
