// Meerestiere 6.0 – Klang, rein prozedural über WebAudio (keine Dateien): Walgesang (gleitende, klagende Rufe mit langem Unterwasser-Nachhall),
// der Atemstoß des Wals und leise Delfin-Pfiffe. Ziel ist der Umgebungs-Bus der Klangbank (gleiche Mischung und Totenstille wie alle Klänge).

import { bank } from './AudioSampleBank';

/** Zähler für Tests und die Prüfrunde */
export const seaFaunaSoundStats = { songs: 0, blows: 0, calls: 0 };

function out(): { ctx: AudioContext; dest: AudioNode } | null {
  const ctx = bank.ctx, bus = bank.bus;
  return ctx && bus && ctx.state === 'running' ? { ctx, dest: bus.ambience } : null;
}

let noiseBuf: AudioBuffer | null = null;
function noise(ctx: BaseAudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const n = Math.floor(ctx.sampleRate * 1.6), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  let s = 0x51f15e;
  for (let i = 0; i < n; i++) { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x297a2d39) | 0; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; }
  return (noiseBuf = b);
}

/** Lautstärke eines Tierlauts nach Abstand (m): ganz nah 1, jenseits von `far` 0 */
export const calloutVol = (dist: number, far: number): number => { const k = Math.max(0, 1 - dist / far); return k * k; };

/** Rufe eines Buckelwals: Startton, Wendepunkt, Endton (Hz), Dauer (s), Lautstärke */
const CALLS: readonly (readonly [number, number, number, number, number])[] = [
  [196, 262, 175, 2.6, 1], [330, 494, 392, 1.7, 0.7], [131, 110, 147, 3.2, 1.1], [440, 622, 330, 1.4, 0.55], [220, 165, 247, 2.4, 0.95], [587, 440, 698, 1.1, 0.4], [98, 131, 87, 3, 1.1],
];

/** Ferner Walgesang: drei bis fünf Rufe mit langem Nachhall (`vol` 0 … 1, `pick` 0 … 1 wählt die Strophe) */
export function whaleSong(vol: number, pick = Math.random()): boolean {
  const o = out();
  if (!o || vol <= 0.01) return false;
  const { ctx, dest } = o;
  let t = ctx.currentTime + 0.05;
  // Nachhall der Tiefe: zwei Verzögerungen mit Rückführung hinter einem Tiefpass
  const sum = ctx.createGain(), lp = ctx.createBiquadFilter(), wet = ctx.createGain();
  sum.gain.value = 0.085 * vol; lp.type = 'lowpass'; lp.frequency.value = 1500; lp.Q.value = 0.4; wet.gain.value = 0.62;
  sum.connect(lp); lp.connect(dest);
  for (const [d, fb] of [[0.41, 0.52], [0.67, 0.46]] as const) {
    const dl = ctx.createDelay(1), g = ctx.createGain();
    dl.delayTime.value = d; g.gain.value = fb;
    lp.connect(dl); dl.connect(g).connect(dl); dl.connect(wet);
  }
  wet.connect(dest);
  const n = 3 + Math.floor(pick * 2.99), at = Math.floor(pick * 97);
  for (let i = 0; i < n; i++) {
    const [f0, f1, f2, len, v] = CALLS[(at + i * 3) % CALLS.length];
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + len * 0.3);
    g.gain.setValueAtTime(v, t + len * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(sum);
    const vib = ctx.createOscillator(), vg = ctx.createGain();
    vib.frequency.value = 3.1 + (i % 3) * 0.7; vg.gain.value = f0 * 0.012; vib.connect(vg);
    for (const [mul, type, k] of [[1, 'sine', 0.8], [2.005, 'triangle', 0.16], [0.5, 'sine', 0.24]] as const) {
      const osc = ctx.createOscillator(), og = ctx.createGain();
      osc.type = type; og.gain.value = k;
      osc.frequency.setValueAtTime(f0 * mul, t);
      osc.frequency.exponentialRampToValueAtTime(f1 * mul, t + len * 0.45);
      osc.frequency.exponentialRampToValueAtTime(f2 * mul, t + len);
      vg.connect(osc.frequency);
      osc.connect(og).connect(g);
      osc.start(t); osc.stop(t + len + 0.05);
    }
    vib.start(t); vib.stop(t + len + 0.05);
    t += len + 0.25 + ((pick * 7 + i * 0.37) % 1) * 0.9;
  }
  // die Rückführung ist unter der Hörschwelle, sobald der Nachhall aus ist: Kette lösen
  setTimeout(() => { try { sum.disconnect(); lp.disconnect(); wet.disconnect(); } catch { /* schon gelöst */ } }, (t - ctx.currentTime + 9) * 1000);
  seaFaunaSoundStats.songs++;
  return true;
}

/** Atemstoß des Wals: kurzes, hohles Fauchen, dann der Sog beim Einatmen; `delay` = Laufzeit des Schalls (s) */
export function whaleBlow(vol: number, delay = 0): boolean {
  const o = out();
  if (!o || vol <= 0.01) return false;
  const { ctx, dest } = o, t = ctx.currentTime + 0.02 + delay;
  for (const [at, len, f0, f1, v] of [[0, 1.25, 1150, 420, 0.2], [1.35, 0.55, 380, 820, 0.05]] as const) {
    const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noise(ctx); bp.type = 'bandpass'; bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(f0, t + at); bp.frequency.exponentialRampToValueAtTime(f1, t + at + len);
    g.gain.setValueAtTime(0.0001, t + at);
    g.gain.exponentialRampToValueAtTime(v * vol, t + at + 0.09);
    g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
    n.connect(bp).connect(g).connect(dest);
    n.start(t + at); n.stop(t + at + len + 0.05);
  }
  seaFaunaSoundStats.blows++;
  return true;
}

/** Delfin: ein, zwei Pfiffe und eine Klickfolge, leise */
export function dolphinCall(vol: number, pick = Math.random()): boolean {
  const o = out();
  if (!o || vol <= 0.01) return false;
  const { ctx, dest } = o, t = ctx.currentTime + 0.02;
  const n = pick < 0.5 ? 1 : 2;
  for (let i = 0; i < n; i++) {
    const a = t + i * 0.42, len = 0.3 + 0.14 * pick, f = 4200 + 1500 * ((pick * 5 + i * 0.6) % 1);
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, a); osc.frequency.exponentialRampToValueAtTime(f * 1.75, a + len * 0.55); osc.frequency.exponentialRampToValueAtTime(f * 1.25, a + len);
    g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime(0.012 * vol, a + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, a + len);
    osc.connect(g).connect(dest); osc.start(a); osc.stop(a + len + 0.02);
  }
  seaFaunaSoundStats.calls++;
  return true;
}
