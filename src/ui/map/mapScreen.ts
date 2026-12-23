// 6.0 – Der Kartentisch (Taste M): EINE Karte mit zwei Blättern. Die Ortskarte zeigt die Insel ringsum aus ihrer echten Geometrie, die Seekarte die
// ganze Welt. Beide teilen eine Kamera in Weltmetern: weit genug herangezoomt wird aus der Insel ihr Detailblatt, herausgezoomt wieder die Seekarte.
// Zwei Zeichenflächen liegen übereinander: unten das gemalte Blatt (`mapService.ts`, Worker), oben alles Lebendige (`chartLive.ts`, `planLive.ts`).
import type { IslandDef } from '../../data/regions';
import { FACTIONS } from '../../data/factions';
import { fmtDist } from '../../core/format';
import type { TravelQuote } from '../../world/fastTravel';
import { CLICK_SLOP, LABEL_ZOOM, MAP_ZOOM_MAX, dragEnd, dragMove, dragStart, newDrag, type MapView } from '../mapView';
import { esc } from '../dom';
import { btn, chip, heading, kicker, panel, tip } from '../nautical/parts';
import { hideTooltip } from '../nautical/tooltip';
import { nauticalSound } from '../nautical/sounds';
import { arcBoxes, chartArcs, chartSheetOf, drawArcs, warmArcs, type ChartArc, type ChartData } from './chartArt';
import { MAP_LAYERS, chartHit, defaultLayers, drawChartLive, type ChartDrawState, type MapLayers } from './chartLive';
import { glyphImg, glyphName } from './glyphs';
import { KIND_LABEL, dossierHtml, waypointHtml, type KaiserInfo } from './mapDossier';
import type { Poi, WorldMapData } from './mapMarks';
import { CUT_FEATHER } from './mapPaint';
import type { MapService, Sheet } from './mapService';
import { sheetOf } from './planArt';
import { PLAN_GROUPS, drawPlanLive, planHit, type PlanDrawState, type PlanGroup, type PlanLive, type PlanView } from './planLive';
import { anchorCam, clampCam, flightCam, planZoomMax, ramp, type Cam, type SheetBox } from './planView';
import { clampWaypoint, type Waypoint } from './waypoint';

export type MapLayer = 'local' | 'world';
export interface MapHost {
  service: MapService;
  /** Weltdaten der Seekarte (wird während die Karte offen ist einmal je Sekunde neu gelesen) */
  data(): WorldMapData;
  chart(): ChartData;
  /** Insel, auf der, an der oder vor der man gerade steht */
  here(): string | null;
  /** Lebendiges einer Insel; null = Insel gibt es nicht */
  local(id: string): PlanLive | null;
  setWaypoint(w: Waypoint | null): void;
  /** gewählte Ebenen (Machtgebiete und Seenamen stehen auf dem gemalten Blatt) */
  onLayers?(l: MapLayers): void;
  /** echte Größe der Kartenfläche: danach richtet sich die Vorarbeit während des Spiels */
  onSize?(w: number, h: number): void;
  kaiserInfo?(id: string): KaiserInfo | null;
  close(): void;
  /** Logbuch (Aufträge, Taten) öffnen */
  logbook(): void;
  travelQuote?(id: string): TravelQuote | null;
  /** Reise antreten; liefert eine Meldung, wenn sie scheitert, sonst null (die Karte schließt sich dann) */
  travel?(id: string): string | null;
}

/** Ebenen und Ortsgruppen bleiben beim nächsten Öffnen erhalten */
let savedLayers: MapLayers = defaultLayers();
const savedOff = new Set<PlanGroup>();
let savedLegend = true;

/** Zeichen der Ebenen ohne eigenes Kartensymbol */
const LAYER_ART: Partial<Record<keyof MapLayers, string>> = {
  seas: '<path d="M2 9c2.4-3 4.6-3 7 0s4.6 3 7 0 4-2.6 6-.6" stroke="#8fd6cf"/><path d="M2 15c2.4-3 4.6-3 7 0s4.6 3 7 0 4-2.6 6-.6" stroke="#5fb8b6"/>',
  weather: '<path d="M6 14.5a4 4 0 0 1 .5-8 5.2 5.2 0 0 1 10-.4 3.9 3.9 0 0 1 1 7.7" stroke="#c9d6e4"/><path d="m12.6 9.6-3 5h3.4l-2 5.4" stroke="#f2cf7a"/>',
  currents: '<path d="M2.5 16c5 0 5.5-8 11-8h6" stroke="#9ad7ea"/><path d="m16.5 4.6 4 3.4-4 3.4" stroke="#9ad7ea"/><path d="M4 20.4c4.4 0 6-4.6 10.4-4.6" stroke="#6fb0c8"/>',
};
const layerIcon = (l: (typeof MAP_LAYERS)[number]): string => (l.mark ? glyphImg(l.mark) : `<svg class="mapg" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LAYER_ART[l.id] ?? ''}</svg>`);

/** Dauer des Wechsels zwischen den Karten (s) */
const FLIGHT = 0.46;
/** Überblendung eines neuen Blatts (s) */
const BLEND = 0.18;
/** Scharfer Ausschnitt: so viel größer als die Ansicht wird er gemalt; unter dieser Vergrößerung genügt das Gesamtblatt */
const CUT_OVER = 1.2, CUT_ZOOM = 1.02;
const LONG_PRESS = 480;

export class MapScreen {
  private readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly art: HTMLCanvasElement;
  private readonly live: HTMLCanvasElement;
  private readonly ga: CanvasRenderingContext2D;
  private readonly gl: CanvasRenderingContext2D;
  private readonly q = <T extends HTMLElement>(s: string): T => this.root.querySelector<T>(s)!;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private raf = 0;
  private last = 0;
  private lastLive = 0;
  private lastData = 0;
  private moved = true;
  private stillT = 0;
  private lastCut = 0;
  private clock = 0;

  private d: WorldMapData;
  private pl: PlanLive | null = null;
  layer: MapLayer = 'world';
  /** Insel der Ortskarte */
  private isle: IslandDef | null = null;
  private sel: string | null = null;
  private note = '';
  private readonly cam: Cam = { cx: 0, cz: 0, s: 0.03 };
  private readonly tgt: Cam = { cx: 0, cz: 0, s: 0.03 };
  private anchor: { sx: number; sy: number; wx: number; wz: number } | null = null;
  private flight: { t: number; to: MapLayer; a: Cam; b: Cam; f: { x: number; z: number } } | null = null;
  private readonly view: MapView = { cx: 0, cz: 0, scale: 1 };
  private readonly pv: PlanView = { cx: 0, cz: 0, s: 1, w: 0, h: 0, base: 1 };
  private readonly st: ChartDrawState;
  private readonly ps: PlanDrawState = { t: 0, off: savedOff, hover: null };
  /** Namen der Mächte, Ringe und Meere in dieser Ansicht; `arcs` = ihr Platz für die übrigen Beschriftungen */
  private names: ChartArc[] = [];
  private readonly arcs: number[] = [];
  private readonly powerBoxes: number[] = [];
  private arcKey = '';
  /** Schrift der Namen geladen (vorher stünden sie einen Augenblick in der Ersatzschrift da) */
  private fell = false;

  private readonly pointers = new Map<number, { x: number; y: number }>();
  private readonly drag = newDrag();
  private readonly step = { dx: 0, dy: 0 };
  private pinch = 0;
  private pinched = false;
  private hold: ReturnType<typeof setTimeout> | 0 = 0;
  private held = false;
  private wheelOut = 0;
  private mouse: { x: number; y: number } | null = null;
  private hoverDirty = false;
  private padHeld: boolean[] | null = null;
  private html = { dossier: '', wp: '', occ: '', title: '', zoom: '', tip: '' };

  constructor(parent: HTMLElement, private readonly host: MapHost, start: { layer: MapLayer; id?: string | null }) {
    host.onLayers?.(savedLayers);
    this.d = host.data();
    this.st = { selected: null, hover: null, layers: savedLayers, zoom: 1, t: 0, arcs: this.arcs, names: this.powerBoxes };
    this.root = document.createElement('div');
    this.root.className = 'mapx';
    this.root.innerHTML = this.shell();
    parent.appendChild(this.root);
    this.body = this.q('.mapx-body');
    this.art = this.q<HTMLCanvasElement>('.mapx-art'); this.live = this.q<HTMLCanvasElement>('.mapx-live');
    this.ga = this.art.getContext('2d')!; this.gl = this.live.getContext('2d')!;
    this.root.classList.toggle('no-legend', !savedLegend || this.small());
    this.resize();
    host.service.onSheet = () => { this.moved = true; };
    this.loadFell();
    const id = start.layer === 'local' ? start.id ?? host.here() : null, def = id ? this.d.islands.find((i) => i.id === id) : null;
    if (def) this.show(def); else { this.showWorld(); if (start.id) this.select(start.id); }
    this.root.addEventListener('click', this.onClick);
    this.live.addEventListener('pointerdown', this.onDown);
    this.live.addEventListener('pointermove', this.onMove);
    this.live.addEventListener('pointerup', this.onUp);
    this.live.addEventListener('pointercancel', this.onCancel);
    this.live.addEventListener('pointerleave', this.onLeave);
    this.live.addEventListener('contextmenu', this.onContext);
    this.live.addEventListener('wheel', this.onWheel, { passive: false });
    addEventListener('keydown', this.onKey, true);
    addEventListener('resize', this.resize);
    this.paint();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------- Aufbau ----------

  private small(): boolean { return innerWidth < 1000 || innerHeight < 520; }

  private shell(): string {
    const jumps = this.d.islands.filter((i) => i.id === 'ankerglueck' || (i.mega && !i.kaiser));
    return `<header class="mapx-bar">
        <div class="mapx-title"><p class="nt-kicker mapx-kick"></p><h2 class="nt-title mapx-head"></h2></div>
        <div class="mapx-switch" role="tablist" aria-label="Kartenblatt">
          <button class="mapx-tab" role="tab" data-a="local"${tip('Die Insel ringsum mit Häusern, Wegen und Leuten', 'Ortskarte')}>Ortskarte</button>
          <button class="mapx-tab" role="tab" data-a="world"${tip('Die ganze Welt mit Mächten, Schlachten und Kursen', 'Weltkarte')}>Weltkarte</button>
        </div>
        <div class="mapx-tools">
          ${btn('−', 'zoomout', { size: 'sm', cls: 'icon', tip: 'Herauszoomen' })}<span class="mapx-zoom" aria-live="off"></span>${btn('+', 'zoomin', { size: 'sm', cls: 'icon', tip: 'Hineinzoomen' })}
          ${btn('Mein Standort', 'me', { size: 'sm', icon: 'helm', cls: 'mapx-t1' })}${btn('Ganzes Blatt', 'all', { size: 'sm', icon: 'map', cls: 'mapx-t2' })}${btn('Logbuch', 'log', { size: 'sm', icon: 'book', cls: 'mapx-t3' })}${btn('Legende', 'legend', { size: 'sm', icon: 'eye', cls: 'mapx-t4' })}
        </div>
        ${btn('✕', 'close', { size: 'sm', cls: 'icon mapx-close', tip: 'Schließen (M oder Esc)' })}
      </header>
      <div class="mapx-main">
        <div class="mapx-body">
          <canvas class="mapx-art" aria-hidden="true"></canvas><canvas class="mapx-live" tabindex="-1" aria-label="Karte"></canvas>
          <div class="mapx-tip nt-glass" hidden></div>
          <p class="mapx-wait" hidden>Der Kartograph greift zur Feder …</p>
        </div>
        <aside class="mapx-side nt-noscroll" aria-label="Legende und Inselblatt">
          <div class="mapx-occ" aria-live="polite" hidden></div>
          ${panel(`<div class="mapx-lw">${heading('Ebenen')}<div class="mapx-rows">${MAP_LAYERS.map((l) => `<button class="mapx-row" data-a="layer" data-id="${l.id}" aria-pressed="${savedLayers[l.id]}"${tip(l.hint, l.label)}>${layerIcon(l)}<span>${esc(l.label)}</span><i></i></button>`).join('')}</div>
            <div class="mapx-jumps" role="group" aria-label="Zu einer Hauptinsel springen">${jumps.map((i) => `<button class="mapx-jump" data-a="jump" data-id="${i.id}" style="--cc:${i.factionId ? FACTIONS[i.factionId].color : '#e3b04b'}"><i></i>${esc(i.name)}</button>`).join('')}</div></div>
            <div class="mapx-ll">${heading('Zeichen')}<div class="mapx-rows">${PLAN_GROUPS.map((g) => `<button class="mapx-row" data-a="group" data-id="${g.id}" aria-pressed="${!savedOff.has(g.id)}"${tip(g.hint, g.label)}>${g.marks.length ? glyphImg(g.marks[0]) : '<b class="mapx-aa">Aa</b>'}<span>${esc(g.label)}</span><em>${g.marks.slice(1).map((m) => `<u${tip(glyphName(m))}>${glyphImg(m)}</u>`).join('')}</em><i></i></button>`).join('')}</div></div>`, { tone: 'slate', cls: 'mapx-legend' })}
          <div class="mapx-wpbox"></div>
          <section class="nt-panel mapx-dossier" aria-live="polite"></section>
        </aside>
      </div>`;
  }

  private loadFell(): void {
    const f = document.fonts, face = '400 24px "IM Fell English SC"', go = () => { this.fell = true; this.arcKey = ''; this.moved = true; };
    if (!f || f.check(face)) go(); else void f.load(face).then(go, go);
  }

  private readonly resize = (): void => {
    // die Vergrößerung bleibt: wer das ganze Blatt sieht, sieht es auch im neuen Fenster ganz
    const zoom = this.w > 0 ? this.cam.s / this.box().base : 0;
    this.w = Math.max(120, this.body.clientWidth); this.h = Math.max(120, this.body.clientHeight);
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.host.onSize?.(this.w, this.h);
    this.host.service.setPort(this.w, this.h, devicePixelRatio || 1);
    const a = this.host.service.dpr;
    this.art.width = Math.round(this.w * a); this.art.height = Math.round(this.h * a);
    this.live.width = Math.round(this.w * this.dpr); this.live.height = Math.round(this.h * this.dpr);
    this.arcKey = ''; this.moved = true; this.flight = null; this.anchor = null;
    if (zoom > 0) this.cam.s = this.box().base * zoom;
    clampCam(this.cam, this.w, this.h, this.box()); Object.assign(this.tgt, this.cam);
  };

  /** Blatt der gerade gezeigten Karte in Weltmetern */
  private box(layer: MapLayer = this.layer): SheetBox {
    const i = this.isle, p = i ? this.host.service.plan(i.id) : null;
    if (layer === 'local' && i) {
      const sh = sheetOf(p ? p.box : { x: 0, z: 0, hx: i.r * 1.1, hz: i.r * 1.1 }, this.w, this.h);
      return { cx: i.x + sh.cx, cz: i.z + sh.cz, sx: sh.sx, sz: sh.sz, base: sh.base, max: planZoomMax(sh) };
    }
    const c = chartSheetOf(this.w, this.h, 1);
    return { cx: 0, cz: 0, sx: c.sx, sz: c.sz, base: c.base, max: MAP_ZOOM_MAX };
  }
  private zoom(): number { return this.cam.s / this.box().base; }

  // ---------- Wechsel der Blätter ----------

  /** Ortskarte dieser Insel zeigen; `fly` = aus der Seekarte hineinfahren */
  private show(def: IslandDef, fly = false): void {
    const svc = this.host.service;
    this.isle = def; this.sel = def.id; this.note = ''; this.wheelOut = 0;
    svc.wantPlan(def.id, true);
    this.pl = this.host.local(def.id);
    // der scharfe Ausschnitt der Seekarte bleibt liegen, bis das Inselblatt ihn verdeckt
    svc.dropCut('planCut'); svc.dropCut('chartCut', fly);
    if (!fly) { this.layer = 'local'; this.flight = null; this.fit(); svc.planBase(def.id); }
    else { const b = this.box('local'); this.flight = { t: 0, to: 'local', a: { ...this.cam }, b: { cx: b.cx, cz: b.cz, s: b.base }, f: { x: def.x, z: def.z } }; nauticalSound('vellum'); }
    this.anchor = null; this.arcKey = ''; this.side();
  }
  /** Seekarte zeigen; `from` = aus der Ortskarte dieser Insel heraus */
  private showWorld(from: IslandDef | null = null): void {
    const svc = this.host.service, fly = !!from;
    svc.dropCut('chartCut'); svc.dropCut('planCut', fly); this.note = ''; this.wheelOut = 0; this.anchor = null;
    const b = this.box('world');
    if (from) {
      const to = clampCam({ cx: from.x, cz: from.z, s: b.base * 3.4 }, this.w, this.h, b);
      this.flight = { t: 0, to: 'world', a: { ...this.cam }, b: to, f: { x: from.x, z: from.z } };
      nauticalSound('vellum');
    } else { this.layer = 'world'; this.flight = null; this.fit(); svc.chartBase(true); }
    this.side();
  }
  private fit(): void { const b = this.box(); this.cam.cx = this.tgt.cx = b.cx; this.cam.cz = this.tgt.cz = b.cz; this.cam.s = this.tgt.s = b.base; this.anchor = null; this.moved = true; }
  private toggle(): void {
    if (this.flight) return;
    if (this.layer === 'local') { this.showWorld(this.isle); return; }
    const id = (this.sel && this.d.known(this.sel) ? this.sel : null) ?? this.host.here() ?? this.isle?.id ?? this.nearest();
    const def = id ? this.d.islands.find((i) => i.id === id) : null;
    if (def) this.show(def, true);
  }
  /** nächste kartierte Insel */
  private nearest(): string | null {
    const p = this.d.markers.player; let best: string | null = null, bd = Infinity;
    for (const i of this.d.islands) if (this.d.known(i.id)) { const q = Math.hypot(i.x - p.x, i.z - p.z); if (q < bd) { bd = q; best = i.id; } }
    return best;
  }

  // ---------- Kamera ----------

  private zoomAt(sx: number, sy: number, f: number): void {
    if (this.flight) return;
    const b = this.box(), max = b.base * b.max, z = this.tgt.s;
    if (f < 1 && z <= b.base * 1.001) {
      // über 1× hinaus: aus der Ortskarte zurück auf die Seekarte
      this.wheelOut += -Math.log(f);
      if (this.layer === 'local' && this.wheelOut > 0.16) this.showWorld(this.isle);
      return;
    }
    if (f > 1 && z >= max * 0.999) {
      this.wheelOut += Math.log(f);
      if (this.layer === 'world' && this.wheelOut > 0.16) { const i = this.pick(sx, sy, 60) ?? null; if (i && this.d.known(i.id)) this.show(i, true); this.wheelOut = 0; }
      return;
    }
    this.wheelOut = 0;
    const wx = this.cam.cx - (sx - this.w / 2) / this.cam.s, wz = this.cam.cz - (sy - this.h / 2) / this.cam.s;
    this.anchor = { sx, sy, wx, wz };
    this.tgt.s = Math.max(b.base, Math.min(max, z * f));
  }
  private panBy(dx: number, dy: number, soft = false): void {
    if (this.flight) return;
    const c = soft ? this.tgt : this.cam;
    this.anchor = null;
    c.cx += dx / this.cam.s; c.cz += dy / this.cam.s;
    if (!soft) { clampCam(c, this.w, this.h, this.box()); this.tgt.cx = c.cx; this.tgt.cz = c.cz; this.tgt.s = c.s; } else clampCam(c, this.w, this.h, this.box());
    this.moved = true;
  }
  private centre(x: number, z: number, zoom: number): void {
    const b = this.box();
    this.anchor = null; this.tgt.cx = x; this.tgt.cz = z; this.tgt.s = b.base * zoom;
    clampCam(this.tgt, this.w, this.h, b);
  }
  /** Kamera einen Schritt weiterführen; true = sie bewegt sich noch */
  private advance(dt: number): boolean {
    const fl = this.flight;
    if (fl) {
      const svc = this.host.service, ready = fl.to === 'world' ? !!svc.chartBase(true) : !!this.isle && svc.planBase(this.isle.id)?.key === this.isle.id;
      if (fl.to === 'local') { const b = this.box('local'); fl.b.cx = b.cx; fl.b.cz = b.cz; fl.b.s = b.base; }
      // auf das neue Blatt wartet der Flug kurz vor der Überblendung
      const next = fl.t + dt / FLIGHT;
      fl.t = ready ? Math.min(1, next) : Math.min(0.42, next);
      flightCam(fl.a, fl.b, fl.f, ramp(fl.t, 0, 1), this.cam);
      if (fl.t >= 1) {
        this.layer = fl.to; this.flight = null; this.cam.cx = fl.b.cx; this.cam.cz = fl.b.cz; this.cam.s = fl.b.s; Object.assign(this.tgt, this.cam);
        svc.dropCuts(); this.side();
      }
      return true;
    }
    const c = this.cam, t = this.tgt, k = 1 - Math.exp(-dt * 15);
    const ds = Math.log(t.s / c.s);
    if (this.anchor) {
      if (Math.abs(ds) < 0.0008) { c.s = t.s; anchorCam(c, this.w, this.h, this.anchor.sx, this.anchor.sy, this.anchor.wx, this.anchor.wz); this.anchor = null; clampCam(c, this.w, this.h, this.box()); t.cx = c.cx; t.cz = c.cz; return true; }
      c.s *= Math.exp(ds * k);
      anchorCam(c, this.w, this.h, this.anchor.sx, this.anchor.sy, this.anchor.wx, this.anchor.wz);
      clampCam(c, this.w, this.h, this.box()); t.cx = c.cx; t.cz = c.cz;
      return true;
    }
    const px = Math.hypot(t.cx - c.cx, t.cz - c.cz) * c.s;
    if (px < 0.15 && Math.abs(ds) < 0.0008) { if (px > 0 || ds !== 0) { c.cx = t.cx; c.cz = t.cz; c.s = t.s; return true; } return false; }
    c.cx += (t.cx - c.cx) * k; c.cz += (t.cz - c.cz) * k; c.s *= Math.exp(ds * k);
    clampCam(c, this.w, this.h, this.box());
    return true;
  }

  // ---------- Bild ----------

  private readonly frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, Math.max(0, (now - (this.last || now)) / 1000));
    this.last = now; this.clock += dt;
    this.pollPad(dt);
    const svc = this.host.service;
    svc.tick(this.flight || (this.isle && !svc.plan(this.isle.id)) ? 12 : 6, this.isle?.id ?? null, !this.flight && this.stillT > 0.3);
    if (now - this.lastData > 1000) { this.lastData = now; this.d = this.host.data(); if (this.isle && this.layer === 'local') this.pl = this.host.local(this.isle.id); this.side(); }
    const mv = this.advance(dt), fading = this.fadeIn(dt);
    if (mv) this.stillT = 0; else this.stillT += dt;
    if (mv || fading || this.moved) { this.drawArt(); this.moved = false; this.hoverDirty = true; }
    if (mv || fading || now - this.lastLive > 32) { this.lastLive = now; this.drawLive(); }
    if (this.hoverDirty) { this.hoverDirty = false; this.hover(); }
    this.cuts(now);
    if (this.layer === 'local' && !this.flight && this.fell) this.warmNames();
  };

  /** Neue Blätter blenden über den alten ein; auf dem ganzen Blatt (1×) verschwindet der letzte scharfe Ausschnitt */
  private fadeIn(dt: number): boolean {
    const svc = this.host.service, step = dt / BLEND; let on = false;
    const go = (s: Sheet | null): void => { if (!s || (s.a >= 1 && !s.under)) return; s.a = Math.min(1, s.a + step); if (s.a >= 1) svc.settle(s); on = true; };
    go(this.layer === 'world' && !this.flight ? svc.chartBase(true) : svc.chart);
    if (this.isle && (this.layer === 'local' || this.flight)) go(svc.planBase(this.isle.id));
    const full = !this.flight && this.tgt.s < this.box().base * CUT_ZOOM;
    // ein Ausschnitt aus viel näherer Ansicht löst sich beim Herauszoomen auf, ehe er zum kleinen Flicken auf dem Gesamtblatt wird
    const weigh = (s: Sheet): void => {
      const w = full ? 0 : ramp((this.cam.s * svc.dpr) / s.view.s, 0.42, 0.8);
      if (s.w === w) return;
      s.w = s.a <= 0 ? w : w > s.w ? Math.min(w, s.w + step) : Math.max(w, s.w - step); on = true;
    };
    for (const ch of ['chartCut', 'planCut'] as const) {
      const s = svc[ch];
      if (s) { weigh(s); if (s.under) weigh(s.under); go(s); }
      if (full && !(s && (s.w > 0 || s.under?.w)) && (s || svc.pending(ch))) { svc.dropCut(ch); on = true; }
    }
    return on;
  }

  /** Scharfen Ausschnitt nachbestellen, sobald sich die Ansicht lohnt */
  private cuts(now: number): void {
    if (this.flight || now - this.lastCut < 200) return;
    const svc = this.host.service, b = this.box(), local = this.layer === 'local', ch = local ? 'planCut' : 'chartCut', t = this.tgt;
    if (svc.pending(ch) || svc.pending(local ? 'plan' : 'chart') || t.s < b.base * CUT_ZOOM) return;
    if (local && (!this.isle || !svc.fresh(this.isle.id))) return;
    const a = svc.dpr, ox = local ? this.isle!.x : 0, oz = local ? this.isle!.z : 0, cut = local ? svc.planCut : svc.chartCut, key = local ? this.isle!.id : svc.chartKey;
    if (cut && cut.key === key && Math.abs(Math.log(cut.view.s / (t.s * a))) < 0.03) {
      // der weich auslaufende Rand muss außerhalb der Ansicht bleiben
      const hx = (cut.view.w * (0.5 - CUT_FEATHER)) / cut.view.s - this.w / 2 / t.s, hz = (cut.view.h * (0.5 - CUT_FEATHER)) / cut.view.s - this.h / 2 / t.s;
      if (Math.abs(cut.view.cx + ox - t.cx) <= hx + 0.01 && Math.abs(cut.view.cz + oz - t.cz) <= hz + 0.01) return;
    }
    // nur bei Ruhe oder in größeren Abständen: der Worker soll nicht jedem Radklick hinterhermalen
    if (this.stillT < 0.05 && now - this.lastCut < 420) return;
    this.lastCut = now;
    const over = CUT_OVER, v = { cx: t.cx - ox, cz: t.cz - oz, s: t.s * a, w: Math.round(this.w * a * over), h: Math.round(this.h * a * over) };
    if (local) svc.cutPlan(this.isle!.id, v); else svc.cutChart(v);
  }

  /** Blatt an seine Stelle legen: nur der sichtbare Teil wird übertragen */
  private blit(s: Sheet, ox: number, oz: number, alpha: number): void {
    if (alpha <= 0.003) return;
    const g = this.ga, W = this.art.width, H = this.art.height, S = this.cam.s * this.host.service.dpr, v = s.view, k = S / v.s;
    const x0 = W / 2 - (v.cx + ox + v.w / 2 / v.s - this.cam.cx) * S, y0 = H / 2 - (v.cz + oz + v.h / 2 / v.s - this.cam.cz) * S;
    const a0 = Math.max(0, x0), b0 = Math.max(0, y0), a1 = Math.min(W, x0 + v.w * k), b1 = Math.min(H, y0 + v.h * k);
    if (a1 - a0 < 1 || b1 - b0 < 1) return;
    g.globalAlpha = alpha;
    g.imageSmoothingEnabled = Math.abs(k - 1) > 0.001 || Math.abs(x0 - Math.round(x0)) > 0.02 || Math.abs(y0 - Math.round(y0)) > 0.02;
    g.drawImage(s.img, (a0 - x0) / k, (b0 - y0) / k, (a1 - a0) / k, (b1 - b0) / k, a0, b0, a1 - a0, b1 - b0);
    g.globalAlpha = 1;
  }
  /** Blatt samt dem, das es gerade ablöst */
  private lay(s: Sheet | null, ox: number, oz: number, alpha: number): void {
    if (!s) return;
    if (s.under) this.blit(s.under, ox, oz, alpha * s.under.a * s.under.w);
    this.blit(s, ox, oz, alpha * s.a * s.w);
  }
  /** Anteile der beiden Blätter: Seekarte und Ortskarte */
  private mix(): { world: number; local: number } {
    const f = this.flight;
    if (!f) return this.layer === 'local' ? { world: 0, local: 1 } : { world: 1, local: 0 };
    return f.to === 'local' ? { world: 1, local: ramp(f.t, 0.42, 0.78) } : { world: 1, local: 1 - ramp(f.t, 0.42, 0.78) };
  }
  private drawArt(): void {
    const g = this.ga, svc = this.host.service, m = this.mix(), c = svc.chart;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#17130e'; g.fillRect(0, 0, this.art.width, this.art.height);
    g.imageSmoothingQuality = 'high';
    if (m.world > 0 && m.local < 1) {
      this.lay(c, 0, 0, 1);
      this.lay(svc.chartCut, 0, 0, 1);
      const al = this.chartAlpha() * (c ? (c.under ? 1 : c.a) : 0);
      if (al > 0.01 && this.fell) { this.fillArcs(); drawArcs(g, this.names, this.w, this.h, svc.dpr, al); }
    }
    const i = this.isle;
    if (i && m.local > 0) {
      const b = svc.planBase(i.id);
      this.lay(b, i.x, i.z, m.local);
      this.lay(svc.planCut, i.x, i.z, m.local);
    }
    const wait = this.q('.mapx-wait'), hide = this.layer === 'world' || !!this.flight || !i || !!svc.planBase(i.id);
    if (wait.hidden !== hide) wait.hidden = hide;
  }

  /** Deckkraft von Namen und Zeichen der Seekarte: beim Wechsel der Blätter blenden sie mit der Fahrt aus und ein */
  private chartAlpha(): number { const f = this.flight; return f ? (f.to === 'local' ? 1 - ramp(f.t, 0.05, 0.4) : ramp(f.t, 0.72, 1)) : this.mix().world; }
  private drawLive(): void {
    const g = this.gl, m = this.mix(), svc = this.host.service, fl = this.flight;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, this.live.width, this.live.height);
    const aw = this.chartAlpha(), al = fl ? (fl.to === 'local' ? ramp(fl.t, 0.75, 1) : 1 - ramp(fl.t, 0, 0.25)) : m.local;
    const c = this.cam;
    if (aw > 0.01) {
      const v = this.view; v.cx = c.cx; v.cz = c.cz; v.scale = c.s;
      const z = c.s / this.box('world').base, st = this.st;
      st.selected = this.sel; st.zoom = z; st.t = this.clock; st.alpha = aw; st.layers = savedLayers;
      this.fillArcs();
      drawChartLive(g, this.w, this.h, this.dpr, v, this.d, st);
    }
    const i = this.isle, plan = i ? svc.plan(i.id) : null;
    if (i && plan && this.pl && al > 0.01) {
      const p = this.pv; p.cx = c.cx - i.x; p.cz = c.cz - i.z; p.s = c.s; p.w = this.w; p.h = this.h; p.base = this.box('local').base;
      this.ps.t = this.clock; this.ps.alpha = al;
      drawPlanLive(g, this.dpr, p, plan, this.pl, this.ps);
    }
    const z = this.zoom(), zt = `${z.toFixed(z < 9.95 ? 1 : 0).replace('.', ',')}×`;
    if (zt !== this.html.zoom) { this.html.zoom = zt; this.q('.mapx-zoom').textContent = zt; }
  }
  /** Namen dieser Ansicht und ihren Platz rechnen (nur bei veränderter Ansicht); die Schrift setzt `drawArt` nach den Blättern, je Name genau einmal */
  /** Auf der Ortskarte schon die Plätze der Seenamen suchen, ein Name je Bild: am Stück im ersten Bild der Seekarte waren es 40 ms */
  private warmNames(): void {
    const d = this.host.chart(), key = `${this.w}|${this.h}|${d.isles.length}|${d.sectors}|${d.seaNames}`;
    if (key !== this.warmKey) { this.warmKey = key; this.warm = warmArcs(this.gl, d, chartSheetOf(this.w, this.h, 1)); }
    if (this.warm?.next().done) this.warm = null;
  }
  private warmKey = '';
  private warm: Generator<void> | null = null;
  private fillArcs(): void {
    const c = this.cam, d = this.host.chart(), key = `${c.cx.toFixed(1)}|${c.cz.toFixed(1)}|${c.s.toFixed(6)}|${d.sectors}|${d.seaNames}|${d.isles.length}|${d.horizon}`;
    if (key === this.arcKey) return;
    this.arcKey = key; this.arcs.length = this.powerBoxes.length = 0;
    const z = c.s / this.box('world').base;
    this.names = this.fell ? chartArcs(this.gl, d, { cx: c.cx, cz: c.cz, s: c.s, w: this.w, h: this.h }, chartSheetOf(this.w, this.h, 1)) : [];
    for (const a of this.names) if (a.kind !== 'macht') arcBoxes(a, this.arcs); else if (z < 1.6) { arcBoxes(a, this.arcs); arcBoxes(a, this.powerBoxes); }
  }

  // ---------- Seitenspalte ----------

  private set(sel: string, key: keyof MapScreen['html'], html: string): void { if (this.html[key] !== html) { this.html[key] = html; this.q(sel).innerHTML = html; } }
  /** Kopfleiste, Legende, Wegpunkt und Inselblatt nachführen (nur bei Änderungen am Text) */
  private side(): void {
    const local = this.flight ? this.flight.to === 'local' : this.layer === 'local', i = this.isle;
    this.root.dataset.layer = local ? 'local' : 'world';
    const head = local && i ? i.name : 'Weltkarte', kick = local && i ? `Ortskarte · ${KIND_LABEL[i.kind]}` : 'Seekarte der bekannten Meere';
    if (`${kick}|${head}` !== this.html.title) { this.html.title = `${kick}|${head}`; this.q('.mapx-head').textContent = head; this.q('.mapx-kick').textContent = kick; }
    for (const t of this.root.querySelectorAll<HTMLElement>('.mapx-tab')) { const on = (t.dataset.a === 'local') === local; t.classList.toggle('on', on); t.setAttribute('aria-selected', String(on)); }
    const m = this.d.markers;
    this.set('.mapx-wpbox', 'wp', waypointHtml(m.waypoint as Waypoint | null, m.player));
    this.set('.mapx-occ', 'occ', (this.d.occupations ?? []).map((o) => `<div class="mapx-oc${o.endgame ? ' warn' : ''}"><b>${esc(o.name)}</b>${chip(o.endgame ? 'Rückeroberungs-Flotte unterwegs' : 'in deiner Hand', { tone: o.endgame ? 'bad' : 'ok', dot: true })}<span>noch ${esc(o.text)}</span></div>`).join(''));
    this.q('.mapx-occ').hidden = !this.html.occ;
    const s = this.sel ? this.d.islands.find((x) => x.id === this.sel) : null;
    this.root.classList.toggle('has-isle', !!s);
    this.set('.mapx-dossier', 'dossier', s
      ? `<button class="mapx-more" data-a="info" aria-label="Inselblatt auf- und zuklappen"><i></i></button><button class="mapx-x" data-a="closeinfo" aria-label="Inselblatt schließen">✕</button>${dossierHtml(this.d, s, { layer: this.layer, quote: this.host.travelQuote?.(s.id) ?? null, kaiser: s.kaiser ? this.host.kaiserInfo?.(s.id) ?? null : null, note: this.note, open: !(local && s.id === i?.id) })}`
      : `${kicker('Kartentisch')}<h3 class="mapx-name">Wohin geht die Fahrt?</h3><p class="mapx-info">Klicke eine kartierte Insel an und sie wird zur Ortskarte. Ein Klick auf freies Wasser setzt deinen Wegpunkt.</p>`);
  }

  /** Zeiger über der Karte: kleine Tafel mit dem, was darunter liegt */
  private hover(): void {
    const el = this.q('.mapx-tip'), p = this.mouse;
    if (!p || this.flight || this.drag.panning) { el.hidden = true; this.ps.hover = null; this.st.hover = null; return; }
    let html = '';
    if (this.layer === 'local' && this.isle && this.pl) {
      const h: Poi | null = planHit(this.pl, this.pv, p.x, p.y, savedOff);
      this.ps.hover = h;
      if (h) { const pl = this.pl.player; html = `<b>${esc(h.name || glyphName(h.kind))}</b><span>${h.name && h.name !== glyphName(h.kind) ? `${esc(glyphName(h.kind))} · ` : ''}${pl ? fmtDist(Math.hypot(h.x - pl.x, h.z - pl.z)) : ''}</span>`; }
    } else {
      const ev = chartHit(this.d, this.view, this.w, this.h, p.x, p.y, savedLayers, this.zoom()), i = this.pick(p.x, p.y, 12), isl = i && (!ev || ev.kind === 'zelle') ? i : null;
      this.st.hover = isl?.id ?? null;
      if (isl) { const k = this.d.known(isl.id); html = `<b>${esc(k || isl.mega || isl.kaiser ? isl.name : 'Unentdeckte Insel')}</b><span>${k ? `${esc(KIND_LABEL[isl.kind])} · Klick öffnet die Ortskarte` : 'Noch nicht kartiert'}</span>`; }
      else if (ev) html = `<b>${esc(ev.head)}</b>${ev.text ? `<span>${esc(ev.text).replace(/\n/g, '<br>')}</span>` : ''}`;
    }
    if (html !== this.html.tip) { this.html.tip = html; el.innerHTML = html; }
    el.hidden = !html;
    if (!html) return;
    const tw = el.offsetWidth, th = el.offsetHeight, x = p.x + 20 + tw > this.w - 8 ? p.x - tw - 16 : p.x + 20, y = Math.max(8, Math.min(this.h - th - 8, p.y + 16));
    el.style.transform = `translate(${Math.round(Math.max(8, x))}px, ${Math.round(y)}px)`;
  }

  // ---------- Eingaben ----------

  /** Insel unter dem Zeiger (großzügiger Treffer, damit auch kleine Inseln gehen); Geheim-Inseln stehen gar nicht in der Liste */
  private pick(sx: number, sy: number, reach = 14): IslandDef | null {
    const c = this.cam, wx = c.cx - (sx - this.w / 2) / c.s, wz = c.cz - (sy - this.h / 2) / c.s;
    let best: IslandDef | null = null, bd = Infinity;
    for (const i of this.d.islands) { const q = Math.hypot(i.x - wx, i.z - wz) - i.r; if (q < Math.max(reach / c.s, i.r * 0.25) && q < bd) { best = i; bd = q; } }
    return best;
  }
  private setWp(w: Waypoint | null): void {
    this.host.setWaypoint(w);
    this.d = this.host.data(); if (this.isle) this.pl = this.host.local(this.isle.id);
    nauticalSound(w ? 'quill' : 'latch');
    this.side();
  }
  /** Punkt anwählen: Zeichen geben dem Wegpunkt ihren Namen, das eigene Fähnchen verschwindet */
  private mark(sx: number, sy: number): void {
    const c = this.cam, wp = this.d.markers.waypoint;
    if (wp && Math.hypot(this.w / 2 - (wp.x - c.cx) * c.s - sx, this.h / 2 - (wp.z - c.cz) * c.s - 9 - sy) < 15) { this.setWp(null); return; }
    let x = c.cx - (sx - this.w / 2) / c.s, z = c.cz - (sy - this.h / 2) / c.s, name = '';
    if (this.layer === 'local' && this.pl) { const h = planHit(this.pl, this.pv, sx, sy, savedOff); if (h) { x = h.x; z = h.z; name = h.name || glyphName(h.kind); } }
    else {
      const ev = chartHit(this.d, this.view, this.w, this.h, sx, sy, savedLayers, this.zoom()), i = this.pick(sx, sy, 10);
      if (ev && ev.kind !== 'zelle') { x = ev.x; z = ev.z; name = ev.head; } else if (i) { x = i.x; z = i.z; name = this.d.known(i.id) || i.mega ? i.name : ''; }
    }
    this.setWp({ ...clampWaypoint(x, z), ...(name ? { name } : {}) });
  }
  private tap(sx: number, sy: number): void {
    if (this.flight) return;
    if (this.layer === 'world') {
      const c = this.cam, wp = this.d.markers.waypoint, onWp = !!wp && Math.hypot(this.w / 2 - (wp.x - c.cx) * c.s - sx, this.h / 2 - (wp.z - c.cz) * c.s - 9 - sy) < 13;
      const ev = chartHit(this.d, this.view, this.w, this.h, sx, sy, savedLayers, this.zoom()), i = this.pick(sx, sy);
      if (i && !onWp && (!ev || ev.kind === 'zelle' || ev.kind === 'raid')) {
        this.note = '';
        if (this.d.known(i.id)) this.show(i, true); else { this.sel = i.id; this.side(); }
        return;
      }
    }
    this.mark(sx, sy);
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (e.button === 2) return;
    this.live.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    clearTimeout(this.hold); this.hold = 0; this.held = false;
    if (this.pointers.size === 1) {
      dragStart(this.drag, e.offsetX, e.offsetY); this.pinched = false;
      if (e.pointerType === 'touch') { const x = e.offsetX, y = e.offsetY; this.hold = setTimeout(() => { if (this.drag.active && !this.drag.panning && !this.pinched) { this.held = true; this.mark(x, y); } }, LONG_PRESS); }
    } else { this.drag.active = false; this.drag.panning = false; this.pinch = 0; this.pinched = true; }
  };
  private readonly onMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch') { this.mouse = { x: e.offsetX, y: e.offsetY }; this.hoverDirty = true; }
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.offsetX; p.y = e.offsetY;
    if (this.pointers.size === 2) {
      let ax = 0, ay = 0, bx = 0, by = 0, n = 0;
      for (const q of this.pointers.values()) { if (n === 0) { ax = q.x; ay = q.y; } else { bx = q.x; by = q.y; } n++; }
      const dist = Math.hypot(ax - bx, ay - by);
      if (this.pinch > 0 && dist > 0) this.zoomAt((ax + bx) / 2, (ay + by) / 2, dist / this.pinch);
      this.pinch = dist;
      return;
    }
    if (dragMove(this.drag, e.offsetX, e.offsetY, this.step)) { this.live.classList.add('grab'); this.panBy(this.step.dx, this.step.dy); }
  };
  private readonly onUp = (e: PointerEvent): void => {
    clearTimeout(this.hold); this.hold = 0;
    const had = this.pointers.delete(e.pointerId);
    this.pinch = 0; this.live.classList.remove('grab');
    if (had && this.pointers.size === 0 && dragEnd(this.drag) && !this.held && !this.pinched) this.tap(e.offsetX, e.offsetY);
    this.hoverDirty = true;
  };
  private readonly onCancel = (e: PointerEvent): void => { clearTimeout(this.hold); this.pointers.delete(e.pointerId); this.pinch = 0; this.drag.active = false; this.drag.panning = false; this.live.classList.remove('grab'); };
  private readonly onLeave = (): void => { this.mouse = null; this.hoverDirty = true; };
  private readonly onContext = (e: MouseEvent): void => { e.preventDefault(); if (!this.flight && !this.held) this.mark(e.offsetX, e.offsetY); };
  private readonly onWheel = (e: WheelEvent): void => { e.preventDefault(); this.zoomAt(e.offsetX, e.offsetY, Math.exp(-Math.max(-240, Math.min(240, e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY)) * 0.0021)); };

  private readonly onKey = (e: KeyboardEvent): void => {
    const c = e.code, step = 90;
    if (c === 'Escape' || c === 'KeyM') { if (!e.repeat) this.host.close(); } else if (c === 'Tab') { if (!e.repeat) this.toggle(); }
    // x ist gespiegelt: Pfeil nach rechts zeigt weiter nach Osten (−x)
    else if (c === 'ArrowLeft' || c === 'KeyA') this.panBy(step, 0, true);
    else if (c === 'ArrowRight' || c === 'KeyD') this.panBy(-step, 0, true);
    else if (c === 'ArrowUp' || c === 'KeyW') this.panBy(0, step, true);
    else if (c === 'ArrowDown' || c === 'KeyS') this.panBy(0, -step, true);
    else if (c === 'Equal' || c === 'NumpadAdd' || c === 'BracketRight') this.zoomAt(this.w / 2, this.h / 2, 1.3);
    else if (c === 'Minus' || c === 'NumpadSubtract' || c === 'Slash') this.zoomAt(this.w / 2, this.h / 2, 1 / 1.3);
    else return;
    e.preventDefault(); e.stopPropagation();
  };

  /** Gamepad: linker Stick schiebt, rechter Stick zoomt, A wählt die Bildmitte, X setzt den Wegpunkt, Y wechselt das Blatt, B schließt */
  private pollPad(dt: number): void {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const p of pads) if (p && p.connected) { pad = p; break; }
    if (!pad) { this.padHeld = null; this.root.classList.remove('pad'); return; }
    const now = pad.buttons.map((b) => b.pressed), was = this.padHeld;
    this.padHeld = now;
    if (!was) return;
    const dz = (v: number | undefined) => (v !== undefined && Math.abs(v) > 0.22 ? v : 0), lx = dz(pad.axes[0]), ly = dz(pad.axes[1]), rz = dz(pad.axes[3]), hit = (k: number) => !!now[k] && !was[k];
    if (lx || ly || rz || now.some(Boolean)) this.root.classList.add('pad');
    if (lx || ly) this.panBy(-lx * 900 * dt, -ly * 900 * dt);
    if (rz) this.zoomAt(this.w / 2, this.h / 2, Math.exp(-rz * dt * 2.2));
    if (hit(1) || hit(8)) this.host.close();
    else if (hit(0)) this.tap(this.w / 2, this.h / 2);
    else if (hit(2)) this.mark(this.w / 2, this.h / 2);
    else if (hit(3)) this.toggle();
  }

  private readonly onClick = (e: Event): void => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
    if (!el || (el as HTMLButtonElement).disabled) return;
    const id = el.dataset.id ?? '', p = this.d.markers.player;
    hideTooltip();
    switch (el.dataset.a) {
      case 'close': this.host.close(); return;
      case 'log': this.host.logbook(); return;
      case 'local': if (this.layer === 'world') this.toggle(); return;
      case 'world': if (this.layer === 'local') this.toggle(); return;
      case 'zoomin': this.zoomAt(this.w / 2, this.h / 2, 1.45); return;
      case 'zoomout': this.zoomAt(this.w / 2, this.h / 2, 1 / 1.45); return;
      case 'all': { const b = this.box(); this.centre(b.cx, b.cz, 1); return; }
      case 'me': {
        const here = this.host.here();
        if (this.layer === 'local' && this.isle && here !== this.isle.id) { const h = here ? this.d.islands.find((i) => i.id === here) : null; if (h) this.show(h); else { this.showWorld(this.isle); } return; }
        this.centre(p.x, p.z, Math.max(2.2, this.zoom())); return;
      }
      case 'legend': savedLegend = this.root.classList.contains('no-legend'); this.root.classList.toggle('no-legend', !savedLegend); requestAnimationFrame(this.resize); return;
      case 'layer': { const k = id as keyof MapLayers; savedLayers = { ...savedLayers, [k]: !savedLayers[k] }; this.host.onLayers?.(savedLayers); el.setAttribute('aria-pressed', String(savedLayers[k])); this.arcKey = ''; this.moved = true; return; }
      case 'group': { const k = id as PlanGroup; if (!savedOff.delete(k)) savedOff.add(k); el.setAttribute('aria-pressed', String(!savedOff.has(k))); return; }
      case 'jump': { const i = this.d.islands.find((x) => x.id === id); if (i) { this.sel = i.id; this.note = ''; this.centre(i.x, i.z, i.mega ? 2.6 : 3.2); this.side(); } return; }
      case 'detail': { const i = this.d.islands.find((x) => x.id === id); if (i && this.d.known(i.id)) { if (this.layer === 'world') this.show(i, true); else this.show(i); } return; }
      // Handy: das Inselblatt liegt als schmale Leiste am Fuß der Karte, ein Tipp klappt es auf
      case 'info': this.root.classList.toggle('info-open'); return;
      case 'closeinfo': this.sel = null; this.note = ''; this.side(); return;
      case 'wpclear': this.setWp(null); return;
      case 'wpisle': { const i = this.d.islands.find((x) => x.id === id); if (i) this.setWp({ x: i.x, z: i.z, ...(this.d.known(i.id) || i.mega ? { name: i.name } : {}) }); return; }
      case 'travel': {
        const q = this.host.travelQuote?.(id);
        this.note = !q || !q.ok ? q?.reasons[0] ?? 'Keine Reise möglich.' : this.host.travel?.(id) ?? '';
        if (this.note) this.side();
      }
    }
  };

  /** Erstes Bild sofort (das Blatt liegt meist schon bereit) */
  private paint(): void { this.host.service.tick(0, null, false); this.drawArt(); this.drawLive(); this.side(); this.moved = true; }

  // ---------- Prüfskripte ----------

  debug() { const b = this.box(); return { layer: this.layer, isle: this.isle?.id ?? null, flight: this.flight ? this.flight.t : null, zoom: this.zoom(), cam: { ...this.cam }, base: b.base, w: this.w, h: this.h, sel: this.sel, layers: { ...savedLayers }, labelZoom: LABEL_ZOOM, slop: CLICK_SLOP, art: { chart: !!this.host.service.chart, cut: !!(this.layer === 'local' ? this.host.service.planCut : this.host.service.chartCut), plan: !!this.isle && !!this.host.service.planBase(this.isle.id) },
    /** Namen auf der Seekarte: Text und Mitte des Bogens in Bildpunkten der Kartenfläche */
    names: this.names.map((a) => ({ kind: a.kind, text: a.text, x: a.cx + Math.cos(a.mid) * a.r, y: a.cy + Math.sin(a.mid) * a.r, cx: a.cx, cy: a.cy, r: a.r, half: a.half, size: a.size })) }; }
  /** Weltansicht setzen (Prüfskripte) */
  setView(cx: number, cz: number, zoom: number): void { if (this.layer !== 'world') { this.showWorld(); } this.centre(cx, cz, zoom); Object.assign(this.cam, this.tgt); this.moved = true; }
  select(id: string | null): void { this.sel = id; this.note = ''; this.side(); }
  /** Ortskarte einer Insel öffnen, wahlweise mit Ausschnitt (Weltpunkt und Vergrößerung) */
  open(id: string, at?: { x: number; z: number; zoom: number }): void { const i = this.d.islands.find((x) => x.id === id); if (!i) return; this.show(i); if (at) { this.centre(at.x, at.z, at.zoom); Object.assign(this.cam, this.tgt); } this.moved = true; }
  /** Weltpunkt → Bildpunkt der Kartenfläche */
  project(x: number, z: number): { x: number; y: number } { return { x: this.w / 2 - (x - this.cam.cx) * this.cam.s, y: this.h / 2 - (z - this.cam.cz) * this.cam.s }; }

  dispose(): void {
    cancelAnimationFrame(this.raf); clearTimeout(this.hold);
    removeEventListener('keydown', this.onKey, true); removeEventListener('resize', this.resize);
    hideTooltip();
    this.host.service.rest();
    this.art.width = this.art.height = this.live.width = this.live.height = 0;
    this.root.remove();
  }
}
