// Spalten der Mega-Inseln (4.3.6): Kanäle, Lavaspalten, Klüfte und Meeresarme quer durch eine Insel, überspannt von Brücken.
// Der Boden sinkt entlang des Linienzugs auf die Sohle (Einebnung mit fester Höhe über `WalkIsland.addPad`): unter dem Meeresspiegel füllt das Meer die
// Spalte von selbst, Lava liegt als glühendes Band auf einer trockenen Sohle. Hindernisse sperren die Ränder (auch für die Wegfindung der Gegner);
// nur an den Übergängen bleiben die Sperren offen: dort spannt sich eine freistehende Brücke über die durchgehend ausgehobene Spalte, getragen von einem
// Laufdeck (`WalkIsland.decks`, 4.4A), das nur die Laufhöhe ändert. Alles in Teilschritten (Streaming).
import { BufferGeometry, Float32BufferAttribute, Mesh, type Group, type Material } from 'three';
import type { IslandDef, IslandStyle } from '../data/regions';
import type { RiftDef } from '../data/settlements';
import { markShared } from '../render/dispose';
import { harborMaterial, toon } from '../render/toon';
import type { GlowPlaced } from '../render/glow';
import { bridge600, railOf } from './islands600/bridge600';
import { lavaAt, lavaMaterial } from './islands600/lavaSkin';
import { terrainMats } from './islands600/mats600';
import type { Placer600 } from './islands600/place600';
import { boxBlocker, coastK, type Blocker, type WalkIsland } from './islandGround';
import { clamp01 } from '../core/mathUtil';
import { RIFT_GAP, inCrossing, pointAt, polyLength, riftBlockHalf, riftHalf, riftNeck, riftWallOff } from './riftMath';

export { RIFT_GAP, inCrossing, pointAt, polyLength, riftBlockHalf, riftWallOff };

/**
 * Sohle je Art (Höhe über dem Meeresspiegel; negativ = das Meer füllt die Spalte), Böschung hinter der Wand und Farbe der Ränder. Die Böschung bleibt
 * schmal und liegt unter der Mauerkrone: früher reichte der Aushub 2 – 4 m über die Wand hinaus, ein begehbarer Graben neben der Spalte.
 */
export const RIFT_LOOK: Record<RiftDef['kind'], { floor: number; blend: number; wall: string; bridge: string }> = {
  kanal: { floor: -1.8, blend: 0.8, wall: '#8C847A', bridge: 'holz' },
  sund: { floor: -2.8, blend: 1, wall: '#6E6A62', bridge: 'ruine' },
  kluft: { floor: -4.2, blend: 1, wall: '#C8C2B4', bridge: 'stein' },
  lava: { floor: 0.2, blend: 0.8, wall: '#2A2428', bridge: 'obsidian' },
};

/** Brückendeck (`islands600/bridge600.ts`): halbe Breite der begehbaren Fahrbahn zwischen den Brüstungen und Oberkante über dem Ursprung */
export const BRIDGE_DECK_HW = 2.25;
export const BRIDGE_DECK_TOP = 0.115;
/** Breite Brücken (`RiftDef.wide`, Kaiser-Inseln): Fahrbahn 9,2 statt 4,6 m – das Laufdeck wächst mit */
export const BRIDGE_WIDE_K = 2.02;

/** Höhe des glühenden Lavabands über der Sohle: sichtbar über der Geländedecke der Sohle (vorher 0,12 m, lag darunter) */
const LAVA_LIFT = 0.42;
/** Mauerkrone über dem natürlichen Boden: über der Wiesendecke (sonst ragt das Gras in Zacken über die Krone) */
const CAP_LIFT = 0.3;

/** Ruhiges Rauschen 0 … 1 aus einer Zahl (Lage entlang der Spalte): fest je Insel, ohne Zufallsfolge */
const hash01 = (k: number): number => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** Kaimauer je Mauerfarbe (geteilt, bleibt über das Streaming hinweg bestehen) */
const quays = new Map<string, Material>();
const quayOf = (c: string): Material => { let m = quays.get(c); if (!m) quays.set(c, (m = markShared(harborMaterial(toon({ color: c, detail: 'stone', flatShading: true, forge: 'mauerwerk' }), { env: 0.48, grime: -0.62 })))); return m; };

/** Weiches Rauschen 0 … 1 über Lauflänge und Höhe der gewachsenen Felsufer: fest je Insel und Seite */
const bank = (sd: number, u: number, v: number): number => {
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), h = (x: number, y: number) => hash01(sd + x * 1.37 + y * 7.91);
  return (h(i, j) * (1 - p) + h(i + 1, j) * p) * (1 - q) + (h(i, j + 1) * (1 - p) + h(i + 1, j + 1) * p) * q;
};
/** Bodenstreifen an der Kante gewachsener Ufer: Abstand landeinwärts (m) und Lage über dem Gelände (m); die letzte Reihe taucht darunter */
const LIP: readonly (readonly [number, number])[] = [[0.3, 0.012], [0.7, 0.012], [1.05, 0.008], [1.35, -0.25]];

export interface RiftBuild { glows: GlowPlaced[]; vents: { x: number; y: number; z: number }[] }

export type LateStep = (top: (x: number, z: number) => number, soil: (x: number, z: number, out: number[]) => void) => Generator<void>;
export interface RiftOpts {
  group: Group;
  def: IslandDef;
  walk: WalkIsland;
  rifts: readonly RiftDef[];
  /** Bodenhöhe (Inselkoordinaten) */
  hAt: (x: number, z: number) => number;
  /** Bauschritte nach dem Geländenetz; `top` = Endhöhe des Geländes ohne den Einschnitt der Spalte, −∞ im offenen Wasser; `soil` = Farbe und Trockenheit des Bodens daneben */
  late: LateStep[];
  block: (b: Blocker) => void;
  rnd: () => number;
  /** Bausteine der Insel: Brücken aus aneinandergesetzten Jochen */
  place: Placer600;
  /** Netze, die beim Verschmelzen eigene Netze bleiben */
  keep: Set<Mesh>;
  style: IslandStyle;
  /** Lage im Landesinneren (Feld `q` des Höhenfelds): Erdton der Felslippe wie im Gelände daneben */
  inland: (x: number, z: number) => number;
}

const STEP = 3;
const _p = { x: 0, z: 0, dx: 0, dz: 0 };
/** Abschnittsgrenzen entlang einer Spalte: 3 m, an den runden Enden eines Beckens enger */
function stops(r: RiftDef, total: number): number[] {
  const out = [0];
  for (let s = 0; s < total;) { s = Math.min(total, s + (r.form === 'becken' && Math.min(s, total - s) < 14 ? 1 : STEP)); out.push(s); }
  return out;
}

/**
 * Spalten einer Insel bauen (vor den Siedlungen, damit ihre Einebnungen gewinnen): Sohle, Randsperren, Kaimauern bzw. Felsränder, Lavaband mit Glut und
 * Dampf, Brücken an den Übergängen. Gibt nach jedem Abschnitt ab.
 */
export function* buildRiftsSteps(o: RiftOpts): Generator<void, RiftBuild> {
  const { def, walk } = o;
  const out: RiftBuild = { glows: [], vents: [] };
  const E = (lx: number, lz: number) => def.r * coastK(walk.coast, Math.atan2(lz, lx));
  for (const rift of o.rifts) {
    const L = RIFT_LOOK[rift.kind];
    const total = polyLength(rift.pts);
    // Ränder: Kaimauern und Ruinenmauern als Mauerwerk, Lava- und Kreidekluft als nackter Fels (Basalt, Kalk) – ohne Moos und Fugen
    // 6.0: Meeresarme und Lagunen haben gewachsene Felsufer, ebenso Kanäle vor der ersten und hinter der letzten Brücke (dort endet die Kaimauer);
    // nur Gräben ohne `form` (Kaiser-Zitadellen) fassen ihr Wasser ringsum in Quadern
    const wild = rift.kind === 'lava' || rift.kind === 'kluft' || (rift.kind === 'sund' && !!rift.form), quay0 = Math.min(...rift.cross) * total - 38, quay1 = Math.max(...rift.cross) * total + 38;
    const rock = (s: number): boolean => wild || (!!rift.form && (s < quay0 || s > quay1));
    // (Rückstreuung wie an allen Inselmauern: ohne sie stand die Kaimauer im Schatten marineblau neben warmem Pflaster)
    const quayMat: Material | null = wild ? null : quayOf(L.wall);
    // 1. Sohle und Randsperren in Abschnitten von 3 m. Die Sohle läuft auch unter den Brücken durch (4.4A: kein Erddamm mehr, die Brücke
    //    schwebt); nur die Sperren lassen die Brückenstelle frei – dort trägt das Laufdeck der Brücke (`walk.decks`)
    const cuts = stops(rift, total);
    for (let c = 1; c < cuts.length; c++) {
      const sm = (cuts[c - 1] + cuts[c]) / 2, step = cuts[c] - cuts[c - 1], hL = riftHalf(rift, sm, total, 1), hR = riftHalf(rift, sm, total, -1), mid = (hL - hR) / 2;
      if (hL + hR < 1.2) continue;
      pointAt(rift.pts, sm, _p);
      const dist = Math.hypot(_p.x, _p.z);
      if (dist > E(_p.x, _p.z) * 1.04) continue;
      const yaw = Math.atan2(_p.dx, _p.dz);
      const mx = def.x + _p.x - _p.dz * mid, mz = def.z + _p.z + _p.dx * mid;
      walk.addPad?.(mx, mz, 2 * riftWallOff(hL + hR), step + 0.8, yaw, L.blend, false, L.floor);
      if (!inCrossing(rift, total, sm)) o.block(boxBlocker(mx, mz, 2 * riftBlockHalf(hL + hR), step + 0.3, yaw));
    }
    yield;
    // 2. Ränder: Kaimauern (Kanal), Felswände (Kluft, Sund), Basalt (Lava) – von der Sohle bis zur natürlichen Bodenhöhe, oben eine Mauerkrone über der
    //    schmalen Böschung hinter der Wand
    const lavaPos: number[] = [];
    const lavaIdx: number[] = [];
    const lavaCol: number[] = [];
    const seed = total * 0.37 + rift.w;
    // Uferpunkt bei Bogenlänge s: x, z und die Richtung landeinwärts (bei gleich breiten Spalten genau quer zur Laufrichtung)
    const edge = (s: number, side: number, out: number[]) => {
      pointAt(rift.pts, s, _p);
      const h = side * (riftHalf(rift, s, total, side) + 0.2);
      out[0] = _p.x - _p.dz * h; out[1] = _p.z + _p.dx * h; out[2] = -_p.dz * side; out[3] = _p.dx * side;
      if (!rift.form) return;
      const a = Math.max(0, s - 0.7), b = Math.min(total, s + 0.7), k = (riftHalf(rift, b, total, side) - riftHalf(rift, a, total, side)) / Math.max(0.1, b - a), l = Math.hypot(1, k);
      out[2] = (-_p.dz * side - _p.dx * k) / l; out[3] = (_p.dx * side - _p.dz * k) / l;
    };
    // Die Netze der Ufer entstehen erst nach dem Gelände (`late`): Brückenköpfe, Häuser und Straßen ebnen den Rand später noch ein. Mit der Höhe davor lag die
    // Lippe bis 0,8 m unter der Bodenkante – durch den Schlitz sah man unter der Insel hindurch das Meer (helles Dreieck neben den Brücken)
    o.late.push(function* (hTop, soil) {
      // Bodenhöhe an der Oberkante: liegt der Punkt noch auf der Sohle (sie reicht in Kurven bis 1,2 m hinter die Wand), zählt der erste Boden dahinter –
      // sonst fehlte dort auf 10 – 30 cm die ganze Wand, und man sah durch den Spalt aufs Meer
      const rim = (x: number, z: number, ux: number, uz: number): number => {
        const y = hTop(x, z);
        if (y > L.floor + 0.3) return y;
        for (let w = 0.15; w < 1.3; w += 0.15) { const b = hTop(x + ux * w, z + uz * w); if (b > L.floor + 0.6) return b; }
        return y;
      };
      const posQ: number[] = [], idxQ: number[] = [];
      const e0 = [0, 0, 0, 0], e1 = [0, 0, 0, 0];
      for (let c = 1; c < cuts.length; c++) {
        const s = cuts[c - 1], s1 = cuts[c];
        const sm = (s + s1) / 2;
        // unter einer Brücke laufen Wand und Lava weiter; nur die Mauerkrone fehlt dort (die Widerlager liegen darauf)
        const under = inCrossing(rift, total, sm);
        pointAt(rift.pts, s, _p);
        const ax = _p.x, az = _p.z;
        pointAt(rift.pts, s1, _p);
        const bx = _p.x, bz = _p.z;
        if (Math.hypot(ax, az) > E(ax, az) * 1.02 && Math.hypot(bx, bz) > E(bx, bz) * 1.02) continue;
        // gewachsene Felsufer entstehen am Stück (`banks`)
        if (rock(sm)) continue;
        const capW = L.blend + 0.4, pos = posQ, idx = idxQ;
        for (const side of [-1, 1]) {
          edge(s, side, e0); edge(s1, side, e1);
          const [p0x, p0z, u0x, u0z] = e0, [p1x, p1z, u1x, u1z] = e1;
          const top0 = rim(p0x, p0z, u0x, u0z), top1 = rim(p1x, p1z, u1x, u1z);
          if (!Number.isFinite(top0) || !Number.isFinite(top1)) continue;
          const y0 = Math.max(top0, L.floor) + CAP_LIFT, y1 = Math.max(top1, L.floor) + CAP_LIFT;
          let v = pos.length / 3;
          // senkrechte Wand: zwei Dreiecke von der Sohle (etwas tiefer) bis knapp über den Boden
          pos.push(p0x, L.floor - 0.6, p0z, p1x, L.floor - 0.6, p1z, p1x, y1, p1z, p0x, y0, p0z);
          // (Vorderseite zum Wasser: bis 6.0 lag sie landeinwärts – die ferne Wand fehlte und zeigte das Meer unter der Insel, die nahe stand blauschwarz da)
          if (side > 0) idx.push(v, v + 2, v + 1, v, v + 3, v + 2); else idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
          // Mauerkrone nach außen über die Böschung (nach oben gewandt), außen auf natürlicher Bodenhöhe
          if (under) continue;
          const q0x = p0x + u0x * capW, q0z = p0z + u0z * capW, q1x = p1x + u1x * capW, q1z = p1z + u1z * capW;
          const h0 = hTop(q0x, q0z), h1 = hTop(q1x, q1z), o0 = h0 > L.floor + 0.3 ? h0 : top0, o1 = h1 > L.floor + 0.3 ? h1 : top1;
          if (!Number.isFinite(o0) || !Number.isFinite(o1)) continue;
          v = pos.length / 3;
          pos.push(p0x, y0, p0z, p1x, y1, p1z, q1x, Math.max(o1, L.floor) + CAP_LIFT, q1z, q0x, Math.max(o0, L.floor) + CAP_LIFT, q0z);
          if (side > 0) idx.push(v, v + 2, v + 1, v, v + 3, v + 2); else idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
        }
      }
      if (posQ.length && quayMat) {
        const g = new BufferGeometry();
        g.setAttribute('position', new Float32BufferAttribute(posQ, 3));
        g.setIndex(idxQ);
        g.computeVertexNormals();
        const wall = new Mesh(g, quayMat);
        wall.name = 'insel:spaltmauer'; wall.receiveShadow = true;
        o.group.add(wall);
      }
      if (wild || rift.form) {
        // gewachsene Felsufer: je Seite eine durchgehende Wand mit Vorsprüngen und Bänken (immer zum Wasser hin: die Sperren am Rand bleiben gültig) und oben
        // ein Bodenstreifen, der flach auf dem Gelände liegt – gleiche Farbe, Trockenheit und Neigung wie daneben. (Überhöht lag er als glatter Wulst am Ufer
        // und verschluckte Kiesel und Gras.) Zwischen Wand und Boden bricht die Kante hart, sie ist ausgewaschen und springt im Grundriss
        const basalt = rift.kind === 'lava', nC = Math.max(8, Math.round(total / 0.5)), pos: number[] = [], col: number[] = [], hv: number[] = [], up: number[] = [], idx: number[] = [], bottom = L.floor - 0.6, c0 = [0, 0, 0, 0], dull = o.style === 'glut' || o.style === 'schlund' ? 0 : 0.75;
        let peak = L.floor;
        for (let q = 0; q <= 60; q++) { pointAt(rift.pts, (q / 60) * total, _p); const y = hTop(_p.x, _p.z); if (Number.isFinite(y)) peak = Math.max(peak, y); }
        const J = Math.max(5, Math.min(15, Math.round((peak - bottom) / 0.5))), R = J + 2 + LIP.length;
        for (const side of [-1, 1]) {
          let on = false; const sd = seed + side * 7.3;
          for (let i = 0; i <= nC; i++) {
            if ((i & 31) === 31) yield;
            const s = (i / nC) * total;
            edge(s, side, e0);
            const [x, z, ux, uz] = e0, top = rim(x, z, ux, uz);
            if (!Number.isFinite(top) || Math.hypot(x, z) > E(x, z) * 1.03 || !(wild || s < quay0 + 2.2 || s > quay1 - 2.2)) { on = false; continue; }
            let bridge = 0; for (const t of rift.cross) bridge = Math.max(bridge, clamp01(1 - (Math.abs(s - t * total) - RIFT_GAP * (rift.wide ? 2 : 1)) / 3));
            // am Anschluss an die Kaimauer verschwindet der Fels dahinter; in engen Spitzen bleibt er flach
            const fade = (wild ? 1 : clamp01(Math.max(quay0 + 1.2 - s, s - quay1 + 1.2) / 3)), amp = fade * Math.min(1, riftHalf(rift, s, total, side) / 3), T = Math.max(top, L.floor), v = pos.length / 3;
            const crestY = T - 0.02 - 0.07 * bridge - (1 - bridge) * fade * (0.02 + 0.1 * bank(sd + 3, s / 1.1, 0));
            for (let j = 0; j <= J; j++) {
              const k = j / J, y = bottom + (crestY - bottom) * k, crest = 1 - (0.62 + 0.38 * bridge) * k ** 5; // die Oberkante springt im Grundriss vor und zurück, am Widerlager nicht
              // Basalt steht in Säulen, Kalk liegt in Bänken
              const n = basalt ? bank(sd, s / 1.7, y / 5) * 0.55 + bank(sd + 1, s / 6, y / 2.4) * 0.45 : bank(sd, s / 4.2, y / 1.15) * 0.62 + bank(sd + 1, s / 1.6, y / 0.8) * 0.38;
              const d = 0.07 - 0.12 * fade - amp * crest * (0.55 * (1 - k) ** 2 + 0.95 * n);
              pos.push(x + ux * d, y, z + uz * d);
            }
            // (Kante doppelt: eigene Normalen für Wand und Boden)
            pos.push(pos[pos.length - 3], crestY, pos[pos.length - 1]);
            for (const [w, h] of LIP) { const X = x + ux * w, Z = z + uz * w, y = hTop(X, Z); pos.push(X, (y > L.floor + 0.3 ? y : T) + h - 0.08 * bridge, Z); }
            // Farbe und Neigung des Geländes gleich hinter dem Streifen
            const gx = x + ux * 1.4, gz = z + uz * 1.4, g0 = hTop(gx, gz), rise = (a: number, b: number): number => { const y = hTop(gx + a * 0.8, gz + b * 0.8), r = (y - g0) / 0.8; return y > L.floor + 0.3 && g0 > L.floor + 0.3 && Math.abs(r) < 0.8 ? r : 0; };
            soil(gx, gz, c0); up.push(-rise(1, 0), -rise(0, 1), -ux, -uz);
            const inl = dull * clamp01((o.inland(x, z) - 30) / 45), b = 0.86 + 0.12 * bank(sd + 9, s / 5, 0);
            for (let j = 0; j < R; j++) { if (j > J) col.push(c0[0], c0[1], c0[2]); else col.push(b * 0.9 * (1 - 0.36 * inl), b * 0.87 * (1 - 0.4 * inl), b * 0.84 * (1 - 0.5 * inl)); hv.push(c0[3]); }
            if (on) for (let j = 0; j < R - 1; j++) { if (j === J) continue; const a = v - R + j, c = v + j; if (side > 0) idx.push(a, c + 1, c, a, a + 1, c + 1); else idx.push(a, c, c + 1, a, c + 1, a + 1); }
            on = true;
          }
        }
        if (idx.length) {
          const g = new BufferGeometry();
          g.setAttribute('position', new Float32BufferAttribute(pos, 3));
          g.setAttribute('color', new Float32BufferAttribute(col, 3));
          g.setAttribute('aSkHv', new Float32BufferAttribute(hv, 1));
          g.setIndex(idx);
          g.computeVertexNormals();
          // Bodenstreifen: Neigung des Geländes, an der Kante leicht zum Wasser gerundet
          const nor = g.getAttribute('normal');
          for (let c = 0; c < up.length / 4; c++) for (let j = J + 1; j < R; j++) {
            const e = j === J + 1 ? 0.45 : 0, nx = up[c * 4] + up[c * 4 + 2] * e, nz = up[c * 4 + 1] + up[c * 4 + 3] * e, l = Math.hypot(nx, 1, nz);
            nor.setXYZ(c * R + j, nx / l, 1 / l, nz / l);
          }
          const wall = new Mesh(g, terrainMats(o.style).ground);
          wall.name = 'insel:spaltufer'; wall.castShadow = wall.receiveShadow = true; wall.userData.noOutline = true;
          o.group.add(wall); o.keep.add(wall);
        }
      }
    });
    if (rift.kind === 'lava') {
      // Glut mit treibenden Schollen (`lavaSkin`): ein Netz über die ganze Spalte, von Ufer zu Ufer (gerade Spaltenzahl: die Strommitte liegt auf einer Kante)
      const D = 1.2, wMax = Math.max(...cuts.map((q) => riftHalf(rift, q, total, 1) + riftHalf(rift, q, total, -1))), C = 2 * Math.max(3, Math.ceil(wMax / D / 2)), y = L.floor + LAVA_LIFT, nS = Math.ceil(total / D);
      let on = false;
      for (let i = 0; i <= nS; i++) {
        if ((i & 63) === 63) yield;
        const q = (i / nS) * total;
        pointAt(rift.pts, q, _p);
        const { x, z } = _p, nx = -_p.dz, nz = _p.dx;
        if (Math.hypot(x, z) > E(x, z) * 1.02) { on = false; continue; }
        const l = riftHalf(rift, q, total, 1) + 0.15, r = riftHalf(rift, q, total, -1) + 0.15, v = lavaPos.length / 3;
        for (let k = 0; k <= C; k++) {
          const o1 = -r + ((l + r) * k) / C;
          lavaPos.push(x + nx * o1, y, z + nz * o1); lavaAt(lavaCol, q + seed, o1, 1 - Math.abs((k / C) * 2 - 1), 0.95);
        }
        if (on) for (let k = 0; k < C; k++) { const a = v - C - 1 + k, b = v + k; lavaIdx.push(a, a + 1, b + 1, a, b + 1, b); }
        on = true;
      }
    }
    if (lavaPos.length) {
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(lavaPos, 3));
      g.setAttribute('color', new Float32BufferAttribute(lavaCol, 3));
      g.setIndex(lavaIdx);
      g.computeVertexNormals();
      const band = new Mesh(g, lavaMaterial());
      band.name = 'insel:lavaband'; band.userData.noOutline = true;
      band.castShadow = false;
      o.group.add(band); o.keep.add(band);
      // Glut und Dampf entlang der Spalte
      for (let s = 10; s < total; s += 26) {
        if (inCrossing(rift, total, s)) continue;
        pointAt(rift.pts, s, _p);
        out.glows.push({ kind: 'fire', x: _p.x, y: L.floor + LAVA_LIFT + 0.2, z: _p.z, ground: L.floor + LAVA_LIFT + 0.03, size: 0.9, pool: 7 });
        if (((s / 26) | 0) % 2 === 0) out.vents.push({ x: def.x + _p.x, y: L.floor + LAVA_LIFT + 0.4, z: def.z + _p.z });
      }
    }
    yield;
    // 3. Brücken an den Übergängen: quer zur Spalte, so lang, dass sie beide Böschungen überspannen. Jedes Ende liegt auf der natürlichen Bodenhöhe
    //    seiner Seite (die Brücke neigt sich, wenn die Ufer verschieden hoch sind); das Deck ist ein Laufdeck über der ausgehobenen Spalte.
    for (const t of rift.cross) {
      pointAt(rift.pts, t * total, _p);
      const cx = _p.x, cz = _p.z;
      const yaw = Math.atan2(_p.dx, _p.dz) + Math.PI / 2;
      const len = riftNeck(rift) + 2 * (L.blend + 1) + 2;
      const ex = Math.sin(yaw) * len * 0.5, ez = Math.cos(yaw) * len * 0.5;
      // Brückenköpfe: waagrechter Absatz über die ganze Breite, damit kein Joch am Hang mit einer Ecke in der Luft hängt
      const wide = rift.wide ? 11 : 6;
      for (const s of [-1, 1]) walk.addPad?.(def.x + cx + s * ex * 1.02, def.z + cz + s * ez * 1.02, wide, 2.4, yaw, 3.5, false);
      const hA = o.hAt(cx - ex, cz - ez), hB = o.hAt(cx + ex, cz + ez);
      const yA = Number.isFinite(hA) ? hA : 1.3, yB = Number.isFinite(hB) ? hB : 1.3;
      if (bridge600(o.place, { x: cx, z: cz, yaw, len, y0: yA, y1: yB, wide: !!rift.wide, look: rift.bridge ?? L.bridge })) {
        const rail = railOf(!!rift.wide), cr = Math.cos(yaw), sr = Math.sin(yaw);
        for (const sx of [-1, 1]) o.block(boxBlocker(def.x + cx + sx * rail.x * cr, def.z + cz - sx * rail.x * sr, rail.w, len, yaw));
        (walk.decks ??= []).push({ x: def.x + cx, z: def.z + cz, hw: BRIDGE_DECK_HW * (rift.wide ? BRIDGE_WIDE_K : 1), hl: len / 2, yaw, y0: yA + BRIDGE_DECK_TOP, y1: yB + BRIDGE_DECK_TOP, r2: (len / 2 + BRIDGE_DECK_HW + 1) ** 2 });
      }
      yield;
    }
  }
  return out;
}
