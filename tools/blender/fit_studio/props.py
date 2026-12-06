"""Sturmkrone Fit-Studio · Einstellungen der Szene (alle Regler der Seitenleiste)."""
import bpy
from bpy.props import BoolProperty, EnumProperty, FloatProperty, FloatVectorProperty, IntProperty, StringProperty

from . import core

_ITEMS = {}      # Listen der Aufklapp-Menüs festhalten (Blender verlangt dauerhafte Zeichenketten)


def _paths():
    from .scene_fit import P
    try:
        return P()
    except Exception:
        return None


def part_items(self, context):
    paths = _paths()
    key = ('teil', self.sex, self.category)
    if paths is None:
        _ITEMS[key] = [('NONE', '(Projekt nicht gefunden)', '')]
        return _ITEMS[key]
    parts = core.list_parts(paths, self.category, self.sex)
    items = []
    for p in parts:
        mark = ' ✎' if p.file in (core.load_hand_tuned(paths).get('teile') or {}) else ''
        items.append((p.stem, p.label + mark, f'Datei {p.file}.glb' + (' – von Hand angepasst' if mark else '')))
    _ITEMS[key] = items or [('NONE', '(keine Teile)', '')]
    return _ITEMS[key]


def ref_items(self, context):
    paths = _paths()
    key = ('ref', self.sex, self.ref_category)
    items = [('NONE', 'keins', 'Kein Vergleichsteil')]
    if paths is not None:
        for p in core.list_parts(paths, self.ref_category, self.sex):
            items.append((p.stem, p.label, f'Datei {p.file}.glb (nur ansehen)'))
    _ITEMS[key] = items
    return items


def _upd(fn_name, module='scene_fit'):
    def f(self, context):
        if getattr(self, 'loading', False):
            return
        import importlib
        mod = importlib.import_module(f'{__package__}.{module}')
        getattr(mod, fn_name)()
    return f


def _upd_tab(self, context):
    from . import scene_fit, scene_weapons
    scene_fit.leave_check(context)
    if self.active_brush != 'NONE':
        scene_fit.stop_brush(context)
    if self.mask_brush != 'NONE':
        scene_fit.stop_mask_paint(context)
    scene_weapons.show_tab(context, self.tab)
    if self.tab == 'EBENEN' and self.loaded_kind == 'kleidung':
        self.game_view = True


def _upd_check(self, context):
    if self.loading:
        return
    from . import scene_fit
    scene_fit.update_check(context)


def _upd_pokes(self, context):
    from . import scene_fit
    if self.show_pokes:
        if scene_fit.C.get('checking'):
            scene_fit.update_check(context)
        else:
            scene_fit.refresh_pokes(force=True)
    else:
        scene_fit.set_shading_attr(False)


def _upd_game_view(self, context):
    from . import scene_fit
    ob = scene_fit.obj(scene_fit.BODY)
    md = ob.modifiers.get('FS_Spielansicht') if ob else None
    if md is not None and self.mask_brush == 'NONE':
        md.show_viewport = self.game_view


def _upd_brush(self, context):
    from . import scene_fit
    ob = scene_fit.obj(scene_fit.PART)
    if ob is not None and ob.mode == 'SCULPT':
        scene_fit.sculpt_settings(context)


def _upd_mask_brush(self, context):
    ts = context.tool_settings
    wp = ts.weight_paint
    br = wp.brush if wp else None
    if br is not None:
        br.size = int(self.mask_size)
    ups = getattr(wp, 'unified_paint_settings', None) or getattr(ts, 'unified_paint_settings', None)
    if ups is not None:
        ups.size = int(self.mask_size)
    from . import scene_fit
    b = scene_fit.obj(scene_fit.BODY)
    if b is not None:
        b.data.use_mirror_x = self.mask_mirror
    if hasattr(wp, 'use_symmetry_x'):
        wp.use_symmetry_x = self.mask_mirror


def _upd_weapon(self, context):
    if self.loading:
        return
    from . import scene_weapons
    scene_weapons.update_view(context)


def _grip_get(side):
    def g(self):
        c = getattr(self, f'w_f{side}_curl')
        return (c[0] + c[1] + c[2]) / 3.0
    return g


def _grip_set(side):
    def s(self, value):
        c = list(getattr(self, f'w_f{side}_curl'))
        d = value - (c[0] + c[1] + c[2]) / 3.0
        setattr(self, f'w_f{side}_curl', [max(-30.0, min(120.0, x + d)) for x in c])
    return s


def _free_grip_get(self):
    c = self.w_free_curl
    return (c[0] + c[1] + c[2]) / 3.0


def _free_grip_set(self, value):
    c = list(self.w_free_curl)
    d = value - (c[0] + c[1] + c[2]) / 3.0
    self.w_free_curl = [max(-30.0, min(120.0, x + d)) for x in c]


SEX_ITEMS = [(g, core.SEX_LABEL[g], '') for g in core.SEXES]
CAT_ITEMS = [(c, l, '') for c, l in core.CATEGORIES]
WEAPON_ITEMS = [(w, l, '') for w, l in core.WEAPONS]


def _cm(name, desc, upd, soft=10.0, hard=25.0):
    return FloatVectorProperty(name=name, description=desc, size=3, subtype='XYZ', unit='NONE', default=(0, 0, 0), soft_min=-soft, soft_max=soft,
                               min=-hard, max=hard,
                               step=10, precision=2, update=upd)


def _deg(name, desc, upd, soft=90.0, hard=180.0):
    return FloatVectorProperty(name=name, description=desc, size=3, subtype='XYZ', default=(0, 0, 0), soft_min=-soft, soft_max=soft, step=100,
                               min=-hard, max=hard,
                               precision=1, update=upd)


class FitStudioProps(bpy.types.PropertyGroup):
    loading: BoolProperty(default=False, options={'SKIP_SAVE'})
    tab: EnumProperty(name='Reiter', items=[('PASSFORM', 'Passform', 'Teil anpassen und ausrichten', 'MOD_CLOTH', 0),
                                            ('EBENEN', 'Körper-Ebenen', 'Welche Haut unter dem Teil ausgeblendet wird', 'MOD_MASK', 1),
                                            ('WAFFEN', 'Waffen', 'Größe, Halt, Holster und Finger', 'TOOL_SETTINGS', 2)], update=_upd_tab)
    sex: EnumProperty(name='Geschlecht', items=SEX_ITEMS)
    category: EnumProperty(name='Kategorie', items=CAT_ITEMS)
    part: EnumProperty(name='Teil', items=part_items)
    ref_category: EnumProperty(name='Vergleich', items=CAT_ITEMS, default='top')
    ref_part: EnumProperty(name='Referenz-Teil', items=ref_items, description='Zweites Teil zum Vergleich (nur ansehen, nicht veränderbar)')
    loaded_file: StringProperty(default='')
    loaded_stem: StringProperty(default='')
    loaded_kind: StringProperty(default='')
    loaded_label: StringProperty(default='')
    status: StringProperty(default='')

    # Pinsel (Reiter 1)
    active_brush: StringProperty(default='NONE')
    brush_size: IntProperty(name='Größe', description='Pinselgröße in Bildpunkten', default=60, min=5, max=400, update=_upd_brush)
    brush_strength: FloatProperty(name='Stärke', default=0.35, min=0.01, max=1.0, update=_upd_brush)
    mirror_x: BoolProperty(name='X-Symmetrie', description='Links und rechts gleichzeitig formen', default=True, update=_upd_brush)

    # Hüte und Zubehör
    move: FloatVectorProperty(name='Verschieben (cm)', size=3, subtype='XYZ', default=(0, 0, 0), soft_min=-5, soft_max=5, step=5, precision=2,
                              update=_upd('apply_transform_and_check'))
    turn: FloatVectorProperty(name='Drehen (°)', size=3, subtype='XYZ', default=(0, 0, 0), soft_min=-25, soft_max=25, step=50, precision=1,
                              update=_upd('apply_transform_and_check'))
    grow: FloatProperty(name='Größe (%)', default=100.0, soft_min=85, soft_max=115, min=50, max=150, step=10, precision=1,
                        update=_upd('apply_transform_and_check'))

    # Prüfzeile
    pose: EnumProperty(name='Haltung', items=[('GRUND', 'Grund', 'Ruhelage (hier wird geformt)'), ('STAND', 'Stand', 'Stehen wie im Hafen'),
                                              ('KAMPF', 'Kampf', 'Kampfhaltung mit gezogenem Säbel')], update=_upd_check)
    build: EnumProperty(name='Statur', items=[('DUENN', 'Dünn', ''), ('NORMAL', 'Normal', ''), ('BREIT', 'Breit', '')], default='NORMAL',
                        update=_upd_check)
    gewicht: FloatProperty(name='Gewicht', description='Wie der Gewicht-Regler im Editor (links dünn, rechts kräftig)', default=0.0, min=-1, max=1,
                           update=_upd_check)
    statur: FloatProperty(name='Statur', description='Wie der Muskel-Regler im Editor', default=0.0, min=0, max=1, update=_upd_check)
    show_pokes: BoolProperty(name='Haut-Durchstich zeigen', description='Rot: Haut sticht durch · Orange: knapp · Blau: steht weit ab',
                             default=True, update=_upd_pokes)

    # Reiter 2
    game_view: BoolProperty(name='Spielansicht', description='Ausgeblendete Haut wirklich verstecken (wie im Spiel)', default=True,
                            update=_upd_game_view)
    mask_brush: StringProperty(default='NONE')
    mask_size: IntProperty(name='Größe', default=40, min=5, max=300, update=_upd_mask_brush)
    mask_mirror: BoolProperty(name='X-Symmetrie', default=True, update=_upd_mask_brush)
    holes: IntProperty(default=-1)

    # Reiter 3
    w_weapon: EnumProperty(name='Waffe', items=WEAPON_ITEMS)
    w_sex: EnumProperty(name='Figur', items=SEX_ITEMS)
    w_loaded: StringProperty(default='')
    w_loaded_g: StringProperty(default='')
    w_tuned: BoolProperty(default=False)
    w_mode: EnumProperty(name='Ansicht', items=[('KAMPF', 'Kampf', 'Waffe in der Hand (Kampf- bzw. Wirkhaltung)'),
                                                ('HOLSTER', 'Holster', 'Weggesteckt: Scheide, Rücken, Hüfte'),
                                                ('RUHE', 'Ruhe', 'Freie Hände ohne Waffe')], update=_upd_weapon)
    w_size: FloatProperty(name='Größe (%)', description='Größe der ganzen Waffe (Klinge samt Scheide, Stablänge, Buch)', default=100.0,
                          min=50, max=160, soft_min=70, soft_max=130, step=10, precision=1, update=_upd_weapon)
    w_hand_r_p: _cm('Verschieben (cm)', 'Lage in der rechten Hand', _upd_weapon)
    w_hand_r_r: _deg('Drehen (°)', 'Drehung in der rechten Hand', _upd_weapon)
    w_hand_l_p: _cm('Verschieben (cm)', 'Lage in der linken Hand', _upd_weapon)
    w_hand_l_r: _deg('Drehen (°)', 'Drehung in der linken Hand', _upd_weapon)
    w_holster_p: _cm('Verschieben (cm)', 'Lage auf Rücken bzw. Hüfte (weggesteckt)', _upd_weapon, 20, 30)
    w_holster_r: _deg('Drehen (°)', 'Drehung weggesteckt', _upd_weapon)
    w_scab_p: _cm('Verschieben (cm)', 'Lage der Hüftscheide', _upd_weapon, 15, 30)
    w_scab_r: _deg('Drehen (°)', 'Drehung der Hüftscheide', _upd_weapon, 45)
    w_lamp: _cm('Laterne (cm)', 'Verschiebung der Hüft-Laterne zu dieser Waffe', _upd_weapon, 15, 30)
    w_show_lamp: BoolProperty(name='Laterne zeigen', default=True, update=_upd_weapon)
    w_hand_side: EnumProperty(name='Hand', items=[('r', 'Rechte Hand', ''), ('l', 'Linke Hand', '')])
    w_fr_curl: FloatVectorProperty(name='Glieder (°)', size=3, default=(60, 70, 50), min=-30, max=120, step=100, precision=1, update=_upd_weapon)
    w_fr_thumb: FloatProperty(name='Daumen (°)', default=40, min=-30, max=120, step=100, precision=1, update=_upd_weapon)
    w_fr_spread: FloatProperty(name='Finger spreizen (°)', default=0, min=-30, max=30, step=50, precision=1, update=_upd_weapon)
    w_fr_wrist: _deg('Handgelenk (°)', 'Handgelenk in den Achsen der Halterung', _upd_weapon, 40, 90)
    w_fr_grip: FloatProperty(name='Griff schließen (°)', description='Alle drei Glieder zugleich beugen', min=-30, max=120, step=100,
                             precision=1, get=_grip_get('r'), set=_grip_set('r'))
    w_fl_curl: FloatVectorProperty(name='Glieder (°)', size=3, default=(60, 70, 50), min=-30, max=120, step=100, precision=1, update=_upd_weapon)
    w_fl_thumb: FloatProperty(name='Daumen (°)', default=40, min=-30, max=120, step=100, precision=1, update=_upd_weapon)
    w_fl_spread: FloatProperty(name='Finger spreizen (°)', default=0, min=-30, max=30, step=50, precision=1, update=_upd_weapon)
    w_fl_wrist: _deg('Handgelenk (°)', 'Handgelenk in den Achsen der Halterung', _upd_weapon, 40, 90)
    w_fl_grip: FloatProperty(name='Griff schließen (°)', description='Alle drei Glieder zugleich beugen', min=-30, max=120, step=100,
                             precision=1, get=_grip_get('l'), set=_grip_set('l'))
    w_free_curl: FloatVectorProperty(name='Glieder (°)', size=3, default=(20, 25, 15), min=-30, max=120, step=100, precision=1,
                                     update=_upd_weapon)
    w_free_thumb: FloatProperty(name='Daumen (°)', default=20, min=-30, max=120, step=100, precision=1, update=_upd_weapon)
    w_free_spread: FloatProperty(name='Finger spreizen (°)', default=0, min=-30, max=30, step=50, precision=1, update=_upd_weapon)
    w_free_grip: FloatProperty(name='Hand schließen (°)', min=-30, max=120, step=100, precision=1, get=_free_grip_get, set=_free_grip_set)
    w_more_fingers: BoolProperty(name='Einzelne Fingerglieder', default=False)
    w_more_sizes: BoolProperty(name='Größen aller Waffen', default=False)


def register():
    bpy.utils.register_class(FitStudioProps)
    bpy.types.Scene.fit_studio = bpy.props.PointerProperty(type=FitStudioProps)


def unregister():
    del bpy.types.Scene.fit_studio
    bpy.utils.unregister_class(FitStudioProps)
