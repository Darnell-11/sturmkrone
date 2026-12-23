import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CustomBlending, DoubleSide, OneFactor, OneMinusSrcAlphaFactor } from 'three';
import { SHIP_CLASSES } from '../src/data/ships';
import { GOLD_MASTER_IDS, gmOpenOf, gmUpperX, goldMasterLayout } from '../src/data/shipGoldMaster';
import { deckHeightOf } from '../src/data/shipVisuals';
import { SAIL_REEF, courseDepth, sailReefK, sailSpread, yardPlan, yardSpan } from '../src/entities/ship/rigClearance';
import { CANNON_DIMS, MUZZLE_SOCKET, broadsideGunX, muzzleSocketX } from '../src/entities/ship/gmFitout';
import { CANNON_PROP } from '../src/entities/ship/shipProps';
import { FLIPBOOK, FLIPBOOK_IDS, VfxFlipbookPool, flipbookOpts } from '../src/render/vfxFlipbookPool';
import { FLIP_FX, FLIP_LOOK, flipLod } from '../src/entities/ship/shipEffects';
import { SHIP_EFFECT_IDS } from '../src/data/shipCosmetics';

// 4.9.8c-11: größere Segel mit gestuftem Reffen, Flipbook-Effekte (ein globaler Pool), Mündungs-Sockel vor dem Rohrende.
// 4.9.8c-12: der Pool zeichnet mit dem `VfxTurbulentFlipbookShader` (Datenkanäle, Bild-Überblendung, Erosion).

const cls = (id: string) => SHIP_CLASSES.find((c) => c.id === id)!;
const src = (p: string) => readFileSync(p, 'utf8');

describe('4.9.8c-11 – Segel', () => {
  it('große Schiffe spannen breitere Rahen und ein tieferes Untersegel; kleine bleiben wie bisher', () => {
    expect(sailSpread(18)).toBe(1);
    expect(sailSpread(30)).toBe(1);
    expect(sailSpread(46)).toBeGreaterThan(1.15);
    expect(sailSpread(74)).toBeCloseTo(1.3, 5);
    expect(courseDepth(24)).toBeCloseTo(0.235, 5);
    expect(courseDepth(74)).toBeCloseTo(0.32, 5);
    for (const id of ['fregatte', 'galeone', 'linienschiff', 'leviathan']) {
      const c = cls(id);
      const P = yardPlan(c.L, c.W, deckHeightOf(c), c.mh, 1);
      // Trapez: jede Rah darüber schmaler, das Untersegel tiefer als die Marssegel
      for (let k = 1; k < P.length; k++) expect(P[k].w).toBeLessThan(P[k - 1].w);
      expect(P[0].sh).toBeGreaterThan(P[1].sh);
      // fast nahtlos: die Lücke zwischen Unterliek und nächster Rah bleibt klein
      for (let k = 1; k < P.length; k++) expect(P[k].sailY - P[k].sh / 2 - (P[k - 1].sailY + P[k - 1].sh / 2)).toBeLessThan(c.mh * 0.03);
    }
  });

  it('Rahbreiten im Blender-Bauplan (mastSpec) = Spiel (yardSpan)', () => {
    for (const id of GOLD_MASTER_IDS) {
      const c = cls(id), GL = goldMasterLayout(c)!;
      for (const m of GL.rig.masts) for (const y of m.yards) if (!y.royal) expect(y.w).toBeCloseTo(yardSpan(c.L, c.W, y.k), 6);
    }
  });

  it('gestuftes Reffen: Unter- und Marssegel bleiben bei 70 % voll, die oberen reffen zuerst, gerefft hängt das Tuch an der Rah', () => {
    expect(sailReefK(0, 0.7, 1)).toBe(1);
    expect(sailReefK(1, 0.7, 1)).toBe(1);
    expect(sailReefK(2, 0.7, 1)).toBe(1);
    expect(sailReefK(3, 0.7, 1)).toBeLessThan(1);
    // je höher, desto früher gerefft
    for (const s of [0.05, 0.2, 0.4, 0.55]) for (let k = 1; k < 4; k++) expect(sailReefK(k, s, 1)).toBeLessThanOrEqual(sailReefK(k - 1, s, 1));
    expect(sailReefK(0, 0, 1)).toBe(SAIL_REEF.furled);
    // zerrissenes Tuch wirkt kürzer
    expect(sailReefK(0, 1, 0)).toBeLessThan(1);
    // Drehpunkt an der Rah: die Oberkante bleibt stehen
    const s = src('src/entities/ship/ship.ts');
    expect(s).toMatch(/sailReefK\(lvl, set, hp\)/);
    expect(s).toMatch(/s\.position\.y = s\.userData\.base \+ \(\(s\.userData\.sh as number\) \/ 2\) \* \(1 - kk\)/);
  });

  it('Besan am hintersten Mast ab drei Masten (Gold-Master), keine Vorsegel', () => {
    const b = src('src/entities/ship/shipBuilder.ts');
    expect(b).toMatch(/gmSpanker = !!GL && c\.masts\.length >= 3/);
    // 6.0: gleiches Programm wie die Rahsegel, also derselbe Alpha-Test an jedem Segel (sonst ein eigenes, spät übersetztes Programm)
    expect(b.match(/(sailMat|tMat|sm)\.alphaTest = 0\.5;/g)).toHaveLength(3);
    expect(b).not.toMatch(/if \(!?GL\) sm\.alphaTest/);
    expect(b).not.toMatch(/jibSail|foreStaysail|vorsegel\(/i);
  });
});

describe('4.9.8c-11 – Flipbooks', () => {
  const man = JSON.parse(src('public/assets/vfx/manifest.json'));

  it('fünf Atlanten 4 × 4, je unter 2 MB, Rand 6 – 8 %, Manifest vollständig (4.9.8c-12: Datenkanäle, alle einfärbbar)', () => {
    let total = 0;
    for (const id of FLIPBOOK_IDS) {
      const e = man.atlases?.[id] ?? man[id];
      expect(e, id).toBeTruthy();
      expect(e.cols).toBe(4);
      expect(e.rows).toBe(4);
      expect(e.frames).toBe(16);
      expect(e.padding / e.cell).toBeGreaterThanOrEqual(0.06);
      expect(e.padding / e.cell).toBeLessThanOrEqual(0.08);
      expect(typeof e.blendMode).toBe('string');
      // Datenkanäle (Hitze, Dichte, Erosion): die Farbe kommt aus der Palette im Shader
      expect(e.tintable).toBe(true);
      const sz = statSync(`public/assets/vfx/vfx_flipbook_${id}.webp`).size;
      expect(sz, id).toBeLessThan(2 * 1024 * 1024);
      total += sz;
    }
    expect(total).toBeLessThan(5 * 1024 * 1024);
  });

  it('Laufzeit-Atlas: 80 Zellen zu 256 px, unter 30 MB VRAM mit Mips', () => {
    expect(FLIPBOOK.cols * FLIPBOOK.rows).toBeGreaterThanOrEqual(FLIPBOOK_IDS.length * FLIPBOOK.frames);
    const bytes = FLIPBOOK.cols * FLIPBOOK.cell * FLIPBOOK.rows * FLIPBOOK.cell * 4 * (4 / 3);
    expect(FLIPBOOK.cell).toBe(256);
    expect(bytes / 1e6).toBeLessThan(30);
  });

  it('zwei Netze mit EINEM Material (VfxTurbulentFlipbookShader), vormultipliert gemischt', () => {
    const p = new VfxFlipbookPool('/');
    expect(p.add.mat).toBe(p.dark.mat);
    for (const L of [p.add, p.dark]) {
      const m = L.mat;
      expect(m.type).toBe('ShaderMaterial');
      expect(m.userData.vfx12).toBe('VfxTurbulentFlipbookShader');
      expect(m.side).toBe(DoubleSide);
      expect(m.fog).toBe(false);
      expect(m.transparent).toBe(true);
      expect(m.depthWrite).toBe(false);
      expect(m.toneMapped).toBe(false);
      expect(m.blending).toBe(CustomBlending);
      expect([m.blendSrc, m.blendDst]).toEqual([OneFactor, OneMinusSrcAlphaFactor]);
      // von Anfang an mit Textur (Rauschen als Platzhalter): das Vorwärmen übersetzt dasselbe Programm
      expect(m.uniforms.uAtlas.value).toBeTruthy();
      expect((L.mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh).toBeFalsy();
      for (const a of ['position', 'uv', 'aUvB', 'aCol', 'aFx']) expect(L.geo.getAttribute(a), a).toBeTruthy();
      expect(L.geo.getAttribute('normal')).toBeUndefined();
    }
  });

  it('Ausstoß ohne Atlas verwirft still; mit Atlas begrenzt, gealtert, ohne neue Puffer', () => {
    const p = new VfxFlipbookPool('/');
    expect(p.spawn('fire_roar', 0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 1)).toBe(false);
    (p as unknown as { state: string }).state = 'ready';
    const o = flipbookOpts();
    const buf = p.add.p;
    for (let i = 0; i < FLIPBOOK.cap + 50; i++) p.spawn('fire_roar', i, 0, 0, 0, 1, 0, 1, 1, 1, 1, 0.5, 0, o);
    expect(p.add.n).toBe(FLIPBOOK.cap);
    o.blend = 'dark';
    p.spawn('smoke_plume', 0, 0, 0, 0, 0, 0, 1, 0.3, 0.3, 0.3, 2, 0, o);
    expect(p.dark.n).toBe(1);
    const cam = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } } as unknown as import('three').Camera;
    // Schritte über 0,1 s werden gedeckelt (Ruckler lassen nichts springen)
    p.update(0.3, cam);
    expect(p.add.n).toBe(FLIPBOOK.cap);
    expect(p.add.mesh.visible).toBe(true);
    for (let i = 0; i < 4; i++) p.update(0.1, cam);
    p.update(0.02, cam);
    expect(p.add.n).toBe(0);
    expect(p.dark.n).toBe(1);
    expect(p.add.p).toBe(buf);
    expect(p.add.mesh.visible).toBe(false);
  });

  it('jeder der fünf Effekte hat Flipbook-Aussehen; die Lichterkette weicht, wenn der Atlas bereit ist', () => {
    for (const id of SHIP_EFFECT_IDS) {
      const L = FLIP_LOOK[id];
      expect(FLIPBOOK_IDS).toContain(L.flame);
      expect(FLIPBOOK_IDS).toContain(L.tail);
      expect(FLIPBOOK_IDS).toContain(L.muzzle);
    }
    expect(FLIP_LOOK.storm_lightning.muzzle).toBe('lightning_arc');
    expect(FLIP_LOOK.ghostfire.flame).toBe('ghost_wisp');
    expect(flipLod(10)).toBe(1);
    expect(flipLod(10_000)).toBe(FLIP_FX.lodMin);
    const s = src('src/entities/ship/shipEffects.ts');
    expect(s).toMatch(/const fk = [^\n]*\* \(flip \? 0 : 1\);/);
    expect(s).toMatch(/!this\.flipOn\) this\.writeCurtains/);
    // keine Objekt-Literale im Takt: ein wiederverwendetes Options-Objekt
    expect(s).toMatch(/private readonly fo = flipbookOpts\(\);/);
    expect(s.slice(s.indexOf('private flipTick'), s.indexOf('private flipShot'))).not.toMatch(/new |\{ blend:/);
  });

  it('Atlanten laden nie im Vorab-Paket, sondern beim ersten Effekt (Laufzeit-Cache)', () => {
    const v = src('vite.config.ts');
    expect(v).toMatch(/'\*\*\/assets\/vfx\/\*\*'/);
    expect(v).toMatch(/sturmkrone-vfx/);
    const w = src('src/world/seaWorld.ts');
    expect(w).toMatch(/flipbooks\(\)\.attach\(this\.scene\)/);
    expect(w).toMatch(/flipbooks\(\)\.update\(/);
  });
});

describe('4.9.8c-11 – Mündungs-Sockel', () => {
  it('alle 7 Klassen, alle Kanonen-Stufen: Sockel 0,08 – 0,25 m vor dem Rohrende, außerhalb der Bordwand, nur an offenen Pforten', () => {
    let n = 0;
    for (const id of GOLD_MASTER_IDS) {
      const c = cls(id), GL = goldMasterLayout(c)!, D = deckHeightOf(c), gs = GL.style.gunScale;
      for (let tier = 1; tier <= 5; tier++) {
        const dims = CANNON_DIMS[CANNON_PROP[tier - 1]];
        const len = dims.length * gs, tip = dims.muzzle[2] * gs, axisY = dims.axisY * gs;
        const open = gmOpenOf(id, tier);
        expect(open.length).toBeGreaterThan(0);
        for (const i of open) {
          const z = GL.ports[i].z;
          for (const s of [1, -1]) for (const lift of [0, 0.5]) {
            const cx = broadsideGunX(c, GL, s, z, len, tip), end = cx + tip, y = D + lift + axisY;
            const mx = muzzleSocketX(c, z, y, end);
            const ahead = mx - end, out = mx - gmUpperX(c, z, y);
            expect(ahead, `${id} t${tier} p${i}`).toBeGreaterThanOrEqual(0.08 - 1e-9);
            expect(ahead, `${id} t${tier} p${i}`).toBeLessThanOrEqual(0.25);
            expect(out, `${id} t${tier} p${i}`).toBeGreaterThanOrEqual(0.08 - 1e-9);
            n++;
          }
        }
      }
    }
    expect(n).toBeGreaterThan(300);
    // die Anker bleiben im Schiff (das Aufräumen leerer Gruppen am Ende von buildShip nimmt nur Anker ohne `keep`)
    const b = src('src/entities/ship/shipBuilder.ts');
    for (const name of ['fx_muzzle', 'fx_rail']) expect(b).toMatch(new RegExp(`a\\.name = '${name}'; a\\.userData\\.keep = true;`));
    expect(MUZZLE_SOCKET.bow).toBeGreaterThanOrEqual(0.08);
    expect(MUZZLE_SOCKET.bow).toBeLessThanOrEqual(0.25);
  });
});
