"""Sturmkrone Fit-Studio · Export-Auftrag (läuft in einer EIGENEN Blender-Instanz im Hintergrund, nie in der Sitzung des Nutzers).

    blender --background --factory-startup --python fs_export.py -- <auftrag.json>

Gleicher Weg wie die automatischen Läufe – die Funktionen kommen direkt aus der Pipeline (kein Nachbau):
  Kleidung (top/legs/feet/hands): wearraw.py → `skin_and_keys` (frische Gewichte vom Zielkörper, alle 18 Morphs), `cover_strict` (mit `SEAL`
      bzw. dem `cover`-Eintrag aus `RAWREC`, geschlossene Schuhe + Fuß), dazu die Handarbeit aus Reiter 2 (`force_hide`/`force_show`),
      `export_skinned`, JSON mit allen übrigen Feldern der Originaldatei (`tuck` …).
  Hüte und Zubehör: `skin_and_keys` mit `kind='head'` (starr am Kopf), JSON wie hatraw/acc495.
  Frisuren: hair495c.py → `skin_and_keys`, `export_skinned` (dünn besetzte Morphs), Hut-Fassung über `hat_squeeze` (Unterkante der echten
      Hutkronen), JSON {tris}.
Alles landet im Zwischenordner des Auftrags (`out`) – Draco, Prüfung und das Kopieren ins Spiel erledigt das Addon danach.
"""
import json
import os
import sys
import time
import traceback

_ARGV = list(sys.argv)
FS_JOB = json.load(open(_ARGV[_ARGV.index('--') + 1], encoding='utf-8'))
FS_OUT = FS_JOB['out']
os.makedirs(FS_OUT, exist_ok=True)
FS_RES = {'ok': False, 'file': FS_JOB['file']}
FS_T0 = time.time()


def fs_step(i, n, text):
    print(f'FS-SCHRITT {i}/{n} {text}', flush=True)


def fs_finish():
    FS_RES['sec'] = round(time.time() - FS_T0, 1)
    json.dump(FS_RES, open(os.path.join(FS_OUT, 'ergebnis.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1, default=str)




def fs_main():
    sys.argv = _ARGV
    JOB, OUT, RES = FS_JOB, FS_OUT, FS_RES

    g = JOB['g']
    stem = JOB['stem']
    fs_step(2, 6, 'Zielkörper laden')
    B = base(g)

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=JOB['quelle'], merge_vertices=True)
    new = [o for o in bpy.data.objects if o not in before]
    ob = max((o for o in new if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
    for o in new:
        if o is not ob:
            bpy.data.objects.remove(o, do_unlink=True)
    ob.parent = None
    ob.matrix_world = Matrix.Identity(4)
    for md in list(ob.modifiers):
        ob.modifiers.remove(md)
    if ob.data.shape_keys:
        ob.shape_key_clear()
    ob.name = f'FS_{JOB["file"]}'
    P_old = coords(ob).copy()
    P = np.load(JOB['pos'])
    if P.shape != P_old.shape:
        raise RuntimeError(f'Entwurf passt nicht zur Quelldatei ({P.shape[0]} statt {P_old.shape[0]} Punkte)')
    set_coords(ob, P)
    moved = float(np.linalg.norm(P - P_old, axis=1).max())
    RES['moved_mm'] = round(moved * 1000, 2)
    if moved > 1e-5:
        # nach dem Formen passen die mitgelieferten Normalen nicht mehr: glatt neu (wie hair495c.clean_normals)
        me = ob.data
        try:
            with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob]):
                bpy.ops.mesh.customdata_custom_splitnormals_clear()
        except Exception:
            a = me.attributes.get('custom_normal')
            if a is not None:
                me.attributes.remove(a)
        for nm in ('sharp_edge', 'sharp_face'):
            a = me.attributes.get(nm)
            if a is not None:
                me.attributes.remove(a)
        for p in me.polygons:
            p.use_smooth = True
        me.update()

    fs_step(3, 6, 'Gewichte und 18 Morphs vom Zielkörper')
    kind = JOB['kind']
    if kind == 'kleidung':
        rec = RAWREC[stem]
    elif kind == 'kopf':
        rec = HATREC.get(stem, {'kind': 'head'}) if stem.startswith('hat_') else {'kind': 'head'}
    else:
        rec = REC_C
    out_glb = os.path.join(OUT, JOB['file'] + '.glb')
    out_json = os.path.join(OUT, JOB['file'] + '.json')
    orig = dict(JOB.get('orig_json') or {})

    if kind == 'haar':
        # Kappe ans Ende sortieren (hat_squeeze unterscheidet Kappe und Strähnen über n_hair_v)
        cap = np.zeros(len(P), bool)
        th = JOB.get('tris_hair')
        if th:
            hv = np.zeros(len(P), bool)
            for p in ob.data.polygons:
                (cap if p.index >= th else hv)[list(p.vertices)] = True
            cap &= ~hv
        else:
            # ohne Bau-Bericht: Kappe = Punkte bis 1,6 mm über der Kopfhaut (Strähnen liegen ≥ 2,2 mm darüber)
            for i, p in enumerate(coords(ob)):
                sd, loc, nor = B.signed(Vector(p))
                cap[i] = loc is not None and 0 <= sd < 0.0016
        RES['kappe'] = int(cap.sum())
        bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table()
        capl = cap.tolist()
        bm.verts.sort(key=lambda v: (1e9 if capl[v.index] else 0.0) + v.index)
        bm.to_mesh(ob.data); bm.free(); ob.data.update()
        ob['n_hair_v'] = int((~cap).sum())
        info = {'skin': skin_and_keys(ob, g, rec)}
        fs_step(4, 6, 'Export Frisur + Hut-Fassung')
        info['glb'] = export_skinned(ob, g, out_glb)
        cp = ob.copy(); cp.data = ob.data.copy(); scene().collection.objects.link(cp)
        kbs = cp.data.shape_keys.key_blocks if cp.data.shape_keys else []
        Pm = coords(cp)
        if len(kbs):
            a = np.empty(len(Pm) * 3); kbs[0].data.foreach_get('co', a); Pb = a.reshape(-1, 3)
            set_coords(cp, Pb)
        else:
            Pb = Pm
        Ph, nsq = hat_squeeze(cp, g)
        d_ = Ph - Pb
        for kb in kbs:
            a = np.empty(len(Ph) * 3); kb.data.foreach_get('co', a)
            kb.data.foreach_set('co', (a.reshape(-1, 3) + d_).ravel())
        set_coords(cp, Ph)
        info['hat_squeezed'] = nsq
        info['glb_hat'] = export_skinned(cp, g, os.path.join(OUT, f'{stem}_hat_{g}.glb'))
        meta = dict(orig)
        meta['tris'] = len(ob.data.polygons)
        RES['info'] = info
    else:
        info = skin_and_keys(ob, g, rec)
        RES['info'] = info
        meta = dict(orig)
        if kind == 'kleidung':
            fs_step(4, 6, 'Haut-Abdeckung (Strahlen wie die Pipeline) + Handarbeit')
            cov = cover_strict(ob, g, **SEAL) if rec.get('seal') else cover_strict(ob, g, **rec.get('cover', {}))
            if rec.get('shoe'):
                bdp = body_data(g)['P']; az = rig(g)['J']['J_Bip_L_Foot'][2] + 0.02
                cov = np.union1d(cov, np.nonzero(bdp[:, 2] < az)[0])
            auto = set(int(i) for i in cov)
            fh = set(int(i) for i in JOB.get('force_hide') or [])
            fs = set(int(i) for i in JOB.get('force_show') or [])
            nb = len(body_data(g)['P'])
            final = sorted(i for i in (auto | fh) - fs if 0 <= i < nb)
            RES['cover'] = {'auto': len(auto), 'verstecken': len(fh), 'zeigen': len(fs), 'gesamt': len(final)}
            meta.pop('lining', None)          # neu über fix495.lining (das Addon), falls die Originaldatei Futter hatte
            meta['cover'] = final
            meta['tris'] = len(ob.data.polygons)
        elif stem.startswith('hat_'):
            meta = {'cover': []}
        else:
            meta['tris'] = len(ob.data.polygons)
        fs_step(5, 6, 'Export')
        RES['glb'] = export_skinned(ob, g, out_glb)
    with open(out_json, 'w', encoding='utf-8') as f:
        json.dump(meta, f)

    # ---------------------------------------------------------------- Selbstprüfung: wieder einlesen
    fs_step(6, 6, 'Selbstprüfung (wieder einlesen)')
    checks = []
    outs = [out_glb] + ([os.path.join(OUT, f'{stem}_hat_{g}.glb')] if kind == 'haar' else [])
    for pth in outs:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=pth)
        new = [o for o in bpy.data.objects if o not in before]
        m = max((o for o in new if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
        keys = [k.name for k in m.data.shape_keys.key_blocks] if m.data.shape_keys else []
        arm = [o for o in new if o.type == 'ARMATURE']
        checks.append({'datei': os.path.basename(pth), 'eckpunkte': len(m.data.vertices), 'morphs_ok': keys[1:] == KEYS,
                       'gruppen': len(m.vertex_groups), 'skelett': bool(arm) and len(arm[0].data.bones) >= 24})
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)
    RES['checks'] = checks
    RES['verts'] = checks[0]['eckpunkte']
    bad = [c for c in checks if not (c['morphs_ok'] and c['gruppen'] >= 20 and c['skelett'] and c['eckpunkte'] > 0)]
    if bad:
        raise RuntimeError(f'Selbstprüfung: {bad[0]}')
    RES['ok'] = True


try:
    H = os.path.join(FS_JOB['root'], 'tools', 'blender', 'hero495')
    sys.argv = [_ARGV[0]]            # die Pipeline-Skripte führen ohne „--“ nichts selbst aus
    fs_step(1, 6, 'Pipeline laden')
    if FS_JOB['kind'] == 'haar':
        exec(open(os.path.join(H, 'hair495c.py'), encoding='utf-8').read())
    else:
        exec(open(os.path.join(H, 'hatraw.py'), encoding='utf-8').read())
    import bmesh  # noqa: F401
    import numpy as np  # noqa: F401
    fs_main()
except Exception as e:
    FS_RES['error'] = f'{type(e).__name__}: {e}'
    FS_RES['trace'] = traceback.format_exc()
    print(FS_RES['trace'], flush=True)
finally:
    fs_finish()
    print('FS-EXPORT FERTIG', FS_RES.get('ok'), flush=True)
