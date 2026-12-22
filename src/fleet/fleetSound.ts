// Etappe 5.0b · Klänge der Armada, des Hafenmeisters und der Gacha-Zeremonie – rein prozedural über WebAudio (keine Dateien, keine Kontingente):
// Flotten-Signalhorn, Hafenmeister-Glocke, Expeditions-Stempel, Fern-Kanonendonner, Gacha-Trommelwirbel, Messing-Fanfare, Messing-Klick der Knöpfe.
// Ziel ist der Effekt- bzw. Oberflächen-Bus der Klangbank (gleiche Mischung, Sidechain und Totenstille wie alle anderen Klänge).

import { bank } from '../audio/AudioSampleBank';

/** Zähler für Tests und die Prüfrunde */
export const fleetSoundStats = { horns: 0, bells: 0, stamps: 0, thunder: 0, drums: 0, fanfares: 0, clicks: 0 };

function out(ui = false): { ctx: AudioContext; dest: AudioNode } | null {
  const ctx = bank.ctx, bus = bank.bus;
  if (!ctx || !bus || ctx.state !== 'running') return null;
  return { ctx, dest: ui ? bus.ui : bus.sfx };
}

let noiseBuf: AudioBuffer | null = null;
function noise(ctx: BaseAudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const n = Math.floor(ctx.sampleRate * 0.8);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  let s = 0x2545f491;
  for (let i = 0; i < n; i++) { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x297a2d39) | 0; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; }
  noiseBuf = b;
  return b;
}

/** Hüllkurve: Anstieg, Halten, Abklingen (Sekunden ab t) */
function env(g: GainNode, t: number, a: number, peak: number, hold: number, rel: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.setValueAtTime(Math.max(0.0002, peak), t + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
}

/** Ein Messing-Ton: Sägezahn + Rechteck durch einen sich öffnenden Tiefpass (Blechbläser-Charakter), leichtes Vibrato */
function brass(ctx: AudioContext, dest: AudioNode, t: number, f: number, d: number, vol: number, bright = 1) {
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 2.2;
  lp.frequency.setValueAtTime(f * 1.2, t);
  lp.frequency.linearRampToValueAtTime(f * (3.2 + 2.2 * bright), t + 0.08);
  lp.frequency.linearRampToValueAtTime(f * (2.4 + bright), t + d);
  g.connect(lp).connect(dest);
  env(g, t, 0.045, vol, Math.max(0.02, d - 0.14), 0.18);
  const vib = ctx.createOscillator(), vg = ctx.createGain();
  vib.frequency.value = 5.4; vg.gain.value = f * 0.006;
  vib.connect(vg);
  for (const [type, k, mul] of [['sawtooth', 1, 0.7], ['square', 1.002, 0.3]] as const) {
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.type = type; o.frequency.value = f * k; og.gain.value = mul;
    vg.connect(o.frequency);
    o.connect(og).connect(g);
    o.start(t); o.stop(t + d + 0.25);
  }
  vib.start(t); vib.stop(t + d + 0.25);
}

/**
 * Flotten-Signalhorn: je Befehl ein eigenes Motiv auf dem Naturton-Horn (Grundton 196 Hz). Fokus = scharfer Doppelstoß, Formation = Dreiklang
 * aufwärts, Eskorte = langer Ruhe-Ton, Rückzug = fallende Quarte.
 */
const HORN: Record<string, readonly [number, number][]> = {
  fokus: [[392, 0.14], [392, 0.14], [587, 0.42]],
  formation: [[294, 0.2], [392, 0.2], [494, 0.42]],
  eskorte: [[392, 0.7]],
  aggressiv: [[392, 0.12], [494, 0.12], [587, 0.12], [784, 0.4]],
  rueckzug: [[587, 0.3], [440, 0.55]],
};
export function fleetHorn(kind: keyof typeof HORN | string, vol = 0.2) {
  fleetSoundStats.horns++;
  const o = out();
  if (!o) return;
  const { ctx, dest } = o;
  let t = ctx.currentTime + 0.02;
  for (const [f, d] of HORN[kind] ?? HORN.eskorte) { brass(ctx, dest, t, f, d, vol, 0.6); t += d + 0.05; }
}

/** Hafenmeister-Glocke: Schiffsglocke mit unharmonischen Teiltönen, zweimal angeschlagen */
export function harborBell(vol = 0.22, strikes = 2) {
  fleetSoundStats.bells++;
  const o = out();
  if (!o) return;
  const { ctx, dest } = o;
  const PART = [[1, 1], [2.02, 0.5], [2.74, 0.35], [4.07, 0.2], [5.43, 0.12]] as const;
  for (let k = 0; k < strikes; k++) {
    const t = ctx.currentTime + 0.02 + k * 0.42;
    for (const [m, a] of PART) {
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = 620 * m;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * a, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2 / m + 0.4);
      osc.connect(g).connect(dest);
      osc.start(t); osc.stop(t + 3);
    }
  }
}

/** Expeditions-Stempel bzw. Wachssiegel auf Pergament: dumpfer Holzschlag + Papierrascheln */
export function stampThud(vol = 0.32) {
  fleetSoundStats.stamps++;
  const o = out(true);
  if (!o) return;
  const { ctx, dest } = o;
  const t = ctx.currentTime + 0.01;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(180, t);
  osc.frequency.exponentialRampToValueAtTime(70, t + 0.12);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  osc.connect(g).connect(dest);
  osc.start(t); osc.stop(t + 0.3);
  const n = ctx.createBufferSource(), ng = ctx.createGain(), hp = ctx.createBiquadFilter();
  n.buffer = noise(ctx); hp.type = 'highpass'; hp.frequency.value = 2400;
  ng.gain.setValueAtTime(vol * 0.35, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  n.connect(hp).connect(ng).connect(dest);
  n.start(t, 0.1, 0.2);
}

/** Fern-Kanonendonner (Rückkehr einer Expedition, Logbuch): tiefes, gefiltertes Grollen in zwei bis drei Schlägen */
export function distantCannon(vol = 0.3, n = 3) {
  fleetSoundStats.thunder++;
  const o = out();
  if (!o) return;
  const { ctx, dest } = o;
  for (let k = 0; k < n; k++) {
    const t = ctx.currentTime + 0.05 + k * (0.38 + 0.11 * k);
    const src = ctx.createBufferSource(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    src.buffer = noise(ctx); lp.type = 'lowpass'; lp.frequency.value = 180 - k * 25;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * (1 - k * 0.2), t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    src.connect(lp).connect(g).connect(dest);
    src.start(t, k * 0.07, 1.5);
  }
}

/** Gacha-Trommelwirbel: Kleine Trommel mit wachsender Dichte und Lautstärke (Dauer s), endet mit einem Schlag */
export function drumRoll(dur = 1.4, vol = 0.22) {
  fleetSoundStats.drums++;
  const o = out(true);
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + 0.02;
  let t = 0, i = 0;
  while (t < dur && i < 120) {
    const k = t / dur;
    const at = t0 + t;
    const src = ctx.createBufferSource(), g = ctx.createGain(), bp = ctx.createBiquadFilter();
    src.buffer = noise(ctx); bp.type = 'bandpass'; bp.frequency.value = 1800 + 600 * k; bp.Q.value = 0.9;
    g.gain.setValueAtTime(vol * (0.25 + 0.75 * k) * (i % 2 ? 0.8 : 1), at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
    src.connect(bp).connect(g).connect(dest);
    src.start(at, (i * 0.013) % 0.6, 0.08);
    t += 0.085 - 0.05 * k;
    i++;
  }
  // Schlussschlag: Pauke
  const at = t0 + dur;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(110, at);
  osc.frequency.exponentialRampToValueAtTime(52, at + 0.35);
  g.gain.setValueAtTime(vol * 1.6, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.7);
  osc.connect(g).connect(dest);
  osc.start(at); osc.stop(at + 0.8);
}

/**
 * Messing-Fanfare: je Seltenheit (0 … 4) länger und höher; Legendär und Mythisch mit Akkord-Schluss und Pauke.
 * Gewöhnlich = kurzer Ruf, Selten = Quarte, Episch = Dreiklang, Legendär = Fanfare in C, Mythisch = Fanfare mit Mollwendung und Oktavsprung.
 */
const FANFARE: readonly (readonly [number, number][])[] = [
  [[392, 0.18]],
  [[392, 0.14], [523, 0.32]],
  [[392, 0.12], [494, 0.12], [587, 0.4]],
  [[392, 0.12], [392, 0.12], [523, 0.12], [659, 0.18], [784, 0.62]],
  [[311, 0.14], [392, 0.14], [466, 0.14], [622, 0.2], [784, 0.2], [933, 0.82]],
];
export function brassFanfare(rarity: number, vol = 0.18) {
  fleetSoundStats.fanfares++;
  const o = out(true);
  if (!o) return;
  const { ctx, dest } = o;
  const r = Math.max(0, Math.min(4, Math.floor(rarity)));
  let t = ctx.currentTime + 0.03;
  for (const [f, d] of FANFARE[r]) { brass(ctx, dest, t, f, d, vol, 0.4 + r * 0.25); t += d + 0.03; }
  if (r >= 3) {
    // Schlussakkord: Quinte und Oktave unter dem letzten Ton
    const last = FANFARE[r][FANFARE[r].length - 1];
    const ts = t - last[1] - 0.03;
    brass(ctx, dest, ts, last[0] * 0.75, last[1], vol * 0.7, 0.5);
    brass(ctx, dest, ts, last[0] * 0.5, last[1], vol * 0.6, 0.4);
  }
}

/** Messing-Klick der Knöpfe: kurzer, heller Metallton mit Holz-Unterton */
export function brassClick(vol = 0.12) {
  fleetSoundStats.clicks++;
  const o = out(true);
  if (!o) return;
  const { ctx, dest } = o;
  const t = ctx.currentTime + 0.005;
  for (const [f, a, d] of [[2630, 1, 0.06], [3970, 0.45, 0.04], [420, 0.6, 0.05]] as const) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = f < 1000 ? 'triangle' : 'sine'; osc.frequency.value = f;
    g.gain.setValueAtTime(vol * a, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    osc.connect(g).connect(dest);
    osc.start(t); osc.stop(t + d + 0.02);
  }
}
