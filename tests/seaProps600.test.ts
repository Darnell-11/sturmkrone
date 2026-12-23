// Update 6.0: Rettungsfloß (Modelldateien, Wind im Tuch) und Abtauchen des Geisterschiffs
import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { divePose, SPECTRE } from '../src/entities/ship/spectre';
import { RAFT, raftWind } from '../src/world/raft600';

describe('Floß und Geisterschiff', () => {
  it('Floß-Modell mit drei kleinen Texturen, zusammen unter 0,9 MB', () => {
    let sum = 0;
    for (const f of ['floss.glb', 'floss_c.webp', 'floss_n.webp', 'floss_orm.webp']) { const p = `public/assets/world/events600/${f}`; expect(existsSync(p), p).toBe(true); sum += statSync(p).size; }
    expect(sum).toBeLessThan(900_000);
    expect(RAFT.deck).toBeGreaterThan(0.1);
  });
  it('das Tuch hängt oben fest und weht unten; der Wimpel weht am freien Ende', () => {
    expect(raftWind(-0.4, 2.36)).toBe(0);
    expect(raftWind(-0.4, 1.0)).toBeGreaterThan(raftWind(-0.4, 1.9));
    expect(raftWind(1.2, 2.6)).toBeGreaterThan(raftWind(0.7, 2.6));
  });
  it('Abtauchen: Bug zuerst, dann stetig hinab, am Ende ganz unter Wasser', () => {
    const o = { y: 0, p: 0 }, L = 40;
    divePose(0, L, o); expect(o.y).toBeCloseTo(0); expect(o.p).toBeCloseTo(0);
    divePose(0.1, L, o); expect(o.y).toBeCloseTo(0); expect(o.p).toBeGreaterThan(0);
    let last = 1;
    for (let k = 0; k <= 1.0001; k += 0.05) { divePose(Math.min(1, k), L, o); expect(o.y).toBeLessThanOrEqual(last + 1e-9); last = o.y; }
    expect(o.y).toBeCloseTo(-SPECTRE.depth * L, 3); expect(o.p).toBeCloseTo(SPECTRE.pitch, 3);
  });
});
