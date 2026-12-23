# Massentruppen 6.0: Knochen und Bewegungen (reine Rechnung, numpy). Quelle: qa_tmp/600_aaa_masterwork/f/troops/clips.json (Export der Spiel-Clips
# auf dem Hero-Skelett). Alles im Datei-Raum der Figur: y oben, Blick nach −z (das Spiel dreht am Ende um 180 Grad).
import json, os
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '../..')).replace('\\', '/') + '/'
WERK = ROOT + 'qa_tmp/600_aaa_masterwork/f/troops/'
J = json.load(open(WERK + 'clips.json'))
BONES = J['bones']; NAMEN = [b['name'] for b in BONES]; IX = {n: i for i, n in enumerate(NAMEN)}
PAR = [IX.get(b['parent'], -1) for b in BONES]
FPS = 30


def qm(q):
    """Quaternionen (…,4 xyzw) -> 3×3"""
    q = np.asarray(q, float); q = q / np.linalg.norm(q, axis=-1, keepdims=True); x, y, z, w = np.moveaxis(q, -1, 0)
    return np.stack([np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], -1), np.stack([2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], -1), np.stack([2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1)], -2)


def mq(M):
    """3×3 -> Quaternion xyzw"""
    M = np.asarray(M, float); t = np.trace(M)
    if t > 0: s = np.sqrt(t + 1) * 2; return np.array([(M[2, 1] - M[1, 2]) / s, (M[0, 2] - M[2, 0]) / s, (M[1, 0] - M[0, 1]) / s, s / 4])
    i = int(np.argmax(np.diag(M))); j, k = (i + 1) % 3, (i + 2) % 3; s = np.sqrt(max(1e-12, 1 + M[i, i] - M[j, j] - M[k, k])) * 2; q = np.zeros(4); q[i] = s / 4; q[j] = (M[j, i] + M[i, j]) / s; q[k] = (M[k, i] + M[i, k]) / s; q[3] = (M[k, j] - M[j, k]) / s; return q


def qmul(a, b):
    a, b = np.asarray(a, float), np.asarray(b, float); ax, ay, az, aw = np.moveaxis(a, -1, 0); bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)


def achse(ax, w):
    ax = np.asarray(ax, float); ax = ax / np.linalg.norm(ax); return np.r_[ax * np.sin(w / 2), np.cos(w / 2)]


def slerp(a, b, t):
    a = a / np.linalg.norm(a, axis=-1, keepdims=True); b = b / np.linalg.norm(b, axis=-1, keepdims=True); d = (a * b).sum(-1, keepdims=True); b = np.where(d < 0, -b, b); d = np.clip(np.abs(d), 0, 1); th = np.arccos(d); s = np.sin(th); k0 = np.where(s < 1e-5, 1 - t, np.sin((1 - t) * th) / np.maximum(s, 1e-9)); k1 = np.where(s < 1e-5, t, np.sin(t * th) / np.maximum(s, 1e-9)); q = a * k0 + b * k1; return q / np.linalg.norm(q, axis=-1, keepdims=True)


RT = np.array([b['t'] for b in BONES], float); RQ = np.array([b['r'] for b in BONES], float); RS = np.array([b['s'] for b in BONES], float)


def welt(Q, H=None):
    """lokale Drehungen (n×4) -> Weltmatrizen (n×4×4)"""
    W = np.zeros((len(BONES), 4, 4)); R = qm(Q)
    for i in range(len(BONES)):
        L = np.eye(4); L[:3, :3] = R[i] * RS[i][None, :]; L[:3, 3] = RT[i] if (PAR[i] >= 0 or H is None) else H; W[i] = L if PAR[i] < 0 else W[PAR[i]] @ L
    return W


W0 = welt(RQ)


def clip(name):
    c = J['clips'][name]; Q = np.array(c['q'], float).reshape(-1, len(BONES), 4); H = np.array(c['h'], float).reshape(-1, 3); return c['d'], Q, H


if __name__ == '__main__':
    for n in ('J_Bip_C_Hips', 'J_Bip_R_Hand', 'J_Bip_R_Middle1', 'J_Bip_L_Hand', 'J_Bip_C_Head', 'J_Bip_R_Foot', 'J_Bip_R_ToeBase'): print(n, W0[IX[n]][:3, 3].round(4))
    print([(n, PAR[i]) for i, n in enumerate(NAMEN)]); print({k: (round(v['d'], 2), len(v['q'])) for k, v in J['clips'].items()}); print(J['slot'])
