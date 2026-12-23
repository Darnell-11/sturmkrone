// Verhalten der Landungstruppe (6.0, Phase 5.2/5.3): rein, ohne three.js und ohne neue Objekte je Bild. Jede Figur folgt dem Kapitän in lockerer
// Ordnung, wählt nach ihrer Rolle ein Ziel, hält ihren Abstand, weicht angekündigten Schlägen aus und setzt ihre Fähigkeiten ein. Sie sagt nur,
// WOHIN sie will (`wantX/wantZ`) und WAS sie tut (`LandAct`); laufen lässt sie die Welt (NavGrid, `sweepMove`), treffen das Kampfsystem.
import { LAND, LAND_HEAL, LAND_ROLES, LAND_SKILLS, type LandRole, type LandSkillId, type LandUnitPlan } from './landingRules';

export type LandState = 'folgen' | 'kampf' | 'weichen' | 'kniet' | 'fort';

export interface LandUnit extends LandUnitPlan {
  entityId: string;
  /** Platz in der Aufstellung (0 …) */
  slot: number;
  x: number; y: number; z: number; yaw: number;
  state: LandState;
  /** Ziel (Kennung) und Zeit bis zur nächsten Zielwahl */
  target: string | null; retargetT: number;
  /** Wohin die Figur will, wohin sie schaut, wie schnell (0 stehen, 1 gehen, 2 laufen, 3 rennen) */
  wantX: number; wantZ: number; lookX: number; lookZ: number; pace: 0 | 1 | 2 | 3;
  /** Wartezeiten: Grundangriff, Fähigkeiten, laufende Handlung, Reaktion auf Warnflächen */
  atkT: number; skT: [number, number]; busyT: number; reactT: number;
  /** Kampfruf: so lange zieht die Figur Gegner auf sich und steckt weniger ein */
  wallT: number;
  /** Kniet (schwer verwundet): Rest bis zum Beiboot */
  downT: number;
  moving: boolean;
}

/** Ein Gegner, wie ihn die Truppe sieht (die Welt füllt vorab angelegte Einträge) */
export interface LandFoe {
  id: string; x: number; z: number; r: number;
  /** 1 Soldat oder Verband, 2 Hauptmann, 3 Endboss */
  rank: 1 | 2 | 3;
  /** Lebensanteil, holt gerade sichtbar aus, trägt einen Schild (Haltung), greift diese Kennung an */
  hpK: number; casting: boolean; shield: boolean; on: string | null;
  /** Fernkämpfer (Schützen, Faji-Wirker): lohnendes Ziel für Schützen */
  ranged: boolean;
  /** Steht auf einem Dach: nur Fernkämpfer und das Bombardement erreichen ihn */
  high: boolean;
}

export interface LandLeader { entityId: string; x: number; z: number; yaw: number; alive: boolean; hpK: number; /** Fesseln, Gift, Brand … */ ill: boolean; moving: boolean }

export interface LandSense {
  leader: LandLeader;
  foes: readonly LandFoe[]; foeN: number;
  /** Liegt der Punkt in einer angekündigten Fläche? Dann schreibt die Welt den nächsten sicheren Punkt nach `out` und liefert die Restzeit (s), sonst −1 */
  danger(x: number, z: number, r: number, out: { x: number; z: number }): number;
  rnd(): number;
}

export type LandActKind = 'grund' | LandSkillId;
export interface LandAct { unit: LandUnit; act: LandActKind; /** Gegner-Kennung bzw. Kennung des Geheilten (Kapitän oder Figur) */ target: string | null; x: number; z: number }

const _out = { x: 0, z: 0 };
const FOLLOW = { start: 2.6, stop: 0.9, run: 5, sprint: 14 } as const;

export function newLandUnit(p: LandUnitPlan, slot: number, x: number, y: number, z: number, yaw: number): LandUnit {
  return {
    ...p, skills: [...p.skills], entityId: `land:${p.uid}`, slot, x, y, z, yaw, state: 'folgen', target: null, retargetT: slot * 0.11, wantX: x, wantZ: z, lookX: x, lookZ: z + 1, pace: 0,
    atkT: 0.5 + slot * 0.13, skT: [2.2 + slot * 0.7, 6 + slot * 0.9], busyT: 0, reactT: 0, wallT: 0, downT: 0, moving: false,
  };
}

export const landUp = (u: LandUnit): boolean => u.state !== 'kniet' && u.state !== 'fort' && u.hp > 0;

/** Platz in der Aufstellung um den Kapitän (Weltlage): Vorhut vorn, Klingen an den Seiten, Schützen, Elementare und Feldscher dahinter */
export function landSlot(u: LandUnit, L: LandLeader, out: { x: number; z: number }): void {
  const s = Math.sin(L.yaw), c = Math.cos(L.yaw);
  const side = (u.slot % 2 ? 1 : -1) * (1.9 + Math.floor(u.slot / 2) * 1.15);
  const ahead = LAND_ROLES[u.role].ahead * (L.moving ? 0.55 : 1) - (u.kind === 'matrose' ? 1.4 : 0);
  out.x = L.x + s * ahead + c * side;
  out.z = L.z + c * ahead - s * side;
}

function foeOf(S: LandSense, id: string | null): LandFoe | null {
  if (!id) return null;
  for (let i = 0; i < S.foeN; i++) if (S.foes[i].id === id) return S.foes[i];
  return null;
}

/** Wie lohnend ist ein Gegner für diese Rolle? (höher = besser; −∞ = außer Reichweite des Kapitäns) */
export function foeScore(u: LandUnit, f: LandFoe, S: LandSense, units: readonly LandUnit[]): number {
  const L = S.leader, fromLead = Math.hypot(f.x - L.x, f.z - L.z);
  if (fromLead > LAND.leash || (f.high && LAND_ROLES[u.role].reach < 5)) return -Infinity;
  const d = Math.hypot(f.x - u.x, f.z - u.z);
  let v = 30 - d - fromLead * 0.35 + (f.id === u.target ? 3 : 0);
  if (f.casting && f.rank > 1) v += 2;
  switch (u.role) {
    case 'tank': {
      // schützt: wer den Kapitän, den Feldscher oder Schützen bedrängt, zuerst; dann die Anführer
      if (f.on === L.entityId) v += 7;
      for (const w of units) if (w !== u && landUp(w) && f.on === w.entityId && (w.role === 'heiler' || w.role === 'schuetze' || w.role === 'element')) v += 10;
      if (f.rank > 1) v += 9;
      break;
    }
    case 'klinge': if (f.shield) v += 6; if (f.rank > 1) v += 5; break;
    case 'schuetze': if (f.ranged) v += 8; v += (1 - f.hpK) * 5 + (f.rank > 1 ? 5 : 0) + d * 0.7; break;
    case 'element': v += (f.rank > 1 ? 6 : 0) + d * 0.6; break;
    case 'heiler': v += d * 0.6; break;
  }
  return v;
}

/** Am schwersten Verletzter der Truppe (Kapitän zählt mit): Kennung und Lebensanteil; null, wenn alle über `below` liegen */
export function neediest(units: readonly LandUnit[], L: LandLeader, x: number, z: number, reach: number, below: number): { id: string; x: number; z: number; k: number } | null {
  let id: string | null = null, k = below, tx = 0, tz = 0;
  if (L.alive && L.hpK < k && Math.hypot(L.x - x, L.z - z) < reach) { id = L.entityId; k = L.hpK; tx = L.x; tz = L.z; }
  for (const u of units) {
    if (!landUp(u)) continue;
    const q = u.hp / u.maxHp;
    if (q < k && Math.hypot(u.x - x, u.z - z) < reach) { id = u.entityId; k = q; tx = u.x; tz = u.z; }
  }
  return id ? { id, x: tx, z: tz, k } : null;
}

const act: LandAct = { unit: null as unknown as LandUnit, act: 'grund', target: null, x: 0, z: 0 };

/** Eine Fähigkeit einsetzen, wenn sie bereit und sinnvoll ist */
function trySkill(u: LandUnit, i: 0 | 1, f: LandFoe | null, S: LandSense, units: readonly LandUnit[], emit: (a: LandAct) => void): boolean {
  const id = u.skills[i];
  if (!id || u.skT[i] > 0) return false;
  const def = LAND_SKILLS[id], L = S.leader;
  let tx = 0, tz = 0, target: string | null = null;
  if (id === 'verband') {
    const n = neediest(units, L, u.x, u.z, def.reach, 0.8);
    if (!n) return false;
    target = n.id; tx = n.x; tz = n.z;
  } else if (id === 'laeuterung') {
    let hurt = L.alive && (L.hpK < 0.7 || L.ill) ? (L.ill ? 2 : 1) : 0;
    for (const w of units) if (landUp(w) && w.hp < w.maxHp * 0.7) hurt++;
    if (hurt < 2) return false;
    target = L.entityId; tx = L.x; tz = L.z;
  } else if (!f) return false;
  else {
    const d = Math.hypot(f.x - u.x, f.z - u.z);
    if (d > def.reach + f.r) return false;
    if (id === 'spott') {
      // lohnt sich, wenn jemand anderes bedrängt wird oder mehrere Gegner nah stehen
      let near = 0, need = false;
      for (let k = 0; k < S.foeN; k++) { const q = S.foes[k]; if (Math.hypot(q.x - u.x, q.z - u.z) < def.r) { near++; if (q.on !== u.entityId) need = true; } }
      if (!need || (near < 2 && f.rank === 1)) return false;
    }
    // Unterbrecher aufheben: wenn der Hauptmann oder Boss gerade ausholt, einen Schild trägt oder die Fähigkeit schon lange wartet
    if (id === 'schildstoss' && !(f.casting || f.shield || u.skT[i] < -6)) return false;
    // Flächen nur auf Gruppen oder Anführer
    if (def.r > 0 && id !== 'spott' && f.rank === 1) {
      let n = 0;
      for (let k = 0; k < S.foeN; k++) if (Math.hypot(S.foes[k].x - f.x, S.foes[k].z - f.z) < def.r + 1.5) n++;
      if (n < 2 && u.skT[i] > -4) return false;
    }
    target = f.id; tx = f.x; tz = f.z;
  }
  u.skT[i] = def.cd * (0.94 + S.rnd() * 0.12);
  u.busyT = id === 'verband' || id === 'laeuterung' ? 1.1 : id === 'spott' ? 0.9 : 0.75;
  if (id === 'spott') u.wallT = 4;
  u.lookX = tx; u.lookZ = tz;
  act.unit = u; act.act = id; act.target = target; act.x = tx; act.z = tz;
  emit(act);
  return true;
}

/**
 * Ein Schritt der ganzen Truppe. `emit` bekommt jede Handlung (wiederverwendetes Objekt, nicht festhalten). Gekniete Figuren zählen herunter und
 * gehen danach „fort“ (Beiboot); die Welt räumt sie dann ab.
 */
export function stepLanding(units: readonly LandUnit[], S: LandSense, dt: number, emit: (a: LandAct) => void): void {
  for (const u of units) {
    if (u.state === 'fort') continue;
    if (u.state === 'kniet') { u.downT -= dt; u.pace = 0; u.wantX = u.x; u.wantZ = u.z; if (u.downT <= 0) u.state = 'fort'; continue; }
    if (u.hp <= 0) { u.state = 'kniet'; u.downT = LAND.kneel; u.target = null; u.pace = 0; u.wallT = 0; continue; }
    u.atkT -= dt; u.skT[0] -= dt; u.skT[1] -= dt; u.busyT -= dt; u.retargetT -= dt; u.wallT -= dt;
    decide(u, units, S, dt, emit);
    // nie in eine angekündigte Fläche hineinlaufen: am Rand warten, bis der Schlag gefallen ist
    if (u.pace && u.state !== 'weichen') {
      const dx = u.wantX - u.x, dz = u.wantZ - u.z, d = Math.hypot(dx, dz) || 1, a = Math.min(1.3, d);
      if (S.danger(u.x + (dx / d) * a, u.z + (dz / d) * a, 0.6, _out) >= 0) { u.wantX = u.x; u.wantZ = u.z; u.pace = 0; }
    }
  }
}

/** Entscheidung einer kampffähigen Figur für diesen Schritt */
function decide(u: LandUnit, units: readonly LandUnit[], S: LandSense, dt: number, emit: (a: LandAct) => void): void {
  const L = S.leader, spec = LAND_ROLES[u.role];
  // ---- Warnflächen: nach kurzer Reaktionszeit heraus (die Vorhut bleibt im Schutz ihres Kampfrufs stehen, wenn der Schlag schon fällt)
  const dg = S.danger(u.x, u.z, 0.6, _out);
  if (dg >= 0) {
    if (u.reactT <= 0) u.reactT = 0.22 + (u.slot % 4) * 0.09 + 0.001;
    u.reactT -= dt;
    if (u.reactT <= 0.001 || dg < 0.45) {
      u.reactT = 0.001;
      if (!(u.role === 'tank' && u.wallT > 0 && dg < 0.3)) {
        u.state = 'weichen'; u.wantX = _out.x; u.wantZ = _out.z; u.pace = 3; u.lookX = _out.x; u.lookZ = _out.z;
        return;
      }
    }
  } else u.reactT = 0;

  // ---- Ziel
  const leadD = Math.hypot(u.x - L.x, u.z - L.z);
  let f = foeOf(S, u.target);
  if (!f || u.retargetT <= 0) {
    u.retargetT = 0.7 + (u.slot % 3) * 0.13;
    let best: LandFoe | null = null, bv = 0;
    for (let i = 0; i < S.foeN; i++) { const v = foeScore(u, S.foes[i], S, units); if (v > bv) { bv = v; best = S.foes[i]; } }
    f = best;
    u.target = f?.id ?? null;
  }

  // ---- Heilen geht vor (auch außerhalb des Kampfs)
  if (u.busyT <= 0 && u.role === 'heiler') {
    if (trySkill(u, 1, f, S, units, emit) || trySkill(u, 0, f, S, units, emit)) { u.state = f ? 'kampf' : 'folgen'; u.pace = 0; u.wantX = u.x; u.wantZ = u.z; return; }
  }

  if (f && leadD < LAND.leash) {
    u.state = 'kampf';
    const dx = f.x - u.x, dz = f.z - u.z, d = Math.hypot(dx, dz) || 1, gap = d - f.r;
    u.lookX = f.x; u.lookZ = f.z;
    if (u.busyT <= 0) {
      if (u.role !== 'heiler' && (trySkill(u, 1, f, S, units, emit) || trySkill(u, 0, f, S, units, emit))) { u.pace = 0; u.wantX = u.x; u.wantZ = u.z; return; }
      if (u.atkT <= 0 && gap <= spec.reach) {
        u.atkT = spec.every * (0.92 + S.rnd() * 0.16);
        u.busyT = Math.min(0.55, spec.every * 0.5);
        act.unit = u; act.act = 'grund'; act.target = f.id; act.x = f.x; act.z = f.z;
        emit(act);
      }
    }
    // ---- Abstand halten: Nahkämpfer schließen auf und verteilen sich ringsum, Fernkämpfer bleiben auf Abstand und nie vor dem Kapitän
    if (spec.reach < 5) {
      if (gap > spec.keep + 0.35) {
        const a = Math.atan2(u.x - f.x, u.z - f.z) + (u.slot % 2 ? 0.45 : -0.45) * Math.min(1, 6 / Math.max(2, d));
        u.wantX = f.x + Math.sin(a) * (f.r + spec.keep); u.wantZ = f.z + Math.cos(a) * (f.r + spec.keep);
        u.pace = gap > 7 ? 3 : 2;
      } else { u.wantX = u.x; u.wantZ = u.z; u.pace = 0; }
    } else if (gap < spec.keep * 0.45) {
      // bedrängt: rückwärts zum Kapitän ausweichen
      const bx = L.x - f.x, bz = L.z - f.z, bl = Math.hypot(bx, bz) || 1;
      const ux = -dx / d * 0.7 + (bx / bl) * 0.3, uz = -dz / d * 0.7 + (bz / bl) * 0.3;
      u.wantX = u.x + ux * 4; u.wantZ = u.z + uz * 4; u.pace = 2;
    } else if (gap > spec.reach * 0.92) { u.wantX = f.x - (dx / d) * (f.r + spec.keep); u.wantZ = f.z - (dz / d) * (f.r + spec.keep); u.pace = gap > spec.reach + 6 ? 3 : 2; }
    else { u.wantX = u.x; u.wantZ = u.z; u.pace = 0; }
    // nicht im Rücken des Kapitäns kleben: wer ihm zu nah steht, macht Platz
    if (u.pace === 0 && leadD < 1.5 && leadD > 0.01) { u.wantX = u.x + ((u.x - L.x) / leadD) * 1.4; u.wantZ = u.z + ((u.z - L.z) / leadD) * 1.4; u.pace = 1; }
    return;
  }

  // ---- Folgen: erst losgehen, wenn der Platz spürbar weg ist (kein Zappeln), dann bis zum Platz
  u.state = 'folgen';
  landSlot(u, L, _out);
  const sd = Math.hypot(_out.x - u.x, _out.z - u.z);
  if (u.moving ? sd > FOLLOW.stop : sd > FOLLOW.start || leadD < 1.2) {
    u.wantX = _out.x; u.wantZ = _out.z; u.pace = sd > FOLLOW.sprint ? 3 : sd > FOLLOW.run || L.moving ? 2 : 1;
    u.lookX = _out.x; u.lookZ = _out.z;
  } else { u.wantX = u.x; u.wantZ = u.z; u.pace = 0; u.lookX = u.x + Math.sin(L.yaw) * 4; u.lookZ = u.z + Math.cos(L.yaw) * 4; }
  u.moving = u.pace > 0;
}

/** Heilung in HP der Figur bzw. Anteil für den Kapitän (die Welt gibt ihn an die Spielfigur weiter) */
export const healAmount = (id: 'verband' | 'laeuterung', target: LandUnit | null, healK: number): number => {
  const k = LAND_HEAL[id] * Math.max(0.5, healK);
  return target ? target.maxHp * k : k * LAND_HEAL.captainK;
};

/** Laufgeschwindigkeit (m/s) zum Tempo */
export const PACE_SPEED: readonly [number, number, number, number] = [0, 2.1, 4.6, 6.4];
export const isMelee = (r: LandRole): boolean => LAND_ROLES[r].reach < 5;
