/**
 * Patch 4.9.8b – deterministischer Tagesablauf der Fill-Bevölkerung (rein, ohne three.js): aus (Uhrzeit, Wetter, Insel-Startwert) folgt für
 * jede Person, was sie tut und wo. Gleiche Eingaben ergeben auf jedem Rechner dieselbe Verteilung (keine Zufallsquelle außer dem Startwert,
 * keine Abhängigkeit von Bildrate oder Vorgeschichte). Wie die Figuren dorthin GEHEN (ohne Teleport), entscheidet die Engine.
 */
import type { DayPhase, FillRoleDef, IslandLifeBlueprint, LifeAct, Spot, WeatherMode } from './islandLifeBlueprint';

/** Länge eines Abschnitts im Tagesablauf (Spielstunden): so lange bleibt eine Person an einem Platz */
export const SLOT_HOURS = 2;
/** Gesprächsrunden: 2 – 3 Leute im Kreis (Abstand zur Mitte) */
export const TALK = { size: 3, radius: 0.72 } as const;

/** Tagesabschnitt der Stunde (0 … 24): Morgen 06 – 11, Mittag 11 – 18, Abend 18 – 01, tiefe Nacht 01 – 06 */
export function dayPhase(hour: number): DayPhase {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 6 && h < 11) return 'morgen';
  if (h >= 11 && h < 18) return 'mittag';
  if (h >= 18 || h < 1) return 'abend';
  return 'nacht';
}

/** Wetter-Stufe aus der Wetterkennung und der Orkan-Stärke (`fury`); Bewölkt und Nebel zählen als klar */
export function weatherMode(id: string, fury = 0): WeatherMode {
  if (id === 'orkan' || fury > 0.5) return 'orkan';
  if (id === 'sturm') return 'sturm';
  if (id === 'regen') return 'regen';
  return 'klar';
}

/** 32-Bit-Mischung mehrerer Ganzzahlen (FNV-ähnlich, mit Lawineneffekt) */
export function hashN(a: number, b = 0, c = 0, d = 0): number {
  let h = 2166136261 ^ (a | 0);
  for (const v of [b, c, d]) {
    h = Math.imul(h ^ (v | 0), 16777619);
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  }
  return h >>> 0;
}
const unit = (h: number) => (h % 100003) / 100003;

/** Eine Person der Fill-Bevölkerung (aus dem Blueprint abgeleitet, nie gespeichert) */
export interface FillAgent {
  index: number;
  def: FillRoleDef;
  /** Nummer innerhalb der Rolle (Wachen: die ersten halten im Orkan ihren Posten) */
  roleIndex: number;
  /** Gehtempo (m/s), Körpergröße (Faktor), Schrittphase (0 … 1), Startwert des Aussehens */
  pace: number;
  scale: number;
  phase: number;
  lookSeed: number;
  /** eigene Haustür (Index in `doors`) */
  home: number;
}

/** Bevölkerung eines Blueprints (deterministisch, Reihenfolge = Rollen-Reihenfolge) */
export function rosterOf(bp: IslandLifeBlueprint): FillAgent[] {
  const out: FillAgent[] = [];
  const nDoors = Math.max(1, bp.fillPopulation.doors.length);
  bp.fillPopulation.roles.forEach((def, ri) => {
    for (let k = 0; k < def.count; k++) {
      const i = out.length, h = hashN(bp.seed, ri + 1, k + 1, 77);
      out.push({
        index: i, def, roleIndex: k,
        pace: def.speed[0] + unit(h) * (def.speed[1] - def.speed[0]),
        scale: def.scale[0] + unit(hashN(h, 3)) * (def.scale[1] - def.scale[0]),
        phase: unit(hashN(h, 5)),
        lookSeed: hashN(h, 7),
        home: hashN(h, 11) % nDoors,
      });
    }
  });
  return out;
}

/** Plan einer Person: Tätigkeit und Zielort (Inselkoordinaten) */
export interface Assignment {
  act: LifeAct;
  /** Zone (null bei Streife, Sitzplatz ohne Zone, Haustür) */
  zone: string | null;
  spot: number;
  seat: number;
  loop: number;
  door: number;
  /** Gesprächsrunde (Mitte = Platz der Zone) und Größe der Runde */
  group: number;
  groupSize: number;
  x: number; z: number; yaw: number;
  /** im Unwetter: zügig und geduckt */
  brisk: boolean;
}

export function emptyAssignment(): Assignment {
  return { act: 'inside', zone: null, spot: -1, seat: -1, loop: -1, door: 0, group: -1, groupSize: 0, x: 0, z: 0, yaw: 0, brisk: false };
}

/**
 * Verteilung der ganzen Bevölkerung für (Stunde, Wetter). `out` wird wiederverwendet (gleich lang wie `roster`). Plätze werden in
 * Reihenfolge der Personen vergeben (wer zuerst kommt, hat den Platz) – so bleibt das Ergebnis auch bei Engpässen eindeutig.
 */
export function planPopulation(bp: IslandLifeBlueprint, roster: readonly FillAgent[], hour: number, weather: WeatherMode, out: Assignment[]): Assignment[] {
  const P = bp.fillPopulation, phase = dayPhase(hour);
  const h24 = ((hour % 24) + 24) % 24;
  const slot = Math.floor(((h24 - 6 + 24) % 24) / SLOT_HOURS);
  const taken = new Set<string>();
  const seatTaken = new Set<number>();
  const groups = new Map<string, number[]>();
  while (out.length < roster.length) out.push(emptyAssignment());
  out.length = roster.length;
  const zoneById = new Map(P.zones.map((z) => [z.id, z] as const));
  let guards = 0;
  for (const ag of roster) {
    const a = out[ag.index];
    a.act = 'inside'; a.zone = null; a.spot = -1; a.seat = -1; a.loop = -1; a.group = -1; a.groupSize = 0;
    a.door = ag.home; a.brisk = weather !== 'klar';
    const def = ag.def, h = hashN(bp.seed, ag.index + 1, slot + 1, DAY_KEY[phase]);
    let rule = def.schedule[phase];
    let zones: readonly string[] = rule.zones;
    let act: LifeAct = rule.act;
    // draußen oder zu Hause? (je Tagesabschnitt fest, nicht je Abschnitt: wer morgens draußen ist, bleibt bis Mittag draußen)
    const outside = unit(hashN(bp.seed, ag.index + 1, DAY_KEY[phase], 501)) < rule.out;
    if (weather === 'orkan') {
      if (def.role === 'wache' && guards < P.orkanGuards && P.patrolLoops.length) {
        const lp = P.patrolLoops[guards % P.patrolLoops.length];
        guards++;
        a.act = 'stand'; a.loop = P.patrolLoops.indexOf(lp);
        a.x = lp.post[0]; a.z = lp.post[1]; a.yaw = lp.post[2];
        continue;
      }
      if (!def.orkan.length) { placeDoor(bp, a); continue; }
      zones = def.orkan; act = 'shelter';
      rule = { zones, act, out: 1 };
    } else if (!outside) {
      placeDoor(bp, a); continue;
    } else if (act !== 'patrol' && (weather === 'sturm' || (weather === 'regen' && !def.hardy))) {
      if (act !== 'sit' || !zones.every((z) => zoneById.get(z)?.covered || seatZoneCovered(bp, z))) {
        if (def.rain.length) { zones = def.rain; act = act === 'sit' ? 'sit' : 'shelter'; }
        else { placeDoor(bp, a); continue; }
      }
    }
    a.act = act;
    if (act === 'carry') {
      // 6.0: eine Person je Trägerstrecke; Standplatz = Landende (die Engine führt den Mann mit seiner Last hin und her)
      const c = P.carry?.[ag.roleIndex];
      if (!c) { placeDoor(bp, a); continue; }
      a.loop = ag.roleIndex; a.x = c.a.at[0]; a.z = c.a.at[1]; a.yaw = c.a.at[2];
      continue;
    }
    if (act === 'patrol') {
      const n = P.patrolLoops.length;
      if (!n) { placeDoor(bp, a); continue; }
      a.loop = (ag.roleIndex + slot) % n;
      const pts = P.patrolLoops[a.loop].pts, k = h % pts.length;
      a.x = pts[k][0]; a.z = pts[k][1]; a.yaw = 0;
      continue;
    }
    if (act === 'sit') {
      const seats = P.seatAnchors;
      let pick = -1;
      for (let i = 0; i < seats.length && pick < 0; i++) {
        const s = (h + i) % seats.length;
        if (!seatTaken.has(s) && zones.includes(seats[s].zone)) pick = s;
      }
      if (pick >= 0) {
        seatTaken.add(pick);
        const s = seats[pick];
        a.seat = pick; a.zone = s.zone; a.x = s.x; a.z = s.z; a.yaw = s.yaw;
        continue;
      }
      // alle Plätze besetzt: im selben Raum stehen
      act = 'stand'; a.act = 'stand';
    }
    // Standplatz in einer der Zonen (Zone nach Startwert, dann der nächste freie Platz)
    let ok = false;
    for (let zi = 0; zi < zones.length && !ok; zi++) {
      const zid = zones[(h + zi) % zones.length], zone = zoneById.get(zid);
      if (!zone || !zone.spots.length) continue;
      if (zone.kind === 'talk' && act !== 'shelter') {
        // Gesprächsrunde: erst Runden auffüllen, die schon jemand begonnen hat, dann eine neue
        for (let si = 0; si < zone.spots.length && !ok; si++) {
          const s = (hashN(h, 3) + si) % zone.spots.length, key = `${zid}:${s}`, g = groups.get(key);
          if (g && g.length < TALK.size) { g.push(ag.index); a.zone = zid; a.spot = s; a.act = 'talk'; ok = true; }
        }
        for (let si = 0; si < zone.spots.length && !ok; si++) {
          const s = (hashN(h, 3) + si) % zone.spots.length, key = `${zid}:${s}`;
          if (!groups.has(key)) { groups.set(key, [ag.index]); a.zone = zid; a.spot = s; a.act = 'talk'; ok = true; }
        }
        continue;
      }
      for (let si = 0; si < zone.spots.length && !ok; si++) {
        const s = (hashN(h, 5) + si) % zone.spots.length, key = `${zid}:${s}`;
        if (taken.has(key)) continue;
        taken.add(key);
        const sp = zone.spots[s];
        a.zone = zid; a.spot = s; a.x = sp[0]; a.z = sp[1]; a.yaw = sp[2];
        ok = true;
      }
    }
    if (!ok) placeDoor(bp, a);
  }
  // Gesprächsrunden aufstellen: im Kreis um die Mitte, Blick zur Mitte; wer allein bleibt, steht am Platz und wartet
  let gid = 0;
  for (const [key, members] of groups) {
    const [zid, si] = key.split(':'), zone = zoneById.get(zid)!, c = zone.spots[Number(si)];
    const n = members.length;
    for (let k = 0; k < n; k++) {
      const a = out[members[k]];
      a.group = gid; a.groupSize = n;
      if (n < 2) { a.act = 'stand'; a.x = c[0]; a.z = c[1]; a.yaw = c[2]; continue; }
      const ang = c[2] + (k / n) * Math.PI * 2;
      a.x = c[0] + Math.sin(ang) * TALK.radius;
      a.z = c[1] + Math.cos(ang) * TALK.radius;
      a.yaw = Math.atan2(c[0] - a.x, c[1] - a.z);
    }
    gid++;
  }
  return out;
}

const DAY_KEY: Record<DayPhase, number> = { morgen: 1, mittag: 2, abend: 3, nacht: 4 };

function seatZoneCovered(bp: IslandLifeBlueprint, zone: string): boolean {
  const z = bp.fillPopulation.zones.find((q) => q.id === zone);
  return !!z && (!!z.covered || !!z.indoor);
}

function placeDoor(bp: IslandLifeBlueprint, a: Assignment) {
  const doors = bp.fillPopulation.doors;
  a.act = 'inside'; a.zone = null;
  if (!doors.length) { a.x = 0; a.z = 0; a.yaw = 0; return; }
  const d = doors[a.door % doors.length];
  a.x = d.x; a.z = d.z; a.yaw = d.yaw;
}

/** Was die Haupt-Figur gerade tut: arbeiten (am Tag), ruhig an der Station (nachts) oder am trockenen Platz (Sturm, Orkan) */
export interface HeroPlan { at: Spot; working: boolean; sheltered: boolean }
export function heroPlan(work: Spot, shelter: Spot, hour: number, weather: WeatherMode, out: HeroPlan): HeroPlan {
  const h = ((hour % 24) + 24) % 24;
  out.sheltered = weather === 'orkan' || weather === 'sturm';
  out.at = out.sheltered ? shelter : work;
  // wessen Station schon trocken ist (Schmiede, Schankraum), arbeitet auch im Sturm weiter
  const same = Math.hypot(work[0] - shelter[0], work[1] - shelter[1]) < 0.3;
  out.working = h >= 7 && h < 19 && (!out.sheltered || same);
  return out;
}
