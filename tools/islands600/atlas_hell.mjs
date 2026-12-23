// Insel-Kit 6.0 – Fels-Atlas entschatten: die Farbkarte trägt die Verdeckung der Klüfte und Unterseiten schon in sich, dazu kommen ORM-Verdeckung und Bild-Verdeckung.
// Dreifach gerechnet standen Findlinge auf der Schattenseite kohlschwarz in der Wiese. Dunkle Stellen steigen auf einer weichen Kurve (Farbton bleibt), helle ab KNIE nicht.
// Aufruf: node tools/islands600/atlas_hell.mjs   (Rohbild einmalig nach natur/<atlas>_c_roh.png, schreibt natur/<atlas>_c.png und die WebP-Karte)
import fs from 'node:fs'; import sharp from 'sharp';
const N = 'qa_tmp/600_aaa_masterwork/c/kit/natur/', Z = 'public/assets/world/islands_600/';
const lin = Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }), srgb = (x) => Math.round(255 * Math.min(1, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
for (const [a, KNIE, EXP, MAX] of [['kalk', 0.24, 0.58, 470e3], ['basalt', 0.09, 0.7, 465e3]]) {
  const roh = `${N}${a}_c_roh.png`; if (!fs.existsSync(roh)) fs.copyFileSync(`${N}${a}_c.png`, roh);
  const { data, info } = await sharp(roh).removeAlpha().raw().toBuffer({ resolveWithObject: true }); let m0 = 0, m1 = 0;
  for (let i = 0; i < data.length; i += 3) {
    const r = lin[data[i]], g = lin[data[i + 1]], b = lin[data[i + 2]], L = 0.2126 * r + 0.7152 * g + 0.0722 * b; m0 += L;
    const k = L < KNIE ? KNIE * (Math.max(L, 0.004) / KNIE) ** EXP / Math.max(L, 0.004) : 1; m1 += L * k;
    data[i] = srgb(r * k); data[i + 1] = srgb(g * k); data[i + 2] = srgb(b * k);
  }
  const bild = () => sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }); await bild().png().toFile(`${N}${a}_c.png`);
  let q = 96, out; do { out = await bild().webp({ smartSubsample: true, effort: 6, quality: q }).toBuffer(); q -= 2; } while (out.length > MAX && q > 40);
  fs.writeFileSync(`${Z}${a}_c.webp`, out); console.log(a, 'Rückstrahlung', (m0 / (data.length / 3)).toFixed(3), '→', (m1 / (data.length / 3)).toFixed(3), 'Güte', q + 2, Math.round(out.length / 1024) + ' KB');
}
