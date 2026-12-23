/**
 * Achterdeck der Editor-Bühne (6.0) als reine Maße – Quelle für die Aufbereitung (`tools/gear600/stage.mjs`) UND das Spiel
 * (`world/deckSet.ts`): Heckreling auf einem flachen Bogen, Pfosten, Hecklaternen, Wanten, Flaggenstock, Ladung, Kompass-Einlage.
 * Meter; Figur im Ursprung, Kamera vorn (+z), Blick nach −z. Rein (Tests).
 */
/** Bereich im AssetStreamingPool */
export const DECK_SCOPE = 'editor:stage';

export const DECK = {
  /** Bogen der Heckreling: Halbmesser, Scheitel hinter der Figur, Winkel je Balustrade (1,2 m Sehne) */
  R: 7, back: -2.35, seg: 2 * Math.asin(0.6 / 7), n: 4,
  /** gerade Seitenreling: Zahl der Balustraden je Seite */
  side: 5,
  rail: 0.95, cap: 0.07,
  /** Winkel der beiden Hecklaternen (Vielfache von `seg`) und der Pfosten */
  lanterns: [-2, 2] as const, posts: [-4, -2, 0, 2, 4] as const,
  /** Flaggenstock (Winkel in Vielfachen von `seg`), Länge, Neigung nach achtern (rad) */
  staff: { at: 1, len: 2.35, rake: 0.16 },
  /** Einlage im Boden: Halbmesser */
  compass: 1.32,
  /** Schattenkarte des Bodens: Ausschnitt in Metern [x0, z0, x1, z1] */
  shade: [-5, -3, 5, 5] as const,
} as const;

/** Punkt auf der Heckreling (Winkel a, 0 = Mitte, − = links); `out` = Versatz nach außen (m). Liefert x, z und die Drehung um y */
export function railAt(a: number, out = 0): { x: number; z: number; ry: number } {
  const r = DECK.R + out;
  return { x: r * Math.sin(a), z: DECK.back + DECK.R - r * Math.cos(a), ry: -a };
}

/** Lage aller Balustraden: Bogen und Seiten */
export function railSegments(): { x: number; z: number; ry: number }[] {
  const out: { x: number; z: number; ry: number }[] = [], k = Math.cos(DECK.seg / 2);
  for (let i = -DECK.n; i < DECK.n; i++) { const a = (i + 0.5) * DECK.seg, p = railAt(a, DECK.R * (k - 1)); out.push(p); }
  const e = railAt(DECK.n * DECK.seg);
  for (const s of [-1, 1]) for (let i = 0; i < DECK.side; i++) out.push({ x: s * e.x, z: e.z + 0.6 + i * 1.2, ry: -s * Math.PI / 2 });
  return out;
}

/** Einzelstücke: Modell, Lage, Drehung, Maßstab; `when` = nur mit bzw. ohne Kapitänsspiegel */
export interface DeckPiece { m: string; x: number; y: number; z: number; ry: number; s?: number; when?: 'mirror' | 'plain' }
export const DECK_PIECES: readonly DeckPiece[] = [
  { m: 'barrels', x: -1.95, y: 0, z: -1.02, ry: 0.42, when: 'plain' },
  { m: 'mirror', x: -1.62, y: 0, z: -0.95, ry: 0.62, when: 'mirror' },
  { m: 'coil', x: -0.98, y: 0, z: -1.62, ry: 0.5, s: 0.86 },
  { m: 'globe', x: 1.72, y: 0, z: -1.12, ry: -0.5 },
  { m: 'spyglass', x: 2.72, y: 0, z: -0.92, ry: -0.9 },
  { m: 'coil', x: 2.05, y: 0, z: -1.72, ry: 1.9, s: 0.7 },
];

/** Hecklaternen stehen auf den Pfosten */
export function lanternSpots(): { x: number; y: number; z: number; ry: number }[] {
  return DECK.lanterns.map((i) => { const p = railAt(i * DECK.seg, 0.02); return { x: p.x, y: DECK.rail + DECK.cap + 0.09, z: p.z, ry: p.ry }; });
}
