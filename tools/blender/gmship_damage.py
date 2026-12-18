# 4.9.8c-3: Schadenskontrolle an Bord eines Gold-Master-Schiffs (nach gmship_fit.py geladen) – Lenzpumpe mit beweglichem Schwengel
# (eigener Knoten „pumpe_hebel“, Ursprung im Drehpunkt), Pumpdale und Speigatt, Plankenkiste mit gestapelten Eichenplanken im Unterdeck,
# Werkzeug für die Hand der Spielfigur (Hammer, Eimer; eigene Knoten, Ursprung im Griff). Lagen aus dem Bauplan (LY['damage']).

def _oak_plank(mb, c, hx, hy, hz, zone=Z_WOOD, yaw=0.0, pitch=0.0, roll=0.0):
    """Eichenplanke (Faser längs z der Planke) mit leicht gefasten Kanten über zwei Kisten"""
    R = (Matrix.Rotation(yaw, 3, 'Y') @ Matrix.Rotation(pitch, 3, 'X') @ Matrix.Rotation(roll, 3, 'Z'))
    box(mb, c, hx, hy, hz, 'wood', zone, 'plain', grain=2, R=R)

def pump_starboard(P):
    """4.9.8c-5: Pumpe auf Steuerbord gespiegelt (gebaut wird immer auf +x, die Backbord-Pumpe wird danach gespiegelt)"""
    fx = lambda v: [abs(v[0])] + list(v[1:])
    return dict(P, base=fx(P['base']), pivot=fx(P['pivot']), stand=fx(P['stand']), scupper=fx(P['scupper']))

def build_pump(mb, iron, P=None):
    """Lenzpumpe (Pumpenstock, Eisenbänder, Gabel, Auslauf), Pumpdale über das Deck und Speigatt in der Bordwand (P auf Steuerbord)"""
    P = P or LY['damage']['pump']
    bx, by, bz = P['base']; px, py, pz = P['pivot']; sx, sy, sz = P['scupper']
    H = py - by - 0.12
    # Sockel-Klotz (Fischung) und Pumpenstock (achteckig gedrechselt, 0,34 m)
    box(mb, V(bx, by + 0.05, bz), 0.27, 0.05, 0.27, 'wood', Z_TAR, 'plain', grain=0)
    lathe(mb, [(0.2, 0.0), (0.17, 0.12), (0.165, H - 0.04), (0.19, H)], 8, M_at(V(bx, by + 0.1, bz)), 'wood', Z_VARNISH, 'plain', caps=(False, False))
    # Eisenbänder
    for f in (0.3, 0.84):
        lathe(iron, [(0.178, -0.035), (0.181, 0.0), (0.178, 0.035)], 8, M_at(V(bx, by + 0.1 + H * f, bz)), 'iron', Z_IRON, 'iron', caps=(False, False))
    # Kappe mit Öffnung für die Kolbenstange
    lathe(mb, [(0.19, 0.0), (0.2, 0.05), (0.06, 0.05)], 8, M_at(V(bx, by + 0.1 + H, bz)), 'wood', Z_BLACK, 'plain', caps=(False, False))
    # Gabel (zwei Eisenwangen) und Achsbolzen quer (x) im Drehpunkt
    for sd in (-1, 1):
        box(iron, V(px + sd * 0.075, py - 0.06, pz), 0.012, 0.11, 0.05, 'iron', Z_IRON, 'iron', grain=1)
    tube(iron, [V(px - 0.11, py, pz), V(px + 0.11, py, pz)], 0.022, 6, 'iron', Z_IRON, 'iron', caps=True)
    # Auslauf (Bleirohr) zur Bordseite, leicht fallend
    ay = by + 0.55
    tube(iron, [V(bx + 0.17, ay, bz), V(bx + 0.34, ay - 0.04, bz), V(bx + 0.43, ay - 0.13, bz)], 0.05, 6, 'iron', Z_TAR, 'iron')
    # Pumpdale: flache Rinne auf dem Deck bis zum Wassergang (Seitenbretter 9 cm, begehbar), Boden dunkel vom Wasser
    x0, x1 = bx + 0.4, sx - 0.42
    box(mb, V((x0 + x1) / 2, by + 0.012, bz), (x1 - x0) / 2, 0.012, 0.1, 'wood', Z_TAR, 'plain', grain=0)
    for sd in (-1, 1):
        box(mb, V((x0 + x1) / 2, by + 0.045, bz + sd * 0.09), (x1 - x0) / 2, 0.045, 0.014, 'wood', Z_WOOD, 'plain', grain=0)
    box(mb, V(x0 - 0.012, by + 0.045, bz), 0.012, 0.045, 0.1, 'wood', Z_WOOD, 'plain', grain=2)
    # Speigatt: Bleirohr durch die Bordwand mit Lippe außen (dort tritt der Strahl aus)
    tube(iron, [V(x1 - 0.05, by + 0.05, bz), V(sx - 0.02, sy, sz), V(sx + 0.1, sy - 0.03, sz)], 0.055, 6, 'iron', Z_TAR, 'iron')
    lathe(iron, [(0.055, 0.0), (0.085, 0.012), (0.055, 0.025)], 6, M_axis(V(sx + 0.1, sy - 0.03, sz), (1, -0.25, 0)), 'iron', Z_IRON, 'iron', caps=(False, False))

def build_pump_lever(P=None):
    """Schwengel als eigener Knoten: Ursprung im Drehpunkt (Achse x), Arm nach achtern (−z) mit Quergriff, kurzer Arm mit Kolbenstange"""
    P = P or LY['damage']['pump']
    L = P['leverLen']
    mb = MB('pumpe_hebel')
    # Hauptarm (Eiche, verjüngt) – leicht nach oben gebogen
    beam(mb, V(0, 0, 0.32), V(0, 0.02, -L * 0.5), 0.085, 0.1, 'wood', Z_VARNISH, 'plain', up=(0, 1, 0))
    beam(mb, V(0, 0.02, -L * 0.5), V(0, 0.07, -L), 0.07, 0.085, 'wood', Z_VARNISH, 'plain', up=(0, 1, 0))
    # Quergriff (gedrechselt) und Eisenkappen
    lathe(mb, [(0.0, -0.3), (0.03, -0.3), (0.034, -0.24), (0.032, 0.24), (0.03, 0.3), (0.0, 0.3)], 8, M_axis(V(0, 0.07, -L - 0.02), (1, 0, 0)), 'wood', Z_WOOD, 'plain')
    for sd in (-1, 1):
        lathe(mb, [(0.0, -0.02), (0.036, -0.02), (0.036, 0.02), (0.0, 0.02)], 8, M_axis(V(sd * 0.31, 0.07, -L - 0.02), (1, 0, 0)), 'iron', Z_IRON, 'iron')
    # Eisenbeschlag am Drehpunkt und Kolbenstange am kurzen Arm (taucht in den Stock)
    box(mb, V(0, 0, 0), 0.05, 0.06, 0.09, 'iron', Z_IRON, 'iron', grain=2)
    tube(mb, [V(0, 0.02, 0.28), V(0, -0.24, 0.28)], 0.018, 6, 'iron', Z_IRON, 'iron', caps=True)
    lathe(mb, [(0.0, -0.025), (0.03, -0.025), (0.03, 0.025), (0.0, 0.025)], 8, M_axis(V(0, 0.0, 0.28), (1, 0, 0)), 'iron', Z_IRON, 'iron')
    return mb, V(*P['pivot'])

def build_crate(mb):
    """Plankenkiste im Unterdeck: offene Kiste mit Eisenwinkeln und Tauhenkeln, Eichenplanken gestapelt, drei lehnen an der Wegerung"""
    K = LY['damage']['crate']
    cx, cy, cz = K['base']; hx, hz, h = K['hx'], K['hz'], K['h']
    sd = 1 if cx > 0 else -1
    t = 0.035
    # Boden und vier Wände (Bretter quer), Kanten dunkel
    box(mb, V(cx, cy + 0.03, cz), hx, 0.03, hz, 'wood', Z_TAR, 'plain', grain=2)
    for k in range(2):
        y = cy + 0.06 + (h - 0.06) * (k + 0.5) / 2
        hh = (h - 0.06) / 4 - 0.004
        for s in (-1, 1):
            box(mb, V(cx + s * (hx - t), y, cz), t, hh, hz, 'wood', Z_WOOD, 'plain', grain=2)
            box(mb, V(cx, y, cz + s * (hz - t)), hx - 2 * t, hh, t, 'wood', Z_WOOD, 'plain', grain=0)
    # Eisenwinkel an den Ecken (oben, über Eck)
    for az in (-1, 1):   # zur Gangseite (zur Mitte des Schiffs)
        box(mb, V(cx - sd * (hx + 0.004), cy + h - 0.05, cz + az * (hz - 0.06)), 0.006, 0.05, 0.065, 'iron', Z_IRON, 'iron', grain=1)
    # Tauhenkel an den Stirnseiten
    for az in (-1, 1):
        pts = [V(cx + 0.14 * math.cos(a), cy + h - 0.16 - 0.08 * math.sin(a), cz + az * (hz + 0.035)) for a in [i * math.pi / 4 for i in range(5)]]
        tube(mb, pts, 0.016, 4, 'wood', Z_ROPE, 'rope')
    # Planken gestapelt (sichtbar die oberen drei von fünf Lagen), je drei Planken, abwechselnd leicht versetzt und verdreht (die oberste ragt über den Rand)
    pw, pt, pl = 0.105, 0.022, hz - 0.08
    for layer in range(2, 5):   # die unteren Lagen verdecken die Wände
        y = cy + 0.06 + pt + layer * (2 * pt + 0.006) + 0.17
        for j in range(3):
            off = (j - 1) * (2 * pw + 0.012) * 0.95
            jit = ((layer * 7 + j * 3) % 5 - 2) * 0.012
            _oak_plank(mb, V(cx + off, y, cz + jit), pw, pt, pl, Z_WOOD, yaw=((layer + j) % 3 - 1) * 0.02)
    # eine Planke liegt schräg über dem Stapel und der Stirnwand (zum Greifen), zwei lehnen neben der Kiste an der Wegerung (zwischen Kiste und Spant)
    yt = cy + 0.06 + pt + 4 * (2 * pt + 0.006) + 0.17 + pt
    beam(mb, V(cx - sd * 0.06, yt + pt + 0.004, cz - hz + 0.1), V(cx - sd * 0.06, cy + h + pt + 0.05, cz + hz + 0.15), 2 * pw, 2 * pt, 'wood', Z_VARNISH, 'plain', up=(0, 1, 0))
    lean = 0.2; ln = 1.24
    for k, zz in enumerate((cz + hz + 0.26, cz - hz - 0.26)):
        top_y = cy + ln * math.cos(lean)
        xw = ceil_x(zz, top_y) - 0.03
        bot = V(sd * (xw - ln * math.sin(lean)), cy + 0.01, zz)
        tip = V(sd * xw, top_y, zz)
        beam(mb, bot, tip, 2 * pw, 2 * pt, 'wood', Z_WOOD if k == 0 else Z_VARNISH, 'plain', up=(-sd, 0, 0))

def build_tools():
    """Werkzeug für die Hand (Ursprung im Griff, Stiel/Henkel entlang +y): Zimmermannshammer und Holzeimer mit Eisenreifen"""
    hm = MB('werkzeug_hammer')
    # Stiel (Esche, oval verjüngt), Kopf (Eisen) mit Klaue
    lathe(hm, [(0.0, -0.1), (0.015, -0.1), (0.017, -0.06), (0.016, 0.08), (0.013, 0.22), (0.014, 0.27), (0.0, 0.27)], 8, M_at(V(0, 0, 0)), 'wood', Z_VARNISH, 'plain')
    box(hm, V(0, 0.285, 0.0), 0.022, 0.022, 0.06, 'iron', Z_IRON, 'iron', grain=2)
    lathe(hm, [(0.0, 0.0), (0.024, 0.0), (0.026, 0.02), (0.0, 0.03)], 8, M_axis(V(0, 0.285, 0.055), (0, 0, 1)), 'iron', Z_IRON, 'iron')
    for sd in (-1, 1):
        beam(hm, V(sd * 0.008, 0.285, -0.055), V(sd * 0.012, 0.26, -0.11), 0.012, 0.02, 'iron', Z_IRON, 'iron', up=(0, 1, 0))
    # Keil im Kopf, Lederwicklung am Griff
    tube(hm, [V(0, -0.08, 0), V(0, 0.02, 0)], 0.019, 8, 'wood', Z_TAR, 'plain')
    em = MB('werkzeug_eimer')
    # Eimer: Daubenkörper (Holz), drei Eisenreifen, Boden; Bügel (Eisen) – Ursprung im Bügel, Eimer hängt nach unten
    yb = -0.53
    lathe(em, [(0.0, yb), (0.13, yb), (0.135, yb + 0.012), (0.158, yb + 0.3), (0.162, yb + 0.31)], 14, M_at(V(0, 0, 0)), 'wood', Z_WOOD, 'plain', caps=(True, False))
    lathe(em, [(0.15, yb + 0.31), (0.146, yb + 0.3), (0.124, yb + 0.03), (0.124, yb + 0.03)], 14, M_at(V(0, 0, 0)), 'wood', Z_TAR, 'plain', caps=(False, False))
    for f in (0.05, 0.16, 0.27):
        r = 0.13 + (0.158 - 0.13) * f / 0.3 + 0.004
        lathe(em, [(r, yb + f - 0.014), (r + 0.004, yb + f - 0.01), (r + 0.004, yb + f + 0.01), (r, yb + f + 0.014)], 14, M_at(V(0, 0, 0)), 'iron', Z_IRON, 'iron', caps=(False, False))
    pts = [V(0.165 * math.cos(a), yb + 0.27 + 0.42 * math.sin(a) * 0.62, 0) for a in [i * math.pi / 10 for i in range(11)]]
    tube(em, pts, 0.008, 6, 'iron', Z_IRON, 'iron')
    lathe(em, [(0.0, -0.05), (0.018, -0.05), (0.02, 0.0), (0.018, 0.05), (0.0, 0.05)], 8, M_axis(V(0, pts[5].y, 0), (1, 0, 0)), 'wood', Z_VARNISH, 'plain')
    return hm, em
