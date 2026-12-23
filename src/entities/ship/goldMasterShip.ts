// 4.9.8c-2: Gold-Master-Rumpf in ein Schiffsmodell stellen (aus dem geladenen Modell, goldMasterModel.ts). Ersetzt Rumpf, Decks, Kastelle,
// Reling, Galerien, Bug, Beschläge und Unterdeck des prozeduralen Baus vollständig; Masten, Segel, Takelage, Kanonen, Laternen, Flaggen und Möbel setzt
// weiter `buildShipSteps` – an die Punkte des Gold-Master-Layouts (data/shipGoldMaster.ts).
import { Group, type Material, Mesh, type Object3D } from 'three';
import type { ShipLook } from '../../data/ships';
import { cloneToon } from '../../render/toon';
import { cabinWindow } from '../../render/lampMaterials';
import { evoNodeLook, evoNodeOn } from '../../data/shipEvoLook';
import { GM_ZONE, paintKey, paintedGeometry, zoneTints, type GoldMasterAsset } from './goldMasterModel';

/** Ab dieser Entfernung (m, Kamera → Schiffsmitte) zeigt das Schiff den Fern-Rumpf; zurück unter `GM_LOD.near` */
export const GM_LOD = { far: 140, near: 132 } as const;
/** Öffnungswinkel der Pfortendeckel (Drehung um die Längsachse im Scharnier, nach außen) */
export const GM_LID_OPEN = (96 * Math.PI) / 180;

export interface GmPlaced {
  /** Rumpf (Holz des Körpers): verkohlt bei Ultimates (`Ship.char`) */
  hull: Mesh;
  /** Deck-Material dieses Schiffs (Kopie: Nässe und Verkohlen je Schiff) */
  deckMat: Material;
  /** ein Deck-Netz des Körpers (Platzhalter für `deck` im Modell) */
  deckMesh: Mesh;
  /** Achterdeck über der Kajüte (gehört zu `cabinRoof`) */
  roof: Mesh[];
  /** Unterdeck (innen: wirft keinen Schatten) */
  interior: Mesh[];
  /** Fern-Rumpf (> `GM_LOD.far`) und alles, was er ersetzt */
  far: Mesh[];
  near: Object3D[];
  /** Pfortendeckel je Seite (+1 = +x, −1 = −x) und Pforten-Index: Gruppe im Scharnier */
  lids: Map<string, Group>;
  /** Relingtore an der Pforte der Gangway (+x/−x) */
  gates: { m: Mesh; x: number; z: number }[];
  /** Glasscheiben (leuchten nachts warm, von innen unsichtbar) */
  panes: Mesh[];
  /** alle Netze (dürfen nie verschmolzen werden: geteilte Puffer) */
  keep: Mesh[];
  /** 4.9.8c-3: Eisen-Material (Nägel der Flickbretter) */
  iron: Material;
  /** 4.9.8c-3: Schwengel der Lenzpumpe (Gruppe im Drehpunkt, Drehung um x) */
  pumpLever: Group | null;
  /** 4.9.8c-5: alle Pumpen-Schwengel (Knoten `pumpe_hebel`, `pumpe_hebel2`), Reihenfolge wie `damagePoints.pumps` */
  pumpLevers: Group[];
  /** 4.9.8c-3: Werkzeug für die Hand (Hammer, Eimer): Netz-Vorlagen, nicht in der Schiffsgruppe; Ursprung im Griff */
  tools: Map<string, Mesh[]>;
  /** 4.9.8c-7: Blender-Masten je Mast (leer bei älteren Modellen ohne Mast-Knoten) */
  masts: GmMastParts[];
}

export const lidKey = (side: number, i: number) => `${side > 0 ? 'p' : 'n'}${i}`;

/**
 * Gold-Master-Knoten als Netze in `group` stellen. Farben aus dem Aussehen (`zoneTints`), Geometrien und Materialien geteilt (`markShared`),
 * nur das Deck-Material ist eine eigene Kopie.
 */
/** 4.9.8c-7: Mast-Knoten aus Blender (`gmship_rig.py`) je Mast: fest im Schiff (`low`), am fallenden Mastteil (`up`), dazu ihre Fern-Fassungen */
export interface GmMastParts { low: Mesh[]; up: Mesh[]; farLow: Mesh[]; farUp: Mesh[] }
const MAST_NODE = /^mast(\d)_(unten|oben|topp|royal|fern_unten|fern_oben|fern_royal)$/;
const CROWN_NODE = /^evo_gold_krone(\d)(r?)$/;

/**
 * `royals`: Segel-Stufe mit Royals (Royal-Pfahl, Royal-Rah und die hohe Krone statt Flaggenknopf auf der kurzen Bramstenge).
 * Mast-Teile liegen im Schiffsraum (Ursprung 0, Fall schon eingerechnet) und hängen erst im `buildShip` an Rumpf bzw. Mastgruppe.
 */
export function placeGoldMaster(a: GoldMasterAsset, look: ShipLook, hullTier: number, group: Group, winMat: Material, royals = false): GmPlaced {
  const key = paintKey(look, hullTier), tints = zoneTints(look, hullTier);
  const deckMat = cloneToon(a.mats.gm_deck);
  const keep: Mesh[] = [];
  // 4.9.8c-4: Ausbau-Teile (`evo_*`) nur auf ihren Stufen, mit eigenen Zonenfarben (eigener Anstrich-Schlüssel je Knoten und Stufe)
  const nodePaint = new Map<string, { key: string; tints: Float32Array; metal: boolean }>();
  const paintOf = (name: string) => {
    if (!name.startsWith('evo_')) return null;
    let p = nodePaint.get(name);
    if (!p) {
      const lk = evoNodeLook(name, hullTier);
      const t = tints.slice();
      for (const [zn, rgb] of Object.entries(lk.zones)) if (rgb) t.set(rgb, GM_ZONE[zn as keyof typeof GM_ZONE] * 3);
      p = { key: `${key}|${name}`, tints: t, metal: !!lk.metal };
      nodePaint.set(name, p);
    }
    return p;
  };
  const mk = (name: string, part: { geo: import('three').BufferGeometry; role: string }) => {
    const plain = part.role.startsWith('pa_');
    const np = paintOf(name);
    const mat = part.role === 'gm_deck' ? deckMat : np?.metal && part.role === 'gm_wood' ? a.mats.gm_gold : a.mats[part.role] ?? a.mats.gm_wood;
    const m = new Mesh(paintedGeometry(a, part.geo, np ? np.key : key, np ? np.tints : tints, plain), mat);
    m.name = `gm_${name}_${part.role}`;
    m.userData.gm = name;
    keep.push(m);
    return m;
  };
  let hull: Mesh | null = null, deckMesh: Mesh | null = null;
  const roof: Mesh[] = [], interior: Mesh[] = [], far: Mesh[] = [], near: Object3D[] = [], panes: Mesh[] = [];
  const lids = new Map<string, Group>();
  const gates: GmPlaced['gates'] = [];
  const pumpLevers: Group[] = [];
  const tools = new Map<string, Mesh[]>();
  const masts: GmMastParts[] = [];
  const mastOf = (i: number) => (masts[i] ??= { low: [], up: [], farLow: [], farUp: [] });
  for (const n of a.nodes.values()) {
    if (!evoNodeOn(n.name, hullTier)) continue;
    const mn = MAST_NODE.exec(n.name), cn = mn ? null : CROWN_NODE.exec(n.name);
    if (mn || cn) {
      const kind = mn ? mn[2] : 'krone';
      if ((kind === 'topp' && royals) || ((kind === 'royal' || kind === 'fern_royal') && !royals) || (cn && (cn[2] === 'r') !== royals)) continue;
      const mp = mastOf(Number((mn ?? cn)![1]));
      const list = kind === 'unten' ? mp.low : kind === 'fern_unten' ? mp.farLow : kind.startsWith('fern_') ? mp.farUp : mp.up;
      for (const p of n.parts) {
        const m = mk(n.name, p);
        m.position.copy(n.pos); m.quaternion.copy(n.quat);
        m.castShadow = true; m.receiveShadow = true;
        list.push(m);
        if (kind.startsWith('fern_')) { m.visible = false; far.push(m); } else near.push(m);
      }
      continue;
    }
    // 4.9.8c-3: Werkzeug für die Hand – Vorlagen (Ursprung im Griff), die Spielfigur hängt Kopien an ihre Hand
    const tool = /^werkzeug_(\w+)$/.exec(n.name);
    if (tool) {
      tools.set(tool[1], n.parts.map((p) => { const m = mk(n.name, p); m.castShadow = true; return m; }));
      continue;
    }
    const pl = /^pumpe_hebel(\d?)$/.exec(n.name);
    if (pl) {
      const g = new Group();
      g.name = `gm_${n.name}`;
      g.position.copy(n.pos); g.quaternion.copy(n.quat);
      for (const p of n.parts) g.add(mk(n.name, p));
      group.add(g);
      near.push(g);
      pumpLevers[pl[1] ? Number(pl[1]) - 1 : 0] = g;
      continue;
    }
    const lid = /^lid([RL])_(\d+)$/.exec(n.name);
    if (lid) {
      // Scharnier: Ursprung des Knotens; Blender-R liegt auf +x
      const g = new Group();
      g.name = `gm_${n.name}`;
      g.position.copy(n.pos); g.quaternion.copy(n.quat);
      for (const p of n.parts) g.add(mk(n.name, p));
      group.add(g);
      near.push(g);
      lids.set(lidKey(lid[1] === 'R' ? 1 : -1, Number(lid[2])), g);
      continue;
    }
    const holder: Object3D[] = [];
    for (const p of n.parts) {
      const m = mk(n.name, p);
      m.position.copy(n.pos); m.quaternion.copy(n.quat);
      group.add(m);
      holder.push(m);
      if (n.name === 'body') {
        if (p.role === 'gm_wood') hull = m;
        if (p.role === 'gm_deck') deckMesh = m;
      }
      if (n.name === 'dach') roof.push(m);
      else if (n.name === 'unterdeck') interior.push(m);
      else if (n.name === 'fern') far.push(m);
      else if (n.name === 'gate_R' || n.name === 'gate_L') gates.push({ m, x: n.pos.x, z: n.pos.z });
    }
    if (n.name !== 'fern') near.push(...holder);
  }
  for (const p of a.panes) {
    // 6.0: Fenster zeigen einen Innenraum (dasselbe Programm wie Glut und Rauch), nur waagerechtes Glas leuchtet als Fläche
    const m = new Mesh(p.geo, p.room ? cabinWindow : winMat);
    m.name = 'gm_glas';
    m.position.copy(p.center);
    m.userData.noOutline = true;
    m.castShadow = false; m.receiveShadow = false;
    group.add(m);
    panes.push(m);
    near.push(m);
    keep.push(m);
  }
  for (const m of far) m.visible = false;
  for (const m of interior) m.userData.gmInterior = true;
  if (!hull || !deckMesh) throw new Error('Gold-Master: Körper ohne Holz oder Deck');
  return { hull, deckMat, deckMesh, roof, interior, far, near, lids, gates, panes, keep, iron: a.mats.gm_iron, pumpLever: pumpLevers[0] ?? null, pumpLevers, tools, masts };
}
