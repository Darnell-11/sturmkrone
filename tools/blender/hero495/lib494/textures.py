# Patch 4.94B – Texturen der Meshy-Modelle in das Zwei-Karten-Format des Spiels bringen.
#
#   Karte A (sRGB): RGB = Grundfarbe (färbbare Flächen als neutrale Helligkeit), Alpha = Färbemaske
#                   0,2 = Primärfarbe · 0,6 = feste Farbe · 1,0 = Akzentfarbe (nie 0 – sonst verwirft ein WebP-Kodierer die Farbe darunter)
#   Karte B (linear): R, G = Relief (Tangentenraum, z wird im Shader ergänzt) · B = Rauheit · A = Metall
#
# Dazu die Anti-Plastik-Kalibrierung (Patch 4.94B, Abschnitt 1): Stoff 0,84 – 0,95 · Leder 0,55 – 0,70 · Metall Rauheit 0,22 – 0,34 und
# Metallanteil 0,88 – 0,96. Die UV-Inseln werden nach dem Herauslösen der Puppe neu gepackt (doppelte Texeldichte bei gleicher Kartengröße)
# und die Karten in die neue Abwicklung umgerechnet. Reines bpy + numpy.
import bpy, bmesh, os
import numpy as np


def load_map(path, size=None):
    """Bilddatei als Feld (h, w, 4) in den gespeicherten Werten (ohne Farbraum-Umrechnung)."""
    img = bpy.data.images.load(path, check_existing=False)
    img.colorspace_settings.name = 'Non-Color'
    if size and img.size[0] != size:
        img.scale(size, size)
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)


def save_map(arr, path):
    h, w = arr.shape[:2]
    img = bpy.data.images.new('sk_out', w, h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = 'Non-Color'
    img.alpha_mode = 'STRAIGHT'
    img.pixels.foreach_set(np.clip(arr, 0, 1).astype(np.float32).reshape(-1))
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)


def repack_uv(ob, margin=0.004):
    """UV-Inseln neu packen (nach dem Herauslösen der Puppe liegt die halbe Karte brach). Gibt alte und neue UV je Ecke zurück."""
    me = ob.data
    n = len(me.loops)
    old = np.empty(n * 2, dtype=np.float32); me.uv_layers[0].data.foreach_get('uv', old)
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    ob.hide_set(False); ob.hide_viewport = False
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    try:
        bpy.ops.uv.select_all(action='SELECT')
    except Exception:
        pass
    bpy.ops.uv.pack_islands(margin=margin, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    new = np.empty(n * 2, dtype=np.float32); me.uv_layers[0].data.foreach_get('uv', new)
    return old.reshape(n, 2), new.reshape(n, 2)


def resample(ob, old_uv, new_uv, src, size, inset=0.9, skip=None):
    """Karten von der alten in die neue Abwicklung umrechnen: je Dreieck die Zielpunkte füllen. src (h, w, c) → (size, size, c), Maske und
    je Bildpunkt die Nummer seines Dreiecks (−1 = keines). `skip` (je Dreieck): diese Dreiecke bekommen keine Bildpunkte (Füll-Dreiecke
    geschlossener Löcher – in der Meshy-Karte ist dort nichts gemalt)."""
    me = ob.data
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    tl = np.empty(nt * 3, dtype=np.int32); me.loop_triangles.foreach_get('loops', tl); tl = tl.reshape(nt, 3)
    sh, sw, c = src.shape
    dst = np.zeros((size, size, c), dtype=np.float32)
    cov = np.zeros((size, size), dtype=bool)
    tri = np.full((size, size), -1, dtype=np.int32)
    A = new_uv[tl] * size            # (nt, 3, 2) Zielpunkte
    O = old_uv[tl] % 1.0             # (nt, 3, 2) Quell-UV
    for t in range(nt):
        if skip is not None and skip[t]:
            continue
        a = A[t]
        x0 = max(int(np.floor(a[:, 0].min() - 1)), 0); x1 = min(int(np.ceil(a[:, 0].max() + 1)), size - 1)
        y0 = max(int(np.floor(a[:, 1].min() - 1)), 0); y1 = min(int(np.ceil(a[:, 1].max() + 1)), size - 1)
        if x1 < x0 or y1 < y0:
            continue
        xs = np.arange(x0, x1 + 1) + 0.5; ys = np.arange(y0, y1 + 1) + 0.5
        gx, gy = np.meshgrid(xs, ys)
        d = (a[1, 1] - a[2, 1]) * (a[0, 0] - a[2, 0]) + (a[2, 0] - a[1, 0]) * (a[0, 1] - a[2, 1])
        if abs(d) < 1e-9:
            continue
        w0 = ((a[1, 1] - a[2, 1]) * (gx - a[2, 0]) + (a[2, 0] - a[1, 0]) * (gy - a[2, 1])) / d
        w1 = ((a[2, 1] - a[0, 1]) * (gx - a[2, 0]) + (a[0, 0] - a[2, 0]) * (gy - a[2, 1])) / d
        w2 = 1.0 - w0 - w1
        e = 0.75 / max(1.0, np.sqrt(abs(d)))     # ein halber Zielpunkt Rand: keine Lücken an Dreiecksnähten
        m = (w0 >= -e) & (w1 >= -e) & (w2 >= -e)
        if not m.any():
            continue
        o = O[t]
        # Jede Probe bleibt mindestens `inset` Quell-Bildpunkte IM Quell-Dreieck: am Rand einer UV-Insel läge sie sonst auf dem (weißen)
        # Hintergrund der Meshy-Karte – im Spiel zeichneten sich dann alle UV-Nähte als helle Linien auf dem Stoff ab.
        ox = o[:, 0] * sw; oy = o[:, 1] * sh
        ar2 = abs((ox[1] - ox[0]) * (oy[2] - oy[0]) - (ox[2] - ox[0]) * (oy[1] - oy[0]))
        e0 = np.hypot(ox[1] - ox[2], oy[1] - oy[2]); e1 = np.hypot(ox[2] - ox[0], oy[2] - oy[0]); e2 = np.hypot(ox[0] - ox[1], oy[0] - oy[1])
        m0 = min(inset * e0 / max(ar2, 1e-6), 1.0 / 3.0); m1 = min(inset * e1 / max(ar2, 1e-6), 1.0 / 3.0); m2 = min(inset * e2 / max(ar2, 1e-6), 1.0 / 3.0)
        a0 = np.maximum(w0[m], m0); a1 = np.maximum(w1[m], m1); a2 = np.maximum(w2[m], m2)
        sm = a0 + a1 + a2; a0 = a0 / sm; a1 = a1 / sm; a2 = a2 / sm
        u = np.clip(a0 * o[0, 0] + a1 * o[1, 0] + a2 * o[2, 0], 0, 0.99999)
        v = np.clip(a0 * o[0, 1] + a1 * o[1, 1] + a2 * o[2, 1], 0, 0.99999)
        px = (u * sw).astype(np.int32); py = (v * sh).astype(np.int32)
        yy = (gy[m] - 0.5).astype(np.int32); xx = (gx[m] - 0.5).astype(np.int32)
        dst[yy, xx] = src[py, px]
        cov[yy, xx] = True
        tri[yy, xx] = t
    return dst, cov, tri


def drop_accent_islands(ob, dst, cov, tri, min_tris, opts=None):
    """Akzent-Reste entfernen (Umhang): Meshy malt verdeckte Stellen – den Mantelkörper hinter den hängenden Ärmeln – in der Farbe des
    Futters. Das Schlüsselrot wird im Spiel zur Akzentfarbe: auf einem weißen Umhang standen dort gezackte dunkle Flecken. Gewollter Akzent
    (Ärmelaufschläge, Kragen) ist fein modelliert; die Reste liegen auf wenigen großen Dreiecken oder als schmale Schlieren in weißen
    Flächen. Akzent bleibt darum nur auf den Akzent-Inseln im Raum (zusammenhängende Dreiecke mit Rot-Mehrheit) ab `min_tris` Dreiecken und
    auf deren Rand-Dreiecken; alles andere Rötliche nimmt die Farbe des umgebenden färbbaren Stoffs an. Ändert `dst` (Grundfarbe, Metall).
    Rückgabe: (entfernte Inseln, geänderte Bildpunkte)."""
    opts = opts or {}
    me = ob.data
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    rgb = dst[..., 0:3]
    h, s, v = hsv(rgb)
    ah = opts.get('acc_hue', 0.04)
    no_metal = dst[..., 7] <= 0.5
    red = ((h < ah) | (h > 0.99 - ah)) & (s > opts.get('acc_sat', 0.55)) & (v > 0.22) & no_metal & cov
    ok = cov & (tri >= 0)
    cnt = np.bincount(tri[ok], minlength=nt).astype(np.float32)
    rc = np.bincount(tri[ok], weights=red[ok].astype(np.float32), minlength=nt)
    acc = (cnt > 0) & (rc >= 0.5 * cnt)
    if not acc.any():
        return 0, 0
    tv = np.empty(nt * 3, dtype=np.int32); me.loop_triangles.foreach_get('vertices', tv); tv = tv.reshape(nt, 3)
    parent = np.arange(nt)

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]; a = parent[a]
        return a
    owner = {}
    ids = np.where(acc)[0]
    for t in ids:
        for vx in tv[t]:
            o = owner.get(int(vx))
            if o is None:
                owner[int(vx)] = int(t)
            else:
                ra, rb = find(int(t)), find(o)
                if ra != rb:
                    parent[rb] = ra
    root = np.array([find(int(t)) for t in ids])
    size = np.bincount(root, minlength=nt)
    # Akzent bleibt nur auf den großen Inseln und ihrem Rand (Dreiecke, die einen Punkt mit ihnen teilen)
    keep = np.zeros(nt, dtype=bool); keep[ids] = size[root] >= min_tris
    zb = opts.get('acc_z')
    if zb is not None:
        # 4.9.4b: Akzent nur im Höhenband `acc_z` (Blender-Z; Schärpe an der Hüfte) – Meshy malt rote Flecken über die ganze Hose, im Spiel
        # standen sie als gezackte Akzent-Inseln an Wade und Knie
        cz = coords(ob)[tv, 2].mean(axis=1)
        keep[ids] &= (cz[ids] >= zb[0]) & (cz[ids] <= zb[1])
    vflag = np.zeros(len(me.vertices), dtype=bool); vflag[tv[keep].reshape(-1)] = True
    keep = keep | vflag[tv].any(axis=1)
    texsel = np.zeros(cov.shape, dtype=bool); texsel[ok] = ~keep[tri[ok]]
    # überall sonst alles Rötliche (auch der blasse Rand der Flecken und schmale Schlieren in sonst weißen Dreiecken)
    bad = texsel & ((h < 0.05) | (h > 0.95)) & (s > 0.14) & no_metal
    prim = cov & (s < opts.get('prim_sat', 0.2)) & (v > opts.get('prim_val', 0.36)) & no_metal & ~bad
    if not bad.any() or prim.sum() < 64:
        return int(len(set(root[size[root] < min_tris].tolist()))), 0
    med = np.median(rgb[prim], axis=0)
    lum = rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114
    lmed = float(med[0] * 0.299 + med[1] * 0.587 + med[2] * 0.114)
    # Helligkeit der Umgebung (Faltenschatten) mitnehmen: gemittelte Helligkeit des färbbaren Stoffs im Umkreis
    pw = blur(prim.astype(np.float32), 12)
    pl = blur(np.where(prim, lum, 0.0), 12)
    k = np.where(pw > 0.04, pl / np.maximum(pw, 1e-4) / max(lmed, 0.05), 1.0)
    k = np.clip(k, 0.6, 1.15)
    dst[..., 0:3] = np.where(bad[..., None], med[None, None, :] * k[..., None], rgb)
    dst[..., 7] = np.where(bad, 0.0, dst[..., 7])
    return int(len(set(root[size[root] < min_tris].tolist()))), int(bad.sum())


def dilate(arr, mask, iters=12):
    """Ränder der Inseln nach außen fortsetzen (kein Durchbluten des Hintergrunds beim Filtern)."""
    a = arr.copy(); m = mask.copy()
    for _ in range(iters):
        acc = np.zeros_like(a); cnt = np.zeros(m.shape, dtype=np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            sm = np.roll(m, (dy, dx), axis=(0, 1)); sa = np.roll(a, (dy, dx), axis=(0, 1))
            acc += sa * sm[..., None]; cnt += sm
        fill = (~m) & (cnt > 0)
        a[fill] = acc[fill] / cnt[fill][:, None]
        m = m | fill
    return a, m


def grow(mask, r):
    """Maske um r Bildpunkte ausdehnen (Vierer-Nachbarschaft)."""
    m = mask.copy()
    for _ in range(r):
        m = m | np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)
    return m


def close_mask(mask, r):
    """Schließen (ausdehnen, dann schrumpfen): schmale Lücken bis 2·r Bildpunkte gehören danach zur Maske, große Flächen bleiben draußen."""
    return ~grow(~grow(mask, r), r)


def blur(a, r):
    """Einfacher Kastenfilter (zweimal), r in Bildpunkten."""
    out = a.astype(np.float32)
    for _ in range(2):
        for axis in (0, 1):
            acc = np.zeros_like(out)
            for k in range(-r, r + 1):
                acc += np.roll(out, k, axis=axis)
            out = acc / (2 * r + 1)
    return out


def lowpass(a, w, r=12, f=4):
    """Grobe Helligkeit (gewichteter Weichzeichner auf 1/f Auflösung, Kasten r verkleinerte Punkte): Mittel von `a` über die Punkte mit
    Gewicht `w` und das Gewicht selbst, beide wieder in voller Größe."""
    H, W = a.shape
    aw = (a * w).reshape(H // f, f, W // f, f).mean((1, 3)); ww = w.reshape(H // f, f, W // f, f).mean((1, 3))
    aw = blur(aw, r); ww = blur(ww, r)
    lf = aw / np.maximum(ww, 1e-4)
    return np.repeat(np.repeat(lf, f, 0), f, 1), np.repeat(np.repeat(ww, f, 0), f, 1)


def hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1); mn = rgb.min(-1); d = mx - mn
    dd = np.where(d > 1e-6, d, 1.0)
    h = np.where(mx == r, (g - b) / dd, np.where(mx == g, 2.0 + (b - r) / dd, 4.0 + (r - g) / dd))
    h = np.where(d > 1e-6, (h / 6.0) % 1.0, 0.0)
    s = np.where(mx > 1e-6, d / np.where(mx > 1e-6, mx, 1.0), 0.0)
    return h, s, mx


def pack_maps(base, normal, rough, metal, cov, mode='tint', opts=None):
    """Karten A und B aus den umgerechneten Meshy-Karten. mode: 'tint' (Primär/Akzent färbbar), 'hair' (alles Haar = Primär, Rot = Akzent),
    'fixed' (feste Farben: Bosse), 'weapon' (Rot = leuchtender Akzent, sonst fest), 'skin' (Haut = Primär)."""
    opts = opts or {}
    # Zuerst die Ränder aller Inseln nach außen fortsetzen: Masken und Weichzeichner sehen dann nirgends den leeren Hintergrund. Ohne das
    # fiel die Färbemaske an jedem Inselrand auf „feste Farbe“ zurück – im Spiel zeichnete sich jede UV-Naht als helle, ungefärbte Linie ab.
    pad = max(8, base.shape[0] // 64)
    allm, _ = dilate(np.dstack([base[..., :3], normal[..., :3], rough[..., None], metal[..., None]]), cov, pad)
    rgb = allm[..., 0:3].copy(); normal = allm[..., 3:6]; rough = allm[..., 6]; metal = allm[..., 7]
    covd = grow(cov, pad)
    h, s, v = hsv(rgb)
    green = (h > 0.2) & (h < 0.48) & (s > 0.16) & (v > 0.04)
    # Schlüsselgrün am Rand der Kleidung: aus der Umgebung auffüllen
    if green.any():
        filled, _ = dilate(np.dstack([rgb, rough[..., None], metal[..., None]]), covd & ~green, 24)
        rgb = np.where(green[..., None], filled[..., :3], rgb)
        rough = np.where(green, filled[..., 3], rough); metal = np.where(green, filled[..., 4], metal)
        h, s, v = hsv(rgb)
    lum = rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114
    is_metal = metal > 0.5
    # Akzent = Schlüsselrot des Konzepts; durchscheinend gezeichnete Kristalle sind blasser (acc_sat) und ziehen ins Rosa (acc_hue)
    ah = opts.get('acc_hue', 0.04)
    red = ((h < ah) | (h > 0.99 - ah)) & (s > opts.get('acc_sat', 0.55)) & (v > 0.22)
    unify = None
    if opts.get('unify') and mode == 'tint':
        # 4.9.4b: einfarbiger Stoff (Umhang) – das Futter-Rot, das Meshy gezackt auf die Außenseite malt, und der Grundstoff werden EINE
        # färbbare Fläche (Helligkeit angeglichen, sonst bliebe der Fleck als hellere Insel stehen); Goldborten bleiben feste Farbe
        gold = (h > 0.06) & (h < 0.19) & (s > 0.28) & (v > 0.28)
        unify = covd & ~gold & ~is_metal
        redm = ((h < 0.08) | (h > 0.85)) & (s > 0.3) & unify
        rest = unify & ~redm
        if redm.any() and rest.any():
            k = float(np.median(lum[rest])) / max(float(np.median(lum[redm])), 1e-3)
            lum = np.where(redm, lum * k, lum)
        # Borten und Epauletten (deutlich heller als der Stoff) werden die Akzentfläche: im Spiel in der Borten-Farbe der Figur
        med = float(np.median(lum[unify])) if unify.any() else 0.2
        trim = (unify & (lum > max(0.3, 1.9 * med))) | (gold & covd & ~is_metal)
        trim = close_mask(trim, 2) & covd & ~is_metal
        unify = unify & ~trim
        red = trim
    if mode in ('tint', 'hair', 'skin', 'weapon'):
        accent = red & (~is_metal if mode != 'weapon' else True)
    else:
        accent = np.zeros_like(red)
    if mode == 'tint':
        primary = (s < opts.get('prim_sat', 0.2)) & (v > opts.get('prim_val', 0.36)) & ~is_metal & ~accent
        # gezeichnete Nähte, Knopfleisten und Faltenschatten sind dunkle, schmale Linien IM Stoff: sie werden mitgefärbt. Ohne das blieben sie
        # als feste Farbe stehen und zeichneten sich auf dunkel gefärbtem Stoff als helle Linien ab (Sichtprüfung: „Plastik-Nähte“).
        seam = close_mask(primary, opts.get('seam', max(3, base.shape[0] // 256))) & ~primary & ~is_metal & ~accent & (s < opts.get('prim_sat', 0.2) + 0.14)
        primary = primary | seam
        if unify is not None:
            primary = unify
    elif mode == 'hair':
        primary = ~accent & ~is_metal
    elif mode == 'skin':
        primary = ~accent & (v > 0.3) & (s > 0.08)
    else:
        primary = np.zeros_like(red)
    # Masken leicht glätten (keine Treppen an Säumen), dann die Farbe der färbbaren Flächen neutralisieren
    wp = blur(primary.astype(np.float32), 1); wa = blur(accent.astype(np.float32), 1)
    # die Farbe wird einen Bildpunkt breiter neutralisiert als die Maske reicht: kein roter Saum der Schlüsselfarbe an den Rändern
    cp = (wp > 0.04)[..., None]; ca = (wa > 0.04)[..., None]

    def neutral(mask, ref_pct):
        if mask.sum() < 16:
            return lum
        ref = np.percentile(lum[mask & cov] if (mask & cov).any() else lum[mask], ref_pct)
        return np.clip(lum / max(ref, 0.05), 0.0, 1.15)
    out = rgb.copy()
    if primary.any():
        d = neutral(primary, 82 if mode != 'skin' else 75)
        dl = opts.get('delight', 0.7) if mode == 'tint' else 0.0
        if dl > 0 and (primary & cov).any():
            # 4.9.4b Delighting: grobe Schatten, die Meshy aus dem Licht der Konzeptgrafik in die Grundfarbe malt (dunkle Flecken an Schenkel,
            # Hüfte, Rücken), zu `dl` aus der färbbaren Fläche nehmen – Webstruktur, Nähte und Falten (kleiner als ~5 cm) bleiben
            lf, wf = lowpass(d, (primary & cov).astype(np.float32))
            ref = float(np.median(d[primary & cov]))
            flat = np.clip(d * ref / np.maximum(lf, 0.15), 0.0, 1.15)
            d = np.where(wf > 0.05, d * (1 - dl) + flat * dl, d)
        # Falten und Webstruktur bleiben als Helligkeit, die Farbe kommt im Spiel aus der Primärfarbe
        d = np.clip(0.30 + 0.70 * d, 0.0, 1.0) if mode != 'hair' else np.clip(0.18 + 0.86 * d, 0.0, 1.0)
        out = np.where(cp, d[..., None], out)
    if accent.any():
        d = np.clip(0.25 + 0.80 * neutral(accent, 85), 0.0, 1.0)
        out = np.where(ca, d[..., None], out)
    # 4.9.4b: dezenter Falten-/Naht-Kontrast (Kragen, Gürtel, Knopfleisten, Säume): Mulden der Meshy-Reliefkarte (negative Divergenz der
    # Normalen) bis `crease` dunkler, Grate um ein Drittel davon heller – die Struktur bleibt auch bei Gegenlicht und in der Ferne lesbar
    nxs = normal[..., 0] * 2.0 - 1.0; nys = normal[..., 1] * 2.0 - 1.0
    div = blur((np.roll(nxs, -1, axis=1) - np.roll(nxs, 1, axis=1) + np.roll(nys, -1, axis=0) - np.roll(nys, 1, axis=0)) * 0.5, 1)
    cr = opts.get('crease', 0.10 if mode == 'fixed' else 0.14)
    if mode != 'skin' and cr > 0:
        g = div * (6.0 * base.shape[0] / 2048.0)
        shade = 1.0 - np.clip(-g, 0.0, 1.0) * cr + np.clip(g, 0.0, 1.0) * cr * 0.33
        out = out * shade[..., None]
    alpha = 0.6 + 0.4 * wa - 0.4 * wp
    # ---------- Rauheit und Metall kalibriert ----------
    r_in = rough
    leather = (~is_metal) & (h > 0.01) & (h < 0.13) & (s > 0.28) & (v < 0.62) & ~accent & ~primary
    rvar = r_in - blur(r_in, 8)
    cloth_r = np.clip(0.895 + rvar * 0.6, 0.84, 0.95)
    leather_r = np.clip(0.625 + rvar * 0.8, 0.55, 0.70)
    metal_r = np.clip(0.28 + rvar * 0.9, 0.22, 0.34)
    if mode == 'hair':
        r_out = np.clip(0.62 + rvar * 0.6, 0.5, 0.75)
    elif mode == 'skin':
        r_out = np.clip(0.56 + rvar * 0.5, 0.46, 0.66)
    else:
        r_out = cloth_r
        r_out = np.where(leather, leather_r, r_out)
        # Stiefel und Lederhandschuhe: die färbbare Hauptfläche IST Leder (im Konzept weiß gezeichnet, damit sie sich färben lässt)
        if opts.get('prim_mat') == 'leather':
            r_out = np.where(primary, leather_r, r_out)
            leather = leather | primary
        # lackierte, polierte Flächen ohne Metall (Lackrüstung, blanke Stiefel, Edelsteine): glatter, aber nie spiegelnd
        glossy = (~is_metal) & (r_in < 0.36) & ~primary & ~leather
        r_out = np.where(glossy, np.clip(0.36 + r_in * 0.4, 0.36, 0.52), r_out)
    wm = blur(is_metal.astype(np.float32), 1)
    r_out = r_out * (1 - wm) + metal_r * wm
    m_out = np.clip(wm * (0.92 + rvar * 0.4), 0.0, 0.96)
    m_out = np.where(wm > 0.5, np.clip(m_out, 0.88, 0.96), m_out)
    # ---------- Relief: Meshy-Karte plus Feinrelief aus der gezeichneten Struktur der Grundfarbe ----------
    n = normal[..., :3] * 2.0 - 1.0
    nx, ny = n[..., 0], n[..., 1]
    hp = lum - blur(lum, 3)
    gx = (np.roll(hp, -1, axis=1) - np.roll(hp, 1, axis=1)) * 0.5
    gy = (np.roll(hp, -1, axis=0) - np.roll(hp, 1, axis=0)) * 0.5
    k = opts.get('detail', 2.6)
    gl = np.sqrt(gx * gx + gy * gy) + 1e-6
    lim = np.minimum(1.0, 0.05 / gl)            # harte Farbkanten (Stoff neben Leder) erzeugen keinen Grat
    nx = np.clip(nx * 1.5 - gx * lim * k, -0.6, 0.6); ny = np.clip(ny * 1.5 - gy * lim * k, -0.6, 0.6)
    A = np.dstack([out, alpha])
    B = np.dstack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, r_out, m_out])
    A, _ = dilate(A, covd, 10); B, _ = dilate(B, covd, 10)
    stats = {'primary': float((primary & cov).sum() / max(1, cov.sum())), 'accent': float((accent & cov).sum() / max(1, cov.sum())),
             'metal': float((is_metal & cov).sum() / max(1, cov.sum())), 'leather': float((leather & cov).sum() / max(1, cov.sum())),
             'fill': float(cov.mean())}
    return A, B, stats
