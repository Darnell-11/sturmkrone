/**
 * Update 6.0 (1.2): Bedeckungsfeld der Wolken, reine Rechnung ohne three.js (testbar in Node). Kachelbar über `CLOUD_LAYER.tile` (16,4 km),
 * gleichverteilt 0 … 255: eine Schwelle von 1 − x lässt genau den Anteil x bedeckt. Der Marsch am Himmel, die Wolkenschatten auf dem Meer und
 * die CPU (Sonne hinter einer Wolke) lesen dasselbe Feld.
 *
 * **Keine Wolkenfetzen:** nach dem Rauschen läuft eine Flächen-Öffnung über das Feld (`areaOpen`): auf JEDER Schwelle bleiben nur
 * zusammenhängende Flecken übrig, die groß genug für einen Kumulus sind (`COVER.minCloud`), kleine Löcher darin schließen sich
 * (`COVER.minHole`). So gibt es bei jedem Wetter wenige große, geschlossene Wolken statt vieler kleiner Krümel.
 */
export const COVER = { n: 384, tile: 16384, minCloud: 1150, minHole: 700, span: 0.05 } as const;

/** Fläche (Feldpunkte) eines runden Flecks mit dem Durchmesser d (m) */
export function coverPixels(d: number, n: number = COVER.n): number { const c = COVER.tile / n; return Math.round((Math.PI * d * d) / 4 / (c * c)); }

/**
 * Flächen-Öffnung eines kachelbaren Bildes: entfernt alle hellen Spitzen, deren zusammenhängende Fläche auf ihrer Höhe kleiner als `min`
 * Punkte ist (sie werden auf die Höhe eingeebnet, auf der sie groß genug sind). Nachbarschaft über die vier Kanten, mit Umlauf.
 */
export function areaOpen(f: Float32Array, n: number, min: number): Float32Array {
  const N = n * n, order = new Uint32Array(N), parent = new Int32Array(N).fill(-1), area = new Int32Array(N);
  // absteigend nach Höhe: Fachsortierung über 65 536 Klassen (ein Vergleichs-Sort kostete beim Start allein 150 ms)
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < N; i++) { if (f[i] < lo) lo = f[i]; if (f[i] > hi) hi = f[i]; }
  const B = 65536, k0 = (B - 1) / Math.max(hi - lo, 1e-9), cls = new Uint16Array(N), at = new Uint32Array(B + 1);
  for (let i = 0; i < N; i++) { cls[i] = B - 1 - Math.floor((f[i] - lo) * k0); at[cls[i] + 1]++; }
  for (let i = 0; i < B; i++) at[i + 1] += at[i];
  for (let i = 0; i < N; i++) order[at[cls[i]]++] = i;
  const find = (a: number) => { let r = a; while (parent[r] !== r) r = parent[r]; while (parent[a] !== r) { const q = parent[a]; parent[a] = r; a = q; } return r; };
  for (let o = 0; o < N; o++) {
    const p = order[o], x = p % n, y = (p - x) / n;
    parent[p] = p; area[p] = 1;
    for (let k = 0; k < 4; k++) {
      const q = k === 0 ? y * n + (x + 1) % n : k === 1 ? y * n + (x + n - 1) % n : k === 2 ? ((y + 1) % n) * n + x : ((y + n - 1) % n) * n + x;
      if (parent[q] < 0) continue;
      const r = find(q);
      if (r === p) continue;
      // noch zu klein (oder gleich hoch): der Fleck geht in diesem Punkt auf; groß genug: er bleibt, wie er ist
      if (area[r] < min || cls[r] === cls[p]) { area[p] = Math.min(min, area[p] + area[r]); parent[r] = p; } else area[p] = min;
    }
  }
  const out = new Float32Array(N);
  for (let o = N - 1; o >= 0; o--) { const p = order[o]; out[p] = parent[p] === p ? f[p] : out[parent[p]]; }
  return out;
}

/** Rang statt Wert (über 8192 Klassen): gleichverteilt 0 … 255 */
function rank(v: Float32Array): Uint8Array {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < v.length; i++) { if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; }
  const B = 8192, cum = new Uint32Array(B + 1), k = (B - 1) / Math.max(hi - lo, 1e-6), out = new Uint8Array(v.length);
  for (let i = 0; i < v.length; i++) cum[Math.floor((v[i] - lo) * k) + 1]++;
  for (let i = 1; i <= B; i++) cum[i] += cum[i - 1];
  for (let i = 0; i < v.length; i++) { const b = Math.floor((v[i] - lo) * k); out[i] = Math.min(255, Math.floor(((cum[b] + cum[b + 1]) * 0.5 / v.length) * 256)); }
  return out;
}

export function buildCoverField(n: number = COVER.n): Uint8Array {
  let v = new Float32Array(n * n);
  const hash = (x: number, y: number, s: number) => { let h = (x * 374761393 + y * 668265263 + s * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const mod = (a: number, per: number) => ((a % per) + per) % per;
  // Gradientenrauschen (Wertrauschen zeichnete rechteckige Wolken): ≈ −0,7 … 0,7. Die Gradienten und Zellpunkte stehen einmal je Lage in einer
  // Tabelle (mit Umlauf-Rand): je Feldpunkt neu gewürfelt kostete das Feld beim Start über 200 ms
  const grad = (per: number, s: number) => {
    const p1 = per + 1, gx = new Float32Array(p1 * p1), gy = new Float32Array(p1 * p1);
    for (let j = 0; j < p1; j++) for (let i = 0; i < p1; i++) { const a = hash(i % per, j % per, s) * 6.2831853; gx[j * p1 + i] = Math.cos(a); gy[j * p1 + i] = Math.sin(a); }
    return (u: number, w: number) => {
      const x = u * per, y = w * per, xf = Math.floor(x), yf = Math.floor(y), fx = x - xf, fy = y - yf, o = mod(yf, per) * p1 + mod(xf, per), t = o + p1;
      const tx = fx * fx * fx * (fx * (fx * 6 - 15) + 10), ty = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const a = gx[o] * fx + gy[o] * fy, b = gx[o + 1] * (fx - 1) + gy[o + 1] * fy, c = gx[t] * fx + gy[t] * (fy - 1), d = gx[t + 1] * (fx - 1) + gy[t + 1] * (fy - 1);
      const p = a + (b - a) * tx;
      return p + (c + (d - c) * tx - p) * ty;
    };
  };
  const cells = (per: number, s: number) => {
    const p2 = per + 2, hx = new Float32Array(p2 * p2), hy = new Float32Array(p2 * p2);
    for (let j = 0; j < p2; j++) for (let i = 0; i < p2; i++) { const cx = (i + per - 1) % per, cy = (j + per - 1) % per; hx[j * p2 + i] = hash(cx, cy, s) - 1; hy[j * p2 + i] = hash(cx, cy, s + 9) - 1; }
    return (u: number, w: number) => {
      const x = u * per, y = w * per, xf = Math.floor(x), yf = Math.floor(y), fx = x - xf, fy = y - yf, o = mod(yf, per) * p2 + mod(xf, per);
      let m = 9;
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const q = o + j * p2 + i, dx = i + hx[q] - fx, dy = j + hy[q] - fy, d = dx * dx + dy * dy; if (d < m) m = d; }
      return Math.max(0, 1 - Math.sqrt(m));
    };
  };
  const wa = grad(11, 21), wb = grad(29, 23), wc = grad(11, 22), wd = grad(29, 24), g4 = grad(4, 1), g9 = grad(9, 2), g41 = grad(41, 4), c10 = cells(10, 3), c21 = cells(21, 5);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u0 = i / n, w0 = j / n;
    // Verwirbelung: keine geraden Ränder, keine runden Zellen
    const u = u0 + wa(u0, w0) * 0.04 + wb(u0, w0) * 0.011, w = w0 + wc(u0, w0) * 0.04 + wd(u0, w0) * 0.011;
    v[j * n + i] = g4(u, w) * 0.55 + g9(u, w) * 0.4 + c10(u, w) * 0.46 + c21(u, w) * 0.3 + g41(u, w) * 0.16;
  }
  const raw = rank(v);
  v = areaOpen(v, n, coverPixels(COVER.minCloud, n)) as Float32Array<ArrayBuffer>;
  // Löcher schließen: dieselbe Rechnung auf dem umgekehrten Bild
  for (let i = 0; i < v.length; i++) v[i] = -v[i];
  v = areaOpen(v, n, coverPixels(COVER.minHole, n)) as Float32Array<ArrayBuffer>;
  for (let i = 0; i < v.length; i++) v[i] = -v[i];
  // die eingeebneten Gipfel bekommen wieder ein weiches Gefälle zur Mitte: zwei kleine Glättungen (sonst stünden dort flache Tische)
  let a = v, b = new Float32Array(n * n);
  for (let k = 0; k < 6; k++) {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const l = j * n + (i + n - 1) % n, r = j * n + (i + 1) % n, o = ((j + n - 1) % n) * n + i, t = ((j + 1) % n) * n + i;
      b[j * n + i] = a[j * n + i] * 0.4 + (a[l] + a[r] + a[o] + a[t]) * 0.15;
    }
    const q = a; a = b; b = q;
  }
  // nur wo einzelne Wolken frei am Himmel stehen (Bedeckung bis zur Hälfte: Klarheit, Flaute, Passat): die dichte Decke von Böe und Sturm behält ihr feines Relief
  // (dort sähen die eingeebneten Stufen wie Klötze aus)
  const o = rank(a), out = new Float32Array(n * n);
  for (let i = 0; i < o.length; i++) { const t = Math.min(1, Math.max(0, (o[i] / 255 - 0.38) / 0.12)), k = t * t * (3 - 2 * t), r = Math.min(raw[i], 127); out[i] = r + (o[i] - r) * k; }
  // die Glättung lässt an Sätteln noch einzelne Punkte stehen: ein letzter kleiner Durchgang
  return rank(areaOpen(out, n, coverPixels(500, n)));
}

/** Zahl und Größe der zusammenhängenden Wolken bei der Bedeckung `area` (Prüfungen): Flächen in Feldpunkten, absteigend */
export function coverBlobs(f: Uint8Array, area: number, n: number = COVER.n): number[] {
  const thr = (1 - area) * 255, seen = new Uint8Array(n * n), out: number[] = [], st: number[] = [];
  for (let s = 0; s < n * n; s++) {
    if (seen[s] || f[s] <= thr) continue;
    let c = 0; st.push(s); seen[s] = 1;
    while (st.length) {
      const p = st.pop()!, x = p % n, y = (p - x) / n; c++;
      for (const q of [y * n + (x + 1) % n, y * n + (x + n - 1) % n, ((y + 1) % n) * n + x, ((y + n - 1) % n) * n + x]) if (!seen[q] && f[q] > thr) { seen[q] = 1; st.push(q); }
    }
    out.push(c);
  }
  return out.sort((x, y) => y - x);
}
