/**
 * Etappe 5.0b – reine Regeln der Armada: Kauf, Verkauf, Reparatur und Bergung, Ausbau, Klassen-Aufstieg, verlustfreier Flaggschiff-Tausch,
 * Kapitäne und Mindest-Crew (Zustandsmaschine: ein Offizier ist entweder auf einem Posten des Flaggschiffs, Kapitän genau eines Flottenschiffs
 * oder in der Reserve), Begleiter auf See (`max(0, 4 − Spielerschiffe)`), See-Expeditionen über die Wanduhr mit Uhr-Schutz und Logbuch.
 * Kein three.js, kein DOM, kein Math.random (Expeditionen ziehen ihren Zufall aus `Expedition.seed`); alles JSON-tauglich.
 */
import { CREW_RARITIES, OFFICER_GROWTH, RARITY_INFO, SAILOR_SLOTS, clampTier, rarityRank } from '../crew/crewData';
import { officerDef } from '../crew/crewOfficers';
import {
  SAILOR_CAP, assignPost, grantXpTo, makeTrinket, newSailor, officerOf, postsOf, reserveSailors, sailorMaxHp, woundOfficer,
} from '../crew/crewRules';
import type { CrewRarity, CrewRoster, Officer, Sailor } from '../crew/crewTypes';
import { BRANCH_FIELD, EVO_MAX, cleanEvolution, evoCost, evoMaterial, evoValue, newShipEvolution, type EvoBranch, type EvoTier, type ShipEvolution } from '../data/shipEvolution';
import {
  ARMADA_MAX, BUY_PRICES, CHANCE_MAX, CHANCE_MIN, CLOCK_SKEW_MS, DEEP_GEAR, ESCORT_MIN_HP, ESCORT_SLOTS, LOG_MAX, NAME_MAX, OUTCOME_LOOT, PROMOTE_COST, REPAIR_GOLD,
  CLASS_LABEL, ROUTE_BY_ID, SALVAGE_K, SELL_K, TRIUMPH_SHARE, isFormation, isRoute, isStance,
} from './fleetData';
import type { ArmadaShip, ArmadaState, ArmadaStatus, Expedition, ExpeditionOutcome, LogLoot, Logbook, RouteId } from './fleetTypes';

const fin = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const isRec = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export type FleetResult<T = object> = ({ ok: true } & T) | { ok: false; why: string };
const fail = (why: string): { ok: false; why: string } => ({ ok: false, why });

// ---------- Anlegen, Säubern ----------

export const emptyArmada = (): ArmadaState => ({ v: 2, ships: [], expeditions: [], logs: [], formation: 'keil', stance: 'eskorte', flagName: '', seq: 1 });

/** Name säubern: ohne Steuerzeichen und spitze Klammern, höchstens `NAME_MAX` Zeichen; leer bleibt leer */
export function cleanName(v: unknown): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}

const STATUSES = new Set<ArmadaStatus>(['dock', 'escort', 'expedition', 'wrecked']);

/**
 * Unbekannte Daten aus dem Spielstand säubern. Mit `roster` gleicht es auch die Crew ab: Kapitäne und Matrosen nur auf vorhandenen Schiffen,
 * je Schiff ein Kapitän, kein Kapitän zugleich auf einem Posten des Flaggschiffs.
 */
export function cleanArmada(raw: unknown, roster?: CrewRoster | null, now = 0): ArmadaState {
  const a = emptyArmada();
  if (isRec(raw) && raw.v === 2) {
    a.seq = Math.max(1, Math.floor(fin(raw.seq, 1)));
    a.formation = isFormation(raw.formation) ? raw.formation : 'keil';
    a.stance = isStance(raw.stance) ? raw.stance : 'eskorte';
    a.flagName = cleanName(raw.flagName);
    const seen = new Set<string>();
    for (const s of Array.isArray(raw.ships) ? raw.ships : []) {
      if (!isRec(s) || typeof s.uid !== 'string' || !s.uid || seen.has(s.uid) || a.ships.length >= ARMADA_MAX) continue;
      seen.add(s.uid);
      const status: ArmadaStatus = STATUSES.has(s.status) ? s.status : 'dock';
      a.ships.push({
        uid: s.uid.slice(0, 24), name: cleanName(s.name) || 'Flottenschiff', cls: clampTier(fin(s.cls, 0)), evo: cleanEvolution(s.evo, newShipEvolution()),
        hp: clamp(fin(s.hp, 1), 0, 1), status, slot: status === 'escort' ? Math.floor(fin(s.slot, -1)) : -1,
      });
    }
    const byUid = new Map(a.ships.map((s) => [s.uid, s]));
    const busy = new Set<string>();
    for (const e of Array.isArray(raw.expeditions) ? raw.expeditions : []) {
      if (!isRec(e) || typeof e.uid !== 'string' || !isRoute(e.route) || typeof e.ship !== 'string') continue;
      const sh = byUid.get(e.ship);
      if (!sh || busy.has(sh.uid) || sh.status === 'wrecked') continue;
      busy.add(sh.uid);
      let startedAt = fin(e.startedAt, now);
      // Uhr-Schutz: ein Start weit in der Zukunft (Uhr zurückgestellt) beginnt jetzt
      if (now > 0 && startedAt - now > CLOCK_SKEW_MS) startedAt = now;
      a.expeditions.push({
        uid: e.uid.slice(0, 24), ship: sh.uid, route: e.route, startedAt, duration: clamp(fin(e.duration, 15 * 60000), 60000, 4 * 3600000),
        seed: Math.floor(fin(e.seed, 1)) | 0 || 1, chance: clamp(fin(e.chance, 0.5), 0, 1),
      });
      sh.status = 'expedition';
      sh.slot = -1;
    }
    // Schiffe „auf Expedition“ ohne Expedition liegen im Dock
    for (const s of a.ships) if (s.status === 'expedition' && !busy.has(s.uid)) s.status = 'dock';
    // Begleiter-Plätze 0 … 2 je einmal; was keinen Platz hat, liegt im Dock
    const taken = new Set<number>();
    for (const s of a.ships) {
      if (s.status !== 'escort') continue;
      if (s.slot < 0 || s.slot >= ESCORT_SLOTS || taken.has(s.slot)) s.slot = [0, 1, 2].find((i) => !taken.has(i)) ?? -1;
      if (s.slot < 0) s.status = 'dock'; else taken.add(s.slot);
    }
    for (const l of Array.isArray(raw.logs) ? raw.logs.slice(-LOG_MAX) : []) {
      if (!isRec(l) || typeof l.uid !== 'string' || !isRoute(l.route)) continue;
      const out: ExpeditionOutcome = l.outcome === 'triumph' || l.outcome === 'flucht' ? l.outcome : 'erfolg';
      a.logs.push({
        uid: l.uid.slice(0, 24), ship: typeof l.ship === 'string' ? l.ship : '', shipName: cleanName(l.shipName) || 'Flottenschiff', route: l.route, outcome: out,
        loot: (Array.isArray(l.loot) ? l.loot : []).filter(isRec).slice(0, 12).map((x: Record<string, any>) => ({
          kind: (['gold', 'good', 'letters', 'bandages', 'rum', 'trinket', 'gear'] as const).includes(x.kind) ? x.kind : 'gold', n: Math.max(0, Math.floor(fin(x.n, 0))),
          ...(typeof x.good === 'string' ? { good: x.good.slice(0, 24) } : {}), ...(CREW_RARITIES.includes(x.rarity) ? { rarity: x.rarity } : {}),
        })) as LogLoot[],
        xp: Math.max(0, Math.floor(fin(l.xp, 0))), damage: clamp(fin(l.damage, 0), 0, 1), captain: typeof l.captain === 'string' ? l.captain : null, at: fin(l.at, 0),
      });
    }
  }
  if (roster) linkCrew(a, roster);
  return a;
}

/** Crew-Zuteilung gegen die Armada abgleichen (Zustandsmaschine der Offiziere) */
export function linkCrew(a: ArmadaState, r: CrewRoster): void {
  const ships = new Set(a.ships.map((s) => s.uid));
  const captained = new Set<string>();
  for (const o of r.officers) {
    if (!o.ship) continue;
    if (!ships.has(o.ship) || captained.has(o.ship)) { delete o.ship; continue; }
    captained.add(o.ship);
    for (let i = 0; i < r.posts.length; i++) if (r.posts[i] === o.uid) r.posts[i] = null;
  }
  for (const s of r.sailors) if (s.ship && !ships.has(s.ship)) delete s.ship;
}

// ---------- Abfragen ----------

export const shipOf = (a: ArmadaState, uid: string): ArmadaShip | null => a.ships.find((s) => s.uid === uid) ?? null;
export const captainOf = (r: CrewRoster, shipUid: string): Officer | null => r.officers.find((o) => o.ship === shipUid) ?? null;
/** Matrosen eines Flottenschiffs (nicht gefallen) */
export const crewOf = (r: CrewRoster, shipUid: string): Sailor[] => r.sailors.filter((s) => s.ship === shipUid && s.state !== 'gefallen');
/** Mindest-Crew je Klasse: Schaluppe 2 … Leviathan 10 */
export const minCrew = (cls: number): number => SAILOR_SLOTS[clampTier(cls)];
export const isLocked = (s: ArmadaShip): boolean => s.status === 'expedition';
/** Offiziere in der Reserve (ohne Posten, ohne Schiff) */
export function reserveOfficers(r: CrewRoster, flagTier: number): Officer[] {
  const posted = new Set(r.posts.slice(0, postsOf(flagTier)).filter(Boolean) as string[]);
  return r.officers.filter((o) => !o.ship && !posted.has(o.uid));
}
/** Preis des nächsten Flottenschiffs (null: alle Plätze belegt) */
export const nextPrice = (a: ArmadaState): number | null => (a.ships.length < ARMADA_MAX ? BUY_PRICES[a.ships.length] : null);

/** Wert eines Flottenschiffs (Kaufpreis der ersten Stufe, Aufstiege, Ausbauten) */
export function shipValue(s: Pick<ArmadaShip, 'cls' | 'evo'>): number {
  let v = BUY_PRICES[0];
  for (let c = 0; c < s.cls; c++) v += PROMOTE_COST[c].gold;
  return v + evoValue(s.cls, s.evo);
}
export const sellValue = (s: Pick<ArmadaShip, 'cls' | 'evo'>): number => Math.round(shipValue(s) * SELL_K);

/** Reparatur bzw. Bergung (Gold) */
export function repairCost(s: Pick<ArmadaShip, 'cls' | 'hp' | 'status'>, k = 1): number {
  if (s.status !== 'wrecked' && s.hp >= 0.999) return 0;
  return Math.max(1, Math.round(REPAIR_GOLD[clampTier(s.cls)] * (1 - clamp(s.hp, 0, 1)) * (s.status === 'wrecked' ? SALVAGE_K : 1) * k));
}

// ---------- Kauf, Verkauf, Werft ----------

/** Neues Flottenschiff: immer eine Schaluppe 1/1/1 (eine Kanone je Seite, vernagelte Luken); das Gold bucht der Aufrufer ab */
export function buyShip(a: ArmadaState, name: string, gold: number): FleetResult<{ price: number; ship: ArmadaShip }> {
  const price = nextPrice(a);
  if (price == null) return fail('Alle sechs Schiffs-Plätze sind belegt.');
  const n = cleanName(name);
  if (!n) return fail('Bitte gib dem Schiff einen Namen.');
  if (a.ships.some((s) => s.name.toLowerCase() === n.toLowerCase()) || a.flagName.toLowerCase() === n.toLowerCase()) return fail('Diesen Namen trägt schon ein Schiff deiner Flotte.');
  if (gold < price) return fail(`Zu wenig Gold (${price.toLocaleString('de-DE')} nötig).`);
  const ship: ArmadaShip = { uid: `f${(a.seq++).toString(36)}`, name: n, cls: 0, evo: newShipEvolution(), hp: 1, status: 'dock', slot: -1 };
  a.ships.push(ship);
  return { ok: true, price, ship };
}

/** Crew eines Schiffs zurück in die Reserve (Kapitän ohne Schiff, Matrosen ohne Schiff) */
export function releaseCrew(r: CrewRoster, shipUid: string): void {
  for (const o of r.officers) if (o.ship === shipUid) delete o.ship;
  for (const s of r.sailors) if (s.ship === shipUid) delete s.ship;
}

export function sellShip(a: ArmadaState, r: CrewRoster, uid: string): FleetResult<{ refund: number }> {
  const s = shipOf(a, uid);
  if (!s) return fail('Dieses Schiff gehört nicht zur Flotte.');
  if (isLocked(s)) return fail('Das Schiff ist auf Expedition.');
  releaseCrew(r, uid);
  a.ships.splice(a.ships.indexOf(s), 1);
  return { ok: true, refund: sellValue(s) };
}

export function repairShip(a: ArmadaState, uid: string): FleetResult {
  const s = shipOf(a, uid);
  if (!s) return fail('Dieses Schiff gehört nicht zur Flotte.');
  if (isLocked(s)) return fail('Das Schiff ist auf Expedition.');
  s.hp = 1;
  if (s.status === 'wrecked') s.status = 'dock';
  return { ok: true };
}

/** Ausbau eines Zweigs um eine Stufe: Gold und Material (`evoMaterial`, ab Stufe 3) */
export function upgradeCost(s: Pick<ArmadaShip, 'cls' | 'evo'>, branch: EvoBranch): { gold: number; mat: { good: string; n: number } | null; next: number } | null {
  const cur = s.evo[BRANCH_FIELD[branch]];
  if (cur >= EVO_MAX) return null;
  const next = cur + 1;
  return { gold: evoCost(s.cls, next), mat: evoMaterial(branch, s.cls, next), next };
}

export function upgradeShip(a: ArmadaState, uid: string, branch: EvoBranch): FleetResult<{ next: number }> {
  const s = shipOf(a, uid);
  if (!s) return fail('Dieses Schiff gehört nicht zur Flotte.');
  if (isLocked(s)) return fail('Das Schiff ist auf Expedition.');
  const c = upgradeCost(s, branch);
  if (!c) return fail('Höchste Stufe erreicht.');
  s.evo = { ...s.evo, [BRANCH_FIELD[branch]]: c.next as EvoTier };
  return { ok: true, next: c.next };
}

export const promoteCost = (s: Pick<ArmadaShip, 'cls'>): { gold: number; wood: number } | null => (s.cls < 6 ? PROMOTE_COST[s.cls] : null);

/** Klassen-Aufstieg: Schaluppe → Brigg → Korvette → Fregatte → Galeone → Linienschiff → Leviathan (die Ausbaustufen bleiben) */
export function promoteShip(a: ArmadaState, uid: string): FleetResult<{ cls: number }> {
  const s = shipOf(a, uid);
  if (!s) return fail('Dieses Schiff gehört nicht zur Flotte.');
  if (isLocked(s)) return fail('Das Schiff ist auf Expedition.');
  if (s.cls >= 6) return fail('Ein Leviathan ist die höchste Klasse.');
  s.cls++;
  return { ok: true, cls: s.cls };
}

export interface FlagSpec { tier: number; evo: ShipEvolution; hull: number }

/**
 * Verlustfreier Flaggschiff-Tausch: das Flottenschiff wird Flaggschiff, das alte Flaggschiff nimmt seinen Platz in der Armada ein. Sein Kapitän
 * übernimmt den ersten freien Posten, seine Matrosen fahren vorn auf dem neuen Flaggschiff; was über die Posten und Plätze der neuen Klasse
 * hinausgeht, wandert mit Verträgen, Veteranen-Stand, HP und Schmuck in die Reserve der Kajüte (nichts geht verloren).
 */
export function swapFlagship(a: ArmadaState, r: CrewRoster, flag: FlagSpec, uid: string): FleetResult<{ flag: FlagSpec; old: ArmadaShip }> {
  const s = shipOf(a, uid);
  if (!s) return fail('Dieses Schiff gehört nicht zur Flotte.');
  if (isLocked(s)) return fail('Das Schiff ist auf Expedition und kann nicht getauscht werden.');
  if (s.status === 'wrecked') return fail('Das Schiff ist schwer beschädigt: erst reparieren.');
  const newFlag: FlagSpec = { tier: s.cls, evo: { ...s.evo }, hull: Math.max(0.05, s.hp) };
  const old: ArmadaShip = { uid: '', name: '', cls: clampTier(flag.tier), evo: cleanEvolution(flag.evo, newShipEvolution()), hp: clamp(flag.hull, 0.05, 1), status: 'dock', slot: -1 };
  const newName = s.name;
  // Crew des Flottenschiffs auf das Flaggschiff: Kapitän auf den ersten freien Posten, Matrosen nach vorn
  const cap = captainOf(r, uid);
  const crew = r.sailors.filter((x) => x.ship === uid);
  releaseCrew(r, uid);
  const n = postsOf(newFlag.tier);
  for (let i = n; i < r.posts.length; i++) r.posts[i] = null;
  if (cap) {
    const free = r.posts.slice(0, n).findIndex((p) => !p);
    if (free >= 0) assignPost(r, newFlag.tier, free, cap.uid);
  }
  if (crew.length) {
    const rest = r.sailors.filter((x) => !crew.includes(x));
    r.sailors.length = 0;
    r.sailors.push(...crew, ...rest);
  }
  // das alte Flaggschiff bekommt eine neue Kennung (alte Logbuch-Verweise zeigen nie auf es)
  old.uid = `f${(a.seq++).toString(36)}`;
  old.name = a.flagName || `${CLASS_LABEL[old.cls]} (alt)`;
  a.ships[a.ships.indexOf(s)] = old;
  a.flagName = newName;
  return { ok: true, flag: newFlag, old };
}

// ---------- Kapitäne und Crew ----------

/** Kapitän setzen (null = Kapitän in die Reserve). Ein Offizier ist nie doppelt gebucht: Posten und alter Schiffsplatz werden frei. */
export function assignCaptain(a: ArmadaState, r: CrewRoster, shipUid: string, officerUid: string | null): FleetResult {
  const s = shipOf(a, shipUid);
  if (!s) return fail('Dieses Schiff gehört nicht zur Flotte.');
  if (isLocked(s)) return fail('Das Schiff ist auf Expedition.');
  const prev = captainOf(r, shipUid);
  if (!officerUid) { if (prev) delete prev.ship; return { ok: true }; }
  const o = officerOf(r, officerUid);
  if (!o) return fail('Diesen Offizier gibt es nicht.');
  if (o.ship && o.ship !== shipUid) {
    const other = shipOf(a, o.ship);
    if (other && isLocked(other)) return fail(`${officerDef(o.def)?.name ?? 'Der Offizier'} ist mit der ${other.name} auf Expedition.`);
  }
  if (prev && prev !== o) delete prev.ship;
  for (let i = 0; i < r.posts.length; i++) if (r.posts[i] === o.uid) r.posts[i] = null;
  o.ship = shipUid;
  return { ok: true };
}

/** Was zur Mindest-Crew fehlt: wie viele aus der Reserve kommen und wie viele angeheuert werden müssten */
export function crewNeed(a: ArmadaState, r: CrewRoster, flagTier: number, shipUid: string): { need: number; reserve: number; hire: number } {
  const s = shipOf(a, shipUid);
  if (!s) return { need: 0, reserve: 0, hire: 0 };
  const need = Math.max(0, minCrew(s.cls) - crewOf(r, shipUid).length);
  const reserve = Math.min(need, reserveSailors(r, flagTier).length);
  return { need, reserve, hire: Math.max(0, Math.min(need - reserve, SAILOR_CAP - r.sailors.length)) };
}

/** Mindest-Crew auffüllen: erst aus der Reserve (gesündeste zuerst), dann höchstens `maxHire` neue Matrosen (Gold bucht der Aufrufer) */
export function crewShip(a: ArmadaState, r: CrewRoster, flagTier: number, shipUid: string, maxHire: number): FleetResult<{ moved: number; hired: number }> {
  const s = shipOf(a, shipUid);
  if (!s) return fail('Dieses Schiff gehört nicht zur Flotte.');
  if (isLocked(s)) return fail('Das Schiff ist auf Expedition.');
  let need = Math.max(0, minCrew(s.cls) - crewOf(r, shipUid).length);
  let moved = 0, hired = 0;
  const pool = reserveSailors(r, flagTier).sort((x, y) => y.hp / sailorMaxHp(y) - x.hp / sailorMaxHp(x) || y.contract - x.contract);
  for (const x of pool) { if (need <= 0) break; x.ship = shipUid; need--; moved++; }
  while (need > 0 && hired < maxHire && r.sailors.length < SAILOR_CAP) {
    const x = newSailor(r);
    x.ship = shipUid;
    r.sailors.push(x);
    need--; hired++;
  }
  return { ok: true, moved, hired };
}

// ---------- Kraft eines Schiffs ----------

/** Güte eines Kapitäns 0 … 1: Seltenheit, Stufe, Sterne und die drei Schmuckstücke */
export function captainScore(r: CrewRoster, o: Officer | null): number {
  if (!o) return 0;
  const d = officerDef(o.def);
  if (!d) return 0;
  const cap = RARITY_INFO[d.rarity].cap;
  let trink = 0;
  for (const u of o.trinkets) { const k = u ? r.trinkets.find((x) => x.uid === u) : null; if (k) trink += k.value; }
  return clamp(0.34 * (rarityRank(d.rarity) / 4) + 0.3 * (o.level / Math.max(1, cap)) * (cap / 100) + 0.18 * ((o.stars - 1) / (OFFICER_GROWTH.maxStars - 1)) + Math.min(0.18, trink * 0.9), 0, 1);
}

export interface ShipPower { fire: number; speed: number; survive: number; total: number; captain: number; crew: number }

/** Feuerkraft, Tempo und Überleben 0 … 1 aus Klasse, Ausbau, Kapitän und Crew (Anzeige und Expeditions-Aussicht) */
export function shipPower(r: CrewRoster, s: ArmadaShip): ShipPower {
  const cap = captainOf(r, s.uid);
  const c = captainScore(r, cap) * (cap && cap.hp > 0 ? 1 : 0.4);
  const crew = clamp(crewOf(r, s.uid).filter((x) => x.state === 'fit').length / minCrew(s.cls), 0, 1);
  const k = s.cls / 6;
  const fire = clamp(0.3 * k + 0.32 * ((s.evo.cannonTier - 1) / 4) + 0.28 * c + 0.1 * crew, 0, 1);
  const speed = clamp(0.5 * ((s.evo.sailTier - 1) / 4) + 0.22 * c + 0.18 * (1 - k) + 0.1 * crew, 0, 1);
  const survive = clamp(0.3 * k + 0.3 * ((s.evo.hullTier - 1) / 4) + 0.15 * c + 0.15 * crew + 0.1 * s.hp, 0, 1);
  return { fire, speed, survive, total: (fire + speed + survive) / 3, captain: c, crew };
}

// ---------- Begleiter ----------

/** Warum ein Schiff nicht begleiten oder auslaufen kann (leer = bereit) */
export function readyWhy(r: CrewRoster, s: ArmadaShip): string {
  if (s.status === 'expedition') return 'auf Expedition';
  if (s.status === 'wrecked') return 'schwer beschädigt';
  const cap = captainOf(r, s.uid);
  if (!cap) return 'kein Kapitän';
  if (cap.hp <= 0) return 'Kapitän schwer verwundet';
  if (crewOf(r, s.uid).filter((x) => x.state === 'fit').length < minCrew(s.cls)) return `Mindest-Crew ${minCrew(s.cls)} fehlt`;
  if (s.hp < ESCORT_MIN_HP) return 'Rumpf zu schwach';
  return '';
}

/** Begleiter-Platz setzen (−1 = zurück ins Dock); ein belegter Platz tauscht */
export function setEscort(a: ArmadaState, r: CrewRoster, uid: string, slot: number): FleetResult {
  const s = shipOf(a, uid);
  if (!s) return fail('Dieses Schiff gehört nicht zur Flotte.');
  if (slot < 0) { if (s.status === 'escort') { s.status = 'dock'; s.slot = -1; } return { ok: true }; }
  if (slot >= ESCORT_SLOTS) return fail('Es gibt drei Begleiter-Plätze.');
  const why = readyWhy(r, s);
  if (why) return fail(`${s.name}: ${why}.`);
  const other = a.ships.find((x) => x !== s && x.status === 'escort' && x.slot === slot);
  if (other) { if (s.status === 'escort') other.slot = s.slot; else { other.status = 'dock'; other.slot = -1; } }
  s.status = 'escort';
  s.slot = slot;
  return { ok: true };
}

/** Die Begleiter, die auf See fahren dürfen: bereit, nach Platz sortiert, höchstens `cap` (die übrigen bleiben für Expeditionen verfügbar) */
export function escortsAtSea(a: ArmadaState, r: CrewRoster, cap: number): ArmadaShip[] {
  return a.ships.filter((s) => s.status === 'escort' && !readyWhy(r, s)).sort((x, y) => x.slot - y.slot).slice(0, Math.max(0, cap));
}

/** Kein Untergang: bei 0 HP zieht sich das Begleitschiff zurück („Schwer beschädigt (im Dock)“), sein Kapitän ist schwer verwundet */
export function wreckEscort(a: ArmadaState, r: CrewRoster, uid: string, flagTier: number, t: number): ArmadaShip | null {
  const s = shipOf(a, uid);
  if (!s) return null;
  s.hp = 0;
  s.status = 'wrecked';
  s.slot = -1;
  const cap = captainOf(r, uid);
  if (cap && cap.hp > 0) { cap.hp = 0; woundOfficer(r, flagTier, cap.uid, t); }
  return s;
}

// ---------- Expeditionen ----------

/** Zufall einer Expedition (mulberry32 aus dem Startwert, deterministisch) */
function rng(seed: number): () => number {
  let a = seed | 0 || 1;
  return () => {
    let t = (a = (a + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Erfolgsaussicht: Grundwert der Route plus Kraft des Schiffs, minus Schaden */
export function expeditionChance(r: CrewRoster, s: ArmadaShip, route: RouteId): number {
  const p = shipPower(r, s);
  return clamp(ROUTE_BY_ID[route].base + (p.total - 0.35) * 0.75 - (1 - s.hp) * 0.3, CHANCE_MIN, CHANCE_MAX);
}

/** Dauer in ms: schnelle Segel und ein guter Kapitän kürzen bis zur unteren Grenze der Route */
export function expeditionDuration(r: CrewRoster, s: ArmadaShip, route: RouteId): number {
  const d = ROUTE_BY_ID[route];
  return Math.round((d.max - (d.max - d.min) * shipPower(r, s).speed) * 60000);
}

/** Vergangene Zeit mit Uhr-Schutz (nie negativ) */
export const elapsedOf = (e: Expedition, now: number): number => Math.max(0, now - e.startedAt);
export const remainingOf = (e: Expedition, now: number): number => Math.max(0, e.duration - elapsedOf(e, now));
export const expeditionDone = (e: Expedition, now: number): boolean => elapsedOf(e, now) >= e.duration;
export const expeditionOf = (a: ArmadaState, shipUid: string): Expedition | null => a.expeditions.find((e) => e.ship === shipUid) ?? null;

export function startExpedition(a: ArmadaState, r: CrewRoster, uid: string, route: RouteId, now: number): FleetResult<{ exp: Expedition }> {
  const s = shipOf(a, uid);
  if (!s) return fail('Dieses Schiff gehört nicht zur Flotte.');
  if (!isRoute(route)) return fail('Unbekannte Route.');
  const why = readyWhy(r, s);
  if (why) return fail(`${s.name}: ${why}.`);
  if (a.logs.length + a.expeditions.length >= LOG_MAX) return fail('Zu viele ungelesene Logbücher: erst Beute einsammeln.');
  const seed = (Math.imul(a.seq + 0x9e37, 2654435761) ^ Math.floor(now / 997)) | 0 || 7;
  const exp: Expedition = { uid: `x${(a.seq++).toString(36)}`, ship: uid, route, startedAt: now, duration: expeditionDuration(r, s, route), seed, chance: expeditionChance(r, s, route) };
  a.expeditions.push(exp);
  s.status = 'expedition';
  s.slot = -1;
  return { ok: true, exp };
}

/** Abbrechen: das Schiff kehrt unversehrt zurück, ohne Beute */
export function cancelExpedition(a: ArmadaState, uid: string): FleetResult {
  const e = expeditionOf(a, uid) ?? a.expeditions.find((x) => x.uid === uid) ?? null;
  if (!e) return fail('Keine laufende Expedition.');
  a.expeditions.splice(a.expeditions.indexOf(e), 1);
  const s = shipOf(a, e.ship);
  if (s) s.status = 'dock';
  return { ok: true };
}

const span = (u: () => number, lo: number, hi: number): number => Math.round(lo + (hi - lo) * u());
function rollRar(u: number, table: [CrewRarity, number][]): CrewRarity {
  let acc = 0;
  for (const [k, p] of table) { acc += p; if (u < acc) return k; }
  return table[table.length - 1][0];
}

/** Ausgang und Beute einer Expedition (rein und deterministisch aus dem Startwert) */
export function resolveExpedition(a: ArmadaState, r: CrewRoster, e: Expedition, now: number): Logbook {
  const u = rng(e.seed);
  const d = ROUTE_BY_ID[e.route];
  const s = shipOf(a, e.ship);
  const cls = s ? s.cls : 0;
  const roll = u();
  const outcome: ExpeditionOutcome = roll < e.chance * TRIUMPH_SHARE ? 'triumph' : roll < e.chance ? 'erfolg' : 'flucht';
  const f = OUTCOME_LOOT[outcome], k = 1 + 0.18 * cls;
  const loot: LogLoot[] = [];
  const add = (x: LogLoot) => { if (x.n > 0) loot.push(x); };
  if (e.route === 'konvoi') {
    add({ kind: 'gold', n: Math.round(span(u, 1200, 2600) * k * f) });
    add({ kind: 'good', good: 'hartholz', n: Math.round(span(u, 8, 16) * k * f) });
    add({ kind: 'good', good: 'schiesspulver', n: Math.round(span(u, 6, 12) * k * f) });
    add({ kind: 'bandages', n: Math.round(span(u, 2, 4) * f) });
    add({ kind: 'rum', n: Math.round(span(u, 1, 3) * f) });
  } else if (e.route === 'kaperfahrt') {
    add({ kind: 'gold', n: Math.round(span(u, 2600, 5200) * k * f) });
    add({ kind: 'good', good: 'hartholz', n: Math.round(span(u, 4, 8) * k * f) });
    add({ kind: 'letters', n: outcome === 'flucht' ? 0 : span(u, 1, 2) + (outcome === 'triumph' ? 1 : 0) });
    if (outcome !== 'flucht') add({ kind: 'trinket', n: 1, rarity: rollRar(u(), [['selten', 0.6], ['episch', 0.4]]) });
  } else {
    add({ kind: 'gold', n: Math.round(span(u, 5200, 9500) * k * f) });
    add({ kind: 'letters', n: outcome === 'flucht' ? 1 : span(u, 2, 4) + (outcome === 'triumph' ? 1 : 0) });
    const nT = outcome === 'flucht' ? 0 : outcome === 'triumph' ? 2 : span(u, 1, 2);
    for (let i = 0; i < nT; i++) add({ kind: 'trinket', n: 1, rarity: rollRar(u(), [['episch', 0.6], ['legendaer', 0.3], ['mythisch', 0.1]]) });
    // 6.0: Socket-Ausrüstung aus der Tiefe (eigener Würfel am Ende der Folge: ältere Startwerte behalten ihre übrige Beute)
    if (outcome !== 'flucht' && rng(e.seed ^ 0x51ed)() < DEEP_GEAR[outcome]) add({ kind: 'gear', n: 1, rarity: rollRar(rng(e.seed ^ 0x2f1b)(), DEEP_GEAR.table as unknown as [CrewRarity, number][]) });
  }
  const [lo, hi] = d.dmg[outcome];
  const damage = clamp(lo + (hi - lo) * u(), 0, 0.95);
  const xp = Math.round(d.xp * (outcome === 'triumph' ? 1.25 : outcome === 'erfolg' ? 1 : 0.5));
  return { uid: `l${e.uid.slice(1)}`, ship: e.ship, shipName: s?.name ?? 'Flottenschiff', route: e.route, outcome, loot, xp, damage, captain: captainOf(r, e.ship)?.uid ?? null, at: now };
}

/** Fertige Expeditionen auflösen: Logbuch anlegen, Rumpfschaden tragen (nie unter 5 %), Schiff liegt wieder im Dock. Liefert die neuen Logbücher. */
export function stepExpeditions(a: ArmadaState, r: CrewRoster, now: number): Logbook[] {
  const out: Logbook[] = [];
  for (let i = a.expeditions.length - 1; i >= 0; i--) {
    const e = a.expeditions[i];
    if (e.startedAt - now > CLOCK_SKEW_MS) { e.startedAt = now; continue; }
    if (!expeditionDone(e, now)) continue;
    const log = resolveExpedition(a, r, e, now);
    a.expeditions.splice(i, 1);
    const s = shipOf(a, e.ship);
    if (s) { s.hp = clamp(s.hp - log.damage, 0.05, 1); s.status = 'dock'; s.slot = -1; }
    a.logs.push(log);
    out.push(log);
  }
  // nie Beute verlieren: das Limit greift schon beim Auslaufen (`startExpedition`)
  return out;
}

/** Alle laufenden Expeditionen sofort abschließen (Admin) */
export function finishAllExpeditions(a: ArmadaState, now: number): number {
  for (const e of a.expeditions) e.startedAt = now - e.duration;
  return a.expeditions.length;
}

/** Beute eines Logbuchs einsammeln: Briefe, Verbände, Rum und Schmuck gehen in die Crew, Erfahrung an den Kapitän; Gold und Waren bucht der Aufrufer */
export function collectLog(a: ArmadaState, r: CrewRoster, logUid: string): FleetResult<{ gold: number; goods: { id: string; n: number }[]; trinkets: string[]; gear: CrewRarity[]; ups: number; log: Logbook }> {
  const i = a.logs.findIndex((l) => l.uid === logUid);
  if (i < 0) return fail('Dieses Logbuch gibt es nicht.');
  const log = a.logs[i];
  a.logs.splice(i, 1);
  let gold = 0;
  const goods: { id: string; n: number }[] = [];
  const trinkets: string[] = [];
  const gear: CrewRarity[] = [];
  for (const x of log.loot) {
    if (x.kind === 'gold') gold += x.n;
    else if (x.kind === 'good' && x.good) goods.push({ id: x.good, n: x.n });
    else if (x.kind === 'letters') r.letters += x.n;
    else if (x.kind === 'bandages') r.bandages += x.n;
    else if (x.kind === 'rum') r.rum += x.n;
    else if (x.kind === 'gear' && x.rarity) { for (let k = 0; k < x.n; k++) gear.push(x.rarity as CrewRarity); }
    else if (x.kind === 'trinket' && x.rarity) { const k = makeTrinket(r, null, x.rarity as CrewRarity); r.trinkets.push(k); trinkets.push(k.uid); }
  }
  const cap = (log.captain ? officerOf(r, log.captain) : null) ?? captainOf(r, log.ship);
  const ups = cap ? grantXpTo(cap, log.xp) : 0;
  return { ok: true, gold, goods, trinkets, gear, ups, log };
}
