# 4.9.6d – echte CC0-Oberflächen von Poly Haven für den Hafen (Steg, Pflaster, Mauern, Putz, Dächer, Fachwerk)
#   python -I scripts/textures/build_harbor_textures.py <roh-ordner> <ziel-ordner>
# Lädt je Satz die 2K-JPGs (Farbe, OpenGL-Normale, AO/Rauheit/Metall, Höhe) über die öffentliche API (api.polyhaven.com, CC0) und schreibt
# kompakte WebP-Dateien:
#   UV-Sätze (Steg, Pflaster: Netze mit Texturkoordinaten): <satz>_c (Farbe), <satz>_n (Normale), <satz>_m (R = AO, G = Rauheit), 1K-Fassungen _1k
#   Projektions-Sätze (Bauten ohne UV, Projektion im Shader): <satz>_c (Farbe) und <satz>_m (R = 1, G = Rauheit, B = Höhe fürs Relief)
# Farbe: in linearem Licht auf eine mittlere Helligkeit gebracht, bei der kaum ein Lichtpunkt abgeschnitten wird (der Shader gleicht mit
# `gain` aus, die Materialfarbe tönt), teils entsättigt, damit die Farbwelt der Bauten (Putzfarben, Dachpaletten) erhalten bleibt.
# Rauheit bleibt absolut (4.9.6c-3: trockener Stein und Holz matt).
import json, os, sys, urllib.request
import numpy as np
from PIL import Image

RAW, OUT = sys.argv[1], sys.argv[2]
os.makedirs(RAW, exist_ok=True)
os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'sturmkrone-asset-fetch/1.0'}

# Satz: Poly-Haven-Kennung, Kantenlänge der Farbe (px), Entsättigung (0 … 1), UV-Satz (mit Normalkarte) oder Projektion (Höhe im Alpha)
SETS = {
    'planken':  ('weathered_brown_planks', 2048, 0.25, True),
    'pflaster': ('cobblestone_floor_04',   2048, 0.35, True),
    'stein':    ('castle_wall_slates',     2048, 0.45, False),
    'putz':     ('painted_plaster_wall',   1024, 0.85, False),
    'ziegel':   ('clay_roof_tiles_02',     1024, 0.6, False),
    'schiefer': ('roof_slates_02',         1024, 0.6, False),
    'balken':   ('rough_wood',             1024, 0.35, False),
    # 4.9.6e: Korallenkalk der Stützmauern, Bastion und Kathedrale; Terrakotta-Fliesen für Taverne, Kathedrale und Arkaden
    'koralle':  ('coral_fort_wall_01',     2048, 0.3, False),
    'terrakotta': ('terracotta_floor_tiles', 1024, 0.15, False),
}
M_PX = 1024   # AO/Rauheit/Höhe reichen in 1K (2,4 mm je Bildpunkt beim Mauerstein)
MAPS = {'diff': 'Diffuse', 'nor': 'nor_gl', 'arm': 'arm', 'disp': 'Displacement'}


def get(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r, open(path, 'wb') as f:
        f.write(r.read())


def srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def load(path, size, mode='RGB'):
    im = Image.open(path).convert(mode)
    if im.size != (size, size):
        im = im.resize((size, size), Image.LANCZOS)
    return np.asarray(im).astype(np.float32) / 255.0


def save(arr, path, alpha=False, q=88):
    a = np.clip(arr * 255 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(a, 'RGBA' if alpha else 'RGB').save(path, 'WEBP', quality=q, method=6, alpha_quality=95)


info = {}
for f in os.listdir(OUT):
    if f.endswith('.webp'):
        os.remove(os.path.join(OUT, f))
LUM = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
for key, (ph, size, desat, uv) in SETS.items():
    d = os.path.join(RAW, key)
    os.makedirs(d, exist_ok=True)
    files = json.load(urllib.request.urlopen(urllib.request.Request(f'https://api.polyhaven.com/files/{ph}', headers=UA), timeout=60))
    meta = json.load(urllib.request.urlopen(urllib.request.Request(f'https://api.polyhaven.com/info/{ph}', headers=UA), timeout=60))
    for k, name in MAPS.items():
        get(files[name]['2k']['jpg']['url'], os.path.join(d, f'{k}.jpg'))
    # Verdeckung (AO) steckt in der Farbe (Fugen bleiben auch im Sonnenlicht dunkel und springen nicht mit der Entfernung): Projektions-Sätze
    # ganz (Kanal R = 1), UV-Sätze zur Hälfte (der Rest wirkt über aoMap auf das Umgebungslicht)
    ao_k = 0.45 if uv else 0.7
    def albedo(sz):
        c = srgb_to_lin(load(os.path.join(d, 'diff.jpg'), sz))
        ao = load(os.path.join(d, 'arm.jpg'), sz)[..., 0]
        lum = c @ LUM
        return (c * (1 - desat) + lum[..., None] * desat) * (1 - ao_k + ao_k * ao)[..., None]
    # Helligkeits-Eichung einmal auf 1K: Mittel → t, so dass 99,7 % der Kanalwerte unter 0,95 bleiben (höchstens 0,5)
    c1 = albedo(1024)
    mean = float((c1 @ LUM).mean())
    ratio = float(np.percentile(c1.max(axis=2), 99.7)) / max(mean, 1e-4)
    t = min(0.5, 0.95 / ratio)
    for sz, suf in ((size, ''), (1024, '_1k')):
        if suf and (sz == size or not uv):
            continue
        c = albedo(sz) * (t / max(mean, 1e-4))
        save(lin_to_srgb(c), os.path.join(OUT, f'{key}_c{suf}.webp'), q=86)
        if uv:
            save(load(os.path.join(d, 'nor.jpg'), sz), os.path.join(OUT, f'{key}_n{suf}.webp'), q=86)
        if not suf:
            clip = float((lin_to_srgb(c) >= 0.999).mean())
    arm = load(os.path.join(d, 'arm.jpg'), M_PX)
    if uv:
        save(np.dstack([arm[..., 0], arm[..., 1], np.zeros_like(arm[..., 0])]), os.path.join(OUT, f'{key}_m.webp'), q=88)
    else:
        hgt = load(os.path.join(d, 'disp.jpg'), M_PX, 'L')
        # ohne Alpha: Browser entpremultiplizieren Bilder mit Alpha beim Hochladen (an tiefen Stellen mit Höhe ≈ 0 wäre die Rauheit verloren)
        save(np.dstack([np.ones_like(hgt), arm[..., 1], hgt]), os.path.join(OUT, f'{key}_m.webp'), q=88)
    info[key] = dict(ph=ph, name=meta.get('name'), size_m=round(meta['dimensions'][0] / 1000, 3), px=size, uv=uv, desat=desat,
                     gain=round(1 / t, 3), clipped=round(clip, 5), rough_mean=round(float(arm[..., 1].mean()), 3),
                     ao_mean=round(float(arm[..., 0].mean()), 3), license='CC0 (Poly Haven)')
    print(key, info[key], flush=True)
json.dump(info, open(os.path.join(RAW, 'sets.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
# Vertrag mit dem Spiel (`world/harbor496d.ts`): Kantenlänge, Verstärkung und Rauheits-Mittel je Satz
json.dump({k: dict(size=v['size_m'], gain=v['gain'], rough=v['rough_mean'], uv=v['uv'], src=f"polyhaven.com/a/{v['ph']}", license='CC0')
           for k, v in info.items()}, open(os.path.join(OUT, 'sets.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
tot = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
print('gesamt', round(tot / 1024), 'KB')
