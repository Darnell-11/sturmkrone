import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Object3D,
} from 'three';
import type { StyleId } from '../../data/animations';
import { addOutlines } from '../../render/outline';
import { toon } from '../../render/toon';
import { glbModel } from './gear/glbGear';
import { finishMat, glowMat } from './gear/kit';
import { heroPlaceholder, heroWeaponFor, heroWeaponOf } from './heroWeapons';
import type { ActionStyleId } from '../../data/actionStyles';
import { SHEATH_LEN, type SheathKind } from '../../data/characterRig';

/** Klingenfarben je Waffenstufe (aus 1.0: Rostiger Säbel … Himmelsschneide) */
/** `act` (4.9.5b): Action-Stil der Figur – wählt die Meshy-Waffe der Spielfigur (Feuer-Stab, Eis-Stab, Buch …); fehlt: Standard des Stils */
export interface WeaponLook { blade: string; glow?: boolean; act?: ActionStyleId | null }

const HANDLE = '#5A3A22';
const EDGE_WHITE = new Color('#ffffff');
const GUARD = '#E3B04B';

/** Klinge als flache, leicht gebogene Form. Griff am Ursprung, Klinge entlang +Y. */
function bladeGeo(length: number, width: number, curve: number): BufferGeometry {
  const s = new Shape();
  s.moveTo(-width / 2, 0);
  s.quadraticCurveTo(-width / 2 + curve * 0.5, length * 0.55, curve, length);
  s.quadraticCurveTo(width / 2 + curve * 0.6, length * 0.5, width / 2, 0);
  s.lineTo(-width / 2, 0);
  const g = new ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -0.01);
  return g;
}

function sword(length: number, width: number, curve: number, look: WeaponLook, twoHanded = false, model?: string): Group {
  const fromModel = model ? glbWeapon(model, look, [0.12 + length * 0.22, curve, 0.12 + length]) : null;
  if (fromModel) return fromModel;
  const g = new Group();
  const bladeMat = toon({ color: look.blade, spec: 1, forge: 'stahl', roughness: 0.22, emissive: look.glow ? new Color(look.blade).multiplyScalar(0.35) : 0x000000 });
  const blade = new Mesh(bladeGeo(length, width, curve), bladeMat);
  blade.position.y = 0.12;
  blade.userData.role = 'steel';
  g.add(blade);
  const guard = new Mesh(new BoxGeometry(width * 2.4, 0.04, 0.07), toon({ color: GUARD, spec: 0.8 }));
  guard.position.y = 0.11;
  g.add(guard);
  const grip = new Mesh(new CylinderGeometry(0.025, 0.028, twoHanded ? 0.32 : 0.2, 8), toon({ color: HANDLE, forge: 'griffwicklung' }));
  grip.position.y = twoHanded ? -0.04 : 0;
  g.add(grip);
  const pommel = new Mesh(new SphereGeometry(0.04, 8, 6), toon({ color: GUARD, spec: 0.8 }));
  pommel.position.y = twoHanded ? -0.22 : -0.11;
  g.add(pommel);
  if (look.glow) {
    const aura = new Mesh(bladeGeo(length * 1.04, width * 1.5, curve), new MeshBasicMaterial({ color: new Color(look.blade).multiplyScalar(2.2), transparent: true, opacity: 0.35, depthWrite: false }));
    aura.position.set(0, 0.11, 0);
    aura.userData.noOutline = true;
    g.add(aura);
  }
  addOutlines(g, 0.7);
  // Marken für den Lichtschweif: Klingenansatz und -spitze
  trailMarks(g, 0.12 + length * 0.22, curve, 0.12 + length);
  return g;
}


/**
 * Waffe aus einem Blender-Modell (public/models/gear/w_*.glb, tools/blender/build_waffen2.py): Rollen → Oberflächen.
 * steel = Klinge in der Stufenfarbe, gold = Beschläge, leather = Griff, dark/cloth = Wicklung, glow = Edelsteine (leuchten bei Leuchtklingen in der Klingenfarbe).
 * Liefert null, wenn das Modell fehlt (dann bleibt die Eigenbau-Form).
 */
function glbWeapon(model: string, look: WeaponLook, trail: [number, number, number]): Group | null {
  const m = glbModel(model);
  if (!m) return null;
  const g = new Group();
  const col = new Color(look.blade);
  let longest: Mesh | null = null;
  for (const [role, geo] of m.roles) {
    let mat;
    switch (role) {
      // Klinge: polierter Stahl (4.4A: Rauheit 0,22 statt 0,34, gebürstete Riefen und Kratzer aus der PBR-Schmiede)
      case 'steel': mat = toon({ color: look.blade, surface: 'steel', forge: 'stahl', spec: 1, metalness: 0.7, roughness: 0.22, rim: 0.9, emissive: look.glow ? col.clone().multiplyScalar(0.3) : 0x000000 }); break;
      // Schneide bis zur welligen Härtungslinie (Hamon, 4.4B): wie bei echter Härtung frostig-weiß und matt neben der dunkel polierten
      // Klingenfläche; ein Hauch Eigenleuchten hält die Linie auch im Schatten lesbar, Leuchtklingen glühen an der Schneide stärker
      case 'edge': mat = toon({ color: `#${col.clone().lerp(EDGE_WHITE, 0.7).getHexString()}`, surface: 'steel', spec: 0.6, metalness: 0.15, roughness: 0.42, rim: 1, emissive: look.glow ? col.clone().multiplyScalar(0.6) : col.clone().lerp(EDGE_WHITE, 0.6).multiplyScalar(0.07) }); break;
      // Holzschaft (Muskete): geölter Nussbaum mit Maserung aus der Schmiede
      case 'wood': mat = toon({ color: '#6A3D1E', surface: 'leather', forge: 'hafenholz', spec: 0.35, roughness: 0.5, rim: 0.9 }); break;
      case 'gold': mat = finishMat('gold', GUARD); break;
      // Griff: schräg gewickelter Lederriemen
      case 'leather': mat = finishMat('leder', HANDLE, { forge: 'griffwicklung' }); break;
      case 'dark': mat = finishMat('dunkelstahl', '#33343C'); break;
      case 'cloth': mat = finishMat('stoff', '#7A1E22'); break;
      case 'glow': mat = glowMat(look.glow ? `#${col.getHexString()}` : '#FF6A3A', look.glow ? 2.6 : 1.8); break;
      default: mat = finishMat('stahl', '#B8C0C8');
    }
    const mesh = new Mesh(geo, mat);
    // Schatten wirft nur die längste Rolle (6.0): Schneide, Beschläge und Wicklung liegen in ihrem Umriss, kosteten aber je Kaskade einen Aufruf
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    if (!longest || geo.boundingSphere!.radius > longest.geometry.boundingSphere!.radius) longest = mesh;
    // 4.93B-1: Rolle merken – das Randlicht der Klinge (Gezeiten-Rhythmus) leuchtet nur auf Klinge und Schneide
    mesh.userData.role = role;
    g.add(mesh);
  }
  if (longest) longest.castShadow = true;
  addOutlines(g, 0.7);
  trailMarks(g, trail[0], trail[1], trail[2]);
  return g;
}

/**
 * 4.93B-1: Hüftscheide des Säbels (Blender `w_saebel_scheide`, tools/blender/build_scheide.py) im Raum der Handhalterung – ein gesteckter
 * Säbel sitzt genau auf ihrem Ursprung. Dieselben Material-Rollen wie der Säbel (kein neues Shader-Programm). null, solange das Säbel-Kit
 * nicht geladen ist (es lädt auf Abruf).
 */
export function scabbardFor(look: WeaponLook = { blade: '#C9D2DA' }): Group | null {
  const g = glbWeapon('w_saebel_scheide', look, [0, 0.1, 0]);
  if (!g) return null;
  for (const c of [...g.children]) if (c.name === 'trailBase' || c.name === 'trailTip') g.remove(c);
  g.name = 'saebelScheide';
  return g;
}

/** Unsichtbare Punkte, zwischen denen der Waffenschweif gespannt wird */
function trailMarks(g: Group, baseY: number, tipX: number, tipY: number) {
  const b = new Object3D(); b.name = 'trailBase'; b.position.set(tipX * 0.2, baseY, 0);
  const t = new Object3D(); t.name = 'trailTip'; t.position.set(tipX, tipY, 0);
  g.add(b, t);
}

/** Leuchtende Faji-Kugel über der Hand */
function orb(color: string, size = 1): Group {
  const fokus = glbModel('w_fokus') ? glbWeapon('w_fokus', { blade: color, glow: true }, [0.0, 0.0, 0.16]) : null;
  const g = new Group();
  g.scale.setScalar(size);
  const core = new Mesh(new SphereGeometry(fokus ? 0.001 : 0.09, 16, 12), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(3) }));
  if (fokus) { fokus.position.set(0, 0.12 - 0.175, 0.05); g.add(fokus); }
  const ring = new Mesh(new TorusGeometry(0.14, 0.012, 6, 24), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(2) }));
  ring.rotation.x = Math.PI / 2;
  core.position.set(0, 0.12, 0.05);
  ring.position.copy(core.position);
  g.add(core, ring);
  g.userData.spin = ring;
  return g;
}

export interface HeldWeapons { right: Object3D | null; left: Object3D | null }

/** Kampfhandschuh: beschlagener Handrücken mit Knöchelleiste; ab höheren Stufen mit Dornen und Leuchten */
function gauntlet(look: WeaponLook, tier: number): Group {
  const fromModel = glbWeapon(tier >= 3 ? 'w_faust_dorn' : tier >= 1 ? 'w_faust_stahl' : 'w_faust_leder', look, [0.0, 0.0, 0.16]);
  if (fromModel) return fromModel;
  const g = new Group();
  const metal = toon({ color: look.blade, spec: 1, emissive: look.glow ? new Color(look.blade).multiplyScalar(0.3) : 0x000000 });
  const leather = toon('#4A3220');
  const wrap = new Mesh(new BoxGeometry(0.1, 0.085, 0.11), tier === 0 ? leather : toon('#3A2A1E'));
  g.add(wrap);
  if (tier > 0) {
    const knuckles = new Mesh(new BoxGeometry(0.115, 0.04, 0.05), metal);
    knuckles.position.set(0, 0.035, 0.035);
    const plate = new Mesh(new BoxGeometry(0.105, 0.02, 0.09), metal);
    plate.position.set(0, 0.05, -0.01);
    g.add(knuckles, plate);
  }
  if (tier >= 3) for (let i = 0; i < 3; i++) {
    const spike = new Mesh(new BoxGeometry(0.018, 0.035, 0.018), metal);
    spike.position.set(-0.035 + i * 0.035, 0.07, 0.04);
    g.add(spike);
  }
  if (look.glow) {
    const aura = new Mesh(new SphereGeometry(0.1, 10, 8), new MeshBasicMaterial({ color: new Color(look.blade).multiplyScalar(2), transparent: true, opacity: 0.25, depthWrite: false }));
    aura.userData.noOutline = true;
    g.add(aura);
  }
  addOutlines(g, 0.7);
  // kurzer Lichtschweif vor den Knöcheln
  trailMarks(g, 0.0, 0.0, 0.16);
  return g;
}

/** Farbe des Faji-Fokus je Stufe (die unteren Stufen haben graue Klingenfarben) */
const FOCUS_COLOR: Record<string, string> = { '#8C8C8C': '#B98CFF', '#C9D2DA': '#E8B33A', '#9FB4C8': '#7FE0C8' };
const TIER_OF: Record<string, number> = { '#8C8C8C': 0, '#C9D2DA': 1, '#9FB4C8': 2, '#7FD6FF': 3, '#FFD166': 4, '#FF8AD8': 5 };

function musket(): Group {
  // Steinschloss-Muskete aus Blender (4.4B, tools/blender/build_waffen2.py): konischer Lauf, Messing-Mündungsring und -Bänder, Hahn mit
  // Feuerstein, Batterie, Abzugsbügel, geschwungener Nussbaumschaft; die Eigenbau-Form bleibt als Ersatz
  const fromModel = glbWeapon('w_muskete', { blade: '#C9CED6' }, [0.0, 0.0, 0.5]);
  if (fromModel) return fromModel;
  const g = new Group();
  const stock = new Mesh(new BoxGeometry(0.07, 0.5, 0.11), toon('#7A4A22'));
  stock.position.y = -0.1;
  const barrel = new Mesh(new CylinderGeometry(0.025, 0.03, 0.95, 8), toon({ color: '#3A3A44', spec: 1 }));
  barrel.position.y = 0.5;
  const band = new Mesh(new TorusGeometry(0.035, 0.012, 6, 10), toon({ color: GUARD, spec: 0.8 }));
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.3;
  g.add(stock, barrel, band);
  addOutlines(g, 0.7);
  return g;
}

function shield(color = '#7A1F1A'): Group {
  const g = new Group();
  const disc = new Mesh(new CylinderGeometry(0.42, 0.42, 0.06, 20), toon(color));
  disc.rotation.z = Math.PI / 2;
  const rim = new Mesh(new TorusGeometry(0.42, 0.03, 6, 24), toon({ color: '#9AA0AA', spec: 1 }));
  rim.rotation.y = Math.PI / 2;
  const boss = new Mesh(new SphereGeometry(0.1, 10, 8), toon({ color: GUARD, spec: 1 }));
  boss.position.x = -0.05;
  g.add(disc, rim, boss);
  g.position.set(-0.08, 0.05, 0);
  addOutlines(g, 0.7);
  return g;
}

/** Schild für die linke Hand der Spielfigur (auf die gedrehte Halterung ausgerichtet) */
export function shieldFor(color: string): Object3D {
  const s = new Group();
  s.rotation.z = Math.PI / 2;
  s.add(shield(color));
  // breit: die Laterne weicht auf die andere Hüfte aus (Character.hold)
  s.userData.wide = true;
  return s;
}

/** Waffen für Gegner (zusätzlich Muskete und Schild) */
export function enemyWeapons(kind: StyleId | 'muskete' | 'schild'): HeldWeapons {
  if (kind === 'muskete') return tagRemake({ right: inHand(musket()), left: null }, kind, null);
  if (kind === 'schild') {
    // der Schild ist auf die ungedrehte Hand ausgelegt: Drehung der linken Halterung (−90°) ausgleichen
    const s = new Group();
    s.rotation.z = Math.PI / 2;
    s.add(shield());
    return { right: inHand(sword(0.7, 0.09, 0.1, { blade: '#B8C0C8' })), left: s };
  }
  return weaponsFor(kind, { blade: '#B8C0C8' });
}

/** 4.6G: Klingenlänge merken – Klingen dürfen auf den Rücken (Character.sheathe, Socket `backWeapon`) */
function bladed(o: Object3D, kind: SheathKind): Object3D {
  o.userData.bladeLen = SHEATH_LEN[kind];
  return o;
}

/** Die Handhalterung ist schon so gedreht, dass +Y quer aus der Faust zeigt (Klinge nach oben/vorn). */
function inHand(o: Object3D): Object3D {
  const g = new Group();
  g.add(o);
  return g;
}

/**
 * 4.9.5: Waffenmodelle kommen erst nach dem Hauptmenü. Waffen, die vorher entstehen (Spielfigur, Stadtbewohner), merken sich ihren Bauplan
 * (`userData.remake`); `Character.heroLoaded` tauscht sie gegen die Modelle aus Blender, sobald diese geladen sind.
 */
export interface WeaponRemake { style: StyleId | 'muskete' | 'schild'; look: WeaponLook | null; side: 'right' | 'left'; hero?: boolean }
const gearReady = () => !!glbModel('w_saebel');
function tagRemake(h: HeldWeapons, style: WeaponRemake['style'], look: WeaponLook | null, hero = false): HeldWeapons {
  if (gearReady()) return h;
  if (h.right) h.right.userData.remake = { style, look, side: 'right', hero } satisfies WeaponRemake;
  if (h.left) h.left.userData.remake = { style, look, side: 'left', hero } satisfies WeaponRemake;
  return h;
}
/** Neubau einer gemerkten Waffe (null, solange die Modelle fehlen) */
export function remakeWeapon(r: WeaponRemake): Object3D | null {
  if (!gearReady()) return null;
  const h = r.style === 'muskete' || r.style === 'schild' || !r.look ? enemyWeapons(r.style) : weaponsFor(r.style, r.look, false);
  return h[r.side];
}

/**
 * Waffen passend zum Kampfstil. `hero` (4.9.5b, Block B): die Spielfigur, Mitspieler und die Editor-Bühne tragen die Waffe vom 1:1-Meshy-
 * Rohmodell (`heroWeapons.ts`, Wahl über `look.act`), sobald sie geladen ist – bis dahin einen leeren Platzhalter mit `userData.heroWant`
 * (die Figur tauscht ihn über `onHeroWeaponLoaded`), nie die alten Rollen-Modelle. Gegner, Offiziere und Stadtbewohner rufen ohne `hero`.
 */
export function weaponsFor(style: StyleId, look: WeaponLook = { blade: '#C9D2DA' }, hero = false): HeldWeapons {
  if (hero) return heroWeapons(style, look);
  return tagRemake(buildWeapons(style, look), style, look);
}

/** Meshy-Waffen der Spielfigur: Doppelklingen, Cestus und Schlagring in beiden Händen, das Buch links, alles andere rechts */
function heroWeapons(style: StyleId, look: WeaponLook): HeldWeapons {
  const id = heroWeaponOf(style, look.act);
  const lk = { blade: look.blade, glow: look.glow };
  const one = (side: 'r' | 'l') => heroWeaponFor(id, lk, side) ?? heroPlaceholder(id, lk, style, look.act, side);
  const both = id === 'w_doppelklinge' || id === 'w_cestus' || id === 'w_schlagring';
  // Block C2.5: das Wasser-Buch liegt offen auf der linken Hand, die Rechte bleibt frei als Wirkhand
  if (id === 'w_wasser') return { right: null, left: one('l') };
  return { right: one('r'), left: both ? one('l') : null };
}

function buildWeapons(style: StyleId, look: WeaponLook): HeldWeapons {
  switch (style) {
    case 'saebel': {
      // Entermesser aus Blender (und Parierdolch links) ersetzen diesen Säbel, wenn die Figur sie trägt (Character.hold)
      const r = bladed(inHand(sword(0.78, 0.09, 0.12, look, false, 'w_saebel')), 'saebel');
      r.userData.swordSkin = true;
      return { right: r, left: null };
    }
    case 'langklinge': return { right: bladed(inHand(sword(1.0, 0.07, 0.075, look, true, 'w_katana')), 'langklinge'), left: null };
    case 'zweihaender': return { right: bladed(inHand(sword(1.3, 0.16, 0.0, look, true, 'w_zweihaender')), 'zweihaender'), left: null };
    case 'doppel': return { right: bladed(inHand(sword(0.6, 0.08, 0.09, look, false, 'w_kurzklinge')), 'kurzklinge'), left: bladed(inHand(sword(0.6, 0.08, 0.09, look, false, 'w_kurzklinge')), 'kurzklinge') };
    case 'effekt': {
      const tier = TIER_OF[look.blade] ?? 0;
      return { right: orb(FOCUS_COLOR[look.blade] ?? look.blade, 1 + tier * 0.1), left: null };
    }
    case 'faust': {
      const tier = TIER_OF[look.blade] ?? 0;
      return { right: inHand(gauntlet(look, tier)), left: inHand(gauntlet(look, tier)) };
    }
    default: return { right: null, left: null };
  }
}
