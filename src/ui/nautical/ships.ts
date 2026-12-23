// Update 6.0 · Schiffe als Bild im Nautik-Design (rein, ohne DOM): Zeichnung der Klasse auf dem Wasser, Status-Marke, Ausbau-Kerben, Restzeit.
// Gemeinsam genutzt von Hafenmeister, Armada-Tisch, Expeditionen, Raid-Planer und Flotten-Plakette. Gestaltung: `ui/css/crew.css` (`.sh-*`).

import type { ShipCard } from '../../fleet/fleetCommand';
import { shipRiss } from './shipRiss';
import { esc } from '../dom';
import { chip } from './parts';

/** Restzeit: „12:04 min“, ab einer Stunde „2 h 5 min“ */
export const mmss = (ms: number): string => { const s = Math.max(0, Math.ceil(ms / 1000)); const m = Math.floor(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m}:${String(s % 60).padStart(2, '0')} min`; };

/** Schiff auf ruhigem Wasser: offene Stückpforten nach der Kanonen-Stufe, Royals und Besan nach der Segel-Stufe */
export function shipArt(s: { cls: number; evo?: { cannonTier: number; sailTier?: number } }, o: { cls?: string; title?: string } = {}): string {
  return `<span class="sh-art${o.cls ? ` ${o.cls}` : ''}">${shipRiss(s.cls, { guns: s.evo?.cannonTier, sails: s.evo?.sailTier, title: o.title })}<i class="sh-sea" aria-hidden="true"></i></span>`;
}

const STATUS_COLOR: Record<ShipCard['status'], string> = { flag: '#f1d590', escort: '#7fb6e8', dock: '#c79a62', expedition: '#6cc3b4', wrecked: '#e2583f' };
export const statusChip = (s: Pick<ShipCard, 'status' | 'statusLabel'>): string => chip(s.statusLabel, { color: STATUS_COLOR[s.status], dot: true });

/** Fünf Kerben einer Ausbaustufe */
export const notches = (tier: number, label = 'Stufe'): string => `<span class="sh-notch" role="img" aria-label="${esc(label)} ${tier} von 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= tier ? 'on' : ''}"></i>`).join('')}</span>`;
