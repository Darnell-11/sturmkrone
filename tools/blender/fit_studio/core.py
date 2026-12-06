"""Sturmkrone Fit-Studio · Kern (ohne bpy): Pfade, Teile-Katalog, Sicherungen, Entwürfe, Handarbeits-Liste, Werte-Datei des Spiels,
Prüfung exportierter Dateien und der Hintergrund-Auftrag für „Ins Spiel übernehmen“.

Sicherheitsregeln (Nutzer-Vorgaben 4.9.5b):
  * Beim ersten Laden eines Teils entsteht eine Sicherung des Live-Stands (`qa_tmp/fit_studio/backup/`) – sie wird nie überschrieben.
  * Gearbeitet wird an einer Kopie (`qa_tmp/fit_studio/arbeit/<datei>/`). Live-Dateien ändert nur „Ins Spiel übernehmen“.
  * Der Körper (`body_male`/`body_female`) wird nie geschrieben.
"""
import glob
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import threading
import time

SEXES = ('male', 'female')
SEX_LABEL = {'male': 'Mann', 'female': 'Frau'}
CATEGORIES = (('hair', 'Frisuren'), ('top', 'Oberteile'), ('legs', 'Hosen'), ('feet', 'Stiefel'), ('hat', 'Hüte'), ('extra', 'Extras'))
CAT_LABEL = dict(CATEGORIES)
KEYS = ['weight', 'thin', 'muscle', 'waist', 'bust', 'hips', 'jaw', 'chin', 'cheek', 'eyeSize', 'eyeTilt', 'browHeight', 'browTilt',
        'noseWidth', 'noseProfile', 'ears', 'lips', 'mouthWidth']

# Namen wie im Spiel (src/data/heroWear.ts, src/data/characterParts.ts)
NAMES = {
    'top_leinenhemd': 'Leinenhemd', 'top_kette': 'Kettenhemd', 'top_leder': 'Lederwams', 'top_gehrock': 'Gehrock', 'top_marine': 'Marine-Rock',
    'top_waffenrock': 'Waffenrock', 'top_robe': 'Robe',
    'legs_schaerpe': 'Leinenhose mit Schärpe', 'legs_kette': 'Kettenhose', 'legs_leder': 'Lederhose', 'legs_stoffhose': 'Segeltuchhose',
    'legs_beinschienen': 'Hose mit Beinschienen',
    'feet_sandale': 'Sandalen', 'feet_kettenstiefel': 'Kettenstiefel', 'feet_lederschuh': 'Lederschuhe', 'feet_seestiefel': 'Seestiefel',
    'feet_stulpen': 'Stulpenstiefel',
    'hands_bandagen': 'Armbandagen', 'hands_stulpen': 'Lederstulpen',
    'hat_dreispitz': 'Piratenhut', 'hat_bandana': 'Kopftuch', 'hat_stroh': 'Strohhut', 'hat_kapitaen': 'Kapitänshut', 'hat_kronenreif': 'Kronenreif',
    'acc_brille': 'Brille', 'acc_augenklappe': 'Augenklappe', 'acc_ohrring': 'Ohrring', 'acc_ohrringe': 'Ohrringe',
    'hair_m_corsair_waves': 'Korsarenwellen', 'hair_m_rogue_crop': 'Söldnerschnitt', 'hair_m_noble_slickback': 'Zurückgekämmt',
    'hair_m_wild_mane': 'Wilde Mähne', 'hair_m_pirate_braids': 'Seilzöpfe', 'hair_m_curly_medium': 'Naturlocken', 'hair_m_pirate_halfup': 'Halb gebunden',
    'hair_f_side_swept_long': 'Seitenwellen', 'hair_f_layered_mid': 'Stufenschnitt', 'hair_f_curly_long': 'Lockenmähne',
    'hair_f_corsair_ponytail': 'Pferdeschwanz', 'hair_f_long_braid': 'Langer Zopf', 'hair_f_corsair_bun': 'Lockerer Dutt',
    'hair_f_pirate_braidwaves': 'Zopfkranz',
}
WEAPONS = (('w_saebel', 'Säbel'), ('w_langschwert', 'Langschwert'), ('w_grossschwert', 'Großschwert'), ('w_doppelklinge', 'Doppelklingen'),
           ('w_cestus', 'Cestus'), ('w_schlagring', 'Schlagringe'), ('w_feuer', 'Feuerstab'), ('w_eis', 'Eisstab'), ('w_wasser', 'Wasserbuch'),
           ('w_wind', 'Windstab'), ('w_blitz', 'Blitzstab'), ('w_sonne', 'Sonnenstab'), ('w_mond', 'Mondstab'), ('w_schwarzloch', 'Schwarzloch-Zepter'),
           ('w_himmelslicht', 'Himmelslicht-Zepter'))
WEAPON_LABEL = dict(WEAPONS)
# nie im Studio: NPC-Gewand, Bärte (eigene Pipeline), Beute-Sets
EXCLUDE = ('npc_', 'beard_')


# ---------------------------------------------------------------- Pfade
def _ok_root(p):
    return bool(p) and os.path.isfile(os.path.join(p, 'package.json')) and os.path.isdir(os.path.join(p, 'public', 'assets', 'characters', 'hero495', 'wear'))


def find_root(pref=''):
    here = os.path.dirname(os.path.abspath(__file__))
    for c in (pref, os.environ.get('STURMKRONE_ROOT', ''), os.path.join(here, '..', '..', '..'), r'C:/Users/asuns/Downloads/Stormnights/sturmkrone'):
        if c and _ok_root(c):
            return os.path.normpath(os.path.abspath(c))
    return None


class Paths:
    def __init__(self, root):
        self.root = root
        self.hero = os.path.join(root, 'public', 'assets', 'characters', 'hero495')
        self.wear = os.path.join(self.hero, 'wear')
        self.studio = os.path.join(root, 'qa_tmp', 'fit_studio')
        self.arbeit = os.path.join(self.studio, 'arbeit')
        self.backup = os.path.join(self.studio, 'backup')
        self.stage = os.path.join(self.studio, 'stage')
        self.cache = os.path.join(self.studio, 'cache')
        self.ts = os.path.join(root, 'src', 'data', 'heroHandTuned.ts')
        self.ht_json = os.path.join(root, 'tools', 'blender', 'hero495', 'hand_tuned.json')
        self.hero495 = os.path.join(root, 'tools', 'blender', 'hero495')
        here = os.path.dirname(os.path.abspath(__file__))
        repo_data = os.path.join(root, 'tools', 'blender', 'fit_studio', 'data')
        self.data = repo_data if os.path.isdir(repo_data) else os.path.join(here, 'data')
        self.export_script = os.path.join(here, 'fs_export.py')
        for d in (self.arbeit, self.backup, self.stage, self.cache):
            os.makedirs(d, exist_ok=True)


# ---------------------------------------------------------------- Teile
def cat_of(stem):
    for pre, cat in (('hair_', 'hair'), ('top_', 'top'), ('legs_', 'legs'), ('feet_', 'feet'), ('hat_', 'hat'), ('hands_', 'extra'), ('acc_', 'extra')):
        if stem.startswith(pre):
            return cat
    return None


def kind_of(stem):
    """'kleidung' (Haut-Abdeckung, Pinsel), 'kopf' (Hut/Zubehör: starr am Kopf, Verschieben/Drehen/Skalieren), 'haar' (Frisur + Hut-Fassung)."""
    if stem.startswith('hair_'):
        return 'haar'
    if stem.startswith(('hat_', 'acc_')):
        return 'kopf'
    return 'kleidung'


def label_of(stem):
    return NAMES.get(stem, stem.split('_', 1)[-1].replace('_', ' ').title())


class Part:
    def __init__(self, stem, g):
        self.stem, self.g = stem, g
        self.file = f'{stem}_{g}'
        self.cat = cat_of(stem)
        self.kind = kind_of(stem)
        self.label = label_of(stem)

    @property
    def masks(self):
        """Nur Kleidung blendet im Spiel Haut aus (heroKit: Frisur, Hut und Zubehör tragen keine Abdeckung)."""
        return self.kind == 'kleidung'

    def live_files(self, P):
        fs = [os.path.join(P.wear, self.file + '.glb'), os.path.join(P.wear, self.file + '.json')]
        if self.kind == 'haar':
            fs.append(os.path.join(P.wear, f'{self.stem}_hat_{self.g}.glb'))
        return fs

    def __repr__(self):
        return f'Part({self.file})'


def list_parts(P, cat, g):
    out = []
    for f in sorted(os.listdir(P.wear)):
        if not f.endswith(f'_{g}.glb') or f.startswith(EXCLUDE):
            continue
        stem = f[:-len(f'_{g}.glb')]
        if stem.endswith('_hat') or cat_of(stem) != cat:
            continue
        if stem.startswith('hair_') and stem[5:7] != ('m_' if g == 'male' else 'f_'):
            continue
        out.append(Part(stem, g))
    order = list(NAMES)
    out.sort(key=lambda p: order.index(p.stem) if p.stem in order else 999)
    return out


# ---------------------------------------------------------------- Sicherungen
def ensure_backup(P, part):
    """Sicherung des Live-Stands (nur beim ersten Mal – eine vorhandene Sicherung bleibt unangetastet)."""
    made = []
    for f in part.live_files(P):
        dst = os.path.join(P.backup, os.path.basename(f))
        if os.path.exists(f) and not os.path.exists(dst):
            shutil.copy2(f, dst)
            made.append(os.path.basename(f))
    for f in (P.ts, P.ht_json):
        dst = os.path.join(P.backup, os.path.basename(f) + '.orig')
        if os.path.exists(f) and not os.path.exists(dst):
            shutil.copy2(f, dst)
    return made


def has_backup(P, part):
    return all(os.path.exists(os.path.join(P.backup, os.path.basename(f))) for f in part.live_files(P) if os.path.exists(f))


def restore_original(P, part):
    """„Auf Original zurücksetzen“: Sicherung zurück in den Live-Ordner, Eintrag aus der Handarbeits-Liste, Entwurf in den Papierkorb."""
    done = []
    for f in part.live_files(P):
        src = os.path.join(P.backup, os.path.basename(f))
        if os.path.exists(src):
            shutil.copy2(src, f)
            done.append(os.path.basename(f))
    remove_hand_tuned(P, part.file)
    d = draft_dir(P, part)
    if os.path.isdir(d):
        trash = os.path.join(P.arbeit, '_papierkorb')
        os.makedirs(trash, exist_ok=True)
        shutil.move(d, os.path.join(trash, f'{part.file}_{time.strftime("%Y%m%d-%H%M%S")}'))
    return done


# ---------------------------------------------------------------- Entwürfe
def draft_dir(P, part):
    return os.path.join(P.arbeit, part.file)


def draft_meta(P, part):
    p = os.path.join(draft_dir(P, part), 'meta.json')
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}


def prepare_draft(P, part):
    """Arbeitskopie anlegen: die Quelldatei (Topologie, auf die sich der Entwurf bezieht) bleibt eingefroren."""
    d = draft_dir(P, part)
    os.makedirs(os.path.join(d, 'versionen'), exist_ok=True)
    src = os.path.join(d, 'quelle.glb')
    if not os.path.exists(src):
        shutil.copy2(os.path.join(P.wear, part.file + '.glb'), src)
        lj = os.path.join(P.wear, part.file + '.json')
        if os.path.exists(lj):
            shutil.copy2(lj, os.path.join(d, 'quelle.json'))
    return d


def save_json(path, obj):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def keep_versions(d, keep=10):
    vs = sorted(glob.glob(os.path.join(d, 'versionen', 'entwurf_*.npz')))
    for v in vs[:-keep]:
        os.remove(v)


def live_json(P, part):
    p = os.path.join(P.wear, part.file + '.json')
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}


# ---------------------------------------------------------------- Handarbeits-Liste (hand_tuned.json + HAND_TUNED im Spiel)
def load_hand_tuned(P):
    try:
        return json.load(open(P.ht_json, encoding='utf-8'))
    except FileNotFoundError:
        return {'info': '', 'teile': {}}


def _write_ht(P, d):
    tmp = P.ht_json + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False, indent=2)
        f.write('\n')
    os.replace(tmp, P.ht_json)


def add_hand_tuned(P, key, info):
    d = load_hand_tuned(P)
    d.setdefault('teile', {})[key] = dict(info, zeit=time.strftime('%Y-%m-%d %H:%M'))
    _write_ht(P, d)
    wt, fh, ht = read_ts(P)
    if key not in ht:
        write_ts(P, wt, fh, sorted(set(ht) | {key}))


def remove_hand_tuned(P, key):
    d = load_hand_tuned(P)
    if key in d.get('teile', {}):
        del d['teile'][key]
        _write_ht(P, d)
    wt, fh, ht = read_ts(P)
    if key in ht:
        write_ts(P, wt, fh, [k for k in ht if k != key])


# ---------------------------------------------------------------- Werte-Datei des Spiels (src/data/heroHandTuned.ts)
BEGIN, END = '// FIT-STUDIO:BEGIN', '// FIT-STUDIO:END'


def _loose_json(s):
    s = s.strip()
    s = re.sub(r"'([^'\\]*)'", r'"\1"', s)
    s = re.sub(r'([{,]\s*)([A-Za-z_$][\w$]*)\s*:', r'\1"\2":', s)
    s = re.sub(r',\s*([}\]])', r'\1', s)
    return json.loads(s)


def read_ts(P):
    src = open(P.ts, encoding='utf-8').read()
    a, b = src.index(BEGIN), src.index(END)
    blk = src[a:b]

    def val(name):
        m = re.search(r'export const ' + name + r'\b[^=]*=\s*(.*?);\s*$', blk, re.S | re.M)
        return _loose_json(m.group(1)) if m else None
    return val('WEAPON_TUNE') or {}, val('FREE_HAND'), list(val('HAND_TUNED') or [])


def _r(x):
    v = round(float(x), 4)
    return 0.0 if v == 0 else v


def _clean(o):
    if isinstance(o, dict):
        return {k: _clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_clean(v) for v in o]
    if isinstance(o, float):
        return _r(o)
    return o


def write_ts(P, weapon_tune, free_hand, hand_tuned):
    src = open(P.ts, encoding='utf-8').read()
    a, b = src.index(BEGIN), src.index(END)
    lines = [BEGIN]
    if weapon_tune:
        lines.append('export const WEAPON_TUNE: Readonly<Record<string, WeaponTune>> = {')
        for k in sorted(weapon_tune):
            lines.append(f'  {json.dumps(k)}: {json.dumps(_clean(weapon_tune[k]), separators=(", ", ": "))},')
        lines.append('};')
    else:
        lines.append('export const WEAPON_TUNE: Readonly<Record<string, WeaponTune>> = {};')
    lines.append(f'export const FREE_HAND: FingerTune | null = {json.dumps(_clean(free_hand), separators=(", ", ": ")) if free_hand else "null"};')
    lines.append(f'export const HAND_TUNED: readonly string[] = {json.dumps(sorted(set(hand_tuned)))};')
    out = src[:a] + '\n'.join(lines) + '\n' + src[b:]
    tmp = P.ts + '.tmp'
    with open(tmp, 'w', encoding='utf-8', newline='\n') as f:
        f.write(out)
    os.replace(tmp, P.ts)


# ---------------------------------------------------------------- GLB-Prüfung (ohne Draco-Dekodierung: nur der JSON-Teil)
def glb_json(path):
    with open(path, 'rb') as f:
        b = f.read(20)
        jl = struct.unpack('<I', b[12:16])[0]
        return json.loads(f.read(jl))


def glb_signature(path):
    j = glb_json(path)
    m = j['meshes'][0]
    p = m['primitives'][0]
    names = (m.get('extras') or {}).get('targetNames') or []
    joints = [j['nodes'][i].get('name', '') for i in (j.get('skins') or [{}])[0].get('joints', [])]
    return dict(attrs=sorted(p['attributes']), targets=len(p.get('targets') or []), names=names, skins=len(j.get('skins') or []),
                joints=joints, verts=j['accessors'][p['attributes']['POSITION']]['count'],
                draco='KHR_draco_mesh_compression' in (j.get('extensionsUsed') or []), meshes=len(j['meshes']), prims=len(m['primitives']))


def check_wear_glb(path, ref):
    """Prüfliste einer exportierten Kleidungsdatei gegen den Live-Stand (gleiche Shader-Signatur = 0 neue Programme)."""
    s, r = glb_signature(path), glb_signature(ref) if ref and os.path.exists(ref) else None
    out = []
    out.append((s['draco'], 'Draco-verdichtet'))
    out.append((s['targets'] == 18 and list(s['names']) == KEYS, f'18 Körper-Morphs in Spiel-Reihenfolge ({s["targets"]})'))
    out.append((s['skins'] == 1 and len(s['joints']) >= 24 and all(n.startswith('J_Bip_') for n in s['joints']), f'Haut an {len(s["joints"])} Knochen'))
    out.append((s['meshes'] == 1 and s['prims'] == 1 and s['verts'] > 0, f'ein Netz, {s["verts"]} Eckpunkte'))
    if r:
        same = s['attrs'] == r['attrs'] and s['targets'] == r['targets'] and s['skins'] == r['skins']
        out.append((same, 'gleiche Shader-Signatur wie vorher (0 neue Programme): ' + ','.join(s['attrs'])))
    return out


# ---------------------------------------------------------------- Hintergrund-Auftrag
class Job:
    """Schritte nacheinander in einem Hintergrund-Faden (kein bpy darin). Zustand für die Oberfläche: `step`, `total`, `text`, `done`, `ok`, `log`."""

    def __init__(self, title, steps, log_path):
        self.title, self.steps = title, steps
        self.total = len(steps)
        self.step = 0
        self.text = 'wartet …'
        self.done = False
        self.ok = None
        self.error = ''
        self.result = {}
        self.log_path = log_path
        self.lines = []
        self.t0 = time.time()
        self.proc = None
        self.cancelled = False
        self._th = threading.Thread(target=self._run, daemon=True)

    def start(self):
        self._th.start()
        return self

    def log(self, s):
        s = str(s).rstrip()
        self.lines.append(s)
        self.lines = self.lines[-400:]
        try:
            os.makedirs(os.path.dirname(self.log_path), exist_ok=True)
            with open(self.log_path, 'a', encoding='utf-8') as f:
                f.write(s + '\n')
        except OSError:
            pass

    def run_cmd(self, argv, cwd=None, env=None, watch=None):
        e = dict(os.environ)
        e.update(env or {})
        flags = 0x08000000 if sys.platform == 'win32' else 0      # CREATE_NO_WINDOW
        self.log('> ' + ' '.join(argv))
        self.proc = subprocess.Popen(argv, cwd=cwd, env=e, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, creationflags=flags,
                                     encoding='utf-8', errors='replace')
        for line in self.proc.stdout:
            self.log(line)
            if watch:
                watch(line)
        rc = self.proc.wait()
        self.proc = None
        if self.cancelled:
            raise RuntimeError('abgebrochen')
        if rc != 0:
            raise RuntimeError(f'{os.path.basename(argv[0])} endete mit Fehler {rc}')

    def cancel(self):
        self.cancelled = True
        if self.proc:
            try:
                self.proc.kill()
            except OSError:
                pass

    def _run(self):
        try:
            for i, (label, fn) in enumerate(self.steps):
                if self.cancelled:
                    raise RuntimeError('abgebrochen')
                self.step = i + 1
                self.text = label
                self.log(f'== Schritt {i + 1}/{self.total}: {label}')
                fn(self)
            self.ok = True
            self.text = 'fertig'
        except Exception as e:
            import traceback
            self.ok = False
            self.error = str(e)
            self.text = f'Fehler: {e}'
            self.log(traceback.format_exc())
        finally:
            self.done = True
            self.log(f'== Ende nach {time.time() - self.t0:.0f} s, ok={self.ok}')


def node_exe():
    return shutil.which('node') or shutil.which('node.exe')


def export_steps(P, part, job_json, stage_dir, blender_exe, live, ref_live_glb):
    """Schritte für „Probelauf“ (live=False) und „Ins Spiel übernehmen“ (live=True)."""
    files = [part.file + '.glb', part.file + '.json'] + ([f'{part.stem}_hat_{part.g}.glb'] if part.kind == 'haar' else [])
    orig = json.load(open(job_json, encoding='utf-8')).get('orig_json') or {}

    def blender(job):
        if os.path.isdir(stage_dir):
            shutil.rmtree(stage_dir)
        os.makedirs(stage_dir)
        job.run_cmd([blender_exe, '--background', '--factory-startup', '--python', P.export_script, '--', job_json], cwd=P.root,
                    watch=lambda l: setattr(job, 'text', 'Blender: ' + l.split('FS-SCHRITT', 1)[1].strip()) if 'FS-SCHRITT' in l else None)
        res = os.path.join(stage_dir, 'ergebnis.json')
        if not os.path.exists(res):
            raise RuntimeError('Blender-Auftrag ohne Ergebnis (siehe Protokoll)')
        r = json.load(open(res, encoding='utf-8'))
        job.result['blender'] = r
        if not r.get('ok'):
            raise RuntimeError(r.get('error') or 'Export fehlgeschlagen')

    def lining(job):
        if not orig.get('lining'):
            job.log('kein Futter in der Original-JSON – nichts zu tun')
            return
        import importlib.util
        spec = importlib.util.spec_from_file_location('fix495_fs', os.path.join(P.hero495, 'fix495.py'))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        mod.WEAR = stage_dir
        job.log(json.dumps(mod.lining(part.stem, part.g)))

    def node_steps(job):
        nx = node_exe()
        if not nx:
            raise RuntimeError('Node.js nicht gefunden (wird für Draco gebraucht)')
        env = {'HERO495_WEAR_DIR': stage_dir}
        job.run_cmd([nx, os.path.join('scripts', 'hero495-pack.mjs'), part.stem], cwd=P.root, env=env)
        job.run_cmd([nx, os.path.join('scripts', 'hero495-draco.mjs'), part.stem], cwd=P.root, env=env)

    def validate(job):
        checks = []
        for f in files:
            if f.endswith('.glb'):
                ref = os.path.join(P.backup, f) if os.path.exists(os.path.join(P.backup, f)) else os.path.join(P.wear, f)
                for ok, t in check_wear_glb(os.path.join(stage_dir, f), ref):
                    checks.append((ok, f'{f}: {t}'))
        js = json.load(open(os.path.join(stage_dir, part.file + '.json'), encoding='utf-8'))
        if part.masks:
            checks.append((isinstance(js.get('cover'), list) and len(js['cover']) > 0, f'Haut-Abdeckung: {len(js.get("cover") or [])} Körperpunkte'))
        for k in ('tuck',):
            if k in orig:
                checks.append((js.get(k) == orig[k], f'{k} übernommen'))
        job.result['checks'] = checks
        for ok, t in checks:
            job.log(('OK   ' if ok else 'FEHLT ') + t)
        bad = [t for ok, t in checks if not ok]
        if bad:
            raise RuntimeError('Prüfung nicht bestanden: ' + bad[0])

    def to_live(job):
        ensure_backup(P, part)
        for f in files:
            shutil.copy2(os.path.join(stage_dir, f), os.path.join(P.wear, f))
            job.log('live: ' + f)
        b = job.result.get('blender') or {}
        add_hand_tuned(P, part.file, {'teil': part.label, 'art': part.kind, 'eckpunkte': b.get('verts'), 'abdeckung': b.get('cover')})
        job.result['live'] = files

    steps = [('Gewichte, 18 Morphs, Abdeckung, Export (Blender im Hintergrund)', blender), ('Futter unter Rissen (falls vorhanden)', lining),
             ('Fremdobjekte entfernen, Draco-Verdichtung', node_steps), ('Prüfen: Morphs, Haut, Draco, 0 neue Shader', validate)]
    if live:
        steps.append(('Ins Spiel kopieren, Handarbeits-Liste', to_live))
    return steps


def vitest_steps(P, ts_backup):
    """Nach dem Schreiben der Waffen-Werte: Vertrags-Test; schlägt er fehl, kommt die alte Werte-Datei zurück."""
    def run(job):
        nx = node_exe()
        if not nx:
            job.log('Node.js fehlt – Test übersprungen')
            return
        vit = os.path.join(P.root, 'node_modules', 'vitest', 'vitest.mjs')
        try:
            job.run_cmd([nx, vit, 'run', 'tests/fitStudioTuning.test.ts'], cwd=P.root)
        except Exception:
            if ts_backup and os.path.exists(ts_backup):
                shutil.copy2(ts_backup, P.ts)
                job.log('Werte-Datei zurückgesetzt (Test fehlgeschlagen)')
            raise
    return [('Vertrags-Test der Werte (vitest)', run)]
