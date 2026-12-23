// Insel-Kit 6.0 – Backfehler im Fels-Atlas entschärfen: an Rissen und Höhlungen liefert das Backen einzelne Stellen mit AO = 0 und Normalen, die in den Fels zeigen
// (im Bild schwarze Löcher). AO bekommt eine weiche Untergrenze, Normalen kippen höchstens ~70°. Aufruf: node tools/islands600/atlas_glatt.mjs <Quellordner> [kalk|basalt …]
import sharp from 'sharp'; const [Q, ...at] = process.argv.slice(2); const Z = 'qa_tmp/600_aaa_masterwork/c/kit/natur/'; if (!Q) throw new Error('Quellordner fehlt (unveränderte Backergebnisse)');
const AO_MIN = 0.26, KNIE = 0.5, NZ_MIN = 0.34; // darüber bleibt alles unverändert
for (const a of at.length ? at : ['kalk', 'basalt']) {
  const lies = async (s) => { const { data, info } = await sharp(`${Q}/${a}_${s}.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, raw: { width: info.width, height: info.height, channels: 3 } }; };
  const o = await lies('orm'), n = await lies('n'); let za = 0, zn = 0;
  for (let i = 0; i < o.data.length; i += 3) { const v = o.data[i] / 255; if (v < KNIE) { const t = v / KNIE; o.data[i] = Math.round(255 * (AO_MIN + (KNIE - AO_MIN) * (t * t * (2 - t) * 0.5 + t * 0.5))); if (v < 0.05) za++; } }
  for (let i = 0; i < n.data.length; i += 3) { let x = n.data[i] / 127.5 - 1, y = n.data[i + 1] / 127.5 - 1, z = n.data[i + 2] / 127.5 - 1; if (z >= NZ_MIN) continue; zn++; const l = Math.hypot(x, y) || 1e-6, r = Math.sqrt(1 - NZ_MIN * NZ_MIN); x *= r / l; y *= r / l; if (l < 0.2) x = y = 0; const k = 1 / Math.hypot(x, y, NZ_MIN); n.data[i] = Math.round((x * k + 1) * 127.5); n.data[i + 1] = Math.round((y * k + 1) * 127.5); n.data[i + 2] = Math.round((NZ_MIN * k + 1) * 127.5); }
  await sharp(o.data, { raw: o.raw }).png().toFile(`${Z}${a}_orm.png`); await sharp(n.data, { raw: n.raw }).png().toFile(`${Z}${a}_n.png`); console.log(a, 'AO unter 5 %:', za, 'Texel, Normalen gekippt:', zn);
}
