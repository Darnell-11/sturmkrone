// 4.9.6e-Fix – echte Oberflächen ohne Download: polierter Marmor (Kathedralen-Boden) und geknüpfter Teppichflor (Läufer), nahtlos kachelnd.
// Aufruf: node tools/world/genSurfaces.mjs  →  public/assets/world/harbor_496d/tex/{marmor,gewebe}_{c,m}.webp + Einträge in sets.json
// Farbe: sRGB, Mittel ≈ 1/gain (linear, wie die Poly-Haven-Sätze); Karte: R = 1, G = Rauheit, B = Höhe (wie `RealSurface.ormh`).
import sharp from 'sharp';
import { readFileSync, writeFileSync } from 'node:fs';

const DIR = 'public/assets/world/harbor_496d/tex/';

// ---------- nahtloses Rauschen (Werte-Rauschen auf einem Torus: P Zellen je Kachel) ----------
function hash(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(u, v, P, seed) {
  const x = u * P, y = v * P, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const m = (i) => ((i % P) + P) % P;
  const a = hash(m(ix), m(iy), seed), b = hash(m(ix + 1), m(iy), seed), c = hash(m(ix), m(iy + 1), seed), d = hash(m(ix + 1), m(iy + 1), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(u, v, P, oct, seed) {
  let s = 0, a = 0.5, t = 0;
  for (let o = 0; o < oct; o++) { s += a * vnoise(u, v, P << o, seed + o * 17); t += a; a *= 0.5; }
  return s / t;
}
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const srgb = (l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055);

/** Zufall mit festem Startwert (Kratzer, Knoten) */
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

async function save(name, W, H, ch, data) {
  await sharp(Buffer.from(data), { raw: { width: W, height: H, channels: ch } }).webp({ quality: name.endsWith('_c') ? 86 : 90, effort: 6 }).toFile(`${DIR}${name}.webp`);
}

/** Farbbild (linear 0 … 1, 3 Kanäle) → sRGB-Bytes; liefert 1/Mittel (linear) */
function toBytes(col) {
  const out = new Uint8Array(col.length);
  let s = 0;
  for (let i = 0; i < col.length; i++) { const c = clamp(col[i]); s += c; out[i] = Math.round(srgb(c) * 255); }
  return { bytes: out, gain: col.length / s };
}

// ---------- Marmor: 2048² Farbe auf 3,0 m, 1024² Karte ----------
async function marble() {
  const N = 2048, M = 1024, col = new Float32Array(N * N * 3), rough = new Float32Array(N * N), hgt = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, i = y * N + x;
      // Fluss des Steins: verwirbelte Koordinaten (alle Rauschen nahtlos, Bänder mit ganzzahligen Umläufen je Kachel)
      const wx = fbm(u, v, 3, 5, 31) - 0.5, wy = fbm(u, v, 3, 5, 37) - 0.5;
      const qu = u + 0.22 * wx, qv = v + 0.22 * wy;
      // weiche Wolken im warmen Weiß (verwirbelt) und breite, blasse Grau-Schlieren entlang des Flusses
      const cl = fbm(qu, qv, 3, 6, 11), cl2 = fbm(u + 0.37, v + 0.11, 6, 5, 23);
      const ps = 2 * Math.PI * (1 * u + 2 * v) + 7.0 * wx + 3.0 * wy;
      const streak = Math.exp(-Math.pow(Math.sin(ps) / 0.45, 2)) * smooth(0.3, 0.7, fbm(u, v, 3, 4, 45));
      // Hauptadern: Kern scharf, Hof weich; Nebenadern als verzweigtes Netz (Grate eines verwirbelten Rauschens); feine Haaradern
      const pa = 2 * Math.PI * (2 * u + 1 * v) + 9.5 * wx + 4.0 * wy;
      const sa = Math.abs(Math.sin(pa)), ma = smooth(0.32, 0.68, fbm(u, v, 4, 3, 47));
      const va = (Math.exp(-Math.pow(sa / 0.035, 2)) + 0.35 * Math.exp(-Math.pow(sa / 0.16, 2))) * ma;
      const rg = Math.abs(fbm(qu * 1.0 + 0.13, qv, 4, 5, 71) - 0.5);
      const vb = (1 - smooth(0.0, 0.018, rg)) * smooth(0.42, 0.72, fbm(u, v, 5, 3, 53)) * 0.8;
      const pc = 2 * Math.PI * (5 * u - 3 * v) + 5.0 * (fbm(u, v, 7, 4, 43) - 0.5);
      const vc = Math.exp(-Math.pow(Math.abs(Math.sin(pc)) / 0.012, 2)) * smooth(0.5, 0.8, fbm(u, v, 6, 3, 59)) * 0.4;
      const vein = clamp(va + vb + vc);
      // Kristallkorn (fein) und Abnutzung: matte, minimal hellere Flecken (Laufspuren)
      const grain = fbm(u, v, 384, 2, 91) - 0.5;
      const wear = smooth(0.58, 0.78, fbm(u, v, 2, 4, 61));
      let r = 0.875 + 0.16 * (cl - 0.5) + 0.06 * (cl2 - 0.5) - 0.07 * streak + 0.025 * grain;
      let g = r - 0.012 - 0.01 * (cl - 0.5), b = r - 0.04 - 0.02 * (cl - 0.5);
      // Ader: kühles Grau mit einem Hauch Grün
      const vk = 0.42 + 0.2 * (1 - clamp(va));
      const vm = Math.min(0.72, vein * 0.72);
      r = r * (1 - vm) + vk * 0.9 * vm; g = g * (1 - vm) + vk * 0.93 * vm; b = b * (1 - vm) + vk * 0.92 * vm;
      r += wear * 0.025; g += wear * 0.025; b += wear * 0.02;
      col[i * 3] = lin(clamp(r)); col[i * 3 + 1] = lin(clamp(g)); col[i * 3 + 2] = lin(clamp(b));
      rough[i] = 0.16 + 0.08 * vein + 0.22 * wear + 0.03 * cl2 + 0.02 * grain;
      hgt[i] = 0.56 - 0.1 * vein - 0.04 * wear + 0.02 * (cl2 - 0.5) + 0.03 * grain;
    }
  }
  // Kratzer: kurze, leicht gebogene Linien (rauer, minimal tiefer, eine Spur heller)
  const R = rng(97);
  for (let k = 0; k < 1400; k++) {
    let x = R() * N, y = R() * N, a = R() * Math.PI * 2;
    const len = 4 + R() * 26, bend = (R() - 0.5) * 0.06, w = 0.35 + R() * 0.5;
    for (let s = 0; s < len; s += 0.5) {
      a += bend; x += Math.cos(a) * 0.5; y += Math.sin(a) * 0.5;
      const xi = ((Math.floor(x) % N) + N) % N, yi = ((Math.floor(y) % N) + N) % N, i = yi * N + xi;
      rough[i] = Math.max(rough[i], 0.32 + 0.25 * w); hgt[i] -= 0.05 * w;
      for (let c = 0; c < 3; c++) col[i * 3 + c] = Math.min(1, col[i * 3 + c] * (1 + 0.08 * w));
    }
  }
  const { bytes, gain } = toBytes(col);
  await save('marmor_c', N, N, 3, bytes);
  // Karte in halber Auflösung (2 × 2 gemittelt)
  const m = new Uint8Array(M * M * 3);
  let rs = 0;
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
    let rr = 0, hh = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = (y * 2 + dy) * N + x * 2 + dx; rr += rough[i]; hh += hgt[i]; }
    rr = clamp(rr / 4); hh = clamp(hh / 4); rs += rr;
    const o = (y * M + x) * 3;
    m[o] = 255; m[o + 1] = Math.round(rr * 255); m[o + 2] = Math.round(hh * 255);
  }
  await save('marmor_m', M, M, 3, m);
  return { size: 3.0, gain: +gain.toFixed(3), rough: +(rs / (M * M)).toFixed(3) };
}

// ---------- Teppichflor: 512² auf 0,45 m (Knoten 8,8 mm – grob genug, dass man ihn aus Laufhöhe sieht –, Abrash-Bänder, Faserrauschen) ----------
async function pile() {
  const N = 512, K = 51, col = new Float32Array(N * N * 3), m = new Uint8Array(N * N * 3);
  const R = rng(131), kv = new Float32Array(K * K);
  for (let i = 0; i < K * K; i++) kv[i] = R();
  let rs = 0;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, i = y * N + x;
      // Knoten: je Zelle eine Kuppel, Reihen leicht versetzt (geknüpft, nicht gewebt)
      const gy = v * K, row = Math.floor(gy), gx = u * K + (row & 1) * 0.5, cx = Math.floor(gx), fx = gx - cx - 0.5, fy = gy - row - 0.5;
      const dome = clamp(1 - (fx * fx * 1.4 + fy * fy * 0.75) * 3.0);
      const kn = kv[(row % K) * K + (((cx % K) + K) % K)];
      // Abrash: waagrechte Farbbänder (handgefärbte Wollpartien) und Faserrauschen
      const ab = fbm(0.5, v, 7, 3, 151), fib = fbm(u, v, 64, 3, 157) * 0.6 + fbm(u, 0.5, 192, 2, 163) * 0.4;
      const k = 0.74 + 0.16 * dome + 0.08 * (kn - 0.5) + 0.12 * (ab - 0.5) + 0.14 * (fib - 0.5);
      col[i * 3] = lin(clamp(k * 1.0)); col[i * 3 + 1] = lin(clamp(k * 0.985)); col[i * 3 + 2] = lin(clamp(k * 0.96));
      const rr = 0.9 + 0.06 * (1 - dome);
      rs += rr;
      m[i * 3] = 255; m[i * 3 + 1] = Math.round(clamp(rr) * 255); m[i * 3 + 2] = Math.round(clamp(0.3 + 0.6 * dome + 0.1 * (fib - 0.5)) * 255);
    }
  }
  const { bytes, gain } = toBytes(col);
  await save('gewebe_c', N, N, 3, bytes);
  await save('gewebe_m', N, N, 3, m);
  return { size: 0.45, gain: +gain.toFixed(3), rough: +(rs / (N * N)).toFixed(3) };
}

// Einträge in sets.json einsetzen, ohne die übrige Datei umzuformatieren (Zeilenenden und Zahlenschreibweise bleiben)
function upsert(raw, key, obj) {
  const nl = raw.includes('\r\n') ? '\r\n' : '\n';
  const body = Object.entries(obj).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',' + nl);
  const block = ` ${JSON.stringify(key)}: {${nl}${body}${nl} }`;
  const re = new RegExp(` "${key}": \\{[^}]*\\}`);
  if (re.test(raw)) return raw.replace(re, block);
  const end = raw.lastIndexOf('}');
  return raw.slice(0, raw.lastIndexOf('}', end - 1) + 1) + ',' + nl + block + nl + raw.slice(end);
}
let raw = readFileSync(`${DIR}sets.json`, 'utf8');
const mb = await marble();
raw = upsert(raw, 'marmor', { ...mb, uv: false, src: 'tools/world/genSurfaces.mjs (prozedural)', license: 'eigen' });
const pl = await pile();
raw = upsert(raw, 'gewebe', { ...pl, uv: false, src: 'tools/world/genSurfaces.mjs (prozedural)', license: 'eigen' });
JSON.parse(raw);
writeFileSync(`${DIR}sets.json`, raw);
console.log('marmor', mb, 'gewebe', pl);
