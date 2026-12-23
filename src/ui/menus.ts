import { RESOLUTION_HINT, RESOLUTION_LABEL, RESOLUTION_MODES, isResolutionMode } from '../render/resolution';
import type { CouncilCard } from '../data/allegiance';
import { classScreenHtml, newClassUi, type ClassUiState } from './classScreen';
import type { SpecId } from '../data/classes';
import { ACTION_GROUPS, ACTION_IDS, ACTION_LABELS, DEFAULT_KEYS, FIXED_CODES, type ActionId } from '../data/actions';
import { QUALITY_IDS, QUALITY_TIERS, type QualityTier } from '../data/qualityTiers';
import { FACTION_LABELS, RANKS } from '../data/ranks';
import type { Game } from '../core/game';
import type { SaveData } from '../core/save/types';
import type { Settings, SettingsTab } from '../core/settings';
import { fmtInt, fmtNum } from '../core/format';
import { EDGE_WALL } from '../data/world';
import { WEATHER_STATES, WEATHER_STATE_IDS, type WeatherStateId } from '../world/weatherDirector';
import { formatClock } from '../world/timeOfDay';
import { FIGUREHEAD_DEFS, FIGUREHEAD_MODELS, STORY_FIGUREHEADS, figureheadModel } from '../data/figureheads';
import { FIGUREHEADS, FIGUREHEAD_IDS, SHIP_EFFECTS, SHIP_EFFECT_IDS, type FigureheadCosmeticId, type ShipEffectId } from '../data/shipCosmetics';

import { FLAGS, FLAG_DESC, HULL_COLORS, SAIL_COLORS, SHIP_CLASSES, STRIPE_COLORS, type ShipLook } from '../data/ships';
import { EVO_BRANCHES, shipEvolutionTier, type EvoBranch } from '../data/shipEvolution';
import { parsePick, samePick, type YardPick } from '../data/yardPreview';
import type { YardView } from '../world/seaWorld';
import { EVO_UPKEEP_MAX } from '../data/balanceConfig';
import { esc, pickFile } from './dom';
import { SafeDataScreen } from './safeDataScreen';
import { SaveSystem } from '../db/saveSystem';
import { SOCKET_BY_ID } from '../gear600/catalog';
import { crewTableHtml, skipSealReveal, startSealReveal, tavernHtml, type CrewScreenCtx, type CrewTab, type TavernTab } from './crewScreens';
import { harborHtml, type HarborTab } from './harborScreens';
import { NAME_IDEAS, isFormation, isRoute, isStance } from '../fleet/fleetData';
import { armadaHtml, startArmadaClock, type ArmadaSub } from './armadaScreens';
import { fortressDoneHtml, fortressHtml, outpostHtml, plannerHtml, siegeHtml, type FortressScene } from './raidScreens';
import type { FortressWin, OutpostWin } from '../core/raidCommand';
import type { SpoilsChoice } from '../raid/raidSpoils';
import { boardingHtml, startCountUp } from './boardingScreen';
import type { BoardReport } from '../crew/boardPrize';
import { OFFICER_DEFS } from '../crew/crewOfficers';
import { CREW_ECON } from '../crew/crewData';
import { postsOf, type Banner, type PullResult, type ShopItem } from '../crew/crewRules';
import { askView, choiceView, councilView, dialogView, encounterView, harborView, pledgeView, shrineView, storyView } from './views/townView';
import { btn, btnRow, glyph, tip } from './nautical/parts';
import { lookMedal } from './nautical/people';
import { isAdminSection, masterAdmin, type AdminSection } from './masterAdmin';
import { sceneBarHtml, TitleScenes } from './titleScenes';
import { keyCap, sign } from './nautical/signs';
import { yardAmmo, yardCams, yardClasses, yardDeco, yardFrame, yardPaint, yardUpgrades, type YardTab } from './views/yardView';
import { captureView, creditsView, importView } from './views/frontView';
import { optRow, pauseView, pickCard, pickChip, settingsView, toolView } from './views/pauseView';
import { FIRST_GOOD, kontorView, marketView, smithView, type MarketTab, type SmithTab } from './views/shopView';
import { honorView, rankingView, trophyView, type HonorTab, type RankTab, type TrophyTab } from './views/honorView';
import { codexCard, codexCount, codexTiles, codexView, type CodexCat, type CodexState } from './views/codexView';
import { nauticalSound } from './nautical/sounds';
import { sliderHtml, toggleHtml } from './components';
import { aaaCrown, aaaLockup } from './aaaCrown';
import { AaaMotes } from './aaaAtmos';
import { IntroTrailer, trailerAvailable } from './introTrailer';
import { trailerLength } from '../data/introTrailer';
import { FLAG_CLOTHS, flagPic, itemPic } from './nautical/itemPics';
import { fadeSwitched, tabsBefore } from './tabFade';
import { faceMemo, memoWho } from './faceMemo';
import { catalog, filterCatalog } from '../data/catalog';
import { QUEST_BY_ID, TOWN_NPCS, type QuestDef, type TownNpcDef } from '../data/quests';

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
import { RARITY, type Rarity } from '../data/rarity';
import { type AmmoId } from '../data/ships';
import { type GoodId } from '../data/economy';
import type { IslandDef } from '../data/regions';
import { appDownload, gameUrl, installHelp, installWay, promptInstall, shareGame } from '../core/install';
import { onlineBadge } from '../net/onlineStatus';
import { audio } from '../audio/audio';
import { FACTIONS, type FactionId } from '../data/factions';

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

/** Alle Menübildschirme: Titel, Spielstände, Neues Spiel, Einstellungen, Pause. */
const GPU_HINT_TEXT = `Dein Browser benutzt gerade <b>nicht deine Grafikkarte</b> – darum läuft das Spiel nur auf der niedrigsten Stufe. So schaltest du sie ein: <b>Chrome/Edge:</b> Einstellungen → System → „Grafikbeschleunigung verwenden, wenn verfügbar“ einschalten. <b>Firefox:</b> Einstellungen → Allgemein → Leistung → „Hardwarebeschleunigung verwenden, wenn verfügbar“. Danach den Browser ganz schließen und neu öffnen.`;
const GPU_HINT = `<p class="warn">${GPU_HINT_TEXT}</p>`;

export class Menus {
  private screen: HTMLElement;
  private card: HTMLElement;
  private handlers: Record<string, Handler> = {};
  private back: (() => void) | null = null;
  private settingsTab: SettingsTab = 'grafik';
  /** 6.0: Reiter „Spielstand“ (Speicherstatus, Notfall-Backup, Sicherungen) */
  private safeData = new SafeDataScreen(this);
  /** Werft: gewählte Vorschau (Stufe oder Klasse), ob die Werft offen ist, und Verzögerung der Hover-Vorschau */
  /** zuletzt offener Reiter der Werft (Ausbau, Klassen, Munition, Anstrich) */
  private yardPage: YardTab = 'yard';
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
  /** 6.0: Szenen-Wechsler des Startbildschirms */
  private scenes: TitleScenes | null = null;
  /** 4.9.7a: laufender Trailer (Vollbild-Hülle) */
  private trailer: IntroTrailer | null = null;
  private hoverAt = 0;
  /** Zustand des Kompendiums (Reiter, Seltenheit, Suche, gewählter Eintrag) */
  private cmp: CodexState = { cat: 'all', rarity: 'all', q: '', sel: null };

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
    this.card.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      if (el.dataset.input) this.run(this.handlers[el.dataset.input], el.value, el);
    });

    addEventListener('keydown', (e) => {
      if (this.screen.hidden || this.capturing) return;
      if (e.key === 'Escape') { e.preventDefault(); this.back?.(); }
      else if (e.key === 'ArrowDown' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); this.moveFocus(1); }
      else if (e.key === 'ArrowUp' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); this.moveFocus(-1); }
      else if (this.scenes && (e.key === 'PageDown' || e.key === 'PageUp')) { e.preventDefault(); this.scenes.step(e.key === 'PageDown' ? 1 : -1); }
    });
    // Gamepad im Menü: Steuerkreuz/Stick = Auswahl, A = bestätigen, B = zurück
    this.game.online.subscribe(() => this.paintOnline());
    this.game.input.onPadButton((b) => {
      if (this.screen.hidden) return;
      if (b === 12 || b === 14) this.moveFocus(-1);
      else if (b === 13 || b === 15) this.moveFocus(1);
      else if (b === 0) (document.activeElement as HTMLElement | null)?.click();
      else if (b === 1) this.back?.();
      else if (this.scenes && (b === 4 || b === 5)) this.scenes.step(b === 5 ? 1 : -1);
      else if (b === 9 && this.game.state.is('pause')) this.game.resume();
    });
  }

  get visible() { return !this.screen.hidden; }

  hide() {
    this.leaveYard();
    // 4.9.7b: Staub-Schleife des Hauptmenüs beenden (lief sonst im Spiel als leere requestAnimationFrame-Schleife weiter)
    this.mainMotes?.dispose();
    this.mainMotes = null;
    this.scenes?.dispose();
    this.scenes = null;
    this.screen.hidden = true;
    this.screen.inert = true; // 6.0: das Fenster blendet noch 0,17 s aus – Tasten und Klicks gehören schon wieder dem Spiel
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
    this.scenes?.dispose();
    this.scenes = null;
    this.yardOpen = !!opts.yard;
    this.screen.classList.toggle('yard', !!opts.yard);
    const tabs = this.screen.hidden ? null : tabsBefore(this.card);
    this.card.innerHTML = html;
    if (tabs) fadeSwitched(this.card, tabs);
    // 6.0: gemalte Insel-Vorschau (Raid-Planer, Lage-Tafel): die Zeichenfläche gehört dem Kartenwerk und füllt sich von selbst
    for (const b of this.card.querySelectorAll<HTMLElement>('[data-isle]')) { const pv = this.game.islandPreview(b.dataset.isle!, Number(b.dataset.size)); if (pv) b.prepend(pv.canvas); }
    // 6.0: Fenster mit Nautik-Kopfzeile (`nautical/parts.windowBody`) tragen das neue Fensterkleid (`nauticalTheme.css`)
    const nautic = !!this.card.querySelector(':scope > .nt-win-head');
    // 4.9.7b: jede Menükarte trägt das AAA-Design (`aaa.css`, Obsidian & Altgold) – vor dem Spiel wie im Spiel; Titelbildschirme gestalten sich selbst
    this.card.className = `card${opts.wide ? ' wide' : ''}${opts.cls ? ` ${opts.cls}` : ''}${opts.title ? '' : ' aaa aaa-surface orn'}${nautic ? ' nt-win' : ''}`;
    // 4.9.7b-Polish: Königskopf – der erste Titel der Karte steht über der Goldlinie mit Kompass-Raute (Titel in einer Kopfzeile: die Zeile trägt die Linie)
    const h2 = opts.title ? null : this.card.querySelector<HTMLElement>('h2.fell');
    if (h2) (h2.parentElement?.matches('.set-head, .cmp-top') ? h2.parentElement : h2).classList.add('aaa-gilt');
    this.screen.classList.toggle('clear', !!opts.clear);
    this.screen.classList.toggle('title', !!opts.title);
    this.screen.classList.toggle('aaa-screen', !!opts.title);
    this.handlers = handlers;
    this.back = back;
    this.screen.hidden = false;
    this.screen.inert = false;
    this.screen.scrollTop = 0;
    // Handy: der gewählte Reiter einer seitlich rollenden Leiste ist immer im Bild
    for (const t of this.card.querySelectorAll<HTMLElement>('.v-rail > [aria-selected="true"], .yd-cams [aria-pressed="true"], .v-setlist > [aria-pressed="true"]')) { const p = t.parentElement; if (p && p.scrollWidth > p.clientWidth + 2) p.scrollLeft = t.offsetLeft - p.offsetLeft - (p.clientWidth - t.offsetWidth) / 2; }
    // 4.7C: solange ein Menü offen ist, ruhen die Welt-Hinweise (Sprechen-Plakette, Aktionsleiste der Welt)
    document.documentElement.classList.add('menu-open');
    this.game.hud?.recheck(); // 6.0: eine sichtbare Meldung nimmt den Platz des neuen Titels sofort ein, nicht erst beim nächsten Takt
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
   * Einstellungen, Cinematic-Trailer, Mitwirkende), rechts die sieben Kinoszenen der Titel-Regie (6.0, mit Szenen-Wechsler) unter Vignette,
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
    const lp = last?.data?.player, pv = last?.data ? g.continuePreview(last.data) : null;
    const first = lp && pv
      ? `<button class="aaa-nav-item first ttl-save" data-a="continue" data-id="${last.slot}" data-focus>${lookMedal(`stand:${last.slot}`, lp.name, pv.look, { size: 'lg', cls: 'ttl-face', still: faceMemo.get(memoWho(last.slot, lp.name)) })}
          <span class="ttl-id"><span class="lead">Weiter</span><small>${esc(lp.name)} · Stufe ${lp.level} · ${esc(FACTION_LABELS[lp.faction])}</small>
          <span class="ttl-log"><span>${glyph('ship')}${esc(pv.ship)}</span><span>${glyph('anchor')}${esc(pv.place)}</span><span>${glyph('hourglass')}${esc(pv.time)}</span></span></span></button>`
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
            <button class="aaa-link" data-a="preview" data-tip="Alle 15 Klassen mit Formen, Geistes-Faji und Ultimates an Land und auf See ansehen – ohne Spielstand">Klassenvorschau</button>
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
          <div class="aaa-foot-r">${sceneBarHtml(g.titleShow)}<p class="aaa-ver">Version ${esc(__APP_VERSION__)}<span> · ${esc(__BUILD_DATE__)}</span></p></div>
        </footer>
      </div>`,
      {
        scene: (id) => this.scenes?.pick(+id),
        'sc-prev': () => this.scenes?.step(-1),
        'sc-next': () => this.scenes?.step(1),
        'sc-auto': () => this.scenes?.toggle(),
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
      this.scenes = new TitleScenes(root.querySelector<HTMLElement>('.ttl-scenes')!, g.titleShow);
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
    this.open(creditsView(), { back }, back, { wide: true, cls: 'nt-win tall aaa-credits' });
  }

  /** 4.8.1: Status-Badge „Server online · X Kapitäne“ bzw. „Lokal-Shard · X aktiv“ (Hinweis beim Darüberfahren oder Antippen) */
  private onlineHtml(): string {
    const v = onlineBadge(this.game.online.snapshot);
    return `<div class="online-badge" data-online data-tone="${v.tone}" tabindex="0" role="status" aria-live="polite" aria-describedby="online-tip">
      <span class="online-dot" aria-hidden="true"></span><span class="online-text">${esc(v.text)}</span><span class="online-info" aria-hidden="true">i</span>
      <span class="online-tip" id="online-tip" role="tooltip">${esc(v.tip)}</span>
    </div>`;
  }

  /**
   * 6.0: Menüpunkt „Klassenvorschau“ zeigt, dass die Bühne vorbereitet wird; die Rückgabe stellt ihn wieder her und sagt, ob das Hauptmenü noch
   * offen ist
   */
  previewBusy(): () => boolean {
    const b = this.card.querySelector<HTMLButtonElement>('.aaa-link[data-a="preview"]');
    if (!b) return () => true;
    const text = b.textContent;
    b.textContent = 'Bühne wird vorbereitet …';
    b.setAttribute('aria-busy', 'true');
    return () => { b.textContent = text; b.removeAttribute('aria-busy'); return b.isConnected; };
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
      importView(data, slots),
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
      { cls: 'nt-win w-import' },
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
      pauseView(g, `<header class="pause-brand">${aaaCrown('pause', 'Sturmkrone')}<i class="crown-rule" aria-hidden="true"></i><h2 class="fell">Pause</h2></header>`, {
        workshop: workshopUnlocked(), raid: !!g.world.raid && !g.world.raid.over,
        tools: btn('Update 6.0 Master-Admin', 'admin', { icon: 'star' }),
      }),
      {
        resume: () => g.resume(),
        look: () => g.openEditor(null),
        map: () => { g.resume(); g.openWorldMap(); },
        quests: () => { g.resume(); g.openQuestLog(); },
        inv: () => { g.resume(); g.openInventory(); },
        compendium: () => this.showCompendium(() => this.showPause()),
        talents: () => this.showTalents(() => this.showPause()),
        admin: () => this.showMasterAdmin(() => this.showPause()),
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
      { cls: 'nt-win w-pause' },
    );
  }

  // ---------- Update 6.0 Master-Admin ----------

  /** zuletzt gewählter Bereich des Master-Admins (diese Sitzung) */
  private adminSec: AdminSection = 'schnell';

  /**
   * „Update 6.0 Master-Admin“: alle Testknöpfe an einem Ort (ui/masterAdmin.ts). Admin-Gaben bleiben getrennt vom Verdienten gespeichert, Klasse,
   * Ausbaustufen und Simulatoren gelten nur für diese Sitzung.
   */
  showMasterAdmin(back: () => void, msg = '') {
    const g = this.game, re = (m = '') => this.keep(() => this.showMasterAdmin(back, m));
    const v = masterAdmin(this.adminSec, {
      g, re, me: () => this.showMasterAdmin(back),
      late: (m) => { if (!this.screen.hidden && this.card.classList.contains('w-master')) re(m); else if (m) g.hud.toast(m, 4); },
      tavern: (b) => this.showTavern(b), table: (tab, b) => this.showCrewTable(tab, b),
    }, msg);
    if (!v) return;
    this.open(v.html, {
      ...v.acts,
      sec: (id) => { if (isAdminSection(id)) { this.adminSec = id; this.nextFocus = `[data-a="sec"][data-id="${id}"]`; this.showMasterAdmin(back); } },
      back,
    }, back, { cls: 'w-set w-tools w-master' });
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

  // ---------- Belagerung (Raid) ----------

  /** Belagerung vorbereiten: Festung, die zwei Angriffswege, Flotte und Söldner-Eskorten; „Belagerung beginnen“ startet die Instanz */
  showRaid(def: IslandDef, mercs = 0, msg = '') {
    const g = this.game;
    const b = g.raidBriefing(def);
    if (!b) return;
    const F = FACTIONS[def.factionId ?? 'marine'], back = () => g.resume(), m = Math.min(mercs, Math.max(0, b.mercSlots));
    const re = (n = m, t = '') => this.keep(() => { this.showRaid(def, n, t); });
    const v = g.raidCmd.view();
    this.open(
      siegeHtml({
        name: def.name, power: F.name, epithet: F.epithet, reason: b.access.reason, allowed: b.access.allowed, level: b.level, playerLevel: b.playerLevel, first: b.firstClear,
        own: b.own, max: b.max, mercs: m, mercRoom: b.mercSlots, price: b.price, gold: g.playerGold, msg,
      }, { mode: v?.mode ?? 'begleiten', party: v?.party ?? [] }, g.raidChart(def.id, 320)),
      {
        merc: () => re(m + 1),
        unmerc: () => re(Math.max(0, m - 1)),
        rdMode: (id) => { g.raidCmd.setMode(id === 'wache' ? 'wache' : 'begleiten'); nauticalSound('latch'); re(); },
        go: () => { const err = g.beginRaid(def, m); if (err) re(m, err); else nauticalSound('thunder'); },
        back,
      },
      back,
      { wide: true, cls: 'crew-desk raid-brief' },
    );
  }

  // ---------- Gespräche und Läden ----------

  /** Gespräch mit einer Stadtbewohnerin/einem Stadtbewohner. done = gerade abgeschlossene Aufträge */
  /** Wohin „Auf Wiedersehen“ führt (Spiel oder Hafenmenü) */
  dialogExit: () => void = () => this.game.resume();

  /** Siegel am Bewohner: ! hat Arbeit, ? wartet auf deinen Bericht */
  private questMark(id: string): '' | '!' | '?' {
    const qs = this.game.questSys, s = this.game.saveData; if (!qs || !s) return '';
    return qs.available(id).length ? '!' : s.progress.quests.some((p) => { const st = qs.step(p.id); return st?.type === 'talk' && st.npc === id; }) ? '?' : '';
  }

  showDialog(npc: TownNpcDef, done: QuestDef[] = [], msg = '') {
    const g = this.game;
    const exit = this.dialogExit;
    const qs = g.questSys;
    const save = g.saveData;
    if (!qs || !save) return;
    const line = npc.greet[Math.floor(Math.random() * npc.greet.length)];
    // 4.93-Audio: Figuren mit Sprachaufnahmen sprechen ihren Gruß (Text = Aufnahme, src/data/voiceLines.json)
    audio.npcLine(npc.id, line);
    this.open(
      dialogView(g, npc, { line, done, offers: qs.available(npc.id).map((q) => ({ ...q, intro: qs.introOf(q) })), running: save.progress.quests.map((p) => QUEST_BY_ID[p.id]).filter((q) => q && q.giver === npc.id).flatMap((q) => { const st = qs.step(q.id); return st ? [{ q, step: st.text }] : []; }), msg, mark: (id) => this.questMark(id) }),
      {
        accept: (id) => { g.acceptQuest(id); this.showDialog(npc, [], 'Auftrag angenommen! Das Ziel siehst du oben rechts.'); },
        shop: () => this.openShop(npc),
        dice: (id) => this.showDialog(npc, [], g.dice(+id)),
        recruit: () => this.showTavern(() => this.showDialog(npc, [])),
        bye: exit,
      },
      exit,
      { cls: 'w-talk' },
    );
  }

  /**
   * Begegnung auf See (4.5C): Schiffbrüchige oder Schmuggler-Rendezvous – Erzähltext und Auswahl. Jede Wahl ist ein Eintrag mit Titel, Erklärung und
   * Knopf (gesperrt mit Grund); `onPick` bekommt ihre Kennung, `onClose` gilt für „Später“ und Esc.
   */
  showEncounter(e: EncounterView, onPick: (id: string) => void, onClose: () => void) {
    this.open(
      encounterView(e),
      { pick: (id) => onPick(id ?? ''), close: () => onClose() },
      onClose,
      { cls: 'w-enc' },
    );
  }

  /** 4.7A: Wahl ohne Ausweg (Einführung: erste Faji-Kunst) */
  showChoice(v: { kicker: string; title: string; text: string; choices: { id: string; label: string; sub: string; tag?: string; color: string; button: string }[] }, onPick: (id: string) => void) {
    this.open(
      choiceView(v),
      { pick: (id) => onPick(id ?? '') },
      null,
      { cls: 'w-enc' },
    );
  }

  /**
   * 4.7E: Rat der Gesandten – fünf Teams (Gesandter, Leitspruch, Lage im Krieg der Mächte) und der versiegelte Marine-Pfad. Die Wahl führt zuerst in
   * den Bestätigungs-Dialog (`showPledgeConfirm`); „Bedenkzeit“ schließt den Rat, der Auftrag bleibt offen.
   */
  showCouncil(cards: CouncilCard[], onPick: (id: string) => void, onLater: () => void, msg = '') {
    this.open(
      councilView(cards, msg),
      { pick: (id) => onPick(id ?? ''), later: () => onLater() },
      onLater,
      { cls: 'w-council' },
    );
  }

  /** 4.7E: Bestätigung des Schwurs – einmalige, dauerhafte Entscheidung (Text `PLEDGE_TEXT`) mit den Folgen in Klartext */
  showPledgeConfirm(c: CouncilCard, campaign: string, onYes: () => void, onNo: () => void) {
    this.open(
      pledgeView(c, campaign),
      { yes: () => onYes(), no: () => onNo() },
      onNo,
      { cls: 'w-pledge' },
    );
  }

  /** Erzähltafel für Kapitelanfänge und das Ende */
  showStory(title: string, text: string, done: () => void, over = '', art = '') {
    this.open(
      storyView(title, text, over, art),
      { go: done },
      done,
      { cls: 'w-story' },
    );
  }

  // ---------- Hafen (direkt vom Schiff aus, wie in 1.0) ----------

  private harborDef: IslandDef | null = null;
  /** 6.0: zuletzt gewählte Reiter und Auswahl der Läden- und Ruf-Fenster (bleiben bis zum Neuladen) */
  private shopUi = { smith: 'waffen' as SmithTab, power: 'england' as FactionId, market: 'proviant' as MarketTab, set: '', good: FIRST_GOOD, honor: 'maechte' as HonorTab, trophy: 'talismane' as TrophyTab, rank: 'tafel' as RankTab };
  showHarbor(msg = '', def: IslandDef | null = this.harborDef) {
    const g = this.game;
    const s = g.saveData;
    const qs = g.questSys;
    if (!s || !qs) return;
    this.harborDef = def;
    const back = () => this.showHarbor();
    const mark = (id: string) => this.questMark(id);
    // 4.7E: nach dem Gespräch mit dem Bürgermeister öffnet sich der Rat der Gesandten von selbst
    if (g.takeCouncilDue()) { g.openCouncil(back); return; }
    const council = g.councilPending() && (!def || def.id === 'ankerglueck' || def.kind === 'town');
    this.open(
      harborView(g, def, msg, { council, mark }),
      {
        talk: (id) => { const n = TOWN_NPCS.find((x) => x.id === id); if (n) { this.dialogExit = back; g.talkInHarbor(n); } },
        yard: () => this.showShipyard('', back),
        smith: () => this.showSmith(back),
        market: () => this.showMarket(back),
        kontor: () => this.showKontor(back),
        tavern: () => this.showTavern(back),
        crew: () => this.showCrewTable('stab', back),
        shrine: () => this.showShrine(back),
        look: () => g.openTailor(back),
        rest: () => this.showHarbor(g.rest()),
        rep: () => this.showReputation(back),
        council: () => g.openCouncil(back),
        ashore: () => { g.resume(); g.world.goAshore(); },
        leave: () => { g.resume(); g.world.castOff(); },
      },
      () => g.resume(),
      { cls: 'w-harbor' },
    );
  }


  // ---------- Ruf & Ehre ----------

  showReputation(back: () => void, msg = '') {
    const g = this.game;
    this.open(
      honorView(g, this.shopUi.honor, msg),
      {
        tab: (id) => { this.shopUi.honor = id as HonorTab; this.showReputation(back); }, pay: (id) => this.showReputation(back, g.payBounty(id as FactionId)),
        wacc: (id) => this.keep(() => this.showReputation(back, g.acceptWarContract(id))),
        wdrop: (id) => this.keep(() => this.showReputation(back, g.abandonWarContract(id))),
        back,
      },
      back,
      { cls: 'w-honor' },
    );
  }



  showLoot(back: () => void) {
    const g = this.game;
    const s = g.saveData;
    if (!s) return;
    const re = () => this.keep(() => { this.showLoot(back); });
    this.open(
      trophyView(s, this.shopUi.trophy),
      { tab: (id) => { this.shopUi.trophy = id as TrophyTab; this.showLoot(back); }, eq: (id) => { g.equipTrinket(id); re(); }, back },
      back,
      { cls: 'w-honor' },
    );
  }

  showRanking(back: () => void) {
    const g = this.game;
    const s = g.saveData;
    if (!s) return;
    this.open(
      rankingView(g, this.shopUi.rank),
      { tab: (id) => { this.shopUi.rank = id as RankTab; this.showRanking(back); }, back },
      back,
      { cls: 'w-honor' },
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


  showSmith(back: () => void, msg = '') {
    const g = this.game;
    const s = g.saveData;
    if (!s) return;
    const re = (m: string) => this.keep(() => { this.showSmith(back, m); });
    this.open(
      smithView(g, this.shopUi.smith, this.shopUi.power, msg),
      { power: (id) => { this.shopUi.power = id as FactionId; re(''); }, tab: (id) => { this.shopUi.smith = id as SmithTab; this.showSmith(back); }, wpn: (id) => re(g.buyGear('weapon', +id)), arm: (id) => re(g.buyGear('armor', +id)), forge: (id) => re(g.craftBossPiece(id)), forgew: () => re(g.craftWeapon()), back },
      back,
      { cls: 'w-shop' },
    );
  }

  /** Kontor: Handelswaren des Hafens mit Vorrat, Preisen, Trend und Fracht; Frachtraum, Sold und die Preisübersicht der besuchten Häfen */
  showKontor(back: () => void, msg = '') {
    const g = this.game;
    const v = g.kontorView();
    if (!v) return;
    const re = (m = '') => this.keep(() => { this.showKontor(back, m); });
    this.open(
      kontorView(v, this.shopUi.good, msg),
      {
        ware: (id) => { this.shopUi.good = id as GoodId; re(); }, buy: (id) => { const [gd, n] = id.split('|'); re(g.tradeBuy(gd as GoodId, +n)); },
        sell: (id) => { const [gd, n] = id.split('|'); re(g.tradeSell(gd as GoodId, +n)); },
        crewTavern: () => this.showTavern(() => this.showKontor(back)),
        back,
      },
      back,
      { cls: 'w-shop' },
    );
  }

  showMarket(back: () => void, msg = '') {
    const g = this.game;
    const s = g.saveData;
    if (!s) return;
    const re = (m: string) => this.keep(() => { this.showMarket(back, m); });
    this.open(
      marketView(g, this.shopUi.market, this.shopUi.set, msg),
      { set: (id) => { this.shopUi.set = id; re(''); }, tab: (id) => { this.shopUi.market = id as MarketTab; this.showMarket(back); }, buy: (id) => re(g.buyPotions(+id)), item: (id) => re(g.buyItem(id)), head: (id) => re(g.buyHead(id)), piece: (id) => re(g.buyPiece(id)), loot: (id) => re(g.buyLoot(id)), back },
      back,
      { cls: 'w-shop' },
    );
  }

  showShrine(back: () => void, msg = '') {
    const g = this.game;
    const s = g.saveData;
    if (!s) return;
    this.open(
      shrineView(g, msg),
      { buy: () => this.showShrine(back, g.buyShrine()), tree: () => this.showTalents(() => this.showShrine(back), undefined, 'faji'), back },
      back,
      { cls: 'w-shrine' },
    );
  }

  // ---------- Werft ----------

  showShipyard(msg = '', back: () => void = () => this.showPause()) {
    const g = this.game;
    const st = g.shipState;
    if (!st) return;
    const look = st.look, page = this.yardPage, sel = this.yardSel;
    const rerender = (m = '') => this.keep(() => { this.showShipyard(m, back); });
    const evoTotal = shipEvolutionTier(g.evolution());
    const body = page === 'cls' ? yardClasses(g, sel, (i) => RANKS[g.saveData?.player.faction ?? 'pirat'][i])
      : page === 'ammo' ? yardAmmo(g)
      : page === 'look' ? this.yardLookHtml(look)
      : yardUpgrades(g, EVO_BRANCHES, sel, Math.round(EVO_UPKEEP_MAX * (evoTotal - 1) / 4 * 100));
    // „Vorschau zurücksetzen“ steht immer bereit (auch ohne Maus und per Gamepad fokussierbar): die Werft zeigt wieder das echte Schiff
    const reset = `<button data-a="pvreset" class="nt-btn ghost sm icon" aria-label="Vorschau zurücksetzen"${tip('Zeigt wieder dein echtes Schiff', 'Vorschau zurücksetzen')}>${glyph('undo')}</button>`;
    this.open(
      yardFrame(g, page, { sub: `${SHIP_CLASSES[st.tier].n} · Ausbaustufe ${evoTotal}`, msg, body, cams: yardCams([['all', 'Ganzes Schiff'], ['bow', 'Bug'], ['sail', 'Takelage'], ['gun', 'Breitseite']], g.yardView, page === 'yard' || page === 'cls' ? reset : '') }),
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
      { wide: true, yard: true, cls: 'w-yard' },
    );
    g.beginYard();
    g.previewEvo(this.yardSel);
  }

  /** Reiter „Anstrich“ der Werft: Farben, Flagge, Galionsfigur und die Fraktions-Beute aus Belagerungen (bleibt immer wählbar) */
  private yardLookHtml(look: ShipLook): string {
    const model = figureheadModel(look.figurehead), u = this.game.shipUnlocks;
    const pick = (k: 'flag' | 'figurehead', id: string, name: string, art: string, r: Rarity, desc: string, on: boolean) => ({ a: 'lk', id: `${k}|${id}`, name, art, color: RARITY[r].col, tag: r === 'gewoehnlich' ? '' : RARITY[r].n, on, tip: desc });
    return yardPaint({
      paints: [{ label: 'Rumpf', key: 'hull', colors: HULL_COLORS, cur: look.hull }, { label: 'Zierstreifen', key: 'stripe', colors: STRIPE_COLORS, cur: look.stripe }, { label: 'Segel', key: 'sail', colors: SAIL_COLORS, cur: look.sail }],
      flagColors: { label: 'Tuch', key: 'flagColor', colors: FLAG_CLOTHS, cur: look.flagColor },
      flags: (Object.keys(FLAGS) as (keyof typeof FLAGS)[]).map((id) => pick('flag', id, FLAGS[id], flagPic(id, look.flagColor), 'gewoehnlich', FLAG_DESC[id], look.flag === id)),
      heads: [pick('figurehead', 'keine', 'Keine', itemPic('fig_keine'), 'gewoehnlich', 'Ohne Galionsfigur', !model),
        ...FIGUREHEAD_MODELS.filter((id) => !STORY_FIGUREHEADS.includes(id)).map((id) => pick('figurehead', id, FIGUREHEAD_DEFS[id].name, itemPic(`figurehead_${id}`), FIGUREHEAD_DEFS[id].rarity, FIGUREHEAD_DEFS[id].desc, model === id))],
      lanterns: look.lanterns, power: look.power ?? null,
      sails: u.sails.map((id) => id.slice(5) as FactionId).filter((f) => FACTIONS[f]),
      ornaments: u.ornaments.map((id) => id.slice(9) as FactionId).filter((f) => FACTIONS[f]).map((f) => ({ id: f, on: look.figurehead === FACTIONS[f].ship.figurehead && look.stripe === FACTIONS[f].ship.stripe })),
    });
  }

  // ---------- Flotte (Begleitschiffe) ----------

  /** Reiterwechsel in der Werft: gleiches Fenster, das Schiff bleibt im Bild; die Zier öffnet mit der Bug-Kamera (die Galionsfigur im Bild) */
  private yardTab(id: string, back: () => void) {
    if (id === 'fleet') { this.showFleet('', back); return; }
    if (id === 'deco') { this.game.setYardView('figure'); this.showCosmetics('', back); return; }
    this.yardPage = (['cls', 'ammo', 'look'] as const).find((x) => x === id) ?? 'yard';
    this.yardSel = null; window.clearTimeout(this.yardTimer);
    this.showShipyard('', back);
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
    const pick = (a: string, id: string, name: string, art: string, color: string, tag: string, on: boolean, lockedBy: string, desc: string) => ({ a, id, name, art, color, tag, on, lockedBy, tip: lockedBy ? `${desc}\n${lockedBy}` : desc });
    const figs = [pick('fig', 'keine', 'Keine', itemPic('fig_keine'), RARITY.gewoehnlich.col, 'Bugvolute', !v.fig, '', 'Ohne Galionsfigur: die geschnitzte Volute bleibt am Bug'),
      ...FIGUREHEAD_IDS.map((id) => {
        const d = FIGUREHEADS[id], own = v.own.figs.includes(id), gold = v.own.gold.includes(id);
        return pick('fig', id, d.name, itemPic(`fig_${id}${gold && v.fig === id && v.gold ? '_gold' : ''}`), own ? (gold ? RARITY.legendaer.col : RARITY.episch.col) : RARITY.gewoehnlich.col, gold ? 'Auch in Gold' : 'Geschnitzt', v.fig === id, own ? '' : d.source, d.desc);
      })];
    const fxs = [pick('fx', 'aus', 'Aus', itemPic('fx_aus'), RARITY.gewoehnlich.col, 'Kein Effekt', !v.fx, '', 'Ohne Schiffs-Effekt'),
      ...SHIP_EFFECT_IDS.map((id) => {
        const d = SHIP_EFFECTS[id], own = v.own.fx.includes(id);
        return pick('fx', id, d.name, itemPic(`fx_${id}`), own ? hex(d.color) : RARITY.gewoehnlich.col, 'Im Besitz', v.fx === id, own ? '' : d.source, d.desc);
      })];
    const count = v.own.figs.length + v.own.gold.length + v.own.fx.length - v.admin;
    this.open(
      yardFrame(g, 'deco', {
        sub: `${v.shipName} · Prunk am Bug und in den Feuerbecken`, msg,
        cams: yardCams([['figure', 'Galionsfigur'], ['all', 'Ganzes Schiff'], ['sail', 'Masten'], ['gun', 'Achterdeck']], g.yardView),
        body: yardDeco({ ship: v.shipName, count, total: FIGUREHEAD_IDS.length * 2 + SHIP_EFFECT_IDS.length, admin: v.admin, ready: !!v.gm, figs, fx: fxs, finish: v.fig ? { gold: v.gold, owned: v.own.gold.includes(v.fig) } : null }),
      }),
      {
        fig: (id, el) => { if (el.getAttribute('aria-disabled') === 'true') { rerender(`Noch gesperrt: ${FIGUREHEADS[id as FigureheadCosmeticId]?.source ?? ''}.`); return; } rerender(g.equipCosmetic('fig', id === 'keine' ? null : id)); },
        gold: (id) => { if ((id === '1') !== v.gold) rerender(g.equipCosmetic('gold', null)); },
        fx: (id, el) => { if (el.getAttribute('aria-disabled') === 'true') { rerender(`Noch gesperrt: ${SHIP_EFFECTS[id as ShipEffectId]?.source ?? ''}.`); return; } rerender(g.equipCosmetic('fx', id === 'aus' ? null : id)); },
        cam: (id) => { g.setYardView(id as YardView); rerender(); },
        tab: (id) => this.yardTab(id, back),
        back,
      },
      back,
      { wide: true, yard: true, cls: 'w-yard' },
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
  /**
   * 6.0: Bildnisse der Taverne schon in der Stadt bestellen – je Aufruf ein Reiter, sein HTML fragt die Gesichter ab und landet nirgends. So stehen beim
   * ersten Öffnen Gesichter statt Scherenschnitte da. Gibt den nächsten Reiter zurück, −1 = fertig.
   */
  warmTavern(step: number): number {
    const ctx = this.crewCtx(), tab = (['kontor', 'musterung', 'ruf'] as const)[step];
    if (!ctx || !tab) return -1;
    this.crewWish ||= OFFICER_DEFS.find((d) => d.rarity === 'legendaer')?.id ?? '';
    tavernHtml({ ...ctx, harbor: true, gear: this.game.socketOffers() }, '', null, this.crewWish, tab);
    return step + 1;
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
    const ctx = { ...ctx0, harbor: true, gear: g.socketOffers() };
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
        shopGear: (id) => re(g.buySocket(id) || `${SOCKET_BY_ID[id]?.n ?? 'Das Stück'} gehört dir. Anlegen und ansehen kannst du es im Kleiderschrank.`),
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
  /** 6.0: aufgeschlagenes Dossier und offener Schmuckplatz im Offiziers-Stab */
  private stab = { pick: null as string | null, gem: null as number | null };
  /** 5.0b: Unter-Reiter und Auswahl im Reiter „Flotte & Raids“ */
  private fx = { sub: 'armada' as ArmadaSub, sel: null as string | null };
  /** 6.0: gewähltes Ziel und Filter des Raid-Planers */
  private rd = { sel: null as string | null, filter: 'alle' as 'alle' | 'klein' | 'gross' };
  /** Raid-Planer mit diesem Ziel aufschlagen (Weltkarte, Kartentisch) */
  aimRaid(id: string | null) { this.fx.sub = 'raids'; if (id) { this.rd.sel = id; this.rd.filter = 'alle'; } }
  /** Inhalt des Raid-Planers; '' ohne Spielstand */
  private raidPlanner(): string {
    const v = this.game.raidCmd.view();
    if (!v) return '';
    const sel = this.rd.sel ?? v.list[0]?.entry.id ?? null;
    return plannerHtml(v, sel, this.rd.filter, sel ? this.game.raidChart(sel) : null, sel ? this.game.siegeBlock() : null);
  }

  /** 6.0: „Festung erobert!“ mit der Wahl Plündern oder Flagge; ohne Wahl geht es nicht weiter (sie bleibt im Spielstand offen) */
  showFortress(s: FortressScene, pick: (c: SpoilsChoice) => FortressWin | null, back: () => void) {
    const choose = (c: SpoilsChoice) => {
      const w = pick(c);
      if (!w) { back(); return; }
      nauticalSound(c === 'flagge' ? 'thunder' : 'coin');
      this.open(fortressDoneHtml(w), { ok: back }, back, { wide: true, cls: 'raid-win nt-win' });
    };
    this.open(fortressHtml(s), { plunder: () => choose('pluendern'), flag: () => choose('flagge') }, () => {}, { wide: true, cls: 'raid-win nt-win' });
  }
  /** 6.0: Siegesbild eines gestürmten Außenpostens */
  showOutpost(p: OutpostWin, back: () => void) { this.open(outpostHtml(p), { ok: back }, back, { wide: true, cls: 'raid-win nt-win' }); }

  showCrewTable(tab: CrewTab, back: () => void, msg = '') {
    const g = this.game;
    const ctx0 = this.crewCtx();
    if (!ctx0) { back(); return; }
    const c = g.crewCmd, f = g.fleetCmd;
    if (tab === 'flotte') { f.checkNow(); f.pullState(); }
    const cards = f.cards();
    const ctx: CrewScreenCtx = {
      ...ctx0, postSel: this.postSel, pick: this.stab.pick, gem: this.stab.gem,
      armadaShips: cards.length, armadaRepair: cards.filter((x) => !x.locked).reduce((n, x) => n + x.repair, 0),
      ...(tab === 'flotte' ? { armada: armadaHtml({ fleet: f, sel: this.fx.sel, now: Date.now(), raids: this.fx.sub === 'raids' ? this.raidPlanner() : '' }, this.fx.sub) } : {}),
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
        rdSel: (id) => { this.rd.sel = id; re(); },
        rdFilter: (id) => { this.rd.filter = id === 'klein' || id === 'gross' ? id : 'alle'; re(); },
        rdMode: (id) => { g.raidCmd.setMode(id === 'wache' ? 'wache' : 'begleiten'); nauticalSound('latch'); re(); },
        rdKasse: () => { const m = g.raidCmd.collect(); nauticalSound('coin'); re(m); },
        rdCourse: (id) => re(g.raidCourse(id)),
        rdSiege: (id) => { const m = g.planSiege(id); if (m) re(m); },
        post: (v, el) => { const ok = c.post(+(el.dataset.id ?? 0), v || null); if (ok) g.persist(); re(ok ? '' : 'Dieser Posten lässt sich so nicht besetzen.'); },
        equip: (v, el) => { const [uid, i] = (el.dataset.id ?? ':0').split(':'); const ok = c.equip(uid, +i, v || null); if (ok) g.persist(); re(ok ? '' : 'Das passt nicht in diesen Platz.'); },
        stSlot: (id) => { const i = +id; this.postSel = this.postSel === i ? null : i; const on = ctx0.cmd.roster?.posts[i]; if (on) this.stab = { pick: on, gem: null }; re(); },
        stPick: (uid) => { this.stab = { pick: uid, gem: null }; re(); },
        stGem: (id) => { this.stab.gem = this.stab.gem === +id ? null : +id; re(); },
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

  // ---------- Welt-Werkstatt (Testwerkzeug) ----------

  showWorkshop() {
    const g = this.game;
    const env = g.world.env;
    const speeds: [number, string][] = [[0, 'Angehalten'], [1, 'Normal'], [30, 'Zeitraffer']];
    const presets: [number, string][] = [[6.6, 'Morgen'], [12, 'Mittag'], [18.5, 'Abendrot'], [23, 'Nacht']];
    const rerender = () => this.keep(() => { this.showWorkshop(); });
    this.open(
      toolView({
        title: 'Welt-Werkstatt', gold: g.playerGold, intro: 'Tageszeit, Wetter und Weltrand zum Ausprobieren. Im fertigen Spiel steuern das Geschichte und Regionen.',
        groups: [
          { title: 'Uhrzeit', html: `<label class="slider">Zeit<input type="range" min="0" max="24" step="0.25" value="${env.time.toFixed(2)}" data-input="time" style="--fill:${(env.time / 24) * 100}%"><output>${formatClock(env.time)}</output></label>${optRow('Sprung', presets.map(([h, l]) => pickChip('preset', h, l, false)).join(''))}${optRow('Zeit läuft', speeds.map(([n, l]) => pickChip('speed', n, l, env.timeSpeed === n)).join(''))}` },
          { title: 'Wetter', html: `<div class="chips">${WEATHER_STATE_IDS.map((w) => pickChip('weather', w, WEATHER_STATES[w].label, env.weather.state === w)).join('')}</div><div class="chips">${pickChip('autow', 'auto', 'Wetter wechselt von selbst', env.weather.auto)}</div>` },
          { title: 'Orte', html: btnRow(btn('Zum Weltrand', 'edge') + btn('Zurück zum Start', 'home') + btn('Werft öffnen', 'yard')) },
          { title: 'Fortschritt', html: btnRow(btn('+10.000 Gold', 'gold') + btn('+5 Faji-Punkte', 'sp') + btn('+5 Stufen', 'lvl') + btn('Erwachen zeigen', 'awaken')) },
          { title: 'Kampfkünste', wide: true, html: btnRow(btn('Willenskraft füllen', 'will') + btn('Alle Faji-Formen auf 7', 'forms')) },
        ],
      }),
      {
        time: (val, el) => { env.time = +val; el.parentElement!.querySelector('output')!.textContent = formatClock(+val); },
        preset: (id) => { env.time = +id; rerender(); },
        speed: (id) => { env.timeSpeed = +id; rerender(); },
        weather: (id) => { env.weather.setState(id as WeatherStateId, 0); rerender(); },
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
      { cls: 'w-tools' },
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
    const done = () => { ui.note = ''; ui.pick = null; ui.confirm = ui.rise = false; back(); };
    this.open(classScreenHtml(v, ui), {
      tab: (id) => { ui.tab = id === 'geist' || id === 'kosmos' ? id : 'baum'; ui.confirm = ui.rise = false; re(); },
      sel: (id) => { ui.sel = Number(id) || 1; ui.confirm = ui.rise = false; re(); },
      // 6.0: Kosmos-Pfad und Aufstieg (zweistufig: die Opfergaben sind danach fort)
      star: (id) => { ui.star = id; re(); },
      light: (id) => { re(g.cosmicLearn(id)); },
      ult: (id) => { re(g.cosmicUltimate(id === 'kosmos' ? 'kosmos' : 'stil')); },
      ascend: () => {
        if (!ui.rise) { ui.rise = true; re('Noch einmal klicken: Baupläne, Relikte und Siegel werden geopfert.'); return; }
        ui.rise = false;
        const e = g.performAscension();
        if (e) { re(e); return; }
        ui.tab = 'kosmos'; ui.note = '';
        // zurück in die Welt: der Aufstieg gehört unter den freien Himmel, nicht hinter ein Fenster
        ui.pick = null; ui.confirm = false;
        g.resume();
      },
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
    }, done, { wide: true, cls: 'nt-win tall classtree' });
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
          <div class="tier-switch">${[...QUALITY_IDS].reverse().map((q, i) => pickCard({ a: 'q', id: q, on: !s.qualityAuto && cur === q, img: (['orkan', 'see', 'pier'] as const)[i] ?? 'see', title: QUALITY_TIERS[q].label, text: QUALITY_TIERS[q].description })).join('')}${pickCard({ a: 'q', id: 'auto', on: s.qualityAuto, img: 'hafen', title: 'Automatisch', text: `Das Spiel wählt für dein Gerät. Zurzeit: ${QUALITY_TIERS[cur].label}.` })}</div>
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
          <div>Pixeldichte<b>${fmtNum(g.renderer.pixelRatio(), 2)} (Deckel ${fmtNum(g.renderer.dprCap(), 2)})</b></div>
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
            <div class="keys">${binds[a].map((c) => `<kbd>${keyCap(g.input.keyLabel(c))}</kbd>`).join('') || '<span class="soft small">–</span>'}</div>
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
        <div class="set-group"><h3>Gerade zu hören</h3><p class="note">${audio.currentTrackTitle ? `${sign('♪')} <b>${esc(audio.currentTrackTitle)}</b>` : 'Begleitmusik des Spiels (mit eigenen Stücken lässt sie sich ersetzen)'}</p></div>`;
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
      settingsView(tabs, tab, body),
      handlers,
      back,
      { cls: 'nt-win w-set' },
    );
  }

  // ---------- Item-Kompendium ----------

  /** Kompendium: Schaukasten aller Gegenstände mit Abteilungen, Seltenheit, Suche und Blatt des gewählten Stücks (ui/views/codexView.ts) */
  showCompendium(back: () => void) {
    const c = this.cmp;
    const { list, sel } = this.cmpView();
    this.open(
      codexView({ state: c, list, all: catalog(), sel, save: this.game.saveData ?? null }),
      {
        cat: (id) => { c.cat = id as CodexCat; c.sel = null; this.showCompendium(back); },
        rar: (id) => { c.rarity = id as typeof c.rarity; c.sel = null; this.showCompendium(back); },
        pick: (id) => { c.sel = id; this.cmpPaint(); },
        q: (val) => { c.q = val; c.sel = null; this.cmpPaint(); },
        back: () => back(),
      },
      back,
      { wide: true, cls: 'nt-win tall w-codex' },
    );
  }

  private cmpView() {
    const list = filterCatalog(catalog(), { cat: this.cmp.cat, rarity: this.cmp.rarity, query: this.cmp.q });
    return { list, sel: list.find((e) => e.id === this.cmp.sel) ?? list[0] ?? null };
  }

  /** Fächer und Blatt neu zeichnen, ohne die Seite neu aufzubauen (das Suchfeld behält den Fokus, die Liste ihre Stelle) */
  private cmpPaint() {
    const save = this.game.saveData ?? null;
    const { list, sel } = this.cmpView();
    const listEl = this.card.querySelector<HTMLElement>('.cx-list');
    const cardEl = this.card.querySelector<HTMLElement>('.cx-card');
    if (!listEl || !cardEl) return;
    const y = listEl.scrollTop;
    listEl.innerHTML = codexTiles(list, sel?.id ?? null, save);
    listEl.scrollTop = y;
    cardEl.className = `cx-card r-${sel?.rarity ?? 'gewoehnlich'}`;
    cardEl.innerHTML = codexCard(sel, save);
    const count = this.card.querySelector('.cx-count');
    if (count) count.textContent = codexCount(list.length, catalog().length);
  }

  private captureKey(action: ActionId, done: () => void) {
    const g = this.game;
    const overlay = document.createElement('div');
    overlay.className = 'capture';
    overlay.innerHTML = captureView(ACTION_LABELS[action]);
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
      askView('', text, btn('Abbrechen', 'no', { focus: true }) + btn(yes, 'yes', { tone: 'red' })),
      { yes: () => onYes(), no: () => onNo() },
      onNo,
      { cls: 'w-ask' },
    );
  }

  message(title: string, text: string, onOk: () => void) {
    this.open(askView(title, text, btn('Verstanden', 'ok', { tone: 'gilt', focus: true })), { ok: () => onOk() }, onOk,
      { cls: 'w-ask' });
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
