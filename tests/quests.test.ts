import { describe, expect, it } from 'vitest';
import { COMMANDER_BY_ID } from '../src/data/campaigns';
import { defaultProgress } from '../src/core/save/types';
import { LEGENDS } from '../src/data/legends';
import { QUESTS, TOWN_NPCS, VILLAGE_NPC_BY_ID } from '../src/data/quests';
import { REGIONS, regionAt } from '../src/data/regions';
import { HARBOR_MASTER_ID, OFFICER_ID, sceneOf } from '../src/data/storyScenes';
import { QuestSystem } from '../src/story/questSystem';

const islands = new Set(REGIONS.flatMap((r) => r.islands.map((i) => i.id)));

describe('Aufträge', () => {
  it('verweisen nur auf vorhandene Inseln und Bewohner', () => {
    // 4.9.8c-7: Crew-Aufträge sind ausgetragen (`RETIRED_CREW_QUESTS`), Gesprächspartner sind nur noch Bewohner
    // 6.0: dazu der Hafenmeister am Hauptsteg und der eigene Offizier an Deck (beide nur mit eigener Szene)
    const npcs = new Set([...TOWN_NPCS.map((n) => n.id), ...Object.keys(VILLAGE_NPC_BY_ID), HARBOR_MASTER_ID, OFFICER_ID]);
    // 4.7E: Auftraggeber der Hauptkampagnen sind die Kommandanten der Teams (Gespräch-Schritte zeigen weiter nur auf echte Bewohner)
    const givers = new Set([...npcs, ...Object.keys(COMMANDER_BY_ID)]);
    for (const q of QUESTS) {
      expect(givers.has(q.giver), `${q.id}: Auftraggeber ${q.giver}`).toBe(true);
      for (const s of q.steps) {
        if ('island' in s) expect(islands.has(s.island), `${q.id}: ${s.island}`).toBe(true);
        if (s.type === 'talk') {
          expect(npcs.has(s.npc), `${q.id}: ${s.npc}`).toBe(true);
          if (s.npc === HARBOR_MASTER_ID || s.npc === OFFICER_ID) expect(sceneOf(q.id, q.steps.indexOf(s)), `${q.id}: Szene mit ${s.npc}`).toBeTruthy();
        }
      }
      if (q.after) expect(QUESTS.some((o) => o.id === q.after), `${q.id}: nach ${q.after}`).toBe(true);
    }
  });

  it('laufen Schritt für Schritt bis zur Belohnung', () => {
    const p = defaultProgress();
    const done: string[] = [];
    const qs = new QuestSystem(p, 'pirat', { completed: (q) => done.push(q.id), advanced: () => {} });
    // 6.0: Kapitel der drei Akte beginnen von selbst (`auto`) und stehen nie als Angebot bei einer Person – so gibt es keine zweite Erzählung daneben
    for (const id of ['ilse', 'gerstenkorn', 'wirt', 'grete']) expect(qs.available(id).some((q) => q.act)).toBe(false);
    p.done.push('rat', 'a1_karte');
    expect(qs.available('ilse').some((q) => q.act)).toBe(false);
    qs.accept('k1');
    qs.event({ type: 'enter', island: 'leuchtfeuer' });
    qs.event({ type: 'clear', island: 'kraehenfels' });
    qs.event({ type: 'sink' });
    expect(qs.tracked()?.count).toBe(1);
    qs.event({ type: 'sink' });
    expect(qs.tracked()?.step.type).toBe('talk');
    qs.event({ type: 'talk', npc: 'ilse' });
    expect(done).toEqual(['k1']);
    // darauf folgt genau ein Kapitel, Nebenaufträge öffnen sich daneben
    expect(QUESTS.filter((q) => q.act && q.after === 'k1').map((q) => q.id)).toEqual(['a1_prise']);
    expect(qs.available('konrad').map((q) => q.id)).toContain('lektion');
  });

  it('Hauptgeschichte führt lückenlos bis zur Sturmkrone', () => {
    const main = QUESTS.filter((q) => q.main);
    expect(main.some((q) => q.steps.some((s) => s.type === 'slay'))).toBe(true);
    for (const q of main.filter((m) => m.auto)) expect(main.some((m) => m.id === q.after)).toBe(true);
  });
});

describe('Welt', () => {
  it('jede Legende hat eine vorhandene Heimatinsel', () => {
    for (const l of LEGENDS) expect(islands.has(l.home), `${l.id}: ${l.home}`).toBe(true);
  });

  it('Inseln liegen in ihrer Region und überlappen nicht', () => {
    for (const r of REGIONS) for (const i of r.islands) expect(regionAt(i.x, i.z).id, i.id).toBe(r.id);
    const all = REGIONS.flatMap((r) => r.islands);
    for (const a of all) for (const b of all) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.id}/${b.id}`).toBeGreaterThan(a.r + b.r + 40);
  });
});
