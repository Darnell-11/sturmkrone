// Natürlicher Lauf der Meeresarme, Klüfte und Lavaspalten (6.0), rein und ohne three.js: aus dem groben Linienzug der Daten wird ein gewundener Lauf.
// Brücken und Einmündungen (`hold`) bleiben auf den Meter genau liegen, Bauplätze und Wege (`keep`, `roads`) hält der Lauf frei. Deterministisch.

export interface CourseOpts {
  /** größte seitliche Auslenkung in Metern */
  amp: number;
  seed: number;
  /** Punkte, an denen der Lauf unverändert bleibt (Brücken, Einmündungen), und wie weit um sie herum */
  hold: readonly (readonly [number, number])[];
  still?: number;
  /** Freizuhaltende Kreise: Bauplatz mit Radius samt halber Wasserbreite */
  keep: readonly { x: number; z: number; r: number }[];
  /** Wege: Linienzug und Abstand der Mittellinien */
  roads?: readonly { pts: readonly (readonly [number, number])[]; r: number }[];
}

const h01 = (k: number): number => { const x = Math.sin(k * 127.1 + 74.7) * 43758.5453; return x - Math.floor(x); };
/** ruhiges Rauschen −1 … 1 mit Wellenlänge q */
const wave = (s: number, seed: number, q: number): number => { const u = s / q, i = Math.floor(u), f = u - i, t = f * f * (3 - 2 * f); return 2 * (h01(i * 1.7 + seed) * (1 - t) + h01((i + 1) * 1.7 + seed) * t) - 1; };
const segD = (px: number, pz: number, ax: number, az: number, bx: number, bz: number): number => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
};

export function windCourse(pts: readonly (readonly [number, number])[], o: CourseOpts): [number, number][] {
  const STEP = 9, still = o.still ?? 15;
  // 1. gleichmäßige Stützpunkte; Ecken der Daten und Haltepunkte bleiben eigene Punkte
  type P = { x: number; z: number; nx: number; nz: number; s: number };
  const line: P[] = [];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l, nz = (bx - ax) / l;
    const cut = [0];
    for (const [hx, hz] of o.hold) { const t = ((hx - ax) * (bx - ax) + (hz - az) * (bz - az)) / (l * l); if (t > 1e-3 && t < 1 - 1e-3 && segD(hx, hz, ax, az, bx, bz) < 3) cut.push(t); }
    cut.sort((a, b) => a - b); cut.push(1);
    for (let k = 1; k < cut.length; k++) {
      const n = Math.max(1, Math.round(((cut[k] - cut[k - 1]) * l) / STEP));
      for (let j = 0; j < n; j++) { const t = cut[k - 1] + ((cut[k] - cut[k - 1]) * j) / n; line.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, nx, nz, s: acc + l * t }); }
    }
    acc += l;
    if (i === pts.length - 1) line.push({ x: bx, z: bz, nx, nz, s: acc });
  }
  // 2. seitliche Auslenkung: große Bögen, darauf kleinere; an den Haltepunkten null, danach weich anwachsend
  const free = (x: number, z: number, calm: number): boolean => {
    for (const k of o.keep) if (Math.hypot(x - k.x, z - k.z) < k.r) return false;
    if (calm > 0.2) for (const r of o.roads ?? []) for (let i = 1; i < r.pts.length; i++) if (segD(x, z, r.pts[i - 1][0], r.pts[i - 1][1], r.pts[i][0], r.pts[i][1]) < r.r) return false;
    return true;
  };
  // zwischen zwei Haltepunkten mindestens ein Bogen, auf langen Strecken ein S
  const cuts = [0, ...o.hold.map(([hx, hz]) => line.reduce((b, p) => (Math.hypot(p.x - hx, p.z - hz) < Math.hypot(b.x - hx, b.z - hz) ? p : b)).s), acc].sort((a, b) => a - b).filter((s, i, a) => !i || s - a[i - 1] > 1);
  const bow = (s: number): number => {
    let i = 1;
    while (i < cuts.length - 1 && s > cuts[i]) i++;
    const l = cuts[i] - cuts[i - 1], u = (s - cuts[i - 1]) / l, h = h01(i * 3.1 + o.seed), sg = h01(i * 5.7 + o.seed + 2) < 0.5 ? -1 : 1;
    return l < 50 ? 0 : sg * (0.55 + 0.45 * h) * Math.sin(Math.PI * u * (l > 230 ? 2 : 1));
  };
  const off = line.map((p) => {
    let d = Infinity;
    for (const [hx, hz] of o.hold) d = Math.min(d, Math.hypot(p.x - hx, p.z - hz));
    const t = Math.max(0, Math.min(1, (d - still) / 42)), env = t * t * (3 - 2 * t);
    const want = o.amp * env * Math.max(-1, Math.min(1, bow(p.s) + 0.5 * wave(p.s, o.seed, 74) + 0.3 * wave(p.s, o.seed + 9.1, 29)));
    // in kleinen Schritten hinaus, bis etwas im Weg steht; dann bleibt der Lauf davor (oder weicht zur anderen Seite aus)
    const go = (w: number): number => { let last = 0; for (let k = 1; k <= 10; k++) { const v = (w * k) / 10; if (!free(p.x + p.nx * v, p.z + p.nz * v, env)) break; last = v; } return last; };
    const a = go(want);
    if (Math.abs(a) > Math.abs(want) * 0.5) return a;
    const b = go(-want);
    return Math.abs(b) > Math.abs(a) ? b * 0.8 : a;
  });
  // 3. glätten (nur zur Ruhelage hin, damit nichts in einen freigehaltenen Platz rutscht)
  for (let q = 0; q < 5; q++) for (let i = 1, prev = off[0]; i < off.length - 1; i++) {
    const v = off[i], m = (prev + v * 2 + off[i + 1]) / 4;
    prev = v;
    const p = line[i];
    off[i] = Math.abs(m) <= Math.abs(v) || free(p.x + p.nx * m, p.z + p.nz * m, 1) ? m : v;
    for (const [hx, hz] of o.hold) if (Math.hypot(p.x - hx, p.z - hz) < still * 0.6) off[i] = 0;
  }
  // 4. Knicke der Datenlinie: Normale zwischen den Nachbarn mitteln
  return line.map((p, i): [number, number] => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], nx = a.nx + p.nx * 2 + b.nx, nz = a.nz + p.nz * 2 + b.nz, l = Math.hypot(nx, nz) || 1;
    return [Math.round((p.x + (nx / l) * off[i]) * 100) / 100, Math.round((p.z + (nz / l) * off[i]) * 100) / 100];
  });
}
