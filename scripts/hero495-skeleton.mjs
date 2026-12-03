// Patch 4.9.5 – Skelett der beiden Hero-Grundfiguren als Daten (src/data/heroSkeleton.ts): Knochen, Eltern, Ruhelage (T, R, S).
// So steht jede Figur schon vor dem Hauptmenü mit Skelett, Sockets und Waffenhalterungen da – ohne ein Byte .glb.
// Aufruf: node scripts/hero495-skeleton.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const r5 = (v) => v.map((x) => Math.round(x * 1e6) / 1e6);
const out = {};
for (const sex of ['male', 'female']) {
  const doc = await io.read(join(root, 'public/assets/characters/hero495', `body_${sex}.glb`));
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  const list = [];
  const walk = (n, parent) => {
    if (n.getMesh()) return;                 // das Netz kommt nach dem Hauptmenü
    const i = list.length;
    list.push({ name: n.getName(), parent, t: r5(n.getTranslation()), r: r5(n.getRotation()), s: r5(n.getScale()) });
    for (const c of n.listChildren()) walk(c, i);
  };
  for (const n of scene.listChildren()) walk(n, -1);
  out[sex] = list;
  console.log(sex, list.length, list.map((b) => b.name).join(','));
}
const ts = `// Erzeugt von scripts/hero495-skeleton.mjs aus public/assets/characters/hero495/body_<sex>.glb – nicht von Hand ändern.
// Patch 4.9.5: Skelett der Hero-Grundfiguren (glTF-Raum: Gesicht nach −Z, Meter). parent = Index des Elternknotens (−1 = Wurzel).
export interface HeroJoint { name: string; parent: number; t: [number, number, number]; r: [number, number, number, number]; s: [number, number, number] }
export const HERO_SKELETON: Record<'male' | 'female', HeroJoint[]> = ${JSON.stringify(out)};
`;
writeFileSync(join(root, 'src/data/heroSkeleton.ts'), ts);
console.log('geschrieben', ts.length);
