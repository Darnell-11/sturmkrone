// Inseln 6.0 – Kulturland: Felder, Obst- und Weingärten auf den großen besiedelten Inseln, Stadtboden und Hausgärten in den Vierteln der Kaiser-Inseln
// und der Burgberg (Terrassenmauern, Baumreihen, Oberstadt am Fuß). Alles liegt auf dem fertigen Gelände (Farbe des Grunds: `Form600.hue`, kein
// eigenes Netz) und steht als Lage-Daten im gemeinsamen Instanz-Feld. Zufall nur aus der Inselkennung; Ähren und Reben im Gras-Sammler laufen über `rg`.
import { kaiserLayout } from '../../data/kaiserIslands';
import type { PowerId } from '../../data/factions';
import type { IslandStyle } from '../../data/regions';
import type { Comp600 } from './compose600';
import { frucht, type Frucht } from './flora600';
import { boundsOf } from './kit600';
import { polyDist } from './plan600';
import { cargo, house, set600 } from './sets600';
import { claim, hits, plantBush, plantTree, treeOf } from './wild600';

const TAU = Math.PI * 2, RAD = Math.PI / 180;

type Crop = 'weizen' | 'stoppel' | 'acker' | 'kohl' | 'reis' | 'lavendel' | 'wein' | 'obst';
/** Farbe des Grunds je Frucht, `row` Reihenabstand, `step` Abstand in der Reihe, `s` Größe */
const CROP: Record<Crop, { hue: number; row: number; step: number; s: number }> = {
  weizen: { hue: 0xb08f56, row: 1.05, step: 0.95, s: 1.15 },
  stoppel: { hue: 0xc2a578, row: 1.5, step: 1.1, s: 1.05 },
  acker: { hue: 0x8a6444, row: 0, step: 0, s: 0 },
  kohl: { hue: 0x8f7a4a, row: 1.1, step: 0.75, s: 1.1 },
  reis: { hue: 0x6d6a48, row: 1.1, step: 0.95, s: 1.1 },
  lavendel: { hue: 0xa08a78, row: 1.6, step: 0.62, s: 1.35 },
  wein: { hue: 0xb99a6c, row: 0, step: 0, s: 0 },
  obst: { hue: 0, row: 0, step: 0, s: 0 },
};
/** Anbau je Landschaft (öfter genannt = häufiger) */
const FARM: Partial<Record<IslandStyle, Crop[]>> = {
  festland: ['weizen', 'weizen', 'stoppel', 'acker', 'kohl', 'obst'], kreide: ['weizen', 'weizen', 'stoppel', 'acker', 'kohl', 'obst'],
  weinland: ['wein', 'wein', 'lavendel', 'lavendel', 'weizen', 'obst'], nord: ['weizen', 'acker', 'kohl', 'stoppel', 'obst'], nebel: ['acker', 'kohl', 'weizen'],
  klippe: ['weizen', 'stoppel', 'acker', 'obst'], sturm: ['stoppel', 'acker', 'kohl'], tropisch: ['reis', 'kohl', 'obst', 'obst'], glut: ['reis', 'reis', 'acker', 'kohl'],
};

/** Feld: Grund gefärbt und locker, Reihen in Feldrichtung, am Rand Mauer oder Zaun mit Durchgängen */
function field(c: Comp600, crop: Crop, x: number, z: number, hw: number, hd: number, yaw: number) {
  const { rnd, rg, P, I, veg, hAt, style } = c, D = CROP[crop], s = Math.sin(yaw), k = Math.cos(yaw), dens = Math.min(1.2, c.density);
  const at = (ox: number, oz: number): [number, number] => [x + ox * k + oz * s, z - ox * s + oz * k];
  if (D.hue) I.form.plot(x, z, hw, hd, yaw, D.hue);
  if (D.row) {
    for (let ox = -hw + 1.2; ox < hw - 0.8; ox += D.row) for (let oz = -hd + 1; oz < hd - 0.8; oz += D.step / dens) {
      const [px, pz] = at(ox + (rg() - 0.5) * 0.22, oz + (rg() - 0.5) * 0.3), q = D.s * (0.88 + rg() * 0.26), t = 0.88 + rg() * 0.24;
      veg.add(frucht(crop as Frucht, Math.floor(rg() * 3)), px, hAt(px, pz) - 0.03, pz, yaw + (crop === 'stoppel' ? Math.PI / 2 : rg() * TAU), q, q * (0.88 + rg() * 0.24), 0, 0, t);
    }
  } else if (crop === 'wein') {
    for (let ox = -hw + 1.8; ox < hw - 1; ox += 3.1) for (let oz = -hd + 1.5; oz < hd - 1; oz += 1.75) {
      const [px, pz] = at(ox, oz), q = 0.72 + rnd() * 0.2;
      P.one('k:busch_a', px, pz, yaw + (rnd() - 0.5) * 0.5, q, { sx: q * 0.62, sy: q * 1.05, sz: q * 1.1, foot: 0.3, free: true });
    }
  } else if (crop === 'obst') {
    for (let ox = -hw + 3.5; ox < hw - 2.5; ox += 7.4) for (let oz = -hd + 3.5; oz < hd - 2.5; oz += 7.4) if (rnd() < 0.9) {
      const [px, pz] = at(ox + (rnd() - 0.5) * 0.9, oz + (rnd() - 0.5) * 0.9), t = treeOf(style, rnd);
      plantTree(c, t.k, px, pz, t.s * 0.62);
    }
  } else if (rnd() < 0.7) { const [px, pz] = at(hw * 0.5, hd - 2.5); if (!hits(c, px, pz, 1.2)) P.one('h:karren', px, pz, yaw + 0.6, 0.9); }
  // Einfriedung: zwei Seiten, je Seite ein Durchgang
  const rail = style === 'kreide' || style === 'klippe' || style === 'weinland' || style === 'glut' ? 'k:trockenmauer' : 'k:holzzaun', len = 4.1;
  if (crop !== 'reis') for (const [ax, az, bx, bz] of [[-hw - 0.9, -hd, -hw - 0.9, hd], [-hw, -hd - 0.9, hw, -hd - 0.9]]) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.floor(L / len), gap = Math.floor(rnd() * n), ry = az === bz ? yaw : yaw + Math.PI / 2;
    for (let i = 0; i < n; i++) {
      if (i === gap || rnd() < 0.12) continue;
      const t = (i + 0.5) / n, [px, pz] = at(ax + (bx - ax) * t, az + (bz - az) * t);
      if (I.form.at(px, pz, I.form.dirt) > 0.55 && !D.hue) continue;
      if (!hits(c, px, pz, 0.7)) P.one(rail, px, pz, ry, 1, { sy: 0.72 + rnd() * 0.14 });
    }
  }
  // belegt: keine Haine, Findlinge oder Gräser im Feld
  for (let ox = -hw + 2; ox <= hw; ox += 5) for (let oz = -hd + 2; oz <= hd; oz += 5) claim(c, ...at(ox, oz), 3.4);
}

/** Straße oder Pfad näher als `r`? (die kahlen Erdflecken der Wiese zählen nicht) */
function wayNear(c: Comp600, x: number, z: number, r: number): boolean {
  return !!c.roads?.some((q) => polyDist(q.pts, x, z) < q.w / 2 + r) || c.I.form.paths.some((p) => p.some(([a, b], i) => (i & 1) === 0 && (a - x) ** 2 + (b - z) ** 2 < (r + 1.6) ** 2));
}

/** Felder in Fluren: erst eine freie ebene Stelle, dann schließen Nachbarfelder in gleicher Richtung an; an jeder zweiten Flur ein Gehöft */
export function* fieldSteps(c: Comp600): Generator<void> {
  const { def, I, rnd, style } = c, F = I.form, plan = I.plan, crops = FARM[style], r = def.r;
  if (!crops || r < 230 || plan.green < 0.55 && !def.kaiser) return;
  const L = def.kaiser && def.factionId ? kaiserLayout({ r, power: def.factionId as PowerId }) : null;
  const gates = L ? L.outerGates.map((g) => [Math.sin(g * RAD) * L.outerMoat, Math.cos(g * RAD) * L.outerMoat] as const) : [];
  const free = (x: number, z: number, hw: number, hd: number, yaw: number): boolean => {
    const s = Math.sin(yaw), k = Math.cos(yaw), y0 = F.at(x, z);
    if (y0 < 2 || (L && Math.hypot(x, z) < L.outerMoat + 24 + hw * 0.4) || gates.some(([gx, gz]) => Math.hypot(gx - x, gz - z) < 82)) return false;
    for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) {
      const ox = (i / 3) * (hw + 1.5), oz = (j / 2) * (hd + 1.5), px = x + ox * k + oz * s, pz = z - ox * s + oz * k;
      if (Math.abs(F.at(px, pz) - y0) > 3.2 || F.slope(px, pz, 2.5) > 0.24 || plan.marks.some((m) => Math.hypot(m.x - px, m.z - pz) < m.r + 4) || hits(c, px, pz, 2.6) || wayNear(c, px, pz, 3.4)) return false;
      if (c.E(Math.atan2(pz, px)) - Math.hypot(px, pz) < 16) return false;
      if (F.rift) { const u = Math.round((pz - F.x0) / F.cell) * F.n + Math.round((px - F.x0) / F.cell); if (F.rift.sd[u] < 5) return false; }
      if (c.clear.some((q) => (q.x - px) ** 2 + (q.z - pz) ** 2 < (q.r * 0.8) ** 2)) return false;
    }
    return true;
  };
  const max = def.kaiser ? 64 : Math.min(34, Math.round((r * r) / 9000)), tries = max * 26;
  const size = def.kaiser ? 1.35 : 1;
  let made = 0, flur = 0;
  for (let t = 0; t < tries && made < max; t++) {
    if ((t & 7) === 0) yield;
    const a = rnd() * TAU, e = c.E(a), k0 = L ? (L.outerMoat + 34) / e : 0.18, d = e * (k0 + (0.93 - k0) * Math.sqrt(rnd())), yaw = Math.PI / 2 - a + (rnd() - 0.5) * 0.5 + (rnd() < 0.5 ? Math.PI / 2 : 0);
    let hw = (9 + rnd() * 5) * size, hd = (14 + rnd() * 10) * size;
    let x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (!free(x, z, hw, hd, yaw)) continue;
    flur++;
    const dir = rnd() < 0.5 ? 1 : -1, n = 2 + Math.floor(rnd() * 3);
    let last: Crop | null = null;
    for (let i = 0; i < n && made < max; i++) {
      let crop = crops[Math.floor(rnd() * crops.length)]; if (crop === last) crop = crops[Math.floor(rnd() * crops.length)];
      last = crop; made++;
      field(c, crop, x, z, hw, hd, yaw);
      yield;
      const nw = (8 + rnd() * 6) * size, nd = hd * (0.8 + rnd() * 0.3), o = dir * (hw + nw + 2.6), nx = x + Math.cos(yaw) * o, nz = z - Math.sin(yaw) * o;
      if (!free(nx, nz, nw, nd, yaw)) break;
      x = nx; z = nz; hw = nw; hd = nd;
    }
    if (flur % 2) {
      // Gehöft am Feldrand: Hof oder Scheune mit Karren und Säcken
      const o = hd + 8.5, S = rnd() < 0.5 ? house(rnd, c.climate, true, c.look) : set600('scheune', rnd, undefined, style, c.look), hx = x + Math.sin(yaw) * o, hz = z + Math.cos(yaw) * o;
      if (S && place(c, S, hx, hz, yaw, 6.4)) {
        F.tread(hx, hz, 8.5, 0.75);
        for (const [ox, oz] of [[6.8, 2], [-6.6, 3.4]] as const) { const px = hx + Math.cos(yaw) * ox + Math.sin(yaw) * oz, pz = hz - Math.sin(yaw) * ox + Math.cos(yaw) * oz; if (!hits(c, px, pz, 1.4) && F.at(px, pz) > 1) c.P.set({ refs: cargo(rnd) }, px, pz, rnd() * TAU); }
        const tr = treeOf(style, rnd), tx = hx + Math.cos(yaw) * 8.4 - Math.sin(yaw) * 4, tz = hz - Math.sin(yaw) * 8.4 - Math.cos(yaw) * 4;
        if (!hits(c, tx, tz, 1.6) && F.at(tx, tz) > 1) plantTree(c, tr.k, tx, tz, tr.s);
      }
    }
  }
}

function place(c: Comp600, S: NonNullable<ReturnType<typeof set600>>, x: number, z: number, yaw: number, r: number): boolean {
  if (c.P.clash(S, x, z, yaw) > 0.2 || hits(c, x, z, r) || c.I.form.at(x, z) < 1.05 || c.I.form.slope(x, z, 4) > 0.34) return false;
  c.P.set(S, x, z, yaw, 3);
  return true;
}

const HOUSE = /^k:(haus_|speicher|kontor|kapelle|zollturm)/;

/** Kaiser-Inseln: Stadtboden zwischen den Häusern, Hausgärten, Oberstadt innen an der Mauer und der terrassierte Burgberg */
export function* kaiserTownSteps(c: Comp600): Generator<void> {
  const { def, I, rnd, P, style, ash } = c, F = I.form;
  if (!def.kaiser || !def.factionId) return;
  const L = kaiserLayout({ r: def.r, power: def.factionId as PowerId }), clay = ash ? 0xffffff : style === 'weinland' ? 0xeadfc8 : 0xe2d3b4;
  const near = (x: number, z: number, gates: readonly number[], R: number, d: number) => gates.some((g) => Math.hypot(Math.sin(g * RAD) * R - x, Math.cos(g * RAD) * R - z) < d);
  // ---- Oberstadt: eine Häuserzeile innen an der Mauer, Front zum Burgberg, die Aufstellung hinter den Toren bleibt frei
  const R = L.innerWall - 14.5;
  for (let a = 0; a < TAU - 0.05; ) {
    const st = (12.4 + rnd() * 3) / R, x = Math.sin(a) * R, z = Math.cos(a) * R; a += st;
    if (near(x, z, L.innerGates, L.innerWall, 34) || wayNear(c, x, z, 6)) continue;
    const S = rnd() < 0.14 ? set600('kapelle', rnd, undefined, style, c.look) : house(rnd, c.climate, rnd() < 0.55, c.look);
    if (S) place(c, S, x, z, Math.atan2(-x, -z), 5.8);
    yield;
  }
  // ---- Stadtboden und Gärten
  const homes = P.placed.filter((q) => HOUSE.test(q.set.refs[0]?.k ?? '') && Math.hypot(q.x, q.z) < L.outerWall);
  let i = 0;
  for (const h of homes) {
    if ((++i & 7) === 0) yield;
    F.plot(h.x, h.z, 7.6 + rnd() * 1.6, 8.2 + rnd() * 2.2, h.yaw + (rnd() - 0.5) * 0.2, clay, 0.9);
    const s = Math.sin(h.yaw), k = Math.cos(h.yaw), at = (ox: number, oz: number): [number, number] => [h.x + ox * k + oz * s, h.z - ox * s + oz * k], v = rnd(), sd = rnd() < 0.5 ? 1 : -1;
    if (v < 0.42) { const [x, z] = at(sd * 5.6, -6.4), t = treeOf(style, rnd); if (!hits(c, x, z, 1.3) && F.at(x, z) > 1) plantTree(c, t.k, x, z, t.s * 0.78); }
    else if (v < 0.7) for (let q = 0; q < 3; q++) { const [x, z] = at(sd * (4.6 + q * 0.4), -3 + q * 2.1); if (!hits(c, x, z, 0.6)) plantBush(c, x, z, 0.8); }
    else if (v < 0.84) { const [x, z] = at(sd * 5.8, 2.6); if (!hits(c, x, z, 1.4) && F.at(x, z) > 1) P.set({ refs: cargo(rnd) }, x, z, h.yaw + rnd()); }
  }
  yield;
  // ---- Burgberg: zwei Ringe aus Trockenmauern auf den Höhenlinien (Lücken zum Hinaufsteigen), dahinter Baumreihen und Büsche
  const top = F.at(0, 0), foot = L.innerWall * 0.82, wall = 'k:trockenmauer', w = boundsOf(wall).w;
  for (const [lv, tree] of [[0.2, 9.5], [0.42, 8.2], [0.66, 10.5]] as const) {
    const y = 2.5 + (top - 2.5) * lv, rOf = (a: number): number => { let d = 40; while (d < foot + 8 && F.at(Math.sin(a) * d, Math.cos(a) * d) > y) d += 0.7; return d; };
    let run = 0, sinceTree = 0;
    for (let a = 0; a < TAU - 0.02; ) {
      const d = rOf(a), st = (w * 0.94) / d, d2 = rOf(a + st), x0 = Math.sin(a) * d, z0 = Math.cos(a) * d, x1 = Math.sin(a + st) * d2, z1 = Math.cos(a + st) * d2, x = (x0 + x1) / 2, z = (z0 + z1) / 2; a += st;
      if (d < 46 || d > foot + 7) continue;
      const gap = (++run % 9) >= 7 || F.at(x, z, F.dirt) > 0.25 || F.at(x * 1.04, z * 1.04, F.dirt) > 0.25;
      if (!gap && !hits(c, x, z, 1.1)) { P.one(wall, x, z, Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2, 1, { sx: Math.hypot(x1 - x0, z1 - z0) / (w * 0.94), sy: 1.12, foot: 0.7 }); claim(c, x, z, 1); }
      sinceTree += w;
      if (sinceTree > tree) {
        sinceTree = 0;
        const u = 1 - 3.4 / d, px = x * u, pz = z * u, t = treeOf(style, rnd);
        if (F.at(px, pz, F.dirt) < 0.25 && !hits(c, px, pz, 1.2)) plantTree(c, t.k, px, pz, t.s * 0.72);
      }
      if (rnd() < 0.5) { const u = 1 - (1.7 + rnd()) / d; if (F.at(x * u, z * u, F.dirt) < 0.25 && !hits(c, x * u, z * u, 0.5)) plantBush(c, x * u, z * u, 0.75); }
      if ((run & 7) === 0) yield;
    }
  }
}
