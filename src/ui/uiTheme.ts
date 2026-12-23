// Block C2 – zentrales UI-Theme der Bausteine (seit 4.9.7a im AAA-Design „Obsidian & Altgold“, Palette `AAA_THEME`): Werte, Zeichen und HTML-Bausteine. Die Regeln stehen in ui/css/theme.css und gelten nur
// unter der Klasse `THEME_CLASS` – der Charakter-Editor nutzt sie vollständig, Hauptmenü und HUD bekommen sie später 1:1 (Klasse an ihre
// Wurzel hängen, Bausteine unten verwenden). Rein (Zeichenketten; ohne DOM-Zugriff), darum in Tests prüfbar.

/** Klasse der Theme-Wurzel (alle Regeln in theme.css hängen daran) */
export const THEME_CLASS = 'skt';

/** Werte des Themes – dieselben Zahlen wie die `--skt-*`-Eigenschaften in theme.css (Test gleicht ab) */
export const UI_THEME = {
  color: {
    'slate-950': '#0d0b09', 'slate-900': '#11151b', 'slate-800': '#241b13', 'slate-700': '#302419', leather: '#14181e',
    'gold-100': '#e2c48a', 'gold-300': '#c29b57', 'gold-500': '#8c6d38', 'gold-700': '#4a3a1e', amber: '#c29b57',
    ink: '#eae3d2', 'ink-dim': '#b8a684', 'ink-faint': '#8a7857', 'ink-dark': '#14110b', danger: '#c0634b',
  },
  /** Ecken, Glas-Weichzeichnung (px), Dauer der Übergänge (s) */
  radius: 1, radiusLg: 2, blur: 12, transition: 0.18,
} as const;

/** 4.9.7a: Palette des AAA-Designsystems – dieselben Werte wie die `--aaa-*`-Eigenschaften in ui/css/aaa.css (Test gleicht ab) */
export const AAA_THEME = {
  obsidian: '#0d0b09', glass: 'rgba(13, 11, 9, 0.84)', iron: '#241b13', gold: '#c29b57', 'gold-dim': '#8c6d38', 'gold-hi': '#e2c48a',
  ink: '#eae3d2', 'ink-2': '#b8a684', 'ink-3': '#8a7857', danger: '#c0634b',
} as const;

/** Rahmen-Maße und Bühnen-Versatz stehen im schlanken Modul `editorLooks.ts` (das Spiel braucht sie vor dem Laden des Editors) */
export { EDITOR_FRAME, editorStageShift } from './editorLooks';

const svg = (body: string, fill = false) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** Zeichen des Themes (Linien, 24 × 24, Farbe = Schriftfarbe) */
export const ICON = {
  face: svg('<path d="M12 3c-4 0-6.6 3-6.6 7.4 0 5.200 3 10.600 6.600 10.600s6.600-5.400 6.600-10.600C18.600 6 16 3 12 3z"/><path d="M8.800 10.800h1.800M13.400 10.800h1.800M9.800 15.800c1.300.9 3.100.9 4.400 0M12 11.500v2.300"/>'),
  eye: svg('<path d="M2.500 12.500S6 6.500 12 6.500s9.500 6 9.500 6-3.500 6-9.500 6-9.500-6-9.500-6z"/><circle cx="12" cy="12.500" r="2.800"/><path d="M6.500 5.500c1.600-1.300 3.500-2 5.500-2M16.500 4.200l-1.300 2.600"/>'),
  hair: svg('<path d="M6 11.500C6 7 8.500 4 12 4s6 3 6 7.500"/><path d="M6 11.500c1.800-.4 3.200-1.700 3.800-3.500 1.600 1.900 4.600 3.100 8.200 3.500"/><path d="M7 13c.200 4.800 2.200 8 5 8s4.800-3.200 5-8"/><path d="M9.300 16.300c.8 1.500 1.700 2.200 2.700 2.200s1.900-.7 2.700-2.200"/>'),
  body: svg('<circle cx="12" cy="4.600" r="2.300"/><path d="M6.300 9.800c1.900-1.300 9.500-1.300 11.400 0l-1.300 6.700h-2.200l-.5 5h-3.400l-.5-5H7.600z"/>'),
  coat: svg('<path d="M9 3.500L4 6.300l1.800 4 1.700-.9v11.100h9V9.400l1.700.9 1.800-4-5-2.800c-.4 1.400-1.500 2.300-3 2.300s-2.600-.9-3-2.300z"/><path d="M12 5.800v14.700"/>'),
  blades: svg('<path d="M4.500 4l10.200 10.200M12.300 16.600l4.300-4.300M15.600 15.600l3.900 3.900"/><path d="M19.500 4L9.300 14.200M11.700 16.600l-4.300-4.300M8.400 15.600l-3.900 3.900"/>'),
  chest: svg('<path d="M4 11V8.500A3.500 3.500 0 0 1 7.500 5h9A3.500 3.500 0 0 1 20 8.500V11M4 11h16v8H4zM10 11v2.500a2 2 0 0 0 4 0V11M7 19v1.500M17 19v1.500"/>'),
  turnL: svg('<path d="M4.500 12a7.500 7.500 0 1 0 2.400-5.500"/><path d="M4.300 4.300v4.400h4.400"/>'),
  turnR: svg('<path d="M19.500 12a7.500 7.500 0 1 1-2.400-5.500"/><path d="M19.700 4.300v4.400h-4.400"/>'),
  spin: svg('<path d="M12 4.500a7.500 7.500 0 0 1 7.300 5.700M12 19.500a7.500 7.500 0 0 1-7.300-5.700"/><path d="M19.700 5.800v4.600h-4.600M4.300 18.200v-4.600h4.600"/>'),
  plus: svg('<path d="M12 5.500v13M5.500 12h13"/>'),
  minus: svg('<path d="M5.500 12h13"/>'),
  dice: svg('<rect x="4" y="4" width="16" height="16" rx="2.600"/><path d="M8.600 8.600h.01M15.400 15.400h.01M12 12h.01M15.400 8.600h.01M8.600 15.400h.01" stroke-width="2.400"/>'),
  reset: svg('<path d="M5 12.200a7 7 0 1 1 2.200 5.100"/><path d="M4.600 18.400v-4.600h4.600"/>'),
  back: svg('<path d="M10.500 6l-6 6 6 6M4.500 12h15"/>'),
  prev: svg('<path d="M14.500 5.500L8 12l6.500 6.500"/>'),
  anchor: svg('<circle cx="12" cy="5" r="2"/><path d="M12 7v13.500M8 10.500h8M4.800 14.500c0 3.300 3.200 6 7.200 6s7.200-2.700 7.200-6M3.800 16l1-1.800 1.600 1.300M20.200 16l-1-1.800-1.600 1.300"/>'),
  check: svg('<path d="M5 12.500l4.500 4.500L19 7.500"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>'),
} as const;
export type IconId = keyof typeof ICON;

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Abschnitt: kleine Überschrift mit Haarlinie, darunter der Inhalt */
export function themeSection(label: string, html: string): string {
  return `<section class="skt-sec"><h3 class="skt-lab">${attr(label)}</h3>${html}</section>`;
}

export interface ThemeSliderOpts {
  label: string;
  min: number; max: number; step: number; value: number;
  /** Text rechts (z. B. „62 %“) */
  out: string;
  /** Daten-Attribute des Eingabefelds (ohne `data-`) */
  data: Record<string, string | number>;
  /** beschriftete Enden unter der Bahn */
  ends?: readonly [string, string] | null;
  /** Füllung von der Mitte aus (beidseitige Regler) */
  mid?: boolean;
}

/** Füllstand der Regler-Bahn in Prozent (auch für die Nachführung beim Ziehen) */
export function sliderFill(value: number, min: number, max: number): string {
  return `${Math.round(((value - min) / Math.max(1e-9, max - min)) * 1000) / 10}%`;
}

/** Regler im Theme: Beschriftung, Bahn mit Bernstein-Füllung, Messing-Raute, Wert rechts */
export function themeSlider(o: ThemeSliderOpts): string {
  const data = Object.entries(o.data).map(([k, v]) => ` data-${k}="${attr(String(v))}"`).join('');
  const ends = o.ends ? `<span class="skt-ends"><i>${attr(o.ends[0])}</i><i>${attr(o.ends[1])}</i></span>` : '';
  return `<label class="skt-slider"><span>${attr(o.label)}</span><span class="skt-track"><input type="range"${o.mid ? ' class="mid"' : ''} min="${o.min}" max="${o.max}" step="${o.step}" value="${o.value}" style="--v:${sliderFill(o.value, o.min, o.max)}"${data} aria-label="${attr(o.label)}">${ends}</span><output>${attr(o.out)}</output></label>`;
}

/** Schaltgruppe (ein Wert aktiv): Knöpfe mit `data-<attr>="…" data-v="id"` */
export function themeSegment(caption: string, key: string, kind: string, items: readonly { id: string; label: string; title?: string }[], cur: string | null): string {
  return `<div class="skt-seg" role="group" aria-label="${attr(caption)}">${items.map((b) => `<button data-${key}="${attr(kind)}" data-v="${attr(b.id)}" aria-pressed="${b.id === cur}"${b.title ? ` title="${attr(b.title)}" aria-label="${attr(b.title)}"` : ''}>${attr(b.label)}</button>`).join('')}</div>`;
}
