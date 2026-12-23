// Etappe 5.0a · Befehlsrad der Crew: G auf See gedrückt halten (≥ 0,3 s) öffnet es, die Maus- bzw. Stickrichtung wählt eine Voreinstellung,
// Loslassen gibt sie (mit Kapitäns-Pfiff). Kurz tippen bleibt „Segel flicken“. 5.0a-2: vier Besetzungs-Voreinstellungen statt Befehlen – oben
// Ausgeglichen, rechts Gefecht, unten Sturm / Notfall, links Alle frei. Eine vorab angelegte Schicht; je Bild nur Klassen.
// 5.0b: Flotten-Ring auf den vier Schrägen (nur mit Begleitschiffen auf See): links oben „Fokus auf mein Ziel“, rechts oben „Formation“ (Keil →
// Flanke → Nachhut), rechts unten „Eskorte / Defensiv“, links unten „Abstand / Rückzug“ – keine neue Taste, kein Konflikt mit 1 – 9 oder F1 – F5.

import { CREW_PRESETS, type CrewPreset } from '../crew/crewStations';
import { FORMATIONS } from '../fleet/fleetData';
import type { FleetFormation, FleetStance } from '../fleet/fleetTypes';
import { esc } from './dom';

/** Richtung je Voreinstellung (Bildschirm: +x rechts, +y unten) */
const DIRS: Record<CrewPreset, [number, number]> = { ausgeglichen: [0, -1], gefecht: [1, 0], sturm: [0, 1], frei: [-1, 0] };
/** ab dieser gesammelten Auslenkung (Maus-Pixel bzw. Stick-Anteil × 100) gilt eine Richtung */
const AIM_MIN = 34;

/** 5.0b: Befehle des Flotten-Rings */
export type FleetWheelOrder = 'fokus' | 'formation' | 'eskorte' | 'rueckzug';
export const FLEET_WHEEL: readonly { id: FleetWheelOrder; label: string; dir: [number, number] }[] = [
  { id: 'fokus', label: 'Fokus auf mein Ziel', dir: [-1, -1] },
  { id: 'formation', label: 'Formation', dir: [1, -1] },
  { id: 'eskorte', label: 'Eskorte / Defensiv', dir: [1, 1] },
  { id: 'rueckzug', label: 'Abstand / Rückzug', dir: [-1, 1] },
];
export type WheelPick = CrewPreset | `f:${FleetWheelOrder}`;
/** Zustand der Flotte für den Ring (null = keine Begleiter auf See: nur die Crew-Besetzung) */
export interface FleetWheelState { formation: FleetFormation; stance: FleetStance }

export class CrewWheel {
  readonly el: HTMLElement;
  open = false;
  private ax = 0;
  private ay = 0;
  private hot: WheelPick | null = null;
  private fleet: FleetWheelState | null = null;
  private readonly btns = new Map<WheelPick, HTMLButtonElement>();
  /** Klick auf eine Voreinstellung bzw. einen Flottenbefehl */
  onPick: (o: WheelPick) => void = () => {};

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'crew-wheel';
    this.el.hidden = true;
    // Abstand der Knöpfe von der Mitte (em der Knopfschrift): weit genug, dass die seitlichen Knöpfe die Nabe nicht überdecken
    const R = 6.5;
    this.el.innerHTML = `<div class="cwh-ring" role="menu" aria-label="Crew-Besetzung">${CREW_PRESETS.map((o) => {
      const [dx, dy] = DIRS[o.id];
      return `<button type="button" role="menuitem" data-order="${o.id}" data-tip="${esc(o.desc)}" style="transform:translate(${dx * R}em,${dy * R}em)"><kbd></kbd>${esc(o.label)}</button>`;
    }).join('')}${FLEET_WHEEL.map((o) => {
      const [dx, dy] = o.dir, F = 6.9;
      return `<button type="button" role="menuitem" class="cwh-fleet" data-order="f:${o.id}" style="transform:translate(${dx * F}em,${dy * F}em)"><i class="cwh-flag k-${o.id}" aria-hidden="true"></i><span>${esc(o.label)}</span><small></small></button>`;
    }).join('')}<div class="cwh-hub">Besetzung</div><div class="cwh-hint">Richtung wählen, G loslassen</div></div>`;
    for (const b of Array.from(this.el.querySelectorAll<HTMLButtonElement>('button[data-order]'))) {
      const id = b.dataset.order as WheelPick;
      this.btns.set(id, b);
      b.addEventListener('click', (e) => { e.stopPropagation(); this.onPick(id); });
    }
    parent.appendChild(this.el);
  }

  show(preset: CrewPreset | null, fleet: FleetWheelState | null = null) {
    this.open = true;
    this.ax = 0; this.ay = 0; this.hot = null;
    this.fleet = fleet;
    CREW_PRESETS.forEach((o) => {
      const b = this.btns.get(o.id)!;
      b.classList.toggle('on', preset === o.id);
      b.classList.remove('hot');
      b.querySelector('kbd')!.textContent = '';
    });
    this.el.classList.toggle('fleet', !!fleet);
    for (const o of FLEET_WHEEL) {
      const b = this.btns.get(`f:${o.id}`)!;
      b.hidden = !fleet;
      b.classList.remove('hot');
      b.classList.toggle('on', !!fleet && o.id !== 'formation' && fleet.stance === o.id);
      const sm = b.querySelector('small')!;
      sm.textContent = fleet && o.id === 'formation' ? `${FORMATIONS.find((x) => x.id === fleet.formation)?.label ?? ''} → ${FORMATIONS.find((x) => x.id === nextFormation(fleet.formation))?.label ?? ''}` : '';
    }
    this.el.querySelector('.cwh-hub')!.textContent = fleet ? 'Besetzung · Flotte' : 'Besetzung';
    this.el.hidden = false;
  }

  /** Auslenkung sammeln (Maus-Delta in Pixeln, Stick als Anteil) und den Befehl in dieser Richtung hervorheben */
  aim(dx: number, dy: number) {
    if (!this.open) return;
    this.ax = Math.max(-120, Math.min(120, this.ax + dx));
    this.ay = Math.max(-120, Math.min(120, this.ay + dy));
    const next = pickWheel(this.ax, this.ay, !!this.fleet);
    if (next === this.hot) return;
    if (this.hot) this.btns.get(this.hot)?.classList.remove('hot');
    this.hot = next;
    if (next) this.btns.get(next)?.classList.add('hot');
  }

  /** Schließen; liefert die gewählte Voreinstellung (null = keine gewählt) */
  close(): WheelPick | null {
    const o = this.hot;
    this.open = false;
    this.el.hidden = true;
    this.hot = null;
    return o;
  }
}

/** Nächste Formation im Ring: Keil → Flanke → Nachhut → Keil */
export function nextFormation(f: FleetFormation): FleetFormation {
  const i = FORMATIONS.findIndex((x) => x.id === f);
  return FORMATIONS[(i + 1) % FORMATIONS.length].id;
}

/** Wahl zu einer Auslenkung mit Flotten-Ring: Schrägen (mehr als 22,5° neben einer Achse) gehören der Flotte (rein, getestet) */
export function pickWheel(x: number, y: number, fleet: boolean): WheelPick | null {
  if (Math.hypot(x, y) < AIM_MIN) return null;
  if (fleet) {
    const ax = Math.abs(x), ay = Math.abs(y);
    if (Math.min(ax, ay) > 0.4142 * Math.max(ax, ay)) {
      const o = FLEET_WHEEL.find((w) => Math.sign(w.dir[0]) === Math.sign(x) && Math.sign(w.dir[1]) === Math.sign(y));
      if (o) return `f:${o.id}`;
    }
  }
  return pickDir(x, y);
}

/** Voreinstellung zu einer Auslenkung (rein, getestet) */
export function pickDir(x: number, y: number): CrewPreset | null {
  if (Math.hypot(x, y) < AIM_MIN) return null;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'gefecht' : 'frei';
  return y < 0 ? 'ausgeglichen' : 'sturm';
}
