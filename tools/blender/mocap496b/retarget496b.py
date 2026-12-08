"""
Patch 4.9.6b – Mocap-Übertragung (Mixamo → J_Bip der Hero-Grundfiguren) in Blender 5.3.

Ablauf (im laufenden Blender, Szene mit HERO_M / HERO_F = Arbeitskopien von body_<sex>.glb und MX_<clip> = importierte Mixamo-Clips):
  exec(open(PFAD).read()); bake_all(); export_json(ZIEL)

Rechnung je Knochen in Weltlage (Blender-Raum, Z oben):
  Δs(t)   = Quelle(t) · Quelle(Ruhe)⁻¹                Bewegung des Mixamo-Knochens gegen die T-Pose
  Δa(t)   = A · Δs(t) · A⁻¹                            A = 180° um Z (Mixamo blickt nach −Y, die Grundfigur nach +Y)
  Δd(t)   = Δa(t) · C                                  C dreht die Ruherichtung des J_Bip-Knochens auf die (gedrehte) Mixamo-Richtung
  Ziel(t) = Δd(t) · Ziel(Ruhe)
  Pose-Drehung (Blender) = R_b⁻¹ · Δd(Eltern)⁻¹ · Δd(b) · R_b   (R_b = Ruhelage des Knochens im Armature-Raum)
Hüfte: nur die senkrechte Bewegung (Weltachse Z), maßstäblich zur Hüfthöhe; X/Y = 0 (keine Wurzelbewegung).
Ausgabe: je Grundfigur und Clip Δd in glTF-Weltlage (Y oben) + Hüft-Höhe – `scripts/mocap496b-pack.mjs` rechnet daraus die lokalen
Drehspuren der 24 J_Bip-Knochen mit dem Spiel-Skelett (`src/data/heroSkeleton.ts`) und schreibt das Animations-GLB.
"""
import bpy, json, math
from mathutils import Quaternion, Vector, Matrix

SIDES = {'L': 'Left', 'R': 'Right'}
MAP = {'Hips': 'J_Bip_C_Hips', 'Spine': 'J_Bip_C_Spine', 'Spine1': 'J_Bip_C_Chest', 'Spine2': 'J_Bip_C_UpperChest',
       'Neck': 'J_Bip_C_Neck', 'Head': 'J_Bip_C_Head'}
for s, S in SIDES.items():
    MAP.update({f'{S}Shoulder': f'J_Bip_{s}_Shoulder', f'{S}Arm': f'J_Bip_{s}_UpperArm', f'{S}ForeArm': f'J_Bip_{s}_LowerArm',
                f'{S}Hand': f'J_Bip_{s}_Hand', f'{S}HandMiddle1': f'J_Bip_{s}_Middle1', f'{S}UpLeg': f'J_Bip_{s}_UpperLeg',
                f'{S}Leg': f'J_Bip_{s}_LowerLeg', f'{S}Foot': f'J_Bip_{s}_Foot', f'{S}ToeBase': f'J_Bip_{s}_ToeBase'})
# Richtungs-Paare (Knochen → Kind) für die Ruhe-Korrektur C; Rumpf, Kopf, Zehen ohne Korrektur
DIRS = {}
for s, S in SIDES.items():
    DIRS.update({
        f'J_Bip_{s}_Shoulder': (f'J_Bip_{s}_UpperArm', f'{S}Shoulder', f'{S}Arm'),
        f'J_Bip_{s}_UpperArm': (f'J_Bip_{s}_LowerArm', f'{S}Arm', f'{S}ForeArm'),
        f'J_Bip_{s}_LowerArm': (f'J_Bip_{s}_Hand', f'{S}ForeArm', f'{S}Hand'),
        f'J_Bip_{s}_Hand': (f'J_Bip_{s}_Middle1', f'{S}Hand', f'{S}HandMiddle1'),
        f'J_Bip_{s}_UpperLeg': (f'J_Bip_{s}_LowerLeg', f'{S}UpLeg', f'{S}Leg'),
        f'J_Bip_{s}_LowerLeg': (f'J_Bip_{s}_Foot', f'{S}Leg', f'{S}Foot'),
        f'J_Bip_{s}_Foot': (f'J_Bip_{s}_ToeBase', f'{S}Foot', f'{S}ToeBase'),
    })
MX = 'mixamorig:'
A = Quaternion((0, 0, 1), math.pi)
CLIPS = ['01_idle_hero', '02_walk', '03_jog', '04_sprint', '05_jump_air', '06_dash', '07_vault', '08_combat_idle_1h',
         '09_combat_idle_2h', '10_attack_1h_a', '11_attack_1h_b', '12_attack_2h_heavy', '13_attack_magic', '14_hit_react']


def wq(o, m):
    return (o.matrix_world @ m).to_3x3().normalized().to_quaternion()


def wp(o, m):
    return o.matrix_world @ m.translation


def src_rest(arm):
    return {b.name[len(MX):]: wq(arm, b.matrix_local) for b in arm.data.bones}


def corrections(hero, mx):
    """C je J_Bip-Knochen: Ruherichtung Ziel → Ruherichtung Quelle (nach A)"""
    C = {}
    for d, (dc, s, sc) in DIRS.items():
        bd, bdc = hero.data.bones[d], hero.data.bones[dc]
        vd = (wp(hero, bdc.matrix_local) - wp(hero, bd.matrix_local)).normalized()
        bs, bsc = mx.data.bones[MX + s], mx.data.bones[MX + sc]
        vs = A @ (wp(mx, bsc.matrix_local) - wp(mx, bs.matrix_local)).normalized()
        C[d] = vd.rotation_difference(vs)
    return C


def hip_height(o, name):
    return wp(o, o.data.bones[name].matrix_local).z - o.matrix_world.translation.z


def sample(mx, clip):
    """Δs (nach A) je Mixamo-Knochen und Hüft-Höhe je Bild"""
    sc = bpy.context.scene
    # ausgeblendete Objekte wertet der Depsgraph nicht aus – die Pose bliebe auf dem letzten Stand stehen
    hid = mx.hide_viewport
    mx.hide_viewport = False
    act = mx.animation_data.action
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    rest = src_rest(mx)
    h0 = hip_height(mx, MX + 'Hips')
    frames = []
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        dq = {}
        for s in MAP:
            pb = mx.pose.bones[MX + s]
            q = wq(mx, pb.matrix) @ rest[s].inverted()
            dq[s] = A @ q @ A.inverted()
        hz = (mx.matrix_world @ mx.pose.bones[MX + 'Hips'].matrix.translation).z - mx.matrix_world.translation.z
        frames.append((dq, hz - h0))
    mx.hide_viewport = hid
    return frames, h0


def deltas_for(hero, frames, h0, C):
    """Δd je J_Bip-Knochen und Hüft-Hub (m) je Bild für eine Grundfigur"""
    ratio = hip_height(hero, 'J_Bip_C_Hips') / max(0.01, h0)
    out = []
    for dq, dz in frames:
        dd = {}
        for s, d in MAP.items():
            q = dq[s]
            if d in C:
                q = q @ C[d]
            dd[d] = q
        out.append((dd, dz * ratio))
    return out


def apply_pose(hero, clip, dd_frames, fps=30):
    """Als Aktion auf die Arbeitskopie legen (Sichtprüfung)"""
    name = f'{hero.name}_{clip}'
    old = bpy.data.actions.get(name)
    if old:
        bpy.data.actions.remove(old)
    act = bpy.data.actions.new(name)
    hero.animation_data_create()
    hero.animation_data.action = act
    bones = hero.data.bones
    R = {b.name: b.matrix_local.to_quaternion() for b in bones}
    for pb in hero.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    for i, (dd, dz) in enumerate(dd_frames):
        f = i + 1
        for pb in hero.pose.bones:
            d = pb.name
            if d not in dd:
                continue
            par = bones[d].parent
            dp = dd[par.name] if par and par.name in dd else Quaternion()
            q = R[d].inverted() @ dp.inverted() @ dd[d] @ R[d]
            pb.rotation_quaternion = q
            pb.keyframe_insert('rotation_quaternion', frame=f)
            if d == 'J_Bip_C_Hips':
                pb.location = R[d].inverted() @ Vector((0, 0, dz))
                pb.keyframe_insert('location', frame=f)
    act.use_frame_range = True
    act.frame_start, act.frame_end = 1, len(dd_frames)
    return act


def to_gl(q):
    # Blender (x, y, z) → glTF (x, z, −y)
    return [q.x, q.z, -q.y, q.w]


RESULT = {}


def bake_all(clips=CLIPS, heroes=('HERO_M', 'HERO_F')):
    tp = bpy.data.objects['MX_TPOSE']
    for clip in clips:
        mx = bpy.data.objects['MX_' + clip]
        frames, h0 = sample(mx, clip)
        RESULT[clip] = {'fps': bpy.context.scene.render.fps, 'n': len(frames)}
        for hn in heroes:
            hero = bpy.data.objects[hn]
            C = corrections(hero, tp)
            dd = deltas_for(hero, frames, h0, C)
            apply_pose(hero, clip, dd)
            g = 'male' if hn == 'HERO_M' else 'female'
            RESULT[clip][g] = {
                'bones': {d: [round(v, 6) for f in dd for v in to_gl(f[0][d])] for d in MAP.values()},
                'hipY': [round(f[1], 5) for f in dd],
            }
    return RESULT


def export_json(path):
    with open(path, 'w') as fh:
        json.dump(RESULT, fh, separators=(',', ':'))
