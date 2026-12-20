import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type BufferAttribute, type BufferGeometry, type Material, type Mesh } from 'three';
import { detailCanvas, SAIL_MAX_SIDE, texDetail } from './texDetail';
import { markShared, onForget } from './dispose';
import type { SailHeraldry } from './heraldry';

/** Kleiner, fester Zufall, damit Texturen bei jedem Start gleich aussehen */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

let plankCache: CanvasTexture | null = null;

/** Holzplanken in Graustufen (werden über Vertex- oder Materialfarbe eingefärbt) */
export function plankTexture(): CanvasTexture {
  if (plankCache) return plankCache;
  const { c, g } = detailCanvas(256, 256);
  const r = rng(7);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 256);
  const rows = 8, h = 256 / rows;
  for (let i = 0; i < rows; i++) {
    // jede Planke etwas anders getönt
    const tone = 220 + Math.floor(r() * 35);
    g.fillStyle = `rgb(${tone},${tone},${tone})`;
    g.fillRect(0, i * h, 256, h);
    // Maserung
    g.strokeStyle = 'rgba(0,0,0,0.07)';
    g.lineWidth = 1;
    for (let k = 0; k < 5; k++) {
      const y = i * h + 4 + r() * (h - 8);
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= 256; x += 32) g.lineTo(x, y + Math.sin(x * 0.05 + k) * 1.5);
      g.stroke();
    }
    // Stoßfugen versetzt
    const off = (i % 2) * 64 + Math.floor(r() * 30);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let x = off; x < 256; x += 128) g.fillRect(x, i * h, 2, h);
    // Nägel
    g.fillStyle = 'rgba(0,0,0,0.3)';
    for (let x = off + 6; x < 256; x += 128) { g.fillRect(x, i * h + 6, 2, 2); g.fillRect(x, i * h + h - 8, 2, 2); }
    // Fuge zwischen den Planken
    g.fillStyle = 'rgba(0,0,0,0.42)';
    g.fillRect(0, i * h + h - 2, 256, 2);
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = texDetail.aniso;
  plankCache = markShared(t);
  return t;
}

/** Segeltuch: Bahnen mit Nähten, zwei Reffbänder mit Reffbändseln, Liektau-Rand, Ösen, Flecken, Wetterspuren – optional mit Wappen */
/** Zustand des Segeltuchs nach Ausbaustufe: Abnutzung 0 … 1 (Flicken, Fransen) und Bordüre (Gold, ab Stufe 5 doppelt mit `accent`) */
export interface SailLook {
  wear?: number; border?: { double: boolean; accent?: string } | null;
  /** 4.9.8c-4 Gold-Master-Stufen: feste 1024 × 768 px, grobes Leinen (2), Streifen in der Farbe der Macht (3 – 4), schweres Tuch (4), Goldstickerei (5) */
  hd?: boolean; coarse?: boolean; stripes?: string | null; heavy?: boolean; embroidery?: boolean;
}

/** Goldstickerei (Stufe 5): Rankenborte innen am Rand, Rosetten in den Ecken, Strahlenkranz um die Mitte */
function embroider(g: CanvasRenderingContext2D, W: number, H: number) {
  const gold = 'rgba(222,176,72,0.92)', deep = 'rgba(120,82,20,0.7)';
  const vine = (x0: number, y0: number, x1: number, y1: number, n: number) => {
    const dx = (x1 - x0) / n, dy = (y1 - y0) / n, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
    for (const [col, lw, off] of [[deep, 3.2, 0.8], [gold, 1.8, 0]] as const) {
      g.strokeStyle = col; g.lineWidth = lw;
      g.beginPath();
      for (let i = 0; i <= n * 8; i++) {
        const t = i / 8, w = Math.sin(t * Math.PI) * 6;
        const x = x0 + dx * t + nx * w + off, y = y0 + dy * t + ny * w + off;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
      for (let i = 0; i < n; i++) {
        const t = i + 0.5, sgn = i & 1 ? 1 : -1;
        const cx = x0 + dx * t + nx * sgn * 9 + off, cy = y0 + dy * t + ny * sgn * 9 + off;
        g.beginPath(); g.arc(cx, cy, 4.2, 0, Math.PI * 1.6); g.stroke();
        g.beginPath(); g.ellipse(cx + nx * sgn * 5, cy + ny * sgn * 5, 3.4, 1.6, Math.atan2(dy, dx), 0, Math.PI * 2); g.stroke();
      }
    }
  };
  const m = 46;
  vine(m, m, W - m, m, 14); vine(m, H - m, W - m, H - m, 14);
  vine(m, m, m, H - m, 10); vine(W - m, m, W - m, H - m, 10);
  for (const [cx, cy] of [[m, m], [W - m, m], [m, H - m], [W - m, H - m]]) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      g.fillStyle = k & 1 ? deep : gold;
      g.beginPath(); g.ellipse(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7, 6, 2.4, a, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = gold; g.beginPath(); g.arc(cx, cy, 3.6, 0, Math.PI * 2); g.fill();
  }
  // Strahlenkranz um die Mitte (liegt unter dem Wappen, ragt darüber hinaus)
  g.strokeStyle = gold; g.lineWidth = 2;
  for (let k = 0; k < 36; k++) {
    const a = (k / 36) * Math.PI * 2, r0 = 112, r1 = k & 1 ? 126 : 138;
    g.beginPath(); g.moveTo(W / 2 + Math.cos(a) * r0, H * 0.55 + Math.sin(a) * r0); g.lineTo(W / 2 + Math.cos(a) * r1, H * 0.55 + Math.sin(a) * r1); g.stroke();
  }
  g.lineWidth = 3; g.beginPath(); g.arc(W / 2, H * 0.55, 106, 0, Math.PI * 2); g.stroke();
}

/** 4.9.8c-7: goldenes Sturmkronen-Wappen (Stufe 5 am eigenen Schiff): fünfzackige Krone mit Steinen über einem Blitz, gestickt in zwei Lagen */
export function sturmkroneCrest(g: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  const gold = 'rgba(232,186,78,0.97)', deep = 'rgba(96,62,14,0.85)', hi = 'rgba(255,236,170,0.9)';
  const crown = (off: number) => {
    g.beginPath();
    g.moveTo(cx - 70 * s + off, cy + 30 * s + off);
    const tips = [[-70, -46], [-35, -12], [0, -66], [35, -12], [70, -46]];
    const vals = [[-52, -4], [-17, -26], [17, -26], [52, -4]];
    for (let k = 0; k < 5; k++) {
      g.lineTo(cx + tips[k][0] * s + off, cy + tips[k][1] * s + off);
      if (k < 4) g.lineTo(cx + vals[k][0] * s + off, cy + vals[k][1] * s + off);
    }
    g.lineTo(cx + 70 * s + off, cy + 30 * s + off);
    g.closePath();
  };
  crown(2.5); g.fillStyle = deep; g.fill();
  crown(0); g.fillStyle = gold; g.fill();
  g.strokeStyle = deep; g.lineWidth = 2.4 * s; g.stroke();
  // Reif mit Steinen, Kugeln auf den Zacken
  g.fillStyle = deep; g.fillRect(cx - 74 * s, cy + 22 * s, 148 * s, 18 * s);
  g.fillStyle = gold; g.fillRect(cx - 72 * s, cy + 20 * s, 144 * s, 16 * s);
  for (const x of [-48, -16, 16, 48]) { g.fillStyle = deep; g.beginPath(); g.arc(cx + x * s, cy + 28 * s, 5.2 * s, 0, Math.PI * 2); g.fill(); }
  for (const [x, y] of [[-70, -46], [-35, -12], [0, -66], [35, -12], [70, -46]]) {
    g.fillStyle = deep; g.beginPath(); g.arc(cx + x * s + 1.5, cy + (y - 6) * s + 1.5, 7 * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = gold; g.beginPath(); g.arc(cx + x * s, cy + (y - 6) * s, 7 * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = hi; g.beginPath(); g.arc(cx + (x - 2) * s, cy + (y - 8) * s, 2.4 * s, 0, Math.PI * 2); g.fill();
  }
  // Blitz unter der Krone
  const bolt = (off: number) => {
    g.beginPath();
    const P = [[6, 44], [-14, 74], [2, 74], [-10, 104], [18, 66], [2, 66], [14, 44]];
    P.forEach(([x, y], i) => (i ? g.lineTo : g.moveTo).call(g, cx + x * s + off, cy + y * s + off));
    g.closePath();
  };
  bolt(2.5); g.fillStyle = deep; g.fill();
  bolt(0); g.fillStyle = gold; g.fill();
}

export function sailTexture(color: string, emblem: HTMLCanvasElement | null, seed: number, tattered = false, heraldry: SailHeraldry | null = null, look: SailLook = {}): CanvasTexture {
  const W = 512, H = 384;
  let c: HTMLCanvasElement, g: CanvasRenderingContext2D;
  if (look.hd) {
    // 4.9.8c-4: Gold-Master-Segel immer in 1024 × 768 (gleich auf Hoch und Ultra)
    c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2;
    g = c.getContext('2d')!; g.scale(2, 2);
  } else ({ c, g } = detailCanvas(W, H, SAIL_MAX_SIDE));
  const r = rng(seed);
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
  // Fraktions-Muster (Kreuz, Streifen, Lilien …): kommt unter Gewebe, Nähte und Schatten, damit es wie Tuch wirkt
  heraldry?.pattern?.(g, W, H);
  // 4.9.8c-4 Stufe 3 – 4: breite Mittelbahn und zwei schmale Begleitstreifen in der Farbe der Macht bzw. Flagge (ohne eigenes Machtmuster)
  if (look.stripes && !heraldry?.pattern) {
    g.fillStyle = look.stripes;
    g.globalAlpha = 0.82;
    g.fillRect(W * 0.43, 0, W * 0.14, H);
    g.fillRect(W * 0.355, 0, W * 0.025, H);
    g.fillRect(W * 0.62, 0, W * 0.025, H);
    g.globalAlpha = 1;
  }
  // Bahnen: jede etwas anders getönt, mit feinem Gewebe
  const panels = 8, pw = W / panels;
  for (let i = 0; i < panels; i++) {
    const t = r();
    g.fillStyle = t < 0.5 ? `rgba(255,248,230,${0.03 + r() * 0.07})` : `rgba(70,50,30,${0.02 + r() * 0.05})`;
    g.fillRect(i * pw, 0, pw, H);
  }
  // Gewebe: grobes Leinen (Stufe 2) und schweres Tuch (Stufe 4) mit dichteren, kräftigeren Fäden
  const wv = look.coarse ? 0.13 : look.heavy ? 0.11 : 0.07, step = look.coarse ? 2.5 : look.heavy ? 2 : 3;
  g.globalAlpha = wv;
  g.strokeStyle = '#000';
  g.lineWidth = look.coarse ? 1.3 : 1;
  for (let y = 0; y < H; y += step) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke(); }
  g.strokeStyle = '#fff';
  for (let x = 0; x < W; x += step + 1) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke(); }
  if (look.coarse) {
    // Garn-Noppen des groben Leinens
    for (let k = 0; k < 260; k++) { g.fillStyle = r() < 0.5 ? '#000' : '#fff'; g.fillRect(r() * W, r() * H, 6 + r() * 22, 1); }
  }
  g.globalAlpha = 1;
  // Licht von oben, Schmutz und Salz zum Saum, Bauchschatten in der Mitte nach unten
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(255,255,255,0.14)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(70,48,26,0.24)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // Nähte (genäht: gestrichelte Doppellinie)
  for (let x = pw; x < W; x += pw) {
    g.fillStyle = 'rgba(0,0,0,0.13)';
    g.fillRect(x - 1, 0, 2, H);
    g.strokeStyle = 'rgba(60,40,20,0.4)';
    g.lineWidth = 1.2;
    g.setLineDash([5, 4]);
    for (const dx of [-4, 4]) { g.beginPath(); g.moveTo(x + dx, 0); g.lineTo(x + dx, H); g.stroke(); }
    g.setLineDash([]);
  }
  // Zwei Reffbänder (doppelt genäht) mit Reffbändseln
  for (const by of [H * 0.3, H * 0.62]) {
    g.fillStyle = 'rgba(0,0,0,0.12)';
    g.fillRect(0, by - 7, W, 14);
    g.strokeStyle = 'rgba(55,38,20,0.5)';
    g.lineWidth = 1.4;
    g.setLineDash([6, 4]);
    for (const dy of [-6, 6]) { g.beginPath(); g.moveTo(0, by + dy); g.lineTo(W, by + dy); g.stroke(); }
    g.setLineDash([]);
    for (let x = 22; x < W; x += 34) {
      g.fillStyle = 'rgba(50,34,18,0.75)';
      g.fillRect(x - 1.5, by - 3, 3, 22 + r() * 8);
      g.beginPath(); g.arc(x, by, 3.2, 0, Math.PI * 2); g.fill();
    }
  }
  // Wetterspuren: Wasserflecken, Schimmel an den unteren Ecken, ausgeblichene Streifen
  for (let k = 0; k < 5; k++) {
    const x = r() * W, y = H * (0.55 + r() * 0.45), rad = 24 + r() * 50;
    const rg = g.createRadialGradient(x, y, 0, x, y, rad);
    rg.addColorStop(0, `rgba(90,66,40,${0.10 + r() * 0.10})`);
    rg.addColorStop(1, 'rgba(90,66,40,0)');
    g.fillStyle = rg;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (const cx of [0, W]) {
    const rg = g.createRadialGradient(cx, H, 0, cx, H, 110);
    rg.addColorStop(0, 'rgba(70,86,50,0.22)');
    rg.addColorStop(1, 'rgba(70,86,50,0)');
    g.fillStyle = rg;
    g.fillRect(cx - 110, H - 110, 220, 110);
  }
  for (let k = 0; k < 3; k++) {
    g.fillStyle = `rgba(255,250,235,${0.05 + r() * 0.06})`;
    g.fillRect(r() * W, 0, 6 + r() * 16, H * (0.5 + r() * 0.5));
  }
  // Flicken: genähte Tuchstücke (ohne Angabe wie bisher bis zu drei; sonst nach Abnutzung: gar keine bei 0, bis zu sieben bei 1)
  const nPatch = look.wear === undefined ? 3 : Math.round(look.wear * 7);
  for (let k = 0; k < nPatch; k++) {
    if (look.wear === undefined && r() < 0.3) continue;
    const w = 44 + r() * 52, h = 36 + r() * 44, x = 40 + r() * 400, y = 100 + r() * 220;
    g.fillStyle = r() < 0.5 ? 'rgba(255,238,205,0.26)' : 'rgba(95,72,48,0.2)';
    g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(40,28,16,0.55)';
    g.lineWidth = 1.6;
    g.setLineDash([5, 4]);
    g.strokeRect(x + 3, y + 3, w - 6, h - 6);
    g.setLineDash([]);
  }
  if (look.embroidery) {
    // 4.9.8c-9 Stufe 5: schweres, verwittertes Ebenholz-Tuch – Faltenbahnen (hell/dunkel im Wechsel), Salzfahnen von oben, helle Nahtkanten
    for (let i = 0; i < 9; i++) {
      const x = r() * W, w = 18 + r() * 46, d = r() < 0.5;
      const fg = g.createLinearGradient(x - w, 0, x + w, 0);
      fg.addColorStop(0, 'rgba(0,0,0,0)');
      fg.addColorStop(0.5, d ? 'rgba(0,0,0,0.28)' : 'rgba(150,140,130,0.09)');
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = fg; g.fillRect(x - w, 0, w * 2, H);
    }
    for (let k = 0; k < 14; k++) {
      const x = r() * W, len = H * (0.2 + r() * 0.6);
      const sg = g.createLinearGradient(0, 0, 0, len);
      sg.addColorStop(0, `rgba(210,205,190,${0.06 + r() * 0.07})`);
      sg.addColorStop(1, 'rgba(210,205,190,0)');
      g.fillStyle = sg; g.fillRect(x, 0, 2 + r() * 7, len);
    }
    g.strokeStyle = 'rgba(150,135,110,0.32)'; g.lineWidth = 1; g.setLineDash([4, 3]);
    for (let x = pw; x < W; x += pw) for (const dx of [-3, 3]) { g.beginPath(); g.moveTo(x + dx, 0); g.lineTo(x + dx, H); g.stroke(); }
    g.setLineDash([]);
    embroider(g, W, H);
  }
  // Wappen in der Mitte: das der Macht (großes Medaillon) oder die Flagge des Spielerschiffs; 4.9.8c-7: Stufe 5 ohne Macht trägt die goldene Sturmkrone
  if (heraldry) {
    heraldry.emblem(g, W, H);
  } else if (look.embroidery) {
    // 4.9.8c-9: große Sturmkrone auf jedem Stufe-5-Segel (auf 150 m lesbar), Goldschein darunter
    const s = emblem ? 1.9 : 1.45, cy = H * 0.52;
    const hg = g.createRadialGradient(W / 2, cy, 10, W / 2, cy, 150 * s);
    hg.addColorStop(0, 'rgba(232,186,78,0.32)'); hg.addColorStop(0.55, 'rgba(232,186,78,0.1)'); hg.addColorStop(1, 'rgba(232,186,78,0)');
    g.fillStyle = hg; g.fillRect(0, 0, W, H);
    sturmkroneCrest(g, W / 2, cy - 14 * s, s);
  } else if (emblem) {
    g.save();
    g.beginPath();
    g.arc(W / 2, H * 0.55, 98, 0, Math.PI * 2);
    g.clip();
    g.drawImage(emblem, W / 2 - 156, H * 0.55 - 96, 312, 192);
    g.restore();
    g.strokeStyle = 'rgba(0,0,0,0.4)';
    g.lineWidth = 6;
    g.beginPath(); g.arc(W / 2, H * 0.55, 98, 0, Math.PI * 2); g.stroke();
  }
  // Bordüre (Stufe 4 – 5): goldene Borte innen am Rand, auf Stufe 5 dazu eine zweite Linie in der Farbe der Macht oder Flagge
  if (look.border) {
    // 4.9.8c-9: Stufe 5 mit dicker Goldborte (22 statt 9)
    const bw = look.embroidery ? 22 : 9, bo = look.embroidery ? 30 : 24;
    g.strokeStyle = 'rgba(30,18,4,0.7)';
    if (look.embroidery) { g.lineWidth = bw + 6; g.strokeRect(bo, bo, W - 2 * bo, H - 2 * bo); }
    g.strokeStyle = 'rgba(226,178,70,0.98)';
    g.lineWidth = bw;
    g.strokeRect(bo, bo, W - 2 * bo, H - 2 * bo);
    if (look.embroidery) { g.strokeStyle = 'rgba(255,232,160,0.85)'; g.lineWidth = 3; g.strokeRect(bo - bw * 0.2, bo - bw * 0.2, W - 2 * bo + bw * 0.4, H - 2 * bo + bw * 0.4); }
    g.strokeStyle = 'rgba(90,60,12,0.55)';
    g.lineWidth = 2;
    g.strokeRect(19, 19, W - 38, H - 38);
    g.strokeRect(29, 29, W - 58, H - 58);
    if (look.border.double) {
      g.strokeStyle = look.border.accent ?? '#A8322A';
      g.lineWidth = 6;
      const ai = look.embroidery ? 52 : 40;
      g.strokeRect(ai, ai, W - 2 * ai, H - 2 * ai);
    }
  }
  // Liektau: kräftiger Rand aus gedrehtem Tau, Ösen in den Ecken, Zurrings am Rahen
  g.strokeStyle = 'rgba(46,32,18,0.7)';
  g.lineWidth = 11;
  g.strokeRect(5, 5, W - 10, H - 10);
  g.strokeStyle = 'rgba(190,150,100,0.45)';
  g.lineWidth = 3;
  g.setLineDash([7, 5]);
  g.strokeRect(5, 5, W - 10, H - 10);
  g.setLineDash([]);
  for (const [cx, cy] of [[16, 16], [W - 16, 16], [16, H - 16], [W - 16, H - 16]]) {
    g.fillStyle = 'rgba(30,20,12,0.85)';
    g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(200,170,110,0.8)';
    g.lineWidth = 2.4;
    g.beginPath(); g.arc(cx, cy, 6, 0, Math.PI * 2); g.stroke();
  }
  for (let x = 22; x < W; x += 28) { g.fillStyle = 'rgba(40,28,16,0.8)'; g.fillRect(x - 2, 0, 4, 18); }
  // Zerfetzte, verwitterte Ränder: ausgefranster Saum unten, angenagte Ecken und ein paar Risse (Alpha, mit alphaTest benutzt)
  if (tattered) {
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    const edge = (x: number, y: number, w: number, h: number) => g.fillRect(x, y, w, h);
    for (let x = 0; x < W; x += 6) {
      const d = r() < 0.5 ? r() * 16 : r() * 5 + (Math.sin(x * 0.05 + seed) + 1) * 7;
      edge(x, H - d, 6, d);
    }
    for (let y = 0; y < H; y += 6) {
      edge(0, y, r() * 5, 6);
      edge(W - r() * 5, y, 6, 6);
    }
    for (const [cx, cy] of [[0, H], [W, H]]) {
      g.beginPath(); g.arc(cx, cy, 14 + r() * 22, 0, Math.PI * 2); g.fill();
    }
    for (let k = 0; k < 2; k++) {
      const x = 60 + r() * 380, y = 200 + r() * 140;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 5 + r() * 9, y + 14 + r() * 26); g.lineTo(x - 4, y + 40 + r() * 20); g.closePath(); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = texDetail.aniso;
  return t;
}

let crateCache: CanvasTexture | null = null;

/** Frachtkiste: Bretter, Rahmen, Diagonalstrebe, Brandzeichen (Graustufen, über Materialfarbe getönt) */
export function crateTexture(): CanvasTexture {
  if (crateCache) return crateCache;
  const { c, g } = detailCanvas(128, 128);
  const r = rng(11);
  for (let i = 0; i < 4; i++) {
    const tone = 205 + Math.floor(r() * 40);
    g.fillStyle = `rgb(${tone},${tone},${tone})`;
    g.fillRect(0, i * 32, 128, 32);
    g.strokeStyle = 'rgba(0,0,0,0.08)';
    for (let k = 0; k < 3; k++) {
      const y = i * 32 + 5 + r() * 22;
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(40, y + 2, 80, y - 2, 128, y + 1); g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.fillRect(0, i * 32 + 30, 128, 2);
  }
  // Rahmen und Strebe (heller, erhaben)
  g.fillStyle = 'rgba(255,255,255,0.5)';
  g.fillRect(0, 0, 128, 12); g.fillRect(0, 116, 128, 12); g.fillRect(0, 0, 12, 128); g.fillRect(116, 0, 12, 128);
  g.save(); g.translate(64, 64); g.rotate(-Math.PI / 4); g.fillRect(-84, -7, 168, 14); g.restore();
  g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 2;
  g.strokeRect(1, 1, 126, 126); g.strokeRect(12, 12, 104, 104);
  g.save(); g.translate(64, 64); g.rotate(-Math.PI / 4); g.strokeRect(-84, -7, 168, 14); g.restore();
  // Nägel in den Ecken
  g.fillStyle = 'rgba(0,0,0,0.5)';
  for (const [x, y] of [[5, 5], [121, 5], [5, 121], [121, 121]]) g.fillRect(x, y, 3, 3);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = texDetail.aniso;
  crateCache = markShared(t);
  return t;
}

/** Holzbohlen eines Stegs: Plankenrichtung quer zur Länge, eine Bohle ≈ 0,32 m */
export function deckUV(geo: BufferGeometry, width: number, length: number) {
  const uv = geo.getAttribute('uv') as BufferAttribute;
  const n = geo.getAttribute('normal') as BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    // Ober- und Unterseite: v entlang der Länge (8 Bohlen je Kachel)
    if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, uv.getX(i) * (width / 4), uv.getY(i) * (length / 2.56));
    else uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 0.15);
  }
  uv.needsUpdate = true;
}

// ---------- Geteilte Segeltexturen (Phase 4.3D) ----------
// Segel werden deterministisch gemalt (Farbe, Wappen, Muster, fester Zufallswert je Segel): Schiffe gleichen Aussehens bekommen dieselben Texturen. Ein Eintrag
// lebt, solange ein Segel ihn benutzt (Zähler je Material); `disposeObject` meldet abgebaute Netze über `onForget`, beim letzten Nutzer wird die Textur
// freigegeben. Vorher malte und lud jedes neue Schiff zwölf eigene 2048×1536-Segel (Ultra) – 35 – 90 ms Upload je Segel und ~200 MB Grafikspeicher je Schiff.

const sailCache = new Map<string, { t: CanvasTexture; n: number }>();
const releasedMats = new WeakSet<Material>();

/** Segeltextur aus dem Cache (oder neu gemalt); jeder Aufruf zählt einen Nutzer, freigegeben wird über `disposeObject` des Segelnetzes */
export function cachedSailTexture(key: string, make: () => CanvasTexture): CanvasTexture {
  const k = `${texDetail.scale}|${key}`;
  let e = sailCache.get(k);
  if (!e) {
    const t = make();
    t.userData.sailKey = k;
    t.userData.staticCanvas = true;
    e = { t: markShared(t), n: 0 };
    sailCache.set(k, e);
  }
  e.n++;
  return e.t;
}

function releaseSail(key: string) {
  const e = sailCache.get(key);
  if (!e || --e.n > 0) return;
  sailCache.delete(key);
  e.t.dispose();
}

onForget((o) => {
  const m = (o as Mesh).material as Material | Material[] | undefined;
  if (!m) return;
  for (const mat of Array.isArray(m) ? m : [m]) {
    const key = (mat as Material & { map?: { userData?: { sailKey?: string } } | null }).map?.userData?.sailKey;
    if (!key || releasedMats.has(mat)) continue;
    releasedMats.add(mat);
    releaseSail(key);
  }
});

/** Für Prüfungen: Einträge und Nutzer der geteilten Segeltexturen */
export function sailCacheStats(): { entries: number; users: number } {
  let users = 0;
  for (const e of sailCache.values()) users += e.n;
  return { entries: sailCache.size, users };
}
