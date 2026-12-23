// 6.0 – Zeichenstube der Karten: nimmt Aufträge für Kartenblätter an und arbeitet sie in Häppchen ab. Dieselbe Klasse läuft im Worker
// (`mapWorker.ts`) und als Rückfall im Hauptfaden (`mapService.ts`). Je Kanal gilt nur der jüngste Auftrag; Gesamtblätter gehen vor Ausschnitten,
// Kacheln der Minikarte kommen zuletzt.
import { chartSheetOf, paintChart, type ChartData } from './chartArt';
import { ctx2d, makeCanvas, type G2, type Surface } from './ink';
import type { IslandPlan } from './islandPlan';
import { paintPlan, paintSlate, previewSheet, sheetOf, type ArtView } from './planArt';

/** `chart`/`plan` = ganzes Blatt, `chartCut`/`planCut` = scharfer Ausschnitt beim Heranzoomen, `preview` = freigestellte Insel-Vorschau, `slate` = dunkle Kachel der Minikarte */
export type Channel = 'chart' | 'chartCut' | 'plan' | 'planCut' | 'preview' | 'slate';
const ORDER: readonly Channel[] = ['chart', 'plan', 'chartCut', 'planCut', 'preview', 'slate'];

export interface PaintJob {
  ch: Channel;
  /** laufende Nummer, kommt mit dem Bild zurück */ n: number;
  /** Insel-Kennung bzw. Stand der Seekarte */ key: string;
  /** Ausschnitt in Bildpunkten der Zeichenfläche (bei `slate` ohne Bedeutung) */ view: ArtView;
  /** Zeichenfläche der Karte: Größe in CSS-Bildpunkten und Auflösung – daraus folgt das Blatt */ w: number; h: number; dpr: number;
}
/** Nachrichten an die Zeichenstube */
export type PaintMsg =
  | { t: 'chart'; key: string; data: ChartData }
  | { t: 'plan'; plan: IslandPlan }
  | { t: 'job'; job: PaintJob }
  | { t: 'drop'; ch: Channel }
  | { t: 'fonts'; fell: string; text: string };
/** Fertiges Blatt; `s`/`R` nur bei Kacheln */
export interface Painted { ch: Channel; n: number; key: string; view: ArtView; img: Surface | ImageBitmap; ms: number; s?: number; R?: number }

const PLAN_KEEP = 9;

/** Scharfe Ausschnitte laufen am Rand weich aus (Anteil der Breite und Höhe je Seite): wo sie enden, liegt nie eine sichtbare Kante auf dem Gesamtblatt */
export const CUT_FEATHER = 0.036;
function feather(g: G2, w: number, h: number): void {
  const fx = w * CUT_FEATHER, fy = h * CUT_FEATHER;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out';
  for (const [x0, y0, x1, y1, x, y, a, b] of [[0, 0, fx, 0, 0, 0, fx, h], [w, 0, w - fx, 0, w - fx, 0, fx, h], [0, 0, 0, fy, 0, 0, w, fy], [0, h, 0, h - fy, 0, h - fy, w, fy]] as const) {
    const q = g.createLinearGradient(x0, y0, x1, y1);
    q.addColorStop(0, 'rgba(0,0,0,1)'); q.addColorStop(0.5, 'rgba(0,0,0,0.5)'); q.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = q; g.fillRect(x, y, a, b);
  }
  g.restore();
}

export class MapPainter {
  private chart: { key: string; data: ChartData } | null = null;
  private readonly plans = new Map<string, IslandPlan>();
  private readonly runs = new Map<Channel, { job: PaintJob; it: Iterator<void, unknown> | null; c: Surface | null; ms: number }>();
  /** @param cpu Zeichenflächen im Arbeitsspeicher halten (Hauptfaden) @param out fertige Blätter */
  constructor(private readonly cpu: boolean, private readonly out: (p: Painted) => void) {}

  take(m: PaintMsg): void {
    if (m.t === 'chart') this.chart = { key: m.key, data: m.data };
    else if (m.t === 'plan') {
      this.plans.delete(m.plan.id); this.plans.set(m.plan.id, m.plan);
      if (this.plans.size > PLAN_KEEP) for (const id of this.plans.keys()) { if (![...this.runs.values()].some((r) => r.job.key === id)) { this.plans.delete(id); break; } }
    } else if (m.t === 'job') this.runs.set(m.job.ch, { job: m.job, it: null, c: null, ms: 0 });
    else if (m.t === 'drop') this.runs.delete(m.ch);
  }
  get busy(): boolean { return this.runs.size > 0; }

  private begin(job: PaintJob): { it: Iterator<void, unknown>; c: Surface | null } | null {
    const v = job.view;
    if (job.ch === 'slate') { const p = this.plans.get(job.key); return p ? { it: paintSlate(p, this.cpu, v.w), c: null } : null; }
    const c = makeCanvas(v.w, v.h), g = ctx2d(c, this.cpu);
    if (job.ch === 'chart' || job.ch === 'chartCut') return this.chart ? { it: paintChart(g, this.chart.data, v, chartSheetOf(job.w * job.dpr, job.h * job.dpr, job.dpr)), c } : null;
    const p = this.plans.get(job.key);
    if (!p) return null;
    // Das Inselblatt rechnet in CSS-Bildpunkten und wird als Ganzes auf die Auflösung vergrößert: Striche, Schrift und Zier bleiben auf jedem Schirm gleich groß
    const k = job.dpr;
    if (k !== 1) g.scale(k, k);
    const bare = job.ch === 'preview', sheet = bare ? previewSheet(p, job.w, job.h) : sheetOf(p.box, job.w, job.h);
    return { it: paintPlan(g, p, k === 1 ? v : { cx: v.cx, cz: v.cz, s: v.s / k, w: v.w / k, h: v.h / k }, sheet, bare), c };
  }

  /** Bis zu `ms` arbeiten; liefert true, solange noch etwas offen ist */
  step(ms: number): boolean {
    const t0 = performance.now();
    while (this.runs.size) {
      const ch = ORDER.find((k) => this.runs.has(k)) as Channel, r = this.runs.get(ch)!, a = performance.now();
      if (!r.it) { const b = this.begin(r.job); if (!b) { this.runs.delete(ch); continue; } r.it = b.it; r.c = b.c; }
      const q = r.it.next();
      r.ms += performance.now() - a;
      if (q.done) {
        this.runs.delete(ch);
        const { n, key, view } = r.job;
        if (ch === 'slate') { const s = q.value as { c: Surface; s: number; R: number }; this.out({ ch, n, key, view, img: s.c, ms: r.ms, s: s.s, R: s.R }); }
        else { if (ch === 'chartCut' || ch === 'planCut') feather(ctx2d(r.c as Surface, this.cpu), view.w, view.h); this.out({ ch, n, key, view, img: r.c as Surface, ms: r.ms }); }
      }
      if (performance.now() - t0 >= ms) break;
    }
    return this.runs.size > 0;
  }
}
