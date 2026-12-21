// 4.9.8c-6: Endgame-Kosmetik an den Gold-Master-Schiffen – Galionsfigur am gemessenen Sitz (`figurehead_seats.json`, 7 × 7 geprüft von
// tools/ships/figurehead_seats.mjs), die drei Effekt-Träger an ihren Plätzen (`cosmetic_mounts.json`, 7 × 3 geprüft von
// tools/ships/cosmetic_mounts.mjs) und der Speicherplan dafür.
//
// Single-Active-Cosmetic-Budget: ein Schiff fordert nur an, was es zeigt (ausgerüstete Figur in EINER Fassung, die Träger nur mit Effekt,
// Palast-Möbel nur am eigenen Schiff). Passt ein Stück nicht mehr unter den Deckel des Schiffs-Pools, nimmt der Plan die kleinere Fassung
// (`_high` auch unter Kino Ultra), sonst lässt er es weg – Vorrang: Figur > Träger > Palast. Was kein Schiff mehr hält, entsorgt der Prop-Satz
// sofort (shipProps.ts), beim Wechsel liegt also nie die alte und die neue Figur zugleich im Grafikspeicher.
import { BufferGeometry, Float32BufferAttribute, Group, type Material, Matrix4, Mesh, Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import seatsJson from '../../data/gm/figurehead_seats.json';
import mountsJson from '../../data/gm/cosmetic_mounts.json';
import {
  CARRIER_PROP_IDS, FIGUREHEAD_IDS, figPropId, isFigureheadId, isShipEffectId, palacePropsOf,
  type FigureheadCosmeticId, type ShipEffectId,
} from '../../data/shipCosmetics';
import type { ShipLook } from '../../data/ships';
import type { ShipEvolution } from '../../data/shipEvolution';
import { cloneOrLater, lampFlameGeo, ownProp, type GmFitout } from './gmFitout';
import { GM_ZONE, gmBudget, ensureGmProps } from './goldMasterModel';
import { gmTrimUv } from './breachView';
import { BASE_PROP_IDS, CANNON_PROP, peerPropKey, propBytesOf, type ShipPropSet } from './shipProps';

type V3 = [number, number, number];
interface SeatRow {
  y: number; z: number; tilt: number; scale: number;
  /** 4.9.8c-6b: Galions-Schegg – Höhenzeilen [y, z hinten] (Knie-Kern) und Platte [Fuß y, z, Kopf y, z, halbe Breite] in Schiffskoordinaten */
  con?: [number, number][]; pl?: [number, number, number, number, number];
}
interface CarrierMount { p: V3; yaw: number; s: number }
interface ClassMounts { bow?: CarrierMount; stern?: CarrierMount; trophy?: CarrierMount; ceiling?: { z: number; y: number; cabinW: number; beams?: number[] } | null }
const SEATS = seatsJson as unknown as Record<string, Record<string, SeatRow>>;
const MOUNTS = mountsJson as unknown as Record<string, ClassMounts>;

/** Sitz einer Figur an einer Klasse (null = Klasse ohne Gold-Master) */
export const figureSeat = (klasse: string, fig: string): SeatRow | null => SEATS[klasse]?.[fig] ?? null;
/** Plätze der Effekt-Träger und Kronleuchter-Haken einer Klasse */
export const cosmeticMounts = (klasse: string): ClassMounts | null => MOUNTS[klasse] ?? null;

/** Träger-Art je Prop */
export const CARRIER_KIND = { prop_bow_brazier: 'bow', prop_stern_brazier_ornate: 'stern', prop_deck_trophy_banner_stand: 'trophy' } as const;
export type CarrierKind = (typeof CARRIER_KIND)[keyof typeof CARRIER_KIND];
/** Fußmaß (halbe Breite × Tiefe in m bei Maßstab 1) für die Deck-Hindernisse */
const CARRIER_FOOT: Record<CarrierKind, number> = { bow: 0.36, stern: 0.48, trophy: 0.5 };


/**
 * Kern-Ausstattung eines Gold-Master-Schiffs über der Grundausstattung: Kanonen der Stufe, Heckwappen ab Rumpf-Stufe 5, Kartentisch
 * (Fregatte) und Bücherregale (alle Prunkkajüten ab 8 m Raumlänge).
 */
export function gmCoreNeeds(klasse: string, evo: Pick<ShipEvolution, 'hullTier' | 'cannonTier'>): string[] {
  const out: string[] = [CANNON_PROP[Math.max(1, Math.min(5, Math.round(evo.cannonTier))) - 1]];
  if (evo.hullTier >= 5) out.push('prop_stern_gold_crest_t5');
  if (klasse === 'fregatte') out.push('prop_captain_chart_table');
  if (klasse === 'fregatte' || klasse === 'galeone' || klasse === 'linienschiff' || klasse === 'leviathan') out.push('prop_captain_bookshelf');
  return out;
}

/** Aussehen ohne Endgame-Kosmetik (fremde Schiffe: Mitspieler und Begleiter zeigen keine eigene Figur, siehe `Ship.own`) */
export const NO_COSMETICS: Readonly<Pick<ShipLook, 'fig' | 'figGold' | 'fx'>> = Object.freeze({});

/** Ausgerüstete Kosmetik aus dem Aussehen (unbekannte Werte = nichts) */
export function lookCosmetics(look: Pick<ShipLook, 'fig' | 'figGold' | 'fx'>): { fig: FigureheadCosmeticId | null; gold: boolean; fx: ShipEffectId | null } {
  const fig = look.fig && isFigureheadId(look.fig) ? look.fig : null;
  return { fig, gold: !!(fig && look.figGold), fx: look.fx && isShipEffectId(look.fx) ? look.fx : null };
}

export interface CosmeticPlan {
  fig: FigureheadCosmeticId | null;
  gold: boolean;
  fx: ShipEffectId | null;
  /** Prop der Figur (null = keine oder kein Platz im Budget) */
  figProp: string | null;
  /** Träger und Palast-Möbel, die dieses Modell aufstellt */
  carriers: string[];
  palace: string[];
  /** Stücke, die in der kleineren Fassung kommen (nur unter Kino Ultra von Bedeutung) */
  forceHigh: string[];
  /** weggelassen (Budget) – für Prüfungen und die Werft-Anzeige */
  dropped: string[];
}

/** fester Anteil eines Schiffs der Klasse (`gmBudget`): Deckel, eigene Geometrie, Trim-Texturen des Kits */
export interface CosmeticBudget { cap: number; classBytes: number; trimBytes: number }

/**
 * Speicherplan eines Schiffsmodells – rein aus Klasse, Aussehen, Stufe und Tabelle (`PROP_BYTES`), unabhängig davon, was gerade geladen ist:
 * gezählt wird, was EIN Schiff dieser Klasse braucht (Modell, Trim, Grundausstattung, Kern, dann Figur > Effekt-Träger > Palast-Möbel); Props
 * anderer Schiffe im geteilten Kit zählen nicht. Träger und Palast kommen nur als Gruppe (ganz in voller Fassung, unter Kino Ultra ganz in der
 * Hoch-Fassung oder gar nicht), damit nie ein halber Effekt oder eine halbe Kajüte entsteht.
 */
export function planCosmetics(klasse: string, look: Pick<ShipLook, 'fig' | 'figGold' | 'fx'>, hero: boolean, core: readonly string[], set: Pick<ShipPropSet, 'tier'> | null, budget: CosmeticBudget | null = gmBudget(klasse)): CosmeticPlan {
  const sel = lookCosmetics(look);
  const plan: CosmeticPlan = { ...sel, figProp: null, carriers: [], palace: [], forceHigh: [], dropped: [] };
  const groups: { ids: string[]; kind: 'fig' | 'carrier' | 'palace' }[] = [];
  if (sel.fig) groups.push({ ids: [figPropId(sel.fig, sel.gold)], kind: 'fig' });
  if (sel.fx) groups.push({ ids: [...CARRIER_PROP_IDS], kind: 'carrier' });
  if (hero) { const pal = palacePropsOf(klasse); if (pal.length) groups.push({ ids: [...pal], kind: 'palace' }); }
  if (!groups.length) return plan;
  const ultra = set?.tier === 'ultra';
  const cap = budget?.cap ?? Infinity;
  let used = budget ? budget.classBytes + budget.trimBytes : 0;
  for (const id of new Set<string>([...BASE_PROP_IDS, ...core])) used += propBytesOf(id, ultra);
  for (const g of groups) {
    let full = 0, small = 0;
    for (const id of g.ids) { full += propBytesOf(id, ultra); small += propBytesOf(id, false); }
    let hi = false;
    if (used + full <= cap) used += full;
    else if (ultra && used + small <= cap) { used += small; hi = true; }
    else { plan.dropped.push(...g.ids); continue; }
    if (hi) plan.forceHigh.push(...g.ids);
    if (g.kind === 'fig') plan.figProp = g.ids[0];
    else if (g.kind === 'carrier') plan.carriers.push(...g.ids);
    else plan.palace.push(...g.ids);
  }
  return plan;
}

/** Bytes eines Plans (eigener Bedarf, wie `planCosmetics` rechnet) – Prüfungen und Werft-Anzeige */
export function planBytes(core: readonly string[], plan: CosmeticPlan, ultra: boolean, budget: CosmeticBudget | null): number {
  let b = budget ? budget.classBytes + budget.trimBytes : 0;
  for (const id of new Set<string>([...BASE_PROP_IDS, ...core])) b += propBytesOf(id, ultra);
  for (const id of [...(plan.figProp ? [plan.figProp] : []), ...plan.carriers, ...plan.palace]) b += propBytesOf(id, ultra && !plan.forceHigh.includes(id));
  return b;
}

/**
 * 4.9.8c-6b: Plan eines Schiffs nach Art: eigenes Schiff (und Werft-Vorschau) mit Budget des Schiffs-Pools, Mitspieler-Schiff (`peer`) mit der
 * schon im Mitspieler-Budget (`planPeerCosmetics`) zugeteilten Auswahl – ohne Palast, ohne Pool-Deckel –, alle anderen ohne Kosmetik
 */
export function shipCosmeticPlan(klasse: string, look: Pick<ShipLook, 'fig' | 'figGold' | 'fx'>, hero: boolean, own: boolean, peer: boolean, core: readonly string[], set: Pick<ShipPropSet, 'tier'> | null): CosmeticPlan {
  if (peer) return planCosmetics(klasse, look, false, core, set, null);
  return planCosmetics(klasse, own ? look : NO_COSMETICS, hero, core, set);
}
/** Schlüssel der Kosmetik eines Plans im Prop-Satz (Mitspieler: `<id>~m`, immer Hoch-Fassung, eigenes Budget) */
export function cosmeticKeys(plan: CosmeticPlan, peer: boolean): string[] {
  const k = peer ? peerPropKey : (id: string) => id;
  return [...(plan.figProp ? [k(plan.figProp)] : []), ...plan.carriers.map(k), ...plan.palace];
}

/** Ankerpunkte für die Effekte (Schiffsraum über `getWorldPosition`; die Netze teilen Geometrie mit den Vorlagen) */
export interface CosmeticCarrier { kind: CarrierKind; id: string; obj: Group; flame: Object3D }
export interface ShipCosmetic {
  plan: CosmeticPlan;
  fig: Group | null;
  /** Augen links/rechts und Rachen (bei Walküre/Phönix: Schwinge) der Figur als leere Kinder */
  eyes: Object3D[];
  maw: Object3D | null;
  carriers: CosmeticCarrier[];
  /**
   * Endpunkte der Lichtbögen (Sturmkrone-Blitze): Topp jedes Masts (hängt im oberen Mastteil, fällt beim Mastbruch mit) und die
   * Bugspriet-Spitze; setzt `buildShip`
   */
  tips: Object3D[];
  /**
   * 4.9.8c-8: Ganz-Schiff-Effekte – Mündungen der offenen, besetzten Stückpforten (nur dort steht ein Geschütz), Anker am Unterliek jedes
   * Segels (Kinder des Segels: folgen Reffen, Wind und Mastbruch) und die Bugwelle (Vorsteven an der Wasserlinie); setzt `buildShip`
   */
  muzzles: Object3D[];
  feet: Object3D[];
  bowWave: Object3D | null;
  /**
   * 4.9.8c-9: Kanten je Segel (vier Kinder des Segels: Unterliek-Ecke Backbord/Steuerbord, Seitenliek-Mitte Backbord/Steuerbord) für die
   * Flammenvorhänge und Bögen über das Tuch; Relings-Anker (erst Backbord von achtern nach vorn, dann Steuerbord) für die Glutadern
   */
  edges: Object3D[];
  rails: Object3D[];
  /** 4.9.8c-13: Rumpf-Akzente – Bug-Übergang zur Galionsfigur (0), Heck-Seitenkanten oben Backbord/Steuerbord (1, 2) und unten an der Quartergalerie (3, 4) */
  accents: Object3D[];
  /** ausgeblendete Bug-Volute (bleibt aus, auch bei Nah/Fern-Wechsel und Werft-Vorschau) */
  volutes: Mesh[];
}

/** 4.9.8c-6b: Materialien und Anstrich der Galions-Schegg (Kit-Materialien des Gold-Master-Rumpfs: kein neues Programm) */
export interface ConsoleKit { wood: Material; gold: Material; tints: Float32Array; gilded: boolean }

/** Maße der Galions-Schegg (m) */
export const CONSOLE = {
  /** halbe Breite am Knie (wie der Knie-Kern), vorn höchstens / Anteil der halben Plattenbreite */
  wBack: 0.125, wFrontMax: 0.3, wFrontK: 0.32,
  /** Abstand der Vorderkante hinter der Platte (verdeckt), Breite des Schnitzbands, Rand zur Kante, ab welcher Tiefe das Band läuft */
  inset: 0.02, band: 0.2, bandEdge: 0.035, bandMinDepth: 0.45,
} as const;

/**
 * 4.9.8c-6b: Galions-Schegg unter der Figur – die Verlängerung des Vorstevens nach vorn, die die fast senkrechte Anschraubplatte trägt
 * (Seitenprofil aus `seat.con`/`seat.pl`, gerechnet in tools/ships/figurehead_seats.mjs). Dunkles Knie-Holz mit Schnitzband entlang der
 * Vorderkante und Unterseite; das Band und die Stirnseite sind vergoldet bei Gold-Figuren und auf Rumpf-Stufe 5 (wie die Knie-Leisten).
 * Netze in Schiffskoordinaten, nur Kit-Materialien (`gm_wood`, `gm_gold`) mit Trim-UVs und Farb-Spur – dieselben Programme wie der Rumpf.
 */
export function buildFigConsole(seat: SeatRow, kit: ConsoleKit): Group | null {
  const con = seat.con, pl = seat.pl;
  if (!con || con.length < 2 || !pl) return null;
  const C = CONSOLE;
  const [py0, pz0, py1, pz1, phw] = pl;
  const tanT = (pz1 - pz0) / Math.max(1e-6, py1 - py0);
  const yS = con[0][0], zK0 = con[0][1] + 0.04;
  const front = (y: number) => {
    if (y >= py0) return pz0 + (y - py0) * tanT - C.inset;
    const u = Math.max(0, Math.min(1, (y - yS) / Math.max(1e-6, py0 - yS)));
    return zK0 + (pz0 - C.inset - zK0) * (1 - Math.pow(1 - u, 1.6));
  };
  const n = con.length;
  const Y = con.map((r) => r[0]), B = con.map((r) => r[1]), F = Y.map((y, i) => Math.max(B[i] + 0.02, front(y)));
  const wF = Math.max(C.wBack, Math.min(C.wFrontMax, phw * C.wFrontK));
  /** halbe Breite der Seitenfläche bei (Zeile i, z) */
  const wAt = (i: number, z: number) => C.wBack + (wF - C.wBack) * Math.max(0, Math.min(1, (z - B[i]) / Math.max(1e-6, F[i] - B[i])));
  const tint = (zone: number, k: number): V3 => [kit.tints[zone * 3] * k, kit.tints[zone * 3 + 1] * k, kit.tints[zone * 3 + 2] * k];
  type Buf = { p: number[]; uv: number[]; c: number[] };
  const wood: Buf = { p: [], uv: [], c: [] }, gold: Buf = { p: [], uv: [], c: [] };
  const trim = kit.gilded ? gold : wood;
  const dark = (k: number) => tint(GM_ZONE.black, k), gilt = (k: number) => (kit.gilded ? tint(GM_ZONE.gold, k) : dark(k));
  const quad = (b: Buf, P: V3[], U: [number, number][], col: V3[]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) { b.p.push(...P[i]); b.uv.push(...U[i]); b.c.push(...col[i]); }
  };
  // Seitenflächen (±x): Zeile für Zeile, Maserung in Höhenrichtung, Tiefen-Abschattung zum Knie hin
  for (const sd of [1, -1]) for (let i = 0; i < n - 1; i++) {
    const j = i + 1;
    quad(wood,
      [[sd * C.wBack, Y[i], B[i]], [sd * wF, Y[i], F[i]], [sd * wF, Y[j], F[j]], [sd * C.wBack, Y[j], B[j]]],
      [gmTrimUv('plain', Y[i], 0), gmTrimUv('plain', Y[i], 1), gmTrimUv('plain', Y[j], 1), gmTrimUv('plain', Y[j], 0)],
      [dark(0.72), dark(1), dark(1), dark(0.72)]);
  }
  // Stirnseite entlang Platte und Unterseite (vergoldet oder dunkel), Deckel oben
  let arc = 0;
  for (let i = n - 1; i > 0; i--) {
    const j = i - 1, d = Math.hypot(Y[i] - Y[j], F[i] - F[j]);
    quad(trim,
      [[wF, Y[i], F[i]], [-wF, Y[i], F[i]], [-wF, Y[j], F[j]], [wF, Y[j], F[j]]],
      [gmTrimUv('plain', arc, 0), gmTrimUv('plain', arc, 1), gmTrimUv('plain', arc + d, 1), gmTrimUv('plain', arc + d, 0)],
      [gilt(1), gilt(1), gilt(1), gilt(1)]);
    arc += d;
  }
  const t = n - 1;
  quad(wood, [[C.wBack, Y[t], B[t]], [wF, Y[t], F[t]], [-wF, Y[t], F[t]], [-C.wBack, Y[t], B[t]]],
    [gmTrimUv('plain', B[t], 0), gmTrimUv('plain', F[t], 0), gmTrimUv('plain', F[t], 1), gmTrimUv('plain', B[t], 1)], [dark(0.8), dark(1), dark(1), dark(0.8)]);
  // Schnitzband auf beiden Seiten: parallel zur Vorderkante (Platte, dann Unterseite), nach innen versetzt, nur wo die Schegg tief genug ist
  const cy = (Y[0] + Y[t]) / 2, cz = (B[0] + F[0] + B[t] + F[t]) / 4;
  const edge: { y: number; z: number; ny: number; nz: number; i: number; s: number }[] = [];
  let sArc = 0;
  for (let i = t; i >= 0; i--) {
    if (F[i] - B[i] < C.bandMinDepth) continue;
    const a = Math.min(t, i + 1), b = Math.max(0, i - 1);
    let ty = Y[a] - Y[b], tz = F[a] - F[b];
    const l = Math.hypot(ty, tz) || 1; ty /= l; tz /= l;
    let ny = -tz, nz = ty;
    if (ny * (cy - Y[i]) + nz * (cz - F[i]) < 0) { ny = -ny; nz = -nz; }
    const prev = edge[edge.length - 1];
    if (prev) sArc += Math.hypot(prev.y - Y[i], prev.z - F[i]);
    edge.push({ y: Y[i], z: F[i], ny, nz, i, s: sArc });
  }
  for (const sd of [1, -1]) for (let k = 0; k < edge.length - 1; k++) {
    const e = edge[k], f = edge[k + 1];
    if (f.i !== e.i - 1) continue;
    const pt = (q: typeof e, off: number): V3 => {
      // 4.9.8c-7: bei vorgelehnter Platte (Walküre) zeigt die Normale der obersten Zeile nach oben-hinten – das Band bleibt in der Konsole
      const y = Math.min(Y[t], Math.max(Y[0], q.y + q.ny * off)), z = q.z + q.nz * off;
      return [sd * (wAt(q.i, z) + 0.004), y, z];
    };
    const o0 = C.bandEdge, o1 = C.bandEdge + C.band;
    quad(trim, [pt(e, o0), pt(e, o1), pt(f, o1), pt(f, o0)],
      [gmTrimUv('carve', e.s, 1), gmTrimUv('carve', e.s, 0), gmTrimUv('carve', f.s, 0), gmTrimUv('carve', f.s, 1)],
      [gilt(1), gilt(0.85), gilt(0.85), gilt(1)]);
  }
  const g = new Group();
  g.name = 'fig_console';
  for (const [b, mat] of [[wood, kit.wood], [gold, kit.gold]] as const) {
    if (!b.p.length) continue;
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(b.p, 3));
    geo.setAttribute('uv', new Float32BufferAttribute(b.uv, 2));
    geo.setAttribute('color', new Float32BufferAttribute(b.c, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const m = new Mesh(geo, mat);
    m.name = `fig_console_${mat === kit.gold ? 'gold' : 'wood'}`;
    m.castShadow = true; m.receiveShadow = true;
    m.userData.noOutline = true;
    g.add(m);
  }
  return g.children.length ? g : null;
}

const _inv = new Matrix4();

/**
 * Bug-Volute des Modells (dunkle Schnecke, auch die Gold-Fassung der Rumpf-Stufe 5); 4.9.8c-7 dazu die Wasserstage samt Stampfstock und
 * Backstagen (`wasserstag`): sie liefen vom Knie unter den hohen Bugspriet genau durch den Platz der Figur
 */
const VOLUTE = new Set(['volute', 'evo_gold_volute', 'wasserstag']);

/**
 * Figur und Träger aufstellen (bzw. vormerken, solange ihr Modell lädt) und ihre Modelle anfordern. Die Träger-Hindernisse stehen sofort
 * (`F.blockers`), damit Laufwege nicht springen, wenn das Modell nachkommt.
 */
export function fitCosmetics(
  F: GmFitout, klasse: string, look: Pick<ShipLook, 'fig' | 'figGold' | 'fx'>, hero: boolean, core: readonly string[], group: Group, near: readonly Object3D[],
  kit: Omit<ConsoleKit, 'gilded'> & { hullTier: number } | null = null, peer = false,
): ShipCosmetic {
  // eigenes Schiff: `look` ist schon nach `own` gefiltert (sonst NO_COSMETICS); Mitspieler: die zugeteilte Auswahl (`peer`, siehe peerCosmetics.ts)
  const plan = peer ? planCosmetics(klasse, look, false, core, F.props, null) : planCosmetics(klasse, look, hero, core, F.props);
  const out: ShipCosmetic = { plan, fig: null, eyes: [], maw: null, carriers: [], tips: [], muzzles: [], feet: [], bowWave: null, edges: [], rails: [], accents: [], volutes: [] };
  const ck = peer ? peerPropKey : (id: string) => id;
  const req = [...core, ...cosmeticKeys(plan, peer)];
  if (req.length) void ensureGmProps(klasse, req, plan.forceHigh);
  // Galionsfigur: Platte auf der Galions-Schegg vor dem Knie (4.9.8c-6b), Volute aus (erst, wenn die Figur wirklich steht)
  const seat = plan.fig ? figureSeat(klasse, plan.fig) : null;
  if (plan.figProp && seat) {
    for (const o of near) {
      const m = o as Mesh;
      if (m.isMesh && VOLUTE.has(m.userData.gm as string)) out.volutes.push(m);
    }
    const figProp = ck(plan.figProp);
    cloneOrLater(F, figProp, (o) => {
      o.position.set(0, seat.y, seat.z);
      o.rotation.set(seat.tilt, 0, 0);
      o.scale.setScalar(seat.scale);
      o.traverse((c) => { c.userData.noOutline = true; });
      // 4.9.8c-6b: Galions-Schegg als Kind der Figur (folgt Werft-Verbergen, Fern-Stufe und Entsorgung der Figur), Netz in Schiffskoordinaten gebaut
      const con = kit ? buildFigConsole(seat, { wood: kit.wood, gold: kit.gold, tints: kit.tints, gilded: plan.gold || kit.hullTier >= 5 }) : null;
      if (con) {
        o.updateMatrix();
        _inv.copy(o.matrix).invert();
        for (const m of con.children) (m as Mesh).geometry.applyMatrix4(_inv);
        o.add(con);
      }
      // nicht in `F.roots`: die Figur bleibt auch in der Fern-Stufe stehen (sonst spränge sie bei 140 m weg)
      group.add(o);
      F.free.push(o);
      const sk = F.props.info.get(figProp)?.sockets;
      if (sk) {
        for (const p of [sk.eyeL, sk.eyeR]) { const e = new Object3D(); e.name = 'fig_eye'; e.position.set(p[0], p[1], p[2]); o.add(e); out.eyes.push(e); }
        const mw = new Object3D(); mw.name = 'fig_maw'; mw.position.set(sk.maw[0], sk.maw[1], sk.maw[2]); o.add(mw); out.maw = mw;
      }
      out.fig = o;
      for (const v of out.volutes) { v.visible = false; v.userData.cosHidden = true; }
    });
  }
  // Effekt-Träger: alle drei bei jedem Effekt
  const M = MOUNTS[klasse];
  if (M) {
    for (const id of plan.carriers) {
      const kind = CARRIER_KIND[id as keyof typeof CARRIER_KIND];
      const m = M[kind];
      if (!m) continue;
      const hw = CARRIER_FOOT[kind] * m.s;
      F.blockers.push({ cx: m.p[0], cz: m.p[2], hx: hw, hz: hw });
      cloneOrLater(F, ck(id), (o) => {
        o.position.set(m.p[0], m.p[1], m.p[2]);
        o.rotation.set(0, m.yaw, 0);
        o.scale.setScalar(m.s);
        ownProp(F, group, o);
        const info = F.props.info.get(ck(id));
        const fp = info?.flame ?? info?.hub ?? [0, 1, 0];
        // Anker direkt am Schiff (nicht am Träger-Modell): die Träger fallen in der Fern-Stufe weg, die Flammen bleiben von weitem sichtbar
        const f = new Object3D();
        f.name = `fx_${kind}`;
        f.userData.keep = true;
        const cy = Math.cos(m.yaw), sy = Math.sin(m.yaw), lx = fp[0] * m.s, lz = fp[2] * m.s;
        f.position.set(m.p[0] + lx * cy + lz * sy, m.p[1] + fp[1] * m.s, m.p[2] - lx * sy + lz * cy);
        group.add(f);
        out.carriers.push({ kind, id, obj: o, flame: f });
      });
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ Palast-Kajüte

/** Platz eines Palast-Möbels in der Kajüte (Schiffsraum: Fuß bzw. beim Kronleuchter die Aufhängung unter dem Balken) samt Hindernis */
export interface PalaceSpot { id: string; x: number; y: number; z: number; yaw: number; s: number; block?: { cx: number; cz: number; hx: number; hz: number } }
export const PALACE = {
  table: 'prop_palace_war_table', throne: 'prop_captain_throne_chair', chandelier: 'prop_palace_chandelier',
  rack: 'prop_weapon_rack_trophy', globe: 'prop_standing_globe_astrolabe',
} as const;
/** Kronleuchter: Abstand Aufhängung → Kerzenkranz (Modell-Maß, mal Maßstab), kleinste Kopffreiheit unter dem Leuchter (m über dem Boden) */
export const CHANDELIER = { ring: 0.664, height: 0.9644, headroom: 2.15, sMin: 0.9, sMax: 1.6 } as const;
/** Deckenbalken der Kajüte, der z am nächsten liegt (Aufhängung des Kronleuchters), samt Balken-Unterkante; null ohne Daten */
export function chandelierHook(klasse: string, z: number): { z: number; y: number } | null {
  const c = MOUNTS[klasse]?.ceiling;
  if (!c) return null;
  const beams = c.beams?.length ? c.beams : [c.z];
  let best = beams[0];
  for (const b of beams) if (Math.abs(b - z) < Math.abs(best - z)) best = b;
  return { z: best, y: c.y };
}

/** Pilaster der Gold-Master-Kajüte (`gmship_decks.build_cabin_panelling`): alle 1,2 m ab zB − 0,45, Kapitell ±0,15 */
export const CABIN_PILASTER = { first: 0.45, step: 1.2, half: 0.15, clear: 0.02 } as const;
/** halbe Breite des Waffenständers (Meshy-Prop) entlang der Wand beim Maßstab 1 */
export const RACK_HALF = 0.457;

/**
 * Wandfeld für den Waffenständer: zwischen zwei Pilastern (mit Kapitell und 2 cm Luft) und innerhalb von [lo, hi];
 * gewählt wird das Feld mit der längsten freien Strecke, bei Gleichstand das nächste zu `want`
 */
export function rackBay(zB: number, lo: number, hi: number, want: number): { z: number; len: number } | null {
  const P = CABIN_PILASTER, m = P.half + P.clear;
  let best: { z: number; len: number } | null = null;
  for (let k = 0; k < 40; k++) {
    const b1 = zB - P.first - P.step * k - m, b0 = zB - P.first - P.step * (k + 1) + m;
    if (b1 < lo) break;
    const a = Math.max(lo, b0), b = Math.min(hi, b1), len = b - a;
    if (len < 0.5) continue;
    const z = (a + b) / 2;
    if (!best || len > best.len + 1e-6 || (Math.abs(len - best.len) <= 1e-6 && Math.abs(z - want) < Math.abs(best.z - want))) best = { z, len };
  }
  return best;
}

/**
 * Palast-Möbel aufstellen: Hindernisse sofort, Modelle, sobald geladen. Der Kronleuchter trägt zwölf Kerzenflammen (EIN zusammengefasstes Netz
 * mit dem Laternen-Material) und einen Lichthof (Glow-Emitter, unsichtbar bis der Leuchter hängt); das Kajütenlicht (fester `LightAnchor`)
 * wandert an den Kerzenkranz – kein neues Licht, kein neues Programm.
 */
export function fitPalace(F: GmFitout, group: Group, spots: readonly PalaceSpot[], flameMat: Material): { blockers: { cx: number; cz: number; hx: number; hz: number; cabin: boolean }[]; glows: Mesh[] } {
  const blockers: { cx: number; cz: number; hx: number; hz: number; cabin: boolean }[] = [];
  const glows: Mesh[] = [];
  for (const sp of spots) {
    if (sp.block) blockers.push({ ...sp.block, cabin: true });
    let halo: Mesh | null = null;
    if (sp.id === PALACE.chandelier) {
      const ringY = sp.y - CHANDELIER.ring * sp.s;
      halo = new Mesh(lampFlameGeo, flameMat);
      halo.name = 'palast_lichthof';
      halo.position.set(sp.x, ringY, sp.z);
      halo.userData.noOutline = true;
      halo.userData.flameR = 0.001;
      halo.userData.glowSize = 0.7 * sp.s;
      halo.castShadow = false;
      halo.receiveShadow = false;
      halo.visible = false;
      group.add(halo);
      glows.push(halo);
      F.cabinLight?.position.set(sp.x, ringY - 0.05, sp.z);
    }
    cloneOrLater(F, sp.id, (o) => {
      o.position.set(sp.x, sp.y, sp.z);
      o.rotation.set(0, sp.yaw, 0);
      o.scale.setScalar(sp.s);
      o.userData.palace = sp.id;
      ownProp(F, group, o);
      if (!halo) return;
      const fl = F.props.info.get(sp.id)?.flames ?? [];
      const parts: BufferGeometry[] = [];
      for (const p of fl) parts.push(lampFlameGeo.clone().scale(0.016, 0.034, 0.016).translate(p[0], p[1] + 0.03, p[2]));
      const merged = parts.length ? mergeGeometries(parts, false) : null;
      for (const g of parts) g.dispose();
      if (merged) {
        const candles = new Mesh(merged, flameMat);
        candles.name = 'palast_kerzen';
        candles.userData.noOutline = true;
        candles.castShadow = false;
        candles.receiveShadow = false;
        o.add(candles);
      }
      o.traverse((c) => { c.castShadow = false; });
      halo.visible = true;
    });
  }
  return { blockers, glows };
}

/** Alle Figuren-Kennungen beider Fassungen (Prüfungen, Werft) */
export const ALL_FIG_PROPS: readonly string[] = FIGUREHEAD_IDS.flatMap((f) => [figPropId(f, false), figPropId(f, true)]);
