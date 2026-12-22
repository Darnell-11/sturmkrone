import { RESOLUTION_HINT, RESOLUTION_LABEL, RESOLUTION_MODES, isResolutionMode } from '../render/resolution';
import { PLEDGE_TEXT, type CouncilCard } from '../data/allegiance';
import { classScreenHtml, newClassUi, type ClassUiState } from './classScreen';
import type { SpecId } from '../data/classes';
import { ACTION_GROUPS, ACTION_IDS, ACTION_LABELS, DEFAULT_KEYS, FIXED_CODES, type ActionId } from '../data/actions';
import { QUALITY_IDS, QUALITY_TIERS, type QualityTier } from '../data/qualityTiers';
import { FACTION_LABELS, RANKS } from '../data/ranks';
import type { Game } from '../core/game';
import type { SaveData } from '../core/save/types';
import type { Settings, SettingsTab } from '../core/settings';
import { fmtDist, fmtInt } from '../core/format';
import { EDGE_WALL, WEATHER, WEATHER_IDS, type WeatherId } from '../data/world';
import { formatClock } from '../world/timeOfDay';
import { FIGUREHEAD_DEFS, FIGUREHEAD_MODELS, STORY_FIGUREHEADS, figureheadModel } from '../data/figureheads';
import { FIGUREHEADS, FIGUREHEAD_IDS, SHIP_EFFECTS, SHIP_EFFECT_IDS, type FigureheadCosmeticId, type ShipEffectId } from '../data/shipCosmetics';

/** 4.9.8c-6: Bildzeichen der Endgame-Galionsfiguren im Werft-Reiter „Deko & Galionsfigur“ */
const COSMETIC_GLYPH: Record<FigureheadCosmeticId, GlyphKind> = {
  storm_lion: 'fig_griffin', bone_kraken: 'fig_skull', iron_valkyrie: 'fig_valkyrie', ghost_siren: 'fig_valkyrie',
  leviathan_skull: 'fig_skull', obsidian_phoenix: 'fig_griffin', crowned_reaper: 'fig_skull',
};
import { FLAGS, FLAG_DESC, HULL_COLORS, SAIL_COLORS, SHIP_CLASSES, STRIPE_COLORS, type ShipLook } from '../data/ships';
import { BRANCH_FIELD, BRANCH_LABEL, EVO_BRANCHES, EVO_MAX, evoEffectText, shipEvolutionTier, type EvoBranch } from '../data/shipEvolution';
import { ADMIN_EVO_PRESETS, ADMIN_SHIP_CLASSES, evoLabel, withBranch } from '../data/adminCosmetics';
import { parsePick, pickId, samePick, type YardInfo, type YardPick } from '../data/yardPreview';
import type { YardView } from '../world/seaWorld';
import { EVO_UPKEEP_MAX } from '../data/balanceConfig';
import { esc, pickFile } from './dom';
import { SafeDataScreen } from './safeDataScreen';
import { SaveSystem } from '../db/saveSystem';
import { crewTableHtml, skipSealReveal, startSealReveal, tavernHtml, type CrewScreenCtx, type CrewTab, type TavernTab } from './crewScreens';
import { harborHtml, type HarborTab } from './harborScreens';
import { NAME_IDEAS, isFormation, isRoute, isStance } from '../fleet/fleetData';
import { armadaHtml, startArmadaClock, type ArmadaSub } from './armadaScreens';
import { brassClick } from '../fleet/fleetSound';
import { boardingHtml, startCountUp } from './boardingScreen';
import type { BoardReport } from '../crew/boardPrize';
import { OFFICER_DEFS } from '../crew/crewOfficers';
import { CREW_ECON } from '../crew/crewData';
import { postsOf, type Banner, type PullResult, type ShopItem } from '../crew/crewRules';
import { gaugeHtml, goldLine, sliderHtml, tierBadge, toggleHtml } from './components';
import { aaaCrown, aaaLockup } from './aaaCrown';
import { AaaMotes } from './aaaAtmos';
import { IntroTrailer, trailerAvailable } from './introTrailer';
import { trailerLength } from '../data/introTrailer';
import { CREDIT_SECTIONS, CREDITS_INTRO } from '../data/credits';
import { glyphSvg } from './itemArt';
import { CATALOG_CATS, catalog, figureheadGlyph, filterCatalog, flagGlyph, type CatalogCat, type CatalogEntry, type GlyphKind } from '../data/catalog';
import { QUEST_BY_ID, TOWN_NPCS, type QuestDef, type ShopKind, type TownNpcDef } from '../data/quests';

const WORKSHOP_KEY = 'sturmkrone2-workshop';

/**
 * Welt-Werkstatt sichtbar? Immer in der Entwicklerversion. Auf der veröffentlichten Seite nur, wenn man sie einmal
 * mit `?werkstatt` am Ende der Adresse freigeschaltet hat (merkt sich der Browser; `?werkstatt=aus` schaltet sie wieder ab).
 */
function workshopUnlocked(): boolean {
  if (import.meta.env.DEV) return true;
  try {
    const q = new URLSearchParams(location.search).get('werkstatt');
    if (q === 'aus') localStorage.removeItem(WORKSHOP_KEY);
    else if (q !== null) localStorage.setItem(WORKSHOP_KEY, '1');
    return localStorage.getItem(WORKSHOP_KEY) === '1';
  } catch { return false; }
}
import { hostileLegends } from '../data/legends';
import { TRINKETS, TRINKET_BY_ID } from '../data/trinkets';
import { RARITIES, RARITY, type Rarity } from '../data/rarity';
import { ACHIEVEMENTS } from '../data/achievements';
import { TIER_DEFS } from '../data/balanceConfig';
import { ARMOR, CONSUMABLES, GEAR, HEADS, PROVIANT, SHRINE_PRICE, SLOT_LABEL, WEAPONS, WEAPON_LINES } from '../data/items';
import { CAT_LABEL, EQUIP_BY_ID, catOf, type GearCat } from '../data/equipment';
import { SETS, tierOfSet } from '../data/gear';
import { AMMO, AMMO_IDS, type AmmoId } from '../data/ships';
import { GOODS, type GoodId } from '../data/economy';
import { BOSS_PIECES, bossSetId } from '../raid/raidLoot';
import { SHARD_NAME, WEAPON_RECIPE, UPGRADE_RECIPE, sealsOf } from '../data/crafting';
import { itemCount } from '../core/inventory';
import type { IslandDef } from '../data/regions';
import { appDownload, gameUrl, installHelp, installWay, promptInstall, shareGame } from '../core/install';
import { onlineBadge } from '../net/onlineStatus';
import { audio } from '../audio/audio';
import { FACTIONS, type FactionId } from '../data/factions';
import { RAID_BOSSES } from '../raid/raidBosses';
import type { RaidLootItem } from '../raid/raidLoot';
import { OCCUPATION } from '../raid/occupation';

type Handler = (id: string, el: HTMLElement) => void;
/** 5.0a: die alte Begleitflotte ruht bis Etappe 5.0b (Werft-Reiter „Flotte“ zeigt einen Hinweis) */

/** Eine Begegnung auf See (4.5C) für `Menus.showEncounter`: Kopf, Erzähltext, Auswahl */
export interface EncounterView {
  kicker: string;
  title: string;
  text: string;
  info?: string;
  msg?: string;
  color?: string;
  closeLabel?: string;
  choices: { id: string; label: string; sub?: string; tag?: string; price?: number; button?: string; disabled?: string; kind?: 'normal' | 'danger' }[];
}

/** Stufen der Werft als römische Ziffern (I … V) */
const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

/** Alle Menübildschirme: Titel, Spielstände, Neues Spiel, Einstellungen, Pause. */
const GPU_HINT_TEXT = `Dein Browser benutzt gerade <b>nicht deine Grafikkarte</b> – darum läuft das Spiel nur auf der niedrigsten Stufe. So schaltest du sie ein: <b>Chrome/Edge:</b> Einstellungen → System → „Grafikbeschleunigung verwenden, wenn verfügbar“ einschalten. <b>Firefox:</b> Einstellungen → Allgemein → Leistung → „Hardwarebeschleunigung verwenden, wenn verfügbar“. Danach den Browser ganz schließen und neu öffnen.`;
const GPU_HINT = `<p class="warn">${GPU_HINT_TEXT}</p>`;

/** 5.0b: alles, was in den Nautik-Fenstern als Messing-Knopf klickt */
const BRASS_PRESS = '.nx-btn, .nx-tab, .nx-sub, .tv-wish, .tv-ware, .st-slot, .nx-pickship, .nx-route, .nx-shipcard, .bd-heal, .sr-bar button';

export class Menus {
  private screen: HTMLElement;
  private card: HTMLElement;
  private handlers: Record<string, Handler> = {};
  private back: (() => void) | null = null;
  private settingsTab: SettingsTab = 'grafik';
  /** 6.0: Reiter „Spielstand“ (Speicherstatus, Notfall-Backup, Sicherungen) */
  private safeData = new SafeDataScreen(this);
  /** Werft: gewählte Vorschau (Stufe oder Klasse), ob die Werft offen ist, und Verzögerung der Hover-Vorschau */
  private yardSel: YardPick | null = null;
  /** Selektor des Elements, das die nächste Ansicht fokussieren soll (einmalig) */
  private nextFocus: string | null = null;
  private yardOpen = false;
  private yardTimer = 0;
  private capturing = false;
  /** Wappen, Name und Menü des Titels steigen nur beim ersten Zeigen auf (nicht bei jedem Zurück aus den Einstellungen) */
  private titleSeen = false;
  /** 4.9.7a: Staub über dem Hauptmenü (2D, entsteht mit dem Menü, endet mit dem nächsten `open`) */
  private mainMotes: AaaMotes | null = null;
  /** 4.9.7a: laufender Trailer (Vollbild-Hülle) */
  private trailer: IntroTrailer | null = null;
  private hoverAt = 0;
  /** Zustand des Kompendiums (Reiter, Seltenheit, Suche, gewählter Eintrag) */
  private cmp: { cat: CatalogCat | 'all' | 'raid'; rarity: Rarity | 'all'; q: string; sel: string | null } = { cat: 'all', rarity: 'all', q: '', sel: null };

  constructor(parent: HTMLElement, readonly game: Game) {
    this.screen = document.createElement('section');
    this.screen.className = 'screen';
    this.screen.hidden = true;
    this.card = document.createElement('div');
    this.card.className = 'card';
    this.screen.appendChild(this.card);
    parent.appendChild(this.screen);

    this.card.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
      if (!el || (el as HTMLButtonElement).disabled) return;
      // 5.0b: in den Nautik-Fenstern klickt das Messing schon beim Drücken (unten), der Standard-Ton nur noch bei Tastatur und Gamepad
      if (!this.card.classList.contains('crew-desk') || e.detail === 0) audio.play(el.dataset.a === 'back' || el.dataset.a === 'bye' ? 'uiBack' : 'ui');
      this.run(this.handlers[el.dataset.a!], el.dataset.id ?? '', el);
    });
    // Werft: Maus darüber oder Fokus (Tastatur, Gamepad) zeigt die Stufe oder Klasse sofort in der 3D-Szene, beim Verlassen kehrt die Vorschau zur Wahl zurück
    const pickAt = (t: EventTarget | null) => (t as HTMLElement | null)?.closest<HTMLElement>('[data-pv]') ?? null;
    this.card.addEventListener('pointerover', (e) => {
      if (!this.yardOpen || (e as PointerEvent).pointerType === 'touch') return;
      const el = pickAt(e.target);
      if (el) this.queuePreview(parsePick(el.dataset.pv!));
    });
    this.card.addEventListener('pointerout', (e) => {
      if (!this.yardOpen || (e as PointerEvent).pointerType === 'touch') return;
      if (pickAt(e.target) && !pickAt((e as PointerEvent).relatedTarget)) this.queuePreview(this.yardSel);
    });
    this.card.addEventListener('focusin', (e) => {
      if (!this.yardOpen) return;
      const el = pickAt(e.target);
      if (el) this.queuePreview(parsePick(el.dataset.pv!));
    });
    // 5.0b: Messing-Klick (WebAudio, prozedural) beim Drücken jedes Knopfs der Taverne, des Kartentischs, des Hafenmeisters und der Enter-Übersicht
    this.card.addEventListener('pointerdown', (e) => {
      if (!this.card.classList.contains('crew-desk') || e.button > 0) return;
      const el = (e.target as HTMLElement).closest<HTMLElement>(BRASS_PRESS);
      if (el && !(el as HTMLButtonElement).disabled) brassClick(el.classList.contains('primary') ? 0.075 : 0.055);
    });
    this.card.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      if (el.dataset.input) this.run(this.handlers[el.dataset.input], el.value, el);
    });

    addEventListener('keydown', (e) => {
      if (this.screen.hidden || this.capturing) return;
      if (e.key === 'Escape') { e.preventDefault(); this.back?.(); }
      else if (e.key === 'ArrowDown' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); this.moveFocus(1); }
      else if (e.key === 'ArrowUp' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); this.moveFocus(-1); }
    });
    // Gamepad im Menü: Steuerkreuz/Stick = Auswahl, A = bestätigen, B = zurück
    this.game.online.subscribe(() => this.paintOnline());
    this.game.input.onPadButton((b) => {
      if (this.screen.hidden) return;
      if (b === 12 || b === 14) this.moveFocus(-1);
      else if (b === 13 || b === 15) this.moveFocus(1);
      else if (b === 0) (document.activeElement as HTMLElement | null)?.click();
      else if (b === 1) this.back?.();
      else if (b === 9 && this.game.state.is('pause')) this.game.resume();
    });
  }

  get visible() { return !this.screen.hidden; }

  hide() {
    this.leaveYard();
    // 4.9.7b: Staub-Schleife des Hauptmenüs beenden (lief sonst im Spiel als leere requestAnimationFrame-Schleife weiter)
    this.mainMotes?.dispose();
    this.mainMotes = null;
    this.screen.hidden = true;
    document.documentElement.classList.remove('menu-open');
    this.back = null;
  }

  /** Werft verlassen: Auswahl vergessen, Vorschau-Schiff abbauen (Grafikspeicher frei), eigenes Schiff und Segelkamera zurück */
  private leaveYard() {
    window.clearTimeout(this.yardTimer);
    this.screen.classList.remove('yard');
    if (!this.yardOpen && !this.yardSel) return;
    this.yardOpen = false;
    this.yardSel = null;
    this.game.endYard();
  }

  /** Vorschau mit kurzer Verzögerung (beim Darüberfahren nicht bei jedem Pixel ein Schiff bauen) */
  private queuePreview(p: YardPick | null) {
    window.clearTimeout(this.yardTimer);
    this.yardTimer = window.setTimeout(() => { if (this.yardOpen) this.game.previewEvo(p); }, 110);
  }

  /** Vergleich Vorher → Nachher und Kosten einer Vorschau (Stufe oder Klasse) als HTML */
  private yardInfoHtml(info: YardInfo): string {
    const rows = info.rows.map((r) => `<div class="yc-row"><span class="yc-l">${esc(r.label)}</span><span class="yc-a">${esc(r.from)}</span><span class="yc-x">→</span><span class="yc-b${r.better > 0 ? ' up' : r.better < 0 ? ' down' : ''}">${esc(r.to)}</span></div>`).join('');
    const cost = (ok: boolean, html: string) => `<span class="${ok ? '' : 'gate'}">${html}</span>`;
    const bits: string[] = [];
    if (info.gold > 0) bits.push(cost(info.goldOk, `${fmtInt(info.gold)} Gold`));
    for (const m of info.materials) bits.push(cost(m.have >= m.n, `${m.n} × ${esc(m.name)} <small>(Frachtraum ${m.have})</small>`));
    if (info.seals) bits.push(cost(info.sealsHave >= info.seals, `${info.seals} Boss-Siegel <small>(${info.sealsHave})</small>`));
    if (info.shards) bits.push(cost(info.shardsHave >= info.shards, `${info.shards} ${esc(SHARD_NAME)} <small>(${info.shardsHave})</small>`));
    const trade = info.refund > 0 ? `<div class="meta">Inzahlungnahme deiner Ausbauten: <b>+${fmtInt(info.refund)} Gold</b> (50 % des Goldwerts; das alte Schiff wird auf Stufe I zurückgebaut).</div>` : '';
    return `<div class="yc"><div class="yc-grid"><div class="yc-row yc-head"><span class="yc-l"></span><span class="yc-a">Jetzt</span><span class="yc-x"></span><span class="yc-b">Danach</span></div>${rows}</div>${bits.length ? `<div class="yc-costs">${bits.join('')}</div>` : ''}${info.gates.map((t) => `<div class="meta gate">${esc(t)}</div>`).join('')}${trade}</div>`;
  }

  /** Knopf-Aktion ausführen; Fehler (auch aus asynchronen Aktionen wie Teilen oder Importieren) landen nicht unbehandelt in der Konsole */
  private run(h: Handler | undefined, v: string, el: HTMLElement) {
    if (!h) return;
    try {
      const r = (h as (v: string, el: HTMLElement) => unknown)(v, el);
      if (r && typeof (r as Promise<unknown>).catch === 'function') (r as Promise<unknown>).catch((e) => { console.warn('Menü-Aktion fehlgeschlagen', e); this.onError(); });
    } catch (e) {
      console.warn('Menü-Aktion fehlgeschlagen', e);
      this.onError();
    }
  }

  /** Kurze Meldung, wenn eine Menü-Aktion schiefgeht (setzt das Spiel) */
  onError: () => void = () => {};

  /** Eine Ansicht neu zeichnen und dabei die Rollposition behalten (Kaufen, Wählen und Umschalten springen nicht nach oben) */
  /** Zustand des Talent-Fensters (gewählter Baum und Knoten bleiben zwischen zwei Öffnungen) */

  private keep(fn: () => void) {
    const y = this.screen.scrollTop, cy = this.card.scrollTop;
    fn();
    this.screen.scrollTop = y;
    this.card.scrollTop = cy;
  }

  private open(html: string, handlers: Record<string, Handler>, back: (() => void) | null, opts: { wide?: boolean; clear?: boolean; title?: boolean; cls?: string; yard?: boolean } = {}) {
    if (!opts.yard) this.leaveYard();
    this.mainMotes?.dispose();
    this.mainMotes = null;
    this.yardOpen = !!opts.yard;
    this.screen.classList.toggle('yard', !!opts.yard);
    this.card.innerHTML = html;
    // 4.9.7b: jede Menükarte trägt das AAA-Design (`aaa.css`, Obsidian & Altgold) – vor dem Spiel wie im Spiel; Titelbildschirme gestalten sich selbst
    this.card.className = `card${opts.wide ? ' wide' : ''}${opts.cls ? ` ${opts.cls}` : ''}${opts.title ? '' : ' aaa aaa-surface orn'}`;
    // 4.9.7b-Polish: Königskopf – der erste Titel der Karte steht über der Goldlinie mit Kompass-Raute (Titel in einer Kopfzeile: die Zeile trägt die Linie)
    const h2 = opts.title ? null : this.card.querySelector<HTMLElement>('h2.fell');
    if (h2) (h2.parentElement?.matches('.set-head, .cmp-top') ? h2.parentElement : h2).classList.add('aaa-gilt');
    this.screen.classList.toggle('clear', !!opts.clear);
    this.screen.classList.toggle('title', !!opts.title);
    this.screen.classList.toggle('aaa-screen', !!opts.title);
    this.handlers = handlers;
    this.back = back;
    this.screen.hidden = false;
    this.screen.scrollTop = 0;
    // 4.7C: solange ein Menü offen ist, ruhen die Welt-Hinweise (Sprechen-Plakette, Aktionsleiste der Welt)
    document.documentElement.classList.add('menu-open');
    // Mit Gamepad/Tastatur direkt das erste Element auswählen
    if (this.game.input.lastDevice !== 'touch') {
      // `nextFocus`: eine Ansicht, die sich selbst neu zeichnet (z. B. „Vorschau zurücksetzen“), behält den Fokus auf ihrem Knopf statt zum ersten Element zu springen
      const want = this.nextFocus;
      this.nextFocus = null;
      requestAnimationFrame(() => ((want ? this.card.querySelector<HTMLElement>(want) : null) ?? this.card.querySelector<HTMLElement>('[data-focus], button, input'))?.focus({ preventScroll: true }));
    }
  }

  private focusables(): HTMLElement[] {
    return Array.from(this.card.querySelectorAll<HTMLElement>('button:not([disabled]), input, select')).filter((el) => el.offsetParent !== null);
  }

  private moveFocus(dir: number) {
    const list = this.focusables();
    if (!list.length) return;
    const i = list.indexOf(document.activeElement as HTMLElement);
    const next = list[(i + dir + list.length) % list.length] ?? list[0];
    next.focus();
    next.scrollIntoView({ block: 'nearest' });
  }

  // ---------- Titel ----------

  /**
   * 4.9.7a – Hauptmenü im AAA-Design: Logo oben links, senkrechte Navigation an einer feinen Goldlinie (Weiter/Spielen, Charaktere,
   * Einstellungen, Cinematic-Trailer, Mitwirkende), rechts die ruhige Echtzeit-Szene (dunkle See bei Mondlicht, Titel-Regie) unter Vignette,
   * Nebel und Staub. „Weiter“ betritt die Welt mit dem zuletzt gespielten Charakter (Welt-Ladebildschirm), „Charaktere“ öffnet die Krypta.
   */
  showMain(note = '') {
    const g = this.game;
    const dl = appDownload();
    const intro = !this.titleSeen;
    this.titleSeen = true;
    const slots = g.saves.list();
    const used = slots.filter((s) => s.data).length;
    const last = slots.filter((s) => s.data).sort((x, y) => (y.data!.meta.updated ?? 0) - (x.data!.meta.updated ?? 0))[0];
    const free = slots.find((s) => !s.data && !s.error);
    const first = last?.data
      ? `<button class="aaa-nav-item first" data-a="continue" data-id="${last.slot}" data-focus><span class="lead">Weiter</span><small>${esc(last.data.player.name)} · Stufe ${last.data.player.level} · ${esc(FACTION_LABELS[last.data.player.faction])}</small></button>`
      : `<button class="aaa-nav-item first" data-a="new" data-focus><span class="lead">Spielen</span><small>Einen neuen Charakter erschaffen</small></button>`;
    this.open(
      `<div class="aaa-main${intro ? ' intro' : ''}">
        <div class="aaa-main-shade" aria-hidden="true"></div><div class="aaa-main-fog" aria-hidden="true"></div>
        <header class="aaa-brand"><h1 class="sr-only">Sturmkrone</h1>${aaaLockup()}<p class="aaa-tagline">Ein Piratenabenteuer auf hoher See</p></header>
        <nav class="aaa-nav" aria-label="Hauptmenü">
          ${first}
          <button class="aaa-nav-item" data-a="chars"><span class="lead">Charaktere</span><small>${used} von ${slots.length} Plätzen belegt</small></button>
          <button class="aaa-nav-item" data-a="settings"><span class="lead">Einstellungen</span><small>Grafik, Steuerung, Klang, Anzeige</small></button>
          <button class="aaa-nav-item" data-a="trailer"><span class="lead">Cinematic-Trailer</span><small>${trailerAvailable() ? `${trailerLength()} · Vollbild` : 'Folgt in Kürze'}</small></button>
          <button class="aaa-nav-item" data-a="credits"><span class="lead">Mitwirkende</span><small>Werke, Schriften, Klang</small></button>
          <div class="aaa-nav-sep" aria-hidden="true"></div>
          <div class="aaa-nav-minor">
            <button class="aaa-link" data-a="preview" title="Alle 15 Klassen mit Formen, Geistes-Faji und Ultimates an Land und auf See ansehen – ohne Spielstand">Klassenvorschau</button>
            <button class="aaa-link" data-a="compendium">Item-Kompendium</button>
          </div>
        </nav>
        <footer class="aaa-foot">
          <div class="aaa-foot-l">
            ${g.persistent ? '' : '<p class="aaa-note warn">Dein Browser erlaubt kein dauerhaftes Speichern (z. B. privater Modus). Spielstände gehen beim Schließen verloren – nutze „Exportieren“ in der Charakterwahl.</p>'}
            ${g.detected.software ? `<p class="aaa-note warn">${GPU_HINT_TEXT}</p>` : ''}
            ${note ? `<p class="aaa-note">${esc(note)}</p>` : ''}
            ${this.onlineHtml()}
            <div class="aaa-row">
              ${installWay() === 'done' ? '' : '<button class="aaa-link" data-a="install">Als App installieren</button>'}
              <button class="aaa-link" data-a="share">Spiel teilen</button>
              ${dl ? `<button class="aaa-link" data-a="download">${esc(dl.label.replace(/^\S*\s/, ''))}</button>` : ''}
            </div>
          </div>
          <p class="aaa-ver">Version ${esc(__APP_VERSION__)} · ${esc(__BUILD_DATE__)}</p>
        </footer>
      </div>`,
      {
        continue: (id) => g.continueGame(+id),
        new: () => (free ? g.openCreation(free.slot) : g.openCharacterSelect()),
        chars: () => g.openCharacterSelect(),
        // 4.92: die Klassen- und Ultimate-Bühne direkt vom Startbildschirm (kein Spielstand, keine Klassenwahl)
        preview: () => g.openClassPreview(),
        compendium: () => this.showCompendium(() => this.showMain()),
        settings: () => this.showSettings(() => this.showMain()),
        trailer: () => this.showTrailer(),
        credits: () => this.showCredits(() => this.showMain()),
        install: async () => {
          const way = installWay();
          if (way === 'prompt') { const ok = await promptInstall(); this.showMain(ok ? 'Installiert! Sturmkrone liegt jetzt auf deinem Startbildschirm.' : ''); }
          else this.showMain(installHelp(way));
        },
        download: () => {
          if (!dl) return;
          location.href = dl.url;
          this.showMain(dl.help);
        },
        share: async () => {
          const r = await shareGame();
          if (r === 'copied') this.showMain(`Link kopiert – einfach weiterschicken: ${gameUrl()}`);
          else if (r === 'failed') this.showMain(`Zum Weiterschicken: ${gameUrl()}`);
        },
      },
      null,
      { clear: true, title: true },
    );
    const root = this.card.querySelector<HTMLElement>('.aaa-main');
    if (root) {
      this.mainMotes = new AaaMotes(root, { count: 42, rgb: [206, 196, 172], rise: 5, size: 1.5, band: [0.25, 1] });
      // leiser, feiner Klick beim Darüberfahren (gedrosselt)
      root.addEventListener('pointerover', (e) => {
        const it = (e.target as HTMLElement).closest('.aaa-nav-item, .aaa-link');
        if (!it || (e as PointerEvent).pointerType === 'touch' || it.contains((e as PointerEvent).relatedTarget as Node | null)) return;
        const now = performance.now();
        if (now - this.hoverAt < 70) return;
        this.hoverAt = now;
        audio.play('ui', 0.28);
      });
    }
  }

  /** 4.9.7a: Cinematic-Trailer (Vollbild-Hülle) – ohne freigeschaltete Datei nur ein Hinweis, kein Video, keine Anfrage */
  showTrailer(auto = false) {
    if (this.trailer?.open) return;
    if (!trailerAvailable()) {
      if (!auto) this.message('Cinematic-Trailer', 'Der Kino-Trailer der Sturmkrone (2:42) erscheint mit einem späteren Update. Er startet dann beim ersten Spielstart und jederzeit hier im Hauptmenü.', () => this.showMain());
      return;
    }
    const back = document.activeElement as HTMLElement | null;
    this.trailer = new IntroTrailer(this.screen.parentElement ?? document.body, () => {
      this.trailer = null;
      back?.focus?.({ preventScroll: true });
    });
  }

  /** 4.9.7a: Mitwirkende (Kurzfassung von CREDITS.md, ohne persönliche Daten) */
  showCredits(back: () => void) {
    const sec = CREDIT_SECTIONS.map((c) => `<h3>${esc(c.title)}</h3><ul class="cr-list">${c.lines.map((l) => `<li><b>${esc(l.what)}</b><span>${esc(l.who)}</span></li>`).join('')}</ul>`).join('');
    this.open(
      `<p class="aaa-kicker">Sturmkrone</p><h2 class="fell">Mitwirkende</h2>
      <p class="cr-intro">${esc(CREDITS_INTRO)}</p>
      <div class="cr-scroll">${sec}</div>
      <button class="primary" data-a="back" data-focus>Zurück</button>`,
      { back },
      back,
      { wide: true, cls: 'aaa-credits' },
    );
  }

  /** 4.8.1: Status-Badge „Server online · X Kapitäne“ bzw. „Lokal-Shard · X aktiv“ (Hinweis beim Darüberfahren oder Antippen) */
  private onlineHtml(): string {
    const v = onlineBadge(this.game.online.snapshot);
    return `<div class="online-badge" data-online data-tone="${v.tone}" tabindex="0" role="status" aria-live="polite" aria-describedby="online-tip">
      <span class="online-dot" aria-hidden="true"></span><span class="online-text">${esc(v.text)}</span><span class="online-info" aria-hidden="true">i</span>
      <span class="online-tip" id="online-tip" role="tooltip">${esc(v.tip)}</span>
    </div>`;
  }

  /** Badge live nachführen (nur Text und Ton, damit Fokus und Hinweis stehen bleiben) */
  private paintOnline() {
    const el = this.card.querySelector<HTMLElement>('[data-online]');
    if (!el) return;
    const v = onlineBadge(this.game.online.snapshot);
    el.dataset.tone = v.tone;
    const text = el.querySelector<HTMLElement>('.online-text'), tip = el.querySelector<HTMLElement>('.online-tip');
    if (text && text.textContent !== v.text) text.textContent = v.text;
    if (tip && tip.textContent !== v.tip) tip.textContent = v.tip;
  }

  // ---------- Spielstände ----------

  /** 4.9.7a: die Spielstände leben in der Charakterwahl der Krypta (3D) – alter Einstieg leitet dorthin um */
  showSlots() {
    this.game.openCharacterSelect();
  }

  /** Ziel-Platz einer importierten Spielstand-Datei wählen (aus der Charakterwahl) */
  showImportTarget(data: SaveData, back: () => void = () => this.showSlots()) {
    const g = this.game;
    const slots = g.saves.list();
    this.open(
      `<h2 class="fell">Import</h2>
      <p><b>${esc(data.player.name)}</b> · ${FACTION_LABELS[data.player.faction]} · Stufe ${data.player.level}</p>
      <p class="soft">In welchen Platz soll der Spielstand?</p>
      ${slots.map((s) => `<button class="secondary" data-a="to" data-id="${s.slot}">Platz ${s.slot}: ${s.data ? `${esc(s.data.player.name)} <small>(wird überschrieben)</small>` : 'frei'}</button>`).join('')}
      <button class="secondary" data-a="back">Abbrechen</button>`,
      {
        to: (id) => {
          const slot = +id;
          const running = g.slotPlaying === slot;
          const doIt = async () => { await g.importInto(slot, data); if (!running && g.hasSave) back(); };
          if (slots[slot - 1].data || slots[slot - 1].error) {
            this.confirm(
              `Platz ${slot} überschreiben?${running ? ' Du spielst diesen Platz gerade – danach geht es zurück in die Charakterwahl.' : ''}${g.saveSystem.status().db === null ? ' Der jetzige Stand bleibt in den Sicherungen.' : ''}`,
              'Überschreiben', doIt, () => this.showImportTarget(data, back),
            );
          } else void doIt();
        },
        back: () => back(),
      },
      back,
    );
  }

  /** 6.0: Inhalt einer gewählten Datei prüfen – Spielstand (dann den Platz wählen) oder exportierte Notfall-Sicherung (dann wiederherstellen) */
  importText(text: string, back: () => void) {
    const g = this.game;
    const ur = SaveSystem.readUrFile(text);
    if (ur === 'defekt') { this.message('Import fehlgeschlagen', 'Die Notfall-Sicherung in dieser Datei ist beschädigt oder wurde verändert – sie wird nicht übernommen.', back); return; }
    if (ur) { this.safeData.askRestoreUr(ur, back); return; }
    const r = g.saves.importJson(text);
    if (r.ok) this.showImportTarget(r.data, back);
    else this.message('Import fehlgeschlagen', r.error, back);
  }

  // ---------- Pause ----------

  showPause() {
    const g = this.game;
    this.open(
      `<header class="pause-brand">${aaaCrown('pause', 'Sturmkrone')}<i class="crown-rule" aria-hidden="true"></i><h2 class="fell">Pause</h2></header>
      <button class="primary" data-a="resume" data-focus>Weiterspielen</button>
      <div class="menu-grid">
        <button class="secondary" data-a="map">Seekarte</button>
        <button class="secondary" data-a="quests">Auftragsbuch</button>
        <button class="secondary" data-a="inv">Inventar &amp; Ausrüstung</button>
        <button class="secondary" data-a="compendium">Item-Kompendium</button>
        <button class="secondary" data-a="talents">Talente &amp; Kampfkünste</button>
        <button class="secondary" data-a="admin">Schiffe &amp; Kosmetik (Admin)</button>
        <button class="secondary" data-a="crewAdmin">Crew &amp; Gacha (Admin)</button>
        <button class="secondary" data-a="fleetAdmin">Flotte, Gacha &amp; UI (Admin)</button>
        <button class="secondary" data-a="rank">Rangliste der Legenden</button>
        <button class="secondary" data-a="rep">Ruf &amp; Ehre</button>
        <button class="secondary" data-a="loot">Talismane &amp; Erfolge</button>
        <button class="secondary" data-a="look">Aussehen ändern</button>
        <button class="secondary" data-a="settings">Einstellungen</button>
        ${workshopUnlocked() ? '<button class="secondary" data-a="workshop">Welt-Werkstatt (Test)</button>' : ''}
      </div>
      ${g.world.raid && !g.world.raid.over ? '<button class="secondary" data-a="retreat">Belagerung abbrechen (Rückzug)</button>' : ''}
      <div class="row"><button class="secondary" data-a="export">Spielstand exportieren</button><button class="secondary" data-a="import">Spielstand importieren</button></div>
      <div class="row"><button class="secondary" data-a="save">Speichern</button><button class="secondary" data-a="quit">Speichern &amp; Hauptmenü</button></div>`,
      {
        resume: () => g.resume(),
        look: () => g.openEditor(null),
        map: () => { g.resume(); g.openWorldMap(); },
        quests: () => { g.resume(); g.openQuestLog(); },
        inv: () => { g.resume(); g.openInventory(); },
        compendium: () => this.showCompendium(() => this.showPause()),
        talents: () => this.showTalents(() => this.showPause()),
        admin: () => this.showAdmin(() => this.showPause()),
        crewAdmin: () => this.showCrewAdmin(() => this.showPause()),
        fleetAdmin: () => this.showFleetAdmin(() => this.showPause()),
        rank: () => this.showRanking(() => this.showPause()),
        rep: () => this.showReputation(() => this.showPause()),
        loot: () => this.showLoot(() => this.showPause()),
        settings: () => this.showSettings(() => this.showPause()),
        workshop: () => this.showWorkshop(),
        save: () => { g.hud.toast(g.persistNow() ? 'Gespeichert.' : 'Speichern fehlgeschlagen!'); },
        export: () => { g.persistNow(); const d = g.slotPlaying === null ? null : g.saves.load(g.slotPlaying).data; if (d) g.exportSave(d); },
        import: async () => { const text = await pickFile('.json,application/json'); if (text !== null) this.importText(text, () => this.showPause()); },
        retreat: () => { g.resume(); g.world.retreatRaid(); },
        quit: () => g.quitToMenu(),
      },
      () => g.resume(),
    );
  }

  // ---------- Admin: Schiffe & Kosmetik (4.9.8c-7) ----------

  /**
   * „Schiffe & Kosmetik (Admin)“ aus dem Pausenmenü: alles freischalten bzw. die Admin-Gaben zurücksetzen (getrennt vom Verdienten gespeichert),
   * Klasse und Ausbaustufen sofort wechseln (nur diese Sitzung), Galionsfigur, Gold-Fassung und Effekt anlegen; dazu Tag, Nacht, 24-h-Orkan und ein
   * Schadens-Test. Alles läuft über die Wege der Werft (`Game.admin…`).
   */
  showAdmin(back: () => void, msg = '') {
    const g = this.game;
    const v = g.adminView();
    if (!v) return;
    const rerender = (m = '') => this.keep(() => { this.showAdmin(back, m); });
    const chip = (a: string, id: string | number, label: string, on: boolean, dis = '') =>
      `<button data-a="${a}" data-id="${id}" aria-pressed="${on}"${dis ? ` disabled title="${esc(dis)}"` : ''}>${label}</button>`;
    const sb = v.shipBlock, wb = v.worldBlock, c = v.cos;
    const evoNow = evoLabel(v.evo);
    const classes = ADMIN_SHIP_CLASSES.map((k) => chip('cls', k.tier, `${k.tier + 1} · ${esc(k.name)}`, v.tier === k.tier, sb)).join('');
    const presets = ADMIN_EVO_PRESETS.map((p) => chip('evo', p.label, p.label, evoNow === p.label, sb)).join('');
    const branch = (b: EvoBranch) =>
      `<div class="opt"><span class="label">${BRANCH_LABEL[b].n}</span><div class="chips" role="group" aria-label="${BRANCH_LABEL[b].n}">${
        [1, 2, 3, 4, 5].map((t) => chip('branch', `${b}:${t}`, String(t), v.evo[BRANCH_FIELD[b]] === t, sb)).join('')}</div></div>`;
    const figs = chip('fig', 'keine', 'Keine', !c.fig) + FIGUREHEAD_IDS.map((id) => chip('fig', id, `${esc(FIGUREHEADS[id].name)}${c.own.figs.includes(id) ? '' : ' 🔒'}`, c.fig === id)).join('');
    const fxs = chip('fx', 'aus', 'Aus', !c.fx) + SHIP_EFFECT_IDS.map((id) => chip('fx', id, `${esc(SHIP_EFFECTS[id].name)}${c.own.fx.includes(id) ? '' : ' 🔒'}`, c.fx === id)).join('');
    const total = FIGUREHEAD_IDS.length * 2 + SHIP_EFFECT_IDS.length;
    const orkan = v.orkanLeft > 0 ? ` · Orkan noch ${Math.ceil(v.orkanLeft / 60)} Min` : '';
    this.open(
      `<h2 class="fell">Schiffe &amp; Kosmetik (Admin)</h2>
      ${goldLine(g.playerGold, msg)}
      <p class="small soft">Werkzeug zum Ausprobieren: Klasse und Ausbaustufen gelten nur für diese Sitzung, gespeichert bleibt dein eigenes Schiff. Freigeschaltete Kosmetik steht getrennt vom Verdienten im Spielstand und lässt sich jederzeit wieder zurücksetzen.</p>
      <h3>Freischaltungen</h3>
      <p class="small">Verdient: ${v.earned} von ${total} Stücken · nur über das Admin-Menü: ${c.admin}</p>
      <div class="row"><button class="secondary" data-a="unlock">Alles freischalten</button><button class="secondary" data-a="reset">Admin-Freischaltungen zurücksetzen</button></div>
      <h3>Schiffsklasse</h3>
      ${sb ? `<p class="small gate">${esc(sb)}</p>` : ''}
      <div class="chips" role="group" aria-label="Schiffsklasse">${classes}</div>
      ${v.realTier !== v.tier ? `<p class="small soft">Gespeichert bleibt deine ${esc(SHIP_CLASSES[v.realTier]?.n ?? '')}.</p>` : ''}
      <h3>Ausbaustufen <span class="soft small">(Rumpf/Segel/Kanonen: ${evoNow}${v.evoOverride ? ', Admin' : ''})</span></h3>
      <div class="opt"><span class="label">Schnellwahl</span><div class="chips" role="group" aria-label="Schnellwahl">${presets}${v.evoOverride ? chip('evoOwn', 'own', 'Eigene', false, sb) : ''}</div></div>
      ${EVO_BRANCHES.map(branch).join('')}
      <h3>Galionsfigur &amp; Effekt</h3>
      <div class="opt"><span class="label">Galionsfigur</span><div class="chips" role="group" aria-label="Galionsfigur">${figs}</div></div>
      <div class="opt"><span class="label">Fassung</span><div class="chips" role="group" aria-label="Fassung">${chip('gold', '0', 'Basis', !c.gold, c.fig ? '' : 'Erst eine Galionsfigur wählen.')}${chip('gold', '1', 'Mythic-Gold', c.gold, c.fig ? '' : 'Erst eine Galionsfigur wählen.')}</div></div>
      <div class="opt"><span class="label">Schiffs-Effekt</span><div class="chips" role="group" aria-label="Schiffs-Effekt">${fxs}</div></div>
      ${c.gm ? '' : '<p class="small gate">Galionsfiguren und Effekte zeigt nur das fertig gebaute Gold-Master-Schiff – das Modell lädt noch oder diese Klasse steht noch im alten Bau.</p>'}
      <h3>Welt &amp; Test</h3>
      ${wb ? `<p class="small gate">${esc(wb)}</p>` : `<p class="small soft">Uhrzeit ${formatClock(v.time)}${orkan}</p>`}
      <div class="row">
        <button class="secondary" data-a="day"${wb ? ' disabled' : ''}>Tag</button>
        <button class="secondary" data-a="night"${wb ? ' disabled' : ''}>Nacht</button>
        <button class="secondary" data-a="orkan"${wb ? ' disabled' : ''}>24-h-Orkan</button>
        <button class="secondary" data-a="leaks"${wb ? ' disabled' : ''}>Schadens-Test (Lecks)</button>
      </div>
      <button class="primary" data-a="back">Zurück</button>`,
      {
        unlock: () => rerender(g.adminUnlockAll()),
        reset: () => rerender(g.adminReset()),
        // 4.9.8c-13: erst das Gold-Master-Modell der Klasse laden, dann wechseln (nie ein Alt-Modell als Platzhalter)
        cls: (id) => { rerender('Schiff wird geladen …'); void g.adminSetShipReady(+id).then((m) => rerender(m)); },
        evo: (id) => { const p = ADMIN_EVO_PRESETS.find((x) => x.label === id); if (p) rerender(g.adminSetEvo(p.evo)); },
        evoOwn: () => rerender(g.adminSetEvo(null)),
        branch: (id) => { const [b, t] = id.split(':'); if ((EVO_BRANCHES as readonly string[]).includes(b)) rerender(g.adminSetEvo(withBranch(v.evo, b as EvoBranch, +t))); },
        fig: (id) => rerender(g.adminEquip('fig', id === 'keine' ? null : id)),
        gold: (id) => { if ((id === '1') !== c.gold) rerender(g.adminEquip('gold', null)); },
        fx: (id) => rerender(g.adminEquip('fx', id === 'aus' ? null : id)),
        day: () => rerender(g.adminTime('tag')),
        night: () => rerender(g.adminTime('nacht')),
        orkan: () => rerender(g.adminOrkan()),
        leaks: () => rerender(g.adminLeaks()),
        back,
      },
      back,
      { wide: true },
    );
  }

  /** 5.0a: Admin „Crew & Gacha“ – Briefe, Elite-Crew, Moral, Verwundung/Gefallen/Vertrag, Leck in Zone 3, Spieler-Simulator */
  showCrewAdmin(back: () => void, msg = '') {
    const g = this.game;
    const v = g.crewAdminView();
    if (!v) return;
    const re = (m = '') => this.keep(() => { this.showCrewAdmin(back, m); });
    const c = v.crew;
    const sim = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<button data-a="sim" data-id="${n}" aria-pressed="${v.sim === n}">${n}</button>`).join('');
    this.open(
      `<h2 class="fell">Crew &amp; Gacha (Admin)</h2>
      ${goldLine(g.playerGold, msg)}
      <p class="small soft">Werkzeug zum Ausprobieren: alles wirkt sofort auf deinen Spielstand (Briefe, Offiziere, Matrosen). Der Spieler-Simulator gilt nur für diese Sitzung.</p>
      <p class="small">Kaperbriefe <b>${fmtInt(v.letters)}</b> · Kaper-Münzen <b>${fmtInt(v.coins)}</b> · Schmuck <b>${v.trinkets}</b> · Offiziere <b>${v.officers}</b> · Moral <b>${esc(v.v?.moraleLabel ?? '–')}</b></p>
      <h3>Taverne</h3>
      <div class="row"><button class="secondary" data-a="letters">+100 Briefe &amp; Schmuck-Set</button><button class="secondary" data-a="elite">Volle Mythische/Elite-Crew + volle Matrosen</button></div>
      <h3>Mannschaft</h3>
      <div class="row">
        <button class="secondary" data-a="morale">Moral auf Legendär</button>
        <button class="secondary" data-a="wound">Test: Verwundung</button>
        <button class="secondary" data-a="fallen">Test: Gefallen</button>
        <button class="secondary" data-a="expire">Test: Vertrag ablaufend</button>
      </div>
      <h3>Schiff</h3>
      <div class="row"><button class="secondary" data-a="leak">Sofort-Leck Zone 3</button></div>
      <h3>Entern</h3>
      <div class="row"><button class="secondary" data-a="boardTest">Test: Enter-Übersicht öffnen (mit Loot &amp; verwundeter Crew)</button></div>
      <h3>8-Spieler-Verdrängung <span class="soft small">(Plätze ${c.size}: Spieler ${c.players} · Offiziere ${c.officers.length} · Matrosen ${c.sailors.length})</span></h3>
      <div class="opt"><span class="label">Spieler an Bord</span><div class="chips" role="group" aria-label="Spieler an Bord">${sim}</div></div>
      <div class="row"><button class="secondary" data-a="tavern">Taverne öffnen</button><button class="secondary" data-a="table">Kartentisch öffnen</button></div>
      <button class="primary" data-a="back">Zurück</button>`,
      {
        letters: () => re(g.adminCrew('letters')),
        elite: () => re(g.adminCrew('elite')),
        morale: () => re(g.adminCrew('morale')),
        wound: () => re(g.adminCrew('wound')),
        fallen: () => re(g.adminCrew('fallen')),
        expire: () => re(g.adminCrew('expire')),
        leak: () => re(g.adminCrew('leak')),
        boardTest: () => g.adminBoardingTest(() => this.showCrewAdmin(back)),
        sim: (id) => re(g.adminCrew('sim', +id)),
        tavern: () => this.showTavern(() => this.showCrewAdmin(back)),
        table: () => this.showCrewTable('stab', () => this.showCrewAdmin(back)),
        back,
      },
      back,
      { wide: true },
    );
  }

  /** 5.0b: Admin „Flotte, Gacha & UI“ – Vorräte, Mythische Zeremonie, Test-Armada, Expeditionen abschließen, Mehrspieler-Simulator (4 − N), Enter-Übersicht */
  showFleetAdmin(back: () => void, msg = '') {
    const g = this.game;
    const v = g.fleetAdminView();
    if (!v) return;
    const re = (m = '') => this.keep(() => { this.showFleetAdmin(back, m); });
    const me = () => this.showFleetAdmin(back);
    const sim = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<button data-a="sim" data-id="${n}" aria-pressed="${v.sim === n}">${n ? n : 'echt'}</button>`).join('');
    this.open(
      `<h2 class="fell">Flotte, Gacha &amp; UI (Admin)</h2>
      ${goldLine(g.playerGold, msg)}
      <p class="small soft">Werkzeug zum Ausprobieren: alles wirkt sofort auf deinen Spielstand. Der Mehrspieler-Simulator gilt nur für diese Sitzung.</p>
      <p class="small">Hartholz <b>${fmtInt(v.wood)}</b> · Kaperbriefe <b>${fmtInt(v.letters)}</b> · Armada <b>${v.ships}</b> Schiffe (${v.atSea} auf See) · Expeditionen <b>${v.running}</b> · Logbücher <b>${v.logs}</b></p>
      <h3>Vorräte</h3>
      <div class="row"><button class="secondary" data-a="riches">+250 000 Gold, +500 Holz &amp; +50 Kaperbriefe</button></div>
      <h3>Taverne</h3>
      <div class="row"><button class="secondary" data-a="mythic">Test: Mythische Gacha-Zeremonie sofort auslösen (inkl. Siegel-Durchbruch)</button></div>
      <h3>Armada</h3>
      <div class="row">
        <button class="secondary" data-a="armada">Test-Armada spawnen (1× Schaluppe 1/1/1, 1× Fregatte 3/3/3, 1× Leviathan 5/5/5 + Kapitäne &amp; Matrosen)</button>
        <button class="secondary" data-a="finish">Alle laufenden Expeditionen sofort abschließen</button>
      </div>
      <h3>Multiplayer-Schiffs-Simulator (1–8 Spielerschiffe → 4−N Formel) <span class="soft small">(jetzt ${v.players} Spielerschiff${v.players === 1 ? '' : 'e'} → ${v.cap} KI-Begleiter)</span></h3>
      <div class="opt"><span class="label">Spielerschiffe</span><div class="chips" role="group" aria-label="Spielerschiffe">${sim}</div></div>
      <h3>Entern</h3>
      <div class="row"><button class="secondary" data-a="boardTest">Test: Enter-Übersicht öffnen (mit Loot &amp; verwundeter Crew)</button></div>
      <div class="row"><button class="secondary" data-a="tavern">Taverne öffnen</button><button class="secondary" data-a="table">Kartentisch öffnen</button><button class="secondary" data-a="harbor">Hafenmeister öffnen</button></div>
      <button class="primary" data-a="back">Zurück</button>`,
      {
        riches: () => re(g.adminFleet('riches')),
        mythic: () => g.adminMythicCeremony(me),
        armada: () => re(g.adminFleet('armada')),
        finish: () => re(g.adminFleet('finish')),
        sim: (id) => re(g.adminFleet('sim', +id)),
        boardTest: () => g.adminBoardingTest(me),
        tavern: () => this.showTavern(me),
        table: () => this.showCrewTable('flotte', me),
        harbor: () => g.openHarborMaster('buy', me),
        back,
      },
      back,
      { wide: true },
    );
  }

  // ---------- Kaper-Übersicht nach dem Entern (5.0a-3) ----------

  /** „Schiff geentert!“: Beute, Zustand der Crew, Heilen einzeln oder gesammelt; „Weiter“ oder Esc schließt */
  showBoarding(report: BoardReport, back: () => void, msg = '') {
    const g = this.game, c = g.crewCmd, s = g.saveData;
    if (!s?.roster || !c.roster) { back(); return; }
    const re = (m = '') => this.keep(() => this.showBoarding(report, back, m));
    const done = (r: unknown, ok: string) => { if (typeof r === 'string') { re(r); return; } g.persist(); g.updateCrewHud(); re(ok); };
    this.open(
      boardingHtml({ cmd: c, report, gold: g.playerGold, t: s.meta.playTime, posts: postsOf(s.ship.tier), msg }),
      {
        healO: (_v, el) => done(c.healOfficer(el.dataset.id ?? ''), 'Verbunden und wieder auf dem Posten.'),
        healS: (_v, el) => done(c.healSailorOne(el.dataset.id ?? ''), 'Verbunden – wieder bei vollen Kräften.'),
        healOff: () => { const r = c.healGroup('officers'); done(r, `${r} Offiziere verbunden.`); },
        healSail: () => { const r = c.healGroup('sailors'); done(r, `${r} Matrosen verbunden.`); },
        healAll: () => { const r = c.healGroup('all'); done(r, `${r} Leute verbunden – alle bei vollen Kräften.`); },
        ok: back,
      },
      back,
      { wide: true, cls: 'crew-desk boarding' },
    );
    if (!msg) startCountUp(this.card);
  }

  // ---------- Beute nach dem Sieg ----------

  /** Persönliche Beute des Spielers nach einem Raid-Sieg (jeder Teilnehmer hat seinen eigenen Wurf), dazu die Besatzung */
  showRaidLoot(p: { island: string; boss: string; items: RaidLootItem[]; minutes: number; conquests: number }) {
    const g = this.game;
    const boss = Object.values(RAID_BOSSES).find((b) => b.id === p.boss);
    const rows = p.items.map((it) => {
      const r = RARITY[it.rarity];
      const what = it.kind === 'seal' || it.kind === 'shard' ? `${it.amount ?? 1} × ${it.label}` : it.kind === 'gold' ? `${fmtInt(it.amount ?? 0)} Gold` : it.kind === 'xp' ? `${fmtInt(it.amount ?? 0)} Erfahrung` : it.label;
      const tag = it.kind === 'sail' ? 'Segel (dauerhaft)' : it.kind === 'ornament' ? 'Verzierung (dauerhaft)' : it.kind === 'gear' ? 'Ausrüstung' : it.kind === 'warlord' ? 'Kriegsherren-Beute (Stufe 4)' : it.kind === 'seal' ? 'Siegel (zum Schmieden)' : it.kind === 'shard' ? 'Material' : it.kind === 'gold' ? 'Gold' : 'Erfahrung';
      return `<div class="slot crew" style="--c:${r.col}"><div class="slot-head"><b style="color:${r.col}">${r.mark} ${esc(what)}</b><span>${esc(tag)}</span></div>${it.fresh ? '' : '<div class="meta soft">Schon vorhanden – in Beutemarken getauscht.</div>'}</div>`;
    }).join('');
    this.open(
      `<h2 class="fell">${esc(p.island)} erobert!</h2>
      <p class="soft">${esc(boss?.name ?? 'Der Endboss')} ist gefallen. Deine <b>persönliche Beute</b> (nur für dich gewürfelt):</p>
      ${rows}
      <p class="note">⚑ ${esc(p.island)} gehört dir für ${p.minutes} Minuten aktiver Spielzeit${p.conquests > 1 ? ` (${p.conquests}. Eroberung)` : ''}: dein sicherer Hafen mit Werft und Truppen. Der Countdown steht auf der Weltkarte (M) und am Insel-Banner. Kommt die Rückeroberungs-Flotte, versenke sie, um die Besatzung zu verlängern.</p>
      <button class="primary" data-a="ok" data-focus>Weiter</button>`,
      { ok: () => g.resume() },
      () => g.resume(),
    );
  }

  // ---------- Belagerung (Raid) ----------

  /** Belagerung vorbereiten: Festung, die zwei Angriffswege, Flotte und Söldner-Eskorten; „Belagerung beginnen“ startet die Instanz */
  showRaid(def: IslandDef, mercs = 0, msg = '') {
    const g = this.game;
    const b = g.raidBriefing(def);
    if (!b) return;
    const F = FACTIONS[def.factionId ?? 'marine'];
    const back = () => g.resume();
    const room = Math.max(0, b.mercSlots);
    const m = Math.min(mercs, room);
    const cost = m * b.price;
    const re = (n = m, t = '') => this.keep(() => { this.showRaid(def, n, t); });
    this.open(
      `<h2 class="fell">Belagerung von ${esc(def.name)}</h2>
      <p class="soft">${esc(F.name)} · ${esc(F.epithet)} · Stufe <b>${b.level}</b> (du: Stufe ${b.playerLevel}) · Gold: <b>${fmtInt(g.playerGold)}</b>${msg ? ` · <b>${esc(msg)}</b>` : ''}</p>
      <p>${esc(b.access.reason)}</p>
      ${b.playerLevel + 3 < b.level ? `<p class="warn">Diese Festung ist weit über deiner Stufe. Ohne starke Flotte und Truppen wird es ein harter Kampf.</p>` : ''}
      <h3>Der Ablauf</h3>
      <p class="small"><b>1 · Seeschlacht:</b> Fünf stark gepanzerte Kriegsschiffe (eigene Segel- und Mannschaftswerte) bewachen die Zufahrt, Küstenbatterien feuern auf deine Flotte. Erst wenn die Wachflotte gefallen ist, werden die Landungszonen frei.</p>
      <div class="slot"><div class="slot-head"><b>Route A · Von See</b><span>kurz, wuchtig</span></div>
        <div class="meta">Seetor und beide Mauerflügel vor dem inneren Burghafen mit den Schiffskanonen <b>zusammenschießen</b> (sichtbare Trümmer, Rauch, Einsturz). Danach legst du an den Burgstegen an – direkt vor dem Burgtor. Wenige, dafür stark besetzte Burg.</div></div>
      <div class="slot"><div class="slot-head"><b>Route B · Landung im Flachland</b><span>lang, voller Gegner</span></div>
        <div class="meta">Am flachen Strand legen sofort mehrere Landungsbuchten an – ohne Mauern. Dann der lange Marsch durch <b>vier Viertel</b>: Strand &amp; Vorposten, Hafen- &amp; Kontorviertel, Marktplatz &amp; Kasernen-Barrikaden, Steiler Burgaufstieg. Viel mehr Gegner, Dachschützen und Straßensperren; der Lohn ist ein Viertel höher.</div></div>
      <h3>Die Verteidiger</h3>
      <p class="small"><b>Verbände:</b> dichte Formationen schwächerer Soldaten halten Viertel, Tor und Burghof (instanziert – ideal für deine Massentruppen). <b>Drei bis vier Hauptmänner</b> führen sie, stark gepanzert und mit Aura (Schlachtruf, Bollwerk, Eilmarsch, Feldscher). Im Burghof wartet der Endboss: <b>${esc(RAID_BOSSES[def.factionId ?? 'marine'].name)}</b> – ${esc(RAID_BOSSES[def.factionId ?? 'marine'].title)}. Er kämpft in zwei Phasen, markiert seine Angriffe mit roten Flächen am Boden und richtet sich nach der Bedrohung: wer ihm den meisten Schaden macht, zieht ihn auf sich.</p>
      <h3>Nach dem Sieg</h3>
      <p class="small">Die Insel gehört dir für <b>${OCCUPATION.minutes} Minuten aktiver Spielzeit</b>: deine Flagge weht, Wachen schreiten Stadt und Burg ab, Tribute fließen, der Hafen bietet Werft und Truppen. In den letzten 5 Minuten schickt ${esc(F.name)} eine Rückeroberungs-Flotte: versenke sie, und die Besatzung verlängert sich. Jeder Teilnehmer erhält seine <b>eigene Beute</b> (Boss-Stücke, Segel, Verzierungen) – dauerhaft.${b.conquests > 0 ? ` Du hast diese Festung schon <b>${b.conquests}×</b> erobert.` : ''}</p>
      <h3>Deine Flotte</h3>
      <p class="small">Flaggschiff und <b>${b.own}</b> eigene${b.own === 1 ? 's' : ''} Begleitschiff${b.own === 1 ? '' : 'e'}${m ? ` · <b>${m}</b> Söldner-Eskorte${m === 1 ? '' : 'n'} (${cost} Gold)` : ''}. Höchstens ${b.max} Begleitschiffe.</p>
      <div class="row">
        <button class="mini gilt" data-a="merc" ${room - m <= 0 || g.playerGold < cost + b.price ? 'disabled' : ''}>Söldner-Eskorte anheuern (+${b.price} Gold)</button>
        <button class="mini" data-a="unmerc" ${m <= 0 ? 'disabled' : ''}>Eine abbestellen</button>
      </div>
      <p class="small soft">Wer einen Kampf verliert, zieht sich zurück: das Flaggschiff kehrt zum Ausgangsort zurück, die Festung bleibt bestehen. Der erste Sieg zahlt voll${b.firstClear ? '' : ' (du hast diese Festung schon einmal erobert: die Wiederholung zahlt die Hälfte)'}.</p>
      <button class="primary" data-a="go" data-focus>Belagerung beginnen</button>
      <button class="secondary" data-a="back">Abbrechen</button>`,
      {
        merc: () => re(m + 1),
        unmerc: () => re(Math.max(0, m - 1)),
        go: () => { const err = g.beginRaid(def, m); if (err) re(m, err); },
        back,
      },
      back,
      { wide: true },
    );
  }

  // ---------- Gespräche und Läden ----------

  /** Gespräch mit einer Stadtbewohnerin/einem Stadtbewohner. done = gerade abgeschlossene Aufträge */
  /** Wohin „Auf Wiedersehen“ führt (Spiel oder Hafenmenü) */
  dialogExit: () => void = () => this.game.resume();

  showDialog(npc: TownNpcDef, done: QuestDef[] = [], msg = '') {
    const g = this.game;
    const exit = this.dialogExit;
    const qs = g.questSys;
    const save = g.saveData;
    if (!qs || !save) return;
    const offers = qs.available(npc.id);
    const running = save.progress.quests.map((p) => QUEST_BY_ID[p.id]).filter((q) => q && q.giver === npc.id);
    const line = npc.greet[Math.floor(Math.random() * npc.greet.length)];
    // 4.93-Audio: Figuren mit Sprachaufnahmen sprechen ihren Gruß (Text = Aufnahme, src/data/voiceLines.json)
    audio.npcLine(npc.id, line);
    const reward = (q: QuestDef) => [`${q.reward.gold} Gold`, `${q.reward.xp} EP`, `${q.reward.fame} Ruhm`, q.reward.sp ? `${q.reward.sp} Talentpunkt${q.reward.sp > 1 ? 'e' : ''}` : ''].filter(Boolean).join(' · ');
    const shopBtn: Record<ShopKind, string> = {
      smith: 'Waffen &amp; Rüstung ansehen', market: 'Proviant kaufen', shrine: 'Zum Faji-Schrein', shipyard: 'Zur Werft',
      tavern: `Rasten bis zum Morgen (${g.restPrice()} Gold)`, harbor: 'Seekarte &amp; Logbuch',
    };
    this.open(
      `<div class="dlg-head"><div class="dlg-face">${esc(npc.name[0])}</div><div><b>${esc(npc.name)}</b><span class="soft small">${esc(npc.title)}</span></div></div>
      ${done.map((q) => `<div class="dlg-done"><b>Auftrag erfüllt: ${esc(q.title)}</b><p class="dlg-line">„${esc(q.outro)}“</p><p class="small"><b>Belohnung:</b> ${reward(q)}</p></div>`).join('')}
      ${done.length ? '' : `<p class="dlg-line">„${esc(line)}“</p>`}
      ${msg ? `<p class="note">${esc(msg)}</p>` : ''}
      ${offers.map((q) => `<div class="slot${q.main ? ' main' : ''}"><div class="slot-head"><b>${esc(q.title)}</b><span>${q.main ? 'Hauptgeschichte' : 'Auftrag'}</span></div>
        <p class="dlg-line small">„${esc(qs.introOf(q))}“</p><p class="small soft">Belohnung: ${reward(q)}</p>
        <button class="mini gilt" data-a="accept" data-id="${q.id}">Annehmen</button></div>`).join('')}
      ${running.map((q) => { const st = qs.step(q!.id); return st ? `<p class="small soft">Laufend: <b>${esc(q!.title)}</b> – ${esc(st.text)}</p>` : ''; }).join('')}
      ${npc.shop ? `<button class="secondary" data-a="shop">${shopBtn[npc.shop]}</button>` : ''}
      ${npc.shop === 'tavern' ? '<button class="secondary" data-a="recruit">Rekrutierungstisch (Kaperbriefe &amp; Matrosen)</button>' : ''}
      ${npc.shop === 'tavern' ? `<div class="opt"><span class="label">Würfeln mit Baldo</span><div class="row">${[20, 50, 200].map((b) => `<button class="mini" data-a="dice" data-id="${b}">${b} Gold setzen</button>`).join('')}</div></div>` : ''}
      <button class="primary" data-a="bye" data-focus>Auf Wiedersehen</button>`,
      {
        accept: (id) => { g.acceptQuest(id); this.showDialog(npc, [], 'Auftrag angenommen! Das Ziel siehst du oben rechts.'); },
        shop: () => this.openShop(npc),
        dice: (id) => this.showDialog(npc, [], g.dice(+id)),
        recruit: () => this.showTavern(() => this.showDialog(npc, [])),
        bye: exit,
      },
      exit,
    );
  }

  /**
   * Begegnung auf See (4.5C): Schiffbrüchige oder Schmuggler-Rendezvous – Erzähltext und Auswahl. Jede Wahl ist ein Eintrag mit Titel, Erklärung und
   * Knopf (gesperrt mit Grund); `onPick` bekommt ihre Kennung, `onClose` gilt für „Später“ und Esc.
   */
  showEncounter(e: EncounterView, onPick: (id: string) => void, onClose: () => void) {
    const rows = e.choices.map((c) => `<div class="slot crew encounter-choice" style="--c:${c.kind === 'danger' ? '#C0392B' : e.color ?? '#E3B04B'}">
        <div class="slot-head"><b>${esc(c.label)}</b><span>${c.price !== undefined ? `${fmtInt(c.price)} Gold` : esc(c.tag ?? '')}</span></div>
        ${c.sub ? `<div class="meta">${esc(c.sub)}</div>` : ''}
        ${c.disabled ? `<div class="meta soft">${esc(c.disabled)}</div>` : ''}
        <button class="mini ${c.kind === 'danger' ? 'red' : 'gilt'}" data-a="pick" data-id="${esc(c.id)}" ${c.disabled ? 'disabled' : ''}>${esc(c.button ?? 'Wählen')}</button></div>`).join('');
    this.open(
      `<p class="kicker">${esc(e.kicker)}</p><h2 class="fell">${esc(e.title)}</h2>
      <p class="dlg-line">${esc(e.text)}</p>
      ${e.info ? `<p class="soft small">${esc(e.info)}</p>` : ''}
      ${e.msg ? `<p class="note">${esc(e.msg)}</p>` : ''}
      ${rows}
      <button class="secondary" data-a="close" data-focus>${esc(e.closeLabel ?? 'Später')}</button>`,
      { pick: (id) => onPick(id ?? ''), close: () => onClose() },
      onClose,
      { wide: true },
    );
  }

  /** 4.7A: Wahl ohne Ausweg (Einführung: erste Faji-Kunst) */
  showChoice(v: { kicker: string; title: string; text: string; choices: { id: string; label: string; sub: string; tag?: string; color: string; button: string }[] }, onPick: (id: string) => void) {
    const rows = v.choices.map((c) => `<div class="slot crew encounter-choice" style="--c:${c.color}">
        <div class="slot-head"><b>${esc(c.label)}</b><span>${esc(c.tag ?? '')}</span></div>
        <div class="meta">${esc(c.sub)}</div>
        <button class="mini gilt" data-a="pick" data-id="${esc(c.id)}">${esc(c.button)}</button></div>`).join('');
    this.open(
      `<p class="kicker">${esc(v.kicker)}</p><h2 class="fell">${esc(v.title)}</h2>
      <p class="dlg-line">${esc(v.text)}</p>
      ${rows}`,
      { pick: (id) => onPick(id ?? '') },
      null,
      { wide: true },
    );
  }

  /**
   * 4.7E: Rat der Gesandten – fünf Teams (Gesandter, Leitspruch, Lage im Krieg der Mächte) und der versiegelte Marine-Pfad. Die Wahl führt zuerst in
   * den Bestätigungs-Dialog (`showPledgeConfirm`); „Bedenkzeit“ schließt den Rat, der Auftrag bleibt offen.
   */
  showCouncil(cards: CouncilCard[], onPick: (id: string) => void, onLater: () => void, msg = '') {
    const rows = cards.map((c) => `<div class="slot council-card${c.locked ? ' locked' : ''}" style="--c:${c.color}">
        <div class="slot-head"><b style="color:${c.color}">${esc(c.name)}</b><span>${esc(c.epithet)}</span></div>
        <div class="meta council-envoy">${esc(c.envoy)}</div>
        <p class="council-motto">„${esc(c.motto)}“</p>
        <div class="meta">${esc(c.pitch)}</div>
        ${c.strengths ? `<div class="meta council-strengths">${esc(c.strengths)}</div>` : ''}
        ${c.situation ? `<div class="meta soft">Lage: ${esc(c.situation)}</div>` : ''}
        ${c.locked ? `<div class="meta council-lock"><b>Versiegelt:</b> ${esc(c.lockText)}</div>` : `<button class="mini gilt" data-a="pick" data-id="${esc(c.id)}">${esc(c.name)} die Treue schwören …</button>`}
      </div>`).join('');
    this.open(
      `<p class="kicker">Ratssaal von Ankerglück</p><h2 class="fell">Der Rat der Gesandten</h2>
      <p class="dlg-line">Fünf Gesandte, fünf Banner, ein Schwur: Wähle das Team, für das du von nun an segelst. Die Wahl gilt für immer.</p>
      ${msg ? `<p class="note">${esc(msg)}</p>` : ''}
      <div class="council-grid">${rows}</div>
      <button class="secondary" data-a="later" data-focus>Bedenkzeit erbitten</button>`,
      { pick: (id) => onPick(id ?? ''), later: () => onLater() },
      onLater,
      { wide: true, cls: 'council' },
    );
  }

  /** 4.7E: Bestätigung des Schwurs – einmalige, dauerhafte Entscheidung (Text `PLEDGE_TEXT`) mit den Folgen in Klartext */
  showPledgeConfirm(c: CouncilCard, campaign: string, onYes: () => void, onNo: () => void) {
    const [head, rest] = PLEDGE_TEXT.split(' — ');
    this.open(
      `<p class="kicker">Rat der Gesandten · Schwur</p><h2 class="fell" style="color:${c.color}">Treue zu ${esc(c.name)}?</h2>
      <div class="pledge-warn" style="--c:${c.color}" role="alert"><b>${esc(head)}</b> — ${esc(rest)}</div>
      <ul class="pledge-list">
        <li>Kriegsschiffe, Hafenwachen, Trupps und Inseln von ${esc(c.name)} sind deine Verbündeten (grün im Zielfenster) – deine Kanonen, Kombos, Formen, Geistes-Faji und Ultimates fügen ihnen keinen Schaden zu.</li>
        <li>Wer mit ${esc(c.name)} im Krieg liegt, ist dein Feind.</li>
        <li>Funksprüche rufen dich zu Live-Kriegs-Einsätzen: Insel-Verteidigung, Invasion, Konvoi-Geleitschutz, Nachschub-Sabotage.</li>
        <li>Die Hauptkampagne „${esc(campaign)}“ beginnt.</li>
        <li>Ein Teamwechsel ist danach nicht mehr möglich.</li>
      </ul>
      <div class="row"><button class="secondary" data-a="no" data-focus>Zurück zum Rat</button><button class="danger" data-a="yes">Ich schwöre ${esc(c.name)} die Treue</button></div>`,
      { yes: () => onYes(), no: () => onNo() },
      onNo,
      { cls: 'pledge' },
    );
  }

  /** Erzähltafel für Kapitelanfänge und das Ende */
  showStory(title: string, text: string, done: () => void) {
    this.open(
      `<div class="story"><p class="kicker">Sturmkrone</p><h2 class="fell">${esc(title)}</h2><p class="dlg-line">${esc(text)}</p></div>
      <button class="primary" data-a="go" data-focus>Weiter</button>`,
      { go: done },
      done,
    );
  }

  // ---------- Hafen (direkt vom Schiff aus, wie in 1.0) ----------

  private harborDef: IslandDef | null = null;
  showHarbor(msg = '', def: IslandDef | null = this.harborDef) {
    const g = this.game;
    const s = g.saveData;
    const qs = g.questSys;
    if (!s || !qs) return;
    this.harborDef = def;
    const town = !def || def.kind === 'town';
    const back = () => this.showHarbor();
    const mark = (id: string) => qs.available(id).length ? ' <b class="pip">!</b>' : s.progress.quests.some((p) => { const st = qs.step(p.id); return st?.type === 'talk' && st.npc === id; }) ? ' <b class="pip ok">?</b>' : '';
    // 4.7E: nach dem Gespräch mit dem Bürgermeister öffnet sich der Rat der Gesandten von selbst
    if (g.takeCouncilDue()) { g.openCouncil(back); return; }
    const council = g.councilPending() && (!def || def.id === 'ankerglueck' || def.kind === 'town');
    this.open(
      `<h2 class="fell">Hafen von ${esc(def?.name ?? 'Ankerglück')}</h2>
      ${goldLine(g.playerGold, msg)}
      ${this.harborRepNote()}
      ${def && g.islandOccupation(def.id) ? `<p class="note">⚑ <b>In deiner Hand</b> · noch ${esc(g.islandOccupation(def.id)!.text)}. Sicherer Hafen: Werft, Läden und Rast stehen dir offen.</p>` : ''}
      ${town ? `<h3>Bewohner</h3>
      <div class="grid2">${TOWN_NPCS.map((n) => `<button class="secondary" data-a="talk" data-id="${n.id}">${esc(n.name)}${mark(n.id)}<small>${esc(n.title)}</small></button>`).join('')}</div>` : `<p class="dlg-line">${esc(def?.info ?? '')}</p>`}
      <h3>Läden</h3>
      <div class="grid2">
        <button class="secondary" data-a="yard">Werft</button>
        <button class="secondary" data-a="tavern">Taverne Ankerglück${g.crewCmd.hudView()?.alert ? ' <b class="pip">!</b>' : ''}<small>Kaperbriefe, Matrosen</small></button>
        <button class="secondary" data-a="crew">Kartentisch<small>Offiziere, Moral</small></button>
        <button class="secondary" data-a="smith">Schmiede</button>
        <button class="secondary" data-a="market">Markt</button>
        <button class="secondary" data-a="kontor">Kontor (Handel)</button>
        <button class="secondary" data-a="shrine">Faji-Schrein</button>
        <button class="secondary" data-a="rest">Rasten (${g.restPrice()} Gold)</button>
      </div>
      ${council ? '<button class="primary" data-a="council">Rat der Gesandten – Team wählen (einmalig)</button>' : ''}
      <button class="secondary" data-a="rep">Ruf &amp; Ehre</button>
      <button class="secondary" data-a="ashore">An Land gehen und durch die Stadt laufen</button>
      <button class="primary" data-a="leave" data-focus>Ablegen</button>`,
      {
        talk: (id) => { const n = TOWN_NPCS.find((x) => x.id === id); if (n) { this.dialogExit = back; g.talkInHarbor(n); } },
        yard: () => this.showShipyard('', back),
        smith: () => this.showSmith(back),
        market: () => this.showMarket(back),
        kontor: () => this.showKontor(back),
        tavern: () => this.showTavern(back),
        crew: () => this.showCrewTable('stab', back),
        shrine: () => this.showShrine(back),
        rest: () => this.showHarbor(g.rest()),
        rep: () => this.showReputation(back),
        council: () => g.openCouncil(back),
        ashore: () => { g.resume(); g.world.goAshore(); },
        leave: () => { g.resume(); g.world.castOff(); },
      },
      () => g.resume(),
      { wide: true },
    );
  }

  /** Hinweis im Hafenmenü: Ansehen bei der Hafenmacht und Rabatt */
  private harborRepNote(): string {
    const h = this.game.harborStanding();
    if (!h) return '';
    const parts = [h.surcharge > 0 ? `<b class="gate">Schwarzmarkt: ${Math.round(h.surcharge * 100)} % Aufschlag auf alles</b>` : h.discount > 0 ? `${Math.round(h.discount * 100)} % Rabatt auf Werft, Munition, Truppen, Heuer, Bett und Waren` : 'Mit mehr Ansehen und Ehre gibt es Hafenrabatt (bis −25 %)'];
    if (h.blueprints > 0) parts.push(`Baupläne: Werft −${Math.round(h.blueprints * 100)} %`);
    return `<p class="note"><b style="color:${h.color}">${esc(h.name)}</b> · ${esc(h.tier)} · ${parts.join(' · ')}</p>`;
  }

  // ---------- Ruf & Ehre ----------

  showReputation(back: () => void, msg = '') {
    const g = this.game;
    const v = g.reputationView();
    const bar = (st: number) => `<span class="repbar" aria-hidden="true"><i style="left:${Math.round((st + 100) / 2)}%"></i></span>`;
    const rows = v.rows.map((r) => `<div class="slot rep" style="--c:${r.color}">
      <div class="slot-head"><b style="color:${r.color}">${esc(r.name)}</b><span>${esc(r.tier)} (${r.standing > 0 ? '+' : ''}${r.standing})</span></div>
      ${bar(r.standing)}
      <div class="meta">Ehre ${r.honor} · ${esc(r.title)}${r.discount > 0 ? ` · Hafenrabatt ${Math.round(r.discount * 100)} %` : ''}${r.id === 'marine' && v.service ? ' · <b>Dienststatus</b>: Marine-Schiffe helfen dir, Weißwacht ist dein Stützpunkt' : ''}${r.bounty > 0 ? ` · <b class="warn">Kopfgeld ${fmtInt(r.bounty)} Gold</b>` : ''}</div>
      ${r.bounty > 0 ? `<button class="mini gilt" data-a="pay" data-id="${r.id}" ${g.inHarbor && v.gold >= r.bounty ? '' : 'disabled'}>Kopfgeld bezahlen (${fmtInt(r.bounty)} Gold)${g.inHarbor ? '' : ' – nur im Hafen'}</button>` : ''}
    </div>`).join('');
    this.open(
      `<h2 class="fell">Ruf &amp; Ehre</h2>
      ${goldLine(v.gold, msg)}
      <p class="small soft">Wer in einer Seeschlacht an der Grenze nur <b>eine</b> Seite beschießt, ergreift Partei und gewinnt Ehre und Ansehen. Wer <b>beide</b> Seiten angreift, erntet den größten Loot, verliert aber überall Ansehen und wird von Kopfgeldjägern und der Marine gejagt. Ab „Freundlich“ passieren dich die Schiffe einer Macht in ihrem Sektor friedlich, im Hafen gibt es Rabatt.</p>
      ${rows}
      ${this.worldPowerHtml()}
      <h3>Seeschlachten &amp; Baupläne</h3>
      <p class="small">Miterlebt: <b>${v.battles.joined}</b> · Partei ergriffen: <b>${v.battles.sided}</b> · Beide Seiten: <b>${v.battles.both}</b></p>
      <p class="small">${v.blueprints.length ? `Baupläne: ${v.blueprints.map((b) => esc(FACTIONS[b.replace('bauplan_', '') as FactionId]?.name ?? b)).join(', ')} · Werft −${Math.round(v.blueprintDiscount * 100)} %` : 'Noch keine Baupläne erbeutet (Doppelspiel in einer Seeschlacht bringt sie).'}</p>
      ${v.log.length ? `<h3>Letzte Taten</h3>${v.log.map((l) => `<p class="small soft">${esc(l.text)}</p>`).join('')}` : ''}
      <button class="primary" data-a="back" data-focus>Zurück</button>`,
      {
        pay: (id) => this.showReputation(back, g.payBounty(id as FactionId)),
        wacc: (id) => this.keep(() => this.showReputation(back, g.acceptWarContract(id))),
        wdrop: (id) => this.keep(() => this.showReputation(back, g.abandonWarContract(id))),
        back,
      },
      back,
      { wide: true },
    );
  }

  /** Kriegsaufträge (4.5B): eigene Aufträge mit Fortschritt, darunter die Angebote der Mächte (nach Entfernung) und die eigenen Kriegspunkte */
  private warOrdersHtml(): string {
    const v = this.game.warContractsView();
    if (!v) return '';
    const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const lohn = (r: { gold: number; seals: number; honor: number; standing: number }, client: string) =>
      `${fmtInt(r.gold)} Gold${r.seals ? ` · ${r.seals} Boss-Siegel` : ''} · Ehre +${r.honor} · ${esc(client)} +${r.standing} Ansehen`;
    const STATUS = { aktiv: 'läuft', erfuellt: 'erfüllt', gescheitert: 'gescheitert', aufgegeben: 'aufgegeben' } as const;
    const progress = (c: (typeof v.mine)[number]) =>
      c.kind === 'abfangen' ? `Transporter versenkt: ${c.done}/${c.goal}`
        : c.kind === 'blockade' ? (c.done >= c.goal ? 'Geliefert' : 'Lieferung offen: 6 Medizin oder 8 Kanonenstahl vor den Hafen bringen')
          : `Kriegspunkte: ${c.merit}/${c.need}`;
    const mine = v.mine.map((c) => `<div class="slot rep war-order ${c.status}" style="--c:${c.clientColor}">
      <div class="slot-head"><b>${esc(c.title)}</b><span>${STATUS[c.status]}${c.status === 'aktiv' ? ` · noch ${clock(c.left)} · ${fmtDist(c.dist)}` : ''}</span></div>
      <div class="meta">Für ${esc(c.clientName)}${c.side ? ` (${c.side === 'angreifer' ? 'Angreifer' : 'Verteidiger'})` : ''} · ${esc(progress(c))}${c.note ? `<br>${esc(c.note)}` : ''}<br>Lohn: ${lohn(c.reward, c.clientName)}</div>
      ${c.status === 'aktiv' ? `<button class="mini" data-a="wdrop" data-id="${esc(c.id)}">Aufgeben</button>` : ''}
    </div>`).join('');
    const offers = v.offers.map((o) => `<div class="slot rep war-order" style="--c:${o.clientColor}">
      <div class="slot-head"><b>${esc(o.title)}</b><span>${fmtDist(o.dist)}</span></div>
      <div class="meta">Auftraggeber: <b style="color:${o.clientColor}">${esc(o.clientName)}</b>${o.opponent ? ` · gegen ${esc(o.opponentName)}` : ''}<br>${esc(o.text)}<br>Lohn: ${lohn(o.reward, o.clientName)}</div>
      <button class="mini gilt" data-a="wacc" data-id="${esc(o.offerId)}" ${o.blocked ? 'disabled' : ''}>Annehmen</button>${o.blocked ? ` <span class="small soft">${esc(o.blocked)}</span>` : ''}
    </div>`).join('');
    const merit = v.merit.length ? `<p class="small">Deine Kriegspunkte: ${v.merit.map((m) => `<b style="color:${m.color}">${esc(m.name)} ${fmtInt(m.kp)}</b>`).join(' · ')}</p>` : '';
    return `<h3>Kriegsaufträge</h3>
      <p class="small soft">Die Mächte zahlen für Hilfe in ihren Kriegen: Kommandoschiffe und Nachschub-Transporter versenken, an Land um Hafen-Barrikade, Marktplatz und Garnisons-Hof kämpfen, Blockaden brechen. Jede Tat bringt sofort Kriegspunkte (Gold und Ansehen), ein erfüllter Auftrag den großen Lohn. Höchstens ${v.max} Aufträge zugleich.</p>
      ${merit}${mine}${offers || (mine ? '' : '<p class="small soft">Gerade bietet keine Macht einen Auftrag an – sobald eine Armada ausläuft oder eine Insel belagert wird, gibt es Arbeit.</p>')}`;
  }

  /** Weltlage der Mächte (4.5A): wer hält wie viele Inseln, wer führt Krieg, wer handelt, wer ist Hegemon */
  private worldPowerHtml(): string {
    const v = this.game.worldPowerView();
    if (!v) return '';
    const list = (a: string[]) => a.map((x) => esc(x)).join(', ');
    const nw = (k: number, one: string, many: string) => `${fmtInt(k)} ${k === 1 ? one : many}`;
    const rows = v.rows.map((r) => {
      const ties: string[] = [];
      if (r.allies.length) ties.push(`Bündnis: ${list(r.allies)}`);
      if (r.coalition.length) ties.push(`Koalition mit ${list(r.coalition)}`);
      if (r.pacts.length) ties.push(`Handelspakt: ${list(r.pacts)}`);
      if (r.rivals.length) ties.push(`Rivalen: ${list(r.rivals)}`);
      if (r.armadas) ties.push(`${r.armadas} Armada${r.armadas > 1 ? 's' : ''} auf See`);
      // das Kriegs-Schild steht in eigener Zeile (sonst bleibt beim Umbruch ein einzelner Trennpunkt am Zeilenende hängen)
      const head = r.war.length ? `<b class="warn">Krieg gegen: ${list(r.war)}</b>${ties.length ? '<br>' : ''}` : `Kein Krieg${ties.length ? ' · ' : ''}`;
      return `<div class="slot rep" style="--c:${r.color}">
      <div class="slot-head"><b style="color:${r.color}">${esc(r.name)}${r.hegemon ? ' · <span class="warn">Hegemon</span>' : ''}</b><span>${nw(r.islands, 'Insel', 'Inseln')}${r.megas ? ` · ${r.megas} Mega` : ''} · ${Math.round(r.share * 100)} % der Ressourcen</span></div>
      <div class="meta">${head}${ties.join(' · ')}<br>Kriegskasse ${fmtInt(r.gold)} Gold · Kanonenstahl ${fmtInt(r.steel)} · Hartholz ${fmtInt(r.wood)}</div>
    </div>`;
    }).join('');
    const co = v.coalitions.map((c) => `<p class="small"><b>Koalition</b> gegen ${esc(c.against.replace(/^Die /, 'die '))}: ${list(c.members)}</p>`).join('');
    return `<h3>Weltlage der Mächte</h3>
      <p class="small soft">Die Mächte führen eigene Kriege um Rohstoffe, Meerengen und Mega-Inseln. Eroberte Inseln wechseln Flagge, Wachen und Hafenherrn; wer belagert wird, zahlt Kriegspreise. Bündnispartner ziehen gemeinsam in den Krieg und schicken einander Entsatzflotten. ${v.battles ? `Laufende Großschlachten: ${v.battles}. ` : ''}${v.sieges ? `Belagerungen: ${v.sieges}.` : ''}</p>
      ${this.warOrdersHtml()}
      ${co}${rows}
      <p class="small soft">Bisher: ${nw(v.stats.wars, 'Krieg', 'Kriege')}, ${nw(v.stats.battles, 'Großschlacht', 'Großschlachten')}, ${nw(v.stats.conquests, 'Eroberung', 'Eroberungen')}, ${nw(v.stats.pacts, 'Handelspakt', 'Handelspakte')}, ${nw(v.stats.alliances ?? 0, 'Bündnis', 'Bündnisse')}, ${nw(v.stats.ceasefires, 'Waffenstillstand', 'Waffenstillstände')}.</p>`;
  }

  showLoot(back: () => void) {
    const g = this.game;
    const s = g.saveData;
    if (!s) return;
    const re = () => this.keep(() => { this.showLoot(back); });
    const got = ACHIEVEMENTS.filter((a) => s.progress.flags[`ach_${a.id}`]).length;
    this.open(
      `<h2 class="fell">Talismane &amp; Erfolge</h2>
      <h3>Talismane (${s.gear.trinkets.length}/${TRINKETS.length})</h3>
      <p class="soft small">Ein Talisman kann angelegt sein. Legenden, Bosse, Ruinen, Geisterschiffe und Schätze lassen welche fallen.</p>
      ${s.gear.trinkets.length ? s.gear.trinkets.map((id) => { const t = TRINKET_BY_ID[id]; if (!t) return ''; const r = RARITY[t.rarity]; const on = s.gear.trinket === id; return `<div class="slot crew" style="--c:${r.col}"><div class="slot-head"><b>${r.mark} ${esc(t.n)}${on ? ' ✓' : ''}</b><span style="color:${r.col}">${r.n}</span></div><div class="meta">${esc(t.d)}</div>${on ? '' : `<button class="mini gilt" data-a="eq" data-id="${id}">Anlegen</button>`}</div>`; }).join('') : '<p class="soft">Noch keine gefunden.</p>'}
      <h3>Erfolge (${got}/${ACHIEVEMENTS.length})</h3>
      <div class="ach">${ACHIEVEMENTS.map((a) => { const ok = !!s.progress.flags[`ach_${a.id}`]; const p = a.prog ? a.prog(s) : ok ? 1 : 0; return `<div class="ach-i${ok ? ' ok' : ''}"><b>${ok ? '🏆' : '🔒'} ${esc(a.n)}</b><span>${esc(a.d)}</span>${ok ? '' : gaugeHtml(p)}</div>`; }).join('')}</div>
      <button class="primary" data-a="back" data-focus>Zurück</button>`,
      { eq: (id) => { g.equipTrinket(id); re(); }, back },
      back,
      { wide: true },
    );
  }

  showRanking(back: () => void) {
    const g = this.game;
    const s = g.saveData;
    if (!s) return;
    const rows = g.rankList();
    const myPlace = rows.findIndex((r) => r.me) + 1;
    const hostile = hostileLegends(s.player.faction);
    this.open(
      `<h2 class="fell">Rangliste der Legenden</h2>
      <p class="soft">Du stehst auf <b>Platz ${myPlace}</b> von ${rows.length} der ${s.player.faction === 'pirat' ? 'Piraten' : 'Marine'}. Besiege Legenden, um aufzusteigen.</p>
      <ol class="rank">${rows.map((r) => `<li class="${r.me ? 'me' : ''}"><b>${esc(r.n)}</b><span>${esc(r.t)} · Stufe ${r.lvl}</span><em>${fmtInt(r.ruhm)} Ruhm</em></li>`).join('')}</ol>
      <h3>Gesuchte Legenden</h3>
      ${hostile.map((l) => { const b = s.legends.includes(l.id); const home = g.world.islandDefs.find((i) => i.id === l.home); return `<div class="slot legend${b ? ' beaten' : ''}" style="--c:${l.col}"><div class="slot-head"><b>${esc(l.n)}</b><span>${b ? 'Besiegt ✓' : `Stufe ${l.lvl}`}</span></div><div class="meta"><i>${esc(l.t)}</i> · ${l.faction === 'pirat' ? 'Piratin/Pirat' : 'Marine'} · kreuzt bei ${esc(home?.name ?? '?')}<br>${esc(l.bio)}</div></div>`; }).join('')}
      ${s.progress.done.includes('k1') ? '' : '<p class="note">Die Legenden nehmen dich erst ernst, wenn du Kapitel 1 abgeschlossen hast.</p>'}
      <button class="primary" data-a="back" data-focus>Zurück</button>`,
      { back },
      back,
      { wide: true },
    );
  }

  /** Laden öffnen; back führt zurück (Standard: das alte Gesprächsmenü) */
  openShop(npc: TownNpcDef, backTo?: () => void) {
    const back = backTo ?? (() => this.showDialog(npc));
    switch (npc.shop) {
      case 'smith': this.showSmith(back); break;
      case 'market': this.showMarket(back); break;
      case 'shrine': this.showShrine(back); break;
      case 'shipyard': this.showShipyard('', back); break;
      case 'tavern': this.showDialog(npc, [], this.game.rest()); break;
      case 'harbor': this.hide(); this.game.resume(); this.game.openWorldMap(); break;
    }
  }

  private shopHead(title: string, msg: string) {
    return `<h2 class="fell">${title}</h2>${goldLine(this.game.playerGold, msg)}`;
  }

  showSmith(back: () => void, msg = '') {
    const g = this.game;
    const s = g.saveData;
    if (!s) return;
    const re = (m: string) => this.keep(() => { this.showSmith(back, m); });
    const row = (n: string, stat: string, price: number, tier: number, needRank: number, owned: boolean, worn: boolean, a: string, i: number) => {
      const gate = owned ? '' : g.gateText(tier as 1 | 2 | 3 | 4 | 5, needRank);
      return `<div class="slot"><div class="slot-head"><b>${esc(n)}${worn ? ' ✓' : ''}</b><span>${owned ? (worn ? 'Angelegt' : 'Überholt') : tier >= 5 ? 'schmiedbar' : tier >= 4 ? 'nur Beute' : `${fmtInt(price)} Gold`}</span></div>
      <div class="meta">${tierBadge(tier, { rank: RANKS[s.player.faction][Math.max(needRank, TIER_DEFS[tier as 1 | 2 | 3 | 4 | 5].rankMin)] })} ${stat}${gate ? ` · <span class="gate">${esc(gate)}</span>` : ''}</div>
      ${owned || tier >= 4 ? '' : `<button class="mini gilt" data-a="${a}" data-id="${i}" ${gate ? 'disabled' : ''}>Kaufen</button>`}</div>`;
    };
    const wl = WEAPON_LINES[s.player.style];
    const wv = g.craftWeaponView();
    const wIdx = WEAPONS.length - 1;
    const weaponForge = wv ? `<div class="slot"><div class="slot-head"><b>${esc(wl.names[wIdx] ?? WEAPONS[wIdx].n)}</b><span>${s.gear.weapon >= wIdx ? 'Angelegt' : 'Relikt'}</span></div>
      <div class="meta">${tierBadge(5)} ${wl.stat(WEAPONS[wIdx], wIdx)}<br>Schmiedekosten: ${WEAPON_RECIPE.seals} Boss-Siegel (beliebige Macht) · ${WEAPON_RECIPE.shards} ${SHARD_NAME} · ${fmtInt(WEAPON_RECIPE.gold)} Gold · Rang „${esc(RANKS[s.player.faction][WEAPON_RECIPE.rank])}“${wv.reason && s.gear.weapon < wIdx ? ` · <span class="gate">${esc(wv.reason)}</span>` : ''}</div>
      ${s.gear.weapon >= wIdx ? '' : `<button class="mini gilt" data-a="forgew" ${wv.reason ? 'disabled' : ''}>Schmieden</button>`}</div>` : '';
    const purse = g.sealPurse();
    const forgeRows = (Object.keys(FACTIONS) as FactionId[]).map((f) => {
      const set = SETS.find((x) => x.id === bossSetId(f));
      if (!set) return '';
      const rows = BOSS_PIECES.filter((c) => (set.pieces as Record<string, unknown>)[c]).map((c) => {
        const id = `${set.id}_${c}`;
        const v = g.craftView(id);
        const d = EQUIP_BY_ID[id];
        if (!v || !d) return '';
        const r = v.recipe;
        return `<div class="slot-head"><span>${esc(CAT_LABEL[c])}: ${esc(d.n)} <small class="soft">${r.seals} Siegel · ${r.shards} Splitter · ${fmtInt(r.gold)} Gold · Ehre ${r.honor}${v.reason && !v.owned ? ` · <span class="gate">${esc(v.reason)}</span>` : ''}</small></span>${v.owned ? '<span>besitzt du</span>' : `<button class="mini gilt" data-a="forge" data-id="${id}" ${v.reason ? 'disabled' : ''}>Schmieden</button>`}</div>`;
      }).join('');
      return `<div class="slot"><div class="slot-head"><b>${esc(set.n)}</b><span>${sealsOf(purse, f)} Siegel · ${esc(FACTIONS[f].name)}</span></div>${rows}</div>`;
    }).join('');
    this.open(
      `${this.shopHead('Schmiede', msg)}
      <h3>${wl.title}</h3><p class="small soft">${wl.flavor}</p>${WEAPONS.slice(0, -1).map((w, i) => row(wl.names[i] ?? w.n, wl.stat(w, i), w.price, w.tier, w.rank, i <= s.gear.weapon, i === s.gear.weapon, 'wpn', i)).join('')}${weaponForge}
      <h3>Rüstung</h3>${ARMOR.map((a, i) => row(a.n, [a.hp ? `+${a.hp} Leben` : '', a.armor ? `Rüstung ${a.armor}` : ''].filter(Boolean).join(' · ') || 'Grundkleidung', a.price, a.tier, a.rank, i <= s.gear.armor, i === s.gear.armor, 'arm', i)).join('')}
      <p class="small soft">Dein altes Stück nimmt Grete für den halben Preis in Zahlung. Stufe 4 gibt es nur als Beute, Stufe 5 nur durch Schmieden.</p>
      <h3>Relikt-Schmiede</h3>
      <p class="small soft">Jeder Endboss lässt sicher Boss-Siegel seiner Macht und ${SHARD_NAME} fallen. Damit schmiedet Grete gezielt ein Stück, wenn der Zufall es verweigert. Du trägst ${purse.shards} ${SHARD_NAME}.</p>
      ${forgeRows}
      <button class="primary" data-a="back">Zurück</button>`,
      { wpn: (id) => re(g.buyGear('weapon', +id)), arm: (id) => re(g.buyGear('armor', +id)), forge: (id) => re(g.craftBossPiece(id)), forgew: () => re(g.craftWeapon()), back },
      back,
      { wide: true },
    );
  }

  /** Kontor: Handelswaren des Hafens mit Vorrat, Preisen, Trend und Fracht; Frachtraum, Sold und die Preisübersicht der besuchten Häfen */
  showKontor(back: () => void, msg = '') {
    const g = this.game;
    const v = g.kontorView();
    if (!v) return;
    const re = (m = '') => this.keep(() => { this.showKontor(back, m); });
    const ROLE: Record<string, string> = { produce: 'Überschuss', normal: '', demand: 'Gefragt' };
    const TREND = { billig: '<b class="trend down" title="günstig: hier kaufen">▼ günstig</b>', normal: '<b class="trend">▬</b>', teuer: '<b class="trend up" title="teuer: hier verkaufen">▲ teuer</b>' } as const;
    const full = v.cargo.used >= v.cargo.cap - 0.01;
    const t = v.tariff;
    const rows = v.rows.map((r) => {
      const d = r.def;
      const profit = r.have ? Math.round((r.sell - r.avgCost) * r.have) : 0;
      const emb = r.embargo;
      return `<div class="slot kontor-row${r.war ? ' war' : ''}"><div class="slot-head"><b>${d.icon} ${esc(d.n)}${ROLE[r.role] ? ` <small class="role ${r.role}">${ROLE[r.role]}</small>` : ''}${r.war ? ' <small class="role war">Kriegsware</small>' : ''}${emb ? ' <small class="role war">Embargo</small>' : ''}</b><span>${TREND[r.trend]}</span></div>
        <div class="meta">Vorrat <b>${fmtInt(r.stock)}</b> · Kauf <b>${fmtInt(r.buy)}</b> · Verkauf <b>${fmtInt(r.sell)}</b> Gold · Platz je Stück ${String(d.vol).replace('.', ',')}${r.have ? ` · <b>An Bord ${r.have}</b> (Ø ${fmtInt(Math.round(r.avgCost))}, ${profit >= 0 ? 'Gewinn' : 'Verlust'} ${fmtInt(Math.abs(profit))})` : ''}</div>
        <div class="row"><button class="mini gilt" data-a="buy" data-id="${d.id}|1" ${emb || full || r.stock < 1 ? 'disabled' : ''}>+1</button><button class="mini gilt" data-a="buy" data-id="${d.id}|10" ${emb || full || r.stock < 1 ? 'disabled' : ''}>+10</button><button class="mini gilt" data-a="buy" data-id="${d.id}|9999" ${emb || full || r.stock < 1 ? 'disabled' : ''}>Max</button>
        <button class="mini" data-a="sell" data-id="${d.id}|1" ${emb || r.have < 1 ? 'disabled' : ''}>−1</button><button class="mini" data-a="sell" data-id="${d.id}|10" ${emb || r.have < 1 ? 'disabled' : ''}>−10</button><button class="mini" data-a="sell" data-id="${d.id}|9999" ${emb || r.have < 1 ? 'disabled' : ''}>Alles</button></div></div>`;
    }).join('');
    // Preisübersicht: die fünf zuletzt besuchten anderen Häfen, je Ware Kaufpreis / Verkaufserlös beim letzten Besuch
    const ports = v.ledger.slice(0, 5);
    const ago = (sec: number) => (sec < 90 ? 'eben' : sec < 3600 ? `vor ${Math.round(sec / 60)} Min` : `vor ${Math.round(sec / 3600)} Std`);
    const best = (g2: GoodId) => Math.max(0, ...ports.map((p) => p.sell[g2] ?? 0));
    const ledger = ports.length
      ? `<div class="kontor-scroll"><table class="kontor"><thead><tr><th>Ware</th><th>${esc(v.site.name)}</th>${ports.map((p) => `<th>${esc(p.name)}<small>${ago(p.age)}</small></th>`).join('')}</tr></thead><tbody>
        ${GOODS.map((d) => `<tr><th>${d.icon} ${esc(d.n)}</th><td>${fmtInt(v.rows.find((r) => r.def.id === d.id)!.buy)} / ${fmtInt(v.rows.find((r) => r.def.id === d.id)!.sell)}</td>${ports.map((p) => `<td${(p.sell[d.id] ?? 0) > 0 && p.sell[d.id] === best(d.id) ? ' class="best"' : ''}>${p.buy[d.id] != null ? `${fmtInt(p.buy[d.id]!)} / ${fmtInt(p.sell[d.id] ?? 0)}` : '–'}</td>`).join('')}</tr>`).join('')}
        </tbody></table></div><p class="small soft">Zahlen: Kaufpreis / Verkaufserlös je Stück beim letzten Besuch (grün = bester Erlös). Märkte erholen sich mit der Zeit, die Preise können sich seither verschoben haben.</p>`
      : '<p class="small soft">Noch keine anderen Häfen besucht: hier erscheinen die Preise jedes Hafens, in dem du angelegt hast.</p>';
    this.open(
      `<h2 class="fell">Kontor von ${esc(v.site.name)}</h2>
      ${goldLine(v.gold, msg)}
      <div class="loy"><span>Frachtraum</span>${gaugeHtml(v.cargo.used / v.cargo.cap, { color: full ? '#C4452F' : '#C79A3A' })}<b>${fmtInt(Math.round(v.cargo.used * 10) / 10)}/${fmtInt(v.cargo.cap)}</b></div>
      ${v.blockade ? `<p class="small"><b class="gate">⚓ Blockade vor dem Hafen: alle Handelspreise ×2 und Schnellreise gesperrt, bis jemand sie durchbricht.</b></p>` : ''}
      <p class="small soft">${t.kind === 'schwarzmarkt' ? `<b class="gate">Schwarzmarkt: ${Math.round(-t.discount * 100)} % Aufschlag auf alle Preise</b>` : t.discount > 0 ? `Hafentarif: ${Math.round(t.discount * 100)} % Rabatt` : 'Hafentarif: Grundpreise'} · Händlerspanne 5 % · Käufe verteuern, Verkäufe verbilligen die Ware; die Märkte erholen sich mit der Zeit.</p>
      ${v.cargo.war.units > 0 ? `<p class="note"><b>Kriegsware an Bord:</b> ${v.cargo.war.units} Einheiten. Fahndungsdruck ${Math.round(v.heat)}/100: in Häfen der Mächte drohen Kontrollen (Beschlagnahme und Strafe), bei hohem Druck rücken Kopfgeldjäger aus.</p>` : v.heat > 5 ? `<p class="small soft">Fahndungsdruck ${Math.round(v.heat)}/100 (sinkt mit der Zeit).</p>` : ''}
      <h3>Crew</h3>
      <div class="slot"><div class="slot-head"><b>Kein Sold mehr</b><span>seit 5.0a</span></div>
        <div class="meta">Deine Crew bezahlst du in der Taverne: Anheuern, Verträge über ${CREW_ECON.contractDays} See-Tage, Heilung und Rum-Runden. Offiziere stellst du am Kartentisch auf.</div>
        <button class="mini gilt" data-a="crewTavern">Zur Taverne</button></div>
      <h3>Handelswaren</h3>
      ${rows}
      <h3>Preisübersicht besuchter Häfen</h3>
      ${ledger}
      <button class="primary" data-a="back">Zurück</button>`,
      {
        buy: (id) => { const [gd, n] = id.split('|'); re(g.tradeBuy(gd as GoodId, +n)); },
        sell: (id) => { const [gd, n] = id.split('|'); re(g.tradeSell(gd as GoodId, +n)); },
        crewTavern: () => this.showTavern(() => this.showKontor(back)),
        back,
      },
      back,
      { wide: true },
    );
  }

  showMarket(back: () => void, msg = '') {
    const g = this.game;
    const s = g.saveData;
    if (!s) return;
    const re = (m: string) => this.showMarket(back, m);
    this.open(
      `${this.shopHead('Markt', msg)}
      <div class="slot"><div class="slot-head"><b>${PROVIANT.n}</b><span>${PROVIANT.price} Gold</span></div>
        <div class="meta">Heilt ${Math.round(PROVIANT.heal * 100)} % deiner Lebenspunkte. Du trägst ${s.gear.potions} von ${PROVIANT.max}.</div>
        <div class="row"><button class="mini gilt" data-a="buy" data-id="1" ${s.gear.potions >= PROVIANT.max ? 'disabled' : ''}>1 kaufen</button><button class="mini gilt" data-a="buy" data-id="${PROVIANT.max}" ${s.gear.potions >= PROVIANT.max ? 'disabled' : ''}>Auffüllen</button></div></div>
      <p class="small soft">Essen: Taste <kbd>${esc(g.input.keyLabel(g.input.getKeyBindings().potion?.[0] ?? 'KeyH'))}</kbd> oder der grüne Knopf am Handy. Alle Güter landen in der Schnellleiste (Tasten 1–4, Inventar: <kbd>${esc(g.input.keyLabel(g.input.getKeyBindings().inventory?.[0] ?? 'KeyI'))}</kbd>).</p>
      <h3>Tränke, Stärkungen und Schiffsbedarf</h3>
      ${CONSUMABLES.filter((c) => c.id !== 'proviant').map((c) => { const n = itemCount(s.gear, c.id); const cap = g.bagMax(c); return `<div class="slot"><div class="slot-head"><b>${c.icon} ${esc(c.n)}</b><span>${g.priceAt(c.price)} Gold</span></div>
        <div class="meta">${tierBadge(c.tier)} ${esc(c.d)} Du trägst ${n} von ${cap}.${g.gateText(c.tier) ? ` <span class="gate">${esc(g.gateText(c.tier))}</span>` : ''}</div>
        <div class="row"><button class="mini gilt" data-a="item" data-id="${c.id}" ${n >= cap || g.gateText(c.tier) ? 'disabled' : ''}>Kaufen</button></div></div>`; }).join('')}
      <h3>Ausrüster: Rüstungssets</h3>
      <p class="small soft">Stufe 1 und 2 kauft jeder mit dem nötigen Rang, Stufe 3 (Offiziers-Grad) nur mit Ansehen „Freundlich“ bei der Hafenmacht. Stufe 4 gibt es nur als Beute, Stufe 5 nur beim Schmied. Jedes Stück ist im Editor färbbar.</p>
      ${SETS.filter((set) => !set.raid && tierOfSet(set) <= 3).map((set) => `<div class="slot"><div class="slot-head"><b style="color:${RARITY[set.rarity].col}">${RARITY[set.rarity].mark} ${esc(set.n)}</b><span>${tierBadge(tierOfSet(set))} ab Stufe ${set.level}</span></div><div class="meta">${esc(set.d)}${g.gateText(tierOfSet(set)) ? ` <span class="gate">${esc(g.gateText(tierOfSet(set)))}</span>` : ''}</div>
        ${(Object.keys(set.pieces) as GearCat[]).map((c) => { const d = EQUIP_BY_ID[`${set.id}_${c}`]; const own = s.gear.loot?.includes(d.id); return `<div class="slot-head"><span>${esc(CAT_LABEL[catOf(d)])}: ${esc(d.n)} <small class="soft">${esc(d.d ?? '')}</small></span>${own ? '<span>gekauft</span>' : `<button class="mini gilt" data-a="loot" data-id="${d.id}" ${s.player.level < (d.level ?? 1) || g.gateText(d.tier ?? 1) ? 'disabled' : ''}>${d.price} Gold</button>`}</div>`; }).join('')}</div>`).join('')}
      <h3>Kopfbedeckungen</h3>
      ${HEADS.map((h) => { const own = s.gear.heads?.includes(h.id); return `<div class="slot"><div class="slot-head"><b>🎩 ${esc(h.n)}</b><span>${own ? 'gekauft' : `${h.price} Gold`}</span></div>
        <div class="meta">${tierBadge(h.tier)} ${esc(h.d)}${g.gateText(h.tier, h.rank) && !own ? ` · <span class="gate">${esc(g.gateText(h.tier, h.rank))}</span>` : ''}</div>
        ${own ? '' : `<div class="row"><button class="mini gilt" data-a="head" data-id="${h.id}" ${g.gateText(h.tier, h.rank) ? 'disabled' : ''}>Kaufen und aufsetzen</button></div>`}</div>`; }).join('')}
      <h3>Schienen, Stiefel und Schilde</h3>
      ${GEAR.map((d) => { const own = s.gear.owned?.includes(d.id); return `<div class="slot"><div class="slot-head"><b>${d.icon} ${esc(d.n)}</b><span>${own ? 'gekauft' : `${d.price} Gold`}</span></div>
        <div class="meta">${tierBadge(d.tier)} ${SLOT_LABEL[d.slot]} · ${esc(d.d)}${g.gateText(d.tier, d.rank) && !own ? ` · <span class="gate">${esc(g.gateText(d.tier, d.rank))}</span>` : ''}</div>
        ${own ? '' : `<div class="row"><button class="mini gilt" data-a="piece" data-id="${d.id}" ${g.gateText(d.tier, d.rank) ? 'disabled' : ''}>Kaufen und anlegen</button></div>`}</div>`; }).join('')}
      <button class="primary" data-a="back">Zurück</button>`,
      { buy: (id) => re(g.buyPotions(+id)), item: (id) => re(g.buyItem(id)), head: (id) => re(g.buyHead(id)), piece: (id) => re(g.buyPiece(id)), loot: (id) => re(g.buyLoot(id)), back },
      back,
      { wide: true },
    );
  }

  showShrine(back: () => void, msg = '') {
    const g = this.game;
    const s = g.saveData;
    if (!s) return;
    const price = SHRINE_PRICE(s.gear.shrine);
    this.open(
      `${this.shopHead('Faji-Schrein', msg)}
      <p class="dlg-line">„Gib dem Schrein Gold, und er gibt dir einen Funken Faji zurück. Je öfter du kommst, desto mehr verlangt er.“</p>
      <div class="slot"><div class="slot-head"><b>Talentpunkt</b><span>${fmtInt(price)} Gold</span></div>
        <div class="meta">Bisher gekauft: ${s.gear.shrine} · Freie Talentpunkte: ${this.game.freeTalentPoints()}</div>
        <button class="mini gilt" data-a="buy">Opfern</button></div>
      <button class="secondary" data-a="tree">Talente &amp; Kampfkünste öffnen</button>
      <button class="primary" data-a="back">Zurück</button>`,
      { buy: () => this.showShrine(back, g.buyShrine()), tree: () => this.showTalents(() => this.showShrine(back), undefined, 'faji'), back },
      back,
    );
  }

  // ---------- Werft ----------

  showShipyard(msg = '', back: () => void = () => this.showPause()) {
    const g = this.game;
    const st = g.shipState;
    if (!st) return;
    const look = st.look;
    const rank = g.playerRank;
    const rerender = (m = '') => this.keep(() => { this.showShipyard(m, back); });
    const sw = (k: keyof ShipLook, colors: string[]) => `<div class="swatches">${colors.map((c) => `<button class="sw" style="background:${c}" data-a="lk" data-id="${k}|${c}" aria-pressed="${String(look[k]).toUpperCase() === c.toUpperCase()}"></button>`).join('')}</div>`;
    const model = figureheadModel(look.figurehead);
    /** Auswahlkarten mit Vorschau (Flaggen, Galionsfiguren) */
    const cards = (k: 'flag' | 'figurehead', items: { id: string; name: string; glyph: GlyphKind; c1: string; c2?: string; rarity: Rarity; desc: string; on: boolean }[]) =>
      `<div class="pick-grid">${items.map((i) => `<button class="pick-card" data-a="lk" data-id="${k}|${i.id}" aria-pressed="${i.on}" style="--rc:${RARITY[i.rarity].col}" title="${esc(i.desc)}">${glyphSvg(i.glyph, i.c1, i.c2)}<b>${esc(i.name)}</b><small>${RARITY[i.rarity].n}</small></button>`).join('')}</div>`;
    const flagCards = cards('flag', (Object.keys(FLAGS) as (keyof typeof FLAGS)[]).map((id) => ({ id, name: FLAGS[id], glyph: flagGlyph(id), c1: look.flagColor, c2: '#F3E6C8', rarity: 'gewoehnlich' as const, desc: FLAG_DESC[id], on: look.flag === id })));
    const headCards = cards('figurehead', [
      { id: 'keine', name: 'Keine', glyph: 'figurehead', c1: '#6a6458', rarity: 'gewoehnlich', desc: 'Ohne Galionsfigur', on: !model },
      ...FIGUREHEAD_MODELS.filter((id) => !STORY_FIGUREHEADS.includes(id)).map((id) => ({ id, name: FIGUREHEAD_DEFS[id].name, glyph: figureheadGlyph(id), c1: '#d7ae52', c2: '#7a4a22', rarity: FIGUREHEAD_DEFS[id].rarity, desc: FIGUREHEAD_DEFS[id].desc, on: model === id })),
    ]);
    const trade = g.tradeInPreview();
    const sel = this.yardSel;
    const classes = SHIP_CLASSES.map((c, i) => {
      const owned = st.owned.includes(i);
      const locked = rank < c.rank;
      const pid = pickId({ kind: 'cls', index: i });
      const picked = sel?.kind === 'cls' && sel.index === i;
      return `<div class="slot yard-cls${picked ? ' picked' : ''}" data-a="pv" data-id="${pid}" data-pv="${pid}"><div class="slot-head"><b>${c.n}${st.tier === i ? ' ✓' : ''}</b><span>${owned ? 'Im Besitz' : `${fmtInt(c.price)} Gold`}</span></div>
        <div class="meta">Rumpf ${c.hp} · ${c.can} Kanonen je Seite · Tempo ${c.spd}${locked && !owned ? ` · ab Rang „${RANKS[g.saveData?.player.faction ?? 'pirat'][c.rank]}“` : ''}</div>
        ${!owned && trade.refund > 0 ? `<div class="meta">Inzahlungnahme: +${fmtInt(trade.refund)} Gold für die Ausbauten deiner ${SHIP_CLASSES[st.tier].n} (50 % des Goldwerts; sie wird dafür auf Stufe I zurückgebaut). Das neue Schiff beginnt auf Stufe I.</div>` : !owned ? '<div class="meta">Ein neues Schiff beginnt auf Stufe I in allen Zweigen.</div>' : ''}
        ${picked ? this.yardInfoHtml(g.classPreviewInfo(i)) : ''}
        <div class="row">${st.tier === i ? '' : `<button class="mini" data-a="pv" data-id="${pid}" data-pv="${pid}" aria-pressed="${picked}">${picked ? 'Vorschau aus' : 'Ansehen'}</button><button class="mini${owned ? '' : ' gilt'}" data-a="cls" data-id="${i}" ${locked && !owned ? 'disabled' : ''}>${owned ? 'Wechseln' : 'Kaufen'}</button>`}</div></div>`;
    }).join('');
    const camBtn = (id: YardView, label: string) => `<button data-a="cam" data-id="${id}" aria-pressed="${g.yardView === id}">${label}</button>`;
    // „Vorschau zurücksetzen“ steht immer bereit (auch ohne Maus und per Gamepad fokussierbar): die Werft zeigt wieder das echte Schiff
    const cams = `<div class="yard-bar"><div class="yard-cams chips" role="group" aria-label="Kamera">${camBtn('all', 'Gesamtansicht')}${camBtn('bow', 'Bug &amp; Rammsporn')}${camBtn('sail', 'Segel &amp; Takelage')}${camBtn('gun', 'Breitseite &amp; Kanonen')}</div><button data-a="pvreset" class="yard-reset" aria-label="Vorschau zurücksetzen" title="Zeigt wieder dein echtes Schiff">↺ Vorschau zurücksetzen</button></div>`;
    const cost = g.repairCost();
    const evoNow = g.evolution();
    const evoTotal = shipEvolutionTier(evoNow);
    const evoUpkeep = Math.round(EVO_UPKEEP_MAX * (evoTotal - 1) / 4 * 100);
    this.open(
      `<h2 class="fell">Werft</h2>
      ${this.yardTabs('yard')}
      ${goldLine(g.playerGold, msg)}
      ${cams}
      <p class="small soft">Rumpf ${Math.round(g.world.ship.hull / g.world.ship.maxHull * 100)} % · Segel ${Math.round(g.world.ship.sail * 100)} %</p>
      ${g.leakLine() ? `<p class="small soft">${g.leakLine()}</p>` : ''}
      <button class="secondary" data-a="repair" ${cost <= 0 ? 'disabled' : ''}>${cost > 0 ? `Rumpf und Segel reparieren (${cost} Gold)` : 'Rumpf und Segel sind in Ordnung'}</button>
      <p class="small soft">Auf See stellt Material höchstens 75 % von Rumpf und Segeln her. Die volle Reparatur gibt es nur hier; sie kostet mehr, je größer das Schiff und je schwerer der Schaden.</p>
      <h3>Munitionsmeister</h3>
      <p class="small soft">Spezialmunition gilt dauerhaft für dein Schiff, sobald sie freigeschaltet ist (Kugeln hat jedes Schiff).</p>
      ${AMMO_IDS.filter((id) => id !== 'kugel').map((id) => { const v = g.ammoView(id); const a = AMMO[id]; return `<div class="slot"><div class="slot-head"><b style="color:${a.color}">${esc(a.n)}</b><span>${v.owned ? 'freigeschaltet' : `${fmtInt(v.price)} Gold`}</span></div><div class="meta">${tierBadge(v.tier)} ${esc(a.d)}${v.gate && !v.owned ? ` · <span class="gate">${esc(v.gate)}</span>` : ''}</div>${v.owned ? '' : `<button class="mini gilt" data-a="ammo" data-id="${id}" ${v.gate ? 'disabled' : ''}>Freischalten</button>`}</div>`; }).join('')}
      <h3>Ausbauten</h3>
      <p class="small soft">Jedes Schiff hat drei Zweige mit je fünf Stufen. Neu gekaufte Schiffe beginnen auf Stufe 1 (schwach: 75 % Rumpf, 78 % Tempo, nur halb bestückte Stückpforten); Stufe 3 sind die Grundwerte der Klasse, ab Stufe 4 gibt es Rammsporn (Rumpf) und Deck-Drehbassen (Kanonen). Stufe 3 – 5 verlangen Handelsware aus deinem Frachtraum. Gesamtstufe <b>${evoTotal}</b> · Schiffs-Unterhalt +${evoUpkeep} %.</p>
      ${EVO_BRANCHES.map((br) => { const v = g.evoView(br); const L = BRANCH_LABEL[br]; const mat = v.material;
        const picked = sel?.kind === 'evo' && sel.branch === br ? sel.tier : 0;
        const tiers = [1, 2, 3, 4, 5].map((t) => { const id = pickId({ kind: 'evo', branch: br, tier: t }); return `<button class="tier" data-a="pv" data-id="${id}" data-pv="${id}" data-state="${t <= v.tier ? 'own' : t === v.next ? 'next' : 'far'}" aria-pressed="${picked === t}" aria-label="${L.n}: Stufe ${ROMAN[t - 1]} ansehen">${ROMAN[t - 1]}</button>`; }).join('');
        const upBtn = v.next ? `<button class="mini gilt" data-a="up" data-id="${br}" ${v.gate ? 'disabled' : ''}>Auf Stufe ${ROMAN[v.next - 1]} ausbauen (${fmtInt(v.cost)} Gold${v.next >= EVO_MAX ? ` · ${UPGRADE_RECIPE.seals} Siegel · ${UPGRADE_RECIPE.shards} ${esc(SHARD_NAME)}` : ''})</button>` : '';
        const detail = picked
          ? `${this.yardInfoHtml(g.evoPreviewInfo(br, picked))}${picked === v.next ? upBtn : picked > v.next ? '<div class="meta">Baue zuerst die Stufen davor aus (die Gesamtkosten stehen oben).</div>' : picked <= v.tier && picked !== v.tier ? '<div class="meta">Diese Stufe hast du schon überschritten; ein Rückbau ist nicht möglich.</div>' : upBtn}`
          : (v.next ? `${mat ? `<div class="meta${mat.have < mat.n ? ' gate' : ''}">Material: ${mat.n} × ${esc(mat.name)} aus dem Frachtraum (du hast ${mat.have})</div>` : ''}${v.gate ? `<div class="meta gate">${esc(v.gate)}</div>` : ''}${upBtn}` : '');
        return `<div class="slot evo"><div class="slot-head"><b>${L.icon} ${L.n}</b><span>Stufe ${ROMAN[v.tier - 1]} / V</span></div>
        <div class="tiers" role="group" aria-label="${L.n}: Stufe ansehen">${tiers}</div>
        <div class="meta">${esc(picked ? evoEffectText(br, picked) : v.now)}${!picked && v.next ? `<br>Nächste Stufe: ${esc(v.after)}` : ''}</div>
        ${detail}</div>`; }).join('')}
      <h3>Schiffsklassen</h3>${classes}
      <h3>Aussehen</h3>
      ${this.optHtml('Rumpf', sw('hull', HULL_COLORS))}
      ${this.optHtml('Zierstreifen', sw('stripe', STRIPE_COLORS))}
      ${this.optHtml('Segel', sw('sail', SAIL_COLORS))}
      ${this.optHtml('Flagge', flagCards + sw('flagColor', ['#1E1A20', '#A8322A', '#1F4E79', '#2F6E4F', '#4A2E6E', '#E3B04B']))}
      ${this.optHtml('Galionsfigur', headCards)}
      ${this.trophyHtml(look)}
      <div class="chips"><button data-a="lanterns" aria-pressed="${look.lanterns}">Laternen</button></div>
      <button class="primary" data-a="back">Fertig</button>`,
      {
        cls: (id) => { this.yardSel = null; rerender(g.shipyardSelect(+id)); },
        cam: (id) => { g.setYardView(id as YardView); rerender(); },
        pv: (id) => { const p = parsePick(id); this.yardSel = samePick(this.yardSel, p) ? null : p; window.clearTimeout(this.yardTimer); g.previewEvo(this.yardSel); rerender(); },
        pvreset: () => { this.yardSel = null; window.clearTimeout(this.yardTimer); g.previewEvo(null); this.nextFocus = '[data-a="pvreset"]'; rerender(); },
        tab: (id) => this.yardTab(id, back),
        repair: () => rerender(g.shipyardRepair()),
        up: (id) => { this.yardSel = null; rerender(g.evoUpgrade(id as EvoBranch)); },
        ammo: (id) => rerender(g.buyAmmo(id as AmmoId)),
        lk: (id) => { const [k, v] = id.split('|'); g.shipyardLook({ ...look, [k]: v }); rerender(); },
        lanterns: () => { g.shipyardLook({ ...look, lanterns: !look.lanterns }); rerender(); },
        fsail: (id) => { g.applyFactionSail(id as FactionId); rerender(); },
        fown: () => { g.applyFactionSail(null); rerender(); },
        forn: (id) => { g.applyFactionOrnament(id as FactionId); rerender(); },
        back,
      },
      back,
      { wide: true, yard: true },
    );
    g.beginYard();
    g.previewEvo(this.yardSel);
  }

  // ---------- Flotte (Begleitschiffe) ----------

  /** Reiter oben in Werft und Flotte: wechselt zwischen beiden Ansichten (gleiches Fenster, das Schiff bleibt im Bild) */
  private yardTabs(active: 'yard' | 'fleet' | 'deco'): string {
    const n = this.game.saveData?.armada?.ships.length ?? 0;
    // 4.9.8c-6: dritter Reiter „Deko & Galionsfigur“ (Endgame-Kosmetik)
    return `<div class="tabs yard-tabs" role="group" aria-label="Werft, Flotte und Deko"><button data-a="tab" data-id="yard" aria-pressed="${active === 'yard'}">Werft</button><button data-a="tab" data-id="fleet" aria-pressed="${active === 'fleet'}">Flotte${n ? ` <b class="pip ok">${n}</b>` : ''}</button><button data-a="tab" data-id="deco" aria-pressed="${active === 'deco'}">Deko &amp; Galionsfigur</button></div>`;
  }

  /** Reiterwechsel in der Werft (Werft, Flotte, Deko): die Deko öffnet mit der Bug-Kamera (die Galionsfigur im Bild) */
  private yardTab(id: string, back: () => void) {
    if (id === 'yard') this.showShipyard('', back);
    else if (id === 'fleet') this.showFleet('', back);
    else if (id === 'deco') { this.game.setYardView('figure'); this.showCosmetics('', back); }
  }

  /**
   * 4.9.8c-6: Werft-Reiter „Deko & Galionsfigur“ – sieben Galionsfiguren (Basis und Mythic-Gold) und fünf Schiffs-Effekte ausrüsten; gesperrte
   * Stücke nennen ihre Beutequelle. Live-Kamera am Bug; ein Wechsel baut das Schiff neu (die alte Kosmetik gibt ihren Grafikspeicher sofort frei).
   */
  showCosmetics(msg = '', back: () => void = () => this.showPause()) {
    const g = this.game;
    const v = g.cosmeticsView();
    if (!v) return;
    const rerender = (m = '') => this.keep(() => { this.showCosmetics(m, back); });
    this.yardSel = null;
    const hex = (c: readonly number[]) => { const m = Math.max(c[0], c[1], c[2], 1e-3); return '#' + c.map((x) => Math.round(Math.min(1, x / m) * 255).toString(16).padStart(2, '0')).join(''); };
    const card = (a: string, id: string, glyph: string, name: string, tag: string, col: string, on: boolean, locked: string, desc: string) =>
      `<button class="pick-card${locked ? ' locked' : ''}" data-a="${a}" data-id="${id}" aria-pressed="${on}" ${locked ? 'aria-disabled="true"' : ''} style="--rc:${col}" title="${esc(desc)}">${glyph}<b>${esc(name)}</b><small>${esc(tag)}</small>${locked ? `<span class="src">Beute von: ${esc(locked)}</span>` : ''}</button>`;
    const figs = [
      card('fig', 'keine', glyphSvg('figurehead', '#6a6458'), 'Keine', 'Bugvolute', RARITY.gewoehnlich.col, !v.fig, '', 'Ohne Galionsfigur: die geschnitzte Volute bleibt am Bug'),
      ...FIGUREHEAD_IDS.map((id) => {
        const d = FIGUREHEADS[id], own = v.own.figs.includes(id), gold = v.own.gold.includes(id);
        const glyph = glyphSvg(COSMETIC_GLYPH[id], gold && v.fig === id && v.gold ? '#E3B04B' : '#a89a80', d.eye);
        return card('fig', id, glyph, d.name, own ? (gold ? 'Basis · Mythic-Gold' : 'Basis') : 'Gesperrt', own ? (gold ? RARITY.legendaer.col : RARITY.episch.col) : RARITY.gewoehnlich.col, v.fig === id, own ? '' : d.source, d.desc);
      }),
    ].join('');
    const goldOwned = !!v.fig && v.own.gold.includes(v.fig);
    const finish = v.fig ? `<div class="opt"><span class="label">Fassung</span><div class="chips" role="group" aria-label="Fassung"><button data-a="gold" data-id="0" aria-pressed="${!v.gold}">Basis</button><button data-a="gold" data-id="1" aria-pressed="${v.gold}" ${goldOwned ? '' : 'disabled'}>Zweiton-Mythic-Gold</button></div>${goldOwned ? '' : '<p class="small soft">Die Gold-Fassung fällt bei harten Bossen (Leviathan, Raid- und Weltbosse, Kaiser) für eine Figur, die du schon besitzt.</p>'}</div>` : '';
    const fxCards = [
      card('fx', 'aus', glyphSvg('focus', '#6a6458'), 'Aus', 'Kein Effekt', RARITY.gewoehnlich.col, !v.fx, '', 'Ohne Schiffs-Effekt'),
      ...SHIP_EFFECT_IDS.map((id) => {
        const d = SHIP_EFFECTS[id], own = v.own.fx.includes(id);
        return card('fx', id, glyphSvg('focus', hex(d.color), hex(d.core)), d.name, own ? 'Besessen' : 'Gesperrt', own ? RARITY.legendaer.col : RARITY.gewoehnlich.col, v.fx === id, own ? '' : d.source, d.desc);
      }),
    ].join('');
    const camBtn = (id: YardView, label: string) => `<button data-a="cam" data-id="${id}" aria-pressed="${g.yardView === id}">${label}</button>`;
    const cams = `<div class="yard-bar"><div class="yard-cams chips" role="group" aria-label="Kamera">${camBtn('figure', 'Galionsfigur')}${camBtn('all', 'Gesamtansicht')}${camBtn('sail', 'Masten &amp; Blitze')}${camBtn('gun', 'Achterdeck &amp; Becken')}</div></div>`;
    const count = v.own.figs.length + v.own.gold.length + v.own.fx.length - v.admin;
    this.open(
      `<h2 class="fell">Werft</h2>
      ${this.yardTabs('deco')}
      ${goldLine(g.playerGold, msg)}
      ${cams}
      <p class="small soft">Endgame-Kosmetik deiner ${esc(v.shipName)}: ${count} von ${FIGUREHEAD_IDS.length * 2 + SHIP_EFFECT_IDS.length} Stücken erbeutet${v.admin ? ` (dazu ${v.admin} über das Admin-Menü freigeschaltet)` : ''}. Galionsfiguren sitzen bündig am Bug, die Effekte brennen in Kohlenbecken an Bug und Heck, wehen mit Fahrtwind und verlöschen beim Untergang.</p>
      ${v.gm ? '' : '<p class="small gate">Sichtbar am fertig gebauten Gold-Master-Schiff – das Modell lädt noch oder diese Klasse steht noch im alten Bau.</p>'}
      <h3>Galionsfigur</h3>
      <div class="pick-grid deco-grid">${figs}</div>
      ${finish}
      <h3>Schiffs-Effekt</h3>
      <div class="pick-grid deco-grid">${fxCards}</div>
      <p class="small soft">Im Grafikspeicher liegt immer nur die ausgerüstete Figur und der aktive Effekt; ein Wechsel baut das Schiff neu und gibt die alte Kosmetik sofort frei.</p>
      <button class="primary" data-a="back">Fertig</button>`,
      {
        fig: (id, el) => { if (el.getAttribute('aria-disabled') === 'true') { rerender(`Noch gesperrt – Beute von ${FIGUREHEADS[id as FigureheadCosmeticId]?.source ?? ''}.`); return; } rerender(g.equipCosmetic('fig', id === 'keine' ? null : id)); },
        gold: (id) => { if ((id === '1') !== v.gold) rerender(g.equipCosmetic('gold', null)); },
        fx: (id, el) => { if (el.getAttribute('aria-disabled') === 'true') { rerender(`Noch gesperrt – Beute von ${SHIP_EFFECTS[id as ShipEffectId]?.source ?? ''}.`); return; } rerender(g.equipCosmetic('fx', id === 'aus' ? null : id)); },
        cam: (id) => { g.setYardView(id as YardView); rerender(); },
        tab: (id) => this.yardTab(id, back),
        back,
      },
      back,
      { wide: true, yard: true, cls: 'deco' },
    );
    g.beginYard();
    g.previewEvo(null);
  }

  /**
   * Flotte verwalten (Reiter neben der Werft, auch im Hafenmenü): freie und gesperrte Plätze samt Rang, besessene Schiffe einsetzen und einmotten, reparieren, den
   * Sold vor und nach dem Einsetzen sehen und den Flottenbefehl wählen. Gleiches Fenster wie die Werft (Mahagoni und Messing, auf dem Handy ein Blatt unten).
   */
  // ---------- 5.0a: Taverne „Ankerglück“ und Kartentisch ----------

  /** Gewählter Wunsch-Legendär im Münz-Laden (bleibt zwischen zwei Öffnungen) */
  private crewWish = '';

  private crewCtx(): CrewScreenCtx | null {
    const g = this.game, s = g.saveData;
    if (!s?.roster || !g.crewCmd.roster) return null;
    return { cmd: g.crewCmd, gold: g.playerGold, tier: s.ship.tier, t: s.meta.playTime, harbor: g.inHarbor || this.tavernHere, shipName: SHIP_CLASSES[s.ship.tier]?.n ?? 'Schiff' };
  }
  /** Taverne offen: Anheuern ist auch am Kartentisch erlaubt (man sitzt im Hafen) */
  private tavernHere = false;

  /** Rückmeldung der gemeinsamen Crew-Handlungen (Taverne und Kartentisch teilen sie) */
  private crewActs(re: (m?: string) => void): Record<string, Handler> {
    const g = this.game, c = g.crewCmd;
    const say = (r: unknown, ok: (x: never) => string) => re(typeof r === 'string' ? r : ok(r as never));
    const saved = <T>(r: T): T => { if (typeof r !== 'string') g.persist(); return r; };
    return {
      hire: () => say(saved(c.hire()), (x: { name: string }) => `${x.name} heuert an (Vertrag ${CREW_ECON.contractDays} See-Tage).`),
      hireAll: () => { const n = c.hireAll(); if (n) g.persist(); re(n ? `${n} Matrosen heuern an.` : 'Kein Platz frei oder zu wenig Gold.'); },
      heal: () => say(saved(c.healSailors()), (n: number) => `${n} Matrosen verbunden und wieder auf den Beinen.`),
      renew: () => say(saved(c.renewAll()), (n: number) => `${n} Verträge um ${CREW_ECON.contractDays} See-Tage verlängert.`),
      rum: () => say(saved(c.rum()), () => 'Eine Runde Rum für alle! Die Moral steigt.'),
      healO: (uid) => say(saved(c.healOfficer(uid)), () => 'Verbunden und wieder auf dem Posten.'),
      healS: (_v, el) => say(saved(c.healSailorOne(el.dataset.id ?? '')), () => 'Verbunden – wieder bei vollen Kräften.'),
      renewS: (_v, el) => say(saved(c.renewOne(el.dataset.id ?? '')), () => `Vertrag um ${CREW_ECON.contractDays} See-Tage verlängert.`),
      medKit: () => say(saved(c.buyMedKit()), () => `+${CREW_ECON.medKit.n} Verbände in der Schiffsapotheke.`),
    };
  }

  /** Taverne Ankerglück: Rekrutierungstisch (zwei Rufe mit sichtbarer Pity), Matrosen-Tafel, Kaper-Münzen-Laden; Siegel-Enthüllung nach jedem Zug */
  /** 5.0b: Reiter der Taverne */
  private tvTab: TavernTab = 'ruf';

  showTavern(back: () => void, msg = '', reveal: PullResult[] | null = null) {
    const g = this.game;
    const ctx0 = this.crewCtx();
    if (!ctx0) { back(); return; }
    // 5.0b: die Kamera rückt an den Rekrutierungstisch (Wirt vor der Figur), beim Verlassen zurück
    if (!this.tavernHere) g.world.tavernFocus(true);
    this.tavernHere = true;
    const ctx = { ...ctx0, harbor: true };
    const leave = () => { this.tavernHere = false; g.world.tavernFocus(false); back(); };
    const re = (m = '', rv: PullResult[] | null = null) => (rv ? this.showTavern(back, m, rv) : this.keep(() => this.showTavern(back, m)));
    const c = g.crewCmd;
    if (!this.crewWish) this.crewWish = OFFICER_DEFS.find((d) => d.rarity === 'legendaer')?.id ?? '';
    this.open(
      tavernHtml(ctx, msg, reveal, this.crewWish, reveal ? 'ruf' : this.tvTab),
      {
        ...this.crewActs(re),
        pull: (id) => {
          const [b, n] = id.split(':');
          const res = c.pull(b as Banner, (+n === 10 ? 10 : 1) as 1 | 10);
          if (typeof res === 'string') { re(res); return; }
          g.persistNow();
          re('', res);
        },
        shop: (id) => {
          const r = c.shop(id as ShopItem, id === 'wish' ? this.crewWish : undefined);
          if (!r) { re('Zu wenig Kaper-Münzen.'); return; }
          g.persistNow();
          re(r.trinket ? `Aus der Truhe: ${r.trinket.name}.` : r.officer ? `${OFFICER_DEFS.find((d) => d.id === r.officer)?.name ?? 'Ein Legendärer'} schließt sich dir an.` : 'Gekauft.');
        },
        wish: (v) => { this.crewWish = v; },
        wishM: (id) => { if (c.setWish(id)) g.persist(); re(); },
        tvTab: (id) => { this.tvTab = id === 'musterung' || id === 'kontor' ? id : 'ruf'; this.showTavern(back); },
        skip: () => skipSealReveal(this.card),
        revealDone: () => re(),
        table: () => { this.tavernHere = false; g.world.tavernFocus(false); this.showCrewTable('stab', () => this.showTavern(back)); },
        back: leave,
      },
      leave,
      { wide: true, cls: 'crew-desk tavern' },
    );
    if (reveal) startSealReveal(this.card);
  }

  /** Kartentisch der Kajüte (im Hafen auch über das Hafenmenü): Offiziers-Stab, Mannschaft & Moral, Flotte & Raids */
  /** 5.0b: gewählter Posten in der Schiffsübersicht des Kartentischs */
  private postSel: number | null = null;
  /** 5.0b: Unter-Reiter und Auswahl im Reiter „Flotte & Raids“ */
  private fx = { sub: 'armada' as ArmadaSub, sel: null as string | null };

  showCrewTable(tab: CrewTab, back: () => void, msg = '') {
    const g = this.game;
    const ctx0 = this.crewCtx();
    if (!ctx0) { back(); return; }
    const c = g.crewCmd, f = g.fleetCmd;
    if (tab === 'flotte') { f.checkNow(); f.pullState(); }
    const cards = f.cards();
    const ctx: CrewScreenCtx = {
      ...ctx0, postSel: this.postSel,
      armadaShips: cards.length, armadaRepair: cards.filter((x) => !x.locked).reduce((n, x) => n + x.repair, 0),
      ...(tab === 'flotte' ? { armada: armadaHtml({ fleet: f, sel: this.fx.sel, now: Date.now() }, this.fx.sub) } : {}),
    };
    const re = (m = '') => this.keep(() => this.showCrewTable(tab, back, m));
    // 5.0b: Ein-Klick-Versorgung – heilen (wenn nötig) und alle Verträge verlängern; die Armada repariert dazu ihre Schiffe
    const supply = (armada: boolean) => {
      const out: string[] = [];
      if (c.healQuote('all').n) { const h = c.healGroup('all'); out.push(typeof h === 'string' ? h : `${h} verbunden`); }
      if (c.costs().renew > 0) { const n = c.renewAll(); out.push(typeof n === 'string' ? n : `${n} Verträge verlängert`); }
      if (armada) { const m = f.repairAll(); if (m) out.push(m); }
      g.persist();
      re(out.join(' · ') || 'Alles bestens versorgt.');
    };
    const assign = (uid: string, post: number) => { const ok = c.post(post, uid); if (ok) { g.persist(); this.postSel = null; } re(ok ? '' : 'Dieser Posten lässt sich so nicht besetzen.'); };
    const id2 = (el: HTMLElement) => el.dataset.id ?? '';
    this.open(
      crewTableHtml(ctx, tab, msg),
      {
        ...this.crewActs(re),
        tab: (id) => this.showCrewTable(id as CrewTab, back),
        fxSub: (id) => { this.fx.sub = id === 'exp' || id === 'raids' ? id : 'armada'; this.showCrewTable('flotte', back); },
        fxForm: (id) => re(isFormation(id) ? f.setFormation(id) : ''),
        fxStance: (id) => re(isStance(id) ? f.setStance(id) : ''),
        fxCap: (v, el) => re(f.captain(id2(el), v || null)),
        fxSlot: (v, el) => re(f.escort(id2(el), +v)),
        fxCrew: (id) => re(f.crew(id)),
        fxRepairAll: () => re(f.repairAll()),
        fxRenew: () => re(f.renewAll()),
        fxSel: (id) => { this.fx.sel = id; re(); },
        fxSend: (id) => { const [uid, route] = id.split(':'); re(isRoute(route) ? f.send(uid, route) : ''); },
        fxCancel: (id) => re(f.cancel(id)),
        fxCollect: (id) => re(f.collect(id)),
        post: (v, el) => { const ok = c.post(+(el.dataset.id ?? 0), v || null); if (ok) g.persist(); re(ok ? '' : 'Dieser Posten lässt sich so nicht besetzen.'); },
        equip: (v, el) => { const [uid, i] = (el.dataset.id ?? ':0').split(':'); const ok = c.equip(uid, +i, v || null); if (ok) g.persist(); re(ok ? '' : 'Das passt nicht in diesen Platz.'); },
        stSlot: (id) => { const i = +id; this.postSel = this.postSel === i ? null : i; re(); },
        stAssign: (uid) => { if (this.postSel !== null) assign(uid, this.postSel); },
        stClear: (id) => { const ok = c.post(+id, null); if (ok) g.persist(); this.postSel = null; re(); },
        supplyFlag: () => supply(false),
        supplyArmada: () => supply(true),
        tavern: () => this.showTavern(() => this.showCrewTable(tab, back)),
        back: () => { this.postSel = null; back(); },
      },
      () => { this.postSel = null; back(); },
      { wide: true, cls: 'crew-desk table' },
    );
    if (tab === 'stab') wireDrag(this.card, assign);
    if (tab === 'flotte' && this.fx.sub === 'exp') startArmadaClock(this.card, () => { f.checkNow(); re(); });
  }

  /** 5.0b: Zustand des Hafenmeister-Fensters (gewähltes Schiff, Taufname, offene Verkaufsfrage) */
  private hm = { sel: null as string | null, name: '', sellAsk: null as string | null };

  /** Hafenmeister im Stand am Hauptsteg: „Flottenschiff kaufen“ und „Werft, Ausbau & Klassen-Aufstieg“ (`ui/harborScreens.ts`) */
  showHarborMaster(tab: HarborTab, back: () => void, msg = '') {
    const g = this.game, f = g.fleetCmd;
    const a = g.saveData?.armada;
    if (!g.saveData) { back(); return; }
    const re = (m = '', t: HarborTab = tab) => this.keep(() => this.showHarborMaster(t, back, m));
    const say = (m: string) => { this.hm.sellAsk = null; re(m); };
    this.open(
      harborHtml({ fleet: f, sel: this.hm.sel, name: this.hm.name, sellAsk: this.hm.sellAsk, msg }, tab),
      {
        hmTab: (id) => { this.hm.sellAsk = null; this.showHarborMaster(id === 'werft' ? 'werft' : 'buy', back); },
        hmName: (v) => { this.hm.name = v; },
        hmDice: () => {
          const used = new Set((a?.ships ?? []).map((x) => x.name));
          const free = NAME_IDEAS.filter((n) => !used.has(n));
          const pool = free.length ? free : NAME_IDEAS;
          this.hm.name = pool[Math.floor(Math.random() * pool.length)];
          re();
        },
        hmBuy: () => {
          const n0 = a?.ships.length ?? 0;
          const m = f.buy(this.hm.name);
          const bought = (g.saveData?.armada?.ships.length ?? 0) > n0;
          if (bought) { this.hm.name = ''; this.hm.sel = g.saveData?.armada?.ships.at(-1)?.uid ?? null; g.persistNow(); }
          say(m);
        },
        hmSel: (id) => { this.hm.sel = id; this.hm.sellAsk = null; re(); },
        hmRepair: (id) => say(f.repair(id)),
        hmRepairAll: () => say(f.repairAll()),
        hmUp: (id) => { const [uid, br] = id.split(':'); say(f.upgrade(uid, br as EvoBranch)); },
        hmPromote: (id) => { const m = f.promote(id); g.persistNow(); say(m); },
        hmSwap: (id) => { const m = f.swap(id); this.hm.sel = 'flag'; g.persistNow(); say(m); },
        hmSell: (id) => { this.hm.sellAsk = id; re(); },
        hmSellNo: () => say(''),
        hmSellYes: (id) => { const m = f.sell(id); this.hm.sel = null; g.persistNow(); say(m); },
        hmYard: () => this.showShipyard('', () => this.showHarborMaster('werft', back)),
        hmTable: () => this.showCrewTable('flotte', () => this.showHarborMaster(tab, back)),
        back,
      },
      back,
      { wide: true, cls: 'crew-desk harbor' },
    );
  }

  /** 5.0b: der Reiter „Flotte“ der Werft führt zum Hafenmeister (Kauf, Werft, Aufstieg, Tausch der eigenen Armada) */
  showFleet(_msg = '', back: () => void = () => this.showPause()) {
    this.yardSel = null;
    this.game.openHarborMaster('buy', back);
  }

  /** Erbeutete Fraktions-Segel und Verzierungen (Raid-Beute): wählbar, solange sie freigeschaltet sind – sie gehen nie verloren */
  private trophyHtml(look: ShipLook): string {
    const u = this.game.shipUnlocks;
    if (!u.sails.length && !u.ornaments.length) return '';
    const sails = u.sails.map((id) => id.slice(5) as FactionId).filter((f) => FACTIONS[f]);
    const orns = u.ornaments.map((id) => id.slice(9) as FactionId).filter((f) => FACTIONS[f]);
    const sailChips = sails.map((f) => `<button data-a="fsail" data-id="${f}" aria-pressed="${look.power === f}">${esc(FACTIONS[f].name)}</button>`).join('');
    const ornChips = orns.map((f) => `<button data-a="forn" data-id="${f}" aria-pressed="${look.figurehead === FACTIONS[f].ship.figurehead && look.stripe === FACTIONS[f].ship.stripe}">${esc(FACTIONS[f].name)}</button>`).join('');
    return `<h3>Erbeutet in Belagerungen</h3>
      ${sails.length ? this.optHtml('Fraktions-Segel', `<div class="chips"><button data-a="fown" aria-pressed="${!look.power}">Eigene Flagge</button>${sailChips}</div>`) : ''}
      ${orns.length ? this.optHtml('Fraktions-Zier', `<div class="chips">${ornChips}</div>`) : ''}`;
  }

  private optHtml(label: string, html: string) { return `<div class="opt"><span class="label">${label}</span>${html}</div>`; }

  // ---------- Welt-Werkstatt (Testwerkzeug) ----------

  showWorkshop() {
    const g = this.game;
    const env = g.world.env;
    const speeds: [number, string][] = [[0, 'Angehalten'], [1, 'Normal'], [30, 'Zeitraffer']];
    const presets: [number, string][] = [[6.6, 'Morgen'], [12, 'Mittag'], [18.5, 'Abendrot'], [23, 'Nacht']];
    const rerender = () => this.keep(() => { this.showWorkshop(); });
    this.open(
      `<h2 class="fell">Welt-Werkstatt</h2>
      <p class="soft small">Zum Ausprobieren von Tageszeit, Wetter und Weltrand. Im fertigen Spiel steuern das Geschichte und Regionen.</p>
      <div class="opt"><span class="label">Uhrzeit</span>
        <label class="slider">Zeit<input type="range" min="0" max="24" step="0.25" value="${env.time.toFixed(2)}" data-input="time"><output>${formatClock(env.time)}</output></label>
        <div class="chips">${presets.map(([h, l]) => `<button data-a="preset" data-id="${h}">${l}</button>`).join('')}</div>
      </div>
      <div class="opt"><span class="label">Zeit läuft</span>
        <div class="chips">${speeds.map(([v, l]) => `<button data-a="speed" data-id="${v}" aria-pressed="${env.timeSpeed === v}">${l}</button>`).join('')}</div>
      </div>
      <div class="opt"><span class="label">Wetter</span>
        <div class="chips">${WEATHER_IDS.map((w) => `<button data-a="weather" data-id="${w}" aria-pressed="${env.weather.target === w}">${WEATHER[w].label}</button>`).join('')}</div>
        <div class="chips" style="margin-top:6px"><button data-a="autow" aria-pressed="${env.weather.auto}">Wetter wechselt von selbst</button></div>
      </div>
      <div class="opt"><span class="label">Orte</span>
        <div class="row"><button class="mini" data-a="edge">Zum Weltrand</button><button class="mini" data-a="home">Zurück zum Start</button><button class="mini" data-a="yard">Werft öffnen</button></div>
      </div>
      <div class="opt"><span class="label">Gold (Test)</span>
        <div class="row"><button class="mini" data-a="gold">+10.000 Gold</button></div>
      </div>
      <div class="opt"><span class="label">Faji (Test)</span>
        <div class="row"><button class="mini" data-a="sp">+5 Faji-Punkte</button><button class="mini" data-a="lvl">+5 Stufen</button><button class="mini" data-a="awaken">Erwachen zeigen</button></div>
      </div>
      <div class="opt"><span class="label">Kampfkünste (Test)</span>
        <div class="row"><button class="mini" data-a="will">Willenskraft füllen</button><button class="mini" data-a="forms">Alle Faji-Formen auf 7</button></div>
      </div>
      <button class="primary" data-a="back">Zurück</button>`,
      {
        time: (val, el) => { env.time = +val; el.parentElement!.querySelector('output')!.textContent = formatClock(+val); },
        preset: (id) => { env.time = +id; rerender(); },
        speed: (id) => { env.timeSpeed = +id; rerender(); },
        weather: (id) => { env.weather.setWeather(id as WeatherId, true); rerender(); },
        autow: () => { env.weather.auto = !env.weather.auto; rerender(); },
        edge: () => { g.world.teleport(EDGE_WALL - 160, 0, Math.PI / 2); g.resume(); g.hud.toast('Vor dir liegt der Weltrand …', 3); },
        home: () => { g.world.teleportHome(); g.resume(); },
        yard: () => this.showShipyard('', () => this.showWorkshop()),
        gold: () => { const total = g.testGold(10000); g.hud.toast(`+10.000 Gold (jetzt ${fmtInt(total)})`); },
        sp: () => { g.testGrant(5, 0); g.hud.toast('+5 Faji-Punkte'); },
        lvl: () => { g.testGrant(5, 5); g.hud.toast('+5 Stufen'); },
        awaken: () => { g.resume(); g.checkAwakening('koerper'); },
        will: () => { g.testFaji('will'); g.resume(); g.hud.toast('Willenskraft voll – Sturm-Erwachen bereit'); },
        forms: () => { g.testFaji('forms'); g.hud.toast('Alle Faji-Künste in der Meisterform (7. Form)'); },
        back: () => this.showPause(),
      },
      () => this.showPause(),
    );
  }

  // ---------- Talente & Kampfkünste (4.6H: vereint, Tasten N und K) ----------

  /**
   * 4.7B: Talent-Fenster (Tasten N und K) = der eigene 60-Knoten-Klassenbaum und die Geistes-Faji; alle anderen Klassen, Klingen, Faust-Pfade
   * und Elemente sind verborgen. `cat` 'faji' (Taste K, Schrein) öffnet den Reiter „Geistes-Faji“.
   */
  showTalents(back: () => void, uiIn?: ClassUiState, cat?: string) {
    const g = this.game;
    const v = g.classView();
    if (!v) { back(); return; }
    // 4.7C: frisch geöffnet steht der nächste zu lernende Knoten im Blick
    const ui = uiIn ?? this.classUi ?? newClassUi();
    if (!uiIn) ui.sel = Math.max(1, Math.min(60, v.cls.nodes + 1));
    if (cat === 'faji' && v.cls.awake) ui.tab = 'geist';
    if (ui.confirm === undefined) ui.confirm = false;
    this.classUi = ui;
    if (v.cls.nodes > 0 && (ui.sel < 1 || ui.sel > 60)) ui.sel = Math.min(60, v.cls.nodes + 1);
    const re = (note = '') => { ui.note = note; this.keep(() => this.showTalents(back, ui)); };
    const done = () => { ui.note = ''; ui.pick = null; ui.confirm = false; back(); };
    this.open(classScreenHtml(v, ui), {
      tab: (id) => { ui.tab = id === 'geist' ? 'geist' : 'baum'; ui.confirm = false; re(); },
      sel: (id) => { ui.sel = Number(id) || 1; ui.confirm = false; re(); },
      learn: () => { const m = g.classLearn(); ui.sel = Math.min(60, (g.classView()?.cls.nodes ?? 0) + 1); re(m); },
      fill: () => { const m = g.classFill(); ui.sel = Math.min(60, (g.classView()?.cls.nodes ?? 0) + 1); re(m); },
      pick: (id) => {
        // zweistufig: erst auswählen, dann „Für immer festlegen“
        if (ui.pick !== id) { ui.pick = id as SpecId; re(); return; }
        ui.pick = null;
        const e = g.classPick(id as SpecId);
        ui.sel = 1;
        re(e ?? 'Festgelegt – dein Klassenbaum ist offen.');
      },
      geist: (id) => { re(g.classGeist(Number(id))); },
      // 4.7C: Zurücksetzen in zwei Schritten (Spezialisierung und Element bleiben, alle Punkte kommen zurück)
      reset: () => {
        if (!ui.confirm) { ui.confirm = true; re('Noch einmal klicken: alle Knoten und Geistes-Ränge über Rang 1 werden erstattet. Spezialisierung und Element bleiben.'); return; }
        ui.confirm = false; ui.sel = 1;
        re(g.classReset());
      },
      back: done,
    }, done, { wide: true, cls: 'talents classtree' });
    // 4.7C: den gewählten (bzw. nächsten) Knoten in die Mitte des Sternbilds rollen
    requestAnimationFrame(() => {
      const box = this.card.querySelector<HTMLElement>('.ct-scroll');
      const node = this.card.querySelector<SVGGElement>(`.cn[data-id="${ui.sel}"]`) ?? this.card.querySelector<SVGGElement>('.cn.next');
      if (!box || !node) return;
      const r = node.getBoundingClientRect(), c = box.getBoundingClientRect();
      box.scrollTop += r.top + r.height / 2 - (c.top + c.height / 2);
      box.scrollLeft += r.left + r.width / 2 - (c.left + c.width / 2);
    });
  }

  /** Zustand des Klassen-Fensters (Reiter, gewählter Knoten) über das Schließen hinaus */
  private classUi: ClassUiState | null = null;

  // ---------- Einstellungen ----------

  /** Einstellungen eines Bereichs zurücksetzen (die Grafikstufe wird dabei wieder automatisch gewählt) */
  private resetSettings(tab: SettingsTab) {
    if (tab === 'grafik') this.game.setQuality('auto');
    this.game.settings.reset(tab);
  }

  /** Regler: Anzeige neben dem Regler und Füllung der Schiene nachführen */
  private slide(el: HTMLElement, value: number, unit: string) {
    el.style.setProperty('--fill', `${((value - +(el as HTMLInputElement).min) / (+(el as HTMLInputElement).max - +(el as HTMLInputElement).min)) * 100}%`);
    el.parentElement!.querySelector('output')!.textContent = `${value}${unit}`;
  }

  showSettings(back: () => void, tab: SettingsTab = this.settingsTab) {
    this.settingsTab = tab;
    const g = this.game;
    const s = g.settings.data;
    const tabs: [SettingsTab, string][] = [['grafik', 'Grafik & Leistung'], ['steuerung', 'Steuerung'], ['ton', 'Audio'], ['anzeige', 'HUD & Spiel'], ['daten', 'Spielstand']];
    let body = '';
    const handlers: Record<string, Handler> = {
      tab: (id) => this.showSettings(back, id as SettingsTab),
      compendium: () => this.showCompendium(() => this.showSettings(back, tab)),
      reset: () => this.confirm(
        'Alle Einstellungen dieses Bereichs auf die Standardwerte zurücksetzen?', 'Zurücksetzen',
        () => { this.resetSettings(tab); this.game.hud.toast('Standardwerte wiederhergestellt.'); this.showSettings(back, tab); },
        () => this.showSettings(back, tab),
      ),
      back: () => back(),
    };
    const rerender = () => this.keep(() => this.showSettings(back, tab));

    if (tab === 'grafik') {
      const cur = g.renderer.tier;
      const size = g.renderer.drawSize();
      // 4.94A: drei Stufen, von oben nach unten (Kino Ultra, Hoch, Mobil Querformat); der Wechsel wirkt sofort und ohne Neuladen
      body = `<div class="set-group"><h3>Grafikstufe</h3>
          <div class="chips tier-switch">
            ${[...QUALITY_IDS].reverse().map((q) => `<button data-a="q" data-id="${q}" aria-pressed="${!s.qualityAuto && cur === q}">${QUALITY_TIERS[q].label}</button>`).join('')}
            <button data-a="q" data-id="auto" aria-pressed="${s.qualityAuto}">Automatisch</button>
          </div>
          <p class="tier-desc"><b>${QUALITY_TIERS[cur].label}:</b> ${esc(QUALITY_TIERS[cur].description)}</p>
          <p class="soft small">Die Stufe wechselt sofort und ohne Neuladen – das Bild im Hintergrund zeigt sie gleich. Bei „Automatisch“ wählt das Spiel die Stufe für dein Gerät und senkt sie nur, wenn es lange ruckelt. Die Wahl bleibt auf diesem Gerät gespeichert.</p></div>
        <div class="set-group"><h3>Auflösung / Bildschärfe</h3>
          <div class="chips">
            ${RESOLUTION_MODES.map((m) => `<button data-a="res" data-id="${m}" aria-pressed="${s.resolution === m}">${esc(RESOLUTION_LABEL[m])}</button>`).join('')}
          </div>
          <p class="tier-desc"><b>${esc(RESOLUTION_LABEL[s.resolution])}:</b> ${esc(RESOLUTION_HINT[s.resolution])}</p>
          <p class="soft small">Die Grafikstufe deckelt die Pixeldichte (Kino Ultra bis 2,0, Hoch bis 1,5, Mobil Querformat 1,25 – 1,5) und steuert Schattenkarten, Wasser-Spiegelung, Sonnenstrahlen, Gischt und Sichtweiten.</p></div>
        <div class="set-group"><h3>Leistung</h3>
          ${toggleHtml('dynres', 'Dynamische Auflösung', s.dynamicResolution, 'Fällt die Bildrate unter 50, rechnet das Spiel kurz mit weniger Pixeln (höchstens bis 75 % der Bildschärfe) und geht zurück, sobald es wieder flüssig läuft.')}
          ${toggleHtml('fps', 'Bildrate anzeigen', s.showFps, 'Bilder pro Sekunde und Grafikstufe in der Kapitänstafel.')}</div>
        <div class="set-group"><h3>Dein Gerät</h3><div class="facts">
          <div>Aktuelle Stufe<b>${QUALITY_TIERS[cur].label}${s.qualityAuto ? ' (automatisch)' : ''}</b></div>
          <div>Renderauflösung<b>${size.w} × ${size.h}${g.renderer.dynRes.scale < 0.999 ? ` (dynamisch ${Math.round(g.renderer.dynRes.scale * 100)} %)` : ''}</b></div>
          <div>Pixeldichte<b>${g.renderer.pixelRatio().toFixed(2)} (Deckel ${g.renderer.dprCap().toFixed(2)})</b></div>
          <div>Erkanntes Gerät<b>${esc(g.detected.reason)}</b></div>
          <div>Vorschlag<b>${QUALITY_TIERS[g.detected.tier].label}</b></div>
          <div>Grafikschnittstelle<b>WebGL 2${g.webgpu === 'ja' ? ' (WebGPU wäre verfügbar)' : ''}</b></div>
        </div>${g.detected.software ? GPU_HINT : ''}</div>`;
      handlers.q = (id) => { g.setQuality(id === 'auto' ? 'auto' : (id as QualityTier)); rerender(); };
      handlers.dynres = () => { g.settings.update({ dynamicResolution: !s.dynamicResolution }); rerender(); };
      handlers.res = (id) => { if (isResolutionMode(id)) { g.settings.update({ resolution: id }); rerender(); } };
      handlers.fps = () => { g.settings.update({ showFps: !s.showFps }); rerender(); };
    }

    if (tab === 'steuerung') {
      const binds = g.input.getKeyBindings();
      body = ACTION_GROUPS.map((grp) => `<div class="set-group"><h3>${grp.label}</h3>
          <ul class="binds">${grp.actions.map((a) => `<li><span>${ACTION_LABELS[a]}</span>
            <div class="keys">${binds[a].map((c) => `<kbd>${esc(g.input.keyLabel(c))}</kbd>`).join('') || '<span class="soft small">–</span>'}</div>
            <button class="mini" data-a="rebind" data-id="${a}">Ändern</button></li>`).join('')}</ul></div>`).join('')
        + `<button class="secondary" data-a="resetkeys">Tastenbelegung auf Standard zurücksetzen</button>
        <div class="set-group"><h3>Touch</h3>
        <div class="chips">${(['auto', 'on', 'off'] as const).map((m) => `<button data-a="touch" data-id="${m}" aria-pressed="${s.touchControls === m}">${{ auto: 'Automatisch', on: 'Immer an', off: 'Aus' }[m]}</button>`).join('')}</div></div>
        <div class="set-group"><h3>Kamera</h3>${toggleHtml('invert', 'Vertikal umkehren', s.invertLookY)}</div>
        <div class="set-group"><h3>Gamepad</h3>
        <p class="soft">${g.input.padConnected ? 'Gamepad verbunden.' : 'Kein Gamepad erkannt – drück eine Taste am Gamepad, damit der Browser es findet.'}<br>
        Linker Stick: Steuern · Rechter Stick: Kamera · A: Angriff · B: Ausweichen · X: Aktion · Y: Schwerer Angriff · LB/RB: Breitseiten · LT/RT: Fähigkeiten · Start: Pause</p></div>`;
      handlers.rebind = (id) => this.captureKey(id as ActionId, rerender);
      handlers.resetkeys = () => { g.settings.update({ keyBindings: {} }); rerender(); };
      handlers.touch = (id) => { g.settings.update({ touchControls: id as Settings['touchControls'] }); rerender(); };
      handlers.invert = () => { g.settings.update({ invertLookY: !s.invertLookY }); rerender(); };
    }

    if (tab === 'ton') {
      const vols: [keyof Settings['volume'], string][] = [['master', 'Gesamt'], ['music', 'Musik'], ['sfx', 'Effekte'], ['ambient', 'Umgebung'], ['voice', 'Stimmen']];
      body = `<div class="set-group"><h3>Mischpult</h3>${toggleHtml('muteall', 'Stumm', s.muted, 'Alle Klänge aus – die Regler bleiben, wie sie sind.')}
        ${vols.map(([k, label]) => sliderHtml({ label, input: 'vol', id: k, min: 0, max: 100, step: 5, value: Math.round(s.volume[k] * 100), unit: ' %' })).join('')}</div>
        <div class="set-group"><h3>Fokus</h3>${toggleHtml('mute', 'Stumm, wenn das Fenster nicht aktiv ist', s.muteWhenUnfocused, 'Musik und Klänge pausieren, solange du in einem anderen Tab oder Programm bist.')}</div>
        <div class="set-group"><h3>Gerade zu hören</h3><p class="note">${audio.currentTrackTitle ? `♪ <b>${esc(audio.currentTrackTitle)}</b>` : 'Begleitmusik des Spiels (mit eigenen Stücken lässt sie sich ersetzen)'}</p></div>`;
      handlers.mute = () => { g.settings.update({ muteWhenUnfocused: !s.muteWhenUnfocused }); rerender(); };
      handlers.muteall = () => { g.settings.update({ muted: !g.settings.data.muted }); audio.play('ui'); rerender(); };
      handlers.vol = (val, el) => {
        const k = el.dataset.id as keyof Settings['volume'];
        g.settings.update({ volume: { ...g.settings.data.volume, [k]: +val / 100 } });
        this.slide(el, +val, ' %');
      };
    }

    if (tab === 'anzeige') {
      body = `<div class="set-group"><h3>Lesbarkeit</h3>
          <div class="opt"><span class="label">Textgröße</span><div class="chips">
            ${[[1, 'Normal'], [1.15, 'Groß'], [1.3, 'Sehr groß']].map(([v, l]) => `<button data-a="text" data-id="${v}" aria-pressed="${s.textScale === v}">${l}</button>`).join('')}
          </div></div>
          ${sliderHtml({ label: 'HUD-Größe', input: 'hudscale', min: 80, max: 140, step: 5, value: Math.round(s.hudScale * 100), unit: ' %' })}
          ${toggleHtml('cb', 'Farbenblind-freundlich', s.colorblind, 'Orange und Blau statt Rot und Grün, dazu eindeutige Formen auf der Karte.')}</div>
        <div class="set-group"><h3>Einblendungen</h3>
          ${toggleHtml('sector', 'Sektor- und Titel-Einblendung', s.sectorBanner, 'Beim Segeln in einen neuen Sektor erscheinen der Name der Macht und das laufende Musikstück.')}
          ${toggleHtml('numbers', 'Schadenszahlen', s.damageNumbers, 'Zahlen über den Gegnern; Hinweise wie „Parade!“ bleiben.')}
          <div class="opt"><span class="label">Crew-Leiste</span><div class="chips" role="group" aria-label="Crew-Leiste">
            ${([['right', 'Rechts'], ['left', 'Links']] as const).map(([v, l]) => `<button data-a="crewdock" data-id="${v}" aria-pressed="${s.crewDock === v}">${l}</button>`).join('')}
          </div></div>
          <p class="note">Die Stationsleiste F1 – F5 steht senkrecht am unteren Bildrand – rechts (Standard) oder links über dem Chat.</p></div>
        <div class="set-group"><h3>Kamera</h3>
          ${sliderHtml({ label: 'Kamera-Erschütterung', input: 'camshake', min: 0, max: 100, step: 5, value: Math.round(s.camShake * 100), unit: ' %' })}
          <p class="note">Stöße bei Treffern, Kanonensalven und Rammstößen. 0 % schaltet sie ganz ab.</p></div>
        <div class="set-group"><h3>Ausrüstung</h3>
          ${sliderHtml({ label: 'Ausrüstungs-Aura', input: 'gearaura', min: 0, max: 100, step: 5, value: Math.round(s.gearAura * 100), unit: ' %' })}
          <p class="note">Funken, Glut und Sternenstaub der Kaiser- und Endgame-Ausrüstung samt leuchtender Säume. Im Kampf werden sie stärker.</p></div>`;
      handlers.text = (id) => { g.settings.update({ textScale: +id }); rerender(); };
      handlers.hudscale = (val, el) => { g.settings.update({ hudScale: +val / 100 }); this.slide(el, +val, ' %'); };
      handlers.cb = () => { g.settings.update({ colorblind: !s.colorblind }); rerender(); };
      handlers.sector = () => { g.settings.update({ sectorBanner: !s.sectorBanner }); rerender(); };
      handlers.numbers = () => { g.settings.update({ damageNumbers: !s.damageNumbers }); rerender(); };
      handlers.crewdock = (id) => { g.settings.update({ crewDock: id === 'left' ? 'left' : 'right' }); rerender(); };
      handlers.camshake = (val, el) => { g.settings.update({ camShake: +val / 100 }); this.slide(el, +val, ' %'); };
      handlers.gearaura = (val, el) => { g.settings.update({ gearAura: +val / 100 }); this.slide(el, +val, ' %'); };
    }

    if (tab === 'daten') {
      body = this.safeData.html();
      Object.assign(handlers, this.safeData.handlers(() => this.showSettings(back, tab)));
      // die Sicherungen liegen in der Datenbank: nachladen und nur neu zeichnen, wenn sich etwas geändert hat
      void this.safeData.load().then((changed) => { if (changed && this.settingsTab === 'daten' && this.card.querySelector('.safe-data')) rerender(); });
    }

    this.open(
      `<div class="set-head"><h2 class="fell">Einstellungen</h2>${tab === 'daten' ? '' : '<button class="mini" data-a="reset" title="Diesen Bereich auf die Standardwerte zurücksetzen">Zurücksetzen</button>'}</div>
      <div class="tabs" role="tablist">${tabs.map(([id, l]) => `<button data-a="tab" data-id="${id}" aria-pressed="${id === tab}"${id === tab ? ' data-focus' : ''}>${l}</button>`).join('')}<button data-a="compendium">Item-Kompendium</button></div>
      ${body}
      <button class="primary" data-a="back">Fertig</button>`,
      handlers,
      back,
      { wide: true, cls: 'aaa-settings' },
    );
  }

  // ---------- Item-Kompendium ----------

  /** Zeilen der Liste (links); `save` = Spielstand für die Besitz-Anzeige, null im Hauptmenü ohne Spiel */
  private cmpRows(list: readonly CatalogEntry[], sel: string | null, save: SaveData | null): string {
    if (!list.length) return '<p class="cmp-empty">Nichts gefunden. Versuche einen anderen Suchbegriff oder Filter.</p>';
    return list.map((e) => {
      const o = save && e.own ? e.own(save) : null;
      const mark = o?.state === 'owned' ? '✓' : o?.state === 'free' ? '◇' : '';
      return `<button class="cmp-row${e.id === sel ? ' sel' : ''}${o?.state === 'locked' ? ' locked' : ''}" data-a="pick" data-id="${esc(e.id)}" style="--rc:${RARITY[e.rarity].col}">${glyphSvg(e.glyph, e.color, e.color2)}<span><b>${esc(e.name)}</b><small>${esc(e.group)}</small></span><span class="own" aria-hidden="true">${mark}</span></button>`;
    }).join('');
  }

  /** Inspektionskarte (rechts): Vorschau, Name, Seltenheit, Werte, Lore und Herkunft */
  private cmpCard(e: CatalogEntry | null, save: SaveData | null): string {
    if (!e) return '<p class="soft">Wähle links einen Gegenstand, um seine Werte, Geschichte und Herkunft zu sehen.</p>';
    const r = RARITY[e.rarity];
    const o = save && e.own ? e.own(save) : null;
    const own = !o ? '' : o.state === 'owned' ? `<span class="own">✓ ${o.note ? esc(o.note) : 'im Besitz'}</span>` : o.state === 'free' ? '<span class="own">◇ frei wählbar</span>' : `noch nicht freigeschaltet${o.note ? ` (${esc(o.note)})` : ''}`;
    return `<div class="cmp-art">${glyphSvg(e.glyph, e.color, e.color2)}</div>
      <h3>${esc(e.name)}</h3>
      <p class="cmp-sub">${r.mark} ${r.n} · ${esc(e.group)}${e.raid ? ' · Raid-Beute' : ''}${own ? ` · ${own}` : ''}</p>
      ${e.color2 ? `<div class="cmp-palette" aria-hidden="true"><i style="background:${esc(e.color)}"></i><i style="background:${esc(e.color2)}"></i></div>` : ''}
      <p class="lore">${esc(e.desc)}</p>
      <ul class="cmp-stats">${e.stats.map((st) => `<li><span>${esc(st.label)}</span><b${st.good ? ' class="up"' : ''}>${esc(st.value)}</b></li>`).join('')}</ul>
      <p class="cmp-origin"><b>Herkunft:</b> ${esc(e.origin)}</p>`;
  }

  /** Kompendium: alle Gegenstände des Spiels mit Reitern, Seltenheits-Filter, Suche und Inspektionskarte */
  showCompendium(back: () => void) {
    const c = this.cmp;
    const save = this.game.saveData ?? null;
    const all = catalog();
    const tabs: [CatalogCat | 'all' | 'raid', string][] = [['all', 'Alles'], ...CATALOG_CATS.map((k): [CatalogCat, string] => [k.id, k.label]), ['raid', 'Raid-Beute']];
    const { list, sel } = this.cmpView();
    const owned = save ? list.filter((e) => e.own?.(save).state === 'owned').length : 0;
    this.open(
      `<div class="cmp-top"><h2 class="fell">Item-Kompendium</h2><span class="cmp-count">${this.cmpCount(list.length, all.length, owned, !!save)}</span></div>
      <div class="cmp-tools">
        <input class="txt cmp-search" type="search" placeholder="Suchen: Name, Set, Herkunft …" value="${esc(c.q)}" data-input="q" aria-label="Suche im Kompendium" autocomplete="off" spellcheck="false">
        <div class="tabs cmp-cats" role="tablist">${tabs.map(([id, l]) => `<button data-a="cat" data-id="${id}" aria-pressed="${c.cat === id}">${l}</button>`).join('')}</div>
        <div class="chips cmp-rar"><button data-a="rar" data-id="all" aria-pressed="${c.rarity === 'all'}">Alle Seltenheiten</button>${RARITIES.map((r) => `<button data-a="rar" data-id="${r}" aria-pressed="${c.rarity === r}" style="--rc:${RARITY[r].col}">${RARITY[r].mark} ${RARITY[r].n}</button>`).join('')}</div>
      </div>
      <div class="cmp-body">
        <div class="cmp-list">${this.cmpRows(list, sel?.id ?? null, save)}</div>
        <aside class="cmp-card panel" style="--rc:${sel ? RARITY[sel.rarity].col : 'var(--rar-gewoehnlich)'}">${this.cmpCard(sel, save)}</aside>
      </div>
      <button class="primary" data-a="back">Zurück</button>`,
      {
        cat: (id) => { c.cat = id as typeof c.cat; c.sel = null; this.showCompendium(back); },
        rar: (id) => { c.rarity = id as typeof c.rarity; c.sel = null; this.showCompendium(back); },
        pick: (id) => { c.sel = id; this.cmpPaint(); if (matchMedia('(max-width: 759px)').matches) this.card.querySelector('.cmp-card')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); },
        q: (val) => { c.q = val; c.sel = null; this.cmpPaint(); },
        back: () => back(),
      },
      back,
      { wide: true, cls: 'cmp' },
    );
  }

  private cmpCount(shown: number, total: number, owned: number, hasSave: boolean) {
    return `${shown} von ${total} Einträgen${hasSave ? ` · ${owned} im Besitz` : ''}`;
  }

  private cmpView() {
    const list = filterCatalog(catalog(), { cat: this.cmp.cat, rarity: this.cmp.rarity, query: this.cmp.q });
    return { list, sel: list.find((e) => e.id === this.cmp.sel) ?? list[0] ?? null };
  }

  /** Liste und Karte neu zeichnen, ohne die Seite neu aufzubauen (das Suchfeld behält den Fokus, die Liste ihre Stelle) */
  private cmpPaint() {
    const save = this.game.saveData ?? null;
    const { list, sel } = this.cmpView();
    const listEl = this.card.querySelector<HTMLElement>('.cmp-list');
    const cardEl = this.card.querySelector<HTMLElement>('.cmp-card');
    if (!listEl || !cardEl) return;
    const y = listEl.scrollTop;
    listEl.innerHTML = this.cmpRows(list, sel?.id ?? null, save);
    listEl.scrollTop = y;
    cardEl.style.setProperty('--rc', sel ? RARITY[sel.rarity].col : 'var(--rar-gewoehnlich)');
    cardEl.innerHTML = this.cmpCard(sel, save);
    const owned = save ? list.filter((e) => e.own?.(save).state === 'owned').length : 0;
    const count = this.card.querySelector('.cmp-count');
    if (count) count.textContent = this.cmpCount(list.length, catalog().length, owned, !!save);
  }

  private captureKey(action: ActionId, done: () => void) {
    const g = this.game;
    const overlay = document.createElement('div');
    overlay.className = 'capture';
    overlay.innerHTML = `<div>${esc(ACTION_LABELS[action])}<br><span class="small">Drück eine Taste oder Maustaste … (Esc = abbrechen)</span></div>`;
    document.body.appendChild(overlay);
    this.capturing = true;
    const finish = (code: string | null) => {
      overlay.remove();
      g.input.captureNext = null;
      // Erst nach diesem Tastendruck wieder auf Esc im Menü reagieren
      setTimeout(() => { this.capturing = false; }, 0);
      if (code && !FIXED_CODES.includes(code)) {
        const binds: Partial<Record<ActionId, string[]>> = {};
        const cur = g.input.getKeyBindings();
        for (const a of ACTION_IDS) {
          // Neue Taste wird Haupttaste, die bisherige Haupttaste bleibt als zweite. Andere Aktionen verlieren die Taste.
          const list = a === action ? [code, ...cur[a].filter((c) => c !== code)].slice(0, 2) : cur[a].filter((c) => c !== code);
          if (JSON.stringify(list) !== JSON.stringify(DEFAULT_KEYS[a])) binds[a] = list;
        }
        g.settings.update({ keyBindings: binds });
      }
      done();
    };
    g.input.captureNext = (code) => finish(code);
    overlay.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      finish(e.pointerType === 'mouse' ? 'Mouse' + e.button : null);
    });
    overlay.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ---------- Dialoge ----------

  confirm(text: string, yes: string, onYes: () => void, onNo: () => void) {
    this.open(
      `<p>${esc(text)}</p><div class="row"><button class="secondary" data-a="no" data-focus style="min-width:min-content">Abbrechen</button><button class="danger" data-a="yes" style="min-width:min-content">${esc(yes)}</button></div>`,
      { yes: () => onYes(), no: () => onNo() },
      onNo,
    );
  }

  message(title: string, text: string, onOk: () => void) {
    this.open(`<h2 class="fell">${esc(title)}</h2><p>${esc(text)}</p><button class="primary" data-a="ok">OK</button>`, { ok: () => onOk() }, onOk);
  }
}

/** 5.0b: Dossier-Karten (`data-drag` = Offizier) auf Posten (`data-drop` = Index) ziehen; Maus und Stift über HTML5-Ziehen */
function wireDrag(root: HTMLElement, drop: (uid: string, post: number) => void) {
  let uid = '';
  root.addEventListener('dragstart', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-drag]');
    if (!el) return;
    uid = el.dataset.drag ?? '';
    e.dataTransfer?.setData('text/plain', uid);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    root.classList.add('dragging');
  });
  root.addEventListener('dragend', () => { uid = ''; root.classList.remove('dragging'); root.querySelectorAll('.drop-hot').forEach((x) => x.classList.remove('drop-hot')); });
  root.addEventListener('dragover', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-drop]');
    if (!t || !uid) return;
    e.preventDefault();
    root.querySelectorAll('.drop-hot').forEach((x) => x !== t && x.classList.remove('drop-hot'));
    t.classList.add('drop-hot');
  });
  root.addEventListener('drop', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-drop]');
    if (!t || !uid) return;
    e.preventDefault();
    drop(uid, +(t.dataset.drop ?? 0));
  });
}
