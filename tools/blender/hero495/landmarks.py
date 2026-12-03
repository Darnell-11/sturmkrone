# 4.9.5: Orthografische Kopf-Bilder (vorn + seitlich, Textur ohne Licht) mit Raster, um Gesichtsmerkmale abzulesen.
# blender --background --python tools/blender/hero495/landmarks.py -- <rig.glb> <out_prefix> <z0> <z1>
import bpy, sys, math
args = sys.argv[sys.argv.index('--') + 1:]
src, out, z0, z1 = args[0], args[1], float(args[2]), float(args[3])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and len(o.data.vertices) < 100:
        bpy.data.objects.remove(o)
# Emission-Material: nur die Grundfarbe
for m in bpy.data.materials:
    if not m.use_nodes:
        continue
    nt = m.node_tree
    tex = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image and 'base' in n.image.name.lower()), None) or next((n for n in nt.nodes if n.type == 'TEX_IMAGE'), None)
    outn = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(tex.outputs['Color'], em.inputs['Color'])
    nt.links.new(em.outputs['Emission'], outn.inputs['Surface'])
# Rasterlinien alle 2 cm (dünne Würfel)
mat = bpy.data.materials.new('grid'); mat.use_nodes = True
e = mat.node_tree.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (0, 1, 0, 1)
o_ = next(n for n in mat.node_tree.nodes if n.type == 'OUTPUT_MATERIAL'); mat.node_tree.links.new(e.outputs[0], o_.inputs[0])
z = z0
while z <= z1 + 1e-6:
    for ax in ('front', 'side'):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.4 if ax == 'front' else 0, z))
        c = bpy.context.object; c.scale = (0.4, 0.0005, 0.0004) if ax == 'front' else (0.0005, 0.4, 0.0004)
        c.data.materials.append(mat); c.name = 'grid_' + ax
    z += 0.02
sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.2, 0.2, 0.2)
try:
    sc.render.engine = 'BLENDER_EEVEE_NEXT'
except TypeError:
    sc.render.engine = 'BLENDER_EEVEE'
sc.view_settings.view_transform = 'Standard'
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = (z1 - z0)
sc.render.resolution_x = sc.render.resolution_y = 900
zc = (z0 + z1) / 2
for name, loc, rot in (('front', (0, -2, zc), (90, 0, 0)), ('side', (2, 0, zc), (90, 0, 90))):
    for o in sc.objects:
        if o.name.startswith('grid_'):
            o.hide_render = not o.name.endswith(name)
    cam.location = loc; cam.rotation_euler = [math.radians(a) for a in rot]
    sc.render.filepath = f'{out}_{name}.png'
    bpy.ops.render.render(write_still=True)
print('OK')
