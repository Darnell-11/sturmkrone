// Der Tiefenschlund (Kapitel „Die Sturmkrone“): eine gepanzerte Seeschlange, die um ihr Riff kreist, sich vor dem Schiff aufrichtet, abtaucht und
// Kugeln aus Tiefenlicht speit. Update 6.0: neue Gestalt (wyrmForm.ts) mit durchgehendem Leib aus überlappenden Panzerringen, Hals, Rachen und Flossen.
// Leben, Angriffstakt, Schaden und Tauchzeiten sind unverändert. Nichts wird je Bild neu angelegt; die Materialien nutzen vorhandene Shader-Programme.
import { Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, SphereGeometry, Vector3, type Material, type MeshStandardMaterial, type Scene } from 'three';
import { harborMaterial, toon } from '../render/toon';
import type { Ship } from '../entities/ship/ship';
import { disposeObject, markShared } from '../render/dispose';
import { sharedGeo } from '../render/geoCache';
import { elementComet } from '../vfx/elementVfx';
import { WORLD_SCALE } from '../data/world';
import { JAW_HINGE, RING_KINDS, WYRM_EYE, wyrmEye, wyrmFin, wyrmFrill, wyrmGlint, wyrmJaw, wyrmPalate, wyrmPearls, wyrmRing, wyrmSkull, wyrmSlit, wyrmSteps, wyrmTongue } from './wyrmForm';

/** Lage des Tiefenschlunds im Schlundriff */
export const ABYSS_LAIR = { x: -1607 * WORLD_SCALE, z: 522 * WORLD_SCALE };

export interface SeaBossHooks {
  shake(a: number): void;
  splash(x: number, z: number, big: boolean): void;
  hitPlayer(dmg: number): void;
  roar(): void;
  /** Gischtschleier (seaSpray.ts): Ort, Geschwindigkeit, Größe (negativ = Vorhang aus Wasserfäden), Dauer, Deckkraft, Fallbeschleunigung */
  jet?(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, alpha: number, fall: number): void;
  /** Schaum im Wasser (Spur-Karte des Meeres): Strecke a → b, Halbbreite r (m), Dichte 0 … 1 */
  foam?(ax: number, az: number, bx: number, bz: number, r: number, k: number): void;
  /** Glut im Rachen als echtes Licht (geliehene Lampe): Ort und Stärke 0 … 1 */
  glow?(at: Vector3, k: number): void;
}

interface Lob { mesh: Mesh; vel: Vector3; life: number; acc: number }

/** Ringe des Leibs, davon Hals; Abstand der Ringe (m); Halbmesser der Kreisbahn */
export const WYRM = { RINGS: 50, NECK: 9, STEP: 2.9, R: 34, LOBS: 10, HEAD_UP: 12.5 } as const;
const { RINGS, NECK, STEP, R, LOBS, HEAD_UP } = WYRM;
const UP = new Vector3(0, 1, 0);
const _x = new Vector3(), _y = new Vector3(), _z = new Vector3(), _b1 = new Vector3(), _b2 = new Vector3(), _f = new Vector3(), _m = new Matrix4();
const SAMPLE = 4;

interface Kit { skin: Material; maw: Material; hide: Material; bone: Material; shine: MeshBasicMaterial; web: Material; eye: MeshStandardMaterial; slit: MeshBasicMaterial; glow: MeshBasicMaterial; pearl: MeshBasicMaterial; ball: SphereGeometry }
let kit: Kit | null = null;
const hideBase = () => toon({ color: '#ffffff', vertexColors: true, roughness: 0.4, forge: 'leder' });
/** Eigenleuchten der Augen: hell genug für die Nacht, ohne die Fasern der Iris zuzudecken */
const EYE_GLOW = 0.55;
const wyrmKit = (): Kit => (kit ??= {
  // (flach: tiefere Narben zerfielen im nassen Glanz zu flimmernden Blöcken) nasse Haut: Narbenrelief in Metern (Kopf) bzw. im Einheitsmaß der Ringe (Leib), Flossenhaut leuchtet im Gegenlicht durch – alles nur Uniforms
  skin: markShared(harborMaterial(hideBase(), { relief: { tile: 11, depth: 0.014, cavity: 0.55, k: 0.75 } })),
  hide: markShared(harborMaterial(hideBase(), { relief: { tile: 4, depth: 0.014, cavity: 0.55, k: 0.75 } })),
  // Gaumen, Zungenbett, Zunge: glatte Schleimhaut ohne Hautrelief – dicht vor der Glut zerfiel jede Pore in flimmernde Bildpunkte
  maw: markShared(harborMaterial(hideBase(), { relief: { tile: 7, depth: 0, cavity: 0.3, k: 0 } })),
  // Zähne und Hörner: poliertes Bein, das Narbenrelief tritt bis auf feine Schlieren zurück
  bone: markShared(harborMaterial(toon({ color: '#ffffff', vertexColors: true, roughness: 0.3, forge: 'leder' }), { relief: { tile: 9, depth: 0.004, cavity: 0.12, k: 0.12 } })),
  shine: markShared(new MeshBasicMaterial({ color: new Color(1.5, 1.45, 1.3), toneMapped: false })),
  // Flossenhaut: durchblutet, ein Hauch Eigenlicht hält sie in der Dämmerung vom Himmel gelöst (vorher ein schwarzer Fächer)
  web: markShared(harborMaterial(toon({ color: '#ffffff', vertexColors: true, roughness: 0.4, forge: 'leder', emissive: '#2E0F0A' }), { grime: -0.9, relief: { tile: 3, depth: 0.012, cavity: 0.5, k: 0.8 } })),
  eye: markShared(toon({ color: '#ffffff', vertexColors: true, roughness: 0.07, emissive: '#C46A12', unique: true }) as MeshStandardMaterial),
  slit: markShared(new MeshBasicMaterial({ color: new Color(0.02, 0.01, 0.01), toneMapped: false })),
  glow: markShared(new MeshBasicMaterial({ color: new Color(0.35, 2.2, 2.9), toneMapped: false })),
  pearl: markShared(new MeshBasicMaterial({ color: new Color(0.1, 1.05, 1.45), toneMapped: false })),
  ball: sharedGeo('wyrm:ball', () => new SphereGeometry(1, 16, 12)) as SphereGeometry,
});

/** Instanz i aus der Lage `e` des Rings: Maße je Achse, Versatz quer (ox) und nach oben (oy) */
function put(im: InstancedMesh, i: number, e: ArrayLike<number>, sx: number, sy: number, sz: number, ox: number, oy: number) {
  const t = im.instanceMatrix.array as Float32Array, o = i * 16;
  for (let q = 0; q < 3; q++) { t[o + q] = e[q] * sx; t[o + 4 + q] = e[4 + q] * sy; t[o + 8 + q] = e[8 + q] * sz; t[o + 12 + q] = e[12 + q] + e[q] * ox + e[4 + q] * oy; }
  t[o + 3] = t[o + 7] = t[o + 11] = 0; t[o + 15] = 1;
}

const smooth = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
/** Halbmesser des Leibs am Ring i (0 = hinter dem Kopf) */
export const wyrmGirth = (i: number) => (i < NECK ? 1.95 + 1.15 * smooth(0, NECK, i) : 3.1 - 2.75 * smooth(NECK + 8, RINGS - 1, i));

export class SeaBoss {
  readonly group = new Group();
  private readonly rings: InstancedMesh[];
  private readonly fins: InstancedMesh;
  private readonly lights: InstancedMesh;
  private readonly head = new Group();
  private readonly jaw = new Group();
  private readonly gorge: Mesh;
  private readonly throat = new Vector3();
  private gorgeAcc = 0;
  /** Mittellinie (Ring 0 = Nacken), Querachsen und Wasserhöhe je Ring */
  private readonly line: Vector3[] = Array.from({ length: RINGS }, () => new Vector3());
  private readonly sea = new Float32Array(RINGS);
  private readonly lobs: Lob[] = [];
  maxHp: number;
  hp: number;
  /** 0 = abgetaucht, 1 = aufgetaucht */
  private sub = 0;
  private ang = 0;
  private cx: number;
  private cz: number;
  private attackT = 3;
  private diveT = 14;
  private diving = 0;
  private t = 0;
  private flash = 0;
  /** Blickrichtung (geglättet), Vorstoß nach dem Speien, Kieferöffnung, Sterbezeit */
  private yaw = 0;
  private lunge = 0;
  private gape = 0.1;
  private deadT = 0;
  private mistT = 0;
  private foamT = 0;
  /** Nässe nach dem Auftauchen 0 … 1: so lange läuft das Wasser von Kopf und Hals */
  private wet = 0;
  dead = false;

  /** Formen in Teilschritten vorbereiten, bevor das Schiff das Riff erreicht */
  static prepare(fine: boolean) { return wyrmSteps(fine); }

  constructor(scene: Scene, level: number, fine = true) {
    this.cx = ABYSS_LAIR.x;
    this.cz = ABYSS_LAIR.z;
    this.maxHp = this.hp = 600 * level;
    const k = wyrmKit();
    this.rings = Array.from({ length: RING_KINDS }, (_, n) => new InstancedMesh(wyrmRing(fine, n), k.hide, Math.ceil((RINGS - n) / RING_KINDS)));
    this.fins = new InstancedMesh(wyrmFin(fine), k.web, RINGS);
    this.lights = new InstancedMesh(wyrmPearls(), k.pearl, RINGS * 2);
    for (const im of [...this.rings, this.fins, this.lights]) { im.instanceMatrix.setUsage(DynamicDrawUsage); im.frustumCulled = false; im.userData.noOutline = true; im.castShadow = im !== this.lights; im.receiveShadow = im !== this.lights; }
    const skull = new Mesh(wyrmSkull(fine), k.skin), chin = new Mesh(wyrmJaw(fine), k.skin), horns = new Mesh(wyrmSkull(fine, true), k.bone), fangs = new Mesh(wyrmJaw(fine, true), k.bone), frill = new Mesh(wyrmFrill(fine), k.web), palate = new Mesh(wyrmPalate(fine), k.maw), tongue = new Mesh(wyrmTongue(fine), k.maw);
    this.jaw.position.copy(JAW_HINGE); this.jaw.add(chin, fangs, tongue);
    this.gorge = new Mesh(k.ball, k.glow); this.gorge.position.set(0, -0.9, 0.5);
    for (const s of [-1, 1]) {
      const E = WYRM_EYE, eye = new Mesh(wyrmEye(), k.eye); eye.add(new Mesh(wyrmSlit(), k.slit), new Mesh(wyrmGlint(), k.shine));
      eye.position.set(s * E.x, E.y, E.z); eye.scale.setScalar(E.r); eye.lookAt(_x.set(s * E.ax, E.ay, E.az).add(eye.position)); this.head.add(eye);
    }
    k.eye.emissiveIntensity = EYE_GLOW;
    this.head.add(skull, palate, horns, frill, this.jaw, this.gorge);
    this.head.traverse((o) => { o.userData.noOutline = true; if (o instanceof Mesh && (o.material === k.skin || o.material === k.maw || o.material === k.bone || o.material === k.web)) { o.castShadow = true; o.receiveShadow = true; } });
    this.head.rotation.order = 'YXZ';
    this.group.add(...this.rings, this.fins, this.lights, this.head);
    this.group.name = 'tiefenschlund';
    scene.add(this.group);
    for (let i = 0; i < LOBS; i++) { const m = new Mesh(k.ball, k.glow); m.visible = false; m.userData.noOutline = true; scene.add(m); this.lobs.push({ mesh: m, vel: new Vector3(), life: 0, acc: 0 }); }
    this.group.visible = false;
  }

  get alive() { return !this.dead && this.hp > 0; }
  get frac() { return this.hp / this.maxHp; }
  get headPos() { return this.head.position; }
  /** wie weit aufgetaucht (0 … 1) */
  get up() { return this.sub; }

  /** Trifft eine Kanonenkugel Kopf oder Leib? (nur, was aus dem Wasser ragt) */
  hitTest(p: Vector3): boolean {
    if (this.sub < 0.4 || !this.alive) return false;
    _f.set(0, 0.5, 2.6).applyQuaternion(this.head.quaternion).add(this.head.position);
    if (_f.distanceTo(p) < 6) return true;
    for (let i = 0; i < RINGS; i++) { const q = this.line[i], r = wyrmGirth(i) + 0.9; if (q.y + r > this.sea[i] && q.distanceToSquared(p) < r * r) return true; }
    return false;
  }

  damage(n: number) {
    if (!this.alive) return;
    this.hp = Math.max(0, this.hp - n);
    this.flash = 0.1;
    if (this.hp <= 0) this.dead = true;
  }

  update(dt: number, heightAt: (x: number, z: number) => number, ship: Ship | null, h: SeaBossHooks) {
    this.t += dt;
    this.flash -= dt;
    const near = !!ship && Math.hypot(ship.x - this.cx, ship.z - this.cz) < 260;
    // Auftauchen, wenn das Schiff nah ist; zwischendurch abtauchen
    const wantUp = near && this.alive && this.diving <= 0 ? 1 : 0;
    const before = this.sub;
    this.sub += (wantUp - this.sub) * Math.min(1, dt * (this.dead ? 0.4 : 0.9));
    if (before < 0.3 && this.sub >= 0.3) { h.roar(); h.splash(this.head.position.x, this.head.position.z, true); h.shake(0.6); }
    this.group.visible = this.sub > 0.02;
    if (this.dead) this.deadT += dt;
    if (this.alive && near) {
      this.diveT -= dt;
      if (this.diveT <= 0 && this.diving <= 0) { this.diving = 4; this.diveT = 16 + Math.random() * 6; h.splash(this.head.position.x, this.head.position.z, true); }
      if (this.diving > 0) {
        this.diving -= dt;
        // Unter Wasser zum Schiff schwimmen und dort wieder auftauchen
        if (ship) { this.cx += (ship.x - this.cx) * dt * 0.25; this.cz += (ship.z - this.cz) * dt * 0.25; }
        if (this.diving <= 0 && ship && Math.hypot(ship.x - this.head.position.x, ship.z - this.head.position.z) < 18) h.hitPlayer(40);
      }
    }
    this.ang += dt * (this.alive ? 0.35 : 0.05);
    // Speien kündigt sich an: Kopf zurück, Rachen auf, Glut im Schlund
    const wind = this.alive && near && this.sub > 0.8 ? 1 - smooth(0, 0.85, this.attackT) : 0;
    this.lunge = Math.max(0, this.lunge - dt * 1.7);
    this.poseHead(dt, heightAt, ship && near ? ship : null, wind);
    // Glut im Schlund: weicher Schein aus der Bilderserie, der nach vorn züngelt, und echtes Licht auf Gaumen, Zähnen und Gischt
    this.throat.set(0, -1.1, 2.6).applyQuaternion(this.head.quaternion).add(this.head.position);
    const heat = this.dead ? 0 : Math.max(wind, this.lunge);
    if (heat > 0.08) { _f.set(0, -0.25, 1).applyQuaternion(this.head.quaternion).multiplyScalar(1.5 + 4 * heat); this.gorgeAcc = elementComet('gift', this.throat.x, this.throat.y, this.throat.z, _f.x, _f.y, _f.z, 0.28 + 0.5 * heat, dt, this.gorgeAcc); }
    h.glow?.(this.throat, this.sub > 0.3 ? 0.12 * (this.dead ? 0 : 1) + 0.88 * heat : 0);
    this.poseBody(heightAt);
    if (this.alive && near && this.sub > 0.8 && ship) {
      this.attackT -= dt;
      if (this.attackT <= 0) { this.attackT = (this.frac < 0.4 ? 2.4 : 3.6) + Math.random(); this.lunge = 1; this.spit(ship); }
    }
    // Das Schiff wird vom Körper weggedrückt statt hindurchzufahren (nur wo der Leib an der Oberfläche liegt)
    if (ship && this.sub > 0.4) for (let i = NECK - 2; i < RINGS - 6; i += 2) {
      const q = this.line[i], g = wyrmGirth(i); if (q.y + g < this.sea[i] - 0.5) continue;
      const dx = ship.x - q.x, dz = ship.z - q.z, d = Math.hypot(dx, dz), min = g + 0.8 + ship.cls.W * 0.6;
      if (d > 0.01 && d < min) { ship.x = q.x + (dx / d) * min; ship.z = q.z + (dz / d) * min; ship.speed *= 0.9; }
    }
    // Schaum im Wasser: wo Hals und Buckel durch die Oberfläche brechen, schäumt ein Kranz um den Leib und eine Schleppe zieht ihm nach. Die Karte
    // merkt sich beides einige Sekunden – so liegt das Tier im Wasser, statt darin zu stecken
    this.foamT -= dt;
    if (h.foam && this.sub > 0.2 && this.foamT <= 0) {
      this.foamT = 0.05;
      let left = 9;
      for (let i = NECK - 2; i < RINGS - 3 && left > 0; i++) {
        const p = this.line[i], q = this.line[i + 1], g = wyrmGirth(i), a = p.y - this.sea[i], b = q.y - this.sea[i + 1];
        // eingetaucht oder ganz in der Luft: nichts; je flacher der Leib die Oberfläche schneidet, desto breiter der Kranz
        if (Math.abs(a) > g * 1.05 && a * b > 0) continue;
        const cut = 1 - Math.min(1, Math.abs(a) / (g * 1.1)), tail = 1.5 + 0.9 * g;
        if (a * b > 0 && i % 2) continue;
        left--;
        // Schleppe: vom Leib gegen die Schwimmrichtung (die Ringe laufen auf derselben Bahn nach)
        h.foam(p.x, p.z, q.x + (q.x - p.x) * tail, q.z + (q.z - p.z) * tail, g * (1.15 + 0.35 * cut), (0.5 + 0.45 * cut) * this.sub);
      }
    }
    // Gischt, wo der Leib durch die Oberfläche bricht, und Wasser, das von ihm abläuft: weiche Schleier und Vorhänge aus feinen Fäden, keine Flocken
    this.wet = this.sub < 0.9 ? Math.min(1, this.wet + dt * 1.6) : Math.max(0, this.wet - dt * 0.16);
    this.mistT -= dt;
    if (h.jet && this.sub > 0.25 && this.mistT <= 0) {
      this.mistT = 0.09;
      const R1 = () => Math.random() - 0.5;
      // Kinn, Kragen, Hörner und Hals triefen nach dem Aufrichten noch einige Sekunden
      for (let i = 0; i < 6; i++) if (Math.random() < this.wet) {
        const neck = i > 3, s = R1() < 0 ? -1 : 1;
        if (neck) { const k = 1 + Math.floor(Math.random() * (NECK - 3)), g = wyrmGirth(k); _f.set(R1() * 2 * g, -g * 0.7, 0).add(this.line[k]); }
        else _f.set(s * (1 + Math.random() * 3.2), -0.6 - Math.random() * 1.8, -3 + Math.random() * 11).applyQuaternion(this.head.quaternion).add(this.head.position);
        h.jet(_f.x, _f.y, _f.z, R1() * 0.7, -0.6 - Math.random(), R1() * 0.7, -(0.9 + 0.9 * Math.random()), 0.95, 0.5 * (0.4 + 0.6 * this.wet), 9.8);
      }
      for (let i = NECK - 1; i < RINGS - 3; i++) {
        const p = this.line[i], q = this.line[i + 1], a = p.y - this.sea[i], b = q.y - this.sea[i + 1], g = wyrmGirth(i);
        if (a * b >= 0) { // frei über dem Wasser: von den Flanken der Buckel rinnt es
          if (a > 0 && a < g * 2.2 && Math.random() < 0.16) { const s = R1() < 0 ? -1 : 1, nx = (p.z - q.z) / STEP, nz = (q.x - p.x) / STEP; h.jet(p.x + nx * s * g * 0.92, p.y - g * 0.45, p.z + nz * s * g * 0.92, nx * s * 0.5, -0.8, nz * s * 0.5, -(0.7 + 0.5 * Math.random()) * Math.min(1, g / 2), 0.6, 0.42, 9.8); }
          continue;
        }
        // Eintauchstelle: an beiden Flanken schlägt das Wasser hoch und fällt nach außen
        const nx = (p.z - q.z) / STEP, nz = (q.x - p.x) / STEP, k = Math.min(1, g / 2.4);
        for (let s = -1; s <= 1; s += 2) h.jet(p.x + nx * s * g * 0.85 + R1() * 1.6, this.sea[i] + 0.25, p.z + nz * s * g * 0.85 + R1() * 1.6, nx * s * (0.9 + Math.random()) + (p.x - q.x) * 0.35, (1.7 + 1.9 * Math.random()) * k, nz * s * (0.9 + Math.random()) + (p.z - q.z) * 0.35, (1.2 + 1.1 * Math.random()) * k, 0.85, 0.55, 7);
      }
    }
    for (const l of this.lobs) {
      if (l.life <= 0) continue;
      l.life -= dt;
      l.vel.y -= 9.8 * dt;
      l.mesh.position.addScaledVector(l.vel, dt);
      const p = l.mesh.position;
      // 6.0: der Geifer ist ein Komet aus der Bilderserie (Kopf, Schweif); vom Netz bleibt nur ein kleiner, taumelnder Glutkern
      l.mesh.scale.set(0.3, 0.3 + 0.12 * Math.sin(this.t * 26 + p.x), 0.42);
      l.acc = elementComet('gift', p.x, p.y, p.z, l.vel.x, l.vel.y, l.vel.z, 0.95, dt, l.acc);
      if (p.y < heightAt(p.x, p.z)) {
        l.life = 0;
        h.splash(p.x, p.z, false);
        if (ship && Math.hypot(ship.x - p.x, ship.z - p.z) < ship.cls.W + 4) h.hitPlayer(22);
      }
      if (l.life <= 0) l.mesh.visible = false;
    }
  }

  private spit(ship: Ship) {
    const rage = this.frac < 0.4;
    let left = rage ? 5 : 3, k = 0;
    for (const l of this.lobs) {
      if (l.life > 0 || left <= 0) continue;
      left--;
      const lead = 1.6 + k * 0.25;
      const tx = ship.x + Math.sin(ship.heading) * ship.speed * lead + (k - 1) * 6;
      const tz = ship.z + Math.cos(ship.heading) * ship.speed * lead + (Math.random() - 0.5) * 6;
      const p = l.mesh.position.set(0, -0.6, 7.5).applyQuaternion(this.head.quaternion).add(this.head.position), T = 1.8 + k * 0.15;
      l.vel.set((tx - p.x) / T, (0 - p.y + 0.5 * 9.8 * T * T) / T, (tz - p.z) / T);
      l.life = T + 0.5; l.mesh.visible = true; k++;
    }
  }

  private poseHead(dt: number, heightAt: (x: number, z: number) => number, ship: Ship | null, wind: number) {
    const ha = this.ang + 0.24, hx = this.cx + Math.cos(ha) * R, hz = this.cz + Math.sin(ha) * R, fall = smooth(0.4, 2.6, this.deadT);
    const want = ship ? Math.atan2(ship.x - hx, ship.z - hz) : Math.atan2(-Math.sin(ha), Math.cos(ha));
    this.yaw += Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw)) * Math.min(1, dt * (this.sub < 0.15 ? 30 : 3.2));
    const reach = -3.4 * wind + 5 * this.lunge * this.lunge, tall = HEAD_UP + 1.7 * wind - 2.6 * this.lunge + Math.sin(this.t * 1.7) * 0.6;
    const y = heightAt(hx, hz) + this.sub * tall * (1 - 0.8 * fall) - (1 - this.sub) * 13;
    this.head.position.set(hx + Math.sin(this.yaw) * reach, y, hz + Math.cos(this.yaw) * reach);
    const dist = ship ? Math.hypot(ship.x - hx, ship.z - hz) : 60;
    this.head.rotation.set(Math.min(0.55, Math.atan2(y - 3, dist)) - 0.3 * wind + 0.12 * this.lunge + 0.5 * fall, this.yaw + Math.sin(this.t * 0.9) * 0.05, Math.sin(this.t * 0.7) * 0.05 + 0.9 * fall);
    const open = this.dead ? 0.55 : Math.max(0.12 + 0.05 * Math.sin(this.t * 2.1), 0.72 * wind, 0.85 * this.lunge, this.sub < 0.95 && this.alive ? 0.6 * smooth(0.25, 0.6, this.sub) : 0);
    this.gape += (open - this.gape) * Math.min(1, dt * 11);
    this.jaw.rotation.x = this.gape;
    this.gorge.scale.setScalar(this.dead ? 0.01 : 0.12 + 0.3 * wind + 0.15 * this.lunge);
    // im Tod erlischt der Blick
    if (this.dead) wyrmKit().eye.emissiveIntensity = EYE_GLOW * (1 - smooth(0, 1.4, this.deadT));
    // Treffer-Aufblitzen
    this.head.scale.setScalar(this.flash > 0 ? 1.05 : 1);
  }

  private poseBody(heightAt: (x: number, z: number) => number) {
    // Leib: Kreisbahn mit Schlängeln und wandernden Buckeln; die Wasserhöhe wird jeden vierten Ring gemessen
    for (let i = NECK; i < RINGS; i++) {
      const u = (i - NECK) * STEP, a = this.ang - u / R, e = smooth(0, 16, u), r = R + 3 * e * Math.sin(u * 0.13 - this.t * 1.1);
      this.line[i].set(this.cx + Math.cos(a) * r, 0, this.cz + Math.sin(a) * r);
    }
    for (let i = NECK; i < RINGS; i += SAMPLE) this.sea[i] = heightAt(this.line[i].x, this.line[i].z);
    for (let i = NECK; i < RINGS; i++) {
      const o = (i - NECK) % SAMPLE; if (o) { const a = i - o, b = a + SAMPLE; this.sea[i] = b < RINGS ? this.sea[a] + ((this.sea[b] - this.sea[a]) * o) / SAMPLE : this.sea[a]; }
      const u = (i - NECK) * STEP, e = smooth(2, 18, u), tail = smooth((RINGS - NECK - 9) * STEP, (RINGS - NECK) * STEP, u);
      this.line[i].y = this.sea[i] + this.sub * (-2.2 + e * (2.6 + 4.4 * Math.sin(u * 0.142 - this.t * 0.75)) + tail * 3) - (1 - this.sub) * 12;
    }
    // Hals: Bogen von der Wasserlinie zum Nacken
    const base = this.line[NECK], neck = this.line[0].set(0, -0.1, -3).applyQuaternion(this.head.quaternion).add(this.head.position);
    _f.set(0, -0.35, -1).applyQuaternion(this.head.quaternion);
    _b1.set(-Math.sin(this.ang), 0.55, Math.cos(this.ang)).multiplyScalar(9).add(base);
    _b2.copy(neck).addScaledVector(_f, 9); _b2.y -= 1.5;
    for (let i = 1; i < NECK; i++) {
      const k = i / NECK, j = 1 - k, a = j * j * j, b = 3 * j * j * k, c = 3 * j * k * k, d = k * k * k;
      this.line[i].set(a * neck.x + b * _b2.x + c * _b1.x + d * base.x, a * neck.y + b * _b2.y + c * _b1.y + d * base.y, a * neck.z + b * _b2.z + c * _b1.z + d * base.z);
    }
    for (let i = 0; i < NECK; i++) this.sea[i] = this.sea[NECK];
    // Ausrichtung: vom Schwanz zum Kopf, am Hals wird die Querachse mitgeführt (kein Umschlagen an steilen Stellen)
    for (let i = RINGS - 1; i >= 0; i--) {
      const a = this.line[Math.max(0, i - 1)], b = this.line[Math.min(RINGS - 1, i + 1)], r = wyrmGirth(i);
      _z.subVectors(a, b); const len = (_z.length() / (i > 0 && i < RINGS - 1 ? 2 : 1)) * 1.42; _z.normalize();
      if (i >= NECK) _x.crossVectors(UP, _z); else _x.addScaledVector(_z, -_x.dot(_z));
      _x.normalize(); _y.crossVectors(_z, _x);
      const e = _m.makeBasis(_x, _y, _z).elements, p = this.line[i];
      e[12] = p.x; e[13] = p.y; e[14] = p.z;
      put(this.rings[i % RING_KINDS], (i / RING_KINDS) | 0, e, r, r, len, 0, 0);
      const crest = (i < 2 ? 0 : 1.5 + 1.3 * smooth(4, 16, i) + 1.6 * smooth(RINGS - 8, RINGS - 2, i)) * (i % 2 ? 0.72 : 1);
      put(this.fins, i, e, 2.6, crest, 2.9, 0, r * 0.98);
      // Leuchtorgane an beiden Flanken jedes zweiten Rings, der Schein wandert vom Kopf zum Schwanz
      const lamp = i % 2 && i < RINGS - 5 ? (0.24 + 0.1 * Math.sin(this.t * 2.4 - i * 0.55)) * Math.min(1, r / 2.2) : 0;
      // flach in der Haut: von der Kante gesehen standen sie als helle Beulen ab
      put(this.lights, i * 2, e, lamp * 0.45, lamp, lamp * 1.7, r * 1.0, 0); put(this.lights, i * 2 + 1, e, lamp * 0.45, lamp, lamp * 1.7, -r * 1.0, 0);
    }
    for (const im of this.rings) im.instanceMatrix.needsUpdate = true;
    this.fins.instanceMatrix.needsUpdate = this.lights.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    disposeObject(this.group);
    for (const l of this.lobs) disposeObject(l.mesh);
  }
}
