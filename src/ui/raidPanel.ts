import type { RaidView } from '../raid/raidDirector';
import { esc } from './dom';
import { gaugeHtml } from './components';
import { glyph } from './nautical/parts';

const PHASE_LABEL: Record<RaidView['phase'], string> = { briefing: 'Vorbereitung', sea: 'Phase 1 · Seeblockade', assault: 'Phase 2 · Sturm durch das Tor', victory: 'Sieg!', retreat: 'Rückzug' };

/** Rufname für die schmale Tafel: Titel weglassen, erster Name */
const shortName = (n: string): string => n.replace(/^(Doktor|Meister|Kapitän) /, '').split(' ')[0];

/** Erledigtes in EINER Zeile statt durchgestrichener Listen: gefallene Stellungen, eroberte Viertel, erfüllte Ziele (leer = noch nichts) */
export function doneLine(v: Pick<RaidView, 'structures' | 'districts' | 'objectives'>): string {
  const n = (k: number, one: string, many: string) => (k === 1 ? one : `${k} ${many}`), out: string[] = [];
  const s = v.structures.filter((x) => x.state === 'BREACHED'), d = v.districts.filter((x) => x.state === 'erobert'), o = v.objectives.filter((x) => x.done);
  if (s.length) out.push(`${n(s.length, s[0].label, 'Stellungen')} gefallen`);
  if (d.length) out.push(`${n(d.length, d[0].label, 'Viertel')} erobert`);
  if (o.length && !d.length && !s.length) out.push(`${n(o.length, '1 Ziel', 'Ziele')} erfüllt`);
  return out.join(' · ');
}

/**
 * Anzeige der Belagerung links am Bildrand: Titel und Phase, die Ziele der gewählten Route, Lebenspunkte der Mauern (Route A), Viertel (Route B) und
 * ein Hinweis, was jetzt zu tun ist. Zeichnet nur bei Änderung neu und fasst keine Spielzustände an: sie liest die Anzeige-Daten (`RaidView`).
 */
export class RaidPanel {
  readonly el: HTMLElement;
  private last = '';

  constructor(parent: HTMLElement) {
    this.el = document.createElement('aside');
    this.el.className = 'hud-raid panel';
    this.el.hidden = true;
    parent.appendChild(this.el);
  }

  update(v: RaidView | null) {
    if (!v) { this.el.hidden = true; this.last = ''; return; }
    // Mit der Landungstruppe in der Tafel zählt nur das Viertel, um das gerade gekämpft wird (wie viele stehen, sagt das Ziel): sonst reicht sie unter den Chat
    // … und im Endkampf stehen Ziel und Viertel schon in der Boss-Leiste und rechts oben: dann gehört der Platz der Truppe
    const duel = !!v.boss && v.party.length > 0, act = v.districts.filter((d) => d.state === 'aktiv'), open = v.districts.filter((d) => d.state !== 'erobert'), dist = duel ? [] : !v.party.length ? open : act.length ? act : open.slice(0, 1), done = doneLine(v), up = v.structures.filter((s) => s.state !== 'BREACHED');
    const html = `
      <h3 class="fell">${esc(v.title)}</h3>
      <p class="rp-phase">${esc(v.phaseLabel ?? (v.boss ? 'Phase 3 · Endboss' : v.phase === 'assault' && v.route === 'B' ? 'Phase 2 · Sturm durch die Viertel' : PHASE_LABEL[v.phase]))}${v.participants > 1 ? ` · ${v.participants} Spieler` : ''}</p>
      <p class="rp-hint">${esc(v.hint)}</p>
      ${v.bombard ? `<div class="rp-bomb${v.bombard.busy ? ' busy' : v.bombard.cd ? '' : ' ready'}"><kbd>F1</kbd>${glyph('cannon')}<span>${v.bombard.busy ? 'Salve unterwegs' : v.bombard.cd ? `Bombardement in ${v.bombard.cd} s` : 'Bombardement bereit'}</span></div>` : ''}
      <ul class="rp-obj">${v.objectives.filter((o) => !duel && !o.done).map((o) => `<li><span>◇</span> ${esc(o.label)}${o.required > 1 ? ` <b>${o.progress}/${o.required}</b>` : ''}</li>`).join('')}</ul>
      ${up.length ? `<div class="rp-struct">${up.map((s) => `<div class="rp-row ${s.state.toLowerCase()}"><span>${esc(s.label)}</span>${gaugeHtml(s.frac)}</div>`).join('')}</div>` : ''}
      ${dist.length ? `<ol class="rp-dist">${dist.map((d) => `<li class="${d.state}">${esc(d.label)}${d.state === 'aktiv' ? ` <b>${d.fallen}/${d.total}</b>` : ''}</li>`).join('')}</ol>` : ''}
      ${done ? `<p class="rp-done"><span>✓</span> ${esc(done)}</p>` : ''}
      ${v.boss ? `<div class="rp-boss"><b>☠ ${esc(v.boss.name)}</b> · Phase ${v.boss.phase}/3${v.boss.threat.length ? `<div class="rp-threat">Bedrohung: ${v.boss.threat.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}</div>` : ''}
      ${v.captains.length ? `<ul class="rp-cap">${v.captains.map((c) => `<li><span>⚔ ${esc(c.name)}</span> <i>${esc(c.aura)}</i>${gaugeHtml(c.frac)}</li>`).join('')}</ul>` : ''}
      ${v.party.length ? `<ul class="rp-party">${v.party.map((u) => `<li class="r-${u.rarity} s-${u.state}"><span>${esc(shortName(u.name))}</span><i>${u.state === 'kniet' ? 'am Boden' : u.state === 'fort' ? 'an Bord' : esc(u.role.replace('Enter-', ''))}</i>${gaugeHtml(u.hpK)}</li>`).join('')}</ul>` : ''}`;
    if (html === this.last) return;
    this.last = html;
    this.el.innerHTML = html;
    this.el.hidden = false;
  }
}
