/**
 * 4.9.8c-6 – Klänge der Schiffs-Effekte, rein prozedural (im Spiel berechnet: keine Datei, kein Laden, kein ElevenLabs). Jede Funktion
 * liefert Mono-Proben in [−1, 1] aus festem Zufall (gleicher Startwert = gleicher Klang); Schleifen schließen nahtlos (Schwingungen mit
 * ganzzahligen Perioden in der Schleifenlänge, Rauschen mit Überblendung des Überhangs an den Anfang). `registerShipFxSounds` legt sie
 * als Klänge in der Audio-Bank an (`AudioSampleBank.registerProcedural`), danach laufen sie wie Aufnahmen über Raum, Busse und Pause.
 *
 *  - `fx.ghost`  Geisterfeuer: tiefer, schwebender Akkord, flüsterndes Rauschen mit wandernder Formante (Schleife 4 s)
 *  - `fx.arc`    Lichtbögen: Netzbrummen mit Obertönen und Knistern (Schleife 2 s)
 *  - `fx.zap`    Überschlag eines Bogens: Knall, Zischen, fallender Pfeifton (einmal, 0,7 s)
 *  - `fx.hiss`   Auszischen beim Untergang: Dampfstoß mit Zischen und Knacken (einmal, 2,6 s)
 *  - `fx.abyss`  Blutmond: tiefes Grollen mit doppeltem Herzschlag (Schleife 4 s)
 *  - `fx.sparkle` Königsglut: feines Glitzern hoher Funken (Schleife 3 s)
 */
import { bank } from './AudioSampleBank';

export type ShipFxSoundId = 'fx.ghost' | 'fx.arc' | 'fx.zap' | 'fx.hiss' | 'fx.abyss' | 'fx.sparkle';

/** Länge (s), Schleife, Pegel (dB) und Reichweiten-Profil je Klang */
export const SHIP_FX_SOUNDS: Readonly<Record<ShipFxSoundId, { dur: number; loop: boolean; gainDb: number; seed: number }>> = {
  'fx.ghost': { dur: 4, loop: true, gainDb: -9, seed: 11 },
  'fx.arc': { dur: 2, loop: true, gainDb: -13, seed: 23 },
  'fx.zap': { dur: 0.7, loop: false, gainDb: -6, seed: 37 },
  'fx.hiss': { dur: 2.6, loop: false, gainDb: -7, seed: 41 },
  'fx.abyss': { dur: 4, loop: true, gainDb: -8, seed: 53 },
  'fx.sparkle': { dur: 3, loop: true, gainDb: -14, seed: 67 },
};

/** fester Zufall (mulberry32) */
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

/** Zweipol-Filter (RBJ) mit nachführbaren Werten */
class Biquad {
  private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  set(kind: 'lp' | 'hp' | 'bp', f: number, q: number, sr: number) {
    const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, cw = Math.cos(w), al = Math.sin(w) / (2 * q);
    let b0: number, b1: number, b2: number;
    if (kind === 'lp') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2; }
    else if (kind === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2; }
    else { b0 = al; b1 = 0; b2 = -al; }
    const a0 = 1 + al;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = (-2 * cw) / a0; this.a2 = (1 - al) / a0;
    return this;
  }
  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/** Überhang `x[n … n+f)` an den Anfang blenden (gleiche Leistung): Schleife ohne Knacks; gibt die ersten n Proben zurück */
function seam(x: Float32Array, n: number): Float32Array {
  const f = x.length - n;
  const out = x.slice(0, n);
  for (let i = 0; i < f; i++) {
    const w = (i + 0.5) / f;
    out[i] = x[i] * Math.sin(w * Math.PI / 2) + x[n + i] * Math.cos(w * Math.PI / 2);
  }
  return out;
}

/** Spitze auf `peak` bringen (NaN-sicher) */
function normalize(x: Float32Array, peak: number): Float32Array {
  let m = 0;
  for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > m && Number.isFinite(v)) m = v; }
  const k = m > 1e-9 ? peak / m : 0;
  for (let i = 0; i < x.length; i++) x[i] = Number.isFinite(x[i]) ? x[i] * k : 0;
  return x;
}

const TAU = Math.PI * 2;

/** Geisterfeuer: Akkord aus ganzzahligen Perioden (4 s), flüsterndes Rauschen mit wandernder Formante */
function ghost(sr: number): Float32Array {
  const S = SHIP_FX_SOUNDS['fx.ghost'], n = Math.round(S.dur * sr), f = Math.round(0.3 * sr), r = rng(S.seed);
  const x = new Float32Array(n + f);
  const tones: [number, number][] = [[55, 0.2], [82.5, 0.11], [110.25, 0.13], [164.75, 0.07], [220.5, 0.035]];
  const bp = new Biquad(), bp2 = new Biquad();
  for (let i = 0; i < n + f; i++) {
    const t = i / sr;
    let v = 0;
    for (const [hz, a] of tones) v += a * Math.sin(TAU * hz * t + a * 9);
    v *= 0.62 + 0.38 * Math.sin(TAU * 0.5 * t);
    if ((i & 63) === 0) {
      const c = 820 + 420 * Math.sin(TAU * 0.25 * t) + 160 * Math.sin(TAU * 0.75 * t + 1);
      bp.set('bp', c, 6, sr); bp2.set('bp', c * 2.3, 9, sr);
    }
    const nz = r() * 2 - 1;
    const gust = 0.5 + 0.5 * Math.sin(TAU * 0.25 * t + 0.6) * Math.sin(TAU * 0.75 * t);
    v += (bp.run(nz) * 0.9 + bp2.run(nz) * 0.45) * (0.18 + 0.5 * gust * gust);
    x[i] = v;
  }
  return normalize(seam(x, n), 0.8);
}

/** Lichtbogen-Brummen: 100 Hz mit Obertönen (200 Perioden in 2 s), Knistern als kurze Rauschstöße (umlaufend geschrieben) */
function arc(sr: number): Float32Array {
  const S = SHIP_FX_SOUNDS['fx.arc'], n = Math.round(S.dur * sr), r = rng(S.seed);
  const x = new Float32Array(n);
  const ph = Array.from({ length: 18 }, () => r() * TAU);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = 0;
    for (let k = 1; k <= 18; k++) v += Math.sin(TAU * 100 * k * t + ph[k - 1]) / (k * (k % 2 ? 1 : 1.6));
    x[i] = v * 0.22 * (0.8 + 0.2 * Math.sin(TAU * 3 * t));
  }
  const hp = new Biquad().set('hp', 2400, 0.7, sr);
  const bursts = Math.round(S.dur * 46);
  for (let b = 0; b < bursts; b++) {
    const at = Math.floor(r() * n), len = Math.round((0.002 + r() * 0.006) * sr), amp = 0.25 + r() * r() * 1.2;
    for (let j = 0; j < len; j++) x[(at + j) % n] += hp.run(r() * 2 - 1) * amp * Math.exp(-j / (len * 0.35));
  }
  return normalize(x, 0.7);
}

/** Überschlag: Knall (Rauschen τ 25 ms), Zischen mit Aussetzern (τ 180 ms), fallender Pfeifton 2 200 → 300 Hz */
function zap(sr: number): Float32Array {
  const S = SHIP_FX_SOUNDS['fx.zap'], n = Math.round(S.dur * sr), r = rng(S.seed);
  const x = new Float32Array(n);
  const hp = new Biquad().set('hp', 1500, 0.7, sr);
  let phase = 0, gate = 1;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if ((i & 127) === 0) gate = r() < 0.7 ? 1 : 0.15;
    const nz = r() * 2 - 1;
    let v = nz * Math.exp(-t / 0.025) * 1.2;
    v += hp.run(nz) * Math.exp(-t / 0.18) * gate * 0.8;
    const hz = 300 + 1900 * Math.exp(-t / 0.08);
    phase += TAU * hz / sr;
    v += Math.sin(phase) * 0.3 * Math.exp(-t / 0.12);
    x[i] = v * Math.min(1, t / 0.0015);
  }
  return normalize(x, 0.9);
}

/** Dampfstoß: tiefer Stoß (70 Hz), Zischen (Hochpass 1,8 kHz, Glanz 5 kHz), Knacken in der ersten Sekunde */
function hiss(sr: number): Float32Array {
  const S = SHIP_FX_SOUNDS['fx.hiss'], n = Math.round(S.dur * sr), r = rng(S.seed);
  const x = new Float32Array(n);
  const hp = new Biquad().set('hp', 1800, 0.8, sr), bp = new Biquad().set('bp', 5200, 1.4, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.04) * (t < 0.4 ? 1 : Math.exp(-(t - 0.4) / 0.7));
    const nz = r() * 2 - 1;
    let v = (hp.run(nz) * 0.8 + bp.run(nz) * 0.9) * env;
    v += Math.sin(TAU * 70 * t) * Math.exp(-t / 0.15) * 0.6 * Math.min(1, t / 0.01);
    if (t < 1.2 && r() < 0.0009) v += (r() * 2 - 1) * 1.4;
    x[i] = v;
  }
  return normalize(x, 0.85);
}

/** Blutmond: braunes Rauschen unter 120 Hz, doppelter Herzschlag (48 Hz, alle 2 s) */
function abyss(sr: number): Float32Array {
  const S = SHIP_FX_SOUNDS['fx.abyss'], n = Math.round(S.dur * sr), f = Math.round(0.3 * sr), r = rng(S.seed);
  const x = new Float32Array(n + f);
  const lp = new Biquad().set('lp', 120, 0.9, sr);
  let brown = 0;
  for (let i = 0; i < n + f; i++) {
    const t = i / sr;
    brown = brown * 0.995 + (r() * 2 - 1) * 0.06;
    let v = lp.run(brown) * 1.6;
    const tb = t % 2;
    const beat = (u: number) => (u > 0 ? Math.exp(-u / 0.09) * Math.min(1, u / 0.006) : 0);
    v += Math.sin(TAU * 48 * t) * (beat(tb) + 0.7 * beat(tb - 0.32)) * 0.9;
    x[i] = v;
  }
  return normalize(seam(x, n), 0.8);
}

/** Königsglut: hohe, kurze Glitzer-Töne (3 – 7 kHz, umlaufend geschrieben), leises Rauschbett */
function sparkle(sr: number): Float32Array {
  const S = SHIP_FX_SOUNDS['fx.sparkle'], n = Math.round(S.dur * sr), r = rng(S.seed);
  const x = new Float32Array(n);
  const hp = new Biquad().set('hp', 4000, 0.7, sr);
  for (let i = 0; i < n; i++) x[i] = hp.run(r() * 2 - 1) * 0.03;
  const pings = Math.round(S.dur * 13);
  for (let p = 0; p < pings; p++) {
    const at = Math.floor(r() * n), hz = 3000 + r() * 4000, tau = 0.015 + r() * 0.03, amp = 0.2 + r() * 0.5;
    const len = Math.round(tau * 6 * sr);
    for (let j = 0; j < len; j++) x[(at + j) % n] += Math.sin(TAU * hz * j / sr) * amp * Math.exp(-j / (tau * sr));
  }
  return normalize(x, 0.6);
}

const MAKERS: Readonly<Record<ShipFxSoundId, (sr: number) => Float32Array>> = {
  'fx.ghost': ghost, 'fx.arc': arc, 'fx.zap': zap, 'fx.hiss': hiss, 'fx.abyss': abyss, 'fx.sparkle': sparkle,
};

/** Proben eines Klangs (rein, für Tests und die Bank) */
export function shipFxSamples(id: ShipFxSoundId, sr: number): Float32Array { return MAKERS[id](sr); }

const asked = new Set<ShipFxSoundId>();
/**
 * Klänge in der Audio-Bank anlegen (einmal je Klang; schlägt es fehl – noch kein Klang-Takt –, versucht der nächste Aufruf es wieder).
 * Rückgabe: alle angefragten sind angelegt.
 */
export function registerShipFxSounds(ids: readonly ShipFxSoundId[]): boolean {
  let all = true;
  for (const id of ids) {
    if (asked.has(id)) continue;
    all = false;
    asked.add(id);
    const S = SHIP_FX_SOUNDS[id];
    void bank.registerProcedural(id, { bus: 'sfx', gainDb: S.gainDb, profile: 'foot', loop: S.loop }, (ctx) => {
      const data = shipFxSamples(id, ctx.sampleRate);
      const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buf.getChannelData(0).set(data);
      return buf;
    }).then((ok) => { if (!ok) asked.delete(id); });
  }
  return all;
}
