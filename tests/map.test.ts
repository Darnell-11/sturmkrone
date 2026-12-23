import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { coastK } from '../src/world/islandGround';
import { planFromScreen, planToScreen } from '../src/ui/map/planView';
import { REGIONS } from '../src/data/regions';
import { chartArcs, chartSheetOf } from '../src/ui/map/chartArt';
import { chartDataOf, chartIsleOf } from '../src/ui/map/chartData';
import { slideIn } from '../src/ui/mapView';

describe('Karte', () => {
  it('Bildschirm und Welt sind ineinander umrechenbar (x gespiegelt)', () => {
    const v = { cx: 120, cz: -340, s: 0.37, w: 800, h: 600 };
    const s = planToScreen(v, 500, 80, { x: 0, y: 0 });
    const w = planFromScreen(v, s.x, s.y, { x: 0, z: 0 });
    expect(w.x).toBeCloseTo(500);
    expect(w.z).toBeCloseTo(80);
  });

  it('Der Mittelpunkt liegt in der Bildschirmmitte, +x liegt links, +z oben', () => {
    const v = { cx: 0, cz: 0, s: 1, w: 800, h: 600 };
    expect(planToScreen(v, 0, 0, { x: 0, y: 0 })).toEqual({ x: 400, y: 300 });
    expect(planToScreen(v, 10, 0, { x: 0, y: 0 }).x).toBeLessThan(400);
    expect(planToScreen(v, 0, 10, { x: 0, y: 0 }).y).toBeLessThan(300);
  });

  it('6.0: die Seekarte ist dunkel (nachgedunkeltes Pergament) und kennt die Heimatinsel', () => {
    const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255); };
    const art = readFileSync('src/ui/map/chartArt.ts', 'utf8'), sheet = /g\.fillStyle = '(#[0-9a-f]{6})'; g\.fillRect\(0, 0, W, H\)/.exec(art);
    expect(sheet, 'Grundton des Blatts').not.toBeNull();
    expect(lum(sheet![1])).toBeLessThan(60);
    expect(REGIONS.some((r) => r.islands.some((i) => i.id === 'ankerglueck'))).toBe(true);
  });

  it('Küstenfaktor: Wellenküste und Tabellenküste', () => {
    expect(coastK([], 1)).toBe(1);
    const lut = Object.assign([], { lut: new Float32Array([1, 2, 3, 4]) });
    const k = coastK(lut as never, 0);
    expect(k).toBeGreaterThanOrEqual(1);
    expect(k).toBeLessThanOrEqual(4);
  });

  it('6.0: Machtnamen der Seekarte stehen auf jeder Blattgröße frei von Inseln und Ringnamen und bleiben beim Zoomen an ihrem Platz', () => {
    const g = { font: '', measureText: (t: string) => ({ width: t.length * parseFloat(/([\d.]+)px/.exec(g.font)![1]) * 0.55 }) } as unknown as CanvasRenderingContext2D;
    const isles = REGIONS.flatMap((r) => r.islands).map((d) => chartIsleOf(d, true, { x: d.x, z: d.z, base: d.r, r: d.r, coast: [] }, null as never, {} as never));
    const d = chartDataOf(isles, { own: { x: 0, z: 0 }, sectors: true, seaNames: false });
    for (const [w, h] of [[1580, 1000], [1130, 830], [2360, 1360], [844, 341], [390, 730]]) {
      const sh = chartSheetOf(w, h, 1), at = (z: number) => chartArcs(g, d, { cx: 0, cz: 0, s: sh.base * z, w, h }, sh), all = at(1), maechte = all.filter((a) => a.kind === 'macht');
      expect(maechte.length).toBe(5);
      const off = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
      for (const a of maechte) {
        // nördlich ist oben, Osten rechts: Bildwinkel aus der Weltlage (x gespiegelt)
        const drauf = isles.filter((i) => !i.skerry && Math.abs(Math.hypot(i.x, i.z) * sh.base - a.r) < a.size * 0.4 + i.r * sh.base * 0.8 && off(Math.atan2(-i.z, -i.x), a.mid) < a.half);
        // alle Inseln der Welt zugleich (auch geheime): höchstens zwei kleine dürfen berührt werden, nie eine Großinsel oder Zitadelle (am Handy öffnet die Karte ohnehin im 3,4-fachen Ausschnitt)
        if (w > 1000) expect(drauf.filter((i) => i.mega || i.kaiser || i.mark === 'zitadelle').length, `${a.text} bei ${w}×${h}`).toBe(0);
        if (w > 1000) expect(drauf.length, `${a.text} bei ${w}×${h}`).toBeLessThanOrEqual(2);
        for (const q of all) if (q.kind === 'ring') expect(Math.abs(q.r - a.r) > (q.size + a.size) * 0.5 || off(q.mid, a.mid) > q.half + a.half, `${a.text} auf ${q.text} bei ${w}×${h}`).toBe(true);
      }
      const nah = at(2.5).filter((a) => a.kind === 'macht');
      nah.forEach((a, i) => { expect(a.mid).toBeCloseTo(maechte[i].mid, 6); expect(a.r / 2.5).toBeCloseTo(maechte[i].r, 3); });
    }
  });

  it('6.0: Beschriftungen stehen ganz auf dem Blatt oder gar nicht', () => {
    expect(slideIn(400, 100, 800)).toBe(400);
    expect(slideIn(40, 100, 800)).toBe(56); // rutscht ein Stück nach innen
    expect(slideIn(-20, 100, 800)).toBeNaN();
    expect(slideIn(770, 100, 800)).toBe(744);
    expect(slideIn(50, 200, 180)).toBeNaN();
  });
});
