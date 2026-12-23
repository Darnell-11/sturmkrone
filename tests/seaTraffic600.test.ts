// Update 6.0: Verkehr und Seedrama – Konvois mit zwei Kauffahrern, Schatzwrack, Geisterschiff, Havarist im Sturm, Piratenjäger, Durchbruch einer
// Blockade, Trümmer und Überlebende nach Schlachten, Schlachtenlärm am Horizont. Alles deterministisch, ohne Szene.
import { describe, expect, it } from 'vitest';
import { REGIONS, ISLAND_REACH } from '../src/data/regions';
import { profileOf } from '../src/data/economy';
import { AFTERMATH, CONVOY, DIRECTOR, GHOST, JAEGER, STORM_RESCUE, WORLD_EVENT_DEFS, WRECK, blockadeHulk, HULK_R } from '../src/data/seaEvents';
import { WorldEventDirector, cleanWorldEvents, type DirectorIsland, type DirectorNotice } from '../src/world/worldEventDirector';
import { TradeConvoySystem, convoyPurse, freighterCount, unitsLeft, type ConvoySite } from '../src/world/tradeConvoys';
import { FAR_BATTLE, FarBattle, thunderVol, type FarSite } from '../src/world/farBattle';
import { PLUMES, type PlumeDef } from '../src/world/smoke';
import { GLYPH } from '../src/ui/map/glyphs';
import { rankOf } from '../src/ui/map/compassLayout';

const ALL = REGIONS.flatMap((r) => r.islands);
const ISLANDS: DirectorIsland[] = ALL.map((i) => ({
  id: i.id, name: i.name, x: i.x, z: i.z, r: i.r, ring: i.ring ?? 1, kind: i.kind, factionId: i.factionId ?? null, uncharted: !!i.uncharted,
  harbor: i.kind === 'harbor' || i.kind === 'town', blackMarket: !!profileOf(i).blackMarket,
}));
const SITES: ConvoySite[] = ALL.filter((i) => (i.kind === 'harbor' || i.kind === 'town') && !i.uncharted && (i.ring ?? 1) <= 3).map((i) => ({
  id: i.id, name: i.name, x: i.x, z: i.z, r: i.r, ring: i.ring ?? 1, dangerTier: i.dangerTier ?? 1, factionId: i.factionId ?? null, profile: profileOf(i),
}));
const HOME = [{ x: -42, z: -44 }];
const rng = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const dirOf = (seed = 5, glow = true) => { const night = { on: glow }; return { night, d: new WorldEventDirector({ islands: ISLANDS, sites: SITES, glowNight: () => night.on }, null, seed) }; };
/** Leeres Meer: kein Nachrücken, damit nur das geprüfte Ereignis läuft */
const still = (d: WorldEventDirector) => { d.state.nextSpawnAt = 1e9; d.state.nextConvoyAt = 1e9; };
const run = (d: WorldEventDirector, s: number, P = HOME) => { const out: DirectorNotice[] = []; for (let t = 0; t < s; t++) { d.update(1, P); out.push(...d.drain()); } return out; };

describe('Handelskonvois mit bis zu zwei Kauffahrern', () => {
  const sys = new TradeConvoySystem(SITES, ISLANDS), rnd = rng(77);
  const make = (tier: number) => { for (let i = 0; i < 400; i++) { const c = sys.create(`c${tier}${i}`, 0, rnd); if (c && c.dangerTier === tier) { c.threatAt = -1; c.threatDone = true; return c; } } throw new Error('kein Konvoi'); };

  it('1–2 Kauffahrer, 1–2 Geleitschiffe, Ladung für jeden, in Formation ohne Überlappung', () => {
    for (const t of [2, 3]) {
      const c = make(t);
      expect(freighterCount(c)).toBe(CONVOY.freighters[t - 1]);
      sys.step(c, 5, rnd);
      const s = c.ships;
      for (let i = 0; i < s.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(s[i].x - s[j].x, s[i].z - s[j].z), `${s[i].id}/${s[j].id}`).toBeGreaterThan(30);
    }
  });

  it('jeder Kauffahrer wird einzeln abgerechnet; der Rest der Ladung kommt an', () => {
    const c = make(2), full = c.units, [a, b] = c.ships.filter((s) => s.role === 'frachter');
    a.down = true; a.byPlayer = true; a.boarded = true;
    const n = sys.step(c, 1, rnd)!;
    expect(n.type).toBe('convoyPlundered');
    if (n.type === 'convoyPlundered') { expect(n.last).toBe(false); expect(n.byPlayer).toBe(true); expect(n.units).toBe(Math.round(full / 2)); }
    expect(c.status).toBe('unterwegs');
    expect(unitsLeft(c)).toBe(Math.round(full / 2));
    expect(sys.step(c, 1, rnd)).toBeNull();
    b.down = true;
    const m = sys.step(c, 1, rnd)!;
    if (m.type === 'convoyPlundered') { expect(m.last).toBe(true); expect(m.byPlayer).toBe(false); }
    expect(c.status).toBe('verloren');
    expect(unitsLeft(c)).toBe(0);
  });

  it('beide zugleich verloren: zwei Abrechnungen, keine geht verloren', () => {
    const c = make(3), fr = c.ships.filter((s) => s.role === 'frachter');
    for (const f of fr) { f.down = true; f.byPlayer = true; }
    const got = [sys.step(c, 1, rnd), sys.step(c, 1, rnd), sys.step(c, 1, rnd)].filter((n) => n?.type === 'convoyPlundered');
    expect(got).toHaveLength(2);
    expect(c.status).toBe('gepluendert');
  });

  it('lohnt sich: Kasse wächst mit der Gefahr, geentert deutlich mehr als versenkt', () => {
    for (let t = 1; t <= 5; t++) { const c = { dangerTier: t as 1 }; expect(convoyPurse(c, true)).toBe(CONVOY.purse * t); expect(convoyPurse(c, false)).toBeLessThan(convoyPurse(c, true) * 0.6); }
  });
});

describe('Seedrama', () => {
  it('Schatzwrack: nur wer längsseits arbeitet, hebt die Truhe – genau einmal; vor den Augen verschwindet es nicht', () => {
    const { d } = dirOf(); still(d);
    const ev = d.create('schatzwrack', HOME)!;
    d.state.events.push(ev);
    expect(Math.hypot(ev.x - HOME[0].x, ev.z - HOME[0].z)).toBeGreaterThanOrEqual(DIRECTOR.spawnMin);
    for (const c of ev.crates!) expect(Math.hypot(c.x - ev.x, c.z - ev.z)).toBeGreaterThan(WRECK.reefR + 10);
    const at = [{ x: ev.x + 40, z: ev.z }];
    let done = 0;
    for (let t = 0; t < WRECK.time * 3; t++) { d.workOn(ev.id, 1); d.update(1, at); for (const n of d.drain()) if (n.type === 'salvaged') done++; }
    expect(done).toBe(1); expect(ev.claimed).toBe(true); expect(ev.phase).not.toBe('beendet');
    ev.expiresAt = 0; run(d, 5, at);
    expect(ev.phase).not.toBe('beendet');
    run(d, 40);
    expect(ev.phase).toBe('beendet'); expect(ev.outcome).toBe('geborgen');
  });

  it('jede Leucht-Nacht hat ihr Geisterschiff in Fahrweite, aber nie näher als erlaubt', () => {
    let near = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { d, night } = dirOf(seed * 13, false);
      run(d, 1500);
      night.on = true;
      const got = run(d, 420).filter((n) => n.type === 'eventStart' && n.event.kind === 'geisterschiff');
      expect(got.length, `Startwert ${seed}`).toBe(1);
      const e = (got[0] as { event: { x: number; z: number } }).event, q = Math.hypot(e.x - HOME[0].x, e.z - HOME[0].z);
      expect(q).toBeGreaterThan(DIRECTOR.spawnMin - 80);
      if (q < DIRECTOR.spawnMax + 300) near++;
    }
    expect(near).toBeGreaterThanOrEqual(10);
  });

  it('Geisterschiff: nur in Leucht-Nächten, vergeht im Morgengrauen, aber nie mitten im Gefecht', () => {
    const day = dirOf(9, false);
    expect(run(day.d, 2400).some((n) => n.type === 'eventStart' && n.event.kind === 'geisterschiff')).toBe(false);
    const { d, night } = dirOf(9); still(d);
    const ev = d.create('geisterschiff', HOME)!;
    d.state.events.push(ev);
    expect(ev.ships[0].role).toBe('geist');
    const x0 = ev.x, z0 = ev.z;
    run(d, 60);
    expect(Math.hypot(ev.x - x0, ev.z - z0)).toBeGreaterThan(GHOST.speed * 30);
    d.engage(ev.id, 10); night.on = false;
    run(d, 5);
    expect(ev.phase).toBe('gefecht');
    run(d, 10);
    expect(ev.outcome).toBe('abgelaufen'); expect(ev.byPlayer).toBe(false);
  });

  it('Havarist: treibt nur im Gewitter; Hilfe rettet ihn, ohne Hilfe sinkt er und hinterlässt Trümmer', () => {
    const { d } = dirOf(3); still(d);
    d.state.cells = [];
    expect(d.create('sturmbergung', HOME)).toBeNull();
    d.state.cells.push({ id: 'g', kind: 'gewitter', x: 2600, z: 1200, r: 620, vx: 0, vz: 0, age: 0, life: 900 });
    let ev = null as ReturnType<typeof d.create>;
    for (let i = 0; i < 20 && !ev; i++) ev = d.create('sturmbergung', HOME);
    expect(ev).toBeTruthy();
    d.state.events.push(ev!);
    expect(ev!.ships[0].hull).toBeCloseTo(STORM_RESCUE.hull, 5);
    expect(Math.hypot(ev!.x - 2600, ev!.z - 1200)).toBeLessThan(620);
    // zweiter Ablauf mit denselben Daten: niemand hilft
    const twin = new WorldEventDirector({ islands: ISLANDS, sites: SITES }, cleanWorldEvents(d.snapshot())!, 3);
    for (let t = 0; t < STORM_RESCUE.time + 2 && ev!.phase !== 'beendet'; t++) d.workOn(ev!.id, 1);
    expect(ev!.outcome).toBe('gerettet'); expect(ev!.byPlayer).toBe(true);
    const near = [{ x: ev!.x + 900, z: ev!.z }], lost = run(twin, 900, near);
    const end = lost.find((n) => n.type === 'eventEnd' && n.event.kind === 'sturmbergung');
    expect(end && end.type === 'eventEnd' && end.event.outcome).toBe('verloren');
    expect(lost.some((n) => n.type === 'eventStart' && n.event.battle && n.event.kind === 'treibgut')).toBe(true);
  });

  it('wer den Havaristen beschossen hat, kann ihn nicht mehr retten', () => {
    const { d } = dirOf(3); still(d);
    d.state.cells = [{ id: 'g', kind: 'gewitter', x: 2600, z: 1200, r: 620, vx: 0, vz: 0, age: 0, life: 900 }];
    let ev = null as ReturnType<typeof d.create>;
    for (let i = 0; i < 20 && !ev; i++) ev = d.create('sturmbergung', HOME);
    d.state.events.push(ev!);
    ev!.ships[0].byPlayer = true;
    for (let t = 0; t < 60; t++) d.workOn(ev!.id, 1);
    expect(ev!.phase).not.toBe('beendet');
  });

  it('Piratenjäger: zwei bis drei Schiffe fahren eine echte Strecke zwischen zwei Häfen ab und verschwinden am Ziel', () => {
    const { d } = dirOf(4); still(d);
    const ev = d.create('piratenjaeger', HOME)!;
    d.state.events.push(ev);
    expect(ev.ships.length).toBe(JAEGER.ships[ev.dangerTier - 1]);
    for (const s of ev.ships) expect(s.role).toBe('jaeger');
    const r = ev.route!;
    let len = 0;
    for (let k = 2; k < r.length; k += 2) { len += Math.hypot(r[k] - r[k - 2], r[k + 1] - r[k - 1]); for (const i of ISLANDS) expect(Math.hypot(r[k] - i.x, r[k + 1] - i.z)).toBeGreaterThan(i.r * ISLAND_REACH); }
    expect(len).toBeGreaterThan(JAEGER.minTrip * 0.8);
    run(d, Math.ceil(len / JAEGER.speed) + 30);
    expect(ev.phase).toBe('beendet'); expect(['entkommen', 'abgelaufen']).toContain(ev.outcome);
  });

  it('Blockade durchbrochen: Lohn genau einmal je Blockade', () => {
    const { d } = dirOf(6); still(d);
    const ev = d.create('blockade', HOME)!;
    d.state.events.push(ev);
    expect(d.runBlockade('ankerglueck')).toBeNull();
    expect(d.runBlockade(ev.islandId!)?.id).toBe(ev.id);
    expect(d.runBlockade(ev.islandId!)).toBeNull();
    // auch nach dem Laden nicht noch einmal
    const again = new WorldEventDirector({ islands: ISLANDS, sites: SITES }, cleanWorldEvents(d.snapshot())!, 6);
    expect(again.runBlockade(ev.islandId!)).toBeNull();
  });

  it('nach einer Schlacht: Trümmer und manchmal Überlebende, aber nie ein Meer voller Felder; sie belegen keinen Ereignis-Platz', () => {
    const { d } = dirOf(8); still(d);
    const base = { x: 3300, z: 2100 };
    const spot = { ...base };
    for (let k = 0; k < 200 && ISLANDS.some((i) => Math.hypot(i.x - spot.x, i.z - spot.z) < i.r * ISLAND_REACH + 700); k++) { spot.x = base.x + Math.sin(k) * k * 40; spot.z = base.z + Math.cos(k) * k * 40; }
    expect(d.aftermath(spot.x, spot.z, 'marine')).toBeTruthy();
    expect(d.aftermath(spot.x + 40, spot.z, 'marine')).toBeNull();
    for (let k = 1; k < 9; k++) d.aftermath(spot.x + Math.sin(k) * 400, spot.z + Math.cos(k) * 400, 'marine');
    const mine = d.active().filter((e) => e.battle);
    expect(mine.filter((e) => e.kind === 'treibgut').length).toBeLessThanOrEqual(AFTERMATH.maxFields);
    expect(mine.filter((e) => e.kind === 'schiffbruch').length).toBeLessThanOrEqual(AFTERMATH.maxRafts);
    for (const f of mine) if (f.kind === 'treibgut') expect(f.crates!.some((c) => c.kind === 'karte')).toBe(false); else expect(f.power).toBe('marine');
    // die normale Auffüllung läuft daneben weiter
    d.state.nextSpawnAt = 0; run(d, 120);
    expect(d.active().filter((e) => !e.battle).length).toBeGreaterThanOrEqual(DIRECTOR.minActive);
  });

  it('Spielstand: neue Felder überstehen das Säubern, Unsinn fällt weg', () => {
    const { d } = dirOf(12); still(d);
    const w = d.create('schatzwrack', HOME)!; w.work = 0.5;
    const g = d.create('geisterschiff', HOME)!;
    d.state.events.push(w, g);
    const c = cleanWorldEvents(d.snapshot())!;
    expect(c.events.find((e) => e.id === w.id)?.work).toBeCloseTo(0.5, 5);
    expect(c.events.find((e) => e.id === g.id)?.ships[0].role).toBe('geist');
    const raw = d.snapshot() as unknown as { events: Record<string, unknown>[] };
    raw.events[0].work = 'kaputt'; raw.events[0].claimed = 7;
    const q = cleanWorldEvents(raw)!.events.find((e) => e.id === w.id);
    expect(q === undefined || typeof q.work !== 'string').toBe(true);
    expect(q?.claimed).not.toBe(7);
  });
});

describe('Schlachtenlärm am Horizont', () => {
  const site: FarSite = { id: 's', x: 2000, z: 0, a: [1, 0, 0], b: [0, 0, 1], r: 150 };
  it('der Donner kommt erst nach seiner Laufzeit, die Schüsse einer Salve verschmelzen', () => {
    const heard: { t: number; n: number }[] = [];
    let t = 0;
    const f = new FarBattle(null, rng(5), (_v, n) => heard.push({ t, n }));
    f.step(0.016, 0, 0, []);
    for (let i = 0; i < 6; i++) f.shot(1715, 4, i * 5);
    for (; t < 8; t += 0.05) f.step(0.05, 0, 0, []);
    expect(heard).toHaveLength(1);
    expect(heard[0].t).toBeGreaterThan(4.8); expect(heard[0].t).toBeLessThan(5.2);
    expect(heard[0].n).toBe(3);
  });
  it('trägt weit und fällt sanft ab, nah übernimmt der gewöhnliche Schuss', () => {
    expect(thunderVol(100)).toBe(0); expect(thunderVol(FAR_BATTLE.thunderTo + 1)).toBe(0);
    let last = 9;
    for (let d = FAR_BATTLE.thunderFrom; d < FAR_BATTLE.thunderTo; d += 200) { const v = thunderVol(d); expect(v).toBeLessThan(last); expect(v).toBeGreaterThanOrEqual(0); last = v; }
    expect(thunderVol(1500)).toBeGreaterThan(0.25);
  });
  it('ein Kampfplatz ohne echte Schiffe blitzt in Salven; ohne Kampf bleibt es still', () => {
    const f = new FarBattle(null, rng(9), () => {});
    for (let t = 0; t < 30; t += 1 / 30) f.step(1 / 30, 0, 0, [site]);
    expect(f.stats.salvos).toBeGreaterThan(6); expect(f.stats.salvos).toBeLessThan(26);
    expect(f.stats.shots).toBeGreaterThan(f.stats.salvos * 2.5);
    const n0 = f.stats.shots;
    let pts = 0;
    for (let t = 0; t < 5; t += 1 / 30) f.step(1 / 30, 0, 0, []);
    expect(f.stats.shots).toBe(n0);
    f.draw(0, 0, 0, (i) => { pts++; return i + 1; });
    expect(pts).toBe(0);
  });
});

describe('Darstellung', () => {
  it('jedes neue Ereignis hat Signal, Namen und eigenes Kartenzeichen mit Vorrang', () => {
    for (const k of ['schatzwrack', 'geisterschiff', 'sturmbergung', 'piratenjaeger'] as const) { expect(WORLD_EVENT_DEFS[k].name.length).toBeGreaterThan(4); expect(WORLD_EVENT_DEFS[k].info.length).toBeGreaterThan(40); }
    for (const g of ['wreck', 'ghost', 'distress', 'hunters'] as const) { expect(GLYPH[g].l.length).toBeGreaterThan(2); expect(rankOf({ kind: g, dist: 0 } as never)).toBeGreaterThan(40); }
  });
});

describe('Rauchfahnen (6.0): zusammenhängend statt einzelner Scheiben über dem Meer', () => {
  /** Ort und Größe eines Ballens im Alter `a` – dieselbe geschlossene Rechnung wie der Rauch-Shader (`render/fxShaderParts.ts`, SMOKE) */
  const at = (d: PlumeDef, a: number, wind: number): [number, number, number] => {
    const L = d.life, k = d.drag, hor = (1 - Math.exp(-k * a)) / k, r = d.rise / k, s1 = 0.26667 * L;
    const wi = a <= s1 ? 0.2 * a + (1.5 * a * a) / L : 0.2 * s1 + (1.5 * s1 * s1) / L + (a - s1);
    return [wind * d.wind * wi, r * a + (d.vy - r) * hor, d.size + (d.grow - d.size) * (1 - (1 - a / L) ** 3.5)];
  };
  it('jeder Ballen liegt tief im nächsten (bei Flaute und bei 8,5 m/s Wind) und ist allein zu dünn für eine Kante', () => {
    for (const [name, d] of Object.entries(PLUMES)) for (const wind of [1.5, 5, 8.5]) for (let a = 0.6; a < d.life * 0.85; a += 1 / d.rate) {
      const p = at(d, a, wind), q = at(d, a + 1 / d.rate, wind);
      expect(Math.hypot(q[0] - p[0], q[1] - p[1]) / p[2], `${name} Wind ${wind} Alter ${a.toFixed(1)}`).toBeLessThan(0.5);
      expect(d.alpha, name).toBeLessThan(0.35);
    }
  });
  it('die Fahne wächst nach oben, neigt sich mit dem Wind und bleibt im Rauch-Vorrat', () => {
    const d = PLUMES.brand, lo = at(d, 2, 5), hi = at(d, 20, 5);
    expect(hi[1]).toBeGreaterThan(60); expect(hi[2]).toBeGreaterThan(lo[2] * 2); expect(hi[0] / hi[1]).toBeGreaterThan(0.5); expect(hi[0] / hi[1]).toBeLessThan(2.2);
    const all = 2 * PLUMES.brand.rate * PLUMES.brand.life + 3 * PLUMES.schlacht.rate * PLUMES.schlacht.life + 3 * PLUMES.dampf.rate * PLUMES.dampf.life + PLUMES.lager.rate * PLUMES.lager.life;
    expect(all).toBeLessThan(900);
  });
  it('der brennende Rumpf einer Blockade liegt hinter den Wachschiffen, nicht auf einem von ihnen', () => {
    for (const [x, z] of [[4000, 0], [-3000, 5200], [900, -7000]]) {
      const p = blockadeHulk({ x, z }, { x: 0, z: 0 }), l = Math.hypot(x, z), ux = x / l, uz = z / l;
      const fwd = (p.x - x) * ux + (p.z - z) * uz, side = Math.abs((p.x - x) * uz - (p.z - z) * ux);
      expect(fwd).toBeCloseTo(105, 3); expect(side).toBeCloseTo(55, 3); expect(fwd).toBeGreaterThan(HULK_R * 4);
    }
  });
});
