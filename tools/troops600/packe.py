# Massentruppen 6.0: alles zu einem Paket für das Spiel. Schreibt Zwischenstand (roh.bin + roh.json) und die beiden Bilder; `pack.mjs` rechnet daraus
# die Entfernungsstufen und die fertige Datei public/models/troops/truppen.bin. Aufruf: py packe.py && node pack.mjs
import sys, json
from PIL import Image
from plan import *
from ueber import UEBER
TYPEN = {'schwert': ['dreispitz', 'kapitaen', 'zweispitz', 'kabuto', 'bandana'], 'musketier': ['dreispitz', 'kapitaen', 'zweispitz', 'helm', 'kabuto'], 'schlaeger': ['helm', 'kabuto'], 'ueberlebend': ['bandana']}
NAMEN_T = ['kopf', 'bart', 'schwert', 'musketier', 'schlaeger', 'ueberlebend', 'faust', 'hand', 'schild', 'saebel', 'muskete', 'pike'] + HUT
KLEIDER = ['schwert', 'musketier', 'schlaeger', 'ueberlebend']; GESICHTSZEILEN = 24
DREH = np.diag([-1., 1., -1.])   # Datei-Raum (Blick −z) -> Spiel (Blick +z)
STATUR = .06


lin = lambda c: np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4)
HOSE, HAUPT, ZIER, FEST, METALL, HAUT = range(6)


def kachel_bilder(n):
    """Ein Teil: gebackene Bilder -> (Farbe linear, Klasse je Bildpunkt, Relief, Verdeckung, Haut); je Gesicht eine Fassung"""
    from scipy.ndimage import distance_transform_edt, gaussian_filter
    z = teil(n)['z']; aus = []
    for f in range(4 if n == 'kopf' else 1):
        q = str(f) if f else ''; C, M, R, ao, da = z['c' + q].astype(float), z['m' + q], z['relief' + q].astype(float), z['ao' + q].mean(2).astype(float), z['da' + q]; i = distance_transform_edt(~da, return_distances=False, return_indices=True); C, M, R, ao = C[i[0], i[1]], M[i[0], i[1]], R[i[0], i[1]], ao[i[0], i[1]]
        if n in RED: ao = gaussian_filter(ao, 1.2)
        if n == 'schild': aus.append(dict(C=C, K=np.full(ao.shape, FEST), R=R, ao=np.clip(ao, 0, 1), da=da, M=M, gesicht=f, bart=None, w=np.stack([np.clip(1 - 2 * M[..., 1], 0, 1), M[..., 0], np.clip(2 * M[..., 1] - 1, 0, 1), 0 * ao, M[..., 2] / 1.4], -1))); continue   # gemalte Kanten: weiche Anteile statt harter Klassen
        K = np.where(M[..., 2] > .5, METALL, np.where(M[..., 0] > .5, HAUPT, np.where(M[..., 1] < .25, HOSE, np.where(M[..., 1] > .75, ZIER, FEST)))); aus.append(dict(C=C, K=K, R=R, ao=np.clip(ao, 0, 1), da=da, M=M, gesicht=f, bart=z.get('bart' + q)))
    return aus


RED = KLEIDER + ['dreispitz', 'kapitaen', 'zweispitz', 'bandana']
def mehrheit(b, L, N, wo, sigma=1.6, halt=.30, klein=.16):
    """Splitter der Farbzuordnung (Fehler der Vorlagen) dem umgebenden Stoff zuschlagen – gezählt wird im Raum, nicht im Bild (die Kacheln sind zerschnitten); Innen- und Außenseite getrennt"""
    from scipy.ndimage import gaussian_filter
    P = L[wo]; aussen = ((P[:, 0] * N[wo][:, 0] + (P[:, 2] - .02) * N[wo][:, 2]) > 0).astype(int); lo = P.min(0) - .02; I = ((P - lo) / .004).astype(int); dim = I.max(0) + 6; k = b['K'][wo]; neu = k.copy()
    for s in (0, 1):
        q = aussen == s
        if not q.any(): continue
        J = tuple(I[q].T); ges = np.zeros(dim, np.float32); np.add.at(ges, J, 1); g = np.maximum(gaussian_filter(ges, sigma), 1e-6); A = np.stack([gaussian_filter(np.bincount(np.ravel_multi_index(J, dim), weights=(k[q] == c).astype(np.float32), minlength=int(np.prod(dim))).reshape(dim).astype(np.float32), sigma)[J] / g[J] for c in range(5)], 1)
        ist = A[np.arange(len(A)), k[q]]; grenze = np.where(k[q] >= FEST, klein, halt); weg = ist < grenze; neu[np.nonzero(q)[0][weg]] = A[weg].argmax(1)
    K = b['K'].copy(); K[wo] = neu; return K, int((neu != k).sum())


def vieleck(H, X, Z):
    """vorzeichenbehafteter Abstand (m, innen positiv) zu einem links-rechts-gleichen Umriss; H = rechte Hälfte (|x|, Höhe) von oben nach unten"""
    V = np.array(H + [(-a, c) for a, c in H[::-1]], float); d = np.full(X.shape, 9.0); innen = np.zeros(X.shape, bool)
    for a, c in zip(V, np.roll(V, -1, 0)):
        e = c - a; t = np.clip(((X - a[0]) * e[0] + (Z - a[1]) * e[1]) / max(e @ e, 1e-12), 0, 1); d = np.minimum(d, np.hypot(X - a[0] - t * e[0], Z - a[1] - t * e[1])); j = (a[1] > Z) != (c[1] > Z); innen ^= j & (X < (c[0] - a[0]) * (Z - a[1]) / np.where(c[1] == a[1], 1e-9, c[1] - a[1]) + a[0])
    return np.where(innen, d, -d)


LATZ = [(0, 1.425), (.06, 1.447), (.150, 1.468), (.197, 1.432), (.160, 1.36), (.138, 1.29), (.122, 1.23), (.112, 1.175), (.103, 1.12), (.097, 1.06), (.097, .98), (0, .97)]
WESTE = [(0, 1.50), (.085, 1.50), (.099, 1.42), (.101, 1.12), (.099, 1.06), (.106, 1.0), (.119, .94), (.10, .89), (0, .885)]
JABOT = [(0, 1.50), (.075, 1.50), (.060, 1.46), (.045, 1.44), (.066, 1.39), (.082, 1.35), (.078, 1.31), (.086, 1.255), (.050, 1.252), (0, 1.268)]


def uniform(n, b):
    """Uniformteile nach ihrer Lage am Körper ordnen: Splitter weg, zweireihiger Latz, Weste und Jabot, reinrote Schärpen in die Zierfarbe"""
    I, L, N = raster(n); C, K = b['C'], b['K']; st = teil(n)['z']['stueck'][np.maximum(I, 0)]; da = I >= 0; X, Y, Z = L[..., 0], L[..., 1], -L[..., 2]; NZ = -N[..., 2]; oben = da & (st == 0)
    rot = da & (st < 2) & (C[..., 0] > .16) & (C[..., 0] > 3.2 * C[..., 1]) & (C[..., 0] > 3.2 * C[..., 2]) & (K == FEST); h = C[rot][:, 0]; C[rot] = (np.clip(h / max(np.median(h), 1e-3), .5, 1.5) * .5)[:, None] if len(h) else 0; K[rot] = ZIER
    for s in (0, 1):
        w = da & (st == s)
        if w.any() and (s == 0 or n == 'schlaeger'): K2, z = mehrheit(b, L, N, w); neu = (K2 != K) & (K2 <= ZIER); C[neu] = np.where(K[neu][:, None] <= ZIER, C[neu], .5); alt = (K2 != K) & (K2 == FEST); C[alt] = np.median(C[w & (K == FEST)], axis=0) if alt.any() else 0; K[:] = K2; print('  ', n, 'Splitter', s, z)
    if n == 'musketier': w = oben & (K >= FEST) & (Y < 1.44) & ((Z < .03) | (np.abs(X) > .2) | (Y < .95)); K[w] = HAUPT; C[w] = .5
    w = da & (st == 2) & (K <= ZIER); C[w] = np.median(C[da & (st == 2) & (K == FEST)], axis=0) if w.any() else 0; K[w] = FEST   # Stiefel bleiben Leder
    if n in ('schwert', 'musketier'): w = oben & (K >= FEST); d = ruhig((w & (K == K)).astype(float), L, N, oben, .004, 2.6); q = np.zeros(K.shape); q[oben] = d; w &= q < (.50 if n == 'schwert' else .35); K[w] = HAUPT; C[w] = .5
    # Verdeckung: im Tuch nur die breiten Schatten (zwischen den Lagen der Vorlagen liegen dunkle Haarlinien und Flecken, die es am Mann nicht gibt)
    fein, breit = np.zeros(K.shape), np.zeros(K.shape); fein[da] = ruhig(b['ao'], L, N, da, .004, 1.5); breit[da] = ruhig(b['ao'], L, N, da, .006, 3.4); w = da & (st < 2) & (K <= ZIER); b['ao'] = np.where(w, np.maximum(b['ao'], breit * .97), np.where(da, np.maximum(b['ao'], fein * .97), b['ao']))
    aus = aussen_von(L.reshape(-1, 3), N.reshape(-1, 3)).reshape(K.shape) & w; q = np.percentile(b['ao'][da & (st < 2)], 75) * .70; b['ao'] = np.where(aus & (b['ao'] < q), q - (q - b['ao']) * .30, b['ao'])   # außen im Tuch nie schwarz: die Vorlage hat dort Taschen und Risse unter der Oberfläche
    # Futter, das fast in der Außenlage liegt, tritt in Bewegung und in den gröberen Stufen hervor: es bekommt die Verdeckung der Außenlage, sonst steht dort ein dunkler Fleck
    from scipy.spatial import cKDTree
    f = w & ~aus & (st == 0); A = aus & (st == 0); d, j = cKDTree(L[A]).query(L[f], distance_upper_bound=.012, workers=6); q = np.isfinite(d); j = np.where(q, j, 0); q &= ((L[f] - L[A][j]) * N[A][j]).sum(1) > -.0045; g = b['ao'][f]; print('  ', n, 'Futter an der Außenlage', int(q.sum()), 'von', len(q)); g[q] = np.maximum(g[q], b['ao'][A][j][q]); b['ao'][f] = g
    hell = np.percentile(b['ao'][da & (st < 2)], 75); b['ao'] = np.where(da, np.maximum(b['ao'], .22 * hell), b['ao']); glatt = lambda w, k: (b['ao'].__setitem__(w, np.maximum(breit[w], .90 * hell)), b['R'].__setitem__(w, .5 + (b['R'][w] - .5) * k))   # neu gezeichnete Flächen: alte Aufschläge und Säume der Vorlage weg
    tuch = oben & (K <= ZIER); rand = np.zeros(K.shape); kn = []; knopf = lambda w, d, r, f: kn.append((w.copy(), d, r, f))   # Knöpfe erst nach dem Glätten zeichnen, es frisst so kleine Flächen auf
    if n == 'schwert':   # zweireihiger Latz: die ganze Brust nach ihrer Lage, ohne Rücksicht auf die zerrissenen Aufschläge der Vorlage; Messingknöpfe neu
        d = vieleck(LATZ, X, Y); f = oben & (K >= FEST); q = np.zeros(K.shape); q[oben] = ruhig(f.astype(float), L, N, oben, .006, 2.6); f &= (Z > .0) & (d > .004) & (q < .30); K[f] = ZIER; C[f] = .5; tuch |= f   # die alten Knöpfe der Vorlage
        v = tuch & (Z > .0) & (d > -.02)
        K[tuch & (K == ZIER) & (((Y > .80) & (np.abs(X) < .56) & (Y < 1.47)) | ((Z < .02) & (Y < 1.47) & (np.abs(X) < .56)))] = HAUPT; K[v & (d > 0)] = ZIER; rand = np.exp(-((d - .004) / .0016) ** 2) * v * (NZ > .12); glatt(v & (d > 0) & (K == ZIER), .3)
        for i in range(6): y = 1.40 - .062 * i; knopf(v & (NZ > .1), np.hypot(np.abs(X) - (.128 - .011 * i), Y - y), .0085, (.42, .28, .09))
    if n == 'musketier':
        v = oben & (Z > .0); d = vieleck(WESTE, X, Y); w = v & (d > -.004) & (np.abs(X) < .11) & (K == HAUPT); K[w] = HOSE; C[w] = .5; glatt(w | (v & (Y < 1.09) & (d > -.004) & (np.abs(X) < .15)), .35); r = np.hypot(X, Z + .01); j = (v & (vieleck(JABOT, X, Y) > 0)) | (oben & (Y > 1.462) & (r < .092) & (K <= HAUPT)); K[j] = FEST; g = C[j].mean(1); C[j] = np.array([.70, .66, .57]) * np.clip(g / .5, .55, 1.25)[:, None]
        for y in (1.215, 1.165, 1.115, 1.065, 1.015): knopf(v & (NZ > .05), np.hypot(X, Y - y), .0085, (.42, .28, .09))
    if n != 'schlaeger':   # Taille hinten: zwei Knöpfe über der Rockfalte
        knopf(oben & (Z < -.02) & (NZ < -.1), np.hypot(np.abs(X) - .055, Y - 1.045), .0095, (.42, .28, .09))
    K0, C0 = K.copy(), C.copy(); ws = [glaetten(C, K, L, N, da & (st == s), 5 if n != 'schlaeger' else 3) for s in (0, 1) if (da & (st == s)).any()]; b['w'] = ws[0] if len(ws) < 2 else np.where((st == 1)[..., None], ws[1], ws[0])   # Rock und Hose getrennt: sonst färbt die Hose durch den Rock
    if n == 'musketier':   # Weste und Jabot bleiben weiß: der Rock dahinter färbte in die Falten
        m = oben & (Z > .0) & ((vieleck(WESTE, X, Y) > -.004) | (vieleck(JABOT, X, Y) > 0)) & (np.abs(X) < .11) & (K0 != HAUPT); w = m & (K == HAUPT); K[w] = K0[w]; C[w] = C0[w]; b['vor'] = m; g = b['w'][m]; g[:, HAUPT] = 0; e = np.eye(5, dtype=g.dtype)[np.minimum(K[m], 4)]; q = g.sum(1, keepdims=True); b['w'][m] = np.where(q > .3, g / np.maximum(q, 1e-3), e)
    # gefärbtes Tuch: nur ruhige Helligkeitsunterschiede behalten (die Vorlagen tragen dunkle Säume zwischen ihren alten Farben), Falten kommen aus Licht und Relief
    tuch = da & (st < 2) & (K <= ZIER); g = np.clip(ruhig(C.mean(1 if C.ndim == 2 else 2), L, N, tuch) / .5, .5, 1.5); C[tuch] = (.5 * (1 + .55 * np.clip(g - 1, -.30, .16)))[:, None]
    getragen(C, da, tuch, st, X, Y, Z)
    if (da & (st == 1)).any() and n != 'ueberlebend': hosenlatz(C, da & (st == 1) & (K == HOSE), X, Y, Z)
    for w, d, r, f in kn:
        k = w & (K <= ZIER) & (d < r * 1.22); t = np.clip((r - d) / .0024 + .5, 0, 1)[k][:, None]; C[k] = C[k] * .62 * (1 - t) + np.array(f) * (1.2 - .55 * d[k] / r)[:, None] * t; b['w'][k] = b['w'][k] * (1 - t) + np.eye(5, dtype=np.float32)[METALL] * t; K[k & (d < r)] = METALL
    C *= (1 - .45 * rand)[..., None]; b['stueck'] = st; b['haut'] = (da & (st == 3)).astype(float); return b


def gitter(P, innen, h, rand=.02):
    """Raster im Raum für eine Punktwolke; Innen- und Außenseite getrennt (sie liegen näher beieinander als eine Zelle)"""
    lo = P.min(0) - rand; f = (P - lo) / h; f[:, 0] += innen * (np.ceil(f[:, 0].max()) + 12); J = np.round(f).astype(np.int64); dim = J.max(0) + 6; return f, np.ravel_multi_index(tuple(J.T), dim), dim


def aussen_von(P, N): return (P[:, 0] * N[:, 0] + (P[:, 2] - .02) * N[:, 2]) > 0


def glaetten(C, K, L, N, wo, klassen, h=.0030, sig=1.35):
    """Grenzen zwischen den Stoffen als glatte Linie im Raum ziehen statt als Treppe der groben Vorlage. Rückgabe: Anteil je Klasse (weicher Übergang von
    wenigen Millimetern – die Grafikkarte vergrößert ihn und schneidet ihn im Shader scharf); wer die Klasse wechselt, bekommt die Farbe seines neuen Stoffs"""
    from scipy.ndimage import gaussian_filter, map_coordinates
    from scipy.spatial import cKDTree
    W = np.zeros((*K.shape, 5), np.float32); np.put_along_axis(W, np.minimum(K, 4)[..., None], 1, -1)
    if not wo.any(): return W
    wo = wo & (K < klassen); P = L[wo]; f, j, dim = gitter(P, aussen_von(P, N[wo]), h); k = K[wo]; m = int(np.prod(dim)); gg = np.maximum(gaussian_filter(np.bincount(j, minlength=m).reshape(dim).astype(np.float32), sig), 1e-5); A = np.zeros((len(P), 5), np.float32)
    for c in range(klassen):
        if (k == c).any(): A[:, c] = map_coordinates(gaussian_filter(np.bincount(j, weights=(k == c).astype(np.float32), minlength=m).reshape(dim).astype(np.float32), sig) / gg, f.T, order=1)
    r = np.argsort(A, 1); z = np.arange(len(A)); a1, a2 = A[z, r[:, -1]], A[z, r[:, -2]]; t = np.clip(.5 + (a1 - a2) / np.maximum(a1 + a2, 1e-5) * .5, .5, 1); A[:] = 0; A[z, r[:, -1]] = t; A[z, r[:, -2]] = 1 - t; neu = r[:, -1]; q = C[wo]
    for c in range(klassen):
        w = (neu == c) & (k != c)
        if not w.any(): continue
        if c <= ZIER: q[w & (k > ZIER)] = .5
        if c > ZIER and (k == c).any(): q[w] = q[k == c][cKDTree(P[k == c]).query(P[w])[1]]
    C[wo] = q; K[wo] = neu; W[wo] = A; return W


def ruhig(g, L, N, wo, h=.0035, sig=1.6):
    """Helligkeit im Raum gemittelt (Rauschen und Säume der Vorlage weg, breite Schatten bleiben)"""
    from scipy.ndimage import gaussian_filter, map_coordinates
    P = L[wo]; f, j, dim = gitter(P, aussen_von(P, N[wo]), h); m = int(np.prod(dim)); a = gaussian_filter(np.bincount(j, minlength=m).reshape(dim).astype(np.float32), sig); b = gaussian_filter(np.bincount(j, weights=g[wo], minlength=m).reshape(dim).astype(np.float32), sig); return map_coordinates(b / np.maximum(a, 1e-5), f.T, order=1)


_wolke = {}
def wolken(X, Y, Z, gr, saat):
    """weiches Rauschen im Raum (Mittel 0, Streuung 1), Fleckengröße `gr` in Metern: läuft über Nähte und Kachelgrenzen hinweg"""
    from scipy.ndimage import gaussian_filter, map_coordinates
    if saat not in _wolke: r = gaussian_filter(np.random.default_rng(saat).random((64, 64, 64)), 1.6, mode='wrap'); _wolke[saat] = ((r - r.mean()) / r.std()).astype(np.float32)
    return map_coordinates(_wolke[saat], np.stack([X, Y, Z]) / (gr / 4), order=1, mode='grid-wrap')


def getragen(C, da, tuch, st, X, Y, Z):
    """Getragenes Zeug: von der Sonne verschossene Schultern, Flecken, Staub und Spritzer am Saum und an den Stiefeln, blanke Ellbogen und Knie"""
    fl = .55 * wolken(X, Y, Z, .16, 1) + .45 * wolken(X, Y, Z, .05, 2); fein = wolken(X, Y, Z, .014, 3); t = np.ones(X.shape); st_ = lambda a, b, v: (lambda q: q * q * (3 - 2 * q))(np.clip((v - a) / (b - a), 0, 1))
    t += .035 * fl + .018 * fein + .07 * st_(1.36, 1.47, Y); C[tuch] *= t[tuch][:, None]
    staub = np.clip((1 - st_(.42, .78, Y)) * (.40 + .30 * fl + .22 * fein), 0, .75) * (st < 2) + np.clip((1 - st_(.02, .30, Y)) * (.62 + .30 * fl + .25 * fein), 0, .85) * (st == 2); w = da & (staub > 0) & (st < 3); s = staub[w][:, None]
    schmutz = np.array([.21, .155, .105]); C[w] = np.where((st[w] == 2)[:, None], C[w] * (1 - .6 * s) + schmutz * .75 * .6 * s, C[w] * (1 - s * np.array([.20, .27, .36])))


def hosenlatz(C, wo, X, Y, Z):
    """Kniehose der Zeit: Latz vorn mit zwei Nähten, Bund, vier Knöpfen, Seitennaht und Knieband mit Knöpfen"""
    li = lambda d, b: np.exp(-(d / b) ** 2); v = Z > .02; ax = np.abs(X); d = np.zeros(X.shape); d = np.maximum(d, v * li(ax - .088, .0016) * (Y > .845) * (Y < .985)); d = np.maximum(d, v * li(Y - .985, .0016) * (ax < .089)); d = np.maximum(d, v * li(X, .0013) * (Y > .80) * (Y < .846) * .7); d = np.maximum(d, li(Z + .012, .0015) * (ax > .10) * .7); hell = np.zeros(X.shape)
    for x in (.030, .074): r = np.hypot(ax - x, Y - .971); hell = np.maximum(hell, v * (r < .0075)); d = np.maximum(d, v * li(r - .0085, .0014))
    C[wo] = (C * (1 - .5 * d)[..., None])[wo]; C[wo & (hell > 0)] *= 1.12


def gesicht(b):
    """Haut im Freien: gerötete Wangen und Nase, Bartschatten, Poren, Falten des Alters; je Gesicht verschieden"""
    from scipy.ndimage import gaussian_filter
    I, L, N = raster('kopf'); C = b['C']; f = b['gesicht']; X, Y, Z = np.abs(L[..., 0]), L[..., 1], -L[..., 2]; r, g, bl = np.moveaxis(np.maximum(C, 1e-4), -1, 0); st = lambda x, a, c: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (c - a), 0, 1)); h = st(r / g, 1.25, 1.5) * (1 - st(r / g, 3.0, 3.8)) * st(g / bl, 1.02, 1.2) * st(r, .10, .2)
    if b['bart'] is not None: h = h * (1 - b['bart'])
    h = gaussian_filter(h, 1.0); rng = np.random.default_rng(11 + f); korn = gaussian_filter(rng.random(h.shape), .8); korn = (korn - korn.mean()) / korn.std(); fleck = gaussian_filter(rng.random(h.shape), 9); fleck = (fleck - fleck.mean()) / fleck.std()
    vorn = st(Z, .02, .06); wange = np.exp(-((X - .038) / .02) ** 2 - ((Y - 1.625) / .02) ** 2) * vorn; nase = np.exp(-(X / .014) ** 2 - ((Y - 1.628) / .018) ** 2) * st(Z, .07, .09); rot = (.30, .22, .55, .34)[f] * wange + (.45, .30, .75, .6)[f] * nase; C *= 1 + (np.stack([rot * .16, -rot * .30, -rot * .26], -1)) * h[..., None]
    kinn = st(Y, 1.525, 1.545) * (1 - st(Y, 1.600, 1.622)) * st(Z, -.012, .03) * (1 - np.exp(-(X / .024) ** 2 - ((Y - 1.583) / .006) ** 2)); lippe = np.exp(-((Y - 1.602) / .007) ** 2) * st(Z, .06, .08) * (X < .03); bs = np.clip(np.maximum(kinn, lippe), 0, 1) * (.42, .50, .30, .46)[f]; pkt = np.clip(.62 + .42 * korn, 0, 1.3); C *= (1 - (bs * pkt * h)[..., None] * np.array([.62, .52, .44]))
    C *= (1 + h * (.030 * korn + .050 * fleck))[..., None]
    haarig(b, C, X, Y, Z, h, f, rng)
    if f == 3: C[..., :] *= (1 - .20 * h * np.exp(-((np.mod(Y * 1000 + 6 * np.sin(X * 90), 8.5) - 4.2) / .8) ** 2) * st(Y, 1.672, 1.682) * (1 - st(Y, 1.712, 1.722)) * (X < .045) * vorn)[..., None]   # Stirnfalten
    b['haut'] = h; b['C'] = C; return b


BRAUEN = [(.045, .028, .018), (.020, .015, .012), (.17, .075, .035), (.20, .18, .165)]
def haarig(b, C, X, Y, Z, h, f, rng):
    """Kurz geschorene Seiten, Nacken, Bart: feine Strähnen und ein Rand, der in Stoppeln ausläuft statt wie ausgeschnitten zu enden"""
    from scipy.ndimage import distance_transform_edt, gaussian_filter
    st = lambda a, c, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (c - a), 0, 1)); norm = lambda q: (q - q.mean()) / q.std(); haut = np.median(C[h > .9], axis=0); strich = norm(gaussian_filter(rng.random(h.shape), (4.5, .55))); breit = norm(gaussian_filter(rng.random(h.shape), (14, 2.2))); punkt = norm(gaussian_filter(rng.random(h.shape), .62))
    ohr = (X > .064) & (Z < .035) & (Z > -.03) & (Y > 1.59) & (Y < 1.70); auge = (X < .062) & (Z > .045) & (Y > 1.585) & (Y < 1.70); zone = b['da'] & (h < .5) & (Y > 1.50) & ~auge; bart = b['bart'] if b['bart'] is not None else np.zeros(h.shape)
    kopf = zone & (bart < .4) & ~(ohr & (h > .2)); C[kopf] *= (1 + .16 * strich + .10 * breit)[kopf][:, None]; w = bart > .3; C[w] *= (1 + .20 * strich + .13 * breit)[w][:, None]
    for m, tief, unten in ((kopf & ((Z < .02) | (Y < 1.70)), 46, 1.735), (w, 15, 9)):   # Rand ausdünnen (Bildpunkte)
        d = distance_transform_edt(m | ~b['da']); dicht = st(0, tief, d) if unten < 9 else st(0, tief, d) * .75 + .25; dicht = np.maximum(dicht, st(unten - .06, unten, Y)) if unten < 9 else dicht; a = np.clip(st(-.95, .95, punkt * .34 + strich * .30 + (dicht * 2.5 - .95)), 0, 1); a = np.where(m, np.maximum(a, dicht * .55), 1); C[m] = (C * a[..., None] + haut * .68 * (1 - a[..., None]))[m]
    q = (X < .062) & (Z > .05) & (Y > 1.660) & (Y < 1.712) & b['da']; lum = C.mean(2); k = q * (1 - st(.06, .16, lum)); C[:] = C * (1 - .75 * k[..., None]) + np.array(BRAUEN[f]) * .75 * k[..., None]


def bilder():
    """Atlas: Farbe 4096 × 1664 (sRGB) · Masken 2048 × 832 (Hauptfarbe, Hose/Zier, Haut 0,35 bzw. Metall 1) · Relief 2048 × 832 (x, y)"""
    from scipy.ndimage import gaussian_filter
    S = (ATLAS[1] * PX, ATLAS[0] * PX); A = np.zeros((*S, 3), np.float32); M = np.zeros((*S, 3), np.float32); M[..., 1] = .5; R = np.full((*S, 2), .5, np.float32); da = np.zeros(S, bool); vor = np.zeros(S, bool)
    for n in NAMEN_T:
        x, y, w, h = [int(v) * PX for v in teil(n)['z']['kachel']]
        for b in kachel_bilder(n):
            if n in KLEIDER: b = uniform(n, b)
            elif n == 'kopf': b = gesicht(b)
            elif n in RED: I, L, N = raster(n); K2, z = mehrheit(b, L, N, I >= 0, halt=.25); neu = (K2 != b['K']) & (K2 <= ZIER); b['C'][neu & (b['K'] > ZIER)] = .5; b['K'] = np.where(K2 <= ZIER, K2, b['K']); print('  ', n, 'Splitter', z)
            C, K = b['C'], b['K']; k = .72 if n == 'kopf' else .80; ao = np.where(b['ao'] < 1e-4, np.percentile(b['ao'][b['da']], 60), b['ao']); ao = .45 + .55 * np.clip(ao / max(np.percentile(ao[b['da']], 75), .05), 0, 1) if n in ('kopf', 'bart') else ao; X = x + b['gesicht'] * KOPF_DX * PX; s = (slice(y, y + h), slice(X, X + w)); assert not da[s].any(), n
            if b.get('w') is not None: C = saum(C, b['w'], b['da'], n == 'schild')
            A[s] = srgb(np.clip(C * (1 - k + k * ao[..., None]), 0, 1)); ha = b.get('haut'); ha = np.full(K.shape, 1.0 if n in ('faust', 'hand') else 0.0) if ha is None else ha
            for j, v in enumerate(((K == HAUPT) * 1.0, .5 + .5 * (K == ZIER) - .5 * (K == HOSE), np.where(K == METALL, 1.0, .35 * ha)) if b.get('w') is None else (b['w'][..., HAUPT], .5 + .5 * b['w'][..., ZIER] - .5 * b['w'][..., HOSE], np.maximum(np.clip(b['w'][..., METALL] * 1.4, 0, 1), .35 * ha))): M[s][..., j] = v
            R[s] = np.stack([b['R'][..., 0], 1 - b['R'][..., 1]], -1); da[s] = b['da']; vor[s] = b['vor'] & b['da'] if 'vor' in b else False
    auffuellen(A, M, R, da); g = lambda X: (np.clip(X, 0, 1) * 255 + .5).astype(np.uint8); klein = lambda X, c: X.reshape(S[0] // 2, 2, S[1] // 2, 2, c).mean((1, 3)); r = klein(R, 2)
    # Jabot und Weste liegen in Hunderten kleiner Stücke zwischen dem Rock: beim Verkleinern gehen sie vor, sonst läuft die Rockfarbe in jede Falte
    from scipy.ndimage import binary_dilation, distance_transform_edt
    rand = binary_dilation(vor, iterations=1) & ~vor; i = distance_transform_edt(~vor, return_distances=False, return_indices=True) if vor.any() else None; M[rand] = M[i[0][rand], i[1][rand]] if vor.any() else M[rand]; g_ = np.where(vor | rand, 60., 1.)[..., None]; M = klein(M * g_, 3) / klein(g_, 1); return g(A), g(M), g(np.concatenate([r, np.zeros((*r.shape[:2], 1))], -1))


def saum(C, w, da, metall):
    """Leder- und Metallfarbe zwei Bildpunkte unter die Kante der Farbmaske ziehen: sonst scheint dort die helle, noch ungefärbte Stofffarbe als weißer Saum durch"""
    from scipy.ndimage import distance_transform_edt, label
    fest = da & (w[..., :3].sum(-1) < .5) & (C[..., 0] < 2.6 * C[..., 1] + .02) & (metall | (w[..., METALL] < .02))   # ohne die reinrote Schärpe und ohne die kleinen Knöpfe
    if not fest.any(): return C
    lb, _ = label(da); d, i = distance_transform_edt(~fest, return_indices=True); F = C[i[0], i[1]]; q = da & ~fest & (d < 5) & (lb[i[0], i[1]] == lb) & (F.mean(-1) < C.mean(-1)); t = np.clip((5 - d) / 2.5, 0, 1)[..., None]
    return np.where(q[..., None], C * (1 - t) + F * t, C)


def auffuellen(A, M, R, da):
    """Zwischenräume der Kacheln mit dem nächsten gebackenen Bildpunkt füllen: sonst mischen die kleinen Bildstufen fremde Farben in die Ränder"""
    from scipy.ndimage import distance_transform_edt
    i = distance_transform_edt(~da, return_distances=False, return_indices=True)
    for X in (A, M, R): X[:] = X[i[0], i[1]]
    print('belegt', round(float(da.mean()), 3))


def ecken_stueck(n):
    """Nummer des Kleidungsstücks je Ecke (0 oben, 1 Hose, 2 Schuhe, 3 Haut, ab 4 Riemen, Tasche, Scheide)"""
    t = teil(n); s = np.zeros(len(t['P']), int)
    if 'stueck' in t['z']: s[t['T'].ravel()] = np.repeat(t['z']['stueck'].astype(int), 3)
    return s


def wind(typ, m):
    """Rockschöße: Gewicht (0 … 1 von 5,5 cm) aus der Höhe unter der Hüfte, nur am Oberteil"""
    w = np.zeros(len(m['P'])); n, a, b, *_ = m['B'][0]; y = m['P'][a:b, 1]; w[a:b] = np.where((ecken_stueck(typ) == 0) & (y < .92) & (np.abs(m['P'][a:b, 0]) < .4), np.clip((.92 - y) / .5, 0, 1) ** 1.5, 0); return w


def zeilen(f, d, fps, loop):
    n = max(2, int(round(d * fps))); T = np.arange(n) * (d / n) if loop else np.linspace(0, d, n); return np.stack([palette(f(t)) for t in T])


def haupt():
    aus = bytearray(); info = {'typen': {}, 'bewegung': {}, 'statur': STATUR, 'knochen': len(PAL)}
    def leg(X, dt):
        while len(aus) % 4: aus.append(0)
        o = len(aus); b = np.ascontiguousarray(X, dt).tobytes(); aus.extend(b); return [o, len(b)]
    for typ, hute in TYPEN.items():
        m0 = figur(typ, None); teile = [(n, dict(P=m0['P'][a:b], N=m0['N'][a:b], U=m0['U'][a:b], D=m0['D'][a:b], G=m0['G'][a:b], nur=m0['nur'][a:b], F=m0['F'][:, a:b], T=m0['T'][f0:f1] - a)) for n, a, b, f0, f1 in m0['B']]
        teile += [('hut_' + h, teil(h)) for h in hute]; m = stecke(teile); w = wind(typ, m); P = m['P'] @ DREH.T; N = m['N'] @ DREH.T; D = m['D'] @ DREH.T; print(typ, 'größte Statur-Weite', np.abs(D).max().round(3), 'Ecken', len(P), 'Dreiecke', {n: f1 - f0 for n, a, b, f0, f1 in m['B']})
        o = np.argsort(-m['G'], 1)[:, :3]; g = np.take_along_axis(m['G'], o, 1); g /= g.sum(1, keepdims=True); JW = np.zeros((len(P), 4), np.uint16); JW[:, :3] = (o << 11) + np.round(g * 2047).astype(int)
        # Merkmale je Ecke: 1 Hut · 2 Haut · 4 × (Gesicht + 1) für Bart und Zopf · 32 × (Nummer der Kopf-Ecke + 1)
        art = np.zeros(len(P), int)
        for n, a, b, *_ in m['B']:
            if n.startswith('hut_'): art[a:b] += 1
            if n in ('kopf', 'hand'): art[a:b] += 2
            if n == 'rumpf': art[a:b] += 2 * (ecken_stueck(typ) == 3)
            if n == 'kopf': art[a:b] += 32 * (np.arange(b - a) + 1); F = m['F'][:, a:b] @ DREH.T
        JW[:, 3] = art + 4 * (m['nur'] + 1); St = np.zeros((len(P), 4), np.int8); St[:, :3] = np.clip(np.round(D / STATUR * 127), -127, 127); St[:, 3] = np.round(w * 127)
        info['typen'][typ] = dict(ecken=len(P), P=leg(P, np.float32), N=leg(np.concatenate([np.round(N * 127), np.zeros((len(N), 1))], 1), np.int8), U=leg(np.round(np.clip(m['U'], 0, 1) * 65535), np.uint16), JW=leg(JW, np.uint16), St=leg(St, np.int8), T=leg(m['T'], np.uint32), teile=[[n, a, b, f0, f1] for n, a, b, f0, f1 in m['B']])
    # vier Gesichtsformen: Versatz je Kopf-Ecke am Anfang der Tabelle (GESICHTSZEILEN Zeilen je Gesicht)
    breite = len(PAL) * 3; assert F.shape[1] <= breite * GESICHTSZEILEN, F.shape; formen = np.zeros((4, breite * GESICHTSZEILEN, 4)); formen[:, :F.shape[1], :3] = F; formen = formen.reshape(-1, breite, 4); info['gesichtszeilen'] = GESICHTSZEILEN
    # Bewegungen: Zeile = Bild, je Knochen drei Bildpunkte (Matrix-Zeilen)
    R = []; z = len(formen); plan = {'alle': TOT, **PLAN, 'ueberlebend': UEBER}
    for typ, P in plan.items():
        info['bewegung'][typ] = {}
        for n, c in P.items():
            halte.fehlt = 0; M = zeilen(c['f'], c['d'], c['fps'], c.get('loop')); M = np.einsum('ij,fbjk->fbik', DREH, M); M[..., :3] = M[..., :3] @ DREH; R.append(M); info['bewegung'][typ][n] = {k: v for k, v in dict(z=z, n=len(M), d=round(c['d'], 3), loop=c.get('loop', 0), weg=round(c.get('weg', 0), 3), schlag=c.get('schlag', 0)).items() if v or k in ('z', 'n')}; z += len(M); print(typ, n, len(M), 'Zeilen', 'Arm fehlt %.2f' % halte.fehlt)
    R = np.concatenate([formen, np.concatenate(R).reshape(-1, breite, 4)]); assert len(R) == z; info['pose'] = leg(R, np.float16); info['zeilen'] = z; print('Zeilen', z, 'Bytes', R.size * 2)
    open(WERK + 'roh.bin', 'wb').write(aus); json.dump(info, open(WERK + 'roh.json', 'w')); f, ma, re = bilder(); [Image.fromarray(x).save(WERK + n + '.png') for n, x in (('farbe', f), ('maske', ma), ('relief', re))]


if __name__ == '__main__': haupt()
