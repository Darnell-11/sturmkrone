/**
 * Ladebildschirm, Stufe 1 (Boot → Hauptmenü): Emblem, Titel, aktuelle Phase, feiner Gold-Fortschritt mit Prozent und wechselnde Tipps.
 * Der Balken läuft weich auf den echten Fortschritt zu (kein Springen) und wird über transform gezeichnet.
 * Er verschwindet erst, wenn alles geladen UND alle Shader vorbereitet sind. 4.9.7a: AAA-Designsystem (`aaa.css`); geladen werden hier nur
 * Engine, Oberfläche, Menü-Szene und die leichte Charakterwahl – die Welt lädt Stufe 2 (`worldLoadingScreen.ts`) nach „Welt betreten“.
 * 4.9.7a-Polish: großes Kompassrosen-Wappen, Rauch-Vignette mit Altgold-Schimmer (nur CSS-Verläufe und Transform-Animationen: laufen auf dem
 * Compositor weiter, auch wenn die Grafikkarte Shader übersetzt), Leiste mit Endkerben (`.aaa-meter`).
 */
import { aaaCrestSvg } from './aaaEmblem';

const TIPS = [
  'Halte den schweren Angriff gedrückt – aufgeladen trifft er mit voller Wucht.',
  'Eine Rolle macht dich kurz unverwundbar. Gedrückt während eines Schlags, folgt sie direkt danach.',
  'Breitseiten treffen alles, was im leuchtenden Fächer neben deinem Schiff liegt.',
  'Schwache Schiffe kannst du entern – die Crew kämpft an deiner Seite.',
  'Faji-Fähigkeiten lernst du im Faji-Baum (Stern oben rechts).',
  'Im Sturm sind die Wellen höher – und die Beute fetter.',
  'In Tavernen hört man Gerüchte über Schätze und Legenden.',
];

export class LoadingScreen {
  private el: HTMLElement;
  private bar: HTMLElement;
  private pct: HTMLElement;
  private phase: HTMLElement;
  private tip: HTMLElement;
  private target = 0;
  private shown = 0;
  private raf = 0;
  private tipT = 0;
  private tipI = Math.floor(Math.random() * TIPS.length);
  private last = performance.now();
  private ending = false;

  constructor(parent: HTMLElement = document.body) {
    // Die Seite (index.html) bringt den Ladebildschirm schon mit, damit er sofort erscheint und nicht erst nach dem schweren Aufbau
    const existing = document.getElementById('boot-loading');
    if (existing) {
      this.el = existing;
    } else {
      this.el = document.createElement('div');
      this.el.className = 'loading waiting';
      this.el.setAttribute('role', 'progressbar');
      this.el.setAttribute('aria-valuemin', '0');
      this.el.setAttribute('aria-valuemax', '100');
      this.el.innerHTML = `
      <div class="ld-atmo" aria-hidden="true"><i class="ld-smoke a"></i><i class="ld-smoke b"></i></div>
      <div class="ld-card">
        <div class="ld-crest">${aaaCrestSvg('ld')}</div>
        <div class="ld-title">Sturmkrone</div>
        <div class="ld-rule"><i></i></div>
        <div class="ld-sub">Ein Piratenabenteuer auf hoher See</div>
        <div class="ld-phase">Die Crew macht sich bereit …</div>
        <div class="aaa-meter ld-meter"><div class="bar aaa-progress"><i></i></div></div>
        <div class="ld-pct">0 %</div>
        <div class="ld-tip"></div>
      </div>`;
      parent.appendChild(this.el);
    }
    this.bar = this.el.querySelector('.bar i')!;
    this.pct = this.el.querySelector('.ld-pct')!;
    this.phase = this.el.querySelector('.ld-phase')!;
    this.tip = this.el.querySelector('.ld-tip')!;
    this.tip.textContent = TIPS[this.tipI];
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Echter Fortschritt 0 … 1 und Phase (Text) */
  set(p: number, phase?: string) {
    // Sobald es echten Fortschritt gibt, endet die Warte-Animation (ein wandernder Streifen, solange noch nichts gemessen ist)
    if (p > 0.001) this.el.classList.remove('waiting');
    this.target = Math.max(this.target, Math.min(1, p));
    if (phase && this.phase.textContent !== phase) this.phase.textContent = phase;
  }

  private phaseBefore = '';
  /**
   * Gleich kommt eine lange, nicht teilbare Arbeit (die Grafikkarte übersetzt beim ersten Start die Effekte): die Seite kann in der Zeit
   * nicht zeichnen. Ein wandernder Streifen (läuft auf dem Grafikchip weiter) und ein ehrlicher Text zeigen, dass noch gearbeitet wird,
   * statt eines stehenden Balkens.
   */
  setBlocking(on: boolean) {
    if (on) {
      this.phaseBefore = this.phase.textContent ?? '';
      this.phase.textContent = 'Effekte werden übersetzt – beim allerersten Start dauert das etwas länger …';
      this.el.classList.add('waiting');
    } else {
      this.el.classList.remove('waiting');
      if (this.phaseBefore) this.phase.textContent = this.phaseBefore;
    }
  }

  private tick = (now: number) => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    // weich nachlaufen, nie rückwärts
    this.shown += (this.target - this.shown) * Math.min(1, dt * (this.ending ? 24 : 8));
    if (this.target - this.shown < 0.002) this.shown = this.target;
    this.bar.style.transform = `scaleX(${this.shown.toFixed(4)})`;
    const v = Math.floor(this.shown * 100);
    const t = `${v} %`;
    if (this.pct.textContent !== t) { this.pct.textContent = t; this.el.setAttribute('aria-valuenow', String(v)); }
    this.tipT += dt;
    if (this.tipT > 4.5) {
      this.tipT = 0;
      this.tipI = (this.tipI + 1) % TIPS.length;
      this.tip.textContent = TIPS[this.tipI];
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  /**
   * Auf 100 % laufen lassen, dann sanft ausblenden und entfernen.
   * 4.9.6e-Fix2: der Balken läuft am Ende dreimal so schnell aus (höchstens 0,35 s statt 0,9 s), und das Ausblenden (0,4 s) läuft schon ÜBER
   * dem Hauptmenü – die Schicht ist ab `done` klickdurchlässig (`pointer-events: none`), das Menü ist also sofort bedienbar.
   */
  async finish() {
    this.set(1, 'Bereit');
    this.ending = true;
    const t0 = performance.now();
    while (this.shown < 0.999 && performance.now() - t0 < 350) await new Promise((r) => setTimeout(r, 16));
    this.shown = 1;
    this.el.classList.add('done');
    setTimeout(() => { cancelAnimationFrame(this.raf); this.el.remove(); }, 420);
  }
}
