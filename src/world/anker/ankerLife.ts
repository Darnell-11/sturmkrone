// Ankerglück 4.9.6e: Leben der Hafenstadt – Sonnensegel und Wimpelketten im Passat (ein Netz, Wind im Shader) und die Fischerboote
// rund um die Insel (Instanz-Netze je Modell: Bahnen um die Insel, zwei Boote vor Anker; Wellenwiegen aus der Seehöhe).
import { BufferAttribute, BufferGeometry, DoubleSide, Euler, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type Group } from 'three';
import { ANKER_BOATS, ANKER_LANES, ANKER_PENNANTS, ANKER_SINGLE_LOTS, ANKER_SPOTS, segDist } from '../../data/ankerIsland';
import { waveMaterial } from '../../render/flags';
import { toon } from '../../render/toon';
import type { HarborAsset, ModelPart } from '../harbor496d';
import type { Batch, RGB } from './ankerGeo';
import type { AnkerSink } from './ankerTown';

type H = (x: number, z: number) => number;

/** Tuchfarben: Ocker, Terrakotta, Kalk, gedecktes Blau und Rosa */
const CLOTH: RGB[] = [[0.74, 0.56, 0.26], [0.66, 0.34, 0.24], [0.78, 0.74, 0.64], [0.3, 0.42, 0.52], [0.7, 0.46, 0.44], [0.5, 0.56, 0.4]];
const WOOD_D: RGB = [0.28, 0.2, 0.14];

class Cloth {
  pos: number[] = []; nor: number[] = []; col: number[] = []; flag: number[] = []; idx: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: RGB, k: number, f: number): number {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.col.push(c[0] * k, c[1] * k, c[2] * k); this.flag.push(f);
    return this.pos.length / 3 - 1;
  }
  geo(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('aFlag', new BufferAttribute(new Float32Array(this.flag), 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** 4.9.8a-Wall-Fix: Punkt auf dem Platz vor der Schmiede (Halle samt 5 m Vorplatz, Lagerahmen der Halle) */
export function overSmithy(x: number, z: number): boolean {
  const l = ANKER_SINGLE_LOTS.find((q) => q.id === 'schmiede');
  if (!l) return false;
  const a = (l.yaw * Math.PI) / 180, dx = x - l.x, dz = z - l.z, lx = dx * Math.cos(a) - dz * Math.sin(a), lz = dx * Math.sin(a) + dz * Math.cos(a);
  return Math.abs(lx) <= l.w / 2 && lz >= -l.d / 2 - 5 && lz <= l.d / 2;
}

/** nächste Gasse: Richtung und halbe Breite */
function laneAt(x: number, z: number): { ux: number; uz: number; hw: number } {
  let best = Infinity, ux = 1, uz = 0, hw = 2;
  for (const L of ANKER_LANES) {
    if (L.trail) continue;
    for (let i = 1; i < L.pts.length; i++) {
      const a = L.pts[i - 1], b = L.pts[i], d = segDist(x, z, a[0], a[1], b[0], b[1]);
      if (d < best) { best = d; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; ux = (b[0] - a[0]) / l; uz = (b[1] - a[1]) / l; hw = L.hw; }
    }
  }
  return { ux, uz, hw };
}

/** Sonnensegel über den Gassen und Wimpelketten über den Plätzen: EIN wehendes Netz; Masten und Stangen als feste Flächen in `B` */
export function buildCloth(parent: Group, B: Batch, sink: AnkerSink, Hh: H, rnd: () => number): Mesh {
  const C = new Cloth();
  // ---- Sonnensegel: an vier Ecken gespannt, die Mitte bläht sich ----
  ANKER_SPOTS.sails.forEach(([x, z], si) => {
    const { ux, uz, hw } = laneAt(x, z), px = -uz, pz = ux;
    const half = hw + 0.7, len = 2.1 + rnd() * 0.7, y0 = Hh(x, z) + 4.9 + rnd() * 0.6, tilt = (rnd() - 0.5) * 0.5;
    // 4.9.8a-Wall-Fix: kein Segel über dem Schmiedeplatz (es hing flach unter der Traufe der offenen Halle); die Zufallszahlen sind schon
    // gezogen, alle übrigen Segel bleiben unverändert
    if (overSmithy(x, z)) return;
    const c = CLOTH[si % CLOTH.length], nu = 6, nv = 5, base = C.pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv, a = (s - 0.5) * 2 * half, b = (t - 0.5) * 2 * len;
      const edge = Math.sin(s * Math.PI) * Math.sin(t * Math.PI), sag = -0.32 * edge;
      const stripe = (i + si) % 2 ? 1 : 0.86;
      C.v(x + px * a + ux * b, y0 + sag + tilt * (s - 0.5), z + pz * a + uz * b, 0, 1, 0, c, stripe, edge * 0.55);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = base + j * (nu + 1) + i; C.idx.push(k, k + nu + 1, k + 1, k + 1, k + nu + 1, k + nu + 2); }
    // schlanke Stangen an den vier Ecken (an den Hauswänden)
    B.tint(WOOD_D);
    for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
      const qx = x + px * sa * (half + 0.05) + ux * sb * len, qz = z + pz * sa * (half + 0.05) + uz * sb * len, g = Hh(qx, qz);
      if (Number.isFinite(g)) B.box('holz', qx, g - 0.3, qz, 0.1, y0 + tilt * sa * 0.5 - g + 0.4, 0.1);
    }
  });
  // ---- Wimpelketten: Leine mit Durchhang zwischen zwei Masten, Dreiecke hängen und flattern ----
  ANKER_PENNANTS.forEach(([ax, az, bx, bz], li) => {
    const ga = Hh(ax, az), gb = Hh(bx, bz);
    if (!Number.isFinite(ga) || !Number.isFinite(gb)) return;
    const ya = ga + 5.6, yb = gb + 5.6, len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, nx = -uz, nz = ux;
    B.tint(WOOD_D);
    for (const [x, z, g] of [[ax, az, ga], [bx, bz, gb]] as const) {
      B.column('holz', x, g - 0.3, z, 0.11, 0.07, 6.0, 6, true);
      sink.blockers.push({ x: sink.ox + x, z: sink.oz + z, r: 0.2 });
    }
    const n = Math.max(6, Math.round(len / 0.75));
    const at = (t: number): [number, number, number] => [ax + (bx - ax) * t, ya + (yb - ya) * t - Math.sin(t * Math.PI) * (0.5 + len * 0.03), az + (bz - az) * t];
    for (let k = 0; k < n; k++) {
      const p = at(k / n), q = at((k + 1) / n), m = at((k + 0.5) / n), c = CLOTH[(k + li * 2) % CLOTH.length];
      // Leine (dünnes Band)
      const r0 = C.v(p[0], p[1] + 0.012, p[2], nx, 0, nz, WOOD_D, 1, 0), r1 = C.v(q[0], q[1] + 0.012, q[2], nx, 0, nz, WOOD_D, 1, 0);
      const r2 = C.v(q[0], q[1] - 0.012, q[2], nx, 0, nz, WOOD_D, 1, 0), r3 = C.v(p[0], p[1] - 0.012, p[2], nx, 0, nz, WOOD_D, 1, 0);
      C.idx.push(r0, r1, r2, r0, r2, r3);
      const w = 0.17, t0 = C.v(m[0] - ux * w, m[1], m[2] - uz * w, nx, 0, nz, c, 1, 0), t1 = C.v(m[0] + ux * w, m[1], m[2] + uz * w, nx, 0, nz, c, 1, 0);
      const t2 = C.v(m[0], m[1] - 0.46, m[2], nx, 0, nz, c, 0.9, 1);
      C.idx.push(t0, t1, t2);
    }
  });
  // 4.9.6e-1e: Sonnensegel mit festen Ecken (Stegbar): Ecken fest, die Mitte bläht sich, Streifen im Ocker/Kalk
  (sink.sails ?? []).forEach((q, si) => {
    const nu = 7, nv = 6, base = C.pos.length / 3, c = CLOTH[(si * 3 + 2) % CLOTH.length], c2 = CLOTH[0];
    type P3 = [number, number, number];
    const L = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv, p = L(L(q[0], q[1], s), L(q[3], q[2], s), t);
      const edge = Math.sin(s * Math.PI) * Math.sin(t * Math.PI);
      C.v(p[0], p[1] - 0.3 * edge, p[2], 0, 1, 0, i % 2 ? c : c2, 1, edge * 0.6);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = base + j * (nu + 1) + i; C.idx.push(k, k + nu + 1, k + 1, k + 1, k + nu + 1, k + nu + 2); }
  });
  (sink.pennants ?? []).forEach(([a, b], li) => {
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]), ux = (b[0] - a[0]) / len, uz = (b[2] - a[2]) / len, nx = -uz, nz = ux, n = Math.max(5, Math.round(len / 0.7));
    const at = (t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * (0.25 + len * 0.03), a[2] + (b[2] - a[2]) * t];
    for (let k = 0; k < n; k++) {
      const p = at(k / n), q = at((k + 1) / n), m = at((k + 0.5) / n), c = CLOTH[(k + li * 3) % CLOTH.length];
      const r0 = C.v(p[0], p[1] + 0.012, p[2], nx, 0, nz, WOOD_D, 1, 0), r1 = C.v(q[0], q[1] + 0.012, q[2], nx, 0, nz, WOOD_D, 1, 0);
      const r2 = C.v(q[0], q[1] - 0.012, q[2], nx, 0, nz, WOOD_D, 1, 0), r3 = C.v(p[0], p[1] - 0.012, p[2], nx, 0, nz, WOOD_D, 1, 0);
      C.idx.push(r0, r1, r2, r0, r2, r3);
      const w = 0.16, t0 = C.v(m[0] - ux * w, m[1], m[2] - uz * w, nx, 0, nz, c, 1, 0), t1 = C.v(m[0] + ux * w, m[1], m[2] + uz * w, nx, 0, nz, c, 1, 0);
      const t2 = C.v(m[0], m[1] - 0.42, m[2], nx, 0, nz, c, 0.9, 1);
      C.idx.push(t0, t1, t2);
    }
  });
  // 4.9.6e-1c: Flaggen an Masten (Fort-Kap) – rotes Tuch mit dunklem Saum und goldenem Streifen, Gewicht wächst vom Mast weg
  for (const [x, y, z, yaw] of sink.flags ?? []) {
    const ux = Math.sin(yaw), uz = Math.cos(yaw), nx = uz, nz = -ux, W = 3.4, Hf = 2.1, nu = 10, nv = 6, base = C.pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv, edge = t < 0.12 || t > 0.88 ? 0.55 : Math.abs(t - 0.5) < 0.07 ? 1.6 : 1;
      const col: RGB = Math.abs(t - 0.5) < 0.07 ? [0.82, 0.62, 0.2] : [0.56, 0.11, 0.09];
      C.v(x + ux * (0.12 + s * W), y - t * Hf - s * 0.12, z + uz * (0.12 + s * W), nx, 0, nz, col, edge === 1.6 ? 1 : edge, s * 1.15);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = base + j * (nu + 1) + i; C.idx.push(k, k + nu + 1, k + 1, k + 1, k + nu + 1, k + nu + 2); }
  }
  const mat = waveMaterial(toon({ color: '#ffffff', vertexColors: true, side: DoubleSide, roughness: 0.92 }), 0.9);
  const mesh = new Mesh(C.geo(), mat);
  mesh.name = 'anker:tuch';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.noOutline = true;
  mesh.matrixAutoUpdate = false;
  parent.add(mesh);
  return mesh;
}

interface Boat { kind: 0 | 1; ring: number; a: number; speed: number; ph: number; anchored: boolean; x: number; z: number; yaw: number }

const _m = new Matrix4(), _q = new Quaternion(), _e = new Euler(0, 0, 0, 'YXZ'), _p = new Vector3(), _s = new Vector3(1, 1, 1);

/**
 * Fischerboote als Instanz-Netze (zwei Modelle): sechs auf Bahnen um die Insel, zwei vor Anker im Hafenbecken.
 * `bowYaw` dreht das Modell so, dass der Bug in Fahrtrichtung zeigt; `draft` = Tiefgang in Metern (saubere Wasserlinie).
 */
/** `rows` (4.9.6e-1e): vertäute Ruderboote (Inselkoordinaten x, z, Richtung der Längsachse) – schaukeln an der Leine, ohne zu treiben */
export function buildBoats(parent: Group, models: Map<HarborAsset, ModelPart[]>, ox: number, oz: number, rnd: () => number, rows: readonly (readonly [number, number, number])[] = []): (clock: number, sea: H) => void {
  const kinds: HarborAsset[] = ['segelboot', 'segelboot2'];
  const boats: Boat[] = [];
  ANKER_BOATS.rings.forEach((_r, ri) => {
    for (let k = 0; k < 2; k++) boats.push({ kind: ((ri + k) % 2) as 0 | 1, ring: ri, a: rnd() * Math.PI * 2 + k * Math.PI, speed: (0.0085 + rnd() * 0.004) * (ri % 2 ? -1 : 1), ph: rnd() * 6.28, anchored: false, x: 0, z: 0, yaw: 0 });
  });
  ANKER_BOATS.anchored.forEach(([x, z, yaw], k) => boats.push({ kind: (k % 2) as 0 | 1, ring: 0, a: 0, speed: 0, ph: rnd() * 6.28, anchored: true, x, z, yaw }));
  const meshes: InstancedMesh[][] = kinds.map((kind, ki) => (models.get(kind) ?? []).map((part) => {
    const im = new InstancedMesh(part.geo, part.mat, boats.filter((b) => b.kind === ki).length);
    im.castShadow = true;
    im.receiveShadow = true;
    im.frustumCulled = false;
    im.userData.noOutline = true;
    im.name = `anker:${kind}`;
    parent.add(im);
    return im;
  }));
  const DRAFT = [0.48, 0.72], BOW_YAW = [BOAT.bow0, BOAT.bow1];
  const rowPh = rows.map(() => rnd() * 6.28);
  const rowMeshes = rows.length ? (models.get('ruderboot') ?? []).map((part) => {
    const im = new InstancedMesh(part.geo, part.mat, rows.length);
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.userData.noOutline = true; im.name = 'anker:ruderboot';
    parent.add(im);
    return im;
  }) : [];
  return (clock, sea) => {
    for (let i = 0; i < rows.length; i++) {
      const [x, z, yaw] = rows[i], ph = rowPh[i];
      // an Bug- und Heckleine: leichtes Gieren, Rollen und Stampfen im Takt der Wellen
      _e.set(Math.sin(clock * 0.9 + ph) * 0.035, yaw + Math.sin(clock * 0.27 + ph) * 0.05, Math.sin(clock * 1.25 + ph * 1.3) * 0.06);
      _m.compose(_p.set(x, sea(ox + x, oz + z) - BOAT.rowDraft, z), _q.setFromEuler(_e), _s);
      for (const im of rowMeshes) im.setMatrixAt(i, _m);
    }
    for (const im of rowMeshes) im.instanceMatrix.needsUpdate = true;
    const n = [0, 0];
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      let x = b.x, z = b.z, yaw = b.yaw;
      if (!b.anchored) {
        const [ra, rb] = ANKER_BOATS.rings[b.ring], a = b.a + clock * b.speed;
        x = ANKER_BOATS.cx + Math.cos(a) * ra; z = ANKER_BOATS.cz + Math.sin(a) * rb;
        // Fahrtrichtung = Tangente der Bahn
        const tx = -Math.sin(a) * ra * Math.sign(b.speed), tz = Math.cos(a) * rb * Math.sign(b.speed);
        yaw = Math.atan2(tx, tz);
      } else yaw += Math.sin(clock * 0.21 + b.ph) * 0.12;
      const wy = sea(ox + x, oz + z), k = b.kind;
      _e.set(Math.sin(clock * 1.1 + b.ph) * 0.045, yaw + BOW_YAW[k], Math.sin(clock * 0.83 + b.ph * 1.7) * (b.anchored ? 0.07 : 0.05 + 0.035));
      _m.compose(_p.set(x, wy - DRAFT[k], z), _q.setFromEuler(_e), _s);
      for (const im of meshes[k]) im.setMatrixAt(n[k], _m);
      n[k]++;
    }
    for (const list of meshes) for (const im of list) im.instanceMatrix.needsUpdate = true;
  };
}

/** Ausrichtung der Boots-Modelle: Drehung, damit der Bug (Modell +x bzw. −x) in Fahrtrichtung +z zeigt */
export const BOAT = { bow0: Math.PI / 2, bow1: Math.PI / 2, rowDraft: 0.3 };
