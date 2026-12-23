// Inseln 6.0 – Haut der Lava: eine Quelle für die Lavaströme der Vulkane (`wild600.ts`) und die Lavagräben der Großinseln (`world/megaRifts.ts`). Schollen,
// Fugen, Glut und Fließen rechnet der Teil `LAVA_PART` der Effekt-Familie je Bildpunkt; das Netz trägt nur die Lage im Strom (kein eigenes Programm).
import type { ShaderMaterial } from 'three';
import { markShared } from '../../render/dispose';
import { FOG_PART } from '../../render/fxShaderParts';
import { fogMaterial } from '../../render/fxUber';
import { lampFx } from '../../render/lampMaterials';

let mat: ShaderMaterial | null = null;
/** Glühendes Band: die Glut liegt über der Bloom-Schwelle (4.4C: echte Lichtquelle), die Kruste darunter */
export function lavaMaterial(): ShaderMaterial {
  if (mat) return mat;
  mat = markShared(fogMaterial(FOG_PART.lava, { uTime: lampFx.uTime, uNight: lampFx.uNight }, {}));
  mat.userData.glow = true;
  return mat;
}

/** Eckpunktfarbe als Lage im Strom: `s` Meter in Fließrichtung, `v` Meter quer, `m` = 0 am Ufer … 1 in der Mitte, `size` = Größe der Schollen; `gap` = schmale Bodenspalte */
export function lavaAt(out: number[], s: number, v: number, m: number, size = 1, gap = false): void { out.push(s / size, v / size, Math.min(1, Math.max(0, m)) + (gap ? 2 : 0)); }
