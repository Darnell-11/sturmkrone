# -*- coding: utf-8 -*-
"""
Patch 4.93-Audio – Mastering und Prüfung mit ffmpeg (EBU R128).

Kette je Datei (Einzelklang, Stimme):
  Python: Gleichanteil weg → führende Stille bis zur ersten Probe über −60 dBFS abschneiden → Mindestlänge 0,5 s (Messfenster der
  Lautheit 400 ms) → bei Bedarf transparenter Vorausschau-Begrenzer (4-fach überabgetastete Spitzen), damit die lineare Normalisierung
  ohne Übersteuern möglich ist.
  ffmpeg: Messung mit dem EBU-R128-Filter `ebur128` (BS.1770-4, True Peak) → silenceremove (Anfang, −60 dB) → lineare Verstärkung
  (`volume`) auf I = −14 LUFS → aresample 44,1 kHz → libvorbis (.ogg) → Nachmessung des kodierten Ergebnisses (±0,12 LU, ≤ −1 dBTP).
Schleifen (Musik, Atmosphäre) behalten ihre Länge auf die Probe genau (kein Abschneiden, Begrenzer zirkulär), damit Stems synchron bleiben.
Prüfung: ffprobe (Codec, Rate, Kanäle, Dauer) und ffmpeg ebur128 (integrierte Lautheit, True Peak) plus Vorlauf-Stille aus den Proben.
"""
import json
import math
import os
import re
import shutil
import subprocess
import tempfile

import numpy as np

SR = 44100
TARGET_I = -14.0
TARGET_TP = -1.0
SILENCE_DB = -60.0
TOL_LU = 0.5
FF = shutil.which('ffmpeg') or 'ffmpeg'
FP = shutil.which('ffprobe') or 'ffprobe'
_FLAGS = 0x08000000 if os.name == 'nt' else 0   # CREATE_NO_WINDOW


def ffmpeg_version():
    try:
        out = subprocess.run([FF, '-hide_banner', '-version'], capture_output=True, text=True, creationflags=_FLAGS).stdout
        return out.splitlines()[0].replace('ffmpeg version ', '').split(' Copyright')[0]
    except Exception:  # noqa: BLE001
        return 'nicht gefunden'


def _run(args, inp=None):
    r = subprocess.run(args, input=inp, capture_output=True, creationflags=_FLAGS)
    if r.returncode != 0:
        raise RuntimeError(f'ffmpeg-Fehler ({" ".join(args[:6])} …): {r.stderr.decode("utf-8", "replace")[-600:]}')
    return r


def write_wav(path, x):
    """(Kanäle, N) float32 als 32-Bit-Float-WAV"""
    import soundfile as sf  # noqa: PLC0415
    sf.write(path, np.ascontiguousarray(np.asarray(x, dtype=np.float32).T), SR, subtype='FLOAT')


def measure(path):
    """Messung (Durchlauf 1) mit dem EBU-R128-Messfilter `ebur128` (BS.1770-4, True Peak): input_i, input_tp, input_lra, input_thresh"""
    r = _run([FF, '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'])
    s = r.stderr.decode('utf-8', 'replace')
    s = s[s.rfind('Summary:'):]

    def num(pat, default):
        m = re.search(pat, s)
        if not m or m.group(1) in ('-inf', 'inf', 'nan'):
            return default
        return float(m.group(1))
    i = num(r'I:\s*(-?[\d.]+|-inf)\s*LUFS', -70.0)
    th = num(r'Integrated loudness:.*?Threshold:\s*(-?[\d.]+|-inf)\s*LUFS', -70.0) if re.search(r'Integrated loudness:', s) else -70.0
    m_th = re.search(r'Integrated loudness:\s*I:\s*-?[\d.]+\s*LUFS\s*Threshold:\s*(-?[\d.]+)\s*LUFS', s, re.S)
    if m_th:
        th = float(m_th.group(1))
    lra = num(r'LRA:\s*(-?[\d.]+)\s*LU', 0.0)
    tp = num(r'Peak:\s*(-?[\d.]+|-inf)\s*dBFS', -70.0)
    return {'input_i': i, 'input_tp': tp, 'input_lra': lra, 'input_thresh': th, 'target_offset': 0.0}


# ------------------------------------------------------------------------------------------ Vorbereitung in Python
def trim_tail(x, rel_db=-54.0, keep_ms=20.0, fade_ms=30.0):
    """nahezu stille Hallfahne abschneiden (alles, was dauerhaft unter `rel_db` unter der Spitze bleibt) und weich ausblenden – spart
    entschlüsselten Speicher im Spiel (Effekte liegen dort 5 – 20 dB unter −14 LUFS, −54 dB unter der Spitze ist unhörbar)"""
    a = np.abs(x).max(axis=0)
    pk = float(a.max())
    if pk <= 0:
        return x
    idx = np.flatnonzero(a > pk * 10 ** (rel_db / 20))
    end = min(x.shape[1], int(idx[-1]) + int(keep_ms * SR / 1000)) if len(idx) else x.shape[1]
    y = x[:, :end].copy()
    nf = min(end, int(fade_ms * SR / 1000))
    if nf > 1:
        y[:, -nf:] *= np.linspace(1, 0, nf, dtype=np.float32) ** 1.5
    return y


def trim_voice_tail(x, rel_db=-42.0, frame_ms=10.0, keep_ms=35.0, fade_ms=25.0):
    """4.93B-1-Overhaul – Kampfrufe glasklar beenden: das Ende der Stimme aus der Energie in 10-ms-Fenstern (letztes Fenster über `rel_db`
    unter dem lautesten), danach 35 ms Rest und 25 ms Ausblendung – kein Atem-, Rausch- oder Echo-Schweif hinter dem letzten Laut"""
    a = (x.astype(np.float64) ** 2).mean(axis=0)
    fl = max(1, int(frame_ms * SR / 1000))
    nfr = len(a) // fl
    if nfr < 2:
        return x
    rms = np.sqrt(a[:nfr * fl].reshape(nfr, fl).mean(axis=1))
    pk = float(rms.max())
    if pk <= 0:
        return x
    idx = np.flatnonzero(rms > pk * 10 ** (rel_db / 20))
    if not len(idx):
        return x
    end = min(x.shape[1], (int(idx[-1]) + 1) * fl + int(keep_ms * SR / 1000))
    y = x[:, :end].copy()
    nf = min(end, int(fade_ms * SR / 1000))
    if nf > 1:
        y[:, -nf:] *= np.linspace(1, 0, nf, dtype=np.float32) ** 1.5
    return y


def trim_lead(x, db=SILENCE_DB):
    thr = 10 ** (db / 20)
    a = np.abs(x).max(axis=0)
    idx = np.flatnonzero(a > thr)
    return x[:, idx[0]:] if len(idx) else x


def _peaks4(xx):
    """Spitzen je Probe aus 4-fach überabgetastetem Signal (Näherung des True Peak nach BS.1770)"""
    from scipy.signal import resample_poly  # noqa: PLC0415
    up = resample_poly(xx, 4, 1, axis=1)
    pk = np.abs(up).max(axis=0)
    pk = pk[: (len(pk) // 4) * 4].reshape(-1, 4).max(axis=1)
    return np.pad(pk, (0, max(0, xx.shape[1] - len(pk))), mode='edge')[:xx.shape[1]]


def true_peak_db(x):
    return 20 * math.log10(max(1e-12, float(_peaks4(np.asarray(x, dtype=np.float64)).max())))


_KW = {}


def _kweight_sos():
    """K-Bewertung (BS.1770): Höhen-Kuhschwanz + Hochpass, Koeffizienten für 44,1 kHz"""
    if 'sos' in _KW:
        return _KW['sos']
    fs = SR
    G, Q, fc = 4.0, 1 / math.sqrt(2), 1500.0
    A = 10 ** (G / 40)
    w0 = 2 * math.pi * fc / fs
    al = math.sin(w0) / (2 * Q)
    c = math.cos(w0)
    b = [A * ((A + 1) + (A - 1) * c + 2 * math.sqrt(A) * al), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - 2 * math.sqrt(A) * al)]
    a = [(A + 1) - (A - 1) * c + 2 * math.sqrt(A) * al, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - 2 * math.sqrt(A) * al]
    s1 = [b[0] / a[0], b[1] / a[0], b[2] / a[0], 1.0, a[1] / a[0], a[2] / a[0]]
    fc, Q = 38.0, 0.5
    w0 = 2 * math.pi * fc / fs
    al = math.sin(w0) / (2 * Q)
    c = math.cos(w0)
    b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]
    a = [1 + al, -2 * c, 1 - al]
    s2 = [b[0] / a[0], b[1] / a[0], b[2] / a[0], 1.0, a[1] / a[0], a[2] / a[0]]
    _KW['sos'] = np.array([s1, s2])
    return _KW['sos']


def lufs(x):
    """integrierte Lautheit (BS.1770-4: K-Bewertung, 400-ms-Blöcke mit 75 % Überlappung, absolutes und relatives Gate)"""
    from scipy.signal import sosfilt  # noqa: PLC0415
    x = np.asarray(x, dtype=np.float64)
    y = sosfilt(_kweight_sos(), x, axis=1)
    blk, hop = int(0.4 * SR), int(0.1 * SR)
    n = y.shape[1]
    if n < blk:
        y = np.pad(y, ((0, 0), (0, blk - n)))
        n = blk
    sq = np.cumsum(np.pad((y ** 2).sum(axis=0), (1, 0)))
    starts = np.arange(0, n - blk + 1, hop)
    z = (sq[starts + blk] - sq[starts]) / blk
    lj = -0.691 + 10 * np.log10(np.maximum(z, 1e-20))
    z1 = z[lj > -70]
    if not len(z1):
        return -70.0
    gr = -0.691 + 10 * math.log10(z1.mean()) - 10
    z2 = z[(lj > -70) & (lj > gr)]
    return -0.691 + 10 * math.log10(max(1e-20, z2.mean()))


def limit(x, ceil_lin, loop=False, att_ms=2.0, rel_ms=40.0, smooth_ms=1.2):
    """Vorausschau-Begrenzer ohne Verzögerung (offline): Verstärkung = Minimum der nötigen Absenkung im Fenster vor/nach jeder Spitze"""
    from scipy.ndimage import minimum_filter1d, uniform_filter1d  # noqa: PLC0415
    C, n = x.shape
    la, lr = int(att_ms * SR / 1000), int(rel_ms * SR / 1000)
    pad = la + lr + 64
    xx = np.concatenate([x[:, -pad:], x, x[:, :pad]], axis=1) if loop else np.pad(x, ((0, 0), (pad, pad)))
    need = np.minimum(1.0, ceil_lin / np.maximum(_peaks4(xx), 1e-9))
    # vor der Spitze `att`, danach `rel` halten (Fenster asymmetrisch über den Ursprung), dann weich glätten
    g = minimum_filter1d(need, size=la + lr + 1, origin=-((lr - la) // 2), mode='nearest')
    g = uniform_filter1d(g, size=max(3, int(smooth_ms * SR / 1000)), mode='nearest')
    g = np.minimum(g, minimum_filter1d(need, size=3, mode='nearest'))
    return (xx * g[None, :])[:, pad:pad + n].astype(np.float32)


def fit_plr(x, max_plr, loop=False, clip=True, rel_ms=40.0):
    """Spitze-zu-Lautheit auf höchstens max_plr dB bringen: Bisektion über die Begrenzer-Decke (bei Effekten mit weichem Clipper davor)"""
    tp0 = true_peak_db(x)
    plr0 = tp0 - lufs(x)
    if plr0 <= max_plr:
        return x, 0.0
    lo, hi = tp0 - 30.0, tp0
    best = None

    def shape(c_db):
        c = 10 ** (c_db / 20)
        y = x
        if clip:
            k = 1.3 * c
            y = (k * np.tanh(x / k)).astype(np.float32)
        return limit(y, c, loop, rel_ms=rel_ms)
    for _ in range(16):
        mid = (lo + hi) / 2
        y = shape(mid)
        plr = true_peak_db(y) - lufs(y)
        if plr <= max_plr:
            best, lo = (y, plr0 - plr), mid
        else:
            hi = mid
        if hi - lo < 0.05 and best is not None:
            break
    if best is None:
        y = shape(lo)
        best = (y, plr0 - (true_peak_db(y) - lufs(y)))
    return best


def _encode(wav, out_path, gain_db, n_keep, trim, quality):
    """Durchlauf 2: silenceremove → lineare Verstärkung (volume, aus der EBU-R128-Messung) → 44,1 kHz → libvorbis.
    `loudnorm` wird bewusst nicht benutzt: in ffmpeg 9.1 wechselt es selbst bei einem Sinus in den dynamischen Modus bzw. übergeht die
    Messwerte des ersten Durchgangs (geprüft) – die R128-Messung (`ebur128`) plus exakte Verstärkung ist linear und reproduzierbar."""
    af = f'{trim}volume={gain_db:.3f}dB,aresample={SR}:resampler=soxr:precision=28'
    if n_keep:
        af += f',apad=whole_len={n_keep},atrim=end_sample={n_keep}'
    _run([FF, '-hide_banner', '-nostats', '-y', '-i', wav, '-af', af, '-ar', str(SR), '-c:a', 'libvorbis', '-q:a', str(quality), out_path])


TP_PRE = -2.0     # Decke vor dem Kodieren: Vorbis erzeugt an stark begrenzten Transienten bis ~1,8 dB Überschwinger


def master_to_ogg(x, out_path, loop=False, quality=4, label='', keep_length=False, kind='sfx'):
    """Mastering eines Puffers (Kanäle, N) nach out_path (.ogg). kind: 'sfx' (Clipper + Begrenzer), 'music'/'voice' (nur Begrenzer).
    Geschlossene Schleife: nach dem Kodieren mit ebur128 nachmessen; Lautheit auf ±0,15 LU nachführen, True Peak nach dem Codec ≤ −1 dBTP."""
    x = np.asarray(x, dtype=np.float32)
    if x.ndim == 1:
        x = x[None, :]
    x = x - x.mean(axis=1, keepdims=True)
    n_in = x.shape[1]
    hold = loop or keep_length
    if not hold:
        x = trim_tail(trim_lead(x))
        if kind == 'voice':
            x = trim_voice_tail(x)
        # Mindestlänge 0,6 s (Stille am Ende): genug 400-ms-Messblöcke, die Lautheit hängt nicht an einer Probe Länge
        if x.shape[1] < int(0.6 * SR):
            x = np.pad(x, ((0, 0), (0, int(0.6 * SR) - x.shape[1])))
    pre_i = lufs(x)
    # auf einen Arbeitspegel um −20 LUFS holen (reine Verstärkung, damit die Messungen in einem sauberen Bereich laufen)
    x = (x * 10 ** ((-20.0 - pre_i) / 20)).astype(np.float32)
    src = x
    margin = 0.3
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    trim = '' if hold else 'silenceremove=start_periods=1:start_duration=0:start_threshold=-60dB:detection=peak,'
    with tempfile.TemporaryDirectory() as td:
        wav = os.path.join(td, 'in.wav')
        for attempt in range(7):
            x, red = fit_plr(src, (TP_PRE - TARGET_I) - margin, loop=hold, clip=(kind == 'sfx'), rel_ms=40.0 if kind == 'sfx' else 90.0)
            write_wav(wav, x)
            m = measure(wav)
            if m['input_tp'] + (TARGET_I - m['input_i']) > TP_PRE + 0.1 or m['input_thresh'] <= -70:
                margin += 0.4
                continue
            gain = TARGET_I - m['input_i']
            for _k in range(4):
                _encode(wav, out_path, gain, x.shape[1] if hold else 0, trim, quality)
                i_out, tp_out = ebur128(out_path)
                if abs(i_out - TARGET_I) <= 0.12:
                    break
                gain -= i_out - TARGET_I          # Lautheitsversatz des Vorbis-Codecs ausgleichen
            if tp_out <= TARGET_TP:
                break
            margin += (tp_out - TARGET_TP) + 0.3
        else:
            raise RuntimeError(f'{label}: −14 LUFS bei ≤ −1 dBTP nicht erreichbar')
    return {'preLufs': round(pre_i, 2), 'limitedDb': round(red, 2), 'inSamples': n_in, 'samples': x.shape[1], 'lufs': i_out, 'truePeak': tp_out}


# ------------------------------------------------------------------------------------------ Prüfung
def probe(path):
    r = _run([FP, '-v', 'error', '-show_entries', 'stream=codec_name,sample_rate,channels:format=duration', '-of', 'json', path])
    j = json.loads(r.stdout.decode('utf-8'))
    s = j['streams'][0]
    return {'codec': s.get('codec_name'), 'rate': int(s.get('sample_rate', 0)), 'ch': int(s.get('channels', 0)), 'dur': float(j['format'].get('duration', 0))}


def lead_ms(path, db=SILENCE_DB):
    raw = _run([FF, '-v', 'error', '-i', path, '-t', '0.5', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-']).stdout
    a = np.abs(np.frombuffer(raw, dtype=np.float32))
    idx = np.flatnonzero(a > 10 ** (db / 20))
    return round(1000.0 * (idx[0] if len(idx) else len(a)) / SR, 3)


def ebur128(path):
    r = _run([FF, '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'])
    s = r.stderr.decode('utf-8', 'replace')
    summ = s[s.rfind('Summary:'):]
    mi = re.search(r'I:\s*(-?[\d.]+|-inf)\s*LUFS', summ)
    mp = re.search(r'Peak:\s*(-?[\d.]+|-inf)\s*dBFS', summ)
    i = float(mi.group(1)) if mi and mi.group(1) != '-inf' else -math.inf
    p = float(mp.group(1)) if mp and mp.group(1) != '-inf' else -math.inf
    return i, p


def verify_file(path):
    pr = probe(path)
    i, tp = ebur128(path)
    lm = lead_ms(path)
    ok = pr['codec'] == 'vorbis' and pr['rate'] == SR and abs(i - TARGET_I) <= TOL_LU and lm <= 1.0 and tp <= TARGET_TP + 0.05
    return {'file': path, **pr, 'lufs': round(i, 2), 'truePeak': round(tp, 2), 'leadMs': lm, 'ok': ok}
