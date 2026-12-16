// 4.9.8c-1: Seegang im festen 60-Hz-Takt (rein, ohne three.js, nichts Neues je Schritt).
//
// Bis 4.9.8b federte jedes Schiff in `Ship.render` mit der Bilddauer nach (4 Auftriebspunkte). Auf 144-Hz-Schirmen und bei Bildzeit-Spitzen
// lief die Feder dadurch anders als auf 60-Hz-Schirmen, und die Logik (Deck unter den Füßen) las die Lage des zuletzt GEZEICHNETEN Bilds –
// die Figur hob im Orkan bei jeder Welle ab oder sank ein. Jetzt:
//  - jeder aktive Rumpf rechnet Hub, Stampfen und Rollen in der Logik mit fester Schrittweite (`SEA.step`) aus NEUN Auftriebspunkten
//    (Bug/Mitte/Heck × Backbord/Mitte/Steuerbord); ferne Schiffe (> `SEA.farDist`) sparen auf fünf Punkte;
//  - Trägheit und Dämpfung wachsen mit der Länge (Eigenfrequenz 2,6 rad/s bei 15 m, 1,2 rad/s bei 74 m; Dämpfungsmaß 0,8);
//  - Rollen und Stampfen sind gekappt (weiches Knie ab 70 % des Deckels, harte Grenze darüber): kein Kentern, der Orkan bleibt schwer;
//  - die Darstellung blendet zwischen den letzten beiden Lagen mit dem Anteil `alpha` des Spieltakts über (`lerpSeaPose`).

/** Zahlen des Seegangs */
export const SEA = {
  /** feste Schrittweite (s) */
  step: 1 / 60,
  /** Auftriebspunkte: Bug/Heck ± 0,42 · Länge, Bordwände ± 0,45 · Breite (wie `BUOY`) */
  along: 0.42,
  across: 0.45,
  /** Rollen wird gedämpft übernommen (breite Rümpfe liegen satt im Wasser) */
  rollK: 0.8,
  /** Eigenfrequenz (rad/s) kleiner und großer Rümpfe; dazwischen linear über die Länge 15 … 74 m */
  w0Small: 2.6,
  w0Big: 1.2,
  /** Dämpfungsmaß (leicht unterdämpft: weiches Nachschwingen) */
  zeta: 0.8,
  /** Deckel (Bogenmaß): Rollen 0,42 (24°), Stampfen 0,2 (11,5°); Knie ab 70 % */
  maxRoll: 0.42,
  maxPitch: 0.2,
  knee: 0.7,
  /** weiter weg vom Spieler: fünf statt neun Punkte */
  farDist: 700,
  /** ab dieser Abweichung (m) springt der Hub (Teleport, Ladebildschirm) */
  snap: 4,
} as const;

/** Lage eines Rumpfs: Hub (m), Stampfen (positiv = Bug unten), Rollen, Kurvenneigung (Bogenmaß) */
export interface SeaPose { y: number; p: number; r: number; lean: number }

/** Zustand der Feder: aktuelle und vorige Lage (für die Überblendung) und Geschwindigkeiten */
export interface SeaBody {
  cur: SeaPose;
  prev: SeaPose;
  vy: number; vp: number; vr: number;
  init: boolean;
  /** Schritte seit dem Start (Prüfung, Netz) */
  steps: number;
}

export const newSeaPose = (): SeaPose => ({ y: 0, p: 0, r: 0, lean: 0 });
export const newSeaBody = (): SeaBody => ({ cur: newSeaPose(), prev: newSeaPose(), vy: 0, vp: 0, vr: 0, init: false, steps: 0 });

/** Ergebnis der Auftriebsrechnung: Hub (m), Stampfen und Rollen (Bogenmaß) */
export interface Buoy9 { heave: number; pitch: number; roll: number }

/** Länge (m) → Anteil 0 … 1 zwischen kleinem und großem Rumpf */
export const sizeK = (L: number) => { const m = (L - 15) / 59; return m < 0 ? 0 : m > 1 ? 1 : m; };
/** Eigenfrequenz (rad/s) eines Rumpfs der Länge L */
export const seaW0 = (L: number) => SEA.w0Small + (SEA.w0Big - SEA.w0Small) * sizeK(L);

/**
 * Lage der Auftriebspunkte in Welt-x/z für ein Schiff an (x, z) mit Kurs h; schreibt 2 · n Werte (x0, z0, x1, z1, …) in `out`.
 * Reihenfolge bei n = 9: Bug (Backbord, Mitte, Steuerbord), Mitte (…), Heck (…); bei n = 5: Mitte, Bug, Heck, Backbord, Steuerbord.
 */
export function seaPoints(x: number, z: number, h: number, L: number, W: number, n: 5 | 9, out: Float64Array | number[]): void {
  const fx = Math.sin(h), fz = Math.cos(h);
  const a = L * SEA.along, c = W * SEA.across;
  if (n === 9) {
    let k = 0;
    for (let row = 0; row < 3; row++) {
      const t = row === 0 ? a : row === 1 ? 0 : -a;
      for (let col = 0; col < 3; col++) {
        const s = col === 0 ? c : col === 1 ? 0 : -c;
        out[k++] = x + fx * t + fz * s;
        out[k++] = z + fz * t - fx * s;
      }
    }
    return;
  }
  out[0] = x; out[1] = z;
  out[2] = x + fx * a; out[3] = z + fz * a;
  out[4] = x - fx * a; out[5] = z - fz * a;
  out[6] = x + fz * c; out[7] = z - fx * c;
  out[8] = x - fz * c; out[9] = z + fx * c;
}

/**
 * Hub, Stampfen und Rollen aus den Wasserhöhen der Auftriebspunkte (Reihenfolge wie `seaPoints`). Ausgleichsebene durch die Punkte:
 * Stampfen aus den Mittelwerten der Bug- und Heckreihe, Rollen aus Backbord- und Steuerbordspalte. Schreibt in `out`.
 */
export function seaBuoyancy(h: ArrayLike<number>, n: 5 | 9, L: number, W: number, out: Buoy9): Buoy9 {
  const a = L * SEA.along, c = W * SEA.across;
  if (n === 9) {
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += h[i];
    const bow = (h[0] + h[1] + h[2]) / 3, stern = (h[6] + h[7] + h[8]) / 3;
    const port = (h[0] + h[3] + h[6]) / 3, star = (h[2] + h[5] + h[8]) / 3;
    out.heave = sum / 9;
    out.pitch = Math.atan2(stern - bow, 2 * a);
    out.roll = Math.atan2(port - star, 2 * c) * SEA.rollK;
    return out;
  }
  out.heave = (h[0] * 2 + h[1] + h[2] + h[3] + h[4]) / 6;
  out.pitch = Math.atan2(h[2] - h[1], 2 * a);
  out.roll = Math.atan2(h[3] - h[4], 2 * c) * SEA.rollK;
  return out;
}

/** Weiches Knie: bis `knee · cap` linear, darüber asymptotisch an `cap` (nie darüber) */
export function softCap(v: number, cap: number): number {
  const a = Math.abs(v), k = cap * SEA.knee;
  if (a <= k) return v;
  const e = cap - k;
  return Math.sign(v) * (k + e * Math.tanh((a - k) / e));
}

/**
 * Einen festen Schritt der Feder: Ziel-Hub, -Stampfen, -Rollen (schon mit Orkan, Beruhigung, Gleiten) und Kurvenneigung. Halbimplizites
 * Euler-Verfahren mit fester Schrittweite – gleiche Eingaben, gleiche Lage auf jedem Gerät. Die Ziele werden weich gekappt, die Lage hart.
 */
export function stepSeaBody(b: SeaBody, tgtY: number, tgtP: number, tgtR: number, lean: number, L: number, dt: number = SEA.step): void {
  const c = b.cur, pv = b.prev;
  const tp = softCap(tgtP, SEA.maxPitch), tr = softCap(tgtR, SEA.maxRoll);
  if (!b.init) {
    c.y = tgtY; c.p = tp; c.r = tr; c.lean = lean;
    b.vy = b.vp = b.vr = 0;
    pv.y = c.y; pv.p = c.p; pv.r = c.r; pv.lean = c.lean;
    b.init = true;
    b.steps++;
    return;
  }
  pv.y = c.y; pv.p = c.p; pv.r = c.r; pv.lean = c.lean;
  const w0 = seaW0(L), k = w0 * w0, d = 2 * SEA.zeta * w0;
  b.vy += (k * (tgtY - c.y) - d * b.vy) * dt; c.y += b.vy * dt;
  b.vp += (k * (tp - c.p) - d * b.vp) * dt; c.p += b.vp * dt;
  b.vr += (k * (tr - c.r) - d * b.vr) * dt; c.r += b.vr * dt;
  if (Math.abs(tgtY - c.y) > SEA.snap) { c.y = tgtY; b.vy = 0; pv.y = c.y; }
  // harte Grenze: Überschwingen läuft nie über den Deckel hinaus (kein Kentern)
  if (c.p > SEA.maxPitch) { c.p = SEA.maxPitch; if (b.vp > 0) b.vp = 0; } else if (c.p < -SEA.maxPitch) { c.p = -SEA.maxPitch; if (b.vp < 0) b.vp = 0; }
  if (c.r > SEA.maxRoll) { c.r = SEA.maxRoll; if (b.vr > 0) b.vr = 0; } else if (c.r < -SEA.maxRoll) { c.r = -SEA.maxRoll; if (b.vr < 0) b.vr = 0; }
  c.lean = lean;
  b.steps++;
}

/** Lage zwischen den letzten beiden Schritten (alpha 0 = vorige, 1 = aktuelle) */
export function lerpSeaPose(b: SeaBody, alpha: number, out: SeaPose): SeaPose {
  const a = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha, c = b.cur, p = b.prev;
  out.y = p.y + (c.y - p.y) * a;
  out.p = p.p + (c.p - p.p) * a;
  out.r = p.r + (c.r - p.r) * a;
  out.lean = p.lean + (c.lean - p.lean) * a;
  return out;
}

/** Lage sofort setzen (Teleport, Schnitt): keine Überblendung, keine Restgeschwindigkeit */
export function resetSeaBody(b: SeaBody) { b.init = false; b.vy = b.vp = b.vr = 0; }
