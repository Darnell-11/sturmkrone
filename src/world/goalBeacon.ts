import { BufferGeometry, Color, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedMesh, Matrix4 } from 'three';
import { clamp01 } from '../core/mathUtil';
import { vfxMaterial } from '../graphics/animeVfxForge';

/**
 * Zielmarke der Geschichte in der Welt (6.0): eine ruhige Lichtsäule, die sich zur Kamera dreht, und ein kleiner Lichtkreis am Boden.
 * Die Säule hat zwei Lagen: einen goldenen Schleier (normal gemischt, sonst verschwindet sie vor hellem Himmel) und einen additiven Kern.
 * Alles läuft über das Material der Kampfeffekte (Eckpunktfarbe, Instanz-Netz) und kostet darum kein eigenes Shader-Programm. Die Verläufe
 * des Kerns stehen in der Eckpunktfarbe, die des Schleiers in der weichen Glut des Funken-Atlas: mit den Pinsel-Texturen der Kampfeffekte
 * sah der Saum in der Stadt aus wie Rauchfetzen an der Hauswand.
 */
export const GOAL_BEACON = {
  /** Säule: Höhe und halbe Breite des Schleiers bzw. des Kerns (m) */
  height: 18, veil: 1.9, core: 0.34,
  /**
   * Größe über den Abstand (Vielfaches der Säule): bei Personen bis `from` unverändert, danach gleich groß im Bild; Inseln beginnen höher, damit
   * die Säule über Hügel und Türme ragt
   */
  grow: { from: 110, island: 3.2, islandPer: 78, max: 26 },
  /** bis zu diesem Radius ist das Ziel eine Person oder ein Ort in der Stadt: mit Lichtkreis und bis kurz davor zu sehen; darüber eine Insel (nur Säule) */
  small: 20, near: [8, 17], nearIsland: [40, 95],
  /** in der Stadt beginnt die Säule über dem Kopf der Person: Gesicht und „!“ bleiben frei, am Boden zeigt der Lichtkreis den Platz */
  lift: 2.75,
  /** Helligkeit [Nacht, Tag] von Schleier und Kern (lineare Farbe; am Tag muss der Schleier gegen den Himmel stehen); Personen leiser als Inseln */
  veilLight: [0.42, 1.05], coreLight: [0.95, 1.7], coreNear: [0.42, 0.8],
  /** Lichtkreis am Boden: Radius (m) und Helligkeit, von der Mitte nach außen */
  ring: [[0, 0.16], [0.55, 0.1], [0.92, 0.3], [1.1, 0.95], [1.3, 0.3], [1.9, 0]] as readonly (readonly [number, number])[],
  ringLift: 0.09,
  color: [1, 0.62, 0.2] as readonly [number, number, number],
} as const;

/** Mitte der Glut im Funken-Atlas (`emberSpark`, Viertel oben rechts): ganz deckend, ohne Struktur; der Schleier nutzt das obere Halbrund */
const TEXEL = 0.75, HALF = 0.25;
/** Deckkraft-Stufe des Schleiers (`INK_LEVELS`) */
const VEIL_LEVEL = 2;

/** Helligkeit des Kerns über seine Höhe (0 … 1): am Fuß weich heraus, nach oben ganz ausklingend */
export const pillarGlow = (t: number): number => clamp01(t / 0.05) * (1 - clamp01(t)) ** 1.35;
/** Helligkeit quer zur Säule (−1 … 1): Glocke, am Rand ganz schwarz */
export const pillarSide = (u: number): number => (1 - clamp01(Math.abs(u))) ** 2 * (1 + 2 * clamp01(Math.abs(u)));

/** Vergrößerung der ganzen Säule nach Radius und Abstand */
export function beaconGrow(r: number, dist: number): number {
  const G = GOAL_BEACON.grow;
  return Math.min(G.max, r <= GOAL_BEACON.small ? Math.max(1, dist / G.from) : Math.max(G.island, dist / G.islandPer));
}

/** Sichtbarkeit 0 … 1 nach Radius und Abstand: blendet kurz vor dem Ziel weich aus (dort übernehmen „!“ und „Sprechen“ bzw. die Insel selbst) */
export function beaconFade(r: number, dist: number): number {
  const [a, b] = r <= GOAL_BEACON.small ? GOAL_BEACON.near : GOAL_BEACON.nearIsland, d = r <= GOAL_BEACON.small ? dist : dist - r;
  return clamp01((d - a) / (b - a));
}

/** Eckpunkt: [x, y, z, Helligkeit, u, v]; ohne Normalen, mit UV und dreikanaliger Eckpunktfarbe (Vertrag der Effekt-Materialien) */
type Corner = readonly [number, number, number, number, number, number];
function sheet(cols: number, rows: number, at: (i: number, j: number) => Corner): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const [x, y, z, k, u, v] = at(i, j);
    pos.push(x, y, z); uv.push(u, v); col.push(k, k, k);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const p = j * (cols + 1) + i, q = p + cols + 1;
    idx.push(p, p + 1, q, p + 1, q + 1, q);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** Kern der Säule in der xy-Ebene, die Vorderseite (+z) zeigt zur Kamera */
export function pillarGeometry(): BufferGeometry {
  const { height, core } = GOAL_BEACON, cols = 10, rows = 16;
  return sheet(cols, rows, (i, j) => { const u = (i / cols) * 2 - 1, t = (j / rows) ** 1.5; return [u * core * (1 - 0.35 * t), t * height * 0.8, 0.02, pillarGlow(t) * pillarSide(u) * 0.99, TEXEL, TEXEL]; });
}
/** Schleier: die Deckkraft kommt aus der weichen Glut (unten kurz, nach oben lang auslaufend) */
export function veilGeometry(): BufferGeometry {
  const { height, veil } = GOAL_BEACON, cols = 4, foot = 0.07;
  const ts = [0, foot, 0.3, 0.55, 0.78, 1];
  return sheet(cols, ts.length - 1, (i, j) => { const u = (i / cols) * 2 - 1, t = ts[j]; return [u * veil, t * height, 0, 1, TEXEL + u * HALF, t < foot ? TEXEL - HALF * (1 - t / foot) : TEXEL + HALF * ((t - foot) / (1 - foot))]; });
}
/** Lichtkreis am Boden (xz-Ebene) */
export function ringGeometry(): BufferGeometry {
  const seg = 48, R = GOAL_BEACON.ring;
  return sheet(seg, R.length - 1, (i, j) => { const a = (i / seg) * Math.PI * 2, [r, k] = R[j]; return [Math.sin(a) * r, 0, Math.cos(a) * r, k, TEXEL, TEXEL]; });
}

export class GoalBeacon {
  readonly group = new Group();
  private readonly veil: InstancedMesh;
  private readonly pillar: InstancedMesh;
  private readonly ring: InstancedMesh;

  constructor() {
    const add = vfxMaterial('emberSpark', 'add'), one = new Matrix4(), c = new Color(...GOAL_BEACON.color);
    const make = (g: BufferGeometry, mat: typeof add, order: number) => {
      const m = new InstancedMesh(g, mat, 1);
      m.setMatrixAt(0, one);
      m.instanceColor = new InstancedBufferAttribute(new Float32Array([c.r, c.g, c.b]), 3);
      m.computeBoundingSphere();
      m.renderOrder = order;
      this.group.add(m);
      return m;
    };
    this.veil = make(veilGeometry(), vfxMaterial('emberSpark', 'ink', 0, VEIL_LEVEL), 5);
    this.pillar = make(pillarGeometry(), add, 6);
    this.ring = make(ringGeometry(), add, 6);
    this.ring.position.y = GOAL_BEACON.ringLift;
    this.group.visible = false;
  }

  private light(m: InstancedMesh, k: number, white: number) {
    const c = m.instanceColor!, [r, g, b] = GOAL_BEACON.color, x = r * k;
    if (Math.abs(c.getX(0) - x) < 0.004) return;
    c.setXYZ(0, x, (g + (1 - g) * white) * k, (b + (1 - b) * white) * k);
    c.needsUpdate = true;
  }

  /** Ziel (`y` = Boden), Abstand der Figur, Kamera (x, z), Uhr der Welt, Tageslicht 0 … 1 */
  place(x: number, y: number, z: number, r: number, dist: number, camX: number, camZ: number, clock: number, day = 0) {
    const B = GOAL_BEACON, fade = beaconFade(r, dist), s = beaconGrow(r, dist), d = clamp01(day);
    this.group.visible = fade > 0;
    if (!this.group.visible) return;
    const breathe = 1 + Math.sin(clock * 1.6) * 0.05, person = r <= B.small, L = person ? B.coreNear : B.coreLight;
    const core = (L[0] + (L[1] - L[0]) * d) * (0.94 + 0.06 * Math.sin(clock * 1.1));
    this.group.position.set(x, y, z);
    // der Schleier hat eine feste Deckkraft: er wird beim Näherkommen schmal, Kern und Lichtkreis werden dunkel
    this.veil.scale.set(s * breathe * fade, s, 1);
    this.pillar.scale.set(s * breathe, s, 1);
    this.veil.position.y = this.pillar.position.y = person ? B.lift : 0;
    this.veil.rotation.y = this.pillar.rotation.y = Math.atan2(camX - x, camZ - z);
    this.light(this.veil, B.veilLight[0] + (B.veilLight[1] - B.veilLight[0]) * d, 0);
    this.light(this.pillar, core * fade, person ? 0.15 : 0.35);
    this.light(this.ring, (B.coreLight[0] + (B.coreLight[1] - B.coreLight[0]) * d) * fade, 0);
    // um eine ganze Insel gelegt wirkte ein Lichtkreis nachts wie eine blasse Mauer
    this.ring.visible = person;
    this.ring.scale.set(breathe, 1, breathe);
  }

  hide() { this.group.visible = false; }
}
