"""Sturmkrone Fit-Studio · Posen-Rechnung (reines numpy, läuft auch außerhalb von Blender).

Grundlage sind die Aufnahmen aus dem Spiel (`data/poses_<g>.json`, Charakter-Editor, Build 4.9.5b): je Waffe die Haltungen „kampf“ und
„hafen“ (weggesteckt) mit allen Knochen, Halterungen, Scheiden, der Laterne und dem Fingerzustand beider Hände.

Räume:
  * three-Raum des Körpers (Netz 0): +Y oben, Blick −Z. Alle Matrizen der Aufnahme sind relativ zu Netz 0 (`Wrel`).
  * Blender-Raum: (x, y, z)_b = C3 · (x, y, z)_three, also Blick +Y.
Haut (wie three.js): v' = Σ w_b · Wrel_b · boneInverse_b · bindMatrix · v.

Die Finger- und Handgelenk-Rechnung bildet `CharacterRig.writeFingers`/`setHandTune` (src/entities/character/rig/characterRig.ts) nach,
die Wegsteck-Lagen `Character.sheathe`/`fitHipScab`/`placeLamp` (character.ts) und `sheathPose` (data/characterRig.ts).
"""
import json
import math
import os

import numpy as np

C3 = np.array([[1.0, 0, 0], [0, 0, -1.0], [0, 1.0, 0]])
C4 = np.eye(4); C4[:3, :3] = C3
C4T = C4.T.copy()
D2R = math.pi / 180.0
THUMB_K = 0.5

# --- Konstanten aus dem Spiel (character.ts / data/characterRig.ts) – bei Änderungen im Spiel hier mitziehen (Test: tests/fitStudioTuning.test.ts)
HERO_SCABBARD_POS = (0.05, -0.07, 0.17)
HERO_SCABBARD_SCALE = 0.8
STAFF_BACK = dict(tilt=0.42, y=-0.06, off=0.035, hair=0.075, orb=0.035)
LAMP_BACK = dict(hand=-0.15, both=-0.17, out=-0.03, side=0.035)
SHEATH = dict(hiltX=-0.115, hiltY=0.16, tilt=0.5, doubleX=0.11, doubleTilt=0.52)

_cache = {}


# ---------------------------------------------------------------- Grundrechnung
def m4(e):
    """three.js Matrix4.elements (Spalten zuerst) → 4×4."""
    return np.array(e, dtype=np.float64).reshape(4, 4).T


def q_norm(q):
    q = np.asarray(q, np.float64)
    return q / max(np.linalg.norm(q), 1e-12)


def q_mul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by,
                     aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw,
                     aw * bw - ax * bx - ay * by - az * bz])


def q_axis(ax, ang):
    ax = np.asarray(ax, np.float64); ax = ax / max(np.linalg.norm(ax), 1e-12)
    s = math.sin(ang / 2)
    return np.array([ax[0] * s, ax[1] * s, ax[2] * s, math.cos(ang / 2)])


def q_inv(q):
    return np.array([-q[0], -q[1], -q[2], q[3]])


def q_euler(rx, ry, rz):
    """three.js Euler 'XYZ' (Bogenmaß) → Quaternion (wie Quaternion.setFromEuler)."""
    c1, c2, c3 = math.cos(rx / 2), math.cos(ry / 2), math.cos(rz / 2)
    s1, s2, s3 = math.sin(rx / 2), math.sin(ry / 2), math.sin(rz / 2)
    return np.array([s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3])


def q_euler_deg(r):
    return q_euler(r[0] * D2R, r[1] * D2R, r[2] * D2R)


def q_m3(q):
    x, y, z, w = q_norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def compose(p, q, s):
    M = np.eye(4)
    s = np.broadcast_to(np.asarray(s, np.float64), (3,))
    M[:3, :3] = q_m3(q) * s[None, :]
    M[:3, 3] = p
    return M


def decompose(M):
    p = M[:3, 3].copy()
    sx = np.linalg.norm(M[:3, 0]); sy = np.linalg.norm(M[:3, 1]); sz = np.linalg.norm(M[:3, 2])
    if np.linalg.det(M[:3, :3]) < 0:
        sx = -sx
    R = M[:3, :3] / np.array([sx, sy, sz])[None, :]
    return p, R, np.array([sx, sy, sz])


def to_blender(M):
    """Lage im three-Raum (4×4) → Blender-Raum."""
    return C4 @ M @ C4T


# ---------------------------------------------------------------- Aufnahmen
def data_dir():
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')


def _skin_attrs(m, n):
    """skinIndex/skinWeight aus der Aufnahme. Die Körper-Netze sind verschränkt gespeichert (InterleavedBuffer): `sw` enthält dann den ganzen
    Float-Puffer (Schrittweite > 4) und `si` dieselben Bytes als Uint8 – Gewichte = 4 Floats, die sich zu 1 summen, Indizes = 4 Bytes < Knochenzahl."""
    F = np.asarray(m['sw'], np.float64); B = np.asarray(m['si'], np.int64)
    st = len(F) // n
    if st == 4 and len(B) == 4 * n:
        return B.reshape(n, 4).astype(np.int32), F.reshape(n, 4)
    F = F.reshape(n, st); B = B.reshape(n, len(B) // n)
    nb = len(m['bones'])
    w_at = next(o for o in range(st - 3) if (F[:, o:o + 4] >= -1e-4).all() and (F[:, o:o + 4] <= 1.0001).all()
                and np.abs(F[:, o:o + 4].sum(1) - 1).max() < 2e-3)
    cands = [ob for ob in range(0, B.shape[1], 4) if B[:, ob:ob + 4].max() < nb and not (w_at * 4 <= ob < w_at * 4 + 16)]
    i_at = cands[-1]
    return B[:, i_at:i_at + 4].astype(np.int32), F[:, w_at:w_at + 4].copy()


def load(g, path=None):
    """Aufnahme eines Geschlechts (gecacht)."""
    if g in _cache:
        return _cache[g]
    path = path or os.path.join(data_dir(), f'poses_{g}.json')
    d = json.load(open(path, encoding='utf-8'))
    body = []
    for m in d['body']:
        if not m['si']:
            continue      # nicht gehäutete Teile (Grundfrisur der Aufnahme) zeigt das Studio nicht
        n = m['n']
        si, sw = _skin_attrs(m, n)
        F = np.asarray(m['sw'], np.float64)
        # verschränkt gespeicherte Netze: `pos` der Aufnahme ist nur der Anfang des gemeinsamen Puffers – die echte Lage steht in den
        # ersten drei Floats jedes Datensatzes (Lage, Normale, UV, Index, Gewichte)
        pos = F.reshape(n, -1)[:, :3].copy() if len(F) // n > 4 else np.array(m['pos'], np.float64).reshape(n, 3)
        body.append(dict(name=m['name'] or m['role'], role=m['role'], n=n,
                         pos=pos,
                         index=np.array(m['index'], np.int32).reshape(-1, 3),
                         si=si, sw=sw, bones=list(m['bones']),
                         boneInv=np.stack([m4(b) for b in m['boneInv']]), bind=m4(m['bind']), rel=m4(m['rel'])))
    out = dict(gender=g, body=body, frames=d['frames'])
    _cache[g] = out
    return out


def frame_key(weapon, mode):
    """Waffe + Modus ('kampf' | 'hafen') → Schlüssel der Aufnahme."""
    return f'{weapon}:{mode}'


# ---------------------------------------------------------------- Finger und Handgelenk
def finger_values(hand, tune):
    """Werte p[0..15] einer Hand: Aufnahme (`cur`) bzw. mit Fit-Studio-Werten (wie applyFingerTune)."""
    p = np.array(hand['cur'], np.float64)
    if tune:
        c = tune['curl']
        p[4], p[5], p[6] = c[0] * D2R, c[1] * D2R, c[2] * D2R
        p[7] = tune['spread'] * D2R
        p[12] = tune['thumb'] * D2R / THUMB_K; p[13] = 0; p[14] = 0
    return p


def wrist_q(hand, tune):
    """Handgelenk-Zusatz im Raum der Hand: slot.q · Euler(w) · slot.q⁻¹ (wie setHandTune)."""
    if not tune:
        return None
    w = tune.get('wrist') or (0, 0, 0)
    if not any(abs(x) > 1e-9 for x in w):
        return None
    sq = q_norm(hand['slot']['q'])
    return q_mul(q_mul(sq, q_euler_deg(w)), q_inv(sq))


def hand_bones(W, hand, side, tune, use_capture=False):
    """Knochen einer Hand neu rechnen: Hand (Handgelenk), Middle1 + zwei Glieder, Daumen, Halterung.
    W = Wrel der Aufnahme (Name → 4×4), wird nicht verändert; Rückgabe: Name → 4×4 (nur die neu gerechneten)."""
    out = {}
    one = hand.get('one')
    mid = hand.get('mid')
    if not mid or mid['parent'] not in W:
        return out
    hn = mid['parent']
    H = W[hn].copy()
    wq = wrist_q(hand, tune)
    if wq is not None:
        H = H @ compose((0, 0, 0), wq, 1)
        out[hn] = H
    sg = 1.0 if side == 'l' else -1.0
    p = finger_values(hand, None if use_capture else tune)
    if one and one.get('segs'):
        q = q_mul(q_norm(one['rest']), q_axis(one['ax'], sg * p[4]))
        if p[7] != 0 and one.get('side'):
            q = q_mul(q, q_axis(one['side'], sg * p[7]))
        M = H @ compose(mid['p'], q, mid['s'])
        out[mid['name']] = M
        for j, seg in enumerate(one['segs']):
            M = M @ compose(seg['p'], q_axis(one['ax'], sg * p[5 + j]), 1)
            out[seg['name']] = M
        th = one.get('thumb')
        if th:
            out[th['name']] = H @ compose(th['p'], q_axis(th['ax'], THUMB_K * (p[12] + p[13] + p[14])), 1)
    sl = hand.get('slot')
    if sl:
        out[sl['name']] = H @ compose(sl['p'], sl['q'], sl['s'])
    return out


def bones_for(fr, tunes):
    """Alle Knochen eines Bildes (Name → Wrel) samt Hand-Halterungen; `tunes` = {'r': FingerTune|None, 'l': …}.
    Ohne Werte bleiben die Knochen der Aufnahme (Hände aus `cur`)."""
    W = {k: m4(v) for k, v in fr['bones'].items()}
    for side in ('r', 'l'):
        hand = fr['hands'].get(side)
        if not hand:
            continue
        t = tunes.get(side) if tunes else None
        nb = hand_bones(W, hand, side, t, use_capture=not t)
        if t:
            W.update(nb)
        else:
            sl = hand.get('slot')
            if sl and sl['name'] in nb:
                W[sl['name']] = nb[sl['name']]
    return W


def skin(mesh, W):
    """Lage der Körper-Eckpunkte (three-Raum, Netz 0) für die Knochen W."""
    nb = len(mesh['bones'])
    S = np.zeros((nb, 4, 4))
    for i, b in enumerate(mesh['bones']):
        Wb = W.get(b)
        S[i] = (Wb if Wb is not None else np.eye(4)) @ mesh['boneInv'][i] @ mesh['bind']
    P = np.c_[mesh['pos'], np.ones(mesh['n'])]
    out = np.zeros((mesh['n'], 3))
    for k in range(4):
        w = mesh['sw'][:, k]
        Sk = S[mesh['si'][:, k]]
        out += w[:, None] * np.einsum('nij,nj->ni', Sk[:, :3, :], P)
    return out


def skin_weights(si, sw, P, Smap):
    """Haut für beliebige Netze: si/sw (n×4) gegen eine Liste von 4×4 (S je Gruppen-Index)."""
    Ph = np.c_[P, np.ones(len(P))]
    out = np.zeros((len(P), 3))
    for k in range(si.shape[1]):
        out += sw[:, k][:, None] * np.einsum('nij,nj->ni', Smap[si[:, k]][:, :3, :], Ph)
    return out


# ---------------------------------------------------------------- Waffen, Scheiden, Laterne
def place_m(t):
    """PlaceTune {p, r} → 4×4 (Verschieben, dann Drehen um den eigenen Ursprung)."""
    return compose(t['p'], q_euler_deg(t['r']), 1)


def holster_apply(L, t):
    """holsterTune: Lage im Socket um p verschieben, Drehung rechts anhängen (L = lokale 4×4 mit Maßstab)."""
    if not t:
        return L
    p, R, s = decompose(L)
    M = np.eye(4)
    M[:3, :3] = R @ q_m3(q_euler_deg(t['r'])) * s[None, :]
    M[:3, 3] = p + np.asarray(t['p'], np.float64)
    return M


def sheath_pose(length, side, double, clear):
    tilt = (SHEATH['doubleTilt'] if double else SHEATH['tilt']) * min(1.0, max(0.6, (0.9 / max(0.3, length)) ** 0.8))
    s = 1.0 if side == 'r' else -1.0
    hx = -s * SHEATH['doubleX'] if double else SHEATH['hiltX'] * s
    lift = max(0.0, length - 0.9) * 0.18
    return dict(hx=hx, hy=SHEATH['hiltY'] - lift, z=-clear, rotZ=math.pi + s * tilt)


def mirror_l(L):
    """fitHipScab für die linke Seite: Lage gespiegelt (x), Quaternion (x, −y, −z, w), Maßstab x negativ = F · L mit F = diag(−1, 1, 1)."""
    return np.diag([-1.0, 1, 1, 1]) @ L


def weapon_kind(meta, wid):
    if wid == 'w_saebel':
        return 'saebel'
    k = meta.get('kind')
    if wid == 'w_wasser':
        return 'buch'
    if wid in ('w_cestus', 'w_schlagring'):
        return 'faust'
    if k == 'staff':
        return 'stab'
    if wid in ('w_langschwert', 'w_doppelklinge'):
        return 'scheide'
    return 'ruecken'      # Großschwert


def weapon_layout(fr, wid, meta, tune, hand_bones_W, mode, fit_hw=None, female=False):
    """Weltlagen (three-Raum, Netz 0) der sichtbaren Waffen-Teile eines Bildes mit den Fit-Studio-Werten `tune`.
    Rückgabe: Liste von (rolle, seite, 4×4) mit rolle ∈ {'waffe', 'scheide'} plus 'laterne' (4×4 + Kiste).
    `hand_bones_W` = Knochen inkl. neu gerechneter Halterungen (`bones_for`). `fit_hw[seite]` = 4×4 der Hand-Lage `heroFit` (Buch, Faust)."""
    tune = tune or {}
    ts = float(tune.get('s', 1.0) or 1.0)
    kind = weapon_kind(meta, wid)
    out = []
    W = hand_bones_W
    socket = {k: m4(v['rel']) for k, v in fr['sockets'].items()}
    for side, wrec in fr['weapon'].items():
        if not wrec.get('visible', True):
            continue
        fit = fit_hw.get(side) if fit_hw else None
        F = fit if fit is not None else np.eye(4)
        par = wrec['parent']
        if par.startswith('handslot'):
            slot = W.get(par)
            if slot is None:
                slot = m4(wrec['parentRel'])
            hp = (tune.get('hand') or {}).get(side)
            L = place_m(hp) if hp else np.eye(4)
            L = L @ np.diag([ts, ts, ts, 1.0])
            out.append(('waffe', side, slot @ L @ F))
            continue
        # weggesteckt
        clear = (fr.get('sheath') or {}).get('clear', 0.014)
        hk = HERO_SCABBARD_SCALE * ts
        if kind in ('saebel', 'scheide'):
            sc = scab_world(fr, wid, side, tune, socket)
            if sc is None:
                continue
            out.append(('waffe', side, sc @ np.diag([ts, ts, ts, 1.0])))
        elif kind == 'ruecken':
            back = socket['backWeapon']
            double = len(fr['weapon']) == 2
            p = sheath_pose(meta.get('bladeLen', 0.9) * hk, side, double, clear)
            L = compose((p['hx'], p['hy'], p['z']), q_axis((0, 0, 1), p['rotZ']), hk)
            out.append(('waffe', side, back @ holster_apply(L, tune.get('holster'))))
        elif kind == 'stab':
            back = socket['backWeapon']
            top = meta.get('topY', 0.8) * hk; bot = meta.get('bottomY', -0.4) * hk
            c = (top + bot) / 2; t = STAFF_BACK['tilt']
            hair = STAFF_BACK['hair'] if female else 0.0
            orb = STAFF_BACK['orb'] if not hair and float(meta.get('len') or 1.0) < 1.0 else 0.0
            L = compose((math.sin(t) * c, STAFF_BACK['y'] - math.cos(t) * c, -clear - STAFF_BACK['off'] - hair - orb), q_axis((0, 0, 1), t), hk)
            out.append(('waffe', side, back @ holster_apply(L, tune.get('holster'))))
        elif kind == 'buch':
            hip = socket['hipRight']
            fs = abs(decompose(F)[2][1]) if fit is not None else 1.0
            L = compose((-0.1, -0.1, 0.0), q_axis((0, 1, 0), math.pi / 2), hk * fs)
            if fit is not None:
                L = L @ np.linalg.inv(F)
            out.append(('waffe', side, hip @ holster_apply(L, tune.get('holster')) @ F))
    # Scheiden hängen auch, solange die Klinge gezogen ist
    if kind in ('saebel', 'scheide'):
        sides = ['r'] if kind == 'saebel' or wid != 'w_doppelklinge' else ['r', 'l']
        for side in sides:
            sc = scab_world(fr, wid, side, tune, socket)
            if sc is not None:
                out.append(('scheide', side, sc @ np.diag([ts, ts, ts, 1.0])))
    lamp = fr.get('lamp')
    if lamp and lamp.get('visible', True):
        L = m4(lamp['parentRel']) @ compose(np.asarray(lamp['local']['p']) + np.asarray(tune.get('lamp') or (0, 0, 0)), lamp['local']['q'], lamp['local']['s'])
        out.append(('laterne', 'r', L))
    return out


def scab_world(fr, wid, side, tune, socket):
    """Weltlage der Hüftscheide einer Seite (ohne Netz-Maßstab der Größe)."""
    rec = (fr.get('scab') or {})
    key = 'saebel' if wid == 'w_saebel' else side
    r = rec.get(key)
    if not r:
        return None
    if wid == 'w_saebel' or side == 'r':
        L = compose(r['local']['p'], r['local']['q'], r['local']['s'])
        L = holster_apply(L, tune.get('scab'))
        return m4(r['parentRel']) @ L
    # linke Doppelklinge: Lage der rechten (mit Werten), dann gespiegelt
    rr = rec.get('r')
    if not rr:
        return m4(r['parentRel']) @ compose(r['local']['p'], r['local']['q'], r['local']['s'])
    L = holster_apply(compose(rr['local']['p'], rr['local']['q'], rr['local']['s']), tune.get('scab'))
    return m4(r['parentRel']) @ mirror_l(L)


# ---------------------------------------------------------------- Selbsttest (python poses.py): Rechnung = Aufnahme
if __name__ == '__main__':
    for g in ('male', 'female'):
        A = load(g)
        worst = {}
        for key, fr in A['frames'].items():
            W = {k: m4(v) for k, v in fr['bones'].items()}
            for side in ('r', 'l'):
                hand = fr['hands'].get(side)
                if not hand:
                    continue
                nb = hand_bones(W, hand, side, None, use_capture=True)
                for nm, M in nb.items():
                    ref = W.get(nm)
                    if ref is None:
                        wr = fr['weapon'].get(side)
                        if wr and wr['parent'] == nm:
                            ref = m4(wr['parentRel'])
                    if ref is not None:
                        e = float(np.abs(M - ref).max())
                        worst[nm[:12] + nm[-6:]] = max(worst.get(nm[:12] + nm[-6:], 0), e)
            sc = fr.get('scab') or {}
            if 'r' in sc and 'l' in sc:
                Lr = compose(sc['r']['local']['p'], sc['r']['local']['q'], sc['r']['local']['s'])
                Ll = compose(sc['l']['local']['p'], sc['l']['local']['q'], sc['l']['local']['s'])
                worst['scab_mirror'] = max(worst.get('scab_mirror', 0), float(np.abs(mirror_l(Lr) - Ll).max()))
        print(g, {k: round(v, 6) for k, v in sorted(worst.items())})
