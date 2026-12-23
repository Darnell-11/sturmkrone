// 6.0 – Kleiderschrank im Charakter-Editor: reine HTML-Bausteine (ohne DOM, ohne three.js). Sechs Plätze als Bilder, je Platz alle Stücke (gefundene
// zum Tragen, die übrigen zur Anprobe samt Fundort), darunter die Sets mit Fortschritt. Aussehen und Werte sind getrennt: hier wird nur das Aussehen gewählt.
import type { GearCat } from '../data/equipment';
import { SETS, describeBonus, setSteps } from '../data/gear';
import { RARITY_INFO } from '../crew/crewData';
import { esc } from '../ui/dom';
import { themeSection } from '../ui/uiTheme';
import { SOCKET_BY_ID, SOCKET_CATS, SOCKET_CAT_LABEL, SOCKET_PIECES, socketIcon, type SocketPiece } from './catalog';
import { sourceText } from './drops';
import { HIDE } from './wardrobe';

/** Zugriff des Editors auf den Kleiderschrank (Spielstand oder, bei einer neuen Figur, ein loser Zettel) */
export interface WardrobeHost {
  /** freigeschaltete Aussehen */
  looks(): readonly string[];
  /** gewähltes Aussehen je Platz: fehlt = wie angelegt, 'aus' = nichts zeigen */
  chosen(): Partial<Record<GearCat, string>>;
  /** angelegtes Stück eines Platzes (Werte), falls es ein sichtbares Teil ist */
  worn(cat: GearCat): string | null;
  pick(cat: GearCat, id: string | null): void;
}

/** Waffenarten, deren Klinge ein Waffen-Aussehen annimmt */
const STYLE_NAME: Record<string, string> = { saebel: 'Säbel', langklinge: 'Langklinge', zweihaender: 'Zweihänder', doppel: 'Doppelklingen', effekt: 'Faji-Stab', faust: 'Fäuste' };
export const fitsText = (p: SocketPiece): string => (p.styles ?? []).map((s) => STYLE_NAME[s] ?? s).join(', ');

const rarText = (p: SocketPiece) => `<span class="ed4-rar">${RARITY_INFO[p.rarity].label}</span>`;
const img = (id: string, cls = '') => `<img class="ed6-ic${cls}" src="${socketIcon(id)}" alt="" loading="lazy" decoding="async" draggable="false">`;

export interface WardrobeViewState { cat: GearCat; tryOn: readonly string[] | null; style: string; isNew: boolean }

/** Was der Platz gerade zeigt */
export function shownOn(h: WardrobeHost, cat: GearCat): string | null {
  const c = h.chosen()[cat];
  return c === HIDE ? null : c ?? h.worn(cat);
}

function slots(h: WardrobeHost, cur: GearCat): string {
  return `<div class="ed6-slots">${SOCKET_CATS.map((c) => {
    const id = shownOn(h, c), p = id ? SOCKET_BY_ID[id] : null, off = h.chosen()[c] === HIDE;
    return `<button class="ed6-slot${p ? '' : ' empty'}" data-a="wslot" data-v="${c}" aria-pressed="${c === cur}" data-r="${p?.rarity ?? ''}" aria-label="${SOCKET_CAT_LABEL[c]}: ${esc(p?.n ?? (off ? 'nichts zeigen' : 'frei'))}">
      ${p ? img(p.id) : `<i class="ed6-hole" aria-hidden="true"></i>`}<small>${SOCKET_CAT_LABEL[c]}</small></button>`;
  }).join('')}</div>`;
}

function pieceCard(h: WardrobeHost, p: SocketPiece, st: WardrobeViewState): string {
  const free = h.looks().includes(p.id), on = shownOn(h, p.cat) === p.id && h.chosen()[p.cat] !== HIDE, tr = !!st.tryOn?.includes(p.id);
  const fit = p.styles ? (p.styles.includes(st.style) ? 'Passt zu deiner Waffe' : `Für ${fitsText(p)} – sonst als Trophäe`) : '';
  return `<button class="ed6-card${free ? '' : ' locked'}" data-r="${p.rarity}" data-a="${free ? 'wlook' : 'trypiece'}" data-v="${p.id}" aria-pressed="${free ? on : tr}">
    <span class="pic">${img(p.id)}${free ? '' : `<i class="lk">${LOCK}</i>`}</span>
    <b>${esc(p.n)}</b>${rarText(p)}
    <small>${esc(free ? fit || (on ? 'Wird getragen' : 'Freigeschaltet') : sourceText(p))}</small></button>`;
}
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5.500 11h13v9h-13zM12 14.500v2.500" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function setCards(h: WardrobeHost, st: WardrobeViewState): string {
  const looks = h.looks();
  return SETS.filter((s) => s.socketGear).map((s) => {
    const ps = SOCKET_PIECES.filter((p) => p.set === s.id), have = ps.filter((p) => looks.includes(p.id)).length, all = have === ps.length;
    const shown = ps.every((p) => shownOn(h, p.cat) === p.id), trying = !!st.tryOn && ps.length === st.tryOn.length && ps.every((p) => st.tryOn!.includes(p.id));
    const btn = all ? (shown ? '<span class="ed6-on">Wird getragen</span>' : `<button class="skt-btn" data-a="wsetlook" data-v="${s.id}">Ganzes Set tragen</button>`)
      : `<button class="skt-btn" data-a="${trying ? 'tryoff' : 'try'}" data-v="${s.id}">${trying ? 'Anprobe beenden' : 'Set anprobieren'}</button>`;
    return `<div class="ed6-set${all ? ' done' : ''}"><div class="hd"><b>${esc(s.n)}</b><span class="skt-kicker">${have} von ${ps.length} gefunden</span></div>
      <p>${esc(s.d)}</p>
      <div class="row">${ps.map((p) => `<button class="ed6-mini${looks.includes(p.id) ? '' : ' locked'}" data-r="${p.rarity}" data-a="wgoto" data-v="${p.id}" aria-label="${esc(p.n)}">${img(p.id)}</button>`).join('')}</div>
      <ul>${setSteps(s).map((x) => `<li><b>${x.n} Teile</b><span>${esc(describeBonus(x.bonus))}</span></li>`).join('')}</ul>
      <div class="ft">${btn}</div></div>`;
  }).join('');
}

/** Reiter „Kleiderschrank“ */
export function wardrobeHtml(h: WardrobeHost, st: WardrobeViewState): string {
  const cat = st.cat, chosen = h.chosen()[cat], worn = h.worn(cat);
  const list = SOCKET_PIECES.filter((p) => p.cat === cat).sort((a, b) => Number(h.looks().includes(b.id)) - Number(h.looks().includes(a.id)));
  const opt = (v: string, label: string, on: boolean) => `<button class="skt-chip" data-a="wmode" data-v="${v}" aria-pressed="${on}">${label}</button>`;
  return slots(h, cat)
    + themeSection(SOCKET_CAT_LABEL[cat] ?? '', `<div class="skt-chips">${opt('-', worn ? 'Wie angelegt' : 'Eigenes Aussehen', !chosen)}${opt(HIDE, 'Nichts zeigen', chosen === HIDE)}</div>
      <div class="ed6-grid">${list.map((p) => pieceCard(h, p, st)).join('')}</div>`)
    + themeSection('Sets', setCards(h, st))
    + `<p class="skt-note">${st.isNew ? 'Was ein Kapitän auf diesem Rechner gefunden hat, dürfen alle tragen. Neue Stücke warten bei Endbossen, auf geenterten Schiffen und in der Tiefsee.' : 'Einmal gefunden, für immer frei: Hier wählst du nur das Aussehen. Die Werte kommen weiter von dem, was du angelegt hast.'}</p>`;
}
