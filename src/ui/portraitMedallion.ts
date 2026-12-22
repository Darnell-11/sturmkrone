// Etappe 5.0b · Porträt-Medaillons der Offiziere: ein kleines Brustbild je Offizier, live auf einer 2D-Leinwand gemalt (kein WebGL, keine
// Bilddatei, kein Shader) und als Daten-URL zwischengespeichert. Haut, Haar, Bart, Kleidung und Hut kommen aus denselben Daten wie die
// 3D-Figur (`OfficerDef` + `OFFICER_WEAR`), der Rahmen trägt die Seltenheit. Wappen des Postens und Sterne liegen als SVG/HTML darüber.
// Speicher: höchstens `PORTRAIT_BUDGET` Bytes im Cache (älteste fallen heraus), gemessen über `portraitStats`.

import type { OfficerDef } from '../crew/crewOfficers';
import { CREW_BARE_HAIR, OFFICER_WEAR } from '../crew/crewLooks';
import { RARITY_INFO } from '../crew/crewData';
import { SKIN_TONES } from '../data/characterParts';
import type { OfficerRole } from '../crew/crewTypes';
import { crestSvg, starRow } from './nauticArt';
import { esc } from './dom';

/** Kantenlänge der gemalten Porträts (Pixel) */
export const PORTRAIT_PX = 112;
/** Obergrenze des Caches (Bytes der Daten-URLs) */
export const PORTRAIT_BUDGET = 2 * 1024 * 1024;

const cache = new Map<string, string>();
export const portraitStats = { painted: 0, bytes: 0, evicted: 0 };

function shade(hex: string, k: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

/** Brustbild auf eine Leinwand malen (rein über die 2D-Schnittstelle; testbar mit einer Attrappe) */
export function paintPortrait(ctx: CanvasRenderingContext2D, d: OfficerDef, S = PORTRAIT_PX): void {
  const w = OFFICER_WEAR[d.rarity], r = RARITY_INFO[d.rarity];
  const c = S / 2, u = S / 112;
  const skin = SKIN_TONES[Math.max(0, Math.min(SKIN_TONES.length - 1, d.skin))];
  ctx.clearRect(0, 0, S, S);
  ctx.save();
  // Grund: Kerzenlicht in der Farbe der Seltenheit über Rauchholz
  ctx.beginPath(); ctx.arc(c, c, 50 * u, 0, Math.PI * 2); ctx.closePath();
  const bg = ctx.createRadialGradient(c, c * 0.62, 4 * u, c, c, 52 * u);
  bg.addColorStop(0, shade(r.glow, -0.35)); bg.addColorStop(0.55, shade(r.wax, -0.62)); bg.addColorStop(1, '#130f0c');
  ctx.fillStyle = bg; ctx.fill();
  ctx.clip();
  // Seekarten-Linien im Hintergrund
  ctx.strokeStyle = 'rgba(241,213,144,0.10)'; ctx.lineWidth = 1 * u;
  for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc(c + 26 * u, c - 30 * u, i * 18 * u, 0, Math.PI * 2); ctx.stroke(); }
  // langes Haar hinter dem Kopf
  const longHair = d.female || d.hair.includes('mane') || d.hair.includes('long') || d.hair.includes('halfup');
  if (longHair) {
    ctx.fillStyle = shade(d.hairColor, -0.1);
    ctx.beginPath(); ctx.ellipse(c, 60 * u, 20 * u, 30 * u, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Schultern im Rock, Revers in der Akzentfarbe, Hemd im V
  ctx.fillStyle = w.coat;
  ctx.beginPath(); ctx.ellipse(c, 118 * u, 46 * u, 36 * u, 0, Math.PI, 0); ctx.lineTo(c + 46 * u, S); ctx.lineTo(c - 46 * u, S); ctx.fill();
  ctx.fillStyle = '#E8DCC0';
  ctx.beginPath(); ctx.moveTo(c - 11 * u, 86 * u); ctx.lineTo(c + 11 * u, 86 * u); ctx.lineTo(c, 106 * u); ctx.closePath(); ctx.fill();
  ctx.fillStyle = w.accent;
  ctx.beginPath(); ctx.moveTo(c - 12 * u, 85 * u); ctx.lineTo(c - 3 * u, 108 * u); ctx.lineTo(c - 18 * u, 100 * u); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(c + 12 * u, 85 * u); ctx.lineTo(c + 3 * u, 108 * u); ctx.lineTo(c + 18 * u, 100 * u); ctx.closePath(); ctx.fill();
  // Hals und Kopf
  ctx.fillStyle = shade(skin, -0.18);
  ctx.fillRect(c - 6 * u, 66 * u, 12 * u, 20 * u);
  const hg = ctx.createRadialGradient(c - 5 * u, 46 * u, 2 * u, c, 52 * u, 20 * u);
  hg.addColorStop(0, shade(skin, 0.12)); hg.addColorStop(1, shade(skin, -0.16));
  ctx.fillStyle = hg;
  ctx.beginPath(); ctx.ellipse(c, 52 * u, (d.female ? 13.5 : 15) * u, 18 * u, 0, 0, Math.PI * 2); ctx.fill();
  // Haar oben
  ctx.fillStyle = d.hairColor;
  ctx.beginPath(); ctx.ellipse(c, 42 * u, 15.5 * u, 10 * u, 0, Math.PI, 0); ctx.fill();
  // Bart
  const beard = d.female ? 'keiner' : d.beard;
  ctx.fillStyle = d.hairColor;
  if (beard === 'vollbart') { ctx.beginPath(); ctx.ellipse(c, 60 * u, 14 * u, 13 * u, 0, 0.1, Math.PI - 0.1); ctx.fill(); }
  else if (beard === 'kinnbart') { ctx.beginPath(); ctx.moveTo(c - 4 * u, 64 * u); ctx.lineTo(c + 4 * u, 64 * u); ctx.lineTo(c, 73 * u); ctx.fill(); }
  else if (beard === 'schnurrbart') { ctx.fillRect(c - 6.5 * u, 59 * u, 13 * u, 2.4 * u); }
  else if (beard === 'koteletten') { ctx.fillRect(c - 15 * u, 46 * u, 3.2 * u, 14 * u); ctx.fillRect(c + 11.8 * u, 46 * u, 3.2 * u, 14 * u); }
  else if (beard === 'stoppeln') { ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.ellipse(c, 60 * u, 13 * u, 10 * u, 0, 0.15, Math.PI - 0.15); ctx.fill(); ctx.globalAlpha = 1; }
  // Augen, Brauen, Narbe (Legendär, Mythisch)
  ctx.fillStyle = '#1a1210';
  ctx.beginPath(); ctx.arc(c - 5.5 * u, 51 * u, 1.5 * u, 0, Math.PI * 2); ctx.arc(c + 5.5 * u, 51 * u, 1.5 * u, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = shade(d.hairColor, -0.2); ctx.lineWidth = 1.6 * u;
  ctx.beginPath(); ctx.moveTo(c - 9 * u, 46.5 * u); ctx.lineTo(c - 2.5 * u, 47 * u); ctx.moveTo(c + 2.5 * u, 47 * u); ctx.lineTo(c + 9 * u, 46.5 * u); ctx.stroke();
  if (d.rarity === 'legendaer' || d.rarity === 'mythisch') {
    ctx.strokeStyle = 'rgba(120,40,30,0.7)'; ctx.lineWidth = 1.2 * u;
    ctx.beginPath(); ctx.moveTo(c + 8 * u, 43 * u); ctx.lineTo(c + 4 * u, 57 * u); ctx.stroke();
  }
  // Kopfbedeckung: Kopftuch (Gewöhnlich) oder Dreispitz mit Borte
  const hat = CREW_BARE_HAIR.includes(d.hair) ? 'keiner' : w.hat;
  if (hat === 'bandana') {
    ctx.fillStyle = '#8A2A1E';
    ctx.beginPath(); ctx.ellipse(c, 40 * u, 16 * u, 9 * u, 0, Math.PI, 0); ctx.fill();
    ctx.beginPath(); ctx.moveTo(c + 14 * u, 40 * u); ctx.lineTo(c + 24 * u, 46 * u); ctx.lineTo(c + 19 * u, 37 * u); ctx.fill();
  } else if (hat === 'dreispitz') {
    ctx.fillStyle = w.hatColor;
    ctx.beginPath(); ctx.moveTo(c - 27 * u, 38 * u); ctx.quadraticCurveTo(c, 22 * u, c + 27 * u, 38 * u); ctx.quadraticCurveTo(c, 31 * u, c - 27 * u, 38 * u); ctx.fill();
    ctx.beginPath(); ctx.ellipse(c, 31 * u, 14 * u, 9 * u, 0, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = w.accent; ctx.lineWidth = (d.rarity === 'legendaer' || d.rarity === 'mythisch' ? 2 : 1.2) * u;
    ctx.beginPath(); ctx.moveTo(c - 26 * u, 37.5 * u); ctx.quadraticCurveTo(c, 30.5 * u, c + 26 * u, 37.5 * u); ctx.stroke();
    if (d.rarity === 'legendaer' || d.rarity === 'mythisch') {
      ctx.strokeStyle = d.rarity === 'mythisch' ? '#E8C25A' : '#F4F0E6'; ctx.lineWidth = 2.2 * u;
      ctx.beginPath(); ctx.moveTo(c + 8 * u, 26 * u); ctx.quadraticCurveTo(c + 22 * u, 14 * u, c + 30 * u, 20 * u); ctx.stroke();
    }
  }
  ctx.restore();
  // Rahmen: Seltenheits-Ring mit Messing-Innenring und Nieten
  const rg = ctx.createLinearGradient(0, 0, S, S);
  rg.addColorStop(0, shade(r.glow, 0.15)); rg.addColorStop(0.5, r.wax); rg.addColorStop(1, shade(r.wax, -0.45));
  ctx.lineWidth = 5 * u; ctx.strokeStyle = rg;
  ctx.beginPath(); ctx.arc(c, c, 51.5 * u, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 1.4 * u; ctx.strokeStyle = '#C9A052';
  ctx.beginPath(); ctx.arc(c, c, 48.3 * u, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#F1D590';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    ctx.beginPath(); ctx.arc(c + Math.cos(a) * 51.5 * u, c + Math.sin(a) * 51.5 * u, 1.3 * u, 0, Math.PI * 2); ctx.fill();
  }
}

/** Daten-URL des Porträts (gecacht; ohne DOM leer) */
export function portraitUrl(d: OfficerDef): string {
  const hit = cache.get(d.id);
  if (hit !== undefined) { cache.delete(d.id); cache.set(d.id, hit); return hit; }
  if (typeof document === 'undefined') return '';
  const cv = document.createElement('canvas');
  cv.width = cv.height = PORTRAIT_PX;
  const ctx = cv.getContext('2d');
  if (!ctx) return '';
  paintPortrait(ctx, d);
  let url = cv.toDataURL('image/webp', 0.86);
  if (!url.startsWith('data:image/webp')) url = cv.toDataURL('image/png');
  cache.set(d.id, url);
  portraitStats.painted++;
  portraitStats.bytes += url.length;
  while (portraitStats.bytes > PORTRAIT_BUDGET && cache.size > 1) {
    const [k, v] = cache.entries().next().value as [string, string];
    cache.delete(k);
    portraitStats.bytes -= v.length;
    portraitStats.evicted++;
  }
  return url;
}

/** Größe des Medaillons */
export type MedalSize = 'sm' | 'md' | 'lg' | 'xl';

/** Medaillon als HTML: Porträt im Seltenheits-Rahmen, Posten-Wappen unten rechts, Sterne darunter; `wounded` graut ab */
export function medallionHtml(d: OfficerDef | null | undefined, o: { stars?: number; size?: MedalSize; role?: OfficerRole | null; wounded?: boolean; level?: number } = {}): string {
  if (!d) return `<span class="nx-medal empty ${o.size ?? 'md'}" aria-hidden="true"><i>+</i></span>`;
  const r = RARITY_INFO[d.rarity];
  const url = portraitUrl(d);
  const img = url ? `<img src="${url}" alt="" draggable="false">` : `<b class="init">${esc(d.name.charAt(0))}</b>`;
  const crest = o.role === null ? '' : `<span class="mc">${crestSvg(o.role ?? d.role)}</span>`;
  const lv = o.level ? `<span class="ml">${o.level}</span>` : '';
  const st = o.stars ? starRow(o.stars) : '';
  return `<span class="nx-medal r-${d.rarity} ${o.size ?? 'md'}${o.wounded ? ' hurt' : ''}" style="--rc:${r.wax};--rg:${r.glow}" title="${esc(d.name)}">${img}${crest}${lv}${st}</span>`;
}
