// Nahboden der Inseln: packt CC0-Aufnahmen (Poly Haven) in zwei Kacheln für den freien Textur-Platz der Welt-Materialien (`uSkHvTex`, render/toon.ts, NEAR_GLSL).
// R = Boden (Halme bzw. Krume und Steinchen), G und A = sein Gefälle in u und v (0,5 = eben), B = Fels (Risse, Korn). R und B haben den Mittelwert 0,5: mit der
// Entfernung mitteln die Verkleinerungsstufen auf „unverändert“, es entsteht keine sichtbare Grenze. Aufruf: node tools/islands600/nahboden.mjs <Ordner mit den 2k-Vorlagen>
// Vorlagen: https://polyhaven.com/a/leafy_grass (Wiese, 2 m), https://polyhaven.com/a/rocky_trail (Erde, 2 m), https://polyhaven.com/a/rock_face_03 (Fels, 2,7 m)
import path from 'node:path';
import sharp from 'sharp';

const src = process.argv[2], out = path.resolve('public/assets/world/islands_600'), N = 1024, GMAX = 1.25;
/** Graustufen als Fließkomma 0 … 1 (2k auf 1k gemittelt: scharf, ohne 8-Bit-Stufen) */
const load = async (f) => { const a = await sharp(path.join(src, f)).resize(2 * N, 2 * N).greyscale().raw().toBuffer(), o = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = 4 * N * y + 2 * x; o[y * N + x] = (a[k] + a[k + 1] + a[k + 2 * N] + a[k + 2 * N + 1]) / 1020; } return o; };
/** nahtloser Gauß (drei Kastenfilter: auch bei großen Radien schnell) */
const box = (a, r, dx) => { const o = new Float32Array(N * N), w = 2 * r + 1; for (let l = 0; l < N; l++) { const at = (i) => { const q = ((i % N) + N) % N; return dx ? a[l * N + q] : a[q * N + l]; }; let s = 0; for (let i = -r; i <= r; i++) s += at(i); for (let i = 0; i < N; i++) { if (dx) o[l * N + i] = s / w; else o[i * N + l] = s / w; s += at(i + r + 1) - at(i - r); } } return o; };
const blur = (a, sig) => { const r = Math.max(1, Math.round(Math.sqrt((12 * sig * sig) / 3 + 1) / 2 - 0.5)); let b = a; for (let i = 0; i < 3; i++) b = box(box(b, r, true), r, false); return b; };
const std = (a) => { let m = 0, v = 0; for (const x of a) m += x; m /= a.length; for (const x of a) v += (x - m) ** 2; return [m, Math.sqrt(v / a.length)]; };
/** Mittelwert 0, Streuung 1, ohne großflächige Helligkeitsunterschiede (die verraten die Kachel) */
const norm = (a, sig) => { const b = blur(a, sig), o = a.map((v, i) => v - b[i]), [m, s] = std(o); return o.map((v) => (v - m) / s); };
/** auf 0 … 1 mit Mittelwert 0,5, weich begrenzt */
const code = (a, k) => { const t = a.map((v) => Math.tanh(v * k)), [m] = std(t); return t.map((v) => 0.5 + (v - m) * 0.5); };
const add = (...p) => { const o = new Float32Array(N * N); for (const [a, k] of p) for (let i = 0; i < o.length; i++) o[i] += a[i] * k; return o; };

const rock = async () => { const [l, h, ao] = await Promise.all(['diff', 'disp', 'ao'].map((m) => load(`rock_face_03_${m}_2k.jpg`))); return code(norm(add([norm(l, 60), 0.75], [norm(h, 7), 0.55], [norm(ao, 40), 0.5]), 70), 0.62); };
const fels = await rock();
for (const [id, tex, kl, kh, ka, gain, relief] of [['wiese', 'leafy_grass', 0.55, 0.85, 0.25, 0.66, [1.2, 0.75]], ['erde', 'rocky_trail', 0.8, 0.3, 0.5, 0.6, [2.2, 0.8]]]) {
  const [l, h, ao] = await Promise.all(['diff', 'disp', 'ao'].map((m) => load(`${tex}_${m}_2k.jpg`)));
  const col = code(norm(add([norm(l, 50), kl], [norm(h, 24), kh], [norm(ao, 40), ka]), 60), gain);
  const hs = blur(norm(h, 40), relief[0]), g = [new Float32Array(N * N), new Float32Array(N * N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = y * N + x; g[0][k] = hs[y * N + ((x + 1) % N)] - hs[y * N + ((x + N - 1) % N)]; g[1][k] = hs[((y + 1) % N) * N + x] - hs[((y + N - 1) % N) * N + x]; }
  const s = Math.max(std(g[0])[1], std(g[1])[1]), px = Buffer.alloc(N * N * 4), enc = (v) => Math.round(255 * (0.5 + (Math.tanh(((v / s) * relief[1] * 0.5) / GMAX) * GMAX) / (2 * GMAX)));
  for (let i = 0; i < N * N; i++) { px[i * 4] = Math.round(col[i] * 255); px[i * 4 + 1] = enc(g[0][i]); px[i * 4 + 2] = Math.round(fels[i] * 255); px[i * 4 + 3] = enc(g[1][i]); }
  // AVIF mit vollen Farbkanälen: WebP halbiert Rot und Blau (Farbunterabtastung), hier sind das zwei eigenständige Bilder
  const f = path.join(out, `nah_${id}.avif`), r = await sharp(px, { raw: { width: N, height: N, channels: 4 } }).avif({ quality: 70, chromaSubsampling: '4:4:4', effort: 6 }).toFile(f);
  let m = 0, b = 0; for (let i = 0; i < N * N; i++) { m += px[i * 4]; b += px[i * 4 + 2]; } console.log(id, Math.round(r.size / 1024) + ' KB', 'Mittel R', (m / N / N / 255).toFixed(3), 'B', (b / N / N / 255).toFixed(3));
  if (process.argv[3]) for (const [c, n] of [[0, 'R'], [1, 'G'], [2, 'B']]) await sharp(await sharp(f).raw().toBuffer(), { raw: { width: N, height: N, channels: 4 } }).extractChannel(c).png().toFile(path.join(process.argv[3], `${id}_${n}.png`));
}
