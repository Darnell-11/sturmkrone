// Etappe 5.0a (Teil 2) – Befehle F1 – F4 ohne Tastenkonflikt, Befehlsrad, Admin „Crew & Gacha“, aktive Fähigkeiten und Erfahrung der Offiziere,
// Truppenpreis, altes Crew-System außer Betrieb, keine neuen Shader und keine bezahlten Klang-/Modell-Dienste in den Crew-Modulen.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS, ACTION_GROUPS, type ActionId } from '../src/data/actions';
import { CREW_ORDERS, OFFICER_SKILLS, RARITY_INFO, SKILLS_OF_ROLE, TRINKET_SLOTS } from '../src/crew/crewData';
import { adminElite, adminExpire, adminFallen, adminLetters, adminMorale, adminWound } from '../src/crew/crewAdmin';
import { CrewCommand, type CrewHost } from '../src/crew/crewCommand';
import { fitSailors, postedOfficers, postsOf, sailorSlotsOf, starterRoster, stepCrew, type CrewTick } from '../src/crew/crewRules';
import { officerDef, OFFICER_DEFS } from '../src/crew/crewOfficers';
import { CREW_BARE_HAIR, CREW_FORBIDDEN_WEAR, OFFICER_WEAR, SAILOR_WEAR, SAILOR_HAT_LOOK, officerLook, sailorLook } from '../src/crew/crewLooks';
import type { CrewRoster } from '../src/crew/crewTypes';
import { pickDir } from '../src/ui/crewWheel';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

function host(r: CrewRoster, tier = 6, extra: Partial<CrewHost> = {}) {
  const ship = { hull: 1000, maxHull: 1000, alive: true, sinking: 0, crewReloadK: 1, crewSpeedK: 1, crewUpwind: 0, stormSailK: 1, moraleK: 1 };
  const toasts: string[] = [];
  let gold = 100000;
  const h: CrewHost = {
    roster: () => r, tier: () => tier, playersAboard: () => 1, troopPrice: () => 0, priceK: () => 1, gold: () => gold,
    spendGold: (n) => { if (gold < n) return false; gold -= n; return true; }, now: () => 100, dormant: () => false, ship: () => ship,
    toast: (t) => { toasts.push(t); }, ...extra,
  };
  return { h, ship, toasts };
}

describe('5.0a Stationen F1 – F5', () => {
  it('F1 – F5 gehören nur den Crew-Stationen, die alten Fähigkeits-Tasten liegen auf F8 – F10 ohne Doppelbelegung', () => {
    const crew: ActionId[] = ['crewFire', 'crewRepair', 'crewBail', 'crewSails', 'crewBoard'];
    crew.forEach((a, i) => expect(DEFAULT_KEYS[a]).toEqual([`F${i + 1}`]));
    for (const [a, keys] of Object.entries(DEFAULT_KEYS) as [ActionId, string[]][]) {
      if (crew.includes(a)) continue;
      for (const k of keys) expect(['F1', 'F2', 'F3', 'F4', 'F5'], `${a} belegt ${k}`).not.toContain(k);
    }
    expect([DEFAULT_KEYS.skill1, DEFAULT_KEYS.skill2, DEFAULT_KEYS.skill3]).toEqual([['F8'], ['F9'], ['F10']]);
    // jede F-Taste höchstens einmal
    const fk = new Map<string, string>();
    for (const [a, keys] of Object.entries(DEFAULT_KEYS)) for (const k of keys) if (/^F\d+$/.test(k)) { expect(fk.get(k), k).toBeUndefined(); fk.set(k, a); }
    expect(ACTION_GROUPS.some((g) => g.actions.join() === crew.join())).toBe(true);
  });

  it('fünf Stationen in fester Reihenfolge; Mann für Mann statt eines globalen Befehls', () => {
    expect(CREW_ORDERS.map((o) => o.id)).toEqual(['feuer', 'schaden', 'eimer', 'segel', 'entern']);
    const r = starterRoster(7, 6);
    const { h } = host(r);
    const c = new CrewCommand(h);
    expect('order' in c).toBe(false);
    expect('setOrder' in c).toBe(false);
    const before = c.plan.feuer;
    c.station('feuer', 'add');
    expect(c.plan.feuer).toBe(Math.min(before + 1, c.crew.sailors.length));
  });

  it('Befehlsrad: Richtung oben/rechts/unten/links → Ausgeglichen/Gefecht/Sturm/Alle frei, kleine Auslenkung wählt nichts', () => {
    expect(pickDir(0, -80)).toBe('ausgeglichen');
    expect(pickDir(80, 5)).toBe('gefecht');
    expect(pickDir(-3, 90)).toBe('sturm');
    expect(pickDir(-70, 10)).toBe('frei');
    expect(pickDir(10, 12)).toBeNull();
  });
});

describe('5.0a Offiziers-Fähigkeiten und Erfahrung', () => {
  it('jede Rolle hat zwei Fähigkeiten mit Abklingzeit 20 – 60 s; Seltenheit bestimmt, wie viele aktiv sind', () => {
    for (const [role, ids] of Object.entries(SKILLS_OF_ROLE)) {
      for (const id of ids) {
        const s = OFFICER_SKILLS[id];
        expect(s.role).toBe(role);
        expect(s.cd).toBeGreaterThanOrEqual(20);
        expect(s.cd).toBeLessThanOrEqual(60);
        expect(s.desc.length).toBeGreaterThan(10);
      }
    }
    expect(RARITY_INFO.gewoehnlich.skills).toBeLessThanOrEqual(RARITY_INFO.mythisch.skills);
  });

  it('Stärkungen: Böe fangen +10 % Fahrt, Kreuzschlag Gegenwind, Schildwall halbe Verluste – und sie laufen ab', () => {
    const r = starterRoster(3, 6);
    const { h, ship } = host(r);
    const c = new CrewCommand(h);
    c.refresh();
    const sp0 = ship.crewSpeedK, loss0 = c.fx.boardLossK;
    c.buff('speed', 6);
    expect(ship.crewSpeedK).toBeCloseTo(sp0 * 1.1, 6);
    c.buff('upwind', 5);
    expect(ship.crewUpwind).toBeGreaterThanOrEqual(0.35);
    c.buff('guard', 10);
    expect(c.fx.boardLossK).toBeCloseTo(loss0 * 0.5, 6);
    for (let i = 0; i < 12 * 60; i++) c.update(1 / 60);
    expect(ship.crewSpeedK).toBeCloseTo(sp0, 6);
    expect(c.fx.boardLossK).toBeCloseTo(loss0, 6);
  });

  it('Feldscher heilt genau einen verwundeten Matrosen, ohne Verwundete nichts', () => {
    const r = starterRoster(5, 6);
    const { h } = host(r);
    const c = new CrewCommand(h);
    expect(c.fieldHeal()).toBe(false);
    // 5.0a-3: feste HP – der Feldscher heilt den am schwersten Angeschlagenen voll
    r.sailors[0].hp = 40;
    r.sailors[1].hp = 70;
    expect(c.fieldHeal()).toBe(true);
    expect(r.sailors[0].hp).toBe(100);
    expect(r.sailors.filter((s) => s.hp < 100).length).toBe(1);
  });

  it('Sieg: Moral steigt, Offiziere auf Posten sammeln Erfahrung und steigen auf (Deckel bleibt)', () => {
    const r = starterRoster(9, 6);
    const { h } = host(r);
    const c = new CrewCommand(h);
    const o = postedOfficers(r, 6)[0].o;
    const m0 = r.morale, l0 = o.level;
    for (let i = 0; i < 40; i++) c.victory();
    expect(r.morale).toBeGreaterThan(m0);
    expect(o.level).toBeGreaterThan(l0);
    expect(o.level).toBeLessThanOrEqual(RARITY_INFO[officerDef(o.def)!.rarity].cap);
    expect(c.events.includes('cheer')).toBe(true);
  });
});

describe('5.0a Truppenpreis', () => {
  it('das Talent senkt Anheuer-, Heil-, Verlängerungs- und Rum-Kosten und hebt die Grundmoral', () => {
    const r = starterRoster(11, 6);
    const base = new CrewCommand(host(r).h).costs();
    const cheap = new CrewCommand(host(r, 6, { troopPrice: () => 0.35 }).h).costs();
    expect(cheap.hire).toBeLessThan(base.hire);
    expect(cheap.renew).toBeLessThanOrEqual(base.renew);
    expect(cheap.rum).toBeLessThan(base.rum);
    // Grundmoral: mit Talent höher
    const a = starterRoster(1, 6), b = starterRoster(1, 6);
    a.morale = 50; b.morale = 50;
    const t: CrewTick = { expired: [], healed: 0, officersHealed: 0 };
    for (let i = 1; i <= 120; i++) { stepCrew(a, i * 30, 50, t); stepCrew(b, i * 30, 70, t); }
    expect(b.morale).toBeGreaterThan(a.morale);
    expect(src('data/talentTrees.ts')).toMatch(/fx: \{ troopPrice: 0\.05 \}, desc: 'Matrosen, Heilung und Verträge günstiger/);
  });
});

describe('5.0a Admin „Crew & Gacha“', () => {
  it('+100 Briefe und ein Schmuck-Set (Mythisch + Legendär je Platz)', () => {
    const r = starterRoster(2, 3);
    adminLetters(r);
    expect(r.letters).toBe(110);
    expect(r.trinkets.length).toBe(TRINKET_SLOTS.length * 2);
    expect(r.trinkets.filter((k) => k.rarity === 'mythisch').length).toBe(TRINKET_SLOTS.length);
  });

  it('volle Elite-Crew: alle Posten mit Mythischen/Legendären am Deckel, alle Matrosen-Plätze gesund besetzt', () => {
    for (let tier = 0; tier < 7; tier++) {
      const r = starterRoster(4 + tier, tier);
      r.sailors[0].state = 'gefallen';
      adminElite(r, tier);
      const posted = postedOfficers(r, tier);
      expect(posted.length).toBe(postsOf(tier));
      for (const p of posted) {
        expect(['mythisch', 'legendaer']).toContain(p.d.rarity);
        expect(p.o.level).toBe(RARITY_INFO[p.d.rarity].cap);
        expect(p.o.stars).toBe(5);
      }
      expect(fitSailors(r, tier).length).toBe(sailorSlotsOf(tier));
    }
  });

  it('Moral, Verwundung, Gefallen und ablaufende Verträge', () => {
    const r = starterRoster(8, 4);
    adminMorale(r);
    expect(r.morale).toBe(100);
    const n0 = fitSailors(r, 4).length;
    expect(adminWound(r, 4, 50)).toMatch(/verwundet/);
    expect(postedOfficers(r, 4)[0].o.woundedUntil).toBeGreaterThan(50);
    // 5.0a-3: angeschlagen heißt weniger HP, der Matrose bleibt auf seinem Platz
    expect(fitSailors(r, 4).length).toBe(n0);
    expect(r.sailors.some((s) => s.hp < 100 && s.state === 'fit')).toBe(true);
    expect(adminFallen(r, 4)).toMatch(/gefallen/);
    expect(r.sailors.some((s) => s.state === 'gefallen')).toBe(true);
    const alive = r.sailors.filter((s) => s.state !== 'gefallen').length;
    adminExpire(r);
    r.lastT = 50;
    const t: CrewTick = { expired: [], healed: 0, officersHealed: 0 };
    stepCrew(r, 80, 50, t);
    expect(t.expired.length).toBe(alive);
  });

  it('das Admin-Fenster bietet alle Werkzeuge aus dem Brief', () => {
    // 6.0: Bereich „Crew & Gacha“ des Master-Admins
    const m = src('ui/masterAdmin.ts');
    for (const label of ['Crew &amp; Gacha', '+100 Briefe &amp; Schmuck-Set', 'Volle Mythische/Elite-Crew + volle Matrosen', 'Moral auf Legendär',
      'Test: Verwundung', 'Test: Gefallen', 'Test: Vertrag ablaufend', 'Sofort-Leck Zone 3', '8-Spieler-Verdrängung']) expect(m, label).toContain(label.replace(/&amp;/g, m.includes(label) ? '&amp;' : '&'));
    // 6.0: die Knöpfe baut `btn(text, aktion)` (maskiert selbst) – zu jeder Beschriftung gehört weiter ihre Handlung
    for (const a of ['letters', 'elite', 'morale', 'wound', 'fallen', 'expire', 'leak']) { expect(m, a).toContain(`'${a}'`); expect(m, a).toMatch(new RegExp(`\\b${a}: \\(`)); }
  });
});

describe('5.0a Altsystem und Leitplanken', () => {
  it('altes Crew-System kommt nicht zurück: keine Alt-Dateien, keine Importe, kein Sold im Unterhalt', () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of readdirSync(new URL(`../src/${d}`, import.meta.url), { withFileTypes: true })) {
        if (e.isDirectory()) walk(`${d}${e.name}/`);
        else if (/\.tsx?$/.test(e.name)) files.push(`${d}${e.name}`);
      }
    };
    walk('');
    expect(files).not.toContain('entities/ally.ts');
    expect(files).not.toContain('data/crew.ts');
    expect(files).not.toContain('data/crewTiers.ts');
    for (const f of files) {
      const s = src(f);
      expect(s, f).not.toMatch(/\bCrewAboard\b|from '[./]*entities\/ally'|from '[./]*data\/crewTiers'/);
    }
    const g = src('core/game.ts');
    // 5.0b: die alte Flotte ist ganz entfernt (eine Datenquelle: Armada in src/fleet), kein Schalter mehr
    expect(g).not.toMatch(/CREW_FLEET_OFF/);
    expect(files).not.toContain('data/playerFleet.ts');
  });

  it('Crew-Module bauen keine eigenen Shader und rufen keine bezahlten Dienste', () => {
    const mods = ['crew/crewDeck.ts', 'crew/crewSound.ts', 'crew/crewCommand.ts', 'crew/crewLooks.ts', 'crew/crewAdmin.ts', 'ui/crewScreens.ts', 'ui/crewWheel.ts'];
    for (const m of mods) {
      const s = src(m);
      expect(s, m).not.toMatch(/ShaderMaterial|onBeforeCompile|new Mesh(Standard|Basic|Physical|Lambert|Phong)Material|RawShaderMaterial/);
      expect(s, m).not.toMatch(/elevenlabs|meshy|fetch\(/i);
    }
    // Klänge: rein WebAudio (Oszillatoren und Rauschen)
    expect(src('crew/crewSound.ts')).toMatch(/createOscillator/);
  });

  it('CrewPool: Crew trägt nie Spielfigur-Kleidung mit eigenen Texturen (Kapitänsmantel/-hut = 134 MB)', () => {
    for (const w of Object.values(OFFICER_WEAR)) {
      for (const part of [w.top, w.legs, w.feet, w.hands, w.cape, w.hat]) expect(CREW_FORBIDDEN_WEAR).not.toContain(part);
    }
    for (const w of SAILOR_WEAR) for (const part of [w.top, w.legs, w.feet, w.hands]) expect(CREW_FORBIDDEN_WEAR).not.toContain(part);
    for (const h of SAILOR_HAT_LOOK) expect(CREW_FORBIDDEN_WEAR).not.toContain(h);
    for (const d of OFFICER_DEFS) {
      const l = officerLook(d);
      expect(CREW_FORBIDDEN_WEAR).not.toContain(l.cape);
      expect(CREW_FORBIDDEN_WEAR).not.toContain(l.hat);
    }
    // schwere Frisuren nie unter einem Hut (eigenes Hut-Haarmodell ≈ 7 MB), bei Offizieren und bei 400 Matrosen-Startwerten
    for (const d of OFFICER_DEFS) { const l = officerLook(d); if (CREW_BARE_HAIR.includes(l.hair)) expect(l.hat, d.id).toBe('keiner'); }
    for (let i = 0; i < 400; i++) {
      const l = sailorLook({ uid: `t${i}`, name: '', female: i % 3 === 2, seed: 0x9e37 + i * 7919, outfit: i % 4, hat: i % 4, state: 'fit', woundedUntil: 0, contract: 5, renewals: 0 } as never);
      if (CREW_BARE_HAIR.includes(l.hair)) expect(l.hat).toBe('keiner');
      expect(l.legs === 'leder' && l.top === 'leinenhemd').toBe(false);
    }
    // höchstens so viele Schnitte wie Seltenheiten minus zwei: Legendär teilt Episch, Mythisch teilt Selten bei den Beinen
    const cuts = new Set(Object.values(OFFICER_WEAR).map((w) => `${w.top}|${w.legs}|${w.hands}|${w.cape}|${w.hat}`));
    expect(cuts.size).toBeLessThanOrEqual(4);
  });

  it('Crew erscheint auch am Steuer: der Deck-Boden entsteht bei Bedarf (nicht erst beim Betreten)', () => {
    const sw = src('world/seaWorld.ts');
    const host = sw.slice(sw.indexOf('private crewDeckHost()'), sw.indexOf('private crewDeckHost()') + 900);
    expect(host).toMatch(/deck: \(\) => w\.ownDeckGround\(\)/);
    expect(host).not.toMatch(/w\.ownDG \? w\.ownDG : null/);
  });

  it('Crew-Widget zeigt die Besatzung an Deck, nicht den Bestand (8 Spieler auf der Schaluppe)', () => {
    const r = starterRoster(1, 6);
    adminElite(r, 6);
    const { h } = host(r, 0, { playersAboard: () => 8 });
    const cmd = new CrewCommand(h);
    cmd.refresh();
    const v = cmd.hudView()!;
    expect(v.players).toBe(8);
    expect(v.sailors).toBeLessThanOrEqual(v.slots);
    expect(v.officers).toBeLessThanOrEqual(v.posts);
    expect(src('ui/hud.ts')).toMatch(/cc-pl/);
  });
});
