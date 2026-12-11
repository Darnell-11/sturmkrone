// Patch 4.9.7a – Seitenwahl (Stufe A des Einstiegs, ersetzt den VS-Face-Off): geteilte, rauchige Hell-Dunkel-Komposition – links die Marine
// im kühlen Mondlicht, rechts die Piraten im warmen Fackelschein; verwitterte Wappen und Flaggen-Silhouetten, Nebel, Funken und Staub,
// dazu Info-Karten in Obsidian und Altgold (Philosophie, Stärken, Start-Vorteile). Darüberfahren rückt eine Seite ins Licht, die andere
// tritt zurück. Reines DOM/SVG + eine 2D-Funkenfläche: keine 3D-Bühne, kein Shader-Programm (die 3D-Welt pausiert, solange die Wahl deckt).

import { FACTION_SIDES, type FactionSide } from '../data/creationFlow';
import { AaaMotes } from './aaaAtmos';
import { esc } from './dom';
import { audio } from '../audio/audio';

/** Verwitterung: leichtes Rauschen verschiebt die Linien (SVG-Filter, im Browser gerechnet) */
const WEATHER = (id: string) => `<filter id="${id}" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" xChannelSelector="R" yChannelSelector="G" result="d"/>
  <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" seed="3" result="m"/><feColorMatrix in="m" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1.6 -0.35" result="mask"/>
  <feComposite in="d" in2="mask" operator="in"/></filter>`;

/** Marine: Anker im Lorbeerkranz unter einer Krone (eigene Zeichnung, Linienkunst in Altsilber/Gold) */
const MARINE_CREST = `<svg class="sd-crest" viewBox="0 0 200 220" aria-hidden="true"><defs>${WEATHER('wm')}<linearGradient id="mg" gradientUnits="userSpaceOnUse" x1="0" y1="10" x2="0" y2="210"><stop offset="0" stop-color="#E4E8F0"/><stop offset="1" stop-color="#8E98A8"/></linearGradient></defs>
  <g fill="none" stroke="url(#mg)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" filter="url(#wm)">
    <path d="M100 18 L112 38 L130 26 L126 52 L74 52 L70 26 L88 38 Z"/><path d="M72 58 H128"/>
    <circle cx="100" cy="84" r="9"/><path d="M100 93 V186"/><path d="M74 108 H126"/>
    <path d="M52 150 C58 180 82 192 100 192 C118 192 142 180 148 150"/><path d="M52 150 l-10 8 M52 150 l12 4 M148 150 l10 8 M148 150 l-12 4"/>
    <path d="M40 120 C30 150 44 186 84 202 M160 120 C170 150 156 186 116 202" stroke-width="2.2"/>
    <path d="M38 132 l-10 -4 M36 148 l-11 0 M40 164 l-10 4 M48 178 l-8 7 M60 189 l-5 9 M162 132 l10 -4 M164 148 l11 0 M160 164 l10 4 M152 178 l8 7 M140 189 l5 9" stroke-width="2"/>
  </g></svg>`;

/** Piraten: Totenschädel über gekreuzten Säbeln, darüber eine zerbrochene Krone (eigene Zeichnung, Altgold) */
const PIRATE_CREST = `<svg class="sd-crest" viewBox="0 0 200 220" aria-hidden="true"><defs>${WEATHER('wp')}<linearGradient id="pg" gradientUnits="userSpaceOnUse" x1="0" y1="10" x2="0" y2="210"><stop offset="0" stop-color="#E9CC8E"/><stop offset="1" stop-color="#8C6D38"/></linearGradient></defs>
  <g fill="none" stroke="url(#pg)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" filter="url(#wp)">
    <path d="M66 40 L78 22 L90 36 L100 16 L108 30 M116 28 L122 36 L134 22 L134 46 L66 46 Z"/>
    <path d="M100 58 C76 58 62 76 62 98 C62 112 70 122 78 126 L80 142 H120 L122 126 C130 122 138 112 138 98 C138 76 124 58 100 58 Z"/>
    <path d="M84 96 a8 9 0 1 0 0.1 0 M116 96 a8 9 0 1 0 0.1 0"/><path d="M100 108 l-5 10 h10 z"/><path d="M88 142 V132 M96 142 V132 M104 142 V132 M112 142 V132"/>
    <path d="M38 196 L162 120 M162 196 L38 120" stroke-width="3.4"/><path d="M48 202 l-12 -10 M152 202 l12 -10 M44 186 l10 -14 M156 186 l-10 -14"/>
    <path d="M30 116 q-6 -2 -6 6 M170 116 q6 -2 6 6"/>
  </g></svg>`;

/** Flaggen-Silhouette mit Stange; `emblem` als Linienkreis bzw. Schädel-Andeutung */
const flagSvg = (kind: 'marine' | 'pirat') => `<svg class="sd-flag" viewBox="0 0 300 220" aria-hidden="true">
  <path d="M14 6 V214" stroke="#090b0e" stroke-width="5"/>
  <path class="cloth" d="M16 14 C70 4 120 30 180 18 C220 10 262 22 292 14 L286 112 C252 120 214 108 176 118 C120 132 70 106 16 118 Z" fill="${kind === 'marine' ? '#0e1622' : '#120a08'}" stroke="${kind === 'marine' ? 'rgba(160,180,210,0.25)' : 'rgba(194,155,87,0.28)'}"/>
  ${kind === 'marine'
    ? '<g class="cloth" fill="none" stroke="rgba(200,212,232,0.35)" stroke-width="2"><circle cx="150" cy="66" r="22"/><path d="M150 50 V84 M138 62 H162"/></g>'
    : '<g class="cloth" fill="none" stroke="rgba(226,196,138,0.4)" stroke-width="2"><path d="M150 46 c-12 0 -18 8 -18 18 c0 8 6 12 8 14 v6 h20 v-6 c2 -2 8 -6 8 -14 c0 -10 -6 -18 -18 -18 z"/><path d="M122 98 L178 70 M178 98 L122 70"/></g>'}
</svg>`;

const LOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="11" width="14" height="9" rx="1"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

export interface FactionSelectHost {
  /** Seite gewählt; liefert, ob es weitergeht (gesperrte Seiten: Meldung) */
  pick(side: FactionSide): { ok: boolean; message: string };
  /** nach der Schwarzblende: weiter zum Aussehen */
  chosen(): void;
  back(): void;
}

export class FactionSelect {
  readonly el: HTMLElement;
  private readonly msg: HTMLElement;
  private readonly motes: AaaMotes[] = [];
  private focus: FactionSide | null = null;
  private msgT = 0;
  private done = false;
  private readonly onKey = (e: KeyboardEvent) => {
    if (this.done) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); audio.play('uiBack'); this.host.back(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); this.focusSide('marine', true); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); this.focusSide('pirat', true); }
  };

  constructor(parent: HTMLElement, private readonly host: FactionSelectHost) {
    const el = document.createElement('div');
    el.className = 'aaa-side';
    const card = (id: FactionSide) => {
      const d = FACTION_SIDES[id];
      return `<button class="sd-card aaa-panel ${id}" type="button" data-side="${id}" aria-describedby="sd-${id}-phil">
        <p class="aaa-kicker">${esc(d.sub)}</p><h2 class="aaa-h">${esc(d.title)}</h2>
        <p class="aaa-sub" id="sd-${id}-phil">${esc(d.philosophy)}</p>
        <dl><div><dt>Stärken</dt><dd><ul>${d.strengths.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></dd></div>
        <div><dt>Zu Beginn</dt><dd><ul>${d.startPerks.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></dd></div></dl>
        <div class="sd-cta">${d.locked ? `<span class="sd-lock">${LOCK_SVG}${esc(d.lockText)}</span>` : `<span>${esc(d.cta)}</span><span aria-hidden="true">›</span>`}</div>
      </button>`;
    };
    el.innerHTML = `<div class="sd-half marine" data-half="marine"><div class="sd-light"></div><div class="sd-art">${flagSvg('marine')}${MARINE_CREST}</div><div class="sd-smoke"></div></div>
      <div class="sd-half pirat" data-half="pirat"><div class="sd-light"></div><div class="sd-art">${flagSvg('pirat')}${PIRATE_CREST}</div><div class="sd-smoke"></div></div>
      <div class="sd-seam" aria-hidden="true"></div>
      <div class="sd-top"><p class="aaa-kicker">Ein neues Abenteuer</p><h1 class="aaa-h">Wähle deine Seite</h1></div>
      ${card('marine')}${card('pirat')}
      <button class="aaa-btn ghost sd-back" type="button" data-back>‹ Zurück</button>
      <div class="sd-msg aaa-panel" role="status" aria-live="polite"></div>`;
    parent.appendChild(el);
    this.el = el;
    this.msg = el.querySelector('.sd-msg')!;
    // kühler Staub links, warme Funken rechts
    this.motes.push(new AaaMotes(el, { count: 34, rgb: [190, 205, 228], rise: 4, size: 1.3, band: [0, 0.48] }));
    this.motes.push(new AaaMotes(el, { count: 46, rgb: [255, 158, 76], rise: 16, size: 1.6, band: [0.52, 1] }));
    for (const m of this.motes) el.querySelector('.sd-seam')!.after(m.canvas);

    el.addEventListener('pointerover', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-side],[data-half]');
      if (t && (e as PointerEvent).pointerType !== 'touch') this.focusSide((t.dataset.side ?? t.dataset.half) as FactionSide, false);
    });
    el.addEventListener('focusin', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-side]');
      if (t) this.focusSide(t.dataset.side as FactionSide, false);
    });
    el.addEventListener('click', (e) => {
      if (this.done) return;
      if ((e.target as HTMLElement).closest('[data-back]')) { audio.play('uiBack'); this.host.back(); return; }
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-side]');
      if (t) this.choose(t.dataset.side as FactionSide);
    });
    addEventListener('keydown', this.onKey, true);
    requestAnimationFrame(() => this.focusSide('pirat', true));
  }

  private focusSide(side: FactionSide, moveFocus: boolean) {
    if (this.done) return;
    if (this.focus !== side) {
      this.focus = side;
      this.el.classList.toggle('focus-marine', side === 'marine');
      this.el.classList.toggle('focus-pirat', side === 'pirat');
      audio.play('ui', 0.3);
    }
    if (moveFocus) this.el.querySelector<HTMLElement>(`[data-side="${side}"]`)?.focus({ preventScroll: true });
  }

  private choose(side: FactionSide) {
    const r = this.host.pick(side);
    if (!r.ok) {
      audio.play('uiBack');
      this.msg.textContent = r.message;
      this.msg.classList.add('on');
      window.clearTimeout(this.msgT);
      this.msgT = window.setTimeout(() => this.msg.classList.remove('on'), 3600);
      return;
    }
    this.done = true;
    audio.play('cineDrop', 0.7);
    this.focusSide(side, false);
    this.el.classList.add('chosen');
    // Schwarzblende, dann weiter (der Aufrufer baut die Wahl hinter der Blende ab)
    const fade = document.createElement('div');
    fade.className = 'aaa-fade';
    this.el.parentElement?.appendChild(fade);
    void fade.offsetWidth;
    fade.classList.add('on');
    window.setTimeout(() => {
      this.host.chosen();
      fade.classList.remove('on');
      window.setTimeout(() => fade.remove(), 600);
    }, 560);
  }

  dispose() {
    removeEventListener('keydown', this.onKey, true);
    window.clearTimeout(this.msgT);
    for (const m of this.motes) m.dispose();
    this.motes.length = 0;
    this.el.remove();
  }
}
