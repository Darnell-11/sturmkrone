// 4.93A-Fix – Prüfung der Blender-Effekt-Netze (4.93B-1: sechs) (public/models/vfx/*.glb) für den gemeinsamen Effekt-Pool:
//  - jedes Teil (Netz-Name) ist bekannt und vollständig (Ziel: VFX_MESH_NODES in src/graphics/vfxMeshes.ts),
//  - Eckpunktfarbe COLOR_0 vorhanden (R = weißglühende Kern-Intensität, G = Aura-/Randverlauf, B = Animationsphase) und genutzt,
//  - B ist an den UV-Lauf v gekoppelt (glTF-v ist gegenüber Blender gespiegelt: B fällt mit v; der wachsende Texturversatz des Pools lässt
//    die Muster so vom Kern zum Schweif laufen) – bei allen leuchtenden Schichten in derselben Richtung,
//  - UV vorhanden, Index vorhanden, keine Morph-Ziele/Skin (der Pool zeichnet starre Instanzen),
//  - Shader-Teilen: höchstens zwei Material-Arten je Datei (Glut-Schicht und Gestein); Texturen braucht keine Datei (der Pool nutzt seine
//    eigenen) – der Lader backt alles in die beiden Pool-Programme (kein neues Shader-Programm).
// Aufruf: `node scripts/audit-vfx-glb.mjs` (Ausgabe als Bericht, Fehler → Exit-Code 1). Die Funktion `auditVfxGlb` nutzt auch der Test.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/** Erwartete Teile je Datei (Netz-Name in Blender → Teil im Pool) */
export const EXPECTED = {
  vfx_fist_shockcone: ['fist_shockcone_core'],
  vfx_fist_rapid_barrage: ['fist_rapid_barrage_core'],
  vfx_trench_fissure: ['trench_fissure_rock', 'trench_fissure_glow'],
  vfx_meteor_colossus: ['meteor_colossus_rock', 'meteor_colossus_plasma'],
  vfx_meteor_shards: [0, 1, 2, 3, 4].flatMap((i) => [`meteor_shard_${i}_rock`, `meteor_shard_${i}_plasma`]),
  // 4.93B-1: sieben verschränkte Korsaren-Schnittbögen + Druckwellen-Kern (scripts/blender/buildSabreFlurryVfx.py, < 2 500 Dreiecke)
  vfx_sabre_flurry_arcs: ['sabre_flurry_arcs', 'sabre_flurry_core'],
};

const pearson = (a, b) => {
  const n = a.length;
  if (n < 3) return 1;
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { const da = a[i] - ma, db = b[i] - mb; sab += da * db; saa += da * da; sbb += db * db; }
  return saa > 1e-12 && sbb > 1e-12 ? sab / Math.sqrt(saa * sbb) : 0;
};

/** Prüft alle Dateien; gibt { files, problems } zurück */
export async function auditVfxGlb(dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models', 'vfx')) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
  const files = [], problems = [];
  const names = readdirSync(dir).filter((n) => n.endsWith('.glb')).sort();
  for (const want of Object.keys(EXPECTED)) if (!names.includes(`${want}.glb`)) problems.push(`${want}.glb fehlt`);
  for (const f of names) {
    const key = f.replace(/\.glb$/, '');
    const doc = await io.read(join(dir, f));
    const root = doc.getRoot();
    const report = { file: f, parts: [], materials: root.listMaterials().map((m) => m.getName()), textures: root.listTextures().length };
    const seen = new Set();
    for (const node of root.listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      const name = (node.getName() || mesh.getName()).replace(/\.\d+$/, '');
      seen.add(name);
      for (const p of mesh.listPrimitives()) {
        const pos = p.getAttribute('POSITION'), col = p.getAttribute('COLOR_0'), uv = p.getAttribute('TEXCOORD_0');
        const part = { name, verts: pos.getCount(), tris: p.getIndices() ? p.getIndices().getCount() / 3 : pos.getCount() / 3, color: !!col, uv: !!uv, morph: p.listTargets().length, R: [9, -9], G: [9, -9], B: [9, -9], phaseUv: 0 };
        if (!col) problems.push(`${f} ${name}: keine Eckpunktfarbe (COLOR_0)`);
        if (!uv) problems.push(`${f} ${name}: keine UV (TEXCOORD_0)`);
        if (!p.getIndices()) problems.push(`${f} ${name}: kein Index`);
        if (part.morph) problems.push(`${f} ${name}: Morph-Ziele (der Pool zeichnet starre Instanzen)`);
        if (node.getSkin()) problems.push(`${f} ${name}: Skin (der Pool zeichnet starre Instanzen)`);
        if (col) {
          const bs = [], vs = [];
          const e = [], t = [];
          for (let i = 0; i < pos.getCount(); i++) {
            col.getElement(i, e);
            for (let k = 0; k < 3; k++) { const ch = 'RGB'[k]; part[ch][0] = Math.min(part[ch][0], e[k]); part[ch][1] = Math.max(part[ch][1], e[k]); }
            if (uv) { uv.getElement(i, t); bs.push(e[2]); vs.push(t[1]); }
          }
          for (const ch of 'RGB') if (part[ch][0] < -1e-3 || part[ch][1] > 1 + 1e-3) problems.push(`${f} ${name}: Kanal ${ch} außerhalb 0 … 1`);
          if (part.R[1] - part.R[0] < 0.05) problems.push(`${f} ${name}: Kanal R (Kern) ohne Verlauf`);
          if (part.G[1] - part.G[0] < 0.05) problems.push(`${f} ${name}: Kanal G (Aura) ohne Verlauf`);
          part.phaseUv = Math.round(pearson(bs, vs) * 100) / 100;
          // B (Phase) muss eng an den UV-Lauf v gekoppelt sein (|r| ≥ 0,5 bei leuchtenden Schichten). glTF speichert v gegenüber Blender
          // gespiegelt (v = 1 − v_Blender): B fällt darum mit v. Der Texturversatz des Pools wächst mit der Zeit – Muster wandern so zu
          // kleinerem v = größerer Phase, also vom Kern zum Schweif. Alle leuchtenden Schichten müssen dieselbe Richtung haben.
          const glow = !/rock/i.test(name);
          if (part.B[1] - part.B[0] > 0.05 && glow && Math.abs(part.phaseUv) < 0.5) problems.push(`${f} ${name}: Phase (B) nicht an den UV-Lauf gekoppelt (r = ${part.phaseUv})`);
          if (part.B[1] - part.B[0] > 0.05 && glow && part.phaseUv > 0) problems.push(`${f} ${name}: Phase (B) läuft gegen die übrigen Schichten (r = ${part.phaseUv})`);
        }
        report.parts.push(part);
      }
    }
    const want = EXPECTED[key];
    if (want) for (const w of want) if (!seen.has(w)) problems.push(`${f}: Teil ${w} fehlt`);
    // Shader-Teilen: Rollen statt Einzelmaterialien (höchstens Glut + Gestein), keine eigenen Texturen
    const kinds = new Set(report.materials.map((m) => (/rock|stein/i.test(m) ? 'rock' : 'glow')));
    if (kinds.size > 2) problems.push(`${f}: mehr als zwei Material-Arten (${report.materials.join(', ')})`);
    if (report.textures > 0) problems.push(`${f}: ${report.textures} eingebettete Textur(en) – der Pool bringt seine eigenen mit`);
    files.push(report);
  }
  return { files, problems };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { files, problems } = await auditVfxGlb();
  for (const r of files) {
    console.log(`== ${r.file}  Materialien: ${r.materials.join(', ') || '–'}  Texturen: ${r.textures}`);
    for (const p of r.parts) console.log(`   ${p.name}: ${p.verts} Ecken, ${p.tris} Dreiecke, R ${p.R.map((v) => v.toFixed(2)).join('…')} G ${p.G.map((v) => v.toFixed(2)).join('…')} B ${p.B.map((v) => v.toFixed(2)).join('…')}, Phase↔v r=${p.phaseUv}`);
  }
  if (problems.length) { console.log('\nProbleme:'); for (const p of problems) console.log(' - ' + p); process.exit(1); }
  console.log(`\nAlle ${files.length} Dateien in Ordnung.`);
}
