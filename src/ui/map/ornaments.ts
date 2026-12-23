// 6.0 – Ornamente der Seekarte: Windrose, Galeone, Seeschlange, Krake, Wal, Kartusche, Maßstab. Alles eigene Zeichnungen aus Federstrichen
// (Kupferstich-Handschrift: Umriss mit Schattenseite, Schuppen und Schraffur), keine Bilddateien. Farben kommen vom Aufrufer.
import { FELL, G2, hatchIn, noise1, pen, rng, spacedText, spacedWidth } from './ink';

export interface OrnInk {
  /** Tusche der Umrisse */ ink: string;
  /** dünne Tusche (Schraffur) */ fine: string;
  /** Grundton der Flächen (verdeckt Linien darunter) */ body: string;
  /** dunkle Hälfte der Windrose, Schatten */ shade: string;
  /** Goldton */ gold: string;
  /** Akzent (Nordnadel, Wimpel) */ accent: string;
}

// ---------- Windrose ----------

/** Bourbonische Lilie über dem Nordstrahl; Ursprung = Fuß der Lilie, Höhe = 1 */
function fleur(g: G2, x: number, y: number, k: number, fill: string, line: string): void {
  g.save(); g.translate(x, y); g.scale(k, k);
  g.beginPath();
  g.moveTo(0, -1); g.bezierCurveTo(0.2, -0.78, 0.2, -0.52, 0.07, -0.26); g.lineTo(-0.07, -0.26); g.bezierCurveTo(-0.2, -0.52, -0.2, -0.78, 0, -1); g.closePath();
  for (const s of [-1, 1]) {
    g.moveTo(s * 0.08, -0.24); g.bezierCurveTo(s * 0.12, -0.52, s * 0.3, -0.74, s * 0.45, -0.62); g.bezierCurveTo(s * 0.56, -0.52, s * 0.46, -0.36, s * 0.34, -0.42);
    g.bezierCurveTo(s * 0.42, -0.5, s * 0.34, -0.54, s * 0.28, -0.46); g.bezierCurveTo(s * 0.2, -0.36, s * 0.18, -0.3, s * 0.16, -0.22); g.closePath();
  }
  g.rect(-0.21, -0.24, 0.42, 0.08);
  g.moveTo(-0.08, -0.15); g.lineTo(0.08, -0.15); g.lineTo(0, 0.05); g.closePath();
  g.fillStyle = fill; g.fill();
  g.lineWidth = 0.03; g.strokeStyle = line; g.stroke();
  g.restore();
}

/** Windrose mit 32 Strichen, Gradring, Lilie im Norden und Kreuz im Osten. `r` = Radius der langen Strahlen */
export function compassRose(g: G2, x: number, y: number, r: number, c: OrnInk, o: { letters?: boolean; rings?: boolean; lang?: boolean } = {}): void {
  g.save();
  g.translate(x, y);
  g.lineJoin = 'miter'; g.miterLimit = 8;
  if (o.rings !== false) {
    // Gradring: zwei Kreise, dazwischen abwechselnd gefüllte Felder zu 5°
    g.strokeStyle = c.ink; g.lineWidth = Math.max(0.6, r * 0.009);
    for (const q of [0.66, 0.71, 0.735]) { g.beginPath(); g.arc(0, 0, r * q, 0, 6.2832); g.stroke(); }
    g.fillStyle = c.ink;
    for (let k = 0; k < 36; k++) { const a = (k / 36) * 6.28319; g.beginPath(); g.arc(0, 0, r * 0.71, a, a + 0.0873); g.arc(0, 0, r * 0.66, a + 0.0873, a, true); g.closePath(); g.fill(); }
  }
  // Strahlen: von den feinen Achtelstrichen zu den vier Hauptstrahlen, jeder in heller und dunkler Hälfte
  const star = (n: number, off: number, len: number, waist: number, light: string, dark: string) => {
    const half = Math.PI / n;
    for (let k = 0; k < n; k++) {
      const a = off + (k / n) * 6.28319 - Math.PI / 2;
      const tx = Math.cos(a) * len, ty = Math.sin(a) * len;
      const lx = Math.cos(a - half * 1) * waist, ly = Math.sin(a - half) * waist, rx = Math.cos(a + half) * waist, ry = Math.sin(a + half) * waist;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(lx, ly); g.lineTo(tx, ty); g.closePath(); g.fillStyle = light; g.fill();
      g.beginPath(); g.moveTo(0, 0); g.lineTo(rx, ry); g.lineTo(tx, ty); g.closePath(); g.fillStyle = dark; g.fill();
      g.beginPath(); g.moveTo(lx, ly); g.lineTo(tx, ty); g.lineTo(rx, ry); g.lineWidth = Math.max(0.5, r * 0.008); g.strokeStyle = c.ink; g.stroke();
    }
  };
  star(16, Math.PI / 16, r * 0.6, r * 0.2, c.body, c.fine);
  star(8, Math.PI / 8, r * 0.64, r * 0.2, c.body, c.shade);
  star(4, Math.PI / 4, r * 0.8, r * 0.17, c.body, c.gold);
  star(4, 0, r, r * 0.165, c.body, c.shade);
  // Rosette in der Mitte
  g.beginPath(); g.arc(0, 0, r * 0.13, 0, 6.2832); g.fillStyle = c.body; g.fill(); g.strokeStyle = c.ink; g.lineWidth = Math.max(0.6, r * 0.012); g.stroke();
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.28319; g.beginPath(); g.ellipse(Math.cos(a) * r * 0.066, Math.sin(a) * r * 0.066, r * 0.05, r * 0.02, a, 0, 6.2832); g.fillStyle = k % 2 ? c.gold : c.accent; g.fill(); }
  g.beginPath(); g.arc(0, 0, r * 0.022, 0, 6.2832); g.fillStyle = c.ink; g.fill();
  fleur(g, 0, -r * 1.0, r * 0.3, c.accent, c.ink);
  // Kreuz im Osten (nach altem Brauch Richtung Sonnenaufgang)
  const e = r * 1.1;
  g.fillStyle = c.gold; g.beginPath();
  g.rect(e - r * 0.055, -r * 0.012, r * 0.11, r * 0.024); g.rect(e - r * 0.012, -r * 0.055, r * 0.024, r * 0.11); g.fill();
  if (o.letters !== false) {
    g.font = `400 ${Math.max(8, r * 0.17)}px ${FELL}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = c.ink;
    g.fillText('O', r * 1.25, r * 0.01); g.fillText('S', 0, r * 1.13); g.fillText('W', -r * 1.15, r * 0.01); g.fillText('N', 0, -r * 1.42);
  }
  g.restore();
}

// ---------- Schlauchkörper (Schlange, Fangarme) ----------

/** Körper entlang einer Mittellinie: Grundfläche, Schuppen, Bauchschraffur, Umriss */
function tube(g: G2, sp: number[], w: (t: number) => number, c: OrnInk, o: { scales?: boolean; suckers?: 1 | -1 | 0; fin?: 1 | -1 | 0; seed?: number; line?: number } = {}): void {
  const n = sp.length >> 1, L: number[] = [], R: number[] = [], nx: number[] = [], ny: number[] = [], ws: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = sp[b * 2] - sp[a * 2], dy = sp[b * 2 + 1] - sp[a * 2 + 1], l = Math.hypot(dx, dy) || 1, ww = w(i / (n - 1));
    nx[i] = dy / l; ny[i] = -dx / l; ws[i] = ww;
    L.push(sp[i * 2] + nx[i] * ww, sp[i * 2 + 1] + ny[i] * ww); R.push(sp[i * 2] - nx[i] * ww, sp[i * 2 + 1] - ny[i] * ww);
  }
  const line = o.line ?? 1;
  // Rückenflosse
  if (o.fin) {
    g.fillStyle = c.accent; g.strokeStyle = c.ink; g.lineWidth = line * 0.55;
    const S = o.fin > 0 ? L : R;
    g.beginPath();
    for (let i = 2; i < n - 2; i += 3) {
      const h = ws[i] * 0.75, ex = S[i * 2] + nx[i] * h * o.fin, ey = S[i * 2 + 1] + ny[i] * h * o.fin;
      const j = Math.min(n - 1, i + 3);
      g.moveTo(S[i * 2 - 2], S[i * 2 - 1]); g.quadraticCurveTo(ex, ey, ex + (sp[j * 2] - sp[i * 2]) * 0.5, ey + (sp[j * 2 + 1] - sp[i * 2 + 1]) * 0.5); g.lineTo(S[j * 2], S[j * 2 + 1]); g.closePath();
    }
    g.fill(); g.stroke();
  }
  g.beginPath(); g.moveTo(L[0], L[1]);
  for (let i = 1; i < n; i++) g.lineTo(L[i * 2], L[i * 2 + 1]);
  for (let i = n - 1; i >= 0; i--) g.lineTo(R[i * 2], R[i * 2 + 1]);
  g.closePath(); g.fillStyle = c.body; g.fill();
  g.strokeStyle = c.fine; g.lineWidth = line * 0.5; g.lineCap = 'round';
  // Schuppen: versetzte Bögen
  if (o.scales) {
    g.beginPath();
    for (let i = 1; i < n - 1; i++) {
      const rows = 4, ww = ws[i];
      if (ww < 2.4 * line) continue;
      for (let q = 0; q < rows; q++) {
        const u = -0.72 + ((q + (i % 2) * 0.5) / rows) * 1.5, rr = ww * 0.24;
        const x = sp[i * 2] + nx[i] * ww * u, y = sp[i * 2 + 1] + ny[i] * ww * u, a = Math.atan2(ny[i], nx[i]);
        g.moveTo(x + Math.cos(a - 1.4) * rr, y + Math.sin(a - 1.4) * rr); g.arc(x, y, rr, a - 1.4, a + 1.4);
      }
    }
    g.stroke();
  }
  // Schraffur an der Unterseite (Licht von oben links)
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const s = ny[i] > 0 || (ny[i] === 0 && nx[i] > 0) ? 1 : -1, ww = ws[i];
    g.moveTo(sp[i * 2] + nx[i] * ww * s, sp[i * 2 + 1] + ny[i] * ww * s); g.lineTo(sp[i * 2] + nx[i] * ww * s * 0.42, sp[i * 2 + 1] + ny[i] * ww * s * 0.42);
  }
  g.stroke();
  if (o.suckers) {
    g.fillStyle = c.body; g.lineWidth = line * 0.5; g.strokeStyle = c.ink;
    for (let i = 1; i < n - 1; i += 1) { const ww = ws[i]; if (ww < 1.4 * line) continue; g.beginPath(); g.arc(sp[i * 2] + nx[i] * ww * 0.6 * o.suckers, sp[i * 2 + 1] + ny[i] * ww * 0.6 * o.suckers, ww * 0.26, 0, 6.2832); g.fill(); g.stroke(); }
  }
  g.fillStyle = c.ink;
  pen(g, L, false, line * 1.05, { seed: (o.seed ?? 3) + 1, wob: 0.2, taper: 0.3 });
  pen(g, R, false, line * 1.05, { seed: (o.seed ?? 3) + 2, wob: 0.2, taper: 0.3 });
}
const curve = (n: number, f: (t: number) => [number, number]): number[] => { const o: number[] = []; for (let i = 0; i <= n; i++) o.push(...f(i / n)); return o; };

/** Kabbelwasser um einen auftauchenden Körper */
function ripples(g: G2, x: number, y: number, w: number, c: OrnInk, line = 1): void {
  g.strokeStyle = c.ink; g.lineWidth = line * 0.7; g.lineCap = 'round'; g.beginPath();
  g.moveTo(x - w, y + 1); g.quadraticCurveTo(x - w * 0.6, y - 4, x - w * 0.2, y); g.quadraticCurveTo(x + w * 0.2, y + 4, x + w * 0.6, y - 1); g.quadraticCurveTo(x + w * 0.85, y - 3, x + w, y + 0.5);
  g.moveTo(x - w * 0.8, y + 5); g.quadraticCurveTo(x - w * 0.3, y + 2, x, y + 5.4); g.quadraticCurveTo(x + w * 0.35, y + 8.6, x + w * 0.75, y + 5);
  g.moveTo(x - w * 0.45, y + 9.4); g.quadraticCurveTo(x, y + 6.8, x + w * 0.4, y + 9.6);
  g.stroke();
}

/** Seeschlange mit drei Buckeln, rund 200 Einheiten breit; Ursprung = Wasserlinie unter dem mittleren Buckel */
export function serpent(g: G2, x: number, y: number, k: number, c: OrnInk, flip = false): void {
  g.save(); g.translate(x, y); g.scale(flip ? -k : k, k);
  const hump = (cx: number, r: number, h: number, w: number, s: number) => {
    tube(g, curve(22, (t) => { const a = Math.PI * (1 - t); return [cx + Math.cos(a) * r, -Math.sin(a) * h + 5]; }), (t) => w * (0.82 + 0.18 * Math.sin(t * Math.PI)), c, { scales: true, fin: 1, seed: s, line: 1.1 });
    ripples(g, cx - r, 4, 15, c); ripples(g, cx + r, 4, 15, c);
  };
  // Schwanz mit Fluke
  tube(g, curve(20, (t) => [92 + t * 22 + Math.sin(t * 3.1) * 5, 5 - t * 46]), (t) => 7.4 * (1 - t * 0.86), c, { scales: true, seed: 20, line: 1.1 });
  g.beginPath(); g.moveTo(113, -40); g.bezierCurveTo(104, -52, 100, -62, 108, -70); g.bezierCurveTo(112, -62, 116, -58, 119, -54); g.bezierCurveTo(123, -62, 131, -68, 141, -66); g.bezierCurveTo(140, -54, 130, -44, 116, -39); g.closePath();
  g.fillStyle = c.accent; g.fill(); g.strokeStyle = c.ink; g.lineWidth = 1.1; g.stroke();
  g.beginPath(); g.moveTo(115, -42); g.lineTo(109, -62); g.moveTo(117, -43); g.lineTo(133, -61); g.moveTo(116.5, -42.5); g.lineTo(122, -56); g.lineWidth = 0.5; g.stroke();
  ripples(g, 92, 5, 15, c);
  hump(58, 21, 34, 9.4, 11);
  hump(0, 25, 47, 11.6, 12);
  // Hals und Kopf
  const neck = curve(30, (t) => { const a = t * t * (3 - 2 * t); return [-52 - Math.sin(t * Math.PI) * 13 - a * 14, 5 - t * 84]; });
  tube(g, neck, (t) => 12.4 - t * 4.8, c, { scales: true, fin: -1, seed: 13, line: 1.15 });
  ripples(g, -53, 5, 20, c);
  g.save(); g.translate(-66, -84); g.rotate(-0.12);
  // Kinnlade, Zunge, Oberkopf
  g.beginPath(); g.moveTo(4, 8); g.bezierCurveTo(-10, 15, -26, 15, -39, 10); g.bezierCurveTo(-33, 8, -28, 5, -22, 3); g.lineTo(4, 0); g.closePath(); g.fillStyle = c.body; g.fill(); g.strokeStyle = c.ink; g.lineWidth = 1.2; g.stroke();
  g.beginPath(); g.moveTo(-20, 5); g.bezierCurveTo(-34, 1, -40, 8, -50, 3); g.moveTo(-50, 3); g.lineTo(-57, 0); g.moveTo(-50, 3); g.lineTo(-56, 7); g.strokeStyle = c.accent; g.lineWidth = 1.5; g.stroke();
  g.beginPath(); g.moveTo(10, 6); g.bezierCurveTo(14, -10, 2, -20, -12, -17); g.bezierCurveTo(-20, -15, -24, -9, -32, -8); g.bezierCurveTo(-41, -9, -48, -7, -49, -2); g.bezierCurveTo(-46, 1, -38, 1, -28, 2); g.bezierCurveTo(-16, 4, -6, 8, 10, 6); g.closePath();
  g.fillStyle = c.body; g.fill(); g.strokeStyle = c.ink; g.lineWidth = 1.3; g.stroke();
  // Zähne
  g.beginPath(); for (let q = 0; q < 6; q++) { const tx = -44 + q * 5; g.moveTo(tx, 0.4); g.lineTo(tx + 1.5, 4.6); g.lineTo(tx + 3, 0.8); } g.fillStyle = c.body; g.fill(); g.lineWidth = 0.6; g.stroke();
  // Auge, Nüster, Braue, Ohrflosse
  g.beginPath(); g.arc(-14, -8, 2.9, 0, 6.2832); g.fillStyle = c.gold; g.fill(); g.lineWidth = 0.8; g.stroke();
  g.beginPath(); g.ellipse(-14.4, -8, 0.8, 2.2, 0, 0, 6.2832); g.fillStyle = c.ink; g.fill();
  g.beginPath(); g.arc(-43.5, -4.4, 0.9, 0, 6.2832); g.fill();
  g.beginPath(); g.moveTo(-20, -11.5); g.quadraticCurveTo(-14, -14.4, -8, -11); g.lineWidth = 1; g.stroke();
  g.beginPath(); g.moveTo(-2, -14); g.bezierCurveTo(4, -28, 14, -32, 22, -30); g.bezierCurveTo(18, -25, 19, -21, 24, -17); g.bezierCurveTo(17, -15, 16, -10, 20, -5); g.bezierCurveTo(12, -5, 6, -3, 3, -1); g.closePath(); g.fillStyle = c.accent; g.fill(); g.lineWidth = 1; g.stroke();
  g.beginPath(); g.moveTo(1, -11); g.lineTo(20, -28); g.moveTo(3, -8); g.lineTo(22, -17); g.moveTo(4, -4); g.lineTo(18, -6); g.lineWidth = 0.5; g.stroke();
  g.strokeStyle = c.fine; g.beginPath(); for (let q = 0; q < 6; q++) { g.moveTo(-32 + q * 6, -1); g.lineTo(-29 + q * 6, -4.5); } g.stroke();
  g.restore();
  g.restore();
}

/** Krake, der aus der Tiefe greift, rund 190 Einheiten breit; Ursprung = Wasserlinie unter dem Kopf */
export function kraken(g: G2, x: number, y: number, k: number, c: OrnInk, flip = false): void {
  g.save(); g.translate(x, y); g.scale(flip ? -k : k, k);
  const arm = (bx: number, h: number, lean: number, curl: number, w: number, s: number, side: 1 | -1) => {
    const pts = curve(34, (t) => {
      const up = Math.min(1, t / 0.62), r = curl;
      if (t < 0.62) return [bx + lean * (up * up) * 0.8 + Math.sin(up * 2.6) * 6 * side, 5 - h * up];
      const q = (t - 0.62) / 0.38, a = (side > 0 ? Math.PI : 0) + side * q * 5.4, rr = r * (1 - q * 0.72);
      const x0 = bx + lean * 0.8 + Math.sin(2.6) * 6 * side, y0 = 5 - h;
      return [x0 + side * r + Math.cos(a) * rr, y0 + Math.sin(a) * rr * (1)];
    });
    tube(g, pts, (t) => w * Math.pow(1 - t, 0.62) + 0.7, c, { suckers: side > 0 ? -1 : 1, seed: s, line: 1 });
    ripples(g, bx, 5, w * 1.5 + 4, c, 0.9);
  };
  arm(-70, 46, -10, 9, 5.6, 31, -1);
  arm(72, 40, 12, 9, 5.2, 32, 1);
  arm(-46, 78, -14, 12, 7.2, 33, -1);
  arm(48, 84, 12, 13, 7.4, 34, 1);
  // Mantel
  const body: number[] = curve(40, (t) => { const a = Math.PI * (1.06 - t * 1.12); return [Math.cos(a) * (25 + 6 * Math.sin(a) ** 2), 6 - Math.max(-0.05, Math.sin(a)) * 74 - Math.sin(a) ** 8 * 10]; });
  g.beginPath(); for (let i = 0; i < body.length; i += 2) { if (i) g.lineTo(body[i], body[i + 1]); else g.moveTo(body[0], body[1]); } g.closePath(); g.fillStyle = c.body; g.fill();
  g.strokeStyle = c.fine;
  hatchIn(g, () => { g.beginPath(); g.moveTo(8, 8); g.bezierCurveTo(16, -20, 18, -50, 6, -80); g.lineTo(40, -70); g.lineTo(40, 10); g.closePath(); }, 0, -84, 34, 92, 3, 0.55, 0.55);
  // Falten und Flecken
  g.beginPath(); g.moveTo(-14, -66); g.quadraticCurveTo(-20, -50, -17, -38); g.moveTo(-5, -74); g.quadraticCurveTo(-9, -58, -6, -46); g.moveTo(6, -72); g.quadraticCurveTo(4, -58, 8, -48); g.lineWidth = 0.7; g.stroke();
  const r = rng(5); g.beginPath(); for (let q = 0; q < 16; q++) { const px = -18 + r() * 34, py = -74 + r() * 34, s = 0.8 + r() * 1.6; g.moveTo(px + s, py); g.arc(px, py, s, 0, 6.2832); } g.stroke();
  g.fillStyle = c.ink; pen(g, body, false, 1.5, { seed: 44, wob: 0.3 });
  // Augen
  for (const s of [-1, 1]) {
    g.beginPath(); g.ellipse(s * 12.5, -21, 6.6, 5.4, s * 0.3, 0, 6.2832); g.fillStyle = c.gold; g.fill(); g.strokeStyle = c.ink; g.lineWidth = 1.1; g.stroke();
    g.beginPath(); g.ellipse(s * 12.5, -21, 4.4, 1.5, s * 0.3, 0, 6.2832); g.fillStyle = c.ink; g.fill();
    g.beginPath(); g.moveTo(s * 5, -29); g.quadraticCurveTo(s * 13, -32, s * 21, -25); g.lineWidth = 1.7; g.stroke();
  }
  ripples(g, 0, 6, 34, c, 1.1);
  arm(-24, 30, -6, 7, 6, 35, -1);
  arm(26, 26, 8, 7, 5.6, 36, 1);
  g.restore();
}

/** Blasender Wal, rund 130 Einheiten lang; Ursprung = Wasserlinie */
export function whale(g: G2, x: number, y: number, k: number, c: OrnInk, flip = false): void {
  g.save(); g.translate(x, y); g.scale(flip ? -k : k, k);
  const back = () => { g.beginPath(); g.moveTo(-64, 6); g.bezierCurveTo(-68, -18, -52, -36, -24, -37); g.bezierCurveTo(8, -38, 26, -22, 44, -10); g.bezierCurveTo(52, -6, 58, -12, 62, -24); g.bezierCurveTo(56, -34, 44, -38, 38, -46); g.bezierCurveTo(50, -46, 60, -42, 66, -34); g.bezierCurveTo(70, -44, 80, -50, 92, -48); g.bezierCurveTo(86, -40, 76, -34, 70, -25); g.bezierCurveTo(68, -8, 58, 6, 40, 8); g.bezierCurveTo(10, 12, -40, 12, -64, 6); g.closePath(); };
  back(); g.fillStyle = c.body; g.fill();
  g.strokeStyle = c.fine; hatchIn(g, () => { g.beginPath(); g.moveTo(-66, 8); g.bezierCurveTo(-30, -14, 20, -10, 48, -4); g.lineTo(60, 14); g.lineTo(-66, 14); g.closePath(); }, -66, -14, 126, 28, 3, 0.35, 0.55);
  back(); g.strokeStyle = c.ink; g.lineWidth = 1.4; g.stroke();
  // Maul, Bartenfurchen, Auge, Seepocken, Flosse
  g.beginPath(); g.moveTo(-65, -3); g.bezierCurveTo(-52, -12, -40, -6, -28, -12); g.lineWidth = 1.1; g.stroke();
  g.lineWidth = 0.55; g.beginPath(); for (let q = 0; q < 6; q++) { g.moveTo(-60 + q * 5, 0 + q * 0.6); g.quadraticCurveTo(-40 + q * 6, 0 + q, -22 + q * 6, 6); } g.stroke();
  g.beginPath(); g.arc(-26, -17, 1.9, 0, 6.2832); g.fillStyle = c.ink; g.fill(); g.beginPath(); g.arc(-26, -17, 4, 3.6, 5.8); g.lineWidth = 0.8; g.stroke();
  g.beginPath(); g.moveTo(-8, 2); g.bezierCurveTo(2, 4, 14, 14, 16, 24); g.bezierCurveTo(4, 22, -10, 16, -14, 6); g.closePath(); g.fillStyle = c.body; g.fill(); g.lineWidth = 1.1; g.stroke();
  // Blas
  g.lineWidth = 0.9; g.beginPath();
  for (const s of [-1, 1]) for (let q = 0; q < 4; q++) { g.moveTo(-36 + s * 0.6, -38); g.bezierCurveTo(-36 + s * (3 + q * 3), -58 - q * 3, -36 + s * (8 + q * 6), -66 + q * 3, -36 + s * (12 + q * 6), -56 + q * 9); }
  g.stroke();
  ripples(g, -40, 9, 30, c); ripples(g, 24, 11, 28, c);
  g.restore();
}

/** Galeone unter vollen Segeln, rund 130 Einheiten breit; Ursprung = Wasserlinie mittschiffs; segelt nach rechts */
export function galleon(g: G2, x: number, y: number, k: number, c: OrnInk, flip = false): void {
  g.save(); g.translate(x, y); g.scale(flip ? -k : k, k);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const L = (w: number) => { g.strokeStyle = c.ink; g.lineWidth = w; };
  // Masten und Bugspriet, Stage
  L(1.6); g.beginPath(); g.moveTo(-34, -20); g.lineTo(-37, -84); g.moveTo(-2, -18); g.lineTo(-3, -112); g.moveTo(30, -18); g.lineTo(31, -94); g.moveTo(44, -20); g.lineTo(76, -40); g.stroke();
  L(0.45); g.beginPath(); g.moveTo(31, -94); g.lineTo(76, -40); g.moveTo(-3, -110); g.lineTo(31, -80); g.moveTo(-37, -82); g.lineTo(-3, -98); g.moveTo(31, -62); g.lineTo(66, -34);
  for (const [mx, top] of [[-3, -92], [31, -76], [-36, -66]] as const) for (const s of [-10, -6, 6, 10]) { g.moveTo(mx, top); g.lineTo(mx + s, -20); }
  g.stroke();
  // Segel: gebläht nach rechts, unten breiter; Stoffbahnen als feine Bögen
  const sail = (mx: number, y0: number, y1: number, w0: number, w1: number, belly: number, mark?: boolean) => {
    const p = () => { g.beginPath(); g.moveTo(mx - w0, y0); g.quadraticCurveTo(mx, y0 - 2.5, mx + w0, y0); g.bezierCurveTo(mx + w0 + belly, y0 + (y1 - y0) * 0.35, mx + w1 + belly, y0 + (y1 - y0) * 0.75, mx + w1, y1); g.quadraticCurveTo(mx + belly * 0.3, y1 - 5, mx - w1, y1); g.bezierCurveTo(mx - w1 + belly * 0.8, y0 + (y1 - y0) * 0.7, mx - w0 + belly * 0.8, y0 + (y1 - y0) * 0.3, mx - w0, y0); g.closePath(); };
    p(); g.fillStyle = c.body; g.fill();
    g.save(); p(); g.clip();
    g.strokeStyle = c.fine; g.lineWidth = 0.5; g.beginPath();
    for (let q = 1; q < 6; q++) { const u = q / 6, a = mx - w0 + u * 2 * w0, b = mx - w1 + u * 2 * w1; g.moveTo(a, y0 - 3); g.bezierCurveTo(a + belly * 0.9, y0 + (y1 - y0) * 0.35, b + belly * 0.9, y0 + (y1 - y0) * 0.7, b, y1); }
    g.stroke();
    hatchIn(g, () => { g.beginPath(); g.rect(mx - w1 - 2, y1 - (y1 - y0) * 0.36, w1 * 1.1, (y1 - y0) * 0.4); }, mx - w1, y1 - (y1 - y0) * 0.36, w1 * 1.1, (y1 - y0) * 0.4, 1.9, -0.7, 0.4);
    if (mark) { g.fillStyle = c.accent; g.beginPath(); const cx = mx + belly * 0.62, cy = (y0 + y1) / 2; g.moveTo(cx - 6, cy + 5); g.lineTo(cx - 7, cy - 4); g.lineTo(cx - 3, cy); g.lineTo(cx, cy - 7); g.lineTo(cx + 3, cy); g.lineTo(cx + 7, cy - 4); g.lineTo(cx + 6, cy + 5); g.closePath(); g.fill(); }
    g.restore();
    p(); L(1.05); g.stroke();
    L(1.5); g.beginPath(); g.moveTo(mx - w0 - 2, y0); g.quadraticCurveTo(mx, y0 - 2.5, mx + w0 + 2, y0); g.stroke();
  };
  sail(31, -88, -72, 8, 10, 6); sail(31, -68, -34, 13, 16, 9);
  sail(-3, -106, -88, 9, 11, 7); sail(-3, -84, -62, 14, 16, 9); sail(-3, -58, -28, 18, 20, 11, true);
  sail(-37, -78, -62, 7, 9, 6);
  // Besansegel (Rute) und Blinde
  g.beginPath(); g.moveTo(-58, -30); g.quadraticCurveTo(-34, -40, -22, -62); g.quadraticCurveTo(-24, -40, -30, -28); g.closePath(); g.fillStyle = c.body; g.fill(); L(1); g.stroke();
  g.beginPath(); g.moveTo(58, -26); g.lineTo(74, -34); g.bezierCurveTo(80, -26, 78, -20, 74, -16); g.lineTo(58, -12); g.bezierCurveTo(63, -17, 62, -22, 58, -26); g.closePath(); g.fillStyle = c.body; g.fill(); L(0.9); g.stroke();
  // Rumpf mit hohem Heck
  const hull = () => { g.beginPath(); g.moveTo(-62, -42); g.lineTo(-44, -38); g.lineTo(-43, -30); g.lineTo(-24, -27); g.lineTo(-22, -20); g.bezierCurveTo(0, -15, 16, -15, 27, -19); g.lineTo(29, -25); g.lineTo(46, -27); g.bezierCurveTo(50, -24, 54, -23, 62, -26); g.bezierCurveTo(56, -14, 48, 0, 36, 6); g.lineTo(-48, 6); g.bezierCurveTo(-56, -8, -58, -26, -62, -42); g.closePath(); };
  hull(); g.fillStyle = c.body; g.fill();
  g.strokeStyle = c.fine; hatchIn(g, () => { hull(); }, -64, -12, 122, 20, 1.8, 0, 0.5);
  hull(); L(1.5); g.stroke();
  L(0.8); g.beginPath(); g.moveTo(-59, -31); g.bezierCurveTo(-30, -14, 14, -8, 52, -19); g.moveTo(-57, -22); g.bezierCurveTo(-28, -8, 14, -3, 48, -11); g.stroke();
  g.fillStyle = c.ink; for (let q = 0; q < 8; q++) { const px = -40 + q * 10.4, py = -14 + Math.sin((q / 7) * Math.PI) * 5.4; g.fillRect(px, py, 3.4, 3.4); }
  g.fillStyle = c.gold; for (let q = 0; q < 3; q++) g.fillRect(-58 + q * 5, -36.6 + q * 1.2, 3, 4);
  // Flaggen
  const flag = (fx: number, fy: number, l: number) => { g.beginPath(); g.moveTo(fx, fy); g.bezierCurveTo(fx + l * 0.35, fy - 4, fx + l * 0.6, fy + 3, fx + l, fy - 1.5); g.lineTo(fx + l * 0.86, fy + 2.4); g.lineTo(fx + l, fy + 5.4); g.bezierCurveTo(fx + l * 0.6, fy + 9, fx + l * 0.35, fy + 2.4, fx, fy + 6.4); g.closePath(); g.fillStyle = c.accent; g.fill(); L(0.7); g.stroke(); };
  flag(-3, -119, 22); flag(31, -100, 16); flag(-37, -90, 15);
  g.beginPath(); g.moveTo(-61, -42); g.lineTo(-64, -58); L(1); g.stroke(); flag(-64, -58, -18);
  // Bugwelle und Kielwasser
  L(0.9); g.beginPath();
  g.moveTo(-70, 7); g.quadraticCurveTo(-54, 2, -40, 7); g.quadraticCurveTo(-26, 11, -10, 6.4); g.quadraticCurveTo(6, 2, 22, 7); g.quadraticCurveTo(36, 11, 50, 3); g.quadraticCurveTo(56, -1, 60, 4); g.quadraticCurveTo(66, 9, 76, 6);
  g.moveTo(-58, 12); g.quadraticCurveTo(-40, 8, -22, 12.4); g.quadraticCurveTo(-4, 16, 14, 11.6); g.quadraticCurveTo(32, 8, 52, 12.6);
  g.moveTo(-34, 17); g.quadraticCurveTo(-14, 14, 4, 17.4); g.quadraticCurveTo(16, 19, 30, 16.6); g.stroke();
  g.restore();
}

// ---------- Kartusche, Maßstab ----------

/** Aufgerolltes Schriftband als Titelfeld: Mitte (x, y), Breite, Höhe */
export function cartouche(g: G2, x: number, y: number, w: number, h: number, c: OrnInk, title: string, sub: string, size: number): void {
  const x0 = x - w / 2, y0 = y - h / 2, cur = h * 0.3;
  g.save();
  // hintere Enden
  for (const s of [-1, 1]) {
    const ex = s < 0 ? x0 : x0 + w;
    g.beginPath(); g.moveTo(ex - s * cur * 0.6, y0 + h * 0.2); g.lineTo(ex + s * cur * 1.25, y0 + h * 0.3); g.lineTo(ex + s * cur * 0.75, y0 + h * 0.66); g.lineTo(ex + s * cur * 1.25, y0 + h * 1.04); g.lineTo(ex - s * cur * 0.6, y0 + h * 1.12); g.closePath();
    g.fillStyle = c.shade; g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1; g.strokeStyle = c.ink; g.lineWidth = 1.1; g.stroke();
    g.beginPath(); g.moveTo(ex, y0 + h); g.lineTo(ex - s * cur * 0.6, y0 + h * 1.12); g.lineTo(ex - s * cur * 0.6, y0 + h); g.closePath(); g.fillStyle = c.ink; g.fill();
  }
  // Feld mit leicht geschwungenen Kanten
  const field = () => { g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo(x0 + w * 0.25, y0 - h * 0.09, x0 + w * 0.75, y0 + h * 0.07, x0 + w, y0 - h * 0.02); g.lineTo(x0 + w, y0 + h); g.bezierCurveTo(x0 + w * 0.75, y0 + h * 1.09, x0 + w * 0.25, y0 + h * 0.93, x0, y0 + h * 1.02); g.closePath(); };
  field(); g.fillStyle = c.body; g.fill();
  g.strokeStyle = c.fine; hatchIn(g, () => { g.beginPath(); g.rect(x0, y0, w * 0.045, h * 1.1); g.rect(x0 + w * 0.955, y0 - h * 0.05, w * 0.045, h * 1.1); }, x0, y0, w, h * 1.1, 2.2, 0.02, 0.5);
  field(); g.strokeStyle = c.ink; g.lineWidth = 1.5; g.stroke();
  g.save(); g.translate(x, y); g.scale(1 - 9 / w, 1 - 9 / h); g.translate(-x, -y); field(); g.lineWidth = 0.7; g.strokeStyle = c.gold; g.stroke(); g.restore();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = c.ink;
  g.font = `400 ${size}px ${FELL}`;
  let sp = size * 0.07;
  const max = w * 0.88, tw = spacedWidth(g, title, sp);
  if (tw > max) { g.font = `400 ${(size * max) / tw}px ${FELL}`; sp *= max / tw; }
  spacedText(g, title, x, y - (sub ? h * 0.13 : 0), sp);
  if (sub) {
    let z = size * 0.44;
    g.font = `400 ${z}px ${FELL}`;
    const sw = g.measureText(sub).width;
    if (sw > max) { z *= max / sw; g.font = `400 ${z}px ${FELL}`; }
    g.fillStyle = c.accent; g.fillText(sub, x, y + h * 0.28);
    // kleine Zierlinie zwischen Titel und Unterzeile
    g.fillStyle = c.gold; g.beginPath(); g.moveTo(x - w * 0.22, y + h * 0.1); g.lineTo(x, y + h * 0.085); g.lineTo(x + w * 0.22, y + h * 0.1); g.lineTo(x, y + h * 0.115); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(x, y + h * 0.05); g.lineTo(x + h * 0.035, y + h * 0.1); g.lineTo(x, y + h * 0.15); g.lineTo(x - h * 0.035, y + h * 0.1); g.closePath(); g.fillStyle = c.accent; g.fill();
  }
  g.restore();
}

/** Maßstab mit wechselnd gefüllten Feldern und Zirkel darüber: `px` = Länge in Bildpunkten, `n` Felder, Beschriftung an den Enden */
export function scaleBar(g: G2, x: number, y: number, px: number, n: number, labels: readonly string[], c: OrnInk, size: number, divider = true): void {
  const h = Math.max(3, size * 0.42);
  g.save();
  g.strokeStyle = c.ink; g.lineWidth = 0.9;
  for (let k = 0; k < n; k++) { g.fillStyle = k % 2 ? c.body : c.ink; g.fillRect(x + (px * k) / n, y, px / n, h); }
  g.strokeRect(x, y, px, h);
  g.font = `400 ${size}px ${FELL}`; g.textAlign = 'center'; g.textBaseline = 'top'; g.fillStyle = c.ink;
  labels.forEach((t, k) => g.fillText(t, x + (px * k) / (labels.length - 1), y + h + 3));
  if (divider) {
    // Stechzirkel über dem Maßstab
    const a = x + px * 0.25, b = x + px * 0.75, top = y - Math.min(px * 0.42, size * 5.6), mx = (a + b) / 2;
    g.fillStyle = c.gold; g.strokeStyle = c.ink; g.lineWidth = 0.8;
    for (const [ex, s] of [[a, -1], [b, 1]] as const) { g.beginPath(); g.moveTo(mx + s * 1.2, top); g.lineTo(mx + s * 4, top + 2); g.lineTo(ex + s * 0.4, y - 1); g.lineTo(ex - s * 0.8, y - 1); g.closePath(); g.fill(); g.stroke(); }
    g.beginPath(); g.arc(mx, top - 1, 4, 0, 6.2832); g.fill(); g.stroke(); g.beginPath(); g.moveTo(mx, top - 5); g.lineTo(mx, top - 11); g.lineWidth = 1.6; g.stroke();
  }
  g.restore();
}

/** Kartenrand: zwei Linien, dazwischen ein Band aus wechselnd gefüllten Feldern (Gradskala) mit Zahlen */
export function gradFrame(g: G2, x0: number, y0: number, x1: number, y1: number, band: number, stepX: number, stepY: number, offX: number, offY: number, c: OrnInk, num?: { x: (px: number) => string; y: (py: number) => string; size: number }): void {
  g.save();
  g.strokeStyle = c.ink;
  g.lineWidth = Math.max(1, band * 0.16); g.strokeRect(x0, y0, x1 - x0, y1 - y0);
  g.lineWidth = Math.max(0.6, band * 0.07); g.strokeRect(x0 + band, y0 + band, x1 - x0 - band * 2, y1 - y0 - band * 2); g.strokeRect(x0 + band * 1.35, y0 + band * 1.35, x1 - x0 - band * 2.7, y1 - y0 - band * 2.7);
  g.fillStyle = c.ink;
  const m = band * 0.24;
  const first = (o: number, a: number, s: number) => o + Math.ceil((a - o) / s) * s;
  let k = 0;
  g.beginPath();
  for (let x = first(offX, x0 + band, stepX), q = Math.round((x - offX) / stepX); x < x1 - band; x += stepX, q++) { if (q & 1) continue; const w = Math.min(stepX, x1 - band - x); g.rect(x, y0 + m, w, band - m * 2); g.rect(x, y1 - band + m, w, band - m * 2); k++; }
  for (let y = first(offY, y0 + band, stepY), q = Math.round((y - offY) / stepY); y < y1 - band; y += stepY, q++) { if (q & 1) continue; const h = Math.min(stepY, y1 - band - y); g.rect(x0 + m, y, band - m * 2, h); g.rect(x1 - band + m, y, band - m * 2, h); k++; }
  g.fill();
  if (num && k) {
    g.font = `400 ${num.size}px ${FELL}`; g.textAlign = 'center'; g.fillStyle = c.ink;
    for (let x = first(offX, x0 + band * 3, stepX * 2); x < x1 - band * 3; x += stepX * 2) { g.textBaseline = 'top'; g.fillText(num.x(x), x, y0 + band * 1.55); g.textBaseline = 'bottom'; g.fillText(num.x(x), x, y1 - band * 1.55); }
    g.textBaseline = 'middle';
    for (let y = first(offY, y0 + band * 3, stepY * 2); y < y1 - band * 3; y += stepY * 2) { g.textAlign = 'left'; g.fillText(num.y(y), x0 + band * 1.6, y); g.textAlign = 'right'; g.fillText(num.y(y), x1 - band * 1.6, y); }
  }
  g.restore();
}

/** Windkopf (pausbäckige Wolke, die bläst) für die Ecken der Weltkarte */
export function windHead(g: G2, x: number, y: number, k: number, c: OrnInk, ang: number): void {
  g.save(); g.translate(x, y); g.rotate(ang); g.scale(k, k);
  // Wolkenkranz
  const cloud = () => { g.beginPath(); for (let q = 0; q < 9; q++) { const a = 1.0 + (q / 9) * 4.4, px = Math.cos(a) * 24 - 4, py = Math.sin(a) * 23; g.moveTo(px + 11, py); g.arc(px, py, 11 + (q % 2) * 2.5, 0, 6.2832); } };
  cloud(); g.strokeStyle = c.ink; g.lineWidth = 2; g.stroke(); cloud(); g.fillStyle = c.body; g.fill();
  g.strokeStyle = c.fine; g.lineWidth = 0.6; g.beginPath(); for (let q = 0; q < 8; q++) { const a = 1.2 + (q / 8) * 4.1, px = Math.cos(a) * 25 - 4, py = Math.sin(a) * 24; g.moveTo(px + 5, py + 1); g.arc(px, py, 5.4, 0.2, 2.4); } g.stroke();
  // Gesicht im Profil nach rechts
  g.beginPath(); g.moveTo(-12, -17); g.bezierCurveTo(0, -24, 14, -18, 15, -8); g.bezierCurveTo(16, -5, 22, -3, 21, 0); g.bezierCurveTo(20, 2, 16, 2, 17, 4); g.lineTo(20, 6); g.lineTo(18, 8.4); g.lineTo(19, 11); g.bezierCurveTo(16, 18, 4, 21, -8, 17); g.bezierCurveTo(-18, 12, -20, -8, -12, -17); g.closePath();
  g.fillStyle = c.body; g.fill(); g.strokeStyle = c.ink; g.lineWidth = 1.2; g.stroke();
  g.beginPath(); g.arc(9, 9, 6.4, 1.6, 5.0); g.moveTo(7, -7); g.quadraticCurveTo(10, -9.4, 13, -7.4); g.moveTo(6.4, -11); g.quadraticCurveTo(10, -13.6, 14, -11); g.lineWidth = 0.9; g.stroke();
  g.beginPath(); g.arc(10.4, -6.6, 1, 0, 6.2832); g.fillStyle = c.ink; g.fill();
  // Locken
  g.lineWidth = 0.8; g.beginPath(); for (let q = 0; q < 6; q++) { const px = -13 + (q % 3) * 6 - q, py = -16 + q * 5; g.moveTo(px + 4, py); g.arc(px, py, 4, 0, 5); } g.stroke();
  // Windstrahlen
  g.lineWidth = 0.8; g.beginPath();
  for (let q = -3; q <= 3; q++) { const e = 60 + (3 - Math.abs(q)) * 14; g.moveTo(24, 7.5 + q * 0.7); g.quadraticCurveTo(24 + e * 0.5, 7.5 + q * 5 + noise1(q, 4) * 3, 24 + e, 7.5 + q * 10); }
  g.stroke();
  g.restore();
}
