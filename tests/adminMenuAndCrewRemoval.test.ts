// 4.9.8c-7: Crew entfernt, Admin-Menü „Schiffe & Kosmetik (Admin)“.
// Reine Regeln der Admin-Freischaltungen (getrennt vom Verdienten), Ausbaustufen-Schnellwahl, erzwungenes Wetter (24-h-Orkan landet nie im
// Spielstand) und Quelltext-Prüfungen, dass vom alten Crew-System nichts mehr übrig ist.
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { Scene, Vector3 } from 'three';
import {
  ADMIN_EVO_PRESETS, ADMIN_ORKAN_HOURS, ADMIN_SHIP_CLASSES, ADMIN_TIME, adminGrantAll, adminOnly, allCosmetics, cleanAdminCosmetics, effectiveCosmetics, evoLabel,
  lookAfterAdminReset, withBranch,
} from '../src/data/adminCosmetics';
import { FIGUREHEAD_IDS, SHIP_EFFECT_IDS, cleanCosmetics, emptyCosmetics, grantCosmetic, type ShipCosmeticsSave } from '../src/data/shipCosmetics';
import { evolutionOfTier, starterEvolution } from '../src/data/shipEvolution';
import { SHIP_CLASSES } from '../src/data/ships';
import { migrateSave } from '../src/core/save/migrations';
import { createSave } from '../src/core/save/types';
import { Weather } from '../src/world/weather';

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const srcFiles = (): string[] => readdirSync(join(ROOT, 'src'), { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile() && /\.(ts|css)$/.test(d.name))
  .map((d) => relative(ROOT, join(d.parentPath, d.name)).split(sep).join('/'));

describe('Admin-Kosmetik: getrennt vom Verdienten', () => {
  it('„Alles freischalten“ umfasst alle 7 Galionsfiguren (Basis und Gold) und alle 5 Schiffs-Effekte', () => {
    const all = adminGrantAll();
    expect(FIGUREHEAD_IDS).toHaveLength(7);
    expect(SHIP_EFFECT_IDS).toHaveLength(5);
    expect(all.figs).toEqual([...FIGUREHEAD_IDS]);
    expect(all.gold).toEqual([...FIGUREHEAD_IDS]);
    expect(all.fx).toEqual([...SHIP_EFFECT_IDS]);
    expect(allCosmetics()).toEqual(all);
    expect(cleanCosmetics(all)).toEqual(all);
  });

  it('Besitz = Verdientes ∪ Admin; Zurücksetzen nimmt genau die Admin-Gaben, Verdientes (auch nach der Freischaltung verdient) bleibt', () => {
    const earned: ShipCosmeticsSave = { figs: ['storm_lion', 'ghost_siren'], gold: ['storm_lion'], fx: ['hellfire'] };
    const admin = adminGrantAll();
    const own = effectiveCosmetics(earned, admin);
    expect(own).toEqual(allCosmetics());
    // was das Zurücksetzen wegnimmt
    const only = adminOnly(earned, admin);
    expect(only.figs).toHaveLength(5);
    expect(only.figs).not.toContain('storm_lion');
    expect(only.gold).toHaveLength(6);
    expect(only.fx).toHaveLength(4);
    // während der Freischaltung verdient: landet im Verdienten (Beute rechnet nur damit) und bleibt nach dem Zurücksetzen
    expect(grantCosmetic(earned, { kind: 'fx', id: 'royal_embers' })).toBe(true);
    expect(effectiveCosmetics(earned, undefined)).toEqual({ figs: ['storm_lion', 'ghost_siren'], gold: ['storm_lion'], fx: ['hellfire', 'royal_embers'] });
    // die Gaben selbst ändern das Verdiente nie
    expect(earned.figs).toEqual(['storm_lion', 'ghost_siren']);
    // ohne Admin-Feld ändert sich nichts
    expect(effectiveCosmetics(earned, undefined)).toEqual(cleanCosmetics(earned));
    expect(adminOnly(earned, undefined)).toEqual(emptyCosmetics());
  });

  it('Gold zählt nur zu einer besessenen Figur; Admin-Gold auf eine verdiente Figur wird übernommen', () => {
    const own = effectiveCosmetics({ figs: ['bone_kraken'], gold: [], fx: [] }, { figs: [], gold: ['bone_kraken', 'crowned_reaper'], fx: [] });
    expect(own.figs).toEqual(['bone_kraken']);
    expect(own.gold).toEqual(['bone_kraken']);
  });

  it('Auswahl nach dem Zurücksetzen: nur über das Admin-Menü Besessenes wird abgelegt, Verdientes bleibt gewählt', () => {
    const earned: ShipCosmeticsSave = { figs: ['storm_lion'], gold: [], fx: ['ghostfire'] };
    const look = { color: '#123456', fig: 'storm_lion', figGold: true, fx: 'ghostfire' };
    const after = lookAfterAdminReset(look, earned);
    expect(after).toEqual({ color: '#123456', fig: 'storm_lion', fx: 'ghostfire' });
    expect(look.figGold).toBe(true); // Eingabe unverändert
    const all = lookAfterAdminReset({ fig: 'obsidian_phoenix', figGold: true, fx: 'bloodmoon_abyss' }, earned);
    expect(all).toEqual({});
  });

  it('cleanAdminCosmetics: leer, fremd oder kaputt = keine Admin-Gaben; Unsinn fällt heraus', () => {
    expect(cleanAdminCosmetics(undefined)).toBeUndefined();
    expect(cleanAdminCosmetics(null)).toBeUndefined();
    expect(cleanAdminCosmetics('alles')).toBeUndefined();
    expect(cleanAdminCosmetics({ figs: [], gold: [], fx: [] })).toBeUndefined();
    expect(cleanAdminCosmetics({ figs: ['storm_lion', 'quatsch', 'storm_lion'], gold: ['ghost_siren'], fx: ['hellfire', 7] }))
      .toEqual({ figs: ['storm_lion'], gold: [], fx: ['hellfire'] });
  });

  it('Spielstand: Admin-Gaben laden getrennt; die gewählte Admin-Figur bleibt beim Laden gewählt, ohne Admin-Feld wird sie abgelegt', () => {
    const s = createSave('Ada', 'pirat', '4.9.8c-7') as unknown as Record<string, any>;
    s.ship.cosmetics = { figs: ['storm_lion'], gold: [], fx: [] };
    s.progress.adminCosmetics = adminGrantAll();
    s.ship.look = { ...s.ship.look, fig: 'crowned_reaper', figGold: true, fx: 'storm_lightning' };
    const r = migrateSave(JSON.parse(JSON.stringify(s)), '4.9.8c-7');
    if (!r.ok) throw new Error(r.error);
    expect(r.data.ship.cosmetics).toEqual({ figs: ['storm_lion'], gold: [], fx: [] });
    expect(r.data.progress.adminCosmetics).toEqual(adminGrantAll());
    expect(r.data.ship.look).toMatchObject({ fig: 'crowned_reaper', figGold: true, fx: 'storm_lightning' });
    // nach dem Zurücksetzen (Feld fehlt) ist nur noch das Verdiente gültig
    delete s.progress.adminCosmetics;
    const r2 = migrateSave(JSON.parse(JSON.stringify(s)), '4.9.8c-7');
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.data.progress.adminCosmetics).toBeUndefined();
    expect(r2.data.ship.look.fig).toBeUndefined();
    expect(r2.data.ship.look.fx).toBeUndefined();
    // ein leeres Admin-Feld wird beim Laden entfernt
    s.progress.adminCosmetics = { figs: [], gold: [], fx: [] };
    const r3 = migrateSave(JSON.parse(JSON.stringify(s)), '4.9.8c-7');
    if (!r3.ok) throw new Error(r3.error);
    expect('adminCosmetics' in r3.data.progress).toBe(false);
  });
});

describe('Admin-Schiffe: Klassen und Ausbaustufen', () => {
  it('sieben Klassen in Spielstand-Reihenfolge (Schaluppe … Leviathan)', () => {
    expect(ADMIN_SHIP_CLASSES).toHaveLength(7);
    expect(ADMIN_SHIP_CLASSES.map((c) => c.tier)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(ADMIN_SHIP_CLASSES.map((c) => c.id)).toEqual(SHIP_CLASSES.map((c) => c.id));
    expect(ADMIN_SHIP_CLASSES[0].id).toBe('schaluppe');
    expect(ADMIN_SHIP_CLASSES[6].id).toBe('leviathan');
  });

  it('Schnellwahl 1/1/1 … 5/5/5 über die Stufen-Regel des Spiels', () => {
    expect(ADMIN_EVO_PRESETS.map((p) => p.label)).toEqual(['1/1/1', '2/2/2', '3/3/3', '4/4/4', '5/5/5']);
    ADMIN_EVO_PRESETS.forEach((p, i) => {
      expect(p.evo).toEqual(evolutionOfTier(i + 1));
      expect(evoLabel(p.evo)).toBe(p.label);
    });
  });

  it('je Zweig einzeln (Rumpf, Segel, Kanonen 1 – 5): nur der gewählte Zweig ändert sich, Werte bleiben in 1 … 5', () => {
    const e = starterEvolution();
    const h = withBranch(e, 'hull', 5);
    expect(h).toEqual({ ...e, hullTier: 5 });
    expect(e.hullTier).not.toBe(5); // Eingabe unverändert
    expect(withBranch(e, 'sail', 1)).toEqual({ ...e, sailTier: 1 });
    expect(withBranch(e, 'cannon', 4)).toEqual({ ...e, cannonTier: 4 });
    expect(withBranch(e, 'cannon', 99).cannonTier).toBe(5);
    expect(withBranch(e, 'sail', -3).sailTier).toBe(1);
    expect(evoLabel({ hullTier: 5, sailTier: 2, cannonTier: 4 })).toBe('5/2/4');
  });

  it('Tag 12 Uhr, Nacht Mitternacht, Orkan 24 Spielstunden', () => {
    expect(ADMIN_TIME).toEqual({ tag: 12, nacht: 0 });
    expect(ADMIN_ORKAN_HOURS).toBe(24);
  });
});

describe('Erzwungenes Wetter (Admin: 24-h-Orkan)', () => {
  const focus = new Vector3();
  const mk = () => { const w = new Weather(new Scene()); w.auto = false; return w; };

  it('gilt für die gewählte Zeit, landet nie im Spielstand und gibt danach das vorige Wetter zurück', () => {
    const w = mk();
    w.setWeather('regen', true);
    w.force('orkan', 10, true);
    expect(w.target).toBe('orkan');
    expect(w.forcedSeconds).toBe(10);
    expect(w.savedTarget).toBe('regen');
    for (let i = 0; i < 9 * 60; i++) w.update(1 / 60, focus);
    expect(w.target).toBe('orkan');
    for (let i = 0; i < 2 * 60; i++) w.update(1 / 60, focus);
    expect(w.forcedSeconds).toBe(0);
    expect(w.target).toBe('regen');
    expect(w.savedTarget).toBe('regen');
  });

  it('Wetterwünsche während des Orkans warten (letzter Wunsch gilt danach); force mit 0 Sekunden beendet sofort', () => {
    const w = mk();
    w.force('orkan', 100, true);
    w.setWeather('nebel');
    expect(w.target).toBe('orkan');
    expect(w.savedTarget).toBe('nebel');
    w.force('orkan', 0);
    expect(w.target).toBe('nebel');
    expect(w.forcedSeconds).toBe(0);
    // ohne erzwungenes Wetter ändert force(…, 0) nichts
    w.force('klar', 0);
    expect(w.target).toBe('nebel');
  });

  it('die Umgebung speichert das eingestellte Wetter (nicht den Orkan); das Spiel rechnet 24 Spielstunden über die Tageslänge in Sekunden um', () => {
    expect(read('src/world/environment.ts')).toMatch(/weather: this\.weather\.savedTarget/);
    const game = read('src/core/game.ts');
    expect(game).toMatch(/\(ADMIN_ORKAN_HOURS \* DAY_MINUTES \* 60\) \/ 24/);
    expect(game).toMatch(/weather\.force\('orkan', secs, true\)/);
  });
});

describe('Admin-Menü im Spiel', () => {
  it('Pausenmenü → „Update 6.0 Master-Admin“ → „Schiffe & Kosmetik“ mit allen Knöpfen, deutsch beschriftet', () => {
    // 6.0: die Seite ist ein Bereich des Master-Admins (ui/masterAdmin.ts); jeder Knopf wird in tests/masterAdmin600.test.ts gedrückt
    const pause = read('src/ui/menus.ts'), menus = read('src/ui/masterAdmin.ts');
    expect(pause).toMatch(/btn\('Update 6\.0 Master-Admin', 'admin'/);
    expect(pause).toMatch(/showMasterAdmin\(/);
    expect(menus).toContain("'Schiffe & Kosmetik'");
    for (const label of ['Alles freischalten', 'Admin-Freischaltungen zurücksetzen', 'Tag', 'Nacht', '24-h-Orkan', 'Schadens-Test (Lecks)', 'Rumpf', 'Segel', 'Kanonen', 'Galionsfigur', 'Schiffs-Effekt']) {
      expect(menus, label).toContain(label);
    }
  });

  it('das Spiel schaltet über die richtigen Wege: Admin-Gaben in progress.adminCosmetics, Klasse/Ausbau nur für die Sitzung', () => {
    const game = read('src/core/game.ts');
    expect(game).toMatch(/progress\.adminCosmetics = adminGrantAll\(\)/);
    expect(game).toMatch(/delete s\.progress\.adminCosmetics/);
    expect(game).toMatch(/adminEvo \?\? EVO_QA\.evo \?\? evolutionOf/);
    expect(game).toMatch(/adminSetShip\(tier: number\)/);
    expect(game).toMatch(/adminLeaks\(\)/);
    expect(read('src/world/seaWorld.ts')).toMatch(/adminLeaks\(n = 2, level = 2\)/);
  });
});

describe('Kein Rest der alten Crew', () => {
  it('gelöschte Module sind weg', () => {
    for (const f of [
      'src/data/crew.ts', 'src/core/crewRoster.ts', 'src/data/crewTiers.ts', 'src/world/crewAboard.ts', 'src/entities/ally.ts',
      'src/combat/officerAssists.ts', 'src/world/officerAssistDirector.ts',
    ]) expect(existsSync(join(ROOT, f)), f).toBe(false);
  });

  it('keine Crew-Kennungen mehr im Quelltext (Assists, Befehle, Crew an Bord, Anheuern, Befehlstafel)', () => {
    const banned = [
      /\bassist[123]\b/, /officerAssist/i, /\bCrewAboard\b/, /crewAboard/, /setCrewLine/, /crewRoster/, /from '[./]*\/?data\/crew'/, /crewTiers/,
      /\bcmdSturm\b|\bcmdFollow\b|\bcmdHold\b/, /hireCrew/, /orderTroops/, /syncTroops/, /offerHire|crewHired/, /COMMAND_ACTIONS|commandOnKey/,
      /refillCrew|requestCrewRefill/, /assistHit/,
    ];
    const hits: string[] = [];
    for (const f of srcFiles()) {
      const s = read(f);
      for (const re of banned) if (re.test(s)) hits.push(`${f}: ${re}`);
    }
    expect(hits).toEqual([]);
  });

  it('das HUD zeigt keinen Sold und keine alte Befehlstafel mehr (seit 5.0a: Crew- & Moral-Widget und Befehle F1 – F4)', () => {
    const hud = read('src/ui/hud.ts');
    expect(hud).not.toMatch(/\bSold\b/);
    expect(hud).not.toMatch(/Sturmangriff|Position halten/);
    expect(hud).toMatch(/setCrewOrders/);
    expect(read('src/core/game.ts')).not.toMatch(/Offiziere [^\n]*· Sold/);
    for (const f of ['src/ui/fighterHud.ts', 'src/ui/touchControls.ts', 'src/data/touchLayout.ts']) expect(read(f), f).not.toMatch(/assist|Offizier/i);
  });

  it('der Spielstand behält die Form `crew` (alte Stände laden), neue Spiele tragen sie leer', () => {
    const s = createSave('Neu', 'pirat', '4.9.8c-7');
    expect(s.crew.hired).toEqual([]);
    expect(Array.isArray(s.crew.party)).toBe(true);
    expect(s.crew.loyalty).toEqual({});
  });
});
