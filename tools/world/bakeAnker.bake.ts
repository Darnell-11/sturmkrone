// Ankerglück 4.9.6e: Höhenfeld, Flächenarten und Bauplätze vorab backen (das Spiel lädt sie erst nach dem Hauptmenü).
//
//   npx vitest run --config tools/world/vitest.bake.config.ts --root .
//
// schreibt
//   public/assets/world/harbor_496d/anker/terrain.bin   Höhen (cm) und Masken im 1-m-Raster
//   public/assets/world/harbor_496d/anker/layout.json   Bauplätze, Patios, Fußböden der begehbaren Bauten
//   src/data/ankerBaked.ts                              Küsten-Tabelle und grobes Höhenraster (im Paket: Schiffe, Brandung, Titelbild vor dem Menü)
import { test } from 'vitest';
import { writeFileSync } from 'node:fs';
import {
  ankerField, ankerCoastLut, ankerLots, ankerPatios, lotPoly, pointInPoly, polyDist, segDist, fbm,
  ANKER_TERRACES, ANKER_LANES, ANKER_TOWN_BASE, ANKER_PIRATE_ZONE, ANKER_CAPE_PAVE, COAST_LUT_N, type Lot,
} from '../../src/data/ankerIsland';

const OUT = 'public/assets/world/harbor_496d/anker/';
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const sstep = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

test('Ankerglück backen', () => {
  const t0 = performance.now();
  const F = ankerField();
  const { nx, nz, x0, z0 } = F, n = nx * nz;
  const h = Float32Array.from(F.h);
  const lots = ankerLots();

  // ---- Fußböden der begehbaren Bauten: eben auf Höhe des höchsten Punkts vor der Fassade (höchstens 1,2 m über der Fassadenmitte) ----
  const H = (x: number, z: number) => {
    const fx = x - x0, fz = z - z0, i = clamp(Math.floor(fx), 0, nx - 2), j = clamp(Math.floor(fz), 0, nz - 2), tx = fx - i, tz = fz - j, k = j * nx + i;
    return (F.h[k] * (1 - tx) + F.h[k + 1] * tx) * (1 - tz) + (F.h[k + nx] * (1 - tx) + F.h[k + nx + 1] * tx) * tz;
  };
  const floors: Record<string, number> = {};
  for (const l of lots) {
    if (l.kind !== 'taverne' && l.kind !== 'schmiede' && l.kind !== 'kathedrale') continue;
    const P = lotPoly(l), [ax, az] = P[0], [bx, bz] = P[1];
    const L = Math.hypot(bx - ax, bz - az), ox = (bz - az) / L, oz = -(bx - ax) / L;
    // nach außen: weg von der Mitte des Bauplatzes
    const sgn = (l.x - (ax + bx) / 2) * ox + (l.z - (az + bz) / 2) * oz > 0 ? -1 : 1;
    let mx = -Infinity;
    for (let t = 0.12; t <= 0.88; t += 0.04) mx = Math.max(mx, H(ax + (bx - ax) * t + ox * sgn * 1.2, az + (bz - az) * t + oz * sgn * 1.2));
    const mid = H((ax + bx) / 2 + ox * sgn * 1.2, (az + bz) / 2 + oz * sgn * 1.2);
    const y = l.kind === 'kathedrale' ? Math.round(H(l.x, l.z) * 100) / 100 : Math.round(Math.min(mx, mid + 1.2) * 100) / 100;
    floors[l.id] = y;
    const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
    for (let j = Math.floor(Math.min(...zs) - z0); j <= Math.ceil(Math.max(...zs) - z0); j++) for (let i = Math.floor(Math.min(...xs) - x0); i <= Math.ceil(Math.max(...xs) - x0); i++) {
      const x = x0 + i, z = z0 + j;
      // innen liegt das Gelände 0,4 m unter dem Boden des Baus (der eigene Bodenbelag deckt es, kein Pflaster scheint durch)
      const inside = pointInPoly(P, x, z), dEdge = polyDist(P, x, z);
      if (inside && dEdge > 0.9) h[j * nx + i] = y - 0.4; else if (inside || dEdge < 0.75) h[j * nx + i] = y;
    }
  }

  // ---- Masken ----
  const cob = new Int8Array(n), veg = new Uint8Array(n), dirt = new Uint8Array(n), sdw = new Int8Array(n);
  const slopeAt = (i: number, j: number) => {
    const k = j * nx + i, i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz - 1, j + 1);
    return Math.hypot((h[j * nx + i1] - h[j * nx + i0]) / (i1 - i0), (h[j1 * nx + i] - h[j0 * nx + i]) / (j1 - j0)) + 0 * k;
  };
  const paved = ANKER_TERRACES.filter((t) => t.id !== 'piratenplatz');
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i, z = z0 + j, y = h[k], s = F.sd[k];
    sdw[k] = clamp(Math.round(s * 4), -127, 127);
    if (y < -0.5 || Math.abs(x) > 200 || z > 110) { cob[k] = -127; continue; }
    // Pflaster: Stadtfläche ohne Piratenviertel, Terrassen, Gassen
    const dTown = polyDist(ANKER_TOWN_BASE, x, z), sTown = pointInPoly(ANKER_TOWN_BASE, x, z) ? dTown : -dTown;
    const dPir = polyDist(ANKER_PIRATE_ZONE, x, z), sPir = pointInPoly(ANKER_PIRATE_ZONE, x, z) ? dPir : -dPir;
    let pv = sTown;
    for (const t of paved) { const d = polyDist(t.poly, x, z); pv = Math.max(pv, pointInPoly(t.poly, x, z) ? d : -d); }
    { const d = polyDist(ANKER_CAPE_PAVE, x, z); pv = Math.max(pv, pointInPoly(ANKER_CAPE_PAVE, x, z) ? d : -d); }
    let trail = -99, lane = -99;
    for (const L of ANKER_LANES) for (let q = 1; q < L.pts.length; q++) {
      const d = L.hw - segDist(x, z, L.pts[q - 1][0], L.pts[q - 1][1], L.pts[q][0], L.pts[q][1]);
      if (L.trail) trail = Math.max(trail, d); else lane = Math.max(lane, d);
    }
    pv = Math.max(pv, lane);
    pv = Math.min(pv, -sPir, s - 0.6);
    // kein gedehntes Pflaster an Stützkanten und Böschungen: steile Zellen bleiben Fels bzw. bekommen Stützmauern
    pv = Math.min(pv, (1.0 - slopeAt(i, j)) * 2.5);
    // 4.9.6e-Fix: Pflaster nur auf Stadtland über dem Wellenkamm (Kai-Fuß, Uferkanten und Strand bleiben Stein bzw. Sand)
    pv = Math.min(pv, (y - 1.15) * 10);
    cob[k] = clamp(Math.round(pv * 10), -127, 127);
    // festgetretene Erde: Piratenviertel und der Schmugglerpfad
    const dk = Math.max(sstep(-1.5, 1.5, sPir), sstep(-1.6, 0.2, trail));
    dirt[k] = Math.round(255 * dk * sstep(0.2, 2.5, s));
    // Bewuchs: flaches bis mäßig steiles Land über dem Strand, nicht auf Pflaster, Erde oder Fels
    const sl = slopeAt(i, j);
    let v = sstep(4.5, 13, s) * (1 - sstep(0.62, 0.8, sl)) * (1 - sstep(-2.5, 0.5, pv)) * (1 - dk) * sstep(1.1, 1.9, y);
    // Lagune und Westarm: Sand mit Grasinseln
    if (x < -96 && z < -14) v *= sstep(-0.05, 0.3, fbm(x / 14, z / 14, 53)) * sstep(10, 24, s);
    veg[k] = Math.round(255 * clamp(v, 0, 1));
  }

  // ---- Datei: Kopf (8 × int32), Höhen (int16, cm), vier Masken (je 1 Byte) ----
  const head = new Int32Array([0x314b4e41, nx, nz, x0, z0, 0, 0, 0]);
  const hq = new Int16Array(n);
  for (let k = 0; k < n; k++) hq[k] = clamp(Math.round(h[k] * 100), -1200, 32000);
  const buf = Buffer.concat([Buffer.from(head.buffer), Buffer.from(hq.buffer), Buffer.from(cob.buffer), Buffer.from(veg.buffer), Buffer.from(dirt.buffer), Buffer.from(sdw.buffer)]);
  writeFileSync(OUT + 'terrain.bin', buf);

  // ---- Bauplätze ----
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const outLots = lots.map((l: Lot) => ({ id: l.id, x: r2(l.x), z: r2(l.z), w: r2(l.w), d: r2(l.d), yaw: r2(l.yaw), floors: l.floors, kind: l.kind, type: l.type, block: l.block, ns: l.ns ?? 2, poly: lotPoly(l).map(([x, z]) => [r2(x), r2(z)]) }));
  writeFileSync(OUT + 'layout.json', JSON.stringify({ lots: outLots, patios: ankerPatios().map((p) => ({ ...p, poly: p.poly.map(([x, z]) => [r2(x), r2(z)]) })), floors }));

  // ---- Paket-Daten: Küsten-Tabelle (cm) und grobes Höhenraster (6 m, 8 Bit: −6 … +34 m) ----
  const lut = ankerCoastLut(), lq = new Uint16Array(COAST_LUT_N);
  for (let k = 0; k < COAST_LUT_N; k++) lq[k] = Math.round(lut[k] * 100);
  const C = 6, cnx = Math.floor((nx - 1) / C) + 1, cnz = Math.floor((nz - 1) / C) + 1, cq = new Uint8Array(cnx * cnz);
  for (let j = 0; j < cnz; j++) for (let i = 0; i < cnx; i++) {
    // Mittel der Zelle (3 × 3 Proben): das grobe Netz zeigt die Silhouette, keine Einzelzacken
    let s = 0, m = 0;
    for (let dj = -2; dj <= 2; dj += 2) for (let di = -2; di <= 2; di += 2) { const ii = clamp(i * C + di, 0, nx - 1), jj = clamp(j * C + dj, 0, nz - 1); s += h[jj * nx + ii]; m++; }
    cq[j * cnx + i] = clamp(Math.round(((s / m + 6) / 40) * 255), 0, 255);
  }
  // Landmaske (4 m, 1 Bit je Zelle): Küstenabstand fürs Flachwasser samt Riff und Felsnadeln, schon vor dem Menü
  const M = 4, mnx = Math.ceil(nx / M), mnz = Math.ceil(nz / M), mq = new Uint8Array(Math.ceil((mnx * mnz) / 8));
  for (let j = 0; j < mnz; j++) for (let i = 0; i < mnx; i++) {
    let land = 0;
    for (let dj = 0; dj < M; dj++) for (let di = 0; di < M; di++) { const ii = i * M + di, jj = j * M + dj; if (ii < nx && jj < nz && h[jj * nx + ii] > 0.15) land++; }
    if (land >= 3) mq[(j * mnx + i) >> 3] |= 1 << ((j * mnx + i) & 7);
  }
  const b64 = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
  let peak = -Infinity;
  for (let k = 0; k < n; k++) if (h[k] > peak) peak = h[k];
  writeFileSync('src/data/ankerBaked.ts', `// ERZEUGT von tools/world/bakeAnker.bake.ts – nicht von Hand ändern.
// Küsten-Tabelle (Radius der Wasserlinie je Richtung, cm, ${COAST_LUT_N} Stufen ab −π), grobes Höhenraster (6 m, 8 Bit) und Landmaske (4 m) der Großinsel Ankerglück:
// reichen für Schiffe, Brandung, Karte und das Titelbild, bevor die Hafen-Dateien nach dem Hauptmenü kommen.
export const ANKER_BAKED = {
  lutN: ${COAST_LUT_N},
  lut: '${b64(lq)}',
  coarse: { x0: ${x0}, z0: ${z0}, cell: ${C}, nx: ${cnx}, nz: ${cnz}, min: -6, span: 40, data: '${b64(cq)}' },
  mask: { x0: ${x0}, z0: ${z0}, cell: ${M}, nx: ${mnx}, nz: ${mnz}, data: '${b64(mq)}' },
  /** höchster Punkt (m) */
  peak: ${peak.toFixed(1)},
} as const;
`);
  console.log(JSON.stringify({ ms: Math.round(performance.now() - t0), bytes: buf.length, lots: outLots.length, floors, peak, lutMax: lut.reduce((a, b) => Math.max(a, b), 0) }));
});
