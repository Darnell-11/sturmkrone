// Patch 4.9.7a-Polish – Panorama des Welt-Ladebildschirms als geschichtete Linien- und Flächenzeichnung (reines SVG, keine Bilddatei, kein
// WebGL). Alle Ebenen liegen in EINEM Raster von 2560 × 1080 Einheiten (21:9); die Bühne (`.wl-stage`) skaliert es wie `object-fit: cover`
// (1 Einheit = max(100vw/2560, 100vh/1080)), so passen die Ebenen in 16:10, 16:9 und 21:9 genau übereinander.
//
// Tiefenstaffelung (hinten → vorn):
//   1 Himmel: Mond mit Hof, Lichtbahnen, Sterne (`moonSvg`) und aufreißende Sturmwolken, die zum Mond hin fahl aufleuchten (`cloudSvg`)
//   2 Ankerglück: Festungs-Bastion mit Turm, Hafengiebel, Barock-Kathedrale (Zwillingstürme, Kuppel), Palmen, Steg; warme Fenster;
//     Spiegelung im Wasser (`citySvg`)
//   3 Meer: Mond-Glitzerbahn in zwei Sätzen, die gegeneinander funkeln (`glitterSvg`)
//   4 Vordergrund: Piraten-Galeone im Gegenlicht (Takelage, Wanten mit Webeleinen, geblähte Segel, Laternen, Spiegelung; `shipSvg`)
//      und Dünung mit mondbeschienenen Kämmen (`swellSvg`)
// Zufall nur aus festen Startwerten (gleiches Bild bei jedem Laden). Verläufe in Nutzer-Koordinaten (sonst verschwinden waagrechte Linien).

export const WL_W = 2560;
export const WL_H = 1080;
/** Horizont (Einheiten von oben) */
export const WL_HORIZON = 640;
export const WL_MOON = { x: 1490, y: 236, r: 44 } as const;
/** Heck der Galeone (x) und ihre Wasserlinie (y); der Bug zeigt nach links auf Ankerglück */
export const WL_SHIP = { stern: 2020, waterline: 790, scale: 0.9 } as const;

/** Ausschnitte der Ebenen im Raster (x, y, Breite, Höhe) – auch für die Lage der HTML-Ebenen */
export const WL_BOX = {
  city: [0, 280, WL_W, 800],
  glitter: [1000, WL_HORIZON, 1000, WL_H - WL_HORIZON],
  ship: [1300, 160, 860, 920],
  swell: [0, 740, WL_W, WL_H - 740],
} as const satisfies Record<string, readonly [number, number, number, number]>;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const n = (v: number) => String(Math.round(v * 10) / 10);

function svgOpen(box: readonly [number, number, number, number]): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" preserveAspectRatio="none" overflow="visible" aria-hidden="true">`;
}

/** Ebene 1a: Mond, Hof, Lichtbahnen und Sterne (fest) */
export function moonSvg(): string {
  const { x, y, r } = WL_MOON, R = rng(7);
  let stars = '';
  for (let i = 0; i < 90; i++) {
    const sx = R() * WL_W, sy = 70 + R() * 420;
    if (Math.hypot(sx - x, sy - y) < 170) continue;
    stars += `<circle cx="${n(sx)}" cy="${n(sy)}" r="${n(0.6 + R() * 1.1)}" opacity="${n(0.12 + R() * 0.45)}"/>`;
  }
  let rays = '';
  for (const a of [-0.5, -0.27, -0.06, 0.16, 0.38, 0.62]) {
    const len = 560 + R() * 180, w0 = 9, w1 = 60 + R() * 90;
    const dx = Math.sin(a), dy = Math.cos(a), px = -dy, py = dx, x1 = x + dx * len, y1 = y + dy * len;
    rays += `<path d="M${n(x + px * w0)} ${n(y + py * w0)}L${n(x1 + px * w1)} ${n(y1 + py * w1)}L${n(x1 - px * w1)} ${n(y1 - py * w1)}L${n(x - px * w0)} ${n(y - py * w0)}Z" opacity="${n(0.45 + R() * 0.55)}"/>`;
  }
  // Mare (dunkle Flecken) auf der Scheibe
  const maria = [[-14, -10, 12], [10, 6, 9], [-4, 16, 7], [16, -16, 6]].map(([dx, dy, rr]) => `<circle cx="${x + dx}" cy="${y + dy}" r="${rr}"/>`).join('');
  return `${svgOpen([0, 0, WL_W, WL_H])}<defs>`
    + `<radialGradient id="wl-halo" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="480"><stop offset="0" stop-color="#e2e8f1" stop-opacity=".34"/><stop offset=".11" stop-color="#bccadd" stop-opacity=".17"/><stop offset=".38" stop-color="#7f93ad" stop-opacity=".06"/><stop offset="1" stop-color="#5a6c84" stop-opacity="0"/></radialGradient>`
    + `<radialGradient id="wl-disc" gradientUnits="userSpaceOnUse" cx="${x - 12}" cy="${y - 14}" r="${r * 1.3}"><stop offset="0" stop-color="#f8f3e6"/><stop offset=".6" stop-color="#ddd7c6"/><stop offset="1" stop-color="#b3ad9b"/></radialGradient>`
    + `<linearGradient id="wl-ray" gradientUnits="userSpaceOnUse" x1="0" y1="${y}" x2="0" y2="${y + 700}"><stop offset="0" stop-color="#cbd7e8" stop-opacity=".11"/><stop offset=".7" stop-color="#cbd7e8" stop-opacity=".03"/><stop offset="1" stop-color="#cbd7e8" stop-opacity="0"/></linearGradient>`
    + `</defs><g fill="#e4eaf2">${stars}</g><circle cx="${x}" cy="${y}" r="480" fill="url(#wl-halo)"/><g fill="url(#wl-ray)">${rays}</g>`
    + `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#wl-disc)"/><g fill="#8d887a" opacity=".2">${maria}</g></svg>`;
}

/** Ebene 1b: Sturmwolken – Deck oben, Bänke in der Mitte, Riss um den Mond, Dunst über dem Horizont. Jede Wolke ist eine weiche Ellipse
 *  (Verlauf je Form, Rand läuft aus); ihre Helligkeitsstufe folgt dem Abstand zum Mond, darunter ein dunkler Bauch für Volumen. */
const CLOUD_TONES = ['#bac6d7', '#7d8da3', '#4c5a6f', '#2d394b', '#1d2633', '#141b24'] as const;
export function cloudSvg(): string {
  const R = rng(21), { x: mx, y: my } = WL_MOON;
  let out = '';
  const tone = (x: number, y: number) => {
    const d = Math.hypot(x - mx, (y - my) * 1.6);
    return d < 210 ? 0 : d < 360 ? 1 : d < 560 ? 2 : d < 850 ? 3 : d < 1200 ? 4 : 5;
  };
  const puff = (x: number, y: number, rx: number, ry: number, k = tone(x, y)) => {
    if (y > my - 60) out += `<ellipse cx="${n(x + 6)}" cy="${n(y + ry * 0.42)}" rx="${n(rx * 0.9)}" ry="${n(ry * 0.62)}" fill="url(#wl-cb)"/>`;
    out += `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="url(#wl-c${k})"/>`;
    // Kante zum Mond hin aufgehellt
    if (k <= 1) {
      const a = Math.atan2(my - y, mx - x);
      out += `<ellipse cx="${n(x + Math.cos(a) * rx * 0.32)}" cy="${n(y + Math.sin(a) * ry * 0.4)}" rx="${n(rx * 0.62)}" ry="${n(ry * 0.5)}" fill="url(#wl-c${Math.max(0, k - 1)})" opacity=".7"/>`;
    }
  };
  const bank = (x0: number, x1: number, yc: number, th: number, count: number, tear: number) => {
    for (let i = 0; i < count; i++) {
      const x = x0 + ((x1 - x0) * (i + R())) / count;
      const y = yc + (R() - 0.5) * 38 * th;
      const rx = 110 + R() * 170, ry = (24 + R() * 34) * th;
      if (Math.hypot(x - mx, (y - my) * 1.5) < tear) continue;
      puff(x, y, rx, ry);
    }
  };
  bank(-200, 2760, 70, 1.9, 60, 260);
  bank(260, 2760, 186, 1.15, 40, 215);
  bank(-200, 1120, 318, 1, 26, 0);
  bank(1900, 2760, 360, 1.05, 18, 0);
  bank(-200, 2760, 560, 0.66, 52, 0);
  // Fetzen am Rand des Risses: nah am Mond, hell, flach
  for (let i = 0; i < 14; i++) {
    const a = -2.7 + i * 0.44 + R() * 0.2, d = 150 + R() * 130;
    const x = mx + Math.cos(a) * d * 1.4, y = my + Math.sin(a) * d * 0.6 + 26;
    puff(x, y, 70 + R() * 90, 8 + R() * 10, Math.min(5, tone(x, y) + 1));
  }
  // dünne Schleier quer über die Mondscheibe
  const veil = `<ellipse cx="${mx + 30}" cy="${my + 18}" rx="340" ry="9" fill="url(#wl-c0)" opacity=".55"/><ellipse cx="${mx - 120}" cy="${my + 40}" rx="250" ry="6" fill="url(#wl-c1)" opacity=".6"/>`
    + `<ellipse cx="${mx + 190}" cy="${my - 30}" rx="210" ry="5" fill="url(#wl-c1)" opacity=".5"/>`;
  const grads = CLOUD_TONES.map((c, i) => `<radialGradient id="wl-c${i}" cx=".5" cy=".46" r=".5"><stop offset="0" stop-color="${c}" stop-opacity=".88"/><stop offset=".58" stop-color="${c}" stop-opacity=".56"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('');
  return `${svgOpen([0, 0, WL_W, WL_H])}<defs>${grads}<radialGradient id="wl-cb" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#05080c" stop-opacity=".55"/><stop offset="1" stop-color="#05080c" stop-opacity="0"/></radialGradient></defs>${out}${veil}</svg>`;
}

// ---------- Ebene 2: Ankerglück ----------

const RIDGE: readonly (readonly [number, number])[] = [[150, 640], [230, 604], [330, 578], [470, 552], [620, 534], [780, 522], [930, 528], [1080, 548], [1210, 584], [1300, 612], [1370, 640]];
function ridgeY(x: number): number {
  for (let i = 1; i < RIDGE.length; i++) {
    const [x0, y0] = RIDGE[i - 1], [x1, y1] = RIDGE[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return WL_HORIZON;
}

function house(x: number, base: number, w: number, h: number, R: () => number): string {
  const t = R(), top = base - h;
  let d: string;
  if (t < 0.45) d = `M${n(x)} ${n(base)}V${n(top)}L${n(x + w / 2)} ${n(top - w * 0.36)}L${n(x + w)} ${n(top)}V${n(base)}Z`;
  else if (t < 0.8) d = `M${n(x)} ${n(base)}V${n(top)}H${n(x + w * 0.22)}V${n(top - 6)}H${n(x + w * 0.78)}V${n(top)}H${n(x + w)}V${n(base)}Z`;
  else {
    const tx = x + w * 0.32, tw = w * 0.32;
    d = `M${n(x)} ${n(base)}V${n(top)}H${n(tx)}V${n(top - 18)}L${n(tx + tw / 2)} ${n(top - 30)}L${n(tx + tw)} ${n(top - 18)}V${n(top)}H${n(x + w)}V${n(base)}Z`;
  }
  if (R() < 0.3) d += `M${n(x + w * 0.7)} ${n(top + 2)}h5v-14h-5Z`;
  return `<path d="${d}"/>`;
}

function palm(x: number, base: number, h: number, lean: number, R: () => number): string {
  const tx = x + lean, ty = base - h;
  let fr = '';
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI + (i / 6) * Math.PI + (R() - 0.5) * 0.3, len = 34 + R() * 22;
    const ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len * 0.55 + len * 0.45;
    fr += `M${n(tx)} ${n(ty)}Q${n(tx + Math.cos(a) * len * 0.55)} ${n(ty + Math.sin(a) * len * 0.7 - 10)} ${n(ex)} ${n(ey)}`;
  }
  return `<path d="M${n(x)} ${n(base)}Q${n(x + lean * 0.2)} ${n(base - h * 0.55)} ${n(tx)} ${n(ty)}" stroke="currentColor" stroke-width="5" fill="none" stroke-linecap="round"/>`
    + `<path d="${fr}" stroke="currentColor" stroke-width="3.6" fill="none" stroke-linecap="round"/>`;
}

/** Barock-Kathedrale: Fassade mit geschwungenem Giebel, zwei Türme mit Glockenstube und Zwiebelhaube, Kuppel auf Tambour mit Laterne */
function cathedral(cx: number): string {
  const tower = (x0: number) => {
    const arch = `M${x0 + 12} 394V376a8 8 0 0 1 16 0V394Z`;
    return `<path d="M${x0} 640V404H${x0 - 3}V398H${x0 + 43}V404H${x0 + 40}V640Z"/>`
      + `<path d="M${x0 + 4} 398V362H${x0 + 36}V398Z${arch}" fill-rule="evenodd"/>`
      + `<path d="M${x0 + 1} 362V357H${x0 + 39}V362Z"/>`
      + `<path d="M${x0 + 6} 357C${x0 + 6} 338 ${x0 + 13} 333 ${x0 + 20} 322C${x0 + 27} 333 ${x0 + 34} 338 ${x0 + 34} 357Z"/>`
      + `<path d="M${x0 + 17} 322V312H${x0 + 23}V322Z"/><path d="M${x0 + 20} 312V294M${x0 + 14} 301H${x0 + 26}" stroke="currentColor" stroke-width="2" fill="none"/>`;
  };
  const L = cx - 84, Rt = cx + 44;
  return `<path d="M${cx - 35} 470V420H${cx + 35}V470Z"/>`
    + `<path d="M${cx - 40} 422A40 50 0 0 1 ${cx + 40} 422Z"/>`
    + `<path d="M${cx - 6} 374V352H${cx + 6}V374Z"/><path d="M${cx - 9} 352L${cx} 340L${cx + 9} 352Z"/>`
    + `<path d="M${cx} 340V322M${cx - 6} 329H${cx + 6}" stroke="currentColor" stroke-width="2" fill="none"/>`
    + `<path d="M${cx - 50} 640V470C${cx - 43} 452 ${cx - 23} 446 ${cx - 11} 440L${cx} 428L${cx + 11} 440C${cx + 23} 446 ${cx + 43} 452 ${cx + 50} 470V640Z"/>`
    + tower(L) + tower(Rt);
}

/** Festung auf der Landzunge: Bastion mit Zinnen, Rundturm mit Kegeldach und Fahne, Wachhäuschen, Felsfuß */
function fortress(): string {
  let merlons = '';
  for (let x = 366; x < 552; x += 16) merlons += `M${x} 522V513H${x + 8}V522Z`;
  return '<path d="M300 640L318 612L334 596L360 522H560L592 596L640 604L668 616L700 640Z"/>'
    + '<path d="M560 540H640L662 604H592Z"/>'
    + `<path d="${merlons}"/>`
    + '<path d="M402 522V430H438V522Z"/><path d="M396 430L420 392L444 430Z"/>'
    + '<path d="M540 522V500H560V522ZM536 500L550 488L564 500Z"/>'
    + '<path d="M420 392V350" stroke="currentColor" stroke-width="2" fill="none"/><path d="M420 352C432 346 444 356 458 350L456 366C444 372 432 362 420 368Z"/>';
}

/** Ebene 2: Ankerglück am Horizont mit warmen Fenstern und Spiegelung */
export function citySvg(): string {
  const R = rng(11), H0 = WL_HORIZON;
  let town = '', win = '', streak = '';
  const lamp = (x: number, y: number, op: number) => {
    win += `<rect x="${n(x)}" y="${n(y)}" width="3.2" height="4.4" opacity="${n(op)}"/>`;
    if (op > 0.6 && y > 560) streak += `<rect x="${n(x + 0.6)}" y="${n(H0 + (H0 - y) * 0.6)}" width="2" height="${n(8 + R() * 14)}" opacity="${n(op * 0.25)}"/>`;
  };
  // hintere Reihe am Hang
  for (let x = 690; x < 1330;) {
    const w = 22 + R() * 26;
    if (x + w > 846 && x < 1026) { x = 1026; continue; }
    const base = Math.min(H0, ridgeY(x + w / 2) + 34 + R() * 26), h = 20 + R() * 28;
    town += house(x, base, w, h, R);
    if (R() < 0.6) lamp(x + w * (0.25 + R() * 0.5), base - h * 0.6, 0.3 + R() * 0.55);
    x += w + 2 + R() * 9;
  }
  // vordere Reihe am Wasser
  for (let x = 672; x < 1300;) {
    const w = 26 + R() * 30;
    if (x + w > 860 && x < 1012) { x = 1012; continue; }
    const h = 30 + R() * 44;
    town += house(x, H0, w, h, R);
    for (let k = 0; k < Math.floor(w / 12); k++) if (R() < 0.5) lamp(x + 5 + k * 11, H0 - h * (0.35 + R() * 0.3), 0.35 + R() * 0.6);
    x += w + 1 + R() * 5;
  }
  const cath = cathedral(935);
  // Rosette, Portal und Festungsfeuer
  win += '<circle cx="935" cy="496" r="6.5" opacity=".3"/><path d="M929 640V622a6 6 0 0 1 12 0V640Z" opacity=".42"/><rect x="416" y="448" width="4" height="7" opacity=".85"/>';
  streak += '<rect x="933" y="644" width="4" height="26" opacity=".14"/><rect x="417" y="642" width="3" height="20" opacity=".16"/>';
  const palms = palm(706, 604, 64, -10, R) + palm(1168, 618, 78, 14, R) + palm(1226, 628, 62, -8, R) + palm(1318, 632, 70, 12, R) + palm(214, 606, 58, 9, R);
  // Steg und kleine Boote, rechts eine flache Insel mit fernem Segler (sichtbar in 21:9)
  const pier = '<path d="M1290 639H1424V643H1290Z"/><path d="M1300 643V652M1330 643V652M1360 643V652M1390 643V652M1420 643V652" stroke="currentColor" stroke-width="2" fill="none"/>'
    + '<path d="M1436 646C1444 652 1472 652 1480 646Z"/><path d="M1456 646V600" stroke="currentColor" stroke-width="1.6" fill="none"/>'
    + '<path d="M2200 640C2280 628 2330 612 2400 610C2460 608 2520 620 2600 626V640Z"/>'
    + '<path d="M2296 638C2304 643 2332 643 2340 638Z"/><path d="M2309 638V614M2324 638V618" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M2310 616Q2318 622 2310 630ZM2325 620Q2331 625 2325 631Z"/>';
  const shapes = town + cath + fortress() + palms + pier;
  const hill = `M120 ${H0}${RIDGE.map(([x, y]) => `L${x} ${y}`).join('')}L1400 ${H0}Z`;
  const [bx, by, bw, bh] = WL_BOX.city;
  return `${svgOpen(WL_BOX.city)}<defs>`
    + `<pattern id="wl-rip" width="9" height="6" patternUnits="userSpaceOnUse"><rect width="9" height="2.6" fill="#fff"/></pattern>`
    + `<linearGradient id="wl-rfade" gradientUnits="userSpaceOnUse" x1="0" y1="${H0}" x2="0" y2="${H0 + 150}"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000"/></linearGradient>`
    + `<mask id="wl-crm" maskUnits="userSpaceOnUse" x="${bx}" y="${H0}" width="${bw}" height="${bh}"><rect x="${bx}" y="${H0}" width="${bw}" height="${by + bh - H0}" fill="url(#wl-rip)"/><rect x="${bx}" y="${H0}" width="${bw}" height="${by + bh - H0}" fill="url(#wl-rfade)"/></mask>`
    + `<linearGradient id="wl-haze" gradientUnits="userSpaceOnUse" x1="0" y1="470" x2="0" y2="${H0}"><stop offset="0" stop-color="#8197b2" stop-opacity="0"/><stop offset="1" stop-color="#8197b2" stop-opacity=".14"/></linearGradient>`
    + `<g id="wl-cty">${shapes}</g></defs>`
    + `<rect x="${bx}" y="470" width="${bw}" height="${H0 - 470}" fill="url(#wl-haze)"/>`
    + `<path d="${hill}" fill="#0f1822"/><path d="M120 ${H0}${RIDGE.map(([x, y]) => `L${x} ${y}`).join('')}" fill="none" stroke="#33455a" stroke-width="1.2" opacity=".45"/>`
    + '<use href="#wl-cty" x="1.5" y="-1.5" fill="#7d8fa8" color="#7d8fa8" opacity=".3"/><use href="#wl-cty" fill="#0a1219" color="#0a1219"/>'
    + `<g fill="#f2b46a">${win}</g>`
    + `<g mask="url(#wl-crm)"><use href="#wl-cty" transform="translate(0 ${2 * H0}) scale(1 -1)" fill="#03070b" color="#03070b" opacity=".55"/><path d="${hill}" transform="translate(0 ${2 * H0}) scale(1 -1)" fill="#060b10" opacity=".4"/></g>`
    + `<g fill="#f2b46a">${streak}</g></svg>`;
}

/** Ebene 3: Glitzerbahn des Mondes (zwei Sätze mit eigenem Startwert, die gegeneinander funkeln) */
export function glitterSvg(seed: number): string {
  const R = rng(seed), mx = WL_MOON.x;
  let d = '';
  for (let y = WL_HORIZON + 3; y < WL_H; ) {
    const t = (y - WL_HORIZON) / (WL_H - WL_HORIZON), spread = 50 + t * 440;
    const count = 2 + Math.floor(R() * 3 + t * 5);
    for (let k = 0; k < count; k++) {
      const dx = ((R() + R() + R() - 1.5) / 1.5) * spread * 0.5, len = 6 + R() * (16 + t * 70), h = 1 + t * 2.4;
      const op = (0.25 + R() * 0.65) * Math.max(0, 1 - Math.abs(dx) / (spread * 0.62)) * (1 - t * 0.4);
      if (op < 0.06) continue;
      d += `<rect x="${n(mx + dx - len / 2)}" y="${n(y)}" width="${n(len)}" height="${n(h)}" opacity="${n(op)}"/>`;
    }
    y += 2.2 + (y - WL_HORIZON) * 0.024;
  }
  return `${svgOpen(WL_BOX.glitter)}<g fill="#d6e0ec">${d}</g></svg>`;
}

// ---------- Ebene 4: Galeone ----------

/** geblähtes Rahsegel zwischen zwei Rahen (lokal: Bug = +x, Bauch nach vorn, Fuß nach unten gewölbt) */
function sail(cx: number, y0: number, h0: number, y1: number, h1: number, b: number): string {
  const dy = y1 - y0;
  return `M${n(cx - h0)} ${n(y0)}L${n(cx + h0)} ${n(y0)}C${n(cx + h0 + b * 0.5)} ${n(y0 + dy * 0.35)} ${n(cx + h1 + b)} ${n(y1 - dy * 0.25)} ${n(cx + h1 + b * 0.6)} ${n(y1)}`
    + `Q${n(cx + b * 0.4)} ${n(y1 + b * 0.9)} ${n(cx - h1 + b * 0.2)} ${n(y1)}C${n(cx - h1 - b * 0.3)} ${n(y1 - dy * 0.3)} ${n(cx - h0 - b * 0.2)} ${n(y0 + dy * 0.3)} ${n(cx - h0)} ${n(y0)}Z`;
}

interface MastDef { x: number; base: number; top: number; wb: number; wt: number; sails: readonly (readonly [number, number, number, number, number])[]; tops: readonly number[] }
const MASTS: readonly MastDef[] = [
  { x: 470, base: -128, top: -566, wb: 8, wt: 3.6, tops: [-300, -470], sails: [[-205, 122, -150, 130, 16], [-318, 96, -212, 116, 18], [-438, 66, -326, 92, 15], [-520, 40, -446, 62, 11]] },
  { x: 300, base: -106, top: -632, wb: 9, wt: 4, tops: [-330, -520], sails: [[-215, 132, -140, 140, 17], [-340, 104, -222, 128, 20], [-470, 70, -348, 100, 16], [-560, 44, -478, 66, 12]] },
  { x: 120, base: -150, top: -470, wb: 6, wt: 3.4, tops: [-320], sails: [[-400, 50, -330, 64, 10]] },
];

/** Ebene 4a: Galeone im Gegenlicht des Mondes, Bug nach links; Spiegelung im Wasser */
export function shipSvg(): string {
  const S = WL_SHIP.stern, WLY = WL_SHIP.waterline, K = WL_SHIP.scale;
  const hull = 'M0 -150L10 -161L118 -154L128 -122L300 -106L430 -110L446 -129L526 -133L548 -121L574 -99L566 -72C548 -32 506 -6 462 0L62 0C42 -20 30 -60 22 -92Z';
  let body = `<path d="${hull}"/>`, lines = '', sails = '', reefs = '', rat = '';
  // Reling mit Stützen
  let rail = 'M128 -130L300 -114L430 -118';
  for (let x = 140; x < 430; x += 14) rail += `M${x} ${n(-122 + (x - 128) * 0.06)}V${n(-130 + (x - 128) * 0.06)}`;
  lines += `<path d="${rail}" stroke-width="1.6"/>`;
  // Bugspriet, Klüverbaum
  body += '<path d="M548 -122L668 -162L670 -156L552 -112Z"/>';
  lines += '<path d="M640 -152L716 -176" stroke-width="3"/>';
  for (const m of MASTS) {
    body += `<path d="M${n(m.x - m.wb / 2)} ${m.base}L${n(m.x - m.wt / 2)} ${m.top}L${n(m.x + m.wt / 2)} ${m.top}L${n(m.x + m.wb / 2)} ${m.base}Z"/>`;
    for (const t of m.tops) body += `<path d="M${m.x - 17} ${t}H${m.x + 17}V${t + 5}H${m.x - 17}Z"/>`;
    for (const [y0, h0, y1, h1, b] of m.sails) {
      const d = sail(m.x, y0, h0, y1, h1, b * 1.45);
      body += `<path d="${d}"/>`;
      sails += `<path d="${d}"/>`;
      lines += `<path d="M${m.x - h0 - 8} ${y0 + 1}L${m.x + h0 + 8} ${y0 - 1}" stroke-width="${y0 < -400 ? 2.6 : 4}"/>`;
      for (const f of [0.38, 0.7]) {
        const yy = y0 + (y1 - y0) * f;
        reefs += `M${n(m.x - h0 - b * 0.1)} ${n(yy)}Q${n(m.x + b * 0.7)} ${n(yy + b * 0.55)} ${n(m.x + h1 + b * 0.55)} ${n(yy)}`;
      }
    }
    // Wanten (Fächer zur Bordwand) mit Webeleinen, Stengewanten
    const low = m.tops[0], rb = m.base + 6;
    let sh = '';
    for (let k = -3; k <= 3; k++) sh += `M${m.x + k * 2} ${low}L${m.x + k * 12} ${rb}`;
    lines += `<path d="${sh}" stroke-width="1.2"/>`;
    rat += `<path d="M${m.x - 6} ${low}L${m.x - 36} ${rb}H${m.x + 36}L${m.x + 6} ${low}Z"/>`;
    if (m.tops[1] !== undefined) {
      let st = '';
      for (let k = -2; k <= 2; k++) st += `M${m.x + k} ${m.tops[1]}L${m.x + k * 8} ${low}`;
      lines += `<path d="${st}" stroke-width="1"/>`;
    }
  }
  // Besan-Lateinersegel
  const lateen = 'M40 -178L192 -424C176 -330 154 -238 124 -168Z';
  body += `<path d="${lateen}"/>`;
  sails += `<path d="${lateen}"/>`;
  lines += '<path d="M30 -170L200 -436" stroke-width="3"/>';
  // Stage und Pardunen
  lines += '<path d="M470 -300L604 -138M470 -470L664 -160M470 -560L714 -176M300 -330L470 -134M300 -520L470 -300M300 -620L470 -470M120 -320L300 -150M120 -460L300 -330" stroke-width="1.3"/>';
  lines += '<path d="M300 -626L60 -156M470 -560L250 -112M120 -468L12 -160M300 -520L150 -122" stroke-width="1" opacity=".85"/>';
  // Brassen von den Rahnocken nach achtern
  lines += '<path d="M600 -205L330 -150M570 -318L330 -232M432 -215L150 -160M404 -340L160 -240" stroke-width=".9" opacity=".7"/>';
  // Wimpel am Großtopp, Flagge am Heck
  body += '<path d="M300 -630C330 -638 352 -626 386 -634C362 -626 336 -618 300 -620Z"/>';
  lines += '<path d="M10 -161L-28 -216" stroke-width="2.6"/>';
  body += '<path d="M-28 -216C-50 -224 -72 -208 -96 -216L-94 -182C-72 -174 -50 -190 -28 -182Z"/>';
  // Laternen und Heckgalerie
  let warm = '';
  for (let i = 0; i < 4; i++) warm += `<rect x="${8 + i * 13.5}" y="-143" width="9" height="13" opacity=".78"/>`;
  const glow = '<circle cx="14" cy="-172" r="26" fill="url(#wl-warm)"/><circle cx="34" cy="-136" r="40" fill="url(#wl-warm)" opacity=".55"/><circle cx="540" cy="-142" r="16" fill="url(#wl-warm)" opacity=".7"/>';
  warm += '<circle cx="14" cy="-172" r="3.4"/><circle cx="540" cy="-142" r="2.4"/><circle cx="300" cy="-338" r="2" opacity=".75"/>';
  // Bordwand: Barkhölzer im Kantenlicht, Bugwelle
  const wales = '<path d="M30 -62C200 -52 420 -56 556 -70" stroke-width="1.6" opacity=".22"/><path d="M44 -36C220 -28 430 -30 532 -42" stroke-width="1.3" opacity=".14"/>';
  const foam = '<path d="M462 -2C506 -6 540 -16 568 -34M500 -1C530 -2 556 -6 580 -14" stroke-width="2.4" opacity=".32"/><path d="M120 -1C220 1 340 1 460 -1" stroke-width="1.6" opacity=".18"/>';
  const ml = { x: (S - WL_MOON.x) / K, y: (WL_MOON.y - WLY) / K };
  const shp = `${body}<g fill="none" stroke="currentColor" stroke-linecap="round">${lines}</g>`;
  return `${svgOpen(WL_BOX.ship)}<defs>`
    + `<radialGradient id="wl-sl" gradientUnits="userSpaceOnUse" cx="${ml.x}" cy="${ml.y}" r="680"><stop offset="0" stop-color="#c3d0e2" stop-opacity=".44"/><stop offset=".28" stop-color="#9fb2cb" stop-opacity=".22"/><stop offset=".7" stop-color="#7d90aa" stop-opacity=".07"/><stop offset="1" stop-color="#7d90aa" stop-opacity=".025"/></radialGradient>`
    + '<linearGradient id="wl-sdk" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#020406" stop-opacity="0"/><stop offset="1" stop-color="#020406" stop-opacity=".6"/></linearGradient>'
    + '<radialGradient id="wl-warm"><stop offset="0" stop-color="#ffc27a" stop-opacity=".55"/><stop offset=".4" stop-color="#f0a058" stop-opacity=".18"/><stop offset="1" stop-color="#f0a058" stop-opacity="0"/></radialGradient>'
    + '<pattern id="wl-rat" width="8" height="5" patternUnits="userSpaceOnUse"><path d="M0 .5H8" stroke="#020406" stroke-width=".9"/></pattern>'
    + '<pattern id="wl-srip" width="10" height="6" patternUnits="userSpaceOnUse"><rect width="10" height="2.8" fill="#fff"/></pattern>'
    + '<linearGradient id="wl-sfade" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="200"><stop offset="0" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000"/></linearGradient>'
    + '<mask id="wl-srm" maskUnits="userSpaceOnUse" x="-140" y="0" width="900" height="320"><rect x="-140" y="0" width="900" height="320" fill="url(#wl-srip)"/><rect x="-140" y="0" width="900" height="320" fill="url(#wl-sfade)"/></mask>'
    + `<g id="wl-shp">${shp}</g></defs>`
    + `<g transform="translate(${S} ${WLY}) scale(${-K} ${K})">`
    + '<g mask="url(#wl-srm)"><use href="#wl-shp" transform="scale(1 -.5)" fill="#010305" color="#010305" opacity=".8"/></g>'
    + '<use href="#wl-shp" x="2.6" y="-2.6" fill="#b3c3d8" color="#b3c3d8" opacity=".5"/><use href="#wl-shp" fill="#020406" color="#020406"/>'
    + `<g fill="url(#wl-sl)">${sails}</g><g fill="url(#wl-sdk)">${sails}</g><path d="${reefs}" fill="none" stroke="#020406" stroke-width="1" opacity=".45"/>`
    + `<g fill="url(#wl-rat)">${rat}</g>`
    + `<g fill="none" stroke="#9fb1c8">${wales}</g><g fill="none" stroke="#c9d4e2" stroke-linecap="round">${foam}</g>`
    + `${glow}<g fill="#ffcf8f">${warm}</g></g></svg>`;
}

/** Ebene 4b: Dünung im Vordergrund – drei Reihen Wellenkämme, im Mondlicht nur nahe der Glitzerbahn hell */
export function swellSvg(): string {
  const R = rng(5), mx = WL_MOON.x, [bx, by, bw, bh] = WL_BOX.swell;
  const rows: readonly (readonly [number, number, number, number, string])[] = [
    [796, 5, 120, 0.5, '#050a10'], [856, 9, 210, 0.58, '#04080d'], [948, 15, 330, 0.68, '#03060a'],
  ];
  let out = '';
  for (const [y, a, wl, op, fill] of rows) {
    const p1 = R() * 6.28, p2 = R() * 6.28;
    let crest = '';
    for (let x = bx - 120; x <= bx + bw + 120; x += 16) {
      const yy = y + Math.sin((x / wl) * 6.283 + p1) * a + Math.sin((x / (wl * 0.43)) * 6.283 + p2) * a * 0.35;
      crest += `${crest ? 'L' : 'M'}${x} ${n(yy)}`;
    }
    out += `<path d="${crest}L${bx + bw + 120} ${by + bh}L${bx - 120} ${by + bh}Z" fill="${fill}" opacity="${op}"/><path d="${crest}" fill="none" stroke="url(#wl-crest)" stroke-width="${n(1.2 + a * 0.06)}"/>`;
  }
  const f = (x: number) => n(x / WL_W);
  return `${svgOpen(WL_BOX.swell)}<defs><linearGradient id="wl-crest" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${WL_W}" y2="0">`
    + `<stop offset="0" stop-color="#bccadc" stop-opacity=".05"/><stop offset="${f(mx - 460)}" stop-color="#bccadc" stop-opacity=".08"/><stop offset="${f(mx)}" stop-color="#d6e0ec" stop-opacity=".5"/>`
    + `<stop offset="${f(mx + 460)}" stop-color="#bccadc" stop-opacity=".08"/><stop offset="1" stop-color="#bccadc" stop-opacity=".05"/></linearGradient></defs>${out}</svg>`;
}

/** Lage einer Ebene auf der Bühne in Prozent (Bühne = ganzes Raster) */
export function boxStyle(box: readonly [number, number, number, number]): string {
  const [x, y, w, h] = box, p = (v: number, of: number) => `${Math.round((v / of) * 1e5) / 1e3}%`;
  return `left:${p(x, WL_W)};top:${p(y, WL_H)};width:${p(w, WL_W)};height:${p(h, WL_H)}`;
}

/** Drehpunkt des Schaukelns: Mitte des Rumpfs auf der Wasserlinie, in Prozent der Schiffs-Ebene */
function shipPivot(): string {
  const [x, y, w, h] = WL_BOX.ship, cx = WL_SHIP.stern - 290 * WL_SHIP.scale;
  return `${Math.round(((cx - x) / w) * 1000) / 10}% ${Math.round(((WL_SHIP.waterline - y) / h) * 1000) / 10}%`;
}

let cached: string | null = null;
/** ganze Bühne (einmal erzeugt, danach aus dem Zwischenspeicher) */
export function worldLoaderStage(): string {
  if (cached) return cached;
  cached = '<div class="wl-stage">'
    + `<div class="wl-l wl-moon">${moonSvg()}</div>`
    + `<div class="wl-l wl-clouds">${cloudSvg()}</div>`
    + `<div class="wl-l wl-city" style="${boxStyle(WL_BOX.city)}">${citySvg()}</div>`
    + '<div class="wl-fogl wl-haze"></div>'
    + `<div class="wl-l wl-glit a" style="${boxStyle(WL_BOX.glitter)}">${glitterSvg(31)}</div>`
    + `<div class="wl-l wl-glit b" style="${boxStyle(WL_BOX.glitter)}">${glitterSvg(57)}</div>`
    + '<div class="wl-fogl wl-mist"></div>'
    + `<div class="wl-l wl-ship" style="${boxStyle(WL_BOX.ship)};transform-origin:${shipPivot()}">${shipSvg()}</div>`
    + `<div class="wl-l wl-swell" style="${boxStyle(WL_BOX.swell)}">${swellSvg()}</div>`
    + '<div class="wl-fogl wl-wisp"></div>'
    + '</div>';
  return cached;
}
