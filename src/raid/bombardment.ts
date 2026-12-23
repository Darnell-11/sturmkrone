// Küsten-Bombardement [F1 an Land] und Festungsmörser (6.0, Phase 5.2): reine Zustandsmaschinen ohne three.js. Beide kündigen jeden Einschlag an:
// das Bombardement mit einem leuchtenden Zielkreis und dem Signalhorn der ankernden Flotte, der Mörser mit einem glühenden Kreis im Wasser.

export const BOMBARD = {
  cooldown: 45,
  /** Horn → erste Salve → erster Einschlag (s) */
  hornAt: 0, fireAt: 0.9, impactAt: 2.5,
  /** Kugeln: Grundzahl, je Begleitschiff mehr, höchstens */
  shells: 7, perEscort: 2, maxShells: 13,
  /** Abstand zweier Einschläge (s) */
  gap: 0.17,
  /** Zielkreis, Wirkradius je Kugel, Reichweite voraus (m) */
  r: 8.5, blast: 4.2, near: 9, far: 44, ahead: 22,
  /** Schaden je Kugel in Sekunden Kapitänsschaden (alle Kugeln zusammen ≈ 6 s auf ein Ziel in der Mitte), Haltungsschaden */
  dpsSeconds: 1.15, poise: 26, knock: 7,
  /** Das Schiff muss schwimmen und so nah liegen (m) */
  reach: 900,
} as const;

export interface BombardShell { x: number; z: number; at: number; done: boolean }
export interface BombardState {
  /** Rest der Abklingzeit (s) */
  cd: number;
  /** Zeit seit dem Horn; −1 = nichts unterwegs */
  t: number;
  x: number; z: number;
  shells: BombardShell[];
  fired: boolean;
  /** Wer gerufen hat (entityId) */
  by: string;
}
export type BombardEvent = 'horn' | 'salve' | 'einschlag' | 'ende';

export const newBombard = (): BombardState => ({ cd: 0, t: -1, x: 0, z: 0, shells: [], fired: false, by: '' });

export type BombardBlock = '' | 'laedt' | 'schiff' | 'fern';
export const BOMBARD_TEXT: Record<Exclude<BombardBlock, ''>, string> = { laedt: 'Die Geschütze der Flotte werden noch geladen.', schiff: 'Dein Schiff kann nicht feuern.', fern: 'Dein Schiff liegt zu weit weg für ein Bombardement.' };
export function bombardBlock(s: BombardState, o: { shipAfloat: boolean; shipDist: number }): BombardBlock {
  if (s.cd > 0 || s.t >= 0) return 'laedt';
  if (!o.shipAfloat) return 'schiff';
  return o.shipDist > BOMBARD.reach ? 'fern' : '';
}

/**
 * Zielpunkt in Blickrichtung: standardmäßig 22 m voraus; stehen Gegner im Blickfeld (±28°), rastet der Kreis auf die dichteste Gruppe ein.
 * Nie näher als `near` an der Figur – das eigene Feuer trifft niemanden aus der Truppe.
 */
export function bombardAim(x: number, z: number, yaw: number, foes: readonly { x: number; z: number; w?: number }[], out: { x: number; z: number }): void {
  const sx = Math.sin(yaw), cz = Math.cos(yaw);
  let best = 0;
  out.x = x + sx * BOMBARD.ahead; out.z = z + cz * BOMBARD.ahead;
  for (const f of foes) {
    const dx = f.x - x, dz = f.z - z, d = Math.hypot(dx, dz);
    if (d < BOMBARD.near || d > BOMBARD.far || (dx * sx + dz * cz) / d < 0.88) continue;
    let v = 0;
    for (const g of foes) if (Math.hypot(g.x - f.x, g.z - f.z) < BOMBARD.r) v += g.w ?? 1;
    v *= 1 - (d - BOMBARD.near) / (BOMBARD.far * 2.4);
    if (v > best) { best = v; out.x = f.x; out.z = f.z; }
  }
}

export function startBombard(s: BombardState, by: string, x: number, z: number, escorts: number, rnd: () => number): void {
  const n = Math.min(BOMBARD.maxShells, BOMBARD.shells + BOMBARD.perEscort * Math.max(0, escorts));
  s.cd = BOMBARD.cooldown; s.t = 0; s.x = x; s.z = z; s.by = by; s.fired = false; s.shells = [];
  for (let i = 0; i < n; i++) {
    // erste Kugel in die Mitte, die übrigen in einer Sonnenblumen-Spirale (deckt den Kreis gleichmäßig)
    const a = i * 2.39996 + rnd() * 0.5, d = i === 0 ? 0 : Math.sqrt(i / n) * (BOMBARD.r - 1.4);
    s.shells.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, at: BOMBARD.impactAt + i * BOMBARD.gap + rnd() * 0.05, done: false });
  }
}

export function stepBombard(s: BombardState, dt: number, emit: (e: BombardEvent, x: number, z: number, i: number) => void): void {
  if (s.cd > 0) s.cd = Math.max(0, s.cd - dt);
  if (s.t < 0) return;
  if (s.t === 0) emit('horn', s.x, s.z, 0);
  s.t += dt;
  if (!s.fired && s.t >= BOMBARD.fireAt) { s.fired = true; emit('salve', s.x, s.z, s.shells.length); }
  let left = 0;
  for (let i = 0; i < s.shells.length; i++) {
    const q = s.shells[i];
    if (q.done) continue;
    if (s.t >= q.at) { q.done = true; emit('einschlag', q.x, q.z, i); } else left++;
  }
  if (!left) { s.t = -1; s.shells.length = 0; emit('ende', s.x, s.z, 0); }
}

/** Fortschritt des Zielkreises 0 … 1 bis zum ersten Einschlag (für die Darstellung) */
export const bombardK = (s: BombardState): number => (s.t < 0 ? 0 : Math.min(1, s.t / BOMBARD.impactAt));

// ---------- Mörser ----------

export const MORTAR = {
  /** Flugzeit: so lange glüht der Kreis im Wasser */
  flight: 4.4,
  /** Vorhalt (1 = genau dorthin, wo das Schiff bei gleicher Fahrt wäre) und Streuung (m) */
  lead: 0.82, scatter: 9,
  /** Zwei Würfe auf dasselbe Schiff liegen mindestens so weit auseinander (s); höchstens so viele Kreise zugleich je Schiff */
  gap: 1.7, perShip: 2,
} as const;

export interface MortarGun { id: string; x: number; z: number; min: number; range: number; dmg: number; reload: number; radius: number; cd: number; alive: boolean }
export interface MortarShot { gun: number; target: string; x: number; z: number; fromX: number; fromZ: number; t: number; T: number; r: number; dmg: number }
export interface MortarTarget { id: string; x: number; z: number; vx: number; vz: number; r: number }
export interface MortarState { guns: MortarGun[]; shots: MortarShot[]; sinceShot: Record<string, number> }

export function newMortars(guns: readonly Omit<MortarGun, 'cd' | 'alive'>[]): MortarState {
  return { guns: guns.map((g, i) => ({ id: g.id, x: g.x, z: g.z, min: g.min, range: g.range, dmg: g.dmg, reload: g.reload, radius: g.radius, cd: 2.5 + i * (g.reload / Math.max(1, guns.length)), alive: true })), shots: [], sinceShot: {} };
}

/** Ein Schritt aller Mörser: neue Würfe (`wurf`) und Einschläge (`einschlag`); getroffen ist, wessen Rumpf (Radius r) in den Kreis ragt */
export function stepMortars(s: MortarState, targets: readonly MortarTarget[], dt: number, rnd: () => number, emit: (e: 'wurf' | 'einschlag', shot: MortarShot) => void): void {
  for (const id of Object.keys(s.sinceShot)) s.sinceShot[id] += dt;
  for (let i = s.shots.length - 1; i >= 0; i--) {
    const q = s.shots[i];
    q.t += dt;
    if (q.t >= q.T) { s.shots.splice(i, 1); emit('einschlag', q); }
  }
  for (let i = 0; i < s.guns.length; i++) {
    const g = s.guns[i];
    if (!g.alive) continue;
    g.cd -= dt;
    if (g.cd > 0) continue;
    let best: MortarTarget | null = null, bd = Infinity;
    for (const t of targets) {
      const d = Math.hypot(t.x - g.x, t.z - g.z);
      if (d < g.min || d > g.range || d >= bd) continue;
      if ((s.sinceShot[t.id] ?? 99) < MORTAR.gap || s.shots.filter((q) => q.target === t.id).length >= MORTAR.perShip) continue;
      bd = d; best = t;
    }
    if (!best) { g.cd = 0.4; continue; }
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * MORTAR.scatter;
    const q: MortarShot = {
      gun: i, target: best.id, fromX: g.x, fromZ: g.z, t: 0, T: MORTAR.flight, r: g.radius, dmg: g.dmg,
      x: best.x + best.vx * MORTAR.flight * MORTAR.lead + Math.cos(a) * d, z: best.z + best.vz * MORTAR.flight * MORTAR.lead + Math.sin(a) * d,
    };
    s.shots.push(q);
    s.sinceShot[best.id] = 0;
    g.cd = g.reload * (0.9 + rnd() * 0.2);
    emit('wurf', q);
  }
}

/** Trifft der Einschlag den Rumpf? Rumpf als Strecke (Länge L, Kurs h) mit halber Breite */
export function mortarHits(q: Pick<MortarShot, 'x' | 'z' | 'r'>, ship: { x: number; z: number; heading: number; L: number; W: number }): boolean {
  const s = Math.sin(ship.heading), c = Math.cos(ship.heading), dx = q.x - ship.x, dz = q.z - ship.z;
  const along = Math.max(-ship.L / 2, Math.min(ship.L / 2, dx * s + dz * c));
  return Math.hypot(q.x - (ship.x + s * along), q.z - (ship.z + c * along)) <= q.r + ship.W / 2;
}
