# 4.9.8c-5: baut die ganze Gold-Master-Flotte (7 Klassen) aus einem Bauplan.
#
#   py tools/blender/build_fleet.py [klasse …] [--no-export] [--no-render] [--no-pack] [--kit] [--samples 32] [--evo 5]
#
# Je Klasse:
#   1. Bauplan aus src/data/shipGoldMaster.ts → tools/blender/<klasse>_layout.json (node tools/ships/export_gm_layout.mjs)
#   2. Blender headless: build_fregatte.py mit SK_LAYOUT (Export: <klasse>_raw.glb, Befestigungspunkte src/data/gm/<klasse>_mounts.json
#      samt ≤-1,5-cm-Prüfung, Vertex-Color/AO-Bake, Fern-Modell, Kollision)
#   3. Kontrollbilder (Cycles) 3/4-Bug, 3/4-Heck, Breitseite, Kajüte, Unterdeck nach qa_tmp/498c5_blender_preview/
#   4. Packen über optimize_glb nach public/assets/ships/<klasse>/<klasse>.glb – OHNE Texturen (--strip-textures): alle Klassen
#      teilen den Trim-Satz public/assets/ships/kit/kit_{ultra,high}.glb (--kit baut ihn aus der Fregatte neu)
#   5. Obergrenzen prüfen (Sichtmodell / Fern-Modell / Kollision) und alles in qa_tmp/498c5_fleet/fleet_report.json festhalten
# Blender läuft immer nacheinander (nie zwei Instanzen gleichzeitig).
import json, os, re, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BLENDER = os.environ.get('SK_BLENDER') or r'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe'
CLASSES = ['schaluppe', 'brigg', 'korvette', 'fregatte', 'galeone', 'linienschiff', 'leviathan']
# Obergrenzen Sichtmodell (inkl. Innenraum) / Fern-Modell / Kollisionsnetz
# 4.9.8c-7: + 8 500 Dreiecke je Mast für die Blender-Masten (gmship_rig.py: Untermast mit Mars, Stengen, Rahen mit Fußpferden, Royals) und
# + 4 000 je Klasse für den neuen Bug (Knie, Regeling, Gräting, Bugspriet mit Eselshaupt und Klüverbaum)
_MASTS = {'schaluppe': 1, 'brigg': 2, 'korvette': 3, 'fregatte': 3, 'galeone': 3, 'linienschiff': 3, 'leviathan': 4}
# 4.9.8c-9: + 3 000 je Mast (runde Spieren mit 20 – 24 Seiten statt 12 – 16) und + 9 000 je Klasse (gedrechselte Treppengeländer mit Antrittspfosten,
# Kastell-Fassade mit Bögen und Sprossenfenstern, erhöhte Hauptluke mit Barkasse/Spieren, Ankerklüsen und Kabelrollen)
# 4.9.8c-10: + 4 000 je Klasse (gmship_love.py: Pilaster, Füllungen, Gesimse an Kajütenfront und Back, Auflanger und Wassergang in der Kuhl)
CAPS = {k: (v + 11500 * _MASTS[k] + 17000, f, col) for k, (v, f, col) in {
    'schaluppe': (32000, 12000, 450), 'brigg': (44000, 16000, 500), 'korvette': (58000, 22000, 550), 'fregatte': (75000, 28000, 600),
    'galeone': (95000, 36000, 650), 'linienschiff': (118000, 45000, 750), 'leviathan': (135000, 50000, 800),
}.items()}
VIEWS = 'bug,heck,breitseite,deck,treppe,herz,kajuete,unterdeck'
FLEET_DIR = os.path.join(ROOT, 'qa_tmp', '498c5_fleet')
PREVIEW = os.path.join(ROOT, 'qa_tmp', '498c5_blender_preview')


def run(cmd, env=None, log=None):
    t = time.time()
    out = subprocess.run(cmd, cwd=ROOT, env=env, capture_output=True, text=True, encoding='utf-8', errors='replace', shell=False)
    text = (out.stdout or '') + (out.stderr or '')
    if log:
        with open(log, 'w', encoding='utf-8') as f: f.write(text)
    if out.returncode != 0 or 'Traceback' in text:
        raise RuntimeError('%s fehlgeschlagen (%.0fs):\n%s' % (' '.join(cmd[:4]), time.time() - t, text[-3000:]))
    return text, time.time() - t


def blender(cls, extra):
    env = dict(os.environ)
    env['SK_LAYOUT'] = os.path.join(ROOT, 'tools', 'blender', '%s_layout.json' % cls)
    env['PYTHONIOENCODING'] = 'utf-8'
    env.update(extra)
    return [BLENDER, '--background', '--factory-startup', '--python', os.path.join(ROOT, 'tools', 'blender', 'headless.py'), '--', 'build_fregatte.py'], env


def main(argv):
    flags = {a for a in argv if a.startswith('--')}
    val = lambda k, d: argv[argv.index(k) + 1] if k in argv and argv.index(k) + 1 < len(argv) else d
    skip = {val('--samples', ''), val('--evo', '')}
    classes = [a for a in argv if not a.startswith('--') and a not in skip] or CLASSES
    for c in classes:
        if c not in CAPS: raise SystemExit('unbekannte Klasse: %s' % c)
    os.makedirs(FLEET_DIR, exist_ok=True); os.makedirs(PREVIEW, exist_ok=True)
    rep_path = os.path.join(FLEET_DIR, 'fleet_report.json')
    report = json.load(open(rep_path, encoding='utf-8')) if os.path.exists(rep_path) else {}
    for cls in classes:
        r = report.setdefault(cls, {})
        print('==', cls, flush=True)
        run(['node', 'tools/ships/export_gm_layout.mjs', cls])
        if '--no-export' not in flags:
            cmd, env = blender(cls, {'SK_EXPORT': '1', 'SK_EVO': '3'})
            text, dt = run(cmd, env, os.path.join(FLEET_DIR, 'export_%s.log' % cls))
            vis = int(re.search(r'Sichtmodell gesamt: (\d+)', text).group(1))
            parts = dict((k, int(v)) for k, v in re.findall(r'(\w+) (\d+)', re.search(r'Teile: (.*)', text).group(1)))
            audit = json.load(open(os.path.join(FLEET_DIR, cls, 'mount_audit.json'), encoding='utf-8'))
            cv, cf, cc = CAPS[cls]
            r.update({'vis': vis, 'far': parts.get('fern'), 'col': parts.get('kollision'), 'caps': [cv, cf, cc], 'exportS': round(dt, 1),
                      'mountsBad': audit['bad'], 'mountsMaxMm': max((p[1] for p in audit['points'] if p[1] is not None), default=0)})
            ok = vis <= cv and (parts.get('fern') or 0) <= cf and (parts.get('kollision') or 0) <= cc and not audit['bad']
            r['ok'] = ok
            print('  Sicht %d/%d · Fern %s/%d · Kollision %s/%d · Halter max %.2f mm, falsch %d · %.0fs %s' % (
                vis, cv, parts.get('fern'), cf, parts.get('kollision'), cc, r['mountsMaxMm'], len(audit['bad']), dt, 'OK' if ok else 'ÜBER DER GRENZE'), flush=True)
        if '--no-render' not in flags:
            cmd, env = blender(cls, {'SK_RENDER': '1', 'SK_EVO': val('--evo', '5'), 'SK_VIEWS': VIEWS, 'SK_PASS': 'f', 'SK_SAMPLES': val('--samples', '32'),
                                     'SK_RES': '1280x720', 'SK_PREVIEW_DIR': PREVIEW})
            _, dt = run(cmd, env, os.path.join(FLEET_DIR, 'render_%s.log' % cls))
            r['renderS'] = round(dt, 1)
            print('  Kontrollbilder %.0fs' % dt, flush=True)
        if '--no-pack' not in flags:
            raw = os.path.join(FLEET_DIR, cls, '%s_raw.glb' % cls)
            dst = os.path.join(ROOT, 'public', 'assets', 'ships', cls)
            os.makedirs(dst, exist_ok=True)
            # eine Datei je Klasse für alle Grafikstufen (ohne Texturen ist Hoch = Ultra; die Stufe wählt nur den Kit)
            for old in ('%s_ultra.glb' % cls, '%s_high.glb' % cls):
                if os.path.exists(os.path.join(dst, old)): os.remove(os.path.join(dst, old))
            text, _ = run(['node', 'tools/ships/optimize_glb.mjs', raw, os.path.join(dst, '%s.glb' % cls), '--keep-materials', '--strip-textures', '--json'])
            j = json.loads(text.strip().splitlines()[-1])
            r['bytes'] = j['bytesAfter']; r['tris'] = j['after']['tris']
            if j['after']['textures']: raise RuntimeError('%s trägt noch Texturen' % cls)
            # 4.9.8c-5: ohne TEXCOORD_0 läge der ganze Rumpf auf einem Texel des Kit-Atlas (schwarz, ohne Maserung)
            if j['after']['noUv'] != j['before']['noUv']: raise RuntimeError('%s: UV-Spur beim Packen verloren (%d Teile ohne UV)' % (cls, j['after']['noUv']))
            print('  gepackt: %.2f MB · %d Dreiecke' % (r['bytes'] / 1048576, r['tris']), flush=True)
        json.dump(report, open(rep_path, 'w', encoding='utf-8'), indent=1)
    if '--kit' in flags:
        text, _ = run(['node', 'tools/ships/make_ship_kit.mjs', os.path.join(FLEET_DIR, 'fregatte', 'fregatte_raw.glb'), 'public/assets/ships/kit'])
        print(text.strip(), flush=True)
    bad = [c for c in classes if report.get(c, {}).get('ok') is False]
    if bad: raise SystemExit('Obergrenzen verletzt: %s' % ', '.join(bad))


if __name__ == '__main__':
    main(sys.argv[1:])
