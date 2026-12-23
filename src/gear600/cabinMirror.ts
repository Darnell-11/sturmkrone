/**
 * Spiegel der Kapitänskajüte (6.0): hängt an der Vorderwand (Backbord) auf dem freien Wandfeld hinter dem inneren Türfenster, in jeder
 * Schiffsklasse am selben Platz. Näher an der Tür verdeckten ihn der offene Türflügel und das Fenster (Türkante + 0,2 … 0,75 m).
 * Davor öffnet [E] den Kleiderschrank/Editor (`SeaWorld.onMirror`). Reine Maße plus Rahmen-Geometrie; das Material stellt der Schiffsbau.
 */
import { BufferGeometry, CircleGeometry, SphereGeometry, TorusGeometry } from 'three';

/** Maße: halbe Breite/Höhe des ovalen Glases, Höhe der Mitte über dem Boden, Reichweite für [E] (von der Wand) */
export const CABIN_MIRROR = { hw: 0.27, hh: 0.52, y: 1.36, side: 1.18, reach: 1.1 } as const;

/** Außenkante des inneren Fensters der Kajütenfront, ab der Türkante (Blender `cabin_windows`) */
export const CABIN_WINDOW_EDGE = 0.75;

/** Seitenlage des Spiegels im Schiffsraum (die Wand ist die vordere Innenkante der Kajüte, `cabin.zB`) */
export const cabinMirrorX = (doorHalf: number): number => -(doorHalf + CABIN_MIRROR.side);

/** Vergoldeter Rahmen (Wulst, Perlenkranz, Krone oben); blickt nach −z, Mitte im Ursprung */
export function mirrorFrameGeos(): BufferGeometry[] {
  const { hw, hh } = CABIN_MIRROR, out: BufferGeometry[] = [];
  const ring = (r: number, tube: number, z: number) => out.push(new TorusGeometry(1, tube, 6, 28).scale(hw + r, hh + r, 0.5).translate(0, 0, z));
  ring(0.03, 0.09, -0.028);
  ring(0.075, 0.05, -0.02);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    out.push(new SphereGeometry(0.019, 6, 5).translate(Math.cos(a) * (hw + 0.055), Math.sin(a) * (hh + 0.055), -0.055));
  }
  // Krone: drei Zacken mit Perlen, unten eine Tropfen-Rosette
  for (const [x, h] of [[-0.085, 0.07], [0, 0.115], [0.085, 0.07]] as const) {
    out.push(new SphereGeometry(0.03, 7, 6).scale(1, h / 0.045, 0.7).translate(x, hh + 0.1 + h * 0.5, -0.03));
    out.push(new SphereGeometry(0.02, 6, 5).translate(x, hh + 0.12 + h * 1.35, -0.03));
  }
  out.push(new SphereGeometry(0.045, 8, 6).scale(1.5, 0.8, 0.6).translate(0, -(hh + 0.1), -0.03));
  return out;
}

/** Ovales Glas, blickt nach −z */
export const mirrorGlassGeo = (): BufferGeometry => new CircleGeometry(1, 32).rotateY(Math.PI).scale(CABIN_MIRROR.hw + 0.01, CABIN_MIRROR.hh + 0.01, 1).translate(0, 0, -0.012);
