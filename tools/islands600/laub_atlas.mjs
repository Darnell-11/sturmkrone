// Insel-Kit 6.0 – Atlas „laub“ (2048²): Zweige als modellierte Nadeln und Blätter, selbst gerastert (Farbe, Normale, Rauheit, Verdeckung, Alpha),
// dazu drei Rinden-Streifen aus CC0-Aufnahmen (waagrecht nahtlos). Ausgabe qa_tmp/…/kit/natur/laub_{c,n,orm}.png
// Aufruf: node tools/islands600/laub_atlas.mjs [kachel …]
import fs from 'node:fs'; import sharp from 'sharp'; import { V, clamp, lerp, smooth, zufall, dreieck } from './raster.mjs';
const Q = 'qa_tmp/600_aaa_masterwork/c/kit/'; const PI = Math.PI;
export const AUS = 2048;
// Kachel: x, y, w, h (Bildpunkte), m = Breite in Metern
export const KACHEL = {
  rinde_nadel: [0, 0, 384, 512, 1.42], rinde_laub: [384, 0, 384, 512, 1.42], rinde_alt: [768, 0, 384, 512, 1.42], tanne_a: [1152, 0, 896, 512, 3.0],
  kiefer_a: [0, 512, 512, 576, 1.16], kiefer_b: [512, 512, 384, 576, 0.86], zyp_a: [896, 512, 320, 576, 0.66], zyp_b: [1216, 512, 320, 576, 0.66], tanne_b: [1536, 512, 512, 576, 1.5],
  eiche_a: [0, 1088, 544, 544, 1.5], eiche_b: [544, 1088, 544, 544, 1.5], olive_a: [1088, 1088, 512, 544, 1.25], olive_b: [1600, 1088, 448, 544, 1.1],
  busch: [0, 1632, 480, 416, 0.9], heide: [480, 1632, 384, 416, 0.8], ginster: [864, 1632, 384, 416, 0.8], gras: [1248, 1632, 544, 416, 0.95], innen: [1792, 1632, 256, 416, 0.9],
};
const RAND = 6;                                                // Bildpunkte Luft zum Nachbarn
/** Kachel-Koordinaten (0 … 1, v nach oben) → Atlas-UV (v nach unten, glTF) */
export const uv = (k, u, v) => { const [x, y, w, h] = KACHEL[k], r = k.startsWith('rinde') ? 0 : 2; return [(x + r + u * (w - 2 * r)) / AUS, (y + r + (1 - v) * (h - 2 * r)) / AUS]; };
const sr = (r, g, b) => [r / 255, g / 255, b / 255];

class Blatt {
  constructor(id, SS = 3) { const [, , w, h, m] = KACHEL[id]; Object.assign(this, { id, SS, W: w * SS, H: h * SS, w, h, r: zufall('laub' + id) }); this.px = (w * SS) / m; this.mw = m; this.mh = (h * SS) / this.px; const n = this.W * this.H; this.Z = new Float32Array(n).fill(-1e9); this.C = new Float32Array(n * 3); this.N = new Float32Array(n * 3); this.R = new Float32Array(n); this.K = new Float32Array(n).fill(1); }
  /** Meter (x rechts von der Mitte, y nach oben ab Unterkante, z zum Betrachter) → Bildpunkte */
  P(p) { return [(p[0] + this.mw / 2) * this.px, (this.mh - p[1]) * this.px, p[2] * this.px]; }
  tri(a, b, c, na, nb, nc, fn) {
    const { Z, C, N, R, K, W, H } = this;
    dreieck(Z, W, H, this.P(a), this.P(b), this.P(c), (i, b0, b1, b2) => {
      let x = na[0] * b0 + nb[0] * b1 + nc[0] * b2, y = na[1] * b0 + nb[1] * b1 + nc[1] * b2, z = na[2] * b0 + nb[2] * b1 + nc[2] * b2; if (z < 0) { x = -x; y = -y; z = -z; } const l = Math.hypot(x, y, z) || 1;
      const o = fn(b0, b1, b2); if (!o) return false; C[i * 3] = o[0]; C[i * 3 + 1] = o[1]; C[i * 3 + 2] = o[2]; R[i] = o[3]; K[i] = o[4] ?? 1; N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l; return true;
    });
  }
  /** Zweig als Rohr */
  rohr(P, r0, r1, c0, c1, seg = 6) {
    const n = P.length; let ring = null;
    for (let i = 0; i < n; i++) {
      const t = V.norm(V.sub(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)])), a = V.norm(V.cross(t, Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), b = V.cross(t, a), r = lerp(r0, r1, i / (n - 1)), q = [];
      for (let j = 0; j <= seg; j++) { const w = (j / seg) * 2 * PI, d = V.add(V.mul(a, Math.cos(w)), V.mul(b, Math.sin(w))); q.push([V.mad(P[i], d, r), d]); }
      if (ring) for (let j = 0; j < seg; j++) { const [A, B, D, E] = [ring[j], ring[j + 1], q[j], q[j + 1]], c = V.mix(c0, c1, i / (n - 1)), k = 0.86 + 0.28 * this.r(); const f = () => [c[0] * k, c[1] * k, c[2] * k, 0.86, 1]; this.tri(A[0], B[0], E[0], A[1], B[1], E[1], f); this.tri(A[0], E[0], D[0], A[1], E[1], D[1], f); }
      ring = q;
    }
  }
  /** Nadel: schmaler Drachen mit Dachkante */
  nadel(p, d, len, br, c0, c1, glanz = 0.52, roll = 0) {
    let s = V.cross(d, [0, 0, 1]); if (V.len(s) < 0.05) s = [1, 0, 0]; s = V.norm(s); if (roll) s = V.dreh(s, d, roll); const n = V.norm(V.cross(s, d)), m = V.mad(p, d, len * 0.42), e = V.mad(p, d, len), l = V.mad(m, s, -br / 2), r = V.mad(m, s, br / 2), nl = V.norm(V.mad(n, s, -0.55)), nr = V.norm(V.mad(n, s, 0.55)); const f = (t0, t1, t2) => (b0, b1, b2) => { const t = t0 * b0 + t1 * b1 + t2 * b2; return [lerp(c0[0], c1[0], t), lerp(c0[1], c1[1], t), lerp(c0[2], c1[2], t), glanz, 1]; };
    this.tri(p, l, e, nl, nl, nl, f(0, 0.4, 1)); this.tri(p, e, r, nr, nr, nr, f(0, 1, 0.4));
  }
  /** Laubblatt: Umriss br(t), Falz, Krümmung, Adern; fl = Fläche nach oben (Normale), c Grundfarbe, u Unterseite */
  laub(p, d, fl, len, br, form, o) {
    const nl = o.n || 10; d = V.norm(d); let n = V.norm(V.sub(fl, V.mul(d, V.dot(fl, d)))); let s = V.cross(d, n); const falz = o.falz ?? 0.25, bieg = o.bieg ?? 0.35, c = o.c, uc = o.u || c, ad = o.adern ?? 6, h = o.heb ?? 0.10; let q = p, dd = d, nn = n; const Rg = [];
    for (let i = 0; i <= nl; i++) { const t = i / nl, w = (form(t) * br) / 2, up = V.mul(nn, w * falz); Rg.push([V.add(V.mad(q, s, -w), up), q, V.add(V.mad(q, s, w), up), V.norm(V.mad(nn, s, falz)), nn, V.norm(V.mad(nn, s, -falz)), t]); if (i < nl) { q = V.mad(q, dd, len / nl); const w2 = -bieg / nl; dd = V.dreh(dd, s, -w2 * -1); nn = V.dreh(nn, s, -w2 * -1); } }
    const oben = n[2] >= 0; const grund = oben ? c : uc;
    const fn = (sa, ta, sb, tb, sc, tc) => (b0, b1, b2) => { const S = Math.abs(sa * b0 + sb * b1 + sc * b2), t = ta * b0 + tb * b1 + tc * b2; const rip = S < 0.055 ? 1 : 0, w = (t - S * 0.30) * ad, a = Math.abs(w - Math.round(w)); const av = a < 0.055 && S > 0.06 ? 0.5 : 0, k = (o.k ?? 1) * (0.93 + 0.12 * (1 - Math.abs(a - 0.25) * 2) + 0.05 * S); const hell = (rip * 0.30 + av * 0.18) * (oben ? 1 : 0.7); const tip = o.spitze ? smooth(0.72, 1, t) * o.spitze : 0; return [clamp(lerp(grund[0] * k, 0.62, hell) + tip * 0.18), clamp(lerp(grund[1] * k, 0.66, hell) - tip * 0.02), clamp(lerp(grund[2] * k, 0.38, hell) - tip * 0.04), (oben ? 0.46 : 0.66) + rip * 0.08, 1]; };
    for (let i = 0; i < nl; i++) { const A = Rg[i], B = Rg[i + 1]; for (const [x, y, sx, sy] of [[0, 1, -1, 0], [1, 2, 0, 1]]) { this.tri(A[x], A[y], B[y], A[x + 3], A[y + 3], B[y + 3], fn(sx, A[6], sy, A[6], sy, B[6])); this.tri(A[x], B[y], B[x], A[x + 3], B[y + 3], B[x + 3], fn(sx, A[6], sy, B[6], sx, B[6])); } }
  }
  fertig(o = {}) {
    // Verdeckung aus dem Höhenfeld, dann auf Kachelgröße mitteln
    const { W, H, SS, w, h, Z, C, N, R, K, px } = this; const n = w * h, col = new Float32Array(n * 3), nrm = new Float32Array(n * 3), rgh = new Float32Array(n), ao = new Float32Array(n), al = new Float32Array(n), hp = new Float32Array(n).fill(-1e9);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = -1e9, s = 0, k = 0; for (let b = 0; b < SS; b++) for (let a = 0; a < SS; a++) { const z = Z[(y * SS + b) * W + x * SS + a]; if (z > -1e8) { m = Math.max(m, z); s += z; k++; } } hp[y * w + x] = k ? s / k / SS : -1e9; }
    const D = 14, RR = [2, 4, 8, 15, 26], occ = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, z = hp[i]; if (z < -1e8) continue; let s = 0; for (let q = 0; q < D; q++) { const wi = ((q + ((x * 7 + y * 13) % 5) / 5) / D) * 2 * PI, cx = Math.cos(wi), cy = Math.sin(wi); let mx = 0; for (const r of RR) { const a = Math.round(x + cx * r), b = Math.round(y + cy * r); if (a < 0 || b < 0 || a >= w || b >= h) continue; const z2 = hp[b * w + a]; if (z2 < -1e8) continue; mx = Math.max(mx, (z2 - z) / Math.hypot(r, z2 - z)); } s += mx; } occ[i] = 1 - s / D; }
    const [oa, ob] = o.ao || [0.42, 1.0], g = o.grund;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; let k = 0, c0 = 0, c1 = 0, c2 = 0, n0 = 0, n1 = 0, n2 = 0, r = 0, ks = 0; for (let b = 0; b < SS; b++) for (let a = 0; a < SS; a++) { const j = (y * SS + b) * W + x * SS + a; if (Z[j] < -1e8) continue; k++; c0 += C[j * 3]; c1 += C[j * 3 + 1]; c2 += C[j * 3 + 2]; n0 += N[j * 3]; n1 += N[j * 3 + 1]; n2 += N[j * 3 + 2]; r += R[j]; ks += K[j]; }
      if (!k) continue; const v = clamp((occ[i] - 0.30) / 0.62), tief = g ? g((x + 0.5) / w, 1 - (y + 0.5) / h) : 1, a = lerp(oa, ob, v) * tief; const nn = V.norm([n0 / k, n1 / k, (n2 / k) * (o.nz ?? 1.35)]);
      const dunk = lerp(1, a, 0.56); col[i * 3] = (c0 / k) * dunk; col[i * 3 + 1] = (c1 / k) * dunk; col[i * 3 + 2] = (c2 / k) * lerp(dunk, 1, 0.06); nrm[i * 3] = nn[0]; nrm[i * 3 + 1] = nn[1]; nrm[i * 3 + 2] = nn[2]; rgh[i] = clamp(r / k + (1 - a) * 0.22); ao[i] = a; al[i] = clamp((k / (SS * SS)) * (o.dick ?? 1.35));
    }
    // Fernwirkung: Lücken innerhalb des Zweigs bekommen ein Alpha knapp unter der Schwelle (0,5) – nah unverändert, in den Bildstufen bleibt der Zweig dicht statt auszudünnen
    const f = Float32Array.from(al, (v) => (v >= 0.5 ? 1 : 0)), g2 = new Float32Array(n), R2 = o.nebel ?? 7; let A2 = f; for (let q = 0; q < 2; q++) { const m = new Float32Array(n); for (let y = 0; y < h; y++) { let s = 0; for (let x = -R2; x < w; x++) { if (x + R2 < w) s += A2[y * w + x + R2]; if (x - R2 - 1 >= 0) s -= A2[y * w + x - R2 - 1]; if (x >= 0) m[y * w + x] = s / (2 * R2 + 1); } } for (let x = 0; x < w; x++) { let s = 0; for (let y = -R2; y < h; y++) { if (y + R2 < h) s += m[(y + R2) * w + x]; if (y - R2 - 1 >= 0) s -= m[(y - R2 - 1) * w + x]; if (y >= 0) g2[y * w + x] = s / (2 * R2 + 1); } } A2 = Float32Array.from(g2); }
    for (let i = 0; i < n; i++) if (al[i] < 0.5) al[i] = Math.max(al[i] * 0.8, Math.round(4 * smooth(0.18, 0.55, A2[i])) * (o.nebelK ?? 0.40) * 0.25); else al[i] = lerp(al[i], 1, 0.6);
    return { w, h, col, nrm, rgh, ao, al };
  }
}

// ---------------------------------------------------------------- Zweige
const kurve = (p, d, len, n, bieg, r, wack = 0.12) => { const P = [p]; d = V.norm(d); for (let i = 0; i < n; i++) { d = V.norm([d[0] + r.s(wack) + bieg[0] / n, d[1] + r.s(wack) + bieg[1] / n, d[2] + r.s(wack * 0.6) + (bieg[2] || 0) / n]); p = V.mad(p, d, len / n); P.push(p); } return P; };
const auf = (P, t) => { const f = t * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)); return [V.mix(P[i], P[i + 1], f - i), V.norm(V.sub(P[i + 1], P[i]))]; };

/** benadelter Trieb: flach gescheitelt (Tanne) */
function trieb(B, P, len, nl, dicht, c0, c1, spitz = 1.25, alt = 1) {
  const r = B.r, n = Math.round(len * dicht); B.rohr(P, 0.0045 * alt, 0.002, sr(86, 66, 46), sr(112, 96, 60), 5);
  for (let i = 0; i < n; i++) { const t = (i + r()) / n, [p, d] = auf(P, t); let s = V.norm(V.cross(d, [0, 0, 1])); const w = r() < 0.72 ? r.s(0.5) + (r() < 0.5 ? 0 : PI) : r() * PI, q = V.add(V.mul(s, Math.cos(w)), [0, 0, Math.sin(w) * (w > PI + 0.3 ? 0.4 : 0.9)]), vor = lerp(0.62, 1.7, smooth(0.8, 1, t)), dd = V.norm(V.mad(q, d, vor + r.s(0.18))); const jung = smooth(0.66, 1, t) * spitz * r.z(0.5, 1), k = r.z(0.78, 1.16), c = V.mix(c0, c1, clamp(jung)); B.nadel(p, dd, nl * r.z(0.85, 1.25) * lerp(1, 0.75, smooth(0.85, 1, t)), 0.0056, V.mul(c, k * 0.74), V.mul(c, k * 1.26), 0.5, r.s(0.5)); }
}
const BAU = {
  // Tannen-Ast von oben: Achse von links (Stamm) nach rechts, Seitentriebe wechselständig und wieder verzweigt
  tanne_a(B) {
    const r = B.r, L = B.mw - 0.10, y = B.mh / 2, X = (x) => x - B.mw / 2; const A = kurve([X(0.02), y, 0], [1, 0.02, 0], L * 0.93, 12, [0, -0.05, 0], r, 0.025); B.rohr(A, 0.024, 0.005, sr(92, 74, 56), sr(104, 86, 58), 8); const c0 = sr(66, 92, 58), c1 = sr(132, 158, 84);
    const seite = (t, s, l) => { const [p, d] = auf(A, t); const w = s * lerp(1.12, 0.62, t) + r.s(0.08), P = kurve(p, [Math.cos(w), Math.sin(w), r.s(0.12) + 0.05], l, 7, [0.35, -s * 0.10, -0.12], r, 0.05); trieb(B, P, l, 0.036, 330, c0, c1, 1.1, 1.6); const m = Math.round(l / 0.085); for (let i = 1; i < m; i++) { const u = i / m, [q, e] = auf(P, u); for (const g of [-1, 1]) { if (r() < 0.10) continue; const ww = Math.atan2(e[1], e[0]) + g * r.z(0.62, 0.9), ll = 0.24 * (1 - u * 0.62) * r.z(0.7, 1.15) * clamp(l / 0.6, 0.5, 1.15); trieb(B, kurve(V.mad(q, [0, 0, 1], r.s(0.012)), [Math.cos(ww), Math.sin(ww), r.s(0.25)], ll, 4, [0.1, 0, -0.1], r, 0.06), ll, 0.033, 340, c0, c1); } } };
    const n = 17; for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const t = 0.035 + (0.92 * (i + (s > 0 ? 0.5 : 0) + r.s(0.12))) / n; const huell = Math.min(1.02 * smooth(-0.10, 0.24, t), 1.04 * (1 - t) ** 0.62 + 0.08); seite(t, s, clamp(huell * r.z(0.88, 1.06), 0.10, 0.98)); }
    trieb(B, A.slice(7), L * 0.42, 0.034, 300, c0, c1, 1.1, 2); return { grund: (u) => lerp(0.60, 1, smooth(0, 0.42, u)), ao: [0.40, 1.04] };
  },
  // hängender Zweig / Wipfelstück: aufrecht, dicht
  tanne_b(B) {
    const r = B.r, c0 = sr(62, 88, 56), c1 = sr(130, 156, 84); const A = kurve([0, 0.02, 0], [0.02, 1, 0], B.mh * 0.92, 10, [0, 0, 0], r, 0.03); B.rohr(A, 0.02, 0.005, sr(92, 74, 56), sr(104, 86, 58), 7);
    const n = 13; for (let i = 0; i < n; i++) for (const s of [-1, 0, 1]) { const t = 0.03 + (0.9 * (i + (s + 1) / 3 + r.s(0.1))) / n, [p] = auf(A, t), l = Math.min(0.60, 0.68 * (1 - t) ** 0.75 + 0.08) * r.z(0.8, 1.05), w = PI / 2 - s * lerp(1.30, 0.62, t) + r.s(0.12), P = kurve(p, [Math.cos(w) * (s ? 1 : 0.35), Math.sin(w), s ? 0.12 : 0.7], l, 6, [0, 0.35, 0], r, 0.05); trieb(B, P, l, 0.035, 320, c0, c1, 1.1, 1.4); const m = Math.round(l / 0.08); for (let q = 1; q < m; q++) for (const g of [-1, 1]) { const [a, e] = auf(P, q / m), ww = Math.atan2(e[1], e[0]) + g * r.z(0.6, 0.95), ll = 0.20 * (1 - (q / m) * 0.55) * r.z(0.7, 1.1); trieb(B, kurve(a, [Math.cos(ww), Math.sin(ww), r.s(0.3)], ll, 4, [0, 0.1, 0], r, 0.05), ll, 0.032, 330, c0, c1); } }
    trieb(B, A.slice(6), 0.6, 0.034, 300, c0, c1, 1.2, 2); return { grund: (u, v) => lerp(0.66, 1, smooth(0, 0.4, v)), ao: [0.40, 1.04] };
  },
  kiefer_a(B) { return kiefer(B, 10, 0.185, 0.70); }, kiefer_b(B) { return kiefer(B, 7, 0.175, 0.70); },
  zyp_a(B) { return zypresse(B, 0.44); }, zyp_b(B) { return zypresse(B, 0.40); },
  eiche_a(B) { return laubzweig(B, 'eiche', 300); }, eiche_b(B) { return laubzweig(B, 'eiche', 285); },
  olive_a(B) { return laubzweig(B, 'olive', 1150); }, olive_b(B) { return laubzweig(B, 'olive', 900); },
  busch(B) { return laubzweig(B, 'busch', 950); },
  heide(B) {
    const r = B.r; for (let i = 0; i < 84; i++) { const x = r.s(0.27), w = PI / 2 - x * 1.5 + r.s(0.22), l = r.z(0.46, 0.80) * (1 - Math.abs(x) * 0.5), P = kurve([x * 0.7, 0.01 + r() * 0.05, r.s(0.05)], [Math.cos(w), Math.sin(w), r.s(0.25)], l, 7, [0, 0.4, 0], r, 0.07); B.rohr(P, 0.0035, 0.0015, sr(104, 78, 56), sr(104, 98, 60), 5); const blu = r() < 0.72;
      for (let j = 0; j < 95; j++) { const t = r.z(0.05, 1), [p, d] = auf(P, t), wi = r() * 2 * PI, q = [Math.cos(wi) * d[1], -Math.cos(wi) * d[0], Math.sin(wi)], k = r.z(0.75, 1.2); if (blu && t > 0.52 && r() < 0.8) { const c = V.mul(V.mix(sr(146, 88, 132), sr(186, 132, 166), r()), k); B.laub(V.mad(p, q, 0.004), V.norm(V.mad(q, d, 0.5)), [0.1, 0.4, 1], 0.017, 0.014, (t2) => Math.sqrt(Math.max(0, 1 - (2 * t2 - 1) ** 2)) + 0.05, { n: 3, c, adern: 1, falz: 0.5, k: 1 }); } else B.nadel(p, V.norm(V.mad(q, d, 1.1)), 0.017, 0.0042, V.mul(sr(70, 88, 52), k), V.mul(sr(108, 122, 70), k), 0.6); } }
    return { grund: (u, v) => lerp(0.5, 1, smooth(0, 0.5, v)), ao: [0.42, 1.04] };
  },
  ginster(B) {
    const r = B.r; for (let i = 0; i < 92; i++) { const x = r.s(0.24), w = PI / 2 - x * 1.7 + r.s(0.26), l = r.z(0.45, 0.82) * (1 - Math.abs(x) * 0.5), P = kurve([x * 0.6, 0.01 + r() * 0.05, r.s(0.05)], [Math.cos(w), Math.sin(w), r.s(0.25)], l, 7, [0, 0.2, 0], r, 0.06), k = r.z(0.8, 1.15); B.rohr(P, 0.0045, 0.0022, V.mul(sr(70, 86, 44), k), V.mul(sr(116, 134, 66), k), 5); for (let j = 0; j < 16; j++) { const [p, d] = auf(P, r.z(0.15, 1)); B.nadel(p, V.norm([d[0] + r.s(0.6), d[1] + r.s(0.3), r.s(0.6)]), r.z(0.03, 0.055), 0.006, V.mul(sr(84, 106, 52), k), V.mul(sr(124, 142, 72), k), 0.6); }
      if (r() < 0.8) for (let j = 0; j < 17; j++) { const [p, d] = auf(P, r.z(0.42, 1)), wi = r() * 2 * PI, q = V.norm([Math.cos(wi), 0.5 + r.s(0.4), Math.abs(Math.sin(wi)) + 0.2]), c = V.mul(V.mix(sr(214, 164, 34), sr(240, 206, 74), r()), r.z(0.82, 1.08)); B.laub(V.mad(p, q, 0.004), V.norm(V.mad(q, d, 0.4)), [0, 0.6, 1], 0.026, 0.022, (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) + 0.05, { n: 4, c, adern: 1, falz: 0.6, bieg: 0.8 }); } }
    return { grund: (u, v) => lerp(0.48, 1, smooth(0, 0.5, v)), ao: [0.42, 1.04] };
  },
  gras(B) {
    const r = B.r, halm = (x, l, w, br, c0, c1, bg, z) => { const n = 9; let p = [x, -0.01, z], d = V.norm([Math.cos(w), Math.sin(w), r.s(0.2)]), s = V.norm([d[1], -d[0], r.s(0.5)]), Pv = null; const dreh = r.s(0.5); for (let i = 0; i <= n; i++) { const t = i / n, b = (br / 2) * (1 - t ** 1.7) + 0.0006, nn = V.norm(V.cross(s, d)), q = [V.mad(p, s, -b), V.mad(p, s, b), nn, t]; if (Pv) { const c = V.mix(c0, c1, t), f = () => [c[0], c[1], c[2], 0.72, 1]; const nl = V.norm(V.mad(q[2], s, -0.4)), nr = V.norm(V.mad(q[2], s, 0.4)); B.tri(Pv[0], Pv[1], q[1], nl, nr, nr, f); B.tri(Pv[0], q[1], q[0], nl, nr, nl, f); } Pv = q; p = V.mad(p, d, l / n); d = V.norm([d[0] + (bg * t * 1.6) / n * 2.2, d[1] - (Math.abs(bg) * t * t * 1.9) / n, d[2]]); s = V.norm([d[1], -d[0], dreh * 0.3]); } return p; };
    for (let i = 0; i < 380; i++) { const x = r.s(0.5) * Math.sqrt(r()) * 0.62, l = r.z(0.30, 0.74) * (1 - 0.35 * Math.abs(x)), w = PI / 2 - x * 0.9 + r.s(0.24), tr = r(), k = r.z(0.78, 1.14); const c0 = V.mul(tr < 0.28 ? sr(104, 112, 62) : sr(128, 114, 70), k), c1 = V.mul(tr < 0.28 ? sr(164, 158, 96) : V.mix(sr(196, 176, 122), sr(222, 206, 158), r()), k); halm(x, l, w, r.z(0.005, 0.0105), c0, c1, (Math.sign(x + r.s(0.25)) || 1) * r.z(0.2, 1.0), r.s(0.06)); }
    for (let i = 0; i < 20; i++) { const x = r.s(0.30), l = r.z(0.52, 0.64), k = r.z(0.85, 1.12), c = V.mul(sr(196, 172, 118), k), e = halm(x, l, PI / 2 - x * 0.7 + r.s(0.12), 0.004, V.mul(c, 0.8), c, r.s(0.3), 0.07); for (let j = 0; j < 24; j++) B.nadel([e[0] + r.s(0.006), e[1] - 0.10 + j * 0.0052, 0.07 + r.s(0.01)], V.norm([r.s(0.7), 1, r.s(0.4)]), 0.030, 0.0058, V.mul(c, 0.88), V.mul(c, 1.12), 0.75); }
    return { grund: (u, v) => lerp(0.42, 1, smooth(0, 0.42, v)), ao: [0.45, 1.04], dick: 1.5 };
  },
  // dichtes, dunkles Innenlaub: füllt die Krone, ohne dass Himmel durchscheint
  innen(B) { const r = B.r; for (let i = 0; i < 900; i++) { const x = r.s(B.mw / 2 - 0.05), y = r.z(0.04, B.mh - 0.10), w = r() * 2 * PI, k = r.z(0.7, 1.1); B.laub([x, y, r.s(0.12)], [Math.cos(w), Math.sin(w), r.s(0.4)], [r.s(0.8), r.s(0.8), 1], r.z(0.07, 0.11), r.z(0.035, 0.05), (t) => Math.sin(PI * clamp(t * 0.96 + 0.02)) ** 0.8, { n: 5, c: V.mul(sr(66, 82, 44), k), adern: 5 }); } return { ao: [0.30, 0.74], dick: 1.6 }; },
};
function kiefer(B, nz, nl, hoch) {
  const r = B.r, c0 = sr(74, 100, 58), c1 = sr(128, 150, 84); const H = B.mh; const A = kurve([0, 0.02, -0.02], [0.03, 1, 0.05], H * hoch, 8, [0, 0, 0], r, 0.05); B.rohr(A, 0.020, 0.010, sr(126, 92, 66), sr(140, 106, 72), 7);
  const buesch = (P, l) => { const n = 190; B.rohr(P, 0.008, 0.005, sr(132, 100, 70), sr(148, 118, 80), 6); for (let i = 0; i < n; i++) { const t = 1 - 0.62 * r() ** 1.35, [p, d] = auf(P, t); const wi = r() * 2 * PI, s = V.norm(V.cross(d, [0.1, 0.2, 1])), u = V.cross(s, d), q = V.add(V.mul(s, Math.cos(wi)), V.mul(u, Math.sin(wi))), vor = lerp(0.35, 1.9, smooth(0.55, 1, t)) + r.s(0.25); const k = r.z(0.74, 1.15) * (q[2] < -0.3 ? 0.8 : 1), c = V.mix(c0, c1, clamp(r() * 0.55 + smooth(0.8, 1, t) * 0.4)); for (const g of [-1, 1]) { const dd = V.norm(V.add(V.mad(q, d, vor), [r.s(0.09) + g * 0.05, r.s(0.09) - 0.05, 0])); B.nadel(p, dd, l * r.z(0.78, 1.12), 0.0058, V.mul(c, k * 0.58), V.mul(c, k * 1.42), 0.48, r.s(0.7)); } } };
  for (let i = 0; i < nz; i++) { const t = lerp(0.10, 1, (i + 0.4) / nz), [p] = auf(A, t), s = i % 2 ? 1 : -1, w = PI / 2 - s * lerp(1.25, 0.15, t) + r.s(0.2), l = lerp(B.mw * 0.42, 0.20, t) * r.z(0.8, 1.05); buesch(kurve(p, [Math.cos(w), Math.sin(w), r.z(0, 0.4)], l, 5, [0, 0.5, 0.1], r, 0.06), nl); if (r() < 0.55) buesch(kurve(p, [Math.cos(w + 0.5 * s), Math.sin(w) * 0.8, 0.5], l * 0.55, 4, [0, 0.5, 0.1], r, 0.06), nl * 0.9); }
  buesch(A.slice(-4), nl); return { grund: (u, v) => lerp(0.62, 1, smooth(0, 0.30, v)), ao: [0.30, 1.08], nebelK: 0.30 };
}
function zypresse(B, br) {
  const r = B.r, c0 = sr(66, 84, 52), c1 = sr(116, 132, 80), H = B.mh; const A = kurve([0, 0.0, -0.05], [0, 1, 0.02], H * 0.84, 10, [0, 0, 0], r, 0.025); B.rohr(A, 0.014, 0.004, sr(98, 76, 56), sr(88, 84, 52), 6);
  const schupp = (P, l, k) => { const n = Math.round(l * 420); for (let i = 0; i < n; i++) { const t = (i + r()) / n, [p, d] = auf(P, t), wi = r() * 2 * PI, s = V.norm(V.cross(d, [0.1, 0.1, 1])), q = V.add(V.mul(s, Math.cos(wi)), [0, 0, Math.sin(wi)]), kk = k * r.z(0.8, 1.15), c = V.mix(c0, c1, clamp(smooth(0.4, 1, t) * 0.8 + r() * 0.25)); B.nadel(V.mad(p, q, 0.002), V.norm(V.mad(q, d, 2.0)), r.z(0.016, 0.026), 0.0085, V.mul(c, kk * 0.78), V.mul(c, kk * 1.28), 0.62, r.s(0.4)); } };
  const wedel = (p, w, l, z) => { const P = kurve(p, [Math.cos(w), Math.sin(w), z], l, 6, [0, 0.45, 0], r, 0.05), k = r.z(0.84, 1.12); schupp(P, l, k); const m = Math.round(l / 0.045); for (let j = 1; j < m; j++) for (const g of [-1, 1]) { const [a, e] = auf(P, j / m), ww = Math.atan2(e[1], e[0]) + g * r.z(0.35, 0.72), ll = 0.135 * (1 - (j / m) * 0.55) * r.z(0.7, 1.15); schupp(kurve(a, [Math.cos(ww), Math.sin(ww), r.s(0.4)], ll, 3, [0, 0.2, 0], r, 0.05), ll, k); } };
  const n = 46; for (let i = 0; i < n; i++) { const t = (i + r() * 0.6) / n, s = i % 2 ? 1 : -1, [p] = auf(A, t * 0.93); const huell = br * Math.min(1, 0.66 + t * 1.6) * (1 - smooth(0.45, 1.04, t) * 0.86), w = PI / 2 - s * r.z(0.10, 0.85) * (1 - t * 0.4), l = clamp(huell / Math.max(0.35, Math.abs(Math.cos(w))) * 0.9, 0.12, 0.46) * r.z(0.75, 1.05); wedel(p, w, l, r.z(-0.35, 0.5)); }
  return { grund: (u, v) => lerp(0.62, 1, smooth(0, 0.4, v)), ao: [0.34, 1.05] };
}
function laubzweig(B, art, N) {
  const r = B.r, H = B.mh, W = B.mw; const F = {
    eiche: { l: [0.092, 0.138], b: 0.58, form: (t) => (0.10 + 0.95 * Math.sin(PI * clamp(t ** 0.80) * 0.97) ** 0.75) * (1 + 0.24 * Math.sin(t * 2 * PI * 3.6 - 0.6)) * smooth(0, 0.12, t + 0.03) * (1 - smooth(0.93, 1.0, t) * 0.7), n: 18, c: [sr(86, 106, 52), sr(126, 140, 70)], u: sr(134, 148, 92), ad: 5, holz: [sr(98, 80, 60), sr(112, 100, 66)], glanz: 1 },
    olive: { l: [0.060, 0.090], b: 0.24, form: (t) => Math.sin(PI * clamp(t * 0.98 + 0.01)) ** 0.85, n: 6, c: [sr(116, 130, 92), sr(156, 166, 124)], u: sr(182, 186, 162), ad: 0.01, holz: [sr(122, 112, 96), sr(136, 130, 104)], glanz: 1 },
    busch: { l: [0.040, 0.062], b: 0.62, form: (t) => Math.sin(PI * clamp(t * 0.97 + 0.015)) ** 0.62, n: 7, c: [sr(76, 98, 52), sr(120, 138, 72)], u: sr(124, 140, 84), ad: 4, holz: [sr(92, 74, 54), sr(104, 96, 60)], glanz: 1 },
  }[art]; const cx = 0, cy = H * 0.50, R = [W * 0.42, H * 0.44];
  // Achsen: ein Hauptzweig von unten, Seitenzweige fächerförmig, Blätter in Rosetten an den Enden
  const P0 = kurve([r.s(0.05), 0.02, -0.12], [r.s(0.1), 1, 0.05], H * 0.55, 6, [0, 0, 0], r, 0.10); B.rohr(P0, 0.014, 0.007, F.holz[0], F.holz[1], 6); const enden = []; const nz = art === 'eiche' ? 24 : art === 'olive' ? 34 : 38;
  for (let i = 0; i < nz; i++) { const t = r.z(0.10, 1), [p] = auf(P0, t), w = (i / nz) * 2 * PI + r.s(0.2), rr = Math.sqrt(r.z(0.12, 1)); const z = [cx + Math.cos(w) * R[0] * rr, cy + Math.sin(w) * R[1] * rr, r.z(-0.08, 0.16) * (1.2 - rr)], d = V.sub(z, p), l = V.len(d), P = kurve(p, d, l * 0.94, 6, [0, 0, 0], r, 0.20); B.rohr(P, 0.0065, 0.003, F.holz[0], F.holz[1], 5); enden.push([P, l]); }
  const lage = (p, d, z) => { const [l0, l1] = F.l, l = r.z(l0, l1), dd = V.norm(V.add(d, [r.s(0.35), r.s(0.35) - 0.12, r.s(0.35)])); const n = V.norm([r.s(0.55) + p[0] * 0.5, r.s(0.45) + 0.30 + (p[1] - cy) * 0.4, 1]); const jung = r() < 0.16, k = r.z(0.80, 1.14) * z, um = art === 'olive' && r() < 0.30; const c = V.mix(F.c[0], F.c[1], clamp(r() * 0.75 + (jung ? 0.35 : 0))); B.laub(p, dd, um ? V.mul(n, -1) : n, l, l * F.b * r.z(0.88, 1.12), F.form, { n: F.n, c, u: F.u, adern: F.ad, falz: art === 'olive' ? 0.35 : 0.22, bieg: r.z(0.1, 0.8), k, spitze: art === 'eiche' && r() < 0.10 ? 0.7 : 0 }); };
  for (let i = 0; i < N; i++) { const [P, l] = enden[i % enden.length], stufe = i / N; const t = art === 'eiche' ? 1 - 0.75 * r() ** 1.5 : r.z(0.12, 1), [p, d] = auf(P, t), s = i % 2 ? 1 : -1, q = V.norm([-d[1] * s, d[0] * s, r.s(0.3)]); lage(V.mad(p, [0, 0, 1], lerp(-0.06, 0.12, stufe)), V.norm(V.mad(q, d, art === 'eiche' ? r.z(0.1, 2.2) : r.z(0.6, 1.8))), lerp(0.80, 1.06, stufe)); }
  return { grund: (u, v) => { const a = Math.hypot((u - 0.5) / 0.5, (v - 0.46) / 0.5); return lerp(0.72, 1.02, smooth(0.15, 0.95, a)) * lerp(0.80, 1, smooth(0, 0.45, v)); }, ao: art === 'olive' ? [0.42, 1.05] : [0.34, 1.05], dick: art === 'olive' ? 1.5 : 1.35 };
}

// ---------------------------------------------------------------- Rinde
const RINDE = { rinde_nadel: ['pine_bark', 0.55, [1.02, 0.98, 0.94], 1.28, 1.0], rinde_laub: ['jolcham_oak_bark_01', 0.30, [1.05, 1.0, 0.92], 1.10, 1.0], rinde_alt: ['bark_willow', 0.16, [1.03, 1.0, 0.94], 2.25, 1.0] };
async function rinde(id) {
  const [src, satt, ton, hell] = RINDE[id], [, , w, h] = KACHEL[id]; const lies = async (m) => { const f = `${Q}src/${src}_${m}_1k.jpg`, me = await sharp(f).metadata(); const tw = Math.round(w * 1.35), th = Math.round((tw * me.height) / me.width); const b = await sharp(f).resize(tw, th, { kernel: 'lanczos3', fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }); return { d: b.data, w: tw, h: th, c: b.info.channels }; };
  const [D, N, R, A] = await Promise.all(['diff', 'nor_gl', 'rough', 'ao'].map(lies)); const n = w * h, o = { w, h, col: new Float32Array(n * 3), nrm: new Float32Array(n * 3), rgh: new Float32Array(n), ao: new Float32Array(n), al: new Float32Array(n).fill(1) };
  // waagrecht nahtlos: rechter Überhang wird in den linken Rand überblendet; senkrecht läuft die Spur gespiegelt (Ping-Pong), dort braucht es keine Naht
  const ub = Math.min(D.w - w, Math.round(w * 0.3)), hol = (T, x, y, c) => T.d[((y % T.h) * T.w + x) * T.c + Math.min(c, T.c - 1)] / 255; let mitt = [0, 0, 0];
  const px = (T, x, y, c) => { const a = hol(T, x, y, c); if (x >= ub) return a; const t = smooth(0, 1, x / ub); return lerp(hol(T, x + w, y, c), a, t); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; for (let c = 0; c < 3; c++) mitt[c] += px(D, x, y, c) / n; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, c = [0, 1, 2].map((q) => px(D, x, y, q)), g = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, a = px(A, x, y, 0), gm = mitt[0] * 0.3 + mitt[1] * 0.59 + mitt[2] * 0.11; const k = Math.pow(Math.max(0.02, g) / gm, id === 'rinde_laub' ? 0.72 : 0.92) * gm; for (let q = 0; q < 3; q++) o.col[i * 3 + q] = clamp(lerp(k, (c[q] / Math.max(0.02, g)) * k, satt) * ton[q] * hell * lerp(0.62, 1.06, a));
    const v = V.norm([px(N, x, y, 0) * 2 - 1, px(N, x, y, 1) * 2 - 1, Math.max(0.2, px(N, x, y, 2) * 2 - 1)]); o.nrm.set(v, i * 3); o.rgh[i] = clamp(px(R, x, y, 0) * 0.5 + 0.45); o.ao[i] = lerp(0.35, 1, a);
  }
  return o;
}

/** leere Stellen mit der Farbe der Umgebung füllen (Mittelwert-Pyramide), damit bei alphaTest kein heller Saum entsteht */
function ausbluten(d, a, W, H, C) {
  const L = [{ W, H, d: Float32Array.from(d), a: Float32Array.from(a, (v) => (v > 0.35 ? v : 0)) }]; for (let i = 0; i < W * H; i++) for (let c = 0; c < C; c++) L[0].d[i * C + c] *= L[0].a[i];
  while (L.at(-1).W > 2 && L.at(-1).H > 2) { const s = L.at(-1), w = s.W >> 1, h = s.H >> 1, o = { W: w, H: h, d: new Float32Array(w * h * C), a: new Float32Array(w * h) }; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (const [p, q] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const j = (y * 2 + q) * s.W + x * 2 + p, i = y * w + x; o.a[i] += s.a[j]; for (let c = 0; c < C; c++) o.d[i * C + c] += s.d[j * C + c]; } L.push(o); }
  for (let l = L.length - 2; l >= 0; l--) { const s = L[l], g = L[l + 1]; for (let y = 0; y < s.H; y++) for (let x = 0; x < s.W; x++) { const i = y * s.W + x; if (s.a[i] >= 0.35) continue; const j = Math.min(g.H - 1, y >> 1) * g.W + Math.min(g.W - 1, x >> 1); if (g.a[j] <= 0) continue; const k = 0.35 - s.a[i]; for (let c = 0; c < C; c++) s.d[i * C + c] += (g.d[j * C + c] / g.a[j]) * k; s.a[i] += k; } }
  const o = L[0]; for (let i = 0; i < W * H; i++) for (let c = 0; c < C; c++) d[i * C + c] = o.a[i] > 0 ? o.d[i * C + c] / o.a[i] : d[i * C + c];
}

if (process.argv[1]?.endsWith('laub_atlas.mjs')) {
  const nur = process.argv.slice(2), dir = Q + 'laub/'; fs.mkdirSync(dir, { recursive: true }); const W = AUS, n = W * W, col = new Float32Array(n * 3), nrm = new Float32Array(n * 3), orm = new Float32Array(n * 3), al = new Float32Array(n);
  for (const id of Object.keys(KACHEL)) {
    const t = Date.now(), cache = `${dir}${id}.bin`; let o; const [x0, y0, w, h] = KACHEL[id];
    if (nur.length && !nur.includes(id) && fs.existsSync(cache)) { const b = fs.readFileSync(cache), f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); let p = 0; const s = (k) => f.subarray(p, (p += k)); o = { w, h, col: s(w * h * 3), nrm: s(w * h * 3), rgh: s(w * h), ao: s(w * h), al: s(w * h) }; }
    else { if (id.startsWith('rinde')) o = await rinde(id); else { const B = new Blatt(id); o = B.fertig(BAU[id](B)); } fs.writeFileSync(cache, Buffer.concat([o.col, o.nrm, o.rgh, o.ao, o.al].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)))); let s = 0; o.al.forEach((v) => (s += v > 0.5)); console.log(id, `${w}×${h}`, 'Deckung', (s / o.al.length).toFixed(2), ((Date.now() - t) / 1000).toFixed(1), 's'); }
    const r = id.startsWith('rinde') ? 0 : RAND; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, j = (y0 + y) * W + x0 + x; const a = x < r || y < r || x >= w - r || (y >= h - 1 && r) ? 0 : o.al[i]; al[j] = a; for (let c = 0; c < 3; c++) { col[j * 3 + c] = o.col[i * 3 + c]; nrm[j * 3 + c] = o.nrm[i * 3 + c]; } orm[j * 3] = o.ao[i]; orm[j * 3 + 1] = o.rgh[i]; }
  }
  ausbluten(col, al, W, W, 3); for (const d of [nrm, orm]) ausbluten(d, al, W, W, 3);
  const c8 = Buffer.alloc(n * 4), n8 = Buffer.alloc(n * 3), o8 = Buffer.alloc(n * 3), b = (v) => Math.round(clamp(v) * 255);
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) c8[i * 4 + c] = b(col[i * 3 + c]); c8[i * 4 + 3] = Math.max(2, b(al[i])); const v = V.norm([nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2] || 1]); for (let c = 0; c < 3; c++) n8[i * 3 + c] = b(v[c] * 0.5 + 0.5); o8[i * 3] = b(orm[i * 3]); o8[i * 3 + 1] = b(orm[i * 3 + 1]); }
  fs.mkdirSync(Q + 'natur', { recursive: true }); await sharp(c8, { raw: { width: W, height: W, channels: 4 } }).png().toFile(Q + 'natur/laub_c.png'); await sharp(n8, { raw: { width: W, height: W, channels: 3 } }).png().toFile(Q + 'natur/laub_n.png'); await sharp(o8, { raw: { width: W, height: W, channels: 3 } }).png().toFile(Q + 'natur/laub_orm.png'); console.log('Atlas laub geschrieben');
}
