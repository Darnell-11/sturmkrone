# 4.9.8c-2: Export der Gold-Master-Schiffe als GLB (wird von build_fregatte.py mit SK_EXPORT=1 ausgeführt).
#
# Inhalt der Datei (Knoten-Namen sind der Vertrag mit src/entities/ship/goldMasterModel.ts):
#   body        Außenhaut, Schanzkleid, Kiel, Heck, Decks, Kajüten-Raumschale, Beschläge (Materialien gm_wood / gm_deck / gm_iron / gm_gold)
#   dach        alles über der Kajüte (Achterdeck-Planken, Brustwehr, Glocke …): das Spiel blendet es beim Betreten der Kajüte aus
#   unterdeck   Unterdeck (Spanten, Balken, Wegerung, Niedergang)
#   glas        Fensterscheiben (gm_glass – das Spiel setzt das Fensterglas der Heckgalerie ein)
#   lidR_i/lidL_i  Pfortendeckel, Ursprung im Scharnier (Achse z), geschlossen; offen = Drehung um z mit Seite · 96°
#   gate_R/gate_L  herausnehmbares Schanzkleid-Stück am Zugang (Gangway)
#   fern        Fern-Modell (> 140 m), ≤ 28 k Dreiecke, ohne Innenraum
#   kollision   grobe Außenhülle bis zur Reling (200 – 600 Dreiecke), nicht sichtbar
#   anker/truhe Requisiten aus dem Meshy-Pool (verkleinert), eigene Materialien pa_anker / pa_truhe
# COLOR_0: RGB = Verwitterung × Umgebungsverdeckung / BAKE_GAIN, A = (Anstrich-Zone + 0,5) / 16. Das Spiel färbt je Zone nach dem ShipLook.
import os, math
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

BAKE_GAIN = 1.25


# ---------------------------------------------------------------- Netz-Werkzeuge (MB-Ebene)
def mb_take(mb, pred, name):
    """Flächen mit pred(Mitte, Fläche) aus mb herauslösen → neues MB (eigene Eckpunkte)"""
    out = MB(name); remap = {}
    keep = []
    for f in mb.F:
        idx = f[0]
        c = [sum(mb.Vs[i][k] for i in idx) / len(idx) for k in range(3)]
        if pred(c, f):
            ni = []
            for i in idx:
                if i not in remap:
                    remap[i] = len(out.Vs); out.Vs.append(mb.Vs[i])
                ni.append(remap[i])
            out.F.append((tuple(ni), f[1], f[2], f[3]))
        else:
            keep.append(f)
    mb.F = keep
    mb_compact(mb)
    return out


def mb_compact(mb):
    used = sorted(set(i for f in mb.F for i in f[0]))
    if len(used) == len(mb.Vs): return
    m = {o: n for n, o in enumerate(used)}
    mb.Vs = [mb.Vs[o] for o in used]
    mb.F = [(tuple(m[i] for i in f[0]), f[1], f[2], f[3]) for f in mb.F]


def mb_concat(name, parts):
    out = MB(name)
    for p in parts: out.extend(p)
    return out


def roof_pred(c, f):
    """über der Kajüte: Oberkante des Achterdecks, im Kastell, innerhalb der Kajütenwände (+10 cm); 4.9.8c-2: dazu die Decksbalken unter der
    Kajütendecke (Mitte ≥ 30 cm frei von der Wand) – die Kamera blickt in der Kajüte von oben in den Raum, die Balken lagen quer im Bild;
    Knie, Balkenköpfe und Unterzug an der Wand bleiben stehen"""
    x, y, z = c
    if y < QTOPY - 0.34 or z < QZ0 - 0.6 or z > QZ1 + 0.15: return False
    zc = clamp(z, CAB_A, CAB_B)
    if y < QTOPY - 0.12: return CAB_A - 0.6 <= z <= CAB_B + 0.05 and abs(x) < cab_x(zc) - 0.3
    return abs(x) < cab_x(zc) + 0.1


def interior_pred(c, f):
    """Innenflächen der Kajüte und alles unter dem Hauptdeck innerhalb der Bordwand (für das Fern-Modell)"""
    x, y, z = c
    if CAB_A - 0.15 <= z <= CAB_B + 0.15 and D - 0.06 <= y <= QTOPY - 0.12 and abs(x) < cab_x(z) + 0.05: return True
    if y < D - 0.1 and QZ0 < z < FZ0 + 2 and abs(x) < bw_main(clamp(z, QZ0, FZ0)) - 0.3: return True
    return False


# ---------------------------------------------------------------- Bake: Umgebungsverdeckung + Verwitterung in COLOR_0
def _cycles_bake_setup(samples=48):
    try:
        SC.render.engine = 'CYCLES'
    except TypeError as e:
        log('Engine:', e)
    prefs = bpy.context.preferences.addons['cycles'].preferences
    dev = 'CPU'
    for dt in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = dt; prefs.get_devices()
            if any(d.type == dt for d in prefs.devices):
                for d in prefs.devices: d.use = d.type == dt
                dev = dt; break
        except Exception:
            pass
    SC.cycles.device = 'GPU' if dev != 'CPU' else 'CPU'
    SC.cycles.samples = samples
    if SC.world is None:
        SC.world = bpy.data.worlds.new('gm_bake')
    SC.world.light_settings.distance = 1.1
    SC.render.bake.target = 'VERTEX_COLORS'
    log('Bake:', dev, samples, 'Proben, AO-Distanz 1,1 m')


def bake_ao(ob):
    me = ob.data
    for a in list(me.color_attributes):
        if a.name in ('ao',): me.color_attributes.remove(a)
    ca = me.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER')
    me.color_attributes.active_color = ca
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    vals = np.empty(len(me.loops) * 4, dtype=np.float32)
    me.color_attributes['ao'].data.foreach_get('color', vals)
    return vals.reshape(-1, 4)[:, 0].copy()


PORT_C = None
def _ports():
    global PORT_C
    if PORT_C is None:
        PORT_C = [(p['z'], (PORT_Y0 + PORT_Y1) / 2) for p in LY['ports']]
    return PORT_C


def weather_k(zone, p, n, inside, ao):
    """Verwitterung je Ecke: Wasserlinie (Teer/Algen), Sonnen-/Salzbleiche oben, dunkles Innenholz, Ruß und Abrieb an den Pforten"""
    x, y, z = p
    r = g = b = 1.0
    a = 0.55 + 0.45 * min(1.0, ao) ** 0.85
    r *= a; g *= a; b *= a
    outside_zone = zone in (Z_HULL, Z_COPPER, Z_OCHRE, Z_BLACK, Z_UPPER, Z_TAR, Z_BLUE)
    if not inside and outside_zone and y < 0.9:
        k = smooth(0.9, -0.1, y)
        r *= lerp(1, 0.55, k); g *= lerp(1, 0.62, k); b *= lerp(1, 0.5, k)
        if zone == Z_COPPER:
            v = smooth(0.25, -0.6, y)
            r *= lerp(1, 0.55, v); g *= lerp(1, 1.18, v); b *= lerp(1, 1.22, v)
    # Bleiche: offene Decks und Reling-Oberkanten (Sonne, Salz), ein Hauch Blaugrau
    if not inside and n[1] > 0.6 and y >= D - 0.06 and zone in (Z_DECK, Z_WOOD, Z_BLACK, Z_VARNISH):
        k = 0.85 + 0.15 * min(1.0, ao)
        r *= lerp(1, 1.1, k); g *= lerp(1, 1.1, k); b *= lerp(1, 1.16, k)
    # Innenholz dunkler und wärmer
    if inside and zone in (Z_WOOD, Z_DECK, Z_VARNISH):
        r *= 0.74; g *= 0.68; b *= 0.6
    # Ruß und Abrieb an den Stückpforten (außen, über der Pforte stärker)
    if not inside and abs(x) > 2.5 and outside_zone:
        for pz, py in _ports():
            dz = z - pz; dy = y - py
            d = math.hypot(dz * 0.85, dy * (0.7 if dy > 0 else 1.3))
            if d < 0.95:
                k = smooth(0.95, 0.32, d) * (1.0 if dy > 0 else 0.6)
                r *= 1 - 0.42 * k; g *= 1 - 0.44 * k; b *= 1 - 0.45 * k
    # Wasserlinien-Salzrand knapp über dem Teer
    if not inside and outside_zone and 0.85 < y < 1.25:
        k = smooth(0.85, 1.0, y) * smooth(1.25, 1.05, y) * 0.12
        r += k; g += k; b += k * 1.05
    return r, g, b


def write_color(ob, zone_of_face, inside_of_face, ao_corner):
    """COLOR_0 (FLOAT_COLOR, Ecken): RGB Verwitterung / BAKE_GAIN, A Zone"""
    me = ob.data
    for a in list(me.color_attributes):
        if a.name in ('pc', 'gm'): me.color_attributes.remove(a)
    ca = me.color_attributes.new('gm', 'FLOAT_COLOR', 'CORNER')
    mw = ob.matrix_world
    vals = np.zeros(len(me.loops) * 4, dtype=np.float32)
    for poly in me.polygons:
        zone = zone_of_face(poly.index); inside = inside_of_face(poly)
        nb = poly.normal; n = (nb.x, nb.z, -nb.y)
        for li in range(poly.loop_start, poly.loop_start + poly.loop_total):
            co = mw @ me.vertices[me.loops[li].vertex_index].co
            p = (co.x, co.z, -co.y)
            ao = ao_corner[li] if ao_corner is not None else 1.0
            r, g, b = weather_k(zone, p, n, inside, ao)
            vals[li * 4:li * 4 + 4] = (min(1.0, r / BAKE_GAIN), min(1.0, g / BAKE_GAIN), min(1.0, b / BAKE_GAIN), (zone + 0.5) / 16)
    ca.data.foreach_set('color', vals)
    me.color_attributes.active_color = ca
    try:
        me.color_attributes.render_color_index = me.color_attributes.active_color_index
    except Exception:
        pass
    for a in list(me.color_attributes):
        if a.name == 'ao': me.color_attributes.remove(a)


def face_zones(ob):
    att = ob.data.attributes.get('zone')
    vals = [0] * len(ob.data.polygons)
    if att: att.data.foreach_get('value', vals)
    return vals


def bake_object(ob, inside_all=False, inside_test=None):
    zs = face_zones(ob)
    ao = bake_ao(ob)
    def inside_of(poly):
        if inside_all: return True
        if inside_test is None: return False
        c = ob.matrix_world @ poly.center
        return inside_test((c.x, c.z, -c.y))
    write_color(ob, lambda i: zs[i], inside_of, ao)


def cabin_inside(c):
    x, y, z = c
    return CAB_A - 0.12 <= z <= CAB_B + 0.12 and D - 0.06 <= y <= QTOPY - 0.11 and abs(x) < cab_x(clamp(z, CAB_A, CAB_B)) + 0.02


# ---------------------------------------------------------------- Fern-Modell
def build_far(src_mbs, target=26000):
    """Außen-Teile ohne Innenraum zusammenfassen, mit Collapse verkleinern, Zonen und Farbe je Fläche vom Vollmodell übernehmen"""
    full = mb_concat('fern_src', [m for m in src_mbs])
    mb_take(full, interior_pred, 'fern_innen')
    src_ob = full.build(None, MAT)
    for a in list(src_ob.data.color_attributes): src_ob.data.color_attributes.remove(a)
    # Bezug: Zonen und Farbe der Quelle (gleiche Verwitterung, AO aus dem Vollmodell nicht nötig: je Fläche gemittelt)
    src_z = face_zones(src_ob)
    far = src_ob.copy(); far.data = src_ob.data.copy(); far.name = 'fern'
    bpy.context.scene.collection.objects.link(far)
    n0 = sum(len(p.vertices) - 2 for p in far.data.polygons)
    mod = far.modifiers.new('dec', 'DECIMATE'); mod.decimate_type = 'COLLAPSE'
    mod.ratio = min(1.0, target / max(1, n0)); mod.use_collapse_triangulate = True
    bpy.ops.object.select_all(action='DESELECT'); far.select_set(True); bpy.context.view_layer.objects.active = far
    bpy.ops.object.modifier_apply(modifier=mod.name)
    # Quelle als BVH: Fläche des Fern-Modells → nächste Fläche der Quelle (Zone)
    bm = bmesh.new(); bm.from_mesh(src_ob.data); bm.faces.ensure_lookup_table()
    bvh = BVHTree.FromBMesh(bm)
    fz = []
    for poly in far.data.polygons:
        loc, nrm, idx, dist = bvh.find_nearest(poly.center)
        fz.append(src_z[idx] if idx is not None else Z_HULL)
    bm.free()
    att = far.data.attributes.get('zone') or far.data.attributes.new('zone', 'INT', 'FACE')
    att.data.foreach_set('value', fz)
    # eigene Verdeckung des Fern-Modells (alle anderen Objekte aus dem Strahlengang, sonst verdeckt das Vollmodell an gleicher Stelle alles)
    hidden = [o for o in bpy.context.scene.objects if o is not far and not o.hide_render]
    for o in hidden: o.hide_render = True
    ao = bake_ao(far)
    for o in hidden: o.hide_render = False
    write_color(far, lambda i: fz[i], lambda p: False, ao)
    n1 = sum(len(p.vertices) - 2 for p in far.data.polygons)
    bpy.data.objects.remove(src_ob, do_unlink=True)
    log('  fern: %d → %d Dreiecke' % (n0, n1))
    return far


# ---------------------------------------------------------------- Kollision
def build_collision():
    """Geschlossene Außenhülle bis zur Reling: n Spanten × 12 Punkte (Kiel, Kimm, Wasserlinie, Deckskante, Reling), Heckspiegel, Bugspitze.
    4.9.8c-5: n nach Klasse (15 bis 30 m, Fregatte 19 wie bisher, 21 / 23 darüber) – unter den Obergrenzen 450 … 800 Dreiecke"""
    mb = MB('kollision')
    ns = 15 if L < 35 else 19 if L < 40 else 21 if L < 50 else 23
    ts = [-1.0 + 2.0 * k / (ns - 1) for k in range(ns)]
    rings = []
    for t in ts:
        tt = min(t, 0.985)
        prof = resample(uw_profile(tt), 4)            # Kiel … Wasserlinie (5 Punkte)
        pts = [hull_place(tt, px, py) for px, py in prof]
        b = up_base(tt)
        ry = rail_y(tt)
        pts.append(b)
        pts.append(up_pt(tt, max(0.2, ry - b.y), b))
        ring = [V(max(0.02, p.x), p.y, p.z) for p in pts]
        ring = ring + [V(-p.x, p.y, p.z) for p in reversed(ring)]
        rings.append(ring)
    n = len(rings[0])
    base = []
    for ring in rings:
        base.append([mb.v(p) for p in ring])
    for i in range(len(rings) - 1):
        a, b = base[i], base[i + 1]
        for k in range(n):
            k2 = (k + 1) % n
            mb.face([a[k], b[k], b[k2], a[k2]], [(0, 0)] * 4, 'wood', Z_HULL, hint=None)
    # Heckspiegel (hinten zu) und Bug (vorn zu)
    c0 = mb.v(sum(rings[0], Vector()) / n)
    for k in range(n):
        mb.face([base[0][(k + 1) % n], base[0][k], c0], [(0, 0)] * 3, 'wood', Z_HULL, hint=None)
    tip = H.lay['bow']
    c1 = mb.v(V(0, (rings[-1][n // 2 - 1].y + rings[-1][0].y) / 2, tip['z']))
    for k in range(n):
        mb.face([base[-1][k], base[-1][(k + 1) % n], c1], [(0, 0)] * 3, 'wood', Z_HULL, hint=None)
    vol = mb.volume()
    if vol < 0:
        mb.F = [(tuple(reversed(f[0])), tuple(reversed(f[1])), f[2], f[3]) for f in mb.F]
    log('  kollision: %d Dreiecke, Volumen %.0f m³' % (mb.tris(), abs(vol)))
    return mb


# ---------------------------------------------------------------- Requisiten aus dem Pool
def _prop_material(ob, name, metal_k):
    """ein Material je Requisit: Albedo 1 K, Normal 512, ORM 512 (R = 1, G = Rauheit, B = Metall) – gleiche Kartenkombination wie der Rumpf"""
    m = ob.material_slots[0].material
    nt = m.node_tree; N = nt.nodes; Lk = nt.links
    b = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    def src_img(inp_name):
        inp = b.inputs[inp_name]
        if not inp.is_linked: return None
        n = inp.links[0].from_node
        while n.type != 'TEX_IMAGE' and n.inputs:
            ins = [i for i in n.inputs if i.is_linked]
            if not ins: break
            n = ins[0].links[0].from_node
        return n.image if n.type == 'TEX_IMAGE' else None
    alb = src_img('Base Color'); mr = src_img('Roughness') or src_img('Metallic'); nrm = src_img('Normal')
    out_dir = os.path.join(GM_ROOT, 'qa_tmp', '498c5_fleet', LY['id'], 'props')
    os.makedirs(out_dir, exist_ok=True)
    def pixels(im):
        w, h = im.size
        px = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(px)
        return px.reshape(h, w, 4)
    def down(a, size):
        h, w = a.shape[:2]; f = max(1, w // size)
        return a[:h // f * f, :w // f * f].reshape(h // f, f, w // f, f, 4).mean(axis=(1, 3))
    def to_file(a, nm, cs):
        # Bild über eine Datei laden: erzeugte Bilder verlieren ihre Pixel beim Packen/Skalieren
        h, w = a.shape[:2]
        tmp = bpy.data.images.new(nm + '_tmp', w, h, alpha=False, float_buffer=False)
        tmp.colorspace_settings.name = cs
        tmp.pixels.foreach_set(np.ascontiguousarray(a, dtype=np.float32).ravel())
        path = os.path.join(out_dir, nm + '.png')
        tmp.filepath_raw = path; tmp.file_format = 'PNG'; tmp.save()
        bpy.data.images.remove(tmp)
        im = bpy.data.images.load(path); im.name = nm; im.colorspace_settings.name = cs
        im.pack()
        return im
    A = to_file(down(pixels(alb), 1024), name + '_albedo', alb.colorspace_settings.name)
    if mr:
        o = down(pixels(mr), 512).copy(); o[..., 0] = 1.0; o[..., 2] = np.clip(o[..., 2] * metal_k, 0, 1); o[..., 3] = 1.0
    else:
        o = np.tile(np.array([1.0, 0.7, 0.0, 1.0], dtype=np.float32), (4, 4, 1))
    O = to_file(o, name + '_orm', _cs('Non-Color'))
    n = down(pixels(nrm), 512) if nrm else np.tile(np.array([0.5, 0.5, 1.0, 1.0], dtype=np.float32), (4, 4, 1))
    Nm = to_file(n, name + '_normal', _cs('Non-Color'))
    nm = bpy.data.materials.new(name)
    _export_graph(nm, A, O, Nm)
    ob.data.materials.clear(); ob.data.materials.append(nm)


def _export_graph(m, A, O, Nm, rough=None, metal=None):
    m.use_nodes = True; nt = m.node_tree; N = nt.nodes; Lk = nt.links
    for n in list(N):
        if n.type not in ('OUTPUT_MATERIAL', 'BSDF_PRINCIPLED'): N.remove(n)
    b = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    ta = N.new('ShaderNodeTexImage'); ta.image = A
    to = N.new('ShaderNodeTexImage'); to.image = O
    tn = N.new('ShaderNodeTexImage'); tn.image = Nm
    Lk.new(ta.outputs['Color'], _inp(b, 'Base Color'))
    sep = N.new('ShaderNodeSeparateColor'); Lk.new(to.outputs['Color'], sep.inputs[0])
    Lk.new(sep.outputs[1], _inp(b, 'Roughness')); Lk.new(sep.outputs[2], _inp(b, 'Metallic'))
    nm = N.new('ShaderNodeNormalMap'); Lk.new(tn.outputs['Color'], nm.inputs['Color']); Lk.new(nm.outputs['Normal'], _inp(b, 'Normal'))


def place_pool_props(coll):
    out = []
    # Anker am Steuerbord-Kranbalken (wie die Vorschau): längste Achse senkrecht; Fregatte 2,6 m, sonst nach Kranbalken-Höhe und Länge
    # (4.9.8c-5: der Schaft endet immer ≥ 0,5 m über der Wasserlinie)
    a = proto(os.path.join(POOL, 'Meshy_AI_massive_anchor_boss_3d_20261028_texture.glb'), 'anker_pool')
    ap = V(*PT['anchor'])
    alen = 2.6 if LY['id'] == 'fregatte' else min(2.6 * (ap.y - 0.5) / (4.341 - 0.5), 2.6 * L / 38)
    lo, hi = bbox_of(a); sz = hi - lo; k = alen / max(sz)
    longest = max(range(3), key=lambda i: sz[i])
    rot = (0, 0, 0) if longest == 2 else ((0, math.pi / 2, 0) if longest == 0 else (math.pi / 2, 0, 0))
    o = place('anker_pool', '', ap.x + 0.25, ap.y - 0.2, ap.z, rot=rot, s=k, c=coll)
    log('  Anker %.2f m' % alen)
    items = [(o, 'anker', 4200, 0.85)]
    # Truhe in der Kajüte (Steuerbord-Wand, vor dem Ofen) – nur in Prunkkajüten (R ≥ 8 m); kleine Kajüten bekommen die Truhe des Spiels
    if CAB_B - CAB_A >= 8:
        ch = proto(os.path.join(POOL, 'Meshy_AI_Gilded_Treasure_Chest_20261015_texture.glb'), 'truhe_pool')
        lo2, hi2 = bbox_of(ch); size = hi2 - lo2; k2 = 0.95 / max(size.x, size.y)
        tz = CAB_B - 2.9
        o2 = place('truhe_pool', '', cab_x(tz) - 0.35, D - lo2.z * k2, tz, -math.pi / 2, k2, c=coll)
        items.append((o2, 'truhe', 4200, 0.0))
    for ob, name, tris, mk in items:
        ob.data = ob.data.copy(); ob.name = name
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        n0 = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        mod = ob.modifiers.new('dec', 'DECIMATE'); mod.decimate_type = 'COLLAPSE'; mod.ratio = min(1.0, tris / n0); mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
        n1 = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        _prop_material(ob, 'pa_' + name, mk)
        me = ob.data
        for at in list(me.color_attributes): me.color_attributes.remove(at)
        ca = me.color_attributes.new('gm', 'FLOAT_COLOR', 'CORNER')
        ca.data.foreach_set('color', [1 / BAKE_GAIN, 1 / BAKE_GAIN, 1 / BAKE_GAIN, (Z_TEX + 0.5) / 16] * len(me.loops))
        me.color_attributes.active_color = ca
        log('  %s: %d → %d Dreiecke' % (name, n0, n1))
        out.append(ob)
    return out


# ---------------------------------------------------------------- Materialien für den Export
def export_materials():
    """Vorschau-Materialien (Attribut × Textur) → schlichte glTF-Graphen mit Namen gm_* (Rollen für das Spiel)"""
    for m in list(bpy.data.materials):
        if m.name.startswith('gm_'): m.name = 'pv_' + m.name[3:]
    E = {}
    for role in ('wood', 'deck', 'iron', 'gold'):
        m = bpy.data.materials.new('gm_' + role); _export_graph(m, ALB, ORM, NRM); E['pv_' + role] = m
    g = bpy.data.materials.new('gm_glass'); b = _bsdf(g); _inp(b, 'Base Color').default_value = (0.55, 0.66, 0.66, 1); _inp(b, 'Roughness').default_value = 0.05
    E['pv_glass'] = g
    return E


def remap_materials(ob, E):
    for slot in ob.material_slots:
        if slot.material and slot.material.name in E: slot.material = E[slot.material.name]


def gltf_export(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    props = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_texcoords=True,
              export_normals=True, export_tangents=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
              export_active_vertex_color_when_no_material=True, export_materials='EXPORT', export_image_format='AUTO',
              export_cameras=False, export_lights=False, export_extras=False, export_draco_mesh_compression_enable=False,
              export_animations=False, export_skins=False, export_morph=False, export_attributes=False)
    kw = {k: v for k, v in kw.items() if k in props}
    bpy.ops.export_scene.gltf(**kw)
    log('GLB:', path, '%.1f MB' % (os.path.getsize(path) / 1048576))


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active; ob.name = name; ob.data.name = name
    return ob
