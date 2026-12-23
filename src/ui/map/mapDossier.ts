// 6.0 – Inselblatt neben der Karte (rein, nur HTML aus den Nautik-Bausteinen): wem die Insel gehört, was dort wartet, was sie handelt und ob man
// mit der Seekarte hinreisen kann – samt jedem Grund, der gerade dagegen spricht.
import { REGIONS, type IslandDef, type IslandKind } from '../../data/regions';
import { FACTIONS, STANCE_LABEL, marineStance } from '../../data/factions';
import { GOOD_BY_ID, profileOf, type GoodId } from '../../data/economy';
import { MEGA_BY_ID, isMegaId } from '../../data/megaIslands';
import { isTravelPort, type TravelQuote } from '../../world/fastTravel';
import { fmtDist, fmtInt } from '../../core/format';
import { esc } from '../dom';
import { btn, btnRow, chip, facts, kicker } from '../nautical/parts';
import { glyphImg } from './glyphs';
import type { WorldMapData } from './mapMarks';
import type { Waypoint } from './waypoint';

export const KIND_LABEL: Readonly<Record<IslandKind, string>> = {
  town: 'Hafenstadt', harbor: 'Hafen', camp: 'Feindliches Lager', ruin: 'Ruine', quiet: 'Ruhige Insel', treasure: 'Schatzinsel', lighthouse: 'Leuchtturm', boss: 'Boss-Insel',
  marinefort: 'Marine-Festung', citadel: 'Festungsinsel',
};
export interface KaiserInfo { phase: string; guardsDown: number; bastionsDown: number; cooldown: number; wins: number }
export interface DossierOpts { layer: 'world' | 'local'; quote: TravelQuote | null; kaiser: KaiserInfo | null; note?: string; /** ohne Knopf „Ortskarte“ (sie ist schon offen) */ open?: boolean }

const goods = (ids: readonly string[]): string => ids.map((g) => `<span class="mapx-good" data-tip="${esc(GOOD_BY_ID[g]?.n ?? g)}">${glyphImg(g as GoodId)}<em>${esc(GOOD_BY_ID[g]?.n ?? g)}</em></span>`).join('') || '<em>–</em>';

/** Gang der Kaiserschlacht in einem Satz */
export function kaiserLine(k: KaiserInfo | null): string {
  if (!k) return 'Seesperre · Festungsringe · Kaiser';
  if (k.phase === 'seesperre') return `Kaiserliche Seesperre: ${k.bastionsDown} von 2 Ketten-Bastionen und ${k.guardsDown} von 6 Wachschiffen gefallen`;
  if (k.phase === 'festungsringe') return 'Doppelter Festungsring: die Garnison hält noch';
  if (k.phase === 'thron') return 'Der Kaiser erwartet dich im Thronsaal';
  if (k.phase === 'besiegt') return `Besiegt, Rückkehr in ${Math.ceil(k.cooldown / 60)} min`;
  return 'Seesperre · Festungsringe · Kaiser';
}

/** Schnellreise: Preis und alle Sperrgründe */
export function travelHtml(i: Pick<IslandDef, 'id' | 'name'>, q: TravelQuote | null): string {
  if (!q) return '';
  const why = q.reasons.length ? `<ul class="mapx-why">${q.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : '';
  return `<div class="mapx-travel">${btn('Seekarten-Reise', 'travel', { id: i.id, tone: 'gilt', wide: true, icon: 'anchor', disabled: !q.ok, sub: `${fmtInt(q.gold)} Gold · ${q.provisions} Proviant · ${fmtDist(q.dist)}` })}${why}</div>`;
}

export function dossierHtml(d: WorldMapData, i: IslandDef, o: DossierOpts): string {
  const known = d.known(i.id), p = d.markers.player, dist = Math.hypot(i.x - p.x, i.z - p.z), region = REGIONS.find((r) => r.islands.includes(i));
  const act = btnRow(`${o.open === false || !known ? '' : btn('Ortskarte', 'detail', { id: i.id, size: 'sm', icon: 'map' })}${btn('Wegpunkt', 'wpisle', { id: i.id, size: 'sm', icon: 'flag' })}`, 'mapx-act');
  const note = o.note ? `<p class="mapx-note" role="status">${esc(o.note)}</p>` : '';
  if (!known) {
    return `${kicker(i.kaiser ? 'Kaiser-Zitadelle' : i.mega ? 'Großinsel' : 'Unkartiert')}<h3 class="mapx-name">${i.mega || i.kaiser ? esc(i.name) : 'Unentdeckte Insel'}</h3>`
      + `<p class="mapx-info">Nur ein Umriss in Bleistift. Segle bis auf wenige Kabellängen heran oder lege in einem Hafen in der Nähe an, dann trägt der Kartograph sie ein.</p>`
      + facts([['Entfernung', fmtDist(dist)], ...(i.kaiser && i.level ? [['Gefahr', `Stufe ${i.level}`] as const] : [])]) + act + note;
  }
  const own = d.owner ? d.owner(i) : i.factionId ?? null, F = own ? FACTIONS[own] : null, occ = d.occupations?.find((q) => q.id === i.id), sg = d.wars?.sieges.find((s) => s.id === i.id), mk = d.islandMarks.get(i.id), times = d.conquests?.[i.id] ?? 0;
  const mm = isMegaId(i.id) ? MEGA_BY_ID[i.id] : null, stance = marineStance(d.standing?.marine ?? 0);
  const chips = [
    occ ? chip(`In deiner Hand, noch ${occ.text}`, { tone: occ.endgame ? 'bad' : 'ok', dot: true }) : F ? chip(F.name, { color: F.color, dot: true }) : chip('Unabhängig', { dot: true }),
    i.exclave ? chip('Kolonie') : '',
    occ?.endgame ? chip('Rückeroberungs-Flotte unterwegs', { tone: 'bad' }) : '',
    i.marine ? chip(`Marine: ${STANCE_LABEL[stance]}`, { tone: stance === 'feindlich' ? 'bad' : stance === 'verbuendet' ? 'ok' : undefined }) : '',
    d.blockaded?.(i.id) ? chip('Blockade', { tone: 'bad', dot: true, tip: 'Kriegsschiffe riegeln den Hafen ab: alle Preise doppelt, keine Schnellreise.' }) : '',
    mk ? chip(mk === 'quest' ? 'Hier wartet ein Auftrag' : 'Auftrag abgeben', { tone: 'warn', dot: true }) : '',
  ].join('');
  const rows: [string, string][] = [['Entfernung', dist < i.r * 1.2 ? 'du bist hier' : fmtDist(dist)]];
  if (region) rows.push(['Gewässer', esc(region.name)]);
  if (i.level) rows.push(['Gefahr', `Stufe ${i.level}`]);
  if (i.boss) rows.push(['Hier herrscht', esc(i.boss)]);
  if (mm) rows.push([i.kaiser ? 'Kaiser' : 'Kommandant', esc(mm.commander.name)]);
  if (o.kaiser?.wins) rows.push(['Siege', String(o.kaiser.wins)]);
  if (!occ && times > 0) rows.push(['Von dir erobert', `${times}×`]);
  const port = isTravelPort(i.kind) && !i.kaiser, pr = port ? profileOf(i) : null;
  return `${kicker(i.kaiser ? 'Kaiser-Zitadelle' : i.mega ? `Großinsel · ${KIND_LABEL[i.kind]}` : KIND_LABEL[i.kind])}<h3 class="mapx-name">${esc(i.name)}</h3>${mm ? `<p class="mapx-epithet">${esc(mm.title)}</p>` : ''}`
    + `<div class="mapx-chips">${chips}</div><p class="mapx-info">${esc(i.info)}</p>`
    + (i.kaiser ? `<p class="mapx-warn">${esc(kaiserLine(o.kaiser))}</p>` : '')
    + (sg ? `<p class="mapx-warn">${esc(sg.name)}: ${Math.round(sg.progress * 100)} %${sg.points ? ` · ${esc(sg.points)}` : ''}</p>` : '')
    + facts(rows)
    + (mm && !i.kaiser ? `<p class="mapx-dist">${mm.districts.map((x) => esc(x.name)).join(' · ')}</p>` : '')
    + (pr && pr.produce.length + pr.demand.length ? `<div class="mapx-trade"><div><b>Überschuss</b>${goods(pr.produce)}</div><div><b>Bedarf</b>${goods(pr.demand)}</div>${pr.blackMarket ? '<p class="mapx-black">Schwarzmarkt: keine Kontrolle, kein Tarif</p>' : ''}</div>` : '')
    + act + (port && dist >= i.r * 1.2 ? travelHtml(i, o.quote) : '') + note;
}

/** Hinweiszeile zum gesetzten Wegpunkt */
export function waypointHtml(w: Waypoint | null | undefined, p: { x: number; z: number }): string {
  if (!w) return '<p class="mapx-wpnone">Rechtsklick auf die Karte setzt deinen Wegpunkt. Er steht dann im Kompass und als Zeichen in der Welt.</p>';
  return `<div class="mapx-wp">${glyphImg('waypoint')}<span><b>${esc(w.name ?? 'Eigener Wegpunkt')}</b><small>${fmtDist(Math.hypot(w.x - p.x, w.z - p.z))} entfernt</small></span>${btn('Löschen', 'wpclear', { size: 'sm', tone: 'ghost' })}</div>`;
}
