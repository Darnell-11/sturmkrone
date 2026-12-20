# 4.9.8c-11: fünf animierte VFX-Flipbooks (4 × 4 Bilder, 1024 × 1024 WebP) für Schiffs-Effekte und später die Klassen-Fähigkeiten
# (three.quarks-tauglich: gleichmäßiges Raster, Bilder von oben links zeilenweise, ≥ 8 % Rand je Zelle, sauberer Alpha-Kanal).
#
#   blender --background --factory-startup --python tools/blender/build_vfx_flipbooks.py [-- fire_roar smoke_plume …]
#
# Gerendert mit Cycles: Feuer, Rauch und Geister-Schleier als echte Volumen (4D-Rauschen, nahtlose Schleife über einen Kreis in (y, w)),
# Blitze als verzweigte Kurven mit Emission, Funken als bewegungsunscharfe Glut-Strecken. Danach setzt numpy die Zellen zusammen,
# leitet bei additiven Atlanten das Alpha aus der Helligkeit ab (graustufig = frei einfärbbar), blendet die letzten Pixel jeder Zelle weich
# aus (keine harten Kästchen, mip-sicher) und schreibt public/assets/vfx/vfx_flipbook_<name>.webp samt manifest.json.
import bpy, os, sys, math, json, random
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'vfx')
TMP = os.path.join(ROOT, 'qa_tmp', 'vfx_frames')
os.makedirs(OUT, exist_ok=True)
os.makedirs(TMP, exist_ok=True)

ATLAS = 1024
GRID = 4
CELL = ATLAS // GRID          # 256
PAD = 21                      # ≥ 8 % von 256 (20,5 px)
INNER = CELL - 2 * PAD        # 214
FEATHER = 7                   # weicher Rand innerhalb der Zelle
FRAMES = GRID * GRID
SAMPLES = int(os.environ.get('SK_VFX_SAMPLES', '48'))


# ------------------------------------------------------------------------------------------------ Szene

def reset(transparent):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.curves, bpy.data.lights, bpy.data.cameras):
        for d in list(coll):
            if d.users == 0:
                coll.remove(d)
    sc = bpy.context.scene
    try:
        sc.render.engine = 'CYCLES'
    except TypeError as e:
        raise SystemExit('Cycles fehlt: %s' % e)
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.volume_step_rate = 0.5
    sc.cycles.max_bounces = 4
    sc.render.resolution_x = INNER
    sc.render.resolution_y = INNER
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '8'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0
    sc.render.use_motion_blur = False
    w = bpy.data.worlds.get('vfx') or bpy.data.worlds.new('vfx')
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (0, 0, 0, 1)
    bg.inputs[1].default_value = 0.0
    sc.world = w
    cam_data = bpy.data.cameras.new('cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = 2.0
    cam = bpy.data.objects.new('cam', cam_data)
    sc.collection.objects.link(cam)
    cam.location = (0, -6, 0)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.camera = cam
    return sc


def use_gpu():
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
            try:
                prefs.compute_device_type = kind
            except TypeError:
                continue
            prefs.get_devices()
            devs = [d for d in prefs.devices if d.type == kind]
            if devs:
                for d in prefs.devices:
                    d.use = d.type == kind
                bpy.context.scene.cycles.device = 'GPU'
                print('== Cycles auf %s (%d Gerät/e)' % (kind, len(devs)))
                return
    except Exception as e:  # noqa: BLE001
        print('== GPU nicht verfügbar:', e)
    bpy.context.scene.cycles.device = 'CPU'


# ------------------------------------------------------------------------------------------------ Knoten-Helfer

class G:
    def __init__(self, mat):
        self.t = mat.node_tree
        self.n = self.t.nodes
        self.l = self.t.links
        for x in list(self.n):
            self.n.remove(x)

    def node(self, kind, **kw):
        nd = self.n.new(kind)
        for k, v in kw.items():
            setattr(nd, k, v)
        return nd

    def link(self, a, b):
        self.l.new(a, b)

    def math(self, op, a, b=None, clamp=False):
        nd = self.node('ShaderNodeMath', operation=op)
        nd.use_clamp = clamp
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                nd.inputs[i].default_value = float(v)
            else:
                self.link(v, nd.inputs[i])
        return nd.outputs[0]


def volume_density(g, p):
    """Organisches Dichtefeld 0 … 1: Profil-Radius über der Höhe h (0 unten … 1 oben), Ränder per Domain-Warp (Rauschfarbe R/G verschiebt x/y,
    mit der Höhe stärker = züngelnd), Kanten-Störung aus B, innere Auflockerung aus Fac. p['kind']: 'fire' (Zungen nach oben), 'smoke'
    (wachsende Säule mit runder Kuppe), 'wisp' (dünne Schleier). Liefert (dens, noise-Knoten, mapping-Knoten)."""
    tc = g.node('ShaderNodeTexCoord')
    sep = g.node('ShaderNodeSeparateXYZ')
    g.link(tc.outputs['Object'], sep.inputs[0])
    x, y, z = sep.outputs[0], sep.outputs[1], sep.outputs[2]
    mp = g.node('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = p['stretch']
    g.link(tc.outputs['Object'], mp.inputs['Vector'])
    noise = g.node('ShaderNodeTexNoise')
    noise.noise_dimensions = '4D'
    noise.inputs['Scale'].default_value = p['scale']
    noise.inputs['Detail'].default_value = p.get('detail', 6.0)
    noise.inputs['Roughness'].default_value = p.get('rough', 0.6)
    noise.inputs['Distortion'].default_value = p.get('distort', 0.5)
    g.link(mp.outputs['Vector'], noise.inputs['Vector'])
    sc = g.node('ShaderNodeSeparateColor')
    g.link(noise.outputs['Color'], sc.inputs[0])
    R, Gc, B = sc.outputs[0], sc.outputs[1], sc.outputs[2]
    h = g.math('MULTIPLY', g.math('ADD', z, 1.0), 0.5)
    warp = g.math('ADD', g.math('MULTIPLY', h, p['warp1']), p['warp0'])
    xw = g.math('ADD', x, g.math('MULTIPLY', g.math('SUBTRACT', R, 0.5), warp))
    yw = g.math('ADD', y, g.math('MULTIPLY', g.math('SUBTRACT', Gc, 0.5), warp))
    rr = g.math('SQRT', g.math('ADD', g.math('MULTIPLY', xw, xw), g.math('MULTIPLY', yw, yw)))
    kind = p['kind']
    if kind == 'fire':
        rp = g.math('ADD', g.math('MULTIPLY', g.math('POWER', g.math('MAXIMUM', g.math('SUBTRACT', 1.0, h), 0.0), p.get('taper', 0.85)), p['r0']), 0.015)
    elif kind == 'smoke':
        rp = g.math('ADD', g.math('MULTIPLY', h, p['r1']), p['r0'])
        # runde Kuppe: über hTop zählt die Höhe in den Abstand
        zz = g.math('MULTIPLY', g.math('MAXIMUM', g.math('SUBTRACT', h, p['hTop']), 0.0), p['capK'])
        rr = g.math('SQRT', g.math('ADD', g.math('MULTIPLY', rr, rr), g.math('MULTIPLY', zz, zz)))
    else:
        rp = g.math('ADD', g.math('MULTIPLY', g.math('SINE', g.math('MULTIPLY', h, math.pi)), p['r1']), p['r0'])
    edge = g.math('DIVIDE', g.math('SUBTRACT', rp, rr), g.math('MAXIMUM', rp, 0.02))
    pert = g.math('MULTIPLY', g.math('SUBTRACT', B, 0.5), g.math('ADD', g.math('MULTIPLY', h, p['pert1']), p['pert0']))
    edge = g.math('ADD', edge, pert)
    dens = g.math('MULTIPLY', edge, p['sharp'], clamp=True)
    lo = g.math('MULTIPLY', g.math('SUBTRACT', h, p.get('hLo', 0.02)), p['fadeLo'], clamp=True)
    hi = g.math('MULTIPLY', g.math('SUBTRACT', 1.0, h), p['fadeHi'], clamp=True)
    dens = g.math('MULTIPLY', g.math('MULTIPLY', dens, lo), hi)
    brk = p.get('break', 0.4)
    dens = g.math('MULTIPLY', dens, g.math('ADD', g.math('MULTIPLY', noise.outputs['Fac'], brk * 1.6), 1.0 - brk * 0.8), clamp=True)
    if p.get('thr'):
        # Strähnen: nur wo das (gestreckte) Rauschen über der Schwelle liegt
        dens = g.math('MULTIPLY', dens, g.math('MULTIPLY', g.math('SUBTRACT', noise.outputs['Fac'], p['thr']), p['thrK'], clamp=True))
    return dens, noise, mp


def domain(name, mat):
    bpy.ops.mesh.primitive_cube_add(size=2, location=(0, 0, 0))
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(mat)
    return o


def loop_step(noise, mp, f, radius):
    a = 2 * math.pi * f / FRAMES
    noise.inputs['W'].default_value = radius * math.cos(a)
    mp.inputs['Location'].default_value = (0.0, radius * math.sin(a), 0.0)


# ------------------------------------------------------------------------------------------------ Effekte

def fire_roar(f):
    """Züngelnde Flammen: Emission, Farbe aus der Dichte (weiß-gelber Kern → Orange → roter Rand)"""
    if f == 0:
        reset(False)
        mat = bpy.data.materials.new('fire')
        mat.use_nodes = True
        g = G(mat)
        dens, noise, mp = volume_density(g, dict(kind='fire', stretch=(1.3, 1.3, 0.55), scale=3.6, detail=8, rough=0.62, distort=0.9, r0=0.5, taper=0.7,
                                                 warp0=0.3, warp1=1.2, pert0=0.7, pert1=2.8, sharp=1.6, fadeLo=7, fadeHi=2.2, hLo=0.03, **{'break': 0.9}))
        ramp = g.node('ShaderNodeValToRGB')
        cr = ramp.color_ramp
        cr.elements[0].position = 0.0; cr.elements[0].color = (0.35, 0.02, 0.0, 1)
        cr.elements[1].position = 1.0; cr.elements[1].color = (1.0, 0.97, 0.85, 1)
        for pos, col in ((0.25, (0.95, 0.18, 0.02, 1)), (0.5, (1.0, 0.45, 0.05, 1)), (0.75, (1.0, 0.8, 0.3, 1))):
            e = cr.elements.new(pos); e.color = col
        # Farbe und Stärke aus der Dichte × innerem Rauschen: heller gelber Kern nur in Adern, sonst Orange bis Rot (kein weißer Block)
        hot = g.math('MULTIPLY', dens, g.math('ADD', g.math('MULTIPLY', noise.outputs['Fac'], 0.9), 0.25), clamp=True)
        g.link(g.math('MULTIPLY', hot, 0.92), ramp.inputs[0])
        em = g.node('ShaderNodeEmission')
        g.link(ramp.outputs[0], em.inputs['Color'])
        g.link(g.math('MULTIPLY', g.math('POWER', hot, 1.6), 1.6), em.inputs['Strength'])
        out = g.node('ShaderNodeOutputMaterial')
        g.link(em.outputs[0], out.inputs['Volume'])
        domain('fire', mat)
        fire_roar.nm = (noise, mp)
    loop_step(*fire_roar.nm, f, 0.55)


def smoke_plume(f):
    """Wirbelnde Rauch-Schwaden: streuendes Volumen, von oben beleuchtet (graustufig, Alpha aus der Dichte)"""
    if f == 0:
        reset(True)
        mat = bpy.data.materials.new('smoke')
        mat.use_nodes = True
        g = G(mat)
        dens, noise, mp = volume_density(g, dict(kind='smoke', stretch=(1.0, 1.0, 0.9), scale=3.2, detail=7, rough=0.6, distort=0.5, r0=0.3, r1=0.55,
                                                 hTop=0.45, capK=2.6, warp0=0.2, warp1=0.6, pert0=0.7, pert1=1.0, sharp=1.8, fadeLo=6, fadeHi=8, hLo=0.02,
                                                 **{'break': 0.5}))
        pv = g.node('ShaderNodeVolumePrincipled')
        pv.inputs['Color'].default_value = (0.85, 0.85, 0.85, 1)
        pv.inputs['Anisotropy'].default_value = 0.2
        g.link(g.math('MULTIPLY', dens, 14.0), pv.inputs['Density'])
        out = g.node('ShaderNodeOutputMaterial')
        g.link(pv.outputs[0], out.inputs['Volume'])
        domain('smoke', mat)
        sun = bpy.data.lights.new('sun', 'SUN')
        sun.energy = 4.0
        so = bpy.data.objects.new('sun', sun)
        so.rotation_euler = (math.radians(35), math.radians(-25), 0)
        bpy.context.scene.collection.objects.link(so)
        w = bpy.context.scene.world
        bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
        bg.inputs[0].default_value = (1, 1, 1, 1)
        bg.inputs[1].default_value = 0.45
        smoke_plume.nm = (noise, mp)
    loop_step(*smoke_plume.nm, f, 0.45)


def ghost_wisp(f):
    """Gespenstische Schleier: dünne, senkrecht gestreckte Emission (graustufig)"""
    if f == 0:
        reset(False)
        mat = bpy.data.materials.new('ghost')
        mat.use_nodes = True
        g = G(mat)
        dens, noise, mp = volume_density(g, dict(kind='wisp', stretch=(2.4, 2.4, 0.4), scale=2.0, detail=7, rough=0.65, distort=1.8, r0=0.14, r1=0.5, thr=0.5, thrK=3.2,
                                                 warp0=0.7, warp1=0.9, pert0=1.6, pert1=0.9, sharp=0.9, fadeLo=3.5, fadeHi=3.5, hLo=0.04, **{'break': 0.85}))
        em = g.node('ShaderNodeEmission')
        em.inputs['Color'].default_value = (1, 1, 1, 1)
        g.link(g.math('MULTIPLY', g.math('POWER', dens, 1.2), 2.4), em.inputs['Strength'])
        out = g.node('ShaderNodeOutputMaterial')
        g.link(em.outputs[0], out.inputs['Volume'])
        domain('ghost', mat)
        ghost_wisp.nm = (noise, mp)
    loop_step(*ghost_wisp.nm, f, 0.4)


def _bolt(pts_out, a, b, depth, rnd, jag):
    if depth == 0:
        pts_out.append(b)
        return
    m = [(a[i] + b[i]) / 2 for i in range(3)]
    L = math.dist(a, b)
    m[0] += (rnd.random() - 0.5) * L * jag
    m[1] += (rnd.random() - 0.5) * L * jag * 0.4
    _bolt(pts_out, a, m, depth - 1, rnd, jag)
    _bolt(pts_out, m, b, depth - 1, rnd, jag)


def _curve(name, pts, r, strength, mat_cache):
    cd = bpy.data.curves.new(name, 'CURVE')
    cd.dimensions = '3D'
    cd.bevel_depth = r
    cd.bevel_resolution = 2
    sp = cd.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (p[0], p[1], p[2], 1)
    key = round(strength, 2)
    mat = mat_cache.get(key)
    if mat is None:
        mat = bpy.data.materials.new('bolt%s' % key)
        mat.use_nodes = True
        g = G(mat)
        em = g.node('ShaderNodeEmission')
        em.inputs['Color'].default_value = (1, 1, 1, 1)
        em.inputs['Strength'].default_value = strength
        out = g.node('ShaderNodeOutputMaterial')
        g.link(em.outputs[0], out.inputs['Surface'])
        mat_cache[key] = mat
    cd.materials.append(mat)
    o = bpy.data.objects.new(name, cd)
    bpy.context.scene.collection.objects.link(o)


def lightning_arc(f):
    """Verzweigte Hochspannungs-Entladung: Hauptkanal + Äste, je Bild neu, mit Nachleuchten"""
    reset(False)
    rnd = random.Random(1000 + f * 17)
    cache = {}
    flash = [1.0, 0.55, 0.85, 0.4, 1.0, 0.7, 0.35, 0.9, 0.6, 1.0, 0.45, 0.8, 0.5, 0.95, 0.65, 0.4][f]
    for bolt in range(2 if f % 3 else 1):
        a = (rnd.uniform(-0.25, 0.25), 0.0, 0.92)
        b = (rnd.uniform(-0.35, 0.35), 0.0, -0.92)
        pts = [a]
        _bolt(pts, a, b, 6, rnd, 0.55)
        _curve('main%d' % bolt, pts, 0.011, 40 * flash, cache)
        _curve('halo%d' % bolt, pts, 0.03, 2.2 * flash, cache)
        for br in range(rnd.randint(3, 5)):
            i = rnd.randint(4, len(pts) - 12)
            s = pts[i]
            d = rnd.uniform(0.25, 0.55)
            ang = rnd.uniform(-1.1, 1.1) + (0.6 if s[0] < 0 else -0.6) * 0
            e = (max(-0.82, min(0.82, s[0] + math.sin(ang) * d)), 0.0, max(-0.9, s[2] - math.cos(ang) * d * 0.9))
            bp = [s]
            _bolt(bp, s, e, 4, rnd, 0.6)
            _curve('br%d_%d' % (bolt, br), bp, 0.006, 22 * flash, cache)


def ember_burst(f):
    """Funken- und Glut-Stoß: Kern-Blitz in den ersten Bildern, dann fliegende, bewegungsunscharfe Funken (graustufig)"""
    reset(False)
    rnd = random.Random(7)
    t = f / (FRAMES - 1)
    cache = {}
    # Kern-Blitz
    if f < 5:
        k = 1 - f / 5
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.12 + 0.28 * (1 - k), location=(0, 0, -0.15))
        o = bpy.context.active_object
        m = bpy.data.materials.new('core%d' % f); m.use_nodes = True
        g = G(m)
        em = g.node('ShaderNodeEmission')
        lw = g.node('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.5
        fac = g.math('POWER', g.math('SUBTRACT', 1.0, lw.outputs['Facing']), 3.0)
        g.link(g.math('MULTIPLY', fac, 1.6 * k), em.inputs['Strength'])
        out = g.node('ShaderNodeOutputMaterial'); g.link(em.outputs[0], out.inputs['Surface'])
        o.data.materials.append(m)
    for i in range(150):
        az = rnd.uniform(0, 2 * math.pi)
        up = rnd.uniform(-0.15, 1.0)
        sp = rnd.uniform(0.6, 1.9)
        vx, vz = math.cos(az) * math.sqrt(max(0.0, 1 - up * up)) * sp, up * sp + 0.25
        life = rnd.uniform(0.45, 1.0)
        if t > life:
            continue
        def pos(tt):
            tt = tt * 0.62
            return (vx * tt * (1 - 0.35 * tt), 0.0, -0.15 + vz * tt - 0.9 * tt * tt)
        p1 = pos(t)
        p0 = pos(max(0.0, t - 0.05 - 0.04 * sp))
        if max(abs(p1[0]), abs(p1[2])) > 0.86:
            continue
        fade = (1 - t / life) ** 1.3
        _curve('sp%d' % i, [p0, p1], 0.007 + 0.006 * rnd.random(), 18 * fade + 0.5, cache)


EFFECTS = {
    'fire_roar': dict(fn=fire_roar, mode='add', gray=False, fps=24, loop=True),
    'smoke_plume': dict(fn=smoke_plume, mode='alpha', gray=True, fps=16, loop=True),
    'ghost_wisp': dict(fn=ghost_wisp, mode='add', gray=True, fps=14, loop=True),
    'lightning_arc': dict(fn=lightning_arc, mode='add', gray=True, fps=20, loop=True),
    'ember_burst': dict(fn=ember_burst, mode='add', gray=True, fps=24, loop=False),
}


# ------------------------------------------------------------------------------------------------ Atlas

def blur(img, r):
    """Kastenfilter dreimal (≈ Gauß) über (h, w, c), Radius r Pixel"""
    out = img.copy()
    for _ in range(3):
        for axis in (0, 1):
            c = np.cumsum(np.pad(out, [(r + 1, r) if a == axis else (0, 0) for a in range(out.ndim)], mode='constant'), axis=axis)
            hi = np.take(c, range(2 * r + 1, c.shape[axis]), axis=axis)
            lo = np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis=axis)
            out = (hi - lo) / (2 * r + 1)
    return out


def load_frame(path):
    im = bpy.data.images.load(path, check_existing=False)
    w, h = im.size
    a = np.empty(w * h * 4, dtype=np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[::-1]  # oben zuerst


def feather_mask():
    yy, xx = np.mgrid[0:INNER, 0:INNER].astype(np.float32)
    d = np.minimum(np.minimum(xx, INNER - 1 - xx), np.minimum(yy, INNER - 1 - yy))
    m = np.clip(d / FEATHER, 0, 1)
    return m * m * (3 - 2 * m)


def build(name):
    E = EFFECTS[name]
    frames = []
    for f in range(FRAMES):
        E['fn'](f)
        p = os.path.join(TMP, '%s_%02d.png' % (name, f))
        bpy.context.scene.render.filepath = p
        bpy.ops.render.render(write_still=True)
        frames.append(load_frame(p))
    atlas = np.zeros((ATLAS, ATLAS, 4), dtype=np.float32)
    mask = feather_mask()
    stats = []
    for f, fr in enumerate(frames):
        rgb, al = fr[..., :3], fr[..., 3]
        if E['mode'] == 'add':
            # additiv: Alpha = Helligkeit (Schwarz trägt nichts bei), Glanz um helle Kerne
            glow = blur(rgb, 4) * (0.9 if name in ('lightning_arc', 'ember_burst') else 0.35)
            rgb = np.clip(rgb + glow, 0, 1)
            if E['gray']:
                lum = np.max(rgb, axis=2)
                rgb = np.repeat(lum[..., None], 3, axis=2)
            al = np.max(rgb, axis=2)
            safe = np.maximum(al, 1e-4)[..., None]
            rgb = np.where(al[..., None] > 1e-4, rgb / safe, 0)
        else:
            if E['gray']:
                lum = (rgb[..., 0] * 0.3 + rgb[..., 1] * 0.59 + rgb[..., 2] * 0.11)
                rgb = np.repeat(lum[..., None], 3, axis=2)
        al = al * mask
        edge = max(float(al[:3].max()), float(al[-3:].max()), float(al[:, :3].max()), float(al[:, -3:].max()))
        stats.append({'cover': round(float((al > 0.05).mean()), 3), 'edge': round(edge, 4), 'peak': round(float(al.max()), 3)})
        r, c = divmod(f, GRID)
        y0, x0 = r * CELL + PAD, c * CELL + PAD
        atlas[y0:y0 + INNER, x0:x0 + INNER, :3] = rgb
        atlas[y0:y0 + INNER, x0:x0 + INNER, 3] = al
    # in Blender: unten zuerst
    img = bpy.data.images.new('atlas_' + name, ATLAS, ATLAS, alpha=True)
    img.pixels.foreach_set(atlas[::-1].ravel())
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'WEBP'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.quality = 86
    path = os.path.join(OUT, 'vfx_flipbook_%s.webp' % name)
    img.save_render(path, scene=sc)
    bpy.data.images.remove(img)
    print('== %s: %d KB, Deckung %s, Rand max %s' % (name, os.path.getsize(path) // 1024, [s['cover'] for s in stats], max(s['edge'] for s in stats)))
    return {'file': 'vfx_flipbook_%s.webp' % name, 'cols': GRID, 'rows': GRID, 'frames': FRAMES, 'fps': E['fps'], 'loop': E['loop'],
            'blendMode': 'additive' if E['mode'] == 'add' else 'normal', 'tintable': E['gray'], 'cell': CELL, 'padding': PAD,
            'order': 'row-major-top-left', 'stats': stats}


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    names = [a for a in args if a in EFFECTS] or list(EFFECTS)
    reset(False)
    use_gpu()
    man_path = os.path.join(OUT, 'manifest.json')
    man = json.load(open(man_path, encoding='utf-8')) if os.path.exists(man_path) else {}
    man.setdefault('version', 1)
    man.setdefault('atlases', {})
    for n in names:
        man['atlases'][n] = build(n)
    with open(man_path, 'w', encoding='utf-8') as fh:
        json.dump(man, fh, indent=1, ensure_ascii=False)
    print('== manifest:', man_path)


main()
