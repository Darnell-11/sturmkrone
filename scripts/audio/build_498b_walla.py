# -*- coding: utf-8 -*-
"""
Patch 4.9.8b – Markt- und Gäste-Gemurmel (Walla) lokal erzeugt, 0 ElevenLabs-Credits.

Viele kurze deutsche Sätze (Kokoro-82M mit den deutschen Stimmen Martin/Victoria, siehe voice_tts.py, auf der CPU), je Stimme in Tempo und
Tonhöhe verstellt (Umtasten), zufällig im Stereofeld verteilt und kreisförmig in eine nahtlose Schleife gemischt (was über das Ende läuft, beginnt
vorn wieder). Danach Raum (Faltung mit abklingendem Rauschen), Höhen weg (Ferne, Unverständlichkeit), Lautheit −24 LUFS wie das Schankraum-Bett,
MP3 128 kbit/s nach public/audio/498b/ plus Ergänzungs-Manifest 498b/manifest.json.

Aufruf (Venv mit Kokoro):  %LOCALAPPDATA%\\SturmkroneTools\\audio-venv\\Scripts\\python.exe scripts/audio/build_498b_walla.py
"""
import json
import os
import subprocess
import sys
import tempfile

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from voice_tts import KokoroDE  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'audio', '498b')
SR = 44100
LEN = 24.0

MARKT = [
    'Frischer Fisch, direkt vom Kutter!', 'Was kostet das Pfund?', 'Zwei Kupfer, nicht mehr.', 'Die Äpfel sind heute süß.',
    'Hast du Salz da?', 'Morgen kommt die Fracht aus dem Süden.', 'Na, wie geht es deiner Mutter?', 'Gib mir drei davon.',
    'Das ist zu teuer, Meister.', 'Schau dir diese Stoffe an!', 'Gestern lag ein großes Schiff im Hafen.', 'Komm, wir gehen weiter.',
    'Brot, warmes Brot!', 'Ich nehme die kleinen.', 'Hat jemand den Hafenmeister gesehen?', 'Das Wetter dreht bald.',
    'Gewürze von den fernen Inseln!', 'Noch ein bisschen mehr, bitte.', 'Danke, und einen schönen Tag.', 'Wo ist denn der Junge hin?',
    'Die Netze waren voll heute früh.', 'Halt, das gehört mir!', 'Ich komme später wieder.', 'Ganz frisch, riech mal.',
]
TAVERNE = [
    'Noch eine Runde für den Tisch!', 'Prost, auf die See!', 'Und dann hat er den Anker verloren.', 'Erzähl das nochmal!',
    'Der Sturm letzte Woche war schlimm.', 'Wirt, mehr Bier!', 'Ich hab gewonnen, gib her.', 'Leise, er hört uns.',
    'Auf den Käpt’n!', 'Morgen laufen wir aus.', 'Das glaubst du doch selbst nicht.', 'Hast du von der Marine gehört?',
    'Setz dich zu uns.', 'Noch ein Lied, los!', 'Die Würfel lügen nie.', 'Ich zahl das nächste Mal.',
    'Hinten im Hafen liegt ein neues Schiff.', 'Ruhig, Freunde, ruhig.', 'Auf die Krone!', 'Was für ein Abend.',
]


def resample(a, k):
    """Umtasten um Faktor k (k > 1 = höher und schneller) – macht aus zwei Stimmen viele"""
    n = int(len(a) / k)
    return np.interp(np.arange(n) * k, np.arange(len(a)), a).astype(np.float32)


def to_sr(a, sr):
    if sr == SR:
        return a
    n = int(len(a) * SR / sr)
    return np.interp(np.arange(n) * (sr / SR), np.arange(len(a)), a).astype(np.float32)


def lowpass(x, fc):
    # einfacher Tiefpass zweiter Ordnung (zweimal einpolig) über beide Kanäle
    a = np.exp(-2 * np.pi * fc / SR)
    y = x.copy()
    for _ in range(2):
        for c in range(y.shape[1]):
            z = 0.0
            col = y[:, c]
            out = np.empty_like(col)
            for i in range(len(col)):
                z = (1 - a) * col[i] + a * z
                out[i] = z
            y[:, c] = out
    return y


def room(x, t60, wet, rng):
    """Faltungs-Hall mit abklingendem Rauschen, kreisförmig (die Schleife bleibt nahtlos)"""
    n = int(t60 * SR)
    t = np.arange(n) / SR
    out = x * (1 - wet)
    for c in range(2):
        ir = rng.standard_normal(n).astype(np.float32) * np.exp(-6.9 * t / t60).astype(np.float32)
        ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
        L = len(x)
        F = np.fft.rfft(x[:, c], L) * np.fft.rfft(np.pad(ir, (0, max(0, L - n)))[:L], L)
        out[:, c] += wet * np.fft.irfft(F, L).astype(np.float32)
    return out


def build(name, lines, tts, voices, density, fc, t60, wet, seed):
    rng = np.random.default_rng(seed)
    N = int(LEN * SR)
    mix = np.zeros((N, 2), np.float32)
    clips = []
    for i, text in enumerate(lines):
        for v in voices:
            a, sr = tts.synth(text, v, 0.95 + 0.2 * rng.random(), f'498b-{name}-{i}-{v}')
            clips.append(to_sr(a, sr))
    t = 0.0
    k = 0
    while t < LEN:
        a = clips[rng.integers(len(clips))]
        a = resample(a, 0.84 + 0.34 * rng.random())
        g = 10 ** ((-6 - 12 * rng.random()) / 20)
        pan = rng.uniform(-0.85, 0.85)
        s = int(t * SR)
        idx = (s + np.arange(len(a))) % N
        mix[idx, 0] += a * g * np.sqrt(0.5 * (1 - pan))
        mix[idx, 1] += a * g * np.sqrt(0.5 * (1 + pan))
        t += rng.exponential(1.0 / density)
        k += 1
    # leises Grundrauschen der Menge (rosa, tief), damit zwischen den Sätzen keine Löcher klaffen
    pink = np.cumsum(rng.standard_normal((N, 2)).astype(np.float32), axis=0)
    pink -= np.linspace(pink[0], pink[-1], N)  # nahtlos
    pink /= np.max(np.abs(pink)) + 1e-9
    mix += pink * 0.012
    mix = room(mix, t60, wet, rng)
    mix = lowpass(mix, fc)
    return mix, k


def loudness(path):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-filter_complex', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True)
    for line in reversed(r.stderr.splitlines()):
        if line.strip().startswith('I:'):
            return float(line.split()[1])
    return None


def write(name, mix, target):
    import soundfile as sf  # noqa: PLC0415
    os.makedirs(OUT, exist_ok=True)
    tmp = os.path.join(tempfile.gettempdir(), f'498b_{name}.wav')
    peak = np.max(np.abs(mix)) + 1e-9
    sf.write(tmp, np.ascontiguousarray(mix / peak * 0.5), SR)
    lu = loudness(tmp)
    gain = target - lu
    mp3 = os.path.join(OUT, f'{name}.mp3')
    subprocess.run(['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-i', tmp, '-af', f'volume={gain:.2f}dB,alimiter=limit=0.7:level=false', '-c:a', 'libmp3lame', '-b:a', '128k', mp3], check=True)
    os.remove(tmp)
    return mp3, loudness(mp3)


def main():
    tts = KokoroDE(prefer_gpu=False)
    print('Sprache:', tts.name, tts.detail)
    jobs = [
        ('z_market', 'z.market', 'Marktgeschehen: Stimmen, Feilschen, Rufe (Schleife, lokal erzeugt)', MARKT, 2.6, 3400, 0.9, 0.22, 4981),
        ('z_tavern_voices', 'z.tavern_voices', 'Gäste im Schankraum: Gemurmel und Zurufe (Schleife, lokal erzeugt)', TAVERNE, 3.4, 2300, 1.3, 0.38, 4982),
    ]
    man = {'version': 1, 'patch': '4.9.8b', 'codec': 'mp3', 'source': 'lokal (Kokoro-82M + kikiri-german, Apache-2.0)', 'sounds': {}}
    total = 0
    for file, sid, desc, lines, dens, fc, t60, wet, seed in jobs:
        mix, n = build(file, lines, tts, ['martin', 'victoria'], dens, fc, t60, wet, seed)
        mp3, lu = write(file, mix, -24.0)
        b = os.path.getsize(mp3)
        total += b
        print(f'{sid}: {n} Einsätze, {lu} LUFS, {b} Bytes')
        man['sounds'][sid] = {'bus': 'ambience', 'gainDb': 0, 'profile': 'foot', 'loop': True, 'group': 'zonen', 'desc': desc,
                              'loopStart': 0.0, 'loopEnd': LEN, 'files': [f'498b/{file}.mp3'], 'dur': [LEN]}
    man['bytes'] = total
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(man, f, ensure_ascii=False, indent=1)
    print('fertig', total)


if __name__ == '__main__':
    main()
