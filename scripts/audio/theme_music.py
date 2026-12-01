# -*- coding: utf-8 -*-
"""
Patch 4.93-Audio – die fünf Themen der 4-Stufen-Musik (Erkundung → Seefahrt → Seeschlacht → Boss-Klimax, dazu Sieg).

Komponiert mit der Instrument-Bibliothek der Orchester-Stems (scripts/music_synth.py: Streicher, Blech, Flöte, Fidel, Akkordeon,
Karplus-Strong-Gitarre, Taiko, Pauken, Chor …) plus einer E-Gitarre (Karplus-Strong → Verzerrung → Boxen-Simulation). Jedes Thema ist eine
nahtlose Schleife: Noten laufen zirkulär über die Naht (`put`), der Saalhall ist zirkulär gefaltet – die FFT-Faltung rechnet auf der
Grafikkarte (bank_dsp.Backend), wenn CUDA da ist.
Der MusicDirector (src/audio/musicDirector.ts) blendet zwischen den Themen mit 1,2 s Gleichleistungs-Überblendung.
"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, '..')))

import music_synth as ms  # noqa: E402
from music_synth import (  # noqa: E402
    EQ_BRASS, EQ_CHOIR, EQ_DRUM, EQ_PLUCK, EQ_STR, EQ_WARM, Key, Piece, accordion, bass_part, brass, brass_part, build_melody, choir_part,
    cymbal, drum_pattern, fiddle, flute, frame_drum, guitar, mtof, pad_part, pat_arp_6, pat_bass_6_jig, pat_bass_8_march, pat_bass_pulse8,
    play_notes, pulse_part, put, render_stem, runs_part, snare, spiccato, strings, subdrone, taiko, timpani, upright, arp_part, noise_bed,
)
import bank_dsp as dsp  # noqa: E402

SR = ms.SR

EQ_GUIT = [(50, -24), (90, -8), (160, -1), (400, 0), (900, -3), (2200, 1), (3800, -2), (5500, -12), (9000, -30)]
EQ_LEAD = [(80, -24), (200, -6), (600, 0), (1800, 2), (3200, 0), (5000, -8), (9000, -28)]


def use_gpu_for_synth():
    """Musik-Hall und Klang-EQ der Synth-Bibliothek über das Rechenwerk der Bank (GPU, wenn verfügbar) – gleiche Mathematik"""
    def eq_gpu(G, pts):
        n = G.shape[1]
        xs = np.log10([p[0] for p in pts])
        ys = np.array([p[1] for p in pts], dtype=np.float64)

        def gain(f):
            fx = np.log10(np.maximum(f, 15.0))
            return 10 ** (np.interp(fx, xs, ys) / 20)
        for c in (0, 1):
            G[c] = dsp.BK.fft_gain(G[c], gain, n)

    def reverb_gpu(wet, rt60=2.8, seed=7):
        ir = ms.make_ir(rt60, seed)
        out = np.zeros_like(wet)
        for c in range(2):
            out[c] = dsp.BK.circ_convolve(wet[c], ir[c])
        return out
    ms.eq = eq_gpu
    ms.reverb = reverb_gpu
    # render_stem holt eq/reverb aus dem Modul-Namensraum: dort ebenfalls tauschen
    ms.render_stem.__globals__['eq'] = eq_gpu
    ms.render_stem.__globals__['reverb'] = reverb_gpu


# ------------------------------------------------------------------------------------------------ E-Gitarre
def _cab(x):
    """Boxen-Simulation: Hochpass 90 Hz, Tiefpass 4,8 kHz, kleiner Mitten-Buckel"""
    y = dsp.highpass(x.astype(np.float32), 90)
    y = dsp.lowpass(y, 4800, order=4)
    return y


def eguitar_chord(f, dur, vel, rg, mute=0.0, fifth=True, octave=True, drive=7.0):
    """Powerchord (Grundton, Quinte, Oktave) – Saiten summiert und gemeinsam verzerrt (musikalische Intermodulation)"""
    d = dur + 0.04
    dec = 0.9985 - 0.0065 * mute
    s = ms.ks(f, d, rg, dec, 0.5, 0.92 - 0.45 * mute)
    if fifth:
        s = s + 0.85 * ms.ks(f * 1.4983, d, rg, dec, 0.5, 0.9 - 0.45 * mute)
    if octave:
        s = s + 0.6 * ms.ks(f * 2.0, d, rg, dec, 0.5, 0.88 - 0.45 * mute)
    s = s / (1.0 + 0.85 * fifth + 0.6 * octave)
    y = np.tanh(drive * s) * 0.55
    n = len(y)
    e = np.ones(n, dtype=np.float32)
    rel = min(n, int(0.03 * SR))
    e[-rel:] = np.linspace(1, 0, rel, dtype=np.float32)
    return (_cab(y) * e * vel).astype(np.float32)


def eguitar_lead(f, dur, vel, rg):
    """Lead-Gitarre: gehaltener Ton mit Vibrato (bandbegrenzter Sägezahn + Verzerrung), singend"""
    n = int((dur + 0.15) * SR)
    t = np.arange(n) / SR
    vib = 1 + 0.006 * np.clip((t - 0.18) / 0.3, 0, 1) * np.sin(2 * np.pi * 5.6 * t)
    s = ms.osc('saw', f * vib, n, rg.random(), 24) * 0.6 + ms.osc('sq', f * 1.002 * vib, n, rg.random(), 16) * 0.3
    y = np.tanh(5.0 * s) * 0.5
    return (_cab(y) * ms.env(n, 0.012, 0.12, 1.0) * vel).astype(np.float32)


def chug_part(piece, G, bars, vel=0.55, base=40, pattern='8', accent_every=4):
    """Gedämpfte Powerchord-Achtel bzw. -Sechzehntel (Palm-Mute) mit offenen Akzenten"""
    spb = piece.spb
    rg = piece.rg
    for b, (deg, q) in enumerate(bars):
        root = piece.key.tonic + deg
        while root < base:
            root += 12
        while root >= base + 12:
            root -= 12
        steps = [s * 0.5 for s in range(spb * 2)] if pattern == '16' else list(range(spb))
        for s in steps:
            open_ = (s % accent_every == 0)
            d = piece.step * (0.45 if pattern == '16' else 0.9) if not open_ else piece.step * 1.6
            x = eguitar_chord(float(mtof(root)), d, vel * (1.0 if open_ else 0.72), rg, mute=0.0 if open_ else 0.85)
            put(G, x, piece.t(b * spb + s) + (rg.random() - 0.5) * 0.003, -0.55, 1.0)
            put(G, x, piece.t(b * spb + s) + 0.011, 0.55, 0.92)          # gedoppelte Spur rechts (breites Rock-Bild)


def strum_part(piece, G, bars, vel=0.5, base=52):
    """Akustikgitarre: Anschläge je halbem Takt (ab-auf), Akkord aus dem Grundakkord"""
    spb = piece.spb
    rg = piece.rg
    for b, (deg, q) in enumerate(bars):
        notes = ms.chord_voicing(piece.key, deg, q, base, 4)
        for s, down in ((0, True), (spb // 2, False), (spb - 1, True)):
            for k, m in enumerate(notes if down else list(reversed(notes))):
                x = guitar(float(mtof(m)), piece.step * spb * 0.6, vel * (0.9 if down else 0.6), rg)
                put(G, x, piece.t(b * spb + s) + k * 0.012, -0.2 + 0.4 * (k / 3), 1.0)


def drive_drums(piece, G, vel=1.0, double=False):
    """Treibende tiefe Trommeln (Taiko + Rahmentrommel) in Achteln; double = doppeltes Tempo mit Snare auf 2 und 4 (Boss-Klimax)"""
    spb = piece.spb
    rg = piece.rg
    for b in range(piece.bars):
        o = b * spb
        for s in range(spb):
            acc = 1.0 if s % 4 == 0 else 0.62 if s % 2 == 0 else 0.42
            put(G, taiko(acc * vel * 0.9, 1.15 if s % 4 == 0 else 0.85, rg), piece.t(o + s), -0.15 + 0.3 * (s % 2))
            if double:
                put(G, taiko(0.35 * vel, 0.75, rg), piece.t(o + s + 0.5), 0.2)
        if double:
            for s in (2, 6):
                put(G, snare(0.95 * vel, rg, 0.2, 210), piece.t(o + s), -0.2)
            if b % 4 == 3:
                for k in range(8):
                    put(G, snare((0.4 + 0.07 * k) * vel, rg, 0.1), piece.t(o + 4 + k * 0.5), 0.15)
        else:
            put(G, frame_drum(0.7 * vel, rg, 80, 0.45), piece.t(o + 2), 0.25)
            put(G, frame_drum(0.7 * vel, rg, 80, 0.45), piece.t(o + 6), 0.25)
        if b % 4 == 3:
            put(G, cymbal(piece.step * 4, 0.45 * vel, rg, swell=True), piece.t(o + 4), 0.3)
        if b % 4 == 0 and b > 0:
            put(G, cymbal(2.2, 0.38 * vel, rg), piece.t(o), -0.3)


def fanfare(piece, G, at_bar, tonic, vel=0.7):
    """kurze Blech- und Streicher-Fanfare (Sieg) ab Takt at_bar"""
    rg = piece.rg
    t0 = piece.t(at_bar * piece.spb)
    motif = [(0, 0.5, 0), (0.5, 0.5, 4), (1.0, 0.5, 7), (1.5, 1.6, 12), (3.3, 0.35, 7), (3.65, 1.8, 12)]
    for (b, d, iv) in motif:
        m = tonic + 12 + iv
        put(G, brass(float(mtof(m)), d * piece.step * 3, vel, rg, bright=1.0, att=0.04), t0 + b * piece.step * 3, -0.15)
        put(G, brass(float(mtof(m - 12)), d * piece.step * 3, vel * 0.7, rg, bright=0.9, att=0.05), t0 + b * piece.step * 3, 0.2)
    put(G, timpani(float(mtof(tonic - 12)), 0.9, rg, 1.6), t0, 0.0)
    put(G, timpani(float(mtof(tonic - 12)), 1.0, rg, 2.0), t0 + 1.5 * piece.step * 3, 0.0)
    put(G, cymbal(2.6, 0.5, rg), t0 + 1.5 * piece.step * 3, 0.25)


# ------------------------------------------------------------------------------------------------ Die fünf Themen
def theme_harbor_explore():
    """Erkundung & Hafen: warme Piraten-Flöte, Akustikgitarre, Streicher (D-Dur, 6/8)"""
    key = Key(62, 'major')
    plan = ['A', 'A2', 'B', 'A3', 'A', 'B2', 'B', 'A3']
    progs = {'A': [(0, 'maj'), (5, 'maj'), (7, 'maj'), (0, 'maj')], 'B': [(9, 'min'), (5, 'maj'), (0, 'maj'), (7, 'maj')]}
    P = Piece('theme_harbor_explore', 96, 6, 4 * len(plan), key)
    mel, bars = build_melody(P.rg, key, plan, progs, 6, 74, 93)
    g = []
    G = P.new(); play_notes(P, G, mel, flute, vel=0.62, pan=-0.12, breath=0.06); g.append((G, EQ_WARM, 0.42, 1.0))
    G = P.new(); strum_part(P, G, bars, 0.42, base=52); g.append((G, EQ_PLUCK, 0.28, 1.0))
    G = P.new(); arp_part(P, G, bars, guitar, pat_arp_6, vel=0.32, base=64, pan=0.35, spread=0.3); g.append((G, EQ_PLUCK, 0.3, 1.0))
    G = P.new(); pad_part(P, G, bars, strings, base=50, vel=0.36, n=3, bright=14, att=0.6); g.append((G, EQ_STR, 0.5, 1.0))
    counter = [n for n in mel if (n[0] // (4 * 6)) % 2 == 1]
    G = P.new(); play_notes(P, G, counter, fiddle, vel=0.3, pan=0.4, trans=-12); g.append((G, EQ_WARM, 0.4, 0.8))
    G = P.new(); bass_part(P, G, bars, upright, pat_bass_6_jig, vel=0.62); g.append((G, EQ_WARM, 0.12, 1.0))
    G = P.new(); drum_pattern(P, G, 'jig', vel=0.55); g.append((G, EQ_DRUM, 0.2, 1.0))
    G = P.new(); b = noise_bed(P.N, P.rg, 180, 1100); G[0] += b * 0.04; G[1] += np.roll(b, 1709) * 0.04; g.append((G, None, 0.0, 1.0))
    return P, render_stem(P, g, 1.9, 0.3)


def theme_open_sea_shanty():
    """Seefahrt: treibendes Seefahrer-Motiv, tiefe Trommeln, Blech, Fidel und Akkordeon (D-Dorisch, 4/4)"""
    key = Key(50, 'dorian')
    plan = ['A', 'A2', 'B', 'B2', 'A', 'A3']
    progs = {'A': [(0, 'min'), (10, 'maj'), (3, 'maj'), (7, 'min')], 'B': [(5, 'maj'), (0, 'min'), (10, 'maj'), (0, 'min')]}
    P = Piece('theme_open_sea_shanty', 112, 8, 4 * len(plan), key)
    mel, bars = build_melody(P.rg, key, plan, progs, 8, 62, 83)
    g = []
    G = P.new(); play_notes(P, G, mel, fiddle, vel=0.62, pan=-0.15); g.append((G, EQ_WARM, 0.38, 1.0))
    G = P.new(); play_notes(P, G, mel, brass, vel=0.4, trans=-12, bright=0.85, pan=0.15); g.append((G, EQ_BRASS, 0.45, 1.0))
    G = P.new(); drive_drums(P, G, 0.95); g.append((G, EQ_DRUM, 0.25, 1.0))
    G = P.new(); pulse_part(P, G, bars, spiccato, 0.42, base=50); g.append((G, EQ_STR, 0.35, 1.0))
    G = P.new(); pad_part(P, G, bars, accordion, base=57, vel=0.3, n=3); g.append((G, EQ_WARM, 0.3, 1.0))
    G = P.new(); brass_part(P, G, bars, 0.42, base=41, every=2, bright=0.9, voices=2, hold=0.8); g.append((G, EQ_BRASS, 0.5, 1.0))
    G = P.new(); bass_part(P, G, bars, upright, pat_bass_8_march, vel=0.75, oct_base=33); g.append((G, EQ_WARM, 0.12, 1.0))
    G = P.new(); choir_bars(P, G, bars, 0.24, base=50, phrases=(2, 3)); g.append((G, EQ_CHOIR, 0.6, 0.7))
    return P, render_stem(P, g, 2.3, 0.32)


def choir_bars(piece, G, bars, vel, base=52, phrases=(2, 3), every=2):
    """Chor nur in den gewählten Phrasen (je vier Takte)"""
    for b, (deg, q) in enumerate(bars):
        if (b // 4) not in phrases or b % every:
            continue
        for i, m in enumerate(ms.chord_voicing(piece.key, deg, q, base, 3)):
            put(G, ms.choir(float(mtof(m)), piece.step * piece.spb * every, vel, piece.rg), piece.t(b * piece.spb), -0.5 + 0.5 * i, 1.0)


def theme_naval_battle():
    """Seeschlacht: epische Taiko, Staccato-Streicher, E-Gitarre, Blech-Stöße und Chor (E-Moll harmonisch, 4/4)"""
    key = Key(52, 'harm')
    plan = ['A', 'A2', 'B', 'A3', 'B2', 'A3']
    progs = {'A': [(0, 'min'), (8, 'maj'), (3, 'maj'), (7, 'maj')], 'B': [(8, 'maj'), (10, 'maj'), (0, 'min'), (7, 'maj')]}
    P = Piece('theme_naval_battle', 140, 8, 4 * len(plan), key)
    mel, bars = build_melody(P.rg, key, plan, progs, 8, 64, 86)
    g = []
    G = P.new(); drum_pattern(P, G, 'taiko_war', vel=1.0); g.append((G, EQ_DRUM, 0.28, 1.0))
    G = P.new(); drum_pattern(P, G, 'heavy', vel=0.7); g.append((G, EQ_DRUM, 0.28, 0.9))
    G = P.new(); runs_part(P, G, bars, spiccato, 0.45, per_step=2, base=59); g.append((G, EQ_STR, 0.33, 1.0))
    G = P.new(); chug_part(P, G, bars, vel=0.5, base=40, pattern='8', accent_every=4); g.append((G, EQ_GUIT, 0.12, 1.0))
    G = P.new(); brass_part(P, G, bars, 0.55, base=40, every=1, bright=1.0, voices=2, hold=0.45, stab=True); g.append((G, EQ_BRASS, 0.5, 1.0))
    G = P.new(); play_notes(P, G, mel, strings, vel=0.55, voices=4, bright=40, att=0.05); g.append((G, EQ_STR, 0.42, 1.0))
    G = P.new(); choir_part(P, G, bars, 0.42, base=52, every=1); g.append((G, EQ_CHOIR, 0.7, 0.9))
    G = P.new(); bass_part(P, G, bars, upright, pat_bass_pulse8, vel=0.8, oct_base=28); g.append((G, EQ_WARM, 0.1, 1.0))
    return P, render_stem(P, g, 2.5, 0.34)


def theme_boss_apex():
    """Boss-Klimax: kompromissloses Anime-Klimax-Tempo (172 BPM, D-Moll harmonisch) – Doppel-Taiko, Sechzehntel-Gitarren, Läufe, Chor"""
    key = Key(50, 'harm')
    plan = ['A', 'A2', 'B', 'A3', 'A', 'B2', 'B', 'A3']
    progs = {'A': [(0, 'min'), (8, 'maj'), (10, 'maj'), (7, 'maj')], 'B': [(3, 'maj'), (10, 'maj'), (8, 'maj'), (7, 'maj')]}
    P = Piece('theme_boss_apex', 172, 8, 4 * len(plan), key)
    mel, bars = build_melody(P.rg, key, plan, progs, 8, 62, 86)
    g = []
    G = P.new(); drive_drums(P, G, 1.0, double=True); g.append((G, EQ_DRUM, 0.25, 1.0))
    G = P.new(); chug_part(P, G, bars, vel=0.48, base=38, pattern='16', accent_every=2); g.append((G, EQ_GUIT, 0.1, 1.0))
    lead = [n for n in mel if (n[0] // 32) % 2 == 1]
    G = P.new(); play_notes(P, G, lead, eguitar_lead, vel=0.45, pan=0.1); g.append((G, EQ_LEAD, 0.35, 1.0))
    G = P.new(); runs_part(P, G, bars, spiccato, 0.42, per_step=2, base=62); g.append((G, EQ_STR, 0.3, 1.0))
    G = P.new(); play_notes(P, G, [n for n in mel if (n[0] // 32) % 2 == 0], brass, vel=0.5, bright=1.0); g.append((G, EQ_BRASS, 0.45, 1.0))
    G = P.new(); choir_part(P, G, bars, 0.5, base=50, every=1); g.append((G, EQ_CHOIR, 0.7, 1.0))
    G = P.new(); brass_part(P, G, bars, 0.5, base=38, every=1, bright=1.0, voices=3, hold=0.35, stab=True); g.append((G, EQ_BRASS, 0.45, 1.0))
    G = P.new()
    for b in range(0, P.bars, 4):
        put(G, subdrone(float(mtof(26 + (bars[b][0] % 12))), P.step * 8 * 2, 0.75, P.rg), P.t(b * 8), 0.0)
    g.append((G, None, 0.05, 0.9))
    G = P.new(); bass_part(P, G, bars, upright, pat_bass_pulse8, vel=0.85, oct_base=26); g.append((G, EQ_WARM, 0.08, 1.0))
    return P, render_stem(P, g, 2.2, 0.3)


def theme_victory_tavern():
    """Sieg: Piraten-Akkordeon, Streicher-Fanfare, Fidel und Gitarre in der Taverne (G-Dur, 6/8)"""
    key = Key(55, 'major')
    plan = ['A', 'A2', 'B', 'A3', 'A', 'A2', 'B2', 'A3']
    progs = {'A': [(0, 'maj'), (7, 'maj'), (0, 'maj'), (7, 'maj')], 'B': [(5, 'maj'), (0, 'maj'), (2, 'min'), (7, 'maj')]}
    P = Piece('theme_victory_tavern', 120, 6, 4 * len(plan), key)
    mel, bars = build_melody(P.rg, key, plan, progs, 6, 67, 88)
    g = []
    G = P.new(); play_notes(P, G, mel, accordion, vel=0.58, pan=-0.2); g.append((G, EQ_WARM, 0.3, 1.0))
    G = P.new(); fanfare(P, G, 0, 55, 0.62); fanfare(P, G, 16, 55, 0.5); g.append((G, EQ_BRASS, 0.5, 1.0))
    G = P.new(); pad_part(P, G, bars, strings, base=55, vel=0.38, n=3, bright=20, att=0.3); g.append((G, EQ_STR, 0.45, 1.0))
    G = P.new(); runs_part(P, G, [bars[i] for i in range(len(bars))], fiddle, 0.26, per_step=1, base=74); g.append((G, EQ_WARM, 0.3, 0.8))
    G = P.new(); strum_part(P, G, bars, 0.4, base=55); g.append((G, EQ_PLUCK, 0.25, 1.0))
    G = P.new(); bass_part(P, G, bars, upright, pat_bass_6_jig, vel=0.7); g.append((G, EQ_WARM, 0.12, 1.0))
    G = P.new(); drum_pattern(P, G, 'jig', vel=0.8); g.append((G, EQ_DRUM, 0.2, 1.0))
    return P, render_stem(P, g, 1.7, 0.28)


THEMES = [
    dict(id='theme_harbor_explore', fn=theme_harbor_explore, title='Ankerglück – Hafen der Glücksritter', stage='explore'),
    dict(id='theme_open_sea_shanty', fn=theme_open_sea_shanty, title='Offene See – Shanty der Sturmkrone', stage='sea'),
    dict(id='theme_naval_battle', fn=theme_naval_battle, title='Seeschlacht – Breitseiten im Donner', stage='battle'),
    dict(id='theme_boss_apex', fn=theme_boss_apex, title='Boss-Klimax – Krone oder Untergang', stage='apex'),
    dict(id='theme_victory_tavern', fn=theme_victory_tavern, title='Sieg – Runde für die ganze Crew', stage='victory'),
]
