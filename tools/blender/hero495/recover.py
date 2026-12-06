# Abdeck-Liste eines fertigen Kleidungsteils neu rechnen (das Netz bleibt unverändert): geschlossene Hosen (`seal` in RAWREC) verdecken die ganze
# Beinhaut darunter.
#   blender --background --factory-startup --python tools/blender/hero495/recover.py -- legs_schaerpe
import sys
_EARGV = list(sys.argv)
sys.argv = [_EARGV[0]]
exec(open(r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/hatraw.py', encoding='utf-8').read())
sys.argv = _EARGV
_X = _EARGV[_EARGV.index('--') + 1:] if '--' in _EARGV else []
for NAME in [a for a in _X if '=' not in a]:
    rec = RAWREC[NAME]
    for g in SEXES:
        if f'SK_Src_{g}' not in bpy.data.objects:
            load_base(g)
        mesh = glb_mesh(os.path.join(DEST, f'{NAME}_{g}.glb'))
        cov = cover_strict(None, g, mesh=mesh, **SEAL) if rec.get('seal') else cover_strict(None, g, mesh=mesh, **rec.get('cover', {}))
        jp = os.path.join(DEST, f'{NAME}_{g}.json')
        meta = json.load(open(jp))
        old = len(meta.get('cover', []))
        bd = body_data(g)
        z = bd['P'][cov][:, 2]
        meta['cover'] = [int(i) for i in cov]
        json.dump(meta, open(jp, 'w'))
        print('RECOVER', NAME, g, 'alt', old, 'neu', len(cov), 'von', len(bd['P']), 'z', round(float(z.min()), 3), round(float(z.max()), 3), flush=True)
print('RECOVER FERTIG', flush=True)
