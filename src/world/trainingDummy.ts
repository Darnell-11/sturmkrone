// Update 6.0 · Übungspuppe: Strohsack am Kreuzpfahl mit Tauwicklung, vernähtem Gesicht, bemalter Zielscheibe, Fassreifen-Schulter und altem Helm.
// Eine Bauform für alle Puppen (Geometrie je Werkstoff einmal verschmolzen), nur vorhandene `toon`-Materialien – kein neues Shader-Programm.
import { BoxGeometry, ConeGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, SphereGeometry, TorusGeometry, Vector2, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { markShared } from '../render/dispose';
import { toon } from '../render/toon';

const COLOR = { holz: 0x6f4a2a, sack: 0xc9a878, naht: 0x5a3a22, tau: 0xa9834c, stroh: 0xd9b458, rot: 0x9c2f26, weiss: 0xe9dcc0, eisen: 0x6d747c } as const;
type Part = keyof typeof COLOR;

/** fester kleiner Zufall: jede Puppe sieht gleich gebaut, aber nicht gedrechselt aus */
const rnd = (i: number) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/** Stoffsack: gedrehtes Profil mit Falten und Beulen */
function sack(profile: [number, number][], seg: number, lump: number, seed: number): BufferGeometry {
  const g = new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), seg), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const k = 1 + lump * (0.55 * Math.sin(a * 5 + y * 7 + seed) + 0.45 * Math.sin(a * 11 - y * 13 + seed * 2.3));
    p.setXYZ(i, x * k, y, z * k * 0.9);
  }
  g.computeVertexNormals();
  return g;
}
const at = (g: BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): BufferGeometry => { if (rz) g.rotateZ(rz); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); return g.translate(x, y, z); };
/** Strohbüschel: Halme als schmale Kegel um eine Achse */
function straw(out: BufferGeometry[], x: number, y: number, z: number, dir: 'auf' | 'links' | 'rechts' | 'ab', n: number, len: number, seed: number) {
  const tilt = dir === 'auf' ? 0 : dir === 'ab' ? Math.PI : dir === 'links' ? Math.PI / 2 : -Math.PI / 2;
  for (let i = 0; i < n; i++) {
    const l = len * (0.65 + rnd(seed + i) * 0.6), g = new ConeGeometry(0.011, l, 4, 1, true);
    g.translate(0, l / 2, 0); g.rotateX((rnd(seed + i * 3.1) - 0.5) * 1.1); g.rotateZ((rnd(seed + i * 5.7) - 0.5) * 1.1);
    out.push(at(g, x, y, z, 0, 0, tilt));
  }
}

let built: [Part, BufferGeometry][] | null = null;
function build(): [Part, BufferGeometry][] {
  if (built) return built;
  const b: Record<Part, BufferGeometry[]> = { holz: [], sack: [], naht: [], tau: [], stroh: [], rot: [], weiss: [], eisen: [] };
  // Gestell: Pfahl, Querholz, Fußkreuz mit Streben
  b.holz.push(at(new CylinderGeometry(0.07, 0.085, 2.0, 10), 0, 1.0, 0), at(new CylinderGeometry(0.05, 0.058, 1.36, 9), 0, 1.47, 0, 0, 0, Math.PI / 2));
  b.holz.push(at(new BoxGeometry(1.0, 0.09, 0.14), 0, 0.045, 0), at(new BoxGeometry(0.14, 0.09, 1.0), 0, 0.05, 0));
  for (let i = 0; i < 4; i++) b.holz.push(at(new BoxGeometry(0.06, 0.5, 0.06), 0, 0, 0, 0, 0, 0.72).translate(0.2, 0.24, 0).rotateY(i * Math.PI / 2));
  // Rumpf, Arme, Kopf
  b.sack.push(sack([[0.02, 0.72], [0.2, 0.735], [0.3, 0.82], [0.33, 0.96], [0.315, 1.12], [0.335, 1.28], [0.35, 1.42], [0.29, 1.56], [0.17, 1.63], [0.09, 1.66]], 22, 0.028, 1.2));
  for (const s of [-1, 1]) b.sack.push(at(sack([[0.06, 0], [0.11, 0.03], [0.125, 0.14], [0.105, 0.27], [0.055, 0.31]], 12, 0.04, s), s * 0.28, 1.47, 0, 0, 0, -s * Math.PI / 2));
  b.sack.push(sack([[0.07, 1.64], [0.11, 1.68], [0.185, 1.74], [0.215, 1.85], [0.195, 1.97], [0.12, 2.05], [0.02, 2.075]], 18, 0.022, 3.4));
  // Tau: Halsbund, Gürtel, Brustkreuz, Handgelenke, Kreuzbund am Pfahl
  const ring = (r: number, y: number, t = 0.017) => at(new TorusGeometry(r, t, 6, 20).scale(1, 0.9, 1), 0, y, 0, Math.PI / 2);
  b.tau.push(ring(0.1, 1.655, 0.022), ring(0.102, 1.685), ring(0.326, 1.045), ring(0.328, 1.075), ring(0.324, 1.105), ring(0.09, 0.66), ring(0.092, 0.63), ring(0.09, 0.6));
  for (const s of [-1, 1]) for (const d of [0, 0.03]) b.tau.push(at(new TorusGeometry(0.066, 0.014, 6, 14), s * (0.585 + d), 1.47, 0, 0, Math.PI / 2));
  // Stroh quillt aus Hals, Armen und Saum
  for (const s of [-1, 1] as const) straw(b.stroh, s * 0.6, 1.47, 0, s < 0 ? 'links' : 'rechts', 13, 0.17, 20 + s);
  straw(b.stroh, 0, 0.75, 0, 'ab', 16, 0.17, 50); straw(b.stroh, 0, 1.6, 0.05, 'auf', 8, 0.12, 80);
  // Gesicht: Kreuzstiche als Augen, schiefer genähter Mund
  for (const s of [-1, 1]) for (const r of [0.8, -0.8]) b.naht.push(at(new BoxGeometry(0.075, 0.015, 0.02), s * 0.075, 1.885, 0.192, 0, 0, r));
  b.naht.push(at(new BoxGeometry(0.15, 0.013, 0.02), 0, 1.785, 0.187, 0, 0, 0.06));
  for (let i = 0; i < 5; i++) b.naht.push(at(new BoxGeometry(0.013, 0.045, 0.02), -0.06 + i * 0.03, 1.785 - (i - 2) * 0.002, 0.19));
  for (let i = 0; i < 6; i++) b.naht.push(at(new BoxGeometry(0.05, 0.012, 0.018), -0.2, 1.16 + i * 0.055, 0.235, 0, -0.65));
  // Zielscheibe auf der Brust
  const disc = (r: number, z: number) => at(new CylinderGeometry(r, r, 0.012, 26), 0.03, 1.3, z, Math.PI / 2);
  b.weiss.push(disc(0.165, 0.308), disc(0.082, 0.318)); b.rot.push(disc(0.125, 0.313), disc(0.036, 0.324));
  // alter Eisenhut mit Krempe, Fassreifen über der linken Schulter
  b.eisen.push(at(new LatheGeometry([[0.29, 0], [0.295, 0.015], [0.2, 0.03], [0.198, 0.05], [0.185, 0.12], [0.13, 0.19], [0.02, 0.22]].map(([r, y]) => new Vector2(r, y)), 22), 0, 1.955, -0.01, -0.1, 0, 0.09));
  b.eisen.push(at(new TorusGeometry(0.21, 0.014, 5, 22), -0.3, 1.52, 0, 0.35, Math.PI / 2 - 0.35), at(new SphereGeometry(0.024, 8, 6), 0.02, 2.18, -0.02));
  built = (Object.keys(b) as Part[]).map((k) => [k, markShared(mergeGeometries(b[k].map((g) => (g.index ? g.toNonIndexed() : g)), false)!)]);
  return built;
}

/** Fertige Puppe (Fuß bei y = 0, Blick nach +z) */
export function buildTrainingDummy(): Group {
  const g = new Group();
  for (const [k, geo] of build()) { const m = new Mesh(geo, toon(k === 'eisen' ? { color: COLOR[k], spec: 0.8 } : COLOR[k])); m.castShadow = true; g.add(m); }
  return g;
}
