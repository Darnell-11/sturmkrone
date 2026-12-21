// Etappe 5.0a · Befehlsrad der Crew: G auf See gedrückt halten (≥ 0,3 s) öffnet es, die Maus- bzw. Stickrichtung wählt eine Voreinstellung,
// Loslassen gibt sie (mit Kapitäns-Pfiff). Kurz tippen bleibt „Segel flicken“. 5.0a-2: vier Besetzungs-Voreinstellungen statt Befehlen – oben
// Ausgeglichen, rechts Gefecht, unten Sturm / Notfall, links Alle frei. Eine vorab angelegte Schicht; je Bild nur Klassen.

import { CREW_PRESETS, type CrewPreset } from '../crew/crewStations';
import { esc } from './dom';

/** Richtung je Voreinstellung (Bildschirm: +x rechts, +y unten) */
const DIRS: Record<CrewPreset, [number, number]> = { ausgeglichen: [0, -1], gefecht: [1, 0], sturm: [0, 1], frei: [-1, 0] };
/** ab dieser gesammelten Auslenkung (Maus-Pixel bzw. Stick-Anteil × 100) gilt eine Richtung */
const AIM_MIN = 34;

export class CrewWheel {
  readonly el: HTMLElement;
  open = false;
  private ax = 0;
  private ay = 0;
  private hot: CrewPreset | null = null;
  private readonly btns = new Map<CrewPreset, HTMLButtonElement>();
  /** Klick auf eine Voreinstellung */
  onPick: (o: CrewPreset) => void = () => {};

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'crew-wheel';
    this.el.hidden = true;
    // Abstand der Knöpfe von der Mitte (em der Knopfschrift): weit genug, dass die seitlichen Knöpfe die Nabe nicht überdecken
    const R = 6.5;
    this.el.innerHTML = `<div class="cwh-ring" role="menu" aria-label="Crew-Besetzung">${CREW_PRESETS.map((o) => {
      const [dx, dy] = DIRS[o.id];
      return `<button type="button" role="menuitem" data-order="${o.id}" title="${esc(o.desc)}" style="transform:translate(${dx * R}em,${dy * R}em)"><kbd></kbd>${esc(o.label)}</button>`;
    }).join('')}<div class="cwh-hub">Besetzung</div><div class="cwh-hint">Richtung wählen, G loslassen</div></div>`;
    for (const b of Array.from(this.el.querySelectorAll<HTMLButtonElement>('button[data-order]'))) {
      const id = b.dataset.order as CrewPreset;
      this.btns.set(id, b);
      b.addEventListener('click', (e) => { e.stopPropagation(); this.onPick(id); });
    }
    parent.appendChild(this.el);
  }

  show(preset: CrewPreset | null) {
    this.open = true;
    this.ax = 0; this.ay = 0; this.hot = null;
    CREW_PRESETS.forEach((o) => {
      const b = this.btns.get(o.id)!;
      b.classList.toggle('on', preset === o.id);
      b.classList.remove('hot');
      b.querySelector('kbd')!.textContent = '';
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

  /** Schließen; liefert die gewählte Voreinstellung (null = keine gewählt) */
  close(): CrewPreset | null {
    const o = this.hot;
    this.open = false;
    this.el.hidden = true;
    this.hot = null;
    return o;
  }
}

/** Voreinstellung zu einer Auslenkung (rein, getestet) */
export function pickDir(x: number, y: number): CrewPreset | null {
  if (Math.hypot(x, y) < AIM_MIN) return null;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'gefecht' : 'frei';
  return y < 0 ? 'ausgeglichen' : 'sturm';
}
