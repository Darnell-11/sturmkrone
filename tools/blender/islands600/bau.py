# Insel-Kit 6.0 – BAU-Familie: Bauliste, Ablauf (Stufen bauen → Farbe/AO → Roh-GLB + Maße → Vorschaubild)
import os, sys, json, math, time
import numpy as np
from kitlib import *
import bau_welle1, bau_welle2, bau_welle4, bau_welle5, bau_welle6, bau_bruecken, bau_ost, bau_kaiser
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))
OUT = os.path.join(ROOT, 'qa_tmp', '600_aaa_masterwork', 'c', 'kit')
MODELS = {**bau_welle1.MODELS, **bau_welle2.MODELS, **bau_welle4.MODELS, **bau_welle5.MODELS, **bau_welle6.MODELS, **bau_bruecken.MODELS, **bau_ost.MODELS, **bau_kaiser.MODELS}
BIG, SMALL = (14000, 4000, 900), (7000, 2200, 500)


def build(id):
    m = MODELS[id]; lods = []; k0 = None; tr = []
    for L in (0, 1, 2):
        k = Kit(id, L); t = time.time(); m['fn'](k, **m.get('kw', {})); a = finish(k); lods.append(a)
        n = sum(len(x[0]) for x in a.values()) // 3; tr.append(n)
        if L == 0: k0 = k
        if k.prof: print('PROFIL', id, sorted(k.prof.items(), key=lambda x: -x[1])[:26], flush=True)
    b = np.concatenate([x[0] for x in lods[0].values()]); lo, hi = b.min(0), b.max(0)
    bud = m.get("bud") or (BIG if m.get("big") else SMALL)
    print('BAU', id, 'Dreiecke', tr, 'Rollen', {r: len(x[0]) // 3 for r, x in lods[0].items()}, 'Kasten', [round(float(v), 2) for v in lo], [round(float(v), 2) for v in hi], '' if all(a <= b for a, b in zip(tr, bud)) else '!!! BUDGET', flush=True)
    write_glb(os.path.join(OUT, 'raw', id + '.glb'), lods)
    meta = {'id': id, 'family': 'bau', 'size': [round(float(hi[0] - lo[0]), 2), round(float(hi[2] - lo[2]), 2), round(float(hi[1]), 2)], 'min': [round(float(v), 2) for v in lo], 'max': [round(float(v), 2) for v in hi], 'tris': tr, 'big': bool(m.get('big')),
            'welle': m.get('welle', 2), 'boxes': k0.boxes, 'circles': k0.circles, 'floors': k0.floors, 'anchors': k0.anchors, 'lamps': k0.lamps}
    os.makedirs(os.path.join(OUT, 'meta'), exist_ok=True); json.dump(meta, open(os.path.join(OUT, 'meta', id + '.json'), 'w'), ensure_ascii=False)
    return lods, lo, hi, k0


def render(id, lods, lo, hi, k0, fast=False):
    import preview as pv
    m = MODELS[id]; sc = pv.setup(24 if fast else 48, not m.get('floating')); os.makedirs(os.path.join(OUT, 'prev'), exist_ok=True)
    w = float(max(hi[0] - lo[0], hi[2] - lo[2])); off = [0, 400, 800]
    for i, L in enumerate(lods):
        for r, a in L.items(): pv.add_mesh(f'{id}_{i}_{r}', a, pv.role_mat(r), off[i])
    if m.get('man', True): pv.man(float(hi[0]) + 0.9, float(hi[2]) * 0.6)
    lo2 = [float(lo[0]), max(0.0, float(lo[1])), float(lo[2])] if not m.get('floating') else [float(v) for v in lo]; hi2 = [float(v) for v in hi]
    az, el = m.get('view', (0.62, 0.22)); az2, el2 = m.get('view2', (az + 2.5, 0.35))
    with pv.gpu_slot():
        e, t = pv.fit_view(lo2, hi2, az, el, 36, 1100 / 900); pv.shot(os.path.join(OUT, 'prev', id + '_a.jpg'), e, t, 1100, 900, 36)
        for i in (1, 2):
            e2 = (e[0] + off[i], e[1], e[2]); t2 = (t[0] + off[i], t[1], t[2]); pv.shot(os.path.join(OUT, 'prev', f'{id}_l{i}.jpg'), e2, t2, 450, 368, 36)
        e, t = pv.fit_view(lo2, hi2, az2, el2, 36, 900 / 532); pv.shot(os.path.join(OUT, 'prev', id + '_b.jpg'), e, t, 900, 532, 36)
        for n, (eye, look, fov) in enumerate(m.get('shots', ())): pv.shot(os.path.join(OUT, 'prev', f'{id}_c{n}.jpg'), eye, look, 1100, 900, fov)


def main(a):
    flags = {x for x in a if x.startswith('--')}; ids = [x for x in a if not x.startswith('--')]
    if not ids or ids == ['alle']: ids = list(MODELS)
    if ids == ['welle1']: ids = [i for i in MODELS if MODELS[i].get('welle') == 1]
    if ids == ['welle2']: ids = [i for i in MODELS if MODELS[i].get('welle', 2) == 2]
    def lauf():
        for id in ids:
            t = time.time(); r = build(id)
            if '--bild' in flags: render(id, *r, fast='--schnell' in flags)
            print('  fertig', id, round(time.time() - t, 1), 's', flush=True)
    if '--bild' in flags:                                     # ein GPU-Platz für den ganzen Bilderlauf (gut 20 s je Modell)
        import preview as pv
        with pv.gpu_slot(): lauf()
    else: lauf()
