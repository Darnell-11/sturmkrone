import { rockForgeKind } from '../graphics/pbrMaterialForge';
import { BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Mesh, MeshBasicMaterial, Sprite, SpriteMaterial, SRGBColorSpace, type Material, type MeshToonMaterial } from 'three';
import type { IslandStyle } from '../data/regions';
import { coastK } from './islandGround';
import { toon } from '../render/toon';
import { markWind } from '../render/wind';
import { clamp01 } from '../core/mathUtil';
import { noMirror } from '../render/planarReflection';

/** Farben und Pflanzen je Region */
export interface StyleKit {
  sand: Material;
  grass: Material;
  /** Flache Wiese auf dem Strandplateau (liegt 2 cm über dem Sand: eigene Tiefenschicht gegen Flimmern in der Ferne) */
  grassCap: Material;
  rock: Material;
  trunk: Material;
  leaf: Material;
  extra: Material | null;
  flora: 'palme' | 'tot' | 'kiefer' | 'kristall';
  rockScale: number;
}

const cache = new Map<IslandStyle, StyleKit>();

export function styleKit(style: IslandStyle): StyleKit {
  const hit = cache.get(style);
  if (hit) return hit;
  let k: Omit<StyleKit, 'grassCap'>;
  const glow = (c: Color) => new MeshBasicMaterial({ color: c });
  switch (style) {
    case 'nebel': k = { sand: toon({ color: 0xc9c2a8, detail: 'sand', slopeRock: rockForgeKind('nebel'), slopeColor: 0x7a7e80, forge: 'sand', rim: 0.1, puddles: 0.75 }), grass: toon({ color: 0x7d8f6a, detail: 'grass', slopeRock: rockForgeKind('nebel'), slopeColor: 0x7a7e80, forge: 'boden', rim: 0.35, puddles: 0.45 }), rock: toon({ color: 0x7a7e80, flatShading: true, detail: 'rock', forge: rockForgeKind('nebel') }), trunk: toon(0x5a4a3a), leaf: toon({ color: 0x6a7a5a, flatShading: true }), extra: null, flora: 'tot', rockScale: 1.1 }; break;
    case 'nord': k = { sand: toon({ color: 0xd8d2c0, detail: 'sand', slopeRock: rockForgeKind('nord'), slopeColor: 0x8a8f96, forge: 'sand', rim: 0.1, puddles: 0.75 }), grass: toon({ color: 0x4f8a52, detail: 'grass', slopeRock: rockForgeKind('nord'), slopeColor: 0x8a8f96, forge: 'boden', rim: 0.35, puddles: 0.45 }), rock: toon({ color: 0x8a8f96, flatShading: true, detail: 'rock', forge: rockForgeKind('nord') }), trunk: toon(0x6a4a2b), leaf: toon({ color: 0x2f6a44, flatShading: true }), extra: null, flora: 'kiefer', rockScale: 1 }; break;
    case 'glut': k = { sand: toon({ color: 0x6e5c52, detail: 'sand', slopeRock: rockForgeKind('glut'), slopeColor: 0x2e2626, forge: 'sand', rim: 0.1, puddles: 0.75 }), grass: toon({ color: 0x86685a, detail: 'grass', slopeRock: rockForgeKind('glut'), slopeColor: 0x2e2626, forge: 'boden', rim: 0.35, puddles: 0.45 }), rock: toon({ color: 0x2e2626, flatShading: true, detail: 'rock', forge: rockForgeKind('glut') }), trunk: toon(0x2a2020), leaf: toon({ color: 0x3a2e2a, flatShading: true }), extra: glow(new Color(5, 1.4, 0.25)), flora: 'tot', rockScale: 1.3 }; break;
    case 'sturm': k = { sand: toon({ color: 0xb8b4a8, detail: 'sand', slopeRock: rockForgeKind('sturm'), slopeColor: 0x5a6070, forge: 'sand', rim: 0.1, puddles: 0.75 }), grass: toon({ color: 0x5a7a6a, detail: 'grass', slopeRock: rockForgeKind('sturm'), slopeColor: 0x5a6070, forge: 'boden', rim: 0.35, puddles: 0.45 }), rock: toon({ color: 0x5a6070, flatShading: true, detail: 'rock', forge: rockForgeKind('sturm') }), trunk: toon(0x4a3a2a), leaf: toon({ color: 0x3e5e4e, flatShading: true }), extra: null, flora: 'kiefer', rockScale: 1.7 }; break;
    case 'schlund': k = { sand: toon({ color: 0x8a86a0, detail: 'sand', slopeRock: rockForgeKind('schlund'), slopeColor: 0x3a3450, forge: 'sand', rim: 0.1, puddles: 0.75 }), grass: toon({ color: 0x5a4a8a, detail: 'grass', slopeRock: rockForgeKind('schlund'), slopeColor: 0x3a3450, forge: 'boden', rim: 0.35, puddles: 0.45 }), rock: toon({ color: 0x3a3450, flatShading: true, detail: 'rock', forge: rockForgeKind('schlund') }), trunk: toon(0x3a3048), leaf: toon({ color: 0x4a3a6a, flatShading: true }), extra: glow(new Color(1.2, 2.6, 4.5)), flora: 'kristall', rockScale: 1.2 }; break;
    // Festland: fette Weiden, heller Kiesstrand, graue Feldsteine
    case 'festland': k = { sand: toon({ color: 0xe9dcb8, detail: 'sand', slopeRock: rockForgeKind('festland'), slopeColor: 0xaaa594, forge: 'sand', rim: 0.1, puddles: 0.75 }), grass: toon({ color: 0x4ca048, detail: 'grass', slopeRock: rockForgeKind('festland'), slopeColor: 0xaaa594, forge: 'boden', rim: 0.35, puddles: 0.45 }), rock: toon({ color: 0xaaa594, flatShading: true, detail: 'rock', forge: rockForgeKind('festland') }), trunk: toon(0x5e4630), leaf: toon({ color: 0x2f8c3c, flatShading: true }), extra: null, flora: 'palme', rockScale: 1 }; break;
    // Sturmklippe: dunkler Basaltkies, karges Moos, schwarzer Fels
    case 'klippe': k = { sand: toon({ color: 0x66666c, detail: 'sand', slopeRock: rockForgeKind('klippe'), slopeColor: 0x3a3c42, forge: 'sand', rim: 0.1, puddles: 0.8 }), grass: toon({ color: 0x5c6c52, detail: 'grass', slopeRock: rockForgeKind('klippe'), slopeColor: 0x3a3c42, forge: 'boden', rim: 0.35, puddles: 0.5 }), rock: toon({ color: 0x3a3c42, flatShading: true, detail: 'rock', forge: rockForgeKind('klippe') }), trunk: toon(0x3e342c), leaf: toon({ color: 0x2e4e3e, flatShading: true }), extra: null, flora: 'kiefer', rockScale: 1.5 }; break;
    // Kreideküste: weißer Kalkstein, heller Kiesstrand, frisches Gras (England)
    case 'kreide': k = { sand: toon({ color: 0xeeeadc, detail: 'sand', slopeRock: rockForgeKind('kreide'), slopeColor: 0xe8e4d8, forge: 'sand', rim: 0.1, puddles: 0.7 }), grass: toon({ color: 0x7fa860, detail: 'grass', slopeRock: rockForgeKind('kreide'), slopeColor: 0xe8e4d8, forge: 'boden', rim: 0.35, puddles: 0.45 }), rock: toon({ color: 0xe8e4d8, flatShading: true, detail: 'rock', forge: rockForgeKind('kreide') }), trunk: toon(0x6a5038), leaf: toon({ color: 0x4e8a46, flatShading: true }), extra: null, flora: 'palme', rockScale: 1.3 }; break;
    // Atoll: fast weißer Korallensand, sattes Grün, rosige Korallenblöcke
    case 'atoll': k = { sand: toon({ color: 0xfaf3e0, detail: 'sand', slopeRock: rockForgeKind('atoll'), slopeColor: 0xe8b0a0, forge: 'sand', rim: 0.1, puddles: 0.75 }), grass: toon({ color: 0x3fb85a, detail: 'grass', slopeRock: rockForgeKind('atoll'), slopeColor: 0xe8b0a0, forge: 'boden', rim: 0.35, puddles: 0.45 }), rock: toon({ color: 0xe8b0a0, flatShading: true, detail: 'rock', forge: rockForgeKind('atoll') }), trunk: toon(0x9a7a4e), leaf: toon({ color: 0x2ab858, flatShading: true }), extra: null, flora: 'palme', rockScale: 0.9 }; break;
    // Weinland: goldener Sand, sonnenverbranntes Gras, Terrakotta-Fels (Frankreich)
    case 'weinland': k = { sand: toon({ color: 0xead2a0, detail: 'sand', slopeRock: rockForgeKind('weinland'), slopeColor: 0xc08a62, forge: 'sand', rim: 0.1, puddles: 0.7 }), grass: toon({ color: 0xb4a24e, detail: 'grass', slopeRock: rockForgeKind('weinland'), slopeColor: 0xc08a62, forge: 'boden', rim: 0.35, puddles: 0.4 }), rock: toon({ color: 0xc08a62, flatShading: true, detail: 'rock', forge: rockForgeKind('weinland') }), trunk: toon(0x6a4a30), leaf: toon({ color: 0x6a8a3a, flatShading: true }), extra: null, flora: 'palme', rockScale: 1.1 }; break;
    // Karibik: heller Korallen-Elfenbeinsand, sattes Smaragd- und Palmengrün, helle Kalksteinfelsen
    default: k = { sand: toon({ color: 0xf3e5c2, detail: 'sand', slopeRock: rockForgeKind('default'), slopeColor: 0xc9c1ab, forge: 'sand', rim: 0.1, puddles: 0.75 }), grass: toon({ color: 0x3fa04c, detail: 'grass', slopeRock: rockForgeKind('default'), slopeColor: 0xc9c1ab, forge: 'boden', rim: 0.35, puddles: 0.45 }), rock: toon({ color: 0xc9c1ab, flatShading: true, detail: 'rock', forge: rockForgeKind('default') }), trunk: toon(0x8a6a42), leaf: toon({ color: 0x1f9446, flatShading: true }), extra: null, flora: 'palme', rockScale: 1 };
  }
  markWind(k.leaf);
  markWind(k.trunk);
  // Wiesendecke und Hügel: wie die Wiese, mit Hangfels der Inselart (4.4A)
  const rockHex = (k.rock as MeshToonMaterial).color.getHex();
  const kit: StyleKit = { ...k, grassCap: toon({ color: (k.grass as MeshToonMaterial).color.getHex(), detail: 'grassCap', rim: 0.35, puddles: 0.45, layer: 0.5, slopeRock: rockForgeKind(style), slopeColor: rockHex, forge: 'boden' }) };
  cache.set(style, kit);
  return kit;
}

/**
 * Strandplateau mit unregelmäßiger Küste und 1–3 Hügeln – aus denselben Werten wie die Laufhöhe (islandGround).
 * hills: Inselkoordinaten.
 */
export interface IslandTerrain { beach: Mesh; hills: Mesh[]; liftAt: (x: number, z: number) => number; refresh: (Hn: (x: number, z: number) => number, bounds: [number, number, number, number][]) => void; refreshSteps: (Hn: (x: number, z: number) => number, bounds: [number, number, number, number][]) => Generator<void> }

/** Gelände einer Insel in einem Zug (die Welt baut es beim Laden so, siehe `islandTerrainSteps`) */
export function islandTerrain(...a: Parameters<typeof islandTerrainSteps>): IslandTerrain {
  const it = islandTerrainSteps(...a);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}

/**
 * Gelände einer Insel in kleinen Teilschritten (Streaming, Phase 4.3A): der Iterator gibt nach je rund 1 500 Eckpunkten ab, damit der
 * WorldStreamer die Arbeit auf mehrere Bilder verteilen kann; das Ergebnis ist Eckpunkt für Eckpunkt dasselbe wie in einem Zug.
 */
export function* islandTerrainSteps(kit: StyleKit, r: number, coast: { a: number; f: number; p: number }[], hills: { x: number; z: number; r: number; h: number }[], grassFrac = 0, rnd: () => number = Math.random, ragged = 0, shelf = 0.25, H: (x: number, z: number) => number = () => 1.3): Generator<void, IslandTerrain> {
  const k = (a: number) => coastK(coast, a);
  /** Polargitter: Ringe t (Anteile des Küstenradius, optional mit Radius je Winkel) und Winkel; Höhe aus H (Inselkoordinaten) */
  const polar = function* (cx: number, cz: number, radiusAt: (a: number) => number, ringT: number[], segs: number, lift: number, flipV = false, edgeW = 0): Generator<void, BufferGeometry> {
    const pos: number[] = [], idx: number[] = [], edge: number[] = [], off: number[] = [];
    let n = 0;
    for (const t of ringT) {
      if (n > 1500) { n = 0; yield; }
      for (let i = 0; i <= segs; i++) {
        n++;
        const a = (i / segs) * Math.PI * 2;
        const full = radiusAt(a);
        const rad = full * t;
        const x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad;
        // Wiesenrand: aEdge 0 … 1 auf den letzten edgeW Metern, die Fläche sinkt dort auf den Sand
        const e = edgeW > 0 ? clamp01((rad - (full - edgeW)) / edgeW) : 0;
        const lo = lift * (1 - 0.85 * e * e);
        pos.push(x, H(x, z) + lo, z);
        off.push(lo);
        edge.push(e);
      }
    }
    const row = segs + 1;
    for (let j = 0; j < ringT.length - 1; j++) for (let i = 0; i < segs; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      if (flipV) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    geo.userData.off = new Float32Array(off);
    geo.setIndex(idx);
    if (edgeW > 0) geo.setAttribute('aEdge', new Float32BufferAttribute(edge, 1));
    geo.computeVertexNormals();
    return geo;
  };
  const rings = (n: number, from = 0, to = 1) => Array.from({ length: n + 1 }, (_, i) => from + (to - from) * (i / n));
  // Strand: Plateau und Böschung bis ins Wasser, Ringe etwa alle 4 m
  // Mega-Inseln (Radius über 250 m, 4.3.6): etwas gröber, sonst wüchse das Netz auf weit über 100 000 Eckpunkte
  const big = r > 250;
  // Kaiser-Zitadellen (über 450 m, 4.5D): Ringe alle 6,5 m, sonst wüchse das Netz auf über 75 000 Eckpunkte
  const nPlateau = Math.max(10, Math.round(r / (r > 450 ? 6.5 : big ? 5 : 4)));
  const segsB = Math.min(big ? 620 : 1e9, Math.max(160, Math.round(r * 1.5)));
  const beachT = [...rings(nPlateau, 0.0001, 1), ...rings(7, 1, 1 + shelf).slice(1)];
  let bg = yield* polar(0, 0, (a) => r * k(a), beachT, segsB, 0, false);
  // Winkelrichtung: Kosinus/Sinus in xz laufen gegen den Uhrzeigersinn von oben gesehen: Dreiecke so drehen, dass die Normale nach oben zeigt
  const probe = bg.attributes.normal;
  if (probe.getY(Math.floor(probe.count / 3)) < 0) bg = yield* polar(0, 0, (a) => r * k(a), beachT, segsB, 0, true);
  const beach = new Mesh(bg, kit.sand);
  const meshes: Mesh[] = [];
  /** Wie hoch die Wiesenfläche über dem Boden liegt (für Wege, die darüber laufen) */
  let capR: ((a: number) => number) | null = null;
  let capEdge = 0;
  const hillEdges = hills.map((h) => Math.min(8, h.r * 0.22));
  const liftAt = (x: number, z: number): number => {
    let l = 0;
    if (capR) {
      const full = capR(Math.atan2(z, x)), rad = Math.hypot(x, z);
      if (rad < full) { const e = clamp01((rad - (full - capEdge)) / capEdge); l = 0.15 * (1 - 0.85 * e * e); }
    }
    hills.forEach((h, i) => {
      const rad = Math.hypot(x - h.x, z - h.z);
      if (rad < h.r) { const e = clamp01((rad - (h.r - hillEdges[i])) / hillEdges[i]); l = Math.max(l, 0.19 * (1 - 0.85 * e * e)); }
    });
    return l;
  };
  // Grasfläche mit eigener, unregelmäßiger Kante auf dem Strandplateau – jetzt mit Relief
  if (grassFrac > 0.2) {
    const seed = rnd() * 100;
    const lobes = 2 + Math.floor(rnd() * 2);
    const radiusAt = (a: number) => {
      // ragged: große Buchten und Zungen im Wiesenrand – jede Insel bekommt ihren eigenen Umriss statt eines Kreises
      const wobble = 1 + 0.08 * Math.sin(a * 5 + seed) + 0.05 * Math.sin(a * 11 + seed * 2) + 0.03 * Math.sin(a * 23 + seed * 3)
        + ragged * (0.2 * Math.sin(a * lobes + seed * 1.7) + 0.13 * Math.sin(a * (lobes + 1) - seed * 0.9) + 0.07 * Math.sin(a * 7 + seed * 2.3));
      return r * k(a) * Math.min(0.95, grassFrac * wobble);
    };
    const nG = Math.max(10, Math.round(r * grassFrac / (big ? 3.4 : 2.4)));
    const segsG = Math.min(big ? 680 : 1e9, Math.max(150, Math.round(r * 2.2)));
    const edgeW = Math.min(9, Math.max(4.5, r * 0.11));
    capR = radiusAt; capEdge = edgeW;
    let gg = yield* polar(0, 0, radiusAt, rings(nG, 0.0001, 1), segsG, 0.15, false, edgeW);
    const pn = gg.attributes.normal;
    if (pn.getY(Math.floor(pn.count / 3)) < 0) gg = yield* polar(0, 0, radiusAt, rings(nG, 0.0001, 1), segsG, 0.15, true, edgeW);
    const cap = new Mesh(gg, kit.grassCap);
    cap.receiveShadow = true;
    meshes.push(cap);
  }
  for (const h of hills) {
    // gleiche Höhe wie die Laufhöhe (Hügelprofil und Relief), vom Fuß zur Kuppe
    const nH = Math.max(14, Math.round(h.r / 3));
    const hEdge = Math.min(8, h.r * 0.22); // gleiche Rechnung wie hillEdges oben
    let hg = yield* polar(h.x, h.z, () => h.r, rings(nH, 0.0001, 1), 72, 0.19, false, hEdge);
    const hn = hg.attributes.normal;
    if (hn.getY(Math.floor(hn.count / 3)) < 0) hg = yield* polar(h.x, h.z, () => h.r, rings(nH, 0.0001, 1), 72, 0.19, true, hEdge);
    const m = new Mesh(hg, kit.grassCap);
    m.receiveShadow = true;
    meshes.push(m);
  }
  /**
   * Gelände-Mesh an eingeebnete Standflächen anpassen (nach dem Aufbau der Insel, wenn alle Bauten stehen): jeder Eckpunkt bekommt die neue
   * Bodenhöhe (ohne Wiesendecke) plus seinen alten Abstand zum Boden (Wiesendecke, Rand). Danach neue Normalen und Hüllkugeln.
   * `bounds`: nur Eckpunkte innerhalb dieser Rechtecke (Insel-Koordinaten, [x0, z0, x1, z1]) werden angefasst.
   */
  const refreshSteps = function* (Hn: (x: number, z: number) => number, bounds: [number, number, number, number][]): Generator<void> {
    for (const mesh of [beach, ...meshes]) {
      const g = mesh.geometry, pa = g.attributes.position, off = g.userData.off as Float32Array | undefined;
      if (!off) continue;
      let touched = false;
      for (let i = 0; i < pa.count; i++) {
        if ((i & 8191) === 8191) yield;
        const x = pa.getX(i), z = pa.getZ(i);
        let inB = false;
        for (const b of bounds) if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3]) { inB = true; break; }
        if (!inB) continue;
        const y = Hn(x, z) + off[i];
        if (Math.abs(y - pa.getY(i)) > 1e-4) { pa.setY(i, y); touched = true; }
      }
      if (touched) { pa.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox(); }
      yield;
    }
  };
  const refresh = (Hn: (x: number, z: number) => number, bounds: [number, number, number, number][]) => { for (const _ of refreshSteps(Hn, bounds)) { /* in einem Zug */ } };
  return { beach, hills: meshes, liftAt, refresh, refreshSteps };
}

const KIND_LABEL: Record<string, string> = { town: 'Hafenstadt', harbor: 'Hafen', camp: 'Lager', ruin: 'Ruine', quiet: '', treasure: 'Schatzinsel', lighthouse: 'Leuchtturm', boss: 'Boss', marinefort: 'Marine-Festung', citadel: 'Festungsinsel' };

/** Schwebendes Namensschild über einer Insel (wie in 1.0): Name, Art und Stufe */
export function islandLabel(name: string, kind: string, level?: number, kindLabel?: string, owner?: string): Sprite {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d')!;
  const sub = [kindLabel ?? KIND_LABEL[kind] ?? '', owner ?? '', level ? `Stufe ${level}` : ''].filter(Boolean).join(' · ');
  g.textAlign = 'center';
  g.lineJoin = 'round';
  // lange Namen („Festung Nordwacht“) wurden am Rand abgeschnitten: Schrift so weit verkleinern, dass sie passt
  let size = 54;
  g.font = `800 ${size}px "Alegreya Sans", sans-serif`;
  while (g.measureText(name).width > 480 && size > 28) { size -= 2; g.font = `800 ${size}px "Alegreya Sans", sans-serif`; }
  g.lineWidth = 10; g.strokeStyle = 'rgba(18,30,48,0.85)';
  g.strokeText(name, 256, 62);
  g.fillStyle = '#FFF3D0';
  g.fillText(name, 256, 62);
  if (sub) {
    g.font = '700 32px "Alegreya Sans", sans-serif';
    g.lineWidth = 7;
    g.strokeText(sub, 256, 108);
    g.fillStyle = kind === 'camp' || kind === 'boss' || kind === 'ruin' || kind === 'citadel' ? '#FFB49A' : '#CFEFFF';
    g.fillText(sub, 256, 108);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  // 6.0: Schrift spiegelt sich nicht im Meer
  const s = noMirror(new Sprite(new SpriteMaterial({ map: t, depthWrite: false, transparent: true, fog: false, toneMapped: false })));
  s.scale.set(32, 8, 1);
  s.renderOrder = 5;
  s.userData.noOutline = true;
  return s;
}
