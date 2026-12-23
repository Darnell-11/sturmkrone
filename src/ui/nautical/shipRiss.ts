// Update 6.0 · Schiffszeichnung im Stich-Stil der Seekarte (rein, ohne DOM, als Inline-SVG): jede der sieben Klassen nach ihrem echten Bauplan
// (Länge, Mast-Stellung, Kanonendecks aus `data/ships.ts`, Rah-Höhen wie `entities/ship/mastPlan.ts`). Rumpf mit Deckssprung, Barkhölzern,
// Plankennähten, Heckgalerie, Stückpforten und Galion; Masten mit Mars, Rahen, geblähten Segeln (Bahnen, Reffband, Schattenseite), Wanten mit
// Webeleinen, Stagen und Flaggen. Keine Vorsegel. `plan` ergänzt das Unterwasserschiff mit Kiel, Ruder und Spanten wie auf einem Werft-Riss.
// Farben und Strichstärken kommen aus `ui/css/crew.css` (`.sh-*`, `.st-sil`).

import { SHIP_CLASSES } from '../../data/ships';

/** Länge über Deck in Bildeinheiten, Höhe des Hauptdecks über Wasser, Achterkastell, Back, Masthöhe über Deck, Pfortenreihen, Pforten je Reihe */
export interface RissSpec { len: number; deck: number; aft: number; fore: number; mast: number; rows: number; ports: number }
export const RISS: readonly RissSpec[] = [
  { len: 58, deck: 7.4, aft: 3.6, fore: 0, mast: 50, rows: 1, ports: 2 },
  { len: 72, deck: 8.6, aft: 4.4, fore: 2.2, mast: 51, rows: 1, ports: 3 },
  { len: 88, deck: 9.4, aft: 4.8, fore: 2.4, mast: 53, rows: 1, ports: 5 },
  { len: 100, deck: 11, aft: 5.6, fore: 3, mast: 54, rows: 1, ports: 7 },
  { len: 110, deck: 13, aft: 8.4, fore: 4.2, mast: 53, rows: 2, ports: 6 },
  { len: 122, deck: 16, aft: 7.6, fore: 3.8, mast: 53, rows: 3, ports: 8 },
  { len: 136, deck: 17.4, aft: 10.6, fore: 5, mast: 53, rows: 3, ports: 10 },
];
/** Wasserlinie und Feld */
const WL = 74, W = 170, H = 90;
/** Rah-Höhen als Anteil der Topphöhe: ohne und mit Royals (Segel-Stufe 4 – 5) */
const YARDS = { low: [0.485, 0.72, 0.95], high: [0.417, 0.617, 0.817, 0.965] } as const;
const MAST_K: Record<number, readonly number[]> = { 1: [1], 2: [0.93, 1], 3: [0.93, 1, 0.84], 4: [0.92, 1, 0.9, 0.76] };

const f = (v: number) => (Math.round(v * 100) / 100).toString();
const p = (x: number, y: number) => `${f(x)} ${f(y)}`;

export interface RissOpts {
  /** Kanonen-Stufe 0 – 5: so viele Pforten stehen offen (Standard: alle) */
  guns?: number;
  /** Segel-Stufe: ab 4 Royals, bei drei und mehr Masten auch der Besan */
  sails?: number;
  /** Werft-Riss mit Unterwasserschiff, Kiel, Ruder und Spanten */
  plan?: boolean;
  /** Riss: so viele nummerierte Posten-Marken stehen an Deck (Offiziers-Stab) */
  posts?: number;
  /** kleine Fassung für Schriftgröße (HUD): nur Rumpf, Masten, Segel, Flagge */
  mini?: boolean;
  cls?: string;
  title?: string;
}

/** Seitenansicht der Klasse `cls` (0 … 6), Bug nach rechts, Feld 170 × 90, Wasserlinie bei y = 74 */
export function shipRiss(cls: number, o: RissOpts = {}): string {
  const c = Math.max(0, Math.min(6, Math.round(cls))), R = RISS[c], S = SHIP_CLASSES[c];
  const L = R.len, x0 = 76 - L / 2, x1 = x0 + L;
  const X = (t: number) => x0 + L * t;
  /** Deckssprung: Oberkante des Hauptdecks an der Stelle t (0 Heck … 1 Bug) */
  const sheer = 1.6 + c * 0.32;
  const Y = (t: number, k = 1) => WL - R.deck * k - sheer * k * Math.pow(Math.abs(t - 0.46) / 0.54, 2);
  /** Linie entlang des Rumpfs auf Höhe k zwischen zwei Stellen */
  const run = (t0: number, t1: number, k: number, dy = 0, n = 8) => { let d = ''; for (let i = 0; i <= n; i++) { const t = t0 + ((t1 - t0) * i) / n; d += `${i ? 'L' : 'M'}${p(X(t), Y(t, k) + dy)}`; } return d; };
  const qt = 0.3 - c * 0.004, ft = 0.8;

  // ---------- Rumpf ----------
  const yA = (t: number) => Y(t) - R.aft - (qt - t) * 6, yF = (t: number) => Y(t) - R.fore;
  let top = `M${p(x0 - 2.4, yA(0) - 1.4)}`;
  for (let i = 1; i <= 4; i++) { const t = (qt * i) / 4; top += `L${p(X(t), yA(t))}`; }
  top += `L${p(X(qt + 0.012), Y(qt) - 1.6)}`;
  for (let i = 1; i <= 6; i++) { const t = qt + 0.012 + ((ft - qt - 0.012) * i) / 6; top += `L${p(X(t), Y(t) - 1.6)}`; }
  if (R.fore) top += `L${p(X(ft + 0.01), yF(ft) - 1)}`;
  top += `L${p(X(0.985), yF(0.985) - 1.4)}`;
  const bow = `C${p(x1 + 1.6, Y(1) + 3)} ${p(x1 - 1, WL - 3)} ${p(x1 - L * 0.055, WL + 2.4)}`;
  const stern = `L${p(x0 + L * 0.05, WL + 2.4)}C${p(x0 + L * 0.03, WL - 3)} ${p(x0 + 1.6, WL - R.deck * 0.75)} ${p(x0 + 0.2, WL - R.deck * 0.92)}`;
  const hull = `<path class="hull" d="${top}${bow}${stern}Z"/>`;

  let planks = '', wales = '', trim = '', frames = '', body = '', beak = '';
  if (!o.mini) {
    const nPl = 3 + Math.round(R.deck / 3);
    for (let i = 1; i < nPl; i++) planks += run(0.035, 0.955 - (1 - i / nPl) * 0.012, 1 - i / nPl, 0.4);
    planks += run(0.0, qt, 1, -R.aft * 0.5, 4);
    wales = run(0.012, 0.985, 0.98) + run(0.03, 0.965, 0.42);
    if (R.rows > 1) wales += run(0.02, 0.975, 0.7);
    // Schatten unter dem unteren Barkholz und unter dem Heck, dazu Schraffur am Bug (Rundung)
    body = `${run(0.03, 0.965, 0.4)}C${p(x1 - 1.6, WL - 3)} ${p(x1 - 2.6, WL - 0.6)} ${p(x1 - L * 0.055, WL + 2.4)}H${f(x0 + L * 0.05)}Z`;
    for (let i = 0; i < 9; i++) { const t = 0.955 - i * 0.011, u = i / 9; planks += `M${p(X(t), Y(t, 0.93 - u * 0.1))}L${p(X(t) - 0.5, Y(t, 0.5 + u * 0.2))}`; }
    // Schanzkleid-Stützen in der Kuhl
    for (let i = 0; i <= 10; i++) { const t = qt + 0.02 + ((ft - qt - 0.03) * i) / 10; trim += `M${p(X(t), Y(t) - 1.6)}L${p(X(t), Y(t))}`; }
    // Reling auf Achterkastell und Back
    trim += `M${p(x0 - 1.4, yA(0) - 2.8)}`; for (let i = 1; i <= 4; i++) { const t = (qt * i) / 4; trim += `L${p(X(t), yA(t) - 1.7)}`; }
    for (let i = 0; i <= 6; i++) { const t = (qt * i) / 6; trim += `M${p(X(t), yA(t) - 1.8)}L${p(X(t), yA(t))}`; }
  }

  // ---------- Heckgalerie, Laterne, Galion ----------
  let gilt = '', glass = '';
  if (!o.mini) {
    const rows = c >= 5 ? 3 : c >= 3 ? 2 : 1, n = 2 + Math.floor(c / 2), gw = L * (0.075 + c * 0.004), gh = Math.min(3.1, (R.aft + R.deck * 0.45) / rows - 0.7);
    for (let r = 0; r < rows; r++) {
      const y = yA(0.03) + 1.5 + r * (gh + 1);
      gilt += `M${p(x0 - 1.6 + r * 0.5, y + gh + 0.45)}L${p(x0 + gw + 0.7, y + gh + 0.1)}`;
      for (let i = 0; i < n; i++) { const w = gw / n, x = x0 - 0.6 + r * 0.4 + i * w; glass += `<path d="M${p(x, y + gh)}v${f(-gh * 0.68)}q${f((w - 0.7) / 2)} ${f(-gh * 0.5)} ${f(w - 0.7)} 0v${f(gh * 0.68)}z"/>`; }
    }
    // Hecklaterne
    const ly = yA(0) - 3.2;
    gilt += `M${p(x0 - 2, ly + 1.6)}L${p(x0 - 2.8, ly - 1)}`;
    glass += `<path d="M${p(x0 - 3.7, ly - 1)}l.3 -2.4h1.3l.3 2.4zM${p(x0 - 3.6, ly - 3.5)}l.8 -.9l.8 .9z"/>`;
    // Galion: zwei geschwungene Regeln und die Figur
    const gx = x1 + 5.4 + c * 0.75, gy = Y(1) + 0.4 - c * 0.12;
    beak = `M${p(x1 - 1.2, Y(1) + 3)}Q${p(x1 + 3.4, Y(1) + 3.4)} ${p(gx, gy)}l.4 .9Q${p(x1 + 4, Y(1) + 6.6)} ${p(x1 - 2.4, WL - R.deck * 0.36)}Z`;
    gilt += `M${p(x1 - 1.2, Y(1) + 3.2)}Q${p(x1 + 3.4, Y(1) + 3.6)} ${p(gx, gy)}M${p(x1 - 2, WL - R.deck * 0.42)}Q${p(x1 + 4, Y(1) + 6)} ${p(gx + 0.3, gy + 0.6)}`;
    gilt += `M${p(gx, gy + 0.6)}c1.6 -.2 2 -1.6 1.4 -2.6c-.5 -.9 -1.7 -.9 -1.9 0c-.1 .7 .5 1 .9 .7`;
    for (let i = 1; i <= 3; i++) { const u = i / 4; trim += `M${p(x1 - 1.2 + (gx - x1) * u, Y(1) + 3.4 - u * 1.6)}L${p(x1 - 1 + (gx - x1) * u, Y(1) + 6 - u * 3.6)}`; }
    gilt += run(0.0, qt, 1, -R.aft * 0.86, 4);
  }

  // ---------- Stückpforten ----------
  let ports = '', guns = '';
  const open = Math.round((R.ports * Math.max(0, Math.min(5, o.guns ?? 5))) / 5);
  const ps = Math.min(2.5, 1.9 + c * 0.06);
  for (let r = 0; r < (o.mini ? 1 : R.rows); r++) {
    const k = R.rows === 1 ? 0.7 : R.rows === 2 ? 0.84 - r * 0.29 : 0.86 - r * 0.235;
    for (let i = 0; i < R.ports; i++) {
      const t = 0.2 + (0.66 * (i + (r % 2) * 0.32)) / Math.max(1, R.ports - 0.7), x = X(t), y = Y(t, k);
      ports += `<rect x="${f(x - ps / 2)}" y="${f(y - ps / 2)}" width="${f(ps)}" height="${f(ps)}"/>`;
      if (!o.mini && i < open) guns += `M${p(x - ps / 2 - 0.2, y - ps / 2 - 0.25)}l.5 -1.2h${f(ps - 0.6)}l.5 1.2zM${p(x - 0.45, y - 0.25)}h.9v1.7h-.9z`;
    }
  }

  // ---------- Masten, Segel, Tauwerk ----------
  const mt = S.masts.map((z) => 0.5 + z * 0.96), nM = mt.length;
  const royals = (o.sails ?? 3) >= 4, sk = royals ? 0.86 : 1, yk = royals ? YARDS.high : YARDS.low;
  const mx = mt.map((t) => X(t)), mh = MAST_K[nM].map((k) => R.mast * k * (royals ? 1 : 0.95));
  const base = mt.map((t) => (t < qt ? yA(t) : Y(t)));
  const gap = nM > 1 ? Math.min(...mx.slice(1).map((x, i) => mx[i] - x)) : 34;
  let spars = '', yards = '', sails = '', shade = '', seams = '', rig = '', tops = '', flags = '';
  for (let m = nM - 1; m >= 0; m--) {
    const x = mx[m], b = Math.max(base[m], Y(mt[m]) - R.aft), h = mh[m], Yh = (k: number) => Y(mt[m]) - h * k, tip = Yh(1.03);
    const half = Math.min(gap * 0.49, 14.5) * (m === nM - 1 && nM > 2 ? 0.86 : 1);
    // Rundholz: drei Stücke, nach oben schlanker, jedes ein Stück vor dem unteren
    spars += `<path d="M${p(x - 0.85, b)}L${p(x - 0.62, Yh(0.55 * sk))}h1.24L${p(x + 0.85, b)}z"/><path d="M${p(x + 0.25, Yh(0.5 * sk))}L${p(x + 0.4, Yh(0.79 * sk))}h.62L${p(x + 1.15, Yh(0.5 * sk))}z"/><path d="M${p(x + 0.6, Yh(0.75 * sk))}L${p(x + 0.72, tip)}h.3L${p(x + 1.12, Yh(0.75 * sk))}z"/>`;
    for (let k = 0; k < yk.length; k++) {
      const y0 = Yh(yk[k]), prev = k ? Yh(yk[k - 1]) : Math.min(b, Y(mt[m]) - (mt[m] < qt ? R.aft : 0)) - 4.4, y1 = prev - (k ? 1 : 0), sh = y1 - y0;
      const w0 = half * (0.92 - k * 0.17), w1 = half * (k ? 0.92 - (k - 1) * 0.17 : 0.96) * 0.97, bl = 2.4 + sh * 0.14, sx = x + 0.7;
      const edge = (u: number, pre: string) => { const a = sx - w0 + 2 * w0 * u, q = sx - w1 + 2 * w1 * u, lift = 4 * u * (1 - u); return `${pre}${p(a, y0 - 0.5 * lift)}C${p(a + bl * 0.9, y0 + sh * 0.32)} ${p(q + bl, y0 + sh * 0.72)} ${p(q, y1 - lift * sh * 0.13)}`; };
      const back = (u: number) => { const a = sx - w0 + 2 * w0 * u, q = sx - w1 + 2 * w1 * u, lift = 4 * u * (1 - u); return `C${p(q + bl, y0 + sh * 0.72)} ${p(a + bl * 0.9, y0 + sh * 0.32)} ${p(a, y0 - 0.5 * lift)}`; };
      const foot = `Q${p(sx + 0.4, y1 - sh * 0.26)} ${p(sx - w1, y1)}`;
      sails += `<path d="M${p(sx - w0, y0)}Q${p(sx, y0 - 1)} ${p(sx + w0, y0)}${edge(1, 'L')}${foot}${back(0)}Z"/>`;
      if (!o.mini) {
        // Schattenseite: das hintere Drittel und ein Saum unter der Rah
        shade += `M${p(sx - w0, y0)}${edge(0.36, 'L')}L${p(sx - w1, y1)}${back(0)}ZM${p(sx - w0, y0)}Q${p(sx, y0 - 1)} ${p(sx + w0, y0)}l${f(bl * 0.28)} ${f(sh * 0.1)}Q${p(sx + bl * 0.3, y0 + sh * 0.03)} ${p(sx - w0 + bl * 0.28, y0 + sh * 0.1)}Z`;
        const nS = k === 0 ? 6 : k === 1 ? 5 : 4;
        for (let i = 1; i < nS; i++) seams += edge(i / nS, 'M');
        if (k < 2) { // Reffband mit Bändseln
          const yr = y0 + sh * (k ? 0.36 : 0.26), xr = sx - w0 * 0.98 + bl * 0.62, wr = (w0 + w1);
          seams += `M${p(xr, yr)}q${f(wr / 2)} -1 ${f(wr)} 0`;
          for (let i = 1; i < 8; i++) { const u = i / 8; seams += `M${p(xr + wr * u, yr - 4 * u * (1 - u) * 0.5)}v1.1`; }
        }
      }
      yards += `M${p(sx - w0 - 1.3, y0 + 0.1)}Q${p(sx, y0 - 1.1)} ${p(sx + w0 + 1.3, y0 + 0.1)}`;
      if (!o.mini && k < 3) rig += `M${p(x + 0.8, Yh(Math.min(1, yk[k] + 0.085)))}L${p(sx - w0 - 0.9, y0)}M${p(x + 0.8, Yh(Math.min(1, yk[k] + 0.085)))}L${p(sx + w0 + 0.9, y0)}`;
    }
    if (!o.mini) {
      tops += `M${p(x - 2.2, Yh(0.535 * sk))}h4.6l-.7 1.2h-3.2zM${p(x - 0.7, Yh(0.765 * sk))}h2.6v.5h-2.6z`;
      // Wanten achterlicher als der Mast, mit Webeleinen
      const ya = Yh(0.53 * sk), yb = Y(mt[m]) - (mt[m] < qt ? R.aft * 0.4 : -0.6), n = 4 + (c > 2 ? 1 : 0), s0 = 1.2, s1 = Math.min(gap * 0.3, 7.5);
      for (let i = 0; i < n; i++) rig += `M${p(x - 0.3, ya)}L${p(x - s0 - ((s1 - s0) * i) / (n - 1), yb)}`;
      const nr = 9; for (let i = 2; i <= nr; i++) { const u = i / (nr + 0.6), y = ya + (yb - ya) * u; rig += `M${p(x - 0.3 - (s0 - 0.3) * u, y)}L${p(x - 0.3 - (s1 - 0.3) * u, y)}`; }
      trim += `M${p(x - s1 - 0.6, yb)}H${f(x - s0 + 0.8)}`;
      // Pardune nach achtern, Stag zum Mast davor
      rig += `M${p(x + 0.8, Yh(0.98))}L${p(Math.max(x0 + 1, x - s1 - 2.5), yb)}`;
      if (m > 0) rig += `M${p(x + 0.6, Yh(0.56 * sk))}L${p(mx[m - 1] - 0.4, Y(mt[m - 1]) - 1.5)}M${p(x + 0.9, Yh(0.97))}L${p(mx[m - 1], Y(mt[m - 1]) - mh[m - 1] * 0.55)}`;
    }
  }
  // Bugspriet mit Stagen (ohne Vorsegel)
  const bx = X(0.93), by = Y(0.93) - R.fore - 0.4, sl = L * 0.16 + 6, ex = bx + sl, ey = by - sl * 0.42;
  spars += `<path d="M${p(bx, by - 0.7)}L${p(ex, ey - 0.25)}v.5L${p(bx, by + 0.8)}z"/>`;
  if (!o.mini) {
    const fx = mx[0], fy = Y(mt[0]), fh = mh[0];
    rig += `M${p(fx + 0.6, fy - fh * 0.55)}L${p(bx + sl * 0.42, by - sl * 0.42 * 0.42)}M${p(fx + 0.8, fy - fh * 0.78)}L${p(bx + sl * 0.76, by - sl * 0.76 * 0.42)}M${p(fx + 0.9, fy - fh * 0.98)}L${p(ex, ey)}M${p(ex - sl * 0.2, ey + sl * 0.084)}L${p(x1 + 1.4, Y(1) + 4)}`;
  }
  // Besan: Gaffelsegel hinter dem achtersten Mast (Segel-Stufe 4 – 5, ab drei Masten)
  if (royals && nM >= 3) {
    const a = nM - 1, x = mx[a] - 1, y1 = yA(mt[a]) - 3.4, y0 = y1 - mh[a] * 0.3, xe = Math.max(x0 - 3.5, x - 15);
    const d = `M${p(x, y0 + 2.4)}L${p(xe + 2.6, y0 - 2.4)}C${p(xe + 0.4, y0 + 3)} ${p(xe - 0.6, y1 - 4)} ${p(xe, y1)}Q${p((x + xe) / 2, y1 + 1)} ${p(x, y1)}Z`;
    sails += `<path d="${d}"/>`;
    yards += `M${p(x, y0 + 2.4)}L${p(xe + 1.6, y0 - 2.8)}M${p(x, y1 + 0.3)}L${p(xe - 1, y1 + 0.3)}`;
    if (!o.mini) for (let i = 1; i < 4; i++) seams += `M${p(x + (xe + 2.6 - x) * (i / 4), y0 + 2.4 - 4.8 * (i / 4))}Q${p(x + (xe - x) * (i / 4) - 0.8, (y0 + y1) / 2)} ${p(x + (xe - x) * (i / 4), y1 + 0.6)}`;
  }
  // Flaggen: Wimpel am höchsten Topp, kleine Stander an den anderen, Heckflagge am Stock
  const main = mh.indexOf(Math.max(...mh));
  mx.forEach((x, m) => {
    const ty = Y(mt[m]) - mh[m] * 1.03, l = m === main ? 11 : 6, d = m === main ? 3 : 2;
    if (m !== main && o.mini) return;
    flags += `M${p(x + 0.85, ty)}c${f(-l * 0.3)} -1.3 ${f(-l * 0.6)} .9 ${f(-l)} -.4l${f(l * 0.2)} ${f(d * 0.55)}l${f(-l * 0.16)} ${f(d * 0.6)}c${f(l * 0.36)} .9 ${f(l * 0.66)} -1 ${f(l * 0.96)} -.1z`;
  });
  if (!o.mini) {
    const sx = x0 - 1.4, sy = yA(0) - 2;
    spars += `<path d="M${p(sx, sy)}l-3.4 -9.4h.4l3.6 9.4z"/>`;
    flags += `M${p(sx - 3.4, sy - 9.4)}c-2.4 -1.1 -4.2 .9 -7.4 -.3l.9 5c3 1 4.8 -.9 7.8 -.2z`;
  }

  // ---------- Werft-Riss: Unterwasserschiff, Spanten, Maßlinie ----------
  let under = '', scale = '', marks = '', box = `0 0 ${W} ${H}`;
  if (o.plan) {
    const dr = 6.6 + c * 0.85, yk0 = WL + dr;
    under = `<path class="under" d="M${p(x0 + L * 0.05, WL)}L${p(x0 + L * 0.075, yk0)}H${f(x1 - L * 0.17)}C${p(x1 - L * 0.08, yk0)} ${p(x1 - L * 0.055, WL + dr * 0.45)} ${p(x1 - L * 0.048, WL)}Z"/><path class="under" d="M${p(x0 + L * 0.044, WL - 2)}L${p(x0 + L * 0.068, yk0)}h-4.4L${p(x0 + L * 0.02, WL + 1)}z"/>`;
    for (let i = 1; i < 14; i++) { const t = 0.07 + (0.84 * i) / 14; frames += `M${p(X(t), Y(t))}V${f(yk0 - (t > 0.82 ? (t - 0.82) * dr * 4 : 0))}`; }
    scale = `<path class="scale" d="M${p(x0, H - 1.6)}H${f(x1)}M${p(x0, H - 2.8)}v2.4M${p(x1, H - 2.8)}v2.4${Array.from({ length: 9 }, (_, i) => `M${p(x0 + (L * (i + 1)) / 10, H - 2.1)}v1`).join('')}"/>`;
    const n = Math.max(0, Math.min(5, o.posts ?? 0));
    for (let i = 0; i < n; i++) { const t = n === 1 ? 0.14 : 0.12 + (0.76 * i) / (n - 1), y = (t < qt ? yA(t) : t > ft ? yF(t) : Y(t)) - 5.6, x = X(t); marks += `<path class="post" d="M${p(x, y + 3.3)}V${f(y + 5.6)}"/><circle class="post" cx="${f(x)}" cy="${f(y)}" r="3.3"/><text class="post" x="${f(x)}" y="${f(y + 1.35)}">${i + 1}</text>`; }
    const hi = Math.min(...mt.map((_, m) => Y(mt[m]) - mh[m] * 1.03)) - 2;
    box = `${f(x0 - 12)} ${f(hi)} ${f(ex + 2 - (x0 - 12))} ${f(H - hi)}`;
  }
  const path = (k: string, d: string) => (d ? `<path class="${k}" d="${d}"/>` : '');
  const wake = o.mini ? '' : path('wake', `M${p(x0 - 12, WL + 1.6)}q5 -1.8 10 0t10 0M${p(x1 - 9, WL + 1.4)}q4 -3 8 -1.4t9 1.2M${p(x0 + 6, WL + 4.4)}q7 -1.8 14 0t14 0t14 0M${p(x1 - 22, WL + 4.8)}q6 -1.6 12 0t12 0`);
  const title = o.title ? `<title>${o.title.replace(/[<&>]/g, '')}</title>` : '';
  return `<svg class="nx-ship riss${o.plan ? ' plan' : ''}${o.cls ? ` ${o.cls}` : ''} c${c}" viewBox="${box}" role="img" aria-hidden="${o.title ? 'false' : 'true'}">${title}${under}`
    + `<g class="mast">${spars}</g><g class="sail">${sails}</g>${path('shade', shade)}${path('seam', seams)}${path('yard', yards)}${path('tops', tops)}`
    + `${path('beak', beak)}${hull}${path('body', body)}${path('plank', planks)}${path('frame', frames)}${path('wale', wales)}<g class="ports">${ports}</g>${path('gun', guns)}${path('trim', trim)}${path('gilt', gilt)}${glass ? `<g class="glass">${glass}</g>` : ''}`
    + `${path('rig', rig)}${path('pennant', flags)}${wake}${scale}${marks}</svg>`;
}
