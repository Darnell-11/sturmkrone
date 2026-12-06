"""Sturmkrone Fit-Studio · Reiter 1 (Passform & Ausrichten) und Reiter 2 (Körper-Ebenen).

Objekte (Szene „Fit-Studio“, Sammlung „Fit-Studio“):
  FS_Koerper   – der echte Spielkörper (body_<g>.glb), schreibgeschützt; Maske = Eckpunkt-Gruppe „FS_Verdeckt“ (1 = Haut ausgeblendet)
  FS_Teil      – Arbeitskopie des Teils (Nähte zusammengeführt, ohne Formschlüssel: geformt wird die Grundform)
  FS_Referenz  – optionales zweites Teil zum Vergleich (nicht auswählbar)
  FS_Vorschau_* – nur während der Prüfzeile (Stand/Kampfpose/Dünn/Breit): gerechnete Kopien, die Arbeitsdaten bleiben unberührt
"""
import json
import os
import time

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from . import core, poses

COLL = 'Fit-Studio'
SCENE = 'Fit-Studio'
BODY = 'FS_Koerper'
PART = 'FS_Teil'
REF = 'FS_Referenz'
PREV = 'FS_Vorschau_'
SAFE_MESH = 'FS_Teil_Sicherung'
MASK_VG = 'FS_Verdeckt'
CHECK_ATTR = 'FS_Pruefung'

# Zonen des Körpers (Reiter 2): Kennung → (Beschriftung, Spalte)
ZONES = (('kopf', 'Kopf'), ('hals', 'Hals'), ('schultern', 'Schultern'), ('brust', 'Brust'), ('bauch', 'Bauch'), ('ruecken', 'Rücken'),
         ('oberarm_l', 'Oberarm L'), ('oberarm_r', 'Oberarm R'), ('unterarm_l', 'Unterarm L'), ('unterarm_r', 'Unterarm R'),
         ('hand_l', 'Hand L'), ('hand_r', 'Hand R'), ('becken', 'Becken/Unterwäsche'),
         ('oberschenkel_l', 'Oberschenkel L'), ('oberschenkel_r', 'Oberschenkel R'), ('knie_l', 'Knie L'), ('knie_r', 'Knie R'),
         ('wade_l', 'Wade L'), ('wade_r', 'Wade R'), ('fuss_l', 'Fuß L'), ('fuss_r', 'Fuß R'))
ZONE_IDS = [z for z, _ in ZONES]

# Laufzeit-Daten (numpy) – gehen bei einem Neustart von Blender verloren, „Teil laden“ baut sie neu
C = {}


def P():
    """Pfade des Projekts (None, wenn der Projektordner nicht gefunden wird)."""
    root = core.find_root(project_pref())
    return core.Paths(root) if root else None


def project_pref():
    try:
        return bpy.context.preferences.addons[__package__].preferences.project_path
    except (KeyError, AttributeError):
        return ''


def fs():
    return bpy.context.scene.fit_studio if hasattr(bpy.context.scene, 'fit_studio') else None


def obj(name):
    return bpy.data.objects.get(name)


# ---------------------------------------------------------------- Szene
def ensure_scene(context):
    sc = bpy.data.scenes.get(SCENE)
    if sc is None:
        sc = bpy.data.scenes.new(SCENE)
        sc.unit_settings.system = 'METRIC'
    if context.window and context.window.scene != sc:
        old = context.window.scene
        copy_settings(getattr(old, 'fit_studio', None), sc.fit_studio)
        context.window.scene = sc
    col = bpy.data.collections.get(COLL)
    if col is None:
        col = bpy.data.collections.new(COLL)
    if col.name not in sc.collection.children:
        sc.collection.children.link(col)
    return sc, col


def deselect_all(context):
    for o in list(context.view_layer.objects):
        if o is not None:
            try:
                o.select_set(False)
            except RuntimeError:
                pass


def copy_settings(src, dst):
    """Auswahl und Regler beim Wechsel in die Szene „Fit-Studio“ mitnehmen (sonst stünden dort die Standardwerte)."""
    if src is None or dst is None or src == dst:
        return
    dst.loading = True
    try:
        for p in src.bl_rna.properties:
            k = p.identifier
            if k in ('rna_type', 'name', 'loading') or p.is_readonly or k.endswith('_grip'):
                continue
            try:
                setattr(dst, k, getattr(src, k))
            except (TypeError, AttributeError, ValueError):
                pass
    finally:
        dst.loading = False


def object_mode(context):
    ob = context.view_layer.objects.active if context.view_layer else None
    if ob is not None and ob.mode != 'OBJECT':
        try:
            bpy.ops.object.mode_set(mode='OBJECT')
        except RuntimeError:
            pass


def remove_obj(name):
    ob = bpy.data.objects.get(name)
    if ob is None:
        return
    me = ob.data if ob.type == 'MESH' else None
    bpy.data.objects.remove(ob, do_unlink=True)
    if me is not None and me.users == 0:
        bpy.data.meshes.remove(me)


def clear_previews():
    for o in [o for o in bpy.data.objects if o.name.startswith(PREV)]:
        remove_obj(o.name)


def import_glb(path, col, merge=False):
    """glTF einlesen, Fremdobjekte (Knochen-Formen, Skelett) wieder weg; Rückgabe: (Netz, Knochen-Köpfe {Name: Blender-Lage})."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path, merge_vertices=merge)
    new = [o for o in bpy.data.objects if o not in before]
    ob = max((o for o in new if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
    heads = {}
    for a in (o for o in new if o.type == 'ARMATURE'):
        for b in a.data.bones:
            heads[b.name] = np.array(a.matrix_world @ b.head_local)
    mw = ob.matrix_world.copy()
    ob.parent = None
    ob.matrix_world = mw
    for md in list(ob.modifiers):
        ob.modifiers.remove(md)
    for o in new:
        if o is not ob:
            for c in list(o.users_collection):
                c.objects.unlink(o)
            bpy.data.objects.remove(o, do_unlink=True)
    for c in list(ob.users_collection):
        c.objects.unlink(ob)
    col.objects.link(ob)
    if mw != Matrix.Identity(4):
        ob.data.transform(mw)
        ob.matrix_world = Matrix.Identity(4)
    return ob, heads


def coords(ob):
    a = np.empty(len(ob.data.vertices) * 3, np.float64)
    ob.data.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


def set_coords(ob, X):
    ob.data.vertices.foreach_set('co', np.ascontiguousarray(X, np.float64).ravel())
    ob.data.update()


def key_deltas(ob, names):
    kb = ob.data.shape_keys.key_blocks if ob.data.shape_keys else None
    n = len(ob.data.vertices)
    out = {}
    if not kb:
        return out
    b = np.empty(n * 3); kb[0].data.foreach_get('co', b); b = b.reshape(-1, 3)
    for nm in names:
        if nm in kb:
            a = np.empty(n * 3); kb[nm].data.foreach_get('co', a)
            out[nm] = a.reshape(-1, 3) - b
    return out


def group_weights(ob, bone_names):
    """Eckpunkt-Gruppen → (si n×4 Index in bone_names, sw n×4), stärkste vier, normiert."""
    n = len(ob.data.vertices)
    gi = {vg.index: bone_names.index(vg.name) for vg in ob.vertex_groups if vg.name in bone_names}
    si = np.zeros((n, 4), np.int32); sw = np.zeros((n, 4))
    for v in ob.data.vertices:
        ws = sorted(((g.weight, gi[g.group]) for g in v.groups if g.group in gi and g.weight > 1e-5), reverse=True)[:4]
        for k, (w, b) in enumerate(ws):
            si[v.index, k] = b; sw[v.index, k] = w
    s = sw.sum(1, keepdims=True)
    sw = np.where(s > 0, sw / np.maximum(s, 1e-9), 0)
    return si, sw


def tri_index(ob):
    me = ob.data
    me.calc_loop_triangles()
    T = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', T)
    return T.reshape(-1, 3)


# ---------------------------------------------------------------- Körper
def load_body(g, col):
    """Spielkörper einlesen (immer frisch aus body_<g>.glb) und die Rechen-Daten anlegen bzw. aus dem Zwischenspeicher holen."""
    paths = P()
    remove_obj(BODY)
    ob, heads = import_glb(os.path.join(paths.hero, f'body_{g}.glb'), col)
    ob.name = BODY
    ob.data.name = BODY
    cache = os.path.join(paths.cache, f'body_{g}.npz')
    P0 = coords(ob)
    K = key_deltas(ob, ['thin', 'weight', 'muscle'])
    if ob.data.shape_keys:
        ob.shape_key_clear()
    T = tri_index(ob)
    bones = list(poses.load(g)['body'][0]['bones'])
    J = [b for b in bones if b in {vg.name for vg in ob.vertex_groups}]
    dat = None
    if os.path.exists(cache):
        z = np.load(cache, allow_pickle=False)
        if z['P0'].shape == P0.shape and float(np.abs(z['P0'] - P0).max()) < 1e-6:
            dat = {k: z[k] for k in z.files}
    if dat is None:
        si, sw = group_weights(ob, J)
        zones = body_zones(ob, P0, si, sw, J, heads)
        hull = hull_tris(ob, P0, T)
        dat = dict(P0=P0, Kthin=K.get('thin', np.zeros_like(P0)), Kweight=K.get('weight', np.zeros_like(P0)),
                   Kmuscle=K.get('muscle', np.zeros_like(P0)), T=T, zones=zones, hull=hull, si=si, sw=sw)
        np.savez_compressed(cache, **dat)
    dat['J'] = J
    # Laufzeit-Gewichte (mit den beiden Finger-Gliedern und dem Daumen), wenn die Aufnahme dieselben Punkte trägt
    A = poses.load(g)
    rt = [m for m in A['body'] if m['n'] > 0]
    dat['rt'] = None
    if sum(m['n'] for m in rt) == len(P0):
        # Ruhelage der Aufnahme (Knochen = Bind-Lage) gegen den eingelesenen Körper: nur bei gleicher Reihenfolge die Laufzeit-Gewichte nehmen
        pos = np.vstack([poses.skin(m, {b: np.linalg.inv(m['boneInv'][i]) for i, b in enumerate(m['bones'])}) for m in rt]) @ poses.C3.T
        err = float(np.abs(pos - P0).max())
        C['rt_err_mm'] = round(err * 1000, 3)
        if err < 2e-3:
            dat['rt'] = rt
    C['body'] = dat
    C['body_g'] = g
    ob.hide_select = True
    ob.lock_location = ob.lock_rotation = ob.lock_scale = (True, True, True)
    ob.display_type = 'SOLID'
    ob.color = (0.93, 0.78, 0.68, 1)
    C['body_check'] = body_sample(ob)
    return ob


def body_sample(ob):
    n = len(ob.data.vertices)
    idx = np.linspace(0, n - 1, min(n, 600)).astype(int)
    return idx, coords(ob)[idx].copy(), n


def body_zones(ob, P0, si, sw, J, heads):
    """Zone je Körper-Eckpunkt aus dem stärksten Knochen (+ Lage: Brust/Bauch vorn, Rücken hinten, Knie um das Kniegelenk)."""
    dom = si[np.arange(len(si)), np.argmax(sw, 1)]
    name = np.array(J)[dom]
    z = np.full(len(P0), ZONE_IDS.index('becken'), np.int32)
    Z = ZONE_IDS.index

    def head(b, k=1):
        h = heads.get(b)
        return h[k] if h is not None else 0.0
    for i, nm in enumerate(name):
        s = 'l' if '_L_' in nm else 'r'
        y = P0[i, 1]; zz = P0[i, 2]
        if nm.endswith('Head'):
            z[i] = Z('kopf')
        elif nm.endswith('Neck'):
            z[i] = Z('hals')
        elif nm.endswith('Shoulder'):
            z[i] = Z('schultern')
        elif nm.endswith(('UpperChest', 'Chest')):
            z[i] = Z('brust') if y > head(nm) else Z('ruecken')
        elif nm.endswith('Spine'):
            z[i] = Z('bauch') if y > head(nm) else Z('ruecken')
        elif nm.endswith('Hips'):
            z[i] = Z('becken')
        elif nm.endswith('UpperArm'):
            z[i] = Z(f'oberarm_{s}')
        elif nm.endswith('LowerArm'):
            z[i] = Z(f'unterarm_{s}')
        elif nm.endswith(('Hand', 'Middle1')) or 'Thumb' in nm or 'Middle1_' in nm:
            z[i] = Z(f'hand_{s}')
        elif nm.endswith(('UpperLeg', 'LowerLeg')):
            kz = head(nm.replace('UpperLeg', 'LowerLeg'), 2)
            if abs(zz - kz) < 0.06:
                z[i] = Z(f'knie_{s}')
            else:
                z[i] = Z(f'oberschenkel_{s}') if nm.endswith('UpperLeg') else Z(f'wade_{s}')
        elif nm.endswith(('Foot', 'ToeBase')):
            z[i] = Z(f'fuss_{s}')
    return z


def hull_tris(ob, P0, T):
    """Außenhülle für Abstandsmessungen: Unterwäsche-Flächen, vor denen (entlang der Normale, ≤ 12 mm) weitere Unterwäsche liegt, fallen weg
    (die Wäsche ist eine Doppelschale mit Innenlage – wie wearraw.single_hull)."""
    me = ob.data
    under = {i for i, m in enumerate(me.materials) if m and 'Underwear' in m.name}
    me.calc_loop_triangles()
    mi = np.empty(len(me.loop_triangles), np.int32)
    me.loop_triangles.foreach_get('material_index', mi)
    keep = np.ones(len(T), bool)
    if under:
        uw = np.array([m in under for m in mi])
        bvh = BVHTree.FromPolygons([tuple(p) for p in P0], [tuple(t) for t in T[uw]])
        for k in np.nonzero(uw)[0]:
            a, b, c = P0[T[k]]
            n = np.cross(b - a, c - a)
            ln = np.linalg.norm(n)
            if ln < 1e-12:
                continue
            n /= ln
            o = (a + b + c) / 3 + n * 0.0002
            if bvh.ray_cast(Vector(o), Vector(n), 0.012)[0] is not None:
                keep[k] = False
    return keep


def body_guard():
    """Schutz: Lage oder Punktzahl des Körpers verändert → sofort zurück (der Körper ist nur Referenz)."""
    ob = obj(BODY)
    dat = C.get('body')
    if ob is None or dat is None or 'body_check' not in C:
        return None
    idx, ref, n = C['body_check']
    if len(ob.data.vertices) != n:
        # Struktur geändert (Löschen, Remesh): Körper neu laden
        g = C.get('body_g', 'male')
        col = bpy.data.collections.get(COLL)
        vg = mask_get_hidden()
        load_body(g, col)
        mask_set_hidden(vg)
        return 'Der Körper ist geschützt – die Änderung wurde rückgängig gemacht.'
    if ob.data.shape_keys:
        ob.shape_key_clear()
    cur = coords(ob)[idx]
    if float(np.abs(cur - ref).max()) > 1e-7:
        set_coords(ob, dat['P0'])
        return 'Der Körper ist geschützt – Verformungen am Körper wurden zurückgesetzt.'
    if tuple(ob.matrix_world.translation) != (0.0, 0.0, 0.0) or ob.matrix_world != Matrix.Identity(4):
        ob.matrix_world = Matrix.Identity(4)
    return None


# ---------------------------------------------------------------- Teil
def load_part(context, part, ref=None):
    """Teil laden: Sicherung (einmalig), Arbeitskopie, Körper, Entwurf, Maske, Lage. Rückgabe: Meldungen."""
    paths = P()
    msgs = []
    object_mode(context)
    sc, col = ensure_scene(context)
    context = bpy.context        # nach dem Szenenwechsel den frischen Kontext nehmen
    clear_previews()
    for nm in (PART, REF):
        remove_obj(nm)
    made = core.ensure_backup(paths, part)
    if made:
        msgs.append('Sicherung angelegt: ' + ', '.join(made))
    d = core.prepare_draft(paths, part)
    body = load_body(part.g, col)
    ob, _ = import_glb(os.path.join(d, 'quelle.glb'), col, merge=True)
    ob.name = PART
    ob.data.name = PART
    K0 = key_deltas(ob, core.KEYS)
    if ob.data.shape_keys:
        ob.shape_key_clear()
    dat = C['body']
    si, sw = group_weights(ob, dat['J'])
    Pq = coords(ob)
    C['part'] = dict(part=part, K0=K0, si=si, sw=sw, Pq=Pq.copy(), T=tri_index(ob))
    # Sicherung der Netz-Struktur (gegen Löschen/Remesh/Dyntopo)
    old = bpy.data.meshes.get(SAFE_MESH)
    if old is not None:
        bpy.data.meshes.remove(old)
    safe = ob.data.copy(); safe.name = SAFE_MESH; safe.use_fake_user = True
    C['part_n'] = len(ob.data.vertices)
    meta = core.draft_meta(paths, part)
    ent = os.path.join(d, 'entwurf.npz')
    if os.path.exists(ent):
        z = np.load(ent)
        if z['P'].shape == Pq.shape:
            set_coords(ob, z['P'])
            msgs.append('Entwurf geladen (' + meta.get('zeit', '?') + ')')
        else:
            msgs.append('Entwurf passt nicht mehr zur Quelldatei – Original geladen')
    C['last_good'] = coords(ob).copy()
    # Hut-Frisur: Bau-Bericht für die Kappe
    if part.kind == 'haar':
        rep = os.path.join(paths.root, 'qa_tmp', 'c495', 'wear', part.stem, f'{part.stem}_c.json')
        meta['tris_hair'] = json.load(open(rep, encoding='utf-8')).get('tris_hair') if os.path.exists(rep) else None
    meta.update(nv=len(Pq), datei=part.file)
    core.save_json(os.path.join(d, 'meta.json'), meta)
    ob.color = (0.55, 0.62, 0.78, 1)
    f = fs()
    f.loading = True
    try:
        f.loaded_file = part.file
        f.loaded_stem = part.stem
        f.loaded_kind = part.kind
        f.loaded_label = part.label
        f.pose = 'GRUND'; f.build = 'NORMAL'
        f.gewicht = 0.0; f.statur = 0.0
    finally:
        f.loading = False
    C['checking'] = False
    C.pop('bvh_rest', None); C.pop('poke_hash', None); C.pop('twins', None); C.pop('pokes', None)
    # Lage (Hüte, Zubehör)
    lage = os.path.join(d, 'lage.json')
    L = json.load(open(lage, encoding='utf-8')) if os.path.exists(lage) else {}
    f.loading = True
    try:
        f.move = L.get('move', (0, 0, 0)); f.turn = L.get('turn', (0, 0, 0)); f.grow = L.get('grow', 100.0)
    finally:
        f.loading = False
    apply_transform()
    # Maske (Reiter 2)
    mask_init(part)
    if ref:
        load_reference(ref)
    deselect_all(context)
    ob.select_set(True)
    context.view_layer.objects.active = ob
    frame_view(context, ob)
    if f.show_pokes:
        refresh_pokes(force=True)
    if part.kind == 'kopf' and part.stem.startswith('hat_'):
        msgs.append('Hinweis: Die Hut-Frisuren richten sich nach Stroh- und Piratenhut – nach großen Änderungen dort die Frisuren mit Hut prüfen.')
    return msgs


def load_reference(part):
    col = bpy.data.collections.get(COLL)
    remove_obj(REF)
    paths = P()
    src = os.path.join(paths.wear, part.file + '.glb')
    if not os.path.exists(src):
        return
    ob, _ = import_glb(src, col, merge=True)
    ob.name = REF
    ob.data.name = REF
    K = key_deltas(ob, core.KEYS)
    if ob.data.shape_keys:
        ob.shape_key_clear()
    si, sw = group_weights(ob, C['body']['J'])
    C['ref'] = dict(part=part, K0=K, si=si, sw=sw)
    ob.hide_select = True
    ob.color = (0.75, 0.62, 0.42, 1)


def part_guard():
    """Schutz der Arbeitskopie: Punktzahl geändert (Löschen, Remesh, Dyntopo) → Struktur und letzte gute Lage zurück."""
    ob = obj(PART)
    if ob is None or 'part_n' not in C:
        return None
    if ob.mode == 'SCULPT':
        so = bpy.context.sculpt_object
        if so is not None and getattr(so, 'use_dynamic_topology_sculpting', False):
            try:
                bpy.ops.sculpt.dynamic_topology_toggle()
            except RuntimeError:
                pass
            return 'Dynamische Topologie ist im Fit-Studio gesperrt (sie zerstört UV und Morphs).'
    if len(ob.data.vertices) != C['part_n']:
        mode = ob.mode
        if mode != 'OBJECT':
            bpy.ops.object.mode_set(mode='OBJECT')
        safe = bpy.data.meshes.get(SAFE_MESH)
        if safe is not None:
            old = ob.data
            ob.data = safe.copy()
            ob.data.name = PART
            if old.users == 0:
                bpy.data.meshes.remove(old)
            set_coords(ob, C['last_good'])
        return 'Werkzeuge, die die Netz-Struktur ändern (Löschen, Remesh), sind gesperrt – zurückgesetzt.'
    if ob.data.shape_keys and ob.mode == 'OBJECT':
        ob.shape_key_clear()
    return None


def remember_good():
    ob = obj(PART)
    if ob is not None and 'part_n' in C and len(ob.data.vertices) == C['part_n'] and ob.mode in ('OBJECT', 'SCULPT'):
        if ob.mode == 'OBJECT':
            C['last_good'] = coords(ob).copy()


def part_points_world(ob):
    """Punkte des Teils mit der Lage (Hüte/Zubehör: Verschieben/Drehen/Skalieren) – das, was exportiert wird."""
    X = coords(ob)
    M = np.array(ob.matrix_world)
    return X @ M[:3, :3].T + M[:3, 3]


# ---------------------------------------------------------------- Lage (Hüte, Zubehör)
def pivot():
    """Drehpunkt: Schädelmitte des Körpers (body_<g>_marks.json)."""
    g = C.get('body_g', 'male')
    mk = json.load(open(os.path.join(P().hero, f'body_{g}_marks.json'), encoding='utf-8'))
    c = mk['skull']['c']
    return Vector((c[0], -c[2], c[1]))


def apply_transform():
    f = fs()
    ob = obj(PART)
    if f is None or ob is None:
        return
    if f.loaded_kind != 'kopf':
        ob.matrix_world = Matrix.Identity(4)
        return
    pv = pivot()
    m = Vector(f.move) * 0.01
    from mathutils import Euler
    R = Euler((np.radians(f.turn[0]), np.radians(f.turn[1]), np.radians(f.turn[2])), 'XYZ').to_matrix().to_4x4()
    S = Matrix.Scale(f.grow / 100.0, 4)
    ob.matrix_world = Matrix.Translation(pv + m) @ R @ S @ Matrix.Translation(-pv)


def apply_transform_and_check():
    apply_transform()
    if C.get('checking'):
        update_check()
    else:
        refresh_pokes(force=True)


# ---------------------------------------------------------------- Pinsel (Reiter 1)
BRUSHES = {
    'ZIEHEN': ('Grab', None, 'Ziehen'),
    'WEITER': ('Inflate/Deflate', 'INFLATE', 'Weiter'),
    'ENGER': ('Inflate/Deflate', 'DEFLATE', 'Enger'),
    'GLAETTEN': ('Smooth', None, 'Glätten'),
}


def activate_brush(context, asset, lib_file):
    try:
        bpy.ops.brush.asset_activate(asset_library_type='ESSENTIALS', asset_library_identifier='',
                                     relative_asset_identifier=f'brushes/{lib_file}/Brush/{asset}')
        return True
    except Exception as e:
        print('[Fit-Studio] Pinsel', asset, e)
        return False


def sculpt_settings(context):
    f = fs()
    ts = context.tool_settings
    sc = ts.sculpt
    br = sc.brush if sc else None
    ups = getattr(sc, 'unified_paint_settings', None) or getattr(ts, 'unified_paint_settings', None)
    if br is not None:
        br.size = int(f.brush_size)
        br.strength = f.brush_strength
    if ups is not None:
        ups.size = int(f.brush_size)
        ups.strength = f.brush_strength
    ob = obj(PART)
    if ob is not None:
        ob.data.use_mirror_x = f.mirror_x
        if hasattr(ob, 'use_mesh_mirror_x'):
            ob.use_mesh_mirror_x = f.mirror_x
    if sc is not None and hasattr(sc, 'use_symmetry_x'):
        sc.use_symmetry_x = f.mirror_x


def start_brush(context, mode):
    ob = obj(PART)
    if ob is None:
        return 'Erst ein Teil laden.'
    leave_check(context)
    object_mode(context)
    deselect_all(context)
    ob.hide_set(False)
    ob.select_set(True)
    context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='SCULPT')
    asset, direction, label = BRUSHES[mode]
    activate_brush(context, asset, 'essentials_brushes-mesh_sculpt.blend')
    br = context.tool_settings.sculpt.brush
    if br is not None and direction:
        try:
            br.direction = direction
        except TypeError:
            pass
    sculpt_settings(context)
    fs().active_brush = mode
    return None


def stop_brush(context):
    ob = obj(PART)
    if ob is not None and ob.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    fs().active_brush = 'NONE'
    remember_good()


# ---------------------------------------------------------------- Prüfzeile (Stand / Kampfpose / Dünn / Normal / Breit)
def morph_mix(f):
    """Körper-Regler wie im Spiel: Gewicht < 0 → thin, > 0 → weight; Statur → muscle."""
    w = {'thin': 0.0, 'weight': 0.0, 'muscle': 0.0}
    gw = f.gewicht
    if f.build == 'DUENN':
        gw = -1.0
    elif f.build == 'BREIT':
        gw = 1.0
    if gw < 0:
        w['thin'] = -gw
    else:
        w['weight'] = gw
    w['muscle'] = f.statur if f.build == 'NORMAL' else (0.5 if f.build == 'BREIT' else 0.0)
    return w


def checking(f):
    return f.pose != 'GRUND' or f.build != 'NORMAL' or abs(f.gewicht) > 1e-4 or f.statur > 1e-4


def frame_D(g, pose):
    """Verformung je Körper-Knochen (Blender-Raum, 4×4) für Stand/Kampfpose aus der Aufnahme (Säbel: hafen/kampf)."""
    A = poses.load(g)
    fr = A['frames']['w_saebel:hafen' if pose == 'STAND' else 'w_saebel:kampf']
    W = poses.bones_for(fr, {})
    m0 = A['body'][0]
    out = {}
    for i, b in enumerate(m0['bones']):
        Wb = W.get(b)
        if Wb is None:
            continue
        out[b] = poses.C4 @ (Wb @ m0['boneInv'][i] @ m0['bind']) @ poses.C4T
    return out, W, A


def deform(X, si, sw, names, D):
    Sm = np.stack([D.get(n, np.eye(4)) for n in names])
    return poses.skin_weights(si, sw, X, Sm)


def preview_obj(name, src):
    ob = obj(name)
    if ob is None:
        me = src.data.copy()
        me.name = name
        ob = bpy.data.objects.new(name, me)
        bpy.data.collections[COLL].objects.link(ob)
        ob.hide_select = True
        ob.color = src.color
        for md in src.modifiers:
            if md.type == 'MASK':
                m2 = ob.modifiers.new(md.name, 'MASK'); m2.vertex_group = md.vertex_group; m2.invert_vertex_group = md.invert_vertex_group
                m2.show_viewport = md.show_viewport
    return ob


def update_check(context=None):
    """Prüf-Ansicht neu rechnen (Körper, Teil, Referenz) – die Arbeitsdaten werden nur gelesen."""
    f = fs()
    body, part = obj(BODY), obj(PART)
    if f is None or body is None or part is None or 'body' not in C or 'part' not in C:
        return
    if not checking(f):
        leave_check(context or bpy.context)
        return
    if part.mode != 'OBJECT':
        stop_brush(context or bpy.context)
    dat = C['body']
    w = morph_mix(f)
    Pb = dat['P0'] + w['thin'] * dat['Kthin'] + w['weight'] * dat['Kweight'] + w['muscle'] * dat['Kmuscle']
    Pp = part_points_world(part)
    K0 = C['part']['K0']
    for k, v in w.items():
        if v and k in K0:
            Pp = Pp + v * K0[k]
    ref = obj(REF)
    Pr = None
    if ref is not None and 'ref' in C:
        Pr = coords(ref)
        for k, v in w.items():
            if v and k in C['ref']['K0']:
                Pr = Pr + v * C['ref']['K0'][k]
    if f.pose != 'GRUND':
        D, W, A = frame_D(C['body_g'], f.pose)
        if dat.get('rt') is not None:
            # Laufzeit-Gewichte (mit Finger-Gliedern): Körper exakt wie im Spiel
            off = 0; parts = []
            for m in dat['rt']:
                n = m['n']
                Sm = np.stack([poses.C4 @ ((W.get(b) if W.get(b) is not None else np.eye(4)) @ m['boneInv'][i] @ m['bind']) @ poses.C4T
                               for i, b in enumerate(m['bones'])])
                parts.append(poses.skin_weights(m['si'], m['sw'], Pb[off:off + n], Sm))
                off += n
            Pb = np.vstack(parts)
        else:
            Pb = deform(Pb, dat['si'], dat['sw'], dat['J'], D)
        Pp = deform(Pp, C['part']['si'], C['part']['sw'], dat['J'], D)
        if Pr is not None:
            Pr = deform(Pr, C['ref']['si'], C['ref']['sw'], dat['J'], D)
    pb = preview_obj(PREV + 'Koerper', body)
    pp = preview_obj(PREV + 'Teil', part)
    set_coords(pb, Pb)
    pp.matrix_world = Matrix.Identity(4)
    set_coords(pp, Pp)
    body.hide_set(True); part.hide_set(True)
    if Pr is not None:
        pr = preview_obj(PREV + 'Referenz', ref)
        set_coords(pr, Pr)
        ref.hide_set(True)
    if f.show_pokes:
        paint_pokes(pp, Pp, Pb)
    C['checking'] = True


def leave_check(context):
    if not C.get('checking'):
        return
    clear_previews()
    for nm in (BODY, PART, REF):
        o = obj(nm)
        if o is not None:
            o.hide_set(False)
    C['checking'] = False
    f = fs()
    if f is not None and f.show_pokes:
        refresh_pokes(force=True)


def body_bvh(Pb):
    dat = C['body']
    T = dat['T'][dat['hull']]
    return BVHTree.FromPolygons([tuple(p) for p in Pb], [tuple(t) for t in T])


def signed_dist(X, bvh):
    """Abstand über (+) bzw. unter (−) der Hautoberfläche und das nächste Hüllen-Dreieck je Punkt (−1: nichts in 8 cm)."""
    sd = np.full(len(X), 1.0)
    tri = np.full(len(X), -1, np.int64)
    for i, p in enumerate(X):
        loc, nor, ti, d = bvh.find_nearest(Vector(p), 0.08)
        if loc is None:
            continue
        s = 1.0 if (Vector(p) - loc).dot(nor) >= 0 else -1.0
        sd[i] = s * d
        tri[i] = ti
    return sd, tri


def paint_pokes(ob, X, Pb, bvh=None):
    """Farbe je Punkt: rot = sichtbare Haut sticht durch (Stoff < 0,5 mm über oder in der Haut), orange = knapp (< 2 mm), blau = weit weg
    (> 3 cm). Haut, die das Teil im Spiel ausblendet (Reiter 2), zählt nicht – dort kann nichts durchstechen."""
    bvh = bvh or body_bvh(Pb)
    sd, tri = signed_dist(X, bvh)
    hidden = np.zeros(len(C['body']['P0']), bool)
    hc = C.get('hidden_cache')
    if hc is None or hc[0] != C.get('mask_ver'):
        hc = C['hidden_cache'] = (C.get('mask_ver'), mask_get_hidden())
    hid = hc[1]
    hidden[hid[hid < len(hidden)]] = True
    HT = C['body']['T'][C['body']['hull']]
    masked = np.zeros(len(X), bool)
    ok = tri >= 0
    masked[ok] = hidden[HT[tri[ok]]].all(1)
    sd = np.where(masked, np.maximum(sd, 0.0021), sd)
    me = ob.data
    a = me.color_attributes.get(CHECK_ATTR) or me.color_attributes.new(CHECK_ATTR, 'FLOAT_COLOR', 'POINT')
    col = np.tile(np.array([0.82, 0.82, 0.82, 1.0]), (len(X), 1))
    kind = fs().loaded_kind
    if kind == 'kleidung':
        col[sd > 0.03] = (0.35, 0.55, 1.0, 1)
    col[sd < 0.002] = (1.0, 0.55, 0.1, 1)
    col[sd < 0.0005] = (0.95, 0.08, 0.06, 1)
    a.data.foreach_set('color', col.ravel())
    me.color_attributes.active_color = a
    me.update()
    n_red = int((sd < 0.0005).sum())
    C['pokes'] = (n_red, int(((sd >= 0.0005) & (sd < 0.002)).sum()), float(sd.min()))
    set_shading_attr(True)
    return n_red


def refresh_pokes(force=False):
    """Live-Prüfung in der Grundhaltung (gedrosselt vom Zeitgeber)."""
    f = fs()
    ob = obj(PART)
    if f is None or ob is None or 'body' not in C or C.get('checking'):
        return
    if not f.show_pokes:
        return
    if ob.mode == 'SCULPT':
        ob.update_from_editmode() if hasattr(ob, 'update_from_editmode') else None
    X = part_points_world(ob)
    h = hash(X[::37].round(5).tobytes())
    if not force and C.get('poke_hash') == h:
        return
    C['poke_hash'] = h
    bvh = C.get('bvh_rest')
    if bvh is None:
        bvh = C['bvh_rest'] = body_bvh(C['body']['P0'])
    paint_pokes(ob, X, C['body']['P0'], bvh)


def set_shading_attr(on):
    for win in bpy.context.window_manager.windows:
        for area in win.screen.areas:
            if area.type == 'VIEW_3D':
                sh = area.spaces.active.shading
                if on:
                    if sh.type not in ('SOLID',):
                        sh.type = 'SOLID'
                    sh.color_type = 'VERTEX' if hasattr(sh, 'color_type') and 'VERTEX' in [i.identifier for i in sh.bl_rna.properties['color_type'].enum_items] else 'ATTRIBUTE'
                else:
                    sh.color_type = 'OBJECT'


def frame_view(context, ob):
    for area in (context.screen.areas if context.screen else []):
        if area.type == 'VIEW_3D':
            reg = next((r for r in area.regions if r.type == 'WINDOW'), None)
            if reg is None:
                continue
            with context.temp_override(area=area, region=reg):
                try:
                    bpy.ops.view3d.view_selected()
                except RuntimeError:
                    pass


# ---------------------------------------------------------------- Reiter 2: Haut-Maske
def mask_vg(create=True):
    ob = obj(BODY)
    if ob is None:
        return None
    vg = ob.vertex_groups.get(MASK_VG)
    if vg is None and create:
        vg = ob.vertex_groups.new(name=MASK_VG)
    return vg


def mask_get_hidden():
    ob = obj(BODY)
    vg = mask_vg(False)
    if ob is None or vg is None:
        return np.zeros(0, np.int64)
    gi = vg.index
    out = [v.index for v in ob.data.vertices for g in v.groups if g.group == gi and g.weight >= 0.5]
    return np.array(sorted(out), np.int64)


def mask_set_hidden(idx):
    ob = obj(BODY)
    if ob is None:
        return
    vg = mask_vg()
    n = len(ob.data.vertices)
    vg.remove(list(range(n)))
    idx = [int(i) for i in idx if 0 <= int(i) < n]
    if idx:
        vg.add(idx, 1.0, 'REPLACE')
    ob.data.update()
    C['mask_ver'] = time.time()


def mask_init(part):
    """Maske beim Laden: Live-Abdeckung des Teils (enthält frühere Handarbeit). Merkt sich den Stand für die Handarbeits-Differenz."""
    paths = P()
    ob = obj(BODY)
    md = ob.modifiers.get('FS_Spielansicht') or ob.modifiers.new('FS_Spielansicht', 'MASK')
    md.vertex_group = MASK_VG
    md.invert_vertex_group = True
    if not part.masks:
        mask_set_hidden([])
        md.show_viewport = False
        C['mask_live'] = np.zeros(0, np.int64)
        return
    js = core.live_json(paths, part)
    cov = np.array(js.get('cover') or [], np.int64)
    lin = js.get('lining') or []
    if lin:
        cov = np.union1d(cov, np.array([l[0] for l in lin], np.int64))
    C['mask_live'] = np.array(sorted(set(cov.tolist())), np.int64)
    d = core.draft_dir(paths, part)
    mj = os.path.join(d, 'maske.json')
    M = json.load(open(mj, encoding='utf-8')) if os.path.exists(mj) else {}
    hidden = set(C['mask_live'].tolist())
    C['force_hide'] = set(M.get('force_hide') or [])
    C['force_show'] = set(M.get('force_show') or [])
    # Entwurf: offene Handarbeit seit dem letzten „Ins Spiel übernehmen“
    hidden = (hidden | set(M.get('pending_hide') or [])) - set(M.get('pending_show') or [])
    mask_set_hidden(sorted(hidden))
    md.show_viewport = fs().game_view


def mask_deltas():
    """Handarbeit an der Maske: (force_hide, force_show) für den Export, (pending_hide, pending_show) seit dem Laden."""
    eff = set(mask_get_hidden().tolist())
    live = set(C.get('mask_live', np.zeros(0)).tolist())
    ph, ps = eff - live, live - eff
    fh = (set(C.get('force_hide', set())) | ph) - ps
    fsh = (set(C.get('force_show', set())) | ps) - ph
    return sorted(fh), sorted(fsh), sorted(ph), sorted(ps)


def twin_groups():
    if 'twins' in C:
        return C['twins']
    P0 = C['body']['P0']
    _, inv = np.unique(np.round(P0 / 1e-5).astype(np.int64), axis=0, return_inverse=True)
    inv = inv.ravel()
    T = C['body']['T']
    E = np.unique(np.sort(inv[np.vstack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])], 1), axis=0)
    E = E[E[:, 0] != E[:, 1]]
    C['twins'] = (inv, E)
    return C['twins']


def mask_ring(delta):
    inv, E = twin_groups()
    nG = int(inv.max()) + 1
    h = np.zeros(nG, bool)
    hid = mask_get_hidden()
    h[inv[hid]] = True
    if delta > 0:
        add = h.copy()
        add[E[h[E[:, 0]], 1]] = True; add[E[h[E[:, 1]], 0]] = True
        h = add
    else:
        keep = h.copy()
        keep[E[~h[E[:, 1]], 0]] = False; keep[E[~h[E[:, 0]], 1]] = False
        h = keep
    mask_set_hidden(np.nonzero(h[inv])[0])


def mask_zone(zid, hide):
    z = C['body']['zones']
    hid = set(mask_get_hidden().tolist())
    sel = set(np.nonzero(z == ZONE_IDS.index(zid))[0].tolist())
    hid = hid | sel if hide else hid - sel
    mask_set_hidden(sorted(hid))


def zone_state(zid):
    """Anteil ausgeblendeter Punkte einer Zone (0 … 1), je Masken-Stand einmal für alle Zonen gerechnet."""
    if 'body' not in C:
        return 0.0
    if 'mask_cache' not in C or C['mask_cache'][0] != C.get('mask_ver'):
        z = C['body']['zones']
        h = np.zeros(len(z), bool)
        hid = mask_get_hidden()
        h[hid[hid < len(z)]] = True
        tot = np.bincount(z, minlength=len(ZONE_IDS)).astype(float)
        on = np.bincount(z[h], minlength=len(ZONE_IDS)).astype(float)
        C['mask_cache'] = (C.get('mask_ver'), np.where(tot > 0, on / np.maximum(tot, 1), 0.0))
    return float(C['mask_cache'][1][ZONE_IDS.index(zid)])


def bump_mask():
    C['mask_ver'] = time.time()


def mask_holes():
    """Ausgeblendete Haut ohne Stoff darüber (Strahl entlang der Hautnormale wie cover_of, 7 cm): dort sähe man durch die Figur."""
    part = obj(PART)
    body = obj(BODY)
    if part is None or body is None:
        return []
    X = part_points_world(part)
    T = C['part']['T']
    bvh = BVHTree.FromPolygons([tuple(p) for p in X], [tuple(t) for t in T])
    P0 = C['body']['P0']
    me = body.data
    N = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('normal', N); N = N.reshape(-1, 3)
    out = []
    for i in mask_get_hidden():
        o = Vector(P0[i] - N[i] * 0.02)
        if bvh.ray_cast(o, Vector(N[i]), 0.09)[0] is None:
            out.append(int(i))
    return out


def start_mask_paint(context, hide):
    body = obj(BODY)
    if body is None:
        return 'Erst ein Teil laden.'
    leave_check(context)
    object_mode(context)
    body.hide_select = False
    body.hide_set(False)
    deselect_all(context)
    body.select_set(True)
    context.view_layer.objects.active = body
    vg = mask_vg()
    body.vertex_groups.active_index = vg.index
    md = body.modifiers.get('FS_Spielansicht')
    if md:
        md.show_viewport = False
    part = obj(PART)
    if part is not None:
        part.display_type = 'WIRE'
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    activate_brush(context, 'Set Weight', 'essentials_brushes-mesh_weight.blend')
    ts = context.tool_settings
    wp = ts.weight_paint
    br = wp.brush
    val = 1.0 if hide else 0.0
    ups = getattr(wp, 'unified_paint_settings', None) or getattr(ts, 'unified_paint_settings', None)
    f = fs()
    if br is not None:
        br.weight = val
        br.size = int(f.mask_size)
        br.strength = 1.0
    if ups is not None:
        ups.weight = val
        ups.size = int(f.mask_size)
    body.data.use_mirror_x = f.mask_mirror
    if hasattr(wp, 'use_symmetry_x'):
        wp.use_symmetry_x = f.mask_mirror
    f.mask_brush = 'HIDE' if hide else 'SHOW'
    return None


def stop_mask_paint(context):
    body = obj(BODY)
    if body is not None and body.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    if body is not None:
        body.hide_select = True
        md = body.modifiers.get('FS_Spielansicht')
        if md:
            md.show_viewport = fs().game_view
    part = obj(PART)
    if part is not None:
        part.display_type = 'SOLID'
    fs().mask_brush = 'NONE'
    bump_mask()


# ---------------------------------------------------------------- Entwurf
def save_draft():
    """Arbeitsstand sichern: Grundform, Lage, Maske (+ Versionen, die letzten zehn bleiben)."""
    f = fs()
    paths = P()
    part = C['part']['part']
    ob = obj(PART)
    if ob.mode == 'SCULPT':
        bpy.ops.object.mode_set(mode='OBJECT'); bpy.ops.object.mode_set(mode='SCULPT')
    d = core.draft_dir(paths, part)
    X = coords(ob)
    np.savez_compressed(os.path.join(d, 'entwurf.npz'), P=X)
    stamp = time.strftime('%Y%m%d-%H%M%S')
    np.savez_compressed(os.path.join(d, 'versionen', f'entwurf_{stamp}.npz'), P=X)
    core.keep_versions(d)
    core.save_json(os.path.join(d, 'lage.json'), {'move': list(f.move), 'turn': list(f.turn), 'grow': f.grow})
    fh, fsh, ph, ps = mask_deltas()
    core.save_json(os.path.join(d, 'maske.json'), {'force_hide': sorted(C.get('force_hide', set())), 'force_show': sorted(C.get('force_show', set())),
                                                   'pending_hide': ph, 'pending_show': ps})
    meta = core.draft_meta(paths, part)
    meta['zeit'] = time.strftime('%Y-%m-%d %H:%M')
    meta['bewegt_mm'] = round(float(np.linalg.norm(X - C['part']['Pq'], axis=1).max()) * 1000, 2)
    core.save_json(os.path.join(d, 'meta.json'), meta)
    C['last_good'] = X.copy()
    return meta


def export_job(live):
    """Auftrag für den Hintergrund-Export schreiben; Rückgabe: (auftrag.json, Zwischenordner)."""
    paths = P()
    part = C['part']['part']
    save_draft()
    ob = obj(PART)
    d = core.draft_dir(paths, part)
    stage = os.path.join(paths.stage, part.file)
    os.makedirs(paths.stage, exist_ok=True)
    pos = os.path.join(d, 'export_punkte.npy')
    np.save(pos, part_points_world(ob))
    fh, fsh, _, _ = mask_deltas()
    meta = core.draft_meta(paths, part)
    job = dict(root=paths.root, file=part.file, stem=part.stem, g=part.g, cat=part.cat, kind=part.kind, quelle=os.path.join(d, 'quelle.glb'),
               pos=pos, out=stage, force_hide=fh if part.masks else [], force_show=fsh if part.masks else [],
               orig_json=core.live_json(paths, part), tris_hair=meta.get('tris_hair'), live=live)
    jp = os.path.join(d, 'auftrag.json')
    core.save_json(jp, job)
    return jp, stage


def after_live(job_ok):
    """Nach „Ins Spiel übernehmen“: Handarbeit an der Maske gilt jetzt als Live-Stand."""
    if not job_ok or 'part' not in C:
        return
    fh, fsh, _, _ = mask_deltas()
    C['force_hide'], C['force_show'] = set(fh), set(fsh)
    C['mask_live'] = mask_get_hidden()
    paths = P()
    part = C['part']['part']
    d = core.draft_dir(paths, part)
    core.save_json(os.path.join(d, 'maske.json'), {'force_hide': fh, 'force_show': fsh, 'pending_hide': [], 'pending_show': []})
