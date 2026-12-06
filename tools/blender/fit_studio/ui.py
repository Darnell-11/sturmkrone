"""Sturmkrone Fit-Studio · Seitenleiste (3D-Ansicht → N → Reiter „Fit-Studio“)."""
import time

import bpy

from . import core, ops, scene_fit, scene_weapons


def _f(context):
    return context.scene.fit_studio


def _step(layout, n, title, icon='NONE'):
    box = layout.box()
    row = box.row()
    row.label(text=f'{n}. {title}', icon=icon)
    return box


def _job_box(layout):
    j = ops.JOB['job']
    if j is None:
        return
    box = layout.box()
    if not j.done:
        box.label(text=j.title, icon='SORTTIME')
        box.progress(factor=(j.step - 1 + 0.5) / max(1, j.total), type='BAR', text=f'Schritt {j.step}/{j.total}')
        box.label(text=j.text[:70])
        box.operator('fitstudio.job_cancel', icon='CANCEL')
    else:
        box.label(text=('✓ ' if j.ok else '✗ ') + j.title, icon='CHECKMARK' if j.ok else 'ERROR')
        if not j.ok:
            box.label(text=j.error[:80])
        for ok, t in (j.result.get('checks') or [])[:8]:
            box.label(text=t[:80], icon='CHECKMARK' if ok else 'ERROR')
        box.operator('fitstudio.open_log', icon='TEXT')


def _notes(layout):
    if ops.NOTE['lines'] and time.time() - ops.NOTE['last'] < 600:
        col = layout.column(align=True)
        for i, l in enumerate(ops.NOTE['lines']):
            col.label(text=l[:90], icon='INFO' if i == 0 else 'BLANK1')


class FS_PT_main(bpy.types.Panel):
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = 'Fit-Studio'
    bl_label = 'Sturmkrone Fit-Studio'

    def draw(self, context):
        f = _f(context)
        lay = self.layout
        paths = None
        try:
            paths = scene_fit.P()
        except Exception:
            pass
        if paths is None:
            lay.label(text='Projektordner nicht gefunden.', icon='ERROR')
            lay.label(text='Bearbeiten → Einstellungen → Add-ons → Fit-Studio')
            return
        row = lay.row(align=True)
        row.scale_y = 1.2
        row.prop_enum(f, 'tab', 'PASSFORM', text='Passform')
        row.prop_enum(f, 'tab', 'EBENEN', text='Haut')
        row.prop_enum(f, 'tab', 'WAFFEN', text='Waffen')
        _notes(lay)
        _job_box(lay)


class _Tab:
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = 'Fit-Studio'
    bl_parent_id = 'FS_PT_main'
    bl_options = {'HIDE_HEADER'}
    TAB = ''

    @classmethod
    def poll(cls, context):
        return hasattr(context.scene, 'fit_studio') and context.scene.fit_studio.tab == cls.TAB


def _choose_part(lay, f):
    box = _step(lay, 1, 'Teil wählen', 'OUTLINER_OB_ARMATURE')
    col = box.column(align=True)
    col.row().prop(f, 'sex', expand=True)
    col.prop(f, 'category', text='')
    col.prop(f, 'part', text='')
    row = box.row(align=True)
    row.prop(f, 'ref_category', text='')
    row.prop(f, 'ref_part', text='')
    r = box.row()
    r.scale_y = 1.4
    r.operator('fitstudio.load_part', icon='IMPORT')
    if f.loaded_file:
        p = core.Part(f.loaded_stem, f.sex)
        info = box.column(align=True)
        info.label(text=f'Geladen: {f.loaded_label} ({core.SEX_LABEL.get(f.sex, f.sex)})', icon='CHECKMARK')
        ht = core.load_hand_tuned(scene_fit.P()).get('teile') or {}
        if f.loaded_file in ht:
            info.label(text='Im Spiel von Hand angepasst (✎)', icon='GREASEPENCIL')
        if core.has_backup(scene_fit.P(), p):
            info.label(text='Sicherung des Originals liegt bereit', icon='LOCKED')


def _save_box(lay, f, n):
    box = _step(lay, n, 'Sichern', 'FILE_TICK')
    col = box.column(align=True)
    col.operator('fitstudio.save_draft', icon='FILE_TICK')
    col.operator('fitstudio.export', text='Probelauf (Sandkasten)', icon='PLAY').live = False
    r = col.row(align=True)
    r.scale_y = 1.4
    r.operator('fitstudio.export', text='Ins Spiel übernehmen', icon='EXPORT').live = True
    col.separator()
    col.operator('fitstudio.restore', icon='LOOP_BACK')
    if f.loaded_kind == 'kopf' and f.loaded_stem.startswith('hat_'):
        box.label(text='Hinweis: Hut-Frisuren richten sich nach diesem Hut.', icon='INFO')


class FS_PT_passform(_Tab, bpy.types.Panel):
    bl_idname = 'FS_PT_passform'
    bl_label = 'Passform'
    TAB = 'PASSFORM'

    def draw(self, context):
        f = _f(context)
        lay = self.layout
        _choose_part(lay, f)
        if not f.loaded_file or 'part' not in scene_fit.C:
            lay.label(text='Erst ein Teil laden.', icon='INFO')
            return
        # 2: Formen bzw. Ausrichten
        if f.loaded_kind == 'kopf':
            box = _step(lay, 2, 'Ausrichten (am Kopf)', 'OBJECT_ORIGIN')
            col = box.column(align=True)
            col.prop(f, 'move')
            col.prop(f, 'turn')
            col.prop(f, 'grow')
            box.operator('fitstudio.reset_transform', icon='LOOP_BACK')
            box.label(text='Feinheiten an der Form: Pinsel unten.', icon='INFO')
        box = _step(lay, 3 if f.loaded_kind == 'kopf' else 2, 'Formen (Pinsel)', 'SCULPTMODE_HLT')
        grid = box.grid_flow(columns=2, align=True)
        for mode, lab, ic in (('ZIEHEN', 'Ziehen', 'VIEW_PAN'), ('GLAETTEN', 'Glätten', 'MOD_SMOOTH'),
                              ('ENGER', 'Enger', 'FULLSCREEN_EXIT'), ('WEITER', 'Weiter', 'FULLSCREEN_ENTER')):
            op = grid.operator('fitstudio.brush', text=lab, icon=ic, depress=f.active_brush == mode)
            op.mode = mode
        col = box.column(align=True)
        col.prop(f, 'brush_size')
        col.prop(f, 'brush_strength', slider=True)
        col.prop(f, 'mirror_x')
        if f.active_brush != 'NONE':
            box.operator('fitstudio.brush_stop', icon='CHECKMARK')
            box.label(text='Malen mit linker Maustaste · Strg+Z = zurück', icon='MOUSE_LMB')
        box.operator('fitstudio.discard', icon='TRASH')
        # Prüfen
        box = _step(lay, 4 if f.loaded_kind == 'kopf' else 3, 'Prüfen', 'HIDE_OFF')
        box.row().prop(f, 'pose', expand=True)
        box.row().prop(f, 'build', expand=True)
        col = box.column(align=True)
        col.prop(f, 'gewicht', slider=True)
        col.prop(f, 'statur', slider=True)
        box.prop(f, 'show_pokes')
        pk = scene_fit.C.get('pokes')
        if f.show_pokes and pk:
            red, orange, mn = pk
            if red:
                box.label(text=f'{red} Stellen: Haut sticht durch (rot)', icon='ERROR')
            else:
                box.label(text='Keine Durchstiche', icon='CHECKMARK')
            if orange:
                box.label(text=f'{orange} Stellen knapp (orange, < 2 mm)', icon='INFO')
        if scene_fit.checking(f):
            box.label(text='Prüfansicht: Formen geht nur in „Grund“ + „Normal“.', icon='INFO')
        _save_box(lay, f, 5 if f.loaded_kind == 'kopf' else 4)


class FS_PT_ebenen(_Tab, bpy.types.Panel):
    bl_idname = 'FS_PT_ebenen'
    bl_label = 'Körper-Ebenen'
    TAB = 'EBENEN'

    def draw(self, context):
        f = _f(context)
        lay = self.layout
        _choose_part(lay, f)
        if not f.loaded_file or 'part' not in scene_fit.C:
            lay.label(text='Erst ein Teil laden.', icon='INFO')
            return
        if f.loaded_kind != 'kleidung':
            box = lay.box()
            box.label(text='Frisuren, Hüte und Zubehör blenden im Spiel', icon='INFO')
            box.label(text='keine Haut aus – hier gibt es nichts einzustellen.')
            return
        box = _step(lay, 2, 'Zonen (Haut unter dem Teil)', 'MOD_MASK')
        box.prop(f, 'game_view')
        r = box.row()
        r.label(text='sichtbar', icon='HIDE_OFF')
        r.label(text='versteckt', icon='HIDE_ON')
        box.label(text='teilweise versteckt', icon='RADIOBUT_ON')
        grid = box.column(align=True)
        for zid, lab in scene_fit.ZONES:
            k = scene_fit.zone_state(zid)
            row = grid.row(align=True)
            ic = 'HIDE_ON' if k > 0.95 else 'HIDE_OFF' if k < 0.05 else 'RADIOBUT_ON'
            row.label(text=lab, icon=ic)
            op = row.operator('fitstudio.mask_zone', text='', icon='HIDE_ON'); op.zone = zid; op.hide = True
            op = row.operator('fitstudio.mask_zone', text='', icon='HIDE_OFF'); op.zone = zid; op.hide = False
        r = box.row(align=True)
        r.operator('fitstudio.mask_ring', text='Ring −1', icon='REMOVE').delta = -1
        r.operator('fitstudio.mask_ring', text='Ring +1', icon='ADD').delta = 1
        box = _step(lay, 3, 'Haut-Pinsel', 'BRUSH_DATA')
        r = box.row(align=True)
        r.operator('fitstudio.mask_paint', text='Haut verstecken', icon='HIDE_ON', depress=f.mask_brush == 'HIDE').hide = True
        r.operator('fitstudio.mask_paint', text='Haut zeigen', icon='HIDE_OFF', depress=f.mask_brush == 'SHOW').hide = False
        col = box.column(align=True)
        col.prop(f, 'mask_size')
        col.prop(f, 'mask_mirror')
        if f.mask_brush != 'NONE':
            box.operator('fitstudio.mask_paint_stop', icon='CHECKMARK')
            box.label(text='Rot = ausgeblendet, Blau = sichtbar', icon='INFO')
        box = _step(lay, 4, 'Prüfen', 'VIEWZOOM')
        r = box.row(align=True)
        r.operator('fitstudio.mask_holes', text='Löcher suchen', icon='VIEWZOOM').fix = False
        if f.holes > 0:
            box.label(text=f'{f.holes} Hautpunkte ohne Stoff darüber', icon='ERROR')
            box.operator('fitstudio.mask_holes', text='Löcher wieder zeigen', icon='HIDE_OFF').fix = True
        elif f.holes == 0:
            box.label(text='Keine Löcher', icon='CHECKMARK')
        box.row().prop(f, 'pose', expand=True)
        box.operator('fitstudio.mask_auto', icon='LOOP_BACK')
        _save_box(lay, f, 5)


class FS_PT_waffen(_Tab, bpy.types.Panel):
    bl_idname = 'FS_PT_waffen'
    bl_label = 'Waffen'
    TAB = 'WAFFEN'

    def draw(self, context):
        f = _f(context)
        lay = self.layout
        box = _step(lay, 1, 'Waffe wählen', 'TOOL_SETTINGS')
        box.row().prop(f, 'w_sex', expand=True)
        box.prop(f, 'w_weapon', text='')
        r = box.row()
        r.scale_y = 1.4
        r.operator('fitstudio.weapon_load', icon='IMPORT')
        W = scene_weapons.W
        if not W.get('wid'):
            lay.label(text='Erst eine Waffe laden.', icon='INFO')
            return
        box.label(text=f'Geladen: {core.WEAPON_LABEL[W["wid"]]} ({core.SEX_LABEL[W["g"]]})' + (' · im Spiel angepasst ✎' if f.w_tuned else ''),
                  icon='CHECKMARK')
        box.row().prop(f, 'w_mode', expand=True)
        kind = poses.weapon_kind(W['meta'], W['wid'])
        # Größe
        box = _step(lay, 2, 'Größe', 'FULLSCREEN_ENTER')
        r = box.row(align=True)
        r.prop(f, 'w_size', slider=True)
        r.operator('fitstudio.weapon_reset_group', text='', icon='LOOP_BACK').group = 'size'
        L, k, lim, cls, ok = W.get('size') or scene_weapons.size_report(W['wid'], W['g'], f.w_size / 100)
        box.label(text=f'Waffe {L * 100:.0f} cm = {k * 100:.0f} % der Körpergröße', icon='CHECKMARK' if ok else 'ERROR')
        box.label(text=f'{cls}: höchstens {lim * 100:.0f} %' + ('' if ok else ' – zu groß'))
        box.prop(f, 'w_more_sizes', icon='TRIA_DOWN' if f.w_more_sizes else 'TRIA_RIGHT', emboss=False)
        if f.w_more_sizes:
            col = box.column(align=True)
            for lab, L2, k2, lim2, cls2, ok2 in scene_weapons.size_table(W['g']):
                col.label(text=f'{lab}: {L2 * 100:.0f} cm · {k2 * 100:.0f} % (≤ {lim2 * 100:.0f} %)', icon='CHECKMARK' if ok2 else 'ERROR')
        # Lage
        box = _step(lay, 3, 'Lage', 'ORIENTATION_GIMBAL')
        if f.w_mode == 'KAMPF':
            sides = [s for s in ('r', 'l') if s in (scene_weapons.poses.load(W['g'])['frames'][f'{W["wid"]}:kampf']['weapon'])]
            for s in sides:
                sub = box.column(align=True)
                hdr = sub.row(align=True)
                hdr.label(text='In der rechten Hand' if s == 'r' else 'In der linken Hand')
                hdr.operator('fitstudio.weapon_reset_group', text='', icon='LOOP_BACK').group = f'hand_{s}'
                sub.prop(f, f'w_hand_{s}_p')
                sub.prop(f, f'w_hand_{s}_r')
        elif f.w_mode == 'HOLSTER':
            if kind == 'faust':
                box.label(text='Faustwaffen bleiben auch weggesteckt an der Hand.', icon='INFO')
            elif kind in ('saebel', 'scheide'):
                box.label(text='Klinge steckt in der Scheide – die Scheide bewegt beides.', icon='INFO')
            else:
                sub = box.column(align=True)
                hdr = sub.row(align=True)
                hdr.label(text='Auf dem Rücken' if kind in ('ruecken', 'stab') else 'An der Hüfte')
                hdr.operator('fitstudio.weapon_reset_group', text='', icon='LOOP_BACK').group = 'holster'
                sub.prop(f, 'w_holster_p')
                sub.prop(f, 'w_holster_r')
        else:
            box.label(text='Ruhe: keine Waffe – nur die freien Hände.', icon='INFO')
        if kind in ('saebel', 'scheide') and f.w_mode != 'RUHE':
            sub = box.column(align=True)
            hdr = sub.row(align=True)
            hdr.label(text='Hüftscheide' + (' (links gespiegelt)' if W['wid'] == 'w_doppelklinge' else ''))
            hdr.operator('fitstudio.weapon_reset_group', text='', icon='LOOP_BACK').group = 'scab'
            sub.prop(f, 'w_scab_p')
            sub.prop(f, 'w_scab_r')
        if W.get('lamp') is not None and f.w_mode != 'RUHE':
            sub = box.column(align=True)
            hdr = sub.row(align=True)
            hdr.prop(f, 'w_show_lamp')
            hdr.operator('fitstudio.weapon_reset_group', text='', icon='LOOP_BACK').group = 'lamp'
            sub.prop(f, 'w_lamp')
        # Finger
        box = _step(lay, 4, 'Finger', 'VIEW_PAN')
        fing = [s for s in ('r', 'l') if s in W.get('fing0', {})]
        if f.w_mode == 'KAMPF' and fing:
            if len(fing) > 1:
                box.row().prop(f, 'w_hand_side', expand=True)
            s = f.w_hand_side if f.w_hand_side in fing else fing[0]
            col = box.column(align=True)
            hdr = col.row(align=True)
            hdr.label(text='Griff ' + ('rechte Hand' if s == 'r' else 'linke Hand'))
            hdr.operator('fitstudio.weapon_reset_group', text='', icon='LOOP_BACK').group = f'fing_{s}'
            col.prop(f, f'w_f{s}_grip', slider=True)
            col.prop(f, f'w_f{s}_thumb', slider=True)
            col.prop(f, f'w_f{s}_spread', slider=True)
            col.prop(f, f'w_f{s}_wrist')
            box.prop(f, 'w_more_fingers', icon='TRIA_DOWN' if f.w_more_fingers else 'TRIA_RIGHT', emboss=False)
            if f.w_more_fingers:
                c2 = box.column(align=True)
                curl = f'w_f{s}_curl'
                c2.prop(f, curl, index=0, text='Grundglied (°)', slider=True)
                c2.prop(f, curl, index=1, text='Mittelglied (°)', slider=True)
                c2.prop(f, curl, index=2, text='Endglied (°)', slider=True)
            if len(fing) > 1:
                box.operator('fitstudio.weapon_mirror_fingers', icon='MOD_MIRROR').src = s
        free_col = box.column(align=True)
        hdr = free_col.row(align=True)
        hdr.label(text='Freie Hand (alle Waffen, Ruhe)')
        hdr.operator('fitstudio.weapon_reset_group', text='', icon='LOOP_BACK').group = 'free'
        free_col.prop(f, 'w_free_grip', slider=True)
        free_col.prop(f, 'w_free_thumb', slider=True)
        free_col.prop(f, 'w_free_spread', slider=True)
        if f.w_more_fingers:
            free_col.prop(f, 'w_free_curl', index=0, text='Grundglied (°)', slider=True)
            free_col.prop(f, 'w_free_curl', index=1, text='Mittelglied (°)', slider=True)
            free_col.prop(f, 'w_free_curl', index=2, text='Endglied (°)', slider=True)
        # Prüfen
        box = _step(lay, 5, 'Prüfen', 'VIEWZOOM')
        box.operator('fitstudio.weapon_clip', icon='MOD_PHYSICS')
        for l in ops.NOTE['clip']:
            box.label(text=l[:90], icon='CHECKMARK' if l.endswith('frei') else 'INFO')
        # Sichern
        box = _step(lay, 6, 'Sichern', 'FILE_TICK')
        col = box.column(align=True)
        col.operator('fitstudio.weapon_save_draft', icon='FILE_TICK')
        r = col.row(align=True)
        r.scale_y = 1.4
        r.operator('fitstudio.weapon_apply', icon='EXPORT')
        col.separator()
        col.operator('fitstudio.weapon_reset', icon='LOOP_BACK')
        col.operator('fitstudio.free_reset', icon='LOOP_BACK')


from . import poses  # noqa: E402  (für weapon_kind in der Zeichnung)

CLASSES = (FS_PT_main, FS_PT_passform, FS_PT_ebenen, FS_PT_waffen)
