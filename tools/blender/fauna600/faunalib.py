# Tier-Werkstatt 6.0 (Blender 5.3, headless): gemeinsame Bausteine für Meerestiere.
# Ablauf je Tier: Rohkörper aus Ringen + Flossen aus Profilschnitten -> Verschmelzen (Voxel-Hülle) -> Glätten an den Ansätzen -> feine Haut
# (Verschiebung und Farbe je Eckpunkt) -> Spielnetz (halb, abgewickelt, gespiegelt, drei Stufen) -> Backen (Farbe, Relief, Rauheit) -> GLB.
# Achsen beim Bauen: x = links, y = nach vorn NEGATIV (Blender −Y = Spiel +Z), z = oben. Länge des Tiers = 1 (die Spielseite skaliert).
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def leeren():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def kurve(tab, col, s):
    """glatte Kurve (monotone Hermite) durch Stützstellen: tab[i][0] = s, tab[i][col] = Wert"""
    x = np.array([r[0] for r in tab], float); y = np.array([r[col] for r in tab], float)
    h = np.diff(x); d = np.diff(y) / h; m = np.zeros_like(y); m[0] = d[0]; m[-1] = d[-1]
    for i in range(1, len(y) - 1):
        if d[i - 1] * d[i] > 0:
            w1 = 2 * h[i] + h[i - 1]; w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    s = np.asarray(s, float); i = np.clip(np.searchsorted(x, s, side='right') - 1, 0, len(x) - 2)
    t = np.clip((s - x[i]) / h[i], 0, 1); t2 = t * t; t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h[i] * m[i + 1]


def netz(name, V, F):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, v)) for v in V], [], [tuple(map(int, f)) for f in F]); me.validate(); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def ringe(name, R):
    """geschlossener Körper aus gleich großen Ringen (Liste n×3) mit Kappen"""
    n = len(R[0]); V = [p for r in R for p in r]; F = []
    for i in range(len(R) - 1):
        for j in range(n):
            a, b = i * n + j, i * n + (j + 1) % n
            F.append((a, b, b + n, a + n))
    c0 = len(V); V.append(np.mean(R[0], axis=0)); c1 = len(V); V.append(np.mean(R[-1], axis=0)); L = (len(R) - 1) * n
    for j in range(n):
        F.append((c0, (j + 1) % n, j)); F.append((c1, L + j, L + (j + 1) % n))
    return netz(name, V, F)


def profil(n=28):
    """symmetrisches Flossenprofil: Punkte (c, d) mit c = 0 Vorderkante … 1 Hinterkante, d = −0,5 … 0,5 (Dicke), Umlauf"""
    t = (1 - np.cos(np.linspace(0, np.pi, n // 2 + 1))) / 2
    th = 5 * (0.2969 * np.sqrt(t) - 0.1260 * t - 0.3516 * t ** 2 + 0.2843 * t ** 3 - 0.1036 * t ** 4); th = th / th.max() * 0.5
    up = np.stack([t, th], 1); lo = np.stack([t[::-1], -th[::-1]], 1)[1:-1]
    return np.concatenate([up, lo])


def flosse(name, S, n=28):
    """Flosse aus Schnitten: je Schnitt (Vorderkante, Hinterkante, Dickenrichtung, Dicke, kleinste Dicke an der Hinterkante)"""
    P = profil(n); R = []
    for le, te, nn, d, dmin in S:
        le, te, nn = np.array(le, float), np.array(te, float), np.array(nn, float); nn /= np.linalg.norm(nn)
        dd = P[:, 1] * d; dd = np.sign(P[:, 1]) * np.maximum(np.abs(dd), np.where((P[:, 0] > 0.02) & (P[:, 0] < 0.98), dmin * 0.5, 0))
        R.append(le[None] + (te - le)[None] * P[:, :1] + nn[None] * dd[:, None])
    return ringe(name, R)


def verschmelzen(objs, voxel):
    for o in bpy.context.scene.objects: o.select_set(False)
    for o in objs:
        o.select_set(True); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    m = o.modifiers.new('voxel', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel; m.adaptivity = 0
    bpy.ops.object.modifier_apply(modifier=m.name)
    return o


def ecken(o):
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); return a.reshape(-1, 3)


def setzen(o, V):
    o.data.vertices.foreach_set('co', V.ravel()); o.data.update()


def normalen(o):
    a = np.empty(len(o.data.vertices) * 3, dtype=np.float32); o.data.vertices.foreach_get('normal', a); return a.reshape(-1, 3).astype(float)


def glaetten(o, runden, gewicht=None, lam=0.5, mu=-0.52):
    """Taubin-Glättung (kein Schrumpfen), Gewicht je Eckpunkt"""
    n = len(o.data.vertices); e = np.empty(len(o.data.edges) * 2, dtype=np.int64); o.data.edges.foreach_get('vertices', e); e = e.reshape(-1, 2)
    deg = np.bincount(e.ravel(), minlength=n).astype(float); V = ecken(o); w = np.ones(n) if gewicht is None else gewicht
    for _ in range(runden):
        for k in (lam, mu):
            S = np.zeros_like(V)
            for c in range(3): S[:, c] = np.bincount(e[:, 0], V[e[:, 1], c], n) + np.bincount(e[:, 1], V[e[:, 0], c], n)
            V = V + (S / deg[:, None] - V) * (k * w)[:, None]
    setzen(o, V)


def _h(ix, iy, iz, seed):
    h = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 144269) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFF) / 16777215.0


def rauschen(P, f, seed=1):
    """Wertrauschen −1 … 1 (glatt, 3D)"""
    Q = P * f; i = np.floor(Q).astype(np.int64); t = Q - i; t = t * t * (3 - 2 * t); r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = np.where(dx, t[:, 0], 1 - t[:, 0]) * np.where(dy, t[:, 1], 1 - t[:, 1]) * np.where(dz, t[:, 2], 1 - t[:, 2])
                r = r + w * _h(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, seed)
    return r * 2 - 1


def fbm(P, f, seed=1, okt=4):
    s = 0; a = 0.5; n = 0
    for k in range(okt): s = s + a * rauschen(P, f, seed + k * 17); n += a; a *= 0.5; f *= 2.03
    return s / n


def streifen(P, A, B, breite):
    """0 … 1: Nähe zu einer Strecke A–B (Narben, Falten)"""
    A = np.array(A, float); B = np.array(B, float); d = B - A; t = np.clip(((P - A) @ d) / (d @ d), 0, 1)
    q = np.linalg.norm(P - (A + t[:, None] * d), axis=1); return np.exp(-(q / breite) ** 2) * np.clip(np.minimum(t, 1 - t) * 6, 0, 1)


def attribut(o, name, C):
    a = o.data.attributes.get(name) or o.data.attributes.new(name, 'FLOAT_COLOR', 'POINT')
    D = np.ones((len(o.data.vertices), 4), dtype=np.float32); D[:, :C.shape[1]] = C; a.data.foreach_set('color', D.ravel())


def haelfte(o, name):
    """linke Hälfte (x ≥ 0) als eigenes Netz"""
    me = o.data.copy(); h = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(h)
    bm = bmesh.new(); bm.from_mesh(me); g = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=g, dist=1e-7, plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True)
    for v in bm.verts:
        if v.co.x < 1e-6: v.co.x = 0
    bm.to_mesh(me); bm.free(); return h


def aktiv(o):
    for q in bpy.context.scene.objects: q.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o


def reduzieren(o, tris, gewicht=None):
    """auf Dreieckszahl verringern; gewicht(V) 0 … 1: dort bleibt mehr Netz stehen"""
    aktiv(o); me = o.data; me.calc_loop_triangles(); n = len(me.loop_triangles); m = o.modifiers.new('dez', 'DECIMATE'); m.ratio = min(1, tris / n); m.use_collapse_triangulate = True
    if gewicht is not None:
        vg = o.vertex_groups.new(name='frei'); w = 1 - np.clip(gewicht(ecken(o)), 0, 1)
        for i, x in enumerate(w): vg.add([i], float(x), 'REPLACE')
        m.vertex_group = 'frei'; m.vertex_group_factor = 1.0
    bpy.ops.object.modifier_apply(modifier=m.name)
    V = ecken(o); V[np.abs(V[:, 0]) < 2e-3, 0] = np.where(rand(o)[np.abs(V[:, 0]) < 2e-3], 0, V[np.abs(V[:, 0]) < 2e-3, 0]); setzen(o, V)


def rand(o):
    bm = bmesh.new(); bm.from_mesh(o.data); r = np.array([v.is_boundary for v in bm.verts]); bm.free(); return r


def karten(o, lage):
    """Texturlage je Flächenecke aus der reinen Rechnung des Tiers: lage(P, art) -> (u, v) in 0 … 1; art je Fläche aus teile(C, N)"""
    me = o.data; uv = me.uv_layers.active or me.uv_layers.new(name='UVMap'); nl = len(me.loops)
    vi = np.empty(nl, dtype=np.int64); me.loops.foreach_get('vertex_index', vi); lt = np.empty(len(me.polygons), dtype=np.int64); me.polygons.foreach_get('loop_total', lt)
    C = np.empty(len(me.polygons) * 3); me.polygons.foreach_get('center', C); N = np.empty(len(me.polygons) * 3); me.polygons.foreach_get('normal', N)
    UV = lage(ecken(o)[vi], np.repeat(np.arange(len(lt)), lt), C.reshape(-1, 3), N.reshape(-1, 3)); uv.data.foreach_set('uv', UV.astype(np.float32).ravel()); me.update()


def abwickeln(o, winkel=1.15, rand_=0.006):
    """Karten von Blender legen lassen (Inseln nach Flächenrichtung, gleicher Maßstab, dicht gepackt)"""
    aktiv(o); me = o.data; u = me.uv_layers.active or me.uv_layers.new(name='UVMap'); me.uv_layers.active = u
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=winkel, island_margin=rand_, area_weight=0.3, scale_to_bounds=False); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, margin=rand_, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')


def kartenmass(o, w, h):
    """Bildpunkte je Länge aus der Fläche im Bild gegen die Fläche am Körper"""
    me = o.data; me.calc_loop_triangles(); uv = np.empty(len(me.loops) * 2, dtype=np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); tr = np.array([t.loops[:] for t in me.loop_triangles]); tv = np.array([t.vertices[:] for t in me.loop_triangles]); V = ecken(o)
    a, b = uv[tr[:, 1]] - uv[tr[:, 0]], uv[tr[:, 2]] - uv[tr[:, 0]]; return float(np.sqrt(np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).sum() * w * h / np.linalg.norm(np.cross(V[tv[:, 1]] - V[tv[:, 0]], V[tv[:, 2]] - V[tv[:, 0]]), axis=1).sum()))


def spiegelhaelfte_uv(o, dx):
    """Texturlage der gespiegelten Seite um dx verschieben (beim Backen liegt sie neben dem Bild, danach zurück)"""
    me = o.data; uv = me.uv_layers.active; nl = len(me.loops); lt = np.empty(len(me.polygons), dtype=np.int64); me.polygons.foreach_get('loop_total', lt)
    C = np.empty(len(me.polygons) * 3); me.polygons.foreach_get('center', C); w = np.repeat(C.reshape(-1, 3)[:, 0] < 0, lt)
    a = np.empty(nl * 2, dtype=np.float32); uv.data.foreach_get('uv', a); a = a.reshape(-1, 2); a[w, 0] += dx; uv.data.foreach_set('uv', a.ravel()); me.update()


def auffuellen(A, ok, runden=48):
    """Lücken (Strahl traf nichts: Wülste höher als der Suchabstand) und der Saum bekommen das Mittel der belegten Nachbarn, Ring für Ring"""
    A = A.copy(); ok = ok.copy()
    for _ in range(runden):
        s = np.zeros_like(A); n = np.zeros(ok.shape, dtype=np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            q = np.roll(ok, (dy, dx), (0, 1)); q[0 if dy > 0 else -1 if dy < 0 else slice(0, 0)] = False; q[:, 0 if dx > 0 else -1 if dx < 0 else slice(0, 0)] = False
            s += np.roll(A, (dy, dx), (0, 1)) * q[..., None]; n += q
        neu = ~ok & (n > 0)
        if not neu.any(): break
        A[neu] = s[neu] / n[neu][:, None]; ok |= neu
    return A, ok


def feinrelief(N, H, k, ok):
    """gebackenes Relief (0 … 1) um eine Höhenkarte H (Längen) ergänzen; k = Bildpunkte je Länge (je Bildpunkt); ok = belegte Bildpunkte"""
    n = N * 2 - 1; gx = np.zeros_like(H); gy = np.zeros_like(H); gx[:, 1:-1] = (H[:, 2:] - H[:, :-2]) / 2; gy[1:-1] = (H[:-2] - H[2:]) / 2   # Zeile 0 oben: v wächst nach oben
    m = ok.copy(); m[1:-1, 1:-1] &= ok[:-2, 1:-1] & ok[2:, 1:-1] & ok[1:-1, :-2] & ok[1:-1, 2:]
    n = n.copy(); n[..., 0] -= np.where(m, gx * k, 0) * n[..., 2]; n[..., 1] -= np.where(m, gy * k, 0) * n[..., 2]; n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-6); return n * 0.5 + 0.5


def spiegeln(o):
    aktiv(o); m = o.modifiers.new('spiegel', 'MIRROR'); m.use_axis = (True, False, False); m.use_mirror_merge = True; m.merge_threshold = 1e-5
    bpy.ops.object.modifier_apply(modifier=m.name)


def _bild(name, size):
    im = bpy.data.images.new(name, size[0], size[1], alpha=False, float_buffer=True, is_data=True); im.colorspace_settings.name = 'Non-Color'; return im


def backen(hoch, spiel, size, attrs, abstand, saum=12):
    """hoch -> spiel: Relief (Tangentenraum) und Eckpunkt-Attribute als Bilder (numpy h×w×4, linear)"""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 4; sc.cycles.use_denoising = False
    sc.render.threads_mode = 'FIXED'; sc.render.threads = 8
    b = sc.render.bake; b.use_selected_to_active = True; b.cage_extrusion = abstand; b.max_ray_distance = abstand * 2.5; b.margin = saum; b.margin_type = 'EXTEND'
    out = {}
    for ziel in ['relief'] + attrs:
        mh = bpy.data.materials.new('hoch'); mh.use_nodes = True; nt = mh.node_tree; nt.nodes.clear(); mo = nt.nodes.new('ShaderNodeOutputMaterial')
        if ziel == 'relief': sh = nt.nodes.new('ShaderNodeBsdfDiffuse')
        else:
            sh = nt.nodes.new('ShaderNodeEmission'); at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = ziel; nt.links.new(at.outputs['Color'], sh.inputs['Color'])
        nt.links.new(sh.outputs[0], mo.inputs['Surface']); hoch.data.materials.clear(); hoch.data.materials.append(mh)
        ml = bpy.data.materials.new('spiel'); ml.use_nodes = True; tn = ml.node_tree.nodes.new('ShaderNodeTexImage'); im = _bild(ziel, size); tn.image = im; ml.node_tree.nodes.active = tn
        spiel.data.materials.clear(); spiel.data.materials.append(ml)
        aktiv(spiel); hoch.select_set(True); bpy.context.view_layer.objects.active = spiel
        if ziel == 'relief': bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')
        else: bpy.ops.object.bake(type='EMIT')
        a = np.empty(size[0] * size[1] * 4, dtype=np.float32); im.pixels.foreach_get(a); out[ziel] = a.reshape(size[1], size[0], 4)[::-1].copy()
    return out


def png(path, A, srgb=False):
    """numpy h×w×3 (0 … 1, linear) als 8-Bit-PNG (Zeile 0 oben)"""
    A = np.clip(A, 0, 1)
    if srgb: A = np.where(A <= 0.0031308, A * 12.92, 1.055 * np.power(np.maximum(A, 1e-9), 1 / 2.4) - 0.055)
    h, w = A.shape[:2]; im = bpy.data.images.new('png', w, h, alpha=False); im.colorspace_settings.name = 'Non-Color'
    D = np.ones((h, w, 4), dtype=np.float32); D[..., :3] = A[..., :3]; im.pixels.foreach_set(D[::-1].ravel()); im.filepath_raw = path; im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im)


def glb(path, stufen, rolle):
    m = bpy.data.materials.new(rolle)
    for q in bpy.context.scene.objects: q.select_set(False)
    for i, o in enumerate(stufen):
        o.name = f'lod{i}'; o.data.materials.clear(); o.data.materials.append(m)
        for p in o.data.polygons: p.use_smooth = True
        for a in [a.name for a in o.data.attributes if a.data_type in ('FLOAT_COLOR', 'BYTE_COLOR')]: o.data.attributes.remove(o.data.attributes[a])
        o.vertex_groups.clear(); o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_texcoords=True, export_normals=True, export_materials='EXPORT', export_animations=False, export_skins=False, export_morph=False)


def zahl(o):
    o.data.calc_loop_triangles(); return len(o.data.loop_triangles)


def bild(path, o, tex, blicke, w=1500, h=620):
    """Prüfbild (Cycles, CPU) des Spielnetzes mit gebackenen Karten"""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 24; sc.render.resolution_x = w; sc.render.resolution_y = h; sc.render.film_transparent = False
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; bg = next(n for n in wd.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (0.42, 0.55, 0.68, 1); bg.inputs[1].default_value = 0.8
    li = bpy.data.lights.new('s', 'SUN'); li.energy = 3.2; li.angle = 0.05; lo = bpy.data.objects.new('s', li); sc.collection.objects.link(lo); lo.rotation_euler = (0.75, 0.35, 0.5)
    m = bpy.data.materials.new('haut'); m.use_nodes = True; nt = m.node_tree; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    def T(f, srgb):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f); t.image.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; return t
    nt.links.new(T(tex[0], True).outputs[0], p.inputs['Base Color'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(T(tex[1], False).outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], p.inputs['Normal'])
    sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(T(tex[2], False).outputs[0], sp.inputs[0]); nt.links.new(sp.outputs[1], p.inputs['Roughness'])
    o.data.materials.clear(); o.data.materials.append(m)
    for q in sc.objects:
        if q.type == 'MESH': q.hide_render = q is not o
    ca = bpy.data.cameras.new('k'); co = bpy.data.objects.new('k', ca); sc.collection.objects.link(co); sc.camera = co
    for i, (eye, look, mm) in enumerate(blicke):
        ca.lens = mm; co.location = eye; co.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{path}_{i}.png'; bpy.ops.render.render(write_still=True)
