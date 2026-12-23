// Bilder blockweise verdichten (BC1 = Farbe und Masken mit 4 Bit, BC5 = Relief mit 8 Bit je Bildpunkt): die Grafikkarte liest sie direkt, ein Bild mit
// 4096 × 1664 Punkten belegt so 4,5 statt 36,4 MB. Rein (kein DOM, kein three.js), läuft im Worker `blockWorker.ts` und in den Tests.

export interface PackedLevel { data: Uint8Array; width: number; height: number }

const TO_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; TO_LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
const TO_SRGB = new Uint8Array(4097);
for (let i = 0; i < 4097; i++) { const c = i / 4096; TO_SRGB[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); }

/** Halb so großes Bild (RGBA); Farben werden in linearem Licht gemittelt, sonst dunkeln feine Muster in der Ferne ab */
export function halve(s: Uint8Array | Uint8ClampedArray, w: number, h: number, srgb: boolean): Uint8Array {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), o = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = (Math.min(h - 1, y * 2) * w + Math.min(w - 1, x * 2)) * 4, b = (Math.min(h - 1, y * 2) * w + Math.min(w - 1, x * 2 + 1)) * 4, c = (Math.min(h - 1, y * 2 + 1) * w + Math.min(w - 1, x * 2)) * 4, d = (Math.min(h - 1, y * 2 + 1) * w + Math.min(w - 1, x * 2 + 1)) * 4, q = (y * W + x) * 4;
    for (let k = 0; k < 3; k++) o[q + k] = srgb ? TO_SRGB[((TO_LIN[s[a + k]] + TO_LIN[s[b + k]] + TO_LIN[s[c + k]] + TO_LIN[s[d + k]]) * 1024 + 0.5) | 0] : (s[a + k] + s[b + k] + s[c + k] + s[d + k] + 2) >> 2;
    o[q + 3] = 255;
  }
  return o;
}

const B = new Float32Array(48), IDX = new Uint8Array(16), BEST = new Uint8Array(16), PAL = new Float32Array(12), E = new Float32Array(6);
const q565 = (r: number, g: number, b: number) => (Math.max(0, Math.min(31, Math.round(r * 31 / 255))) << 11) | (Math.max(0, Math.min(63, Math.round(g * 63 / 255))) << 5) | Math.max(0, Math.min(31, Math.round(b * 31 / 255)));
const unq = (c: number, o: number) => { const r = c >> 11, g = (c >> 5) & 63, b = c & 31; PAL[o] = (r << 3) | (r >> 2); PAL[o + 1] = (g << 2) | (g >> 4); PAL[o + 2] = (b << 3) | (b >> 2); };

/** Beste Farbe der Vierer-Palette je Punkt; Rückgabe = quadratischer Fehler */
function fit(c0: number, c1: number): number {
  unq(c0, 0); unq(c1, 3);
  for (let k = 0; k < 3; k++) { PAL[6 + k] = (2 * PAL[k] + PAL[3 + k]) / 3; PAL[9 + k] = (PAL[k] + 2 * PAL[3 + k]) / 3; }
  let sum = 0;
  for (let i = 0; i < 16; i++) {
    const r = B[i * 3], g = B[i * 3 + 1], b = B[i * 3 + 2];
    let m = 1e9, j = 0;
    for (let p = 0; p < 4; p++) { const x = r - PAL[p * 3], y = g - PAL[p * 3 + 1], z = b - PAL[p * 3 + 2], d = 3 * x * x + 6 * y * y + z * z; if (d < m) { m = d; j = p; } }
    IDX[i] = j; sum += m;
  }
  return sum;
}

/** Ein Block aus `B` nach `out[o …]`: Hauptachse der Farben, danach die Endpunkte zweimal nach kleinsten Quadraten nachziehen */
function block1(out: Uint8Array, o: number) {
  let mr = 0, mg = 0, mb = 0;
  for (let i = 0; i < 48; i += 3) { mr += B[i]; mg += B[i + 1]; mb += B[i + 2]; }
  mr /= 16; mg /= 16; mb /= 16;
  let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
  for (let i = 0; i < 48; i += 3) { const r = B[i] - mr, g = B[i + 1] - mg, b = B[i + 2] - mb; rr += r * r; rg += r * g; rb += r * b; gg += g * g; gb += g * b; bb += b * b; }
  let c0: number, c1: number, err: number;
  if (rr + gg + bb < 8) { c0 = c1 = q565(mr, mg, mb); err = fit(c0, c1); BEST.set(IDX); }
  else {
    let x = rr + rg + rb, y = rg + gg + gb, z = rb + gb + bb;
    if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 1e-3) { x = 1; y = -1; z = 0; }
    for (let i = 0; i < 5; i++) { const n = 1 / (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) || 1), a = x * n, b = y * n, c = z * n; x = rr * a + rg * b + rb * c; y = rg * a + gg * b + gb * c; z = rb * a + gb * b + bb * c; }
    const n = 1 / (Math.hypot(x, y, z) || 1); x *= n; y *= n; z *= n;
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < 48; i += 3) { const t = (B[i] - mr) * x + (B[i + 1] - mg) * y + (B[i + 2] - mb) * z; if (t < lo) lo = t; if (t > hi) hi = t; }
    const s = (hi - lo) / 32; lo += s; hi -= s;
    c0 = q565(mr + x * hi, mg + y * hi, mb + z * hi); c1 = q565(mr + x * lo, mg + y * lo, mb + z * lo);
    err = fit(c0, c1); BEST.set(IDX);
    for (let it = 0; it < 2 && err > 40; it++) {
      let aa = 0, ab = 0, b2 = 0; E.fill(0);
      for (let i = 0; i < 16; i++) { const j = BEST[i], a = j === 0 ? 1 : j === 1 ? 0 : j === 2 ? 2 / 3 : 1 / 3, b = 1 - a; aa += a * a; ab += a * b; b2 += b * b; for (let k = 0; k < 3; k++) { E[k] += a * B[i * 3 + k]; E[3 + k] += b * B[i * 3 + k]; } }
      const det = aa * b2 - ab * ab;
      if (Math.abs(det) < 1e-4) break;
      const u = q565((E[0] * b2 - E[3] * ab) / det, (E[1] * b2 - E[4] * ab) / det, (E[2] * b2 - E[5] * ab) / det), v = q565((E[3] * aa - E[0] * ab) / det, (E[4] * aa - E[1] * ab) / det, (E[5] * aa - E[2] * ab) / det);
      const e = fit(u, v);
      if (e >= err) break;
      err = e; c0 = u; c1 = v; BEST.set(IDX);
    }
  }
  // c0 > c1 wählt die Palette ohne Durchsicht: sonst Endpunkte tauschen
  let flip = 0;
  if (c0 < c1) { const t = c0; c0 = c1; c1 = t; flip = 1; } else if (c0 === c1) { BEST.fill(0); }
  out[o] = c0 & 255; out[o + 1] = c0 >> 8; out[o + 2] = c1 & 255; out[o + 3] = c1 >> 8;
  for (let r = 0; r < 4; r++) { let v = 0; for (let i = 0; i < 4; i++) v |= (BEST[r * 4 + i] ^ flip) << (i * 2); out[o + 4 + r] = v; }
}

/** Ein Kanal (8 Zwischenstufen) des Blocks nach `out[o …]` */
function block4(k: number, out: Uint8Array, o: number) {
  let lo = 255, hi = 0;
  for (let i = 0; i < 16; i++) { const v = B[i * 3 + k]; if (v < lo) lo = v; if (v > hi) hi = v; }
  out[o] = hi; out[o + 1] = lo;
  let bits = 0, n = 0, w = o + 2; const s = hi > lo ? 7 / (hi - lo) : 0;
  for (let i = 0; i < 16; i++) {
    const t = Math.round((hi - B[i * 3 + k]) * s), j = t === 0 ? 0 : t === 7 ? 1 : t + 1;
    bits |= j << n; n += 3;
    while (n >= 8) { out[w++] = bits & 255; bits >>= 8; n -= 8; }
  }
}

/** Eine Bildstufe verdichten */
export function packLevel(s: Uint8Array | Uint8ClampedArray, w: number, h: number, art: 'bc1' | 'bc5'): Uint8Array {
  const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2), size = art === 'bc1' ? 8 : 16, out = new Uint8Array(bw * bh * size);
  for (let y = 0, o = 0; y < bh; y++) for (let x = 0; x < bw; x++, o += size) {
    for (let j = 0, q = 0; j < 4; j++) { const row = Math.min(h - 1, y * 4 + j) * w; for (let i = 0; i < 4; i++, q += 3) { const a = (row + Math.min(w - 1, x * 4 + i)) * 4; B[q] = s[a]; B[q + 1] = s[a + 1]; B[q + 2] = s[a + 2]; } }
    if (art === 'bc1') block1(out, o); else { block4(0, out, o); block4(1, out, o + 8); }
  }
  return out;
}

/** Bild samt allen kleineren Bildstufen verdichten */
export function packImage(s: Uint8Array | Uint8ClampedArray, w: number, h: number, art: 'bc1' | 'bc5', srgb: boolean): PackedLevel[] {
  const out: PackedLevel[] = [];
  for (;;) {
    out.push({ data: packLevel(s, w, h, art), width: w, height: h });
    if (w === 1 && h === 1) return out;
    s = halve(s, w, h, srgb); w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
  }
}

/** Eine Stufe wieder auspacken (nur für Prüfungen) */
export function unpackBc1(d: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  for (let y = 0, o = 0; y < h; y += 4) for (let x = 0; x < w; x += 4, o += 8) {
    unq(d[o] | (d[o + 1] << 8), 0); unq(d[o + 2] | (d[o + 3] << 8), 3);
    for (let k = 0; k < 3; k++) { PAL[6 + k] = (2 * PAL[k] + PAL[3 + k]) / 3; PAL[9 + k] = (PAL[k] + 2 * PAL[3 + k]) / 3; }
    for (let i = 0; i < 16; i++) { const j = (d[o + 4 + (i >> 2)] >> ((i & 3) * 2)) & 3, q = ((y + (i >> 2)) * w + x + (i & 3)) * 4; for (let k = 0; k < 3; k++) out[q + k] = Math.round(PAL[j * 3 + k]); out[q + 3] = 255; }
  }
  return out;
}
