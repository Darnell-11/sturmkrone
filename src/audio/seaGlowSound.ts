// Update 6.0 (1.3) · Klang der Leuchtenden See – rein prozedural über WebAudio (keine Dateien): ein gläserner Akkord, der mit dem Leuchten
// anschwillt, und vereinzelte, sehr leise Glastöne, solange das Meer um die Figur leuchtet. Ziel ist der Umgebungs-Bus der Klangbank (gleiche
// Mischung, Sidechain und Totenstille wie alle anderen Klänge).

import { bank } from './AudioSampleBank';

/** Zähler für Tests und die Prüfrunde */
export const seaGlowSoundStats = { swells: 0, chimes: 0 };

/** Offene Quinten über D, dazu Sekunde und Sexte: schwebend, weder fröhlich noch düster */
const SWELL = [146.83, 220, 293.66, 329.63, 440, 493.88] as const;
const CHIME = [587.33, 659.26, 880, 987.77, 1174.66, 1318.51] as const;

function out(): { ctx: AudioContext; dest: AudioNode } | null {
  const ctx = bank.ctx, bus = bank.bus;
  return ctx && bus && ctx.state === 'running' ? { ctx, dest: bus.ambience } : null;
}

/** Beginn des Ereignisses: der Akkord schwillt über gut zwei Sekunden an und verklingt */
export function glowSwell(vol = 1): boolean {
  const o = out();
  if (!o) return false;
  const { ctx, dest } = o, t = ctx.currentTime + 0.02;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 0.6;
  lp.frequency.setValueAtTime(500, t);
  lp.frequency.linearRampToValueAtTime(3400, t + 2.6);
  lp.frequency.linearRampToValueAtTime(700, t + 7.5);
  lp.connect(dest);
  SWELL.forEach((f, i) => {
    const osc = ctx.createOscillator(), g = ctx.createGain(), a = t + i * 0.16;
    osc.type = 'sine';
    osc.frequency.value = f * (1 + (i % 2 ? 1 : -1) * 0.0016);
    const v = (0.05 * vol) / (1 + i * 0.35);
    g.gain.setValueAtTime(0.0001, a);
    g.gain.exponentialRampToValueAtTime(v, a + 2.2);
    g.gain.exponentialRampToValueAtTime(0.0001, a + 7);
    osc.connect(g).connect(lp);
    osc.start(a); osc.stop(a + 7.2);
  });
  seaGlowSoundStats.swells++;
  return true;
}

/** Ein einzelner Glaston (`pick` 0 … 1 wählt die Höhe) */
export function glowChime(pick: number, vol = 1): boolean {
  const o = out();
  if (!o) return false;
  const { ctx, dest } = o, t = ctx.currentTime + 0.01, f = CHIME[Math.min(CHIME.length - 1, Math.floor(pick * CHIME.length))];
  for (const [mul, v, len] of [[1, 0.016, 2.6], [2.76, 0.005, 1.3]] as const) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'sine'; osc.frequency.value = f * mul;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v * vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(g).connect(dest);
    osc.start(t); osc.stop(t + len + 0.1);
  }
  seaGlowSoundStats.chimes++;
  return true;
}
