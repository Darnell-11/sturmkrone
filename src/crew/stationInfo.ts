// Patch 5.0a-4 · Hinweis-Karte der Crew-Leiste (F1 – F5 und Freiwache): Titel, Aufgabe, Bonus der Matrosen JETZT, Offiziers-Bonus,
// Vorschau „+1 Mann“, Status (Feld-Reparatur bzw. Kampfsperre, Eimer-Liter) und Bedienung. Rein (kein DOM, kein three.js) und testbar;
// die Leiste (`Hud.setCrewOrders`) zeichnet die Zeilen nur.
import type { CrewOrder } from './crewData';
import { STATION_CAP, stationShare } from './crewStations';

/** Zeilen einer Hinweis-Karte */
export interface StationInfo {
  title: string;
  task: string;
  /** Wirkung der Matrosen gerade jetzt, z. B. „Matrosen (3/4): +30 % Nachladetempo · +13 % Präzision“ */
  bonus: string;
  /** Offiziers-Bonus (leer = kein Offizier zuständig an Bord) */
  officer: string;
  /** Vorschau mit einem Mann mehr */
  next: string;
  /** Zustand (Feld-Reparatur aktiv, Kampfsperre, Eimer-Liter …) */
  status: string;
  /** true = Status ist eine Warnung (Kampfsperre), die Karte färbt ihn glutrot */
  warn: boolean;
  controls: string;
}

/** Was die Karte über das Schiff wissen muss (alles Zahlen, kein Spielzustand) */
export interface StationInfoCtx {
  /** Restzeit der Kampfsperre der Feld-Reparatur (s; 0 = frei) */
  lock: number;
  /** Liter je Eimerwurf und Fassungsvermögen der Bilge */
  bucketL: number;
  volumeL: number;
  /** offene Lecks (F2 flickt dann zuerst) */
  openLeaks: number;
  /** Feld-Reparatur bei voller Station (% je Minute; Rumpf F2, Tuch F4) */
  fieldHull: number;
  fieldSail: number;
}

export const STATION_TITLE: Record<CrewOrder, { title: string; task: string }> = {
  feuer: { title: 'Kanonen-Mannschaft', task: 'Lädt & feuert offene Breitseiten' },
  schaden: { title: 'Zimmerleute', task: 'Flickt Lecks mit Planken, bessert ohne Lecks den Rumpf aus' },
  eimer: { title: 'Eimerkette', task: 'Schöpft die Bilge und gießt das Wasser über die Reling' },
  segel: { title: 'Segel-Mannschaft', task: 'Setzt, refft und trimmt das Tuch, flickt Risse im Segel' },
  entern: { title: 'Entertrupp', task: 'Stürmt beim Entern über Planke oder Leiter mit an Bord' },
};

/** Bedienung (Maus; Tasten stehen am Knopf) */
export const STATION_CONTROLS = 'Linksklick +1 · Rechtsklick −1 · Doppelklick: alle Mann · G halten: Befehlsrad';

const pct = (x: number) => `${Math.round(x * 100)} %`;
const num = (x: number, d = 2) => x.toFixed(d).replace('.', ',');

/** Wirkung der Matrosen bei Anteil `s` (ohne Offizier) als kurze Liste */
function effect(st: CrewOrder, s: number, ctx: StationInfoCtx): string {
  const C = STATION_CAP;
  if (st === 'feuer') return `+${pct(C.feuer.reload * s)} Nachladetempo · +${pct(C.feuer.precision * s)} Präzision`;
  if (st === 'segel') return `+${pct(C.segel.sailSet * s)} Segel setzen · +${pct(C.segel.turn * s)} Wenden · +${pct(C.segel.speed * s)} Fahrt`;
  if (st === 'schaden') return `Flicktempo ${pct(s)} · Rumpf bis ${num(ctx.fieldHull * s)} %/min`;
  if (st === 'eimer') return `Schöpftempo ${pct(s)} · je Wurf ${ctx.bucketL} L`;
  return `−${pct(C.entern.boardLoss * s)} Enterverluste`;
}

/** Anteil einer Bilge, den ein Eimerwurf hebt (Prozent, eine Nachkommastelle; unter 2 % zwei) */
export function bucketShare(bucketL: number, volumeL: number): string {
  const p = (bucketL / Math.max(1, volumeL)) * 100;
  return `${num(p, p < 2 ? 2 : 1)} %`;
}

/** Hinweis-Karte einer Station: `n` Matrosen bei Soll `opt`, `officer` = fertige Offiziers-Zeile (leer = keiner) */
export function stationInfo(st: CrewOrder, n: number, opt: number, officer: string, ctx: StationInfoCtx): StationInfo {
  const t = STATION_TITLE[st];
  const s = stationShare(n, opt), s1 = stationShare(n + 1, opt);
  const bonus = n > 0 ? `Matrosen (${n}/${opt}): ${effect(st, s, ctx)}` : `Matrosen (0/${opt}): unbesetzt – keine Wirkung`;
  const next = s1 > s + 1e-6 ? `+1 Mann → ${effect(st, s1, ctx)}` : `Soll erreicht – ein weiterer Mann bringt hier nichts mehr`;
  let status = '', warn = false;
  const lock = Math.ceil(Math.max(0, ctx.lock));
  if (st === 'schaden' || st === 'segel') {
    if (lock > 0) { status = `Kampfsperre: ${lock}s – Feld-Reparatur ruht${st === 'schaden' ? ' (Lecks flicken läuft weiter)' : ''}`; warn = true; }
    else if (st === 'schaden' && ctx.openLeaks > 0) status = `Lecks zuerst: ${ctx.openLeaks} offen`;
    else status = n > 0 ? 'Feld-Reparatur aktiv' : 'Feld-Reparatur bereit (niemand an der Station)';
  } else if (st === 'eimer') status = `1 Eimer = ${ctx.bucketL} L (${bucketShare(ctx.bucketL, ctx.volumeL)} Bilge)`;
  else if (st === 'feuer') status = n > 0 ? 'Geschütze bemannt' : 'Geschütze ohne Mannschaft – Nachladen im Grundtempo';
  else status = n > 0 ? `${n} Mann gehen beim Entern mit hinüber` : 'Beim Entern geht niemand mit hinüber';
  return { title: t.title, task: t.task, bonus, officer, next, status, warn, controls: STATION_CONTROLS };
}

/** Hinweis-Karte der Freiwache */
export function freeInfo(free: number, hands: number): StationInfo {
  return {
    title: 'Freiwache', task: 'Ruht, hält Ausguck und springt ein, wo Hände fehlen',
    bonus: `${free} von ${hands} Matrosen frei`, officer: '',
    next: free > 0 ? 'Ein Linksklick auf eine Station holt den nächsten Mann von hier' : 'Alle Hände sind eingeteilt – ein Rechtsklick auf eine Station gibt einen frei',
    status: free > 0 ? 'Freie Matrosen arbeiten nicht an den Stationen' : 'Keine Reserve', warn: false, controls: STATION_CONTROLS,
  };
}
