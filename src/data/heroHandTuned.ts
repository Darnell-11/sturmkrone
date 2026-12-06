// Patch 4.9.5b · Fit-Studio – von Hand im Blender-Addon „Sturmkrone Fit-Studio“ (tools/blender/fit_studio/) nachgestellte Werte.
// DIESE DATEI SCHREIBT DAS ADDON („Ins Spiel übernehmen“, Reiter Waffen). Von Hand nur ändern, wenn das Addon nicht läuft – es liest sie beim
// Laden einer Waffe wieder ein. Leer = alles wie ohne Fit-Studio (HW_FIT, Scheiden-, Rücken- und Laternenlagen aus `character.ts`).
//
//  • `hand`: Zusatz-Lage der Waffe in der Handhalterung (Raum der Halterung `handslotr/l`: +Y quer aus der Faust; m, Grad), über `HW_FIT`.
//  • `s`: Größe der ganzen Waffe (Klinge samt Scheide, Stablänge auf dem Rücken, Buch an der Hüfte).
//  • `holster`: Zusatz-Lage weggesteckt auf Rücken bzw. Hüfte (Raum der Halterung: Verschieben im Socket, Drehen um den Waffen-Ursprung).
//  • `scab`: Zusatz-Lage der eigenen Hüftscheide (Säbel, Langschwert, Doppelklinge; die linke Doppelklinge gespiegelt).
//  • `lamp`: Verschiebung der Hüft-Laterne, solange diese Waffe gehalten oder getragen wird (Socket-Raum, m).
//  • `fingers`: Griff je Hand, solange die Waffe sichtbar in der Hand liegt (Meshy-Hand: eine Fingerkette aus drei Gliedern + Daumen):
//    `curl` Beugung Grund-/Mittel-/Endglied, `thumb` Daumen, `spread` seitliche Neigung der Fingerkette, `wrist` Handgelenk in den Achsen der
//    Halterung (alles Grad).
//  • `FREE_HAND`: Griff der freien Hand (Haltung `locker`), `null` = Werte aus `HAND_POSES.locker`.
//  • `HAND_TUNED`: von Hand nachgestellte Teile (Kleidung `<datei>_<g>`, Waffen `<id>`) – automatische Läufe überschreiben sie nicht.

export type V3T = [number, number, number];
export interface FingerTune { curl: V3T; thumb: number; spread: number; wrist: V3T }
export interface PlaceTune { p: V3T; r: V3T }
export interface WeaponTune {
  s?: number;
  hand?: { r?: PlaceTune; l?: PlaceTune };
  holster?: PlaceTune;
  scab?: PlaceTune;
  lamp?: V3T;
  fingers?: { r?: FingerTune; l?: FingerTune };
}

// FIT-STUDIO:BEGIN
export const WEAPON_TUNE: Readonly<Record<string, WeaponTune>> = {};
export const FREE_HAND: FingerTune | null = null;
export const HAND_TUNED: readonly string[] = ["acc_augenklappe_male", "acc_brille_male", "acc_ohrring_female", "acc_ohrring_male", "hair_f_layered_mid_female", "hair_f_side_swept_long_female", "hair_m_corsair_waves_male", "hair_m_noble_slickback_male", "hair_m_pirate_halfup_male", "top_gehrock_female", "top_gehrock_male", "top_kette_female", "top_robe_male"];
// FIT-STUDIO:END

/** Werte einer Waffe (leer: keine) */
export const weaponTune = (id: string | undefined | null): WeaponTune | null => (id ? WEAPON_TUNE[id] ?? null : null);
