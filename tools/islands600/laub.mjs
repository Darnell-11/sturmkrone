// Insel-Kit 6.0 – Bäume und Sträucher (Familie natur, Atlas „laub“): Stamm und Äste als Rohre mit Rinde, Laub als gebogene Zweig-Karten,
// deren Normalen auf die Kronen-Hülle gebogen sind. Schreibt raw/<id>.glb (lod0 … 2, je eine Primitive) und meta/<id>.json.
// Aufruf: node tools/islands600/laub.mjs [id …]
import fs from 'node:fs'; import { Document, NodeIO } from '@gltf-transform/core'; import { V, clamp, lerp, smooth, zufall } from './raster.mjs'; import { KACHEL, uv, AUS } from './laub_atlas.mjs';
const Q = 'qa_tmp/600_aaa_masterwork/c/kit/', PI = Math.PI, OBEN = [0, 1, 0];
const kurve = (p, d, len, n, bieg, r, wack = 0.12) => { const P = [p]; d = V.norm(d); for (let i = 0; i < n; i++) { d = V.norm([d[0] + r.s(wack) + bieg[0] / n, d[1] + r.s(wack) + bieg[1] / n, d[2] + r.s(wack) + (bieg[2] || 0) / n]); p = V.mad(p, d, len / n); P.push(p); } return P; };
const auf = (P, t) => { const f = clamp(t) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)); return [V.mix(P[i], P[i + 1], f - i), V.norm(V.sub(P[i + 1], P[i]))]; };
const quer = (d, n) => { let s = V.cross(d, n); if (V.len(s) < 1e-3) s = V.cross(d, [1, 0, 0.3]); return V.norm(s); };

class Netz {
  constructor(id, L) { this.id = id; this.L = L; this.P = []; this.N = []; this.U = []; this.I = []; this.r = zufall(id); this.karten = 0; }
  v(p, n, t) { this.P.push(...p); this.N.push(...V.norm(n)); this.U.push(...t); return this.P.length / 3 - 1; }
  /** Rohr mit Rinde: u einmal um den Stamm, v als Ping-Pong (Kehren liegen immer auf einem Ring). form(w, i) = Halbmesser-Faktor */
  rohr(P, R, seg, rinde, o = {}) {
    const n = P.length; let s = 0, alt = null, t = null, a = null; const Rr = Array.isArray(R) ? R : P.map((_, i) => lerp(R.a, R.b, i / (n - 1))), masz = Math.max(0.42, (2 * PI * Rr[0]) / 1.42 / (o.um || 1)), lang = 1.89 * masz; let v0 = o.v0 ?? 0;
    for (let i = 0; i < n; i++) {
      const tn = V.norm(V.sub(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)])); if (!t) a = quer(tn, Math.abs(tn[1]) > 0.8 ? [0, 0, 1] : OBEN); else { a = V.sub(a, V.mul(tn, V.dot(a, tn))); a = V.norm(a); } t = tn; const b = V.cross(t, a);
      if (i) { const d = Math.min(0.98, V.len(V.sub(P[i], P[i - 1])) / lang), k0 = Math.floor(v0 + 1e-6); let v1 = v0 + d; if (Math.floor(v1 + 1e-6) > k0) v1 = v1 - Math.floor(v1) > 0.5 * d && v0 < k0 + 1 - 0.12 ? k0 + 1 : Math.max(k0 + 1, Math.min(v1, k0 + 1)); v0 = v1; }
      const fv = v0 - 2 * Math.floor(v0 / 2), vv = fv > 1 ? 2 - fv : fv, ring = []; const dr = i ? (Rr[i] - Rr[i - 1]) / Math.max(1e-3, V.len(V.sub(P[i], P[i - 1]))) : (Rr[1] - Rr[0]) / Math.max(1e-3, V.len(V.sub(P[1], P[0])));
      for (let j = 0; j <= seg; j++) { const w = (j / seg) * 2 * PI + (o.dreh || 0) * (i / n), d = V.add(V.mul(a, Math.cos(w)), V.mul(b, Math.sin(w))), f = o.form ? o.form(j === seg ? (o.dreh || 0) * (i / n) : w, i, P[i][1]) : 1; let nn = d; if (o.form) { const e = 0.2, fa = o.form(w - e, i, P[i][1]), fb = o.form(w + e, i, P[i][1]); const sd = V.add(V.mul(a, -Math.sin(w)), V.mul(b, Math.cos(w))); nn = V.mad(d, sd, -((fb - fa) / (2 * e)) / f); } ring.push(this.v(V.mad(P[i], d, Rr[i] * f), V.mad(nn, t, -dr), uv(rinde, lerp(0.006, 0.994, j / seg), vv))); }
      if (alt) for (let j = 0; j < seg; j++) this.I.push(alt[j], alt[j + 1], ring[j + 1], alt[j], ring[j + 1], ring[j]); alt = ring;
    }
    if (o.kappe) { const m = this.v(V.mad(P[n - 1], t, Rr[n - 1] * (o.kappe === true ? 0.6 : o.kappe)), t, uv(rinde, 0.5, 0.5)); for (let j = 0; j < seg; j++) this.I.push(alt[j], alt[j + 1], m); }
  }
  /** Zweig-Karte. p Ansatz (Unterkante Mitte bzw. bei „quer“-Kacheln linke Kante Mitte), d Wuchsrichtung, f Blickseite, l Länge, w Breite,
   *  o: nl/nq Teilung längs/quer, dach (rad, Ränder weichen zurück), bieg (rad über die Länge, + = zur Rückseite), hull(p) → Normale, k Anteil der Hüllen-Normale */
  karte(kachel, p, d, f, l, w, o = {}) {
    d = V.norm(d); let s = quer(d, f), n = V.cross(s, d); const nl = o.nl ?? 2, nq = o.nq ?? 2, dach = o.dach ?? 0.5, bieg = o.bieg ?? 0.4, liegt = kachel === 'tanne_a', roll = o.spiegel ? -1 : 1; let q = p, dd = d, nn = n; const R = [];
    for (let i = 0; i <= nl; i++) {
      const t = i / nl, ring = [];
      for (let j = 0; j <= nq; j++) { const x = (j / nq) * 2 - 1, ab = Math.abs(x) * w * 0.5, z = nq > 1 ? -ab * Math.sin(dach) : 0, br = nq > 1 ? ab * Math.cos(dach) : ab, pp = V.add(V.mad(q, s, Math.sign(x) * br), V.mul(nn, z)); let ng = nq > 1 ? V.norm(V.add(V.mul(nn, Math.cos(dach * 0.7)), V.mul(s, Math.sign(x) * Math.sin(dach * 0.7)))) : nn; if (o.hull) { let h = V.norm(o.hull(pp)); ng = V.norm(V.mix(ng, h, o.k ?? 0.72)); } for (const g of nq > 1 ? [1, -1] : [0]) { const fn = nq > 1 ? V.norm(V.add(V.mul(nn, Math.cos(dach)), V.mul(s, g * Math.sin(dach)))) : nn, e = V.dot(ng, fn); if (e < 0.14) ng = V.norm(V.mad(ng, fn, 0.18 - e)); } const u = (x * roll + 1) / 2; ring.push(this.v(pp, ng, liegt ? uv(kachel, t, u) : uv(kachel, u, lerp(o.v0 ?? 0, 1, t)))); }
      R.push(ring); if (i < nl) { const h = -bieg / nl; if (i) { dd = V.dreh(dd, s, h); nn = V.dreh(nn, s, h); } else { dd = V.dreh(dd, s, h * 0.5); nn = V.dreh(nn, s, h * 0.5); } q = V.mad(q, dd, l / nl); }
    }
    for (let i = 0; i < nl; i++) for (let j = 0; j < nq; j++) { const a = R[i][j], b = R[i][j + 1], c = R[i + 1][j + 1], e = R[i + 1][j]; if ((j < nq / 2) === (nq > 1)) this.I.push(a, b, c, a, c, e); else this.I.push(a, b, e, b, c, e); } this.karten++;
  }
  get tris() { return this.I.length / 3; }
}
/** Hülle: Normale eines Ellipsoids */
const huelle = (c, R, auf = 0) => (p) => V.norm([(p[0] - c[0]) / (R[0] * R[0]), (p[1] - c[1]) / (R[1] * R[1]) + auf / R[1], (p[2] - c[2]) / (R[2] * R[2])]);
/** gleichmäßig verteilte Punkte auf der Kugel */
const kugel = (i, n, dreh = 0) => { const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963 + dreh; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
const wurzel = (r0, nw, ph, st = 0.55) => (w, i, y) => 1 + st * smooth(0.95, -0.35, y / (r0 * 3.2)) * (0.55 + 0.45 * Math.cos(w * nw + ph)) + 0.05 * Math.cos(w * 3 + ph * 2 + y);

// ================================================================ Tanne
function tanne(k, o) {
  const { r, L } = k, H = o.H, stufe = [[8, 1], [5, 0.5], [3, 0.2]][L], lean = o.lehn || 0;
  const stamm = (y) => [lean * Math.max(0, y / H) ** 1.7 + 0.06 * Math.sin(y * 0.9) * (y / H), y, 0.05 * Math.sin(y * 0.7 + 1)]; const ny = [11, 5, 2][L], P = [], R = []; for (let i = 0; i <= ny; i++) { const y = lerp(-0.5, H * 0.96, (i / ny) ** (L < 2 ? 1.15 : 1)); P.push(stamm(y)); R.push(o.r0 * (1 - clamp(y / H)) ** 0.9 + 0.012); }
  k.rohr(P, R, stufe[0], 'rinde_nadel', { form: L < 2 ? wurzel(o.r0, 5, 0.4, 0.45) : null });
  const hull = (p) => { const c = stamm(clamp(p[1], 0, H)); const d = [p[0] - c[0], 0, p[2] - c[2]], l = V.len(d) || 1; return [(d[0] / l) * 0.86, 0.60 + 0.5 * smooth(0.82, 1, p[1] / H), (d[2] / l) * 0.86]; };
  const NQ = [o.quirle, Math.round(o.quirle * 0.66), Math.round(o.quirle * 0.42)][L], halb = (t) => lerp(o.l, 0.36, t ** o.kegel) * (0.86 + 0.14 * Math.min(1, t * 8));
  // Lage: zwei bis drei Schindel-Lagen je Quirl – lange Äste, dazwischen steiler hängende Füllzweige; so ist der Baum auch von der Seite dicht
  const ast = (y, w, l, hoch, bieg, dach, nl, t, br, nq = 2) => { const dir = [Math.cos(w), 0, Math.sin(w)]; if (o.wind) { const g = dir[0]; l *= lerp(1, g > 0 ? 1.34 : 0.50, Math.abs(g) * o.wind); } const c = stamm(y), p = V.mad(c, dir, o.r0 * (1 - y / H) * 0.5), d = V.norm([dir[0] * Math.cos(hoch) + (o.wind || 0) * 0.42, Math.sin(hoch), dir[2] * Math.cos(hoch)]), f = V.norm(V.sub(OBEN, V.mul(d, d[1]))); k.karte('tanne_a', p, d, V.norm(V.mad(f, quer(d, OBEN), r.s(0.20))), l, l * br * r.z(0.92, 1.08), { nl, nq, dach, bieg, hull, k: 0.62, spiegel: r() < 0.5 }); };
  for (let q = 0; q < NQ; q++) {
    const t = ((q + 0.35) / NQ) ** 0.92, y = lerp(o.y0, H * 0.94, t), n = Math.max(3, Math.round(lerp([8.4, 6.4, 5][L], [4.6, 4, 3][L], t))), l0 = halb(t) * [1, 1.03, 1.06][L], ph = q * 2.4 + r() * 0.5, dy = ((H * 0.94 - o.y0) / NQ);
    for (let i = 0; i < n; i++) {
      const w = ph + ((i + r.s(0.16)) / n) * 2 * PI, w2 = w + PI / n + r.s(0.12); if (o.wind && L === 0 && Math.cos(w) < -0.6 && r() < 0.28) continue;
      ast(y + r.s(0.10), w, l0 * r.z(0.74, 1.12), lerp(0.02, 0.52, t ** 1.4) + r.s(0.07), lerp(0.62, 0.10, t), [0.62, 0.72, 1.05][L] - 0.12 * t, [4, 2, 1][L], t, [0.66, 0.78, 1.0][L]);
      ast(y - dy * 0.30, w2, l0 * r.z(0.70, 0.86), lerp(-0.42, 0.10, t) + r.s(0.08), lerp(0.40, 0.15, t), [0.45, 0.45, 0.6][L], L ? 1 : 2, t, [0.80, 0.95, 1.2][L], L === 2 ? 1 : 2);
      if (L === 0 && l0 > 0.8) ast(y - dy * 0.62, w + r.s(0.35), l0 * r.z(0.50, 0.66), lerp(-0.72, -0.15, t) + r.s(0.10), 0.2, 0.40, 1, t, 1.0);
    }
  }
  // dunkler Kern: weder Stamm noch Himmel scheinen durch die Mitte
  if (L === 2) for (let q = 0; q < 5; q++) { const t = q / 4.4, y = lerp(o.y0 - 0.1, H * 0.94, t), b = halb(t) * 1.75, h = Math.max(b * 1.15, H * 0.20); for (let i = 0; i < 3; i++) { const w = ((i + q * 0.37) / 3) * 2 * PI, a = [Math.cos(w), 0, Math.sin(w)]; k.karte('tanne_b', V.mad(stamm(y), a, b * 0.10), V.norm([(o.lehn || 0) * 0.16, 1, 0]), a, Math.min(h, H * 1.0 - y), b, { nl: 1, nq: 1, hull, k: 0.85, spiegel: i % 2 }); } }
  else { const m = [7, 5, 3][L], je = [4, 4, 3][L]; for (let q = 0; q < m; q++) { const y = lerp(o.y0 + 0.4, H * 0.66, q / (m - 1)), h = ((H * 0.66 - o.y0) / (m - 1)) * 1.12, R2 = halb((y - o.y0) / (H * 0.94 - o.y0)) * 0.27; for (let i = 0; i < je; i++) { const w = ((i + q * 0.5) / je) * 2 * PI, a = [Math.cos(w), 0, Math.sin(w)]; k.karte('innen', V.mad(stamm(y - h * 0.5), a, R2 * 1.08), V.norm([-a[0] * 0.12, 1, -a[2] * 0.12]), a, h, R2 * 2.3, { nl: 1, nq: 1, hull, k: 0.9 }); } } }
  // Wipfel
  const sp = stamm(H * 0.90); for (let i = 0; i < [4, 3, 2][L]; i++) { const w = (i / [4, 3, 2][L]) * 2 * PI + 0.4, a = [Math.cos(w), 0, Math.sin(w)]; k.karte('tanne_b', V.mad(sp, a, 0.02), V.norm([a[0] * 0.10 + lean * 0.12, 1, a[2] * 0.10]), a, H * 0.10 + 0.05, 0.62, { nl: L ? 1 : 2, nq: 2, dach: 0.7, bieg: 0.1, hull, k: 0.7 }); }
  // dürre Aststummel unten am Stamm
  if (L === 0) for (let i = 0; i < 6; i++) { const y = lerp(0.6, o.y0 + 0.6, (i + r()) / 6), w = r() * 2 * PI, c = stamm(y); k.rohr(kurve(c, [Math.cos(w), r.z(-0.1, 0.35), Math.sin(w)], r.z(0.35, 0.8), 2, [0, 0, 0], r, 0.15), { a: 0.028, b: 0.008 }, 4, 'rinde_nadel'); }
  return { circles: [[o.r0 * 1.25, 0, 0, H * 0.9]], ziel: o.masz };
}

// ================================================================ Laub-Büschel (Kiefer, Eiche, Olive, Busch)
/** Büschel um c mit Halbachsen R: Karten auf der Oberfläche, Wuchs nach außen/oben, Blickseite nach außen */
function bueschel(k, kacheln, c, R, n, gr, o) {
  const { r, L } = k, ph = r() * 6; const kh = huelle(c, R, 0.10); const hull = (p) => V.norm(V.mix(kh(p), V.norm(o.krone(p)), o.kk ?? 0.45));
  for (let i = 0; i < n; i++) {
    let e = kugel(i, n, ph); if (e[1] < (o.unten ?? -0.55)) { if (r() < 0.65) continue; } e = V.norm([e[0] + r.s(0.14), e[1] + r.s(0.12), e[2] + r.s(0.14)]); const tief = r.z(o.t0 ?? 0.52, o.t1 ?? 0.86), p = [c[0] + e[0] * R[0] * tief, c[1] + e[1] * R[1] * tief, c[2] + e[2] * R[2] * tief], nn = kh(p); const l = gr * r.z(0.84, 1.16);
    // Wuchsrichtung: in der Hüllfläche nach oben, dazu etwas nach außen; seitlich gestreut, damit keine Reihen entstehen
    let d = V.sub(OBEN, V.mul(nn, nn[1])); if (V.len(d) < 0.3) d = [Math.cos(ph + i), 0.1, Math.sin(ph + i)]; d = V.norm(d); d = V.dreh(d, nn, r.s(o.streu ?? 1.0)); d = V.norm(V.mad(V.mad(d, nn, o.ab ?? 0.55), OBEN, o.hebt ?? 0)); const f = V.norm(V.add(V.mad(nn, OBEN, 0.25), [r.s(0.25), r.s(0.25), r.s(0.25)]));
    const ka = kacheln[i % kacheln.length], [, , kw, kh2] = KACHEL[ka]; k.karte(ka, V.mad(p, d, -l * 0.42), d, f, l, (l * kw) / kh2, { nl: o.nl ?? [2, 1, 1][L], nq: o.nq ?? (L < 2 ? 2 : 1), dach: r.z(0.25, 0.55), bieg: r.z(0.25, 0.75), hull, k: o.k ?? 0.78, spiegel: r() < 0.5 });
  }
}
const innen = (k, c, R, n, gr, krone, flach = 0) => { for (let i = 0; i < n; i++) { const e = kugel(i, n, k.r() * 6), p = [c[0] + e[0] * R[0] * 0.34, c[1] + e[1] * R[1] * 0.34, c[2] + e[2] * R[2] * 0.34]; let d = V.norm(V.cross(e, [e[2] + 0.3, 0.2, -e[0]])); if (flach) { e[1] += Math.sign(e[1] || 1) * 1.6; const q = V.norm(e); e[0] = q[0]; e[1] = q[1]; e[2] = q[2]; d = V.norm(V.cross(e, [e[2] + 0.3, 0.1, -e[0] + 0.2])); } k.karte('innen', V.mad(p, d, -gr * 0.5), d, e, gr, gr * 0.8, { nl: 1, nq: 1, hull: krone, k: 0.9 }); } };
/** Ast-Gerüst: Rohr je Eintrag [P, r0, r1]; ab LOD1 nur die starken */
const geruest = (k, aeste, rinde, min) => { for (const [P, a, b, fo] of aeste) { if (a < min) continue; const seg = k.L === 2 ? 3 : a > 0.2 ? [9, 6][k.L] : a > 0.09 ? [7, 4][k.L] : [4, 3][k.L]; const Q2 = k.L === 0 ? P : P.filter((_, i) => i === 0 || i === P.length - 1 || (k.L === 1 && i % 2 === 0)); k.rohr(Q2, { a, b }, seg, rinde, { form: fo }); } };
/** geschwungener Ast von a nach b über den Stützpunkt m, leicht knorrig */
const bogen = (a, m, b, n, r, wack) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, p = V.add(V.add(V.mul(a, (1 - t) ** 2), V.mul(m, 2 * t * (1 - t))), V.mul(b, t * t)), z = wack * Math.sin(PI * t) ** 0.5; return i && i < n ? V.add(p, [r.s(z), r.s(z * 0.7), r.s(z)]) : p; });
/** Büschel-Mitten: gleichmäßig in der Kronenform verteilt, unten ausgedünnt; dazu Leitäste, die sich zu den Büscheln verzweigen */
function kronenbau(k, o) {
  const { r } = k, pads = [], aeste = []; for (let i = 0; i < o.zahl; i++) { const e = kugel(i, o.zahl, o.ph || 0.7), yy = lerp(o.yMin ?? -0.45, 1, (e[1] + 1) / 2), q = Math.sqrt(Math.max(0, 1 - yy * yy)), f = o.innen0 ?? 0.64; const w = Math.atan2(e[2], e[0]); pads.push([[o.C[0] + Math.cos(w) * q * o.R[0] * f * r.z(0.88, 1.10), o.C[1] + yy * o.R[1] * f * r.z(0.94, 1.10), o.C[2] + Math.sin(w) * q * o.R[2] * f * r.z(0.88, 1.10)], o.g * r.z(0.86, 1.16)]); }
  // Leitäste: Büschel nach Himmelsrichtung bündeln, je Bündel ein starker Ast bis zum mittleren Büschel, die übrigen zweigen ab
  const rest = pads.map((p, i) => i).sort((a, b) => Math.atan2(pads[a][0][2] - o.C[2], pads[a][0][0] - o.C[0]) - Math.atan2(pads[b][0][2] - o.C[2], pads[b][0][0] - o.C[0])), je = Math.ceil(rest.length / o.haupt);
  for (let h = 0; h < o.haupt; h++) { const gr = rest.slice(h * je, h * je + je); if (!gr.length) continue; gr.sort((a, b) => pads[a][0][1] - pads[b][0][1]); const z = pads[gr[gr.length >> 1]][0], a = o.start(h), hor = Math.hypot(z[0] - a[0], z[2] - a[2]), m = V.add(V.mix(a, z, 0.45), [(z[0] - a[0]) * 0.16, o.schwung ?? -0.12 * hor, (z[2] - a[2]) * 0.16]), P = bogen(a, m, z, 7, r, o.knorr); aeste.push([P, o.ra * r.z(0.86, 1.12), o.ra * 0.22]); for (const i of gr) { if (i === gr[gr.length >> 1]) continue; const ziel = pads[i][0], t = clamp(0.40 + 0.35 * r()), [q] = auf(P, t), hm = Math.hypot(ziel[0] - q[0], ziel[2] - q[2]), P2 = bogen(q, V.add(V.mix(q, ziel, 0.5), [0, 0.12 * hm, 0]), ziel, 5, r, o.knorr * 0.9); aeste.push([P2, o.ra * lerp(0.62, 0.40, t), 0.03]); if (k.L === 0) { const [q2, e2] = auf(P2, 0.6), w = Math.atan2(e2[2], e2[0]) + (r() < 0.5 ? 1 : -1); aeste.push([kurve(q2, [Math.cos(w), 0.7, Math.sin(w)], o.g * 0.7, 3, [0, 0.2, 0], r, 0.2), 0.035, 0.012]); } } }
  return { pads, aeste };
}

function kiefer(k) {
  const { r, L } = k; const S = bogen([0, -0.5, 0], [0.15, 4.2, 0.1], [1.75, 6.55, 0.1], 10, r, 0.07); S[1] = [0.02, 0.15, 0]; const Sx = L === 0 ? S : S.filter((_, i) => i % (L === 1 ? 2 : 5) === 0); k.rohr(Sx, Sx.map((_, i) => lerp(0.30, 0.13, (i / (Sx.length - 1)) ** 0.8)), [10, 6, 4][L], 'rinde_nadel', { form: L < 2 ? wurzel(0.30, 4, 1.1, 0.6) : null, kappe: 3.5 });
  // Schirmkrone: flache Etagen aus Büschel-Tellern, vom Wind nach +X gezogen
  const C = [2.05, 7.30, 0.05], RK = [3.5, 1.45, 3.1], krone = huelle(C, RK, 0.35); const { pads, aeste } = kronenbau(k, { zahl: 17, C, R: RK, yMin: -0.38, innen0: 0.72, g: 1.18, haupt: 7, start: (h) => auf(S, 0.70 + 0.045 * h)[0], ra: 0.115, knorr: 0.13, schwung: 0.05 });
  { const e = [[-1.25, 5.35, 0.75], [0.35, 5.55, -1.7]]; e.forEach((z, i) => { const [p] = auf(S, 0.60 + i * 0.05); aeste.push([bogen(p, V.add(V.mix(p, z, 0.5), [0, -0.1, 0]), z, 5, r, 0.1), 0.075, 0.03]); pads.push([z, 0.86]); }); }
  for (let i = 0; i < 4; i++) { const [p] = auf(S, 0.30 + i * 0.075), w = 2.2 + i * 2.3; aeste.push([kurve(p, [Math.cos(w), 0.12, Math.sin(w)], r.z(0.4, 0.95), 3, [0, 0.1, 0], r, 0.2), 0.04, 0.012]); }
  geruest(k, aeste, 'rinde_nadel', [0, 0.05, 0.07][L]);
  pads.forEach(([c, g], pi) => { const R = [g, g * 0.46, g]; bueschel(k, ['kiefer_a', 'kiefer_b'], c, R, [36, 20, pi % 3 ? 5 : 4][L], [0.74, 0.98, 1.60][L] * (0.75 + 0.25 * g), { krone, unten: -0.40, streu: 1.5, ab: 0.85, hebt: 0.36, t0: 0.42, t1: 0.94, kk: 0.5, nl: 1, nq: L ? 1 : 2, k: 0.86 }); innen(k, V.add(c, [0, -0.04, 0]), [g, g * 0.30, g], [3, 2, 1][L], g * 1.05, krone, 1); });
  return { circles: [[0.36, 0.05, 0, 5.2]] };
}

function laubbaum(k, o) {
  const { r, L } = k; const S = kurve([0, -0.5, 0], [0.03, 1, -0.02], o.stamm + 0.5, 6, [0.08, 0, 0.05], r, 0.045), Sx = L === 0 ? S : S.filter((_, i) => i % (L === 1 ? 2 : 6) === 0); k.rohr(Sx, Sx.map((_, i) => lerp(o.r0, o.r0 * 0.80, i / (Sx.length - 1))), [12, 7, 4][L], 'rinde_laub', { form: L < 2 ? wurzel(o.r0, 5, 0.8, 0.55) : null });
  const top = S.at(-1), krone = huelle(o.C, o.R, 0.12), { pads, aeste } = kronenbau(k, { zahl: o.zahl, C: o.C, R: o.R, yMin: -0.42, g: o.g, haupt: o.haupt, start: (h) => V.add(top, [0, -0.35 + 0.08 * h, 0]), ra: o.r0 * 0.52, knorr: 0.16 });
  geruest(k, aeste, 'rinde_laub', [0, 0.05, 0.16][L]);
  for (const [c, g] of pads) { const R = [g, g * 0.82, g]; bueschel(k, o.kachel, c, R, o.n[L], o.gr[L], { krone, unten: -0.62, streu: 1.0, ab: 0.45, kk: 0.5 }); innen(k, c, R, [4, 2, 1][L], g * 1.25, krone); }
  return { circles: [[o.r0 * 1.15, 0, 0, o.stamm + 0.4]] };
}

function olive(k) {
  const { r, L } = k; const C = [0.12, 4.75, 0], RK = [3.15, 2.35, 2.85], krone = huelle(C, RK, 0.1), koepfe = [];
  // knorriger, gedrehter Stamm aus zwei verwachsenen Strängen mit Wülsten
  const wulst = (ph, st) => (w, i, y) => 1 + st * Math.cos(w * 3 + ph + y * 1.7) + 0.09 * Math.cos(w * 5 - y * 2.4 + ph) + 0.75 * smooth(0.55, -0.45, y) * (0.6 + 0.4 * Math.cos(w * 4 + ph));
  for (const [a, m, b, r0, ph] of [[[-0.10, -0.5, 0], [-0.75, 1.3, 0.25], [-0.40, 2.55, 0.12], 0.36, 0], [[0.18, -0.5, -0.04], [0.45, 0.9, -0.2], [0.85, 2.75, -0.15], 0.28, 2.1]]) { const P = bogen(a, m, b, 9, r, 0.07); P[1] = V.mix(P[1], [a[0], 0.05, a[2]], 0.6); const Px = L === 0 ? P : P.filter((_, i) => i % (L === 1 ? 3 : 9) === 0); k.rohr(Px, Px.map((_, i) => lerp(r0, r0 * 0.60, i / (Px.length - 1))), [13, 7, 4][L], 'rinde_alt', { form: L < 2 ? wulst(ph, 0.17) : null, dreh: L < 2 ? 1.1 : 0, kappe: 0.5 }); koepfe.push(V.mad(b, V.norm(V.sub(b, m)), -0.15)); }
  const { pads, aeste } = kronenbau(k, { zahl: 17, C, R: RK, yMin: -0.55, innen0: 0.66, g: 1.0, haupt: 6, start: (h) => koepfe[h > 0 && h < 4 ? 1 : 0], ra: 0.14, knorr: 0.20, ph: 2.0 }); aeste.forEach((e) => {}); geruest(k, aeste, 'rinde_alt', [0, 0.06, 0.12][L]);
  for (const [c, g] of pads) { const R = [g, g * 0.84, g]; bueschel(k, ['olive_a', 'olive_b'], c, R, [21, 11, 5][L], [1.02, 1.42, 2.05][L], { krone, unten: -0.7, streu: 0.9, ab: 0.8, hebt: 0.1, kk: 0.45, t0: 0.42, t1: 0.92 }); innen(k, c, R, [2, 1, 1][L], g * 1.0, krone); }
  return { circles: [[0.55, 0.05, 0, 2.2]] };
}

function zypresse(k) {
  const { r, L } = k, H = 9; const rad = (y) => { const t = clamp((y - 0.25) / (H - 0.25)); return 0.80 * Math.min(1, 0.50 + t * 3.2) * (1 - smooth(0.30, 1.02, t) * 0.86) * (1 + 0.05 * Math.sin(y * 2.3)); }; const mitte = (y) => [0.10 * Math.sin(y * 0.42), y, 0.06 * Math.sin(y * 0.55 + 1)];
  const P = [-0.5, 0.05, 0.6, 1.2].map(mitte); k.rohr(L < 2 ? P : [P[0], P[3]], { a: 0.19, b: 0.13 }, [8, 5, 3][L], 'rinde_nadel', { form: L < 2 ? wurzel(0.19, 5, 0.3, 0.5) : null });
  const hull = (p) => { const c = mitte(p[1]), d = [p[0] - c[0], 0, p[2] - c[2]], l = V.len(d) || 1; return [d[0] / l, 0.28 + smooth(0.8, 1, p[1] / H) * 0.8, d[2] / l]; };
  const reihen = [29, 19, 11][L], je = [15, 10, 7][L]; for (let q = 0; q < reihen; q++) { const t = q / (reihen - 1), y = lerp(0.28, H * [0.88, 0.85, 0.80][L], t ** 0.96), R = rad(y), n = Math.max(3, Math.round(je * (0.42 + 0.58 * (R / 0.8)))); for (let i = 0; i < n; i++) { const w = ((i + (q % 2) * 0.5 + r.s(0.16)) / n) * 2 * PI, a = [Math.cos(w), 0, Math.sin(w)], yy = y + r.s(0.16), l = [0.98, 1.30, 1.75][L] * r.z(0.80, 1.18) * lerp(1, 0.86, t), br = l * [0.50, 0.62, 0.72][L], aus = lerp(0.24, 0.10, t) + r.s(0.05); k.karte(i % 2 ? 'zyp_a' : 'zyp_b', V.mad(mitte(yy), a, R * r.z(0.52, 0.84)), V.norm([a[0] * aus + r.s(0.07), 1, a[2] * aus + r.s(0.07)]), V.norm([a[0] + r.s(0.25), 0.1, a[2] + r.s(0.25)]), l, br, { nl: [2, 1, 1][L], nq: L < 2 ? 2 : 1, dach: 0.62, bieg: -0.22, hull, k: 0.78, spiegel: r() < 0.5 }); } }
  for (let i = 0; i < 3 - (L === 2); i++) { const w = i * 2.1, a = [Math.cos(w), 0, Math.sin(w)]; k.karte('zyp_a', V.mad(mitte(H * 0.875), a, 0.02), [a[0] * 0.05, 1, a[2] * 0.05], a, H * 0.125, 0.52, { nl: 1, nq: L < 2 ? 2 : 1, dach: 0.8, hull, k: 0.7 }); }
  // dunkler Kern gegen durchscheinenden Himmel
  if (L < 2) { const n = [9, 5][L]; for (let q = 0; q < n; q++) { const y = lerp(0.5, H * 0.78, q / (n - 1)), R = rad(y) * 0.42, m = [4, 3][L]; for (let i = 0; i < m; i++) { const w = ((i + q * 0.5) / m) * 2 * PI, a = [Math.cos(w), 0, Math.sin(w)], h = (H * 0.86) / n; k.karte('innen', V.mad(mitte(y - h * 0.5), a, R), OBEN, a, h * 1.15, R * 2.4, { nl: 1, nq: 1, hull, k: 0.95 }); } } }
  return { circles: [[0.5, 0, 0, H * 0.92]] };
}

function totbaum(k) {
  const { r, L } = k; const S = kurve([0, -0.5, 0], [0.06, 1, 0.03], 5.6, 12, [0.30, 0, -0.18], r, 0.12), Sx = L === 0 ? S : S.filter((_, i) => i % (L === 1 ? 2 : 4) === 0), wul = (w, i, y) => 1 + 0.10 * Math.cos(w * 3 + y * 1.3) + 0.07 * Math.cos(w * 5 - y * 2) + 0.85 * smooth(0.65, -0.45, y) * (0.5 + 0.5 * Math.cos(w * 5 + 0.6));
  k.rohr(Sx, Sx.map((_, i) => lerp(0.34, 0.12, (i / (Sx.length - 1)) ** 0.85)), [15, 8, 4][L], 'rinde_alt', { form: L < 2 ? wul : null, dreh: L < 2 ? 0.8 : 0, kappe: 2.2 }); const aeste = [];
  const zweig = (p, d, l, r0, st) => { const n = [7, 5, 4, 3][st], P = kurve(p, d, l, n, [0, st === 0 ? 0.55 : 0.2, 0], r, [0.20, 0.24, 0.28, 0.3][st]); aeste.push([P, r0, Math.max(0.006, r0 * (st === 0 ? 0.30 : 0.22)), st]); if (st >= 3) return; const m = [4, 3, 2][st]; for (let j = 0; j < m; j++) { const t = lerp(0.36, 0.94, (j + r() * 0.6) / m), [q, e] = auf(P, t), ax = V.norm([r.s(1), r.s(1), r.s(1)]), dd = V.norm(V.add(V.dreh(e, ax, r.z(0.5, 0.95) * (r() < 0.5 ? -1 : 1)), [0, 0.16, 0])); zweig(q, dd, l * r.z(0.40, 0.62), r0 * lerp(0.62, 0.30, t), st + 1); } };
  for (let i = 0; i < 7; i++) { const t = lerp(0.46, 0.99, i / 6), [p] = auf(S, t), w = i * 2.4 + 0.9 + r.s(0.3), l = lerp(2.3, 1.35, i / 6) * r.z(0.85, 1.12); zweig(p, [Math.cos(w), r.z(0.35, 0.9), Math.sin(w)], l, lerp(0.145, 0.075, i / 6), 0); }
  aeste.sort((a, b) => b[1] - a[1]); const bud = [4450, 1360, 250][L]; for (const [P, a, b, st] of aeste) { const seg = L === 2 ? 3 : [[8, 6, 4, 3], [5, 4, 3, 3]][L][st], Px = L === 0 ? P : P.filter((_, i) => i === 0 || i === P.length - 1 || (L === 1 && i % 2 === 0 && st < 2)); if (k.tris + seg * 2 * (Px.length - 1) + seg > bud) continue; k.rohr(Px, { a: a * (L === 2 ? 1.25 : 1), b }, seg, 'rinde_alt', { kappe: L === 0 || st < 1 ? 1.6 : 0 }); }
  return { circles: [[0.44, 0, 0, 5.2]] };
}

function busch(k, art) {
  const { r, L } = k;
  if (art === 'a') { const C = [0, 0.52, 0], RK = [0.98, 0.86, 0.94], krone = huelle([0, 0.30, 0], RK, 0.15); if (L === 0) for (let i = 0; i < 6; i++) { const w = i * 1.05 + r(), P = kurve([Math.cos(w) * 0.05, -0.15, Math.sin(w) * 0.05], [Math.cos(w) * 0.6, 1, Math.sin(w) * 0.6], 0.8, 3, [0, 0, 0], r, 0.2); k.rohr(P, { a: 0.028, b: 0.010 }, 4, 'rinde_laub'); } const n = [118, 62, 30][L], gr = [0.60, 0.82, 1.08][L]; for (const [c, g, a] of [[[0, 0.62, 0], 0.70, 0.40], [[0.42, 0.42, 0.20], 0.52, 0.22], [[-0.38, 0.46, 0.26], 0.50, 0.20], [[-0.05, 0.42, -0.42], 0.52, 0.18]]) bueschel(k, ['busch'], c, [g, g * 0.88, g], Math.round(n * a), gr, { krone, unten: -0.75, streu: 1.0, ab: 0.6, kk: 0.6, t0: 0.5, t1: 0.9 }); if (L < 2) innen(k, [0, 0.45, 0], [0.9, 0.7, 0.9], L ? 4 : 9, 0.72, krone); return { circles: [] }; }
  // Heide und Ginster: aufrechte Fächer aus der Mitte, außen flacher, am Fuß Heide
  const krone = (p) => { const l = Math.hypot(p[0], p[2]) || 1; return [p[0] / l, 0.45, p[2] / l]; }, Rg = [[[0.05, 5, 0.06, 1.16], [0.22, 9, 0.26, 1.06], [0.42, 13, 0.52, 0.92], [0.58, 17, 0.95, 0.70]], [[0.08, 3, 0.08, 1.12], [0.28, 7, 0.30, 0.98], [0.52, 9, 0.60, 0.78]], [[0.06, 3, 0.10, 1.12], [0.34, 6, 0.46, 0.92]]][L];
  Rg.forEach(([ra, n, neig, h], q) => { for (let i = 0; i < n; i++) { const w = ((i + r.s(0.25)) / n) * 2 * PI + q * 0.7, a = [Math.cos(w), 0, Math.sin(w)], hh = h * r.z(0.86, 1.12), ka = q === Rg.length - 1 ? (i % 3 === 0 ? 'ginster' : 'heide') : i % 5 === 4 ? 'heide' : 'ginster'; k.karte(ka, V.add(V.mul(a, ra * r.z(0.8, 1.15)), [0, -0.08 - 0.05 * q, 0]), V.norm([a[0] * neig + r.s(0.1), 1, a[2] * neig + r.s(0.1)]), a, hh, hh * r.z(0.84, 1.0) * [1, 1.15, 1.4][L], { nl: [3, 2, 1][L], nq: L < 2 ? 2 : 1, dach: 0.5, bieg: 0.35 + 0.3 * q, hull: krone, k: 0.72, spiegel: r() < 0.5 }); } });
  return { circles: [] };
}
function gras(k) {
  const { r, L } = k; const krone = (p) => { const l = Math.hypot(p[0], p[2]) || 1; return [p[0] / l, 0.42, p[2] / l]; }, Rg = [[[0.03, 3, 0.10, 0.80], [0.11, 6, 0.40, 0.74], [0.17, 9, 0.98, 0.64]], [[0.04, 3, 0.14, 0.80], [0.15, 7, 0.72, 0.68]], [[0.05, 6, 0.40, 0.78]]][L];
  Rg.forEach(([ra, n, neig, h], q) => { for (let i = 0; i < n; i++) { const w = ((i + r.s(0.28)) / n) * 2 * PI + q * 0.9, a = [Math.cos(w), 0, Math.sin(w)], hh = h * r.z(0.84, 1.12); k.karte('gras', V.add(V.mul(a, ra), [0, -0.10 - 0.02 * q, 0]), V.norm([a[0] * neig + r.s(0.12), 1, a[2] * neig + r.s(0.12)]), a, hh, hh * r.z(1.05, 1.30), { nl: L === 0 ? 3 : 2, nq: L === 0 ? 2 : L === 1 ? 2 : 1, dach: 0.45, bieg: 0.45 + 0.40 * q, hull: krone, k: 0.8, spiegel: r() < 0.5 }); } });
  return { circles: [] };
}

export const BAEUME = {
  tanne_a: [(k) => tanne(k, { H: 11, r0: 0.25, y0: 0.95, quirle: 20, l: 3.0, kegel: 0.90 }), [4500, 1400, 260], [5.6, 5.6, 11]],
  tanne_b: [(k) => tanne(k, { H: 8, r0: 0.17, y0: 0.9, quirle: 19, l: 1.75, kegel: 0.85, wind: 0.85, lehn: 0.85 }), [4500, 1400, 260], [3.6, 3.2, 8]],
  kiefer: [kiefer, [4500, 1400, 260], [8, 7, 9]], zypresse: [zypresse, [4500, 1400, 260], [1.8, 1.8, 9]],
  laubbaum_a: [(k) => laubbaum(k, { r0: 0.42, stamm: 2.1, haupt: 6, zahl: 19, C: [0, 5.55, 0], R: [4.7, 3.55, 4.5], g: 1.62, gr: [1.42, 1.95, 2.75], n: [16, 9, 4], kachel: ['eiche_a', 'eiche_b'] }), [4500, 1400, 260], [9.5, 9.5, 9]],
  laubbaum_b: [olive, [4500, 1400, 260], [6.5, 6, 7]], totbaum: [totbaum, [4500, 1400, 260], [5, 5, 6.5]],
  busch_a: [(k) => busch(k, 'a'), [1200, 350, 70], [2, 2, 1.4]], busch_b: [(k) => busch(k, 'b'), [1200, 350, 70], [2, 2, 1.1]], grasbueschel: [gras, [220, 80, 24], [1.1, 1.1, 0.7]],
};
export function baue(id) { return [0, 1, 2].map((L) => { const k = new Netz(id, L); k.meta = BAEUME[id][0](k); return k; }); }

if (process.argv[1]?.endsWith('laub.mjs')) {
  const ids = process.argv.slice(2).filter((a) => !a.startsWith('--')), io = new NodeIO(); const r2 = (v) => Math.round(v * 100) / 100 + 0;
  for (const id of ids.length ? ids : Object.keys(BAEUME)) {
    const K = baue(id), doc = new Document(), buf = doc.createBuffer(), sc = doc.createScene(), mat = doc.createMaterial('laub').setAlphaMode('MASK').setAlphaCutoff(0.5).setDoubleSided(true).setMetallicFactor(0).setRoughnessFactor(1); const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; const acc = (a, t) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
    K.forEach((k, L) => { if (!L) for (let i = 0; i < k.P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], k.P[i]); hi[i % 3] = Math.max(hi[i % 3], k.P[i]); } const p = doc.createPrimitive().setAttribute('POSITION', acc(new Float32Array(k.P), 'VEC3')).setAttribute('NORMAL', acc(new Float32Array(k.N), 'VEC3')).setAttribute('TEXCOORD_0', acc(new Float32Array(k.U), 'VEC2')).setIndices(acc(new Uint32Array(k.I), 'SCALAR')).setMaterial(mat); sc.addChild(doc.createNode('lod' + L).setMesh(doc.createMesh('lod' + L).addPrimitive(p))); });
    await io.write(`${Q}raw/${id}.glb`, doc); const tris = K.map((k) => k.tris), bud = BAEUME[id][1];
    fs.writeFileSync(`${Q}meta/${id}.json`, JSON.stringify({ id, family: 'natur', atlas: 'laub', size: [r2(hi[0] - lo[0]), r2(hi[2] - lo[2]), r2(hi[1])], min: lo.map(r2), max: hi.map(r2), tris, welle: 3, boxes: [], circles: K[0].meta.circles.map((c) => c.map(r2)), floors: [], anchors: {}, lamps: [] }));
    console.log(id.padEnd(13), tris.join('/').padEnd(15), 'Karten', K.map((k) => k.karten).join('/').padEnd(12), 'Maß', [hi[0] - lo[0], hi[2] - lo[2], hi[1]].map((v) => v.toFixed(2)).join(' × '), tris.every((t, i) => t <= bud[i]) ? '' : '!!! BUDGET ' + bud.join('/'));
  }
}
