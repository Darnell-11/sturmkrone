// Etappe 5.0a · Crew-Revolution: Spiel-Seite der Crew (Takt, Wirkung aufs Schiff, Verwundungen aus Rumpfschaden, Stationen F1 – F5, Taverne)
// 5.0a-2: statt eines globalen Befehls ein Besetzungsplan Mann für Mann (`crewStations.ts`), Start mit „Ausgeglichen“ nach Laden und Schiffswechsel.
//
// Rein von three.js: die Figuren an Deck zeichnet `CrewDeck` (`crewDeck.ts`), das Fenster `ui/crewScreens.ts`. Alles, was gespeichert wird, steht im
// `CrewRoster` (`SaveData.roster`); Regeln und Zahlen in `crewRules.ts`/`crewData.ts`. Der Host liefert Gold, Klasse, Spieler an Bord und Preise.

import {
  addMorale, assignPost, grantOfficerXp, autoPost, buyWithCoins, cleanRoster, crewEffects, crewRand, doctorK, emptyEffects, equipTrinket, fitSailors, goldCost, goldPayment,
  healOfficer, healSailorsNow, hireCost, hireSailor, isWounded, killSailor, lootTrinket, manning, moraleBaseOf, moraleIndex, moraleLevel, officerHealCost,
  openSlots, postedOfficers, postsOf, pull, renewAll, renewCost, renewable, rumRound, rumRoundCost, sailorHealCost, sailorSlotsOf, silverCost,
  stepCrew, woundOfficer, woundSailor, woundedSailors, type Banner, type CrewEffects, type CrewTick, type PullResult, type ShopItem,
} from './crewRules';
import { CREW_ECON, CREW_ORDERS, MORALE, ROLE_INFO, type CrewOrder } from './crewData';
import { officerDef } from './crewOfficers';
import {
  addOne, allHands, clampPlan, CREW_PRESETS, emptyPlan, emptyStationFx, freeHands, presetPlan, removeOne, STATION_CAP, STATION_OFFICER, stationEffects,
  stationOpt, STATIONS, type CrewPreset, type StationPlan,
} from './crewStations';
import type { CrewRoster, Officer, Sailor } from './crewTypes';

/** Was die Crew vom Spiel braucht */
export interface CrewHost {
  roster(): CrewRoster | null;
  /** Klasse des eigenen Schiffs 0 … 6 */
  tier(): number;
  /** Spieler an Bord des eigenen Schiffs (Kapitän + Gruppe), 1 … 8 */
  playersAboard(): number;
  /** Talent „Truppenpreis“ (0 … 0,35): senkt Kosten, hebt die Grundmoral */
  troopPrice(): number;
  /** Preisfaktor des Hafens (Tarif) */
  priceK(): number;
  gold(): number;
  spendGold(n: number): boolean;
  /** Spielzeit in s (Verträge, Wunden) */
  now(): number;
  /** Prolog und Einführung: noch kein eigenes Schiff mit Crew */
  dormant(): boolean;
  ship(): {
    hull: number; maxHull: number; alive: boolean; sinking: number;
    crewReloadK: number; crewSpeedK: number; crewUpwind: number; stormSailK: number; moraleK: number;
    /** 5.0a-2: Wirkung der Stationen (fehlen bei Attrappen in Tests) */
    crewSailSetK?: number; crewTurnK?: number; crewSpreadK?: number; crewHullShare?: number; crewSailShare?: number; crewWear?: boolean;
  };
  toast(text: string, s?: number): void;
}

/** Ereignis an das Deckleben (Jubel, Ruf, Verwundung, Stationswechsel) */
export type CrewEvent = 'cheer' | 'order' | 'wound' | 'fallen' | 'salvo';

/** Eine Station auf der Befehlsleiste (wiederverwendet) */
export interface StationView { id: CrewOrder; n: number; opt: number; share: number; officer: string; tip: string }

const pct = (x: number) => `${Math.round(x * 100)} %`;

const TICK = 0.5;
const WOUND_STEP = 0.08;

export class CrewCommand {
  /** 5.0a-2: Matrosen je Station F1 – F5 (der Rest hat Freiwache); nicht im Spielstand */
  readonly plan: StationPlan = emptyPlan();
  /** Voreinstellung, die den Plan bestimmt, bis jemand Hand anlegt (folgt dann der Matrosenzahl); null = von Hand */
  auto: CrewPreset | null = 'ausgeglichen';
  /** zuletzt gewählte Voreinstellung (Befehlsrad) */
  preset: CrewPreset | null = 'ausgeglichen';
  /** Wirkung der Stationen */
  readonly stFx = emptyStationFx();
  /** Stationswechsel seit dem letzten Abholen (Deck: Pfiff und neue Wege) */
  planSeq = 0;
  /** zuletzt berechnete Wirkung */
  readonly fx: CrewEffects = emptyEffects();
  private autoN = -1;
  private readonly views: StationView[] = STATIONS.map((id) => ({ id, n: 0, opt: 1, share: 0, officer: '', tip: '' }));
  /** Besetzung an Deck (für `CrewDeck`) */
  readonly crew = { officers: [] as { o: Officer; post: number }[], sailors: [] as Sailor[], players: 1, size: 4 };
  /** Ereignisse seit dem letzten Abholen (Deckleben) */
  readonly events: CrewEvent[] = [];
  /** Zähler, die Tests und die Prüfrunde lesen */
  readonly stats = { ticks: 0, wounds: 0, fallen: 0, salvos: 0, overcharged: 0, pulls: 0, stationOps: 0, presets: 0 };
  private acc = 0;
  private lastHull = -1;
  private lossAcc = 0;
  private salvoN = 0;
  /** Aktive Fähigkeiten der Offiziere: laufende Stärkungen (Sekunden) – Böe fangen, Kreuzschlag, Schildwall */
  readonly buffs = { speed: 0, upwind: 0, guard: 0 };
  private readonly tickOut: CrewTick = { expired: [], healed: 0, officersHealed: 0 };

  constructor(private readonly host: CrewHost) {}

  get roster(): CrewRoster | null { return this.host.roster(); }
  /** Prolog/Einführung: Crew ruht (keine Figuren, keine Wirkung) */
  isDormant(): boolean { return this.host.dormant(); }

  /** Je Logikschritt: alle 0,5 s Zeit, Moral, Wirkung und Besetzung */
  update(dt: number) {
    const r = this.roster;
    if (!r) return;
    const sh = this.host.ship();
    // Torben: Rumpf-Regeneration (stetig, nur solange das Schiff schwimmt)
    if (this.fx.regen > 0 && sh.alive && sh.sinking <= 0 && sh.hull < sh.maxHull && !this.host.dormant()) sh.hull = Math.min(sh.maxHull, sh.hull + this.fx.regen * sh.maxHull * dt);
    const b = this.buffs;
    if (b.speed > 0 || b.upwind > 0 || b.guard > 0) {
      const ends = (b.speed > 0 && b.speed <= dt) || (b.upwind > 0 && b.upwind <= dt) || (b.guard > 0 && b.guard <= dt);
      b.speed = Math.max(0, b.speed - dt); b.upwind = Math.max(0, b.upwind - dt); b.guard = Math.max(0, b.guard - dt);
      if (ends) { this.refresh(); return; }
    }
    this.acc -= dt;
    if (this.acc > 0) return;
    this.acc = TICK;
    this.refresh();
  }

  /** Sofort neu rechnen (nach Taverne, Posten, Klassenwechsel) */
  refresh() {
    const r = this.roster;
    if (!r) return;
    const h = this.host, t = h.now(), tier = h.tier();
    this.stats.ticks++;
    if (!h.dormant()) {
      const out = stepCrew(r, t, moraleBaseOf(r, h.troopPrice()), this.tickOut);
      if (out.expired.length) h.toast(out.expired.length === 1 ? `${out.expired[0]} mustert ab: der Vertrag ist ausgelaufen.` : `${out.expired.length} Matrosen mustern ab: ihre Verträge sind ausgelaufen.`, 5);
      if (out.officersHealed) h.toast(out.officersHealed === 1 ? 'Ein Offizier ist wieder einsatzbereit.' : `${out.officersHealed} Offiziere sind wieder einsatzbereit.`, 4);
      this.watchHull();
    } else r.lastT = t;
    const players = Math.max(1, Math.min(8, h.playersAboard()));
    const e = crewEffects(r, tier, t, players, null, this.fx);
    this.fillManning(r, tier, t, players);
    // Besetzungsplan an die Matrosen an Deck anpassen; solange eine Voreinstellung gilt, folgt sie der Zahl (Anheuern, Verwundete)
    const hands = this.crew.sailors.length;
    if (this.auto && hands !== this.autoN) { presetPlan(this.auto, hands, this.plan); this.autoN = hands; this.planSeq++; }
    else if (clampPlan(this.plan, hands)) this.planSeq++;
    const sf = stationEffects(this.plan, tier, this.stFx);
    e.reloadK *= sf.reloadK;
    e.speedK *= sf.speedK;
    e.boardLossK *= sf.boardLossK;
    e.repairK *= 1 + 0.35 * sf.schaden;
    if (this.buffs.speed > 0) e.speedK *= 1.1;
    if (this.buffs.upwind > 0) e.upwind = Math.max(e.upwind, 0.35);
    if (this.buffs.guard > 0) e.boardLossK *= 0.5;
    const sh = h.ship();
    sh.crewReloadK = e.reloadK;
    sh.crewSpeedK = e.speedK;
    sh.crewUpwind = e.upwind;
    sh.stormSailK = e.stormK;
    sh.crewSailSetK = sf.sailSetK;
    sh.crewTurnK = sf.turnK;
    sh.crewSpreadK = sf.spreadK;
    sh.crewHullShare = sf.schaden;
    sh.crewSailShare = sf.segel;
    sh.crewWear = !h.dormant();
    // die Moral wirkt schon über `reloadK` (Faktor der Moralstufe) – der alte Unterhalts-Faktor bleibt neutral
    sh.moraleK = 1;
  }

  /** Wer steht an Deck: Vorrang Spieler > Offiziere > Matrosen (Verdrängung) */
  private fillManning(r: CrewRoster, tier: number, t: number, players: number) {
    const fitO = postedOfficers(r, tier).filter((p) => !isWounded(p.o, t));
    const fitS = fitSailors(r, tier);
    const m = manning(tier, players, fitO.length, fitS.length);
    const c = this.crew;
    c.players = players; c.size = m.size;
    c.officers.length = 0;
    for (let i = 0; i < m.officers; i++) c.officers.push({ o: fitO[i].o, post: fitO[i].post });
    c.sailors.length = 0;
    for (let i = 0; i < m.sailors; i++) c.sailors.push(fitS[i]);
  }

  /** Rumpfschaden: je 8 % Verlust ein Wurf (70 % Matrose verwundet, 15 % Matrose gefallen, 15 % Offizier verwundet) */
  private watchHull() {
    const r = this.roster!, sh = this.host.ship();
    if (this.lastHull < 0 || sh.hull > this.lastHull) { this.lastHull = sh.hull; return; }
    this.lossAcc += (this.lastHull - sh.hull) / Math.max(1, sh.maxHull);
    this.lastHull = sh.hull;
    while (this.lossAcc >= WOUND_STEP) {
      this.lossAcc -= WOUND_STEP;
      this.casualty(r, crewRand(r));
    }
  }

  /** Ein Verlust-Wurf (u 0 … 1); liefert die Art */
  casualty(r: CrewRoster, u: number): 'sailor' | 'fallen' | 'officer' | null {
    const h = this.host, t = h.now(), tier = h.tier();
    const fit = fitSailors(r, tier);
    if (u < 0.85 && fit.length) {
      const s = fit[Math.floor(crewRand(r) * fit.length)];
      if (u < 0.7) { woundSailor(r, tier, s, t); this.stats.wounds++; this.events.push('wound'); return 'sailor'; }
      killSailor(r, s); this.stats.fallen++; this.events.push('fallen');
      h.toast(`${s.name} ist gefallen. Der Posten bleibt leer, bis du neu anheuerst.`, 5);
      return 'fallen';
    }
    const offs = postedOfficers(r, tier).filter((p) => !isWounded(p.o, t));
    if (!offs.length) return null;
    const p = offs[Math.floor(crewRand(r) * offs.length)];
    const until = woundOfficer(r, tier, p.o.uid, t);
    this.stats.wounds++; this.events.push('wound');
    h.toast(`${officerDef(p.o.def)?.name ?? 'Ein Offizier'} ist schwer verwundet (${Math.ceil((until - t) / 60)} min) – der Bonus ruht.`, 5);
    return 'officer';
  }

  /**
   * F1 – F5 Mann für Mann: `add` = +1 (aus der Freiwache, sonst von der meistbesetzten anderen Station), `remove` = −1 in die Freiwache,
   * `all` = „Alle Mann!“. Liefert false, wenn sich nichts ändert (keine Matrosen, Station leer).
   */
  station(st: CrewOrder, action: 'add' | 'remove' | 'all'): boolean {
    if (!this.roster) return false;
    const hands = this.crew.sailors.length, p = this.plan, label = CREW_ORDERS.find((x) => x.id === st)!.label;
    let msg = '';
    if (action === 'add') {
      const from = addOne(p, st, hands);
      if (!from) { this.host.toast(hands ? `${label}: alle ${hands} Matrosen stehen schon hier.` : 'Keine Matrosen an Bord – in der Taverne anheuern.', 2.5); return false; }
      msg = `${label} · ${p[st]}${from === 'frei' ? '' : ` (von ${CREW_ORDERS.find((x) => x.id === from)!.short})`}`;
    } else if (action === 'remove') {
      if (!removeOne(p, st)) return false;
      msg = `${label} · ${p[st]} · Freiwache ${freeHands(p, hands)}`;
    } else {
      if (!hands) { this.host.toast('Keine Matrosen an Bord – in der Taverne anheuern.', 2.5); return false; }
      allHands(p, st, hands);
      msg = `Alle Mann: ${label} · ${hands}`;
    }
    this.auto = null; this.preset = null;
    this.stats.stationOps++;
    this.planSeq++;
    this.events.push('order');
    this.refresh();
    this.host.toast(msg, 2);
    return true;
  }

  /** Befehlsrad: Voreinstellung (Ausgeglichen, Gefecht, Sturm / Notfall, Alle frei) */
  applyPreset(id: CrewPreset) {
    if (!this.roster) return;
    this.auto = id; this.preset = id; this.autoN = -1;
    this.stats.presets++;
    this.events.push('order');
    this.refresh();
    this.host.toast(`Besetzung: ${CREW_PRESETS.find((x) => x.id === id)!.label}`, 2.5);
  }

  /** Anzeige je Station (Leiste F1 – F5): Matrosen, Sollstärke, Anteil, zuständiger Offizier (Goldmarke) und Hinweis mit den Prozenten */
  stationViews(): readonly StationView[] {
    const r = this.roster, tier = this.host.tier(), f = this.stFx, e = this.fx, C = STATION_CAP;
    for (const v of this.views) {
      const st = v.id;
      v.n = this.plan[st]; v.opt = stationOpt(st, tier); v.share = f[st]; v.officer = '';
      const role = STATION_OFFICER[st];
      for (const { o } of this.crew.officers) {
        const d = officerDef(o.def);
        if (d && d.role === role) { v.officer = d.name; break; }
      }
      const s = f[st];
      const head = `${CREW_ORDERS.find((x) => x.id === st)!.label}: ${v.n} Matrosen (Soll ${v.opt}, Anteil ${pct(s)})`;
      let body = '';
      if (st === 'feuer') body = `+${pct(C.feuer.reload * s)} Nachladen, +${pct(C.feuer.precision * s)} Präzision`;
      else if (st === 'segel') body = `+${pct(C.segel.sailSet * s)} Segel setzen, +${pct(C.segel.turn * s)} Wenden, +${pct(C.segel.speed * s)} Fahrt, Tuch flicken bis 0,8 %/min`;
      else if (st === 'schaden') body = `Lecks flicken, ohne Lecks Rumpf ausbessern bis ${(0.6 * s).toFixed(2).replace('.', ',')} %/min`;
      else if (st === 'eimer') body = 'Eimerkette: je Wurf 100 L über Bord';
      else body = `−${pct(C.entern.boardLoss * s)} Enterverluste`;
      const off = !v.officer ? '' : st === 'feuer' ? ` · ${ROLE_INFO.kanonier.label} ${v.officer}: +${pct(e.offReload)} Nachladen`
        : st === 'segel' ? ` · ${ROLE_INFO.navigator.label} ${v.officer}: +${pct(e.offSpeed)} Fahrt`
        : st === 'entern' ? ` · ${ROLE_INFO.enterer.label} ${v.officer}: −${pct(e.offBoard)} Verluste`
        : ` · ${ROLE_INFO.zimmermann.label} ${v.officer}: +${pct(e.offRepair)} Flicktempo`;
      v.tip = `${head} → ${body}${off}`;
    }
    void r;
    return this.views;
  }

  /** Matrosen in der Freiwache */
  freeHands(): number { return freeHands(this.plan, this.crew.sailors.length); }

  /** Breitseite des Spielers: Faktor auf den Schaden (Eisenbart überlädt jede dritte) */
  salvoK(): number {
    this.stats.salvos++;
    this.salvoN++;
    const n = this.fx.salvoEvery;
    if (n > 0 && this.salvoN % n === 0) { this.stats.overcharged++; this.events.push('salvo'); return 1.5; }
    return 1;
  }

  /** Sieg (versenkt, geentert): Moral steigt, die Crew jubelt, Offiziere auf Posten sammeln Erfahrung */
  victory(xp = 45) {
    const r = this.roster;
    if (!r) return;
    addMorale(r, MORALE.victory);
    this.events.push('cheer');
    const ups = grantOfficerXp(r, this.host.tier(), xp);
    if (ups) this.host.toast(ups === 1 ? 'Ein Offizier steigt eine Stufe auf.' : `Offiziere steigen ${ups} Stufen auf.`, 3);
    this.refresh();
  }

  /** Feldscher: einen verwundeten Matrosen an Bord sofort heilen (kostenlos); false = keiner verwundet */
  fieldHeal(): boolean {
    const r = this.roster;
    const s = r?.sailors.find((x) => x.state === 'verwundet');
    if (!s) return false;
    s.state = 'fit'; s.woundedUntil = 0;
    this.refresh();
    return true;
  }

  /** Stille Wasser: Moral +8 (der Rumpf-Anteil kommt vom Deck) */
  calm(n = 8) {
    const r = this.roster;
    if (!r) return;
    addMorale(r, n);
    this.refresh();
  }

  /** Aktive Fähigkeit: Stärkung für `sec` Sekunden (Böe fangen, Kreuzschlag, Schildwall) */
  buff(kind: 'speed' | 'upwind' | 'guard', sec: number) {
    this.buffs[kind] = Math.max(this.buffs[kind], sec);
    this.refresh();
  }

  // ---------- Anzeige ----------

  /** Werte für das Crew- und Moral-Widget im HUD */
  hudView() {
    const r = this.roster;
    if (!r) return null;
    const h = this.host, tier = h.tier(), t = h.now();
    const ml = moraleLevel(r.morale);
    const offs = postedOfficers(r, tier);
    const wounded = woundedSailors(r) + offs.filter((p) => isWounded(p.o, t)).length;
    const alert = openSlots(r, tier) > 0 ? 'Posten frei' : r.sailors.some((s) => s.state !== 'gefallen' && s.contract <= 1) ? 'Verträge enden' : '';
    // wer wirklich an Deck steht (Vorrang Spieler > Offiziere > Matrosen): nach einem Wechsel auf ein kleineres Schiff oder mit Mitspielern an Bord
    // zeigte die Zeile sonst den Bestand („8/2 Matr.“) statt der Besatzung
    const c = this.crew;
    return { officers: c.officers.length, posts: postsOf(tier), sailors: c.sailors.length, slots: sailorSlotsOf(tier), players: c.players, wounded, morale: moraleIndex(r.morale), moraleLabel: ml.label, alert };
  }

  // ---------- Taverne, Laden, Heilen (Gold über den Host) ----------

  private k(): number { return Math.max(0.4, (1 - this.host.troopPrice()) * this.host.priceK()); }

  costs() {
    const r = this.roster!, k = this.k(), tier = this.host.tier(), t = this.host.now();
    return {
      silver1: silverCost(1, k), silver10: silverCost(10, k), gold1: goldCost(1), gold10: goldCost(10),
      hire: hireCost(k), heal: sailorHealCost(k) * woundedSailors(r), renew: renewCost(k) * renewable(r), rum: rumRoundCost(r, k),
      healOfficer: (uid: string) => officerHealCost(r, tier, uid, t, k), doctor: doctorK(r, tier, t),
    };
  }

  /** Taverne: Ziehen (Silber-Ruf mit Gold, Goldener Kaperbrief mit Briefen oder Gold) */
  pull(banner: Banner, n: 1 | 10): PullResult[] | string {
    const r = this.roster;
    if (!r) return 'Keine Crew.';
    const h = this.host;
    if (banner === 'silber') {
      const c = silverCost(n, this.k());
      if (!h.spendGold(c)) return `Zu wenig Gold (${c} nötig).`;
    } else {
      const pay = goldPayment(r, n, h.gold());
      if (!pay) return `Zu wenig Kaperbriefe oder Gold (${goldCost(n)} Gold je fehlendem Brief).`;
      if (pay.gold > 0 && !h.spendGold(pay.gold)) return 'Zu wenig Gold.';
      r.letters -= pay.letters;
    }
    const res = pull(r, banner, n);
    this.stats.pulls += n;
    autoPost(r, h.tier());
    this.refresh();
    return res;
  }

  hire(): Sailor | string {
    const r = this.roster!, h = this.host, tier = h.tier();
    if (openSlots(r, tier) <= 0) return 'Alle Matrosen-Plätze sind besetzt.';
    const c = hireCost(this.k());
    if (!h.spendGold(c)) return `Zu wenig Gold (${c} nötig).`;
    const s = hireSailor(r, tier)!;
    this.refresh();
    return s;
  }

  /** Alle offenen Plätze besetzen (so weit das Gold reicht) */
  hireAll(): number {
    let n = 0;
    while (typeof this.hire() !== 'string') n++;
    return n;
  }

  healSailors(): number | string {
    const r = this.roster!, n = woundedSailors(r);
    if (!n) return 'Niemand ist verwundet.';
    const c = sailorHealCost(this.k()) * n;
    if (!this.host.spendGold(c)) return `Zu wenig Gold (${c} nötig).`;
    healSailorsNow(r);
    this.refresh();
    return n;
  }

  renewAll(): number | string {
    const r = this.roster!, n = renewable(r);
    if (!n) return 'Keine Verträge zu verlängern.';
    const c = renewCost(this.k()) * n;
    if (!this.host.spendGold(c)) return `Zu wenig Gold (${c} nötig).`;
    renewAll(r);
    this.refresh();
    return n;
  }

  rum(): boolean | string {
    const r = this.roster!, c = rumRoundCost(r, this.k());
    if (!this.host.spendGold(c)) return `Zu wenig Gold (${c} nötig).`;
    rumRound(r);
    this.events.push('cheer');
    this.refresh();
    return true;
  }

  /** Offizier sofort heilen: Gold plus Verband (sonst Rum); mit Arzt an Bord halbiert */
  healOfficer(uid: string): boolean | string {
    const r = this.roster!, h = this.host, t = h.now();
    const o = r.officers.find((x) => x.uid === uid);
    if (!o || !isWounded(o, t)) return 'Der Offizier ist nicht verwundet.';
    if (r.bandages <= 0 && r.rum <= 0) return 'Kein Verband und kein Rum an Bord.';
    const c = officerHealCost(r, h.tier(), uid, t, this.k());
    if (!h.spendGold(c)) return `Zu wenig Gold (${c} nötig).`;
    healOfficer(r, uid, t);
    this.refresh();
    return true;
  }

  shop(item: ShopItem, wish?: string) {
    const r = this.roster!;
    const res = buyWithCoins(r, item, wish);
    if (res) { autoPost(r, this.host.tier()); this.refresh(); }
    return res;
  }

  post(post: number, uid: string | null): boolean { const ok = assignPost(this.roster!, this.host.tier(), post, uid); this.refresh(); return ok; }
  equip(uid: string, idx: number, trinket: string | null): boolean { const ok = equipTrinket(this.roster!, uid, idx, trinket); this.refresh(); return ok; }

  /** Beute: Schmuck von Feindschiffen und Bossen */
  loot(danger: number, boss: boolean) {
    const r = this.roster;
    if (!r) return null;
    const tr = lootTrinket(r, danger, boss);
    return tr;
  }

  /** Spielstand gewechselt oder repariert: bereinigen und neu rechnen */
  adopt(raw: unknown, seed: number): CrewRoster {
    const h = this.host;
    const r = cleanRoster(raw, h.tier(), h.now(), seed);
    this.lastHull = -1; this.lossAcc = 0;
    this.auto = 'ausgeglichen'; this.preset = 'ausgeglichen'; this.autoN = -1;
    return r;
  }

  /** Klassenwechsel: Posten neu besetzen, überzählige Matrosen bleiben im Dienst (warten im Hafen) */
  shipChanged() {
    const r = this.roster;
    if (!r) return;
    autoPost(r, this.host.tier());
    this.lastHull = -1;
    // neues Schiff: wieder „Ausgeglichen“
    this.auto = 'ausgeglichen'; this.preset = 'ausgeglichen'; this.autoN = -1;
    this.refresh();
  }
}

export { CREW_ECON };
