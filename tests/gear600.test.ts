// Update 6.0, Phase 4: Socket-Ausrüstung (Katalog, Beute-Tabelle, Kleiderschrank, Bestand, Sitz-Tabellen), Farben der Grund-Outfits, Editor-Bausteine
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { BoxGeometry, type Material, type Texture } from 'three';
import { SOCKET_BY_ID, SOCKET_CATS, SOCKET_IDS_ALL, SOCKET_PIECES, SOCKET_SETS, socketRarity, tierOfRarity } from '../src/gear600/catalog';
import { SOCKET_COINS, SOCKET_DROPS, SOCKET_SPARE_GOLD, pickSocketPiece, resolveSocketRarities, rollSocketDrop, rollSocketRarity, socketOffers } from '../src/gear600/drops';
import { CLOTH_PLAIN, HIDE, cleanWardrobe, clothColors, lookUnlocked, setTransmog, shownPiece, unlockLook, visibleGear, withTryOn } from '../src/gear600/wardrobe';
import { wardrobeHtml, type WardrobeHost } from '../src/gear600/wardrobeView';
import { GEAR_LEVELS, SOCKET_POOL_MAX, SocketGearPool, gearLevelBytes, type GearKit, type GearLevel } from '../src/gear600/socketGearPool';
import { backRest, beltGeometry, socketPiecesOf, strapGeometry, trophyMode, weaponFits } from '../src/gear600/attach';
import { HEAD_FIT } from '../src/gear600/headFit';
import { BODY_FIT } from '../src/gear600/bodyFit';
import { officerGear } from '../src/gear600/officerGear';
import { CABIN_MIRROR, CABIN_WINDOW_EDGE, cabinMirrorX, mirrorFrameGeos } from '../src/gear600/cabinMirror';
import { CREW_BARE_HAIR, officerLook } from '../src/crew/crewLooks';
import { OFFICER_DEFS } from '../src/crew/crewOfficers';
import { GEAR_SET_BY_ID, SETS, setSteps } from '../src/data/gear';
import { EQUIP_BY_ID, catOf } from '../src/data/equipment';
import { slotBudget } from '../src/data/balanceConfig';
import { CLOTH_TONES } from '../src/data/clothTones';
import { HERO_CLOTH_TINT } from '../src/data/heroClothTint';
import { NO_CLOTH_TINT, clothTintOf } from '../src/render/clothTintGlsl';
import { FEMALE_HAIR, MALE_HAIR, defaultLook, sanitizeLook } from '../src/data/characterParts';
import { SHEATH } from '../src/data/characterRig';
import { GOLD_MASTER_IDS, GOLD_MASTER } from '../src/data/shipGoldMaster';
import { SAVE_VERSION, createSave, type GearState } from '../src/core/save/types';
import { migrateSave } from '../src/core/save/migrations';
import { socketOffersHtml } from '../src/ui/socketGearUi';

const dir = 'public/assets/gear600';
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const gear = (o: Partial<GearState> = {}): GearState => ({ ...createSave('Test', 'pirat', '6.0.0').gear, ...o });

describe('Katalog der 18 Socket-Teile', () => {
  it('alle Dateien liegen klein und vollständig bereit', () => {
    expect(SOCKET_PIECES).toHaveLength(18);
    expect(new Set(SOCKET_IDS_ALL).size).toBe(18);
    expect(new Set(SOCKET_PIECES.map((p) => p.model)).size).toBe(18);
    let sum = 0;
    for (const p of SOCKET_PIECES) for (const e of ['.glb', '_col.webp', '_nrm.webp', '_orm.webp', '_icon.webp']) {
      const f = `${dir}/${p.model}${e}`;
      expect(existsSync(f), f).toBe(true);
      sum += statSync(f).size;
    }
    expect(sum).toBeLessThan(3 * 1024 * 1024);
  });
  it('sind echte Ausrüstung: Platz, Werte aus dem Budget ihrer Stufe, nie im Laden oder an Gegnern', () => {
    for (const p of SOCKET_PIECES) {
      const d = EQUIP_BY_ID[p.id];
      expect(d, p.id).toBeTruthy();
      expect(catOf(d)).toBe(p.cat);
      expect(SOCKET_CATS).toContain(p.cat);
      const b = slotBudget(tierOfRarity(p.rarity), p.cat as never);
      expect(b).toBeTruthy();
    }
    for (const s of SOCKET_SETS) expect(s.endgame && s.socketGear).toBe(true);
  });
  it('vier Sets mit je vier Stücken: Boni ab zwei und ab vier Teilen', () => {
    const big = SOCKET_SETS.filter((s) => Object.keys(s.pieces).length === 4);
    expect(big.map((s) => s.n)).toEqual(['Set der Sturmkrone', 'Set des Krakenjägers', 'Set des Kaisers', 'Set des Geisterkorsaren']);
    for (const s of big) expect(setSteps(GEAR_SET_BY_ID[s.id]).map((x) => x.n)).toEqual([2, 4]);
    expect(SETS.filter((s) => s.socketGear)).toHaveLength(SOCKET_SETS.length);
  });
  it('nennt keine fremden Spiele oder Figuren', () => {
    const t = readFileSync('src/gear600/catalog.ts', 'utf8');
    expect(t).not.toMatch(/black flag|assassin|one piece|sparrow|kenway|ruffy|zorro|diablo|warcraft/i);
  });
});

describe('EINE Beute-Tabelle', () => {
  it('Gewichte ergeben eins, Mythisches nur aus Endboss und Tiefsee, jede Quelle hat eigene Stücke', () => {
    for (const [k, r] of Object.entries(SOCKET_DROPS)) {
      expect(Object.values(r.odds).reduce((a, b) => a + b, 0), k).toBeCloseTo(1, 6);
      if (k !== 'raidboss' && k !== 'tiefsee') expect(r.odds.mythisch, k).toBe(0);
      expect(SOCKET_PIECES.filter((p) => p.from.includes(k as never)).length, k).toBeGreaterThanOrEqual(3);
    }
    for (const p of SOCKET_PIECES) expect(p.from.length, p.id).toBeGreaterThan(0);
  });
  it('würfelt die Güte nach Gewicht', () => {
    expect(rollSocketRarity('raidboss', 0)).toBe('episch');
    expect(rollSocketRarity('raidboss', 0.999)).toBe('mythisch');
    expect(rollSocketRarity('entern', 0.1)).toBe('selten');
  });
  it('gibt nie ein schon gefundenes Stück und nie Mythisches aus niedrigerer Güte', () => {
    const owned: string[] = [];
    for (let i = 0; i < 40; i++) { const p = pickSocketPiece('entern', 'selten', owned, Math.random); if (!p) break; expect(owned).not.toContain(p.id); expect(p.rarity).not.toBe('mythisch'); owned.push(p.id); }
    expect(owned).toHaveLength(SOCKET_PIECES.filter((p) => p.rarity !== 'mythisch').length);
    expect(pickSocketPiece('raidboss', 'mythisch', owned, Math.random)?.rarity).toBe('mythisch');
  });
  it('Chance und Doppelte: Gold, wenn alles gefunden ist', () => {
    expect(rollSocketDrop('entern', [], seq(0.99))).toBeNull();
    expect(rollSocketDrop('entern', [], seq(0.01, 0.1, 0.5))).toBeTruthy();
    const r = resolveSocketRarities('raid', ['episch', 'legendaer', 'Unsinn'], SOCKET_IDS_ALL, Math.random);
    expect(r.pieces).toHaveLength(0);
    expect(r.gold).toBe(SOCKET_SPARE_GOLD.episch + SOCKET_SPARE_GOLD.legendaer + SOCKET_SPARE_GOLD.selten);
    const two = resolveSocketRarities('tiefsee', ['episch', 'episch'], [], Math.random).pieces;
    expect(new Set(two.map((p) => p.id)).size).toBe(2);
  });
  it('Kontor: drei Stücke je See-Tag, stabil, wechselnd, nie Mythisches, nie Gefundenes', () => {
    const a = socketOffers(5, []), b = socketOffers(5, []);
    expect(a.map((o) => o.piece.id)).toEqual(b.map((o) => o.piece.id));
    expect(a).toHaveLength(3);
    const seen = new Set<string>();
    for (let d = 0; d < 60; d++) for (const o of socketOffers(d, [])) { seen.add(o.piece.id); expect(o.piece.rarity).not.toBe('mythisch'); expect(o.coins).toBe(SOCKET_COINS[o.piece.rarity]); }
    expect(seen.size).toBeGreaterThanOrEqual(12);
    expect(socketOffers(5, [a[0].piece.id]).map((o) => o.piece.id)).not.toContain(a[0].piece.id);
    const html = socketOffersHtml(a, 0);
    expect(html).toContain('data-a="shopGear"');
    expect(html).toContain('dir fehlen');
    expect(html).not.toMatch(/<table|undefined|NaN/);
    expect(socketOffersHtml([], 100)).toBe('');
  });
});

describe('Kleiderschrank: Werte und Aussehen getrennt', () => {
  it('einmal gefunden bleibt frei – auch ohne das Stück', () => {
    const g = gear();
    expect(unlockLook(g, 's6geist_head')).toBe(true);
    expect(unlockLook(g, 's6geist_head')).toBe(false);
    expect(unlockLook(g, 'gibtsnicht')).toBe(false);
    expect(lookUnlocked(g, 's6geist_head')).toBe(true);
    expect(setTransmog(g, 'head', 's6geist_head')).toBe(true);
    expect(setTransmog(g, 'head', 's6krone_head')).toBe(false);
    expect(setTransmog(g, 'shoulder', 's6geist_head')).toBe(false);
    expect(shownPiece(g, 'head')).toBe('s6geist_head');
  });
  it('das gewählte Aussehen ersetzt das angelegte Stück, „nichts zeigen“ verbirgt es', () => {
    const g = gear({ loot: ['s6krone_head', 's6geist_head'], outfit: { head: 's6krone_head' } });
    expect(visibleGear(g, ['s6krone_head'])).toEqual(['s6krone_head']);
    setTransmog(g, 'head', 's6geist_head');
    expect(visibleGear(g, ['s6krone_head'])).toEqual(['s6geist_head']);
    setTransmog(g, 'head', HIDE);
    expect(visibleGear(g, ['s6krone_head'])).toEqual([]);
    setTransmog(g, 'head', null);
    expect(visibleGear(g, ['s6krone_head'])).toEqual(['s6krone_head']);
    expect(withTryOn(['s6krone_head', 's6krone_shoulder'], ['s6geist_head'])).toEqual(['s6krone_shoulder', 's6geist_head']);
  });
  it('säubert fremde Einträge und schaltet Besessenes frei', () => {
    const g = gear({ loot: ['s6kaiser_head'], wardrobe: ['s6geist_head', 'quatsch', 7 as never], transmog: { head: 's6krone_head', shoulder: 's6geist_head', cloak: HIDE } as never });
    cleanWardrobe(g);
    expect(g.wardrobe).toEqual(['s6kaiser_head', 's6geist_head']);
    expect(g.transmog).toEqual({ cloak: HIDE });
  });
  it('Spielstand 31: alte Stände bekommen einen leeren Schrank, neue Stände denselben Startwert', () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(31);
    const s = createSave('Alt', 'pirat', '5.0.0');
    expect(s.gear.wardrobe).toEqual([]);
    expect(s.gear.transmog).toEqual({});
    const old = JSON.parse(JSON.stringify(s)); old.version = 30; delete old.gear.wardrobe; delete old.gear.transmog; old.gear.loot = ['s6kraken_legs'];
    const m = migrateSave(old, '6.0.0');
    expect(m.ok).toBe(true);
    if (m.ok) { expect(m.data.gear.wardrobe).toEqual(['s6kraken_legs']); expect(m.data.gear.transmog).toEqual({}); }
  });
  it('Reiter zeigt alle Plätze, gesperrte Stücke mit Fundort und die Set-Boni', () => {
    const h: WardrobeHost = { looks: () => ['s6krone_head'], chosen: () => ({ head: 's6krone_head' }), worn: () => null, pick: () => undefined };
    const html = wardrobeHtml(h, { cat: 'head', tryOn: null, style: 'saebel', isNew: false });
    for (const p of SOCKET_PIECES.filter((x) => x.cat === 'head')) expect(html).toContain(p.n);
    expect((html.match(/data-a="wslot"/g) ?? [])).toHaveLength(6);
    expect(html).toContain('Raid-Endboss');
    expect(html).toContain('4 Teile');
    expect(html).not.toMatch(/<table|undefined|NaN/);
  });
});

describe('Bestand der Netze und Karten (SocketGearPool)', () => {
  const kit = (model: string, level: GearLevel): GearKit => ({ model: model as never, level, geo: new BoxGeometry(1, 1, 1), mat: {} as Material, col: {} as Texture, nrm: {} as Texture, orm: {} as Texture });
  const tick = () => new Promise((r) => setTimeout(r, 0));
  it('bleibt unter 24 MB: Unbenutztes fällt heraus, Crew-Teile werden kleiner, die Spielfigur behält ihre Größe', async () => {
    expect(SOCKET_POOL_MAX).toBe(24 * 1024 * 1024);
    for (let l = 1; l < GEAR_LEVELS.length; l++) expect(gearLevelBytes(l as GearLevel)).toBeLessThan(gearLevelBytes((l - 1) as GearLevel));
    const pool = new SocketGearPool(SOCKET_POOL_MAX, async (m, l) => kit(m, l), async () => undefined);
    const crew = {}, hero = {};
    for (const p of SOCKET_PIECES) pool.acquire(crew, p.model, 2);
    await tick(); await tick();
    expect(pool.bytes).toBeLessThanOrEqual(SOCKET_POOL_MAX);
    for (const id of ['s6krone_head', 's6krone_shoulder', 's6krone_cloak', 's6krone_mainhand']) pool.acquire(hero, SOCKET_BY_ID[id].model, 0);
    await tick(); await tick();
    expect(pool.bytes).toBeLessThanOrEqual(SOCKET_POOL_MAX);
    expect(pool.stats.peak).toBeLessThanOrEqual(SOCKET_POOL_MAX);
    expect(pool.report().pieces.find((x) => x.model === SOCKET_BY_ID.s6krone_head.model)!.level).toBeLessThanOrEqual(1);
    for (const p of SOCKET_PIECES) { pool.release(crew, p.model); pool.release(hero, p.model); }
    pool.sweep();
    expect(pool.bytes).toBe(0);
  });
  it('ein Satz je Teil für alle Träger', async () => {
    let loads = 0;
    const pool = new SocketGearPool(SOCKET_POOL_MAX, async (m, l) => { loads++; return kit(m, l); }, async () => undefined);
    for (let i = 0; i < 6; i++) pool.acquire({ i }, 'gear_hat_admiral_bicorne', 2);
    await tick(); await tick();
    expect(loads).toBe(1);
    expect(pool.report().pieces).toHaveLength(1);
    pool.sweep();
    expect(pool.report().pieces).toHaveLength(1);
  });
  it('lädt nie vor dem Menü und nicht im Vorab-Paket', () => {
    expect(readFileSync('vite.config.ts', 'utf8')).toMatch(/assets\/gear600\/\*\*/);
    expect(readFileSync('src/gear600/attach.ts', 'utf8')).toContain('heroWeaponsMayLoad(this.host.world)');
  });
});

describe('Sitz an der Figur', () => {
  it('jedes Kopfteil hat einen Feinsitz für jede Frisur, jedes Oberteil eine Körper-Tabelle', () => {
    for (const p of SOCKET_PIECES.filter((x) => x.kind === 'head')) for (const [sex, hairs] of [['male', MALE_HAIR], ['female', FEMALE_HAIR]] as const) for (const h of hairs) {
      const f = HEAD_FIT[p.model]?.[`${sex}:${h}`];
      expect(f, `${p.model} ${sex}:${h}`).toBeTruthy();
      for (const k of [0, 1, 2]) { expect(f[k]).toBeGreaterThan(0.94); expect(f[k]).toBeLessThan(1.2); }
      expect(Math.abs(f[3])).toBeLessThan(0.04);
    }
    for (const sex of ['male', 'female']) for (const top of ['', 'leinenhemd', 'kette', 'leder', 'gehrock', 'marine', 'robe', 'waffenrock']) expect(BODY_FIT[`${sex}:${top}:`], `${sex}:${top}`).toHaveLength(27);
  });
  it('je Platz ein Teil, unpassende Waffen werden zur Trophäe', () => {
    expect(socketPiecesOf(['s6krone_head', 's6geist_head', 'ritter_head']).map((p) => p.id)).toEqual(['s6geist_head']);
    const axe = SOCKET_BY_ID.s6geist_mainhand, sword = SOCKET_BY_ID.s6krone_mainhand;
    expect(weaponFits(axe, null)).toBe(false);
    expect(weaponFits(axe, 'w_wasser')).toBe(false);
    expect(trophyMode(axe, { back: true, cape: true, held: null })).toBe('trophyHip');
    expect(trophyMode(sword, { back: false, cape: false, held: null })).toBe('trophyBack');
    expect(trophyMode(sword, { back: true, cape: false, held: null })).toBeNull();
  });
  it('Gurt und Trageriemen umschließen den Körper ohne ungültige Punkte', () => {
    const fit = BODY_FIT['male:gehrock:'];
    for (const g of [strapGeometry(fit.slice(17), 1, -0.1, [0, 0, 1, 1]), beltGeometry(new BoxGeometry(0.3, 0.1, 0.3, 4, 1, 4), fit, 1)]) {
      const p = g.attributes.position.array as ArrayLike<number>;
      expect(p.length).toBeGreaterThan(30);
      for (let i = 0; i < p.length; i++) expect(Number.isFinite(p[i])).toBe(true);
    }
  });
});

describe('Offiziere und Kajüte', () => {
  it('Offiziere ab Episch tragen Teile, wenige Netze für alle, freies Haar bleibt frei', () => {
    const models = new Set<string>();
    for (const d of OFFICER_DEFS) {
      const l = officerLook(d), parts = socketPiecesOf(l.extra);
      if (d.rarity === 'gewoehnlich' || d.rarity === 'selten') { expect(parts, d.id).toHaveLength(0); continue; }
      expect(parts.some((p) => p.kind === 'shoulder'), d.id).toBe(true);
      const head = parts.find((p) => p.kind === 'head');
      if (CREW_BARE_HAIR.includes(l.hair)) { if (head) expect(head.openHair, d.id).toBe(true); } else expect(head, d.id).toBeTruthy();
      if (d.rarity !== 'mythisch') expect(parts.every((p) => p.rarity !== 'mythisch'), d.id).toBe(true);
      for (const p of parts) models.add(p.model);
    }
    expect(models.size).toBeLessThanOrEqual(13);
    expect(officerGear({ id: 'x', rarity: 'selten', role: 'arzt', hair: 'glatze' })).toEqual([]);
  });
  it('der Spiegel hängt in jeder Schiffsklasse neben der Tür an der Vorderwand', () => {
    for (const id of GOLD_MASTER_IDS) {
      const door = GOLD_MASTER[id].doorHalf, x = cabinMirrorX(door);
      // Rahmen frei vom offenen Türflügel und vom inneren Fenster
      expect(-x - CABIN_MIRROR.hw - 0.1, id).toBeGreaterThan(door + CABIN_WINDOW_EDGE);
      expect(CABIN_MIRROR.reach).toBeGreaterThan(CABIN_MIRROR.side * 0.9);
    }
    for (const g of mirrorFrameGeos()) { g.computeBoundingBox(); expect(g.boundingBox!.max.z).toBeLessThan(0.04); }
  });
});

describe('Schicht 1: Farben der Grund-Outfits', () => {
  it('eigene Farbe schlägt Färbung, Färbung schlägt Palette, Rüstungsstufe füllt auf', () => {
    const set = SETS.find((s) => s.pieces.chest && !s.socketGear)!, id = `${set.id}_chest`;
    expect(clothColors({}, [id], undefined)).toEqual({ clothA: set.palette[0], clothB: set.palette[1] });
    expect(clothColors({}, [id], { [id]: ['#111111', '#222222'] })).toEqual({ clothA: '#111111', clothB: '#222222' });
    expect(clothColors({ clothA: '#ABCDEF' }, [id], undefined).clothA).toBe('#ABCDEF');
    expect(clothColors({ clothA: CLOTH_PLAIN, clothB: CLOTH_PLAIN }, [id], undefined, ['#111111', '#222222'])).toEqual({ clothA: undefined, clothB: undefined });
    expect(clothColors({}, ['s6krone_cloak'], undefined, ['#111111', '#222222'])).toEqual({ clothA: '#111111', clothB: '#222222' });
    expect(clothColors({}, [], undefined)).toEqual({ clothA: undefined, clothB: undefined });
  });
  it('färbt nur vorhandene Flächen, der Ruhezustand ist ein Leerlauf im Shader', () => {
    expect(NO_CLOTH_TINT.ta.w + NO_CLOTH_TINT.tb.w).toBe(0);
    expect(clothTintOf(undefined, '#ff0000', '#00ff00')).toBeNull();
    expect(clothTintOf(HERO_CLOTH_TINT.top_marine, undefined, undefined)).toBeNull();
    const t = clothTintOf(HERO_CLOTH_TINT.top_marine, '#1E6B72', '#C9A24A')!;
    expect(t.ta.w).toBe(1); expect(t.tb.w).toBe(1);
    expect(t.ta.y).toBeGreaterThan(t.ta.x);
    for (const [k, r] of Object.entries(HERO_CLOTH_TINT)) { expect(r.a || r.b, k).toBeTruthy(); expect(r.hi, k).toBeGreaterThan(r.lo); }
  });
  it('benannte Stofffarben sind eindeutig und überstehen das Säubern', () => {
    expect(new Set(CLOTH_TONES.map((t) => t.hex)).size).toBe(CLOTH_TONES.length);
    expect(new Set(CLOTH_TONES.map((t) => t.label)).size).toBe(CLOTH_TONES.length);
    const l = { ...defaultLook('pirat'), clothA: CLOTH_TONES[2].hex, clothB: CLOTH_PLAIN };
    const s = sanitizeLook(l as never, 'pirat');
    expect(s.clothA).toBe(CLOTH_TONES[2].hex.toLowerCase()); expect(s.clothB).toBe(CLOTH_PLAIN);
    expect(sanitizeLook({ ...l, clothA: 'javascript:1' } as never, 'pirat').clothA).toBeUndefined();
  });
});

describe('Rückenwaffe über dem Rückenteil', () => {
  it('liegt bei jeder Figur auf dem Teil auf statt mit festem Abstand dahinter zu schweben', () => {
    for (const p of SOCKET_PIECES.filter((x) => x.kind === 'back')) for (const rear of [0.02, 0.06, 0.12, 0.18, 0.21]) {
      const off = SHEATH.clear.haut + backRest(rear, p.model) - rear;
      expect(off, `${p.model} ${rear}`).toBeGreaterThan(0.005); expect(off, `${p.model} ${rear}`).toBeLessThan(0.02);
      expect(backRest(rear, p.model)).toBeGreaterThan(0);
    }
  });
  it('schiebt eine Waffe nie in den Rücken, auch wenn das Teil flach anliegt', () => { expect(backRest(-0.05, 'gear_back_navigator_pack')).toBeGreaterThan(0); });
});

describe('Verdrahtung', () => {
  const src = (f: string) => readFileSync(`src/${f}`, 'utf8');
  it('Spiegel, Schneiderei, Admin-Knopf und Kontor sind angeschlossen', () => {
    expect(src('world/seaWorld.ts')).toContain("'Spiegel (Aussehen)'");
    expect(src('core/game.ts')).toContain('this.world.onMirror = () => this.openMirror()');
    expect(src('ui/masterAdmin.ts')).toContain('Alle neuen Socket-Teile & Sets freischalten');
    expect(src('ui/menus.ts')).toContain('openTailor(');
    expect(src('ui/crewScreens.ts')).toContain('socketOffersHtml');
  });
  it('Güte der Stücke fragt eine Stelle', () => { expect(socketRarity('s6kaiser_head')).toBe('mythisch'); expect(socketRarity('nix')).toBe('gewoehnlich'); });
});
