"""Patch 4.9.6b – Rohklänge des Nutzers (qa_tmp/496b_raw/audio/*.wav) für das Spiel aufbereiten.

  python scripts/audio/build_496b_audio.py [Rohordner]

Je Datei: Stille am Anfang (unter −50 dB) und Ausklang (unter −54 dB) abschneiden, Lautheit auf −14 LUFS (Hafen-Atmosphäre −20 LUFS) über
ebur128 + volume (nicht loudnorm, siehe 4.93-Audio), Spitze ≤ −1,5 dBTP vor dem Codec, dann MP3 (libmp3lame). Die Hafen-Atmosphäre wird zur
nahtlosen Schleife (Kreuzblende des Endes in den Anfang, 1,5 s) und bekommt einen Wickelrand von 0,25 s an beiden Enden: das Spiel schleift
zwischen `loopStart` und `loopEnd`, Codec-Vorlauf und -Polster liegen außerhalb. Ausgabe: public/audio/496b/*.mp3 + manifest.json
(Ergänzung zum Haupt-Manifest, das AudioSampleBank.ensureManifest zusammenführt).
"""
import json
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(ROOT), 'qa_tmp', '496b_raw', 'audio')
OUT = os.path.join(ROOT, 'public', 'audio', '496b')
SR = 44100
LEAD_DB, TAIL_DB, TP_MAX = -50.0, -54.0, -1.5
XFADE, WRAP = 1.5, 0.25

# id → (Datei, Ziel-LUFS, Bus, Pegel im Spiel dB, Kanäle, kbit/s, Schleife, Beschreibung)
SOUNDS = {
    'p496.ambience_harbor': ('ambience_harbor', -20.0, 'ambience', -12, 2, 96, True, 'Hafen-Atmosphäre (nahtlose Schleife)'),
    'p496.step_wood': ('step_wood', -14.0, 'sfx', -17, 1, 96, False, 'Schritt auf Holz (Steg, Deck)'),
    'p496.step_stone': ('step_stone', -14.0, 'sfx', -18, 1, 96, False, 'Schritt auf Stein (Pflaster)'),
    'p496.step_sand': ('step_sand', -14.0, 'sfx', -18, 1, 96, False, 'Schritt auf Sand'),
    'p496.sfx_dash': ('sfx_dash', -14.0, 'sfx', -12, 2, 128, False, 'Soru-Dash'),
    'p496.sfx_sword_light': ('sfx_sword_light', -14.0, 'sfx', -13, 2, 128, False, 'leichter Schwerthieb'),
    'p496.sfx_sword_heavy': ('sfx_sword_heavy', -14.0, 'sfx', -11, 2, 128, False, 'schwerer Schwerthieb'),
    'p496.sfx_hit_heavy': ('sfx_hit_heavy', -14.0, 'sfx', -10, 2, 128, False, 'schwerer Treffer (Hit-Stop)'),
    'p496.sfx_magic_cast': ('sfx_magic_cast', -14.0, 'sfx', -12, 2, 128, False, 'Magie wirken'),
}


def raw_path(name):
    for ext in ('.wav.wav', '.wav'):
        p = os.path.join(RAW, name + ext)
        if os.path.exists(p):
            return p
    raise FileNotFoundError(name)


def read(path):
    """Datei als float32 (Proben, Kanäle) mit 44,1 kHz (ffmpeg resampelt)."""
    with tempfile.TemporaryDirectory() as d:
        tmp = os.path.join(d, 'a.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-ar', str(SR), '-c:a', 'pcm_f32le', tmp], check=True)
        x, sr = sf.read(tmp, dtype='float32', always_2d=True)
    return np.ascontiguousarray(x)


def trim(x, lead_db=LEAD_DB, tail_db=TAIL_DB):
    """Stille vorn (Spitze unter lead_db) und Ausklang (unter tail_db, mit 20 ms Auslauf) abschneiden."""
    peak = np.max(np.abs(x), axis=1)
    lead = np.nonzero(peak > 10 ** (lead_db / 20))[0]
    tail = np.nonzero(peak > 10 ** (tail_db / 20))[0]
    if not len(lead):
        return x, 0.0
    a = int(lead[0])
    b = min(len(x), int(tail[-1]) + int(0.02 * SR)) if len(tail) else len(x)
    y = x[a:b].copy()
    fade = min(len(y), int(0.01 * SR))
    if fade:
        y[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)[:, None]
    return y, a / SR


def loudness(x):
    """Integrierte Lautheit (LUFS) und echte Spitze (dBTP) über ffmpeg ebur128."""
    with tempfile.TemporaryDirectory() as d:
        tmp = os.path.join(d, 'a.wav')
        sf.write(tmp, x, SR, subtype='FLOAT')
        r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', tmp, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True)
    s = r.stderr[r.stderr.rfind('Summary:'):]
    i = float(re.search(r'I:\s+(-?[\d.]+) LUFS', s).group(1))
    tp = float(re.search(r'Peak:\s+(-?[\d.]+|-inf) dBFS', s).group(1).replace('-inf', '-200'))
    return i, tp


def seamless(x):
    """Ende in den Anfang kreuzblenden (gleiche Leistung): Länge L = n − XFADE, x[L−1] → x[0] ist stetig."""
    n, k = len(x), int(XFADE * SR)
    t = np.linspace(0, np.pi / 2, k, dtype=np.float32)[:, None]
    head, tail = x[:k], x[n - k:]
    y = x[: n - k].copy()
    y[:k] = tail * np.cos(t) + head * np.sin(t)
    return y


def encode(x, path, ch, kbps):
    with tempfile.TemporaryDirectory() as d:
        tmp = os.path.join(d, 'a.wav')
        if ch == 1 and x.shape[1] > 1:
            x = x.mean(axis=1, keepdims=True)
        sf.write(tmp, np.ascontiguousarray(x), SR, subtype='FLOAT')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-ac', str(ch), '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', path], check=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    sounds, report = {}, {}
    for sid, (name, target, bus, gain_db, ch, kbps, loop, desc) in SOUNDS.items():
        x = read(raw_path(name))
        x, cut = trim(x) if not loop else (x, 0.0)
        i0, tp0 = loudness(x)
        g = target - i0
        g = min(g, TP_MAX - tp0)
        x = (x * 10 ** (g / 20)).astype(np.float32)
        entry = {'bus': bus, 'gainDb': gain_db, 'profile': 'foot', 'loop': loop, 'desc': desc, 'files': [f'496b/{name}.mp3']}
        if loop:
            y = seamless(x)
            L = len(y)
            w = int(WRAP * SR)
            x = np.concatenate([y[L - w:], y, y[:w]])
            entry['loopStart'] = round(w / SR, 6)
            entry['loopEnd'] = round((w + L) / SR, 6)
        out = os.path.join(OUT, f'{name}.mp3')
        encode(x, out, ch, kbps)
        i1, tp1 = loudness(read(out))
        entry['dur'] = [round(len(x) / SR, 3)]
        sounds[sid] = entry
        report[sid] = {'cutLeadS': round(cut, 3), 'lufsIn': i0, 'gainDb': round(g, 2), 'lufsOut': i1, 'truePeakOut': tp1, 'bytes': os.path.getsize(out)}
        print(f'{sid:28s} vorn −{cut * 1000:5.0f} ms  {i0:6.1f} → {i1:6.1f} LUFS  TP {tp1:5.1f}  {os.path.getsize(out) / 1024:6.1f} KB')
    man = {'version': 1, 'patch': '4.9.6b', 'codec': 'mp3', 'sounds': sounds}
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(man, f, ensure_ascii=False, indent=1)
    with open(os.path.join(ROOT, 'scripts', 'audio', 'audio-496b-verify.json'), 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    total = sum(r['bytes'] for r in report.values())
    print(f'zusammen {total / 1024:.0f} KB')


if __name__ == '__main__':
    main()
