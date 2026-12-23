// Update 6.0 (1.2): Himmels-Look als reine Daten (ohne three.js) – Farbverlauf über fünf Höhen, getrennt für die Sonnenseite und die Gegenseite
// des Himmels, dazu Mondphase, Wolkenmenge und die Regeln für God-Rays. Die Umgebung (world/environment.ts) mischt daraus je Bild die Uniforms
// des Himmels-Shaders (world/sky.ts) und des Dunsts (render/atmosphere.ts); Meer, Dunst und Himmel rechnen am Horizont mit derselben Farbe.

/** Höhen der fünf Farbstützen (Sinus der Höhe über dem Horizont): Wasserlinie, 4°, 12°, 27°, Zenit */
export const SKY_STOPS = [0, 0.07, 0.2, 0.45, 1] as const;

export interface SkyKey {
  /** Uhrzeit 0 … 24 */
  h: number;
  /** Farben zur Sonne hin (von der Wasserlinie zum Zenit) */
  sun: readonly [number, number, number, number, number];
  /** Farben auf der Gegenseite (Erdschatten und rosa Gürtel in der Dämmerung) */
  anti: readonly [number, number, number, number, number];
  /** Direktes Licht auf den Wolken und Licht ihrer Schattenseite */
  cloudLit: number;
  cloudShade: number;
}

/**
 * Farbfolgen über den Tag:
 *  - Morgenrot: Saphir im Zenit → Lavendel → Pfirsichgold und Rosenrot → Bernstein über der Wasserlinie,
 *  - Tag: tiefes Azur → Karibikblau → helles Türkis am Horizont,
 *  - Abendrot: Purpurviolett → Karmin und Koralle → Kupfergold am Horizont,
 *  - Nacht: Samtblau mit hellem Dunstsaum.
 */
export const SKY_KEYS: readonly SkyKey[] = [
  { h: 0, sun: [0x1a2d50, 0x132444, 0x0c1a37, 0x07112b, 0x030a1f], anti: [0x1a2d50, 0x132444, 0x0c1a37, 0x07112b, 0x030a1f], cloudLit: 0x5a6274, cloudShade: 0x0d121e },
  { h: 4.5, sun: [0x22365c, 0x1a2c52, 0x102144, 0x0a1736, 0x050d27], anti: [0x1b2f54, 0x142748, 0x0d1c3b, 0x08132e, 0x040b22], cloudLit: 0x5e6678, cloudShade: 0x0f1522 },
  // Blaue Stunde: ein schmaler Glutsaum über dem Wasser, darüber Lavendel und tiefes Blau
  { h: 5.15, sun: [0xb4665a, 0x8c6484, 0x54588c, 0x24376e, 0x0c1c4a], anti: [0x344670, 0x2f4270, 0x213566, 0x142756, 0x0a1842], cloudLit: 0xb08a9c, cloudShade: 0x28325a },
  // Morgenrot kurz vor dem Sonnenaufgang
  { h: 5.7, sun: [0xffa04e, 0xf58a78, 0xc592b8, 0x5f7abc, 0x1a3c88], anti: [0x6c6e98, 0xa884ac, 0x7e88bc, 0x3f62a6, 0x1a3c82], cloudLit: 0xffa58c, cloudShade: 0x5c5c90 },
  { h: 6.15, sun: [0xffae52, 0xff9c74, 0xe6aab4, 0x86a2d6, 0x2658ae], anti: [0x9698b8, 0xcea2bc, 0x98a6d2, 0x5682c6, 0x224e9e], cloudLit: 0xffc296, cloudShade: 0x8084b4 },
  { h: 6.9, sun: [0xffc878, 0xffbc8a, 0xd8bec0, 0x78a8da, 0x2764ba], anti: [0xc4cbda, 0xcaccdc, 0xa2bee2, 0x5c9edc, 0x2668ba], cloudLit: 0xffe6c4, cloudShade: 0x93a6cc },
  { h: 8.5, sun: [0xe2f0e6, 0xcbe8ee, 0x92cbf0, 0x4aa2e6, 0x1d78d2], anti: [0xd2ebec, 0xb6e0f0, 0x82c0ee, 0x429ae2, 0x1b72cc], cloudLit: 0xffffff, cloudShade: 0x93aed6 },
  { h: 12.5, sun: [0xbce6f0, 0x9cd6f2, 0x60b2ee, 0x2c88de, 0x0d5cc2], anti: [0xb8e4f0, 0x98d4f2, 0x5cb0ee, 0x2a86de, 0x0d5cc2], cloudLit: 0xffffff, cloudShade: 0x7f9cc6 },
  { h: 16, sun: [0xe8eed6, 0xd2e4e4, 0x9accea, 0x4e9fe0, 0x1f74ca], anti: [0xd4e8ea, 0xb8dcee, 0x86bfec, 0x4698de, 0x1d6ec4], cloudLit: 0xfffaf0, cloudShade: 0x93aed6 },
  // Goldene Stunde: honigfarbener Horizont, noch blauer Zenit
  { h: 17.1, sun: [0xffca78, 0xffb878, 0xe2b29c, 0x82a2cc, 0x2c62b0], anti: [0xc2c6d2, 0xccbcc6, 0xa2b4d8, 0x6492d0, 0x2d62b2], cloudLit: 0xffe2ae, cloudShade: 0x72789e },
  { h: 17.7, sun: [0xffb044, 0xff8c4e, 0xe67c70, 0x8a80ac, 0x345494], anti: [0x9a8eae, 0xc48ea6, 0x9a86b4, 0x6078b2, 0x304a98], cloudLit: 0xffb878, cloudShade: 0x60587c },
  // Abendrot: Kupfergold, Koralle, Karmin, Purpur
  { h: 18.15, sun: [0xff9e34, 0xff6038, 0xd24a48, 0x64446e, 0x253062], anti: [0x6a5880, 0xa86880, 0x765a86, 0x424a82, 0x222c68], cloudLit: 0xff8c56, cloudShade: 0x4a4068 },
  { h: 18.7, sun: [0xf67a30, 0xd2483a, 0x963650, 0x43305e, 0x181c48], anti: [0x40406e, 0x6c4a7e, 0x524684, 0x2f3874, 0x182054], cloudLit: 0xe4685c, cloudShade: 0x342f54 },
  { h: 19.4, sun: [0x96484e, 0x74385e, 0x46306a, 0x24265c, 0x0e1440], anti: [0x283460, 0x2a3262, 0x222a5a, 0x151d4a, 0x0a1138], cloudLit: 0x9a5a86, cloudShade: 0x262550 },
  { h: 20.3, sun: [0x343658, 0x26305a, 0x18254c, 0x0d183a, 0x050d28], anti: [0x1e3056, 0x16284c, 0x0f1e3e, 0x091430, 0x040b22], cloudLit: 0x6c7490, cloudShade: 0x141a2e },
  { h: 21.2, sun: [0x1a2d50, 0x132444, 0x0c1a37, 0x07112b, 0x030a1f], anti: [0x1a2d50, 0x132444, 0x0c1a37, 0x07112b, 0x030a1f], cloudLit: 0x5a6274, cloudShade: 0x0d121e },
];

/** Linear-RGB je Stütze (einmal gerechnet) */
const LIN: number[][] = [];
const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const pushHex = (hex: number, a: number[]) => { a.push(lin((hex >> 16) & 255), lin((hex >> 8) & 255), lin(hex & 255)); };
for (const k of SKY_KEYS) {
  const a: number[] = [];
  for (const c of k.sun) pushHex(c, a);
  for (const c of k.anti) pushHex(c, a);
  pushHex(k.cloudLit, a);
  pushHex(k.cloudShade, a);
  LIN.push(a);
}

/** 36 Zahlen: 5 Farben Sonnenseite, 5 Farben Gegenseite, Wolkenlicht, Wolkenschatten (linear, je r g b) */
export const SKY_SAMPLE_N = 36;
export const newSkySample = (): Float32Array => new Float32Array(SKY_SAMPLE_N);

/** Himmelsfarben für eine Uhrzeit (weich zwischen den Stützen); schreibt in `out`, legt nichts Neues an */
export function sampleSky(hour: number, out: Float32Array): Float32Array {
  const h = ((hour % 24) + 24) % 24, n = SKY_KEYS.length;
  let i = 0;
  while (i < n - 1 && SKY_KEYS[i + 1].h <= h) i++;
  const j = (i + 1) % n, ha = SKY_KEYS[i].h, hb = j === 0 ? 24 + SKY_KEYS[0].h : SKY_KEYS[j].h;
  let t = hb > ha ? (h - ha) / (hb - ha) : 0;
  t = t * t * (3 - 2 * t);
  const A = LIN[i], B = LIN[j];
  for (let k = 0; k < SKY_SAMPLE_N; k++) out[k] = A[k] + (B[k] - A[k]) * t;
  return out;
}

// ---- Mond -------------------------------------------------------------------------------------------------------------------------------

/** Ein Mondumlauf in Spieltagen; Tag 0 = Vollmond. Nie ganz Neumond: die schmalste Sichel bleibt sichtbar (Orientierung in dunklen Nächten). */
export const MOON = { cycle: 8, minLit: 0.1, lightMin: 0.42 } as const;

/**
 * Mondphase eines Spieltags (mit Bruchteilen, sie läuft stetig weiter): 0 = Vollmond, 0,5 = schmalste Sichel, danach wieder zunehmend.
 * `wax` = −1 abnehmend, +1 zunehmend (welche Seite leuchtet).
 */
export function moonPhase(day: number): number {
  const p = (day / MOON.cycle) % 1;
  return p < 0 ? p + 1 : p;
}

/** Winkel zwischen Mond und Lichtquelle (Radiant): 0 = voll beleuchtet, wächst bis zur schmalsten Sichel; Vorzeichen = beleuchtete Seite */
export function moonAngle(phase: number): number {
  const p = phase - Math.floor(phase), k = p <= 0.5 ? p * 2 : (1 - p) * 2; // 0 … 1 … 0
  // beleuchteter Anteil (1 + cos w) / 2 darf nicht unter minLit fallen
  const max = Math.acos(2 * MOON.minLit - 1);
  return k * max * (p <= 0.5 ? 1 : -1);
}

/** Beleuchteter Anteil der Mondscheibe 0 … 1 */
export function moonLit(phase: number): number { return (1 + Math.cos(moonAngle(phase))) / 2; }

/** Faktor auf das Mondlicht (Vollmond 1): Sichelnächte sind dunkler, aber nie schwarz */
export function moonLightK(phase: number): number {
  const l = moonLit(phase);
  return MOON.lightMin + (1 - MOON.lightMin) * Math.pow(l, 0.8);
}

/** Deutscher Name der Mondphase (Anzeigen, Kalender) */
export function moonName(phase: number): string {
  const l = moonLit(phase), wax = moonAngle(phase) < 0;
  if (l > 0.94) return 'Vollmond';
  if (l < 0.2) return wax ? 'Zunehmende Sichel' : 'Abnehmende Sichel';
  if (l < 0.62) return wax ? 'Zunehmender Halbmond' : 'Abnehmender Halbmond';
  return wax ? 'Zunehmender Mond' : 'Abnehmender Mond';
}

// ---- Wolken -----------------------------------------------------------------------------------------------------------------------------

/**
 * Bedeckter Anteil des Himmels aus den Wetterwerten `clouds` (0 … 1) und `cloudDark` (0 … 1): Schönwetter-Kumulus ≈ 0,2, Passat ≈ 0,6,
 * Regen geschlossen, Sturm und Orkan über 1 (dichte Decke ohne Lücken).
 */
export function cloudArea(clouds: number, dark: number): number {
  const c = clouds < 0 ? 0 : clouds > 1 ? 1 : clouds, d = dark < 0 ? 0 : dark > 1 ? 1 : dark;
  return 0.05 + 0.58 * c * c + 0.52 * d * c;
}

/** Wolkenschicht in Metern: Unterkante, Oberkante bei Schönwetter und bei Gewittertürmen, Halbmesser der Himmelsschale, Kachel des Bedeckungsfelds */
export const CLOUD_LAYER = { base: 900, top: 2300, tower: 3900, shell: 620000, tile: 16384, far: 42000 } as const;

/** Zug der Wolken in m/s aus der Windstärke; der Orkan jagt sie */
export function cloudSpeed(wind: number, fury: number): number { return (9 + 21 * wind) * (1 + 1.7 * fury); }
