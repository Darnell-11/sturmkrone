# 4.9.8c-7: dreistufige Masten aus dem Bauplan `LY['rig']['masts']` (src/entities/ship/mastPlan.ts) – Untermast mit Fuß, Keilen, Eisenbändern,
# Backen, Längs- und Quersalingen, Mars mit Gräting, gerundeter Vorderkante, Reling und Püttings-Jungfern, Eselshaupt; Marsstenge mit Saling und
# Eselshaupt; Bramstenge; konische Rahen mit Eisenbeschlägen, Fußpferden, Springpferden und Blöcken; Flaggenknopf, auf Stufe 5 eine Goldkrone.
#
# Gebaut wird im Fall-Raum eines Masts (Mast senkrecht bei z) und am Ende um den Fall gedreht (wie `mastPoint`). Knoten je Mast i:
#   mast{i}_unten   fest im Schiff: Untermast bis zum Eselshaupt, Mars, Backen, Salingen (bleibt beim Mastbruch stehen)
#   mast{i}_oben    fällt beim Mastbruch: Marsstenge, Saling, Bramstenge bis 1,03 h, Unter-, Mars- und Bramrah
#   mast{i}_topp    Flaggenknopf auf der kurzen Bramstenge (ohne Royals)
#   mast{i}_royal   Royal-Pfahl bis 1,2 h, Royal-Rah, Flaggenknopf (Segel-Stufe 4 – 5)
#   evo_gold_krone{i} / evo_gold_krone{i}r   Goldkrone auf dem jeweiligen Knopf (Rumpf-Stufe 5)
#   mast{i}_fern_unten / _fern_oben / _fern_royal   schlichte Fern-Fassung (zeigt das Spiel ab `GM_LOD.far`)

def RIG(): return LY['rig']

def n_yards():
    """Rahen unter der Royal-Rah: 3, bei kleinen Schiffen (L ≤ 16 m) 2 – wie `yardPlan`"""
    return 3 if L > 16 else 2

def mast_deck_y(z):
    return FTOPY if z > FZ0 else QTOPY if z < QZ1 else D

def _to_ship(mb, m, start=0):
    """Eckpunkte ab `start` vom Fall-Raum in den Schiffsraum drehen (um (0, D, z) um −rake)"""
    c, s = math.cos(m['rake']), math.sin(m['rake'])
    D0, z0 = m['D'], m['z']
    for i in range(start, len(mb.Vs)):
        x, y, z = mb.Vs[i]
        dy, dz = y - D0, z - z0
        mb.Vs[i] = (x, D0 + dy * c + dz * s, z0 - dy * s + dz * c)

# 4.9.8c-9: runde Rundhölzer (vorher 8 – 16 Seiten: bei 38° Glättungswinkel facettiert) – Untermast 24, Stengen 20 – 22, Rahen 20 Seiten;
# Eisenbänder mit eigenen, dichteren Ringen (liegen außen auf, Kanten scharf = gewichtete Normalen nur am Band)
SPAR_SIDES = {'lower': 24, 'top': 22, 'tg': 20, 'royal': 20, 'yard': 20, 'hoop': 24, 'band': 16}

def _spar(mb, z, y0, y1, r0, r1, sides, zone=Z_VARNISH, bulge=0.0, n=4):
    """Rundholz längs y bei (0, z) mit leichter Schwellung"""
    prof = []
    for k in range(n + 1):
        t = k / n
        prof.append((lerp(r0, r1, t) * (1 + bulge * math.sin(math.pi * t)), lerp(y0, y1, t)))
    lathe(mb, prof, sides, M_at(V(0, 0, z)), 'wood', zone, 'plain', caps=(True, True))

def _hoop(mb, z, y, r, h=0.07, sides=SPAR_SIDES['hoop']):
    lathe(mb, [(r - 0.006, -h / 2), (r + 0.014, -h / 2 + 0.01), (r + 0.014, h / 2 - 0.01), (r - 0.006, h / 2)], sides, M_at(V(0, y, z)), 'iron', Z_IRON, 'iron', caps=(False, False))

def _cap(mb, y, za, zb, w, h, sk):
    """Eselshaupt: Block über zwei Rundhölzern (za hinten, zb vorn) mit Eisenband"""
    zc = (za + zb) / 2; hl = (zb - za) / 2
    box(mb, V(0, y, zc), w, h / 2, hl, 'wood', Z_BLACK, 'plain', grain=2)
    for e in (-1, 1):
        box(mb, V(0, y, zc + e * (hl - 0.03 * sk)), w + 0.012, h / 2 + 0.012, 0.022 * sk, 'iron', Z_IRON, 'iron', grain=0)

def _yard(mb, y, z, w, r, sk, foot=True):
    """konische Rah mit Mittelstück, Eisenbändern, Fußpferden mit Springpferden, Blöcken und Hanger zum Mast"""
    n = 6 + int(round(2 * DET))
    pts = [V(lerp(-w / 2, w / 2, k / n), y, z) for k in range(n + 1)]
    tube(mb, pts, r, SPAR_SIDES['yard'], 'wood', Z_VARNISH, 'plain', caps=True, r_fn=lambda u: r * (1 - 0.5 * abs(2 * u - 1) ** 1.5))
    # Mittelstück (4.9.8c-9 rund statt achtkant) und Bänder
    lathe(mb, [(r * 1.08, -0.22 * sk), (r * 1.08, 0.22 * sk)], SPAR_SIDES['yard'], M_axis(V(-0.0, y, z), (1, 0, 0)), 'wood', Z_BLACK, 'plain', caps=(False, False))
    for xb in (-0.26 * sk, 0.26 * sk, -0.25 * w, 0.25 * w, -0.44 * w, 0.44 * w):
        rb = r * (1 - 0.5 * abs(2 * (xb / w + 0.5) - 1) ** 1.5) + 0.012
        lathe(mb, [(rb - 0.006, -0.03), (rb, -0.025), (rb, 0.025), (rb - 0.006, 0.03)], SPAR_SIDES['band'], M_axis(V(xb, y, z), (1, 0, 0)), 'iron', Z_IRON, 'iron', caps=(False, False))
    # Nock-Beschlag (Leesegel-Spierenbügel) und Blöcke an den Nocken
    for sd in (1, -1):
        xa = sd * (w / 2 - 0.12 * sk)
        lathe(mb, [(0.0, -0.03), (r * 0.62, -0.03), (r * 0.62, 0.03), (0.0, 0.03)], 8, M_axis(V(xa, y, z), (1, 0, 0)), 'iron', Z_IRON, 'iron')
        box(mb, V(sd * (w / 2 - 0.3 * sk), y - r - 0.09 * sk, z), 0.045 * sk, 0.085 * sk, 0.06 * sk, 'wood', Z_BLACK, 'plain', grain=1)
        box(mb, V(sd * 0.55 * sk, y - r - 0.07 * sk, z + 0.02), 0.04 * sk, 0.075 * sk, 0.055 * sk, 'wood', Z_BLACK, 'plain', grain=1)
    # Hanger (Kette) von der Mitte nach oben zum Mast
    tube(mb, [V(0, y + r, z - r * 0.4), V(0, y + r + 0.32 * sk, z - r - 0.12 * sk)], 0.025 * sk, 5, 'iron', Z_IRON, 'iron')
    if not foot: return
    # Fußpferde: hängen 0,75 m (× sk) unter der Rah von der Mitte zu den Nocken, Springpferde halten sie
    sag = 0.75 * min(1.25, sk)
    for sd in (1, -1):
        xs = [sd * lerp(0.35 * sk, w / 2 - 0.25 * sk, k / 8) for k in range(9)]
        fp = [V(x, y - r - sag * (0.35 + 0.65 * math.sin(math.pi * min(1.0, k / 8 * 1.1))) * (1 - 0.25 * (k / 8)), z + r * 0.9) for k, x in enumerate(xs)]
        fp[0] = V(xs[0], y - r * 0.6, z + r * 0.7); fp[-1] = V(xs[-1], y - r * 0.6, z + r * 0.7)
        tube(mb, fp, 0.017 * sk, 4, 'wood', Z_ROPE, 'rope')
        for k in (2, 4, 6):
            tube(mb, [V(fp[k].x, y, z + r * 0.85), fp[k]], 0.012 * sk, 3, 'wood', Z_ROPE, 'rope')

def _truck(mb, y, z, r):
    lathe(mb, [(0.0, 0.0), (r * 1.9, 0.0), (r * 2.1, 0.05), (r * 1.9, 0.11), (0.0, 0.12)], 10, M_at(V(0, y, z)), 'wood', Z_BLACK, 'plain')

def _crown(mb, y, z, r):
    """Goldkrone auf dem Flaggenknopf: Reif mit fünf Zacken und Kugeln"""
    R = max(0.12, r * 2.4)
    lathe(mb, [(R * 0.82, 0.0), (R, 0.02), (R, 0.1), (R * 0.85, 0.12)], 14, M_at(V(0, y, z)), 'gold', Z_GOLD, 'carve', caps=(True, False))
    for k in range(5):
        a = k / 5 * 2 * math.pi
        p = V(math.cos(a) * R * 0.92, y + 0.1, z + math.sin(a) * R * 0.92)
        q = V(math.cos(a) * R * 1.05, y + 0.1 + R * 1.1, z + math.sin(a) * R * 1.05)
        tube(mb, [p, q], R * 0.13, 5, 'gold', Z_GOLD, 'plain', r_fn=lambda u: R * 0.13 * (1 - 0.55 * u))
        lathe(mb, [(0.0, -R * 0.12), (R * 0.12, -R * 0.06), (R * 0.12, R * 0.06), (0.0, R * 0.12)], 6, M_at(q), 'gold', Z_GOLD, 'plain')
    lathe(mb, [(0.0, 0.0), (R * 0.3, 0.02), (R * 0.22, R * 0.9), (0.0, R * 1.25)], 8, M_at(V(0, y + 0.08, z)), 'gold', Z_GOLD, 'plain')

def top_outline(m, n=12):
    """Umriss des Mars (Steuerbord-Hälfte von hinten nach vorn um die gerundete Vorderkante bis zur Mitte)"""
    hx, hz, zc = m['topHx'], m['topHz'], m['topZ']
    pts = [(hx, zc - hz)]
    zf0 = zc + hz * 0.3
    pts.append((hx, zf0))
    for k in range(1, n + 1):
        a = k / n * math.pi / 2
        pts.append((hx * math.cos(a), zf0 + (hz * 0.7) * math.sin(a)))
    return pts

def top_front(m, x):
    hx, hz, zc = m['topHx'], m['topHz'], m['topZ']
    u = clamp01(abs(x) / hx)
    return zc + hz * 0.3 + hz * 0.7 * math.sqrt(max(0.0, 1 - u * u))

def mast_lower(mb, m, gold):
    h = m['h']; z = m['z']; sk = clamp(h / 23, 0.6, 1.6)
    rD, rH = m['rDeck'], m['rHead']; ty = m['topY']; cy = m['capY']
    deck = mast_deck_y(z)
    sides = SPAR_SIDES['lower']
    # Untermast vom Boden des Unterdecks bis ins Eselshaupt (leichte Schwellung)
    lathe(mb, [(rD * 1.03, m['footY']), (rD, deck)], sides, M_at(V(0, 0, z)), 'wood', Z_VARNISH, 'plain', caps=(True, False))
    prof = []
    for k in range(6):
        t = k / 5
        prof.append((lerp(rD, rH, t) * (1 + 0.04 * math.sin(math.pi * t)), lerp(deck, cy - 0.04, t)))
    lathe(mb, prof, sides, M_at(V(0, 0, z)), 'wood', Z_VARNISH, 'plain', caps=(False, True))
    rl = lambda y: lerp(rD, rH, clamp01((y - deck) / (cy - deck))) * (1 + 0.04 * math.sin(math.pi * clamp01((y - deck) / (cy - deck))))
    # Keile im Mastloch über dem Kragen
    nk = 12
    for k in range(nk):
        a = k / nk * 2 * math.pi
        R = Matrix.Rotation(-a, 3, 'Y')
        c = V(math.sin(a) * (rD + 0.035), deck + 0.27, z + math.cos(a) * (rD + 0.035))
        box(mb, c, 0.035, 0.06, 0.03, 'wood', Z_BLACK, 'plain', grain=1, R=R)
    # Eisenbänder alle 1,35 m (1,2 – 1,5 m)
    y = deck + 1.0
    while y < ty - 0.7 - 0.12 * h * 0.1:
        _hoop(mb, z, y, rl(y))
        y += 1.35
    # Backen (Mastbacken) beidseits unter dem Mars, unten auslaufend
    yb0 = ty - max(1.5, 0.075 * h); yb1 = ty - 0.16 * sk
    for sd in (1, -1):
        r0 = rl(yb0); r1 = rl(yb1)
        beam(mb, V(sd * (r0 + 0.03), yb0, z), V(sd * (r1 + 0.04 * sk), yb1, z), 2.0 * r1, 0.075 * sk, 'wood', Z_BLACK, 'plain', up=(1, 0, 0))
        beam(mb, V(sd * (r0 + 0.02), yb0 - 0.55 * sk, z), V(sd * (r0 + 0.03), yb0 + 0.02, z), 1.2 * r0, 0.05 * sk, 'wood', Z_BLACK, 'plain', up=(1, 0, 0))
    # Längssalinge auf den Backen, Quersalinge darüber
    za, zb = m['topZ'] - m['topHz'] * 0.92, m['topZ'] + m['topHz'] * 0.78
    for sd in (1, -1):
        beam(mb, V(sd * (rH + 0.07 * sk), ty - 0.11 * sk, za), V(sd * (rH + 0.07 * sk), ty - 0.11 * sk, zb), 0.1 * sk, 0.16 * sk, 'wood', Z_BLACK, 'plain', up=(0, 1, 0))
    for zc in (z - rH - 0.28 * sk, z + rH + 0.32 * sk, m['topZ'] + m['topHz'] * 0.55):
        hw = m['topHx'] * 0.95 if zc < m['topZ'] + m['topHz'] * 0.3 else (top_front(m, 0) - zc) / max(0.01, m['topHz'] * 0.7) * m['topHx'] * 0.9
        hw = min(m['topHx'] * 0.95, max(rH + 0.3, hw))
        beam(mb, V(-hw, ty - 0.02 * sk, zc), V(hw, ty - 0.02 * sk, zc), 0.09 * sk, 0.1 * sk, 'wood', Z_BLACK, 'plain', up=(0, 1, 0))
    # Mars: Gräting aus Längslatten mit Lücken, Lubber-Loch um Mast und Stengenfuß, Randbalken um die gerundete Vorderkante
    yp = ty + 0.06 * sk
    hole_x = rH + 0.38 * sk; hole_z0 = z - rH - 0.42 * sk; hole_z1 = m['tm']['z'] + m['tm']['r0'] + 0.4 * sk
    step = 0.15 * max(1.0, sk * 0.85)
    x = -m['topHx'] + 0.1
    while x < m['topHx'] - 0.08:
        z0 = m['topZ'] - m['topHz'] + 0.06; z1 = top_front(m, x) - 0.08
        if z1 > z0 + 0.1:
            segs = [(z0, z1)] if abs(x) > hole_x else [(z0, hole_z0), (hole_z1, z1)]
            for a, b in segs:
                if b - a > 0.08: box(mb, V(x, yp, (a + b) / 2), 0.045 * sk, 0.025 * sk, (b - a) / 2, 'wood', Z_DECK, 'plain', grain=2)
        x += step
    for zq in (m['topZ'] - m['topHz'] * 0.5, m['topZ'] + m['topHz'] * 0.25):
        hw = m['topHx'] * 0.96 if zq < m['topZ'] + m['topHz'] * 0.3 else m['topHx'] * 0.9
        for a, b in ((-hw, -hole_x), (hole_x, hw)) if hole_z0 < zq < hole_z1 else ((-hw, hw),):
            box(mb, V((a + b) / 2, yp - 0.04 * sk, zq), (b - a) / 2, 0.02 * sk, 0.035 * sk, 'wood', Z_BLACK, 'plain', grain=0)
    half = top_outline(m)
    ring = half + [(-px, pz) for px, pz in reversed(half[:-1])]
    for (x0, z0), (x1, z1) in zip(ring, ring[1:]):
        beam(mb, V(x0, yp, z0), V(x1, yp, z1), 0.1 * sk, 0.13 * sk, 'wood', Z_BLACK, 'plain', up=(0, 1, 0), ext0=0.04 * sk, ext1=0.04 * sk)
    beam(mb, V(-m['topHx'], yp, m['topZ'] - m['topHz']), V(m['topHx'], yp, m['topZ'] - m['topHz']), 0.1 * sk, 0.13 * sk, 'wood', Z_BLACK, 'plain', up=(0, 1, 0), ext0=0.04, ext1=0.04)
    # Reling achtern und an den hinteren Seiten: Pfosten, Handlauf (Gold-Kappen auf Stufe 5)
    yr = yp + 0.06 * sk; hr = 0.85
    zr = m['topZ'] - m['topHz'] + 0.04
    posts = [(-m['topHx'] + 0.05, zr), (-m['topHx'] * 0.5, zr), (0.0, zr), (m['topHx'] * 0.5, zr), (m['topHx'] - 0.05, zr),
             (-m['topHx'] + 0.05, m['topZ'] - m['topHz'] * 0.2), (m['topHx'] - 0.05, m['topZ'] - m['topHz'] * 0.2)]
    for px, pz in posts:
        lathe(mb, [(0.045 * sk, 0.0), (0.03 * sk, 0.08), (0.028 * sk, hr - 0.06), (0.04 * sk, hr)], 6, M_at(V(px, yr, pz)), 'wood', Z_BLACK, 'plain')
        lathe(gold, [(0.0, 0.0), (0.05 * sk, 0.0), (0.06 * sk, 0.04), (0.0, 0.1 * sk)], 8, M_at(V(px, yr + hr, pz)), 'gold', Z_GOLD, 'plain')
    for sd in (1, -1):
        tube(mb, [V(sd * (m['topHx'] - 0.05), yr + hr - 0.02, m['topZ'] - m['topHz'] * 0.2), V(sd * (m['topHx'] - 0.05), yr + hr - 0.02, zr), V(0, yr + hr - 0.02, zr)], 0.03 * sk, 5, 'wood', Z_BLACK, 'plain')
        tube(mb, [V(sd * (m['topHx'] - 0.05), yr + hr * 0.5, m['topZ'] - m['topHz'] * 0.2), V(sd * (m['topHx'] - 0.05), yr + hr * 0.5, zr), V(0, yr + hr * 0.5, zr)], 0.018 * sk, 4, 'wood', Z_ROPE, 'rope')
    # Püttings-Jungfern am Mars-Rand mit Püttings (Eisen) hinunter zum Mast
    for f in m['futtock']:
        for sd in (1, -1):
            dc = V(sd * f['x'], f['y'] + 0.06, f['z'])
            lathe(mb, [(0.0, -0.045), (0.085 * sk, -0.035), (0.085 * sk, 0.035), (0.0, 0.045)], 7, M_axis(dc, (1, 0, 0)), 'wood', Z_TAR, 'plain')
            tube(mb, [dc + V(0, -0.08 * sk, 0), V(sd * f['x'], yp - 0.1, f['z']), V(sd * (rl(ty - 1.3 * sk) + 0.03), ty - 1.3 * sk, z + (f['z'] - z) * 0.4)], 0.018 * sk, 4, 'iron', Z_IRON, 'iron')
    # Eselshaupt über Untermast und Marsstenge
    tm = m['tm']
    _cap(mb, cy - 0.15 * sk, z - rH - 0.1 * sk, tm['z'] + tm['r0'] + 0.1 * sk, max(rH, tm['r0']) + 0.08 * sk, 0.3 * sk, sk)
    lathe(gold, [(rH + 0.012, -0.05), (rH + 0.03, -0.03), (rH + 0.03, 0.03), (rH + 0.012, 0.05)], SPAR_SIDES['hoop'], M_at(V(0, ty - 0.5 * sk, z)), 'gold', Z_GOLD, 'iron', caps=(False, False))

def mast_upper(mb, m, low_end=True):
    h = m['h']; sk = clamp(h / 23, 0.6, 1.6)
    tm, tg = m['tm'], m['tg']
    # Marsstenge mit Schlossholz am Fuß
    _spar(mb, tm['z'], tm['y0'], tm['y1'], tm['r0'], tm['r1'], SPAR_SIDES['top'], bulge=0.03)
    box(mb, V(0, tm['y0'] + 0.12 * sk, tm['z']), tm['r0'] * 1.05, 0.12 * sk, tm['r0'] * 1.05, 'wood', Z_BLACK, 'plain', grain=1)
    for yy in (m['capY'] + 0.35 * sk, m['ctY'] - 0.5 * sk):
        _hoop(mb, tm['z'], yy, lerp(tm['r0'], tm['r1'], clamp01((yy - tm['y0']) / (tm['y1'] - tm['y0']))), 0.05, SPAR_SIDES['top'])
    # Saling: Längs- und Quersalinge
    ctY = m['ctY']; cx = m['ctHx']; r1 = tm['r1']
    for sd in (1, -1):
        beam(mb, V(sd * (r1 + 0.05 * sk), ctY - 0.05, tm['z'] - 0.6 * sk), V(sd * (r1 + 0.05 * sk), ctY - 0.05, tm['z'] + 0.7 * sk), 0.07 * sk, 0.12 * sk, 'wood', Z_BLACK, 'plain', up=(0, 1, 0))
    for dz in (-0.3 * sk, 0.32 * sk):
        pts = [V(-cx, ctY + 0.08, tm['z'] + dz - 0.08 * sk), V(0, ctY + 0.03, tm['z'] + dz), V(cx, ctY + 0.08, tm['z'] + dz - 0.08 * sk)]
        tube(mb, pts, 0.045 * sk, 6, 'wood', Z_BLACK, 'plain', caps=True, r_fn=lambda u: 0.045 * sk * (1 - 0.35 * abs(2 * u - 1)))
    # Eselshaupt der Marsstenge
    _cap(mb, tm['y1'] - 0.1 * sk, tm['z'] - r1 - 0.07 * sk, tg['z'] + tg['r0'] + 0.07 * sk, max(r1, tg['r0']) + 0.06 * sk, 0.22 * sk, sk)
    # Bramstenge bis 1,03 h
    yl = m['D'] + h * 1.03
    rl_ = lerp(tg['r0'], tg['r1'], clamp01((yl - tg['y0']) / (tg['y1'] - tg['y0'])))
    _spar(mb, tg['z'], tg['y0'], yl, tg['r0'], rl_, SPAR_SIDES['tg'])
    # Rahen 0 – 2 (Unter-, Mars-, Bramrah)
    for y in m['yards'][:n_yards()]:
        _yard(mb, y['y'], y['z'], y['w'], y['r'], sk * (1 - 0.18 * y['k']))

def mast_topp(mb, gold, m):
    h = m['h']; tg = m['tg']; yl = m['D'] + h * 1.03
    r = lerp(tg['r0'], tg['r1'], clamp01((yl - tg['y0']) / (tg['y1'] - tg['y0'])))
    _truck(mb, yl - 0.02, tg['z'], r)
    _crown(gold, yl + 0.1, tg['z'], r)

def mast_royal(mb, gold, m):
    h = m['h']; sk = clamp(h / 23, 0.6, 1.6); tg = m['tg']; yl = m['D'] + h * 1.03
    r0 = lerp(tg['r0'], tg['r1'], clamp01((yl - tg['y0']) / (tg['y1'] - tg['y0'])))
    _spar(mb, tg['z'], yl - 0.05, tg['y1'], r0, tg['r1'], SPAR_SIDES['royal'])
    y = m['yards'][3]
    _yard(mb, y['y'], y['z'], y['w'], y['r'], sk * 0.5, foot=False)
    _truck(mb, tg['y1'] - 0.02, tg['z'], tg['r1'])
    _crown(gold, tg['y1'] + 0.1, tg['z'], tg['r1'])

def mast_far(lo, up, roy, m):
    h = m['h']; tm, tg = m['tm'], m['tg']
    lathe(lo, [(m['rDeck'], m['footY'] + 0.3 + (mast_deck_y(m['z']) - m['footY']) * 0.8), (m['rHead'], m['capY'])], 7, M_at(V(0, 0, m['z'])), 'wood', Z_VARNISH, 'plain', caps=(False, True))
    box(lo, V(0, m['topY'] + 0.05, m['topZ']), m['topHx'], 0.08, m['topHz'], 'wood', Z_BLACK, 'plain', grain=0)
    lathe(up, [(tm['r0'], tm['y0']), (tm['r1'], tm['y1'])], 6, M_at(V(0, 0, tm['z'])), 'wood', Z_VARNISH, 'plain', caps=(False, True))
    yl = m['D'] + h * 1.03
    lathe(up, [(tg['r0'], tg['y0']), (tg['r1'] * 1.2, yl)], 5, M_at(V(0, 0, tg['z'])), 'wood', Z_VARNISH, 'plain', caps=(False, True))
    for y in m['yards'][:n_yards()]:
        tube(up, [V(-y['w'] / 2, y['y'], y['z']), V(0, y['y'], y['z']), V(y['w'] / 2, y['y'], y['z'])], y['r'], 5, 'wood', Z_VARNISH, 'plain', r_fn=lambda u, r=y['r']: r * (1 - 0.45 * abs(2 * u - 1)))
    lathe(roy, [(tg['r1'] * 1.2, yl - 0.05), (tg['r1'], tg['y1'])], 4, M_at(V(0, 0, tg['z'])), 'wood', Z_VARNISH, 'plain', caps=(False, True))
    y = m['yards'][3]
    tube(roy, [V(-y['w'] / 2, y['y'], y['z']), V(y['w'] / 2, y['y'], y['z'])], y['r'], 4, 'wood', Z_VARNISH, 'plain')

def build_masts(gold_static):
    """alle Masten: {Knotenname: MB} im Schiffsraum; Gold an Mars-Reling und Mastbändern geht in `gold_static` (evo_gold)"""
    out = {}
    for m in RIG()['masts']:
        i = m['i']
        nd = {k: MB('mast%d_%s' % (i, k)) for k in ('unten', 'oben', 'topp', 'royal', 'fern_unten', 'fern_oben', 'fern_royal')}
        g_lo, g_hi, g_st = MB('evo_gold_krone%d' % i), MB('evo_gold_krone%dr' % i), MB('gold_mars%d' % i)
        mast_lower(nd['unten'], m, g_st)
        mast_upper(nd['oben'], m)
        mast_topp(nd['topp'], g_lo, m)
        mast_royal(nd['royal'], g_hi, m)
        mast_far(nd['fern_unten'], nd['fern_oben'], nd['fern_royal'], m)
        for mb in list(nd.values()) + [g_lo, g_hi, g_st]: _to_ship(mb, m)
        gold_static.extend(g_st)
        out.update({mb.name: mb for mb in nd.values()})
        out[g_lo.name] = g_lo; out[g_hi.name] = g_hi
        log('  Mast %d: unten %d · oben %d · topp %d · royal %d · fern %d Dreiecke' % (i, nd['unten'].tris(), nd['oben'].tris(), nd['topp'].tris(), nd['royal'].tris(),
            nd['fern_unten'].tris() + nd['fern_oben'].tris() + nd['fern_royal'].tris()))
    return out
