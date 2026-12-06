"""Schutz der im Fit-Studio von Hand nachgestellten Teile (Patch 4.9.5b).

Die Liste steht in ``hand_tuned.json`` (schreibt das Blender-Addon „Sturmkrone Fit-Studio“ bei „Ins Spiel übernehmen“).
Jeder automatische Lauf, der eine Datei im Live-Ordner ``public/assets/characters/hero495/wear`` schreiben will, fragt vorher
``guard(pfad)``: steht das Teil in der Liste, bricht er mit einer deutschen Meldung ab, statt die Handarbeit zu überschreiben.

Freigeben: Eintrag im Addon über „Auf Original zurücksetzen“ entfernen – oder bewusst mit der Umgebungsvariable
``FIT_STUDIO_EXPORT=1`` (nur das Fit-Studio selbst und Läufe, die die Handarbeit absichtlich ersetzen sollen).
Reines Python (läuft in Blender und außerhalb).
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
LIST = os.path.join(HERE, 'hand_tuned.json')
WEAR = os.path.normcase(os.path.abspath(os.path.join(HERE, '..', '..', '..', 'public', 'assets', 'characters', 'hero495', 'wear')))


class HandTunedError(RuntimeError):
    pass


def load():
    try:
        with open(LIST, encoding='utf-8') as f:
            return json.load(f).get('teile', {})
    except FileNotFoundError:
        return {}


def key_of(path):
    """Schlüssel eines Wear-Pfads: Dateiname ohne Endung, ohne Hut-Variante (``_hat``) und ohne Scheide (``_scheide``)."""
    stem = os.path.splitext(os.path.basename(path))[0]
    for sex in ('male', 'female'):
        # Hut-Frisur: hair_<id>_hat_<g> gehört zu hair_<id>_<g>
        if stem.endswith(f'_hat_{sex}'):
            return stem[:-len(f'_hat_{sex}')] + f'_{sex}'
    for tail in ('_hat', '_scheide'):
        if stem.endswith(tail):
            stem = stem[:-len(tail)]
    return stem


def is_live(path):
    return os.path.normcase(os.path.dirname(os.path.abspath(path))) == WEAR


def guard(path):
    """Abbrechen, wenn ``path`` eine von Hand nachgestellte Live-Datei überschreiben würde."""
    if os.environ.get('FIT_STUDIO_EXPORT') == '1' or not is_live(path):
        return
    k = key_of(path)
    t = load()
    if k in t:
        raise HandTunedError(
            f'{k} ist im Fit-Studio von Hand nachgestellt ({t[k].get("zeit", "?")}) – der automatische Lauf überschreibt es nicht. '
            'Freigeben im Addon über „Auf Original zurücksetzen“ oder bewusst mit FIT_STUDIO_EXPORT=1.')


def protected(path):
    """True, wenn ``path`` geschützt ist (für Schleifen, die überspringen statt abbrechen)."""
    try:
        guard(path)
        return False
    except HandTunedError:
        return True
