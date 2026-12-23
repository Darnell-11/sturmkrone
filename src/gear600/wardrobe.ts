// 6.0 – Kleiderschrank: Werte und Aussehen getrennt. Ein einmal gefundenes Socket-Teil bleibt als Aussehen für immer frei (`GearState.wardrobe`), welches
// Aussehen je Platz gezeigt wird, steht in `GearState.transmog` (fehlt = wie angelegt, 'aus' = nichts zeigen). Rein, ohne three.js.
import { EQUIP_BY_ID, catOf, type GearCat } from '../data/equipment';
import type { GearState } from '../core/save/types';
import { SOCKET_BY_ID, SOCKET_CATS, SOCKET_IDS_ALL } from './catalog';

export const HIDE = 'aus';

/** Kleiderschrank säubern (Spielstand): nur bekannte Stücke und passende Plätze; alles Besessene ist immer freigeschaltet */
export function cleanWardrobe(g: GearState): void {
  const found = new Set<string>();
  for (const id of Array.isArray(g.wardrobe) ? g.wardrobe : []) if (typeof id === 'string' && SOCKET_BY_ID[id]) found.add(id);
  for (const id of g.loot ?? []) if (SOCKET_BY_ID[id]) found.add(id);
  g.wardrobe = SOCKET_IDS_ALL.filter((id) => found.has(id));
  const t: Partial<Record<GearCat, string>> = {};
  const raw = g.transmog && typeof g.transmog === 'object' ? (g.transmog as Record<string, unknown>) : {};
  for (const c of SOCKET_CATS) {
    const v = raw[c];
    if (v === HIDE) t[c] = HIDE;
    else if (typeof v === 'string' && found.has(v) && SOCKET_BY_ID[v].cat === c) t[c] = v;
  }
  g.transmog = t;
}

/** Aussehen dauerhaft freischalten; true = neu */
export function unlockLook(g: GearState, id: string): boolean {
  if (!SOCKET_BY_ID[id]) return false;
  g.wardrobe ??= [];
  if (g.wardrobe.includes(id)) return false;
  g.wardrobe.push(id);
  return true;
}
export const lookUnlocked = (g: GearState, id: string): boolean => !!g.wardrobe?.includes(id) || !!g.loot?.includes(id);

/** Aussehen eines Platzes wählen: null = wie angelegt, 'aus' = nichts zeigen, sonst ein freigeschaltetes Stück dieses Platzes */
export function setTransmog(g: GearState, cat: GearCat, id: string | null): boolean {
  g.transmog ??= {};
  if (id === null) { delete g.transmog[cat]; return true; }
  if (id === HIDE) { g.transmog[cat] = HIDE; return true; }
  const p = SOCKET_BY_ID[id];
  if (!p || p.cat !== cat || !lookUnlocked(g, id)) return false;
  g.transmog[cat] = id;
  return true;
}

/** Was auf einem Platz gezeigt wird (Socket-Teil oder null) */
export function shownPiece(g: GearState, cat: GearCat): string | null {
  const t = g.transmog?.[cat];
  if (t === HIDE) return null;
  if (t && SOCKET_BY_ID[t]) return t;
  const w = g.outfit?.[cat];
  return w && SOCKET_BY_ID[w] ? w : null;
}

/** Getragene Stücke → sichtbare Stücke (`look.extra`): je Platz ersetzt das gewählte Aussehen das angelegte Stück */
export function visibleGear(g: GearState, worn: readonly string[]): string[] {
  const out = worn.filter((id) => { const d = EQUIP_BY_ID[id]; if (!d) return false; const t = g.transmog?.[catOf(d)]; return !t || (t === HIDE && !SOCKET_BY_ID[id]); });
  for (const c of SOCKET_CATS) { const t = g.transmog?.[c]; if (t && t !== HIDE && SOCKET_BY_ID[t]) out.push(t); }
  return out;
}

/** Anprobe: Stücke zusätzlich zeigen (ersetzen auf ihrem Platz) */
export function withTryOn(extra: readonly string[], tryOn: readonly string[]): string[] {
  const cats = new Set(tryOn.map((id) => (EQUIP_BY_ID[id] ? catOf(EQUIP_BY_ID[id]) : null)));
  return [...extra.filter((id) => !EQUIP_BY_ID[id] || !cats.has(catOf(EQUIP_BY_ID[id]))), ...tryOn];
}

/** Farbwahl „reine Stoffe“: weder eigene Farbe noch Farbe der Ausrüstung (`look.clothA`/`clothB`) */
export const CLOTH_PLAIN = 'natur';

/**
 * Schicht 1: Rumpf-, Umhang- und Bein-Ausrüstung kleidet das Grund-Outfit in ihre Farben (Färbung des Schneiders vor der Palette ab Werk) – ein
 * besseres Stück ist so auch an der Figur zu sehen. Wer im Editor eine eigene Farbe oder reine Stoffe wählt, behält sie.
 */
export function clothColors(look: { clothA?: string; clothB?: string }, extra: readonly string[], dyes: Record<string, [string, string]> | undefined, armor: [string, string] | null = null): { clothA?: string; clothB?: string } {
  let gear: [string, string] | null = null;
  for (const cat of ['chest', 'cloak', 'legs'] as const) {
    const id = extra.find((x) => !SOCKET_BY_ID[x] && EQUIP_BY_ID[x] && catOf(EQUIP_BY_ID[x]) === cat);
    const pal = id ? dyes?.[id] ?? EQUIP_BY_ID[id].palette : undefined;
    if (pal) { gear = [pal[0], pal[1]]; break; }
  }
  gear ??= armor;
  const pick = (own: string | undefined, i: 0 | 1) => (own === CLOTH_PLAIN ? undefined : own ?? gear?.[i]);
  return { clothA: pick(look.clothA, 0), clothB: pick(look.clothB, 1) };
}
