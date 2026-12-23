// Update 6.0 (1.4) – Beutestücke als kleine Gegenstände statt Grundkörper: Münzstapel, zugebundener Proviantsack, geschliffener Edelstein.
// Tiefe steht in den Eckpunktfarben (Schatten in Prägung, Fugen und Falten, Spiegelfelder im Edelstein); das Programm ist das der Faji-Kristalle.
import { BufferAttribute, BufferGeometry, CylinderGeometry, Euler, LatheGeometry, Matrix4, Quaternion, SplineCurve, TorusGeometry, Vector2, Vector3 } from 'three';

const TAU = Math.PI * 2;
function rng(seed: number) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

/** mehrere Netze zu einem ohne Index zusammenfassen; ohne Farbspur gilt Weiß */
function join(parts: readonly BufferGeometry[]): BufferGeometry {
  const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p)), n = flat.reduce((s, p) => s + p.getAttribute('position').count, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3).fill(1);
  let o = 0;
  for (const p of flat) {
    pos.set(p.getAttribute('position').array as Float32Array, o); nor.set(p.getAttribute('normal').array as Float32Array, o);
    const c = p.getAttribute('color'); if (c) col.set(c.array as Float32Array, o);
    o += p.getAttribute('position').count * 3;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setAttribute('color', new BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/** Eckpunktfarbe eines Netzes aus einer Formel über die Lage (r, g, b als Faktoren auf die Materialfarbe) */
function shade(g: BufferGeometry, f: (x: number, y: number, z: number, i: number) => readonly [number, number, number]): BufferGeometry {
  const p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.set(f(p.getX(i), p.getY(i), p.getZ(i), i), i * 3);
  g.setAttribute('color', new BufferAttribute(c, 3));
  return g;
}

/** drei schiefe Münzstapel und lose Münzen; jede Münze mit erhabenem Rand und Prägung */
export function coinPileGeo(): BufferGeometry {
  const rnd = rng(311), R = 0.15, prof: Vector2[] = [];
  for (const [r, h] of [[0.0001, 0.021], [0.036, 0.02], [0.043, 0.0125], [0.076, 0.0125], [0.084, 0.0125], [0.101, 0.0125], [0.118, 0.0125], [0.127, 0.021], [0.143, 0.021], [R, 0.014], [R, -0.014], [0.143, -0.021], [0.127, -0.021], [0.12, -0.0125], [0.0001, -0.0125]]) prof.push(new Vector2(r, h));
  // Rand und Prägung blank (Tatzenkreuz mit Perlrand), der Grund dazwischen dunkel angelaufen, die Kante geriffelt
  const SEG = 24, rows = prof.length, DARK = [1.0, 1.15, 0.6, 0.58, 0.54, 0.58, 0.54, 0.75, 1.2, 1.12, 1.12, 1.2, 0.75, 0.58, 0.62], lathe = new LatheGeometry(prof.reverse(), SEG), lp = lathe.getAttribute('position');
  const ray = (i: number) => { const r = rows - 1 - (i % rows), a = (i / rows) | 0; return (a % 6 === 0 && r > 1 && r < 4) || ((a % 6 === 1 || a % 6 === 5) && r === 3) || (a % 2 === 1 && r === 5); };
  for (let i = 0; i < lp.count; i++) if (ray(i)) lp.setY(i, 0.0185);
  const coin = shade(lathe, (_x, _y, _z, i) => { const r = rows - 1 - (i % rows), a = (i / rows) | 0, k = ray(i) ? 1.15 : DARK[r] * (r === 9 || r === 10 ? (a % 2 ? 0.6 : 1.15) : 1), d = Math.min(1, k); return [k, k * (0.76 + 0.24 * d), k * (0.38 + 0.62 * d)]; }), parts: BufferGeometry[] = [], m = new Matrix4(), q = new Quaternion(), one = new Vector3(1, 1, 1);
  const put = (x: number, y: number, z: number, ax: number, az: number) => parts.push(coin.clone().applyMatrix4(m.compose(new Vector3(x, y, z), q.setFromEuler(new Euler(ax, rnd() * TAU, az)), one)));
  for (const [sx, sz, n] of [[-0.12, -0.05, 6], [0.15, -0.09, 4], [0.03, 0.15, 3]]) {
    let x = sx, z = sz;
    for (let i = 0; i < n; i++) { put(x, -0.2 + i * 0.043, z, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.1); x += (rnd() - 0.5) * 0.034; z += (rnd() - 0.5) * 0.034; }
  }
  put(0.27, -0.1, 0.1, 0.5, 1.05); put(-0.26, -0.13, 0.16, -0.7, 0.75); put(0.16, 0.02, 0.05, 0.42, -0.3); put(-0.02, -0.12, 0.29, 1.12, 0.1);
  return join(parts);
}

/** Proviantsack: bauchig, am Hals mit Tau zugebunden, oben offener Kragen mit Falten */
export function sackGeo(): BufferGeometry {
  const prof: Vector2[] = [];
  for (const [r, y] of [[0.0001, -0.27], [0.15, -0.268], [0.225, -0.23], [0.262, -0.15], [0.268, -0.05], [0.24, 0.05], [0.185, 0.13], [0.11, 0.185], [0.068, 0.212], [0.072, 0.235], [0.105, 0.28], [0.135, 0.325], [0.118, 0.318], [0.06, 0.26], [0.0001, 0.245]]) prof.push(new Vector2(r, y));
  const line = new SplineCurve(prof).getPoints(34); for (const v of line) v.x = Math.max(0.0001, v.x);
  const SEG = 54, body = new LatheGeometry(line, SEG), p = body.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    // Falten laufen vom Hals in den Bauch und verlieren sich, der Kragen wellt sich; der Boden sitzt breit und schief auf
    const neck = Math.exp(-(((y - 0.2) / 0.1) ** 2)), top = Math.max(0, y - 0.22) * 9;
    const f = 1 + neck * 0.17 * Math.sin(a * 9 + 0.6 * Math.sin(a * 2)) + top * 0.16 * Math.sin(a * 5 + 1) + 0.035 * Math.sin(a * 3 + y * 9);
    p.setXYZ(i, x * f + 0.02 * Math.sin(y * 8), y + top * 0.018 * Math.sin(a * 4), z * f * 0.94);
  }
  body.computeVertexNormals();
  // Faltentäler und Boden dunkler, am Hals staubt das Tuch heller
  shade(body, (x, y, z) => { const a = Math.atan2(z, x), neck = Math.exp(-(((y - 0.19) / 0.12) ** 2)), k = (0.62 + 0.38 * Math.min(1, (y + 0.3) / 0.22)) * (1 - 0.5 * neck * (0.5 - 0.5 * Math.sin(a * 9 + 0.6 * Math.sin(a * 2)))) * (0.94 + 0.06 * Math.sin(a * 23 + y * 71)); return [k, k * 0.97, k * 0.9]; });
  // Naht der Drehform: Normalen des ersten und letzten Rands gleichziehen
  const nn = body.getAttribute('normal'), rows = line.length;
  for (let r = 0; r < rows; r++) {
    const a = r, b = SEG * rows + r, v = new Vector3(nn.getX(a) + nn.getX(b), nn.getY(a) + nn.getY(b), nn.getZ(a) + nn.getZ(b)).normalize();
    nn.setXYZ(a, v.x, v.y, v.z); nn.setXYZ(b, v.x, v.y, v.z);
  }
  const rope = (y: number, r: number, tilt: number) => new TorusGeometry(r, 0.015, 7, 26).rotateX(Math.PI / 2 + tilt).translate(0.01, y, 0);
  const end = (a: number) => new CylinderGeometry(0.011, 0.014, 0.17, 7).translate(0, -0.075, 0).rotateZ(0.42).translate(0.09, 0.205, 0).rotateY(a);
  const tau = (g: BufferGeometry) => shade(g, (x, y, z) => { const k = 0.34 + 0.16 * Math.sin((Math.atan2(z, x) * 16 + y * 60)); return [k, k * 0.8, k * 0.55]; });
  return join([body, tau(rope(0.2, 0.082, 0.06)), tau(rope(0.226, 0.08, -0.07)), tau(end(0.5)), tau(end(0.95))]);
}

/** Brechzahl des Steins, Teilungen je Facettenkante */
const GEM_N = 1.9, GEM_SUB = 8;
/**
 * Edelstein im Brillantschliff: Tafel, Stern-, Haupt- und Rundistfacetten, Pavillon mit unteren Hälften. Was man in einem Brillanten sieht, ist nicht
 * seine Außenhaut, sondern das Spiegelkabinett dahinter: für jeden Punkt der Facetten läuft ein gebrochener Lichtstrahl durch den Stein (Totalreflexion an
 * den Innenflächen, bis er austritt), sein Himmel steht als Eckpunktfarbe. Ein Achtel wird gerechnet, der Rest gedreht.
 */
export function cutGemGeo(): BufferGeometry {
  const N = 8, P = (i: number, r: number, y: number) => { const t = (i / N) * TAU; return new Vector3(Math.cos(t) * r, y, Math.sin(t) * r); };
  const table = new Vector3(0, 0.17, 0), foot = new Vector3(0, -0.33, 0), a = new Vector3(), b = new Vector3();
  type Facet = { p: Vector3[]; n: Vector3; rim: boolean };
  const sector = (i: number): Facet[] => {
    const out: Facet[] = [], tri = (p: Vector3, q: Vector3, r: Vector3, rim = false) => {
      const n = a.copy(q).sub(p).cross(b.copy(r).sub(p)).normalize().clone(), aus = n.dot(p) + n.dot(q) + n.dot(r) >= 0;
      if (!aus) n.negate();
      out.push({ p: aus ? [p, q, r] : [p, r, q], n, rim });
    };
    const t0 = P(i, 0.19, 0.17), t1 = P(i + 1, 0.19, 0.17), k = P(i + 0.5, 0.262, 0.106), kp = P(i - 0.5, 0.262, 0.106), g0 = P(i, 0.316, 0.03), g1 = P(i + 1, 0.316, 0.03), gm = P(i + 0.5, 0.324, 0.03);
    const d0 = P(i, 0.316, 0.008), d1 = P(i + 1, 0.316, 0.008), dm = P(i + 0.5, 0.324, 0.008), pv = P(i + 0.5, 0.125, -0.19), pp = P(i - 0.5, 0.125, -0.19);
    tri(table, t0, t1); tri(t0, t1, k); tri(t0, k, g0); tri(t0, kp, g0); tri(k, g0, gm); tri(k, gm, g1);
    tri(g0, gm, dm, true); tri(g0, dm, d0, true); tri(gm, g1, d1, true); tri(gm, d1, dm, true);
    tri(d0, dm, pv); tri(dm, d1, pv); tri(d0, pv, pp); tri(pp, pv, foot);
    return out;
  };
  const walls: Facet[] = []; for (let i = 0; i < N; i++) for (const f of sector(i)) if (!walls.some((w) => w.n.dot(f.n) > 0.99999 && Math.abs(w.n.dot(w.p[0]) - f.n.dot(f.p[0])) < 1e-6)) walls.push(f);
  const dir = new Vector3(), at = new Vector3(), eye = new Vector3();
  const inside = (x: Vector3, f: Facet, az: number): number => {
    // Blick: schräg von oben auf die Facette (so liegt Beute am Boden); die Tafel sieht man steiler
    const flat = f.n.y > 0.9; eye.set(Math.cos(az), flat ? 1.5 : 0.75, Math.sin(az)).normalize().addScaledVector(x, -0.9).normalize();
    const c1 = Math.max(0.05, f.n.dot(eye)), e = 1 / GEM_N, c2 = Math.sqrt(1 - e * e * (1 - c1 * c1));
    dir.copy(eye).multiplyScalar(-e).addScaledVector(f.n, e * c1 - c2).normalize(); at.copy(x).addScaledVector(f.n, -1e-4);
    let gain = 1, sum = 0;
    for (let q = 0; q < 7; q++) {
      let best = 9, hit: Facet | null = null;
      for (const w of walls) { const d = w.n.dot(dir); if (d > 1e-5) { const t = (w.n.dot(w.p[0]) - w.n.dot(at)) / d; if (t < best) { best = t; hit = w; } } }
      if (!hit) break;
      at.addScaledVector(dir, Math.max(0, best)); gain *= Math.exp(-best * 1.1);
      const c = hit.n.dot(dir), sin2 = GEM_N * GEM_N * (1 - c * c);
      if (sin2 < 1) {
        // tritt aus: Himmel oben, dunkler Boden unten, dazwischen ein Kranz aus Lichtern in drei Höhen (achtfach, damit jedes Achtel gleich ist)
        const o = b.copy(dir).multiplyScalar(GEM_N).addScaledVector(hit.n, Math.sqrt(1 - sin2) - GEM_N * c), w = Math.atan2(o.z, o.x) * N;
        const lamp = (y: number, s: number, sh: number) => Math.exp(-(((o.y - y) / s) ** 2)) * (0.5 + 0.5 * Math.cos(w + sh)) ** 3;
        const sky = Math.max(0, Math.min(1, o.y * 1.3 + 0.2)); sum += gain * (0.03 + 0.45 * sky * sky + 2.8 * lamp(0.7, 0.2, 0) + 2.2 * lamp(0.25, 0.16, 3.1) + 1.3 * lamp(-0.3, 0.16, 0) + 1.6 * lamp(-0.72, 0.17, 3.1)); break;
      }
      dir.addScaledVector(hit.n, -2 * c);
    }
    return sum;
  };
  // Mittel aus sieben Strahlen um den Punkt: die Kanten der Spiegelbilder laufen weich statt gezackt durch das Netz
  const soft = (x: Vector3, f: Facet, az: number): number => {
    let l = inside(x.clone(), f, az) * 2;
    for (let e = 0; e < 3; e++) { l += inside(x.clone().lerp(f.p[e], 0.5 / GEM_SUB), f, az) + inside(x.clone().lerp(f.p[e].clone().add(f.p[(e + 1) % 3]).multiplyScalar(0.5), 0.5 / GEM_SUB), f, az); }
    return l / 8;
  };
  const pos: number[] = [], nor: number[] = [], lum: number[] = [], v = new Vector3(), K = GEM_SUB;
  for (const f of sector(0)) {
    // Spiel der Facetten: benachbarte Felder springen zwischen tief und gleißend (je Facette ein fester Ton, spiegelgleich im Achtel)
    const m = f.rim ? 1 : K, az = Math.PI / N, grid: { x: Vector3; l: number }[][] = [], ton = f.n.y > 0.9 ? 1 : 0.5 + 0.95 * Math.abs(Math.sin(f.n.y * 37 + 11 * Math.abs(Math.sin((Math.atan2(f.n.z, f.n.x) - az) * 4))));
    for (let r = 0; r <= m; r++) {
      grid.push([]);
      for (let c = 0; c <= r; c++) {
        // das Netz drängt zu den Kanten: dort liegt eine schmale, blanke Schliffkante
        const w0 = (1 - r / m) ** 1.7, w1 = ((r - c) / m) ** 1.7, w2 = (c / m) ** 1.7, ws = w0 + w1 + w2;
        v.copy(f.p[0]).multiplyScalar(w0 / ws).addScaledVector(f.p[1], w1 / ws).addScaledVector(f.p[2], w2 / ws);
        const kante = !f.rim && (r === m || c === 0 || c === r) ? 1 : 0;
        // Abtastpunkt etwas zur Mitte der Facette: genau auf der Kante träfe der Strahl zwei Wände zugleich
        const q = v.clone(), mid = a.copy(f.p[0]).add(f.p[1]).add(f.p[2]).multiplyScalar(1 / 3).clone();
        // Innenleuchten: unter der Rundiste sammelt sich das Licht, zur Spitze wird der Stein tief
        const glut = v.y < 0 ? 0.62 + 1.0 * Math.exp(-(((v.y + 0.085) / 0.07) ** 2)) : 1, tafel = f.n.y > 0.9 && r < m ? 0 : kante;
        // durch die Tafel sieht man die Unterseite als Stern aus acht hellen Pfeilen
        const rr = Math.hypot(v.x, v.z) / 0.17, stern = f.n.y > 0.9 ? (0.5 + 0.5 * Math.cos((Math.atan2(v.z, v.x) - az) * N * 2)) ** 2 * Math.exp(-(((rr - 0.52) / 0.26) ** 2)) * 0.75 + 0.5 * Math.exp(-((rr / 0.16) ** 2)) : 0;
        grid[r].push({ x: q, l: stern + (f.rim ? 0.5 : soft(q.clone().lerp(mid, 0.04), f, az) * glut * ton + 0.24 * tafel) });
      }
    }
    const put = (e: { x: Vector3; l: number }) => { pos.push(e.x.x, e.x.y, e.x.z); nor.push(f.n.x, f.n.y, f.n.z); lum.push(e.l); };
    for (let r = 0; r < m; r++) for (let c = 0; c <= r; c++) {
      put(grid[r][c]); put(grid[r + 1][c]); put(grid[r + 1][c + 1]);
      if (c < r) { put(grid[r][c]); put(grid[r + 1][c + 1]); put(grid[r][c + 1]); }
    }
  }
  const n = lum.length, G = { p: new Float32Array(n * N * 3), n: new Float32Array(n * N * 3), c: new Float32Array(n * N * 3) };
  for (let i = 0; i < N; i++) {
    const t = (i / N) * TAU, c = Math.cos(t), s = Math.sin(t);
    for (let k = 0; k < n; k++) {
      const o = (i * n + k) * 3, e = k * 3;
      for (const [src, dst] of [[pos, G.p], [nor, G.n]] as const) { dst[o] = src[e] * c - src[e + 2] * s; dst[o + 1] = src[e + 1]; dst[o + 2] = src[e] * s + src[e + 2] * c; }
      // gleißende Stellen kippen ins Weiße, dunkle bleiben satt in der Steinfarbe
      const l = Math.min(3.6, 0.065 + 1.75 * Math.max(0, lum[k] * 1.2) ** 1.9);
      // Feuer: der Schliff zerlegt das Licht, helle Felder kippen leicht ins Warme oder Kühle
      const h = Math.sin(pos[e + 1] * 46 + Math.atan2(pos[e + 2], pos[e]) * 9) * Math.min(1, l) * 0.34;
      G.c[o] = l * (1 + h); G.c[o + 1] = l * (1 - 0.25 * Math.abs(h)); G.c[o + 2] = l * (1 - h);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(G.p, 3)); g.setAttribute('normal', new BufferAttribute(G.n, 3)); g.setAttribute('color', new BufferAttribute(G.c, 3));
  g.computeBoundingSphere();
  return g;
}
