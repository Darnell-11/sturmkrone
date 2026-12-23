import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  DoubleSide,
  Mesh,
  RingGeometry,
  UniformsLib,
  UniformsUtils,
  Vector3,
  type Scene,
} from 'three';

// Wiederverwendete Rechenvektoren (keine neuen Objekte pro Bild)
const OUT = new Vector3();
const VIEW = new Vector3();
import { WORLD_RADIUS, WORLD_SCALE } from '../data/world';
import { clamp01 } from '../core/mathUtil';
import { fogMaterial, nofogMaterial } from '../render/fxUber';
import { FOG_PART, NOFOG_PART } from '../render/fxShaderParts';

const FALL_HEIGHT = 700;

/**
 * Das Meer stürzt am Rand der Welt als riesiger Wasserfall in die Tiefe. Update 6.0: der Dunst darüber ist eine weiche Nebelbank der
 * Atmosphäre (`Environment.fillCells`), keine schwebenden Wolkenbilder mehr.
 */
export class WorldEdge {
  private fall: Mesh;
  private rainbow: Mesh;
  readonly fallU = UniformsUtils.merge([UniformsLib.fog, {
    uTime: { value: 0 },
    uWater: { value: new Color(0x33c4d2) },
    uDeep: { value: new Color(0x0b6a96) },
    uFoam: { value: new Color(1, 1, 1) },
  }]);
  readonly bowU = { uAlpha: { value: 0 } };

  constructor(scene: Scene) {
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
  render(time: number, focus: Vector3, camPos: Vector3, sunDir: Vector3, daylight: number, clearSky: number) {
    const distToEdge = WORLD_RADIUS - Math.hypot(focus.x, focus.z);
    const near = 1 - clamp01((distToEdge - 150) / 900);
    this.fall.visible = near > 0;
    this.fallU.uTime.value = time;
    const ang = Math.atan2(focus.z, focus.x);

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
