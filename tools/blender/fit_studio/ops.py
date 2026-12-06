"""Sturmkrone Fit-Studio · Knöpfe (Operatoren), Hintergrund-Aufträge und der Wächter."""
import os
import time

import bpy
from bpy.props import BoolProperty, IntProperty, StringProperty

from . import core, scene_fit, scene_weapons

JOB = {'job': None, 'kind': '', 'after': None}
NOTE = {'lines': [], 'clip': [], 'last': 0.0}


def fs(context):
    return context.scene.fit_studio


def note(*lines):
    NOTE['lines'] = [l for l in lines if l][-6:]
    NOTE['last'] = time.time()


def busy():
    j = JOB['job']
    return j is not None and not j.done


class _Base:
    bl_options = {'REGISTER'}

    @classmethod
    def poll(cls, context):
        return not busy() and context.scene is not None and hasattr(context.scene, 'fit_studio')


def _part_of(f):
    return core.Part(f.loaded_stem, f.sex) if f.loaded_stem else None


# ---------------------------------------------------------------- Reiter 1
class FS_OT_load_part(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.load_part'
    bl_label = 'Teil laden'
    bl_description = 'Teil laden: legt beim ersten Mal eine Sicherung an und arbeitet nur in einer Kopie (qa_tmp/fit_studio)'
    bl_options = {'REGISTER'}

    def execute(self, context):
        f = fs(context)
        if f.part in ('', 'NONE'):
            self.report({'WARNING'}, 'Kein Teil gewählt')
            return {'CANCELLED'}
        if scene_fit.P() is None:
            self.report({'ERROR'}, 'Projektordner nicht gefunden (Einstellungen des Addons)')
            return {'CANCELLED'}
        part = core.Part(f.part, f.sex)
        ref = core.Part(f.ref_part, f.sex) if f.ref_part not in ('', 'NONE') else None
        wm = context.window_manager
        wm.progress_begin(0, 1)
        try:
            msgs = scene_fit.load_part(context, part, ref)
        finally:
            wm.progress_end()
        f.tab = 'PASSFORM' if f.tab == 'WAFFEN' else f.tab
        scene_weapons.show_tab(context, f.tab)
        note(f'„{part.label}“ ({core.SEX_LABEL[part.g]}) geladen.', *msgs)
        if scene_fit.C.get('rt_err_mm') is not None:
            print('[Fit-Studio] Körper-Abgleich mit der Aufnahme:', scene_fit.C['rt_err_mm'], 'mm')
        return {'FINISHED'}


class FS_OT_brush(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.brush'
    bl_label = 'Pinsel'
    mode: StringProperty()

    @classmethod
    def description(cls, context, props):
        return {'ZIEHEN': 'Stoff greifen und verschieben', 'WEITER': 'Stoff vom Körper weg aufweiten',
                'ENGER': 'Stoff enger an den Körper ziehen', 'GLAETTEN': 'Dellen und Falten glätten'}.get(props.mode, '')

    def execute(self, context):
        err = scene_fit.start_brush(context, self.mode)
        if err:
            self.report({'WARNING'}, err)
            return {'CANCELLED'}
        fs(context).pose = 'GRUND'
        return {'FINISHED'}


class FS_OT_brush_stop(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.brush_stop'
    bl_label = 'Pinsel ablegen'
    bl_description = 'Formen beenden (zurück zur Ansicht)'

    def execute(self, context):
        scene_fit.stop_brush(context)
        scene_fit.refresh_pokes(force=True)
        return {'FINISHED'}


class FS_OT_reset_transform(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.reset_transform'
    bl_label = 'Lage zurück'
    bl_description = 'Verschieben, Drehen und Größe auf den Ausgangswert'

    def execute(self, context):
        f = fs(context)
        f.loading = True
        f.move = (0, 0, 0); f.turn = (0, 0, 0); f.grow = 100.0
        f.loading = False
        scene_fit.apply_transform_and_check()
        return {'FINISHED'}


class FS_OT_discard(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.discard'
    bl_label = 'Formänderungen verwerfen'
    bl_description = 'Die Form des Teils auf den Stand der Quelldatei zurücksetzen (Entwurf und Spiel bleiben, bis du sicherst)'

    def invoke(self, context, event):
        return context.window_manager.invoke_confirm(self, event, title='Formänderungen verwerfen?',
                                                     message='Die Form springt auf den Stand beim ersten Laden zurück.', confirm_text='Verwerfen')

    def execute(self, context):
        ob = scene_fit.obj(scene_fit.PART)
        if ob is None or 'part' not in scene_fit.C:
            return {'CANCELLED'}
        scene_fit.stop_brush(context)
        scene_fit.set_coords(ob, scene_fit.C['part']['Pq'])
        scene_fit.C['last_good'] = scene_fit.C['part']['Pq'].copy()
        scene_fit.refresh_pokes(force=True)
        note('Form auf den Ausgangsstand zurückgesetzt (noch nicht gesichert).')
        return {'FINISHED'}


# ---------------------------------------------------------------- Reiter 2
class FS_OT_mask_zone(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.mask_zone'
    bl_label = 'Zone'
    zone: StringProperty()
    hide: BoolProperty()

    @classmethod
    def description(cls, context, props):
        lab = dict(scene_fit.ZONES).get(props.zone, props.zone)
        return f'Haut „{lab}“ ' + ('ausblenden (unter dem Teil)' if props.hide else 'wieder zeigen')

    def execute(self, context):
        if 'body' not in scene_fit.C:
            return {'CANCELLED'}
        scene_fit.mask_zone(self.zone, self.hide)
        scene_fit.bump_mask()
        fs(context).holes = -1
        return {'FINISHED'}


class FS_OT_mask_ring(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.mask_ring'
    bl_label = 'Ring'
    delta: IntProperty()

    @classmethod
    def description(cls, context, props):
        return 'Ausgeblendete Fläche um einen Ring Haut vergrößern' if props.delta > 0 else 'Ausgeblendete Fläche um einen Ring verkleinern'

    def execute(self, context):
        if 'body' not in scene_fit.C:
            return {'CANCELLED'}
        scene_fit.mask_ring(self.delta)
        scene_fit.bump_mask()
        fs(context).holes = -1
        return {'FINISHED'}


class FS_OT_mask_paint(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.mask_paint'
    bl_label = 'Haut-Pinsel'
    hide: BoolProperty()

    @classmethod
    def description(cls, context, props):
        return 'Mit dem Pinsel Haut ausblenden (malt rot)' if props.hide else 'Mit dem Pinsel Haut wieder zeigen (malt blau)'

    def execute(self, context):
        f = fs(context)
        if f.loaded_kind != 'kleidung':
            self.report({'WARNING'}, 'Haut-Ebenen gibt es nur für Kleidung')
            return {'CANCELLED'}
        err = scene_fit.start_mask_paint(context, self.hide)
        if err:
            self.report({'WARNING'}, err)
            return {'CANCELLED'}
        return {'FINISHED'}


class FS_OT_mask_paint_stop(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.mask_paint_stop'
    bl_label = 'Pinsel ablegen'
    bl_description = 'Malen beenden'

    def execute(self, context):
        scene_fit.stop_mask_paint(context)
        fs(context).holes = -1
        return {'FINISHED'}


class FS_OT_mask_holes(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.mask_holes'
    bl_label = 'Löcher suchen'
    bl_description = 'Ausgeblendete Haut ohne Stoff darüber finden (dort sähe man durch die Figur)'
    fix: BoolProperty(default=False)

    def execute(self, context):
        holes = scene_fit.mask_holes()
        f = fs(context)
        if self.fix and holes:
            hid = set(scene_fit.mask_get_hidden().tolist()) - set(holes)
            scene_fit.mask_set_hidden(sorted(hid))
            scene_fit.bump_mask()
            note(f'{len(holes)} Löcher wieder mit Haut gefüllt.')
            f.holes = 0
        else:
            f.holes = len(holes)
            note('Keine Löcher – überall liegt Stoff über der ausgeblendeten Haut.' if not holes else
                 f'{len(holes)} Hautpunkte ausgeblendet, aber ohne Stoff darüber.')
        return {'FINISHED'}


class FS_OT_mask_auto(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.mask_auto'
    bl_label = 'Handarbeit an der Maske verwerfen'
    bl_description = 'Maske auf den Stand im Spiel zurück (eigene Änderungen an der Haut verwerfen)'

    def invoke(self, context, event):
        return context.window_manager.invoke_confirm(self, event, title='Maske zurücksetzen?', message='Alle Haut-Änderungen seit dem letzten '
                                                     '„Ins Spiel übernehmen“ und alle Haut-Handarbeit dieses Teils werden verworfen.',
                                                     confirm_text='Zurücksetzen')

    def execute(self, context):
        live = scene_fit.C.get('mask_live')
        if live is None:
            return {'CANCELLED'}
        fh, fsh = scene_fit.C.get('force_hide', set()), scene_fit.C.get('force_show', set())
        base = (set(live.tolist()) - set(fh)) | set(fsh)
        scene_fit.mask_set_hidden(sorted(base))
        scene_fit.C['force_hide'], scene_fit.C['force_show'] = set(), set()
        scene_fit.C['mask_live'] = scene_fit.mask_get_hidden()
        scene_fit.bump_mask()
        note('Maske = automatische Abdeckung (Handarbeit verworfen; wirkt im Spiel nach „Ins Spiel übernehmen“).')
        return {'FINISHED'}


# ---------------------------------------------------------------- Sichern (Reiter 1 und 2)
class FS_OT_save_draft(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.save_draft'
    bl_label = 'Entwurf sichern'
    bl_description = 'Arbeitsstand sichern (Form, Lage, Maske). Das Spiel bleibt unverändert'

    def execute(self, context):
        if 'part' not in scene_fit.C:
            return {'CANCELLED'}
        meta = scene_fit.save_draft()
        note(f'Entwurf gesichert ({meta["zeit"]}, größte Änderung {meta["bewegt_mm"]} mm).')
        return {'FINISHED'}


class FS_OT_export(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.export'
    bl_label = 'Export'
    live: BoolProperty(default=False)

    @classmethod
    def description(cls, context, props):
        if props.live:
            return ('Ins Spiel übernehmen: frische Gewichte, alle 18 Morphs, Haut-Abdeckung, Draco, Prüfung – dann ins Spiel kopieren '
                    'und als „von Hand angepasst“ markieren')
        return 'Probelauf: alles wie beim Übernehmen, aber nur in den Sandkasten (qa_tmp/fit_studio/stage) – das Spiel bleibt unverändert'

    def invoke(self, context, event):
        if self.live:
            f = fs(context)
            msg = f'„{f.loaded_label}“ wird im Spiel ersetzt. Die Sicherung des Originals bleibt erhalten.'
            if f.loaded_kind == 'haar':
                msg += ' Die Fassung unter Hüten wird mit erneuert.'
            return context.window_manager.invoke_confirm(self, event, title='Ins Spiel übernehmen?', message=msg, confirm_text='Übernehmen')
        return self.execute(context)

    def execute(self, context):
        if 'part' not in scene_fit.C:
            self.report({'WARNING'}, 'Erst ein Teil laden')
            return {'CANCELLED'}
        object_mode = scene_fit.object_mode
        scene_fit.stop_brush(context) if fs(context).active_brush != 'NONE' else None
        if fs(context).mask_brush != 'NONE':
            scene_fit.stop_mask_paint(context)
        object_mode(context)
        paths = scene_fit.P()
        part = scene_fit.C['part']['part']
        jp, stage = scene_fit.export_job(self.live)
        steps = core.export_steps(paths, part, jp, stage, bpy.app.binary_path, self.live, os.path.join(paths.wear, part.file + '.glb'))
        log = os.path.join(core.draft_dir(paths, part), 'protokoll.txt')
        title = ('Ins Spiel übernehmen: ' if self.live else 'Probelauf: ') + part.label
        JOB['job'] = core.Job(title, steps, log).start()
        JOB['kind'] = 'live' if self.live else 'probe'
        JOB['after'] = None
        note(title + ' läuft …')
        return {'FINISHED'}


class FS_OT_restore(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.restore'
    bl_label = 'Auf Original zurücksetzen'
    bl_description = 'Spiel-Dateien dieses Teils aus der Sicherung zurückholen, Handarbeits-Markierung entfernen, Entwurf in den Papierkorb'

    def invoke(self, context, event):
        f = fs(context)
        return context.window_manager.invoke_confirm(self, event, title='Auf Original zurücksetzen?',
                                                     message=f'„{f.loaded_label}“ kommt im Spiel auf den Stand vor dem Fit-Studio zurück. '
                                                     'Der Entwurf landet im Papierkorb (qa_tmp/fit_studio/arbeit/_papierkorb).',
                                                     confirm_text='Zurücksetzen')

    def execute(self, context):
        f = fs(context)
        part = _part_of(f)
        if part is None:
            return {'CANCELLED'}
        paths = scene_fit.P()
        if not core.has_backup(paths, part):
            self.report({'INFO'}, 'Keine Sicherung vorhanden – das Teil wurde nie verändert')
        done = core.restore_original(paths, part)
        scene_fit.load_part(context, part, None)
        note('Original wiederhergestellt: ' + (', '.join(done) if done else 'nichts zu tun'))
        return {'FINISHED'}


# ---------------------------------------------------------------- Reiter 3
class FS_OT_weapon_load(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.weapon_load'
    bl_label = 'Waffe laden'
    bl_description = 'Spielfigur mit der Waffe in Kampf-, Holster- und Ruhehaltung zeigen'

    def execute(self, context):
        f = fs(context)
        scene_fit.leave_check(context)
        if f.active_brush != 'NONE':
            scene_fit.stop_brush(context)
        if f.mask_brush != 'NONE':
            scene_fit.stop_mask_paint(context)
        msgs = scene_weapons.load_weapon(context, f.w_weapon, f.w_sex)
        scene_weapons.show_tab(context, 'WAFFEN')
        NOTE['clip'] = []
        note(f'{core.WEAPON_LABEL[f.w_weapon]} ({core.SEX_LABEL[f.w_sex]}) geladen.', *msgs)
        return {'FINISHED'}


class FS_OT_weapon_reset_group(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.weapon_reset_group'
    bl_label = 'Zurück'
    bl_description = 'Diese Werte auf den Spiel-Standard zurück'
    group: StringProperty()

    def execute(self, context):
        f = fs(context)
        g = self.group
        f.loading = True
        try:
            if g == 'size':
                f.w_size = 100.0
            elif g in ('hand_r', 'hand_l'):
                s = g[-1]
                setattr(f, f'w_hand_{s}_p', (0, 0, 0)); setattr(f, f'w_hand_{s}_r', (0, 0, 0))
            elif g in ('holster', 'scab'):
                setattr(f, f'w_{g}_p', (0, 0, 0)); setattr(f, f'w_{g}_r', (0, 0, 0))
            elif g == 'lamp':
                f.w_lamp = (0, 0, 0)
            elif g in ('fing_r', 'fing_l'):
                s = g[-1]
                d = scene_weapons.W.get('fing0', {}).get(s)
                if d:
                    setattr(f, f'w_f{s}_curl', d['curl']); setattr(f, f'w_f{s}_thumb', d['thumb'])
                    setattr(f, f'w_f{s}_spread', d['spread']); setattr(f, f'w_f{s}_wrist', (0, 0, 0))
            elif g == 'free':
                d = scene_weapons.W.get('free0')
                if d:
                    f.w_free_curl = d['curl']; f.w_free_thumb = d['thumb']; f.w_free_spread = d['spread']
        finally:
            f.loading = False
        scene_weapons.update_view(context)
        return {'FINISHED'}


class FS_OT_weapon_mirror_fingers(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.weapon_mirror_fingers'
    bl_label = 'Auf die andere Hand übertragen'
    bl_description = 'Griff dieser Hand auf die andere Hand kopieren (Handgelenk gespiegelt)'
    src: StringProperty(default='r')

    def execute(self, context):
        f = fs(context)
        s, d = self.src, ('l' if self.src == 'r' else 'r')
        if d not in scene_weapons.W.get('fing0', {}):
            self.report({'INFO'}, 'Die andere Hand hält bei dieser Waffe nichts')
            return {'CANCELLED'}
        f.loading = True
        try:
            setattr(f, f'w_f{d}_curl', getattr(f, f'w_f{s}_curl'))
            setattr(f, f'w_f{d}_thumb', getattr(f, f'w_f{s}_thumb'))
            setattr(f, f'w_f{d}_spread', getattr(f, f'w_f{s}_spread'))
            w = getattr(f, f'w_f{s}_wrist')
            setattr(f, f'w_f{d}_wrist', (w[0], -w[1], -w[2]))
        finally:
            f.loading = False
        scene_weapons.update_view(context)
        return {'FINISHED'}


class FS_OT_weapon_clip(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.weapon_clip'
    bl_label = 'Durchdringung prüfen'
    bl_description = 'Waffe, Scheide und Laterne gegen den Körper und gegeneinander prüfen (aktuelle Ansicht)'

    def execute(self, context):
        NOTE['clip'] = scene_weapons.clip_check()
        return {'FINISHED'}


class FS_OT_weapon_save_draft(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.weapon_save_draft'
    bl_label = 'Entwurf sichern'
    bl_description = 'Werte dieser Waffe sichern (das Spiel bleibt unverändert)'

    def execute(self, context):
        if not scene_weapons.W.get('wid'):
            return {'CANCELLED'}
        js = scene_weapons.save_draft()
        note(f'Entwurf gesichert ({js["zeit"]}): ' + (', '.join(sorted(js['tune'])) or 'alles Standard'))
        return {'FINISHED'}


class FS_OT_weapon_apply(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.weapon_apply'
    bl_label = 'Ins Spiel übernehmen'
    bl_description = ('Werte in src/data/heroHandTuned.ts schreiben, Waffe als „von Hand angepasst“ markieren und den Vertrags-Test laufen '
                      'lassen (schlägt er fehl, kommt die alte Datei zurück)')

    def invoke(self, context, event):
        f = fs(context)
        return context.window_manager.invoke_confirm(self, event, title='Waffen-Werte übernehmen?',
                                                     message=f'{core.WEAPON_LABEL.get(f.w_loaded, f.w_loaded)}: Größe, Lagen und Finger gelten '
                                                     'danach im Spiel (nach dem nächsten Bauen bzw. Neuladen).', confirm_text='Übernehmen')

    def execute(self, context):
        if not scene_weapons.W.get('wid'):
            return {'CANCELLED'}
        paths = scene_fit.P()
        prev = scene_weapons.apply_to_game()
        log = os.path.join(paths.arbeit, scene_weapons.W['wid'], 'protokoll.txt')
        JOB['job'] = core.Job('Vertrags-Test der Werte', core.vitest_steps(paths, prev), log).start()
        JOB['kind'] = 'waffe'
        JOB['after'] = None
        note('Werte geschrieben – Vertrags-Test läuft …')
        return {'FINISHED'}


class FS_OT_weapon_reset(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.weapon_reset'
    bl_label = 'Auf Original zurücksetzen'
    bl_description = 'Werte dieser Waffe aus dem Spiel entfernen (Standard ohne Fit-Studio), Entwurf in den Papierkorb'

    def invoke(self, context, event):
        return context.window_manager.invoke_confirm(self, event, title='Waffe zurücksetzen?',
                                                     message='Größe, Lagen und Griff dieser Waffe kommen auf den Spiel-Standard.',
                                                     confirm_text='Zurücksetzen')

    def execute(self, context):
        if not scene_weapons.W.get('wid'):
            return {'CANCELLED'}
        scene_weapons.reset_weapon()
        note('Waffe auf Spiel-Standard zurückgesetzt.')
        return {'FINISHED'}


class FS_OT_free_reset(_Base, bpy.types.Operator):
    bl_idname = 'fitstudio.free_reset'
    bl_label = 'Freie Hand: Standard im Spiel'
    bl_description = 'Eigenen Griff der freien Hand aus dem Spiel entfernen (Haltung „locker“ des Spiels)'

    def execute(self, context):
        if not scene_weapons.W.get('wid'):
            return {'CANCELLED'}
        scene_weapons.reset_free_hand()
        note('Freie Hand: wieder Standard.')
        return {'FINISHED'}


class FS_OT_job_cancel(bpy.types.Operator):
    bl_idname = 'fitstudio.job_cancel'
    bl_label = 'Abbrechen'
    bl_description = 'Laufenden Auftrag abbrechen (das Spiel bleibt unverändert, solange nicht kopiert wurde)'

    def execute(self, context):
        if busy():
            JOB['job'].cancel()
        return {'FINISHED'}


class FS_OT_open_log(bpy.types.Operator):
    bl_idname = 'fitstudio.open_log'
    bl_label = 'Protokoll öffnen'
    bl_description = 'Protokoll des letzten Auftrags im Text-Editor von Blender öffnen'

    def execute(self, context):
        j = JOB['job']
        if j is None or not os.path.exists(j.log_path):
            return {'CANCELLED'}
        t = bpy.data.texts.get('Fit-Studio Protokoll') or bpy.data.texts.new('Fit-Studio Protokoll')
        t.clear()
        t.write(open(j.log_path, encoding='utf-8', errors='replace').read()[-200000:])
        note('Protokoll steht im Text-Editor („Fit-Studio Protokoll“).')
        return {'FINISHED'}


# ---------------------------------------------------------------- Wächter (alle 0,25 s)
_last_poke = [0.0]


def _redraw():
    wm = bpy.context.window_manager
    for w in wm.windows:
        for a in w.screen.areas:
            if a.type == 'VIEW_3D':
                a.tag_redraw()


def tick():
    try:
        sc = bpy.context.scene
        f = getattr(sc, 'fit_studio', None)
        if f is None:
            return 0.5
        msg = scene_fit.body_guard() if 'body' in scene_fit.C else None
        msg = scene_fit.part_guard() or msg
        if msg:
            note(msg)
        ob = scene_fit.obj(scene_fit.PART)
        if ob is not None and ob.mode == 'SCULPT' and f.show_pokes and time.time() - _last_poke[0] > 0.6:
            _last_poke[0] = time.time()
            scene_fit.refresh_pokes()
        elif ob is not None and ob.mode == 'OBJECT':
            scene_fit.remember_good()
        j = JOB['job']
        if j is not None:
            if j.done and JOB['after'] is None:
                JOB['after'] = True
                _finish(j)
            _redraw()
    except Exception as e:      # der Wächter darf nie stehen bleiben
        print('[Fit-Studio] Wächter:', e)
    return 0.25


def _finish(j):
    kind = JOB['kind']
    if j.ok:
        if kind == 'live':
            scene_fit.after_live(True)
            note('Fertig: im Spiel übernommen und als „von Hand angepasst“ markiert.', *[t for ok, t in j.result.get('checks', [])][:3])
        elif kind == 'probe':
            b = j.result.get('blender') or {}
            note('Probelauf bestanden (Sandkasten).', f'Eckpunkte {b.get("verts")}, Abdeckung {b.get("cover", "–")}',
                 *[t for ok, t in j.result.get('checks', [])][:3])
        elif kind == 'waffe':
            note('Fertig: Werte im Spiel, Vertrags-Test grün.')
    else:
        note('Abgebrochen: ' + (j.error or 'Fehler'), 'Das Spiel ist unverändert.' if kind != 'waffe' else 'Die vorige Werte-Datei ist zurück.')
        if kind == 'waffe':
            wt, fh, ht = core.read_ts(scene_fit.P())
            scene_weapons.props_from_tune(bpy.context.scene.fit_studio, wt.get(scene_weapons.W.get('wid'), {}), fh)
            scene_weapons.update_view()


CLASSES = (FS_OT_load_part, FS_OT_brush, FS_OT_brush_stop, FS_OT_reset_transform, FS_OT_discard, FS_OT_mask_zone, FS_OT_mask_ring,
           FS_OT_mask_paint, FS_OT_mask_paint_stop, FS_OT_mask_holes, FS_OT_mask_auto, FS_OT_save_draft, FS_OT_export, FS_OT_restore,
           FS_OT_weapon_load, FS_OT_weapon_reset_group, FS_OT_weapon_mirror_fingers, FS_OT_weapon_clip, FS_OT_weapon_save_draft,
           FS_OT_weapon_apply, FS_OT_weapon_reset, FS_OT_free_reset, FS_OT_job_cancel, FS_OT_open_log)
