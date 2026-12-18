// 4.93A-Fix – Prüfungen: Instanz-Pools mit Hüllkugel (Zero-GC), gemeinsamer Shader-Pool, AssetStreamingPool (LRU, Bereiche, dispose),
// 3-Takt-Aufbau der Ultimates, mehrtaktige Manga-Tusche-Frames, Kampfmodus-Sperre (Gesetz 3), 4-Stufen-Kamera, Blender-Effekt-Netze.
import { describe, expect, it } from 'vitest';
import { BoxGeometry, Color, DoubleSide, FrontSide, InstancedBufferAttribute, InstancedMesh, Material, MeshBasicMaterial, Quaternion, Scene, Vector3 } from 'three';
import { InstancedFxPool } from '../src/render/instancedFxPool';
import { SHADER_BUDGET, installShaderPool, poolMaterial, singlePass, shaderPoolStats } from '../src/render/shaderPool';
import { AssetStreamingPool, ASSET_BUDGET, RAM_LIMIT_MB, geometryBytes } from '../src/core/assetStreamingPool';
import {
  CHARGE_BEATS, CHARGE_END, DIRECTOR_TIMELINES, EndgameDirector, MANGA, MANGA_SEQUENCES, chargeBeatAt, mangaMs, phaseAt,
} from '../src/graphics/endgameDirector';
import { ULTIMATE_CINEMATICS, UltimateCinematics, makeAnchors, makeCam } from '../src/graphics/ultimateCinematics';
import { AnimeImpactRig, IMPACT } from '../src/graphics/animeImpactRig';
import { AnimeImpactOverlay, mangaFilterId, mangaTables } from '../src/ui/animeImpactOverlay';
import { CombatModeGate, HELM_RANGE } from '../src/combat/combatModes';
import { SEA_ART } from '../src/data/seaArts';
import { CAM_FEEL, CAM_STAGES, PORTRAIT_FOV, ShoulderCamRig, camStageOf } from '../src/graphics/shoulderCamRig';
import { CataclysmFx } from '../src/combat/cataclysmFx';
import { vfxMaterial } from '../src/graphics/animeVfxForge';
import { remoteShake, REMOTE_ACT } from '../src/world/remoteActionStage';
import { readFileSync } from 'node:fs';
// @ts-expect-error – reines Node-Skript ohne Typen
import { auditVfxGlb } from '../scripts/audit-vfx-glb.mjs';

const Q = new Quaternion();
const VFX_KEY = 'emberSpark' as const;

describe('Instanz-Pool der Kampf-Effekte (Zero-GC, Hüllkugel)', () => {
  it('schreibt Teile, setzt Zahl und eine Hüllkugel, die alle Teile umschließt; volle Pools nehmen nichts mehr an', () => {
    const geo = new BoxGeometry(1, 1, 1);
    const pool = new InstancedFxPool(geo, new MeshBasicMaterial(), 4, 'test');
    expect(pool.mesh.frustumCulled).toBe(true);
    pool.begin();
    pool.putTRS(0, 0, 0, Q, 1, 1, 1, 1, 0, 0);
    pool.putTRS(10, 2, -4, Q, 2, 2, 2, 0, 1, 0);
    pool.putAxes(3, 0, 0, 0, 3, 0, 0, 0, 3, -6, 0, 5, 0, 0, 1);
    pool.end();
    expect(pool.mesh.count).toBe(3);
    expect(pool.mesh.visible).toBe(true);
    const s = pool.mesh.boundingSphere!;
    for (const [x, y, z, r] of [[0, 0, 0, 0.87], [10, 2, -4, 1.74], [-6, 0, 5, 2.6]]) {
      expect(Math.hypot(x - s.center.x, y - s.center.y, z - s.center.z) + r, `${x},${y},${z}`).toBeLessThanOrEqual(s.radius + 1e-6);
    }
    // die genaue Rechnung von three.js liegt innerhalb der mitgeführten (konservativen) Kugel
    const r0 = s.radius;
    pool.computeBoundingSphere();
    expect(pool.mesh.boundingSphere!.radius).toBeLessThanOrEqual(r0 + 1e-6);
    pool.begin();
    for (let i = 0; i < 6; i++) pool.putTRS(i, 0, 0, Q, 1, 1, 1, 1, 1, 1);
    pool.end();
    expect(pool.mesh.count).toBe(4);
    pool.begin(); pool.end();
    expect(pool.mesh.visible).toBe(false);
  });

  it('der Effekt-Pool (Kataklysmus) prüft den Bildausschnitt über die Hüllkugel der lebenden Teile', () => {
    const fx = new CataclysmFx(new Scene());
    const b = fx.brush;
    b.reset().at(120, 4, -80).size(2, 2, 2).span(1);
    fx.emit('spark');
    fx.update(0.016);
    const m = fx.meshesOf('spark')[0];
    expect(m.frustumCulled).toBe(true);
    expect(m.count).toBe(1);
    const s = m.boundingSphere!;
    expect(Math.hypot(s.center.x - 120, s.center.y - 4, s.center.z + 80)).toBeLessThan(1e-6);
    expect(s.radius).toBeGreaterThan(1);
  });
});

describe('Gemeinsamer Shader-Pool', () => {
  it('Budget 167 (4.9.5b); durchscheinende doppelseitige Materialien zeichnen in EINEM Durchgang (Effekt-Schmiede ab Werk)', () => {
    expect(SHADER_BUDGET).toBe(167);
    const m = new MeshBasicMaterial({ transparent: true, side: DoubleSide });
    expect(singlePass(m).forceSinglePass).toBe(true);
    const keep = new MeshBasicMaterial({ transparent: true, side: DoubleSide });
    keep.userData.twoPass = true;
    expect(singlePass(keep).forceSinglePass).toBe(false);
    expect(singlePass(new MeshBasicMaterial({ side: FrontSide })).forceSinglePass).toBe(false);
    for (const blend of ['add', 'ink', 'solid'] as const) expect(vfxMaterial(VFX_KEY, blend).forceSinglePass, blend).toBe(true);
  });

  it('Sicherheitsnetz: vor dem Zeichnen wird jedes durchscheinende doppelseitige Material einpassig; Schatten ohne Instanzfarbe', () => {
    installShaderPool();
    const m = new MeshBasicMaterial({ transparent: true, side: DoubleSide });
    expect(m.forceSinglePass).toBe(false);
    (m as Material & { onBeforeRender: (...a: unknown[]) => void }).onBeforeRender();
    expect(m.forceSinglePass).toBe(true);
    const im = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 2);
    im.instanceColor = new InstancedBufferAttribute(new Float32Array(6), 3);
    const col = im.instanceColor;
    const strips = shaderPoolStats.shadowStrips;
    im.onBeforeShadow(null as never, null as never, null as never, null as never, im.geometry, null as never, null as never);
    expect(im.instanceColor).toBeNull();
    expect(shaderPoolStats.shadowStrips).toBe(strips + 1);
    im.onAfterShadow(null as never, null as never, null as never, null as never, im.geometry, null as never, null as never);
    expect(im.instanceColor).toBe(col);
  });

  it('poolMaterial: gleicher Schlüssel → dasselbe Material', () => {
    const a = poolMaterial('test:stage-light', () => new MeshBasicMaterial({ color: new Color('#ffcc88'), transparent: true, side: DoubleSide }));
    const b = poolMaterial('test:stage-light', () => new MeshBasicMaterial());
    expect(a).toBe(b);
    expect(a.forceSinglePass).toBe(true);
  });
});

describe('AssetStreamingPool (LRU, Bereiche, dispose)', () => {
  const mk = (budget = 100) => { const p = new AssetStreamingPool(budget); let t = 0; p.now = () => (t += 1); return p; };

  it('gleichzeitige Anfragen laden einmal; Treffer, Fehlschläge und Größe werden gezählt', async () => {
    const pool = mk();
    let loads = 0;
    const load = async () => { loads++; return { n: 7 }; };
    const [a, b] = await Promise.all([pool.get('x', load, { bytes: () => 30 }), pool.get('x', load, { bytes: () => 30 })]);
    expect(a).toBe(b);
    expect(loads).toBe(1);
    expect(pool.stats.inflightHits).toBe(1);
    await pool.get('x', load);
    expect(pool.stats.hits).toBe(1);
    expect(pool.stats.bytes).toBe(30);
    await expect(pool.get('kaputt', async () => { throw new Error('404'); })).rejects.toThrow('404');
    expect(pool.has('kaputt')).toBe(false);
    expect(pool.stats.failed).toBe(1);
  });

  it('Bereich verlassen entsorgt, was keinem anderen Bereich gehört; festgehaltene Einträge bleiben', async () => {
    const pool = mk();
    const gone: string[] = [];
    const opts = (scope: string, pin = false) => ({ scope, pin, bytes: () => 10, dispose: (v: { id: string }) => gone.push(v.id) });
    await pool.get('a', async () => ({ id: 'a' }), opts('preview'));
    await pool.get('b', async () => ({ id: 'b' }), opts('preview'));
    await pool.get('b', async () => ({ id: 'b' }), opts('class:faust'));
    await pool.get('c', async () => ({ id: 'c' }), opts('preview', true));
    expect(pool.leaveScope('preview')).toBe(1);
    expect(gone).toEqual(['a']);
    expect(pool.has('b')).toBe(true);
    expect(pool.has('c')).toBe(true);
    pool.leaveScope('class:faust');
    expect(gone).toEqual(['a', 'b']);
    expect(pool.stats.bytes).toBe(10);
    expect(pool.bytesByScope()).toEqual({});
  });

  it('über dem Budget verdrängt LRU die am längsten unbenutzten freien Einträge', async () => {
    const pool = mk(25);
    const gone: string[] = [];
    const opts = { scope: 'lru', bytes: () => 10, dispose: (v: string) => gone.push(v) };
    await pool.get('eins', async () => 'eins', opts);
    await pool.get('zwei', async () => 'zwei', opts);
    pool.peek('eins');
    await pool.get('drei', async () => 'drei', opts);
    expect(gone).toEqual(['zwei']);
    expect(pool.stats.bytes).toBeLessThanOrEqual(25);
    expect(pool.stats.evictions).toBe(1);
    expect(ASSET_BUDGET.mobile).toBeLessThan(ASSET_BUDGET.desktop);
    expect(RAM_LIMIT_MB).toBe(900);
    expect(geometryBytes(new BoxGeometry() as never)).toBeGreaterThan(0);
  });
});

describe('3-Takt-Aufbau der Ultimates (Akt 1: 0,00 – 1,05 s)', () => {
  it('drei Takte: Nahaufnahme −11° → Spiral-Orbit 120° → Apex −14° mit 55 ms Totenstille', () => {
    expect(CHARGE_END).toBe(1.05);
    expect(CHARGE_BEATS.map((b) => b.id)).toEqual(['heroClose', 'spiralOrbit', 'apexOverload']);
    expect(CHARGE_BEATS[0].from).toBe(0);
    expect(CHARGE_BEATS[2].to).toBe(1.05);
    for (let i = 1; i < 3; i++) expect(CHARGE_BEATS[i].from).toBe(CHARGE_BEATS[i - 1].to);
    expect(CHARGE_BEATS[0].fov).toBe(-11);
    expect(CHARGE_BEATS[1].orbitDeg).toBe(120);
    expect(CHARGE_BEATS[2].fov).toBe(-14);
    expect(CHARGE_BEATS[2].silenceMs).toBe(55);
    expect(chargeBeatAt(0.1)).toBe(0);
    expect(chargeBeatAt(0.5)).toBe(1);
    expect(chargeBeatAt(1.0)).toBe(2);
    expect(chargeBeatAt(1.06)).toBe(-1);
  });

  it('alle drei Ultimates (beide Faustkämpfer, Himmelssturz): Akt 1 endet bei 1,05 s, die Regie führt die Takte', () => {
    for (const id of ['sturmfaust.u', 'erdspalter.u', 'kosmos.u'] as const) {
      const tl = DIRECTOR_TIMELINES[id];
      expect(tl.t1, id).toBe(1.05);
      expect(tl.charge, id).toHaveLength(3);
      expect(tl.apexSilenceMs, id).toBe(55);
      expect(tl.stages[0].to, id).toBe(1.05);
      expect(tl.total, id).toBeLessThanOrEqual(4.2);
      expect(phaseAt(tl, 1.04)).toBe('aufbau');
      const d = new EndgameDirector();
      d.begin(id, 'foot');
      const seen = { beat0: false, beat1: false, beat2: false, silence: 0, fovEnd1: 0, fovEnd3: 0, orbit: 0 };
      for (let t = 0; t < 1.05; t += 0.005) {
        d.update(0.005);
        if (d.phase !== 'aufbau') break;
        if (d.chargeBeat === 0) seen.beat0 = true;
        if (d.chargeBeat === 1) { seen.beat1 = true; seen.orbit = Math.max(seen.orbit, d.orbitK); }
        if (d.chargeBeat === 2) seen.beat2 = true;
        if (d.silenceOn) seen.silence += 5;
        if (d.t <= 0.35) seen.fovEnd1 = d.fovDelta;
        seen.fovEnd3 = d.fovDelta;
      }
      expect(seen.beat0 && seen.beat1 && seen.beat2, id).toBe(true);
      expect(seen.fovEnd1, id).toBeCloseTo(-11, 0);
      expect(seen.fovEnd3, id).toBeLessThan(-13.5);
      expect(seen.orbit, id).toBeGreaterThan(0.95);
      expect(seen.silence, id).toBeGreaterThanOrEqual(45);
      expect(seen.silence, id).toBeLessThanOrEqual(60);
    }
  });

  it('Kamera: drei nahtlose Einstellungen in Akt 1, Sichtfeld −11° und −14°, Orbit über 120°', () => {
    const A = makeAnchors();
    A.yaw = 0.4;
    for (const p of [A.origin, A.feet, A.chest, A.head, A.hand, A.hip, A.threat, A.impact, A.path, A.sky]) p.y = 1;
    A.chest.y = 1.4; A.head.y = 1.7;
    for (const kind of ['fistStorm', 'oceanSplit', 'skyfall'] as const) {
      const def = ULTIMATE_CINEMATICS[kind];
      expect(def.dur[0], kind).toBe(1.05);
      const ch = def.kino!.charge!;
      expect(ch, kind).toHaveLength(3);
      const dir = new UltimateCinematics();
      (dir as unknown as { def: typeof def }).def = def;
      const at = (t: number) => { const c = makeCam(); dir.keyPose(0, t / def.dur[0], A, c, { yaw: 0, mirror: false, lift: 0, pull: 1, free: 1 }); return c; };
      const fov0 = at(0).fov;
      expect(at(0.3499).fov - fov0, kind).toBeCloseTo(-11, 0);
      expect(at(1.0499).fov - fov0, kind).toBeCloseTo(-14, 0);
      // Übergänge ohne Sprung (< 2 cm)
      for (const tb of [0.35, 0.75]) {
        const a = at(tb - 1e-4), b = at(tb + 1e-4);
        expect(Math.hypot(a.px - b.px, a.py - b.py, a.pz - b.pz), `${kind} @${tb}`).toBeLessThan(0.02);
      }
      // Takt 2 dreht um 120° um die Figur
      const daz = ch[1].to.az - ch[1].from.az;
      expect(Math.abs(daz) * 180 / Math.PI, kind).toBeGreaterThan(115);
      expect(Math.abs(daz) * 180 / Math.PI, kind).toBeLessThan(125);
    }
  });
});

describe('Mehrtaktige Manga-Tusche-Frames (200 – 250 ms, Tiefschwarz + Papierweiß + 1 Signalfarbe, Mikro-Hit-Stop 0,02)', () => {
  it('drei Folgen: 3-Takt-Blitz-Stakkato, 2-Takt-Tektonik-Bruch, 3-Takt-Kataklysmus', () => {
    expect(MANGA.black).toBe('#050508');
    expect(MANGA.paper).toBe('#FFFFFF');
    expect(MANGA.microStop).toBe(0.02);
    expect(MANGA_SEQUENCES['sturmfaust.u'].beats).toHaveLength(3);
    expect(MANGA_SEQUENCES['erdspalter.u'].beats).toHaveLength(2);
    expect(MANGA_SEQUENCES['kosmos.u'].beats).toHaveLength(3);
    for (const id of ['sturmfaust.u', 'erdspalter.u', 'kosmos.u'] as const) {
      const q = MANGA_SEQUENCES[id], tl = DIRECTOR_TIMELINES[id];
      expect(mangaMs(q), id).toBeGreaterThanOrEqual(200);
      expect(mangaMs(q), id).toBeLessThanOrEqual(250);
      expect(tl.impactMs, id).toBe(mangaMs(q));
      expect(tl.hitStop, id).toBe(0.02);
      expect(tl.manga, id).toBe(q);
      for (let i = 1; i < q.beats.length; i++) expect(q.beats[i].pol, `${id} Takt ${i}`).not.toBe(q.beats[i - 1].pol);
    }
    expect(IMPACT.msMax).toBe(250);
  });

  it('das Rig zeigt Takt für Takt im Wechsel; jeder Takt ist ein eigener Schlag', () => {
    const rig = new AnimeImpactRig();
    const q = MANGA_SEQUENCES['sturmfaust.u'];
    rig.impactBeats(q.beats, q.signal);
    const seq0 = rig.timedSeq;
    const modes: string[] = [];
    for (let i = 0; i < 30; i++) { const m = rig.frame(1 / 60); if (m !== 'none') modes.push(m); }
    expect(modes[0]).toBe('mangaInv');
    expect(modes).toContain('manga');
    expect(rig.timedSeq - seq0).toBe(2);
    expect(rig.shownMs).toBeGreaterThanOrEqual(210);
    expect(rig.shownMs).toBeLessThanOrEqual(240);
    expect(rig.signal).toBe(q.signal);
  });

  it('Bildschicht: SVG-Filter mit genau drei Farben – Tiefschwarz, Signalfarbe, Papierweiß', () => {
    const [r, g, b] = mangaTables('#FFB21E', false);
    const cols = new Set<string>();
    const rs = r.split(' '), gs = g.split(' '), bs = b.split(' ');
    for (let i = 0; i < 5; i++) cols.add(`${rs[i]}|${gs[i]}|${bs[i]}`);
    expect(cols.size).toBe(3);
    expect(cols.has(`${Math.round(5 / 255 * 1e4) / 1e4}|${Math.round(5 / 255 * 1e4) / 1e4}|${Math.round(8 / 255 * 1e4) / 1e4}`)).toBe(true);
    expect(cols.has('1|1|1')).toBe(true);
    expect(mangaTables('#FFB21E', true)[0].split(' ').reverse().join(' ')).toBe(r);
    expect(AnimeImpactOverlay.filterOf('manga', 0, '#2EC8FF')).toContain(`url(#${mangaFilterId('#2EC8FF', false)})`);
    expect(AnimeImpactOverlay.filterOf('mangaInv', 0, '#2EC8FF')).toContain(`url(#${mangaFilterId('#2EC8FF', true)})`);
  });

  it('Mitspieler: kein fremder Vollbild-Frame, Kamera-Stoß nur unter 90 m', () => {
    expect(REMOTE_ACT.shakeRange).toBe(90);
    expect(remoteShake(95, 1)).toBe(0);
    expect(remoteShake(40, 1)).toBeGreaterThan(0);
  });
});

describe('Kampfmodus-Trennung (Gesetz 3) und 4-Stufen-Kamera', () => {
  it('am Steuerrad nur Schiffe bis 650 m, zu Fuß nur Fußgegner (Schiffsrümpfe lassen Angriffe abprallen)', () => {
    const gate = new CombatModeGate();
    gate.set('helm');
    expect(gate.allows('footEnemy')).toBe(false);
    expect(gate.allows('troop')).toBe(false);
    expect(gate.allows('ship')).toBe(true);
    expect(gate.inHelmRange(640)).toBe(true);
    expect(gate.inHelmRange(660)).toBe(false);
    expect(HELM_RANGE).toBe(SEA_ART.range);
    gate.set('foot');
    expect(gate.allows('footEnemy')).toBe(true);
    expect(gate.allows('ship')).toBe(false);
    expect(gate.deflect()).toBe(true);
    expect(gate.stats.blocked).toBe(3);
  });

  it('vier Stufen mit den Vorgaben; Übergänge weich, Steuerrad in 0,35 s', () => {
    // 4.9.8c-7: Black-Flag-Kamera (Erkundung 3,1 m, Nahkampf 3,25 m)
    expect(CAM_STAGES.explore.dist).toBe(3.1);
    expect(CAM_STAGES.explore.fov).toBe(58);
    expect(CAM_STAGES.melee.dist).toBe(3.25);
    expect(CAM_STAGES.deckBattle.yawOffset).toBeGreaterThan(0.3);
    expect(CAM_STAGES.deckBattle.height).toBeGreaterThan(CAM_STAGES.melee.height);
    expect(CAM_STAGES.helm.fov).toBe(62);
    expect(CAM_STAGES.helm.blend).toBe(0.35);
    expect(camStageOf({ onFoot: true, sailing: false, combatK: 0, onDeck: false, boarding: false })).toBe('explore');
    expect(camStageOf({ onFoot: true, sailing: false, combatK: 0.8, onDeck: false, boarding: false })).toBe('melee');
    expect(camStageOf({ onFoot: true, sailing: false, combatK: 0.1, onDeck: true, boarding: true })).toBe('deckBattle');
    expect(camStageOf({ onFoot: false, sailing: true, combatK: 0, onDeck: false, boarding: false })).toBe('helm');
    const rig = new ShoulderCamRig();
    rig.setStage('helm');
    rig.update(0.1);
    expect(rig.fov).toBeGreaterThan(58);
    expect(rig.fov).toBeLessThan(62);
    for (let i = 0; i < 4; i++) rig.update(0.1);
    expect(rig.fov).toBe(62);
    expect(rig.fovFor(true)).toBe(62 + PORTRAIT_FOV);
    rig.setStage('melee');
    for (let i = 0; i < 10; i++) rig.update(0.1, 1, true, 2);
    expect(rig.dist).toBe(3.25);
    expect(Math.abs(rig.roll)).toBeGreaterThan(0.03);
    rig.punch(1);
    expect(rig.fovFor(false)).toBeCloseTo(60 + CAM_FEEL.punchFov, 5);
    expect(rig.distFor(1)).toBeLessThan(3.25);
    for (let i = 0; i < 20; i++) rig.update(0.05);
    expect(rig.punchK).toBe(0);
  });
});

describe('Blender-Effekt-Netze und Figuren-Schatten', () => {
  it('alle .glb (4.93B-1: sechs mit den Schnittbögen des Säbels): Teile vollständig, R Kern / G Aura / B Phase belegt, Phase am UV-Lauf, Shader-Teilen', async () => {
    const { files, problems } = await auditVfxGlb();
    expect(files).toHaveLength(6);
    expect(problems).toEqual([]);
  }, 30000);

  it('kleine und durchscheinende Gesichtsteile werfen keinen Schatten (Schwelle 0,18 m)', () => {
    const src = readFileSync(new URL('../src/entities/character/character.ts', import.meta.url), 'utf-8');
    expect(src).toContain('export const FACE_SHADOW_MIN_R = 0.18;');
    // 4.9.8b-MemOpt: die Regel galt den einzelnen Gesichtsnetzen der VRoid-Figur (Pfad entfernt); Hero-Figuren malen Augen, Brauen und Mund
    // auf die Gesichtshaut (heroFace) und haben keine eigenen Gesichtsnetze mehr
    expect(src).not.toContain('initVroid');
    // entfernte Figuren zeichnen diese Teile gar nicht (Renderer.shadowLod)
    expect(readFileSync(new URL('../src/render/renderer.ts', import.meta.url), 'utf-8')).toContain('export const FACE_DETAIL_RANGE = 24;');
    void Vector3;
  });
});
