// Gehrock: verstreute Farbfetzen (Gold, Rosa) aus den gebackenen Karten der geschützten Dateien `wear/top_gehrock_{col,nrm,orm}.webp` nehmen.
// Die Dateien bleiben unverändert; das Ergebnis liegt als eigener Satz unter public/assets/gear600/wear/ (`WEAR_MAPS_600` in heroKit.ts).
// Aufruf: node tools/gear600/clean_coat.mjs [stück,…] [--view=ordner]
import { mkdirSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { HERO, io } from './figure.mjs';

const view = process.argv.find((a) => a.startsWith('--view='))?.slice(7), OUT = process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? 'public/assets/gear600/wear/'; // --out= für Probesätze

export async function mesh(sex, stem = 'top_gehrock') {
  const doc = await (await io()).read(`${HERO}wear/${stem}_${sex}.glb`), out = [];
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const P = p.getAttribute('POSITION'), U = p.getAttribute('TEXCOORD_0'), n = P.getCount(), pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), e = [0, 0, 0], u = [0, 0];
    for (let i = 0; i < n; i++) { P.getElement(i, e); pos.set([-e[0], e[1], -e[2]], i * 3); U.getElement(i, u); uv.set(u, i * 2); }
    out.push({ name: p.getMaterial()?.getName() ?? m.getName(), pos, uv, idx: Uint32Array.from(p.getIndices().getArray()) });
  }
  return out;
}

/** Ansichten nebeneinander (reine Farbkarte mit einfachem Licht) */
export async function sheet(parts, tex, T, file, yaws = [0, 0.8, 1.6, 2.4, 3.14, -2.4, -1.6, -0.8], gain = 1.6) {
  const W = 300, H = 620, K = 520, out = Buffer.alloc(W * yaws.length * H * 3, 60);
  let y0 = 9, y1 = -9; for (const g of parts) for (let i = 1; i < g.pos.length; i += 3) { y0 = Math.min(y0, g.pos[i]); y1 = Math.max(y1, g.pos[i]); }
  yaws.forEach((yaw, c) => {
    const zb = new Float32Array(W * H).fill(-9), cs = Math.cos(yaw), sn = Math.sin(yaw);
    for (const g of parts) for (let t = 0; t < g.idx.length; t += 3) {
      const v = [0, 1, 2].map((k) => { const i = g.idx[t + k], x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2]; return [W / 2 + (x * cs - z * sn) * K, 10 + (y1 - y) * K, x * sn + z * cs, g.uv[i * 2], g.uv[i * 2 + 1]]; });
      const [a, b, d] = v, det = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]); if (Math.abs(det) < 1e-9) continue;
      const l = 0.65 + (0.35 * Math.abs(det)) / (Math.abs(det) + (Math.abs(b[2] - a[2]) + Math.abs(d[2] - a[2])) * K * 0.4);
      for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]))); y <= Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], d[1]))); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]))); x <= Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], d[0]))); x++) {
        const s = ((x + 0.5 - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (y + 0.5 - a[1])) / det, r = ((b[0] - a[0]) * (y + 0.5 - a[1]) - (x + 0.5 - a[0]) * (b[1] - a[1])) / det; if (s < 0 || r < 0 || s + r > 1) continue;
        const z = a[2] + (b[2] - a[2]) * s + (d[2] - a[2]) * r; if (z < zb[y * W + x]) continue; zb[y * W + x] = z;
        const uu = a[3] + (b[3] - a[3]) * s + (d[3] - a[3]) * r, vv = a[4] + (b[4] - a[4]) * s + (d[4] - a[4]) * r, q = (Math.min(T - 1, Math.floor(((vv % 1) + 1) % 1 * T)) * T + Math.min(T - 1, Math.floor(((uu % 1) + 1) % 1 * T))) * 3, o = (y * W * yaws.length + c * W + x) * 3;
        for (let k = 0; k < 3; k++) out[o + k] = Math.min(255, tex[q + k] * l * gain);
      }
    }
  });
  await sharp(out, { raw: { width: W * yaws.length, height: H, channels: 3 } }).jpeg({ quality: 92 }).toFile(file);
}

/** Regeln je Stück: Grundstoff erkennen, was bleibt (große zusammenhängende Teile), was fällt */
const unit = (d, i) => { const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, l = Math.hypot(r, g, b) || 1; return [r / l, g / l, b / l, l]; };
const RULES = {
  // Grundstoff braun; Kragen, Revers, Knopfschlaufen, Kantenborte (ein Teil) und die beiden Aufschläge bleiben, alle losen Fetzen fallen
  top_gehrock: { base: (d, i) => { const [r, g, b, l] = unit(d, i); return Math.hypot(r - 0.7639, g - 0.5269, b - 0.3725) < 0.1 && l < 0.6; }, keep: 5000,
    // die abgerissene unterste Schlaufe neben der Kantenborte
    cut: (x, y, z) => y > 0.75 && y < 0.945 && z > 0 && Math.abs(x) > 0.172 + (0.915 - y) * 0.17 },
};
const V = 0.004, L = 0.012, GROW = 4, GUTTER = 10;

/**
 * Zweifarbige Stücke: verwischte Flecken der einen Farbe in der anderen. Jeder rote oder helle Bildpunkt fragt seine Umgebung (Radius `r`, gleiche
 * Flächenrichtung); widerspricht ihm die Mehrheit deutlich, bekommt er ihre Farbe. Gerade Farbgrenzen bleiben stehen (dort steht es halbe-halbe),
 * Leder, Gold und Knöpfe stimmen nicht mit und bleiben. `box`: nur in diesem Bereich.
 */
const red = (d, i) => d[i] > 60 && d[i] > d[i + 1] * 2.4 && d[i] > d[i + 2] * 2.4, pale = (d, i) => Math.min(d[i], d[i + 1], d[i + 2]) > 105 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 26;
const blush = (d, i) => !red(d, i) && !pale(d, i) && d[i] > 105 && d[i] > d[i + 1] * 1.09 && Math.abs(d[i + 1] - d[i + 2]) < 26;
const VOTE = {
  top_waffenrock: { r: 0.045, win: 0.74, cell: 0.004 },
  feet_stulpen: { r: 0.035, win: 0.62, cell: 0.008 },
};
async function vote(stem) {
  const R = VOTE[stem], load = async (k) => (await sharp(`${HERO}wear/${stem}_${k}.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true }));
  const { data: col, info } = await load('col'), orm = (await load('orm')).data, T = info.width, cell = new Int32Array(T * T).fill(-1), pos = new Float32Array(T * T * 3), cells = [], ids = new Map();
  for (const g of await mesh('male', stem)) for (let t = 0; t < g.idx.length; t += 3) {
    const ii = [0, 1, 2].map((k) => g.idx[t + k]), [a, b, d] = ii.map((i) => [g.uv[i * 2] * T, g.uv[i * 2 + 1] * T, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]]);
    const u = [b[2] - a[2], b[3] - a[3], b[4] - a[4]], v = [d[2] - a[2], d[3] - a[3], d[4] - a[4]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], m = n.map(Math.abs), ax = m[0] > m[1] && m[0] > m[2] ? 0 : m[1] > m[2] ? 1 : 2, bin = ax * 2 + (n[ax] > 0 ? 1 : 0), nl = Math.hypot(...n) || 1;
    const det = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]); if (Math.abs(det) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]))); y <= Math.min(T - 1, Math.max(a[1], b[1], d[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]))); x <= Math.min(T - 1, Math.max(a[0], b[0], d[0])); x++) {
      const s = ((x + 0.5 - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (y + 0.5 - a[1])) / det, r = ((b[0] - a[0]) * (y + 0.5 - a[1]) - (x + 0.5 - a[0]) * (b[1] - a[1])) / det; if (s < -0.02 || r < -0.02 || s + r > 1.02) continue;
      const o = y * T + x, p = [0, 1, 2].map((k) => a[2 + k] + (b[2 + k] - a[2 + k]) * s + (d[2 + k] - a[2 + k]) * r), k = `${p.map((q) => Math.floor(q / R.cell)).join()},${bin}`; pos.set(p, o * 3); let c = ids.get(k); if (c === undefined) { ids.set(k, c = cells.length); cells.push({ p: [0, 0, 0], n: [0, 0, 0], k: 0, red: 0, pale: 0, sum: [new Float64Array(7), new Float64Array(7)] }); } cell[o] = c;
      const e = cells[c]; e.k++; for (let q = 0; q < 3; q++) { e.p[q] += p[q]; e.n[q] += n[q] / nl; }
    }
  }
  for (const e of cells) { e.p = e.p.map((x) => x / e.k); const l = Math.hypot(...e.n) || 1; e.n = e.n.map((x) => x / l); }
  const cls = new Uint8Array(T * T); for (let o = 0; o < T * T; o++) if (cell[o] >= 0) cls[o] = red(col, o * 3) ? 1 : pale(col, o * 3) ? 2 : blush(col, o * 3) ? 3 : 0;
  const G = new Map(); cells.forEach((e, i) => { const k = e.p.map((x) => Math.floor(x / R.r)).join(); let l = G.get(k); if (!l) G.set(k, l = []); l.push(i); });
  let changed = 0; const want = new Uint8Array(cells.length);
  for (let it = 0; it < 3; it++) {
    for (const e of cells) { e.red = e.pale = 0; e.sum[0].fill(0); e.sum[1].fill(0); }
    for (let o = 0; o < T * T; o++) if (cls[o] === 1 || cls[o] === 2) { const e = cells[cell[o]], s = e.sum[cls[o] - 1]; if (cls[o] === 1) e.red++; else e.pale++; if ((cls[o] === 1 ? red : pale)(col, o * 3)) { for (let c = 0; c < 3; c++) { s[c] += col[o * 3 + c]; s[3 + c] += orm[o * 3 + c]; } s[6]++; } }
    cells.forEach((e, i) => { const k = e.p.map((x) => Math.floor(x / R.r)); let a = 0, b = 0; for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const j of G.get(`${k[0] + x},${k[1] + y},${k[2] + z}`) ?? []) { const f = cells[j], d = Math.hypot(f.p[0] - e.p[0], f.p[1] - e.p[1], f.p[2] - e.p[2]); if (d > R.r || f.n[0] * e.n[0] + f.n[1] * e.n[1] + f.n[2] * e.n[2] < 0.35) continue; const w = 1 - (0.6 * d) / R.r; a += f.red * w; b += f.pale * w; } want[i] = a > (a + b) * R.win ? 1 : b > (a + b) * R.win ? 2 : 0; });
    for (let o = 0; o < T * T; o++) if (cls[o]) { const w = want[cell[o]]; if (w && w !== cls[o]) { cls[o] = w; if (it === 2 || true) changed++; } }
  }
  // Farbe der neuen Zugehörigkeit aus der Umgebung
  const memo = new Map(), done = new Map(), base = [0, 1].map((k) => { const s = new Float64Array(7); for (const e of cells) for (let c = 0; c < 7; c++) s[c] += e.sum[k][c]; return s; });
  const around = (e, r) => { const q = e.p.map((x) => Math.floor(x / R.r)), m = Math.ceil(r / R.r), l = []; for (let x = -m; x <= m; x++) for (let y = -m; y <= m; y++) for (let z = -m; z <= m; z++) for (const i of G.get(`${q[0] + x},${q[1] + y},${q[2] + z}`) ?? []) l.push(cells[i]); return l; };
  const fillOf = (c, k) => { const key = c * 2 + k; let s = memo.get(key); if (s) return s; s = new Float64Array(7); const e = cells[c]; for (const r of [0.03, 0.06, 0.12]) { s.fill(0); for (const f of around(e, r)) if (f.sum[k][6] && Math.hypot(f.p[0] - e.p[0], f.p[1] - e.p[1], f.p[2] - e.p[2]) < r && f.n[0] * e.n[0] + f.n[1] * e.n[1] + f.n[2] * e.n[2] > 0.2) for (let q = 0; q < 7; q++) s[q] += f.sum[k][q]; if (s[6] > 500) break; } if (s[6] < 50) s = base[k]; memo.set(key, s); return s; };
  const put = (o, s) => { const g = ((o * 2654435761) >>> 0) / 4294967296 - 0.5; for (let c = 0; c < 3; c++) { col[o * 3 + c] = Math.max(0, Math.min(255, Math.round(s[c] / s[6] + g * 3))); orm[o * 3 + c] = Math.round(s[3 + c] / s[6]); } };
  const src = Buffer.from(col); let n = 0;
  for (let o = 0; o < T * T; o++) if (cls[o] === 1 || cls[o] === 2) { const was = red(src, o * 3) ? 1 : pale(src, o * 3) ? 2 : 3; if (was === cls[o]) continue; const s = fillOf(cell[o], cls[o] - 1); if (!s[6]) continue; put(o, s); done.set(o, s); n++; }
  let edge = [...done.keys()]; for (let s = 0; s < GUTTER; s++) { const next = []; for (const o of edge) for (const q of [o - 1, o + 1, o - T, o + T]) if (q >= 0 && q < T * T && cell[q] < 0 && !done.has(q)) { const v = done.get(o); put(q, v); done.set(q, v); next.push(q); } edge = next; }
  const dir = OUT, raw = { raw: { width: T, height: T, channels: 3 } }; mkdirSync(dir, { recursive: true });
  await sharp(col, raw).webp({ quality: 90, effort: 6 }).toFile(`${dir}${stem}_col.webp`); await sharp(orm, raw).webp({ quality: 88, effort: 6 }).toFile(`${dir}${stem}_orm.webp`);
  console.log(stem, T, 'umgestimmt', n, 'Bildpunkte,', ['col', 'orm'].map((k) => `${k} ${(statSync(`${dir}${stem}_${k}.webp`).size / 1024).toFixed(0)}/${(statSync(`${HERO}wear/${stem}_${k}.webp`).size / 1024).toFixed(0)} KB`).join(' '));
}

async function clean(stem) {
  const R = RULES[stem], load = async (k) => (await sharp(`${HERO}wear/${stem}_${k}.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true }));
  const { data: col, info } = await load('col'), nrm = (await load('nrm')).data, orm = (await load('orm')).data, T = info.width;
  const pos = new Float32Array(T * T * 3), has = new Uint8Array(T * T);
  for (const g of await mesh('male', stem)) for (let t = 0; t < g.idx.length; t += 3) {
    const [a, b, d] = [0, 1, 2].map((k) => { const i = g.idx[t + k]; return [g.uv[i * 2] * T, g.uv[i * 2 + 1] * T, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]]; });
    const det = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]); if (Math.abs(det) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]))); y <= Math.min(T - 1, Math.max(a[1], b[1], d[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]))); x <= Math.min(T - 1, Math.max(a[0], b[0], d[0])); x++) {
      const s = ((x + 0.5 - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (y + 0.5 - a[1])) / det, r = ((b[0] - a[0]) * (y + 0.5 - a[1]) - (x + 0.5 - a[0]) * (b[1] - a[1])) / det; if (s < -0.02 || r < -0.02 || s + r > 1.02) continue;
      const o = y * T + x; has[o] = 1; for (let k = 0; k < 3; k++) pos[o * 3 + k] = a[2 + k] + (b[2 + k] - a[2 + k]) * s + (d[2 + k] - a[2 + k]) * r;
    }
  }
  // 1 Grundstoff · 2 bleibt · 3 fällt
  const st = new Uint8Array(T * T), key = (o, v) => `${Math.floor(pos[o * 3] / v)},${Math.floor(pos[o * 3 + 1] / v)},${Math.floor(pos[o * 3 + 2] / v)}`;
  for (let o = 0; o < T * T; o++) if (has[o]) st[o] = R.base(col, o * 3) ? 1 : 2;
  /** räumlich zusammenhängende Teile der gewählten Bildpunkte, die kleiner als `min` Zellen sind, fallen */
  const dropSmall = (pick, min) => {
    const vox = new Map(); for (let o = 0; o < T * T; o++) if (pick(o)) { const k = key(o, V), e = vox.get(k); if (e) e.push(o); else vox.set(k, [o]); }
    const seen = new Set(); for (const k0 of vox.keys()) { if (seen.has(k0)) continue; const list = [k0]; seen.add(k0); for (let i = 0; i < list.length; i++) { const p = list[i].split(',').map(Number); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const q = `${p[0] + a},${p[1] + b},${p[2] + c}`; if (vox.has(q) && !seen.has(q)) { seen.add(q); list.push(q); } } } if (list.length < min) for (const k of list) for (const o of vox.get(k)) st[o] = 3; }
  };
  for (let o = 0; o < T * T; o++) if (st[o] === 2 && R.cut(pos[o * 3], pos[o * 3 + 1], pos[o * 3 + 2])) st[o] = 3;
  // räumlich zusammenhängende Teile unter `keep` Zellen fallen (über Kartengrenzen hinweg)
  const vox = new Map(); for (let o = 0; o < T * T; o++) if (st[o] === 2) { const k = key(o, V), e = vox.get(k); if (e) e.push(o); else vox.set(k, [o]); }
  const seen = new Set();
  for (const k0 of vox.keys()) {
    if (seen.has(k0)) continue;
    const list = [k0]; seen.add(k0);
    for (let i = 0; i < list.length; i++) { const p = list[i].split(',').map(Number); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const q = `${p[0] + a},${p[1] + b},${p[2] + c}`; if (vox.has(q) && !seen.has(q)) { seen.add(q); list.push(q); } } }
    if (list.length < R.keep) for (const k of list) for (const o of vox.get(k)) st[o] = 3;
  }
  // Säume der Fetzen mitnehmen (weiche Übergänge der Karte)
  for (let s = 0; s < GROW; s++) { const add = []; for (let o = T; o < T * T - T; o++) if (st[o] === 1 && (st[o - 1] === 3 || st[o + 1] === 3 || st[o - T] === 3 || st[o + T] === 3)) add.push(o); for (const o of add) st[o] = 3; }
  // Mittelwerte des Grundstoffs in der Nähe (räumlich, über Kartengrenzen hinweg)
  const near = new Map(); for (let o = 0; o < T * T; o++) if (st[o] === 1) { const k = key(o, L); let e = near.get(k); if (!e) near.set(k, e = new Float64Array(7)); for (let c = 0; c < 3; c++) { e[c] += col[o * 3 + c]; e[3 + c] += orm[o * 3 + c]; } e[6]++; }
  const fill = (o) => { const p = [0, 1, 2].map((k) => Math.floor(pos[o * 3 + k] / L)), s = new Float64Array(7); for (let r = 1; r < 9; r++) { s.fill(0); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) { const e = near.get(`${p[0] + a},${p[1] + b},${p[2] + c}`); if (e) for (let k = 0; k < 7; k++) s[k] += e[k]; } if (s[6] > 400) break; } return s; };
  const memo = new Map(); let n = 0;
  const put = (o, s) => { const g = ((o * 2654435761) >>> 0) / 4294967296 - 0.5; for (let c = 0; c < 3; c++) { col[o * 3 + c] = Math.max(0, Math.min(255, Math.round(s[c] / s[6] + g * 3))); orm[o * 3 + c] = Math.round(s[3 + c] / s[6]); } nrm[o * 3] = nrm[o * 3 + 1] = 128; nrm[o * 3 + 2] = 255; };
  const done = new Map(); for (let o = 0; o < T * T; o++) if (st[o] === 3) { const k = key(o, L); let s = memo.get(k); if (!s) memo.set(k, s = fill(o)); if (!s[6]) continue; put(o, s); done.set(o, s); n++; }
  // Rand um die Karteninseln nachziehen
  let edge = [...done.keys()]; for (let s = 0; s < GUTTER; s++) { const next = []; for (const o of edge) for (const q of [o - 1, o + 1, o - T, o + T]) if (q >= 0 && q < T * T && !has[q] && !done.has(q)) { const v = done.get(o); put(q, v); done.set(q, v); next.push(q); } edge = next; }
  const dir = OUT; mkdirSync(dir, { recursive: true });
  const raw = { raw: { width: T, height: T, channels: 3 } };
  await sharp(col, raw).webp({ quality: 92, effort: 6 }).toFile(`${dir}${stem}_col.webp`); await sharp(nrm, raw).webp({ quality: 96, effort: 6 }).toFile(`${dir}${stem}_nrm.webp`); await sharp(orm, raw).webp({ quality: 92, effort: 6 }).toFile(`${dir}${stem}_orm.webp`);
  console.log(stem, T, 'geglättet', n, 'Bildpunkte,', ['col', 'nrm', 'orm'].map((k) => `${k} ${(statSync(`${dir}${stem}_${k}.webp`).size / 1024).toFixed(0)}/${(statSync(`${HERO}wear/${stem}_${k}.webp`).size / 1024).toFixed(0)} KB`).join(' '));
  if (view) { const { data } = await sharp(`${dir}${stem}_col.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true }); for (const sex of ['male', 'female']) await sheet(await mesh(sex, stem), data, T, `${view}/${stem}_${sex}_neu.jpg`); }
}
if (process.argv[1]?.endsWith('clean_coat.mjs')) { const want = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2].split(',') : [...Object.keys(RULES), ...Object.keys(VOTE)]; for (const stem of want) await (RULES[stem] ? clean : vote)(stem); }
