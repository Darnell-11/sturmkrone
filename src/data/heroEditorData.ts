// Block C2 – Daten des Charakter-Editors für die Hero-Figuren: Körper-Schnellwahl, Gruppen der Gesichtsregler, Waffen-Vorschau, Unterbereiche der
// Garderobe. Rein (ohne three.js, ohne DOM) – der Editor baut daraus nur noch HTML.
import type { ActionStyleId } from './actionKit';
import type { StyleId } from './animations';
import type { CharacterLook, Gender } from './characterParts';
import { HERO_SLIDERS, decodeShape, encodeShape } from './heroWear';

/**
 * Schnellwahl für den Körperbau: setzt nur die Körperregler (Gesichtsregler bleiben). Werte −1 … 1 je Regler-Kennung; Frau-Regler (Taille,
 * Oberweite, Hüfte) zählen nur bei der Frau – der männliche Grundkörper hat dafür keine Morph-Ziele.
 */
export interface BodyPreset { id: string; label: string; info: string; shape: Record<string, number> }
export const BODY_PRESETS: readonly BodyPreset[] = [
  { id: 'schlank', label: 'Schlank', info: 'Drahtig und flink', shape: { gewicht: -0.6, statur: -0.25, taille: 0.3, oberweite: -0.2, huefte: -0.15 } },
  { id: 'athletisch', label: 'Athletisch', info: 'Trainiert, definiert', shape: { gewicht: -0.12, statur: 0.6, taille: 0.25, oberweite: 0.1, huefte: 0.1 } },
  { id: 'kraeftig', label: 'Kräftig', info: 'Breit und schwer', shape: { gewicht: 0.55, statur: 0.9, taille: -0.1, oberweite: 0.35, huefte: 0.4 } },
];

/** Körper-Schnellwahl anwenden (nur Regler der Gruppe „koerper“; rein) */
export function applyBodyPreset(look: CharacterLook, p: BodyPreset): void {
  const v = decodeShape(look.shape);
  HERO_SLIDERS.forEach((s, i) => { if (s.group === 'koerper') v[i] = p.shape[s.id] ?? 0; });
  look.shape = encodeShape(v);
}

/** Welche Schnellwahl entspricht dem Aussehen gerade? (null = eigene Einstellung) */
export function bodyPresetOf(look: Pick<CharacterLook, 'shape' | 'gender'>): string | null {
  const v = decodeShape(look.shape);
  const female = look.gender === 'female';
  for (const p of BODY_PRESETS) {
    let same = true;
    HERO_SLIDERS.forEach((s, i) => {
      if (s.group !== 'koerper' || (s.female && !female)) return;
      if (Math.abs(v[i] - (p.shape[s.id] ?? 0)) > 0.5 / 17 + 1e-6) same = false;
    });
    if (same) return p.id;
  }
  return null;
}

/** Gesichtsregler in Gruppen (Kennungen aus HERO_SLIDERS) – jede Kennung genau einmal, jede hat ein echtes Morph-Ziel */
export const FACE_SLIDER_GROUPS: readonly { id: string; label: string; sliders: readonly string[] }[] = [
  { id: 'form', label: 'Kiefer & Gesichtsform', sliders: ['gesichtsform', 'kiefer', 'kinn'] },
  { id: 'wangen', label: 'Wangenknochen', sliders: ['wangen'] },
  { id: 'nase', label: 'Nase', sliders: ['nase', 'nasenruecken'] },
  { id: 'augen', label: 'Augen', sliders: ['augen', 'augenwinkel', 'augenabstand'] },
  { id: 'brauen', label: 'Brauen', sliders: ['brauen', 'brauenwinkel'] },
  { id: 'mund', label: 'Mund & Lippen', sliders: ['lippen', 'mund'] },
  { id: 'ohren', label: 'Ohren', sliders: ['ohren'] },
];

/** Beschriftete Enden der Körperregler (die Gesichtsregler tragen ihre in HERO_SLIDERS) */
export const BODY_SLIDER_ENDS: Readonly<Record<string, [string, string]>> = {
  gewicht: ['schlank', 'schwer'], statur: ['sehnig', 'muskulös'], taille: ['gerade', 'schmal'], oberweite: ['flach', 'voll'], huefte: ['schmal', 'breit'],
};

/** Kurzbeschreibung der zwölf Gesichts-Vorlagen (Karten im Editor) */
export const FACE_PRESET_INFO: Readonly<Record<string, string>> = {
  freibeuter: 'Kantig, Drei-Tage-Bart', korsar: 'Scharf, Kajal und Narbe', offizier: 'Gepflegt, klare Züge',
  seebaer: 'Wettergegerbt, breit', adliger: 'Fein, hohe Wangen', geheimnis: 'Milchauge, Tätowierung',
  freibeuterin: 'Sommersprossen, wach', korsarin: 'Kajal, scharfe Augen', offizierin: 'Klar, dezent geschminkt',
  seebaerin: 'Wettergegerbt, herb', adlige: 'Fein, volle Lippen', geheimnisvolle: 'Mandelaugen, Tätowierung',
};

/**
 * Waffen-Vorschau: die 15 Meshy-Waffen der Spielfigur mit Darstellungsstil und Action-Stil (gleiche Zuordnung wie HERO_WEAPON_OF in
 * entities/character/heroWeapons.ts – ein Test hält beide gleich). Nur Ansicht: die Waffe einer Figur bestimmt ihre Klasse.
 */
export interface WeaponPreview { id: string; label: string; info: string; style: StyleId; act: ActionStyleId; group: 'klinge' | 'faust' | 'faji' }
export const HERO_WEAPON_PREVIEWS: readonly WeaponPreview[] = [
  { id: 'w_saebel', label: 'Säbel', info: 'Korsaren-Sturmflut', style: 'saebel', act: 'saebel', group: 'klinge' },
  { id: 'w_langschwert', label: 'Langschwert', info: 'Gerade Klinge, Scheide', style: 'langklinge', act: 'langklinge', group: 'klinge' },
  { id: 'w_grossschwert', label: 'Großschwert', info: 'Zweihänder', style: 'zweihaender', act: 'zweihaender', group: 'klinge' },
  { id: 'w_doppelklinge', label: 'Doppelklingen', info: 'Zwei kurze Klingen', style: 'doppel', act: 'doppel', group: 'klinge' },
  { id: 'w_schlagring', label: 'Schlagringe', info: 'Sturmfaust', style: 'faust', act: 'sturmfaust', group: 'faust' },
  { id: 'w_cestus', label: 'Cestus', info: 'Erdspalter', style: 'faust', act: 'erdspalter', group: 'faust' },
  { id: 'w_feuer', label: 'Feuerstab', info: 'Kompakter Glut-Fokus', style: 'effekt', act: 'feuer', group: 'faji' },
  { id: 'w_eis', label: 'Eisstab', info: 'Langer Froststab', style: 'effekt', act: 'eis', group: 'faji' },
  { id: 'w_wasser', label: 'Gezeitenbuch', info: 'Foliant der Flut', style: 'effekt', act: 'wasser', group: 'faji' },
  { id: 'w_wind', label: 'Windfokus', info: 'Federn und Traumfänger', style: 'effekt', act: 'wind', group: 'faji' },
  { id: 'w_blitz', label: 'Blitzfokus', info: 'Kurzer Wickelgriff', style: 'effekt', act: 'blitz', group: 'faji' },
  { id: 'w_sonne', label: 'Sonnenstab', info: 'Langer Lichtstab', style: 'effekt', act: 'sonne', group: 'faji' },
  { id: 'w_mond', label: 'Mondstab', info: 'Sichel am Stab', style: 'effekt', act: 'mond', group: 'faji' },
  { id: 'w_schwarzloch', label: 'Leerenfokus', info: 'Kurzer Schwarzloch-Fokus', style: 'effekt', act: 'schwarzloch', group: 'faji' },
  { id: 'w_himmelslicht', label: 'Himmelslicht-Zepter', info: 'Zepter der Priester', style: 'effekt', act: 'priester', group: 'faji' },
];
export const WEAPON_GROUPS: readonly { id: WeaponPreview['group']; label: string }[] = [
  { id: 'klinge', label: 'Klingen' }, { id: 'faust', label: 'Faustwaffen' }, { id: 'faji', label: 'Faji-Foki und Stäbe' },
];

/** Unterbereiche der Garderobe (Hero-Teile); `angelegt` und `kammer` (Beute-Ausrüstung, Rüstkammer) hängt der Editor an */
export type WardrobeSub = 'sets' | 'huete' | 'oberteile' | 'hosen' | 'stiefel' | 'umhaenge' | 'zubehoer';
export const WARDROBE_SUBS: readonly { id: WardrobeSub; label: string }[] = [
  { id: 'sets', label: 'Sets' }, { id: 'huete', label: 'Hüte' }, { id: 'oberteile', label: 'Oberteile' }, { id: 'hosen', label: 'Hosen' },
  { id: 'stiefel', label: 'Stiefel' }, { id: 'umhaenge', label: 'Umhänge' }, { id: 'zubehoer', label: 'Zubehör' },
];

/** Geschlecht eines Aussehens (ohne Abhängigkeit auf genderOf: hier zählt nur das Feld) */
export const sexOf = (look: Pick<CharacterLook, 'gender'>): Gender => (look.gender === 'female' ? 'female' : 'male');
