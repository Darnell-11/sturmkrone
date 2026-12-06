# Patch 4.9.5b · Block B – Kleidung DIREKT vom 1:1-Meshy-Rohmodell, je Geschlecht eigenständig (kein Männer-Netz auf die Frau biegen).
#
#   blender --background --factory-startup --python tools/blender/hero495/wearraw.py -- <teil> [sex=male|female] [stage=fit|full] [shots]
#
# Ablauf je Teil und Geschlecht (Rohmodelle: asset_archive/494b/kleidung_raw, Original-UV und Original-PBR bleiben erhalten):
#   A  Rohmodell (grüne Meshy-Puppe + Kleidung) auf die Referenz-Puppe legen, mit der es erzeugt wurde (vroid/base_male bzw. body_male):
#      grobe Lage, Armlänge, NICP der grünen Punkte auf die Puppe.
#   B  Skelett-Abbildung Puppe → Zielkörper (body_male ODER body_female): je Knochen eine affine Abbildung (Gelenk → Gelenk, Länge, Breite,
#      Tiefe aus Querschnitten), gemischt mit den Haut-Gewichten der Puppe. Danach NICP mit dichter Stütze (Haut der Puppe, auch UNTER dem
#      Stoff) auf die Zielhaut – der Stoff behält seinen Abstand zur Haut. Beide Geschlechter gehen denselben Weg vom Rohmodell aus.
#   C  Erst jetzt fällt die grüne Puppe heraus; offene Ränder werden 2,5 mm nach innen umgeschlagen, Innen- und Außenlage getrennt gehalten.
#   D  Nur wenn über dem Budget: Vereinfachen mit geschützten UV-Nähten und Rändern. Original-UV bleibt, die Original-Karten werden nur auf
#      2048² verkleinert und entgrünt (qa_tmp/c495/wear/<teil>/ → scripts/hero495-pack.mjs).
#   E  Gewichte + 18 benannte Shape Keys vom Zielkörper, Abdeck-Liste, Export (ohne Material), danach Draco (scripts/hero495-draco.mjs).
import sys
_A = list(sys.argv)
sys.argv = [_A[0]]
exec(open(r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/wear495.py', encoding='utf-8').read())
sys.argv = _A
ARGS = _A[_A.index('--') + 1:] if '--' in _A else []

import shutil
ARCH = r'C:/Users/asuns/Downloads/Stormnights/asset_archive/494b'

# Die Unterwäsche der Grundfigur ist eine dünne Schale MIT Innenlage (Flächen nach innen). Für die Abstandsmessung zählt nur die Außenlage:
# sonst gilt Stoff, der knapp UNTER der Unterwäsche liegt, als „außen“ (nächste Fläche = Innenlage) und bleibt dort – Unterwäsche sticht durch.
_base_raw = base
_hulled = {}


def single_hull(B):
    me = B.body.data
    under = {i for i, m in enumerate(me.materials) if m and 'Underwear' in m.name}
    if not under:
        return [0, 0]
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bm.normal_update()
    uf = [f for f in bm.faces if f.material_index in under]
    tree = BVHTree.FromPolygons([v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in uf])
    kill = [f for f in uf if tree.ray_cast(f.calc_center_median() + f.normal * 0.0002, f.normal, 0.012)[0] is not None]
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    bm.to_mesh(me); bm.free(); me.update()
    deps = bpy.context.evaluated_depsgraph_get(); deps.update()
    B.bvh_body = BVHTree.FromObject(B.body, deps)
    B.cb = coords(B.body)
    return [len(kill), len(uf)]


def base(gender='male'):
    B = _base_raw(gender)
    if gender not in _hulled:
        _hulled[gender] = single_hull(B)
        print('EINLAGIG', gender, _hulled[gender], flush=True)
    return B

PILOT = os.path.join(ROOT, 'qa_tmp', 'b6', 'pilot')
os.makedirs(PILOT, exist_ok=True)
RAWSUB = {'hat_dreispitz': 'huete', 'w_saebel': 'waffen', 'legs_schaerpe': 'starter_set1'}

# off = Abstand Außenlage ↔ Haut · tris = Obergrenze · band = so tief bleibt das Innenfutter hinter einem Rand erhalten (m)
# ref = Puppe des Rohmodells ('ref' = vroid/base_male, 'male' = body_male) · zr = Höhenbereich des Bildausschnitts an der Puppe
RAWREC = {
    'top_leder':       R(kind='body', off=0.005, tris=10000, band=0.035, ref='ref', cover=dict(fill=400, shut=(0.06, 0.12))),
    'legs_schaerpe':   R(kind='body', off=0.004, tris=8000, band=0.035, ref='ref', zr=(0.019, 1.16), deep=0.05, seal=True, split='cut'),
    'feet_seestiefel': R(kind='body', off=0.004, tris=5000, band=0.07, ref='auto', zr=(0.019, 0.58), feet=True, shoe=True, extra=0.03, sole=-0.008, top=0.56, tuck=True),
}
# Schritt 3A: alle übrigen Teile der bestehenden Plätze – gleiche Pipeline, schlank (Außenlage 3 – 6 mm über der Haut)
_TOP = dict(kind='body', band=0.035, ref='auto', slim=0.4, cover=dict(fill=400, shut=(0.06, 0.12)))
_LEG = dict(kind='body', band=0.035, ref='auto', slim=0.5, zr=(0.019, 1.16), deep=0.05, seal=True)
_FOOT = dict(kind='body', band=0.07, ref='auto', zr=(0.019, 0.58), feet=True, sole=-0.008)
RAWREC.update({
    'top_leinenhemd':  R(_TOP, off=0.004, tris=9000),
    'top_kette':       R(_TOP, off=0.005, tris=10000),
    'top_gehrock':     R(_TOP, off=0.005, tris=10000, coat=True, tint=(0.24, 0.16, 0.11)),
    'top_marine':      R(_TOP, off=0.005, tris=10000, coat=True),
    'top_robe':        R(_TOP, off=0.005, tris=10000, coat=True),
    'top_waffenrock':  R(_TOP, off=0.005, tris=10000, coat=True),
    'legs_kette':      R(_LEG, off=0.004, tris=8000),
    'legs_leder':      R(_LEG, off=0.004, tris=8000),
    'legs_stoffhose':  R(_LEG, off=0.004, tris=8000, web=True, split=True),   # 3B: Waden-Steg weg, Saum-Löcher zu; Abschluss B: Oberschenkel getrennt (ganze Länge per Anlegen gab Zacken an den Waden)
    'legs_beinschienen': R(_LEG, off=0.004, tris=8000),
    'feet_kettenstiefel': R(_FOOT, off=0.004, tris=5000, shoe=True, extra=0.03, top=0.40, tuck=True),   # 0,56 ließ Reste der Puppen-Beinlinge am Knie stehen
    'feet_stulpen':    R(_FOOT, off=0.004, tris=5000, shoe=True, extra=0.03, top=0.62, tuck=True),
    'feet_lederschuh': R(_FOOT, off=0.003, tris=4500, shoe=True, extra=0.02, top=0.40),
    'feet_sandale':    R(_FOOT, off=0.002, tris=4500, extra=0.012, sole=-0.004, top=0.40),
    'hands_bandagen':  R(kind='body', off=0.003, tris=4000, band=0.03, ref='auto'),
    'hands_stulpen':   R(kind='body', off=0.004, tris=4000, band=0.03, ref='auto'),
})


# geschlossene Hose (`seal`): Abdeckung der Beinhaut bis 30 cm unter dem Stoff, Blick von unten ins Hosenbein zählt nicht (siehe cover_strict)
SEAL = dict(reach=0.30, down=-0.25, fill=400, shut=(0.06, 0.15))


def raw_glb(name):
    return os.path.join(ARCH, RAWSUB.get(name, 'kleidung_raw'), name + '.glb')


def raw_tex(name):
    return os.path.join(ARCH, RAWSUB.get(name, 'kleidung_raw'), name + '_textures')


# ---------------------------------------------------------------- Referenz-Puppe und Rigs
def load_ref():
    """vroid/base_male (die grüne Puppe der Rohmodelle aus 4.9.4): Skelett + Haut von Körper und Kopf."""
    if bpy.data.objects.get('SK_Body_ref_skin'):
        return
    sc = scene()
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'public', 'assets', 'characters', 'vroid', 'base_male.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == 'ARMATURE')
    body = next(o for o in new if o.type == 'MESH' and o.name.startswith('Body'))
    face = next(o for o in new if o.type == 'MESH' and o.name.startswith('Face'))
    for o in new:
        if o.type == 'MESH' and o not in (body, face):
            bpy.data.objects.remove(o, do_unlink=True)
    arm.name = 'SK_Arm_ref'
    for ob, keep, nm in ((body, 'Body_00_SKIN', 'SK_Body_ref_skin'), (face, 'Face_00_SKIN', 'SK_Face_ref_skin')):
        mw = ob.matrix_world.copy()
        cp = ob.copy(); cp.data = ob.data.copy(); cp.name = nm
        sc.collection.objects.link(cp)
        if cp.data.shape_keys:
            cp.shape_key_clear()
        cp.parent = None; cp.modifiers.clear()
        cp.data.transform(mw); cp.matrix_world = Matrix.Identity(4)
        idx = [i for i, m in enumerate(cp.data.materials) if m and keep in m.name]
        bm = bmesh.new(); bm.from_mesh(cp.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index not in idx], context='FACES')
        bm.to_mesh(cp.data); bm.free(); cp.data.update()
        show(ob, False)
    bpy.context.view_layer.update()
    b = Base('ref')
    b.sh = abs(b.J['J_Bip_L_UpperArm'].x)
    _base['ref'] = b


_rig = {}
HN = None          # die 24 Knochen der Zielkörper (Reihenfolge der Gewichte)
SIDE = {'L': -1.0, 'R': 1.0}
CHILD = {'J_Bip_C_Hips': 'J_Bip_C_Spine', 'J_Bip_C_Spine': 'J_Bip_C_Chest', 'J_Bip_C_Chest': 'J_Bip_C_UpperChest', 'J_Bip_C_UpperChest': 'J_Bip_C_Neck',
         'J_Bip_C_Neck': 'J_Bip_C_Head'}
for _s in 'LR':
    CHILD.update({f'J_Bip_{_s}_Shoulder': f'J_Bip_{_s}_UpperArm', f'J_Bip_{_s}_UpperArm': f'J_Bip_{_s}_LowerArm', f'J_Bip_{_s}_LowerArm': f'J_Bip_{_s}_Hand',
                  f'J_Bip_{_s}_UpperLeg': f'J_Bip_{_s}_LowerLeg', f'J_Bip_{_s}_LowerLeg': f'J_Bip_{_s}_Foot', f'J_Bip_{_s}_Foot': f'J_Bip_{_s}_ToeBase'})


def rig(tag):
    """Skelett, Haut und Gewichte (auf die 24 Zielknochen zusammengefasst) von 'ref', 'male' oder 'female'."""
    global HN
    if tag in _rig:
        return _rig[tag]
    if HN is None:
        base('male'); HN = list(body_data('male')['names'])
    if tag == 'ref':
        load_ref()
        B = _base['ref']
        ob = bpy.data.objects['SK_Body_ref_skin']
        arm = bpy.data.objects['SK_Arm_ref']
        P = coords(ob)
        names = [vg.name for vg in ob.vertex_groups]
        to = []
        for nm in names:
            bn = arm.data.bones.get(nm); t = None
            while bn is not None:
                if bn.name in HN:
                    t = HN.index(bn.name); break
                bn = bn.parent
            to.append(t)
        W = np.zeros((len(P), len(HN)), np.float32)
        for v in ob.data.vertices:
            for ge in v.groups:
                if to[ge.group] is not None:
                    W[v.index, to[ge.group]] += ge.weight
        me = ob.data; me.calc_loop_triangles()
        nt = len(me.loop_triangles)
        T = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('vertices', T); T = T.reshape(nt, 3)
        face = coords(bpy.data.objects['SK_Face_ref_skin'])
    else:
        B = base(tag)
        bd = body_data(tag)
        P = bd['P']; W = bd['W'].copy(); T = bd['T']; face = np.zeros((0, 3))
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    bvh = BVHTree.FromPolygons([tuple(p) for p in P], [tuple(t) for t in T])
    J = {k: np.array(v) for k, v in B.J.items() if k in HN}
    allp = np.vstack([P, face]) if len(face) else P
    r = dict(tag=tag, B=B, P=P, W=W, T=T, bvh=bvh, J=J, face=face, top=float(allp[:, 2].max()), sole=float(P[:, 2].min()), tip=float(np.abs(P[:, 0]).max()),
             sh=abs(float(J['J_Bip_L_UpperArm'][0])))
    low = P[P[:, 2] < r['sole'] + 0.05]
    r['foot_len'] = {s: float(np.percentile(low[low[:, 0] * sg > 0.004][:, 1], 99) - np.percentile(low[low[:, 0] * sg > 0.004][:, 1], 1)) for s, sg in SIDE.items()}
    _rig[tag] = r
    return r


def tail_of(r, nm):
    J = r['J']; h = J[nm]
    if nm in CHILD:
        return J[CHILD[nm]]
    if nm.endswith('Head'):
        return h + np.array([0, 0, r['top'] - h[2]])
    if nm.endswith('Hand'):
        return np.array([np.sign(h[0]) * r['tip'], h[1], h[2]])
    return h + np.array([0, 0.07, 0])       # Zehen


def frame_of(a):
    a = a / max(np.linalg.norm(a), 1e-9)
    u0 = np.array([0.0, 1.0, 0.0]) if abs(a[0]) > 0.7 else np.array([1.0, 0.0, 0.0])
    u = u0 - a * (u0 @ a); u /= max(np.linalg.norm(u), 1e-9)
    v = np.cross(a, u)
    return np.stack([a, u, v], 1)           # Spalten: Achse, Breite, Tiefe


def extents(r, nm, F, h, L):
    """Breite und Tiefe des Körpers um einen Knochen (2.–98. Perzentil im Knochenrahmen), rein geometrisch aus Querschnitten."""
    P = r['P']
    q = (P - h) @ F
    t = q[:, 0] / max(L, 1e-6)
    if '_C_' in nm:
        m = (t > 0.0) & (t < 1.0) & (np.abs(P[:, 0]) < r['sh'] * 0.97)
    else:
        sg = SIDE[nm[6]]
        m = (t > 0.12) & (t < 0.88) & (np.hypot(q[:, 1], q[:, 2]) < 0.15) & (P[:, 0] * sg > 0.0)
    if m.sum() < 40:
        return None
    return np.array([np.percentile(q[m, 1], 98) - np.percentile(q[m, 1], 2), np.percentile(q[m, 2], 98) - np.percentile(q[m, 2], 2)])


TORSO = ('J_Bip_C_Hips', 'J_Bip_C_Spine', 'J_Bip_C_Chest', 'J_Bip_C_UpperChest', 'J_Bip_C_Neck')


def torso_profile(r, n=16, t0=-0.36, t1=1.14):
    """Rumpf-Profil zwischen Hüft- und Halsgelenk: halbe Breite, Vorder- und Rückenlinie je Höhen-Anteil t (0 = Hüftgelenk, 1 = Halsgelenk).
    Die Gelenke der Wirbelsäule liegen in den Rigs verschieden verteilt – der Rumpf wird darum als EIN Abschnitt abgebildet."""
    if 'torso' in r:
        return r['torso']
    hz = r['J']['J_Bip_C_Hips'][2]; L = r['J']['J_Bip_C_Neck'][2] - hz
    P = r['P'][np.abs(r['P'][:, 0]) < r['sh'] * 0.97]
    ts = np.linspace(t0, t1, n); dt = (t1 - t0) / (n - 1)
    hw = np.zeros(n); yf = np.zeros(n); yb = np.zeros(n)
    for i, t in enumerate(ts):
        m = np.abs((P[:, 2] - hz) / L - t) < dt * 0.8
        q = P[m]
        hw[i] = np.percentile(np.abs(q[:, 0]), 97); yf[i] = np.percentile(q[:, 1], 98.5); yb[i] = np.percentile(q[:, 1], 1.5)
    sm = lambda a: np.convolve(np.pad(a, 1, mode='edge'), [0.25, 0.5, 0.25], mode='valid')
    r['torso'] = (ts, sm(hw), sm(yf), sm(yb), hz, L)
    return r['torso']


def torso_map(rs, rd, pts):
    ts, hws, yfs, ybs, hzs, Ls = torso_profile(rs)
    _, hwd, yfd, ybd, hzd, Ld = torso_profile(rd)
    t = (pts[:, 2] - hzs) / Ls
    tc = np.clip(t, ts[0], ts[-1])
    kx = np.clip(np.interp(tc, ts, hwd / hws), 0.7, 1.6)
    ky = np.clip(np.interp(tc, ts, (yfd - ybd) / (yfs - ybs)), 0.7, 1.7)
    ycs = np.interp(tc, ts, (yfs + ybs) / 2); ycd = np.interp(tc, ts, (yfd + ybd) / 2)
    out = np.empty_like(pts)
    out[:, 0] = pts[:, 0] * kx
    out[:, 1] = ycd + (pts[:, 1] - ycs) * ky
    out[:, 2] = hzd + t * Ld
    return out


_maps = {}


def bone_maps(src, dst):
    """Je Zielknochen (h_s, M, h_t): p' = h_t + M (p − h_s); Rumpf-Knochen: None (Profil-Abbildung `torso_map`)."""
    key = (src, dst)
    if key in _maps:
        return _maps[key]
    rs, rd = rig(src), rig(dst)
    out = []; info = {}
    for nm in HN:
        if nm in TORSO:
            out.append(None); continue
        if nm.endswith('Middle1'):
            nm = nm.replace('Middle1', 'Hand')
        hs, hd = rs['J'][nm], rd['J'][nm]
        if nm.endswith('Foot') or nm.endswith('ToeBase'):
            # Fuß und Zehen gemeinsam um den Knöchel: Grundriss über die Fußlänge, Höhe über die Knöchelhöhe, Drehung um die Hochachse
            s = nm[6]
            fs, fd = rs['J'][f'J_Bip_{s}_Foot'], rd['J'][f'J_Bip_{s}_Foot']
            ts, td = rs['J'][f'J_Bip_{s}_ToeBase'], rd['J'][f'J_Bip_{s}_ToeBase']
            ya = math.atan2(td[0] - fd[0], td[1] - fd[1]) - math.atan2(ts[0] - fs[0], ts[1] - fs[1])
            kf = float(np.clip(rd['foot_len'][s] / rs['foot_len'][s], 0.8, 1.3))
            kz = float(np.clip((fd[2] - rd['sole']) / max(fs[2] - rs['sole'], 1e-4), 0.7, 1.4))
            c, s_ = math.cos(ya), math.sin(ya)
            Rz = np.array([[c, s_, 0], [-s_, c, 0], [0, 0, 1]])
            M = Rz @ np.diag([kf, kf, kz])
            out.append((fs, M, fd)); info[nm] = [round(kf, 3), round(kz, 3), round(math.degrees(ya), 1)]
            continue
        as_, ad = tail_of(rs, nm) - hs, tail_of(rd, nm) - hd
        Ls, Ld = np.linalg.norm(as_), np.linalg.norm(ad)
        Fs, Fd = frame_of(as_), frame_of(ad)
        kL = float(np.clip(Ld / max(Ls, 1e-6), 0.6, 1.6))
        k = np.array([1.0, 1.0])
        if nm.endswith('Head') or nm.endswith('Hand'):
            k = np.array([kL, kL])
        elif not nm.endswith('Shoulder'):
            es, ed = extents(rs, nm, Fs, hs, Ls), extents(rd, nm, Fd, hd, Ld)
            if es is not None and ed is not None:
                k = np.clip(ed / np.maximum(es, 1e-4), 0.75, 1.5)
        M = Fd @ np.diag([kL, k[0], k[1]]) @ Fs.T
        out.append((hs, M, hd)); info[nm] = [round(kL, 3), round(float(k[0]), 3), round(float(k[1]), 3)]
    ts, hws, yfs, ybs, _, Ls = torso_profile(rs); _, hwd, yfd, ybd, _, Ld = torso_profile(rd)
    info['torso'] = dict(kL=round(Ld / Ls, 3), kx=[round(float(v), 2) for v in hwd / hws], ky=[round(float(v), 2) for v in (yfd - ybd) / (yfs - ybs)])
    _maps[key] = (out, info)
    return _maps[key]


def rig_weights(src, pts):
    """Gewichte (24) je Punkt vom nächsten Haut-Dreieck der Quell-Puppe (Kopf-Netz der Referenz: ganz am Kopf)."""
    r = rig(src)
    W = np.zeros((len(pts), len(HN)), np.float32)
    hi = HN.index('J_Bip_C_Head')
    fb = r['B'].bvh_face if src == 'ref' else None
    for i, p in enumerate(pts):
        loc, nor, ti, d = r['bvh'].find_nearest(Vector(p))
        if fb is not None:
            f = fb.find_nearest(Vector(p))
            if f[0] is not None and (loc is None or f[3] < d):
                W[i, hi] = 1.0; continue
        if loc is None:
            continue
        t = r['T'][ti]
        bw = bary(np.array(loc), r['P'][t[0]], r['P'][t[1]], r['P'][t[2]])
        W[i] = bw @ r['W'][t]
    return W


def warp(src, dst, pts, W):
    maps, _ = bone_maps(src, dst)
    out = np.zeros_like(pts)
    wt = np.zeros(len(pts))
    for b, mp in enumerate(maps):
        w = W[:, b]
        if mp is None:
            wt += w; continue
        hs, M, hd = mp
        m = w > 1e-5
        if m.any():
            out[m] += w[m, None] * (hd + (pts[m] - hs) @ M.T)
    m = wt > 1e-5
    if m.any():
        out[m] += wt[m, None] * torso_map(rig(src), rig(dst), pts[m])
    s = W.sum(1)
    bad = s < 1e-4
    out[~bad] /= s[~bad, None]
    out[bad] = pts[bad]
    return out


LEG_PARTS = ('UpperLeg', 'LowerLeg', 'Foot', 'ToeBase')


def side_fix(src, P, W, m=0.012):
    """Bein-Gewichte nach Körperseite verteilen: die Puppe steht mit eng geschlossenen Beinen, weite Hosenbeine liegen an der Innenseite oft
    näher am ANDEREN Bein und bekämen dessen Gewichte – beim Abbilden auf die breiter stehende Grundfigur zöge es den Stoff quer durch das
    eigene Bein. Links der Mitte zählt nur das linke Bein, rechts nur das rechte, dazwischen (±`m`) ein weicher Übergang."""
    J = rig(src)['J']
    sL = 1.0 if J['J_Bip_L_UpperLeg'][0] > 0 else -1.0
    k = np.clip(0.5 + 0.5 * (P[:, 0] * sL) / m, 0.0, 1.0)
    W = W.copy(); moved = 0.0
    for part in LEG_PARTS:
        iL = HN.index(f'J_Bip_L_{part}'); iR = HN.index(f'J_Bip_R_{part}')
        tot = W[:, iL] + W[:, iR]
        moved += float(np.abs(W[:, iL] - tot * k).sum())
        W[:, iL] = tot * k; W[:, iR] = tot * (1 - k)
    return W, round(moved, 1)


def support(src, n=6000):
    r = rig(src)
    _, gi = np.unique(np.round(r['P'] / 1e-5).astype(np.int64), axis=0, return_index=True)
    pts = r['P'][np.sort(gi)]
    pts = pts[::max(1, len(pts) // n)]
    if len(r['face']):
        pts = np.vstack([pts, r['face'][::3]])
    return pts


# ---------------------------------------------------------------- A: Rohmodell auf seine Puppe
def stage_a(name, rec, src):
    B = rig(src)['B']
    ob = load_raw(raw_glb(name), f'R_{name}')
    weld(ob)
    P = coords(ob)
    gv = vertex_green(ob, image_array(base_color_image(ob), 2048)); G = gv > 0.6
    zr = rec.get('zr')
    Q, s = coarse_align(P, G, B, zrange=zr)
    if zr is None:
        Q = arm_remap(Q, G, B, sh=B.sh)
    info = {'src': src, 'scale': round(s, 4), 'green': int(G.sum()), 'verts': len(P)}
    if rec.get('feet'):
        Q, fk = foot_scale(Q, B, rec.get('extra', 0.03), rec.get('sole', -0.008))
        side = Q[:, 0] > 0
        Q, legs = leg_align(Q, B, Q[:, 2].min(), Q[:, 2].max())
        info['legs'] = legs + [round(fk, 3)]
    log = []
    Q = nicp(Q, G, B, iters=6, log=log)
    set_coords(ob, Q)
    if rec.get('feet'):
        bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
        cross = [f for f in bm.faces if len({bool(side[v.index]) for v in f.verts}) > 1]
        bmesh.ops.delete(bm, geom=cross, context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(ob.data); bm.free(); ob.data.update()
        info['cross'] = len(cross)
        gv = vertex_green(ob, image_array(base_color_image(ob), 2048)); G = gv > 0.6
        Q = coords(ob)
    info['fit_mm'] = [round(e * 1000, 1) for e in green_error(Q, G, B)]
    return ob, gv, info


def pick_src(name, rec):
    """'auto': die Puppe, auf der die grünen Punkte nach Schritt A besser liegen (neue Rohmodelle aus 4.9.5 nutzten body_male)."""
    if rec['ref'] != 'auto':
        return rec['ref']
    best = None
    for src in ('ref', 'male'):
        ob, gv, info = stage_a(name, rec, src)
        bpy.data.objects.remove(ob, do_unlink=True)
        print('PUPPE', name, src, info['fit_mm'], flush=True)
        if best is None or info['fit_mm'][0] < best[1]:
            best = (src, info['fit_mm'][0])
    return best[0]


# ---------------------------------------------------------------- B: Puppe → Zielkörper
def stage_b(ob, src, g):
    info = {}
    P = coords(ob)
    if src == g:
        return info
    Wp = rig_weights(src, P)
    Wp, info['side'] = side_fix(src, P, Wp)
    Wp = group_smooth(ob, Wp, 4, 0.5)
    Wp, _ = side_fix(src, P, Wp)
    S = support(src)
    Ws = rig_weights(src, S)
    Q = np.vstack([warp(src, g, S, Ws), warp(src, g, P, Wp)])
    G = np.zeros(len(Q), bool); G[:len(S)] = True
    B = base(g)
    e0 = green_error(Q, G, B)
    log = []
    Q = nicp(Q, G, B, iters=12, sig0=0.07, sig1=0.018, max_step=0.05, log=log)
    e1 = green_error(Q, G, B)
    set_coords(ob, Q[len(S):])
    info['warp_mm'] = [round(e * 1000, 1) for e in e0]
    info['nicp_mm'] = [round(e * 1000, 1) for e in e1]
    return info


# ---------------------------------------------------------------- Vorschau
def studio2():
    sc = scene()
    try:
        sc.render.engine = 'BLENDER_EEVEE_NEXT'
    except TypeError:
        sc.render.engine = 'BLENDER_EEVEE'
    sc.view_settings.view_transform = 'Standard'
    w = sc.world or bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (0.30, 0.31, 0.33, 1); bg.inputs[1].default_value = 1.0
    cam = bpy.data.objects.get('PV_Cam')
    if not cam:
        cam = bpy.data.objects.new('PV_Cam', bpy.data.cameras.new('PV_Cam')); sc.collection.objects.link(cam)
        cam.data.type = 'ORTHO'; cam.data.clip_start = 0.01; cam.data.clip_end = 50
        for i, (rot, e) in enumerate([((52, 0, 150), 3.2), ((62, 0, -40), 1.3), ((72, 0, 70), 0.9), ((115, 0, 0), 0.7)]):
            l = bpy.data.objects.new('PV_L%d' % i, bpy.data.lights.new('PV_L%d' % i, 'SUN')); l.data.energy = e
            l.rotation_euler = [math.radians(a) for a in rot]; sc.collection.objects.link(l)
    sc.camera = cam
    return cam


def aim2(cam, target, az_deg, el_deg, scale, dist=6.0):
    az = math.radians(az_deg); el = math.radians(el_deg)
    d = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
    cam.location = Vector(target) + d * dist
    cam.rotation_mode = 'QUATERNION'
    cam.rotation_quaternion = (-d).to_track_quat('-Z', 'Y')
    cam.data.ortho_scale = scale


def shots(ob, g, tag, views, res=560, body=True):
    """Bilder des Teils am Zielkörper: views = [(Kennung, Ziel, Azimut, Höhe, Maßstab)]."""
    sc = scene(); cam = studio2()
    keep = {ob.name, f'SK_Src_{g}'} if body else {ob.name}
    state = {}
    for o in sc.collection.all_objects:
        if o.type == 'MESH':
            state[o.name] = o.hide_render
            o.hide_render = o.name not in keep
            try:
                o.hide_set(o.name not in keep)
            except RuntimeError:
                pass
    for p in ob.data.polygons:
        p.use_smooth = True
    for m in ob.data.materials:
        if m:
            m.use_backface_culling = False
    for vid, tgt, az, el, scl in views:
        aim2(cam, tgt, az, el, scl)
        sc.render.resolution_x = res; sc.render.resolution_y = res
        sc.render.filepath = os.path.join(PILOT, f'{tag}_{vid}.png')
        bpy.ops.render.render(write_still=True)
    for o in sc.collection.all_objects:
        if o.type == 'MESH' and o.name in state:
            o.hide_render = state[o.name]


def views_for(name, g):
    r = rig(g); H = r['top'] - r['sole']
    if name.startswith('top_'):
        c = Vector((0, r['J']['J_Bip_C_Chest'][1], r['J']['J_Bip_C_Chest'][2])); s = 0.62 * H
    elif name.startswith('legs_'):
        c = Vector((0, r['J']['J_Bip_C_Hips'][1], 0.34 * H)); s = 0.74 * H
    else:
        c = Vector((0, 0, 0.16 * H)); s = 0.40 * H
    return [('v', c, 20, 6, s), ('h', c, 160, 6, s), ('s', c, 90, 4, s), ('o', c, 30, 55, s), ('u', c, 20, -50, s)]


# ---------------------------------------------------------------- Messen
def boundary_info(ob):
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    be = [e for e in bm.edges if len(e.link_faces) == 1]
    n = len(be)
    bm.free()
    return n


def measure(ob, B):
    P = coords(ob)
    me = ob.data
    N = np.empty(len(P) * 3); me.vertices.foreach_get('normal', N); N = N.reshape(-1, 3)
    sd = np.zeros(len(P)); inner = np.zeros(len(P), bool)
    for i, p in enumerate(P):
        d, loc, nor = B.signed(Vector(p))
        sd[i] = d
        if loc is not None:
            v = p - np.array(loc); ln = np.linalg.norm(v)
            out = v / ln if ln > 1e-6 else np.array(nor)
            if d < 0:
                out = -out
            inner[i] = N[i] @ out < -0.25
    me.calc_loop_triangles()
    return dict(verts=len(P), tris=len(me.loop_triangles), inside=int((sd < 0).sum()), inner=int(inner.sum()),
                sd_mm=[round(float(np.percentile(sd, q)) * 1000, 1) for q in (1, 5, 25, 50, 75, 95, 99)], open_edges=boundary_info(ob)), sd, inner


def run_fit(name, sexes, do_shots=True):
    rec = RAWREC[name]
    src = pick_src(name, rec)
    rep = {'name': name, 'src': src}
    for g in sexes:
        t0 = time.time()
        base(g)
        ob, gv, info = stage_a(name, rec, src)
        ob.name = f'R_{name}_{g}'
        info.update(stage_b(ob, src, g))
        if src != g:
            info['maps'] = bone_maps(src, g)[1]
        gv = vertex_green(ob, image_array(base_color_image(ob), 2048))
        if do_shots:
            shots(ob, g, f'fit_{name}_{g}_roh', views_for(name, g)[:2])
        strip_mannequin(ob, gv, 0.45, grow=0)
        weld(ob)
        drop_small(ob, 50)
        info['ears'] = trim_ears(ob)
        if rec.get('feet'):
            info['above'] = drop_above(ob, rec.get('top', 0.45) * (rig(g)['J']['J_Bip_L_LowerLeg'][2] / rig('male')['J']['J_Bip_L_LowerLeg'][2]))
        m, sd, inner = measure(ob, base(g))
        info['strip'] = m
        info['sec'] = round(time.time() - t0, 1)
        if do_shots:
            shots(ob, g, f'fit_{name}_{g}', views_for(name, g))
        rep[g] = info
        print('FIT', name, g, json.dumps(info, default=str), flush=True)
        bpy.data.objects.remove(ob, do_unlink=True)
    json.dump(rep, open(os.path.join(PILOT, f'fit_{name}.json'), 'w'), indent=1, default=str)
    return rep


# ---------------------------------------------------------------- C: Lagen, Ränder
def classify(ob, B):
    """Je Punkt: Abstand zur Haut (Vorzeichen), Innenlage (Normale schaut zur Haut), nächster Hautpunkt und dessen Normale."""
    P = coords(ob); me = ob.data
    N = np.empty(len(P) * 3); me.vertices.foreach_get('normal', N); N = N.reshape(-1, 3)
    sd = np.full(len(P), 9.0); inner = np.zeros(len(P), bool)
    L = np.zeros_like(P); NN = np.zeros_like(P)
    for i, p in enumerate(P):
        d, loc, nor = B.signed(Vector(p))
        if loc is None:
            continue
        sd[i] = d; L[i] = loc; NN[i] = nor
        v = p - np.array(loc); ln = np.linalg.norm(v)
        out = v / ln if ln > 1e-6 else np.array(nor)
        if d < 0:
            out = -out
        inner[i] = N[i] @ out < -0.25
    return P, sd, inner, L, NN


def push_layers(ob, B, off_out, off_in, max_push=0.05, smooth=2):
    """Wie `push_outside`, aber mit zwei Abständen: Außenlage mindestens `off_out`, Innenlage (Futter, umgeschlagene Ränder) mindestens `off_in`
    über der Haut – die Lagen fallen so nie auf dieselbe Schale (kein Flimmern Rücken an Rücken)."""
    ob.data.update()
    P, sd, inner, L, NN = classify(ob, B)
    tgt = np.where(inner, off_in, off_out)
    m = (sd < tgt) & (np.abs(sd) <= max_push)
    push = np.zeros_like(P)
    push[m] = L[m] + NN[m] * tgt[m, None] - P[m]
    push = spread_space(P, push, 0.02)
    if smooth:
        push = spread_push(ob, push, smooth)
    set_coords(ob, P + push)
    return int(m.sum())


def spread_push(ob, push, iters):
    """Schub-Feld über die Kanten ausbreiten, ohne einen nötigen Schub zu verkleinern (Nachbarn gehen mit, Falten bleiben Falten)."""
    me = ob.data
    ne = len(me.edges)
    ev = np.empty(ne * 2, dtype=np.int32); me.edges.foreach_get('vertices', ev); ev = ev.reshape(ne, 2)
    need = np.linalg.norm(push, axis=1)
    for _ in range(iters):
        acc = np.zeros_like(push); cnt = np.zeros(len(push))
        np.add.at(acc, ev[:, 0], push[ev[:, 1]]); np.add.at(cnt, ev[:, 0], 1)
        np.add.at(acc, ev[:, 1], push[ev[:, 0]]); np.add.at(cnt, ev[:, 1], 1)
        avg = acc / np.maximum(cnt, 1)[:, None]
        mix = 0.5 * push + 0.5 * avg
        keep = np.linalg.norm(mix, axis=1) >= need
        push = np.where(keep[:, None], mix, push)
    return push


def spread_space(P, push, R=0.025):
    """Schub-Feld RÄUMLICH ausbreiten (nicht nur über Kanten): liegt über einer Lage, die heraus muss, eine zweite (Hemd unter Leder, Futter unter
    Außenstoff, Riemen über dem Schaft), geht sie um denselben Betrag mit – die Lagen behalten ihre Reihenfolge, statt auf demselben Abstand
    ineinander zu fallen."""
    from mathutils import kdtree
    ln = np.linalg.norm(push, axis=1)
    idx = np.where(ln > 1e-5)[0]
    if not len(idx):
        return push
    kd = kdtree.KDTree(len(idx))
    for j, i in enumerate(idx):
        kd.insert(Vector(P[i]), j)
    kd.balance()
    out = push.copy(); k2 = 2 * (R / 2) ** 2
    for v in range(len(P)):
        acc = np.zeros(3); ws = 0.0; wm = 0.0
        for (_co, j, d) in kd.find_range(Vector(P[v]), R):
            w = math.exp(-d * d / k2)
            acc += w * push[idx[j]]; ws += w
            if w > wm:
                wm = w
        if ws > 0.0:
            a = acc / ws * wm
            if float(a @ a) > float(out[v] @ out[v]):
                out[v] = a
    return out


def radial_clear(ob, B, g, off_out, off_in, smooth=6, lim=0.30):
    """Stoff, der IN der Grundfigur liegt (die Meshy-Puppe unter weiter Kleidung ist schlanker als jede Grundfigur), radial vom Knochen weg vor die
    Haut setzen: vom nächsten Punkt der Knochenachse durch den Stoffpunkt bis zum Austritt aus der Haut, plus Abstand. Jeder Punkt behält seinen
    Winkel um das Glied – anders als beim Schub zum nächsten Hautpunkt landen Nachbarn nie auf gegenüberliegenden Seiten (Stoff quer durchs Bein)."""
    ob.data.update()
    r = rig(g)
    P, sd, inner, L, NN = classify(ob, B)
    idx = np.where((sd < 0.001) & (sd > -0.5))[0]
    if not len(idx):
        return [0, 0.0]
    W = rig_weights(g, P[idx]); W, _ = side_fix(g, P[idx], W)
    push = np.zeros_like(P)
    hips, neck = r['J']['J_Bip_C_Hips'], r['J']['J_Bip_C_Neck']
    n = 0
    for j, i in enumerate(idx):
        p = P[i]
        b = HN[int(np.argmax(W[j]))]
        if b in TORSO or b.endswith('Head'):
            h, t = hips, neck
        else:
            if b.endswith('Middle1'):
                b = b.replace('Middle1', 'Hand')
            h, t = r['J'][b], tail_of(r, b)
        ax = t - h
        u = float(np.clip(((p - h) @ ax) / max(float(ax @ ax), 1e-9), 0.0, 1.0))
        a = h + ax * u
        d = p - a; ln = float(np.linalg.norm(d))
        d = d / ln if ln > 1e-4 else np.array(NN[i])
        hit = B.bvh_body.ray_cast(Vector(a), Vector(d), lim)
        if hit[0] is None:
            continue
        tgt = hit[3] + (off_in if inner[i] else off_out)
        # Strahl läuft IM Glied entlang (Wirbelsäule → Schulter → Arm): kein radialer Fall, das regelt der Schub zum nächsten Hautpunkt
        if ln < tgt and tgt - ln <= 2.5 * abs(sd[i]) + 0.015:
            push[i] = d * (tgt - ln); n += 1
    push = spread_space(P, push)
    if smooth:
        push = spread_push(ob, push, min(smooth, 2))
    set_coords(ob, P + push)
    return [n, round(float(np.linalg.norm(push, axis=1).max()) * 1000, 1)]


def slim_fit(ob, B, g, target=0.006, k=0.5, reach=0.09, skirt=False, smooth=8):
    """4.9.5b 3A „schlank, körpernah“: Stoff, der weiter als `target` vor der Haut steht, rückt radial zur Knochenachse um (1 − k) des
    Überstands heran (höchstens `reach` Überstand zählt, darüber – Kragen, Aufschläge, Schöße – bleibt er stehen). Die Verschiebung wird über
    das Netz geglättet: Falten, Nähte und Zierrat behalten ihr Relief, Lagen behalten ihre Reihenfolge. Hals/Kopf, Hände und Füße bleiben;
    bei Mänteln (`skirt`) die Schöße unter dem Schritt."""
    ob.data.update()
    r = rig(g)
    P, sd, inner, L, NN = classify(ob, B)
    idx = np.where(sd > target)[0]
    if not len(idx):
        return [0, 0.0]
    W = rig_weights(g, P[idx]); W, _ = side_fix(g, P[idx], W)
    hips, neck = r['J']['J_Bip_C_Hips'], r['J']['J_Bip_C_Neck']
    crotch = min(r['J']['J_Bip_L_UpperLeg'][2], r['J']['J_Bip_R_UpperLeg'][2])
    push = np.zeros_like(P); n = 0
    for j, i in enumerate(idx):
        p = P[i]
        b = HN[int(np.argmax(W[j]))]
        if b.endswith('Head') or 'Hand' in b or 'Middle' in b or 'Foot' in b or 'Toe' in b or p[2] > neck[2] - 0.01:
            continue
        w_ = 1.0
        if skirt:
            w_ = float(np.clip((p[2] - (crotch - 0.10)) / 0.10, 0, 1))
            if w_ <= 0:
                continue
        if b in TORSO:
            h, t = hips, neck
        else:
            h, t = r['J'][b], tail_of(r, b)
        ax = t - h
        u = float(np.clip(((p - h) @ ax) / max(float(ax @ ax), 1e-9), 0.0, 1.0))
        a = h + ax * u
        d = p - a; ln = float(np.linalg.norm(d))
        if ln < 1e-4:
            continue
        d = d / ln
        hit = B.bvh_body.ray_cast(Vector(a), Vector(d), 0.35)
        if hit[0] is None:
            continue
        ex = ln - (hit[3] + target)
        if ex <= 0:
            continue
        # über `reach` hinaus abklingen: weit abstehende Teile (Kragen, Aufschläge) bleiben in Form
        fall = float(np.clip(1.0 - (ex - reach) / reach, 0, 1))
        push[i] = -d * min(ex, reach) * (1 - k) * fall * w_; n += 1
    push = group_smooth(ob, push, smooth, 0.5)
    set_coords(ob, P + push)
    return [n, round(float(np.linalg.norm(push, axis=1).max()) * 1000, 1), round(float(np.linalg.norm(push, axis=1).mean()) * 1000, 2)]


def push_faces_safe(ob, B, clear=0.0015, iters=3, cap=0.005, total=0.012):
    """Dreiecke, deren Mitte oder Kantenmitten näher als `clear` an der Haut liegen (Sehnen-Effekt über gewölbter Haut), an ihren Ecken entlang
    der Hautnormale herausheben – je Runde höchstens `cap`, insgesamt höchstens `total` (die alte Fassung schob Futter-Dreiecke bis 8 cm weit
    und riss Zacken aus dem Saum)."""
    me = ob.data
    P0 = coords(ob).copy()
    moved_all = 0
    samples = ((1 / 3, 1 / 3, 1 / 3), (0.5, 0.5, 0.0), (0.0, 0.5, 0.5), (0.5, 0.0, 0.5))
    for it in range(iters):
        P = coords(ob)
        me.calc_loop_triangles()
        nt = len(me.loop_triangles)
        tv = np.empty(nt * 3, dtype=np.int32); me.loop_triangles.foreach_get('vertices', tv); tv = tv.reshape(nt, 3)
        push = np.zeros_like(P); moved = 0
        for t in range(nt):
            a, b, c = P[tv[t, 0]], P[tv[t, 1]], P[tv[t, 2]]
            worst = 0.0; wn = None
            for (u, v, w) in samples:
                q = a * u + b * v + c * w
                sd, loc, nor = B.signed(Vector(q))
                if loc is None or abs(sd) > 0.02:
                    continue
                need = clear - sd
                if need > worst:
                    worst = need; wn = np.array(nor)
            if wn is not None:
                d = wn * min(worst + 0.0003, cap)
                dd = float(d @ d)
                for k in range(3):
                    i = tv[t, k]
                    if dd > float(push[i] @ push[i]):
                        push[i] = d
                moved += 1
        if not moved:
            break
        moved_all += moved
        Q = P + push
        dl = Q - P0
        ln = np.linalg.norm(dl, axis=1)
        over = ln > total
        Q[over] = P0[over] + dl[over] * (total / ln[over])[:, None]
        set_coords(ob, Q)
    return moved_all


def clear_skin_pokes(ob, B, clear=0.002, reach=0.02, rounds=4, cap=0.008, total=0.03):
    """Von der Haut aus geprüft (dichter als die Stoff-Dreiecke): liegt knapp UNTER einem Hautpunkt Stoff und darüber keiner, schaut dort Haut
    durch (grobe Dreiecke als Sehne über gewölbter Haut). Das getroffene Dreieck geht an seinen Ecken entlang der Hautnormale heraus."""
    me = ob.data
    sk = B.body.data
    nS = len(sk.vertices)
    S = np.empty(nS * 3); sk.vertices.foreach_get('co', S); S = S.reshape(nS, 3)
    SN = np.empty(nS * 3); sk.vertices.foreach_get('normal', SN); SN = SN.reshape(nS, 3)
    # nur echte Haut: die Unterwäsche der Messfigur ist eine dünne Schale MIT Innenlage (Normalen nach innen – das sähe wie ein Durchstich aus),
    # und unter Hose bzw. Oberteil blendet das Spiel sie ohnehin aus
    used = np.zeros(nS, bool)
    skin_mi = {i for i, m in enumerate(sk.materials) if not (m and 'Underwear' in m.name)}
    for pl in sk.polygons:
        if pl.material_index in skin_mi:
            for vi_ in pl.vertices:
                used[vi_] = True
    P0 = coords(ob).copy()
    log = []
    for _ in range(rounds):
        P = coords(ob)
        me.calc_loop_triangles()
        nt = len(me.loop_triangles)
        T = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('vertices', T); T = T.reshape(nt, 3)
        bvh = BVHTree.FromPolygons([tuple(q) for q in P], [tuple(t) for t in T])
        lo = P.min(0) - 0.01; hi = P.max(0) + 0.01
        push = np.zeros_like(P); n = 0
        for i in np.where(used & ((S > lo) & (S < hi)).all(1))[0]:
            p = Vector(S[i]); nv = Vector(SN[i])
            h = bvh.ray_cast(p + nv * 0.0003, -nv, reach)
            if h[0] is None:
                continue
            if bvh.ray_cast(p + nv * 0.0003, nv, 0.08)[0] is not None:
                continue                                   # darüber liegt Stoff: die Stelle ist ohnehin verdeckt
            hs = B.bvh_body.ray_cast(p - nv * 0.001, -nv, reach)
            if hs[0] is not None and hs[3] + 0.001 < h[3]:
                continue                                   # der Strahl verlässt den Körper vor dem Stoff (Hautfalte, dünne Stelle): kein Durchstich
            if B.bvh_body.ray_cast(p + nv * 0.001, nv, 0.03)[0] is not None:
                continue                                   # Falte (Achsel, Gesäß, Unterbrust): gegenüber liegt Haut, die Normale taugt hier nicht
            sdh, _loc, hn = B.signed(h[0])
            if _loc is None or sdh > 0.0005:
                continue                                   # Gegenprobe: der getroffene Stoffpunkt liegt gar nicht unter der Hülle
            d = np.array(hn) * min(clear - sdh, cap)
            dd = float(d @ d)
            for k in T[h[2]]:
                if dd > float(push[k] @ push[k]):
                    push[k] = d
            n += 1
        log.append(n)
        if not n:
            break
        Q = P + spread_space(P, push, 0.015)
        dl = Q - P0; ln = np.linalg.norm(dl, axis=1); over = ln > total
        Q[over] = P0[over] + dl[over] * (total / ln[over])[:, None]
        set_coords(ob, Q)
    return log


def fold_rims(ob, B, lip=0.0025, clear=0.0008, only=None):
    """Offene Ränder nach innen umschlagen: jede Randkante bekommt einen Streifen zur Haut hin (höchstens `lip`, bis `clear` über der Haut).
    Die UV des Streifens spiegelt die ersten Millimeter der Nachbarfläche – gleiche Farbe, keine entartete Abwicklung."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    uvl = bm.loops.layers.uv.active
    bm.verts.ensure_lookup_table(); bm.normal_update()
    bedges = [e for e in bm.edges if len(e.link_faces) == 1 and (only is None or (only[e.verts[0].index] and only[e.verts[1].index]))]
    new = {}
    for e in bedges:
        for v in e.verts:
            if v in new:
                continue
            sd, loc, nor = B.signed(v.co)
            L = min(lip, sd - clear) if loc is not None else 0.0
            if L < 0.0008:
                new[v] = None; continue
            d = loc - v.co
            d = d.normalized() if d.length > 1e-6 else -nor
            new[v] = bm.verts.new(v.co + d * L)
    made = 0
    for e in bedges:
        f = e.link_faces[0]
        l = next(l for l in f.loops if l.edge == e)
        la, lb, lc = l, l.link_loop_next, l.link_loop_prev
        a, b = la.vert, lb.vert
        a2, b2 = new.get(a), new.get(b)
        if a2 is None and b2 is None:
            continue
        verts = [b, a] + ([a2] if a2 is not None else []) + ([b2] if b2 is not None else [])
        try:
            nf = bm.faces.new(verts)
        except ValueError:
            continue
        nf.smooth = True; nf.material_index = f.material_index
        uva, uvb, uvc = la[uvl].uv.copy(), lb[uvl].uv.copy(), lc[uvl].uv.copy()
        cco = lc.vert.co

        def inset(uv, co):
            k = min(0.5, lip / max((cco - co).length, 1e-5))
            return uv + (uvc - uv) * k
        for nl in nf.loops:
            if nl.vert is a:
                nl[uvl].uv = uva
            elif nl.vert is b:
                nl[uvl].uv = uvb
            elif nl.vert is a2:
                nl[uvl].uv = inset(uva, a.co)
            else:
                nl[uvl].uv = inset(uvb, b.co)
        made += 1
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bm.to_mesh(me); bm.free(); me.update()
    return [len(bedges), made]


def protect_mask(ob):
    """(Rand, UV-Naht) je Eckpunkt (nach `weld`): dort setzt das Vereinfachen zuletzt an (keine ausgefransten Säume, keine verzogenen Nähte)."""
    me = ob.data
    uv, vi = loop_data(ob)
    nv = len(me.vertices)
    key = np.round(uv * 16384).astype(np.int64)
    lo = np.full((nv, 2), np.iinfo(np.int64).max); hi = np.full((nv, 2), np.iinfo(np.int64).min)
    np.minimum.at(lo, vi, key); np.maximum.at(hi, vi, key)
    seam = ((hi - lo) > 2).any(1)
    bm = bmesh.new(); bm.from_mesh(me)
    bnd = np.zeros(nv, bool)
    for e in bm.edges:
        if len(e.link_faces) != 2:
            bnd[e.verts[0].index] = True; bnd[e.verts[1].index] = True
    bm.free()
    return bnd, seam & ~bnd


def decimate_protected(ob, tris, seam_w=0.6, factor=2.0):
    """Auf `tris` Dreiecke vereinfachen. Ränder sind voll geschützt, UV-Nähte abgestuft (`seam_w`): bei vollem Naht-Schutz blieb für die
    Flächen dazwischen fast nichts übrig (Stiefelschaft wie zerknittert). Die Richtung der Gewichts-Gruppe wird ausprobiert (die Fassung, die
    Ränder besser erhält als Flächen, gewinnt), das Verhältnis nachgeführt, bis die Zielzahl erreicht ist."""
    me = ob.data
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    if n <= tris:
        return dict(tris=n, cut=False)
    bnd, seam = protect_mask(ob)
    free = ~(bnd | seam)
    P0 = coords(ob)
    keyof = lambda A: {tuple(k) for k in np.round(A / 1e-6).astype(np.int64)}
    kb, kf = keyof(P0[bnd]), keyof(P0[free])
    wts = np.ones(len(P0)); wts[seam] = 1.0 - seam_w; wts[bnd] = 0.0

    def run(ratio, inv):
        vg = ob.vertex_groups.new(name='sk_keep')
        for val in np.unique(wts):
            vg.add([int(i) for i in np.where(wts == val)[0]], float(val), 'REPLACE')
        mod = ob.modifiers.new('sk_dec', 'DECIMATE')
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        mod.vertex_group = vg.name
        mod.invert_vertex_group = inv
        mod.vertex_group_factor = factor
        deps = bpy.context.evaluated_depsgraph_get()
        new = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
        ob.modifiers.remove(mod); ob.vertex_groups.remove(vg)
        return new

    def score(new):
        Q = np.empty(len(new.vertices) * 3); new.vertices.foreach_get('co', Q)
        ks = keyof(Q.reshape(-1, 3))
        fb = len(ks & kb) / max(len(kb), 1); ff = len(ks & kf) / max(len(kf), 1)
        return fb - ff, round(fb, 3), round(ff, 3)

    ratio = tris / n
    cand = []
    for inv in (False, True):
        m_ = run(ratio, inv); cand.append((score(m_), inv, m_))
    cand.sort(key=lambda c: c[0][0], reverse=True)
    (sc, inv, best) = cand[0]
    bpy.data.meshes.remove(cand[1][2])
    for _ in range(4):
        best.calc_loop_triangles()
        got = len(best.loop_triangles)
        if got <= tris * 1.015:
            break
        ratio *= tris / got * 0.985
        bpy.data.meshes.remove(best)
        best = run(ratio, inv); sc = score(best)
    old = ob.data
    ob.data = best
    bpy.data.meshes.remove(old)
    ob.vertex_groups.clear()
    ob.data.calc_loop_triangles()
    return dict(tris=len(ob.data.loop_triangles), cut=True, rand=int(bnd.sum()), naht=int(seam.sum()), erhalten=[sc[1], sc[2]], invert=inv, ratio=round(ratio, 4))


def trim_ears(ob, rounds=3):
    """Zacken am Rand: Dreiecke, die nur noch an EINER Kante hängen (zwei Randkanten), fallen weg – Reste der Puppe an Schaft- und Ärmelrändern
    standen sonst als Stacheln über den Rand."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    total = 0
    for _ in range(rounds):
        kill = [f for f in bm.faces if sum(1 for e in f.edges if len(e.link_faces) == 1) >= 2]
        if not kill:
            break
        bmesh.ops.delete(bm, geom=kill, context='FACES'); total += len(kill)
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(me); bm.free(); me.update()
    return total


def thin_pairs(ob, thick=0.0012):
    """Flächen, hinter denen näher als `thick` eine Gegenfläche liegt (Rücken an Rücken: Flimmer-Gefahr)."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bm.normal_update()
    tree = BVHTree.FromBMesh(bm)
    c = 0
    for f in bm.faces:
        n = f.normal
        if n.length < 0.5:
            continue
        loc, nor, j, dist = tree.ray_cast(f.calc_center_median() - n * 0.0002, -n, thick)
        if loc is not None and j != f.index and nor.dot(n) < -0.5:
            c += 1
    nf = len(bm.faces)
    bm.free()
    return [c, nf]


# ---------------------------------------------------------------- E: Abdeckung (streng: keine Löcher)
_RING8 = [(math.cos(k * math.pi / 4 + 0.2), math.sin(k * math.pi / 4 + 0.2)) for k in range(8)]


def cover_strict(ob, g, reach=0.07, erode=2, rays=10, tight=0.022, down=None, mesh=None, fill=0, shut=None):
    """Körper-Eckpunkte, die das Teil sicher verdeckt: der Strahl entlang der Hautnormale trifft das Teil innerhalb `reach`, UND kein Strahl der
    Halbkugel über der Haut entkommt ins Freie (jeder trifft das Teil oder den Körper selbst). Unter abstehenden Schulterstücken oder offenen
    Schößen bleibt die Haut also stehen. Danach `erode` Ringe eingerückt (Ränder bleiben auch in Bewegung geschlossen).
    `down` (geschlossene Hosen, `seal` im Eintrag): Strahlen, die steiler als diese z-Komponente nach unten laufen, zählen nicht als Flucht – in
    ein weites Hosenbein schaut von unten niemand hinein, die Beinhaut darunter fällt ganz weg (sonst sticht sie an den Enden der Körper-Regler
    durch den Stoff). `fill`: eingeschlossene Haut-Inseln bis zu dieser Größe (Eckpunkte), die ganz im Höhenbereich des Teils liegen, fallen
    mit weg (Gesäßfalte, Hüftseite: einzelne Strahlen fanden dort einen Ausweg, an den Regler-Enden stach die Insel durch).
    Geschlossene Rumpfteile (Lederwams, `cover` im Eintrag) nutzen `fill` + `shut` genauso: der Hautstreifen am Rand der Unterwäsche (Unterbrust)
    blieb stehen und stach mit seinem dunklen Rand als Strich durch das Leder, an den Regler-Enden als Hautfleck im Ausschnitt.
    `shut` = (unten, oben) in Metern: zwischen Saum + unten und Oberkante − oben gilt das Teil als rundum geschlossen – jede Haut, die
    waagrecht rundum Stoff oder Körper sieht, fällt weg (der Oberschenkel-Ring unter der Unterwäsche blieb sonst stehen und stach an den
    Hüft-/Gewichts-Enden der Regler durch).
    `mesh` = (Punkte, Dreiecke) statt `ob` (Neuberechnung aus der fertigen Datei, `recover.py`)."""
    bd = body_data(g)
    if mesh is not None:
        Pg, T = mesh
    else:
        me = ob.data
        me.calc_loop_triangles()
        Pg = coords(ob)
        nt = len(me.loop_triangles)
        T = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('vertices', T); T = T.reshape(nt, 3)
    bvh = BVHTree.FromPolygons([tuple(p) for p in Pg], [tuple(t) for t in T])
    P = bd['P']; N = bd['N']
    dirs = _hemi_dirs(rays)
    lo = Pg.min(0) - 0.03; hi = Pg.max(0) + 0.03
    hit = np.zeros(len(P), bool)
    for i in np.where(((P > lo) & (P < hi)).all(1))[0]:
        n = Vector(N[i]); p = Vector(P[i])
        if shut is not None and lo[2] + 0.03 + shut[0] < P[i, 2] < hi[2] - 0.03 - shut[1]:
            # geschlossenes Rohr: rundum (8 waagrechte Strahlen) Stoff oder der eigene Körper, mindestens einmal Stoff – kein Blick von außen.
            # Die Hautnormale taugt hier nicht (im Schritt zeigt sie nach unten ins Hosenbein und trifft nichts).
            o8 = p + n * 0.0006
            ring = True; cloth = False
            for (x8, y8) in _RING8:
                v8 = Vector((x8, y8, 0.0))
                if bvh.ray_cast(o8, v8, 0.6)[0] is not None:
                    cloth = True
                elif bd['bvh'].ray_cast(o8, v8, 0.6)[0] is None:
                    ring = False; break
            if ring and cloth:
                hit[i] = True; continue
        h = bvh.ray_cast(p - n * 0.003, n, reach + 0.003)
        if h[0] is None:
            continue
        if h[3] - 0.003 <= tight:
            hit[i] = True; continue          # eng anliegend: sicher verdeckt (Ränder regelt das Einrücken)
        t = n.orthogonal().normalized(); b = n.cross(t)
        o = p + n * 0.0006
        ok = True
        for (x, y, z) in dirs:
            v = t * x + b * y + n * z
            if down is not None and v.z < down:
                continue
            if bvh.ray_cast(o, v, 0.6)[0] is None and bd['bvh'].ray_cast(o, v, 0.6)[0] is None:
                ok = False; break
        hit[i] = ok
    _, gi, inv = np.unique(np.round(P / 1e-5).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel(); nG = int(inv.max()) + 1
    hg = np.ones(nG, bool); np.logical_and.at(hg, inv, hit)
    E = np.unique(np.sort(inv[np.vstack([bd['T'][:, [0, 1]], bd['T'][:, [1, 2]], bd['T'][:, [2, 0]]])], 1), axis=0)
    E = E[E[:, 0] != E[:, 1]]
    if fill:
        # Inseln unverdeckter Haut: Zusammenhang über Kanten zwischen zwei unverdeckten Eckpunkten (Union-Find)
        par = np.arange(nG)
        def find(x):
            while par[x] != x:
                par[x] = par[par[x]]; x = par[x]
            return x
        for e0, e1 in E[~hg[E[:, 0]] & ~hg[E[:, 1]]]:
            r0, r1 = find(int(e0)), find(int(e1))
            if r0 != r1:
                par[r0] = r1
        free = np.nonzero(~hg)[0]
        roots = np.array([find(int(x)) for x in free])
        zg = P[gi][:, 2]
        filled = 0
        for r in np.unique(roots):
            mem = free[roots == r]
            if len(mem) <= fill and zg[mem].min() > lo[2] + 0.05 and zg[mem].max() < hi[2] - 0.02:
                hg[mem] = True; filled += len(mem)
        print('    Inseln gefüllt:', filled, flush=True)
    for _ in range(erode):
        ok = hg.copy()
        bad0 = ~hg[E[:, 0]]; bad1 = ~hg[E[:, 1]]
        ok[E[bad1, 0]] = False; ok[E[bad0, 1]] = False
        hg = ok
    return np.nonzero(hg[inv])[0]


# ---------------------------------------------------------------- D: Original-Karten (Original-UV), nur verkleinert und entgrünt
def green_px(col):
    r, g, b = col[..., 0], col[..., 1], col[..., 2]
    return (green_mask_image(col) > 0.5) | ((g > r * 1.2) & (g > b * 1.1) & (g - np.minimum(r, b) > 0.08))


def bake_raw(name, size=2048, tint=None, src=None):
    """Original-PBR des Rohmodells in der Original-Abwicklung: auf `size` verkleinert, grüne Puppen-Bildpunkte aus den Nachbarn des Stoffs
    gefüllt (0 Grün an den Schnittkanten), Rauheit gegen Plastik-Glanz begrenzt. `tint(col, metal)` färbt um (Hut)."""
    raw = raw_tex(name)
    nrm = load_map(os.path.join(raw, 'normal.png'), size)[..., :3].copy()
    rough = load_map(os.path.join(raw, 'roughness.png'), size)[..., 0].copy()
    metal = load_map(os.path.join(raw, 'metallic.png'), size)[..., 0].copy()
    pre = {}
    if tint is not None and src:
        # Umfärben in der vollen Original-Auflösung (jeder Faden behält sein Helligkeits-Verhältnis), erst danach verkleinern
        c4 = load_map(os.path.join(raw, 'base_color.png'), src)[..., :3].copy()
        k = src // size
        c4, pre = tint(c4, np.repeat(np.repeat(metal, k, 0), k, 1))
        col = c4.reshape(size, k, size, k, 3).mean((1, 3)).astype(np.float32)
        del c4
        tint = None
    else:
        col = load_map(os.path.join(raw, 'base_color.png'), size)[..., :3].copy()
    gm = grow(green_px(col), 3)
    stats = {'green_px': int(gm.sum())}
    if pre:
        stats['tint'] = pre
    if gm.any():
        all4 = np.dstack([col, nrm, rough[..., None], metal[..., None]])
        all4, ok = dilate(all4, ~gm, iters=40)
        rest = ~ok
        if rest.any():
            all4[rest] = all4[~gm].mean(0)
        col = all4[..., 0:3]; nrm = all4[..., 3:6]; rough = all4[..., 6]; metal = all4[..., 7]
    stats['green_after'] = int(green_px(col).sum())
    if tint is not None:
        col, stats['tint'] = tint(col, metal)
    met = metal > 0.5
    rough = np.where(met, np.clip(rough, 0.22, 0.6), np.clip(rough, 0.5, 1.0))
    orm = np.dstack([np.ones_like(rough), rough, metal])
    out = os.path.join(TMP, name)
    os.makedirs(out, exist_ok=True)
    a1 = np.ones(col.shape[:2] + (1,), np.float32)
    save_map(np.dstack([col, a1]), os.path.join(out, f'{name}_col.png'))
    save_map(np.dstack([nrm, a1]), os.path.join(out, f'{name}_nrm.png'))
    save_map(np.dstack([orm, a1]), os.path.join(out, f'{name}_orm.png'))
    stats['metal'] = round(float(met.mean()), 3)
    return stats, col


def green_on_mesh(ob, col):
    """Kontrolle: Anteil grüner Proben auf den Flächen des fertigen Teils in der fertigen Farbkarte (Soll 0)."""
    fg = face_green(ob, arr=np.dstack([col, np.ones(col.shape[:2] + (1,), np.float32)]))
    return int((fg > 0).sum())


def preview_material(ob, name):
    """Vorschau mit den fertigen Karten (wie im Spiel), Rückseiten sichtbar."""
    m = bpy.data.materials.new('PV_' + name); m.use_nodes = True
    nt = m.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')

    def T(suffix, cs):
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(os.path.join(TMP, name, f'{name}_{suffix}.png'), check_existing=True)
        n.image.colorspace_settings.name = cs
        return n
    c = T('col', 'sRGB'); nt.links.new(c.outputs['Color'], bs.inputs['Base Color'])
    o = T('orm', 'Non-Color')
    sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(o.outputs['Color'], sp.inputs[0])
    nt.links.new(sp.outputs[1], bs.inputs['Roughness']); nt.links.new(sp.outputs[2], bs.inputs['Metallic'])
    n = T('nrm', 'Non-Color')
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(n.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    ob.data.materials.clear(); ob.data.materials.append(m)
    return m


def hide_roles(name):
    return [n for n, pre in (('Underwear_Bottoms', 'legs_'), ('Underwear_Tops', 'top_')) if name.startswith(pre)]


def culled_body(g, cover, tag, hide=()):
    """Körper wie im Spiel: Dreiecke, deren drei Ecken verdeckt sind, fallen weg; Unterwäsche unter Hose/Oberteil blendet das Spiel ganz aus."""
    src = bpy.data.objects[f'SK_Src_{g}']
    cp = src.copy(); cp.data = src.data.copy(); cp.name = f'PVB_{tag}'
    scene().collection.objects.link(cp)
    if cp.data.shape_keys:
        cp.shape_key_clear()
    cov = set(int(i) for i in cover)
    bm = bmesh.new(); bm.from_mesh(cp.data); bm.faces.ensure_lookup_table()
    hmi = {i for i, m in enumerate(cp.data.materials) if m and any(h in m.name for h in hide)}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in hmi or all(v.index in cov for v in f.verts)], context='FACES_ONLY')
    bm.to_mesh(cp.data); bm.free(); cp.data.update()
    return cp


def shots2(obs, tag, views, res=560, cull=False):
    sc = scene(); cam = studio2()
    keep = {o.name for o in obs}
    state = {}
    for o in sc.collection.all_objects:
        if o.type == 'MESH':
            state[o.name] = o.hide_render
            o.hide_render = o.name not in keep
    for o in obs:
        for m in o.data.materials:
            if m:
                m.use_backface_culling = cull
    for vid, tgt, az, el, scl in views:
        aim2(cam, tgt, az, el, scl)
        sc.render.resolution_x = res; sc.render.resolution_y = res
        sc.render.filepath = os.path.join(PILOT, f'{tag}_{vid}.png')
        bpy.ops.render.render(write_still=True)
    for o in sc.collection.all_objects:
        if o.type == 'MESH' and o.name in state:
            o.hide_render = state[o.name]


def tint_weathered(tgt):
    """Helles, ungesättigtes Tuch (Weiß/Elfenbein) → Zielton; jeder Faden behält sein Helligkeits-Verhältnis, Farbiges und Metall bleiben."""
    def f(col, metal):
        lum = col @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        mx = col.max(-1); mn = col.min(-1)
        sat = (mx - mn) / np.maximum(mx, 1e-4)
        w = np.clip((0.34 - sat) / 0.16, 0, 1) * np.clip((lum - 0.16) / 0.14, 0, 1) * (metal < 0.5)
        core = w > 0.9
        med = float(np.median(lum[core][::7])) if core.any() else 0.8
        ratio = np.clip(lum / max(med, 1e-3), 0.35, 1.6)
        out = col * (1 - w[..., None]) + (np.array(tgt, np.float32)[None, None, :] * ratio[..., None]) * w[..., None]
        return out.astype(np.float32), {'px': int(core.sum()), 'median_lum': round(med, 3), 'ziel': list(tgt)}
    return f


def leg_web(ob, g, k=1.12, margin=0.012):
    """Meshy-Verklebung zwischen den Hosenbeinen (Waden-Steg) entfernen: unter dem Knie gehört jeder Punkt zum näheren Bein (waagrechter
    Abstand zur Achse Knie → Fuß). Je 2-cm-Höhe und Bein ist der Rohr-Radius das 60-%-Quantil dieser Abstände; was auf der Innenseite (zum
    anderen Bein hin) weiter als `k` × Radius + `margin` hinausragt, ist Steg. Flächen mit zwei Steg-Ecken oder mit Ecken an beiden Beinen fallen."""
    J = rig(g)['J']
    P = coords(ob)
    kn = {s: np.array(J[f'J_Bip_{s}_LowerLeg'], float) for s in 'LR'}
    ft = {s: np.array(J[f'J_Bip_{s}_Foot'], float) for s in 'LR'}
    zk = 0.5 * (kn['L'][2] + kn['R'][2]) + 0.04
    za = min(ft['L'][2], ft['R'][2]) - 0.06
    low = (P[:, 2] < zk) & (P[:, 2] > za)

    def ax(s):
        t = np.clip((P[:, 2] - ft[s][2]) / (kn[s][2] - ft[s][2]), -0.5, 1.5)[:, None]
        return ft[s][None, :2] + t * (kn[s][None, :2] - ft[s][None, :2])
    aL, aR = ax('L'), ax('R')
    dL = np.hypot(*(P[:, :2] - aL).T); dR = np.hypot(*(P[:, :2] - aR).T)
    side = np.where(dL <= dR, 0, 1)
    d = np.minimum(dL, dR)
    own = np.where(side[:, None] == 0, aL, aR); oth = np.where(side[:, None] == 0, aR, aL)
    inner = ((P[:, :2] - own) * (oth - own)).sum(1) > 0
    bi = np.clip(((P[:, 2] - za) / 0.02).astype(int), 0, 200)
    r = np.zeros(len(P))
    for s_ in (0, 1):
        for b_ in np.unique(bi[low & (side == s_)]):
            m = low & (side == s_) & (bi == b_)
            r[m] = np.percentile(d[m], 60)
    web = low & inner & (d > k * r + margin)
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
    kill = []
    for f in bm.faces:
        ix = [v.index for v in f.verts]
        if any(web[i] for i in ix) or (all(low[i] for i in ix) and len({side[i] for i in ix}) > 1):
            kill.append(f)
    # Zacken, die knapp unter der Schwelle stehen blieben, radial auf das Rohr legen (Topologie bleibt, kein neues Loch)
    lay = low & inner & ~web & (d > 1.04 * r + 0.004)
    tgt = 1.04 * r + 0.004
    for v in bm.verts:
        i = v.index
        if lay[i]:
            o = own[i]; dx, dy = P[i, 0] - o[0], P[i, 1] - o[1]; f_ = tgt[i] / max(d[i], 1e-6)
            v.co.x = o[0] + dx * f_; v.co.y = o[1] + dy * f_
    # Rüschen der Innennaht glätten (nur Innenseite unter dem Knie, Steg-Punkte ausgenommen), danach wieder höchstens aufs Rohr
    bm.verts.ensure_lookup_table()
    dead = {v.index for f in kill for v in f.verts}
    sm = [bm.verts[i] for i in np.nonzero(low & inner & ~web & (d > 0.85 * r))[0]
          if i not in dead and not any(len(e.link_faces) < 2 for e in bm.verts[i].link_edges)]
    for _ in range(4):
        bmesh.ops.smooth_vert(bm, verts=sm, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for v in sm:
        i = v.index; o = own[i]; dx, dy = v.co.x - o[0], v.co.y - o[1]; dd = (dx * dx + dy * dy) ** 0.5
        if dd > tgt[i]:
            f_ = tgt[i] / dd; v.co.x = o[0] + dx * f_; v.co.y = o[1] + dy * f_
    oid = bm.verts.layers.int.new('oid')
    for v in bm.verts:
        v[oid] = v.index
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    # neue Schnittkante unter dem Knie entlang der Kante glätten (Zacken weg), danach höchstens aufs Rohr
    cut = {}
    for e in bm.edges:
        if len(e.link_faces) == 1 and all(low[v[oid]] and inner[v[oid]] for v in e.verts):
            a, b = e.verts
            cut.setdefault(a, []).append(b); cut.setdefault(b, []).append(a)
    kante = 0
    for _ in range(6):
        nxt = {}
        for v, nb in cut.items():
            if len(nb) == 2:
                m = (nb[0].co + nb[1].co) * 0.5
                nxt[v] = v.co * 0.4 + m * 0.6
        for v, c in nxt.items():
            i = v[oid]; o = own[i]; dx, dy = c.x - o[0], c.y - o[1]; dd = (dx * dx + dy * dy) ** 0.5
            if dd > tgt[i]:
                f_ = tgt[i] / dd; c.x = o[0] + dx * f_; c.y = o[1] + dy * f_
            v.co = c
        kante = len(nxt)
    bm.verts.layers.int.remove(oid)
    bm.to_mesh(ob.data); bm.free(); ob.data.update()
    return {'kante': kante, 'steg_punkte': int(web.sum()), 'flaechen': len(kill), 'angelegt': int(lay.sum()), 'geglaettet': len(sm), 'knie_z': round(float(zk), 3)}


def thigh_split(ob, B, g, drop=0.010, far=0.011, full=False):
    """Abschluss Block B: zusammengewachsene Hosenbeine ÜBER dem Knie trennen (Meshy verklebt die Innenseiten der Oberschenkel zu einer
    Stoffbrücke – im Fit-Studio ohne Löschen nicht behebbar). Unter dem Schritt gehört jeder Punkt zum näheren Bein (waagrechter Abstand zur
    Achse Hüfte → Knie → Fuß). Steg = Flächen mit Ecken an beiden Beinen oder Innenseiten-Ecken im Spalt (über 30 % des Wegs zum anderen
    Bein), die weiter als `far` über der Haut stehen. Die Steg-Flächen fallen; den Schlitz, der dabei innen am Schenkel bleibt, schließt das
    Futter (`fix495.lining`: Haut + 3 mm mit dem Stoff der Hose, gleiches Programm) – die doppellagigen Meshy-Ränder lassen sich nicht
    sauber zunähen."""
    J = rig(g)['J']
    P = coords(ob)
    hip = {s: np.array(J[f'J_Bip_{s}_UpperLeg'], float) for s in 'LR'}
    kn = {s: np.array(J[f'J_Bip_{s}_LowerLeg'], float) for s in 'LR'}
    ft = {s: np.array(J[f'J_Bip_{s}_Foot'], float) for s in 'LR'}
    zk = 0.5 * (kn['L'][2] + kn['R'][2])
    zlo = zk - 0.06                              # unten: knapp unter dem Knie (Waden: leg_web; Säume bleiben unberührt)
    if full:
        zlo = min(ft['L'][2], ft['R'][2]) - 0.06   # ganze Beinlänge bis unter den Saum
    cb = B.cb
    mid = (np.abs(cb[:, 0]) < 0.015) & (cb[:, 2] > zk)
    crotch = float(cb[mid, 2].min())

    def axis(s):
        z = P[:, 2]
        t1 = np.clip((z - kn[s][2]) / (hip[s][2] - kn[s][2]), 0, 1)[:, None]
        t2 = np.clip((z - ft[s][2]) / (kn[s][2] - ft[s][2]), 0, 1)[:, None]
        up = kn[s][None, :2] + t1 * (hip[s][None, :2] - kn[s][None, :2])
        lo = ft[s][None, :2] + t2 * (kn[s][None, :2] - ft[s][None, :2])
        return np.where((z >= kn[s][2])[:, None], up, lo)
    aL, aR = axis('L'), axis('R')
    dL = np.hypot(*(P[:, :2] - aL).T); dR = np.hypot(*(P[:, :2] - aR).T)
    side = np.where(dL <= dR, 0, 1)
    own = np.where(side[:, None] == 0, aL, aR); oth = np.where(side[:, None] == 0, aR, aL)
    u = oth - own; ul = np.maximum(np.hypot(*u.T), 1e-6)
    tpos = ((P[:, :2] - own) * u).sum(1) / (ul * ul)
    zone = (P[:, 2] < crotch - drop) & (P[:, 2] > zlo)
    sd = np.zeros(len(P))
    gap = zone & (tpos > 0.3)
    for i in np.nonzero(gap)[0]:
        sd[i] = B.signed(Vector(P[i]))[0]
    web = gap & (sd > far)
    web |= gap & (tpos > 0.45)              # Mitte des Spalts: auch hautnahe Punkte gehören zu einem Bein (weite Hosen)
    # Steg-Punkte nicht löschen, sondern waagrecht auf die Innenseite des EIGENEN Schenkels legen (Haut + 4 mm): so bleibt der Stoff
    # erhalten und nur die Flächen quer zwischen beiden Beinen fallen. Hautradius je Richtung = äußerster Hautpunkt des Beins in ±1,2 cm
    # Höhe und ±12° um die Richtung des Punkts.
    zb = (cb[:, 2] < crotch + 0.01) & (cb[:, 2] > zlo - 0.02)
    sk = cb[zb]
    def axis_xy(s, z):
        t1 = np.clip((z - kn[s][2]) / (hip[s][2] - kn[s][2]), 0, 1)[:, None]
        t2 = np.clip((z - ft[s][2]) / (kn[s][2] - ft[s][2]), 0, 1)[:, None]
        up = kn[s][None, :2] + t1 * (hip[s][None, :2] - kn[s][None, :2])
        lo = ft[s][None, :2] + t2 * (kn[s][None, :2] - ft[s][None, :2])
        return np.where((z >= kn[s][2])[:, None], up, lo)
    sa = {s: axis_xy(s, sk[:, 2]) for s in 'LR'}
    sdl = np.hypot(*(sk[:, :2] - sa['L']).T); sdr = np.hypot(*(sk[:, :2] - sa['R']).T)
    sside = np.where(sdl <= sdr, 0, 1)
    snapped = 0
    why = {'kein_m': 0, 'kein_near': 0, 'innen': 0, 'web0': int(web.sum()), 'gap': int(gap.sum())}
    # Rohr-Radius je Bein und Höhe aus der AUSSENseite des Stoffs (weite Hosen wie die Schärpe bleiben weit): Median der Abstände zur Achse
    # aller Punkte desselben Beins in ±1,5 cm Höhe, deren Richtung vom anderen Bein weg zeigt
    dl_all = np.where(side == 0, dL, dR)
    cosu = ((P[:, :2] - own) * u).sum(1) / np.maximum(dl_all * ul, 1e-9)
    outer = cosu < 0
    for i in np.nonzero(web)[0]:
        s = 'LR'[side[i]]
        m = (sside == side[i]) & (np.abs(sk[:, 2] - P[i, 2]) < 0.012)
        if not m.any():
            why['kein_m'] += 1
            continue
        ax = own[i]
        d = P[i, :2] - ax; dl = np.hypot(*d)
        if dl < 1e-5:
            continue
        d /= dl
        q = sk[m, :2] - sa[s][m]
        r = np.hypot(*q.T)
        cosang = (q @ d) / np.maximum(r, 1e-6)
        near = cosang > math.cos(math.radians(12))
        if not near.any():
            why['kein_near'] += 1
            continue
        rskin = float(r[near].max()) + 0.004
        mo = outer & (side == side[i]) & (np.abs(P[:, 2] - P[i, 2]) < 0.015)
        tube = float(np.median(dl_all[mo])) if mo.sum() >= 4 else rskin
        # nicht über die Mittelebene zwischen beiden Achsen hinaus (3 mm Luft)
        cu_ = float(d @ (u[i] / ul[i]))
        half = 0.5 * ul[i]
        lim_mid = (half / cu_ - 0.003) if cu_ > 1e-3 else np.inf
        rs = max(rskin, min(tube, lim_mid))
        web[i] = False                       # liegt jetzt (oder schon vorher) am eigenen Bein
        if rs < dl:
            P[i, :2] = ax + d * rs
            snapped += 1
        else:
            why['innen'] += 1
    if snapped:
        for v in ob.data.vertices:
            v.co = Vector(P[v.index])
        ob.data.update()
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
    kill = []
    for f in bm.faces:
        ix = [v.index for v in f.verts]
        if any(web[i] for i in ix) or (all(zone[i] for i in ix) and len({side[i] for i in ix}) > 1):
            kill.append(f)
    if kill:
        bmesh.ops.delete(bm, geom=kill, context='FACES')
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context='VERTS')
        bm.to_mesh(ob.data); ob.data.update()
    bm.free()
    # Restlöcher im Schritt: nur Schleifen, die ganz an EINEM Bein liegen (sonst entstünde der Steg neu)
    def one_leg(Q):
        z = Q[:, 2]
        if z.max() > crotch + 0.04 or z.min() < zlo - 0.02:
            return False
        al, ar = axis_xy('L', z), axis_xy('R', z)
        sd2 = np.hypot(*(Q[:, :2] - al).T) <= np.hypot(*(Q[:, :2] - ar).T)
        return bool(sd2.all() or (~sd2).all())
    holes = close_small_holes(ob, keep_frac=0.25, max_edges=60, accept=one_leg)
    return {'steg_flaechen': len(kill), 'steg_punkte': int(web.sum()), 'angelegt': snapped, 'warum': why, 'schritt_z': round(crotch, 3), 'zone_unten': round(zlo, 3), 'zu': holes.get('geschlossen', 0)}


def thigh_cut(ob, B, g, drop=0.010, clear=0.006):
    """Abschluss Block B für WEITE Hosen (Schärpenhose): Meshy verbindet die Hosenbeine dort mit einer Stoffbahn vorn und hinten über die Mitte
    (kein Steg im Spalt). Löschen risse ein Fenster in die Bahn – darum wird sie entlang der Mittelebene zwischen den Beinachsen AUFGESCHNITTEN
    (bmesh bisect + Kanten trennen: kein Stoff fällt weg, UV wird mitgeteilt), und alle Punkte der Innenhälfte jedes Beins rücken waagrecht
    bis `clear` vor die Mittelebene zurück (nie unter Haut + 4 mm). Zwischen den Beinen entsteht so eine durchgehende Trennfuge."""
    J = rig(g)['J']
    hip = {s: np.array(J[f'J_Bip_{s}_UpperLeg'], float) for s in 'LR'}
    kn = {s: np.array(J[f'J_Bip_{s}_LowerLeg'], float) for s in 'LR'}
    ft = {s: np.array(J[f'J_Bip_{s}_Foot'], float) for s in 'LR'}
    zk = 0.5 * (kn['L'][2] + kn['R'][2])
    zlo = zk - 0.06
    cb = B.cb
    mid = (np.abs(cb[:, 0]) < 0.015) & (cb[:, 2] > zk)
    crotch = float(cb[mid, 2].min())
    ztop = crotch - drop

    def axis_xy(s, z):
        t1 = np.clip((z - kn[s][2]) / (hip[s][2] - kn[s][2]), 0, 1)[:, None]
        t2 = np.clip((z - ft[s][2]) / (kn[s][2] - ft[s][2]), 0, 1)[:, None]
        up = kn[s][None, :2] + t1 * (hip[s][None, :2] - kn[s][None, :2])
        lo = ft[s][None, :2] + t2 * (kn[s][None, :2] - ft[s][None, :2])
        return np.where((z >= kn[s][2])[:, None], up, lo)
    # Mittelebene x = xm (Mitte der Beinachsen, die Figur ist symmetrisch)
    zz = np.array([0.5 * (zlo + ztop)])
    xm = float(0.5 * (axis_xy('L', zz)[0, 0] + axis_xy('R', zz)[0, 0]))
    bm = bmesh.new(); bm.from_mesh(ob.data)
    zone_f = [f for f in bm.faces if all(zlo < v.co.z < ztop for v in f.verts)
              and min(v.co.x for v in f.verts) < xm - 1e-6 and max(v.co.x for v in f.verts) > xm + 1e-6]
    geom = list({e for f in zone_f for e in f.edges}) + zone_f + list({v for f in zone_f for v in f.verts})
    res = bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-6, plane_co=(xm, 0, 0), plane_no=(1, 0, 0))
    cut_e = [e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
    cut_e = [e for e in cut_e if all(abs(v.co.x - xm) < 1e-5 and zlo < v.co.z < ztop for v in e.verts)]
    nsplit = len(bmesh.ops.split_edges(bm, edges=cut_e)['edges']) if cut_e else 0
    bm.verts.ensure_lookup_table()
    # Seite je Punkt; Punkte auf der Ebene nach ihren Flächen
    sgn = np.zeros(len(bm.verts))
    for v in bm.verts:
        dx = v.co.x - xm
        if abs(dx) < 1e-5 and v.link_faces:
            dx = sum(f.calc_center_median().x for f in v.link_faces) / len(v.link_faces) - xm
        sgn[v.index] = 1 if dx >= 0 else -1
    bm.to_mesh(ob.data); bm.free(); ob.data.update()
    P = coords(ob)
    zone = (P[:, 2] > zlo) & (P[:, 2] < ztop)
    zb = (cb[:, 2] < crotch + 0.01) & (cb[:, 2] > zlo - 0.02)
    sk = cb[zb]
    moved = 0
    for s, sv in (('L', None), ('R', None)):
        pass
    # Achse je Punkt nach seiner Seite (x > xm: das Bein mit größerem x)
    aL, aR = axis_xy('L', P[:, 2]), axis_xy('R', P[:, 2])
    big = 'L' if aL[0, 0] > aR[0, 0] else 'R'
    for i in np.nonzero(zone)[0]:
        s = big if sgn[i] > 0 else ('R' if big == 'L' else 'L')
        ax = (aL if s == 'L' else aR)[i]
        d = P[i, :2] - ax; dl = np.hypot(*d)
        if dl < 1e-5:
            continue
        d /= dl
        toward = -sgn[i]                       # Richtung zur Mittelebene in x
        cu_ = d[0] * toward
        if cu_ <= 0.05:
            continue                           # Außenhälfte bleibt
        lim = abs(ax[0] - xm) / cu_ - clear
        if dl <= lim:
            continue
        m = (np.sign(sk[:, 0] - xm) == sgn[i]) & (np.abs(sk[:, 2] - P[i, 2]) < 0.012)
        rskin = 0.0
        if m.any():
            q = sk[m, :2] - ax[None]
            r = np.hypot(*q.T)
            near = (q @ d) / np.maximum(r, 1e-6) > math.cos(math.radians(12))
            if near.any():
                rskin = float(r[near].max()) + 0.004
        rs = max(rskin, lim)
        if rs < dl:
            P[i, :2] = ax + d * rs
            moved += 1
    for v in ob.data.vertices:
        v.co = Vector(P[v.index])
    ob.data.update()
    return {'schnitt_kanten': len(cut_e), 'getrennt': nsplit, 'zurueck': moved, 'mitte_x': round(xm, 4), 'schritt_z': round(crotch, 3)}


def close_small_holes(ob, keep_frac=0.25, max_edges=90, accept=None):
    """Kleine Löcher schließen (ausgefranste Stellen am Saum, Schnittkanten des Stegs): jede Randschleife, die kürzer als `keep_frac` × die
    längste ist und höchstens `max_edges` Kanten hat. Bund und Saum (die großen Öffnungen) bleiben offen. UV der neuen Flächen = UV der
    Nachbarfläche an derselben Ecke (gleiche Farbe, kein Sprung)."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    uvl = bm.loops.layers.uv.active
    be = [e for e in bm.edges if len(e.link_faces) == 1]
    adj = {}
    for e in be:
        for v in e.verts:
            adj.setdefault(v, []).append(e)
    seen = set(); loops = []
    for e in be:
        if e in seen:
            continue
        st = [e]; es = []
        while st:
            x = st.pop()
            if x in seen:
                continue
            seen.add(x); es.append(x)
            for v in x.verts:
                st.extend(adj[v])
        loops.append((sum(x.calc_length() for x in es), es))
    if not loops:
        bm.free(); return {'schleifen': 0}
    longest = max(l[0] for l in loops)
    fill = [es for ln, es in loops if ln < keep_frac * longest and len(es) <= max_edges]
    if accept is not None:
        fill = [es for es in fill if accept(np.array([v.co[:] for e in es for v in e.verts]))]
    before = set(bm.faces)
    for es in fill:
        bmesh.ops.holes_fill(bm, edges=es, sides=0)
    new = [f for f in bm.faces if f not in before]
    if new:
        bmesh.ops.triangulate(bm, faces=new)
        new = [f for f in bm.faces if f not in before]
        for f in new:
            for lp in f.loops:
                src = next((l2 for l2 in lp.vert.link_loops if l2.face not in new and l2.face is not None), None)
                if src is not None and uvl is not None:
                    lp[uvl].uv = src[uvl].uv.copy()
    bm.to_mesh(me); bm.free(); me.update()
    return {'schleifen': len(loops), 'geschlossen': len(fill), 'neue_flaechen': len(new), 'offen_m': sorted(round(l[0], 2) for l in loops)[-4:]}


def run_full(name, sexes, do_shots=True, out_dir=None):
    rec = RAWREC[name]
    out_dir = out_dir or DEST
    src = pick_src(name, rec)
    rep = {'name': name, 'src': src}
    if rec.get('tint'):
        # Vergleich: Original-Farbkarte daneben ablegen (nur QA), dann in voller Auflösung umfärben
        bake_raw(name)
        shutil.copy(os.path.join(TMP, name, f'{name}_col.png'), os.path.join(TMP, name, f'{name}_col_orig.png'))
        rep['tex'], col = bake_raw(name, tint=tint_weathered(rec['tint']), src=4096)
    else:
        rep['tex'], col = bake_raw(name)
    print('KARTEN', name, rep['tex'], flush=True)
    for g in sexes:
        t0 = time.time()
        B = base(g)
        ob, gv, info = stage_a(name, rec, src)
        ob.name = f'R_{name}_{g}'
        info.update(stage_b(ob, src, g))
        gv = vertex_green(ob, image_array(base_color_image(ob), 2048))
        strip_mannequin(ob, gv, 0.45, grow=0)
        weld(ob)
        drop_small(ob, 50)
        info['ears'] = trim_ears(ob)
        if rec.get('web'):
            # 3B: Meshy-Verklebung zwischen den Waden weg, dann kleine Löcher (Steg-Schnitt, ausgefranster Saum) schließen
            info['steg'] = leg_web(ob, g)
            drop_small(ob, 50)
            info['loecher'] = close_small_holes(ob)
        if rec.get('feet'):
            info['above'] = drop_above(ob, rec.get('top', 0.45) * (rig(g)['J']['J_Bip_L_LowerLeg'][2] / rig('male')['J']['J_Bip_L_LowerLeg'][2]))
        deep = rec.get('deep', 0.03)
        trace = []

        def step(label, fn):
            P0 = coords(ob).copy()
            r_ = fn()
            P1 = coords(ob)
            if len(P1) == len(P0):
                d = np.linalg.norm(P1 - P0, axis=1)
                trace.append([label, round(float(d.max()) * 1000, 1), int((d > 0.02).sum())])
            if PROBE is not None:
                near = np.where(np.linalg.norm(P1 - np.array(PROBE), axis=1) < 0.03)[0]
                sdn = [B.signed(Vector(P1[i]))[0] for i in near]
                print('SONDE', label, 'n', len(near), 'sd_mm min', round(min(sdn) * 1000, 1) if sdn else None, 'mittel', round(float(np.mean(sdn)) * 1000, 1) if sdn else None,
                      'bewegt_mm', round(float(np.linalg.norm(P1[near] - P0[near], axis=1).max()) * 1000, 1) if len(near) and len(P1) == len(P0) else None, flush=True)
            return r_
        if rec.get('slim'):
            info['slim'] = step('slim', lambda: slim_fit(ob, B, g, k=rec['slim'], skirt=bool(rec.get('coat'))))
        info['radial'] = step('radial', lambda: radial_clear(ob, B, g, rec['off'], 0.002))
        info['push'] = step('push', lambda: push_layers(ob, B, rec['off'], 0.002, max_push=deep))
        ob.data.calc_loop_triangles()
        info['tris_raw'] = len(ob.data.loop_triangles)
        edges = boundary_info(ob)
        info['dec'] = step('dec', lambda: decimate_protected(ob, rec['tris'] - 2 * edges if info['tris_raw'] > rec['tris'] - 2 * edges else rec['tris']))
        if info['dec']['cut']:
            weld(ob)
            drop_small(ob, 12)
        info['radial2'] = step('radial2', lambda: radial_clear(ob, B, g, rec['off'], 0.002, smooth=2))
        info['push2'] = step('push2', lambda: push_layers(ob, B, rec['off'], 0.002, max_push=deep, smooth=1))
        info['face_push'] = step('face', lambda: push_faces_safe(ob, B))
        info['poke'] = step('poke', lambda: clear_skin_pokes(ob, B))
        if rec.get('split'):
            # Abschluss Block B: verklebte Oberschenkel trennen, Innenseiten schließen, danach nochmals auf Haut-Durchstiche prüfen
            info['split'] = thigh_cut(ob, B, g) if rec.get('split') == 'cut' else thigh_split(ob, B, g, full=rec.get('split') == 'full')
            drop_small(ob, 50)
            info['poke_split'] = clear_skin_pokes(ob, B)
        info['fold'] = fold_rims(ob, B)
        info['trace'] = trace
        smooth_normals(ob, None)
        info['final'] = measure(ob, B)[0]
        info['thin'] = thin_pairs(ob)
        info['green_faces'] = green_on_mesh(ob, col)
        info[g] = skin_and_keys(ob, g, rec)
        cov = cover_strict(ob, g, **SEAL) if rec.get('seal') else cover_strict(ob, g, **rec.get('cover', {}))
        if rec.get('shoe'):
            # geschlossener Schuh: der ganze Fuß bis knapp über den Knöchel ist verdeckt (keine Zehen durch grobe Dreiecke der Kappe)
            bdp = body_data(g)['P']; az = rig(g)['J']['J_Bip_L_Foot'][2] + 0.02
            cov = np.union1d(cov, np.nonzero(bdp[:, 2] < az)[0])
        cov_old = cover_of(ob, g)
        info['cover'] = [int(len(cov)), int(len(cov_old))]
        info['glb'] = export_skinned(ob, g, os.path.join(out_dir, f'{name}_{g}.glb'))
        meta = {'cover': cov.tolist(), 'tris': len(ob.data.polygons)}
        # Schaftstiefel: das Spiel kappt die Hose im Schaft und legt ihren Saum in die Öffnung (heroKit.ts `tuckedLegs`)
        if rec.get('tuck'):
            meta['tuck'] = True
        json.dump(meta, open(os.path.join(out_dir, f'{name}_{g}.json'), 'w'))
        info['sec'] = round(time.time() - t0, 1)
        rep[g] = info
        print('VOLL', name, g, json.dumps(info, default=str), flush=True)
        if do_shots:
            for kb in ob.data.shape_keys.key_blocks:
                kb.value = 0
            preview_material(ob, name)
            body = culled_body(g, cov, f'{name}_{g}', hide_roles(name))
            shots2([ob, body], f'voll_{name}_{g}', views_for(name, g))
            shots2([ob, body], f'voll_{name}_{g}_front', views_for(name, g)[:1] + views_for(name, g)[3:], cull=True)
            bpy.data.objects.remove(body, do_unlink=True)
        show(ob, False)
    json.dump(rep, open(os.path.join(PILOT, f'voll_{name}.json'), 'w'), indent=1, default=str)
    return rep


PROBE = next((tuple(float(v) for v in a[6:].split(',')) for a in ARGS if a.startswith('probe=')), None)
if ARGS:
    names = [a for a in ARGS if a in RAWREC]
    sexes = [a[4:] for a in ARGS if a.startswith('sex=')] or list(SEXES)
    stage = next((a[6:] for a in ARGS if a.startswith('stage=')), 'fit')
    out_dir = next((a[4:] for a in ARGS if a.startswith('out=')), None)
    for nm in names:
        try:
            if stage == 'fit':
                run_fit(nm, sexes)
            else:
                run_full(nm, sexes, out_dir=out_dir)
        except Exception as e:
            import traceback
            print('FEHLER', nm, repr(e), traceback.format_exc(), flush=True)
    print('WEARRAW FERTIG', flush=True)
