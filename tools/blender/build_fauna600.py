# Meerestiere 6.0 (Blender 5.3, headless):
#   blender --background --factory-startup --python tools/blender/build_fauna600.py -- [tier …|alle] [--bild] [--schnell] [--haut]
# Danach: node tools/fauna600/pack.mjs (verdichten: meshopt-GLB, WebP-Karten, fauna.json).
# Neues Tier: Modul tools/blender/fauna600/<name>.py mit bauen(schnell), form(o), haut(V), lage(P, fi, C, N), massstab(s), dichte(V), STUFEN, BLICKE,
# BREIT/HOCH (Vorbild delfin.py: Länge 1, Schnauze bei y = −0,5, z oben, linke Seite x ≥ 0) und optional augen(o); hier in TIERE eintragen.
# Die Bewegung rechnet das Spiel auf der Grafikkarte (src/world/fauna600.ts, render/wind.ts).
import sys, os, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, 'fauna600')); sys.dont_write_bytecode = True
import importlib, bpy, numpy as np, faunalib as L
TIERE = ['delfin', 'wal', 'fisch', 'schildkroete', 'krabbe']
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
schnell = '--schnell' in args; nur_haut = '--haut' in args; nur = [a for a in args if not a.startswith('--') and a != 'alle'] or TIERE
OUT = os.path.abspath(os.path.join(HERE, '../../qa_tmp/600_aaa_masterwork/b3/fauna')); os.makedirs(OUT, exist_ok=True)


def kopie(o):
    h = o.copy(); h.data = o.data.copy(); bpy.context.scene.collection.objects.link(h); return h


for tier in nur:
    t0 = time.time(); M = importlib.import_module(tier)
    w, h = M.BREIT, M.HOCH; ZW = os.path.join(OUT, f'{tier}_zwischen')
    if nur_haut:      # nur Farbe, Feinrelief und Rauheit neu (Form und gebackene Lage aus dem letzten vollen Lauf)
        bpy.ops.wm.open_mainfile(filepath=ZW + '.blend'); stufen = [bpy.data.objects[f'stufe{i}'] for i in range(len(M.STUFEN))]; B = dict(np.load(ZW + '.npz'))
    else:
        L.leeren(); hoch = M.bauen(schnell); print(tier, 'hoch', L.zahl(hoch), round(time.time() - t0, 1), 's', flush=True)
        halb = L.haelfte(hoch, 'halb'); stufen = []            # Spielnetze aus der glatten Form (vor den feinen Hautformen)
        for i, n in enumerate(M.STUFEN):
            st = kopie(halb) if i == 0 else kopie(stufen[-1]); L.reduzieren(st, n // 2, M.dichte if i < 2 else None); stufen.append(st)
            if i == 0 and getattr(M, 'AUTO_UV', False): L.abwickeln(st)      # Tiere mit vielen Gliedern: Lage der Karten von Blender, die gröberen Stufen erben sie
        bpy.data.objects.remove(halb)
        for s in stufen:
            if not getattr(M, 'AUTO_UV', False): L.karten(s, M.lage)
            L.spiegeln(s)
            for p in s.data.polygons: p.use_smooth = True
        L.attribut(hoch, 'ort', L.ecken(hoch) + 1.0); M.form(hoch)
        for p in hoch.data.polygons: p.use_smooth = True
        L.spiegelhaelfte_uv(stufen[0], 1.0); B = L.backen(hoch, stufen[0], (w, h), ['ort'], getattr(M, 'ABSTAND', 0.006)); L.spiegelhaelfte_uv(stufen[0], -1.0); print(tier, 'gebacken', round(time.time() - t0, 1), 's', flush=True)
        for i, s in enumerate(stufen): s.name = f'stufe{i}'
        np.savez_compressed(ZW + '.npz', **B); bpy.data.objects.remove(hoch); bpy.ops.wm.save_as_mainfile(filepath=ZW + '.blend')
    da = B['ort'][..., :3].sum(2) > 0.6; ort, da2 = L.auffuellen(B['ort'][..., :3], da); B['relief'][~da] = (0.5, 0.5, 1, 1)
    P = ort.reshape(-1, 3) - 1.0; ok = da2.ravel(); C, R, H = M.haut(P[ok])
    F = np.tile(np.array([0.1, 0.12, 0.14]), (w * h, 1)); F[ok] = C; O = np.tile(np.array([1, 0.35, 0.0]), (w * h, 1)); O[ok, 1] = R; Hk = np.zeros(w * h); Hk[ok] = H; k = np.zeros(w * h); k[ok] = M.massstab(P[ok, 1] + 0.5) if hasattr(M, 'massstab') else L.kartenmass(stufen[0], w, h)
    if hasattr(M, 'ABSTAND'): B['relief'][B['relief'][..., 2] < 0.56] = (0.5, 0.5, 1, 1)      # Strahl traf an dünnen Kanten die Gegenseite
    N = L.feinrelief(B['relief'][..., :3], Hk.reshape(h, w), k.reshape(h, w), ok.reshape(h, w)); N[~ok.reshape(h, w)] = (0.5, 0.5, 1); F = F.reshape(h, w, 3); O = O.reshape(h, w, 3); e = 14
    F[-e:, -e:] = (0.006, 0.006, 0.008); O[-e:, -e:, 1] = 0.07; N[-e:, -e:] = (0.5, 0.5, 1)
    tex = [os.path.join(OUT, f'{tier}_{q}.png') for q in ('c', 'n', 'orm')]; L.png(tex[0], F, True); L.png(tex[1], N); L.png(tex[2], O)
    if hasattr(M, 'augen'):
        for s in stufen[:2]: M.augen(s)
    print(tier, 'Dreiecke', [L.zahl(s) for s in stufen], flush=True)
    if '--bild' in args: L.bild(os.path.join(OUT, f'{tier}_bild'), stufen[0], tex, M.BLICKE)
    L.glb(os.path.join(OUT, f'{tier}.glb'), stufen, 'haut'); print(tier, 'fertig', round(time.time() - t0, 1), 's', flush=True)
