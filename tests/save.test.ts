import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/core/storage';
import { SaveManager } from '../src/core/save/saveManager';
import { migrateSave, MIGRATIONS } from '../src/core/save/migrations';
import { createSave, SAVE_VERSION } from '../src/core/save/types';
import { LEGACY_KEY } from '../src/core/save/legacy';
import { playerUpkeepInput, upkeepOf } from '../src/core/economyEngine';
import { UPKEEP } from '../src/data/economy';
import { evolutionOf, shipEvolutionTier } from '../src/data/shipEvolution';
import { emptyFleet, fleetUpkeepList } from '../src/data/playerFleet';
import { QUESTS } from '../src/data/quests';
import { QuestSystem } from '../src/story/questSystem';

const V = '2.0.0-test';

// Ausschnitt eines echten 1.0-Spielstands (Felder wie in newSave() der Referenz)
const legacy10 = {
  v: 1, name: 'Kira', faction: 'marine', style: 'faust', blade: 'saebel',
  look: { skin: '#E8BE96', hair: 'kurz', hairCol: '#5A3A22', outfit: '#1F4E79', hat: 'dreispitz', beard: 0 },
  lvl: 7, xp: 120, gold: 3400, flags: { intro: 1 }, quest: 5, ruhm: 950, tier: 2,
  crew: ['cat', 'cook'], sk: { eisenfaust: 2 }, sp: 1, slots: ['bergbrecher', null, null], gfx: 'hoch', pos: { x: 2100, z: 2000, a: 1 },
};

describe('Spielstände', () => {

  it('legt alten Anime-Figuren einmal Mantel und Stiefel an (8 → 9)', () => {
    const old = { ...createSave('Fynn', 'pirat', V), version: 8 } as Record<string, any>;
    old.player = { ...old.player, look: { ...old.player.look, coat: 'keiner', shoes: 'schuhe' } };
    const r = migrateSave(old, V);
    if (!r.ok) throw new Error(r.error);
    expect(r.data.player.look.coat).toBe('lang');
    expect(r.data.player.look.shoes).toBe('stiefel');
    const kept = { ...createSave('Ada', 'marine', V), version: 8 } as Record<string, any>;
    kept.player = { ...kept.player, look: { ...kept.player.look, coat: 'kurz', coatColor: '#2F6E4F' } };
    const k = migrateSave(kept, V);
    if (!k.ok) throw new Error(k.error);
    expect(k.data.player.look.coatColor).toBe('#2F6E4F');
  });

  it('rückt das Schiff mit der größeren Karte nach außen, nur vor Ankerglück bleibt es liegen (9 → 10)', () => {
    const far = MIGRATIONS[9]({ version: 9, world: { boat: { x: -500, z: 900, heading: 1 }, time: 9, weather: 'klar' } });
    expect(far.version).toBe(10);
    expect(far.world.boat).toEqual({ x: -1000, z: 1800, heading: 1 });
    const home = MIGRATIONS[9]({ version: 9, world: { boat: { x: 10, z: 30, heading: 0 }, time: 9, weather: 'klar' } });
    expect(home.world.boat).toEqual({ x: 10, z: 30, heading: 0 });
    expect(MIGRATIONS[9]({ version: 9, world: { boat: null, time: 9, weather: 'klar' } }).world.boat).toBeNull();
  });

  it('speichert und lädt einen Platz', () => {
    const m = new SaveManager(new MemoryStore(), V);
    const s = createSave('Fynn', 'pirat', V);
    s.player.gold = 999;
    expect(m.save(1, s)).toBe(true);
    const r = m.load(1);
    expect(r.data?.player.gold).toBe(999);
    expect(r.data?.version).toBe(SAVE_VERSION);
    expect(m.load(2).data).toBeNull();
  });

  it('nutzt die Sicherung, wenn der Hauptstand kaputt ist', () => {
    const store = new MemoryStore();
    const m = new SaveManager(store, V);
    const s = createSave('Fynn', 'pirat', V);
    m.save(1, s);
    s.player.level = 2;
    m.save(1, s); // erzeugt Sicherung mit Stufe 1
    store.setItem('sturmkrone2-slot-1', '{kaputt');
    const r = m.load(1);
    expect(r.data?.player.level).toBe(1);
    expect(r.error).toMatch(/Sicherung/);
  });

  it('löscht Haupt- und Sicherungsstand', () => {
    const m = new SaveManager(new MemoryStore(), V);
    const s = createSave('Fynn', 'pirat', V);
    m.save(1, s);
    m.save(1, s);
    m.delete(1);
    expect(m.load(1).data).toBeNull();
  });

  it('Export und Import ergeben denselben Stand', () => {
    const m = new SaveManager(new MemoryStore(), V);
    const s = createSave('Ylva', 'marine', V);
    s.meta.playTime = 1234;
    const r = m.importJson(m.exportJson(s));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data).toEqual(s);
  });

  it('lehnt kaputte Dateien und neuere Versionen ab', () => {
    const m = new SaveManager(new MemoryStore(), V);
    expect(m.importJson('kein json').ok).toBe(false);
    expect(m.importJson('{"foo":1}').ok).toBe(false);
    const future = { ...createSave('X', 'pirat', V), version: SAVE_VERSION + 1 };
    const r = m.importJson(JSON.stringify(future));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/neueren Version/);
  });

  it('ergänzt fehlende Felder mit Standardwerten', () => {
    const partial = { version: SAVE_VERSION, player: { name: 'Alt', faction: 'marine', level: 3 } };
    const r = migrateSave(partial, V);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.player.name).toBe('Alt');
      expect(r.data.player.level).toBe(3);
      expect(r.data.player.gold).toBe(200);
      expect(r.data.world.boat).toBeNull();
      expect(r.data.progress.flags).toEqual({});
    }
  });

  it('wandelt 1.0-Spielstände um und behält alle Originaldaten', () => {
    const r = migrateSave(legacy10, V);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.migratedFrom).toBe('legacy10');
    expect(r.data.player).toMatchObject({ name: 'Kira', faction: 'marine', style: 'faust', level: 7, gold: 3400, fame: 950 });
    expect(r.data.progress.quest).toBe(5);
    expect(r.data.legacy10?.crew).toEqual(['cat', 'cook']);
    // Look aus 1.0 im Charakter-Editor 2.0
    // 4.9.5b: alte Frisur-Kennungen laufen über LEGACY_HAIR auf die neuen Frisuren der Grundfigur („kurz“ → Schurkenschnitt beim Mann)
    expect(r.data.player.look).toMatchObject({ skin: '#E8BE96', hair: 'm_rogue_crop', hairColor: '#5A3A22', outfitColor: '#1F4E79', hat: 'dreispitz', gloves: true });
  });

  it('hebt Version-2-Stände auf den neuen Look', () => {
    const v2 = { ...createSave('Ole', 'pirat', V), version: 2 } as any;
    v2.player.look = { skin: '#8D5A3B', hair: 'glatze', beard: 1, patch: 1, hat: 'keine' };
    const r = migrateSave(v2, V);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.player.look).toMatchObject({ skin: '#8D5A3B', hair: 'glatze', beard: 'vollbart', eyepatch: true, hat: 'keiner' });
  });

  it('findet einen 1.0-Stand im Browser-Speicher', () => {
    const store = new MemoryStore();
    store.setItem(LEGACY_KEY, JSON.stringify(legacy10));
    expect(new SaveManager(store, V).findLegacy()?.player.name).toBe('Kira');
  });

  it('hebt Version-1-Stände (Tag/Nacht) auf Uhrzeit und Wetter', () => {
    const v1 = { ...createSave('Nachteule', 'pirat', V), version: 1, world: { boat: { x: 5, z: 6, heading: 1 }, night: true } };
    const r = migrateSave(v1, V);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.migratedFrom).toBe(1);
      // 4.9.6e: die Lage (5, 6) lag früher im Wasser nördlich vor dem alten Ankerglück – heute steht dort die Großinsel (Radius 200 m); die
      // Migration schiebt das Boot radial vor die Küste (Schutzring r · 1,2 + 15 m um die Inselmitte (0, 160))
      const boat = r.data.world.boat!;
      expect(boat.heading).toBe(1);
      expect(Math.hypot(boat.x, boat.z - 160)).toBeGreaterThanOrEqual(255 - 1e-6); expect(Math.hypot(boat.x, boat.z - 160)).toBeLessThan(275);
      expect(boat.z).toBeLessThan(0);
      expect(r.data.world).toEqual({ boat, time: 22, weather: 'klar', seaEvents: null, chart: { islands: [], zones: [] }, mega: {}, kaiser: {}, factionWar: null, warQuests: null });
    }
  });

  it('führt Migrationen der Reihe nach aus', () => {
    // Simuliert eine künftige Version: alter Stand mit Version 0 → 1
    MIGRATIONS[0] = (d) => ({ ...d, version: 1, player: { ...d.player, name: d.player.name + '!' } });
    try {
      const old = { ...createSave('Ole', 'pirat', V), version: 0 };
      const r = migrateSave(old, V);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.data.player.name).toBe('Ole!');
        expect(r.migratedFrom).toBe(0);
      }
    } finally {
      delete MIGRATIONS[0];
    }
  });

  it('alte Stände bekommen leere Plätze für Hände, Beine, Füße und Nebenhand (10 → 11), nichts geht verloren', () => {
    const old = { ...createSave('Fynn', 'pirat', V), version: 10 } as Record<string, any>;
    old.gear = { weapon: 2, armor: 3, potions: 4, shrine: 1, trinkets: ['x'], trinket: null, heads: ['kopftuch'], head: 'kopftuch' };
    const r = migrateSave(old, V);
    if (!r.ok) throw new Error(r.error);
    expect(r.data.version).toBe(SAVE_VERSION);
    expect(r.data.gear.owned).toEqual([]);
    expect(r.data.gear.worn).toEqual({});
    expect(r.data.gear.armor).toBe(3);
    expect(r.data.gear.head).toBe('kopftuch');
  });

  describe('4.9.8c-7: Crew entfernt – alte Stände mit Crew laden, die Crew-Felder bleiben liegen und wirken nicht mehr', () => {
    /** Stand aus 4.9.8c (Version 27) mit voller Crew: Offiziere, Trupp, Treue, Massentruppen, Pools */
    const crewSave = (): Record<string, any> => {
      const old = createSave('Hanne', 'pirat', V) as Record<string, any>;
      old.version = 27;
      old.ship.tier = 6; old.ship.owned = [0, 3, 6];
      old.ship.crew = 0.8; old.ship.crewPools = { matrosen: 0.8, truppen: 0.5 };
      old.crew = { hired: ['nav', 'cook', 'gun', 'look', 'bruno', 'cat'], party: ['nav', 'gun', 'look', 'bruno'], loyalty: { nav: 100, cook: 40 }, troops: { schwert: 40, musketier: 25 }, officerSlots: 5 };
      old.player.gold = 777;
      return old;
    };

    it('migrateSave: lädt ohne Fehler auf die aktuelle Version, die Crew-Felder bleiben unverändert erhalten', () => {
      const old = crewSave();
      const r = migrateSave(JSON.parse(JSON.stringify(old)), V);
      if (!r.ok) throw new Error(r.error);
      expect(r.migratedFrom).toBe(27);
      expect(r.data.version).toBe(SAVE_VERSION);
      expect(SAVE_VERSION).toBe(29);
      // 5.0a: die neue Crew steht daneben in `roster` (Starter-Offizier, volle Matrosen, 10 Kaperbriefe)
      expect(r.data.roster?.letters).toBe(10);
      expect(r.data.crew).toEqual(old.crew);
      expect(r.data.ship.crew).toBe(0.8);
      expect(r.data.ship.crewPools).toEqual({ matrosen: 0.8, truppen: 0.5 });
      expect(r.data.player.gold).toBe(777);
      // ein zweites Laden ändert nichts mehr
      const again = migrateSave(JSON.parse(JSON.stringify(r.data)), V);
      if (!again.ok) throw new Error(again.error);
      expect(again.migratedFrom).toBeNull();
      expect(again.data.crew).toEqual(old.crew);
    });

    it('Unterhalt (der Spielweg, der die Crew früher bezahlte): nur Schiff und Flotte – Offiziere, Seeleute und Truppen kosten nichts', () => {
      const r = migrateSave(crewSave(), V);
      if (!r.ok) throw new Error(r.error);
      const d = r.data;
      const evoTier = shipEvolutionTier(evolutionOf(d.ship, d.ship.tier));
      const input = playerUpkeepInput(d.ship.tier, evoTier, fleetUpkeepList(d.fleet ?? emptyFleet()));
      expect(input.seamen).toBe(0);
      expect(input.troops).toBe(0);
      expect(input.officers).toBe(0);
      const u = upkeepOf(input);
      expect(u.seamen + u.troops + u.officers).toBe(0);
      expect(u.daily).toBeCloseTo(u.hull + u.fleet, 9);
      // derselbe Unterhalt wie ein Stand ohne jede Crew
      const bare = crewSave();
      bare.crew = { hired: [], party: [], loyalty: {} };
      delete bare.ship.crewPools;
      const rb = migrateSave(bare, V);
      if (!rb.ok) throw new Error(rb.error);
      const ub = upkeepOf(playerUpkeepInput(rb.data.ship.tier, shipEvolutionTier(evolutionOf(rb.data.ship, rb.data.ship.tier)), fleetUpkeepList(rb.data.fleet ?? emptyFleet())));
      expect(u.daily).toBeCloseTo(ub.daily, 9);
      expect(u.hull).toBeCloseTo(UPKEEP.hull[6], 9);
    });

    it('Einführung: wer beim alten Schritt „Crew anheuern“ (t4) speicherte, steht nach dem Laden am Steuer-Schritt; spätere Schritte rücken nach', () => {
      const at = (step: number) => {
        const old = crewSave();
        old.progress.quests = [{ id: 't4', step, count: 0 }];
        const r = migrateSave(old, V);
        if (!r.ok) throw new Error(r.error);
        const qs = new QuestSystem(r.data.progress, 'pirat', { completed: () => {}, advanced: () => {} });
        return { q: r.data.progress.quests[0], step: qs.step('t4') };
      };
      const t4 = QUESTS.find((q) => q.id === 't4')!;
      expect(t4.steps.map((s) => (s.type === 'act' ? `act:${s.act}` : s.type))).toEqual(['talk', 'act:helm', 'sink']);
      // alt: 0 Ilse, 1 Anheuern, 2 Steuer, 3 Spähboot
      expect(at(0).step).toMatchObject({ type: 'talk', npc: 'ilse' });
      expect(at(1).q.step).toBe(1);
      expect(at(1).step).toMatchObject({ type: 'act', act: 'helm' });
      expect(at(2).q.step).toBe(1);
      expect(at(2).step).toMatchObject({ type: 'act', act: 'helm' });
      expect(at(3).q.step).toBe(2);
      expect(at(3).step).toMatchObject({ type: 'sink' });
    });
  });
});
