# Update 6.0 · Gerenderte Bilder der Kleidung und Rüstung (Inventar, Markt, Kompendium): die Kleidungsmodelle der Spielfigur in den Farben des Sets, Plattenteile,
# Schuppen, Lamellen, Pelz und Wappen liegen auf ihrer gemessenen Oberfläche. Ersetzt die geprägten Sinnbilder.
# Aufruf: node tools/ui/item_art_jobs.mjs <W>; node tools/ui/emblems.mjs <W>; blender --background --python tools/ui/render_wear_art.py -- <W> <Rohordner> [--schnell] [--weiter] [name …]
# (--weiter lässt fertige Bilder stehen); danach py tools/ui/pack_stills.py <Rohordner> public/ui/items 192 78
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wear_parts import *

args = sys.argv[sys.argv.index('--') + 1:]; ART[0], OUT = os.path.abspath(args[0]).replace('\\', '/'), os.path.abspath(args[1]).replace('\\', '/'); FAST = '--schnell' in args; ONLY = [a for a in args[2:] if not a.startswith('--')]
TMP[0] = OUT + '/karten'; os.makedirs(TMP[0], exist_ok=True); S.studio(samples=20 if FAST else 60, size=288 if FAST else 384)
PAL = {p['file']: (p.get('c1'), p.get('c2')) for p in json.load(open(ART[0] + '/bilder.json', encoding='utf-8')) if p.get('how') in ('relief', 'kleid')}; GEAR, G6 = 'public/models/gear/', 'public/assets/gear600/'
steel = lambda c, r=0.26: M(c, 1, r, 26, 0.08, 0.7); enamel = lambda c: M(c, 0.35, 0.22, 20, 0.05, 0.35, coat=0.6); gold = lambda c='#D8A83E': M(c, 1, 0.24, 30, 0.1, 0.5); hide = lambda c: M(c, 0, 0.5, 46, 0.5, 0.35); cloth = lambda c: M(c, 0, 0.86, 70, 0.4, 0.15, weave=70); glow = lambda c, e=3.0: M(c, 0, 0.3, 10, 0, 0, emit=e); lack = lambda c: M(c, 0.2, 0.16, 20, 0.05, 0.5, coat=0.9); pelt = lambda c: M(c, 0, 0.95, 30, 0.1, 0)

# ---------------------------------------------------------------- Oberteile
class Bust:
    """Oberteil mit gesenkten Armen; .k Brustkorb, .h Hüfte, .arm[±1] Oberarm (Achse Schulter → Ellbogen)"""
    def __init__(s, key, c1, c2, deg=60, **kw):
        t = garment(key, c1, c2, 0, **kw); s.k = Skin(t.bvh, (0, 0.06, 0.98), (0, 0.06, 1.46), cap=0.215); s.h = Skin(t.bvh, (0, 0.06, 0.78), (0, 0.06, 1.0), cap=0.24); s.neck = Skin(t.bvh, (0, 0.07, 1.36), (0, 0.055, 1.5), cap=0.12); bpy.data.objects.remove(t.o)
        s.w = garment(key, c1, c2, deg, **kw); s.o = [s.w.o]; s.arm = {}
        for n in ('J_Bip_L_UpperArm', 'J_Bip_R_UpperArm'):
            a, b = s.w.b[n]; sg = 1 if a.x > 0 else -1; s.arm[sg] = Skin(s.w.bvh, a - (b - a) * 0.12, b, R=0.15, front=(sg * 0.8, -0.25, 0.7), cap=0.12, nt=24, nh=48)
ARMHOLE = lambda t: 92 if t < 0.5 else 92 - 44 * ((t - 0.5) / 0.5) ** 0.7
NECK = lambda t: 0 if t < 0.84 else 40 * ((t - 0.84) / 0.16) ** 0.6
FORM = dict(
    grat=lambda t, a: 0.016 * math.exp(-(a / 12) ** 2) * (1 - t * 0.4) + 0.008 * math.sin(pi * min(1, t / 0.9)),
    riefen=lambda t, a: 0.0035 * math.cos(rad(a) * 13) * min(1, max(0, (t - 0.12) * 5)) * (abs(a) > 14) + 0.012 * math.exp(-(a / 10) ** 2),
    muskel=lambda t, a: 0.012 * math.exp(-((abs(a) - 27) / 20) ** 2 - ((t - 0.68) / 0.17) ** 2) + 0.006 * math.exp(-((abs(a) - 13) / 9) ** 2) * (0.5 + 0.5 * math.cos(t * 34)) * (t < 0.52),
    gans=lambda t, a: 0.045 * math.exp(-(a / 26) ** 2) * math.exp(-((t - 0.16) / 0.3) ** 2) + 0.01 * math.exp(-(a / 9) ** 2))
def plate(c1, c2, under, form='grat', emb=None, m=None, rim=None, faulds=4, arms=4, esize=0.095, ecol=None, nieten=False, key='top_kette', back=True, ey=0.6, eoff=0.03, rr=0.0045):
    b = Bust(key, under, None); m = m or steel(c1); g = rim or gold(c2); f = FORM[form]; o = b.o
    o += shell(b.k, m, 0, 1, lambda t: (NECK(t), ARMHOLE(t)), 0.012, g, rr, split=True, relief=f, edges='trb')
    if back: o += shell(b.k, m, 0, 1, lambda t: (180 - ARMHOLE(t), 180), 0.008, g, rr, split=True, edges='tlb')
    if faulds: o += lames(b.h, m, 0.05, 1.0, faulds, (-100, 100), 0.013, g, flare=0.012)
    o += strap(b.k, hide('#3a2618'), 0.02, w=0.03, off=0.022) + [torus(0.018, 0.004, g, 28, 8, loc=b.k.at(0.02, 0, 0.027), rot=(pi / 2, 0, 0), s=1)]
    for sg, k in b.arm.items():
        if arms: o += lames(k, m, 0.02, 0.62, arms, (-105, 105), 0.012, g, up=True, flare=0.007, nh=24)
    if nieten: o += rivets(b.k, g, [(t, sg * (ARMHOLE(t) - 6)) for t in [0.08, 0.22, 0.36, 0.5, 0.62, 0.74, 0.86] for sg in (-1, 1)] + [(0.06, a) for a in range(-70, 71, 20)], 0.0065, 0.016)
    if emb: o.append(emblem(emb, ecol or g, on(b.k, ey, 0, eoff), esize))
    b.f, b.g, b.m = f, g, m; return b
def gorget(b, m, g, n=2): b.o += lames(b.neck, m, 0.12, 0.62, n, (-140, 140), 0.012, g, flare=0.012, nh=40)
def stehkragen(b, m, g=None, t0=0.5, t1=1.15, off=0.012, gap=16):
    b.o += shell(b.neck, m, t0, t1, (gap, 180), off, g, 0.0026, split=True, nt=8, edges='trbl', flare=-0.012)
def halskrause(b, m):
    n, V = 260, []
    for i in range(n): a = 2 * pi * i / n; w = 0.017 * math.sin(a * 26); V += [tuple(Vector((r * math.cos(a), 0.058 + r * 0.92 * math.sin(a), 1.478 + w * (0.35 + 0.65 * e) - 0.012 * e))) for e, r in ((0, 0.062), (0.5, 0.098), (1, 0.135))]
    o = S.mesh(V, [(i * 3 + j, ((i + 1) % n) * 3 + j, ((i + 1) % n) * 3 + j + 1, i * 3 + j + 1) for i in range(n) for j in range(2)], m); S.mod(o, 'SOLIDIFY', thickness=0.003); b.o.append(o)
def pelzkragen(b, c, c2=None, l=0.05, n=3200, low=-0.55): b.o += fur(band(b.neck, low, 0.75, n=900, off=0.012, seed=5), pelt(c), n, l, 0.0042, 2, 0.75, pelt(c2) if c2 else None)
def kette(b, m, sag=0.42, a=34, r=0.013, t=0.9): b.o += chain([tuple(b.k.at(t - sag * (1 - (x / a) ** 2), rad(x), 0.02)) for x in range(-a, a + 1, 2)], m, r, 0.0035)
def kristalle(b, col, seed=1):
    q = random.Random(seed); m = M(col, 0, 0.12, 8, 0, 0.3, emit=0.35, coat=0.6)
    for sg, k in b.arm.items():
        for i in range(7): t, a = q.uniform(0.02, 0.4), q.uniform(-60, 60); p = k.at(t, rad(a), 0.004); d = (k.dir(rad(a)) + Vector((0, 0, 0.5))).normalized(); e = shard(q.uniform(0.05, 0.12), q.uniform(0.011, 0.02), m, 6, seed * 40 + i); e.data.transform(Matrix.Translation(p) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()); b.o.append(e)
def dornen(b, m, n=5, l=0.07, seed=3, r=0.011):
    for sg, k in b.arm.items():
        for i in range(n): t, a = 0.04 + 0.5 * i / n, 20 * ((-1) ** i); p = k.at(t, rad(a), 0.012); d = (k.dir(rad(a)) + Vector((0, 0, 0.35))).normalized(); e = lathe([(r, 0), (r * 0.8, l * 0.35), (r * 0.35, l * 0.8), (0, l)], m, 16); e.data.transform(Matrix.Translation(p) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()); b.o.append(e)
def ader(b, m, pts, r=0.0028, off=0.017): b.o.append(tube([tuple(b.k.at(t, rad(a), off + b.f(t, a))) for t, a in pts], r, m, res=2))
def stein(b, col, t=0.6, a=0, off=0.03, r=0.017, e=0.6): b.o += [place(lump(r, M(col, 0, 0.08, 6, 0, 0.1, emit=e, coat=0.8), 0, 1, 0, 3, flat=1), loc=b.k.at(t, rad(a), off)), torus(r * 1.15, r * 0.22, gold(), 30, 8, loc=b.k.at(t, rad(a), off - 0.002), rot=(pi / 2, 0, 0))]
def orden(b, m, t=0.72, a=-26, r=0.016, col='#A3162A'): b.o += [box(0.02, 0.004, 0.034, cloth(col), 0.001, loc=b.k.at(t + 0.06, rad(a), 0.012)), emblem('stern', m, flat(b.k.at(t - 0.03, rad(a), 0.013)), r * 2.6, 0.004)]

def chest(id, c1, c2):
    b = None
    if id == 'hafen': b = Bust('top_leder', c1, c2)
    elif id == 'kueste': b = Bust('top_waffenrock', c1, c2)
    elif id == 'kette': b = Bust('top_kette', c2, None); b.o += sash(b.k, cloth(c2), 48, 0.98, -62, 0.02, 0.075, 0.012); 
    elif id == 'sturmleder': b = Bust('top_leder', c1, c2, dyed=False); pelzkragen(b, '#7a6248', '#b9a184'); b.o += rivets(b.k, steel('#a8a090'), [(t, a) for t in (0.1, 0.24, 0.38) for a in range(-54, 55, 18)], 0.0055, 0.004)
    elif id == 'marine': b = Bust('top_marine', c1, c2); b.o += sash(b.k, cloth('#EDE6D2'), 48, 0.95, -60, 0.08, 0.05, 0.01, gold())
    elif id == 'kapitaen': b = Bust('top_gehrock', c1, c2)
    elif id == 'seekoenig': b = Bust('top_robe', c1, c2); stehkragen(b, cloth(c1), gold(c2), 0.35, 1.25, 0.014); kette(b, gold(), 0.34, 44, 0.019); stein(b, '#2f8fd0', 0.55, 0, 0.026, 0.024); b.o += strap(b.k, gold(c2), 0.06, w=0.03, off=0.012)
    elif id == 'nebel': b = Bust('top_robe', c1, c2); b.o += sash(b.k, cloth(c1), 46, 0.98, -58, 0.0, 0.09, 0.008); pelzkragen(b, '#3f5a48', '#6f9a78', 0.024, 2600, -0.35)
    elif id == 'schatten': b = Bust('top_leder', c1, c2); b.o += sash(b.k, hide('#15161b'), 50, 0.95, -60, 0.1, 0.03, 0.012) + sash(b.k, hide('#15161b'), -50, 0.95, 60, 0.1, 0.03, 0.013) + [emblem('mond', steel(c2), on(b.k, 0.52, 0, 0.022), 0.055)]
    elif id == 'gezeiten': b = Bust('top_robe', c1, c2); stehkragen(b, M('#8fd0c8', 0.2, 0.15, 20, 0.05, 0.3, coat=0.9), gold(c2), 0.35, 1.25, 0.014); b.o += [lump(0.0085, M('#f2ead8', 0, 0.12, 4, 0, 0, coat=1), 0, 1, 0, 3, loc=b.k.at(0.95 - 0.4 * (1 - (x / 36) ** 2), rad(x), 0.012)) for x in range(-36, 37, 4)]; stein(b, '#39c8d8', 0.5, 0, 0.02, 0.02)
    elif id == 'boss_england': b = Bust('top_marine', c1, c2); b.o += sash(b.k, cloth('#1f5fb8'), 48, 0.96, -60, 0.05, 0.06, 0.01, gold()); orden(b, gold(), 0.62, -30, 0.02); stehkragen(b, cloth('#A3162A'), gold(), 0.4, 1.1)
    elif id == 'boss_marine': b = Bust('top_marine', '#EEF1F4', c1); orden(b, gold(), 0.66, -28, 0.016); orden(b, gold(), 0.66, -40, 0.013, '#1b3a6b'); kette(b, gold(), 0.24, 30, 0.01, 0.84)
    elif id == 'boss_frankreich': b = Bust('top_waffenrock', c1, '#F1ECDD'); b.o += [emblem('lilie', gold(c2), on(b.k, 0.62, 24, 0.012), 0.06)]; stehkragen(b, M('#F4F0E4', 0, 0.9, 60, 0.4, 0.1), None, 0.3, 1.0)
    elif id == 'kaiser_regalia': b = Bust('top_gehrock', c1, c2); pelzkragen(b, '#f4efe4', '#ddd4c4', 0.042, 4200, -0.7); [b.o.extend(fur(band(b.k, 0.05, 1.0, (lo, hi), 900, 0.012, 9), pelt('#f4efe4'), 2600, 0.034, 0.004, 3, 0.8, pelt('#2a2422'))) for lo, hi in ((16, 40), (-40, -16))]; kette(b, gold(c2), 0.3, 50, 0.02, 0.92); stein(b, '#d0203a', 0.62, 0, 0.034, 0.024)
    elif id in ('schuppen', 'drache', 'wyrm'):
        b = Bust('top_leder', c1, c2); q = {'schuppen': (steel(c1, 0.3), steel(c2), 5, 0.034, 0.04, 0.0), 'drache': (M(c1, 0.55, 0.28, 30, 0.15, 0.8, coat=0.5), M('#c23a1a', 0.4, 0.3, 30, 0.1, 0.6, emit=0.25), 4, 0.044, 0.054, 1.1), 'wyrm': (M('#33493f', 0.45, 0.32, 30, 0.2, 0.8, coat=0.4), M('#6f7f56', 0.3, 0.4, 30, 0.2, 0.6), 3, 0.038, 0.05, 1.3)}[id]
        th = lambda t: (-ARMHOLE(t), ARMHOLE(t)); g = gold(c2) if id != 'wyrm' else M('#cbb58a', 0, 0.45, 20, 0.3, 0.3); b.o += scales(b.k, q[0], 0.0, 0.9, th, q[3], q[4], 0.007, q[5], q[1], q[2]) + shell(b.k, g, -0.02, 0.05, (-100, 100), 0.02, g, 0.004, nt=4)
        for sg, k in b.arm.items(): b.o += scales(k, q[0], 0.02, 0.6, (-105, 105), q[3], q[4], 0.008, q[5], q[1], q[2])
        gorget(b, q[0], g); b.o.append(emblem({'schuppen': 'mond', 'drache': 'drache', 'wyrm': 'wolf'}[id], g, on(b.k, 0.62, 0, 0.024), 0.125, 0.009))
        if id != 'schuppen': dornen(b, M('#cbb58a' if id == 'wyrm' else '#2a1214', 0.1, 0.4, 20, 0.3, 0.5) if id == 'wyrm' else gold(c2), 5, 0.075)
    elif id in ('ronin', 'boss_kurogane'):
        b = Bust('top_robe', '#2b2f3a' if id == 'ronin' else '#3a0f12', c2); m, g, co = lack(c1), gold('#C9A13B'), cloth(c2 if id == 'boss_kurogane' else '#d8c08a'); th = lambda t: (-ARMHOLE(t), ARMHOLE(t)); b.o += lames(b.k, m, 0.02, 0.66, 6, (-96, 96), 0.012, g, flare=0.006, over=0.5); b.o += shell(b.k, m, 0.64, 1, lambda t: (NECK(t), ARMHOLE(t)), 0.016, g, split=True, edges='trbl')
        b.o += cords(b.k, co, 0.04, 0.66, [-60, -46, -32, -18, 18, 32, 46, 60], 0.026, 0.0034) + lames(b.h, m, 0.0, 1.0, 4, (-34, 34), 0.02, g, flare=0.018) + lames(b.h, m, 0.0, 1.0, 4, (44, 104), 0.018, g, flare=0.018) + lames(b.h, m, 0.0, 1.0, 4, (-104, -44), 0.018, g, flare=0.018)
        for sg, k in b.arm.items(): b.o += lames(k, m, 0.0, 0.8, 6, (-80, 80), 0.018, g, up=True, flare=0.008, nh=22) + cords(k, co, 0.04, 0.8, [-50, -25, 0, 25, 50], 0.032, 0.003)
        b.o.append(emblem('mond' if id == 'ronin' else 'maske', g if id == 'ronin' else gold('#C22A20'), on(b.k, 0.78, 0, 0.022), 0.07))
    elif id == 'eisenwall': b = plate(c1, c2, c2, 'muskel', 'schild', nieten=True, rim=steel('#6f7882', 0.36), arms=5, ecol=steel('#dfe6ec', 0.2), esize=0.085, rr=0.006); gorget(b, b.m, b.g); dornen(b, steel('#c8d0d8', 0.2), 4, 0.07)
    elif id == 'ritter': b = plate(c1, c2, c2, 'riefen', 'kreuz', rim=gold(), ecol=enamel(c2), esize=0.105, eoff=0.024); gorget(b, b.m, b.g); b.o += sash(b.h, cloth(c2), 95, 0.8, -95, 0.35, 0.05, 0.03)
    elif id == 'sturmkrone': b = plate(c1, c2, '#33507a', 'riefen', 'krone', m=steel('#E8EDF4', 0.2), esize=0.1, ey=0.62, eoff=0.024); gorget(b, b.m, b.g); stein(b, '#4aa8ff', 0.4, 0, 0.03, 0.013, 1.2)
    elif id == 'himmel': b = plate(c1, c2, '#7a5a1e', 'muskel', 'fluegel', m=enamel('#F2F0E8'), rim=gold(c2), esize=0.17, ey=0.62, eoff=0.026, rr=0.006); gorget(b, b.g, b.g); stein(b, '#ffd76a', 0.6, 0, 0.036, 0.014, 1.5)
    elif id == 'abgrund': b = plate(c1, c2, '#1c1628', 'grat', None, m=steel('#3a2f52', 0.24), rim=steel('#6a5a8a', 0.3), arms=3); gorget(b, b.m, b.g); kristalle(b, c2); [ader(b, glow(c2, 5), [(0.95 - 0.09 * i, sg * (8 + 5 * i + 5 * (i % 2))) for i in range(9)]) for sg in (-1, 1)]; stein(b, c2, 0.62, 0, 0.032, 0.02, 2.5)
    elif id == 'boss_niederlande': b = plate(c1, c2, c2, 'gans', 'rad', m=steel('#D9772A', 0.28), rim=gold('#E8C060'), esize=0.085, ey=0.66, eoff=0.03, arms=4); halskrause(b, M('#F1ECDD', 0, 0.9, 60, 0.4, 0.1)); b.o += sash(b.h, cloth('#F1ECDD'), 95, 0.9, -95, 0.5, 0.055, 0.036, gold('#E8C060'))
    elif id == 'boss_deutschland': b = plate(c1, c2, '#5a1218', 'grat', 'adler', m=steel('#30333a', 0.26), rim=gold(c2), esize=0.15, ey=0.6, eoff=0.03, arms=5, rr=0.0055); gorget(b, b.m, b.g)
    elif id == 'kriegsherr': b = plate(c1, c2, '#3a0f0a', 'muskel', 'rune', m=steel('#2c2c34', 0.32), rim=steel('#4a4650', 0.4), ecol=glow(c2, 5), esize=0.12, ey=0.6, eoff=0.02, arms=5, nieten=True); gorget(b, b.m, b.g); dornen(b, steel('#57525c', 0.3), 6, 0.1, r=0.014); [ader(b, glow(c2, 4), [(0.05 + 0.05 * i, sg * (62 - 5 * i + 6 * (i % 2))) for i in range(8)]) for sg in (-1, 1)]
    elif id == 'souveraen': b = plate(c1, c2, '#2a4a78', 'riefen', 'stern', m=enamel('#EEF3FA'), rim=gold('#E3B04B'), ecol=glow(c2, 2.2), esize=0.085, ey=0.6, eoff=0.024, rr=0.0055); gorget(b, b.m, b.g); [ader(b, glow(c2, 4), [(0.97 - 0.1 * i, sg * (44 - 4 * i)) for i in range(9)]) for sg in (-1, 1)]
    elif id == 'armor_0': b = Bust('top_leinenhemd', c1, '#8a5a34')
    elif id == 'armor_1': b = Bust('top_leder', c1, '#5a3a22'); 
    elif id == 'armor_2': b = Bust('top_kette', '#b8a888', None)
    elif id == 'armor_3': b = plate(c1, '#d7ae52', '#1d3f4c', 'muskel', 'welle', m=steel('#4f9fb4', 0.24), esize=0.1, ey=0.62, eoff=0.024, arms=4)
    elif id == 'armor_4': b = plate(c1, '#d7ae52', '#2a2048', 'riefen', 'sonne', m=steel('#7f66cc', 0.22), esize=0.1, ey=0.6, eoff=0.024, ecol=glow('#b8a0ff', 2.4)); gorget(b, b.m, b.g); [ader(b, glow('#b8a0ff', 4), [(0.95 - 0.1 * i, sg * (40 - 3 * i)) for i in range(9)]) for sg in (-1, 1)]
    return b.o, -18, 5

# ---------------------------------------------------------------- Beinkleider
class Hose:
    def __init__(s, key, c1, c2, **kw):
        s.w = garment(key, c1, c2, 0, **kw); s.o = [s.w.o]; s.thigh, s.shin, s.knee = {}, {}, {}
        for n in 'LR':
            h, kn, f = s.w.b[f'J_Bip_{n}_UpperLeg'][0], s.w.b[f'J_Bip_{n}_LowerLeg'][0], s.w.b[f'J_Bip_{n}_Foot'][0]; sg = 1 if h.x > 0 else -1; q = dict(R=0.13, cap=0.105, front=(sg * 0.12, -1, 0)); s.thigh[sg] = Skin(s.w.bvh, kn.lerp(h, 0.08), h.lerp(kn, 0.02), **q); s.shin[sg] = Skin(s.w.bvh, f.lerp(kn, 0.12), kn.lerp(f, 0.06), **q); s.knee[sg] = Skin(s.w.bvh, kn.lerp(f, 0.2), kn.lerp(h, 0.18), **q)
        s.h = Skin(s.w.bvh, (0, 0.05, 0.66), (0, 0.05, 1.04), R=0.3, cap=0.24, it=8)
def beinplatten(p, m, g, form=None, glowm=None, nieten=False, cop='fan', tass=True, rr=0.004):
    kn = lambda t, a: 0.016 * math.exp(-(a / 34) ** 2 - ((t - 0.5) / 0.3) ** 2)
    for sg in (1, -1):
        p.o += lames(p.thigh[sg], m, 0.14, 0.84, 3, (-88, 88), 0.01, g, flare=0.007, nh=26) + shell(p.shin[sg], m, 0.0, 0.98, (-120, 120), 0.01, g, rr, relief=form or (lambda t, a: 0.007 * math.exp(-(a / 9) ** 2)), edges='tb') + shell(p.knee[sg], m, 0.12, 0.9, (-82, 82), 0.017, g, rr, nt=16, relief=kn)
        if cop == 'fan': f = lathe([(0, 0), (0.03, 0.002), (0.042, 0.008), (0.03, 0.013), (0, 0.016)], g, 30); f.data.transform(Matrix.Translation(p.knee[sg].at(0.5, rad(sg * 74 * (1 if p.knee[sg].s.x > 0 else -1)), 0.02)) @ Vector((sg, -0.35, 0)).to_track_quat('Z', 'Y').to_matrix().to_4x4()); p.o.append(f)
        if cop == 'dorn': d = lathe([(0.016, 0), (0.012, 0.02), (0.005, 0.045), (0, 0.06)], g, 18); d.data.transform(Matrix.Translation(p.knee[sg].at(0.5, 0, 0.026)) @ Vector((0, -1, 0.35)).to_track_quat('Z', 'Y').to_matrix().to_4x4()); p.o.append(d)
        if glowm: p.o += [tube([tuple(p.shin[sg].at(0.08 + 0.1 * i, rad(26 * e + 7 * (i % 2)), 0.016)) for i in range(9)], 0.0026, glowm, res=2) for e in (-1, 1)]
        if nieten: p.o += rivets(p.shin[sg], g, [(t, a) for t in (0.08, 0.3, 0.52, 0.74, 0.92) for a in (-60, 60)], 0.0055, 0.014)
    if tass: p.o += lames(p.h, m, 0.5, 0.97, 4, (14, 80), 0.016, g, flare=0.012, split=True, nh=20)
def guertel(p, c='#3a2618', g=None, t=0.98, w=0.036): p.o += strap(p.h, hide(c), t, w=w, off=0.012) + [box(0.05, 0.008, 0.044, g or gold(), 0.004, loc=p.h.at(t, 0, 0.018))]
def streifen(p, m, a=88, w=0.02):
    for sg in (1, -1):
        for k, t0, t1 in ((p.thigh[sg], 0.0, 0.92), (p.shin[sg], 0.02, 1.0)): n = 24; A = sg * a * (1 if k.s.x > 0 else -1); q = [[k.at(t0 + (t1 - t0) * i / n, rad(A) + e * w / 2 / 0.08, 0.003) for e in (-1, 1)] for i in range(n + 1)]; o = S.mesh([v for r in q for v in r], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n)], m); S.mod(o, 'SOLIDIFY', thickness=0.003, offset=0); p.o.append(o)
def schurz(p, m, m2=None, alt=0, w=0.04, h=0.05, point=0.4, g=None, t0=0.12, gap=(9, 95)):
    for sg in (1, -1): p.o += scales(p.h, m, t0, 0.92, (gap[0] if sg > 0 else -gap[1], gap[1] if sg > 0 else -gap[0]), w, h, 0.012, point, m2, alt, flare=0.045)
def lappen(p, m, w=0.13, t0=-0.15, g=None, emb=None, torn=False):
    """Tuchbahn vorn in der Mitte"""
    q = random.Random(4); n, k = 26, 14; top = p.h.at(0.95, 0, 0.022); L = 0.38 * (0.95 - t0); V = []
    for i in range(n + 1):
        for j in range(k + 1): s = i / n; e = 0.05 * q.random() * (i > n - 3) if torn else 0; V.append((top.x + (j / k - 0.5) * w * (1 + 0.12 * s), top.y - 0.03 * math.sin(s * 1.6) + 0.006 * math.sin(j / k * 9 + s * 3) * s, top.z - L * s + e))
    o = S.mesh(V, [(i * (k + 1) + j, i * (k + 1) + j + 1, (i + 1) * (k + 1) + j + 1, (i + 1) * (k + 1) + j) for i in range(n) for j in range(k)], m); S.mod(o, 'SOLIDIFY', thickness=0.004); p.o.append(o)
    if g and not torn: p.o.append(tube([V[i * (k + 1)] for i in range(0, n + 1, 2)] + [V[n * (k + 1) + j] for j in range(1, k)] + [V[i * (k + 1) + k] for i in range(n, -1, -2)], 0.0035, g, res=2))
    if emb: p.o.append(emblem(emb[0], emb[1], lambda u, v: (Vector((top.x + u, top.y - 0.034, top.z - L * 0.42 + v)), Vector((0, -1, 0))), emb[2], 0.004))
def legs(id, c1, c2):
    if id == 'hafen': p = Hose('legs_stoffhose', '#8a7350', None); guertel(p, '#4a3322', steel('#a89a80')); 
    elif id == 'kueste': p = Hose('legs_stoffhose', '#3f5a78', None); [p.o.extend(shell(p.knee[sg], hide('#6A4526'), 0.1, 0.92, (-80, 80), 0.012, steel(c2), 0.0032, nt=14, relief=lambda t, a: 0.012 * math.exp(-(a / 34) ** 2 - ((t - 0.5) / 0.3) ** 2)) + strap(p.shin[sg], hide('#6A4526'), 0.55, w=0.02, off=0.006) + strap(p.shin[sg], hide('#6A4526'), 0.28, w=0.02, off=0.006)) for sg in (1, -1)]; schurz(p, hide('#4a5a74'), None, 0, 0.06, 0.09, 0.1, t0=0.42); guertel(p)
    elif id == 'kette': p = Hose('legs_kette', '#5c6660', c2, metal=0.5); lappen(p, cloth(c2), 0.12, 0.05, None, None); guertel(p, '#4a3322')
    elif id == 'sturmleder': p = Hose('legs_leder', c1, c2); p.o += fur(band(p.h, 0.42, 0.9, (-170, 170), 1500, 0.012, 7), pelt('#7a6248'), 5200, 0.05, 0.004, 3, 0.95, pelt('#b9a184')); guertel(p, '#3a2618', steel('#b8b0a0'))
    elif id == 'marine': p = Hose('legs_stoffhose', '#EDE8DA', c1); streifen(p, gold(c2)); guertel(p, '#1b2436', gold(c2))
    elif id == 'seekoenig': p = Hose('legs_schaerpe', c1, c2); streifen(p, gold(c2))
    elif id == 'nebel': p = Hose('legs_schaerpe', c1, c2); [p.o.extend(strap(p.shin[sg], hide('#4a4030'), t, w=0.016, off=0.008, slope=0.03 * e)) for sg in (1, -1) for t in (0.25, 0.45, 0.65) for e in (1,)]
    elif id == 'schatten': p = Hose('legs_leder', c1, c2); [p.o.extend(strap(p.thigh[sg], hide('#101116'), t, w=0.02, off=0.007) + [box(0.022, 0.006, 0.024, steel(c2), 0.002, loc=p.thigh[sg].at(t, 0, 0.013))]) for sg in (1, -1) for t in (0.35, 0.6)]; guertel(p, '#101116', steel(c2))
    elif id == 'gezeiten': p = Hose('legs_schaerpe', c1, c2); [p.o.extend([lump(0.0085, M('#f2ead8', 0, 0.12, 4, 0, 0, coat=1), 0, 1, 0, 3, loc=p.shin[sg].at(0.02, rad(a), 0.006)) for a in range(-170, 180, 20)]) for sg in (1, -1)]; lappen(p, M('#3aa7a8', 0, 0.4, 40, 0.2, 0.1, coat=0.4), 0.12, 0.2, gold(c2), ('welle', gold(c2), 0.07))
    elif id == 'kaiser_regalia': p = Hose('legs_stoffhose', c1, c2); streifen(p, gold(c2), 84, 0.026); guertel(p, '#2a0a12', gold(c2)); lappen(p, cloth(c1), 0.13, 0.25, gold(c2), ('krone', gold(c2), 0.075))
    elif id == 'ronin': p = Hose('legs_schaerpe', '#262a34', c2); m, g = lack(c1), gold(c2); p.o += lames(p.h, m, 0.18, 0.92, 6, (10, 92), 0.02, g, flare=0.012, split=True, nh=20) + [x for a in (22, 40, 58, 76) for x in cords(p.h, cloth('#d8c08a'), 0.2, 0.9, [a, -a], 0.036, 0.003)]
    elif id in ('schuppen', 'drache', 'wyrm'):
        p = Hose('legs_leder', c1, c2); q = {'schuppen': (steel(c1, 0.3), steel(c2), 5, 0.04, 0.05, 0.0), 'drache': (M(c1, 0.55, 0.28, 30, 0.15, 0.8, coat=0.5), M('#c23a1a', 0.4, 0.3, 30, 0.1, 0.6, emit=0.25), 4, 0.05, 0.066, 1.1), 'wyrm': (M('#33493f', 0.45, 0.32, 30, 0.2, 0.8, coat=0.4), M('#6f7f56', 0.3, 0.4, 30, 0.2, 0.6), 3, 0.045, 0.062, 1.3)}[id]
        g = gold(c2) if id != 'wyrm' else M('#cbb58a', 0, 0.45, 20, 0.3, 0.3); schurz(p, q[0], q[1], q[2], q[3], q[4], q[5]); [p.o.extend(shell(p.shin[sg], q[0], 0.0, 0.96, (-110, 110), 0.01, g, 0.004, relief=lambda t, a: 0.008 * math.exp(-(a / 10) ** 2), edges='tb')) for sg in (1, -1)]; guertel(p, '#241812', g)
        if id != 'schuppen': lappen(p, hide('#5a1a18' if id == 'drache' else '#3f4a34'), 0.11, 0.0, g, ('drache' if id == 'drache' else 'wolf', g, 0.07))
    else:
        q = {'eisenwall': (steel(c1), steel('#6f7882', 0.36), c2, dict(nieten=True)), 'ritter': (steel(c1), gold(), c2, {}), 'sturmkrone': (steel('#E8EDF4', 0.2), gold(c2), '#33507a', dict(form=lambda t, a: 0.003 * math.cos(rad(a) * 12) + 0.004)), 'himmel': (enamel('#F2F0E8'), gold(c2), '#7a5a1e', dict(rr=0.006)), 'abgrund': (steel('#3a2f52', 0.24), steel('#6a5a8a', 0.3), '#1c1628', dict(glowm=glow(c2, 5), cop='dorn')), 'kriegsherr': (steel('#2c2c34', 0.32), steel('#57525c', 0.35), '#3a0f0a', dict(glowm=glow(c2, 5), cop='dorn', nieten=True)), 'souveraen': (enamel('#EEF3FA'), gold('#E3B04B'), '#2a4a78', dict(glowm=glow(c2, 4), rr=0.005))}[id]
        p = Hose('legs_stoffhose', q[2], None); beinplatten(p, q[0], q[1], **q[3]); guertel(p, '#2a1c14', q[1])
        if id in ('abgrund', 'kriegsherr'): lappen(p, cloth('#2a1f40' if id == 'abgrund' else '#6a1a10'), 0.15, -0.2, None, None, True)
        if id == 'ritter': lappen(p, cloth(c2), 0.12, 0.2, gold(), ('kreuz', gold(), 0.075))
    return p.o, -16, 4

# ---------------------------------------------------------------- Schuhe
class Schuh:
    def __init__(s, key, c1, c2=None, **kw):
        s.w = garment(key, c1, c2, 0, dyed=True, **kw); v = s.w.o.data.vertices
        for p in v: p.co.x += -0.035 if p.co.x > 0 else 0.035
        s.o = [s.w.o]; s.top = max(p.co.z for p in v); b = tree(s.w.o); s.shin, s.foot = {}, {}
        for sg in (1, -1):
            P = [p.co for p in v if p.co.x * sg > 0]; c = lambda z0, z1: Vector([sum(p[a] for p in P if z0 <= p.z <= z1) / max(1, sum(1 for p in P if z0 <= p.z <= z1)) for a in range(3)])
            lo, hi = c(0.10, 0.13), c(s.top - 0.05, s.top - 0.01); s.shin[sg] = Skin(b, (lo.x, lo.y, 0.1), (hi.x, hi.y, s.top), R=0.1, cap=0.095, front=(sg * 0.12, -1, 0), nt=30, nh=60); t = min(P, key=lambda p: p.y); s.foot[sg] = Skin(b, (lo.x, lo.y - 0.01, 0.035), (t.x, t.y + 0.012, 0.028), R=0.1, cap=0.085, front=(0, 0, 1), nt=24, nh=48)
def zehkappe(k, m, t=0.86, off=0.006):
    """Geschlossene Spitze des Eisenschuhs"""
    A = k.A + (k.B - k.A) * t; tip = k.B + k.ax * 0.012; n, h = 10, 40; V = [tuple(A.lerp(tip, math.sin(i / n * pi / 2)) + (k.at(t, rad(-112 + 224 * j / h), off) - A) * math.cos(i / n * pi / 2) ** 0.8) for i in range(n + 1) for j in range(h + 1)]; o = S.mesh(V, [(i * (h + 1) + j, i * (h + 1) + j + 1, (i + 1) * (h + 1) + j + 1, (i + 1) * (h + 1) + j) for i in range(n) for j in range(h)], m); S.mod(o, 'SOLIDIFY', thickness=0.003); return o
def eisenschuh(p, m, g, n=5, glowm=None, dorn=False, form=None):
    for sg in (1, -1):
        p.o.append(zehkappe(p.foot[sg], m)); p.o += lames(p.foot[sg], m, 0.12, 0.98, n, (-100, 100), 0.005, g, over=0.5, flare=0.0, nh=24) + shell(p.shin[sg], m, 0.12, 0.98, (-125, 125), 0.01, g, 0.004, relief=form or (lambda t, a: 0.007 * math.exp(-(a / 9) ** 2)), edges='tb') + lames(p.shin[sg], m, -0.02, 0.2, 2, (-95, 95), 0.012, g, flare=0.004, nh=24)
        if glowm: p.o += [tube([tuple(p.shin[sg].at(0.2 + 0.09 * i, rad(26 * e + 7 * (i % 2)), 0.016)) for i in range(9)], 0.0026, glowm, res=2) for e in (-1, 1)]
        if dorn:
            for t in (0.3, 0.55, 0.8): d = lathe([(0.012, 0), (0.009, 0.02), (0.003, 0.05), (0, 0.06)], g, 16); d.data.transform(Matrix.Translation(p.shin[sg].at(t, 0, 0.014)) @ Vector((0, -1, 0.7)).to_track_quat('Z', 'Y').to_matrix().to_4x4()); p.o.append(d)
def krempe(p, m, g=None, t0=0.8, t1=1.02, off=0.01): [p.o.extend(shell(p.shin[sg], m, t0, t1, (-180, 180), off, g, 0.0035, nt=8, nh=60, edges='tb', flare=0.012)) for sg in (1, -1)]
def riemen(p, c, ts, g=None): [p.o.extend(strap(p.shin[sg], hide(c), t, w=0.02, off=0.006, slope=0.04) + [box(0.022, 0.006, 0.024, g or gold(), 0.002, loc=p.shin[sg].at(t, 0, 0.012))]) for sg in (1, -1) for t in ts]
def feet(id, c1, c2):
    if id == 'hafen': p = Schuh('feet_kettenstiefel', '#7a4e2c'); krempe(p, hide(c2), None, 0.7, 1.0)
    elif id == 'kueste': p = Schuh('feet_seestiefel', '#2f3a4a'); riemen(p, '#6A4526', (0.35, 0.6), steel(c2))
    elif id == 'kette': p = Schuh('feet_seestiefel', '#5a4a30'); krempe(p, cloth(c2), None, 0.78, 1.02); riemen(p, '#3a2a1a', (0.3, 0.5), steel(c1))
    elif id == 'sturmleder': p = Schuh('feet_seestiefel', c1); [p.o.extend(fur(band(p.shin[sg], 0.62, 1.0, n=500, off=0.004, seed=6), pelt('#7a6248'), 1900, 0.034, 0.003, 4, 0.7, pelt('#b9a184'))) for sg in (1, -1)]; riemen(p, '#2a1c12', (0.25, 0.42), steel('#b8b0a0'))
    elif id == 'marine': p = Schuh('feet_seestiefel', '#16181f'); krempe(p, hide('#EDE8DA'), gold(c2), 0.78, 1.02)
    elif id == 'seekoenig': p = Schuh('feet_stulpen', c1, c2); krempe(p, cloth('#4a1018'), gold(c2), 0.76, 1.02, 0.014); [p.o.append(emblem('krone', gold(c2), on(p.shin[sg], 0.6, 0, 0.012), 0.045, 0.004)) for sg in (1, -1)]
    elif id == 'nebel': p = Schuh('feet_seestiefel', c1); [p.o.extend(strap(p.shin[sg], cloth('#6f8f80'), t, w=0.03, off=0.006, slope=0.05)) for sg in (1, -1) for t in (0.3, 0.44, 0.58, 0.72)]
    elif id == 'schatten': p = Schuh('feet_kettenstiefel', '#22242c'); riemen(p, '#101116', (0.35, 0.7), steel(c2))
    elif id == 'gezeiten': p = Schuh('feet_stulpen', c1, c2); krempe(p, M('#3aa7a8', 0, 0.35, 30, 0.2, 0.2, coat=0.5), gold(c2), 0.78, 1.02, 0.014); [p.o.extend([lump(0.0075, M('#f2ead8', 0, 0.12, 4, 0, 0, coat=1), 0, 1, 0, 3, loc=p.shin[sg].at(0.78, rad(a), 0.028)) for a in range(-160, 180, 20)] + [emblem('welle', gold(c2), on(p.shin[sg], 0.5, 0, 0.01), 0.05, 0.004)]) for sg in (1, -1)]
    elif id == 'seestiefel': p = Schuh('feet_seestiefel', '#3a3028'); riemen(p, '#241a14', (0.32,), steel('#b0a890'))
    elif id == 'kapitaensstiefel': p = Schuh('feet_stulpen', c1, '#D8A83E'); krempe(p, hide('#7a2a24'), gold(), 0.78, 1.02, 0.013)
    else:
        q = {'eisenwall': ('#4a4a50', steel(c1), steel('#6f7882', 0.36), {}), 'ritter': ('#5a2a22', steel(c1), gold(), {}), 'sturmkrone': ('#33405a', steel('#E8EDF4', 0.2), gold(c2), dict(form=lambda t, a: 0.003 * math.cos(rad(a) * 12) + 0.004)), 'himmel': ('#8a6a3a', enamel('#F2F0E8'), gold(c2), {}), 'abgrund': ('#1c1628', steel('#3a2f52', 0.24), steel('#6a5a8a', 0.3), dict(glowm=glow(c2, 5))), 'kriegsherr': ('#1c1818', steel('#2c2c34', 0.32), steel('#57525c', 0.35), dict(glowm=glow(c2, 5), dorn=True)), 'souveraen': ('#33507a', enamel('#EEF3FA'), gold('#E3B04B'), dict(glowm=glow(c2, 4))),
             'schuppen': ('#2a2e36', steel(c1, 0.3), gold(c2), {}), 'ronin': ('#1a1a20', lack(c1), gold(c2), {}), 'drache': ('#3a1416', M(c1, 0.55, 0.28, 30, 0.15, 0.8, coat=0.5), gold(c2), dict(dorn=True)), 'wyrm': ('#2a352e', M('#33493f', 0.45, 0.32, 30, 0.2, 0.8, coat=0.4), M('#cbb58a', 0, 0.45, 20, 0.3, 0.3), dict(dorn=True))}[id]
        p = Schuh('feet_seestiefel', q[0]); eisenschuh(p, q[1], q[2], **q[3])
        if id in ('schuppen', 'drache', 'wyrm'): [p.o.extend(scales(p.shin[sg], q[1], 0.2, 0.92, (-110, 110), 0.026, 0.034, 0.014, 0.8)) for sg in (1, -1)]
        if id in ('drache', 'wyrm'):
            for sg in (1, -1):
                for a in (-34, 0, 34): c = lathe([(0.011, 0), (0.009, 0.02), (0.004, 0.045), (0, 0.06)], q[2], 16); c.data.transform(Matrix.Translation(p.foot[sg].at(0.95, rad(a), -0.006)) @ Vector((-math.sin(rad(a)) * 0.6, -1, -0.25)).to_track_quat('Z', 'Y').to_matrix().to_4x4()); p.o.append(c)
    return p.o, -28, 14

# ---------------------------------------------------------------- Handschuhe
_hand = {}
def hand(sg):
    """Hand der Spielfigur als Handschuhform: Handgelenk im Ursprung, Finger nach oben, Handrücken zur Kamera"""
    ms, arm, new = S.load('public/assets/characters/hero495/body_male.glb'); o = S.join([S.bake(x) for x in ms]); b = {x.name: (arm.matrix_world @ x.head, arm.matrix_world @ x.tail) for x in arm.pose.bones}
    for x in new: bpy.data.objects.remove(x, do_unlink=True)
    side = 'L' if (b['J_Bip_L_Hand'][0].x > 0) == (sg > 0) else 'R'; wr = b[f'J_Bip_{side}_Hand'][0]; import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(sg * (abs(wr.x) - 0.075), 0, 0), plane_no=(sg, 0, 0), clear_inner=True); bm.normal_update() # gerader Schnitt am Unterarm
    for v in bm.verts: v.co += v.normal * 0.0018
    bm.to_mesh(o.data); bm.free(); R = Matrix(((0, -1, 0), (0, 0, -1), (1, 0, 0))).to_4x4() if sg > 0 else Matrix(((0, 1, 0), (0, 0, -1), (-1, 0, 0))).to_4x4(); T = R @ Matrix.Translation(-wr); o.data.transform(T)
    for a in list(o.data.attributes): 
        if a.name.startswith(('COLOR', 'Color')): o.data.attributes.remove(a)
    h = Wear(); h.o = o; h.T = T; m = T @ b[f'J_Bip_{side}_Middle1'][0]; h.mid = m; P = [v.co.copy() for v in o.data.vertices]; h.f = []
    def groups(z, dz=0.0035): # Finger in einer Scheibe: Lücken über 3 mm trennen
        q = sorted((p for p in P if abs(p.z - z) < dz), key=lambda p: p.x); g = []
        for p in q: (g[-1].append(p) if g and p.x - g[-1][-1].x < 0.0032 else g.append([p]))
        return [g_ for g_ in g if len(g_) > 5]
    top = max(p.z for p in P); base = next((z for z in [m.z + 0.004 * i for i in range(2, 16)] if len([g for g in groups(z)]) >= 4), m.z + 0.03); G = sorted(groups(base), key=lambda g: -len(g))[:5]
    for g in sorted(G, key=lambda g: g[0].x):
        c = sum(g, Vector()) / len(g); J = [(c, (max(p.x for p in g) - min(p.x for p in g)) / 2)]; z = base
        while z < top: # Mittellinie bis zur Fingerkuppe verfolgen
            z += 0.006; n = min(groups(z), key=lambda q: abs(sum(p.x for p in q) / len(q) - J[-1][0].x), default=None)
            if not n or abs(sum(p.x for p in n) / len(n) - J[-1][0].x) > 0.009: break
            J.append((sum(n, Vector()) / len(n), (max(p.x for p in n) - min(p.x for p in n)) / 2))
        if len(J) > 3: h.f.append(J)
    h.bvh = tree(o); return h
def fingerblech(h, m):
    o = []
    for J in h.f:
        n = len(J); seg = 3
        for s_ in range(seg):
            I = [min(n - 1, round((s_ + e) * (n - 1) / seg)) for e in (0.06, 0.5, 0.98)]; V = []
            for i in I:
                c, r = J[i]; r = max(r, 0.006) + 0.0016
                for k in range(11): a = rad(-88 + 17.6 * k); V.append((c.x + r * math.sin(a), c.y - r * 1.0 * math.cos(a) - 0.0008, c.z))
            q = S.mesh(V, [(i * 11 + k, i * 11 + k + 1, (i + 1) * 11 + k + 1, (i + 1) * 11 + k) for i in range(2) for k in range(10)], m); S.mod(q, 'SOLIDIFY', thickness=0.0016); o.append(q)
    return o
def handschuh(c, c2, leather=None, cuff=None, plates=None, rim=None, knuckle=None, stulpe=None, claws=None, glowm=None, rings=None, wrap=None):
    out = []
    for sg in (1, -1):
        h = hand(sg); h.o.data.materials.clear(); h.o.data.materials.append(leather or hide(c)); o = [h.o]; mid = h.mid; bk = Skin(h.bvh, (0, 0, -0.005), (mid.x, mid.y, mid.z), R=0.07, cap=0.062, nt=20, nh=40, it=3)
        if stulpe:
            ms, arm, new = S.load(W + 'hands_stulpen_male.glb'); g = S.join([S.bake(x) for x in ms]); [bpy.data.objects.remove(x, do_unlink=True) for x in new]; import bmesh; bm = bmesh.new(); bm.from_mesh(g.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.x * sg < 0], context='VERTS'); bm.to_mesh(g.data); bm.free(); g.data.transform(h.T)
            g.data.materials.clear(); g.data.materials.append(S.mapped(dye(W + 'hands_stulpen', stulpe[0], stulpe[1]), f'{S.ROOT}{W}hands_stulpen_nrm.webp', f'{S.ROOT}{W}hands_stulpen_orm.webp')); o.append(g)
        if cuff: # Stulpe aus Blech oder Leder
            p = lathe([(0.043, 0.012), (0.041, 0.0), (0.045, -0.03), (0.052, -0.075), (0.064, -0.115), (0.066, -0.122)], cuff, 56, s=(1, 0.8, 1)); S.mod(p, 'SOLIDIFY', thickness=0.003); o += [p, torus(0.066, 0.004, rim, 56, 8, loc=(0, 0, -0.122), s=(1, 0.8, 1)), torus(0.0425, 0.003, rim, 48, 8, loc=(0, 0, 0.004), s=(1, 0.8, 1))]
            o += [lathe([(0.005, 0), (0.0035, 0.003), (0, 0.004)], rim, 12, rot=(pi / 2, 0, 0), loc=(0.055 * math.sin(a), -0.055 * 0.8 * math.cos(a) - 0.004, -0.09)) for a in (-0.9, -0.45, 0, 0.45, 0.9)]
        if plates:
            o += lames(bk, plates, 0.05, 0.98, 4, (-88, 88), 0.0035, rim, over=0.45, flare=0.0015, nh=20)
            o += fingerblech(h, plates)
        four = sorted(h.f, key=lambda J: -J[0][0].z)[:4] if len(h.f) > 4 else h.f
        if knuckle: o += [lathe([(0.0095, 0), (0.008, 0.005), (0.003, 0.011 if knuckle[1] < 2 else 0.028), (0, 0.012 if knuckle[1] < 2 else 0.034)], knuckle[0], 14, rot=(pi / 2, 0, 0), loc=(J[0][0].x, J[0][0].y - J[0][1] * 0.9, J[0][0].z - 0.008)) for J in four]
        if claws:
            for J in h.f: c, r = J[-1]; d = (J[-1][0] - J[-3][0]).normalized(); q = lathe([(0.0078, -0.008), (0.0076, 0.002), (0.004, 0.024), (0, 0.038)], claws, 14); q.data.transform(Matrix.Translation(c) @ (d + Vector((0, -0.25, 0))).to_track_quat('Z', 'Y').to_matrix().to_4x4()); o.append(q)
        if glowm: o += [tube([tuple(bk.at(0.02 + 0.12 * i, rad(24 * e + 8 * (i % 2)), 0.009)) for i in range(9)], 0.0018, glowm, res=2) for e in (-1, 0, 1)]
        if rings: o += [torus(J[2][1] + 0.0012, 0.0024, rings[0], 24, 8, loc=J[2][0]) for J in four[1:3]] + [place(lump(0.0085, M(rings[1], 0, 0.08, 6, 0, 0.1, emit=0.8, coat=0.8), 0, 1, 0, 3), loc=bk.at(0.45, 0, 0.004)), torus(0.0105, 0.0022, rings[0], 24, 8, loc=bk.at(0.45, 0, 0.003), rot=(pi / 2, 0, 0))]
        if wrap: o += [x for t in (0.1, 0.32, 0.54, 0.76) for x in strap(bk, wrap, t, w=0.018, off=0.002, thick=0.002, slope=0.05)]
        for x in o: x.data.transform(Matrix.Translation((sg * 0.062, 0.03 if sg < 0 else -0.02, 0)) @ Matrix.Rotation(rad(sg * 13), 4, 'Y')); 
        out += o
    return out, 0, 4
def hands(id, c1, c2):
    if id == 'hafen': return handschuh('#8a6238', c2, stulpe=('#7a5230', c2))
    if id == 'kueste': return handschuh('#3f4a5a', c2, stulpe=('#6A4526', c2), wrap=hide('#6A4526'))
    if id == 'kette': return handschuh('#5a4a34', c2, leather=M('#79838a', 0.9, 0.35, 160, 1.0, 0.6), stulpe=('#3f5a3a', c2))
    if id == 'sturmleder':
        r = handschuh(c1, c2, stulpe=(c1, c2), knuckle=(steel('#b8b0a0'), 1)); return r
    if id == 'marine': return handschuh('#F1ECDD', c2, leather=cloth('#F1ECDD'), cuff=cloth('#1B3A6B'), rim=gold(c2))
    if id == 'seekoenig': return handschuh(c1, c2, leather=hide(c1), cuff=gold(c2), rim=gold('#F0D080'), rings=(gold(c2), '#2f8fd0'))
    if id == 'nebel': return handschuh('#4a5a4a', c2, leather=hide('#46584c'), wrap=cloth('#7f9f8f'), stulpe=('#3a4a40', c2))
    if id == 'schatten': return handschuh(c1, c2, leather=hide('#24262e'), wrap=hide('#101116'), stulpe=('#1c1e26', c2), knuckle=(steel(c2), 1))
    if id == 'gezeiten': return handschuh(c1, c2, leather=M('#2a8a96', 0, 0.35, 40, 0.3, 0.2, coat=0.5), cuff=M('#8fd0c8', 0.2, 0.15, 20, 0.05, 0.3, coat=0.9), rim=gold(c2), rings=(gold(c2), '#39c8d8'))
    q = {'eisenwall': (steel(c1), steel('#6f7882', 0.36), '#3a2a22', dict(knuckle=(steel('#dfe6ec', 0.2), 1))), 'ritter': (steel(c1), gold(), '#5a2a22', {}), 'sturmkrone': (steel('#E8EDF4', 0.2), gold(c2), '#33405a', dict(rings=(gold(c2), '#4aa8ff'))), 'himmel': (enamel('#F2F0E8'), gold(c2), '#8a6a3a', dict(rings=(gold(c2), '#ffd76a'))), 'abgrund': (steel('#3a2f52', 0.24), steel('#6a5a8a', 0.3), '#1c1628', dict(glowm=glow(c2, 5))), 'kriegsherr': (steel('#2c2c34', 0.32), steel('#57525c', 0.35), '#1c1818', dict(glowm=glow(c2, 5), knuckle=(steel('#57525c', 0.3), 2), claws=steel('#57525c', 0.3))), 'souveraen': (enamel('#EEF3FA'), gold('#E3B04B'), '#33507a', dict(glowm=glow(c2, 4))),
         'schuppen': (steel(c1, 0.3), gold(c2), '#2a2e36', {}), 'ronin': (lack(c1), gold(c2), '#1a1a20', dict(wrap=cloth('#d8c08a'))), 'drache': (M(c1, 0.55, 0.28, 30, 0.15, 0.8, coat=0.5), gold(c2), '#3a1416', dict(claws=gold(c2))), 'wyrm': (M('#33493f', 0.45, 0.32, 30, 0.2, 0.8, coat=0.4), M('#cbb58a', 0, 0.45, 20, 0.3, 0.3), '#2a352e', dict(claws=M('#cbb58a', 0, 0.45, 20, 0.3, 0.3)))}[id]
    return handschuh(q[2], c2, plates=q[0], cuff=q[0], rim=q[1], **q[3])

# ---------------------------------------------------------------- Umhänge (Rückansicht)
def painted(name, rgb, orm=None, hgt=None, emit=0.0, metal=None):
    """Bemaltes Tuch: Farbe, ORM (G Rauheit, B Metall) und Höhe als eigene Karten"""
    m, nt, p = S.tree('gemalt'); N, K = nt.nodes, nt.links
    def img(key, a, data):
        t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(save(f'{name}_{key}', a)); t.extension = 'EXTEND'
        if data: t.image.colorspace_settings.name = 'Non-Color'
        return t.outputs[0]
    c = img('c', rgb, False); K.new(c, p.inputs['Base Color'])
    if orm is not None: q = N.new('ShaderNodeSeparateColor'); K.new(img('o', orm, True), q.inputs[0]); K.new(q.outputs[1], p.inputs['Roughness']); K.new(q.outputs[2], p.inputs['Metallic'])
    if hgt is not None: b = N.new('ShaderNodeBump'); b.inputs['Strength'].default_value = 0.8; b.inputs['Distance'].default_value = 0.006; K.new(img('h', np.repeat(hgt[..., None], 3, -1), True), b.inputs['Height']); K.new(b.outputs[0], p.inputs['Normal'])
    if emit: K.new(c, p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = emit
    return m
def blur2(a, n):
    for _ in range(n): p = np.pad(a, 1, mode='edge'); a = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4
    return a
def wolke(r, n, c):
    """Weiches Rauschen: grobes Raster, mit Kosinus dazwischen gerechnet"""
    g = r.random((c + 1, c + 1)); t = np.linspace(0, c - 1e-6, n); i = t.astype(int); f = (1 - np.cos((t - i) * pi)) / 2; a = g[i][:, i]; b = g[i][:, i + 1]; q = g[i + 1][:, i]; d = g[i + 1][:, i + 1]; return (a * (1 - f) + b * f) * (1 - f[:, None]) + (q * (1 - f) + d * f) * f[:, None]
def tuch(name, c1, c2, emb=None, esize=0.34, ey=0.6, saum=True, art=None, gemetall=True, ec=None, stripes=None):
    """Tuch 1024 × 1024: u = Breite, v = Höhe (0 unten). Webung, Verlauf, Goldsaum, eingesticktes Wappen, Musterart"""
    n = 1024; v, u = np.mgrid[0:n, 0:n] / n; r = np.random.default_rng(5); ns = blur2(r.random((n, n)), 2); big = np.repeat(np.repeat(blur2(r.random((32, 32)), 2), 32, 0), 32, 1); big = blur2(big, 14); ww = 0.5 + 0.5 * np.sin(u * n * 0.9) * np.sin(v * n * 0.9)
    A, B = np.array(S.lin(c1)), np.array(S.lin(c2)); f = (0.82 + 0.16 * ww + 0.5 * (ns - 0.5) + 0.9 * (big - 0.5)) * (0.72 + 0.4 * v); rgb = A * f[..., None]; ro = 0.82 + 0.1 * (ns - 0.5); mt = np.zeros((n, n)); h = 0.4 + 0.05 * ww + 0.06 * (ns - 0.5); g = np.zeros((n, n))
    if art == 'schuppen':
        R, s = 26, 1.0; vv = v * R; row = np.floor(vv); uu = u * R * 1.6 + 0.5 * (row % 2); du, dv = (uu % 1) - 0.5, vv % 1; d = np.hypot(du * 1.0, (1 - dv) * 0.0 + dv * 0.9); e = np.clip(1.15 - np.hypot(du * 1.7, dv * 0.95), 0, 1); rgb = rgb * (0.45 + 0.9 * e)[..., None]; h = 0.2 + 0.7 * e; ro = ro * 0 + 0.42; mt = mt + 0.35
    if art == 'brokat':
        q = np.sin((u * 9) * 2 * pi) * np.sin((v * 13 + 0.5 * np.floor(u * 9 * 2)) * 2 * pi); o = np.clip((np.abs(q) - 0.55) * 8, 0, 1) * np.clip((0.96 - np.abs(q)) * 12, 0, 1); g = np.maximum(g, o * 0.3 * (1 if not emb else np.clip((np.hypot((u - 0.5) / 0.30, (v - ey) / 0.24) - 0.9) * 6, 0, 1)))
    if art == 'wellen':
        q = np.sin(u * 2 * pi * 8 + 1.2 * np.sin(v * 2 * pi * 5)) * 0.05 + (v * 9) % 1; o = np.clip(1 - np.abs(q - 0.5) * 9, 0, 1) * np.clip(0.75 - v, 0, 1); rgb = rgb * (1 - 0.8 * o[..., None]) + np.array(S.lin('#8fe0d8')) * (0.8 * o)[..., None]; h = h + 0.15 * o; rgb = rgb * (0.7 + 0.5 * (1 - v))[..., None]; ro = ro * 0.7
    if art == 'sterne':
        neb = sum(k * wolke(r, n, c) for k, c in ((0.55, 5), (0.3, 11), (0.15, 26))); neb = np.clip((neb - 0.42) * 3.2, 0, 1); rgb = np.array(S.lin('#0c0a22')) * 1.0 + np.array(S.lin('#4a34b8')) * (neb * 0.9)[..., None] + np.array(S.lin('#d070d8')) * (neb ** 3 * 0.5)[..., None]; st = (r.random((n, n)) > 0.9992).astype(float); st2 = (r.random((n, n)) > 0.99985).astype(float); star = np.clip(blur2(st, 2) * 9 + blur2(st2, 9) * 110, 0, 1.6); rgb = rgb + star[..., None] * np.array([1, 0.96, 0.86]); 
    if art == 'blitz':
        q = np.zeros((n, n)); rr = random.Random(9)
        for _ in range(9):
            x, y = rr.uniform(0.08, 0.92), 0.02
            while y < rr.uniform(0.35, 0.7): x2 = x + rr.uniform(-0.05, 0.05); y2 = y + rr.uniform(0.02, 0.06); k = np.linspace(0, 1, 60); q[np.clip(((y + (y2 - y) * k) * n).astype(int), 0, n - 1), np.clip(((x + (x2 - x) * k) * n).astype(int), 0, n - 1)] = 1; x, y = x2, y2
        q = np.clip(blur2(q, 2) * 5 + blur2(q, 14) * 4, 0, 1.4); rgb = rgb + np.array(S.lin(c2)) * (q * 1.1)[..., None]
    if stripes: o = (np.abs(u - 0.5) < stripes[0]).astype(float); o = blur2(o, 2); rgb = rgb * (1 - o[..., None]) + np.array(S.lin(stripes[1])) * (f * o)[..., None]
    if saum:
        b = 0.045; q = np.minimum.reduce([u / 1.0, 1 - u, v * 1.4]); line = ((q < b) & (q > b * 0.12)).astype(float); inner = ((q > b * 1.35) & (q < b * 1.6)).astype(float); braid = 0.75 + 0.25 * np.sin((u + v) * n * 0.28); g = np.maximum(g, np.maximum(line * braid, inner))
    if emb:
        k = int(esize * n); a = mask(emb); idx = (np.arange(k) * 256 / k).astype(int); a = a[idx][:, idx][::-1]; asp = 1.18; kw = int(k * asp); a = a[:, (np.arange(kw) * k / kw).astype(int)]; y0, x0 = int(ey * n - k / 2), n // 2 - kw // 2; E = np.zeros((n, n)); E[y0:y0 + k, x0:x0 + kw] = a; E = np.clip(blur2(E, 2), 0, 1); th = 0.82 + 0.18 * np.sin((u * 0.6 + v) * n * 0.55); ecol = np.array(S.lin(ec or c2)); rgb = rgb * (1 - E[..., None]) + ecol * (E * th)[..., None]; h = h + 0.35 * blur2(E, 3); mt = np.maximum(mt, E * (0.85 if gemetall and not ec else 0)); ro = ro * (1 - E) + 0.4 * E
    rgb = rgb * (1 - g[..., None]) + B * g[..., None]; mt = np.maximum(mt, g * (0.9 if gemetall else 0)); ro = ro * (1 - g) + 0.36 * g; h = h + 0.3 * g
    return painted(name, tosrgb(np.clip(rgb, 0, 1)), np.dstack([np.ones((n, n)), np.clip(ro, 0.05, 1), mt]), np.clip(h, 0, 1), 0.7 if art == 'sterne' else 0.0)
def umhang(m, futter, laenge=1.18, falten=9, breite=0.33, tief=0.2, torn=0.0, seed=1, spread=158, wehen=0.0):
    """Tuch von den Schultern: Rücken zur Kamera, Falten wachsen nach unten; torn = zerfetzter Saum"""
    nt, nh = 90, 220; q = random.Random(seed); V, uv = [], []; ph = [q.uniform(0, 6.28) for _ in range(4)]
    for i in range(nt + 1):
        for j in range(nh + 1):
            s = j / nh; a = rad((s * 2 - 1) * spread); L = laenge * (1 - torn * (0.5 + 0.5 * noise.noise(Vector((s * 13, seed, 0)))) * (0.6 + 0.8 * abs(noise.noise(Vector((s * 47, seed, 3)))))) if torn else laenge; t = i / nt; d = t * L; sh = min(1, d / 0.15); sh = math.sin(sh * pi / 2) ** 0.8
            rx = 0.075 + (0.225 - 0.075) * sh + (breite - 0.225) * max(0, d - 0.15) / (laenge - 0.15); ry = 0.07 + (0.13 - 0.07) * sh + (tief - 0.13) * max(0, d - 0.15) / (laenge - 0.15); z = 1.52 - (0.115 * (1 - math.cos(min(1, d / 0.15) * pi / 2)) if d < 0.15 else 0.115 + (d - 0.15)); A = 0.036 * max(0, (d - 0.12) / laenge) ** 0.75
            w = A * (math.sin(a * falten + ph[0] + 0.5 * math.sin(d * 3 + ph[1])) + 0.45 * math.sin(a * falten * 1.9 + ph[2])) + 0.02 * d * noise.noise(Vector((a * 1.4, d * 1.6, seed))); 
            V.append((-(rx + w) * math.sin(a) + wehen * d * d * 0.5, 0.05 - (ry + w) * math.cos(a) - wehen * 0.12 * d * d, z)); uv.append((s, 1 - t))
    F = [(i * (nh + 1) + j, i * (nh + 1) + j + 1, (i + 1) * (nh + 1) + j + 1, (i + 1) * (nh + 1) + j) for i in range(nt) for j in range(nh)]; o = S.mesh(V, F, m); l = o.data.uv_layers.new(name='UV'); l.data.foreach_set('uv', [x for p in o.data.polygons for vi in p.vertices for x in uv[vi]]); o.data.materials.append(futter); S.mod(o, 'SOLIDIFY', thickness=0.006, offset=0, material_offset=1)
    u = Wear(); u.o = [o]; u.grid = lambda t, a: Vector(V[min(nt, max(0, round(t * nt))) * (nh + 1) + min(nh, max(0, round((a / spread + 1) / 2 * nh)))]); return u
def kragenring(u, t0, t1, n=900, seed=4): q = random.Random(seed); P = []; [P.append((lambda p: (p, (p - Vector((0, 0.05, p.z - 0.05))).normalized()))(u.grid(q.uniform(t0, t1), q.uniform(-150, 150)))) for _ in range(n)]; return P
def hochkragen(u, m, g=None, h=0.1, r=0.012):
    n = 60; V = []
    for i in range(n + 1): a = rad(-140 + 280 * i / n); k = math.cos(a / 2) ** 0.6; V += [(-(0.082 + e * 0.05) * math.sin(a), 0.05 - (0.075 + e * 0.045) * math.cos(a), 1.505 + e * h * (0.35 + 0.65 * k)) for e in (0, 0.5, 1)]
    o = S.mesh(V, [(i * 3 + j, (i + 1) * 3 + j, (i + 1) * 3 + j + 1, i * 3 + j + 1) for i in range(n) for j in range(2)], m); S.mod(o, 'SOLIDIFY', thickness=0.006); u.o.append(o)
    if g: u.o.append(tube([V[i * 3 + 2] for i in range(0, n + 1, 2)], 0.0045, g, res=3))
def spangen(u, m, stone=None, r=0.032):
    for sg in (1, -1): p = u.grid(0.1, sg * 72); d = Vector((p.x, p.y - 0.05, 0.12)).normalized(); e = [lathe([(0, 0), (r, 0), (r, r * 0.2), (r * 0.8, r * 0.34), (r * 0.5, r * 0.26), (0, r * 0.5)], m, 32)] + ([lump(r * 0.42, M(stone, 0, 0.08, 6, 0, 0.1, emit=0.9, coat=0.8), 0, 1, 0, 3, loc=(0, 0, r * 0.4))] if stone else []); [x.data.transform(Matrix.Translation(p + d * 0.004) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()) for x in e]; u.o += e
    u.o += chain([tuple(u.grid(0.1 + 0.055 * (1 - (x / 72) ** 2), x) + Vector((0, -0.012, 0))) for x in range(-72, 73, 4)], m, 0.014, 0.0036)
def kapuze(u, m, m2=None):
    """Zurückgeschlagene Kapuze: Tuchwulst um den Hals mit hängendem Zipfel"""
    n, k = 72, 22; V = []
    for i in range(n + 1):
        a = rad(-150 + 300 * i / n); b = math.cos(a / 2) ** 2
        for j in range(k + 1): e = 2 * pi * j / k; r = 0.034 + 0.05 * b; dz = 0.075 * b; w = 1 + 0.10 * math.sin(a * 9 + e) + 0.12 * noise.noise(Vector((a * 2, math.sin(e), math.cos(e)))); V.append((-(0.085 + 0.045 * b + r * w * math.cos(e) * 0.8) * math.sin(a), 0.05 - (0.08 + 0.05 * b + r * w * math.cos(e) * 0.8) * math.cos(a), 1.5 - dz * 0.6 + r * w * math.sin(e) * (1 + 0.6 * b)))
    u.o.append(S.mesh(V, [(i * (k + 1) + j, (i + 1) * (k + 1) + j, (i + 1) * (k + 1) + j + 1, i * (k + 1) + j + 1) for i in range(n) for j in range(k)], m))
def cloak(id, c1, c2):
    T = lambda **k: tuch('u_' + id, c1, c2, **k); g = gold(c2); fu = lambda c: cloth(c)
    if id == 'kette': u = umhang(tuch('u_kette', c2, '#8A6A3A', None, art=None, gemetall=False), fu('#5a4a30'), 1.02, 8); kapuze(u, cloth(c2)); spangen(u, steel('#a8a090'), None, 0.026)
    elif id == 'sturmleder': u = umhang(tuch('u_sturmleder', c1, '#3a2618', 'wolf', 0.3, 0.55, saum=False, ec='#c8b088'), fu('#3a2a1e'), 1.0, 7, torn=0.12); u.o += fur(kragenring(u, 0.0, 0.24, 1600), pelt('#7a6248'), 7600, 0.075, 0.0048, 2, 0.9, pelt('#b9a184'))
    elif id == 'marine': u = umhang(T(emb='anker', esize=0.32), fu('#EDE6D2'), 1.12, 9); hochkragen(u, cloth(c1), g); spangen(u, g)
    elif id == 'eisenwall': u = umhang(tuch('u_eisenwall', '#8f1f1c', '#9aa4ae', 'schild', 0.34), fu('#4a4e56'), 1.08, 7); spangen(u, steel('#a8b2bc'), None, 0.04)
    elif id == 'seekoenig': u = umhang(T(emb='krone', esize=0.28, art='brokat'), fu(c2), 1.3, 10, 0.4, 0.27); hochkragen(u, cloth(c1), g, 0.14); spangen(u, g, '#2f8fd0')
    elif id == 'schuppen': u = umhang(tuch('u_schuppen', '#1f2a38', c2, 'mond', 0.36, 0.6, stripes=(0.2, '#7a1f22')), fu('#1c222c'), 1.05, 5, 0.27, 0.16); spangen(u, g)
    elif id == 'nebel': u = umhang(tuch('u_nebel', c1, c2, None, saum=False, art=None), fu('#243a35'), 1.12, 9, torn=0.2, wehen=0.1); kapuze(u, cloth('#38564e')); u.o += [x for x in fur(kragenring(u, 0.1, 0.2, 500), pelt('#4f6f4a'), 1400, 0.02, 0.003, 2, 0.4, pelt('#7f9f68'))]
    elif id == 'drache': u = umhang(tuch('u_drache', '#5a1f22', c2, 'drache', 0.34, 0.55, art='schuppen', saum=False), hide('#7a2a18'), 1.1, 6, torn=0.1); spangen(u, g, '#ff6a24', 0.036); u.o += [(lambda p, d: (lambda e: (e.data.transform(Matrix.Translation(p) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()), e)[1])(lathe([(0.013, 0), (0.01, 0.03), (0.004, 0.065), (0, 0.08)], g, 16)))(u.grid(0.12, a), Vector((-math.sin(rad(a)) * 0.8, -math.cos(rad(a)) * 0.8, 0.75)).normalized()) for a in (-100, -72, -44, 44, 72, 100)]
    elif id == 'sturmkrone': u = umhang(tuch('u_sturmkrone', '#DCE4F0', c2, 'krone', 0.32), fu('#3a5a9a'), 1.24, 9, 0.37, 0.24, wehen=0.12); hochkragen(u, cloth('#DCE4F0'), g, 0.12); spangen(u, g, '#4aa8ff')
    elif id == 'abgrund': u = umhang(tuch('u_abgrund', '#1c1430', c2, None, saum=False, art='blitz', gemetall=False), fu('#5a34a0'), 1.2, 8, torn=0.16); hochkragen(u, cloth('#1c1430'), steel('#6a5a8a'), 0.13); q = random.Random(3); u.o += [(lambda p, d, i: (lambda e: (e.data.transform(Matrix.Translation(p) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()), e)[1])(shard(q.uniform(0.06, 0.13), 0.015, M(c2, 0, 0.12, 8, 0, 0.3, emit=0.9, coat=0.5), 6, i)))(u.grid(0.11, a), Vector((-math.sin(rad(a)), -math.cos(rad(a)) * 0.5, 0.9)).normalized(), i) for i, a in enumerate((-96, -84, -72, -60, 60, 72, 84, 96))]
    elif id == 'ritter': u = umhang(tuch('u_ritter', '#EDEBE4', '#B8282A', 'kreuz', 0.44, 0.56, gemetall=False), fu('#B8282A'), 1.08, 7); spangen(u, gold(), None)
    elif id == 'schatten': u = umhang(tuch('u_schatten', '#23262f', c2, None, saum=False), fu('#14161c'), 0.92, 9, torn=0.12); kapuze(u, cloth('#2c303b')); u.o += [emblem('mond', steel(c2), lambda a, b: (u.grid(0.36, 0) + Vector((a, -0.012, b)), Vector((0, -1, 0))), 0.1)]
    elif id == 'wyrm': u = umhang(tuch('u_wyrm', '#3a4a3a', c2, None, art='schuppen', saum=False), hide('#8a4a1c'), 1.08, 6, torn=0.18); bone = M('#cbb58a', 0, 0.45, 20, 0.3, 0.3); u.o += [(lambda p, d, l: (lambda e: (e.data.transform(Matrix.Translation(p) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()), e)[1])(lathe([(0.013, 0), (0.011, l * 0.4), (0.005, l * 0.8), (0, l)], bone, 16)))(u.grid(t, a), Vector((-math.sin(rad(a)) * 0.7, -0.9, 0.55)).normalized(), l) for t, a, l in [(0.12, 0, 0.1), (0.2, 0, 0.09), (0.28, 0, 0.08), (0.36, 0, 0.07), (0.1, 70, 0.1), (0.1, -70, 0.1), (0.1, 90, 0.08), (0.1, -90, 0.08)]]
    elif id == 'gezeiten': u = umhang(T(art='wellen'), fu('#EAD8A0'), 1.34, 11, 0.42, 0.28, wehen=0.14); spangen(u, g, '#39c8d8'); u.o += [lump(0.011, M('#f2ead8', 0, 0.12, 4, 0, 0, coat=1), 0, 1, 0, 3, loc=u.grid(0.065, a) + Vector((0, -0.006, 0.006))) for a in range(-140, 141, 8)]
    elif id == 'himmel': u = umhang(tuch('u_himmel', '#F2F0E8', c2, 'fluegel', 0.5, 0.58), fu('#d9b65a'), 1.24, 9, 0.37, 0.24); hochkragen(u, cloth('#F2F0E8'), g, 0.11); spangen(u, g, '#ffd76a')
    elif id == 'boss_england': u = umhang(T(emb='georg', esize=0.32, ec='#A3162A'), fu('#A3162A'), 1.2, 9); hochkragen(u, cloth(c1), g, 0.13); spangen(u, g)
    elif id == 'boss_niederlande': u = umhang(tuch('u_boss_niederlande', '#D96A18', '#E8C060', 'rad', 0.34), fu(c2), 1.05, 8); u.o += fur(kragenring(u, 0.0, 0.1, 700), pelt('#3a2a22'), 3000, 0.045, 0.004, 2, 0.8); spangen(u, gold('#E8C060'))
    elif id == 'boss_deutschland': u = umhang(tuch('u_boss_deutschland', '#1c1d22', c2, 'adler', 0.42, 0.58), fu('#7a1418'), 1.2, 8); spangen(u, g, None, 0.038); u.o += fur(kragenring(u, 0.0, 0.09, 700), pelt('#2a2622'), 2800, 0.045, 0.004, 2, 0.8)
    elif id == 'boss_frankreich': u = umhang(T(emb='lilie', esize=0.36), fu('#F1ECDD'), 1.26, 10, 0.38, 0.25); u.o += fur(kragenring(u, 0.0, 0.12, 900), pelt('#f4efe4'), 4200, 0.04, 0.004, 2, 0.8, pelt('#ded6c6')); spangen(u, g)
    elif id == 'boss_kurogane': u = umhang(tuch('u_boss_kurogane', '#17171c', '#B01818', 'maske', 0.4, 0.56, gemetall=False), fu('#7a1014'), 1.16, 8, torn=0.14); spangen(u, gold('#C9A13B'), '#ff2a20')
    elif id == 'boss_marine': u = umhang(tuch('u_boss_marine', '#EEF1F4', '#E3B04B', 'anker', 0.36, ec='#1B3A6B'), fu('#1B3A6B'), 1.22, 9); hochkragen(u, cloth('#1B3A6B'), gold(), 0.12); spangen(u, gold())
    elif id == 'kaiser_regalia':
        u = umhang(T(emb='krone', esize=0.3, art='brokat'), fu('#f4efe4'), 1.36, 11, 0.43, 0.29); u.o += fur(kragenring(u, 0.0, 0.26, 2200), pelt('#f6f1e6'), 9000, 0.042, 0.0044, 2, 0.95, pelt('#e2dacb')); q = random.Random(2)
        u.o += fur([(p, d) for p, d in kragenring(u, 0.05, 0.25, 26, 8) for _ in range(20)], pelt('#1a1716'), 620, 0.05, 0.0045, 5, 1.2); u.o += fur([(u.grid(q.uniform(0.965, 1.0), q.uniform(-150, 150)), Vector((0, -1, 0))) for _ in range(900)], pelt('#f6f1e6'), 4200, 0.034, 0.0042, 6, 0.6, pelt('#e2dacb')); spangen(u, g, '#d0203a')
    elif id == 'kriegsherr': u = umhang(tuch('u_kriegsherr', '#5a1410', c2, 'rune', 0.4, 0.58, saum=False, gemetall=False, ec=c2), fu('#1c1818'), 1.2, 7, 0.36, 0.2, torn=0.36, seed=3, wehen=0.2); spangen(u, steel('#57525c', 0.3), c2, 0.042); dorn = steel('#57525c', 0.3); u.o += [(lambda p, d: (lambda e: (e.data.transform(Matrix.Translation(p) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()), e)[1])(lathe([(0.016, 0), (0.012, 0.04), (0.005, 0.09), (0, 0.11)], dorn, 16)))(u.grid(0.11, a), Vector((-math.sin(rad(a)) * 0.9, -0.3, 0.8)).normalized()) for a in (-104, -84, 84, 104)]
    elif id == 'souveraen': u = umhang(tuch('u_souveraen', '#24406e', c2, None, saum=True, art='blitz', gemetall=False), fu('#EEF3FA'), 1.3, 10, 0.4, 0.26, wehen=0.18); hochkragen(u, cloth('#EEF3FA'), gold(), 0.14); spangen(u, gold(), c2)
    elif id == 'kosmos': u = umhang(tuch('u_kosmos', c1, c2, None, art='sterne'), glow('#3a2a90', 0.35), 1.34, 10, 0.42, 0.28, wehen=0.2); hochkragen(u, M('#1a1440', 0, 0.5, 40, 0.2, 0.1), gold('#d8c8ff'), 0.13); spangen(u, gold('#d8c8ff'), c2)
    return u.o, 0, 6

# ---------------------------------------------------------------- Schultern, Kopfbedeckungen, Einzelteile
def gear6(name, c1, c2, keep=0.4):
    ms, arm, new = S.load(f'{G6}gear_{name}.glb'); o = S.join([S.bake(x) for x in ms]); [bpy.data.objects.remove(x, do_unlink=True) for x in new]; t = f'{G6}gear_{name}'; o.data.materials.clear(); o.data.materials.append(S.mapped(dye(t, c1, c2, keep=keep) if c1 else f'{S.ROOT}{t}_col.webp', f'{S.ROOT}{t}_nrm.webp', f'{S.ROOT}{t}_orm.webp')); return o
def rollen(glb, mats, half=False):
    ms, arm, new = S.load(glb); o = S.join([S.bake(x) for x in ms]); [bpy.data.objects.remove(x, do_unlink=True) for x in new]
    for i, m in enumerate(o.data.materials): o.data.materials[i] = mats.get((m.name if m else 'main').split('.')[0], mats['main'])
    if half: import bmesh; bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.x < 0.02], context='VERTS'); bm.to_mesh(o.data); bm.free()
    return o
def schulterstueck(m, g, n=5, r=0.085, emb=None, fr=None):
    """Schulterklappe mit Schienen: gewölbte Kappe und überlappende Bleche"""
    o = []
    for i in range(n): a0 = 0.18 + 1.25 * i / n; V = []; nu, nv = 36, 10; R = r * (1 + 0.05 * i); [V.append((R * 1.25 * math.sin(a) * math.sin(b), -R * math.sin(a) * math.cos(b) * 1.02, R * math.cos(a) * 1.0 - 0.012 * i)) for a in [(0.0 if i == 0 else a0 - 0.1) + (a0 + 1.25 / n * 1.15 - (0.0 if i == 0 else a0 - 0.1)) * k / nv for k in range(nv + 1)] for b in [-1.95 + 3.9 * j / nu for j in range(nu + 1)]]; q = S.mesh(V, [(k * (nu + 1) + j, k * (nu + 1) + j + 1, (k + 1) * (nu + 1) + j + 1, (k + 1) * (nu + 1) + j) for k in range(nv) for j in range(nu)], m); S.mod(q, 'SOLIDIFY', thickness=0.004); o += [q, tube([V[nv * (nu + 1) + j] for j in range(0, nu + 1, 3)], 0.0032, g, res=3)]
    if emb: o.append(emblem(emb, g, lambda u, v: (lambda d: (Vector((0, 0, 0)) + Vector((d.x * r * 1.25, d.y * r * 1.02, d.z * r)) * 1.03, d))(Vector((u / r, -1.05, 0.95 + v / r)).normalized()), r * 0.9, 0.005))
    return o
def fransen(m, r=0.085, n=26, l=0.075, z=-0.045): return [tube([(r * 1.3 * math.sin(b), -r * 1.08 * math.cos(b), z), (r * 1.36 * math.sin(b), -r * 1.14 * math.cos(b), z - l * 0.5), (r * 1.33 * math.sin(b), -r * 1.12 * math.cos(b), z - l)], 0.0052, m, res=3) for b in [-1.75 + 3.5 * i / n for i in range(n + 1)]]
def fluegelschulter(m, g, tip=None, n=6, glowm=None):
    o = schulterstueck(m, g, 3)
    for i in range(n):
        a = rad(18 + 21 * i); L = 0.26 - 0.022 * i; V = []; nu, nv = 14, 6; d = Vector((math.cos(a) * 0.9, 0.12, math.sin(a))); s = Vector((-math.sin(a), 0, math.cos(a) * 0.9)); b = Vector((0.05, -0.03 - 0.008 * i, 0.055))
        for k in range(nu + 1):
            t = k / nu; w = 0.03 * math.sin(pi * min(1, 0.16 + t * 0.86)) ** 0.8
            for j in range(nv + 1): e = j / nv * 2 - 1; V.append(tuple(b + d * L * t + s * (w * e - 0.05 * t * t) + Vector((0, -0.007 * (1 - e * e), 0))))
        q = S.mesh(V, [(k * (nv + 1) + j, k * (nv + 1) + j + 1, (k + 1) * (nv + 1) + j + 1, (k + 1) * (nv + 1) + j) for k in range(nu) for j in range(nv)], (tip if tip and i % 2 else m)); S.mod(q, 'SOLIDIFY', thickness=0.004); o += [q, tube([V[k * (nv + 1) + nv // 2] for k in range(0, nu + 1, 2)], 0.0028, glowm or g, res=2)]
    return o
def shoulder(id, c1, c2):
    g = gold(c2); az, el = -14, 10
    if id == 'kueste': o = schulterstueck(hide('#6A4526'), steel(c2), 4); o += [lathe([(0.0055, 0), (0.004, 0.003), (0, 0.004)], steel(c2), 12, loc=(0.1 * math.sin(b), -0.092 * math.cos(b), 0.012), rot=(pi / 2, 0, b)) for b in (-1.2, -0.6, 0, 0.6, 1.2)]
    elif id == 'kette': o = [gear6('pauldron_iron_corsair', '#4a5f3e', '#9aa4ae')]; az = 200
    elif id == 'sturmleder': o = schulterstueck(hide(c1), steel('#b8b0a0'), 4) ; q = random.Random(2); o += fur([(lambda d: (Vector((d.x * 0.108, d.y * 0.09, d.z * 0.088)), d))(Vector((math.sin(b) * math.sin(a), -math.cos(b) * math.sin(a), math.cos(a)))) for a, b in [(q.uniform(0, 0.95), q.uniform(-2, 2)) for _ in range(1200)]], pelt('#7a6248'), 5200, 0.05, 0.0036, 2, 0.8, pelt('#b9a184'))
    elif id == 'marine': o = [gear6('pauldron_royal_epaulette', '#1B3A6B', '#E3B04B')]; az, el = 180, 14
    elif id == 'nebel': o = schulterstueck(hide('#3f4a40'), steel('#6f7f70', 0.5), 4); q = random.Random(2); o += fur([(lambda d: (Vector((d.x * 0.108, d.y * 0.09, d.z * 0.087)), d))(Vector((math.sin(b) * math.sin(a), -math.cos(b) * math.sin(a), math.cos(a)))) for a, b in [(q.uniform(0, 0.8), q.uniform(-2, 2)) for _ in range(900)]], pelt('#4f6f3a'), 5200, 0.016, 0.004, 2, 0.1, pelt('#86a85a')) + [lump(0.008, M('#8fd0b8', 0, 0.3, 8, 0, 0, emit=1.2), 0, 1, 0, 3, loc=(0.108 * math.sin(b) * math.sin(a) * 1.05, -0.09 * math.cos(b) * math.sin(a) * 1.1, 0.09 * math.cos(a) * 1.08)) for a, b in ((0.5, -0.4), (0.8, 0.5), (0.35, 0.9), (0.9, -1.0))]
    elif id == 'sturmkrone': o = fluegelschulter(steel('#E8EDF4', 0.2), g, None, 6)
    elif id == 'himmel': o = fluegelschulter(enamel('#F2F0E8'), g, gold(c2), 7)
    elif id == 'souveraen': o = fluegelschulter(enamel('#EEF3FA'), gold('#E3B04B'), None, 6, glow(c2, 4)) + [place(lump(0.02, M(c2, 0, 0.08, 6, 0, 0.1, emit=1.0, coat=0.8), 0, 1, 0, 3), loc=(0, -0.088, 0.045)), torus(0.024, 0.005, gold('#E3B04B'), 30, 8, loc=(0, -0.086, 0.044), rot=(pi / 2 - 0.4, 0, 0))]
    elif id == 'gezeiten': o = [gear6('pauldron_kraken_bone', '#3a9aa6', c2)]; az = 180
    elif id == 'boss_england': o = schulterstueck(cloth(c1), g, 1, 0.095, 'krone') + fransen(g); 
    elif id == 'boss_marine': o = schulterstueck(cloth('#EEF1F4'), gold(), 1, 0.095, 'anker') + fransen(gold())
    elif id == 'boss_frankreich': o = schulterstueck(gold(c2), cloth(c1), 1, 0.095, 'lilie') + fransen(gold(c2)); o[2].data.materials[0] = enamel(c1)
    elif id == 'boss_niederlande': o = schulterstueck(steel('#D9772A', 0.28), gold('#E8C060'), 6, 0.085, 'rad')
    elif id == 'kaiser_regalia': o = [gear6('pauldron_abyss_gold', '#6a1428', '#F2C24A')]; az = 180
    elif id == 'kosmos': o = [gear6('pauldron_abyss_gold', '#2a1f66', '#c8b4ff')]; az = 160
    return o, az, el
def muetze(ribs, m, cuff, bommel=None, h=0.19):
    n, k = 144, 30; V = []
    for j in range(k + 1):
        t = j / k; a = t * pi / 2
        for i in range(n): b = 2 * pi * i / n; r = 0.108 * math.cos(a * 0.985) ** 0.62 * (1 + 0.022 * abs(math.cos(b * ribs / 2)) * math.cos(a)); V.append((r * math.sin(b) + 0.03 * t ** 3, -r * 1.1 * math.cos(b), 0.03 + h * math.sin(a) * 0.86))
    o = [S.mesh(V, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(k) for i in range(n)], m)]; V = []
    for j in range(9):
        for i in range(n): b = 2 * pi * i / n; e = j / 8 * 2 - 1; r = 0.112 + 0.012 * math.sqrt(max(0, 1 - e * e)) + 0.003 * abs(math.cos(b * ribs / 2)); V.append((r * math.sin(b), -r * 1.08 * math.cos(b), 0.026 + e * 0.032))
    o.append(S.mesh(V, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(8) for i in range(n)], cuff))
    if bommel: q = random.Random(1); o += fur([(Vector((0.03, 0, 0.215)) + d * 0.012, d) for d in [Vector((q.gauss(0, 1), q.gauss(0, 1), q.gauss(0, 1))).normalized() for _ in range(500)]], bommel, 1700, 0.03, 0.003, 1, 0.0)
    return o
def hut(key, c1, c2, dyed=False, keep=0.5):
    w = garment(key, c1, c2, 0, dyed=dyed, keep=keep); return [w.o]
def kesselhut(m, g, crest=None): # Eisenhut: Kappe, Kamm, breiter Rand
    o = [lathe([(0.185, -0.034), (0.18, -0.03), (0.135, -0.004), (0.112, 0.006), (0.111, 0.03), (0.104, 0.075), (0.08, 0.116), (0.045, 0.138), (0, 0.144)], m, 72, s=(1, 1.14, 1)), torus(0.183, 0.005, g, 80, 8, loc=(0, 0, -0.033), s=(1, 1.14, 1)), torus(0.1125, 0.005, g, 72, 8, loc=(0, 0, 0.012), s=(1, 1.14, 1))]; o += [lathe([(0.0055, 0), (0.004, 0.003), (0, 0.0045)], g, 12, rot=(pi / 2, 0, b), loc=(0.112 * math.sin(b), -0.128 * math.cos(b), 0.024)) for b in [2 * pi * i / 14 for i in range(14)]]
    o.append(tube([(0, -0.127 * math.cos(a) , 0.146 * math.sin(a) + 0.002) for a in [0.1 + (pi - 0.2) * i / 20 for i in range(21)]], 0.0065, m if not crest else crest, res=3)); return o
def head(id, c1, c2):
    if id == 'kopftuch': return hut('hat_bandana', c1, '#D8A83E'), -28, 8
    if id == 'wollmuetze': return muetze(44, M(c1, 0, 0.95, 90, 1.0, 0.1), M('#c9b48a', 0, 0.95, 90, 1.0, 0.1), pelt('#c9b48a')), -18, 6
    if id == 'kapitaenshut': return hut('hat_dreispitz', None, None), -30, 14
    if id == 'eisenhelm': return kesselhut(steel('#8A939C', 0.34), steel('#5c646c', 0.4)), -20, 14
    if id == 'admiralshut': return [gear6('hat_admiral_bicorne', None, None)], 180 - 20, 10
    if id == 'marine': return [gear6('hat_admiral_bicorne', '#24508f', '#F0D080')] + [], 200, 12
    if id == 'kueste': return hut('hat_kapitaen', '#EDE8DA', '#35506e'), -28, 8
    if id == 'hafen': return muetze(6, M('#7a5a38', 0, 0.9, 70, 0.6, 0.2, weave=70), hide('#4a3322'), None, 0.12) + [lathe([(0, 0), (0.05, 0), (0.105, -0.004), (0.11, -0.01), (0.108, -0.014), (0, -0.008)], hide('#4a3322'), 60, loc=(0, -0.095, 0.004), rot=(0.18, 0, 0), s=(0.92, 0.72, 1))] + [torus(0.012, 0.003, gold(), 24, 8, loc=(0, -0.136, 0.026), rot=(pi / 2, 0, 0))], -28, 14
    if id == 'fliegerbrille':
        o = muetze(1, hide('#6a4426'), pelt('#c9b48a'), None, 0.16)[:1] + fur([(Vector((0.112 * math.sin(b), -0.122 * math.cos(b), 0.03)), Vector((math.sin(b), -math.cos(b), 0))) for b in [2 * pi * i / 300 for i in range(300)]], pelt('#d8c8a4'), 2600, 0.02, 0.003, 1, 0.3); br = gold('#C79A3A')
        for sg in (1, -1): P = Vector((sg * 0.045, -0.114, 0.095)); d = Vector((sg * 0.34, -1, 0.34)).normalized(); e = [lathe([(0.04, -0.012), (0.043, 0.006), (0.04, 0.017), (0.033, 0.018), (0.032, 0.01), (0.0315, 0.0)], br, 44), lathe([(0, 0.0125), (0.02, 0.0118), (0.033, 0.009)], M('#0e2a33', 0.2, 0.03, 4, 0, 0, coat=1), 44)]; [x.data.transform(Matrix.Translation(P) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()) for x in e]; o += e
        k = tree(o[0]); sk = Skin(k, (0, 0, 0.05), (0, 0, 0.12), R=0.2, nt=10); o += strap(sk, hide('#2a1a10'), 0.55, (38, 322), 0.024, 0.004) + [box(0.022, 0.01, 0.012, br, 0.003, loc=(0, -0.122, 0.092))]; return o, -18, 10
def unterarm(m, g, plate=True, laces=None):
    """Paar Armschienen: gewölbte Bleche oder geschnürtes Leder"""
    o = []
    for sg in (1, -1):
        V, n, k = [], 26, 40
        for i in range(n + 1):
            t = i / n; R = 0.036 + 0.017 * t + 0.004 * math.sin(t * pi)
            for j in range(k + 1): a = rad(-140 + 280 * j / k); r = R + (0.006 * math.exp(-(a / 0.16) ** 2) if plate else 0.0015 * math.sin(a * 5)); V.append((r * math.sin(a), -r * 0.9 * math.cos(a), -0.12 + 0.24 * t + (0.018 * math.cos(a) if i == n else 0.012 * math.cos(a) * t)))
        q = S.mesh(V, [(i * (k + 1) + j, i * (k + 1) + j + 1, (i + 1) * (k + 1) + j + 1, (i + 1) * (k + 1) + j) for i in range(n) for j in range(k)], m); S.mod(q, 'SOLIDIFY', thickness=0.004); p = [q] + [tube([V[i * (k + 1) + j] for j in range(0, k + 1, 2)], 0.0036, g, res=3) for i in (0, n)]
        for z in (-0.07, 0.0, 0.07): R = 0.0415 + 0.017 * (z + 0.12) / 0.24; p.append(torus(R, 0.0045, hide('#2a1a10'), 48, 8, loc=(0, 0, z), s=(1, 0.93, 2.0))); p.append(box(0.016, 0.006, 0.018, g, 0.002, loc=(0.02 + 0.0 * sg, -R * 0.9 - 0.004, z), rot=(0, 0, 0.5)))
        if laces: p += [tube([(-0.012, -(0.04 + 0.017 * (z + 0.12) / 0.24) * 0.93, z), (0.0, -(0.046 + 0.017 * (z + 0.12) / 0.24) * 0.93, z + 0.009), (0.012, -(0.04 + 0.017 * (z + 0.12) / 0.24) * 0.93, z + 0.018)], 0.002, laces, res=2) for z in [-0.1 + 0.024 * i for i in range(8)]]
        else: p.append(emblem('schild', g, lambda u, v: (Vector((u, -0.049 - 0.0 * v, 0.036 + v)), Vector((0, -1, 0))), 0.05, 0.004))
        [x.data.transform(Matrix.Translation((sg * 0.062, 0.03 if sg < 0 else 0, 0.012 * sg)) @ Matrix.Rotation(rad(sg * 14), 4, 'Y') @ Matrix.Rotation(rad(sg * 16), 4, 'Z')) for x in p]; o += p
    return o, 0, 6
def beinschiene(m, g, plate=True):
    o = []
    for sg in (1, -1):
        V, n, k = [], 40, 40
        for i in range(n + 1):
            t = i / n; R = 0.044 + 0.024 * math.sin(pi * min(1, t * 1.05)) ** 0.9 * (0.5 + 0.5 * t) + 0.004
            for j in range(k + 1): a = rad(-118 + 236 * j / k); r = R + (0.009 * math.exp(-(a / 0.14) ** 2) if plate else 0); V.append((r * math.sin(a), -r * math.cos(a) - 0.012 * math.sin(pi * t), -0.2 + 0.4 * t + 0.03 * math.cos(a) * (t > 0.96)))
        q = S.mesh(V, [(i * (k + 1) + j, i * (k + 1) + j + 1, (i + 1) * (k + 1) + j + 1, (i + 1) * (k + 1) + j) for i in range(n) for j in range(k)], m); S.mod(q, 'SOLIDIFY', thickness=0.005); p = [q, tube([V[j] for j in range(0, k + 1, 2)], 0.004, g, res=3), tube([V[n * (k + 1) + j] for j in range(0, k + 1, 2)], 0.004, g, res=3)] + [tube([V[i * (k + 1) + e] for i in range(0, n + 1, 2)], 0.0035, g, res=3) for e in (0, k)]
        cap = lathe([(0.062, 0), (0.06, 0.008), (0.05, 0.018), (0.026, 0.026), (0, 0.03)], m, 48, s=(1, 1.15, 1), rot=(pi / 2 - 0.12, 0, 0), loc=(0, -0.034, 0.232)); p += [cap, torus(0.062, 0.0045, g, 48, 8, s=(1, 1.15, 1), rot=(pi / 2 - 0.12, 0, 0), loc=(0, -0.034, 0.232))]
        for z in (-0.12, 0.02, 0.13): R = 0.056 + 0.014 * (z + 0.2) / 0.4; p += [torus(R, 0.005, hide('#2a1a10'), 48, 8, loc=(0, -0.006, z), s=(1.05, 1.08, 2.2)), box(0.02, 0.008, 0.024, g, 0.002, loc=(0.03, -R * 0.92 - 0.012, z), rot=(0, 0, 0.5))]
        [x.data.transform(Matrix.Translation((sg * 0.082, 0.04 if sg < 0 else 0, 0)) @ Matrix.Rotation(rad(sg * 5), 4, 'Y') @ Matrix.Rotation(rad(sg * 20), 4, 'Z')) for x in p]; o += p
    return o, 0, 6
def piece(id, c1, c2):
    if id == 'armschienen_leder': return unterarm(hide('#7a4a26'), steel('#b8a880'), False, M('#d8c8a0', 0, 0.9))
    if id == 'armschienen_stahl': return unterarm(steel('#aab4be'), gold())
    if id == 'beinschienen_leder': return beinschiene(hide('#7a4a26'), steel('#b8a880'), False)
    if id == 'beinschienen_stahl': return beinschiene(steel('#aab4be'), gold())
    if id == 'holzschild':
        wd = [M(c, 0, 0.6, 18, 0.7, 0.4) for c in ('#7A4A22', '#8a5a2e', '#6a3e1c')]; o = []; R = 0.3
        for i in range(9): x0, x1 = -R + 2 * R * i / 9 + 0.002, -R + 2 * R * (i + 1) / 9 - 0.002; ks = 24; V = [(x, -0.045 * (1 - (x * x + z * z) / R / R), z) for x in (x0, x1) for z in [math.sqrt(max(0.0001, R * R - x * x)) * (2 * k / ks - 1) for k in range(ks + 1)]]; q = S.mesh(V, [(k, k + 1, ks + 2 + k, ks + 1 + k) for k in range(ks)], wd[i % 3], False); S.mod(q, 'SOLIDIFY', thickness=0.018, offset=0); o.append(q)
        ir = steel('#6E7781', 0.38); o += [torus(R, 0.014, ir, 96, 10, rot=(pi / 2, 0, 0)), lathe([(0.105, 0), (0.1, 0.012), (0.072, 0.016), (0.066, 0.04), (0.044, 0.064), (0, 0.074)], ir, 64, rot=(pi / 2, 0, 0), loc=(0, -0.045, 0))] + [lathe([(0.01, 0), (0.007, 0.006), (0, 0.009)], ir, 14, rot=(pi / 2, 0, 0), loc=((R - 0.001) * math.sin(a), -0.013, (R - 0.001) * math.cos(a))) for a in [2 * pi * i / 16 for i in range(16)]] + [lathe([(0.008, 0), (0.005, 0.005), (0, 0.007)], ir, 14, rot=(pi / 2, 0, 0), loc=(0.088 * math.sin(a), -0.058, 0.088 * math.cos(a))) for a in [2 * pi * i / 8 for i in range(8)]]
        return o, 24, 8
    if id == 'eisenschild':
        n, k = 60, 40; V = []; w = lambda t: 0.25 if t > 0.55 else 0.25 * math.sin(pi / 2 * (max(0, t) / 0.55)) ** 0.62
        for i in range(n + 1):
            t = i / n; W0 = max(0.002, w(t))
            for j in range(k + 1): e = j / k * 2 - 1; x = W0 * e; V.append((x, -0.07 * (1 - (x / 0.25) ** 2) - 0.012 * math.exp(-(x / 0.012) ** 2), -0.33 + 0.62 * t + 0.03 * (1 - abs(e)) * (t > 0.97)))
        st = steel('#8d96a0', 0.3); q = S.mesh(V, [(i * (k + 1) + j, i * (k + 1) + j + 1, (i + 1) * (k + 1) + j + 1, (i + 1) * (k + 1) + j) for i in range(n) for j in range(k)], st); S.mod(q, 'SOLIDIFY', thickness=0.012); g = gold(); rim = [V[i * (k + 1)] for i in range(n, -1, -2)] + [V[i * (k + 1) + k] for i in range(0, n + 1, 2)] + [V[n * (k + 1) + j] for j in range(k - 2, 0, -3)]
        f = lambda u, v: (Vector((u, -0.07 * (1 - (u / 0.25) ** 2) - 0.012, 0.05 + v)), Vector((u * 2.2, -1, 0)).normalized()); return [q, tube(rim, 0.011, g, cyclic=True, res=4), emblem('anker', g, f, 0.3, 0.012)] + [lathe([(0.009, 0), (0.006, 0.006), (0, 0.009)], g, 14, rot=(pi / 2, 0, 0), loc=(x, -0.07 * (1 - (x / 0.25) ** 2) - 0.008, z)) for x, z in ((-0.2, 0.24), (0.2, 0.24), (-0.2, 0.0), (0.2, 0.0), (-0.1, 0.25), (0.1, 0.25))], 24, 6

# ---------------------------------------------------------------- Talismane, Flaggen, Zier, Munition, Ausbauten
def kordel(m, R=0.2, z=0.3, gap=0.05, r=0.011): # Schlaufe eines Anhängers
    P = [(-gap, 0, 0.0)] + [(-R * math.sin(a) * (0.55 + 0.45 * math.sin(a / 1.0)), 0.02 * math.cos(a), z * (1 - math.cos(a)) / 2 * 1.0) for a in [0.35 + (pi - 0.35) * i / 14 for i in range(15)]]; P += [(-x, y, q) for x, y, q in reversed(P[:-1])]; return [tube(P, r, m, res=3), tube([(x + 0.006 * math.sin(i * 2.4), y - 0.006, q) for i, (x, y, q) in enumerate(P)], r * 0.45, m, res=2)]
def oese(m, z, R=0.03): return torus(R, 0.009, m, 32, 10, loc=(0, 0, z), rot=(pi / 2, 0, 0))
def trinket(id, c1, c2):
    g, si, co = gold(), steel('#c4ccd4', 0.22), hide('#5a3a22')
    if id == 'muschel':
        n, k = 120, 30; V = []; W_ = lambda a: 1 + 0.055 * math.cos(a * 22)
        for i in range(n + 1):
            a = -1.25 + 2.5 * i / n
            for j in range(k + 1): t = j / k; r = 0.25 * t ** 0.9 * (1 - 0.10 * abs(a) ** 2.2) ; V.append((r * math.sin(a) * 1.02, -0.085 * math.sin(pi * min(1, t ** 0.8)) * (1 + 0.22 * math.cos(a * 22)) - 0.012, -0.19 + r * math.cos(a) * 1.35))
        sh = M('#e9c7a8', 0, 0.3, 14, 0.15, 0.4, coat=0.7); q = S.mesh(V, [(i * (k + 1) + j, i * (k + 1) + j + 1, (i + 1) * (k + 1) + j + 1, (i + 1) * (k + 1) + j) for i in range(n) for j in range(k)], sh); S.mod(q, 'SOLIDIFY', thickness=0.012); o = [q, box(0.12, 0.045, 0.05, sh, 0.012, loc=(0, -0.02, -0.19)), oese(g, 0.17)] + place_all(kordel(co), (0, 0, 0.19)); return o, -14, 6
    if id == 'haizahn': q = zahn(M('#f0e7d2', 0, 0.22, 10, 0.12, 0.6, coat=0.6), 0.34, 0.13); return [q, lathe([(0.05, 0), (0.062, 0.012), (0.066, 0.05), (0.055, 0.07), (0.0, 0.075)], si, 40, s=(1.35, 0.7, 1), loc=(0, 0, 0.1)), oese(si, 0.2)] + place_all(kordel(co), (0, 0, 0.22)), -12, 4
    if id == 'kork': return [lathe([(0.10, -0.2), (0.108, -0.19), (0.128, 0.13), (0.122, 0.142), (0, 0.145)], M('#b98a58', 0, 0.85, 26, 1.0, 0.5), 60), torus(0.119, 0.008, g, 60, 8, loc=(0, 0, 0.03)), torus(0.114, 0.008, g, 60, 8, loc=(0, 0, -0.07)), oese(g, 0.17), emblem('anker', M('#4a2a14', 0, 0.8), lambda u, v: (Vector((u, -0.115 * math.sqrt(max(0.1, 1 - (u / 0.118) ** 2)), -0.02 + v)), Vector((u * 8, -1, 0)).normalized()), 0.085, 0.004)] + place_all(kordel(co), (0, 0, 0.19)), -14, 6
    if id == 'kompass':
        o = [lathe([(0, -0.03), (0.2, -0.03), (0.225, -0.018), (0.235, 0.01), (0.225, 0.035), (0.205, 0.04), (0.198, 0.02), (0, 0.018)], g, 80), lathe([(0, 0.0195), (0.196, 0.0195)], M('#efe3c4', 0, 0.7, 20, 0.05, 0), 80)]; ink, red, blue = M('#2a1c12', 0, 0.7), M('#b3201c', 0.2, 0.3, coat=0.5), M('#26323f', 0.5, 0.3)
        for i in range(32): a = 2 * pi * i / 32; l = 0.03 if i % 8 == 0 else 0.018 if i % 4 == 0 else 0.01; o.append(box(0.004, l, 0.002, ink, 0.0005, loc=((0.182 - l / 2) * math.sin(a), (0.182 - l / 2) * math.cos(a), 0.021), rot=(0, 0, -a)))
        for i in range(8): a = pi / 4 * i; L = 0.12 if i % 2 == 0 else 0.075; w = 0.022; c, s_ = math.cos(-a), math.sin(-a); R_ = lambda x, y: (x * c - y * s_, x * s_ + y * c, 0.0215); o += [S.mesh([R_(0, 0), R_(w, w), R_(0, L)], [(0, 1, 2)], M('#7a5a2c', 0.3, 0.5), False), S.mesh([R_(0, 0), R_(0, L), R_(-w, w)], [(0, 1, 2)], M('#c89a4c', 0.3, 0.5), False)]
        na = rad(-32)
        for sg, m in ((1, red), (-1, blue)): c, s_ = math.cos(na), math.sin(na); R_ = lambda x, y, z: (x * c - y * s_, x * s_ + y * c, z); o.append(S.mesh([R_(0.019, 0, 0.034), R_(0, sg * 0.165, 0.032), R_(-0.019, 0, 0.034), R_(0, 0, 0.044)], [(0, 1, 3), (1, 2, 3), (2, 0, 3)], m, False))
        o += [lathe([(0.013, 0.03), (0.012, 0.048), (0, 0.052)], g, 20), torus(0.03, 0.009, g, 36, 10, loc=(0, 0.262, 0)), lathe([(0.017, 0), (0.017, 0.03)], g, 20, rot=(-pi / 2, 0, 0), loc=(0, 0.225, 0))]; [x.data.transform(Matrix.Rotation(rad(62), 4, 'X')) for x in o]; return o, -16, 0
    if id == 'pulverhorn':
        P = [(-0.25 + 0.5 * t, 0, 0.16 - 0.62 * t * (1 - t) - 0.02 * t) for t in [i / 18 for i in range(19)]]; h = horn(P, 0.088, 0.02, M('#d8b98a', 0, 0.3, 9, 0.12, 0.5, coat=0.6), 0.9); tip = M('#2a1c14', 0, 0.35, coat=0.4); o = [h] + [horn(P[a:b + 1], 0.088 + (0.02 - 0.088) * (a / 18) ** 0.9 + 0.006, 0.088 + (0.02 - 0.088) * (b / 18) ** 0.9 + 0.006, m, 1) for a, b, m in ((0, 2, g), (6, 7, g), (14, 15, g), (17, 18, tip))]
        return o + [torus(0.022, 0.006, g, 28, 8, loc=(-0.17, 0, 0.13), rot=(pi / 2, 0, 0)), torus(0.02, 0.006, g, 28, 8, loc=(0.16, 0, 0.09), rot=(pi / 2, 0, 0)), tube([(-0.17, 0, 0.15), (-0.12, 0.01, 0.25), (0.0, 0.02, 0.3), (0.11, 0.01, 0.22), (0.16, 0, 0.11)], 0.011, co, res=4)], -10, 6
    if id == 'nebelperle': return [lump(0.15, M('#dfeee6', 0.1, 0.06, 5, 0.02, 0.0, emit=0.12, coat=1), 0, 1, 0, 5), torus(0.153, 0.009, si, 80, 10, rot=(pi / 2, 0, 0.6)), torus(0.153, 0.009, si, 80, 10, rot=(pi / 2, 0, -0.6)), oese(si, 0.185)] + [lump(0.016, si, 0, 1, 0, 3, loc=(0, 0, -0.165))] + [tube([(0.2 * math.cos(a) * (1 + 0.1 * math.sin(3 * a)), 0.2 * math.sin(a), -0.05 + 0.03 * math.sin(2 * a + p)) for a in [2 * pi * i / 40 for i in range(41)]], 0.004, M('#a8d8c8', 0, 0.4, emit=0.8), res=2) for p in (0, 1.6)] + place_all(kordel(si), (0, 0, 0.2)), -14, 8
    if id == 'wolfsauge':
        return fassung(augapfel(0.115, '#f0b428', '#5a2c08', True), si, 'zacken') + [oese(si, 0.2)] + place_all(kordel(co), (0, 0, 0.215)), -12, 4
    if id == 'eisenherz':
        n, k = 72, 24; V = [(0.0 + 0.0125 * 16 * math.sin(a) ** 3 * math.sin(b) , -0.10 * math.cos(b), 0.0125 * (13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a)) * math.sin(b) + 0.02) for a in [2 * pi * i / n for i in range(n)] for b in [pi * j / k for j in range(k + 1)]]; q = S.mesh(V, [(i * (k + 1) + j, i * (k + 1) + j + 1, ((i + 1) % n) * (k + 1) + j + 1, ((i + 1) % n) * (k + 1) + j) for i in range(n) for j in range(k)], steel('#5f6a78', 0.34)); bv = tree(q); sk = Skin(bv, (0, 0, -0.16), (0, 0, 0.12), R=0.3, cap=0.3, nt=30, floor=0.004)
        return [q] + strap(sk, steel('#aeb8c4', 0.25), 0.62, w=0.034, off=0.003) + shell(sk, steel('#aeb8c4', 0.25), 0.02, 0.98, (-8, 8), 0.004, None, nt=24, nh=8) + rivets(sk, steel('#dfe6ee', 0.2), [(0.62, a) for a in (-70, -45, 45, 70)] + [(t, 0) for t in (0.12, 0.3, 0.46, 0.8, 0.93)], 0.011, 0.012) + [oese(steel('#aeb8c4'), 0.19)] + place_all(kordel(steel('#8a94a0')), (0, 0, 0.21)), -20, 4
    if id == 'glutstein': return [lump(0.155, M('#2a1c1a', 0, 0.8, 14, 1.0, 0.3), 0.35, 1.9, 4, 5), lump(0.1495, M('#ff4a08', 0, 0.4, 8, 0, 0, emit=6), 0.2, 2.6, 9, 5)] + [oese(g, 0.2)] + krallen(0.165, g) + place_all(kordel(g), (0, 0, 0.215)), -14, 6
    if id == 'sturmfeder': return feder('#3f7fd8', '#e8f4ff', g) + place_all(kordel(co, 0.14, 0.2), (0, 0, 0.29)), -8, 0
    if id == 'geisterlaterne':
        gl = M('#8fffd8', 0, 0.3, 6, 0, 0, emit=1.6); ir = steel('#3a4640', 0.45); o = [lathe([(0.125, -0.2), (0.13, -0.18), (0.11, -0.165), (0.105, -0.15)], ir, 6), lathe([(0.13, 0.1), (0.14, 0.11), (0.1, 0.15), (0.04, 0.2), (0.03, 0.22), (0, 0.225)], ir, 6), lathe([(0.085, -0.15), (0.095, -0.02), (0.085, 0.1)], M('#bfffe8', 0, 0.05, 4, 0, 0, emit=0.35, trans=0.7), 40)] + [tube([(0.105 * math.cos(a), 0.105 * math.sin(a), -0.17), (0.118 * math.cos(a), 0.118 * math.sin(a), -0.02), (0.112 * math.cos(a), 0.112 * math.sin(a), 0.105)], 0.007, ir, res=3) for a in [pi / 3 * i + pi / 6 for i in range(6)]] + [lathe([(0.0, -0.11), (0.032, -0.07), (0.036, -0.03), (0.018, 0.03), (0, 0.08)], gl, 30), torus(0.045, 0.009, ir, 36, 10, loc=(0, 0, 0.262), rot=(pi / 2, 0, 0))]
        return o + place_all(kordel(steel('#5a6a62'), 0.12, 0.16), (0, 0, 0.29)), -14, 10
    if id == 'goldkrone':
        R = 0.17; o = [lathe([(R, 0), (R + 0.012, 0.004), (R + 0.012, 0.05), (R, 0.054), (R - 0.008, 0.05), (R - 0.008, 0.004)], g, 90)]; n = 160; V = []
        for i in range(n): a = 2 * pi * i / n; h = 0.055 + 0.105 * (0.5 + 0.5 * math.cos(a * 8)) ** 2.4; V += [((R + 0.03 * e * h * 5) * math.sin(a), -(R + 0.03 * e * h * 5) * math.cos(a), 0.04 + e * h) for e in (0, 0.5, 1)]
        q = S.mesh(V, [(i * 3 + j, ((i + 1) % n) * 3 + j, ((i + 1) % n) * 3 + j + 1, i * 3 + j + 1) for i in range(n) for j in range(2)], g); S.mod(q, 'SOLIDIFY', thickness=0.006); o.append(q)
        o += [lump(0.014, M('#f4ecdc', 0, 0.1, coat=1), 0, 1, 0, 3, loc=((R + 0.028) * math.sin(a), -(R + 0.028) * math.cos(a), 0.212)) for a in [pi / 4 * i for i in range(8)]] + [place(gem(0.02, ('#d0203a', '#2f6fe0', '#1fa85a')[i % 3]), rot=(pi / 2, 0, pi / 4 * i), loc=((R + 0.01) * math.sin(pi / 4 * i), -(R + 0.01) * math.cos(pi / 4 * i), 0.027)) for i in range(8)] + [torus(R + 0.013, 0.005, g, 90, 8, loc=(0, 0, 0.052)), torus(R + 0.013, 0.005, g, 90, 8, loc=(0, 0, 0.002))]; return o, -12, 16
    if id == 'tiefenauge': return fassung(augapfel(0.125, '#28c8e0', '#0a2a5a', True, 1.2), gold(), 'tentakel') + [oese(g, 0.215)] + place_all(kordel(g), (0, 0, 0.23)), -10, 4
    if id == 'siegelsplitter': # zerbrochenes Siegel: zwei Hälften mit glühender Bruchkante
        import bmesh; Z = [(0.03, 0.24), (-0.035, 0.12), (0.03, 0.03), (-0.04, -0.08), (0.025, -0.24)]; x_at = lambda z: next((a[0] + (b[0] - a[0]) * (a[1] - z) / (a[1] - b[1]) for a, b in zip(Z, Z[1:]) if b[1] <= z <= a[1]), 0.0); o = []
        for sg in (1, -1):
            V, n, k = [], 60, 26
            for i in range(n + 1):
                z = 0.21 * math.cos(pi * (i + 0.02) / (n + 0.04)); e = sg * math.sqrt(max(0, 0.21 ** 2 - z * z)); a = x_at(z)
                for j in range(k + 1): x = a + (e - a) * j / k; d = math.hypot(x, z); V.append((x, -(0.02 if d > 0.17 else 0.011 if d > 0.155 else 0.013), z))
            f = S.mesh(V, [(i * (k + 1) + j, i * (k + 1) + j + 1, (i + 1) * (k + 1) + j + 1, (i + 1) * (k + 1) + j) for i in range(n) for j in range(k)], M('#A8762A', 0.75, 0.5, 26, 0.3, 0.6)); S.mod(f, 'SOLIDIFY', thickness=0.022, offset=0); em = emblem('krone', M('#F6D070', 0.7, 0.35, 26, 0.1, 0.4), lambda u, v: (Vector((u, -0.023, v)), Vector((0, -1, 0))), 0.21, 0.014); S.bake(em); bm = bmesh.new(); bm.from_mesh(em.data); bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(sg, 0, 0), clear_inner=True); bm.to_mesh(em.data); bm.free()
            M_ = Matrix.Translation((sg * 0.035, 0, 0.012 * sg)) @ Matrix.Rotation(0.10 * sg, 4, 'Y'); H = [f, em, tube([(x, -0.024, z) for x, z in Z], 0.006, glow('#ffb030', 4), res=2)]; [S.bake(q) for q in H]; [q.data.transform(M_) for q in H]; o += H
        return o + [place(shard(l, r_, gold(), 5, i), loc=p, rot=(1.2, i, 0.4)) for i, (l, r_, p) in enumerate(((0.05, 0.016, (0.02, -0.03, 0.25)), (0.035, 0.012, (-0.03, -0.02, -0.26)), (0.03, 0.011, (0.05, -0.03, -0.23))))], -16, 6
def place_all(L, loc): return [place(o, loc=loc) for o in L]
def zahn(m, l, w):
    n, k = 40, 24; V = []
    for i in range(n + 1):
        t = i / n; r = w * (1 - t) ** 0.75; cx = 0.07 * t * t
        for j in range(k): a = 2 * pi * j / k; V.append((cx + r * math.cos(a) * (1 + 0.04 * math.sin(t * 60) * (abs(math.cos(a)) > 0.9)), 0.32 * r * math.sin(a), 0.12 - l * t))
    return S.mesh(V, [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n) for j in range(k)] + [tuple(range(k))], m)
def horn(P, r0, r1, m, e=0.9):
    """Rohr mit abnehmendem Halbmesser entlang einer Linie"""
    P = [Vector(p) for p in P]; n, k = len(P), 28; V = []
    for i, p in enumerate(P):
        d = (P[min(n - 1, i + 1)] - P[max(0, i - 1)]).normalized(); u = Vector((0, 1, 0)); w = d.cross(u).normalized(); r = r0 + (r1 - r0) * (i / (n - 1)) ** e
        V += [tuple(p + (u * math.cos(2 * pi * j / k) + w * math.sin(2 * pi * j / k)) * r) for j in range(k)]
    return S.mesh(V, [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n - 1) for j in range(k)] + [tuple(range(k)), tuple(range((n - 1) * k, n * k))], m)
def augapfel(r, iris, dark, slit=False, em=0.35):
    fl = lambda o: (o.data.transform(Matrix.Rotation(pi / 2, 4, 'X')), o)[1]; ring = lambda a0, a1, m, k=1.0: fl(lathe([(r * k * math.sin(a), r * k * math.cos(a)) for a in [a0 + (a1 - a0) * i / 14 for i in range(15)]], m, 72)); o = [ring(0.62, pi, M('#efe6d2', 0, 0.18, 14, 0.05, 0.2, coat=1)), ring(0.30, 0.64, M(iris, 0, 0.12, 40, 0.3, 0.2, emit=em, coat=1), 1.003), ring(0.56, 0.66, M(dark, 0, 0.12, 20, 0, 0, coat=1), 1.006), ring(0.0, 0.32, M(iris, 0, 0.12, 40, 0.3, 0.2, emit=em * 1.4, coat=1), 1.003)]
    p = ring(0.0, 0.42, M('#050406', 0, 0.05, 4, 0, 0, coat=1), 1.01); p.data.transform(Matrix.Scale(0.32 if slit else 0.7, 4, (1, 0, 0))); p.data.transform(Matrix.Translation((0, -0.002, 0))); return o + [p]
def fassung(auge, m, art, r=0.13):
    o = list(auge) + [torus(r * 1.02, 0.016, m, 80, 12, rot=(pi / 2, 0, 0), loc=(0, -0.012, 0)), torus(r * 1.16, 0.007, m, 80, 8, rot=(pi / 2, 0, 0), loc=(0, 0.0, 0))]
    for i in range(12):
        a = 2 * pi * i / 12
        if art == 'zacken': d = Vector((math.cos(a), 0, math.sin(a))); c = lathe([(0.02, 0), (0.014, 0.02), (0, 0.055)], m, 12, s=(1, 0.6, 1)); c.data.transform(Matrix.Translation(d * r * 1.1) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()); o.append(c)
        elif i % 2 == 0: P = [(math.cos(a + 0.28 * t * t * (1 if i % 4 else -1)) * (r + 0.085 * math.sin(t * 1.6)), -0.02 - 0.03 * math.sin(t * pi), math.sin(a + 0.28 * t * t * (1 if i % 4 else -1)) * (r + 0.085 * math.sin(t * 1.6))) for t in [k / 10 * 1.9 for k in range(11)]]; o.append(horn(P, 0.02, 0.004, m, 1))
    return o
def krallen(r, m, n=5): return [tube([(math.cos(a) * r * math.sin(b) * 1.04, math.sin(a) * r * math.sin(b) * 1.04, r * math.cos(b) * 1.04) for b in [0.05 + 1.7 * k / 8 for k in range(9)]], 0.012, m, res=4) for a in [2 * pi * i / n + 0.3 for i in range(n)]]
def feder(c1, c2, g):
    n = 90; q = random.Random(2); o = [horn([(0.02 * math.sin(t * 2), 0, -0.3 + 0.58 * t) for t in [i / 14 for i in range(15)]], 0.0045, 0.0022, M('#f0e8d4', 0, 0.3))]; A, B = M(c1, 0, 0.45, 40, 0.2, 0), M(c2, 0, 0.4, 40, 0.2, 0, emit=0.25)
    for sg in (1, -1):
        for i in range(n):
            t = i / n; z = -0.3 + 0.5 * t; w = 0.105 * math.sin(pi * min(1, 0.1 + t * 0.9) ** 0.8) * (1 if sg > 0 else 0.72) * q.uniform(0.9, 1.03); x0 = 0.02 * math.sin((z + 0.3) / 0.58 * 2); gap = 0.35 if q.random() < 0.05 else 1; P = [(x0 + sg * w * e * gap, -0.006 * math.sin(e * 3), z + (-0.055) * e ** 1.4 * -1 * -1) for e in (0, 0.35, 0.7, 1)]; V = []; [V.extend([(p[0], p[1], p[2] - 0.0045 * (1 - 0.6 * e)), (p[0], p[1] - 0.001, p[2] + 0.0045 * (1 - 0.6 * e))]) for p, e in zip(P, (0, 0.35, 0.7, 1))]; o.append(S.mesh(V, [(2 * j, 2 * j + 2, 2 * j + 3, 2 * j + 1) for j in range(3)], B if t < 0.28 or i % 11 == 0 else A))
    return [S.join(o)] + [lathe([(0.012, 0), (0.016, 0.01), (0.016, 0.055), (0.01, 0.07), (0, 0.072)], g, 24, loc=(0.018, 0, 0.215)), torus(0.014, 0.004, g, 20, 8, loc=(0.018, 0, 0.295), rot=(pi / 2, 0, 0))]
def flagge(id, c1, c2, **k):
    """Wehendes Tuch am Flaggenstock"""
    m = tuch('f_' + id, c1, c2, emb=k.get('emb'), esize=k.get('esize', 0.62), ey=0.5, saum=k.get('saum', False), gemetall=False, ec=k.get('ec'), stripes=k.get('stripes')); nu, nv = 120, 60; V, uv = [], []
    for i in range(nu + 1):
        u = i / nu
        for j in range(nv + 1): v = j / nv; w = u ** 0.7; V.append((-0.26 + 0.56 * u, -0.075 * w * math.sin(u * 8.2 + v * 1.1 + 0.4) - 0.015 * w * math.sin(u * 19 + v * 4), -0.02 + 0.36 * v - 0.05 * u * u + 0.012 * math.sin(u * 8) * w)); uv.append((u, v))
    o = S.mesh(V, [(i * (nv + 1) + j, (i + 1) * (nv + 1) + j, (i + 1) * (nv + 1) + j + 1, i * (nv + 1) + j + 1) for i in range(nu) for j in range(nv)], m); l = o.data.uv_layers.new(name='UV'); l.data.foreach_set('uv', [x for p in o.data.polygons for vi in p.vertices for x in uv[vi]]); S.mod(o, 'SOLIDIFY', thickness=0.003)
    wd = M('#6a4426', 0, 0.45, 20, 0.5, 0.4, coat=0.2); g = gold(); st = lathe([(0.0125, -0.32), (0.0135, 0.38), (0.0125, 0.4)], wd, 28, loc=(-0.275, 0, 0)); return [o, st, lathe([(0.0, 0.40), (0.02, 0.402), (0.022, 0.412), (0.012, 0.42), (0.021, 0.436), (0.021, 0.448), (0, 0.468)], g, 32, loc=(-0.275, 0, 0))] + [torus(0.016, 0.004, g, 28, 8, loc=(-0.275, 0, z)) for z in (-0.02, 0.335)] + [torus(0.0155, 0.004, M('#d8c8a0', 0, 0.9), 24, 8, loc=(-0.272, 0, z), s=(1.25, 1, 1)) for z in (0.02, 0.16, 0.3)], -12, 4
def flag(id, c1, c2):
    E = {'totenkopf': dict(emb='schaedel'), 'krone': dict(emb='krone', ec='#E3B04B'), 'anker': dict(emb='anker'), 'welle': dict(emb='welle', ec='#8fe0ff'), 'stern': dict(emb='stern'), 'marine': dict(emb='anker', ec='#F2F4F6')}[id]
    return flagge(id, {'krone': '#5a1420', 'welle': '#16405a', 'stern': '#1d1d3a', 'marine': '#1B3A6B', 'anker': '#22262e'}.get(id, c1), c2, **E)
TUCH = ['#1E1A20', '#A8322A', '#1F4E79', '#2F6E4F', '#4A2E6E', '#E3B04B'] # = FLAG_CLOTHS in src/ui/nautical/itemPics.ts
def flagtuch(id, c1, c2):
    """Werft, Reiter „Anstrich“: jedes Zeichen auf jedem Tuch (`flagtuch_<zeichen>_<tuch>`), auf Goldtuch dunkel gestickt"""
    z, n = id.rsplit('_', 1); emb = {'totenkopf': 'schaedel', 'marine': 'schild'}.get(z, z)
    return flagge(id, TUCH[int(n)], c2, emb=emb, ec='#2a1a10' if n == '5' else '#F3E6C8')
def ornament(id, c1, c2):
    """Geschnitztes Wappenschild am Bug der Macht"""
    F = {'england': ('georg', '#7A1420', '#E3B04B'), 'niederlande': ('rad', '#D96A18', '#1B2E5C'), 'deutschland': ('adler', '#26262c', '#D4A82A'), 'frankreich': ('lilie', '#2A46A0', '#E8C860'), 'kurogane': ('drache', '#160f14', '#D02A24'), 'marine': ('anker', '#1B3A6B', '#F2F4F6')}[id]
    n, k = 60, 44; V = []; W0 = lambda t: 0.2 * (1 if t > 0.5 else math.sin(pi / 2 * (max(0, t) / 0.5)) ** 0.7); y = lambda x: -0.05 * (1 - (x / 0.2) ** 2)
    for i in range(n + 1):
        t = i / n
        for j in range(k + 1): e = j / k * 2 - 1; x = max(0.002, W0(t)) * e; V.append((x, y(x), -0.27 + 0.46 * t + (0.022 * math.cos(e * pi * 2) if t > 0.98 else 0)))
    en = enamel(F[1]) if id != 'kurogane' else lack(F[1]); q = S.mesh(V, [(i * (k + 1) + j, i * (k + 1) + j + 1, (i + 1) * (k + 1) + j + 1, (i + 1) * (k + 1) + j) for i in range(n) for j in range(k)], en); S.mod(q, 'SOLIDIFY', thickness=0.02); g = gold('#D8A83E'); wd = M('#5A3A1E', 0, 0.42, 16, 0.5, 0.5, coat=0.3); rim = [V[i * (k + 1)] for i in range(n, -1, -2)] + [V[i * (k + 1) + k] for i in range(0, n + 1, 2)] + [V[n * (k + 1) + j] for j in range(k - 2, 0, -3)]
    em = enamel(F[2]) if id == 'marine' else gold(F[2]) if id != 'kurogane' else M(F[2], 0.7, 0.22, 20, 0.05, 0.5, coat=0.6); o = [q, tube(rim, 0.014, g, cyclic=True, res=4), emblem(F[0], em, lambda u, v: (Vector((u, y(u) - 0.02, -0.005 + v)), Vector((u * 2.4, -1, 0)).normalized()), 0.27, 0.016)]
    for sg in (1, -1): # geschnitzte Voluten zu beiden Seiten
        P = [(sg * (0.2 + 0.0 * t), 0.0, -0.2 + 0.4 * t) for t in (0, 0.3, 0.6)]; c = Vector((sg * 0.275, 0, 0.13)); sp = [(c.x + sg * r_ * math.cos(a), 0, c.z + r_ * math.sin(a)) for a, r_ in [(pi + 0.2 - 0.42 * i, 0.075 * 0.88 ** i) for i in range(16)]]; o.append(horn([(sg * 0.12, 0.01, -0.3), (sg * 0.2, 0.005, -0.2), (sg * 0.235, 0, -0.08), (sg * 0.222, 0, 0.04)] + sp, 0.03, 0.01, wd, 1)); o += [tube([(x, y_ - 0.026 + 0.0, z) for x, y_, z in ([(sg * 0.2, 0.005, -0.2), (sg * 0.235, 0, -0.08), (sg * 0.222, 0, 0.04)] + sp)], 0.005, g, res=3), lump(0.02, g, 0, 1, 0, 3, loc=(c.x, -0.01, c.z))]
        for i in range(4): a = 0.5 + 0.35 * i; b_ = Vector((sg * (0.225), 0, -0.14 + 0.055 * i)); d = Vector((sg * math.cos(a), -0.1, math.sin(a))); lf = lathe([(0, 0), (0.016, 0.03), (0.018, 0.05), (0.008, 0.085), (0, 0.1)], g, 14, s=(1, 0.4, 1)); lf.data.transform(Matrix.Translation(b_) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()); o.append(lf)
    return o, -10, 4
def ammo(id, c1, c2):
    ir = M('#34363c', 0.9, 0.42, 22, 0.5, 0.7); g = gold()
    if id == 'kugel': r = 0.12; return [lump(r, ir, 0.02, 1.4, i, 4, loc=p) for i, p in enumerate(((-r, 0, r), (r, 0, r), (0, -r * 1.72, r), (0, -r * 0.58, r * 2.62)))], -10, 10
    if id == 'kette': r = 0.115; ir = M('#4a4e56', 0.95, 0.35, 22, 0.4, 0.8); return [lump(r, ir, 0.02, 1.4, 1, 4, loc=(-0.26, 0, 0.12)), lump(r, ir, 0.02, 1.4, 2, 4, loc=(0.25, -0.06, 0.2)), torus(0.03, 0.01, ir, 28, 8, loc=(-0.15, 0, 0.1)), torus(0.03, 0.01, ir, 28, 8, loc=(0.14, -0.05, 0.17))] + chain([(-0.14 + 0.28 * t, -0.03 - 0.02 * t, 0.10 + 0.07 * t - 0.42 * t * (1 - t)) for t in [i / 30 for i in range(31)]], steel('#9aa2ac', 0.3), 0.026, 0.0085), -8, 6
    if id == 'kartaetsche':
        q = random.Random(4); tin = M('#b8a888', 0.85, 0.35, 30, 0.2, 0.7); o = [lathe([(0, 0), (0.12, 0), (0.126, 0.008), (0.122, 0.02), (0.12, 0.27), (0.126, 0.28), (0.12, 0.29), (0.112, 0.285), (0.112, 0.03), (0, 0.03)], tin, 60), torus(0.122, 0.006, g, 60, 8, loc=(0, 0, 0.09)), torus(0.122, 0.006, g, 60, 8, loc=(0, 0, 0.2))]; b = 0.029; o += [lump(b, ir, 0.02, 1.4, i, 3, loc=(rr * math.cos(a), rr * math.sin(a), z)) for i, (rr, a, z) in enumerate([(0.078, pi / 4 * k, 0.285) for k in range(8)] + [(0.03, 2.1 * k, 0.295) for k in range(3)] + [(0.055, 1.05 * k + 0.4, 0.33) for k in range(6)] + [(0.0, 0, 0.365)])]; return o + [lump(b, ir, 0.02, 1.4, 30 + i, 3, loc=(x, y_, b)) for i, (x, y_) in enumerate(((0.2, -0.04), (0.17, -0.12), (0.25, -0.11), (-0.17, -0.12), (0.1, -0.18)))], -10, 14
    if id == 'brand': return [lump(0.165, M('#2c2826', 0.5, 0.6, 16, 0.9, 0.5), 0.10, 2.2, 3, 5, loc=(0, 0, 0.17)), lump(0.164, M('#ff4a08', 0, 0.4, 8, 0, 0, emit=7), 0.05, 3.1, 8, 5, loc=(0, 0, 0.17)), lathe([(0.032, 0), (0.034, 0.02), (0.026, 0.045), (0, 0.047)], ir, 30, loc=(0, 0, 0.325)), tube([(0, 0, 0.36), (0.02, -0.01, 0.41), (0.07, -0.01, 0.44), (0.1, 0, 0.42)], 0.008, M('#c8b088', 0, 0.9), res=3), lump(0.02, M('#ffe08a', 0, 0.4, emit=14), 0.4, 3, 1, 3, loc=(0.105, 0, 0.42))] + [horn([(x, -0.0, z), (x * 1.25 + 0.02, 0, z + h * 0.45), (x * 1.0 + 0.05, 0, z + h * 0.8), (x * 1.3 + 0.04, 0, z + h)], 0.035, 0.002, M('#ff7a10', 0, 0.5, emit=2), 1) for x, z, h in ((-0.11, 0.26, 0.2), (0.0, 0.3, 0.13), (-0.16, 0.14, 0.17), (0.13, 0.22, 0.17))], -12, 8
def upgrade(id, c1, c2):
    if id == 'can': return [model('public/assets/ships/props/cannon_t4_bronze_ultra.glb', 0.6)], -52, 20
    if id == 'hull': # Schiffsrumpf im Spant: Planken, Barkhölzer, Kupferbeschlag
        n, k = 60, 26; o = []; wood = [M(c, 0, 0.5, 14, 0.6, 0.45, coat=0.2) for c in ('#8a5428', '#a0662f', '#7a4822')]; f = lambda s, a: (0.42 * (s - 0.5) * (1 + 0.10 * a) , 0.13 * (1 - abs(2 * s - 1) ** 2.6) ** 0.6 * math.sin(a * pi / 2 * 0.9 + 0.12) ** 0.75, -0.13 + 0.25 * a + 0.05 * (2 * s - 1) ** 2 * a)
        for sg in (1, -1):
            for p in range(9): a0, a1 = p / 9, (p + 0.93) / 9; V = [(lambda v: (v[0] * 1.35, sg * v[1], v[2]))(f(i / n, a0 + (a1 - a0) * j / 3)) for i in range(n + 1) for j in range(4)]; q = S.mesh(V, [(i * 4 + j, i * 4 + j + 1, (i + 1) * 4 + j + 1, (i + 1) * 4 + j) for i in range(n) for j in range(3)], M('#a85a34', 0.9, 0.35, 30, 0.2, 0.5) if p < 3 else wood[p % 3]); S.mod(q, 'SOLIDIFY', thickness=0.008); o.append(q)
            for a in (0.62, 0.99): o.append(tube([(lambda v: (v[0] * 1.35, sg * (v[1] + 0.004), v[2]))(f(i / 30, a)) for i in range(31)], 0.0085, gold() if a > 0.9 else M('#3a2414', 0, 0.5), res=3))
        return o + [box(0.5, 0.008, 0.02, M('#3a2414', 0, 0.5), 0.004, loc=(0, 0, -0.13)), box(0.03, 0.02, 0.3, wood[0], 0.006, loc=(0.302, 0, 0.03), rot=(0, 0.28, 0)), box(0.46, 0.2, 0.008, M('#c89a62', 0, 0.6, 20, 0.5, 0.3), 0.002, loc=(0, 0, 0.075))] + [box(0.022, 0.012, 0.022, M('#1a1210', 0, 0.8), 0.002, loc=(x, -0.126 * (1 - abs(x / 0.3) ** 2.6) ** 0.6, 0.062)) for x in (-0.16, -0.08, 0, 0.08, 0.16)], -32, 18
    if id == 'sail':
        n, k = 50, 50; V = [(-0.27 * (1 + 0.12 * (1 - v)) + 0.54 * (1 + 0.12 * (1 - v)) * u, -0.15 * math.sin(pi * v) ** 0.8 * math.sin(pi * (0.06 + 0.88 * u)) - 0.01 * math.sin(u * 30) * 0.12, -0.24 + 0.46 * v + 0.035 * math.sin(pi * u) * (1 - v)) for u in [i / n for i in range(n + 1)] for v in [j / k for j in range(k + 1)]]; cl = M('#EDE2C8', 0, 0.85, 60, 0.4, 0, weave=50); q = S.mesh(V, [(i * (k + 1) + j, (i + 1) * (k + 1) + j, (i + 1) * (k + 1) + j + 1, i * (k + 1) + j + 1) for i in range(n) for j in range(k)], cl); S.mod(q, 'SOLIDIFY', thickness=0.004); at = lambda u, v: Vector(V[round(u * n) * (k + 1) + round(v * k)]); wd = M('#6a4426', 0, 0.45, 20, 0.5, 0.4, coat=0.2); ro = M('#c8a870', 0, 0.9, 60, 0.6, 0)
        o = [q, lathe([(0.008, -0.33), (0.017, -0.1), (0.017, 0.1), (0.008, 0.33)], wd, 28, rot=(0, pi / 2, 0), loc=(0, 0.012, 0.235)), lathe([(0.02, -0.3), (0.017, 0.36)], wd, 28, loc=(0, 0.055, 0))] + [tube([tuple(at(u, v) + Vector((0, -0.005, 0))) for v in [j / 25 for j in range(26)]], 0.0022, M('#b8a888', 0, 0.9), res=2) for u in (0.2, 0.4, 0.6, 0.8)] + [tube([tuple(at(u, v)) for u, v in [(0, j / 25) for j in range(25, -1, -1)] + [(i / 25, 0) for i in range(26)] + [(1, j / 25) for j in range(26)]], 0.006, ro, res=3)] + [torus(0.02, 0.0045, ro, 20, 8, loc=(-0.26 + 0.52 * i / 9, 0.004, 0.232), rot=(0, pi / 2, 0)) for i in range(10)]
        return o + [tube([tuple(at(e, 0)), (x * 1.18, 0.1, -0.33)], 0.0035, ro, res=2) for e, x in ((0, -0.28), (1, 0.28))] + [emblem('krone', M('#a33024', 0, 0.8), lambda u, v: ((lambda q_: (q_[0] + Vector((0, -0.004, 0)), Vector((0, -1, 0))))((at(min(1, max(0, 0.5 + u / 0.56)), min(1, max(0, 0.5 + v / 0.46))), 0))), 0.2, 0.003)], -20, 4
def fig(id, c1, c2):
    wd = M('#7a4a26', 0, 0.42, 14, 0.6, 0.55, coat=0.3); g = gold('#c9a35c'); sp = [(r_ * math.cos(a), 0, r_ * math.sin(a)) for a, r_ in [(2.6 - 0.36 * i, 0.17 * 0.905 ** i) for i in range(24)]]; base = [(-0.05, 0, -0.36), (-0.13, 0, -0.22), (-0.17, 0, -0.06)]; o = [horn(base + sp, 0.062, 0.016, wd, 0.9), lump(0.03, g, 0, 1, 0, 4, loc=(sp[-1][0], 0, sp[-1][2]))]; L = base + sp
    o += [tube([(x, -y_, z) for x, _, z in L[:18]], 0.0055, g, res=3) for y_ in (0.052,)] + [lathe([(0, 0), (0.028, 0.05), (0.032, 0.085), (0.014, 0.15), (0, 0.18)], g, 18, s=(1, 0.45, 1), loc=(-0.13 + 0.03 * i, 0, 0.12 + 0.02 * i), rot=(0, -0.9 + 0.45 * i, 0)) for i in range(4)]; return o, -16, 6

# ---------------------------------------------------------------- Waffen: je Güte ein eigenes Stück (Rost, Stahl, Damast, Sturm, Gezeiten, Himmel)
H5, MG, BO = 'public/assets/characters/hero495/wear/', 'public/models/gear/', 'public/models/bosses/'
#            Stahl      Rauheit Beschlag   Griff      Leuchten
GUETE = [('#8a7a6c', 0.62, '#6a5a4a', '#5a4632', None), ('#c4ccd6', 0.24, '#9aa2ac', '#4e2d1a', None), ('#93a8c4', 0.26, '#c8a45a', '#2c3648', None), ('#8cc4f0', 0.18, '#dfe8f2', '#1c3a6a', '#58c8ff'), ('#f0cf86', 0.18, '#e8b040', '#14545c', '#ffc850'), ('#f6f0fb', 0.14, '#f0c8e6', '#7a3a78', '#ff8ad8')]
def waffenkarte(tex, t):
    """Farbkarte der Waffe in der Güte: Stahl umgefärbt, Rost, Damast-Bänder; Leder und Holz behalten ihren Ton"""
    c = tolin(pixels(f'{S.ROOT}{tex}_col.webp')); o = pixels(f'{S.ROOT}{tex}_orm.webp'); n = c.shape[0]; l = c @ LUM; q = np.sqrt(np.maximum(c, 0)); sat = (q.max(-1) - q.min(-1)) / np.maximum(q.max(-1), 0.05); mt = np.clip((o[..., 2] - 0.35) * 5, 0, 1); st = mt * np.clip((0.34 - sat) * 9, 0, 1); go = mt * (1 - np.clip((0.34 - sat) * 9, 0, 1)); G = GUETE[t]; lin = lambda x: np.array(S.lin(x))
    f = lambda m: np.clip(l / max(1e-3, float((l * m).sum() / max(1, m.sum()))), 0.12, 2.0) ** 0.75; out = c * 1.15; out = out * (1 - st[..., None]) + lin(G[0]) * f(st)[..., None] * st[..., None]; out = out * (1 - go[..., None]) + lin(G[2]) * f(go)[..., None] * go[..., None]; r = np.random.default_rng(3); v, u = np.mgrid[0:n, 0:n] / n; ro = o[..., 1].copy()
    if t == 0: w = np.clip((0.6 * wolke(r, n, 18) + 0.4 * wolke(r, n, 60) - 0.44) * 6, 0, 1) * mt; out = out * (1 - 0.85 * w[..., None]) + np.array([0.20, 0.062, 0.018]) * (0.5 + wolke(r, n, 90))[..., None] * 0.85 * w[..., None]; ro = np.clip(ro + 0.35 * mt, 0, 0.95)
    elif t == 2: w = 0.5 + 0.5 * np.sin((u * 60 + v * 46 + 7 * wolke(r, n, 9) + 3 * wolke(r, n, 24)) * 2 * pi); out = out * (1 + (0.62 * (w - 0.55) * st)[..., None])
    if t: ro = ro * (1 - 0.35 * mt)
    k = os.path.basename(tex); return S.mapped(save(f'{k}_g{t}', tosrgb(np.clip(out, 0, 1))), f'{S.ROOT}{tex}_nrm.webp', save(f'{k}_o{t}', np.dstack([o[..., 0], ro, o[..., 2] * (0.8 if t == 0 else 1)])))
def aufrecht(glb, t, L=1.0):
    """Waffe aufrecht: Griff unten, breite Seite vorn, Länge L; mit den Farben der Güte"""
    ms, arm, new = S.load(glb); bpy.context.view_layer.update(); o = S.join([S.bake(x) for x in ms]); [bpy.data.objects.remove(x, do_unlink=True) for x in new]; tex = glb[:-4]
    if os.path.exists(f'{S.ROOT}{tex}_col.webp'): o.data.materials.clear(); o.data.materials.append(waffenkarte(tex, t))
    else:
        G = GUETE[t]; rost = M('#7a4a2c', 0.55, 0.75, 9, 0.8, 0.6); R_ = dict(steel=rost if t == 0 else M(G[0], 1, G[1], 60, 0.12, 0.5), edge=M('#9a7a62' if t == 0 else G[0], 0.8 if t == 0 else 1, G[1] * 0.7, 30, 0.1, 0.4), gold=M(G[2], 0.9 if t == 0 else 1, 0.6 if t == 0 else 0.24, 30, 0.12, 0.6), leather=hide(G[3]), cloth=cloth(G[3]), wood=M('#5a3a22', 0, 0.5, 16, 0.5, 0.4), dark=M('#2a2622', 0.6, 0.45), iron=M('#50565e', 1, 0.45), glow=glow(G[4], 3) if G[4] else M('#c0a060', 0.4, 0.4), gem=M(G[4] or '#8a6a3a', 0, 0.1, 4, 0, 0, emit=0.8 if G[4] else 0, coat=0.8), bone=M('#cbb58a', 0, 0.45)); R_['brass'] = R_['gold']
        for i, m in enumerate(o.data.materials): k = (m.name if m else 'steel').split('.')[0].lower(); o.data.materials[i] = next((v for n, v in R_.items() if n in k), R_['steel'])
    P = np.array([v.co for v in o.data.vertices]); d = P.max(0) - P.min(0); z = int(d.argmax()); oth = [a for a in range(3) if a != z]; x, y = sorted(oth, key=lambda a: -d[a]); q = P[:, z]; lo, hi = q.min(), q.max(); th = lambda a, b: (lambda w: float(np.percentile(w, 95) - np.percentile(w, 5)) if len(w) > 3 else 0)(P[(q >= lo + (hi - lo) * a) & (q <= lo + (hi - lo) * b), y]); up = 1 if th(0.0, 0.18) >= th(0.72, 0.95) else -1 # Griff ist dicker als die Klinge
    R = Matrix(((0,) * 4,) * 4); R[0][x] = 1; R[1][y] = 1; R[2][z] = up; R[3][3] = 1
    if R.to_3x3().determinant() < 0: R[0][x] = -1
    o.data.transform(R); P = np.array([v.co for v in o.data.vertices]); a, b = P.min(0), P.max(0); k = L / (b[2] - a[2]); o.data.transform(Matrix.Scale(k, 4) @ Matrix.Translation((-(a[0] + b[0]) / 2, -(a[1] + b[1]) / 2, -a[2]))); P = np.array([v.co for v in o.data.vertices]); w = Wear(); w.o = [o]; w.P = P; w.bvh = tree(o)
    W_ = [(float(np.ptp(P[(P[:, 2] >= i * 0.02 * L) & (P[:, 2] < (i + 1) * 0.02 * L), 0])) if ((P[:, 2] >= i * 0.02 * L) & (P[:, 2] < (i + 1) * 0.02 * L)).sum() > 2 else 0, i) for i in range(3, 24)]; w.gz = (max(W_)[1] + 0.5) * 0.02 * L; w.gw = max(W_)[0]; return w
def vorn(w, x, z, off=0.002): h = w.bvh.ray_cast(Vector((x, -2, z)), Vector((0, 1, 0))); return (h[0] + Vector((0, -off, 0))) if h[0] is not None else None
def mitte(w, z, d=0.012): # Mitte der Klinge auf dieser Höhe
    P = w.P[np.abs(w.P[:, 2] - z) < d]; return None if len(P) < 3 else ((P[:, 0].min() + P[:, 0].max()) / 2, P[:, 0].max() - P[:, 0].min())
def einlage(w, m, kind, z0, z1, r=0.003, n=60):
    """Leuchtende Gravur auf der Klinge: `blitz` gezackt, `welle` geschwungen, `linie` gerade mit Sternen"""
    P, o = [], []; r = r * 1.15
    C = [mitte(w, z0 + (z1 - z0) * i / 20, 0.03) for i in range(21)]
    for i in range(n + 1):
        t = i / n; c = C[min(20, round(t * 20))]
        if not c: continue
        c = np.interp(t * 20, [k for k, q in enumerate(C) if q], [q[0] for q in C if q]), np.interp(t * 20, [k for k, q in enumerate(C) if q], [q[1] for q in C if q]); z = z0 + (z1 - z0) * t; dx = {'blitz': (1 if int(t * 12) % 2 else -1) * (0.5 - abs((t * 12) % 1 - 0.5)) * 0.55, 'welle': 0.25 * math.sin(t * 24), 'linie': 0}[kind] * c[1] * (1 - 0.6 * t); p = vorn(w, c[0] + dx, z)
        if p: P.append(tuple(p))
    if len(P) > 4: o.append(tube(P, r, m, res=2))
    if kind == 'linie': o += [emblem('stern', m, flat(Vector(P[int(len(P) * f)]) + Vector((0, -0.002, 0))), 0.034, 0.003) for f in (0.12, 0.36, 0.6) if len(P) > 10]
    return o
def fluegelpaar(m, g, at, L=0.17, n=5, up=0.55):
    o = []
    for sg in (1, -1):
        for i in range(n):
            a = up - 0.30 * i; l = L * (1 - 0.13 * i); d = Vector((sg * math.cos(a), -0.05, math.sin(a))); s_ = Vector((-sg * math.sin(a), 0, math.cos(a))); V = []; nu, nv = 12, 5
            for k in range(nu + 1):
                t = k / nu; wd = l * 0.13 * math.sin(pi * min(1, 0.18 + t * 0.84)) ** 0.8
                for j in range(nv + 1): e = j / nv * 2 - 1; V.append(tuple(Vector(at) + Vector((sg * 0.012, -0.012 - 0.003 * i, 0)) + d * l * t + s_ * (wd * e - 0.10 * l * t * t) + Vector((0, -0.006 * (1 - e * e), 0))))
            q = S.mesh(V, [(k * (nv + 1) + j, k * (nv + 1) + j + 1, (k + 1) * (nv + 1) + j + 1, (k + 1) * (nv + 1) + j) for k in range(nu) for j in range(nv)], m if i % 2 == 0 else g); S.mod(q, 'SOLIDIFY', thickness=0.0035); o.append(q)
    return o
def fassstein(at, r, col, g, e=0.9): p = Vector(at); return [lump(r, M(col, 0, 0.06, 6, 0, 0.1, emit=e, coat=0.9), 0, 1, 0, 3, loc=p + Vector((0, -r * 0.5, 0))), torus(r * 1.12, r * 0.22, g, 30, 8, loc=p + Vector((0, -r * 0.35, 0)), rot=(pi / 2, 0, 0))]
def umwickelt(w, m, z0, z1, n=9): # Griffwicklung
    o = []
    for i in range(n):
        z = z0 + (z1 - z0) * i / (n - 1); P = w.P[np.abs(w.P[:, 2] - z) < 0.012]
        if len(P) > 3: rx, ry = np.ptp(P[:, 0]) / 2 + 0.002, np.ptp(P[:, 1]) / 2 + 0.002; o.append(torus(rx, 0.0045, m, 30, 8, s=(1, ry / rx, 1), rot=(0, 0.25, 0), loc=((P[:, 0].max() + P[:, 0].min()) / 2, (P[:, 1].max() + P[:, 1].min()) / 2, z)))
    return o
def verziert(w, t, art=1.0):
    """Zutaten der hohen Güten: Gravur, Steine, Flügel"""
    G = GUETE[t]; g = gold(G[2]) if t != 3 else steel(G[2], 0.18); top = float(w.P[:, 2].max()); y0 = min(float(w.P[np.abs(w.P[:, 2] - w.gz) < 0.03][:, 1].min()), 0); at = Vector(((mitte(w, w.gz) or (0,))[0], y0, w.gz)); s_ = max(0.6, w.gw / 0.2)
    if t == 0: w.o += umwickelt(w, M('#a08a68', 0, 0.95, 60, 0.8, 0), w.gz * 0.25, w.gz * 0.8, 7)
    if t == 3: w.o += einlage(w, glow(G[4], 6), 'blitz', w.gz + 0.09, top * 0.9) + fassstein(at, 0.016, '#58c8ff', g, 2)
    if t == 4: w.o += einlage(w, glow('#ffd060', 3.5), 'welle', w.gz + 0.09, top * 0.86, 0.0028) + fassstein(at, 0.018, '#18a8b8', g, 0.7)
    if t == 5: w.o += einlage(w, glow(G[4], 5), 'linie', w.gz + 0.1, top * 0.9) + fluegelpaar(enamel('#F6F0FB'), gold('#F0C060'), at, 0.15 * art) + fassstein(at, 0.02, '#ff6ac8', gold('#F0C060'), 1.6)
    return w.o
KLINGEN = {
    'w_saebel': [MG + 'entermesser', MG + 'w_saebel', BO + 'blackwood_saebel', H5 + 'w_saebel', G6 + 'gear_wpn_gilded_cutlass', H5 + 'w_saebel'],
    'w_langschwert': [MG + 'w_kurzklinge', MG + 'w_katana', BO + 'kurogane_katana', H5 + 'w_langschwert', H5 + 'w_langschwert', H5 + 'w_langschwert'],
    'w_grossschwert': [MG + 'w_zweihaender', H5 + 'w_grossschwert', BO + 'eisenstein_zweihaender', H5 + 'w_grossschwert', G6 + 'gear_wpn_sturmkrone_greatsword', BO + 'eisenstein_zweihaender'],
    'w_doppelklinge': [MG + 'entermesser', MG + 'w_kurzklinge', BO + 'kurogane_wakizashi', H5 + 'w_doppelklinge', G6 + 'gear_wpn_gilded_cutlass', H5 + 'w_doppelklinge'],
}
FAUST = ('w_schlagring', 'w_cestus')
STAB = dict(w_feuer=('#ff5210', 0.70), w_eis=('#8fe0ff', 0.55), w_wasser=('#3f9dff', 0), w_wind=('#9dffc8', 0), w_blitz=('#ffd84a', 0.6), w_sonne=('#ffb42e', 0.6), w_mond=('#c8b8ff', 0.5), w_schwarzloch=('#a050ff', 0), w_himmelslicht=('#fff0b0', 0.5))
def waffe(name, t):
    G = GUETE[t]
    if name in KLINGEN:
        glb = KLINGEN[name][t] + '.glb'
        if name != 'w_doppelklinge': return verziert(aufrecht(glb, t), t, 1.15 if name == 'w_grossschwert' else 1), 0, 0, dict(roll=45, zoom=1.0)
        o = []
        for sg in (1, -1): q = verziert(aufrecht(glb, t), t, 0.8); [x.data.transform(Matrix.Translation((0, 0.03 * sg, 0)) @ Matrix.Rotation(rad(33 * sg), 4, 'Y') @ Matrix.Translation((0, 0, -0.42))) for x in q]; o += q
        return o, 0, 0, dict(zoom=1.02)
    if name in FAUST:
        if t == 0: return (*(handschuh('#7a5a3a', '#8a7a6a', wrap=cloth('#b89a70')) if name == 'w_schlagring' else handschuh('#4a3626', '#8a7a6a', wrap=hide('#8a6238'), knuckle=(M('#7a4a2c', 0.55, 0.75, 9, 0.8, 0.6), 1))), dict(zoom=1.04)) # Lederwickel
        glb = H5 + name + '.glb'; ms, arm, new = S.load(glb); bpy.context.view_layer.update(); x = S.join([S.bake(m) for m in ms]); [bpy.data.objects.remove(q, do_unlink=True) for q in new]; x.data.materials.clear(); x.data.materials.append(waffenkarte(glb[:-4], t))
        P = np.array([v.co for v in x.data.vertices]); a, b_ = P.min(0), P.max(0); k = 1 / float((b_ - a).max()); x.data.transform(Matrix.Scale(k, 4) @ Matrix.Translation([-float(q) for q in (a + b_) / 2])); bv = tree(x); hx, hy, hz = [float(q) * k / 2 for q in (b_ - a)]; o = [x]; R = max(hx, hy); g = gold(G[2])
        Q = [v.co for v in x.data.vertices]; K = [max((q for q in Q if abs(q.x - f * hx) < 0.06), key=lambda q: q.z).copy() for f in ((-0.72, -0.26, 0.2, 0.64) if name == 'w_schlagring' else (-0.62, -0.25, 0.1, 0.42))] # Knöchel: höchster Punkt je Finger
        spitze = lambda m, l, w: [place(lathe([(w, -0.02), (w * 0.92, 0.0), (w * 0.35, l * 0.7), (0, l)], m, 20), loc=p, rot=(0, 0.5 * p.x, 0)) for p in K]
        if t == 2: o += spitze(steel('#c8d4e4', 0.2), 0.13, 0.05) + [torus(0.052, 0.011, g, 28, 8, loc=p) for p in K]
        if t == 3: o += [place(shard(0.24, 0.055, M('#3fa8ff', 0, 0.1, 6, 0, 0.2, emit=1.2, coat=0.7), 6, i), loc=p + Vector((0, 0, 0.05)), rot=(0, 0.5 * p.x, 0)) for i, p in enumerate(K)] + [torus(R * 1.16, 0.012, glow(G[4], 3), 90, 8, rot=(0.5, 0.3, 0))]
        if t == 4: o += spitze(g, 0.2, 0.055) + [lump(0.042, M('#18a8b8', 0, 0.06, 6, 0, 0.1, emit=0.5, coat=0.9), 0, 1, 0, 3, loc=p + Vector((0, -0.05, 0.02))) for p in K] + [torus(R * 1.14, 0.022, g, 90, 12, rot=(0.42, 0, 0), loc=(0, 0, -0.06))] + [lump(0.04, M('#18a8b8', 0, 0.06, 6, 0, 0.1, emit=0.5, coat=0.9), 0, 1, 0, 3, loc=(math.cos(q) * R * 1.14, math.sin(q) * R * 1.14 * math.cos(0.42), -0.06 + math.sin(q) * R * 1.14 * math.sin(0.42))) for q in (-2.6, -2.0, -1.1, -0.5)]
        if t == 5: o += fluegelpaar(enamel('#F6F0FB'), gold('#F0C060'), (0, hy * 1.1, -0.02), 0.8, 6, 1.0) + [torus(R * 1.02, 0.013, glow(G[4], 3), 100, 10, loc=(0, hy * 1.3, 0.12), rot=(pi / 2, 0, 0))] + [place(shard(0.15, 0.04, M('#ff6ac8', 0, 0.1, 6, 0, 0.2, emit=1, coat=0.7), 6, i), loc=p + Vector((0, 0, 0.03))) for i, p in enumerate(K)]
        return o, 26 if t < 5 else 14, 20, dict(zoom=1.04)
    # Stäbe: derselbe Stab der Klasse, der Kopf wächst mit der Güte
    col, head = STAB[name]; w = aufrecht_stab(H5 + name + '.glb', t)
    if name == 'w_wasser': return buch(w, t, col)
    if name in GANZ: w.neck, w.nr = GANZ[name][:2]
    top = 1.0; h0 = 1 - (head or 0.5) * 0.55; K = w.P[w.P[:, 2] > 0.72]; cx = float((K[:, 0].min() + K[:, 0].max()) / 2); rr = float(np.percentile(np.hypot(K[:, 0] - cx, K[:, 1]), 96)); nz = w.neck; cx, rr = (GANZ[name][3], GANZ[name][4]) if name in GANZ else (cx, rr); g = gold('#E8B040') if t >= 4 else steel('#aeb8c4', 0.24); n_ = w.nr; hz = GANZ[name][2] if name in GANZ else (nz + 1) / 2; gm = lambda r, p, e=1.6: lump(r, M(col, 0, 0.06, 6, 0, 0.1, emit=e, coat=0.9), 0, 1, 0, 3, loc=p)
    if t == 0: w.o += [torus(n_ * 1.25 + 0.003, 0.0045, M('#b8a078', 0, 0.95, 60, 0.8, 0), 30, 8, loc=(cx, 0, nz - 0.012 * i), rot=(0.2, 0, 0)) for i in range(9)]
    if t == 1: w.o += [torus(n_ * 1.4 + 0.004, 0.007, g, 40, 10, loc=(cx, 0, nz - z)) for z in (0.0, 0.05)]
    if t == 2: w.o += [torus(n_ * 1.4 + 0.004, 0.007, g, 40, 10, loc=(cx, 0, nz - z)) for z in (0.0, 0.03, 0.06)] + [tube([(cx + n_ * 1.3 * math.cos(a), n_ * 1.3 * math.sin(a), nz - 0.01), (cx + rr * 1.08 * math.cos(a), rr * 0.8 * math.sin(a), nz + 0.05), (cx + rr * 1.22 * math.cos(a), rr * 0.9 * math.sin(a), hz), (cx + rr * 1.05 * math.cos(a), rr * 0.8 * math.sin(a), hz + (1 - hz) * 0.75)], 0.006, g, res=4) for a in (0.35, pi - 0.35)]
    if t == 3: q = random.Random(7); w.o += [torus(n_ * 1.4 + 0.004, 0.007, g, 40, 10, loc=(cx, 0, nz)), torus(rr * 1.2, 0.0045, glow(col, 5), 80, 8, loc=(cx, 0, hz), rot=(1.15, 0.3, 0))] + [place(shard(0.075, 0.014, M(col, 0, 0.1, 6, 0, 0.2, emit=1.4, coat=0.7), 6, i), loc=(cx + rr * 1.32 * math.cos(a), rr * 1.0 * math.sin(a), hz - 0.03 + 0.03 * math.sin(a * 2)), rot=(0.2 * math.sin(a), 0.3 * math.cos(a), 0)) for i, a in enumerate([0.3 + 2 * pi * i / 6 for i in range(6)])]
    if t == 4: w.o += [torus(n_ * 1.4 + 0.004, 0.008, g, 40, 10, loc=(cx, 0, nz - z)) for z in (0.0, 0.05)] + [torus(rr * 1.16, 0.011, g, 90, 12, loc=(cx, 0, hz - 0.02), rot=(0.22, 0, 0))] + [lathe([(0.0115, 0), (0.008, 0.02), (0, 0.05)], g, 14, loc=(cx + rr * 1.16 * math.cos(a), rr * 1.13 * math.sin(a), hz - 0.02 + rr * 0.25 * math.sin(a))) for a in [2 * pi * i / 10 for i in range(10)]] + [gm(0.013, (cx + rr * 1.17 * math.cos(a), rr * 1.16 * math.sin(a) - 0.008, hz - 0.02 + rr * 0.25 * math.sin(a))) for a in (-pi / 2, -pi / 2 + 0.75, -pi / 2 - 0.75)]
    if t == 5: w.o += [torus(n_ * 1.4 + 0.004, 0.008, g, 40, 10, loc=(cx, 0, nz)), torus(rr * 1.42, 0.0075, glow(col if name != 'w_schwarzloch' else '#ff8ad8', 4), 100, 10, loc=(cx, 0.03, hz), rot=(pi / 2, 0, 0))] + [lathe([(0.009, 0), (0.006, 0.015), (0, 0.045)], g, 14, rot=(0, pi / 2 - a, 0), loc=(cx + rr * 1.44 * math.cos(a), 0.03, hz + rr * 1.44 * math.sin(a))) for a in [2 * pi * i / 12 for i in range(12)]] + fluegelpaar(enamel('#F6F0FB'), g, (cx, max(0.02, n_), nz + 0.01), min(rr * 1.9, 0.24), 5, 0.75) + [gm(0.016, (cx, -n_ * 1.6 - 0.008, nz + 0.005), 2)]
    lo = -9 if name in GANZ else 1 - max(0.42, min(0.62, (1 - nz) * 1.9)); return w.o, 0, 0, dict(roll=38, ab=lo)
GANZ = dict(w_wind=(0.40, 0.03, 0.72, 0.0, 0.17), w_schwarzloch=(0.37, 0.05, 0.66, 0.0, 0.27)) # Hals, Griffstärke, Kopfmitte, Seite, Kopfgröße (gemessen)
def buch(w, t, col):
    """Das Wasserbuch: Riemen, Beschläge, Kristalle, Goldrahmen oder Flügel je Güte"""
    P = w.P; a, b = P.min(0), P.max(0); c = Vector([float(q) for q in (a + b) / 2]); hx, hy, hz = [float(q) / 2 for q in (b - a)]; g = gold('#E8B040') if t >= 4 else steel('#c4ccd6', 0.22); o = w.o; bv = w.bvh; f = lambda x, z: (bv.ray_cast(Vector((c.x + x * hx, -3, c.z + z * hz)), Vector((0, 1, 0)))[0] or c + Vector((x * hx, -hy, z * hz))); E = [(x, z) for x in (-0.8, 0.8) for z in (-0.84, 0.84)]; jw = M(col, 0, 0.06, 6, 0, 0.1, emit=0.9, coat=0.9)
    if t == 0: o += [tube([tuple(c + Vector(((hx + 0.012) * max(-1, min(1, 1.5 * math.cos(q))), (hy + 0.012) * max(-1, min(1, 1.5 * math.sin(q))), z * hz))) for q in [2 * pi * i / 48 for i in range(48)]], 0.013, M('#b8a078', 0, 0.95, 60, 0.8, 0), cyclic=True, res=3) for z in (-0.5, -0.44, 0.5, 0.56)]
    if t in (2, 4): o += [place(lathe([(0.075, -0.01), (0.07, 0.014), (0.03, 0.03), (0.022, 0.05 if t == 2 else 0.035), (0, 0.075 if t == 2 else 0.036)], g, 24), rot=(pi / 2, 0, 0), loc=f(x, z)) for x, z in E]
    if t == 4: o += [lump(0.036, jw, 0, 1, 0, 3, loc=f(x, z) + Vector((0, -0.045, 0))) for x, z in E] + [tube([tuple(f(x, z) + Vector((0, -0.01, 0))) for x, z in [(-0.8, -0.84), (-0.8, -0.3), (-0.8, 0.3), (-0.8, 0.84), (-0.3, 0.84), (0.3, 0.84), (0.8, 0.84), (0.8, 0.3), (0.8, -0.3), (0.8, -0.84), (0.3, -0.84), (-0.3, -0.84)]], 0.012, g, cyclic=True, res=3)]
    if t == 3: o += [place(shard(0.17, 0.035, M(col, 0, 0.1, 6, 0, 0.2, emit=1.2, coat=0.7), 6, i), loc=c + Vector((1.32 * hx * math.cos(q), -0.05, 1.18 * hz * math.sin(q))), rot=(0, pi / 2 - q, 0)) for i, q in enumerate([0.35 + pi / 3 * i for i in range(6)])] + [torus(1, 0.012, glow(col, 3), 100, 8, rot=(pi / 2, 0, 0), s=(1.2 * hx, 1.12 * hz, 1), loc=c + Vector((0, hy * 0.6, 0)))]
    if t == 5: o += fluegelpaar(enamel('#F6F0FB'), gold('#F0C060'), c + Vector((0, hy * 1.1, -0.1)), 0.86, 6, 0.95) + [torus(hz * 1.12, 0.013, glow(col, 3), 100, 10, loc=c + Vector((0, hy * 1.3, 0.05)), rot=(pi / 2, 0, 0))]
    return o, -24, 12, dict(roll=-8, zoom=1.02)
def aufrecht_stab(glb, t):
    w = aufrecht_roh(glb); o = w.o[0]; o.data.materials.clear(); tex = glb[:-4]; k_ = os.path.basename(tex); c = tolin(pixels(f'{S.ROOT}{tex}_col.webp')); m = pixels(f'{S.ROOT}{tex}_orm.webp'); l = c @ LUM; q = np.sqrt(np.maximum(c, 0)); mx, mn = q.max(-1), q.min(-1); col = np.array(S.lin(STAB[os.path.basename(tex)][0])); red = np.clip(((q[..., 0] - np.maximum(q[..., 1], q[..., 2])) / np.maximum(mx, 0.05) - (0.10 if k_ in ('w_eis', 'w_himmelslicht') else 0.42)) * (14 if k_ in ('w_eis', 'w_himmelslicht') else 6), 0, 1) * np.clip((mx - (0.45 if k_ in ('w_eis', 'w_himmelslicht') else 0.18)) * 8, 0, 1) * (1 - np.clip((m[..., 2] - 0.4) * 5, 0, 1) * (k_ in ('w_eis', 'w_himmelslicht'))); met = np.clip((m[..., 2] - 0.4) * 5, 0, 1) * (1 - red)
    f = np.clip(l / max(1e-3, float((l * met).sum() / max(1, met.sum()))), 0.12, 2.0) ** 0.75; tone = [None, None, '#a8b4c8', '#9cc8ec', '#e8b040', '#f4ecf6'][t]; out = c * (0.8 if t == 0 else 1.2)
    if tone: out = out * (1 - met[..., None]) + np.array(S.lin(tone)) * f[..., None] * met[..., None]
    if t == 5: hz_ = (1 - met) * (1 - red); out = out * (1 - 0.65 * hz_[..., None]) + np.array(S.lin('#e8ddd0')) * (np.clip(l / max(1e-3, float((l * hz_).sum() / max(1, hz_.sum()))), 0.2, 1.8) ** 0.7 * 0.65 * hz_)[..., None]
    k = [0.25, 0.7, 0.9, 1.3, 1.3, 1.6][t]; out = out * (1 - red[..., None]) + (col * (0.25 + 2.4 * l[..., None]) * k + 0.25 * k * np.clip(l - 0.3, 0, 1)[..., None]) * red[..., None]; nm = os.path.basename(tex); mt = S.mapped(save(f'{nm}_g{t}', tosrgb(np.clip(out, 0, 1))), f'{S.ROOT}{tex}_nrm.webp', f'{S.ROOT}{tex}_orm.webp')
    nt = mt.node_tree; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); e = nt.nodes.new('ShaderNodeTexImage'); e.image = bpy.data.images.load(save(f'{nm}_e{t}', tosrgb(np.clip(col * (l * red)[..., None] * 2.5, 0, 1)))); nt.links.new(e.outputs[0], p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = [0, 0.5, 0.9, 2.2, 1.6, 2.4][t]; o.data.materials.append(mt); return w
def aufrecht_roh(glb):
    ms, arm, new = S.load(glb); bpy.context.view_layer.update(); o = S.join([S.bake(x) for x in ms]); [bpy.data.objects.remove(x, do_unlink=True) for x in new]; P = np.array([v.co for v in o.data.vertices]); d = P.max(0) - P.min(0); z = int(d.argmax()); x, y = [a for a in range(3) if a != z]; q = P[:, z]; lo, hi = q.min(), q.max(); wd = lambda a, b: float(np.ptp(P[(q >= lo + (hi - lo) * a) & (q <= lo + (hi - lo) * b)][:, [x, y]], axis=0).max()); up = 1 if wd(0.7, 1) >= wd(0, 0.3) else -1
    R = Matrix(((0,) * 4,) * 4); R[0][x] = 1; R[1][y] = 1; R[2][z] = up; R[3][3] = 1
    if d[y] > d[x]: R[0][x], R[0][y], R[1][x], R[1][y] = 0, 1, 1, 0
    if R.to_3x3().determinant() < 0: R[0] = -R[0]
    o.data.transform(R); P = np.array([v.co for v in o.data.vertices]); a, b = P.min(0), P.max(0); k = 1 / (b[2] - a[2]); mid = P[P[:, 2] < a[2] + 0.5 * (b[2] - a[2])]; o.data.transform(Matrix.Scale(k, 4) @ Matrix.Translation((-float(np.median(mid[:, 0])), -float(np.median(mid[:, 1])), -a[2]))); P = np.array([v.co for v in o.data.vertices]); w = Wear(); w.o = [o]; w.P = P; w.bvh = tree(o)
    rs = [(i * 0.02, (lambda q_: float(np.percentile(np.hypot(q_[:, 0], q_[:, 1]), 90)) if len(q_) > 4 else 0.02)(P[(P[:, 2] >= i * 0.02) & (P[:, 2] < i * 0.02 + 0.02)])) for i in range(20, 50)]; base = sorted(r for _, r in rs[:12])[5]; w.nr = base; w.neck = next((z_ for z_, r in rs if z_ > 0.5 and r > base * 2.1), 0.8); return w

# ---------------------------------------------------------------- Lauf
SLOT = {'chest': chest, 'legs': legs, 'feet': feet, 'hands': hands, 'cloak': cloak, 'shoulder': shoulder, 'head': head}; PRE = {'trinket': trinket, 'flag': flag, 'ornament': ornament, 'ammo': ammo, 'upgrade': upgrade, 'fig': fig}
JOBS = {}
for f, (c1, c2) in PAL.items():
    g = re.match(r'^set_(.+)_(\w+)$', f)
    if g and g[2] in SLOT: JOBS[f] = (SLOT[g[2]], g[1])
    elif f.split('_')[0] in PRE: JOBS[f] = (PRE[f.split('_')[0]], f.split('_', 1)[1])
for z in ('totenkopf', 'krone', 'anker', 'welle', 'stern', 'marine'):
    for n in range(len(TUCH)): JOBS[f'flagtuch_{z}_{n}'] = (flagtuch, f'{z}_{n}')
for i in range(5): JOBS[f'armor_{i}'] = (chest, f'armor_{i}')
for i in ('seestiefel', 'kapitaensstiefel'): JOBS[f'piece_{i}'] = (feet, i)
for i in ('armschienen_leder', 'armschienen_stahl', 'beinschienen_leder', 'beinschienen_stahl', 'holzschild', 'eisenschild'): JOBS[f'piece_{i}'] = (piece, i)
for i in ('kopftuch', 'wollmuetze', 'kapitaenshut', 'eisenhelm', 'fliegerbrille', 'admiralshut'): JOBS[f'head_{i}'] = (head, i)
for n in [*KLINGEN, *FAUST, *STAB]:
    for t in range(6): JOBS[f'{n}_{t}'] = (waffe, (n, t))
for f, (fn, id) in JOBS.items():
    if ONLY and not any(re.fullmatch(o, f) for o in ONLY) or '--weiter' in args and os.path.exists(f'{OUT}/{f}.png'): continue
    try:
        if isinstance(id, tuple): # Waffe: Diagonale; Stäbe zeigen den Kopf, der Schaft läuft aus dem Bild
            objs, az, el, q = fn(*id); S.shoot(objs, f'{OUT}/{f}.png', az, el, q.get('roll', 0), q.get('zoom', 1.0), trim=False, ab=q.get('ab'))
        else: objs, az, el = fn(id, *PAL.get(f, ('#888888', '#d7ae52'))); S.shoot(objs, f'{OUT}/{f}.png', az, el, 0, 1.06, trim=False)
    except Exception as e: import traceback; print('FEHLER', f, repr(e), traceback.format_exc().splitlines()[-4:], flush=True)
    S.clear()
