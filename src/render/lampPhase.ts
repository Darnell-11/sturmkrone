// 6.0 – Lampen gehen in der Dämmerung nacheinander an: jeder Ort hat seine eigene Schwelle. Dieselbe Formel in Rechnung und Shader, damit Flamme,
// Lichthof, Bodenlicht, echtes Licht, Laternenglas und Fensterscheibe derselben Laterne zusammen angehen. Rein (ohne Szene), stetig über den Ort
// (eine Laterne liegt ganz auf einer Schwelle), kein Zufall. Feuer brennen immer und laufen nicht hierüber.
import { BufferAttribute, type BufferGeometry } from 'three';

/** Nachtwert der ersten Lampe, Spanne bis zur letzten, Dauer des Aufglimmens */
export const LAMP_STAGE = { first: 0.06, spread: 0.42, glow: 0.08 } as const;

const smooth = (k: number) => { const t = k < 0 ? 0 : k > 1 ? 1 : k; return t * t * (3 - 2 * t); };

/** Reihenfolge 0 … 1 am Ort (Welt-Meter) */
export const lampPhase = (x: number, z: number): number => 0.5 + 0.25 * Math.sin(x * 0.83 + z * 0.51) + 0.25 * Math.sin(x * 0.37 - z * 0.91 + 1.7);
/** Reihenfolge einer Lampe, die mitfährt (Schiffe): feste Zufallsphase statt des Orts */
export const seedPhase = (seed: number): number => { const v = seed * 0.6180339887; return v - Math.floor(v); };
/** Helligkeit 0 … 1 der Lampe mit dieser Reihenfolge beim Nachtwert `night` (0 Tag … 1 Nacht) */
export const lampStage = (night: number, phase: number): number => smooth((night - LAMP_STAGE.first - LAMP_STAGE.spread * phase) / LAMP_STAGE.glow);

/** GLSL-Zwilling von `lampStage(night, lampPhase(p.x, p.y))` */
export const LAMP_STAGE_GLSL = /* glsl */ `
  float skLampStage(float night, vec2 p) {
    float ph = 0.5 + 0.25 * sin(p.x * 0.83 + p.y * 0.51) + 0.25 * sin(p.x * 0.37 - p.y * 0.91 + 1.7);
    return smoothstep(0.0, 1.0, (night - ${LAMP_STAGE.first.toFixed(3)} - ${LAMP_STAGE.spread.toFixed(3)} * ph) / ${LAMP_STAGE.glow.toFixed(3)});
  }`;

/**
 * Fensterscheiben eines Netzes (je Scheibe zwei Dreiecke, ein eigener Vierer-Block von Eckpunkten) nach ihrer Schwelle ordnen. Danach zeigt
 * `paneCount` je Nachtwert nur den vorderen Teil des Index: Fenster für Fenster, ohne Shader und ohne neue Netze.
 */
export function stagePanes(geo: BufferGeometry): Float32Array {
  const pos = geo.getAttribute('position'), idx = geo.getIndex()!, n = Math.floor(idx.count / 6);
  const at = new Float32Array(n), order = Array.from({ length: n }, (_, i) => i);
  for (let q = 0; q < n; q++) {
    let x = 0, z = 0;
    for (let k = 0; k < 6; k++) { const v = idx.getX(q * 6 + k); x += pos.getX(v); z += pos.getZ(v); }
    // eigene Schwelle je Scheibe: Fenster einer Hausfront liegen nur wenige Meter auseinander und gingen sonst als Welle an
    const h = Math.sin(x * 2.17 + z * 3.71 + pos.getY(idx.getX(q * 6)) * 5.3) * 43758.5453;
    at[q] = LAMP_STAGE.first + LAMP_STAGE.glow * 0.5 + LAMP_STAGE.spread * (0.45 * lampPhase(x / 6, z / 6) + 0.55 * (h - Math.floor(h)));
  }
  order.sort((a, b) => at[a] - at[b]);
  const src = idx.array, out = new (src.constructor as Uint32ArrayConstructor)(idx.count), sorted = new Float32Array(n);
  order.forEach((q, i) => { sorted[i] = at[q]; for (let k = 0; k < 6; k++) out[i * 6 + k] = src[q * 6 + k]; });
  for (let k = n * 6; k < idx.count; k++) out[k] = src[k];
  geo.setIndex(new BufferAttribute(out, 1));
  return sorted;
}
/** Zahl der brennenden Scheiben beim Nachtwert (`at` aufsteigend) */
export function paneCount(at: Float32Array, night: number): number {
  let a = 0, b = at.length;
  while (a < b) { const m = (a + b) >> 1; if (at[m] <= night) a = m + 1; else b = m; }
  return a;
}
