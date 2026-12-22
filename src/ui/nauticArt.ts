// Etappe 5.0b · Bildbausteine des Nautik-Designs (rein, ohne DOM): Schiffs-Silhouetten je Klasse, Posten-Wappen, Kompassrose,
// Messing-Ecken und Status-Siegel als Inline-SVG-Text. Kein WebGL, keine Bilddateien: alles skaliert mit der Schrift und färbt sich über
// `currentColor` bzw. CSS-Variablen (`ui/css/crew.css`). Gebraucht von Hafenmeister, Kartentisch, Taverne, Enter-Übersicht und HUD.

import type { OfficerRole } from '../crew/crewTypes';

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();

/** Masten je Klasse (Schaluppe … Leviathan) */
export const SHIP_MASTS: readonly number[] = [1, 2, 2, 3, 3, 3, 4];
/** Stückpforten je Seite in der Silhouette */
export const SHIP_PORTS: readonly number[] = [2, 3, 4, 5, 6, 7, 8];
/** Rumpflänge der Silhouette (Einheiten im 160 × 90-Feld) */
export const SHIP_LEN: readonly number[] = [70, 82, 94, 106, 118, 130, 146];

/**
 * Seitenansicht eines Schiffs der Klasse `cls` (0 … 6): Rumpf mit Deckssprung und Achterkastell, Stückpforten, Masten mit Rahsegeln, Wimpel.
 * `ports` = sichtbare Pforten (z. B. Kanonen-Stufe), Standard = alle der Klasse. Feld 160 × 90, Wasserlinie bei y = 74.
 */
export function shipSilhouette(cls: number, opts: { ports?: number; cls?: string; title?: string } = {}): string {
  const c = Math.max(0, Math.min(6, Math.round(cls)));
  const L = SHIP_LEN[c];
  const x0 = 80 - L / 2, x1 = 80 + L / 2;
  const deck = 60 - c * 0.9;
  const castle = 5 + c * 0.6;
  const hull = `M${f1(x0)} ${f1(deck - castle)} L${f1(x0 + L * 0.22)} ${f1(deck - castle)} L${f1(x0 + L * 0.25)} ${f1(deck)} L${f1(x1 - L * 0.14)} ${f1(deck)} `
    + `L${f1(x1 + 2)} ${f1(deck - 4)} Q${f1(x1 - 3)} 70 ${f1(x1 - L * 0.2)} 75 L${f1(x0 + L * 0.1)} 75 Q${f1(x0 + 1)} 70 ${f1(x0)} ${f1(deck - castle)}Z`;
  const nP = Math.max(0, Math.min(SHIP_PORTS[c], opts.ports ?? SHIP_PORTS[c]));
  const portSpan = L * 0.56, px0 = x0 + L * 0.26;
  let ports = '';
  for (let i = 0; i < nP; i++) {
    const x = px0 + (SHIP_PORTS[c] > 1 ? (portSpan * i) / (SHIP_PORTS[c] - 1) : portSpan / 2);
    ports += `<rect x="${f1(x - 1.6)}" y="${f1(deck + 4.5)}" width="3.2" height="2.6" rx="0.4"/>`;
  }
  const masts = SHIP_MASTS[c];
  const mx0 = x0 + L * 0.3, mx1 = x1 - L * 0.24;
  let rig = '';
  for (let m = 0; m < masts; m++) {
    const x = masts === 1 ? (mx0 + mx1) / 2 : mx0 + ((mx1 - mx0) * m) / (masts - 1);
    const main = masts === 1 || m === Math.floor((masts - 1) / 2) + (masts === 4 ? 1 : 0);
    const h = (main ? 50 : 42) + c * 1.6;
    const top = deck - h;
    rig += `<line class="mast" x1="${f1(x)}" y1="${f1(deck)}" x2="${f1(x)}" y2="${f1(top)}"/>`;
    const w = 13 + c * 1.4 - (m === masts - 1 && masts > 1 ? 2 : 0);
    const tiers = c >= 3 ? 3 : 2;
    for (let k = 0; k < tiers; k++) {
      const yb = deck - 5 - k * (h - 8) / tiers, yt = yb - (h - 12) / tiers + 1.5;
      const wb = w * (1 - k * 0.18), wt = wb * 0.82;
      rig += `<path class="sail" d="M${f1(x - wt / 2)} ${f1(yt)} L${f1(x + wt / 2)} ${f1(yt)} Q${f1(x + wb / 2 + 1.2)} ${f1((yt + yb) / 2)} ${f1(x + wb / 2)} ${f1(yb)} L${f1(x - wb / 2)} ${f1(yb)} Q${f1(x - wb / 2 + 1.2)} ${f1((yt + yb) / 2)} ${f1(x - wt / 2)} ${f1(yt)}Z"/>`;
    }
    if (main) rig += `<path class="pennant" d="M${f1(x)} ${f1(top)} L${f1(x + 9)} ${f1(top + 1.6)} L${f1(x)} ${f1(top + 3.2)}Z"/>`;
  }
  // Bugspriet und Klüver (nur als Linie, keine Vorsegel)
  const sprit = `<line class="mast" x1="${f1(x1 - 2)}" y1="${f1(deck - 3)}" x2="${f1(x1 + 12 + c)}" y2="${f1(deck - 10 - c * 0.6)}"/>`;
  const title = opts.title ? `<title>${opts.title.replace(/[<&>]/g, '')}</title>` : '';
  return `<svg class="nx-ship${opts.cls ? ` ${opts.cls}` : ''} c${c}" viewBox="0 0 170 90" role="img" aria-hidden="${opts.title ? 'false' : 'true'}">${title}`
    + `<path class="wake" d="M4 78 Q40 74 80 78 T160 77"/>${rig}${sprit}<path class="hull" d="${hull}"/><g class="ports">${ports}</g></svg>`;
}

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
