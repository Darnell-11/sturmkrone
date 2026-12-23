# Insel-Kit 6.0 – BAU, Welle 6: Rückseiten für die Häuser aus dem Hafen-Bestand (deren Rück- bzw. Giebelwand ist kahl): Fenster mit Läden, Hintertür, Ranken.
# Gleicher Ursprung wie das Haus-Modell, die Teile sitzen auf dessen gemessener Wandebene.
from kitlib import *
from parts import *
from hausbau import *
BRAUN = (0.17, 0.085, 0.045); LAUBE = (0.08, 0.16, 0.12)


def _aufsatz(k, S, u, v, w, hh, tag, lit=True, laden=BRAUN, kasten=False):
    """Fenster auf einer geschlossenen Wand: Scheibe knapp vor dem Putz, Gewände, Rahmen, offene Läden"""
    with k.on(S, u, v): k.f('licht' if lit else 'glas', [(-w / 2, 0, 0.018), (w / 2, 0, 0.018), (w / 2, hh, 0.018), (-w / 2, hh, 0.018)], None, None, (0, 0, 1))
    if k.L < 2: window_dec(k, S, dict(kind='rect', u=u, v=v, w=w, h=hh, depth=0.0, n=4), tag=tag, bars=(1, 2), bw=0.13, plain=True, keyst=False, shutters=laden)
    else:
        with k.on(S, u, v):
            for s in (-1, 1): k.f('holz', [(s * w * 0.86 - w * 0.26, 0, 0.03), (s * w * 0.86 + w * 0.26, 0, 0.03), (s * w * 0.86 + w * 0.26, hh, 0.03), (s * w * 0.86 - w * 0.26, hh, 0.03)], None, laden, (0, 0, 1))
    if kasten: blumenkasten(k, S, u, v - 0.3, w + 0.3, tag)


def _hintertuer(k, S, u, v, w, hh, tag, tint):
    with k.on(S, u, v):
        k.box('holz', 0, hh / 2, 0.03, w, hh, 0.06, 0, mul(tint, 0.8), '-z')
        if k.L == 0:
            n = 5
            for i in range(n): k.box('holz', -w / 2 + w * (i + 0.5) / n, hh / 2, 0.07, w / n - 0.018, hh - 0.04, 0.03, 0, mul(tint, 0.9 + 0.25 * h(tag, i)), '-z')
            for y in (hh * 0.2, hh * 0.8): k.box('tuch', -w * 0.06, y, 0.092, w * 0.8, 0.07, 0.015, 0, IRON, '-z')
            k.box('tuch', w * 0.36, hh * 0.47, 0.1, 0.05, 0.16, 0.04, 0, IRON, '-z')
        if k.L < 2:
            jambs(k, 'koralle', w, 0, hh, 0.15, -0.05, 0.08, None, tag=tag, plain=True)
            k.ashlar('koralle', 0, hh + 0.09, w + 0.4, 0.2, 0.1, 0, None, -0.05, sides='lrtb')
        # zwei Stufen bis in den Boden
        k.box('stein', 0, -0.92, 0.24, w + 0.5, 1.96, 0.5, 0, None, '-z'); k.box('stein', 0, -1.03, 0.62, w + 0.8, 1.74, 0.42, 0, None, '-z')


# ================================================================ Rückwand des bunten Kolonialhauses (Wandebene z = −2,80, Gesims bei 4,2 m)
def rueck_kolonial(k):
    S = Plane(0, -2.825, 0, -1)
    for i, u in enumerate((-3.35, 0.0, 3.35)): _aufsatz(k, S, u, 5.0, 0.95, 1.5, f'ko{i}', lit=i != 1, kasten=i == 1)
    _aufsatz(k, S, -3.35, 1.55, 0.95, 1.35, 'ku0', lit=False); _aufsatz(k, S, 1.55, 1.55, 0.95, 1.35, 'ku1')
    _hintertuer(k, S, -0.55, 0.32, 1.1, 2.2, 'kt', LAUBE)
    ranke(k, S, 3.75, 0.05, 4.05, 1.9, 'rk', 190, 1.3, -1.65); ranke(k, S, -4.6, 0.05, 4.6, 0.9, 'rl', 80, 0, -1.65)


# ================================================================ Giebelwand des toskanischen Hauses (Wandebene x = 4,22)
def rueck_toskana(k):
    S = Plane(4.235, 0, 1, 0)
    _aufsatz(k, S, -1.0, 4.35, 0.85, 1.3, 'to0', kasten=True); _aufsatz(k, S, 1.15, 4.35, 0.85, 1.3, 'to1', lit=False)
    _aufsatz(k, S, 0.1, 1.45, 0.9, 1.25, 'tu0', lit=False)
    ranke(k, S, 1.75, -0.12, 4.1, 1.25, 'rt', 130, 0, -1.5); ranke(k, S, -1.75, -0.12, 5.9, 1.0, 'ru', 110, 0, -1.5)


W6 = dict(welle=6, floating=True, bud=(5200, 1500, 420))
MODELS = {
    'rueck_kolonial': dict(fn=rueck_kolonial, view=(PI + 0.4, 0.15), view2=(PI - 0.5, 0.2), shots=[((0.5, 3.0, -13.5), (0, 3.4, -2.8), 44)], **W6),
    'rueck_toskana': dict(fn=rueck_toskana, view=(PI / 2 + 0.3, 0.15), view2=(PI / 2 - 0.5, 0.2), shots=[((12.0, 2.6, 0.4), (4.2, 2.9, 0), 48)], **W6),
}
