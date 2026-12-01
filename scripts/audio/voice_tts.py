# -*- coding: utf-8 -*-
"""
Patch 4.93-Audio – deutsche Sprachaufnahmen (Kampfrufe, Crew-Rufe, Waffenmeister Konrad).

Sprach-Engines in fester Reihenfolge mit automatischem Rückfall (keine Rückfrage):
  1. kokoro  – Kokoro-82M mit den deutschen Feinabstimmungen „Martin“ und „Victoria“ (kikiri-tts, Apache-2.0) auf der GPU (CUDA),
               Lautschrift über espeak-ng (misaki.espeak, Deutsch). Gewichte laden als reine Daten (`weights_only=True`).
  2. edge    – Edge-TTS (Online-Stimmen, nur wenn 1 nicht geht und das Netz da ist)
  3. silero  – Silero-TTS v3_de (torch.hub, GPU; Lizenz CC BY-NC – nur als Notlösung)
  4. xtts    – Coqui XTTS-v2 (nur wenn installiert und die Modell-Lizenz vom Nutzer schon bestätigt ist: COQUI_TOS_AGREED=1)
Läuft keine Engine, bleibt das Spiel ohne Sprachaufnahmen (die Texte erscheinen weiter als Untertitel).
Jede Engine liefert Mono-float32 plus Abtastrate; Nachbearbeitung (Schrei, Ruf über Deck, Meister) macht build_audio_bank.py mit ffmpeg.
"""
import asyncio
import os
import subprocess
import tempfile
import zlib

import numpy as np


def _seed(key):
    return zlib.crc32(key.encode('utf-8')) & 0x7FFFFFFF


class KokoroDE:
    name = 'kokoro'
    REPOS = {'martin': 'kikiri-tts/kikiri-german-martin', 'victoria': 'kikiri-tts/kikiri-german-victoria'}
    license = 'Kokoro-82M (hexgrad, Apache-2.0) mit kikiri-german-martin/-victoria (kikiri-tts, Apache-2.0)'

    def __init__(self, prefer_gpu=True):
        import torch  # noqa: PLC0415
        from huggingface_hub import hf_hub_download  # noqa: PLC0415
        from kokoro import KModel  # noqa: PLC0415
        from misaki import espeak  # noqa: PLC0415
        self.torch = torch
        self.KModel = KModel
        self.dl = hf_hub_download
        self.device = 'cuda' if (prefer_gpu and torch.cuda.is_available()) else 'cpu'
        self.cfg = hf_hub_download('hexgrad/Kokoro-82M', 'config.json')
        self.g2p = espeak.EspeakG2P(language='de')
        self.models = {}
        self.sr = 24000
        self.detail = f'{self.device.upper()}' + (f' · {torch.cuda.get_device_name(0)}' if self.device == 'cuda' else '')

    @staticmethod
    def remap_key(k):
        """4.93B-1-Overhaul: Schlüssel der deutschen Feinabstimmung auf den Kokoro-Lader abbilden – `module.`-Präfix weg und die neue
        Weight-Norm-Parametrisierung (`parametrizations.weight.original0/1` = Betrag g / Richtung v) auf das alte Format `weight_g/weight_v`"""
        if k.startswith('module.'):
            k = k[7:]
        return k.replace('.parametrizations.weight.original0', '.weight_g').replace('.parametrizations.weight.original1', '.weight_v')

    def _voice(self, v):
        if v not in self.models:
            repo = self.REPOS[v]
            w = self.dl(repo, f'kikiri_german_{v}_ep10.pth')
            p = self.dl(repo, f'voices/{v}.pt')
            # 4.93B-1-Overhaul – Ursache des „Staubsauger“-Pfeiftons: KModel lädt fremde Gewichte bei einem Schlüssel-Fehler still mit
            # strict=False. Die kikiri-Gewichte sind im neuen Weight-Norm-Format gespeichert – Text-Encoder und Decoder blieben dadurch
            # ZUFÄLLIG initialisiert und erzeugten statt Sprache einen gleichmäßigen ~5-kHz-Ton. Darum: Grundmodell bauen, dann die
            # Feinabstimmung mit umgeschriebenen Schlüsseln STRIKT laden (jede fehlende oder überzählige Gewichtung bricht ab).
            model = self.KModel(repo_id='hexgrad/Kokoro-82M', config=self.cfg).eval()
            sd = self.torch.load(w, map_location='cpu', weights_only=True)
            for part, state in sd.items():
                mod = getattr(model, part)
                fixed = {self.remap_key(k): t for k, t in state.items()}
                missing, unexpected = mod.load_state_dict(fixed, strict=False)
                # die Affin-Werte der InstanceNorm fehlen auch im offiziellen Grundmodell (bleiben neutral: Gewicht 1, Versatz 0)
                missing = [k for k in missing if not (k.endswith('.norm.weight') or k.endswith('.norm.bias'))]
                if missing or unexpected:
                    raise RuntimeError(f'{v}/{part}: {len(missing)} fehlende, {len(unexpected)} überzählige Gewichte (z. B. {(missing or unexpected)[:2]})')
            model = model.to(self.device).eval()
            pack = self.torch.load(p, map_location='cpu', weights_only=True)
            self.models[v] = (model, pack)
        return self.models[v]

    def phonemes(self, text):
        return self.g2p(text)[0]

    def synth(self, text, voice, speed, key):
        model, pack = self._voice(voice)
        ps = self.phonemes(text)
        if not ps:
            raise RuntimeError(f'keine Lautschrift für {text!r}')
        self.torch.manual_seed(_seed(key))
        ref = pack[min(len(ps), len(pack)) - 1].to(self.device)
        with self.torch.no_grad():
            a = model(ps, ref, speed)
        a = a.detach().float().cpu().numpy().astype(np.float32)
        return a, self.sr


class EdgeTTS:
    name = 'edge'
    license = 'Microsoft Edge Online-Stimmen (nur Notlösung, Nutzungsbedingungen prüfen)'
    VOICES = {'martin': 'de-DE-ConradNeural', 'victoria': 'de-DE-KatjaNeural'}

    def __init__(self, prefer_gpu=True):
        import edge_tts  # noqa: PLC0415,F401
        self.edge_tts = edge_tts
        self.detail = 'online'

    def synth(self, text, voice, speed, key):
        rate = f'{int(round((speed - 1) * 100)):+d}%'
        with tempfile.TemporaryDirectory() as td:
            mp3 = os.path.join(td, 'v.mp3')

            async def go():
                await self.edge_tts.Communicate(text, self.VOICES.get(voice, 'de-DE-ConradNeural'), rate=rate).save(mp3)
            asyncio.run(go())
            raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', mp3, '-f', 'f32le', '-ac', '1', '-ar', '24000', '-'], capture_output=True, check=True).stdout
        return np.frombuffer(raw, dtype=np.float32).copy(), 24000


class SileroDE:
    name = 'silero'
    license = 'Silero Models (CC BY-NC 4.0 – nur nicht-kommerziell)'
    SPEAKERS = {'martin': 'bernd_ungerer', 'victoria': 'eva_k'}

    def __init__(self, prefer_gpu=True):
        import torch  # noqa: PLC0415
        self.torch = torch
        self.device = 'cuda' if (prefer_gpu and torch.cuda.is_available()) else 'cpu'
        self.model, _ = torch.hub.load('snakers4/silero-models', 'silero_tts', language='de', speaker='v3_de', trust_repo=True)
        self.model.to(self.device)
        self.detail = self.device.upper()

    def synth(self, text, voice, speed, key):
        self.torch.manual_seed(_seed(key))
        a = self.model.apply_tts(text=text, speaker=self.SPEAKERS.get(voice, 'bernd_ungerer'), sample_rate=48000)
        return a.detach().float().cpu().numpy().astype(np.float32), 48000


class XttsDE:
    name = 'xtts'
    license = 'Coqui XTTS-v2 (CPML – nur nicht-kommerziell)'
    SPEAKERS = {'martin': 'Damien Black', 'victoria': 'Claribel Dervla'}

    def __init__(self, prefer_gpu=True):
        if os.environ.get('COQUI_TOS_AGREED') != '1':
            raise RuntimeError('XTTS: Modell-Lizenz nicht bestätigt (COQUI_TOS_AGREED=1 setzt der Nutzer selbst)')
        import torch  # noqa: PLC0415
        from TTS.api import TTS  # noqa: PLC0415
        self.tts = TTS('tts_models/multilingual/multi-dataset/xtts_v2').to('cuda' if (prefer_gpu and torch.cuda.is_available()) else 'cpu')
        self.detail = 'GPU' if torch.cuda.is_available() else 'CPU'

    def synth(self, text, voice, speed, key):
        a = self.tts.tts(text=text, speaker=self.SPEAKERS.get(voice, 'Damien Black'), language='de', speed=speed)
        return np.asarray(a, dtype=np.float32), 24000


ENGINES = [KokoroDE, EdgeTTS, SileroDE, XttsDE]


def speech_check(a, sr):
    """4.93B-1-Overhaul – Plausibilität einer Sprachaufnahme: Dynamik der 50-ms-Pegel (p90 − p10, dB) und spektraler Schwerpunkt (Hz). Echte
    Sprache hat Silben und Pausen (> 8 dB) und ihren Schwerpunkt unter ~3,5 kHz; der kaputte Kokoro-Lader lieferte einen gleichmäßigen
    ~5-kHz-Ton (0,5 dB, 5 kHz) – so etwas darf nie wieder ins Spiel. Gibt (Dynamik, Schwerpunkt, ok) zurück."""
    a = np.asarray(a, dtype=np.float64)
    fl = max(1, int(0.05 * sr))
    nfr = len(a) // fl
    if nfr < 4:
        return 0.0, 0.0, False
    rms = np.sqrt((a[:nfr * fl].reshape(nfr, fl) ** 2).mean(axis=1))
    db = 20 * np.log10(rms / (rms.max() + 1e-12) + 1e-9)
    dyn = float(np.percentile(db, 90) - np.percentile(db, 10))
    n = min(len(a), sr)
    P = np.abs(np.fft.rfft(a[:n] * np.hanning(n))) ** 2
    f = np.fft.rfftfreq(n, 1 / sr)
    cen = float((P * f).sum() / max(1e-20, P.sum()))
    return dyn, cen, dyn > 8.0 and cen < 3500.0


def pick_engine(prefer_gpu=True, only=None, log=print):
    """erste Engine, die startet (Reihenfolge Kokoro → Edge → Silero → XTTS); None = keine"""
    for E in ENGINES:
        if only and E.name != only:
            continue
        try:
            eng = E(prefer_gpu)
            log(f'  Sprach-Engine: {E.name} ({eng.detail}) – {E.license}')
            return eng
        except Exception as e:  # noqa: BLE001
            log(f'  Sprach-Engine {E.name} nicht verfügbar: {str(e).splitlines()[0][:140]}')
    return None


# ffmpeg-Nachbearbeitung je Vortragsart (vor dem Mastering)
VOICE_FX = {
    # Kampfschrei: Präsenz, Druck, leichte Sättigung, kurzes Slap-Echo
    'schrei': 'highpass=f=90,equalizer=f=2900:t=q:w=1.1:g=4,equalizer=f=220:t=q:w=1.2:g=2,'
              'acompressor=threshold=-20dB:ratio=4:attack=3:release=90:makeup=3,asoftclip=type=tanh:threshold=0.85,'
              'aecho=0.85:0.5:26:0.2',
    # Ruf über das Deck: schmaler, etwas entfernt, Echo von den Aufbauten
    'ruf': 'highpass=f=150,lowpass=f=6800,equalizer=f=1900:t=q:w=1:g=3,'
           'acompressor=threshold=-22dB:ratio=4:attack=4:release=110:makeup=3,aecho=0.8:0.55:48|95:0.24|0.14',
    # Waffenmeister: tiefer (Formanten bleiben), warm, nah, etwas Raum
    'meister': 'rubberband=pitch=0.93:formant=preserved,highpass=f=65,equalizer=f=170:t=q:w=1:g=2.5,equalizer=f=3300:t=q:w=1:g=2,'
               'acompressor=threshold=-22dB:ratio=3:attack=6:release=140:makeup=3,aecho=0.6:0.3:24:0.1',
}
