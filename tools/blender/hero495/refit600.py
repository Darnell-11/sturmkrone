# 6.0 – Oberteile NEU vom Rohmodell, lagentreu: `slim_fit` und `push_layers` rückten jede Stofflage einzeln an die Haut; am Revers des
# Waffenrocks fielen so vier bis fünf Lagen auf 2 mm zusammen und stachen durcheinander (Splitter am Halstuch, zerknitterter Riemen).
# Hier wandert eine Umgebung als Ganzes: das Maß gibt die INNERSTE Lage, alle Lagen darüber gehen denselben Weg und behalten ihren Abstand.
#   blender --background --factory-startup -t 6 --python tools/blender/hero495/refit600.py -- <teil> [sex=…] out=<ordner> [shots]
# Schreibt nie nach public/assets/characters/hero495 (geschützt): `out` ist Pflicht.
import sys
_AR = list(sys.argv); FARGS = _AR[_AR.index('--') + 1:] if '--' in _AR else []
sys.argv = [_AR[0]]
exec(open(r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/wearraw.py', encoding='utf-8').read())
OUT = next(a[4:] for a in FARGS if a.startswith('out='))
assert 'hero495/wear' not in OUT.replace('\\', '/')
os.makedirs(OUT, exist_ok=True)
PILOT = OUT; TMP = os.path.join(OUT, 'karten')
from mathutils import kdtree
# die Puppe der Rohmodelle ist nicht mehr im Spiel (git show <commit>^:public/assets/characters/vroid/base_male.glb > <out>/base_male.glb)

_src = open(r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/wearraw.py', encoding='utf-8').read()
_a = _src.index('def load_ref():'); _b = _src.index('_rig = {}')
exec(_src[_a:_b].replace("os.path.join(ROOT, 'public', 'assets', 'characters', 'vroid', 'base_male.glb')", "os.path.join(OUT, 'base_male.glb')"))


def rays(ob, B, g):
    """Je Punkt: Richtung von der Knochenachse weg, freier Abstand vor der Haut entlang dieser Richtung (negativ = im Körper), Knochen."""
    r = rig(g); P = coords(ob)
    W = rig_weights(g, P); W, _ = side_fix(g, P, W); W = group_smooth(ob, W, 3, 0.5)
    hips, neck = r['J']['J_Bip_C_Hips'], r['J']['J_Bip_C_Neck']
    U = np.zeros_like(P); ex = np.full(len(P), 9.0); bone = []
    for i, p in enumerate(P):
        b = HN[int(np.argmax(W[i]))]; bone.append(b)
        if b in TORSO or b.endswith('Head'):
            h, t = hips, neck
        else:
            if b.endswith('Middle1'):
                b = b.replace('Middle1', 'Hand')
            h, t = r['J'][b], tail_of(r, b)
        ax = t - h; u = float(np.clip(((p - h) @ ax) / max(float(ax @ ax), 1e-9), 0, 1)); a = h + ax * u
        d = p - a; ln = float(np.linalg.norm(d))
        if ln < 1e-4:
            continue
        d /= ln; U[i] = d
        hit = B.bvh_body.ray_cast(Vector(a), Vector(d), 0.35)
        if hit[0] is not None:
            ex[i] = ln - hit[3]
    return P, U, ex, bone


def settle(ob, B, g, target, k=0.4, reach=0.09, skirt=False, R=0.035, rounds=3, free=None):
    """Lagentreues Anlegen: s = gewünschter Weg der innersten Lage der Umgebung, räumlich geglättet, für alle Lagen gleich.
    `free` = Anteil je Punkt, der stehen bleibt (Rock unter der Hüfte: den legt `cone` an)."""
    r = rig(g); log = []
    neck = r['J']['J_Bip_C_Neck']; crotch = min(r['J']['J_Bip_L_UpperLeg'][2], r['J']['J_Bip_R_UpperLeg'][2])
    for it in range(rounds):
        P, U, ex, bone = rays(ob, B, g)
        _, sd, _, _, _ = classify(ob, B)
        ok = ex < 1
        kd = kdtree.KDTree(len(P))
        for i, p in enumerate(P):
            kd.insert(Vector(p), i)
        kd.balance()
        near = [[(j, d) for (_c, j, d) in kd.find_range(Vector(p), R) if ok[j] and float(U[j] @ U[i]) > 0.6] for i, p in enumerate(P)]
        low = np.array([min((ex[j] for j, _ in n), default=0.0) for n in near])
        s = np.zeros(len(P))
        for i in range(len(P)):
            if not ok[i]:
                continue
            m = low[i]
            if m < target:
                s[i] = target - m
            elif it == 0 and k < 1:
                b = bone[i]; w = 1.0
                if b.endswith('Head') or 'Hand' in b or 'Middle' in b or 'Foot' in b or 'Toe' in b or P[i][2] > neck[2] - 0.01:
                    w = 0.0
                if skirt:
                    w *= float(np.clip((P[i][2] - (crotch - 0.10)) / 0.10, 0, 1))
                o = m - target
                s[i] = -min(o, reach) * (1 - k) * float(np.clip(1 - (o - reach) / reach, 0, 1)) * w
        # weich über den Raum; ein nötiger Weg nach außen wird nie kleiner
        t = s.copy()
        for _ in range(3):
            q = np.zeros(len(P))
            for i, n in enumerate(near):
                a = 0.0; b = 0.0
                for j, d in n:
                    w = math.exp(-d * d / (2 * (R / 2) ** 2)); a += w * t[j]; b += w
                q[i] = a / b if b else t[i]
            t = np.where(s > 0, np.maximum(q, s), q)
        if free is not None:
            t = t * (1 - free)
        set_coords(ob, P + U * t[:, None])
        log.append([round(float(t.min()) * 1000, 1), round(float(t.max()) * 1000, 1), int((ex < 0).sum())])
        if t.max() < 0.0006:
            break
    return log


def refit(name, sexes):
    rec = RAWREC[name]; src = pick_src(name, rec); rep = {'name': name, 'src': src}
    rep['tex'], col = bake_raw(name)
    for g in sexes:
        t0 = time.time(); B = base(g)
        ob, gv, info = stage_a(name, rec, src); ob.name = f'R_{name}_{g}'
        info.update(stage_b(ob, src, g))
        gv = vertex_green(ob, image_array(base_color_image(ob), 2048))
        strip_mannequin(ob, gv, 0.45, grow=0); weld(ob); drop_small(ob, 50)
        info['ears'] = trim_ears(ob)
        info['settle'] = settle(ob, B, g, rec['off'], k=rec.get('slim', 1.0), skirt=bool(rec.get('coat')))
        info['face_push'] = push_faces_safe(ob, B, total=0.006); info['poke'] = clear_skin_pokes(ob, B, total=0.012)
        info['fold'] = fold_rims(ob, B)
        smooth_normals(ob, None)
        info['final'] = measure(ob, B)[0]; info['thin'] = thin_pairs(ob); info['green_faces'] = green_on_mesh(ob, col)
        info[g] = skin_and_keys(ob, g, rec)
        cov = cover_strict(ob, g, **rec.get('cover', {})); info['cover'] = int(len(cov))
        info['glb'] = export_skinned(ob, g, os.path.join(OUT, f'{name}_{g}.glb'))
        json.dump({'cover': cov.tolist(), 'tris': len(ob.data.polygons)}, open(os.path.join(OUT, f'{name}_{g}.json'), 'w'))
        info['sec'] = round(time.time() - t0, 1); rep[g] = info
        print('NEU', name, g, json.dumps(info, default=str), flush=True)
        show(ob, False)
    json.dump(rep, open(os.path.join(OUT, f'neu_{name}.json'), 'w'), indent=1, default=str)


for nm in [a for a in FARGS if a in RAWREC and 'nur' not in FARGS]:
    refit(nm, [a[4:] for a in FARGS if a.startswith('sex=')] or list(SEXES))
if 'nur' not in FARGS:
    print('REFIT FERTIG', flush=True)
