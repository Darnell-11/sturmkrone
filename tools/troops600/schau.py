# Vorschau der fertigen Figuren ohne Spiel: dieselben Bilder und Merkmale wie im Paket, gezeichnet mit Cycles
import subprocess
from packe import *
hexl = lambda h: lin(np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]))
FARBEN = {'keine': ('#E3DAC6', '#4C4238', '#8E2F24', '#8A6A24'), 'england': ('#B4202A', '#EDE8DA', '#14284A', '#E3B04B'), 'frankreich': ('#2A4BA6', '#F3F0E6', '#2A4BA6', '#D8B23A'), 'kurogane': ('#0E0E12', '#16161C', '#101014', '#E03030'), 'marine': ('#16306A', '#FFFFFF', '#FFFFFF', '#E3B04B'), 'deutschland': ('#1B2F5B', '#F2F0E8', '#26262C', '#D4A82A'), 'niederlande': ('#1B2E5C', '#1B2E5C', '#1B2E5C', '#E8761E')}
TON = np.array([[1, 1, 1], [.70, .59, .51], [1.08, .96, .90], [.90, .80, .72]])


def zeige(liste, ziel, w, h, *kam):
    """liste: (typ, hut, macht, W (Weltmatrizen), Ort x, Ort z, Gesicht, Statur, Drehung)"""
    A, M, R = bilder(); d = {'A': A, 'M': M, 'R': R}
    for i, (typ, hut, macht, W, x, z, ge, st, dr) in enumerate(liste):
        m = figur(typ, hut); m['P'] = m['P'] + m['F'][ge]; P, N = verforme(m, palette(W), st); c, s = np.cos(dr), np.sin(dr); D = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]); P = P @ D.T + np.array([x, 0, z]); N = N @ D.T; U = m['U'].copy(); f = [hexl(q) for q in FARBEN[macht]]; C = np.tile(f[0], (len(P), 1)); H = np.tile(TON[ge], (len(P), 1)); T = m['T'][(m['nur'][m['T'][:, 0]] < 0) | (m['nur'][m['T'][:, 0]] == ge)]
        for n, a, b, *_ in m['B']:
            if n == 'kopf': U[a:b, 0] += ge * KOPF_DX / ATLAS[0]; H[a:b] = 1
            if n == 'hut': C[a:b] = f[2]
        d.update({f'P{i}': P, f'N{i}': N, f'U{i}': U, f'T{i}': T, f'C{i}': C, f'K{i}': H, f'H{i}': np.stack([f[1], f[3]])}); print(typ, hut, len(T), 'Dreiecke', len(P), 'Ecken')
    d['n'] = len(liste); np.savez(WERK + 'schau.npz', **d)
    r = subprocess.run(['node', ROOT + 'qa_tmp/600_aaa_masterwork/qa/leise.mjs', 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe', '--background', '--factory-startup', '-t', '6', '--python', HERE + '/schau_blender.py', '--', WERK + 'schau.npz', WERK + ziel, str(w), str(h), *map(str, kam)], capture_output=True, text=True, cwd=ROOT); e = [l for l in (r.stdout + r.stderr).splitlines() if 'Error' in l or 'line ' in l]; print('\n'.join(e[:12]))


def pose(n, t): d, Q, H = clip(n); i = int(t * FPS) % len(Q); return welt(Q[i], H[i])
if __name__ == '__main__':
    zeige([('schwert', 'dreispitz', 'england', W0, 0, 0, 0, 0, 0), ('schwert', 'kapitaen', 'marine', pose('08_combat_idle_1h', 0), 1.3, 0, 1, 0, 0), ('schwert', 'zweispitz', 'frankreich', pose('10_attack_1h_a', .5), 2.6, 0, 2, 0, .5), ('schwert', 'helm', 'deutschland', pose('03_jog', .2), 3.8, 0, 3, 0, 0)], 'schau1.jpg', 1900, 900, 6, .95, 8, 5.4, 1.7)
