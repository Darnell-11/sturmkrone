// Blitz als feiner, verästelter Kanal (6.0, Startbildschirm): ein gebrochener Hauptkanal aus 128 Gliedern, Seitenäste und Zweige, überall so schmal, dass
// er aus jeder Entfernung gleich fein wirkt – den Lichthof macht der Bloom. Ohne three.js-Szene, nur Eckpunkte und Dreiecke (kein neues Programm).

export interface BoltShape { positions: Float32Array; index: Uint32Array }
export interface BoltOpts {
  /** Oberkante über dem Meer (m) */
  top: number;
  /** halbe Breite des Hauptkanals als Anteil der Entfernung (0,0024 ≈ 2,5 Bildpunkte bei 1080 Zeilen) */
  width: number;
  /** oben spitz auslaufend: der Kanal tritt aus den Wolken, statt mitten im Himmel abzubrechen */
  fade?: boolean;
  rnd?: () => number;
}

/** Linie aus 2^levels Gliedern (Seite, Höhe), an jeder Mitte verschoben – erst grob, dann immer feiner */
function crack(a: readonly [number, number], b: readonly [number, number], levels: number, rough: number, rnd: () => number): [number, number][] {
  let pts: [number, number][] = [[a[0], a[1]], [b[0], b[1]]], amp = Math.hypot(b[0] - a[0], b[1] - a[1]) * rough;
  for (let l = 0; l < levels; l++) {
    const out: [number, number][] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i], dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy) || 1, k = (rnd() * 2 - 1) * amp;
      out.push([(p[0] + q[0]) / 2 - (dy / n) * k, (p[1] + q[1]) / 2 + (dx / n) * k * 0.6], q);
    }
    pts = out;
    amp *= 0.54;
  }
  return pts;
}

/** Blitz von den Wolken bis aufs Meer bei (x, z), quer zum Auge gestellt */
export function lightningBolt(eye: { x: number; z: number }, x: number, z: number, o: BoltOpts): BoltShape {
  const rnd = o.rnd ?? Math.random, dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz) || 1, sx = -dz / d, sz = dx / d;
  const pos: number[] = [], idx: number[] = [], H = o.top, W = d * o.width;
  /** durchgehendes Band entlang der Linie; `w(u)` = halbe Breite bei Anteil u */
  const strip = (P: readonly (readonly [number, number])[], w: (u: number) => number) => {
    const n0 = pos.length / 3, N = P.length;
    for (let i = 0; i < N; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, h = w(i / (N - 1));
      const nx = -ty / l * h, ny = tx / l * h, s = P[i][0], y = P[i][1];
      pos.push(x + sx * (s - nx), Math.max(0, y - ny), z + sz * (s - nx), x + sx * (s + nx), Math.max(0, y + ny), z + sz * (s + nx));
      if (i) { const k = n0 + i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
  };
  const main = crack([(rnd() - 0.5) * H * 0.34, H], [0, 0], 7, 0.085, rnd);
  strip(main, (u) => W * (1 - 0.45 * u) * (o.fade ? Math.min(1, 0.08 + u * 7) : 1));
  const branches = 7 + Math.floor(rnd() * 4);
  for (let b = 0; b < branches; b++) {
    const at = Math.floor(main.length * (0.06 + 0.74 * ((b + rnd()) / branches))), p = main[at], side = rnd() < 0.5 ? -1 : 1;
    // steil nach unten geneigt; wenige lange Äste, viele kurze
    const len = p[1] * (0.14 + 0.44 * rnd() * rnd()), a = 0.35 + rnd() * 0.75, q: [number, number] = [p[0] + side * Math.sin(a) * len, Math.max(H * 0.02, p[1] - Math.cos(a) * len)];
    const br = crack(p, q, 5, 0.1, rnd), w0 = W * (0.3 + 0.22 * rnd());
    strip(br, (u) => w0 * (1 - 0.88 * u));
    for (let t = Math.floor(rnd() * 3); t > 0; t--) {
      const r = br[6 + Math.floor(rnd() * 20)], e = len * (0.16 + 0.2 * rnd()), c = a * (rnd() < 0.5 ? -0.5 : 1.6);
      strip(crack(r, [r[0] + side * Math.sin(c) * e, Math.max(H * 0.01, r[1] - Math.cos(c) * e)], 3, 0.12, rnd), (u) => w0 * 0.45 * (1 - 0.85 * u));
    }
  }
  return { positions: new Float32Array(pos), index: new Uint32Array(idx) };
}
