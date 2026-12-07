import {
  AdditiveBlending,
  BufferGeometry,
  CircleGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  Points,
  RingGeometry,
  ShaderMaterial,
  Vector3,
  type Material,
} from 'three';
import { markShared } from '../render/dispose';
import { nofogMaterial, withNormal } from '../render/fxUber';
import { NOFOG_PART } from '../render/fxShaderParts';
import { toon } from '../render/toon';
import { archGroup } from './envModels';

/**
 * Brunnen auf dem Marktplatz von Ankerglück: der Stein kommt aus Blender (tools/blender/build_brunnen.py), das Wasser baut dieser Code nach
 * denselben Maßen: spiegelnde, bewegte Wasserflächen mit Wellenringen unter jedem Strahl, acht Wasserbögen aus den Löwenköpfen, dünne Schleier an
 * den Schalenrändern und tanzende Tropfen (alles im Grafikchip, ohne CPU-Arbeit je Bild).
 */
const T = { uTime: { value: 0 }, uDay: { value: 1 } };
/** `day`: Helligkeit des Wassers 0,18 (Nacht) … 1 (Tag): die Wasserflächen leuchten selbst und dürfen nachts nicht strahlen */
export function updateFountains(dt: number, day = 1) { T.uTime.value += dt; T.uDay.value += (day - T.uDay.value) * Math.min(1, dt * 2); }

/** Maße des Modells (siehe Kopf von build_brunnen.py) */
const POOL = { y: 0.84, r: 2.86, hole: 0.56 };
const BOWL1 = { y: 2.5, r: 1.64, hole: 0.3, rim: 1.84, rimY: 2.66 };
const BOWL2 = { y: 3.62, r: 0.94, hole: 0.2, rim: 1.06, rimY: 3.78 };
const BOWL3 = { y: 4.34, r: 0.44, rim: 0.52, rimY: 4.42 };
const SPOUT = { r: 3.0, y: 0.98, n: 8 };

const stoneMat = (role: string): Material => {
  const c = role === 'stonelight' ? '#CFC7B6' : role === 'moss' ? '#5E7A4A' : role === 'bronze' ? '#8C7048' : role === 'gold' ? '#E2BC55' : '#A39B8D';
  return toon({ color: c, vertexColors: true });
};

/** Wasserfläche (undurchsichtig): Tiefenfarbe, Wellenringe um Aufprallpunkte, Glanzlichter, Himmelsspiegelung, Schaum am Rand */
function poolMaterial(src: [number, number, number][], r: number, hole: number): ShaderMaterial {
  // 4.9.6a: Teil des gebündelten Effekt-Shaders ohne Nebel (`render/fxShaderParts.ts`)
  return nofogMaterial(NOFOG_PART.pool, {
    uTime: T.uTime,
    uDay: T.uDay,
    uSrc: { value: Array.from({ length: 8 }, (_, i) => new Vector3(...(src[i] ?? [0, 0, 0]))) },
    uSrcN: { value: src.length },
    uR: { value: r },
    uHole: { value: hole },
  }, {});
}

function poolMesh(y: number, r: number, hole: number, src: [number, number, number][]): Mesh {
  const geo = hole > 0 ? new RingGeometry(hole, r, 56, 1) : new CircleGeometry(r, 56);
  geo.rotateX(-Math.PI / 2);
  const mesh = new Mesh(geo, poolMaterial(src, r, hole));
  mesh.position.y = y;
  mesh.userData.noOutline = true;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

let flowMat: ShaderMaterial | null = null;
/** fließendes Wasser (Bögen, Schleier): helle, entlang der Strömung laufende Streifen, an den Enden weich */
function flowMaterial(): ShaderMaterial {
  if (flowMat) return flowMat;
  flowMat = markShared(nofogMaterial(NOFOG_PART.flow, { uTime: T.uTime, uDay: T.uDay }, {
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  }));
  return flowMat;
}

/** Röhre (6 Seiten) entlang einer Kurve, u läuft 0 … 1 entlang der Strömung */
function tubeAlong(pts: Vector3[], radii: number[], seed: number, into: { pos: number[]; nor: number[]; u: number[]; sd: number[]; idx: number[] }) {
  const seg = 6, base = into.pos.length / 3;
  const ref = new Vector3(0, 0, 1);
  for (let k = 0; k < pts.length; k++) {
    const t = pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(k - 1, 0)]).normalize();
    let nn = ref.clone().cross(t);
    if (nn.lengthSq() < 1e-6) nn = new Vector3(1, 0, 0).cross(t);
    nn.normalize();
    const bb = t.clone().cross(nn).normalize();
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const dir = nn.clone().multiplyScalar(c).addScaledVector(bb, s);
      const p = pts[k].clone().addScaledVector(dir, radii[k]);
      into.pos.push(p.x, p.y, p.z); into.nor.push(dir.x, dir.y, dir.z); into.u.push(k / (pts.length - 1)); into.sd.push(seed);
    }
  }
  for (let k = 0; k < pts.length - 1; k++) for (let i = 0; i < seg; i++) {
    const a = base + k * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1;
    into.idx.push(a, c, b, b, c, d);
  }
}

function flowMesh(): Mesh {
  const into = { pos: [] as number[], nor: [] as number[], u: [] as number[], sd: [] as number[], idx: [] as number[] };
  // acht Wasserbögen: aus den Löwenköpfen im Bogen zum Beckenwasser
  for (let k = 0; k < SPOUT.n; k++) {
    const a = (k + 0.5) * 2 * Math.PI / SPOUT.n, c = Math.cos(a), s = Math.sin(a);
    const pts: Vector3[] = [], rad: number[] = [];
    const vh = 1.35, vy = 0.55, g = 9.8;
    const tEnd = (vy + Math.sqrt(vy * vy + 2 * g * (SPOUT.y - POOL.y))) / g;
    for (let i = 0; i <= 18; i++) {
      const t = (i / 18) * tEnd;
      const rr = SPOUT.r - 0.12 - vh * t, yy = SPOUT.y + vy * t - 0.5 * g * t * t;
      pts.push(new Vector3(c * rr, yy, s * rr));
      rad.push(0.02 + 0.008 * (i / 18));
    }
    tubeAlong(pts, rad, k * 0.37, into);
  }
  // Schleier: dünne Wasserstränge, die über die Schalenränder in die nächste Fläche fallen
  const sheets: [number, number, number, number, number][] = [[BOWL1.rim - 0.02, BOWL1.rimY, POOL.y, 14, 0.07], [BOWL2.rim - 0.02, BOWL2.rimY, BOWL1.y, 10, 0.055], [BOWL3.rim - 0.02, BOWL3.rimY, BOWL2.y, 8, 0.045]];
  sheets.forEach(([r, y0, y1, n, w], si) => {
    for (let k = 0; k < n; k++) {
      const a = (k + 0.5) * 2 * Math.PI / n + si * 0.3, c = Math.cos(a), s = Math.sin(a);
      const pts: Vector3[] = [], rad: number[] = [];
      const steps = 12;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        // erst über den Rand hinaus, dann senkrecht fallen
        const rr = r + 0.1 * Math.min(1, u * 5) ;
        pts.push(new Vector3(c * rr, y0 - (y0 - y1) * u * u * (0.6 + 0.4 * u) - 0.04 * Math.min(1, u * 6), s * rr));
        rad.push(w * 0.62 * (0.6 + 0.4 * u));
      }
      tubeAlong(pts, rad, si * 1.7 + k * 0.53, into);
    }
  });
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(into.pos, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(into.nor, 3));
  geo.setAttribute('aU', new Float32BufferAttribute(into.u, 1));
  geo.setAttribute('aSeed', new Float32BufferAttribute(into.sd, 1));
  geo.setIndex(into.idx);
  const m = new Mesh(geo, flowMaterial());
  m.frustumCulled = false; m.renderOrder = 6; m.castShadow = false; m.userData.noOutline = true;
  return m;
}

let dropMat: ShaderMaterial | null = null;
/** Tropfen und Gischt: Wurfparabeln im Vertex-Shader (Ursprung, Anfangsgeschwindigkeit, Lebensdauer je Punkt) */
function dropMaterial(): ShaderMaterial {
  if (dropMat) return dropMat;
  dropMat = markShared(nofogMaterial(NOFOG_PART.drops, { uTime: T.uTime, uDay: T.uDay }, {
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  }));
  return dropMat;
}

function dropPoints(): Points {
  const pos: number[] = [], vel: number[] = [], info: number[] = [];
  let s = 19;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const add = (ox: number, oy: number, oz: number, vx: number, vy: number, vz: number, life: number, ground: number, size: number) => {
    pos.push(ox, oy, oz); vel.push(vx, vy, vz); info.push(life, rnd(), ground, size);
  };
  // Spitze: Tropfen springen aus der obersten Schale in die zweite
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2, v = 0.35 + rnd() * 0.5;
    add(0, BOWL3.y + 0.05, 0, Math.cos(a) * v, 1.2 + rnd() * 1.4, Math.sin(a) * v, 0.9 + rnd() * 0.5, BOWL2.y, 0.05 + rnd() * 0.04);
  }
  // Einschläge der acht Bögen: Gischt im Beckenwasser
  for (let k = 0; k < SPOUT.n; k++) {
    const a = (k + 0.5) * 2 * Math.PI / SPOUT.n, c = Math.cos(a), s2 = Math.sin(a);
    const vh = 1.35, vy = 0.55, g = 9.8;
    const tEnd = (vy + Math.sqrt(vy * vy + 2 * g * (SPOUT.y - POOL.y))) / g;
    const rr = SPOUT.r - 0.12 - vh * tEnd;
    for (let i = 0; i < 9; i++) {
      const b = rnd() * Math.PI * 2, v = 0.2 + rnd() * 0.4;
      add(c * rr, POOL.y + 0.02, s2 * rr, Math.cos(b) * v, 0.9 + rnd() * 0.8, Math.sin(b) * v, 0.5 + rnd() * 0.3, POOL.y, 0.04 + rnd() * 0.03);
    }
  }
  // Aufprall der Schleier von Schale 1 im Becken und von Schale 2 in Schale 1
  for (let i = 0; i < 34; i++) {
    const a = rnd() * Math.PI * 2;
    add(Math.cos(a) * (BOWL1.rim + 0.05), POOL.y + 0.02, Math.sin(a) * (BOWL1.rim + 0.05), Math.cos(a) * 0.3, 0.7 + rnd() * 0.7, Math.sin(a) * 0.3, 0.5 + rnd() * 0.3, POOL.y, 0.04 + rnd() * 0.03);
  }
  for (let i = 0; i < 20; i++) {
    const a = rnd() * Math.PI * 2;
    add(Math.cos(a) * (BOWL2.rim + 0.05), BOWL1.y + 0.02, Math.sin(a) * (BOWL2.rim + 0.05), Math.cos(a) * 0.25, 0.6 + rnd() * 0.6, Math.sin(a) * 0.25, 0.45 + rnd() * 0.25, BOWL1.y, 0.035 + rnd() * 0.03);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('aVel', new Float32BufferAttribute(vel, 3));
  geo.setAttribute('aInfo', new Float32BufferAttribute(info, 4));
  const pts = new Points(withNormal(geo), dropMaterial());
  pts.frustumCulled = false; pts.renderOrder = 7; pts.userData.noOutline = true;
  return pts;
}

/** Fertiger Brunnen (Ursprung auf dem Boden in der Mitte); null, wenn das Modell fehlt */
export function buildFountain(): Group | null {
  const stone = archGroup('brunnen', stoneMat);
  if (!stone) return null;
  const g = new Group();
  g.add(stone);
  // Wellenquellen: die acht Einschläge im Becken (x, z, Phase), in den Schalen die Mitte
  const src: [number, number, number][] = [];
  for (let k = 0; k < SPOUT.n; k++) {
    const a = (k + 0.5) * 2 * Math.PI / SPOUT.n;
    src.push([Math.cos(a) * 2.2, Math.sin(a) * 2.2, k * 0.8]);
  }
  g.add(poolMesh(POOL.y, POOL.r, POOL.hole, src));
  g.add(poolMesh(BOWL1.y, BOWL1.r, BOWL1.hole, [[0, 0, 0]]));
  g.add(poolMesh(BOWL2.y, BOWL2.r, BOWL2.hole, [[0, 0, 1.3]]));
  g.add(poolMesh(BOWL3.y, BOWL3.r, 0, [[0, 0, 2.1]]));
  g.add(flowMesh(), dropPoints());
  g.traverse((o) => { o.castShadow = o.userData.noOutline ? false : o.castShadow; });
  return g;
}

