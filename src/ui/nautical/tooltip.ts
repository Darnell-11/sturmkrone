// Update 6.0 · Ein Tooltip für das ganze Spiel. Elemente tragen `data-tip` (Text) und wahlweise `data-tip-h` (Überschrift); Browser-Tooltips
// gibt es nicht mehr: trägt ein fremdes Element noch `title`, wandert der Text beim ersten Überfahren nach `data-tip` und das Attribut verschwindet.
// Klappt immer zur Bildmitte hin auf, folgt Maus und Tastatur-Fokus, am Handy langer Druck (450 ms).
// In den Spalten der Spielanzeige (`data-tip-out` an der Spalte) steht er neben der ganzen Spalte statt über den Nachbartafeln. Er liegt als
// letzte Schicht im Dokument und ist deckend: keine Tafel kann ihn übermalen, nichts scheint durch.

import { esc } from '../dom';

/** Lage des Tooltips: unter dem Element, sonst darüber; seitlich im Bild gehalten (rein, getestet) */
export function tipPlace(r: { left: number; top: number; right: number; bottom: number }, w: number, h: number, W: number, H: number, gap = 10, col: { left: number; right: number } | null = null): { x: number; y: number; side: 'unten' | 'oben' | 'links' | 'rechts' } {
  const m = 10, cxm = (r.left + r.right) / 2, clampX = (x: number) => Math.max(m, Math.min(W - w - m, x)), clampY = (y: number) => Math.max(m, Math.min(H - h - m, y));
  // Spalte der Spielanzeige: neben die ganze Spalte, sofern dort Platz ist (am Handy hochkant nicht)
  if (col) {
    const y = clampY((r.top + r.bottom - h) / 2);
    if ((col.left + col.right) / 2 < W / 2) { if (col.right + gap + w <= W - m) return { x: col.right + gap, y, side: 'rechts' }; }
    else if (col.left - gap - w >= m) return { x: col.left - gap - w, y, side: 'links' };
  }
  if (r.bottom + gap + h <= H - m) return { x: clampX(cxm - w / 2), y: r.bottom + gap, side: 'unten' };
  if (r.top - gap - h >= m) return { x: clampX(cxm - w / 2), y: r.top - gap - h, side: 'oben' };
  // hohe Elemente am Rand: nach innen
  return cxm > W / 2 ? { x: Math.max(m, r.left - gap - w), y: clampY((r.top + r.bottom - h) / 2), side: 'links' } : { x: Math.min(W - w - m, r.right + gap), y: clampY((r.top + r.bottom - h) / 2), side: 'rechts' };
}

/** Breite der Spalte samt aller Knöpfe, die über ihren Kasten hinausragen (die Knöpfe rund um die Minikarte) */
function columnOf(t: Element): { left: number; right: number } | null {
  const c = t.closest('[data-tip-out]');
  if (!c) return null;
  let { left, right } = c.getBoundingClientRect();
  for (const e of c.querySelectorAll('[data-tip], [data-tip-h]')) { const r = e.getBoundingClientRect(); if (r.width > 0) { left = Math.min(left, r.left); right = Math.max(right, r.right); } }
  return { left, right };
}

let el: HTMLElement | null = null;
let cur: Element | null = null;
let timer = 0;
/** folgt dem Text eines offenen Tooltips (die Erklärung der Schiffstafel ändert sich mit Segel und Wind) */
let watch: MutationObserver | null = null;

function hide() { window.clearTimeout(timer); cur = null; watch?.disconnect(); el?.classList.remove('on'); }

function show(t: Element) {
  const text = t.getAttribute('data-tip') ?? '', head = t.getAttribute('data-tip-h') ?? '';
  if (!el || (!text && !head) || !t.isConnected) return;
  el.innerHTML = `${head ? `<b>${esc(head)}</b>` : ''}${esc(text)}`;
  const col = columnOf(t);
  const p = tipPlace(t.getBoundingClientRect(), el.offsetWidth, el.offsetHeight, window.innerWidth, window.innerHeight, 10, col);
  el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
  if (!el.classList.contains('on')) {
    el.classList.add('on');
    if (typeof MutationObserver !== 'undefined') { watch ??= new MutationObserver(() => { if (cur) show(cur); }); watch.observe(t, { attributes: true, attributeFilter: ['data-tip', 'data-tip-h'] }); }
  }
}

/** Sofort zeigen (Antippen einer Tafel am Handy); derselbe Aufruf noch einmal schließt ihn wieder */
export function toggleTooltip(t: Element): void {
  const open = cur === t && !!el?.classList.contains('on');
  hide();
  if (open || !t.hasAttribute('data-tip')) return;
  cur = t; show(t);
}

/** Verdrahtet den Tooltip einmal für das ganze Dokument */
export function installTooltip(root: HTMLElement = document.body): void {
  if (el) return;
  el = document.createElement('div');
  el.className = 'nt-tip nt-glass';
  el.setAttribute('role', 'tooltip');
  root.appendChild(el);
  const find = (n: EventTarget | null): Element | null => {
    if (!(n instanceof Element)) return null;
    const t = n.closest('[data-tip], [data-tip-h], [title]');
    if (t?.hasAttribute('title')) { const v = t.getAttribute('title') ?? ''; t.removeAttribute('title'); if (v && !t.hasAttribute('data-tip')) t.setAttribute('data-tip', v); if (v && !t.hasAttribute('aria-label') && !t.textContent?.trim()) t.setAttribute('aria-label', v); }
    return t;
  };
  const over = (n: EventTarget | null, delay: number) => {
    const t = find(n);
    if (t === cur) return;
    hide();
    if (!t) return;
    cur = t;
    timer = window.setTimeout(() => { if (cur === t) show(t); }, delay);
  };
  document.addEventListener('pointerover', (e) => { if (e.pointerType !== 'touch') over(e.target, 180); }, { passive: true });
  document.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { hide(); over(e.target, 450); } else hide(); }, { passive: true, capture: true });
  document.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'touch') return;
    if (!el?.classList.contains('on')) { hide(); return; }
    const t = cur; window.setTimeout(() => { if (cur === t) hide(); }, 1600);
  }, { passive: true });
  document.addEventListener('focusin', (e) => { if (e.target instanceof Element && e.target.matches(':focus-visible')) over(e.target, 350); });
  document.addEventListener('focusout', hide);
  document.addEventListener('scroll', hide, { passive: true, capture: true });
  window.addEventListener('blur', hide);
}
/** Tooltip schließen (z. B. wenn ein Fenster neu gezeichnet wird) */
export const hideTooltip = hide;
