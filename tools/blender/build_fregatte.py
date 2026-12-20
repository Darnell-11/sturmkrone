# 4.9.8c-2: Gold-Master-Fregatte (38 m) – Bau in Blender 5.3, Kontrollbilder, Export.
# Aufruf (headless):
#   blender --background --factory-startup --python tools/blender/headless.py -- build_fregatte.py
# Umgebung:
#   SK_LAYOUT   Bauplan-JSON (Standard tools/blender/fregatte_layout.json, aus tools/ships/export_gm_layout.mjs)
#   SK_RENDER=1 Kontrollbilder rendern (Cycles), SK_VIEWS=bug,heck,breitseite,deck,kajuete,unterdeck (Teilmenge)
#   SK_PASS     Kennung im Dateinamen (Durchgang), SK_SAMPLES (96), SK_RES (1920x1080), SK_PREVIEW_DIR (qa_tmp/498c2_blender_preview)
#   SK_SAVE=1   .blend neben die Bilder legen
#   SK_MOUNTS_ONLY=1  nur die Befestigungspunkte schreiben (src/data/gm/<klasse>_mounts.json) und beenden (4.9.8c-4)
# Teile: gmlib.py (Netzbau), gmship_hull.py (Rumpf), gmship_decks.py (Decks, Kajüte, Heck, Unterdeck), gmship_fit.py (Beschläge, Takelage-Vorschau).
import os, sys, math, json, time
import bpy

T0 = time.time()
for _n in ('gmlib.py', 'gmship_hull.py', 'gmship_decks.py', 'gmship_fit.py', 'gmship_damage.py', 'gmship_export.py', 'gmship_evo.py', 'gmship_rig.py', 'gmship_soul.py', 'gmship_love.py'):
    exec(compile(open(os.path.join(HERE, _n), encoding='utf-8').read(), _n, 'exec'))

LAYOUT = os.environ.get('SK_LAYOUT') or os.path.join(HERE, 'fregatte_layout.json')
gm_init(LAYOUT)
PREVIEW = os.environ.get('SK_PREVIEW_DIR') or os.path.join(GM_ROOT, 'qa_tmp', '498c2_blender_preview')
PASS = os.environ.get('SK_PASS', '1')

def log(*a):
    print('[gm %5.1fs]' % (time.time() - T0), *a, flush=True)

MOUNTS_JSON = os.path.join(GM_ROOT, 'src', 'data', 'gm', '%s_mounts.json' % LY['id'])
if os.environ.get('SK_MOUNTS_ONLY') == '1':
    _m = write_mounts(MOUNTS_JSON)
    log(json.dumps(_m)[:1600])
    sys.exit(0)

# ---------------------------------------------------------------- Selbsttest Umlaufsinn
def _selftest():
    out = []
    for build in (lambda m: beam(m, V(0, 0, 0), V(0.3, 0.2, 1), 0.2, 0.3),
                  lambda m: box(m, V(1, 2, 3), 0.2, 0.3, 0.4),
                  lambda m: tube(m, [V(0, 0, 0), V(0, 0.5, 0.2), V(0, 1, 0)], 0.1, 8, caps=True),
                  lambda m: lathe(m, [(0.0, 0.0), (0.2, 0.0), (0.2, 1.0), (0.0, 1.0)], 10, M_at(V(0, 0, 0)))):
        m = MB('t'); build(m); out.append(round(m.volume(), 5))
    log('Selbsttest Volumen (alle > 0):', out)
    if min(out) <= 0: raise SystemExit('Umlaufsinn falsch: ' + str(out))
_selftest()

# ---------------------------------------------------------------- Materialien (Vorschau = Cycles; Export nutzt dieselben Kanäle)
def _cs(name):
    items = [i.identifier for i in bpy.types.ColorManagedInputColorspaceSettings.bl_rna.properties['name'].enum_items]
    for want in ([name] + (['Non-Color', 'Generic Data', 'Raw', 'Linear'] if name != 'sRGB' else ['sRGB', 'sRGB 2.2'])):
        if want in items: return want
    return items[0]

def _img(fn, cs):
    im = bpy.data.images.load(os.path.join(GM_TRIM, fn), check_existing=True)
    im.colorspace_settings.name = _cs(cs)
    return im

ALB = _img('gm_trim_albedo.png', 'sRGB'); ORM = _img('gm_trim_orm.png', 'Non-Color'); NRM = _img('gm_trim_normal.png', 'Non-Color')

def _bsdf(m):
    m.use_nodes = True
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')

def _inp(node, *names):
    for n in names:
        if n in node.inputs: return node.inputs[n]
    raise KeyError(names)

def trim_material(name, metal=None, rough=None, rough_k=1.0, nstr=1.0):
    m = bpy.data.materials.new('gm_' + name)
    b = _bsdf(m); nt = m.node_tree; N = nt.nodes; Lk = nt.links
    ta = N.new('ShaderNodeTexImage'); ta.image = ALB
    to = N.new('ShaderNodeTexImage'); to.image = ORM
    tn = N.new('ShaderNodeTexImage'); tn.image = NRM
    at = N.new('ShaderNodeAttribute'); at.attribute_name = 'pc'
    mul = N.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'
    Lk.new(ta.outputs['Color'], mul.inputs[0]); Lk.new(at.outputs['Color'], mul.inputs[1])
    Lk.new(mul.outputs[0], _inp(b, 'Base Color'))
    sep = N.new('ShaderNodeSeparateColor'); Lk.new(to.outputs['Color'], sep.inputs[0])
    if rough is None:
        rm = N.new('ShaderNodeMath'); rm.operation = 'MULTIPLY'; rm.inputs[1].default_value = rough_k; rm.use_clamp = True
        Lk.new(sep.outputs[1], rm.inputs[0]); Lk.new(rm.outputs[0], _inp(b, 'Roughness'))
    else:
        _inp(b, 'Roughness').default_value = rough
    if metal is None: Lk.new(sep.outputs[2], _inp(b, 'Metallic'))
    else: _inp(b, 'Metallic').default_value = metal
    nm = N.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nstr
    Lk.new(tn.outputs['Color'], nm.inputs['Color']); Lk.new(nm.outputs['Normal'], _inp(b, 'Normal'))
    return m

MAT = {
    'wood': trim_material('wood', metal=0.0, rough_k=1.0),
    'deck': trim_material('deck', metal=0.0, rough_k=1.05),
    'iron': trim_material('iron', rough_k=0.9),
    'gold': trim_material('gold', metal=1.0, rough=0.34, nstr=0.6),
}

def plain_material(name, base, rough=0.6, metal=0.0, emit=None, emit_k=0.0):
    m = bpy.data.materials.new('gm_' + name); b = _bsdf(m)
    _inp(b, 'Base Color').default_value = (*base, 1); _inp(b, 'Roughness').default_value = rough; _inp(b, 'Metallic').default_value = metal
    if emit:
        _inp(b, 'Emission Color', 'Emission').default_value = (*emit, 1); _inp(b, 'Emission Strength').default_value = emit_k
    return m

def glass_material():
    m = bpy.data.materials.new('gm_glass'); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; Lk = nt.links
    for n in list(N):
        if n.type != 'OUTPUT_MATERIAL': N.remove(n)
    out = next(n for n in N if n.type == 'OUTPUT_MATERIAL')
    tr = N.new('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value = (0.78, 0.86, 0.84, 1)
    gl = N.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = 0.04
    fr = N.new('ShaderNodeFresnel'); fr.inputs['IOR'].default_value = 1.5
    mx = N.new('ShaderNodeMixShader')
    Lk.new(fr.outputs[0], mx.inputs[0]); Lk.new(tr.outputs[0], mx.inputs[1]); Lk.new(gl.outputs[0], mx.inputs[2])
    Lk.new(mx.outputs[0], out.inputs['Surface'])
    return m

def sail_material():
    m = bpy.data.materials.new('gm_sail'); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; Lk = nt.links
    b = next(n for n in N if n.type == 'BSDF_PRINCIPLED'); out = next(n for n in N if n.type == 'OUTPUT_MATERIAL')
    _inp(b, 'Base Color').default_value = (0.78, 0.71, 0.56, 1); _inp(b, 'Roughness').default_value = 0.9
    tl = N.new('ShaderNodeBsdfTranslucent'); tl.inputs[0].default_value = (0.7, 0.6, 0.42, 1)
    mx = N.new('ShaderNodeMixShader'); mx.inputs[0].default_value = 0.28
    Lk.new(b.outputs[0], mx.inputs[1]); Lk.new(tl.outputs[0], mx.inputs[2]); Lk.new(mx.outputs[0], out.inputs['Surface'])
    return m

MAT['glass'] = glass_material()
MAT['sail'] = sail_material()

# ---------------------------------------------------------------- Anstrich-Zonen (Vorschau-Farbe = Zone × Verwitterung)
TINT = {
    Z_WOOD: (1.0, 0.92, 0.8), Z_HULL: (0.55, 0.42, 0.32), Z_BLACK: (0.14, 0.13, 0.12), Z_OCHRE: (2.25, 1.42, 0.42),
    Z_UPPER: (0.42, 0.31, 0.23), Z_GOLD: (3.2, 2.4, 0.9), Z_COPPER: (2.0, 1.1, 0.7), Z_IRON: (0.45, 0.45, 0.47),
    Z_RED: (1.55, 0.38, 0.27), Z_VARNISH: (1.05, 0.68, 0.45), Z_ROPE: (1.0, 0.92, 0.75), Z_TEX: (2.4, 2.4, 2.4),
    Z_CREAM: (2.9, 2.65, 2.1), Z_TAR: (0.22, 0.19, 0.17), Z_BLUE: (0.5, 0.85, 2.2), Z_DECK: (1.35, 1.3, 1.22),
}
OUTSIDE = (Z_HULL, Z_COPPER, Z_OCHRE, Z_BLACK, Z_UPPER, Z_TAR)

def weather(zone, x, y, z, inside):
    """einfache Verwitterung für die Vorschau: Wasserlinie (Teer/Algen), Bleiche oben, dunkles Innenholz"""
    r = g = b = 1.0
    if not inside and zone in OUTSIDE and y < 0.9:
        k = smooth(0.9, -0.1, y)
        r, g, b = lerp(1, 0.55, k), lerp(1, 0.6, k), lerp(1, 0.5, k)
        if zone == Z_COPPER:
            v = smooth(0.25, -0.6, y)
            r, g, b = r * lerp(1, 0.55, v), g * lerp(1, 1.2, v), b * lerp(1, 1.25, v)
    if inside and y < D - 0.05 and zone in (Z_WOOD, Z_DECK):
        r, g, b = 0.72, 0.68, 0.62
    return r, g, b

def paint(ob, mb, inside=False):
    me = ob.data
    ca = me.color_attributes.new('pc', 'FLOAT_COLOR', 'CORNER')
    vals = []
    for idx, _u, _m, zone in mb.F:
        t = TINT[zone]
        for vi in idx:
            x, y, z = mb.Vs[vi]
            w = weather(zone, x, y, z, inside)
            vals.extend((t[0] * w[0], t[1] * w[1], t[2] * w[2], 1.0))
    ca.data.foreach_set('color', vals)

# ---------------------------------------------------------------- Sammlungen
SC = bpy.context.scene
def coll(name):
    c = bpy.data.collections.new(name); SC.collection.children.link(c); return c
CLS = LY['id']
C_SHIP = coll(CLS); C_FIT = coll(CLS + '_fit'); C_RIG = coll('vorschau_takelage'); C_PROPS = coll('vorschau_props'); C_ENV = coll('vorschau_umgebung')

def finish(mb, c, inside=False, weld=None):
    if weld: mb.weld(weld)
    ob = mb.build(c, MAT)
    paint(ob, mb, inside)
    log('  %-14s %6d Dreiecke' % (mb.name, mb.tris()))
    return ob

def mirrored(mb, name):
    m = MB(name); m.Vs = [(-x, y, z) for x, y, z in mb.Vs]
    m.F = [(tuple(i[::-1]), tuple(u[::-1]), mt, zn) for i, u, mt, zn in mb.F]
    return m

# ---------------------------------------------------------------- Bau
_TR = {}
def T(mb, label):
    n = mb.tris(); prev = _TR.get(id(mb), 0); _TR[id(mb)] = n
    if os.environ.get('SK_TRIS'): log('    %-24s %6d' % (label, n - prev))

log('Rumpf')
hull = MB('rumpf')
cols = build_hull_skin(hull); T(hull, 'build_hull_skin')
LOW_COL = cols[0]          # 4.9.8c-5: Spalte des unteren Spiegels (untere Heckgalerie, Stufe-5-Gold)
build_transom_low(hull, cols[0]); T(hull, 'build_transom_low')
log('  T-Stöße Rumpf:', hull.fix_t(0))
hull.mirror_x(0)
upper = MB('schanzkleid')
ucols = upper_columns()
holes = holes_list()
Bb, Hs, u_at = build_upper(upper, ucols, holes); T(upper, 'build_upper')
log('  T-Stöße Schanzkleid:', upper.fix_t(0))
gate = [ho for ho in holes if ho.kind == 'gate'][0]
GAPS = [(gate.ta, gate.tb)]
moulding(upper, ucols, Bb, Hs, lambda t, b, h: b.y + h - CAP_H, Z_GOLD, r=0.026, gaps=GAPS); T(upper, 'moulding13')
moulding(upper, ucols, Bb, Hs, lambda t, b, h: b.y + HO_BAND, Z_BLACK, r=0.022, mat='wood', gaps=GAPS); T(upper, 'moulding14')
moulding(upper, ucols, Bb, Hs, lambda t, b, h: QTOPY + 0.02 if t * HL < QZ1 - 0.2 else None, Z_GOLD, r=0.03, gaps=GAPS); T(upper, 'moulding15')
moulding(upper, ucols, Bb, Hs, lambda t, b, h: FTOPY + 0.02 if t * HL > FZ0 + 0.2 else None, Z_GOLD, r=0.03, gaps=GAPS); T(upper, 'moulding16')
deadeyes = build_channels(upper, ucols, Bb, Hs); T(upper, 'build_channels')
upper.mirror_x(0)
keel = MB('kiel')
build_keel_stem(keel); T(keel, 'build_keel_stem')
build_rudder(keel); T(keel, 'build_rudder')
# 4.9.8c-5: geschlossene Deckel der unteren Batterie (Linienschiff, Leviathan)
_lb = MB('unterbatterie'); build_lower_ports(_lb); _lb.mirror_x(0); keel.extend(_lb); T(keel, 'build_lower_ports')

log('Decks')
decks = MB('decks')
build_main_deck(decks); T(decks, 'build_main_deck')
build_quarterdeck(decks); T(decks, 'build_quarterdeck')
build_forecastle(decks); T(decks, 'build_forecastle')
build_stairs(decks); T(decks, 'build_stairs')
build_breast_rails(decks); T(decks, 'build_breast_rails')
build_hatch_and_grating(decks); T(decks, 'build_hatch_and_grating')
build_centre(decks); T(decks, 'build_centre')
build_cargo(decks); T(decks, 'build_cargo')                 # 4.9.8c-9: Fass- und Kistenbündel unter Netzen               # 4.9.8c-9: erhöhte Hauptluke + Barkasse/Spieren (gmship_soul.py)
build_cabin_front(decks); T(decks, 'build_cabin_front')
build_cabin_panelling(decks); T(decks, 'build_cabin_panelling')
# 4.9.8c-10: Liebe im Detail (gmship_love.py): Kajütenfront, Stirnwand der Back, Innenseite des Schanzkleids
build_cabin_front_love(decks); T(decks, 'build_cabin_front_love')
build_fore_wall_love(decks); T(decks, 'build_fore_wall_love')
build_bulwark_love(decks); T(decks, 'build_bulwark_love')
glass = MB('glas')
lamp_pts = []
stern = MB('heck')
build_stern(stern, glass, lamp_pts); T(stern, 'build_stern')
build_transom_panels(stern); T(stern, 'build_transom_panels')
build_lower_gallery(stern, glass, cols[0]); T(stern, 'build_lower_gallery')
build_crown(stern); T(stern, 'build_crown')
# 4.9.8c-9: Kastell-Fassade (Steuerbord gebaut, gespiegelt) und Klüsen/Kabel am Vorschiff
_fa, _fg = MB('fassade'), MB('fassade_glas')
build_castle_facade(_fa, _fg); _fa.mirror_x(0); _fg.mirror_x(0)
stern.extend(_fa); glass.extend(_fg); T(stern, 'build_castle_facade')
qg, qgl = MB('qg'), MB('qgl')
build_quarter_gallery(qg, qgl); T(qg, 'build_quarter_gallery')
qg.mirror_x(0); qgl.mirror_x(0)
stern.extend(qg); glass.extend(qgl)
lower = MB('unterdeck')
build_lower_deck(lower); T(lower, 'build_lower_deck')
build_crate(lower); T(lower, 'build_crate')

# 4.9.8c-4: Halter (Heck-Sockel, Bug-Pfosten, Steuer-Podest, Kajüten-Haken, Flaggenstock-Schuh) und Ausbau-Teile der Rumpf-Stufen
mounts = MB('halter')
build_mounts(mounts); T(mounts, 'build_mounts')
EVO = {}
# 4.9.8c-6: Voluten-Schnecken (dunkel am Galionsknie, Gold auf Stufe 5) als eigene Knoten – das Spiel blendet sie mit Galionsfigur aus
VOLUTE_GOLD_MB = MB('evo_gold_volute')
VOLUTE_MB = MB('volute')
BOBSTAY_MB = MB('wasserstag')                 # 4.9.8c-7: Wasserstage, Stampfstock, Stampfstag, Backstage (ohne Galionsfigur)
for _name, _fn in (('evo_patch', build_evo_patch), ('evo_knees', build_evo_knees), ('evo_frames', build_evo_frames),
                   ('evo_armor', build_evo_armor), ('evo_gold', build_evo_gold)):
    _mb = MB(_name); _fn(_mb)
    if _name != 'evo_knees': _mb.mirror_x(0)
    if _name == 'evo_gold': build_evo_gold_center(_mb)
    EVO[_name] = _mb
    log('  %-12s %6d Dreiecke' % (_name, _mb.tris()))
EVO['evo_gold_volute'] = VOLUTE_GOLD_MB
# 4.9.8c-7: dreistufige Masten (gmship_rig.py); Gold an Mars-Reling und Mastbändern gehört zu evo_gold, die Kronen sind eigene Knoten
log('Masten')
RIG_MB = build_masts(EVO['evo_gold'])
for _k in [k for k in RIG_MB if k.startswith('evo_gold_krone')]: EVO[_k] = RIG_MB.pop(_k)

log('Beschläge')
fit = MB('beschlaege')
iron = MB('eisen')
build_bow(fit); T(fit, 'build_bow')
build_hawse(fit); T(fit, 'build_hawse')
build_deck_fittings(fit, iron); T(fit, 'build_deck_fittings')
iron.mirror_x(0)
# 4.9.8c-3: Lenzpumpe (nach dem Spiegeln); 4.9.8c-5: 0 – 2 Pumpen je Klasse, die zweite auf Backbord (gespiegelt)
for _P in LY['damage']['pumps']:
    _pm, _pi = MB('pumpe'), MB('pumpe_eisen')
    build_pump(_pm, _pi, pump_starboard(_P))
    if _P['base'][0] < 0: _pm, _pi = mirrored(_pm, 'pumpe'), mirrored(_pi, 'pumpe_eisen')
    fit.extend(_pm); iron.extend(_pi)
T(fit, 'build_pump')
nodes = []
lids, steps = build_lids_and_gates(nodes, holes, ucols, Bb, Hs)
steps.mirror_x(0)

# Dach der Kajüte (Achterdeck über den Kajütenwänden) als eigener Teil: das Spiel blendet ihn beim Betreten aus
roof = MB('dach')
for _mb in (decks, fit, iron, mounts):
    roof.extend(mb_take(_mb, roof_pred, 'dach_teil'))
log('  Dach (über der Kajüte): %d Dreiecke' % roof.tris())

ob_hull = finish(hull, C_SHIP, weld=1e-5)
ob_upper = finish(upper, C_SHIP)
ob_keel = finish(keel, C_SHIP)
ob_decks = finish(decks, C_SHIP)
ob_stern = finish(stern, C_SHIP)
ob_lower = finish(lower, C_SHIP, inside=True)
ob_fit = finish(fit, C_SHIP)
ob_iron = finish(iron, C_SHIP)
ob_steps = finish(steps, C_SHIP)
ob_roof = finish(roof, C_SHIP)
ob_mounts = finish(mounts, C_SHIP)
ob_volute = finish(VOLUTE_MB, C_SHIP)
ob_bobstay = finish(BOBSTAY_MB, C_SHIP)
ob_evo = {k: finish(v, C_FIT) for k, v in EVO.items()}
ob_rig = {k: finish(v, C_FIT) for k, v in RIG_MB.items()}
for k, o in ob_rig.items(): o.name = k
for k, o in ob_evo.items(): o.name = k
# 4.9.8c-5: Vorschau einer Rumpf-Stufe (SK_EVO=1 … 5, Standard 3): nur die Ausbau-Teile dieser Stufe sind im Bild
_EVO_RANGE = {'evo_patch': (1, 1), 'evo_knees': (3, 5), 'evo_frames': (3, 5), 'evo_armor': (4, 5), 'evo_gold': (5, 5), 'evo_gold_volute': (5, 5)}
_stage = int(os.environ.get('SK_EVO', '3'))
_royal = _stage >= 4                            # Vorschau: Royals ab Stufe 4 (im Spiel nach der Segel-Stufe)
for k, o in (ob_evo.items() if os.environ.get("SK_EXPORT") != "1" else ()):
    rng = _EVO_RANGE.get(k, (5, 5))
    o.hide_render = not (rng[0] <= _stage <= rng[1]) or (k.startswith('evo_gold_krone') and k.endswith('r') != _royal)
for k, o in (ob_rig.items() if os.environ.get("SK_EXPORT") != "1" else ()):
    o.hide_render = '_fern_' in k or (k.endswith('_royal') and not _royal) or (k.endswith('_topp') and _royal)
ob_glass = glass.build(C_SHIP, MAT)
log('  %-14s %6d Dreiecke' % ('glas', glass.tris()))

# Pfortendeckel und Fallreep-Pforten als eigene Knoten (Ursprung im Scharnier)
OPEN_ANGLE = math.radians(96)
def node_obj(mb, name, origin, rot_z, c):
    ob = mb.build(c, MAT); paint(ob, mb); ob.name = name
    ob.location = (origin.x, -origin.z, origin.y); ob.rotation_euler = (0, -rot_z, 0)
    return ob
lid_objs = []
for (name, mb, hinge), info in zip([n for n in nodes if n[0].startswith('lid')], lids):
    port = LY['ports'][info['i']]
    open_ = port.get('gun', -1) >= 0
    lid_objs.append(node_obj(mb, 'lidR_%d' % info['i'], hinge, OPEN_ANGLE if open_ else 0.0, C_FIT))
    lid_objs.append(node_obj(mirrored(mb, 'lidL_%d' % info['i']), 'lidL_%d' % info['i'], V(-hinge.x, hinge.y, hinge.z), 0.0, C_FIT))
for name, mb, org in [n for n in nodes if n[0].startswith('gate')]:
    node_obj(mb, 'gate_R', org, 0.0, C_FIT)
    node_obj(mirrored(mb, 'gate_L'), 'gate_L', V(-org.x, org.y, org.z), 0.0, C_FIT)

# 4.9.8c-3: Pumpenschwengel (Ursprung im Drehpunkt) und Werkzeug für die Hand (zum Backen 40 m über dem Deck, das Spiel setzt es in die Hand)
lev_mb = MB('pumpe_hebel')
for _i, _P in enumerate(LY['damage']['pumps']):
    lev_mb, lev_org = build_pump_lever(_P)
    node_obj(lev_mb, 'pumpe_hebel' + ('' if _i == 0 else str(_i + 1)), lev_org, 0.0, C_FIT)
tool_h, tool_e = build_tools()
node_obj(tool_h, 'werkzeug_hammer', V(0, 40, 0), 0.0, C_FIT)
node_obj(tool_e, 'werkzeug_eimer', V(1.5, 40, 0), 0.0, C_FIT)
log('  Pumpe/Kiste/Werkzeug: Schwengel %d, Hammer %d, Eimer %d Dreiecke' % (lev_mb.tris(), tool_h.tris(), tool_e.tris()))

rig_tris = sum(mb.tris() for k, mb in RIG_MB.items() if '_fern_' not in k and not k.endswith('_topp'))
log('Masten (Sicht, mit Royals): %d Dreiecke' % rig_tris)
vis_tris = sum(m.tris() for m in (hull, upper, keel, decks, stern, lower, fit, iron, steps, glass, roof, mounts)) + sum(n[1].tris() for n in nodes) * 2 + rig_tris
log('Sichtmodell gesamt: %d Dreiecke (Ziel 55–75k inkl. Innenraum)' % vis_tris)

# ---------------------------------------------------------------- Vorschau: Takelage, Props, Licht, Wasser
rig = MB('takelage'); sails = MB('segel')
build_rig_preview(rig, sails, deadeyes)
finish(rig, C_RIG); sails.build(C_RIG, MAT)

ROLE_HEX = {'wood': '#8A5A30', 'darkwood': '#4A2E1A', 'brass': '#D9B24C', 'iron': '#3A3C40', 'paper': '#E8DCB8', 'cloth': '#7A1F1A',
            'bedding': '#DCD4BC', 'leather': '#4A2E1C', 'book1': '#7A1A1A', 'book2': '#245234', 'book3': '#5A3A20', 'book4': '#28407A',
            'globe': '#3A7390', 'rug': '#7A1F1A', 'rugtrim': '#C9A24E', 'velvet': '#6A1424', 'paint1': '#2F6A86', 'paint2': '#D6A868',
            'steel': '#C4CAD2', 'glass': '#8FB8C6', 'bronze': '#8C6A3A', 'dark': '#2A2622', 'ember': '#FF7A2A', 'gold': '#D9B24C'}
def _lin(hexs):
    c = [int(hexs[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)

PROTO = {}
def proto(path, key, target=None):
    """GLB laden, zu einem Objekt verschmelzen (ohne Szene), Rollen-Farben setzen; target = (Achse, Länge) skaliert auf Maß"""
    if key in PROTO: return PROTO[key]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1: bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    for o in new:
        if o != ob and o.name in bpy.data.objects: bpy.data.objects.remove(o, do_unlink=True)
    for c in list(ob.users_collection): c.objects.unlink(ob)
    for slot in ob.material_slots:
        m = slot.material
        if not m or not m.use_nodes: continue
        if any(n.type == 'TEX_IMAGE' for n in m.node_tree.nodes): continue
        role = m.name.split('.')[0]
        if role in ROLE_HEX:
            b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if b:
                _inp(b, 'Base Color').default_value = (*_lin(ROLE_HEX[role]), 1)
                if role in ('brass', 'gold', 'bronze', 'steel'): _inp(b, 'Metallic').default_value = 1.0; _inp(b, 'Roughness').default_value = 0.35
                if role == 'ember': _inp(b, 'Emission Color', 'Emission').default_value = (1, 0.45, 0.15, 1); _inp(b, 'Emission Strength').default_value = 8
    PROTO[key] = ob
    return ob

def place(key, path, x, y, z, yaw=0.0, s=1.0, c=None, rot=None):
    p = proto(path, key)
    ob = bpy.data.objects.new(key, p.data)
    ob.location = (x, -z, y)
    ob.rotation_euler = rot if rot is not None else (0, 0, yaw)
    ob.scale = (s, s, s)
    (c or C_PROPS).objects.link(ob)
    return ob

def bbox_of(ob):
    vs = [v.co for v in ob.data.vertices]
    lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    return lo, hi

SHIPS = os.path.join(GM_ROOT, 'public', 'models', 'ships'); WORLD = os.path.join(GM_ROOT, 'public', 'models', 'world')
POOL = os.path.join(GM_ROOT, 'qa_tmp', 'meshy_pool')
def kj(n): return os.path.join(SHIPS, 'kajuete_%s.glb' % n)

def furnish_koje():
    """4.9.8c-5: kleine Kajüte (R < 8 m) wie der Koje-Zweig in shipBuilder.ts: Teppich, Schreibtisch, Stuhl, Koje, Truhe, Regal, Kartentisch"""
    zA, zB = CAB_A, CAB_B; R = zB - zA; zm = (zA + zB) / 2; wAt = cab_x
    k = min(1.12, max(0.7, R / 7.5))
    def furn(n, x, z, yaw, s): return place(n, kj(n), x, D, z, yaw, s)
    furn('teppich', 0, zm, 0, min(k, max(0.5, (2 * wAt(zm) - 0.5) / 2.6)))
    sd = min(k, (2 * wAt(zA + 0.6) - 0.15) / 1.7); dz = zA + 0.43 * sd + 0.02
    furn('schreibtisch', 0, dz, 0, sd); furn('stuhl', 0, dz + 0.425 * sd + 0.5 * k, math.pi, k)
    sb = min(k, 1.0); bz = zB - 0.3 - 1.02 * sb
    furn('koje', -(wAt(bz) - 0.46 * sb - 0.02), bz, 0, sb)
    st = min(k, 0.95); tz = zB - 0.55 - 0.475 * st
    furn('truhe', wAt(tz) - 0.29 * st - 0.02, tz, -math.pi / 2, st)
    if R >= 5.2: furn('regal', wAt(zA + 1.6) - 0.19 * min(k, 1) - 0.02, zA + 1.6, -math.pi / 2, min(k, 1))
    if R >= 6.6:
        furn('kartentisch', 0.3 * wAt(zm), zm + 0.2, 0, min(k, 1))

def furnish_cabin():
    """Prunkkajüte wie shipBuilder.ts (palatial, R < 9 m): Teppich, Schreibtisch, Fensterbänke, Kartentisch, Regale, Anrichten, Bett, Globus, Ofen, Truhen, Gemälde, Leuchter"""
    zA, zB = CAB_A, CAB_B; R = zB - zA; zm = (zA + zB) / 2; wAt = cab_x; sc = 1.0
    if R < 8: return furnish_koje()
    castleH = QTOPY - 0.1 - D
    def furn(n, x, z, yaw, s, y=0.0): return place(n, kj(n), x, D + y, z, yaw, s)
    furn('teppich', 0, zm + 0.1, 0, min(2.1, (2 * wAt(zm) - 1.6) / 2.6, R * 0.62 / 1.9))
    ds = min(1.3 * sc, (2 * wAt(zA + 0.6) - 2.0) / 1.7); dz = zA + 0.43 * ds + 0.05
    furn('schreibtisch', 0, dz, 0, ds); furn('stuhl', 0, dz + 0.425 * ds + 0.5 * ds * 0.9, math.pi, ds * 0.95)
    bs = sc * 0.95; nb = max(0, int((wAt(zA + 0.3) - 0.85 * ds - 0.15) / (1.4 * bs)))
    for sdn in (-1, 1):
        for i in range(nb): furn('fensterbank', sdn * (0.85 * ds + 0.12 + 0.7 * bs + i * 1.4 * bs), zA + 0.21 * bs + 0.035, 0, bs)
    kt = 1.0
    furn('kartentisch', 0.25 * wAt(zm), zm + 0.2, 0, kt)
    furn('stuhl', 0.25 * wAt(zm) - 0.3 * kt, zm + 0.2 + 0.72 * kt, math.pi, kt * 0.95)
    furn('stuhl', 0.25 * wAt(zm) + 0.3 * kt, zm + 0.2 - 0.72 * kt, 0, kt * 0.95)
    sr = asz = sc * 0.9; zr1 = zA + 0.2 * R + 0.3
    furn('regal', -(wAt(zr1) - 0.19 * sr - 0.02), zr1, math.pi / 2, sr)
    za2 = zm + 0.1 + 0.05 * R
    furn('anrichte', -(wAt(za2) - 0.28 * asz - 0.02), za2, math.pi / 2, asz)
    bb = sc * 0.95; bz = zB - 0.45 - 1.05 * bb
    furn('himmelbett', -(wAt(bz) - 0.75 * bb - 0.04), bz, 0, bb)
    furn('globus', wAt(zA + 1.7) - 0.5, zA + 1.7, 0, min(1.25, sc))
    furn('regal', wAt(zr1) - 0.19 * sr - 0.02, zr1, -math.pi / 2, sr)
    zw = zr1 + 1.3 * sr + 0.2
    furn('waffenwand', wAt(zw) - 0.03, zw, -math.pi / 2, sc, 1.05 * sc)
    furn('anrichte', wAt(za2) - 0.28 * asz - 0.02, za2, -math.pi / 2, asz)
    furn('ofen', wAt(zB - 0.8) - 0.42 * sc, zB - 0.8, 0, sc * 0.95)
    furn('truhe', wAt(zB - 1.9) - 0.31, zB - 1.9, -math.pi / 2, 0.95 * sc)
    zg = zB - 1.9 - 0.5 * sc
    furn('gemaelde', wAt(zg) - 0.03, zg, -math.pi / 2, sc * 0.95, 1.25 * sc)
    fx = wAt(zB) * 0.5 + LY['quarter']['doorHalf'] / 2
    furn('gemaelde', fx, zB - 0.03, math.pi, sc * 0.95, 1.3 * sc)
    cs3 = min(1.6, sc * (0.85 + R / 40))
    furn('kronleuchter', 0, zm + 0.2, 0, cs3, castleH)
    # Truhe aus dem Pool (Meshy, vergoldet) statt der zweiten Holztruhe
    ch = proto(os.path.join(POOL, 'Meshy_AI_Gilded_Treasure_Chest_20261015_texture.glb'), 'truhe_pool')
    lo, hi = bbox_of(ch); size = hi - lo; k = 0.95 / max(size.x, size.y)
    tz = zB - 2.9
    o = place('truhe_pool', '', wAt(tz) - 0.35, D - lo.z * k, tz, -math.pi / 2, k)
    o.location.x -= (lo.x + hi.x) / 2 * k * 0; o.location.y -= 0

def place_props():
    try:
        furnish_cabin()
    except Exception as e:
        log('Kajüte: Möbel fehlgeschlagen:', e)
    # Steuerrad: dünnste Achse = Radachse → längs zum Schiff
    # Steuerrad wie im Spiel (shipBuilder: Nabe 0,88 m über dem Standpunkt, 0,5 m voraus, Maßstab 0,85; Achse längs = Modell-Lage)
    hm = V(*PT['helm'])
    place('steuerrad', os.path.join(SHIPS, 'steuerrad.glb'), 0, hm.y + 0.88, hm.z + 0.5, 0, 0.85)
    # 4.9.8c-5: keine Galionsfigur (der Socket bleibt für erbeutete Figuren frei, Etappe 7)
    # Kanonen an den offenen Pforten (Mündung bei +Z des Modells, 0,7 m vor dem Ursprung)
    for p in LY['ports']:
        if p.get('gun', -1) < 0: continue
        for sd in (1, -1):
            xm = sd * (bw_main(p['z']) - 0.05)
            place('kanone', os.path.join(WORLD, 'kanone.glb'), xm - sd * 0.7, D + 0.57, p['z'], sd * math.pi / 2, 1.0)
    # Laternen an den Lampenpunkten
    for lp in PT['lowerLamps'] + PT['sternLamps'] + [PT['bowLamp']]:
        place('laterne', os.path.join(WORLD, 'laterne.glb'), lp[0], lp[1] - 0.2, lp[2], 0, 0.9)
    # Ladung im Unterdeck
    rnd = random.Random(7)
    lo_y = LY['lower']['floorY']; lz0, lz1 = LY['lower']['z0'] + 0.6, LY['lower']['z1'] - 0.6
    kz = HL / 19
    cr = LY['damage']['crate']['base']
    for z, sd in ((-11.5, 1), (-11.0, -1), (-8.2, 1), (6.8, -1), (7.6, 1), (9.4, -1), (10.3, 1)):
        z *= kz
        if not (lz0 <= z <= lz1) or (sd < 0 and abs(z - cr[2]) < 1.2): continue
        x = sd * (ceil_x(z, lo_y + 0.4) - 0.55)
        place('fass', os.path.join(WORLD, 'fass.glb'), x, lo_y, z, rnd.random() * 6.28, 0.9)
    for z, sd in ((-12.6, -1), (-12.4, 1), (8.4, -1), (-7.2, -1)):
        z *= kz
        if not (lz0 <= z <= lz1) or (sd < 0 and abs(z - cr[2]) < 1.2): continue
        x = sd * (ceil_x(z, lo_y + 0.4) - 0.6)
        place('kiste', os.path.join(WORLD, 'kiste.glb'), x, lo_y, z, rnd.random() * 0.4, 0.85)
    # Fässer an Deck (Kuhl, an der Bordwand zwischen den Pforten)
    for z in cleat_spots()[:4]:
        sd = 1 if int(z * 10) % 2 == 0 else -1
        place('fass', os.path.join(WORLD, 'fass.glb'), sd * (bw_main(z) - 0.5), D, z, rnd.random() * 6.28, 0.85)
    # Anker aus dem Pool am Kranbalken (Steuerbord): längste Achse senkrecht, 2,6 m
    a = proto(os.path.join(POOL, 'Meshy_AI_massive_anchor_boss_3d_20261028_texture.glb'), 'anker_pool')
    lo, hi = bbox_of(a); sz = hi - lo; k = 2.6 / max(sz)
    longest = max(range(3), key=lambda i: sz[i])
    rot = (0, 0, 0) if longest == 2 else ((0, math.pi / 2, 0) if longest == 0 else (math.pi / 2, 0, 0))
    ap = V(*PT['anchor'])
    o = place('anker_pool', '', ap.x + 0.25, ap.y - 0.2, ap.z, rot=rot, s=k)
    c = (lo + hi) / 2 * k
    o.location = (ap.x + 0.25 - c.x * 0, -ap.z, ap.y - 0.2)

def build_env():
    # Wasser
    me = bpy.data.meshes.new('meer'); S = 1500
    me.from_pydata([(-S, -S, 0), (S, -S, 0), (S, S, 0), (-S, S, 0)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new('meer', me); C_ENV.objects.link(ob)
    m = bpy.data.materials.new('gm_meer'); b = _bsdf(m); nt = m.node_tree; N = nt.nodes; Lk = nt.links
    _inp(b, 'Base Color').default_value = (0.006, 0.03, 0.035, 1); _inp(b, 'Roughness').default_value = 0.06
    _inp(b, 'IOR').default_value = 1.33
    tc = N.new('ShaderNodeTexCoord'); wv = N.new('ShaderNodeTexWave'); wv.inputs['Scale'].default_value = 0.035
    wv.inputs['Distortion'].default_value = 6; wv.inputs['Detail'].default_value = 6
    nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.6
    ad = N.new('ShaderNodeMath'); ad.operation = 'ADD'
    Lk.new(tc.outputs['Object'], wv.inputs['Vector']); Lk.new(tc.outputs['Object'], nz.inputs['Vector'])
    Lk.new(wv.outputs['Fac'], ad.inputs[0]); Lk.new(nz.outputs['Fac'], ad.inputs[1])
    bm = N.new('ShaderNodeBump'); bm.inputs['Strength'].default_value = 0.22; bm.inputs['Distance'].default_value = 0.4
    Lk.new(ad.outputs[0], bm.inputs['Height']); Lk.new(bm.outputs['Normal'], _inp(b, 'Normal'))
    me.materials.append(m)
    # Himmel + Sonne
    w = bpy.data.worlds.new('gm_welt'); SC.world = w; w.use_nodes = True
    N = w.node_tree.nodes; Lk = w.node_tree.links
    bg = next(n for n in N if n.type == 'BACKGROUND')
    sky = N.new('ShaderNodeTexSky')
    types = [i.identifier for i in sky.bl_rna.properties['sky_type'].enum_items]
    for want in ('MULTIPLE_SCATTERING', 'NISHITA', 'SINGLE_SCATTERING', 'HOSEK_WILKIE', 'PREETHAM'):
        if want in types: sky.sky_type = want; break
    if hasattr(sky, 'sun_disc'): sky.sun_disc = False
    Lk.new(sky.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.22
    sun = bpy.data.lights.new('sonne', 'SUN'); sun.energy = 4.2; sun.angle = math.radians(0.6); sun.color = (1.0, 0.93, 0.82)
    so = bpy.data.objects.new('sonne', sun); C_ENV.objects.link(so)
    log('Himmel:', sky.sky_type)
    return sky, so

def lights():
    warm = (1.0, 0.62, 0.32)
    def pl(name, p, wts, r=0.08):
        l = bpy.data.lights.new(name, 'POINT'); l.energy = wts; l.color = warm; l.shadow_soft_size = r
        o = bpy.data.objects.new(name, l); o.location = (p[0], -p[2], p[1]); C_ENV.objects.link(o)
    for i, p in enumerate(PT['cabinLamps']): pl('kajuete_%d' % i, (p[0], p[1] - 0.5, p[2]), 140, 0.15)
    pl('kajuete_heck', (0, D + 1.9, CAB_A + 1.3), 45, 0.2)
    for i, p in enumerate(PT['lowerLamps']): pl('unterdeck_%d' % i, (p[0], p[1] - 0.22, p[2]), 150, 0.06)
    lo = LY['lower']; nf = max(2, int(round((lo['z1'] - lo['z0']) / 7)))
    for i in range(nf): pl('unterdeck_fill_%d' % i, (0, lo['floorY'] + 2.2, lerp(lo['z0'] + 1.5, lo['z1'] - 1.5, (i + 0.5) / nf)), 40, 1.2)
    for i, p in enumerate(PT['sternLamps']): pl('heck_%d' % i, (p[0], p[1] - 0.2, p[2]), 25, 0.06)

# ---------------------------------------------------------------- Kontrollbilder
_k = L / 38; _kd = D / 3.821; _kx = min(1.0, LY['W'] / 10)
VIEWS = {
    'bug':        dict(cam=(19 * _k, 8.5 * _kd, 41 * _k), look=(0, 6.5 * _kd, 3 * _k), lens=40, sun=(1.0, 0.55, 0.45), exp=0.0),
    'heck':       dict(cam=(17 * _k, 10 * _kd, -40 * _k), look=(0, 6.5 * _kd, -9 * _k), lens=40, sun=(0.95, 0.5, -0.75), exp=0.0),
    # 4.9.8c-7: Bug von der Seite (Blickwinkel des Fehler-Screenshots) und schräg von vorn unten
    'bugseite':   dict(cam=(15 * _k, FTOPY + 0.6, HL + 3.2 * _k), look=(0, FTOPY + 0.9 * _kd, HL + 3.2 * _k), lens=32, sun=(0.9, 0.5, 0.6), exp=0.0),
    'bugnah':     dict(cam=(6.5 * _k, FTOPY + 1.6 * _kd, HL + 6.5 * _k), look=(0, FTOPY - 0.4 * _kd, HL + 0.8 * _k), lens=30, sun=(0.8, 0.6, 0.5), exp=0.0),
    'mars':       dict(cam=(4.2 * _k, 0, 0), look=(0, 0, 0), lens=30, sun=(0.8, 0.6, 0.5), exp=0.0),
    'mastfuss':   dict(cam=(3.2 * _kx, D + 1.9, 0), look=(0, D + 1.2, 0), lens=24, sun=(0.8, 0.6, 0.5), exp=0.3),
    'bugvorn':    dict(cam=(7 * _k, 2.6 * _kd, HL + 16 * _k), look=(0, FTOPY, HL + 1.5 * _k), lens=35, sun=(0.7, 0.55, 0.8), exp=0.0),
    'breitseite': dict(cam=(58 * _k, 6.5 * _kd, 1 * _k), look=(0, 11 * _kd, 1 * _k), lens=32, sun=(0.75, 0.5, 0.45), exp=0.0),
    'deck':       dict(cam=(9 * _k, 24 * _k, -31 * _k), look=(0, 4.5 * _kd, 3 * _k), lens=30, sun=(0.55, 0.75, -0.35), exp=0.0),
    # 4.9.8c-9: Treppengeländer mit Antrittspfosten (Achterdeck-Treppe Steuerbord) und Mittschiffs-Herzstück von oben
    'treppe':     dict(cam=(abs(LY['quarter']['stairX'][0]) + 2.4 * _kx, D + 1.75, QZ1 + 3.6), look=(abs(LY['quarter']['stairX'][0]), D + 0.95, QZ1 + 0.4), lens=24, sun=(0.7, 0.6, 0.5), exp=0.2),
    'herz':       dict(cam=(4.5 * _kx, D + 5.5 * _kd, ((LY.get('deckLife') or {}).get('centre') or {'z': 0})['z'] + 5.5 * _k), look=(0, D + 0.4, ((LY.get('deckLife') or {}).get('centre') or {'z': 0})['z']), lens=26, sun=(0.6, 0.8, 0.4), exp=0.1),
    'kajuete':    dict(cam=(-2.3 * _kx, D + 1.62, CAB_B - 0.55), look=(0.9 * _kx, D + 1.25, CAB_A - 1.0), lens=17, sun=(0.35, 0.32, -1.0), exp=0.9),
    'unterdeck':  dict(cam=(2.3 * _kx, LY['lower']['floorY'] + 1.6, LY['lower']['z1'] - 0.6), look=(-0.4 * _kx, LY['lower']['floorY'] + 1.25, LY['lower']['z0'] + 1.0), lens=17, sun=(0.25, 1.0, 0.35), exp=2.5),
}

def setup_render():
    try:
        SC.render.engine = 'CYCLES'
    except TypeError as e:
        log('Engine:', e)
    prefs = bpy.context.preferences.addons['cycles'].preferences
    dev = 'CPU'
    for dt in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = dt; prefs.get_devices()
            if any(d.type == dt for d in prefs.devices):
                for d in prefs.devices: d.use = d.type == dt
                dev = dt; break
        except Exception:
            pass
    SC.cycles.device = 'GPU' if dev != 'CPU' else 'CPU'
    SC.cycles.samples = int(os.environ.get('SK_SAMPLES', '96'))
    SC.cycles.use_denoising = True
    SC.cycles.max_bounces = 8
    rx, ry = (int(v) for v in os.environ.get('SK_RES', '1920x1080').split('x'))
    SC.render.resolution_x, SC.render.resolution_y, SC.render.resolution_percentage = rx, ry, 100
    fmts = [i.identifier for i in bpy.types.ImageFormatSettings.bl_rna.properties['file_format'].enum_items]
    SC.render.image_settings.file_format = 'JPEG' if 'JPEG' in fmts else 'PNG'
    if SC.render.image_settings.file_format == 'JPEG': SC.render.image_settings.quality = 92
    log('Render:', SC.render.engine, dev, SC.cycles.samples, 'Proben', rx, 'x', ry)

def render_views(sky, sun_ob):
    os.makedirs(PREVIEW, exist_ok=True)
    want = [v for v in os.environ.get('SK_VIEWS', ','.join(VIEWS)).split(',') if v in VIEWS]
    cd = bpy.data.cameras.new('kamera'); cam = bpy.data.objects.new('kamera', cd); C_ENV.objects.link(cam); SC.camera = cam
    cd.clip_start = 0.05; cd.clip_end = 4000
    base_exp = SC.view_settings.exposure
    _mm = LY['rig']['masts'][1 if len(LY['rig']['masts']) > 1 else 0]
    VIEWS['mars'] = dict(VIEWS['mars'], cam=(2.6 * _k, _mm['topY'] + 2.6, _mm['z'] - 3.6 * _k), look=(0, _mm['topY'] + 0.3, _mm['z'] + 0.3))
    VIEWS['mastfuss'] = dict(VIEWS['mastfuss'], cam=(2.4 * _kx, D + 1.7, _mm['z'] + 2.6), look=(0, D + 1.0, _mm['z']))
    for name in want:
        v = VIEWS[name]
        P = Vector((v['cam'][0], -v['cam'][2], v['cam'][1])); Lk = Vector((v['look'][0], -v['look'][2], v['look'][1]))
        cam.location = P; cam.rotation_euler = (Lk - P).to_track_quat('-Z', 'Y').to_euler(); cd.lens = v['lens']
        s = Vector(v['sun']).normalized(); sb = Vector((s.x, -s.z, s.y))
        sun_ob.rotation_euler = (-sb).to_track_quat('-Z', 'Y').to_euler()
        if hasattr(sky, 'sun_elevation'): sky.sun_elevation = math.asin(max(0.02, s.y))
        if hasattr(sky, 'sun_rotation'): sky.sun_rotation = math.atan2(sb.x, sb.y) % (2 * math.pi)
        SC.view_settings.exposure = base_exp + v['exp']
        # 4.9.8c-5: im Spiel schneidet die Trocken-Maske (sk-ocean34) das Meer im Rumpf weg; die Vorschau-Ebene kennt sie nicht –
        # im Unterdeck (Boden bei kleinen Klassen unter der Wasserlinie) darum ohne Meer
        _sea = bpy.data.objects.get('meer')
        if _sea: _sea.hide_render = name == 'unterdeck'
        fn = os.path.join(PREVIEW, '%s_%s_p%s.%s' % (CLS, name, PASS, 'jpg' if SC.render.image_settings.file_format == 'JPEG' else 'png'))
        SC.render.filepath = fn
        t = time.time()
        bpy.ops.render.render(write_still=True)
        log('Bild', name, '%.1fs' % (time.time() - t), fn)
    SC.view_settings.exposure = base_exp

def do_export():
    out_dir = os.environ.get('SK_EXPORT_DIR') or os.path.join(GM_ROOT, 'qa_tmp', '498c5_fleet', CLS)
    os.makedirs(out_dir, exist_ok=True)
    log('Export')
    # Pfortendeckel geschlossen (das Spiel öffnet je Kanonen-Stufe)
    for o in list(C_FIT.objects):
        if o.name.startswith('lid'): o.rotation_euler = (0, 0, 0)
    props = place_pool_props(C_FIT)
    E = export_materials()
    _cycles_bake_setup(int(os.environ.get('SK_BAKE_SAMPLES', '48')))
    t = time.time()
    for ob in (ob_hull, ob_upper, ob_keel, ob_decks, ob_stern, ob_fit, ob_iron, ob_steps, ob_roof, ob_mounts, ob_volute, ob_bobstay):
        bake_object(ob, inside_test=cabin_inside)
    for ob in ob_evo.values():
        bake_object(ob)
    for ob in ob_rig.values():
        bake_object(ob)
    bake_object(ob_lower, inside_all=True)
    for o in list(C_FIT.objects):
        if o.name.startswith(('lid', 'gate', 'pumpe', 'werkzeug')): bake_object(o)
    write_color(ob_glass, lambda i: Z_CREAM, lambda p: False, None)
    log('  Bake fertig %.1fs' % (time.time() - t))
    far = build_far([hull, upper, keel, stern, decks, fit, iron, steps, roof, VOLUTE_MB], target={18: 10000, 24: 14000, 30: 20000, 38: 26000, 46: 34000, 58: 43000}.get(int(L), 36000))  # 4.9.8c-7: Leviathan 48 k → 36 k (vier Masten, Hoch-Deckel 120 MB; aus der Ferne ohne sichtbaren Unterschied)
    col = col_mb = build_collision()
    col = col_mb.build(None, None); col.name = 'kollision'
    col.data.materials.clear()
    body = join([ob_hull, ob_upper, ob_keel, ob_decks, ob_stern, ob_fit, ob_iron, ob_steps, ob_mounts], 'body')
    ob_roof.name = 'dach'; ob_lower.name = 'unterdeck'; ob_glass.name = 'glas'; ob_volute.name = 'volute'; ob_bobstay.name = 'wasserstag'
    # 4.9.8c-4: Befestigungspunkte schreiben und gegen die fertige Geometrie prüfen (≤ 1,5 cm)
    m = write_mounts(MOUNTS_JSON)
    res, bad = audit_mounts([body, ob_roof, ob_lower], m)
    audit_dir = out_dir
    with open(os.path.join(audit_dir, 'mount_audit.json'), 'w', encoding='utf-8') as f:
        json.dump({'points': [[k, None if v is None else round(v * 1000, 2)] for k, v in res], 'bad': [k for k, _ in bad]}, f, indent=1)
    # 4.9.8c-8: Ergebnis der Baustein-Prüfung in die Befestigungsdaten (das Spiel liest es nicht; der Test prüft es)
    # 4.9.8c-9: Goldknäufe auf den Antrittspfosten (Spalt zur Kappe, Test ≤ 2 mm)
    _kp = [v for k, v in res if k.startswith('knauf_')]
    m['finialAudit'] = {'n': len(_kp), 'missing': sum(1 for v in _kp if v is None), 'maxGapMm': round(max([0.0] + [v for v in _kp if v is not None]) * 1000, 2)}
    _mp = [v for k, v in res if k.startswith('modul_')]
    m['moduleAudit'] = {'n': len(_mp), 'bad': [k for k, _ in bad if k.startswith('modul_')],
                        'maxGapMm': round(max([0.0] + [v for v in _mp if v is not None]) * 1000, 2)}
    with open(MOUNTS_JSON, 'w', encoding='utf-8') as f:
        json.dump(m, f, indent=1)
    objs = [body, ob_roof, ob_lower, ob_glass, far, col, ob_volute, ob_bobstay] + props + list(ob_evo.values()) + list(ob_rig.values()) + [o for o in C_FIT.objects if o.name.startswith(('lid', 'gate', 'pumpe', 'werkzeug'))]
    for o in objs: remap_materials(o, E)
    for o in objs:
        for a in list(o.data.color_attributes):
            if a.name != 'gm': o.data.color_attributes.remove(a)
    tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    log('  Teile: ' + ', '.join('%s %d' % (o.name, tri(o)) for o in objs if not o.name.startswith(('lid', 'gate'))))
    vis = sum(tri(o) for o in objs if o.name not in ('fern', 'kollision') and '_fern_' not in o.name and not o.name.endswith('_topp') and not o.name.startswith('evo_gold_krone'))
    log('  Sichtmodell inkl. Deckel und Requisiten: %d Dreiecke' % vis)
    gltf_export(os.path.join(out_dir, '%s_raw.glb' % CLS), objs)

if os.environ.get('SK_EXPORT') == '1':
    do_export()

if os.environ.get('SK_RENDER') == '1':
    place_props()
    sky, sun_ob = build_env()
    lights()
    setup_render()
    if os.environ.get('SK_SAVE') == '1':
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(PREVIEW, '%s_p%s.blend' % (CLS, PASS)))
    render_views(sky, sun_ob)

log('fertig')
