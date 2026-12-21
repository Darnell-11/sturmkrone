// Etappe 5.0a · Admin-Werkzeuge „Crew & Gacha“ (rein, ohne three.js): Briefe und Schmuck, volle Elite-Crew, Moral, Verwundung, Gefallene,
// ablaufende Verträge. Die Welt-Seite (Leck in Zone 3, Spieler-Simulator) liegt in `Game.adminCrew`.

import { CREW_ECON, RARITY_INFO, TRINKET_SLOTS } from './crewData';
import { OFFICER_DEFS } from './crewOfficers';
import {
  autoPost, fitSailors, grantOfficer, hireSailor, killSailor, makeTrinket, openSlots, postedOfficers, serving, woundOfficer, woundSailor,
} from './crewRules';
import type { CrewRarity, CrewRoster } from './crewTypes';

/** +100 Goldene Kaperbriefe und ein Schmuck-Set (je Platz ein Mythisches und ein Legendäres Stück) */
export function adminLetters(r: CrewRoster): string {
  r.letters += 100;
  for (const slot of TRINKET_SLOTS) for (const rar of ['mythisch', 'legendaer'] as CrewRarity[]) r.trinkets.push(makeTrinket(r, slot, rar));
  return `+100 Goldene Kaperbriefe und ${TRINKET_SLOTS.length * 2} Schmuckstücke (Mythisch und Legendär je Platz).`;
}

/** Alle Mythischen und Legendären an Bord (Deckel-Stufe, ★5), Posten automatisch besetzt, alle Matrosen-Plätze voll und gesund */
export function adminElite(r: CrewRoster, tier: number): string {
  let n = 0;
  for (const d of OFFICER_DEFS) {
    if (d.rarity !== 'mythisch' && d.rarity !== 'legendaer') continue;
    grantOfficer(r, d.id);
    const o = r.officers.find((x) => x.def === d.id);
    if (!o) continue;
    o.level = RARITY_INFO[d.rarity].cap; o.xp = 0; o.stars = 5; o.woundedUntil = 0;
    n++;
  }
  r.posts = r.posts.map(() => null);
  autoPost(r, tier);
  const fill = adminFillSailors(r, tier);
  return `${n} Elite-Offiziere (Stufe am Deckel, ★5) an Bord, ${postedOfficers(r, tier).length} Posten besetzt, ${fill} Matrosen angeheuert.`;
}

/** Matrosen-Plätze der Klasse voll und gesund (Gefallene ersetzt); liefert die Zahl neuer Matrosen */
export function adminFillSailors(r: CrewRoster, tier: number): number {
  let hired = 0;
  for (const s of r.sailors) if (s.state === 'verwundet') { s.state = 'fit'; s.woundedUntil = 0; }
  for (let i = 0; i < 20 && openSlots(r, tier) > 0; i++) { if (!hireSailor(r, tier)) break; hired++; }
  for (const s of serving(r)) s.contract = Math.max(s.contract, CREW_ECON.contractDays);
  return hired;
}

/** Moral auf Legendär (driftet danach langsam zur Grundmoral) */
export function adminMorale(r: CrewRoster): string {
  r.morale = 100;
  return 'Moral auf Legendär (100) – sie sinkt langsam zur Grundmoral zurück.';
}

/** Test: ein Offizier auf Posten und ein Matrose verwundet */
export function adminWound(r: CrewRoster, tier: number, t: number): string {
  const p = postedOfficers(r, tier).find((x) => x.o.woundedUntil <= t);
  const until = p ? woundOfficer(r, tier, p.o.uid, t) : 0;
  const s = fitSailors(r, tier)[0];
  if (s) woundSailor(r, tier, s, t);
  if (!p && !s) return 'Niemand an Bord, der verwundet werden könnte.';
  return `${p ? `${p.d.name} schwer verwundet (${Math.ceil((until - t) / 60)} min)` : 'kein Offizier auf Posten'}${s ? ` · ${s.name} verwundet` : ''}.`;
}

/** Test: ein gesunder Matrose fällt (Posten bleibt leer) */
export function adminFallen(r: CrewRoster, tier: number): string {
  const s = fitSailors(r, tier)[0];
  if (!s) return 'Kein gesunder Matrose an Bord.';
  killSailor(r, s);
  return `${s.name} ist gefallen – der Platz bleibt leer, bis du neu anheuerst.`;
}

/** Test: alle laufenden Verträge enden in rund 20 s Spielzeit (ein See-Tag bricht an) */
export function adminExpire(r: CrewRoster): string {
  const list = serving(r);
  if (!list.length) return 'Keine laufenden Verträge.';
  for (const s of list) s.contract = 1;
  r.dayAcc = Math.max(r.dayAcc, CREW_ECON.seaDay - 20);
  return `${list.length} Verträge laufen in etwa 20 Sekunden aus – „Alle Verträge verlängern“ in der Taverne oder am Kartentisch hält die Leute.`;
}
