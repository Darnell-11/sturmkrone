/**
 * Update 6.0: zerplatzte Leuchtkugel als Funkenkugel (rein, ohne three.js, ohne Zufall zur Laufzeit).
 * Bis dahin lagen 14 gleiche Funken auf einem waagerechten Ring: von der Seite – und auf See sieht man jedes Signal von der Seite –
 * wurde daraus eine Reihe roter Klötzchen. Jetzt sitzen die Funken auf einer Kugelschale, ungleich groß und ungleich schnell,
 * sinken in Bögen und ziehen einen verlöschenden Schweif.
 */
export const FLARE_BURST = {
  /** Funken je Leuchtkugel und Punkte je Funke (Kopf und Schweif) */
  sparks: 20, tail: 3,
  /** Schalenradius in Metern: Anfang und Zuwachs bis zum Verglühen */
  r0: 8, r1: 34,
  /** Fallhöhe bis zum Verglühen in Metern */
  drop: 34,
} as const;

export interface FlareSpark { x: number; y: number; z: number; /** Helligkeit 0 … 1 */ k: number; /** Größe 0,45 … 1 */ s: number }

/** Fester Streuwert 0 … 1 je Funke */
const mix = (j: number, n: number) => { const v = Math.sin(j * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };

/**
 * Funke `j` (0 … sparks − 1), Schweifpunkt `i` (0 = Kopf) zur Lebenszeit `k` (0 … 1): Lage in Metern um den Zerplatzpunkt.
 * `t` lässt die Funken flackern.
 */
export function flareSpark(j: number, i: number, k: number, t: number, out: FlareSpark): FlareSpark {
  const F = FLARE_BURST, speed = 0.62 + 0.38 * mix(j, 1), kk = Math.max(0, k - i * 0.045 * (0.6 + k));
  // Richtungen gleichmäßig über die Kugel (goldener Winkel), je Funke leicht versetzt
  const v = 1 - (2 * (j + 0.5)) / F.sparks + (mix(j, 2) - 0.5) * 0.12, y = Math.max(-1, Math.min(1, v)), h = Math.sqrt(1 - y * y), a = j * 2.39996 + (mix(j, 3) - 0.5) * 0.5;
  const r = (F.r0 + F.r1 * (1 - (1 - kk) * (1 - kk))) * speed * Math.min(1, kk * 14);
  out.x = Math.cos(a) * h * r;
  out.z = Math.sin(a) * h * r;
  out.y = y * r - F.drop * kk * kk * (0.8 + 0.4 * mix(j, 4));
  // jeder Funke erlischt zu seiner Zeit, gegen Ende flackert er
  const end = 0.62 + 0.38 * mix(j, 5), left = Math.max(0, 1 - k / end), flick = 1 - 0.4 * k * (0.5 + 0.5 * Math.sin(t * (17 + 9 * mix(j, 6)) + j * 2.3));
  out.k = Math.min(1, left * 1.7) * flick * (i === 0 ? 1 : 0.5 / i);
  out.s = (0.45 + 0.55 * mix(j, 7)) * (i === 0 ? 1 : 0.8 - 0.18 * i);
  return out;
}
