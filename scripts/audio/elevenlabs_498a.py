# -*- coding: utf-8 -*-
"""Patch 4.9.8a – Klänge bei ElevenLabs erzeugen (wiederaufnehmbar, mit Credit-Schutz).

  py scripts/audio/elevenlabs_498a.py --plan          Liste, Sekunden und geschätzte Credits (ohne Netz)
  py scripts/audio/elevenlabs_498a.py --smoke         genau ein kleiner Testclip (u.click), danach Halt
  py scripts/audio/elevenlabs_498a.py --generate      alle fehlenden Clips (vorhandene im Cache werden übersprungen)
  py scripts/audio/elevenlabs_498a.py --redo NAME     einen Clip einmal neu erzeugen (höchstens 1 Neuversuch je Clip)

Schlüssel: `ELEVENLABS_API_KEY` aus `sturmkrone/.env` (UTF-8 mit/ohne BOM, Leerzeichen und Anführungszeichen werden entfernt). Der Schlüssel wird
nie ausgegeben oder geschrieben. Roh-Clips und Buchführung liegen in `qa_tmp/498a_raw/` (nicht im Repo): jeder vorhandene Clip wird übersprungen,
damit kein Credit doppelt anfällt. Vor jedem Clip wird das Restguthaben gelesen; fiele es durch den Clip unter 500 Credits, bricht das Skript ab.
Drosselung: 1,2 s zwischen Anfragen, bei 429 bis zu vier Wartepausen (5/10/20/40 s, kein Neuversuch im Sinne der Regel).
Ein Clip gilt als defekt, wenn er still ist (Spitze < −40 dBFS) oder kürzer als die Hälfte der angefragten Dauer; dann genau ein Neuversuch.
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

import numpy as np
import soundfile as sf

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sfx_498a_list import clips  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, 'qa_tmp', '498a_raw')
LEDGER = os.path.join(RAW, 'ledger.json')
API = 'https://api.elevenlabs.io'
MODEL = 'eleven_text_to_sound_v3'
FORMAT = 'mp3_44100_128'
CREDITS_PER_S = 40
FLOOR = 500
GAP_S = 1.2


def read_key():
    path = os.path.join(ROOT, '.env')
    if not os.path.exists(path):
        sys.exit('Abbruch: sturmkrone/.env fehlt – ELEVENLABS_API_KEY dort eintragen. Nichts verändert.')
    with open(path, encoding='utf-8-sig') as f:
        for line in f:
            s = line.strip()
            if not s or s.startswith('#') or '=' not in s:
                continue
            k, v = s.split('=', 1)
            if k.strip().removeprefix('export ').strip() == 'ELEVENLABS_API_KEY':
                v = v.strip().strip('"').strip("'").strip()
                if v:
                    return v
    sys.exit('Abbruch: ELEVENLABS_API_KEY in sturmkrone/.env nicht lesbar. Nichts verändert.')


def request(key, method, path, body=None):
    data = json.dumps(body).encode('utf-8') if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method, headers={'xi-api-key': key, 'Content-Type': 'application/json', 'Accept': '*/*'})
    waits = [5, 10, 20, 40]
    while True:
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.status, r.read(), dict(r.headers)
        except urllib.error.HTTPError as e:
            msg = e.read()[:400].decode('utf-8', 'replace')
            if e.code == 429 and waits:
                w = waits.pop(0)
                print(f'  429 (Drosselung) – warte {w} s')
                time.sleep(w)
                continue
            return e.code, msg.encode('utf-8'), {}


def remaining(key):
    st, body, _ = request(key, 'GET', '/v1/user/subscription')
    if st != 200:
        sys.exit(f'Abbruch: Kontostand nicht lesbar (HTTP {st}). Nichts erzeugt.')
    j = json.loads(body)
    return int(j['character_limit']) - int(j['character_count']), j.get('tier')


def load_ledger():
    if os.path.exists(LEDGER):
        with open(LEDGER, encoding='utf-8') as f:
            return json.load(f)
    return {'clips': {}, 'spent': 0}


def save_ledger(led):
    os.makedirs(RAW, exist_ok=True)
    tmp = LEDGER + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(led, f, ensure_ascii=False, indent=1)
    os.replace(tmp, LEDGER)


def inspect(path):
    """(Spitze dBFS, Dauer s) des geladenen Clips."""
    with tempfile.TemporaryDirectory() as d:
        tmp = os.path.join(d, 'a.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-c:a', 'pcm_f32le', tmp], check=True)
        x, sr = sf.read(tmp, dtype='float32', always_2d=True)
    peak = float(np.max(np.abs(x))) if len(x) else 0.0
    return (float(20 * np.log10(peak)) if peak > 0 else -200.0), float(len(x) / sr)


def generate_one(key, led, name, entry, prompt, force=False):
    sid, _grp, dur, _ch, _kb, loop = entry[:6]
    out = os.path.join(RAW, name + '.mp3')
    rec = led['clips'].get(name, {})
    if os.path.exists(out) and not force:
        return 'cache'
    if force and rec.get('attempts', 0) >= 2:
        print(f'  {name}: schon einmal neu erzeugt – kein weiterer Versuch')
        return 'limit'
    est = int(np.ceil(dur * CREDITS_PER_S))
    api_left, _tier = remaining(key)
    # der Zähler des Kontos zieht Klänge verzögert nach: der strengere Wert aus Zähler und eigener Schätzung (40 Credits/s) entscheidet
    led.setdefault('baseline', api_left)
    left = min(api_left, led['baseline'] - led.get('estSpent', 0))
    if left - est < FLOOR:
        sys.exit(f'Sicherheits-Stopp: Restguthaben {left} Credits, der Clip {name} (~{est}) würde unter {FLOOR} fallen.')
    body = {'text': prompt, 'model_id': MODEL, 'duration_seconds': dur, 'prompt_influence': 0.5}
    if loop:
        body['loop'] = True
    st, data, _h = request(key, 'POST', f'/v1/sound-generation?output_format={FORMAT}', body)
    if st == 422 and loop:
        # Schleifen-Schalter nicht unterstützt: ohne ihn anfragen (die Nachbearbeitung blendet die Naht ohnehin)
        body.pop('loop')
        st, data, _h = request(key, 'POST', f'/v1/sound-generation?output_format={FORMAT}', body)
    if st != 200:
        sys.exit(f'Abbruch bei {name}: HTTP {st} – {data[:300].decode("utf-8", "replace")}')
    os.makedirs(RAW, exist_ok=True)
    tmp = out + '.part'
    with open(tmp, 'wb') as f:
        f.write(data)
    after, _ = remaining(key)
    used = max(0, api_left - after)
    led['estSpent'] = led.get('estSpent', 0) + est
    peak, got = inspect(tmp)
    bad = bool(peak < -40 or got < dur * 0.5)
    os.replace(tmp, out)
    rec = {'sid': sid, 'prompt': prompt, 'dur': dur, 'loopFlag': bool(body.get('loop')), 'peakDb': round(peak, 1), 'gotS': round(got, 3),
           'credits': rec.get('credits', 0) + used, 'estCredits': rec.get('estCredits', 0) + est, 'attempts': rec.get('attempts', 0) + 1, 'bad': bad}
    led['clips'][name] = rec
    led['spent'] = led.get('spent', 0) + used
    led['remaining'] = after
    save_ledger(led)
    print(f'  {name:22s} {got:5.2f} s  Spitze {peak:6.1f} dBFS  {used:4d} Credits  Rest {after}' + ('  DEFEKT' if bad else ''))
    time.sleep(GAP_S)
    return 'bad' if bad else 'ok'


def main():
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument('--plan', action='store_true')
    g.add_argument('--smoke', action='store_true')
    g.add_argument('--generate', action='store_true')
    g.add_argument('--redo')
    a = ap.parse_args()
    cl = clips()
    if a.plan:
        s = sum(e[2] for _n, e, _p in cl)
        print(f'{len(cl)} Clips, {s:.1f} s, ~{int(s * CREDITS_PER_S)} Credits')
        return
    key = read_key()
    led = load_ledger()
    if a.smoke:
        left, tier = remaining(key)
        print(f'Konto: Tarif {tier}, Rest {left} Credits')
        name, e, p = next(c for c in cl if c[1][0] == 'u.click')
        print('Smoke-Test:', generate_one(key, led, name, e, p))
        return
    if a.redo:
        hit = [c for c in cl if c[0] == a.redo]
        if not hit:
            sys.exit(f'unbekannter Clip {a.redo}')
        print(generate_one(key, led, *hit[0], force=True))
        return
    bad = []
    for name, e, p in cl:
        r = generate_one(key, led, name, e, p)
        if r == 'bad':
            bad.append((name, e, p))
    for name, e, p in bad:
        print(f'Neuversuch {name}:', generate_one(key, led, name, e, p, force=True))
    print(f'fertig: {len(led["clips"])} Clips, {led.get("spent", 0)} Credits verbraucht, Rest {led.get("remaining")}')


if __name__ == '__main__':
    main()
