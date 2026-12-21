// Patch 5.0a-4 · Enter-Trupp der Bord-Crew: wer hinübergeht, auf welcher Seite, wie die Figuren über Planke oder Leiter laufen bzw. klettern
// und wie stark sie zuschlagen dürfen. Rein (kein three.js, nichts Neues je Schritt) und in Node testbar; die Lage der Brücken kommt
// ausschließlich aus dem laufenden Enter-System (`DockingSystem` → `CrewDeckHost.boarding`), nie aus eigenen Schätzungen.

/** Zahlen des Enter-Trupps */
export const BOARD_X = {
  /** Abstand zwischen zwei Figuren auf derselben Brücke (m, Laufweg) */
  spacing: 0.7,
  /** Sturm-Sprint über die Planke (m/s) und Klettern an der Leiter (m/s entlang der Leiter) */
  plankSpeed: 3.1,
  climbSpeed: 0.95,
  /** über die Reling schwingen: Weg (m nach innen) und Bogenhöhe (m) */
  swingIn: 1.3,
  swingHop: 0.45,
  /** Laufen auf dem Feinddeck (m/s), Reichweite eines Hiebs (m), Abstand zwischen zwei Hieben (s) */
  deckSpeed: 2.6,
  reach: 1.25,
  strikeEvery: [1.05, 1.7] as const,
  /** Schaden je Hieb (Grundwert, wächst mit der Stufe) – Matrose, Offizier */
  dmg: [7, 12] as const,
  officerK: 1.8,
  /** Kapitän des Feindschiffs: die Crew drückt ihn nie unter diesen Anteil, bevor die Spielfigur selbst getroffen hat */
  captainFloor: 0.1,
  /** Schiffsarzt auf dem Feinddeck: Heil-Aura alle n s, Anteil des Lebens der Spielfigur */
  healEvery: 4,
  healK: 0.05,
  /** Rückkehr: so lange (s) wartet das Einholen der Brücken höchstens auf Nachzügler, danach greift die Sicherung
   *  (24 s: Deck bis 10 s, drei Mann eine Leiter hinab bei 0,95 m/s rund 11 s) */
  returnWait: 24,
} as const;

/** Was eine Figur beim Entern tut: vorangehen (Enter-Hauptmann), mitgehen oder an Bord bleiben */
export type BoardRole = 'lead' | 'cross' | 'stay';

/**
 * Rolle beim Entern: der Enter-Hauptmann führt, Kanonenmeister und Schiffsarzt gehen mit, F5-Matrosen gehen mit; der Navigator bleibt am
 * Steuer, der Zimmermann bleibt, sobald Lecks offen sind oder Wasser in der Bilge steht; F1 – F4 und die Freiwache bleiben an Bord.
 */
export function boardRole(role: string, station: string | null, openLeaks: number, waterL: number, bucketL: number): BoardRole {
  switch (role) {
    case 'enterer': return 'lead';
    case 'kanonier': case 'arzt': return 'cross';
    case 'navigator': return 'stay';
    case 'zimmermann': return openLeaks > 0 || waterL >= bucketL * 0.5 ? 'stay' : 'cross';
    default: return station === 'entern' ? 'cross' : 'stay';
  }
}

/** Seite des eigenen Schiffs (+1 Steuerbord-Schiffsraum x > 0, −1 die andere) aus der Schiffsraum-x eines echten Brücken-Ankers bzw. des Feindes */
export function boardSide(localX: number): 1 | -1 { return localX >= 0 ? 1 : -1; }

export interface P3 { x: number; y: number; z: number }

/** Länge einer Punktfolge (m im Raum) */
export function polyLength(pts: readonly P3[], n: number): number {
  let L = 0;
  for (let i = 1; i < n; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
  return L;
}

/**
 * Lage nach `u` Metern auf einer Punktfolge (live aus den Ankern beider Schiffe – Seegang zieht mit): liefert den Abschnitt (0 …) und schreibt
 * den Punkt nach `out`. `hop` hebt den Abschnitt `hopSeg` in einem Bogen an (über die Reling schwingen).
 */
export function polyAt(pts: readonly P3[], n: number, u: number, out: P3, hopSeg = -1, hop = 0): number {
  let rest = Math.max(0, u);
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1], b = pts[i];
    const L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (rest <= L || i === n - 1) {
      const k = L > 1e-6 ? Math.min(1, rest / L) : 1;
      out.x = a.x + (b.x - a.x) * k;
      out.y = a.y + (b.y - a.y) * k + (i - 1 === hopSeg ? Math.sin(Math.PI * k) * hop : 0);
      out.z = a.z + (b.z - a.z) * k;
      return i - 1;
    }
    rest -= L;
  }
  const p = pts[Math.max(0, n - 1)];
  out.x = p.x; out.y = p.y; out.z = p.z;
  return Math.max(0, n - 2);
}

/** Darf die nächste Figur loslaufen? Alle, die schon auf derselben Brücke sind, liegen mindestens `spacing` Meter voraus */
export function spacingClear(aheadU: readonly number[], spacing: number = BOARD_X.spacing): boolean {
  for (const u of aheadU) if (u < spacing) return false;
  return true;
}

/**
 * Schaden eines Crew-Hiebs gegen den Kapitän des Feindschiffs: solange die Spielfigur ihn nicht selbst getroffen hat, bleibt er bei
 * mindestens `captainFloor` seines Lebens (der Spieler ist der Star). Andere Gegner: voller Schaden.
 */
export function crewHitCap(dmg: number, hp: number, maxHp: number, captain: boolean, playerEngaged: boolean): number {
  if (!captain || playerEngaged) return Math.max(0, dmg);
  return Math.max(0, Math.min(dmg, hp - BOARD_X.captainFloor * maxHp));
}

/** Schaden eines Hiebs nach Stufe (Grundwerte `dmg`, Offiziere × `officerK`) */
export function crewHitDamage(level: number, officer: boolean, r01: number): number {
  const [a, b] = BOARD_X.dmg;
  return (a + (b - a) * r01) * (1 + Math.max(0, level) / 25) * (officer ? BOARD_X.officerK : 1);
}
