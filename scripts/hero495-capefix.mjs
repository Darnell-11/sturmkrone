// Block C2 – Wadenfreiheit des Kapitänsumhangs (Mann). Befund: im Hafenstand steht ein Bein zurück, der Schaft von Seestiefel und Stulpen
// sticht dort 2 – 19 mm (je Körper-Regler) durch die Rückseite des Umhangs: ein kleiner dunkler Fleck auf Kniehöhe.
// Dieses Werkzeug rückt den Umhang im Wadenbereich (beide Seiten, weich auslaufend) um bis zu 24 mm nach hinten:
//  • gleiche Punkte, gleiche Dreiecke, gleiche Attribute und Formschlüssel (0 neue Programme), nur Lage und Normale im Wadenfeld ändern sich;
//  • die Tabelle „über dem Oberteil“ (`over.pts` in der JSON daneben, Zuordnung über die Lage) wandert mit;
//  • die JSON merkt sich die Korrektur (`calf`) – ein zweiter Lauf ändert nichts.
// Aufruf (Live-Datei, schon Draco-verdichtet):  node scripts/hero495-capefix.mjs cape_kapitaen_male [--dry]
// Die Pipeline (hero495-draco.mjs) ruft `capeCalf` für die Teile aus CAPE_CALF selbst auf – ein neu gebauter Umhang behält die Korrektur.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

/** Wadenfeld: |x| steigt von x0 bis x1 an und fällt von x2 bis x3 ab, volle Wirkung bis zur Höhe yFull (0 ab yEnd), nur die Rückseite (z ab z0) */
export const CAPE_CALF = {
  cape_kapitaen_male: { x0: 0.03, x1: 0.09, x2: 0.21, x3: 0.27, yFull: 0.4, yEnd: 0.52, z0: 0.165, z1: 0.2, push: 0.024 },
};

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Verschiebung nach hinten (m) an der Ruhelage (x, y, z) – rein */
export function calfPush(x, y, z, c) {
  const ax = Math.abs(x);
  return c.push * sm(c.x0, c.x1, ax) * (1 - sm(c.x2, c.x3, ax)) * (1 - sm(c.yFull, c.yEnd, y)) * sm(c.z0, c.z1, z);
}

/** Umhang-Dokument und Tabelle verschieben. Liefert { moved, max, table } (Punkte, größte Verschiebung in m, verschobene Tabellenpunkte). */
export function capeCalf(doc, side, c, { dry = false } = {}) {
  let moved = 0, max = 0;
  for (const prim of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
    const pa = prim.getAttribute('POSITION'), na = prim.getAttribute('NORMAL');
    const P = pa.getArray().slice(), N = na ? na.getArray().slice() : null, E = 0.002;
    for (let i = 0; i < P.length / 3; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], f = calfPush(x, y, z, c);
      if (f < 1e-5) continue;
      moved++; max = Math.max(max, f);
      if (N) {
        // Normale mit der Verformung mitdrehen: n' = n − ∇f · n_z / (1 + ∂f/∂z)
        const fx = (calfPush(x + E, y, z, c) - calfPush(x - E, y, z, c)) / (2 * E), fy = (calfPush(x, y + E, z, c) - calfPush(x, y - E, z, c)) / (2 * E), fz = (calfPush(x, y, z + E, c) - calfPush(x, y, z - E, c)) / (2 * E);
        const k = N[i * 3 + 2] / (1 + fz);
        let nx = N[i * 3] - fx * k, ny = N[i * 3 + 1] - fy * k, nz = N[i * 3 + 2] - fz * k;
        const l = Math.hypot(nx, ny, nz) || 1;
        N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
      }
      P[i * 3 + 2] = z + f;
    }
    if (!dry) { pa.setArray(P); if (N) na.setArray(N); }
  }
  let table = 0;
  const T = side?.over?.pts;
  if (Array.isArray(T)) for (const q of T) {
    const f = calfPush(q[0] * 1e-4, q[1] * 1e-4, q[2] * 1e-4, c);
    if (f < 1e-5) continue;
    table++;
    if (!dry) q[2] = Math.round(q[2] + f * 1e4);
  }
  if (side && !dry) side.calf = { ...c };
  return { moved, max, table };
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Aufruf für schon verdichtete Live-Dateien
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const { draco } = await import('@gltf-transform/functions');
  const draco3d = (await import('draco3dgltf')).default;
  const DIR = process.env.HERO495_WEAR_DIR || new URL('../public/assets/characters/hero495/wear/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const args = process.argv.slice(2), dry = args.includes('--dry');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() });
  for (const file of args.filter((a) => !a.startsWith('--'))) {
    const c = CAPE_CALF[file];
    if (!c) { console.error('kein Eintrag in CAPE_CALF:', file); process.exitCode = 1; continue; }
    const p = join(DIR, file + '.glb'), jp = join(DIR, file + '.json');
    const side = existsSync(jp) ? JSON.parse(readFileSync(jp, 'utf8')) : null;
    if (side?.calf) { console.log(file, 'schon korrigiert (calf in der JSON) – nichts zu tun'); continue; }
    const doc = await io.read(p);
    const r = capeCalf(doc, side, c, { dry });
    console.log(file, `Wadenfeld: ${r.moved} Punkte, größte Verschiebung ${(r.max * 1000).toFixed(1)} mm, Tabellenpunkte ${r.table}${dry ? ' (Probelauf)' : ''}`);
    if (!dry && r.moved) {
      await doc.transform(draco({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
      await io.write(p, doc);
      if (side) writeFileSync(jp, JSON.stringify(side));
      console.log(file, 'geschrieben');
    }
  }
}
