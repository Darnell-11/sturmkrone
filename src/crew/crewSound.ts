// Etappe 5.0a · Klänge der Crew, rein prozedural über WebAudio (keine Dateien, keine Kontingente): Kapitäns-Pfiff, Rufe, Enter-Horn,
// Wachssiegel-Bruch, Hammerklopfen-Rückfall. Ziel ist der Effekt-Bus der Klangbank (dieselbe Mischung, Sidechain und Totenstille).

import { bank } from '../audio/AudioSampleBank';
import type { CrewOrder } from './crewData';

/** Zähler für Tests und die Prüfrunde */
export const crewSoundStats = { whistles: 0, shouts: 0, horns: 0, seals: 0, knocks: 0, cheers: 0, splashes: 0, ropes: 0, rams: 0, fuses: 0, clangs: 0, thuds: 0 };

function out(): { ctx: AudioContext; dest: AudioNode } | null {
  const ctx = bank.ctx, bus = bank.bus;
  if (!ctx || !bus || ctx.state !== 'running') return null;
  return { ctx, dest: bus.sfx };
}

let noiseBuf: AudioBuffer | null = null;
function noise(ctx: BaseAudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const n = Math.floor(ctx.sampleRate * 0.6);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  let s = 0x9e3779b9;
  for (let i = 0; i < n; i++) { s = (Math.imul(s ^ (s >>> 13), 0x5bd1e995) + 0x6b43a9b5) | 0; d[i] = ((s >>> 0) / 4294967296) * 2 - 1; }
  noiseBuf = b;
  return b;
}

/** Bootsmannspfeife: je Befehl ein eigenes Motiv (zwei bis drei Töne mit Gleiten und Triller) */
const WHISTLE: Record<CrewOrder | 'frei', readonly [number, number, number][]> = {
  feuer: [[1750, 2350, 0.16], [2350, 2350, 0.22]],
  schaden: [[2100, 1650, 0.2], [1650, 1650, 0.12], [1650, 2100, 0.18]],
  eimer: [[1900, 1900, 0.1], [1900, 1500, 0.14], [1500, 1900, 0.14]],
  segel: [[1600, 2500, 0.34]],
  entern: [[2400, 2400, 0.1], [2400, 2400, 0.1], [2400, 1500, 0.26]],
  frei: [[2200, 1500, 0.3]],
};

export function crewWhistle(order: CrewOrder | null, vol = 0.32) {
  const o = out();
  crewSoundStats.whistles++;
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + 0.01;
  const g = ctx.createGain();
  g.gain.value = 0;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 1.4;
  g.connect(bp).connect(dest);
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  const trill = ctx.createOscillator(), tg = ctx.createGain();
  trill.frequency.value = 26; tg.gain.value = 38;
  trill.connect(tg).connect(osc.frequency);
  osc.connect(g);
  // Luft der Pfeife: leises Rauschen im selben Hüllkurvenverlauf
  const air = ctx.createBufferSource(), ag = ctx.createGain();
  air.buffer = noise(ctx); air.loop = true; ag.gain.value = 0.05;
  air.connect(ag).connect(g);
  let t = t0;
  for (const [f0, f1, d] of WHISTLE[order ?? 'frei']) {
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.linearRampToValueAtTime(f1, t + d);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.setValueAtTime(vol, t + d - 0.03);
    g.gain.linearRampToValueAtTime(0, t + d);
    t += d + 0.04;
  }
  osc.start(t0); trill.start(t0); air.start(t0);
  osc.stop(t + 0.05); trill.stop(t + 0.05); air.stop(t + 0.05);
}

/** Kurzer Ruf (Formant-Rauschen, keine Sprache): „Hoi!“ – Höhe nach Stimme, leise und gedämpft mit der Entfernung */
export function crewShout(pitch = 1, vol = 0.18, cheer = false) {
  const o = out();
  if (cheer) crewSoundStats.cheers++; else crewSoundStats.shouts++;
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + 0.01, d = cheer ? 0.55 : 0.32;
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  src.playbackRate.value = 0.9 + 0.2 * pitch;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.04);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + d);
  // zwei Formanten (o → i), dazu ein Grundton
  const f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter();
  f1.type = 'bandpass'; f1.Q.value = 7; f1.frequency.setValueAtTime(520 * pitch, t0); f1.frequency.linearRampToValueAtTime(380 * pitch, t0 + d);
  f2.type = 'bandpass'; f2.Q.value = 9; f2.frequency.setValueAtTime(900 * pitch, t0); f2.frequency.linearRampToValueAtTime(2200 * pitch, t0 + d);
  src.connect(f1).connect(g); src.connect(f2).connect(g);
  const v = ctx.createOscillator(), vg = ctx.createGain();
  v.type = 'sawtooth'; v.frequency.setValueAtTime(150 * pitch, t0); v.frequency.linearRampToValueAtTime((cheer ? 190 : 120) * pitch, t0 + d);
  vg.gain.value = 0.12;
  v.connect(vg).connect(f1);
  g.connect(dest);
  src.start(t0); v.start(t0);
  src.stop(t0 + d + 0.02); v.stop(t0 + d + 0.02);
}

/** Enter-Horn (F4): tiefer, rauer Hornstoß mit Quinte */
export function crewHorn(vol = 0.26) {
  const o = out();
  crewSoundStats.horns++;
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + 0.01, d = 1.1;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.setValueAtTime(300, t0); lp.frequency.linearRampToValueAtTime(1400, t0 + 0.25); lp.frequency.linearRampToValueAtTime(700, t0 + d);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.12); g.gain.setValueAtTime(vol, t0 + d - 0.25); g.gain.linearRampToValueAtTime(0, t0 + d);
  lp.connect(g).connect(dest);
  for (const [f, k] of [[98, 1], [147, 0.55], [196, 0.3]] as const) {
    const osc = ctx.createOscillator(), og = ctx.createGain();
    osc.type = 'sawtooth'; osc.frequency.setValueAtTime(f * 0.94, t0); osc.frequency.linearRampToValueAtTime(f, t0 + 0.18);
    og.gain.value = k * 0.4;
    osc.connect(og).connect(lp);
    osc.start(t0); osc.stop(t0 + d + 0.05);
  }
}

/** Wachssiegel-Bruch: trockenes Knacken (Rauschimpulse) und je Seltenheit ein heller Nachklang (0 Bronze … 4 Karmesin) */
export function sealCrack(rarity: number, vol = 0.3) {
  const o = out();
  crewSoundStats.seals++;
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + 0.01;
  for (let i = 0; i < 3; i++) {
    const src = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise(ctx);
    hp.type = 'highpass'; hp.frequency.value = 1800 + i * 600;
    const t = t0 + i * 0.035;
    g.gain.setValueAtTime(vol * (1 - i * 0.25), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    src.connect(hp).connect(g).connect(dest);
    src.start(t, i * 0.07); src.stop(t + 0.06);
  }
  if (rarity <= 0) return;
  // Glanz: Glocken-Teiltöne, höher und länger je Seltenheit; Karmesin mit tiefem Schlag
  const base = [0, 660, 784, 880, 523][Math.min(4, rarity)];
  const len = 0.5 + rarity * 0.35;
  for (const [m, k] of [[1, 1], [2.76, 0.4], [5.4, 0.18]] as const) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'sine'; osc.frequency.value = base * m;
    g.gain.setValueAtTime(0, t0 + 0.08); g.gain.linearRampToValueAtTime(vol * 0.5 * k, t0 + 0.1); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.1 + len);
    osc.connect(g).connect(dest);
    osc.start(t0 + 0.08); osc.stop(t0 + 0.15 + len);
  }
  if (rarity >= 4) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'triangle'; osc.frequency.setValueAtTime(110, t0 + 0.08); osc.frequency.exponentialRampToValueAtTime(55, t0 + 0.9);
    g.gain.setValueAtTime(vol * 0.9, t0 + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t0 + 1.2);
    osc.connect(g).connect(dest);
    osc.start(t0 + 0.08); osc.stop(t0 + 1.25);
  }
}

/** Rückfall für das Hammerklopfen, solange der Nagel-Klang der Bank noch lädt */
export function crewKnock(vol = 0.2) {
  const o = out();
  crewSoundStats.knocks++;
  if (!o) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + 0.005;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = 'triangle'; osc.frequency.setValueAtTime(420, t0); osc.frequency.exponentialRampToValueAtTime(160, t0 + 0.07);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09);
  osc.connect(g).connect(dest);
  osc.start(t0); osc.stop(t0 + 0.1);
}

/**
 * 5.0a-2 · Platsch (Eimer über Bord, Lenzrinne, Speigatt): gefiltertes Rauschen mit kurzem Schwall und zwei, drei Tropfen-Plopps.
 * `size` 0,5 … 1,5 = kleiner Spritzer … voller Eimer.
 */
export function crewSplash(vol = 0.3, size = 1) {
  const o = out();
  crewSoundStats.splashes++;
  if (!o || vol < 0.004) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + 0.005, d = 0.28 + 0.22 * size;
  const src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noise(ctx);
  src.playbackRate.value = 0.8 + 0.1 * Math.random();
  lp.type = 'lowpass'; lp.Q.value = 0.9;
  lp.frequency.setValueAtTime(3200, t0); lp.frequency.exponentialRampToValueAtTime(520 / size, t0 + d);
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t0 + d);
  src.connect(lp).connect(g).connect(dest);
  src.start(t0, Math.random() * 0.2); src.stop(t0 + d + 0.02);
  for (let i = 0; i < 3; i++) {
    const t = t0 + 0.06 + i * (0.05 + 0.04 * Math.random());
    const osc = ctx.createOscillator(), og = ctx.createGain();
    osc.type = 'sine';
    const f = 520 + 380 * Math.random();
    osc.frequency.setValueAtTime(f, t); osc.frequency.exponentialRampToValueAtTime(f * 2.1, t + 0.05);
    og.gain.setValueAtTime(vol * 0.35, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(og).connect(dest);
    osc.start(t); osc.stop(t + 0.07);
  }
}

/** 5.0a-2 · Seilknarren beim Holen (Hand über Hand): tiefes, rau gefiltertes Knarzen */
export function crewRope(vol = 0.16) {
  const o = out();
  crewSoundStats.ropes++;
  if (!o || vol < 0.004) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + 0.005, d = 0.22 + 0.1 * Math.random();
  const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noise(ctx);
  src.playbackRate.value = 0.25 + 0.08 * Math.random();
  bp.type = 'bandpass'; bp.Q.value = 6; bp.frequency.setValueAtTime(260, t0); bp.frequency.linearRampToValueAtTime(420, t0 + d);
  // Knarzen = schnelle Amplituden-Pulse
  const am = ctx.createOscillator(), ag = ctx.createGain();
  am.frequency.value = 34 + 10 * Math.random(); ag.gain.value = vol * 0.5;
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol * 0.5, t0 + 0.03); g.gain.setValueAtTime(vol * 0.5, t0 + d - 0.05); g.gain.linearRampToValueAtTime(0, t0 + d);
  am.connect(ag).connect(g.gain);
  src.connect(bp).connect(g).connect(dest);
  src.start(t0, Math.random() * 0.3); am.start(t0);
  src.stop(t0 + d + 0.02); am.stop(t0 + d + 0.02);
}

/** 5.0a-2 · Kanonen-Laden: Ansetzer stößt die Kugel ins Rohr (dumpfer Holz-Stoß mit metallischem Nachklang) */
export function crewRam(vol = 0.2) {
  const o = out();
  crewSoundStats.rams++;
  if (!o || vol < 0.004) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + 0.005;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = 'triangle'; osc.frequency.setValueAtTime(140, t0); osc.frequency.exponentialRampToValueAtTime(70, t0 + 0.12);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
  osc.connect(g).connect(dest);
  osc.start(t0); osc.stop(t0 + 0.18);
  const ring = ctx.createOscillator(), rg = ctx.createGain();
  ring.type = 'sine'; ring.frequency.value = 610;
  rg.gain.setValueAtTime(vol * 0.18, t0 + 0.01); rg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
  ring.connect(rg).connect(dest);
  ring.start(t0 + 0.01); ring.stop(t0 + 0.37);
}

/** 5.0a-2 · Zündloch: kurzes Zischen der Lunte vor dem Schuss */
export function crewFuse(vol = 0.14) {
  const o = out();
  crewSoundStats.fuses++;
  if (!o || vol < 0.004) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + 0.005, d = 0.18;
  const src = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noise(ctx);
  hp.type = 'highpass'; hp.frequency.value = 3800;
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t0 + d);
  src.connect(hp).connect(g).connect(dest);
  src.start(t0, Math.random() * 0.3); src.stop(t0 + d + 0.02);
}

/**
 * 5.0a-4 · Klingen-Klirren beim Enterkampf: drei unharmonische Metall-Teiltöne mit schnellem Abklingen und ein kurzer Rausch-Biss
 * (rein prozedural, keine Datei, kein Kontingent).
 */
export function crewClang(vol = 0.2) {
  const o = out();
  crewSoundStats.clangs++;
  if (!o || vol < 0.004) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + 0.004, f = 1900 + Math.random() * 700;
  for (const [k, d] of [[1, 0.32], [2.76, 0.18], [5.4, 0.09]] as const) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'sine'; osc.frequency.setValueAtTime(f * k, t0);
    g.gain.setValueAtTime(vol / k, t0); g.gain.exponentialRampToValueAtTime(0.0008, t0 + d);
    osc.connect(g).connect(dest);
    osc.start(t0); osc.stop(t0 + d + 0.02);
  }
  const src = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noise(ctx);
  hp.type = 'highpass'; hp.frequency.value = 3200;
  g.gain.setValueAtTime(vol * 0.8, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.05);
  src.connect(hp).connect(g).connect(dest);
  src.start(t0, Math.random() * 0.3, 0.06);
}

/**
 * 5.0a-4 · Dumpfer Schlag von Planke oder Enterhaken auf der feindlichen Reling: tiefer Holz-Ton mit Rausch-Anteil; `heavy` = Planke,
 * sonst Haken und Leiter (heller, mit Eisen-Klick).
 */
export function crewThud(vol = 0.3, heavy = true) {
  const o = out();
  crewSoundStats.thuds++;
  if (!o || vol < 0.004) return;
  const { ctx, dest } = o;
  const t0 = ctx.currentTime + 0.005;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(heavy ? 140 : 260, t0); osc.frequency.exponentialRampToValueAtTime(heavy ? 52 : 110, t0 + 0.16);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + (heavy ? 0.32 : 0.18));
  osc.connect(g).connect(dest);
  osc.start(t0); osc.stop(t0 + 0.35);
  const src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), gn = ctx.createGain();
  src.buffer = noise(ctx);
  lp.type = 'lowpass'; lp.frequency.value = heavy ? 900 : 2600;
  gn.gain.setValueAtTime(vol * 0.7, t0); gn.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
  src.connect(lp).connect(gn).connect(dest);
  src.start(t0, Math.random() * 0.3, 0.16);
  if (!heavy) crewClang(vol * 0.35);
}
