# Massentruppen 6.0: der Bewegungsplan je Truppentyp. Jeder Eintrag: name -> dict(dauer, fps, loop, f(t) -> Weltmatrizen, weg = Meter je Durchlauf, schlag = Zeit des Treffers)
from bewegung import *


def an_brust(W, off, folg):
    p, R = brust(W); q = slerp(np.array([[0, 0, 0, 1.]]), mq(R)[None], folg)[0]; return p + qm(q) @ np.asarray(off, float), qm(q)


def fuehre(W, waffe, off, richt, oben, lweit, folg=.5, rfolg=.5, neig=.05, kopf=.85, **k):
    """Waffe relativ zur Brust führen; `rfolg` = wie weit die Richtung der Brust folgt"""
    W = blick(W, kopf, neig); P, _ = an_brust(W, off, folg); _, R = an_brust(W, off, rfolg); return halte(W, waffe, P, R @ nz(np.asarray(richt, float)), R @ np.asarray(oben, float), lweit, **k)


def aufrecht(W, k=.6, dreh=None):
    """vorgebeugten Rumpf aufrichten (Anteil k), wahlweise auf eine feste Brustdrehung (rad, + = nach links)"""
    i = IX['J_Bip_C_Spine']; ist = O3(W[IX['J_Bip_C_UpperChest']]) @ O3(W0[IX['J_Bip_C_UpperChest']]).T; v = ist @ np.array([0, 0, -1.]); y = np.arctan2(-v[0], -v[2]); y2 = y if dreh is None else dreh; q = slerp(mq(ist)[None], mq(ry(y2))[None], k)[0]; D = qm(q) @ ist.T; w = 2 * np.arctan2(np.linalg.norm(mq(D)[:3]), mq(D)[3]); ax = mq(D)[:3]
    if np.linalg.norm(ax) < 1e-6: return W
    for n in ('J_Bip_C_Spine', 'J_Bip_C_Chest', 'J_Bip_C_UpperChest'): W = drehe(W, n, qm(achse(ax, w / 3)))
    return W


# ---- Muskete ----
QUER = dict(off=(.17, -.27, -.23), richt=(-.62, .72, -.30), oben=(-.25, .15, -.95))      # Gewehr quer vor der Brust
SCHULTER = dict(off=(.24, -.37, -.17), richt=(.06, .985, .15), oben=(.1, .15, -.98))       # Gewehr über: senkrecht an der rechten Schulter
ANSCHLAG = dict(off=(.115, .085, -.24), richt=(-.03, .0, -1), oben=(0, 1, 0))
LADEN = dict(off=(.10, -.34, -.30), richt=(-.16, .86, -.48), oben=(0, .4, -.9))
_m = lambda a, b, k: {n: tuple(np.asarray(a[n], float) * (1 - k) + np.asarray(b[n], float) * k) for n in ('off', 'richt', 'oben')}


def m_gang(clip_, k=.55):
    return lambda t: fuehre(aufrecht(probe(clip_, t), k), 'muskete', **QUER, lweit=.40, folg=.75, rfolg=.75, neig=0.0)


def m_ruhe(t):
    W = probe('01_idle_hero', t); W = blick(W, .7); P, R = an_brust(W, SCHULTER['off'], 1); M = waffe_welt(P, R @ np.array(SCHULTER['richt']), R @ np.array(SCHULTER['oben'])); H = hand_an('muskete', M); return arm(W, 'R', H[:3, 3], O3(H), np.array([.5, -.5, .7]))[0]


SCHUETZE = probe('Ranged_2H_Aiming', .3)
def m_basis(t):
    """Schützenstand: Beine aus dem Zwei-Hand-Stand, Rumpf eingedreht"""
    A = probe('09_combat_idle_2h', t * .8); W = mische(A, SCHUETZE, .42); return aufrecht(W, .8, -.62)


m_bereit = lambda t: fuehre(m_basis(t), 'muskete', off=(.15, -.25, -.27), richt=(-.40, .52, -.76), oben=(-.3, .6, -.7), lweit=.42, folg=.6, rfolg=.0)
def m_schuss(t):
    """anlegen (0–0,45) · Schuss bei 0,55 · Rückstoß · absetzen und nachstoßen · wieder bereit"""
    B = dict(off=(.15, -.25, -.27), richt=(-.40, .52, -.76), oben=(-.3, .6, -.7)); an, la, rk, st = bogen(t, (0, 0, 0, 0, 0), (.38, 1, 0, 0, 0), (.55, 1, 0, 0, 0), (.60, 1, 0, 1, 0), (.78, 1, 0, .15, 0), (.95, .75, .1, 0, 0), (1.25, 0, 1, 0, 0), (1.40, 0, 1, 0, 1), (1.52, 0, 1, 0, .1), (1.64, 0, 1, 0, 1), (1.78, 0, 1, 0, .2), (2.1, 0, 0, 0, 0))
    W = m_basis(t); W = drehe(W, 'J_Bip_C_Spine', rx(.05 * an + .16 * rk) @ ry(-.12 * an)); F = _m(_m(B, ANSCHLAG, an), LADEN, la); F['off'] = tuple(np.array(F['off']) + np.array([0, .02, .075]) * rk); F['richt'] = tuple(np.array(F['richt']) + np.array([0, .16, 0]) * rk)
    W = blick(W, .9, .10 * an * (1 - la) - .30 * la, -.20 * an * (1 - la)); P, _ = an_brust(W, F['off'], .6); M = waffe_welt(P, F['richt'], F['oben']); y = O3(M)[:, 1]
    if la > .02:
        # Ladestock: die linke Hand fährt über der Mündung auf und ab
        z = P + y * (.98 + .20 * (1 - st)); G = linke(M, .5, W); frei = mat(O3(G), z + O3(G) @ np.zeros(3) + (G[:3, 3] - (P + y * .5))); return halte(W, 'muskete', P, F['richt'], F['oben'], .42, links=1 - np.clip(la * 1.4 - .3, 0, 1), frei=frei)
    return halte(W, 'muskete', P, F['richt'], F['oben'], .42)


m_treffer = lambda t: fuehre(probe('14_hit_react', t, False), 'muskete', **QUER, lweit=.40, folg=.9, rfolg=.9, kopf=.2)

# ---- Pike ----
P_GANG = dict(off=(.23, -.40, .02), richt=(-.16, .72, -.68), oben=(0, .7, .7))
P_BEREIT = dict(off=(.21, -.36, .08), richt=(-.10, .22, -.97), oben=(0, 1, .2))
p_gang = lambda clip_, k=.55: (lambda t: fuehre(aufrecht(probe(clip_, t), k), 'pike', **P_GANG, lweit=.46, folg=.8, rfolg=.45, neig=0.0))


def p_ruhe(t):
    """Pike aufrecht, Schuh am Boden, rechte Hand in Brusthöhe"""
    W = blick(probe('01_idle_hero', t), .7); P = np.array([.40, 1.02, -.16]); H = hand_an('pike', waffe_welt(P, (0, 1, 0), (.6, 0, 1))); return arm(W, 'R', H[:3, 3], O3(H), np.array([.7, -.6, .4]))[0]


def p_basis(t): return aufrecht(mische(probe('09_combat_idle_2h', t), SCHUETZE, .34), .75, -.55)


p_bereit = lambda t: fuehre(p_basis(t), 'pike', **P_BEREIT, lweit=.52, folg=.6, rfolg=.0)
def p_stoss(t):
    """ausholen, Ausfallschritt mit Stoß (Treffer 0,42), zurück"""
    z = bogen(t, (0, 0), (.24, -1), (.42, 1.0), (.55, .92), (.95, 0))[0]; vor, zur = max(z, 0), max(-z, 0); W0_ = p_basis(t * .5); L = W0_[IX[L_ + 'Foot']].copy(); R = W0_[IX[R_ + 'Foot']].copy(); L[2, 3] -= .34 * vor; L[1, 3] += .10 * max(0, 1 - abs(t - .34) / .10)
    W = hueftschub(W0_, (0, -.10 * vor - .02 * zur, -.24 * vor + .07 * zur)); W = drehe(W, 'J_Bip_C_Spine', rx(-.22 * vor + .05 * zur) @ ry(.30 * vor - .18 * zur)); W = fuesse(W, {'L': L, 'R': R})
    return fuehre(W, 'pike', off=np.array(P_BEREIT['off']) + np.array([-.05, .10, -.26]) * vor + np.array([.02, .02, .16]) * zur, richt=np.array(P_BEREIT['richt']) + np.array([.06, -.20, 0]) * vor, oben=P_BEREIT['oben'], lweit=.52 - .22 * vor + .04 * zur, folg=.5, rfolg=.0)


def p_hieb(t):
    """Überkopf-Hieb (Treffer 0,50)"""
    a, v = bogen(t, (0, .2, 0), (.28, 1.25, 0), (.50, -.22, 1), (.64, -.26, .9), (1.05, .2, 0)); W0_ = p_basis(t * .5); ref = W0_; W = hueftschub(W0_, (0, -.08 * v, -.12 * v)); W = drehe(W, 'J_Bip_C_Spine', rx(-.26 * v + .10 * np.clip(a, 0, 1.2)) @ ry(.2 * v)); W = stand_fest(W, ref); h = np.clip((a - .2) / 1.05, 0, 1)
    return fuehre(W, 'pike', off=np.array(P_BEREIT['off']) + np.array([-.02, .34, -.06]) * h + np.array([-.05, .06, -.08]) * v, richt=(-.08, np.sin(a), -np.cos(a)), oben=(0, np.cos(a), np.sin(a)), lweit=.46 - .12 * v, folg=.5, rfolg=.0)


p_treffer = lambda t: fuehre(probe('14_hit_react', t, False), 'pike', **P_GANG, lweit=.46, folg=.9, rfolg=.7, kopf=.2)

# ---- Säbel und Rundschild ----
def s_arm(W, off, folg=.85):
    """Schild vor den Körper: linker Unterarm waagerecht, Schildfläche nach vorn"""
    P, R = an_brust(W, off, folg); fing = nz(R @ np.array([.55, .30, -.35])); aus = nz(R @ np.array([-.25, .35, -.9])); aus = nz(aus - fing * (aus @ fing)); H0 = O3(W0[IX[L_ + 'Hand']]); F0 = rahmen([-1., 0, 0], [0, 1., 0]); H = rahmen(fing, aus) @ F0.T @ H0; return arm(W, 'L', P, H, np.array([-.8, -.55, .1]))[0]


SCHILD = (.02, -.10, -.33)
def s_gang(clip_, k=.35, tief=0.0):
    """Schild vor der Seite, Säbel; `tief` = Säbelarm schwingt tief statt vor dem Gesicht (Anteil)"""
    def f(t):
        W = s_arm(aufrecht(probe(clip_, t), k), (-.10, -.14, -.30))
        if tief:
            sw = np.sin(2 * np.pi * (t / J['clips'][clip_]['d'] + .1)); P, R = an_brust(W, (.27, -.38, -.05 + .13 * sw), .8); H = hand_an('saebel', waffe_welt(P, R @ nz(np.array([-.05, .55 + .12 * sw, -.85])), R @ np.array([1., .1, 0]))); W2 = arm(W, 'R', H[:3, 3], O3(H), np.array([.5, -.5, .8]))[0]; W = mische(W, W2, tief) if tief < 1 else W2
        return W
    return f

s_bereit = lambda t: s_arm(aufrecht(probe('08_combat_idle_1h', t), .35), SCHILD, .6)
s_ruhe = lambda t: probe('01_idle_hero', t)
s_hieb = lambda name, a: (lambda t: probe(name, t + a, False))

TOT = {'tod_a': dict(d=.79, fps=20, f=lambda t: probe('Death_A', t, False)), 'tod_b': dict(d=1.9, fps=16, f=lambda t: probe('Death_B', t, False)), 'tod_c': dict(d=1.5, fps=16, f=lambda t: probe('Skeletons_Death', t, False)), 'flug': dict(d=.9, fps=10, f=lambda t: probe('05_jump_air', t, False))}
weg = {'02_walk': 1.6 * 1.03, '03_jog': 2.55 * .73, '04_sprint': 4.6 * .53}
g_ = lambda c, f, fps: dict(d=J['clips'][c]['d'], fps=fps, loop=1, weg=weg[c], f=f)
PLAN = {
    'schwert': {'ruhe': dict(d=9.93, fps=4, loop=1, f=s_ruhe), 'bereit': dict(d=2.53, fps=9, loop=1, f=s_bereit), 'gehen': g_('02_walk', s_gang('02_walk'), 16), 'traben': g_('03_jog', s_gang('03_jog', .35, 1.0), 20), 'laufen': g_('04_sprint', s_gang('04_sprint', .35, .6), 24), 'angriff1': dict(d=1.08, fps=30, schlag=.38, f=s_hieb('10_attack_1h_a', .22)), 'angriff2': dict(d=1.02, fps=30, schlag=.38, f=s_hieb('11_attack_1h_b', .42)), 'treffer': dict(d=.6, fps=18, f=lambda t: s_arm(probe('14_hit_react', t, False), SCHILD, .9))},
    'musketier': {'ruhe': dict(d=9.93, fps=4, loop=1, f=m_ruhe), 'bereit': dict(d=2.5, fps=8, loop=1, f=m_bereit), 'gehen': g_('02_walk', m_gang('02_walk'), 16), 'traben': g_('03_jog', m_gang('03_jog'), 20), 'laufen': g_('04_sprint', m_gang('04_sprint'), 24), 'angriff1': dict(d=2.1, fps=20, schlag=.55, f=m_schuss), 'treffer': dict(d=.6, fps=18, f=m_treffer)},
    'schlaeger': {'ruhe': dict(d=9.93, fps=4, loop=1, f=p_ruhe), 'bereit': dict(d=2.0, fps=8, loop=1, f=p_bereit), 'gehen': g_('02_walk', p_gang('02_walk'), 16), 'traben': g_('03_jog', p_gang('03_jog'), 20), 'laufen': g_('04_sprint', p_gang('04_sprint'), 24), 'angriff1': dict(d=.95, fps=30, schlag=.42, f=p_stoss), 'angriff2': dict(d=1.05, fps=30, schlag=.50, f=p_hieb), 'treffer': dict(d=.6, fps=18, f=p_treffer)},
}
