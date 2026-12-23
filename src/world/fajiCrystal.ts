// Update 6.0 (1.4) – Faji-Kristall: gewachsene Druse aus sechsseitigen Kristallen auf dunklem Muttergestein (Ruinen, Domplatz von Ankerglück).
// Jede Fläche ist ein feines Gitter mit gerundeter Kante und waagrechten Wachstumsstufen; das Innenleben (gebrochene Blickstrahlen, Schleier, Bruchebenen)
// steht gerechnet in den Eckpunktfarben, Sonne, Himmel und Fackellicht wandern über die Facetten. Kristall und Gestein sind Welt-Toon mit Eckpunktfarben (dasselbe Programm wie die Edelsteine
// der Galionsfiguren, nur andere Werte). Der Fuß steht bei y = −2 (Unterseite des Gesteins), die Hauptspitze bei rund +1,7.
import { BufferAttribute, BufferGeometry, Mesh, Vector3 } from 'three';
import { markShared } from '../render/dispose';
import { toon } from '../render/toon';

/** Fuß des Gesteins unter dem Ursprung (m) */
export const CRYSTAL_FOOT = 2;
/** Lage der Einzelkristalle: Fuß (x, y, z), Neigung nach außen, Drehwinkel, Länge, Halbmesser */
const STONES: readonly (readonly [number, number, number, number, number, number, number])[] = [
  [0, -1.75, 0, 0.05, 0.4, 3.45, 0.4], [0.27, -1.7, 0.16, 0.34, 1.0, 2.35, 0.27], [-0.3, -1.7, 0.1, 0.42, 4.7, 1.95, 0.24], [0.05, -1.7, -0.32, 0.38, 3.0, 2.2, 0.25],
  [-0.12, -1.7, 0.36, 0.55, 5.9, 1.45, 0.19], [0.42, -1.72, -0.14, 0.66, 1.9, 1.35, 0.17], [-0.36, -1.72, -0.26, 0.62, 4.0, 1.55, 0.18],
  [0.52, -1.72, 0.32, 0.8, 0.8, 0.92, 0.13], [-0.55, -1.74, 0.34, 0.85, 5.2, 0.86, 0.12], [-0.1, -1.72, -0.62, 0.82, 3.3, 0.95, 0.12], [0.2, -1.74, 0.62, 0.9, 0.2, 0.78, 0.11],
  [0.66, -1.78, -0.36, 0.95, 2.1, 0.62, 0.09], [-0.7, -1.8, -0.06, 1.0, 4.6, 0.6, 0.09], [0.44, -1.78, -0.62, 0.95, 2.6, 0.55, 0.08],
];
/** Feldgröße des Netzes quer und längs (m): fein genug, dass die gerechneten Spiegelbilder im Inneren als klare Felder lesbar bleiben */
const CELL_U = 0.042, CELL_V = 0.06;
/** Brechzahl, Verschluckung je Meter (Rot, Grün, Blau): dicke Säulen werden tief violett, dünne Spitzen klar und fliederfarben */
const ETA = 1.55, SWALLOW = [1.7, 4.2, 0.5] as const;

/** Werterauschen im Raum (fester Würfel aus 4 096 Werten) */
const LAT = (() => { let q = 4711; const a = new Float32Array(4096); for (let i = 0; i < 4096; i++) { q = (q * 16807) % 2147483647; a[i] = q / 2147483647; } return a; })();
const noise3 = (x: number, y: number, z: number): number => {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), c = w * w * (3 - 2 * w);
  const L = (p: number, q: number, r: number) => LAT[((i + p) & 15) | (((j + q) & 15) << 4) | (((k + r) & 15) << 8)];
  const e = (L(0, 0, 0) * (1 - a) + L(1, 0, 0) * a) * (1 - b) + (L(0, 1, 0) * (1 - a) + L(1, 1, 0) * a) * b, f = (L(0, 0, 1) * (1 - a) + L(1, 0, 1) * a) * (1 - b) + (L(0, 1, 1) * (1 - a) + L(1, 1, 1) * a) * b;
  return e * (1 - c) + f * c;
};

/** Ein Kristall als Körper: Ebenen (Normale nach außen, Abstand), Bruchebenen im Inneren, Achse */
interface Prism { plane: number[]; crack: number[]; up: Vector3; foot: Vector3; len: number; r: number; from: number; to: number }
interface CrystalNet { geo: BufferGeometry; prisms: Prism[]; edge: Float32Array }

/** Netz der Druse: jede Fläche ist ein feines Gitter mit schmaler, gerundeter Kante; `bakeSteps` rechnet danach das Innenleben in die Eckpunktfarben */
function crystalNet(): CrystalNet {
  const pos: number[] = [], nor: number[] = [], edge: number[] = [], idx: number[] = [], prisms: Prism[] = [];
  let s = 97;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const e = new Vector3(), v = new Vector3(), m = new Vector3();
  const faceN = (a: Vector3, b: Vector3, c: Vector3) => new Vector3().copy(b).sub(a).cross(e.copy(c).sub(a)).normalize();
  /** Teilung 0 … 1 mit schmalem Rand (`rim` als Anteil) an beiden Enden */
  const cuts = (n: number, rim: number) => { const o = [0, rim]; for (let q = 1; q < n; q++) o.push(rim + ((1 - 2 * rim) * q) / n); o.push(1 - rim, 1); return o; };
  for (const [x, y, z, tilt, turn, len, r] of STONES) {
    // Rahmen: Achse des Kristalls, zwei Querachsen
    const up = new Vector3(Math.sin(turn) * Math.sin(tilt), Math.cos(tilt), Math.cos(turn) * Math.sin(tilt));
    const u = new Vector3(Math.cos(turn), 0, -Math.sin(turn)), w = new Vector3().crossVectors(u, up), foot = new Vector3(x, y, z), from = pos.length / 3;
    // ungleich breite Seiten, schiefe Spitze, jede Kante endet auf eigener Höhe (gewachsen, nicht gedrechselt)
    const ang: number[] = [], rad: number[] = [], sh: number[] = [];
    for (let i = 0; i < 6; i++) { ang.push((i + (rnd() - 0.5) * 0.46) / 6 * Math.PI * 2); rad.push(r * (0.84 + 0.3 * rnd())); sh.push(len * (0.66 + 0.17 * rnd())); }
    const at = (i: number, h: number, k: number) => new Vector3().copy(foot).addScaledVector(up, h).addScaledVector(u, Math.cos(ang[i % 6]) * rad[i % 6] * k).addScaledVector(w, Math.sin(ang[i % 6]) * rad[i % 6] * k);
    const tip = new Vector3().copy(foot).addScaledVector(up, len).addScaledVector(u, (rnd() - 0.5) * r * 0.8).addScaledVector(w, (rnd() - 0.5) * r * 0.8);
    const B: Vector3[] = [], T: Vector3[] = [], NS: Vector3[] = [], NT: Vector3[] = [];
    for (let i = 0; i < 6; i++) { B.push(at(i, 0, 0.92)); T.push(at(i, sh[i], 1)); }
    for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; NS.push(faceN(B[j], B[i], T[i])); NT.push(faceN(T[j], T[i], tip)); }
    const plane: number[] = [], add = (n: Vector3, p: Vector3) => { plane.push(n.x, n.y, n.z, n.dot(p)); };
    for (let i = 0; i < 6; i++) { add(NS[i], T[i]); add(NT[i], tip); }
    add(new Vector3().copy(up).negate(), foot);
    const crack: number[] = [];
    for (let q = 0; q < 3; q++) { const n = new Vector3().copy(up).multiplyScalar(0.35 + 0.5 * rnd()).addScaledVector(u, rnd() * 2 - 1).addScaledVector(w, rnd() * 2 - 1).normalize(); crack.push(n.x, n.y, n.z, n.dot(v.copy(foot).addScaledVector(up, len * (0.3 + 0.2 * q + 0.12 * rnd())))); }
    /** Gitter einer Fläche: `P(a, b)` Ort, Normale an den Rändern zur Nachbarfläche hin gerundet, waagrechte Wachstumsstufen kippen sie leicht */
    const face = (cu: number[], cv: number[], P: (a: number, b: number, o: Vector3) => Vector3, n: Vector3, left: Vector3, right: Vector3, low: Vector3 | null, high: Vector3, steps: number, seed: number) => {
      const o = pos.length / 3, W = cu.length;
      for (let b = 0; b < cv.length; b++) for (let a = 0; a < W; a++) {
        P(cu[a], cv[b], v); m.copy(n);
        const step = steps ? (noise3(seed, cv[b] * steps, 3.5) - 0.5) * 0.17 : 0;
        m.addScaledVector(up, step);
        let k = 0;
        if (a === 0) { m.add(left); k = 1; } if (a === W - 1) { m.add(right); k = 1; } if (b === 0 && low) { m.add(low); k = 1; } if (b === cv.length - 1) { m.add(high); k = 1; }
        m.normalize(); pos.push(v.x, v.y, v.z); nor.push(m.x, m.y, m.z); edge.push(k);
      }
      for (let b = 0; b < cv.length - 1; b++) for (let a = 0; a < W - 1; a++) { const p = o + b * W + a; idx.push(p + 1, p, p + W, p + 1, p + W, p + W + 1); }
    };
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6, l = (i + 5) % 6, wide = B[i].distanceTo(B[j]), rim = Math.min(0.16, 0.011 / wide), high = (sh[i] + sh[j]) / 2;
      const cu = cuts(Math.max(3, Math.round(wide / CELL_U)), rim), a0 = new Vector3(), a1 = new Vector3();
      const cv = cuts(Math.max(5, Math.round(high / CELL_V)), 0.012 / high);
      face(cu, cv, (a, b, o) => o.copy(a0.copy(B[i]).lerp(B[j], a)).lerp(a1.copy(T[i]).lerp(T[j], a), b), NS[i], NS[l], NS[j], null, NT[i], high * 9, i * 7.3 + r * 40);
      const slope = tip.distanceTo(a0.copy(T[i]).lerp(T[j], 0.5));
      face(cu, cuts(Math.max(3, Math.round(slope / CELL_V)), Math.min(0.1, 0.014 / slope)), (a, b, o) => o.copy(a0.copy(T[i]).lerp(T[j], a)).lerp(tip, b), NT[i], NT[l], NT[j], NS[i], up, 0, 0);
    }
    prisms.push({ plane, crack, up, foot, len, r, from, to: pos.length / 3 });
  }
  const n = pos.length / 3, geo = new BufferGeometry(), col = new Float32Array(n * 3);
  // Grundton, bis das Innenleben gerechnet ist: unten fast schwarzes Violett, oben klares Flieder
  for (const c of prisms) for (let i = c.from; i < c.to; i++) { const h = Math.max(0, Math.min(1, v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).sub(c.foot).dot(c.up) / c.len)), k = 0.7 + 0.35 * edge[i]; col[i * 3] = (0.09 + 0.5 * h * h) * k; col[i * 3 + 1] = (0.025 + 0.25 * h * h) * k; col[i * 3 + 2] = (0.2 + 0.75 * h * h) * k; }
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); geo.setAttribute('color', new BufferAttribute(col, 3));
  geo.setIndex(n > 65535 ? new BufferAttribute(new Uint32Array(idx), 1) : new BufferAttribute(new Uint16Array(idx), 1));
  geo.computeBoundingSphere();
  return { geo, prisms, edge: new Float32Array(edge) };
}

/**
 * Innenleben: von jedem Eckpunkt läuft ein gebrochener Blickstrahl durch den Kristall, spiegelt sich an den Wänden, sammelt Schleier, trübe Wurzel und
 * Bruchebenen ein und tritt in Himmel, Kimm oder dunklen Boden aus. So sieht man hintere Kanten und Fahnen durch die Flächen statt einer glatten Farbe.
 */
function* bakeSteps(net: CrystalNet, out: Float32Array): Generator<void> {
  const P = net.geo.getAttribute('position').array as Float32Array, N = net.geo.getAttribute('normal').array as Float32Array;
  const x = [0, 0, 0], d = [0, 0, 0], sum = [0, 0, 0], tr = [0, 0, 0];
  let done = 0;
  for (const c of net.prisms) {
    const { plane, crack, up, foot, len, r } = c, planes = plane.length / 4;
    for (let i = c.from; i < c.to; i++) {
      if (++done % 24 === 0) yield;
      const o = i * 3, nx = N[o], ny = N[o + 1], nz = N[o + 2], hor = Math.hypot(nx, nz) || 1;
      sum[0] = sum[1] = sum[2] = 0;
      for (let q = 0; q < 2; q++) {
        // Blick waagrecht auf die Fläche, je Strahl ein wenig von der Seite: die Spiegelbilder laufen weich statt gezackt durch das Netz
        const az = Math.atan2(nz / hor, nx / hor) + (q ? 0.13 : -0.13), ex = Math.cos(az) * 0.97, ez = Math.sin(az) * 0.97, ey = 0.2;
        const c1 = Math.max(0.08, nx * ex + ny * ey + nz * ez), k = 1 / ETA, c2 = Math.sqrt(1 - k * k * (1 - c1 * c1));
        for (let a = 0; a < 3; a++) { const nn = N[o + a]; d[a] = -k * (a === 0 ? ex : a === 1 ? ey : ez) + (k * c1 - c2) * nn; x[a] = P[o + a] - nn * 2e-3; }
        const l0 = Math.hypot(d[0], d[1], d[2]); d[0] /= l0; d[1] /= l0; d[2] /= l0;
        tr[0] = tr[1] = tr[2] = 0.5;
        for (let b = 0; b < 5; b++) {
          let best = 9, hit = -1;
          for (let p = 0; p < planes; p++) { const g = p * 4, dn = plane[g] * d[0] + plane[g + 1] * d[1] + plane[g + 2] * d[2]; if (dn > 1e-5) { const t = (plane[g + 3] - plane[g] * x[0] - plane[g + 1] * x[1] - plane[g + 2] * x[2]) / dn; if (t < best) { best = t; hit = p; } } }
          if (hit < 0) break;
          best = Math.max(0, best);
          // Schleier: feine Fahnen entlang der Achse, zur Wurzel hin milchig trüb
          for (let t = 0.17; t < 1; t += 0.33) {
            const X = x[0] + d[0] * best * t, Y = x[1] + d[1] * best * t, Z = x[2] + d[2] * best * t, h = ((X - foot.x) * up.x + (Y - foot.y) * up.y + (Z - foot.z) * up.z) / len;
            const f = noise3(X * 7 + 3, Y * 1.9, Z * 7 + 7) * 0.65 + noise3(X * 17, Y * 4 + 5, Z * 17) * 0.35, veil = Math.max(0, f - 0.52) * 8 * (0.35 + 0.65 * h) + Math.max(0, 0.32 - h) * 1.1, a = (veil * best) / 3;
            sum[0] += tr[0] * a * 0.52; sum[1] += tr[1] * a * 0.4; sum[2] += tr[2] * a * 0.95;
          }
          // Bruchebenen blitzen dort auf, wo der Strahl sie quert
          for (let g = 0; g < crack.length; g += 4) {
            const dn = crack[g] * d[0] + crack[g + 1] * d[1] + crack[g + 2] * d[2], t = (crack[g + 3] - crack[g] * x[0] - crack[g + 1] * x[1] - crack[g + 2] * x[2]) / (Math.abs(dn) < 1e-4 ? 1e-4 : dn);
            if (t > 0 && t < best) { const n = noise3((x[0] + d[0] * t) * 4.2 + g, (x[1] + d[1] * t) * 4.2, (x[2] + d[2] * t) * 4.2), m = Math.max(0, Math.min(1, (n - 0.48) * 2.6)), k = m * m * (3 - 2 * m) * 0.5; sum[0] += tr[0] * k * 0.8; sum[1] += tr[1] * k * 0.55; sum[2] += tr[2] * k; }
          }
          for (let a = 0; a < 3; a++) { tr[a] *= Math.exp(-best * SWALLOW[a]); x[a] += d[a] * best; }
          const g = hit * 4, dn = plane[g] * d[0] + plane[g + 1] * d[1] + plane[g + 2] * d[2], sin2 = ETA * ETA * (1 - dn * dn);
          if (sin2 < 1) {
            // Austritt: heller Himmel, Lichtsaum über der Kimm, dunkler Boden; dazu zwei Lichtfenster
            const kk = Math.sqrt(1 - sin2) - ETA * dn, oy = d[1] * ETA + plane[g + 1] * kk, oz = Math.atan2(d[2] * ETA + plane[g + 2] * kk, d[0] * ETA + plane[g] * kk);
            const sky = Math.max(0, Math.min(1, oy * 1.7 + 0.35)), kimm = Math.exp(-(((oy - 0.06) / 0.13) ** 2)), sun = Math.max(0, Math.cos(oz * 3 + r * 20)) ** 4 * Math.max(0, 1 - Math.abs(oy - 0.4) * 2);
            sum[0] += tr[0] * (0.1 + 0.62 * sky + 0.6 * kimm + 1.5 * sun); sum[1] += tr[1] * (0.07 + 0.72 * sky + 0.55 * kimm + 1.4 * sun); sum[2] += tr[2] * (0.16 + 0.95 * sky + 0.55 * kimm + 1.3 * sun);
            break;
          }
          for (let a = 0; a < 3; a++) d[a] -= 2 * dn * plane[g + a];
        }
      }
      const kante = net.edge[i] * 0.16, h = Math.max(0, Math.min(1, ((P[o] - foot.x) * up.x + (P[o + 1] - foot.y) * up.y + (P[o + 2] - foot.z) * up.z) / len)), deep = 0.24 + 0.88 * h ** 0.9;
      // dicht über dem Gestein bleibt es dunkel; helle Felder dürfen bis knapp über Weiß
      out[o] = Math.min(1.15, 0.028 + sum[0] * deep * 1.15 + kante * 0.8); out[o + 1] = Math.min(1.05, 0.01 + sum[1] * deep * 1.15 + kante * 0.62); out[o + 2] = Math.min(1.3, 0.062 + sum[2] * deep * 1.25 + kante);
    }
  }
}

/** fertiges Netz am Stück (Tests); im Spiel rechnet `bakeCrystal` das Innenleben nach dem Hauptmenü in Scheiben */
export function crystalGeometry(): BufferGeometry { const n = crystalNet(); for (const _ of bakeSteps(n, n.geo.getAttribute('color').array as Float32Array)); return n.geo; }

/** Muttergestein: aufgebrochener Basaltbuckel aus verkanteten Schollen, aus dem die Kristalle wachsen; in den Fugen schimmert ihr Licht */
export function crystalRockGeometry(): BufferGeometry {
  const A = 132, R = 34, V = (A * R) + 1, pos = new Float32Array(V * 3), col = new Float32Array(V * 3), idx: number[] = [];
  const hash = (i: number, j: number, k: number) => LAT[((i * 73 + j * 179 + k * 283) % 4096 + 4096) % 4096];
  /** Scholle an (x, z): Höhe und Neigung ihrer Platte, Abstand zur nächsten Fuge */
  const plate = (x: number, z: number, f: number, k: number): [number, number, number] => {
    const X = x * f + k * 9.7, Z = z * f + k * 4.1, I = Math.floor(X), J = Math.floor(Z); let d1 = 9, d2 = 9, h = 0, tone = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = I + i, b = J + j, px = a + 0.15 + 0.7 * hash(a, b, k), pz = b + 0.15 + 0.7 * hash(a, b, k + 1), dx = X - px, dz = Z - pz, d = dx * dx + dz * dz;
      if (d < d1) { d2 = d1; d1 = d; h = hash(a, b, k + 2) - 0.5 + dx * (hash(a, b, k + 3) - 0.5) * 1.5 + dz * (hash(a, b, k + 4) - 0.5) * 1.5; tone = hash(a, b, k + 5); } else if (d < d2) d2 = d;
    }
    return [h, Math.sqrt(d2) - Math.sqrt(d1), tone];
  };
  for (let r = 0; r <= R; r++) for (let a = 0; a < (r ? A : 1); a++) {
    const t = (a / A) * Math.PI * 2, q = r / R, cx = Math.cos(t), cz = Math.sin(t), o = (r ? (r - 1) * A + a + 1 : 0) * 3;
    const lobe = 0.93 + 0.13 * (noise3(cx * 1.7 + 5, 2.5, cz * 1.7 + 5) - 0.3), rad = lobe * q ** 0.8, x = cx * rad, z = cz * rad;
    const [h1, e1, t1] = plate(x, z, 3.1, 1), [h2, e2, t2] = plate(x, z, 8.5, 7), rand = Math.sin(Math.PI * Math.min(1, q * 1.02)) * 0.5 + 0.5 * (1 - q);
    const fuge = Math.max(0, 1 - e1 / 0.16), riss = Math.max(0, 1 - e2 / 0.12), H1 = h1 * Math.min(1, e1 / 0.36), H2 = h2 * Math.min(1, e2 / 0.4);
    const y = r === R ? -CRYSTAL_FOOT - 0.12 : -CRYSTAL_FOOT + 0.47 * (1 - q ** 2.4) ** 0.9 + (H1 * 0.2 + H2 * 0.055 - fuge * 0.05 - riss * 0.014) * rand;
    // Schollen stoßen am Rand unterschiedlich weit vor
    const out = 1 + (H1 * 0.06 + H2 * 0.015 - fuge * 0.015) * q;
    pos[o] = x * out; pos[o + 1] = y; pos[o + 2] = z * out;
    const k = (0.5 + 0.38 * t1 + 0.24 * t2) * (1 - 0.6 * fuge) * (1 - 0.35 * riss), glut = fuge * fuge * Math.max(0, 0.9 - q) * 0.8;
    col[o] = 0.15 * k + 0.32 * glut; col[o + 1] = 0.14 * k + 0.07 * glut; col[o + 2] = 0.165 * k + 0.75 * glut;
  }
  for (let a = 0; a < A; a++) { const b = (a + 1) % A; idx.push(0, 1 + b, 1 + a); for (let r = 1; r < R; r++) { const i0 = (r - 1) * A + a + 1, i1 = (r - 1) * A + b + 1; idx.push(i0, i1 + A, i0 + A, i0, i1, i1 + A); } }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('color', new BufferAttribute(col, 3)); g.setIndex(new BufferAttribute(new Uint16Array(idx), 1));
  g.computeVertexNormals(); g.computeBoundingSphere();
  // schmale Fugen: die Normale der Krone neigt sich leicht nach oben, sonst kippt sie an steilen Fugenwänden durch
  const N = g.getAttribute('normal') as BufferAttribute, v = new Vector3();
  for (let i = 0; i < V - A; i++) { v.fromBufferAttribute(N, i); v.y += 0.34; v.normalize(); N.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

let net: CrystalNet | null = null, rock: BufferGeometry | null = null, baking: Promise<void> | null = null;
/** Innenleben in Scheiben von wenigen Millisekunden rechnen, dann einmal hochladen (ruft das Laden der Effekt-Netze auf) */
export function bakeCrystal(slice = 4): Promise<void> {
  return (baking ??= (async () => {
    net ??= crystalNet(); markShared(net.geo);
    const at = net.geo.getAttribute('color') as BufferAttribute, next = new Float32Array(at.array.length), it = bakeSteps(net, next);
    for (let done = false; !done;) {
      const end = performance.now() + slice;
      while (!(done = !!it.next().done) && performance.now() < end);
      if (!done) await new Promise((r) => setTimeout(r, 0));
    }
    at.array.set(next); at.needsUpdate = true;
  })());
}
/** Faji-Kristall mit Gestein, Fuß bei y = −`CRYSTAL_FOOT` */
export function fajiCrystal(): Mesh {
  net ??= crystalNet(); markShared(net.geo); rock ??= markShared(crystalRockGeometry());
  const m = new Mesh(net.geo, toon({ color: '#ffffff', vertexColors: true, metalness: 0, roughness: 0.08, emissive: '#12053A', rim: 1.1 }));
  m.name = 'fajiKristall';
  const base = new Mesh(rock, toon({ color: '#ffffff', vertexColors: true, metalness: 0, roughness: 0.86, emissive: '#05020C', forge: 'fels_basalt', forgeScale: 1.1 }));
  base.name = 'fajiKristall:gestein';
  m.userData.noOutline = base.userData.noOutline = true;
  m.castShadow = base.castShadow = true; m.receiveShadow = base.receiveShadow = true;
  m.add(base);
  return m;
}
