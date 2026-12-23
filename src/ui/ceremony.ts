// Update 6.0 · Zeremonie der Kaperbriefe: versiegelte Personalakten werden auf den dunklen Eichentisch ausgeteilt, der Lichtschein unter jeder Akte
// steigt durch die Seltenheiten (Bronze → Saphir → Amethyst → Königsgold → Karmesin-Sturmfeuer), manche Siegel halten eine Stufe tiefer inne und
// brechen dann mit Donner durch. Legendär und Mythisch schlagen das große Helden-Dossier auf. Nur CSS und Zeitgeber, kein WebGL.
// `Menus` hängt das HTML ans Tavernen-Fenster und ruft `startSealReveal`; „Überspringen“ läuft über `skipSealReveal`.

import { breakthrough, type PullResult } from '../crew/crewRules';
import { CREW_RARITIES, OFFICER_SKILLS, RARITY_INFO, ROLE_INFO, rarityRank } from '../crew/crewData';
import { officerSkills } from '../crew/crewRules';
import { officerDef } from '../crew/crewOfficers';
import { sealCrack } from '../crew/crewSound';
import { brassFanfare, drumRoll } from '../fleet/fleetSound';
import { esc } from './dom';
import { btn, compassRose, crestSvg, seal } from './nautical/parts';
import { officerBio } from './nautical/officerBios';
import { nauticalSound } from './nautical/sounds';
import { posterHtml } from './nautical/people';

const BIG = rarityRank('legendaer');

function newsOf(p: PullResult): string {
  if (p.coins > 0) return `★5 bereits erreicht: +${p.coins} Kaper-Münzen${p.chest ? ' und eine Meister-Schmucktruhe' : ''}`;
  return p.dup ? `Stern-Aufstieg auf ${p.stars} von 5 Sternen` : 'Neu in deiner Mannschaft';
}
function wishOf(p: PullResult): string {
  if (p.wish === 'won') return '<em class="ce-wish">Wunsch erfüllt</em>';
  if (p.wish === 'focus') return '<em class="ce-wish">Fokus garantiert – Wunsch erfüllt</em>';
  if (p.wish === 'lost') return '<em class="ce-wish lost">50/50 verloren – nächster Mythischer: Fokus garantiert!</em>';
  return '';
}

/** Großes Helden-Dossier: links das Porträt im Licht der Seltenheit, rechts die Akte auf Pergament */
function dossierHtml(p: PullResult): string {
  const d = officerDef(p.def)!, ri = RARITY_INFO[p.rarity];
  const skills = officerSkills(d).map((id) => OFFICER_SKILLS[id]).filter(Boolean);
  const from = p.dup && p.coins <= 0 ? p.stars - 1 : p.stars;
  const st = [0, 1, 2, 3, 4].map((i) => `<i class="${i < from ? 'on' : i < p.stars ? 'on new' : ''}">★</i>`).join('');
  return `<div class="ce-dossier r-${p.rarity}" style="--rc:${ri.wax};--rg:${ri.glow}" hidden role="dialog" aria-label="${esc(d.name)}">
    <span class="ce-rays" aria-hidden="true"></span>${p.rarity === 'mythisch' ? '<span class="ce-storm" aria-hidden="true"></span>' : ''}
    <div class="ce-book">
      ${posterHtml(d, 'ce-portrait', true)}
      <article class="nt-sheet ce-file">
        <p class="nt-kicker">${p.dup ? (p.coins > 0 ? 'Überlauf' : 'Stern-Aufstieg') : 'Neuer Offizier an Bord'}</p>
        <h2 class="nt-title">${esc(d.name)}</h2>
        <p class="ce-post"><span class="ce-crest">${crestSvg(d.role, '')}</span><b>${esc(ROLE_INFO[d.role].label)}</b><span class="ce-rar">${ri.label}</span></p>
        <div class="ce-stars" aria-label="${p.stars} von 5 Sternen">${st}</div>
        <q>${esc(d.quote)}</q>
        <p class="ce-bio">${esc(officerBio(d))}</p>
        <div class="nt-rule"></div>
        ${d.signature ? `<p class="ce-sig"><b>${esc(d.signature.name)}</b> ${esc(d.signature.desc)}</p>` : skills.map((x) => `<p class="ce-sig"><b>${esc(x.name)}</b> ${esc(x.desc)}</p>`).join('')}
        <p class="ce-news">${esc(newsOf(p))}</p>${wishOf(p)}
        <button class="nt-btn gilt" data-sr="dossier">An Bord nehmen</button>
        ${seal('star', { wax: ri.wax, size: 'lg' })}
      </article>
    </div>
  </div>`;
}

/** Ergebnis eines Zugs (1 oder 10) als ausgeteilte Akten */
export function revealHtml(res: PullResult[]): string {
  const n = res.length, row = n > 1 ? Math.ceil(n / 2) : 1;
  const items = res.map((p, i) => {
    const d = officerDef(p.def)!, ri = RARITY_INFO[p.rarity], rank = rarityRank(p.rarity);
    const brk = p.brk ?? breakthrough(p, i), big = rank >= BIG;
    const u = n > 1 ? (i % row) / (row - 1) - 0.5 : 0;
    return `<div class="ce-item r-${p.rarity}" data-rank="${rank}" data-brk="${brk ? 1 : 0}" data-big="${big ? 1 : 0}" style="--wax:${ri.wax};--glow:${ri.glow};--u:${u.toFixed(3)};--i:${i};--now:${RARITY_INFO.gewoehnlich.wax}" tabindex="0" role="button" aria-label="Akte ${i + 1}: Siegel brechen">
      <span class="ce-light" aria-hidden="true"></span>
      <div class="ce-flip">
        <div class="ce-cover" aria-hidden="true"><span class="ce-emboss">${compassRose()}</span><span class="ce-band"></span><span class="ce-seal"><b>${CREST_MARK}</b></span></div>
        <div class="ce-front">
          ${posterHtml(d, '')}
          <span class="ce-crest">${crestSvg(d.role, '')}</span>
          <div class="ce-cap"><b>${esc(d.name)}</b><span>${ri.label}</span><small>${p.coins > 0 ? `+${p.coins} Münzen${p.chest ? ' + Truhe' : ''}` : p.dup ? `${'★'.repeat(p.stars)}` : 'Neu'}</small></div>
        </div>
      </div>
      ${big ? dossierHtml(p) : ''}
    </div>`;
  }).join('');
  return `<div class="seal-reveal n${n}" style="--row:${row}" role="dialog" aria-label="Zeremonie der Kaperbriefe">
    <span class="ce-table" aria-hidden="true"></span>
    <header class="ce-top"><p class="nt-kicker">${n > 1 ? 'Zehn versiegelte Akten' : 'Eine versiegelte Akte'}</p><p class="ce-hint">Klick auf ein Siegel, um es zu brechen</p></header>
    <div class="ce-deal">${items}</div>
    <footer class="ce-bar"><button class="nt-btn" data-sr="all">Alle öffnen</button>${btn('Überspringen', 'skip', { tone: 'ghost' })}<button class="nt-btn gilt" data-a="revealDone" hidden>Weiter</button></footer>
    <span class="ce-flash" aria-hidden="true"></span>
  </div>`;
}
const CREST_MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 18.5-1.2-10 5.3 4L12 4l4.9 8.5 5.3-4-1.2 10Zm.3 1.5h17.4v2H3.3Z"/></svg>';

/** Farben, die der Lichtschein unter einer Akte bis zu ihrer Seltenheit durchläuft */
const LADDER = CREW_RARITIES.map((x) => RARITY_INFO[x].wax);
type RevealBox = HTMLElement & { skip?: () => void };

/**
 * Ablauf: Austeilen (gestaffelt), dann bricht ein Klick ein Siegel; „Alle öffnen“ bricht sie der Reihe nach, „Überspringen“ zeigt alles sofort.
 * Einzelzüge öffnen sich nach einem kurzen Wirbel selbst. Endet von selbst, sobald das Fenster neu gezeichnet wurde.
 */
export function startSealReveal(root: HTMLElement) {
  const box = root.querySelector<RevealBox>('.seal-reveal');
  if (!box) return;
  const $ = <T extends HTMLElement>(s: string) => box.querySelector<T>(s);
  const items = Array.from(box.querySelectorAll<HTMLElement>('.ce-item'));
  const done = $<HTMLButtonElement>('[data-a="revealDone"]'), skipBtn = $<HTMLButtonElement>('[data-a="skip"]');
  const allBtn = $<HTMLButtonElement>('[data-sr="all"]'), hint = $('.ce-hint'), flash = $('.ce-flash');
  const queue: HTMLElement[] = [];
  let busy = false, auto = false, timer = 0, dossier: HTMLElement | null = null;
  const left = () => items.filter((it) => !it.classList.contains('open'));
  const bang = (color: string) => { if (!flash) return; flash.style.setProperty('--fc', color); flash.classList.remove('on'); void flash.offsetWidth; flash.classList.add('on'); };
  const allDone = () => {
    if (left().length || dossier) return;
    if (skipBtn) skipBtn.hidden = true;
    if (allBtn) allBtn.hidden = true;
    if (hint) hint.textContent = items.length > 1 ? 'Alle Akten geöffnet' : 'Akte geöffnet';
    if (done) { done.hidden = false; done.focus({ preventScroll: true }); }
  };
  const finish = () => {
    window.clearTimeout(timer);
    queue.length = 0; busy = false;
    if (dossier) { dossier.hidden = true; dossier = null; }
    for (const it of items) { it.classList.add('open'); it.classList.remove('burn', 'live', 'brk'); it.style.setProperty('--now', it.style.getPropertyValue('--wax')); }
    allDone();
  };
  box.skip = finish;
  const next = () => {
    if (!box.isConnected) return;
    busy = false;
    if (dossier) return;
    const it = queue.shift() ?? (auto ? left().find((x) => !x.classList.contains('live')) : undefined);
    if (it) run(it); else allDone();
  };
  const run = (it: HTMLElement) => {
    if (it.classList.contains('open') || it.classList.contains('live')) { next(); return; }
    busy = true;
    const rank = +(it.dataset.rank ?? 0), brk = it.dataset.brk === '1', big = it.dataset.big === '1';
    it.classList.add('live');
    const fast = auto ? 0.7 : 1;
    let step = 0;
    const climb = () => {
      if (!box.isConnected) return;
      // Siegel-Durchbruch: eine Stufe tiefer innehalten, Trommelwirbel, dann schlägt der Donner durch
      if (brk && step === rank && !it.classList.contains('brk')) { it.classList.add('brk'); drumRoll(0.8, 0.16); timer = window.setTimeout(climb, 820 * fast); return; }
      if (step <= rank) {
        it.style.setProperty('--now', LADDER[step]);
        if (brk && step === rank) { nauticalSound('thunder'); bang(LADDER[step]); }
        step++; timer = window.setTimeout(climb, (step === 1 ? 150 : 170) * fast); return;
      }
      if (rank === 4 && !it.classList.contains('burn')) { it.classList.add('burn'); timer = window.setTimeout(climb, 760 * fast); return; }
      it.classList.remove('burn', 'brk', 'live');
      it.classList.add('open');
      sealCrack(rank, 0.24 + rank * 0.03);
      nauticalSound('vellum');
      if (big) {
        const dz = it.querySelector<HTMLElement>('.ce-dossier');
        bang(LADDER[rank]);
        if (dz) {
          dossier = dz; timer = window.setTimeout(() => {
            if (!box.isConnected || dossier !== dz) return;
            brassFanfare(rank, 0.18);
            box.appendChild(dz); dz.hidden = false; dz.querySelector<HTMLButtonElement>('[data-sr="dossier"]')?.focus({ preventScroll: true });
          }, 520 * fast);
          return;
        }
      }
      timer = window.setTimeout(next, (rank >= 2 ? 460 : 240) * fast);
    };
    timer = window.setTimeout(climb, 90);
  };
  const ask = (it: HTMLElement) => { if (busy || dossier) { if (!queue.includes(it)) queue.push(it); } else run(it); };
  box.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-sr="dossier"]')) { e.stopPropagation(); if (!dossier) return; nauticalSound('wax'); dossier.hidden = true; dossier = null; timer = window.setTimeout(next, 200); return; }
    if (t.closest('.ce-dossier')) { e.stopPropagation(); return; }
    if (t.closest('[data-sr="all"]')) { e.stopPropagation(); auto = true; if (allBtn) allBtn.disabled = true; if (!busy && !dossier) next(); return; }
    const it = t.closest<HTMLElement>('.ce-item');
    if (it && !it.classList.contains('open')) { e.stopPropagation(); ask(it); }
  });
  box.addEventListener('keydown', (e) => {
    const it = (e.target as HTMLElement).closest<HTMLElement>('.ce-item');
    if (it && (e.key === 'Enter' || e.key === ' ') && !it.classList.contains('open')) { e.preventDefault(); e.stopPropagation(); ask(it); }
  });
  // Austeilen: jede Akte landet mit einem Klopfen auf dem Holz
  items.forEach((_, i) => { if (i < 6) window.setTimeout(() => { if (box.isConnected && !box.querySelector('.ce-item.open')) nauticalSound('oak', 0.6); }, 260 + i * 80); });
  if (items.length === 1) { window.setTimeout(() => { if (box.isConnected) drumRoll(0.9, 0.15); }, 450); timer = window.setTimeout(() => { if (!busy && left().length) ask(items[0]); }, 1450); }
  else items[0]?.focus({ preventScroll: true });
}

/** „Überspringen“ (Knopf in der Zeremonie) */
export function skipSealReveal(root: HTMLElement) {
  root.querySelector<RevealBox>('.seal-reveal')?.skip?.();
}
