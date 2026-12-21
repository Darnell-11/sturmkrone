# 4.9.8c-4: Halter für Laternen und Props, Ausbau-Teile der 5-Stufen-Evolution und die Befestigungspunkte für das Spiel.
#
#  - build_mounts(mb): Sockel der Heck-Laternen auf der Heckreling (Mitte erhöht), Laternenpfosten am Bug, Hakenarm der Kajüten-Laterne,
#    Flaggenstock-Schuh auf dem Achterdeck, Steuer-Podest. Eigener Teil (nicht im Dach: bleibt in der Kajüte sichtbar).
#  - build_evo_*: eigene Knoten `evo_*` (das Spiel blendet sie je Rumpf-Stufe ein und wählt Material/Farbe je Stufe):
#      evo_patch  Stufe 1     alte Flickbretter mit rostigen Klammern auf der Außenhaut
#      evo_knees  Stufe 3–5   Eisenbänder am Vorsteven, Winkel-Knie unter den Kranbalken
#      evo_frames Stufe 3–5   Rahmen um die 16 Stückpforten (Holz / Messing / Gold)
#      evo_armor  Stufe 4     genietete Stahlplatten auf Seite und Schanzkleid, ausgespart um die 16 Leck-Sockel und die Rüsten
#      evo_gold   Stufe 5     Goldleisten auf den Berghölzern, Ranken an den Relingsenden der Kastelle
#  - gm_mounts(): Befestigungspunkte (Schiffs-Koordinaten wie das Spiel: x Steuerbord, y oben, z voraus) → src/data/gm/<klasse>_mounts.json
#  - audit_mounts(objs, m): prüft jeden Punkt per Strahl gegen die fertige Geometrie (≤ 1,5 cm)

def stern_lamps():
    """4.9.8c-5: Heck-Laternen aus dem Bauplan: (x, Sockelhöhe), Mitte leicht erhöht (Fregatte −2,45 / 0 / 2,45)"""
    return [(x, 0.22 if abs(x) < 1e-6 else 0.06) for x in sorted(p[0] for p in PT['sternLamps'])]
POST = dict(w=0.17, h=1.55)                    # Laternenpfosten am Bug
HELM_SCALE = 0.9                               # Steuerrad aus dem Pool (Meshy): Nabe 0,945 m über dem Podest
HELM_HUB = (0.0, 1.0505, 0.3727)               # Nabe im Modell (vor der Drehung um π)
HELM_DEPTH = 0.491                             # halbe Tiefe des Steuerstands im Modell
WALL = dict(hy0=-0.318, hy1=0.318, top=0.402, reach=0.634)   # Wandlaterne: Rückplatte (Modell, Ursprung Plattenmitte), Bügel oben, Tiefe
HOOK = dict(arm=0.46, drop=0.03)               # Hakenarm der Kajüten-Laterne
LOWER_HANG = [(-10.8, 2.15), (-6.0, -2.15), (2.4, 2.15), (7.2, -2.15)]   # (Balken z, x) im Unterdeck der Fregatte (abgenommen)
CREST_SCALE = 0.7


def stern_cap(x):
    """Oberkante (Mitte), Mitte und Tiefe der Kappe der Heckreling bei x"""
    yT = rail_y(-1.0)
    zo = gal_z(x, yT) - 0.045; zi = gal_z(x, yT, GAL_T) + 0.045
    return yT + 0.1, (zo + zi) / 2, zi - zo


def helm_frame():
    """Podest, Steuerstand, Kompasshaus und Glocke auf dem Achterdeck (alles aus dem Steuer-Punkt des Layouts)"""
    hm = V(*PT['helm'])
    hub_z = hm.z + 0.5                                         # Nabe wie bisher 0,5 m vor dem Steuermann
    origin_z = hub_z + HELM_HUB[2] * HELM_SCALE                # Modell um π gedreht: Nabe liegt achtern vom Ursprung
    ped_front = origin_z + HELM_DEPTH * HELM_SCALE
    pod = dict(z0=hm.z - 0.55, z1=ped_front + 0.03, hx=1.05, h=0.05)
    bin_z = pod['z1'] + 0.5
    zq = QZ1 - 0.07
    # 4.9.8c-5: Glocke vorn an der Brustwehr, im mittleren Geländer-Stück zwischen den Treppen; Kompasshaus vor dem Steuerstand.
    # Kurze Achterdecks (Schaluppe, Brigg): Kompasshaus an Backbord neben dem Podest, Glocke vorn auf der Back (Glockenstuhl)
    q = LY['quarter']; sxa = abs(q['stairX'][0]) - q['stairW'] / 2 - 0.08
    bell = dict(x=-min(1.1, sxa - 0.35), z=zq - 0.07, y=QTOPY, yaw=math.pi)
    bin_x = 0.0
    if bin_z + 0.35 > QZ1 - 0.15:
        # 5.0a-3: neben dem Podest, aber nie in der Antrittsfläche vor den Achterdeck-Treppen (1,15 m + Kompasshaus 0,27 m + 5 cm)
        bin_x = -(pod['hx'] + 0.4); bin_z = min(origin_z, QZ1 - 1.15 - 0.27 - 0.05)
    if bell['z'] - 0.84 < pod['z1'] + 0.1 or abs(bell['x']) < 0.5:
        f = LY['fore']; fxa = abs(f['stairX'][0]) - f['stairW'] / 2 - 0.08
        bell = dict(x=0.0, z=FZ0 + 0.14, y=FTOPY, yaw=0.0)
        if any(abs(m['z'] - (FZ0 + 0.56)) < 1.0 for m in LY['masts']): bell['x'] = -min(1.1, fxa - 0.35)
    bell['binx'] = bin_x
    return hm, hub_z, origin_z, pod, bin_z, bell


def bow_post():
    """Laternenpfosten auf der Back: 4.9.8c-7 mittschiffs achtern der Bugspriet-Beting (die Laterne hängt 0,63 m davor über der Beting)"""
    return V(0.0, FTOPY, max(FZ0 + 0.5, bitts_z() - 0.62))


def wall_points():
    """Wandlaternen, die am Rumpf hängen (die drei Masten setzt das Spiel): Mitte der Rückplatte und Richtung"""
    out = []
    bp = bow_post()
    out.append({'id': 'bug', 'p': [0.0, round(FTOPY + POST['h'] - 0.42, 4), round(bp.z + POST['w'] / 2, 4)], 'n': [0, 0, 1]})
    # Steuer: Innenhaut des Achterdeck-Schanzkleids (Steuerbord) auf Höhe des Steuermanns, Bügel 3 cm unter dem Handlauf
    hm = V(*PT['helm']); t = t_of(hm.z)
    yc = rail_y(t) - 0.03 - WALL['top']
    out.append({'id': 'steuer', 'p': [round(in_pt(t, yc, 'q').x, 4), round(yc, 4), round(hm.z, 4)], 'n': [-1, 0, 0]})
    # Kajütenfront: über den inneren Fenstern neben der Tür, zwischen Fenstersturz und Achterdeck-Stirn
    yc = (D + 2.05 + QTOPY - 0.32) / 2 + 0.02
    if yc - WALL['hy1'] < D + 2.06: yc = D + 2.06 + WALL['hy1']
    wins = cabin_windows()
    xw = (wins[0][0] + wins[0][1]) / 2 if wins else LY['quarter']['doorHalf'] + 0.35
    for sd in (-1, 1):
        out.append({'id': 'tuer_' + ('b' if sd < 0 else 's'), 'p': [round(sd * xw, 4), round(yc, 4), round(QZ1, 4)], 'n': [0, 0, 1]})
    return out


def cabin_hook():
    """Hakenarm an der Kajütenwand (Steuerbord, zwischen zwei Pilastern)"""
    kk = max(0, min(2, int((CAB_B - 0.45 - CAB_A - 0.6) / 1.2 - 0.5)))
    zc = CAB_B - 0.45 - 1.2 * (kk + 0.5)
    y = QTOPY - 0.5
    xw = cab_x(zc)
    return dict(wall=(round(xw, 4), round(y, 4), round(zc, 4)), eye=(round(xw - HOOK['arm'], 4), round(y - HOOK['drop'], 4), round(zc, 4)))


def lower_beam_bottom():
    return D - 0.1 - 0.22


def lower_hang():
    """Hängelaternen im Unterdeck (Balken z, x): Fregatte abgenommen; sonst je ~6 m eine an einem Balken, frei von Luke, Gräting, Masten"""
    if LY['id'] == 'fregatte': return LOWER_HANG
    lo = LY['lower']; hs = lo['stair']; gr = lo['grating']
    z0, z1 = lo['z0'] + 0.8, lo['z1'] - 0.8
    n = max(2, int(round((lo['z1'] - lo['z0']) / 6)))
    mz = [m['z'] for m in LY['masts']] + [p['z'] for p in lo.get('pillars', [])]
    ok = [b for b in LY['beams'] if z0 <= b <= z1 and not (hs['zBot'] - 0.35 <= b <= hs['zTop'] + 0.35)
          and not (gr['z0'] - 0.35 <= b <= gr['z1'] + 0.35) and all(abs(b - m) > 0.7 for m in mz)]
    picks = []
    for i in range(n):
        tz = lerp(z0, z1, (i + 0.5) / n)
        b = min(ok, key=lambda q: abs(q - tz))
        if b not in picks: picks.append(b)
    yb = lower_beam_bottom()
    return [(b, (1 if i % 2 == 0 else -1) * round(min(2.15, ceil_x(b, yb) * 0.5), 3)) for i, b in enumerate(sorted(picks))]


def build_mounts(mb):
    # Heck: Sockel auf der Kappe der Heckreling (Unterkante 2,2 cm in die gewölbte Kappe, Oberkante = Fuß der Laterne)
    for x, h in stern_lamps():
        ytop, zm, dep = stern_cap(x)
        hz = dep / 2 - 0.06
        y0 = ytop - 0.022
        box(mb, V(x, y0 + h / 2, zm), 0.2, h / 2, hz, 'wood', Z_BLACK, 'plain', grain=0)
        box(mb, V(x, y0 + h + 0.006, zm), 0.165, 0.006, hz - 0.025, 'iron', Z_IRON, 'iron', grain=0)
        if h > 0.1:
            for yy in (y0 + 0.035, y0 + h - 0.04):
                box(mb, V(x, yy, zm), 0.212, 0.016, hz + 0.012, 'gold', Z_GOLD, 'carve', grain=0)
    # Flaggenstock-Schuh: auf dem Achterdeck vor der Heckreling (die Kappe trägt jetzt die mittlere Laterne)
    en = V(*PT['ensign'])
    lathe(mb, [(0.0, 0.0), (0.12, 0.0), (0.1, 0.05), (0.075, 0.16), (0.06, 0.3), (0.0, 0.3)], 10, M_at(en), 'iron', Z_IRON, 'iron')
    # Laternenpfosten am Bug (auf der Back)
    c = bow_post()
    box(mb, c + V(0, POST['h'] / 2, 0), POST['w'] / 2, POST['h'] / 2, POST['w'] / 2, 'wood', Z_BLACK, 'plain', grain=1)
    lathe(mb, [(0.0, 0.0), (0.13, 0.0), (0.13, 0.05), (0.1, 0.08), (0.0, 0.16)], 4, M_at(c + V(0, POST['h'], 0), yaw=math.pi / 4), 'wood', Z_BLACK, 'plain')
    for yy in (0.25, POST['h'] - 0.2):
        box(mb, c + V(0, yy, 0), POST['w'] / 2 + 0.012, 0.03, POST['w'] / 2 + 0.012, 'iron', Z_IRON, 'iron', grain=0)
    box(mb, c + V(0, 0.06, 0), POST['w'] / 2 + 0.05, 0.06, POST['w'] / 2 + 0.05, 'wood', Z_BLACK, 'plain', grain=0)
    # Steuer-Podest (reicht nach vorn bis unter den Fuß des Steuerstands)
    # 4.9.8c-8: helles Podest-Brett ersetzt durch Meshy-Gräting (kit_deck_grating_ornate, module_mounts: Oberkante = Fuß des Steuerstands)
    # Kajüte: Hakenarm an der Steuerbord-Wand (Wandplatte, waagrechter Arm, Zierbogen, Öse unten an der Spitze)
    hk = cabin_hook()
    w = V(*hk['wall']); eye = V(*hk['eye'])
    tip = V(eye.x, w.y, eye.z)
    box(mb, w + V(-0.012, 0, 0), 0.012, 0.16, 0.07, 'iron', Z_IRON, 'iron', grain=1)
    beam(mb, w + V(-0.02, 0, 0), tip + V(-0.02, 0, 0), 0.035, 0.035, 'iron', Z_IRON, 'iron', up=(0, 1, 0))
    tube(mb, [w + V(-0.02, -0.14, 0), w + V(-0.16, -0.075, 0), w + V(-0.3, -0.018, 0)], 0.012, 5, 'iron', Z_IRON, 'iron')
    lathe(mb, [(0.0, eye.y - w.y), (0.014, eye.y - w.y), (0.014, -0.017), (0.0, -0.017)], 6, M_at(V(eye.x, w.y, eye.z)), 'iron', Z_IRON, 'iron')


# ---------------------------------------------------------------- 4.9.8c-8: modulare Meshy-Bausteine (InstancedMesh im Spiel)
# Eintrag je Instanz: [x, y, z, rx, ry, rz, sx, sy, sz] (Schiffsraum, Euler-Reihenfolge YXZ, Maßstab je Achse des Bausteins).
# Bausteine (Spielraum): Geländer 1,2 × 0,95 m (Länge x, unten y = 0), Knie 0,95 m hoch (Rückseite z = 0, ragt nach +z), Fries 1,0 × 0,143 m
# (Rückseite z = 0, Mitte in y), Taurolle ⌀ 0,8 m (unten y = 0), Gräting 1 × 1 × 0,08 m (unten y = 0).
MOD_LEN = {'balustrade': 1.2, 'filigree': 1.0, 'grating': 1.0}
MOD_H = {'balustrade': 0.95, 'knee': 0.95, 'filigree': 0.143, 'grating': 0.08}

def _r4(v): return round(float(v), 4)

def _row(out, kind, a, b, y, h, yaw=None, face=None):
    """Gerade Strecke a → b (x/z) in gleich lange Bausteine teilen; face = Richtung der Vorderseite (+z des Bausteins) in x/z"""
    dx, dz = b[0] - a[0], b[1] - a[1]
    ln = math.hypot(dx, dz)
    if ln < 0.25: return
    n = max(1, int(round(ln / MOD_LEN[kind])))
    if yaw is None:
        fx, fz = face if face else (-dz / ln, dx / ln)
        yaw = math.atan2(fx, fz)
    sx = ln / n / MOD_LEN[kind]
    for i in range(n):
        u = (i + 0.5) / n
        out.append([_r4(a[0] + dx * u), _r4(y), _r4(a[1] + dz * u), 0.0, _r4(yaw), 0.0, _r4(sx), _r4(h / MOD_H[kind]), 1.0])

def _poly(out, kind, pts, y, h, face_sign):
    """Polylinie (x, z) in Sehnen von etwa einer Baustein-Länge; face_sign wählt die Normale (links/rechts der Laufrichtung)"""
    tot = sum(math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) for i in range(len(pts) - 1))
    n = max(1, int(round(tot / MOD_LEN[kind])))
    acc = [0.0]
    for i in range(len(pts) - 1): acc.append(acc[-1] + math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]))
    def at(d):
        for i in range(len(pts) - 1):
            if d <= acc[i + 1] + 1e-9:
                u = (d - acc[i]) / max(1e-9, acc[i + 1] - acc[i])
                return (pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u)
        return pts[-1]
    q = [at(tot * k / n) for k in range(n + 1)]
    for i in range(n):
        a, b = q[i], q[i + 1]; dx, dz = b[0] - a[0], b[1] - a[1]; ln = math.hypot(dx, dz) or 1.0
        _row(out, kind, a, b, y, h, face=(-dz / ln * face_sign, dx / ln * face_sign))

def module_mounts():
    cls = LY['id']; q = LY['quarter']; f = LY['fore']
    bal, knee, grat, coil, fil = [], [], [], [], []
    # Brustwehr des Achterdecks (wie build_breast_rails); 4.9.8c-10: auch die Schaluppe (seit 4.9.8c-8 fehlte sie dort: offene Kante 2,7 m hoch)
    zq = QZ1 - 0.07; xb = bw_top(QZ1) - 0.05
    gaps = sorted((sx - q['stairW'] / 2 - 0.08, sx + q['stairW'] / 2 + 0.08) for sx in q['stairX'])
    for s0, s1 in free_ranges(-xb, xb, gaps):
        if s1 - s0 >= 0.2: _row(bal, 'balustrade', (s0, zq), (s1, zq), QTOPY, 0.95, yaw=0.0)
    zf = FZ0 + 0.07; xf = bw_top(FZ0) - 0.05
    fxa = abs(f['stairX'][0]) - f['stairW'] / 2 - 0.08; fxb = fxa + f['stairW'] + 0.16
    for s0, s1 in ((-xf, -fxb), (-fxa, fxa), (fxb, xf)):
        if s1 - s0 >= 0.2: _row(bal, 'balustrade', (s0, zf), (s1, zf), FTOPY, 0.9, yaw=math.pi)
    # Niedergangsluke: Geländer an beiden Seiten und an der Achterkante (Süll bleibt, Geländer steht auf ihm)
    hs = LY['lower']['stair']; hx = hs['w'] / 2; za, zb = hs['zBot'], hs['zTop']
    z_lo, z_hi = min(za, zb) - 0.06, max(za, zb) - 0.05
    for sd in (1, -1):
        _row(bal, 'balustrade', (sd * (hx + 0.06), z_lo), (sd * (hx + 0.06), z_hi), D + 0.12, 0.88, yaw=math.pi / 2 * sd)
    _row(bal, 'balustrade', (-hx - 0.06, za - 0.06), (hx + 0.06, za - 0.06), D + 0.12, 0.88, yaw=0.0)
    # Heckbalkon (Stern-Walk): Sehnen über die Docken-Linie von build_stern
    yb = up_base(-1.0).y
    pts = [(x, gal_z(x, yb) - 0.62 * (1 - (x / gal_xs(yb)) ** 6) + 0.06) for x in spaced(-gal_xs(yb) + 0.05, gal_xs(yb) - 0.05, 0.3)]
    _poly(bal, 'balustrade', pts, yb, 0.82, -1)
    # Knie an der Innenseite des Schanzkleids: statt der Klampen in der Kuhl und alle 1,6 m am Achterdeck (Rückseite an der Innenhaut)
    for z in cleat_spots():
        hgt = min(0.95, rail_y(t_of(z)) - D - 0.08)
        for sd in (1, -1):
            knee.append([_r4(sd * (bw_main(z) - 0.004)), _r4(D), _r4(z), 0.0, _r4(-sd * math.pi / 2), 0.0, 1.0, _r4(hgt / 0.95), 1.0])
    z = QZ1 - 0.9
    while z > -HL * 0.86:
        hgt = min(0.95, rail_y(t_of(z)) - QTOPY - 0.06)
        if hgt > 0.45:
            for sd in (1, -1):
                knee.append([_r4(sd * (bw_top(z) - 0.004)), _r4(QTOPY), _r4(z), 0.0, _r4(-sd * math.pi / 2), 0.0, 1.0, _r4(hgt / 0.95), 1.0])
        z -= 1.6
    # Gräting: Steuer-Podest (Oberkante = Fuß des Steuerstands) und Luke ins Unterdeck
    hm, hub_z, origin_z, pod, bin_z, bell = helm_frame()
    def tiles(x0, x1, z0, z1, y):
        nx = max(1, int(round((x1 - x0) / 1.0))); nz = max(1, int(round((z1 - z0) / 1.0)))
        for i in range(nx):
            for j in range(nz):
                grat.append([_r4(x0 + (x1 - x0) * (i + 0.5) / nx), _r4(y), _r4(z0 + (z1 - z0) * (j + 0.5) / nz), 0.0, 0.0, 0.0,
                             _r4((x1 - x0) / nx), 1.0, _r4((z1 - z0) / nz)])
    tiles(-pod['hx'], pod['hx'], pod['z0'], pod['z1'], QTOPY + pod['h'] - 0.08 + 0.002)
    gr = LY['lower']['grating']
    tiles(-gr['hx'], gr['hx'], gr['z0'], gr['z1'], D - 0.02 + ((centre_spec() or {}).get('hatch') or {}).get('h', 0.0))   # 4.9.8c-9: auf dem erhöhten Süll
    # Taurollen: je Nagelleiste eine Rolle vor der Leiste an Deck
    for s0, s1 in pin_rail_ranges():
        zc = (s0 + s1) / 2
        for sd in (1, -1):
            coil.append([_r4(sd * (bw_main(zc) - 0.5)), _r4(D + 0.002), _r4(zc), 0.0, _r4(0.7 * sd), 0.0, 1.0, 1.0, 1.0])
    # Gold-Fries (Stufe 5): schwarzer Kopf unter dem Handlauf außen, Stirnseite des Achterdecks, Stirnkante der Back, Heckreling, Kranz ums Wappen
    e = LY['entry']
    for sd in (1, -1):
        runs = free_ranges(-HL * 0.84, HL * 0.8, [(e['z'] - e['half'] - 0.25, e['z'] + e['half'] + 0.25)])
        for r0, r1 in runs:
            if r1 - r0 < 0.6: continue
            zs = spaced(r0, r1, 1.0)
            pts = []
            for zz in zs:
                t = t_of(zz); y = rail_y(t) - CAP_H / 2 - 0.01
                b = up_base(t); pp = up_pt(t, max(0.0, y - b.y), b)
                pts.append((sd * (abs(pp.x) + 0.004), zz, y))
            for i in range(len(pts) - 1):
                a, b2 = pts[i], pts[i + 1]
                dx, dz = b2[0] - a[0], b2[1] - a[1]; ln = math.hypot(dx, dz) or 1.0
                nx, nz = dz / ln, -dx / ln
                if nx * sd < 0: nx, nz = -nx, -nz
                _row(fil, 'filigree', (a[0], a[1]), (b2[0], b2[1]), (a[2] + b2[2]) / 2, 0.143, face=(nx, nz))
    xb = bw_main(QZ1) - 0.04
    gaps = sorted((sx - q['stairW'] / 2 - 0.05, sx + q['stairW'] / 2 + 0.05) for sx in q['stairX'])
    for s0, s1 in free_ranges(-xb, xb, gaps):
        _row(fil, 'filigree', (s0, QZ1 + 0.003), (s1, QZ1 + 0.003), QTOPY - 0.16, 0.143, yaw=0.0)
    xf2 = bw_main(FZ0) - 0.04
    _row(fil, 'filigree', (-xf2, FZ0 - 0.003), (xf2, FZ0 - 0.003), FTOPY - 0.06, 0.1, yaw=math.pi)
    yT = rail_y(-1.0); yh = yT - 0.13
    tp = [(x, gal_z(x, yh) - 0.004) for x in spaced(-gal_xs(yh) + 0.08, gal_xs(yh) - 0.08, 0.25)]
    _poly(fil, 'filigree', tp, yh, 0.12, -1)
    # Kranz um das Wappen (Spiegel, Rückseite am Heck): zehn Bogenstücke im Kreis
    ya, yb_ = GAL_Y[1] + 0.24 + 0.085, yT - 0.04
    yc = (ya + yb_) / 2; R = max(0.35, (yb_ - ya) * 0.5)
    for k in range(10):
        th = 2 * math.pi * (k + 0.5) / 10
        cx, cy = R * math.cos(th), yc + R * math.sin(th)
        zc = gal_z(cx, cy) - 0.006
        fil.append([_r4(cx), _r4(cy), _r4(zc), 0.0, _r4(math.pi), _r4(math.pi / 2 - th), _r4(2 * math.pi * R / 10 / 1.0), 0.6, 1.0])
    return {'balustrade': bal, 'knee': knee, 'grating': grat, 'coil': coil, 'filigree': fil}


def gm_mounts():
    """Befestigungspunkte für das Spiel (Meter, Schiffs-Koordinaten)"""
    yT = rail_y(-1.0)
    out = {'version': 1, 'cls': LY['id']}
    st = []
    for x, h in stern_lamps():
        ytop, zm, dep = stern_cap(x)
        st.append({'p': [x, round(ytop - 0.022 + h + 0.012, 4), round(zm, 4)]})
    out['sternLamps'] = st
    out['wallLamps'] = wall_points()
    yb = lower_beam_bottom()
    hang = [{'id': 'unterdeck_%d' % i, 'p': [x, round(yb, 4), z], 'zone': 3} for i, (z, x) in enumerate(lower_hang())]
    hk = cabin_hook()
    hang.append({'id': 'kajuete', 'p': list(hk['eye']), 'zone': 2})
    out['hangLamps'] = hang
    out['beamBottomY'] = round(yb, 4)
    hm, hub_z, origin_z, pod, bin_z, bell = helm_frame()
    out['helm'] = {'origin': [0, round(QTOPY + pod['h'], 4), round(origin_z, 4)], 'yaw': math.pi, 'scale': HELM_SCALE, 'hub': list(HELM_HUB),
                   'podium': {'z0': round(pod['z0'], 4), 'z1': round(pod['z1'], 4), 'hx': pod['hx'], 'h': pod['h']}}
    out['binnacle'] = {'origin': [round(bell['binx'], 4), round(QTOPY, 4), round(bin_z, 4)], 'yaw': 0.0}
    out['bell'] = {'origin': [round(bell['x'], 4), round(bell['y'], 4), round(bell['z'], 4)], 'yaw': bell['yaw']}
    # Wappen (Stufe 5): zwischen dem Gesims über den Galeriefenstern und der Heckreling, Rückseite auf dem Spiegel
    ya, yb_ = GAL_Y[1] + 0.24 + 0.085, yT - 0.04
    yc = (ya + yb_) / 2
    cs = round(CREST_SCALE * clamp((yb_ - ya) / 1.398, 0.6, 1.0), 4)
    out['crest'] = {'origin': [0, round(yc, 4), round(gal_z(0, yc) - 0.004, 4)], 'yaw': math.pi, 'scale': cs, 'band': [round(ya, 4), round(yb_, 4)]}
    out['ensign'] = [round(v, 4) for v in PT['ensign']]
    bp = bow_post()
    out['bowPost'] = {'p': [0, round(FTOPY, 4), round(bp.z, 4)], 'half': POST['w'] / 2 + 0.05}
    out['cabinHookWall'] = list(hk['wall'])
    # 4.9.8c-6: Galionsfigur-Sockel – Vorderkante des Galionsknies (y, z) von der Wasserlinie bis zum Kopf, halbe Kniebreite,
    # Voluten-Schnecke (Mitte y, z, Radius; wird mit Figur ausgeblendet) und der alte Galions-Punkt
    _kp = bow_knee_pts(); _y, _z1, _R0 = volute_spec()
    out['figurehead'] = {'edge': [[round(y, 4), round(z1, 4)] for y, z0, z1 in _kp], 'half': round(BSP()['knee']['half'], 4),
                         'volute': [round(_y + _R0 * 0.55, 4), round(_z1 - 0.02, 4), round(_R0, 4)], 'point': [round(v, 4) for v in PT['figurehead']]}
    out['quarterRail'] = round(rail_y(t_of(PT['helm'][2])) - QTOPY, 4)
    out['modules'] = module_mounts()
    # 4.9.8c-9: Fuß jedes Goldknaufs (die Prüfung misst den Spalt zur Pfostenkappe per Strahl) und Zähler der Treppengeländer
    out['finials'] = [[_r4(p.x), _r4(p.y), _r4(p.z)] for p in finial_points()]
    out['railAudit'] = dict(RAIL_AUDIT)
    out['soulAudit'] = dict(SOUL_AUDIT)
    return out


def write_mounts(path, m=None):
    m = m or gm_mounts()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(m, f, indent=1)
    log('Befestigungspunkte:', path)
    return m


def audit_mounts(objs, m):
    """Jeder Befestigungspunkt per Strahl gegen die fertige Geometrie (Blender-Raum: x, -z, y): Abstand ≤ 1,5 cm"""
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    trees = []
    for ob in objs:
        if ob is None or ob.type != 'MESH': continue
        bm_ = bmesh.new(); bm_.from_object(ob, dg); bm_.transform(ob.matrix_world)
        trees.append(BVHTree.FromBMesh(bm_)); bm_.free()
    def B(p): return Vector((p[0], -p[2], p[1]))
    def cast(p, d):
        """Strahl aus 6 cm vor dem Punkt in Richtung d; liefert den Abstand Treffer–Punkt"""
        o = B(p) - B(d) * 0.06; dd = B(d)
        best = None
        for tr in trees:
            hit = tr.ray_cast(o, dd, 0.5)
            if hit[0] is not None:
                dist = (hit[0] - B(p)).length
                if best is None or dist < best: best = dist
        return best
    res = []
    for i, s in enumerate(m['sternLamps']):
        res.append(('heck_%d' % i, cast(s['p'], (0, -1, 0))))
    for w in m['wallLamps']:
        n = w['n']; res.append(('wand_' + w['id'], cast(w['p'], (-n[0], -n[1], -n[2]))))
    for h in m['hangLamps']:
        res.append(('haenge_' + h['id'], cast(h['p'], (0, 1, 0))))
    res.append(('wappen', cast(m['crest']['origin'], (0, 0, 1))))
    # 4.9.8c-8: der Steuerstand steht auf der Meshy-Gräting (Podesthöhe über dem Achterdeck), nicht mehr auf einem Brett der Geometrie
    _hv = cast(m['helm']['origin'], (0, -1, 0))
    res.append(('steuer', None if _hv is None else abs(_hv - m['helm']['podium']['h'])))
    res.append(('kompass', cast(m['binnacle']['origin'], (0, -1, 0))))
    res.append(('glocke', cast(m['bell']['origin'], (0, -1, 0))))
    # 4.9.8c-9: Goldknäufe – Strahl von 6 cm über dem Knauf-Fuß nach unten trifft die Kappe des Pfostens (Abstand = Spalt)
    for i, fp in enumerate(m.get('finials') or []):
        res.append(('knauf_%d' % i, cast(fp, (0, -1, 0))))
    bad = [(k, v) for k, v in res if v is None or v > 0.015]
    for k, v in res:
        log('  Montage %-18s %s' % (k, 'kein Treffer' if v is None else '%.1f mm' % (v * 1000)))
    log('Montage-Prüfung: %d Punkte, %d außerhalb 1,5 cm' % (len(res), len(bad)))
    # 4.9.8c-8: Meshy-Bausteine bündig (≤ 1 cm Luft, nichts schwebt; bis 6 cm eingelassen ist erlaubt). Vorzeichen: + = Luft zur Fläche
    def signed(p, d):
        o = B(p) - B(d) * 0.06; dd = B(d)
        best = None
        for tr in trees:
            hit = tr.ray_cast(o, dd, 0.56)
            if hit[0] is not None:
                g = (hit[0] - B(p)).dot(dd)
                if best is None or abs(g) < abs(best): best = g
        return best
    mods = m.get('modules') or {}

    def probe(kind, r):
        """(Messpunkt, Richtung) eines Bausteins: Rückseite gegen Bordwand/Außenhaut, sonst nach unten"""
        x, y, z, _rx, yaw, _rz, sx, sy, sz = r
        fx, fz = math.sin(yaw), math.cos(yaw)
        if kind in ('knee', 'filigree'):
            return [((x, y + (0.45 * sy if kind == 'knee' else 0.0), z), (-fx, 0.0, -fz))]
        if kind == 'grating':
            # Gräting liegt im Süll bzw. auf dem Podest: die Ecken müssen tragen (die nächste zählt)
            out = []
            for cx in (-0.52, 0.52):
                for cz in (-0.52, 0.52):
                    lx, lz = cx * sx, cz * sz
                    out.append(((x + lx * fz + lz * fx, y, z - lx * fx + lz * fz), (0.0, -1.0, 0.0)))
            return out
        return [((x, y, z), (0.0, -1.0, 0.0))]

    def gap_of(kind, r):
        g = None
        for pt, d in probe(kind, r):
            v = signed(pt, d)
            if v is not None and (g is None or abs(v) < abs(g)): g = v
        return g

    # Andocken: Bausteine mit Luft oder zu tief eingelassen rücken entlang ihrer Prüfrichtung an die Fläche (1,5 mm Luft);
    # was danach noch schwebt, fliegt raus (die Gräting bleibt, sie trägt das Steuer und wird nur gemeldet)
    snapped = dropped = 0
    for kind, rows in mods.items():
        keep = []
        for r in rows:
            g = gap_of(kind, r)
            if kind != 'grating' and g is not None and (g > 0.008 or g < -0.02) and abs(g) <= 0.35:
                (_pt, d) = probe(kind, r)[0]
                mv = g - 0.0015
                r[0] = round(r[0] + d[0] * mv, 4); r[1] = round(r[1] + d[1] * mv, 4); r[2] = round(r[2] + d[2] * mv, 4)
                snapped += 1
                g = gap_of(kind, r)
            if kind != 'grating' and (g is None or g > 0.01 or g < -0.06):
                dropped += 1
                log('  Baustein %-10s bei (%.2f, %.2f, %.2f) entfernt: %s' % (kind, r[0], r[1], r[2], 'kein Halt' if g is None else '%+.1f mm' % (g * 1000)))
                continue
            keep.append(r)
        rows[:] = keep
    log('Baustein-Andocken: %d angedockt, %d ohne Halt entfernt' % (snapped, dropped))
    mres = []
    for kind, rows in mods.items():
        for i, r in enumerate(rows):
            mres.append(('modul_%s_%d' % (kind, i), gap_of(kind, r)))
    mbad = [(k, v) for k, v in mres if v is None or v > 0.01 or v < -0.06]
    for k, v in mbad:
        log('  Baustein %-22s %s' % (k, 'schwebt (kein Treffer)' if v is None else '%+.1f mm' % (v * 1000)))
    gaps = [v for _, v in mres if v is not None]
    log('Baustein-Prüfung: %d Bausteine, %d außerhalb (Luft max %.1f mm, eingelassen max %.1f mm)' % (
        len(mres), len(mbad), max([0.0] + gaps) * 1000, -min([0.0] + gaps) * 1000))
    return res + [(k, None if v is None else max(0.0, v)) for k, v in mres], bad + mbad


# ---------------------------------------------------------------- Ausbau-Stufen
def hull_surf(z, y, wales=False):
    """Außenhaut Steuerbord (x > 0) bei (z, y) wie das Spiel (hullSideX) mit Normalen aus der Nachbarschaft"""
    x = H.side(z, y, wales)
    e = 0.05
    dx_dz = (H.side(z + e, y, wales) - H.side(z - e, y, wales)) / (2 * e)
    dx_dy = (H.side(z, y + e, wales) - H.side(z, y - e, wales)) / (2 * e)
    n = V(1, -dx_dy, -dx_dz).normalized()
    return V(x, y, z), n


def shell_panel(mb, za, zb, ya, yb, off, th, mat, zone, strip, nz=3, ny=2, wales=False):
    """Platte auf der Außenhaut (Steuerbord) zwischen za…zb, ya…yb: Außenfläche im Abstand off + th, Kanten zurück bis off"""
    zs = [za + (zb - za) * i / nz for i in range(nz + 1)]
    ys = [ya + (yb - ya) * j / ny for j in range(ny + 1)]
    def P(z, y, d):
        p, n = hull_surf(z, y, wales)
        return p + n * d
    outer = [[P(z, y, off + th) for y in ys] for z in zs]
    inner = [[P(z, y, off) for y in ys] for z in zs]
    hy = max(0.01, yb - ya)
    for i in range(nz):
        for j in range(ny):
            uv = [suv(strip, zs[i], (ys[j] - ya) / hy), suv(strip, zs[i + 1], (ys[j] - ya) / hy),
                  suv(strip, zs[i + 1], (ys[j + 1] - ya) / hy), suv(strip, zs[i], (ys[j + 1] - ya) / hy)]
            mb.poly([outer[i][j], outer[i + 1][j], outer[i + 1][j + 1], outer[i][j + 1]], uv, mat, zone, hint=(1, 0, 0))
    def edge(ring_o, ring_i, hint):
        for k in range(len(ring_o) - 1):
            mb.poly([ring_i[k], ring_i[k + 1], ring_o[k + 1], ring_o[k]], [suv('plain', 0, 0), suv('plain', 0.1, 0), suv('plain', 0.1, 0.2), suv('plain', 0, 0.2)], mat, zone, hint=hint)
    edge([outer[i][0] for i in range(nz + 1)], [inner[i][0] for i in range(nz + 1)], (0, -1, 0))
    edge([outer[i][ny] for i in range(nz + 1)], [inner[i][ny] for i in range(nz + 1)], (0, 1, 0))
    edge([outer[0][j] for j in range(ny + 1)], [inner[0][j] for j in range(ny + 1)], (0, 0, -1))
    edge([outer[nz][j] for j in range(ny + 1)], [inner[nz][j] for j in range(ny + 1)], (0, 0, 1))
    return outer


def rivet(mb, p, n, r=0.022, h=0.012, zone=None, mat='iron', base=True):
    """Nietkopf; base=False ohne Bodenscheibe für Nieten, deren Fuß in der Platte steckt (4.9.8c-7: spart ein Viertel je Niet, Leviathan-Deckel)"""
    prof = [(0.0, 0.0), (r, 0.0), (r * 0.8, h * 0.6), (0.0, h)] if base else [(r, 0.0), (r * 0.8, h * 0.6), (0.0, h)]
    # ohne Deckel: mit base=True schließt der Spitzpunkt (r = 0) unten, mit base=False steckt der offene Fuß in der Platte (die Scheibe sähe niemand)
    lathe(mb, prof, 6, M_axis(p, n), mat, Z_IRON if zone is None else zone, 'iron', caps=(False, False))


def socket_cuts(margin_z=0.98, margin_y=0.47):
    return [(s['z'] - margin_z, s['z'] + margin_z, s['y'] - margin_y, s['y'] + margin_y) for s in LY['sockets'] if s['x'] > 0]


def channel_cuts(pad=0.12):
    """z-Bereiche der Rüsten samt Rüsteisen (die Bänder darunter werden dort ausgespart) und unterste Höhe der Rüsteisen"""
    out = []
    for m in LY['masts']:
        de = m['deadeyes']
        out.append((min(de) - 0.22 - pad, max(de) + 0.22 + 0.15 + pad, m['chanY'] - 1.45 - 0.08))
    return out


def _free_z_ranges(za, zb, cuts, min_len=0.35):
    """Bereich za…zb ohne die z-Intervalle der Schnitte"""
    out = [(za, zb)]
    for c0, c1 in sorted(cuts):
        nxt = []
        for a, b in out:
            if c1 <= a or c0 >= b: nxt.append((a, b)); continue
            if c0 > a: nxt.append((a, c0))
            if c1 < b: nxt.append((c1, b))
        out = nxt
    return [(a, b) for a, b in out if b - a > min_len]


def armor_bands():
    w = H.wales
    return [(w[0][1] * D + 0.03, w[1][0] * D - 0.03), (w[1][1] * D + 0.03, w[2][0] * D - 0.03), (w[2][1] * D + 0.03, w[3][0] * D - 0.03)]


def build_evo_armor(mb):
    """Stufe 4: Stahlplatten zwischen den Berghölzern (drei Bänder) und auf dem Schanzkleid unter den Pforten; Nieten an den Ecken"""
    cuts = socket_cuts()
    chans = channel_cuts()
    za, zb = -13.6 * HL / 19, 13.2 * HL / 19
    n_pl = 0
    for (ya, yb) in armor_bands():
        band_cuts = [(c0, c1) for c0, c1, y0, y1 in cuts if not (y1 < ya or y0 > yb)]
        band_cuts += [(c0, c1) for c0, c1, ylow in chans if ylow < yb]
        band_cuts += [(z0 - 0.03, z1 + 0.03) for z0, z1, y0, y1 in lower_port_boxes() if not (y1 < ya or y0 > yb)]
        for (fa, fb) in _free_z_ranges(za, zb, band_cuts):
            n = max(1, int(round((fb - fa) / 1.25)))
            for k in range(n):
                a = fa + (fb - fa) * k / n + 0.012; b = fa + (fb - fa) * (k + 1) / n - 0.012
                shell_panel(mb, a, b, ya, yb, 0.004, 0.02, 'iron', Z_IRON, 'iron', nz=3, ny=2)
                for zz, yy in ((a + 0.07, ya + 0.06), (b - 0.07, ya + 0.06), (a + 0.07, yb - 0.06), (b - 0.07, yb - 0.06)):
                    p, nrm = hull_surf(zz, yy)
                    rivet(mb, p + nrm * 0.022, nrm, base=False)
                n_pl += 1
    # Schanzkleid: Band über der Deckskante bis unter die Pfortenschwelle (Fallreep-Pforte und Rüsten frei)
    e = LY['entry']
    cut = [(e['z'] - e['half'] - 0.1, e['z'] + e['half'] + 0.1)] + [(c0, c1) for c0, c1, _ in chans]
    def P(z, y, d):
        t = t_of(z); bb = up_base(t)
        p = up_pt(t, y - bb.y, bb)
        return V(p.x + d, y, p.z)
    for (fa, fb) in _free_z_ranges(QZ1 + 0.3, FZ0 - 0.3, cut):
        n = max(1, int(round((fb - fa) / 1.4)))
        for k in range(n):
            a = fa + (fb - fa) * k / n + 0.012; b = fa + (fb - fa) * (k + 1) / n - 0.012
            ya = max(up_base(t_of(a)).y, up_base(t_of(b)).y) + 0.05
            yb = PORT_Y0 - 0.06
            if yb - ya < 0.1: continue
            zs = [a, (a + b) / 2, b]
            po = [[P(z, y, 0.024) for y in (ya, yb)] for z in zs]
            pi = [[P(z, y, 0.004) for y in (ya, yb)] for z in zs]
            for i in range(2):
                mb.poly([po[i][0], po[i + 1][0], po[i + 1][1], po[i][1]], [suv('iron', zs[i], 0), suv('iron', zs[i + 1], 0), suv('iron', zs[i + 1], 1), suv('iron', zs[i], 1)], 'iron', Z_IRON, hint=(1, 0, 0))
                mb.poly([pi[i][0], pi[i + 1][0], po[i + 1][0], po[i][0]], [suv('plain', 0, 0), suv('plain', 0.1, 0), suv('plain', 0.1, 0.2), suv('plain', 0, 0.2)], 'iron', Z_IRON, hint=(0, -1, 0))
                mb.poly([po[i][1], po[i + 1][1], pi[i + 1][1], pi[i][1]], [suv('plain', 0, 0), suv('plain', 0.1, 0), suv('plain', 0.1, 0.2), suv('plain', 0, 0.2)], 'iron', Z_IRON, hint=(0, 1, 0))
            for j in (0, 2):
                q = [po[j][0], po[j][1], pi[j][1], pi[j][0]]
                mb.poly(q, [suv('plain', 0, 0), suv('plain', 0.1, 0), suv('plain', 0.1, 0.2), suv('plain', 0, 0.2)], 'iron', Z_IRON, hint=(0, 0, -1 if j == 0 else 1))
            for zz in (a + 0.08, b - 0.08):
                rivet(mb, P(zz, (ya + yb) / 2, 0.024), V(1, 0, 0))
            n_pl += 1
    log('  Panzerplatten je Seite:', n_pl)


def build_evo_frames(mb):
    """Stufe 3–5: Rahmen um die Stückpforten (Schwelle und Seiten, außen auf dem Schanzkleid, außerhalb des Deckels und frei von den Rüsten);
    oben schließt die vorhandene schwarze Leiste, darum kein Sturz (der offene Deckel klappt dort hoch)"""
    chans = [(c0 + 0.12 - 0.03, c1 - 0.12 + 0.03) for c0, c1, _ in channel_cuts()]
    n = 0
    def P(z, y, d):
        t = t_of(z); bb = up_base(t)
        q = up_pt(t, y - bb.y, bb)
        return V(q.x + d, y, q.z)
    for p in LY['ports']:
        zc = p['z']
        y0 = max(PORT_Y0, max(up_base(t_of(zc + e)).y for e in (-PW / 2, PW / 2)) + 0.07); y1 = y0 + (PORT_Y1 - PORT_Y0)
        zi, zo = PW / 2 + 0.075, PW / 2 + 0.12          # Deckel ±(PW/2 + 0,04), Beschläge +0,02
        fw = 0.06
        ya = y0 - 0.06 - 0.02 - fw; ytop = min(y1 + 0.07, up_base(t_of(zc)).y + HO_BAND - 0.03)
        bars = [(zc - zo, zc + zo, ya, ya + fw), (zc - zo, zc - zi, ya + fw, ytop), (zc + zi, zc + zo, ya + fw, ytop)]
        for (z0, z1, y0_, y1_) in bars:
            for (c0, c1) in _free_z_ranges(z0, z1, chans, 0.03):
                q = [[P(z, y, d) for (z, y) in ((c0, y0_), (c1, y0_), (c1, y1_), (c0, y1_))] for d in (0.002, 0.03)]
                mb.poly(q[1], [suv('plain', 0, 0), suv('plain', c1 - c0, 0), suv('plain', c1 - c0, 0.5), suv('plain', 0, 0.5)], 'wood', Z_BLACK, hint=(1, 0, 0))
                cen = (q[0][0] + q[0][2]) / 2
                for k in range(4):
                    a_, b_ = q[0][k], q[0][(k + 1) % 4]
                    mid = (a_ + b_) / 2
                    mb.poly([a_, b_, q[1][(k + 1) % 4], q[1][k]], [suv('plain', 0, 0), suv('plain', 0.1, 0), suv('plain', 0.1, 0.2), suv('plain', 0, 0.2)], 'wood', Z_BLACK, hint=tuple(mid - cen))
                n += 1
        for z in (zc - (zi + zo) / 2, zc + (zi + zo) / 2):
            if not any(c0 <= z <= c1 for c0, c1 in chans):
                rivet(mb, P(z, ya + fw / 2, 0.03), V(1, 0, 0), r=0.022, h=0.012, zone=Z_BLACK, mat='wood')
    log('  Pfortenrahmen-Teile je Seite:', n)


def build_evo_patch(mb):
    """Stufe 1: alte, verwitterte Flickbretter mit rostigen Klammern (zwischen den Berghölzern, frei von Sockeln, Pforten und Rüsten)"""
    rnd = random.Random(31)
    w = H.wales
    bands = [(w[0][1] * D + 0.08, w[1][0] * D - 0.08), (w[1][1] * D + 0.08, w[2][0] * D - 0.08), (w[2][1] * D + 0.06, w[3][0] * D - 0.06)]
    cuts = socket_cuts(1.05, 0.5)
    chans = channel_cuts()
    spots = [(-11.2, 2), (-7.6, 0), (-6.6, 1), (-3.6, 0), (-0.6, 1), (0.9, 2), (3.6, 0), (6.0, 1), (8.7, 0), (10.9, 1), (-13.0, 1), (12.0, 2), (-1.2, 2), (5.6, 2)]
    n = 0
    for zc, bi in spots:
        zc *= HL / 19
        ya, yb = bands[bi]
        L_ = 0.7 + rnd.random() * 0.5
        if any(c0 < zc + L_ / 2 and c1 > zc - L_ / 2 and not (y1 < ya or y0 > yb) for c0, c1, y0, y1 in cuts): continue
        if any(c0 < zc + L_ / 2 and c1 > zc - L_ / 2 and ylow < yb for c0, c1, ylow in chans): continue
        if any(z0 - 0.05 < zc + L_ / 2 and z1 + 0.05 > zc - L_ / 2 and not (y1 < ya or y0 > yb) for z0, z1, y0, y1 in lower_port_boxes()): continue
        h = min(yb - ya, 0.2 + rnd.random() * 0.12)
        yc = ya + (yb - ya - h) * rnd.random()
        boards = [(zc - L_ / 2, zc + L_ / 2, yc, yc + h * 0.52)]
        if rnd.random() < 0.65:
            boards.append((zc - L_ / 2 + 0.05, zc + L_ / 2 - 0.09, yc + h * 0.5, yc + h))
        for (z0, z1, y0, y1) in boards:
            shell_panel(mb, z0, z1, y0, y1, 0.005, 0.026, 'wood', Z_WOOD, 'hull', nz=3, ny=1, wales=False)
            for zz in (z0 + 0.07, z1 - 0.07):
                p, nn = hull_surf(zz, (y0 + y1) / 2)
                a = p + nn * 0.033 + V(0, -(y1 - y0) / 2 + 0.01, 0); b = p + nn * 0.033 + V(0, (y1 - y0) / 2 - 0.01, 0)
                beam(mb, a, b, 0.035, 0.008, 'iron', Z_COPPER, 'iron', up=(nn.x, nn.y, nn.z))
                rivet(mb, p + nn * 0.036, nn, r=0.012, h=0.008, zone=Z_COPPER)
        n += 1
    log('  Flickstellen je Seite:', n)


def build_evo_knees(mb):
    """Stufe 3–5: Eisenbänder am Vorsteven (über dem Wasser) und Winkel-Knie unter den Kranbalken"""
    for y in (D - 1.2, D - 0.55, D + 0.1):
        f = clamp01(y / D)
        for sd in (1, -1):
            pts = []
            for k in range(6):
                tt = 0.93 + 0.07 * k / 5
                q = hull_pt(tt, f); pts.append(V(sd * (abs(q.x) + 0.006), q.y, q.z))
            tube(mb, pts, 0.016, 4, 'iron', Z_IRON, 'iron')
            for q in pts[1:5:2]:
                rivet(mb, q + V(sd * 0.012, 0, 0), V(sd, 0, 0), r=0.016, h=0.008)
    for ch in PT['catheads']:
        p = V(*ch); sd = 1 if p.x > 0 else -1
        t = t_of(p.z); bb = up_base(t)
        root = up_pt(t, p.y - 0.2 - bb.y, bb)
        root = V(sd * abs(root.x), root.y, root.z)
        tube(mb, [root + V(sd * 0.01, 0, 0), root + V(sd * 0.25, -0.3, 0.02), root + V(sd * 0.04, -0.62, 0.04)], 0.028, 5, 'iron', Z_IRON, 'iron')


def gold_wale_runs():
    """Stufe 5: Bahnen der Goldleisten an Ober- und Unterkante der drei oberen Berghölzer – frei von Leck-Sockeln, Rüsten samt Rüsteisen,
    Fallreep-Stufen, Anker und den Deckeln der unteren Batterie"""
    out = []
    e = LY['entry']; anc = PT.get('anchor')
    for (a, b, off) in H.wales[1:]:
        for y in (a * D + 0.025, b * D - 0.025):
            bad = [(s['z'] - 0.55, s['z'] + 0.55) for s in LY['sockets'] if s['x'] > 0 and abs(s['y'] - y) < 0.35]
            bad += [(c0, c1) for c0, c1, ylow in channel_cuts() if ylow < y + 0.04]
            if y < D: bad.append((e['z'] - 0.45, e['z'] + 0.45))
            if anc: bad.append((anc[2] - 0.75, anc[2] + 0.75))
            bad += [(z0 - 0.05, z1 + 0.05) for z0, z1, y0, y1 in lower_port_boxes() if y0 - 0.05 < y < y1 + 0.05]
            for fa, fb in _free_z_ranges(-15.0 * HL / 19, 16.5 * HL / 19, bad, 0.35):
                zs = [fa]
                while zs[-1] < fb - 1e-6:
                    zs.append(min(fb, zs[-1] + (0.8 if abs(zs[-1]) < 0.62 * HL else 0.35)))
                pts = []
                for z in zs:
                    pp, nn = hull_surf(z, y + H.rise(z), wales=True)
                    pts.append(pp + nn * 0.012)
                out.append(pts)
    return out


def build_evo_gold(mb):
    """Stufe 5 (4.9.8c-5 deutlich stärker, aus 40 m sichtbar): Goldleisten an den oberen Berghölzern, vergoldete Pilaster an Heckgalerie,
    unterer Galerie und Seitengalerie, goldener Handlauf am Heckbalkon, Goldschienen an der Galionsregeling, Schnitzbrett und Knie-Zierleiste,
    Goldkugeln auf dem Kronen-Heck, Ranken an den Relingsenden. Nur Steuerbord (das Spiel spiegelt); Mittelteile: build_evo_gold_center.
    Jede Hülle umschließt ihr dunkles Grundteil um 0,5 – 1 cm (kein Flimmern, kein Durchstich)"""
    for pts in gold_wale_runs():
        tube(mb, pts, 0.038, 5, 'gold', Z_GOLD, 'plain')
    # 4.9.8c-8: vergoldete Kuppel auf dem Dach jeder Seitengalerie (um den Knauf, der als Spitze herausragt)
    if QG['n']:
        za_, yb_q, yt_q, W_q = QG['za'], QG['yb'], QG['yt'], QG['w']
        zk = za_ + 0.3; xk = max(x_surf(zk, yb_q), x_surf(zk, yt_q)) + W_q * 0.45
        prof = [(0.0, -0.02)] + [(0.24 * math.cos(a), 0.2 * math.sin(a) - 0.02) for a in [k / 8 * math.pi / 2 for k in range(9)]]
        prof[-1] = (0.0, prof[-1][1])
        lathe(mb, prof, 12, M_at(V(xk, yt_q - 0.12, zk)), 'gold', Z_GOLD, 'carve')
    # Heckgalerie: Pilaster (Balken 0,2 × 0,08) in Gold gefasst
    y0 = up_base(-1.0).y
    for cx in GAL_PIL:
        if cx <= 0: continue
        if abs(cx) > gal_xs(GAL_MID) - 0.12: cx = gal_xs(GAL_MID) - 0.14
        pa = V(cx, y0 + 0.05, gal_z(cx, y0 + 0.05) - 0.04); pb = V(cx, GAL_Y[1] + 0.05, gal_z(cx, GAL_Y[1] + 0.05) - 0.04)
        beam(mb, pa, pb, 0.215, 0.095, 'gold', Z_GOLD, 'carve', up=(0, 0, -1), ext0=0.006, ext1=0.006)
    # Heckbalkon: goldener Handlauf über dem dunklen (r 0,045 bei 0,82 m)
    yb = y0
    bal = [V(x, yb, gal_z(x, yb) - 0.62 * (1 - (x / gal_xs(yb)) ** 6) + 0.06) for x in spaced(-gal_xs(yb) + 0.05, gal_xs(yb) - 0.05, 0.3)]
    half = [p for p in bal if p.x > 1e-6]
    half.insert(0, V(0, yb, gal_z(0, yb) - 0.62 + 0.06))
    tube(mb, [p + V(0, 0.82, 0) for p in half], 0.058, 6, 'gold', Z_GOLD, 'plain')
    # Seitengalerie: Pilaster (0,16 × 0,06) in Gold gefasst
    if QG['n']:
        wins = [(c - QG['ww'], c + QG['ww']) for c in QG['win']]
        yb_, yt = QG['yb'], QG['yt']; y2, y3 = yb_ + 0.38, yt - 0.42
        zf, zb, W = QG['full'], QG['zb'], QG['w']
        def wid(z):
            if z <= zf: return W
            u = (z - zf) / (zb - zf); return W * (1 - u * u) ** 0.8 if u < 1 else 0.0
        xb = lambda z: max(x_surf(z, yb_), x_surf(z, yt))
        pz = [QG['za'] + 0.12] + [(wins[k][1] + wins[k + 1][0]) / 2 for k in range(len(wins) - 1)] + [wins[-1][1] + 0.2]
        for z in pz:
            x0 = xb(z) + wid(z)
            beam(mb, V(x0 + 0.03, y2 + 0.04, z), V(x0 + 0.03, y3 - 0.06, z), 0.175, 0.075, 'gold', Z_GOLD, 'carve', up=(1, 0, 0), ext0=0.006, ext1=0.006)
    # untere Heckgalerie (Linienschiff, Leviathan): Pilaster in Gold
    sp = lower_gallery_spec(LOW_COL) if LOW_COL else None
    if sp:
        ya, yb2, cxs, xl = sp
        zs = lambda y: transom_at(LOW_COL, y)[1]
        for x in [(cxs[i] + cxs[i + 1]) / 2 for i in range(len(cxs) - 1)] + [cxs[0] - 0.62, cxs[-1] + 0.62]:
            if x <= 1e-6: continue
            beam(mb, V(x, ya - 0.1, zs(ya - 0.1) - 0.05), V(x, yb2 + 0.1, zs(yb2 + 0.1) - 0.05), 0.175, 0.075, 'gold', Z_GOLD, 'carve', up=(0, 0, -1), ext0=0.006, ext1=0.006)
    # Galionsregeling: Goldschienen um beide Leisten, Schnitzbrett und Knie-Zierleiste (Steuerbord)
    # 4.9.8c-7: vergoldete Galionsregeling, Backen, Schnitzbretter und Zierleiste am neuen Knie (Steuerbord; gespiegelt)
    sk = clamp((L / 38.0) ** 0.5, 0.7, 1.4)
    for k in range(2):
        tube(mb, head_rail_path(1, k), 0.042 * sk + 0.008, 5 + int(round(DET)), 'gold', Z_GOLD, 'plain')
        tube(mb, cheek_path(1, k), 0.05 * sk + 0.006, 6, 'gold', Z_GOLD, 'plain', r_fn=lambda u: 0.05 * sk * (1 - 0.35 * u) + 0.006)
    build_trailboards(mb, gold=True, sides=(1,))
    tube(mb, [V(BSP()['knee']['half'] * 0.55, y, zf - 0.035) for y, zs, zf in bow_knee_pts()], 0.036, 6, 'gold', Z_GOLD, 'plain')
    # Kronen-Heck: Goldkugeln auf den Spitzen
    yT = rail_y(-1.0)
    for x in crown_xs():
        if x <= 0: continue
        zo = gal_z(x, yT) - 0.045; zi = gal_z(x, yT, GAL_T) + 0.045
        lathe(mb, [(0.0, -0.075), (0.05, -0.06), (0.075, 0.0), (0.05, 0.06), (0.0, 0.075)], 10, M_at(V(x, yT + 0.095 + 0.93, (zo + zi) / 2)), 'gold', Z_GOLD, 'plain')
    def scroll(c, n, s):
        """flache Schnecke auf einer Fläche mit Normale n"""
        n = n.normalized(); u = V(0, 1, 0); v = n.cross(u).normalized()
        pts = []
        for k in range(20):
            q = k / 19; ang = q * 4.4; r = s * (1 - 0.78 * q)
            pts.append(c + u * (math.sin(ang) * r) + v * (math.cos(ang) * r) + n * 0.02)
        # r_fn liefert den Radius selbst (nicht einen Faktor): 2,4 cm am Anfang, zur Mitte hin dünner (4.9.8c-4: vorher 1 m – „Muschel-Klumpen“)
        r0 = 0.03 * s / 0.3
        tube(mb, pts, r0, 5, 'gold', Z_GOLD, 'carve', r_fn=lambda q: r0 * (1 - 0.6 * q))
    for zc in (QZ1 + 0.35, FZ0 - 0.35):
        t = t_of(zc); bb = up_base(t)
        top = rail_y(t)
        y = (bb.y + top) / 2 + 0.1
        p = up_pt(t, y - bb.y, bb)
        scroll(V(p.x, y, p.z), V(1, H.g('tum', zc), 0), 0.24)
    # 4.9.8c-7: vergoldete Fensterrahmen an der Kajütenfront (innen an der Laibung, 4,5 cm vor der Wand) mit Giebel-Leiste darüber
    zf = QZ1 + 0.02
    for a, b in cabin_windows():
        y0, y1 = D + 1.1, D + 2.05
        for x in (a + 0.025, b - 0.025):
            box(mb, V(x, (y0 + y1) / 2, zf), 0.025, (y1 - y0) / 2, 0.025, 'gold', Z_GOLD, 'plain', grain=1)
        for y in (y0 + 0.025, y1 - 0.025):
            box(mb, V((a + b) / 2, y, zf), (b - a) / 2, 0.025, 0.025, 'gold', Z_GOLD, 'plain', grain=0)
        if y1 + 0.16 < QTOPY - 0.34:
            box(mb, V((a + b) / 2, y1 + 0.09, zf + 0.01), (b - a) / 2 + 0.05, 0.035, 0.035, 'gold', Z_GOLD, 'carve', grain=0)


# 4.9.8c-6: goldene Schnecke als eigener Knoten `evo_gold_volute` (Stufe 5; mit Galionsfigur ausgeblendet wie die dunkle)
VOLUTE_GOLD_MB = None

def gold_finial(mb, p, k=1.07):
    """4.9.8c-9: vergoldeter Knauf als Schale über dem Holzknauf eines Antrittspfostens (p = Oberkante der Pfostenkappe = Fuß des Knaufs,
    gleiches Profil wie KNOB_PROF, k-fach: sitzt ohne Spalt auf der Kappe). Vorher Kugeln 3 cm über den Endpfosten der alten Brustwehr,
    die seit 4.9.8c-8 ein Meshy-Baustein ist: sie schwebten."""
    lathe(mb, [(r * k, y * k if y > 0 else 0.0) for r, y in KNOB_PROF], 10, M_at(p), 'gold', Z_GOLD, 'carve', caps=(False, False))

def finial_points():
    """Fuß jedes Goldknaufs (= Oberkante der Pfostenkappe) für Bau und Prüfung"""
    return [V(x, y0 + h + 0.052, z) for x, y0, z, h in castle_newels()]


def build_evo_gold_center(mb):
    """Stufe 5, Mittellinie (nach dem Spiegeln anfügen): goldene Voluten-Schnecke um die dunkle; 4.9.8c-7 dazu Goldknäufe auf den
    Endpfosten der Brustwehr-Geländer (aus der Treppenliste, auch einseitig: Schaluppe) und Goldbänder am Gangspill"""
    for p in finial_points(): gold_finial(mb, p)
    cp = V(*PT['capstan']) if PT.get('capstan') else None
    if cp is not None:
        # zwei Bänder ober- und unterhalb der eisernen Pallen-Bolzen (r 0,565 – 0,585, y 0,945 – 1,015): ein Band darüber würde sie schneiden
        for y0, y1 in ((0.902, 0.936), (1.024, 1.058)):
            lathe(mb, [(0.568, y0), (0.574, y0 + 0.008), (0.574, y1 - 0.008), (0.568, y1)], 16, M_at(cp), 'gold', Z_GOLD, 'plain', caps=(False, False))
        # Fußring 6 mm über dem Wulst des Sockels (Profil (0,5|0) → (0,55|0,04) → (0,5|0,12)), anliegend statt schwebend
        lathe(mb, [(0.531, 0.02), (0.557, 0.04), (0.537, 0.07)], 16, M_at(cp), 'gold', Z_GOLD, 'plain', caps=(False, False))
        lathe(mb, [(0.13, 1.128), (0.11, 1.16), (0.06, 1.185), (0.0, 1.19)], 12, M_at(cp), 'gold', Z_GOLD, 'carve', caps=(False, False))
    _vr = 0.108 * clamp(BSP()['knee']['reach'] / 2.2, 0.75, 1.4)
    tube(VOLUTE_GOLD_MB if VOLUTE_GOLD_MB is not None else mb, volute_path(), _vr, 8, 'gold', Z_GOLD, 'carve', r_fn=lambda u: _vr * (1 - 0.6 * u))
    sp = lower_gallery_spec(LOW_COL) if LOW_COL else None
    if sp:
        ya, yb2, cxs, xl = sp
        zs = lambda y: transom_at(LOW_COL, y)[1]
        if any(abs((cxs[i] + cxs[i + 1]) / 2) < 1e-6 for i in range(len(cxs) - 1)):
            beam(mb, V(0, ya - 0.1, zs(ya - 0.1) - 0.05), V(0, yb2 + 0.1, zs(yb2 + 0.1) - 0.05), 0.175, 0.075, 'gold', Z_GOLD, 'carve', up=(0, 0, -1), ext0=0.006, ext1=0.006)


# ---------------------------------------------------------------- 4.9.8c-5: untere Batterie (Linienschiff, Leviathan)
LOW_COL = None          # Spalte des unteren Spiegels (build_fregatte setzt sie nach build_hull_skin)

def lower_port_boxes():
    """Geschlossene Pfortendeckel der unteren Batterie als Relief zwischen Bergholz 1 und 2 unter jeder Hauptpforte (z0, z1, y0, y1)"""
    if not (LY.get('style') or {}).get('lowerPorts'): return []
    w = H.wales
    ya, yb = w[1][1] * D, w[2][0] * D
    yc = (ya + yb) / 2; h = min(0.6, (yb - ya) - 0.2); hw = 0.33
    cuts = [(c0, c1) for c0, c1, y0, y1 in socket_cuts() if not (y1 < yc - h / 2 or y0 > yc + h / 2)]
    cuts += [(c0, c1) for c0, c1, ylow in channel_cuts() if ylow < yc + h / 2]
    e = LY['entry']; cuts.append((e['z'] - 0.5, e['z'] + 0.5))
    out = []
    for p in LY['ports']:
        z = p['z']
        if any(c0 < z + hw and c1 > z - hw for c0, c1 in cuts): continue
        if abs(z) > HL * 0.8: continue
        out.append((z - hw, z + hw, yc - h / 2, yc + h / 2))
    return out

def build_lower_ports(mb):
    n = 0
    for z0, z1, y0, y1 in lower_port_boxes():
        shell_panel(mb, z0, z1, y0, y1, 0.004, 0.05, 'wood', Z_BLACK, 'hull', nz=2, ny=2)
        for yy in (y0 + 0.1, y1 - 0.12):
            shell_panel(mb, z0 + 0.02, z1 - 0.02, yy - 0.025, yy + 0.025, 0.054, 0.008, 'iron', Z_IRON, 'iron', nz=2, ny=1)
        n += 1
    log('  untere Batterie: %d Deckel je Seite' % n)
