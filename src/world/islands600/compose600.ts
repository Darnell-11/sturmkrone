// Inseln 6.0 – Komposition: Landmarken auf ihren Hochflächen, Piratenlager, Dörfer, Hafenorte, Ruinenfelder und Festungen der Inseln ohne Siedlungsplan,
// dazu Hängebrücken, Fahnen und Leuchtfeuer. Alles über den Aufsteller (`place600.ts`), Zufall nur aus der Inselkennung.
import { Group, Mesh } from 'three';
import type { IslandDef, IslandStyle } from '../../data/regions';
import type { FactionId } from '../../data/factions';
import type { GlowPlaced } from '../../render/glow';
import type { LateStep } from '../megaRifts';
import { lighthouseBeams } from '../lighthouseBeam';
import { boxBlocker, coastK, type WalkIsland } from '../islandGround';
import { Occupancy, type Biome, type Scatter, type Spot } from '../vegetation';
import { hashId, seeded } from '../waves';
import { bluntSteps } from './form600';
import { KIT, hasKit, type PropKind } from './kit600';
import { digSpot, fortR, type Mark } from './plan600';
import type { Island600 } from './island600';
import { Placer600, type Set600 } from './place600';
import { barrels, campfire, cargo, climateOf, house, houseLook, houseTint, isOst, kitGlows, kitSet, pick, set600, type HouseLook } from './sets600';
import { siteOfKaiser } from '../../raid/raidSites';
import { bankSteps, claim, cliffSteps, craterSteps, floraSteps, hits, lavaMeshes, outcropSteps, plantBush, plantRock, seaRockSteps, type Ctx600 } from './wild600';
import { fieldSteps, kaiserTownSteps } from './fields600';
import { mastFlag } from './flags600';

const TAU = Math.PI * 2;
export interface Host600 {
  group: Group; def: IslandDef; style: IslandStyle; walk: WalkIsland; hAt: (x: number, z: number) => number;
  /** Netze, die beim Verschmelzen der Insel eigene Netze bleiben */
  keep: Set<Mesh>;
  veg: Scatter; density: number; I: Island600;
}
export interface Comp600 extends Ctx600 { host: Host600; /** Bauweise dieser Insel */ look: HouseLook; ash: boolean; stone?: [number, number, number]; patrols: Spot[][]; /** Netze, die auf der Endhöhe des Geländes sitzen (Ufer der Spalten) */ late: LateStep[] }

/** Bewuchs-Palette einer Landschaft (die drei düsteren Stile leihen sich die nächste) */
export const biome600 = (s: IslandStyle): Biome => (s === 'nebel' ? 'nord' : s === 'sturm' || s === 'schlund' ? 'klippe' : s) as Biome;

export function open600(host: Host600): Comp600 {
  const { def, style, walk, hAt, veg, density, I } = host, occ = new Occupancy();
  const P = new Placer600({ def, walk, hAt, block: (b) => { walk.blockers.push(b); occ.add(b); }, sunk: (x, z) => !!I.form.rift && I.form.at(x, z, I.form.rift.sd) < 1 });
  const ash = style === 'glut';
  const c: Comp600 = {
    host, def, style, climate: climateOf(style), look: houseLook(def.id, def.factionId ?? null, climateOf(style)), biome: biome600(style), walk, I, P, rnd: seeded(hashId(def.id) ^ 0x60c0de), hAt, E: (a) => def.r * coastK(walk.coast, a), density, occ, veg, trees: [], bushes: [], vents: [], lava: [], clear: [],
    rg: seeded(hashId(def.id) ^ 0x6a55),     ash, stone: ash || style === 'schlund' ? [0.5, 0.47, 0.47] : style === 'sturm' || style === 'klippe' ? [0.74, 0.76, 0.8] : undefined, patrols: [], late: [],
  };
  const d = digSpot(def);
  occ.add({ x: def.x + d.x, z: def.z + d.z, r: 3 });
  // Ankerpunkte des Kaiser-Raids (Beutekiste, Flagge, Mörser) bleiben frei von Allee, Fels und Bewuchs
  const site = def.kaiser ? siteOfKaiser(def.id) : null;
  if (site) for (const p of [site.chest, site.flag, ...site.mortars]) claim(c, p.x, p.z, 2.6);
  return c;
}

/** Punkt relativ zu einer Stelle, `yaw` = Blick (rotation.y, lokal +z nach vorn, +x nach links gesehen von vorn) */
const off = (x: number, z: number, yaw: number, ox: number, oz: number): [number, number] => [x + ox * Math.cos(yaw) + oz * Math.sin(yaw), z - ox * Math.sin(yaw) + oz * Math.cos(yaw)];
const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);

/** Bausatz setzen, wenn der Platz frei und trocken ist */
function trySet(c: Comp600, S: Set600 | null, x: number, z: number, yaw: number, r: number, o: { force?: boolean; blend?: number; dirt?: number } = {}): boolean {
  if (!S) return false;
  if (c.P.clash(S, x, z, yaw) > 0.3) return false;
  if (!o.force && (hits(c, x, z, r) || c.I.form.at(x, z) < 1 || Math.hypot(x, z) > c.E(Math.atan2(z, x)) - r * 0.55 - 1.5)) return false;
  c.P.set(S, x, z, yaw, o.blend ?? 3);
  if (o.dirt !== 0 && S.pad) c.I.form.tread(x, z, Math.max(S.pad[0], S.pad[1]) * 0.56, o.dirt ?? 0.6);
  return true;
}
const small = (c: Comp600, k: PropKind, x: number, z: number, yaw = c.rnd() * TAU, s = 1, r = 0.8, o: Parameters<Placer600['one']>[5] = {}) => {
  if (hits(c, x, z, r) || c.I.form.at(x, z) < 0.95) return false;
  c.P.one(k, x, z, yaw, s, o);
  return true;
};
/** Frachtstapel oder Fässer als ein Satz (obere Kisten stehen auf den unteren) */
const pile = (c: Comp600, refs: Set600['refs'], x: number, z: number, yaw = 0, r = 1.5) => {
  if (hits(c, x, z, r) || c.I.form.at(x, z) < 1 || c.I.form.slope(x, z, 1.6) > 0.5) return false;
  c.P.set({ refs: refs.map((q) => (q.free ? q : { ...q, own: 0.3 })) }, x, z, yaw);
  return true;
};
const lantern = (c: Comp600, x: number, z: number, yaw = 0) => {
  if (hits(c, x, z, 0.5) || c.I.form.at(x, z) < 0.95) return false;
  if (hasKit('laternenmast')) c.P.set({ refs: [{ k: 'k:laternenmast', x: 0, z: 0, s: 1 }], foot: 0.3, glows: kitGlows('laternenmast') }, x, z, yaw);
  else { c.P.one('h:poller', x, z, yaw, 0.7); c.P.glow('torch', x, 1.25, z, 0.6, 6); }
  return true;
};
/** Kanone mit Rohr in Blickrichtung `yaw`; Modell zeigt mit dem Rohr nach −x */
const CANNON = Math.PI / 2;
const cannonAt = (c: Comp600, x: number, y: number, z: number, yaw: number, s = 1.12) => { c.P.fix('h:kanone', x, y, z, yaw + CANNON, s, { free: true }); };
/** Kanonen auf den Ankern eines Bausteins (Mauerkrone, Bastion) */
function arm(c: Comp600, id: string, x: number, y: number, z: number, yaw: number, s: number, dirOf: (ax: number, az: number) => number, every = 1) {
  let i = 0;
  for (const [n, a] of Object.entries(KIT[id]?.anchors ?? {})) {
    if (!n.startsWith('kanone')) continue;
    if (i++ % every) continue;
    const [ax, ay, az] = a as number[], [px, pz] = off(x, z, yaw, ax * s, az * s);
    cannonAt(c, px, y + ay * s, pz, yaw + dirOf(ax, az));
  }
}
const flagAt = (c: Comp600, id: string, x: number, y: number, z: number, yaw: number, s: number, big = 1) => {
  const a = KIT[id]?.anchors.flagge as number[] | undefined;
  if (!a) return;
  const [px, pz] = off(x, z, yaw, a[0] * s, a[2] * s);
  c.P.flags.push({ x: px, y: y + a[1] * s, z: pz, big });
};

// ---------- Landmarken ----------

function lighthouse(c: Comp600, x: number, z: number, yaw: number, s = 1) {
  const y = c.P.set(kitSet('leuchtturm', s, { round: true, margin: 2.4 }), x, z, yaw, 4);
  const lz = (KIT.leuchtturm.anchors.licht as number[])[1] * s, bm = lighthouseBeams();
  bm.position.set(x, y + lz, z);
  c.host.group.add(bm);
  bm.traverse((o) => { if ((o as Mesh).isMesh || (o as { isPoints?: boolean }).isPoints) c.host.keep.add(o as Mesh); });
  c.P.glows.push({ kind: 'lamp', x, y: y + lz, z, ground: y + lz - 1.9, size: 6.5, pool: 6 });
}

/**
 * Küstenfestung, je Macht ein eigenes Bauwerk: Eisenreich und Marine setzen ein Rundfort mit dunklen Flügelmauern, das Ostreich einen Wachturm mit
 * überdachten Trockenmauern, die übrigen eine Sternbastion mit Rundtürmen – dahinter Zollturm, Kapelle, Kontor oder Speicher und der Flaggenplatz.
 */
function coastFort(c: Comp600, m: Mark, sea: number) {
  const { P, rnd, def } = c, { x, z } = m, big = m.r > 16, fid = def.factionId ?? null, at = (ox: number, oz: number): [number, number] => off(x, z, sea, ox, oz), tint = c.stone;
  const back = (S: Set600 | null, ox: number, oz: number, r: number, yaw = sea) => trySet(c, S, ...at(ox, oz), yaw, r);
  let hof = -9.6;
  if (isOst(c.look) && hasKit('turm_ost') && hasKit('mauer_ost')) {
    const s = big ? 1.3 : 1.05, w = 4.4 * s;
    P.set(kitSet('turm_ost', s, { margin: 0.8, flag: true }), ...at(0, 2), sea, 4);
    for (const sd of [-1, 1]) {
      P.set(kitSet('mauer_ost', 1, { margin: 0 }), ...at(sd * (w + 2.85), 1.2), sea, 3);
      if (big) P.set(kitSet('turm_ost', 0.76, { margin: 0.4 }), ...at(sd * (w + 9.35), 0.9), sea, 3);
      for (let i = 0; i < (big ? 2 : 1); i++) small(c, 'h:kanone', ...at(sd * (w + 1.6 + i * 3.4), 5.4), sea + CANNON, 1.08, 1.1);
    }
    if (big) { back(house(rnd, c.climate, false, c.look), -7.4, -9, 5.4); back(set600('lagerhaus', rnd, undefined, c.style, c.look), 7.6, -9.4, 5.4); }
  } else {
    const iron = fid === 'deutschland' || fid === 'marine' || c.ash, dark: [number, number, number] | undefined = iron && fid !== 'marine' ? [0.62, 0.62, 0.66] : tint;
    if (iron) {
      const s = big ? 1 : 0.92, y = P.set(kitSet('eisenfort', s, { round: true, margin: 1.4 }), x, z, sea + Math.PI, 4);
      arm(c, 'eisenfort', x, y, z, sea + Math.PI, s, (ax, az) => Math.atan2(ax, az));
      if (c.ash) { const q = KIT.eisenfort.anchors.rauch as number[]; c.vents.push({ x, y: y + q[1] * s, z }); }
      P.flags.push({ x, y: y + 15 * s, z, big: 1.2 }); hof = -11.6;
    } else {
      const [bx, bz] = at(0, big ? 5 : 0), y = P.set(kitSet('bastion', 1, { tint }), bx, bz, sea, 4);
      arm(c, 'bastion', bx, y, bz, sea, 1, (ax, az) => (Math.abs(ax) > 4.5 && az < 0 ? Math.sign(ax) * Math.PI / 2 : Math.sign(ax) * 0.785 * (Math.abs(ax) > 2 ? 1 : 0.5)));
    }
    if (big) {
      // Flügelmauern mit Geschützen und Rundtürmen
      const e = iron ? 8.5 : 7.3, sx = iron ? 0.42 : 0.56;
      for (const sd of [-1, 1]) {
        const [wx, wz] = at(sd * (e + 6 * sx), 0.4), y = P.set({ refs: [{ k: 'k:seemauer', x: 0, z: 0, s: 1, sx, tint: dark }], pad: [12 * sx, 4.8, 0, -0.2] }, wx, wz, sea, 4);
        const gun = KIT.seemauer.anchors[Object.keys(KIT.seemauer.anchors).find((n) => n.startsWith('kanone'))!] as number[];
        cannonAt(c, wx + Math.sin(sea) * gun[2], y + gun[1], wz + Math.cos(sea) * gun[2], sea);
        P.set(hasKit('mauerturm') ? kitSet('mauerturm', 1, { round: true, margin: 0.6, tint: dark }) : kitSet('bastion', 0.5, { tint: dark }), ...at(sd * (e + 12 * sx + 2.9), -0.2), sea + sd * 0.4, 4);
      }
      const S = fid === 'niederlande' && hasKit('zollturm') ? kitSet('zollturm', 0.9) : fid === 'frankreich' && hasKit('kapelle') ? kitSet('kapelle', 1, { tint }) : fid === 'england' ? set600('lagerhaus', rnd, undefined, c.style, c.look) : house(rnd, c.climate, true, c.look);
      back(S, iron ? 9.4 : 7, iron ? -11 : -10.4, 5.2); back(house(rnd, c.climate, true, c.look), iron ? -9.4 : -7.6, iron ? -11 : -10, 5.2);
    }
  }
  if (big) pole(c, ...at(0, hof - 2.4), sea, 1);
  lantern(c, ...at(3.6, hof), sea + Math.PI);
  pile(c, cargo(rnd), ...at(-3.8, hof - 0.4), sea, 1);
}

function markSteps(c: Comp600, m: Mark) {
  const { P, rnd, I, def } = c, { x, z, yaw } = m, at = (ox: number, oz: number) => off(x, z, yaw, ox, oz), sea = Math.atan2(x, z);
  const around = (n: number, r0: number, r1: number, fn: (px: number, pz: number, a: number) => void) => { const a0 = rnd() * TAU; for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU + (rnd() - 0.5) * 0.7, d = r0 + rnd() * (r1 - r0); fn(x + Math.sin(a) * d, z + Math.cos(a) * d, a); } };
  const stones = (n: number) => around(n, m.r * 0.78, m.r * 1.12, (px, pz) => { if (!hits(c, px, pz, 1.2) && I.form.dirt[0] >= 0) plantRock(c, px, pz, 0.35 + rnd() * 0.5); });
  I.form.tread(x, z, m.r * 0.62, 0.75);
  switch (m.kind) {
    case 'leuchtturm': {
      lighthouse(c, x, z, yaw, def.r < 40 ? 0.82 : 1);
      const [bx, bz] = at(-m.r * 0.72, -1.5); pile(c, barrels(rnd), bx, bz, 0, 0.9);
      const [lx, lz] = at(3.2, 5.6); lantern(c, lx, lz, yaw);
      stones(3);
      break;
    }
    case 'leuchtfeuer': {
      const big = I.plan.arch === 'vulkan', s = big ? 1.7 : 1.1, y = P.set(kitSet('leuchtfeuer', s), x, z, yaw);
      P.fires.push({ x, y: y + 4.6 * s, z });
      if (big) { c.vents.push({ x, y: y + 5.6 * s, z }); P.glows.push({ kind: 'fire', x: x + 0.5, y: y + 4.75 * s, z: z - 0.3, ground: null, size: 4.6, pool: 20 }, { kind: 'fire', x: x - 0.6, y: y + 4.7 * s, z: z + 0.4, ground: null, size: 3.4, pool: 12 }); }
      for (const [ox, oz] of [[3.6, -1.4], [3.9, -0.6]]) { const [px, pz] = at(ox, oz); small(c, 'h:baumstamm', px, pz, yaw + 0.2 * rnd(), 0.62, 0.7, { sy: 0.5 }); }
      stones(3);
      break;
    }
    case 'muehlen': {
      const mill = (ox: number, oz: number, s: number, dy: number, sp: number) => {
        const [px, pz] = at(ox, oz), my = yaw + dy, y = P.set(kitSet('muehle', s, { round: true, margin: 1.6, tint: houseTint(rnd, c.climate) }), px, pz, my, 3), hub = KIT.muehle.anchors.nabe as number[];
        const [hx, hz] = off(px, pz, my, hub[0] * s, hub[2] * s);
        P.fix('k:muehle_fluegel', hx, y + hub[1] * s, hz, my, s, { spin: sp, free: true });
      };
      mill(-5.4, 2.6, 1, 0.12, 1); mill(6.2, -4.6, 0.8, -0.1, 1.18);
      for (const [ox, oz, k] of [[2.2, 4.6, 'h:karren'], [0.4, 5.6, 'h:getreidesaecke'], [1.6, 6.6, 'h:getreidesaecke'], [-9.2, 5.4, 'h:fass']] as [number, number, PropKind][]) { const [px, pz] = at(ox, oz); small(c, k, px, pz, rnd() * TAU, 1, 0.7); }
      break;
    }
    case 'palast': { const y = P.set(kitSet('palast', 1, { flag: false }), x, z, yaw, 4); flagAt(c, 'palast', x, y, z, yaw, 1, 1.5); break; }
    case 'bastion': coastFort(c, m, sea); break;
    case 'eisenfort': {
      const s = def.r < 60 ? 0.86 : 1, y = P.set(kitSet('eisenfort', s, { round: true, margin: 2 }), x, z, yaw, 4);
      arm(c, 'eisenfort', x, y, z, yaw, s, (ax, az) => Math.atan2(ax, az));
      const q = KIT.eisenfort.anchors.rauch as number[]; c.vents.push({ x, y: y + q[1] * s, z });
      for (const sd of [-1, 1]) { const [px, pz] = at(sd * 5.2, 10.6 * s); small(c, 'h:feuerstelle', px, pz, 0, 1.1, 0.8); P.glow('fire', px, 0.3, pz, 1.2, 9); }
      break;
    }
    case 'kapelle': if (hasKit('kapelle')) {
      P.set(kitSet('kapelle', 1, { tint: c.climate === 'warm' || c.climate === 'atoll' ? undefined : houseTint(rnd, c.climate) }), x, z, yaw, 3.5);
      for (const sd of [-1, 1]) { const [px, pz] = at(sd * 5.6, 6.5); lantern(c, px, pz, yaw); }
      const [ex, ez] = at(-6.6, 1.5); small(c, 'h:engel', ex, ez, yaw + 0.4, 1.05, 0.8);
      break;
    } break;
    case 'zollturm': if (hasKit('zollturm')) { P.set(kitSet('zollturm', 1, { tint: c.ash ? [0.55, 0.5, 0.5] : undefined }), x, z, yaw, 3.5); pile(c, cargo(rnd), ...at(5.6, 4.6), yaw, 1); } break;
    case 'turmruine': if (hasKit('leuchtturm_ruine')) { P.set(kitSet('leuchtturm_ruine', def.r < 40 ? 0.8 : 1, { round: true, tint: c.stone }), x, z, yaw, 3.5); stones(4); } break;
    case 'tempel': if (hasKit('ruine_tempel')) {
      P.set(kitSet('ruine_tempel', 1, { tint: c.stone }), x, z, yaw, 4);
      for (const sd of [-1, 1]) { const [px, pz] = at(sd * 9.6, 5.4); if (small(c, 'h:poller', px, pz, 0, 0.75, 0.6)) P.glow('torch', px, 1.4, pz, 0.8, 7); }
      stones(3);
      break;
    } break;
    case 'bogenreihe': if (hasKit('ruine_bogenreihe')) { P.set(kitSet('ruine_bogenreihe', 1, { tint: c.stone }), x, z, yaw, 4); stones(4); } break;
    case 'krypta': if (hasKit('krypta')) {
      P.set(kitSet('krypta', 1, { tint: c.stone }), x, z, yaw, 3.5);
      const [ex, ez] = at(6.4, 4.8); small(c, 'h:engel', ex, ez, yaw - 0.4, 1.05, 0.8);
      stones(3);
      break;
    } break;
    case 'hoehle': {
      P.set({ refs: [{ k: 'k:hoehle', x: 0, z: 0, s: 1 }], pad: [21, 15, 0, 0] }, x, z, yaw, 4);
      // Schmugglerlager in der Kaverne: Feuer am Eingang, Kisten, Fässer, Truhe im Halbdunkel
      const [fx, fz] = at(0.6, 8.6); P.set(campfire(rnd), fx, fz, yaw);
      P.fix('h:eisentruhe', ...((): [number, number, number] => { const [a, b] = at(-1.6, -3.4); return [a, c.hAt(a, b), b]; })(), yaw + 0.3, 1.15);
      P.set({ refs: cargo(rnd).map((q) => ({ ...q, x: q.x * 0.9, z: q.z * 0.9, ...(q.free ? {} : { own: 0.3 }) })) }, ...at(2.2, -2.2), yaw);
      const [lx, lz] = at(-2.4, 1.2); P.glow('lamp', lx, 1.7, lz, 0.9, 8);
      break;
    }
    case 'wrack': {
      const s = Math.min(0.72, 0.36 + def.r * 0.004), a = Math.atan2(z, x), w = -a + Math.PI / 2 + (rnd() - 0.5) * 0.7;
      // der Rumpf liegt mit der Neigung des Strands und steckt überall im Sand
      const end = (ox: number) => { const [px, pz] = off(x, z, w, ox * s, 0); return Math.max(-2.6, I.form.at(px, pz)); };
      const p = P.fix('h:wrack', x, 0, z, w, s, { roll: Math.max(-0.26, Math.min(0.26, Math.atan2(end(9) - end(-9), 18 * s))), pitch: 0.05 + rnd() * 0.05 });
      p.y = P.seat(p) - 0.35 * s;
      for (let i = 0; i < 5; i++) { const [px, pz] = off(x, z, w, (rnd() - 0.5) * 24 * s, (rnd() < 0.5 ? -1 : 1) * (8 + rnd() * 5) * s); small(c, pick(rnd, ['h:kiste', 'h:fass', 'h:treibholz', 'h:kiste']) as PropKind, px, pz, rnd() * TAU, 0.9, 0.7, { pitch: (rnd() - 0.5) * 0.4, roll: (rnd() - 0.5) * 0.4, dy: -0.12 }); }
      break;
    }
    case 'wachhoehe': {
      if (hasKit('wachturm_holz')) P.set(kitSet('wachturm_holz', 1, { round: true, margin: 1.4 }), x, z, yaw, 3);
      const [fx, fz] = at(3.9, 3.6); if (!hits(c, fx, fz, 0.9)) P.set(campfire(rnd), fx, fz, yaw);
      pile(c, barrels(rnd), ...at(-4.2, 2.4), yaw, 0.9);
      break;
    }
    case 'mast': pole(c, x, z, yaw, 1); stones(4); break;
  }
}

/** Flaggenmast mit wehendem Tuch der Macht (herrenlos: schlichtes Tuch der Freibeuter) */
function pole(c: Comp600, x: number, z: number, yaw: number, s = 1): boolean {
  if (!hasKit('fahnenmast')) return false;
  const S = kitSet('fahnenmast', s, { round: true, margin: 1.2 }), q = c.P.room(S, x, z, yaw, 12);
  if (!q) return false;
  flagAt(c, 'fahnenmast', q[0], c.P.set(S, q[0], q[1], yaw, 2.4), q[1], yaw, s, s * 1.15);
  return true;
}

// ---------- Orte ----------

/** Piratenlager: Palisadenring mit Tor zum Landeplatz, Wachtürme, Zelte um das große Feuer, Hütte des Hauptmanns, hoher Fahnenmast */
function* campSteps(c: Comp600): Generator<void> {
  const { P, rnd, I } = c, f = I.plan.focus!, R = 14.6, s0 = I.plan.start;
  const hutS = () => set600('holzhuette', rnd, undefined, c.style, c.look);
  I.form.level(f.x, f.z, 2 * R + 3, 2 * R + 3, 0, 6, true);
  I.form.tread(f.x, f.z, R * 0.62, 0.95);
  const gy = face(f.x, f.z, s0.x, s0.z), g = (a: number, d: number): [number, number] => [f.x + Math.sin(gy + a) * d, f.z + Math.cos(gy + a) * d];
  // großes Feuer in der Mitte
  P.set(campfire(rnd, true), f.x, f.z, rnd() * TAU);
  yield;
  // Palisade: gerade Stücke im Vieleck, Tor zum Meer
  if (hasKit('palisade')) {
    const n = Math.max(8, Math.round((TAU * R - 8) / 5.9)), gHalf = 4 / R, step = (TAU - 2 * gHalf) / n;
    for (let i = 0; i < n; i++) {
      const a = gHalf + (i + 0.5) * step, [x, z] = g(a, R * Math.cos(step / 2)), sx = (2 * R * Math.sin(step / 2)) / 5.86;
      if (I.form.at(x, z) < 0.8) continue;
      P.one('k:palisade', x, z, gy + a, 1, { sx, foot: 2.6 });
    }
    const [tx, tz] = g(0, R - 0.1);
    if (hasKit('palisadentor')) P.set(kitSet('palisadentor', 1), tx, tz, gy, 2);
  }
  I.form.tread(...g(0, R), 4, 1);
  yield;
  for (const sd of [-1, 1]) { const [x, z] = g(sd * 0.5, R - 3.6); if (hasKit('wachturm_holz') && (sd > 0 || c.def.r > 44)) P.set(kitSet('wachturm_holz', 0.92, { round: true }), x, z, gy, 2); }
  const [hx, hz] = g(Math.PI, R * 0.62), H = hutS(); if (H) P.set(H, hx, hz, gy, 2);
  yield;
  for (const a of [1.25, -1.25, 1.95, -1.95]) {
    const [x, z] = g(a, R - 5.2);
    if (hasKit('zelt')) { P.set({ ...kitSet('zelt', 0.94, { tint: pick(rnd, [[1, 1, 1], [0.95, 0.72, 0.6], [0.72, 0.82, 0.92], [0.9, 0.84, 0.66]] as [number, number, number][]) }) }, x, z, gy + a + Math.PI, 1.5); }
  }
  yield;
  { const [x, z] = g(Math.PI * 0.72, 6.2); if (!hits(c, x, z, 1)) pole(c, x, z, gy, 0.86); }
  const put = (k: PropKind, a: number, d: number, s = 1, dy = 0) => { const [x, z] = g(a, d); small(c, k, x, z, gy + a + Math.PI + (rnd() - 0.5) * 0.3, s, 0.7, { dy }); };
  put('h:waffenstaender', 0.95, 7.2); put('h:karren', -0.95, 6.8, 0.92); put('h:kanone', 0.36, R - 6.4, 1.05); put('h:kanone', -0.36, R - 6.4, 1.05);
  if (rnd() < 0.55) put('h:galgen', -Math.PI * 0.72, R - 5.8, 0.85);
  for (const a of [2.55, -2.5]) { const [x, z] = g(a, R - 3.2); pile(c, rnd() < 0.5 ? cargo(rnd) : barrels(rnd), x, z, gy, 1.2); }
  // Laternen am Weg zum Tor
  for (const [a, d] of [[0.42, R + 3.2], [-0.42, R + 3.2]] as [number, number][]) lantern(c, ...g(a, d), gy);
}

/** Wohnhaus an eine Stelle, dazu Vorplatz und Pfad zur Ortsmitte */
function homeAt(c: Comp600, x: number, z: number, yaw: number, to: { x: number; z: number }, S: Set600 = house(c.rnd, c.climate, false, c.look), r = 5.4): boolean {
  if (!trySet(c, S, x, z, yaw, r)) return false;
  pathTo(c, x + Math.sin(yaw) * 5.4, z + Math.cos(yaw) * 5.4, to.x, to.z);
  return true;
}
function pathTo(c: Comp600, ax: number, az: number, bx: number, bz: number, w = 1.5) {
  const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 1.4)), k = (c.rnd() - 0.5) * l * 0.22, nx = -(bz - az) / (l || 1), nz = (bx - ax) / (l || 1);
  for (let i = 0; i <= n; i++) { const t = i / n, b = Math.sin(t * Math.PI) * k; c.I.form.tread(ax + (bx - ax) * t + nx * b, az + (bz - az) * t + nz * b, w, 1); }
}

/** Fischerdorf: Häuser um Platz oder Strandzeile, Brunnen, Netze, Boote, Gärten */
function* villageSteps(c: Comp600): Generator<void> {
  const { rnd, I } = c, f = I.plan.focus!, s0 = I.plan.start, a0 = face(f.x, f.z, s0.x, s0.z);
  const n = c.def.r < 45 ? 3 + Math.floor(rnd() * 2) : 4 + Math.floor(rnd() * 3), R = Math.max(10.5, f.r * 0.72);
  I.form.tread(f.x, f.z, 5.5, 0.95);
  if (rnd() < 0.55) c.P.set(set600('brunnen', rnd, undefined, c.style, c.look)!, f.x, f.z, a0); else c.P.set(campfire(rnd, true), f.x, f.z, a0);
  for (let i = 0; i < n; i++) {
    // Bogen um den Platz, zum Landeplatz hin offen
    const a = a0 + Math.PI + ((i - (n - 1) / 2) / Math.max(1, n - 1)) * 4.3 + (rnd() - 0.5) * 0.18, d = R * (0.95 + rnd() * 0.2), x = f.x + Math.sin(a) * d, z = f.z + Math.cos(a) * d;
    homeAt(c, x, z, face(x, z, f.x, f.z) + (rnd() - 0.5) * 0.3, f);
    yield;
  }
  for (const sd of [-1, 1]) lantern(c, ...off(f.x, f.z, a0, sd * 3.4, 3.6), a0);
  { const [x, z] = off(f.x, f.z, a0, -4.8, 0.6); if (rnd() < 0.6) trySet(c, set600('marktstand', rnd, undefined, c.style, c.look), x, z, a0 + 1.2, 1.8); }
  yield;
  shoreGear(c, 3 + Math.floor(rnd() * 2));
}

/** Strandgut der Fischer: Boote im Sand, Netzgestelle, Fässer, Laterne am Landeplatz */
function shoreGear(c: Comp600, n: number, a0 = c.I.plan.start.a) {
  const { rnd, E, I } = c;
  for (let i = 0, t = 0; i < n && t < 20; t++) {
    const a = a0 + (rnd() < 0.5 ? -1 : 1) * (6.5 + rnd() * 22) / E(a0), d = E(a) - 3.2 - rnd() * 2.5, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (hits(c, x, z, 2.2) || I.form.at(x, z) < 0.9 || I.form.slope(x, z) > 0.4) continue;
    const y = Math.PI / 2 - a, v = rnd();
    if (v < 0.5) c.P.one('h:ruderboot', x, z, y + Math.PI / 2 + (rnd() - 0.5) * 0.5, 1, { roll: (rnd() - 0.5) * 0.24, dy: -0.06, foot: 0.9 });
    else if (v < 0.78 && hasKit('netzgestell')) c.P.one('k:netzgestell', x, z, y + (rnd() - 0.5) * 0.4, 1);
    else pile(c, cargo(rnd), x, z);
    claim(c, x, z, 2);
    i++;
  }
  for (const sd of [-1, 1]) { const a = a0 + (sd * 3.4) / E(a0), d = E(a) - 5; lantern(c, Math.cos(a) * d, Math.sin(a) * d, Math.PI / 2 - a); }
}

/** Hafenort hinter dem Steg: Kontor und Kran am Kai, Marktplatz mit Brunnen, Häuserbogen, Kapelle am Hang */
function* harborSteps(c: Comp600): Generator<void> {
  const { rnd, I, E, style } = c, s0 = I.plan.start, a = s0.a, yaw = Math.PI / 2 - a, r = c.def.r;
  // Ortsrahmen: Ursprung am Fuß des Stegs, +z zum Meer, x entlang des Kais
  // gespiegelt oder nicht, dazu drei Ortsgrundrisse: kein Hafen gleicht dem nächsten
  const mir = rnd() < 0.5 ? -1 : 1, form = Math.floor(rnd() * 3);
  const w = (x: number, z: number): [number, number] => off(Math.cos(a) * E(a), Math.sin(a) * E(a), yaw, x * mir, z);
  const back = Math.min(form === 1 ? 21 : 26, r * 0.42), [mx, mz] = w(0, -back);
  I.form.tread(mx, mz, 7.5, 0.95); pathTo(c, ...w(0, -3), mx, mz, 2.4);
  for (let x = -20; x <= 20; x += 2.6) I.form.tread(...w(x, -7.5), 2.6, 0.8);
  c.P.set(set600('brunnen', rnd, undefined, style, c.look)!, mx, mz, yaw);
  yield;
  trySet(c, set600('lagerhaus', rnd, undefined, style, c.look), ...w(form === 2 ? -19 : -15.5, form === 2 ? -16 : -13), yaw + (form === 2 ? mir * 1.2 : 0), 5.5);
  trySet(c, set600('kran', rnd, undefined, style, c.look), ...w(form === 1 ? 13 : 8.6, -6.4), yaw, 3);
  yield;
  for (const [x, z, dy] of [[-6.4, -back + 3, 0.5], [6.2, -back + 4, -0.5], [6.6, -back - 3.6, -1.2]] as [number, number, number][]) trySet(c, set600('marktstand', rnd, undefined, style, c.look), ...w(x, z), yaw + dy * mir, 1.9);
  yield;
  const HOMES: [number, number, number][][] = [
    // Bogen um den Markt · Zeile am Kai mit Hintergasse · Gasse den Hang hinauf
    [[16.5, -15.5, -0.25], [-13.5, -back - 5, 1.2], [14.5, -back - 6, -1.2], [-6.5, -back - 13.5, 0.3], [7.5, -back - 14.5, -0.3], [-24, -back + 4, 0.9], [25, -back - 1, -0.9]],
    [[19.5, -13, 0], [28.5, -14.5, -0.15], [-25.5, -14, 0.12], [-12.5, -back - 8.5, 0.15], [0, -back - 11.5, 0], [12.5, -back - 9.5, -0.2], [24, -back - 7, -0.5]],
    [[15, -17, -1.45], [-10.5, -back - 7, 1.45], [12, -back - 9, -1.45], [-9.5, -back - 18, 1.35], [11, -back - 20, -1.35], [24, -14, 0.1], [-24, -back - 9, 0.6]],
  ];
  const homes = HOMES[form];
  let n = 0;
  for (const [x, z, dy] of homes) { if (n >= (r < 70 ? 4 : 6)) break; const [px, pz] = w(x, z); if (homeAt(c, px, pz, yaw + dy * mir + (rnd() - 0.5) * 0.2, { x: mx, z: mz }, house(rnd, c.climate, n === 0, c.look))) n++; yield; }
  trySet(c, hasKit('kapelle') && !I.plan.marks.some((m) => m.kind === 'kapelle') ? kitSet('kapelle', 0.9, { tint: c.climate === 'warm' ? undefined : houseTint(rnd, c.climate) }) : null, ...w(form === 1 ? 3 : -1, -back - (form === 1 ? 23 : form === 2 ? 30 : 27)), yaw, 6.5);
  yield;
  // Kaikante: Laternen, Poller, Frachtstapel, Boote
  for (const x of [-18, -9.5, 4.2, 14, 21]) lantern(c, ...w(x, -4.6), yaw);
  for (const x of [-12.5, -6, 6.4]) small(c, 'h:poller', ...w(x, -2.6), yaw, 0.72, 0.6);
  for (const x of [-9, 13.2, -20]) { pile(c, rnd() < 0.65 ? cargo(rnd) : barrels(rnd), ...w(x, -8.6), yaw, 1.8); }
  small(c, 'h:karren', ...w(-3.8, -11.5), yaw + 0.5, 0.95, 1.4); small(c, 'h:anschlagbrett', ...w(3.6, -11.5), yaw, 1, 1); small(c, 'h:anker', ...w(-4.4, -5.2), yaw + 0.3, 0.8, 1);
  shoreGear(c, 3, a);
}

/** Schatzinsel: Lagerrest eines Gestrandeten – Feuer, Kisten, Truhe, Hängelampe */
function* treasureSteps(c: Comp600): Generator<void> {
  const { rnd, I } = c, f = I.plan.focus!, a0 = face(f.x, f.z, I.plan.start.x, I.plan.start.z);
  I.form.tread(f.x, f.z, 4.5, 0.8);
  c.P.set(campfire(rnd), f.x, f.z, a0);
  if (hasKit('zelt')) c.P.set(kitSet('zelt', 0.8, { tint: [0.86, 0.78, 0.6] }), ...off(f.x, f.z, a0, -4.6, -2.2), a0 + 0.9, 1.6);
  yield;
  pile(c, cargo(rnd), ...off(f.x, f.z, a0, 3.6, -2.4), a0, 1.2);
  small(c, 'h:ruderboot', ...off(f.x, f.z, a0, 1.6, 6.2), a0 + 0.5, 1, 1.6, { roll: 0.2, dy: -0.06 });
  lantern(c, ...off(f.x, f.z, a0, 2.6, 2.6), a0);
}

/** Ruinenfeld: Säulenreihen und Bogenstücke im Kreis um den Kristall, Prozessionsweg mit Fackeln, überwucherte Trümmer */
function* ruinSteps(c: Comp600): Generator<void> {
  const { rnd, I, P, def } = c, r = def.r, s0 = I.plan.start, a0 = Math.atan2(s0.x, s0.z), R = Math.min(r * 0.4, 24), tint = c.stone;
  I.form.tread(0, 0, 9, 0.7);
  if (hasKit('ruine_tempel') && r > 48) trySet(c, kitSet('ruine_tempel', 0.86, { tint }), Math.sin(a0 + Math.PI) * (R + 3), Math.cos(a0 + Math.PI) * (R + 3), a0, 7, { dirt: 0.4 });
  yield;
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = a0 + 0.62 + (i / (n - 1)) * (TAU - 1.24), x = Math.sin(a) * R, z = Math.cos(a) * R, v = rnd();
    const S = v < 0.42 && hasKit('ruine_bogenreihe') ? kitSet('ruine_bogenreihe', 0.6, { tint }) : hasKit('saeulen') ? kitSet('saeulen', 0.9 + rnd() * 0.2, { tint }) : hasKit('ruine_bogenreihe') ? kitSet('ruine_bogenreihe', 0.5, { tint }) : null;
    trySet(c, S, x, z, a + Math.PI + (rnd() - 0.5) * 0.3, 4.6, { dirt: 0.3 });
    yield;
  }
  for (const d of [9.5, 15.5]) for (const sd of [-1, 1]) { const [x, z] = off(0, 0, a0, sd * 2.9, d); if (small(c, 'h:poller', x, z, 0, 0.72, 0.6)) P.glow('torch', x, 1.32, z, 0.8, 7); }
  for (let i = 0; i < 9; i++) { const a = rnd() * TAU, d = R * (0.6 + rnd() * 0.65), x = Math.sin(a) * d, z = Math.cos(a) * d; if (!hits(c, x, z, 1.4) && I.form.at(x, z) > 1 && Math.abs(Math.sin((a - a0) / 2)) > 0.22) { plantRock(c, x, z, 0.3 + rnd() * 0.4); plantBush(c, x + 1.2, z + 0.6, 0.8); } }
}

export interface Fort { gates: { x: number; z: number; yaw: number }[]; corners: { x: number; z: number; yaw: number }[]; R: number; a0: number }
/**
 * Festungsring aus dem Insel-Kit: regelmäßiges Vieleck, an den Ecken Bastionen (nach außen) oder Rundtürme, dazwischen Seemauern mit Batterien, in den
 * Mitten der gewählten Seiten die Seetore. Die Mauerkrone läuft durch: 5,8 m überall, Rampen an den Bastionen.
 */
export function* fortSteps(c: Comp600, o: { R: number; sides: number; gates: number[]; a0: number; bastions?: boolean; guns?: number; stair?: number }, out: Fort): Generator<void> {
  const { P, I } = c, { R, sides, a0 } = o, st = TAU / sides, tint = c.stone;
  out.R = R; out.a0 = a0;
  const V = Array.from({ length: sides }, (_, i) => { const a = a0 + (i + 0.5) * st; return { x: Math.sin(a) * R, z: Math.cos(a) * R, yaw: a }; });
  // die ganze Festung steht auf einer Höhe (`Plan600.fort`, eingeebnet beim Formen): Mauerkronen fluchten, Tore sitzen eben
  if (!I.plan.fort) I.form.plateau(R + 8);
  const flat = (x: number, z: number, w: number, d: number, yaw: number) => I.form.level(x, z, w, d, yaw, 5, false);
  // Ostreich: Trockenmauern mit Schindelkrone, Wachtürme an den Ecken, Balkentore
  const ost = isOst(c.look) && hasKit('mauer_ost') && hasKit('turm_ost') && hasKit('torburg_ost');
  for (let i = 0; i < sides; i++) {
    const v = V[i];
    if (ost) P.set(kitSet('turm_ost', o.bastions !== false ? 1.12 : 0.9, { margin: 0.8, flag: o.bastions !== false }), v.x, v.z, v.yaw, 4);
    else if (o.bastions !== false) {
      const y = P.set({ ...kitSet('bastion', 1, { tint }) }, v.x, v.z, v.yaw, 4);
      arm(c, 'bastion', v.x, y, v.z, v.yaw, 1, (ax, az) => (Math.abs(ax) > 4.5 && az < 0 ? Math.sign(ax) * Math.PI / 2 : Math.sign(ax) * (Math.abs(ax) > 2 ? 0.9 : 0.3)));
    } else P.set(hasKit('mauerturm') ? kitSet('mauerturm', 1, { round: true, tint }) : kitSet('bastion', 0.8, { tint }), v.x, v.z, v.yaw, 4);
    out.corners.push(v);
    yield;
  }
  for (let i = 0; i < sides; i++) {
    const p = V[(i + sides - 1) % sides], q = V[i], dx = q.x - p.x, dz = q.z - p.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, yaw = a0 + i * st, gate = o.gates.includes(i);
    const inset = ost ? (o.bastions !== false ? 5.5 : 4.5) : o.bastions !== false ? 5.4 : 3.2;
    const wall = (from: number, to: number) => {
      if (ost) {
        const len = to - from, n = Math.max(1, Math.round(len / 6.06)), sx = len / n / 6.06;
        for (let k = 0; k < n; k++) {
          const t = from + (k + 0.5) * (len / n), x = p.x + ux * t, z = p.z + uz * t;
          P.set({ refs: [{ k: 'k:mauer_ost', x: 0, z: 0, s: 1, sx }], pad: [6.06 * sx, 3.4, 0, 0.2] }, x, z, yaw, 4);
          if (o.guns && k % (o.guns * 2) === 1) small(c, 'h:kanone', ...off(x, z, yaw, 0, 3.6), yaw + CANNON, 1.1, 1.1);
        }
        return;
      }
      const len = to - from, n = Math.max(1, Math.round(len / 12)), sx = len / n / 12;
      for (let k = 0; k < n; k++) {
        const t = from + (k + 0.5) * (len / n), x = p.x + ux * t, z = p.z + uz * t, id = o.stair && k === Math.floor(n / 2) && hasKit('seemauer_treppe') ? 'seemauer_treppe' : 'seemauer';
        const y = P.set({ refs: [{ k: `k:${id}`, x: 0, z: 0, s: 1, sx, tint }], pad: [12 * sx, 4.8, 0, -0.2] }, x, z, yaw, 4);
        if (o.guns && k % o.guns === 0) arm(c, 'seemauer', x, y, z, yaw, 1, () => 0, 2);
      }
    };
    if (gate) {
      const m = L / 2, gx = p.x + ux * m, gz = p.z + uz * m, half = ost ? 9 : 10.2, y = P.set(ost ? kitSet('torburg_ost', 1, { margin: 1.4, flag: true }) : kitSet('seetor', 1, { tint, margin: 1.6 }), gx, gz, yaw, 5);
      if (!ost) for (const k of ['flagge_l', 'flagge_r']) { const a = KIT.seetor.anchors[k] as number[], [fx, fz] = off(gx, gz, yaw, a[0], a[2]); P.flags.push({ x: fx, y: y + a[1], z: fz, big: 1 }); }
      out.gates.push({ x: gx, z: gz, yaw });
      flat(...off(gx, gz, yaw, 0, 8), 8, 14, yaw); flat(...off(gx, gz, yaw, 0, -8), 8, 14, yaw);
      for (let t = -14; t <= 14; t += 2) I.form.tread(...off(gx, gz, yaw, 0, t), 3.4, 1);
      if (m - half > inset + 2) { wall(inset, m - half); wall(m + half, L - inset); }
    } else wall(inset, L - inset);
    yield;
  }
}

/** Festung einer Weltmacht oder der Marine: Mauerring mit Bastionen, Seetor zum Landeplatz, Palast oder Bergfried, Kasernen, Paradeplatz mit Flaggenmast */
function* strongholdSteps(c: Comp600): Generator<void> {
  const { def, rnd, I, P, style } = c, r = def.r, big = r > 200, s0 = I.plan.start, a0 = Math.atan2(s0.x, s0.z), fid = def.factionId ?? null;
  const R = fortR(def), sides = big ? 10 : r > 90 ? 6 : 5, F: Fort = { gates: [], corners: [], R, a0 };
  yield* fortSteps(c, { R, sides, gates: big ? [0, 3, 5, 7] : [0, Math.floor(sides / 2)], a0, bastions: big || r > 90, guns: big ? 2 : 2, stair: 1 }, F);
  const inner = R * Math.cos(Math.PI / sides) - 6, w = (x: number, z: number): [number, number] => off(0, 0, a0, x, z);
  // Straßen: Tor – Platz – Bergfried
  for (const g of F.gates) { const l = Math.hypot(g.x, g.z), n = Math.ceil(l / 2); for (let i = 0; i <= n; i++) I.form.tread((g.x * i) / n, (g.z * i) / n, 3.2, 1); }
  I.form.tread(0, 0, big ? 16 : 10, 1);
  yield;
  const keepZ = -inner * (big ? 0.46 : 0.56), [kx, kz] = w(0, keepZ);
  const ks = big ? 1.35 : 0.9, tenshu = isOst(c.look) && hasKit('tenshu600'), fortKeep = !tenshu && (c.ash || fid === 'marine' || fid === 'deutschland');
  const y = tenshu ? P.set(kitSet('tenshu600', big ? 1 : 0.72, { margin: 2, flag: true, big: 1.4 }), kx, kz, a0, 5) : P.set(fortKeep ? kitSet('eisenfort', ks * 1.15, { round: true, margin: 2 }) : kitSet('palast', ks, {}), kx, kz, a0, 4);
  if (fortKeep) { arm(c, 'eisenfort', kx, y, kz, a0, ks * 1.15, (ax, az) => Math.atan2(ax, az)); P.flags.push({ x: kx, y: y + 17 * ks, z: kz, big: 1.4 }); } else if (!tenshu) flagAt(c, 'palast', kx, y, kz, a0, ks, 1.6);
  yield;
  // Paradeplatz: hoher Flaggenmast abseits der Mitte (dort wartet der Kommandant), Brunnen, Kanonenreihe
  pole(c, ...w(big ? 15 : 9.5, big ? 4 : 3), a0, big ? 1.4 : 1);
  { const [bx, bz] = w(big ? -16 : -10, big ? 5 : 3.4); trySet(c, set600('brunnen', rnd, undefined, style, c.look), bx, bz, a0, 2.4); }
  // Hofgebäude an der Innenseite der Mauer, Türen zum Platz
  const items = big ? 14 : r > 90 ? 6 : 4;
  for (let i = 0; i < items; i++) {
    const a = a0 + ((i + 0.5) / items) * TAU, d = inner - 8 - (i % 2 && big ? 16 : 0), x = Math.sin(a) * d, z = Math.cos(a) * d;
    if (F.gates.some((g) => Math.abs(Math.sin((Math.atan2(g.x, g.z) - a) / 2)) * 2 * d < 11)) continue;
    const k = i % 4, S = k === 1 ? set600('lagerhaus', rnd, undefined, style, c.look) : k === 3 && i === 3 && hasKit('kapelle') ? kitSet('kapelle', 1, { tint: c.stone }) : house(rnd, c.climate, true, c.look);
    if (trySet(c, S, x, z, Math.atan2(-x, -z), k === 1 ? 7.5 : 6.4)) pathTo(c, x * 0.86, z * 0.86, x * 0.55, z * 0.55);
    yield;
  }
  // Festungsstadt: zwei gepflasterte Ringgassen mit Häuserzeilen beiderseits, zu den Toren und zum Platz hin offen
  if (big) for (const [lane, fill] of [[inner - 26, 0.86], [inner - 72, 0.7]] as const) {
    if (lane < 44) continue;
    for (let a = 0, st = 1.7 / lane; a < TAU; a += st) I.form.tread(Math.sin(a) * lane, Math.cos(a) * lane, 2.7, 1);
    yield;
    for (const sd of [1, -1]) {
      const d = lane + sd * 8.6;
      for (let a = rnd() * 0.05; a < TAU; ) {
        const st = (12.4 + rnd() * 3.4) / d, x = Math.sin(a) * d, z = Math.cos(a) * d; a += st;
        if (F.gates.some((g) => Math.abs(Math.sin((Math.atan2(g.x, g.z) - a + st) / 2)) * 2 * d < 13)) continue;
        if (rnd() > fill) { if (rnd() < 0.5) plantBush(c, x, z, 0.9); continue; }
        const k = rnd(), S = k < 0.16 ? set600('lagerhaus', rnd, undefined, style, c.look) : house(rnd, c.climate, k < 0.6, c.look);
        trySet(c, S, x, z, sd > 0 ? Math.atan2(-x, -z) : Math.atan2(x, z), 5.7);
        yield;
      }
    }
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + 0.13; lantern(c, Math.sin(a) * (lane + 3), Math.cos(a) * (lane + 3), a); }
  }
  const rows = big ? 5 : 3;
  for (let i = 0; i < rows; i++) for (const sd of [-1, 1]) { const [x, z] = w(sd * (big ? 7 : 5.4), inner * 0.38 + i * 3.4); small(c, 'h:kanone', x, z, a0 + CANNON + sd * 0.0, 1.05, 1.1); }
  for (const g of F.gates) for (const sd of [-1, 1]) { lantern(c, ...off(g.x, g.z, g.yaw, sd * 4.6, -6.5), g.yaw); lantern(c, ...off(g.x, g.z, g.yaw, sd * 4.6, 8), g.yaw); }
  for (let i = 0; i < (big ? 12 : 5); i++) { const a = rnd() * TAU, d = inner - 3.6, x = Math.sin(a) * d, z = Math.cos(a) * d; pile(c, cargo(rnd), x, z, a, 2); }
  yield;
  const ring = (f: number, n: number, b: number): Spot[] => Array.from({ length: n }, (_, i) => { const a = b + (i / n) * TAU; return { x: Math.sin(a) * R * f, y: 0, z: Math.cos(a) * R * f }; });
  c.patrols.push(ring(0.42, 8, a0 + 0.1), ring(0.72, 12, a0 + 0.4));
  c.patrols.push(F.gates.flatMap((g) => [{ x: g.x * 0.8, y: 0, z: g.z * 0.8 }, { x: 0, y: 0, z: 0 }]));
}

/** Festung eines Endbosses: kleiner Mauerring, Mitte frei zum Kampf, dunkles Tor, Feuerschalen */
function* bossSteps(c: Comp600): Generator<void> {
  const { def, rnd, I, P, ash } = c, r = def.r, s0 = I.plan.start, a0 = Math.atan2(s0.x, s0.z);
  if (I.plan.arch === 'vulkan') {
    // Kesselarena: Feuerschalen im Kreis, eiserne Reste, der Boden festgetreten
    const R = r * 0.22; I.form.tread(0, 0, R, 0.7);
    for (let i = 0; i < 6; i++) { const a = a0 + (i + 0.5) * (TAU / 6), x = Math.sin(a) * R, z = Math.cos(a) * R; if (small(c, 'h:feuerstelle', x, z, 0, 1.2, 0.9)) { P.glow('fire', x, 0.32, z, 1.4, 10); P.fires.push({ x, y: c.hAt(x, z) + 0.4, z }); } }
    return;
  }
  const north = def.id === 'festungnordwacht', R = fortR(def), sides = north ? 7 : 5, F: Fort = { gates: [], corners: [], R, a0 };
  if (R > 20) yield* fortSteps(c, { R, sides, gates: [0, Math.floor(sides / 2) + (north ? 1 : 0)], a0, bastions: R > 40, guns: 2, stair: 1 }, F);
  I.form.tread(0, 0, 9, 1);
  for (const g of F.gates) { const n = Math.ceil(R / 2); for (let i = 0; i <= n; i++) I.form.tread((g.x * i) / n, (g.z * i) / n, 2.8, 1); }
  const inner = R * Math.cos(Math.PI / sides) - 5;
  if (north) { const [kx, kz] = off(0, 0, a0, inner * 0.35, -inner * 0.56), y = P.set(kitSet('eisenfort', 1.05, { round: true }), kx, kz, a0, 4); arm(c, 'eisenfort', kx, y, kz, a0, 1.05, (ax, az) => Math.atan2(ax, az)); P.flags.push({ x: kx, y: y + 16.5, z: kz, big: 1.4 }); }
  yield;
  const n = north ? 5 : 3;
  for (let i = 0; i < n; i++) {
    const a = a0 + Math.PI * 0.42 + (i / Math.max(1, n - 1)) * Math.PI * 1.16, d = inner - 5.5, x = Math.sin(a) * d, z = Math.cos(a) * d;
    trySet(c, i % 2 ? set600('lagerhaus', rnd, undefined, c.style, c.look) : house(rnd, ash ? 'asche' : 'rauh', true, c.look), x, z, Math.atan2(-x, -z), 5.6);
    yield;
  }
  for (let i = 0; i < 4; i++) { const a = a0 + 0.5 + i * (TAU / 4), d = Math.min(12, inner * 0.55), x = Math.sin(a) * d, z = Math.cos(a) * d; if (small(c, 'h:feuerstelle', x, z, 0, 1.15, 0.9)) P.glow('fire', x, 0.32, z, 1.3, 10); }
  pole(c, ...off(0, 0, a0, inner * 0.42, inner * 0.3), a0, 1);
}

/** Schmuggler-Hängebrücke über die Mündung der Lagune: Seilsegmente mit Durchhang, Masten an beiden Ufern, Laufdeck */
function ropeBridge(c: Comp600) {
  const { I, P, walk, def } = c, L = I.plan.lagoon, F = I.form;
  if (!L || !hasKit('bruecke_seil')) return;
  const ux = Math.cos(L.mouth), uz = Math.sin(L.mouth), nx = -uz, nz = ux;
  let best: { ax: number; az: number; bx: number; bz: number; L: number } | null = null;
  for (let d = L.r * 0.7; d < L.r + 26; d += 2) {
    const mx = L.x + ux * d, mz = L.z + uz * d;
    if (F.at(mx, mz) > 0.2) continue;
    let p = 0, q = 0;
    while (p < 34 && F.at(mx + nx * p, mz + nz * p) < 1.12) p += 0.5;
    while (q < 34 && F.at(mx - nx * q, mz - nz * q) < 1.12) q += 0.5;
    if (p >= 34 || q >= 34) continue;
    const len = p + q;
    if (!best || len < best.L) best = { ax: mx - nx * (q + 1.4), az: mz - nz * (q + 1.4), bx: mx + nx * (p + 1.4), bz: mz + nz * (p + 1.4), L: len + 2.8 };
  }
  if (!best) return;
  const b = best, n = Math.max(2, Math.round(b.L / 4)), sx = b.L / n / 4, dx = (b.bx - b.ax) / b.L, dz = (b.bz - b.az) / b.L, yaw = Math.atan2(-dz, dx);
  // beide Brückenköpfe als kleine Erdkuppen, damit das Deck in Schritthöhe ansetzt
  const head = (x: number, z: number) => I.form.level(x, z, 6, 6, 0, 4.5, true, undefined, 1, Math.max(1.95, F.at(x, z)));
  const yA = head(b.ax - dx * 2, b.az - dz * 2), yB = head(b.bx + dx * 2, b.bz + dz * 2);
  const sag = Math.min(1, b.L * 0.03), yAt = (t: number) => Math.max(1.9, yA + (yB - yA) * t + 0.12 - Math.sin(t * Math.PI) * sag);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, y0 = yAt(t0), y1 = yAt(t1), t = (t0 + t1) / 2, x = b.ax + (b.bx - b.ax) * t, z = b.az + (b.bz - b.az) * t, hl = b.L / n / 2;
    P.fix('k:bruecke_seil', x, (y0 + y1) / 2, z, yaw, 1, { sx, roll: Math.atan2(y1 - y0, b.L / n), free: true });
    // Laufdeck: Länge entlang der lokalen z-Achse, y0 am −z-Ende
    (walk.decks ??= []).push({ x: def.x + x, z: def.z + z, hw: 0.86, hl: hl + 0.05, yaw: Math.atan2(dx, dz), y0, y1, r2: (hl + 1.2) ** 2 });
    for (const sd of [-1, 1]) walk.blockers.push(boxBlocker(def.x + x - dz * sd * 1.02, def.z + z + dx * sd * 1.02, 0.16, b.L / n, Math.atan2(dx, dz)));
  }
  if (hasKit('bruecke_mast')) for (const [x, z, y] of [[b.ax, b.az, yaw + Math.PI], [b.bx, b.bz, yaw]]) { P.one('k:bruecke_mast', x, z, y, 1, { free: true, foot: 1.2 }); P.glow('torch', x - dz * 1.5, 2.5, z + dx * 1.5, 0.7, 7); }
  // Brücke und beide Zugänge bleiben frei
  for (let t = -5; t <= b.L + 5; t += 1.6) claim(c, b.ax + dx * t, b.az + dz * t, 2.2);
  for (const [x, z, s] of [[b.ax, b.az, -1], [b.bx, b.bz, 1]]) for (let t = 0; t < 6; t += 1.5) I.form.tread(x + dx * s * t, z + dz * s * t, 2, 0.8);
}

/** Schmuggler-Atoll: Stelzenhütten und Boote am Ufer der Lagune, Fackeln, Lagerfeuer unter Palmen */
function atollSteps(c: Comp600) {
  const { I, rnd } = c, L = I.plan.lagoon;
  if (!L) return;
  let n = 0;
  for (let i = 0; i < 26 && n < 4; i++) {
    const a = L.mouth + 0.9 + (i / 26) * (TAU - 1.8), ux = Math.cos(a), uz = Math.sin(a);
    let d = L.r * 0.4; while (d < L.r * 1.9 && I.form.at(L.x + ux * d, L.z + uz * d) < 1.15) d += 0.5;
    const x = L.x + ux * (d + 5.4), z = L.z + uz * (d + 5.4);
    if (I.form.at(x, z) < 1 || Math.hypot(x, z) > c.E(Math.atan2(z, x)) - 6) continue;
    if (trySet(c, set600('stelzenhuette', rnd, undefined, 'atoll'), x, z, Math.atan2(-ux, -uz), 5.4)) {
      n++; i += 4;
      small(c, 'h:ruderboot', L.x + ux * (d - 0.6) + uz * 3, L.z + uz * (d - 0.6) - ux * 3, Math.PI / 2 - a, 0.95, 1.2, { roll: 0.12, dy: -0.05 });
      const [lx, lz] = [L.x + ux * (d + 1) - uz * 2.4, L.z + uz * (d + 1) + ux * 2.4]; lantern(c, lx, lz, a);
    }
  }
}

/** Steg aus dem Insel-Kit (Deckhöhe 1,45 m, Module 4,5 m ab z = −3 wie der alte Steg), Laterne und Poller am Kopf */
export function pier600(c: Comp600, x: number, z: number, yaw: number, len: number): [r: number, ox: number, oz: number][] | null {
  if (!hasKit('steg_modul600')) return null;
  const { P, rnd } = c, n = Math.ceil((len + 3) / 4.5), at = (ox: number, oz: number) => off(x, z, yaw, ox, oz);
  // Kollisionskreise im Raum des Stegs: Pfähle der Module (je bei z + 1) und alles, was auf den Bohlen steht
  const solid: [number, number, number][] = [];
  const put = (k: PropKind, ox: number, oz: number, y: number, dy = 0, s = 1, r = 0) => { const [px, pz] = at(ox, oz); P.fix(k, px, y, pz, yaw + dy, s, { free: true }); if (r) solid.push([r, ox, oz]); };
  for (let i = 0; i < n - 1; i++) if (i * 4.5 > 2) for (const sd of [-1, 1]) solid.push([0.17, sd * 1.55, -2 + i * 4.5]);
  for (const sd of [-1, 1]) solid.push([0.27, sd * 1.95, (n - 1) * 4.5 + 0.85]);
  for (let i = 0; i < n; i++) put(i === n - 1 && hasKit('steg_kopf600') ? 'k:steg_kopf600' : 'k:steg_modul600', 0, -3 + i * 4.5, 0);
  // vier Ausstattungen: Laternen rechts, links, versetzt oder als Paar am Kopf; dazu Fässer, Netze, Fracht oder die Fahne der Macht
  const v = Math.floor(rnd() * 4), sd0 = v === 1 ? -1 : 1, lamps: [number, number][] = v === 2 ? [[1, len * 0.34], [-1, len - 1.6]] : v === 3 ? [[1, len - 1.5], [-1, len - 1.5]] : [[sd0, len / 2], [sd0, len - 1.4]];
  if (hasKit('laternenmast')) for (const [ls, oz] of lamps) {
    const ly = yaw + (Math.PI / 2) * ls, [px, pz] = at(1.25 * ls, oz); P.fix('k:laternenmast', px, 1.45, pz, ly, 0.86, { free: true }); solid.push([0.24, 1.25 * ls, oz]);
    for (const g of kitGlows('laternenmast', 0.86)) { const [gx, gz] = off(px, pz, ly, g.x, g.z); P.glows.push({ kind: 'lamp', x: gx, y: 1.45 + g.y, z: gz, ground: 1.45, size: g.size, pool: g.pool }); }
  }
  put('h:fass', -1.16 * sd0, len * 0.36, 1.45, rnd() * 6, 0.8, 0.3); if (rnd() < 0.7) put('h:kiste', -1.12 * sd0, len * 0.36 + 1, 1.45, 0.1, 0.72, 0.42);
  if (v === 2) { put('h:kiste', 1.1, len * 0.62, 1.45, 0.2, 0.78, 0.45); put('h:fass', 1.16, len * 0.62 + 1.05, 1.45, 1, 0.78, 0.3); put('h:fass', 1.14, len * 0.62 - 1, 1.45, 3, 0.8, 0.3); }
  if (v === 1 && hasKit('netzgestell') && len > 13) { put('k:netzgestell', 1.05, len * 0.58, 1.45, Math.PI / 2, 0.62); for (const d of [-1.1, -0.55, 0, 0.55, 1.1]) solid.push([0.28, 1.12, len * 0.58 + d]); }
  if (v === 3 && hasKit('fahnenmast')) { const [fx, fz] = at(1.05, len * 0.55); P.fix('k:fahnenmast', fx, 1.45, fz, yaw, 0.42, { free: true }); flagAt(c, 'fahnenmast', fx, 1.45, fz, yaw, 0.42, 0.62); solid.push([0.45, 1.05, len * 0.55]); }
  return solid;
}

// ---------- Ablauf ----------

/** Bauten der Inseln ohne Siedlungsplan nach Inselart */
export function* kindSteps(c: Comp600): Generator<void> {
  const { def, I } = c;
  switch (def.kind) {
    case 'camp': yield* campSteps(c); break;
    case 'quiet': if (!def.skerry && I.plan.focus) yield* villageSteps(c); break;
    case 'harbor': yield* harborSteps(c); break;
    case 'treasure': yield* treasureSteps(c); break;
    case 'ruin': yield* ruinSteps(c); break;
    case 'boss': yield* bossSteps(c); break;
    case 'citadel': case 'marinefort': yield* strongholdSteps(c); break;
    case 'lighthouse': if (!def.skerry) {
      const a0 = Math.atan2(I.plan.start.x, I.plan.start.z), [x, z] = off(0, 0, a0, 11.5, 1.5);
      trySet(c, house(c.rnd, c.climate, false, c.look), x, z, a0 - 0.4, 5.4);
      shoreGear(c, 2);
    } break;
    default: break;
  }
}

/** Landmarken, Klippen, Vulkan, Felsen und Bewuchs aller Inseln (nach den Bauten) */
export function* wildSteps(c: Comp600): Generator<void> {
  // Reste zwischen Bauplätzen und Wegen (Zacken, Messergrate) abrunden, bevor Fels und Bewuchs kommen; wo schon etwas steht, bleibt der Boden
  {
    const S = 3, taken = new Set<number>(), key = (x: number, z: number) => Math.round(x / S) * 4096 + Math.round(z / S);
    for (const p of c.P.props) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) taken.add(key(p.x + a * S, p.z + b * S));
    yield* bluntSteps(c.I.form, (x, z) => taken.has(key(x, z)));
  }
  // Tordurchfahrten bleiben frei: kein Stein und kein Strauch im Tor (auch davor und dahinter nicht)
  for (const q of c.P.placed) if (/^k:(seetor|torburg_ost|tor_ost|palisadentor)$/.test(q.set.refs[0]?.k ?? '')) for (const o of [-4.5, 0, 4.5]) { const [x, z] = off(q.x, q.z, q.yaw, 0, o); claim(c, x, z, 2.6); }
  if (c.I.plan.lagoon) { ropeBridge(c); atollSteps(c); yield; }
  for (const m of c.I.plan.marks) { markSteps(c, m); yield; }
  craterSteps(c); yield;
  yield* cliffSteps(c);
  yield* kaiserTownSteps(c);
  yield* outcropSteps(c);
  yield* fieldSteps(c);
  seaRockSteps(c); yield;
  yield* bankSteps(c);
  yield* floraSteps(c);
}

export interface Done600 { glows: GlowPlaced[]; fires: Spot[]; smokes: Spot[]; flags: Mesh[]; lava: Mesh[] }
/** Nach dem Geländenetz: endgültige Höhen, Fahnen, Lava */
export function* finish600(c: Comp600): Generator<void, Done600> {
  yield* c.P.settle();
  const flags: Mesh[] = [], fid = (c.def.factionId ?? null) as FactionId | null;
  for (const f of c.P.flags) { const m = mastFlag(fid, f.big); m.position.set(f.x, f.y, f.z); flags.push(m); }
  yield;
  return { glows: c.P.glows, fires: c.P.fires, smokes: c.P.smokes, flags, lava: lavaMeshes(c) };
}
