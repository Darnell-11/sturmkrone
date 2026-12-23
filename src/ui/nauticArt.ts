// Etappe 5.0b · Bildbausteine des Nautik-Designs (rein, ohne DOM): Posten-Wappen, Kompassrose,
// Messing-Ecken und Status-Siegel als Inline-SVG-Text. Kein WebGL, keine Bilddateien: alles skaliert mit der Schrift und färbt sich über
// `currentColor` bzw. CSS-Variablen (`ui/css/crew.css`). Gebraucht von Hafenmeister, Kartentisch, Taverne, Enter-Übersicht und HUD.

import type { OfficerRole } from '../crew/crewTypes';

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();

/** Wappen der Posten (24 × 24): gekreuzte Kanonen · Kompassrose · Zimmermannsaxt · Enterklinge · Kelch */
export const CREST_PATHS: Record<OfficerRole, string> = {
  kanonier: '<g transform="rotate(35 12 12)"><rect x="3" y="10" width="15" height="4" rx="1.6"/><circle cx="19" cy="12" r="2.2"/></g><g transform="rotate(-35 12 12)"><rect x="6" y="10" width="15" height="4" rx="1.6"/><circle cx="5" cy="12" r="2.2"/></g><circle cx="12" cy="18.5" r="2.4"/>',
  navigator: '<path d="M12 1.5 L14 10 L22.5 12 L14 14 L12 22.5 L10 14 L1.5 12 L10 10Z"/><circle cx="12" cy="12" r="2.2" class="hole"/>',
  zimmermann: '<rect x="11" y="4" width="2.6" height="18" rx="1" transform="rotate(-20 12 12)"/><path d="M8 3 Q15 1 19 5 L17 10 Q12 7 8 8Z" transform="rotate(-20 12 12)"/>',
  enterer: '<path d="M4 20 Q6 9 19 3 Q12 9 7.5 20Z"/><rect x="2.5" y="18" width="7" height="2.2" rx="1" transform="rotate(-25 6 19)"/><circle cx="4.2" cy="21.6" r="1.4"/>',
  arzt: '<path d="M6 3 L18 3 Q18 11 12 13 Q6 11 6 3Z"/><rect x="11" y="12.5" width="2" height="6"/><path d="M7.5 21 L16.5 21 L15 18.5 L9 18.5Z"/>',
};

/** Ein Posten-Wappen als SVG */
export function crestSvg(role: OfficerRole, cls = 'nx-crest'): string {
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${CREST_PATHS[role] ?? CREST_PATHS.navigator}</svg>`;
}

/** Kompassrose (Wasserzeichen, Kartentisch, Expeditions-Karte) */
export function compassRose(cls = 'nx-rose'): string {
  let ticks = '';
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2, r0 = i % 4 === 0 ? 40 : 43, r1 = 46;
    ticks += `<line x1="${f1(50 + Math.sin(a) * r0)}" y1="${f1(50 - Math.cos(a) * r0)}" x2="${f1(50 + Math.sin(a) * r1)}" y2="${f1(50 - Math.cos(a) * r1)}"/>`;
  }
  return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" class="ring"/><circle cx="50" cy="50" r="33" class="ring thin"/>${ticks}`
    + `<path class="star2" d="M50 18 L54 46 L82 50 L54 54 L50 82 L46 54 L18 50 L46 46Z" transform="rotate(45 50 50)"/>`
    + `<path class="star" d="M50 8 L55 45 L92 50 L55 55 L50 92 L45 55 L8 50 L45 45Z"/><circle cx="50" cy="50" r="3.5" class="hub"/></svg>`;
}

/** Status-Siegel eines Schiffs (Flaggschiff, Eskorte, Dock, Expedition, schwer beschädigt) */
export const STATUS_SEAL: Record<'flag' | 'escort' | 'dock' | 'expedition' | 'wrecked', { glyph: string; tone: string }> = {
  flag: { glyph: '♛', tone: 'gold' },
  escort: { glyph: '⚓', tone: 'blue' },
  dock: { glyph: '⌂', tone: 'wood' },
  expedition: { glyph: '✦', tone: 'teal' },
  wrecked: { glyph: '✕', tone: 'red' },
};

/** Status-Siegel als kleines Wachsrund mit Zeichen und Beschriftung */
export function statusSeal(status: keyof typeof STATUS_SEAL, label: string): string {
  const s = STATUS_SEAL[status];
  return `<span class="nx-status t-${s.tone}"><i aria-hidden="true">${s.glyph}</i>${label.replace(/[<&>]/g, '')}</span>`;
}

/** Messing-Rumpfbalken (0 … 1) mit Kerben bei 25/50/75 % */
export function hullBar(k: number, label = 'Rumpf'): string {
  const v = Math.max(0, Math.min(1, Number.isFinite(k) ? k : 0));
  const tone = v < 0.3 ? 'low' : v < 0.65 ? 'mid' : 'ok';
  return `<span class="nx-bar ${tone}" style="--k:${v.toFixed(3)}" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(v * 100)}"><i></i></span>`;
}

/** Ausbau-Kerben 1 … 5 (Rumpf/Segel/Kanonen) */
export function tierPips(tier: number, max = 5): string {
  let s = '';
  for (let i = 1; i <= max; i++) s += `<i class="${i <= tier ? 'on' : ''}"></i>`;
  return `<span class="nx-pips" aria-label="Stufe ${tier} von ${max}">${s}</span>`;
}

/** Sternreihe ★1 … ★5 */
export const starRow = (n: number): string => `<span class="nx-stars" aria-label="${n} Sterne">${'★'.repeat(Math.max(0, Math.min(5, n)))}<i>${'★'.repeat(Math.max(0, 5 - n))}</i></span>`;
