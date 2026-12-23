// Kampfwerte. Alles hier ist Balancing – im Code steht nur die Logik.
import { dangerScale, effectiveLevel } from './balanceConfig';
import type { NpcRole } from './characterParts';
import type { StyleId } from './animations';

export type FxKind = 'slash' | 'punch' | 'heavy' | 'magic' | 'spin' | 'stab';

export interface AttackDef {
  clip: string;
  speed: number;
  /** Trefferfenster als Anteil der Animation (0 … 1) */
  hitStart: number;
  hitEnd: number;
  /** Reichweite in Metern und Öffnungswinkel (Bogenmaß, Gesamtbreite) */
  range: number;
  arc: number;
  /** Schadens-Multiplikator auf den Grundangriff */
  dmg: number;
  /** Druck auf die Haltung (Poise) */
  poise: number;
  /** Rückstoß in m/s; launch = Gegner in die Luft (Luftkombos) */
  knock: number;
  launch?: number;
  /** Trefferpause in Sekunden und Kamerawackeln */
  hitstop: number;
  shake: number;
  fx: FxKind;
  /** Schritt nach vorn während des Angriffs (m/s) */
  lunge?: number;
  /** Fernangriff: Geschoss statt Nahkampf */
  projectile?: { speed: number; radius: number; color: string; pierce?: boolean };
  /** Schmier-Bogen: Neigung der Ebene (0 = waagrecht, π/2 = senkrecht) */
  smearTilt?: number;
}






/**
 * Erfahrung für den Schritt von Stufe `lvl` auf `lvl + 1` (Phase 4.6E): bis Stufe 40 wie bisher (60 + 45 · Stufe), darüber wächst der Bedarf
 * quadratisch – Stufe 100 ist ein langes Endziel (rund 650 000 EP insgesamt). Über Stufe 100 gibt es keine regulären Aufstiege mehr.
 */
export const xpToNext = (lvl: number): number => {
  const l = Math.max(1, Math.floor(lvl));
  return 60 + l * 45 + (l > 40 ? 6 * (l - 40) * (l - 40) : 0);
};

/** Grundwerte der Spielfigur (aus 1.0); Leben und Angriff wachsen über Stufe 40 asymptotisch (`effectiveLevel`, data/balanceConfig.ts) */
export const PLAYER_BASE = {
  hp: (lvl: number) => 100 + (effectiveLevel(lvl) - 1) * 14,
  atk: (lvl: number) => 12 + (effectiveLevel(lvl) - 1) * 2.4,
  xpNeed: xpToNext,
  /** Unverwundbarkeit während der Rolle (s) */
  rollIframes: 0.32,
  /** Zeitfenster für die perfekte Parade nach Drücken von Blocken (s) */
  parryWindow: 0.22,
  blockReduce: 0.7,
};

export type EnemyKind = 'matrose' | 'schildtraeger' | 'musketier' | 'schlaeger' | 'fajiwirker' | 'hauptmann' | 'legende';

/** Form einer Warnfläche am Boden (rot, füllt sich bis zum Einschlag) */
export type ZoneShape = 'circle' | 'ring' | 'line' | 'cone';

/**
 * Warnfläche eines Gegnerangriffs. size: Radius (Kreis, Ring, Kegel) bzw. Länge (Linie).
 * Ring: inner = Innenradius (dort ist man sicher). Linie: width. Kegel: arc = Öffnungswinkel (Bogenmaß).
 * at 'self': am Gegner, Richtung beim Ausholen. at 'player': dort, wo der Spieler beim Ausholen steht.
 * turn dreht die Fläche (Bogenmaß, z. B. π/2 für den zweiten Arm eines Kreuzes). extra: Sekunden zwischen Ausholen und Einschlag.
 */
export interface ZoneSpec {
  shape: ZoneShape; size: number; inner?: number; width?: number; arc?: number;
  /** self: am Gegner, Richtung beim Ausholen · player: dort, wo das Ziel beim Ausholen steht · target: beim Ziel der Bedrohungstabelle (`targetEntityId`)
   *  · scatter: `count` Flächen verstreut um alle Ziele in der Nähe (jedes Ziel bekommt mindestens eine) · behind: hinter dem Ziel · allies: eine Fläche je Ziel in Reichweite */
  at?: 'self' | 'player' | 'target' | 'scatter' | 'behind' | 'allies';
  turn?: number; extra?: number;
  /** scatter: Anzahl Flächen und Verzögerung zwischen den Einschlägen (s); Streuradius um das Ziel (m) */
  count?: number; stagger?: number; scatter?: number;
  /** Bild am Boden, das mit der Fläche erscheint (Fass, Granate, Rune, Ketten) */
  prop?: 'fass' | 'granate' | 'rune' | 'kette' | 'signal';
  /** Nebenwirkung beim Einschlag auf das getroffene Ziel (Seestein-Ketten: Bewegung gebunden) */
  bind?: { dur: number; slow: number };
}

/**
 * Besondere Boss-Fähigkeiten über den Hieb hinaus (Raid-Endbosse, siehe raid/raidBosses.ts). Sie laufen beim Ausholen (`windup`) bzw. beim
 * Einschlag, immer gegen `targetEntityId` (das Ziel aus der Bedrohungstabelle).
 */
export type BossMech =
  /** Verstärkung ruft: `squad` = Verband (Massentruppen, instanziert), `elite` = Einzelfiguren; Aufstellung als Wall vor dem Boss, Ring oder im Rücken des Ziels */
  | { kind: 'summon'; what: 'squad' | 'elite'; typ?: 'schwert' | 'musketier' | 'schlaeger'; heads?: number; kinds?: EnemyKind[]; shape: 'wall' | 'ring' | 'flank'; n?: number; label?: string }
  /** Frontale Deckung: Treffer von vorn (Bogen `arc`) prallen ab, solange die Deckung steht; Flanke und Rücken sind offen */
  | { kind: 'guard'; dur: number; arc: number }
  /** Konterhaltung: Treffer in dieser Zeit lösen sofort einen Gegenschlag auf den Angreifer aus (statt Schaden) */
  | { kind: 'counter'; dur: number; dmg: number; radius: number }
  /** Blitzsprung hinter das Ziel (Schattenschritt) – die Landefläche ist vorher markiert */
  | { kind: 'blink'; behind: boolean }
  /** Ausfallschritt: schneller Satz in Richtung des Ziels, `dist` Meter */
  | { kind: 'lunge'; dist: number; speed: number }
  /** Signalrakete: Leuchtspur gen Himmel (die Flächen darunter sind Artillerieeinschläge) */
  | { kind: 'signal'; color: string };

export interface EnemyAttack {
  clip: string;
  /** Warnflächen (Boss-Angriffe): der Schaden kommt beim Einschlag der Fläche, nicht über den Hieb */
  zones?: ZoneSpec[];
  /** Besondere Boss-Fähigkeit (Verstärkung, Deckung, Konter, Sprung …) */
  mech?: BossMech;
  /** Anzeigename, der beim Ausholen über dem Boss erscheint (nur Bosse) */
  label?: string;
  speed: number;
  /** Ausholen (Warnzeichen) vor dem Treffer in Sekunden */
  windup: number;
  hitAt: number;
  range: number;
  arc: number;
  dmg: number;
  knock: number;
  /** Fernangriff */
  projectile?: { speed: number; radius: number; color: string };
  /** Flächenangriff (Kreis am Boden) */
  aoe?: { radius: number; delay: number };
  fx: FxKind;
}

export interface EnemyDef {
  label: string;
  hp: number;
  dmg: number;
  poise: number;
  speed: number;
  /** Bevorzugter Abstand zum Spieler */
  keep: number;
  radius: number;
  scale: number;
  role: NpcRole;
  weapon: StyleId | 'muskete' | 'schild';
  attacks: EnemyAttack[];
  /** Blockt Angriffe von vorn (außer schweren) */
  frontBlock?: boolean;
  xp: number;
  gold: [number, number];
  elite?: boolean;
  boss?: boolean;
  /**
   * Boss: Angriffe ab Phase 2 und 3 (ersetzen die Angriffe der Phase davor). Der Wechsel geschieht bei den Lebensanteilen
   * in BOSS.phaseAt und beginnt mit einer kurzen Unverwundbarkeit (Brüllen, Schockring).
   */
  phaseAttacks?: { 2?: EnemyAttack[]; 3?: EnemyAttack[] };
  /** Raid: Hauptmann (Aura, Rüstung, Bedrohungstabelle) oder Endboss (zwei Phasen, Bedrohungstabelle, Boss-Fähigkeiten) */
  raid?: 'captain' | 'boss';
  /** Rüstung: Anteil des Schadens, der abgeprallt wird (0 … 0,8) */
  armor?: number;
  /** Phasenwechsel bei diesen Lebensanteilen statt `BOSS.phaseAt`; `phases` = 2: nach der zweiten Phase folgt keine dritte */
  phaseAt?: [number, number];
  phases?: 2 | 3;
  /**
   * 6.0: Schadensfaktor beim Eintritt in Phase 2 und 3 statt zweimal 1,15. Damit bringt die dritte Phase der Raid-Endbosse neue Angriffe, aber keine neue
   * Härte: Tempo und Vorwarnzeit bleiben wie in Phase 2, und der Schaden über den ganzen Kampf bleibt wie mit zwei Phasen (Test `raids600`).
   */
  rage?: [number, number];
  /** Ehrentitel unter dem Namen in der Boss-Leiste (Raid-Endbosse: aus `RAID_BOSSES`) */
  title?: string;
  /** Aura: wirkt auf Verbündete im Umkreis (Hauptmänner, Bosse) */
  aura?: AuraDef;
  /** Ausrüstungsset aus data/gear.ts: Kopfbedeckung und Waffen des Bosses (Modelle aus Blender in public/models/bosses/) */
  kit?: string;
  /** Anti-One-Shot eines Endbosses: höchstens dieser Anteil der Lebenspunkte je Treffer (sonst `RAID_BOSS_HIT_CAP`; Kaiser: `KAISER_BOSS_HIT_CAP`) */
  hitCap?: number;
}

/** Aura eines Hauptmanns: Faktoren auf Schaden, erlittenen Schaden und Tempo der Gegner im Umkreis; `regen` = Heilung je Sekunde (Anteil der Lebenspunkte) */
export interface AuraDef { id: string; label: string; radius: number; color: string; dmg?: number; taken?: number; speed?: number; regen?: number }

/** Boss-Mechanik: Lebensanteile der Phasenwechsel, Dauer der Wechsel und des „Break“-Zustands (Haltebalken leer) */
export const BOSS = {
  /** Phase 2 beginnt unter diesem Lebensanteil, Phase 3 unter dem zweiten */
  phaseAt: [0.6, 0.3] as [number, number],
  transition: 2.1,
  /** Break: so lange taumelt der Boss und nimmt mehr Schaden */
  breakTime: 3.2,
  breakDmg: 1.5,
  /** Haltebalken lädt sich auf, wenn der Boss 3 s nicht getroffen wurde (pro Sekunde, Anteil vom Maximum) */
  breakRegen: 0.06,
};

export const EA = (o: Partial<EnemyAttack> & Pick<EnemyAttack, 'clip'>): EnemyAttack => ({
  speed: 1, windup: 0.45, hitAt: 0.42, range: 2.2, arc: 1.8, dmg: 1, knock: 4, fx: 'slash', ...o,
});

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  matrose: {
    label: 'Matrose', hp: 55, dmg: 8, poise: 18, speed: 3.6, keep: 1.6, radius: 0.45, scale: 1, role: 'pirat', weapon: 'saebel', xp: 14, gold: [4, 10],
    attacks: [EA({ clip: 'Melee_1H_Attack_Slice_Diagonal', speed: 1.1 }), EA({ clip: 'Melee_1H_Attack_Slice_Horizontal', speed: 1.1, arc: 2.4 })],
  },
  schildtraeger: {
    label: 'Schildträger', hp: 85, dmg: 9, poise: 45, speed: 2.8, keep: 1.6, radius: 0.55, scale: 1.05, role: 'pirat', weapon: 'schild', frontBlock: true, xp: 22, gold: [6, 14],
    attacks: [EA({ clip: 'Melee_Block_Attack', speed: 1.0, windup: 0.5, range: 2.0, knock: 7, fx: 'heavy' }), EA({ clip: 'Melee_1H_Attack_Chop', speed: 1.0 })],
  },
  musketier: {
    label: 'Musketier', hp: 45, dmg: 12, poise: 15, speed: 3.2, keep: 11, radius: 0.45, scale: 1, role: 'pirat', weapon: 'muskete', xp: 18, gold: [6, 12],
    attacks: [EA({ clip: 'Ranged_2H_Shoot', speed: 1, windup: 1.0, hitAt: 0.1, range: 26, arc: 0.4, projectile: { speed: 36, radius: 0.3, color: '#FFD08A' }, fx: 'punch' })],
  },
  schlaeger: {
    label: 'Schläger', hp: 170, dmg: 18, poise: 90, speed: 2.6, keep: 2.2, radius: 0.75, scale: 1.3, role: 'wirt', weapon: 'faust', xp: 40, gold: [10, 22],
    attacks: [
      EA({ clip: 'Melee_2H_Attack_Chop', speed: 0.85, windup: 0.8, hitAt: 0.5, range: 3.0, arc: 2.0, knock: 9, fx: 'heavy', aoe: { radius: 3.2, delay: 0 } }),
      EA({ clip: 'Melee_Unarmed_Attack_Punch_A', speed: 1.1, windup: 0.4, range: 2.4, knock: 6, fx: 'punch' }),
    ],
  },
  fajiwirker: {
    label: 'Faji-Wirker', hp: 60, dmg: 11, poise: 20, speed: 3.0, keep: 9, radius: 0.45, scale: 1, role: 'buerger', weapon: 'effekt', xp: 26, gold: [8, 16],
    attacks: [
      EA({ clip: 'Ranged_Magic_Shoot', speed: 1, windup: 0.7, hitAt: 0.35, range: 22, arc: 0.4, projectile: { speed: 18, radius: 0.55, color: '#7FD6FF' }, fx: 'magic' }),
      EA({ clip: 'Ranged_Magic_Raise', speed: 1.1, windup: 0.6, hitAt: 0.5, range: 16, arc: 6.3, aoe: { radius: 3.5, delay: 1.1 }, knock: 6, fx: 'magic' }),
    ],
  },
  hauptmann: {
    label: 'Hauptmann', hp: 240, dmg: 14, poise: 70, speed: 3.8, keep: 1.8, radius: 0.55, scale: 1.12, role: 'haendler', weapon: 'langklinge', elite: true, xp: 70, gold: [30, 60],
    attacks: [
      EA({ clip: 'Melee_2H_Attack_Slice', speed: 1.15, windup: 0.4, range: 3.0, arc: 2.6 }),
      EA({ clip: 'Melee_2H_Attack_Stab', speed: 1.2, windup: 0.55, range: 3.4, arc: 0.8, knock: 6, fx: 'stab' }),
      EA({ clip: 'Melee_2H_Attack_Spin', speed: 1.2, windup: 0.6, range: 3.2, arc: 6.3, knock: 8, fx: 'spin' }),
    ],
  },
  legende: {
    label: 'Legende', hp: 900, dmg: 18, poise: 160, speed: 4.2, keep: 2.0, radius: 0.65, scale: 1.2, role: 'offizier', weapon: 'zweihaender', elite: true, boss: true, xp: 400, gold: [250, 400],
    attacks: [
      EA({ clip: 'Melee_2H_Attack_Slice', speed: 1.2, windup: 0.4, range: 3.4, arc: 2.8 }),
      EA({ clip: 'Melee_2H_Attack_Chop', speed: 1.0, windup: 0.7, hitAt: 0.5, range: 3.6, arc: 2.0, knock: 10, fx: 'heavy', aoe: { radius: 4, delay: 0 } }),
      EA({ clip: 'Melee_2H_Attack_Spin', speed: 1.3, windup: 0.6, range: 3.6, arc: 6.3, knock: 9, fx: 'spin' }),
      EA({ clip: 'Ranged_Magic_Raise', speed: 1.2, windup: 0.8, hitAt: 0.5, range: 22, arc: 6.3, aoe: { radius: 5, delay: 1.2 }, knock: 10, fx: 'magic' }),
    ],
    // Phase 2 (unter 60 %): Warnflächen in allen Formen. Phase 3 (unter 30 %): dazu Kreuzschlag und Zornring.
    phaseAttacks: {
      2: [
        EA({ label: 'Lanzenstoß', clip: 'Melee_2H_Attack_Stab', speed: 1.1, windup: 0.75, range: 12, arc: 1, dmg: 1.2, knock: 8, fx: 'stab', zones: [{ shape: 'line', size: 11, width: 2.4 }] }),
        EA({ label: 'Sturmschlag', clip: 'Melee_2H_Attack_Slice', speed: 1.1, windup: 0.7, range: 7, arc: 2.2, dmg: 1.1, knock: 8, zones: [{ shape: 'cone', size: 6.5, arc: 2.0 }] }),
        EA({ label: 'Schlachtruf', clip: 'Ranged_Magic_Raise', speed: 1.1, windup: 1.0, range: 10, arc: 6.3, dmg: 1.1, knock: 10, fx: 'magic', zones: [{ shape: 'ring', size: 9, inner: 3.4 }] }),
        EA({ label: 'Himmelsfall', clip: 'Ranged_Magic_Raise', speed: 1.2, windup: 0.8, range: 22, arc: 6.3, dmg: 1.2, knock: 10, fx: 'magic', zones: [{ shape: 'circle', size: 5, at: 'player', extra: 1.1 }] }),
        EA({ clip: 'Melee_2H_Attack_Spin', speed: 1.25, windup: 0.6, range: 3.6, arc: 6.3, knock: 9, fx: 'spin' }),
      ],
      3: [
        EA({ label: 'Kreuzschlag', clip: 'Melee_2H_Attack_Chop', speed: 1.1, windup: 0.9, range: 13, arc: 1, dmg: 1.3, knock: 9, fx: 'heavy', zones: [{ shape: 'line', size: 12, width: 2.2 }, { shape: 'line', size: 12, width: 2.2, turn: Math.PI / 2 }] }),
        EA({ label: 'Zornring', clip: 'Ranged_Magic_Raise', speed: 1.1, windup: 1.1, range: 13, arc: 6.3, dmg: 1.3, knock: 11, fx: 'magic', zones: [{ shape: 'circle', size: 3 }, { shape: 'ring', size: 12, inner: 6 }] }),
        EA({ label: 'Lanzenstoß', clip: 'Melee_2H_Attack_Stab', speed: 1.2, windup: 0.6, range: 12, arc: 1, dmg: 1.3, knock: 8, fx: 'stab', zones: [{ shape: 'line', size: 11, width: 2.4 }, { shape: 'line', size: 11, width: 2.4, turn: 0.55 }, { shape: 'line', size: 11, width: 2.4, turn: -0.55 }] }),
        EA({ label: 'Himmelsfall', clip: 'Ranged_Magic_Raise', speed: 1.3, windup: 0.7, range: 22, arc: 6.3, dmg: 1.3, knock: 10, fx: 'magic', zones: [{ shape: 'circle', size: 4.5, at: 'player', extra: 0.9 }] }),
        EA({ clip: 'Melee_2H_Attack_Spin', speed: 1.35, windup: 0.5, range: 3.8, arc: 6.3, knock: 10, fx: 'spin' }),
      ],
    },
  },
};

/** Gegnerwerte wachsen mit der Stufe */
/** Leben und Schaden nach Gegnerstufe: die Gefahrenskala 1 … 5 aus data/balanceConfig.ts (`dangerScale`) */
export const enemyScale = (lvl: number) => dangerScale(lvl);
