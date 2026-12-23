// 6.0 – Reiterwechsel innerhalb eines Fensters: der neue Inhalt blendet in 0,12 s ein (nur Deckkraft, nichts verschiebt sich). Die Fenster zeichnen sich
// bei jeder Wahl ganz neu; hier wird deshalb verglichen, welcher Reiter vorher und nachher gewählt ist. Kauf, Auswahl und Umschalter blenden nicht.

export const TAB_FADE_MS = 120;
const TAB = '[role="tab"], .ar-sub, .cx-cat';
const chosen = (e: Element) => e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-pressed') === 'true' || e.classList.contains('on');

/** Reiterleisten eines Fensters: Schlüssel (alle Reiter der Leiste) → gewählter Reiter und das Element der Leiste */
function bars(root: ParentNode): Map<string, { cur: string; bar: Element }> {
  const by = new Map<Element, { ids: string[]; cur: string }>(), out = new Map<string, { cur: string; bar: Element }>();
  for (const t of root.querySelectorAll(TAB)) {
    const p = t.parentElement;
    if (!p) continue;
    let q = by.get(p);
    if (!q) by.set(p, (q = { ids: [], cur: '' }));
    const id = t.getAttribute('data-id') ?? '';
    q.ids.push(id);
    if (chosen(t)) q.cur = id;
  }
  for (const [bar, q] of by) if (q.ids.length > 1) out.set(`${bar.className}|${q.ids.join()}`, { cur: q.cur, bar });
  return out;
}

/** Vor dem Neuzeichnen merken, welche Reiter gewählt sind … */
export function tabsBefore(root: ParentNode): Map<string, string> { const m = new Map<string, string>(); for (const [k, v] of bars(root)) m.set(k, v.cur); return m; }

/** … und danach den Inhalt neben der äußersten Leiste einblenden, deren Reiter gewechselt hat. Liefert die eingeblendeten Elemente (für Tests). */
export function fadeSwitched(root: ParentNode, before: ReadonlyMap<string, string>): Element[] {
  if (!before.size) return [];
  for (const [k, v] of bars(root)) {
    const was = before.get(k);
    if (was === undefined || was === v.cur) continue;
    const body = [...(v.bar.parentElement?.children ?? [])].filter((e) => e !== v.bar && !e.matches('.nt-win-head, .nt-win-foot, .nt-tabs, .ar-subs'));
    if (typeof matchMedia !== 'function' || !matchMedia('(prefers-reduced-motion: reduce)').matches) for (const e of body) e.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: TAB_FADE_MS, easing: 'ease-out' });
    return body;
  }
  return [];
}
