# Patch 4.93B-1 – Hüftscheide des Säbels (Entermesser, w_saebel): headless gebaut
#   blender --background --python tools/blender/headless.py -- build_scheide.py
#   danach: node scripts/compress-gear.mjs gear   (unveränderte Dateien mit `git checkout --` zurücksetzen)
# Raum der Handhalterung wie die Waffe (build_waffen2.py): Griff am Ursprung, Klinge entlang +Z (im Spiel +Y), Krümmung nach +X.
# Die Scheide folgt der Klinge von w_saebel (Ansatz z 0,12, Länge 0,72 m, Krümmung 0,13 m an der Spitze, Breite 0,052 → 0,042 m):
# steckt der Säbel, liegt er im selben Raum wie die Scheide – das Spiel setzt ihn einfach auf den Ursprung der Scheide.
# Rollen = vorhandene Waffen-Materialien (kein neues Shader-Programm): dark (lackierter Scheidenkörper), gold (Messing-Mundblech, Mittelband,
# Ortband, Tragring), leather (Tragriemen).
exec(open(os.path.join(HERE, 'armorlib.py'), encoding='utf-8').read())
clear_gear()

Z0, LEN, CURVE, W0, W1 = 0.12, 0.72, 0.13, 0.052, 0.042


def cx_at(z):
    """seitliche Auslenkung der Klinge (Parabel wie in build_waffen2.blade)"""
    t = max(0.0, min(1.0, (z - Z0) / LEN))
    return CURVE * t * t


def body(name, z_from, z_to, pad_x, pad_y, rows=30, segs=12, role='dark', tip_round=0.06):
    """Scheidenkörper: elliptischer Querschnitt um die Klinge, folgt der Krümmung, an der Spitze gerundet geschlossen"""
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')
    rings = []
    for k in range(rows + 1):
        t = k / rows
        z = z_from + (z_to - z_from) * t
        tb = max(0.0, min(1.0, (z - Z0) / LEN))
        w = (W0 + (W1 - W0) * tb ** 0.85) * 0.5 + pad_x
        h = 0.0039 + pad_y
        # gerundetes Ende: die letzten Zentimeter laufen zusammen
        end = max(0.0, (z - (z_to - tip_round)) / tip_round)
        sh = math.sqrt(max(0.0, 1.0 - end * end)) if end > 0 else 1.0
        cx = cx_at(z)
        ring = []
        for i in range(segs):
            a = i / segs * 2 * math.pi
            ring.append(bm.verts.new((cx + math.cos(a) * w * sh, math.sin(a) * h * max(0.35, sh), z)))
        rings.append(ring)
    for k in range(rows):
        for i in range(segs):
            j = (i + 1) % segs
            f = bm.faces.new((rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]))
            for l, (ii, kk) in zip(f.loops, ((i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1))):
                l[uv].uv = (ii / segs, kk / rows * 4)
    # Mund offen (die Klinge steckt darin), Spitze geschlossen
    c = bm.verts.new((cx_at(z_to), 0.0, z_to + 0.004))
    for i in range(segs):
        bm.faces.new((rings[-1][i], rings[-1][(i + 1) % segs], c))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return solid_from_bm(name, bm, role, True)


def band(name, z, length, pad, role='gold'):
    """Messing-Beschlag um den Körper (Mundblech, Mittelband, Ortband)"""
    return body(name, z, z + length, 0.0085 + pad, 0.0062 + pad, rows=3, segs=12, role=role, tip_round=0.0001)


def scheide():
    P = []
    P.append(body('S_koerper', 0.105, 0.875, 0.0065, 0.0058))
    # Mundblech (Messing) mit Wulst, Mittelband, Ortband
    P.append(band('S_mund', 0.098, 0.06, 0.0012))
    P.append(band('S_mund_wulst', 0.098, 0.012, 0.0028))
    P.append(band('S_mitte', 0.46, 0.035, 0.0008))
    ort = body('S_ort', 0.79, 0.885, 0.0085, 0.0074, rows=8, segs=12, role='gold', tip_round=0.05)
    P.append(ort)
    # Tragringe am Mundblech und am Mittelband (Riemen zur Hüfte), dazu kurze Riemen
    for zi, nm in ((0.13, 'S_ring1'), (0.475, 'S_ring2')):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.012, minor_radius=0.0022, major_segments=14, minor_segments=5, location=(cx_at(zi) - 0.036, 0, zi), rotation=(math.pi / 2, 0, 0))
        r = bpy.context.active_object; r.name = nm; r.data.materials.append(mat('gold')); P.append(r)
    P.append(sweep('S_riemen1', [(-0.046, 0, 0.13), (-0.07, 0.004, 0.105), (-0.1, 0.006, 0.07)], 0.0042, 6, 'leather'))
    P.append(sweep('S_riemen2', [(cx_at(0.475) - 0.046, 0, 0.475), (cx_at(0.475) - 0.08, 0.004, 0.43), (cx_at(0.475) - 0.11, 0.006, 0.36)], 0.0042, 6, 'leather'))
    return P


build_model(scheide(), 'w_saebel_scheide', 'w_saebel_scheide')
clear_gear()
