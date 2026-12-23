# Massentruppen 6.0: gebackene Teile (qa_tmp/…/teile/*.npz) laden, Atlas zusammensetzen, Figuren je Truppentyp zusammenstecken.
import numpy as np
from rig import *
PAL = ['J_Bip_C_Hips', 'J_Bip_C_Spine', 'J_Bip_C_Chest', 'J_Bip_C_UpperChest', 'J_Bip_C_Neck', 'J_Bip_C_Head', 'J_Bip_L_Shoulder', 'J_Bip_L_UpperArm', 'J_Bip_L_LowerArm', 'J_Bip_L_Hand', 'J_Bip_R_Shoulder', 'J_Bip_R_UpperArm', 'J_Bip_R_LowerArm', 'J_Bip_R_Hand',
       'J_Bip_L_UpperLeg', 'J_Bip_L_LowerLeg', 'J_Bip_L_Foot', 'J_Bip_L_ToeBase', 'J_Bip_R_UpperLeg', 'J_Bip_R_LowerLeg', 'J_Bip_R_Foot', 'J_Bip_R_ToeBase']
PIX = {n: i for i, n in enumerate(PAL)}
ATLAS = (2048, 832); KOPF_DX = 320; PX = 2   # Raster der Kacheln; Bild = Raster × PX
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-9), 1 / 2.4) - .055)
sm = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
_c = {}


def teil(n):
    if n in _c: return _c[n]
    z = dict(np.load(WERK + 'teile/' + n + '.npz', allow_pickle=True)); g = lambda A: np.stack([A[:, 0], A[:, 2], -A[:, 1]], 1)   # Blender -> Datei-Raum (y oben, Blick −z)
    P, N, D = g(z['P']), g(z['N']), g(z['D']); G = np.zeros((len(P), len(PAL)))
    for j, k in enumerate(z['knochen']):
        k = str(k); k = k if k in PIX else ('J_Bip_L_Hand' if '_L_' in k and 'Middle' in k else 'J_Bip_R_Hand' if '_R_' in k and 'Middle' in k else None)
        if k: G[:, PIX[k]] += z['G'][:, j]
    G[G.sum(1) < 1e-6, PIX['J_Bip_C_Hips']] = 1; o = np.argsort(-G, 1)[:, 3:]; np.put_along_axis(G, o, 0, 1); G /= G.sum(1, keepdims=True)
    nf = z['nur_fuer'].astype(int) if 'nur_fuer' in z else np.full(len(P), -1); F = np.stack([g(f) for f in z['formen']]) if 'formen' in z else None
    # gleiche Ecken zusammenlegen
    K = np.round(np.concatenate([P * 2e4, N * 60, z['U'] * 16384, nf[:, None]], 1)).astype(np.int64); _, i, inv = np.unique(K, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); U = z['U'].copy(); U[:, 1] = 1 - U[:, 1]
    r = dict(P=P[i], N=N[i], U=U[i], D=D[i], G=G[i], nur=nf[i], F=None if F is None else F[:, i], T=inv[z['T']], z=z); _c[n] = r; return r


def raster(n):
    """Kachel eines Teils: je Bildpunkt Dreieck, Lage und Normale in der Ruhelage (Datei-Raum), dazu die gebackenen Punkte"""
    t = teil(n); x, y, w, h = [int(v) * PX for v in t['z']['kachel']]; UV = t['U'] * np.array(ATLAS) * PX - np.array([x, y]); I = np.full((h, w), -1, np.int32); L = np.zeros((h, w, 3), np.float32); M = np.zeros((h, w, 3), np.float32)
    for k, f in enumerate(t['T']):
        a, b, c = UV[f]; lo = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int), 0); hi = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1, (w, h)); d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9 or (hi <= lo).any(): continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0]) + .5, np.arange(lo[1], hi[1]) + .5); v = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d; u = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d; q = (v >= -.02) & (u >= -.02) & (u + v <= 1.02)
        if not q.any(): continue
        s = (slice(lo[1], hi[1]), slice(lo[0], hi[0])); v, u = v[q][:, None], u[q][:, None]; I[s][q] = k; P, N = t['P'][f], t['N'][f]; L[s][q] = P[0] * (1 - u - v) + P[1] * v + P[2] * u; M[s][q] = N[0] * (1 - u - v) + N[1] * v + N[2] * u
    return I, L, M


def starr(n, bone, M):
    """Waffe oder Schild: Modell mit M (4×4, Ruhelage der Figur) an einen Knochen hängen"""
    t = teil(n); P = t['P'] @ M[:3, :3].T + M[:3, 3]; R = M[:3, :3]; N = t['N'] @ R.T; N /= np.linalg.norm(N, axis=1, keepdims=True); G = np.zeros((len(P), len(PAL))); G[:, PIX[bone]] = 1; return dict(P=P, N=N, U=t['U'], D=np.zeros_like(P), G=G, T=t['T'])


def mat(R, p, s=1.0): M = np.eye(4); M[:3, :3] = R * s; M[:3, 3] = p; return M


def griff(seite='r'):
    q = J['slot'][seite]; return W0[IX['J_Bip_%s_Hand' % seite.upper()]] @ mat(qm(q['q']), q['p'], q['s'])


def stecke(teile):
    """Liste (Name, Stück) -> ein Netz mit Bereichen"""
    P, N, U, D, G, T, B, X, F = [], [], [], [], [], [], [], [], []; n = 0; f = 0
    for name, t in teile: k = len(t['P']); P.append(t['P']); N.append(t['N']); U.append(t['U']); D.append(t['D']); G.append(t['G']); T.append(t['T'] + n); X.append(t['nur'] if t.get('nur') is not None else np.full(k, -1)); F.append(t['F'] if t.get('F') is not None else np.zeros((4, k, 3))); B.append((name, n, n + k, f, f + len(t['T']))); n += k; f += len(t['T'])
    return dict(P=np.concatenate(P), N=np.concatenate(N), U=np.concatenate(U), D=np.concatenate(D), G=np.concatenate(G), T=np.concatenate(T), nur=np.concatenate(X), F=np.concatenate(F, 1), B=B)


INV0 = np.linalg.inv(W0)
def palette(W): return np.stack([(W[IX[n]] @ INV0[IX[n]])[:3] for n in PAL])


def verforme(m, pal, statur=0.0):
    M = np.einsum('vb,bij->vij', m['G'], pal); X = m['P'] + m['D'] * statur; P = np.einsum('vij,vj->vi', M[:, :, :3], X) + M[:, :, 3]; N = np.einsum('vij,vj->vi', M[:, :, :3], m['N']); return P, N / np.linalg.norm(N, axis=1, keepdims=True)
