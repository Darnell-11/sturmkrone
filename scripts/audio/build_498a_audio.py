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

4.9.8a-Fix:
  - Roh-Clips der Kennungen in `FIX_IDS` kommen aus `qa_tmp/498a_fix_raw/` (eigene Buchführung), alle anderen aus `qa_tmp/498a_raw/`.
  - Pegel-Staffelung über die Ziel-Lautheit je Klang (`sfx_498a_list.py`). Erreicht ein Klang sein Ziel wegen seiner Spitzen nicht unter
    −1 dBTP, läuft er vorab durch einen Spitzenbegrenzer (ffmpeg `alimiter`, Decke −2 dBFS) mit gedeckelter Pegelminderung: schwere Klänge
    (Ziel ab −10,5 LUFS: Kanonen, Blitz, Donner) bis 17 dB (nur der erste Anschlag, der Ausklang bleibt unberührt), Effekte auf dem sfx-Bus und Schleifen bis 6 dB (Schleifen dreifach gekachelt,
    damit die Naht gleich bleibt), Oberfläche und Umgebungs-Einmalklänge nie. Der Kompressor im Spiel ist nur noch Clipping-Schutz.
  - Oberfläche (`u.*`): sanfter Hochpass (70 Hz), harter Schnitt am Ende des Klangs (Tor bei Spitze − 38 dB, lange Klänge − 50 dB; Klick,
    Hover, Zurück spätestens 120 ms nach dem Anschlag), steile Ausblendung auf exakt 0 und 60 ms digitale Stille – nach jedem Klick liegt das Signal bei −∞ dB (geprüft am dekodierten MP3: `tailZero`).
  - Dateien in `public/audio/498a/`, die kein Eintrag mehr nennt (z. B. das abgelöste `w_wind_storm`), werden gelöscht.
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
from sfx_498a_list import FIX_IDS, GROUPS, SOUNDS, clips  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, 'qa_tmp', '498a_raw')
RAW_FIX = os.path.join(ROOT, 'qa_tmp', '498a_fix_raw')
OUT = os.path.join(ROOT, 'public', 'audio', '498a')
SR = 44100
XFADE, WRAP = 0.75, 0.25
LEAD_REL, TAIL_REL, TP_MAX = -40.0, -60.0, -1.0
BUDGET = 2.5 * 1024 * 1024
# 4.9.8a-Fix: ab dieser Ziel-Lautheit zählt ein Einmal-Klang als schwer (Begrenzer vor dem Messen), Decke des Begrenzers
HEAVY_LUFS, LIMIT_DB = -10.5, -2.0
# höchste Pegelminderung des Begrenzers (dB): schwer, Effekte (sfx-Bus), Schleifen
SQUEEZE_HEAVY, SQUEEZE_SFX, SQUEEZE_LOOP = 17.0, 6.0, 6.0
# Oberfläche: Tor relativ zur Hüllkurven-Spitze (kurz / lang), Ausblendung, digitale Stille danach
UI_GATE_SHORT, UI_GATE_LONG, UI_FADE_SHORT, UI_FADE_LONG, UI_ZERO = -38.0, -50.0, 0.006, 0.04, 0.06
# Klicks (Klick, Hover, Zurück): harter Schnitt spätestens so lange nach dem Anschlag (s)
UI_CLICKS, UI_CLICK_MAX = frozenset({'u.click', 'u.hover', 'u.back'}), 0.12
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


def ffilter(x, af):
    """Probe durch eine ffmpeg-Filterkette schicken (gleiche Länge und Kanäle)"""
    with tempfile.TemporaryDirectory() as d:
        a, b = os.path.join(d, 'a.wav'), os.path.join(d, 'b.wav')
        sf.write(a, np.ascontiguousarray(x), SR, subtype='FLOAT')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', a, '-af', af, '-ar', str(SR), '-c:a', 'pcm_f32le', b], check=True)
        y, _ = sf.read(b, dtype='float32', always_2d=True)
    n = len(x)
    if len(y) < n:
        y = np.concatenate([y, np.zeros((n - len(y), y.shape[1]), dtype=np.float32)])
    return np.ascontiguousarray(y[:n])


def limit(x, drive_db):
    """schwerer Klang: um `drive_db` anheben, Spitzen über einen Vorschau-Begrenzer auf LIMIT_DB halten (Laufzeit ausgeglichen)"""
    pad = np.zeros((int(0.1 * SR), x.shape[1]), dtype=np.float32)
    lim = 10 ** (LIMIT_DB / 20)
    y = ffilter(np.concatenate([x, pad]), f'volume={drive_db:.2f}dB,alimiter=limit={lim:.4f}:attack=1:release=60:level=0:latency=1')
    return y[: len(x)]


def squeeze(x, target, cap, loop):
    """(Probe, Anhebung dB): erreicht der Klang `target` unter −1 dBTP nicht, Spitzen begrenzen (Pegelminderung höchstens `cap` dB)"""
    if cap <= 0:
        return x, 0.0
    i0, m0, tp0 = loudness(x)
    lv = i0 if loop else m0
    if lv + (TP_MAX - 0.5 - tp0) >= target - 0.3:
        return x, 0.0
    dmax = (LIMIT_DB - db(np.max(np.abs(x)))) + cap
    src = np.concatenate([x, x, x]) if loop else x
    drive, y = 0.0, x
    for _try in range(5):
        drive = min(dmax, drive + (target - lv))
        y = limit(src, drive)
        if loop:
            y = np.ascontiguousarray(y[len(x): 2 * len(x)])
        i1, m1, _tp1 = loudness(y)
        lv = i1 if loop else m1
        if abs(target - lv) < 0.4 or drive >= dmax - 1e-6:
            break
    return y, drive


def clean_tail(x, long_, max_s=0.0):
    """Oberfläche: Hochpass, Tor am Ende des Klangs (Klicks: spätestens `max_s` nach dem Anschlag), steile Ausblendung auf exakt 0, danach
    digitale Stille"""
    y = ffilter(x, 'highpass=f=70:poles=2')
    w = max(1, int(0.005 * SR))
    env = np.sqrt(np.convolve(np.max(y * y, axis=1), np.ones(w) / w, mode='same'))
    pk = float(env.max())
    if pk <= 0:
        return y
    thr = pk * 10 ** ((UI_GATE_LONG if long_ else UI_GATE_SHORT) / 20)
    last = int(np.nonzero(env > thr)[0][-1])
    first = 0
    if max_s > 0:
        # Klicks: harter Schnitt am Anschlag (Hüllkurve über Spitze − 20 dB, 1 ms Vorlauf) und spätestens `max_s` nach der Spitze
        first = max(0, int(np.nonzero(env > pk * 0.1)[0][0]) - int(0.001 * SR))
        last = min(last, int(np.argmax(env)) + int(max_s * SR))
    fade = int((UI_FADE_LONG if long_ else UI_FADE_SHORT) * SR)
    b = min(len(y), last + fade)
    y = y[first:b].copy()
    fi = max(1, int(0.0005 * SR))
    y[:fi] *= np.linspace(0, 1, fi, dtype=np.float32)[:, None]
    f = min(len(y), fade)
    y[-f:] *= (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, f, dtype=np.float32)))[:, None]
    y[-1] = 0.0
    return np.concatenate([y, np.zeros((int(UI_ZERO * SR), y.shape[1]), dtype=np.float32)])


def tail_zero(x, ms=15):
    """Ende eines dekodierten Klangs: die letzten `ms` Millisekunden exakt 0 (−∞ dB)?"""
    n = int(ms / 1000 * SR)
    return bool(len(x) > n and float(np.max(np.abs(x[-n:]))) == 0.0)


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
    led_fix = json.load(open(os.path.join(RAW_FIX, 'ledger.json'), encoding='utf-8')) if os.path.exists(os.path.join(RAW_FIX, 'ledger.json')) else {'clips': {}}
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
        heavy = (not loop) and target >= HEAVY_LUFS
        ui = sid.startswith('u.')
        cap = 0.0 if ui else SQUEEZE_HEAVY if heavy else SQUEEZE_LOOP if loop else SQUEEZE_SFX if bus == 'sfx' else 0.0
        for name in by_sid[sid]:
            src = os.path.join(RAW_FIX if sid in FIX_IDS else RAW, name + '.mp3')
            if not os.path.exists(src):
                missing.append(name)
                continue
            x = read(src)
            # Punktquellen sind mono: vor dem Messen heruntermischen (sonst misst man die Stereo-Fassung 3 dB zu laut)
            if ch == 1 and x.shape[1] > 1:
                x = x.mean(axis=1, keepdims=True)
            cut_ms, lead_ms = 0.0, 0.0
            if loop:
                y, drive = squeeze(seamless(x), target, cap, True)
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
                if ui:
                    x = clean_tail(x, len(x) > 0.8 * SR, UI_CLICK_MAX if sid in UI_CLICKS else 0.0)
                x, drive = squeeze(x, target, cap, False)
                i0, m0, tp0 = loudness(x)
                level0 = m0
            prep.append((name, x, cut_ms, lead_ms, level0, tp0, drive))
        reach = min([lv + (TP_MAX - 0.5 - tp) for (_n, _x, _c, _l, lv, tp, _d) in prep] or [target])
        goal = min(target, reach)
        for (name, x, cut_ms, lead_ms, level0, tp0, drive) in prep:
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
            rec = (led_fix if sid in FIX_IDS else led)['clips'].get(name, {})
            report[name] = {
                'sid': sid, 'group': grp, 'loop': loop, 'channels': ch, 'kbps': kbps, 'bytes': os.path.getsize(out), 'dur': round(len(x) / SR, 3),
                'cutLeadMs': round(cut_ms, 1), 'leadMs': round(lead_ms, 2), 'levelIn': round(level0, 2), 'gainDb': round(g, 2),
                'lufsI': round(i1, 2), 'lufsMmax': round(m1, 2), 'truePeak': round(tp1, 2), 'target': target, 'groupTarget': round(goal, 2),
                'credits': rec.get('credits', 0), 'estCredits': rec.get('estCredits', int(np.ceil(e[2] * 40))), 'prompt': rec.get('prompt', ''),
                'fix': sid in FIX_IDS, 'heavy': heavy, 'squeezeDb': round(drive, 2), 'peakDb': round(db(float(np.max(np.abs(read(out))))), 2),
            }
            if ui:
                report[name]['tailZero'] = tail_zero(read(out))
            print(f'{name:20s} {"Schleife" if loop else f"vorn {lead_ms:4.1f} ms"}  {level0:6.1f} → {(i1 if loop else m1):6.1f}  TP {tp1:5.1f}  {os.path.getsize(out) / 1024:6.1f} KB')
        entry['files'] = files
        entry['dur'] = durs
        sounds[sid] = entry
    total = sum(r['bytes'] for r in report.values())
    # abgelöste Dateien (kein Eintrag nennt sie mehr) entfernen
    keep = {os.path.basename(f) for v in sounds.values() for f in v['files'] if f.startswith('498a/')}
    for f in os.listdir(OUT):
        if f.endswith('.mp3') and f not in keep:
            os.remove(os.path.join(OUT, f))
            print('entfernt', f)
    man = {'version': 1, 'patch': '4.9.8a-fix', 'codec': 'mp3', 'source': 'ElevenLabs (eleven_text_to_sound_v3)', 'bytes': total, 'sounds': sounds}
    with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(man, f, ensure_ascii=False, indent=1)
    rep = {'total': total, 'budget': BUDGET, 'groups': GROUPS, 'missing': missing, 'spentApi': led.get('spent', 0), 'estSpent': led.get('estSpent', 0),
           'remaining': led.get('remaining'), 'fixSpentReal': led_fix.get('spentReal', 0), 'fixEstSpent': led_fix.get('estSpent', 0),
           'fixRemaining': led_fix.get('remaining'), 'clips': report}
    with open(os.path.join(ROOT, 'scripts', 'audio', 'audio-498a-verify.json'), 'w', encoding='utf-8') as f:
        json.dump(rep, f, ensure_ascii=False, indent=1)
    print(f'zusammen {total / 1024:.0f} KB von {BUDGET / 1024:.0f} KB' + (f'  FEHLEN: {missing}' if missing else ''))
    if total > BUDGET:
        sys.exit('Budget überschritten')


if __name__ == '__main__':
    main()
