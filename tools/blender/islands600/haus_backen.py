# Inseln 6.0 – neue, dicht gepackte Karten für die Nahstufe von Kolonialhaus, Strohhütte und Toskana-Haus: Netz aus haus_nah.mjs (gleiche Lagen wie im Hafen), UV neu,
# Farbe, Relief und Rauheit vom Original gebacken (Cycles, Prozessor). Aufruf: blender -b --factory-startup -t 6 --python haus_backen.py -- [id …]
import bpy, bmesh, os, sys, math, time
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from bpy_extras.bmesh_utils import bmesh_linked_uv_islands
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..')); T = os.path.join(ROOT, 'qa_tmp', '600_aaa_masterwork', 'c', 'kit', 'nah'); POOL = os.path.join(ROOT, 'qa_tmp', 'meshy_pool'); PX = 2048
SRC = {'kolonialhaus': ('Meshy_AI_Colorful_Colonial_Building_20261202_texture.glb', 10.5), 'strohhuette': ('Meshy_AI_Thatch_and_Wattle_Homestead_20261201_texture.glb', 9.0), 'toskanahaus': ('Meshy_AI_village_house_tuscany_20260914_texture.glb', 9.0)}
only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def log(*a): print('[backen]', *a, flush=True)

def sicht(bm):
    """Anteil der Richtungen des oberen Halbraums, aus denen eine Fläche zu sehen ist (innen und unter dem Boden: 0)"""
    tree = BVHTree.FromBMesh(bm); dirs = []
    for i in range(48):
        z = -0.12 + 1.08 * (i + 0.5) / 48; r = math.sqrt(max(0, 1 - z * z)); a = i * 2.39996; dirs.append(Vector((math.cos(a) * r, math.sin(a) * r, z)))
    out = []
    for f in bm.faces:
        n, c, k = f.normal, f.calc_center_median(), 0
        if n.z < -0.6 and c.z < 0.5: out.append(0); continue  # Bodenplatte: liegt auf dem Baugrund
        for d in dirs:
            if d.dot(n) < 0.08: continue
            if tree.ray_cast(c + n * 0.004 + d * 0.004, d)[0] is None: k += 1
        out.append(k)
    return out

for id, (file, L) in SRC.items():
    if only and id not in only: continue
    t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=os.path.join(POOL, file)); ms = [o for o in sc.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in ms: o.select_set(True)
    bpy.context.view_layer.objects.active = ms[0]; bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    if len(ms) > 1: bpy.ops.object.join()
    high = bpy.context.view_layer.objects.active; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    co = np.empty(len(high.data.vertices) * 3, dtype=np.float32); high.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3); mn, mx = co.min(0), co.max(0); k = L / max(mx[0] - mn[0], mx[1] - mn[1])
    co = (co - np.array([(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, mn[2]], dtype=np.float32)) * k; high.data.vertices.foreach_set('co', co.astype(np.float32).ravel()); high.data.update()
    # Netz der Insel (Spiel: y oben → Blender: z oben)
    q = np.fromfile(os.path.join(T, id + '.q'), dtype=np.float32).reshape(-1, 3); ix = np.fromfile(os.path.join(T, id + '.i'), dtype=np.uint32).reshape(-1, 3); nn = np.fromfile(os.path.join(T, id + '.n'), dtype=np.float32).reshape(-1, 3)
    q = np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1); nn = np.stack([nn[:, 0], -nn[:, 2], nn[:, 1]], 1)
    log(id, 'Original', co.min(0).round(2), co.max(0).round(2), 'Insel', q.min(0).round(2), q.max(0).round(2), len(ix))
    me = bpy.data.meshes.new('low'); me.from_pydata(q.tolist(), [], ix.tolist()); me.uv_layers.new(name='UVMap'); low = bpy.data.objects.new('low', me); sc.collection.objects.link(low); assert len(me.polygons) == len(ix)
    bpy.ops.object.select_all(action='DESELECT'); low.select_set(True); bpy.context.view_layer.objects.active = low
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    # verdeckte Inseln (innen, Unterseiten) bekommen ein Viertel der Kantenlänge
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); lay = bm.loops.layers.uv.active; vis = sicht(bm); isl = bmesh_linked_uv_islands(bm, lay); small = 0; innen = 0.0
    for f in isl:
        A = sum(x.calc_area() for x in f); v = sum(x.calc_area() * min(1, vis[x.index] / 3) for x in f) / max(A, 1e-9)
        if v > 0.12: continue
        small += 1; innen += A; c = Vector((0, 0)); n = 0
        for x in f:
            for l in x.loops: c += l[lay].uv; n += 1
        c /= n
        for x in f:
            for l in x.loops: l[lay].uv = c + (l[lay].uv - c) * 0.22
    bm.to_mesh(me); bm.free()
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=1.6 / PX, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.empty(len(me.loops) * 2, dtype=np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv.tofile(os.path.join(T, id + '.uv')); t = uv.reshape(-1, 3, 2); e, f = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]; au = np.abs(e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0]) / 2; ar = np.array([p.area for p in me.polygons]); vs = np.array(vis) > 2
    log('Inseln', len(isl), 'verdeckt', small, round(innen), 'm²; belegt', round(float(au.sum()) * 100), '%; sichtbar', round(float(np.sqrt(au[vs].sum() * PX * PX / ar[vs].sum()))), 'Bildpunkte je Meter')
    for p in me.polygons: p.use_smooth = True
    me.normals_split_custom_set(nn.tolist())
    # Backen
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 4; sc.cycles.use_denoising = False; sc.render.bake.margin = 0
    mat = bpy.data.materials.new('b'); mat.use_nodes = True; me.materials.append(mat); tex = mat.node_tree.nodes.new('ShaderNodeTexImage'); mat.node_tree.nodes.active = tex
    bpy.ops.object.select_all(action='DESELECT'); high.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
    for key, typ in (('c', 'EMIT'), ('n', 'NORMAL'), ('r', 'ROUGHNESS')):
        im = bpy.data.images.new(id + key, PX, PX, alpha=True); im.colorspace_settings.name = 'sRGB' if key == 'c' else 'Non-Color'; im.generated_color = (0, 0, 0, 0); tex.image = im
        if key == 'c':
            for s in high.material_slots:
                nt = s.material.node_tree; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); o = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(p.inputs['Base Color'].links[0].from_socket, em.inputs['Color']); alt = o.inputs['Surface'].links[0].from_socket; nt.links.new(em.outputs['Emission'], o.inputs['Surface'])
        bpy.ops.object.bake(type=typ, use_selected_to_active=True, cage_extrusion=0.07, max_ray_distance=0.2, margin=0, normal_space='TANGENT')
        if key == 'c':
            for s in high.material_slots:
                nt = s.material.node_tree; nt.links.new(next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED').outputs['BSDF'], next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])
        im.filepath_raw = os.path.join(T, f'{id}_{key}.png'); im.file_format = 'PNG'; im.save(); log(key, round(time.time() - t0), 's')
