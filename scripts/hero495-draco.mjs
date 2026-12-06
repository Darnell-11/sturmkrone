// Draco-Geometrie für Frisuren aus tools/blender/hero495/hair495c.py (Haut-Gewichte + Formschlüssel bleiben erhalten).
// Aufruf: node scripts/hero495-draco.mjs hair_<id> [...]   – verdichtet public/assets/characters/hero495/wear/hair_<id>*.glb an Ort und Stelle.
// prune behält ALLE Attribute (die Dateien tragen kein Material; ohne keepAttributes fielen UV und Normalen weg).
// Draco verdichtet nur Grundform-Attribute; Formschlüssel (morph targets) bleiben als dünn besetzte Felder daneben (KHR_draco_mesh_compression).
import { readdirSync, statSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, draco, prune } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { SEAM_FIX, seamFix } from './hero495-seamfix.mjs';
import { CAPE_CALF, capeCalf } from './hero495-capefix.mjs';

// Fit-Studio: HERO495_WEAR_DIR = Zwischenordner statt des Live-Ordners
const DIR = process.env.HERO495_WEAR_DIR || new URL('../public/assets/characters/hero495/wear/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const stems = process.argv.slice(2);
if (!stems.length) { console.error('Aufruf: node scripts/hero495-draco.mjs hair_<id> [...]'); process.exit(1); }
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'draco3d.encoder': await draco3d.createEncoderModule(),
});
const json = (p) => { const b = readFileSync(p); const n = b.readUInt32LE(12); return JSON.parse(b.subarray(20, 20 + n).toString('utf8')); };
for (const s of stems) {
  for (const f of readdirSync(DIR).filter((n) => n.startsWith(s) && n.endsWith('.glb'))) {
    const p = join(DIR, f);
    const before = statSync(p).size;
    const j0 = json(p);
    if ((j0.extensionsUsed ?? []).includes('KHR_draco_mesh_compression')) { console.log(f, 'schon verdichtet', (before / 1024).toFixed(0), 'KB'); continue; }
    const targets0 = j0.meshes.reduce((a, m) => a + m.primitives.reduce((b, q) => b + (q.targets?.length ?? 0), 0), 0);
    const doc = await io.read(p);
    // Abschluss Block B: Draco ordnet die Punkte neu – das Futter (`lining` in der JSON daneben) verweist je Hautpunkt auf einen Stoffpunkt
    // (dessen UV). Vorher Lage + UV merken, danach auf die neue Reihenfolge umschreiben.
    const jp = join(DIR, f.replace(/\.glb$/, '.json'));
    const side = existsSync(jp) ? JSON.parse(readFileSync(jp, 'utf8')) : null;
    const lin = side && Array.isArray(side.lining) && side.lining.length ? side.lining : null;
    const big = (d) => d.getRoot().listMeshes().map((m) => m.listPrimitives()[0]).sort((a, b) => b.getAttribute('POSITION').getCount() - a.getAttribute('POSITION').getCount())[0];
    const old = lin ? { P: big(doc).getAttribute('POSITION').getArray().slice(), UV: big(doc).getAttribute('TEXCOORD_0').getArray().slice() } : null;
    // Block C1: verdeckte Innenlagen und verdrehte Dreiecke der Robe entfernen (kein Punkt wandert) – so behält auch ein späterer
    // Fit-Studio-Export der Robe den Riss-Fix (siehe scripts/hero495-seamfix.mjs)
    const seam = SEAM_FIX[f.replace(/\.glb$/, '')];
    if (seam) { const r = seamFix(doc, seam); console.log(f, 'Naht-Fix:', r.drop, 'verdeckte Dreiecke entfernt,', r.flip, 'gedreht'); }
    // Block C2: Wadenfreiheit des Kapitänsumhangs (siehe scripts/hero495-capefix.mjs) – einmal je neu gebautem Umhang, die JSON merkt es sich
    const calf = CAPE_CALF[f.replace(/\.glb$/, '')];
    if (calf && side && !side.calf) { const r = capeCalf(doc, side, calf); writeFileSync(jp, JSON.stringify(side)); console.log(f, 'Wadenfeld:', r.moved, 'Punkte,', r.table, 'Tabellenpunkte'); }
    await doc.transform(dedup(), prune({ keepAttributes: true }), draco({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
    await io.write(p, doc);
    if (lin) {
      const nd = big(await io.read(p)), P = nd.getAttribute('POSITION').getArray(), UV = nd.getAttribute('TEXCOORD_0').getArray(), n = P.length / 3;
      const map = new Map();
      let worst = 0;
      for (const e of lin) {
        const g = e[1];
        if (!map.has(g)) {
          let best = -1, bd = Infinity;
          for (let i = 0; i < n; i++) {
            const dx = P[i * 3] - old.P[g * 3], dy = P[i * 3 + 1] - old.P[g * 3 + 1], dz = P[i * 3 + 2] - old.P[g * 3 + 2];
            const du = UV[i * 2] - old.UV[g * 2], dv = UV[i * 2 + 1] - old.UV[g * 2 + 1];
            const d = dx * dx + dy * dy + dz * dz + 0.01 * (du * du + dv * dv);
            if (d < bd) { bd = d; best = i; }
          }
          map.set(g, best); worst = Math.max(worst, Math.sqrt(bd));
        }
        e[1] = map.get(g);
      }
      writeFileSync(jp, JSON.stringify(side));
      console.log(f, 'Futter umgeschrieben:', lin.length, 'Paare,', map.size, 'Stoffpunkte, größte Abweichung', (worst * 1000).toFixed(2), 'mm');
      if (worst > 0.002) { console.error('FEHLER: Futter-Stoffpunkt nicht gefunden', f); process.exitCode = 2; }
    }
    const j1 = json(p);
    const targets1 = j1.meshes.reduce((a, m) => a + m.primitives.reduce((b, q) => b + (q.targets?.length ?? 0), 0), 0);
    const drac = j1.meshes.reduce((a, m) => a + m.primitives.filter((q) => q.extensions?.KHR_draco_mesh_compression).length, 0);
    const attrs = Object.keys(j1.meshes[0].primitives[0].attributes).join(',');
    console.log(f, (before / 1024).toFixed(0), 'KB ->', (statSync(p).size / 1024).toFixed(0), 'KB', '| draco-Teile', drac, '| Formschlüssel', targets0, '->', targets1, '|', attrs);
    if (targets1 !== targets0) { console.error('FEHLER: Formschlüssel verloren', f); process.exitCode = 2; }
  }
}
