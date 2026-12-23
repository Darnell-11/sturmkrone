// 6.0 – Geschnitzte Namensbretter am Heckspiegel des Titelschiffs („STURM“ und „KRONE“, dazwischen sitzt das Wappen).
// Zeichnet Schrift (IM Fell English SC, liegt im Projekt) und Akanthus-Ranken als Maske, rechnet daraus über den Abstand zur Kante ein
// Schnitzrelief und schreibt Albedo, Normalkarte und ORM als WebP: node tools/title600/namensbrett.mjs
import fs from 'node:fs';
import sharp from 'sharp';

const FONT = 'node_modules/@fontsource/im-fell-english-sc/files/im-fell-english-sc-latin-400-normal.woff2';
const OUT = 'public/assets/world/title600/';
/** Brett in Metern (wie `BOARD` in src/world/titleStern.ts) und Rechenauflösung je Brett; am Ende auf 1024 × 256 verkleinert */
const M = { w: 3.37, h: 0.83 }, W = 3072, H = 768, kx = W / M.w, ky = H / M.h;
const S = { w: 1024, h: 256 };

/** Schriftzug als Maske, Höhe der Großbuchstaben in Metern */
async function word(text, capM) {
  const big = await sharp({ text: { text: `<span letter_spacing="14000">${text}</span>`, font: 'IM Fell English SC', fontfile: FONT, width: 6000, height: 900, rgba: true } }).png().toBuffer();
  const trimmed = await sharp(big).extractChannel('alpha').trim({ background: '#000', threshold: 20 }).png().toBuffer({ resolveWithObject: true });
  const hp = Math.round(capM * ky), wp = Math.round((trimmed.info.width / trimmed.info.height) * capM * kx);
  return { img: await sharp(trimmed.data).resize(wp, hp, { fit: 'fill' }).png().toBuffer(), w: wp, h: hp };
}

/** Teil einer Ranke: Fläche zwischen zwei Rändern entlang einer Mittellinie mit Breitenverlauf */
function strip(line, width) {
  const L = [], R = [];
  line.forEach(([x, y], k) => { const [x0, y0] = line[Math.max(0, k - 1)], [x1, y1] = line[Math.min(line.length - 1, k + 1)], l = Math.hypot(x1 - x0, y1 - y0) || 1, w = width(k / (line.length - 1)); L.push([x - (y1 - y0) / l * w, y + (x1 - x0) / l * w]); R.unshift([x + (y1 - y0) / l * w, y - (x1 - x0) / l * w]); });
  return [...L, ...R];
}
/** Akanthus-Blatt: aus dem Stiel heraus nach außen gebogen, dreilappig */
function leaf(x, y, ang, bend, len) {
  const mid = (k0, l, b) => { const q = []; for (let k = 0; k <= 14; k++) { const u = k / 14, a = ang + k0 + b * u; q.push(k ? [q[k - 1][0] + Math.cos(a) * l / 14, q[k - 1][1] + Math.sin(a) * l / 14] : [x, y]); } return q; };
  const shape = (l) => (u) => l * 0.17 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + u * 0.92)), 0.8) * (1 - 0.35 * u);
  return [strip(mid(0, len, bend), shape(len)), strip(mid(-Math.sign(bend) * 0.75, len * 0.62, bend * 0.8), shape(len * 0.7)), strip(mid(Math.sign(bend) * 0.6, len * 0.55, bend * 1.1), shape(len * 0.62))];
}
/** S-Ranke um (cx, cy): zwei punktgespiegelte Voluten mit Auge, Blätter an den Außenseiten; `dir` ±1 spiegelt */
function scroll(cx, cy, dir) {
  const p = [], R0 = 0.155, PH = 1.02, END = 9.6;
  for (const f of [1, -1]) {
    const c = [-Math.cos(PH) * R0, -Math.sin(PH) * R0], at = (a) => { const r = R0 * Math.exp(-0.17 * a); return [cx + dir * f * (c[0] + Math.cos(PH + a) * r), cy + f * (c[1] + Math.sin(PH + a) * r)]; };
    const line = []; for (let a = 0; a <= END; a += 0.08) line.push(at(a));
    p.push(strip(line, (u) => 0.0185 * (1 - 0.62 * u)));
    const [ex, ey] = at(END), eye = []; for (let k = 0; k < 24; k++) eye.push([ex + Math.cos(k / 24 * 6.2832) * 0.03, ey + Math.sin(k / 24 * 6.2832) * 0.03]);
    p.push(eye);
    for (const [a, len] of [[0.15, 0.17], [1.25, 0.135], [2.3, 0.1], [3.3, 0.075]]) {
      const [x, y] = at(a), [x2, y2] = at(a + 0.01), t = Math.atan2(y2 - y, x2 - x), out = Math.sign((x2 - x) * (y - (cy + f * c[1])) - (y2 - y) * (x - (cx + dir * f * c[0]))) || 1;
      p.push(...leaf(x, y, t + Math.PI + out * 0.5, out * 1.15, len));
    }
  }
  return p;
}

async function mask(text) {
  const t = await word(text, 0.47), half = t.w / kx / 2, mid = M.h * 0.5, polys = [];
  for (const dir of [-1, 1]) {
    polys.push(...scroll(M.w / 2 + dir * (half + 0.3), M.h * 0.5, -dir));
    // Ausläufer zum Rand: Stiel mit zwei Blättern und zwei Perlen
    const x0 = M.w / 2 + dir * (half + 0.53), line = []; for (let k = 0; k <= 20; k++) line.push([x0 + dir * k * 0.0105, M.h * 0.5 + 0.018 * Math.sin(k * 0.32)]);
    polys.push(strip(line, (u) => 0.012 * (1 - 0.5 * u)), ...leaf(x0 + dir * 0.03, M.h * 0.5, dir > 0 ? -0.85 : Math.PI + 0.85, dir * 0.7, 0.16), ...leaf(x0 + dir * 0.03, M.h * 0.5, dir > 0 ? 0.85 : Math.PI - 0.85, -dir * 0.7, 0.16));
    for (let i = 0; i < 2; i++) { const r = 0.022 - i * 0.006, c = [x0 + dir * (0.24 + i * 0.044), M.h * 0.5], q = []; for (let k = 0; k < 20; k++) q.push([c[0] + Math.cos(k / 20 * 6.2832) * r, c[1] + Math.sin(k / 20 * 6.2832) * r]); polys.push(q); }
  }
  const path = polys.map((q) => `<path d="M${q.map(([x, y]) => `${(x * kx).toFixed(1)} ${(y * ky).toFixed(1)}`).join('L')}Z"/>`).join('');
  const beads = []; for (let x = 0.09; x < M.w - 0.06; x += 0.0605) for (const y of [0.055, M.h - 0.055]) beads.push(`<ellipse cx="${x * kx}" cy="${y * ky}" rx="${0.0235 * kx}" ry="${0.0235 * ky}"/>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#000"/><g fill="#fff">${path}${beads.join('')}</g></svg>`;
  const { data } = await sharp(Buffer.from(svg)).composite([{ input: await sharp(t.img).toColourspace('b-w').joinChannel([await sharp(t.img).png().toBuffer(), await sharp(t.img).png().toBuffer()]).png().toBuffer(), left: Math.round(W / 2 - t.w / 2), top: Math.round(mid * ky - t.h / 2), blend: 'lighten' }]).removeAlpha().extractChannel(0).raw().toBuffer({ resolveWithObject: true });
  console.log(text, 'Schrift', (t.w / kx).toFixed(2), 'm breit');
  return data;
}

/** Abstand zur nächsten 0 (Felzenszwalb), in Metern */
function edt(m) {
  const INF = 1e12, f = new Float64Array(W * H);
  for (let i = 0; i < f.length; i++) f[i] = m[i] > 127 ? INF : 0;
  const line = (n, get, set, k2) => {
    const v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n); for (let i = 0; i < n; i++) g[i] = get(i);
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) { let s; do { s = ((g[q] + k2 * q * q) - (g[v[k]] + k2 * v[k] * v[k])) / (2 * k2 * (q - v[k])); } while (s <= z[k] && --k >= 0); k++; v[k] = q; z[k] = s; z[k + 1] = INF; }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const d = q - v[k]; set(q, k2 * d * d + g[v[k]]); }
  };
  for (let x = 0; x < W; x++) line(H, (y) => f[y * W + x], (y, q) => { f[y * W + x] = q; }, 1 / (ky * ky));
  for (let y = 0; y < H; y++) line(W, (x) => f[y * W + x], (x, q) => { f[y * W + x] = q; }, 1 / (kx * kx));
  for (let i = 0; i < f.length; i++) f[i] = Math.sqrt(f[i]);
  return f;
}
const hash = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, s = (t) => t * t * (3 - 2 * t), h = (a, b) => hash(a * 1.7 + b * 57.3); return (h(i, j) * (1 - s(u)) + h(i + 1, j) * s(u)) * (1 - s(v)) + (h(i, j + 1) * (1 - s(u)) + h(i + 1, j + 1) * s(u)) * s(v); };

async function board(text) {
  const m = await mask(text), d = edt(m), h = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, X = x / kx, Y = y / ky, t = Math.min(1, d[i] / 0.022);
    // gewölbtes Schnitzprofil mit Messerspuren, Brett mit Faserung und eingelassenem Feld
    const relief = 0.02 * Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t))) + (d[i] > 0 ? 0.0011 * noise(X * 60, Y * 60) : 0);
    const grain = 0.0009 * noise(X * 9, Y * 210) + 0.0006 * noise(X * 30, Y * 520);
    const e = Math.min(X, M.w - X, Y, M.h - Y), rim = 0.012 * (1 - Math.min(1, Math.max(0, (e - 0.018) / 0.014)));
    h[i] = relief + grain + rim;
  }
  // AO: Unterschied zum geglätteten Relief
  const f8 = Buffer.alloc(W * H); for (let i = 0; i < h.length; i++) f8[i] = Math.min(255, h[i] / 0.034 * 255);
  const wide = await sharp(f8, { raw: { width: W, height: H, channels: 1 } }).blur(16).raw().toBuffer(), near = await sharp(f8, { raw: { width: W, height: H, channels: 1 } }).blur(5).raw().toBuffer();
  const A = Buffer.alloc(W * H * 3), N = Buffer.alloc(W * H * 3), O = Buffer.alloc(W * H * 3);
  const at = (x, y) => h[Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, X = x / kx, Y = y / ky, gold = Math.min(1, d[i] / 0.0018);
    const gx = (at(x + 1, y) - at(x - 1, y)) * kx / 2 * 0.9, gy = (at(x, y + 1) - at(x, y - 1)) * ky / 2 * 0.9, l = Math.hypot(gx, gy, 1);
    N[i * 3] = Math.round((-gx / l * 0.5 + 0.5) * 255); N[i * 3 + 1] = Math.round((gy / l * 0.5 + 0.5) * 255); N[i * 3 + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
    const cav = Math.max(0, Math.min(1, 1 - (wide[i] - f8[i]) / 110 - Math.max(0, near[i] - f8[i]) / 90)), wear = noise(X * 22, Y * 22) * 0.6 + noise(X * 70, Y * 70) * 0.4;
    const g = [232 - 26 * wear, 164 - 30 * wear, 58 - 18 * wear], dirt = 0.42 + 0.58 * cav * Math.min(1, 0.35 + d[i] / 0.012);
    const fib = 0.72 + 0.5 * noise(X * 7, Y * 190), w = [34 * fib, 21 * fib, 16 * fib];
    for (let c = 0; c < 3; c++) A[i * 3 + c] = Math.max(0, Math.min(255, w[c] * (0.55 + 0.45 * cav) * (1 - gold) + g[c] * dirt * gold));
    O[i * 3] = Math.round(255 * (0.4 + 0.6 * cav)); O[i * 3 + 1] = Math.round(255 * (gold > 0.5 ? 0.62 + 0.25 * wear : 0.82 + 0.12 * wear)); O[i * 3 + 2] = Math.round(255 * gold);
  }
  const small = (b) => sharp(b, { raw: { width: W, height: H, channels: 3 } }).resize(S.w, S.h, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer();
  return [await small(A), await small(N), await small(O)];
}
const L = await board('STURM'), R = await board('KRONE');
for (const [k, name, q] of [[0, 'albedo', 90], [1, 'normal', 94], [2, 'orm', 88]]) {
  const buf = Buffer.concat([L[k], R[k]]);
  await sharp(buf, { raw: { width: S.w, height: S.h * 2, channels: 3 } }).webp({ quality: q, effort: 6 }).toFile(`${OUT}namensbrett_${name}.webp`);
  console.log(name, fs.statSync(`${OUT}namensbrett_${name}.webp`).size);
}
