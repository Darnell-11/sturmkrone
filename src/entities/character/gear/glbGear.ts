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
import { BufferAttribute, BufferGeometry, Mesh, SkinnedMesh, Vector3, type Material } from 'three';
import type { SkullBox } from '../vroid';
import { HAT_RELAX,  } from '../hatFit';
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

const mappedGeo = new WeakMap<object, Map<string, BufferGeometry>>();



/**
 * 4.6G.3: Schädel der männlichen Grundfigur (Kopfraum, gemessen mit `VroidBase.skullBox`), an der alle Kopf-Modelle gebaut sind, und die
 * Ruhelage ihres Kopfknochens (Netzraum). Frisuren und Helme am Kopfknochen werden starr dorthin übertragen.
 */
export const MALE_SKULL: SkullBox & { head: [number, number, number] } = { hx: 0.0908, zf: -0.1058, zb: 0.1029, top: 0.2042, head: [0.0005, 1.5454, -0.0063] };

/**
 * 4.6G.3: Modelle am Kopfknochen (Frisur, Helm) starr auf eine andere Grundfigur übertragen: relativ zum Kopfknochen, je Achse mit dem
 * Schädelverhältnis (Breite, Höhe, Tiefe) und der Schädelmitte – statt über die stückweise Körper-Abbildung, die das Haar am Hals stauchte
 * und um 1,4 cm nach vorn schob (kahle Stelle am Hinterkopf der weiblichen Figur). Normalen werden mitgedreht.
 */
export function adaptHead(base: object, key: string, src: BufferGeometry, body: SkinnedMesh, bone: string, box: SkullBox, relax = false): BufferGeometry {
  let m = mappedGeo.get(base);
  if (!m) { m = new Map(); mappedGeo.set(base, m); }
  const k = `${key}|head${relax ? '|relax' : ''}`;
  const hit = m.get(k);
  if (hit) return hit;
  const sk = body.skeleton;
  const i = Math.max(0, sk.bones.findIndex((b) => b.name === bone));
  const e = sk.boneInverses[i].clone().invert().elements;
  const hx = e[12], hy = e[13], hz = e[14];
  const M = MALE_SKULL;
  const sx = box.hx / M.hx, sy = box.top / M.top, sz = (box.zb - box.zf) / (M.zb - M.zf);
  const mc = (M.zb + M.zf) / 2, tc = (box.zb + box.zf) / 2;
  const same = !relax && Math.abs(sx - 1) < 0.003 && Math.abs(sy - 1) < 0.003 && Math.abs(sz - 1) < 0.003 && Math.abs(mc - tc) < 0.001 && Math.hypot(hx - M.head[0], hy - M.head[1], hz - M.head[2]) < 0.001;
  let out = src;
  if (!same) {
    const p = src.attributes.position, n = src.attributes.normal;
    const pos = new Float32Array(p.count * 3), nor = n ? new Float32Array(n.count * 3) : null;
    // 4.6H: Hüte und Helme aus Modellen sitzen wie die Standard-Hüte entspannter: 0,8 cm höher, Kranz 3,5 % weiter (um die Schädelachse)
    const lift = relax ? HAT_RELAX.lift : 0, wid = relax ? HAT_RELAX.widen : 1;
    const ex = sx * wid, ez = sz * wid;
    for (let v = 0; v < p.count; v++) {
      const x = p.getX(v) - M.head[0], y = p.getY(v) - M.head[1], z = p.getZ(v) - M.head[2];
      pos[v * 3] = x * ex + hx; pos[v * 3 + 1] = y * sy + lift + hy; pos[v * 3 + 2] = (z - mc) * ez + tc + hz;
      if (n && nor) {
        const nx = n.getX(v) / ex, ny = n.getY(v) / sy, nz = n.getZ(v) / ez, l = Math.hypot(nx, ny, nz) || 1;
        nor[v * 3] = nx / l; nor[v * 3 + 1] = ny / l; nor[v * 3 + 2] = nz / l;
      }
    }
    out = new BufferGeometry();
    out.setAttribute('position', new BufferAttribute(pos, 3));
    if (nor) out.setAttribute('normal', new BufferAttribute(nor, 3));
    if (src.attributes.uv) out.setAttribute('uv', src.attributes.uv);
    out.setIndex(src.index);
    out.computeBoundingSphere();
    markShared(out);
  }
  m.set(k, out);
  return out;
}






void Vector3;
