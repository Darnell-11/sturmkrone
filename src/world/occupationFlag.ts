// Sturmkrone-Flagge auf dem höchsten Turm einer besetzten Festung (6.0, Phase 5.2): hoher Mast mit großem Tuch, das im echten Wind weht und beim
// Hissen am Mast emporsteigt. Ein Netz für den Mast, eines für das Tuch – beide mit vorhandenen Programmen (Weltholz, Flaggentuch).
import { CylinderGeometry, Group, Mesh, SphereGeometry } from 'three';
import type { ShipLook } from '../data/ships';
import { outpostFlag } from '../raid/outpostBuild';
import { updateClothFlag, type ClothFlag } from '../render/flagCloth';
import { smoothstep } from '../core/mathUtil';
import { toon } from '../render/toon';

export const OCC_FLAG = {
  /** Masthöhe über dem Turmdach und Größe des Tuchs (Faktor auf 3,1 × 1,9 m) */
  mast: 15, scale: 3.4,
  /** Dauer des Hissens (s) */
  hoist: 5.5,
} as const;

export interface OccFlag { root: Group; flag: ClothFlag; t: number; base: number }

/** Mast und Tuch in Inselkoordinaten; `hoist` = das Tuch steigt jetzt erst auf */
export function buildOccFlag(look: ShipLook, at: { x: number; y: number; z: number }, hoist: boolean): OccFlag {
  const root = new Group(), S = OCC_FLAG;
  root.name = 'sturmkrone-flagge';
  // der Mast steckt ein Stück im Dach (Kegel- und Zinnendächer)
  const pole = new Mesh(new CylinderGeometry(0.16, 0.3, S.mast + 3, 10), toon({ color: '#3a2a1c' }));
  pole.position.y = S.mast / 2 - 1.5; pole.castShadow = true;
  const knob = new Mesh(new SphereGeometry(0.42, 14, 10), toon({ color: '#d8a630', metalness: 0.8, roughness: 0.35 }));
  knob.position.y = S.mast + 0.3;
  const flag = outpostFlag({ flag: look.flag, color: look.flagColor, power: null });
  flag.mesh.scale.setScalar(S.scale);
  root.add(pole, knob, flag.mesh);
  root.position.set(at.x, at.y, at.z);
  const f: OccFlag = { root, flag, t: hoist ? 0 : S.hoist, base: flag.mesh.position.x };
  placeCloth(f);
  return f;
}

function placeCloth(f: OccFlag) {
  const top = OCC_FLAG.mast - 1.9 * OCC_FLAG.scale * 0.5 - 0.35, low = 2.2;
  f.flag.mesh.position.y = low + (top - low) * smoothstep(0, 1, Math.min(1, f.t / OCC_FLAG.hoist));
}

/** Je Bild: hissen und wehen */
export function updateOccFlag(f: OccFlag, dt: number, windDir: number, wind: number) {
  if (f.t < OCC_FLAG.hoist) { f.t += dt; placeCloth(f); }
  updateClothFlag(f.flag, dt, 0, windDir, wind, 0);
}
