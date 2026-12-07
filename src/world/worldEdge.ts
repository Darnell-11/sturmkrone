import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
  type Scene,
  type Texture,
} from 'three';

// Wiederverwendete Rechenvektoren (keine neuen Objekte pro Bild)
const OUT = new Vector3();
const VIEW = new Vector3();
import { WORLD_RADIUS, WORLD_SCALE } from '../data/world';
import { clamp01 } from '../core/mathUtil';
import { fogMaterial, nofogMaterial } from '../render/fxUber';
import { FOG_PART, NOFOG_PART } from '../render/fxShaderParts';

const FALL_HEIGHT = 700;
const MIST_COUNT = 70;

/** Das Meer stürzt am Rand der Welt als riesiger Wasserfall in die Tiefe. */
export class WorldEdge {
  private fall: Mesh;
  private mist: InstancedMesh;
  private rainbow: Mesh;
  readonly fallU = UniformsUtils.merge([UniformsLib.fog, {
    uTime: { value: 0 },
    uWater: { value: new Color(0x33c4d2) },
    uDeep: { value: new Color(0x0b6a96) },
    uFoam: { value: new Color(1, 1, 1) },
  }]);
  readonly mistU = {
    uMap: { value: null as Texture | null },
    uTime: { value: 0 },
    uCenter: { value: new Vector3() },
    uAngle: { value: 0 },
    uColor: { value: new Color(1, 1, 1) },
    uShade: { value: new Color(0.7, 0.75, 0.85) },
    uAlpha: { value: 0 },
  };
  readonly bowU = { uAlpha: { value: 0 } };

  constructor(scene: Scene, cloudMap: Texture) {
    // 4.9.6a: Teil des gebündelten Effekt-Shaders mit Nebel (`render/fxShaderParts.ts`)
    const fallMat = fogMaterial(FOG_PART.fall, this.fallU, {
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    this.fall = new Mesh(new CylinderGeometry(WORLD_RADIUS, WORLD_RADIUS * 0.985, FALL_HEIGHT, 360 * WORLD_SCALE, 1, true), fallMat);
    this.fall.position.y = -FALL_HEIGHT / 2 + 0.3;
    this.fall.frustumCulled = false;
    this.fall.renderOrder = 1;
    scene.add(this.fall);

    // Gischtwolken an der Kante, nahe beim Spieler
    this.mistU.uMap.value = cloudMap;
    const geo = new PlaneGeometry(1, 1);
    const data = new Float32Array(MIST_COUNT * 4);
    for (let i = 0; i < MIST_COUNT; i++) data.set([Math.random() * 2 - 1, Math.random(), Math.random(), Math.floor(Math.random() * 4)], i * 4);
    geo.setAttribute('aData', new InstancedBufferAttribute(data, 4));
    this.mist = new InstancedMesh(geo, new ShaderMaterial({
      uniforms: this.mistU,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 aData;
        uniform float uTime, uAngle;
        varying vec2 vUv; varying float vA;
        void main() {
          float life = fract(aData.y + uTime * (0.035 + aData.z * 0.03));
          float ang = uAngle + aData.x * ${(0.16 / WORLD_SCALE).toFixed(4)};
          float r = ${WORLD_RADIUS.toFixed(1)} + 15.0 + aData.z * 50.0;
          vec3 c = vec3(cos(ang) * r, -50.0 + life * 150.0, sin(ang) * r);
          vec4 mv = viewMatrix * vec4(c, 1.0);
          float size = 80.0 + life * 170.0;
          mv.xy += position.xy * vec2(size, size * 0.7);
          gl_Position = projectionMatrix * mv;
          vUv = uv * 0.5 + vec2(mod(aData.w, 2.0), 1.0 - floor(aData.w / 2.0)) * 0.5;
          vA = sin(life * 3.14159);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform vec3 uColor, uShade; uniform float uAlpha;
        varying vec2 vUv; varying float vA;
        void main() {
          vec4 t = texture2D(uMap, vUv);
          float a = t.a * vA * uAlpha * 0.85;
          if (a < 0.01) discard;
          gl_FragColor = vec4(mix(uShade, uColor, smoothstep(0.35, 0.65, t.r)), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }), MIST_COUNT);
    this.mist.frustumCulled = false;
    this.mist.renderOrder = 2;
    scene.add(this.mist);

    // Regenbogen über dem Abgrund
    // 4.9.6a: Teil des gebündelten Effekt-Shaders ohne Nebel
    this.rainbow = new Mesh(new RingGeometry(330, 390, 96, 1, 0, Math.PI), nofogMaterial(NOFOG_PART.rainbow, this.bowU, {
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    }));
    this.rainbow.frustumCulled = false;
    this.rainbow.renderOrder = 3;
    scene.add(this.rainbow);
  }

  /**
   * Jeden Frame. focus = Spielerposition. daylight 0 … 1, clearSky 0 … 1 (Regenbogen nur bei Sonne).
   */
  render(time: number, focus: Vector3, camPos: Vector3, sunDir: Vector3, daylight: number, clearSky: number, mistLit: Color, mistShade: Color) {
    const distToEdge = WORLD_RADIUS - Math.hypot(focus.x, focus.z);
    const near = 1 - clamp01((distToEdge - 150) / 900);
    this.fall.visible = near > 0;
    this.mist.visible = near > 0;
    this.fallU.uTime.value = time;
    const ang = Math.atan2(focus.z, focus.x);
    this.mistU.uTime.value = time;
    this.mistU.uAngle.value = ang;
    this.mistU.uAlpha.value = near;
    this.mistU.uColor.value.copy(mistLit);
    this.mistU.uShade.value.copy(mistShade).lerp(this.fallU.uWater.value, 0.3);

    // Regenbogen steht gegenüber der Sonne: sichtbar, wenn die Sonne hinter dem Betrachter steht
    const out = OUT.set(Math.cos(ang), 0, Math.sin(ang));
    const view = VIEW.set(out.x * WORLD_RADIUS - camPos.x, 0, out.z * WORLD_RADIUS - camPos.z).normalize();
    const behind = Math.max(0, -(view.x * sunDir.x + view.z * sunDir.z));
    const close = clamp01((near - 0.6) / 0.35);
    this.bowU.uAlpha.value = close * close * daylight * clearSky * (0.35 + 0.65 * behind);
    this.rainbow.visible = this.bowU.uAlpha.value > 0.01;
    this.rainbow.position.set(out.x * (WORLD_RADIUS + 260), -140, out.z * (WORLD_RADIUS + 260));
    this.rainbow.lookAt(camPos.x, -140, camPos.z);
  }

  setWaterColors(water: Color, deep: Color) {
    this.fallU.uWater.value.copy(water);
    this.fallU.uDeep.value.copy(deep);
  }
}
