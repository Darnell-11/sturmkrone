# -*- coding: utf-8 -*-
"""
Patch 4.93-Audio – DSP-Bausteine der Audio-Bank (scripts/audio/build_audio_bank.py).

Rechenwerk:
  - FFT-lastige Arbeit (Faltungshall, Klang-EQ, zirkulärer Musik-Hall) läuft über PyTorch auf der NVIDIA-Grafikkarte (CUDA), wenn verfügbar –
    sonst NumPy auf der CPU. Ergebnis ist in beiden Fällen gleich (bis auf Rundung im float32-Bereich, unhörbar).
  - Kausale Filter (Tiefpass, Bandpass, Sweeps) laufen über scipy.signal (sosfilt): sie verschmieren Einschläge nicht nach vorn (kein Vor-Echo),
    damit jede Datei mit dem Aufprall beginnt (0 ms Vorlauf).
Alles deterministisch: jeder Klang hat einen eigenen Zufallsstrom aus seinem Namen (crc32).
"""
import math
import zlib

import numpy as np

SR = 44100

try:  # scipy ist im Werkzeug-Venv immer da (siehe --setup); ohne scipy fallen die Filter auf FFT-Filter zurück
    from scipy import signal as _sig
except Exception:  # noqa: BLE001
    _sig = None


class Backend:
    """GPU (PyTorch + CUDA) oder CPU (NumPy) für FFT-Arbeit."""

    def __init__(self, want_gpu=True):
        self.torch = None
        self.dev = 'cpu'
        self.name = 'NumPy (CPU)'
        if want_gpu:
            try:
                import torch  # noqa: PLC0415
                if torch.cuda.is_available():
                    self.torch = torch
                    self.dev = 'cuda'
                    self.name = f'PyTorch {torch.__version__} · CUDA · {torch.cuda.get_device_name(0)}'
            except Exception:  # noqa: BLE001
                pass
        self.fft_calls = 0
        self.fft_samples = 0

    @property
    def gpu(self):
        return self.torch is not None

    # ---------------------------------------------------------------- FFT-Faltung
    def _rfft_mul(self, a, b, n):
        """irfft(rfft(a, n) * rfft(b, n), n) – auf der GPU oder der CPU"""
        self.fft_calls += 1
        self.fft_samples += n
        if self.gpu:
            t = self.torch
            A = t.fft.rfft(t.as_tensor(np.ascontiguousarray(a), dtype=t.float32, device=self.dev), n=n)
            B = t.fft.rfft(t.as_tensor(np.ascontiguousarray(b), dtype=t.float32, device=self.dev), n=n)
            return t.fft.irfft(A * B, n=n).cpu().numpy().astype(np.float32)
        return np.fft.irfft(np.fft.rfft(a.astype(np.float64), n=n) * np.fft.rfft(b.astype(np.float64), n=n), n=n).astype(np.float32)

    def convolve(self, x, h):
        """lineare Faltung (Länge len(x) + len(h) − 1)"""
        n = len(x) + len(h) - 1
        m = 1 << (n - 1).bit_length()
        return self._rfft_mul(x, h, m)[:n]

    def circ_convolve(self, x, h):
        """zirkuläre Faltung (Länge len(x)): der Hallschwanz läuft über die Loop-Naht wieder an den Anfang – nahtlose Schleifen"""
        n = len(x)
        hh = h[:n] if len(h) >= n else np.pad(h, (0, n - len(h)))
        return self._rfft_mul(x, hh, n)

    def fft_gain(self, x, gain_of_f, n=None):
        """Nullphasen-Klangfilter im Frequenzbereich (nur für Flächen und Schleifen, nie für Einschläge)"""
        n = n or len(x)
        f = np.fft.rfftfreq(n, 1 / SR)
        g = gain_of_f(f).astype(np.float32)
        self.fft_calls += 1
        self.fft_samples += n
        if self.gpu:
            t = self.torch
            X = t.fft.rfft(t.as_tensor(np.ascontiguousarray(x), dtype=t.float32, device=self.dev), n=n)
            return t.fft.irfft(X * t.as_tensor(g, device=self.dev), n=n).cpu().numpy().astype(np.float32)
        return np.fft.irfft(np.fft.rfft(x.astype(np.float64), n=n) * g, n=n).astype(np.float32)


BK = Backend(True)


def use_backend(gpu):
    global BK
    BK = Backend(gpu)
    return BK


# -------------------------------------------------------------------- Zufall
class Rng:
    def __init__(self, name):
        self.r = np.random.default_rng(zlib.crc32(name.encode('utf-8')))

    def __getattr__(self, k):
        return getattr(self.r, k)

    def uni(self, a, b):
        return float(a + (b - a) * self.r.random())


# -------------------------------------------------------------------- Grundsignale
def secs(n):
    return np.arange(n, dtype=np.float64) / SR


def N(sec):
    return max(1, int(round(sec * SR)))


def noise(n, rg, color='white'):
    w = rg.standard_normal(n)
    if color == 'white':
        return w.astype(np.float32)
    F = np.fft.rfft(w)
    f = np.fft.rfftfreq(n, 1 / SR)
    f[0] = f[1] if len(f) > 1 else 1.0
    if color == 'pink':
        F = F / np.sqrt(f / 100.0)
    elif color == 'brown':
        F = F / (f / 40.0)
    x = np.fft.irfft(F, n=n)
    return (x / max(1e-9, np.abs(x).max()) * 0.9).astype(np.float32)


def sweep_sine(n, f0, f1, curve=1.0, ph0=0.0):
    """Sinus mit Tonhöhenverlauf f0 → f1 (exponentiell; curve > 1 fällt schneller)"""
    t = np.linspace(0, 1, n, endpoint=False) ** curve
    f = f0 * (f1 / f0) ** t
    return np.sin(ph0 + 2 * np.pi * np.cumsum(f) / SR).astype(np.float32)


def env_exp(n, tau):
    return np.exp(-secs(n) / max(1e-4, tau)).astype(np.float32)


def env_ad(n, a, d, curve=2.0):
    """Anstieg a s (linear), Abfall bis zum Ende (Potenzkurve)"""
    e = np.ones(n, dtype=np.float64)
    na = min(n, N(a)) if a > 0 else 0
    if na > 0:
        e[:na] = np.linspace(0, 1, na)
    nd = n - na
    if nd > 0:
        e[na:] = np.linspace(1, 0, nd) ** curve
    return e.astype(np.float32)


def env_swell(n, peak_at=0.85, curve=2.2):
    """anschwellend bis peak_at, dann schnell weg (Sog, Riser)"""
    t = np.linspace(0, 1, n)
    up = (np.clip(t / peak_at, 0, 1) ** curve)
    down = np.clip(1 - (t - peak_at) / max(1e-3, 1 - peak_at), 0, 1) ** 0.6
    return (up * np.where(t < peak_at, 1.0, down)).astype(np.float32)


def modal(n, f0, ratios, amps, taus, rg, jitter=0.002):
    """Modal-Synthese (Metall, Holz, Glocken): gedämpfte Teiltöne"""
    t = secs(n)
    out = np.zeros(n)
    for r, a, tau in zip(ratios, amps, taus):
        f = f0 * r * (1 + jitter * (rg.random() * 2 - 1))
        out += a * np.sin(2 * np.pi * f * t + rg.random() * 6.283) * np.exp(-t / tau)
    return out.astype(np.float32)


def crackle(n, rg, rate, decay=0.004, lo=1500, hi=7000, grow=0.0):
    """Knistern/Splittern: Folge kurzer, gefilterter Impulse (rate je s; grow > 0: dichter werdend)"""
    out = np.zeros(n, dtype=np.float32)
    total = rate * n / SR
    k = int(total)
    for _ in range(k):
        u = rg.random() ** (1.0 / (1.0 + grow)) if grow > 0 else rg.random()
        p = int(u * (n - 1))
        ln = N(decay * (3 + 4 * rg.random()))
        if p + ln > n:
            ln = n - p
        if ln < 8:
            continue
        g = rg.standard_normal(ln) * np.exp(-secs(ln) / decay) * (0.4 + 0.6 * rg.random())
        out[p:p + ln] += g.astype(np.float32)
    return bandpass(out, lo, hi)


# -------------------------------------------------------------------- Filter (kausal)
def _sos(kind, f, q=0.707, order=2):
    f = float(min(max(f, 12.0), SR * 0.47))
    if kind == 'lp':
        return _sig.butter(order, f, 'lowpass', fs=SR, output='sos')
    if kind == 'hp':
        return _sig.butter(order, f, 'highpass', fs=SR, output='sos')
    if kind == 'bp':
        bw = f / max(0.1, q)
        lo, hi = max(15.0, f - bw / 2), min(SR * 0.47, f + bw / 2)
        if hi <= lo * 1.01:
            hi = lo * 1.02
        return _sig.butter(1 if order <= 2 else order // 2, [lo, hi], 'bandpass', fs=SR, output='sos')
    raise ValueError(kind)


def _fft_fallback(x, kind, f, q):
    def g(fr):
        fr = np.maximum(fr, 1.0)
        if kind == 'lp':
            return 1 / np.sqrt(1 + (fr / f) ** 4)
        if kind == 'hp':
            return 1 / np.sqrt(1 + (f / fr) ** 4)
        bw = f / max(0.1, q)
        return 1 / np.sqrt(1 + ((fr - f) / (bw / 2)) ** 2)
    return BK.fft_gain(x, g)


def lowpass(x, f, order=2):
    return _sig.sosfilt(_sos('lp', f, order=order), x).astype(np.float32) if _sig is not None else _fft_fallback(x, 'lp', f, 0.7)


def highpass(x, f, order=2):
    return _sig.sosfilt(_sos('hp', f, order=order), x).astype(np.float32) if _sig is not None else _fft_fallback(x, 'hp', f, 0.7)


def bandpass(x, lo, hi, order=2):
    if _sig is None:
        c = math.sqrt(lo * hi)
        return _fft_fallback(x, 'bp', c, c / max(1.0, hi - lo))
    lo, hi = max(15.0, lo), min(SR * 0.47, hi)
    if hi <= lo * 1.01:
        hi = lo * 1.02
    sos = _sig.butter(order, [lo, hi], 'bandpass', fs=SR, output='sos')
    return _sig.sosfilt(sos, x).astype(np.float32)


def resonator(x, f, q):
    """schmaler Bandpass (Pfeifen, Holzresonanz): iirpeak"""
    if _sig is None:
        return _fft_fallback(x, 'bp', f, q)
    b, a = _sig.iirpeak(float(min(max(f, 20.0), SR * 0.45)), q, fs=SR)
    return _sig.lfilter(b, a, x).astype(np.float32)


def track_filter(x, kind, freq_of_t, q=1.0, block=64):
    """zeitvariabler Filter mit beliebigem Frequenzverlauf (Array je Probe), kausal, Zustand läuft über die Blöcke weiter"""
    n = len(x)
    if _sig is None:
        return _fft_fallback(x, kind, float(np.median(freq_of_t)), q)
    out = np.empty(n, dtype=np.float32)
    zi = None
    for s in range(0, n, block):
        e = min(n, s + block)
        sos = _sos(kind, float(freq_of_t[(s + e) // 2]), q)
        if zi is None or zi.shape[0] != sos.shape[0]:
            zi = np.zeros((sos.shape[0], 2))
        y, zi = _sig.sosfilt(sos, x[s:e], zi=zi)
        out[s:e] = y
    return out


def sweep(x, kind, f0, f1, q=1.0, curve=1.0, block=64):
    """zeitvariabler Filter f0 → f1 (exponentieller Verlauf), kausal, blockweise mit fortgeführtem Zustand"""
    n = len(x)
    if _sig is None:
        return _fft_fallback(x, kind, math.sqrt(f0 * f1), q)
    out = np.empty(n, dtype=np.float32)
    zi = None
    nb = (n + block - 1) // block
    for i in range(nb):
        s, e = i * block, min(n, (i + 1) * block)
        u = ((i + 0.5) / nb) ** curve
        f = f0 * (f1 / f0) ** u
        sos = _sos(kind, f, q) if kind != 'bp' else _sos('bp', f, q)
        if zi is None or zi.shape[0] != sos.shape[0]:
            zi = np.zeros((sos.shape[0], 2))
        y, zi = _sig.sosfilt(sos, x[s:e], zi=zi)
        out[s:e] = y
    return out


# -------------------------------------------------------------------- Formung
def sat(x, drive=2.0):
    return (np.tanh(drive * x) / math.tanh(drive)).astype(np.float32)


def fade_out(x, sec):
    n = min(len(x), N(sec))
    if n > 1:
        x = x.copy()
        x[-n:] *= np.linspace(1, 0, n, dtype=np.float32) ** 1.5
    return x


def place(dst, src, t, gain=1.0):
    s = int(round(t * SR))
    if s >= len(dst):
        return dst
    e = min(len(dst), s + len(src))
    dst[s:e] += src[:e - s] * gain
    return dst


def pad_to(x, sec):
    n = N(sec)
    return np.pad(x, (0, n - len(x))) if len(x) < n else x


def norm(x, peak=0.9):
    m = float(np.abs(x).max())
    return (x * (peak / m)).astype(np.float32) if m > 1e-9 else x


# -------------------------------------------------------------------- Hall (Faltung auf der GPU)
_IR = {}


def room_ir(rt60, seed, bright=0.5, predelay=0.008, stereo=False):
    key = (round(rt60, 3), seed, round(bright, 3), round(predelay, 4), stereo)
    if key in _IR:
        return _IR[key]
    rg = np.random.default_rng(seed)
    n = N(rt60 * 1.2)
    t = secs(n)
    chans = []
    for _ in range(2 if stereo else 1):
        w = rg.standard_normal(n)
        lo = lowpass(w.astype(np.float32), 1200 + 6000 * bright).astype(np.float64)
        hi = w - lo
        sig = lo * np.exp(-6.91 * t / rt60) + hi * np.exp(-6.91 * t / (rt60 * (0.25 + 0.35 * bright))) * 0.6
        pd = N(predelay)
        sig[:pd] = 0
        for _k in range(10):
            p = pd + int(rg.random() * 0.04 * SR)
            if p < n:
                sig[p] += (rg.random() * 2 - 1) * 1.2
        sig /= math.sqrt(float((sig ** 2).sum()) + 1e-12)
        chans.append(sig.astype(np.float32))
    _IR[key] = chans
    return chans


def reverb(x, rt60=1.2, wet=0.25, seed=3, bright=0.5, predelay=0.008, tail=True):
    """Faltungshall (mono): trockenes Signal + Hallanteil; tail = Länge um den Nachhall verlängern"""
    ir = room_ir(rt60, seed, bright, predelay)[0]
    y = BK.convolve(x, ir) * wet
    out = np.zeros(len(y) if tail else len(x), dtype=np.float32)
    out[:len(x)] += x
    out += y[:len(out)]
    return out


def reverb_stereo(x, rt60=1.6, wet=0.3, seed=5, bright=0.5, width=1.0):
    """mono → stereo mit dekorrelierten Hallkanälen"""
    irs = room_ir(rt60, seed, bright, 0.01, stereo=True)
    L = BK.convolve(x, irs[0]) * wet
    R = BK.convolve(x, irs[1]) * wet
    n = len(L)
    out = np.zeros((2, n), dtype=np.float32)
    out[0, :len(x)] += x
    out[1, :len(x)] += x
    mid = (L + R) * 0.5
    side = (L - R) * 0.5 * width
    out[0] += mid + side
    out[1] += mid - side
    return out


def circ_reverb_stereo(x2, rt60=2.2, wet=0.3, seed=11, bright=0.45):
    """zirkulärer Hall für Schleifen (Stereo-Puffer (2, N)): nahtlos"""
    irs = room_ir(rt60, seed, bright, 0.012, stereo=True)
    out = x2.copy()
    for c in range(2):
        out[c] += BK.circ_convolve(x2[c], irs[c]) * wet
    return out


def stereoize(x, width=0.35, delay_ms=9.0, seed=1):
    """Mono → breites Stereo (Haas-Verzögerung + Allpass-Streuung)"""
    d = N(delay_ms / 1000.0)
    l = x.copy()
    r = np.pad(x, (d, 0))[:len(x)]
    rg = np.random.default_rng(seed)
    h = rg.standard_normal(N(0.004)) * np.exp(-secs(N(0.004)) / 0.0012)
    h /= np.abs(h).sum()
    r = BK.convolve(r, h.astype(np.float32))[:len(x)]
    mid, side = (l + r) * 0.5, (l - r) * 0.5 * width / 0.5
    return np.stack([mid + side, mid - side]).astype(np.float32)
