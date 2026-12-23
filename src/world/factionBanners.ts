import type { Group, Mesh } from 'three';
import type { IslandDef } from '../data/regions';
import { factionBanner } from './factionArch';
import { coastK, type WalkIsland } from './islandGround';

/**
 * Banner der Besitzmacht an der Landestelle einer Insel: beiderseits der Seeseite, abseits von Hindernissen; liefert die Zahl der gesetzten Banner.
 */
export function plantFactionBanners(group: Group, def: IslandDef, walk: WalkIsland, hAt: (x: number, z: number) => number, keep?: Set<Mesh>, free?: (x: number, z: number) => boolean): number {
  if (!def.factionId) return 0;
  const seaA = Math.atan2(-def.z, -def.x);
  let n = 0;
  for (const s of [-1, 1]) {
    // steht dort eine Straße, rückt das Banner an ihr entlang zur Seite
    let x = 0, z = 0;
    for (const da of [0.16, 0.13, 0.19, 0.22, 0.1, 0.26]) {
      const a = seaA + s * da, d = def.r * coastK(walk.coast, a) * 0.84;
      x = Math.cos(a) * d; z = Math.sin(a) * d;
      if (!free || free(x, z)) break;
    }
    if (walk.blockers.some((b) => Math.hypot(b.x - (walk.x + x), b.z - (walk.z + z)) < (b.r ?? 2) + 3)) continue;
    const b = factionBanner(def.factionId, 1);
    b.g.position.set(x, hAt(x, z), z);
    group.add(b.g);
    // eigene Netze (nicht verschmolzen) mit der Lage des Banners: bei einem Besitzerwechsel tauscht die Welt sie gegen das Banner des neuen Herrn (4.5A)
    if (keep) {
      const pose = { x: b.g.position.x, y: b.g.position.y, z: b.g.position.z, yaw: b.g.rotation.y, k: 1, fid: def.factionId };
      b.g.traverse((m) => { if ((m as Mesh).isMesh) { keep.add(m as Mesh); m.userData.bannerPose = pose; } });
    }
    walk.blockers.push({ x: walk.x + x, z: walk.z + z, r: 0.5 });
    n++;
  }
  return n;
}
