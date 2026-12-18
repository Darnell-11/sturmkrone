// 4.9.8c-3: sichtbare Lecks am Rumpf – Riss (Stufe 1), dunkle Öffnung mit Splitterkranz (Stufe 2), Durchbruch zwischen zwei Spanten (Stufe 3) und
// genagelte Flickbretter (mehrteilig, schräg gekreuzt, dunkle Eisennägel), außen auf der Außenhaut UND innen auf der Wegerung. Alles sitzt mit einem
// Abstand entlang der Normalen exakt auf den festen Sockeln der Klasse (kein Z-Fighting mit Rumpf, Wegerung oder späteren Ausbauten).
//
// Keine neuen Shader-Programme: Holz und Nägel zeichnen mit den Materialien des Rumpfs (Gold-Master `gm_wood`/`gm_iron`, sonst das Rumpf-Material
// des prozeduralen Baus) und tragen dieselben Spuren (Lage, Normale, UV, Farbe mit 3 Kanälen). Netze entstehen nur beim Wechsel einer Stufe (Treffer,
// Flicken, Werft), je Sockel und Zustand einmal (Zwischenspeicher), und werden mit dem Schiff entsorgt.
import { BufferGeometry, Float32BufferAttribute, Group, type Material, Mesh } from 'three';
import type { HoleSocket } from '../../data/shipSockets';
import type { HullDamage } from '../../naval/hullDamage';

/** Oberfläche einer Seite: |x| der Außenhaut bzw. Wegerung an (z, y) */
export type SurfaceX = (z: number, y: number) => number;

/** Materialien und UV-Abbildung des Rumpfs, auf dem die Lecks sitzen */
export interface BreachSkin {
  wood: Material;
  iron: Material;
  /** UV: `um` Meter entlang der Faser, `a` 0 … 1 quer; `kind` Streifen im Trim-Satz (prozeduraler Rumpf: Meter in Plankenrichtung) */
  uv(kind: 'hull' | 'plain' | 'iron', um: number, a: number): [number, number];
  /** Gold-Master (Zonen-Farben) oder prozeduraler Rumpf */
  gm: boolean;
}

/** Abmessungen je Stufe (halbe Breite entlang z, halbe Höhe, Zacken, Splitter) */
export const BREACH_SHAPE = [
  null,
  { rz: 0.58, ry: 0.05, pts: 0, splinters: 6, out: 0.05, inn: 0.12 },
  { rz: 0.5, ry: 0.3, pts: 16, splinters: 12, out: 0.08, inn: 0.24 },
  { rz: 0.86, ry: 0.38, pts: 22, splinters: 18, out: 0.12, inn: 0.36 },
] as const;
/** Abstand der Leck-Netze von der Oberfläche (m): gegen Z-Fighting, auch auf künftigen Ausbau-Planken (Etappe 4/5) */
export const BREACH_OFF = 0.018;
/** Flickbretter: Länge, Breite, Dicke, Abstand je Lage (gekreuzte Bretter liegen übereinander) */
export const PATCH = { len: [1.36, 1.18, 1.02] as const, w: 0.21, t: 0.035, layer: 0.042, ang: [0.42, -0.36, 0.06] as const };

/** Farben (linear) – Gold-Master: Faktor auf die Trim-Albedo wie die Zonen-Farben; sonst auf die Planken-Textur */
const COL = {
  hole: [0.016, 0.013, 0.012], rim: [0.07, 0.05, 0.04], fresh: [1.32, 1.02, 0.66], freshTip: [1.6, 1.28, 0.86],
  oak: [1.08, 0.86, 0.6], oakDark: [0.78, 0.6, 0.42], nail: [0.16, 0.16, 0.17],
  // außen: frische Eiche gegen den Außenrumpf (Zone `Z_HULL` 0,55/0,42/0,32) – sichtbar heller, aber nicht weiß im Laternen- und Mondlicht
  // 4.9.8c-4: dunkler (vorher 0,8/0,6/0,4 – leuchtete im Laternen- und Mondlicht wie frisches Weißholz vor dem geteerten Rumpf)
  oakOut: [0.6, 0.45, 0.3], oakOutDark: [0.41, 0.3, 0.2],
} as const;

/** einfache, deterministische Zahl 0 … 1 aus Sockel und Index */
const hash = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

class Acc {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = [];
  /** Dreieck mit flacher Normale (beidseitige Materialien: die Richtung zählt nur fürs Licht) */
  tri(a: number[], b: number[], c: number[], ca: readonly number[], cb: readonly number[], cc: readonly number[], ua: number[], ub: number[], uc: number[]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const [p, cl, u] of [[a, ca, ua], [b, cb, ub], [c, cc, uc]] as const) {
      this.pos.push(p[0], p[1], p[2]); this.nor.push(nx, ny, nz); this.uv.push(u[0], u[1]); this.col.push(cl[0], cl[1], cl[2]);
    }
  }
  quad(a: number[], b: number[], c: number[], d: number[], ca: readonly number[], cb: readonly number[], cc: readonly number[], cd: readonly number[], ua: number[], ub: number[], uc: number[], ud: number[]) {
    this.tri(a, b, c, ca, cb, cc, ua, ub, uc);
    this.tri(a, c, d, ca, cc, cd, ua, uc, ud);
  }
  build(): BufferGeometry | null {
    if (!this.pos.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Seite eines Sockels: Punkt auf der Oberfläche plus Abstand `off` (außen nach außen, innen in den Raum) */
interface Face { s: number; inner: boolean; surf: SurfaceX; }
const at = (f: Face, z: number, y: number, off: number): number[] => {
  const x = f.surf(z, y);
  return [f.s * (f.inner ? x - off : x + off), y, z];
};

function holeGeometry(acc: Acc, f: Face, k: HoleSocket, lv: 1 | 2 | 3, skin: BreachSkin, seed: number) {
  const sh = BREACH_SHAPE[lv]!;
  const o = BREACH_OFF, cz = k.z, cy = k.y;
  const uvp = (z: number, y: number) => skin.uv('plain', z, Math.min(1, Math.max(0, (y - cy) / 0.8 + 0.5)));
  // Umriss
  const ring: [number, number][] = [];
  if (lv === 1) {
    // Riss: gezackte Fuge entlang einer Planke (schmaler dunkler Streifen) mit zwei Seitenrissen
    const n = 9;
    const top: number[][] = [], bot: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const u = -1 + (2 * i) / n;
      const z = cz + u * sh.rz, wob = (hash(seed, i) - 0.5) * 0.08, w = sh.ry * (1 - 0.75 * u * u) + 0.012;
      top.push(at(f, z, cy + wob + w, o)); bot.push(at(f, z, cy + wob - w, o));
      ring.push([z, cy + wob]);
    }
    for (let i = 0; i < n; i++) {
      const u0 = uvp(top[i][2], top[i][1]), u1 = uvp(top[i + 1][2], top[i + 1][1]);
      acc.quad(bot[i], bot[i + 1], top[i + 1], top[i], COL.rim, COL.rim, COL.hole, COL.hole, u0, u1, u1, u0);
    }
    for (const [bi, dir] of [[3, 1], [6, -1]] as const) {
      const [bz, by] = ring[bi];
      const a = at(f, bz, by, o), b = at(f, bz + 0.12, by + dir * 0.2, o), c = at(f, bz + 0.03, by + dir * 0.03, o);
      acc.tri(a, b, c, COL.rim, COL.hole, COL.rim, uvp(bz, by), uvp(bz, by), uvp(bz, by));
    }
  } else {
    // dunkle Öffnung als Fächer mit gezacktem Rand
    const n = sh.pts;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const r = 0.78 + 0.4 * hash(seed, i) - (lv === 3 && i % 3 === 0 ? 0.18 : 0);
      ring.push([cz + Math.cos(t) * sh.rz * r, cy + Math.sin(t) * sh.ry * r]);
    }
    const c0 = at(f, cz, cy, o);
    for (let i = 0; i < n; i++) {
      const [z0, y0] = ring[i], [z1, y1] = ring[(i + 1) % n];
      acc.tri(c0, at(f, z0, y0, o), at(f, z1, y1, o), COL.hole, COL.rim, COL.rim, uvp(cz, cy), uvp(z0, y0), uvp(z1, y1));
    }
  }
  // Splitterkranz: gebogene Späne vom Rand nach außen (außen kurz, innen weit in den Raum – die Kugel kam von außen)
  const m = sh.splinters;
  for (let j = 0; j < m; j++) {
    const i = Math.floor((j / m) * ring.length) % ring.length;
    const [pz, py] = ring[i];
    // radiale Richtung im Plankenraum (für den Riss: quer zur Fuge)
    let rz = pz - cz, ry = py - cy;
    if (lv === 1) { rz = (hash(seed, j + 40) - 0.5) * 0.4; ry = j % 2 ? 1 : -1; }
    const rl = Math.hypot(rz, ry) || 1; rz /= rl; ry /= rl;
    const w = 0.03 + 0.05 * hash(seed, j + 7), len = (0.08 + 0.22 * hash(seed, j + 13)) * (lv === 1 ? 0.5 : lv === 2 ? 0.9 : 1.25);
    const lift = (f.inner ? sh.inn : sh.out) * (0.35 + 0.9 * hash(seed, j + 21));
    const tz = -ry, ty = rz;
    const b0 = at(f, pz - tz * w, py - ty * w, o * 0.6), b1 = at(f, pz + tz * w, py + ty * w, o * 0.6);
    const mid = at(f, pz + rz * len * 0.45, py + ry * len * 0.45, o + lift * 0.45);
    const tip = at(f, pz + rz * len - tz * w * 0.3, py + ry * len - ty * w * 0.3, o + lift);
    const uvs = skin.uv('hull', pz, 0.1 + 0.3 * hash(seed, j)), uvt = skin.uv('hull', pz + len, 0.2);
    acc.tri(b0, b1, mid, COL.fresh, COL.fresh, COL.freshTip, uvs, uvs, uvt);
    acc.tri(b1, tip, mid, COL.fresh, COL.freshTip, COL.freshTip, uvs, uvt, uvt);
  }
  // Durchbruch (Stufe 3): zwei abgebrochene Plankenenden ragen in die Öffnung (innen gebogen nach innen, außen leicht nach außen)
  if (lv === 3) {
    for (const e of [-1, 1]) {
      const y = cy + e * sh.ry * 0.42, z0 = cz - e * sh.rz * 0.95, z1 = cz - e * sh.rz * 0.35;
      const lift = f.inner ? 0.22 : 0.06, h = 0.11;
      const p00 = at(f, z0, y - h, o * 0.6), p01 = at(f, z0, y + h, o * 0.6);
      const p10 = at(f, z1, y - h * 0.6, o + lift), p11 = at(f, z1 + e * 0.08, y + h * 0.8, o + lift * 1.2);
      const ua = skin.uv('hull', z0, 0.05), ub = skin.uv('hull', z0, 0.3), uc = skin.uv('hull', z1, 0.3), ud = skin.uv('hull', z1, 0.05);
      acc.quad(p00, p10, p11, p01, COL.oakDark, COL.fresh, COL.freshTip, COL.oakDark, ua, ud, uc, ub);
    }
  }
}

function patchGeometry(wood: Acc, iron: Acc, f: Face, k: HoleSocket, skin: BreachSkin, seed: number) {
  const segs = 4;
  for (let b = 0; b < 3; b++) {
    const L = PATCH.len[b], w = PATCH.w, t = PATCH.t;
    const ang = PATCH.ang[b] + (hash(seed, b + 60) - 0.5) * 0.12;
    const dz = Math.cos(ang), dy = Math.sin(ang), pz = -dy, py = dz;
    const oz = k.z + (hash(seed, b + 70) - 0.5) * 0.1, oy = k.y + (b - 1) * 0.07;
    const base = BREACH_OFF + 0.004 + b * PATCH.layer;
    const P = (u: number, v: number, off: number) => at(f, oz + dz * u + pz * v, oy + dy * u + py * v, off);
    const lit = f.inner ? COL.oak : COL.oakOut, dark = f.inner ? COL.oakDark : COL.oakOutDark;
    const col = b === 1 ? dark : lit;
    const slot = (seed + b) % 3;
    const UV = (u: number, v: number) => skin.uv('hull', u + 2.3 * b + seed * 0.37, (slot + (v / w + 0.5)) / 3);
    for (let i = 0; i < segs; i++) {
      const u0 = -L / 2 + (L * i) / segs, u1 = u0 + L / segs;
      // Vorderseite, Rückseite, Längskanten
      acc4(wood, P(u0, -w / 2, base + t), P(u1, -w / 2, base + t), P(u1, w / 2, base + t), P(u0, w / 2, base + t), col, UV(u0, -w / 2), UV(u1, -w / 2), UV(u1, w / 2), UV(u0, w / 2));
      acc4(wood, P(u0, w / 2, base), P(u1, w / 2, base), P(u1, -w / 2, base), P(u0, -w / 2, base), dark, UV(u0, w / 2), UV(u1, w / 2), UV(u1, -w / 2), UV(u0, -w / 2));
      for (const e of [-1, 1]) acc4(wood, P(u0, e * w / 2, base), P(u1, e * w / 2, base), P(u1, e * w / 2, base + t), P(u0, e * w / 2, base + t), dark, UV(u0, 0), UV(u1, 0), UV(u1, 0.02), UV(u0, 0.02));
    }
    for (const e of [-1, 1]) acc4(wood, P(e * L / 2, -w / 2, base), P(e * L / 2, w / 2, base), P(e * L / 2, w / 2, base + t), P(e * L / 2, -w / 2, base + t), dark, UV(0, 0), UV(0, 0.02), UV(0.02, 0.02), UV(0.02, 0));
    // Nägel: je Ende zwei, dazu einer in der Mitte (geschmiedete Köpfe, 2,6 cm)
    const nails: [number, number][] = [[-L / 2 + 0.07, -w / 4], [-L / 2 + 0.07, w / 4], [L / 2 - 0.07, -w / 4], [L / 2 - 0.07, w / 4], [0, (hash(seed, b) - 0.5) * w * 0.4]];
    for (const [u, v] of nails) {
      const h = 0.013, top = base + t + 0.011;
      const q = (du: number, dv: number, off: number) => P(u + du, v + dv, off);
      const ui = skin.uv('iron', u, 0.5);
      acc4(iron, q(-h, -h, top), q(h, -h, top), q(h, h, top), q(-h, h, top), COL.nail, ui, ui, ui, ui);
      for (const [a, c] of [[[-h, -h], [h, -h]], [[h, -h], [h, h]], [[h, h], [-h, h]], [[-h, h], [-h, -h]]] as const)
        acc4(iron, q(a[0], a[1], base + t - 0.002), q(c[0], c[1], base + t - 0.002), q(c[0], c[1], top), q(a[0], a[1], top), COL.nail, ui, ui, ui, ui);
    }
  }
}

function acc4(acc: Acc, a: number[], b: number[], c: number[], d: number[], col: readonly number[], ua: number[], ub: number[], uc: number[], ud: number[]) {
  acc.quad(a, b, c, d, col, col, col, col, ua, ub, uc, ud);
}

/** Zustand eines Sockels: 0 heil, 1 – 3 offen, 4 geflickt */
const stateOf = (d: HullDamage, i: number) => (d.levels[i] ? d.levels[i] : d.isPatched(i) ? 4 : 0);

/**
 * Lecks eines Schiffs als Netze in seiner Modell-Gruppe (schiffsfest). `sync` gleicht mit dem Schadensmodell ab (nur nach einer Änderung:
 * `HullDamage.version`), `dispose` gibt alle gebauten Geometrien frei (Materialien gehören dem Rumpf).
 */
export class BreachView {
  readonly group = new Group();
  private cache = new Map<number, { wood: Mesh | null; iron: Mesh | null }>();
  private shown: number[] = [];
  private seen = -1;

  constructor(private sockets: readonly HoleSocket[], private skin: BreachSkin, private outer: SurfaceX, private inner: SurfaceX | null) {
    this.group.name = 'lecks';
    this.group.userData.noOutline = true;
    this.shown = sockets.map(() => 0);
  }

  /** Abgleich mit dem Modell; liefert die Sockel, deren Zustand sich geändert hat (für Effekte), in `changed` */
  sync(d: HullDamage, changed?: number[]): void {
    if (changed) changed.length = 0;
    if (d.version === this.seen) return;
    this.seen = d.version;
    for (let i = 0; i < this.sockets.length; i++) {
      const st = stateOf(d, i);
      if (st === this.shown[i]) continue;
      this.hide(i, this.shown[i]);
      this.shown[i] = st;
      if (st) this.show(i, st);
      changed?.push(i);
    }
  }

  private key(i: number, st: number) { return i * 8 + st; }

  private hide(i: number, st: number) {
    if (!st) return;
    const e = this.cache.get(this.key(i, st));
    if (e) { if (e.wood) e.wood.visible = false; if (e.iron) e.iron.visible = false; }
  }

  private show(i: number, st: number) {
    const k = this.key(i, st);
    let e = this.cache.get(k);
    if (!e) {
      const sk = this.sockets[i];
      const wood = new Acc(), iron = new Acc();
      const s = sk.x >= 0 ? 1 : -1;
      const faces: Face[] = [{ s, inner: false, surf: this.outer }];
      if (this.inner) faces.push({ s, inner: true, surf: this.inner });
      for (const f of faces) {
        const seed = i * 2 + (f.inner ? 1 : 0);
        if (st === 4) patchGeometry(wood, iron, f, sk, this.skin, seed);
        else holeGeometry(wood, f, sk, st as 1 | 2 | 3, this.skin, seed);
      }
      const mk = (acc: Acc, mat: Material) => {
        const g = acc.build();
        if (!g) return null;
        const m = new Mesh(g, mat);
        m.name = `leck${i}_${st}`;
        m.userData.noOutline = true;
        m.castShadow = false;
        m.receiveShadow = true;
        // das Material gehört dem Rumpf (Gold-Master: geteilt und geschützt; prozedural: wird mit dem Rumpf freigegeben)
        this.group.add(m);
        return m;
      };
      e = { wood: mk(wood, this.skin.wood), iron: mk(iron, this.skin.iron) };
      this.cache.set(k, e);
    }
    if (e.wood) e.wood.visible = true;
    if (e.iron) e.iron.visible = true;
  }

  /** Anzahl gebauter Netze (Prüfungen) */
  get built(): number { let n = 0; for (const e of this.cache.values()) n += (e.wood ? 1 : 0) + (e.iron ? 1 : 0); return n; }

  dispose() {
    for (const e of this.cache.values()) { e.wood?.geometry.dispose(); e.iron?.geometry.dispose(); }
    this.cache.clear();
    this.group.removeFromParent();
  }
}

/**
 * UV-Abbildung des Gold-Master-Trim-Satzes (Streifen aus tools/blender/gm_trim_strips.json). Die Streifen stehen dort in Blender-Zählung (v von unten);
 * glTF und die Textur im Spiel (`flipY = false`) zählen von oben: v = 1 − v_Blender (sonst liest man den Spiegel-Streifen, z. B. Gold-Schnitzerei statt Planke).
 */
const TRIM = {
  hull: { v0: 0.604736, v1: 0.771484, ppm: 910.22, px: 683 }, plain: { v0: 0.019775, v1: 0.06665, ppm: 910, px: 192 }, iron: { v0: 0.473389, v1: 0.598389, ppm: 1024, px: 512 },
  // 4.9.8c-6b: Schnitz-Ranke (Schnitzbrett am Galionsknie; Galions-Schegg unter den Endgame-Figuren)
  carve: { v0: 0.288818, v1: 0.413818, ppm: 1024, px: 512 },
} as const;
export function gmTrimUv(kind: keyof typeof TRIM, um: number, a: number): [number, number] {
  const st = TRIM[kind], eps = 0.6 / st.px, aa = Math.min(1, Math.max(0, a));
  return [(um * st.ppm) / 4096, 1 - (st.v0 + (st.v1 - st.v0) * (eps + aa * (1 - 2 * eps)))];
}
/** UV-Abbildung des prozeduralen Rumpfs (`hullGeometry2`: z · 0,25, y · 0,55) */
export function proceduralHullUv(_kind: 'hull' | 'plain' | 'iron', um: number, a: number): [number, number] { return [um * 0.25, a * 0.55]; }
