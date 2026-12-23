import type { StatSheet } from '../core/inventory';
import { SLOT_LABEL, type SlotId } from '../data/items';
import { fmtInt } from '../core/format';
import type { GlyphKind } from '../data/catalog';
import type { FreeRect } from '../data/stageFrame';
import { esc } from './dom';
import { glyphSvg } from './itemArt';
import { btn, coin, glyph, kicker, longWord, purse, tip } from './nautical/parts';
import { sign } from './nautical/signs';
import { itemArt } from './views/shopView';

/** Ein Gegenstand im Raster */
export interface InvItem {
  key: string;
  cat: SlotId | 'cons';
  name: string;
  icon: string;
  color: string;
  desc: string;
  /** Kurze Werte-Zeile (z. B. „+40 Leben“) */
  stat: string;
  equipped: boolean;
  count?: number;
  /** Verbrauchsgut: ID für Leiste und Benutzen */
  cid?: string;
  /** Eintrag im Kompendium (Bild), falls er nicht aus `key` folgt */
  art?: string;
}

export interface InvSlotView { name: string; icon: string; color: string }

/** Was das Inventar vom Spiel braucht */
export interface InventoryHost {
  items(): InvItem[];
  equipped(): Record<SlotId, InvSlotView | null>;
  /** Werte jetzt und – bei gewähltem Ausrüstungsstück – wie sie danach wären */
  stats(previewKey: string | null): { cur: StatSheet; next: StatSheet | null };
  bar(): ({ id: string; name: string; icon: string; color: string; count: number } | null)[];
  gold(): number;
  equip(key: string): void;
  unequip(slot: SlotId): void;
  use(cid: string): void;
  setBar(slot: number, cid: string | null): void;
  /** Figur auf der Bühne drehen; Schein in der Farbe des gewählten Stücks (null = aus) */
  turn?(dx: number, dy: number): void;
  aura?(color: string | null): void;
  close(): void;
}

type Filter = 'all' | SlotId | 'cons';
/** Abteilungen mit gezeichnetem Sinnbild (dieselben Zeichen wie die Gegenstände) */
const FILTERS: [Filter, string, GlyphKind, string, string][] = [
  ['all', 'Alles', 'amulet', '#c9a35c', '#8a5a2a'], ['weapon', 'Waffen', 'sword', '#c9d2d8', '#b98a44'], ['mainhand', 'Haupthand', 'dagger', '#c9d2d8', '#7a5230'], ['offhand', 'Nebenhand', 'shield', '#6f7f8c', '#c9a35c'],
  ['armor', 'Rüstung', 'chest', '#8aa0b8', '#c9a35c'], ['head', 'Kopf', 'helm', '#a9884f', '#e2c48a'], ['shoulder', 'Schultern', 'shoulder', '#7d5a3a', '#c9a35c'], ['chest', 'Oberkörper', 'chest', '#7a3428', '#c9a35c'],
  ['cloak', 'Umhang', 'cloak', '#7d2a22', '#c9a35c'], ['hands', 'Hände', 'glove', '#8a6038', '#c9a35c'], ['legs', 'Beine', 'greave', '#5c6670', '#c9a35c'], ['feet', 'Füße', 'boot', '#6b4526', '#c9a35c'],
  ['trinket', 'Talismane', 'amulet', '#58a6b8', '#d7ae52'], ['cons', 'Vorräte', 'flask', '#b8452e', '#d7ae52'],
];
/** Leere Plätze zeigen den Umriss dessen, was hineingehört */
const SLOT_ART = Object.fromEntries(FILTERS.map(([id, , g]) => [id, g])) as Record<Filter, GlyphKind>;
const LEFT: SlotId[] = ['head', 'shoulder', 'chest', 'cloak', 'hands', 'legs'];
const RIGHT: SlotId[] = ['weapon', 'mainhand', 'offhand', 'armor', 'trinket', 'feet'];

const STAT_ROWS: { k: keyof StatSheet; n: string; icon: Parameters<typeof glyph>[0]; fmt: (v: number) => string }[] = [
  { k: 'hp', n: 'Leben', icon: 'flame', fmt: (v) => String(Math.round(v)) },
  { k: 'atk', n: 'Angriff', icon: 'swords', fmt: (v) => v.toFixed(1).replace('.', ',') },
  { k: 'crit', n: 'Volltreffer', icon: 'star', fmt: (v) => `${Math.round(v * 100)} %` },
  { k: 'reduce', n: 'Schadensminderung', icon: 'shield', fmt: (v) => `${Math.round(v * 100)} %` },
  { k: 'fajiRegen', n: 'Faji-Erholung', icon: 'gem', fmt: (v) => `+${Math.round(v * 100)} %` },
  { k: 'gold', n: 'Goldbonus', icon: 'coins', fmt: (v) => `+${Math.round(v * 100)} %` },
];

/** Kompendium-Eintrag zu einem Schlüssel des Inventars (`gear:x` → `piece:x` …) */
const ART: Record<string, string> = { gear: 'piece', loot: 'set', cons: 'item' };
export const artKey = (it: Pick<InvItem, 'key' | 'art'>): string => { const [k, ...r] = it.key.split(':'); return it.art ?? `${ART[k] ?? k}:${r.join(':')}`; };

/**
 * Inventar (Taste I). 6.0: die Figur steht auf der Bühne zwischen ihren zwölf Ausrüstungsplätzen, darunter die Werte mit Vergleich zum
 * gewählten Stück; rechts die Seekiste mit Abteilungen, Fächern, dem Blatt des Stücks und der Schnellleiste. Bilder kommen aus dem Kompendium.
 * Rein darstellend – alle Änderungen laufen über den InventoryHost.
 */
export class InventoryScreen {
  private root: HTMLElement;
  private filter: Filter = 'all';
  private sel: string | null = null;
  private drag: { id: number; x: number; y: number } | null = null;
  private keyFn = (e: KeyboardEvent) => this.onKey(e);
  /** 6.0: freie Fläche zwischen den Ausrüstungsplätzen (Anteile des Bildes); die Bühne stellt die Figur genau dorthin */
  free: FreeRect | null = null;
  private readonly watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.measure());

  constructor(parent: HTMLElement, private h: InventoryHost) {
    this.root = document.createElement('div');
    this.root.className = 'editor inv';
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.root.addEventListener('pointerdown', (e) => {
      if (!(e.target as HTMLElement).classList.contains('iv-turn')) return;
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    });
    this.root.addEventListener('pointermove', (e) => {
      if (!this.drag || this.drag.id !== e.pointerId) return;
      this.h.turn?.(e.clientX - this.drag.x, e.clientY - this.drag.y);
      this.drag.x = e.clientX; this.drag.y = e.clientY;
    });
    for (const t of ['pointerup', 'pointercancel'] as const) this.root.addEventListener(t, () => { this.drag = null; });
    addEventListener('keydown', this.keyFn, true);
    this.render();
    this.watch?.observe(this.root);
  }

  /** Zwischen linker und rechter Reihe, vom oberen Rand bis über den Hinweis bzw. die Werte */
  private measure() {
    const box = (s: string) => this.root.querySelector(s)?.getBoundingClientRect();
    const st = box('.iv-stage'), l = box('.iv-col.l'), r = box('.iv-col.r'), hint = box('.iv-turnhint'), stats = box('.iv-stats');
    if (!st || !l || !r || !stats || st.width < 40) { this.free = null; return; }
    const w = innerWidth, h = innerHeight, top = st.top + h * 0.03, bottom = (hint?.height ? hint.top : stats.top) - h * 0.012;
    this.free = r.left - l.right > 40 && bottom - top > 40 ? { x: l.right / w, y: top / h, w: (r.left - l.right) / w, h: (bottom - top) / h } : null;
  }

  private onKey(e: KeyboardEvent) {
    if (e.code === 'Escape' || e.code === 'KeyI') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) this.h.close(); }
  }

  private onClick(e: Event) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
    if (!el) return;
    const v = el.dataset.id ?? '';
    switch (el.dataset.a) {
      case 'close': this.h.close(); return;
      case 'filter': this.filter = v as Filter; this.sel = null; break;
      case 'sel': this.sel = this.sel === v ? null : v; break;
      case 'slot': {
        // Platz anklicken: Abteilung öffnen und das getragene Stück gleich zeigen
        const s = v as SlotId;
        this.filter = s;
        this.sel = this.h.items().find((i) => i.equipped && i.cat === s)?.key ?? null;
        break;
      }
      case 'equip': this.h.equip(v); break;
      case 'unequip': this.h.unequip(v as SlotId); break;
      case 'use': this.h.use(v); break;
      case 'bar': { const [i, id] = v.split('|'); this.h.setBar(+i, id === '-' ? null : id); break; }
      default: return;
    }
    this.render();
    // Bedienung mit der Tastatur: der Fokus bleibt auf dem gedrückten Knopf
    this.root.querySelector<HTMLElement>(`[data-a="${el.dataset.a}"][data-id="${CSS.escape(v)}"]`)?.focus({ preventScroll: true });
  }

  refresh() { this.render(); }

  private art(it: InvItem): string { return itemArt(artKey(it)) || sign(it.icon); }

  private tile(it: InvItem): string {
    return `<button class="cx-tile iv-tile${this.sel === it.key ? ' sel' : ''}${it.equipped ? ' own' : ''}" style="--rc:${it.color};--wl:${longWord(it.name)}" data-a="sel" data-id="${esc(it.key)}" aria-pressed="${this.sel === it.key}"${tip(it.stat || it.desc, it.name)}>`
      + `<span class="cx-art">${this.art(it)}</span><b>${esc(it.name)}</b>${it.equipped ? `<em>${glyph('check')}</em>` : ''}${it.count !== undefined ? `<i class="iv-n">${it.count}</i>` : ''}</button>`;
  }

  private detail(it: InvItem | undefined): string {
    if (!it) return `<div class="iv-detail empty">${glyph('chest')}<p>Wähle ein Stück aus deiner Kiste oder einen Platz an deiner Figur.</p></div>`;
    let actions: string;
    if (it.cat === 'cons' && it.cid) {
      actions = `${btn('Benutzen', 'use', { id: it.cid, tone: 'gilt', size: 'sm' })}<span class="iv-hint">In die Leiste</span>${[0, 1, 2, 3].map((i) => btn(String(i + 1), 'bar', { id: `${i}|${it.cid}`, size: 'sm', cls: 'num' })).join('')}`;
    } else if (it.equipped) {
      actions = it.cat !== 'armor' && it.cat !== 'weapon' ? btn('Ablegen', 'unequip', { id: it.cat, size: 'sm' }) : `<span class="iv-hint ok">${glyph('check')}Angelegt</span>`;
    } else actions = btn('Anlegen', 'equip', { id: it.key, tone: 'gilt', size: 'sm' });
    return `<div class="iv-detail" style="--rc:${it.color}"><div class="iv-dart">${this.art(it)}</div><div class="iv-dtx">${kicker(it.cat === 'cons' ? `Vorrat${it.count !== undefined ? ` · ${it.count} Stück` : ''}` : SLOT_LABEL[it.cat])}
      <h3 class="cx-name">${esc(it.name)}</h3><p>${esc(it.desc)}</p>${it.stat ? `<p class="iv-stat">${esc(it.stat)}</p>` : ''}<div class="iv-act">${actions}</div></div></div>`;
  }

  render() {
    const all = this.h.items();
    const items = all.filter((i) => this.filter === 'all' || i.cat === this.filter);
    const sel = this.sel ? all.find((i) => i.key === this.sel) : undefined;
    const eq = this.h.equipped();
    const { cur, next } = this.h.stats(sel && !sel.equipped && sel.cat !== 'cons' ? sel.key : null);
    this.h.aura?.(sel ? sel.color : null);
    const slot = (s: SlotId) => {
      const v = eq[s];
      // Beutestücke liegen über alten Ausrüstungsteilen desselben Platzes: der Name entscheidet, welches Bild gilt
      const it = v ? all.find((i) => i.equipped && i.cat === s && i.name === v.name) : undefined;
      return `<button class="iv-slot${this.filter === s ? ' on' : ''}${v ? '' : ' none'}" data-a="slot" data-id="${s}" style="--rc:${v?.color ?? '#6a5a42'}" aria-label="${esc(`${SLOT_LABEL[s]}: ${v?.name ?? 'leer'}`)}"${tip(v ? (it?.stat || it?.desc || '') : 'Dieser Platz ist frei.', v?.name ?? SLOT_LABEL[s])}>
        <span class="iv-ic">${v ? (it ? this.art(it) : sign(v.icon)) : glyphSvg(SLOT_ART[s], '#4a3f31', '#3a3126')}</span><span class="iv-tx"><small>${SLOT_LABEL[s]}</small><b>${esc(v?.name ?? 'Frei')}</b></span></button>`;
    };
    const stat = (r: (typeof STAT_ROWS)[number]) => {
      const a = cur[r.k], b = next ? next[r.k] : a, d = b - a;
      const delta = next && Math.abs(d) > 1e-6 ? `<i class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${r.fmt(Math.abs(d)).replace('+', '')}</i>` : '';
      return `<div class="iv-st">${glyph(r.icon)}<span>${r.n}</span><b>${r.fmt(b)}${delta}</b></div>`;
    };
    const bar = this.h.bar();
    const count = (f: Filter) => (f === 'all' ? all.length : all.filter((i) => i.cat === f).length);
    const grid = this.root.querySelector('.iv-grid')?.scrollTop ?? 0;
    this.root.innerHTML = `
      <div class="editor-stage iv-stage"><div class="iv-turn"></div>
        <p class="iv-turnhint" aria-hidden="true">${glyph('undo')}Ziehen dreht deine Figur</p>
        <div class="iv-col l">${LEFT.map(slot).join('')}</div><div class="iv-col r">${RIGHT.map(slot).join('')}</div>
        <div class="iv-stats">${STAT_ROWS.map(stat).join('')}</div></div>
      <div class="editor-panel card inv-panel aaa-surface orn dock-r">
        <header class="editor-head aaa-head nt-win-head"><div class="txt-col">${kicker('Deine Seekiste')}<h2 class="nt-title">Inventar</h2></div>${purse(coin('gold', fmtInt(this.h.gold()), 'Gold'))}<button class="nt-close" data-a="close" data-id="" aria-label="Schließen">${glyph('cross')}</button></header>
        <nav class="iv-cats" aria-label="Abteilungen">${FILTERS.map(([f, n, g, c1, c2]) => `<button data-a="filter" data-id="${f}" aria-pressed="${this.filter === f}" aria-label="${n}"${count(f) ? '' : ' class="none"'}${tip(count(f) ? `${count(f)} ${count(f) === 1 ? 'Stück' : 'Stücke'}` : 'Noch leer', n)}>${glyphSvg(g, c1, c2)}<span>${n}</span></button>`).join('')}</nav>
        <div class="iv-grid"><div class="cx-tiles">${items.map((i) => this.tile(i)).join('')}</div>${items.length ? '' : `<div class="cx-empty">${glyph('chest')}<b>Hier liegt noch nichts</b><p>Händler, Schmiede und besiegte Gegner füllen dieses Fach.</p></div>`}</div>
        ${this.detail(sel)}
        <footer class="iv-foot"><span class="iv-hint">Schnellleiste</span><div class="iv-bar">${bar.map((b, i) => `<div class="iv-bs${b ? '' : ' none'}" style="--rc:${b?.color ?? '#6a5a42'}"${b ? tip(`${b.count} im Gepäck`, b.name) : tip('Wähle einen Vorrat und lege ihn hier ab.', `Platz ${i + 1}`)}>${b ? itemArt(`item:${b.id}`) || sign(b.icon) : ''}<kbd>${i + 1}</kbd>${b ? `<i class="iv-n">${b.count}</i><button class="iv-x" data-a="bar" data-id="${i}|-" aria-label="Platz ${i + 1} leeren">${glyph('cross')}</button>` : ''}</div>`).join('')}</div></footer>
      </div>`;
    const g = this.root.querySelector('.iv-grid');
    if (g) { this.fillVoids(g as HTMLElement); g.scrollTop = grid; }
    this.measure();
  }

  /** Kiste zu Ende bauen: die letzte Reihe voll und so viele leere Fächer, wie ohne Rollen Platz finden */
  private fillVoids(box: HTMLElement) {
    const tiles = box.querySelector<HTMLElement>('.cx-tiles'), first = tiles?.firstElementChild as HTMLElement | null;
    if (!tiles || !first) return;
    const cs = getComputedStyle(tiles), cols = cs.gridTemplateColumns.split(' ').length, gap = parseFloat(cs.rowGap) || 0, pad = getComputedStyle(box);
    const free = box.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom), n = tiles.childElementCount;
    const rows = Math.max(Math.ceil(n / cols), Math.floor((free + gap) / (first.offsetHeight + gap)));
    for (let i = Math.min(80, rows * cols - n); i > 0; i--) { const v = document.createElement('i'); v.className = 'iv-void'; v.setAttribute('aria-hidden', 'true'); tiles.append(v); }
  }

  dispose() {
    this.h.aura?.(null);
    this.watch?.disconnect();
    removeEventListener('keydown', this.keyFn, true);
    this.root.remove();
  }
}
