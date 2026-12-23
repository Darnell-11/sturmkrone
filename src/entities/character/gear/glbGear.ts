// Ausrüstung aus echten Modellen (Blender → .glb in public/models/gear/, Werkzeuge in tools/blender/).
//
// Ein Modell besteht aus Netzen, deren Materialname die Rolle ist (main, trim, leather, steel, gold, dark, cloth, skin). Das Spiel
// ersetzt jede Rolle durch eine Oberfläche und Farbe aus der Ausrüstungsdefinition (data/equipment.ts, Teil „glb“).
//
// Zwei Arten, ein Modell am Körper zu befestigen:
// - „skinned“: das Modell ist in der Ruhehaltung der Grundfigur modelliert (Meter, wie base_male.glb). Beim Laden übernimmt jeder
//   Punkt die Skelett-Gewichte der nächsten Hautpunkte – Stiefel, Hose und Rock biegen sich mit den Beinen.
// - „bone“: alle Punkte hängen an einem Knochen (Hut am Kopf, Haare am Kopf).
// - Waffen („held“) sind starre Gruppen im Raum der Handhalterung: Griff am Ursprung, Klinge entlang +Y.
import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three';
import { preload } from '../../../core/preload';
import { markShared, releaseOwned } from '../../../render/dispose';


/** Ein geladenes Modell: je Rolle eine Geometrie (Lage, Normale, UV) */
export interface GlbModel { name: string; roles: Map<string, BufferGeometry> }

const BASE = `${import.meta.env.BASE_URL}models/gear/`;
const MODELS = `${import.meta.env.BASE_URL}models/`;
/** Alle Modelle, die das Spiel kennt (Dateiname ohne .glb) */
export const GLB_MODELS = ['stulpenstiefel', 'stoffhose', 'stoffhose_stiefel', 'gehrock', 'dreispitz', 'entermesser', 'parierdolch', 'sandalen',
  'helm_ritter2', 'helm_drache2', 'helm_kabuto2', 'helm_krone2', 'helm_kapuze2', 'helm_engel2', 'helm_hoerner2', 'schulter_lamellen2', 'schulter_drache3', 'schulter_fluegel3',
  'w_saebel', 'w_katana', 'w_zweihaender', 'w_kurzklinge', 'w_faust_leder', 'w_faust_stahl', 'w_faust_dorn', 'w_fokus', 'w_muskete',
  // 4.93B-1: Hüftscheide des Säbels (tools/blender/build_scheide.py) – Säbel-Kit, lädt nur auf Abruf
  'w_saebel_scheide',
  // Raid-Endbosse (public/models/bosses/, tools/blender/build_bosse.py)
  'bosses/blackwood_head', 'bosses/blackwood_saebel', 'bosses/blackwood_pistole', 'bosses/vanderberg_head', 'bosses/vanderberg_hellebarde', 'bosses/eisenstein_head',
  'bosses/eisenstein_zweihaender', 'bosses/devalois_head', 'bosses/devalois_rapier', 'bosses/kurogane_head', 'bosses/kurogane_katana', 'bosses/kurogane_wakizashi',
  'bosses/valken_head', 'bosses/valken_kanone'];

const models = new Map<string, GlbModel>();

/**
 * 4.9.8b-MemOpt: Rüstungs-, Kleidungs- und Boss-Modelle (18 Teile aus `models/gear/` ohne `w_`, 14 aus `models/bosses/`, zusammen 0,73 MB) laden
 * nur noch auf Abruf über `streamGearModels` – vorher kamen sie vor dem Hauptmenü bzw. im Welt-Ladebildschirm, obwohl seit 4.9.5 keine Figur sie
 * mehr trug (ihr einziger Nutzer war der entfernte VRoid-Pfad). Sichtbare Rüstungen (4.9.8c) und Boss-Auftritte (4.9.9b) holen sie beim Anlegen
 * bzw. Erscheinen; die Dateien bleiben im Repo.
 */
export const ON_DEMAND_MODELS: readonly string[] = GLB_MODELS.filter((n) => n.startsWith('bosses/') || !n.startsWith('w_'));
/**
 * 4.93B-1: Modelle des Säbel-Kits – 0 Bytes vor dem Hauptmenü; sie laden auf Abruf (Klassenwahl Säbel bzw. Sichtkontakt zu einem
 * Säbel-Mitspieler) über den AssetStreamingPool und werden beim Klassenwechsel wieder freigegeben. Der Säbel selbst (w_saebel, Entermesser,
 * Parierdolch) bleibt Teil der allgemeinen Ausrüstung: Gegner, Offiziere und die Vorwärm-Stufe tragen ihn.
 */
export const SABRE_KIT_MODELS: readonly string[] = ['w_saebel_scheide'];
/** Modelle, die der Start bis zum Hauptmenü braucht */
export const START_MODELS: readonly string[] = GLB_MODELS.filter((n) => !ON_DEMAND_MODELS.includes(n) && !SABRE_KIT_MODELS.includes(n));

/** Ein Modell laden und nach Rollen zusammenfassen (Rollen-Geometrien geteilt); gibt seine Rollen zurück */
async function loadOneGear(name: string): Promise<GlbModel> {
  const g = await preload.loadGltf(name.startsWith('bosses/') ? `${MODELS}${name}.glb` : `${BASE}${name}.glb`);
  const by = new Map<string, BufferGeometry[]>();
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const role = ((Array.isArray(m.material) ? m.material[0] : m.material) as Material).name.replace(/\.\d+$/, '') || 'main';
    const geo = m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    const l = by.get(role);
    if (l) l.push(geo); else by.set(role, [geo]);
  });
  const roles = new Map<string, BufferGeometry>();
  for (const [role, list] of by) {
    const geo = list.length === 1 ? list[0] : mergeList(list);
    roles.set(role, markShared(geo));
  }
  const model = { name, roles };
  models.set(name, model);
  return model;
}

/** Modelle vorab laden (beim Start, über die zentrale Pipeline); fehlende Dateien werden übersprungen */
export async function loadGearModels(names: readonly string[] = START_MODELS): Promise<void> {
  await Promise.all(names.map(async (name) => {
    try {
      await loadOneGear(name);
    } catch (e) {
      // Modell fehlt oder ist defekt: Figuren ohne dieses Teil weiterspielen
      console.warn(`Ausrüstungsmodell ${name} nicht geladen`, e);
    }
  }));
}

/**
 * 4.93A-Fix: Modelle auf Abruf über den AssetStreamingPool (gleichzeitige Anfragen laden einmal). Festgehalten (`pin`): Figuren tragen die
 * Teile dauerhaft (Beute-Sets der Bosse), eine Entsorgung beim Szenenwechsel würde sichtbare Teile abreißen.
 */
export async function streamGearModels(names: readonly string[], scope: string, pin = true): Promise<void> {
  const { assetPool, geometryBytes } = await import('../../../core/assetStreamingPool');
  // 4.93B-1: nicht festgehaltene Modelle (Säbel-Kit) sind auch dann ein Treffer, wenn sie schon da sind – der Bereich kommt dazu, damit
  // `leaveScope` sie erst freigibt, wenn KEIN Bereich sie mehr braucht
  await Promise.all(names.map((name) => (pin && models.has(name) ? Promise.resolve() : assetPool.get(`gear:${name}`, () => loadOneGear(name), {
    scope, pin,
    bytes: (m) => { let b = 0; for (const geo of m.roles.values()) b += geometryBytes(geo as never); return b; },
    dispose: pin ? undefined : (m) => { if (models.get(name) === m) models.delete(name); releaseOwned({ geos: [...m.roles.values()] }); },
  }).then(() => {}, (e) => { console.warn(`Ausrüstungsmodell ${name} nicht geladen`, e); }))));
}

function mergeList(list: BufferGeometry[]): BufferGeometry {
  let n = 0, ni = 0;
  for (const g of list) { n += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = new Uint32Array(ni);
  let o = 0, io = 0;
  for (const g of list) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.getX(i) + o; else for (let i = 0; i < c; i++) idx[io++] = o + i;
    o += c;
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(pos, 3));
  out.setAttribute('normal', new BufferAttribute(nor, 3));
  out.setAttribute('uv', new BufferAttribute(uv, 2));
  out.setIndex(new BufferAttribute(idx, 1));
  return out;
}

export const glbModel = (name: string) => models.get(name) ?? null;
