# Patch 4.93B-1 – Kino-VFX-Netz des Säbels („Korsaren-Sturmflut“), gebaut über den Blender-MCP-Server (localhost:9876) oder headless:
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python scripts/blender/buildSabreFlurryVfx.py
#   danach: node scripts/compress-gear.mjs vfx   (Draco; unveränderte Dateien mit `git checkout --` zurücksetzen)
# Ausgabe nach public/models/vfx/vfx_sabre_flurry_arcs.glb (< 2 500 Dreiecke):
#   sabre_flurry_arcs  sieben ineinander verschränkte, rasiermesserscharfe Korsaren-Schnittbögen in verschiedenen Neigungen – diagonal
#                      aufwärts, diagonal abwärts, waagerecht, X-Kreuz (zwei Bögen), senkrecht und ein Wirbelring – mit dynamisch
#                      verjüngten Schweif-Enden; die sechs offenen Bögen tragen eine zweite, versetzte Nachleucht-Schicht (mehrschichtig)
#   sabre_flurry_core  zentraler Druckwellen-Kern (flacher Ring mit gezacktem Rand)
#
# Achsen wie bei den Faustkämpfer-Netzen: gebaut in SPIEL-Koordinaten (x rechts, y oben, z vorn = Schlagrichtung), geschrieben in Blender-Achsen
# (x, −z, y); der Export (Y oben) stellt die Spiel-Achsen wieder her. Normiert: Durchmesser ≈ 1 m, das Spiel skaliert je Einsatz.
#
# Eckpunktfarbe „Col“ (linear, je Ecke) – Daten für den gemeinsamen durchscheinenden Effekt-Shader, KEIN eigenes PBR-Material:
#   R = weißglühende Schneiden-Kante (1,0 an der äußersten Klinge, weicher Abfall nach innen)
#   G = elektrische Azur-/Meeres-Aura (1 im Bogen, 0 am inneren Rand und an den Schweif-Enden; die Farbe #00E5FF setzt das Spiel je Instanz)
#   B = radiale Animationsphase 0 → 1 entlang des Schnittbogens (progressives Aufreißen/Verblassen; an den UV-Lauf v gekoppelt)
# Materialname = Rolle (`core`, `glow`); der Lader des Spiels backt R/G in die Leuchtdichte und bindet alles an den Shared Transparent Effect
# Shader des Pools (dasselbe Programm wie alle Effekte).
import os
import math
from math import sin, cos, pi

import bpy
import bmesh

try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:  # über den MCP-Server ohne __file__
    HERE = os.path.join(os.getcwd(), 'scripts', 'blender')
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'vfx')


def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


class Part:
    """Ein Netz einer Rolle in Spiel-Koordinaten; Farbe (R, G, B) und UV je Eckpunkt"""

    def __init__(self, name, role):
        self.name, self.role = name, role
        self.v, self.c, self.uv, self.f = [], [], [], []

    def vert(self, p, r, g, b, u, v):
        self.v.append(p)
        self.c.append((clamp(r), clamp(g), clamp(b)))
        self.uv.append((u, v))
        return len(self.v) - 1

    def quad(self, a, b, c, d):
        self.f.append((a, b, c, d))

    def loft(self, rows):
        """Reihen gleicher Länge (je Reihe ein Querschnitt-Punkt entlang des Bogens) zu Viereck-Bändern verbinden"""
        for r0, r1 in zip(rows, rows[1:]):
            for i in range(len(r0) - 1):
                self.quad(r0[i], r0[i + 1], r1[i + 1], r1[i])

    @property
    def tris(self):
        return sum(len(f) - 2 for f in self.f)


def rot(p, roll, pitch, yaw):
    """Drehen: erst um die Vorwärtsachse (roll, kippt die Bogen-Ebene), dann um x (pitch), dann um y (yaw)"""
    x, y, z = p
    x, y = x * cos(roll) - y * sin(roll), x * sin(roll) + y * cos(roll)
    y, z = y * cos(pitch) - z * sin(pitch), y * sin(pitch) + z * cos(pitch)
    x, z = x * cos(yaw) + z * sin(yaw), -x * sin(yaw) + z * cos(yaw)
    return (x, y, z)


def taper(s, tail=0.32, tip=0.9):
    """Breite entlang des Bogens: langer, weicher Schweif am Anfang (s = 0), scharfe Spitze am Ende (s = 1)"""
    return (clamp(s / tail) ** 0.55) * (clamp((1 - s) / (1 - tip)) ** 0.85 if s > tip else 1.0)


# Querschnitt: Abstand vom äußeren Rand (Anteil der Breite) → R (Schneide), G (Aura)
SECTION = ((0.0, 1.0, 1.0), (0.14, 0.62, 1.0), (0.5, 0.18, 0.85), (1.0, 0.0, 0.0))


def arc(part, R, a0, a1, width, segs, roll, pitch=0.0, yaw=0.0, rise=0.0, glow=1.0, phase0=0.0, phase_k=1.0, closed=False):
    """Ein Schnittbogen in der um `roll` gekippten Ebene: Winkel a0 → a1 (0 = vorn, + nach rechts), verjüngte Enden, Kante außen"""
    rows = []
    for k, (u, r_e, g_a) in enumerate(SECTION):
        row = []
        for i in range(segs + 1):
            s = i / segs
            a = a0 + (a1 - a0) * s
            w = width * (1.0 if closed else taper(s))
            r = R - w * u
            y = rise * s
            p = rot((sin(a) * r, y, cos(a) * r), roll, pitch, yaw)
            fade = 1.0 if closed else clamp(s / 0.08) * clamp((1 - s) / 0.04)
            B = clamp(phase0 + phase_k * s)
            row.append(part.vert(p, r_e * (0.55 + 0.45 * fade) * glow, g_a * fade * glow, B, u, B * 2.0))
        rows.append(row)
    part.loft(rows)


def build_arcs():
    p = Part('sabre_flurry_arcs', 'core')
    S = 32
    # (Radius, Start-, Endwinkel, Breite, Neigung um die Schlagachse, Nicken) – sieben verschränkte Bögen
    specs = [
        (0.44, -1.95, 1.55, 0.085, 0.72, 0.10),    # 1 diagonal aufwärts (Enterhieb)
        (0.46, 1.9, -1.6, 0.08, -0.72, -0.08),     # 2 diagonal abwärts (Rückhand)
        (0.5, -1.75, 1.75, 0.09, 0.02, 0.0),       # 3 waagerecht (Pirouette)
        (0.4, -1.5, 1.6, 0.07, 1.05, 0.16),        # 4 X-Kreuz, erster Bogen
        (0.4, 1.5, -1.6, 0.07, -1.05, 0.16),       # 5 X-Kreuz, zweiter Bogen
        (0.42, -1.6, 1.4, 0.075, pi / 2 - 0.1, 0.05),  # 6 senkrecht (Ozean-Reißer)
    ]
    for j, (R, a0, a1, w, roll, pitch) in enumerate(specs):
        arc(p, R, a0, a1, w, S, roll, pitch, phase0=0.0, phase_k=1.0)
        # zweite, versetzte Nachleucht-Schicht: etwas größer, schmaler, schwächer, nachlaufende Phase
        e = 0.16
        arc(p, R * 1.06, a0 - (a1 - a0) * e * 0.3, a1 - (a1 - a0) * e, w * 0.55, 24, roll + 0.04, pitch + 0.03, glow=0.55, phase0=0.0, phase_k=0.85)
    # 7 Wirbelring: ein ganzer Kreis mit leichtem Anstieg (Wirbelklinge, Tornado)
    arc(p, 0.36, 0.0, 2 * pi, 0.07, 48, 0.15, 0.0, rise=0.08, phase0=0.0, phase_k=1.0, closed=True)
    return p


def build_core():
    """Druckwellen-Kern: flacher Ring mit gezacktem Rand – innen weißglühend, außen ausfransend"""
    p = Part('sabre_flurry_core', 'glow')
    N = 36
    rows = []
    for k, (rad, R, G) in enumerate(((0.05, 1.0, 1.0), (0.17, 0.45, 0.9), (0.3, 0.05, 0.0))):
        row = []
        for i in range(N + 1):
            a = (i % N) / N * 2 * pi
            jag = 1.0 + ((0.22 if (i % N) % 2 else -0.08) if k == 2 else 0.0)
            B = clamp(rad / 0.3)
            row.append(p.vert((sin(a) * rad * jag, 0.0, cos(a) * rad * jag), R, G, B, i / N * 3.0, B * 2.0))
        rows.append(row)
    p.loft(rows)
    return p


ROLE_COL = {'core': (0.0, 0.9, 1.0), 'glow': (0.55, 0.95, 1.0)}


def material(role):
    m = bpy.data.materials.get(role)
    if not m:
        m = bpy.data.materials.new(role)
        m.use_nodes = True
        b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        b.inputs['Base Color'].default_value = (*ROLE_COL.get(role, (0.5, 0.5, 0.5)), 1)
    return m


def to_object(part):
    bm = bmesh.new()
    vs = [bm.verts.new((x, -z, y)) for (x, y, z) in part.v]
    bm.verts.ensure_lookup_table()
    col = bm.loops.layers.float_color.new('Col')
    uvl = bm.loops.layers.uv.new('UVMap')
    for f in part.f:
        if len(set(f)) < 3:
            continue
        try:
            face = bm.faces.new([vs[i] for i in f])
        except ValueError:
            continue
        face.smooth = True
        for loop, i in zip(face.loops, f):
            r, g, b = part.c[i]
            loop[col] = (r, g, b, 1.0)
            loop[uvl].uv = part.uv[i]
    bmesh.ops.dissolve_degenerate(bm, dist=1e-7, edges=bm.edges)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(part.name)
    bm.to_mesh(me)
    bm.free()
    me.color_attributes.active_color = me.color_attributes['Col']
    me.color_attributes.render_color_index = me.color_attributes.find('Col')
    me.materials.append(material(part.role))
    ob = bpy.data.objects.new(part.name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def export(name, parts):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    objs = [to_object(p) for p in parts]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_yup=True, export_apply=True,
                              export_texcoords=True, export_normals=True, export_materials='EXPORT', export_cameras=False, export_lights=False,
                              export_vertex_color='ACTIVE', export_vertex_color_name='Col', export_all_vertex_colors=False,
                              export_active_vertex_color_when_no_material=True, export_draco_mesh_compression_enable=False)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)
    print('VFX', name, 'Netze', len(objs), 'Dreiecke', tris, 'Bytes', os.path.getsize(path))
    return tris


def main():
    arcs, core = build_arcs(), build_core()
    print('Dreiecke (Plan): Bögen', arcs.tris * 2, 'Kern', core.tris * 2)
    return export('vfx_sabre_flurry_arcs', [arcs, core])


if __name__ == '__main__':
    main()
