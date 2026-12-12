# -*- coding: utf-8 -*-
"""Patch 4.9.8a – ElevenLabs-Rohklänge (qa_tmp/498a_raw/*.mp3) für das Spiel aufbereiten.

  py scripts/audio/build_498a_audio.py            alles bauen (public/audio/498a/*.mp3 + manifest.json, Bericht audio-498a-verify.json)

Je Clip (Liste: sfx_498a_list.py):
  - Einmal-Klänge: Stille vorn bis auf < 15 ms abschneiden (erste Probe über Spitze − 40 dB, 1 ms Vorlauf, 0,5 ms Einblendung), Ausklang
    unter Spitze − 60 dB kürzen (30 ms Auslauf, 15 ms Ausblendung).
  - Schleifen: Ende gleichleistend in den Anfang kreuzblenden (0,75 s), dann ein Wickelrand von 0,25 s an beiden Enden – das Spiel schleift
    zwischen `loopStart` und `loopEnd`, Codec-Vorlauf und -Polster liegen außerhalb (klickfrei, gleiches Verfahren wie 4.9.6b).
  - Lautheit je Gruppe über ffmpeg `ebur128` + Verstärkung (nicht `loudnorm`, in ffmpeg 9.1 unzuverlässig): Schleifen nach integrierter
    Lautheit, Einmal-Klänge nach der höchsten Momentan-Lautheit (400 ms); echte Spitze nach dem Codec ≤ −1 dBTP (sonst leiser neu kodiert).
  - Kodieren: 3D-Punktquellen Mono 80 kbit/s, Flächen und Gewitter Stereo 96 – 112 kbit/s, Oberfläche Mono 64 kbit/s (libmp3lame).
Die Hiebe nehmen die eigene Aufnahme aus 4.9.6b als erste Variante dazu (Datei unverändert, nur im Manifest genannt).
"""
import json
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
import soundfile as sf

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sfx_498a_list import GROUPS, SOUNDS, clips  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, 'qa_tmp', '498a_raw')
OUT = os.path.join(ROOT, 'public', 'audio', '498a')
SR = 44100
XFADE, WRAP = 0.75, 0.25
LEAD_REL, TAIL_REL, TP_MAX = -40.0, -60.0, -1.0
BUDGET = 2.5 * 1024 * 1024
# Hiebe: die Aufnahme aus 4.9.6b als erste Variante (Datei, Dauer aus ihrem Manifest)
OWN_FIRST = {'k.swing_light': 'p496.sfx_sword_light', 'k.swing_heavy': 'p496.sfx_sword_heavy'}


def read(path):
    with tempfile.TemporaryDirectory() as d:
        tmp = os.path.join(d, 'a.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-ar', str(SR), '-c:a', 'pcm_f32le', tmp], check=True)
        x, _ = sf.read(tmp, dtype='float32', always_2d=True)
    return np.ascontiguousarray(x)


def db(v):
    return 20 * np.log10(max(float(v), 1e-12))


def trim_oneshot(x):
    """(Ausschnitt, abgeschnittener Vorlauf in ms, Vorlauf danach in ms)"""
    env = np.max(np.abs(x), axis=1)
    pk = float(env.max())
    if pk <= 0:
        return x, 0.0, 0.0
    on = np.nonzero(env > pk * 10 ** (LEAD_REL / 20))[0]
    a = max(0, int(on[0]) - int(0.001 * SR))
    tail = np.nonzero(env > pk * 10 ** (TAIL_REL / 20))[0]
    b = min(len(x), int(tail[-1]) + int(0.03 * SR))
    y = x[a:b].copy()
    fi = max(1, int(0.0005 * SR))
    y[:fi] *= np.linspace(0, 1, fi, dtype=np.float32)[:, None]
    fo = min(len(y), int(0.015 * SR))
    y[-fo:] *= np.linspace(1, 0, fo, dtype=np.float32)[:, None]
    # Vorlauf danach: erste Probe über Spitze − 40 dB
    e2 = np.max(np.abs(y), axis=1)
    lead_after = int(np.nonzero(e2 > e2.max() * 10 ** (LEAD_REL / 20))[0][0]) / SR * 1000
    return y, a / SR * 1000, lead_after


def seamless(x):
    n, k = len(x), int(XFADE * SR)
    t = np.linspace(0, np.pi / 2, k, dtype=np.float32)[:, None]
    y = x[: n - k].copy()
    y[:k] = x[n - k:] * np.cos(t) + x[:k] * np.sin(t)
    return y


def loudness(x):
    """(integrierte Lautheit, höchste Momentan-Lautheit, echte Spitze dBTP) über ffmpeg ebur128"""
    with tempfile.TemporaryDirectory() as d:
        tmp = os.path.join(d, 'a.wav')
        # kurze Klänge in 1 s Stille betten (die Momentan-Lautheit braucht ein 400-ms-Fenster)
        pad = np.zeros((int(0.5 * SR), x.shape[1]), dtype=np.float32)
        sf.write(tmp, np.concatenate([pad, x, pad]), SR, subtype='FLOAT')
        r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', tmp, '-af', 'ebur128=peak=true:framelog=info', '-f', 'null', '-'],
                           capture_output=True, text=True, encoding='utf-8', errors='replace')
    s = r.stderr
    ms = [float(m) for m in re.findall(r'M:\s*(-?[\d.]+)', s) if float(m) > -120]
    summ = s[s.rfind('Summary:'):]
    i = float(re.search(r'I:\s+(-?[\d.]+) LUFS', summ).group(1))
    tp = float(re.search(r'Peak:\s+(-?[\d.]+|-inf) dBFS', summ).group(1).replace('-inf', '-200'))
    return i, (max(ms) if ms else -70.0), tp


def encode(x, path, ch, kbps):
    with tempfile.TemporaryDirectory() as d:
        tmp = os.path.join(d, 'a.wav')
        if ch == 1 and x.shape[1] > 1:
            x = x.mean(axis=1, keepdims=True)
        sf.write(tmp, np.ascontiguousarray(x), SR, subtype='FLOAT')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-ac', str(ch), '-ar', str(SR), '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', path], check=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    led = json.load(open(os.path.join(RAW, 'ledger.json'), encoding='utf-8'))
    own = json.load(open(os.path.join(ROOT, 'public', 'audio', '496b', 'manifest.json'), encoding='utf-8'))['sounds']
    by_sid = {}
    for name, e, _p in clips():
        by_sid.setdefault(e[0], []).append(name)
    sounds, report, missing = {}, {}, []
    for e in SOUNDS:
        sid, grp, _dur, ch, kbps, loop, bus, gain_db, profile, target, desc, _prompts = e
        files, durs = [], []
        if sid in OWN_FIRST:
            o = own[OWN_FIRST[sid]]
            files += o['files']
            durs += o['dur']
        entry = {'bus': bus, 'gainDb': gain_db, 'profile': profile, 'loop': loop, 'group': grp, 'desc': desc}
        # 1. Durchgang: vorbereiten und messen; die Varianten eines Klangs bekommen EINE Lautheit (Gruppen-Lautheit), höchstens so laut, wie es
        #    die leiseste Variante unter −1 dBTP schafft – sonst springt der Pegel beim Variantenwechsel
        prep = []
        for name in by_sid[sid]:
            src = os.path.join(RAW, name + '.mp3')
            if not os.path.exists(src):
                missing.append(name)
                continue
            x = read(src)
            # Punktquellen sind mono: vor dem Messen heruntermischen (sonst misst man die Stereo-Fassung 3 dB zu laut)
            if ch == 1 and x.shape[1] > 1:
                x = x.mean(axis=1, keepdims=True)
            cut_ms, lead_ms = 0.0, 0.0
            if loop:
                y = seamless(x)
                L = len(y)
                w = int(WRAP * SR)
                body = y
                x = np.concatenate([y[L - w:], y, y[:w]])
                entry['loopStart'] = round(w / SR, 6)
                entry['loopEnd'] = round((w + L) / SR, 6)
                i0, m0, tp0 = loudness(body)
                level0 = i0
            else:
                x, cut_ms, lead_ms = trim_oneshot(x)
                i0, m0, tp0 = loudness(x)
                level0 = m0
            prep.append((name, x, cut_ms, lead_ms, level0, tp0))
        reach = min([lv + (TP_MAX - 0.5 - tp) for (_n, _x, _c, _l, lv, tp) in prep] or [target])
        goal = min(target, reach)
        for (name, x, cut_ms, lead_ms, level0, tp0) in prep:
            g = goal - level0
            out = os.path.join(OUT, name + '.mp3')
            # nachregeln, bis Gruppen-Lautheit (±0,5 LU) erreicht oder die Spitze nach dem Codec (≤ −1 dBTP) begrenzt
            for _try in range(6):
                y = (x * 10 ** (g / 20)).astype(np.float32)
                encode(y, out, ch, kbps)
                i1, m1, tp1 = loudness(read(out))
                if tp1 > TP_MAX:
                    g -= (tp1 - TP_MAX) + 0.2
                    continue
                step = min(goal - (i1 if loop else m1), TP_MAX - 0.3 - tp1)
                if abs(step) < 0.5:
                    break
                g += step
            for _try in range(6):
                if tp1 <= TP_MAX:
                    break
                g -= (tp1 - TP_MAX) + 0.3
                encode((x * 10 ** (g / 20)).astype(np.float32), out, ch, kbps)
                i1, m1, tp1 = loudness(read(out))
            files.append(f'498a/{name}.mp3')
            durs.append(round(len(x) / SR, 3))
            rec = led['clips'].get(name, {})
            report[name] = {
                'sid': sid, 'group': grp, 'loop': loop, 'channels': ch, 'kbps': kbps, 'bytes': os.path.getsize(out), 'dur': round(len(x) / SR, 3),
                'cutLeadMs': round(cut_ms, 1), 'leadMs': round(lead_ms, 2), 'levelIn': round(level0, 2), 'gainDb': round(g, 2),
                'lufsI': round(i1, 2), 'lufsMmax': round(m1, 2), 'truePeak': round(tp1, 2), 'target': target, 'groupTarget': round(goal, 2),
                'credits': rec.get('credits', 0), 'estCredits': rec.get('estCredits', int(np.ceil(e[2] * 40))), 'prompt': rec.get('prompt', ''),
            }
            print(f'{name:20s} {"Schleife" if loop else f"vorn {lead_ms:4.1f} ms"}  {level0:6.1f} → {(i1 if loop else m1):6.1f}  TP {tp1:5.1f}  {os.path.getsize(out) / 1024:6.1f} KB')
        entry['files'] = files
        entry['dur'] = durs
        sounds[sid] = entry
    total = sum(r['bytes'] for r in report.values())
    man = {'version': 1, 'patch': '4.9.8a', 'codec': 'mp3', 'source': 'ElevenLabs (eleven_text_to_sound_v3)', 'bytes': total, 'sounds': sounds}
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(man, f, ensure_ascii=False, indent=1)
    rep = {'total': total, 'budget': BUDGET, 'groups': GROUPS, 'missing': missing, 'spentApi': led.get('spent', 0), 'estSpent': led.get('estSpent', 0),
           'remaining': led.get('remaining'), 'clips': report}
    with open(os.path.join(ROOT, 'scripts', 'audio', 'audio-498a-verify.json'), 'w', encoding='utf-8') as f:
        json.dump(rep, f, ensure_ascii=False, indent=1)
    print(f'zusammen {total / 1024:.0f} KB von {BUDGET / 1024:.0f} KB' + (f'  FEHLEN: {missing}' if missing else ''))
    if total > BUDGET:
        sys.exit('Budget überschritten')


if __name__ == '__main__':
    main()
