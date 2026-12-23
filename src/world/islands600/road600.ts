// Inseln 6.0 – Pflasterstraßen: gewölbte Fahrbahn aus dem Natursteinpflaster des Hafens mit ausgefahrenen Spuren und dunklen Rinnen, beidseits einzelne
// Bordsteine (ungleich lang, hoch und verkantet, hier und da fehlt einer), am Rand wächst Gras durch die Fugen. Das Gelände darunter sinkt um eine
// Handbreit (`Form600.sink`), damit das Pflaster genau auf Laufhöhe liegt. Oberflächen kommen mit dem Insel-Kit: bis dahin liegt festgetretene Erde da.
import { BufferAttribute, BufferGeometry, Mesh, type Group } from 'three';
import { clamp01 } from '../../core/mathUtil';
import { hasKit } from './kit600';
import { terrainMats } from './mats600';
import { dress } from './roadMats';
import { kitGlows } from './sets600';
import { fbm3, resample, vn } from './form600';
import { grassAt, hits, onPath, plantRock, plantTree, treeOf, type Ctx600 } from './wild600';

/** Ecken mit kurzem Bogen statt Knick */
function soften(pts: [number, number][], w: number): [number, number][] {
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], [cx, cz] = pts[i + 1], la = Math.hypot(ax - bx, az - bz) || 1, lc = Math.hypot(cx - bx, cz - bz) || 1, r = Math.min(w * 1.1, la * 0.4, lc * 0.4);
    const p0x = bx + ((ax - bx) / la) * r, p0z = bz + ((az - bz) / la) * r, p1x = bx + ((cx - bx) / lc) * r, p1z = bz + ((cz - bz) / lc) * r;
    for (let k = 0; k <= 4; k++) { const t = k / 4, u = 1 - t; out.push([u * u * p0x + 2 * u * t * bx + t * t * p1x, u * u * p0z + 2 * u * t * bz + t * t * p1z]); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Querschnitt der Fahrbahn: Lage (Anteil der halben Breite), Wölbung (m), Helligkeit, Nässe */
const PROFILE = [[-1, 0.012, 0.62, 0.5], [-0.84, 0.0, 0.7, 0.85], [-0.6, 0.018, 0.98, 0.1], [-0.3, 0.026, 0.86, 0], [0, 0.036, 1, 0], [0.3, 0.026, 0.86, 0], [0.6, 0.018, 0.98, 0.1], [0.84, 0.0, 0.7, 0.85], [1, 0.012, 0.62, 0.5]] as const;
const LIFT = 0.022, KERB = 0.26;

class Tris {
  pos: number[] = []; nor: number[] = []; col: number[] = [];
  /** Viereck mit fester Außenrichtung */
  quad(a: number[], b: number[], c: number[], d: number[], n: readonly [number, number, number], shade: readonly number[], t: readonly number[]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const flip = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0, q = flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d], s = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (let i = 0; i < 6; i++) { this.pos.push(q[i][0], q[i][1], q[i][2]); this.nor.push(n[0], n[1], n[2]); const k = shade[s[i]]; this.col.push(t[0] * k, t[1] * k, t[2] * k); }
  }
  geo(): BufferGeometry | null {
    if (!this.pos.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Straße bauen; `alley` pflanzt Bäume und stellt Laternen im Wechsel an den Rand (Prachtstraßen der Kaiser-Inseln) */
export function* roadSteps(c: Ctx600, group: Group, keep: Set<Mesh>, pts: [number, number][], w: number, marble: boolean, alley: boolean): Generator<void> {
  const { rnd, hAt, I } = c, F = I.form, sd = F.plan.seed & 0xffff, P = resample(soften(pts, w), 1.1), n = P.length, hw = w / 2;
  if (n < 3) return;
  const wait = terrainMats(c.style).ground;
  const nx = new Float32Array(n), nz = new Float32Array(n), ok = new Uint8Array(n), at = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    nx[i] = -(b[1] - a[1]) / l; nz[i] = (b[0] - a[0]) / l;
    if (i) at[i] = at[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    // Brücken und Gräben tragen ihren eigenen Belag; am Strand läuft das Pflaster in Sand aus (im Landesinneren nicht: dort liegt mancher Brückenkopf tiefer)
    const shore = c.E(Math.atan2(P[i][1], P[i][0])) - Math.hypot(P[i][0], P[i][1]) < 30;
    ok[i] = (!F.rift || F.at(P[i][0], P[i][1], F.rift.sd) > 0.9) && hAt(P[i][0], P[i][1]) > (shore ? 0.95 : 0.35) ? 1 : 0;
    if (ok[i]) F.sinkAt(P[i][0], P[i][1], hw - 0.1, 0.13);
    if ((i & 63) === 63) yield;
  }
  yield;
  // ---------- Fahrbahn ----------
  const m = PROFILE.length, pos = new Float32Array(n * m * 3), uv = new Float32Array(n * m * 2), col = new Float32Array(n * m * 3), hv = new Float32Array(n * m), idx: number[] = [], g3 = marble ? [1.62, 1.56, 1.42] : [1, 0.98, 0.94];
  for (let i = 0; i < n; i++) {
    const wob = 1 + (vn(at[i] / 4.3, 2, sd + 81) - 0.5) * 0.07;
    for (let j = 0; j < m; j++) {
      const [u, up, k] = PROFILE[j], v = i * m + j, x = P[i][0] + nx[i] * hw * u * wob, z = P[i][1] + nz[i] * hw * u * wob, dip = (fbm3(x / 5, z / 5, sd + 82) - 0.5) * 0.02;
      pos[v * 3] = x; pos[v * 3 + 1] = hAt(x, z) + LIFT + up + dip; pos[v * 3 + 2] = z;
      uv[v * 2] = (hw * u) / 3; uv[v * 2 + 1] = at[i] / 3;
      // ausgefahren und staubig, in Flecken moosig (zum Rand hin mehr)
      const patch = 0.84 + 0.3 * fbm3(x / 6.5, z / 6.5, sd + 83), moss = clamp01((vn(x / 3.1, z / 3.1, sd + 84) - 0.52) * 3) * clamp01(Math.abs(u) * 1.5 - 0.35) * 0.6, q = k * patch;
      col[v * 3] = q * g3[0] * (1 - 0.4 * moss); col[v * 3 + 1] = q * g3[1] * (1 - 0.08 * moss); col[v * 3 + 2] = q * g3[2] * (1 - 0.55 * moss);
      if (i && j && ok[i] && ok[i - 1]) { const a = v - m - 1, b = v - m, d = v - 1; idx.push(a, b, d, b, v, d); }
    }
    if ((i & 31) === 31) yield;
  }
  if (idx.length) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('color', new BufferAttribute(col, 3)); g.setAttribute('aSkHv', new BufferAttribute(hv, 1));
    g.setIndex(idx); g.computeVertexNormals();
    // Oberseite nach oben (die Laufrichtung des Zuges bestimmt sonst das Vorzeichen)
    const N = g.attributes.normal; if (N.getY(idx[0]) < 0) { for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i)); for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); }
    g.computeBoundingSphere();
    const r = new Mesh(g); r.name = 'insel:pflaster'; r.receiveShadow = true; r.castShadow = false; r.userData.noOutline = true; dress(r, 'pave', wait);
    group.add(r); keep.add(r);
  }
  yield;
  // ---------- Bordsteine ----------
  const T = new Tris(), base = marble ? [0.86, 0.82, 0.74] : [0.6, 0.57, 0.52], pt = (s: number): [number, number, number, number, number] => {
    let i = Math.min(n - 2, Math.max(0, Math.floor((s / at[n - 1]) * (n - 1)))); while (i < n - 2 && at[i + 1] < s) i++; while (i > 0 && at[i] > s) i--;
    const t = clamp01((s - at[i]) / (at[i + 1] - at[i] || 1)); return [P[i][0] + (P[i + 1][0] - P[i][0]) * t, P[i][1] + (P[i + 1][1] - P[i][1]) * t, nx[i] + (nx[i + 1] - nx[i]) * t, nz[i] + (nz[i + 1] - nz[i]) * t, ok[i] & ok[i + 1]];
  };
  let step = 0;
  for (const s of [-1, 1]) for (let d = 0.2; d < at[n - 1] - 0.4;) {
    const len = 0.62 + rnd() * 0.62, gap = 0.03 + rnd() * 0.05, miss = rnd() < 0.07, top = 0.085 + rnd() * 0.055, tilt = (rnd() - 0.5) * 0.035, wd = KERB * (0.88 + rnd() * 0.24), off = hw + (rnd() - 0.5) * 0.05, shade = 0.82 + rnd() * 0.3, green = rnd() < 0.22 ? 0.16 : 0;
    const a = pt(d), b = pt(Math.min(at[n - 1], d + len)); d += len + gap;
    if ((++step & 31) === 0) yield;
    if (!a[4] || !b[4] || miss) continue;
    const C = (q: number[], o: number, y: number, e: number): number[] => { const x = q[0] + q[2] * s * o, z = q[1] + q[3] * s * o; return [x + e * (b[0] - a[0]) / len, hAt(x, z) + y, z + e * (b[1] - a[1]) / len]; };
    const i0 = off, i1 = off + wd, y0 = top + tilt, y1 = top - tilt, V = 0.025, dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, ox = a[2] * s, oz = a[3] * s;
    const A0 = C(a, i0, -0.12, 0), B0 = C(b, i0, -0.12, 0), A1 = C(a, i1, -0.12, 0), B1 = C(b, i1, -0.12, 0), a0 = C(a, i0 + V, y0, V), b0 = C(b, i0 + V, y1, -V), a1 = C(a, i1 - V, y0, V), b1 = C(b, i1 - V, y1, -V);
    const t = [base[0] * shade * (1 - green), base[1] * shade, base[2] * shade * (1 - green * 1.4)];
    T.quad(a0, b0, b1, a1, [0, 1, 0], [1, 1, 1, 1], t);
    T.quad(A0, B0, b0, a0, [-ox * 0.97, 0.24, -oz * 0.97], [0.45, 0.45, 0.95, 0.95], t);
    T.quad(A1, B1, b1, a1, [ox * 0.97, 0.24, oz * 0.97], [0.5, 0.5, 0.95, 0.95], t);
    T.quad(A0, A1, a1, a0, [-dx * 0.97, 0.24, -dz * 0.97], [0.4, 0.4, 0.7, 0.7], t);
    T.quad(B0, B1, b1, b0, [dx * 0.97, 0.24, dz * 0.97], [0.4, 0.4, 0.7, 0.7], t);
  }
  const kg = T.geo();
  if (kg) { const k = new Mesh(kg); k.name = 'insel:bordstein'; k.receiveShadow = true; k.castShadow = false; k.userData.noOutline = true; dress(k, 'kerb', wait); group.add(k); keep.add(k); }
  yield;
  // ---------- Allee: Bäume und Laternen im Wechsel ----------
  if (alley) for (let d = 9, i = 0; d < at[n - 1] - 6; d += 8.5 + rnd() * 1.6, i++) for (const s of [-1, 1]) {
    const q = pt(d + (s > 0 ? 1.2 : 0)); if (!q[4]) continue;
    const lamp = i % 3 === 2, o = hw + (lamp ? 0.75 : 2.1 + rnd() * 0.5), x = q[0] + q[2] * s * o, z = q[1] + q[3] * s * o;
    if (F.slope(x, z) > 0.5 || hAt(x, z) < 1.2) continue;
    if (lamp) { if (hasKit('laternenmast') && !hits(c, x, z, 0.35)) c.P.set({ refs: [{ k: 'k:laternenmast', x: 0, z: 0, s: 1 }], foot: 0.3, glows: kitGlows('laternenmast') }, x, z, Math.atan2(-q[2] * s, -q[3] * s)); continue; }
    const t = treeOf(c.style, rnd), k = t.k, sz = t.s * 0.92;
    if (hits(c, x, z, 1.5)) continue;
    plantTree(c, k, x, z, sz);
  }
  yield;
  // ---------- Bewuchs am Rand: Gras in den Fugen hinter dem Bordstein, einzelne Steine ----------
  for (let i = 1; i < n - 1; i++) for (const s of [-1, 1]) {
    if ((i & 31) === 31) yield;
    if (!ok[i]) continue;
    const g = vn(at[i] / 6, s * 3, sd + 87);
    if (rnd() < 0.045) { const o = hw + KERB + 0.35 + rnd() * 0.6, x = P[i][0] + nx[i] * s * o, z = P[i][1] + nz[i] * s * o; if (!hits(c, x, z, 0.3) && !onPath(c, x, z)) plantRock(c, x, z, 0.08 + rnd() * 0.1); }
    for (let k = 0; k < 3; k++) if (c.rg() < (0.25 + g * 0.75) * c.density) { const o = hw + KERB * (0.95 + c.rg() * 0.3) + c.rg() * c.rg() * 1.5, t = c.rg(), x = P[i][0] + nx[i] * s * o + (P[i + 1][0] - P[i][0]) * t, z = P[i][1] + nz[i] * s * o + (P[i + 1][1] - P[i][1]) * t; grassAt(c, x, z, 0.75 + g * 0.35); }
  }
}
