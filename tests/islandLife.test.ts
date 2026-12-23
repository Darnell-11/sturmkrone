// Patch 4.9.8b – Inselleben: Emote-Verbot, Mechanik-Integrität, Tagesablauf und Determinismus, Orkan-Räumung, Blick-Grenzen, Ausweichen,
// Klang-Kopplung, Tierwelt, Navigations-Integrität gegen die offline gebaute Stadt und das zweite Blueprint (Außenposten) ohne Sonderfälle.
import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ANKER_LIFE } from '../src/data/ankerLifeBlueprint';
import { outpostPresetBlueprint } from '../src/data/outpostLifeBlueprint';
import { LIFE_BLUEPRINTS } from '../src/data/lifeBlueprints';
import { TOWN_NPCS, QUESTS } from '../src/data/quests';
import { ANKERGLUECK_AUDIO } from '../src/data/islandAudio';
import type { IslandLifeBlueprint, WeatherMode } from '../src/life/islandLifeBlueprint';
import { NPC_CLIPS, FORBIDDEN_EMOTES, FORBIDDEN_GAITS, npcClipAllowed, GAZE, gazeTorsoShare, GazeTracker, clampGaze, avoidStep, SPACE, lifeAudioLevels, faunaState, type FaunaState, type LifeAudioLevels } from '../src/life/lifeRules';
import { dayPhase, weatherMode, rosterOf, planPopulation, heroPlan, type Assignment } from '../src/life/npcSchedule';
import { LifeNav } from '../src/life/lifeNav';
import { LIFE_TAU } from '../src/audio/islandSoundscape';
import { buildAnkerOffline } from './helpers/ankerBuild';
import { ankerGround, heightAt, pushAt } from './helpers/ankerGround';

const SRC = join(__dirname, '..', 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');
const BPS: [string, IslandLifeBlueprint][] = [['Ankerglück', ANKER_LIFE], ['Außenposten', outpostPresetBlueprint]];
const WEATHERS: WeatherMode[] = ['klar', 'regen', 'sturm', 'orkan'];

function plan(bp: IslandLifeBlueprint, hour: number, w: WeatherMode): Assignment[] {
  return planPopulation(bp, rosterOf(bp), hour, w, []);
}
function zoneOf(bp: IslandLifeBlueprint, id: string | null) { return bp.fillPopulation.zones.find((z) => z.id === id); }

describe('Altbestand und Emote-Verbot', () => {
  it('0 alte Stadtbewohner: die alte Npc-Klasse ist gelöscht und nirgends mehr erzeugt', () => {
    expect(existsSync(join(SRC, 'entities', 'npc.ts'))).toBe(false);
    for (const f of ['world/seaWorld.ts', 'world/targetLockLive.ts', 'world/town.ts']) {
      if (!existsSync(join(SRC, f))) continue;
      const s = read(f);
      expect(s).not.toMatch(/new Npc\(/);
      expect(s).not.toMatch(/from '\.\.\/entities\/npc'/);
    }
  });

  it('erlaubte Bewohner-Clips enthalten keinen einzigen gesperrten Emote', () => {
    for (const e of FORBIDDEN_EMOTES) expect(npcClipAllowed(e)).toBe(false);
    for (const c of NPC_CLIPS) expect((FORBIDDEN_EMOTES as readonly string[]).includes(c)).toBe(false);
  });

  it('die Bewohner-Engine spielt nur erlaubte Clips (Quelltext-Prüfung)', () => {
    for (const f of ['life/townFolk.ts', 'life/islandLife.ts']) {
      const clips = read(f).match(/'[A-Z][A-Za-z]+_[A-Za-z_]+'|'(?:Interact|PickUp|Hammering|Sawing)'|'mc:[0-9a-z_]+'/g) ?? [];
      for (const c of clips) expect(npcClipAllowed(c.slice(1, -1)), `${f}: ${c}`).toBe(true);
    }
  });

  it('4.9.8b-Polish: Bewohner gehen mit dem Gehen des Helden, keine KayKit-Gänge (schiefer Ausfallschritt) und Schrittabgleich ohne Gleiten', () => {
    for (const g of FORBIDDEN_GAITS) expect(npcClipAllowed(g), g).toBe(false);
    expect(npcClipAllowed('mc:02_walk')).toBe(true);
    for (const f of ['life/townFolk.ts', 'life/islandLife.ts', 'world/seaWorld.ts']) {
      const s = read(f);
      for (const g of FORBIDDEN_GAITS) expect(s.includes(`'${g}'`), `${f}: ${g}`).toBe(false);
    }
    const tf = read('life/townFolk.ts');
    expect(tf).toContain("const WALK_CLIP = 'mc:02_walk'");
    expect(tf).toContain('locoExact = true');
    expect(tf).toMatch(/tempo: \[0\.88, 1\.08\]/);
  });

  it('0 Emote-Rollen im Spiel: Jubeln, Winken, Boden-Sitzen, Liegestütze, Spott sind aus Rollen, Editor und Prolog entfernt (die Crew gibt es seit 4.9.8c-7 nicht mehr)', () => {
    const anim = read('data/animations.ts');
    for (const r of ['cheer:', 'wave:', 'sitFloor:', 'pushups:', 'taunt:']) expect(anim).not.toContain(r);
    for (const f of ['data/prologue.ts', 'ui/editor.ts', 'entities/enemy.ts', 'world/seaWorld.ts', 'life/islandWildlife.ts']) {
      const s = read(f);
      for (const e of ['Waving', 'Cheering', 'Sit_Floor', 'Push_Ups', 'Skeletons_Taunt', "'cheer'", "'wave'", "'sitFloor'"]) expect(s.includes(e), `${f}: ${e}`).toBe(false);
    }
  });
});

describe('Haupt-Figuren und Mechanik-Integrität', () => {
  it('jeder Bewohner aus TOWN_NPCS ist genau eine Haupt-Figur des Blueprints (kein Auslöser geht verloren)', () => {
    const ids = ANKER_LIFE.heroNpcs.map((h) => h.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const n of TOWN_NPCS) expect(ids, n.id).toContain(n.id);
    expect(ids.length).toBe(TOWN_NPCS.length);
  });

  it('Läden, Aufträge, Anheuern und Schmiede hängen an Haupt-Figuren', () => {
    const heroes = new Map(ANKER_LIFE.heroNpcs.map((h) => [h.id, h]));
    for (const n of TOWN_NPCS) if (n.shop) expect(['shop', 'hire', 'forge']).toContain(heroes.get(n.id)!.interaction);
    const ankerIds = new Set(TOWN_NPCS.map((n) => n.id));
    let quests = 0;
    for (const q of QUESTS) {
      if (!q.giver || !ankerIds.has(q.giver)) continue;
      quests++;
      expect(heroes.has(q.giver), q.id).toBe(true);
    }
    expect(quests).toBeGreaterThan(5);
    // Schmiede: genau ein Schmied mit Hammer-Arbeit (Amboss-Klang im Takt)
    expect(ANKER_LIFE.heroNpcs.filter((h) => h.act === 'hammer').length).toBe(1);
  });

  it('Haupt-Figuren arbeiten tagsüber, ruhen nachts an der Station und gehen im Orkan an ihren trockenen Platz', () => {
    for (const [, bp] of BPS) for (const h of bp.heroNpcs) {
      const p = { at: h.work, working: false, sheltered: false };
      heroPlan(h.work, h.shelter, 10, 'klar', p); expect(p.working).toBe(true); expect(p.at).toBe(h.work);
      heroPlan(h.work, h.shelter, 23, 'klar', p); expect(p.working).toBe(false); expect(p.at).toBe(h.work);
      heroPlan(h.work, h.shelter, 12, 'orkan', p); expect(p.sheltered).toBe(true); expect(p.at).toBe(h.shelter);
    }
  });
});

describe('Fill-Bevölkerung, Tagesablauf, Determinismus', () => {
  it('4.9.8b-Polish: Ankerglück hat 40 Fill-Bewohner + 11 Haupt-Figuren = 51; mittags sind Markt und Kai belebt, jede Mauer hat eine Streife', () => {
    const roster = rosterOf(ANKER_LIFE);
    expect(roster.length).toBe(40);
    expect(ANKER_LIFE.heroNpcs.length + roster.length).toBe(51);
    const noon = plan(ANKER_LIFE, 13, 'klar');
    const at = (ids: string[]) => noon.filter((a) => (a.zone && ids.some((i) => a.zone!.startsWith(i))) || (a.act === 'carry' && ids.includes('kai'))).length;
    expect(at(['markt'])).toBeGreaterThanOrEqual(8);
    expect(at(['kai', 'steg'])).toBeGreaterThanOrEqual(8);
    const loops = new Set(noon.filter((a) => a.act === 'patrol').map((a) => ANKER_LIFE.fillPopulation.patrolLoops[a.loop].id));
    for (const id of ['nordmauer', 'ostmauer', 'bastion', 'kai', 'markt']) expect(loops.has(id), id).toBe(true);
    // Orkan: Markt und Kai leer (nur Posten der Wachen)
    const ork = plan(ANKER_LIFE, 13, 'orkan');
    expect(ork.filter((a) => a.zone && /^(markt|kai|steg)/.test(a.zone)).length).toBe(0);
  });
  it.each(BPS)('%s: mindestens fünf Rollen, deterministisch aus (Stunde, Wetter, Startwert)', (_n, bp) => {
    expect(new Set(bp.fillPopulation.roles.map((r) => r.role)).size).toBeGreaterThanOrEqual(5);
    for (const w of WEATHERS) for (const h of [0, 3, 8, 13, 19, 23]) {
      const a = JSON.stringify(plan(bp, h, w)), b = JSON.stringify(plan(bp, h, w));
      expect(a).toBe(b);
    }
    // anderer Startwert → andere Verteilung (der Startwert wirkt wirklich)
    const other = { ...bp, seed: bp.seed ^ 0x5a5a };
    const diff = [8, 13, 23].some((h) => JSON.stringify(plan(bp, h, 'klar')) !== JSON.stringify(plan(other, h, 'klar')));
    expect(diff).toBe(true);
  });

  it('Tagesabschnitte: Morgen 06–11, Mittag 11–18, Abend 18–01, Nacht 01–06', () => {
    expect([6, 10.9].map(dayPhase)).toEqual(['morgen', 'morgen']);
    expect([11, 17.9].map(dayPhase)).toEqual(['mittag', 'mittag']);
    expect([18, 23, 0.5].map(dayPhase)).toEqual(['abend', 'abend', 'abend']);
    expect([1, 5.9].map(dayPhase)).toEqual(['nacht', 'nacht']);
    expect(weatherMode('sturm', 0.9)).toBe('orkan');
  });

  it.each(BPS)('%s: Gesprächsrunden aus 2 – 3 Leuten, Plätze nie doppelt, Sitzplätze nur auf Möbeln', (_n, bp) => {
    for (const h of [8, 13, 23]) {
      const out = plan(bp, h, 'klar');
      const groups = new Map<number, number>();
      const spots = new Set<string>();
      for (const a of out) {
        if (a.act === 'talk') groups.set(a.group, (groups.get(a.group) ?? 0) + 1);
        if ((a.act === 'stand' || a.act === 'work') && a.zone && zoneOf(bp, a.zone)?.kind !== 'talk') {
          const k = `${a.zone}:${a.spot}`; expect(spots.has(k), k).toBe(false); spots.add(k);
        }
        if (a.act === 'sit') { expect(a.seat).toBeGreaterThanOrEqual(0); const s = bp.fillPopulation.seatAnchors[a.seat]; expect([a.x, a.z]).toEqual([s.x, s.z]); }
      }
      for (const n of groups.values()) { expect(n).toBeGreaterThanOrEqual(2); expect(n).toBeLessThanOrEqual(3); }
    }
  });

  it.each(BPS)('%s: Orkan 12:00 – Markt und Kai leer, Zivilisten im Trockenen, nur wenige Wachen auf Posten', (_n, bp) => {
    const P = bp.fillPopulation, roster = rosterOf(bp), out = plan(bp, 12, 'orkan');
    let posts = 0;
    for (const ag of roster) {
      const a = out[ag.index];
      if (a.act === 'inside') continue;
      if (ag.def.role === 'wache' && a.loop >= 0 && a.act === 'stand') { posts++; expect([a.x, a.z]).toEqual([P.patrolLoops[a.loop].post[0], P.patrolLoops[a.loop].post[1]]); continue; }
      const z = zoneOf(bp, a.zone);
      expect(z, `${ag.def.role} in ${a.zone}`).toBeTruthy();
      expect(!!(z!.covered || z!.indoor), `${ag.def.role} in ${a.zone}`).toBe(true);
      expect(P.shelters).toContain(a.zone);
    }
    expect(posts).toBe(P.orkanGuards);
    expect(posts).toBeLessThanOrEqual(3);
    // niemand mehr auf Markt oder Kai
    for (const a of out) expect(['markt_kunde', 'markt_runde', 'kai_arbeit', 'kai_seeleute', 'steg_arbeit', 'platz', 'platz_runde']).not.toContain(a.zone);
  });

  it.each(BPS)('%s: Seeleute tagsüber draußen, abends und nachts in der Schänke', (_n, bp) => {
    const roster = rosterOf(bp).filter((a) => a.def.role === 'seemann');
    for (const h of [21, 3]) {
      const out = plan(bp, h, 'klar');
      for (const ag of roster) {
        const a = out[ag.index];
        if (a.act === 'inside') continue;
        const z = zoneOf(bp, a.zone);
        expect(!!(z?.indoor || bp.fillPopulation.seatAnchors[a.seat]), `${h} h: ${a.zone}`).toBe(true);
      }
    }
  });

  it('Ankerglück: Streifen über Kai, Markt, Torbögen, Nord- und Ostmauer, Bastion', () => {
    const ids = ANKER_LIFE.fillPopulation.patrolLoops.map((l) => l.id);
    for (const id of ['kai', 'markt', 'boegen', 'nordmauer', 'ostmauer', 'bastion']) expect(ids).toContain(id);
  });
});

describe('Blick, Ausweichen, Klang, Tierwelt', () => {
  it('Blick: Kopf mit 10 – 15 % Oberkörper, hart ±50°, nur in 4,5 m und ±70°', () => {
    const torso = gazeTorsoShare();
    expect(torso).toBeGreaterThanOrEqual(0.1); expect(torso).toBeLessThanOrEqual(0.15);
    const s = GAZE.share; expect(s.spine + s.chest + s.upperChest + s.neck + s.head).toBeCloseTo(1, 5);
    expect(GAZE.yawMax).toBeCloseTo((50 * Math.PI) / 180, 6); expect(GAZE.range).toBe(4.5); expect(GAZE.fov).toBeCloseTo((70 * Math.PI) / 180, 6);
    expect(clampGaze(3)).toBeCloseTo(GAZE.yawMax, 6); expect(clampGaze(-3)).toBeCloseTo(-GAZE.yawMax, 6);
    let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const g = new GazeTracker();
    // außerhalb der Reichweite und des Sichtfelds nie
    for (let i = 0; i < 300; i++) expect(g.update(1 / 30, 5, 0.1, false, rnd)).toBe(false);
    for (let i = 0; i < 300; i++) expect(g.update(1 / 30, 2, 1.4, false, rnd)).toBe(false);
    // in Sicht: halten 1,5 – 3 s, dann zurück; nie über 50°
    let held = 0, maxYaw = 0; const holds: number[] = [];
    for (let i = 0; i < 30 * 40; i++) {
      const on = g.update(1 / 30, 2, 1.1, false, rnd);
      maxYaw = Math.max(maxYaw, Math.abs(g.yaw));
      if (on) held += 1 / 30; else if (held > 0) { holds.push(held); held = 0; }
    }
    expect(holds.length).toBeGreaterThan(3);
    for (const h of holds) { expect(h).toBeGreaterThanOrEqual(1.45); expect(h).toBeLessThanOrEqual(3.05); }
    expect(maxYaw).toBeLessThanOrEqual(GAZE.yawMax + 1e-9);
    // wer arbeitet oder spricht, schaut nur kurz
    const w = new GazeTracker(); const glances: number[] = []; held = 0;
    for (let i = 0; i < 30 * 40; i++) { const on = w.update(1 / 30, 2, 0.2, true, rnd); if (on) held += 1 / 30; else if (held > 0) { glances.push(held); held = 0; } }
    for (const h of glances) expect(h).toBeLessThanOrEqual(0.95);
  });

  it('Ausweichen: Gegenverkehr wird vorausschauend umgangen, niemand wird geschoben', () => {
    const out = { side: 0, slow: 1 };
    avoidStep(0, 0, 0, 1.2, [0.1, 2.4, 0, -1.2, SPACE.npc], 1, out);
    expect(Math.abs(out.side)).toBeGreaterThan(0.1); expect(out.slow).toBeLessThan(1);
    avoidStep(0, 0, 0, 1.2, [0, -4, 0, 1.2, SPACE.npc], 1, out);
    expect(out.side).toBe(0); expect(out.slow).toBe(1);
    // die Spielfigur bekommt mehr Raum
    expect(SPACE.player).toBeGreaterThan(SPACE.npc);
    const folk = read('life/townFolk.ts');
    expect(folk).toMatch(/nie die anderen|schiebt nie/);
  });

  it('Klang: Tag Markt + Hammer + Möwen, Nacht still bis auf die Taverne, Orkan ohne Markt und Möwen; weich überblendet', () => {
    const L: LifeAudioLevels = { market: 0, hammer: 0, gulls: 0, tavern: 0 };
    lifeAudioLevels(10, 'klar', L); expect(L.market).toBeGreaterThanOrEqual(0.8); expect(L.hammer).toBe(1); expect(L.gulls).toBe(1);
    lifeAudioLevels(23, 'klar', L); expect(L.market + L.hammer + L.gulls).toBe(0); expect(L.tavern).toBe(1);
    lifeAudioLevels(3, 'klar', L); expect(L.market).toBe(0); expect(L.hammer).toBe(0); expect(L.gulls).toBe(0); expect(L.tavern).toBeGreaterThan(0.5);
    lifeAudioLevels(12, 'orkan', L); expect(L.market).toBe(0); expect(L.gulls).toBe(0); expect(L.tavern).toBe(1);
    expect(LIFE_TAU).toBeGreaterThanOrEqual(2);
    const em = new Map(ANKERGLUECK_AUDIO.emitters.map((e) => [e.id, e]));
    expect(em.get('amboss')!.sync).toBe(true); expect(em.get('amboss')!.life).toBe('hammer');
    expect(em.get('markt')!.life).toBe('market'); expect(em.get('gaeste')!.life).toBe('tavern');
    expect(em.get('kai_moewen')!.life).toBe('gulls');
  });

  it('Tierwelt: Klar tags aktiv, nachts ruhend; Sturm wenige und tief; Orkan 0 Möwen, keine Krabben, Fische tiefer', () => {
    const F: FaunaState = { gullsFly: 0, gullsShown: 0, gullHeight: 0, fishDepth: 0, dogsShelter: false, catsShelter: false, crabs: false };
    faunaState(10, 'klar', F); expect(F.gullsShown).toBe(1); expect(F.gullsFly).toBeGreaterThan(0.5); expect(F.crabs).toBe(true); expect(F.dogsShelter).toBe(false);
    faunaState(23, 'klar', F); expect(F.gullsFly).toBe(0);
    faunaState(10, 'sturm', F); expect(F.gullsShown).toBeLessThan(0.5); expect(F.gullHeight).toBeLessThan(0.5); expect(F.crabs).toBe(false); expect(F.catsShelter).toBe(true);
    faunaState(12, 'orkan', F); expect(F.gullsShown).toBe(0); expect(F.gullsFly).toBe(0); expect(F.crabs).toBe(false); expect(F.fishDepth).toBeGreaterThan(2);
    faunaState(12, 'regen', F); expect(F.catsShelter).toBe(true); expect(F.dogsShelter).toBe(true);
    // Tierwelt-Code: Instanz-Netze mit vorhandenen Materialien, keine neuen Shader, nichts Neues je Bild
    const s = read('life/islandWildlife.ts');
    expect(s).toMatch(/InstancedMesh/);
    expect(s).not.toMatch(/ShaderMaterial|onBeforeCompile/);
    const upd = s.slice(s.indexOf('  update('));
    expect(upd).not.toMatch(/new (Vector3|Matrix4|Quaternion|Euler|Color)\(/);
  });
});

describe('Blueprints ohne Sonderfälle', () => {
  it('Ankerglück kommt nur über die Blueprint-Tabelle ins Spiel; die Engine nennt keine Insel', () => {
    expect(LIFE_BLUEPRINTS.ankerglueck).toBe(ANKER_LIFE);
    for (const f of ['life/islandLife.ts', 'life/islandWildlife.ts', 'life/townFolk.ts', 'life/npcSchedule.ts', 'life/lifeRules.ts', 'life/lifeNav.ts']) {
      const code = read(f).split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n');
      expect(code, f).not.toMatch(/anker|ANKER/i);
    }
  });

  it('Außenposten: Haupt-Figuren, Fill, Tagesablauf, Orkan, Tierwelt, Blick und Klang laufen mit denselben Regeln', () => {
    const bp = outpostPresetBlueprint;
    const nav = new LifeNav(bp.nav);
    expect(nav.n).toBeGreaterThan(8);
    const path = new Float32Array(2 * 96);
    // jeder Platz ist über das Wegenetz erreichbar
    const all: [number, number][] = [];
    for (const z of bp.fillPopulation.zones) for (const s of z.spots) all.push([s[0], s[1]]);
    for (const h of bp.heroNpcs) { all.push([h.work[0], h.work[1]], [h.shelter[0], h.shelter[1]]); }
    for (const [x, z] of all) expect(nav.path(0, -40, x, z, path), `${x},${z}`).toBeGreaterThan(0);
    // Tagesablauf: tagsüber am Steg und auf dem Platz, nachts fast alle zu Hause, Orkan im Zelt / in der Wachstube
    const day = plan(bp, 10, 'klar'), night = plan(bp, 3, 'klar');
    expect(day.filter((a) => a.act !== 'inside').length).toBeGreaterThan(night.filter((a) => a.act !== 'inside').length);
    const ork = plan(bp, 12, 'orkan');
    expect(ork.filter((a) => a.act === 'stand' && a.loop >= 0).length).toBe(bp.fillPopulation.orkanGuards);
    for (const a of ork) if (a.zone) expect(bp.fillPopulation.shelters).toContain(a.zone);
    // Tierwelt- und Klang-Daten vollständig
    expect(bp.wildlife.gullPerches.length && bp.wildlife.fishZones.length && bp.wildlife.dogZones.length && bp.wildlife.catZones.length && bp.wildlife.crabZones.length).toBeTruthy();
    for (const f of bp.wildlife.fishZones) expect(f.depth).toBeGreaterThan(0.35);
    const L = lifeAudioLevels(12, 'orkan', { market: 1, hammer: 1, gulls: 1, tavern: 0 });
    expect(L.market + L.gulls).toBe(0);
  });
});

describe('Navigations-Integrität gegen die offline gebaute Stadt (Ankerglück)', () => {
  const A = buildAnkerOffline();
  const g = ankerGround(A);
  const ceil = A.sink.ceilings as { poly: [number, number][]; y0: number; cut?: [number, number][][] }[];
  const inP = (poly: readonly (readonly number[])[], x: number, z: number) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
  const covered = (x: number, z: number) => { const y = heightAt(g, x, z); return ceil.some((c) => c.y0 > y + 1.8 && c.y0 < y + 30 && inP(c.poly, x, z) && !(c.cut && c.cut.some((q) => inP(q, x, z)))); };
  const free = (x: number, z: number, y?: number) => { const h = heightAt(g, x, z, y); return h > 0.6 && pushAt(g, x, z, 0.3, h) < 0.02; };
  const nav = new LifeNav(ANKER_LIFE.nav);

  it('alle Standplätze, Arbeitsplätze, Unterstände und Streifen-Posten stehen frei auf festem Boden (nicht im Wasser, nicht in Wänden)', () => {
    const bad: string[] = [];
    for (const z of ANKER_LIFE.fillPopulation.zones) z.spots.forEach((s, i) => { if (!free(s[0], s[1])) bad.push(`${z.id}#${i}`); });
    for (const h of ANKER_LIFE.heroNpcs) { if (!free(h.work[0], h.work[1])) bad.push('work ' + h.id); if (!free(h.shelter[0], h.shelter[1])) bad.push('shelter ' + h.id); }
    for (const l of ANKER_LIFE.fillPopulation.patrolLoops) if (!free(l.post[0], l.post[1])) bad.push('post ' + l.id);
    expect(bad).toEqual([]);
  });

  it('Unterstände sind überdacht (überdachte Zonen und die Orkan-Plätze der Haupt-Figuren)', () => {
    const bad: string[] = [];
    for (const z of ANKER_LIFE.fillPopulation.zones) if (z.covered) z.spots.forEach((s, i) => { if (!covered(s[0], s[1])) bad.push(`${z.id}#${i}`); });
    for (const h of ANKER_LIFE.heroNpcs) if (!covered(h.shelter[0], h.shelter[1])) bad.push('shelter ' + h.id);
    expect(bad).toEqual([]);
  });

  it('Sitzplätze liegen auf echten Möbeln: Sitzhöhe 0,35 – 0,75 m über dem Boden, nie auf dem Boden', () => {
    for (const s of ANKER_LIFE.fillPopulation.seatAnchors) {
      const y = heightAt(g, s.x, s.z), d = s.y - y;
      expect(d, `${s.zone} ${s.x},${s.z}`).toBeGreaterThan(0.3);
      expect(d, `${s.zone} ${s.x},${s.z}`).toBeLessThan(0.8);
    }
  });

  it('das Wegenetz ist zusammenhängend, jede Kante begehbar (frei, keine Stufe über 0,45 m), jeder Platz nah am Netz', () => {
    expect(nav.components()).toBe(1);
    const bad: string[] = [];
    for (let e = 0; e < nav.edges.length; e += 2) {
      const a = nav.edges[e], b = nav.edges[e + 1];
      const ax = nav.x[a], az = nav.z[a], bx = nav.x[b], bz = nav.z[b], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25));
      let y = heightAt(g, ax, az);
      for (let k = 1; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, y2 = heightAt(g, x, z, y);
        if (!(y2 > 0.4) || Math.abs(y2 - y) > 0.46 || pushAt(g, x, z, 0.22, y2) > 0.05) { bad.push(`${ax.toFixed(1)},${az.toFixed(1)}→${bx.toFixed(1)},${bz.toFixed(1)} @${x.toFixed(1)},${z.toFixed(1)}`); break; }
        y = y2;
      }
    }
    expect(bad).toEqual([]);
    for (const z of ANKER_LIFE.fillPopulation.zones) for (const s of z.spots) {
      const k = nav.nearest(s[0], s[1]);
      expect(Math.hypot(nav.x[k] - s[0], nav.z[k] - s[1]), `${z.id}`).toBeLessThan(14);
    }
  });

  it('Tierwelt: Fischschwärme liegen im Wasser, Krabben auf nassem Sand an der Wasserlinie', () => {
    for (const f of ANKER_LIFE.wildlife.fishZones) expect(heightAt(g, f.x, f.z), `${f.x},${f.z}`).toBeLessThan(0.2);
    for (const c of ANKER_LIFE.wildlife.crabZones) for (const [x, z] of c.pts) { const y = heightAt(g, x, z); expect(y).toBeLessThan(1.6); }
  });
});
