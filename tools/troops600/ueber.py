# Massentruppen 6.0: Haltungen der Überlebenden (Schiffbruch, Rettung). Jede Haltung lebt ein wenig: atmen, winken, frieren.
from bewegung import *
TAU = 2 * np.pi


def lage(s, finger, ruecken):
    """Weltdrehung der Hand aus Fingerrichtung und Richtung des Handrückens"""
    F = rahmen([1., 0, 0] if s == 'R' else [-1., 0, 0], [0, 1., 0]); return rahmen(np.asarray(finger, float), np.asarray(ruecken, float)) @ F.T @ O3(W0[IX['J_Bip_%s_Hand' % s]])


def bein(W, s, H, wink, fuss=None):
    """Bein mit Knierichtung `wink` zum Knöchel `H`; `fuss` = Weltdrehung des Fußes gegenüber der Ruhelage"""
    b = 'J_Bip_%s_' % s; iU, iK, iF = IX[b + 'UpperLeg'], IX[b + 'LowerLeg'], IX[b + 'Foot']; a = np.linalg.norm(W0[iK][:3, 3] - W0[iU][:3, 3]); c = np.linalg.norm(W0[iF][:3, 3] - W0[iK][:3, 3]); S = W[iU][:3, 3]; d = np.asarray(H, float) - S; l = np.clip(np.linalg.norm(d), abs(a - c) * 1.05, (a + c) * .995); d = nz(d); w = np.asarray(wink, float); k = nz(w - d * (w @ d)); x = (a * a - c * c + l * l) / (2 * l); h = np.sqrt(max(a * a - x * x, 0)); K = S + d * x + k * h; F = S + d * l
    # Knieachse: im Stand zeigt das Knie nach −z
    def setzen(i, von, nach, alt_von, alt_nach): return mat(rahmen(nach - von, k) @ rahmen(alt_nach - alt_von, np.array([0, 0, -1.])).T @ O3(W0[i]) * np.linalg.norm(W0[i][:3, :3], axis=0), von)
    W = setze(W, b + 'UpperLeg', setzen(iU, S, K, W0[iU][:3, 3], W0[iK][:3, 3])); W = setze(W, b + 'LowerLeg', setzen(iK, K, F, W0[iK][:3, 3], W0[iF][:3, 3])); return setze(W, b + 'Foot', mat((np.eye(3) if fuss is None else fuss) @ O3(W0[iF]) * np.linalg.norm(W0[iF][:3, :3], axis=0), F))


def huefte(W, y, z=0.0, w=0.0):
    """Hüfte auf Höhe y (Gelenk der Oberschenkel), Becken um w gekippt"""
    i = IX['J_Bip_L_UpperLeg']; j = IX['J_Bip_R_UpperLeg']; p = (W[i][:3, 3] + W[j][:3, 3]) / 2; M = mat(rx(w), [0, 0, 0]); M[:3, 3] = np.array([0, y, z]) - M[:3, :3] @ p; return M @ W


_netz = None
def boden(W, y=0.0):
    """tiefsten Punkt des Körpers auf y stellen"""
    global _netz
    if _netz is None: _netz = figur('ueberlebend', None)
    P, _ = verforme(_netz, palette(W), .5); return mat(np.eye(3), [0, y - np.quantile(P[:, 1], .004), 0]) @ W


grund = lambda t, d, a=.22: probe('01_idle_hero', 1.2 + a * np.sin(TAU * t / d))
kruemme = lambda W, w: drehe(drehe(drehe(W, 'J_Bip_C_Spine', rx(w * .4)), 'J_Bip_C_Chest', rx(w * .35)), 'J_Bip_C_UpperChest', rx(w * .25))
sch = lambda W, s: W[IX['J_Bip_%s_UpperArm' % s]][:3, 3]
arm_zu = lambda W, s, P, finger, ruecken, wink: arm(W, s, np.asarray(P, float), lage(s, finger, ruecken), np.asarray(wink, float))[0]


def winkend(t):
    d = 2.4; s = np.sin(TAU * t / 1.2); W = huefte(grund(t, d), .868 + .006 * s); W = drehe(W, 'J_Bip_C_Spine', rz(-.05 * s) @ ry(.05 * s)); W = bein(W, 'L', (-.21, .125, .03), (-.12, 0, -1)); W = bein(W, 'R', (.20, .125, .07), (.15, 0, -1), ry(-.25)); W = blick(W, .8, .10)
    W = arm_zu(W, 'R', sch(W, 'R') + [.17 + .15 * s, .44 - .03 * abs(s), -.06], (.30 * s, 1, -.05), (.1, 0, 1), (.9, -.35, .1)); return arm_zu(W, 'L', sch(W, 'L') + [-.36, -.24, -.12 + .03 * s], (-.8, -.35, -.5), (-.2, .9, .1), (-.5, -.6, .7))


def sitzend(t):
    a = np.sin(TAU * t / 4.0); W = huefte(grund(t, 4.0), .13, .16, .18); W = kruemme(W, -.62 - .03 * a); W = bein(W, 'L', (-.12, .125, -.27), (-.22, 1, -.3)); W = bein(W, 'R', (.13, .125, -.32), (.2, 1, -.3), ry(-.2)); W = blick(W, .55, -.22 + .05 * a)
    k = (W[IX['J_Bip_L_LowerLeg']][:3, 3] + W[IX['J_Bip_R_LowerLeg']][:3, 3]) / 2; W = arm_zu(W, 'L', k + [-.03, -.10, -.09], (.95, -.15, -.1), (-.1, .1, -1), (-1, -.25, .1)); return boden(arm_zu(W, 'R', k + [.07, -.15, -.10], (-.95, -.1, -.1), (.1, .1, -1), (1, -.25, .1)))


def kniend(t):
    a = np.sin(TAU * t / 4.0); W = huefte(grund(t, 4.0), .42, .02, .02); W = kruemme(W, -.16 - .02 * a); W = drehe(W, 'J_Bip_C_Spine', ry(.18 * np.sin(TAU * t / 4.0 + .6))); W = bein(W, 'R', (.14, .125, -.34), (.15, 1, -1)); W = bein(W, 'L', (-.12, .09, .40), (-.1, -.6, -1), rx(-1.15)); W = blick(W, .75, -.02)
    h = W[IX['J_Bip_C_Head']]; o = O3(h) @ O3(W0[IX['J_Bip_C_Head']]).T; W = arm_zu(W, 'R', h[:3, 3] + o @ np.array([.15, .10, -.13]), o @ np.array([-.93, .12, -.30]), o @ np.array([.05, .95, .25]), (1, .1, -.35)); k = W[IX['J_Bip_R_LowerLeg']][:3, 3]; return boden(arm_zu(W, 'L', k + [-.10, .085, .07], (.75, -.1, -.65), (-.1, 1, .1), (-1, -.3, .4)))


def treibend(t):
    """Oberkörper über einer Planke, Beine im Wasser (Ursprung = Wasserlinie, Planke bei y ≈ 0 vor der Brust)"""
    a = np.sin(TAU * t / 3.0); b = np.cos(TAU * t / 3.0); W = huefte(grund(t, 3.0), -.30, .30, -1.02 - .03 * a); W = kruemme(W, .10); W = bein(W, 'L', W[IX['J_Bip_L_UpperLeg']][:3, 3] + [-.03, -.42 + .06 * a, .52], (0, -.8, -.6), rx(-1.1)); W = bein(W, 'R', W[IX['J_Bip_R_UpperLeg']][:3, 3] + [.05, -.50 - .06 * a, .42], (0, -.8, -.6), rx(-1.1)); W = blick(W, .62, .05 + .06 * b)
    W = arm_zu(W, 'L', (-.27, .12, -.52), (.55, -.1, -.85), (0, 1, 0), (-1, .1, .2)); return arm_zu(W, 'R', (.22, .12, -.58), (-.5, -.1, -.85), (0, 1, 0), (1, .1, .2))


def liegend(t):
    """auf der Seite, erschöpft: Knie angezogen, Kopf auf dem Arm"""
    a = np.sin(TAU * t / 4.0); W = huefte(grund(t, 4.0), .90, 0, 0); W = kruemme(W, -.34 - .025 * a); u = lambda s: W[IX['J_Bip_%s_UpperLeg' % s]][:3, 3]; ul, ur = u('L').copy(), u('R').copy(); W = bein(W, 'L', ul + [-.03, -.42, .12], (0, 0, -1), rx(-.35)); W = bein(W, 'R', ur + [-.10, -.34, .02], (0, .1, -1), rx(-.35)); W = blick(W, .35, -.18)
    h = W[IX['J_Bip_C_Head']][:3, 3]; W = arm_zu(W, 'L', h + [-.17, .13, -.10], (.15, .75, -.6), (-1, 0, 0), (-.7, .1, -.8)); W = arm_zu(W, 'R', h + [-.12, -.27, -.33], (-.5, .3, -.75), (.85, .2, -.3), (.2, -.8, -.5)); M = mat(ry(.35) @ rz(np.pi / 2), [0, 0, 0]); W = M @ W; p = (W[IX['J_Bip_C_Hips']][:3, 3] + W[IX['J_Bip_C_Head']][:3, 3]) / 2; W = mat(np.eye(3), [-p[0], 0, -p[2]]) @ W; return boden(W)


UEBER = {n: dict(d=d, fps=f, loop=1, f=g) for n, d, f, g in (('winkend', 2.4, 10, winkend), ('sitzend', 4.0, 3, sitzend), ('kniend', 4.0, 3, kniend), ('treibend', 3.0, 5, treibend), ('liegend', 4.0, 3, liegend))}

if __name__ == '__main__':
    from schau import zeige
    zeige([('ueberlebend', 'bandana' if i % 2 else None, 'keine', UEBER[n]['f'](t), (i % 5) * 1.6, (i // 5) * -2.2, i % 4, (i % 3) * .5 - .2, dr) for i, (n, t, dr) in enumerate([(n, t, dr) for t, dr in ((.3, .6), (1.4, -1.9)) for n in UEBER])], 'plan_ueber.jpg', 2000, 1000, 9, 1.35, 24, 10.6, 3.2)
