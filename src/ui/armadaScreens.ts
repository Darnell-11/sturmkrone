// Etappe 5.0b · Kartentisch, Reiter „Flotte & Raids“: A „Armada & Besatzung“ (Schiffskarten mit Kapitän, Mindest-Crew, Kraft, Begleiter-Plätze,
// Formation und Haltung, Ein-Klick-Reparatur und -Verlängerung), B „See-Expeditionen“ (Wanduhr `Date.now()`, läuft auch offline; Logbuch der
// Heimkehr als Pergament mit Wachssiegel), C „Insel-Raids“ (Seekarten-Vorschau auf 5.0c). Reine HTML-Bausteine im Nautik-Design; Daten aus
// `FleetCommand`, die Fenster öffnet `Menus.showCrewTable`. Countdown über `startArmadaClock` (ein Zeitgeber, nur Text, endet mit dem Fenster).

import type { FleetCommand, ShipCard } from '../fleet/fleetCommand';
import { ESCORT_SLOTS, FORMATIONS, OUTCOME_LABEL, ROUTES, ROUTE_BY_ID, STANCES } from '../fleet/fleetData';
import type { Logbook, LogLoot } from '../fleet/fleetTypes';
import { RARITY_INFO } from '../crew/crewData';
import { officerDef } from '../crew/crewOfficers';
import { GOODS } from '../data/economy';
import { fmtInt } from '../core/format';
import { esc } from './dom';
import { compassRose, hullBar, shipSilhouette, statusSeal, tierPips } from './nauticArt';
import { medallionHtml } from './portraitMedallion';
import { mmss } from './harborScreens';

export type ArmadaSub = 'armada' | 'exp' | 'raids';

export interface ArmadaCtx {
  fleet: FleetCommand;
  /** gewähltes Schiff für eine Expedition (uid) */
  sel: string | null;
  /** Wanduhr (ms) */
  now: number;
}

const pct = (v: number) => `${Math.round(v * 100)} %`;
const goodName = (id: string) => GOODS.find((g) => g.id === id)?.n ?? id;

function subNav(sub: ArmadaSub, logs: number): string {
  const t = (id: ArmadaSub, label: string, small: string) => `<button class="nx-sub${sub === id ? ' on' : ''}" data-a="fxSub" data-id="${id}" aria-pressed="${sub === id}"><b>${label}</b><small>${small}</small></button>`;
  return `<nav class="nx-subs" aria-label="Flotte und Raids">${t('armada', 'Armada &amp; Besatzung', 'Kapitäne · Crew · Begleiter')}${t('exp', `See-Expeditionen${logs ? ` <em class="nx-badge">${logs}</em>` : ''}`, 'Konvoi · Kaperfahrt · Tiefsee')}${t('raids', 'Insel-Raids', 'Folgt in 5.0c')}</nav>`;
}

/** Drei Kraft-Balken (Feuer, Tempo, Überleben) */
function powerBars(c: ShipCard): string {
  const p = c.power;
  if (!p) return '';
  const row = (label: string, k: number, tone: string) => `<span class="nx-pow ${tone}"><small>${label}</small><i style="--k:${k.toFixed(3)}"></i></span>`;
  return `<div class="nx-powers">${row('Feuer', p.fire, 'fire')}${row('Tempo', p.speed, 'sail')}${row('Überleben', p.survive, 'hull')}</div>`;
}

/** Schiffskarte am Kartentisch: Silhouette, Name, Ausbau, Rumpf, Status, Kapitän (Wahl), Crew, Kraft, Platz */
function shipCard(f: FleetCommand, c: ShipCard): string {
  const capD = c.captain ? officerDef(c.captain.def) : null;
  const locked = c.locked;
  const choices = f.captainChoices(c.uid);
  const capSel = `<select data-input="fxCap" data-id="${esc(c.uid)}" aria-label="Kapitän der ${esc(c.name)}" ${locked ? 'disabled' : ''}>
    <option value="">– kein Kapitän –</option>
    ${c.captain ? `<option value="${esc(c.captain.uid)}" selected>${esc(c.captain.name)} · St. ${c.captain.level}</option>` : ''}
    ${choices.map((o) => `<option value="${esc(o.uid)}">${esc(o.name)} · ${esc(RARITY_INFO[o.rarity as keyof typeof RARITY_INFO]?.label ?? '')} · St. ${o.level}${o.where ? ` (${esc(o.where)})` : ''}</option>`).join('')}
  </select>`;
  const slotSel = `<select data-input="fxSlot" data-id="${esc(c.uid)}" aria-label="Begleiter-Platz der ${esc(c.name)}" ${locked || c.status === 'wrecked' ? 'disabled' : ''}>
    <option value="-1" ${c.slot < 0 ? 'selected' : ''}>Im Dock</option>
    ${Array.from({ length: ESCORT_SLOTS }, (_, i) => `<option value="${i}" ${c.slot === i && c.status === 'escort' ? 'selected' : ''}>Begleiter ${i + 1}</option>`).join('')}
  </select>`;
  const crewOk = c.crew >= c.minCrew;
  return `<article class="nx-ship st-${c.status}${locked ? ' locked' : ''}" style="--rc:${capD ? RARITY_INFO[capD.rarity].wax : '#6b5a44'}">
    <header>
      <span class="sil">${shipSilhouette(c.cls, { ports: Math.round(c.evo.cannonTier * 1.6), title: `${c.clsName} ${c.evoText}` })}</span>
      <div class="nm"><b>${esc(c.name)}</b><small>${esc(c.clsName)}</small>
        <span class="nx-evo3">${tierPips(c.evo.hullTier)}${tierPips(c.evo.sailTier)}${tierPips(c.evo.cannonTier)}<em>${c.evoText}</em></span></div>
      ${statusSeal(c.status, c.statusLabel)}
    </header>
    <div class="nx-ship-hp">${hullBar(c.hp)}<small>Rumpf ${pct(c.hp)}</small></div>
    <div class="nx-captain">
      ${medallionHtml(capD, { size: 'md', stars: c.captain?.stars ?? 0, level: c.captain?.level, wounded: c.captain?.wounded })}
      <label><small>Kapitän</small>${capSel}</label>
    </div>
    <div class="nx-crewline ${crewOk ? 'ok' : 'low'}">
      <span><small>Crew</small><b>${c.crew}/${c.minCrew}</b></span>
      <button class="nx-btn sm" data-a="fxCrew" data-id="${esc(c.uid)}" ${crewOk || locked ? 'disabled' : ''}>Mindest-Crew auffüllen</button>
    </div>
    ${powerBars(c)}
    <div class="nx-shipfoot">
      <label><small>Platz</small>${slotSel}</label>
      ${c.why && c.status !== 'expedition' ? `<span class="nx-why">${esc(c.why)}</span>` : ''}
      ${c.exp ? `<span class="nx-why teal">${esc(c.exp.name)} · <b>${mmss(c.exp.left)}</b></span>` : ''}
    </div>
  </article>`;
}

function armadaTab(f: FleetCommand): string {
  const h = f.harbor(), a = f.cards(), p = f.plaque();
  const flag = h.flag;
  const o = f.orders(), curForm = o.formation, curStance = o.stance;
  const cap = f.cap(), sea = f.atSea().length;
  const slots = Array.from({ length: ESCORT_SLOTS }, (_, i) => {
    const s = a.find((x) => x.status === 'escort' && x.slot === i);
    const off = i >= cap;
    return `<div class="nx-slot${s ? ' full' : ''}${off ? ' off' : ''}"><small>Begleiter ${i + 1}</small>${s ? `<span class="sil">${shipSilhouette(s.cls, { ports: Math.round(s.evo.cannonTier * 1.6) })}</span><b>${esc(s.name)}</b>` : '<span class="nx-empty">frei</span>'}${off ? '<em>ruht (4 − N)</em>' : ''}</div>`;
  }).join('');
  return `<section class="nx-armada">
    <div class="nx-command">
      <div class="nx-formation" role="group" aria-label="Formation">${FORMATIONS.map((x) => `<button class="nx-btn${x.id === curForm ? ' on' : ''}" data-a="fxForm" data-id="${x.id}" aria-pressed="${x.id === curForm}" title="${esc(x.desc)}">${esc(x.label)}</button>`).join('')}</div>
      <div class="nx-stance" role="group" aria-label="Haltung">${STANCES.map((x) => `<button class="nx-btn${x.id === curStance ? ' on' : ''}" data-a="fxStance" data-id="${x.id}" aria-pressed="${x.id === curStance}" title="${esc(x.desc)}">${esc(x.short)}</button>`).join('')}</div>
      <div class="nx-cap" title="KI-Begleiter = 4 − Spielerschiffe in deiner Gruppe"><small>Begleiter auf See</small><b>${sea}/${cap}</b><em>${p ? `${p.players} Spielerschiff${p.players === 1 ? '' : 'e'}` : `${f.playerShips()} Spielerschiff${f.playerShips() === 1 ? '' : 'e'}`}</em></div>
    </div>
    <div class="nx-slots">${flag ? `<div class="nx-slot flag"><small>Flaggschiff</small><span class="sil">${shipSilhouette(flag.cls, { ports: Math.round(flag.evo.cannonTier * 1.6) })}</span><b>${esc(flag.name)}</b></div>` : ''}${slots}</div>
    <div class="nx-row wrap">
      <button class="nx-btn" data-a="fxRepairAll">Alle Schiffe reparieren</button>
      <button class="nx-btn" data-a="fxRenew">Alle ablaufenden Verträge verlängern</button>
    </div>
    ${a.length ? `<div class="nx-ships">${a.map((c) => shipCard(f, c)).join('')}</div>`
      : `<div class="nx-letter empty">${compassRose('nx-rose wm')}<p>Noch kein Flottenschiff. Der <b>Hafenmeister</b> im Stand am Hauptsteg von Ankerglück verkauft Schaluppen (1/1/1) – sie wachsen in der Werft bis zum Leviathan.</p></div>`}
  </section>`;
}

// ------------------------------------------------------------------ Expeditionen

function lootCard(l: LogLoot): string {
  const r = l.rarity && l.rarity in RARITY_INFO ? RARITY_INFO[l.rarity as keyof typeof RARITY_INFO] : null;
  const [icon, label] = l.kind === 'gold' ? ['◉', 'Gold'] : l.kind === 'good' ? ['▣', goodName(l.good ?? '')] : l.kind === 'letters' ? ['✉', 'Kaperbriefe']
    : l.kind === 'bandages' ? ['✚', 'Verbände'] : l.kind === 'rum' ? ['⚱', 'Rum'] : ['✦', r ? `${r.label}es Schmuckstück` : 'Schmuckstück'];
  return `<span class="nx-loot k-${l.kind}${r ? ` r-${l.rarity}` : ''}"${r ? ` style="--rc:${r.wax};--rg:${r.glow}"` : ''}><i aria-hidden="true">${icon}</i><b data-count="${l.n}">${fmtInt(l.n)}</b><small>${esc(label)}</small></span>`;
}

/** Logbuch der Heimkehr: Pergament mit Wachssiegel, Ausgang, Beute, Erfahrung, Schaden */
export function logbookHtml(l: Logbook): string {
  const tone = l.outcome === 'triumph' ? 'gold' : l.outcome === 'erfolg' ? 'blue' : 'red';
  const xpK = Math.min(1, l.xp / 800);
  return `<article class="nx-log o-${l.outcome}">
    <header><span class="nx-wax t-${tone}" aria-hidden="true"><b>${l.outcome === 'triumph' ? '♛' : l.outcome === 'erfolg' ? '⚓' : '✕'}</b></span>
      <div><h4 class="fell">${esc(OUTCOME_LABEL[l.outcome])}</h4><small>${esc(l.shipName)} · ${esc(ROUTE_BY_ID[l.route].name)}</small></div></header>
    <div class="nx-loots">${l.loot.map(lootCard).join('')}</div>
    <div class="nx-logrow"><span><small>Erfahrung des Kapitäns</small><span class="nx-xp"><i style="--k:${xpK.toFixed(3)}"></i></span><b>+${fmtInt(l.xp)}</b></span>
      <span><small>Schaden</small><b class="${l.damage > 0.3 ? 'warn' : ''}">−${pct(l.damage)} Rumpf</b></span></div>
    <button class="nx-btn primary" data-a="fxCollect" data-id="${esc(l.uid)}">Beute einsammeln &amp; Schiff instandsetzen</button>
  </article>`;
}

function expTab(c: ArmadaCtx): string {
  const f = c.fleet, cards = f.cards(), logs = f.logs();
  const running = cards.filter((x) => x.exp);
  const ready = cards.filter((x) => x.status === 'dock' && !x.why);
  const sel = ready.find((x) => x.uid === c.sel) ?? ready[0] ?? null;
  const runHtml = running.map((x) => {
    const e = x.exp!, k = 1 - e.left / Math.max(1, e.total);
    return `<div class="nx-run"><span class="sil">${shipSilhouette(x.cls)}</span>
      <div><b>${esc(x.name)}</b><small>${esc(e.name)} · Aussicht ${pct(e.chance)}</small><span class="nx-voyage"><i style="--k:${k.toFixed(3)}"></i></span></div>
      <b class="nx-clock" data-end="${c.now + e.left}">${mmss(e.left)}</b>
      <button class="nx-btn sm ghost" data-a="fxCancel" data-id="${esc(x.uid)}" title="Kehrt sofort unbeschadet zurück, ohne Beute">Abbrechen</button></div>`;
  }).join('');
  const routes = sel ? f.routeInfo(sel.uid).map((r) => `<button class="nx-route risk-${r.risk}" data-a="fxSend" data-id="${esc(sel.uid)}:${r.id}">
      <b>${esc(r.name)}</b><small>${esc(r.desc)}</small>
      <span class="nx-routeline"><em>${Math.round(r.ms / 60000)} min</em><em>Risiko ${esc(r.risk)}</em><em>Aussicht ${pct(r.chance)}</em><em>+${fmtInt(r.xp)} EP</em></span></button>`).join('') : '';
  return `<section class="nx-exp">
    ${logs.length ? `<div class="nx-logs">${logs.map(logbookHtml).join('')}</div>` : ''}
    <h3 class="nx-h">Auf großer Fahrt <small>läuft über die Uhr – auch wenn das Spiel geschlossen ist</small></h3>
    ${running.length ? `<div class="nx-runs">${runHtml}</div>` : '<p class="nx-mute">Kein Schiff auf Expedition.</p>'}
    <h3 class="nx-h">Auslaufen lassen</h3>
    ${ready.length ? `<div class="nx-pick">${ready.map((x) => `<button class="nx-pickship${sel && x.uid === sel.uid ? ' on' : ''}" data-a="fxSel" data-id="${esc(x.uid)}" aria-pressed="${!!sel && x.uid === sel.uid}">${shipSilhouette(x.cls)}<b>${esc(x.name)}</b><small>${esc(x.clsName)} · ${x.evoText}</small></button>`).join('')}</div>
      <div class="nx-routes">${routes}</div>`
    : `<p class="nx-mute">Bereit sind Schiffe im Dock mit Kapitän, Mindest-Crew und heilem Rumpf${cards.length ? '' : ' – kauf zuerst ein Flottenschiff beim Hafenmeister'}.</p>`}
    <p class="nx-mute">Abbrechen holt das Schiff sofort und unbeschadet zurück, ohne Beute. Routen: ${ROUTES.map((r) => `${esc(r.name)} ${r.min} – ${r.max} min`).join(' · ')}.</p>
  </section>`;
}

// ------------------------------------------------------------------ Insel-Raids (Vorschau)

function raidsTab(): string {
  const phases = [
    ['Ⅰ', 'Seesperre brechen', 'Wachschiffe und Küstenbatterien – die Armada fährt mit'],
    ['Ⅱ', 'Landung', 'Kapitäne führen Enterboote, die Matrosen halten den Strand'],
    ['Ⅲ', 'Festung', 'Hauptmann und Garnison – Beute für die ganze Armada'],
  ];
  return `<section class="nx-raids">
    <div class="nx-chart">${compassRose('nx-rose wm')}
      <svg class="nx-chartlines" viewBox="0 0 300 120" aria-hidden="true"><path d="M14 96 C70 40 120 104 168 58 S260 20 288 44" /><circle cx="168" cy="58" r="6" /><circle cx="288" cy="44" r="9" /></svg>
      <h3 class="fell">Insel-Raids</h3><p>Folgt in Etappe 5.0c: die eigene Armada greift Inseln an – in drei Phasen.</p>
      <ol class="nx-phases">${phases.map(([n, t, d]) => `<li><b>${n}</b><span><b>${t}</b><small>${d}</small></span></li>`).join('')}</ol>
    </div>
  </section>`;
}

/** Inhalt des Reiters „Flotte & Raids“ */
export function armadaHtml(c: ArmadaCtx, sub: ArmadaSub): string {
  const body = sub === 'exp' ? expTab(c) : sub === 'raids' ? raidsTab() : armadaTab(c.fleet);
  return `${subNav(sub, c.fleet.logs().length)}<div class="nx-subbody">${body}</div>`;
}

/** Countdown der Expeditionen (nur Text, ein Zeitgeber); `onDue` meldet eine fällige Heimkehr. Endet, sobald das Fenster neu gezeichnet ist. */
export function startArmadaClock(root: HTMLElement, onDue: () => void) {
  const els = Array.from(root.querySelectorAll<HTMLElement>('.nx-clock[data-end]'));
  if (!els.length) return;
  let fired = false;
  const tick = () => {
    if (!root.isConnected || !els[0].isConnected) { window.clearInterval(id); return; }
    const now = Date.now();
    for (const el of els) {
      const left = Math.max(0, +(el.dataset.end ?? 0) - now);
      el.textContent = mmss(left);
      if (left <= 0 && !fired) { fired = true; window.clearInterval(id); onDue(); return; }
    }
  };
  const id = window.setInterval(tick, 1000);
}

