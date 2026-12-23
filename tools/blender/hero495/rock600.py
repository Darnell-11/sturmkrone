# 6.0 – Waffenrock neu vom Rohmodell. Lauf 1 (`anlegen`): Oberkörper lagentreu (refit600), Rock unter der Hüfte als starrer Kegel mit der Hüfte umgelegt
# (beinweise umgelegt wurde er beulig), Ergebnis als <out>/rock_<sex>.npz. Lauf 2 (`bauen`): zu runden Formen unterteilen, Kragen, Riemen, Schnalle, Tasche,
# Manschetten und Knöpfe als eigene Körper, Gewichte + 18 Shape Keys, Ausgabe.
#   blender --background --factory-startup -t 6 --python tools/blender/hero495/rock600.py -- top_waffenrock nur [anlegen] [bauen] [sex=…] out=<ordner>
import sys
exec(open(r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/refit600.py', encoding='utf-8').read())
NAME = 'top_waffenrock'


def ss(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def cone(P0, Pb, src, g):
    """Rock unter dem Hüftgelenk: Maßstab der Hüfte für alle Höhen, Länge nach dem Bein; weicher Übergang zum Oberkörper. → Lage, Anteil des Kegels"""
    rs, rd = rig(src), rig(g)
    hs = (rs['J']['J_Bip_L_UpperLeg'][2] + rs['J']['J_Bip_R_UpperLeg'][2]) / 2; hd = (rd['J']['J_Bip_L_UpperLeg'][2] + rd['J']['J_Bip_R_UpperLeg'][2]) / 2
    k = (hd - rd['sole']) / (hs - rs['sole'])
    Q = P0.copy(); low = Q[:, 2] < hs; z = Q[:, 2].copy(); Q[low, 2] = hs
    Q = torso_map(rs, rd, Q); zh = float(torso_map(rs, rd, np.array([[0.0, 0.0, hs]]))[0, 2])
    Q[low, 2] = zh - (hs - z[low]) * k
    w = ss(hs + 0.05, hs - 0.09, z) * (np.abs(P0[:, 0]) < 0.45)
    return Pb * (1 - w[:, None]) + Q * w[:, None], w, dict(bein=round(float(k), 3), hs=round(float(hs), 3), hd=round(float(hd), 3))


def clear_legs(P, w, g, air=0.02):
    """Rock überall `air` vor der Haut: Umriss von Haut und innerster Stofflage je Höhe und Winkel, geglättet – alle Lagen gehen denselben Weg."""
    r = rig(g); S = r['P']; S = S[np.abs(S[:, 0]) < 0.42]; hz = r['J']['J_Bip_C_Hips'][2]
    ax = np.array([0.0, float((S[np.abs(S[:, 2] - hz) < 0.05][:, 1].max() + S[np.abs(S[:, 2] - hz) < 0.05][:, 1].min()) / 2)])
    A, H = 72, 0.02; z0 = P[w > 0.5][:, 2].min() - 0.02; n = int((hz + 0.1 - z0) / H) + 1
    def pol(Q):
        d = Q[:, :2] - ax; return np.hypot(d[:, 0], d[:, 1]), ((np.arctan2(d[:, 0], d[:, 1]) / (2 * np.pi) * A) % A), (Q[:, 2] - z0) / H
    rs_, a, h = pol(S); need = np.zeros((n, A))
    for i in np.where((h > -1) & (h < n))[0]:
        for dh in (0, 1):
            for da in (0, 1):
                y = int(h[i]) + dh
                if 0 <= y < n:
                    x = (int(a[i]) + da) % A; need[y, x] = max(need[y, x], rs_[i] + air)
    m = w > 0.02; rp, ap, hp = pol(P[m]); have = np.full((n, A), 9.0)
    for i in range(len(rp)):
        y = int(np.clip(round(hp[i]), 0, n - 1))
        for da in (-1, 0, 1):
            x = (int(round(ap[i])) + da) % A; have[y, x] = min(have[y, x], rp[i])
    push = np.where(have < 9, np.maximum(0, need - have), 0)
    raw = push.copy()
    for _ in range(8):
        q = (np.roll(push, 1, 1) + np.roll(push, -1, 1) + np.vstack([push[:1], push[:-1]]) + np.vstack([push[1:], push[-1:]])) / 4; push = np.maximum(raw, q * 0.98)
    for _ in range(4):
        push = push * 0.5 + (np.roll(push, 1, 1) + np.roll(push, -1, 1) + np.vstack([push[:1], push[:-1]]) + np.vstack([push[1:], push[-1:]])) / 8
    out = P.copy(); y = np.clip(hp, 0, n - 1.001); y0 = y.astype(int); fy = y - y0; x0 = ap.astype(int) % A; fx = ap - ap.astype(int); x1 = (x0 + 1) % A
    p = (push[y0, x0] * (1 - fx) + push[y0, x1] * fx) * (1 - fy) + (push[y0 + 1, x0] * (1 - fx) + push[y0 + 1, x1] * fx) * fy
    d = P[m][:, :2] - ax; out[m, :2] += d / np.maximum(rp, 1e-6)[:, None] * (p * np.minimum(1, w[m] * 2))[:, None]
    return out, round(float(raw.max()) * 1000, 1)


def fit(g):
    rec = RAWREC[NAME]; src = pick_src(NAME, rec); bake_raw(NAME); B = base(g)
    ob, gv, info = stage_a(NAME, rec, src); P0 = coords(ob).copy(); info.update(stage_b(ob, src, g))
    P, w, info['kegel'] = cone(P0, coords(ob), src, g); P, info['bein_mm'] = clear_legs(P, w, g); set_coords(ob, P)
    lay = ob.data.attributes.new('kegel', 'FLOAT', 'POINT'); lay.data.foreach_set('value', w.astype(np.float32))
    gv = vertex_green(ob, image_array(base_color_image(ob), 2048)); strip_mannequin(ob, gv, 0.45, grow=0); weld(ob); drop_small(ob, 50); info['ears'] = trim_ears(ob)
    f = np.empty(len(ob.data.vertices), np.float32); ob.data.attributes['kegel'].data.foreach_get('value', f)
    info['settle'] = settle(ob, B, g, rec['off'], k=rec['slim'], skirt=True, free=np.clip(f * 1.6, 0, 1))
    me = ob.data; me.calc_loop_triangles(); nt = len(me.loop_triangles); T = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('vertices', T); L = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', L)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv)
    np.savez(os.path.join(OUT, f'rock_{g}.npz'), P=coords(ob), T=T.reshape(-1, 3), UV=uv.reshape(-1, 2)[L].reshape(-1, 3, 2), kegel=f)
    info['tris'] = nt; print('ANGELEGT', g, json.dumps(info, default=str), flush=True); show(ob, False)


SX = [a[4:] for a in FARGS if a.startswith('sex=')] or ['male', 'female']
if 'anlegen' in FARGS:
    for g in SX:
        fit(g)
if 'bauen' in FARGS:
    exec(open(r'C:/Users/asuns/Downloads/Stormnights/sturmkrone/tools/blender/hero495/rock600_teile.py', encoding='utf-8').read())
print('ROCK FERTIG', flush=True)
