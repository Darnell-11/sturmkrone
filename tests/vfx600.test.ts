import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AdditiveBlending, BufferGeometry, Color, CustomBlending, DstAlphaFactor, MeshBasicMaterial as Basic, OneFactor, PerspectiveCamera, Scene, SrcAlphaFactor, type Mesh, type MeshBasicMaterial } from 'three';
import { smokeMask } from '../src/world/smoke';
import { DECAL_CELL, DecalSystem, type DecalKind } from '../src/render/decals';
import { CRYSTAL_FOOT, crystalGeometry, crystalRockGeometry } from '../src/world/fajiCrystal';
import { VFX_PAL, VFX_PALETTES, VFX_PAL_COUNT, battleMaterial, flipbookMaterial } from '../src/vfx/aaaVfxShaders';
import { BATTLE, BATTLE_IDS, FLIPBOOK, FLIPBOOK_IDS, MODE, SIGN, SEA_CELL, SEA_GRID_MAX, flipbookOpts, resetOpts, seaGridOf, seaLiftOf, sheetOf } from '../src/render/vfxFlipbookPool';
import { GroundSigns, SIGN_CAP, rimWidth } from '../src/vfx/groundSigns';
import { BattleFx, BATTLE_FX, type BattleFxHost } from '../src/vfx/battleFx';
import { ELEMENT_PAL, FIST_HAND, elementImpact, fistLance, galeBurst, galeDome, palOfHex, windShade } from '../src/vfx/elementVfx';
import { DebrisSystem, barrelGeo, crateGeo, ragGeo, shardGeo, stoneGeo } from '../src/world/debris';
import { SLAB_ROW, brokenRock, slabRow } from '../src/vfx/brokenRock';
import { FX_PRIMS, PRIM_LOOK } from '../src/combat/cataclysmFx';
import { zoneContains } from '../src/combat/zones';
import { coinPileGeo, cutGemGeo, sackGeo } from '../src/combat/lootGeo';
import { HEARTH, HearthSmoke, hearthShare } from '../src/vfx/hearthSmoke';

describe('6.0 – Schaum auf den Wellen', () => {
  it('große Flächen bekommen ein feineres Netz, damit die Dünung keine geraden Kanten hineinschneidet', () => {
    expect(seaGridOf(3)).toBe(2);
    expect(seaGridOf(14)).toBe(4);
    for (const s of [2, 6, 12, 20, 24]) expect(s / seaGridOf(s)).toBeLessThanOrEqual(SEA_CELL + 1e-6);
    expect(seaGridOf(200)).toBe(SEA_GRID_MAX);
    // ein Schaumkragen um eine Kiste (3 m) liegt höchstens handbreit über dem Wasser, große Ringe behalten ihren Abstand zur Dünung
    expect(seaLiftOf(3)).toBeLessThan(0.1); expect(seaLiftOf(14)).toBeGreaterThan(0.2); expect(seaLiftOf(24)).toBeCloseTo(0.13 + 0.03 * SEA_GRID_MAX, 5);
  });
});


// Update 6.0 (1.4): kein Effekt darf mehr eine glatte Kugel, Scheibe oder ein runder Punkt sein. Alles läuft über vorab angelegte Pools und den
// vorhandenen Flipbook-Shader (kein neues Programm).

const src = (p: string) => readFileSync(p, 'utf8');
const vfx = 'public/assets/vfx/';

describe('6.0 – Gefechts-Atlas', () => {
  const man = JSON.parse(src(vfx + 'manifest.json'));

  it('alle Bilderserien liegen als 4 × 4 Bogen vor und passen in den Atlas', () => {
    expect(BATTLE.cols * BATTLE.rows).toBeGreaterThanOrEqual(BATTLE_IDS.length * FLIPBOOK.frames);
    for (const id of BATTLE_IDS) {
      const a = man.atlases[id];
      expect(a, id).toBeTruthy();
      expect([a.cols, a.rows, a.frames], id).toEqual([4, 4, 16]);
      expect(existsSync(vfx + a.file), id).toBe(true);
      expect(sheetOf(id).set, id).toBe(1);
    }
    for (const id of FLIPBOOK_IDS) expect(sheetOf(id).set, id).toBe(0);
  });

  it('kein Bild einer Serie stößt an den Zellrand (sonst scheint die Nachbarzelle durch) und keines ist leer', () => {
    for (const id of BATTLE_IDS) for (const [i, s] of (man.atlases[id].stats as { cover: number; edge: number }[]).entries()) {
      if (id !== 'ground_signs') expect(s.edge, `${id} ${i}`).toBeLessThan(0.02);
      expect(s.cover, `${id} ${i}`).toBeGreaterThan(0.004);
    }
  });

  it('die Effektbilder bleiben klein', () => {
    const mb = readdirSync(vfx).filter((f) => f.endsWith('.webp')).reduce((n, f) => n + statSync(vfx + f).size, 0) / 1048576;
    expect(mb).toBeLessThan(7);
  });

  it('zweites Material, aber dasselbe Programm: gleiche Quelle, gleiche Schalter, keine eigenen Defines', () => {
    const a = flipbookMaterial(), b = battleMaterial();
    expect(b).not.toBe(a);
    expect(b.vertexShader).toBe(a.vertexShader);
    expect(b.fragmentShader).toBe(a.fragmentShader);
    expect(b.defines).toEqual(a.defines);
    for (const k of ['transparent', 'depthWrite', 'fog', 'lights', 'toneMapped', 'side', 'blending', 'forceSinglePass'] as const) expect(b[k], k).toBe(a[k]);
  });

  it('jede Palette hat drei Stufen, die Nummern sind lückenlos', () => {
    expect(Object.values(VFX_PAL).sort((x, y) => x - y)).toEqual(Array.from({ length: VFX_PAL_COUNT }, (_, i) => i));
    for (const k of Object.keys(VFX_PAL) as (keyof typeof VFX_PAL)[]) expect(VFX_PALETTES[k], k).toHaveLength(3);
  });

  it('Pinsel wird vollständig zurückgesetzt', () => {
    const o = flipbookOpts();
    o.mode = MODE.up; o.delay = 0.4; o.wide = 3; o.yaw = -1; o.pal = 7; o.alpha = 0.2;
    expect(resetOpts(o)).toEqual(flipbookOpts());
  });
});

describe('6.0 – Bodenzeichen', () => {
  const cam = () => { const g = new GroundSigns(); g.ground = (x, z) => 2 + x * 0.05 + z * 0.02; g.sea = () => 0; return g; };

  it('jede Form zeichnet Rand, Fläche und Front; nichts Neues je Bild', () => {
    const g = cam();
    const s = [g.open('circle', 0, 2, 0, 0, 4), g.open('ring', 20, 3, 0, 0, 6, { inner: 3 }), g.open('line', 40, 4, 0, 1, 12, { width: 3 }), g.open('cone', 60, 5, 0, 0, 8, { arc: 1.6 })];
    for (const q of s) { expect(q).toBeTruthy(); q!.k = 0.5; }
    g.update(0.2);
    expect(g.stats.alive).toBe(4);
    expect(g.stats.quads).toBeGreaterThan(80);
    const buf = g.mesh.geometry.getAttribute('position').array;
    g.update(0.1);
    expect(g.mesh.geometry.getAttribute('position').array).toBe(buf);
    g.mesh.geometry.dispose();
  });

  it('liegt auf dem Gelände, klettert aber keine Mauer hoch', () => {
    const g = new GroundSigns();
    g.ground = (x) => (x > 3 ? 40 : 2);
    const s = g.open('circle', 0, 2, 0, 0, 5)!;
    s.k = 0.5; g.update(0.2);
    let top = -9;
    const p = g.mesh.geometry.getAttribute('position').array as Float32Array;
    for (let i = 0; i < g.stats.quads * 4; i++) top = Math.max(top, p[i * 3 + 1]);
    expect(top).toBeLessThan(2 + 0.6 + 5 * 0.4 + 0.5);
    expect(top).toBeGreaterThan(2);
  });

  it('die Fläche der Warnung deckt genau die Trefferfläche', () => {
    const g = cam(), R = 6;
    const s = g.open('circle', 10, 2, -4, 0, R)!;
    s.k = 1; g.update(0.2);
    const p = g.mesh.geometry.getAttribute('position').array as Float32Array;
    let far = 0;
    for (let i = 0; i < g.stats.quads * 4; i++) far = Math.max(far, Math.hypot(p[i * 3] - 10, p[i * 3 + 2] + 4));
    expect(far).toBeGreaterThanOrEqual(R - 0.01);
    expect(far).toBeLessThan(R + rimWidth(R) * 0.2);
    const spec = { shape: 'circle', size: R } as unknown as Parameters<typeof zoneContains>[0]['spec'];
    expect(zoneContains({ spec, x: 10, z: -4, yaw: 0 }, 10 + R - 0.2, -4, 0)).toBe(true);
    expect(zoneContains({ spec, x: 10, z: -4, yaw: 0 }, 10 + R + 0.5, -4, 0)).toBe(false);
  });

  it('Kegel: Schenkel und Ecken bleiben auf der Fläche, keine Rechtecke stehen über Spitze oder Bogen hinaus', () => {
    for (const arc of [0.7, 1.6, 2.6]) {
      const g = cam(), R = 7, s = g.open('cone', 3, 5, 1, 0, R, { arc })!;
      s.k = 0.6; g.update(0.2);
      const p = g.mesh.geometry.getAttribute('position').array as Float32Array;
      let far = 0, side = 0, ink = 0;
      for (let i = 0; i < g.stats.quads * 4; i++) {
        const x = p[i * 3] - 3, z = p[i * 3 + 2] - 1, r = Math.hypot(x, z);
        far = Math.max(far, r);
        // Abstand vor der Kante des Kegels (Zacken und Ruß dürfen nur einen Fingerbreit überstehen)
        if (r > 0.05) side = Math.max(side, (Math.abs(Math.atan2(x, z)) - arc / 2) * r);
        ink++;
      }
      expect(ink).toBeGreaterThan(100);
      expect(far).toBeLessThan(R + rimWidth(R) * 0.2);
      expect(side, `Bogen ${arc}`).toBeLessThan(0.03);
      g.mesh.geometry.dispose();
    }
  });

  it('Wellen nehmen den Gefahrenzeichen nie die Plätze weg, volle Plätze melden sich', () => {
    const g = cam();
    for (let i = 0; i < 200; i++) g.wave(i, 2, 0, 4, 1);
    expect(g.stats.waves).toBe(SIGN_CAP.waves);
    let n = 0;
    for (let i = 0; i < 200; i++) if (g.open('circle', i, 2, 9, 0, 2)) n++;
    expect(n).toBe(SIGN_CAP.signs - SIGN_CAP.waves);
    expect(g.open('circle', 0, 2, 0, 0, 2)).toBeNull();
    g.update(1.5);
    expect(g.wave(0, 2, 0, 4, 1)).toBe(true);
  });

  it('Aura wandert mit und schließt weich, selbst ablaufende Zeichen schließen sich selbst', () => {
    const g = cam();
    const a = g.aura(0, 2, 0, 8, VFX_PAL.royal)!, b = g.open('circle', 30, 2, 0, 0, 3, { time: 0.5 })!;
    g.move(a, 5, 2, 5); g.update(0.1);
    expect([a.x, a.z]).toEqual([5, 5]);
    g.update(0.5); g.update(0.3);
    expect(b.on).toBe(false);
    g.close(a); g.update(0.1); expect(a.on).toBe(true);
    g.update(0.2); expect(a.on).toBe(false);
  });

  it('Zielmarke: ein Platz je Marke, folgt dem Ziel und schließt weich; auf Decks bleibt sie auf der Höhe des Ziels', () => {
    const g = new GroundSigns(); g.ground = () => -3; g.sea = () => 0.4;
    const col = { r: 1, g: 0.3, b: 0.2 };
    let m = g.mark(null, 0, 2, 0, 1.2, false, col, 1);
    const first = m;
    for (let i = 0; i < 30; i++) { m = g.mark(m, i * 0.1, 2, 0, 1.2, false, col, 1); g.update(1 / 60); }
    expect(m).toBe(first);
    expect(g.stats.alive).toBe(1);
    expect(Math.min(...m!.h)).toBeGreaterThan(1.9);
    g.close(m); for (let i = 0; i < 60; i++) g.update(1 / 60);
    expect(g.stats.alive).toBe(0);
    // Zielring, Breitseiten-Marke und Gruppenringe zeichnen keine flachen Ringe mehr
    for (const p of ['src/world/targetLockLive.ts', 'src/world/partyMarkers.ts']) expect(src(p), p).not.toMatch(/MeshBasicMaterial|BufferGeometry/);
    expect(src('src/naval/naval.ts')).toContain('groundSigns().mark(');
  });

  it('Lichtsäulen der Beute melden ihre Deckung: die Umgebungsverdeckung zeichnet keine dunklen Speichen und Fugen ins Licht', () => {
    const m = smokeMask(new Basic({ transparent: true, blending: AdditiveBlending }));
    expect([m.blending, m.blendSrc, m.blendDst, m.blendSrcAlpha, m.blendDstAlpha]).toEqual([CustomBlending, SrcAlphaFactor, OneFactor, DstAlphaFactor, OneFactor]);
    expect(m.userData.maskKept).toBe(true);
    expect(src('src/combat/loot.ts')).toMatch(/smokeMask\(markShared\(new MeshBasicMaterial/);
  });

  it('Gefahr ist an der Form lesbar: Zacken gegen Feind, Runenband für die eigene Seite', () => {
    const cells = (friend: boolean) => {
      const g = cam(); const s = g.open('circle', 0, 2, 0, 0, 2.5, { friend })!; s.k = 0.4; g.update(0.2);
      const uv = g.mesh.geometry.getAttribute('uv').array as Float32Array, out = new Set<number>();
      for (let i = 0; i < g.stats.quads; i++) {
        const u = (uv[i * 8] + uv[i * 8 + 4]) / 2, v = (uv[i * 8 + 1] + uv[i * 8 + 5]) / 2;
        out.add(Math.floor((1 - v) * BATTLE.rows) * BATTLE.cols + Math.floor(u * BATTLE.cols) - BATTLE_IDS.indexOf('ground_signs') * FLIPBOOK.frames);
      }
      return out;
    };
    expect(cells(false).has(SIGN.teeth)).toBe(true);
    expect(cells(false).has(SIGN.runes)).toBe(false);
    expect(cells(true).has(SIGN.runes)).toBe(true);
    expect(cells(true).has(SIGN.teeth)).toBe(false);
  });
});

describe('6.0 – Rauch-Kontingent der Seeschlacht', () => {
  const host = () => {
    const n = { puff: 0, max: 0 };
    const sys = { emit() { /* zählt nicht */ } }, h = { spray: sys, sparks: sys, dust: sys, smoke: { puff: (_x: number, _y: number, _z: number, o: { n: number }) => { n.puff += o.n; } },
      debris: { splinters() { /* */ }, rocks() { /* */ }, shreds() { /* */ }, surface() { /* */ }, bounce() { /* */ } }, sea: () => 0, land: () => false, soil: (_x: number, _z: number, o: Color) => { o.setRGB(0.76, 0.62, 0.4); return true; } } as unknown as BattleFxHost;
    return { h, n };
  };

  it('zwanzig Breitseiten in einer Sekunde sprengen den Vorrat nicht', () => {
    const { h, n } = host(), b = new BattleFx(), cam = new PerspectiveCamera();
    b.bind(h);
    for (let i = 0; i < 60; i++) { b.update(1 / 60, cam, null); for (let k = 0; k < 4; k++) b.muzzle(k * 3, 4, 20, 0, 1, 1); }
    expect(b.stats.muzzle).toBe(240);
    // Vorrat + eine Sekunde Nachschub + höchstens ein Restballen je zweitem Schuss
    expect(n.puff).toBeLessThan(BATTLE_FX.smokeBank + BATTLE_FX.smokeRate + 240);
    expect(b.stats.saved).toBeGreaterThan(100);
  });

  it('eine Kugel ist nah so groß wie Eisen aus dem Rohr und wächst erst mit der Entfernung, damit man die Bahn sieht', () => {
    const b = new BattleFx(), at = (d: number) => b.ballScale(0, d) * 0.6;
    b.bind(host().h);
    expect(at(6)).toBeLessThan(0.2);
    for (let d = 5; d < 300; d += 5) expect(at(d + 5)).toBeGreaterThanOrEqual(at(d));
    expect(at(120)).toBeGreaterThan(0.6); expect(at(400)).toBeLessThan(1);
  });

  it('jeder Einschlag an Land hinterlässt einen Krater in der Farbe des Bodens; die Ringe der Wassersäule liegen hinter ihrem Fuß', () => {
    const { h } = host(), b = new BattleFx(), hits: string[] = [];
    let soil = 0;
    h.land = () => true; h.scorch = (_x, _y, _z, size, crater) => { hits.push(`${crater ? 'krater' : 'ruß'} ${size > 2}`); }; h.soil = (_x, _z, out) => { soil++; out.setRGB(0.9, 0.78, 0.54); return true; };
    b.bind(h);
    b.landHit(0, 0, 0, 1); expect(hits).toEqual(['krater true']); expect(soil).toBeGreaterThan(0);
    hits.length = 0; b.landHit(0, 0, 0, 2); expect(hits).toEqual(['krater true', 'ruß true']);
    const s = src('src/vfx/battleFx.ts'), w = s.slice(s.indexOf('waterColumn(x: number'), s.indexOf('Treffer am Schiff'));
    expect(w.lastIndexOf("put('water_ring'")).toBeLessThan(w.indexOf("put('water_column'"));
    // kein Comic-Stern mehr an Rumpf und Boden
    expect(s.slice(s.indexOf('hullHit(x: number'), s.indexOf('sailHit(x: number'))).not.toContain('SIGN.star');
    expect(s.slice(s.indexOf('landHit(x: number'), s.indexOf('wallHit(x: number'))).not.toContain('SIGN.star');
  });

  it('ohne Welt bleibt alles still statt abzustürzen', () => {
    const b = new BattleFx();
    expect(() => { b.muzzle(0, 0, 0, 0, 1, 1); b.waterColumn(0, 0); b.explode(0, 0, 0, 1); b.surge(0, 0, 9, 1); b.mortar(0, 0, 0, 0, 1); b.landHit(0, 0, 0, 1); b.wallHit(0, 0, 0, 0, 1, '#888', 1); b.collapse(0, 0, 0, 8, 12, '#888'); }).not.toThrow();
  });
});

describe('6.0 – Handschrift der Elemente', () => {
  it('jedes Element hat eine Palette, die fünf Familien unterscheiden sich', () => {
    for (const [el, p] of Object.entries(ELEMENT_PAL)) expect(p, el).toBeLessThan(VFX_PAL_COUNT);
    const fam = [ELEMENT_PAL.feuer, ELEMENT_PAL.blitz, ELEMENT_PAL.eis, ELEMENT_PAL.schatten, ELEMENT_PAL.licht, ELEMENT_PAL.klinge, ELEMENT_PAL.geist];
    expect(new Set(fam).size).toBe(fam.length);
    expect(fam.length).toBe(7);
  });

  it('Farben alter Aufrufer finden die nächste Palette', () => {
    expect(palOfHex('#FF7A2A')).toBe(VFX_PAL.hellfire);
    expect([VFX_PAL.storm, VFX_PAL.frost, VFX_PAL.water]).toContain(palOfHex('#7FD0FF'));
    expect(palOfHex('#FFD070')).toBe(VFX_PAL.royal);
  });

  it('Einschläge ohne geladene Bilder werfen nichts', () => { for (const el of Object.keys(ELEMENT_PAL)) expect(() => elementImpact(el as keyof typeof ELEMENT_PAL, 0, 1, 0, 0, 1)).not.toThrow(); });
});

describe('6.0 – keine billigen Grundkörper mehr', () => {
  it('Trümmer sind gezackte Körper, keine Quader', () => {
    for (const [n, f] of Object.entries({ shardGeo, barrelGeo, crateGeo, ragGeo })) {
      const g = f() as BufferGeometry;
      expect(g.getAttribute('position').count, n).toBeGreaterThan(8);
      expect(g.getAttribute('normal'), n).toBeTruthy();
      g.dispose();
    }
  });

  it('Plasma-Ball und Leere drehen sich zur Kamera (flache, gezackte Form statt Kugel)', () => {
    expect(PRIM_LOOK.orb.bb).toBe(1);
    expect(PRIM_LOOK.void.bb).toBe(1);
    for (const p of FX_PRIMS) expect(PRIM_LOOK[p], p).toBeTruthy();
  });

  it.each([
    ['src/combat/zones.ts', /CircleGeometry|RingGeometry|SphereGeometry/],
    ['src/combat/combat.ts', /SphereGeometry|RingGeometry|CircleGeometry/],
    ['src/combat/fx.ts', /SphereGeometry|RingGeometry|CircleGeometry/],
    ['src/combat/cataclysmFx.ts', /SphereGeometry/],
    ['src/faji/elementFx.ts', /SphereGeometry|RingGeometry|CircleGeometry/],
    ['src/faji/abilities.ts', /SphereGeometry|RingGeometry|CircleGeometry/],
    ['src/naval/leviathanBoss.ts', /RingGeometry/],
    ['src/raid/assault.ts', /RingGeometry|CircleGeometry|SphereGeometry/],
    ['src/combat/loot.ts', /RingGeometry|SphereGeometry/],
  ])('%s', (file, re) => { expect(src(file)).not.toMatch(re); });

  it('Mauertreffer und Einstürze laufen über den Baukasten', () => {
    for (const f of ['src/raid/raidWorld.ts', 'src/raid/skirmishLive.ts', 'src/world/kaiserLive.ts']) { expect(src(f), f).toContain('battleFx().wallHit('); expect(src(f), f).toContain('battleFx().collapse('); }
  });
});

describe('6.0 – Bodenspuren aus einem Blatt', () => {
  const kinds = Object.keys(DECAL_CELL) as DecalKind[];
  const setup = () => { const scene = new Scene(), d = new DecalSystem(scene); return { scene, d, nets: () => scene.children as Mesh[] }; };

  it('das Blatt liegt vor, jede Art hat ihre eigene Zelle, nichts wird mehr mit Strichen gemalt', () => {
    expect(existsSync(`${vfx}ground_decals.webp`)).toBe(true);
    expect(new Set(kinds.map((k) => DECAL_CELL[k].join())).size).toBe(4);
    expect(src('src/render/decals.ts')).not.toMatch(/createElement|CanvasTexture|getContext/);
  });

  it('alle Plätze teilen eine Textur und haben von Anfang an ein Bild (sonst kostete das Nachladen ein zweites Programm)', () => {
    const { d, nets } = setup();
    for (let i = 0; i < 60; i++) d.spawn(kinds[i % 4], i, 0, 0, 3);
    expect(nets().length).toBeLessThanOrEqual(28);
    const maps = new Set(nets().map((m) => (m.material as MeshBasicMaterial).map));
    expect(maps.size).toBe(1); expect([...maps][0]).toBeTruthy();
  });

  it('der Ausschnitt bleibt in seiner Zelle, auch wenn sich das Siegel dreht; die Spur schmiegt sich an das Gelände', () => {
    const { d, nets } = setup();
    d.ground = (x, z) => x * 0.1 + z * 0.05;
    for (const k of kinds) d.spawn(k, 5, 0, -3, 4, '#ffffff', 60);
    for (let t = 0; t < 40; t++) d.update(0.1);
    nets().forEach((m, i) => {
      const uv = m.geometry.getAttribute('uv'), p = m.geometry.getAttribute('position'), [c, r] = DECAL_CELL[kinds[i]];
      for (let v = 0; v < uv.count; v++) {
        expect(uv.getX(v)).toBeGreaterThan(c * 0.5); expect(uv.getX(v)).toBeLessThan(c * 0.5 + 0.5);
        expect(uv.getY(v)).toBeGreaterThan(0.5 - r * 0.5); expect(uv.getY(v)).toBeLessThan(1 - r * 0.5);
        expect(Math.hypot(p.getX(v) - 5, p.getZ(v) + 3)).toBeLessThan(2.01);
        expect(p.getY(v)).toBeCloseTo(p.getX(v) * 0.1 + p.getZ(v) * 0.05 + 0.04, 4);
      }
    });
  });

  it('Ruß, Bruch und Reif nehmen das Licht der Szene an, das Siegel leuchtet selbst', () => {
    const { d, nets } = setup();
    d.light.copy(new Color(0.1, 0.12, 0.2));
    for (const k of kinds) d.spawn(k, 0, 0, 0, 3);
    d.update(0.1);
    nets().forEach((m, i) => { const c = (m.material as MeshBasicMaterial).color; if (kinds[i] === 'sigil') expect(c.r).toBeCloseTo(1); else expect(c.r).toBeCloseTo(0.1); });
  });
});

describe('6.0 – Beutestücke und Kristalle sind Gegenstände', () => {
  it('der Faji-Kristall wächst aus seinem Gestein: kein Kristallfuß hängt frei, Tiefe steht in den Farben, Flächen zeigen nach außen', () => {
    const c = crystalGeometry().toNonIndexed(), r = crystalRockGeometry().toNonIndexed();
    c.computeBoundingBox(); r.computeBoundingBox();
    expect(r.boundingBox!.min.y).toBeCloseTo(-CRYSTAL_FOOT - 0.12, 2);
    expect(c.boundingBox!.min.y).toBeLessThan(r.boundingBox!.max.y); expect(c.boundingBox!.min.y).toBeGreaterThan(-CRYSTAL_FOOT - 0.1);
    expect(c.boundingBox!.max.y).toBeGreaterThan(1.4);
    for (const g of [c, r]) {
      const p = g.getAttribute('position'), n = g.getAttribute('normal'), k = g.getAttribute('color');
      // feines Netz für das gerechnete Innenleben (zwei Kristalle in der ganzen Welt), aber mit Deckel
      expect(p.count / 3).toBeGreaterThan(6000); expect(p.count / 3).toBeLessThan(36000);
      let bad = 0, lo = 9, hi = 0;
      for (let i = 0; i < p.count; i += 3) {
        const e = [0, 1, 2].map((q) => [p.getX(i + q), p.getY(i + q), p.getZ(i + q)]), u = [0, 1, 2].map((q) => e[1][q] - e[0][q]), v = [0, 1, 2].map((q) => e[2][q] - e[0][q]);
        const x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], len = Math.hypot(...x);
        if (len > 1e-9 && (x[0] * n.getX(i) + x[1] * n.getY(i) + x[2] * n.getZ(i)) / len < -0.05) bad++;
        const l = k.getX(i) + k.getY(i) + k.getZ(i); expect(Number.isFinite(l)).toBe(true); lo = Math.min(lo, l); hi = Math.max(hi, l);
      }
      expect(bad).toBe(0); expect(hi / lo).toBeGreaterThan(3);
    }
  });

  it('Münzstapel, Sack und Schliff: gültige Netze in Handgröße, Flächen zeigen nach außen, sparsam', () => {
    for (const [g, max, lo, hi] of [[coinPileGeo(), 11600, 0.5, 0.9], [sackGeo(), 4600, 0.5, 0.75], [cutGemGeo(), 5400, 0.45, 0.7]] as const) {
      const p = g.getAttribute('position'), n = g.getAttribute('normal');
      expect(p.count / 3).toBeLessThan(max);
      g.computeBoundingBox();
      const b = g.boundingBox!, size = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
      expect(size).toBeGreaterThan(lo); expect(size).toBeLessThan(hi);
      for (let i = 0; i < p.count; i++) { const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i)); expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)) && l > 0.9 && l < 1.1).toBe(true); }
      // Vorderseite und Normale passen zusammen (sonst schwarze Flächen)
      let bad = 0;
      for (let i = 0; i < p.count; i += 3) {
        const e = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]), u = [0, 1, 2].map((k) => e[1][k] - e[0][k]), v = [0, 1, 2].map((k) => e[2][k] - e[0][k]);
        const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], len = Math.hypot(...c);
        if (len > 1e-9 && (c[0] * n.getX(i) + c[1] * n.getY(i) + c[2] * n.getZ(i)) / len < -0.2) bad++;
      }
      expect(bad / (p.count / 3)).toBeLessThan(0.04);
    }
    expect(src('src/combat/loot.ts')).not.toMatch(/OctahedronGeometry|DodecahedronGeometry/);
    expect(src('src/world/seaWorld.ts')).not.toContain('OctahedronGeometry');
  });
});

describe('6.0 – Beute und Splitterkiste', () => {
  it('Tiefe steht in den Eckpunktfarben: Münzgrund dunkel und Prägung blank, Edelstein mit tiefen und gleißenden Feldern', () => {
    for (const [g, k] of [[coinPileGeo(), 2.2], [sackGeo(), 1.8], [cutGemGeo(), 12]] as const) {
      const c = g.getAttribute('color'); expect(c.count).toBe(g.getAttribute('position').count);
      let lo = 9, hi = 0; for (let i = 0; i < c.count; i++) { const v = c.getX(i); lo = Math.min(lo, v); hi = Math.max(hi, v); }
      expect(lo).toBeGreaterThan(0.05); expect(hi / lo).toBeGreaterThan(k);
    }
  });

  it('kein flach leuchtender Würfel mehr auf See: die Kiste mit Splitter ist Holz mit gewachsenem Kristall', () => {
    const nav = src('src/naval/naval.ts');
    expect(nav).not.toContain('shardMat');
    expect(nav).toMatch(/shardCrate\(\): Group \{\s+const g = this\.lootCrate\(\), k = fajiCrystal\(\);/);
    // Truhe mit Beschlägen, der Schein ist ein Hof dahinter und auf dem Wasser
    expect(nav).toMatch(/propGroup\('kiste'/); expect(nav).toContain('seaHalo(');
    // vorgewärmt mit demselben Aufbau
    expect(nav).toContain('put(this.shardCrate());');
  });

  it('Lichtsäule der Beute steht hinter dem Stück, ihr Bodenzeichen trägt keine Gefahren-Zacken', () => {
    const l = src('src/combat/loot.ts');
    expect(l).toContain('battleFx().behind(it.x, it.z');
    expect(l).not.toContain('teeth');
  });
});

describe('6.0 – Brocken und Schollen', () => {
  it('Erdspalte: Schollen aus Bruchstein beidseits der Spalte, Maße wie das Netz der Glut, Spalte frei, unter 12 000 Dreiecke', () => {
    const r = slabRow(1213), n = r.pos.length / 3; let left = 0, right = 0, top = 0;
    expect(n % 3).toBe(0); expect(n / 3).toBeGreaterThan(3000); expect(n / 3).toBeLessThan(12000);
    expect(r.color.length).toBe(n * 3); expect(r.uv.length).toBe(n * 2);
    for (const a of [r.pos, r.color, r.uv]) for (const v of a) expect(Number.isFinite(v)).toBe(true);
    for (let i = 0; i < n; i++) {
      const x = r.pos[i * 3], y = r.pos[i * 3 + 1], z = r.pos[i * 3 + 2]; expect(Math.abs(x)).toBeLessThan(0.55); expect(z).toBeGreaterThan(-0.05); expect(z).toBeLessThan(1.06);
      top = Math.max(top, y * SLAB_ROW.y); if (Math.abs(x) * SLAB_ROW.x < 0.12) expect(y * SLAB_ROW.y).toBeLessThan(0.9); if (x < 0) left++; else right++;
    }
    expect(left / n).toBeGreaterThan(0.35); expect(right / n).toBeGreaterThan(0.35); expect(top).toBeGreaterThan(0.4); expect(top).toBeLessThan(2);
    expect(slabRow(1213).pos).toEqual(r.pos);
  });

  it('Bruchstein: geschlossen nach außen gerichtete Flächen mit hellen Kanten, kein glatter Ball', () => {
    for (const [r, n] of [[brokenRock(4711, 19, 0.3, 2), 900], [brokenRock(1977, 15, 0.7, 1), 200]] as const) {
      expect(r.pos.length / 9).toBeGreaterThan(n); expect(r.pos.length / 9).toBeLessThan(1400); expect(r.pos.every(Number.isFinite)).toBe(true);
      let out = 0, lo = 9, hi = 0; const rad: number[] = [];
      for (let i = 0; i < r.pos.length; i += 3) { const l = Math.hypot(r.pos[i], r.pos[i + 1], r.pos[i + 2]); rad.push(l); if (r.pos[i] * r.normal[i] + r.pos[i + 1] * r.normal[i + 1] + r.pos[i + 2] * r.normal[i + 2] > 0) out++; }
      for (const s of r.shade) { lo = Math.min(lo, s); hi = Math.max(hi, s); }
      expect(out / rad.length).toBeGreaterThan(0.97); expect(Math.max(...rad) / Math.min(...rad)).toBeGreaterThan(1.4); expect(hi - lo).toBeGreaterThan(0.5);
    }
    expect(stoneGeo().getAttribute('color')).toBeTruthy();
  });

  it('Brocken eines Einschlags sind verschieden groß, fallen schnell und bleiben auf dem Boden liegen', () => {
    const sc = new Scene(), d = new DebrisSystem(sc), im = sc.children.find((o) => (o as unknown as { geometry?: BufferGeometry }).geometry?.getAttribute('color')) as unknown as { count: number; instanceMatrix: { array: ArrayLike<number> } };
    d.rocks(0, 5, 0, 0, 0, 30, '#8a7a5a', 1, 5);
    const ys = () => Array.from({ length: im.count }, (_, i) => im.instanceMatrix.array[i * 16 + 13]), sz = () => Array.from({ length: im.count }, (_, i) => Math.hypot(im.instanceMatrix.array[i * 16], im.instanceMatrix.array[i * 16 + 1], im.instanceMatrix.array[i * 16 + 2]));
    let top = 0; const W = { x: 0, z: 0 };
    d.update(1 / 60, () => 0, W); expect(im.count).toBeGreaterThan(20);
    expect(Math.max(...sz()) / Math.min(...sz())).toBeGreaterThan(2);
    for (let i = 0; i < 135; i++) { d.update(1 / 60, () => 0, W); if (im.count) top = Math.max(top, ...ys()); }
    expect(top).toBeGreaterThan(6.2);
    for (const y of ys()) { expect(y).toBeGreaterThan(4.6); expect(y).toBeLessThan(6.4); }
    for (let i = 0; i < 240; i++) d.update(1 / 60, () => 0, W);
    expect(im.count).toBe(0);
  });
});

describe('6.0 – Faustkämpfer ohne Kegelnetze', () => {
  const kino = src('src/world/kinoFx.ts');

  it('Kuppel, Käfig und Einschlag nehmen die Bausteine der Klassen; die alten Kegel bleiben nur Ersatz, solange die Bilderserien laden', () => {
    expect(kino).toMatch(/if \(!galeDome\(FIST_HAND\.sturmfaust\.pal/);
    expect(kino).toMatch(/if \(!formStrike\(erd \? FIST_HAND\.erdspalter : FIST_HAND\.sturmfaust/);
    expect(kino).toMatch(/!galeBurst\(FIST_HAND\.sturmfaust\.pal/);
    // Käfig: Längengrade aus Blitzen statt breiter Leuchtreifen
    const cage = kino.slice(kino.indexOf('sechs Längengrade'), kino.indexOf('sechs Längengrade') + 900);
    expect(cage).toMatch(/vf\.bolt\(/); expect(cage).not.toMatch(/emit\('ring'\)/);
  });

  it('beide Handschriften unterscheiden sich, und ohne geladene Bilder melden die Bausteine das ehrlich', () => {
    expect(FIST_HAND.sturmfaust.sig).not.toBe(FIST_HAND.erdspalter.sig);
    expect(FIST_HAND.sturmfaust.pal).not.toBe(FIST_HAND.erdspalter.pal);
    expect(galeDome(VFX_PAL.storm, 0, 0, 0, 2.4, 1, 0.6)).toBe(false);
    expect(galeBurst(VFX_PAL.storm, 0, 0, 0, 4, 1)).toBe(false);
    expect(fistLance(FIST_HAND.sturmfaust, 0, 1, 0, 0, 0, 1, 1, 3, 20, 0.3, 0)).toBe(false);
    expect(windShade(VFX_PAL.storm, 0, 0, 0, 0, 1, 0.3)).toBe(false);
    // die Handschrift gilt nur für Formen: Ultimates laufen in Zeitlupe und behalten ihre Netze (Bilderserien laufen in Echtzeit)
    expect(kino.match(/this\.fist = null;/g)?.length).toBe(2);
  });
});

describe('6.0 – Staub und Stein tragen das Licht des Bodens', () => {
  it('aufgewirbelter Staub nimmt die Farbe des Bodens und folgt der Tageszeit; ohne Bodenfarbe gilt die des Aufrufers', () => {
    const b = new BattleFx(), c = new Color(), sys = { emit() { /* */ } };
    expect(b.dustTone(0, 0, c)).toBe(false);
    b.bind({ spray: sys, sparks: sys, dust: sys, smoke: { puff() { /* */ } }, debris: { bounce() { /* */ } }, sea: () => 0, land: () => true, soil: (_x: number, _z: number, o: Color) => { o.setRGB(0.76, 0.62, 0.4); return true; } } as unknown as BattleFxHost);
    expect(b.dustTone(0, 0, c)).toBe(true);
    expect(c.r / c.g).toBeGreaterThan(1.35); expect(c.g).toBeGreaterThan(c.b); // Sand bleibt warm (darunter wirkte der Staub grünlich)
    const forge = src('src/graphics/animeVfxForge.ts');
    expect(forge).toMatch(/kind === 'dust' && i === 0 && this\.surface\?\.dust\?\.\(/);
    expect(PRIM_LOOK.smoke.tex).toBe('puff');
  });

  it('die Schattenseite der Brocken bekommt Bodenlicht, nachts so gut wie keins, und nur sie', () => {
    const sc = new Scene(), d = new DebrisSystem(sc);
    const em = () => (sc.children as unknown as Mesh[]).map((m) => (m.material as unknown as { emissive: Color }).emissive.clone());
    d.bounce(1, 1, 1); const day = em().filter((e) => e.r > 0.01);
    expect(day.length).toBe(1); expect(day[0].r).toBeLessThan(0.08); expect(day[0].r).toBeGreaterThan(day[0].b);
    d.bounce(0.05, 0.06, 0.08); expect(Math.max(...em().map((e) => e.r))).toBeLessThan(0.004);
  });

  it('eine einstürzende Mauer wirft Steinmehl, keine Erde', () => {
    const s = src('src/vfx/battleFx.ts'), c = s.slice(s.indexOf('  collapse('), s.indexOf('  private rubble('));
    expect(c.match(/'earth_burst'/g)?.length).toBe(1); expect(c).toMatch(/o\.pal = VFX_PAL\.powder/);
  });
});

describe('6.0 – Rauch aus Schornsteinen', () => {
  const town = (n: number, r = 60) => Array.from({ length: n }, (_, i) => ({ x: Math.cos(i * 2.4) * r * Math.sqrt((i + 1) / n), y: 12, z: Math.sin(i * 2.4) * r * Math.sqrt((i + 1) / n) }));
  const run = (lists: { x: number; y: number; z: number }[][], s: number, hour = 19) => {
    const h = new HearthSmoke(), at = new Map<string, number>(); let n = 0;
    for (let i = 0; i < s * 60; i++) h.update(1 / 60, lists, 0, 0, hour, { puff: (x, _y, z) => { n++; const k = `${x},${z}`; at.set(k, (at.get(k) ?? 0) + 1); } });
    return { n, at };
  };

  it('das Kontingent hält auch über einer ganzen Stadt, und viele Häuser rauchen', () => {
    const r = run([town(120), town(40, 90)], 20), rate = HEARTH.near.n / HEARTH.near.every + HEARTH.far.n / HEARTH.far.every;
    expect(r.n).toBeLessThanOrEqual(rate * 20 + 40);
    expect(r.n).toBeGreaterThan(rate * 20 * 0.8);
    expect(r.at.size).toBeGreaterThanOrEqual(HEARTH.near.n + HEARTH.far.n);
    // höchstens rund ein Drittel des gemeinsamen Rauchvorrats (2 000 Ballen, 6 … 9 s Lebensdauer)
    expect(rate * 9).toBeLessThan(760);
  });

  it('die nächsten Schornsteine tragen geschlossene Fahnen, auch wenn die Stadt voller Herde ist', () => {
    const near = { x: 3, y: 9, z: 4 }, r = run([town(120, 140).map((p) => ({ ...p, x: p.x + 40 })), [near]], 10);
    expect(r.at.get('3,4')).toBeGreaterThan(9.5 / HEARTH.near.every * 0.95);
  });

  it('ein einzelnes Haus raucht gleichmäßig, nicht wie ein Brand; außer Sicht gar nicht', () => {
    const one = [{ x: 3, y: 9, z: 4 }], r = run([one], 20);
    expect(r.n).toBeGreaterThan(20);
    expect(r.n).toBeLessThanOrEqual(20 / HEARTH.near.every + 4);
    expect(run([[{ x: 3000, y: 9, z: 4 }]], 5).n).toBe(0);
  });

  it('morgens und abends brennen mehr Herde als mittags und nachts', () => {
    expect(hearthShare(19)).toBeGreaterThan(hearthShare(13) + 0.2);
    expect(hearthShare(7)).toBeGreaterThan(hearthShare(2) + 0.2);
    for (let h = 0; h < 24; h += 0.5) { expect(hearthShare(h)).toBeGreaterThan(0.3); expect(hearthShare(h)).toBeLessThanOrEqual(0.95); }
  });
});
