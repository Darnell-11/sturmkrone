// 4.9.8c-5: Beiboot für die Reede. Linienschiff und Leviathan liegen nie am Steg (Kiel zu tief, `berthModeOf`), sie ankern draußen – das Beiboot
// setzt die Spielfigur über: an der Stegspitze (in der 14-m-Gangway-Zone, Westseite) liegt eines, ein zweites schaukelt am Fallreep des
// ankernden Schiffs. Modell: Meshy-Ruderboot aus dem eigenen Pool (0 Credits), in Blender auf 4 000 Dreiecke gebracht
// (`qa_tmp/498c5_fleet/tools/tender.py`), gepackt mit `tools/ships/optimize_glb.mjs` nach `public/assets/ships/props/prop_tender_rowboat.glb`.
// Es lädt erst, wenn eine Reede-Klasse fährt (Pool-Bereich `ship:tender`), und wird mit dem Klassenwechsel entsorgt.
//
// Reiner Teil (ohne three.js, getestet): Lage am Steg (`pierTenderSpot`), Fallreep-Seite (`fallreepSide`), Übersetzen als Zeitachse
// (`stepTenderHop`: Blende aus – Versetzen in der Mitte der Schwarzphase – Blende ein). Keine neuen Shader-Programme: das Material hat genau
// die Optionen der Holz-Props der Gold-Master-Schiffe (`shipProps.ts`).

export const TENDER = {
  /** Bootsmitte so weit vor der Stegspitze (m; in der 14 m freien Gangway-Zone) */
  pierBack: 7,
  /** Lücke Stegkante – Bordwand (m), halbe Bootsbreite, Länge (Modell) */
  gap: 0.35,
  halfW: 1.02,
  len: 5.2,
  /** Eintauchen unter die Wasserlinie (m) */
  draft: 0.32,
  /** Stand-Punkt der Figur auf dem Steg: so weit von der Kante nach innen (m) */
  standIn: 0.7,
  /** Reichweite der Kontext-Taste (m): am Steg, an Deck am Fallreep */
  reachPier: 3.4,
  reachDeck: 2.6,
  /** Lücke Bordwand – Boot am Fallreep (m) */
  hullGap: 0.45,
  /** Blende aus, schwarz halten (Versetzen in der Mitte), Blende ein (s) */
  fadeOut: 0.35,
  hold: 0.3,
  fadeIn: 0.45,
  /** sichtbar bis zu dieser Entfernung (m) vom Betrachter */
  show: 900,
} as const;

export interface PierLike { ax: number; az: number; bx: number; bz: number; hw: number; y: number }

/** Lage des Stegboots (Mitte, Kurs = Bug zur Stegspitze) und der Stand-Punkt der Figur auf den Bohlen (Blick landwärts) */
export interface PierTenderSpot { x: number; z: number; yaw: number; standX: number; standZ: number; standYaw: number; deckY: number }

/** Steg-Rahmen: u ab der Wurzel (a → b), o seitlich (+ = rechts der Stegachse in Blickrichtung zur Spitze gesehen von oben: (uz, −ux) gedreht) */
export function pierTenderSpot(p: PierLike, side: 1 | -1 = -1): PierTenderSpot {
  const dx = p.bx - p.ax, dz = p.bz - p.az, len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len;
  // gleicher Rahmen wie `hauptFrame` (data/ankerIsland.ts): o > 0 = Osten am Hauptsteg von Ankerglück, das Ruderboot dort liegt bei o < 0 (Westen)
  const at = (u: number, o: number): [number, number] => [p.ax + ux * u - uz * o, p.az + uz * u + ux * o];
  const u = Math.max(TENDER.len / 2, len - TENDER.pierBack);
  const [x, z] = at(u, side * (p.hw + TENDER.gap + TENDER.halfW));
  const [standX, standZ] = at(u, side * Math.max(0, p.hw - TENDER.standIn));
  return { x, z, yaw: Math.atan2(ux, uz), standX, standZ, standYaw: Math.atan2(-ux, -uz), deckY: p.y };
}

/** Bordseite des Fallreeps: die Seite, auf der der Steg liegt (`plusWorld` = Weltpunkt der Seite +1, `minusWorld` = der Seite −1) */
export function fallreepSide(target: { x: number; z: number }, plusWorld: { x: number; z: number }, minusWorld: { x: number; z: number }): 1 | -1 {
  const dp = Math.hypot(plusWorld.x - target.x, plusWorld.z - target.z), dm = Math.hypot(minusWorld.x - target.x, minusWorld.z - target.z);
  return dp <= dm ? 1 : -1;
}

export type TenderDir = 'ship' | 'shore';

/** Übersetzen: Zustand (JSON-tauglich) */
export interface TenderHop { dir: TenderDir; t: number; moved: boolean }

export const tenderHopTotal = (): number => TENDER.fadeOut + TENDER.hold + TENDER.fadeIn;

/** Ergebnis eines Schritts (vorab angelegt: nichts Neues je Bild) */
export interface TenderStep { fade: number; move: boolean; done: boolean }

/** Einen Schritt der Überfahrt rechnen: Blende 0 … 1, `move` genau einmal in der Mitte der Schwarzphase, `done` am Ende */
export function stepTenderHop(h: TenderHop, dt: number, out: TenderStep): TenderStep {
  h.t += Math.max(0, dt);
  const a = TENDER.fadeOut, b = a + TENDER.hold, end = tenderHopTotal();
  out.fade = h.t < a ? h.t / a : h.t < b ? 1 : Math.max(0, 1 - (h.t - b) / TENDER.fadeIn);
  out.move = !h.moved && h.t >= a + TENDER.hold / 2;
  if (out.move) h.moved = true;
  out.done = h.t >= end;
  if (out.done) out.fade = 0;
  return out;
}

/** Text der Kontext-Taste */
export function tenderLabel(dir: TenderDir, shipName: string, harbor: string): string {
  return dir === 'ship' ? `Mit Beiboot zum ${shipName} übersetzen` : `Mit Beiboot nach ${harbor}`;
}
