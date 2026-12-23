// 6.0 – Offiziere ab Episch tragen Socket-Ausrüstung (rein, ohne three.js): Kopf, Schultern und ein Stück nach ihrem Posten. Wenige Teile je
// Güte, damit sich alle Offiziere (und die Spielfigur) dieselben Netze und Karten im `SocketGearPool` teilen; die Grundkleidung bleibt gleich.
import { SOCKET_BY_ID } from './catalog';
import type { CrewRarity, OfficerRole } from '../crew/crewTypes';

export interface OfficerGearInput { id: string; rarity: CrewRarity; role: OfficerRole; hair: string }

/** Kopfteile je Güte (die Kennung des Offiziers wählt), Schultern je Güte */
const HEAD: Partial<Record<CrewRarity, readonly string[]>> = {
  episch: ['s6kraken_head', 's6admiral_head'],
  legendaer: ['s6admiral_head', 's6krone_head'],
  mythisch: ['s6krone_head', 's6kaiser_head'],
};
const SHOULDER: Partial<Record<CrewRarity, string>> = { episch: 's6geist_shoulder', legendaer: 's6krone_shoulder', mythisch: 's6kaiser_shoulder' };
/** Stück nach dem Posten: Steuerleute den Seesack, Enterer Klingen, Kanoniere die Pistole, der Schiffsarzt (Mythisch) die Seelenlaterne */
const BY_ROLE: Partial<Record<CrewRarity, Partial<Record<OfficerRole, string>>>> = {
  episch: { navigator: 's6krone_cloak', enterer: 's6geist_mainhand', kanonier: 's6kaiser_offhand' },
  legendaer: { navigator: 's6krone_cloak', enterer: 's6admiral_cloak', kanonier: 's6kaiser_offhand' },
  mythisch: { navigator: 's6krone_cloak', enterer: 's6kaiser_mainhand', kanonier: 's6kaiser_offhand', arzt: 's6geist_cloak' },
};
const hash = (s: string): number => { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0; return h; };

/**
 * Teile eines Offiziers (`look.extra`). `bareHair`: Frisuren, deren Hut-Modell den CrewPool sprengt (`CREW_BARE_HAIR`) – dort sitzt nur ein
 * Kopfteil, das das Haar offen lässt (die Krone, nur Mythisch).
 */
export function officerGear(o: OfficerGearInput, bareHair = false): string[] {
  const out: string[] = [];
  const heads = HEAD[o.rarity]?.filter((id) => !bareHair || SOCKET_BY_ID[id].openHair);
  if (heads?.length) out.push(heads[hash(o.id) % heads.length]);
  const s = SHOULDER[o.rarity], r = BY_ROLE[o.rarity]?.[o.role];
  if (s) out.push(s);
  if (r) out.push(r);
  return out;
}
