// 6.0 – Anordnung des oberen Kompasses: welche Zeichen stehen wo, welche tragen ihre Entfernung, welche werden zusammengelegt. Rein und ohne neue
// Objekte je Aufruf. Regel: kein Zeichen verdeckt ein anderes, kein Text berührt einen anderen Text oder ein fremdes Zeichen.
import type { PoiKind } from './mapMarks';

export interface CompassPoi { bearing: number; dist: number; kind: PoiKind; name?: string; color?: string }

export const COMPASS = {
  /** halber Bildwinkel des Streifens */
  half: (100 * Math.PI) / 180,
  /** Abstand der Zeichenmitten, ab dem zwei Zeichen nebeneinander stehen dürfen (Bildpunkte) */
  gap: 25,
  /** Rand links und rechts, an dem weit abgewandte Ziele haften */
  edge: 16,
  /** Luft zwischen zwei Entfernungen */
  textGap: 7,
  max: 64,
} as const;

/** Vorrang der Zeichen: wer höher steht, bekommt Platz und Entfernung zuerst */
const RANK: Partial<Record<PoiKind, number>> = {
  waypoint: 100, target: 96, alarm: 90, boss: 84, worldboss: 82, party: 80, turnin: 74, quest: 70, warquest: 68, gate: 66, battle: 64, ghost: 62, galeone: 60, distress: 59, castaway: 58, hunt: 57, ship: 56, harbormaster: 54, blockade: 50, wreck: 53, hunters: 47,
  enemy: 46, battery: 46, kaiser: 44, citadel: 42, supply: 40, smuggler: 39, convoy: 38, flotsam: 36, raid: 34, fort: 30, chest: 28, pier: 24, isle: 20, tavern: 18, smith: 18, trader: 18, shrine: 18, yard: 18, npc: 8,
};
/** Zeichen, die auch hinter dem Rücken am Rand sichtbar bleiben */
const STICKY: ReadonlySet<PoiKind> = new Set<PoiKind>(['waypoint', 'target', 'boss', 'quest', 'turnin', 'alarm', 'battle', 'warquest']);
/** Zeichen, die nie eine Entfernung tragen (Gesprächspartner, Gegner in der Nähe) */
const NO_TEXT: ReadonlySet<PoiKind> = new Set<PoiKind>(['npc', 'enemy']);

export const rankOf = (p: CompassPoi): number => (RANK[p.kind] ?? 20) - Math.min(9, p.dist / 2500);

export interface CompassSlot { poi: CompassPoi | null; /** Lage auf dem Streifen in Bildpunkten */ x: number; /** haftet am Rand (Ziel liegt hinter dem Blick) */ clamped: boolean; /** Entfernung wird gezeigt, Mitte und halbe Breite */ text: boolean; tx: number; tw: number; /** weitere Zeichen, die hier darunterliegen */ more: number }

/** So nah an der Mitte (Bildpunkte) gilt ein Zeichen als angeblickt und nennt seinen Namen */
const FOCUS_PX = 13;

export class CompassLayout {
  /** angeblicktes Zeichen, das seinen Namen trägt (−1 = keins); `focusW` = halbe Breite des Namens samt Entfernung */
  focus = -1;
  focusW = 0;
  readonly slots: CompassSlot[] = Array.from({ length: COMPASS.max }, () => ({ poi: null, x: 0, clamped: false, text: false, tx: 0, tw: 0, more: 0 }));
  n = 0;
  private readonly order: number[] = [];
  private readonly rank = new Float32Array(256);

  /**
   * Alle Zeichen anordnen. `w` = Breite des Streifens, `measure` = Breite der Entfernung in Bildpunkten, `keepLeft` = belegter Streifen links (Name des
   * Reviers), in dem keine Entfernung stehen darf.
   */
  build(yaw: number, pois: readonly CompassPoi[], w: number, measure: (p: CompassPoi) => number, keepLeft = 0, measureName?: (p: CompassPoi) => number): number {
    const S = this.slots, ord = this.order, N = Math.min(pois.length, 256);
    this.n = 0; ord.length = 0;
    for (let i = 0; i < N; i++) { this.rank[i] = rankOf(pois[i]); ord.push(i); }
    // Einfügesortierung nach Vorrang (kurze Listen, nichts Neues)
    for (let i = 1; i < ord.length; i++) { const v = ord[i], r = this.rank[v]; let k = i - 1; while (k >= 0 && this.rank[ord[k]] < r) { ord[k + 1] = ord[k]; k--; } ord[k + 1] = v; }
    for (let q = 0; q < ord.length && this.n < S.length; q++) {
      const p = pois[ord[q]];
      // Osten liegt rechts vom Norden: Bildschirm-Versatz = Blick − Peilung (Peilung wächst gegen den Uhrzeigersinn der Karte)
      let a = yaw - p.bearing; a = Math.atan2(Math.sin(a), Math.cos(a));
      let x = w / 2 + (a / COMPASS.half) * (w / 2), clamped = false;
      if (x < COMPASS.edge || x > w - COMPASS.edge) {
        if (!STICKY.has(p.kind)) continue;
        x = x < w / 2 ? COMPASS.edge : w - COMPASS.edge; clamped = true;
      }
      let hit = -1;
      for (let k = 0; k < this.n; k++) if (Math.abs(S[k].x - x) < COMPASS.gap) { hit = k; break; }
      if (hit >= 0) {
        // Wegpunkt und Auftragsziel verschwinden nie: sie rücken neben das belegte Zeichen, alles andere wird zusammengelegt
        if (p.kind === 'target' || p.kind === 'waypoint' || p.kind === 'alarm') {
          const dir = clamped ? (x < w / 2 ? 1 : -1) : x >= S[hit].x ? 1 : -1;
          let nx = S[hit].x + dir * COMPASS.gap, ok = false;
          for (let t = 0; t < 6 && !ok; t++, nx += dir * COMPASS.gap) { ok = nx >= COMPASS.edge && nx <= w - COMPASS.edge; for (let k = 0; ok && k < this.n; k++) if (Math.abs(S[k].x - nx) < COMPASS.gap - 0.01) ok = false; if (ok) break; }
          if (!ok) { S[hit].more++; continue; }
          x = nx;
        } else { S[hit].more++; continue; }
      }
      const s = S[this.n++]; s.poi = p; s.x = x; s.clamped = clamped; s.more = 0; s.text = false; s.tx = x; s.tw = 0;
    }
    // Entfernungen in derselben Reihenfolge: nur, wo Platz ist (leicht verschiebbar, höchstens bis unter den Nachbarn)
    for (let k = 0; k < this.n; k++) {
      const s = S[k], p = s.poi!;
      if (NO_TEXT.has(p.kind)) continue;
      const tw = measure(p) / 2;
      if (tw <= 0) continue;
      let tx = Math.max(tw + 2, Math.min(w - tw - 2, s.x));
      for (let pass = 0; pass < 2; pass++) for (let j = 0; j < k; j++) { const o = S[j]; if (!o.text) continue; const need = o.tw + tw + COMPASS.textGap, d = tx - o.tx; if (Math.abs(d) < need) tx = o.tx + (s.x >= o.x ? need : -need); }
      let ok = tx - tw >= Math.max(1, keepLeft) && tx + tw <= w - 1 && Math.abs(tx - s.x) <= COMPASS.gap * 0.62;
      for (let j = 0; ok && j < k; j++) { const o = S[j]; if (o.text && Math.abs(tx - o.tx) < o.tw + tw + COMPASS.textGap - 0.01) ok = false; }
      if (ok) { s.text = true; s.tx = tx; s.tw = tw; }
    }
    // das Zeichen genau in Blickrichtung nennt seinen Namen, wenn rechts und links Platz bleibt
    this.focus = -1; this.focusW = 0;
    if (measureName) {
      let best = -1, bd = FOCUS_PX;
      for (let k = 0; k < this.n; k++) { const s = S[k], d = Math.abs(s.x - w / 2); if (!s.clamped && s.poi!.name && d < bd) { bd = d; best = k; } }
      const half = best >= 0 ? measureName(S[best].poi!) / 2 : 0;
      if (half > 0) {
        const x = S[best].x;
        let ok = x - half >= Math.max(1, keepLeft) && x + half <= w - 1;
        for (let k = 0; ok && k < this.n; k++) if (k !== best && S[k].text && Math.abs(S[k].tx - x) < S[k].tw + half + COMPASS.textGap) ok = false;
        if (ok) { this.focus = best; this.focusW = half; }
      }
    }
    return this.n;
  }
}
