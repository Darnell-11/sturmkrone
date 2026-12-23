// 6.0 – Kartenkammer: hält Inselpläne und fertig gemalte Blätter bereit, damit die Karte beim Öffnen sofort daliegt. Vermessen wird im Hauptfaden
// in winzigen Häppchen (nur dort liegt die Welt), gemalt im Worker; ohne Worker malt dieselbe Zeichenstube in Zeitscheiben im Hauptfaden.
// Während des Spiels bereitet `tick` nach und nach vor: Plan der Insel ringsum → Kachel der Minikarte → ihr Blatt → das Blatt der Seekarte.
import fellUrl from '@fontsource/im-fell-english-sc/files/im-fell-english-sc-latin-400-normal.woff2?url';
import textUrl from '@fontsource/alegreya-sans/files/alegreya-sans-latin-700-normal.woff2?url';
import { chartSheetOf, type ChartData } from './chartArt';
import { planOutline, planSteps, type IslandPlan, type PlanSource } from './islandPlan';
import { MapPainter, type Channel, type Painted, type PaintMsg } from './mapPaint';
import { previewSheet, sheetOf, type ArtView, type PlanSheet, type SlateRaster } from './planArt';

/** Quelle der Weltdaten (das Spiel): Pläne und Seekarte werden nur bei verändertem Stempel neu geholt */
export interface MapSource {
  /** Stempel des Inselplans (ändert sich, wenn die Insel zum ersten Mal gebaut wurde); null = kein Plan möglich */
  planStamp(id: string): string | null;
  planSource(id: string): PlanSource | null;
  chartStamp(): string;
  chartData(): ChartData;
}
/** Gemaltes Blatt mit seinem Ausschnitt (Bildpunkte der Zeichenfläche). Ein neues Blatt blendet auf der offenen Karte über dem ein, das es ablöst:
 *  `a` = Deckkraft (0 … 1, führt die Karte nach), `under` = das abgelöste Blatt bis zum Ende der Blende,
 *  `w` = Gewicht eines scharfen Ausschnitts (sinkt beim Herauszoomen auf 0) */
export interface Sheet { img: CanvasImageSource; key: string; view: ArtView; at: number; a: number; w: number; under: Sheet | null }
interface Port { w: number; h: number; dpr: number }
/** Insel-Vorschau für andere Fenster (Raid-Planer): freigestellte Insel auf durchsichtigem Grund, Norden oben, Osten rechts */
export interface IslandPreview {
  /** gehört dem Kartenwerk und wird wiederverwendet: einhängen und umhängen, nie bemalen; füllt sich von selbst (Klasse `on`) */
  readonly canvas: HTMLCanvasElement;
  /** schon gemalt? */
  ready: boolean;
  /** Inselkoordinaten (Welt minus Inselmitte) → Anteil der Breite und Höhe (0 … 1), gilt sofort und bei jeder Anzeigegröße */
  readonly at: (x: number, z: number) => [number, number];
  /** Anteil der Breite je Meter (für Kreise und Reichweiten) */
  readonly perM: number;
}
interface PreviewSlot extends IslandPreview { id: string; w: number; h: number; stamp: string; sheet: PlanSheet }
const PREVIEW_KEEP = 8, PREVIEW_LOST = 8000;

/** Höchste Auflösung der Blätter: über 3,4 Millionen Bildpunkten sieht man den Unterschied nicht mehr, der Speicher wächst nur */
const MAX_PX = 3.4e6;
export const artDpr = (w: number, h: number, dpr: number): number => Math.max(0.75, Math.min(1.5, dpr, Math.sqrt(MAX_PX / Math.max(1, w * h))));
/** Kachel der Minikarte: Kantenlänge in Bildpunkten */
const SLATE_PX = 1200;
/** Mindestabstand zweier Neuzeichnungen der Seekarte während des Spiels (ms) */
const CHART_GAP = 6000;

export class MapService {
  private worker: Worker | null = null;
  private local: MapPainter | null = null;
  private n = 0;
  private port: Port = { w: 0, h: 0, dpr: 1 };
  private readonly plans = new Map<string, { stamp: string; plan: IslandPlan }>();
  private readonly sent = new Map<string, string>();
  private job: { id: string; stamp: string; it: Generator<void, IslandPlan>; n: number } | null = null;
  private readonly queue: string[] = [];
  private readonly slates = new Map<string, { stamp: string; r: SlateRaster }>();
  private readonly bases = new Map<string, Sheet>();
  private readonly want = new Map<Channel, { n: number; key: string; at: number }>();
  private readonly previews = new Map<string, PreviewSlot>();
  private readonly previewWait: string[] = [];
  private previewNow: { n: number; key: string; stamp: string; at: number } | null = null;
  private chartSent = '';
  private stamp = '';
  /** Blatt der Seekarte und scharfe Ausschnitte */
  chart: Sheet | null = null;
  chartCut: Sheet | null = null;
  planCut: Sheet | null = null;
  /** Neues Blatt eingetroffen (die offene Karte zeichnet dann neu) */
  onSheet: ((ch: Channel) => void) | null = null;
  readonly stats = { worker: false, plans: 0, planMs: 0, planStep: 0, planStepAt: '', sheets: 0, paintMs: 0, lastMs: 0, maxMs: 0, maxAt: '' };

  constructor(private readonly src: MapSource, private readonly now: () => number = () => performance.now()) {}

  // ---------- Zeichenstube ----------

  private start(): void {
    if (this.worker || this.local) return;
    const fall = () => { this.worker?.terminate(); this.worker = null; this.stats.worker = false; this.local ??= new MapPainter(true, (p) => this.done(p)); this.chartSent = ''; this.sent.clear(); this.want.clear(); if (this.previewNow) { this.previewWait.unshift(this.previewNow.key); this.previewNow = null; } };
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') { fall(); return; }
    try {
      const w = new Worker(new URL('./mapWorker.ts', import.meta.url), { type: 'module' });
      w.onerror = (e) => { e.preventDefault?.(); fall(); };
      w.onmessage = (e: MessageEvent<Painted | { error: string }>) => { if ('error' in e.data) fall(); else this.done(e.data); };
      this.worker = w; this.stats.worker = true;
      const abs = (u: string) => new URL(u, document.baseURI).href;
      this.send({ t: 'fonts', fell: abs(fellUrl), text: abs(textUrl) });
    } catch { fall(); }
  }
  private send(m: PaintMsg): void { if (this.worker) this.worker.postMessage(m); else this.local?.take(m); }

  private done(p: Painted): void {
    this.stats.sheets++; this.stats.lastMs = p.ms; this.stats.paintMs += p.ms; if (p.ms > this.stats.maxMs) { this.stats.maxMs = p.ms; this.stats.maxAt = `${p.ch} ${p.key}`; }
    if (p.ch === 'slate') {
      this.want.delete('slate');
      this.slates.set(p.key, { stamp: this.plans.get(p.key)?.stamp ?? '', r: { c: p.img as HTMLCanvasElement, s: p.s ?? 1, R: p.R ?? 1 } });
      while (this.slates.size > 2) { const k = this.slates.keys().next().value as string; close(this.slates.get(k)?.r.c); this.slates.delete(k); }
      return;
    }
    if (p.ch === 'preview') {
      const job = this.previewNow, e = job && this.previews.get(job.key);
      if (job?.n === p.n) {
        this.previewNow = null;
        if (e) {
          const g = e.canvas.getContext('2d');
          e.canvas.width = p.view.w; e.canvas.height = p.view.h; // leert die Fläche
          g?.drawImage(p.img as CanvasImageSource, 0, 0);
          e.stamp = job.stamp; e.ready = true; e.canvas.classList.add('on');
        }
      }
      close(p.img);
      return;
    }
    const w = this.want.get(p.ch);
    if (!w || w.n !== p.n) { close(p.img); return; }
    this.want.delete(p.ch);
    // offene Karte: weich über das alte Blatt; sonst (Vorarbeit während des Spiels) liegt das neue sofort allein da
    const open = !!this.onSheet, s: Sheet = { img: p.img as CanvasImageSource, key: p.key, view: p.view, at: this.now(), a: open ? 0 : 1, w: 1, under: null };
    const over = (old: Sheet | null | undefined): Sheet => { if (old && open) { this.settle(old); s.under = old; } else drop(old); return s; };
    if (p.ch === 'chart') this.chart = over(this.chart);
    else if (p.ch === 'chartCut') this.chartCut = over(this.chartCut);
    else if (p.ch === 'planCut') this.planCut = over(this.planCut);
    else {
      over(this.bases.get(p.key)); this.bases.delete(p.key); this.bases.set(p.key, s);
      while (this.bases.size > 2) { const k = this.bases.keys().next().value as string; drop(this.bases.get(k)); this.bases.delete(k); }
    }
    this.onSheet?.(p.ch);
  }

  /** Blende beendet: das Blatt deckt ganz, das abgelöste wird frei */
  settle(s: Sheet): void { s.a = 1; drop(s.under); s.under = null; }

  /** Größe der Kartenfläche (CSS-Bildpunkte); nach einer Änderung liegen die alten Blätter an ihrem Weltort, bis die neuen fertig sind */
  setPort(w: number, h: number, dpr: number): void {
    w = Math.round(w); h = Math.round(h); dpr = artDpr(w, h, dpr);
    if (w === this.port.w && h === this.port.h && dpr === this.port.dpr) return;
    this.port = { w, h, dpr };
    this.want.clear();
    for (const s of [this.chart, this.chartCut, this.planCut]) if (s) s.key = '#alt';
    for (const [id, b] of this.bases) b.key = `${id}#alt`;
  }
  get dpr(): number { return this.port.dpr; }

  private paint(ch: Channel, key: string, view: ArtView): void {
    this.start();
    const n = ++this.n;
    this.want.set(ch, { n, key, at: this.now() });
    this.send({ t: 'job', job: { ch, n, key, view, w: this.port.w, h: this.port.h, dpr: this.port.dpr } });
  }

  // ---------- Inselpläne ----------

  /** Fertiger Plan (auch ein älterer Stand, bis der neue vermessen ist) */
  plan(id: string): IslandPlan | null { return this.plans.get(id)?.plan ?? null; }
  fresh(id: string): boolean { const p = this.plans.get(id); return !!p && p.stamp === this.src.planStamp(id); }
  /** Plan vormerken; `first` = sofort als Nächstes */
  wantPlan(id: string, first = false): void {
    if (this.fresh(id) || this.job?.id === id) return;
    const k = this.queue.indexOf(id);
    if (k >= 0) { if (first && k > 0) { this.queue.splice(k, 1); this.queue.unshift(id); } return; }
    if (first) { this.queue.unshift(id); if (this.job) { this.queue.splice(1, 0, this.job.id); this.job = null; } } else this.queue.push(id);
  }
  private measure(ms: number): void {
    const t0 = this.now();
    for (let guard = 0; guard < 4000; guard++) {
      if (!this.job) {
        const id = this.queue.shift();
        if (id === undefined) return;
        const stamp = this.src.planStamp(id), s = stamp !== null && this.plans.get(id)?.stamp !== stamp ? this.src.planSource(id) : null;
        if (!s || stamp === null) continue;
        // die Zeichenstube legt Pläne unter ihrer Kennung ab: ein fremdes Blatt (`festung:albion`) darf nie die Insel der offenen Welt ersetzen
        this.job = { id, stamp, it: planSteps(s.def.id === id ? s : { ...s, def: { ...s.def, id } }), n: 0 };
      }
      const a = this.now(), q = this.job.it.next(), b = this.now();
      this.stats.planMs += b - a; this.job.n++;
      if (b - a > this.stats.planStep) { this.stats.planStep = b - a; this.stats.planStepAt = `${this.job.id} ${this.job.n}`; }
      if (q.done) {
        const { id, stamp } = this.job;
        this.job = null;
        this.plans.delete(id); this.plans.set(id, { stamp, plan: q.value });
        this.stats.plans++;
        if (this.plans.size > 8) this.plans.delete(this.plans.keys().next().value as string);
        this.sent.delete(id);
        const sl = this.slates.get(id);
        if (sl && sl.stamp !== stamp) sl.stamp = 'alt';
        const b0 = this.bases.get(id);
        if (b0) b0.key = `${id}#alt`;
        this.onSheet?.('plan');
      }
      if (b - t0 >= ms) return;
    }
  }
  private ship(id: string): boolean {
    const p = this.plans.get(id);
    if (!p) return false;
    this.start();
    if (this.sent.get(id) !== p.stamp) { this.send({ t: 'plan', plan: p.plan }); this.sent.set(id, p.stamp); if (this.sent.size > 6) this.sent.delete(this.sent.keys().next().value as string); }
    return true;
  }

  // ---------- Blätter ----------

  /** Gesamtblatt einer Insel; fehlt es, wird es in Auftrag gegeben */
  planBase(id: string): Sheet | null {
    const b = this.bases.get(id) ?? null;
    if ((!b || b.key !== id) && this.port.w > 0 && this.want.get('plan')?.key !== id && this.ship(id)) {
      const { w, h, dpr } = this.port, sh = sheetOf(this.plans.get(id)!.plan.box, w, h);
      this.paint('plan', id, { cx: sh.cx, cz: sh.cz, s: sh.base * dpr, w: Math.round(w * dpr), h: Math.round(h * dpr) });
    }
    return b;
  }
  /** Scharfer Ausschnitt des Inselblatts */
  cutPlan(id: string, v: ArtView): void { if (this.ship(id)) this.paint('planCut', id, v); }

  private shipChart(): string {
    const st = this.src.chartStamp();
    this.start();
    if (st !== this.chartSent) { this.send({ t: 'chart', key: st, data: this.src.chartData() }); this.chartSent = st; }
    return st;
  }
  /** Gesamtblatt der Seekarte; ein veraltetes Blatt bleibt liegen, bis das neue fertig ist */
  chartBase(force = false): Sheet | null {
    const st = this.src.chartStamp();
    this.stamp = st;
    const c = this.chart, w0 = this.want.get('chart');
    if (this.port.w > 0 && c?.key !== st && w0?.key !== st && (force || !c || this.now() - c.at > CHART_GAP)) {
      this.shipChart();
      const { w, h, dpr } = this.port, sh = chartSheetOf(w * dpr, h * dpr, dpr);
      this.paint('chart', st, { cx: 0, cz: 0, s: sh.base, w: Math.round(w * dpr), h: Math.round(h * dpr) });
    }
    return c;
  }
  get chartKey(): string { return this.stamp; }
  cutChart(v: ArtView): void { this.paint('chartCut', this.shipChart(), v); }
  /** Ausschnitt verwerfen; `keep` = nur den Auftrag zurücknehmen, das fertige Bild bleibt noch liegen */
  dropCut(ch: 'chartCut' | 'planCut', keep = false): void {
    if (this.want.delete(ch)) this.send({ t: 'drop', ch });
    if (!keep) { drop(this[ch]); this[ch] = null; }
  }
  dropCuts(): void { this.dropCut('chartCut'); this.dropCut('planCut'); }
  pending(ch: Channel): boolean { return this.want.has(ch); }

  /** Kachel der Minikarte (null = noch nicht gemalt) */
  slate(id: string): SlateRaster | null { return this.slates.get(id)?.r ?? null; }

  // ---------- Insel-Vorschau ----------

  /** Vorschau einer Insel in dieser Größe (CSS-Bildpunkte): sofort zurück, gemalt wird nebenher. null = unbekannte Insel */
  preview(id: string, w: number, h = w): IslandPreview | null {
    const stamp = this.src.planStamp(id);
    w = Math.round(w); h = Math.round(h);
    if (stamp === null || w < 8 || h < 8) return null;
    const key = `${id}|${w}|${h}`;
    let e = this.previews.get(key);
    if (!e) {
      const s = this.src.planSource(id);
      if (!s) return null;
      const sheet = previewSheet(planOutline(s), w, h), canvas = document.createElement('canvas');
      canvas.className = 'isle-preview'; canvas.setAttribute('aria-hidden', 'true');
      e = { id, w, h, stamp: '', sheet, canvas, ready: false, perM: sheet.base / w, at: (x, z) => [0.5 - ((x - sheet.cx) * sheet.base) / w, 0.5 - ((z - sheet.cz) * sheet.base) / h] };
    }
    this.previews.delete(key); this.previews.set(key, e);
    while (this.previews.size > PREVIEW_KEEP) this.previews.delete(this.previews.keys().next().value as string);
    if (e.stamp !== stamp && this.previewNow?.key !== key) { const k = this.previewWait.indexOf(key); if (k >= 0) this.previewWait.splice(k, 1); this.previewWait.unshift(key); }
    return e;
  }
  /** Wird noch eine Vorschau gemalt? */
  get previewBusy(): boolean { return !!this.previewNow || this.previewWait.length > 0; }
  /** Zeitscheibe der Vorschauen; läuft auch bei offenem Fenster und kostet ohne Auftrag nichts */
  previewTick(ms: number): void {
    if (this.previewNow) {
      if (this.local?.busy) this.local.step(ms);
      else if (this.now() - this.previewNow.at > PREVIEW_LOST) this.previewNow = null; // Bild kam nie an: die übrigen nicht aufhalten
      return;
    }
    const key = this.previewWait[0];
    if (key === undefined) return;
    const e = this.previews.get(key), stamp = e ? this.src.planStamp(e.id) : null;
    if (!e || stamp === null) { this.previewWait.shift(); return; }
    if (!this.fresh(e.id)) { this.wantPlan(e.id, true); this.measure(ms); if (!this.fresh(e.id)) return; }
    this.previewWait.shift();
    if (!this.ship(e.id)) return;
    const k = Math.min(2, Math.max(1, devicePixelRatio || 1)), n = ++this.n, q = e.sheet;
    this.previewNow = { n, key, stamp, at: this.now() };
    this.send({ t: 'job', job: { ch: 'preview', n, key: e.id, view: { cx: q.cx, cz: q.cz, s: q.base * k, w: Math.round(e.w * k), h: Math.round(e.h * k) }, w: e.w, h: e.h, dpr: k } });
  }

  /**
   * Vorarbeit während des Spiels bzw. Zeitscheibe der offenen Karte. `near` = Insel ringsum (oder null), `ms` = Zeit für diesen Schritt.
   * Liefert die Arbeit in fester Reihenfolge; ist alles fertig, kostet der Aufruf nur ein paar Vergleiche.
   */
  tick(ms: number, near: string | null, idle = true): void {
    if (near && !this.fresh(near)) this.wantPlan(near);
    if (this.job || this.queue.length) this.measure(ms);
    if (this.local?.busy) this.local.step(ms);
    if (!idle || this.want.size) return;
    if (near && this.plans.has(near) && !this.job) {
      const s = this.slates.get(near), st = this.plans.get(near)!.stamp;
      if (!s || s.stamp !== st) { if (this.ship(near)) this.paint('slate', near, { cx: 0, cz: 0, s: 0, w: SLATE_PX, h: 0 }); return; }
      const b = this.bases.get(near);
      if (!b || b.key !== near) { this.planBase(near); return; }
    }
    this.chartBase();
  }

  /** Karte geschlossen: nur die Gesamtblätter bleiben */
  rest(): void { this.onSheet = null; this.dropCuts(); if (this.chart) this.settle(this.chart); for (const b of this.bases.values()) this.settle(b); }
  dispose(): void {
    this.rest(); this.worker?.terminate(); this.worker = null; this.local = null;
    drop(this.chart); this.chart = null;
    for (const b of this.bases.values()) drop(b);
    for (const s of this.slates.values()) close(s.r.c);
    this.bases.clear(); this.slates.clear(); this.plans.clear(); this.want.clear();
    this.previews.clear(); this.previewWait.length = 0; this.previewNow = null;
  }
}

/** Blatt samt dem, das noch darunter liegt, freigeben */
function drop(s: Sheet | null | undefined): void { for (let q = s; q; q = q.under) close(q.img); }
/** Speicher eines Blatts sofort freigeben */
function close(i: unknown): void {
  const b = i as { close?: () => void; width?: number; height?: number } | null | undefined;
  if (!b) return;
  if (typeof b.close === 'function') b.close();
  else if (typeof b.width === 'number') { b.width = 0; b.height = 0; }
}
