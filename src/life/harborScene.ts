/** 6.0 – Hafen-Szene für den selbst entstehenden Bauplan (`harborBlueprint.ts`): Requisiten, Kollider und Boden einer gebauten Insel in Inselkoordinaten. */
import type { Blocker } from '../world/islandGround';
import { KIT, MODEL, boundsOf, type PropKind } from '../world/islands600/kit600';
import type { HarborAsset } from '../world/harbor496d';
import type { HarborPier, HarborProp, HarborScene } from './harborBlueprint';

export function harborScene(def: { id: string; x: number; z: number }, props: readonly HarborProp[], pier: HarborPier, blockers: readonly Blocker[], ground: { height(x: number, z: number, y?: number): number; constrain(x: number, z: number, r?: number, y?: number): { x: number; z: number } }): HarborScene {
  const X = def.x, Z = def.z;
  return {
    id: def.id, props,
    pier: { ax: pier.ax - X, az: pier.az - Z, bx: pier.bx - X, bz: pier.bz - Z, hw: pier.hw, y: pier.y },
    blocks: blockers.map((b) => ({ x: b.x - X, z: b.z - Z, r: b.r, hw: b.hw, hd: b.hd, yaw: b.yaw })),
    height: (x, z, y) => ground.height(X + x, Z + z, y),
    solid: (x, z, y) => {
      // Podeste drücken nur den Mittelpunkt des Läufers weg: rundum mitprüfen, damit kein Weg ihre Ecke streift
      for (let k = 0; k < 5; k++) {
        const px = X + x + (k === 1 ? 0.22 : k === 2 ? -0.22 : 0), pz = Z + z + (k === 3 ? 0.22 : k === 4 ? -0.22 : 0), c = ground.constrain(px, pz, k ? 0.05 : 0.25, y);
        if (Math.abs(c.x - px) + Math.abs(c.z - pz) > 0.04) return true;
      }
      return false;
    },
    door: (k) => {
      const id = k.slice(2);
      if (k[0] === 'k') { const t = KIT[id]?.anchors.tuer as number[] | undefined; return t ? [t[0], t[2]] : null; }
      const w = MODEL[id as HarborAsset]?.wall;
      return w ? [w[2], w[3] + w[1] / 2] : null;
    },
    size: (k) => { const b = boundsOf(k as PropKind); return { w: b.w / 2, d: b.d / 2 }; },
  };
}
