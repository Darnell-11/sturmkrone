"""
Patch 4.9.6c Teil 2 – neu übertragene Clips (tools/blender/mocap496b/bake_one496c.py) in die Gesamtdatei der Mocap-Deltas einsetzen.
Nur die genannten Clips werden ersetzt; alle übrigen bleiben Zeichen für Zeichen erhalten (Python-JSON wie beim Schreiben in Blender,
geprüft per Rundlauf – JavaScript würde −0.0 zu 0 machen und damit Bytes anderer Clips im Bündel ändern).
Aufruf: python scripts/mocap496c_merge.py <neu.json> <clip> [<clip> …]   (Ziel: qa_tmp/496b/work/mocap_deltas.json)
"""
import json, os, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
TARGET = os.path.join(ROOT, 'qa_tmp', '496b', 'work', 'mocap_deltas.json')
src, clips = sys.argv[1], sys.argv[2:]
raw = open(TARGET, encoding='utf-8').read()
D = json.loads(raw)
if json.dumps(D, separators=(',', ':')) != raw:
    raise SystemExit('Rundlauf der Gesamtdatei nicht exakt – Abbruch')
N = json.load(open(src, encoding='utf-8'))
for c in clips:
    if c not in N or c not in D:
        raise SystemExit(f'Clip fehlt: {c}')
    print(f"{c}: {D[c]['n']} -> {N[c]['n']} Bilder")
    D[c] = N[c]
out = json.dumps(D, separators=(',', ':'))
# Kontrolle: jeder andere Clip steht unverändert im Text
for k in D:
    if k not in clips and json.dumps(D[k], separators=(',', ':')) not in raw:
        raise SystemExit(f'Clip {k} hat sich verändert – Abbruch')
open(TARGET, 'w', encoding='utf-8').write(out)
