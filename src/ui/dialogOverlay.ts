import { audio } from '../audio/audio';
import type { DialogView, LineCue } from '../story/dialog';
import type { ExpressionId } from '../data/characterRig';
import type { CharacterLook } from '../data/characterParts';
import { esc } from './dom';
import { glyph, type GlyphId } from './nautical/parts';
import { castPoster } from './nautical/cast';
import { lookPoster } from './nautical/people';

/** Zeichen pro Sekunde des Schreibmaschinen-Effekts */
const CPS = 48;

/** 6.0: was die Gesprächs-Bühne (world/talkStage.ts) vom Fenster erfährt: Zeile beginnt (Dauer des Textes), Text steht, Antworten liegen offen */
export interface DialogStageHooks {
  line(cue: LineCue, sec: number): void;
  hush(): void;
  /** `turn`: Gegenschuss auf den Kapitän; `mood`: Miene der Antwort unter dem Zeiger */
  answers(mood: ExpressionId | undefined, turn: boolean): void;
}
export interface DialogWho {
  /** Person des Gesprächs: Kennung und (falls bekannt) ihr Aussehen in der Welt */
  id: string;
  look?: CharacterLook | null;
  /** der Kapitän (eigene Zeilen in den Szenen der Geschichte) */
  self?: { name: string; title: string; look: CharacterLook | null };
  stage?: DialogStageHooks;
}

/** Sinnbild je Art der Antwort */
const CHOICE_ICON: Partial<Record<string, GlyphId>> = { quest: 'letter', accept: 'check', shop: 'coins', bye: 'arrow' };

/**
 * Gespräch am unteren Bildrand. 6.0: links das Bildnis der Person im Messingrahmen (aus ihrer echten Figur gezeichnet), rechts Name, Text mit
 * Schreibmaschinen-Effekt und nummerierte Antworten mit Sinnbild.
 * Weiter mit Klick, Leertaste, Eingabe oder E (überspringt zuerst das Tippen); Antworten mit Klick oder Ziffern; Esc beendet.
 */
export class DialogOverlay {
  private root: HTMLElement;
  private view: DialogView | null = null;
  private line = 0;
  private shown = 0;
  private timer = 0;
  private onChoose: (id: string) => void = () => {};
  private onClose: () => void = () => {};
  private who: DialogWho | null = null;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'dlgx';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="dlgx-shade"></div>
      <div class="dlgx-box" role="dialog" aria-live="polite">
        <div class="dlgx-face"><div class="them"></div><div class="me"></div></div>
        <div class="dlgx-main aaa-surface orn">
          <div class="dlgx-name"><b></b><span></span></div>
          <p class="dlgx-text"></p>
          <p class="dlgx-note" hidden></p>
          <div class="dlgx-choices"></div>
          <i class="dlgx-more">${glyph('arrow')}</i>
        </div>
      </div>`;
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
      if (b) { this.pick(b.dataset.id!); return; }
      this.advance();
    });
    // Zeiger oder Fokus auf einer Antwort: das Gesicht des Kapitäns zeigt schon, wie sie gemeint ist
    const peek = (e: Event) => {
      const b = (e.target as HTMLElement).closest?.<HTMLElement>('.dlgx-c');
      const c = b && this.view?.choices.find((x) => x.id === b.dataset.id);
      if (c?.mood) this.who?.stage?.answers(c.mood, false);
    };
    this.root.addEventListener('pointerover', peek);
    this.root.addEventListener('focusin', peek);
    addEventListener('keydown', (e) => this.onKey(e), true);
  }

  get isOpen() { return !this.root.hidden; }

  show(view: DialogView, onChoose: (id: string) => void, onClose: () => void, who: DialogWho | null = null) {
    if (who) {
      this.who = who;
      this.root.querySelector('.dlgx-face .them')!.innerHTML = who.look ? lookPoster(`npc:${who.id}`, who.look) : castPoster(who.id);
      this.root.querySelector('.dlgx-face .me')!.innerHTML = who.self?.look ? lookPoster('me', who.self.look) : '';
    }
    this.onChoose = onChoose;
    this.onClose = onClose;
    this.set(view);
    this.root.hidden = false;
    // laufende Hinweise des Spiels schweigen, solange gesprochen wird
    document.documentElement.classList.add('in-dialog');
    this.root.classList.remove('in');
    void this.root.offsetWidth;
    this.root.classList.add('in');
  }

  /** Neue Ansicht im offenen Fenster (nach einer Antwort) */
  set(view: DialogView) {
    this.view = view;
    this.line = 0;
    const q = (s: string) => this.root.querySelector<HTMLElement>(s)!;
    const note = q('.dlgx-note');
    note.hidden = !view.note;
    note.textContent = view.note ?? '';
    q('.dlgx-choices').innerHTML = '';
    this.startLine();
  }

  hide() {
    clearInterval(this.timer);
    document.documentElement.classList.remove('in-dialog');
    this.root.hidden = true;
    this.view = null;
  }

  /** Name, Titel und Bildnis dessen, der gerade spricht */
  private plate(self: boolean) {
    const me = self ? this.who?.self : null, v = this.view!;
    this.root.classList.toggle('self', !!me);
    this.root.querySelector('.dlgx-name b')!.textContent = me ? me.name : v.speaker;
    this.root.querySelector('.dlgx-name span')!.textContent = me ? me.title : v.title;
  }

  private text() { return this.view?.lines[this.line] ?? ''; }

  private startLine() {
    clearInterval(this.timer);
    this.shown = 0;
    const el = this.root.querySelector<HTMLElement>('.dlgx-text')!;
    el.textContent = '';
    this.root.classList.remove('done', 'last');
    this.root.querySelector('.dlgx-choices')!.innerHTML = '';
    const cue = this.view?.cues[this.line] ?? {};
    this.plate(!!cue.self);
    this.who?.stage?.line(cue, this.text().length / CPS);
    this.timer = window.setInterval(() => this.tick(), 1000 / CPS);
  }

  private tick() {
    const t = this.text();
    this.shown = Math.min(t.length, this.shown + 1);
    this.root.querySelector('.dlgx-text')!.textContent = t.slice(0, this.shown);
    // leises Tippen bei jedem dritten Buchstaben (nicht bei Leerzeichen)
    if (this.shown % 3 === 0 && t[this.shown - 1] !== ' ') audio.play('ui', 0.25);
    if (this.shown >= t.length) this.lineDone();
  }

  private lineDone() {
    clearInterval(this.timer);
    this.root.classList.add('done');
    const v = this.view!, st = this.who?.stage;
    st?.hush();
    if (this.line < v.lines.length - 1) return;
    this.root.classList.add('last');
    // Gegenschuss nur, wenn der Kapitän wirklich etwas zu entscheiden hat (Antworten der Geschichte), nicht für die Hauptauswahl
    if (v.story && v.choices.some((c) => c.id.startsWith('s:'))) st?.answers('gespraech', true);
    this.root.querySelector('.dlgx-choices')!.innerHTML = v.choices
      .map((c, i) => `<button class="dlgx-c ${c.kind}" data-id="${esc(c.id)}"><kbd>${i + 1}</kbd><span>${esc(c.label)}</span>${CHOICE_ICON[c.kind] ? glyph(CHOICE_ICON[c.kind]!) : ''}</button>`).join('');
  }

  /** Klick oder Taste: zuerst Text sofort ganz zeigen, dann nächste Zeile */
  private advance() {
    const v = this.view;
    if (!v) return;
    if (this.shown < this.text().length) { this.shown = this.text().length; this.root.querySelector('.dlgx-text')!.textContent = this.text(); this.lineDone(); return; }
    if (this.line < v.lines.length - 1) { this.line++; this.startLine(); }
  }

  private pick(id: string) {
    if (!this.view) return;
    audio.play('ui');
    this.onChoose(id);
  }

  private onKey(e: KeyboardEvent) {
    if (!this.isOpen || !this.view) return;
    if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); this.onClose(); return; }
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') {
      e.preventDefault(); e.stopPropagation();
      if (e.repeat) return;
      // Einzige Antwort: Enter/Leertaste wählt sie, sonst nur weiterblättern
      this.advance();
      return;
    }
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (m && this.root.classList.contains('last')) {
      const c = this.view.choices[+m[1] - 1];
      if (c) { e.preventDefault(); e.stopPropagation(); this.pick(c.id); }
    }
  }
}
