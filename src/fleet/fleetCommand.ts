// Etappe 5.0b · Spiel-Seite der Armada: EINE Datenquelle (`SaveData.armada` + Crew-Zuordnung am `CrewRoster`), Begleitschiffe auf See (4 − N),
// Hafenmeister (Kauf, Werft, Aufstieg, Tausch), Kartentisch (Kapitäne, Crew, Plätze, Formation, Haltung), Expeditionen über die Wanduhr.
// Rein von three.js: die Schiffe auf See führt `NavalSystem` (setFleet/fleetStatus), Regeln und Zahlen stehen in `fleetRules.ts`/`fleetData.ts`.

import { RARITY_INFO, SAILOR_SLOTS } from '../crew/crewData';
import { officerDef } from '../crew/crewOfficers';
import { grantXpTo, hireCost, isWounded, officerOf, postsOf, renewable } from '../crew/crewRules';
import type { CrewRoster, Officer } from '../crew/crewTypes';
import type { ShipLook } from '../data/ships';
import { BRANCH_FIELD, EVO_BRANCHES, type EvoBranch, type ShipEvolution } from '../data/shipEvolution';
import { CLASS_LABEL, ESCORT_KILL_XP, ESCORT_SLOTS, FORMATIONS, ROUTES, ROUTE_BY_ID, STANCES, escortCap, isFormation, isStance } from './fleetData';
import {
  assignCaptain, buyShip, cancelExpedition, captainOf, collectLog, crewNeed, crewOf, crewShip, escortsAtSea, expeditionChance, expeditionDuration,
  expeditionOf, finishAllExpeditions, isLocked, minCrew, nextPrice, promoteCost, promoteShip, readyWhy, remainingOf, repairCost, repairShip, sellShip,
  sellValue, setEscort, shipOf, shipPower, startExpedition, stepExpeditions, swapFlagship, upgradeCost, upgradeShip, wreckEscort, type FlagSpec, type ShipPower,
} from './fleetRules';
import { brassClick, distantCannon, fleetHorn, harborBell, stampThud } from './fleetSound';
import type { ArmadaShip, ArmadaState, FleetFormation, FleetStance, Logbook, RouteId } from './fleetTypes';

/** Was die Armada vom Spiel braucht */
export interface FleetHost {
  armada(): ArmadaState | null;
  roster(): CrewRoster | null;
  /** Das Flaggschiff (Klasse, Ausbau, Rumpf-Anteil) */
  flag(): FlagSpec | null;
  /** Neues Flaggschiff übernehmen (Klasse, Ausbau, Rumpf; Welt und Werte neu) */
  setFlag(f: FlagSpec): void;
  /** Aussehen der Begleiter (wie das Flaggschiff) */
  look(): ShipLook;
  gold(): number;
  spendGold(n: number): boolean;
  addGold(n: number): void;
  /** Ware im Frachtraum (Hartholz, Ausbau-Material) */
  cargo(good: string): number;
  takeCargo(good: string, n: number): boolean;
  addGoods(list: readonly { id: string; n: number }[]): void;
  /** 6.0: Socket-Ausrüstung einer Expedition gutschreiben (je Seltenheit ein Stück); liefert die Namen */
  grantGear?(rarities: readonly string[], source: string): string[];
  /** Werft-Tarif des Hafens */
  yardK(): number;
  /** Preisfaktor für Matrosen (Truppenpreis, Hafen) */
  hireK(): number;
  /** Tore der Ausbaustufen (Rang, Ansehen, Siegel; leer = erlaubt) */
  gate(cls: number, evo: ShipEvolution, branch: EvoBranch): string;
  naval(): {
    setFleet(specs: readonly { id: string; name: string; cls: number; evo: ShipEvolution; hp: number; look: ShipLook; slot: number }[], form: FleetFormation, stance: FleetStance, reset?: boolean): void;
    fleetStatus(): { id: string; hp: number; alive: boolean }[];
    fleetShipOf(id: string): { repair(k: number): void } | null;
  } | null;
  /** Schiffe der Mitspieler in der Gruppe, die gerade in der Nähe fahren (ohne das eigene) */
  partyShips(): number;
  /** Spielzeit (Wunden, Verträge) */
  now(): number;
  /** Wanduhr für Expeditionen (Date.now) */
  wallNow(): number;
  /** Prolog, Einführung: keine Begleiter */
  dormant(): boolean;
  /** Verträge aller Matrosen verlängern (Gold; Zahl oder Grund) */
  renewAll(): number | string;
  toast(text: string, s?: number): void;
  persist(): void;
}

export const STATUS_LABEL: Record<ArmadaShip['status'] | 'flag', string> = {
  flag: 'Flaggschiff', escort: 'Aktive Eskorte', dock: 'Im Dock', expedition: 'Auf Expedition', wrecked: 'Schwer beschädigt',
};

/** Ein Schiff für Kartentisch und Hafenmeister */
/** Wie lange die Signalflagge eines Befehls an der Plakette weht (s) */
export const SIGNAL_S = 4;

export interface ShipCard {
  uid: string; name: string; cls: number; clsName: string; evo: ShipEvolution; evoText: string; hp: number;
  status: ArmadaShip['status'] | 'flag'; statusLabel: string; slot: number; locked: boolean;
  captain: { uid: string; def: string; name: string; rarity: string; level: number; stars: number; wounded: boolean } | null;
  crew: number; minCrew: number; power: ShipPower | null; why: string;
  exp: { route: RouteId; name: string; left: number; total: number; chance: number } | null;
  repair: number; sell: number; atSea: boolean;
}

export class FleetCommand {
  /** Admin: Simulation der Spielerschiffe 1 … 8 (0 = aus, echte Gruppe) */
  simShips = 0;
  private expT = 0.5;
  private hpT = 2;
  private lastCap = -1;
  /** neue Logbücher seit dem letzten Öffnen des Kartentischs (HUD-Hinweis) */
  unread = 0;
  /** letzter Flottenbefehl (Signalflagge an der Plakette, einige Sekunden) */
  signal: { kind: string; at: number } | null = null;
  readonly stats = { syncs: 0, wrecked: 0, kills: 0, logs: 0, bought: 0, swaps: 0 };

  constructor(private readonly host: FleetHost) {}

  // ---------- Begleiter auf See ----------

  /** Spielerschiffe in der Nähe (eigenes + Gruppe; Admin-Simulation 1 … 8) */
  playerShips(): number { return this.simShips > 0 ? this.simShips : 1 + Math.max(0, Math.floor(this.host.partyShips())); }
  /** Begleiter auf See: max(0, 4 − Spielerschiffe) */
  cap(): number { return escortCap(this.playerShips()); }

  /** Begleiter, Formation und Haltung an die See melden; `reset` baut alle ab (anderer Spielstand) */
  sync(reset = false) {
    const nav = this.host.naval();
    if (!nav) return;
    const a = this.host.armada(), r = this.host.roster();
    this.lastCap = this.cap();
    if (!a || !r || this.host.dormant()) { nav.setFleet([], 'keil', 'eskorte', reset); return; }
    const look = this.host.look();
    const specs = escortsAtSea(a, r, this.lastCap).map((s) => ({ id: s.uid, name: s.name, cls: s.cls, evo: { ...s.evo }, hp: s.hp, look, slot: s.slot }));
    nav.setFleet(specs, a.formation, a.stance, reset);
    this.stats.syncs++;
  }

  /** Begleiter, die gerade auf See fahren dürfen */
  atSea(): ArmadaShip[] {
    const a = this.host.armada(), r = this.host.roster();
    return a && r && !this.host.dormant() ? escortsAtSea(a, r, this.cap()) : [];
  }

  /** Rumpf der ausgelaufenen Begleiter in die Armada übernehmen (vor Speichern und Anzeigen) */
  pullState() {
    const a = this.host.armada(), nav = this.host.naval();
    if (!a || !nav) return;
    for (const st of nav.fleetStatus()) {
      const s = shipOf(a, st.id);
      if (s && s.status === 'escort' && st.alive) s.hp = Math.max(0.05, Math.min(1, st.hp));
    }
  }

  /** Gesetz 5: Begleiter kampfunfähig – Dock („Schwer beschädigt“), Kapitän schwer verwundet; kein Untergang */
  onLost(id: string) {
    const a = this.host.armada(), r = this.host.roster(), f = this.host.flag();
    if (!a || !r) return;
    const cap = captainOf(r, id);
    const s = wreckEscort(a, r, id, f?.tier ?? 0, this.host.now());
    if (!s) return;
    this.stats.wrecked++;
    const who = cap ? ` ${officerDef(cap.def)?.name ?? 'Der Kapitän'} ist schwer verwundet.` : '';
    this.host.toast(`${s.name} ist schwer beschädigt und zieht sich zurück (im Dock, Reparatur beim Hafenmeister).${who}`, 6);
    this.sync();
    this.host.persist();
  }

  /** Ein Begleiter hat ein Ziel kampfunfähig geschossen: Beute und Erfahrung gehen an den Spieler (Seewelt), Erfahrung auch an den Kapitän */
  onKill(id: string) {
    const r = this.host.roster();
    if (!r) return;
    const cap = captainOf(r, id);
    if (cap) grantXpTo(cap, ESCORT_KILL_XP);
    this.stats.kills++;
  }

  /** Takt: Expeditionen (Wanduhr, jede Sekunde), Rumpf der Begleiter, Wechsel der Spielerzahl */
  update(dt: number) {
    const a = this.host.armada(), r = this.host.roster();
    if (!a || !r) return;
    this.expT -= dt;
    if (this.expT <= 0) {
      this.expT = 1;
      const logs = stepExpeditions(a, r, this.host.wallNow());
      if (logs.length) this.returned(logs);
      if (this.cap() !== this.lastCap) this.sync();
    }
    this.hpT -= dt;
    if (this.hpT <= 0) { this.hpT = 2; this.pullState(); }
  }

  /** Heimkehr sofort prüfen (Kartentisch offen, Countdown abgelaufen; das Spiel steht dann still) */
  checkNow() { this.expT = 0; this.update(0); }

  private returned(logs: Logbook[]) {
    this.stats.logs += logs.length;
    this.unread += logs.length;
    distantCannon(0.22, 2);
    const l = logs[0];
    this.host.toast(logs.length > 1 ? `${logs.length} Schiffe sind von Expeditionen zurück – Logbücher am Kartentisch.` : `${l.shipName} ist zurück: ${l.outcome === 'triumph' ? 'Triumph' : l.outcome === 'erfolg' ? 'Erfolg' : 'Knappe Flucht'} – Logbuch am Kartentisch.`, 5);
    this.host.persist();
  }

  // ---------- Befehle (Flottenrad, Kartentisch) ----------

  setFormation(f: FleetFormation): string {
    const a = this.host.armada();
    if (!a || !isFormation(f)) return '';
    a.formation = f;
    this.sync();
    fleetHorn('formation');
    this.signal = { kind: 'formation', at: this.host.now() };
    this.host.persist();
    return `Formation: ${FORMATIONS.find((x) => x.id === f)?.label ?? f}`;
  }

  setStance(s: FleetStance): string {
    const a = this.host.armada();
    if (!a || !isStance(s)) return '';
    a.stance = s;
    this.sync();
    fleetHorn(s);
    this.signal = { kind: s, at: this.host.now() };
    this.host.persist();
    return `Flotte: ${STANCES.find((x) => x.id === s)?.label ?? s}`;
  }

  // ---------- Hafenmeister ----------

  buy(name: string): string {
    const a = this.host.armada();
    if (!a) return '';
    const r = buyShip(a, name, this.host.gold());
    if (!r.ok) return r.why;
    if (!this.host.spendGold(r.price)) { a.ships.splice(a.ships.indexOf(r.ship), 1); return 'Zu wenig Gold.'; }
    this.stats.bought++;
    harborBell(0.2, 2);
    this.host.persist();
    return `${r.ship.name} gehört dir – eine Schaluppe 1/1/1 liegt im Dock (${r.price.toLocaleString('de-DE')} Gold).`;
  }

  sell(uid: string): string {
    const a = this.host.armada(), r = this.host.roster();
    if (!a || !r) return '';
    const name = shipOf(a, uid)?.name ?? '';
    const res = sellShip(a, r, uid);
    if (!res.ok) return res.why;
    this.host.addGold(res.refund);
    this.sync();
    this.host.persist();
    return `${name} verkauft (${res.refund.toLocaleString('de-DE')} Gold). Die Crew ist in der Reserve.`;
  }

  repair(uid: string): string {
    const a = this.host.armada();
    const s = a ? shipOf(a, uid) : null;
    if (!a || !s) return '';
    this.pullState();
    if (isLocked(s)) return 'Das Schiff ist auf Expedition.';
    const cost = repairCost(s, this.host.yardK());
    if (cost <= 0) return `${s.name} ist in bestem Zustand.`;
    if (!this.host.spendGold(cost)) return `Reparatur kostet ${cost.toLocaleString('de-DE')} Gold.`;
    const wrecked = s.status === 'wrecked';
    repairShip(a, uid);
    this.host.naval()?.fleetShipOf(uid)?.repair(1);
    this.host.persist();
    return `${s.name} ${wrecked ? 'geborgen und ' : ''}repariert (${cost.toLocaleString('de-DE')} Gold).`;
  }

  /** Alle Schiffe reparieren (1 Klick; was das Gold nicht deckt, bleibt liegen) */
  repairAll(): string {
    const a = this.host.armada();
    if (!a) return '';
    this.pullState();
    let n = 0, gold = 0;
    for (const s of a.ships) {
      if (isLocked(s)) continue;
      const c = repairCost(s, this.host.yardK());
      if (c <= 0 || !this.host.spendGold(c)) continue;
      repairShip(a, s.uid);
      this.host.naval()?.fleetShipOf(s.uid)?.repair(1);
      n++; gold += c;
    }
    if (!n) return 'Nichts zu reparieren (oder zu wenig Gold).';
    this.host.persist();
    return `${n} Schiff${n === 1 ? '' : 'e'} repariert (${gold.toLocaleString('de-DE')} Gold).`;
  }

  upgradeInfo(uid: string) {
    const a = this.host.armada();
    const s = a ? shipOf(a, uid) : null;
    if (!s) return [];
    return EVO_BRANCHES.map((branch) => {
      const c = upgradeCost(s, branch);
      const gold = c ? Math.round(c.gold * this.host.yardK()) : 0;
      return {
        branch, tier: s.evo[BRANCH_FIELD[branch]], next: c?.next ?? 0, gold,
        mat: c?.mat ? { good: c.mat.good, n: c.mat.n, have: this.host.cargo(c.mat.good) } : null,
        gate: c ? this.host.gate(s.cls, s.evo, branch) : '',
      };
    });
  }

  upgrade(uid: string, branch: EvoBranch): string {
    const a = this.host.armada();
    const s = a ? shipOf(a, uid) : null;
    if (!a || !s) return '';
    if (isLocked(s)) return 'Das Schiff ist auf Expedition.';
    const c = upgradeCost(s, branch);
    if (!c) return 'Höchste Stufe erreicht.';
    const gate = this.host.gate(s.cls, s.evo, branch);
    if (gate) return gate;
    const gold = Math.round(c.gold * this.host.yardK());
    if (c.mat && this.host.cargo(c.mat.good) < c.mat.n) return `Material fehlt: ${c.mat.n} × ${c.mat.good}.`;
    if (!this.host.spendGold(gold)) return `Dafür fehlen ${(gold - this.host.gold()).toLocaleString('de-DE')} Gold.`;
    if (c.mat) this.host.takeCargo(c.mat.good, c.mat.n);
    upgradeShip(a, uid, branch);
    this.sync(); // ein ausgelaufener Begleiter läuft mit den neuen Stufen frisch aus
    this.host.persist();
    return `${s.name}: ${branch === 'hull' ? 'Rumpf' : branch === 'sail' ? 'Segel' : 'Kanonen'} auf Stufe ${c.next}.`;
  }

  promoteInfo(uid: string) {
    const a = this.host.armada();
    const s = a ? shipOf(a, uid) : null;
    const c = s ? promoteCost(s) : null;
    return c && s ? { to: CLASS_LABEL[s.cls + 1], gold: Math.round(c.gold * this.host.yardK()), wood: c.wood, have: this.host.cargo('hartholz') } : null;
  }

  promote(uid: string): string {
    const a = this.host.armada();
    const s = a ? shipOf(a, uid) : null;
    if (!a || !s) return '';
    if (isLocked(s)) return 'Das Schiff ist auf Expedition.';
    const c = this.promoteInfo(uid);
    if (!c) return 'Ein Leviathan ist die höchste Klasse.';
    if (c.have < c.wood) return `Hartholz fehlt: ${c.wood} nötig (du hast ${c.have}). Kaufe es im Kontor.`;
    if (!this.host.spendGold(c.gold)) return `Dafür fehlen ${(c.gold - this.host.gold()).toLocaleString('de-DE')} Gold.`;
    this.host.takeCargo('hartholz', c.wood);
    promoteShip(a, uid);
    harborBell(0.18, 1);
    this.sync();
    this.host.persist();
    return `${s.name} ist jetzt ${['eine', 'eine', 'eine', 'eine', 'eine', 'ein', 'ein'][s.cls]} ${CLASS_LABEL[s.cls]} – die Ausbaustufen bleiben.`;
  }

  /** Verlustfreier Flaggschiff-Tausch (Crew über den Posten und Plätzen in die Reserve der Kajüte) */
  swap(uid: string): string {
    const a = this.host.armada(), r = this.host.roster(), f = this.host.flag();
    if (!a || !r || !f) return '';
    this.pullState();
    const res = swapFlagship(a, r, f, uid);
    if (!res.ok) return res.why;
    this.stats.swaps++;
    this.host.setFlag(res.flag);
    this.sync(true);
    this.host.persist();
    return `${a.flagName} ist dein neues Flaggschiff (${CLASS_LABEL[res.flag.tier]}). ${res.old.name} liegt im Dock – überzählige Crew wartet in der Reserve der Kajüte.`;
  }

  // ---------- Kartentisch: Kapitäne, Crew, Plätze ----------

  captain(uid: string, officer: string | null): string {
    const a = this.host.armada(), r = this.host.roster();
    if (!a || !r) return '';
    const res = assignCaptain(a, r, uid, officer);
    if (!res.ok) return res.why;
    this.sync();
    brassClick();
    this.host.persist();
    const o = officer ? officerOf(r, officer) : null;
    return o ? `${officerDef(o.def)?.name ?? 'Offizier'} führt jetzt die ${shipOf(a, uid)?.name}.` : 'Kapitän in die Reserve versetzt.';
  }

  /** Mindest-Crew auffüllen: Reserve zuerst, dann anheuern (Gold) */
  crew(uid: string): string {
    const a = this.host.armada(), r = this.host.roster(), f = this.host.flag();
    if (!a || !r || !f) return '';
    const need = crewNeed(a, r, f.tier, uid);
    if (need.need <= 0) return 'Die Mindest-Crew ist an Bord.';
    const price = hireCost(this.host.hireK());
    const afford = Math.min(need.hire, Math.floor(this.host.gold() / Math.max(1, price)));
    const res = crewShip(a, r, f.tier, uid, afford);
    if (!res.ok) return res.why;
    if (res.hired) this.host.spendGold(res.hired * price);
    this.sync();
    this.host.persist();
    const left = crewNeed(a, r, f.tier, uid).need;
    return `${res.moved} aus der Reserve, ${res.hired} angeheuert${res.hired ? ` (${(res.hired * price).toLocaleString('de-DE')} Gold)` : ''}${left ? ` – es fehlen noch ${left}` : ''}.`;
  }

  escort(uid: string, slot: number): string {
    const a = this.host.armada(), r = this.host.roster();
    if (!a || !r) return '';
    const res = setEscort(a, r, uid, slot);
    if (!res.ok) return res.why;
    this.sync();
    brassClick();
    this.host.persist();
    return slot < 0 ? 'Zurück ins Dock.' : `Begleiter-Platz ${slot + 1} besetzt.`;
  }

  /** Alle ablaufenden Verträge verlängern (Flaggschiff und Armada; Gold über die Crew, `CrewCommand.renewAll`) */
  renewAll(): string {
    const r = this.host.roster();
    if (!r) return '';
    if (!renewable(r)) return 'Keine Verträge zu verlängern.';
    const n = this.host.renewAll();
    if (typeof n === 'string') return n;
    this.host.persist();
    return `${n} Verträge verlängert.`;
  }

  // ---------- Expeditionen ----------

  routeInfo(uid: string) {
    const a = this.host.armada(), r = this.host.roster();
    const s = a ? shipOf(a, uid) : null;
    if (!s || !r) return [];
    return ROUTES.map((d) => ({ id: d.id, name: d.name, risk: d.risk, chance: expeditionChance(r, s, d.id), ms: expeditionDuration(r, s, d.id), xp: d.xp, desc: d.desc }));
  }

  send(uid: string, route: RouteId): string {
    const a = this.host.armada(), r = this.host.roster();
    if (!a || !r) return '';
    const res = startExpedition(a, r, uid, route, this.host.wallNow());
    if (!res.ok) return res.why;
    stampThud(0.3);
    this.sync();
    this.host.persist();
    const min = Math.round(res.exp.duration / 60000);
    return `${shipOf(a, uid)?.name} sticht in See: ${ROUTE_BY_ID[route].name}, etwa ${min} min.`;
  }

  cancel(uid: string): string {
    const a = this.host.armada();
    if (!a) return '';
    const res = cancelExpedition(a, uid);
    if (!res.ok) return res.why;
    this.host.persist();
    return `${shipOf(a, uid)?.name} kehrt unbeschadet zurück (ohne Beute).`;
  }

  collect(logUid: string): string {
    const a = this.host.armada(), r = this.host.roster();
    if (!a || !r) return '';
    const res = collectLog(a, r, logUid);
    if (!res.ok) return res.why;
    if (res.gold) this.host.addGold(res.gold);
    if (res.goods.length) this.host.addGoods(res.goods);
    const parts = res.gear.length ? this.host.grantGear?.(res.gear, 'tiefsee') ?? [] : [];
    // Schiff instandsetzen: der Schaden der Fahrt wird zum Werft-Tarif behoben (soweit das Gold reicht)
    const s = shipOf(a, res.log.ship);
    let fixed = '';
    if (s && s.hp < 0.999 && !isLocked(s)) {
      const c = repairCost(s, this.host.yardK());
      if (c > 0 && this.host.spendGold(c)) { repairShip(a, s.uid); fixed = ` ${s.name} instandgesetzt (${c.toLocaleString('de-DE')} Gold).`; }
    }
    this.unread = Math.max(0, this.unread - 1);
    stampThud(0.26);
    this.host.persist();
    return `Beute eingesammelt: ${res.gold.toLocaleString('de-DE')} Gold${res.trinkets.length ? `, ${res.trinkets.length} Schmuckstück${res.trinkets.length === 1 ? '' : 'e'}` : ''}${parts.length ? `, Ausrüstung: ${parts.join(', ')}` : ''}${res.ups ? ', Kapitän steigt auf' : ''}.${fixed}`;
  }

  finishAll(): number {
    const a = this.host.armada();
    if (!a) return 0;
    const n = finishAllExpeditions(a, this.host.wallNow());
    this.expT = 0;
    return n;
  }

  // ---------- Ansichten ----------

  card(s: ArmadaShip): ShipCard {
    const r = this.host.roster()!, now = this.host.wallNow();
    const cap = captainOf(r, s.uid);
    const exp = expeditionOf(this.host.armada()!, s.uid);
    const atSea = this.atSea().includes(s);
    return {
      uid: s.uid, name: s.name, cls: s.cls, clsName: CLASS_LABEL[s.cls], evo: s.evo, evoText: `${s.evo.hullTier}/${s.evo.sailTier}/${s.evo.cannonTier}`, hp: s.hp,
      status: s.status, statusLabel: STATUS_LABEL[s.status], slot: s.slot, locked: isLocked(s),
      captain: cap ? this.capView(cap) : null,
      crew: crewOf(r, s.uid).length, minCrew: minCrew(s.cls), power: shipPower(r, s), why: readyWhy(r, s),
      exp: exp ? { route: exp.route, name: ROUTE_BY_ID[exp.route].name, left: remainingOf(exp, now), total: exp.duration, chance: exp.chance } : null,
      repair: repairCost(s, this.host.yardK()), sell: sellValue(s), atSea,
    };
  }

  /** Das Flaggschiff als Karte (Posten statt Kapitän) */
  flagCard(): ShipCard | null {
    const f = this.host.flag(), a = this.host.armada(), r = this.host.roster();
    if (!f || !a || !r) return null;
    const lead = r.posts.slice(0, postsOf(f.tier)).map((u) => (u ? officerOf(r, u) : null)).find((o) => !!o) ?? null;
    const home = r.sailors.filter((x) => !x.ship).length;
    return {
      uid: 'flag', name: a.flagName || CLASS_LABEL[f.tier], cls: f.tier, clsName: CLASS_LABEL[f.tier], evo: f.evo, evoText: `${f.evo.hullTier}/${f.evo.sailTier}/${f.evo.cannonTier}`,
      hp: f.hull, status: 'flag', statusLabel: STATUS_LABEL.flag, slot: -1, locked: false, captain: lead ? this.capView(lead) : null,
      crew: Math.min(home, SAILOR_SLOTS[f.tier]), minCrew: SAILOR_SLOTS[f.tier], power: null, why: '', exp: null, repair: 0, sell: 0, atSea: true,
    };
  }

  private capView(o: Officer) {
    const d = officerDef(o.def);
    return { uid: o.uid, def: o.def, name: d?.name ?? 'Offizier', rarity: d?.rarity ?? 'gewoehnlich', level: o.level, stars: o.stars, wounded: isWounded(o, this.host.now()) || o.hp <= 0 };
  }

  cards(): ShipCard[] {
    const a = this.host.armada();
    return a && this.host.roster() ? a.ships.map((s) => this.card(s)) : [];
  }

  /** Offiziere, die ein Schiff führen könnten (frei oder auf einem anderen Schiff, das nicht auf Expedition ist) */
  captainChoices(uid: string) {
    const a = this.host.armada(), r = this.host.roster();
    if (!a || !r) return [];
    return r.officers.filter((o) => o.ship !== uid && !(o.ship && isLocked(shipOf(a, o.ship) ?? { status: 'dock' } as ArmadaShip))).map((o) => {
      const d = officerDef(o.def);
      return { uid: o.uid, def: o.def, name: d?.name ?? 'Offizier', rarity: d?.rarity ?? 'gewoehnlich', level: o.level, stars: o.stars, where: o.ship ? shipOf(a, o.ship)?.name ?? '' : r.posts.includes(o.uid) ? 'Flaggschiff' : 'Reserve', rank: RARITY_INFO[d?.rarity ?? 'gewoehnlich']?.coins ?? 0 };
    }).sort((x, y) => y.rank - x.rank || y.level - x.level);
  }

  harbor() {
    const a = this.host.armada();
    return { price: a ? nextPrice(a) : null, owned: a?.ships.length ?? 0, gold: this.host.gold(), wood: this.host.cargo('hartholz'), cards: this.cards(), flag: this.flagCard() };
  }

  logs(): Logbook[] { return this.host.armada()?.logs ?? []; }

  /** Formation und Haltung der Begleiter (Kartentisch, Flotten-Ring) */
  orders(): { formation: FleetFormation; stance: FleetStance } {
    const a = this.host.armada();
    return { formation: a?.formation ?? 'keil', stance: a?.stance ?? 'eskorte' };
  }

  /** Kleine Flotten-Plakette unter der Schiffstafel: je Begleiter Name, Rumpf, Platz; Formation, Haltung, Grenze 4 − N */
  plaque() {
    const a = this.host.armada(), nav = this.host.naval();
    if (!a) return null;
    const sea = this.atSea();
    if (!sea.length) return null;
    const live = nav?.fleetStatus() ?? [];
    return {
      ships: sea.map((s) => { const st = live.find((x) => x.id === s.uid); return { name: s.name, cls: s.cls, hull: st ? st.hp : s.hp, alive: st ? st.alive : true }; }),
      formation: a.formation, stance: a.stance, cap: this.cap(), players: this.playerShips(),
      signal: this.signal && this.host.now() - this.signal.at < SIGNAL_S ? this.signal.kind : null, logs: a.logs.length,
    };
  }

  // ---------- Admin ----------

  /** Test-Armada (6.0: vier Schiffe): Schaluppe 1/1/1, Fregatte 3/3/3, Leviathan 5/5/5 auf den Begleiter-Plätzen, Brigg 2/2/2 im Hafen für Expeditionen */
  testArmada(newOfficer: () => Officer | null): string {
    const a = this.host.armada(), r = this.host.roster(), f = this.host.flag();
    if (!a || !r || !f) return '';
    const plan: [number, 1 | 2 | 3 | 5, string][] = [[0, 1, 'Möwenschrei'], [3, 3, 'Eisenwind'], [6, 5, 'Tiefenzorn'], [1, 2, 'Nebelhorn']];
    let made = 0;
    // schon aufgestellt (derselbe Name und dieselbe Klasse): nur Fehlendes ergänzen, nie ein weiteres Schiff nachlegen
    for (const [cls, t, name] of plan) {
      if (a.ships.some((s) => s.name === name && s.cls === cls)) continue;
      if (a.ships.length >= 5) break;
      let nm = name;
      for (let k = 2; a.ships.some((s) => s.name === nm); k++) nm = `${name} ${k}`;
      const s: ArmadaShip = { uid: `f${(a.seq++).toString(36)}`, name: nm, cls, evo: { hullTier: t, sailTier: t, cannonTier: t }, hp: 1, status: 'dock', slot: -1 };
      a.ships.push(s);
      const free = r.officers.find((o) => !o.ship && !r.posts.includes(o.uid) && o.hp > 0) ?? newOfficer();
      if (free) assignCaptain(a, r, s.uid, free.uid);
      crewShip(a, r, f.tier, s.uid, 99);
      made++;
    }
    let slot = 0;
    for (const s of a.ships) if (slot < ESCORT_SLOTS && s.status === 'dock' && setEscort(a, r, s.uid, slot).ok) slot++;
    this.sync();
    this.host.persist();
    const out = a.ships.filter((s) => s.status === 'escort').length, seats = `${out} auf Begleiter-Plätzen`;
    if (!made) return plan.every(([cls, , name]) => a.ships.some((s) => s.name === name && s.cls === cls)) ? `Die Test-Armada steht schon: ${a.ships.length} Schiffe, ${seats}.` : '';
    return `${made === 1 ? '1 Schiff' : `${made} Schiffe`} in die Armada gestellt, ${seats}.`;
  }
}

