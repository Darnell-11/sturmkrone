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


# ====================================================================================== Klingen & Magie (Basis-Slots Phase 1)
def blade_saber(rg, i):
    """Säbel-Zischen: schneller, heller Luftzug mit pfeifender Klingenkante"""
    dur = 0.24 + 0.025 * i
    n = N(0.5)
    e = swell_env(n, peak=dur / 0.5 * 0.42, floor=0.3, tail=dur / 0.5 * 0.7)
    src = noise(n, rg)
    air = sweep(src, 'bp', 1700 + 180 * i, 6400, q=2.0, curve=0.8) * e * 1.4
    edge = resonator(noise(n, rg), 3100 + 260 * i, 35) * e * 0.55
    x = air + edge
    return fade_out(reverb(x, 0.35, 0.08, 70 + i, bright=0.6), 0.05)


def blade_parry(rg, i):
    """Stahl-Parade: Klinge auf Klinge – Anschlag, inharmonisches Singen, kurzes Schaben"""
    n = N(1.45)
    f0 = 1080 + 140 * i
    ring = modal(n, f0, [1, 1.41, 2.76, 3.18, 5.40, 6.9, 8.93], [1, .5, .7, .35, .4, .2, .15], [0.95, 0.62, 0.45, 0.36, 0.25, 0.18, 0.12], rg)
    clash = highpass(noise(n, rg), 2400) * env_exp(n, 0.006) * 2.1
    scrape = sweep(noise(n, rg), 'bp', 5200, 2400, q=3.0) * env_exp(n, 0.08) * 0.45
    thump = sweep_sine(n, 260, 120, 0.6) * env_exp(n, 0.02) * 0.55
    x = sat(ring * 0.5 + clash + scrape + thump, 1.25)
    return fade_out(reverb(x, 0.9, 0.2, 80 + i, bright=0.65), 0.15)


def blade_longsword(rg, i):
    """Langschwert-Luftklinge: tiefer, langer Hieb und die schneidende Luftklinge mit Schimmer"""
    n = N(0.75)
    e = swell_env(n, peak=0.3, floor=0.32, tail=0.55)
    body = sweep(noise(n, rg), 'bp', 700 + 60 * i, 3200, q=1.2, curve=0.9) * e * 1.2
    low = sweep(noise(n, rg), 'bp', 200, 620, q=1.0) * e * 0.8
    shimmer = (modal(n, 2350 + 150 * i, [1, 1.5, 2.02], [1, .6, .4], [0.25, 0.18, 0.12], rg) * swell_env(n, 0.38, 0.0, 0.5)) * 0.18
    x = body + low + shimmer
    return fade_out(reverb(x, 0.5, 0.12, 90 + i, bright=0.6), 0.08)


def blade_greatsword(rg, i):
    """Großschwert-Koloss-Hieb: schwerer, langsamer Luftzug mit dröhnendem Brummen"""
    n = N(0.95)
    t = secs(n)
    e = swell_env(n, peak=0.42, floor=0.35, tail=0.5)
    am = (1 + 0.35 * np.sin(PI2 * (26 + 3 * i) * t)).astype(np.float32)
    low = sweep(noise(n, rg), 'bp', 150, 700, q=1.3, curve=0.9) * e * am * 1.4
    mid = sweep(noise(n, rg), 'bp', 560, 1700, q=1.1) * e * 0.7
    drone = sweep_sine(n, 70 + 6 * i, 110, 1.0) * e * 0.35
    x = sat(low + mid + drone, 1.3)
    return fade_out(reverb(x, 0.6, 0.14, 100 + i, bright=0.4), 0.1)


def blade_dagger(rg, i):
    """Dolch-Schnitt: kurzer, scharfer Schnitt mit hellem Klingen"""
    n = N(0.4)
    e = swell_env(n, peak=0.18, floor=0.45, tail=0.25)
    cut = sweep(noise(n, rg), 'hp', 3600, 8800, curve=0.7) * e * 0.8
    shing = modal(n, 5200 + 330 * i, [1, 1.33], [1, .5], [0.06, 0.04], rg) * 0.25
    tail = sweep(noise(n, rg), 'bp', 5200, 2600, q=1.4) * env_exp(n, 0.09) * 0.7
    x = cut + shing + tail
    return fade_out(reverb(x, 0.25, 0.06, 110 + i, bright=0.7), 0.05)


def blade_hit(rg, i):
    """Klingen-Treffer: Schnitt-Knall, dumpfer Körpertreffer, Klingenkante"""
    n = N(0.55)
    crack = bandpass(noise(n, rg), 2000, 6500) * env_exp(n, 0.01) * 1.4
    flesh = sweep_sine(n, 170, 68, 0.6) * env_exp(n, 0.055) * 0.95
    edge = modal(n, 2350 + 120 * i, [1, 2.1, 3.3], [1, .45, .25], [0.08, 0.05, 0.03], rg) * 0.3
    rip = crackle(n, rg, 380, 0.002, 1500, 6000) * env_exp(n, 0.05) * 1.6
    x = sat(crack + flesh + edge + rip, 1.4)
    return fade_out(reverb(x, 0.4, 0.12, 120 + i, bright=0.5), 0.08)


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
    knock = lowpass(noise(n, rg), 600) * env_exp(n, 0.03) * 1.1
    click = highpass(noise(n, rg), 2500) * env_exp(n, 0.003) * 0.6
    x = sat(sub + knock + click, 2.2)
    return fade_out(x, 0.15)


def ult_ring(rg, i):
    """metallisches Klingen-Nachhallen: Anschlag und langes, schimmerndes Singen der Klinge im Raum"""
    n = N(3.2)
    t = secs(n)
    f0 = 520 + 60 * i
    ring = modal(n, f0, [1, 1.47, 2.09, 2.56, 3.39, 4.2, 5.86], [1, .7, .55, .45, .32, .2, .12], [2.4, 1.9, 1.5, 1.2, 0.9, 0.6, 0.4], rg)
    shimmer = (1 + 0.12 * np.sin(PI2 * 4.2 * t) * np.clip(t / 0.4, 0, 1)).astype(np.float32)
    strike = highpass(noise(n, rg), 3000) * env_exp(n, 0.005) * 1.2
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


def amb_wind(rg, i):
    """Meereswind (Schleife 14 s, Stereo): Böen, Pfeifen in Tauwerk und Wanten"""
    L, tt = _loop_bed(d.Rng('wind_L'), 14, 180, 1800, (2, 3, 5), 0.55)
    R, _ = _loop_bed(d.Rng('wind_R'), 14, 180, 1800, (2, 3, 5), 0.55)
    n = len(L)
    whistle = np.zeros(n, dtype=np.float32)
    for k, (f, c) in enumerate(((920, 3), (1340, 5), (1760, 4))):
        w = rg.standard_normal(n).astype(np.float32)
        nar = d.BK.fft_gain(w, lambda fr, f=f: 1 / np.sqrt(1 + ((fr - f) / (f / 40)) ** 2))
        whistle += nar / max(1e-9, np.abs(nar).max()) * (0.5 + 0.5 * np.sin(PI2 * c * tt + k)).astype(np.float32) ** 3 * 0.25
    out = np.stack([L * 0.8 + whistle, R * 0.8 + np.roll(whistle, N(0.011))])
    return out.astype(np.float32)


def amb_waves(rg, i):
    """Wellen (Schleife 14 s, Stereo): Dünung, Brecher mit Schaumkamm, Plätschern am Rumpf"""
    lowL, tt = _loop_bed(d.Rng('wave_lo_L'), 14, 40, 420, (3,), 0.0)
    lowR, _ = _loop_bed(d.Rng('wave_lo_R'), 14, 40, 420, (3,), 0.0)
    foamL, _ = _loop_bed(d.Rng('wave_hi_L'), 14, 1500, 7000, (3,), 0.0)
    foamR, _ = _loop_bed(d.Rng('wave_hi_R'), 14, 1500, 7000, (3,), 0.0)
    swell = (0.5 + 0.5 * np.sin(PI2 * 2 * tt)) * 0.6 + (0.5 + 0.5 * np.sin(PI2 * 3 * tt + 1.3)) * 0.4
    crest = swell ** 4
    L = lowL * (0.45 + 0.55 * swell) + foamL * crest * 0.55
    R = lowR * (0.45 + 0.55 * np.roll(swell, N(0.4))) + foamR * np.roll(crest, N(0.4)) * 0.55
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

# ====================================================================================== 4.93B-1 Säbel („Korsaren-Sturmflut“)
def _sabre_whoosh(rg, n, f0, f1, peak, tail, q=2.2, bright=1.0):
    """Klingen-Luftzug: heller Bandpass-Sweep mit pfeifender Kante (Grundbaustein aller Säbel-Hiebe)"""
    e = swell_env(n, peak=peak, floor=0.32, tail=tail)
    air = sweep(noise(n, rg), 'bp', f0, f1, q=q, curve=0.8) * e * 1.35
    edge = resonator(noise(n, rg), 0.55 * (f0 + f1) * bright, 38) * e * 0.5
    return air + edge


def _sabre_shing(rg, n, f0, tau=0.18, amp=0.3):
    """singender Stahl: hoher, kurzer Modal-Klang der Klinge"""
    return modal(n, f0, [1, 1.38, 2.71, 3.9], [1, .55, .35, .2], [tau, tau * 0.7, tau * 0.5, tau * 0.35], rg) * amp


def sabre_combo_1(rg, i):
    """Stufe 1 – Aufwärts-Enterhieb: steigender, heller Diagonal-Zug (Tonhöhe steigt mit dem Schnitt)"""
    n = N(0.42)
    x = _sabre_whoosh(rg, n, 1500 + 90 * i, 7200, 0.36, 0.55)
    x = x + _sabre_shing(rg, n, 3900 + 160 * i, 0.12, 0.18)
    return fade_out(reverb(x, 0.35, 0.08, 400 + i, bright=0.65), 0.05)


def sabre_combo_2(rg, i):
    """Stufe 2 – Rippen-Finte: waagerechter Rückhand-Zug, fallend, mit Funken-Knistern beim Aufprall"""
    n = N(0.48)
    x = _sabre_whoosh(rg, n, 6200, 1900 + 120 * i, 0.32, 0.6, q=1.8)
    spark = crackle(n, rg, 220, 0.0016, 3000, 9000) * env_exp(n, 0.07) * 1.1
    x = x + place(np.zeros(n, dtype=np.float32), spark[: n - N(0.13)], 0.13)
    return fade_out(reverb(x, 0.38, 0.09, 410 + i, bright=0.65), 0.05)


def sabre_combo_3(rg, i):
    """Stufe 3 – Korsaren-Pirouette: kreisender Doppelzug (Dopplerfahrt, zwei Gipfel)"""
    n = N(0.62)
    t = secs(n)
    e = (0.35 + 0.65 * np.abs(np.sin(PI2 * 1.55 * t))).astype(np.float32) * swell_env(n, 0.5, 0.4, 0.55)
    air = sweep(noise(n, rg), 'bp', 1200 + 80 * i, 5600, q=1.6, curve=1.0) * e * 1.3
    edge = resonator(noise(n, rg), 3300 + 140 * i, 30) * e * 0.45
    return fade_out(reverb(air + edge, 0.45, 0.1, 420 + i, bright=0.6), 0.06)


def sabre_combo_4(rg, i):
    """Stufe 4 – Deck-Feger: tiefer, flacher Zug knapp über den Planken mit Holz-/Sand-Rascheln"""
    n = N(0.55)
    x = _sabre_whoosh(rg, n, 700 + 50 * i, 3400, 0.4, 0.55, q=1.4, bright=0.8)
    rustle = crackle(n, rg, 160, 0.003, 700, 3200) * swell_env(n, 0.5, 0.0, 0.5) * 1.2
    thud = sweep_sine(n, 140, 70, 0.6) * env_exp(n, 0.05) * 0.4
    return fade_out(reverb(x + rustle + thud, 0.4, 0.1, 430 + i, bright=0.45), 0.06)


def sabre_combo_5(rg, i):
    """Stufe 5 – Zwillings-Kreuzschnitt: zwei rasante Züge kurz hintereinander (doppeltes Klingen-Zischen)"""
    n = N(0.5)
    one = _sabre_whoosh(rg, N(0.22), 2000 + 100 * i, 7600, 0.4, 0.6)
    two = _sabre_whoosh(rg, N(0.24), 7400, 2200 + 100 * i, 0.38, 0.6)
    x = np.zeros(n, dtype=np.float32)
    x = place(x, one, 0.0, 1.0)
    x = place(x, two, 0.12, 1.05)
    x = x + _sabre_shing(rg, n, 4600 + 120 * i, 0.09, 0.16)
    return fade_out(reverb(x, 0.35, 0.08, 440 + i, bright=0.7), 0.05)


def sabre_combo_6(rg, i):
    """Stufe 6 – Sturm-Ausfallstoß: Absprung, gestreckter Stich, azurblaue Durchstoß-Schockwelle (Druckstoß + Klingenhall)"""
    n = N(0.95)
    jump = sweep(noise(n, rg), 'bp', 900, 4800, q=1.5, curve=0.7) * swell_env(n, 0.18, 0.3, 0.25) * 0.9
    stab = highpass(noise(n, rg), 2600) * env_exp(n, 0.012) * 1.4
    shock = sweep_sine(n, 110, 42, 0.5) * env_exp(n, 0.16) * 0.95
    wave = sweep(noise(n, rg), 'bp', 3800, 900, q=1.2) * env_exp(n, 0.22) * 0.7
    x = np.zeros(n, dtype=np.float32)
    x = place(x, jump, 0.0, 1.0)
    x = place(x, sat(stab + shock + wave + _sabre_shing(rg, n, 3400 + 100 * i, 0.3, 0.25), 1.4)[: n - N(0.16)], 0.16)
    return fade_out(reverb(x, 0.7, 0.14, 450 + i, bright=0.6), 0.1)


def sabre_draw(rg, i):
    """Säbel ziehen: Stahl gleitet aus dem Mund der Scheide (Schaben), heller Schliff am Ende"""
    n = N(0.5)
    t = secs(n)
    scrape = sweep(noise(n, rg), 'bp', 2400 + 120 * i, 6800, q=4.0, curve=0.9) * np.clip(t / 0.05, 0, 1).astype(np.float32) * env_exp(n, 0.22) * 1.1
    ring = _sabre_shing(rg, n, 3200 + 180 * i, 0.4, 0.3)
    return fade_out(reverb(scrape + ring, 0.45, 0.1, 460 + i, bright=0.7), 0.08)


def sabre_sheath_click(rg, i):
    """Rückstecken: Gleiten in die Scheide und ein klarer metallischer Klick (Messing-Mundblech)"""
    n = N(0.6)
    slide = sweep(noise(n, rg), 'bp', 5200, 1800 + 100 * i, q=3.2) * swell_env(n, 0.3, 0.4, 0.4) * 0.55
    click_t = 0.24
    click = (highpass(noise(n, rg), 3500) * env_exp(n, 0.0025) * 1.8 + modal(n, 2650 + 90 * i, [1, 2.3, 3.7], [1, .5, .3], [0.05, 0.03, 0.02], rg) * 0.6)
    x = slide + place(np.zeros(n, dtype=np.float32), click[: n - N(click_t)], click_t)
    return fade_out(reverb(x, 0.35, 0.08, 470 + i, bright=0.7), 0.06)


def sabre_parry_clang(rg, i):
    """Gezeiten-Parade: Stahl auf Stahl, lange singende Resonanz und ein kurzer Blitz-Riss des Konters"""
    n = N(1.6)
    f0 = 960 + 120 * i
    ring = modal(n, f0, [1, 1.41, 2.76, 3.18, 5.40, 6.9], [1, .55, .7, .35, .38, .2], [1.1, 0.7, 0.52, 0.4, 0.28, 0.2], rg)
    clash = highpass(noise(n, rg), 2600) * env_exp(n, 0.005) * 2.3
    zap = sweep(noise(n, rg), 'bp', 7000, 2400, q=2.5) * env_exp(n, 0.05) * 0.6
    x = sat(ring * 0.55 + clash + zap, 1.3)
    return fade_out(reverb(x, 1.0, 0.22, 480 + i, bright=0.7), 0.18)


def sabre_dash_whoosh(rg, i):
    """Sturmschritt / Finte: Überschall-Zug mit Doppler und Gischt-Zischen"""
    n = N(0.6)
    t = secs(n)
    e = swell_env(n, 0.42, 0.25, 0.5)
    air = sweep(noise(n, rg), 'bp', 600 + 60 * i, 6800, q=1.3, curve=0.6) * e * 1.4
    hiss = highpass(noise(n, rg), 5200) * e * (0.35 + 0.65 * (t / t[-1])).astype(np.float32) * 0.5
    return fade_out(reverb(air + hiss, 0.4, 0.1, 490 + i, bright=0.6), 0.06)


def sabre_tornado_spin(rg, i):
    """Klingen-Tornado: acht rotierende Bögen – pulsierender, steigender Wirbel mit Wind und Gischt"""
    n = N(1.25)
    t = secs(n)
    rate = 6.0 + 7.0 * (t / t[-1])
    puls = (0.45 + 0.55 * np.abs(np.sin(PI2 * np.cumsum(rate) / SR))).astype(np.float32)
    e = swell_env(n, 0.7, 0.3, 0.3)
    air = sweep(noise(n, rg), 'bp', 500 + 40 * i, 4200, q=1.2, curve=1.0) * e * puls * 1.4
    wind = lowpass(noise(n, rg), 900) * e * 0.6
    return fade_out(reverb(air + wind, 0.8, 0.16, 500 + i, bright=0.5), 0.12)


def sabre_ult_slash_burst(rg, i):
    """Sturmflut – die sieben Wunden brechen auf: Stakkato aus sieben Klingen-Rissen in einem Schlag, Sub-Stoß, prasselnde Gischt"""
    n = N(1.9)
    x = np.zeros(n, dtype=np.float32)
    for k in range(7):
        cut = highpass(noise(N(0.3), rg), 2600 + 180 * k) * env_exp(N(0.3), 0.02) * (1.2 - 0.05 * k)
        x = place(x, cut, 0.012 * k, 1.0)
    sub = sweep_sine(n, 82, 30, 0.42) * env_exp(n, 0.3) * 1.3
    ring = modal(n, 610 + 50 * i, [1, 1.47, 2.09, 2.56, 3.39], [1, .7, .5, .4, .25], [1.6, 1.2, 0.9, 0.7, 0.5], rg) * 0.4
    spray = crackle(n, rg, 520, 0.004, 800, 5200) * env_exp(n, 0.5) * 1.1
    x = sat(x + sub + ring + spray, 1.7)
    return fade_out(reverb(x, 1.4, 0.24, 510 + i, bright=0.55), 0.25)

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
    'blade.saber': S(blade_saber, 4, 'sfx', -13, 'Säbel-Zischen'),
    'blade.parry': S(blade_parry, 3, 'sfx', -10, 'Stahl-Parade'),
    'blade.longsword': S(blade_longsword, 3, 'sfx', -12, 'Langschwert-Luftklinge'),
    'blade.greatsword': S(blade_greatsword, 3, 'sfx', -10, 'Großschwert-Koloss-Hieb'),
    'blade.dagger': S(blade_dagger, 4, 'sfx', -15, 'Dolch-Schnitt'),
    'blade.hit': S(blade_hit, 4, 'sfx', -10, 'Klingen-Treffer'),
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
    'amb.wind': S(amb_wind, 1, 'ambience', -15, 'Meereswind (Schleife)', loop=True, stereo=True),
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
