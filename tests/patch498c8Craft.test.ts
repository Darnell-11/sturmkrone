// Patch 4.9.8c-8 · AAA-Qualitäts-, Kamera- & Ganz-Schiff-VFX-Sprung: Kamera-Whitelist, senkrechtes Gleiten, flache Kajüte,
// fünf instanzierte Meshy-Bausteine bündig an allen 7 Klassen, Schaluppe ohne Querreling, Effekte an offenen Pforten und am Segelstand,
// Admin-Liste ohne Doppel, Budgets (Meshy ≤ 160 Monats-Credits, 0 ElevenLabs, +0 Programme).
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ADMIN_SHIP_CLASSES } from '../src/data/adminCosmetics';
import { AssetStreamingPool } from '../src/core/assetStreamingPool';
import { ShipClassPool, shipPoolKey } from '../src/core/shipClassPool';
import { GM_STAGE_ZONES } from '../src/data/shipEvoLook';
import { SHIP_CLASSES } from '../src/data/ships';
import { FOOT_ARM, HELM_LOW, helmLowK, SpringArm, type CameraWorld } from '../src/graphics/cameraRig';
import { INTERIOR_CAM } from '../src/graphics/shoulderCamRig';
import { ROPE_DIA } from '../src/entities/ship/mastPlan';
import { MODULE_KINDS, MODULE_PBR, moduleOn, SHIP_MODULES } from '../src/entities/ship/shipModules';

/** die fünf Bausteine mit Befestigungspunkten aus Blender (4.9.8c-13: Oberlicht, Fernrohr und Fracht stellt `buildShip`) */
const BLENDER_KINDS = ['balustrade', 'knee', 'filigree', 'coil', 'grating'] as const;
import { SHIP_FX } from '../src/entities/ship/shipEffects';

const src = (p: string) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const world = src('src/world/seaWorld.ts');
const builder = src('src/entities/ship/shipBuilder.ts');
const effects = src('src/entities/ship/shipEffects.ts');
const shipTs = src('src/entities/ship/ship.ts');
const modulesTs = src('src/entities/ship/shipModules.ts');
/** Zahlen-Objekt `export const NAME = { … }` aus dem Quelltext (die Module ziehen DOM und three-Szene nach) */
function constOf(text: string, name: string): Record<string, number> {
  const m = new RegExp(`export const ${name} = \\{([^}]*)\\}`).exec(text);
  expect(m, name).not.toBeNull();
  const out: Record<string, number> = {};
  for (const [, k, v] of m![1].matchAll(/(\w+): ([\d.]+)/g)) out[k] = Number(v);
  return out;
}
const SAIL_SIGHT = constOf(world, 'SAIL_SIGHT');
const SHIP_LIGHT_NEAR = constOf(shipTs, 'SHIP_LIGHT_NEAR');
type Mount = number[];
interface Mounts { helm: { origin: number[] }; modules: Record<string, Mount[]>; moduleAudit?: { n: number; bad: string[]; maxGapMm: number } }
const mounts = (id: string) => JSON.parse(readFileSync(`src/data/gm/${id}_mounts.json`, 'utf8')) as Mounts;
const IDS = ['schaluppe', 'brigg', 'korvette', 'fregatte', 'galeone', 'linienschiff', 'leviathan'];

/** Körper von `camSolid` aus dem Quelltext (bis zur nächsten Methode) */
function camSolidBody(): string {
  const a = world.indexOf('  private camSolid(');
  expect(a).toBeGreaterThan(0);
  return world.slice(a, world.indexOf('\n  }\n', a));
}

describe('4.9.8c-8 Kamera', () => {
  it('Whitelist: nur Gelände, geschlossene Bauten, Rumpf und Kajüte sind fest – Masten, Rahen, Takelage, Reling, Laternen, Kanonen, Figuren nie', () => {
    const body = camSolidBody();
    for (const bad of ['masts', 'rigging', 'railParts', 'lanterns', 'swivels', 'guns', 'figures', 'npc']) expect(body, bad).not.toContain(bad);
    expect(body).toMatch(/Kamera-Whitelist/);
  });

  it('Gleiten: an einer niedrigen Decke rutscht die Linse senkrecht tiefer (≥ 1,65 m waagrecht), ohne harten Heransprung', () => {
    expect(FOOT_ARM.glide!.minH).toBeGreaterThanOrEqual(1.65);
    expect(FOOT_ARM.glide!.minH).toBeLessThanOrEqual(2.0);
    expect(FOOT_ARM.jumpIn).toBeGreaterThanOrEqual(1);
    // Decke 2,4 m über dem Boden über dem ganzen Arm: Wunschlage (3 m zurück, 1,5 m hoch über dem Kopf) liegt darin
    const ceil = 2.4;
    const w: CameraWorld = { floorAt: () => 0, solid: (_x, y) => y > ceil } as CameraWorld;
    const arm = new SpringArm(FOOT_ARM);
    const anchor = new Vector3(0, 1.5, 0), want = new Vector3(0, 3.0, -3), out = new Vector3();
    arm.solve(anchor, want, w, 1 / 60, out, true);
    let snaps = 0, prevY = out.y;
    for (let i = 0; i < 90; i++) { arm.solve(anchor, want, w, 1 / 60, out); snaps += arm.snaps; prevY = out.y; }
    expect(prevY).toBeLessThan(ceil);
    expect(Math.hypot(out.x - anchor.x, out.z - anchor.z)).toBeGreaterThanOrEqual(1.65 - 0.05);
    expect(snaps).toBe(0);
    // Decke weg: weich wieder hinauf (gleiches Tempo in beide Richtungen, kein Sprung je Bild über 15 cm)
    const free: CameraWorld = { floorAt: () => 0, solid: () => false } as CameraWorld;
    let maxStep = 0, y0 = out.y;
    for (let i = 0; i < 120; i++) { arm.solve(anchor, want, free, 1 / 60, out); maxStep = Math.max(maxStep, Math.abs(out.y - y0)); y0 = out.y; }
    expect(out.y).toBeGreaterThan(2.9);
    expect(maxStep).toBeLessThan(0.15);
  });

  it('Kajüte: flacher Schulterblick 1,85 – 2,15 m, Dach bleibt stehen, Blick auf Augenhöhe', () => {
    expect(INTERIOR_CAM.dist).toBeGreaterThanOrEqual(1.85);
    expect(INTERIOR_CAM.dist).toBeLessThanOrEqual(2.15);
    expect(INTERIOR_CAM.pitchMax).toBeLessThanOrEqual(0.25);
    expect(src('src/world/islandGround.ts')).toMatch(/if \(roof && !roof\.visible\) roof\.visible = true;/);
  });

  it('Steuer: Galeone, Linienschiff und Leviathan tiefer; Schaluppe bis Fregatte unverändert', () => {
    const L = (id: string) => SHIP_CLASSES.find((c) => c.id === id)!.L;
    for (const id of ['schaluppe', 'brigg', 'korvette', 'fregatte']) expect(helmLowK(L(id)), id).toBe(0);
    for (const id of ['galeone', 'linienschiff', 'leviathan']) expect(helmLowK(L(id)), id).toBeGreaterThan(0.3);
    expect(helmLowK(L('leviathan'))).toBe(1);
    expect(HELM_LOW.up).toBeLessThan(0.5);
  });

  it('Licht: Laternen nahe der Figur gedeckelt (keine weiß ausgebrannte Haut)', () => {
    expect(SHIP_LIGHT_NEAR.cap).toBeLessThanOrEqual(3.5);
    expect(SHIP_LIGHT_NEAR.minD).toBeGreaterThan(0.3);
    expect(shipTs).toMatch(/SHIP_LIGHT_NEAR/);
  });

  it('Geistersegel: an Deck voll sichtbar, nur ein Tuch zwischen Kamera und Figur blendet ab', () => {
    expect(SAIL_SIGHT.ghost).toBeGreaterThan(0.15);
    expect(SAIL_SIGHT.ghost).toBeLessThan(0.5);
    expect(world).toMatch(/private updateSailSight\(cam: PerspectiveCamera, frameDt: number\)/);
    expect(world).toMatch(/if \(!inMenu\) this\.updateSailSight\(cam, frameDt\);/);
    // nur die Draufsicht am Steuer blendet alle Tücher
    expect(world).toMatch(/this\.setSailFade\(this\.ship, wantFade, true\)/);
  });
});

describe('4.9.8c-8 Meshy-Bausteine', () => {
  it('fünf Bausteine, PBR-Rollen nach Vorgabe (Gold Metall 0,92 / Rauheit 0,26), Filigran erst ab Rumpfstufe 5', () => {
    // 4.9.8c-13: drei Achterdeck-Bausteine dazu (Oberlicht, Fernrohr, Fracht – ihre Lage setzt `buildShip`, nicht Blender)
    expect(MODULE_KINDS).toHaveLength(8);
    expect(Object.keys(SHIP_MODULES).sort()).toEqual(['balustrade', 'cargo', 'coil', 'filigree', 'grating', 'knee', 'skylight', 'spyglass']);
    expect(MODULE_PBR.pm_gold.metal).toBe(0.92);
    expect(MODULE_PBR.pm_gold.roughMin).toBe(0.26);
    expect(moduleOn('filigree', 4)).toBe(false);
    expect(moduleOn('filigree', 5)).toBe(true);
    expect(moduleOn('balustrade', 1)).toBe(true);
  });

  it('+0 Programme: Instanz-Netze mit dem Hafen-Rezept (harborMaterial(toon(…)), env 0,45, ohne Eckpunktfarben)', () => {
    expect(modulesTs).toMatch(/harborMaterial\(base, \{ env: MODULE_ENV \}\)/);
    expect(modulesTs).toMatch(/const MODULE_ENV = 0\.45;/);
    expect(modulesTs).toMatch(/const base = toon\(\{/);
    expect(modulesTs).toMatch(/new InstancedMesh/);
    expect(modulesTs).not.toMatch(/vertexColors: true/);
    expect(modulesTs).not.toMatch(/ShaderMaterial|onBeforeCompile/);
    expect(builder).toMatch(/placeModules\(group, gmAsset\.modules, gmMounts\(c\.id\)\?\.modules, evo\.hullTier\)/);
  });

  it('alle 7 Klassen tragen alle fünf Bausteine, Leviathan am meisten', () => {
    let prev = 0;
    for (const id of IDS) {
      const m = mounts(id).modules;
      for (const k of BLENDER_KINDS) expect(m[k]?.length ?? 0, `${id} ${k}`).toBeGreaterThan(0);
      const n = Object.values(m).reduce((a, v) => a + v.length, 0);
      expect(n, id).toBeGreaterThanOrEqual(prev);
      prev = n;
      for (const list of Object.values(m)) for (const r of list) { expect(r).toHaveLength(9); for (const v of r) expect(Number.isFinite(v)).toBe(true); }
    }
  });

  it('bündig (≤ 1 cm, nichts schwebt): Strahlprüfung jedes Bausteins gegen die fertige Blender-Geometrie; Gräting unter dem Steuerrad', () => {
    for (const id of IDS) {
      const m = mounts(id);
      const a = m.moduleAudit!;
      expect(a, id).toBeTruthy();
      expect(a.n, id).toBe(Object.values(m.modules).reduce((n, v) => n + v.length, 0));
      expect(a.bad, id).toEqual([]);
      expect(a.maxGapMm, id).toBeLessThanOrEqual(10);
      // das Steuerrad steht auf der Gräting: deren Oberkante (y + 0,08 · sy) trifft den Steuer-Ursprung
      const hy = m.helm.origin[1];
      const top = m.modules.grating.map((r) => r[1] + 0.08 * r[7]);
      expect(Math.min(...top.map((t) => Math.abs(t - hy))), id).toBeLessThanOrEqual(0.01);
    }
  });

  it('Schaluppe: Brustwehr am Steuerdeck mit freier Treppenöffnung (4.9.8c-10, Nutzerwunsch); Brigg: Brustwehr mit Lücken (luftig)', () => {
    // 4.9.8c-8 hatte die Brustwehr der Schaluppe ganz entfernt – die 2,7 m hohe Kante am Steuer stand offen („die Geländer oben beim
    // Steuerrad sind weg“). Seit 4.9.8c-10 steht sie wieder, mit einer Lücke von mindestens 0,5 m an der Treppe.
    const s = mounts('schaluppe');
    const helmY = s.helm.origin[1];
    const sb = s.modules.balustrade.filter((r) => Math.abs(r[1] - helmY) < 0.3).map((r) => [r[0] - 0.6 * r[6], r[0] + 0.6 * r[6]]).sort((x, y) => x[0] - y[0]);
    expect(sb.length).toBeGreaterThan(0);
    let sGaps = 0;
    for (let i = 1; i < sb.length; i++) if (sb[i][0] - sb[i - 1][1] >= 0.5) sGaps++;
    expect(sGaps).toBeGreaterThanOrEqual(1);
    const b = mounts('brigg');
    const bHelm = b.helm.origin[1];
    // Brustwehr auf Steuerdeck-Höhe: freie Durchgänge (≥ 0,5 m) an beiden Treppen
    const breast = b.modules.balustrade.filter((r) => Math.abs(r[1] - bHelm) < 0.3).map((r) => [r[0] - 0.6 * r[6], r[0] + 0.6 * r[6]]).sort((x, y) => x[0] - y[0]);
    expect(breast.length).toBeGreaterThan(0);
    let gaps = 0;
    for (let i = 1; i < breast.length; i++) if (breast[i][0] - breast[i - 1][1] >= 0.5) gaps++;
    expect(gaps).toBeGreaterThanOrEqual(2);
  });

  it('Taue: laufendes Gut 1,8 – 3,0 cm, Wanten 3,0 – 4,2 cm, schwere Stage 4,8 – 6,5 cm; Material ohne neues Programm (Schmiede)', () => {
    expect(ROPE_DIA.run).toEqual([0.018, 0.03]);
    expect(ROPE_DIA.shroud).toEqual([0.03, 0.042]);
    expect(ROPE_DIA.stay).toEqual([0.048, 0.065]);
    expect(builder).toMatch(/forge: 'griffwicklung'/);
  });

  it('Stufe 5: dunkleres Deck und schwarzer Teer in den Fugen', () => {
    const s5 = GM_STAGE_ZONES[4] as unknown as Record<string, number[]>, s4 = GM_STAGE_ZONES[3] as unknown as Record<string, number[]>;
    expect(s5.deck[0]).toBeLessThan(1);
    expect(s5.deck[0]).toBeLessThan(s4.deck?.[0] ?? 1.2);
    expect(Math.max(...s5.tar)).toBeLessThanOrEqual(0.09);
  });
});

describe('4.9.8c-8 Ganz-Schiff-Effekte', () => {
  it('Mündungen nur an offenen, besetzten Pforten (Geschütz-Liste des Gold-Masters), gedeckelt', () => {
    // 4.9.8c-12: jede offene, bestückte Kanone (Leviathan 14 je Seite + Bug)
    expect(SHIP_FX.muzzleMax).toBeLessThanOrEqual(32);
    expect(builder).toMatch(/const mz = gfit \? \[\.\.\.gfit\.muzzlesL, \.\.\.gfit\.muzzlesR, \.\.\.gfit\.bowMuzzles\] : \[\];/);
    // die Mündungslisten entstehen nur dort, wo ein Geschütz steht
    expect(src('src/entities/ship/gmFitout.ts')).toMatch(/F\.guns\.push\([^\n]*\n\s*\}\);\n\s*\(s > 0 \? F\.muzzlesL : F\.muzzlesR\)\.push/);
  });

  it('Segel-Effekte folgen dem Segelstand: gerafft nur Glimmen, gesetzt voll (Unterliek + Tuch-Leuchten)', () => {
    expect(SHIP_FX.footFurled).toBeGreaterThan(0);
    expect(SHIP_FX.footFurled).toBeLessThan(0.35);
    expect(SHIP_FX.sailGlow[0]).toBeLessThan(SHIP_FX.sailGlow[1]);
    expect(effects).toMatch(/const fk = \(SHIP_FX\.footFurled \+ \(1 - SHIP_FX\.footFurled\) \* this\.sailK\)/);
    expect(shipTs).toMatch(/st\.sail = this\.sinking > 0 \? 0 : this\.sim\.sailSet;/);
    // Anker am Unterliek sind Kinder des Segels (Reffen, Bauch und Mastbruch ziehen mit)
    expect(builder).toMatch(/a\.name = 'fx_foot'; a\.position\.set\(u \* sw, -sh \/ 2 \+ 0\.05, 0\.12\); s\.add\(a\)/);
  });

  it('Elmsfeuer an den Topps, Glut in der Bugwelle, Untergang: Feuer zischt mit Dampf aus, Geisterfeuer/Blitze glühen weiter', () => {
    expect(effects).toMatch(/this\.elmoE\.push\(e\)/);
    expect(effects).toMatch(/Glut in der Bugwelle/);
    expect(effects).toMatch(/auch die Mündungen zischen aus/);
    const douse = JSON.parse(JSON.stringify(src('src/data/shipCosmetics.ts')));
    expect(douse).toMatch(/hellfire[\s\S]*?douse: true/);
  });

  it('+0 Programme: alle neuen Effekte sind GlowEmitter bzw. Welt-Teilchen, kein neues Material', () => {
    const added = effects.slice(effects.indexOf('4.9.8c-8'));
    expect(added).not.toMatch(/new (Mesh|Sprite|ShaderMaterial|MeshBasicMaterial|MeshStandardMaterial|PointLight)/);
  });
});

describe('4.9.8c-8 Admin, Budgets', () => {
  it('Admin-Menü: jede der 7 Klassen genau einmal', () => {
    expect(ADMIN_SHIP_CLASSES).toHaveLength(7);
    expect(new Set(ADMIN_SHIP_CLASSES.map((k) => k.id)).size).toBe(7);
    expect(new Set(ADMIN_SHIP_CLASSES.map((k) => k.name)).size).toBe(7);
  });

  it('Meshy: höchstens 160 Credits, nur Monats-Credits; 0 ElevenLabs-Credits', () => {
    const led = src('tools/ships/credits_498c8.md');
    const rows = led.split('\n').filter((l) => /^\| \d+ \|/.test(l));
    const sum = rows.reduce((a, l) => a + Number(l.split('|')[6].trim()), 0);
    expect(rows.length).toBeGreaterThan(0);
    expect(sum).toBeLessThanOrEqual(160);
    expect(led).toMatch(/dauerhaften Credits bleiben unberührt/);
    expect(led).not.toMatch(/ElevenLabs/);
  });
});

describe('4.9.8c-8 Schiffs-Pool: Klassenwechsel im Admin-Menü', () => {
  it('eine Klasse, die noch lädt, wird nie verdrängt; ein entsorgtes Modell merkt sich das Spiel nicht', async () => {
    const pool = new AssetStreamingPool(4096 * 1048576);
    const ships = new ShipClassPool(pool, 'high', 2);
    const disposed: string[] = [];
    const resolvers = new Map<string, () => void>();
    const req = (k: string) => ships.get(k, {
      load: () => new Promise<{ k: string }>((res) => resolvers.set(k, () => res({ k }))),
      bytes: () => 1, dispose: (v) => disposed.push(v.k),
    });
    const a = req('a'); resolvers.get('a')!(); await a;
    const b = req('b');            // lädt noch
    const c = req('c');            // Platz 3 bei zwei Plätzen: verdrängt die fertige Klasse a, nie die ladende b
    resolvers.get('b')!(); resolvers.get('c')!();
    await Promise.all([b, c]);
    expect(disposed).toEqual(['a']);
    expect(pool.has(shipPoolKey('b'))).toBe(true);
    const gm = readFileSync('src/entities/ship/goldMasterModel.ts', 'utf8');
    expect(gm).toMatch(/if \(a\.disposed\) return;\s*\n\s*loaded\.set\(klasse, a\);/);
    expect(gm).toMatch(/function disposeAsset\(a: GoldMasterAsset\) \{\s*\n\s*a\.disposed = true;/);
  });
});

describe('4.9.8c-8 Gewitterwand ohne dunklen Kasten am Himmel', () => {
  it('Update 6.0: gar keine Wand mehr – Zellen sind Wolkentürme am Himmel und weiche Dunstkörper', () => {
    const src = readFileSync('src/world/worldEventView.ts', 'utf8');
    // keine Zylinder, Kugeln oder Scheiben für Wetterzellen: die Klasse trägt nur Lage und Stärke ein
    expect(src).toMatch(/skyCells\[nCell\+\+\]/);
    expect(src).not.toMatch(/storm \? [\d.]+ :/);
    expect(src).not.toMatch(/wallMat|cellWall|makeWall/);
    // der Himmel formt daraus einen Turm, der zum Rand ausläuft (nie eine Kante über die ganze Höhe)
    const march = readFileSync('src/render/cloudPass.ts', 'utf8');
    expect(march).toMatch(/e\.w \* \(1\.0 - smoothstep\(0\.75, 1\.75, d \+ \(w - 0\.5\) \* 0\.7\)\)/);
    expect(readFileSync('src/world/environment.ts', 'utf8')).toMatch(/skyCells/);
  });
  it('Update 6.0: Dunstkörper haben keinen Rand – die Deckung läuft an der Silhouette stetig auf null aus', () => {
    // CPU-Zwilling von skFogBanks (Dichte (1 − r²)² im Ellipsoid, entlang des Blickstrahls ausgerechnet)
    const cover = (off: number, density: number, r: number, height: number, dist: number, y: number) => {
      const v = [0, 0, 1 / r], o = [off / r, y / height, -dist / r];
      const C = v[2] * v[2], B = o[2] * v[2], D = 1 - (o[0] ** 2 + o[1] ** 2 + o[2] ** 2) + (B * B) / C;
      if (D <= 0) return 0;
      const h = Math.sqrt(D / C), F = (s: number) => s * (D * D - s * s * (0.6666667 * D * C - 0.2 * C * C * s * s));
      return 1 - Math.exp(-density * Math.max(F(h) - F(Math.max(B / C, -h)), 0));
    };
    expect(readFileSync('src/render/atmosphere.ts', 'utf8')).toContain('0.6666667 * D * C - 0.2 * C * C * s2');
    let prev = cover(0, 0.0012, 900, 900, 4000, 5), top = prev, step = 0;
    for (let x = 5; x <= 905; x += 5) { const c = cover(x, 0.0012, 900, 900, 4000, 5); step = Math.max(step, Math.abs(c - prev)); expect(c).toBeLessThanOrEqual(prev + 1e-9); prev = c; }
    expect(top).toBeGreaterThan(0.4);          // in der Mitte deutlich da …
    expect(step).toBeLessThan(0.03);           // … aber nirgends eine Kante (je 5 m unter 3 %)
    expect(prev).toBe(0);
  });
});
