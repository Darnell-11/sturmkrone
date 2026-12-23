// 6.0 – Stoffgitter langer Kleider (Robe, Kapitänsumhang …), rein: ohne three.js, ohne Zufall, nichts Neues je Bild.
//
// Ein Rock, der nur an Oberschenkeln und Hüfte hängt, kann der Wade nicht ausweichen: im Gang stach das hintere Bein durch den Stoff, der
// zurückschwingende Arm durch den Umhang. Hier trägt ein Gitter aus Zusatzknochen den hängenden Stoff. Jede Bahn hängt Reihe für Reihe unter der
// vorigen (Schwerkraft, etwas Eigenform), hinkt der Bewegung nach und liegt immer AUSSEN auf Beinen und Armen: jedes Glied ist eine Reihe von Kugeln,
// die den Stoff in der festen Auswärtsrichtung der Bahn vor sich herschieben – mit 45°-Flanken, wie ein Tuch über einem Knie. Weil nur in dieser
// einen Richtung geschoben wird, kann nichts durchtunneln und nichts auf die falsche Seite geraten.
// Der Bezugsraum ist der Elternknoten der Hero-Netze (Meter der Grundfigur, +Y oben, Datei-Achsen: die Figur schaut nach −Z).

/** Gitter eines Kleids (`tools/gear600/cloth_grid.mjs`, Feld `grid` der Flicken-Datei) */
export interface ClothGridData {
  /** Mitte, um die die Bahnen stehen (x, z in 0,1 mm) */
  axis: [number, number];
  /** Winkel der Bahnen (Grad, 0 = vorn, 90 = linke Körperseite, aufsteigend, einmal rundum) und Höhen der Reihen (0,1 mm, von oben nach unten); Knoten = Reihe · Bahnen + Bahn */
  phi: number[]; ys: number[];
  /** So viele obere Reihen sind rundum geschlossen (über dem Schlitz) */
  closed: number;
  /** Übergang nach oben: ab dieser Höhe (0,1 mm) gelten wieder allein die Gewichte des Kleids */
  band: number;
  /** Ruhelage je Knoten (0,1 mm), Auswärtsrichtung je Knoten (x, z in 1/1000), Freiraum in der Ruhelage (0,1 mm) */
  rest: number[]; out: number[]; free: number[];
  /** Knochen, an denen die oberste Reihe hängt, und ihre Anteile je Bahn (1/255) */
  anchor: string[]; aw: number[];
  /** Knochen, dessen Drehung die Eigenform mitnimmt */
  frame: string;
  /** Kugeln der Glieder: Knochen-Nummer in `limbs`, Mitte (0,1 mm), Halbmesser (0,1 mm) */
  limbs: string[]; balls: number[];
  /** Eigenform je Reihe (0 = hängt senkrecht … 1 = dreht starr mit), Tempo je Reihe (1/s) */
  stiff: number[]; rate: number[];
  /** So weit darf die oberste Reihe einem Arm nach außen ausweichen (0,1 mm; fehlt = sie sitzt fest) */
  give?: number;
}

/** Dämpfung, Anteil der Eigenbewegung der Figur, größter Nachlauf je Schritt (m), Dehnung, Wind (m je m/s), größter Ausschlag (m), Flanke rundum, längster Schritt (s) */
export const CLOTH = { damp: 0.82, drag: 0.12, dragMax: 0.007, stretch: 1.04, wind: 0.01, reach: 0.62, flank: 0.75, dtMax: 1 / 30 } as const;

/** Plätze und Anteile des Stoffgitters für einen Punkt des Kleids: bis zu vier Knoten; `n` = Anzahl, `k` = Anteil des Gitters (1 = ganz) */
export interface GridPick { j: Int32Array; w: Float64Array; n: number; k: number }
export const gridPick = (): GridPick => ({ j: new Int32Array(4), w: new Float64Array(4), n: 0, k: 0 });
/** Winkel neben der Vorderkante, bis zu dem der Stoff noch ganz bzw. gar nicht mehr am Gitter hängt (Grad) */
const OPEN_GAP = [6, 16] as const;
export function pickNodes(d: ClothGridData, x: number, y: number, z: number, o: GridPick): GridPick {
  const C = d.phi.length, R = d.ys.length, top = d.ys[0] / 1e4, band = d.band / 1e4;
  o.n = 0; o.k = y >= band ? 0 : y <= top ? 1 : 1 - (y - top) / (band - top);
  if (o.k <= 0) return o;
  o.k = o.k * o.k * (3 - 2 * o.k);
  let r = 0; while (r < R - 2 && y < d.ys[r + 1] / 1e4) r++;
  const v = Math.min(1, Math.max(0, (d.ys[r] / 1e4 - y) / ((d.ys[r] - d.ys[r + 1]) / 1e4)));
  const deg = (Math.atan2(d.axis[0] / 1e4 - x, d.axis[1] / 1e4 - z) * 180) / Math.PI, a = d.phi[0] + ((((deg - d.phi[0]) % 360) + 360) % 360);
  let c0 = 0, c1 = 0, u = 0;
  if (a >= d.phi[C - 1]) {
    // vorn zwischen letzter und erster Bahn: über dem Schlitz geschlossen, darunter hängt jeder Punkt an seiner Seite
    const t = (a - d.phi[C - 1]) / (d.phi[0] + 360 - d.phi[C - 1]);
    c0 = C - 1; c1 = 0; u = r + (v > 0.5 ? 1 : 0) < d.closed ? t : t < 0.5 ? 0 : 1;
    // offenes Kleid: was weiter als ein paar Grad in der Öffnung liegt (Weste, Halsschließe), gehört nicht zum hängenden Stoff
    if (!d.closed) { const far = Math.min(a - d.phi[C - 1], d.phi[0] + 360 - a); o.k *= Math.min(1, Math.max(0, (OPEN_GAP[1] - far) / (OPEN_GAP[1] - OPEN_GAP[0]))); if (o.k <= 0) return o; }
  } else { while (c0 < C - 2 && a > d.phi[c0 + 1]) c0++; c1 = c0 + 1; u = (a - d.phi[c0]) / (d.phi[c1] - d.phi[c0]); }
  const put = (j: number, w: number) => { if (w > 1e-4) { o.j[o.n] = j; o.w[o.n++] = w; } };
  put(r * C + c0, (1 - u) * (1 - v)); put(r * C + c1, u * (1 - v)); put((r + 1) * C + c0, (1 - u) * v); put((r + 1) * C + c1, u * v);
  return o;
}

/** Umhang über einem Rock: Halbmesser je Knoten des Rocks (m), Bogen um den Rücken, in dem er zählt (Grad), erste Reihe (darüber reichen die Kugeln des Körpers) */
const OVER = { r: 0.08, arc: 105, from: 2 } as const;
const NONE = new Uint16Array(0);

/** 3×4-Matrizen spaltenweise (12 Zahlen): x-, y-, z-Achse, Ort */
export type Mat12 = Float64Array;

/**
 * Zustand eines Kleids an einer Figur. `limbM`, `anchorM`, `frameM`: Haut-Matrizen (Lage jetzt × Bind-Umkehr) der Knochen, vom Aufrufer gefüllt.
 * `node`: Ergebnis je Knoten (Haut-Matrix, 12 Zahlen).
 */
export class ClothSolver {
  readonly d: ClothGridData;
  readonly count: number; readonly cols: number; readonly rows: number;
  readonly limbM: Mat12; readonly anchorM: Mat12; readonly frameM: Mat12 = new Float64Array(12);
  readonly node: Float64Array;
  /** Wind im Bezugsraum (m/s) */
  windX = 0; windZ = 0;
  /** Lage je Knoten (m) */
  readonly P: Float64Array;
  private readonly V: Float64Array;
  private readonly rest: Float64Array; private readonly out: Float64Array; private readonly free: Float64Array;
  private readonly len: Float64Array; private readonly side: Float64Array; private readonly F0: Float64Array;
  private S: Float64Array; private readonly local: Float64Array; private rad: Float64Array; private readonly bone: Uint8Array;
  /** Kleid darunter (Rock unter dem Umhang) und seine Knoten, die als Kugeln zählen */
  private under: ClothSolver | null = null; private guests: Uint16Array = NONE;
  private readonly N: Float64Array; private readonly E: Float64Array; private readonly half: Float64Array;
  private fresh = true;
  /** Laufrichtung der Hüfte (Gierwinkel als Richtung), hält beim Überschlag die letzte */
  private fx = 0; private fz = 1;

  constructor(d: ClothGridData) {
    const C = d.phi.length, n = C * d.ys.length, m = d.balls.length / 5;
    this.d = d; this.cols = C; this.rows = d.ys.length; this.count = n;
    this.P = new Float64Array(n * 3); this.V = new Float64Array(n * 3); this.node = new Float64Array(n * 12); this.N = new Float64Array(n * 2); this.E = new Float64Array(C); this.half = new Float64Array(n);
    this.rest = Float64Array.from(d.rest, (x) => x / 1e4); this.out = Float64Array.from(d.out, (x) => x / 1e3); this.free = Float64Array.from(d.free, (x) => x / 1e4);
    this.len = new Float64Array(n); this.side = new Float64Array(n); this.F0 = new Float64Array(n * 9);
    this.S = new Float64Array(m * 3); this.local = new Float64Array(m * 3); this.rad = new Float64Array(m); this.bone = new Uint8Array(m);
    for (let i = 0; i < m; i++) { this.bone[i] = d.balls[i * 5]; for (let c = 0; c < 3; c++) this.local[i * 3 + c] = d.balls[i * 5 + 1 + c] / 1e4; this.rad[i] = d.balls[i * 5 + 4] / 1e4; }
    this.limbM = new Float64Array(d.limbs.length * 12); this.anchorM = new Float64Array(d.anchor.length * 12);
    const R = this.rest, gap = (a: number, b: number) => Math.hypot(R[a * 3] - R[b * 3], R[a * 3 + 1] - R[b * 3 + 1], R[a * 3 + 2] - R[b * 3 + 2]);
    // Gliedlänge zur Reihe darüber, Abstand zur nächsten Bahn
    for (let i = 0; i < n; i++) { if (i >= C) this.len[i] = gap(i, i - C); this.side[i] = gap(i, i % C < C - 1 ? i + 1 : i - C + 1); }
    for (let i = 0; i < n; i++) this.frameAt(R, i, this.F0, i * 9);
    this.restHalf();
  }

  /** Dieses Kleid liegt über `other` (Umhang über Mantel oder Robe): dessen hängende Knoten schieben wie Glieder; `other` zuerst rechnen */
  over(other: ClothSolver) {
    const g: number[] = [], K = other.cols, at = (c: number) => Math.abs(180 - other.d.phi[c]) < OVER.arc;
    // Knoten des Rocks und die Mitten zwischen zwei Bahnen (Paare; am Knoten selbst zweimal derselbe)
    for (let i = K * OVER.from; i < other.count; i++) { const c = i % K; if (!at(c)) continue; g.push(i, i); if (c < K - 1 && at(c + 1)) g.push(i, i + 1); }
    const m = this.bone.length, S = new Float64Array(m * 3 + g.length * 1.5), rad = new Float64Array(m + g.length / 2).fill(OVER.r);
    S.set(this.S.subarray(0, m * 3)); rad.set(this.rad.subarray(0, m));
    this.S = S; this.rad = rad; this.under = other; this.guests = Uint16Array.from(g); this.fresh = true;
  }

  /** Nächster Schritt ohne Nachschwingen (umgezogen, Zeitsprung) */
  reset() { this.fresh = true; }

  /**
   * Eigenbewegung der Figur seit dem letzten Schritt: `D` bildet Orte von damals auf heute ab (im Bezugsraum) – der Stoff bleibt ein Stück zurück.
   * Große Sprünge (Teleport) zählen nicht.
   */
  shift(D: Mat12) {
    const k = CLOTH.drag, P = this.P, C = this.cols;
    if (this.fresh || Math.hypot(D[9], D[10], D[11]) > 0.6) return;
    for (let i = C; i < this.count; i++) {
      const a = i * 3, x = P[a], y = P[a + 1], z = P[a + 2], w = k * Math.min(1, Math.floor(i / C) / 3);
      let dx = (D[0] * x + D[3] * y + D[6] * z + D[9] - x) * w, dz = (D[2] * x + D[5] * y + D[8] * z + D[11] - z) * w;
      const l = Math.hypot(dx, dz);
      if (l > CLOTH.dragMax) { dx *= CLOTH.dragMax / l; dz *= CLOTH.dragMax / l; }
      P[a] += dx; P[a + 2] += dz;
    }
  }

  step(dt: number) {
    const d = this.d, C = this.cols, n = this.count, P = this.P, V = this.V, R = this.rest, A = this.anchorM, na = d.anchor.length, F = this.frameM, N = this.N, E = this.E, W = this.windX * CLOTH.wind, Q = this.windZ * CLOTH.wind;
    const snap = this.fresh || !(dt > 0) || dt > 0.25, h = Math.min(CLOTH.dtMax, Math.max(1e-4, dt));
    this.fresh = false;
    // liegt oder überschlägt sich die Figur, folgt der Stoff starr der Hüfte (hängen und ausweichen gibt es nur aufrecht)
    const calm = Math.min(1, Math.max(0, (F[4] - 0.3) / 0.35));
    // Kugeln der Glieder
    const S = this.S, L = this.limbM;
    for (let i = 0; i < this.bone.length; i++) {
      const b = this.bone[i] * 12, a = i * 3, x = this.local[a], y = this.local[a + 1], z = this.local[a + 2];
      for (let c = 0; c < 3; c++) S[a + c] = L[b + c] * x + L[b + 3 + c] * y + L[b + 6 + c] * z + L[b + 9 + c];
    }
    if (this.under) { const G = this.guests, Q = this.under.P, m = this.bone.length * 3; for (let i = 0; i < G.length; i += 2) { const a = m + i * 1.5, b = G[i] * 3, e = G[i + 1] * 3; for (let c = 0; c < 3; c++) S[a + c] = (Q[b + c] + Q[e + c]) / 2; } }
    // Gierwinkel des Bezugsknochens: die Auswärtsrichtungen drehen nur um die Hochachse mit
    let fx = this.fx, fz = this.fz; { const l = Math.hypot(F[6], F[8]); if (l > 0.35) { this.fx = fx = F[6] / l; this.fz = fz = F[8] / l; } }
    for (let i = 0; i < n; i++) { const x = this.out[i * 2], z = this.out[i * 2 + 1]; N[i * 2] = x * fz + z * fx; N[i * 2 + 1] = z * fz - x * fx; }
    // oberste Reihe sitzt fest am Körper
    for (let c = 0; c < C; c++) {
      const x = R[c * 3], y = R[c * 3 + 1], z = R[c * 3 + 2], o = c * 12, M = this.node; let px = 0, py = 0, pz = 0;
      for (let e = 0; e < 12; e++) { M[o + e] = 0; for (let b = 0; b < na; b++) M[o + e] += (d.aw[c * na + b] / 255) * A[b * 12 + e]; }
      px = M[o] * x + M[o + 3] * y + M[o + 6] * z + M[o + 9]; py = M[o + 1] * x + M[o + 4] * y + M[o + 7] * z + M[o + 10]; pz = M[o + 2] * x + M[o + 5] * y + M[o + 8] * z + M[o + 11];
      P[c * 3] = px; P[c * 3 + 1] = py; P[c * 3 + 2] = pz;
    }
    // … und weicht am Umhang nur einem zurückschwingenden Oberarm aus (sonst stach der Ärmel unter dem Schulterkragen heraus)
    if (d.give) {
      const top = d.give / 1e4, f = CLOTH.flank;
      for (let c = 0; c < C; c++) E[c] = Math.min(top, this.push(c) * calm);
      for (let t = 0; t < 2; t++) {
        for (let c = 1; c < C; c++) { const e = E[c - 1] - f * this.side[c - 1]; if (e > E[c]) E[c] = e; }
        for (let c = C - 2; c >= 0; c--) { const e = E[c + 1] - f * this.side[c]; if (e > E[c]) E[c] = e; }
      }
      for (let c = 0; c < C; c++) { const e = E[c], o = c * 12; if (e <= 0) continue; const x = N[c * 2] * e, z = N[c * 2 + 1] * e; P[c * 3] += x; P[c * 3 + 2] += z; this.node[o + 9] += x; this.node[o + 11] += z; }
    }
    for (let r = 1; r < this.rows; r++) {
      const s = 1 - (1 - d.stiff[r]) * calm, w = d.rate[r], k = w * w * h, q = 1 / (1 + 2 * CLOTH.damp * w * h + k * h), from = r * C, shut = r < d.closed;
      for (let i = from; i < from + C; i++) {
        const a = i * 3, u = a - C * 3;
        // Strecke zur vorigen Reihe: teils starr mit der Hüfte gedreht, teils nur in Laufrichtung (hängt)
        const dx = R[a] - R[u], dy = R[a + 1] - R[u + 1], dz = R[a + 2] - R[u + 2];
        const rx = F[0] * dx + F[3] * dy + F[6] * dz, ry = F[1] * dx + F[4] * dy + F[7] * dz, rz = F[2] * dx + F[5] * dy + F[8] * dz;
        let tx = (dx * fz + dz * fx) * (1 - s) + rx * s + W, ty = dy * (1 - s) + ry * s, tz = (dz * fz - dx * fx) * (1 - s) + rz * s + Q;
        const tl = this.len[i] / (Math.hypot(tx, ty, tz) || 1);
        tx = P[u] + tx * tl; ty = P[u + 1] + ty * tl; tz = P[u + 2] + tz * tl;
        if (snap) { P[a] = tx; P[a + 1] = ty; P[a + 2] = tz; V[a] = V[a + 1] = V[a + 2] = 0; continue; }
        // gedämpfte Feder zum Hängeplatz (halb-implizit, bleibt bei jedem Zeitschritt ruhig)
        V[a] = (V[a] + k * (tx - P[a])) * q; V[a + 1] = (V[a + 1] + k * (ty - P[a + 1])) * q; V[a + 2] = (V[a + 2] + k * (tz - P[a + 2])) * q;
        P[a] += V[a] * h; P[a + 1] += V[a + 1] * h; P[a + 2] += V[a + 2] * h;
      }
      // außen auf Beinen und Armen bleiben; der Stoff dehnt sich kaum: was nach außen geht, steigt
      for (let pass = 0; pass < 2; pass++) {
        let any = false;
        for (let c = 0; c < C; c++) { E[c] = this.push(from + c) * calm; if (E[c] > 0) any = true; }
        // … auch in der Mitte zwischen zwei Bahnen (dort hängt der Stoff als Sehne)
        for (let c = shut ? 0 : 1; c < C; c++) { const b = c ? c - 1 : C - 1, e = this.pushMid(from + b, from + c) * calm; if (e <= 0) continue; any = true; if (e > E[b]) E[b] = e; if (e > E[c]) E[c] = e; }
        if (any) {
          // das Tuch spannt sich zur Nachbarbahn (kein einzelner Zipfel)
          const f = CLOTH.flank;
          for (let t = 0; t < 2; t++) {
            for (let c = shut ? 0 : 1; c < C; c++) { const b = c ? c - 1 : C - 1, e = E[b] - f * this.side[from + b]; if (e > E[c]) E[c] = e; }
            for (let c = shut ? C - 1 : C - 2; c >= 0; c--) { const b = c < C - 1 ? c + 1 : 0, e = E[b] - f * this.side[from + c]; if (e > E[c]) E[c] = e; }
          }
          for (let c = 0; c < C; c++) {
            const e = E[c], i = from + c, a = i * 3; if (e <= 0) continue;
            const nx = N[i * 2], nz = N[i * 2 + 1], v = V[a] * nx + V[a + 2] * nz;
            P[a] += nx * e; P[a + 2] += nz * e;
            if (v < 0) { V[a] -= nx * v; V[a + 2] -= nz * v; }
          }
        }
        if (pass) break;
        for (let i = from; i < from + C; i++) {
          const a = i * 3, u = a - C * 3, x = P[a] - P[u], y = P[a + 1] - P[u + 1], z = P[a + 2] - P[u + 2], max = this.len[i] * CLOTH.stretch;
          if (x * x + y * y + z * z <= max * max) continue;
          // Länge halten: zuerst steigt die Stelle, nur der Rest zieht sie nach innen
          const f = Math.hypot(x, z), g = max * 0.92;
          if (f < g) P[a + 1] = P[u + 1] - Math.sqrt(max * max - f * f); else { P[a] = P[u] + (x * g) / f; P[a + 2] = P[u + 2] + (z * g) / f; P[a + 1] = P[u + 1] - Math.sqrt(max * max - g * g); }
        }
      }
    }
    this.frames();
  }

  /** Weg nach außen, den die Glieder an Knoten `i` verlangen (m) */
  private push(i: number): number {
    const a = i * 3;
    return this.pushAt(this.P[a], this.P[a + 1], this.P[a + 2], this.N[i * 2], this.N[i * 2 + 1], this.free[i]);
  }
  private pushMid(i: number, j: number): number {
    const a = i * 3, b = j * 3, P = this.P, N = this.N;
    let nx = N[i * 2] + N[j * 2], nz = N[i * 2 + 1] + N[j * 2 + 1]; const l = Math.hypot(nx, nz); if (l < 0.5) return 0; nx /= l; nz /= l;
    return this.pushAt((P[a] + P[b]) / 2, (P[a + 1] + P[b + 1]) / 2, (P[a + 2] + P[b + 2]) / 2, nx, nz, this.half[i]);
  }
  private pushAt(x: number, y: number, z: number, nx: number, nz: number, free: number): number {
    const S = this.S; let best = 0;
    for (let k = 0; k < this.rad.length; k++) {
      const dx = S[k * 3] - x, dy = S[k * 3 + 1] - y, dz = S[k * 3 + 2] - z, t = dx * nx + dz * nz, r = this.rad[k];
      if (t + r <= best) continue;
      const q = dx * dx + dy * dy + dz * dz - t * t, e = t + (q < r * r * 0.5 ? Math.sqrt(r * r - q) : r * 1.41421356 - Math.sqrt(q));
      if (e > best) best = e;
    }
    best -= free;
    return best > CLOTH.reach ? CLOTH.reach : best;
  }

  /** Freiraum der Ruhelage messen (Werkzeug): so weit verlangen die Glieder jetzt schon einen Weg nach außen */
  slack(i: number): number { const f = this.free[i]; this.free[i] = 0; const e = this.push(i); this.free[i] = f; return Math.max(0, e); }

  /** Freiraum der Bahnmitten aus der Ruhelage (dort verlangt kein Glied etwas) */
  private restHalf() {
    const C = this.cols, one = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    for (let i = 0; i < this.rad.length; i++) for (let c = 0; c < 3; c++) this.S[i * 3 + c] = this.local[i * 3 + c];
    this.P.set(this.rest); this.N.set(this.out); this.half.fill(0); this.frameM.set(one);
    for (let r = 0; r < this.rows; r++) for (let c = r < this.d.closed ? 0 : 1; c < C; c++) { const b = r * C + (c ? c - 1 : C - 1); this.half[b] = Math.min(Math.max(this.free[b], this.free[r * C + c]), Math.max(0, this.pushMid(b, r * C + c))); }
  }

  /** Drehung je Knoten aus den Nachbarn (Längs- und Querrichtung), verglichen mit der Ruhelage; die oberste Reihe trägt die Matrix ihrer Knochen */
  private frames() {
    const o = this.node, P = this.P, G = this.F0;
    for (let i = this.cols; i < this.count; i++) {
      this.frameAt(P, i, _f, 0);
      const q = i * 12, g = i * 9;
      for (let c = 0; c < 3; c++) for (let e = 0; e < 3; e++) o[q + e * 3 + c] = _f[c] * G[g + e] + _f[3 + c] * G[g + 3 + e] + _f[6 + c] * G[g + 6 + e];
      const x = this.rest[i * 3], y = this.rest[i * 3 + 1], z = this.rest[i * 3 + 2];
      for (let c = 0; c < 3; c++) o[q + 9 + c] = P[i * 3 + c] - (o[q + c] * x + o[q + 3 + c] * y + o[q + 6 + c] * z);
    }
  }

  /** Rechtwinklige Achsen an Knoten i: längs (nach unten), quer (zur nächsten Bahn, rechtwinklig dazu), Normale */
  private frameAt(P: Float64Array, i: number, o: Float64Array, at: number) {
    const C = this.cols, r = Math.floor(i / C), c = i - r * C, shut = r < this.d.closed, u = r > 0 ? i - C : i, d = r < this.rows - 1 ? i + C : i, l = c > 0 ? i - 1 : shut ? i + C - 1 : i, q = c < C - 1 ? i + 1 : shut ? i - C + 1 : i;
    let ax = P[d * 3] - P[u * 3], ay = P[d * 3 + 1] - P[u * 3 + 1], az = P[d * 3 + 2] - P[u * 3 + 2], m = Math.hypot(ax, ay, az) || 1; ax /= m; ay /= m; az /= m;
    let bx = P[q * 3] - P[l * 3], by = P[q * 3 + 1] - P[l * 3 + 1], bz = P[q * 3 + 2] - P[l * 3 + 2]; const k = ax * bx + ay * by + az * bz;
    bx -= ax * k; by -= ay * k; bz -= az * k; m = Math.hypot(bx, by, bz) || 1; bx /= m; by /= m; bz /= m;
    o[at] = ax; o[at + 1] = ay; o[at + 2] = az; o[at + 3] = bx; o[at + 4] = by; o[at + 5] = bz;
    o[at + 6] = ay * bz - az * by; o[at + 7] = az * bx - ax * bz; o[at + 8] = ax * by - ay * bx;
  }
}
const _f = new Float64Array(9);
