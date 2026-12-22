import { esc } from './dom';
import { CREW_ORDERS, type CrewOrder } from '../crew/crewData';
import { CREW_PRESETS, type CrewPreset } from '../crew/crewStations';
import type { StationView } from '../crew/crewCommand';
import { freeInfo, stationInfo, STATION_TITLE, type StationInfoCtx } from '../crew/stationInfo';
import { SEA_WEAR } from '../naval/seaWear';
import { fmtDist, fmtInt, fmtPct } from '../core/format';
import { clamp01, wrapAngle } from '../core/mathUtil';
import { FORMATIONS, STANCES } from '../fleet/fleetData';
import type { FleetFormation, FleetStance } from '../fleet/fleetTypes';
import { AMMO, AMMO_IDS, type AmmoId } from '../data/ships';

/** 5.0a-4: Daten der Crew-Leiste (Game.updateCrewHud) */
export interface CrewOrdersInfo { views: readonly StationView[]; free: number; hands: number; preset: CrewPreset | null; lock: number; keys: string[]; ctx: StationInfoCtx }
interface CrewBtnEls { id: CrewOrder; btn: HTMLButtonElement; kbd: HTMLElement; n: HTMLElement; off: HTMLElement; lk: HTMLElement | null; lkT: HTMLElement | null; bar: HTMLElement | null }
const SEA_LOCK_S = SEA_WEAR.lockS;
/** eigene Rollen-Zeichen der Crew-Leiste (Linien in der Messingfarbe, kein Bild, keine Schrift) */
const svgI = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const CREW_ICON: Record<CrewOrder, string> = {
  feuer: svgI('<path d="M3.5 13.5l10.5-5.2 2.1 4.1-10.6 5z"/><path d="M16.1 10.9l3.6-1.6"/><circle cx="8.2" cy="17.6" r="2.9"/><circle cx="8.2" cy="17.6" r=".7" fill="currentColor"/><path d="M20.6 6.6l.9-.9M20.9 9.6h1.3"/>'),
  schaden: svgI('<path d="M4.5 9.5l4.6-4.6 3.4 3.4-1.6 1.6"/><path d="M9.6 6.4l1.9-1.9"/><path d="M10.9 9.9l8.2 8.2-1.9 1.9-8.2-8.2"/><path d="M3 20.5h9" opacity=".75"/><path d="M5 18.4h5.4" opacity=".55"/>'),
  eimer: svgI('<path d="M5 9h14l-1.8 11H6.8z"/><path d="M6 9c.4-4.6 11.6-4.6 12 0"/><path d="M5.6 12.6h12.8" opacity=".6"/><path d="M5.9 16.3h12.2" opacity=".6"/><path d="M12 2.6c1.3 1.6 1.3 2.6 0 3.2-1.3-.6-1.3-1.6 0-3.2z" fill="currentColor" stroke="none"/>'),
  segel: svgI('<path d="M11.5 2.5v19"/><path d="M11.5 4c5.2 2.6 7 8.2 6 13.5h-6"/><path d="M11.5 6.2c-3.6 2.8-5 7.2-5.2 10.8h5.2"/><path d="M4.5 21.3h14.6"/><path d="M11.5 2.5l3.2 1.3-3.2 1.2" fill="currentColor"/>'),
  entern: svgI('<path d="M5.2 18.8l2.6-2.6"/><path d="M7.8 16.2c4.6-1.5 9.6-6.6 11.7-12.7-5.6 2.8-10.6 7.1-12.8 11.1"/><path d="M5.4 13.6l5 5"/><circle cx="4.4" cy="19.6" r="1.1"/>'),
};
const HOURGLASS = svgI('<path d="M7 3h10M7 21h10"/><path d="M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9"/><path d="M10 18.6h4l-2-2.4z" fill="currentColor" stroke="none"/>');
function el(tag: string, cls: string): HTMLElement { const e = document.createElement(tag); if (cls) e.className = cls; return e; }
function setText(e: HTMLElement | null | undefined, t: string) { if (e && e.textContent !== t) e.textContent = t; }

/** Die Zonen des HUD-Rasters (siehe css/hud.css): jede Anzeige gehört in genau eine Zone und stapelt sich dort */
export interface HudRegions {
  /** oben links: Kapitänstafel, Schiffstafel */
  tl: HTMLElement;
  /** oben Mitte: Kompassleiste, Sektor, Besatzungsbanner, Endboss-Leiste */
  tc: HTMLElement;
  /** oben rechts: Knöpfe, Minikarte, Auftrag */
  tr: HTMLElement;
  /** links Mitte: Belagerungstafel */
  ml: HTMLElement;
  /** unten links: Chat (seit 4.9.7b-Polish ohne Steuerkompass – Kurs, Wind und Fahrt stehen in der Schiffstafel) */
  bl: HTMLElement;
  /** unten Mitte: Kontextplakette, Befehle, Leisten */
  bc: HTMLElement;
  /** unten rechts */
  br: HTMLElement;
}

/** Was die Schiffstafel anzeigt (null blendet sie aus) */
export interface SeaView {
  /** Klassenname des Schiffs */
  name: string;
  /** Fahrstufe („Volle Fahrt“) */
  level: string;
  hull: number;
  sail: number;
  ammo: AmmoId;
  /** verbleibende Nachladezeit je Seite, 0 = bereit … 1 = gerade gefeuert */
  reloadL: number;
  reloadR: number;
  fire: boolean;
  /** Flickfortschritt 0 … 1, null = es wird nicht geflickt */
  repair: number | null;
  tip: string;
  /**
   * Kurs, Wind und Fahrt (seit 4.9.7b-Polish in der Schiffstafel, ersetzen den runden Steuerkompass): `heading` = Weltwinkel des Schiffs, `windRel` = Windrichtung
   * relativ zum Bug (die Pfeilspitze zeigt, wohin der Wind weht), `wind` = Stärke 0 … 1, `speed` = Fahrt in m/s
   */
  nav: { heading: number; windRel: number; wind: number; speed: number };
  /**
   * Meeresströmung (Phase 4.3C): Name, Bonus auf die Fahrt (0 … 0,35, nur in Strömungsrichtung) und Richtung der Strömung relativ zum Bug (rad, 0 = mit
   * dem Schiff); null = keine Strömung
   */
  flow?: { name: string; boost: number; rel: number } | null;
  /** Wetterzelle am Schiff (Gewitterfront, Nebelbank, Flaute) mit Stärke 0 … 1; null = keine */
  cell?: { label: string; icon: string; kind: string; k: number } | null;
}

/** Aussehen der Kontextplakette nach Art der Handlung (siehe `.hud-ctx[data-kind]`) */
const CTX_KINDS: [RegExp, string][] = [
  [/^Entern/, 'board'],
  [/^An Deck gehen/, 'low'],
  [/^Hafen/, 'harbor'],
  [/^(Anlegen|Ablegen|Anker|Ankern|Rückzug|An Bord|Zum Ufer|Leiter)/, 'dock'],
];
const ctxKind = (label: string) => CTX_KINDS.find(([re]) => re.test(label))?.[1] ?? 'plain';

const COIN = '<i class="coin" aria-hidden="true"></i>';
/** Wappen-Medaillon der Kapitänstafel: die Krone steht als Maske in hud.css (`.crest-ico`), Stufe und Rahmen sind reines CSS */
const CREST = '<i class="crest-ico"></i>';
/** Lünette der Minikarte: geschmiedeter Messing-/Eisenring mit Nieten und fester Kursmarke oben (reines SVG, nichts davon dreht sich) */
const BEZEL = '<svg class="mini-bezel" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><defs><linearGradient id="hudBzG" x1="0.1" y1="0.04" x2="0.9" y2="0.96"><stop offset="0" stop-color="#f1dba8"/><stop offset=".3" stop-color="#b38d4f"/><stop offset=".55" stop-color="#5a4527"/><stop offset=".78" stop-color="#c7a160"/><stop offset="1" stop-color="#6f562c"/></linearGradient></defs><circle class="bz-o" cx="50" cy="50" r="49.3"/><circle class="bz-ring" cx="50" cy="50" r="46" stroke="url(#hudBzG)"/><circle class="bz-hl" cx="50" cy="50" r="48.2"/><circle class="bz-in" cx="50" cy="50" r="43.4"/><circle class="bz-hair" cx="50" cy="50" r="42.9"/><path class="bz-lub" d="M46.2 6.8 53.8 6.8 50 14.4Z"/><circle class="bz-rivet" cx="50" cy="4" r="1.15"/><circle class="bz-rivet" cx="96" cy="50" r="1.15"/><circle class="bz-rivet" cx="82.5" cy="17.5" r="1.15"/><circle class="bz-rivet" cx="82.5" cy="82.5" r="1.15"/></svg>';
const CARDINALS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
const KNOTS_PER_MS = 1.944;

export class Hud {
  readonly root: HTMLElement;
  readonly regions: HudRegions;
  /** zuletzt geschriebene Werte – nur bei Änderung ins DOM schreiben (kein Layout-Zittern, keine unnötige Arbeit) */
  private last = new Map<HTMLElement, string>();
  // 5.0a-4: Crew-Leiste und Hinweis-Karte
  private crewEls: CrewBtnEls[] = [];
  private crewInfo: CrewOrdersInfo | null = null;
  private crewHover: CrewOrder | 'frei' | null = null;
  private crewTipAt: HTMLElement | null = null;
  private crewTip!: HTMLElement;
  private crewTipKey = '';
  private crewLabel!: HTMLElement;
  private crewFree!: HTMLElement;
  private crewLock!: HTMLElement;
  private crewLockT!: HTMLElement;
  private ordersLift: ResizeObserver | null = null;
  private liftAt = 0;
  private q = <T extends HTMLElement>(sel: string, from: ParentNode = this.root) => from.querySelector(sel) as T;

  // Kapitänstafel
  private nameEl!: HTMLElement; private subEl!: HTMLElement; private teamEl!: HTMLElement; private envEl!: HTMLElement; private fpsEl!: HTMLElement;
  private hpBar!: HTMLElement; private hpFill!: HTMLElement; private hpLag!: HTMLElement; private hpTxt!: HTMLElement;
  private stBar!: HTMLElement; private stFill!: HTMLElement; private stLag!: HTMLElement;
  private fjBar!: HTMLElement; private fjFill!: HTMLElement; private fjTxt!: HTMLElement;
  private xpFill!: HTMLElement;
  private goldEl!: HTMLElement; private provEl!: HTMLElement; private upkeepEl!: HTMLElement; private weaponsEl!: HTMLElement;
  // Schiffstafel
  private shipEl!: HTMLElement; private shipName!: HTMLElement; private shipSail!: HTMLElement;
  private hullBar!: HTMLElement; private sailBar!: HTMLElement; private repBar!: HTMLElement;
  private hullVal!: HTMLElement; private sailVal!: HTMLElement; private repVal!: HTMLElement;
  private shipFire!: HTMLElement; private shipTip!: HTMLElement;
  private shipFlow!: HTMLElement; private shipCell!: HTMLElement;
  private navEl!: HTMLElement; private navDeg!: HTMLElement; private navCard!: HTMLElement; private navArrow!: HTMLElement; private navPips!: HTMLElement; private navSpd!: HTMLElement;
  private lvEl!: HTMLElement;
  private gunL!: HTMLElement; private gunR!: HTMLElement; private ammoEl!: HTMLElement;
  // Rechts oben
  private mini!: HTMLCanvasElement; private questEl!: HTMLElement; private arrowEl!: HTMLElement; private badge!: HTMLElement;
  private questKey = '';
  // unten
  private ctxEl!: HTMLButtonElement; private fleetEl!: HTMLElement; private ordersEl!: HTMLElement; private itemBar!: HTMLElement; private skillbar!: HTMLElement;
  private ctxText = ''; private itemKey = ''; private skillKey = '';
  // Meldungen
  private hintEl!: HTMLElement; private toastEl!: HTMLElement; private toastTimer = 0; private hintTimer = 0;

  onFaji: () => void = () => {};
  onPause: () => void = () => {};
  onMap: () => void = () => {};
  /** 4.9.7b: Knopf „Optionen“ oben rechts */
  onOptions: () => void = () => {};
  onContext: (down: boolean) => void = () => {};
  /** Munition gewählt (Knöpfe der Schiffstafel) */
  onAmmo: (id: AmmoId) => void = () => {};
  /** Flottenbefehl (Knöpfe der Flottentafel, auch am Handy) */
  /** 5.0b: Haltung der Flotte per Klick auf die Flotten-Plakette */
  onFleetOrder: (o: FleetStance) => void = () => {};

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="hud-tl">
        <section class="hud-cap" aria-label="Kapitän">
          <div class="cap-crest">${CREST}<b class="cap-lv" title="Stufe"></b></div>
          <div class="cap-main">
            <header class="cap-head"><b class="cap-name"></b><span class="cap-sub"></span><i class="cap-team" hidden></i></header>
            <div class="cap-gauges">
              <div class="gauge fbar hp" title="Leben"><span class="trk"><i class="lag"></i><i class="fill"></i></span><em class="gv"></em></div>
              <div class="gauge fbar st" title="Ausdauer" hidden><span class="trk"><i class="lag"></i><i class="fill"></i></span></div>
              <div class="gauge fbar fj" title="Faji"><span class="trk"><i class="fill"></i></span><em class="gv"></em></div>
              <div class="gauge xp thin" title="Erfahrung"><i class="fill"></i></div>
            </div>
            <div class="cap-row"><span class="cap-gold" title="Gold">${COIN}<b></b></span><span class="cap-prov" title="Proviant"></span><span class="cap-env"></span></div>
            <div class="cap-weapons" title="Deine Klasse und Rolle (fest seit der Erschaffung) · Klassenbaum: Taste N"><span class="w0 on"></span><span class="w1"></span></div>
            <button type="button" class="cap-crew" hidden aria-label="Crew und Moral – Kartentisch öffnen"></button>
          </div>
        </section>
        <section class="hud-ship" aria-label="Schiff" hidden>
          <header class="ship-head"><b class="ship-name"></b><span class="ship-sail"></span></header>
          <div class="gline"><span>Rumpf</span><div class="gauge fbar hull"><span class="trk"><i class="fill"></i></span></div><b class="num"></b></div>
          <div class="gline"><span>Segel</span><div class="gauge fbar sail"><span class="trk"><i class="fill"></i></span></div><b class="num"></b></div>
          <div class="gline rep" hidden><span>Flicken</span><div class="gauge fbar rep"><span class="trk"><i class="fill"></i></span></div><b class="num"></b></div>
          <div class="ship-nav" hidden role="group" aria-label="Kurs, Wind und Fahrt">
            <span class="nav-hdg" title="Kurs"><b class="nav-deg">000°</b><em class="nav-card">N</em></span>
            <span class="nav-wind" title="Wind: der Pfeil zeigt, wohin er weht (oben = Fahrtrichtung), die Punkte seine Stärke"><svg class="nav-arrow" viewBox="0 0 12 16" aria-hidden="true" focusable="false"><path d="M6 .5 11.4 9H7.6v6.5H4.4V9H.6z"/></svg><span class="nav-pips" aria-hidden="true"><s></s><s></s><s></s><s></s><s></s></span></span>
            <span class="nav-spd" title="Fahrt in Knoten"><b>0</b><em>kn</em></span>
          </div>
          <div class="ship-flow" hidden><i class="flow-arrow">➤</i><span class="flow-name"></span><b class="flow-boost"></b></div>
          <div class="ship-cell" hidden></div>
          <div class="ship-fire" hidden>Feuer an Bord!</div>
          <div class="ship-guns">
            <div class="guns-row"><div class="gun l"><span>Backbord</span><div class="gauge"><i class="fill"></i></div></div><div class="gun r"><span>Steuerbord</span><div class="gauge"><i class="fill"></i></div></div></div>
            <div class="ammo" role="group" aria-label="Munition">${AMMO_IDS.map((id) => `<button type="button" data-ammo="${id}" style="--c:${AMMO[id].color}" title="${esc(AMMO[id].d)}"><i></i>${esc(AMMO[id].n)}</button>`).join('')}</div>
          </div>
          <div class="hud-tip aaa-surface aaa-slim orn" hidden></div>
        </section>
      </div>
      <div class="hud-tc"></div>
      <div class="hud-tr">
        <div class="hud-mapbox">
          <div class="hud-btns">
            <button class="icon-btn hud-map" aria-label="Weltkarte (M)" title="Weltkarte · M"><svg viewBox="0 0 24 24"><path d="M3 6.2 8.6 4l6.8 2.4L21 4.2v13.6L15.4 20l-6.8-2.4L3 19.8zM8.6 5.8v10.3l6.8 2.4V8.2z"/></svg></button>
            <button class="icon-btn hud-faji" aria-label="Klassenbaum (N)" title="Klassenbaum · N"><svg viewBox="0 0 24 24"><path d="M12 2l2.2 6.4L21 9l-5.2 4.3L17.6 20 12 16.3 6.4 20l1.8-6.7L3 9l6.8-.6z"/></svg><b class="badge" hidden>0</b></button>
            <button class="icon-btn hud-opts" aria-label="Optionen" title="Optionen"><svg viewBox="0 0 24 24"><path d="M10.6 2h2.8l.5 2.6 1.9.8 2.2-1.5 2 2-1.5 2.2.8 1.9 2.7.5v2.8l-2.7.5-.8 1.9 1.5 2.2-2 2-2.2-1.5-1.9.8-.5 2.8h-2.8l-.5-2.8-1.9-.8-2.2 1.5-2-2 1.5-2.2-.8-1.9L2 13.4v-2.8l2.6-.5.8-1.9-1.5-2.2 2-2 2.2 1.5 1.9-.8zM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z"/></svg></button>
            <button class="icon-btn hud-pause" aria-label="Pause (Esc)" title="Pause · Esc"><svg viewBox="0 0 24 24"><rect x="6.5" y="5" width="3.6" height="14"/><rect x="13.9" y="5" width="3.6" height="14"/></svg></button>
          </div>
          <button class="hud-mini" aria-label="Weltkarte öffnen">${BEZEL}<canvas></canvas></button>
        </div>
        <div class="hud-quest" hidden><i class="q-mark" aria-hidden="true"></i><div class="q-body"><b class="q-title"></b><span class="q-step"></span><i class="q-bar" hidden><s></s></i><em class="q-hint">L · Auftragsbuch</em></div><div class="q-nav"><i class="q-arrow" aria-hidden="true"></i><b class="q-dist"></b></div></div>
      </div>
      <div class="hud-ml"></div>
      <div class="hud-bl"></div>
      <div class="hud-bc">
        <button class="hud-ctx" hidden></button>
        <div class="hud-fleet panel" role="group" aria-label="Flottenbefehle" hidden></div>
        <div class="itembar panel" hidden></div>
        <div class="skillbar" hidden></div>
      </div>
      <div class="hud-br"><div class="hud-orders" role="group" aria-label="Crew-Befehle" data-dock="right" hidden></div><div class="cap-fps" hidden></div></div>`;
    parent.appendChild(this.root);
    this.regions = {
      tl: this.q('.hud-tl'), tc: this.q('.hud-tc'), tr: this.q('.hud-tr'), ml: this.q('.hud-ml'),
      bl: this.q('.hud-bl'), bc: this.q('.hud-bc'), br: this.q('.hud-br'),
    };

    this.nameEl = this.q('.cap-name'); this.subEl = this.q('.cap-sub'); this.teamEl = this.q('.cap-team'); this.envEl = this.q('.cap-env'); this.fpsEl = this.q('.cap-fps');
    this.hpBar = this.q('.gauge.hp'); this.hpFill = this.q('.fill', this.hpBar); this.hpLag = this.q('.lag', this.hpBar); this.hpTxt = this.q('.gv', this.hpBar);
    this.stBar = this.q('.gauge.st'); this.stFill = this.q('.fill', this.stBar); this.stLag = this.q('.lag', this.stBar);
    this.fjBar = this.q('.gauge.fj'); this.fjFill = this.q('.fill', this.fjBar); this.fjTxt = this.q('.gv', this.fjBar);
    this.xpFill = this.q('.gauge.xp .fill');
    this.goldEl = this.q('.cap-gold b'); this.provEl = this.q('.cap-prov'); this.upkeepEl = this.q('.cap-crew'); this.weaponsEl = this.q('.cap-weapons');

    this.shipEl = this.q('.hud-ship'); this.shipName = this.q('.ship-name'); this.shipSail = this.q('.ship-sail');
    const [hull, sail, rep] = Array.from(this.shipEl.querySelectorAll<HTMLElement>('.gline'));
    this.hullBar = this.q('.fill', hull); this.hullVal = this.q('b', hull);
    this.sailBar = this.q('.fill', sail); this.sailVal = this.q('b', sail);
    this.repBar = this.q('.fill', rep); this.repVal = this.q('b', rep);
    this.shipFire = this.q('.ship-fire'); this.shipTip = this.q('.hud-tip');
    this.shipFlow = this.q('.ship-flow'); this.shipCell = this.q('.ship-cell');
    this.navEl = this.q('.ship-nav'); this.navDeg = this.q('.nav-deg'); this.navCard = this.q('.nav-card'); this.navArrow = this.q('.nav-arrow'); this.navPips = this.q('.nav-pips'); this.navSpd = this.q('.nav-spd b');
    this.lvEl = this.q('.cap-lv');
    this.gunL = this.q('.gun.l'); this.gunR = this.q('.gun.r'); this.ammoEl = this.q('.ammo');

    this.mini = this.q('.hud-mini canvas'); this.questEl = this.q('.hud-quest'); this.arrowEl = this.q('.q-arrow'); this.badge = this.q('.badge');
    this.ctxEl = this.q('.hud-ctx'); this.fleetEl = this.q('.hud-fleet'); this.ordersEl = this.q('.hud-orders'); this.itemBar = this.q('.itembar'); this.skillbar = this.q('.skillbar');

    this.q('.hud-pause').addEventListener('click', () => this.onPause());
    this.q('.hud-faji').addEventListener('click', () => this.onFaji());
    this.q('.hud-mini').addEventListener('click', () => this.onMap());
    this.q('.hud-map').addEventListener('click', () => this.onMap());
    this.q('.hud-opts').addEventListener('click', () => this.onOptions());
    // Erklärung zu Segel-%: am PC beim Überfahren, am Handy per Antippen
    this.shipEl.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') this.shipTip.hidden = false; });
    this.shipEl.addEventListener('pointerleave', () => { this.shipTip.hidden = true; });
    this.shipEl.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.ammo')) return;
      this.shipTip.hidden = !this.shipTip.hidden;
    });
    this.ammoEl.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-ammo]');
      if (b) this.onAmmo(b.dataset.ammo as AmmoId);
    });
    this.fleetEl.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-o]');
      if (b) this.onFleetOrder(b.dataset.o as FleetStance);
    });
    // 5.0a: Crew-Widget öffnet den Kartentisch; 5.0a-2: Stationsleiste F1 – F5 – Links +1, Doppelklick „Alle Mann“ (der zweite Klick zählt nicht
    // noch einmal +1), Rechts −1 (ohne Browser-Menü und ohne das Spieler-Menü der Welt)
    this.upkeepEl.addEventListener('click', () => this.onCrewOpen());
    this.ordersEl.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-order]');
      if (b) this.onCrewStation(b.dataset.order as CrewOrder, e.detail >= 2 ? 'all' : 'add');
    });
    this.ordersEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-order]');
      if (b) this.onCrewStation(b.dataset.order as CrewOrder, 'remove');
    });
    this.ctxEl.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onContext(true); });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) this.ctxEl.addEventListener(t, () => this.onContext(false));

    // Meldungen stehen in einer eigenen Spalte, auch sichtbar, wenn das HUD selbst verborgen ist (z. B. Fehler im Menü)
    const notice = document.createElement('div');
    notice.className = 'hud-notice';
    notice.innerHTML = '<div class="hud-hint" hidden></div><div class="hud-toast aaa-surface aaa-slim" role="status" aria-live="polite"></div>';
    parent.appendChild(notice);
    this.hintEl = this.q('.hud-hint', notice);
    this.toastEl = this.q('.hud-toast', notice);
    this.notice = notice;
    // Meldungen stehen immer unter dem Stapel der oberen Mitte (Kompass, Sektor, Boss), nie darüber
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.placeNotice()).observe(this.regions.tc);
  }

  private notice!: HTMLElement;

  private placeNotice() {
    if (this.root.hidden) { this.notice.style.top = ''; return; }
    const r = this.regions.tc.getBoundingClientRect();
    this.notice.style.top = `${Math.round(Math.max(r.bottom + 10, innerHeight * 0.12))}px`;
  }

  // ---------- Hilfen: nur bei Änderung ins DOM schreiben ----------

  /** Balken über die Grafikkarte skalieren (transform) statt die Breite zu ändern (Layout bei jedem Bild) */
  private bar(el: HTMLElement, frac: number) {
    const v = `scaleX(${clamp01(frac).toFixed(3)})`;
    if (this.last.get(el) !== v) { this.last.set(el, v); el.style.transform = v; }
  }

  private text(el: HTMLElement, t: string) {
    if (this.last.get(el) !== t) { this.last.set(el, t); el.textContent = t; }
  }

  private put(el: HTMLElement, prop: string, v: string) {
    if (this.last.get(el) === prop + v) return;
    this.last.set(el, prop + v);
    el.style.setProperty(prop, v);
  }

  setVisible(v: boolean) {
    this.root.hidden = !v;
    this.placeNotice();
    if (!v) { this.hintEl.hidden = true; this.ctxEl.hidden = true; this.ctxText = ''; this.skillbar.hidden = true; }
  }

  setPlayer(name: string, sub: string) {
    this.nameEl.textContent = name;
    // Die Stufe steht im Wappen-Medaillon; der Untertitel behält Macht und Rang (und das Kronen-Zeichen)
    const m = /\s*·\s*Stufe\s+(\d+)/.exec(sub);
    this.lvEl.textContent = m ? m[1] : '';
    this.subEl.textContent = m ? sub.replace(m[0], '') : sub;
  }

  /** 4.7E: Plakette des Teams (einmalig geschworen) unter dem Namen; null = noch kein Team */
  setTeam(name: string | null, color = '') {
    const text = name ? `Team ${name}` : '';
    if (this.teamEl.textContent === text && this.teamEl.hidden === !name) return;
    this.teamEl.textContent = text;
    this.teamEl.hidden = !name;
    this.teamEl.style.setProperty('--c', color || 'var(--target-friendly)');
  }

  /** Kontextplakette (z. B. „An Land gehen“). key = Tastenname für die Tastenkappe */
  /** 4.9.8c-3: Fortschritt einer gehaltenen Arbeit (0 … 1) als Ring um die Taste der Plakette; null = ohne Ring */
  setContextProgress(p: number | null) {
    const on = p !== null;
    if (this.ctxProg !== on) { this.ctxProg = on; this.ctxEl.classList.toggle('prog', on); }
    if (on) this.put(this.ctxEl, '--ctx-p', Math.max(0, Math.min(1, p)).toFixed(3));
  }
  private ctxProg = false;

  setContext(label: string | null, key: string | null) {
    const text = label ? `${esc(label)}${key ? ` <kbd>${esc(key)}</kbd>` : ''}` : '';
    if (this.ctxText === text) return;
    this.ctxText = text;
    this.ctxEl.hidden = !label || this.root.hidden;
    this.ctxEl.innerHTML = text;
    this.ctxEl.dataset.kind = label ? ctxKind(label) : '';
  }

  /** 5.0a: Kartentisch öffnen (Klick auf das Crew-Widget) */
  onCrewOpen: () => void = () => {};
  /** 5.0a-2: Station +1 / −1 / alle (Klick auf die Stationsleiste) */
  onCrewStation: (st: CrewOrder, action: 'add' | 'remove' | 'all') => void = () => {};

  /**
   * 5.0a: Crew- und Moral-Widget (ersetzt die Zeile „Unterhalt X/Tag“): Offiziere und Matrosen an Bord, Verwundete, Moral in fünf Stufen.
   * null blendet es aus.
   */
  setCrew(v: { officers: number; posts: number; sailors: number; slots: number; players?: number; wounded: number; morale: number; moraleLabel: string; alert: string } | null) {
    const key = v ? `${v.officers}|${v.posts}|${v.sailors}|${v.slots}|${v.players ?? 1}|${v.wounded}|${v.morale}|${v.moraleLabel}|${v.alert}` : '';
    if (this.last.get(this.upkeepEl) === key) return;
    this.last.set(this.upkeepEl, key);
    if (!v) { this.upkeepEl.hidden = true; return; }
    this.upkeepEl.hidden = false;
    this.upkeepEl.dataset.morale = String(v.morale);
    this.upkeepEl.dataset.alert = v.alert ? '1' : '0';
    const pips = [0, 1, 2, 3, 4].map((i) => `<s class="${i <= v.morale ? 'on' : ''}"></s>`).join('');
    const pl = v.players ?? 1;
    this.upkeepEl.title = `${pl > 1 ? `${pl} Spieler an Bord · ` : ''}Offiziere ${v.officers}/${v.posts} · Matrosen ${v.sailors}/${v.slots}${v.wounded ? ` · ${v.wounded} verwundet` : ''} · Moral ${v.moraleLabel}${v.alert ? ` · ${v.alert}` : ''} – Kartentisch öffnen`;
    this.upkeepEl.innerHTML = `<i class="cc-seal" aria-hidden="true">⚓</i><span class="cc-num"><b>${v.officers}</b>/${v.posts}<em>Offz.</em></span><span class="cc-num"><b>${v.sailors}</b>/${v.slots}<em>Matr.</em></span>${pl > 1 ? `<span class="cc-num cc-pl"><b>${pl}</b><em>Spieler</em></span>` : ''}${v.wounded ? `<span class="cc-wnd">✚${v.wounded}</span>` : ''}<span class="cc-mor"><em>${esc(v.moraleLabel)}</em><span class="cc-pips">${pips}</span></span>${v.alert ? `<b class="cc-alert">${esc(v.alert)}</b>` : ''}`;
  }

  /**
   * 5.0a-2: Stationsleiste F1 – F5 `[F1 Kanonen · 3]`: Matrosen je Station, Goldmarke für den zuständigen Offizier, Hinweis mit den Prozenten,
   * Freiwache, Voreinstellung und die 15-s-Gefechtssperre der Feld-Reparatur; null blendet sie aus
   */
  /** 5.0a-3: senkrechte Crew-Leiste unten rechts (Standard) oder unten links über dem Chat; nie in der Mitte und nie neben der Schiffstafel */
  setCrewDock(side: 'right' | 'left') {
    const host = side === 'left' ? this.regions.bl : this.regions.br;
    if (this.ordersEl.parentElement !== host) host.prepend(this.ordersEl);
    this.ordersEl.dataset.dock = side;
    // 5.0a-4: die Leiste liegt fest 16 px über dem Rand (aus dem Raster genommen); links hebt sie sich über den Inhalt der Zone (Chat)
    if (side === 'left' && !this.ordersLift && typeof ResizeObserver !== 'undefined') {
      this.ordersLift = new ResizeObserver(() => this.liftOrders());
      this.ordersLift.observe(this.regions.bl);
    }
    this.liftOrders();
  }

  /** Abstand der linken Leiste vom unteren Rand: über der höchsten sichtbaren Kante der linken unteren Zone (ohne die Leiste selbst) */
  private liftOrders() {
    const bar = this.ordersEl;
    if (bar.dataset.dock !== 'left') { bar.style.removeProperty('--orders-lift'); return; }
    const zone = this.regions.bl, zr = zone.getBoundingClientRect();
    let top = zr.bottom;
    for (const c of Array.from(zone.children) as HTMLElement[]) {
      if (c === bar || c.hidden || !c.offsetHeight) continue;
      top = Math.min(top, c.getBoundingClientRect().top);
    }
    const lift = Math.round(16 + Math.max(0, zr.bottom - top));
    const v = `${lift}px`;
    if (bar.style.getPropertyValue('--orders-lift') !== v) bar.style.setProperty('--orders-lift', v);
  }

  setCrewOrders(info: CrewOrdersInfo | null) {
    const hide = !info || this.root.hidden;
    if (this.ordersEl.hidden !== hide) this.ordersEl.hidden = hide;
    this.crewInfo = info;
    if (!info) { this.hideCrewTip(); return; }
    // 5.0a-4: Gerüst einmal bauen, danach nur Werte nachführen (kein innerHTML je Sekunde mehr: das riss die Hinweise weg)
    if (!this.crewEls.length) this.buildCrewBar();
    const lock = Math.ceil(Math.max(0, info.lock));
    info.views.forEach((v, i) => {
      const el = this.crewEls[i];
      if (!el) return;
      const full = v.n >= v.opt && v.opt > 0;
      el.btn.classList.toggle('on', v.n > 0);
      el.btn.classList.toggle('full', full);
      el.btn.setAttribute('aria-pressed', String(v.n > 0));
      setText(el.kbd, info.keys[i] ?? '');
      setText(el.n, String(v.n));
      const offOn = !!v.officer;
      if (el.off.hidden === offOn) el.off.hidden = !offOn;
      if (offOn) el.off.setAttribute('aria-label', `Offizier ${v.officer}`);
      if (el.lk) {
        // Kampfsperre der Feld-Reparatur an F2 und F4: Sanduhr mit Sekunden und glühender Restzeit-Leiste
        const show = lock > 0;
        el.btn.classList.toggle('locked', show);
        if (el.lk.hidden === show) el.lk.hidden = !show;
        if (show) setText(el.lkT!, `${lock}s`);
        el.bar!.style.transform = `scaleX(${show ? Math.min(1, info.lock / SEA_LOCK_S).toFixed(3) : '0'})`;
      }
    });
    const preset = info.preset ? CREW_PRESETS.find((p) => p.id === info.preset)?.label ?? '' : 'Eigene Wahl';
    setText(this.crewLabel, `Crew · ${preset}`);
    setText(this.crewFree, String(info.free));
    if (this.crewLock.hidden === lock > 0) this.crewLock.hidden = !(lock > 0);
    if (lock > 0) setText(this.crewLockT, `Feld-Rep. ruht: ${lock}s`);
    if (this.crewHover) this.paintCrewTip();
    // links über dem Chat: die Höhe der Zone ändert sich mit dem Chat (Auf-/Zuklappen) – zweimal je Sekunde nachmessen
    if (this.ordersEl.dataset.dock === 'left') {
      const t = performance.now();
      if (t >= this.liftAt) { this.liftAt = t + 500; this.liftOrders(); }
    }
  }

  /** 5.0a-4: Messing-Leiste F1 – F5 mit eigenen Rollen-Zeichen, Offiziers-Medaillon, Freiwache-Fuß und Sperr-Anzeige (einmal gebaut) */
  private buildCrewBar() {
    const bar = this.ordersEl;
    bar.textContent = '';
    this.crewLabel = el('span', 'cmd-label');
    bar.append(this.crewLabel);
    this.crewEls = CREW_ORDERS.map((o) => {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'cmd st'; btn.dataset.order = o.id;
      btn.setAttribute('aria-label', `${STATION_TITLE[o.id].title}: ${STATION_TITLE[o.id].task}`);
      const kbd = el('kbd', '');
      const ico = el('i', 'st-ico'); ico.innerHTML = CREW_ICON[o.id];
      const name = el('span', 'st-name'); name.textContent = o.short;
      const n = el('b', 'st-n');
      const off = el('i', 'st-off'); off.hidden = true;
      btn.append(kbd, ico, name, n, off);
      let lk: HTMLElement | null = null, lkT: HTMLElement | null = null, barEl: HTMLElement | null = null;
      if (o.id === 'schaden' || o.id === 'segel') {
        lk = el('i', 'st-lk'); lk.hidden = true; lk.innerHTML = HOURGLASS;
        lkT = el('span', ''); lk.append(lkT);
        barEl = el('i', 'st-bar');
        btn.append(lk, barEl);
      }
      bar.append(btn);
      return { id: o.id, btn, kbd, n, off, lk, lkT, bar: barEl };
    });
    const free = el('span', 'st-free'); free.dataset.free = '1';
    free.append('Frei ');
    this.crewFree = el('b', '');
    free.append(this.crewFree);
    this.crewLock = el('span', 'st-lock'); this.crewLock.hidden = true;
    this.crewLock.innerHTML = HOURGLASS;
    this.crewLockT = el('span', '');
    this.crewLock.append(this.crewLockT);
    bar.append(free, this.crewLock);
    // sofortige Hinweis-Karte (ohne Verzögerung, nach innen, nie abgeschnitten); Touch zeigt keine Karte
    bar.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch') return;
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-order],[data-free]');
      const id = t ? (t.dataset.order as CrewOrder | undefined) ?? 'frei' : null;
      if (id && id !== this.crewHover) { this.crewHover = id; this.crewTipAt = t; this.paintCrewTip(); }
    });
    bar.addEventListener('pointerout', (e) => {
      const to = e.relatedTarget as Node | null;
      if (this.crewTipAt && to && this.crewTipAt.contains(to)) return;
      const next = to instanceof HTMLElement ? to.closest<HTMLElement>('[data-order],[data-free]') : null;
      if (!next || !bar.contains(next)) this.hideCrewTip();
    });
  }

  private hideCrewTip() {
    this.crewHover = null; this.crewTipAt = null; this.crewTipKey = '';
    if (this.crewTip && !this.crewTip.hidden) this.crewTip.hidden = true;
  }

  /** Hinweis-Karte füllen (nur bei Änderung) und neben dem Knopf zur Bildmitte hin ausrichten */
  private paintCrewTip() {
    const info = this.crewInfo, id = this.crewHover, at = this.crewTipAt;
    if (!info || !id || !at || this.ordersEl.hidden) { this.hideCrewTip(); return; }
    if (!this.crewTip) {
      this.crewTip = el('div', 'crew-tip');
      this.crewTip.setAttribute('role', 'tooltip');
      this.crewTip.hidden = true;
      this.root.append(this.crewTip);
    }
    const c = info.ctx;
    const v = id === 'frei' ? null : info.views.find((x) => x.id === id);
    const card = v ? stationInfo(v.id, v.n, v.opt, v.offLine, c) : freeInfo(info.free, info.hands);
    const key = `${id}|${card.bonus}|${card.officer}|${card.next}|${card.status}`;
    const tip = this.crewTip;
    if (key !== this.crewTipKey) {
      this.crewTipKey = key;
      tip.innerHTML = `<b class="ct-t">${v ? `<i class="ct-ico">${CREW_ICON[v.id]}</i>` : ''}${esc(card.title)}</b><span class="ct-task">— ${esc(card.task)}</span>`
        + `<span class="ct-bonus">${esc(card.bonus)}</span>`
        + (card.officer ? `<span class="ct-off"><i class="ct-medal"></i>${esc(card.officer)}</span>` : (v ? '<span class="ct-off none">Kein zuständiger Offizier an Bord</span>' : ''))
        + `<span class="ct-next">${esc(card.next)}</span>`
        + `<span class="ct-st${card.warn ? ' warn' : ''}">${esc(card.status)}</span>`
        + `<span class="ct-keys">${esc(card.controls)}</span>`;
    }
    tip.dataset.dock = this.ordersEl.dataset.dock ?? 'right';
    if (tip.hidden) tip.hidden = false;
    const r = at.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, W = window.innerWidth, H = window.innerHeight, gap = 10;
    const right = (this.ordersEl.dataset.dock ?? 'right') !== 'left';
    let x = right ? r.left - w - gap : r.right + gap;
    if (x < 8 || x + w > W - 8) x = right ? Math.max(8, r.right + gap > W - w - 8 ? 8 : r.right + gap) : Math.min(W - w - 8, r.left - w - gap);
    x = Math.max(8, Math.min(W - w - 8, x));
    const y = Math.max(8, Math.min(H - h - 8, r.top + r.height / 2 - h / 2));
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  /**
   * 5.0b: Flotten-Plakette unter der Schiffstafel – je Begleiter Name mit Klassen-Silhouette und Rumpfbalken, Formation, Haltung (vier Messing-Knöpfe,
   * Befehle sonst über das Flottenrad G) und die Begleiter-Grenze 4 − N. null blendet sie aus.
   */
  setFleet(info: { ships: { name: string; cls: number; hull: number; alive: boolean }[]; formation: FleetFormation; stance: FleetStance; cap: number; players: number; signal?: string | null; logs?: number } | null) {
    const key = info ? `${info.formation}|${info.stance}|${info.cap}|${info.players}|${info.signal ?? ''}|${info.logs ?? 0}|${info.ships.map((s) => `${s.name}:${Math.round(s.hull * 20)}:${s.alive}`).join(';')}` : '';
    if (this.last.get(this.fleetEl) === key) return;
    this.last.set(this.fleetEl, key);
    this.fleetEl.hidden = !info || this.root.hidden;
    if (!info) return;
    const ships = info.ships.map((s) => `<i class="fs${s.alive ? '' : ' dead'}${s.hull < 0.3 ? ' low' : ''}" title="${esc(s.name)} · ${Math.round(s.hull * 100)} %"><em class="fs-hull c${s.cls}"></em><span class="fs-n">${esc(s.name)}</span><b style="--f:${Math.max(0, Math.min(1, s.hull)).toFixed(2)}"></b></i>`).join('');
    const form = FORMATIONS.find((x) => x.id === info.formation)?.label ?? '';
    // 5.0b: Signalflagge des letzten Befehls (weht einige Sekunden), Logbücher wartender Expeditionen
    const flag = info.signal ? `<i class="fleet-flag k-${info.signal}" aria-label="Signal: ${esc(info.signal === 'formation' ? form : STANCES.find((o) => o.id === info.signal)?.label ?? '')}"></i>` : '';
    const logs = info.logs ? `<em class="fleet-logs" title="Logbücher am Kartentisch">${info.logs} ${info.logs === 1 ? 'Logbuch' : 'Logbücher'}</em>` : '';
    this.fleetEl.innerHTML = `<span class="cmd-label">${flag}Armada <small>${esc(form)} · ${info.ships.length}/${info.cap} (4 − ${info.players})</small>${logs}</span><span class="fleet-ships">${ships}</span><span class="fleet-st">${STANCES.map((o) => `<button type="button" class="cmd${info.stance === o.id ? ' on' : ''}" data-o="${o.id}" aria-pressed="${info.stance === o.id}" title="${esc(o.label)} (Flottenrad: G halten)">${esc(o.short)}</button>`).join('')}</span>`;
  }

  /** Schiffstafel; null blendet sie aus */
  setSea(v: SeaView | null) {
    if (this.shipEl.hidden !== !v) this.shipEl.hidden = !v;
    if (!v) return;
    this.text(this.shipName, v.name);
    this.text(this.shipSail, v.level);
    for (const [bar, val, f, low] of [[this.hullBar, this.hullVal, v.hull, v.hull < 0.25], [this.sailBar, this.sailVal, v.sail, v.sail < 0.3]] as const) {
      this.bar(bar, f);
      this.text(val, fmtPct(f));
      bar.closest('.gauge')!.classList.toggle('low', low);
    }
    const rep = this.repBar.closest<HTMLElement>('.gline')!;
    const repairing = v.repair !== null;
    if (rep.hidden === repairing) rep.hidden = !repairing;
    if (repairing) { this.bar(this.repBar, v.repair!); this.text(this.repVal, fmtPct(v.repair!)); }
    if (this.shipFire.hidden === v.fire) this.shipFire.hidden = !v.fire;
    // Kurs (Grad und Himmelsrichtung), Wind (Pfeil relativ zum Bug, fünf Stärke-Punkte) und Fahrt in Knoten: ersetzen den früheren Steuerkompass.
    // Osten liegt in dieser Welt bei −x: der Kompasswinkel ist der negative Weltwinkel.
    if (this.navEl.hidden) this.navEl.hidden = false;
    const deg = (((-v.nav.heading * 180) / Math.PI) % 360 + 360) % 360;
    this.text(this.navDeg, `${String(Math.round(deg) % 360).padStart(3, '0')}°`);
    this.text(this.navCard, CARDINALS[Math.round(deg / 45) % 8]);
    this.put(this.navArrow, 'transform', `rotate(${(-wrapAngle(v.nav.windRel)).toFixed(2)}rad)`);
    const pips = String(Math.max(0, Math.min(5, Math.round(v.nav.wind * 5))));
    if (this.navPips.dataset.n !== pips) this.navPips.dataset.n = pips;
    this.text(this.navSpd, String(Math.round(Math.abs(v.nav.speed) * KNOTS_PER_MS)));
    // Strömungs-Anzeige: Pfeil zeigt die Fließrichtung relativ zum Bug (oben = mit dem Schiff), Bonus leuchtet, solange er wirkt
    const fl = v.flow ?? null;
    if (this.shipFlow.hidden !== !fl) this.shipFlow.hidden = !fl;
    if (fl) {
      this.text(this.q('.flow-name', this.shipFlow), fl.name);
      this.text(this.q('.flow-boost', this.shipFlow), fl.boost > 0.01 ? `+${Math.round(fl.boost * 100)} %` : 'quer');
      this.put(this.q('.flow-arrow', this.shipFlow), '--r', `${(-fl.rel - Math.PI / 2).toFixed(2)}rad`);
      this.shipFlow.classList.toggle('on', fl.boost > 0.01);
    }
    const ce = v.cell ?? null;
    if (this.shipCell.hidden !== !ce) this.shipCell.hidden = !ce;
    if (ce) {
      this.text(this.shipCell, `${ce.icon} ${ce.label}${ce.k < 0.6 ? ' (Rand)' : ''}`);
      if (this.shipCell.dataset.kind !== ce.kind) this.shipCell.dataset.kind = ce.kind;
    }
    if (!this.shipTip.hidden) this.text(this.shipTip, v.tip);
    // Geschützdeck: Fortschritt des Nachladens (voll = bereit) und gewählte Munition
    for (const [gun, rem] of [[this.gunL, v.reloadL], [this.gunR, v.reloadR]] as const) {
      this.bar(this.q('.fill', gun), 1 - rem);
      gun.classList.toggle('ready', rem <= 0.001);
    }
    this.ammoEl.querySelectorAll<HTMLElement>('button').forEach((b) => {
      const on = b.dataset.ammo === v.ammo;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  /** Stil-Zeile (4.6A): aktueller Kampfstil und der nächste beim Wechsel; `active` hebt den ersten oder zweiten Eintrag hervor */
  setWeapons(a: string, b: string, active: 0 | 1) {
    const w0 = this.q('.w0', this.weaponsEl), w1 = this.q('.w1', this.weaponsEl);
    this.text(w0, a); this.text(w1, b);
    w0.classList.toggle('on', active === 0); w1.classList.toggle('on', active === 1);
  }

  setFaji(frac: number, sp: number, now?: number, max?: number) {
    this.bar(this.fjFill, frac);
    if (now !== undefined && max !== undefined) this.text(this.fjTxt, `${Math.round(now)} / ${Math.round(max)}`);
    if (this.badge.hidden !== sp <= 0) this.badge.hidden = sp <= 0;
    if (sp > 0) this.text(this.badge, String(sp));
  }

  /** Schnellleiste für Güter (Tasten 1–4): Symbol, Menge, Abklingzeit als Kreisausschnitt, laufende Stärkung als Rand. */
  setItemBar(show: boolean, views: { id: string | null; icon: string; name: string; color: string; count: number; cdFrac: number; ready: boolean; active: number }[], keys: string[]) {
    const bar = this.itemBar;
    bar.hidden = !show || this.root.hidden;
    if (bar.hidden) return;
    const key = views.map((v) => `${v.id}${v.count}`).join('|') + keys.join();
    if (key !== this.itemKey) {
      this.itemKey = key;
      bar.innerHTML = views.map((v, i) => `<div class="ib${v.id ? '' : ' empty'}" style="--c:${v.color}" title="${esc(v.name)}"><kbd>${esc(keys[i] ?? '')}</kbd><span class="ic">${v.icon}</span>${v.id ? `<b class="cnt">${v.count}</b>` : ''}</div>`).join('');
    }
    views.forEach((v, i) => {
      const el = bar.children[i] as HTMLElement | undefined;
      if (!el) return;
      this.put(el, '--p', v.cdFrac.toFixed(3));
      this.put(el, '--a', v.active.toFixed(3));
      el.classList.toggle('ready', v.ready);
      el.classList.toggle('none', !!v.id && v.count <= 0);
      el.classList.toggle('buff', v.active > 0);
    });
  }

  /** Fähigkeitsleiste unten (nur ohne Touch) */
  setSkillBar(show: boolean, views: { name: string; short: string; color: string; cdFrac: number; ready: boolean; id: string | null; sea: boolean }[], keys: string[], atSea = false) {
    this.skillbar.hidden = !show || this.root.hidden;
    if (this.skillbar.hidden) return;
    const key = views.map((v) => v.id + v.name).join('|') + keys.join();
    if (key !== this.skillKey) {
      this.skillKey = key;
      this.skillbar.innerHTML = views.map((v, i) => `<div class="sb${v.id ? '' : ' empty'}" style="--c:${v.color}" title="${esc(v.name)}"><kbd>${esc(keys[i] ?? '')}</kbd><span>${esc(v.short)}</span></div>`).join('');
    }
    views.forEach((v, i) => {
      const el = this.skillbar.children[i] as HTMLElement | undefined;
      if (!el) return;
      this.put(el, '--p', v.cdFrac.toFixed(3));
      el.classList.toggle('ready', v.ready && (!atSea || v.sea));
      el.classList.toggle('dim', atSea && !!v.id && !v.sea);
    });
  }

  /** Ausdauerbalken (zu Fuß; null blendet ihn aus). Der helle Nachlauf folgt verzögert (CSS), bei zu wenig Ausdauer blinkt er rot. */
  setStamina(frac: number | null, flash = false) {
    const hide = frac === null;
    if (this.stBar.hidden !== hide) this.stBar.hidden = hide;
    if (hide) return;
    this.bar(this.stFill, frac);
    this.bar(this.stLag, frac);
    this.stBar.classList.toggle('flash', flash);
    this.stBar.classList.toggle('low', frac < 0.25);
  }

  setStats(hpFrac: number, xpFrac: number, gold: number, hp?: { now: number; max: number } | null) {
    this.bar(this.hpFill, hpFrac);
    this.bar(this.hpLag, hpFrac);
    this.hpBar.classList.toggle('low', hpFrac < 0.25 && hpFrac > 0);
    if (hp) this.text(this.hpTxt, `${fmtInt(hp.now)} / ${fmtInt(hp.max)}`);
    this.bar(this.xpFill, xpFrac);
    this.text(this.goldEl, fmtInt(gold));
  }

  /** Zeichenfläche der Minikarte (in passender Pixeldichte); null, wenn ausgeblendet */
  miniCanvas(): { ctx: CanvasRenderingContext2D; size: number } | null {
    if (this.root.hidden) return null;
    const size = this.mini.clientWidth;
    if (!size) return null;
    const px = Math.round(size * Math.min(2, devicePixelRatio));
    if (this.mini.width !== px) { this.mini.width = px; this.mini.height = px; }
    const ctx = this.mini.getContext('2d');
    return ctx ? { ctx, size } : null;
  }

  setPotions(n: number) {
    const k = String(n);
    if (this.last.get(this.provEl) === k) return;
    this.last.set(this.provEl, k);
    this.provEl.innerHTML = `<span aria-hidden="true">🍖</span> <b>${n}</b>`;
  }

  /** Verfolgter Auftrag mit Richtungspfeil (Winkel relativ zur Kamera, null = keiner) */
  setQuest(q: { title: string; step: string; angle: number | null; dist: number | null; frac?: number | null; main?: boolean } | null) {
    this.questEl.hidden = !q;
    if (!q) { this.questKey = ''; return; }
    const step = q.step;
    const dist = q.dist !== null && q.dist > 25 ? fmtDist(q.dist) : '';
    const bar = this.q('.q-bar', this.questEl);
    const frac = q.frac ?? null;
    if (bar.hidden !== (frac === null)) bar.hidden = frac === null;
    if (frac !== null) (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${frac.toFixed(2)})`;
    this.questEl.classList.toggle('main', !!q.main);
    const key = q.title + step + dist;
    if (key !== this.questKey) {
      this.questKey = key;
      this.q('.q-title', this.questEl).textContent = q.title;
      this.q('.q-step', this.questEl).textContent = step;
      this.q('.q-dist', this.questEl).textContent = dist;
    }
    this.put(this.arrowEl, 'visibility', q.angle === null ? 'hidden' : 'visible');
    if (q.angle !== null) this.put(this.arrowEl, "transform", `rotate(${q.angle.toFixed(2)}rad)`);
  }

  setEnv(text: string) { this.text(this.envEl, text); }

  setFps(show: boolean, text: string) {
    this.fpsEl.hidden = !show;
    if (show) this.text(this.fpsEl, text);
  }

  hint(text: string, seconds = 10) {
    if (this.quiet) return;
    this.hintEl.textContent = text;
    this.hintEl.hidden = false;
    this.hintEl.style.opacity = '1';
    clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => {
      this.hintEl.style.opacity = '0';
      this.hintTimer = window.setTimeout(() => { this.hintEl.hidden = true; }, 700);
    }, seconds * 1000);
  }

  /**
   * 4.6G.2: Ruhe für den Charakter-Editor – solange er offen ist, verwirft das HUD jede Welt-, Handels- und Ereignismeldung (auch verzögerte
   * über `Game.after`), und was gerade sichtbar ist, verschwindet sofort.
   */
  private quiet = false;
  setQuiet(on: boolean) {
    this.quiet = on;
    if (!on) return;
    clearTimeout(this.toastTimer);
    clearTimeout(this.hintTimer);
    this.toastEl.classList.remove('on');
    this.toastEl.textContent = '';
    this.hintEl.hidden = true;
  }

  toast(text: string, seconds = 2.4) {
    if (this.quiet) return;
    this.toastEl.textContent = text;
    this.toastEl.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('on'), seconds * 1000);
  }
}
