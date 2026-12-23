// Hangfels der Inseln: packt CC0-Aufnahmen echter Felswände (Poly Haven) in EINE Textur für den Hangfels-Pfad des Welt-Shaders (`uSkRock`, render/toon.ts).
// R = Helligkeit × Verdeckung (dunkle Klüfte), G und A = Gefälle des Reliefs in u und v (0,5 = eben, ±GMAX), B = Sockel 0,1 + Tiefe (0 = vorstehender Block,
// 1 = tiefste Kluft, gleichverteilt): an flacheren Hängen füllt der Boden die Klüfte bis zu einer Tiefe, die Blöcke stehen als Schroffen heraus.
// Aufruf: node tools/islands600/hangfels.mjs <Ordner mit den 2k-Vorlagen> [Vorschau.jpg]
// Vorlagen: https://polyhaven.com/a/marble_cliff_06 (geklüftete Kalkwand, 8,1 m) und https://polyhaven.com/a/marble_cliff_02 (zerrütteter Fels, 6,8 m)
import path from 'node:path';
import sharp from 'sharp';

const src = process.argv[2], out = path.resolve('public/assets/world/islands_600'), N = 1024, NN = N * N;
/** größtes Gefälle im Kanal (toon.ts, SLOPE_GLSL liest denselben Wert) */
const GMAX = 1.25;
/** Vorlage auf N Bildpunkte, senkrecht gespiegelt: im Spiel wächst v mit der Höhe, die Schatten unter den Blöcken sollen unten liegen */
const grey = async (f) => { const a = await sharp(path.join(src, f)).resize(2 * N, 2 * N).flip().greyscale().raw().toBuffer(), o = new Float32Array(NN); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = 4 * N * y + 2 * x; o[y * N + x] = (a[k] + a[k + 1] + a[k + 2 * N] + a[k + 2 * N + 1]) / 4; } return o; };
/** nahtloser Gauß in Fließkomma */
const blur = (a, sig) => {
  const R = Math.ceil(sig * 3), w = []; let q = 0; for (let i = -R; i <= R; i++) { const v = Math.exp(-(i * i) / (2 * sig * sig)); w.push(v); q += v; }
  const pass = (s, dx, dy) => { const o = new Float32Array(NN); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = 0; for (let i = -R; i <= R; i++) v += s[((y + dy * i + 4 * N) % N) * N + ((x + dx * i + 4 * N) % N)] * w[i + R]; o[y * N + x] = v / q; } return o; };
  return pass(pass(a, 1, 0), 0, 1);
};
const slopeOf = (h) => { const u = new Float32Array(NN), v = new Float32Array(NN); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = y * N + x; u[k] = h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)]; v[k] = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]; } return [u, v]; };
/** Rang je Bildpunkt (0 … 1, gleichverteilt) */
const rank = (a) => { const s = Float32Array.from(a).sort(), o = new Float32Array(NN); for (let i = 0; i < NN; i++) { let l = 0, h = NN - 1; while (l < h) { const m = (l + h) >> 1; if (s[m] < a[i]) l = m + 1; else h = m; } o[i] = l / (NN - 1); } return o; };
const rms = (g) => { let m = 0; for (let i = 0; i < NN; i++) m += g[0][i] ** 2 + g[1][i] ** 2; return Math.sqrt(m / NN); };

const shots = [];
for (const [id, tex, gain] of [['kalk', 'marble_cliff_06', 1], ['basalt', 'marble_cliff_02', 0.94]]) {
  const lum = await grey(`${tex}_diff_2k.jpg`), aom = await grey(`${tex}_ao_2k.jpg`), h = await grey(`${tex}_disp_2k.jpg`);
  // Helligkeit: große Flecken der Aufnahme (Rost, Flechten) nur halb, sonst sähe man die Kachel aus der Ferne
  const big = blur(lum, 40), flat = new Float32Array(NN); let m = 0; for (const v of lum) m += v / NN;
  for (let i = 0; i < NN; i++) flat[i] = m + (lum[i] - big[i]) * 1.25 + (big[i] - m) * 0.5;
  const s = Float32Array.from(flat).sort(), l0 = s[Math.floor(NN * 0.012)], l1 = s[Math.floor(NN * 0.985)];
  // Relief: Gefälle statt Höhe (eine 8-Bit-Höhe zerfällt aus der Nähe in Höhenlinien). Blöcke (σ 4) tragen die Form, Kanten (σ 1,3) den Bruch, die Helligkeit die feinen Risse
  const A = slopeOf(blur(h, 4)), Bk = slopeOf(blur(h, 1.3)), D = slopeOf(blur(flat, 1.2)), ra = rms(A), rb = rms(Bk), rd = rms(D);
  const code = (k, i) => { const v = (A[k][i] / ra) * 0.34 + (Bk[k][i] / rb) * 0.32 + (D[k][i] / rd) * 0.13; return Math.round(255 * (0.5 + (Math.tanh(v / 1.25) * 1.25) / (2 * GMAX))); };
  // Tiefe: Höhe ohne die großen Wellen der Wand, dazu die Klüfte aus der Verdeckung
  const hs = blur(h, 1.6), hb = blur(h, 70), dep = new Float32Array(NN); for (let i = 0; i < NN; i++) dep[i] = -(hs[i] - hb[i]) - (aom[i] - 200) * 0.22;
  const depth = rank(blur(dep, 1.2)), px = Buffer.alloc(NN * 4);
  let mr = 0;
  for (let i = 0; i < NN; i++) {
    const l = Math.max(0, Math.min(1, (flat[i] - l0) / (l1 - l0)));
    px[i * 4] = Math.round(255 * Math.min(1, l * gain * (0.35 + 0.65 * (aom[i] / 255)))); mr += px[i * 4] / NN / 255;
    px[i * 4 + 1] = code(0, i); px[i * 4 + 2] = Math.round(26 + 229 * depth[i]); px[i * 4 + 3] = code(1, i);
  }
  const r = await sharp(px, { raw: { width: N, height: N, channels: 4 } }).webp({ quality: 88, alphaQuality: 92, effort: 6, smartSubsample: true }).toFile(path.join(out, `hang_${id}.webp`));
  console.log(id, Math.round(r.size / 1024) + ' KB', 'Mittel R', mr.toFixed(2));
  if (process.argv[3]) for (const c of [0, 2, 1]) shots.push(await sharp(Buffer.from(Uint8Array.from({ length: NN }, (_, i) => px[i * 4 + c])), { raw: { width: N, height: N, channels: 1 } }).resize(640).png().toBuffer());
}
if (process.argv[3]) await sharp({ create: { width: 1920, height: 1280, channels: 3, background: '#000' } }).composite(shots.map((input, i) => ({ input, left: (i % 3) * 640, top: Math.floor(i / 3) * 640 }))).jpeg({ quality: 88 }).toFile(process.argv[3]);
