// Ankerglück 6.0 – Pflaster beruhigen: die Aufnahme (3 m Kachel) trägt eine dunkle und eine helle Gegend; von oben wurde daraus ein festes Fleckenraster.
// Die Helligkeit wird je Farbkanal durch ihr weiches Mittel (Streubreite 0,3 m, über die Kachelkante hinweg) geteilt: Steine, Fugen und Moos bleiben, das Raster verschwindet.
// Aufruf: node tools/world/pflaster_ruhig.mjs <ordner mit pflaster_c_roh.webp und pflaster_c_1k_roh.webp>   → public/assets/world/harbor_496d/tex/pflaster_c{,_1k}.webp
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
const roh = process.argv[2] ?? 'qa_tmp/600_aaa_masterwork/c/kit/pflaster', Z = 'public/assets/world/harbor_496d/tex/', KACHEL = 3, STREU = 0.3;
const lin = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }), srgb = (x) => Math.round(255 * Math.min(1, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
/** Weiches Mittel eines gekachelten Felds: drei laufende Kästen je Achse nähern die Glockenkurve an */
function weich(a, n, s) {
  const r = Math.max(1, Math.round(Math.sqrt((s * s * 12) / 3 + 1) / 2 - 0.5)), w = 2 * r + 1; let A = a, B = new Float32Array(n * n);
  for (let lauf = 0; lauf < 6; lauf++) { const quer = lauf % 2 === 0, at = quer ? (i, j) => j * n + i : (i, j) => i * n + j; for (let j = 0; j < n; j++) { let m = 0; for (let q = -r; q <= r; q++) m += A[at((q + n) % n, j)]; for (let i = 0; i < n; i++) { B[at(i, j)] = m / w; m += A[at((i + r + 1) % n, j)] - A[at((i - r + n) % n, j)]; } } [A, B] = [B, A === a ? new Float32Array(n * n) : A]; }
  return A;
}
for (const name of ['pflaster_c', 'pflaster_c_1k']) {
  const { data, info } = await sharp(path.join(roh, `${name}_roh.webp`)).removeAlpha().raw().toBuffer({ resolveWithObject: true }), n = info.width, max = fs.statSync(path.join(roh, `${name}_roh.webp`)).size, zahl = [];
  for (let c = 0; c < 3; c++) {
    const a = new Float32Array(n * n); let m = 0; for (let i = 0; i < n * n; i++) m += a[i] = lin[data[i * 3 + c]]; m /= n * n;
    const w = weich(a, n, (STREU / KACHEL) * n); let s = 0; for (const v of w) s += (v - m) ** 2;
    for (let i = 0; i < n * n; i++) data[i * 3 + c] = srgb(a[i] * Math.min(1.4, Math.max(0.72, m / w[i])));
    zahl.push(`${m.toFixed(3)} ± ${Math.sqrt(s / (n * n)).toFixed(3)}`);
  }
  const bild = () => sharp(data, { raw: { width: n, height: n, channels: 3 } }); let q = 92, out; do { out = await bild().webp({ smartSubsample: true, effort: 6, quality: q }).toBuffer(); q -= 2; } while (out.length > max && q > 40);
  fs.writeFileSync(`${Z}${name}.webp`, out); console.log(name, n, 'Mittel ± weiche Schwankung vorher', zahl.join(' | '), 'Güte', q + 2, Math.round(out.length / 1024), 'KB von', Math.round(max / 1024));
}
