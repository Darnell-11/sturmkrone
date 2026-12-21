// Etappe 5.0a · Befehlsrad der Crew: G auf See gedrückt halten (≥ 0,3 s) öffnet es, die Maus- bzw. Stickrichtung wählt einen der vier Befehle,
// Loslassen gibt ihn (mit Kapitäns-Pfiff). Kurz tippen bleibt „Segel flicken“. Oben Feuer frei, rechts Schadenskontrolle, unten Volle Segel,
// links Entern. Eine vorab angelegte Schicht; je Bild nur Klassen.

import { CREW_ORDERS, type CrewOrder } from '../crew/crewData';
import { esc } from './dom';

/** Richtung je Befehl (Bildschirm: +x rechts, +y unten) */
const DIRS: Record<CrewOrder, [number, number]> = { feuer: [0, -1], schaden: [1, 0], segel: [0, 1], entern: [-1, 0] };
/** ab dieser gesammelten Auslenkung (Maus-Pixel bzw. Stick-Anteil × 100) gilt eine Richtung */
const AIM_MIN = 34;

export class CrewWheel {
  readonly el: HTMLElement;
  open = false;
  private ax = 0;
  private ay = 0;
  private hot: CrewOrder | null = null;
  private readonly btns = new Map<CrewOrder, HTMLButtonElement>();
  /** Klick auf einen Befehl */
  onPick: (o: CrewOrder) => void = () => {};

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'crew-wheel';
    this.el.hidden = true;
    const R = 5.6;
    this.el.innerHTML = `<div class="cwh-ring" role="menu" aria-label="Crew-Befehle">${CREW_ORDERS.map((o) => {
      const [dx, dy] = DIRS[o.id];
      return `<button type="button" role="menuitem" data-order="${o.id}" style="transform:translate(${dx * R}em,${dy * R}em)"><kbd></kbd>${esc(o.label)}</button>`;
    }).join('')}<div class="cwh-hub">Befehl<br><small>Richtung wählen, G loslassen</small></div></div>`;
    for (const b of Array.from(this.el.querySelectorAll<HTMLButtonElement>('button[data-order]'))) {
      const id = b.dataset.order as CrewOrder;
      this.btns.set(id, b);
      b.addEventListener('click', (e) => { e.stopPropagation(); this.onPick(id); });
    }
    parent.appendChild(this.el);
  }

  show(order: CrewOrder | null, keys: string[]) {
    this.open = true;
    this.ax = 0; this.ay = 0; this.hot = null;
    CREW_ORDERS.forEach((o, i) => {
      const b = this.btns.get(o.id)!;
      b.classList.toggle('on', order === o.id);
      b.classList.remove('hot');
      b.querySelector('kbd')!.textContent = keys[i] ?? '';
    });
    this.el.hidden = false;
  }

  /** Auslenkung sammeln (Maus-Delta in Pixeln, Stick als Anteil) und den Befehl in dieser Richtung hervorheben */
  aim(dx: number, dy: number) {
    if (!this.open) return;
    this.ax = Math.max(-120, Math.min(120, this.ax + dx));
    this.ay = Math.max(-120, Math.min(120, this.ay + dy));
    const next = pickDir(this.ax, this.ay);
    if (next === this.hot) return;
    if (this.hot) this.btns.get(this.hot)?.classList.remove('hot');
    this.hot = next;
    if (next) this.btns.get(next)?.classList.add('hot');
  }

  /** Schließen; liefert den gewählten Befehl (null = keiner gewählt) */
  close(): CrewOrder | null {
    const o = this.hot;
    this.open = false;
    this.el.hidden = true;
    this.hot = null;
    return o;
  }
}

/** Befehl zu einer Auslenkung (rein, getestet) */
export function pickDir(x: number, y: number): CrewOrder | null {
  if (Math.hypot(x, y) < AIM_MIN) return null;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'schaden' : 'entern';
  return y < 0 ? 'feuer' : 'segel';
}
