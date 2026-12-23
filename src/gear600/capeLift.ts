/**
 * 6.0 – Hebung eines neu gebauten Umhangs über dem Oberteil (rein, ohne three.js; `tools/gear600/cape.mjs` misst mit derselben Richtung).
 * Der Umhang liegt in der Datei über dem Leinenhemd; je Oberteil steht für jeden neuen Punkt, wie weit er hinaus muss (Rockkragen, Riemen,
 * Schulterstücke). Die Richtung ist keine Tabelle, sondern folgt aus der Lage: über den Schultern nach oben, am Rücken nach hinten, am
 * Stehkragen waagrecht nach außen.
 */
export interface CapeLift {
  /** Kennungen der Oberteile, Höhe der Schultermitte (0,1 mm), Tiefe der Körpermitte (0,1 mm, Datei-Achsen), halbe Breite des Rumpfs (0,1 mm) */
  tops: string[]; y: number; z: number; h: number;
  /** je Oberteil hintereinander, je neuem Punkt ein Byte (Einheit `LIFT_UNIT`), base64 */
  d: string;
}
export const LIFT_UNIT = 5e-4;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Richtung (Länge 1) nach `o`, in der der Punkt vom Körper wegrückt; `y`, `z`, `h` in Metern */
export function liftDir(px: number, py: number, pz: number, y: number, z: number, h: number, o: number[]): number[] {
  const up = smooth(y + 0.085, y + 0.125, py), w = h * (1 - up), ry = Math.max(0, py - y) * (1 - up), rx = px - Math.min(w, Math.max(-w, px)), rz = pz - z, l = Math.hypot(rx, ry, rz) || 1;
  o[0] = rx / l; o[1] = ry / l; o[2] = rz / l; return o;
}

/** Hebungen eines Oberteils (Bytes, `n` neue Punkte) oder null, wenn die Tabelle es nicht kennt */
export function liftOf(l: CapeLift, top: string): Uint8Array | null {
  const k = l.tops.indexOf(top);
  if (k < 0) return null;
  const s = atob(l.d), n = s.length / l.tops.length, o = new Uint8Array(n);
  for (let i = 0; i < n; i++) o[i] = s.charCodeAt(k * n + i);
  return o;
}
