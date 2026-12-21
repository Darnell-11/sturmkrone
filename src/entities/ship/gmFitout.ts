// 4.9.8c-4: Ausstattung der Gold-Master-Schiffe mit den Meshy-Hero-Props (shipProps.ts) an den Haltern aus Blender (`src/data/gm/<klasse>_mounts.json`,
// geschrieben und gegen die Geometrie geprüft von tools/blender/gmship_evo.py: jeder Punkt ≤ 1,5 cm von seiner Fläche).
//  - Laternen: drei Heck-Laternen auf den Sockeln der Heckreling, Wand-Laternen (Bug-Pfosten, Achterdeck-Schanzkleid, Kajütenwand neben der Tür,
//    vier an den Masten mit eisernem Mastband), Hänge-Laternen unter den Unterdeck-Balken und am Kajüten-Haken (pendeln mit der Krängung);
//    Flamme = Glow-Emitter (`lanterns`), Glas = gemeinsames `lanternGlass`, Licht nur über die festen Schiffslichter (Anker hier, Gewichtung im Spiel).
//  - Geschütze je Kanonen-Stufe (`gmOpenPorts`), Rückstoß, Buggeschütze; Steuerrad (drehbar), Kompasshaus, Schiffsglocke, Heckwappen (Stufe 5).
// Alles teilt Geometrien und Materialien der Vorlagen (`propClone`), nichts davon wird mit dem Schiff verschmolzen.
import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, Group, Mesh, Object3D, Quaternion, SphereGeometry, TubeGeometry, Vector3, type BufferGeometry, type Material } from 'three';
import mountsSchaluppe from '../../data/gm/schaluppe_mounts.json';
import mountsBrigg from '../../data/gm/brigg_mounts.json';
import mountsKorvette from '../../data/gm/korvette_mounts.json';
import mountsFregatte from '../../data/gm/fregatte_mounts.json';
import mountsGaleone from '../../data/gm/galeone_mounts.json';
import mountsLinienschiff from '../../data/gm/linienschiff_mounts.json';
import mountsLeviathan from '../../data/gm/leviathan_mounts.json';
import { LANTERN_LIGHT } from '../../data/lightLook';
import { gmBowGuns, gmOpenPorts } from '../../data/shipEvoLook';
import { DECK_LANDING, gmBulwarkInner, gmOuterTop, gmRailY, gmUpperX, type GoldMasterLayout } from '../../data/shipGoldMaster';
import type { ShipClass } from '../../data/ships';
import { markShared } from '../../render/dispose';
import { LightAnchor } from '../../render/shipLights';
import { CANNON_PROP, fremdKey, holdOne, propClone, propNode, type PropHold, type ShipPropSet } from './shipProps';
import type { ModuleMounts } from './shipModules';

type V3 = [number, number, number];
export interface GmMounts {
  version: number; cls: string;
  sternLamps: { p: V3 }[];
  wallLamps: { id: string; p: V3; n: V3 }[];
  hangLamps: { id: string; p: V3; zone: number }[];
  beamBottomY: number;
  helm: { origin: V3; yaw: number; scale: number; hub: V3; podium: { z0: number; z1: number; hx: number; h: number } };
  binnacle: { origin: V3; yaw: number };
  bell: { origin: V3; yaw: number };
  crest: { origin: V3; yaw: number; scale: number; band: [number, number] };
  ensign: V3;
  bowPost: { p: V3; half: number };
  cabinHookWall: V3;
  quarterRail: number;
  /** 4.9.8c-6: Galionsknie – Vorderkante (y, z) von der Wasserlinie zum Kopf, halbe Breite, Voluten-Schnecke (y, z, r), alter Galions-Punkt */
  figurehead?: { edge: [number, number][]; half: number; volute: V3; point: V3 };
  /** 4.9.8c-8: Instanzen der Meshy-Bausteine je Art (`shipModules.ts`) */
  modules?: ModuleMounts;
}

// 4.9.8c-5: Halter aller sieben Klassen (je Klasse von tools/blender/build_fleet.py geschrieben und gegen die Geometrie geprüft)
const MOUNTS: Record<string, GmMounts> = {
  schaluppe: mountsSchaluppe as unknown as GmMounts, brigg: mountsBrigg as unknown as GmMounts, korvette: mountsKorvette as unknown as GmMounts,
  fregatte: mountsFregatte as unknown as GmMounts, galeone: mountsGaleone as unknown as GmMounts, linienschiff: mountsLinienschiff as unknown as GmMounts,
  leviathan: mountsLeviathan as unknown as GmMounts,
};
export const gmMounts = (klasse: string): GmMounts | null => MOUNTS[klasse] ?? null;

/** Wand-Laternen an den Masten: Mast-Index, Seite (+1 = Vorderseite, −1 = Achterseite), Höhe des Halters über Deck (Unterkante ≈ 1,93 m) */
export const MAST_LAMPS: readonly { mast: number; face: 1 | -1; id: string }[] = [
  { mast: 0, face: -1, id: 'fock' }, { mast: 1, face: 1, id: 'gross_v' }, { mast: 1, face: -1, id: 'luke' }, { mast: 2, face: 1, id: 'besan' },
];
const MAST_LAMP_Y = 2.25;
/** Größte Pendel-Auslenkung der Hänge-Laternen (rad): die Öse bleibt am Balken, der Körper kommt ihm nie näher */
export const HANG_SWING_MAX = (12 * Math.PI) / 180;
/** 4.9.8c-6: gemessene Geschütz-Maße (Extras der Modelle) – gelten, solange das Modell der Stufe noch lädt */
export const CANNON_DIMS: Record<string, { length: number; muzzle: V3; axisY: number }> = {
  cannon_t1_rusty: { length: 1.1991, muzzle: [0, 0.58, 0.5996], axisY: 0.58 },
  cannon_t2_iron: { length: 1.322, muzzle: [0, 0.58, 0.661], axisY: 0.58 },
  cannon_t3_carronade: { length: 1.5626, muzzle: [0, 0.58, 0.7813], axisY: 0.58 },
  cannon_t4_bronze: { length: 1.4972, muzzle: [0, 0.58, 0.7486], axisY: 0.58 },
  cannon_t5_royal_gold: { length: 1.6753, muzzle: [0, 0.58, 0.8376], axisY: 0.58 },
};
/** Rückstoß der Geschütze: Weg (m) und Dauer des Vorholens (s) */
export const GUN_RECOIL = { dist: 0.38, back: 0.09, home: 1.1 } as const;

/**
 * Laterne: `obj` = Prop-Kopie (fällt mit der Nah-Stufe weg), `flame` = Glow-Kern als Geschwister im Schiff (bleibt sichtbar, damit der Lichthof
 * auch aus der Ferne steht), `fp` = Flammenpunkt im Raum der Laterne (nach jeder Drehung `syncLampFlame`)
 */
export interface GmLamp { kind: 'heck' | 'wand' | 'haenge'; id: string; obj: Group; flame: Mesh; fp: Vector3; zone: number }
/** Pendel einer Hänge-Laterne: Auslenkung um x/z (rad) und Winkelgeschwindigkeit */
export interface GmSwing { lamp: GmLamp; ax: number; az: number; vx: number; vz: number }
/** Geschütz: Rückstoß entlang `ax` gegen die Schussrichtung `dir`, `base` = Ruhelage auf dieser Achse, `t` = Zeit seit dem Schuss (0 = ruht) */
export interface GmGun { obj: Group; ax: 'x' | 'z'; dir: number; base: number; t: number; i: number }

export interface GmFitout {
  lamps: GmLamp[];
  /** Flammen (für `ShipModel.lanterns`: Glow-Emitter) */
  flames: Mesh[];
  /** Schiffslicht-Anker: [Heck mitte, Deck (wandert zur nächsten Laterne)]; Kajüte/Unterdeck */
  lights: LightAnchor[];
  cabinLight: LightAnchor | null;
  /** Flammenpunkte (Schiffsraum) der Deck- und Mast-Laternen (Anker 1 wählt die nächste) und der Unterdeck-Laternen (Kajütenlicht dort) */
  deckSpots: Vector3[];
  lowSpots: Vector3[];
  cabinSpot: Vector3 | null;
  swing: GmSwing[];
  guns: GmGun[];
  /** eigene Netze (Mastbacken, Bänder, Geschützbetten): seit 4.9.8c-5 mit geteilten Geometrien (`sharedBox`/`sharedTorus`, nie freigeben) */
  extra: Mesh[];
  /** alle aufgestellten Prop-Kopien (teilen Geometrie und Material mit den Vorlagen: nie verschmelzen, nie deren Geometrie freigeben) */
  roots: Object3D[];
  muzzlesL: Vector3[];
  muzzlesR: Vector3[];
  bowMuzzles: Vector3[];
  /** Steuerrad: Gruppe in der Nabe (dreht um z), Griffe der Hände im Raum der Gruppe */
  wheel: Group | null;
  blockers: { cx: number; cz: number; hx: number; hz: number; cabin?: boolean }[];
  /** Zählwerte für Prüfungen */
  stats: { lamps: number; guns: number; bowGuns: number; tris: number };
  /** 4.9.8c-7: Kugelgestelle und Brooktaue der Breitseit-Geschütze auf dem Hauptdeck (Dekor ohne Hindernis, verschmilzt mit dem Rumpf) */
  racks: ShotRack[];
  ropes: BreechRope[];
  /** 4.9.8c-9: Eimer, Ansetzer und Wischer je Geschütz (Prüfungen) */
  tools: GunTools[];
  /**
   * 4.9.8c-6: Props auf Abruf. `hold` = Satz und gehaltene Modelle dieses Schiffsmodells (auch `group.userData.propHold`: `disposeObject` gibt sie
   * frei); `pending` = Teile, deren Modell beim Bau noch lud – Platz, Hindernisse und Mündungen stehen schon, das Netz hängt `attachLate` nach
   * (`Ship.pumpLateProps`), ohne das Schiff neu zu bauen.
   */
  props: ShipPropSet;
  hold: PropHold;
  pending: PendingProp[];
  /** Kopien außerhalb der Nah/Fern-Stufen (Galionsfigur): nie verschmelzen, bleiben auch in der Fern-Stufe sichtbar */
  free: Object3D[];
  /** 4.9.8c-6: Schlüssel eines Props für dieses Schiff (fremde Schiffe unter Kino Ultra: Hoch-Fassung `<id>~h`, siehe `fremdKey`) */
  key: (id: string) => string;
}

/** Teil, das auf sein Modell wartet: `attach` stellt die Kopie auf (gleicher Ablauf wie beim Bau) */
export interface PendingProp { id: string; attach: (o: Group) => void }

/**
 * Kopie aufstellen oder vormerken: das Modell wird sofort gehalten (auch während es lädt – so räumt `sweepProps` nichts ab, worauf ein Schiff
 * wartet); liegt es schon im Satz, wird es aufgestellt, sonst wartet `attach` in `pending` (das Laden fordert der Schiffsbauer an).
 */
export function cloneOrLater(F: { props: ShipPropSet; hold: PropHold; pending: PendingProp[]; key?: (id: string) => string }, id: string, attach: (o: Group) => void): boolean {
  if (F.key) id = F.key(id);
  holdOne(F.hold, id);
  const o = propClone(F.props, id);
  if (!o) { F.pending.push({ id, attach }); return false; }
  attach(o);
  return true;
}

/** Wartende Teile aufstellen, deren Modell inzwischen geladen ist; gibt die neu aufgestellten Kopien zurück (leer = nichts zu tun) */
export function attachLate(F: { props: ShipPropSet; hold: PropHold; pending: PendingProp[] }, out: Group[] = []): Group[] {
  for (let i = 0; i < F.pending.length; i++) {
    const p = F.pending[i];
    if (!F.props.tpl.has(p.id)) continue;
    const o = propClone(F.props, p.id);
    if (!o) continue;
    F.pending.splice(i--, 1);
    p.attach(o);
    out.push(o);
  }
  return out;
}

const UP = new Vector3(0, 1, 0);
const flameGeo = markShared(new SphereGeometry(1, 10, 8));
/** Flammenkern aller Laternen (geteilt): auch für die Kerzen des Palast-Kronleuchters */
export const lampFlameGeo = flameGeo;
// 4.9.8c-5: Mastbacken, Eisenbänder, Jagdbetten und Bänder teilen ihre Geometrie über alle Schiffe (Schlüssel = Maße auf den Millimeter)
const geoCache = new Map<string, BufferGeometry>();
const mm = (v: number) => Math.round(v * 1000);
function sharedBox(w: number, h: number, d: number): BufferGeometry {
  const k = `b${mm(w)},${mm(h)},${mm(d)}`;
  let g = geoCache.get(k);
  if (!g) { g = markShared(new BoxGeometry(mm(w) / 1000, mm(h) / 1000, mm(d) / 1000)); geoCache.set(k, g); }
  return g;
}
/**
 * 4.9.8c-13: Band (Eisenreif um Mast oder Eimer) als kurzer, offener Zylindermantel statt Torus-Wulst – liegt satt an, keine „Donut“-Ringe
 * mehr an Deck. Achse = y, Radius = Innenradius + Stärke, Höhe = doppelte Stärke.
 */
function sharedBand(r: number, tube: number): BufferGeometry {
  const k = `n${mm(r)},${mm(tube)}`;
  let g = geoCache.get(k);
  if (!g) { g = markShared(new CylinderGeometry(mm(r + tube) / 1000, mm(r + tube) / 1000, mm(2 * tube) / 1000, 20, 1, true)); geoCache.set(k, g); }
  return g;
}
/** 4.9.8c-13: Eimer-Henkel als Halbbogen (Rohr in der xy-Ebene, Enden bei x = ±r auf y = 0) */
function sharedArc(r: number, tube: number): BufferGeometry {
  const k = `a${mm(r)},${mm(tube)}`;
  let g = geoCache.get(k);
  if (!g) {
    const pts: Vector3[] = [];
    for (let i = 0; i <= 8; i++) { const t = (i / 8) * Math.PI; pts.push(new Vector3(Math.cos(t) * r, Math.sin(t) * r, 0)); }
    g = markShared(new TubeGeometry(new CatmullRomCurve3(pts), 10, tube, 4, false));
    geoCache.set(k, g);
  }
  return g;
}
function sharedCyl(rTop: number, rBot: number, h: number, seg = 12): BufferGeometry {
  const k = `c${mm(rTop)},${mm(rBot)},${mm(h)},${seg}`;
  let g = geoCache.get(k);
  if (!g) { g = markShared(new CylinderGeometry(mm(rTop) / 1000, mm(rBot) / 1000, mm(h) / 1000, seg, 1)); geoCache.set(k, g); }
  return g;
}
const _up = new Vector3(0, 1, 0), _dir = new Vector3(), _q = new Quaternion();
/** Stab von a nach b (geteilte Zylinder, lokale y-Achse entlang a → b) */
function stick(geo: BufferGeometry, mat: Material, a: readonly number[], b: readonly number[], along = 0.5): Mesh {
  const m = new Mesh(geo, mat);
  _dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const l = _dir.length(); _dir.multiplyScalar(1 / l);
  m.quaternion.copy(_q.setFromUnitVectors(_up, _dir));
  m.position.set(a[0] + _dir.x * l * along, a[1] + _dir.y * l * along, a[2] + _dir.z * l * along);
  return m;
}
function sharedBall(r: number): BufferGeometry {
  const k = `s${mm(r)}`;
  let g = geoCache.get(k);
  if (!g) { g = markShared(new SphereGeometry(mm(r) / 1000, 8, 6)); geoCache.set(k, g); }
  return g;
}

/**
 * 4.9.8c-7: Kugelgestell (Schiffsraum, Seite `s`): Brett an der Innenseite des Schanzkleids (0,5 cm Luft), Kugeln halb in den Mulden.
 * Reine Lage für Bau und Prüfung (`tests/patch498c7Props.test.ts`).
 */
export const SHOT_RACK = { len: 0.84, depth: 0.17, h: 0.09, gap: 0.005, waterway: 0.145, balls: 5, ballR: 0.068, sink: 0.4, fromGun: 0.43 } as const;
/** Ringbolzen der Stückpforten aus Blender (`gmship_fit.py`): ± 0,55 m neben der Pforten-Mitte, 0,42 m über Deck, 1,5 cm vor dem Schanzkleid */
export const RING_BOLT = { dz: 0.55, y: 0.42, inset: 0.015 } as const;
export interface ShotRack { cx: number; cz: number; hx: number; hz: number; y: number; side: 1 | -1; scale: number; /** z der Pforte, zu der es gehört */ port: number }
/**
 * Kugelgestelle der offenen Breitseit-Pforten an Deck (zwischen Achterdeck-Schott und Vorderkastell): je Geschütz eines, achtern oder vorn,
 * wo Platz ist. Frei bleiben Treppen dieser Seite, Fallreep, Vorderkastell-Treppe, Hindernisse an der Bordwand (Pumpen, Nagelbänke …),
 * ±0,43 m um jede offene Pforte (Lafette) und schon gesetzte Gestelle. Brett 0,5 cm vor der engsten Stelle des Schanzkleids, auf dem Deck (y = D).
 */
/**
 * 4.9.8c-11: Mündungs-Sockel (Effekte, Kugeln) vor dem Rohrende jedes offenen, bestückten Geschützes: mindestens `out` außerhalb der Bordwand
 * in Höhe der Rohrachse und mindestens `ahead` vor dem Rohrende (vorher 0,3 m vor der Deckskante, die Glut hing frei vor der Pforte);
 * Buggeschütze `bow` vor dem Rohrende. Der Test hält 0,08 – 0,25 m für alle Klassen und Stufen.
 */
export const MUZZLE_SOCKET = { out: 0.12, ahead: 0.08, bow: 0.14 } as const;
/** x (Betrag) der Mündung eines Breitseit-Geschützes: Bordwand bei (z, y), Rohrende `barrelEnd` (Betrag) */
export function muzzleSocketX(c: ShipClass, z: number, y: number, barrelEnd: number): number {
  return Math.max(gmUpperX(c, z, y) + MUZZLE_SOCKET.out, barrelEnd + MUZZLE_SOCKET.ahead);
}
/** Lage (Betrag x der Rohrmitte) eines Breitseit-Geschützes wie im Ausbau: bündig in der Pforte, neben den Achterdeck-Treppen nach außen */
export function broadsideGunX(c: ShipClass, GL: GoldMasterLayout, s: number, z: number, len: number, tip: number): number {
  const Q = GL.quarter;
  const stairOut = Math.max(-Infinity, ...Q.stairX.filter((x) => Math.sign(x) === s).map((x) => Math.abs(x) + Q.stairW / 2));
  const outer = gmOuterTop(c, z);
  let cx = outer - 0.04 - tip;
  if (z > Q.z1 - 0.2 && z < Q.z1 + Q.stairLen + 0.2 && Number.isFinite(stairOut)) cx = Math.max(cx, stairOut + 0.06 + len / 2);
  // 5.0a-3: neben der Antrittsfläche am Fuß der Treppe (Tiefe `DECK_LANDING.depth`, Lafette ± 0,38 m) fährt das Geschütz so weit aus, dass
  // die Fläche in voller Breite frei bleibt – nach innen begrenzt durch die Wange des Niedergangs, wenn er daneben liegt
  else if (Number.isFinite(stairOut) && z >= Q.z1 + Q.stairLen + 0.2 && z < Q.z1 + Q.stairLen + DECK_LANDING.depth + 0.45) {
    const sx = Math.max(...Q.stairX.filter((x) => Math.sign(x) === s).map((x) => Math.abs(x))) + (Q.flare ?? 0);
    const W = Math.max(Q.stairW, DECK_LANDING.depth), st = GL.lower.stair, zb = Q.z1 + Q.stairLen;
    const beside = Math.min(st.zTop, st.zBot) < zb + DECK_LANDING.depth && Math.max(st.zTop, st.zBot) > zb;
    const inner = beside ? Math.abs(st.x) + st.w / 2 + 0.1 : -Infinity;
    const out = Math.max(sx + Q.stairW / 2, inner + W);
    cx = Math.max(cx, out + 0.06 + len / 2);
  }
  return cx;
}

export function shotRackPlan(c: ShipClass, GL: GoldMasterLayout, klasse: string, open: Set<number>): ShotRack[] {
  const R = SHOT_RACK, Q = GL.quarter, fore = GL.fore, D = GL.D;
  const gs = GL.style.gunScale, k = Math.min(1.25, Math.max(0.85, gs)), hz = R.len * k / 2, hx = R.depth * k / 2;
  const portZs = GL.ports.filter((p) => open.has(p.i)).map((p) => p.z);
  const out: ShotRack[] = [];
  const busy = (s: number, z0: number, z1: number) => {
    // Treppen nur, wenn sie an dieser Bordwand anliegen (Leviathan: Treppen mittschiffs, Gestelle davor frei)
    const nearWall = (x: number, w: number, z: number) => Math.sign(x) === s && Math.abs(x) + w / 2 > gmBulwarkInner(c, z) - 0.6;
    if (Q.stairX.some((x) => nearWall(x, Q.stairW, Q.z1 + Q.stairLen / 2)) && z1 > Q.z1 - 0.1 && z0 < Q.z1 + Q.stairLen + 0.3) return true;
    if (z0 < Q.z1 + 0.15) return true;
    if (fore && (z1 > fore.z0 - 0.15 || (fore.stairX.some((x) => nearWall(x, fore.stairW, fore.z0 - fore.stairLen / 2)) && z1 > fore.z0 - fore.stairLen - 0.3))) return true;
    if (z0 < GL.entry.z + GL.entry.half + 0.3 && z1 > GL.entry.z - GL.entry.half - 0.3) return true;
    if (portZs.some((pz) => z0 < pz + 0.43 && z1 > pz - 0.43)) return true;
    if (out.some((r) => r.side === s && z0 < r.cz + r.hz + 0.1 && z1 > r.cz - r.hz - 0.1)) return true;
    return GL.blockers.some((b) => !b.id.startsWith('gun') && Math.sign(b.cx) === s && Math.abs(b.cx) + b.hx > gmBulwarkInner(c, b.cz) - 0.45
      && z0 < b.cz + b.hz + 0.1 && z1 > b.cz - b.hz - 0.1);
  };
  void klasse;
  for (const q of GL.ports) {
    if (!open.has(q.i) || q.z > (fore ? fore.z0 : Infinity) || q.z < Q.z1 + 0.3) continue;
    for (const s of [1, -1] as const) {
      for (const dir of [-1, 1]) {
        const zc = q.z + dir * (0.43 + hz);
        if (busy(s, zc - hz, zc + hz)) continue;
        // vor dem Wassergang (Rautenleiste aus Blender: reicht 14,5 cm vor die Innenseite des Schanzkleids)
        const xin = Math.min(gmBulwarkInner(c, zc - hz), gmBulwarkInner(c, zc), gmBulwarkInner(c, zc + hz)) - R.waterway - R.gap;
        out.push({ cx: s * (xin - hx), cz: zc, hx, hz, y: D, side: s, scale: k, port: q.z });
        break;
      }
    }
  }
  return out;
}

/**
 * 4.9.8c-9: Geschützgerät je offener Breitseit-Pforte an Deck, auf der Seite ohne Kugelgestell: Wassereimer (Ausputzen) am Wassergang und
 * Ansetzer + Wischer an die Innenseite des Schanzkleids gelehnt (Fuß 0,42 m vor der Wand, Kopf über der Reling). Frei bleiben dieselben
 * Stellen wie beim Kugelgestell. Reine Lage für Bau und Prüfung.
 */
export const GUN_TOOLS = { bucketR: 0.14, bucketH: 0.27, fromGun: 0.47, foot: 0.42, len: 1.85, stickR: 0.022, spread: 0.13, hx: 0.25, hz: 0.27 } as const;
export interface GunTools { side: 1 | -1; port: number; bucket: [number, number, number]; sticks: { foot: [number, number, number]; top: [number, number, number] }[]; blocker: { cx: number; cz: number; hx: number; hz: number } }
export function gunToolPlan(c: ShipClass, GL: GoldMasterLayout, open: Set<number>, racks: ShotRack[]): GunTools[] {
  const T = GUN_TOOLS, Q = GL.quarter, fore = GL.fore, D = GL.D, gs = Math.min(1.2, Math.max(0.85, GL.style.gunScale));
  const portZs = GL.ports.filter((p) => open.has(p.i)).map((p) => p.z);
  const out: GunTools[] = [];
  const busy = (s: number, z0: number, z1: number) => {
    const nearWall = (x: number, w: number, z: number) => Math.sign(x) === s && Math.abs(x) + w / 2 > gmBulwarkInner(c, z) - 0.8;
    if (Q.stairX.some((x) => nearWall(x, Q.stairW, Q.z1 + Q.stairLen / 2)) && z1 > Q.z1 - 0.1 && z0 < Q.z1 + Q.stairLen + 0.3) return true;
    if (z0 < Q.z1 + 0.15) return true;
    if (fore && (z1 > fore.z0 - 0.15 || (fore.stairX.some((x) => nearWall(x, fore.stairW, fore.z0 - fore.stairLen / 2)) && z1 > fore.z0 - fore.stairLen - 0.3))) return true;
    if (z0 < GL.entry.z + GL.entry.half + 0.3 && z1 > GL.entry.z - GL.entry.half - 0.3) return true;
    if (portZs.some((pz) => z0 < pz + 0.43 && z1 > pz - 0.43)) return true;
    if (racks.some((r) => r.side === s && z0 < r.cz + r.hz + 0.06 && z1 > r.cz - r.hz - 0.06)) return true;
    if (out.some((r) => r.side === s && z0 < r.blocker.cz + r.blocker.hz + 0.06 && z1 > r.blocker.cz - r.blocker.hz - 0.06)) return true;
    return GL.blockers.some((b) => !b.id.startsWith('gun') && Math.sign(b.cx) === s && Math.abs(b.cx) + b.hx > gmBulwarkInner(c, b.cz) - 0.6
      && z0 < b.cz + b.hz + 0.1 && z1 > b.cz - b.hz - 0.1);
  };
  for (const q of GL.ports) {
    if (!open.has(q.i) || q.z > (fore ? fore.z0 : Infinity) || q.z < Q.z1 + 0.3) continue;
    for (const s of [1, -1] as const) {
      const rk = racks.find((r) => r.side === s && r.port === q.z);
      const dirs = rk ? [Math.sign(q.z - rk.cz) || 1] : [1, -1];
      for (const dir of dirs) {
        const hz = T.hz * gs, zc = q.z + dir * (0.43 + hz);
        if (busy(s, zc - hz, zc + hz)) continue;
        const inner = Math.min(gmBulwarkInner(c, zc - hz), gmBulwarkInner(c, zc + hz));
        const innerTop = Math.min(gmBulwarkInner(c, zc - hz, true), gmBulwarkInner(c, zc + hz, true), inner);
        const br = T.bucketR * gs, bz = zc + dir * (hz - br - 0.03);
        const bucket: [number, number, number] = [s * (inner - 0.145 - br - 0.01), D, bz];
        const sticks: GunTools['sticks'] = [];
        for (const k of [0, 1]) {
          const z = zc - dir * (hz - 0.06 - k * T.spread * gs);
          const fx = inner - T.foot * gs, tx = innerTop - T.stickR - 0.012, ty = gmRailY(c, z) - 0.02;
          const dx = tx - fx, dy = ty - D, l = Math.hypot(dx, dy), L = T.len * gs * (k ? 0.94 : 1);
          sticks.push({ foot: [s * fx, D, z], top: [s * (fx + dx / l * L), D + dy / l * L, z + (k ? -1 : 1) * dir * 0.03] });
        }
        out.push({ side: s, port: q.z, bucket, sticks, blocker: { cx: s * (inner - T.hx * gs), cz: zc, hx: T.hx * gs, hz } });
        break;
      }
    }
  }
  return out;
}

/** Brooktau: Ringbolzen links und rechts der Pforte, um den Verschluss herum (Schiffsraum) */
export interface BreechRope { pts: [number, number, number][]; r: number }

/** Zahl der geteilten Zusatz-Geometrien (Prüfungen) */
export const gmSharedGeoCount = () => geoCache.size;

function place(o: Object3D, p: readonly number[], yaw: number, s = 1) {
  o.position.set(p[0], p[1], p[2]);
  o.rotation.set(0, yaw, 0);
  o.scale.setScalar(s);
  return o;
}

function trisOf(o: Object3D): number {
  let n = 0;
  o.traverse((c) => { const m = c as Mesh; if (m.isMesh && m.geometry) n += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3; });
  return n;
}

export interface GmFitInput {
  klasse: string;
  props: ShipPropSet;
  GL: GoldMasterLayout;
  c: ShipClass;
  D: number;
  hullTier: number;
  cannonTier: number;
  hero: boolean;
  /** 4.9.8c-6: Schiff des Spielers (eigenes Schiff, Werft-Vorschau): volle Fassung der Props; fremde Schiffe unter Kino Ultra: Hoch-Fassung */
  own: boolean;
  lanternsOn: boolean;
  group: Group;
  woodMat: Material;
  ironMat: Material;
  /** 4.9.8c-7: Tauwerk (Brooktaue); ohne: keine Brooktaue */
  ropeMat?: Material;
  /** Glow-Material der Flammen (GLOW_LAMP) */
  flameMat: Material;
  /** Lichtweite der Laternen (wie bisher nach Schiffsgröße) */
  lightDist: number;
  /**
   * 4.9.8c-5: Hub der Pforte `i` über der Standard-Pforte (m; Blender hebt Pforten am Bug mit dem Deckssprung an). Das Geschütz steht dann auf
   * einem Geschützbett dieser Höhe, damit das Rohr mittig durch die Pforte zeigt (das Deck bleibt flach).
   */
  portLift?: (i: number) => number;
}

/** Prop-Kopie ins Schiff hängen: ohne Tusche-Kontur (PBR wie der Rumpf), als Wurzel gemerkt, Dreiecke gezählt */
function own(F: { roots: Object3D[]; stats: { tris: number } }, group: Object3D, o: Object3D) {
  o.traverse((c) => { c.userData.noOutline = true; });
  group.add(o);
  F.roots.push(o);
  F.stats.tris += trisOf(o);
  return o;
}

/** Flamme der Laterne an ihren Punkt im Schiffsraum setzen (nach Lage- oder Drehungsänderung der Laterne) */
export function syncLampFlame(l: GmLamp) {
  l.obj.updateMatrix();
  l.flame.position.copy(l.fp).applyMatrix4(l.obj.matrix);
}

/** Laterne an einem Halter aufstellen; Flamme als Glow-Kern am Flammenpunkt des Modells */
function lamp(F: GmFitout, inp: GmFitInput, id: string, kind: GmLamp['kind'], name: string, p: readonly number[], yaw: number, zone: number, flameR: number, glow: number): GmLamp | null {
  const o = propClone(inp.props, id);
  if (!o) return null;
  place(o, p, yaw);
  const info = inp.props.info.get(id);
  const f = info?.flame ?? [0, 0, 0];
  const fl = new Mesh(flameGeo, inp.flameMat);
  fl.scale.setScalar(flameR);
  fl.userData.noOutline = true;
  fl.userData.glowSize = glow;
  fl.userData.flameR = flameR;
  fl.castShadow = false;
  fl.receiveShadow = false;
  inp.group.add(fl);
  o.traverse((c) => { c.castShadow = false; });
  const glass = propNode(o, 'glass') as Mesh | null;
  if (glass) { glass.receiveShadow = false; glass.renderOrder = 2; }
  own(F, inp.group, o);
  const l: GmLamp = { kind, id: name, obj: o, flame: fl, fp: new Vector3(f[0], f[1], f[2]), zone };
  syncLampFlame(l);
  F.lamps.push(l);
  F.flames.push(fl);
  return l;
}

export function fitGoldMaster(inp: GmFitInput): GmFitout | null {
  const M = gmMounts(inp.klasse);
  if (!M) return null;
  const { GL, D, props, group } = inp;
  const F: GmFitout = {
    lamps: [], flames: [], lights: [], cabinLight: null, deckSpots: [], lowSpots: [], cabinSpot: null, swing: [], guns: [], extra: [], roots: [], tools: [],
    muzzlesL: [], muzzlesR: [], bowMuzzles: [], wheel: null, blockers: [], stats: { lamps: 0, guns: 0, bowGuns: 0, tris: 0 }, racks: [], ropes: [],
    props: inp.props, hold: { set: inp.props, ids: [] }, pending: [], free: [],
    key: (id: string) => fremdKey(id, inp.own, inp.props.tier),
  };
  // gehaltene Props reisen mit der Gruppe: `disposeObject` gibt sie frei (Haken in shipProps.ts)
  group.userData.propHold = F.hold;
  // ---------- Laternen ----------
  if (inp.lanternsOn) {
    // Heck: drei Sockel-Laternen (Sockel-Unterseite bündig auf der Platte), die mittlere etwas höher
    let sternMid: Vector3 | null = null;
    M.sternLamps.forEach((s, i) => {
      const r = lamp(F, inp, 'lantern_stern_pedestal', 'heck', `heck_${i}`, s.p, Math.PI, 1, 0.05, 0.5);
      if (r && i === 1) sternMid = r.flame.position.clone();
    });
    // Wand-Laternen aus Blender (Bug-Pfosten, Achterdeck, Kajütentür): Rückplatte (z = 0) bündig, Arm entlang der Normalen
    for (const w of M.wallLamps) {
      const yaw = Math.atan2(w.n[0], w.n[2]);
      const r = lamp(F, inp, 'lantern_wall_bracket', 'wand', w.id, w.p, yaw, 1, 0.028, 0.34);
      if (r) F.deckSpots.push(r.flame.position.clone());
    }
    // Mast-Laternen: flache Rückplatte auf einer Mastbacke (Holzklotz von der Mastachse bis 3 cm vor die Mastfläche: keine Fuge am runden Mast),
    // darüber und darunter ein Eisenband; alles parallel zur geneigten Mastachse (Fall nach achtern, Drehpunkt (0, D, z) wie im Bau)
    for (const ml of MAST_LAMPS) {
      const m = GL.masts[ml.mast];
      if (!m) continue;
      const cT = Math.cos(m.rake), sT = Math.sin(m.rake);
      const deckY = D + (m.z > GL.fore.z0 ? GL.fore.top : m.z < GL.quarter.z1 ? GL.quarter.top : 0);
      const Y = deckY + MAST_LAMP_Y;
      const a = D + (Y - D) / cT; // ungedrehte Höhe auf der Achse
      const cz = m.z - (a - D) * sT;
      const lowY1 = D + m.h * 0.64;
      const rad = 0.31 + (0.23 - 0.31) * Math.min(1, Math.max(0, (a - m.footY) / (lowY1 - m.footY)));
      const nY = ml.face * sT, nZ = ml.face * cT;
      const face = rad + 0.03;
      const p: V3 = [0, Y + nY * face, cz + nZ * face];
      const r = lamp(F, inp, 'lantern_wall_bracket', 'wand', `mast_${ml.id}`, p, ml.face > 0 ? 0 : Math.PI, 1, 0.028, 0.34);
      if (!r) continue;
      r.obj.rotation.set(-m.rake, ml.face > 0 ? 0 : Math.PI, 0);
      syncLampFlame(r);
      F.deckSpots.push(r.flame.position.clone());
      const cheek = new Mesh(sharedBox(0.24, 0.84, face), inp.woodMat);
      cheek.position.set(0, Y + nY * face / 2, cz + nZ * face / 2);
      cheek.rotation.x = -m.rake;
      group.add(cheek);
      F.extra.push(cheek);
      for (const dy of [-0.44, 0.46]) {
        const band = new Mesh(sharedBand(rad - 0.006, 0.02), inp.ironMat);
        band.position.set(0, Y + dy * cT, cz - dy * sT);
        band.rotation.x = -m.rake;
        group.add(band);
        F.extra.push(band);
      }
    }
    // Hänge-Laternen: Öse bündig unter der Balken-Unterkante (Unterdeck) bzw. am Haken-Auge (Kajüte); pendeln mit der Krängung
    for (const h of M.hangLamps) {
      const r = lamp(F, inp, 'lantern_interior_hanging', 'haenge', h.id, h.p, 0, h.zone, 0.03, 0.36);
      if (!r) continue;
      F.swing.push({ lamp: r, ax: 0, az: 0, vx: 0, vz: 0 });
      const at = r.flame.position.clone();
      if (h.zone === 3) F.lowSpots.push(at); else F.cabinSpot = at;
    }
    if (inp.hero) {
      // feste Schiffslichter: 0 = mittlere Heck-Laterne (Achterdeck, Steuer, Galerie, Kielwasser), 1 = nächste Deck-/Mast-Laterne (im Orkan: Bug)
      const dist = inp.lightDist;
      const a0 = new LightAnchor(LANTERN_LIGHT, dist, 1.4);
      const sm = sternMid as Vector3 | null;
      if (sm) a0.position.copy(sm).add(UP.clone().multiplyScalar(0.05)); else a0.position.set(0, GL.points.sternLamps[0][1], GL.points.sternLamps[0][2]);
      group.add(a0);
      const a1 = new LightAnchor(LANTERN_LIGHT, dist * 0.8, 1.4);
      const start = F.deckSpots[0] ?? new Vector3(0, D + 2.5, 0);
      a1.position.copy(start);
      a1.userData.spots = F.deckSpots;
      group.add(a1);
      F.lights.push(a0, a1);
      if (F.cabinSpot || F.lowSpots.length) {
        const cl = new LightAnchor(0xffc27a, 14, 1.6);
        cl.position.copy(F.cabinSpot ?? F.lowSpots[0]);
        cl.userData.lowSpots = F.lowSpots;
        group.add(cl);
        F.cabinLight = cl;
      }
    }
  }
  // ---------- Steuerrad (drehbar), Kompasshaus, Glocke ----------
  {
    const H = M.helm;
    const stand = propClone(props, 'prop_helm_wheel');
    if (stand) {
      place(stand, H.origin, H.yaw, H.scale);
      const w = propNode(stand, 'wheel');
      const wheel = new Group();
      wheel.name = 'gm_steuerrad';
      if (w) {
        const hub = new Vector3(...H.hub).multiplyScalar(H.scale).applyAxisAngle(UP, H.yaw).add(new Vector3(...H.origin));
        w.removeFromParent();
        w.position.set(0, 0, 0);
        w.traverse((c) => { c.userData.wheelMesh = true; });
        wheel.add(w);
        wheel.position.copy(hub);
        wheel.rotation.set(0, H.yaw, 0);
        wheel.scale.setScalar(H.scale);
        // Griffe der Hände: Felge bei ±50° über der Nabe, auf der Seite des Steuermanns (Rad zeigt nach achtern: +z der Gruppe);
        // die Gruppe ist um π gedreht, darum liegt die linke Hand (Welt +x) bei lokal −x
        wheel.userData.grip = { l: [-0.43, 0.36, 0.06], r: [0.43, 0.36, 0.06] };
        F.wheel = wheel;
      }
      own(F, group, stand);
      wheel.traverse((c) => { c.userData.noOutline = true; });
      F.stats.tris += trisOf(wheel);
      // Ständer steht vor dem Steuermann; der Platz am Rad bleibt frei
      F.blockers.push({ cx: 0, cz: H.origin[2] + 0.05, hx: 0.42, hz: 0.26 });
    }
    const bin = propClone(props, 'prop_binnacle_compass');
    if (bin) {
      own(F, group, place(bin, M.binnacle.origin, M.binnacle.yaw));
      F.blockers.push({ cx: M.binnacle.origin[0], cz: M.binnacle.origin[2], hx: 0.45, hz: 0.27 });
    }
    const bell = propClone(props, 'prop_ship_bell');
    if (bell) {
      own(F, group, place(bell, M.bell.origin, M.bell.yaw));
      const dir = Math.cos(M.bell.yaw) >= 0 ? 1 : -1;
      F.blockers.push({ cx: M.bell.origin[0], cz: M.bell.origin[2] + dir * 0.42, hx: 0.24, hz: 0.42 });
    }
    // Heckwappen (nur Rumpf-Stufe 5) mittig auf dem Spiegel
    if (inp.hullTier >= 5) cloneOrLater(F, 'prop_stern_gold_crest_t5', (cr) => { own(F, group, place(cr, M.crest.origin, M.crest.yaw, M.crest.scale)); });
  }
  // ---------- Geschütze ----------
  {
    const id = CANNON_PROP[Math.max(1, Math.min(5, Math.round(inp.cannonTier))) - 1];
    // 4.9.8c-6: Maße aus dem Modell, solange es noch lädt aus der Tabelle der gemessenen Werte (Mündungen und Hindernisse stehen sofort)
    const info = props.info.get(F.key(id)) ?? CANNON_DIMS[id];
    // 4.9.8c-5: Geschütz-Maßstab je Klasse (Schaluppe 0,75 … Leviathan 1,2): Länge, Mündung und Achshöhe wachsen mit
    const gs = GL.style.gunScale;
    const len = (info?.length ?? 1.4) * gs, tip = (info?.muzzle?.[2] ?? (info?.length ?? 1.4) / 2) * gs, axisY = (info?.axisY ?? 0.58) * gs;
    const open = new Set(gmOpenPorts(inp.cannonTier, inp.klasse));
    const Q = GL.quarter;
    // 4.9.8c-7: je Seite nur die Treppen dieser Seite (Schaluppe: eine Treppe an Backbord) – seit 4.9.8c-11 in `broadsideGunX`
    // 4.9.8c-7: Kugelgestelle nach dem Plan (`shotRackPlan`), Brooktau um den Verschluss jedes Breitseit-Geschützes an Deck
    const rackPlan = shotRackPlan(inp.c, GL, inp.klasse, open);
    // 4.9.8c-9: Eimer, Ansetzer und Wischer je Geschütz (auf der Seite ohne Kugelgestell)
    const toolPlan = gunToolPlan(inp.c, GL, open, rackPlan);
    const T = GUN_TOOLS;
    for (const t of toolPlan) {
      const k = Math.min(1.2, Math.max(0.85, GL.style.gunScale)), br = T.bucketR * k, bh = T.bucketH * k;
      const b = new Mesh(sharedCyl(br, br * 0.84, bh), inp.woodMat);
      b.position.set(t.bucket[0], t.bucket[1] + bh / 2, t.bucket[2]);
      group.add(b); F.extra.push(b);
      for (const e of [0.2, 0.78]) {
        const hoop = new Mesh(sharedBand(br * (0.84 + 0.16 * e) - 0.004, 0.011), inp.ironMat);
        hoop.position.set(t.bucket[0], t.bucket[1] + bh * e, t.bucket[2]);
        group.add(hoop); F.extra.push(hoop);
      }
      // Henkel
      const hd = new Mesh(sharedArc(br * 0.86, 0.008), inp.ironMat);
      hd.position.set(t.bucket[0], t.bucket[1] + bh, t.bucket[2]); hd.rotation.y = Math.PI / 2;
      group.add(hd); F.extra.push(hd);
      t.sticks.forEach((sk, i) => {
        const L = Math.hypot(sk.top[0] - sk.foot[0], sk.top[1] - sk.foot[1], sk.top[2] - sk.foot[2]);
        const shaft = stick(sharedCyl(T.stickR * k, T.stickR * k, L, 6), inp.woodMat, sk.foot, sk.top);
        group.add(shaft); F.extra.push(shaft);
        // Kopf oben: Ansetzer (Holzkolben) bzw. Wischer (Schaffell, dunkel)
        const head = stick(sharedCyl(0.062 * k, 0.062 * k, (i ? 0.24 : 0.16) * k, 10), i ? (inp.ropeMat ?? inp.ironMat) : inp.woodMat, sk.foot, sk.top, 1 - (i ? 0.12 : 0.08) * k / (L / 1.6));
        group.add(head); F.extra.push(head);
      });
      F.blockers.push(t.blocker);
      F.tools.push(t);
    }
    const gunDress = (s: 1 | -1, z: number, cx: number, inner: number, lift: number) => {
      const R = SHOT_RACK;
      for (const rk of rackPlan) {
        if (rk.port !== z || rk.side !== s) continue;
        const k = rk.scale, h = R.h * k;
        const plank = new Mesh(sharedBox(rk.hx * 2, h, rk.hz * 2), inp.woodMat);
        plank.position.set(rk.cx, D + h / 2, rk.cz);
        group.add(plank); F.extra.push(plank);
        const br = R.ballR * k;
        for (let i = 0; i < R.balls; i++) {
          const ball = new Mesh(sharedBall(br), inp.ironMat);
          ball.position.set(rk.cx, D + h + br * (1 - 2 * R.sink), rk.cz - rk.hz + (i + 0.5) * (2 * rk.hz / R.balls));
          group.add(ball); F.extra.push(ball);
        }
        F.racks.push(rk);
      }
      if (!inp.ropeMat) return;
      // Brooktau: durch die Ringbolzen des Modells (± 0,55 m, 0,42 m über Deck) → durchhängend zur Lafettenwange → um den Traubenkopf → zurück
      const yR = D + RING_BOLT.y, yC = D + lift + axisY, xr = inner - RING_BOLT.inset, xc = cx - len / 2 - 0.05 * gs, side = RING_BOLT.dz;
      const sag = 0.06 * gs, wy = (xr + xc) / 2;
      const pts: [number, number, number][] = [
        [xr, yR, z - side], [wy + 0.06, Math.min(yR, yC) - sag, z - 0.38 * gs], [xc + 0.12 * gs, yC - 0.02, z - 0.2 * gs], [xc, yC, z],
        [xc + 0.12 * gs, yC - 0.02, z + 0.2 * gs], [wy + 0.06, Math.min(yR, yC) - sag, z + 0.38 * gs], [xr, yR, z + side],
      ];
      const r = 0.022 * Math.max(0.8, gs);
      const curve = new CatmullRomCurve3(pts.map(([x, y, zz]) => new Vector3(s * x, y, zz)), false, 'centripetal');
      const rope = new Mesh(new TubeGeometry(curve, 28, r, 5, false), inp.ropeMat);
      group.add(rope); F.extra.push(rope);
      F.ropes.push({ pts: pts.map(([x, y, zz]) => [s * x, y, zz]), r });
    };
    for (const q of GL.ports) {
      if (!open.has(q.i)) continue;
      // unter der Back (geschlossener Raum) steht das Geschütz nur für die Mündung in der Pforte: kein Hindernis
      const underFore = q.z > GL.fore.z0;
      for (const s of [1, -1]) {
        // Mündung bündig in der Pforte (4 cm hinter der Außenhaut); neben den Achterdeck-Treppen rückt das Geschütz nach außen
        // (Verschluss 6 cm frei von der Treppenwange, das Rohr ragt dann etwas aus der Pforte)
        const cx = broadsideGunX(inp.c, GL, s, q.z, len, tip);
        const inner = gmBulwarkInner(inp.c, q.z);
        // gehobene Pforte (Bug): Geschützbett aus Eichenbohlen mit zwei Eisenbändern, reicht vom Rückstoß-Ende bis an die Bordwand
        const lift = inp.portLift ? inp.portLift(q.i) : 0;
        const rearX = cx - len / 2 - (lift > 0.005 ? GUN_RECOIL.dist : 0);
        if (lift > 0.005) {
          const bx0 = rearX, bx1 = inner - 0.02, bw = 0.78 * gs;
          const bed = new Mesh(sharedBox(bx1 - bx0, lift, bw), inp.woodMat);
          bed.position.set(s * (bx0 + bx1) / 2, D + lift / 2, q.z);
          group.add(bed);
          F.extra.push(bed);
          for (const e of [0.25, 0.75]) {
            const strap = new Mesh(sharedBox(0.07, 0.06, bw + 0.02), inp.ironMat);
            strap.position.set(s * (bx0 + (bx1 - bx0) * e), D + lift - 0.025, q.z);
            group.add(strap);
            F.extra.push(strap);
          }
        }
        cloneOrLater(F, id, (g) => {
          g.position.set(s * cx, D + lift, q.z);
          g.rotation.set(0, s * Math.PI / 2, 0);
          g.scale.setScalar(gs);
          own(F, group, g);
          F.guns.push({ obj: g, ax: 'x', dir: s, base: s * cx, t: 0, i: q.i });
        });
        (s > 0 ? F.muzzlesL : F.muzzlesR).push(new Vector3(s * muzzleSocketX(inp.c, q.z, D + lift + axisY, cx + tip), D + lift + axisY, q.z));
        if (!underFore) {
          // nur Lafette und Verschluss nehmen Platz an Deck (mit Geschützbett auch dessen Rückstoß-Ende)
          const rear = rearX;
          F.blockers.push({ cx: s * (rear + (inner - rear) / 2), cz: q.z, hx: Math.max(0.2, (inner - rear) / 2), hz: 0.38 });
          if (q.z >= Q.z1) gunDress(s as 1 | -1, q.z, cx, inner, lift);
        }
        F.stats.guns++;
      }
    }
    // Buggeschütze auf der Back (Jagdstücke nach vorn): die Back hat keine Bugpforten, darum stehen sie auf einem Jagdbett aus Eichenbohlen,
    // so hoch, dass das Rohr 14 cm über die Reling vor ihnen reicht; die Mündung endet über der Innenkante der Bugreling
    const nb = gmBowGuns(inp.cannonTier, inp.klasse);
    const fy = D + GL.fore.top;
    const bx = GL.style.bowGunX;
    const xs = nb === 1 ? [bx] : nb === 2 ? [-bx, bx] : [];
    for (const x of xs) {
      // Wand vor dem Geschütz: dort, wo die Bugreling innen die Linie |x| + halbe Lafette erreicht
      let zw = GL.fore.z0 + 2;
      while (zw < GL.fore.z1 && gmBulwarkInner(inp.c, zw) > Math.abs(x) + 0.37 * gs) zw += 0.05;
      const tipZ = zw - 0.06, bz = tipZ - tip;
      const rail = gmRailY(inp.c, zw);
      const bedH = Math.max(0.3, rail + 0.14 - fy - axisY);
      const bed = new Mesh(sharedBox(0.78 * gs, bedH, len * 0.92), inp.woodMat);
      bed.position.set(x, fy + bedH / 2, bz - len * 0.04);
      group.add(bed);
      F.extra.push(bed);
      for (const e of [-0.32, 0.32]) {
        const strap = new Mesh(sharedBox(0.8 * gs, 0.06, 0.07), inp.ironMat);
        strap.position.set(x, fy + bedH - 0.06, bz + e * len);
        group.add(strap);
        F.extra.push(strap);
      }
      cloneOrLater(F, id, (g) => {
        g.position.set(x, fy + bedH, bz);
        g.rotation.set(0, 0, 0);
        g.scale.setScalar(gs);
        own(F, group, g);
        F.guns.push({ obj: g, ax: 'z', dir: 1, base: bz, t: 0, i: -1 });
      });
      F.bowMuzzles.push(new Vector3(x, fy + bedH + axisY, tipZ + MUZZLE_SOCKET.bow));
      F.blockers.push({ cx: x, cz: bz - len * 0.04, hx: 0.4 * gs, hz: len * 0.47 });
      F.stats.bowGuns++;
    }
    // Mündungen von achtern nach vorn (wie die Pforten-Reihenfolge der alten Listen)
    F.muzzlesL.sort((a, b) => a.z - b.z);
    F.muzzlesR.sort((a, b) => a.z - b.z);
  }
  F.stats.lamps = F.lamps.length;
  return F;
}

/** Kajüten-Möbel aus Meshy (Kartentisch, Bücherregal) an die Stellen der alten Blender-Möbel; zählt in die Ausstattung `F` */
export function fitCabinProps(F: GmFitout, group: Group, D: number, table: { x: number; z: number } | null, shelves: { x: number; z: number; side: number }[]) {
  const out: { cx: number; cz: number; hx: number; hz: number; cabin: boolean }[] = [];
  if (table) {
    cloneOrLater(F, 'prop_captain_chart_table', (t) => { own(F, group, place(t, [table.x, D, table.z], 0)); });
    out.push({ cx: table.x, cz: table.z, hx: 0.8, hz: 0.52, cabin: true });
  }
  for (const s of shelves) {
    // Rückwand (z = 0) an der Bordwand, Fächer zum Raum: Backbord (x < 0) schaut nach +x
    cloneOrLater(F, 'prop_captain_bookshelf', (b) => { own(F, group, place(b, [s.x, D, s.z], s.side < 0 ? Math.PI / 2 : -Math.PI / 2)); });
    out.push({ cx: s.x - s.side * 0.27, cz: s.z, hx: 0.27, hz: 0.55, cabin: true });
  }
  return out;
}

/** Freie Aufstellung einer Kopie (Kosmetik, Palast-Möbel): ohne Kontur, gezählt; `place` setzt Lage und Drehung */
export function ownProp(F: GmFitout, group: Object3D, o: Object3D) { return own(F, group, o); }

/** Rückstoß-Weg (m) eines Geschützes `t` s nach dem Schuss: schnell zurück, dann gleichmäßig wieder ausgerannt */
export function gunRecoilAt(t: number): number {
  const R = GUN_RECOIL;
  if (t <= 0) return 0;
  if (t < R.back) { const u = t / R.back; return R.dist * (1 - (1 - u) * (1 - u)); }
  const u = Math.min(1, (t - R.back) / R.home);
  return R.dist * (1 - u * u * (3 - 2 * u));
}

/**
 * Pendel der Hänge-Laternen (je Bild): Ziel = senkrecht in der Welt, also gegen Stampfen und Krängen des Schiffs, gefedert und gedämpft,
 * höchstens ±`HANG_SWING_MAX`; Drehpunkt ist die Öse (Ursprung des Modells) unter dem Balken. Keine Speicheranforderung.
 */
export function stepHangSwing(F: GmFitout, dt: number, pitch: number, roll: number) {
  const k = 22, c = 2.6, M = HANG_SWING_MAX;
  const h = Math.min(dt, 0.05);
  const tx = Math.max(-M, Math.min(M, -pitch)), tz = Math.max(-M, Math.min(M, -roll));
  for (const s of F.swing) {
    s.vx += (k * (tx - s.ax) - c * s.vx) * h;
    s.vz += (k * (tz - s.az) - c * s.vz) * h;
    s.ax = Math.max(-M, Math.min(M, s.ax + s.vx * h));
    s.az = Math.max(-M, Math.min(M, s.az + s.vz * h));
    s.lamp.obj.rotation.set(s.ax, 0, s.az);
    syncLampFlame(s.lamp);
  }
}
