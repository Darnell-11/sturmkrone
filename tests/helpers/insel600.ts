// Prüfplan der Inseln 6.0: jede Insel wird mit dem Bau-Code des Spiels errichtet und vermessen (auf mehrere Testdateien verteilt, damit sie nebeneinander laufen).
import { describe, expect, it } from 'vitest';
import { allIslands, buildIsland } from './build600';
import { gaps, overlaps, walkable } from './audit600';

const HOUSE = /haus|kontor|hütte|kapelle|palast/;

export function auditIslands(part: number, parts: number): void {
  const list = allIslands().sort((a, b) => b.r - a.r).filter((_, i) => i % parts === part);
  describe(`Inseln 6.0 – Vermessung ${part + 1}/${parts}`, () => {
    it.each(list.map((d) => [d.id, d] as const))('%s: nichts schwebt, nichts steckt ineinander, alles erreichbar', (_, d) => {
      const b = buildIsland(d), I = b.done.comp.I, fail: string[] = [];
      // Bodenkontakt: kein Fußpunkt eines Bausteins schwebt mehr als 2 cm
      for (const g of gaps(b)) if (g.gap > 0.02) fail.push(`schwebt ${g.k} ${g.x.toFixed(1)},${g.z.toFixed(1)} ${g.gap.toFixed(3)} m`);
      for (const o of overlaps(b)) if (o.d > 0.3) fail.push(`überschneidet ${o.a} × ${o.b} ${o.x.toFixed(0)},${o.z.toFixed(0)} ${o.d.toFixed(2)} m`);
      // Wege: vom Landeplatz zu jeder Landmarke, zum Hauptplatz und vor jede Haustür
      const W = walkable(b);
      for (const m of I.plan.marks) if (!W.reach(m.x, m.z, m.r + 1)) fail.push(`unerreichbar ${m.kind} ${m.x.toFixed(0)},${m.z.toFixed(0)}`);
      if (I.plan.focus && !W.reach(I.plan.focus.x, I.plan.focus.z, Math.max(3, I.plan.focus.r * 0.6))) fail.push('Hauptplatz unerreichbar');
      for (const q of b.done.comp.P.placed) if (q.set.pad && HOUSE.test(q.set.refs[0]?.k ?? '')) {
        const l = q.set.pad[1] / 2 + 1;
        if (!W.reach(q.x + Math.sin(q.yaw) * l, q.z + Math.cos(q.yaw) * l, 2.5)) fail.push(`Tür versperrt ${q.set.refs[0].k} ${q.x.toFixed(0)},${q.z.toFixed(0)}`);
      }
      // Brücken: Pfeiler, Joche und Brüstungen liegen hinter der Linie, an der `pushShip` jedes Schiff aufhält (kein Rumpf fährt durch einen Pfeiler)
      for (const k of b.walk.decks ?? []) for (const ex of [-1, 0, 1]) for (const ez of [-1, -0.5, 0, 0.5, 1]) {
        const lx = ex * (k.hw + 1.3), lz = ez * k.hl, x = k.x + Math.cos(k.yaw) * lx + Math.sin(k.yaw) * lz, z = k.z - Math.sin(k.yaw) * lx + Math.cos(k.yaw) * lz, c = b.ground.shipClearance(x, z, 0);
        if (c > 0) fail.push(`Schiff erreicht Brücke ${(x - d.x).toFixed(0)},${(z - d.z).toFixed(0)} ${c.toFixed(1)} m`);
      }
      expect(W.cells / Math.max(1, W.land)).toBeGreaterThan(0.8);
      expect(fail).toEqual([]);
      // Gesicht: jede Insel trägt mindestens eine Landmarke und genug Ausstattung
      expect(I.plan.marks.length).toBeGreaterThan(0);
      expect(b.done.props.length).toBeGreaterThan(d.skerry ? 12 : 90);
    }, 180000);
  });
}
