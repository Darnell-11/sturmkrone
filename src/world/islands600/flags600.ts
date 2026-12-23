// Inseln 6.0 – Mastflaggen der Inseln: dasselbe Tuch wie auf den Schiffen (gleiches Programm, geteilte Texturen). Alle Flaggen einer Farbe teilen ein
// Material und EINEN Windsatz; in den Wind dreht sich das ganze Tuch um seinen Mast.
import { Mesh, type BufferGeometry, type Material, type MeshDepthMaterial, type MeshStandardMaterial } from 'three';
import { FACTIONS, type FactionId } from '../../data/factions';
import { markShared } from '../../render/dispose';
import { clothGeometry, clothMaterial, clothTextures, makeClothUniforms, type FlagSpec } from '../../render/flagCloth';

const L = 4.2, H = 2.6;
const U = makeClothUniforms(L, H);
let geo: BufferGeometry | null = null;
const mats = new Map<string, MeshStandardMaterial>();

function matOf(spec: FlagSpec): MeshStandardMaterial {
  const key = `${spec.flag}|${spec.color}|${spec.power ?? ''}|${spec.crestId ?? ''}`;
  let m = mats.get(key);
  if (!m) { m = markShared(clothMaterial(clothTextures(spec), U)); mats.set(key, m); }
  return m;
}
const specOf = (fid: FactionId | null): FlagSpec => (fid ? { flag: 'anker', color: FACTIONS[fid].fort.cloth, power: fid } : { flag: 'totenkopf', color: '#1C1A1E' });

/** Schatten ohne Ausstanzen: Fransen sieht man im Schatten nicht, und das Tuch bleibt beim Schattenprogramm der übrigen Tücher */
const plainShadow = (_r: unknown, _o: unknown, _c: unknown, _s: unknown, _g: unknown, depth: Material) => { depth.alphaTest = 0; (depth as MeshDepthMaterial).map = null; };

/** Flagge am Mast (Ursprung = Oberkante am Mast); `userData.mastFlag` lässt die Welt sie beim Besitzerwechsel umfärben */
export function mastFlag(fid: FactionId | null, k = 1): Mesh {
  if (!geo) { geo = clothGeometry({ len: L, height: H, taper: 0.12, swallow: 0.1, segsX: 24, segsY: 14 }); geo.translate(0.1, -H * 0.5 - 0.1, 0); markShared(geo); }
  const m = new Mesh(geo, matOf(specOf(fid)));
  m.scale.setScalar(k);
  m.name = 'insel:flagge'; m.userData.noOutline = true; m.userData.mastFlag = fid; m.castShadow = true; m.onBeforeShadow = plainShadow;
  return m;
}
/** Besitzerwechsel: Tuch der neuen Macht (oder die eigene Flagge des Spielers) aufziehen; `null` = Farbe des Gründers */
export function hoist(m: Mesh, fid: FactionId | null, own: FlagSpec | null = null) {
  m.material = matOf(own ?? specOf(fid ?? (m.userData.mastFlag as FactionId | null)));
}

const live = new Set<Mesh>();
/** Flaggen einer Insel wehen lassen bzw. abmelden (`commitIsland`/`disposeIsland`) */
export function flyFlags(list: readonly Mesh[], on: boolean) { for (const m of list) if (on) live.add(m); else live.delete(m); }

let ph = 0;
/** Je Bild: Wind für alle Inselflaggen (`windDir` = Richtung, in die der Wind weht) */
export function updateMastFlags(dt: number, windDir: number, wind: number) {
  const k = 0.18 + Math.min(1, wind * 0.95) * 0.82;
  U.uFK.value += (k - U.uFK.value) * Math.min(1, dt * 1.6);
  ph += dt * (0.8 + 7.8 * U.uFK.value);
  U.uFPh.value = ph;
  // das Tuch liegt entlang +x: mit dieser Drehung zeigt es dorthin, wohin der Wind weht; im Shader nur noch das Schwojen
  U.uFAng.value = Math.sin(ph * 0.23) * 0.16 * (1.2 - U.uFK.value);
  for (const m of live) m.rotation.y = windDir - Math.PI / 2;
}
