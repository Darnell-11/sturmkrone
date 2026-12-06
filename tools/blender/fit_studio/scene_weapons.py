"""Sturmkrone Fit-Studio · Reiter 3 (Waffen, Holster, Laterne, Finger).

Die Figur ist die echte Spielfigur aus der Aufnahme (Charakter-Editor, `data/poses_<g>.json`): Körper und Unterwäsche mit den Haut-Gewichten
des Spiels, je Waffe die Haltungen „Kampf“ (in der Hand) und „Holster“ (weggesteckt), dazu „Ruhe“ (freie Hände). Die Knochen der Hände
(Handgelenk, Fingerkette, Daumen, Halterung) rechnet `poses.py` so wie `CharacterRig` im Spiel – jede Reglerbewegung zeigt sofort den Griff.
Waffen, Scheiden und die Laterne stehen an den Lagen, die das Spiel aus denselben Werten rechnet (`poses.weapon_layout`).

Gespeichert wird in `src/data/heroHandTuned.ts` (WEAPON_TUNE, FREE_HAND, HAND_TUNED) – nur Werte, die vom Spiel-Standard abweichen.
"""
import json
import math
import os
import shutil
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from . import core, poses

COLL = 'Fit-Studio Waffen'
BODY = 'FS_W_Koerper'
PRE = 'FS_W_'
D2R = math.pi / 180

W = {}          # Laufzeit: Waffe, Aufnahme, Standardwerte, Modelle

# Längen-Klassen für die Größenprüfung (Anteil der Körpergröße, Waffe in der Hand mit Halterungs-Maßstab 0,8)
SIZE_RULES = (
    ('zepter', 'kurzer Stab / Zepter', 0.50),
    ('stab', 'großer Stab', 0.80),
    ('gross', 'Großschwert', 0.85),
    ('lang', 'Langschwert', 0.70),
    ('klinge', 'Säbel / Doppelklinge', 0.55),
    ('faust', 'Faustwaffe', 0.14),
    ('buch', 'Buch', 0.20),
)


def P():
    from .scene_fit import P as _P
    return _P()


def fs():
    return bpy.context.scene.fit_studio


def obj(name):
    return bpy.data.objects.get(name)


# ---------------------------------------------------------------- Daten
def meta_of(wid):
    p = os.path.join(P().wear, wid + '.json')
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}


def base_len(wid, meta):
    """Länge des Modells (m, ohne Größe): Stab = len, Klinge = Klinge + Griff unter der Hand, sonst größte Kante."""
    if meta.get('kind') == 'staff':
        return float(meta.get('len') or (meta.get('topY', 0) - meta.get('bottomY', 0)))
    if 'bladeLen' in meta:
        return float(meta['bladeLen']) - float(meta.get('pommelY', 0) or 0)
    if 'size' in meta:
        return float(max(meta['size']))
    return 0.0


def size_class(wid, meta):
    k = poses.weapon_kind(meta, wid)
    if k == 'stab':
        return 'zepter' if base_len(wid, meta) < 1.0 else 'stab'
    if k == 'faust':
        return 'faust'
    if k == 'buch':
        return 'buch'
    if wid == 'w_grossschwert':
        return 'gross'
    if wid == 'w_langschwert':
        return 'lang'
    return 'klinge'


def body_height(g):
    return 1.76 if g == 'male' else 1.60


def size_report(wid, g, s):
    """(Länge in der Hand in m, Anteil der Körpergröße, Grenze, Klasse, ok)."""
    meta = meta_of(wid)
    L = base_len(wid, meta) * s * poses.HERO_SCABBARD_SCALE
    if wid == 'w_wasser':
        L = base_len(wid, meta) * s * poses.HERO_SCABBARD_SCALE * 0.75
    cls = size_class(wid, meta)
    lab, lim = next((l, x) for c, l, x in SIZE_RULES if c == cls)
    k = L / body_height(g)
    return L, k, lim, lab, k <= lim + 1e-6


def frames_for(mode, wid):
    return {'KAMPF': f'{wid}:kampf', 'HOLSTER': f'{wid}:hafen', 'RUHE': 'frei:hafen'}[mode]


def capture_fingers(hand):
    """Fingerwerte der Aufnahme (Grad) im Format von FingerTune."""
    c = hand['cur']
    return dict(curl=[c[4] / D2R, c[5] / D2R, c[6] / D2R], thumb=poses.THUMB_K * (c[12] + c[13] + c[14]) / D2R, spread=c[7] / D2R, wrist=[0.0, 0.0, 0.0])


def defaults(wid, g):
    """Spiel-Standard (ohne Fit-Studio) einer Waffe: Finger beider Hände aus der Kampf-Aufnahme, freie Hand aus „frei:hafen“."""
    A = poses.load(g)
    fr = A['frames'][f'{wid}:kampf']
    fing = {}
    for side, rec in fr['weapon'].items():
        hand = fr['hands'].get(side)
        if hand and rec['parent'].startswith('handslot') and hand.get('one', {}).get('segs'):
            fing[side] = capture_fingers(hand)
    fh = A['frames']['frei:hafen']['hands']
    free = capture_fingers(fh.get('r') or fh.get('l'))
    return fing, free


# ---------------------------------------------------------------- Werte ⇄ Regler
def tune_from_props(f):
    """Regler → WeaponTune (nur, was vom Standard abweicht)."""
    t = {}
    if abs(f.w_size - 100.0) > 0.05:
        t['s'] = f.w_size / 100.0
    hand = {}
    for side in ('r', 'l'):
        p = [x / 100.0 for x in getattr(f, f'w_hand_{side}_p')]
        r = list(getattr(f, f'w_hand_{side}_r'))
        if any(abs(x) > 1e-5 for x in p + r):
            hand[side] = {'p': p, 'r': r}
    if hand:
        t['hand'] = hand
    for key in ('holster', 'scab'):
        p = [x / 100.0 for x in getattr(f, f'w_{key}_p')]
        r = list(getattr(f, f'w_{key}_r'))
        if any(abs(x) > 1e-5 for x in p + r):
            t[key] = {'p': p, 'r': r}
    lamp = [x / 100.0 for x in f.w_lamp]
    if any(abs(x) > 1e-5 for x in lamp):
        t['lamp'] = lamp
    fing = {}
    d = W.get('fing0', {})
    for side in ('r', 'l'):
        if side not in d:
            continue
        ft = finger_props(f, side)
        if fingers_differ(ft, d[side]):
            fing[side] = ft
    if fing:
        t['fingers'] = fing
    return t


def finger_props(f, side):
    return dict(curl=list(getattr(f, f'w_f{side}_curl')), thumb=getattr(f, f'w_f{side}_thumb'), spread=getattr(f, f'w_f{side}_spread'),
                wrist=list(getattr(f, f'w_f{side}_wrist')))


def free_props(f):
    return dict(curl=list(f.w_free_curl), thumb=f.w_free_thumb, spread=f.w_free_spread, wrist=[0.0, 0.0, 0.0])


def fingers_differ(a, b):
    va = list(a['curl']) + [a['thumb'], a['spread']] + list(a.get('wrist') or (0, 0, 0))
    vb = list(b['curl']) + [b['thumb'], b['spread']] + list(b.get('wrist') or (0, 0, 0))
    return max(abs(x - y) for x, y in zip(va, vb)) > 0.05


def props_from_tune(f, t, free):
    """WeaponTune + FREE_HAND → Regler (fehlende Werte = Standard)."""
    f.loading = True
    try:
        f.w_size = 100.0 * float(t.get('s', 1.0))
        for side in ('r', 'l'):
            h = (t.get('hand') or {}).get(side) or {}
            setattr(f, f'w_hand_{side}_p', [x * 100.0 for x in h.get('p', (0, 0, 0))])
            setattr(f, f'w_hand_{side}_r', list(h.get('r', (0, 0, 0))))
        for key in ('holster', 'scab'):
            h = t.get(key) or {}
            setattr(f, f'w_{key}_p', [x * 100.0 for x in h.get('p', (0, 0, 0))])
            setattr(f, f'w_{key}_r', list(h.get('r', (0, 0, 0))))
        f.w_lamp = [x * 100.0 for x in (t.get('lamp') or (0, 0, 0))]
        d = W.get('fing0', {})
        for side in ('r', 'l'):
            ft = (t.get('fingers') or {}).get(side) or d.get(side)
            if not ft:
                continue
            setattr(f, f'w_f{side}_curl', ft['curl'])
            setattr(f, f'w_f{side}_thumb', ft['thumb'])
            setattr(f, f'w_f{side}_spread', ft['spread'])
            setattr(f, f'w_f{side}_wrist', list(ft.get('wrist') or (0, 0, 0)))
        fr = free or W.get('free0')
        if fr:
            f.w_free_curl = fr['curl']; f.w_free_thumb = fr['thumb']; f.w_free_spread = fr['spread']
    finally:
        f.loading = False


# ---------------------------------------------------------------- Szene
def ensure_coll(context):
    from .scene_fit import ensure_scene
    sc, _ = ensure_scene(context)
    col = bpy.data.collections.get(COLL)
    if col is None:
        col = bpy.data.collections.new(COLL)
    if col.name not in sc.collection.children:
        sc.collection.children.link(col)
    return col


def show_tab(context, tab):
    """Reiter 1/2 zeigen die Passform-Sammlung, Reiter 3 die Waffen-Sammlung."""
    vl = context.view_layer
    for name, on in (('Fit-Studio', tab != 'WAFFEN'), (COLL, tab == 'WAFFEN')):
        lc = _find_lc(vl.layer_collection, name)
        if lc is not None:
            lc.exclude = False
            lc.hide_viewport = not on


def _find_lc(lc, name):
    if lc.collection.name == name:
        return lc
    for c in lc.children:
        r = _find_lc(c, name)
        if r is not None:
            return r
    return None


def remove_all():
    for o in [o for o in bpy.data.objects if o.name.startswith(PRE)]:
        me = o.data if o.type == 'MESH' else None
        bpy.data.objects.remove(o, do_unlink=True)
        if me is not None and me.users == 0:
            bpy.data.meshes.remove(me)


def build_body(col, g):
    """Spielkörper der Aufnahme als ein Netz (Haut + Unterwäsche [+ weitere gehäutete Teile])."""
    A = poses.load(g)
    V, F, off = [], [], 0
    for m in A['body']:
        V.append(m['pos'] @ poses.C3.T)
        F.append(m['index'] + off)
        off += m['n']
    me = bpy.data.meshes.new(BODY)
    me.from_pydata(np.vstack(V).tolist(), [], np.vstack(F).tolist())
    me.update()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(BODY, me)
    col.objects.link(ob)
    ob.color = (0.93, 0.78, 0.68, 1)
    ob.hide_select = True
    return ob


def import_baked(path, col, name):
    """GLB einlesen, alle Netze in Weltlage zu einem Netz vereinen (wie `roleGeos` im Spiel), Rückgabe: Objekt mit Einheitsmatrix."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    datas = []
    for o in meshes:
        me = o.data.copy()
        me.transform(o.matrix_world)
        datas.append(me)
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    import bmesh
    bm = bmesh.new()
    for me in datas:
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    out = bpy.data.meshes.new(name)
    bm.to_mesh(out)
    bm.free()
    ob = bpy.data.objects.new(name, out)
    col.objects.link(ob)
    ob.hide_select = True
    return ob


def lamp_box(col, lamp):
    b0, b1 = np.array(lamp['bmin']), np.array(lamp['bmax'])
    vs = [(x, y, z) for x in (b0[0], b1[0]) for y in (b0[1], b1[1]) for z in (b0[2], b1[2])]
    vs = [tuple(poses.C3 @ np.array(v)) for v in vs]
    fs_ = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me = bpy.data.meshes.new(PRE + 'Laterne')
    me.from_pydata(vs, [], fs_)
    ob = bpy.data.objects.new(PRE + 'Laterne', me)
    col.objects.link(ob)
    ob.color = (1.0, 0.72, 0.25, 1)
    ob.display_type = 'WIRE'
    ob.show_wire = True
    ob.hide_select = True
    return ob


def load_weapon(context, wid, g):
    """Waffe laden: Körper, Waffen- und Scheidenmodell, Werte aus dem Spiel (bzw. dem Entwurf)."""
    from .scene_fit import object_mode
    object_mode(context)
    col = ensure_coll(context)
    context = bpy.context
    remove_all()
    paths = P()
    meta = meta_of(wid)
    fing0, free0 = defaults(wid, g)
    W.clear()
    W.update(wid=wid, g=g, meta=meta, fing0=fing0, free0=free0)
    build_body(col, g)
    W['model'] = import_baked(os.path.join(paths.wear, wid + '.glb'), col, PRE + 'Waffe_proto')
    W['model'].hide_set(True)
    sc = os.path.join(paths.wear, wid + '_scheide.glb')
    W['scab'] = import_baked(sc, col, PRE + 'Scheide_proto') if os.path.exists(sc) else None
    if W['scab'] is not None:
        W['scab'].hide_set(True)
    lamp = poses.load(g)['frames'][f'{wid}:kampf'].get('lamp')
    W['lamp'] = lamp_box(col, lamp) if lamp else None
    wt, fh, ht = core.read_ts(paths)
    t = wt.get(wid) or {}
    free = fh
    d = draft_path(wid)
    msg = []
    if os.path.exists(d):
        j = json.load(open(d, encoding='utf-8'))
        t = j.get('tune', t)
        free = j.get('free', free)
        msg.append('Entwurf geladen (' + j.get('zeit', '?') + ')')
    elif wt.get(wid):
        msg.append('Werte aus dem Spiel geladen')
    f = fs()
    props_from_tune(f, t, free)
    f.w_loaded = wid
    f.w_loaded_g = g
    f.w_tuned = wid in ht
    update_view(context)
    frame_body(context)
    return msg


def frame_body(context):
    ob = obj(BODY)
    if ob is None or context.screen is None:
        return
    for area in context.screen.areas:
        if area.type != 'VIEW_3D':
            continue
        r3 = area.spaces.active.region_3d
        from mathutils import Euler
        # Dreiviertel-Ansicht von vorn rechts (die Figur blickt nach +Y, ihre rechte Seite ist +X)
        r3.view_location = Vector((0.12, 0.0, 1.0))
        r3.view_distance = 2.2
        r3.view_rotation = Euler((math.radians(80), 0, math.radians(145)), 'XYZ').to_quaternion()
        r3.view_perspective = 'PERSP'


def weapon_obj(name, proto):
    ob = obj(name)
    if ob is None:
        ob = bpy.data.objects.new(name, proto.data)
        bpy.data.collections[COLL].objects.link(ob)
        ob.hide_select = True
    return ob


def current_tunes(f, fr):
    """Fingerwerte je Seite für ein Bild: Waffenhand → Waffen-Griff, freie Hand (Haltung offen/locker) → FREE_HAND (ohne Handgelenk)."""
    tunes = {}
    for side in ('r', 'l'):
        hand = fr['hands'].get(side)
        if not hand or not hand.get('one', {}).get('segs'):
            continue
        rec = fr['weapon'].get(side)
        holds = bool(rec and rec.get('visible', True) and rec['parent'].startswith('handslot'))
        if holds and side in W.get('fing0', {}):
            tunes[side] = finger_props(f, side)
        elif hand.get('id') in ('offen', 'locker'):
            tunes[side] = free_props(f)
    return tunes


def update_view(context=None):
    """Alles neu stellen: Körper (mit den Händen), Waffen, Scheiden, Laterne."""
    f = fs()
    if f is None or not W.get('wid'):
        return
    wid, g = W['wid'], W['g']
    A = poses.load(g)
    fr = A['frames'][frames_for(f.w_mode, wid)]
    tunes = current_tunes(f, fr)
    Wb = poses.bones_for(fr, tunes)
    body = obj(BODY)
    if body is not None:
        X = np.vstack([poses.skin(m, Wb) for m in A['body']]) @ poses.C3.T
        body.data.vertices.foreach_set('co', X.ravel())
        body.data.update()
        W['body_X'] = X
    t = tune_from_props(f)
    fit_hw = {s: poses.m4(r['fit']) for s, r in fr['weapon'].items() if r.get('fit')}
    lay = [] if f.w_mode == 'RUHE' else poses.weapon_layout(fr, wid, W['meta'], t, Wb, f.w_mode, fit_hw, g == 'female')
    used = set()
    for role, side, M in lay:
        Mb = Matrix((poses.C4 @ M @ poses.C4T).tolist())
        if role == 'laterne':
            if W.get('lamp') is not None:
                W['lamp'].matrix_world = Mb
                W['lamp'].hide_set(not f.w_show_lamp)
                used.add(W['lamp'].name)
            continue
        proto = W['model'] if role == 'waffe' else W.get('scab')
        if proto is None:
            continue
        nm = f'{PRE}{"Waffe" if role == "waffe" else "Scheide"}_{side}'
        ob = weapon_obj(nm, proto)
        ob.matrix_world = Mb
        ob.color = (0.72, 0.76, 0.82, 1) if role == 'waffe' else (0.45, 0.3, 0.18, 1)
        ob.hide_set(False)
        used.add(nm)
    for o in bpy.data.objects:
        if o.name.startswith(PRE) and o.name not in used and o.name != BODY and not o.name.endswith('_proto'):
            o.hide_set(True)
    W['layout'] = lay
    W['size'] = size_report(wid, g, f.w_size / 100.0)


# ---------------------------------------------------------------- Prüfungen
def clip_check():
    """Durchdringungen: Waffen/Scheiden/Laterne gegen den Körper (Hände ausgenommen) und gegeneinander. Rückgabe: Liste deutscher Zeilen."""
    body = obj(BODY)
    if body is None or 'body_X' not in W:
        return ['Erst eine Waffe laden.']
    out = []
    X = W['body_X']
    me = body.data
    me.calc_loop_triangles()
    T = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', T); T = T.reshape(-1, 3)
    bvh = BVHTree.FromPolygons([tuple(p) for p in X], [tuple(t) for t in T])
    parts = [o for o in bpy.data.objects if o.name.startswith(PRE) and o.name != BODY and not o.name.endswith('_proto') and not o.hide_get()]
    for o in parts:
        M = np.array(o.matrix_world)
        V = np.array([v.co for v in o.data.vertices]) @ M[:3, :3].T + M[:3, 3]
        inside = 0
        for p in V[::max(1, len(V) // 1500)]:
            loc, nor, _, d = bvh.find_nearest(Vector(p), 0.05)
            if loc is not None and (Vector(p) - loc).dot(nor) < -0.002:
                inside += 1
        label = {'Waffe': 'Waffe', 'Scheide': 'Scheide', 'Laterne': 'Laterne'}.get(o.name[len(PRE):].split('_')[0], o.name)
        side = o.name.rsplit('_', 1)[-1]
        sl = ' rechts' if side == 'r' else ' links' if side == 'l' else ''
        if fs().w_mode == 'KAMPF' and label == 'Waffe':
            out.append(f'{label}{sl}: {inside} Prüfpunkte im Körper (in der Faust normal – auf Unterarm/Hüfte achten)')
        else:
            out.append(f'{label}{sl}: ' + ('frei' if inside == 0 else f'{inside} Prüfpunkte stecken im Körper'))
    # Laterne gegen Waffen/Scheiden
    lamp = W.get('lamp')
    if lamp is not None and not lamp.hide_get():
        lb = obj_bvh(lamp)
        for o in parts:
            if o is lamp:
                continue
            n = len(lb.overlap(obj_bvh(o)))
            if n:
                out.append(f'Laterne berührt {o.name[len(PRE):].replace("_", " ")} ({n} Flächenpaare)')
    return out


def obj_bvh(o):
    M = o.matrix_world
    vs = [M @ v.co for v in o.data.vertices]
    return BVHTree.FromPolygons(vs, [tuple(p.vertices) for p in o.data.polygons])


def size_table(g):
    """Größen aller 15 Waffen mit den aktuellen Werten (Spiel bzw. Entwurf der geladenen Waffe)."""
    wt, _, _ = core.read_ts(P())
    rows = []
    for wid, lab in core.WEAPONS:
        s = float((wt.get(wid) or {}).get('s', 1.0))
        if W.get('wid') == wid:
            s = fs().w_size / 100.0
        L, k, lim, cls, ok = size_report(wid, g, s)
        rows.append((lab, L, k, lim, cls, ok))
    return rows


# ---------------------------------------------------------------- Entwurf und Spiel
def draft_path(wid):
    d = os.path.join(P().arbeit, wid)
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, 'entwurf.json')


def save_draft():
    f = fs()
    wid = W['wid']
    js = {'tune': tune_from_props(f), 'free': free_props(f) if fingers_differ(free_props(f), W['free0']) else None,
          'zeit': time.strftime('%Y-%m-%d %H:%M'), 'g': W['g']}
    p = draft_path(wid)
    core.save_json(p, js)
    vd = os.path.join(os.path.dirname(p), 'versionen')
    os.makedirs(vd, exist_ok=True)
    shutil.copy2(p, os.path.join(vd, f'entwurf_{time.strftime("%Y%m%d-%H%M%S")}.json'))
    vs = sorted(os.listdir(vd))
    for v in vs[:-10]:
        os.remove(os.path.join(vd, v))
    return js


def ts_backup():
    """Sicherung der Werte-Datei vor jedem Schreiben (die erste bleibt als .orig, die letzte als .vorher)."""
    paths = P()
    for src in (paths.ts, paths.ht_json):
        orig = os.path.join(paths.backup, os.path.basename(src) + '.orig')
        if os.path.exists(src) and not os.path.exists(orig):
            shutil.copy2(src, orig)
    prev = os.path.join(paths.backup, os.path.basename(paths.ts) + '.vorher')
    shutil.copy2(paths.ts, prev)
    return prev


def apply_to_game():
    """Werte der geladenen Waffe (und die freie Hand) in heroHandTuned.ts schreiben, in die Handarbeits-Liste eintragen. Rückgabe: Sicherung."""
    paths = P()
    f = fs()
    wid = W['wid']
    save_draft()
    prev = ts_backup()
    wt, fh, ht = core.read_ts(paths)
    t = tune_from_props(f)
    if t:
        wt[wid] = t
    else:
        wt.pop(wid, None)
    fp = free_props(f)
    free = fp if fingers_differ(fp, W['free0']) else None
    core.write_ts(paths, wt, free, ht)
    core.add_hand_tuned(paths, wid, {'teil': core.WEAPON_LABEL.get(wid, wid), 'art': 'waffe', 'werte': sorted(t)})
    f.w_tuned = True
    return prev


def reset_weapon():
    """Waffe auf Spiel-Standard: Eintrag aus WEAPON_TUNE und der Handarbeits-Liste, Entwurf in den Papierkorb (die freie Hand bleibt)."""
    paths = P()
    wid = W['wid']
    ts_backup()
    wt, fh, ht = core.read_ts(paths)
    wt.pop(wid, None)
    core.write_ts(paths, wt, fh, ht)
    core.remove_hand_tuned(paths, wid)
    d = os.path.dirname(draft_path(wid))
    trash = os.path.join(paths.arbeit, '_papierkorb')
    os.makedirs(trash, exist_ok=True)
    shutil.move(d, os.path.join(trash, f'{wid}_{time.strftime("%Y%m%d-%H%M%S")}'))
    props_from_tune(fs(), {}, fh)
    fs().w_tuned = False
    update_view()


def reset_free_hand():
    paths = P()
    ts_backup()
    wt, fh, ht = core.read_ts(paths)
    core.write_ts(paths, wt, None, ht)
    f = fs()
    f.loading = True
    try:
        fr = W['free0']
        f.w_free_curl = fr['curl']; f.w_free_thumb = fr['thumb']; f.w_free_spread = fr['spread']
    finally:
        f.loading = False
    update_view()
