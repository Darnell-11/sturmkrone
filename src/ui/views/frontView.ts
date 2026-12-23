// Update 6.0 · Fenster vor dem Spiel: Mitwirkende als Musterrolle auf Pergament, Platzwahl beim Import, Tasten-Erfassung. Reine Ansichten.
import type { SlotInfo } from '../../core/save/saveManager';
import type { SaveData } from '../../core/save/types';
import { CREDIT_SECTIONS, CREDITS_INTRO } from '../../data/credits';
import { FACTION_LABELS } from '../../data/ranks';
import { esc } from '../dom';
import { btn, glyph, kicker, seal, sheet, windowBody, type GlyphId } from '../nautical/parts';

/** Musterrolle: jede Abteilung mit Überschrift, darunter Werk und Urheber in zwei Spalten; unten das Siegel */
export const creditsView = (): string => windowBody({
  kicker: 'Sturmkrone', title: 'Mitwirkende', sub: CREDITS_INTRO, bodyCls: 'fr-roll',
  body: sheet(`${CREDIT_SECTIONS.map((c) => `<section><h3>${esc(c.title)}</h3><ul>${c.lines.map((l) => `<li><b>${esc(l.what)}</b><span>${esc(l.who)}</span></li>`).join('')}</ul></section>`).join('')}<footer>${seal('crown', { size: 'lg' })}</footer>`, 'fr-sheet'),
  foot: btn('Zurück', 'back', { tone: 'gilt', focus: true }),
});

/** Import: der mitgebrachte Spielstand als Brief, darunter die Plätze */
export function importView(data: SaveData, slots: readonly SlotInfo[]): string {
  const p = data.player;
  const row = (s: SlotInfo) => {
    const d = s.data, icon: GlyphId = d ? 'person' : s.error ? 'cross' : 'anchor';
    return `<button class="nt-card fr-slot" data-a="to" data-id="${s.slot}">${glyph(icon)}<span><b>Platz ${s.slot}</b><small>${d ? `${esc(d.player.name)}, Stufe ${d.player.level}` : s.error ? 'Unlesbarer Spielstand' : 'Frei'}</small></span>${d || s.error ? '<em>Wird überschrieben</em>' : ''}</button>`;
  };
  return windowBody({
    kicker: 'Spielstand übernehmen', title: 'Import', bodyCls: 'fr-import',
    body: `${sheet(`${seal('letter')}<div>${kicker(FACTION_LABELS[p.faction])}<h3>${esc(p.name)}</h3><p>Stufe ${p.level}</p></div>`, 'fr-letter')}
      <p class="v-lead">In welchen Platz soll der Spielstand?</p><div class="fr-slots">${slots.map(row).join('')}</div>`,
    foot: btn('Abbrechen', 'back', { tone: 'ghost' }),
  });
}

/** Tasten-Erfassung: kleine Messingtafel mit wartender Taste */
export const captureView = (label: string): string =>
  `<div class="fr-capture nt-window" role="dialog" aria-label="Taste neu belegen">${kicker('Taste neu belegen')}<b class="nt-title">${esc(label)}</b><kbd class="fr-key">?</kbd><p>Drück eine Taste oder Maustaste.</p><small>Esc bricht ab</small></div>`;
