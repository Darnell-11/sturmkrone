// Etappe 5.0a · Aussehen der Crew (rein, ohne three.js): volle Seemanns- und Piratenkleidung aus den Hero-Teilen, nie das freizügige Spieler-Outfit.
//
// Wenige feste Kleidungs-Kombinationen (Offiziere je Seltenheit, Matrosen vier Gewänder × zwei Grundfiguren) halten den Crew-Pool klein: gleiche
// Kleidung teilt Geometrie und Texturen. Gesicht, Haut, Haar und Bart wechseln je Figur (Offiziere aus ihrer Tabelle, Matrosen aus dem Startwert).

import { defaultLook, randomLook, SKIN_TONES, MALE_HAIR, FEMALE_HAIR, type CharacterLook, type Hat } from '../data/characterParts';
import { seeded } from '../world/waves';
import type { CrewRarity } from './crewTypes';
import type { OfficerDef } from './crewOfficers';
import type { Sailor } from './crewTypes';
import { officerGear } from '../gear600/officerGear';

/**
 * Kleidung je Seltenheit: Jacke → Beschläge → Gehrock → Goldborte → Sturmkrone-Karmesin. Kapitänsmantel und Kapitänshut bleiben der Spielfigur
 * vorbehalten: ihre Texturen (je drei 2048²-Karten) nutzt sonst niemand an Bord – an Offizieren kosteten sie 134 MB Grafikspeicher (CrewPool ≤ 25 MB).
 * Legendär und Mythisch unterscheiden sich darum nur über Farben und Borte; Schnitte teilen sie mit Episch bzw. Selten (gleiche Zuschnitte).
 */
/** Kleidungsteile, deren Texturen nur die Spielfigur trägt – nie an Crew-Figuren (Test) */
export const CREW_FORBIDDEN_WEAR: readonly string[] = ['kapitaen'];

export const OFFICER_WEAR: Record<CrewRarity, { top: string; legs: string; feet: string; hands: string | null; cape: string | null; hat: Hat; coat: string; accent: string; hatColor: string; trim: string }> = {
  gewoehnlich: { top: 'leder', legs: 'stoffhose', feet: 'seestiefel', hands: null, cape: null, hat: 'bandana', coat: '#5A3A22', accent: '#8A6A3A', hatColor: '#3A2A1A', trim: 'Bronze' },
  selten: { top: 'leder', legs: 'leder', feet: 'seestiefel', hands: 'stulpen', cape: null, hat: 'dreispitz', coat: '#1F3A5A', accent: '#4A7AB8', hatColor: '#1E1A20', trim: 'Saphir' },
  episch: { top: 'gehrock', legs: 'stoffhose', feet: 'seestiefel', hands: 'stulpen', cape: null, hat: 'dreispitz', coat: '#3A1F4A', accent: '#8A5AB8', hatColor: '#1E1A20', trim: 'Amethyst' },
  legendaer: { top: 'gehrock', legs: 'stoffhose', feet: 'seestiefel', hands: 'stulpen', cape: null, hat: 'dreispitz', coat: '#1E1A20', accent: '#D8B04A', hatColor: '#1E1A20', trim: 'Königsgold' },
  mythisch: { top: 'gehrock', legs: 'leder', feet: 'seestiefel', hands: 'stulpen', cape: null, hat: 'dreispitz', coat: '#6E1018', accent: '#E8C25A', hatColor: '#2A0A0E', trim: 'Sturmkrone-Karmesin' },
};

/** Matrosen-Gewänder: Leinenhemd mit Schärpe, Lederweste, Seemannsjacke, Arbeitszeug (immer Stiefel und Gürtel) */
export const SAILOR_WEAR: readonly { id: string; top: string; legs: string; feet: string; hands: string | null; shirt: string[] }[] = [
  { id: 'deck', top: 'leinenhemd', legs: 'schaerpe', feet: 'seestiefel', hands: null, shirt: ['#E8DCC0', '#D8C8A8', '#C8B898'] },
  { id: 'weste', top: 'leder', legs: 'stoffhose', feet: 'seestiefel', hands: null, shirt: ['#5A3A22', '#3A2618', '#6A4A2A'] },
  { id: 'jacke', top: 'gehrock', legs: 'stoffhose', feet: 'seestiefel', hands: null, shirt: ['#2A3A4A', '#3A3A44', '#2A2A30'] },
  { id: 'gezeug', top: 'leinenhemd', legs: 'schaerpe', feet: 'seestiefel', hands: 'bandagen', shirt: ['#B8A888', '#A89878', '#C8B898'] },
];

/**
 * Frisuren mit eigenem schwerem Hut-Modell (`hair_*_hat_*.glb`, 63 000 – 68 000 Eckpunkte samt Morph-Zielen ≈ 7 MB Grafikspeicher je Modell): in der Crew
 * ohne Hut – die Mähne bleibt sichtbar, der CrewPool unter 25 MB. Arbeitsgewand „gezeug“ mit Schärpe statt Lederhose (eigener Zuschnitt mit 20 Morph-Zielen
 * ≈ 6 MB, den sonst niemand an Bord trägt).
 */
export const CREW_BARE_HAIR: readonly string[] = ['m_wild_mane', 'm_pirate_halfup', 'f_curly_long', 'f_pirate_braidwaves'];

/** Kopfbedeckungen der Matrosen (Index wie `SAILOR_HATS`): Bandana, Dreispitz, Strohhut (statt Wollmütze), barhäuptig */
export const SAILOR_HAT_LOOK: readonly Hat[] = ['bandana', 'dreispitz', 'stroh', 'keiner'];

const pick = <T,>(a: readonly T[], u: number): T => a[Math.min(a.length - 1, Math.floor(u * a.length))];

/** Bart zu grauem Haar: Eisengrau mit warmem Stich – im Haarton selbst las er sich an Deck als heller, eckiger Fleck */
const IRON_BEARD = '#5C5650';

/** Aussehen eines Offiziers (fest aus seiner Tabelle, Kleidung nach Seltenheit) */
export function officerLook(d: OfficerDef): CharacterLook {
  const l = defaultLook('pirat');
  const w = OFFICER_WEAR[d.rarity];
  l.gender = d.female ? 'female' : 'male';
  l.skin = SKIN_TONES[Math.max(0, Math.min(SKIN_TONES.length - 1, d.skin))];
  const hairs: readonly string[] = d.female ? FEMALE_HAIR : MALE_HAIR;
  l.hair = (hairs.includes(d.hair) ? d.hair : hairs[0]) as CharacterLook['hair'];
  l.hairColor = d.hairColor;
  l.beard = (d.female ? 'keiner' : d.beard) as CharacterLook['beard'];
  if (l.beard !== 'keiner' && d.hairColor === '#8C8A88') l.beardColor = IRON_BEARD;
  l.top = w.top; l.legs = w.legs; l.feet = w.feet; l.hands = w.hands ?? 'keiner'; l.cape = w.cape ?? 'keiner';
  l.hat = CREW_BARE_HAIR.includes(l.hair) ? 'keiner' : w.hat;
  l.coat = 'lang';
  l.coatColor = w.coat; l.accentColor = w.accent; l.outfitColor = '#E8DCC0'; l.pantsColor = '#2A2420'; l.hatColor = w.hatColor; l.shoesColor = '#2A1C12';
  l.eyepatch = false; l.scar = d.rarity === 'mythisch' || d.rarity === 'legendaer'; l.earring = !d.female && d.rarity !== 'gewoehnlich';
  l.glasses = 'keine';
  // 6.0: ab Episch Hut, Schultern und ein Stück nach dem Posten aus dem gemeinsamen Bestand der Socket-Ausrüstung
  const gear = officerGear({ id: d.id, rarity: d.rarity, role: d.role, hair: l.hair }, CREW_BARE_HAIR.includes(l.hair));
  if (gear.length) l.extra = gear;
  return l;
}

/** Aussehen eines Matrosen: Gesicht, Haut, Haar und Bart aus dem Startwert, Gewand und Kopfbedeckung aus dem Datensatz */
export function sailorLook(s: Sailor): CharacterLook {
  const rng = seeded((s.seed >>> 0) || 1);
  const l = randomLook(rng, 'pirat');
  l.gender = s.female ? 'female' : 'male';
  const hairs: readonly string[] = s.female ? FEMALE_HAIR : MALE_HAIR;
  if (!hairs.includes(l.hair)) l.hair = pick(hairs, rng()) as CharacterLook['hair'];
  if (s.female) l.beard = 'keiner';
  l.skin = pick(SKIN_TONES, rng());
  const w = SAILOR_WEAR[Math.max(0, Math.min(SAILOR_WEAR.length - 1, s.outfit))];
  l.top = w.top; l.legs = w.legs; l.feet = w.feet; l.hands = w.hands ?? 'keiner'; l.cape = 'keiner';
  l.outfitColor = pick(w.shirt, rng()); l.coatColor = pick(w.shirt, rng()); l.pantsColor = pick(['#3A3A44', '#5A3A22', '#2A2A30', '#4A3A2A'], rng());
  l.hat = CREW_BARE_HAIR.includes(l.hair) ? 'keiner' : SAILOR_HAT_LOOK[Math.max(0, Math.min(SAILOR_HAT_LOOK.length - 1, s.hat))];
  l.hatColor = pick(['#A8322A', '#1E1A20', '#7A1F1A', '#2F4E6F', '#C8B070'], rng());
  l.glasses = 'keine';
  l.eyepatch = !s.female && rng() < 0.08;
  return l;
}
