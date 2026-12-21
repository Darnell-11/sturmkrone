/**
 * 4.9.8c-3: Schadensmodell eines Schiffs – Lecks auf festen Sockeln (Stufe 0 – 3, Flickbretter als Narben), Bilge 0 – 100 % im festen 60-Hz-Takt,
 * Flicken, Pumpen, Schöpfen, Planken. Rein (kein three.js, kein Zufall, nichts Neues je Schritt), JSON-tauglich über `toNet`/`applyNet`.
 * Spiel, Mitspieler, KI-Crew (`ShipDamageControlAPI`) und Tests rechnen mit derselben Klasse; die Zahlen stehen in `data/hullDamage.ts`.
 */
import { HULL_DAMAGE as H } from '../data/hullDamage';
import type { HoleSocket } from '../data/shipSockets';

export const BREACH_SLOTS = 24;
/** 4^24 = 2^48: höchster Wert von `breachLevels` (+1) – passt verlustfrei in eine JS-Zahl */
export const BREACH_LEVELS_MAX = 281474976710656;

export type BreachHit = 'none' | 'open' | 'widen' | 'max' | 'blown';
export type RepairState = 'working' | 'done' | 'noPlanks' | 'closed';

/** Umwelt eines Bilge-Schritts (wiederverwendet: nie je Schritt neu anlegen) */
export interface BilgeEnv {
  /** Seegang 0 … 1 (Orkan) */
  sea: number;
  /** Eintauchen je Sockel 0 … 1 (null = keins) */
  dip: ArrayLike<number> | null;
  /** Hafenschutz: kein Zufluss */
  frozen: boolean;
  /** Pumpende (Zahl der Hände am Schwengel, 0 … n) */
  pump: number;
  /** Obergrenze der Bilge (Feindschiffe 90) */
  cap: number;
}

/** Hand eines Akteurs (Spieler, KI-Crew): getragene Planken */
export interface PlankHand { planks: number }

export interface HullDamageNet {
  breachMask: number;
  breachLevels: number;
  patchedMask: number;
  bilgeLevel: number;
  planksRemaining: number;
}

const q01 = (v: number) => Math.round(v * 10) / 10;

export class HullDamage {
  /** Zahl der Sockel (6 … 24) */
  n: number;
  /** Stufe je Sockel (0 = dicht oder geflickt) */
  readonly levels = new Uint8Array(BREACH_SLOTS);
  /** Aufgestaute Wucht je Sockel (Stufe = ⌊Wucht⌋, höchstens 3) */
  readonly stress = new Float32Array(BREACH_SLOTS);
  /** Fortschritt des Flickens je Sockel (s) */
  readonly work = new Float32Array(BREACH_SLOTS);
  /** geflickte Sockel (Narben: Flickbretter bleiben bis zur Werft) */
  patched = 0;
  /** Wasserstand 0 … 100 % */
  bilge = 0;
  /** Planken in der Kiste */
  planks: number;
  /** Rumpf-Widerstand gegen das Aufreißen (`hullDamageResistance`) */
  resist = 0;
  /** zählt bei jeder sichtbaren Änderung (Loch, Stufe, Flickbrett): Darstellung baut nur dann neu */
  version = 0;
  /** Zufluss im letzten Schritt (Prozent je Sekunde, ohne Pumpe) */
  lastInflow = 0;
  /** 5.0a-2: Fassungsvermögen der Bilge (Liter) und Zufluss eines frischen Lecks (L/s) – ohne Klasse die Fregatte */
  volumeL = H.volumeL[3];
  leakLps = H.leakLps[3];

  constructor(n: number, planks = H.planksStart) {
    this.n = Math.max(0, Math.min(BREACH_SLOTS, n | 0));
    this.planks = planks;
  }

  /** 5.0a-2: Bilge-Maße der Klasse (Index 0 Schaluppe … 6 Leviathan); der Wasserstand in Prozent bleibt */
  setVolume(tier: number) {
    const i = Math.max(0, Math.min(H.volumeL.length - 1, Math.round(tier) || 0));
    this.volumeL = H.volumeL[i];
    this.leakLps = H.leakLps[i];
  }

  /** Wasser an Bord (Liter) */
  get waterL(): number { return (this.bilge / 100) * this.volumeL; }

  /** Andere Klasse (Werft): Sockelzahl neu, Lecks und Flickbretter weg (die Bilge und die Planken bleiben) */
  setSlots(n: number) {
    this.n = Math.max(0, Math.min(BREACH_SLOTS, n | 0));
    this.levels.fill(0); this.stress.fill(0); this.work.fill(0);
    this.patched = 0;
    this.version++;
  }

  /** Bit i = Sockel i offen */
  get breachMask(): number {
    let m = 0;
    for (let i = 0; i < this.n; i++) if (this.levels[i] > 0) m |= 1 << i;
    return m >>> 0;
  }

  /** Stufen als eine Zahl: Σ Stufe_i · 4^i (48 Bit, arithmetisch – Bit-Operatoren reichen nur 32 Bit) */
  get breachLevels(): number {
    let v = 0;
    for (let i = this.n - 1; i >= 0; i--) v = v * 4 + this.levels[i];
    return v;
  }

  openCount(): number {
    let c = 0;
    for (let i = 0; i < this.n; i++) if (this.levels[i] > 0) c++;
    return c;
  }

  isPatched(i: number): boolean { return i >= 0 && i < this.n && ((this.patched >>> i) & 1) === 1; }

  /**
   * Treffer am Sockel i mit Wucht `power` (Quelle, `HULL_DAMAGE.power`): ein Flickbrett reißt ab (Stufe 2), sonst wächst die Wucht um
   * power · (1 − Widerstand) und die Stufe folgt (höchstens 3).
   */
  hit(i: number, power: number): BreachHit {
    if (i < 0 || i >= this.n || !(power > 0)) return 'none';
    const was = this.levels[i];
    if (this.isPatched(i)) {
      this.patched = (this.patched & ~(1 << i)) >>> 0;
      this.levels[i] = 2;
      this.stress[i] = 2;
      this.work[i] = 0;
      this.version++;
      return 'blown';
    }
    if (was >= 3) { this.stress[i] = 3; return 'max'; }
    this.stress[i] = Math.min(3, this.stress[i] + power * (1 - this.resist));
    const lv = Math.max(was + 1, Math.min(3, Math.floor(this.stress[i] + 1e-6)));
    this.levels[i] = Math.min(3, lv);
    this.stress[i] = Math.max(this.stress[i], this.levels[i]);
    this.work[i] = 0;
    this.version++;
    return was === 0 ? 'open' : 'widen';
  }

  /** Zufluss (Prozent je Sekunde) ohne Pumpe: Liter je Sekunde aller offenen Lecks (linear gestapelt) über dem Fassungsvermögen */
  inflow(env: BilgeEnv): number {
    if (env.frozen) return 0;
    let sum = 0, cnt = 0;
    for (let i = 0; i < this.n; i++) {
      const lv = this.levels[i];
      if (!lv) continue;
      const dip = env.dip ? Math.max(0, Math.min(1, env.dip[i] ?? 0)) : 0;
      sum += H.inflow[lv] * (1 + H.dipK * dip);
      cnt++;
    }
    if (!cnt) return 0;
    const sea = 1 + H.seaK * Math.max(0, Math.min(1, env.sea));
    const draft = 1 + H.draftK * (this.bilge / 100);
    return ((sum * this.leakLps) / this.volumeL) * 100 * sea * draft;
  }

  /** Ein fester Schritt der Bilge (60 Hz) */
  step(dt: number, env: BilgeEnv): void {
    const inn = this.inflow(env);
    this.lastInflow = inn;
    const out = Math.max(0, env.pump) * H.pumpRate;
    const cap = Math.max(0, Math.min(100, env.cap));
    let b = this.bilge + (inn - out) * dt;
    // über der Obergrenze steigt nichts mehr (liegt der Stand schon darüber, bleibt er)
    if (b > cap) b = Math.max(cap, Math.min(this.bilge, b));
    this.bilge = b < 0 ? 0 : b > 100 ? 100 : b;
  }

  /**
   * Flicken am Sockel i: Fortschritt in Sekunden, fertig nach `repairS[Stufe]`. Planken kommen aus der Hand (`hand`) oder, ohne Hand,
   * direkt aus der Kiste; fehlen sie, bleibt das Leck offen (`noPlanks`).
   */
  repairTick(i: number, dt: number, hand: PlankHand | null = null): { state: RepairState; progress: number } {
    if (i < 0 || i >= this.n || !this.levels[i]) return { state: 'closed', progress: 1 };
    const lv = this.levels[i];
    const cost = H.plankCost[lv];
    const have = hand ? hand.planks : this.planks;
    if (have < cost) return { state: 'noPlanks', progress: this.work[i] / H.repairS[lv] };
    this.work[i] += Math.max(0, dt);
    const need = H.repairS[lv];
    if (this.work[i] + 1e-9 < need) return { state: 'working', progress: this.work[i] / need };
    if (hand) hand.planks -= cost; else this.planks -= cost;
    this.levels[i] = 0;
    this.work[i] = 0;
    this.stress[i] = 1;
    this.patched = (this.patched | (1 << i)) >>> 0;
    this.version++;
    return { state: 'done', progress: 1 };
  }

  /** Fortschritt am Sockel abbrechen (losgelassen) */
  cancelRepair(i: number) { if (i >= 0 && i < this.n) this.work[i] = 0; }

  /** Eimer ausgießen: Wasserstand sinkt um `amount` Prozentpunkte; liefert die tatsächlich entfernte Menge */
  bail(amount: number): number {
    const a = Math.max(0, Math.min(this.bilge, amount));
    this.bilge -= a;
    return a;
  }

  /** 5.0a-2: `liters` Liter hinaus (Spieler-Zyklus, Crew-Eimer über die Reling); liefert die tatsächlich entfernten Liter */
  bailLiters(liters: number): number {
    return (this.bail((Math.max(0, liters) / this.volumeL) * 100) / 100) * this.volumeL;
  }

  /** Planken aus der Kiste in eine Hand (höchstens `handMax`); liefert die Zahl */
  takePlanks(hand: PlankHand, max: number = H.handMax): number {
    const want = Math.max(0, Math.min(max, H.handMax) - hand.planks);
    const n = Math.min(want, this.planks);
    this.planks -= n;
    hand.planks += n;
    return n;
  }

  /** Planken auffüllen (Treibgut, Werft) */
  addPlanks(n: number): number {
    const before = this.planks;
    this.planks = Math.min(H.planksMax, this.planks + Math.max(0, n));
    return this.planks - before;
  }

  /** Werft außerhalb von Ankerglück: offene Lecks bekommen Flickbretter (die Narben bleiben), die Bilge wird leer gepumpt; die Kiste bleibt */
  yardPatch(): void {
    for (let i = 0; i < this.n; i++) {
      if (!this.levels[i]) continue;
      this.levels[i] = 0; this.work[i] = 0; this.stress[i] = 1;
      this.patched = (this.patched | (1 << i)) >>> 0;
    }
    this.bilge = 0; this.lastInflow = 0;
    this.version++;
  }

  /** Zahl der Flickbretter (Narben) */
  scarCount(): number {
    let c = 0;
    for (let i = 0; i < this.n; i++) if (this.isPatched(i)) c++;
    return c;
  }

  /** Werft: alle Lecks und Flickbretter weg, Bilge leer, Kiste voll */
  reset(): void {
    this.levels.fill(0); this.stress.fill(0); this.work.fill(0);
    this.patched = 0; this.bilge = 0; this.planks = H.planksStart; this.lastInflow = 0;
    this.version++;
  }

  /** Paket für Mitspieler (Bilge auf 0,1 % gerundet; Empfänger übernimmt die Werte bitgleich) */
  toNet(out: HullDamageNet): HullDamageNet {
    out.breachMask = this.breachMask;
    out.breachLevels = this.breachLevels;
    out.patchedMask = (this.patched & (this.n >= 32 ? 0xffffffff : (1 << this.n) - 1)) >>> 0;
    out.bilgeLevel = q01(this.bilge);
    out.planksRemaining = Math.max(0, Math.min(99, Math.round(this.planks)));
    return out;
  }

  /** Paket übernehmen (Kopie eines fremden Schiffs) */
  applyNet(d: HullDamageNet): void {
    let v = Math.max(0, Math.min(BREACH_LEVELS_MAX - 1, Math.trunc(d.breachLevels)));
    let changed = false;
    for (let i = 0; i < BREACH_SLOTS; i++) {
      const lv = i < this.n ? v % 4 : 0;
      v = Math.floor(v / 4);
      if (this.levels[i] !== lv) { this.levels[i] = lv; changed = true; }
    }
    const pm = (d.patchedMask >>> 0) & (this.n >= 32 ? 0xffffffff : (1 << this.n) - 1);
    if (pm !== this.patched) { this.patched = pm; changed = true; }
    this.bilge = Math.max(0, Math.min(100, d.bilgeLevel));
    this.planks = d.planksRemaining;
    if (changed) this.version++;
  }
}

/** Sockel für einen Treffer (Schiffsraum): nächster Sockel der getroffenen Bordseite innerhalb `HULL_DAMAGE.hitReach`, sonst −1 */
export function socketForHit(sockets: readonly HoleSocket[], x: number, y: number, z: number): number {
  let best = -1, bd = H.hitReach * H.hitReach;
  const side = x >= 0 ? 1 : -1;
  for (const s of sockets) {
    if ((s.x >= 0 ? 1 : -1) !== side) continue;
    const dx = s.x - x, dy = (s.y - y) * 0.6, dz = s.z - z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < bd) { bd = d; best = s.i; }
  }
  return best;
}

/** Offene Lecks nach Schwere (Stufe absteigend, bei gleicher Stufe zuerst der tiefere Sockel) – schreibt in `out` */
export function breachesBySeverity(d: HullDamage, sockets: readonly HoleSocket[], out: number[]): number[] {
  out.length = 0;
  for (let i = 0; i < d.n; i++) if (d.levels[i] > 0) out.push(i);
  out.sort((a, b) => (d.levels[b] - d.levels[a]) || ((sockets[a]?.y ?? 0) - (sockets[b]?.y ?? 0)) || a - b);
  return out;
}

/** Leeres Netzpaket (zum Wiederverwenden) */
export function emptyDamageNet(): HullDamageNet {
  return { breachMask: 0, breachLevels: 0, patchedMask: 0, bilgeLevel: 0, planksRemaining: H.planksStart };
}
