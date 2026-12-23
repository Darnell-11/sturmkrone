// Startbildschirm 6.0: Wer schnell „Welt betreten“ wählt, darf nie auf Bilder des Titelbilds warten, die hinter dem Ladebild nicht mehr kommen.
import './helpers/domStub';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import { TitleStage, type TitleStageHost } from '../src/world/titleStage';

const stage = (live = true) => {
  const scene = new Scene(), host = { scene, live: () => live, upload: () => null, naval: () => null, shafts: () => {}, smoke: {}, mist: {}, camera: () => null };
  return { scene, s: new TitleStage(host as unknown as TitleStageHost) };
};
const part = () => { const g = new Group(); g.visible = false; g.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial())); return g; };
const settled = async (p: Promise<void>) => { let ok = false; void p.then(() => { ok = true; }); await Promise.resolve(); await Promise.resolve(); return ok; };

describe('Figuren laden erst, wenn sie angezogen sind (kalter Zwischenspeicher)', () => {
  type Leut = { holder: Group; dressed: boolean };
  type Innen = { crew: Leut[]; crewNew: Leut | null; crewWarm: number; primer: unknown; buildCrew(dt: number): boolean; advance(n: string, dt: number): boolean; late(): void; stop(): void; harbourUp: boolean };
  const mann = (dressed: boolean): Leut => { const holder = part(); holder.position.z = -20; return { holder, dressed }; };
  const buehne = (leute: Leut[], live = true) => {
    const warm: unknown[] = [], scene = new Scene();
    const host = { scene, live: () => live, upload: () => null, naval: () => null, shafts: () => {}, smoke: {}, mist: {}, camera: () => null, assets: () => ({ loaded: true }), heavy: () => [], folk: () => leute, lampShadow: () => {}, warm: (o: unknown) => { warm.push(o); }, warmed: (o: unknown) => { warm.push(o); return Promise.resolve(); } };
    return { warm, scene, s: new TitleStage(host as unknown as TitleStageHost) as unknown as Innen };
  };

  it('Achterdeck: der zuletzt gebaute Mann wartet auf seine Kleidung, erst dann wird er übersetzt und vorgeladen', async () => {
    const { s, warm } = buehne([]), c = mann(false);
    s.crew = [c, c, c, c, c]; s.crewNew = c;
    for (let k = 0; k < 60; k++) expect(s.buildCrew(0.1)).toBe(false);
    expect(warm, 'nackt wird nichts übersetzt').toEqual([]);
    c.dressed = true;
    expect(s.buildCrew(0.1)).toBe(false);
    expect([warm, s.crewNew]).toEqual([[c.holder], null]);
    await Promise.resolve(); await Promise.resolve();
    let n = 0; while (!s.buildCrew(0.1) && n++ < 40) s.late();
    expect(n, 'danach steht das Deck').toBeLessThan(40);
  });

  it('Achterdeck: kommt die Kleidung nie an, geht es nach 40 s trotzdem weiter', () => {
    const { s, warm } = buehne([]), c = mann(false);
    s.crew = [c, c, c, c, c]; s.crewNew = c;
    let t = 0; while (!warm.length && t < 60) { s.buildCrew(0.5); t += 0.5; }
    expect(t).toBeGreaterThanOrEqual(40); expect(t).toBeLessThan(42);
  });

  it('Hafen: die Leute der Stadt kommen einzeln an die Reihe, wer noch nicht angezogen ist, zuletzt', () => {
    const a = mann(true), b = mann(false), c = mann(true), { s, warm } = buehne([a, b, c]);
    s.harbourUp = true;
    for (let k = 0; k < 30; k++) { expect(s.advance('hafen', 0.016)).toBe(false); s.late(); }
    expect(new Set(warm)).toEqual(new Set([a.holder, c.holder]));
    b.dressed = true;
    let n = 0; while (!s.advance('hafen', 0.016) && n++ < 40) s.late();
    expect(warm.at(-1)).toBe(b.holder);
    expect([a, b, c].map((x) => [x.holder.visible, !!x.holder.userData.priming, x.holder.position.y]), 'nichts bleibt stehen').toEqual([[false, false, 0], [false, false, 0], [false, false, 0]]);
  });

  it('verlässt man den Startbildschirm mitten im Vorladen, steht jede Figur wieder wie vorher', () => {
    const a = mann(true), { s } = buehne([a]);
    s.harbourUp = true;
    let n = 0; while (!a.holder.userData.priming && n++ < 20) { s.advance('hafen', 0.016); s.late(); }
    expect([a.holder.visible, a.holder.position.y]).toEqual([true, -900]);
    s.stop();
    expect([a.holder.visible, a.holder.userData.priming, a.holder.position.y, a.holder.children[0].frustumCulled]).toEqual([false, false, 0, true]);
  });
});

describe('Welt-Teile hinter dem Titelbild laden', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] }); });
  afterEach(() => { vi.useRealTimers(); });

  it('lädt in Portionen, solange der Startbildschirm läuft; `rush` gibt alles sofort frei', async () => {
    const { s, scene } = stage();
    s.arm();
    const p = s.cradle(part());
    expect([await settled(p), scene.children.length]).toEqual([false, 1]);
    s.rush();
    expect([await settled(p), scene.children.length]).toEqual([true, 0]);
  });

  it('auch wenn das Vorwärmen erst NACH „Welt betreten“ fertig wird (`arm` nach `rush`), wartet nichts', async () => {
    const { s, scene } = stage();
    s.rush(); s.arm();
    expect(s.gentle).toBe(false);
    expect([await settled(s.cradle(part())), scene.children.length]).toEqual([true, 0]);
  });

  it('bleiben die Bilder des Startbildschirms aus, löst sich das Warten von selbst', async () => {
    const { s } = stage();
    s.arm();
    const p = s.cradle(part());
    vi.advanceTimersByTime(3000); expect(await settled(p)).toBe(false);
    vi.advanceTimersByTime(4000); expect(await settled(p)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ohne laufenden Startbildschirm wird nie gewartet', async () => { const { s } = stage(false); s.arm(); expect(await settled(s.cradle(part()))).toBe(true); });
});
