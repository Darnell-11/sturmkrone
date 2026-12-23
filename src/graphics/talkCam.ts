// Update 6.0 · Gesprächs-Kamera (rein, ohne three.js): Über-die-Schulter-Einstellungen aus den beiden Köpfen. Während die Person spricht, steht
// die Kamera hinter der Schulter der Spielfigur; antwortet der Kapitän, kommt der Gegenschuss über die Schulter der Person. Beide Einstellungen
// liegen immer auf derselben Seite der Blickachse (die Figuren tauschen im Bild nie die Seiten). Ist kein Platz (Tresen, Wand, Reling), rückt
// die Kamera heran, wechselt vor Gesprächsbeginn einmal die Seite, geht ins Profil oder zuletzt in den Blick der zuhörenden Figur – dieser liegt
// immer zwischen den beiden und ist damit immer frei. Die Lage der Köpfe kommt je Bild neu: an Bord fährt die Kamera mit dem Schiff mit.

export interface HeadPos { x: number; y: number; z: number }
export type TalkShot = 'npc' | 'self';
/** Art der Einstellung: Schulter (Abstand hinter der zuhörenden Figur), Profil von der Seite, Blick der zuhörenden Figur */
export interface TalkVariant { kind: 'schulter' | 'profil' | 'blick'; back: number; lat: number; up: number }
export interface TalkPose { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov: number }

export const TALK_CAM = {
  /** Bildhöhe in Metern am Gesicht der sprechenden Figur: Quer- und Hochformat, Anfang und Ende der langsamen Heranfahrt */
  frame: { quer: [1.16, 0.94], hoch: [2.1, 1.9] },
  /** Dauer der Heranfahrt (s) */
  push: 9,
  /** Lage des Gesichts im Bild (−1 … 1): aus der Mitte weg von der Schulter im Vordergrund, über der Sprechtafel */
  at: { quer: { x: 0.14, y: 0.27 }, hoch: { x: 0.04, y: 0.34 } },
  fov: { min: 13, max: 52 },
  /** Fahrt in das Gespräch hinein und wieder hinaus (s) */
  blend: 0.95,
  /** Umstehende bis so weit (m) hinter dem Gesicht gehören zum Vordergrund und treten nach diesem Anteil der Fahrt aus dem Bild */
  back: 1.1,
  crowd: 0.45,
  /** freier Raum um die Kamera (m) */
  clear: 0.3,
  /**
   * Bildtiefe: so weit (m) reicht der Blick am Gesicht vorbei in den Hintergrund. Steht dicht dahinter eine Wand, kostet das bis zu `flat`
   * Plätze in der Reihenfolge – bei sonst gleicher Sicht gewinnt die Seite, auf der Gassen, Lichter und Himmel im Bild stehen.
   */
  deep: 14, flat: 0.9,
  /** Mindestabstand der Figuren, ab dem hinter der Schulter Platz im Bild ist */
  minGap: 0.85,
} as const;

/** Einstellungen in der Reihenfolge, in der sie versucht werden */
export const TALK_VARIANTS: readonly TalkVariant[] = [
  { kind: 'schulter', back: 1.85, lat: 0.94, up: 0.16 },
  { kind: 'schulter', back: 1.3, lat: 0.7, up: 0.12 },
  { kind: 'schulter', back: 0.98, lat: 0.62, up: 0.06 },
  { kind: 'schulter', back: 0.72, lat: 0.58, up: 0.08 },
  { kind: 'schulter', back: 0.5, lat: 0.62, up: 0.12 },
  { kind: 'schulter', back: 0.95, lat: 0.5, up: 0.42 },
  { kind: 'profil', back: 0, lat: 1.75, up: 0.02 },
  { kind: 'profil', back: 0, lat: 1.25, up: 0.05 },
  { kind: 'blick', back: -0.3, lat: 0, up: 0.02 },
];

/**
 * Kameralage einer Einstellung. `speaker` = Gesicht, das im Bild steht, `listener` = Figur im Vordergrund; `side` = ±1 (Seite der Achse Person →
 * Spielfigur, für beide Einstellungen dieselbe), `t` = Sekunden seit Beginn der Einstellung, `aspect` = Breite ÷ Höhe.
 */
export function talkPose(speaker: HeadPos, listener: HeadPos, shot: TalkShot, side: number, v: TalkVariant, aspect: number, t: number, out: TalkPose): TalkPose {
  let ux = speaker.x - listener.x, uz = speaker.z - listener.z;
  const gap = Math.hypot(ux, uz) || 1;
  ux /= gap; uz /= gap;
  // rechts der Blickrichtung der Kamera; im Gegenschuss dreht sich die Achse um, die Seite in der Welt bleibt gleich
  const s = shot === 'npc' ? side : -side, rx = -uz * s, rz = ux * s;
  const tall = aspect < 0.8;
  const near = Math.max(0, TALK_CAM.minGap + 0.45 - gap);
  if (v.kind === 'profil') {
    const mx = (speaker.x * 0.62 + listener.x * 0.38), mz = (speaker.z * 0.62 + listener.z * 0.38);
    out.px = mx + rx * v.lat - ux * 0.55; out.pz = mz + rz * v.lat - uz * 0.55; out.py = speaker.y + v.up;
  } else {
    const back = v.back + (v.back > 0 ? near * 0.5 : 0),
      // ist die sprechende Figur kleiner, rückt die Kamera weiter zur Seite: der Rücken vorn nimmt ihr sonst das halbe Bild
      lat = v.lat * (tall ? 0.62 : 1) + (v.back > 1 ? Math.min(0.3, Math.max(0, listener.y - speaker.y) * 1.4) : 0);
    out.px = listener.x - ux * back + rx * lat; out.pz = listener.z - uz * back + rz * lat; out.py = listener.y + v.up;
    // größere und kleinere Figuren: die Kamera hält ihre Höhe zwischen den Augenlinien
    out.py += (speaker.y - listener.y) * 0.35;
  }
  const dx = speaker.x - out.px, dy = speaker.y - out.py, dz = speaker.z - out.pz;
  const flat = Math.hypot(dx, dz) || 1e-3, dist = Math.hypot(flat, dy);
  const F = tall ? TALK_CAM.frame.hoch : TALK_CAM.frame.quer, k = Math.min(1, Math.max(0, t / TALK_CAM.push)), e = k * k * (3 - 2 * k);
  const h = F[0] + (F[1] - F[0]) * e;
  const fov = Math.min(TALK_CAM.fov.max, Math.max(TALK_CAM.fov.min, (2 * Math.atan(h / 2 / dist) * 180) / Math.PI));
  // Blickrichtung so drehen, dass das Gesicht genau an seiner Stelle im Bild steht
  const at = tall ? TALK_CAM.at.hoch : TALK_CAM.at.quer, tv = Math.tan((fov * Math.PI) / 360);
  const nx = v.kind === 'blick' ? 0 : at.x * s;
  const yaw = Math.atan2(dx, dz) + Math.atan(nx * tv * aspect);
  const pitch = Math.atan2(dy, flat) - Math.atan(at.y * tv);
  const c = Math.cos(pitch);
  out.lx = out.px + Math.sin(yaw) * c * dist; out.ly = out.py + Math.sin(pitch) * dist; out.lz = out.pz + Math.cos(yaw) * c * dist;
  out.fov = fov;
  return out;
}

/** Wie frei ist eine Einstellung? 1 = ungehindert (Sichtlinie vom Gesicht zur Kamera und freier Raum um sie) */
export interface TalkSight { free(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number; room(x: number, y: number, z: number): boolean }

export interface TalkSetup { side: number; npc: TalkVariant; self: TalkVariant }
const LAST = TALK_VARIANTS[TALK_VARIANTS.length - 1];
/** Zusätzliche Sichtstrahlen um die Gesichtsmitte: seitlich über Kopf und Schultern, dazu die Brust [quer, hoch] in Metern */
const FACE_RAYS: readonly (readonly [number, number])[] = [[-0.09, 0], [0.09, 0], [-0.18, -0.04], [0.18, -0.04], [0, -0.32]];
const RAY_COST = 1.4;
/** Hintergrund-Strahlen: neben dem Gesicht vorbei, quer in Metern am Gesicht (zur freien Bildhälfte hin stärker) */
const DEEP_RAYS = [-0.9, 0.45, 1.3] as const;
/** Bildränder auf Höhe des Gesichts (Anteil der halben Bildbreite): eine Hausecke, die dort hereinragt, steht scharf und hell neben der Figur */
const EDGE_RAYS = [-0.86, 0.86] as const;
const EDGE_COST = 0.8;
/** … gemessen von knapp hinter dem Gesicht aus: was genau in der Schärfeebene steht, stört am meisten */
const EDGE_BACK = 0.45;
const probe: TalkPose = { px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0, fov: 40 };

/** Bei Gesprächsbeginn einmal: Seite und Einstellungen wählen (für beide Richtungen auf derselben Seite der Achse) */
export function planTalk(npc: HeadPos, self: HeadPos, aspect: number, sight: TalkSight, prefer = 1): TalkSetup {
  // Kosten einer Einstellung = ihr Platz in der Reihenfolge plus ein Aufschlag je verdecktem Strahl neben der Gesichtsmitte: ein Tau oder eine
  // Stange quer durchs Gesicht ist schlechter als eine engere Einstellung. Raum um die Kamera und freie Gesichtsmitte sind Pflicht.
  let at = 0, cost = 0;
  const best = (shot: TalkShot, side: number) => {
    const sp = shot === 'npc' ? npc : self, li = shot === 'npc' ? self : npc, n = TALK_VARIANTS.length - 1;
    at = n; cost = n;
    for (let i = 0; i < n && i < cost; i++) {
      const p = talkPose(sp, li, shot, side, TALK_VARIANTS[i], aspect, 0, probe), px = p.px, py = p.py, pz = p.pz;
      if (!sight.room(px, py, pz) || sight.free(sp.x, sp.y, sp.z, px, py, pz) < 0.999) continue;
      const dx = sp.x - px, dz = sp.z - pz, d = Math.hypot(dx, dz) || 1;
      let c = i;
      for (const [w, h] of FACE_RAYS) { if (c >= cost) break; if (sight.free(sp.x + (dz / d) * w, sp.y + h, sp.z - (dx / d) * w, px, py, pz) < 0.999) c += RAY_COST; }
      // Hintergrund: eine leere Wand gleich hinter dem Kopf macht aus der Nahaufnahme ein Passbild
      if (c < cost) {
        let open = 0;
        const s = shot === 'npc' ? side : -side;
        for (const ray of DEEP_RAYS) {
          const w = ray * s;
          const ax = sp.x + (dz / d) * w + (dx / d) * 0.5, az = sp.z - (dx / d) * w + (dz / d) * 0.5, ex = ax - px, ez = az - pz, l = Math.hypot(ex, ez) || 1;
          open += sight.free(ax + (ex / l) * TALK_CAM.deep, sp.y + 0.1, az + (ez / l) * TALK_CAM.deep, ax, sp.y + 0.1, az);
        }
        c += TALK_CAM.flat * (1 - open / DEEP_RAYS.length);
        const half = Math.tan((p.fov * Math.PI) / 360) * aspect * d, mid = (aspect < 0.8 ? TALK_CAM.at.hoch.x : TALK_CAM.at.quer.x) * s;
        for (const e of EDGE_RAYS) {
          if (c >= cost) break;
          const w = (mid + e) * half;
          if (sight.free(sp.x + (dz / d) * w + (dx / d) * EDGE_BACK, sp.y, sp.z - (dx / d) * w + (dz / d) * EDGE_BACK, px, py, pz) < 0.999) c += EDGE_COST;
        }
      }
      if (c < cost) { cost = c; at = i; }
    }
  };
  let win = prefer, wa = 99, wb = 99, sum = Infinity;
  for (const side of [prefer, -prefer]) {
    best('npc', side); const a = at, ca = cost;
    best('self', side); const b = at, cb = cost;
    // die Person ist öfter im Bild als der Kapitän
    if (ca * 1.5 + cb < sum) { sum = ca * 1.5 + cb; win = side; wa = a; wb = b; }
    if (sum < 1e-6) break;
  }
  return { side: win, npc: TALK_VARIANTS[wa] ?? LAST, self: TALK_VARIANTS[wb] ?? LAST };
}

/** Steht jemand im Bild oder in der Kamera? (Abstand eines Unbeteiligten zur Strecke Kamera → Gesicht, waagerecht) */
export function inTheWay(p: { px: number; pz: number }, face: HeadPos, x: number, z: number, r = 0.62): boolean {
  const dx = face.x - p.px, dz = face.z - p.pz, l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - p.px) * dx + (z - p.pz) * dz) / l2));
  const rr = r + 0.35 * (1 - t);
  return (p.px + dx * t - x) ** 2 + (p.pz + dz * t - z) ** 2 < rr * rr;
}

/**
 * Steht jemand vorn im Bild neben den beiden? Angeschnittene Umstehende auf Höhe der Sprechenden oder näher stören die Einstellung; wer mehr als
 * `TALK_CAM.back` hinter dem Gesicht steht, bleibt als Leben im Hintergrund.
 */
export function crowdsFrame(q: TalkPose, face: HeadPos, aspect: number, x: number, z: number): boolean {
  const vx = q.lx - q.px, vz = q.lz - q.pz, l = Math.hypot(vx, vz) || 1, fx = vx / l, fz = vz / l;
  const d = (x - q.px) * fx + (z - q.pz) * fz, ds = (face.x - q.px) * fx + (face.z - q.pz) * fz;
  if (d < -0.3 || d > ds + TALK_CAM.back) return false;
  const half = Math.tan((q.fov * Math.PI) / 360) * aspect * Math.max(0, d) + 0.45;
  return Math.abs((x - q.px) * fz - (z - q.pz) * fx) < half;
}
