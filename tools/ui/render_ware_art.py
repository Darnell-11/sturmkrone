# Update 6.0 · Handelswaren und Prisenbeute als gerenderte Stillleben (Kontor, Siegesbild „Schiff geentert!“). Fässer, Kisten, Truhen, Säcke, Klingen und
# Taue sind die echten Modelle des Spiels; Barren, Kristalle, Tuch, Flaschen und Schmuck baut das Skript aus einfachen Körpern dazu.
# Aufruf: blender --background --python tools/ui/render_ware_art.py -- <Ausgabeordner> [--schnell] [name …]; danach py tools/ui/pack_stills.py <Ausgabeordner> public/ui/goods 256
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import still as S
from still_parts import *

args = sys.argv[sys.argv.index('--') + 1:]; OUT = os.path.abspath(args[0]); FAST = '--schnell' in args; ONLY = [a for a in args[1:] if not a.startswith('--')]
os.makedirs(OUT, exist_ok=True); S.studio(samples=20 if FAST else 96, size=256 if FAST else 512)
H, P, G, B = 'public/assets/world/harbor_496d/', 'public/assets/ships/props/', 'public/models/gear/', 'public/models/bosses/'
rnd = random.Random(7)

OAK, DARK, LINEN, GOLD, IRON = M('#7a5230', 0, 0.62, 22, 0.55), M('#4a3018', 0, 0.68, 22, 0.6), M('#d8c8a4', 0, 0.92, 60, 0.5, 0.2, weave=60), M('#dca33a', 1, 0.24, 30, 0.12, 0.6), M('#4c525a', 1, 0.42, 30, 0.35, 0.7)

# ---------------------------------------------------------------- Waren
def kanonenstahl():
    m = M('#8d98a6', 1, 0.34, 26, 0.3, 0.8); o = [bar(0.95, 0.27, 0.17, m, loc=(0, (i - 1) * 0.3, 0), rot=(0, 0, rnd.uniform(-0.05, 0.05))) for i in range(3)] + [bar(0.27, 0.95, 0.17, m, loc=((i - 0.5) * 0.33, 0, 0.175), rot=(0, 0, rnd.uniform(-0.06, 0.06))) for i in range(2)] + [bar(0.95, 0.27, 0.17, m, loc=(0.02, -0.02, 0.35), rot=(0, 0, 0.35))]; return o, 32, 26
def hartholz(): return [model(H + 'baumstamm.glb', 1.25, (0.02, 0.24, 0.0), (0, 0, 0.1))] + [box(1.25, 0.2, 0.13, OAK, 0.015, loc=(0.02 * i, -0.24 - 0.02 * i, 0.07 + 0.135 * i), rot=(0, 0, 0.06 * (-1) ** i)) for i in range(3)] + [box(1.15, 0.18, 0.12, M('#8f6238', 0, 0.6, 22, 0.5), 0.015, loc=(0, -0.46, 0.06), rot=(0, 0, -0.04))], 28, 18
def werkzeuge():
    st, wd = M('#9aa4ae', 1, 0.33, 40, 0.25, 0.8), M('#8a5a30', 0, 0.55, 30, 0.4); o = [lathe([(0, 0), (0.035, 0), (0.042, 0.3), (0.033, 0.75), (0.03, 1.05), (0, 1.05)], wd, 20, rot=(0, 0.72, 0), loc=(-0.42, -0.05, -0.02)), box(0.42, 0.15, 0.16, st, 0.03, loc=(0.24, -0.05, 0.75), rot=(0, 0.72, 0)), ]
    o += [tube([(0.45, 0, 0), (0.28, 0, 0.36), (0.05, 0, 0.62), (-0.1, 0, 0.78), (-0.16, 0, 0.98)], 0.03, IRON), tube([(0.2, 0.03, -0.02), (0.14, 0.03, 0.36), (0.02, 0.03, 0.62), (0.02, 0.03, 0.8), (-0.12, 0.03, 0.99)], 0.03, IRON), lathe([(0, 0), (0.05, 0), (0.05, 0.08), (0, 0.08)], st, 20, rot=(pi / 2, 0, 0), loc=(0.03, 0.05, 0.66))]
    n = 26; v = [(0.0, 0, 0)] ; saw = [(x, 0.08, z) for x, z in [(-0.62, 0.02), (0.3, 0.02), (0.3, 0.3), (-0.62, 0.14)]]; teeth = []
    for i in range(n): a = -0.62 + 0.92 * i / n; teeth += [(a, 0.08, 0.02), (a + 0.92 / n / 2, 0.08, -0.03)]
    q = teeth + [(0.3, 0.08, 0.02), (0.3, 0.08, 0.3), (-0.62, 0.08, 0.14)]; sb = S.mesh(q, [tuple(range(len(q)))], st, False); S.mod(sb, 'SOLIDIFY', thickness=0.014); o += [sb, torus(0.13, 0.045, wd, 40, 12, loc=(0.42, 0.08, 0.17), rot=(pi / 2, 0, 0), s=(1, 1, 1.3))]; return o, -14, 8
def schwefel(): y = M('#e2c22a', 0, 0.5, 30, 0.5, 0.5, coat=0.2); return sack(0.72, M('#8a7350', 0, 0.95, 70, 0.7, 0.2, weave=70), y, 2) + [shard(0.16 + rnd.random() * 0.14, 0.07, y, 6, i, loc=(0.42 + 0.13 * math.cos(i * 2.1), -0.3 + 0.16 * math.sin(i * 1.7), 0), rot=(rnd.uniform(-0.7, 0.7), rnd.uniform(-0.7, 0.7), i)) for i in range(7)] + [shard(0.2, 0.055, y, 6, 20 + i, loc=(0.1 * math.cos(i * 1.9), 0.1 * math.sin(i * 1.9), 0.72), rot=(rnd.uniform(-0.6, 0.6), rnd.uniform(-0.6, 0.6), i)) for i in range(5)], 10, 16
def obsidian(): m = M('#15121c', 0.1, 0.09, 5, 0.12, 0.7, coat=1.0); return [shard(h, r, m, 6, i + 3, loc=(x, y, -0.04), rot=(a, b, i)) for i, (h, r, x, y, a, b) in enumerate([(1.0, 0.17, 0, 0, 0.05, 0.05), (0.72, 0.14, -0.24, -0.05, 0.1, -0.42), (0.62, 0.13, 0.25, -0.02, 0.0, 0.5), (0.45, 0.12, 0.1, -0.24, 0.55, 0.2), (0.42, 0.11, -0.14, -0.26, 0.5, -0.3), (0.3, 0.1, 0.42, -0.22, 0.6, 0.8), (0.26, 0.09, -0.46, -0.2, 0.4, -0.9)])], 0, 12
def schmiedekohle():
    k, g = M('#17161a', 0.05, 0.42, 14, 0.7, 0.7), M('#ff5a14', 0, 0.6, 14, 0.4, 0.2, 3.2); o = crate(0.86, 0.6, 0.34, DARK)
    for i in range(46): t = math.sqrt(rnd.random()); a = rnd.random() * 2 * pi; o.append(lump(0.09 + rnd.random() * 0.06, g if i % 9 == 4 else k, 0.7, 2.4, i, 2, 1, loc=(0.38 * t * math.cos(a), 0.25 * t * math.sin(a), 0.3 + 0.2 * (1 - t) + 0.02 * (i % 3)), rot=(i, i * 2, 0)))
    return o + [lump(0.1, k, 0.7, 2.4, 60 + i, 2, 1, loc=(0.36 - 0.32 * i, -0.44 - 0.05 * (i % 2), 0.05)) for i in range(3)], 24, 20
def gewuerze():
    o = []
    for x, y, c, r in [(-0.36, 0.08, '#b8341c', 0.3), (0.34, 0.12, '#d8961c', 0.3), (0.0, -0.32, '#6b3a1c', 0.27)]:
        o += [lathe([(0, 0), (r * 0.55, 0), (r * 0.6, 0.03), (r * 0.95, 0.16), (r * 1.04, 0.24), (r * 0.98, 0.25), (r * 0.86, 0.17), (0, 0.1)], M('#7c4d28', 0, 0.5, 18, 0.4), loc=(x, y, 0)), heap(r * 0.93, 0.27, M(c, 0, 0.95, 120, 0.9, 0.3), x * 9, 0.022, loc=(x, y, 0.19))]
    o += [tube([(0.36 + 0.05 * i, -0.42 - 0.05 * i, 0.03), (0.52 + 0.05 * i, -0.24 - 0.06 * i, 0.03)], 0.024, M('#8a4a24', 0, 0.8, 30, 0.6), res=4) for i in range(3)] + [lump(0.045, M('#4a2a1a', 0, 0.7, 30, 0.6), 0.2, 3, i, 3, loc=(-0.32 - 0.1 * (i % 3), -0.36 - 0.08 * (i // 3), 0.04)) for i in range(5)]; return o, 0, 30
def stoffe(): return [fold(0.95, 0.62, 0.17, M(c, 0, 0.92, 50, 0.45, 0.15, weave=55), 3, i, loc=(0.02 * (-1) ** i, 0, 0.18 * i), rot=(0, 0, 0.05 * (-1) ** i)) for i, c in enumerate(['#8a8468', '#7a3a2c', '#c9b48a', '#4c6a52', '#b98a3e'])], 32, 20
def tuch(): return [roll(0.17, 1.05, M(c, 0, 0.88, 50, 0.4, 0.12, weave=50), 4, loc=l, rot=(0.4 * i, 0, 0.03 * i)) for i, (c, l) in enumerate([('#e4dcc6', (0, -0.18, 0.17)), ('#2c4470', (0, 0.18, 0.17)), ('#e9e2cf', (0.02, 0, 0.475))])] + [tube([(x, -0.36, 0.1), (x, -0.36, 0.2), (x, -0.18, 0.5), (x, 0.0, 0.66), (x, 0.2, 0.5), (x, 0.37, 0.2), (x, 0.3, 0.0), (x, 0, -0.01), (x, -0.3, 0.0)], 0.014, M('#b08a52', 0, 0.9, 60, 0.6), True) for x in (-0.3, 0.32)], 40, 16
def tee():
    leaf = M('#39461f', 0, 0.85, 90, 1.0, 0.4); o = crate(0.8, 0.6, 0.46, M('#94683a', 0, 0.6, 22, 0.5)) + [heap(0.31, 0.2, leaf, 4, 0.07, loc=(0, 0, 0.42), s=(1.18, 0.86, 1))]
    for i in range(150): t = math.sqrt(rnd.random()); a = rnd.random() * 2 * pi; o.append(place(S.mesh([(-0.035, 0, 0), (0, -0.011, 0.006), (0.035, 0, 0), (0, 0.011, 0.006)], [(0, 1, 2, 3)], M(['#4d5c28', '#2d381a', '#5e5a2a'][i % 3], 0, 0.8)), loc=(0.36 * t * math.cos(a), 0.26 * t * math.sin(a), 0.45 + 0.19 * (1 - t) + 0.02), rot=(rnd.random() * 2, rnd.random() * 2, i)))
    return o + [box(0.36, 0.012, 0.2, M('#c9b27a', 0, 0.85, 20, 0.3), 0.004, loc=(0, -0.325, 0.24)), lathe([(0, 0), (0.05, 0), (0.05, 0.008), (0, 0.008)], M('#9c2a1c', 0, 0.6), 24, loc=(0, -0.332, 0.24), rot=(pi / 2, 0, 0))], 28, 22
def wein(): return [model(H + 'fass.glb', 0.82, (-0.12, 0.1, 0.02), (0, pi / 2, 0.55)), model(H + 'kelch.glb', 0.46, (0.46, -0.34, 0))] + bottle(0.62, M('#143a1e', 0, 0.08, 5, 0, 0.1, 0, 1.0), '#d8c9a0', wax='#7a1420', loc=(0.24, -0.4, 0)), 6, 12
def seide(): m = M('#8c1f6e', 0.12, 0.28, 8, 0.12, 0.25, coat=0.25); return [roll(0.15, 0.95, m, 4, loc=(0, 0.06, 0.15)), roll(0.13, 0.9, M('#1f6e74', 0.12, 0.28, 8, 0.12, 0.25, coat=0.25), 4, loc=(0.03, 0.05, 0.41), rot=(0.5, 0, 0.05)), drape(0.62, m)] + [torus(0.155, 0.012, GOLD, loc=(x, 0.06, 0.15), rot=(0, pi / 2, 0)) for x in (-0.36, 0.36)], 30, 18
def drape(w, m):
    v, n, k = [], 40, 34
    for i in range(n + 1):
        x = -w / 2 + w * i / n
        for j in range(k + 1): t = j / k; fold_ = 0.045 * math.sin(i / n * 5 * pi + t * 1.2) * min(1, t * 1.6); v.append((x * (1 + 0.16 * t) - 0.02, -0.1 - 0.42 * t, 0.16 * (1 - t) ** 1.6 + 0.045 + fold_ * 0.75))
    o = S.mesh(v, [(i * (k + 1) + j, (i + 1) * (k + 1) + j, (i + 1) * (k + 1) + j + 1, i * (k + 1) + j + 1) for i in range(n) for j in range(k)], m); S.mod(o, 'SOLIDIFY', thickness=0.012); return o
def marineausruestung(): b = M('#223a66', 0, 0.86, 50, 0.4, 0.15, weave=55); return [fold(0.86, 0.6, 0.15, b, 3, i, loc=(0, 0.08, 0.155 * i)) for i in range(3)] + [model(P + 'kit_rope_coil_rigging_ultra.glb', 0.72, (0.12, 0.05, 0.47), (0, 0, 0.4)), model('public/models/world/anker.glb', 0.72, (-0.12, -0.42, 0.0), (0.5, 0, 0.15))] + [lathe([(0, 0), (0.035, 0), (0.04, 0.01), (0.02, 0.022), (0, 0.024)], GOLD, 20, loc=(0.34, -0.24, 0.07 + 0.15 * i), rot=(pi / 2, 0, 0)) for i in range(3)], 18, 18
def fechtklingen(): return [blade(B + 'devalois_rapier.glb', size=1.5, rot=(0, s * 0.72, 0), loc=(0, s * 0.04, 0)) for s in (-1, 1)], 0, 0
def luxusgueter(): return [model(H + 'prunktruhe.glb', 0.95, (0, 0.16, 0)), model(H + 'kelch.glb', 0.5, (-0.5, -0.24, 0))] + coins(16, 0.24, 0.05, 0.065, 3, (0.34, -0.34, 0)) + [lump(0.045, M('#f2ead8', 0, 0.16, 5, 0, 0.1, coat=1.0), 0, 1, 0, 3, loc=(-0.2 + 0.085 * i, -0.42 + 0.05 * math.sin(i * 0.9), 0.045)) for i in range(6)] + [gem(0.085, '#1c9a5a', loc=(0.12, -0.5, 0.07), rot=(0.5, 0.2, 0)), gem(0.07, '#c0202c', loc=(0.56, -0.44, 0.09), rot=(0.4, -0.3, 0))], 8, 20
def schiesspulver(): return [model(H + 'fass.glb', 0.86, (0, 0.12, 0)), heap(0.3, 0.17, M('#1b1b20', 0.1, 0.8, 130, 1.0, 0.5), 5, 0.02, loc=(0.38, -0.4, 0)), lathe([(0.386, 0.36), (0.392, 0.36), (0.394, 0.5), (0.388, 0.5)], M('#a32318', 0, 0.7, 20, 0.3), 64, loc=(0, 0.12, 0)), tube([(-0.12, -0.3, 0.02), (-0.3, -0.42, 0.02), (-0.5, -0.36, 0.03), (-0.62, -0.5, 0.02)], 0.018, M('#c9b48a', 0, 0.9, 80, 0.7)), lump(0.03, M('#ffae3a', 0, 0.5, 5, 0, 0, 9.0), 0.5, 3, 1, 2, loc=(-0.63, -0.5, 0.03))], 6, 14
def waffenkisten(): return crate(1.1, 0.55, 0.36, OAK) + [heap(0.3, 0.05, M('#b79a5a', 0, 0.95, 90, 1.0), 2, 0.05, loc=(0, 0, 0.27), s=(1.65, 0.8, 1))] + [blade(G + 'w_muskete.glb', size=1.3, rot=(0, pi / 2, 0.05 - 0.1 * i), loc=(0.03, -0.13 + 0.18 * i, 0.34)) for i in range(2)] + [blade(G + 'w_saebel.glb', size=0.98, rot=(0, pi / 2 - 0.05, 0.42), loc=(-0.02, 0.02, 0.44))], 26, 24
def medizin(): return bottle(0.62, M('#2a6e4a', 0, 0.08, 5, 0, 0.1, 0, 1.0), '#e8dcc0', loc=(-0.3, 0.08, 0)) + bottle(0.46, M('#7a4a16', 0, 0.08, 5, 0, 0.1, 0, 1.0), '#e8dcc0', fat=1.35, loc=(0.0, 0.16, 0)) + [lathe([(0, 0), (0.13, 0), (0.12, 0.05), (0.17, 0.12), (0.23, 0.27), (0.25, 0.3), (0.21, 0.3), (0.15, 0.13), (0, 0.1)], M('#c9c4b6', 0, 0.55, 12, 0.3), loc=(0.36, 0.0, 0)), lathe([(0, 0), (0.05, 0.01), (0.045, 0.08), (0.025, 0.2), (0.03, 0.42), (0, 0.44)], M('#c9c4b6', 0, 0.55, 12, 0.3), 24, loc=(0.35, 0.0, 0.12), rot=(0, 0.55, 0.3)), roll(0.09, 0.2, LINEN, 6, loc=(-0.06, -0.26, 0.09), rot=(0, 0, 0.5))] + [place(S.mesh([(0, 0, 0), (0.05, 0.03, 0.02), (0.13, 0, 0), (0.05, -0.03, 0.02)], [(0, 1, 2, 3)], M('#4f7a34', 0, 0.7)), loc=(0.2 + 0.05 * i, -0.28 + 0.04 * (i % 3), 0.02 + 0.01 * i), rot=(0.4, 0.2, i * 1.1)) for i in range(9)], 4, 16
def gold(): return coins(120, 0.52, 0.42, 0.115, 5), 0, 26
def verband(): return [roll(0.2, 0.42, LINEN, 7, loc=(-0.12, 0.05, 0.2), rot=(0, 0, 0.5)), roll(0.15, 0.32, M('#e4d8b8', 0, 0.92, 60, 0.5, 0.2, weave=60), 6, loc=(0.32, -0.14, 0.15), rot=(0, 0, -0.35)), strip()], 0, 22
def strip():
    n = 30; v = []; 
    for i in range(n + 1): t = i / n; x, y = -0.18 + 0.1 * t, -0.17 - 0.42 * t; z = 0.025 + 0.03 * math.sin(t * 9) * (1 - 0.3 * t); v += [(x - 0.17, y + 0.09, z), (x + 0.17, y - 0.09, z + 0.004)]
    o = S.mesh(v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n)], LINEN); S.mod(o, 'SOLIDIFY', thickness=0.014); return o
def rum(): return bottle(1.0, M('#6a2c08', 0, 0.07, 5, 0, 0.1, 0.05, 0.9), '#e2cfa0', wax='#241512', fat=1.15, loc=(-0.12, 0, 0)) + [model(H + 'krug.glb', 0.5, (0.36, -0.12, 0), (0, 0, 0.2))], 0, 8
def kaperbrief(): pa = M('#dcc48e', 0, 0.85, 14, 0.35, 0.35); return [scroll(1.05, 0.13, pa, loc=(0, 0.06, 0.13)), sheet(pa)] + wax(0.115, '#a3162a', loc=(0.16, -0.42, 0.045)) + [tube([(x, -0.07, 0.13), (x, 0.06, 0.262), (x, 0.19, 0.13), (x, 0.06, -0.002)], 0.012, M('#a3162a', 0, 0.6), True) for x in (-0.02, 0.02)], 0, 38
def sheet(m):
    v, n, k = [], 24, 24
    for i in range(n + 1):
        for j in range(k + 1): s, t = i / n, j / k; e = 0.012 * noise.noise(Vector((s * 8, t * 8, 2))) * (s in (0, 1) or t == 1); v.append((-0.46 + 0.92 * s + e, -0.06 - 0.62 * t + e, 0.02 + 0.03 * math.sin(s * 5) * t + 0.10 * max(0, t - 0.86) * 5))
    o = S.mesh(v, [(i * (k + 1) + j, (i + 1) * (k + 1) + j, (i + 1) * (k + 1) + j + 1, i * (k + 1) + j + 1) for i in range(n) for j in range(k)], m); S.mod(o, 'SOLIDIFY', thickness=0.008); ink = M('#3a2412', 0, 0.9); return S.join([S.bake(o)] + [box((0.62 if i % 3 else 0.5), 0.016, 0.004, ink, 0, loc=(-0.04 if i % 3 else 0, -0.2 - 0.07 * i, 0.047 + 0.004 * i)) for i in range(4)]) if False else o
def amulett():
    c = [(0.42 * math.sin(a) * (0.9 + 0.1 * math.cos(a)), 0, 0.52 + 0.46 * math.cos(a)) for a in [pi * (0.93 - 1.86 * i / 40) + pi * 0 for i in range(41)]]; o = chain([(x, y, z) for x, y, z in c], GOLD, 0.03, 0.0085)
    return o + [torus(0.2, 0.035, GOLD, loc=(0, 0, -0.16), rot=(pi / 2, 0, 0)), lathe([(0, 0), (0.2, 0), (0.2, 0.02), (0, 0.02)], M('#b07a24', 1, 0.35, 30, 0.3), loc=(0, 0.02, -0.16), rot=(pi / 2, 0, 0)), gem(0.135, '#E08A1E', loc=(0, -0.02, -0.16), rot=(pi / 2, 0, 0.3)), torus(0.04, 0.014, GOLD, loc=(0, 0, 0.08), rot=(pi / 2, 0, 0))] + [lathe([(0, 0), (0.022, 0.012), (0, 0.03)], GOLD, 12, loc=(0.2 * math.cos(a), -0.03, -0.16 + 0.2 * math.sin(a)), rot=(pi / 2, 0, 0)) for a in [pi / 4 * i for i in range(8)]], 0, 0
def siegelring():
    o = [torus(0.42, 0.07, GOLD, 96, 20, s=(1, 1, 1.5)), lathe([(0, 0), (0.2, 0), (0.25, 0.05), (0.27, 0.13), (0.24, 0.16), (0.215, 0.15), (0.2, 0.125), (0, 0.125)], GOLD, 64, loc=(0, -0.4, 0), rot=(pi / 2, 0, 0)), lathe([(0, 0), (0.2, 0), (0.17, 0.035), (0, 0.045)], M('#8a1420', 0, 0.12, 5, 0, 0.2, coat=1.0), 48, loc=(0, -0.52, 0), rot=(pi / 2, 0, 0))]
    crown = [(-0.1, -0.06), (-0.11, 0.07), (-0.05, 0.01), (0, 0.1), (0.05, 0.01), (0.11, 0.07), (0.1, -0.06)]; c = S.mesh([(x, 0, z) for x, z in crown], [tuple(range(7))], GOLD, False); S.mod(c, 'SOLIDIFY', thickness=0.02); o.append(place(c, loc=(0, -0.575, 0))); return o, 24, 26
def talisman():
    bone = M('#d9c9a2', 0, 0.55, 16, 0.5, 0.35); o = [lump(0.3, bone, 0.08, 1.2, 4, 5, s=(0.85, 0.42, 1.0), loc=(0, 0, 0)), *[torus(0.075, 0.02, DARK, loc=(s * 0.1, -0.125, 0.06), rot=(pi / 2, 0, 0)) for s in (-1, 1)], *[lump(0.05, M('#28b8a0', 0, 0.2, 5, 0, 0, 1.4, 0.6), 0, 1, 0, 3, loc=(s * 0.1, -0.125, 0.06)) for s in (-1, 1)]] + [box(0.025, 0.03, 0.07, DARK, 0.006, loc=(-0.075 + 0.05 * i, -0.115, -0.15)) for i in range(4)]
    o += [tube([(-0.12, 0, 0.26), (-0.3, 0, 0.55), (0, 0, 0.78), (0.3, 0, 0.55), (0.12, 0, 0.26)], 0.018, M('#5a3520', 0, 0.8, 60, 0.6))] + [lump(0.045, M(c, 0.1, 0.4, 10, 0.2), 0, 1, 0, 3, loc=(x, 0, z)) for x, z, c in [(-0.2, 0.41, '#b03a24'), (0.2, 0.41, '#b03a24'), (-0.24, 0.5, '#d9a441'), (0.24, 0.5, '#d9a441')]]
    for s in (-1, 0, 1): n = 16; v = [(w * 0.045 * math.sin(pi * min(1, t * 1.05)) ** 0.7, 0, -0.42 * t) for t in [i / n for i in range(n + 1)] for w in (-1, 1)]; f = S.mesh(v, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n)], M(['#1f6f86', '#c44a24', '#1f6f86'][s + 1], 0, 0.6, 60, 0.4, 0.2)); S.mod(f, 'SOLIDIFY', thickness=0.012); o.append(place(f, loc=(s * 0.13, 0.02, -0.26), rot=(0, -s * 0.28, 0)))
    return o, 0, 0
def schmucktruhe(): return [model(H + 'eisentruhe.glb', 1.0, (0, 0.16, 0))] + coins(18, 0.26, 0.06, 0.07, 9, (-0.28, -0.36, 0)) + chain([(0.1, -0.3, 0.03), (0.24, -0.42, 0.03), (0.44, -0.4, 0.03), (0.5, -0.26, 0.03)], GOLD, 0.03, 0.009) + [gem(0.08, '#7a2cc0', loc=(0.28, -0.34, 0.07), rot=(0.4, 0.3, 0)), torus(0.075, 0.02, GOLD, loc=(0.06, -0.48, 0.04), rot=(0.6, 0.2, 0))], 12, 18

ALL = 'kanonenstahl hartholz werkzeuge schwefel obsidian schmiedekohle gewuerze stoffe tuch tee wein seide marineausruestung fechtklingen luxusgueter schiesspulver waffenkisten medizin gold verband rum kaperbrief amulett siegelring talisman schmucktruhe'.split()
for name in ONLY or ALL:
    try:
        objs, az, el = globals()[name](); S.shoot(objs, f'{OUT}/{name}.png', az, el, 0, 1.08, trim=False)
    except Exception as e:
        import traceback; print('FEHLER', name, e, traceback.format_exc().splitlines()[-3:], flush=True)
    for o in list(bpy.data.objects):
        if o.type not in ('CAMERA', 'LIGHT'): bpy.data.objects.remove(o, do_unlink=True)
