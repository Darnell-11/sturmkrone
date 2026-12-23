// Einzelne graue Kleckse auf hellem Stoff (Reste der Bild-Erzeugung an der Innenseite des Knies) in einer eigenen Farbkarte auf den Stoff ringsum setzen;
// dazu Metall und Rauheit an hellem Stoff (die Kleckse trugen die Metallmaske des Blechs und
// blieben sonst schwarz). Die geschützten Karten bleiben unverändert. Aufruf: node tools/gear600/clean_spots.mjs  (schreibt public/assets/gear600/wear/<stück>_{col,orm}.webp)
import sharp from 'sharp';
import { wearMesh } from './patch_wear.mjs';
const HERO = 'public/assets/characters/hero495/wear/', OUT = 'public/assets/gear600/wear/';
/** je Stück: Mitte (UV), Halbmesser in Texeln */
const SPOTS = { legs_beinschienen: [[0.463, 0.31, 42], [0.5914, 0.4552, 14], [0.609, 0.5495, 34], [0.2298, 0.274, 24]] };
for (const [stem, spots] of Object.entries(SPOTS)) {
  const { data: c, info } = await sharp(`${HERO}${stem}_col.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true }), T = info.width, hit = new Uint8Array(T * T), lum = (o) => c[o * 3] * 0.3 + c[o * 3 + 1] * 0.59 + c[o * 3 + 2] * 0.11, brown = (o) => c[o * 3] - c[o * 3 + 2] > 26;
  for (const [u, v, r] of spots) { const X = Math.round(u * T), Y = Math.round(v * T); for (let y = Y - r; y <= Y + r; y++) for (let x = X - r; x <= X + r; x++) { if (Math.hypot(x - X, y - Y) > r || lum(y * T + x) > 203 || brown(y * T + x)) continue; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const o = (y + b) * T + x + a; if (!brown(o)) hit[o] = 1; } } }
  let left = hit.reduce((s, v) => s + v, 0); console.log(stem, 'Texel', left);
  for (let k = 0; k < 200 && left; k++) { const put = []; for (let o = T; o < T * (T - 1); o++) { if (!hit[o]) continue; let n = 0; const s = [0, 0, 0]; for (const d of [-1, 1, -T, T, -T - 1, -T + 1, T - 1, T + 1]) { const q = o + d; if (hit[q] || lum(q) < 203 || brown(q)) continue; n++; for (let e = 0; e < 3; e++) s[e] += c[q * 3 + e]; } if (n > 1) put.push([o, s.map((v) => v / n)]); } if (!put.length) break; for (const [o, m] of put) { const w = ((o * 7919) % 13) - 6; for (let e = 0; e < 3; e++) c[o * 3 + e] = Math.max(204, Math.round(m[e] + w * 0.5)); hit[o] = 0; } left -= put.length; }
  const orm = await sharp(`${HERO}${stem}_orm.webp`).removeAlpha().raw().toBuffer(); let n = 0, g = 0, m = 0; for (let o = 0; o < T * T; o++) if (lum(o) > 203 && orm[o * 3 + 2] < 10) { g += orm[o * 3 + 1]; m++; } g = Math.round(g / m);
  for (let o = 0; o < T * T; o++) if (lum(o) > 190 && !brown(o) && orm[o * 3 + 2] > 12) { orm[o * 3] = 255; orm[o * 3 + 1] = g; orm[o * 3 + 2] = 0; n++; } console.log('Metall am Stoff', n, 'Rauheit', g);
  await sharp(orm, { raw: { width: T, height: T, channels: 3 } }).webp({ quality: 88 }).toFile(`${OUT}${stem}_orm.webp`);
  await sharp(c, { raw: { width: T, height: T, channels: 3 } }).webp({ quality: 88 }).toFile(`${OUT}${stem}_col.webp`); console.log('Rest', left);
}
/**
 * Lederhose: helle Scheuer- und Metallsprenkel an den Beinen (Nieten-Reste der Bild-Erzeugung) – auf dunklem Leder unauffällig, gefärbt aber weiße Kleckse.
 * Nur Texel, die ein Dreieck unterhalb der Hüfte wirklich zeigt; die Gürtelschnalle bleibt. Farbe wächst vom Leder ringsum herein, Metall wird Leder.
 */
{
  const stem = 'legs_leder', { data: c, info } = await sharp(`${HERO}${stem}_col.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true }), orm = await sharp(`${HERO}${stem}_orm.webp`).removeAlpha().raw().toBuffer();
  const T = info.width, low = new Uint8Array(T * T), lum = (o) => c[o * 3] * 0.3 + c[o * 3 + 1] * 0.59 + c[o * 3 + 2] * 0.11;
  for (const sex of ['male', 'female']) for (const g of await wearMesh(stem, sex)) for (let t = 0; t < g.idx.length; t += 3) {
    const I = [g.idx[t], g.idx[t + 1], g.idx[t + 2]]; if (I.some((i) => g.pos[i * 3 + 1] > 0.82)) continue;
    const X = I.map((i) => g.uv[i * 2] * T), Y = I.map((i) => g.uv[i * 2 + 1] * T), d = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (Math.abs(d) < 1e-6) continue;
    for (let y = Math.max(0, Math.floor(Math.min(...Y)) - 1); y <= Math.min(T - 1, Math.max(...Y) + 1); y++) for (let x = Math.max(0, Math.floor(Math.min(...X)) - 1); x <= Math.min(T - 1, Math.max(...X) + 1); x++) {
      const a = ((x + 0.5 - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (y + 0.5 - Y[0])) / d, b = ((X[1] - X[0]) * (y + 0.5 - Y[0]) - (x + 0.5 - X[0]) * (Y[1] - Y[0])) / d; if (a > -0.2 && b > -0.2 && a + b < 1.2) low[y * T + x] = 1; }
  }
  const bad = new Uint8Array(T * T), hit = new Uint8Array(T * T); for (let o = 0; o < T * T; o++) if (low[o] && (lum(o) > 84 || (lum(o) > 52 && c[o * 3] - c[o * 3 + 1] < 3) || orm[o * 3 + 2] > 40)) bad[o] = 1;
  for (let y = 2; y < T - 2; y++) for (let x = 2; x < T - 2; x++) if (bad[y * T + x]) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) hit[(y + b) * T + x + a] = 1;
  let g = 0, m = 0; for (let o = 0; o < T * T; o++) if (low[o] && !hit[o]) { g += orm[o * 3 + 1]; m++; } g = Math.round(g / m);
  let left = hit.reduce((s, v) => s + v, 0); console.log(stem, 'Texel', left, 'Rauheit', g);
  for (let o = 0; o < T * T; o++) if (hit[o]) { orm[o * 3 + 1] = Math.max(orm[o * 3 + 1], g - 12); orm[o * 3 + 2] = 0; }
  for (let k = 0; k < 300 && left; k++) { const put = []; for (let o = T; o < T * (T - 1); o++) { if (!hit[o]) continue; let n = 0; const s = [0, 0, 0]; for (const d of [-1, 1, -T, T, -T - 1, -T + 1, T - 1, T + 1]) { const q = o + d; if (hit[q] || lum(q) > 84) continue; n++; for (let e = 0; e < 3; e++) s[e] += c[q * 3 + e]; } if (n > 1) put.push([o, s.map((v) => v / n)]); }
    if (!put.length) break; for (const [o, v] of put) { const w = (((o * 7919) % 13) - 6) * 0.6; for (let e = 0; e < 3; e++) c[o * 3 + e] = Math.max(0, Math.round(v[e] + w)); hit[o] = 0; } left -= put.length; }
  for (let o = 0; o < T * T; o++) if (hit[o]) { c[o * 3] = 50; c[o * 3 + 1] = 40; c[o * 3 + 2] = 36; }
  // Lack statt Leder: die Karte war überall fast gleich glatt (0,51). Matte Fläche (um 0,63), nur abgegriffene helle Stellen und Faltenrücken bleiben glatter
  for (let o = 0; o < T * T; o++) { const wear = Math.min(1, Math.max(0, (lum(o) - 40) / 45)), f = (((o * 2654435761) >>> 0) % 97) / 97 - 0.5; orm[o * 3 + 1] = Math.max(0, Math.min(255, Math.round(orm[o * 3 + 1] + 34 - wear * 26 + f * 9))); }
  await sharp(orm, { raw: { width: T, height: T, channels: 3 } }).webp({ quality: 88 }).toFile(`${OUT}${stem}_orm.webp`); await sharp(c, { raw: { width: T, height: T, channels: 3 } }).webp({ quality: 88 }).toFile(`${OUT}${stem}_col.webp`); console.log('Rest', left);
}
