// Patch 4.9.7a – Oberfläche der Charakterwahl in der Krypta: links eine schmale, durchscheinende Liste der Spielstände (Name, Stufe, Lager,
// Klasse/Ausrüstung) mit „Neuer Charakter“, rechts unten die Info-Tafel mit dem goldenen „Welt betreten“ (startet den Welt-Ladebildschirm).
// Darüber Mondlicht-Schacht, Vignette und Staub (CSS/2D, kein Shader). Ziehen in der Bildmitte dreht die Figur. Wechsel des Platzes: kurzes
// Abdunkeln, in dem die Figur umgezogen wird (kein Flackern, kein halbfertiges Modell).

import { AaaMotes } from './aaaAtmos';
import { esc } from './dom';
import { audio } from '../audio/audio';
import { glyph, type GlyphId } from './nautical/parts';
import { sign } from './nautical/signs';

export interface CharSlotView {
  slot: number;
  kind: 'char' | 'free' | 'bad';
  name: string;
  level: number;
  faction: string;
  /** Klasse bzw. Spezialisierung */
  cls: string;
  /** auffälligste Ausrüstung (Waffe, Rüstung) */
  gear: string;
  rank: string;
  playTime: string;
  saved: string;
  /** 6.0: Zeichen der Klasse im Siegel und Lager-Farbe */
  crest?: string;
  navy?: boolean;
  error?: string;
}

/** 6.0: Klassen-Siegel der Figur (Wachs in Lager-Farbe) */
const seal = (v: CharSlotView, big = false): string => `<span class="nt-seal ch-seal${big ? ' lg big' : ''}" style="--wax:${v.navy ? '#27518f' : '#9b2520'}" aria-hidden="true">${v.crest ? sign(v.crest) : glyph('crown')}</span>`;
const fact = (g: GlyphId, k: string, val: string): string => `<li>${glyph(g)}<span><small>${k}</small>${esc(val)}</span></li>`;

export interface CharacterSelectHost {
  /** Platz anzeigen (Figur umziehen); erfüllt, wenn die Figur steht */
  select(slot: number): Promise<void>;
  enter(slot: number): void;
  create(slot: number): void;
  back(): void;
  exportSlot(slot: number): void;
  deleteSlot(slot: number): void;
  importFile(): void;
  legacy(): void;
  rotate(dx: number, dy: number): void;
  zoom(d: number): void;
}

export class CharacterSelect {
  readonly el: HTMLElement;
  private readonly rows: HTMLElement;
  private readonly info: HTMLElement;
  private readonly dim: HTMLElement;
  private readonly note: HTMLElement;
  private readonly motes: AaaMotes;
  private slots: CharSlotView[] = [];
  private sel = -1;
  private busy = false;
  private hoverAt = 0;
  private drag: { id: number; x: number; y: number } | null = null;
  private readonly onKey = (e: KeyboardEvent) => {
    if (this.el.hidden || e.target instanceof HTMLInputElement) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); audio.play('uiBack'); this.host.back(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = this.slots.length;
      if (!n) return;
      const i = Math.max(0, this.slots.findIndex((s) => s.slot === this.sel));
      void this.pick(this.slots[(i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n].slot, true);
    } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); this.primary(); }
  };

  constructor(parent: HTMLElement, private readonly host: CharacterSelectHost) {
    const el = document.createElement('div');
    el.className = 'aaa-chars';
    el.innerHTML = `<div class="ch-shaft" aria-hidden="true"><i></i></div><div class="ch-vig" aria-hidden="true"></div>
      <div class="ch-drag" aria-hidden="true"></div>
      <button class="aaa-btn ghost ch-back" type="button" data-c="back">${glyph('undo')}Hauptmenü</button>
      <aside class="ch-list nt-window" aria-label="Charaktere">
        <header><p class="aaa-kicker">Krypta von Ankerglück</p><h2 class="aaa-h">Charaktere</h2><p class="ch-count"></p></header>
        <div class="ch-rows" role="listbox" aria-label="Spielstände"></div>
        <div class="ch-tools">
          <button class="nt-btn ghost sm" type="button" data-c="import">Importieren</button>
          <button class="nt-btn ghost sm" type="button" data-c="export">Exportieren</button>
          <button class="nt-btn ghost sm" type="button" data-c="delete">Löschen</button>
        </div>
        <div class="ch-note" hidden></div>
      </aside>
      <section class="ch-info" aria-live="polite"></section>
      <p class="ch-hint">Ziehen dreht die Figur · ↑ ↓ wählt · Enter betritt die Welt</p>
      <div class="ch-dim" aria-hidden="true"></div>`;
    parent.appendChild(el);
    this.el = el;
    this.rows = el.querySelector('.ch-rows')!;
    this.info = el.querySelector('.ch-info')!;
    this.dim = el.querySelector('.ch-dim')!;
    this.note = el.querySelector('.ch-note')!;
    this.motes = new AaaMotes(el, { count: 54, rgb: [214, 214, 222], rise: 3.5, size: 1.4, band: [0.3, 0.75] });
    el.querySelector('.ch-vig')!.after(this.motes.canvas);

    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-c],[data-slot]');
      if (!b || this.busy) return;
      if (b.dataset.slot) { void this.pick(+b.dataset.slot, true); return; }
      const c = b.dataset.c!;
      audio.play(c === 'back' ? 'uiBack' : 'ui');
      const s = this.sel;
      if (c === 'back') this.host.back();
      else if (c === 'enter') this.host.enter(s);
      else if (c === 'create') this.host.create(s);
      else if (c === 'export') this.host.exportSlot(s);
      else if (c === 'delete') this.host.deleteSlot(s);
      else if (c === 'import') this.host.importFile();
      else if (c === 'legacy') this.host.legacy();
    });
    el.addEventListener('dblclick', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-slot]');
      if (b && !this.busy && +b.dataset.slot! === this.sel) this.primary();
    });
    el.addEventListener('pointerover', (e) => {
      const it = (e.target as HTMLElement).closest('.ch-row, .aaa-btn, .aaa-link');
      if (!it || (e as PointerEvent).pointerType === 'touch' || it.contains((e as PointerEvent).relatedTarget as Node | null)) return;
      const now = performance.now();
      if (now - this.hoverAt < 70) return;
      this.hoverAt = now;
      audio.play('ui', 0.26);
    });
    // Ziehen in der Bildmitte dreht die Figur, Mausrad zoomt sanft
    const drag = el.querySelector<HTMLElement>('.ch-drag')!;
    drag.addEventListener('pointerdown', (e) => { this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; drag.setPointerCapture(e.pointerId); });
    drag.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.host.rotate(e.clientX - d.x, (e.clientY - d.y) * 0.4);
      d.x = e.clientX; d.y = e.clientY;
    });
    const up = (e: PointerEvent) => { if (this.drag?.id === e.pointerId) this.drag = null; };
    drag.addEventListener('pointerup', up);
    drag.addEventListener('pointercancel', up);
    drag.addEventListener('wheel', (e) => { e.preventDefault(); this.host.zoom(Math.sign(e.deltaY) * 0.06); }, { passive: false });
    addEventListener('keydown', this.onKey, true);
  }

  /** Liste setzen; `sel` = anzuwählender Platz; `note` = Hinweis (z. B. alter 1.0-Spielstand) mit optionalem Knopf */
  setSlots(slots: CharSlotView[], sel: number, note: { text: string; action?: string } | null = null) {
    this.slots = slots;
    this.rows.innerHTML = slots.map((s) => this.rowHtml(s)).join('');
    const has = slots.some((s) => s.kind === 'char');
    this.el.querySelector<HTMLElement>('.ch-count')!.textContent = `${slots.filter((s) => s.kind === 'char').length} von ${slots.length} Plätzen belegt`;
    this.el.querySelector<HTMLElement>('.ch-tools [data-c="export"]')!.hidden = !has;
    this.el.querySelector<HTMLElement>('.ch-tools [data-c="delete"]')!.hidden = !slots.some((s) => s.kind !== 'free');
    this.note.hidden = !note;
    this.note.innerHTML = note ? `${esc(note.text)}${note.action ? `<br><button class="nt-btn gilt sm" type="button" data-c="legacy">${esc(note.action)}</button>` : ''}` : '';
    this.sel = -1;
    void this.pick(sel, false);
  }

  private rowHtml(s: CharSlotView): string {
    if (s.kind === 'free') return `<button class="ch-row new" type="button" role="option" data-slot="${s.slot}"><span class="plus" aria-hidden="true"></span><span class="ch-who"><b>Neuer Charakter</b><small>Freier Platz ${s.slot}</small></span></button>`;
    if (s.kind === 'bad') return `<button class="ch-row bad" type="button" role="option" data-slot="${s.slot}"><span class="nt-seal ch-seal" style="--wax:#5a5350" aria-hidden="true">${glyph('cross')}</span><span class="ch-who"><b>Unlesbarer Spielstand</b><small>Platz ${s.slot}${s.error ? ` · ${esc(s.error)}` : ''}</small></span></button>`;
    return `<button class="ch-row" type="button" role="option" data-slot="${s.slot}">${seal(s)}<span class="ch-who"><b>${esc(s.name)}</b><small>${esc(s.cls)}</small></span><span class="lv"><small>Stufe</small>${s.level}</span></button>`;
  }

  get selected(): number { return this.sel; }

  /** Platz wählen: kurz abdunkeln, Figur umziehen lassen, wieder aufhellen (nie ein halbfertiges Modell im Bild) */
  async pick(slot: number, sound: boolean) {
    const v = this.slots.find((s) => s.slot === slot) ?? this.slots[0];
    if (!v || (v.slot === this.sel && !this.busy)) return;
    if (sound) audio.play('ui', 0.6);
    const first = this.sel < 0;
    this.sel = v.slot;
    for (const r of this.rows.querySelectorAll<HTMLElement>('.ch-row')) {
      const on = +r.dataset.slot! === v.slot;
      r.classList.toggle('sel', on);
      r.setAttribute('aria-selected', String(on));
      if (on && sound) r.focus({ preventScroll: true });
    }
    this.paintInfo(v);
    this.busy = true;
    if (!first) { this.dim.classList.add('on'); await new Promise((r) => setTimeout(r, 170)); }
    try { await this.host.select(v.slot); } catch (e) { console.warn(e); }
    // zwei gezeichnete Bilder abwarten, damit Kleidung und Haar sicher stehen
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    this.dim.classList.remove('on');
    this.busy = false;
    if (first) requestAnimationFrame(() => this.el.querySelector<HTMLElement>(v.kind === 'free' ? '[data-c="create"]' : '[data-c="enter"]')?.focus({ preventScroll: true }));
  }

  /** 6.0: Kapitänsbrief – Pergament mit Klassen-Siegel, darunter die goldene Hauptaktion */
  private paintInfo(v: CharSlotView) {
    if (v.kind === 'free') {
      this.info.innerHTML = `<div class="nt-sheet ch-letter"><p class="nt-kicker">Freier Platz ${v.slot}</p><h2 class="ch-name">Ein unbeschriebenes Blatt</h2>
        <p>Wähle deine Seite, forme dein Aussehen und deine Klasse – dann beginnt die Gewitternacht vor Ankerglück.</p></div>
        <button class="aaa-btn gold" type="button" data-c="create">Charakter erschaffen</button>`;
      return;
    }
    if (v.kind === 'bad') {
      this.info.innerHTML = `<div class="nt-sheet ch-letter"><p class="nt-kicker">Platz ${v.slot}</p><h2 class="ch-name">Unlesbar</h2><p>${esc(v.error ?? '')}</p></div>
        <button class="aaa-btn danger" type="button" data-c="delete">Platz leeren</button>`;
      return;
    }
    this.info.innerHTML = `<div class="nt-sheet ch-letter">${seal(v, true)}<p class="nt-kicker">${esc(v.faction)}</p><h2 class="ch-name">${esc(v.name)}</h2><p class="ch-rank">${esc(v.rank)}</p>
      <ul class="ch-facts">${fact('star', 'Stufe', String(v.level))}${fact('swords', 'Klasse', v.cls)}${v.gear ? fact('shield', 'Ausrüstung', v.gear) : ''}${fact('hourglass', 'Spielzeit', v.playTime)}${fact('book', 'Zuletzt gespeichert', v.saved)}</ul>
      ${v.error ? `<p class="ch-warn">${esc(v.error)}</p>` : ''}</div>
      <button class="aaa-btn gold" type="button" data-c="enter">Welt betreten</button>`;
  }

  private primary() {
    const v = this.slots.find((s) => s.slot === this.sel);
    if (!v || this.busy) return;
    audio.play('ui');
    if (v.kind === 'char') this.host.enter(v.slot);
    else if (v.kind === 'free') this.host.create(v.slot);
  }

  /** verbergen, solange eine Rückfrage (Löschen, Import) als Menükarte darüber liegt */
  set hidden(on: boolean) { this.el.hidden = on; }
  get hidden(): boolean { return this.el.hidden === true; }

  dispose() {
    removeEventListener('keydown', this.onKey, true);
    this.motes.dispose();
    this.el.remove();
  }
}
