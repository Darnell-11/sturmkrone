# -*- coding: utf-8 -*-
"""Patch 4.9.8a-Fix – die neuen bzw. neu erzeugten Klänge bei ElevenLabs holen (wiederaufnehmbar, mit hartem Credit-Deckel).

  py scripts/audio/elevenlabs_498a_fix.py --plan          Liste, Sekunden und geschätzte Credits (ohne Netz)
  py scripts/audio/elevenlabs_498a_fix.py --smoke         genau ein kleiner Testclip (k_cutin), danach Halt
  py scripts/audio/elevenlabs_498a_fix.py --generate      alle fehlenden Clips des Fix (vorhandene im Cache werden übersprungen)
  py scripts/audio/elevenlabs_498a_fix.py --redo NAME     einen Clip einmal neu erzeugen (höchstens 1 Neuversuch je Clip)

Liste: die Einträge aus `sfx_498a_list.py` mit Kennung in `FIX_IDS`. Roh-Clips und Buchführung in `qa_tmp/498a_fix_raw/` (nicht im Repo).
Schlüssel und Netz wie `elevenlabs_498a.py` (Schlüssel aus `sturmkrone/.env`, nie ausgegeben). Credit-Schutz, zwei harte Grenzen:
  - Deckel: zusammen höchstens `CAP` (1 500) Credits für diesen Lauf. Verbraucht zählt der strengere Wert aus Kontostand-Differenz seit dem
    ersten Clip und eigener Schätzung (20 Credits/s, gemessen in 4.9.8a: 2 862 Credits für 146 s) – der Kontozähler zieht verzögert nach.
  - Boden: fiele das Restguthaben durch den nächsten Clip unter 500, bricht das Skript ab.
"""
import argparse
import os
import sys
import time

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import elevenlabs_498a as base  # noqa: E402
from sfx_498a_list import clips  # noqa: E402

RAW = os.path.join(base.ROOT, 'qa_tmp', '498a_fix_raw')
LEDGER = os.path.join(RAW, 'ledger.json')
CREDITS_PER_S = 20
CAP = 1500

# der Grundlauf schreibt in RAW/LEDGER seines Moduls: auf den Fix-Ordner umlenken
base.RAW = RAW
base.LEDGER = LEDGER


def spent(led, api_left):
    """verbraucht seit dem ersten Clip dieses Laufs (strengerer Wert aus Konto und Schätzung)"""
    return max(led['baseline'] - api_left, led.get('estSpent', 0))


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
    api_left, _tier = base.remaining(key)
    led.setdefault('baseline', api_left)
    used = spent(led, api_left)
    if used + est > CAP:
        sys.exit(f'Deckel: {used} Credits verbraucht, der Clip {name} (~{est}) überschritte {CAP}. Halt.')
    if min(api_left, led['baseline'] - led.get('estSpent', 0)) - est < base.FLOOR:
        sys.exit(f'Sicherheits-Stopp: Restguthaben {api_left} Credits, der Clip {name} (~{est}) würde unter {base.FLOOR} fallen.')
    body = {'text': prompt, 'model_id': base.MODEL, 'duration_seconds': dur, 'prompt_influence': 0.5}
    if loop:
        body['loop'] = True
    st, data, _h = base.request(key, 'POST', f'/v1/sound-generation?output_format={base.FORMAT}', body)
    if st == 422 and loop:
        body.pop('loop')
        st, data, _h = base.request(key, 'POST', f'/v1/sound-generation?output_format={base.FORMAT}', body)
    if st != 200:
        sys.exit(f'Abbruch bei {name}: HTTP {st} – {data[:300].decode("utf-8", "replace")}')
    os.makedirs(RAW, exist_ok=True)
    tmp = out + '.part'
    with open(tmp, 'wb') as f:
        f.write(data)
    after, _ = base.remaining(key)
    delta = max(0, api_left - after)
    led['estSpent'] = led.get('estSpent', 0) + est
    peak, got = base.inspect(tmp)
    bad = bool(peak < -40 or got < dur * 0.5)
    os.replace(tmp, out)
    rec = {'sid': sid, 'prompt': prompt, 'dur': dur, 'loopFlag': bool(body.get('loop')), 'peakDb': round(peak, 1), 'gotS': round(got, 3),
           'credits': rec.get('credits', 0) + delta, 'estCredits': rec.get('estCredits', 0) + est, 'attempts': rec.get('attempts', 0) + 1, 'bad': bad}
    led['clips'][name] = rec
    led['spent'] = led.get('spent', 0) + delta
    led['remaining'] = after
    led['spentReal'] = led['baseline'] - after
    base.save_ledger(led)
    print(f'  {name:18s} {got:5.2f} s  Spitze {peak:6.1f} dBFS  Konto −{delta:4d}  Rest {after}  Lauf {spent(led, after)}/{CAP}' + ('  DEFEKT' if bad else ''))
    time.sleep(base.GAP_S)
    return 'bad' if bad else 'ok'


def main():
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument('--plan', action='store_true')
    g.add_argument('--smoke', action='store_true')
    g.add_argument('--generate', action='store_true')
    g.add_argument('--redo')
    a = ap.parse_args()
    cl = clips(only_fix=True)
    if a.plan:
        s = sum(e[2] for _n, e, _p in cl)
        print(f'{len(cl)} Clips, {s:.1f} s, ~{int(s * CREDITS_PER_S)} Credits (Deckel {CAP})')
        for n, e, _p in cl:
            print(f'  {n:18s} {e[2]:4.1f} s  {"Schleife" if e[5] else "einmal"}  {e[10]}')
        return
    key = base.read_key()
    led = base.load_ledger()
    if a.smoke:
        left, tier = base.remaining(key)
        print(f'Konto: Tarif {tier}, Rest {left} Credits')
        name, e, p = next(c for c in cl if c[0] == 'k_cutin')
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
        if generate_one(key, led, name, e, p) == 'bad':
            bad.append((name, e, p))
    for name, e, p in bad:
        print(f'Neuversuch {name}:', generate_one(key, led, name, e, p, force=True))
    left, _ = base.remaining(key)
    print(f'fertig: {len(led["clips"])} Clips, Lauf {spent(led, left)} Credits (Konto-Differenz {led["baseline"] - left}), Rest {left}')


if __name__ == '__main__':
    main()
