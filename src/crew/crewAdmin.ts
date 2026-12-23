// Etappe 5.0a · Admin-Werkzeuge „Crew & Gacha“ (rein, ohne three.js): Briefe und Schmuck, volle Elite-Crew, Moral, Verwundung, Gefallene,
// ablaufende Verträge. Die Welt-Seite (Leck in Zone 3, Spieler-Simulator) liegt in `Game.adminCrew`.

import { CREW_ECON, GACHA, RARITY_INFO, TRINKET_SLOTS } from './crewData';
import { OFFICER_DEFS } from './crewOfficers';
import {
  autoPost, fitSailors, grantOfficer, pull, type PullResult, hireSailor, killSailor, makeTrinket, officerMaxHp, openSlots, postedOfficers, sailorMaxHp, serving, woundOfficer, woundSailor,
} from './crewRules';
import type { CrewRarity, CrewRoster, Officer } from './crewTypes';

/**
 * 5.0b Admin: Mythische Zeremonie sofort – ein echter Zehnerzug des Goldenen Kaperbriefs (kostenlos), dessen erster Zug über die harte
 * Pity sicher Mythisch ist; Mythische und Legendäre brechen ihr Siegel durch (`brk`). Die Regeln (Wunsch 50/50, Fokus, ★5-Überlauf) gelten unverändert.
 */
export function adminMythicPulls(r: CrewRoster, tier: number): PullResult[] {
  r.pity.gold = GACHA.pity.mythicAt - 1;
  const res = pull(r, 'gold', 10);
  for (const p of res) if (p.rarity === 'mythisch' || p.rarity === 'legendaer') p.brk = true;
  autoPost(r, tier);
  return res;
}

/** 5.0b Admin: ein freier Offizier für die Test-Armada (zuerst ein noch fehlender Epischer, sonst irgendein Epischer als Duplikat) */
export function adminSpareOfficer(r: CrewRoster): Officer | null {
  const free = (o: Officer) => !o.ship && !r.posts.includes(o.uid) && o.hp > 0;
  const d = OFFICER_DEFS.find((x) => x.rarity === 'episch' && !r.officers.some((o) => o.def === x.id)) ?? OFFICER_DEFS.find((x) => x.rarity === 'selten' && !r.officers.some((o) => o.def === x.id));
  if (d) grantOfficer(r, d.id);
  return r.officers.find((o) => (!d || o.def === d.id) && free(o)) ?? r.officers.find(free) ?? null;
}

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
    o.level = RARITY_INFO[d.rarity].cap; o.xp = 0; o.stars = 5; o.woundedUntil = 0; o.hp = officerMaxHp(o);
    n++;
  }
  r.posts = r.posts.map(() => null);
  autoPost(r, tier);
  const fill = adminFillSailors(r, tier);
  return `${n} Elite-Offiziere (Stufe am Deckel, ★5) an Bord, ${postedOfficers(r, tier).length} Posten besetzt, ${fill === 1 ? '1 Matrose' : `${fill} Matrosen`} angeheuert.`;
}

/** Matrosen-Plätze der Klasse voll und gesund (Gefallene ersetzt); liefert die Zahl neuer Matrosen */
export function adminFillSailors(r: CrewRoster, tier: number): number {
  let hired = 0;
  for (const s of r.sailors) if (s.state !== 'gefallen') { s.state = 'fit'; s.woundedUntil = 0; s.hp = sailorMaxHp(s); }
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
  return `${p ? `${p.d.name} schwer verwundet (${Math.ceil((until - t) / 60)} min)` : 'kein Offizier auf Posten'}${s ? ` · ${s.name} angeschlagen (${s.hp}/${sailorMaxHp(s)} HP)` : ''}.`;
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
  return `${list.length === 1 ? '1 Vertrag läuft' : `${list.length} Verträge laufen`} in etwa 20 Sekunden aus – „Alle Verträge verlängern“ in der Taverne oder am Kartentisch hält die Leute.`;
}

/**
 * 5.0a-3 Test „Enter-Übersicht“: wie nach einem harten Enterkampf – ein Offizier verwundet (−45 % HP), einer schwer verwundet, mehrere
 * Matrosen angeschlagen, einer gefallen; dazu 4 Verbände, damit sich das Heilen prüfen lässt. Liefert den Verlauf für die Übersicht.
 */
export function adminBoardScene(r: CrewRoster, tier: number, t: number): { before: Record<string, number>; fallen: string[]; downed: string[] } {
  const before: Record<string, number> = {}, fallen: string[] = [], downed: string[] = [];
  if (!serving(r).length) adminFillSailors(r, tier);
  // erst die Offiziere auf Posten, dann die übrigen; mit nur einem Offizier an Bord wird ein zweiter aus der Taverne geholt
  if (r.officers.length < 2) { const d = OFFICER_DEFS.find((x) => !r.officers.some((o) => o.def === x.id)); if (d) grantOfficer(r, d.id); }
  const posted = postedOfficers(r, tier).map((p) => p.o);
  const offs = [...posted, ...r.officers.filter((o) => !posted.includes(o))];
  for (const o of offs) before[o.uid] = o.hp;
  for (const s of serving(r)) before[s.uid] = s.hp;
  if (offs[0]) offs[0].hp = Math.max(1, Math.round(officerMaxHp(offs[0]) * 0.55));
  if (offs[1]) { woundOfficer(r, tier, offs[1].uid, t); downed.push(OFFICER_DEFS.find((d) => d.id === offs[1].def)?.name ?? 'Offizier'); }
  const list = fitSailors(r, tier);
  const cuts = [0.62, 0.35, 0.8, 0.18, 0.5];
  list.slice(0, cuts.length).forEach((s, i) => { s.hp = Math.max(1, Math.round(sailorMaxHp(s) * cuts[i])); });
  const dead = list[cuts.length];
  if (dead) { killSailor(r, dead); fallen.push(dead.name); }
  r.bandages += 4;
  return { before, fallen, downed };
}
