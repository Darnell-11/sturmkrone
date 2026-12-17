import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, Quaternion, Shape, ShapeGeometry, TorusGeometry, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lowerHalfAt, type HoleSocket, type LowerDeck } from '../../data/shipSockets';
import { bilgeLevelY, stepSlosh } from '../../world/dryHull';

/**
 * 4.9.8c-1: Zwei-Deck-Prüfrumpf (nur mit `?testrumpf`). Das Spielerschiff ab zwei Decks bekommt eine offene Luke mit Treppe, ein begehbares
 * Unterdeck (Boden, Verkleidung, Schotten, Decksbalken, Mastsäulen), 16 markierte Leck-Sockel und eine Bilge-Fläche aus dem Brunnen-Wasser.
 * Alles nutzt vorhandene Materialien (0 neue Programme); Spieler ohne den Schalter fahren die normalen Schiffe.
 */
export const TEST_HULL = { on: false };

/** `?testrumpf` in der Adresse? */
export function readTestHullFlag(search: string): boolean { return /[?&]testrumpf(?:[=&]|$)/.test(search); }

/** Treppenmitte (z) in einem freien Bereich: weit genug von Masten, Achterdeck-Treppe und Vorderkastell, möglichst nah an `mid` */
export function stairSpot(masts: number[], L: number, run: number, from: number, to: number, mid: number, ring: number): number | null {
  let best: number | null = null, bd = Infinity;
  for (let z = from + run / 2; z <= to - run / 2 + 1e-9; z += 0.1) {
    if (masts.some((m) => Math.abs(m * L - z) < run / 2 + ring + 0.4)) continue;
    if (Math.abs(z - mid) < bd) { bd = Math.abs(z - mid); best = z; }
  }
  return best === null ? null : Math.round(best * 1000) / 1000;
}

/** Luft vor der Kajütentür (m), wenn die Luke zwischen die seitlichen Achterdeck-Treppen rücken muss */
export const DOOR_CLEAR = 3;

/**
 * Lukenmitte (z) für das Spielerschiff: zuerst im freien Mittelschiff (hinter den Achterdeck-Treppen bis vor das Vorderkastell), sonst ab
 * `DOOR_CLEAR` vor der Kajütentür – die Achterdeck-Treppen stehen seitlich, die Luke mittschiffs (bei der Fregatte steht der Großmast mitten im
 * Mittelschiff; ohne den zweiten Bereich bekäme sie kein Unterdeck). `castleZ1` = Vorderkante des Achterkastells, `castleEnd` = Fuß der Treppen.
 */
export function hatchSpot(masts: number[], L: number, run: number, castleZ1: number, castleEnd: number, foreStart: number, mid: number, ring: number): number | null {
  const lo = -L * 0.36 + 1.2, to = Math.min(foreStart - 0.6, L * 0.3 - 1.2);
  return stairSpot(masts, L, run, Math.max(castleEnd + 0.6, lo), to, mid, ring) ?? stairSpot(masts, L, run, Math.max(castleZ1 + DOOR_CLEAR, lo), to, mid, ring);
}

/** Mastsäulen im Unterdeck (Masten, deren Fuß zwischen den Schotten steht) */
export function lowerPillars(masts: number[], L: number, lo: LowerDeck, r: number): { x: number; z: number; r: number }[] {
  return masts.map((m) => m * L).filter((z) => z > lo.z0 + r && z < lo.z1 - r).map((z) => ({ x: 0, z: Math.round(z * 1000) / 1000, r }));
}

export interface SloshState { ar: number; vr: number; ap: number; vp: number }

/** Laufzeit-Teil des Prüfrumpfs (am `ShipModel`) */
export interface TestHullView {
  lower: LowerDeck;
  D: number;
  bilge: Mesh;
  /** Mitte der Bilge-Fläche (z, Schiffsraum) */
  bz: number;
  /** größte halbe Breite / halbe Länge der Fläche (Neigungsgrenze gegen die Decke) */
  halfW: number; halfL: number;
  slosh: SloshState;
  /** angezeigter Stand 0 … 1 (folgt dem Ziel weich) */
  shown: number;
}

const _m = new Matrix4(), _q = new Quaternion(), _s = new Vector3(1, 1, 1), _p = new Vector3(), _n = new Vector3(), _z = new Vector3(0, 0, 1);

/** Box mit Lage und Drehung (für das Zusammenfassen) */
function boxAt(w: number, h: number, d: number, x: number, y: number, z: number, rx = 0): BufferGeometry {
  const g = new BoxGeometry(w, h, d);
  _m.makeRotationX(rx).setPosition(x, y, z);
  return g.applyMatrix4(_m);
}

/** Viereck (a, b, c, d) mit Normale `nrm`; die Reihenfolge der Dreiecke folgt der Normale (die Vorderseite zeigt dorthin) */
function quad(pos: number[], nor: number[], uv: number[], idx: number[], a: number[], b: number[], c: number[], d: number[], nrm: number[], uScale = 1) {
  const base = pos.length / 3;
  for (const p of [a, b, c, d]) { pos.push(p[0], p[1], p[2]); nor.push(nrm[0], nrm[1], nrm[2]); }
  const lu = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * uScale, lv = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) * uScale;
  uv.push(0, 0, lu, 0, lu, lv, 0, lv);
  // Dreieck a-b-c: Normale über das Kreuzprodukt prüfen, sonst umdrehen
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  if (cx * nrm[0] + cy * nrm[1] + cz * nrm[2] >= 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
}

/** Hauptdeck-Planke von unten (m unter D): `shipBuilder` legt sie auf D − 0,05; die Verkleidung endet 2 mm darunter */
export const LINER_TOP = 0.052;
/** Überlappung der Raumschale (m): Verkleidung reicht unter den Boden und über die Schotten hinaus, Boden und Schotten unter bzw. hinter die
 *  Verkleidung – nie Kante an Kante, sonst blitzen an den Fugen einzelne Pixel des Meers durch */
export const SEAM_TUCK = 0.04;

/**
 * Innenhaut: Verkleidung beider Seiten (Normalen nach innen) und die zwei Schotten, vom Boden bis unter die Hauptdeck-Planke – sonst bleibt
 * zwischen Deckenhöhe und Planke ein Band offen, durch das man über den Schlitz an der Deckkante nach draußen sieht.
 */
function linerGeometry(lo: LowerDeck, D: number): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const yF = D + lo.drop - SEAM_TUCK, yC = D - LINER_TOP;
  const n = lo.half.length - 1;
  const zAt = (i: number) => lo.z0 + (i / n) * (lo.z1 - lo.z0) + (i === 0 ? -SEAM_TUCK : i === n ? SEAM_TUCK : 0);
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const za = zAt(i), zb = zAt(i + 1), ha = lo.half[i] * s, hb = lo.half[i + 1] * s;
    quad(pos, nor, uv, idx, [ha, yF, za], [hb, yF, zb], [hb, yC, zb], [ha, yC, za], [-s, 0, 0], 0.5);
  }
  const h0 = lo.half[0] + SEAM_TUCK, h1 = lo.half[n] + SEAM_TUCK;
  quad(pos, nor, uv, idx, [-h0, yF, lo.z0], [h0, yF, lo.z0], [h0, yC, lo.z0], [-h0, yC, lo.z0], [0, 0, 1], 0.5);
  quad(pos, nor, uv, idx, [-h1, yF, lo.z1], [h1, yF, lo.z1], [h1, yC, lo.z1], [-h1, yC, lo.z1], [0, 0, -1], 0.5);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Umriss des Unterdecks als Form (x, z − zc), für Boden und Bilge; negatives `inset` und `pad` ragen unter Verkleidung und Schotten */
function outline(lo: LowerDeck, inset: number, zc: number, pad = 0): Shape {
  const sh = new Shape();
  const n = lo.half.length - 1;
  const zAt = (i: number) => lo.z0 + (i / n) * (lo.z1 - lo.z0) + (i === 0 ? -pad : i === n ? pad : 0);
  for (let i = 0; i <= n; i++) { const x = Math.max(0.2, lo.half[i] - inset), z = zAt(i) - zc; i === 0 ? sh.moveTo(x, z) : sh.lineTo(x, z); }
  for (let i = n; i >= 0; i--) sh.lineTo(-Math.max(0.2, lo.half[i] - inset), zAt(i) - zc);
  sh.closePath();
  return sh;
}

/** Waagerechte Fläche aus einer Form (Normale nach oben, die Form-y wird zu +z) */
function flat(sh: Shape): BufferGeometry {
  // rotateX(+π/2) legt die Form-y auf +z, die Normale zeigt dann nach unten: also umdrehen
  const g = new ShapeGeometry(sh).rotateX(Math.PI / 2);
  const nrm = g.getAttribute('normal');
  for (let i = 0; i < nrm.count; i++) nrm.setY(i, 1);
  const ix = g.getIndex()!;
  for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, a); }
  return g;
}

export interface TestHullMats { floor: Material; liner: Material; beam: Material; stair: Material; mark0: Material; mark1: Material; bilge: Material }

/**
 * Innenraum bauen: Boden, Verkleidung und Schotten, Decksbalken (nicht über der Luke), Mastsäulen, Treppe mit Wangen, Süll auf dem Hauptdeck,
 * Leck-Marken auf der Außenhaut und die Bilge. Gibt die Gruppe (statische Teile, schon zusammengefasst) und die Laufzeit-Daten zurück.
 */
export function buildTestInterior(lo: LowerDeck, D: number, sockets: HoleSocket[], mats: TestHullMats): { group: Group; view: TestHullView } {
  const group = new Group();
  group.name = 'testrumpf';
  const yF = D + lo.drop, yC = D + lo.ceil;
  const st = lo.stair, run = st.zTop - st.zBot;
  const add = (geo: BufferGeometry, mat: Material) => { const m = new Mesh(geo, mat); m.userData.noOutline = true; m.castShadow = false; m.receiveShadow = true; group.add(m); return m; };

  // Boden (Planken) – eine Fläche über den ganzen Grundriss
  const zc = (lo.z0 + lo.z1) / 2;
  const floor = flat(outline(lo, -SEAM_TUCK, zc, SEAM_TUCK));
  floor.translate(0, yF, zc);
  add(floor, mats.floor);
  add(linerGeometry(lo, D), mats.liner);

  // Decksbalken quer unter der Decke, alle 1,9 m; über der Luke offen (Kopffreiheit auf der Treppe)
  const beams: BufferGeometry[] = [];
  for (let z = lo.z0 + 1.2; z < lo.z1 - 0.6; z += 1.9) {
    if (z > st.zBot - 0.45 && z < st.zTop + 0.45) continue;
    const hw = lowerHalfAt(lo, z);
    beams.push(boxAt(hw * 2, 0.16, 0.2, 0, yC - 0.08, z));
  }
  // Mastsäulen vom Boden bis unter die Decke
  for (const p of lo.pillars ?? []) {
    beams.push(new CylinderGeometry(p.r * 0.85, p.r, yC - yF, 12).translate(p.x, (yF + yC) / 2, p.z));
  }
  if (beams.length) add(mergeGeometries(beams.map((b) => b.toNonIndexed()), false)!, mats.beam);
  for (const b of beams) b.dispose();

  // Treppe: Stufen auf der Rampe (Oberkante = Laufhöhe in Stufenmitte), Wangen links und rechts, Süll um die Luke auf dem Hauptdeck
  const parts: BufferGeometry[] = [];
  const nStep = Math.max(6, Math.round(Math.abs(lo.drop) / 0.2));
  const dz = run / nStep;
  for (let i = 0; i < nStep; i++) {
    const z = st.zTop - (i + 0.5) * dz;
    const top = D + lo.drop * (st.zTop - z) / run;
    parts.push(boxAt(st.w, 0.07, dz * 1.02, st.x, top - 0.035, z));
  }
  const ang = Math.atan2(-lo.drop, run), len = Math.hypot(run, lo.drop);
  for (const s of [-1, 1]) {
    parts.push(boxAt(0.08, 0.28, len, st.x + s * (st.w / 2 + 0.04), D + lo.drop / 2 - 0.1, (st.zTop + st.zBot) / 2, -ang));
    // Süll längs der Luke auf dem Hauptdeck (Wange über Deck)
    parts.push(boxAt(0.1, 0.22, run + 0.1, st.x + s * (st.w / 2 + 0.09), D + 0.06, (st.zTop + st.zBot) / 2 - 0.02));
  }
  parts.push(boxAt(st.w + 0.28, 0.22, 0.1, st.x, D + 0.06, st.zBot - 0.09));
  add(mergeGeometries(parts.map((b) => b.toNonIndexed()), false)!, mats.stair);
  for (const b of parts) b.dispose();

  // Leck-Marken: Ring auf der Außenhaut je Sockel (Reihe 0 rot = Wasserlinie, Reihe 1 orange = Unterdeck)
  for (const row of [0, 1] as const) {
    const rings: BufferGeometry[] = [];
    for (const s of sockets) {
      if (s.row !== row) continue;
      const g = new TorusGeometry(0.28, 0.05, 6, 18);
      _n.set(s.out[0], s.out[1], s.out[2]);
      _q.setFromUnitVectors(_z, _n);
      _p.set(s.x + _n.x * 0.05, s.y + _n.y * 0.05, s.z + _n.z * 0.05);
      g.applyMatrix4(_m.compose(_p, _q, _s));
      rings.push(g.toNonIndexed());
      g.dispose();
    }
    if (rings.length) add(mergeGeometries(rings, false)!, row === 0 ? mats.mark0 : mats.mark1);
    for (const r of rings) r.dispose();
  }

  // Bilge: Fläche über dem Grundriss, Drehpunkt in der Mitte (Neigung = Schwappen gegen die Krängung)
  const bilge = new Mesh(flat(outline(lo, 0, zc)), mats.bilge);
  bilge.userData.noOutline = true;
  bilge.castShadow = false; bilge.receiveShadow = false;
  bilge.position.set(0, yF, zc);
  bilge.visible = false;
  bilge.name = 'bilge';
  group.add(bilge);
  const halfW = Math.max(...lo.half), halfL = (lo.z1 - lo.z0) / 2;
  return { group, view: { lower: lo, D, bilge, bz: zc, halfW, halfL, slosh: { ar: 0, vr: 0, ap: 0, vp: 0 }, shown: 0 } };
}

/**
 * 4.9.8c-2 Gold-Master: nur die Bilge über dem Grundriss des Unterdecks (Boden, Verkleidung, Balken, Treppe und Säulen gehören zum Modell);
 * gleiche Laufzeit-Daten wie der Prüfrumpf, damit `updateTestHull` sie unverändert führt.
 */
export function buildBilgeOnly(lo: LowerDeck, D: number, bilgeMat: Material): { group: Group; view: TestHullView } {
  const group = new Group();
  group.name = 'bilge';
  const zc = (lo.z0 + lo.z1) / 2;
  const bilge = new Mesh(flat(outline(lo, 0, zc)), bilgeMat);
  bilge.userData.noOutline = true;
  bilge.castShadow = false; bilge.receiveShadow = false;
  bilge.position.set(0, D + lo.drop, zc);
  bilge.visible = false;
  bilge.name = 'bilge';
  group.add(bilge);
  const halfW = Math.max(...lo.half), halfL = (lo.z1 - lo.z0) / 2;
  return { group, view: { lower: lo, D, bilge, bz: zc, halfW, halfL, slosh: { ar: 0, vr: 0, ap: 0, vp: 0 }, shown: 0 } };
}

/** 4.9.8c-2: Abstand des höchsten Bilge-Punkts zur Unterdeck-Decke (m) */
export const BILGE_HEAD = 0.4;

/**
 * 4.9.8c-2: Höhe des Bilge-Spiegels über dem Hauptdeck an (lx, lz) im Schiffsraum, null ohne sichtbares Wasser. Ebene durch die Mitte mit der Normalen
 * Rx · Rz · (0, 1, 0) = (−sin z, cos z · cos x, cos z · sin x) der Drehung XYZ.
 */
export function bilgeSurfaceAt(v: TestHullView, lx: number, lz: number): number | null {
  const b = v.bilge;
  if (!b.visible) return null;
  const ax = b.rotation.x, az = b.rotation.z, nx = -Math.sin(az), ny = Math.cos(az) * Math.cos(ax), nz = Math.cos(az) * Math.sin(ax);
  return b.position.y - v.D - (nx * lx + nz * (lz - v.bz)) / ny;
}

/**
 * Bilge je Bild: Stand (0 … 1) folgt dem Ziel in ~1 s, Schwappen über `stepSlosh` gegen Rollen/Stampfen der gezeichneten Lage. Die Neigung
 * bleibt so klein, dass der Spiegel nie durch die Decke ins Hauptdeck sticht (darunter verdeckt der Boden ihn von selbst).
 */
export function updateTestHull(v: TestHullView, level: number, roll: number, pitch: number, dt: number): void {
  const want = Math.max(0, Math.min(1, level));
  v.shown += (want - v.shown) * Math.min(1, dt * 2.5);
  if (Math.abs(v.shown - want) < 1e-3) v.shown = want;
  stepSlosh(v.slosh, roll, pitch, Math.min(0.05, Math.max(0, dt)));
  const b = v.bilge;
  b.visible = v.shown > 0.004;
  if (!b.visible) return;
  const ly = bilgeLevelY(v.lower.drop, v.lower.ceil, v.shown);
  // 4.9.8c-2: höchster Punkt bis 40 cm unter der Decke – die Kamera (Raumdecke 15 cm darunter) bleibt immer 25 cm über dem Spiegel
  // (im Orkan stampfte die Fregatte 8,5°, das Wasser lief achtern bis unter die Decke und die Kamera stand darin)
  const room = Math.max(0, v.lower.ceil - BILGE_HEAD - ly);
  const aw = Math.atan(room / Math.max(0.5, v.halfW)), al = Math.atan(room / Math.max(0.5, v.halfL));
  b.position.y = v.D + ly;
  let ax = Math.max(-al, Math.min(al, v.slosh.ap)), az = Math.max(-aw, Math.min(aw, v.slosh.ar));
  // 4.9.8c-2: an den Ecken addieren sich Längs- und Querneigung (Orkan im Gold-Master-Unterdeck: bis 38 cm durch die Decke) – zusammen höchstens
  // der Raum bis zur Decke (Hebel der Tangenten ≥ Hebel der Drehung XYZ, also sicher)
  const rise = v.halfL * Math.abs(Math.tan(ax)) + v.halfW * Math.abs(Math.tan(az));
  if (rise > room) { const k = room / rise; ax = Math.atan(Math.tan(ax) * k); az = Math.atan(Math.tan(az) * k); }
  b.rotation.set(ax, 0, az);
}

