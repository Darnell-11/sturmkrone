// Anmarschweg des Kaisersturms (6.0): Kampfspuren und Stellungen von der Kaiserbucht durch beide Festungsringe bis vor den Thronhof – Straßensperren mit
// freier Gasse, Banner der Macht, Feuerkörbe, Trichter mit Schutt und Rauch, Wachposten mit Turm und Zelt, Geschützstände, umgestürzte Karren. Alles aus
// dem Insel-Baukasten (`world/islands600`) als Lage-Daten im gemeinsamen Instanz-Feld: keine neuen Materialien, keine neuen Shader, keine Lichter außer
// den gewöhnlichen Feuer-Anmeldungen. Zufall nur aus der Inselkennung; Fahrbahn und Plätze der Verbände bleiben frei (Test `raidPosts600`).
import { isKaiserId, KAISER_SPEC_BY_ID, kaiserLayout, kaiserRingPosts, type KaiserLayout } from '../data/kaiserIslands';
import { polarPt } from '../data/megaIslands';
import type { Comp600 } from '../world/islands600/compose600';
import { barrels, campfire, cargo, kitSet } from '../world/islands600/sets600';
import { claim } from '../world/islands600/wild600';
import { BAR_GAP, brazier, lamp, mast, off, open, put, stack, thing, verge600 } from './raidIsland600';
import { siteOfKaiser } from './raidSites';

const RAD = Math.PI / 180, TAU = Math.PI * 2;
/** Stelle am Weg: Fahrbahnmitte, Blick zum Angreifer, halbe Fahrbahn */
export interface ApproachSpot { x: number; z: number; yaw: number; hw: number }

/** Stellen auf der Ringstraße: `s` = Drehsinn vom äußeren Tor aus, `k` = Grad vom Tor */
export function ringSpot(L: KaiserLayout, s: number, k: number, hw = 2.2): ApproachSpot {
  const b = (L.bay + s * k) * RAD, [x, z] = polarPt(L.bay + s * k, L.road);
  return { x, z, yaw: Math.atan2(-s * Math.cos(b), s * Math.sin(b)), hw };
}
/** Stelle auf einem Weg vom Tor `g` nach außen (Blick nach außen) bzw. innen */
export const gateSpot = (g: number, d: number, hw = 2.5): ApproachSpot => { const [x, z] = polarPt(g, d); return { x, z, yaw: g * RAD, hw }; };

/** Trichter: flache Mulde mit aufgeworfenem Rand, verbrannter Boden, Schutt, zuweilen noch Glut und Rauch. Nie auf Fahrbahn oder Bauplätzen */
function crater(c: Comp600, x: number, z: number, r: number, hot: boolean): boolean {
  const F = c.I.form, { rnd, P } = c;
  if (!open(c, x, z, r + 0.6, 0.34)) return false;
  const R = r * 1.55, i0 = Math.ceil((x - R - F.x0) / F.cell), i1 = Math.floor((x + R - F.x0) / F.cell), j0 = Math.ceil((z - R - F.x0) / F.cell), j1 = Math.floor((z + R - F.x0) / F.cell), deep = 0.2 * r;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * F.n + i, d = Math.hypot(F.x0 + i * F.cell - x, F.x0 + j * F.cell - z) / r;
    if (d >= 1.55 || F.lock[k] > 0.35) continue;
    F.h[k] += d < 1 ? -deep * (1 - d * d) + 0.1 * r * d * d : 0.1 * r * (1 - (d - 1) / 0.55);
  }
  F.tread(x, z, r * 1.5, 1);
  for (let i = 0, n = 5 + Math.floor(rnd() * 4); i < n; i++) {
    const a = rnd() * TAU, d = r * (0.72 + rnd() * 0.75);
    P.one(i % 3 ? 'k:brocken_a' : 'k:brocken_b', x + Math.sin(a) * d, z + Math.cos(a) * d, rnd() * TAU, 0.13 + rnd() * 0.17, { free: true, pitch: (rnd() - 0.5) * 0.9, roll: (rnd() - 0.5) * 0.9 });
  }
  if (rnd() < 0.6) P.one('h:treibholz', x + (rnd() - 0.5) * r, z + (rnd() - 0.5) * r, rnd() * TAU, 0.62, { free: true });
  if (hot) { P.glow('fire', x, 0.1, z, 1.15, 7); P.smokes.push({ x, y: c.hAt(x, z) + 0.7, z }); }
  claim(c, x, z, r * 0.9);
  return true;
}

/** Straßensperre quer zum Weg: Palisaden beiderseits der Gasse, davor angespitzte Reste, dahinter Munition und Feuer */
function barricade(c: Comp600, q: ApproachSpot, flag: boolean): void {
  const { P, rnd } = c, g = Math.max(BAR_GAP / 2, q.hw + 0.35);
  for (const sd of [-1, 1]) {
    const at = (ox: number, oz: number) => off(q.x, q.z, q.yaw, sd * ox, oz), [x1, z1] = at(g + 1.95, 0), [x2, z2] = at(g + 5.2, 0.8), [x3, z3] = at(g + 8, 2.1);
    if (open(c, x1, z1, 0.9, 0.7)) P.one('k:palisade', x1, z1, q.yaw + sd * 0.08, 1, { sx: 0.6, sy: 0.5, sz: 1.15 });
    if (open(c, x2, z2, 1.6, 0.7)) P.one('k:palisade', x2, z2, q.yaw + sd * 0.3, 1, { sx: 0.56, sy: 0.58, sz: 1.15 });
    if (open(c, x3, z3, 1.5, 0.7)) P.one('k:trockenmauer', x3, z3, q.yaw + sd * 0.5, 1, { sy: 0.8 });
    stack(c, sd > 0 ? cargo(rnd) : barrels(rnd), ...at(g + 2.7, -2.4), q.yaw, 1.1);
    thing(c, 'h:getreidesaecke', ...at(g + 1.6, 1.9), q.yaw, 1.15, 0.7);
  }
  // Alleebäume und Laternen stehen teils im Weg: der Feuerkorb nimmt den ersten freien Platz hinter der Sperre
  for (const [ox, oz] of [[1.3, -5], [-1.3, -5], [1.1, -7.4], [-1.1, -7.4], [3.4, -6.4], [-3.4, -6.4]]) if (brazier(c, ...off(q.x, q.z, q.yaw, ox + Math.sign(ox) * g, oz), 1.15)) break;
  if (flag) mast(c, ...off(q.x, q.z, q.yaw, -(g + 4.6), -3.4), q.yaw, 0.52, 0.95);
}

/** Geschützstand am Wegrand: zwei Kanonen hinter Trockenmauern, Blick auf den Weg */
function battery(c: Comp600, q: ApproachSpot, sd: number): void {
  const { rnd } = c, o = q.hw + 6, yaw = q.yaw - sd * 0.42, [x, z] = off(q.x, q.z, q.yaw, sd * o, 0);
  if (!open(c, x, z, 2.6, 0.42)) return;
  for (const i of [-1, 1]) {
    thing(c, 'h:kanone', ...off(x, z, yaw, i * 1.9, 0), yaw + Math.PI / 2, 1.1, 1.1);
    thing(c, 'k:trockenmauer', ...off(x, z, yaw, i * 2.3, 2.3), yaw + i * 0.12, 1, 0.9, { sy: 0.62 });
  }
  stack(c, barrels(rnd), ...off(x, z, yaw, 0.4, -2.8), yaw, 1.1); thing(c, 'h:getreidesaecke', ...off(x, z, yaw, 3.4, -1.6), yaw, 1.1, 0.7);
  brazier(c, ...off(x, z, yaw, -3.6, -2), 1);
}

/** Wachposten: Holzturm, Zelt, Lagerfeuer, Banner */
function outpost(c: Comp600, q: ApproachSpot, sd: number, flag: boolean): void {
  const { rnd, P } = c;
  for (const push of [6.6, 9, 11.5]) {
    const [x, z] = off(q.x, q.z, q.yaw, sd * (q.hw + push), 0);
    if (!put(c, kitSet('wachturm_holz', 0.92), x, z, q.yaw, 3.1, 3, 0.8)) continue;
    const L = (ox: number, oz: number) => off(x, z, q.yaw, sd * ox, oz);
    put(c, kitSet('zelt', 1), ...L(6.4, -2.2), q.yaw - sd * 1.1, 3, 2, 0.6);
    const [fx, fz] = L(1.2, -6.4); if (open(c, fx, fz, 1.7)) { P.set(campfire(rnd), fx, fz, q.yaw); claim(c, fx, fz, 1.6); }
    stack(c, cargo(rnd), ...L(4, 3.4), q.yaw, 1.4); thing(c, 'h:kanone', ...L(-0.6, 4.8), q.yaw + Math.PI / 2, 1.05, 1.2);
    if (flag) mast(c, ...L(4.2, -6), q.yaw, 0.6, 1.1);
    return;
  }
}

/** Trümmerfeld: Trichter beiderseits, umgestürzter Karren, zerschossenes Geschütz, verkohlte Bäume */
function field(c: Comp600, q: ApproachSpot, hot: boolean): void {
  const { rnd, P } = c;
  let fire = hot;
  for (const sd of rnd() < 0.5 ? [-1, 1] : [1, -1]) {
    const r = 2.9 + rnd() * 1.7;
    for (let t = 0; t < 4; t++) if (crater(c, ...off(q.x, q.z, q.yaw, sd * (q.hw + r + 0.9 + t * 2.4), (rnd() - 0.5) * 9), r, fire)) { fire = false; break; }
    const [x, z] = off(q.x, q.z, q.yaw, sd * (q.hw + 3.6 + rnd() * 5), -6.5 + rnd() * 2), pick = rnd();
    if (open(c, x, z, 1.7, 0.5)) {
      if (pick < 0.36) P.one('h:karren', x, z, q.yaw + rnd() * TAU, 1, { pitch: 1.05, roll: 0.06, dy: 0.6 });
      else if (pick < 0.72) P.one('h:kanone', x, z, rnd() * TAU, 1.1, { pitch: 1.2, roll: 0.1, dy: 0.5 });
      else P.one('k:totbaum', x, z, rnd() * TAU, 0.62 + rnd() * 0.25);
      claim(c, x, z, 1.7);
    }
  }
}

/** Banner- oder Feuerpaar am Wegrand */
function pair(c: Comp600, q: ApproachSpot, flag: boolean): void {
  for (const sd of [-1, 1]) { const at = off(q.x, q.z, q.yaw, sd * (q.hw + 1.9), 0); if (flag) mast(c, ...at, q.yaw, 0.56, 1); else brazier(c, ...at, 1.15); }
}

/** Der ganze Weg. Aufruf im Inselbau nach der Siedlung und vor Klippen und Bewuchs */
export function* kaiserApproachSteps(c: Comp600): Generator<void> {
  if (!isKaiserId(c.def.id)) return;
  const spec = KAISER_SPEC_BY_ID[c.def.id], L = kaiserLayout(spec), B = L.outerGates[0], { rnd } = c;
  for (const ring of [0, 1] as const) { const p = kaiserRingPosts(spec, ring); for (const s of p.squads) claim(c, s.x, s.z, 5); for (const o of p.officers) { claim(c, o.x, o.z, 2.4); claim(c, o.x + 5, o.z + 5, 1.6); } }
  // Mörser, Tor, Kampfplatz, Beutekiste und Flagge der Ankerdaten bleiben frei
  const site = siteOfKaiser(c.def.id);
  if (site) for (const p of [...site.mortars, site.chest, site.flag, site.arena, ...(site.gate ? [site.gate] : [])]) claim(c, p.x, p.z, 5);
  // 1. Bucht → Grabenbrücke: das Vorfeld, das jede Welle überqueren muss
  const far = spec.r * 0.78, near = L.outerMoat + 34;
  for (let d = far, i = 0; d > near; d -= 13, i++) {
    const q = gateSpot(B, d);
    if (i % 3 === 0) barricade(c, q, true); else if (i % 3 === 1) field(c, q, true); else { battery(c, q, 1); battery(c, q, -1); }
    c.clear.push({ x: q.x, z: q.z, r: 16 });
    yield;
  }
  for (const sd of [-1, 1]) { outpost(c, gateSpot(B + (sd * 1500) / near, near + 6), sd, true); yield; }
  pair(c, gateSpot(B, L.outerMoat + 14), false);
  // 2. Hinter dem äußeren Tor: Lager der Torwache beiderseits des Platzes
  for (const sd of [-1, 1]) { outpost(c, ringSpot(L, sd, 13), sd, false); pair(c, ringSpot(L, sd, 7.5), false); yield; }
  // 3. Ringweg nach beiden Seiten: bis zu den inneren Toren dicht, dahinter lockerer. Vier Arten im Wechsel, nie zweimal dieselbe nebeneinander
  const step = (24 / L.road) / RAD;
  for (const s of [-1, 1]) for (let k = 18, i = s > 0 ? 0 : 2; k < 172; k += k < 84 ? step : step * 1.9, i++) {
    if (Math.abs(k - 90) < (15 / L.road) / RAD) { pair(c, ringSpot(L, s, k), true); yield; continue; }
    const q = ringSpot(L, s, k + (rnd() - 0.5) * step * 0.3), side = i & 1 ? 1 : -1;
    switch (i % 4) {
      case 0: field(c, q, i % 8 === 0); break;
      case 1: barricade(c, q, k < 84); break;
      case 2: outpost(c, q, side, k < 84); break;
      default: battery(c, q, side); field(c, ringSpot(L, s, k + step * 0.45), false);
    }
    c.clear.push({ x: q.x, z: q.z, r: 11 });
    yield;
  }
  // 4. Zufahrt der inneren Tore: das Angriffsfeld vom Ringweg bis zur Grabenbrücke (Trichter, zwei Sperren, Geschützstand, Wachposten), Feuer und Banner an
  // der Brücke; dahinter Fackelweg zum Thronhof
  for (const g of L.innerGates) {
    for (let d = L.road - 19, i = 0; d > L.innerMoat + 40; d -= 12.5, i++) {
      const q = gateSpot(g, d, 2.3);
      if (i % 4 === 0) field(c, q, true); else if (i % 4 === 1) barricade(c, q, true);
      else if (i % 4 === 2) { battery(c, q, 1); outpost(c, q, -1, true); } else { barricade(c, q, false); field(c, gateSpot(g, d - 6, 2.3), false); }
      c.clear.push({ x: q.x, z: q.z, r: 13 });
      yield;
    }
    const y = L.innerMoat + 13;
    pair(c, gateSpot(g, y, 2.3), false); pair(c, gateSpot(g, L.road - 9, 2.3), true);
    for (const d of [L.innerWall - 16, L.innerWall - 27]) { const q = gateSpot(g, d, 2.4); for (const sd of [-1, 1]) lamp(c, ...off(q.x, q.z, q.yaw, sd * 4.3, 0), q.yaw - (sd * Math.PI) / 2); }
    yield;
  }
  // 5. Boden entlang des Kampfwegs: Gras bis ans Pflaster, Buschgruppen, Geröll (die Kamera steht hier flach)
  const q0 = gateSpot(B, far), q1 = gateSpot(B, near - 12);
  yield* verge600(c, [[q0.x, q0.z], [q1.x, q1.z]], q0.hw, 20, 9);
  for (const g of L.innerGates) { const a = gateSpot(g, L.road - 8, 2.3), b = gateSpot(g, L.innerMoat + 20, 2.3); yield* verge600(c, [[a.x, a.z], [b.x, b.z]], a.hw, 15, 9); }
  for (const s of [-1, 1]) { const pts: [number, number][] = []; for (let k = 8; k <= 96; k += 5.5) { const q = ringSpot(L, s, k); pts.push([q.x, q.z]); } yield* verge600(c, pts, ringSpot(L, s, 20).hw, 13, 9); }
}
