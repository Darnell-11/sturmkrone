// Sitzprüfung der Kopfteile: je Teil × Geschlecht × Frisur wird gerechnet, ob Haar durch Krone, Tuch oder Reif sticht, und das kleinste
// Maß gesucht, bei dem nichts mehr durchsticht. Ergebnis: src/gear600/headFit.ts (erzeugt; Laufzeit liest nur die Tabelle).
// Aufruf: node tools/gear600/fit_check.mjs [--write]
import { readdirSync, writeFileSync } from 'node:fs';
import { HERO, io, loadFigure } from './figure.mjs';
import { fromPrimitive } from './geo.mjs';

const MID = 'qa_tmp/600_aaa_masterwork/e/zwischen/';
/** Band-Ebene je Teil (Höhe über dem Kopfgelenk in der Mitte, Neigung in Grad: hinten tiefer), was darüber liegt, muss im Teil stecken */
export const HEAD = {
  gear_hat_sturmkrone_captain: { y: 0.172, tilt: 6, flat: true }, gear_hat_admiral_bicorne: { y: 0.178, tilt: 6, flat: true },
  gear_bandana_storm_brass: { y: 0.163, tilt: 14, flat: true }, gear_mask_ghost_corsair: { y: 0.165, tilt: 12, flat: true, dz: [0, -0.003] },
  gear_crown_cursed_iron: { y: 0.168, tilt: 9, flat: false, ring: true },
};
export const SEX_K = { male: 1, female: 0.905 };
const T = Math.tan;

async function piece(id) { const d = await (await io()).read(`${MID}${id}.glb`); return fromPrimitive(d.getRoot().listMeshes()[0].listPrimitives()[0]); }
/** äußerster Schnitt eines Strahls (Ursprung o, Richtung d) mit dem Teil; Beschleunigung über Richtungs-Fächer um die Hochachse */
function caster(g, o) {
  const N = 72, bins = Array.from({ length: N }, () => []);
  for (let t = 0; t < g.idx.length; t += 3) {
    const v = [0, 1, 2].map((k) => { const i = g.idx[t + k] * 3; return [g.pos[i] - o[0], g.pos[i + 1] - o[1], g.pos[i + 2] - o[2]]; });
    const a = v.map((p) => Math.atan2(p[0], p[2]));
    let lo = Math.min(...a), hi = Math.max(...a);
    const near = v.some((p) => Math.hypot(p[0], p[2]) < 0.02) || hi - lo > Math.PI;
    if (near) { lo = -Math.PI; hi = Math.PI; }
    for (let b = Math.floor(((lo + Math.PI) / (2 * Math.PI)) * N); b <= Math.floor(((hi + Math.PI) / (2 * Math.PI)) * N); b++) bins[Math.min(N - 1, Math.max(0, b))].push(v);
  }
  return (d) => {
    const b = bins[Math.min(N - 1, Math.max(0, Math.floor(((Math.atan2(d[0], d[2]) + Math.PI) / (2 * Math.PI)) * N)))];
    let far = 0;
    for (const [A, B, C] of b) {
      const e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const h = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]];
      const det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2]; if (Math.abs(det) < 1e-12) continue;
      const q = 1 / det, s = [-A[0], -A[1], -A[2]], u = q * (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]); if (u < -1e-6 || u > 1 + 1e-6) continue;
      const c = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]], w = q * (d[0] * c[0] + d[1] * c[1] + d[2] * c[2]); if (w < -1e-6 || u + w > 1 + 1e-6) continue;
      const t = q * (f[0] * c[0] + f[1] * c[1] + f[2] * c[2]); if (t > far) far = t;
    }
    return far;
  };
}
/** Durchstich: Punkte über dem Band, deren Strahl von der Mitte das Teil weiter innen trifft; Rückgabe Anteil und größte Tiefe (mm) */
function poke(cast, o, pts, H, k, sx, sy, sz, dz) {
  let n = 0, bad = 0, deep = 0;
  for (let i = 0; i < pts.length; i += 3) {
    // Haarpunkt in den Raum des Teils (Maß und Versatz zurückrechnen)
    const p = [pts[i] / (k * sx), o[1] + (pts[i + 1] / k - o[1]) / sy, o[2] + ((pts[i + 2] - dz) / k - o[2]) / sz];
    const plane = H.y + (p[2] - o[2]) * T((H.tilt * Math.PI) / 180);
    if (H.ring ? Math.abs(p[1] - plane) > 0.016 : p[1] < plane + 0.012) continue;
    n++;
    const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]], l = Math.hypot(...d); if (l < 0.02) continue;
    const far = cast(d.map((v) => v / l));
    if (H.ring && far < l * 0.6) { n--; continue; } // zwischen den Zacken: kein Reif in dieser Richtung
    const over = (l - far) * 1000 - (H.ring ? 7 : 0);
    if (over > 1) { bad++; deep = Math.max(deep, over); }
  }
  return { n, bad: n ? bad / n : 0, deep };
}
const hairsOf = (sex, flat) => readdirSync(`${HERO}wear`).filter((f) => f.startsWith('hair_') && f.endsWith(`_${sex}.glb`) && f.includes('_hat_') === flat).map((f) => f.slice(5, -`${flat ? '_hat' : ''}_${sex}.glb`.length));

const out = {};
for (const [id, H] of Object.entries(HEAD)) {
  const g = await piece(id);
  const o = [0, H.y + 0.012, 0.066], cast = caster(g, o);
  out[id] = {};
  for (const sex of ['male', 'female']) {
    const k = SEX_K[sex];
    const body = await loadFigure(`${HERO}body_${sex}.glb`), J = body.joints.J_Bip_C_Head;
    const list = [['glatze', body.parts.filter((p) => /SKIN/.test(p.name))]];
    for (const h of hairsOf(sex, H.flat)) list.push([h, (await loadFigure(`${HERO}wear/hair_${h}${H.flat ? '_hat' : ''}_${sex}.glb`)).parts]);
    for (const [h, parts] of list) {
      const pts = [];
      for (const p of parts) for (let i = 0; i < p.pos.length; i += 6) { const y = p.pos[i + 1] - J[1]; // Pferdeschwanz: der Zopf tritt hinten aus dem Tuch aus, er zählt nicht als Durchstich
        if (h === 'f_corsair_ponytail' && p.pos[i + 2] - J[2] < -0.045) continue;
        if (y > 0.05) pts.push(p.pos[i] - J[0], y, p.pos[i + 2] - J[2]); }
      const at0 = poke(cast, o, pts, H, k, 1, 1, 1, 0);
      let best = null;
      for (let s = 0; s <= 30 && !best; s++) for (const [ax, ay, az] of [[1, 0.6, 1], [1, 0.6, 0.6], [0.6, 0.6, 1], [0.7, 1, 0.7]]) for (const dz of H.dz ?? [0, 0.006, -0.006, 0.012, -0.012, -0.018]) {
        const f = [1 + s * 0.01 * ax, 1 + s * 0.01 * ay, 1 + s * 0.01 * az], r = poke(cast, o, pts, H, k, ...f, dz);
        if (r.bad <= (H.ring ? 0.03 : 0.004) && r.deep < (H.ring ? 7 : 4) && (!best || r.bad < best.r.bad)) best = { f, dz, r };
      }
      if (h === 'glatze' && !best) best = { f: [1, 1, 1], dz: 0, r: at0 };
      const b = best ?? { f: [1.3, 1.2, 1.3], dz: 0, r: poke(cast, o, pts, H, k, 1.3, 1.2, 1.3, 0) };
      out[id][`${sex}:${h}`] = [...b.f.map((v) => +v.toFixed(3)), +b.dz.toFixed(3)];
      console.log(id.slice(5).padEnd(24), sex.padEnd(7), h.padEnd(20), `vorher ${(at0.bad * 100).toFixed(1)} % / ${at0.deep.toFixed(0)} mm`.padEnd(26), '→', b.f.map((v) => v.toFixed(2)).join(' '), 'dz', b.dz, `Rest ${(b.r.bad * 100).toFixed(2)} % / ${b.r.deep.toFixed(1)} mm`, best ? '' : '!!');
    }
  }
}
if (process.argv.includes('--write')) {
  writeFileSync('src/gear600/headFit.ts', `// Erzeugt von tools/gear600/fit_check.mjs – nicht von Hand ändern.\n// Feinsitz der Kopfteile je Geschlecht und Frisur: [Breite, Höhe, Tiefe, Versatz nach vorn in m]; gerechnet, bis kein Haar mehr durchsticht.\nexport const HEAD_FIT: Record<string, Record<string, readonly [number, number, number, number]>> = ${JSON.stringify(out).replace(/\},"gear/g, '},\n  "gear').replace(/^\{/, '{\n  ').replace(/\}\}$/, '},\n}')};\n`);
  console.log('geschrieben: src/gear600/headFit.ts');
}
