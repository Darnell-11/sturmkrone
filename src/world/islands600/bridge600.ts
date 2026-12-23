import { hasKit, type PropKind } from './kit600';
import type { Placer600 } from './place600';
import { kitGlows } from './sets600';

/** Bauarten der Spalten-Brücken (`RiftDef.bridge`): Baustein und Farbton */
type Rgb = [number, number, number];
const LOOK: Record<string, { kit: 'brueckenbogen' | 'holzbruecke'; tint?: Rgb; lamp: 'laterne' | 'glut' | null }> = {
  stein: { kit: 'brueckenbogen', lamp: 'laterne' },
  marmor: { kit: 'brueckenbogen', tint: [1.24, 1.2, 1.12], lamp: 'laterne' },
  obsidian: { kit: 'brueckenbogen', tint: [0.36, 0.33, 0.37], lamp: 'glut' },
  ruine: { kit: 'brueckenbogen', tint: [0.86, 0.9, 0.78], lamp: null },
  holz: { kit: 'holzbruecke', lamp: 'laterne' },
};
/** breite Holzbrücken sind gemauerte Grachtenbrücken aus Backstein */
const BRICK: Rgb = [1.06, 0.72, 0.56];
const LEN = { brueckenbogen: 6, holzbruecke: 4.5 } as const;

export interface Bridge600 { x: number; z: number; yaw: number; len: number; /** Uferhöhen am Anfang (−z) und Ende (+z) */ y0: number; y1: number; wide: boolean; look: string }

/** Außenkante und Dicke der Brüstung: Maße der Bausteine, eine Quelle für Netz und Sperre */
export const railOf = (wide: boolean) => ({ x: (wide ? 4.6 : 2.3) - 0.25, w: 0.6 });

/**
 * Brücke über eine Spalte aus aneinandergesetzten Jochen (Steinbogen oder Pfahljoch), das Deck folgt der Neigung zwischen den Ufern.
 * Gibt `false` zurück, wenn der Baustein fehlt.
 */
export function bridge600(P: Placer600, b: Bridge600): boolean {
  const L = LOOK[b.look] ?? LOOK.stein, brick = b.wide && L.kit === 'holzbruecke', kit = brick ? 'brueckenbogen' : L.kit, id = b.wide ? `${kit}_breit` : kit;
  if (!hasKit(id)) return false;
  const n = Math.max(1, Math.round(b.len / LEN[kit])), rise = b.y1 - b.y0, pitch = -Math.atan2(rise, b.len), sz = Math.hypot(b.len, rise) / (n * LEN[kit]), s = Math.sin(b.yaw), c = Math.cos(b.yaw), tint = brick ? BRICK : L.tint;
  for (let i = 0; i < n; i++) {
    const t = i / n - 0.5;
    P.fix(`k:${id}` as PropKind, b.x + s * t * b.len, (b.y0 + b.y1) / 2 + rise * t, b.z + c * t * b.len, b.yaw, 1, { sz, pitch, tint, free: true });
  }
  // Brückenköpfe: je ein Pfosten schließt die Brüstung am Ufer ab
  const head = kit === 'holzbruecke' ? 'brueckenkopf_holz' : 'brueckenkopf', px = kit === 'holzbruecke' ? 2.21 : b.wide ? 4.35 : 2.05, out = kit === 'holzbruecke' ? 0.1 : 0.2;
  if (hasKit(head)) for (const ez of [-1, 1]) for (const ex of [-1, 1]) {
    const lx = ex * px, lz = ez * (b.len / 2 + out);
    P.fix(`k:${head}` as PropKind, b.x + c * lx + s * lz, ez < 0 ? b.y0 : b.y1, b.z - s * lx + c * lz, b.yaw, 1, { tint });
  }
  if (!L.lamp) return true;
  // Lichter an den vier Brückenköpfen, am Ufer neben der Brüstung
  const hx = (b.wide ? 4.6 : 2.3) + 0.55;
  for (const ez of [-1, 1]) for (const ex of [-1, 1]) {
    const lx = ex * hx, lz = ez * (b.len / 2 - 0.3), x = b.x + c * lx + s * lz, z = b.z - s * lx + c * lz;
    if (L.lamp === 'glut') P.glow('fire', x, 0.02, z, 0.75, 5);
    else if (hasKit('laternenmast')) P.set({ refs: [{ k: 'k:laternenmast', x: 0, z: 0, s: 1 }], foot: 0.3, glows: kitGlows('laternenmast') }, x, z, b.yaw + (ex > 0 ? Math.PI : 0));
  }
  return true;
}
