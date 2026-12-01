#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Patch 4.93-Audio – Audio-Bank für Sturmkrone: erzeugt ALLE Klangdateien des Spiels reproduzierbar und prüft sie.

Aufruf (aus dem Ordner sturmkrone/):
    python scripts/audio/build_audio_bank.py              alles bauen (Effekte, 5 Themen, Orchester-Stems, Stimmen) und prüfen
    python scripts/audio/build_audio_bank.py --setup      Werkzeuge einrichten (einmalig, siehe unten)
    python scripts/audio/build_audio_bank.py --verify     nur prüfen (ffprobe + EBU R128 + Vorlauf-Stille aller .ogg)
    Optionen: --only <Teil der Kennung>  --skip-sfx  --skip-themes  --skip-stems  --skip-voice  --cpu  --voice-engine kokoro|edge|silero|xtts
              --jobs <n>  --list

Ausgabe: public/audio/sfx/*.ogg, public/audio/music/*.ogg, public/audio/voice/*.ogg und public/audio/audio-manifest.json
(der eine Vertrag mit dem Spiel: src/audio/AudioSampleBank.ts lädt es erst NACH dem Hauptmenü).
Format: Ogg Vorbis (libvorbis), 44,1 kHz, je Datei −14 LUFS integriert (EBU R128, linear) bei höchstens −1 dBTP, Einzelklänge ohne
Vorlauf-Stille (0 ms bis zum Aufprall). Den Mix im Spiel stellt `gainDb` je Eintrag her (Orchester-Stems: ihr alter Pegel, damit die Schichten
weiter zueinander passen).

Rechenwerk: NVIDIA-Grafikkarte über PyTorch/CUDA (FFT-Hall, Klang-EQ, Sprach-KI), sonst automatisch die CPU. Sprache: Kokoro (deutsch,
„Martin“ und „Victoria“, Apache-2.0) → Edge-TTS → Silero → XTTS, ohne Rückfrage die erste, die läuft.

--setup legt ein eigenes Python 3.12 mit PyTorch (CUDA 13, offizieller Index) und den PyPI-Paketen an:
    %LOCALAPPDATA%\\SturmkroneTools\\audio-venv   (das Skript startet sich danach automatisch darin neu)
Ohne dieses Venv läuft alles mit dem vorhandenen Python auf der CPU (numpy, soundfile, scipy nötig), Sprache dann nur, falls eine Engine da ist.
"""
import argparse
import json
import math
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
AUDIO = os.path.join(ROOT, 'public', 'audio')
VOICE_JSON = os.path.join(ROOT, 'src', 'data', 'voiceLines.json')
MANIFEST = os.path.join(AUDIO, 'audio-manifest.json')
VENV = os.path.join(os.environ.get('LOCALAPPDATA', os.path.expanduser('~')), 'SturmkroneTools', 'audio-venv')
VENV_PY = os.path.join(VENV, 'Scripts', 'python.exe') if os.name == 'nt' else os.path.join(VENV, 'bin', 'python')

# Pegel der Musik im Spiel (die Dateien liegen bei −14 LUFS): neue Themen sitzen wie die Orchester-Stems um −20 LUFS
THEME_PLAY_LUFS = -20.0


def log(*a):
    print(*a, flush=True)


# ------------------------------------------------------------------------------------------------ Einrichtung
def setup():
    """eigenes Python 3.12 + PyTorch CUDA + Pakete (nur offizielle Quellen: python.org, download.pytorch.org, PyPI)"""
    def sh(args):
        log('  $', ' '.join(args))
        subprocess.run(args, check=True)
    if not os.path.exists(VENV_PY):
        try:
            sh(['py', '-3.12', '--version'])
        except Exception:  # noqa: BLE001
            sh(['py', 'install', '3.12'])
        sh(['py', '-3.12', '-m', 'venv', VENV])
    sh([VENV_PY, '-m', 'pip', 'install', '--upgrade', 'pip'])
    sh([VENV_PY, '-m', 'pip', 'install', 'torch', '--index-url', 'https://download.pytorch.org/whl/cu130'])
    sh([VENV_PY, '-m', 'pip', 'install', 'numpy', 'soundfile', 'scipy', 'huggingface_hub', 'loguru', 'transformers', 'kokoro>=0.9.4',
        'misaki[en]>=0.9.4', 'espeakng-loader', 'phonemizer-fork', 'edge-tts'])
    log('Fertig. Jetzt: python scripts/audio/build_audio_bank.py')


def maybe_reexec(args):
    """im Werkzeug-Venv neu starten (dort sind PyTorch/CUDA und die Sprach-Engines)"""
    if args.no_venv or args.setup or not os.path.exists(VENV_PY):
        return
    if os.path.normcase(os.path.abspath(sys.executable)) == os.path.normcase(os.path.abspath(VENV_PY)):
        return
    env = dict(os.environ, PYTHONIOENCODING='utf-8', PYTHONUTF8='1')
    r = subprocess.run([VENV_PY, '-X', 'utf8', os.path.abspath(__file__), *sys.argv[1:], '--no-venv'], env=env)
    sys.exit(r.returncode)


# ------------------------------------------------------------------------------------------------ Bausteine
def rel(p):
    return os.path.relpath(p, AUDIO).replace('\\', '/')


def sfx_path(sid, v):
    return os.path.join(AUDIO, 'sfx', f"{sid.replace('.', '_')}_{v + 1}.ogg")


def build_sfx(args, ex, manifest):
    import sfx_recipes as R  # noqa: PLC0415
    import audio_master as M  # noqa: PLC0415
    futs = []
    for sid, spec in R.SOUNDS.items():
        if args.only and args.only not in sid:
            continue
        for v in range(spec['variants']):
            x = R.render(sid, v)
            # Musik-Untermalungen (Bus Musik, z. B. die Sturmflut-Steigerung) wie Musik mastern: nur Begrenzer, kein Clipper
            kind = 'music' if spec['loop'] or spec['bus'] == 'music' else 'sfx'
            futs.append((sid, v, ex.submit(M.master_to_ogg, x, sfx_path(sid, v), spec['loop'], 4, f'{sid}#{v}', False, kind)))
    for sid, v, f in futs:
        info = f.result()
        spec = R.SOUNDS[sid]
        e = manifest['sounds'].setdefault(sid, {'bus': spec['bus'], 'gainDb': spec['gainDb'], 'profile': spec['profile'], 'loop': spec['loop'],
                                                'desc': spec['desc'], 'files': [None] * spec['variants'], 'dur': [0.0] * spec['variants']})
        e['files'][v] = rel(sfx_path(sid, v))
        e['dur'][v] = round(info['samples'] / 44100, 3)
        log(f"  {sid:18s} #{v + 1}  {e['dur'][v]:5.2f} s  vorher {info['preLufs']:6.1f} LUFS  Spitze−Lautheit −{info['limitedDb']:4.1f} dB")


def build_themes(args, ex, manifest):
    import theme_music as T  # noqa: PLC0415
    import audio_master as M  # noqa: PLC0415
    T.use_gpu_for_synth()
    futs = []
    for th in T.THEMES:
        if args.only and args.only not in th['id']:
            continue
        t0 = time.time()
        P, x = th['fn']()
        log(f"  {th['id']}: {P.dur:5.1f} s, {P.bpm} BPM, gerendert in {time.time() - t0:4.1f} s")
        out = os.path.join(AUDIO, 'music', th['id'] + '.ogg')
        futs.append((th, P, ex.submit(M.master_to_ogg, x, out, True, 4, th['id'], False, 'music')))
    for th, P, f in futs:
        info = f.result()
        manifest['music'][th['id']] = {'file': f"music/{th['id']}.ogg", 'gainDb': round(THEME_PLAY_LUFS - M.TARGET_I, 2), 'title': th['title'],
                                       'stage': th['stage'], 'bpm': P.bpm, 'loopStart': 0.0, 'loopEnd': round(P.dur, 4), 'duration': round(P.dur, 4),
                                       'loop': True, 'group': th['id'], 'layer': 'main', 'category': 'theme', 'faction': None}


def build_stems(args, ex, manifest):
    """die 51 Orchester-Stems (Kompositionen in scripts/generate_music.py) mit derselben Mastering-Kette; ihr alter Pegel wird gainDb"""
    sys.path.insert(0, os.path.abspath(os.path.join(HERE, '..')))
    import generate_music as GM  # noqa: PLC0415
    import theme_music as T  # noqa: PLC0415
    import audio_master as M  # noqa: PLC0415
    T.use_gpu_for_synth()
    futs = []
    for j in GM.jobs():
        if args.only and args.only not in j['group']:
            continue
        t0 = time.time()
        P, stems = j['fn']()
        for layer, x in stems.items():
            y = GM.master(x, j['target'][layer])
            tid = f"{j['group']}_{layer}"
            out = os.path.join(AUDIO, 'music', tid + '.ogg')
            futs.append((j, P, layer, tid, ex.submit(M.master_to_ogg, y, out, True, 4, tid, True, 'music')))
        log(f"  {j['group']}: {len(stems)} Stems in {time.time() - t0:4.1f} s")
    for j, P, layer, tid, f in futs:
        info = f.result()
        manifest['music'][tid] = {'file': f'music/{tid}.ogg', 'gainDb': round(info['preLufs'] - M.TARGET_I, 2), 'title': j['title'], 'group': j['group'],
                                  'layer': layer, 'category': j['category'], 'faction': j['faction'], 'bpm': P.bpm, 'loopStart': 0.0,
                                  'loopEnd': round(P.dur, 4), 'duration': round(P.dur, 4), 'loop': j['loop']}


def build_voice(args, ex, manifest):
    import numpy as np  # noqa: PLC0415
    import voice_tts as V  # noqa: PLC0415
    import audio_master as M  # noqa: PLC0415
    data = json.load(open(VOICE_JSON, encoding='utf-8'))
    eng = V.pick_engine(not args.cpu, args.voice_engine, log)
    if not eng:
        log('  keine Sprach-Engine – Sprachaufnahmen bleiben aus (Untertitel bleiben)')
        return None
    futs = []
    with __import__('tempfile').TemporaryDirectory() as td:
        for ln in data['lines']:
            if args.only and args.only not in ln['id']:
                continue
            sp = data['speakers'][ln['speaker']]
            for g, voice in sp['voices'].items():
                key = f"{ln['id']}_{g}"
                t0 = time.time()
                a, sr = eng.synth(ln['text'], voice, sp['speed'], key)
                # 4.93B-1-Overhaul: nie wieder ein Pfeifton statt Sprache (der alte Kokoro-Lader lieferte ~5 kHz Dauerton) – Abbruch statt Datei
                dyn, cen, ok = V.speech_check(a, sr)
                if not ok:
                    raise RuntimeError(f'{key}: keine Sprache (Dynamik {dyn:.1f} dB, Schwerpunkt {cen:.0f} Hz) – Sprach-Engine prüfen')
                raw = os.path.join(td, key + '.wav')
                import soundfile as sf  # noqa: PLC0415
                sf.write(raw, a, sr, subtype='FLOAT')
                fx = V.VOICE_FX[sp['fx']]
                proc = os.path.join(td, key + '_fx.wav')
                M._run([M.FF, '-hide_banner', '-nostats', '-y', '-i', raw, '-af', f'aresample=44100:resampler=soxr,{fx}', '-ar', '44100', '-ac', '1', '-c:a', 'pcm_f32le', proc])
                y = sf.read(proc, dtype='float32')[0]
                out = os.path.join(AUDIO, 'voice', f"{ln['speaker']}_{key}.ogg")
                futs.append((ln, sp, g, out, ex.submit(M.master_to_ogg, np.asarray(y, dtype=np.float32), out, False, 4, key, False, 'voice')))
                log(f"  {key:22s} {len(a) / sr:4.2f} s  ({eng.name}, {time.time() - t0:4.2f} s)  „{ln['text']}“")
        for ln, sp, g, out, f in futs:
            info = f.result()
            sid = f"voice.{ln['id']}"
            e = manifest['sounds'].setdefault(sid, {'bus': 'voice', 'gainDb': sp['gainDb'], 'profile': 'foot', 'loop': False, 'speaker': ln['speaker'],
                                                    'text': ln['text'], 'files': [], 'variantKey': [], 'dur': []})
            e['files'].append(rel(out))
            e['variantKey'].append(g)
            e['dur'].append(round(info['samples'] / 44100, 3))
    return {'engine': eng.name, 'license': eng.license, 'device': getattr(eng, 'detail', '')}


# ------------------------------------------------------------------------------------------------ Prüfung
def verify(args):
    import audio_master as M  # noqa: PLC0415
    files = []
    for sub in ('sfx', 'music', 'voice'):
        dd = os.path.join(AUDIO, sub)
        if os.path.isdir(dd):
            files += [os.path.join(dd, f) for f in sorted(os.listdir(dd)) if f.endswith('.ogg')]
    log(f'Prüfe {len(files)} Ogg-Dateien (ffprobe, EBU R128, Vorlauf-Stille) …')
    with ThreadPoolExecutor(max_workers=args.jobs) as ex:
        res = list(ex.map(M.verify_file, files))
    bad = [r for r in res if not r['ok']]
    lufs = [r['lufs'] for r in res]
    lead = [r['leadMs'] for r in res]
    tp = [r['truePeak'] for r in res]
    rep = {'files': len(res), 'failed': len(bad), 'lufsMin': min(lufs) if lufs else None, 'lufsMax': max(lufs) if lufs else None,
           'leadMsMax': max(lead) if lead else None, 'truePeakMax': max(tp) if tp else None,
           'codecs': sorted({r['codec'] for r in res}), 'rates': sorted({r['rate'] for r in res}), 'bytes': sum(os.path.getsize(r['file']) for r in res)}
    for r in bad:
        log(f"  FEHLER {rel(r['file'])}: {r['codec']} {r['rate']} Hz, {r['lufs']} LUFS, TP {r['truePeak']} dB, Vorlauf {r['leadMs']} ms")
    log(f"  {rep['files']} Dateien, {rep['failed']} Fehler · Lautheit {rep['lufsMin']} … {rep['lufsMax']} LUFS · Vorlauf höchstens {rep['leadMsMax']} ms"
        f" · True Peak höchstens {rep['truePeakMax']} dBTP · {rep['bytes'] / 1048576:.1f} MB")
    with open(os.path.join(HERE, 'audio-verify.json'), 'w', encoding='utf-8') as f:
        json.dump({'summary': rep, 'files': [{**r, 'file': rel(r['file'])} for r in res]}, f, indent=1, ensure_ascii=False)
    return rep


# ------------------------------------------------------------------------------------------------ Hauptprogramm
def main():
    ap = argparse.ArgumentParser(description='Sturmkrone Audio-Bank bauen')
    ap.add_argument('--setup', action='store_true')
    ap.add_argument('--verify', action='store_true')
    ap.add_argument('--list', action='store_true')
    ap.add_argument('--only')
    ap.add_argument('--skip-sfx', action='store_true')
    ap.add_argument('--skip-themes', action='store_true')
    ap.add_argument('--skip-stems', action='store_true')
    ap.add_argument('--skip-voice', action='store_true')
    ap.add_argument('--cpu', action='store_true')
    ap.add_argument('--voice-engine')
    ap.add_argument('--jobs', type=int, default=max(2, min(12, (os.cpu_count() or 4))))
    ap.add_argument('--no-venv', action='store_true')
    args = ap.parse_args()
    if args.setup:
        setup()
        return 0
    maybe_reexec(args)
    sys.path.insert(0, HERE)
    import bank_dsp as dsp  # noqa: PLC0415
    import audio_master as M  # noqa: PLC0415
    if args.verify:
        rep = verify(args)
        return 0 if rep['failed'] == 0 else 1
    bk = dsp.use_backend(not args.cpu)
    if args.list:
        import sfx_recipes as R  # noqa: PLC0415
        import theme_music as T  # noqa: PLC0415
        for sid, s in R.SOUNDS.items():
            log(f"{sid:18s} {s['variants']}×  {s['bus']:8s} {s['desc']}")
        for th in T.THEMES:
            log(f"{th['id']:24s} {th['title']}")
        return 0
    t_all = time.time()
    log('Sturmkrone Audio-Bank (Patch 4.93-Audio)')
    log(f'  Python {sys.version.split()[0]} · Rechenwerk: {bk.name} · ffmpeg {M.ffmpeg_version()}')
    # vorhandenes Manifest fortschreiben (Teil-Läufe mit --only/--skip ersetzen nur ihre Einträge)
    manifest = {'version': 2, 'patch': '4.93-Audio', 'sampleRate': 44100, 'targetLufs': M.TARGET_I, 'truePeakDb': M.TARGET_TP, 'codec': 'vorbis',
                'pipeline': {}, 'sounds': {}, 'music': {}}
    if os.path.exists(MANIFEST):
        old = json.load(open(MANIFEST, encoding='utf-8'))
        manifest['sounds'] = old.get('sounds', {})
        manifest['music'] = old.get('music', {})
        manifest['pipeline'] = old.get('pipeline', {})
    with ThreadPoolExecutor(max_workers=args.jobs) as ex:
        if not args.skip_sfx:
            log('Effekte …')
            if not args.only:
                manifest['sounds'] = {k: v for k, v in manifest['sounds'].items() if k.startswith('voice.')}
            build_sfx(args, ex, manifest)
        if not args.skip_themes:
            log('Themen (4-Stufen-Musik + Sieg) …')
            if not args.only:
                manifest['music'] = {k: v for k, v in manifest['music'].items() if v.get('category') != 'theme'}
            build_themes(args, ex, manifest)
        if not args.skip_stems:
            log('Orchester-Stems …')
            if not args.only:
                manifest['music'] = {k: v for k, v in manifest['music'].items() if v.get('category') == 'theme'}
            build_stems(args, ex, manifest)
        if not args.skip_voice:
            log('Stimmen …')
            if not args.only:
                manifest['sounds'] = {k: v for k, v in manifest['sounds'].items() if not k.startswith('voice.')}
            vi = build_voice(args, ex, manifest)
            if vi:
                manifest['pipeline']['voice'] = vi
    manifest['pipeline'].update({'compute': bk.name, 'gpu': bk.gpu, 'ffmpeg': M.ffmpeg_version(), 'fftCalls': bk.fft_calls, 'python': sys.version.split()[0],
                                 'built': time.strftime('%Y-%m-%d')})
    old_music_manifest = os.path.join(AUDIO, 'music', 'manifest.json')
    if os.path.exists(old_music_manifest):
        os.remove(old_music_manifest)          # ersetzt durch audio-manifest.json (ein Manifest für alles)
    manifest['sounds'] = dict(sorted(manifest['sounds'].items()))
    manifest['music'] = dict(sorted(manifest['music'].items()))
    with open(MANIFEST, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, indent=1, ensure_ascii=False)
    n_s = sum(len(v['files']) for v in manifest['sounds'].values())
    log(f"Manifest: {len(manifest['sounds'])} Klänge ({n_s} Dateien), {len(manifest['music'])} Musikstücke → {rel(MANIFEST)}")
    rep = verify(args)
    log(f'Fertig in {time.time() - t_all:.0f} s.')
    return 0 if rep['failed'] == 0 else 1


if __name__ == '__main__':
    sys.exit(main())
