// Inseln 6.0 – Wildnis: Steilküsten, Felsbänder an den Bergflanken, Brandungsfelsen, Krater mit Glut und Lavaströmen, Haine, Unterholz, Strandgut.
// Alles steht als Lage-Daten im Aufsteller (`place600.ts`) und wird über das gemeinsame Instanz-Feld gezeichnet; nur Gras und Blumen gehen in den
// Bewuchs-Sammler der Insel. Zufall nur aus der Inselkennung.
import { BufferGeometry, Float32BufferAttribute, Mesh } from 'three';
import type { IslandDef, IslandStyle } from '../../data/regions';
import { SITES } from '../../data/settlements';
import type { WalkIsland } from '../islandGround';
import type { Occupancy, Scatter, Spot, Biome } from '../vegetation';
import { noise } from '../vegetation';
import { kiesel, wiesenBlume, wildGras } from './flora600';
import { hashId, seeded } from '../waves';
import { pointAt, polyLength, riftHalf } from '../riftMath';
import { KIT, boundsOf, hasKit, type PropKind } from './kit600';
import { resample } from './form600';
import { withNormal } from '../../render/fxUber';
import { lavaAt, lavaMaterial } from './lavaSkin';
import { openGround, type Island600 } from './island600';
import type { Placer600 } from './place600';
import { calmDist } from './plan600';
import type { Climate } from './sets600';

type Rnd = () => number;
const TAU = Math.PI * 2;

export interface Ctx600 {
  def: IslandDef; style: IslandStyle; climate: Climate; biome: Biome;
  walk: WalkIsland; I: Island600; P: Placer600; rnd: Rnd;
  hAt: (x: number, z: number) => number;
  /** Küstenradius in einer Richtung (atan2(z, x)) */
  E: (a: number) => number;
  density: number;
  /** eigene Zufallsfolge für Gras, Blumen und Kiesel: ihre Menge hängt von der Grafikstufe ab und darf die Bäume (Hindernisse!) nie verschieben */
  rg: Rnd;
  /** Ortskerne: hier wachsen nur einzelne Bäume (Inselkoordinaten) */
  clear: { x: number; z: number; r: number }[];
  /** belegte Flächen (Weltkoordinaten) */
  occ: Occupancy;
  veg: Scatter;
  trees: Spot[]; bushes: Spot[];
  /** Dampf aus Kratern (Inselkoordinaten) */
  vents: Spot[];
  /** gebaute Straßen der Siedlung (nach `routeSteps`) */
  roads?: { pts: [number, number][]; w: number }[];
  /** Lavaströme (Linienzug, Breite): Netze entstehen nach dem Gelände */
  lava: { pts: [number, number][]; w: number; /** läuft am Ende zu einem Teich auseinander */ pool?: boolean; /** quillt am Anfang aus einem Becken */ spring?: boolean }[];
}

/** belegt: anderes Bauteil im Weg oder Spalte (Kanal, Kluft, Lavagraben) unter der Standfläche */
export const hits = (c: Ctx600, x: number, z: number, r: number): boolean => {
  if (c.occ.hit(c.def.x + x, c.def.z + z, r)) return true;
  const R = c.I.form.rift;
  return !!R && c.I.form.at(x, z, R.sd) < r + 0.8;
};
export const claim = (c: Ctx600, x: number, z: number, r: number) => c.occ.add({ x: c.def.x + x, z: c.def.z + z, r });
/** Trampelpfad an dieser Stelle? */
const onDirt = (c: Ctx600, x: number, z: number, r: number): boolean => {
  const F = c.I.form;
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 4, px = i === 4 ? x : x + Math.cos(a) * r, pz = i === 4 ? z : z + Math.sin(a) * r;
    if (F.at(px, pz, F.dirt) > 0.3) return true;
  }
  return false;
};

// ---------- Steilküste ----------

/** Klippenwände entlang der Küste: Fuß im Wasser, Oberkante am Rand der Hochfläche dahinter */
export function* cliffSteps(c: Ctx600): Generator<void> {
  const { I, P, rnd, E } = c, F = I.form, plan = I.plan, basalt = plan.rock === 'basalt';
  const pool = basalt ? ['basalt_klippe', 'basalt_klippe', 'basalt_b'] : ['klippe_a', 'klippe_b', 'klippe_c'];
  let last = -1;
  for (const cl of plan.cliffs) {
    let a = cl.a - cl.w, guard = 0;
    while (a < cl.a + cl.w && guard++ < 60) {
      let i = Math.floor(rnd() * pool.length); if (i === last && !basalt) i = (i + 1) % pool.length; last = i;
      const id = pool[i], m = KIT[id], e0 = E(a), s = 0.84 + rnd() * 0.24, w = (m.max[0] - m.min[0]) * s, da = (w * 0.86) / e0, am = a + da / 2;
      a += da;
      const e = E(am), x = Math.cos(am) * (e - 1.1), z = Math.sin(am) * (e - 1.1);
      // Küstentangente: die Wand folgt der Bucht, nicht dem Kreis
      const e1 = E(am - da * 0.5), e2 = E(am + da * 0.5), tx = Math.cos(am + da * 0.5) * e2 - Math.cos(am - da * 0.5) * e1, tz = Math.sin(am + da * 0.5) * e2 - Math.sin(am - da * 0.5) * e1;
      const yaw = Math.atan2(tz, -tx);
      const nx = Math.sin(yaw), nz = Math.cos(yaw), out = nx * Math.cos(am) + nz * Math.sin(am) < 0 ? yaw + Math.PI : yaw;
      const ox = Math.sin(out), oz = Math.cos(out);
      // Oberkante: höchster Boden hinter der Wand (drei Stellen), Wand schließt knapp darüber ab
      let top = 0, n = 0;
      for (const k of [-0.32, 0, 0.32]) for (const d of [4.4, 6]) { const px = x - ox * d + oz * k * w, pz = z - oz * d - ox * k * w; const y = F.at(px, pz); if (y > 0) { top += y; n++; } }
      if (!n) continue;
      top /= n;
      if (top < 2.6 || onDirt(c, x - ox * 5, z - oz * 5, 3)) continue;
      const sy = Math.max(0.3, Math.min(1.25, (top + 0.5 + rnd() * 0.7) / (m.max[1] * 0.93)));
      P.fix(`k:${id}`, x, 0, z, out + (rnd() - 0.5) * 0.12, s, { sy, sz: s * (0.92 + rnd() * 0.16), roof: true });
      claim(c, x, z, Math.min(6, w * 0.4));
    }
    yield;
  }
}

/** Hangrichtung und Steigung über eine Schrittweite (Inselkoordinaten) */
const gradAt = (F: Ctx600['I']['form'], x: number, z: number, d: number): [number, number, number] => {
  const gx = (F.at(x + d, z) - F.at(x - d, z)) / (2 * d), gz = (F.at(x, z + d) - F.at(x, z - d)) / (2 * d);
  return [gx, gz, Math.hypot(gx, gz)];
};

/**
 * Felsbänder: Wandstücke aus dem Kit folgen den Stufen des Geländes (`form600.bandSteps`) Stück an Stück die Höhenlinie entlang, davor Geröll. Der Fuß sitzt
 * auf dem tiefsten Boden vor der Wand, die Oberkante knapp über dem Absatz dahinter. Auf hohen Kuppen steht eine Felsgruppe als Gipfel.
 */
export function* outcropSteps(c: Ctx600): Generator<void> {
  const { I, P, rnd } = c, F = I.form, plan = I.plan, basalt = plan.rock === 'basalt', E = c.E;
  const walls = basalt ? ['basalt_klippe', 'basalt_b', 'basalt_klippe', 'basalt_a'] : ['klippe_a', 'klippe_b', 'klippe_c'];
  const mounts = [...plan.massifs, ...plan.hills.filter((h) => h.r * h.h > 7).map((h) => ({ kind: 'huegel' as const, x: h.x, z: h.z, r: h.r }))];
  // Stückzahl nach steiler Fläche: ein Fels auf rund 135 m² Hang, höchstens 760 je Insel (vorher nach Umfang – die Berge der Großinseln blieben kahl)
  const steep: number[] = [];
  for (const m of mounts) {
    let a = 0;
    for (let z = -m.r; z <= m.r; z += 5) { for (let x = -m.r; x <= m.r; x += 5) if (x * x + z * z < m.r * m.r && F.at(m.x + x, m.z + z) > 3 && F.slope(m.x + x, m.z + z, 1.6) > 0.62) a += 25; }
    steep.push(a); yield;
  }
  const sum = steep.reduce((q, a) => q + a, 0) || 1, budget = Math.min(760, sum / 135);
  let last = 0;
  const big = c.def.r > 200;
  /** Bauplatz, Weg oder Landmarke: dort steht kein Naturfels */
  const tended = (x: number, z: number, r: number): boolean => calmDist(plan, x, z) < r || plan.marks.some((m) => Math.hypot(m.x - x, m.z - z) < m.r + r);
  /** Stufe an dieser Stelle: rückt quer zum Hang auf die steilste Stelle im Umkreis; null = keine Wand hier */
  const seat = (x: number, z: number): { x: number; z: number; yaw: number; sl: number } | null => {
    let [gx, gz, sl] = gradAt(F, x, z, 1.6);
    if (sl < 0.12) return null;
    const ux = gx / sl, uz = gz / sl;
    let bx = x, bz = z;
    for (const d of [-4.5, -3, -1.5, 1.5, 3, 4.5]) { const [, , q] = gradAt(F, x + ux * d, z + uz * d, 1.6); if (q > sl + 0.02) { sl = q; bx = x + ux * d; bz = z + uz * d; } }
    [gx, gz, sl] = gradAt(F, bx, bz, 2.4);
    return { x: bx, z: bz, yaw: Math.atan2(-gx, -gz), sl };
  };
  /** Grundriss des Wandstücks samt Randabstand frei von Weg, Bauplatz und Landmarke? */
  const footprint = (x: number, z: number, fx: number, fz: number, hw: number, dp: number): boolean => {
    for (let k = -4; k <= 4; k++) for (let o = -2; o <= 2; o++) {
      const px = x + fz * hw * k * 0.27 + (fx * dp * o) / 2, pz = z - fx * hw * k * 0.27 + (fz * dp * o) / 2;
      if (F.at(px, pz, F.dirt) > 0.3 || (((k + o) & 1) === 0 && tended(px, pz, 0.6))) return false;
    }
    return true;
  };
  // eigener Würfel für die Wände am Pfad kleiner Inseln (`slim`): sie kommen dazu, ohne den Rest der Insel neu zu würfeln
  const own = seeded(hashId(c.def.id) ^ 0x5f3a);
  let dice = rnd;
  /** `slim`: flaches Stück, halb im Hang – dort, wo der Pfad unmittelbar am Fuß der Wand entlangläuft */
  const wall = (p: { x: number; z: number; yaw: number; sl: number }, first: boolean, most = big ? 1.45 : 1.05, slim = false): number => {
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    let i = Math.floor(dice() * walls.length); if (walls[i] === walls[last]) i = (i + 1) % walls.length;
    const id = walls[i], K = KIT[id];
    // Wandhöhe aus der Stufe: Boden 4 m davor und dahinter
    const lo = Math.min(F.at(p.x + fx * 3.2, p.z + fz * 3.2), F.at(p.x + fx * 1.8, p.z + fz * 1.8)), hi = Math.max(F.at(p.x - fx * 3.2, p.z - fz * 3.2), F.at(p.x - fx * 1.8, p.z - fz * 1.8)), H = hi - lo;
    if (H < 1.5) return 0;
    const s = Math.max(0.36, Math.min(most, (H + 0.6) / (K.max[1] * 0.86))) * (0.92 + dice() * 0.22), hw = ((K.max[0] - K.min[0]) / 2) * s;
    if (hits(c, p.x, p.z, slim ? 1.1 : hw * 0.72) || (c.def.r < 45 && !slim && (tended(p.x, p.z, hw * 0.7 + 1) || onDirt(c, p.x, p.z, hw * 0.7 + 1.2))) || E(Math.atan2(p.z, p.x)) - Math.hypot(p.x, p.z) < 5) return 0;
    // Rücken und Enden der Stücke sind glatt: die Oberkante richtet sich nach dem zweitniedrigsten Boden dahinter, auf schmalen Graten steht keine Wand
    let foot = Infinity, b0 = Infinity, back = Infinity;
    for (const k of [-0.85, -0.4, 0, 0.4, 0.85]) {
      foot = Math.min(foot, F.at(p.x + fx * 2.4 * s + fz * hw * k, p.z + fz * 2.4 * s - fx * hw * k));
      const y = Math.min(F.at(p.x - fx * 2.6 * s + fz * hw * k, p.z - fz * 2.6 * s - fx * hw * k), F.at(p.x - fx * (2.6 * s + 2.4) + fz * hw * k, p.z - fz * (2.6 * s + 2.4) - fx * hw * k) + 0.3);
      if (y < b0) { back = b0; b0 = y; } else if (y < back) back = y;
    }
    // neben Wegen und Bauplätzen zählt der Grundriss: so bekommen auch Böschungen und Anschnitte ihre Felswand
    if (foot < 0.6 || back - foot < 1 || !footprint(p.x, p.z, fx, fz, hw, (slim ? 1.9 : 3) * s + 0.9)) return 0;
    // Stücke eines Bands schließen ungleich hoch ab, das erste und letzte laufen niedriger aus
    const h = Math.max(1.3, back - foot + (first ? -0.1 : 0.25) + dice() * 0.75), sy = Math.max(s * 0.5, Math.min(s * 1.55, h / K.max[1]));
    P.fix(`k:${id}`, p.x, foot, p.z, p.yaw + (dice() - 0.5) * (slim ? 0.16 : 0.34), s, { sy, sz: s * (slim ? 0.55 + dice() * 0.1 : 0.85 + dice() * 0.4) });
    last = i;
    return hw;
  };
  // Anschnitte rund um die Landmarken: die Böschung hinter dem Bauplatz ist die Schauseite aus Augenhöhe
  for (const m of plan.marks) {
    let made = 0;
    for (let q = 0; q < (c.def.r < 45 ? 110 : 44) && made < (c.def.r < 45 ? 9 : Math.min(7, c.def.r / 14)); q++) {
      const a = q * 2.4, d = m.r + 2.5 + (q % 4) * 2.2, p = seat(m.x + Math.cos(a) * d, m.z + Math.sin(a) * d);
      if (!p || p.sl < (c.def.r < 45 ? 0.9 : 0.75) || (c.def.r < 45 && onDirt(c, p.x, p.z, 3.4))) continue;
      // kleine Inseln: schmale Stücke, breite passen dort nicht zwischen Pfad, Landmarke und Ufer
      const w = wall(p, false, c.def.r < 45 ? 0.52 : undefined);
      if (w) { claim(c, p.x, p.z, w * 0.8); made++; }
    }
    // läuft der Pfad am Fuß der Kuppe entlang, bleibt diese Seite sonst eine glatte Halbkugel
    if (c.def.r < 45) {
      dice = own;
      for (let q = 0, n = 0; q < 160 && n < 9; q++) {
        const a = q * 2.4, d = m.r + 3 + (q % 5) * 1.1, p = seat(m.x + Math.cos(a) * d, m.z + Math.sin(a) * d);
        if (!p || p.sl < 1.2 || !onDirt(c, p.x, p.z, 6)) continue;
        p.x -= Math.sin(p.yaw) * 0.8; p.z -= Math.cos(p.yaw) * 0.8;
        const w = wall(p, false, 0.5, true);
        if (w) { claim(c, p.x, p.z, w * 0.85); n++; }
      }
      dice = rnd;
    }
    yield;
  }
  for (const [mi, m] of mounts.entries()) {
    const goal = Math.round(((budget * steep[mi]) / sum) * (m.kind === 'kuppe' ? 0.75 : 1)), tries = goal * 9;
    let made = 0;
    for (let t = 0; t < tries && made < goal; t++) {
      if ((t & 15) === 15) yield;
      const a = rnd() * TAU, d = m.r * (0.1 + 0.95 * Math.sqrt(rnd()));
      const p0 = seat(m.x + Math.cos(a) * d, m.z + Math.sin(a) * d);
      if (!p0 || p0.sl < 0.8) continue;
      const w0 = wall(p0, false);
      if (!w0) continue;
      const band: [number, number, number][] = [[p0.x, p0.z, w0]];
      made++;
      // in beide Richtungen die Höhenlinie entlang, bis die Stufe ausläuft
      for (const dir of [-1, 1]) {
        let p = p0, w = w0;
        const len = 2 + Math.floor(rnd() * 4);
        for (let k = 0; k < len && made < goal; k++) {
          const st = w * 1.55, q = seat(p.x + Math.cos(p.yaw) * st * dir, p.z - Math.sin(p.yaw) * st * dir);
          if (!q || q.sl < 0.6 || Math.hypot(q.x - p.x, q.z - p.z) < w * 0.8) break;
          const wn = wall(q, k === len - 1);
          if (!wn) break;
          band.push([q.x, q.z, wn]); made++; p = q; w = wn;
        }
      }
      for (const [x, z, w] of band) claim(c, x, z, w * 0.8);
      // Geröllfuß: Blöcke und Splitter vor der Wand, zum Hang hin größer
      for (const [x, z, w] of band) for (let k = 0, n = 1 + Math.floor(rnd() * 2.6); k < n; k++) {
        const [gx, gz, sl] = gradAt(F, x, z, 2.4), o = 2.2 + w * 0.3 + rnd() * rnd() * 5, l = (rnd() - 0.5) * w * 2, fx = -gx / (sl || 1), fz = -gz / (sl || 1), px = x + fx * o + fz * l, pz = z + fz * o - fx * l, rs = 0.62 - o * 0.05 + rnd() * 0.4;
        if (F.at(px, pz) > 0.9 && F.slope(px, pz, 1.4) < 0.85 && !hits(c, px, pz, rs * 0.9) && !onDirt(c, px, pz, 1.2)) plantRock(c, px, pz, Math.max(0.22, rs));
      }
      yield;
    }
    // Gipfel: eine Felsgruppe an der höchsten freien Stelle bricht die runde Kuppe
    let gx = 0, gz = 0, top = -1;
    for (let k = 0; k < 90; k++) { const a = k * 2.4, d = m.r * 0.045 * Math.sqrt(k), x = m.x + Math.cos(a) * d, z = m.z + Math.sin(a) * d, y = F.at(x, z); if (y > top && !tended(x, z, 5) && !hits(c, x, z, 3.4) && !onDirt(c, x, z, 4)) { top = y; gx = x; gz = z; } }
    if (top < 9 || m.kind === 'kegel' || m.kind === 'ring') continue;
    // Felskopf: eine Nadel, ringsum Wandstücke mit der Schauseite nach außen (die glatten Rücken liegen innen)
    const n = 4 + Math.floor(rnd() * 1.8), a0 = rnd() * TAU, peak = basalt ? 'basalt_a' : rnd() < 0.5 ? 'felsnadel_a' : 'felsnadel_b';
    for (let k = 0; k < n; k++) {
      const id = k === 0 ? peak : walls[Math.floor(rnd() * walls.length)], K = KIT[id], s = (k === 0 ? 0.36 : 0.32) + rnd() * 0.2, a = a0 + ((k - 1) / (n - 1)) * TAU, d = k ? 2.4 * s + 0.7 + rnd() * 0.7 : 0, x = gx + Math.cos(a) * d, z = gz + Math.sin(a) * d, hw = ((K.max[0] - K.min[0]) / 2) * s;
      let foot = Infinity;
      for (let i = 0; i < 8; i++) foot = Math.min(foot, F.at(x + Math.cos(i * 0.785) * hw, z + Math.sin(i * 0.785) * Math.min(hw, 2.6 * s)));
      if (foot < 4) continue;
      P.fix(`k:${id}`, x, foot, z, k ? Math.PI / 2 - a + (rnd() - 0.5) * 0.5 : rnd() * TAU, s, { sy: s * (k ? 0.5 + rnd() * 0.42 : 0.72 + rnd() * 0.36) });
    }
    claim(c, gx, gz, 5);
    yield;
  }
}

/** Brandungsfelsen und Felsbogen vor der Küste (Höhe über dem Meer fest) */
export function seaRockSteps(c: Ctx600) {
  for (const q of c.I.plan.seaRocks) c.P.fix(`k:${q.kind}`, q.x, q.y, q.z, q.yaw, q.s, { sy: q.s * (0.86 + c.rnd() * 0.3) });
}

// ---------- Vulkan ----------

/** Glut im Krater, Krustenränder, Lavaströme die Flanke hinab, Dampfsäule */
export function craterSteps(c: Ctx600) {
  const { I, P, rnd } = c, F = I.form, plan = I.plan;
  for (const m of plan.massifs) {
    if (m.kind !== 'kegel' && m.kind !== 'ring') continue;
    const ring = m.kind === 'ring';
    const cx = m.x, cz = m.z, rc = ring ? 0 : m.r * 0.2;
    if (!ring) {
      const y = F.at(cx, cz);
      c.lava.push({ pts: Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * TAU; return [cx + Math.cos(a) * rc * 0.3, cz + Math.sin(a) * rc * 0.3] as [number, number]; }), w: rc * 0.72 });
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + rnd() * 0.5, d = rc * 0.86; P.one('k:lava_rand', cx + Math.cos(a) * d, cz + Math.sin(a) * d, Math.PI / 2 - a, 0.45 + rnd() * 0.25, { free: true, foot: 0.6 }); }
      P.glow('fire', cx, 0.4, cz, 3.4, 26, 0.3);
      c.vents.push({ x: cx, y: y + 2, z: cz });
    }
    // Lavaströme: vom Rand talwärts, nie über Wege
    const n = ring ? 9 : 4 + Math.floor(rnd() * 3);
    for (let i = 0, tries = 0; i < n && tries < 90; tries++) {
      const a = ring ? ((i + 0.2 + rnd() * 0.6) / n) * TAU + tries * 0.37 : rnd() * TAU, r0 = ring ? m.r * (0.5 + rnd() * 0.12) : rc * 0.92;
      let x = cx + Math.cos(a) * r0, z = cz + Math.sin(a) * r0, dx = Math.cos(a), dz = Math.sin(a);
      const pts: [number, number][] = [[x, z]];
      let flat = 0, sea = false, sway = rnd() * TAU;
      for (let k = 0; k < 140; k++) {
        const d = 2, gx = (F.at(x + d, z) - F.at(x - d, z)) / 4, gz = (F.at(x, z + d) - F.at(x, z - d)) / 4, l = Math.hypot(gx, gz);
        // im Flachen läuft der Strom noch ein Stück aus und breitet sich zum Teich
        if (l < 0.1 && k > 5 && ++flat > 4) break;
        sway += (rnd() - 0.5) * 0.9;
        const pull = Math.min(0.45, 0.16 + l * 0.9), sw = Math.sin(sway) * 0.2;
        const ux = dx * (1 - pull) - (l > 0.01 ? gx / l : -dx) * pull - dz * sw, uz = dz * (1 - pull) - (l > 0.01 ? gz / l : -dz) * pull + dx * sw, q = Math.hypot(ux, uz) || 1;
        dx = ux / q; dz = uz / q;
        x += dx * 1.7; z += dz * 1.7;
        if (k > 6 && Math.hypot(x - cx, z - cz) < r0) break;
        if (F.at(x, z) < 0.35) { pts.push([x, z]); sea = true; break; }
        if (onDirt(c, x, z, 3.4) || hits(c, x, z, 2.2) || c.clear.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < (o.r * 0.8) ** 2)) break;
        pts.push([x, z]);
      }
      // nur Ströme, die weit den Hang hinablaufen; das letzte Stück Abstand zu Weg oder Bau bleibt frei
      if (pts.length < (ring ? 7 : 14)) continue;
      if (!sea) pts.length -= 1;
      i++;
      const cut = pts, wide = (0.95 + rnd() * 0.7) * (ring ? 1.35 : 1.25), [ex, ez] = cut[cut.length - 1];
      c.lava.push({ pts: cut, w: wide, pool: !sea, spring: true });
      // Austritt: der Strom quillt aus einem Spalt zwischen Basaltbrocken, nicht aus dem glatten Hang
      {
        const [sx, sz] = cut[1], ux = cut[0][0] - cut[3][0], uz = cut[0][1] - cut[3][1], up = Math.atan2(uz, ux);
        for (let k = 0; k < 7; k++) {
          const o = up + (k / 6 - 0.5) * 3.5 + (rnd() - 0.5) * 0.25, d = wide * (1.75 + rnd() * 0.5), s = 0.5 + rnd() * 0.55 + (1 - Math.abs(k - 3) / 3) * 0.5;
          P.one(rnd() < 0.55 ? 'k:brocken_a' : 'k:brocken_b', sx + Math.cos(o) * d, sz + Math.sin(o) * d, rnd() * TAU, s, { free: true, foot: 0.7, dy: -0.3 * s });
        }
        claim(c, sx, sz, wide * 2.4);
        P.glow('fire', sx, 0.35, sz, 1.9, 13, 0.3);
        c.vents.push({ x: sx, y: F.at(sx, sz) + 1.2, z: sz });
      }
      if (sea) { c.vents.push({ x: ex, y: 0.6, z: ez }); P.glow('fire', ex, 0.4, ez, 1.6, 12, 0.3); }
      else for (let k = 0; k < 6; k++) { const o = (k / 6) * TAU + rnd() * 0.4, [px, pz] = cut[Math.max(0, cut.length - 3)], d = wide * 2.5; P.one('k:lava_rand', px + Math.cos(o) * d, pz + Math.sin(o) * d, Math.PI / 2 - o, 0.42 + rnd() * 0.2, { free: true, foot: 0.4 }); }
      for (let k = 2; k < cut.length - 1; k += 3) {
        const [ax, az] = cut[k - 1], [bx, bz] = cut[k + 1], yaw = Math.atan2(-(bz - az), bx - ax), l = Math.hypot(bx - ax, bz - az);
        P.one('k:lava_rand', cut[k][0], cut[k][1], yaw, 0.62 + rnd() * 0.2, { free: true, foot: 0.4, pitch: 0, roll: Math.atan2(F.at(bx, bz) - F.at(ax, az), l) });
        claim(c, cut[k][0], cut[k][1], 1.6);
      }
      const mid = cut[Math.floor(cut.length / 2)];
      P.glow('fire', mid[0], 0.25, mid[1], 1.3, 11, 0.3);
      c.vents.push({ x: mid[0], y: F.at(mid[0], mid[1]) + 1, z: mid[1] });
    }
  }
  if (plan.arch === 'vulkan') fissures(c);
}

/** Glühende Bodenspalten mit Fumarolen: schmale Risse im Aschegrund abseits der Wege */
function fissures(c: Ctx600) {
  const { I, P, rnd, E, def } = c, F = I.form, n = Math.round(5 + def.r / 11);
  for (let i = 0, t = 0; i < n && t < n * 12; t++) {
    const a = rnd() * TAU, d = E(a) * Math.sqrt(0.03 + rnd() * 0.72);
    let x = Math.cos(a) * d, z = Math.sin(a) * d, h = rnd() * TAU;
    const pts: [number, number][] = [], len = 6 + Math.floor(rnd() * 9);
    for (let k = 0; k < len; k++) {
      if (F.at(x, z) < 1.8 || F.slope(x, z) > 0.55 || onDirt(c, x, z, 1.4) || hits(c, x, z, 0.7) || c.clear.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < (q.r * 0.8) ** 2)) break;
      pts.push([x, z]);
      h += (rnd() - 0.5) * 1.25; x += Math.sin(h) * 1.15; z += Math.cos(h) * 1.15;
    }
    if (pts.length < 5) continue;
    c.lava.push({ pts, w: 0.2 + rnd() * 0.24 });
    for (const [px, pz] of pts) claim(c, px, pz, 0.7);
    const m = pts[pts.length >> 1];
    if (i % 2 === 0) c.vents.push({ x: m[0], y: F.at(m[0], m[1]) + 0.3, z: m[1] });
    P.glow('fire', m[0], 0.12, m[1], 0.7, 8, 0.2);
    i++;
  }
}

/** Lavaströme als Band auf dem fertigen Gelände (nach dem Geländenetz): erkaltete Schollen treiben auf der Glut, am Ufer dicht, in der Mitte offen */
export function lavaMeshes(c: Ctx600): Mesh[] {
  if (!c.lava.length) return [];
  const pos: number[] = [], col: number[] = [], idx: number[] = [], sd = c.I.plan.seed % 97;
  for (const L of c.lava) {
    const wide = L.w > 0.8, P = resample(L.pts, wide ? 0.45 : 0.7), n = P.length, N = L.pts.length, C = wide ? 2 * Math.max(3, Math.min(8, Math.ceil((L.w * 2.2) / 1.2))) : 8;
    // Richtung geglättet (die Bahn kommt als Linienzug)
    const dir = (i: number): [number, number] => { const [ax, az] = P[Math.max(0, i - 4)], [bx, bz] = P[Math.min(n - 1, i + 4)], l = Math.hypot(bx - ax, bz - az) || 1; return [(bx - ax) / l, (bz - az) / l]; };
    for (let i = 0; i < n; i++) {
      const [x, z] = P[i], [dx, dz] = dir(i), q = (i / Math.max(1, n - 1)) * (N - 1), e = N - 1 - q, end = Math.min(1, q / 2, e / 2 + 0.25);
      const w = L.w * (wide ? 1 : 2.5) * (0.6 + 0.5 * end) * (0.85 + 0.3 * Math.abs(Math.sin(q * 1.7))) * (L.pool && e < 6 ? 1 + 1.55 * Math.sin((Math.PI * (6 - e)) / 7.2) : 1) * (L.spring && q < 4 ? 1 + 1.1 * Math.sin((Math.PI * (4 - q)) / 4.6) : 1);
      for (let k = 0; k <= C; k++) {
        const t = (k / C) * 2 - 1, wob = wide ? 1 + 0.12 * Math.sin(i * 0.31 + t * 2) : 1 + 0.3 * Math.sin(i * 2.9 + t * 3.1), px = x - dz * t * w * wob, pz = z + dx * t * w * wob, m = 1 - Math.abs(t);
        // Bodenspalte: verbrannter, leicht aufgeworfener Rand, nur die Mitte glüht (und stellenweise schließt sie sich)
        pos.push(px, c.hAt(px, pz) + 0.09 + 0.07 * m + (wide ? 0.05 * m : 0.07 * Math.max(0, 1 - ((Math.abs(t) - 0.55) / 0.3) ** 2)), pz);
        if (wide) lavaAt(col, i * 0.45 + sd, t * w, m, 0.42 + 0.13 * L.w); else lavaAt(col, i * 0.7 + sd, t * w, m * (0.55 + 0.45 * end), 0.4, true);
      }
      if (i) { const o = pos.length / 3 - 2 * (C + 1); for (let k = 0; k < C; k++) idx.push(o + k, o + k + 1, o + C + 1 + k, o + C + 1 + k, o + k + 1, o + C + 2 + k); }
    }
  }
  // beidseitig sichtbar: Reihenfolge je Dreieck nach oben drehen
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, d] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], uy = (pos[b + 2] - pos[a + 2]) * (pos[d] - pos[a]) - (pos[b] - pos[a]) * (pos[d + 2] - pos[a + 2]);
    if (uy < 0) { const q = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = q; }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new Mesh(withNormal(g), lavaMaterial());
  m.name = 'insel:lava'; m.userData.noOutline = true;
  return [m];
}

// ---------- Bewuchs ----------

interface Tree { k: string; s: [number, number]; w: number; shore?: boolean }
const T = (k: string, s0: number, s1: number, w = 1, shore = false): Tree => ({ k, s: [s0, s1], w, shore });
/** Baumbestand je Landschaft (fehlt ein Modell noch, springt der Ersatz ein) */
const TREES: Record<IslandStyle, Tree[]> = {
  tropisch: [T('h:kokospalme', 0.82, 1.25, 1, true), T('h:kokospalme', 0.75, 1.15, 0.5), T('k:laubbaum_a', 0.8, 1.3, 1.1), T('k:laubbaum_b', 0.7, 1.05, 0.35), T('h:dschungelbaum', 0.9, 1.25, 0.2), T('h:frangipani', 0.9, 1.3, 0.35)],
  atoll: [T('h:kokospalme', 0.8, 1.3, 1, true), T('h:kokospalme', 0.7, 1.2, 1.1), T('h:frangipani', 0.8, 1.2, 0.3), T('k:laubbaum_a', 0.6, 0.85, 0.3)],
  festland: [T('k:laubbaum_a', 0.75, 1.15, 1), T('k:laubbaum_b', 0.75, 1.15, 0.8), T('k:kiefer', 0.75, 1.05, 0.35), T('k:kiefer', 0.6, 0.9, 1, true)],
  weinland: [T('k:zypresse', 0.75, 1.15, 1), T('k:kiefer', 0.8, 1.15, 0.7), T('k:laubbaum_b', 0.65, 0.95, 0.6), T('k:kiefer', 0.6, 0.95, 1, true)],
  kreide: [T('k:laubbaum_a', 0.65, 1, 1), T('k:laubbaum_b', 0.65, 1, 0.8), T('k:kiefer', 0.6, 0.9, 1, true)],
  nord: [T('k:tanne_a', 0.7, 1.2, 1.2), T('k:tanne_b', 0.7, 1.2, 1), T('k:kiefer', 0.7, 1.1, 0.5), T('k:tanne_b', 0.55, 0.85, 1, true)],
  nebel: [T('k:tanne_a', 0.7, 1.1, 0.8), T('k:totbaum', 0.8, 1.2, 0.7), T('k:laubbaum_b', 0.7, 1.05, 0.7), T('k:totbaum', 0.7, 1, 1, true)],
  sturm: [T('k:kiefer', 0.65, 1.05, 1), T('k:totbaum', 0.75, 1.15, 0.6), T('k:tanne_b', 0.6, 0.95, 0.4), T('k:kiefer', 0.55, 0.85, 1, true)],
  schlund: [T('k:totbaum', 0.8, 1.3, 1), T('k:kiefer', 0.7, 1.05, 0.5), T('k:totbaum', 0.7, 1.05, 1, true)],
  klippe: [T('k:kiefer', 0.65, 1.05, 1), T('k:totbaum', 0.7, 1.0, 0.3), T('k:kiefer', 0.55, 0.85, 1, true)],
  glut: [T('k:totbaum', 0.75, 1.25, 1.2), T('h:kokospalme', 0.7, 1.0, 0.35), T('h:kokospalme', 0.7, 1.05, 1, true)],
};
const SUB: Record<string, string> = { 'k:tanne_a': 'h:dschungelbaum', 'k:tanne_b': 'h:dschungelbaum', 'k:kiefer': 'h:dschungelbaum', 'k:zypresse': 'h:dschungelbaum', 'k:laubbaum_a': 'h:dschungelbaum', 'k:laubbaum_b': 'h:frangipani', 'k:totbaum': 'h:wurzel', 'k:busch_a': 'h:farn', 'k:busch_b': 'h:farn' };
export const kindOr = (k: string): PropKind => (k[0] === 'k' && !hasKit(k.slice(2)) ? SUB[k] ?? 'h:farn' : k) as PropKind;
const FERNY = (s: IslandStyle) => s === 'tropisch' || s === 'atoll' || s === 'nebel' || s === 'festland';

const choose = (rnd: Rnd, a: Tree[]): Tree => { let t = 0; for (const q of a) t += q.w; let v = rnd() * t; for (const q of a) if ((v -= q.w) <= 0) return q; return a[a.length - 1]; };

/** Ein Baum, wie er in dieser Landschaft wächst (`shore` = am Ufer) */
export function treeOf(style: IslandStyle, rnd: Rnd, shore = false): { k: PropKind; s: number } {
  const l = TREES[style].filter((t) => !!t.shore === shore), t = choose(rnd, l.length ? l : TREES[style]);
  return { k: kindOr(t.k), s: t.s[0] + rnd() * (t.s[1] - t.s[0]) };
}
/** Baum pflanzen: Stammfuß sinkt bis unter den tiefsten Boden, Palmen lehnen leicht zum Licht (Meer) */
export function plantTree(c: Ctx600, k: PropKind, x: number, z: number, s: number) {
  const { rnd, P } = c, palm = k === 'h:kokospalme', yaw = rnd() * TAU, a = Math.atan2(z, x);
  // Neigung in Weltrichtung „hinaus“ auf die eigenen Achsen verteilt
  const lean = palm ? 0.02 + rnd() * 0.075 : (rnd() - 0.5) * 0.05, dir = Math.PI / 2 - a - yaw + (rnd() - 0.5) * 1.4;
  const sy = s * (0.88 + rnd() * 0.26), y = c.hAt(x, z);
  P.one(k, x, z, yaw, s, { sy, pitch: Math.cos(dir) * lean, roll: -Math.sin(dir) * lean, foot: palm ? 0.5 : 0.7 * s, dy: palm ? -0.42 * s : -0.18 * s });
  claim(c, x, z, palm ? 0.9 : 1.5 * s);
  c.trees.push({ x, y, z });
}
/** Busch, Farn, Blütenstrauch */
export function plantBush(c: Ctx600, x: number, z: number, k0 = 1) {
  const { rnd, P, style } = c, v = rnd();
  const k = kindOr(FERNY(style) ? (v < 0.62 ? 'h:farn' : v < 0.72 ? 'h:frangipani' : v < 0.88 ? 'k:busch_a' : 'k:busch_b') : v < 0.55 ? 'k:busch_b' : 'k:busch_a');
  const s = (k === 'h:frangipani' ? 0.45 + rnd() * 0.35 : 0.65 + rnd() * 0.7) * k0;
  P.one(k, x, z, rnd() * TAU, s, { sy: s * (0.8 + rnd() * 0.4), foot: 0.35 * s, dy: -0.05 });
  c.bushes.push({ x, y: c.hAt(x, z), z });
}
/** Findling mit eigenem Gesicht: gedreht, gekippt, halb im Boden */
export function plantRock(c: Ctx600, x: number, z: number, s: number) {
  const { rnd, P } = c, basalt = c.I.plan.rock === 'basalt', v = rnd();
  const k: PropKind = basalt ? (v < 0.5 ? 'k:basalt_c' : v < 0.75 ? 'k:brocken_a' : 'h:fels') : v < 0.42 ? 'k:brocken_a' : v < 0.8 ? 'k:brocken_b' : 'h:fels';
  const q = k === 'k:basalt_c' ? s * 0.62 : k === 'h:fels' ? s * 0.8 : s;
  if (c.I.form.rift && c.I.form.at(x, z, c.I.form.rift.sd) < boundsOf(k).r * q) return;
  // Steine bis Kniehöhe halten niemanden auf, größere bleiben neben den Pfaden (Körperbreite frei)
  if (s >= 0.19 && onPath(c, x, z, 0.9 + boundsOf(k).w * 0.5 * q)) return;
  P.one(k, x, z, rnd() * TAU, q, { free: s < 0.19, sy: q * (0.75 + rnd() * 0.45), pitch: (rnd() - 0.5) * 0.24, roll: (rnd() - 0.5) * 0.24, dy: -0.16 * q });
  claim(c, x, z, boundsOf(k).w * 0.5 * q);
}

/** Liegt der Ort auf einem angelegten Pfad (zu Landmarken, in die Hügel)? Dort steht nie ein Stein im Weg */
export const onPath = (c: Ctx600, x: number, z: number, r = 1.8) => c.I.form.paths.some((p) => p.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < r * r));

export const grassAt = (c: Ctx600, x: number, z: number, k = 1) => {
  const { rg: rnd, veg, hAt, biome } = c, s = (0.85 + rnd() * 0.75) * k, t = 0.86 + rnd() * 0.28, w = (rnd() - 0.5) * 0.12;
  veg.add(wildGras(biome, Math.floor(rnd() * 3)), x, hAt(x, z) - 0.03, z, rnd() * TAU, s, s * (0.8 + rnd() * 0.45), 0, 0, t + w, t, t - w);
};

/** Ufer der Meeresarme, Klüfte und Lavagräben: Felsblöcke, Büsche und Bäume brechen die gerade Kante, Übergänge und Bauplätze bleiben frei */
export function* bankSteps(c: Ctx600): Generator<void> {
  const rifts = (c.def.site ? SITES[c.def.site]?.rifts ?? [] : []).filter((r) => r.kind !== 'kanal' && !c.def.kaiser), { rnd, I, style } = c, F = I.form, p = { x: 0, z: 0, dx: 0, dz: 0 }, shore = TREES[style];
  let step = 0;
  for (const r of rifts) {
    const L = polyLength(r.pts);
    for (let s = 2 + rnd() * 3; s < L; s += 2.6 + rnd() * 4.2) for (const sd of [-1, 1]) {
      if ((++step & 15) === 0) yield;
      if (r.cross.some((k) => Math.abs(k * L - s) < 9) || rnd() < 0.18) continue;
      pointAt(r.pts, s, p);
      const v = rnd(), big = v < 0.5 ? 0.55 + rnd() * 0.75 : 0.35 + rnd() * 0.3, off = riftHalf(r, s, L, sd) + 1.9 + big * 1.7 + rnd() * 1.4, x = p.x - p.dz * off * sd, z = p.z + p.dx * off * sd;
      if (F.at(x, z) < 0.6 || onDirt(c, x, z, 2) || c.clear.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < (q.r * 0.8) ** 2) || c.occ.hit(c.def.x + x, c.def.z + z, 1.1)) continue;
      if (v < 0.62) plantRock(c, x, z, big);
      if (v > 0.35 && r.kind !== 'lava') for (let k = 0; k < 2; k++) { const px = x - p.dz * sd * (1.2 + rnd() * 2) + p.dx * (rnd() - 0.5) * 3, pz = z + p.dx * sd * (1.2 + rnd() * 2) + p.dz * (rnd() - 0.5) * 3; if (F.at(px, pz) > 0.7 && !hits(c, px, pz, 0.4) && !onDirt(c, px, pz, 1)) plantBush(c, px, pz, 0.9); }
      if (v > 0.84 && r.kind !== 'lava') { const px = x - p.dz * sd * 2.4, pz = z + p.dx * sd * 2.4; if (!hits(c, px, pz, 1.3) && !onDirt(c, px, pz, 1.6)) { const t = choose(rnd, shore); plantTree(c, kindOr(t.k), px, pz, t.s[0] + rnd() * (t.s[1] - t.s[0])); } }
    }
    yield;
  }
}

/** Haine mit Unterholz, Strandpalmen, Findlinge, Treibgut, Gras und Blumen */
/** Forstinseln (Hartholz, Teak, Kiefer – ihre Ware laut Markt): dichter Wald statt Parklandschaft */
const WOODED = new Set(['eichenhain', 'harzwald', 'teakholm', 'boisroyal', 'bernsteinkueste']);
export function* floraSteps(c: Ctx600, trees = WOODED.has(c.def.id) ? 1.9 : 1): Generator<void> {
  const { def, I, rnd, rg, E, veg, hAt, biome, style } = c, F = I.form, plan = I.plan, r = def.r;
  const coast = c.walk.coast, area = Math.PI * r * r, dens = Math.max(0.45, Math.min(1.35, c.density)), green = plan.green;
  const set = TREES[style], inland = set.filter((t) => !t.shore), shore = set.filter((t) => t.shore);
  const open = (x: number, z: number, rr: number, sl = 0.6) => openGround(I, def, coast, x, z, rr, sl) && !hits(c, x, z, rr);
  let step = 0;
  const pt = (k0: number, k1: number, q: Rnd = rnd): [number, number] => { const a = q() * TAU, d = E(a) * Math.sqrt(k0 * k0 + q() * (k1 * k1 - k0 * k0)); return [Math.cos(a) * d, Math.sin(a) * d]; };
  const inTown = (x: number, z: number, k: number) => c.clear.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < (q.r * k) ** 2);
  // Haine: Kern dicht, Rand locker; dazwischen bleiben Lichtungen
  // Große Inseln: zusammenhängende Wälder (Wellenlänge 88 m) neben offenem Land statt gleichmäßig verstreuter Baumgruppen
  const big = r > 200, wl = big ? 88 : 34, thr = big ? 0.5 : 0.36;
  const nGrove = Math.min(big ? 430 : 260, Math.max(2, Math.round((area / (r < 60 ? 520 : r < 160 ? 900 : 1700)) * (0.3 + green * 0.9) * trees)));
  const sd = plan.seed & 0xfff;
  for (let g = 0, t = 0; g < nGrove && t < nGrove * 14; t++) {
    if ((++step & 15) === 0) yield;
    const [x, z] = pt(0.05, 0.93);
    if (noise(x / wl + 7, z / wl, sd) < thr || !open(x, z, 2.2, 0.75)) continue;
    const town = inTown(x, z, 0.92);
    if (town && rnd() < 0.6) continue;
    g++;
    const n = town ? 1 : 2 + Math.floor(rnd() * (r < 45 ? 3 : 6)), R = 3 + n * 1.15;
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, d = R * Math.sqrt(rnd()), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (!open(px, pz, 1.2, 0.85)) continue;
      const nearSea = E(Math.atan2(pz, px)) - Math.hypot(px, pz) < 13, tr = choose(rnd, nearSea && shore.length ? shore : inland);
      plantTree(c, kindOr(tr.k), px, pz, tr.s[0] + rnd() * (tr.s[1] - tr.s[0]));
    }
    const nB = Math.round((3 + rnd() * 6) * (0.4 + green * 0.7));
    for (let i = 0; i < nB; i++) { const a = rnd() * TAU, d = R * (0.3 + rnd() * 0.95), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (open(px, pz, 0.45, 0.8)) plantBush(c, px, pz); }
    const nG = Math.round((6 + rg() * 8) * dens);
    for (let i = 0; i < nG; i++) { const a = rg() * TAU, d = R * (0.2 + rg() * 1.05), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (open(px, pz, 0.25, 0.9)) grassAt(c, px, pz, 1.12); }
    if (rnd() < 0.4) { const a = rnd() * TAU, px = x + Math.cos(a) * R, pz = z + Math.sin(a) * R; if (open(px, pz, 1.2, 0.7)) plantRock(c, px, pz, 0.35 + rnd() * 0.5); }
  }
  // Bergflanken: Krüppelbäume, Sträucher und Grasbüschel in den Absätzen, damit kein Hang kahl steht
  const mount = [...plan.massifs, ...plan.hills.filter((h) => h.r * h.h > 7)];
  for (const m of mount) {
    const n = Math.min(150, Math.round((m.r * m.r) / 26 * (0.25 + green * 0.75) * trees));
    for (let i = 0; i < n; i++) {
      if ((++step & 15) === 0) yield;
      const a = rnd() * TAU, d = m.r * (0.12 + 0.86 * Math.sqrt(rnd())), x = m.x + Math.cos(a) * d, z = m.z + Math.sin(a) * d, sl = F.slope(x, z, 2.4);
      if ((sl < 0.5 && F.at(x, z) < 6) || sl > 1.7 || F.at(x, z) < 1.6 || onDirt(c, x, z, 1.3) || hits(c, x, z, 0.5)) continue;
      const v = rnd();
      if (v < (sl < 1.1 ? 0.3 : 0.12) && inland.length) { const tr = choose(rnd, inland), s = tr.s[0] * (0.5 + rnd() * 0.32); if (!hits(c, x, z, 1.1 * s)) plantTree(c, kindOr(tr.k), x, z, s); }
      else if (v < 0.86) plantBush(c, x, z, 0.75 + rnd() * 0.4);
      else if (sl < 1.1) plantRock(c, x, z, 0.35 + rnd() * 0.55);
    }
    const nG = Math.min(170, Math.round((m.r * m.r) / 20 * green * dens));
    for (let i = 0; i < nG; i++) {
      if ((i & 63) === 63) yield;
      const a = rg() * TAU, d = m.r * (0.12 + 0.86 * Math.sqrt(rg())), x = m.x + Math.cos(a) * d, z = m.z + Math.sin(a) * d, sl = F.slope(x, z, 1.4);
      if (sl > 0.5 && sl < 1.25 && F.at(x, z) > 1.6 && !hits(c, x, z, 0.12) && !onDirt(c, x, z, 0.4)) grassAt(c, x, z, 1.05);
    }
  }
  yield;
  // Strandlinie: einzelne Palmen bzw. Krüppelkiefern, Findlinge am Wasser, Treibholz
  const len = TAU * r, nS = Math.round((len / 17) * (0.5 + green * 0.6) * trees);
  for (let i = 0; i < nS && shore.length; i++) {
    if ((++step & 15) === 0) yield;
    const a = rnd() * TAU, d = E(a) - 3.5 - rnd() * 10, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (!open(x, z, 1.6, 0.6)) continue;
    const tr = choose(rnd, shore), n = rnd() < 0.45 ? 2 + Math.floor(rnd() * 2) : 1;
    for (let k = 0; k < n; k++) { const px = x + (rnd() - 0.5) * 4.5 * (k ? 1 : 0), pz = z + (rnd() - 0.5) * 4.5 * (k ? 1 : 0); if (!k || open(px, pz, 1, 0.6)) plantTree(c, kindOr(tr.k), px, pz, tr.s[0] + rnd() * (tr.s[1] - tr.s[0])); }
    if (rnd() < 0.7) for (let k = 0; k < 3; k++) { const px = x + (rnd() - 0.5) * 4, pz = z + (rnd() - 0.5) * 4; if (open(px, pz, 0.4)) plantBush(c, px, pz, 0.8); }
  }
  const nR = Math.round(len / 21);
  for (let i = 0; i < nR; i++) {
    if ((++step & 15) === 0) yield;
    const a = rnd() * TAU, d = E(a) + (rnd() - 0.42) * 6, x = Math.cos(a) * d, z = Math.sin(a) * d, y = F.at(x, z);
    if (y < -1.2 || y > 4 || hits(c, x, z, 1.6) || onDirt(c, x, z, 3) || Math.hypot(x - plan.start.x, z - plan.start.z) < 9) continue;
    const s = 0.4 + rnd() * rnd() * 1.1;
    plantRock(c, x, z, s);
    for (let k = 0; k < 2; k++) { const b = rnd() * TAU, px = x + Math.cos(b) * (1.6 + s * 2), pz = z + Math.sin(b) * (1.6 + s * 2); if (F.at(px, pz) > -0.8 && !hits(c, px, pz, 0.5) && !onDirt(c, px, pz, 1.4)) plantRock(c, px, pz, s * (0.3 + rnd() * 0.3)); }
  }
  const nW = Math.max(1, Math.round(len / 95));
  for (let i = 0; i < nW; i++) {
    const a = rnd() * TAU, d = E(a) - 1.5 - rnd() * 3, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (!open(x, z, 1.4, 0.35)) continue;
    c.P.one(rnd() < 0.6 ? 'h:treibholz' : 'h:baumstamm', x, z, Math.PI / 2 - a + (rnd() - 0.5) * 0.9, 0.7 + rnd() * 0.45, { sy: 0.5, dy: -0.12, foot: 0.5 });
    claim(c, x, z, 1.5);
  }
  yield;
  // Wildnis im Landesinneren: Findlinge
  const nF = Math.round((area / 2600) * (plan.rock === 'basalt' ? 1.4 : 0.9));
  for (let i = 0; i < nF; i++) { if ((++step & 15) === 0) yield; const [x, z] = pt(0.05, 0.9); if (open(x, z, 1.4, 0.9)) plantRock(c, x, z, 0.4 + rnd() * rnd() * 1.0); }
  // Gras: Teppich auf der Wiesendecke, dichter an Pfadrändern und Waldsäumen
  const nT = Math.round(Math.min(3400, area / 6.5) * dens * (0.35 + green * 0.75));
  for (let i = 0; i < nT; i++) {
    if ((i & 63) === 63) yield;
    const [x, z] = pt(0, 0.97, rg), k = Math.round((z - F.x0) / F.cell) * F.n + Math.round((x - F.x0) / F.cell);
    const gr = F.green(k, x, z, F.slope(x, z));
    if (gr < 4 || hits(c, x, z, 0.12)) continue;
    grassAt(c, x, z, gr < 30 ? 0.8 : 1);
  }
  yield;
  const nBl = Math.round(Math.min(620, area / 42) * dens * green * (style === 'glut' || style === 'schlund' ? 0.15 : 1));
  for (let i = 0; i < nBl; i++) {
    if ((i & 63) === 63) yield;
    const [x, z] = pt(0, 0.93, rg), k = Math.round((z - F.x0) / F.cell) * F.n + Math.round((x - F.x0) / F.cell);
    if (noise(x / 13, z / 13, sd + 5) < 0.46 || F.green(k, x, z, F.slope(x, z)) < 25 || hits(c, x, z, 0.15)) continue;
    const s = 0.75 + rg() * 0.55;
    veg.add(wiesenBlume(biome, Math.floor(rg() * 3)), x, hAt(x, z) - 0.02, z, rg() * TAU, s, s);
  }
  // Strand: Kiesel bis Faustgröße; was größer ist, ist ein echter Felsbrocken mit Aufnahme und Schatten, zu einem Drittel im Sand, Kiesel an seinem Fuß.
  // Die Brocken haben eine eigene Zufallsfolge: ihre Lage hängt nicht an der Bewuchsdichte der Grafikstufe
  const rs = seeded(hashId(`${def.id}:strandsteine`)), nB = Math.round(Math.min(190, len * 0.3)), lone: number[] = [], basalt = plan.rock === 'basalt';
  for (let i = 0; i < nB; i++) {
    if ((i & 31) === 31) yield;
    const a = rs() * TAU, d = E(a) + 1.2 - rs() * 9, x = Math.cos(a) * d, z = Math.sin(a) * d, s = rs(), turn = rs() * TAU, v = rs(), p1 = rs() - 0.5, p2 = rs() - 0.5, flat = rs();
    if (F.at(x, z) < -0.3 || hits(c, x, z, 0.7) || onDirt(c, x, z, 0.9) || onPath(c, x, z, 1.2)) continue;
    let near = false; for (let q = 0; q < lone.length; q += 2) if ((lone[q] - x) ** 2 + (lone[q + 1] - z) ** 2 < 2.2) { near = true; break; }
    if (near) continue;
    lone.push(x, z);
    const q = (0.075 + s * s * 0.1) * (basalt ? 0.7 : 1);
    c.P.one(basalt ? 'k:basalt_c' : v < 0.5 ? 'k:brocken_a' : 'k:brocken_b', x, z, turn, q, { free: true, sy: q * (0.9 + flat * 0.5), pitch: p1 * 0.5, roll: p2 * 0.5, foot: 0.1, dy: -0.3 * q });
    for (let k = 0; k < 2; k++) { const b = rg() * TAU, r = 0.18 + rg() * 0.3, px = x + Math.cos(b) * r, pz = z + Math.sin(b) * r; veg.add(kiesel(plan.rock, Math.floor(rg() * 3)), px, hAt(px, pz), pz, rg() * TAU, 0.6 + rg() * 0.4); }
  }
  const nK = Math.round(Math.min(900, len * 1.5) * dens);
  for (let i = 0; i < nK; i++) {
    if ((i & 63) === 63) yield;
    const a = rg() * TAU, d = E(a) + 1.5 - rg() * 9, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (F.at(x, z) < -0.3 || hits(c, x, z, 0.2)) continue;
    veg.add(kiesel(plan.rock, Math.floor(rg() * 3)), x, hAt(x, z), z, rg() * TAU, 0.7 + rg() * 0.6);
  }
}
