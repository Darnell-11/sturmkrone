# Massentruppen 6.0: Bewegungen. Beine und Rumpf kommen aus den vorhandenen Spiel-Clips, Muskete und Pike werden als Bahn der WAFFE beschrieben und
# beide Arme mit Zwei-Knochen-IK an sie gelegt (die Hände liegen dadurch in jedem Bild am Holz). Ergebnis je Bewegung: Weltmatrizen je Bild.
from figuren import *
R_, L_ = 'J_Bip_R_', 'J_Bip_L_'
nz = lambda v: v / max(np.linalg.norm(v), 1e-9)
O3 = lambda M: M[:3, :3] / np.linalg.norm(M[:3, :3], axis=0)
KINDER = {i: [j for j in range(len(BONES)) if PAR[j] == i] for i in range(len(BONES))}


def probe(name, t, schleife=True):
    """Clip bei Zeit t (s), zwischen den Bildern gemischt -> Weltmatrizen"""
    d, Q, H = clip(name); n = len(Q) - 1; x = t * FPS; x = x % n if schleife else np.clip(x, 0, n); i = int(x); k = x - i; j = min(i + 1, n); return welt(slerp(Q[i], Q[j], k), H[i] * (1 - k) + H[j] * k)


def loks(W):
    """Weltmatrizen -> lokale Drehungen + Hüftort"""
    Q = np.zeros((len(BONES), 4))
    for i in range(len(BONES)): Q[i] = mq(O3(W[i]) if PAR[i] < 0 else O3(W[PAR[i]]).T @ O3(W[i]))
    return Q, W[0][:3, 3].copy()


def mische(A, B, k, nur=None):
    """zwei Haltungen lokal mischen; `nur` = Menge der Knochen, die B bekommen"""
    qa, ha = loks(A); qb, hb = loks(B); q = slerp(qa, qb, k)
    if nur is not None: m = np.array([n in nur for n in NAMEN]); q[~m] = qa[~m]; h = ha
    else: h = ha * (1 - k) + hb * k
    return welt(q, h)


def drehe(W, name, R):
    """Knochen samt Kindern in der Welt um sein Gelenk drehen"""
    i = IX[name]; p = W[i][:3, 3].copy(); M = mat(R, p - R @ p); st = [i]; W = W.copy()
    while st: j = st.pop(); W[j] = M @ W[j]; st += KINDER[j]
    return W


def setze(W, name, M):
    """Knochen auf eine Weltmatrix setzen, Kinder folgen"""
    i = IX[name]; D = M @ np.linalg.inv(W[i]); st = [i]; W = W.copy()
    while st: j = st.pop(); W[j] = D @ W[j]; st += KINDER[j]
    return W


def rahmen(d, n): d = nz(d); n = nz(n - d * (n @ d)); return np.stack([d, n, np.cross(d, n)], 1)


def arm(W, s, ziel, hand, wink, schulter=.35):
    """Arm `s` ('R'/'L') zur Hand-Lage (Ort, Drehung); `wink` = Richtung, in die der Ellbogen zeigt"""
    b = 'J_Bip_%s_' % s; iS, iU, iF, iH = (IX[b + x] for x in ('Shoulder', 'UpperArm', 'LowerArm', 'Hand')); a = np.linalg.norm(W0[iF][:3, 3] - W0[iU][:3, 3]); c = np.linalg.norm(W0[iH][:3, 3] - W0[iF][:3, 3])
    # Schlüsselbein geht ein Stück mit
    S0 = W[iS][:3, 3]; u = nz(W[iU][:3, 3] - S0); v = nz(ziel - S0); ax = np.cross(u, v); w = np.arcsin(np.clip(np.linalg.norm(ax), 0, 1)); w = min(w, grad(38)) * schulter
    if np.linalg.norm(ax) > 1e-5: W = drehe(W, b + 'Shoulder', qm(achse(ax, w)))
    S = W[iU][:3, 3]; d = ziel - S; l = np.linalg.norm(d); l2 = min(l, (a + c) * .995); d = d / l; x = (a * a - c * c + l2 * l2) / (2 * l2); h = np.sqrt(max(a * a - x * x, 0)); q = nz(wink - d * (wink @ d)); E = S + d * x + q * h; H = S + d * l2; fehlt = l - l2
    n = np.cross(E - S, H - E); n = nz(n) if np.linalg.norm(n) > 1e-4 else nz(np.cross(q, d)); n0 = np.array([0, 1., 0]) if s == 'R' else np.array([0, -1., 0])
    F0 = rahmen(W0[iF][:3, 3] - W0[iU][:3, 3], n0); W = W.copy(); sk = lambda i: np.linalg.norm(W0[i][:3, :3], axis=0)
    W = setze(W, b + 'UpperArm', mat(rahmen(E - S, n) @ F0.T @ O3(W0[iU]) * sk(iU), S)); F1 = rahmen(W0[iH][:3, 3] - W0[iF][:3, 3], n0); RF = rahmen(H - E, n) @ F1.T @ O3(W0[iF])
    # Unterarm nimmt die halbe Drehung der Hand um seine Achse mit
    dd = nz(H - E); rel = hand @ (RF @ O3(W0[iF]).T @ O3(W0[iH])).T; qv = mq(rel); tw = 2 * np.arctan2(qv[:3] @ dd, qv[3]); tw = (tw + np.pi) % (2 * np.pi) - np.pi; RF = qm(achse(dd, tw * .5)) @ RF
    W = setze(W, b + 'LowerArm', mat(RF * sk(iF), E)); W = setze(W, b + 'Hand', mat(hand * sk(iH), H)); return W, fehlt, tw


# --- Waffe führen ---
def hand_an(waffe, M):
    """Weltmatrix der Waffe (Ort Griff, Drehung) -> Weltmatrix der rechten Hand"""
    A = np.linalg.inv(W0[IX[R_ + 'Hand']]) @ halt(waffe); return M @ np.linalg.inv(mat(O3(A), A[:3, 3]))


def waffe_welt(P, richtung, oben):
    """Waffe: Ort des Griffs, Laufrichtung (+y des Modells), Richtung des Abzugsbügels (+z des Modells) = −oben"""
    y = nz(np.asarray(richtung, float)); z = -np.asarray(oben, float); z = nz(z - y * (z @ y)); return mat(np.stack([np.cross(y, z), y, z], 1), P)


GL = J['slot']['l']
def linke(M, weit, W, unter=True, dreh=None):
    """linke Hand an den Schaft: Ort `weit` vor dem Griff, Handfläche von unten; die Drehung um den Schaft folgt dem Unterarm"""
    y = O3(M)[:, 1]; P = M[:3, 3] + y * weit; g = W0[IX[L_ + 'Hand']] @ mat(qm(GL['q']), GL['p']); A = np.linalg.inv(W0[IX[L_ + 'Hand']]) @ g; A = mat(O3(A), A[:3, 3]); E = W[IX[L_ + 'UpperArm']][:3, 3] + np.array([-.10, -.24, -.04]); best = None
    fing = O3(W0[IX[L_ + 'Hand']]).T @ np.array([-1., 0, 0])
    for w in np.radians(np.arange(0, 360, 10)):
        for t in np.radians([-34, -18, 0, 18, 34]):
            G = mat(rahmen(y, [0.3, 1, .2])[:, [1, 0, 2]] * np.array([1, 1, -1]) @ ry(w) @ rz(t), P); Hd = G @ np.linalg.inv(A); f = O3(Hd) @ fing; pn = O3(Hd) @ O3(W0[IX[L_ + 'Hand']]).T @ np.array([0, -1., 0]); u = f @ nz(Hd[:3, 3] - E) + (.35 * pn[1] if unter else 0) - abs(t) * .25
            if best is None or u > best[0]: best = (u, Hd)
    return best[1]


def halte(W, waffe, P, richtung, oben, lweit, wr=(.55, -.6, .5), wl=(-.35, -.9, .1), links=1.0, frei=None):
    """beide Hände an die Waffe; `frei` = Ort der linken Hand, wenn sie die Waffe loslässt (links < 1)"""
    M = waffe_welt(P, richtung, oben); H = hand_an(waffe, M); W, f1, t1 = arm(W, 'R', H[:3, 3], O3(H), np.asarray(wr, float))
    if f1 > .01: M[:3, 3] += W[IX[R_ + 'Hand']][:3, 3] - H[:3, 3]
    Hl = linke(M, lweit, W)
    if links < 1: Hl = mat(qm(slerp(mq(O3(Hl))[None], mq(O3(frei))[None], 1 - links)[0]), Hl[:3, 3] * links + frei[:3, 3] * (1 - links))
    W, f2, t2 = arm(W, 'L', Hl[:3, 3], O3(Hl), np.asarray(wl, float)); halte.fehlt = max(halte.fehlt, f1, f2); return W
halte.fehlt = 0


def blick(W, k=1.0, neig=0.0, seit=0.0):
    """Kopf nach vorn richten (Datei-Raum: −z), Anteil k; Hals teilt sich die Drehung"""
    for n, a in (('J_Bip_C_Neck', .45), ('J_Bip_C_Head', 1.0)):
        i = IX[n]; ist = O3(W[i]) @ O3(W0[i]).T; soll = rx(-neig) @ rz(seit); q = slerp(mq(ist)[None], mq(soll)[None], k * a)[0]; W = drehe(W, n, qm(q) @ ist.T)
    return W


def bogen(t, *pts):
    """Schlüsselwerte (Zeit, Wert …) weich verbinden (kubisch, ohne Überschwinger)"""
    T = [p[0] for p in pts]; V = np.array([np.ravel(np.concatenate([np.atleast_1d(np.asarray(x, float)) for x in p[1:]])) for p in pts]); t = np.clip(t, T[0], T[-1]); i = max(0, min(len(T) - 2, int(np.searchsorted(T, t, 'right')) - 1)); u = (t - T[i]) / max(T[i + 1] - T[i], 1e-6); h = T[i + 1] - T[i]
    def m(j):
        if j <= 0 or j >= len(T) - 1: return np.zeros(V.shape[1])
        a = (V[j] - V[j - 1]) / (T[j] - T[j - 1]); b = (V[j + 1] - V[j]) / (T[j + 1] - T[j]); return np.where(a * b <= 0, 0, 2 * a * b / np.where(np.abs(a + b) < 1e-9, 1, a + b))
    return V[i] * (2 * u ** 3 - 3 * u * u + 1) + V[i + 1] * (3 * u * u - 2 * u ** 3) + h * m(i) * (u ** 3 - 2 * u * u + u) + h * m(i + 1) * (u ** 3 - u * u)


def brust(W):
    """Lage der Brust: Ort + Drehung gegenüber der Ruhelage"""
    i = IX['J_Bip_C_UpperChest']; return W[i][:3, 3], O3(W[i]) @ O3(W0[i]).T


def hueftschub(W, d, wx=0.0, wy=0.0, wz=0.0):
    M = mat(ry(wy) @ rx(wx) @ rz(wz), [0, 0, 0]); p = W[0][:3, 3]; M[:3, 3] = p - M[:3, :3] @ p + np.asarray(d, float); return M @ W


def fuesse(W, ziel):
    """Beine per IK auf feste Fußpunkte stellen (Fuß-Weltmatrizen `ziel` = {'L': M, 'R': M})"""
    for s, M in ziel.items():
        b = 'J_Bip_%s_' % s; iU, iK, iF = IX[b + 'UpperLeg'], IX[b + 'LowerLeg'], IX[b + 'Foot']; a = np.linalg.norm(W0[iK][:3, 3] - W0[iU][:3, 3]); c = np.linalg.norm(W0[iF][:3, 3] - W0[iK][:3, 3]); S = W[iU][:3, 3]; H = M[:3, 3]; d = H - S; l = min(np.linalg.norm(d), (a + c) * .998); d = nz(d); k = nz(W[iK][:3, 3] - S - d * ((W[iK][:3, 3] - S) @ d) + np.array([0, 0, -.02])); x = (a * a - c * c + l * l) / (2 * l); h = np.sqrt(max(a * a - x * x, 0)); K = S + d * x + k * h; F = S + d * l
        def dreh(i, alt, neu, p):
            u, v = nz(alt), nz(neu); ax = np.cross(u, v); w = np.arctan2(np.linalg.norm(ax), u @ v); return drehe(W, NAMEN[i], qm(achse(ax, w))) if np.linalg.norm(ax) > 1e-7 else W
        W = dreh(iU, W[iK][:3, 3] - W[iU][:3, 3], K - S, S); W = dreh(iK, W[iF][:3, 3] - W[iK][:3, 3], F - W[iK][:3, 3], K); W = setze(W, b + 'Foot', mat(M[:3, :3], W[iF][:3, 3]))
    return W


def stand_fest(W, ref):
    """Füße einer Haltung auf die Fußpunkte einer Bezugs-Haltung stellen"""
    return fuesse(W, {s: ref[IX['J_Bip_%s_Foot' % s]] for s in 'LR'})
