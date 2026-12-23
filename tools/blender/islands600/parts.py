# Insel-Kit 6.0 – wiederkehrende Bauteile: Fenster, Türen, Bögen, Läden, Geländer, Zinnen, Laternen, Stufen, Kisten, Fässer
from kitlib import *


def arch_ring(k, role, spring, r0, r1, z0, z1, n=9, a0=0.0, a1=PI, tint=None, key=True, cx=0.0, tag='', lean=False):
    """Keilsteine im örtlichen Wandrahmen (x, y): Ring r0 … r1, vorn bei z1, Rückseite in der Wand bei z0; Schlussstein größer"""
    if k.L == 2: return
    m = n if k.L == 0 else max(3, n // 2)
    for i in range(m):
        a, b = a0 + (a1 - a0) * i / m, a0 + (a1 - a0) * (i + 1) / m
        g = 0.008 / r1 if k.L == 0 else 0; a += g; b -= g
        ks = key and i == m // 2 and m % 2 == 1
        o1 = r1 * (1.10 if ks else 1 + hs(k.id, tag, 'v', i) * 0.02); zz = z1 + (0.05 if ks else hs(k.id, tag, 'z', i) * 0.012)
        c = mul(tint or TINT[role], 1 + hs(k.id, tag, 'c', i) * 0.12)
        p = lambda r, t, z: (cx + r * math.cos(t), spring + r * math.sin(t), z)
        ri = r0 - (0.03 if ks else 0)
        k.f(role, [p(ri, a, zz), p(o1, a, zz), p(o1, b, zz), p(ri, b, zz)], None, c, (0, 0, 1))
        md = (a + b) / 2
        k.f(role, [p(o1, a, zz), p(o1, a, z0), p(o1, b, z0), p(o1, b, zz)], None, c, (math.cos(md), math.sin(md), 0))
        k.f(role, [p(ri, a, zz), p(ri, a, z0), p(ri, b, z0), p(ri, b, zz)], None, c, (-math.cos(md), -math.sin(md), 0))
        if k.L == 0 and (not lean or ks):
            k.f(role, [p(ri, a, zz), p(o1, a, zz), p(o1, a, z0), p(ri, a, z0)], None, c, (math.sin(a), -math.cos(a), 0))
            k.f(role, [p(ri, b, zz), p(o1, b, zz), p(o1, b, z0), p(ri, b, z0)], None, c, (-math.sin(b), math.cos(b), 0))


def jambs(k, role, w, y0, y1, bw, z0, z1, tint=None, hb=0.42, tag='', plain=False):
    """Gewändesteine links und rechts (abwechselnd breit und schmal)"""
    if k.L == 2: return
    n = max(1, int(round((y1 - y0) / hb))) if k.L == 0 and not plain else 1; hh = (y1 - y0) / n
    for s in (-1, 1):
        for i in range(n):
            b = bw * ((1.35 if i % 2 else 0.9) if k.L == 0 and not plain else 1.0)
            c = mul(tint or TINT[role], 1 + hs(k.id, tag, 'j', s, i) * 0.12)
            if plain or k.L: k.ashlar(role, s * (w / 2 + b / 2 - 0.02), y0 + hh / 2, b, hh, z1, 0, c, z0, sides='' if k.L else 'lr')
            else: k.ashlar(role, s * (w / 2 + b / 2 - 0.02), y0 + hh * (i + 0.5), b, hh - 0.014, z1 + hs(tag, i, s) * 0.008, 0.02, c, z0, sides='lr' if i % 2 == 0 else 'lrtb')


def window_dec(k, S, o, frame=WHITE, surround='koralle', stint=None, shutters=None, sill=True, bars=(1, 2), hood=False, tag='', bw=0.16, stay=0.0, grille=False, plain=False, keyst=True):
    """Zier um eine Fensteröffnung o (aus Kit.wall): Gewände, Bogen/Sturz, Sohlbank, Holzrahmen, Läden"""
    if k.L == 2: return
    w, hh, kind = o['w'], o['h'], o['kind']; d = o.get('depth', 0.28)
    with k.on(S, o['u'], o['v']):
        sp = hh - w / 2 if kind == 'arch' else (hh if kind == 'rect' else hh - min(w * 0.225, hh * 0.3))
        if surround:
            if kind == 'round':
                with k.at(0, hh / 2, 0): arch_ring(k, surround, 0, w / 2, w / 2 + bw * 1.2, -0.05, 0.07, 14, 0, 2 * PI, stint, False, tag=tag)
            else:
                jambs(k, surround, w, 0, sp, bw, -0.05, 0.06, stint, tag=tag, plain=plain)
                if kind == 'arch': arch_ring(k, surround, sp, w / 2, w / 2 + bw * 1.15, -0.05, 0.07, 7 if plain else 9, tint=stint, tag=tag, lean=plain)
                else:
                    c = stint or TINT[surround]
                    k.ashlar(surround, 0, hh + bw * 0.6, w + bw * 2.4, bw * 1.25, 0.07, 0 if plain else 0.02, c, -0.05, sides='b' if k.L else 'lrtb')
                    if k.L == 0 and keyst: k.ashlar(surround, 0, hh + bw * 0.72, 0.22, bw * 1.6, 0.105, 0 if plain else 0.02, mul(c, 1.06), 0.0)
        if hood:
            c = stint or TINT[surround or 'koralle']
            k.mould(surround or 'koralle', [(-w / 2 - bw * 1.6, 0.0), (w / 2 + bw * 1.6, 0.0)], [(0.0, hh + bw * 1.3), (0.10, hh + bw * 1.45), (0.20, hh + bw * 1.7), (0.20, hh + bw * 2.0), (0.0, hh + bw * 2.35)] if not plain else [(0.04, hh + bw * 1.3), (0.20, hh + bw * 1.65), (0.20, hh + bw * 1.95), (0.0, hh + bw * 2.35)], False, c)
        if sill: k.ashlar(surround or 'koralle', 0, -0.07, w + bw * 2.2, 0.14, 0.16, 0 if plain else 0.025, stint, -0.04, sides='t' if k.L else 'lrtb')
        if frame and k.L == 0:
            t = 0.055; z = -d + 0.045; cc = frame
            if plain:                  # sparsam: nur die Stirnseiten des Rahmens
                q = lambda x0, x1, a, b: k.f('holz', [(x0, a, z), (x1, a, z), (x1, b, z), (x0, b, z)], None, cc, (0, 0, 1))
                top = hh if kind == 'rect' else sp; W = w / 2 - 0.004
                q(-W, -W + t, 0, top); q(W - t, W, 0, top); q(-W + t, W - t, 0, t)
                if kind == 'rect': q(-W + t, W - t, hh - t, hh)
                for i in range(bars[0]): x = -w / 2 + w * (i + 1) / (bars[0] + 1); k.box('holz', x, hh / 2, z, 0.05, hh - 0.02, 0.07, 0, cc, '-z -y +y')
                for i in range(bars[1]): q(-W + t, W - t, (y := top * (i + 1) / (bars[1] + (1 if kind == 'rect' else 0))) - 0.022, y + 0.022)
            if plain: frame = None
        if frame and k.L == 0:
            for s in (-1, 1): k.box('holz', s * (w / 2 - t / 2), sp / 2, z, t, sp, 0.09, 0, cc, '-z -y +y')
            k.box('holz', 0, t / 2, z, w - 2 * t, t, 0.09, 0, cc, '-z -x +x')
            if kind == 'rect': k.box('holz', 0, hh - t / 2, z, w - 2 * t, t, 0.09, 0, cc, '-z -x +x')
            top = hh - t if kind == 'rect' else sp
            for i in range(bars[0]):
                x = -w / 2 + w * (i + 1) / (bars[0] + 1); k.box('holz', x, hh / 2, z, 0.045, hh - 0.02, 0.07, 0, cc, '-z -y +y')
            for i in range(bars[1]):
                y = top * (i + 1) / (bars[1] + 1) if kind == 'rect' else sp * (i + 1) / bars[1]
                k.box('holz', 0, y, z, w - 0.05, 0.04, 0.06, 0, cc, '-z -x +x')
        if grille:
            m = 3 if k.L == 0 else 0
            for i in range(m): k.box('tuch', -w / 2 + w * (i + 1) / (m + 1), hh / 2, -0.05, 0.035, hh - 0.02, 0.035, 0, IRON, '-y +y')
            for i in range(2 if m else 0): k.box('tuch', 0, sp * (i + 1) / 3, -0.045, w, 0.035, 0.035, 0, IRON, '-x +x')
    if shutters:
        for s in (-1, 1):
            missing = h(k.id, tag, 'sh', s) < 0.03
            if missing: continue
            with k.on(S, o['u'] + s * (w / 2 + bw * 0.7), o['v']):
                ang = s * (0.16 + 0.12 * h(k.id, tag, 'a', s)) if k.L == 0 else s * 0.12
                with k.at(0, 0, 0.09, ry=-ang):
                    shutter(k, s * w / 4, 0, w / 2, sp if kind != 'rect' else hh, shutters, tag + str(s), 2 if plain else 4)


def shutter(k, x, y, w, hh, tint, tag='', n=4):
    c = mul(tint, 1 + hs(k.id, tag) * 0.1)
    if k.L: k.box('holz', x, y + hh / 2, 0.02, w, hh, 0.05, 0, c, '-z'); return
    st = min(0.09, w * 0.2)
    if n < 4:                      # sparsam
        k.box('holz', x, y + hh / 2, 0.015, w, hh, 0.06, 0, mul(c, 0.8), '+z'); k.f('holz', [(x - w / 2, y, 0.015), (x + w / 2, y, 0.015), (x + w / 2, y + hh, 0.015), (x - w / 2, y + hh, 0.015)], None, mul(c, 0.7), (0, 0, 1))
        for s in (-1, 1): k.ashlar('holz', x + s * (w / 2 - st / 2), y + hh / 2, st, hh, 0.045, 0, c, 0.015, sides='r' if s < 0 else 'l')
        for t in (0.0, 0.5, 1.0): k.ashlar('holz', x, y + st / 2 + t * (hh - st), w - 2 * st, st, 0.045, 0, c, 0.015, sides='')
        for i in range(4): ya = y + st + (hh - st) * (i // 2) / 2 + (i % 2) * (hh - 3 * st) / 4; yb = ya + (hh - 3 * st) / 4; k.f('holz', [(x - w / 2 + st, ya, 0.038), (x + w / 2 - st, ya, 0.038), (x + w / 2 - st, yb, 0.018), (x - w / 2 + st, yb, 0.018)], None, c, (0, 0.2, 1))
        return
    k.box('holz', x, y + hh / 2, 0.0, w, hh, 0.03, 0, mul(c, 0.62))
    for s in (-1, 1): k.box('holz', x + s * (w / 2 - st / 2), y + hh / 2, 0.026, st, hh, 0.035, 0, c, '-z')
    for t in (0.0, 0.5, 1.0): k.box('holz', x, y + st / 2 + t * (hh - st), 0.026, w - 2 * st, st, 0.035, 0, c, '-z -x +x')
    for half in (0, 1):
        a = y + st + half * (hh - st) / 2; b = y + half * (hh - st) / 2 + (hh - st) / 2
        for i in range(n):
            ya, yb = lerp(a, b, i / n), lerp(a, b, (i + 1) / n)
            k.f('holz', [(x - w / 2 + st, ya, 0.036), (x + w / 2 - st, ya, 0.036), (x + w / 2 - st, yb, 0.017), (x - w / 2 + st, yb, 0.017)], None, c, (0, 0.2, 1))


def door_dec(k, S, o, tint=DARK, surround='koralle', stint=None, bw=0.26, straps=True, tag='', leaves=2, step=True, plain=False):
    """Bohlentür in Öffnung o (Rückwand = holz): Gewände, Bogen, Bohlen, Eisenbänder, Ring"""
    if k.L == 2: return
    w, hh, kind = o['w'], o['h'], o['kind']; d = o.get('depth', 0.35)
    with k.on(S, o['u'], o['v']):
        sp = hh - w / 2 if kind == 'arch' else (hh if kind == 'rect' else hh - min(w * 0.225, hh * 0.3))
        if surround:
            jambs(k, surround, w, 0, sp, bw, -0.06, 0.08, stint, 0.46, tag, plain)
            if kind == 'arch': arch_ring(k, surround, sp, w / 2, w / 2 + bw * 1.15, -0.06, 0.09, 7 if plain else 11, tint=stint, tag=tag, lean=plain)
            else: k.box(surround, 0, hh + bw * 0.6, 0.02, w + bw * 2.4, bw * 1.2, 0.17, 0.03, stint, '-z')
        if k.L == 0:
            n = max(4, int(w / 0.2)); z = -d + 0.03
            for i in range(n):
                x = -w / 2 + w * (i + 0.5) / n
                ht = hh if kind == 'rect' else sp + (math.sqrt(max(0.0, (w / 2) ** 2 - (abs(x) - 0.03) ** 2)) if kind == 'arch' else 0)
                k.box('holz', x, ht / 2, z, w / n - 0.014, ht - 0.02, 0.07, 0, mul(tint, 1 + hs(k.id, tag, 'b', i) * 0.22), '-z -y')
            if straps:
                for y in (0.18, 0.55, 0.9) if hh > 2.6 else (0.2, 0.8):
                    for s in (-1, 1): k.box('tuch', s * w * 0.245, sp * y, z + 0.045, w * 0.45, 0.07, 0.025, 0, IRON, '-z')
            for s in ((-1, 1) if leaves == 2 else (1,)):
                k.box('tuch', s * 0.09 if leaves == 2 else w * 0.32, min(1.1, sp * 0.45), z + 0.06, 0.05, 0.18, 0.05, 0.012, GOLD, '-z')
            if leaves == 2: k.box('holz', 0, sp / 2, z + 0.03, 0.06, sp, 0.05, 0, mul(tint, 0.8), '-z -y +y')
        if step: k.box('stein', 0, 0.02, 0.05, w + 0.5, 0.16, 0.5, 0.03, None, '-z -y')


def rail_iron(k, pts, hh=1.0, step=0.9, tint=IRON, balls=True, closed=False, r=0.03, mid=1):
    """Eisengeländer entlang der Punkte (x, y, z)"""
    P = [Vector(p) for p in pts]
    if closed: P = P + [P[0]]
    for i in range(len(P) - 1):
        a, b = P[i], P[i + 1]; L = (b - a).length; n = max(1, int(round(L / step))) if k.L == 0 else 1
        up = Vector((0, 1, 0))
        k.beam('tuch', a + up * hh, b + up * hh, r * 2.2, r * 1.5, 0, tint, '-y +y')
        if k.L == 0:
            for m in range(mid): k.beam('tuch', a + up * hh * (m + 1) / (mid + 1), b + up * hh * (m + 1) / (mid + 1), r * 1.2, r * 1.2, 0, tint, '-y +y')
        if k.L < 2:
            for j in range(n):
                p = a.lerp(b, j / n); k.box('tuch', p.x, p.y + hh / 2, p.z, r * 1.7, hh, r * 1.7, 0, tint, '-y +y')
                if balls and k.L == 0 and j == 0: k.lathe('tuch', [(0, hh + 0.12 + p.y), (r * 1.9, hh + 0.075 + p.y), (r * 1.9, hh + 0.045 + p.y), (0, hh + p.y)][::-1], 5, p.x, p.z, tint=tint, hard=80)


def balustrade(k, a, b, hh=0.95, role='koralle', tint=None, step=0.42, piers=True, pw=0.34):
    """Steinbrüstung mit gedrehten Docken von a nach b"""
    a, b = Vector(a), Vector(b); L = (b - a).length; d = (b - a) / L; yaw = math.atan2(-d.z, d.x); c = tint or TINT[role]
    with k.at(a.x, a.y, a.z, ry=yaw):
        if k.L == 2: k.box(role, L / 2, hh / 2, 0, L, hh, 0.2, 0, mul(c, 0.8), '-y'); return
        k.box(role, L / 2, 0.06, 0, L, 0.12, 0.24, 0.02, c, '-y -x +x'); k.box(role, L / 2, hh - 0.07, 0, L, 0.14, 0.28, 0.03, c, '-x +x')
        s, e = (pw, L - pw) if piers else (0, L)
        n = max(1, int(round((e - s) / step)))
        for i in range(n):
            x = s + (e - s) * (i + 0.5) / n
            if k.L == 0: k.lathe(role, [(0.06, 0.12), (0.105, 0.30), (0.045, 0.60), (0.075, hh - 0.14)], 5 if step > 0.5 else 6, x, 0, tint=c, hard=80)
            elif i % 2 == 0: k.box(role, x, hh / 2, 0, step * 0.8, hh - 0.26, 0.12, 0, mul(c, 0.85), '-y +y')
        if piers:
            for x in (pw / 2, L - pw / 2):
                k.box(role, x, hh / 2 + 0.02, 0, pw, hh + 0.04, pw, 0.02, c, '-y'); k.box(role, x, hh + 0.09, 0, pw + 0.1, 0.12, pw + 0.1, 0.03, c)


def merlons(k, a, b, w=1.1, gap=0.75, hh=1.0, dp=0.6, role='stein', tint=None, cap='koralle', first=True, last=True, tag='', wall=0.0, broken=0.0):
    """Zinnen auf der Linie a → b (Mitte der Brüstung); y = Fußhöhe"""
    a, b = Vector(a), Vector(b); L = (b - a).length; d = (b - a) / L; yaw = math.atan2(-d.z, d.x)
    n = max(1, int(round((L + gap) / (w + gap)))); g = (L - n * w) / (n - 1) if n > 1 else 0
    with k.at(a.x, a.y, a.z, ry=yaw):
        for i in range(n):
            if (i == 0 and not first) or (i == n - 1 and not last): continue
            x = i * (w + g) + w / 2; t = hs(k.id, tag, 'm', i); c = mul(tint or TINT[role], 1 + t * 0.1)
            hq = hh * (1 + 0.03 * hs(k.id, tag, 'mh', i))
            if broken and h(k.id, tag, 'br', i) < broken:
                hq *= 0.45 + 0.25 * h(k.id, tag, 'bh', i); k.box(role, x, hq / 2, 0, w, hq, dp, 0.05, c, '-y', j=0.09); continue
            k.box(role, x, hq / 2, 0, w, hq, dp, 0.05 if not cap else 0, c, '-y' + (' +y' if cap else ''), j=0.018)
            if cap:
                cc = mul(TINT[cap], 1 + hs(k.id, tag, 'mc', i) * 0.1)
                if k.L == 0: k.box(cap, x, hq + 0.055, 0, w + 0.12, 0.11, dp + 0.14, 0, cc, '+y')
                k.f(cap, [(x - w / 2 - 0.05, hq + 0.10, dp / 2 + 0.06), (x + w / 2 + 0.05, hq + 0.10, dp / 2 + 0.06), (x + w / 2 - 0.12, hq + 0.24, 0), (x - w / 2 + 0.12, hq + 0.24, 0)], None, cc, (0, 1, 1))
                k.f(cap, [(x - w / 2 - 0.05, hq + 0.10, -dp / 2 - 0.06), (x + w / 2 + 0.05, hq + 0.10, -dp / 2 - 0.06), (x + w / 2 - 0.12, hq + 0.24, 0), (x - w / 2 + 0.12, hq + 0.24, 0)], None, cc, (0, 1, -1))
                for s in (-1, 1): k.f(cap, [(x + s * (w / 2 + 0.05), hq + 0.10, -dp / 2 - 0.06), (x + s * (w / 2 + 0.05), hq + 0.10, dp / 2 + 0.06), (x + s * (w / 2 - 0.12), hq + 0.24, 0)], None, cc, (s, 1, 0))


def course(k, role, a, b, y, hh, proj, blk=0.8, dp=0.3, tint=None, tag='', ch=0.03, var=0.35):
    """Steinlage aus einzelnen Quadern entlang der Wand a → b (außen rechts); proj = Vorsprung"""
    ax, az = a; bx, bz = b; L = math.hypot(bx - ax, bz - az)
    if L < 0.05: return
    with k.on(wallseg(ax, az, bx, bz), 0, y):
        if k.L: k.box(role, L / 2, hh / 2, proj - dp / 2, L, hh, dp, 0, tint, '-z'); return
        n = max(1, int(round(L / blk))); xs = [0.0] + [L * (i + hs(k.id, tag, 'x', i) * 0.18) / n for i in range(1, n)] + [L]
        for i in range(n):
            o = proj * (1 + hs(k.id, tag, 'o', i) * var); c = mul(tint or TINT[role], 1 + hs(k.id, tag, 'c', i) * 0.14)
            k.ashlar(role, (xs[i] + xs[i + 1]) / 2, hh / 2 + hs(tag, i, 'y') * 0.008, xs[i + 1] - xs[i] - 0.035, hh - 0.02, o, ch, c, min(o - dp, 0.0), j=0.006)


def steps(k, role, x, z, w, n, rise, run, y0=0.0, tint=None, nose=True, solid=True, dirz=1, sides=''):
    """Freitreppe: Stufe 0 liegt vorn unten bei z (Vorderkante), steigt nach −z·dirz; Oberkante der letzten = y0 + n·rise"""
    if k.L == 2:
        k.f(role, [(x - w / 2, y0, z), (x + w / 2, y0, z), (x + w / 2, y0 + n * rise, z - dirz * n * run), (x - w / 2, y0 + n * rise, z - dirz * n * run)], None, tint, (0, 1, 0))
        for s in (-1, 1): k.f(role, [(x + s * w / 2, y0, z), (x + s * w / 2, y0 + n * rise, z - dirz * n * run), (x + s * w / 2, y0 - 0.6, z - dirz * n * run), (x + s * w / 2, y0 - 0.6, z)], None, tint, (s, 0, 0))
        return
    m = n if k.L == 0 else max(2, n // 2)
    for i in range(m):
        r, u = rise * n / m, run * n / m
        zz = z - dirz * i * u; yy = y0 + (i + 1) * r; c = mul(tint or TINT[role], 1 + hs(k.id, 'st', x, i) * 0.09)
        dep = u + (0.05 if i < m - 1 else 0); yb = y0 - 0.6 if solid else yy - r
        k.box(role, x, (yy + yb) / 2, zz - dirz * dep / 2, w, yy - yb, dep, 0.022, c, '-y' + (' -z' if dirz > 0 else ' +z') + (' ' + sides if sides else ''), j=0.006)


def lantern_wall(k, S, u, v, out=0.42, s=1.0, tint=IRON, lamp=True):
    """Wandlaterne an schmiedeeisernem Arm"""
    with k.on(S, u, v):
        if k.L == 2: return
        k.beam('tuch', (0, 0.12 * s, 0), (0, 0.12 * s, out), 0.035 * s, 0.05 * s, 0, tint)
        if k.L == 0:
            k.beam('tuch', (0, -0.22 * s, 0.01), (0, 0.10 * s, out * 0.75), 0.025 * s, 0.03 * s, 0, tint); k.box('tuch', 0, -0.05 * s, 0.015, 0.1 * s, 0.5 * s, 0.03, 0.01, tint, '-z')
        lantern(k, 0, 0.08 * s, out, s, tint, lamp)


def lantern(k, x, y, z, s=1.0, tint=IRON, lamp=True, kind='lamp'):
    """hängende Laterne; y = Aufhängepunkt"""
    if k.L == 2: k.box('licht', x, y - 0.3 * s, z, 0.24 * s, 0.34 * s, 0.24 * s); return
    b = y - 0.48 * s
    k.lathe('licht', [(0.10 * s, b), (0.135 * s, b + 0.30 * s)], 6 if k.L == 0 else 4, x, z, flat=True)
    k.lathe('tuch', [(0.19 * s, b + 0.29 * s), (0.20 * s, b + 0.33 * s), (0.10 * s, b + 0.41 * s), (0.03 * s, b + 0.44 * s), (0.02 * s, y)], 6 if k.L == 0 else 4, x, z, tint=tint, flat=True, cap0=True)
    k.lathe('tuch', [(0.02 * s, b - 0.09 * s), (0.12 * s, b - 0.03 * s), (0.12 * s, b + 0.01 * s)], 6 if k.L == 0 else 4, x, z, tint=tint, flat=True, cap1=True)
    if k.L == 0:
        for i in range(6):
            a = 2 * PI * i / 6
            k.beam('tuch', (x + math.sin(a) * 0.108 * s, b, z + math.cos(a) * 0.108 * s), (x + math.sin(a) * 0.145 * s, b + 0.31 * s, z + math.cos(a) * 0.145 * s), 0.018 * s, 0.018 * s, 0, tint, '-y +y')
    if lamp: k.lamp(x, b + 0.15 * s, z, kind)


def crate(k, x, y, z, s=0.7, ry=0.0, tint=None, tag='', frei=False):
    c = tint or TINT['holz']
    with k.at(x, y, z, ry=ry):
        un = '' if frei else '-y'                              # frei = hängende Kiste, von unten sichtbar
        if k.L: k.box('holz', 0, s / 2, 0, s, s, s, 0, c, un); return
        k.box('holz', 0, s / 2, 0, s * 0.94, s * 0.94, s * 0.94, 0, mul(c, 0.8), un); t = s * 0.13
        for a in (-1, 1):
            for b in (-1, 1):
                k.box('holz', a * (s / 2 - t / 2), s / 2, b * (s / 2 - t / 2), t, s, t, 0.012, c, un)
                k.box('holz', 0, s / 2 + a * (s / 2 - t / 2), b * (s / 2 - t / 2 + 0.004), s - 2 * t, t, t * 0.9, 0, mul(c, 0.95), '-x +x')
                k.box('holz', b * (s / 2 - t / 2 + 0.004), s / 2 + a * (s / 2 - t / 2), 0, t * 0.9, t, s - 2 * t, 0, mul(c, 0.95), '-z +z')
        for b in (-1, 1): k.beam('holz', (-s * 0.36, s * 0.14, b * (s / 2 - 0.02)), (s * 0.36, s * 0.86, b * (s / 2 - 0.02)), t, 0.05, 0, c)


def barrel(k, x, y, z, r=0.32, hh=0.95, tint=None, rz=0.0, ry=0.0, seg=12):
    c = tint or TINT['holz']; R = lambda t: r * (0.80 + 0.20 * math.sin(PI * t))
    with k.at(x, y, z, ry=ry, rz=rz):
        n = (6, 3, 1)[k.L]; sg = (seg, 8, 5)[k.L]
        k.lathe('holz', [(R(i / n) if k.L < 2 else r * 0.93, hh * i / n) for i in range(n + 1)], sg, tint=c, hard=60)
        k.lathe('holz', [(R(0) * 0.93, 0.03), (0, 0.03)][::-1], sg, tint=mul(c, 0.7)); k.lathe('holz', [(R(1), hh), (R(1) * 0.92, hh), (R(1) * 0.92, hh - 0.04), (0, hh - 0.04)], sg, tint=mul(c, 0.8))
        if k.L == 0:
            for t in (0.1, 0.3, 0.7, 0.9): k.lathe('tuch', [(R(t - 0.025) + 0.012, hh * (t - 0.025)), (R(t + 0.025) + 0.012, hh * (t + 0.025))], sg, tint=IRON)


def crest(k, w=1.6, hh=2.0, z=0.0, fld=(0.05, 0.11, 0.17), role='koralle'):
    """Wappenfeld im örtlichen Wandrahmen: Rahmen, Schild, Krone aus Wellen (eigene Schöpfung), Unterkante y = 0"""
    c = TINT[role]
    if k.L == 2: k.box(role, 0, hh / 2, z + 0.04, w, hh, 0.08, 0, mixc(c, fld, 0.4), '-z'); return
    k.ashlar(role, 0, hh / 2, w, hh, z + 0.07, 0, mul(c, 0.85), z - 0.03, sides='')
    for s in (-1, 1): k.ashlar(role, s * (w / 2 - 0.02), hh / 2, 0.18, hh + 0.16, z + 0.13, 0.03, c, z - 0.03, sides='lr')
    for yy in (0, hh): k.ashlar(role, 0, yy, w + 0.22, 0.18, z + 0.145, 0.04, c, z - 0.03)
    # Schild
    a = w * 0.33; t = hh * 0.40
    pts = [(-a, t)] + [(-a * math.cos(PI * i / 10) * (1 if i in (0, 10) else 0.98), -t * 0.95 * math.sin(PI * i / 10) ** 0.8) for i in range(1, 10)] + [(a, t)]
    with k.at(0, hh * 0.47, z + 0.08):
        n = len(pts); f1, f2 = 0.06, 0.13
        k.f('tuch', [(p[0] * 0.86, p[1] * 0.86, f2) for p in pts], None, fld, (0, 0, 1))
        for i in range(n):
            p, q = pts[i], pts[(i + 1) % n]; e = (p[1] - q[1], q[0] - p[0], 0)
            k.f('tuch', [(p[0], p[1], 0), (q[0], q[1], 0), (q[0], q[1], f1), (p[0], p[1], f1)], None, GOLD, None if False else (p[0] + q[0], p[1] + q[1] - 0.001, 0))
            k.f('tuch', [(p[0], p[1], f1), (q[0], q[1], f1), (q[0] * 0.86, q[1] * 0.86, f2), (p[0] * 0.86, p[1] * 0.86, f2)], None, GOLD, (0, 0, 1))
        # Sturmkrone: fünf Zacken über zwei Wellen
        if k.L == 0:
            for i in range(5):
                x = (i - 2) * a * 0.30; H = a * (0.62 if i % 2 == 0 else 0.42)
                k.f('tuch', [(x - a * 0.13, 0, f2 + 0.02), (x + a * 0.13, 0, f2 + 0.02), (x, H, f2 + 0.035)], None, GOLD, (0, 0, 1))
            k.box('tuch', 0, -0.05 * a, f2 + 0.02, a * 1.46, a * 0.16, 0.05, 0.012, GOLD, '-z')
            for r in (0, 1):
                for i in range(4): k.ashlar('tuch', (i - 1.5) * a * 0.32, -a * (0.36 + 0.24 * r) + (0.035 if i % 2 else -0.035), a * 0.33, a * 0.10, f2 + 0.027, 0, WHITE, f2, sides='tb')


def flat_ring(k, role, r0, r1, y, seg, tint=None, up=1, cx=0, cz=0, phase=0.0):
    for i in range(seg):
        a, b = phase + 2 * PI * i / seg, phase + 2 * PI * (i + 1) / seg
        k.f(role, [(cx + math.sin(a) * r0, y, cz + math.cos(a) * r0), (cx + math.sin(b) * r0, y, cz + math.cos(b) * r0), (cx + math.sin(b) * r1, y, cz + math.cos(b) * r1), (cx + math.sin(a) * r1, y, cz + math.cos(a) * r1)], None, tint, (0, up, 0))


def ngon(r, n, phase=0.0, cx=0.0, cz=0.0):
    """regelmäßiges Vieleck, Umlauf mit Außenseite rechts (vorn links → vorn rechts …); r = Eckradius"""
    return [(cx + math.sin(phase + 2 * PI * i / n) * r, cz + math.cos(phase + 2 * PI * i / n) * r) for i in range(n)]


def scale_path(p, k, cx=0.0, cz=0.0): return [(cx + (x - cx) * k, cz + (z - cz) * k) for x, z in p]


def band_walls(k, role, path, y0, y1, batter=0.0, rows=(), tint=None, ops=None, closed=True, cols=None, tfn=None):
    """Wände rund um einen Grundriss; ops = {Seitenindex: [Öffnungen]}; liefert die Wandflächen S je Seite. Anzug über die Gehrung (Ecken schließen)."""
    n = len(path); Ss = []
    for i in range(n if closed else n - 1):
        a, b = path[i], path[(i + 1) % n]; S = wallseg(a[0], a[1], b[0], b[1], batter, y0); L = S.L
        out = [(0, y0), (L, y0), (L, y1), (0, y1)]
        if batter:
            pa, pb = path[(i - 1) % n], path[(i + 2) % n]
            def inset(p, c, q):      # wie weit die Ecke c je Meter Rücksprung entlang der Wand p→… wandert
                d1 = (c[0] - p[0], c[1] - p[1]); d2 = (q[0] - c[0], q[1] - c[1]); l1 = math.hypot(*d1); l2 = math.hypot(*d2)
                cr = (d1[0] * d2[1] - d1[1] * d2[0]) / (l1 * l2); dt = (d1[0] * d2[0] + d1[1] * d2[1]) / (l1 * l2)
                return math.tan(math.atan2(-cr, dt) / 2)
            ta = inset(pa, a, b) if closed or i > 0 else 0; tb = inset(a, b, pb) if closed or i < n - 2 else 0
            db = batter * (y1 - y0); out = [(0, y0), (L, y0), (L - db * tb, y1), (db * ta, y1)]
        k.wall(role, S, out, (ops or {}).get(i, ()), rows, (cols or {}).get(i, ()), tint, tfn); Ss.append(S)
    return Ss
