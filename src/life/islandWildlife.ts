/**
 * Patch 4.9.8b – Tierwelt einer belebten Insel, rein aus dem Blueprint (`WildlifeDef`): Möwen über Hafen, Kai, Kathedrale und Mauern (sitzen auf
 * echten Kanten, fliegen bei Annäherung auf), Fischschwärme unter Wasser am Steg, Hunde, Katzen und Krabben.
 *
 * Darstellung nur über Instanz-Netze mit vorhandenen Materialien: Möwen mit dem Möwen-Material (`createGulls`), alles andere mit dem
 * Bewuchs-Material (`vegMat`: Eckpunktfarben, Toon-Licht; `aWind`/`aSurf` = 0 → kein Wind, keine Sonder-Oberfläche) – kein neues Programm.
 * Nichts Neues je Bild: alle Zustände liegen in vorab angelegten Feldern, Matrizen über ein modulweites `Object3D`.
 */
import { BoxGeometry, BufferAttribute, ConeGeometry, SphereGeometry, type BufferGeometry, Color, InstancedMesh, Object3D, type Material, type Scene, type Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createGulls } from '../world/gull';
import { vegMat } from '../world/vegetation';
import { markShared } from '../render/dispose';
import type { IslandLifeBlueprint, P2 } from './islandLifeBlueprint';
import type { LifeNav } from './lifeNav';
import { FAUNA, faunaState, type FaunaState } from './lifeRules';
import { hashN, weatherMode } from './npcSchedule';

/** Boden und Wasser der Welt (Weltkoordinaten) */
export interface WildlifeHost {
  height(x: number, z: number, y?: number): number;
  water(x: number, z: number): number;
}

/** Teil eines Tiers: Maße (Hüllquader), Lage, Farbe, Form (`e` Ellipsoid = Standard, `k` Kegel nach oben, `b` Quader) */
type Part = [w: number, h: number, d: number, x: number, y: number, z: number, color: string, shape?: 'e' | 'k' | 'b'];
const _c = new Color();
/**
 * Netz aus gerundeten Teilen (Ellipsoide, Kegel, wenige Quader) mit Eckpunktfarben und den Attributen des Bewuchs-Materials
 * (Wind und Oberfläche 0): gleiches Material, gleiches Programm – runde Körper kosten nur Eckpunkte, keinen Shader
 */
function boxes(parts: readonly Part[]): BufferGeometry {
  const geos = parts.map(([w, h, d, x, y, z, col, shape = 'e']) => {
    const base = shape === 'b' ? new BoxGeometry(w, h, d) : shape === 'k' ? new ConeGeometry(0.5, 1, 8, 1) : new SphereGeometry(0.5, 12, 8);
    if (shape !== 'b') base.scale(w, h, d);
    const g = base.index ? base.toNonIndexed() : base;
    if (g !== base) base.dispose();
    g.translate(x, y, z);
    _c.set(col);
    const n = g.getAttribute('position').count, c = new Float32Array(n * 3);
    // Unterseiten etwas dunkler (Eigenschatten)
    const ny = g.getAttribute('normal');
    for (let i = 0; i < n; i++) { const k = ny.getY(i) < -0.5 ? 0.7 : 1; c[i * 3] = _c.r * k; c[i * 3 + 1] = _c.g * k; c[i * 3 + 2] = _c.b * k; }
    g.setAttribute('color', new BufferAttribute(c, 3));
    g.deleteAttribute('uv');
    return g;
  });
  const m = mergeGeometries(geos, false)!;
  for (const g of geos) g.dispose();
  const n = m.getAttribute('position').count;
  m.setAttribute('aWind', new BufferAttribute(new Float32Array(n), 1));
  m.setAttribute('aSurf', new BufferAttribute(new Float32Array(n), 1));
  m.setAttribute('aBk', new BufferAttribute(new Float32Array(n * 2), 2));
  return markShared(m);
}

let GEO: { fish: BufferGeometry; dogBody: BufferGeometry; dogLeg: BufferGeometry; dogHead: BufferGeometry; catBody: BufferGeometry; catTail: BufferGeometry; crab: BufferGeometry } | null = null;

/** 4.9.8b-Polish: Hüftgelenke der vier Hundebeine im Körperraum (vorn links, vorn rechts, hinten links, hinten rechts) */
export const DOG_HIPS: readonly (readonly [number, number, number])[] = [[0.085, 0.45, 0.22], [-0.085, 0.45, 0.22], [0.085, 0.45, -0.22], [-0.085, 0.45, -0.22]];
/**
 * 4.9.8b-Polish – Trab: diagonale Beinpaare schwingen gleich (vorn links + hinten rechts, vorn rechts + hinten links), die Paare gegenläufig.
 * `phase` in rad (läuft mit der zurückgelegten Strecke), `k` 0 … 1 (Stand → Trab). Rein, getestet.
 */
export function dogLegAngles(phase: number, k: number, out: number[]): number[] {
  const a = Math.sin(phase) * FAUNA.dogTrot.swing * k;
  out[0] = a; out[3] = a; out[1] = -a; out[2] = -a;
  return out;
}
/**
 * 4.9.8b-Polish – Katzen-Schwanz aus drei Gliedern: in Ruhe eine liegende S-Kurve (Gierwinkel je Glied wechseln das Vorzeichen) mit langsamer
 * Welle, beim Traben ein angehobenes Fragezeichen. `yaw`/`pitch` je Glied relativ zum Körper (rad). Rein, getestet.
 */
export function catTailPose(t: number, moving: boolean, phase: number, yaw: number[], pitch: number[]): void {
  const T = FAUNA.catTail, w = Math.sin(t * 1.3 + phase) * T.wave, k = moving ? 0.35 : 1;
  let acc = 0;
  for (let i = 0; i < T.segs; i++) {
    acc += T.bend[i] * k * (1 + (i === 0 ? w : -w * 0.6)) + (i === T.segs - 1 ? w * 0.8 : 0);
    yaw[i] = acc;
    pitch[i] = moving ? [0.55, 0.3, -0.35][i] : [-0.22, 0, 0.04][i];
  }
}
function geos() {
  return GEO ??= {
    // Hering: schlank, silbern mit dunklem Rücken, Schwanzflosse
    fish: boxes([[0.05, 0.06, 0.2, 0, 0, 0, '#a9b8bf'], [0.03, 0.025, 0.15, 0, 0.022, -0.005, '#3e5560'], [0.012, 0.06, 0.07, 0, 0, -0.12, '#7d8e96']]),
    // Hund: Rumpf mit Brust und hellem Bauch, vier Beine mit Pfoten, Rute; Kopf eigenes Netz (dreht zur Spielfigur), Drehpunkt am Hals
    dogBody: boxes([
      [0.27, 0.27, 0.66, 0, 0.5, -0.02, '#8a5a34'], [0.26, 0.3, 0.3, 0, 0.53, 0.2, '#8a5a34'], [0.2, 0.12, 0.46, 0, 0.42, 0.02, '#c9a47a'],
      // Schulter- und Keulenansatz (die Beine selbst sind ein eigenes Netz: 4.9.8b-Polish, Trab)
      [0.1, 0.14, 0.13, 0.085, 0.43, 0.22, '#7a4e2c'], [0.1, 0.14, 0.13, -0.085, 0.43, 0.22, '#7a4e2c'],
      [0.11, 0.16, 0.15, 0.085, 0.44, -0.22, '#7a4e2c'], [0.11, 0.16, 0.15, -0.085, 0.44, -0.22, '#7a4e2c'],
      [0.06, 0.07, 0.3, 0, 0.64, -0.44, '#8a5a34'],
    ]),
    // ein Bein mit Pfote, Drehpunkt an der Hüfte (oben), hängt nach unten
    dogLeg: boxes([[0.09, 0.44, 0.105, 0, -0.22, 0, '#7a4e2c'], [0.08, 0.05, 0.11, 0, -0.42, 0.02, '#5e3c22']]),
    dogHead: boxes([
      [0.2, 0.19, 0.22, 0, 0.07, 0.1, '#8a5a34'], [0.11, 0.1, 0.17, 0, 0.02, 0.25, '#c9a47a'], [0.05, 0.04, 0.03, 0, 0.05, 0.335, '#1d1a18'],
      [0.07, 0.13, 0.04, 0.07, 0.19, 0.05, '#5e3c22', 'k'], [0.07, 0.13, 0.04, -0.07, 0.19, 0.05, '#5e3c22', 'k'],
      [0.025, 0.025, 0.02, 0.05, 0.1, 0.2, '#14110f'], [0.025, 0.025, 0.02, -0.05, 0.1, 0.2, '#14110f'],
    ]),
    // Katze: liegender Laib (Pfoten unter dem Körper), Kopf mit Ohren und heller Schnauze; Schwanz eigenes Netz (zuckt), Drehpunkt an der Wurzel
    catBody: boxes([
      [0.2, 0.17, 0.38, 0, 0.09, 0, '#6f6a66'], [0.14, 0.08, 0.3, 0, 0.15, -0.01, '#4f4a47'],
      [0.06, 0.04, 0.08, 0.05, 0.02, 0.17, '#d8d2c8'], [0.06, 0.04, 0.08, -0.05, 0.02, 0.17, '#d8d2c8'],
      [0.15, 0.13, 0.13, 0, 0.21, 0.2, '#6f6a66'], [0.06, 0.04, 0.04, 0, 0.19, 0.265, '#d8d2c8'],
      [0.05, 0.07, 0.03, 0.045, 0.3, 0.19, '#4f4a47', 'k'], [0.05, 0.07, 0.03, -0.045, 0.3, 0.19, '#4f4a47', 'k'],
      [0.02, 0.02, 0.01, 0.03, 0.225, 0.262, '#b8c23a'], [0.02, 0.02, 0.01, -0.03, 0.225, 0.262, '#b8c23a'],
    ]),
    // ein Schwanzglied (drei je Katze), Drehpunkt an der Wurzel, zeigt nach −z
    catTail: boxes([[0.04, 0.04, 0.13, 0, 0, -0.055, '#4f4a47']]),
    // Krabbe: flacher Panzer, Scheren, Beine
    crab: boxes([
      [0.17, 0.06, 0.13, 0, 0.05, 0, '#a5482c'], [0.06, 0.045, 0.06, 0.1, 0.04, 0.08, '#b9573a'], [0.06, 0.045, 0.06, -0.1, 0.04, 0.08, '#b9573a'],
      [0.26, 0.015, 0.02, 0, 0.025, 0.02, '#7d3520', 'b'], [0.26, 0.015, 0.02, 0, 0.025, -0.03, '#7d3520', 'b'],
      [0.015, 0.03, 0.015, 0.03, 0.09, 0.05, '#1d1a18'], [0.015, 0.03, 0.015, -0.03, 0.09, 0.05, '#1d1a18'],
    ]),
  };
}

const D = new Object3D();
const wrap = (a: number) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
const turn = (cur: number, want: number, max: number) => { const d = wrap(want - cur); return cur + (d > max ? max : d < -max ? -max : d); };

interface Gull { mode: 0 | 1 | 2 | 3; up: number; zone: number; perch: number; x: number; y: number; z: number; yaw: number; roll: number; pitch: number; spd: number; ph: number; fl: number; vis: number; dir: number; t: number; seed: number }
const G_FLY = 0, G_LAND = 1, G_SIT = 2, G_UP = 3;

interface Walker { x: number; y: number; z: number; yaw: number; path: Float32Array; pi: number; pn: number; t: number; spot: number; head: number; home: number; seed: number; hop: number; perchY: number; flee: number; gait: number; trot: number }
const _legs = [0, 0, 0, 0], _ty = [0, 0, 0], _tp = [0, 0, 0];

/**
 * Die Tierwelt einer Insel. `ox`/`oz` = Inselmitte in der Welt (Blueprint-Koordinaten sind Inselkoordinaten).
 * `update` je Bild mit Uhrzeit, Wetter, Spielfigur (zu Fuß oder null), ihrem Tempo, Schiff (Rumpf über den Fischen) und Kamera.
 */
export class IslandWildlife {
  readonly group: Object3D[] = [];
  private readonly gullMesh: InstancedMesh;
  private readonly gullFlap: Float32Array;
  private readonly gullAttr: { needsUpdate: boolean };
  private readonly gulls: Gull[] = [];
  private readonly perchTaken: Int16Array;
  private readonly fish: InstancedMesh;
  private readonly fishSt: Float32Array;
  private readonly fishOff: Float32Array;
  private readonly dogs: Walker[] = [];
  private readonly cats: Walker[] = [];
  private readonly dogBody: InstancedMesh;
  private readonly dogLeg: InstancedMesh;
  private readonly dogHead: InstancedMesh;
  private readonly catBody: InstancedMesh;
  private readonly catTail: InstancedMesh;
  private readonly crab: InstancedMesh;
  private readonly crabSt: Float32Array;
  private readonly st: FaunaState = { gullsFly: 1, gullsShown: 1, gullHeight: 1, fishDepth: 1, dogsShelter: false, catsShelter: false, crabs: true };
  private crabK = 1;
  private t = 0;
  /** Zähler für Prüfungen (sichtbare Tiere je Art) */
  readonly counts = { gullsFlying: 0, gullsPerched: 0, gullsShown: 0, fish: 0, fishMinDepth: 99, dogs: 0, cats: 0, crabs: 0, dogsSheltered: 0, catsSheltered: 0 };

  constructor(private readonly bp: IslandLifeBlueprint, private readonly ox: number, private readonly oz: number, private readonly nav: LifeNav, private readonly host: WildlifeHost, scene: Scene) {
    const W = bp.wildlife, g = geos(), mat = vegMat() as Material;
    const inst = (geo: BufferGeometry, n: number, shadow: boolean) => {
      const m = new InstancedMesh(geo, mat, Math.max(1, n));
      m.count = n; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; m.userData.noOutline = true;
      scene.add(m); this.group.push(m);
      return m;
    };
    // Möwen
    const swarm = createGulls(FAUNA.gulls);
    this.gullMesh = swarm.mesh; this.gullMesh.userData.noOutline = true;
    this.gullFlap = swarm.flap.array as Float32Array; this.gullAttr = swarm.flap;
    scene.add(this.gullMesh); this.group.push(this.gullMesh);
    this.perchTaken = new Int16Array(W.gullPerches.length).fill(-1);
    for (let i = 0; i < FAUNA.gulls; i++) {
      const s = hashN(bp.seed, 0x6011, i), zone = s % Math.max(1, W.gullZones.length), z = W.gullZones[zone];
      const a = ((s >>> 8) % 628) / 100;
      this.gulls.push({ mode: G_FLY, up: 0, zone, perch: -1, x: ox + z.x + Math.cos(a) * z.r, y: z.y, z: oz + z.z + Math.sin(a) * z.r, yaw: a + Math.PI / 2, roll: 0, pitch: 0, spd: FAUNA.gullSpeed, ph: (s >>> 4) % 7, fl: 0.6, vis: 1, dir: s & 1 ? 1 : -1, t: ((s >>> 12) % 100) / 10, seed: s });
    }
    // Fische: je Schwarm feste Bahnen (Radius, Winkel, Tempo) plus Fluchtversatz
    const nf = W.fishZones.length * FAUNA.fishPer;
    this.fish = inst(g.fish, nf, false);
    this.fishSt = new Float32Array(nf * 4);
    this.fishOff = new Float32Array(nf * 2);
    for (let i = 0; i < nf; i++) {
      const s = hashN(bp.seed, 0xf15, i);
      this.fishSt[i * 4] = 0.35 + ((s % 100) / 100) * 0.65; this.fishSt[i * 4 + 1] = ((s >>> 8) % 628) / 100;
      this.fishSt[i * 4 + 2] = (0.5 + ((s >>> 16) % 100) / 120) * (s & 1 ? 1 : -1); this.fishSt[i * 4 + 3] = ((s >>> 20) % 100) / 100;
    }
    // Hunde und Katzen
    const walker = (x: number, z: number, yaw: number, home: number, seed: number, perchY = 0): Walker => ({ x, y: perchY, z, yaw, path: new Float32Array(160), pi: 0, pn: 0, t: 2 + (seed % 9), spot: 0, head: 0, home, seed, hop: 0, perchY, flee: 0, gait: (seed % 628) / 100, trot: 0 });
    const gy = (x: number, z: number) => { const h = host.height(x, z); return Number.isFinite(h) ? h : 1; };
    W.dogZones.forEach((dz, i) => { const s = dz.spots[0]; this.dogs.push(walker(ox + s[0], oz + s[1], s[2], i, hashN(bp.seed, 0xd06, i), gy(ox + s[0], oz + s[1]))); });
    W.catZones.forEach((cz, i) => { const s = cz.spots[0]; if (s) this.cats.push(walker(ox + s[0], oz + s[1], s[3], i, hashN(bp.seed, 0xca7, i), gy(ox + s[0], oz + s[1]))); });
    this.dogBody = inst(g.dogBody, this.dogs.length, true);
    this.dogLeg = inst(g.dogLeg, this.dogs.length * 4, true);
    this.dogHead = inst(g.dogHead, this.dogs.length, true);
    this.catBody = inst(g.catBody, this.cats.length, true);
    this.catTail = inst(g.catTail, this.cats.length * FAUNA.catTail.segs, false);
    // Krabben: Lage auf der Linie (0 … 1), Tempo, Pause
    const nc = W.crabZones.length * FAUNA.crabsPer;
    this.crab = inst(g.crab, nc, false);
    this.crabSt = new Float32Array(nc * 4);
    for (let i = 0; i < nc; i++) { const s = hashN(bp.seed, 0xc4ab, i); this.crabSt[i * 4] = ((s % 1000) / 1000); this.crabSt[i * 4 + 2] = (s >>> 10) % 3; }
  }

  update(dt: number, hour: number, weatherId: string, fury: number, player: Vector3 | null, pSpeed: number, hull: { x: number; z: number } | null, cam: Vector3) {
    // fern: nichts rechnen (die Netze bleiben stehen; über 260 m sieht man die Tiere nicht)
    const far = Math.hypot(cam.x - this.ox, cam.z - this.oz) > 420;
    for (const m of this.group) m.visible = !far;
    if (far) return;
    this.t += dt;
    const st = faunaState(hour, weatherMode(weatherId, fury), this.st);
    const c = this.counts;
    c.gullsFlying = c.gullsPerched = c.gullsShown = c.fish = c.dogs = c.cats = c.crabs = c.dogsSheltered = c.catsSheltered = 0; c.fishMinDepth = 99;
    this.updateGulls(dt, st, player);
    this.updateFish(dt, st, player, hull);
    this.updateDogs(dt, st, player);
    this.updateCats(dt, st, player, pSpeed);
    this.updateCrabs(dt, st, player);
  }

  // ---------- Möwen ----------
  private updateGulls(dt: number, st: FaunaState, player: Vector3 | null) {
    const W = this.bp.wildlife, P = W.gullPerches, fa = this.gullFlap, n = this.gulls.length;
    const shown = Math.round(n * st.gullsShown), flyN = Math.round(shown * st.gullsFly);
    for (let i = 0; i < n; i++) {
      const g = this.gulls[i];
      g.t -= dt;
      const want = i < shown ? 1 : 0;
      g.vis += Math.max(-dt * 0.6, Math.min(dt * 0.6, want - g.vis));
      // sitzen sollen: die über der Flugzahl (nachts alle), auf einem freien Sitzplatz
      const shouldSit = i >= flyN && want > 0;
      if (g.mode === G_FLY && shouldSit && g.t <= 0 && P.length) {
        let best = -1, bd = Infinity;
        for (let k = 0; k < P.length; k++) {
          if (this.perchTaken[k] >= 0) continue;
          const p = P[k], d = (this.ox + p.x - g.x) ** 2 + (this.oz + p.z - g.z) ** 2 + ((i * 37 + k * 11) % 13) * 40;
          if (player && Math.hypot(this.ox + p.x - player.x, this.oz + p.z - player.z) < FAUNA.gullFlee * 2) continue;
          if (d < bd) { bd = d; best = k; }
        }
        if (best >= 0) { g.mode = G_LAND; g.perch = best; this.perchTaken[best] = i; }
      }
      if ((g.mode === G_SIT || g.mode === G_LAND) && (!shouldSit || want === 0)) this.leavePerch(g, i, 4 + (i % 3));
      // Annäherung: auffliegen
      if (g.mode === G_SIT && player && Math.hypot(player.x - g.x, player.z - g.z) < FAUNA.gullFlee && Math.abs(player.y - g.y) < 4) this.leavePerch(g, i, 12 + (i % 5) * 2);
      let tx: number, ty: number, tz: number, wantSpd = FAUNA.gullSpeed + (i % 4) * 0.4, rate = 1.4;
      if (g.mode === G_SIT) {
        const p = P[g.perch];
        g.x = this.ox + p.x; g.z = this.oz + p.z; g.y = p.y + 0.02; g.pitch = 0; g.roll = 0;
        g.yaw = p.yaw + Math.sin(this.t * 0.3 + i) * 0.35;
        fa[i * 2] = g.ph; fa[i * 2 + 1] = -1;
        this.placeGull(i, g); c_count(this.counts, 'gullsPerched', g.vis);
        continue;
      }
      if (g.mode === G_LAND) {
        const p = P[g.perch];
        tx = this.ox + p.x; tz = this.oz + p.z;
        const d = Math.hypot(tx - g.x, tz - g.z);
        ty = p.y + Math.min(6, d * 0.35);
        wantSpd = Math.max(1.8, Math.min(8, d * 0.6)); rate = 2.6;
        if (d < 0.5 && Math.abs(g.y - p.y) < 0.6) { g.mode = G_SIT; }
      } else {
        // Kreis über der Zone (Aufwind), Fischschwarm in der Nähe zieht die Bahn tiefer; im Sturm flach
        const z = W.gullZones[g.zone];
        const cx = this.ox + z.x, cz = this.oz + z.z;
        const a = Math.atan2(g.z - cz, g.x - cx) + g.dir * 0.5;
        const r = z.r * (0.85 + 0.2 * Math.sin(this.t * 0.17 + i));
        tx = cx + Math.cos(a) * r; tz = cz + Math.sin(a) * r;
        const wy = this.host.water(g.x, g.z);
        ty = Math.max(wy + 3, wy + (z.y + Math.sin(this.t * 0.6 + i) * 2) * st.gullHeight);
        if (g.mode === G_UP) { g.up -= dt; ty += 3; rate = 1; if (g.up <= 0) g.mode = G_FLY; }
        // die Unsichtbaren ziehen davon (hoch und weg), statt zu verschwinden, wo man hinsieht – ganz ausgeblendet warten sie geparkt
        // knapp außerhalb ihres Kreises (sonst flogen sie im 24-h-Orkan Kilometer weit und kamen danach erst nach Minuten zurück)
        if (want === 0) {
          if (g.vis < 0.02) {
            const pa = (g.seed % 628) / 100;
            g.x = cx + Math.cos(pa) * (z.r + 60); g.z = cz + Math.sin(pa) * (z.r + 60); g.y = z.y + 25; g.yaw = pa + Math.PI; g.mode = G_FLY;
            fa[i * 2] = g.ph; fa[i * 2 + 1] = 0;
            this.placeGull(i, g);
            continue;
          }
          ty += 20; tx = g.x + Math.sin(g.yaw) * 30; tz = g.z + Math.cos(g.yaw) * 30;
        }
      }
      const wantYaw = Math.atan2(tx - g.x, tz - g.z), diff = wrap(wantYaw - g.yaw);
      g.yaw += Math.max(-rate * dt, Math.min(rate * dt, diff));
      // Schräglage in der Kurve (Banking)
      g.roll += (-Math.max(-1, Math.min(1, diff)) * 0.7 - g.roll) * Math.min(1, dt * 2.4);
      g.spd += (wantSpd - g.spd) * Math.min(1, dt * 1.2);
      const vy = Math.max(-5, Math.min(4, (ty - g.y) * 0.8));
      g.y += vy * dt;
      g.x += Math.sin(g.yaw) * g.spd * dt; g.z += Math.cos(g.yaw) * g.spd * dt;
      g.pitch += (Math.atan2(vy, Math.max(g.spd, 1)) - g.pitch) * Math.min(1, dt * 3);
      // Flügel: asynchrones Schlagen und Gleiten (eigene Phase je Möwe), beim Steigen und Landen kräftig
      const cyc = Math.sin(this.t * 0.4 + g.seed % 7 + i * 1.3);
      const wantFl = Math.min(1, (g.mode !== G_FLY ? 0.7 : 0.1) + 0.9 * Math.max(0, Math.min(1, (cyc + 0.15) / 0.6)) + Math.max(0, vy) * 0.2);
      g.fl += (wantFl - g.fl) * Math.min(1, dt * 2.5);
      g.ph += dt * (7.5 + (i % 4) * 0.8) * (0.35 + 0.65 * g.fl);
      fa[i * 2] = g.ph; fa[i * 2 + 1] = g.fl;
      this.placeGull(i, g); c_count(this.counts, 'gullsFlying', g.vis);
    }
    this.counts.gullsShown = shown;
    this.gullMesh.instanceMatrix.needsUpdate = true;
    this.gullAttr.needsUpdate = true;
  }

  private leavePerch(g: Gull, i: number, t: number) {
    if (g.perch >= 0 && this.perchTaken[g.perch] === i) this.perchTaken[g.perch] = -1;
    // erst steil hoch (1,6 s), danach frühestens nach t Sekunden wieder landen
    g.perch = -1; g.mode = G_UP; g.up = 1.6; g.t = t; g.spd = Math.max(g.spd, 3);
  }

  private placeGull(i: number, g: Gull) {
    D.position.set(g.x, g.y, g.z);
    D.rotation.set(-g.pitch, g.yaw, g.roll, 'YXZ');
    D.scale.setScalar(0.85 * g.vis + 1e-4);
    D.updateMatrix();
    this.gullMesh.setMatrixAt(i, D.matrix);
  }

  // ---------- Fische ----------
  private updateFish(dt: number, st: FaunaState, player: Vector3 | null, hull: { x: number; z: number } | null) {
    const W = this.bp.wildlife, S = this.fishSt, O = this.fishOff;
    const swimmer = player && player.y < this.host.water(player.x, player.z) + 0.2 ? player : null;
    let k = 0;
    for (let zi = 0; zi < W.fishZones.length; zi++) {
      const z = W.fishZones[zi], cx = this.ox + z.x + Math.sin(this.t * 0.07 + zi) * z.r * 0.3, cz = this.oz + z.z + Math.cos(this.t * 0.06 + zi * 2) * z.r * 0.3;
      for (let f = 0; f < FAUNA.fishPer; f++, k++) {
        const r = S[k * 4] * z.r * 0.6, a = S[k * 4 + 1] + this.t * S[k * 4 + 2] * 0.6;
        let x = cx + Math.cos(a) * r + O[k * 2], zz = cz + Math.sin(a) * r + O[k * 2 + 1];
        // Flucht vor Rumpf oder Schwimmer: weg vom Störer, danach langsam zurück in den Schwarm
        for (const th of [hull, swimmer]) {
          if (!th) continue;
          const dx = x - th.x, dz = zz - th.z, d = Math.hypot(dx, dz);
          if (d < FAUNA.fishFlee && d > 1e-3) { const push = (FAUNA.fishFlee - d) * 3.2 * dt; O[k * 2] += (dx / d) * push; O[k * 2 + 1] += (dz / d) * push; }
        }
        O[k * 2] *= 1 - Math.min(1, dt * 0.35); O[k * 2 + 1] *= 1 - Math.min(1, dt * 0.35);
        x = cx + Math.cos(a) * r + O[k * 2]; zz = cz + Math.sin(a) * r + O[k * 2 + 1];
        const wy = this.host.water(x, zz);
        let y = wy - z.depth * st.fishDepth - S[k * 4 + 3] * 0.4;
        const bed = this.host.height(x, zz);
        if (Number.isFinite(bed) && bed < wy) y = Math.max(y, bed + 0.12);
        y = Math.min(y, wy - FAUNA.fishMinDepth);
        // unter festem Boden (Steg-Pfahl, Ufer): nicht zeichnen
        const under = !(Number.isFinite(bed) && bed > wy - FAUNA.fishMinDepth - 0.1);
        // Blick in Schwimmrichtung (Tangente der Kreisbahn), Schwanzschlag als kleines Pendeln
        const sg = S[k * 4 + 2] > 0 ? 1 : -1, yaw = Math.atan2(-Math.sin(a) * sg, Math.cos(a) * sg);
        D.position.set(x, y, zz); D.rotation.set(0, yaw + Math.sin(this.t * 6 + k) * 0.15, 0);
        D.scale.setScalar(under ? 0.8 + S[k * 4 + 3] * 0.4 : 1e-4);
        D.updateMatrix(); this.fish.setMatrixAt(k, D.matrix);
        if (under) { this.counts.fish++; this.counts.fishMinDepth = Math.min(this.counts.fishMinDepth, wy - y); }
      }
    }
    this.fish.instanceMatrix.needsUpdate = true;
  }

  // ---------- Hunde ----------
  private updateDogs(dt: number, st: FaunaState, player: Vector3 | null) {
    const W = this.bp.wildlife;
    this.dogs.forEach((d, i) => {
      const zone = W.dogZones[d.home];
      d.t -= dt;
      const target = st.dogsShelter ? zone.shelter : zone.spots[d.spot % zone.spots.length];
      const tx = this.ox + target[0], tz = this.oz + target[1];
      // neues Ziel: Platzwechsel ab und zu, Unterstand bei Regen
      if (d.pn === 0 && Math.hypot(tx - d.x, tz - d.z) > 0.6) this.route(d, tx, tz);
      else if (d.pn === 0 && !st.dogsShelter && d.t <= 0) { d.spot = (d.spot + 1 + (d.seed >>> (i + 3)) % 2) % zone.spots.length; d.t = 25 + (d.seed % 30); }
      const x0 = d.x, z0 = d.z;
      const moving = this.walk(d, dt, 1.5, target[2]);
      // Trab: Phase läuft mit der Strecke (kein Gleiten), Ein-/Ausblenden über `trot`
      d.gait += Math.hypot(d.x - x0, d.z - z0) * FAUNA.dogTrot.stepsPerM * Math.PI;
      d.trot += ((moving ? 1 : 0) - d.trot) * Math.min(1, dt * 6);
      // Kopf: zur Spielfigur, wenn sie nah ist (höchstens 60°), sonst schnuppern
      let hw = Math.sin(this.t * 0.5 + i) * 0.25;
      if (player) {
        const dx = player.x - d.x, dz = player.z - d.z, rel = wrap(Math.atan2(dx, dz) - d.yaw);
        if (Math.hypot(dx, dz) < FAUNA.dogLook && Math.abs(rel) < 1.6) hw = Math.max(-1.05, Math.min(1.05, rel));
      }
      d.head += (hw - d.head) * Math.min(1, dt * 3);
      // Körper hebt sich zweimal je Schrittfolge (jedes diagonale Paar stößt ab), im Stand nur Atmen
      const bob = Math.abs(Math.cos(d.gait)) * 0.025 * d.trot + Math.sin(this.t * 1.6 + i) * 0.006 * (1 - d.trot);
      D.position.set(d.x, d.y + bob, d.z); D.rotation.set(0, d.yaw, 0); D.scale.setScalar(1); D.updateMatrix(); this.dogBody.setMatrixAt(i, D.matrix);
      const sy = Math.sin(d.yaw), cy = Math.cos(d.yaw);
      dogLegAngles(d.gait, d.trot, _legs);
      for (let l = 0; l < 4; l++) {
        const [hx, hy, hz] = DOG_HIPS[l];
        D.position.set(d.x + hx * cy + hz * sy, d.y + bob + hy, d.z - hx * sy + hz * cy);
        D.rotation.set(_legs[l], d.yaw, 0, 'YXZ'); D.updateMatrix(); this.dogLeg.setMatrixAt(i * 4 + l, D.matrix);
      }
      D.rotation.order = 'XYZ';
      D.position.set(d.x + sy * 0.33, d.y + 0.62 + bob, d.z + cy * 0.33); D.rotation.set(moving ? 0.1 : -0.05, d.yaw + d.head, 0); D.updateMatrix(); this.dogHead.setMatrixAt(i, D.matrix);
      this.counts.dogs++;
      if (st.dogsShelter && Math.hypot(tx - d.x, tz - d.z) < 0.8) this.counts.dogsSheltered++;
    });
    this.dogBody.instanceMatrix.needsUpdate = true; this.dogHead.instanceMatrix.needsUpdate = true; this.dogLeg.instanceMatrix.needsUpdate = true;
  }

  // ---------- Katzen ----------
  private updateCats(dt: number, st: FaunaState, player: Vector3 | null, pSpeed: number) {
    const W = this.bp.wildlife;
    this.cats.forEach((c, i) => {
      const zone = W.catZones[c.home];
      c.t -= dt;
      // Sprint dicht vorbei: abspringen und ein Stück wegtraben
      if (player && pSpeed > 4.2 && c.flee <= 0 && Math.hypot(player.x - c.x, player.z - c.z) < FAUNA.catFlee) {
        const a = Math.atan2(c.x - player.x, c.z - player.z);
        c.flee = 9; this.route(c, c.x + Math.sin(a) * 3.5, c.z + Math.cos(a) * 3.5, true);
      }
      if (c.flee > 0) c.flee -= dt;
      const spot = zone.spots[c.spot % zone.spots.length];
      const sh = st.catsShelter;
      const tx = this.ox + (sh ? zone.shelter[0] : spot[0]), tz = this.oz + (sh ? zone.shelter[1] : spot[1]);
      if (c.pn === 0 && c.flee <= 0 && Math.hypot(tx - c.x, tz - c.z) > 0.5) this.route(c, tx, tz);
      else if (c.pn === 0 && !sh && c.t <= 0 && c.flee <= 0) { c.spot = (c.spot + 1) % zone.spots.length; c.t = 40 + (c.seed % 40); }
      const moving = this.walk(c, dt, 1.1, sh ? zone.shelter[2] : spot[3]);
      // Sitzhöhe: auf der Kiste nur am eigenen Platz (weicher Sprung hinauf und hinunter), sonst Boden
      const atPerch = !sh && c.flee <= 0 && c.pn === 0 && Math.hypot(tx - c.x, tz - c.z) < 0.5;
      const gy = c.y;
      c.hop += ((atPerch ? 1 : 0) - c.hop) * Math.min(1, dt * 5);
      const yy = gy + (spot[2] - gy) * c.hop * (atPerch ? 1 : 0) + Math.sin(Math.PI * c.hop) * 0.15 * (c.hop > 0.02 && c.hop < 0.98 ? 1 : 0);
      D.position.set(c.x, atPerch ? Math.max(gy, yy) : gy, c.z); D.rotation.set(0, c.yaw, 0); D.scale.setScalar(moving ? 1.04 : 1); D.updateMatrix(); this.catBody.setMatrixAt(i, D.matrix);
      // 4.9.8b-Polish: Schwanz aus drei Gliedern – liegende S-Kurve mit Welle (Ruhe), angehobenes Fragezeichen (Traben); die Spitze zuckt
      const flick = moving ? 0 : (Math.sin(this.t * 7.1 + i) > 0.85 ? 0.35 : 0);
      catTailPose(this.t, moving, i * 2.1, _ty, _tp);
      const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), L = 0.11, S = FAUNA.catTail.segs;
      let px = c.x - sy * 0.17, py = D.position.y + 0.11, pz = c.z - cy * 0.17;
      D.scale.setScalar(1);
      for (let k = 0; k < S; k++) {
        const ya = c.yaw + _ty[k] + (k === S - 1 ? flick : 0), pa = _tp[k];
        D.position.set(px, py, pz); D.rotation.set(pa, ya, 0, 'YXZ'); D.updateMatrix(); this.catTail.setMatrixAt(i * S + k, D.matrix);
        px -= L * Math.cos(pa) * Math.sin(ya); py += L * Math.sin(pa); pz -= L * Math.cos(pa) * Math.cos(ya);
      }
      D.rotation.order = 'XYZ';
      this.counts.cats++;
      if (sh && Math.hypot(tx - c.x, tz - c.z) < 0.8) this.counts.catsSheltered++;
    });
    this.catBody.instanceMatrix.needsUpdate = true; this.catTail.instanceMatrix.needsUpdate = true;
  }

  /** Weg übers Wegenetz der Insel (direkt, wenn kurz) */
  private route(w: Walker, tx: number, tz: number, direct = false) {
    if (direct || Math.hypot(tx - w.x, tz - w.z) < 4) { w.path[0] = tx; w.path[1] = tz; w.pn = 1; w.pi = 0; return; }
    const n = this.nav.path(w.x - this.ox, w.z - this.oz, tx - this.ox, tz - this.oz, w.path);
    for (let i = 0; i < n; i++) { w.path[i * 2] += this.ox; w.path[i * 2 + 1] += this.oz; }
    w.pn = n; w.pi = 0;
  }

  /** ein Schritt auf dem Weg; true = unterwegs. Am Ziel dreht sich das Tier in die Blickrichtung des Platzes */
  private walk(w: Walker, dt: number, speed: number, yaw: number): boolean {
    if (w.pi >= w.pn) {
      w.pn = 0;
      w.yaw = turn(w.yaw, yaw, 1.2 * dt);
      const gy = this.host.height(w.x, w.z, w.y + 0.3);
      if (Number.isFinite(gy)) w.y = gy;
      return false;
    }
    const tx = w.path[w.pi * 2], tz = w.path[w.pi * 2 + 1], dx = tx - w.x, dz = tz - w.z, d = Math.hypot(dx, dz);
    if (d < 0.35) { w.pi++; return true; }
    w.yaw = turn(w.yaw, Math.atan2(dx, dz), 3 * dt);
    const s = Math.min(d, speed * dt * Math.max(0.2, Math.cos(wrap(Math.atan2(dx, dz) - w.yaw))));
    w.x += Math.sin(w.yaw) * s; w.z += Math.cos(w.yaw) * s;
    const gy = this.host.height(w.x, w.z, w.y + 0.3);
    if (Number.isFinite(gy)) w.y = gy;
    return true;
  }

  // ---------- Krabben ----------
  private updateCrabs(dt: number, st: FaunaState, player: Vector3 | null) {
    const W = this.bp.wildlife, S = this.crabSt;
    // im Unwetter graben sie sich ein (sinken weich in den Sand), danach kommen sie zurück
    this.crabK += ((st.crabs ? 1 : 0) - this.crabK) * Math.min(1, dt * 0.8);
    let k = 0;
    for (const zone of W.crabZones) {
      const pts = zone.pts, n = pts.length;
      for (let c = 0; c < FAUNA.crabsPer; c++, k++) {
        if (n < 2) { D.scale.setScalar(1e-4); D.updateMatrix(); this.crab.setMatrixAt(k, D.matrix); continue; }
        // Seitwärts-Huschen: kurze Läufe, dann Pause; vor der Spielfigur schnell weg
        S[k * 4 + 2] -= dt;
        let v = 0;
        const [x0, z0, ang] = this.alongLine(pts, S[k * 4]);
        if (player && Math.hypot(player.x - x0, player.z - z0) < FAUNA.crabFlee) {
          const [x1, z1] = this.alongLine(pts, Math.min(1, S[k * 4] + 0.01));
          v = ((x1 - x0) * (x0 - player.x) + (z1 - z0) * (z0 - player.z)) > 0 ? 1.6 : -1.6;
        } else if (S[k * 4 + 2] < 0) {
          if (S[k * 4 + 2] < -0.7) S[k * 4 + 2] = 1 + ((k * 7 + Math.floor(this.t)) % 5) * 0.5;
          else v = (k + Math.floor(this.t / 3)) % 2 ? 0.7 : -0.7;
        }
        const len = this.lineLen(pts);
        S[k * 4] = Math.max(0.01, Math.min(0.99, S[k * 4] + (v * dt) / Math.max(1, len)));
        const [x, z] = this.alongLine(pts, S[k * 4]);
        const gy = this.host.height(x, z);
        const ok = Number.isFinite(gy);
        D.position.set(x, (ok ? gy : 0) - (1 - this.crabK) * 0.12, z);
        // quer zur Laufrichtung: Krabben laufen seitwärts
        D.rotation.set(0, ang + Math.PI / 2 + Math.sin(this.t * 0.7 + k) * 0.2, 0);
        D.scale.setScalar(ok && this.crabK > 0.02 ? 0.9 + (k % 3) * 0.12 : 1e-4);
        D.updateMatrix(); this.crab.setMatrixAt(k, D.matrix);
        if (ok && this.crabK > 0.5) this.counts.crabs++;
      }
    }
    this.crab.instanceMatrix.needsUpdate = true;
  }

  private lineLen(pts: readonly P2[]): number {
    let L = 0;
    for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return L;
  }

  private readonly lt: [number, number, number] = [0, 0, 0];
  /** Punkt bei Anteil u der Linie (Welt) und Richtung des Abschnitts – Ergebnis gilt bis zum nächsten Aufruf */
  private alongLine(pts: readonly P2[], u: number): [number, number, number] {
    const L = this.lineLen(pts) * u;
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], s = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (acc + s >= L || i === pts.length - 1) {
        const f = s > 0 ? Math.min(1, (L - acc) / s) : 0;
        this.lt[0] = this.ox + a[0] + (b[0] - a[0]) * f; this.lt[1] = this.oz + a[1] + (b[1] - a[1]) * f; this.lt[2] = Math.atan2(b[0] - a[0], b[1] - a[1]);
        return this.lt;
      }
      acc += s;
    }
    this.lt[0] = this.ox + pts[0][0]; this.lt[1] = this.oz + pts[0][1]; this.lt[2] = 0;
    return this.lt;
  }

  dispose() {
    for (const m of this.group) { m.removeFromParent(); (m as InstancedMesh).dispose(); }
    this.gullMesh.geometry.dispose();
    (this.gullMesh.material as Material).dispose();
  }
}

function c_count(c: IslandWildlife['counts'], k: 'gullsFlying' | 'gullsPerched', vis: number) { if (vis > 0.5) c[k]++; }
