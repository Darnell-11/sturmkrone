// Update 6.0 · Oberflächen-Klänge des Nautik-Designs – rein prozedural über WebAudio, auf dem Oberflächen-Bus der Klangbank (keine Dateien,
// kein zweiter AudioContext). Pergament rascheln, Holz klopfen, Messingriegel, Wachs bricht, Federkiel, Titel-Plakette (tiefer Schwung mit
// Glockenschimmer), Kerze. Jeder Klang hat eine kleine Sperrzeit, damit schnelles Überfahren nie prasselt.

import { bank } from '../../audio/AudioSampleBank';

export const nauticalSoundStats = { played: 0, byId: {} as Record<string, number> };
export type NauticalSound = 'vellum' | 'oak' | 'latch' | 'hover' | 'wax' | 'quill' | 'plaque' | 'thunder' | 'coin';

let noiseBuf: AudioBuffer | null = null;
function noise(ctx: BaseAudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const n = Math.floor(ctx.sampleRate * 1.5), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  let s = 0x51f15e;
  for (let i = 0; i < n; i++) { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x297a2d39) | 0; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; }
  return (noiseBuf = b);
}

type Ctx = { ctx: AudioContext; dest: AudioNode; t: number; v: number };
/** gefilterter Rausch-Stoß */
function puff(c: Ctx, at: number, f: number, q: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass', f1 = f) {
  const s = c.ctx.createBufferSource(), g = c.ctx.createGain(), b = c.ctx.createBiquadFilter(), t = c.t + at;
  s.buffer = noise(c.ctx); b.type = type; b.Q.value = q;
  b.frequency.setValueAtTime(f, t); if (f1 !== f) b.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * c.v), t + Math.min(0.012, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(b).connect(g).connect(c.dest); s.start(t, (at * 7.3 + f * 0.0007) % 1, dur + 0.05);
}
/** Ton mit Abklingen (und Gleiten nach f1) */
function tone(c: Ctx, at: number, f: number, dur: number, vol: number, type: OscillatorType = 'sine', f1 = f, attack = 0.004) {
  const o = c.ctx.createOscillator(), g = c.ctx.createGain(), t = c.t + at;
  o.type = type; o.frequency.setValueAtTime(f, t); if (f1 !== f) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * c.v), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.dest); o.start(t); o.stop(t + dur + 0.05);
}

const RECIPES: Record<NauticalSound, (c: Ctx) => void> = {
  vellum: (c) => { puff(c, 0, 3400, 0.7, 0.09, 0.1); puff(c, 0.05, 5200, 0.8, 0.12, 0.085); puff(c, 0.13, 2600, 0.6, 0.16, 0.07, 'bandpass', 4200); },
  oak: (c) => { tone(c, 0, 190, 0.13, 0.2, 'triangle', 96); puff(c, 0, 900, 1.4, 0.05, 0.12); tone(c, 0.004, 420, 0.05, 0.06, 'triangle'); },
  latch: (c) => { tone(c, 0, 2630, 0.06, 0.1); tone(c, 0, 3970, 0.04, 0.05); tone(c, 0.045, 1720, 0.09, 0.08); tone(c, 0.045, 380, 0.07, 0.09, 'triangle', 210); },
  hover: (c) => { tone(c, 0, 3140, 0.035, 0.022); tone(c, 0, 760, 0.03, 0.022, 'triangle'); },
  wax: (c) => { puff(c, 0, 1500, 2.2, 0.05, 0.22); puff(c, 0.03, 2700, 2.5, 0.04, 0.16); tone(c, 0, 140, 0.16, 0.24, 'triangle', 62); puff(c, 0.09, 4200, 1, 0.22, 0.06); },
  quill: (c) => { for (let i = 0; i < 5; i++) puff(c, i * 0.075, 3800 + (i % 2) * 900, 1.8, 0.055, 0.05); },
  plaque: (c) => {
    // tiefer Atem unter der Schrift, Quinte aus Horn-Tönen, Glockenschimmer beim Aufleuchten der Goldlinie
    puff(c, 0, 240, 0.8, 1.7, 0.16, 'lowpass', 620); tone(c, 0, 73.4, 2.4, 0.2, 'sine', 73.4, 0.4); tone(c, 0.05, 110, 2.2, 0.11, 'triangle', 110, 0.5); tone(c, 0.1, 146.8, 2, 0.06, 'sawtooth', 146.8, 0.6);
    [[880, 0.045], [1318, 0.032], [1760, 0.022], [2637, 0.012]].forEach(([f, v], i) => tone(c, 0.42 + i * 0.07, f, 1.9 - i * 0.25, v, 'sine', f, 0.02));
  },
  thunder: (c) => { puff(c, 0, 1800, 0.4, 0.22, 0.42, 'lowpass', 300); puff(c, 0.05, 170, 0.6, 1.35, 0.6, 'lowpass', 60); tone(c, 0.02, 62, 1.3, 0.4, 'sine', 34, 0.02); },
  coin: (c) => { tone(c, 0, 2093, 0.16, 0.07); tone(c, 0.05, 2794, 0.22, 0.075); tone(c, 0.05, 4186, 0.12, 0.03); },
};
/** Sperrzeit je Klang (s) */
const GAP: Record<NauticalSound, number> = { vellum: 0.12, oak: 0.05, latch: 0.05, hover: 0.07, wax: 0.08, quill: 0.3, plaque: 1.2, thunder: 0.5, coin: 0.06 };
const last: Partial<Record<NauticalSound, number>> = {};

/** Spielt einen Oberflächen-Klang (still, solange der Ton gesperrt oder stummgeschaltet ist) */
export function nauticalSound(id: NauticalSound, vol = 1): void {
  const ctx = bank.ctx, bus = bank.bus;
  if (!ctx || !bus || ctx.state !== 'running') return;
  if (ctx.currentTime - (last[id] ?? -9) < GAP[id]) return;
  last[id] = ctx.currentTime;
  nauticalSoundStats.played++; nauticalSoundStats.byId[id] = (nauticalSoundStats.byId[id] ?? 0) + 1;
  RECIPES[id]({ ctx, dest: bus.ui, t: ctx.currentTime + 0.006, v: Math.max(0, Math.min(2, vol)) });
}
