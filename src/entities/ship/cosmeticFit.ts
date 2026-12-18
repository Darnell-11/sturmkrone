// 4.9.8c-6: Endgame-Kosmetik an den Gold-Master-Schiffen – Galionsfigur am gemessenen Sitz (`figurehead_seats.json`, 7 × 7 geprüft von
// tools/ships/figurehead_seats.mjs), die drei Effekt-Träger an ihren Plätzen (`cosmetic_mounts.json`, 7 × 3 geprüft von
// tools/ships/cosmetic_mounts.mjs) und der Speicherplan dafür.
//
// Single-Active-Cosmetic-Budget: ein Schiff fordert nur an, was es zeigt (ausgerüstete Figur in EINER Fassung, die Träger nur mit Effekt,
// Palast-Möbel nur am eigenen Schiff). Passt ein Stück nicht mehr unter den Deckel des Schiffs-Pools, nimmt der Plan die kleinere Fassung
// (`_high` auch unter Kino Ultra), sonst lässt er es weg – Vorrang: Figur > Träger > Palast. Was kein Schiff mehr hält, entsorgt der Prop-Satz
// sofort (shipProps.ts), beim Wechsel liegt also nie die alte und die neue Figur zugleich im Grafikspeicher.
import { BufferGeometry, Group, type Material, Mesh, Object3D } from 'three';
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
import { gmBudget, ensureGmProps } from './goldMasterModel';
import { BASE_PROP_IDS, CANNON_PROP, propBytesOf, type ShipPropSet } from './shipProps';

type V3 = [number, number, number];
interface SeatRow { y: number; z: number; tilt: number; scale: number }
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
  /** ausgeblendete Bug-Volute (bleibt aus, auch bei Nah/Fern-Wechsel und Werft-Vorschau) */
  volutes: Mesh[];
}

/** Bug-Volute des Modells (dunkle Schnecke, auch die Gold-Fassung der Rumpf-Stufe 5) */
const VOLUTE = new Set(['volute', 'evo_gold_volute']);

/**
 * Figur und Träger aufstellen (bzw. vormerken, solange ihr Modell lädt) und ihre Modelle anfordern. Die Träger-Hindernisse stehen sofort
 * (`F.blockers`), damit Laufwege nicht springen, wenn das Modell nachkommt.
 */
export function fitCosmetics(F: GmFitout, klasse: string, look: Pick<ShipLook, 'fig' | 'figGold' | 'fx'>, hero: boolean, core: readonly string[], group: Group, near: readonly Object3D[]): ShipCosmetic {
  const plan = planCosmetics(klasse, look, hero, core, F.props);
  const out: ShipCosmetic = { plan, fig: null, eyes: [], maw: null, carriers: [], tips: [], volutes: [] };
  const req = [...core, ...(plan.figProp ? [plan.figProp] : []), ...plan.carriers, ...plan.palace];
  if (req.length) void ensureGmProps(klasse, req, plan.forceHigh);
  // Galionsfigur: Platte bündig am Knie, Volute aus (erst, wenn die Figur wirklich steht)
  const seat = plan.fig ? figureSeat(klasse, plan.fig) : null;
  if (plan.figProp && seat) {
    for (const o of near) {
      const m = o as Mesh;
      if (m.isMesh && VOLUTE.has(m.userData.gm as string)) out.volutes.push(m);
    }
    const figProp = plan.figProp;
    cloneOrLater(F, figProp, (o) => {
      o.position.set(0, seat.y, seat.z);
      o.rotation.set(seat.tilt, 0, 0);
      o.scale.setScalar(seat.scale);
      o.traverse((c) => { c.userData.noOutline = true; });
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
      cloneOrLater(F, id, (o) => {
        o.position.set(m.p[0], m.p[1], m.p[2]);
        o.rotation.set(0, m.yaw, 0);
        o.scale.setScalar(m.s);
        ownProp(F, group, o);
        const info = F.props.info.get(id);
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
