/**
 * Ladebildschirm, Stufe 1 (Boot → Hauptmenü): Emblem, Titel, aktuelle Phase, feiner Gold-Fortschritt mit Prozent und wechselnde Tipps.
 * Der Balken läuft weich auf den echten Fortschritt zu (kein Springen) und wird über transform gezeichnet.
 * Er verschwindet erst, wenn alles geladen UND alle Shader vorbereitet sind. 4.9.7a: AAA-Designsystem (`aaa.css`); geladen werden hier nur
 * Engine, Oberfläche, Menü-Szene und die leichte Charakterwahl – die Welt lädt Stufe 2 (`worldLoadingScreen.ts`) nach „Welt betreten“.
 * 4.9.7a-Polish: Leiste mit Endkerben (`.aaa-meter`) – im Boot-Lader seit 4.9.7a-Boot-Finish ersetzt durch die geschmiedete Leiste `.ld-bar`.
 * 4.9.7a-Boot: das offizielle Key Art (`public/sturmkrone_boot.webp`, vorgeladen im `<head>`) ist die Bühne – Ken-Burns-Atem, Lichtkegel,
 * Nebel und Meeres-Schimmer sind reines CSS (transform/opacity, laufen auf dem Compositor weiter, auch wenn die Grafikkarte Shader übersetzt),
 * die Glut zeichnet `BootEmbers` auf einer 2D-Fläche. Statuszeile und Leiste stehen tief im dunklen Wasser. Nach dem Ausblenden enden die
 * Bildschleifen, und der Knoten wird entfernt (keine Restlast im Menü).
 * 4.9.7a-Boot-Finish: geschmiedete Altgold-Leiste (Doppelrahmen, Spitz-Ornamente, Kompass-Raute, Glut-Füllung mit Funken-Kopf) auf einer
 * Obsidian-Bühne; Funken und Bokeh-Glut in zwei Ebenen, atmende Lichtkegel, Goldglanz über der Krone, Nebel, Wetterleuchten.
 */
import { BootEmbers } from './bootEmbers';

/** Aufbau des Boot-Ladebildschirms – gleich wie in index.html (dort steht er fest, damit er vor allen Skripten da ist) */
export function bootLoaderHtml(base: string): string {
  return `
    <div class="ld-box" aria-hidden="true">
      <div class="ld-cam">
        <img class="ld-art" src="${base}sturmkrone_boot.webp" alt="" width="1920" height="1080" decoding="async" fetchpriority="high" draggable="false">
        <i class="ld-flash l"></i><i class="ld-flash r"></i>
        <i class="ld-glow"></i><i class="ld-ray r1"></i><i class="ld-ray r2"></i><i class="ld-ray r3"></i><i class="ld-ray r4"></i><i class="ld-ray r5"></i>
        <i class="ld-sheen"></i><i class="ld-shim"></i>
      </div>
    </div>
    <i class="ld-fog l" aria-hidden="true"></i><i class="ld-fog r" aria-hidden="true"></i>
    <canvas class="ld-embers" aria-hidden="true"></canvas>
    <div class="ld-veil" aria-hidden="true"></div>
    <div class="ld-hud">
      <div class="ld-kicker">Sturmkrone wird geladen …</div>
      <div class="ld-bar" aria-hidden="true">
        <svg class="ld-orn l" viewBox="0 0 46 18" width="46" height="18"><path d="M46 9H15" stroke="#7C5E2C" stroke-width="3"/><path d="M46 9H15" stroke="#C29B57"/><path d="M25 9c-2-4.6-6.6-5.6-9.2-3.4M25 9c-2 4.6-6.6 5.6-9.2 3.4" fill="none" stroke="#C29B57" stroke-width=".9"/><circle cx="31" cy="9" r="1.7" fill="#C29B57"/><path d="M15 9 8 4 .6 9 8 14z" fill="#1a130a" stroke="#C29B57"/><path d="M8 6.3 4.3 9 8 11.7 11.7 9z" fill="#E2C48A"/></svg>
        <div class="ld-track"><svg class="ld-rose" viewBox="0 0 22 22" width="22" height="22"><path d="M11 0l2.4 8.6L22 11l-8.6 2.4L11 22l-2.4-8.6L0 11l8.6-2.4z" fill="#140f08" stroke="#C29B57" stroke-width=".9"/><path d="M11 3.6l1.4 6L18.4 11l-6 1.4L11 18.4l-1.4-6L3.6 11l6-1.4z" fill="#7C5E2C"/><path d="M11 6.4 12.1 11 11 15.6 9.9 11z" fill="#E2C48A"/></svg><div class="ld-clip"><i class="ld-fill"></i></div><i class="ld-rail"><b class="ld-spark"></b></i></div>
        <svg class="ld-orn r" viewBox="0 0 46 18" width="46" height="18"><path d="M46 9H15" stroke="#7C5E2C" stroke-width="3"/><path d="M46 9H15" stroke="#C29B57"/><path d="M25 9c-2-4.6-6.6-5.6-9.2-3.4M25 9c-2 4.6-6.6 5.6-9.2 3.4" fill="none" stroke="#C29B57" stroke-width=".9"/><circle cx="31" cy="9" r="1.7" fill="#C29B57"/><path d="M15 9 8 4 .6 9 8 14z" fill="#1a130a" stroke="#C29B57"/><path d="M8 6.3 4.3 9 8 11.7 11.7 9z" fill="#E2C48A"/></svg>
      </div>
      <div class="ld-row"><span class="ld-phase">Die Segel werden gesetzt …</span><b class="ld-pct">0 %</b></div>
      <div class="ld-tip"></div>
    </div>`;
}

const TIPS = [
  'Halte den schweren Angriff gedrückt – aufgeladen trifft er mit voller Wucht.',
  'Eine Rolle macht dich kurz unverwundbar. Gedrückt während eines Schlags, folgt sie direkt danach.',
  'Breitseiten treffen alles, was im leuchtenden Fächer neben deinem Schiff liegt.',
  'Schwache Schiffe kannst du entern – dann kämpfst du an Deck um die Beute.',
  'Faji-Fähigkeiten lernst du im Faji-Baum (Stern oben rechts).',
  'Im Sturm sind die Wellen höher – und die Beute fetter.',
  'In Tavernen hört man Gerüchte über Schätze und Legenden.',
];

export class LoadingScreen {
  private el: HTMLElement;
  private fill: HTMLElement;
  private rail: HTMLElement;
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
  private readonly embers: BootEmbers | null;

  constructor(parent: HTMLElement = document.body) {
    // Die Seite (index.html) bringt den Ladebildschirm schon mit, damit er sofort erscheint und nicht erst nach dem schweren Aufbau
    const existing = document.getElementById('boot-loading');
    if (existing) {
      this.el = existing;
    } else {
      this.el = document.createElement('div');
      this.el.id = 'boot-loading'; // die Key-Art-Regeln in aaa.css hängen an der Kennung (`.loading` teilt sich der Prolog)
      this.el.className = 'loading waiting';
      this.el.setAttribute('role', 'progressbar');
      this.el.setAttribute('aria-valuemin', '0');
      this.el.setAttribute('aria-valuemax', '100');
      this.el.setAttribute('aria-label', 'Sturmkrone wird geladen');
      this.el.innerHTML = bootLoaderHtml(import.meta.env.BASE_URL ?? '/');
      parent.appendChild(this.el);
    }
    this.fill = this.el.querySelector('.ld-fill')!;
    this.rail = this.el.querySelector('.ld-rail')!;
    this.pct = this.el.querySelector('.ld-pct')!;
    this.phase = this.el.querySelector('.ld-phase')!;
    this.tip = this.el.querySelector('.ld-tip')!;
    this.tip.textContent = TIPS[this.tipI];
    const canvas = this.el.querySelector<HTMLCanvasElement>('.ld-embers');
    const box = this.el.querySelector<HTMLElement>('.ld-box');
    this.embers = canvas && box ? new BootEmbers(canvas, () => box.getBoundingClientRect()) : null;
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Glut-Fläche (Prüfung: nach `finish` steht ihre Bildschleife) */
  get emberLayer(): BootEmbers | null { return this.embers; }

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
    // Füllung und Funken-Kopf gleiten gemeinsam (translate statt scaleX: der Glut-Verlauf bleibt am Kopf, der Kopf sitzt genau an der Kante)
    const tx = `translateX(${((this.shown - 1) * 100).toFixed(3)}%)`;
    this.fill.style.transform = tx;
    this.rail.style.transform = tx;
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
    // nach dem Ausblenden (0,4 s): beide Bildschleifen beenden und den Knoten entfernen – damit enden auch alle CSS-Animationen
    setTimeout(() => { cancelAnimationFrame(this.raf); this.embers?.dispose(); this.el.remove(); }, 420);
  }
}
