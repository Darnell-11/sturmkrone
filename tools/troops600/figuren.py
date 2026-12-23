# Massentruppen 6.0: welche Teile zu welchem Truppentyp gehören
from teile import *
HUT = ['dreispitz', 'kapitaen', 'zweispitz', 'helm', 'kabuto', 'bandana']


def schild_sitz():
    """Rundschild am linken Unterarm: Mitte zwischen Ellbogen und Handgelenk, Außenseite auf dem Handrücken"""
    e, h = W0[IX['J_Bip_L_LowerArm']][:3, 3], W0[IX['J_Bip_L_Hand']][:3, 3]; x = (h - e) / np.linalg.norm(h - e); n = np.array([0, 1., 0]); n -= x * (x @ n); n /= np.linalg.norm(n); y = np.cross(n, x)
    return mat(np.stack([x, y, n], 1), e + (h - e) * .72 + n * .062)   # Schild: Außenseite +z des Modells


# Sitz der Waffe in der rechten Faust: Drehung um den Griff (Abzugsbügel zeigt zu den Fingern), Neigung zu den Fingern hin, Maßstab
HALT = {'saebel': (0, 0, 1.12), 'muskete': (-90, 34, 1.3), 'pike': (0, 28, 1.05)}
grad = np.radians
def rx(w): c, s = np.cos(w), np.sin(w); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def ry(w): c, s = np.cos(w), np.sin(w); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rz(w): c, s = np.cos(w), np.sin(w); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def halt(n): r, t, s = HALT[n]; return griff() @ mat(rz(grad(t)) @ ry(grad(r)), [0, 0, 0], s)


def figur(typ, hut):
    t = [('rumpf', teil(typ)), ('kopf', teil('kopf')), ('bart', teil('bart')), ('hand', teil('hand' if typ == 'ueberlebend' else 'faust'))]
    if hut: t.append(('hut', teil(hut)))
    if typ == 'schwert': zu = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float); t += [('schild', starr('schild', 'J_Bip_L_LowerArm', schild_sitz() @ mat(zu, [0, 0, 0]))), ('waffe', starr('saebel', 'J_Bip_R_Hand', halt('saebel')))]
    if typ == 'musketier': t.append(('waffe', starr('muskete', 'J_Bip_R_Hand', halt('muskete'))))
    if typ == 'schlaeger': t.append(('waffe', starr('pike', 'J_Bip_R_Hand', halt('pike'))))
    return stecke(t)
