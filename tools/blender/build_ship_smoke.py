# Pipeline-Probe der Schiffs-Toolchain (4.9.8c-1): ein kleiner hohler Rumpf als Vorlage für Etappe 2.
#   blender --background --factory-startup --python tools/blender/headless.py -- build_ship_smoke.py
# Ausgabe: <SK_OUT>/smoke_hull_raw.glb (Standard qa_tmp/498c1_foundation/smoke/, nie public/), danach
#   node tools/ships/optimize_glb.mjs <raw> <SK_OUT>/smoke_hull.glb --res 1k
# Inhalt: Rumpfschale aus Spanten (gewölbt, Bug und Heck laufen spitz zu) → Solidify (12 cm nach innen) → Smart-UV →
# Eckpunkt-AO („Dirty Vertex Colors“, Attribut Col) → PBR-Material aus tools/blender/textures/ship_pbr (wood_hull_tarred) →
# getrennte Kollisionshülle (konvex, ≤ 300 Dreiecke, Knoten „collision“, Material „collision“).
import bpy, bmesh, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.environ.get('SK_OUT') or os.path.join(ROOT, 'qa_tmp', '498c1_foundation', 'smoke')
TEX = os.path.join(HERE, 'textures', 'ship_pbr')
os.makedirs(OUT, exist_ok=True)

L, W, D, T = 12.0, 3.6, 1.6, 1.1      # Länge, Breite, Deckshöhe über Wasser, Tiefgang (m) – Blender: Z oben, Bug +Y
STATIONS, RIB = 28, 14

def half_width(t):                     # t = -1 (Heck) … +1 (Bug): bauchig, Bug schärfer als Heck
    k = 2.2 if t > 0 else 3.4
    return 0.5 * W * max(0.0, 1.0 - abs(t) ** k) ** 0.55 + 0.02

def section(t):
    """Halbspant von Steuerbord-Deckskante über den Kiel zur Backbord-Deckskante (U-Form, Kiel mit Kimm)."""
    w = half_width(t)
    keel = -T * (1.0 - 0.35 * abs(t) ** 3)
    pts = []
    for j in range(RIB + 1):
        a = -math.pi / 2 + math.pi * j / RIB
        x = w * math.sin(a)
        z = keel * math.cos(a) ** 0.8
        pts.append((x, z))
    return [(w * 0.96, D)] + pts[::-1] + [(-w * 0.96, D)]

bm = bmesh.new()
rings = []
for i in range(STATIONS + 1):
    t = -1.0 + 2.0 * i / STATIONS
    y = 0.5 * L * t
    rings.append([bm.verts.new((x, y, z)) for (x, z) in section(t)])
for i in range(STATIONS):
    a, b = rings[i], rings[i + 1]
    for j in range(len(a) - 1):
        bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
# Spiegel an Bug und Heck schließen (Spiegelheck, spitzer Bug)
for ring in (rings[0], rings[-1]):
    bm.faces.new(ring if ring is rings[-1] else list(reversed(ring)))
bm.normal_update()
me = bpy.data.meshes.new('hull')
bm.to_mesh(me); bm.free()
hull = bpy.data.objects.new('hull', me)
bpy.context.collection.objects.link(hull)
bpy.context.view_layer.objects.active = hull
hull.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False)
bpy.ops.object.mode_set(mode='OBJECT')
mod = hull.modifiers.new('schale', 'SOLIDIFY'); mod.thickness = 0.12; mod.offset = -1.0; mod.use_even_offset = True
bpy.ops.object.modifier_apply(modifier=mod.name)
for p in hull.data.polygons: p.use_smooth = True

# Smart-UV (Kachel-Maßstab der 2K-Textur ≈ 2 m)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(55), island_margin=0.01, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')
uv = hull.data.uv_layers.active.data
for d in uv: d.uv = (d.uv[0] * L / 2.0, d.uv[1] * L / 2.0)

# Eckpunkt-AO
col = hull.data.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
hull.data.color_attributes.active_color = col
bpy.ops.object.mode_set(mode='VERTEX_PAINT')
try:
    bpy.ops.paint.vertex_color_dirt(blur_strength=1.0, blur_iterations=2, clean_angle=math.pi, dirt_angle=0.0, dirt_only=False, normalize=True)
except Exception as e:
    print('AO-Rückfall (Höhe):', e)
bpy.ops.object.mode_set(mode='OBJECT')

# PBR-Material (Albedo, Normal GL, ARM: R=AO, G=Rauheit, B=Metall)
mat = bpy.data.materials.new('hull_wood')
if not mat.node_tree: mat.use_nodes = True
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
def img(name, non_color):
    im = bpy.data.images.load(os.path.join(TEX, name))
    if non_color: im.colorspace_settings.name = 'Non-Color'
    n = nt.nodes.new('ShaderNodeTexImage'); n.image = im
    return n
alb = img('wood_hull_tarred_albedo_2k.jpg', False)
nor = img('wood_hull_tarred_normal_gl_2k.jpg', True)
arm = img('wood_hull_tarred_arm_2k.jpg', True)
nt.links.new(alb.outputs['Color'], bsdf.inputs['Base Color'])
nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(nor.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(arm.outputs['Color'], sep.inputs['Color'])
nt.links.new(sep.outputs[1], bsdf.inputs['Roughness']); nt.links.new(sep.outputs[2], bsdf.inputs['Metallic'])
hull.data.materials.append(mat)

# Kollisionshülle: konvex aus groben Spanten (9 Stationen × 9 Punkte), eigenes Objekt ohne UV und Farbe
bmc = bmesh.new()
for i in range(9):
    t = -1.0 + 2.0 * i / 8
    for (x, z) in section(t)[::2]:
        bmc.verts.new((x, 0.5 * L * t, z))
bmesh.ops.convex_hull(bmc, input=bmc.verts[:], use_existing_faces=False)
bmesh.ops.triangulate(bmc, faces=bmc.faces[:])
cm = bpy.data.meshes.new('collision'); bmc.to_mesh(cm); bmc.free()
cob = bpy.data.objects.new('collision', cm); bpy.context.collection.objects.link(cob)
cm.materials.append(bpy.data.materials.new('collision'))

for o in bpy.data.objects: o.select_set(o.name in ('hull', 'collision'))
raw = os.path.join(OUT, 'smoke_hull_raw.glb')
bpy.ops.export_scene.gltf(filepath=raw, use_selection=True, export_format='GLB', export_yup=True, export_apply=True,
                          export_texcoords=True, export_normals=True, export_materials='EXPORT', export_cameras=False, export_lights=False,
                          export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_image_format='AUTO',
                          export_draco_mesh_compression_enable=False)
tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'}
print('SMOKE_HULL', raw, os.path.getsize(raw), 'Bytes', tris)
