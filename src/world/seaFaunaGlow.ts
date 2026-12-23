// Update 6.0 – Meerestiere in der Leuchtenden See: Lichttropfen, die von Rücken und Fluke perlen und im Fallen verlöschen, der körnige Lichtkranz um
// jedes Eintauchen (weitet sich auf und franst aus), der glimmende Körper unter Wasser und seine Schleppe. Alles aus dem vorhandenen Funken-Pool
// (runde Lichttropfen, `render/fxShaderParts.ts`: negative Größe) und der Spurkarte der See; je Bild entsteht nichts Neues.

export interface FaunaGlowHost {
  height(x: number, z: number): number;
  /** Spur in die Karte der See: Strecke, halbe Breite, Schaum, Leuchten */
  wake(ax: number, az: number, bx: number, bz: number, r: number, foam: number, glow: number): void;
  /** Ein runder Lichttropfen: Ort, Geschwindigkeit, Größe (1 ≈ 18 cm samt Hof), Lebensdauer, Helligkeit 0 … 1 (Saphir … Weiß-Cyan), Fallbeschleunigung */
  light(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, k: number, fall: number): void;
}

export const FAUNA_GLOW = {
  /** Lichtkränze zugleich, Dauer (s), Endhalbmesser in Vielfachen des Einschlags, Körner je Sekunde und Meter Halbmesser */
  crowns: 10, life: 2.6, grow: 2.7, grains: 190,
  /** Lichttropfen je Sekunde: in der Luft, am Körper unter Wasser, in der Schleppe */
  drip: 60, body: 44, trail: 40,
  /** „Fußabdruck“ des Wals: Dauer (s), Wachstum des Halbmessers, Leuchten in der Spurkarte, Körner je Sekunde */
  printLife: 15, printGrow: 0.95, printGlow: 0.82, printGrains: 340,
  /** ab dieser Entfernung zur Kamera (m) nur noch halb so viele, dann keine Körner mehr */
  near: 95, far: 210,
} as const;

/** Ausgefranster Rand eines Kranzes (rein): Vielfaches des Halbmessers in Richtung `a`, ungleichmäßig je `seed` und mit der Zeit immer zerrissener */
export function crownEdge(a: number, seed: number, u: number): number {
  return 1 + (0.1 + 0.26 * u) * (0.5 * Math.sin(a * 3 + seed * 6.28) + 0.32 * Math.sin(a * 7 - seed * 11) + 0.22 * Math.sin(a * 13 + seed * 23));
}
/** Halbmesser eines Kranzes (rein): schießt auf und läuft weich aus */
export function crownRadius(r: number, t: number): number { return r * (0.3 + (FAUNA_GLOW.grow - 0.3) * (1 - Math.exp(-1.9 * t))); }
/** Halbmesser des Fußabdrucks (rein): öffnet sich langsam, wie das Wasser über dem abgetauchten Wal aufquillt */
export function printRadius(r: number, t: number): number { return r * (1 + FAUNA_GLOW.printGrow * (1 - Math.exp(-0.26 * t))); }
/** Tropfengrößen (rein): viele feine, wenige große */
export function dropSize(u: number): number { const q = u * u * u * u; return 0.2 + 0.36 * u + 0.46 * q * q * u; }
/** Helligkeit eines Kranzes über seine Zeit (rein, `u` 0 … 1): glimmt beim Aufschießen an, am hellsten beim Aufweiten, verlischt weich. Die Spurkarte hält immer das Hellste fest – begänne er hell, bliebe eine Scheibe statt eines Rings stehen */
export function crownLight(u: number): number { const a = Math.min(1, u / 0.2), e = 1 - u; return a * a * (3 - 2 * a) * 0.75 * Math.sqrt(e) * e * 1.6 + (1 - a) * 0.25; }

const rnd = (a: number, b: number) => a + (b - a) * Math.random();

export class FaunaGlow {
  private readonly rings = Array.from({ length: FAUNA_GLOW.crowns }, () => ({ t: 99, x: 0, z: 0, r: 1, k: 0, vx: 0, vz: 0, seed: 0, acc: 0, blot: 0, q: 1 }));
  private next = 0;
  private readonly foot = { t: 99, x: 0, z: 0, r: 4, k: 0, seed: 0, acc: 0, turn: 0 };
  /** Kameraort (setzt `frame`) */
  private cx = 0;
  private cz = 0;
  /** Zähler für Tests und die Prüfrunde */
  readonly stats = { crowns: 0, drops: 0 };

  constructor(private readonly h: FaunaGlowHost) {}

  /** Anteil der Körner nach Entfernung zur Kamera */
  private detail(x: number, z: number): number {
    const d = Math.hypot(x - this.cx, z - this.cz), G = FAUNA_GLOW;
    return d < G.near ? 1 : d > G.far ? 0 : 0.5 * (1 - (d - G.near) / (G.far - G.near)) + 0.12;
  }

  private drop(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, k: number, fall: number) {
    this.stats.drops++;
    this.h.light(x, y, z, vx, vy, vz, size, life, k, fall);
  }

  /** Etwas bricht durch die Oberfläche: Lichtkranz mit Halbmesser `r` (m), Stärke `k`, dazu ein Krönchen aus Tropfen (`up` = Wucht nach oben); (vx, vz) = Fahrt des Tiers */
  crown(x: number, z: number, r: number, k: number, up: number, vx = 0, vz = 0): void {
    if (k < 0.03) return;
    const g = this.rings[this.next], q = this.detail(x, z);
    this.next = (this.next + 1) % this.rings.length;
    g.t = 0; g.x = x; g.z = z; g.r = r; g.k = k; g.vx = vx * 0.16; g.vz = vz * 0.16; g.seed = Math.random(); g.acc = 0; g.blot = 0; g.q = q;
    this.stats.crowns++;
    const y = this.h.height(x, z);
    for (let i = 0, n = Math.round((16 + 30 * r) * up * q); i < n; i++) {
      // Krone: außen flach und klein, innen steil und groß; jeder Tropfen lebt so lange, wie er fliegt
      const a = Math.random() * 6.2832, c = Math.random(), s = (0.5 + 1.9 * c) * (0.6 + 0.4 * r), vy = up * rnd(1.4, 4.6) * (1.15 - 0.5 * c);
      this.drop(x + Math.sin(a) * r * 0.3, y + 0.05, z + Math.cos(a) * r * 0.3, Math.sin(a) * s + vx * 0.3, vy, Math.cos(a) * s + vz * 0.3, dropSize(Math.random()) * (0.75 + 0.25 * r), Math.max(0.25, vy / 4.9) * rnd(0.75, 1.02), k * rnd(0.55, 1), 9.8);
    }
  }

  /** Fußabdruck des abgetauchten Wals: glatter, dunkler Kreis (Halbmesser `r`), um den sich ein ausfransender Lichtkranz langsam öffnet */
  print(x: number, z: number, r: number, k: number): void {
    const g = this.foot;
    g.t = 0; g.x = x; g.z = z; g.r = r; g.k = k; g.seed = Math.random(); g.acc = 0; g.turn = Math.random() * 6.28;
  }

  /** Lichttropfen vom nassen Tier in der Luft: Punkt am Körper, Fahrt des Tiers, Höhe über dem Wasser */
  drip(x: number, y: number, z: number, vx: number, vy: number, vz: number, above: number, k: number, big = 1): void {
    const v0 = vy * 0.35 + rnd(-0.5, 0.6), fall = (v0 + Math.sqrt(v0 * v0 + 19.6 * Math.max(0.05, above))) / 9.8;
    this.drop(x, y, z, vx * 0.72 + rnd(-0.25, 0.25), v0, vz * 0.72 + rnd(-0.25, 0.25), dropSize(Math.random()) * big, Math.max(0.16, fall * rnd(0.7, 1.05)), k * rnd(0.5, 1), 9.8);
  }

  /** Tropfen aus einem laufenden Wasservorhang: in jeder Höhe zwischen Kante und Wasser zugleich, mit dem Tempo, das sie dort schon haben (`up` = Höhe der Kante) */
  rain(x: number, y: number, z: number, vx: number, vz: number, up: number, k: number): void {
    const h = up * 0.86 * Math.random() * Math.random(), v = Math.sqrt(19.6 * h + 0.3), left = (Math.sqrt(v * v + 19.6 * (up - h)) - v) / 9.8;
    this.drop(x, y - h, z, vx + rnd(-0.22, 0.22), -v, vz + rnd(-0.22, 0.22), dropSize(Math.random()) * 0.95, Math.max(0.12, left * rnd(0.6, 1.05)), k * rnd(0.4, 1), 9.8);
  }

  /**
   * Körper dicht unter der Oberfläche: Lichtkörner an seinem Umriss und eine Schleppe hinter der Fluke, dazu ein weicher Schimmer in der Spurkarte.
   * (x, z) Mitte, (sy, cy) Kurs, `L` Länge, `W` halbe Breite, (vx, vz) Fahrt, `k` Stärke (nach Tiefe), (ox, oz) Ort beim letzten Mal
   */
  body(dt: number, x: number, z: number, sy: number, cy: number, L: number, W: number, vx: number, vz: number, k: number, many = 1): void {
    if (k < 0.03) return;
    const G = FAUNA_GLOW, q = this.detail(x, z) * many;
    for (let n = dt * G.body * q; n > 0; n--) {
      if (n < 1 && Math.random() > n) break;
      // Umriss: vorn rund, zum Schwanzstiel schmal
      const u = Math.random(), al = (0.48 - u * 0.96) * L, hw = W * Math.sin(Math.PI * Math.pow(u, 0.72)) * rnd(0.7, 1.25) * (Math.random() < 0.5 ? 1 : -1), px = x + sy * al + cy * hw, pz = z + cy * al - sy * hw;
      this.drop(px, this.h.height(px, pz) + 0.05, pz, vx * 0.8, 0, vz * 0.8, dropSize(Math.random()) * 0.8, rnd(0.3, 0.75), k * rnd(0.35, 0.95), 0);
    }
    for (let n = dt * G.trail * q; n > 0; n--) {
      if (n < 1 && Math.random() > n) break;
      const al = -L * rnd(0.42, 0.75), hw = W * rnd(-0.85, 0.85), px = x + sy * al + cy * hw, pz = z + cy * al - sy * hw;
      this.drop(px, this.h.height(px, pz) + 0.05, pz, vx * 0.1 + rnd(-0.22, 0.22), 0, vz * 0.1 + rnd(-0.22, 0.22), dropSize(Math.random()) * 0.72, rnd(0.8, 2.3), k * rnd(0.25, 0.75), 0);
    }
  }

  /** Je Bild: Kränze weiten sich, streuen Körner und verlöschen */
  frame(dt: number, cam: { x: number; z: number }): void {
    this.cx = cam.x; this.cz = cam.z;
    const G = FAUNA_GLOW;
    for (const g of this.rings) {
      if (g.t >= G.life) continue;
      g.t += dt;
      const u = Math.min(1, g.t / G.life), fade = (1 - u) * (1 - u), R = crownRadius(g.r, g.t), light = Math.min(1, crownLight(u));
      g.x += g.vx * dt; g.z += g.vz * dt;
      g.acc += dt * G.grains * (0.35 + 0.65 * g.r) * (0.25 + 0.75 * fade) * g.q;
      while (g.acc >= 1) {
        g.acc -= 1;
        // dicht am Rand, nach innen lockerer; einzelne Körner eilen voraus
        const a = Math.random() * 6.2832, c = Math.random(), e = crownEdge(a, g.seed, u), rr = R * e * (c < 0.72 ? rnd(0.86, 1.06) : c < 0.92 ? rnd(0.3, 0.86) : rnd(1.06, 1.3 + 0.25 * u));
        const x = g.x + Math.sin(a) * rr, z = g.z + Math.cos(a) * rr, out = (0.9 * (1 - u) + 0.08) * g.r;
        this.drop(x, this.h.height(x, z) + 0.05, z, Math.sin(a) * out + rnd(-0.12, 0.12), 0, Math.cos(a) * out + rnd(-0.12, 0.12), dropSize(Math.random()) * (0.7 + 0.18 * g.r), rnd(0.35, 1.25), g.k * (0.3 + 0.7 * fade) * rnd(0.4, 1), 0);
      }
      // darunter der Kranz im Wasser selbst: schmale Tupfer genau auf dem ausgefransten Rand, ungleich hell
      g.blot += dt * 96 * (1 - 0.7 * u);
      while (g.blot >= 1) {
        g.blot -= 1;
        const a = Math.random() * 6.2832, rr = R * crownEdge(a, g.seed, u) * rnd(0.86, 1.04), x = g.x + Math.sin(a) * rr, z = g.z + Math.cos(a) * rr, l = rnd(0.12, 0.3) * R;
        this.h.wake(x - Math.cos(a) * l, z + Math.sin(a) * l, x + Math.cos(a) * l, z - Math.sin(a) * l, 0.36 + 0.13 * R * rnd(0.6, 1.4), 0, Math.min(1, g.k * 1.15) * light * rnd(0.6, 1));
      }
    }
    const f = this.foot;
    if (f.t < G.printLife) {
      f.t += dt;
      const u = Math.min(1, f.t / G.printLife), fade = Math.min(1, f.t / 0.7) * (1 - u * u) * (1 - 0.25 * u), R = printRadius(f.r, f.t), q = this.detail(f.x, f.z);
      // je Bild sieben kurze Bögen, um den goldenen Winkel versetzt: in wenigen Bildern ist der Kranz rundum geschlossen, sein Rand bleibt ungleichmäßig
      for (let i = 0; i < 7; i++) {
        f.turn = (f.turn + 2.39996) % 6.28319;
        const a = f.turn, e = R * crownEdge(a, f.seed, 0.35 + 0.65 * u), x = f.x + Math.sin(a) * e, z = f.z + Math.cos(a) * e, l = 0.17 * R;
        const m = 0.78 + 0.22 * Math.sin(a * 2 + f.seed * 9) * Math.sin(a * 5 - f.seed * 17);
        this.h.wake(x - Math.cos(a) * l, z + Math.sin(a) * l, x + Math.cos(a) * l, z - Math.sin(a) * l, 0.6 + 0.1 * R + 0.6 * u, 0, G.printGlow * f.k * fade * m);
      }
      // Körner lösen sich vom Kranz nach außen; der Kreis selbst bleibt leer
      f.acc += dt * G.printGrains * fade * q;
      while (f.acc >= 1) {
        f.acc -= 1;
        const a = Math.random() * 6.2832, c = Math.random(), rr = R * crownEdge(a, f.seed, 0.35 + 0.65 * u) * (c < 0.7 ? rnd(0.94, 1.1) : 1.08 + 0.5 * Math.pow(Math.random(), 1.6)), x = f.x + Math.sin(a) * rr, z = f.z + Math.cos(a) * rr, o = rnd(0.1, 0.5);
        this.drop(x, this.h.height(x, z) + 0.05, z, Math.sin(a) * o, 0, Math.cos(a) * o, dropSize(Math.random()) * 0.95, rnd(0.6, 1.9), f.k * (0.35 + 0.65 * fade) * rnd(0.35, 1), 0);
      }
    }
  }

  /** Alles verlischt sofort (Raid, Titelbild) */
  rest(): void { for (const g of this.rings) g.t = 99; this.foot.t = 99; }
}
