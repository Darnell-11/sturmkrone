# -*- coding: utf-8 -*-
"""
Patch 4.93-Audio – Rezepte der Soundeffekte (prozedural, deterministisch, physikalisch inspiriert).

Jeder Klang beginnt mit seinem Aufprall bzw. Anschlag in Probe 0 (0 ms Vorlauf), Hüllkurven fallen danach ab. Bausteine aus bank_dsp:
Modal-Synthese (Metall, Holz, Glocken), Sub-Bass-Fälle (Sinus mit Tonhöhenverlauf), kausale Filter-Sweeps (Luftzüge, Gischt), Knister-Folgen
(Splitter, Sand, Elektrizität) und Faltungshall (GPU). Varianten: derselbe Rezept-Code mit eigenem Zufallsstrom und leicht verstimmten Größen.

Liste `SOUNDS`: Kennung → (Rezept, Varianten, Bus, Mix-Pegel in dB relativ zu −14 LUFS, Schleife, Stereo, Beschreibung).
Die Kennungen sind der Vertrag mit dem Spiel (src/audio/AudioSampleBank.ts, Tabelle SFX_CUES).
"""
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.abspath(os.path.join(HERE, '..')))

import bank_dsp as d  # noqa: E402
from bank_dsp import N, SR, bandpass, crackle, env_ad, env_exp, env_swell, fade_out, highpass, lowpass, modal, noise, place, resonator, \
    reverb, sat, secs, stereoize, sweep, sweep_sine  # noqa: E402

PI2 = 2 * math.pi


def swell_env(n, peak=0.35, floor=0.32, tail=0.5):
    """Luftzug-Hüllkurve: beginnt hörbar (floor, kein Vorlauf), Gipfel bei peak (Anteil), danach Abfall"""
    t = np.linspace(0, 1, n)
    up = floor + (1 - floor) * np.sin(np.clip(t / peak, 0, 1) * math.pi / 2)
    down = np.clip(1 - (t - peak) / max(1e-3, tail), 0, 1) ** 1.6
    return np.where(t < peak, up, down).astype(np.float32)


# ====================================================================================== Nahkampf (Faust, Wucht)
def fist_impact(rg, i):
    n = N(0.62)
    k = 1 + 0.07 * i
    sub = sweep_sine(n, 100 * k, 38, 0.45) * env_exp(n, 0.1) * 1.15
    body = lowpass(noise(n, rg), 820) * env_exp(n, 0.04) * 1.1
    slap = bandpass(noise(n, rg), 1100, 4200) * env_exp(n, 0.011) * 1.25
    click = highpass(noise(n, rg), 3200) * env_exp(n, 0.0022) * 0.7
    flesh = resonator(noise(n, rg), 210 * k, 4) * env_exp(n, 0.05) * 0.9
    x = sat((sub + body * 0.8 + slap * 0.7 + click * 0.5 + flesh * 0.6) * 1.25, 1.8)
    return fade_out(reverb(x, 0.45, 0.16, 10 + i, bright=0.35), 0.1)


def fist_bone(rg, i):
    n = N(0.6)
    thud = sweep_sine(n, 150, 52, 0.6) * env_exp(n, 0.065) * 0.95
    crunch = crackle(n, rg, 260, 0.0028, 900, 5200) * env_exp(n, 0.055) * 3.0
    armor = modal(n, 790 + 85 * i, [1, 2.31, 3.89, 5.12, 6.7], [1, .6, .42, .25, .15], [0.14, 0.09, 0.06, 0.045, 0.03], rg) * 0.32
    crack = bandpass(noise(n, rg), 1800, 6200) * env_exp(n, 0.008) * 1.3
    x = sat(thud + crunch + armor + crack, 1.5)
    return fade_out(reverb(x, 0.5, 0.15, 20 + i, bright=0.4), 0.1)


def fist_finisher(rg, i):
    n = N(1.7)
    sub = sweep_sine(n, 82 + 6 * i, 28, 0.4) * env_exp(n, 0.36) * 1.2
    punch = lowpass(noise(n, rg), 1400) * env_exp(n, 0.06) * 1.3
    crack = bandpass(noise(n, rg), 1500, 7200) * env_exp(n, 0.014) * 1.25
    air = sweep(noise(n, rg), 'bp', 2600, 280, q=0.8, curve=0.6) * env_exp(n, 0.24) * 0.55
    debris = crackle(n, rg, 70, 0.006, 700, 4200) * env_exp(n, 0.45) * 0.9
    ring = modal(n, 300 + 40 * i, [1, 1.52, 2.33], [1, .5, .3], [0.5, 0.3, 0.2], rg) * 0.12
    x = sat(sub + punch + crack + air + debris + ring, 1.7)
    return fade_out(reverb(x, 1.1, 0.24, 30 + i, bright=0.35), 0.2)


def fist_shockwave(rg, i):
    n = N(2.5)
    boom = sweep_sine(n, 64 - 4 * i, 23, 0.32) * env_exp(n, 0.62) * 1.35
    blast = sweep(noise(n, rg, 'pink'), 'lp', 6500, 170, q=0.7, curve=0.45) * env_exp(n, 0.36) * 1.25
    crack = highpass(noise(n, rg), 2600) * env_exp(n, 0.01) * 0.45
    whump = sweep(noise(n, rg), 'bp', 1900, 210, q=0.9, curve=0.5) * env_exp(n, 0.5) * 0.8
    rumble = lowpass(noise(n, rg, 'brown'), 130) * env_exp(n, 0.9) * 1.3
    x = sat(boom + blast + crack + whump + rumble, 1.6)
    return fade_out(reverb(x, 2.2, 0.32, 40 + i, bright=0.3), 0.4)


def ult_erdspalter(rg, i):
    """Weltenbrecher – Erdspalter: Einschlag, Tektonik-Riss (dichter werdendes Brechen, Mahlen) und Nachbeben-Grollen"""
    n = N(4.4)
    t = secs(n)
    hit = sweep_sine(n, 56, 20, 0.3) * env_exp(n, 0.7) * 1.4
    crack0 = bandpass(noise(n, rg), 900, 6000) * env_exp(n, 0.02) * 1.4
    tear_env = np.clip(t / 0.08, 0, 1) * np.exp(-np.maximum(0, t - 1.0) / 0.35)
    tear = crackle(n, rg, 420, 0.004, 300, 3200, grow=0.0) * tear_env.astype(np.float32) * 2.4
    grind = sweep(noise(n, rg, 'brown'), 'bp', 140, 520, q=1.6, curve=1.0) * tear_env.astype(np.float32) * 1.1
    rumble_env = (0.4 + 0.6 * np.clip((t - 0.6) / 0.4, 0, 1)) * np.exp(-np.maximum(0, t - 1.5) / 1.4)
    rumble = lowpass(noise(n, rg, 'brown'), 95, order=4) * rumble_env.astype(np.float32) * 1.5
    x = hit + crack0 + tear + grind + rumble
    for at, g in ((1.45, 0.8), (2.25, 0.6), (3.15, 0.45)):            # Nachbeben-Stöße
        m = N(1.2)
        place(x, (sweep_sine(m, 48, 22, 0.5) * env_exp(m, 0.3) + lowpass(noise(m, rg), 300) * env_exp(m, 0.08) * 0.6) * g, at)
    x = sat(x, 1.5)
    return fade_out(reverb(x, 2.8, 0.3, 50 + i, bright=0.25), 0.6)


def ult_himmelssturz(rg, i):
    """Himmelssturz: Meteor-Einschlag – gigantische Explosion, Plasma-Fauchen, Trümmerregen, Feuersturm"""
    n = N(4.6)
    t = secs(n)
    boom = sweep_sine(n, 48, 17, 0.28) * env_exp(n, 1.0) * 1.5
    blast = sweep(noise(n, rg, 'pink'), 'lp', 9000, 140, q=0.7, curve=0.35) * env_exp(n, 0.55) * 1.4
    crack = highpass(noise(n, rg), 2200) * env_exp(n, 0.016) * 1.2
    plasma = sweep(noise(n, rg), 'bp', 3200, 600, q=1.1, curve=0.6) * env_exp(n, 0.4) * 0.6
    debris_env = np.clip((t - 0.25) / 0.3, 0, 1) * np.exp(-np.maximum(0, t - 0.6) / 1.3)
    debris = crackle(n, rg, 160, 0.006, 600, 5000) * debris_env.astype(np.float32) * 1.6
    fire = lowpass(noise(n, rg, 'pink'), 700) * (np.clip(t / 0.2, 0, 1) * np.exp(-t / 1.8)).astype(np.float32) * 0.8
    x = sat(boom + blast + crack + plasma + debris + fire, 1.6)
    return fade_out(reverb(x, 3.0, 0.34, 60 + i, bright=0.25), 0.7)


# ====================================================================================== Klingen (4.93B-1-Overhaul: rauschfrei)
# Kristallklare Stahl- und Luftschneiden-Transienten statt gefiltertem Rauschen (der „Staubsauger“ schneller Kombo-Serien). Bausteine – alle aus
# Oszillatoren, 0 % Rauschen, Körper 65 – 150 ms, sauberer exponentieller Ausklang, kein Faltungshall (der Hall einer Rausch-Raumantwort ist
# selbst ein Rauschschweif):
#   steel_sing  – Klingen-Sing-Impuls: inharmonische FM-Teiltöne 2 450 / 4 200 / 6 900 Hz, 14 ms Anstieg
#   air_whip    – Peitschen-Luftschneide: Tonhöhen-Fahrt 3 400 → 360 Hz in 85 ms (bandbegrenztes Dreieck + Oktave), Hochpass ab 340 Hz
#   sub_punch   – trockener Treffer: 85-Hz-Sub-Bass-Punch
#   steel_clink – kurzes Stahl-Klirren beim Aufprall
BLADE_SING = (2450.0, 4200.0, 6900.0)
BLADE_CLINK = (3100.0, 5200.0, 7400.0)


def steel_sing(n, at=0.0, parts=BLADE_SING, tau=0.09, amp=0.7, fm=1.8, attack=0.014, fm_tau=0.022, ratio=1.414):
    t = secs(n) - at
    out = np.zeros(n, dtype=np.float64)
    m = t >= 0
    tt = t[m]
    for i, f in enumerate(parts):
        idx = fm * np.exp(-tt / fm_tau)
        ph = PI2 * f * tt + idx * np.sin(PI2 * f * ratio * tt)
        env = np.minimum(1.0, tt / attack) * np.exp(-np.maximum(0.0, tt - attack) / max(0.004, tau * (1 - i * 0.22)))
        out[m] += np.sin(ph) * env * amp / (1 + i * 0.7)
    return out.astype(np.float32)


def air_whip(n, at=0.0, f0=3400.0, f1=360.0, dur=0.085, amp=1.0, hp=340.0):
    t = secs(n) - at
    out = np.zeros(n, dtype=np.float64)
    m = (t >= 0) & (t < dur * 2.2)
    tt = t[m]
    k = np.clip(tt / dur, 0, 1)
    f = f0 * (f1 / f0) ** k
    ph = PI2 * np.cumsum(f) / SR
    tri = np.zeros_like(tt)
    for h, g in ((1, 1.0), (3, -1 / 9), (5, 1 / 25)):
        tri += g * np.sin(h * ph) * (f * h < 19000)
    octave = 0.28 * np.sin(2 * ph) * np.exp(-tt / (dur * 0.15))
    env = np.minimum(1.0, tt / 0.002) * np.exp(-np.maximum(0.0, tt - dur * 0.45) / (dur * 0.22))
    out[m] = (tri + octave) * env * amp
    return highpass(out.astype(np.float32), hp)


def sub_punch(n, at=0.0, f0=85.0, f1=48.0, tau=0.08, amp=1.0):
    t = secs(n) - at
    out = np.zeros(n, dtype=np.float64)
    m = t >= 0
    tt = t[m]
    f = f1 + (f0 - f1) * np.exp(-tt / (tau * 0.6))
    ph = PI2 * np.cumsum(f) / SR
    out[m] = np.sin(ph) * np.minimum(1.0, tt / 0.002) * np.exp(-tt / tau) * amp
    return out.astype(np.float32)


def steel_clink(n, at=0.0, parts=BLADE_CLINK, tau=0.018, amp=0.5):
    t = secs(n) - at
    out = np.zeros(n, dtype=np.float64)
    m = t >= 0
    tt = t[m]
    for i, f in enumerate(parts):
        out[m] += np.sin(PI2 * f * tt + i) * np.minimum(1.0, tt / 0.001) * np.exp(-tt / max(0.003, tau * (1 - i * 0.2))) * amp / (1 + i * 0.5)
    return out.astype(np.float32)


def _blade(x):
    """sanftes Limit (nur Spitzen, kein Rauschen) und 30 ms Ausblendung"""
    return fade_out(sat(x, 1.15), 0.03)


def blade_saber(rg, i):
    """Säbel-Hieb: Peitschen-Luftschneide und ein heller Klingen-Sing-Impuls"""
    n = N(0.36)
    j = 1 + 0.03 * i
    x = air_whip(n, 0, 3400 * j, 360 * j, 0.085, 1.0) + steel_sing(n, 0.03, tuple(f * j for f in BLADE_SING), 0.05, 0.42)
    return _blade(x)


def blade_parry(rg, i):
    """Stahl-Parade: Klirren, inharmonischer Stahl-Gesang, kurzer Sub-Stoß"""
    n = N(1.0)
    f0 = 1080 + 140 * i
    ring = steel_sing(n, 0, (f0, f0 * 1.41, f0 * 2.76, f0 * 3.18, f0 * 5.4), 0.32, 0.8, fm=2.6)
    x = steel_clink(n, 0, BLADE_CLINK, 0.02, 0.9) + ring + sub_punch(n, 0, 120, 60, 0.05, 0.5)
    return _blade(x)


def blade_longsword(rg, i):
    """Langschwert-Luftklinge: lange, tiefere Schneide mit singendem Schimmer"""
    n = N(0.5)
    j = 1 + 0.04 * i
    x = air_whip(n, 0, 2600 * j, 300 * j, 0.12, 1.0) + steel_sing(n, 0.06, (2350 * j, 3500 * j, 4750 * j), 0.07, 0.38, fm=1.4)
    return _blade(x)


def blade_greatsword(rg, i):
    """Großschwert-Koloss-Hieb: schwere, tiefe Schneide mit Sub-Druck"""
    n = N(0.6)
    j = 1 + 0.04 * i
    x = air_whip(n, 0, 1800 * j, 160 * j, 0.15, 1.0, hp=120) + sub_punch(n, 0.08, 85, 45, 0.12, 0.7) + steel_sing(n, 0.1, (1650 * j, 2900 * j, 4300 * j), 0.1, 0.3)
    return _blade(x)


def blade_dagger(rg, i):
    """Dolch-Schnitt: sehr kurz und hoch"""
    n = N(0.25)
    j = 1 + 0.04 * i
    x = air_whip(n, 0, 5200 * j, 900 * j, 0.055, 0.9) + steel_clink(n, 0.03, (5200 * j, 7000 * j, 8800 * j), 0.012, 0.35)
    return _blade(x)


def blade_hit(rg, i):
    """Klingen-Treffer: trockener 85-Hz-Punch und kurzes Stahl-Klirren"""
    n = N(0.32)
    j = 1 + 0.04 * i
    x = sub_punch(n, 0, 85 * j, 48, 0.05, 1.0) + steel_clink(n, 0, tuple(f * j for f in BLADE_CLINK), 0.016, 0.55) + steel_sing(n, 0.002, (2350 * j, 3900 * j, 6400 * j), 0.04, 0.28)
    return _blade(x)


def magic_element(rg, i):
    """Elementar-Entladung: elektrisches Knistern, Plasma-Luftzug, Zap-Ton und Druckstoß"""
    n = N(1.0)
    t = secs(n)
    zap_f = 1250 * (300 / 1250) ** np.clip(t / 0.35, 0, 1)
    zap = np.sin(PI2 * np.cumsum(zap_f * (1 + 0.08 * np.sin(PI2 * 95 * t))) / SR).astype(np.float32) * env_exp(n, 0.16) * 0.45
    crk = crackle(n, rg, 700, 0.0015, 2500, 9500) * env_exp(n, 0.28) * 2.0
    plasma = sweep(noise(n, rg), 'bp', 450 + 50 * i, 3400, q=1.2, curve=0.7) * env_exp(n, 0.3) * 0.8
    thump = sweep_sine(n, 120, 45, 0.5) * env_exp(n, 0.07) * 0.8
    x = sat(zap + crk + plasma + thump, 1.4)
    return fade_out(reverb(x, 0.9, 0.22, 130 + i, bright=0.6), 0.15)


def magic_lightrune(rg, i):
    """Lichtrunen-Impuls: Glocken-Akkord mit Schimmer, heller Anschlag, weicher Luftstoß"""
    n = N(1.8)
    t = secs(n)
    f0 = 880 * (1 + 0.04 * i)
    bells = sum(modal(n, f0 * r, [1, 2.01, 3.0], [1, .35, .15], [0.9, 0.5, 0.3], rg) * a for r, a in ((1, 1), (1.5, 0.7), (2.0, 0.5), (3.0, 0.25)))
    trem = (1 + 0.18 * np.sin(PI2 * 7.5 * t)).astype(np.float32)
    strike = highpass(noise(n, rg), 4000) * env_exp(n, 0.004) * 0.6
    air = sweep(noise(n, rg), 'bp', 1800, 5200, q=0.9) * env_exp(n, 0.25) * 0.35
    x = bells * trem * 0.6 + strike * 0.5 + air
    return fade_out(reverb(x, 2.2, 0.35, 140 + i, bright=0.8), 0.3)


# ====================================================================================== Ultimate-Takte und Einschlag
def ult_beat1(rg, i):
    """Takt 1 – Himmelsbruch: Riss im Himmel (Donner-Knall) und ein grollend aufreißender Himmel"""
    n = N(1.4)
    crack = highpass(noise(n, rg), 1800) * env_exp(n, 0.012) * 0.8
    tear = sweep(noise(n, rg, 'pink'), 'lp', 3500, 260, curve=0.6) * env_exp(n, 0.45) * 1.5
    sub = sweep_sine(n, 70, 34, 0.5) * env_exp(n, 0.5) * 0.9
    shimmer = crackle(n, rg, 300, 0.002, 3000, 9000) * env_exp(n, 0.35) * 0.9
    x = sat(crack + tear + sub + shimmer, 1.4)
    return fade_out(reverb(x, 2.0, 0.3, 150 + i, bright=0.4), 0.3)


def ult_beat2(rg, i):
    """Takt 2 – Spiral-Sog: ansaugender Wirbel, der hochgezogen wird"""
    n = N(0.48)
    e = env_swell(n, 0.92, 1.6) * 0.75 + 0.25
    suck = sweep(noise(n, rg), 'bp', 320, 3200, q=1.8, curve=1.1) * e * 1.3
    rise = sweep_sine(n, 180, 720, 1.2) * e * 0.3
    x = suck + rise
    return fade_out(x, 0.02)


def ult_beat3(rg, i):
    """Takt 3 – Apex-Überladung: knisternde Überladung, hoch sirrender Ton – endet abrupt (danach 55 ms Totenstille)"""
    n = N(0.32)
    t = secs(n)
    e = (0.45 + 0.55 * np.clip(t / 0.28, 0, 1)).astype(np.float32)
    crk = crackle(n, rg, 1800, 0.0012, 2500, 10000) * e * 2.2
    whine = sweep_sine(n, 900, 3400, 1.0) * e * 0.4
    hum = sweep_sine(n, 90, 140, 1.0) * e * 0.5
    x = sat(crk + whine + hum, 1.6)
    x[-N(0.004):] *= np.linspace(1, 0, N(0.004), dtype=np.float32)
    return x


def ult_subpunch(rg, i):
    """gewichteter Sub-Bass-Punch des Ultimate-Einschlags: 70 → 30 Hz, gesättigt (Obertöne für kleine Lautsprecher), harter Anschlag"""
    n = N(1.0)
    sub = sweep_sine(n, 72 - 6 * i, 29, 0.42) * env_exp(n, 0.32) * 1.5
    # 4.93B-1-Overhaul: Anschlag tonal (kein Rausch-Knacks)
    knock = sub_punch(n, 0, 160, 70, 0.03, 0.9)
    click = steel_clink(n, 0, (2900, 4700, 6500), 0.004, 0.5)
    x = sat(sub + knock + click, 2.2)
    return fade_out(x, 0.15)


def ult_ring(rg, i):
    """metallisches Klingen-Nachhallen: Anschlag und langes, schimmerndes Singen der Klinge im Raum"""
    n = N(3.2)
    t = secs(n)
    f0 = 520 + 60 * i
    ring = modal(n, f0, [1, 1.47, 2.09, 2.56, 3.39, 4.2, 5.86], [1, .7, .55, .45, .32, .2, .12], [2.4, 1.9, 1.5, 1.2, 0.9, 0.6, 0.4], rg)
    shimmer = (1 + 0.12 * np.sin(PI2 * 4.2 * t) * np.clip(t / 0.4, 0, 1)).astype(np.float32)
    # 4.93B-1-Overhaul: der Anschlag ist ein Stahl-Klirren (kein Rausch-Stoß)
    strike = steel_clink(n, 0, BLADE_CLINK, 0.008, 1.0)
    x = ring * shimmer * 0.8 + strike * 0.45
    return fade_out(reverb(x, 3.2, 0.4, 160 + i, bright=0.7), 0.5)


# ====================================================================================== See & Schiff
def _cannon(rg, n, k=1.0):
    crack = highpass(noise(n, rg), 1800) * env_exp(n, 0.006) * 1.6
    blast = sweep(noise(n, rg, 'pink'), 'lp', 5200 * k, 210, curve=0.4) * env_exp(n, 0.22) * 1.35
    boom = sweep_sine(n, 74 * k, 33, 0.5) * env_exp(n, 0.3) * 1.25
    wood = resonator(noise(n, rg), 205 * k, 6) * env_exp(n, 0.26) * 0.5
    return sat(crack + blast + boom + wood, 1.6)


def ship_cannon(rg, i):
    n = N(2.8)
    x = _cannon(rg, n, 1 + 0.05 * (i - 1.5))
    return fade_out(reverb(x, 2.4, 0.32, 170 + i, bright=0.3), 0.5)


def ship_broadside(rg, i):
    n = N(4.2)
    x = np.zeros(n, dtype=np.float32)
    shots = 6 + i
    for s in range(shots):
        at = 0.0 if s == 0 else s * (0.075 + 0.02 * rg.random())
        m = N(2.4)
        place(x, _cannon(rg, m, 0.92 + 0.12 * rg.random()) * (1.0 if s == 0 else 0.62 + 0.25 * rg.random()), at)
    roll = lowpass(noise(n, rg, 'brown'), 220) * (np.clip(secs(n) / 0.4, 0, 1) * np.exp(-secs(n) / 1.6)).astype(np.float32) * 0.9
    x = sat(x * 0.8 + roll, 1.3)
    return fade_out(reverb(x, 3.4, 0.36, 180 + i, bright=0.28), 0.8)


def ship_splinter(rg, i):
    """splitterndes Eichenholz: Bruch, Splitter-Knistern, Holz-Klopfen, fallende Trümmer"""
    n = N(1.4)
    t = secs(n)
    crack = bandpass(noise(n, rg), 700, 5200) * env_exp(n, 0.018) * 1.5
    splint = crackle(n, rg, 320, 0.004, 1400, 6200) * env_exp(n, 0.28) * 2.2
    knock = modal(n, 175 + 15 * i, [1, 2.4, 3.9, 5.1], [1, .5, .3, .2], [0.12, 0.08, 0.05, 0.03], rg) * 0.7
    fall_env = (np.clip((t - 0.3) / 0.2, 0, 1) * np.exp(-np.maximum(0, t - 0.5) / 0.4)).astype(np.float32)
    fall = crackle(n, rg, 60, 0.008, 500, 3000) * fall_env * 1.3
    thud = sweep_sine(n, 120, 50, 0.6) * env_exp(n, 0.06) * 0.7
    x = sat(crack + splint + knock + fall + thud, 1.4)
    return fade_out(reverb(x, 1.2, 0.22, 190 + i, bright=0.4), 0.2)


def ship_mastbreak(rg, i):
    """Mastbruch: Bruch-Knall, ächzendes Holz, Taue reißen, Einschlag aufs Deck"""
    n = N(3.4)
    t = secs(n)
    crack = bandpass(noise(n, rg), 500, 6000) * env_exp(n, 0.03) * 0.8
    f = 95 * (0.55 ** np.clip(t / 1.6, 0, 1)) * (1 + 0.08 * np.sin(PI2 * 19 * t))
    groan_src = np.sign(np.sin(PI2 * np.cumsum(f) / SR)).astype(np.float32) * 0.5
    groan_env = (np.clip(t / 0.15, 0, 1) * np.exp(-np.maximum(0, t - 0.9) / 0.5)).astype(np.float32)
    groan = resonator(groan_src, 430, 6) * groan_env * 1.6
    snaps = np.zeros(n, dtype=np.float32)
    for at in (0.55, 0.82, 1.05):
        m = N(0.15)
        place(snaps, highpass(noise(m, rg), 2000) * env_exp(m, 0.01) * 1.2, at)
    crash = np.zeros(n, dtype=np.float32)
    m = N(1.6)
    place(crash, sat(sweep_sine(m, 90, 35, 0.5) * env_exp(m, 0.25) * 1.2 + crackle(m, rg, 280, 0.005, 700, 5200) * env_exp(m, 0.35) * 2.0, 1.3), 1.55)
    x = crack + groan + snaps + crash
    return fade_out(reverb(x, 2.0, 0.3, 200 + i, bright=0.35), 0.5)


def ship_nail(rg, i):
    """Planken-Vernageln: Hammer auf Nagel (helles Ting) und Holz (dumpfes Klopfen)"""
    n = N(0.55)
    tink = modal(n, 2300 + 210 * i, [1, 2.7, 4.4], [1, .5, .3], [0.06, 0.04, 0.025], rg) * 0.8
    knock = modal(n, 360 + 25 * i, [1, 2.2, 3.6], [1, .45, .2], [0.07, 0.04, 0.03], rg) * 0.9
    click = highpass(noise(n, rg), 3000) * env_exp(n, 0.003) * 0.8
    x = sat(tink + knock + click, 1.3)
    return fade_out(reverb(x, 0.45, 0.14, 210 + i, bright=0.5), 0.08)


def ship_bucket(rg, i):
    """Wasser-Eimer-Schöpfen: Eimer schlägt an (Holz), Schöpfen mit Gurgeln und Blasen, Ausgießen"""
    n = N(1.5)
    t = secs(n)
    knock = modal(n, 240 + 20 * i, [1, 2.3, 3.8], [1, .4, .2], [0.06, 0.04, 0.02], rg) * 0.9
    gurgle_c = 500 + 350 * np.abs(np.sin(PI2 * (9 + 2 * i) * t))
    g_env = (np.clip(t / 0.02, 0, 1) * np.exp(-np.maximum(0, t - 0.35) / 0.12)).astype(np.float32)
    gurgle = d.track_filter(noise(n, rg), 'bp', gurgle_c, q=3.5) * g_env * 1.6
    bubbles = np.zeros(n, dtype=np.float32)
    for _ in range(14):
        at = 0.05 + rg.random() * 0.4
        m = N(0.03)
        f0 = 500 + rg.random() * 900
        place(bubbles, sweep_sine(m, f0, f0 * 2.2, 1.0) * env_exp(m, 0.01) * 0.35, at)
    pour_env = (np.clip((t - 0.55) / 0.08, 0, 1) * np.exp(-np.maximum(0, t - 0.9) / 0.25)).astype(np.float32)
    pour = bandpass(noise(n, rg), 700, 4200) * pour_env * 0.8
    x = knock + gurgle + bubbles + pour
    return fade_out(reverb(x, 0.6, 0.16, 220 + i, bright=0.45), 0.15)


def ship_grapple(rg, i):
    """Enterhaken-Wurf: Seil zischt los, Haken kreist, schlägt metallisch ins Holz"""
    n = N(1.3)
    x = np.zeros(n, dtype=np.float32)
    for k, at in enumerate((0.0, 0.17, 0.3)):
        m = N(0.2)
        place(x, sweep(noise(m, rg), 'bp', 900 + 300 * k, 2600 + 300 * k, q=1.6) * swell_env(m, 0.4, 0.4 if k == 0 else 0.1, 0.5) * (1.1 - 0.2 * k), at)
    m = N(0.8)
    clank = modal(m, 1450 + 120 * i, [1, 2.4, 3.7, 5.2], [1, .6, .35, .2], [0.18, 0.1, 0.07, 0.05], rg) * 0.6
    wood = modal(m, 210, [1, 2.3], [1, .4], [0.08, 0.05], rg) * 0.8 + highpass(noise(m, rg), 2500) * env_exp(m, 0.006)
    place(x, sat(clank + wood, 1.3), 0.5)
    rattle = crackle(N(0.4), rg, 200, 0.003, 1500, 5000) * 0.4
    place(x, rattle, 0.58)
    return fade_out(reverb(x, 0.8, 0.18, 230 + i, bright=0.5), 0.15)


def ship_rope(rg, i):
    """Seilzug: Ächzen und Knarzen von Hanf unter Zug, Klopfen der Rolle"""
    n = N(1.7)
    t = secs(n)
    pulls = (0.55 + 0.45 * np.abs(np.sin(PI2 * (1.5 + 0.2 * i) * t))).astype(np.float32)
    fric = crackle(n, rg, 900, 0.0018, 300, 1600) * pulls * 1.6
    squeak = resonator(noise(n, rg), 880 + 60 * i, 18) * pulls * 0.35
    pulley = modal(n, 300, [1, 2.5], [1, .4], [0.05, 0.03], rg) * 0.8
    x = fric + squeak + pulley
    return fade_out(reverb(x, 0.5, 0.12, 240 + i, bright=0.4), 0.2)


def sea_spray(rg, i):
    """Gischt-Fontäne: Wasser schießt hoch (Rauschen fällt von hell nach dunkel), Tropfen, schwerer Wasserkörper"""
    n = N(1.7)
    t = secs(n)
    burst = sweep(noise(n, rg), 'bp', 4200, 700, q=0.7, curve=0.55) * env_exp(n, 0.4) * 1.4
    body = lowpass(noise(n, rg), 380) * env_exp(n, 0.18) * 0.9
    drops = np.zeros(n, dtype=np.float32)
    for _ in range(40):
        at = 0.15 + rg.random() * 1.2
        m = N(0.02)
        f0 = 1400 + rg.random() * 2800
        place(drops, sweep_sine(m, f0, f0 * 1.5, 1.0) * env_exp(m, 0.006) * (0.15 + 0.2 * rg.random()), at)
    x = burst + body + drops * (np.exp(-np.maximum(0, t - 0.4) / 0.6)).astype(np.float32)
    return reverb(x, 1.0, 0.16, 250 + i, bright=0.5)


# ====================================================================================== Atmosphäre (Schleifen und Einzelklänge)
def _loop_bed(rg, sec, lo, hi, cycles, depth):
    """Schleifenfähiges Rauschband: zirkulär gefiltert, Hüllkurve mit ganzen Perioden je Schleife"""
    n = N(sec)
    w = rg.standard_normal(n).astype(np.float32)

    def band(f):
        f = np.maximum(f, 1.0)
        return (1 / np.sqrt(1 + (f / hi) ** 4)) * (1 / np.sqrt(1 + (lo / f) ** 4))
    x = d.BK.fft_gain(w, band)
    tt = np.arange(n) / n
    m = 1 + depth * sum(np.sin(PI2 * c * tt + k * 1.7) for k, c in enumerate(cycles)) / len(cycles)
    return (x * m / max(1e-9, np.abs(x).max())).astype(np.float32), tt


def amb_gust(rg, i):
    """4.93B-1-Overhaul – Windböe (2,6 – 4 s, Stereo, KEINE Schleife): weich an- und abschwellender Luftzug mit Pfeifen in Tauwerk und Wanten;
    zwischen zwei Böen ist Ruhe (die alte 14-s-Wind-Schleife lief als Dauer-Rauschen selbst im Menü)"""
    dur = 2.6 + 0.45 * i
    n = N(dur)
    t = secs(n)
    env = (np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.6).astype(np.float32)
    out = []
    for ch in range(2):
        w = d.Rng(f'gust{i}_{ch}').standard_normal(n).astype(np.float32)
        body = d.BK.fft_gain(w, lambda fr: (1 / np.sqrt(1 + (fr / 900) ** 4)) * (1 / np.sqrt(1 + (260 / np.maximum(fr, 1)) ** 4)))
        body = body / max(1e-9, np.abs(body).max())
        whistle = np.zeros(n, dtype=np.float32)
        for k, f in enumerate((980 + 60 * i, 1420 + 40 * i, 1780)):
            v = d.Rng(f'gw{i}_{ch}_{k}').standard_normal(n).astype(np.float32)
            nar = d.BK.fft_gain(v, lambda fr, f=f: 1 / np.sqrt(1 + ((fr - f) / (f / 60)) ** 2))
            whistle += nar / max(1e-9, np.abs(nar).max()) * 0.3 * (0.5 + 0.5 * np.sin(PI2 * (0.7 + 0.2 * k) * t + k + ch)).astype(np.float32) ** 2
        out.append((body * 0.55 + whistle) * env)
    st = np.stack(out)
    return (st / max(1e-9, np.abs(st).max()) * 0.9).astype(np.float32)


def amb_waves(rg, i):
    """Wellen (Schleife 14 s, Stereo): Dünung, Brecher mit Schaumkamm, Plätschern am Rumpf"""
    lowL, tt = _loop_bed(d.Rng('wave_lo_L'), 14, 40, 420, (3,), 0.0)
    lowR, _ = _loop_bed(d.Rng('wave_lo_R'), 14, 40, 420, (3,), 0.0)
    foamL, _ = _loop_bed(d.Rng('wave_hi_L'), 14, 1500, 7000, (3,), 0.0)
    foamR, _ = _loop_bed(d.Rng('wave_hi_R'), 14, 1500, 7000, (3,), 0.0)
    swell = (0.5 + 0.5 * np.sin(PI2 * 2 * tt)) * 0.6 + (0.5 + 0.5 * np.sin(PI2 * 3 * tt + 1.3)) * 0.4
    crest = swell ** 4
    # 4.93B-1-Overhaul: tiefere Täler zwischen den Wellen (vorher nie unter 45 % – ein gleichmäßiges Rauschband)
    L = lowL * (0.16 + 0.84 * swell ** 1.4) + foamL * crest * 0.55
    R = lowR * (0.16 + 0.84 * np.roll(swell, N(0.4)) ** 1.4) + foamR * np.roll(crest, N(0.4)) * 0.55
    return np.stack([L, R]).astype(np.float32)


def amb_gull(rg, i):
    """Möwe: ein bis drei rauhe Rufe (Tonhöhe hoch-runter, harte Obertöne), in der Ferne"""
    n = N(1.3)
    x = np.zeros(n, dtype=np.float32)
    calls = 1 + (i % 3)
    for c in range(calls):
        at = 0.0 if c == 0 else c * (0.28 + 0.06 * rg.random())
        m = N(0.3 + 0.06 * rg.random())
        tt = np.linspace(0, 1, m)
        f0 = 1300 + 220 * rg.random()
        f = f0 * (1 + 0.45 * np.sin(np.pi * np.clip(tt * 1.4, 0, 1))) * (1 - 0.25 * tt)
        ph = PI2 * np.cumsum(f) / SR
        s = (np.sin(ph) + 0.6 * np.sin(2 * ph + 0.3) + 0.35 * np.sin(3 * ph) + 0.2 * np.sign(np.sin(ph))).astype(np.float32)
        e = (0.35 + 0.65 * np.sin(np.pi * np.clip(tt, 0, 1)) ** 0.6).astype(np.float32)
        place(x, bandpass(s * e, 900, 5200) * (1.0 if c == 0 else 0.8), at)
    return reverb(x * 0.8, 1.2, 0.28, 260 + i, bright=0.6)


def amb_hull(rg, i):
    """Rumpf-Grollen im Unterdeck (Schleife 12 s, Mono): tiefes Wassergrollen am Holz, Schwappen, Wellenstöße"""
    low, tt = _loop_bed(d.Rng('hull_lo'), 12, 25, 150, (2, 3), 0.45)
    slosh, _ = _loop_bed(d.Rng('hull_mid'), 12, 180, 650, (4, 6), 0.7)
    n = len(low)
    x = low * 1.0 + slosh * 0.35
    for k in range(4):                                   # Wellenstöße gegen die Planken, zirkulär
        at = (k * 3.0 + 1.1 * rg.random()) % 12
        m = N(0.9)
        hit = sweep_sine(m, 60, 32, 0.6) * env_exp(m, 0.22) * 0.8 + lowpass(noise(m, rg), 250) * env_exp(m, 0.12) * 0.5
        s = int(at * SR)
        e = s + m
        if e <= n:
            x[s:e] += hit
        else:
            x[s:] += hit[:n - s]
            x[:e - n] += hit[n - s:]
    return (x / max(1e-9, np.abs(x).max()) * 0.9).astype(np.float32)


def amb_creak(rg, i):
    """knarrende Planken: Haft-Gleit-Reibung durch die Holzresonanz (beginnt hörbar, schwillt an und aus)"""
    dur = 0.6 + 0.22 * i
    n = N(dur + 0.3)
    t = secs(n)
    f0 = 68 + 18 * i
    f = f0 * (1 + 0.25 * t / dur) * (1 + 0.09 * np.sin(PI2 * (17 + 4 * i) * t + rg.random() * 6))
    saw = (2 * ((np.cumsum(f) / SR) % 1.0) - 1).astype(np.float32)
    e = swell_env(n, peak=0.45, floor=0.3, tail=0.5)
    x = resonator(saw, 380 + 90 * i, 7) * e * 1.2 + resonator(saw, 1150 + 120 * i, 9) * e * 0.4
    return fade_out(reverb(x, 0.7, 0.2, 270 + i, bright=0.35), 0.1)


# ====================================================================================== Schritte
def step_wood(rg, i):
    """Schritt auf nassem Holzdeck: Ferse auf Planke (hohl), Nachschwingen, Schmatzen des Wasserfilms"""
    n = N(0.5)
    knock = modal(n, 190 + 18 * i, [1, 2.25, 3.7], [1, .45, .2], [0.055, 0.035, 0.02], rg) * 1.1
    hollow = resonator(noise(n, rg), 330 + 25 * i, 5) * env_exp(n, 0.06) * 0.8
    heel = lowpass(noise(n, rg), 600) * env_exp(n, 0.02) * 0.9
    sq = np.zeros(n, dtype=np.float32)
    m = N(0.07)
    place(sq, bandpass(noise(m, rg), 1100, 3200) * env_ad(m, 0.008, 0.06, 1.5) * 0.55, 0.018 + 0.006 * i)
    slap = highpass(noise(n, rg), 3500) * env_exp(n, 0.004) * 0.35
    x = sat(knock + hollow + heel + sq + slap, 1.2)
    return fade_out(reverb(x, 0.35, 0.1, 280 + i, bright=0.4), 0.05)


def step_sand(rg, i):
    """Schritt im Inselsand: weicher Aufsetzer, rieselndes Knirschen, Abrollen"""
    n = N(0.5)
    thump = lowpass(noise(n, rg), 260) * env_exp(n, 0.05) * 1.4
    crunch = crackle(n, rg, 1400, 0.0012, 2200, 6200) * env_exp(n, 0.11) * 1.3
    toe = np.zeros(n, dtype=np.float32)
    m = N(0.08)
    place(toe, crackle(m, rg, 900, 0.0012, 2500, 6500) * env_exp(m, 0.03) * 1.1, 0.06 + 0.01 * i)
    x = thump + crunch + toe
    return fade_out(reverb(x, 0.25, 0.06, 290 + i, bright=0.3), 0.05)


def step_stone(rg, i):
    """Schritt auf Pflaster: harter Aufsetzer, heller Klick, Schleifen der Sohle"""
    n = N(0.45)
    click = highpass(noise(n, rg), 3200) * env_exp(n, 0.003) * 0.6
    knock = lowpass(noise(n, rg), 340) * env_exp(n, 0.035) * 1.3
    scuff = np.zeros(n, dtype=np.float32)
    m = N(0.14)
    place(scuff, bandpass(noise(m, rg), 1800, 5200) * env_ad(m, 0.01, 0.12, 1.4) * 0.6, 0.028 + 0.005 * i)
    x = click + knock + scuff
    return fade_out(reverb(x, 0.4, 0.12, 300 + i, bright=0.5), 0.05)


# ====================================================================================== Oberfläche
def ui_click(rg, i):
    """UI-Klick: warmer Holz-Messing-Ton mit kurzem Nachklang"""
    n = N(0.42)
    f0 = 1650 if i == 0 else 1980
    tone = modal(n, f0, [1, 2.62, 4.1], [1, .35, .15], [0.11, 0.05, 0.03], rg) * 0.8
    wood = modal(n, f0 / 4, [1, 2.4], [1, .4], [0.05, 0.03], rg) * 0.5
    click = highpass(noise(n, rg), 4000) * env_exp(n, 0.002) * 0.6
    return fade_out(reverb(tone + wood + click, 0.4, 0.12, 310 + i, bright=0.6), 0.05)


def ui_back(rg, i):
    n = N(0.45)
    tone = modal(n, 1240, [1, 2.62], [1, .3], [0.1, 0.05], rg) * 0.7
    tone2 = np.zeros(n, dtype=np.float32)
    place(tone2, modal(N(0.35), 930, [1, 2.6], [1, .3], [0.1, 0.05], rg) * 0.7, 0.06)
    click = highpass(noise(n, rg), 4000) * env_exp(n, 0.002) * 0.5
    return fade_out(reverb(tone + tone2 + click, 0.4, 0.12, 320, bright=0.6), 0.05)


def _fanfare(rg, notes, chord, dur, extra_sparkle=False):
    import music_synth as ms  # noqa: PLC0415
    n = N(dur)
    L = np.zeros(n, dtype=np.float32)
    R = np.zeros(n, dtype=np.float32)

    def put(x, t, pan=0.0, g=1.0):
        a = (pan + 1) * math.pi / 4
        place(L, x * math.cos(a) * g, t)
        place(R, x * math.sin(a) * g, t)
    for (t, d_, m) in notes:
        put(ms.brass(float(ms.mtof(m)), d_, 0.8, rg, bright=1.0, att=0.02), t, -0.15)
        put(ms.brass(float(ms.mtof(m - 12)), d_, 0.55, rg, bright=0.9, att=0.03), t, 0.2)
    tl = notes[-1][0]
    for k, m in enumerate(chord):
        put(ms.strings(float(ms.mtof(m)), dur - tl - 0.6, 0.45, rg, bright=30, voices=4, att=0.12, rel=0.5), tl, -0.4 + 0.4 * k)
    put(ms.timpani(float(ms.mtof(chord[0] - 24)), 1.0, rg, 1.8), 0.0, 0.0)
    put(ms.timpani(float(ms.mtof(chord[0] - 24)), 0.9, rg, 2.0), tl, 0.0)
    put(ms.cymbal(min(3.0, dur - tl), 0.5, rg), tl, 0.25)
    if extra_sparkle:
        for k, m in enumerate((chord[-1] + 24, chord[-1] + 28, chord[-1] + 31)):
            put(ms.bell(float(ms.mtof(m)), 0.35, rg, 2.5), tl + 0.08 * k, -0.3 + 0.3 * k)
    st = np.stack([L, R])
    for c in range(2):
        st[c] = reverb(st[c], 1.8, 0.3, 330 + c, bright=0.55, tail=False)
    return st


def ui_quest(rg, i):
    """Quest-Fanfare: Blech-Motiv, Pauke, Streicher-Akkord"""
    notes = [(0.0, 0.18, 67), (0.16, 0.18, 71), (0.32, 0.18, 74), (0.5, 1.2, 79)]
    return _fanfare(rg, notes, [67, 71, 74, 79], 2.6)


def ui_levelup(rg, i):
    """Level-Up-Fanfare: aufsteigendes Blech, Pauke, Becken, Streicher und Glockenglitzern"""
    notes = [(0.0, 0.16, 62), (0.13, 0.16, 66), (0.26, 0.16, 69), (0.39, 0.16, 74), (0.52, 0.16, 78), (0.68, 1.5, 81)]
    return _fanfare(rg, notes, [62, 69, 74, 78, 81], 3.2, extra_sparkle=True)


# ====================================================================================== Liste

# ====================================================================================== 4.93B-1 Säbel („Korsaren-Sturmflut“) – rauschfrei
def sabre_combo_1(rg, i):
    """Stufe 1 – Aufwärts-Enterhieb: Luftschneide, dann der singende Stahl"""
    n = N(0.36)
    j = 1 + 0.025 * i
    return _blade(air_whip(n, 0, 3400 * j, 360 * j, 0.085) + steel_sing(n, 0.03, tuple(f * j for f in BLADE_SING), 0.055, 0.5))


def sabre_combo_2(rg, i):
    """Stufe 2 – Rippen-Finte: höher, kürzer, Klirren beim Aufprall"""
    n = N(0.34)
    j = 1 + 0.025 * i
    x = air_whip(n, 0, 3600 * j, 420 * j, 0.078) + steel_clink(n, 0.05, BLADE_CLINK, 0.016, 0.5) + steel_sing(n, 0.05, (2600 * j, 4450 * j, 7200 * j), 0.05, 0.42)
    return _blade(x)


def sabre_combo_3(rg, i):
    """Stufe 3 – Korsaren-Pirouette: zwei Schneiden im Kreis"""
    n = N(0.46)
    j = 1 + 0.03 * i
    x = air_whip(n, 0, 3200 * j, 340 * j, 0.095, 0.9) + air_whip(n, 0.13, 3500 * j, 380 * j, 0.085) + steel_sing(n, 0.17, tuple(f * j for f in BLADE_SING), 0.06, 0.45)
    return _blade(x)


def sabre_combo_4(rg, i):
    """Stufe 4 – Deck-Feger: tief und flach, mit Sub-Punch"""
    n = N(0.4)
    j = 1 + 0.03 * i
    x = air_whip(n, 0, 2800 * j, 300 * j, 0.1) + sub_punch(n, 0.06, 85, 50, 0.05, 0.7) + steel_sing(n, 0.07, (2200 * j, 3800 * j, 6200 * j), 0.05, 0.36)
    return _blade(x)


def sabre_combo_5(rg, i):
    """Stufe 5 – Zwillings-Kreuzschnitt: zwei Schnitte in 100 ms"""
    n = N(0.4)
    j = 1 + 0.03 * i
    x = (air_whip(n, 0, 3400 * j, 360 * j, 0.075) + steel_sing(n, 0.03, tuple(f * j for f in BLADE_SING), 0.045, 0.45)
         + air_whip(n, 0.1, 3700 * j, 400 * j, 0.075) + steel_sing(n, 0.13, (2650 * j, 4500 * j, 7300 * j), 0.055, 0.5))
    return _blade(x)


def sabre_combo_6(rg, i):
    """Stufe 6 – Sturm-Ausfallstoß: Schneide, satter 85-Hz-Punch, Stahl-Klirren und langer Stahl-Gesang"""
    n = N(0.7)
    j = 1 + 0.03 * i
    x = (air_whip(n, 0, 3400 * j, 360 * j, 0.085) + sub_punch(n, 0.085, 85, 45, 0.11, 1.0) + steel_clink(n, 0.085, BLADE_CLINK, 0.02, 0.6)
         + steel_sing(n, 0.09, tuple(f * j for f in BLADE_SING), 0.16, 0.7))
    return _blade(x)


def sabre_draw(rg, i):
    """Säbel ziehen: die Klinge gleitet hörbar aufwärts aus der Scheide, dann singt sie"""
    n = N(0.6)
    j = 1 + 0.04 * i
    return _blade(air_whip(n, 0, 900 * j, 3200 * j, 0.11, 0.7) + steel_sing(n, 0.1, tuple(f * j for f in BLADE_SING), 0.11, 0.55))


def sabre_sheath_click(rg, i):
    """Klick der Scheide: zwei glasklare Stahl-Klicks und ein kurzer Holz-/Messing-Anschlag"""
    n = N(0.25)
    j = 1 + 0.03 * i
    x = steel_clink(n, 0, tuple(f * j for f in BLADE_CLINK), 0.012, 0.9) + steel_clink(n, 0.018, (2650 * j, 4300 * j, 6100 * j), 0.01, 0.6) + sub_punch(n, 0, 300, 200, 0.02, 0.35)
    return _blade(x)


def sabre_parry_clang(rg, i):
    """Gezeiten-Parade: Stahl auf Stahl – Klirren, lange inharmonische Resonanz, Sub-Stoß"""
    n = N(1.2)
    f0 = 960 + 120 * i
    x = steel_clink(n, 0, BLADE_CLINK, 0.02, 0.9) + steel_sing(n, 0, (f0, f0 * 1.41, f0 * 2.76, f0 * 3.18, f0 * 5.4), 0.32, 0.8, fm=2.6) + sub_punch(n, 0, 85, 55, 0.06, 0.6)
    return _blade(x)


def sabre_dash_whoosh(rg, i):
    """Sturmschritt / Finte / Blitz-Antritt: lange Schneide mit Doppler-Nachzug"""
    n = N(0.4)
    j = 1 + 0.04 * i
    return _blade(air_whip(n, 0, 3400 * j, 360 * j, 0.14) + air_whip(n, 0.05, 2600 * j, 300 * j, 0.12, 0.6))


def sabre_tornado_spin(rg, i):
    """Klingen-Tornado: acht Schneiden, immer schneller und einen Hauch höher"""
    n = N(1.0)
    x = np.zeros(n, dtype=np.float32)
    for k, at in enumerate((0, 0.13, 0.25, 0.36, 0.46, 0.55, 0.63, 0.7)):
        x = x + air_whip(n, at, 3000 * (1 + k * 0.03), 340, 0.06, 0.85)
    return _blade(x + steel_sing(n, 0.7, BLADE_SING, 0.12, 0.45))


def sabre_ult_slash_burst(rg, i):
    """Sturmflut – die sieben Wunden brechen auf: sieben Sing-Impulse in 84 ms, Sub-Punch, langer Stahl-Nachklang"""
    n = N(1.6)
    x = np.zeros(n, dtype=np.float32)
    for k in range(7):
        x = x + steel_sing(n, k * 0.012, (2450 + k * 90, 4200 + k * 120, 6900), 0.06, 0.55 - k * 0.03)
    x = x + sub_punch(n, 0, 85, 40, 0.24, 1.0) + steel_sing(n, 0.02, (610, 897, 1275, 1562, 2068), 0.55, 0.5, fm=1.2)
    return _blade(x)


def sabre_ult_music_swell(rg, i):
    """Musik der Sturmflut (Echtzeit wie das Storyboard): treibende Taiko- und Staccato-Streicher-Steigerung über 1,6 s, in Takt 3 für 140 ms
    auf −30 dB (Totenstille), Akt II ein gespannter Taiko-Puls auf den sieben Schnitten, Akt III tiefer Streicher-Orgelpunkt in der Zeitlupe –
    beim Einrast-Klick (4,70 s) der tiefe Orchester-Brass- und Sub-Bass-Schlag"""
    import music_synth as ms  # noqa: PLC0415
    dur = 6.5
    n = N(dur)
    L = np.zeros(n, dtype=np.float32)
    R = np.zeros(n, dtype=np.float32)

    def put(x, t, pan=0.0, g=1.0):
        a = (pan + 1) * math.pi / 4
        place(L, x * math.cos(a) * g, t)
        place(R, x * math.sin(a) * g, t)
    # Akt I (0 – 1,51 s): Sechzehntel-Staccato (150 BPM), chromatisch steigend, Crescendo; tiefe Streicher wachsen; Taiko immer dichter
    step = 0.1
    roots = [50, 51, 52, 53]                      # D, Es, E, F – je 0,4 s ein Halbton höher
    pat = [0, 7, 12, 7, 3, 7, 12, 15]
    for k in range(15):
        t = k * step
        if t >= 1.5:
            break
        root = roots[min(3, int(t / 0.4))]
        vel = 0.28 + 0.72 * (t / 1.5) ** 1.3
        put(ms.spiccato(float(ms.mtof(root + 12 + pat[k % 8])), 0.09, vel * 0.7, rg, bright=40), t, -0.35)
        put(ms.spiccato(float(ms.mtof(root + pat[(k + 4) % 8])), 0.09, vel * 0.55, rg, bright=32), t, 0.35)
    put(ms.strings(float(ms.mtof(38)), 1.4, 0.55, rg, bright=18, voices=4, att=0.5, rel=0.08), 0.0, -0.2)
    put(ms.strings(float(ms.mtof(45)), 1.4, 0.45, rg, bright=18, voices=4, att=0.6, rel=0.08), 0.05, 0.2)
    for t, v, sz in ((0.0, 0.7, 1.0), (0.4, 0.75, 1.0), (0.8, 0.85, 1.05), (1.0, 0.85, 0.9), (1.2, 0.95, 1.0), (1.3, 0.9, 0.85), (1.4, 1.0, 0.95), (1.45, 1.0, 0.85)):
        put(ms.taiko(v, sz, rg), t, 0.0, 0.9)
    put(ms.cymbal(0.9, 0.35, rg, swell=True), 0.6, 0.25)
    # Takt 3: 140 ms Totenstille (−30 dB) – der Rest aus Akt I klingt nicht hinein
    a, b = int(1.51 * SR), int(1.65 * SR)
    for ch in (L, R):
        ch[a:b] *= 0.0316
        ch[b:] *= 0.0
    # Akt II (1,65 – 3,45 s): gespannter Puls – kleine Taiko auf den sieben Schnitten, tiefes Streicher-Tremolo, im Gitter ein hoher Cluster
    for t in (1.88, 2.13, 2.31, 2.5, 2.7, 2.86, 3.02):
        put(ms.taiko(0.5, 0.8, rg), t, 0.0, 0.55)
    trem = ms.strings(float(ms.mtof(38)), 1.75, 0.3, rg, bright=14, voices=3, att=0.12, rel=0.1)
    tt = np.arange(len(trem)) / SR
    put((trem * (0.6 + 0.4 * np.sin(PI2 * 14 * tt))).astype(np.float32), 1.66, 0.0)
    put(ms.strings(float(ms.mtof(74)), 0.3, 0.32, rg, bright=30, voices=4, att=0.12, rel=0.05), 3.15, -0.3)
    put(ms.strings(float(ms.mtof(75)), 0.3, 0.32, rg, bright=30, voices=4, att=0.12, rel=0.05), 3.15, 0.3)
    # Akt III: Manga-Tusche fast still, dann Orgelpunkt in der Zeitlupe und Pauken-Wirbel zum Klick
    put(ms.strings(float(ms.mtof(38)), 0.95, 0.42, rg, bright=12, voices=4, att=0.25, rel=0.05), 3.81, -0.2)
    put(ms.strings(float(ms.mtof(45)), 0.95, 0.34, rg, bright=12, voices=4, att=0.3, rel=0.05), 3.83, 0.2)
    for k in range(10):
        put(ms.timpani(float(ms.mtof(38)), 0.12 + 0.05 * k, rg, length=0.4), 4.2 + k * 0.05, 0.0, 0.6)
    # 4,70 s – der Einrast-Klick: tiefer Orchester-Brass- und Sub-Bass-Schlag
    for k, m in enumerate((38, 45, 50, 53, 57)):
        put(ms.brass(float(ms.mtof(m)), 1.25, 0.95, rg, bright=1.0, att=0.012, rel=0.5), 4.7, -0.45 + 0.22 * k, 0.9)
    sub = np.zeros(N(1.6), dtype=np.float32)
    ts = secs(len(sub))
    sub += (np.sin(PI2 * np.cumsum(30 + 14 * np.exp(-ts / 0.2)) / SR) * np.exp(-ts / 0.55)).astype(np.float32)
    put(np.tanh(1.8 * sub).astype(np.float32), 4.7, 0.0, 1.0)
    put(ms.taiko(1.0, 1.15, rg), 4.7, 0.0, 1.0)
    put(ms.timpani(float(ms.mtof(38)), 1.0, rg, length=1.8), 4.7, 0.0, 0.8)
    put(ms.cymbal(1.6, 0.55, rg), 4.71, 0.3)
    st = np.stack([L, R])
    st = st / max(1e-9, float(np.abs(st).max())) * 0.9
    # sauberer Ausklang
    nf = N(0.25)
    st[:, -nf:] *= np.linspace(1, 0, nf, dtype=np.float32) ** 1.5
    return st.astype(np.float32)

def S(fn, variants, bus, gain_db, desc, loop=False, stereo=False, profile='foot'):
    return dict(fn=fn, variants=variants, bus=bus, gainDb=gain_db, desc=desc, loop=loop, stereo=stereo, profile=profile)


SOUNDS = {
    # Nahkampf (Ryse & Jump Force)
    'fist.impact': S(fist_impact, 4, 'sfx', -7, 'Faust-Impact, schwer'),
    'fist.bone': S(fist_bone, 3, 'sfx', -9, 'Knochen- und Rüstungs-Wucht'),
    'fist.finisher': S(fist_finisher, 2, 'sfx', -5, 'Kombo-Finisher'),
    'fist.shockwave': S(fist_shockwave, 2, 'sfx', -4, 'Schockwellen-Boom', profile='naval'),
    'ult.erdspalter': S(ult_erdspalter, 1, 'sfx', -2, 'Weltenbrecher – Erdspalter: Tektonik-Riss und Nachbeben-Grollen', profile='naval'),
    'ult.himmelssturz': S(ult_himmelssturz, 1, 'sfx', -2, 'Himmelssturz: Meteor-Einschlag', profile='naval'),
    # Klingen & Magie (Basis-Slots Phase 1)
    # 4.93B-1-Overhaul: alle Klingen rauschfrei (Luftschneide, Stahl-Gesang, Sub-Punch, Klirren)
    'blade.saber': S(blade_saber, 4, 'sfx', -14, 'Säbel-Hieb (Luftschneide + Stahl-Gesang)'),
    'blade.parry': S(blade_parry, 3, 'sfx', -11, 'Stahl-Parade'),
    'blade.longsword': S(blade_longsword, 3, 'sfx', -13, 'Langschwert-Luftklinge'),
    'blade.greatsword': S(blade_greatsword, 3, 'sfx', -11, 'Großschwert-Koloss-Hieb'),
    'blade.dagger': S(blade_dagger, 4, 'sfx', -16, 'Dolch-Schnitt'),
    'blade.hit': S(blade_hit, 4, 'sfx', -11, 'Klingen-Treffer (85-Hz-Punch + Klirren)'),
    # 4.93B-1 Säbel – die 6er-Speed-Kombo, Ziehen und Rückstecken, Parade, Dash, Tornado, Ultimate (Kennungen = Vertrag mit data/sabreForms.ts)
    'sabre_combo_1': S(sabre_combo_1, 3, 'sfx', -13, 'Säbel Stufe 1 – Aufwärts-Enterhieb'),
    'sabre_combo_2': S(sabre_combo_2, 3, 'sfx', -13, 'Säbel Stufe 2 – Rippen-Finte'),
    'sabre_combo_3': S(sabre_combo_3, 2, 'sfx', -13, 'Säbel Stufe 3 – Korsaren-Pirouette'),
    'sabre_combo_4': S(sabre_combo_4, 2, 'sfx', -13, 'Säbel Stufe 4 – Deck-Feger'),
    'sabre_combo_5': S(sabre_combo_5, 2, 'sfx', -12, 'Säbel Stufe 5 – Zwillings-Kreuzschnitt'),
    'sabre_combo_6': S(sabre_combo_6, 2, 'sfx', -9, 'Säbel Stufe 6 – Sturm-Ausfallstoß'),
    'sabre_draw': S(sabre_draw, 2, 'sfx', -14, 'Säbel ziehen'),
    'sabre_sheath_click': S(sabre_sheath_click, 2, 'sfx', -12, 'Säbel in die Scheide – Klick'),
    'sabre_parry_clang': S(sabre_parry_clang, 2, 'sfx', -9, 'Gezeiten-Parade – Stahl auf Stahl'),
    'sabre_dash_whoosh': S(sabre_dash_whoosh, 2, 'sfx', -12, 'Säbel-Dash (Sturmschritt, Finte)'),
    'sabre_tornado_spin': S(sabre_tornado_spin, 1, 'sfx', -11, 'Klingen-Tornado'),
    'sabre_ult_slash_burst': S(sabre_ult_slash_burst, 1, 'sfx', -4, 'Sturmflut – die sieben Wunden brechen auf', profile='naval'),
    'sabre_ult_music_swell': S(sabre_ult_music_swell, 1, 'music', -4, 'Sturmflut – Taiko-/Staccato-Steigerung, 140 ms Totenstille, Brass-Schlag beim Klick', stereo=True, profile='naval'),
    'magic.element': S(magic_element, 3, 'sfx', -10, 'Elementar-Entladung'),
    'magic.lightrune': S(magic_lightrune, 2, 'sfx', -12, 'Lichtrunen-Impuls'),
    # Ultimate: drei Takte und Einschlag
    'ult.beat1': S(ult_beat1, 1, 'sfx', -8, 'Takt 1 – Himmelsbruch', profile='naval'),
    'ult.beat2': S(ult_beat2, 1, 'sfx', -11, 'Takt 2 – Spiral-Sog', profile='naval'),
    'ult.beat3': S(ult_beat3, 1, 'sfx', -11, 'Takt 3 – Apex-Überladung', profile='naval'),
    'ult.subpunch': S(ult_subpunch, 2, 'sfx', -3, 'gewichteter Sub-Bass-Punch', profile='naval'),
    'ult.ring': S(ult_ring, 2, 'sfx', -9, 'metallisches Klingen-Nachhallen', profile='naval'),
    # See & Schiff (Black Flag, Sea of Thieves)
    'ship.cannon': S(ship_cannon, 4, 'sfx', -5, 'Schiffs-Kanone', profile='naval'),
    'ship.broadside': S(ship_broadside, 2, 'sfx', -3, 'Breitseite', profile='naval'),
    'ship.splinter': S(ship_splinter, 3, 'sfx', -8, 'splitterndes Eichenholz', profile='naval'),
    'ship.mastbreak': S(ship_mastbreak, 1, 'sfx', -5, 'Mastbruch', profile='naval'),
    'ship.nail': S(ship_nail, 4, 'sfx', -14, 'Planken-Vernageln'),
    'ship.bucket': S(ship_bucket, 3, 'sfx', -14, 'Wasser-Eimer-Schöpfen'),
    'ship.grapple': S(ship_grapple, 2, 'sfx', -9, 'Enterhaken-Wurf'),
    'ship.rope': S(ship_rope, 2, 'sfx', -14, 'Seilzug'),
    'sea.spray': S(sea_spray, 3, 'sfx', -10, 'Gischt-Fontäne', profile='naval'),
    # Atmosphäre
    'amb.gust': S(amb_gust, 4, 'ambience', -17, 'Windböe (einzeln, keine Schleife)', stereo=True),
    'amb.waves': S(amb_waves, 1, 'ambience', -13, 'Wellen (Schleife)', loop=True, stereo=True),
    'amb.gull': S(amb_gull, 4, 'ambience', -17, 'Möwen'),
    'amb.hull': S(amb_hull, 1, 'ambience', -10, 'Rumpf-Grollen im Unterdeck (Schleife)', loop=True),
    'amb.creak': S(amb_creak, 4, 'ambience', -15, 'knarrende Planken'),
    # Schritte
    'step.wood': S(step_wood, 4, 'sfx', -17, 'Schritt auf nassem Holzdeck'),
    'step.sand': S(step_sand, 4, 'sfx', -18, 'Schritt im Inselsand'),
    'step.stone': S(step_stone, 4, 'sfx', -18, 'Schritt auf Pflaster'),
    # Oberfläche
    'ui.click': S(ui_click, 2, 'ui', -20, 'UI-Klick', stereo=False),
    'ui.back': S(ui_back, 1, 'ui', -20, 'UI zurück'),
    'ui.quest': S(ui_quest, 1, 'ui', -11, 'Quest-Fanfare', stereo=True),
    'ui.levelup': S(ui_levelup, 1, 'ui', -10, 'Level-Up-Fanfare', stereo=True),
}


def render(sid, variant):
    """Variante `variant` eines Klangs rendern: (Kanäle, N) float32"""
    spec = SOUNDS[sid]
    rg = d.Rng(f'{sid}#{variant}')
    x = spec['fn'](rg, variant)
    x = np.asarray(x, dtype=np.float32)
    if x.ndim == 1:
        x = x[None, :]
    if spec['stereo'] and x.shape[0] == 1:
        x = stereoize(x[0], 0.3, 7.0, variant + 1)
    return x
