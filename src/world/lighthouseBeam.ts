import {
  AdditiveBlending,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  Points,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import { markShared, onForget } from '../render/dispose';
import { nofogMaterial, withNormal } from '../render/fxUber';
import { NOFOG_PART } from '../render/fxShaderParts';
import { clamp01 } from '../core/mathUtil';

/**
 * Leuchtturm: zwei gegenüberliegende, umlaufende Lichtkegel (je ein weiter Außenkegel und ein schmaler heller Kern), Staub und Gischt im
 * Strahl, eine glühende Fresnel-Linse im Laternenhaus und ein Kern, der mit dem Strahl pulsiert.
 *
 * Regeln für die Strahlen (sonst gibt es schwarze Streifen und Tiefenblöcke): AdditiveBlending, depthWrite aus, DoubleSide, kein Nebel, kein
 * Schattenwurf und keine Kontur; alle Potenzen mit max(x, 1e-4). Der Strahl liegt entlang +x und wird im Vertex-Shader um die Hochachse gedreht.
 */
const U = {
  uTime: { value: 0 },
  /** 0 = aus (klarer Tag), 1 = voll (Abend, Nacht, schlechte Sicht) */
  uBeam: { value: 0 },
};
const groups: Group[] = [];
// Wird eine Insel abgebaut (Streaming), verschwindet ihr Strahl auch aus der Liste (sonst hielte sie den ganzen Baum fest)
onForget((o) => { const i = groups.indexOf(o as Group); if (i >= 0) groups.splice(i, 1); });

/** Tageszeit und Wetter: `night` 0 … 1 (Sonnenstand), `weather` 0 … 1 (Nebel, Regen, Sturm). Der Strahl blendet weich ein und aus. */
export function updateBeams(dt: number, night: number, weather = 0) {
  U.uTime.value += dt;
  const want = Math.min(1, Math.max(night, weather * 0.9));
  U.uBeam.value += (want - U.uBeam.value) * Math.min(1, dt * 1.2);
  const on = U.uBeam.value > 0.004;
  for (const g of groups) if (g.visible !== on) g.visible = on;
}

// 4.9.6a: die vier Leuchtturm-Shader sind Teile des gebündelten Effekt-Shaders ohne Nebel (`render/fxShaderParts.ts`, ein Programm je Seite)
const mats = new Map<string, ShaderMaterial>();
function beamMat(core: boolean): ShaderMaterial {
  const key = core ? 'core' : 'outer';
  const hit = mats.get(key);
  if (hit) return hit;
  const m = markShared(nofogMaterial(NOFOG_PART.beam, { ...U, uCore: { value: core ? 1 : 0 } }, {
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: AdditiveBlending,
    side: DoubleSide,
  }));
  mats.set(key, m);
  return m;
}

let lensMat: ShaderMaterial | null = null;
/** Fresnel-Linse: ein Ring um die Lampe, der dort am hellsten glüht, wo gerade der Strahl hinaus geht (dreht mit dem Strahl) */
function lensMaterial(): ShaderMaterial {
  if (lensMat) return lensMat;
  lensMat = markShared(nofogMaterial(NOFOG_PART.lens, U, {
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  }));
  return lensMat;
}

let coreMat: ShaderMaterial | null = null;
/** Glühender Lampenkern, der mit der Helligkeit des Strahls mitgeht */
function coreMaterial(): ShaderMaterial {
  if (coreMat) return coreMat;
  coreMat = markShared(nofogMaterial(NOFOG_PART.core, U, {
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  }));
  return coreMat;
}

let dustMat: ShaderMaterial | null = null;
function dustMaterial(): ShaderMaterial {
  if (dustMat) return dustMat;
  dustMat = markShared(nofogMaterial(NOFOG_PART.dust, U, {
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  }));
  return dustMat;
}

/** Leuchtturm-Licht komplett (Ursprung in der Laterne): Lichtkegel, Linse, Kern und Staub im Strahl */
export function lighthouseBeams(length = 140): Group {
  const g = new Group();
  const R = length * 0.05;
  const mkCone = (r1: number) => {
    const geo = new CylinderGeometry(0.35, r1, length, 20, 1, true);
    // Zylinder liegt entlang y: auf die x-Achse legen, Anfang in den Ursprung; uv.y = Länge 0 … 1 aus der x-Position
    geo.rotateZ(-Math.PI / 2);
    geo.translate(length / 2, 0, 0);
    const uv = geo.getAttribute('uv'), pos = geo.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setY(i, clamp01(pos.getX(i) / length));
    return geo;
  };
  const outer = mkCone(R), core = mkCone(R * 0.36);
  for (const flip of [0, Math.PI]) {
    for (const [geo, mat] of [[outer, beamMat(false)], [core, beamMat(true)]] as const) {
      const m = new Mesh(geo, mat);
      m.rotation.y = flip;
      m.frustumCulled = false;
      m.renderOrder = 7;
      m.castShadow = false;
      m.receiveShadow = false;
      m.userData.noOutline = true;
      g.add(m);
    }
  }
  // Linse: offener Zylinder um die Lampe mit Prismenringen, dreht nicht selbst (der Shader lässt nur die zum Strahl gewandte Seite glühen)
  const lens = new Mesh(new CylinderGeometry(1.15, 1.15, 1.7, 36, 12, true), lensMaterial());
  lens.frustumCulled = false; lens.renderOrder = 8; lens.userData.noOutline = true;
  const bulb = new Mesh(new SphereGeometry(0.5, 16, 12), coreMaterial());
  bulb.frustumCulled = false; bulb.renderOrder = 8; bulb.userData.noOutline = true;
  g.add(lens, bulb);
  // Staub und Gischt in beiden Strahlen
  const N = 260, pos: number[] = [], seed: number[] = [];
  let s = 7;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < N; i++) {
    const t = Math.pow(rnd(), 0.8);
    const x = 3 + t * length * 0.85;
    const rad = (0.35 + (R - 0.35) * (x / length)) * 0.8 * Math.sqrt(rnd());
    const a = rnd() * Math.PI * 2;
    const sgn = i % 2 ? 1 : -1;
    pos.push(x * sgn, Math.cos(a) * rad, Math.sin(a) * rad);
    seed.push(rnd());
  }
  const dg = new BufferGeometry();
  dg.setAttribute('position', new Float32BufferAttribute(pos, 3));
  dg.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));
  const dust = new Points(withNormal(dg), dustMaterial());
  dust.frustumCulled = false; dust.renderOrder = 8; dust.userData.noOutline = true;
  g.add(dust);
  g.visible = U.uBeam.value > 0.004;
  groups.push(g);
  return g;
}
