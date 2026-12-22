/**
 * Etappe 5.0a – reine Regeln der Bord-Crew: Taverne (Rufe, Quoten, Pity, Sterne, Kaper-Münzen), Offiziers-Posten und Schmuck, Verwundung,
 * Matrosen-Verträge und Veteranen, Moral, Verdrängung durch Spieler und die Wirkung auf das Schiff. Kein three.js, kein DOM, kein Math.random
 * (der Zufall steckt im Zustand `roster.rng`); alles JSON-tauglich.
 */
import {
  CHEST_ODDS, COIN_SHOP, CREW_ECON, CREW_HP, CREW_RARITIES, GACHA, MORALE, MORALE_LEVELS, OFFICER_GROWTH, OFFICER_POSTS, RARITY_INFO,
  ROLE_BASE, SAILOR_HATS, SAILOR_NAMES_F, SAILOR_NAMES_M, SAILOR_OUTFITS, SAILOR_SLOTS, SAILOR_SURNAMES, SKILLS_OF_ROLE, TRINKET_NAMES,
  TRINKET_SLOT_INFO, TRINKET_SLOTS, TROOP_PRICE_MORALE, clampTier, crewSizeOf, officerXpFor, rarityRank, type MoraleId,
} from './crewData';
import { OFFICER_BY_ID, OFFICER_DEFS, STARTER_OFFICER, officerDef, type OfficerDef } from './crewOfficers';
import type { CrewRarity, CrewRoster, Officer, OfficerRole, Sailor, Trinket, TrinketSlot, TrinketStat } from './crewTypes';

// ---------- Zufall ----------

/** Nächster Zufallswert 0 … 1 aus dem Zustand (mulberry32) */
export function crewRand(r: CrewRoster): number {
  let t = (r.rng = (r.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T>(r: CrewRoster, list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(crewRand(r) * list.length))];
const uid = (r: CrewRoster, p: string): string => `${p}${(r.next++).toString(36)}`;
const fin = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const isRec = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);

// ---------- Anlegen, Säubern ----------

export function emptyRoster(seed = 1): CrewRoster {
  return {
    v: 1, officers: [], posts: [null, null, null, null, null], sailors: [], letters: 0, coins: 0, bandages: 0, rum: 0, trinkets: [],
    pity: { gold: 0, legend: 0, total: 0, wish: GACHA.wish.pool[0], focus: false }, morale: MORALE.base, rng: (seed | 0) || 1, next: 1, dayAcc: 0, lastT: 0,
  };
}

/** Neuer Offizier aus einer Vorlage (Stufe 1, ★1, ohne Schmuck) */
export function newOfficer(r: CrewRoster, def: string): Officer {
  const o: Officer = { uid: uid(r, 'o'), def, level: 1, xp: 0, stars: 1, trinkets: [null, null, null], woundedUntil: 0, hp: 0 };
  o.hp = officerMaxHp(o);
  return o;
}

/** Neuer Matrose (Vertrag über `CREW_ECON.contractDays`) */
export function newSailor(r: CrewRoster): Sailor {
  const female = crewRand(r) < 0.3;
  const name = `${pick(r, female ? SAILOR_NAMES_F : SAILOR_NAMES_M)} ${pick(r, SAILOR_SURNAMES)}`;
  return {
    uid: uid(r, 's'), name, female, seed: Math.floor(crewRand(r) * 2 ** 31) | 1, outfit: Math.floor(crewRand(r) * SAILOR_OUTFITS.length),
    hat: Math.floor(crewRand(r) * SAILOR_HATS.length), state: 'fit', woundedUntil: 0, contract: CREW_ECON.contractDays, renewals: 0,
    hp: CREW_HP.sailor,
  };
}

/**
 * Startbesetzung (neues Spiel und Migration auf Spielstand 29): ein Starter-Offizier auf Posten 1, voll besetzte Matrosen-Crew der Klasse,
 * zehn Willkommens-Kaperbriefe.
 */
export function starterRoster(seed: number, tier: number, t = 0): CrewRoster {
  const r = emptyRoster(seed);
  const o = newOfficer(r, STARTER_OFFICER);
  r.officers.push(o);
  r.posts[0] = o.uid;
  for (let i = 0; i < SAILOR_SLOTS[clampTier(tier)]; i++) r.sailors.push(newSailor(r));
  r.letters = GACHA.welcomeLetters;
  r.bandages = 2;
  r.rum = 2;
  r.lastT = t;
  return r;
}

const STATES = new Set(['fit', 'verwundet', 'gefallen']);
/** 5.0b: Matrosen im Spielstand höchstens (Flaggschiff, fünf Flottenschiffe, Reserve) */
export const SAILOR_CAP = 80;

/** Unbekannte Daten aus dem Spielstand säubern (fremd oder kaputt: Startbesetzung) */
export function cleanRoster(raw: unknown, tier: number, t: number, seed = 7): CrewRoster {
  if (!isRec(raw) || raw.v !== 1) return starterRoster(seed, tier, t);
  const r = emptyRoster(fin(raw.rng, seed) | 0);
  r.next = Math.max(1, Math.floor(fin(raw.next, 1)));
  const seen = new Set<string>();
  for (const o of Array.isArray(raw.officers) ? raw.officers : []) {
    if (!isRec(o) || typeof o.def !== 'string' || !OFFICER_BY_ID[o.def] || typeof o.uid !== 'string' || seen.has(o.def)) continue;
    seen.add(o.def);
    const cap = RARITY_INFO[OFFICER_BY_ID[o.def].rarity].cap;
    const tr = Array.isArray(o.trinkets) ? o.trinkets : [];
    r.officers.push({
      uid: o.uid, def: o.def, level: Math.max(1, Math.min(cap, Math.floor(fin(o.level, 1)))), xp: Math.max(0, fin(o.xp, 0)),
      stars: Math.max(1, Math.min(OFFICER_GROWTH.maxStars, Math.floor(fin(o.stars, 1)))),
      trinkets: [0, 1, 2].map((i) => (typeof tr[i] === 'string' ? tr[i] : null)) as Officer['trinkets'], woundedUntil: Math.max(0, fin(o.woundedUntil, 0)), hp: 0,
      // 5.0b: Kapitän eines Flottenschiffs (ob es das Schiff gibt, prüft `cleanArmada`)
      ...(typeof o.ship === 'string' && o.ship ? { ship: o.ship.slice(0, 24) } : {}),
    });
    // 5.0a-3: HP fehlen in alten Ständen (voll; schwer verwundete stehen bei 0)
    const oo = r.officers[r.officers.length - 1], om = officerMaxHp(oo);
    oo.hp = oo.woundedUntil > t ? 0 : Math.max(1, Math.min(om, Math.round(fin(o.hp, om))));
  }
  const ouids = new Set(r.officers.map((o) => o.uid));
  const posts = Array.isArray(raw.posts) ? raw.posts : [];
  const used = new Set<string>();
  r.posts = [0, 1, 2, 3, 4].map((i) => { const p = posts[i]; if (typeof p === 'string' && ouids.has(p) && !used.has(p)) { used.add(p); return p; } return null; });
  for (const s of Array.isArray(raw.sailors) ? raw.sailors : []) {
    if (!isRec(s) || typeof s.uid !== 'string' || r.sailors.length >= SAILOR_CAP) continue;
    r.sailors.push({
      uid: s.uid, name: typeof s.name === 'string' ? s.name.slice(0, 40) : 'Matrose', female: s.female === true, seed: Math.floor(fin(s.seed, 1)) | 1,
      outfit: Math.max(0, Math.min(SAILOR_OUTFITS.length - 1, Math.floor(fin(s.outfit, 0)))), hat: Math.max(0, Math.min(SAILOR_HATS.length - 1, Math.floor(fin(s.hat, 0)))),
      state: STATES.has(s.state) ? s.state : 'fit', woundedUntil: 0,
      contract: Math.max(0, Math.min(99, fin(s.contract, CREW_ECON.contractDays))), renewals: Math.max(0, Math.floor(fin(s.renewals, 0))), hp: 0,
      ...(typeof s.ship === 'string' && s.ship ? { ship: s.ship.slice(0, 24) } : {}),
    });
    // 5.0a-3: feste HP. Alte Verwundete (Zeit-Wunden) werden zu angeschlagenen Matrosen mit 60 % ihrer Höchstpunkte
    const ss = r.sailors[r.sailors.length - 1], sm = sailorMaxHp(ss);
    if (ss.state === 'gefallen') ss.hp = 0;
    else {
      const was = ss.state === 'verwundet';
      ss.state = 'fit';
      ss.hp = Math.max(1, Math.min(sm, Math.round(fin(s.hp, was ? sm * 0.6 : sm))));
    }
  }
  for (const k of Array.isArray(raw.trinkets) ? raw.trinkets : []) {
    if (!isRec(k) || typeof k.uid !== 'string' || !TRINKET_SLOTS.includes(k.slot) || !CREW_RARITIES.includes(k.rarity)) continue;
    if (!TRINKET_SLOT_INFO[k.slot as TrinketSlot].stats.includes(k.stat)) continue;
    r.trinkets.push({ uid: k.uid, slot: k.slot, rarity: k.rarity, stat: k.stat, value: Math.max(0, Math.min(0.3, fin(k.value, 0))), name: typeof k.name === 'string' ? k.name.slice(0, 40) : 'Schmuck' });
  }
  // Schmuck nur, wenn er existiert und zum Platz passt (jedes Stück nur einmal)
  const tByUid = new Map(r.trinkets.map((k) => [k.uid, k]));
  const worn = new Set<string>();
  for (const o of r.officers) o.trinkets = o.trinkets.map((u, i) => {
    const k = u ? tByUid.get(u) : undefined;
    if (!k || k.slot !== TRINKET_SLOTS[i] || worn.has(k.uid)) return null;
    worn.add(k.uid);
    return k.uid;
  }) as Officer['trinkets'];
  r.letters = Math.max(0, Math.floor(fin(raw.letters, 0)));
  r.coins = Math.max(0, Math.floor(fin(raw.coins, 0)));
  r.bandages = Math.max(0, Math.floor(fin(raw.bandages, 0)));
  r.rum = Math.max(0, Math.floor(fin(raw.rum, 0)));
  const p = isRec(raw.pity) ? raw.pity : {};
  r.pity = { gold: Math.max(0, Math.min(GACHA.pity.mythicAt - 1, Math.floor(fin(p.gold, 0)))), legend: Math.max(0, Math.min(GACHA.pity.legendAt - 1, Math.floor(fin(p.legend, 0)))), total: Math.max(0, Math.floor(fin(p.total, 0))),
    wish: typeof p.wish === 'string' && GACHA.wish.pool.includes(p.wish) ? p.wish : GACHA.wish.pool[0], focus: p.focus === true };
  r.morale = Math.max(0, Math.min(100, fin(raw.morale, MORALE.base)));
  r.dayAcc = Math.max(0, fin(raw.dayAcc, 0));
  r.lastT = Math.max(0, fin(raw.lastT, t));
  if (r.next <= r.officers.length + r.sailors.length + r.trinkets.length) r.next = r.officers.length + r.sailors.length + r.trinkets.length + 1;
  return r;
}

// ---------- Taverne ----------

export type Banner = 'silber' | 'gold';
export interface PullResult {
  def: string; rarity: CrewRarity; dup: boolean; stars: number; coins: number; pity: number;
  /** 5.0b: Mythischer aus dem Goldenen Kaperbrief – Wunsch gewonnen, 50/50 verloren (nächster sicher) oder über den Fokus garantiert */
  wish?: 'won' | 'lost' | 'focus';
  /** 5.0b: Meister-Schmucktruhe aus einem Legendären/Mythischen über ★5 (Kennung des Schmuckstücks) */
  chest?: string;
  /** Legendär-Pity nach dem Zug (für die Anzeige im Zehnerzug) */
  legend?: number;
  /** 5.0b Admin: Siegel-Durchbruch in der Zeremonie erzwingen (sonst entscheidet `breakthrough`) */
  brk?: boolean;
}

/** 5.0b: Wunsch-Mythischen wählen (nur einer der fünf; der Fokus bleibt erhalten) */
export function setWish(r: CrewRoster, id: string): boolean {
  if (!GACHA.wish.pool.includes(id)) return false;
  r.pity.wish = id;
  return true;
}

/** 5.0b: bricht dieses Siegel in der Zeremonie durch (ab Episch, rund 20 %; deterministisch aus Zug und Platz, reine Anzeige) */
export function breakthrough(p: PullResult, i: number): boolean {
  if (rarityRank(p.rarity) < rarityRank('episch')) return false;
  let h = 2166136261;
  const s = `${p.def}:${i}:${p.pity}:${p.legend ?? 0}`;
  for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 1000) / 1000 < GACHA.breakK;
}

/** Seltenheit aus Quoten und einem Zufallswert */
export function rollRarity(odds: Record<CrewRarity, number>, u: number): CrewRarity {
  let acc = 0;
  for (const k of CREW_RARITIES) { acc += odds[k]; if (u < acc) return k; }
  // Rundung: die höchste Stufe mit Quote > 0
  for (let i = CREW_RARITIES.length - 1; i >= 0; i--) if (odds[CREW_RARITIES[i]] > 0) return CREW_RARITIES[i];
  return 'gewoehnlich';
}

/** Mythisch-Wahrscheinlichkeit des n-ten Goldzugs seit dem letzten Mythischen (Soft-Pity ab 70, sicher bei 90) */
export function mythicChance(n: number): number {
  const P = GACHA.pity;
  if (n >= P.mythicAt) return 1;
  const base = GACHA.gold.odds.mythisch;
  if (n < P.softFrom) return base;
  return Math.min(1, base + (n - P.softFrom + 1) * P.softStep);
}

/** Vorlagen einer Seltenheit */
export const defsOf = (rar: CrewRarity): OfficerDef[] => OFFICER_DEFS.filter((d) => d.rarity === rar);

/** Offizier aufnehmen: neu (★1) oder Duplikat (+1 Stern; über ★5 werden es Kaper-Münzen) */
export function grantOfficer(r: CrewRoster, def: string): { dup: boolean; stars: number; coins: number; chest?: string } {
  const d = officerDef(def);
  if (!d) return { dup: false, stars: 0, coins: 0 };
  const have = r.officers.find((o) => o.def === def);
  if (!have) { r.officers.push(newOfficer(r, def)); return { dup: false, stars: 1, coins: 0 }; }
  if (have.stars < OFFICER_GROWTH.maxStars) { have.stars++; if (have.woundedUntil <= 0) have.hp += CREW_HP.officerPerStar; return { dup: true, stars: have.stars, coins: 0 }; }
  // 5.0b: ★5-Überlauf 25/60/150/350/750 Kaper-Münzen; Legendär und Mythisch dazu eine Meister-Schmucktruhe
  const coins = RARITY_INFO[d.rarity].coins;
  r.coins += coins;
  if (!GACHA.masterChest.includes(d.rarity)) return { dup: true, stars: have.stars, coins };
  const k = makeTrinket(r, null, d.rarity);
  k.name = `${k.name} (Meister-Schmucktruhe)`;
  r.trinkets.push(k);
  return { dup: true, stars: have.stars, coins, chest: k.uid };
}

/** Ein Zug (ohne Bezahlung; das Spiel zieht vorher Gold oder Briefe ab). `floor` hebt die Seltenheit mindestens auf diese Stufe. */
export function pullOnce(r: CrewRoster, banner: Banner, floor: CrewRarity | null = null): PullResult {
  let rar: CrewRarity;
  if (banner === 'gold') {
    const n = r.pity.gold + 1, nl = r.pity.legend + 1;
    const u = crewRand(r);
    const pm = mythicChance(n);
    if (u < pm) rar = 'mythisch';
    else {
      // übrige Quoten im Verhältnis (ohne Mythisch)
      const o = GACHA.gold.odds, rest = o.selten + o.episch + o.legendaer;
      const v = crewRand(r) * rest;
      rar = v < o.legendaer ? 'legendaer' : v < o.legendaer + o.episch ? 'episch' : 'selten';
      if (nl >= GACHA.pity.legendAt && rarityRank(rar) < rarityRank('legendaer')) rar = 'legendaer';
    }
  } else {
    rar = rollRarity(GACHA.silver.odds, crewRand(r));
  }
  if (floor && rarityRank(rar) < rarityRank(floor)) rar = floor;
  if (banner === 'gold') {
    r.pity.total++;
    r.pity.gold = rar === 'mythisch' ? 0 : r.pity.gold + 1;
    r.pity.legend = rarityRank(rar) >= rarityRank('legendaer') ? 0 : r.pity.legend + 1;
  }
  // 5.0b Wunsch-Kaperbrief: ein Mythischer aus dem Goldenen Ruf ist zu 50 % der Wunsch; verloren → der nächste ist sicher der Wunsch
  let def: string, wish: PullResult['wish'];
  if (banner === 'gold' && rar === 'mythisch') {
    const w = r.pity.wish;
    if (r.pity.focus) { def = w; wish = 'focus'; r.pity.focus = false; }
    else if (crewRand(r) < GACHA.wish.rate) { def = w; wish = 'won'; }
    else { def = pick(r, defsOf('mythisch').filter((d) => d.id !== w)).id; wish = 'lost'; r.pity.focus = true; }
  } else def = pick(r, defsOf(rar)).id;
  const g = grantOfficer(r, def);
  return { def, rarity: rar, dup: g.dup, stars: g.stars, coins: g.coins, pity: r.pity.gold, legend: r.pity.legend, ...(wish ? { wish } : {}), ...(g.chest ? { chest: g.chest } : {}) };
}

/** 1 oder 10 Züge; ein Zehnerzug enthält mindestens einen Epischen (der letzte Zug wird notfalls angehoben) */
export function pull(r: CrewRoster, banner: Banner, n: 1 | 10): PullResult[] {
  const out: PullResult[] = [];
  for (let i = 0; i < n; i++) {
    const last = n === 10 && i === 9;
    const need = last && !out.some((p) => rarityRank(p.rarity) >= rarityRank(GACHA.tenFloor)) ? GACHA.tenFloor : null;
    out.push(pullOnce(r, banner, need));
  }
  return out;
}

/** Preise (Gold) der Rufe nach Truppenpreis-Faktor `k` (1 = voll): Silber-Ruf, Goldener Kaperbrief ohne Brief */
export const silverCost = (n: number, k = 1): number => Math.round(GACHA.silver.cost * n * k);
export const goldCost = (n: number): number => GACHA.gold.gold * n;

/** Bezahlung eines Goldzugs: erst Briefe, der Rest in Gold. Liefert, was es kostet (null = zu wenig Gold). */
export function goldPayment(r: CrewRoster, n: number, gold: number): { letters: number; gold: number } | null {
  const letters = Math.min(r.letters, n);
  const g = goldCost(n - letters);
  return g <= gold ? { letters, gold: g } : null;
}

// ---------- Kaper-Münzen-Laden ----------

export function makeTrinket(r: CrewRoster, slot: TrinketSlot | null, rarity: CrewRarity): Trinket {
  const s = slot ?? pick(r, TRINKET_SLOTS);
  const stat = pick(r, TRINKET_SLOT_INFO[s].stats) as TrinketStat;
  return { uid: uid(r, 't'), slot: s, rarity, stat, value: RARITY_INFO[rarity].trinket / 100, name: pick(r, TRINKET_NAMES[s]) };
}

export type ShopItem = keyof typeof COIN_SHOP;
/** Kauf im Münz-Laden (`wish`: Kennung eines Legendären). Liefert das neue Schmuckstück, den Offizier oder null (zu wenig Münzen). */
export function buyWithCoins(r: CrewRoster, item: ShopItem, wish?: string): { trinket?: Trinket; officer?: string } | null {
  const c = COIN_SHOP[item].coins;
  if (r.coins < c) return null;
  if (item === 'wish' && (!wish || officerDef(wish)?.rarity !== 'legendaer')) return null;
  r.coins -= c;
  if (item === 'chest') { const k = makeTrinket(r, null, rollRarity(CHEST_ODDS, crewRand(r))); r.trinkets.push(k); return { trinket: k }; }
  if (item === 'bandages') { r.bandages += COIN_SHOP.bandages.n; return {}; }
  if (item === 'rum') { r.rum += COIN_SHOP.rum.n; return {}; }
  grantOfficer(r, wish!);
  return { officer: wish };
}

/** Beute: Schmuck von Feindschiffen (Seltenheit nach Gefahr 0 … 1, Bosse höher) */
export function lootTrinket(r: CrewRoster, danger: number, boss: boolean): Trinket {
  const u = crewRand(r) * (boss ? 0.6 : 1) * (1 - 0.35 * Math.max(0, Math.min(1, danger)));
  const rar: CrewRarity = u < 0.02 ? 'mythisch' : u < 0.08 ? 'legendaer' : u < 0.25 ? 'episch' : u < 0.55 ? 'selten' : 'gewoehnlich';
  const k = makeTrinket(r, null, rar);
  r.trinkets.push(k);
  return k;
}

// ---------- Posten, Schmuck, Stufen ----------

export const postsOf = (tier: number): number => OFFICER_POSTS[clampTier(tier)];
export const sailorSlotsOf = (tier: number): number => SAILOR_SLOTS[clampTier(tier)];
export const officerOf = (r: CrewRoster, u: string | null | undefined): Officer | null => (u ? r.officers.find((o) => o.uid === u) ?? null : null);

/** Offiziere auf den Posten der Klasse (mit Vorlage), in Posten-Reihenfolge */
export function postedOfficers(r: CrewRoster, tier: number): { o: Officer; d: OfficerDef; post: number }[] {
  const out: { o: Officer; d: OfficerDef; post: number }[] = [];
  for (let i = 0; i < postsOf(tier); i++) {
    const o = officerOf(r, r.posts[i]);
    const d = o ? officerDef(o.def) : null;
    if (o && d) out.push({ o, d, post: i });
  }
  return out;
}

/** Offizier auf einen Posten setzen (null = Posten räumen); ein Offizier steht nur auf einem Posten */
export function assignPost(r: CrewRoster, tier: number, post: number, u: string | null): boolean {
  if (post < 0 || post >= postsOf(tier)) return false;
  if (u && !officerOf(r, u)) return false;
  // 5.0b: ein Kapitän eines Flottenschiffs steht nie zugleich auf einem Posten des Flaggschiffs
  if (u && officerOf(r, u)!.ship) return false;
  if (u) for (let i = 0; i < r.posts.length; i++) if (r.posts[i] === u) r.posts[i] = null;
  r.posts[post] = u;
  return true;
}

/** Freie Posten mit den besten freien Offizieren füllen (nach Seltenheit, Stufe, Sternen) */
export function autoPost(r: CrewRoster, tier: number): void {
  const n = postsOf(tier);
  const onPost = new Set(r.posts.slice(0, n).filter(Boolean) as string[]);
  const free = r.officers.filter((o) => !onPost.has(o.uid) && !o.ship).sort((a, b) => officerScore(b) - officerScore(a));
  for (let i = 0; i < n; i++) if (!r.posts[i] && free.length) r.posts[i] = free.shift()!.uid;
}
const officerScore = (o: Officer): number => rarityRank(officerDef(o.def)?.rarity ?? 'gewoehnlich') * 1000 + o.level * 10 + o.stars;

/** Schmuck anlegen (Platz 0 Amulett, 1 Siegelring, 2 Talisman; null = ablegen) */
export function equipTrinket(r: CrewRoster, officerUid: string, idx: number, trinketUid: string | null): boolean {
  const o = officerOf(r, officerUid);
  if (!o || idx < 0 || idx > 2) return false;
  if (trinketUid) {
    const k = r.trinkets.find((x) => x.uid === trinketUid);
    if (!k || k.slot !== TRINKET_SLOTS[idx]) return false;
    for (const other of r.officers) other.trinkets = other.trinkets.map((t) => (t === trinketUid ? null : t)) as Officer['trinkets'];
  }
  o.trinkets[idx] = trinketUid;
  return true;
}

/** Erfahrung für alle Offiziere auf Posten; Stufen-Deckel nach Seltenheit */
export function grantOfficerXp(r: CrewRoster, tier: number, xp: number): number {
  let ups = 0;
  for (const { o } of postedOfficers(r, tier)) ups += grantXpTo(o, xp);
  return ups;
}

/** 5.0b: Erfahrung für genau einen Offizier (Kapitän eines Flottenschiffs); liefert die gewonnenen Stufen */
export function grantXpTo(o: Officer, xp: number): number {
  const d = officerDef(o.def);
  if (!d || !(xp > 0)) return 0;
  const cap = RARITY_INFO[d.rarity].cap;
  if (o.level >= cap) return 0;
  let ups = 0;
  o.xp += xp;
  while (o.level < cap && o.xp >= officerXpFor(o.level)) { o.xp -= officerXpFor(o.level); o.level++; ups++; if (o.hp > 0) o.hp += CREW_HP.officerPerLevel; }
  if (o.level >= cap) o.xp = 0;
  return ups;
}

/** Schmuck-Wert eines Offiziers für eine Größe */
export function trinketSum(r: CrewRoster, o: Officer, stat: TrinketStat): number {
  let s = 0;
  for (const u of o.trinkets) { const k = u ? r.trinkets.find((x) => x.uid === u) : null; if (k && k.stat === stat) s += k.value; }
  return s;
}

/** Bonus eines Offiziers auf seinem Posten (Anteil) – mit Stufe, Sternen und Siegelring */
export function officerBonus(r: CrewRoster, o: Officer): number {
  const d = officerDef(o.def);
  if (!d) return 0;
  const base = ROLE_BASE[d.role][d.rarity];
  return base * (1 + OFFICER_GROWTH.perLevel * (o.level - 1)) * (1 + OFFICER_GROWTH.perStar * (o.stars - 1)) * (1 + trinketSum(r, o, 'postBonus'));
}

/** Fähigkeiten eines Offiziers (aktiv nach Seltenheit; Gewöhnliche haben nur den passiven Perk) */
export function officerSkills(d: OfficerDef): string[] { return SKILLS_OF_ROLE[d.role].slice(0, RARITY_INFO[d.rarity].skills); }

// ---------- Verwundung ----------

export const isWounded = (o: Officer, t: number): boolean => o.woundedUntil > t;

// ---------- Lebenspunkte (5.0a-3) ----------

/** Höchstpunkte eines Offiziers: nach Seltenheit, Stufe und Sternen */
export function officerMaxHp(o: Officer): number {
  const d = officerDef(o.def);
  return Math.round((CREW_HP.officer[d?.rarity ?? 'gewoehnlich'] ?? CREW_HP.officer.gewoehnlich) + CREW_HP.officerPerLevel * (o.level - 1) + CREW_HP.officerPerStar * (o.stars - 1));
}
/** Höchstpunkte eines Matrosen: 100, Veteran 130 */
export const sailorMaxHp = (s: Sailor): number => (isVeteran(s) ? CREW_HP.veteran : CREW_HP.sailor);
/** Fehlender Anteil 0 … 1 */
export const sailorMissing = (s: Sailor): number => (s.state === 'gefallen' ? 0 : Math.max(0, 1 - s.hp / sailorMaxHp(s)));
export function officerMissing(o: Officer, t: number): number { return isWounded(o, t) ? 1 : Math.max(0, 1 - o.hp / officerMaxHp(o)); }
/** Anzeige-Zustand eines Matrosen: Fit, Angeschlagen, Gefallen */
export const sailorBadge = (s: Sailor): 'fit' | 'angeschlagen' | 'gefallen' => (s.state === 'gefallen' ? 'gefallen' : s.hp < sailorMaxHp(s) ? 'angeschlagen' : 'fit');
/** Anzeige-Zustand eines Offiziers: Fit, Verwundet, Schwer verwundet */
export function officerBadge(o: Officer, t: number): 'fit' | 'verwundet' | 'schwer' { return isWounded(o, t) ? 'schwer' : o.hp < officerMaxHp(o) ? 'verwundet' : 'fit'; }

/** Schaden am Matrosen (Entern, Nahkampf); bei 0 HP fällt er endgültig. Liefert true, wenn er gefallen ist. */
export function hurtSailor(r: CrewRoster, s: Sailor, dmg: number): boolean {
  if (s.state === 'gefallen' || !(dmg > 0)) return false;
  s.hp = Math.max(0, Math.round(s.hp - dmg));
  if (s.hp > 0) return false;
  killSailor(r, s);
  return true;
}

/** Schaden am Offizier; bei 0 HP „Schwer verwundet“ (unsterblich). Liefert die Dauer der schweren Verwundung (0 = steht noch). */
export function hurtOfficer(r: CrewRoster, tier: number, o: Officer, dmg: number, t: number): number {
  if (isWounded(o, t) || !(dmg > 0)) return 0;
  o.hp = Math.max(0, Math.round(o.hp - dmg));
  if (o.hp > 0) return 0;
  return woundOfficer(r, tier, o.uid, t);
}

/** Faktor der Verwundungszeit und Heilkosten durch den besten Arzt auf Posten (Kaelis halbiert) */
export function doctorK(r: CrewRoster, tier: number, t: number): number {
  let best = 0;
  for (const { o, d } of postedOfficers(r, tier)) if (d.role === 'arzt' && !isWounded(o, t)) best = Math.max(best, Math.min(0.5, officerBonus(r, o)));
  return 1 - best;
}

/** Offizier „Schwer verwundet“ 3 – 8 Minuten (mit Arzt kürzer, Talisman ebenso) */
export function woundOfficer(r: CrewRoster, tier: number, u: string, t: number): number {
  const o = officerOf(r, u);
  if (!o) return 0;
  const [a, b] = CREW_ECON.officerWound;
  const dur = (a + (b - a) * crewRand(r)) * doctorK(r, tier, t) * (1 - Math.min(0.5, trinketSum(r, o, 'woundTime')));
  o.woundedUntil = Math.max(o.woundedUntil, t + dur);
  o.hp = 0;
  addMorale(r, MORALE.wounded);
  return dur;
}

/** Braucht der Offizier Heilung (verwundet oder schwer verwundet)? */
export const officerHurt = (o: Officer, t: number): boolean => isWounded(o, t) || o.hp < officerMaxHp(o);

/**
 * Kosten der Sofortheilung eines Offiziers (Gold vor Hafen-Tarif; dazu 1 Verband oder 1 Rum): Seltenheit × fehlende HP (45 – 100 %),
 * mit Arzt an Bord günstiger. Schwer verwundet = voller Preis.
 */
export function officerHealCost(r: CrewRoster, tier: number, u: string, t: number, priceK = 1): number {
  const o = officerOf(r, u);
  const d = o ? officerDef(o.def) : null;
  if (!o || !d || !officerHurt(o, t)) return 0;
  return Math.round(CREW_ECON.healOfficer * CREW_ECON.healOfficerK[d.rarity] * (0.45 + 0.55 * officerMissing(o, t)) * doctorK(r, tier, t) * priceK);
}

/** Medizinbedarf verbrauchen: ein Verband, sonst ein Rum (false = nichts an Bord) */
export function useMedicine(r: CrewRoster): boolean {
  if (r.bandages > 0) { r.bandages--; return true; }
  if (r.rum > 0) { r.rum--; return true; }
  return false;
}
export const medicine = (r: CrewRoster): number => r.bandages + r.rum;

/** Sofortheilung (Gold zahlt das Spiel vorher); verbraucht einen Verband, sonst einen Rum; volle HP */
export function healOfficer(r: CrewRoster, u: string, t: number): boolean {
  const o = officerOf(r, u);
  if (!o || !officerHurt(o, t)) return false;
  if (!useMedicine(r)) return false;
  o.woundedUntil = 0;
  o.hp = officerMaxHp(o);
  return true;
}

// ---------- Matrosen ----------

export const isVeteran = (s: Sailor): boolean => s.renewals >= 1;
/** Matrosen im Dienst (nicht gefallen), die ersten `slots` zählen an Bord */
export const serving = (r: CrewRoster): Sailor[] => r.sailors.filter((s) => s.state !== 'gefallen' && !s.ship);
/** 5.0b: Matrosen ohne Flottenschiff in Listen-Reihenfolge – die ersten Plätze der Klasse fahren auf dem Flaggschiff, der Rest ist Reserve */
export const homeSailors = (r: CrewRoster): Sailor[] => r.sailors.filter((s) => !s.ship);
/** 5.0b: Reserve in der Kajüte (ohne Schiff, jenseits der Plätze des Flaggschiffs, nicht gefallen) */
export const reserveSailors = (r: CrewRoster, tier: number): Sailor[] => homeSailors(r).slice(sailorSlotsOf(tier)).filter((s) => s.state !== 'gefallen');
/** Einsatzfähige Matrosen an Bord (fit, auf einem Platz der Klasse) */
export function fitSailors(r: CrewRoster, tier: number): Sailor[] {
  return homeSailors(r).slice(0, sailorSlotsOf(tier)).filter((s) => s.state === 'fit');
}

/** Freie Plätze der Klasse (leer oder mit Gefallenen) */
export function openSlots(r: CrewRoster, tier: number): number {
  const n = sailorSlotsOf(tier);
  return n - homeSailors(r).slice(0, n).filter((s) => s.state !== 'gefallen').length;
}

/** Neuen Matrosen anheuern: ersetzt den ersten Gefallenen, sonst hängt er an (bis zur Platzzahl) */
export function hireSailor(r: CrewRoster, tier: number): Sailor | null {
  const n = sailorSlotsOf(tier);
  const home = homeSailors(r);
  const fallenHome = home.slice(0, n).find((s) => s.state === 'gefallen');
  if (!fallenHome && home.length >= n) {
    // jenseits der Plätze stehen nur Reserve-Matrosen (kleineres Schiff): dann ist nichts frei
    const reserveFallen = home.find((x) => x.state === 'gefallen');
    if (!reserveFallen) return null;
    const s = newSailor(r);
    r.sailors[r.sailors.indexOf(reserveFallen)] = s;
    return s;
  }
  if (r.sailors.length >= SAILOR_CAP && !fallenHome) return null;
  const s = newSailor(r);
  if (fallenHome) r.sailors[r.sailors.indexOf(fallenHome)] = s;
  else if (home.length) r.sailors.splice(r.sailors.indexOf(home[home.length - 1]) + 1, 0, s);
  else r.sailors.unshift(s);
  return s;
}

export const hireCost = (k = 1): number => Math.round(CREW_ECON.hire * k);
/**
 * 5.0a-3: Heilen eines Matrosen = 135 – 155 % des Anheuerns (nach fehlenden HP), dazu 1 Verband oder 1 Rum. `missing` 0 … 1 (Standard: voll
 * verletzt). Heilen ist damit immer teurer als ein neuer Matrose – man zahlt für Erfahrung und Veteranen-Status.
 */
export function sailorHealCost(k = 1, missing = 1): number {
  const [a, b] = CREW_ECON.healK;
  return Math.round(CREW_ECON.hire * (a + (b - a) * Math.max(0, Math.min(1, missing))) * k);
}
/** 5.0a-3: Vertrag verlängern = 130 % des Anheuerns */
export const renewCost = (k = 1): number => Math.round(CREW_ECON.hire * CREW_ECON.renewK * k);

/** Matrose angeschlagen (Test/Admin): verliert einen Teil seiner HP, fällt dabei nie */
export function woundSailor(r: CrewRoster, _tier: number, s: Sailor, _t: number, share = 0.45): void {
  if (s.state === 'gefallen') return;
  s.hp = Math.max(1, Math.round(s.hp - sailorMaxHp(s) * share));
  addMorale(r, MORALE.wounded);
}

/** Einen Matrosen voll heilen (Gold zahlt das Spiel vorher); verbraucht Medizinbedarf */
export function healSailor(r: CrewRoster, s: Sailor): boolean {
  if (s.state === 'gefallen' || s.hp >= sailorMaxHp(s)) return false;
  if (!useMedicine(r)) return false;
  s.hp = sailorMaxHp(s);
  return true;
}

/** Matrose gefallen (dauerhaft; der Posten bleibt leer bis zur Neuanheuerung) */
export function killSailor(r: CrewRoster, s: Sailor): void {
  if (s.state === 'gefallen') return;
  s.state = 'gefallen';
  s.woundedUntil = 0;
  s.hp = 0;
  addMorale(r, MORALE.fallen);
}

/** Angeschlagene Matrosen (fehlende HP), soweit Medizinbedarf reicht, voll heilen (Gold zahlt das Spiel) */
export function healSailorsNow(r: CrewRoster): number {
  let n = 0;
  for (const s of r.sailors) if (healSailor(r, s)) n++;
  return n;
}
/** Matrosen mit fehlenden HP */
export const hurtSailors = (r: CrewRoster): Sailor[] => r.sailors.filter((s) => s.state !== 'gefallen' && s.hp < sailorMaxHp(s));
export const woundedSailors = (r: CrewRoster): number => hurtSailors(r).length;

/** Einen Vertrag verlängern (+5 Tage); die erste Verlängerung macht den Matrosen zum Veteranen (+30 HP, Höchstwert 130) */
export function renewSailor(s: Sailor): boolean {
  if (s.state === 'gefallen') return false;
  const was = isVeteran(s);
  s.contract += CREW_ECON.contractDays;
  s.renewals++;
  if (!was) s.hp = Math.min(CREW_HP.veteran, s.hp + (CREW_HP.veteran - CREW_HP.sailor));
  return true;
}

/** Alle laufenden Verträge verlängern (+5 Tage, Zähler für Veteranen) */
export function renewAll(r: CrewRoster): number {
  let n = 0;
  for (const s of r.sailors) if (renewSailor(s)) n++;
  return n;
}
export const renewable = (r: CrewRoster): number => r.sailors.filter((s) => s.state !== 'gefallen').length;

// ---------- Zeit: Verträge, Heilung, Moral ----------

export interface CrewTick { expired: string[]; healed: number; officersHealed: number }

/**
 * Zeit vergeht (Spielzeit `t` in s): Verwundungen heilen, Verträge laufen je See-Tag ab (abgelaufene Matrosen mustern ab), die Moral nähert
 * sich ihrem Grundwert (`moraleBase`).
 */
export function stepCrew(r: CrewRoster, t: number, moraleBase: number, out: CrewTick): CrewTick {
  out.expired.length = 0; out.healed = 0; out.officersHealed = 0;
  const dt = Math.max(0, Math.min(CREW_ECON.seaDay, t - r.lastT));
  r.lastT = t;
  // 5.0a-3: Matrosen heilen nicht mehr mit der Zeit; schwer verwundete Offiziere erholen sich auf 35 % ihrer HP
  for (const o of r.officers) if (o.woundedUntil > 0 && o.woundedUntil <= t) { o.woundedUntil = 0; o.hp = Math.max(o.hp, Math.round(officerMaxHp(o) * CREW_HP.officerRecover)); out.officersHealed++; }
  r.dayAcc += dt;
  while (r.dayAcc >= CREW_ECON.seaDay) {
    r.dayAcc -= CREW_ECON.seaDay;
    for (let i = r.sailors.length - 1; i >= 0; i--) {
      const s = r.sailors[i];
      if (s.state === 'gefallen') continue;
      s.contract--;
      if (s.contract <= 0) { out.expired.push(s.name); r.sailors.splice(i, 1); addMorale(r, MORALE.expired); }
    }
  }
  const k = Math.min(1, (dt / 60) * MORALE.driftPerMin / Math.max(1, Math.abs(moraleBase - r.morale)));
  r.morale += (moraleBase - r.morale) * k;
  return out;
}

export function addMorale(r: CrewRoster, d: number): void { r.morale = Math.max(0, Math.min(100, r.morale + d)); }

export function moraleLevel(m: number): typeof MORALE_LEVELS[number] {
  let lv: typeof MORALE_LEVELS[number] = MORALE_LEVELS[0];
  for (const l of MORALE_LEVELS) if (m >= l.min) lv = l;
  return lv;
}
export const moraleIndex = (m: number): number => MORALE_LEVELS.findIndex((l) => l.id === moraleLevel(m).id);

/** Grundmoral: 50, mit Truppenpreis höher (0 … 0,35 → +0 … +20), Veteranen +1 je Kopf */
export function moraleBaseOf(r: CrewRoster, troopPrice: number): number {
  const vets = r.sailors.filter((s) => s.state !== 'gefallen' && isVeteran(s)).length;
  return Math.min(80, MORALE.base + TROOP_PRICE_MORALE * Math.min(1, troopPrice / 0.35) + vets);
}

/** Rum-Runde: Gold je Matrose im Dienst, +15 Moral */
export const rumRoundCost = (r: CrewRoster, k = 1): number => Math.round(CREW_ECON.rumRound * Math.max(1, renewable(r)) * k);
export function rumRound(r: CrewRoster): void { addMorale(r, CREW_ECON.rumMorale); }

// ---------- Besatzung und Verdrängung ----------

/**
 * Wer an Bord ist: Plätze = 1 + Offiziers-Posten + Matrosen-Plätze (Schaluppe 4 … Leviathan 16). Vorrang Spieler > Offiziere > Matrosen:
 * aktive Offiziere = min(einsatzfähige Offiziere, Plätze − Spieler), aktive Matrosen = max(0, Plätze − Spieler − aktive Offiziere), höchstens
 * die einsatzfähigen Matrosen.
 */
export function manning(tier: number, players: number, fitOfficers: number, fitSailorsN: number): { size: number; officers: number; sailors: number } {
  const size = crewSizeOf(tier);
  const p = Math.max(1, Math.floor(players));
  const officers = Math.max(0, Math.min(fitOfficers, size - p));
  const sailors = Math.max(0, Math.min(fitSailorsN, sailorSlotsOf(tier), size - p - officers));
  return { size, officers, sailors };
}

// ---------- Wirkung auf das Schiff ----------

export interface CrewEffects {
  /** Faktor auf die Nachladezeit (< 1 = schneller) */
  reloadK: number;
  /** Faktor auf die Höchstfahrt */
  speedK: number;
  /** Anteil des Fahrtverlusts gegen den Wind, der wegfällt (0 … 0,5) */
  upwind: number;
  /** Faktor auf Orkanschaden */
  stormK: number;
  /** Faktor auf das Flicktempo im Unterdeck */
  repairK: number;
  /** Faktor auf den Plankenverbrauch */
  plankK: number;
  /** Rumpf-Regeneration (Anteil der Höchstpunkte je Sekunde) */
  regen: number;
  /** Faktor auf Matrosen-Verluste beim Entern */
  boardLossK: number;
  /** Faktor auf Verwundungszeiten und Heilkosten */
  woundK: number;
  /** Reling-Schaden (Faktor) */
  railK: number;
  /** Beuteglück (Anteil) */
  luck: number;
  /** jede n-te Breitseite überladen (Eisenbart), 0 = aus */
  salvoEvery: number;
  /** 5.0a-2: Beitrag der Offiziere je Aufgabe (gedeckelte Summen, für die Goldmarke und den Hinweis der Stationen) */
  offReload: number;
  offSpeed: number;
  offRepair: number;
  offBoard: number;
  /** Besetzung der Matrosen-Plätze 0 … 1 (Spieler zählen mit) */
  manned: number;
  /** Moral-Faktor */
  moraleK: number;
  morale: MoraleId;
  /** Synergie-Punkte */
  synergy: number;
}

export function emptyEffects(): CrewEffects {
  return { reloadK: 1, speedK: 1, upwind: 0, stormK: 1, repairK: 1, plankK: 1, regen: 0, boardLossK: 1, woundK: 1, railK: 1, luck: 0, salvoEvery: 0, offReload: 0, offSpeed: 0, offRepair: 0, offBoard: 0, manned: 1, moraleK: 1, morale: 'stabil', synergy: 0 };
}

/**
 * Wirkung der Crew auf das Schiff: Offiziere auf Posten (verwundete ruhen), Synergien, Schmuck, Moral, Veteranen, Besetzung (fehlende Matrosen
 * kosten Nachlade- und Flicktempo; Spieler an Bord füllen Plätze) und der Befehl F1 – F4. Endet in `out` (keine Speicheranforderung je Bild).
 */
export function crewEffects(r: CrewRoster, tier: number, t: number, players: number, _plan: unknown = null, out: CrewEffects = emptyEffects()): CrewEffects {
  const e = out;
  e.reloadK = 1; e.speedK = 1; e.upwind = 0; e.stormK = 1; e.repairK = 1; e.plankK = 1; e.regen = 0; e.boardLossK = 1; e.woundK = 1; e.railK = 1; e.luck = 0; e.salvoEvery = 0;
  const posted = postedOfficers(r, tier);
  let syn = 0;
  for (const { o, d } of posted) if (!isWounded(o, t)) syn += RARITY_INFO[d.rarity].synergy;
  e.synergy = syn;
  const synK = 1 + 0.03 * syn;
  let reload = 0, speed = 0, repair = 0, plank = 0, board = 0, wound = 0, storm = 0, rail = 0, luck = 0, aura = 0;
  for (const { o, d } of posted) {
    if (isWounded(o, t)) continue;
    const b = officerBonus(r, o) * synK;
    rail += trinketSum(r, o, 'railDmg');
    luck += trinketSum(r, o, 'lootLuck');
    storm += trinketSum(r, o, 'stormResist');
    reload += trinketSum(r, o, 'reload');
    if (RARITY_INFO[d.rarity].aura) aura++;
    switch (d.role as OfficerRole) {
      case 'kanonier': reload += b; if (d.id === 'eisenbart') e.salvoEvery = 3; break;
      case 'navigator': speed += b; if (d.id === 'sera') { e.upwind = 0.5; storm += 0.25; } break;
      case 'zimmermann': repair += b; plank += d.id === 'torben' ? 0.5 : d.rarity === 'legendaer' ? 0.2 : d.rarity === 'episch' ? 0.1 : d.rarity === 'gewoehnlich' ? 0.05 : 0; if (d.id === 'torben') e.regen = 0.0006; break;
      case 'enterer': board += b; break;
      case 'arzt': wound += b; break;
    }
  }
  // Schiffs-Aura der Legendären und Mythischen: −5 % Orkanschaden je Aura
  storm += 0.05 * aura;
  // Besetzung: Spieler über dem Kapitän zählen als Matrosen
  const slots = sailorSlotsOf(tier);
  const fit = fitSailors(r, tier);
  const filled = Math.min(slots, fit.length + Math.max(0, players - 1));
  e.manned = slots > 0 ? filled / slots : 1;
  const vetShare = fit.length ? fit.filter(isVeteran).length / fit.length : 0;
  const ml = moraleLevel(r.morale);
  e.morale = ml.id;
  e.moraleK = ml.k;
  // weniger Hände = langsameres Nachladen und Flicken (leere Crew: ×1,35)
  const handsK = 1 + 0.35 * (1 - e.manned);
  const vet = 1 + CREW_ECON.veteranK * vetShare;
  // 5.0a-2: die Matrosen wirken über ihre Stationen (`crewStations.ts`, im Takt von `CrewCommand` aufgeschlagen), hier nur Offiziere und Besetzung
  e.offReload = Math.min(0.6, reload); e.offSpeed = Math.min(0.3, speed); e.offRepair = Math.min(1.5, repair); e.offBoard = Math.min(0.6, board);
  e.reloadK = handsK / ((1 + e.offReload) * ml.k * vet);
  e.speedK = 1 + e.offSpeed;
  e.repairK = (1 + e.offRepair) * ml.k * vet / handsK;
  e.plankK = Math.max(0.4, 1 - plank);
  e.boardLossK = Math.max(0.4, 1 - e.offBoard);
  e.woundK = Math.max(0.5, 1 - Math.min(0.5, wound));
  e.stormK = Math.max(0.5, 1 - Math.min(0.5, storm));
  e.railK = 1 + rail;
  e.luck = luck;
  return e;
}

/** Reling-Archetyp eines Offiziers */
export const archetypeOf = (def: string): OfficerDef['archetype'] => officerDef(def)?.archetype ?? 'sturm';

/** Matrosen-Bezeichnung des Zustands */
export function sailorStateLabel(s: Sailor, _t = 0): string {
  if (s.state === 'gefallen') return 'Gefallen';
  const m = sailorMaxHp(s);
  if (s.hp < m) return `Angeschlagen (${s.hp}/${m} HP)`;
  return isVeteran(s) ? `Veteran (${m} HP)` : `Fit (${m} HP)`;
}
