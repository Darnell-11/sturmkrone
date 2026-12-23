// Vermisst Schulter, Rücken und Taille über jeder Oberbekleidung (Arme hängend) → src/gear600/bodyFit.ts
// Aufruf: node tools/gear600/fit_body.mjs [--write]
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { HERO, loadFigure } from './figure.mjs';

const A = (-72 * Math.PI) / 180, C = Math.cos(A), S = Math.sin(A);
/** Arme hängen lassen (lineares Skinning, Oberarm samt Unterarm und Hand starr um das Gelenk) */
function pose(parts, J) {
  const L = J.J_Bip_L_UpperArm, R = J.J_Bip_R_UpperArm, out = [];
  for (const p of parts) {
    const pos = new Float32Array(p.pos.length);
    const arm = p.jn.map((n) => (/_L_(UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little)/.test(n) ? 1 : /_R_(UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little)/.test(n) ? -1 : 0));
    for (let i = 0; i < p.pos.length / 3; i++) {
      const x = p.pos[i * 3], y = p.pos[i * 3 + 1], z = p.pos[i * 3 + 2];
      let wl = 0, wr = 0, w = 0;
      if (p.ji) for (let k = 0; k < 4; k++) { const v = p.jw[i][k]; w += v; const a = arm[p.ji[i][k]]; if (a > 0) wl += v; else if (a < 0) wr += v; }
      wl /= w || 1; wr /= w || 1;
      const l = [L[0] + (x - L[0]) * C - (y - L[1]) * S, L[1] + (x - L[0]) * S + (y - L[1]) * C], r = [R[0] + (x - R[0]) * C + (y - R[1]) * S, R[1] - (x - R[0]) * S + (y - R[1]) * C];
      pos[i * 3] = x * (1 - wl - wr) + l[0] * wl + r[0] * wr; pos[i * 3 + 1] = y * (1 - wl - wr) + l[1] * wl + r[1] * wr; pos[i * 3 + 2] = z;
    }
    out.push(pos);
  }
  return out;
}
const each = (list, f) => { for (const pos of list) for (let i = 0; i < pos.length; i += 3) f(pos[i], pos[i + 1], pos[i + 2]); };
const r3 = (v) => +v.toFixed(3);
const isArm = (n) => /_(L|R)_(UpperArm|LowerArm|Hand|Thumb|Index|Middle|Ring|Little)/.test(n);
/**
 * Tragegurt über die linke Schulter: zehn Strahlen (Ursprung und Richtung im Raum des oberen Brustkorbs, Maß k) nach außen auf Haut und Oberteil,
 * gespeichert wird der Abstand. Reihenfolge = Verlauf vom Rücken oben über die Schulter, die Brust hinab und unter der Achsel zurück.
 */
export const STRAP_RAYS = [
  [0, 0.03, -0.01, 150], [0.098, -0.02, 0, 'hb'], [0.1, -0.02, 0, 'h'], [0.1, -0.02, 0, 'hv'], [0, 0.0, 0.02, 40], [0, -0.07, 0.03, 44], [0, -0.13, 0.03, 62], [0, -0.17, 0.02, 92], [0, -0.19, 0.0, 130], [0, -0.2, 0.0, 156],
];
export function strapDir(d) { if (d === 'h') return [0, 1, 0]; if (d === 'hb') return [0, 0.8, -0.6]; if (d === 'hv') return [0, 0.8, 0.6]; const a = (d * Math.PI) / 180; return [Math.sin(a), 0, Math.cos(a)]; }
function strap(parts, UC, k) {
  const tris = [];
  for (const p of parts) for (let t = 0; t < p.idx.length; t += 3) {
    const v = [p.idx[t], p.idx[t + 1], p.idx[t + 2]];
    if (p.ji && v.every((i) => { let w = 0; for (let q = 0; q < 4; q++) if (isArm(p.jn[p.ji[i][q]])) w += p.jw[i][q]; return w > 0.4; })) continue;
    const q = v.map((i) => [p.pos[i * 3] - UC[0], p.pos[i * 3 + 1] - UC[1], p.pos[i * 3 + 2] - UC[2]]);
    if (q.every((a) => Math.abs(a[1]) > 0.35)) continue;
    tris.push(q);
  }
  return STRAP_RAYS.map(([x, y, z, dir]) => {
    const o = [x * k, y * k, z * k], d = strapDir(dir); let far = 0;
    for (const [A0, B, C0] of tris) {
      const e = [B[0] - A0[0], B[1] - A0[1], B[2] - A0[2]], f = [C0[0] - A0[0], C0[1] - A0[1], C0[2] - A0[2]];
      const h = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]], det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2]; if (Math.abs(det) < 1e-12) continue;
      const s = [o[0] - A0[0], o[1] - A0[1], o[2] - A0[2]], u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det; if (u < 0 || u > 1) continue;
      const c = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]], w = (d[0] * c[0] + d[1] * c[1] + d[2] * c[2]) / det; if (w < 0 || u + w > 1) continue;
      const t = (f[0] * c[0] + f[1] * c[1] + f[2] * c[2]) / det; if (t > far && t < 0.3) far = t;
    }
    return r3(far);
  });
}

const out = {};
for (const sex of ['male', 'female']) {
  const body = await loadFigure(`${HERO}body_${sex}.glb`), J = body.joints, SA = J.J_Bip_L_UpperArm, UC = J.J_Bip_C_UpperChest, HP = J.J_Bip_C_Hips;
  const skin = pose(body.parts, J);
  const tops = ['', ...readdirSync(`${HERO}wear`).filter((f) => f.startsWith('top_') && f.endsWith(`_${sex}.glb`)).map((f) => f.slice(4, -`_${sex}.glb`.length))];
  const capes = ['', 'kapitaen', 'schal', 'schulterpanzer'].filter((c) => !c || existsSync(`${HERO}wear/cape_${c}_${sex}.glb`));
  for (const t of tops) for (const c of capes) {
    const list = [...skin], raw = body.parts.map((p) => p.pos), solid = [...body.parts];
    if (t) { const w = await loadFigure(`${HERO}wear/top_${t}_${sex}.glb`); list.push(...pose(w.parts, J)); raw.push(...w.parts.map((p) => p.pos)); solid.push(...w.parts); }
    if (c) list.push(...pose((await loadFigure(`${HERO}wear/cape_${c}_${sex}.glb`)).parts, J));
    // Schulter: höchster Punkt über dem Gelenk, äußerster Punkt daneben, vorn und hinten
    let top = -9, outX = -9, zf = -9, zb = 9;
    each(list, (x, y, z) => {
      const dx = x - SA[0], dy = y - SA[1], dz = z - SA[2];
      if (dx > -0.05 && dx < 0.03 && Math.abs(dz) < 0.05) top = Math.max(top, dy);
      if (dy > -0.09 && dy < 0.02 && Math.abs(dz) < 0.05 && dx < 0.25) outX = Math.max(outX, dx);
      if (dy > -0.06 && dy < 0.03 && dx > -0.02 && dx < 0.05) { zf = Math.max(zf, dz); zb = Math.min(zb, dz); }
    });
    // Rücken: hinterste Stelle in vier Höhen über/unter dem oberen Brustkorb
    const back = [0.08, 0, -0.1, -0.2].map((h) => { let v = 9; each(list, (x, y, z) => { if (Math.abs(x) < 0.11 && Math.abs(y - UC[1] - h) < 0.03) v = Math.min(v, z - UC[2]); }); return r3(v); });
    const e = [r3(top), r3(outX), r3((zf + zb) / 2), r3((zf - zb) / 2), ...back];
    if (!c) {
      // Taille auf Gürtelhöhe (etwas über dem Hüftgelenk): Breite, vorn, hinten – über Hose und Oberteil, in der Bindungs-Lage (Arme weg)
      let w = 0, f = -9, b = 9;
      const legs = (await loadFigure(`${HERO}wear/legs_leder_${sex}.glb`)).parts.map((p) => p.pos);
      each([...raw, ...legs], (x, y, z) => { if (Math.abs(y - HP[1] - (sex === 'male' ? 0.055 : 0.075)) < 0.03 && Math.abs(x) < 0.26) { w = Math.max(w, Math.abs(x)); f = Math.max(f, z - HP[2]); b = Math.min(b, z - HP[2]); } });
      e.push(r3(w), r3(f), r3(b));
      // Gürtel als Kegelring: Breite, vorn, hinten an Unter- und Oberkante (Gerade, die über allen gemessenen Höhen liegt – Leder folgt keiner Falte)
      const c0 = sex === 'male' ? 0.08 : 0.105, hs = [-0.05, -0.025, 0, 0.025, 0.05], ms = hs.map((h) => { let W = 0, F = -9, B = 9; each([...raw, ...legs], (x, y, z) => { if (Math.abs(y - HP[1] - c0 - h) < 0.0125 && Math.abs(x) < 0.26) { W = Math.max(W, Math.abs(x)); F = Math.max(F, z - HP[2]); B = Math.min(B, z - HP[2]); } }); return [W, F, -B]; });
      for (const k of [0, 1, 2]) { const v = ms.map((m) => m[k]), avg = v.reduce((s, q) => s + q, 0) / 5, sl = hs.reduce((s, h, i) => s + h * (v[i] - avg), 0) / hs.reduce((s, h) => s + h * h, 0), up = Math.max(...v.map((q, i) => q - avg - sl * hs[i])) * 0.8; const g = k === 2 ? -1 : 1; e.push(r3(g * (avg + up - sl * 0.05)), r3(g * (avg + up + sl * 0.05))); }
      e.push(...strap(solid, UC, sex === 'male' ? 1 : 0.88));
    }
    out[`${sex}:${t}:${c}`] = e;
    console.log(`${sex}:${t}:${c}`.padEnd(38), 'Schulter hoch/außen/zMitte/zHalb', e.slice(0, 4).join(' '), '| Rücken', e.slice(4, 8).join(' '), e.length > 8 ? `| Taille ${e.slice(8, 11).join(' ')} | Gurt ${e.slice(11).join(' ')}` : '');
  }
}
if (process.argv.includes('--write')) {
  const rows = Object.entries(out).map(([k, v]) => `  '${k}': [${v.join(', ')}],`).join('\n');
  writeFileSync('src/gear600/bodyFit.ts', `// Erzeugt von tools/gear600/fit_body.mjs – nicht von Hand ändern.\n// Oberfläche der Kleidung je „Geschlecht:Oberteil:Umhang“ in m (Arme hängend): Schulter [hoch, außen, Tiefe Mitte, Tiefe halb] über dem Oberarmgelenk,\n// Rücken [+8, 0, −10, −20 cm] hinter dem oberen Brustkorb, Taille [halbe Breite, vorn, hinten] um das Hüftgelenk und zehn Abstände des Tragegurts (nur ohne Umhang).\nexport const BODY_FIT: Record<string, readonly number[]> = {\n${rows}\n};\n`);
  console.log('geschrieben: src/gear600/bodyFit.ts');
}
