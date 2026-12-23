// Geisterschiffe (6.0): morsches, ausgeblichenes Holz im Mondlicht, grün schimmerndes Tuch, Geisterfeuer in allen Laternen und an den Mastspitzen.
// Alle Oberflächen bleiben undurchsichtig und behalten ihre Shader (eigene Materialkopien, nur Farbe und Eigenleuchten sind anders). Verschwinden heißt
// abtauchen: das Schiff fährt mit dem Bug voran in die See (`Ship.dive`).
import { Color, Mesh, type Material, type MeshBasicMaterial, type MeshStandardMaterial, type Object3D } from 'three';
import { cloneToon } from '../../render/toon';
import { cabinWindow, ghostWindow } from '../../render/lampMaterials';
import { glowHub, makeEmitter } from '../../render/glow';
import type { ShipModel } from './shipBuilder';

/** Farben (linear): Flamme, Laternen- und Fensterschein, Schimmer im Tuch, ausgeblichenes Holz, Eigenleuchten des Holzes */
export const SPECTRE = {
  flame: [0.35, 3.0, 1.45] as const, lamp: [0.55, 2.9, 1.9] as const, sail: [0.05, 0.42, 0.32] as const, sailK: 0.2,
  /** Tuch: zerschlissen (Risse des Schadens-Shaders, nur Bild) und von unten angeglüht (Saumlicht) */
  tatter: 0.62, hem: [0.03, 0.42, 0.36] as const,
  wood: [0.72, 0.9, 0.84] as const, woodK: 1.75, glow: [0.0015, 0.009, 0.0075] as const,
  /** Abtauchen: Zusatztiefe je Schiffslänge, Neigung (rad); Dauer = `GHOST.dive` */
  depth: 1.35, pitch: 0.34,
} as const;

/** Lage beim Abtauchen (`k` 0 … 1): erst senkt sich der Bug, dann gleitet das Schiff ganz hinab */
export function divePose(k: number, L: number, out: { y: number; p: number }) {
  const a = Math.min(1, k * 1.8), b = Math.max(0, (k - 0.12) / 0.88);
  out.p = SPECTRE.pitch * a * a * (3 - 2 * a);
  out.y = -SPECTRE.depth * L * b * b * (1.6 - 0.6 * b);
  return out;
}

/** Holz ausbleichen und Lichter umfärben (einmal je Modell; je Ausgangs-Material eine Kopie) */
export function hauntMaterials(model: ShipModel) {
  const g = model.group;
  if (g.userData.haunted) return;
  g.userData.haunted = true;
  const copies = new Map<Material, Material>(), sails = new Set<Object3D>([...model.sails, ...model.flags.map((x) => x.mesh)]);
  g.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || Array.isArray(m.material) || sails.has(o)) return;
    if (m.material === cabinWindow) { m.material = ghostWindow; return; }
    const src = m.material as Material & { color?: Color; emissive?: Color };
    if (!src.color) return;
    let c = copies.get(src);
    if (!c) {
      c = cloneToon(src);
      const k = (c as MeshStandardMaterial).color, lum = k.r * 0.3 + k.g * 0.59 + k.b * 0.11, e = (c as MeshStandardMaterial).emissive as Color | undefined;
      const lit = !!e && (c as MeshStandardMaterial).emissiveIntensity * Math.max(e.r, e.g, e.b) > 0.25;
      if (!e && (c as MeshBasicMaterial).isMeshBasicMaterial && Math.max(k.r, k.g, k.b) > 0.75) k.setRGB(lum * 0.34, lum * 1.75, lum * 1.2);
      else if (lit) { const l = Math.max(e.r, e.g, e.b); e.setRGB(l * 0.2, l, l * 0.68); } else {
        const [r, gr, b] = SPECTRE.wood, w = SPECTRE.woodK;
        k.setRGB((k.r * 0.45 + lum * 0.55) * r * w, (k.g * 0.45 + lum * 0.55) * gr * w, (k.b * 0.45 + lum * 0.55) * b * w);
        if (e) { e.r += SPECTRE.glow[0]; e.g += SPECTRE.glow[1]; e.b += SPECTRE.glow[2]; }
      }
      copies.set(src, c);
    }
    m.material = c;
  });
}

/** Laternen und Fenster (schon angemeldet, `owner` = Schiff) auf Geisterlicht stellen, Flammen in die Laternen und Elmsfeuer an die Flaggenstöcke setzen */
export function hauntLights(owner: object, model: ShipModel, L: number) {
  for (const e of glowHub.list) if (e.owner === owner && (e.kind === 'lamp' || e.kind === 'window')) e.color.setRGB(...SPECTRE.lamp);
  const fire = (obj: Object3D, size: number, oy: number, emberK: number) => glowHub.add(makeEmitter('torch', 0, 0, 0, { obj, oy, size, owner, color: new Color(...SPECTRE.flame), recolor: 1, smokeK: 0, emberK, haloK: 0.9, glint: true }));
  for (const l of model.lanterns) if (!l.userData.glowSize) fire(l, 0.5 + L * 0.012, -0.1, 0.6);
  for (const f of model.flags) fire(f.mesh, 0.55 + L * 0.016, 0.5, 1);
  for (const l of model.lights) l.color.setRGB(0.3, 1, 0.72);
}
