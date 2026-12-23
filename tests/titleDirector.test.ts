import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Color, Object3D, PerspectiveCamera, Vector3 } from 'three';
import { distToSegment } from '../src/core/mathUtil';
import { HOME_SPAWN } from '../src/data/world';
import { BERNSTEINSEE } from '../src/data/regions';
import { ANKER_PIERS } from '../src/data/ankerIsland';
import { ankerHeight } from '../src/world/anker/ankerField';
import { SHIP_CLASSES, TITLE_SHIP } from '../src/data/ships';
import { fitFor, layoutShift, lensShift, pickNext, TITLE_BLEND, TITLE_NEEDS, TITLE_SHOTS, TitleDirector, type TitleHost, type TitleNeed, type TitleScenery, type TitleShip, type WeatherValues } from '../src/world/titleDirector';
import { GHOST, TitleGhost } from '../src/ui/titleGhost';
import { sceneBarHtml, stepIndex } from '../src/ui/titleScenes';
import { TITLE_SOUNDS, TITLE_VOL } from '../src/audio/titleAmbience';

/** Attrappe eines Schiffs: fährt geradeaus mit dem eingestellten Tempo (die echte Fahrphysik testet shipSim) */
function fakeShip(): TitleShip & { moved: number } {
  const group = new Object3D();
  const ship = {
    x: 0, z: 0, heading: 0, prev: { x: 0, z: 0, heading: 0 }, speed: 0, speedCap: null as number | null, throttle: null as number | null,
    sim: { sailSet: 0 },
    cls: { L: 46, W: 12.5, mh: 27 },
    model: { group, helm: new Vector3(0, 4, -12) },
    moved: 0,
    place(x: number, z: number, h: number) { ship.x = x; ship.z = z; ship.heading = h; group.position.set(x, 0, z); group.rotation.y = h; },
    steer(dt: number) {
      ship.x += Math.sin(ship.heading) * ship.speed * dt;
      ship.z += Math.cos(ship.heading) * ship.speed * dt;
      group.position.set(ship.x, 0, ship.z);
      group.rotation.y = ship.heading;
    },
  };
  return ship;
}

function fakeHost() {
  const ship = fakeShip();
  const log = { time: [] as number[], held: [] as (WeatherValues | null)[], strikes: 0, cuts: 0, mood: [] as (object | null)[], glows: 0, clouds: [] as [number, number][] };
  const col = () => new Color();
  const env = {
    grade: { k: 0, horizon: col(), zenith: col(), fog: col(), light: col(), lightK: 1, amb: col(), ambK: 1, sea: col(), seaK: 0, exposure: 1 },
    windDir: 0,
    timeSpeed: 1,
    moonHold: null as number | null,
    biolum: { hold: null as number | null, boost: 0 },
    sky: { clouds: { anchor(x: number, z: number) { log.clouds.push([x, z]); } } },
    setState(s: { time: number }) { log.time.push(s.time); },
    weather: {
      auto: true,
      hold(v: WeatherValues | null) { log.held.push(v); },
      setState() { /* Stimmung */ },
      holdMood(v: object | null) { log.mood.push(v); },
      glowAt() { log.glows++; },
      flash: 0,
      strikeAt() { log.strikes++; },
    },
  };
  const host: TitleHost = {
    env, ship,
    seaEnv: () => ({ heightAt: () => 0, windDir: 0, windStrength: 0.5, storm: 0, time: 0 }),
    sea: () => 0,
    free: () => true,
    moved: (cut) => { if (cut) log.cuts++; },
  };
  return { host, ship, env, log };
}

beforeEach(() => { vi.stubGlobal('innerWidth', 1280); vi.stubGlobal('innerHeight', 720); });
afterEach(() => { vi.unstubAllGlobals(); });

const DT = 1 / 30;
/** Regie laufen lassen und fällige Schnitte ausführen, wie es das Spiel nach dem Zeichnen tut; Rückgabe: Szenen in ihrer Reihenfolge */
function play(dir: TitleDirector, seconds: number, onCut?: () => void): string[] {
  const seen: string[] = [dir.shot.id];
  for (let t = 0; t < seconds; t += DT) {
    dir.update(DT);
    if (dir.cutDue) { onCut?.(); dir.cut(); seen.push(dir.shot.id); }
  }
  return seen;
}
/** Kulissen-Attrappe: `have` = fertige Kulissen */
function fakeScenery(have: Set<TitleNeed>) {
  const log = { want: [] as string[], enter: [] as string[], stop: 0, steps: 0 };
  const scenery: TitleScenery = {
    ready: (n) => have.has(n), want: (s) => { log.want.push(s.id); }, enter: (s) => { log.enter.push(s.id); }, step: () => { log.steps++; }, stop: () => { log.stop++; },
  };
  return { scenery, log };
}
const by = (id: string) => TITLE_SHOTS.find((s) => s.id === id)!;

describe('Startbildschirm 6.0: die sieben Szenen', () => {
  it('sieben Szenen in der Reihenfolge des Drehbuchs, jede 12 bis 16 Sekunden, mit eigenem Namen und eigener Fahrt', () => {
    expect(TITLE_SHOTS.map((s) => s.id)).toEqual(['abendgold', 'leuchtnacht', 'orkan', 'morgenrot', 'ankerglueck', 'kajuete', 'armada']);
    expect(new Set(TITLE_SHOTS.map((s) => s.name)).size).toBe(7);
    expect(new Set(TITLE_SHOTS.map((s) => s.rig)).size).toBe(7);
    for (const s of TITLE_SHOTS) {
      expect(s.length, s.id).toBeGreaterThanOrEqual(12);
      expect(s.length, s.id).toBeLessThanOrEqual(16);
      expect(s.hour).toBeGreaterThanOrEqual(0);
      expect(s.hour).toBeLessThan(24);
      expect(s.sails).toBeGreaterThanOrEqual(0);
      expect(s.sails).toBeLessThanOrEqual(1);
      expect(s.fov).toBeGreaterThan(30);
      expect(s.fov).toBeLessThan(75);
      expect(s.name.length).toBeLessThanOrEqual(30);
    }
  });

  it('die erste Szene braucht keine Kulissen (sie steht beim Start sofort), jede andere nennt ihre', () => {
    expect(TITLE_SHOTS[0].needs).toEqual([]);
    for (const s of TITLE_SHOTS.slice(1)) { expect(s.needs.length, s.id).toBeGreaterThan(0); for (const n of s.needs) expect(TITLE_NEEDS).toContain(n); }
    // nichts wird vorbereitet, was keine Szene zeigt
    for (const n of TITLE_NEEDS) expect(TITLE_SHOTS.some((s) => s.needs.includes(n)), n).toBe(true);
  });

  it('Szenen mit festem Wolkenfeld zeigen immer denselben Himmel, egal wie lange das Laden gedauert hat', () => {
    const fixed = TITLE_SHOTS.filter((s) => s.clouds).map((s) => s.id);
    expect(fixed).toEqual(expect.arrayContaining(['morgenrot', 'armada']));
    const runs = [0, 1].map(() => {
      const { host, log, ship } = fakeHost();
      const dir = new TitleDirector(host);
      dir.start();
      const at: Record<string, [number, number]> = {};
      TITLE_SHOTS.forEach((s, i) => {
        const n = log.clouds.length;
        dir.jump(i);
        expect(log.clouds.length > n, s.id).toBe(!!s.clouds);
        if (!s.clouds) return;
        const [x, z] = log.clouds[log.clouds.length - 1];
        // die Bühne liegt genau an der gewählten Stelle des Feldes
        expect(ship.x - x).toBeCloseTo(s.clouds[0], 3);
        expect(ship.z - z).toBeCloseTo(s.clouds[1], 3);
        at[s.id] = [x, z];
      });
      return at;
    });
    expect(runs[1]).toEqual(runs[0]);
  });

  it('die Stimmungen halten, was ihre Namen sagen', () => {
    // Abendgold: Sonne knapp über dem Horizont, das Meer wird nicht grau
    const gold = by('abendgold');
    expect(gold.hour).toBeGreaterThan(17.3);
    expect(gold.hour).toBeLessThan(17.95);
    expect(gold.weather.grey ?? 0).toBeLessThan(0.2);
    // Leuchtnacht: dunkel, klar, Vollmond, volles Meeresleuchten
    const night = by('leuchtnacht');
    expect(night.hour > 20 || night.hour < 5).toBe(true);
    expect(night.moon).toBe(0);
    expect(night.glow).toBeGreaterThanOrEqual(1);
    expect(night.weather.rain ?? 0).toBe(0);
    // Orkan: voller Regen (nie ausgedünnt), haushohe See, Blitze setzt die Regie
    const storm = by('orkan');
    expect(storm.sky).toBe('orkan');
    expect(storm.weather.rain ?? 0).toBeGreaterThanOrEqual(1);
    expect(storm.weather.waves ?? 0).toBeGreaterThan(2);
    expect(storm.bolts).toBeTruthy();
    // Morgenrot und Dämmerung: Sonne eben über bzw. eben unter dem Horizont
    expect(by('morgenrot').hour).toBeGreaterThan(5.9);
    expect(by('morgenrot').hour).toBeLessThan(7);
    expect(by('ankerglueck').hour).toBeGreaterThan(18);
    expect(by('ankerglueck').hour).toBeLessThan(19.6);
    // Armada: Gewitterfront voraus, Wolkenwand mit Wetterleuchten
    expect(by('armada').front).toBeDefined();
    expect(by('armada').mood?.bank).toBe(1);
    expect(by('orkan').mood?.deck).toBe(1);
    for (const id of ['orkan', 'armada'] as const) expect(by(id).sheet, id).toBeTruthy();
    expect(by('morgenrot').mood?.rays).toBeGreaterThanOrEqual(1);
    // Meeresleuchten: Grundstärke höchstens 1 (sonst wird die ganze Fläche türkis), Kämme und Kielspur über die Verstärkung
    expect(night.glow).toBeLessThanOrEqual(1);
    expect(night.boost).toBeGreaterThan(0.8);
    expect(night.boost).toBeLessThanOrEqual(2);
  });

  it('Stimmung, Leuchten und Regie-Licht gelten nur für ihre Szene und sind nach dem Titelbild wieder neutral', () => {
    const f = fakeHost(), dir = new TitleDirector(f.host);
    dir.start();
    dir.jump(TITLE_SHOTS.findIndex((s) => s.id === 'leuchtnacht'));
    expect(f.env.biolum.boost).toBeGreaterThan(0);
    dir.jump(TITLE_SHOTS.findIndex((s) => s.id === 'orkan'));
    expect(f.env.biolum.boost).toBe(0);
    expect(f.log.mood.at(-1)).toMatchObject({ deck: 1 });
    const before = f.log.glows;
    for (let t = 0; t < 6; t += DT) dir.update(DT);
    expect(f.log.glows - before, 'Wetterleuchten in der Decke').toBeGreaterThan(3);
    dir.jump(TITLE_SHOTS.findIndex((s) => s.id === 'ankerglueck'));
    expect(f.log.mood.at(-1)).toBeNull();
    dir.stop();
    expect(f.log.mood.at(-1)).toBeNull();
    expect(f.env.biolum).toEqual({ hold: null, boost: 0 });
    expect(f.env.grade.k).toBe(0);
  });

  it('das Prachtschiff ist die Galeone', () => { expect(SHIP_CLASSES[TITLE_SHIP.tier].id).toBe('galeone'); });
});

describe('Startbildschirm 6.0: Bildaufbau', () => {
  it('lensShift stellt das Ziel an die gewünschte Stelle im Bild', () => {
    const tanV = Math.tan((50 * Math.PI) / 360);
    const aspect = 16 / 9;
    const tanH = tanV * aspect;
    const same = lensShift(1.2, 0.1, 0, 0, tanH, tanV);
    expect(same.yaw).toBeCloseTo(1.2, 10);
    expect(same.pitch).toBeCloseTo(0.1, 10);
    const a = lensShift(0.5, 0, -0.4, 0.3, tanH, tanV);
    expect(a.yaw).toBeLessThan(0.5);
    expect(a.pitch).toBeLessThan(0);
    expect(-Math.tan(0.5 - a.yaw) / tanH).toBeCloseTo(-0.4, 10);
    expect(Math.tan(0 - a.pitch) / tanV).toBeCloseTo(0.3, 10);
  });

  it('Querformat schiebt das Motiv rechts neben die Navigation, Hochformat über das Menü', () => {
    const wide = layoutShift(1280, 720);
    expect(wide.wide).toBe(true);
    expect(wide.ndcX).toBeGreaterThan(0.2);
    expect(wide.ndcX).toBeLessThan(0.6);
    const tall = layoutShift(390, 844);
    expect(tall.wide).toBe(false);
    expect(tall.ndcX).toBe(0);
    expect(tall.ndcY).toBeGreaterThan(0);
    expect(layoutShift(844, 390).wide).toBe(true);
    expect(fitFor(390 / 844)).toBeGreaterThan(1.5);
    expect(fitFor(16 / 9)).toBe(1);
  });

  it('jede Fahrt bewegt die Kamera wirklich, bleibt über dem Wasser, ohne Sprung und mit dem Motiv im Bild', () => {
    for (const [w, h] of [[1280, 720], [390, 844], [844, 390]]) {
      vi.stubGlobal('innerWidth', w); vi.stubGlobal('innerHeight', h);
      TITLE_SHOTS.forEach((s, i) => {
        const { host } = fakeHost();
        host.sea = () => 0.3;
        const dir = new TitleDirector(host);
        dir.auto = false;
        dir.jump(i, 0);
        const cam = new PerspectiveCamera(55, w / h, 0.5, 4800), last = new Vector3(), first = new Vector3(), dirA = new Vector3(), dirB = new Vector3();
        let far = 0;
        for (let t = 0; t < s.length - 0.1; t += DT) {
          dir.update(DT);
          dir.frame(cam, w / h);
          cam.updateMatrixWorld(true);
          expect(Number.isFinite(cam.position.x + cam.position.y + cam.position.z + cam.quaternion.x + cam.fov), `${s.id} rechnet`).toBe(true);
          expect(cam.position.y, `${s.id} über Wasser`).toBeGreaterThan(1.4);
          cam.getWorldDirection(dirB);
          if (t === 0) first.copy(cam.position);
          else {
            // kein Ruck: höchstens 1,5 m und 2,5 Grad je Dreißigstel
            expect(cam.position.distanceTo(last), `${s.id} ${w}×${h} bei ${t.toFixed(2)} s`).toBeLessThan(1.5);
            expect(dirA.angleTo(dirB), `${s.id} Blick ${w}×${h} bei ${t.toFixed(2)} s`).toBeLessThan(0.045);
          }
          last.copy(cam.position); dirA.copy(dirB);
          far = Math.max(far, cam.position.distanceTo(first));
          const p = dir.focus.clone().project(cam);
          expect(p.z, `${s.id}: Motiv vor der Kamera`).toBeLessThan(1);
          expect(Math.abs(p.x), `${s.id} ${w}×${h}: Motiv im Bild`).toBeLessThan(0.95);
          expect(Math.abs(p.y), `${s.id} ${w}×${h}: Motiv im Bild`).toBeLessThan(0.95);
        }
        expect(far, `${s.id}: echte Fahrt`).toBeGreaterThan(3);
      });
    }
  });
});

describe('Startbildschirm 6.0: Ablauf, Wahl und Aufräumen', () => {
  it('läuft einmal durch alle sieben Szenen und beginnt von vorn; jeder Schnitt meldet sich vorher (festgehaltenes Bild statt Schwarz)', () => {
    const { host, ship, env, log } = fakeHost();
    const have = new Set<TitleNeed>(TITLE_NEEDS), sc = fakeScenery(have);
    Object.assign(host, { scenery: sc.scenery });
    const dir = new TitleDirector(host);
    let changes = 0, grabs = 0;
    dir.onChange = () => { changes++; };
    dir.start();
    expect(dir.active).toBe(true);
    expect(dir.shot.id).toBe('abendgold');
    expect(env.timeSpeed).toBe(0);
    expect(env.weather.auto).toBe(false);
    expect(ship.speedCap).toBe(TITLE_SHOTS[0].speed);
    const round = TITLE_SHOTS.reduce((a, s) => a + s.length, 0);
    const seen = play(dir, round + 2, () => { grabs++; });
    expect(seen).toEqual([...TITLE_SHOTS.map((s) => s.id), 'abendgold']);
    expect(grabs).toBe(7);
    expect(changes).toBe(8);
    expect(log.time.slice(0, 7)).toEqual(TITLE_SHOTS.map((s) => s.hour));
    expect(sc.log.enter).toEqual(seen);
    // nach jedem Schnitt werden die Kulissen der folgenden Szene angefordert
    expect(sc.log.want.slice(0, 3)).toEqual(['leuchtnacht', 'orkan', 'morgenrot']);
    expect('fade' in dir).toBe(false);
  });

  it('hält ein Schnitt nicht an, wenn niemand das Bild festhält (Sicherung nach einer halben Sekunde)', () => {
    const { host } = fakeHost();
    Object.assign(host, { scenery: fakeScenery(new Set(TITLE_NEEDS)).scenery });
    const dir = new TitleDirector(host);
    dir.start();
    for (let t = 0; t < TITLE_SHOTS[0].length + 0.8; t += DT) dir.update(DT);
    expect(dir.index).toBe(1);
  });

  it('Szenen ohne fertige Kulissen werden übersprungen; ist gar keine bereit, läuft die erste in Schleife', () => {
    const { host } = fakeHost();
    const have = new Set<TitleNeed>(['gegner']);
    Object.assign(host, { scenery: fakeScenery(have).scenery });
    const dir = new TitleDirector(host);
    dir.start();
    expect(play(dir, 44)).toEqual(['abendgold', 'orkan', 'abendgold', 'orkan']);
    expect(pickNext(0, 7, () => false)).toBe(0);
    expect(pickNext(6, 7, () => true)).toBe(0);
  });

  it('gezielte Wahl: wartet auf die Kulissen, hält den Selbstlauf an und bleibt im Bild; resume() lässt weiterlaufen', () => {
    const { host } = fakeHost();
    const have = new Set<TitleNeed>(), sc = fakeScenery(have);
    Object.assign(host, { scenery: sc.scenery });
    const dir = new TitleDirector(host);
    expect(dir.choose(4)).toBe(false); // Startbildschirm läuft noch nicht
    dir.start();
    expect(dir.choose(7)).toBe(false);
    expect(dir.choose(-1)).toBe(false);
    expect(dir.choose(1.5)).toBe(false);
    expect(dir.choose(4)).toBe(true);
    expect(dir.waiting).toBe(4);
    expect(sc.log.want.at(-1)).toBe('ankerglueck');
    play(dir, 3);
    expect(dir.index).toBe(0);
    have.add('hafen');
    expect(play(dir, 0.2), 'auch die Leute auf dem Steg und die Fregatte gehören dazu').toEqual(['abendgold']);
    have.add('crew'); have.add('fregatte');
    expect(play(dir, 0.2)).toEqual(['abendgold', 'ankerglueck']);
    expect(dir.waiting).toBe(-1);
    expect(dir.auto).toBe(false);
    // die gewählte Szene läuft in Schleife
    expect(play(dir, 33)).toEqual(['ankerglueck', 'ankerglueck', 'ankerglueck']);
    dir.resume();
    expect(dir.auto).toBe(true);
    expect(new Set(play(dir, 40)).size).toBeGreaterThan(1);
  });

  it('Schiffe mit Fahrt segeln, im Orkan fallen Blitze, vor Anker steht das Schiff', () => {
    const { host, ship, log } = fakeHost();
    const dir = new TitleDirector(host);
    dir.auto = false;
    dir.jump(2, 0);
    const x0 = ship.x, z0 = ship.z;
    for (let t = 0; t < 8; t += DT) dir.update(DT);
    expect(Math.hypot(ship.x - x0, ship.z - z0)).toBeGreaterThan(TITLE_SHOTS[2].speed * 5);
    expect(log.strikes).toBeGreaterThanOrEqual(2);
    dir.jump(4, 0);
    const x1 = ship.x, z1 = ship.z;
    for (let t = 0; t < 4; t += DT) dir.update(DT);
    expect(Math.hypot(ship.x - x1, ship.z - z1)).toBe(0);
  });

  it('beim Spielstart gibt stop() Wetter, Mond, Meeresleuchten und Tempo zurück und baut die Bühne ab', () => {
    const { host, ship, env, log } = fakeHost();
    const sc = fakeScenery(new Set(TITLE_NEEDS));
    Object.assign(host, { scenery: sc.scenery });
    const dir = new TitleDirector(host);
    dir.start();
    play(dir, TITLE_SHOTS[0].length + 1);
    expect(dir.shot.id).toBe('leuchtnacht');
    expect(env.moonHold).toBe(0);
    expect(env.biolum.hold).toBe(dir.shot.glow);
    dir.stop();
    expect(dir.active).toBe(false);
    expect(dir.cutDue).toBe(false);
    expect(ship.speedCap).toBeNull();
    expect(env.moonHold).toBeNull();
    expect(env.biolum.hold).toBeNull();
    expect(log.held.at(-1)).toBeNull();
    expect(sc.log.stop).toBe(1);
    const before = ship.x, steps = sc.log.steps;
    dir.update(1);
    dir.stop();
    expect(ship.x).toBe(before);
    expect(sc.log.steps).toBe(steps);
    expect(sc.log.stop).toBe(1);
  });

  it('weicht aus, wenn die Bühne belegt ist (Insel im Weg); feste Plätze bleiben fest', () => {
    const { host, ship } = fakeHost();
    const i = TITLE_SHOTS.findIndex((s) => !s.stage.fixed), s0 = TITLE_SHOTS[i].stage;
    host.free = (x, z, r) => Math.hypot(x - s0.x, z - s0.z) > r + 300;
    const dir = new TitleDirector(host);
    dir.jump(i, 0);
    expect(Math.hypot(ship.x - s0.x, ship.z - s0.z)).toBeGreaterThan(300);
    const k = TITLE_SHOTS.findIndex((s) => s.stage.fixed);
    host.free = () => false;
    dir.jump(k, 0);
    expect(Math.hypot(ship.x - TITLE_SHOTS[k].stage.x, ship.z - TITLE_SHOTS[k].stage.z)).toBeLessThan(0.01);
  });
});

describe('Startbildschirm 6.0: Überblendung und Wechsler', () => {
  it('die eingefrorene Ebene blendet 1,8 s aus und liegt unter den Menüs, ohne Zeiger zu fangen', () => {
    expect(TITLE_BLEND).toBe(1.8);
    expect(GHOST.fade).toBe(TITLE_BLEND * 1000);
    expect(GHOST.hold).toBeLessThanOrEqual(400);
    expect(GHOST.zoom).toBeGreaterThan(1);
    expect(GHOST.zoom).toBeLessThan(1.08);
  });
  it('blendet erst, wenn die neue Szene ihre ersten Bilder gezeichnet hat (ein stockendes erstes Bild springt nicht)', () => {
    const log: string[] = [], anim = { pause: () => { log.push('pause'); }, play: () => { log.push('play'); }, cancel: () => { log.push('cancel'); }, onfinish: null as (() => void) | null };
    const cv = { className: '', hidden: false, width: 0, height: 0, setAttribute: () => {}, getContext: () => ({ drawImage: () => {} }), animate: () => anim };
    const g = globalThis as { document?: unknown }, doc = g.document;
    g.document = { createElement: () => cv };
    try {
      const ghost = new TitleGhost({ appendChild: () => {} } as unknown as HTMLElement);
      ghost.drawn();
      expect(ghost.grab({ width: 64, height: 36 } as HTMLCanvasElement)).toBe(true);
      expect([log.join(), ghost.busy]).toEqual(['pause', true]);
      for (let k = 1; k < GHOST.frames; k++) { ghost.drawn(); expect(log.join()).toBe('pause'); }
      ghost.drawn(); ghost.drawn();
      expect(log.join()).toBe('pause,play');
      anim.onfinish?.();
      expect([ghost.busy, cv.width]).toEqual([false, 1]);
    } finally { g.document = doc; }
  });
  it('der Wechsler blättert im Kreis und nennt jede Szene', () => {
    expect(stepIndex(6, 1, 7)).toBe(0);
    expect(stepIndex(0, -1, 7)).toBe(6);
    const html = sceneBarHtml(new TitleDirector(fakeHost().host));
    for (const s of TITLE_SHOTS) expect(html).toContain(s.name);
    expect(html).not.toMatch(/ title="/);
  });
  it('jede Szene hat ihren Klang, und nur aus dem vorhandenen Bestand', () => {
    const ids = new Set<string>();
    for (const d of ['498a', '498b']) for (const id of Object.keys(JSON.parse(readFileSync(new URL(`../public/audio/${d}/manifest.json`, import.meta.url), 'utf8')).sounds)) ids.add(id);
    for (const s of TITLE_SHOTS) {
      const S = TITLE_SOUNDS[s.id];
      expect(Object.keys(S.beds).length, s.id).toBeGreaterThan(0);
      for (const id of [...Object.keys(S.beds), ...(S.calls ?? []).map((c) => c.id), ...(S.also ?? [])]) expect(ids.has(id), `${s.id}: ${id}`).toBe(true);
      // leise: die Musik bleibt im Vordergrund
      for (const v of Object.values(S.beds)) expect(v * TITLE_VOL).toBeLessThan(0.4);
    }
  });
});

describe('Heimatplatz des Schiffs', () => {
  it('liegt im freien Wasser vor dem Steg, auch für das größte Schiff (kein Hängen im Steg wie bei (0, 12))', () => {
    const town = BERNSTEINSEE.islands.find((i) => i.id === 'ankerglueck')!;
    // 4.9.6e: die Großinsel hat fünf Stege (Inselkoordinaten); der Heimatplatz hält von jedem Abstand und liegt über offener See
    for (const pier of ANKER_PIERS) {
      for (const cls of SHIP_CLASSES) {
        const f = { x: Math.sin(HOME_SPAWN.heading), z: Math.cos(HOME_SPAWN.heading) };
        for (const k of [-0.46, -0.3, 0, 0.3, 0.46]) {
          const px = HOME_SPAWN.x + f.x * cls.L * k, pz = HOME_SPAWN.z + f.z * cls.L * k;
          const d = distToSegment(px, pz, town.x + pier.ax, town.z + pier.az, town.x + pier.bx, town.z + pier.bz);
          expect(d, `${cls.id} bei k=${k}, Steg ${pier.id}`).toBeGreaterThan(pier.hw + cls.W * 0.5 + 0.35 + 8);
          // Wasser unter dem ganzen Rumpf (grobes Feld: offene See = −∞)
          expect(ankerHeight(px - town.x, pz - town.z), `${cls.id} bei k=${k}`).toBeLessThan(-3);
        }
      }
    }
    // der Bug zeigt zum Hafen: der Hauptsteg liegt voraus, sein Ende in Rufweite
    const main = ANKER_PIERS[0], tx = town.x + main.bx - HOME_SPAWN.x, tz = town.z + main.bz - HOME_SPAWN.z;
    expect(Math.hypot(tx, tz)).toBeGreaterThan(30); expect(Math.hypot(tx, tz)).toBeLessThan(90);
    expect(tx * Math.sin(HOME_SPAWN.heading) + tz * Math.cos(HOME_SPAWN.heading)).toBeGreaterThan(0);
  });
});
