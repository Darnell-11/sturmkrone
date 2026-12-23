// 6.0 Schicht 1 – misst Haupt- und Zierfarbe der (geschützten, nur gelesenen) Kleidungs-Texturen und schreibt src/data/heroClothTint.ts.
// Je Teil: Startfarbe der Hauptfläche (a) und der Zierfläche (b) von Hand, die Messung verfeinert Richtung (Farbton ohne Helligkeit) und
// mittlere Helligkeit. Der Shader (render/clothTintGlsl.ts) trennt die Flächen damit je Bildpunkt. Aufruf: node tools/gear600/cloth_colors.mjs
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
const DIR = 'public/assets/characters/hero495/wear/';
/** a/b: Startfarben (sRGB), lo/hi: Mindest-/Höchsthelligkeit der Hauptfläche (Wurzelraum), tol: Farbabstand, ab dem ein Bildpunkt unberührt bleibt, g: Kontrast der Hauptfläche */
const ITEMS = {
  top_leinenhemd: { a: [222, 226, 226], b: [200, 20, 40], lo: 0.5 }, top_kette: { a: [225, 225, 222], b: [100, 70, 66], lo: 0.66, tol: 0.09 },
  top_leder: { a: [112, 74, 48], b: [190, 20, 45], tol: 0.15, g: 0.66 }, top_gehrock: { a: [70, 46, 26], b: [195, 20, 20], tol: 0.11 },
  top_marine: { a: [222, 226, 230], b: [210, 25, 20], lo: 0.55 }, top_robe: { a: [230, 226, 212], b: [22, 26, 48], lo: 0.5, tol: 0.13 },
  top_waffenrock: { a: [214, 222, 226], b: [165, 12, 12], lo: 0.5 },
  legs_schaerpe: { a: [220, 228, 230], b: [160, 8, 10], lo: 0.5 }, legs_stoffhose: { a: [226, 222, 214], b: [48, 42, 34], lo: 0.45, tol: 0.12 },
  legs_leder: { a: [62, 48, 40], b: null, tol: 0.26, g: 0.24 }, legs_kette: { a: [54, 57, 60], b: [96, 62, 42], tol: 0.12, hi: 0.27 },
  legs_beinschienen: { a: [232, 232, 234], b: [90, 50, 26], lo: 0.62, tol: 0.12 },
  cape_kapitaen: { a: [24, 28, 74], b: [150, 14, 20], tol: 0.2 }, cape_schal: { a: [214, 212, 214], b: [215, 20, 20], lo: 0.5 },
  cape_schulterpanzer: { a: [130, 84, 56], b: [200, 12, 16], tol: 0.13 },
  hat_bandana: { a: [226, 226, 232], b: [225, 16, 10], lo: 0.5 }, hat_dreispitz: { a: [22, 24, 44], b: [230, 6, 6], tol: 0.2 },
  hat_kapitaen: { a: [200, 14, 14], b: [22, 20, 20], tol: 0.14 }, feet_stulpen: { a: null, b: [205, 14, 24], tol: 0.16 },
  hands_stulpen: { a: null, b: [205, 14, 24], tol: 0.16 },
};
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const lin = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const rows = [];
for (const [k, d] of Object.entries(ITEMS)) {
  const { data } = await sharp(`${DIR}${k}_col.webp`).resize(512, 512).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = []; for (let i = 0; i < data.length; i += 3) px.push([data[i], data[i + 1], data[i + 2]].map((x) => Math.sqrt(lin(x / 255))));
  const luma = (c) => c[0] ** 2 * 0.2126 + c[1] ** 2 * 0.7152 + c[2] ** 2 * 0.0722;
  const fit = (seed, lo) => {
    if (!seed) return null;
    let s = seed.map((x) => Math.sqrt(lin(x / 255))), n = 0;
    for (let it = 0; it < 6; it++) {
      const d0 = norm(s), L0 = Math.max(...s); const m = [0, 0, 0]; n = 0;
      for (const c of px) { const q = norm(c); if (Math.hypot(q[0] - d0[0], q[1] - d0[1], q[2] - d0[2]) < 0.1 && Math.max(...c) > Math.max(lo ?? 0, L0 * 0.55) && Math.max(...c) < L0 * 1.7) { for (let j = 0; j < 3; j++) m[j] += c[j]; n++; } }
      if (n < 60) break;
      s = m.map((x) => x / n);
    }
    return { dir: norm(s), L: luma(s), share: n / px.length };
  };
  const a = fit(d.a, d.lo), b = fit(d.b, 0);
  rows.push({ k, a, b, lo: d.lo ?? 0, hi: d.hi ?? 9, tol: d.tol ?? 0.15, g: d.g ?? 0.82 });
  console.log(k.padEnd(20), a ? `A ${a.dir.map((x) => x.toFixed(2))} L ${a.L.toFixed(3)} ${(a.share * 100).toFixed(0)} %` : 'A –', b ? `B ${b.dir.map((x) => x.toFixed(2))} L ${b.L.toFixed(3)} ${(b.share * 100).toFixed(0)} %` : 'B –');
}
const f = (x) => String(+x.toFixed(4));
const cell = (r) => (r ? `[${r.dir.map(f).join(', ')}, ${f(r.L)}]` : 'null');
writeFileSync('src/data/heroClothTint.ts', `// ERZEUGT von tools/gear600/cloth_colors.mjs – nicht von Hand ändern. 6.0 Schicht 1: gemessene Haupt- (a) und Zierfläche (b) der Kleidungs-Texturen
// (Schlüssel = Textur-Name): Farbrichtung im Wurzelraum (x, y, z) und mittlere lineare Helligkeit; lo/hi = Mindest- und Höchsthelligkeit der Hauptfläche,
// tol = Farbabstand, ab dem ein Bildpunkt (Gold, Leder, Haut) unberührt bleibt, g = Kontrast (kleiner = Flecken der Textur treten zurück; der Shader dämpft Großflächiges stärker als Nähte).
export interface ClothRegion { a: readonly [number, number, number, number] | null; b: readonly [number, number, number, number] | null; lo: number; hi: number; tol: number; g: number }
export const HERO_CLOTH_TINT: Readonly<Record<string, ClothRegion>> = {
${rows.map((r) => `  ${r.k}: { a: ${cell(r.a)}, b: ${cell(r.b)}, lo: ${r.lo}, hi: ${r.hi}, tol: ${r.tol}, g: ${r.g} },`).join('\n')}
};
`);
