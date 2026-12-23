# Verdeckung (AO) und Sinnbilder der Socket-Teile: blender --background --python tools/gear600/bake.py -- <zwischen> <ziel> [ao|icon] [teil …]
import bpy, sys, os, glob, math
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]; src, out, what = a[0], a[1], a[2]; only = a[3:]
os.makedirs(out, exist_ok=True); sc = bpy.context.scene
def clear():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
def cycles(n):
    sc.render.engine = 'CYCLES'; sc.cycles.samples = n
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences
        for t in ('OPTIX', 'CUDA'):
            try: pr.compute_device_type = t; pr.get_devices(); break
            except TypeError: pass
        for d in pr.devices: d.use = True
        sc.cycles.device = 'GPU'
    except Exception as e: print('CPU', e)
VIEW = {'pauldron': (0.75, -1, 0.45), 'back': (0.45, 1, 0.3), 'belt': (0.25, -1, 0.55), 'hat': (0.45, -1, 0.3), 'crown': (0.35, -1, 0.35), 'mask': (0.35, -1, 0.1), 'bandana': (0.4, -1, 0.2), 'wpn': (0.12, -1, 0.05)}
for f in sorted(glob.glob(src + '/gear_*.glb')):
    n = os.path.basename(f)[:-4]
    if only and not any(x in n for x in only): continue
    clear(); bpy.ops.import_scene.gltf(filepath=f)
    o = next(x for x in bpy.data.objects if x.type == 'MESH')
    if what == 'ao':
        cycles(96); w = sc.world or bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = 0.12
        img = bpy.data.images.new('ao', 1024, 1024, alpha=False); img.colorspace_settings.name = 'Non-Color'
        m = o.data.materials[0]; m.use_nodes = True; nt = m.node_tree; t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
        for x in nt.nodes: x.select = False
        t.select = True; nt.nodes.active = t
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type='AO', margin=12)
        img.filepath_raw = f'{out}/{n}_ao.png'; img.file_format = 'PNG'; img.save()
    else:
        cycles(64); sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = 384
        sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.view_settings.view_transform = 'Standard'
        w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
        bg = next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND'); bg.inputs[0].default_value = (0.5, 0.52, 0.58, 1); bg.inputs[1].default_value = 0.42
        kind = n.split('_')[1]; d = Vector(VIEW[kind]).normalized()
        if kind == 'wpn':
            o.rotation_mode = 'XYZ'; o.rotation_euler = (o.rotation_euler[0], math.radians(38 if 'flint' not in n else -12), 0); bpy.context.view_layer.update()
        for dd, e, s, c in (((-1.4, -1.8, 2.2), 260, 1.6, (1, 0.93, 0.8)), ((2.2, -0.6, 0.6), 110, 1.2, (0.75, 0.86, 1)), ((0.4, 2.2, 1.8), 200, 0.8, (1, 0.85, 0.6))):
            l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = s; l.color = c; q = bpy.data.objects.new('l', l); sc.collection.objects.link(q)
            v = Vector(dd); v.y *= (1 if d.y < 0 else -1); q.location = v; q.rotation_euler = (-v).to_track_quat('-Z', 'Y').to_euler()
        pts = [o.matrix_world @ v.co for v in o.data.vertices]
        rot = (-d).to_track_quat('-Z', 'Y'); inv = rot.inverted(); loc = [inv @ p for p in pts]
        lo = Vector([min(p[i] for p in loc) for i in range(3)]); hi = Vector([max(p[i] for p in loc) for i in range(3)])
        cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(hi.x - lo.x, hi.y - lo.y) * 1.08; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co)
        # Lichter im Verhaeltnis zur Groesse des Teils
        size = max(hi.x - lo.x, hi.y - lo.y); mid = rot @ ((lo + hi) / 2)
        for q in [x for x in bpy.data.objects if x.type == 'LIGHT']: q.location = q.location * size * 0.62 + mid; q.data.energy *= (size * 0.62) ** 2 * 0.5; q.data.size *= size
        co.location = mid + d * 3; co.rotation_euler = rot.to_euler(); sc.camera = co
        sc.render.filepath = f'{out}/{n}_icon.png'; bpy.ops.render.render(write_still=True)
    print('##', what, n, flush=True)
