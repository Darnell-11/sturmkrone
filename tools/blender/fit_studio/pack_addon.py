"""Installations-Paket des Fit-Studios bauen: python tools/blender/fit_studio/pack_addon.py
Ergebnis: qa_tmp/fit_studio/Sturmkrone-Fit-Studio.zip (in Blender: Einstellungen → Add-ons → Von Datenträger installieren)."""
import os
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'qa_tmp', 'fit_studio', 'Sturmkrone-Fit-Studio.zip')
FILES = ['__init__.py', 'core.py', 'poses.py', 'props.py', 'ops.py', 'ui.py', 'scene_fit.py', 'scene_weapons.py', 'fs_export.py',
         'ANLEITUNG.md', 'data/poses_male.json', 'data/poses_female.json']

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for f in FILES:
        z.write(os.path.join(HERE, f), 'fit_studio/' + f)
print(OUT, round(os.path.getsize(OUT) / 1e6, 1), 'MB')
