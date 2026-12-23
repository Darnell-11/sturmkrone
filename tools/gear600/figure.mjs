// Hilfen für die Aufbereitung und Sitzprüfung der Socket-Ausrüstung (6.0): liest Netze der Hero-Figuren (nur lesen – die Dateien sind geschützt)
// in Bindungs-Lage (Meter, +Y oben, +Z vorn, +X links der Figur; die Dateien selbst schauen nach −Z und werden beim Lesen gedreht) samt Gelenk-Orten.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';

export const HERO = 'public/assets/characters/hero495/';
let ioP = null;
export async function io() {
  return (ioP ??= (async () => new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule(),
  }))());
}

/** 4×4 (spaltenweise) mal Punkt */
export const apply = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
export function invert(m) {
  const [a, b, c, , d, e, f, , g, h, i, , tx, ty, tz] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C, k = 1 / det;
  const r = [A * k, -(b * i - c * h) * k, (b * f - c * e) * k, 0, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, 0, C * k, -(a * h - b * g) * k, (a * e - b * d) * k, 0, 0, 0, 0, 1];
  r[12] = -(r[0] * tx + r[4] * ty + r[8] * tz); r[13] = -(r[1] * tx + r[5] * ty + r[9] * tz); r[14] = -(r[2] * tx + r[6] * ty + r[10] * tz);
  return r;
}

/** Netze einer Datei: Punkte je Teil in Bindungs-Lage, Dreiecke, Gewichte; dazu Gelenk-Orte (aus den Umkehr-Matrizen) */
export async function loadFigure(file) {
  const doc = await (await io()).read(file);
  const root = doc.getRoot();
  const joints = {};
  const parts = [];
  for (const n of root.listNodes()) {
    const mesh = n.getMesh();
    if (!mesh) continue;
    const skin = n.getSkin();
    let jn = [], ib = [];
    if (skin) {
      jn = skin.listJoints().map((j) => j.getName());
      const ibm = skin.getInverseBindMatrices().getArray();
      ib = jn.map((_, k) => [...ibm.slice(k * 16, k * 16 + 16)]);
      jn.forEach((name, k) => { const m = invert([...ibm.slice(k * 16, k * 16 + 16)]); joints[name] ??= [-m[12], m[13], -m[14]]; });
    }
    for (const p of mesh.listPrimitives()) {
      const P = p.getAttribute('POSITION'), N = P.getCount(), e = [0, 0, 0];
      const pos = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) { P.getElement(i, e); pos[i * 3] = -e[0]; pos[i * 3 + 1] = e[1]; pos[i * 3 + 2] = -e[2]; }
      const J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0');
      parts.push({ name: p.getMaterial()?.getName() ?? '', mesh: mesh.getName(), pos, idx: Uint32Array.from(p.getIndices().getArray()), jn, ibm: ib,
        ji: J ? Array.from({ length: N }, (_, i) => J.getElement(i, [0, 0, 0, 0])) : null, jw: W ? Array.from({ length: N }, (_, i) => W.getElement(i, [0, 0, 0, 0])) : null });
    }
  }
  return { joints, parts };
}

export function bounds(pos, test = () => true) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < pos.length; i += 3) { if (!test(pos[i], pos[i + 1], pos[i + 2])) continue; for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], pos[i + c]); hi[c] = Math.max(hi[c], pos[i + c]); } }
  return { lo, hi };
}
