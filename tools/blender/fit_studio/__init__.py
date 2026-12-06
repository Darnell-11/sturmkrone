"""Sturmkrone Fit-Studio – deutsches Blender-Addon zum Nachstellen von Kleidung, Frisuren, Hüten, Haut-Ebenen und Waffen der Spielfigur.

Bedienung: 3D-Ansicht → Taste N → Reiter „Fit-Studio“. Anleitung: tools/blender/fit_studio/ANLEITUNG.md
"""
bl_info = {
    'name': 'Sturmkrone Fit-Studio',
    'author': 'Sturmkrone',
    'version': (1, 0, 0),
    'blender': (4, 2, 0),
    'location': '3D-Ansicht › Seitenleiste (N) › Fit-Studio',
    'description': 'Passform, Haut-Ebenen und Waffen der Sturmkrone-Figur von Hand nachstellen und sicher ins Spiel übernehmen',
    'category': '3D View',
}

import bpy
from bpy.app.handlers import persistent
from bpy.props import StringProperty

from . import ops, props, scene_fit, ui


class FitStudioPrefs(bpy.types.AddonPreferences):
    bl_idname = __package__

    project_path: StringProperty(name='Projektordner', subtype='DIR_PATH', default='',
                                 description='Ordner des Spiels (enthält package.json). Leer = automatisch suchen')

    def draw(self, context):
        from . import core
        lay = self.layout
        lay.prop(self, 'project_path')
        root = core.find_root(self.project_path)
        lay.label(text=('Gefunden: ' + root) if root else 'Projektordner nicht gefunden – bitte oben eintragen.',
                  icon='CHECKMARK' if root else 'ERROR')


@persistent
def _on_load(_):
    # die Rechen-Daten gehören zur alten Datei: nach dem Öffnen einer anderen Datei „Teil laden“ bzw. „Waffe laden“ neu drücken
    scene_fit.C.clear()
    from . import scene_weapons
    scene_weapons.W.clear()
    for sc in bpy.data.scenes:
        f = getattr(sc, 'fit_studio', None)
        if f is not None:
            f.loaded_file = ''
            f.w_loaded = ''
            f.active_brush = 'NONE'
            f.mask_brush = 'NONE'


_CLASSES = (FitStudioPrefs,) + ops.CLASSES + ui.CLASSES


def register():
    props.register()
    for c in _CLASSES:
        bpy.utils.register_class(c)
    if not bpy.app.timers.is_registered(ops.tick):
        bpy.app.timers.register(ops.tick, first_interval=0.5, persistent=True)
    if _on_load not in bpy.app.handlers.load_post:
        bpy.app.handlers.load_post.append(_on_load)


def unregister():
    if bpy.app.timers.is_registered(ops.tick):
        bpy.app.timers.unregister(ops.tick)
    if _on_load in bpy.app.handlers.load_post:
        bpy.app.handlers.load_post.remove(_on_load)
    for c in reversed(_CLASSES):
        bpy.utils.unregister_class(c)
    props.unregister()
