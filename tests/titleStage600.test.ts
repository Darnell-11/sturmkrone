// Bühne des Startbildschirms 6.0: Aufstellung der Armada, Gefecht im Orkan, Delfin-Modell und Sprungbahn, Überblendung in Game verdrahtet.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Object3D, Scene } from 'three';
import { formationOffset } from '../src/fleet/fleetFormation';
import { SHIP_CLASSES } from '../src/data/ships';
import { ANCHOR, DUEL, FLOCK, FLOCK_MAX, GEYSER, GLOW_PASS, GLOW_ROAD, glowCam, HITS, POD, podSpot, roadOffset, TITLE_ISLAND, WAKE, WEDGE, WEDGE_K } from '../src/world/titleStagePlan';
import { FAUNA, gaitWeight, leapHeight } from '../src/world/fauna600';
import { SeaSpray } from '../src/world/seaSpray';
import { TITLE_SHOTS } from '../src/world/titleDirector';

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const pub = (f: string) => new URL(`../public/${f}`, import.meta.url);

describe('Bühne: Armada und Gefecht', () => {
  it('drei Begleiter stehen im Keil hinter dem Flaggschiff, jeder auf eigenem Platz mit freiem Wasser dazwischen', () => {
    expect(WEDGE).toHaveLength(3);
    expect(new Set(WEDGE.map((w) => w.slot)).size).toBe(3);
    const cls = (id: string) => SHIP_CLASSES.find((c) => c.id === (id === 'galeone' ? 'galeone' : 'fregatte'))!;
    const at = [{ x: 0, z: 0 }, ...WEDGE.map((w) => { const o = formationOffset('keil', w.slot, cls('galeone'), cls(w.id), { side: 0, ahead: 0 }); return { x: o.side * WEDGE_K, z: o.ahead }; })];
    for (let i = 1; i < at.length; i++) expect(at[i].z, 'hinter dem Flaggschiff').toBeLessThan(0);
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) expect(Math.hypot(at[i].x - at[j].x, at[i].z - at[j].z)).toBeGreaterThan(55);
  });

  it('Möwen kreisen nur in Szenen am Tag, die ankernde Fregatte liegt still und klar neben der Festungsinsel', () => {
    for (const [id, f] of Object.entries(FLOCK)) {
      expect(TITLE_SHOTS.find((s) => s.id === id)!.weather.fury ?? 0, id).toBe(0);
      expect(f!.n).toBeLessThanOrEqual(FLOCK_MAX);
      expect(f!.h * 0.66 - 1.6, 'über Wasser und Deck').toBeGreaterThan(12);
    }
    expect(FLOCK.leuchtnacht ?? FLOCK.orkan).toBeUndefined();
    expect(Math.hypot(ANCHOR.dawn.x - TITLE_ISLAND.x, ANCHOR.dawn.z - TITLE_ISLAND.z)).toBeGreaterThan(105 + 22);
    expect(ANCHOR.dawn.sails + ANCHOR.town.sails).toBe(0);
  });

  it('das Orkan-Gefecht: beide Schiffe feuern abwechselnd volle Breitseiten, Fehlschüsse werfen Wassersäulen zwischen den Rümpfen', () => {
    const shot = TITLE_SHOTS.find((s) => s.id === 'orkan')!, gal = SHIP_CLASSES.find((c) => c.id === 'galeone')!;
    expect(DUEL.volleys.filter((v) => v.own).length).toBeGreaterThanOrEqual(2);
    expect(DUEL.volleys.filter((v) => !v.own).length).toBeGreaterThanOrEqual(2);
    for (const list of [DUEL.volleys.map((v) => v.t), DUEL.misses.map((m) => m[0])]) {
      for (let i = 0; i < list.length; i++) { expect(list[i]).toBeLessThan(shot.length); if (i) expect(list[i]).toBeGreaterThan(list[i - 1]); }
    }
    for (const [, side] of DUEL.misses) { expect(side).toBeGreaterThan(gal.W / 2 + 2); expect(side).toBeLessThan(DUEL.foe.side - 6); }
    expect(DUEL.foe.side).toBeGreaterThan(gal.W * 2);
  });

  it('die Festungsinsel der Morgenrot-Szene ist eine Insel der Welt', () => {
    expect(TITLE_ISLAND.id).toBe('sturmzahn');
    const shot = TITLE_SHOTS.find((s) => s.id === 'morgenrot')!;
    expect(shot.needs).toContain('insel');
  });
});

describe('Meerestiere: Delfin', () => {
  it('Modell und Texturen liegen bereit und bleiben leicht', () => {
    for (const [f, kb] of [['delfin.glb', 120], ['delfin_c.webp', 40], ['delfin_n.webp', 40], ['delfin_orm.webp', 20]] as const) {
      const p = pub(`assets/world/fauna600/${f}`);
      expect(existsSync(p), f).toBe(true);
      expect(statSync(p).size / 1024, f).toBeLessThan(kb);
    }
    const info = JSON.stringify(JSON.parse(readFileSync(pub('assets/world/fauna600/fauna.json'), 'utf8')));
    expect(info).toMatch(/delfin/);
    expect(FAUNA.delfin.lod[0]).toBeLessThan(FAUNA.delfin.lod[1]);
  });

  it('die Schwimmbewegung wächst von der Nase zum Schwanz und ist vom Wind des Laubs unterscheidbar', () => {
    const nose = gaitWeight(0, 0, 0.5), mid = gaitWeight(0, 0, 0), tail = gaitWeight(0, 0, -0.5);
    for (const w of [nose, mid, tail]) expect(w).toBeLessThan(0);
    expect(-nose).toBeLessThan(-mid);
    expect(-mid).toBeLessThan(-tail);
    // jede Bewegungsart hat ihren eigenen Zahlenraum (Vorkommastelle)
    for (const g of [0, 1, 2]) for (const [x, z] of [[0, 0.5], [0, -0.5], [0.5, 0], [0, 0]]) expect(Math.floor(-gaitWeight(g, x, z))).toBe(g);
  });

  it('Sprungbahn: taucht auf, erreicht den Scheitel, taucht ein und wiederholt sich ohne Sprung', () => {
    const per = 2.7, top = 2.6;
    let max = -9, prev = leapHeight(0, per, 0.42, top);
    for (let t = 0; t <= per * 3; t += 1 / 60) {
      const y = leapHeight(t, per, 0.42, top);
      expect(Math.abs(y - prev)).toBeLessThan(0.25);
      max = Math.max(max, y); prev = y;
    }
    expect(max).toBeCloseTo(top, 1);
    expect(leapHeight(per * 0.8, per, 0.42, top)).toBeLessThan(0);
    expect(leapHeight(per + 0.3, per, 0.42, top)).toBeCloseTo(leapHeight(0.3, per, 0.42, top), 6);
  });
});

describe('Leuchtnacht: Tiefflug und Rudel', () => {
  const cam = { a: 0, l: 0, y: 0 }, o = { a: 0, l: 0, y: 0, u: 0 };
  it('die Kamera jagt dicht über dem Wasser auf das Schiff zu, ohne Sprung und ohne dem Heck zu nahe zu kommen', () => {
    let pa = -1e9, py = NaN;
    for (let e = 0; e <= 1.0001; e += 0.01) {
      glowCam(e, cam);
      expect(cam.a).toBeGreaterThan(pa);
      expect(cam.y).toBeGreaterThan(1.7);
      expect(cam.y).toBeLessThan(4.5);
      if (py === py) expect(Math.abs(cam.y - py)).toBeLessThan(0.12);
      pa = cam.a; py = cam.y;
    }
    expect(cam.a).toBeCloseTo(GLOW_PASS.along[1], 6);
    expect(cam.a).toBeLessThan(-45);
  });

  it('Delfine laufen ohne Sprung in Lage und Höhe, bleiben vor der Kamera und beginnen jede Runde unter Wasser', () => {
    glowCam(0.4, cam);
    for (let i = 0; i < POD.length; i++) {
      let la = NaN, ll = NaN, ly = NaN, lu = NaN, up = 0, n = 0;
      for (let t = 0; t < 14; t += 1 / 60) {
        podSpot(i, t, cam, leapHeight, o);
        const d = o.a - cam.a;
        expect(d, 'vor der Kamera').toBeGreaterThan(9);
        expect(d, 'vor dem Schiffsheck').toBeLessThan(-cam.a - 26);
        if (o.u < lu) { expect(o.y, 'Runde beginnt unter Wasser').toBeLessThan(0); expect(ly, 'Runde endet unter Wasser').toBeLessThan(0); }
        else if (la === la) { expect(Math.hypot(o.a - la, o.l - ll)).toBeLessThan(0.2); expect(Math.abs(o.y - ly)).toBeLessThan(0.3); }
        la = o.a; ll = o.l; ly = o.y; lu = o.u; n++; if (o.y > 0) up++;
      }
      expect(up / n, 'Anteil in der Luft').toBeGreaterThan(0.25);
    }
    // zu jedem Augenblick springt mindestens ein Tier (Werbebild zu jeder Zeit), nie mehr als drei: wenige große, ruhige Bögen statt Gewimmel
    let leer = 0, viel = 0, alle = 0;
    for (let t = 0; t < 14; t += 0.05) { let k = 0; for (let i = 0; i < POD.length; i++) if (podSpot(i, t, cam, leapHeight, o).y > 0.3) k++; alle++; if (!k) leer++; if (k > 3) viel++; }
    expect(leer / alle).toBeLessThan(0.03);
    expect(viel).toBe(0);
    // in der Luft bleiben sie links vom Schiff über dunklem Wasser (die Achse Kamera → Schiff ist 0) und tauchen vor der Lichtstraße ein
    for (let i = 0; i < POD.length; i++) for (let t = 0; t < 14; t += 0.1) {
      podSpot(i, t, cam, leapHeight, o);
      const d = o.a - cam.a, quer = o.l - cam.l * (1 - d / -cam.a);
      if (o.y > 0.3) { expect(quer).toBeGreaterThan(-3.5); expect(quer).toBeLessThan(15); }
    }
  });

  it('die Lichtstraße läuft ohne Knick, reicht bis zur Kamera und schwingt im Bogen aus', () => {
    const R = GLOW_ROAD, W = 10;
    for (const s of [0, 7.3, 41]) for (let side = -1; side <= 1; side += 2) {
      let last = roadOffset(0, side, s, W);
      expect(Math.abs(last)).toBeLessThan(W * 0.5);
      for (let d = 1; d <= R.n * R.len; d++) { const o = roadOffset(d, side, s, W); expect(Math.abs(o - last)).toBeLessThan(1.6); last = o; }
    }
    expect(R.n * R.len).toBeGreaterThan(-GLOW_PASS.along[0] - 20);
    // die Schlingen bleiben im Wasser stehen: ein Meter Fahrt schiebt sie einen Meter nach achtern
    const still = (d: number, s: number) => roadOffset(d, 1, s, 0) + 0.5 * R.bend * d * d;
    expect(Math.abs(still(20, 50) - still(21, 51))).toBeLessThan(0.12);
  });

  it('alle Spuren eines Bildes passen in das Gedächtnis des Meeres', () => {
    const per = (w: { n: number; armN: number }) => w.n + 2 * w.armN;
    // 32 Spuren je Bild (`TRACE_SPLATS`), das Meeresleuchten der Schiffe braucht 4 je Schiff
    // die Lichtstraße teilt ihre Stücke auf `parts` Bilder auf (das Gedächtnis verblasst dazwischen kaum)
    const road = GLOW_ROAD.n * 2 + GLOW_ROAD.halo.n + GLOW_ROAD.bow.n * 2;
    expect(Math.ceil(road / GLOW_ROAD.parts) + POD.length + 8).toBeLessThanOrEqual(32);
    // die vier Schiffe der Armada wechseln sich ab: je Bild zwei
    expect(per(WAKE.day) * 2 + 16).toBeLessThanOrEqual(32);
  });
});

describe('Wassersäulen im Orkan-Gefecht', () => {
  it('jeder Fehlschuss ist eine breite Fontäne aus drei Säulen der Seeschlacht; die Bühne zeichnet kein eigenes Feuer mehr', () => {
    expect(GEYSER.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...GEYSER.map((g) => g[2])), 'haushoch: 9 – 14 m × Größe').toBeGreaterThan(1.5);
    for (const [d, , k, wait] of GEYSER) { expect(d).toBeLessThan(5); expect(k).toBeGreaterThan(0.6); expect(wait).toBeLessThan(0.3); }
    const st = src('world/titleStage.ts');
    expect(st).toMatch(/battleFx\(\)\.waterColumn\(/);
    expect(st).toMatch(/ensureBattle\(\)/);
    expect(st).not.toMatch(/blaze|jetStep/);
    expect(HITS.every(([w]) => w > 0.3 && w < 1.5)).toBe(true);
  });

  it('ein Strahl steigt haushoch, bleibt dicht, fällt zurück und verschwindet; danach verweht Gischt wie gewohnt langsam', () => {
    const S = new SeaSpray(new Scene()), P = S as unknown as { p: Float32Array; v: Float32Array; life: Float32Array; fall: Float32Array; next: number };
    S.jet(0, 0, 0, 0, 21, 0, 2, 2.4, 0.9, 10.5);
    let top = 0, dicht = 0;
    for (let i = 0; i < 144; i++) { S.update(1 / 60); top = Math.max(top, P.p[1]); if (i === 72) dicht = P.v[3]; }
    expect(top).toBeGreaterThan(16);
    expect(dicht, 'nach der Hälfte noch dicht').toBeGreaterThan(0.6);
    S.update(0.2);
    expect(P.v[3]).toBe(0);
    P.next = 0;
    S.emit(0, 0, 0, 0, 0, 1);
    expect(P.fall[0]).toBeCloseTo(2.4, 5);
  });
});

describe('Szenenwechsel räumt das Orkan-Gefecht', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  // Kanonenkugeln fliegen nur, solange das Gefecht läuft: ein Schnitt mitten im Flug ließ sie als schwarze Punkte neben dem Rumpf der Nachtsee stehen
  it('Kugeln, Zeitgeber und Pulverdampf der Salve überleben den Schnitt in die nächste Szene nicht', async () => {
    const pixels = (a: number, b: number, w = a, h = b) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
    const pen: unknown = new Proxy({}, {
      get: (_t, k) => {
        if (k === 'createImageData' || k === 'getImageData') return pixels;
        if (k === 'measureText') return () => ({ width: 10 });
        return () => ({ addColorStop() { /* Attrappe */ } });
      },
      set: () => true,
    });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => pen, style: {} }), createElementNS: () => ({ style: {} }) });
    const [{ TitleStage }, { NavalSystem }] = await Promise.all([import('../src/world/titleStage'), import('../src/naval/naval')]);
    const scene = new Scene(), balls = [0, 1, 2, 3, 4].map((i) => { const mesh = new Object3D(); mesh.position.set(i, 6, 0); scene.add(mesh); return { mesh }; });
    const nav = Object.assign(Object.create(NavalSystem.prototype) as object, { balls, timers: [{ t: 0.1, fn: () => { /* nächster Schuss */ } }] });
    let smoke = 0;
    const stage = Object.assign(Object.create(TitleStage.prototype) as object, { host: { naval: () => nav, smoke: { clear: () => { smoke++; } } }, played: '' }) as unknown as { sweep(next: string): void };
    stage.sweep('orkan');
    expect(smoke, 'vor dem Gefecht gibt es keinen Pulverdampf zu räumen').toBe(0);
    nav.balls.push(...[0, 1, 2, 3, 4].map(() => { const mesh = new Object3D(); scene.add(mesh); return { mesh }; }));
    nav.timers.push({ t: 0.1, fn: () => { /* nächster Schuss */ } });
    stage.sweep('leuchtnacht');
    expect(scene.children).toHaveLength(0);
    expect(nav.balls).toHaveLength(0);
    expect(nav.timers).toHaveLength(0);
    expect(smoke).toBe(1);
    stage.sweep('morgenrot');
    expect(smoke, 'nur der Schnitt aus dem Gefecht heraus räumt den Rauch').toBe(1);
  });
  it('jede Szene räumt, bevor sie ihre Darsteller aufstellt', () => {
    const s = src('world/titleStage.ts'), a = s.indexOf('  enter(shot: TitleShot'), body = s.slice(a, a + 400);
    expect(body.indexOf('this.sweep(shot.id);')).toBeGreaterThan(0);
    expect(body.indexOf('this.sweep(shot.id);')).toBeLessThan(body.indexOf('this.park(s)'));
  });
});

describe('Startbildschirm im Spiel verdrahtet', () => {
  const game = src('core/game.ts'), sea = src('world/seaWorld.ts');
  it('Überblendung hält das gezeichnete Bild fest und schneidet dann; keine Schwarzblende zwischen Szenen', () => {
    const grab = game.indexOf('this.titleGhost.grab('), cut = game.indexOf('this.world.title.cut()');
    expect(grab).toBeGreaterThan(0);
    expect(cut).toBeGreaterThan(grab);
    expect(game.lastIndexOf('this.renderer.render(frameDt);', grab)).toBeGreaterThan(0);
    expect(game).not.toMatch(/title\.fade/);
    expect(src('ui/css/title.css')).toMatch(/\.title-ghost \{[^}]*pointer-events: none !important/);
  });
  it('Kulissen entstehen erst nach dem Vorwärmen des Menüs; das Spiel räumt die Bühne beim Start ab', () => {
    expect(game).toMatch(/warmExtras\?\.then\(\(\) => this\.prepareTitleScenes\(\)\)/);
    expect(sea).toMatch(/titleStage\.tick\(/);
    // was vorlädt, wird erst NACH dem Ausblenden der Welt sichtbar gestellt (sonst schaltet `cullFigures` es wieder aus)
    expect(sea).toMatch(/this\.cullFigures\(\);\s+if \(inMenu\) this\.titleStage\.late\(\);/);
    expect(src('world/titleDirector.ts')).toMatch(/h\.scenery\?\.stop\(\)/);
  });
  it('die alten Delfine aus Grundkörpern gibt es nicht mehr', () => { expect(existsSync(new URL('../src/world/dolphin.ts', import.meta.url))).toBe(false); });
});
