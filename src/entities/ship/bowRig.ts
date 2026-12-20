// Bugspriet, Galionsknie und Vorstag als reine Rechnung (kein three.js). Blender (tools/blender/gmship_fit.py über den Bauplan
// `goldMasterLayout(c).bowsprit`), das Spiel und die Prüfungen rechnen dieselben Zahlen. Alles in der Mittelebene (x = 0), Schiffskoordinaten:
// z nach vorn, y nach oben.
//
// Die Vorsegel (Klüver, Stagsegel) sind seit 4.9 auf Wunsch des Spielers ganz entfallen; nie wieder einbauen.
//
// 4.9.8c-7 Bug-Neuaufbau (Ursache des Screenshot-Fehlers: das alte Rundholz stieg mit 14° aus der Bordwand UNTER der Back – sein Fuß lag 0,8 m
// unter dem Vordeck – und das Knie war eine gezackte Platte):
// - Das Bugspriet tritt über dem Vorsteven aus, die Unterseite `BOW_RIG.exitUp` über der Back (zwischen den Knechten), steigt mit 25° und
//   steht mit dem Fuß in der Back (Fischung, Beting dahinter). Außenbords `outK` der Schiffslänge bis zum Eselshaupt, darauf der Klüverbaum,
//   darunter der Stampfstock mit dem Stampfstag zur Klüverbaum-Nock.
// - Das Galionsknie ist ein glatter, hohler Schegg (`kneeFront`): an der Wasserlinie dicht am Steven, oben weit vorgezogen (`kneeReach`).
// - Wasserstage laufen vom Schegg dicht über der Wasserlinie zum Bugspriet; sie hängen in einem eigenen Knoten, den das Spiel ausblendet,
//   sobald eine Galionsfigur steht (große Galionsfiguren wie im 17. Jahrhundert: das Bugspriet hält dann allein die Zurring hinter der Figur).

export interface P2 { z: number; y: number }

/**
 * Deckssprung: Bug und Heck steigen an (bei großen Schiffen begrenzt). 4.9.8c-9: Deckel `cap` 1,6 → 2,3 (ab der Korvette wächst der Sprung
 * mit der Länge weiter: Leviathan Bug 1,54 → 2,21 m, Heck 0,84 → 1,20 m; Schaluppe und Brigg unverändert). Eine Quelle für Trocken-Maske
 * (`dryHull.ts`, auch als GLSL) und Blender (über `riseFn` im Bauplan).
 */
export const SHEER = { cap: 2.3, k: 0.55, bowExp: 2.4, bow: 1.75, stern: 0.95 } as const;
export function sheerAt(t: number, L: number): number {
  const k = Math.min(SHEER.cap, L / 15) * SHEER.k;
  // stärkerer, weich auslaufender Deckssprung (Bug steigt kräftig, Heck sanfter)
  return (t > 0 ? Math.pow(t, SHEER.bowExp) * SHEER.bow : t * t * SHEER.stern) * k;
}

/** Vorsprung des Stevens: der Bug neigt sich oben nach vorn (geschwungener Vorsteven statt senkrechter Wand) */
export function rakeAt(t: number, L: number): number {
  const u = Math.max(0, (t - 0.72) / 0.28);
  return L * 0.075 * u * u;
}

/** Deckshöhe einer Klasse (Bordwand wächst mit der Schiffsgröße) – dieselbe Formel wie im Rumpfbau */
export function deckHeightOf(c: { L: number; decks: number }): number {
  return (1.4 + c.decks * 0.75) * Math.pow(Math.max(1, c.L / 24), 0.6);
}

/**
 * Höhe eines Masts über Deck (Fockmast bei mehreren Masten etwas kürzer, Besan bei drei und mehr). 4.9.8c-7: vier Masten (Leviathan) =
 * Fock 0,92 · Groß 1 · Kreuz 0,88 · Besan 0,72 – der Großmast bleibt der höchste.
 */
export function mastHeightOf(c: { mh: number; masts: readonly number[] }, mi: number): number {
  if (c.masts.length >= 4) return c.mh * ([0.92, 1, 0.88, 0.72][mi] ?? 0.72);
  return c.mh * (mi === 0 && c.masts.length > 1 ? 0.92 : mi === c.masts.length - 1 && c.masts.length > 2 ? 0.8 : 1);
}

export interface BowRigIn {
  /** Länge der Klasse, Deckshöhe an der Mitte (D), Bug-Spitze (z, Vorsteven in Deckshöhe) und Höhe der Deckskante am Bug (bowTop) */
  L: number; D: number; bowZ: number; bowTop: number;
  /** Höhe der Back (Vorkastell-Deck, Planken-Oberkante) */
  foreTop: number;
  /** Fockmast: Lage (z), Höhe über Deck und Fall (rad) */
  foreZ: number; foreH: number; foreRake?: number;
  /** Maßstab der Rundhölzer (Schiffsgröße) */
  sc: number;
  /**
   * Galionsfigur: vorderste Spitze (z) und höchster Punkt (y) in Schiffskoordinaten, dazu die obere Umrisslinie (Punkte vom höchsten Punkt
   * nach vorn, Seitenansicht). null = keine Figur.
   */
  figure: { front: number; top: number; profile?: readonly P2[] } | null;
}

/** Eingabe der Bug-Rechnung aus den Maßen einer Klasse und der Galionsfigur (Ausdehnung in Schiffskoordinaten) */
export function bowRigInput(c: { L: number; mh: number; masts: readonly number[]; decks: number }, figure: BowRigIn['figure'], foreRake?: number): BowRigIn {
  const D = deckHeightOf(c);
  return {
    L: c.L, D, bowZ: c.L / 2 + rakeAt(1, c.L), bowTop: D + sheerAt(1, c.L), foreTop: D + 0.9 + c.decks * 0.2 + 0.12,
    foreZ: c.masts[0] * c.L, foreH: mastHeightOf(c, 0), foreRake, sc: c.L / 15, figure,
  };
}

export interface BowRig {
  /** Bugspriet: Fuß (in der Back), Nock (= Eselshaupt), Mitte, Länge, Neigung, Radien; Austritt der Achse über dem Vorsteven, Länge außenbords */
  sprit: { heel: P2; tip: P2; mid: P2; len: number; tilt: number; rHeel: number; rTip: number; exit: P2; outLen: number };
  /** Eselshaupt (Block an der Nock, hält den Klüverbaum), halbe Höhe und Länge */
  cap: { c: P2; hy: number; hz: number };
  /** Klüverbaum: liegt auf dem Bugspriet, läuft durch das Eselshaupt nach vorn */
  jib: { heel: P2; tip: P2; r0: number; r1: number };
  /** Stampfstock unter dem Eselshaupt, Stampfstag von seinem Fuß zur Klüverbaum-Nock */
  striker: { top: P2; bottom: P2; r: number };
  martingale: { a: P2; b: P2 };
  /** Wasserstage (Schegg dicht über der Wasserlinie → Unterseite Bugspriet); nur ohne Galionsfigur sichtbar */
  bobstays: { a: P2; b: P2 }[];
  /** Zurring: Bugspriet-Unterseite knapp vor dem Vorsteven → Kopf des Knies (hinter der Figur) */
  gammon: { a: P2; b: P2; turns: number };
  /** Galionsknie: Wasserlinie bis Kopf (yh), Vorsprung des Kopfes vor dem Steven, Dicke der Vorderkante, Halbbreite */
  knee: { y0: number; yh: number; reach: number; lip: number; half: number };
  /** Vorstag: Eselshaupt des Fockmasts (a) → Oberseite Bugspriet (b) */
  stay: { a: P2; b: P2 };
  /** Punkte, über die der Vorstag hinweggeht: Umrisslinie der Figur samt Abstand */
  clear: P2[];
  margin: number;
}

export const BOW_RIG = {
  /** Neigung des Bugspriets (rad, 25°) */
  tilt: 0.4363,
  /** Unterseite des Rundholzes über der Back am Vorsteven (m) */
  exitUp: 0.42,
  /** Länge außenbords bis zum Eselshaupt (Anteil der Schiffslänge), Klüverbaum vor dem Eselshaupt (Anteil) */
  outK: 0.2, jibK: 0.13,
  /** Radius am Fuß je Maßstab (m), größter Radius (m), Verjüngung zur Nock */
  rK: 0.095, rMax: 0.42, taper: 0.7,
  /** Fuß unter der Back (m) */
  heelBelow: 0.3,
  /** Stampfstock: Länge (Anteil der Schiffslänge) */
  strikerK: 0.055,
  /** Galionsknie: Kopf unter der Back (m), Vorsprung (Anteil der Länge, Grenzen in m), Unterkante über Wasser (m), Vorderkante (m), Halbbreite */
  kneeDrop: 0.28, reachK: 0.058, reachMin: 1.0, reachMax: 4.0, kneeY0: 0.3, lip: 0.24, halfMin: 0.12, halfK: 0.0028, halfMax: 0.3,
  /** Hohlform der Vorderkante (Exponent) */
  kneePow: 2.2,
  /** Wasserstage: Fuß über Wasser (m) und Lage am Bugspriet (Anteil außenbords) */
  bobFoot: [0.85, 1.6], bobAt: [0.9, 0.62],
  /** Abstand zur Figur (m, wächst etwas mit der Schiffsgröße) */
  margin: 0.2, marginSc: 0.03,
  /** Vorstag: Anschlag am Fockmast (Anteil der Masthöhe = Eselshaupt des Untermasts) und am Bugspriet (Anteil außenbords) */
  stayTop: 0.56, stayAt: 0.45,
  /** Abstand des Vorstags über den Umrisspunkten (m) */
  stayClear: 0.08,
} as const;

const clampK = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Durchhang des Vorstags (m, straff gespannt) */
export function BOW_STAY_SAG(sc: number): number { return 0.06 + 0.015 * sc; }

/** Höhe der Bugspriet-Oberkante an der Stelle z (Achse + Radius, senkrecht gemessen) */
export function spritTop(r: Pick<BowRig, 'sprit'>, z: number): number {
  const s = r.sprit, span = Math.max(1e-6, s.tip.z - s.heel.z);
  const k = clampK((z - s.heel.z) / span, 0, 1);
  const axis = s.heel.y + (z - s.heel.z) * Math.tan(s.tilt);
  return axis + (s.rHeel + (s.rTip - s.rHeel) * k) / Math.cos(s.tilt);
}

/** Punkt auf der Bugspriet-Achse im Abstand `d` (m) vom Austritt (negativ = binnenbords) */
export function spritAt(r: Pick<BowRig, 'sprit'>, d: number): P2 {
  const s = r.sprit;
  return { z: s.exit.z + d * Math.cos(s.tilt), y: s.exit.y + d * Math.sin(s.tilt) };
}

/** Radius des Bugspriets im Abstand `d` vom Austritt */
export function spritR(r: Pick<BowRig, 'sprit'>, d: number): number {
  const s = r.sprit, inLen = s.len - s.outLen;
  const k = clampK((d + inLen) / Math.max(1e-6, s.len), 0, 1);
  return s.rHeel + (s.rTip - s.rHeel) * k;
}

/**
 * Abstand eines Stags (Gerade a → b mit Durchhang `sag` in der Mitte) über den Punkten von `clear` (negativ = durch die Figur).
 * Ein Stag, das nicht vor allen Punkten endet, gilt als verletzt.
 */
export function stayClearance(r: Pick<BowRig, 'clear'> & Partial<Pick<BowRig, 'sprit'>>, a: P2, b: P2, sag = 0): number {
  let c = Number.POSITIVE_INFINITY;
  const span = b.z - a.z;
  const sp = r.sprit;
  for (const p of r.clear) {
    if (p.z >= b.z - 1e-6) {
      // 4.9.8c-7: der Vorstag endet auf dem hohen Bugspriet – vor seinem Fuß schützt das Rundholz selbst; die Figur muss dort unter dessen
      // Unterseite bleiben (ohne Bugspriet-Angabe wie bisher: die Figur ragte über den Fuß des Stags hinaus)
      if (!sp) return -1;
      const k = Math.tan(sp.tilt), d = Math.hypot(p.z - sp.heel.z, (p.z - sp.heel.z) * k);
      const rr = sp.rHeel + (sp.rTip - sp.rHeel) * Math.max(0, Math.min(1, d / Math.max(1e-6, sp.len)));
      const under = sp.heel.y + (p.z - sp.heel.z) * k - rr / Math.cos(sp.tilt);
      if (under - p.y < c) c = under - p.y;
      continue;
    }
    if (p.z <= a.z || span <= 1e-6) continue;
    const t = (p.z - a.z) / span;
    const y = a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t);
    if (y - p.y < c) c = y - p.y;
  }
  return c;
}

/**
 * Vorsteven in der Mittelebene (z bei Höhe y), dieselbe Rechnung wie `hull_place(1, 0, py)` in tools/blender/gmship_hull.py: Sprung und
 * Vorsprung des Stevens wachsen mit der Höhe; über der Deckskante steht der Stevenkopf mit 0,3 m Vorlage je Meter.
 */
export function stemZAt(i: Pick<BowRigIn, 'L' | 'D'>, y: number): number {
  const HL = i.L / 2, rise = sheerAt(1, i.L), rk = rakeAt(1, i.L), D = i.D;
  const at = (py: number): P2 => {
    const pyy = py < 0 ? py * (1 - 0.15 * 1.6) : py;
    const topK = clampK((py + 0.3) / (D + 0.3), 0, 1);
    return { y: pyy + (py > 0.5 ? rise : rise * Math.max(0, (py + 1.05) / (D + 1.05))), z: HL + rk * Math.pow(topK, 1.3) };
  };
  const top = at(D);
  if (y >= top.y) return top.z + 0.3 * (y - top.y);
  let prev = at(-0.6);
  if (y <= prev.y) return prev.z;
  for (let k = 1; k <= 120; k++) {
    const p = at(-0.6 + (k / 120) * (D + 0.6));
    if (p.y >= y) { const t = (y - prev.y) / Math.max(1e-9, p.y - prev.y); return prev.z + (p.z - prev.z) * t; }
    prev = p;
  }
  return top.z;
}

/** Maße des Galionsknies einer Klasse */
export function kneeOf(i: Pick<BowRigIn, 'L' | 'foreTop'>): BowRig['knee'] {
  const B = BOW_RIG;
  return {
    y0: B.kneeY0, yh: i.foreTop - B.kneeDrop, reach: clampK(B.reachK * i.L, B.reachMin, B.reachMax), lip: B.lip,
    half: clampK(B.halfMin + B.halfK * i.L, B.halfMin, B.halfMax),
  };
}

/** Vorderkante des Galionsknies (z) auf Höhe y: dicht am Steven an der Wasserlinie, hohl geschwungen bis zum weit vorgezogenen Kopf */
export function kneeFront(i: Pick<BowRigIn, 'L' | 'D' | 'foreTop'>, y: number, knee = kneeOf(i)): number {
  const u = clampK((y - knee.y0) / Math.max(1e-6, knee.yh - knee.y0), 0, 1);
  const zs = stemZAt(i, Math.min(y, knee.yh));
  return zs + knee.lip + (knee.reach - knee.lip) * Math.pow(u, BOW_RIG.kneePow);
}

/** Bugspriet, Galionsknie, Stage und Wasserstage einer Klasse */
export function bowRig(i: BowRigIn): BowRig {
  const B = BOW_RIG;
  const m = B.margin + B.marginSc * Math.min(4, i.sc);
  const tilt = B.tilt, ct = Math.cos(tilt), st = Math.sin(tilt);
  const rHeel = Math.min(B.rMax, B.rK * i.sc), rTip = rHeel * B.taper;
  // Achse am Vorsteven: Unterseite `exitUp` über der Back
  const exit = { z: i.bowZ, y: i.foreTop + B.exitUp + rHeel / ct };
  const inLen = (exit.y - (i.foreTop - B.heelBelow)) / st;
  const outLen = B.outK * i.L;
  const heel = { z: exit.z - inLen * ct, y: exit.y - inLen * st };
  const tip = { z: exit.z + outLen * ct, y: exit.y + outLen * st };
  const sprit = { heel, tip, mid: { z: (heel.z + tip.z) / 2, y: (heel.y + tip.y) / 2 }, len: inLen + outLen, tilt, rHeel, rTip, exit, outLen };
  const rig = { sprit } as BowRig;
  const at = (d: number) => spritAt(rig, d);
  // Eselshaupt um die Nock, Klüverbaum darauf (von 0,7 außenbords durch das Eselshaupt nach vorn)
  const capHy = rTip * 2.3, capHz = rTip * 1.1;
  const up = { z: -st, y: ct };
  const rJ0 = rTip * 0.72, rJ1 = rJ0 * 0.6;
  const j0 = at(outLen * 0.7), j1 = at(outLen + B.jibK * i.L);
  const lift = (p: P2, k: number): P2 => ({ z: p.z + up.z * k, y: p.y + up.y * k });
  const jib = { heel: lift(j0, spritR(rig, outLen * 0.7) + rJ0 + 0.01), tip: lift(j1, rTip + rJ0 * 0.85), r0: rJ0, r1: rJ1 };
  const capC = lift(tip, rJ0 * 0.9);
  // Stampfstock senkrecht unter dem Eselshaupt
  const sTop = { z: tip.z + 0.05, y: tip.y - rTip / ct - 0.02 };
  const striker = { top: sTop, bottom: { z: sTop.z + 0.12 * B.strikerK * i.L, y: sTop.y - B.strikerK * i.L }, r: Math.max(0.05, rTip * 0.42) };
  // Galionsknie und Wasserstage (Schegg dicht über Wasser → Unterseite Bugspriet)
  const knee = kneeOf(i);
  const under = (d: number): P2 => { const p = at(d), r = spritR(rig, d); return { z: p.z + r * st, y: p.y - r * ct }; };
  const bobstays = B.bobFoot.map((yb, k) => ({ a: { z: kneeFront(i, yb, knee) - 0.04, y: yb }, b: under(outLen * B.bobAt[k]) }));
  // Zurring: 0,35 m vor dem Austritt hinunter auf den Kopf des Knies
  const gA = under(Math.max(0.3, knee.reach * 0.22));
  const gammon = { a: gA, b: { z: gA.z - 0.08, y: knee.yh + 0.02 }, turns: Math.max(5, Math.round(4 + i.sc * 1.5)) };
  // Vorstag: Eselshaupt des Fockmasts (mit Fall) → Oberseite Bugspriet
  const rake = i.foreRake ?? 0.06, hA = i.foreH * B.stayTop;
  const a = { z: i.foreZ - hA * Math.sin(rake), y: i.D + hA * Math.cos(rake) };
  const sb = at(outLen * B.stayAt);
  const b = { z: sb.z, y: spritTop(rig, sb.z) + 0.02 };
  // Umrisslinie der Figur samt Abstand (nur für die Prüfung des Vorstags)
  const clear: P2[] = [];
  const fi = i.figure;
  if (fi && fi.profile && fi.profile.length) for (const p of fi.profile) clear.push({ z: p.z + m, y: p.y + m });
  else if (fi) clear.push({ z: fi.front + m, y: fi.top + m });
  return {
    sprit, cap: { c: capC, hy: capHy, hz: capHz }, jib, striker, martingale: { a: striker.bottom, b: jib.tip }, bobstays, gammon, knee,
    stay: { a, b }, clear, margin: m,
  };
}
