// 4.9.8c-7: Prüfung des Takelage-Plans (rein, ohne three.js): kein Stag darf durch ein Segeltuch, eine Rah oder einen Mars laufen.
// Gerechnet wird in der Mittelebene (x = 0, dort bauscht das Tuch am weitesten nach vorn) für alle Bausch-Stufen; die Form des Tuchs kommt
// aus denselben Funktionen wie im Spiel (`sailBulge`, `sailRoach`, `yardPlan`, `royalSail`).

import { royalSail, type MastSpec, type StaySpec } from './mastPlan';
import { sailBulge, sailRoach, yardPlan } from './rigClearance';

export interface StayClothReport { min: number; worst: string; crossings: string[] }

const toFall = (m: MastSpec, y: number, z: number): [number, number] => {
  const c = Math.cos(-m.rake), s = Math.sin(-m.rake), dy = y - m.D, dz = z - m.z;
  return [m.D + dy * c + dz * s, m.z - dy * s + dz * c];
};

/** Stage gegen Tuch, Rahen und Marsen aller Masten (Schiffsraum-Stage, Fall-Raum-Masten); `royals`: Royal-Segel mitprüfen */
export function stayCloth(W: number, L: number, D: number, masts: readonly MastSpec[], stays: readonly StaySpec[], billows: readonly number[] = [1.3, 1, 0.78], royals = true): StayClothReport {
  const rep: StayClothReport = { min: Infinity, worst: '', crossings: [] };
  for (const st of stays) for (const m of masts) {
    const sails = yardPlan(L, W, D, m.h, 1).map((yp) => ({ k: yp.k, top: yp.sailY + yp.sh / 2, sh: yp.sh, sw: yp.sw, z0: m.yards[yp.k].z + m.yards[yp.k].r * 0.7 }));
    if (royals) { const r = royalSail(m, W); sails.push({ k: 3, top: r.sailY + r.sh / 2, sh: r.sh, sw: r.sw, z0: m.yards[3].z + m.yards[3].r * 0.7 }); }
    for (const b of billows) for (const sl of sails) {
      const hh = sl.sh * (1 - sailRoach(0, sl.sw, sl.k));
      let sign = 0;
      for (let t = 0; t <= 1.0001; t += 0.002) {
        const [ly, lz] = toFall(m, st.a[0] + (st.b[0] - st.a[0]) * t, st.a[1] + (st.b[1] - st.a[1]) * t);
        if (ly > sl.top || ly < sl.top - hh) continue;
        const v = (sl.top - ly) / hh, d = lz - (sl.z0 + sailBulge(0, v, sl.sw, sl.sh, b));
        const sg = Math.sign(d);
        if (sign && sg && sg !== sign) { rep.crossings.push(`${st.id} durch Segel ${m.i}/${sl.k} (v ${v.toFixed(2)}, Bausch ${b})`); break; }
        if (sg) sign = sg;
        if (Math.abs(d) < rep.min) { rep.min = Math.abs(d); rep.worst = `${st.id} an Segel ${m.i}/${sl.k} (v ${v.toFixed(2)}, Bausch ${b})`; }
      }
    }
    // Rahen (Achse in der Mittelebene) und Marsen (Plattform mit gerundeter Vorderkante) des Masts
    for (let t = 0; t <= 1.0001; t += 0.002) {
      const [ly, lz] = toFall(m, st.a[0] + (st.b[0] - st.a[0]) * t, st.a[1] + (st.b[1] - st.a[1]) * t);
      for (const y of m.yards) {
        if (y.royal && !royals) continue;
        const d = Math.hypot(ly - y.y, lz - y.z) - y.r;
        if (d < 0.04) rep.crossings.push(`${st.id} durch Rah ${m.i}/${y.k}`);
        else if (d < rep.min) { rep.min = d; rep.worst = `${st.id} an Rah ${m.i}/${y.k}`; }
      }
      if (ly > m.topY - 0.05 && ly < m.topY + 0.22 && lz > m.topZ - m.topHz && lz < m.topZ + m.topHz) rep.crossings.push(`${st.id} durch Mars ${m.i}`);
    }
  }
  rep.crossings = [...new Set(rep.crossings)];
  return rep;
}
