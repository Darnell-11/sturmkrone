import type { StyleId } from '../data/animations';
import { CLOTH_COLORS, GENDERS, genderOf, heroHair, randomLook, type CharacterLook, type Gender } from '../data/characterParts';
import type { ExpressionId } from '../data/characterRig';
import type { FreeRect } from '../data/stageFrame';
import type { Faction, FightStyle } from '../core/save/types';
import { CAT_LABEL, EQUIP_BY_ID, GEAR_CATS, catOf, type EquipDef, type GearCat } from '../data/equipment';
import { SETS, describeBonus, setSteps, type GearSet } from '../data/gear';
import { RARITY, type Rarity } from '../data/rarity';
import { setBonuses } from '../core/gearBag';
import { HERO_SETS, HERO_SLIDERS, decodeShape, encodeShape, heroChoices, heroHairColor, type HeroSlot } from '../data/heroWear';
import {
  BLIND_EYES, BROW_CUTS, BROW_SHAPES, FACE_MARKS, FACE_PRESETS, FACE_SCARS, FACE_TATTOOS, HERO_EYE_COLORS, LIP_COLORS, PAINT_COLORS, SHADOW_COLORS,
  STUBBLE_STYLES, WAR_PAINTS, applyFacePreset, defaultPaint, encodePaint, fullPaint, paintOf, type FacePaint, type PaintId,
} from '../data/heroFaceData';
import { HERO_EYE_TONES, HERO_HAIR_TONES, HERO_SKIN_TONES, toneLabel, type Tone } from '../data/heroPalettes';
import {
  BODY_PRESETS, BODY_SLIDER_ENDS, FACE_PRESET_INFO, FACE_SLIDER_GROUPS, HERO_WEAPON_PREVIEWS, WARDROBE_SUBS, WEAPON_GROUPS, applyBodyPreset, bodyPresetOf,
  type WardrobeSub, type WeaponPreview,
} from '../data/heroEditorData';
import { SOCKET_BY_ID, SOCKET_PIECES } from '../gear600/catalog';
import { wardrobeHtml, type WardrobeHost } from '../gear600/wardrobeView';
import { CLOTH_TONES } from '../data/clothTones';
import { CLOTH_PLAIN } from '../gear600/wardrobe';
import { esc } from './dom';
import { styleIdOf } from './editorLooks';
import { ICON, THEME_CLASS, sliderFill, themeSection, themeSegment, themeSlider, type IconId } from './uiTheme';

/** Block C2: Haar- und Bartfarben der Hero-Figuren – die natürliche Palette (kein reines Weiß, kein Grün – heroHairColor), ohne Doppelte */
export const HERO_HAIR_COLORS: readonly string[] = [...new Set(HERO_HAIR_TONES.map((t) => heroHairColor(t.hex).toUpperCase()))];

/**
 * Zufallsfigur aus den Hero-Teilen – ein Starter-Set, Frisur, selten Hut oder Handschutz, Regler leicht gestreut. Block C2: Farben aus den
 * natürlichen Paletten, Haut-Charakter von der Gesichts-Leinwand (Stoppeln, Wetterung, selten Narbe, Tätowierung, Bemalung, Milchauge), der
 * 3D-Bart seltener. Rein (Tests).
 */
export function heroRandomLook(rng: () => number, g: Gender, faction: Faction): CharacterLook {
  const one = <T,>(a: readonly T[]): T => a[Math.floor(rng() * a.length) % a.length];
  /** Auswahl 1 … n − 1 (0 = nichts) mit Wahrscheinlichkeit p */
  const some = (p: number, n: number): number => (rng() < p ? 1 + (Math.floor(rng() * (n - 1)) % (n - 1)) : 0);
  const l = lookForGender(randomLook(rng, faction === 'marine' ? 'marine' : 'pirat'), g);
  const set = one(HERO_SETS);
  l.top = set.top; l.legs = set.legs; l.feet = set.feet;
  l.hands = rng() < 0.3 ? one(heroChoices('hands', g)).id : 'keiner';
  // Block C1: Zufallsfiguren tragen keinen Umhang
  l.cape = 'keiner';
  l.hair = one(heroChoices('hair', g)).id as CharacterLook['hair'];
  l.hat = (rng() < 0.3 ? one(heroChoices('hat', g)).id : 'keiner') as CharacterLook['hat'];
  const beards = heroChoices('beard', g).filter((b) => b.id !== 'stoppeln');
  l.beard = (g === 'male' && beards.length && rng() < 0.4 ? one(beards).id : 'keiner') as CharacterLook['beard'];
  l.hairColor = one(HERO_HAIR_COLORS);
  l.glasses = 'keine';
  // Gesicht aus einer der Vorlagen, leicht gestreut (Körper frei gestreut); Regler bleiben unter ±0,5
  const fp = one(FACE_PRESETS[g]);
  applyFacePreset(l, fp);
  const v = decodeShape(l.shape);
  l.shape = encodeShape(HERO_SLIDERS.map((s, i) => {
    const x = s.group === 'gesicht' ? v[i] * 0.55 + (rng() * 2 - 1) * 0.2 : (rng() * 2 - 1) * 0.45;
    // 8/17: die Kodierung rundet auf 35 Stufen – ±0,5 wurde zu ±9/17 (0,53)
    return Math.max(-8 / 17, Math.min(8 / 17, x));
  }));
  l.eyeColor = one(HERO_EYE_COLORS);
  if (rng() < 0.6) l.skin = one(HERO_SKIN_TONES).hex;
  const p = paintOf(l);
  p.browShape = Math.floor(rng() * BROW_SHAPES.length) % BROW_SHAPES.length;
  p.freckles = rng() < 0.25 ? 0.3 + rng() * 0.5 : 0;
  p.mark = 0;
  p.weather = rng() < 0.6 ? rng() * 0.7 : 0;
  p.stubble = g === 'male' ? some(l.beard === 'keiner' ? 0.6 : 0.3, STUBBLE_STYLES.length) : 0;
  p.scar = some(0.28, FACE_SCARS.length);
  p.tattoo = some(0.18, FACE_TATTOOS.length);
  p.warpaint = some(0.16, WAR_PAINTS.length);
  p.paintCol = Math.floor(rng() * PAINT_COLORS.length) % PAINT_COLORS.length;
  p.browCut = some(0.14, BROW_CUTS.length);
  p.blind = some(0.05, BLIND_EYES.length);
  p.markSide = rng() < 0.5 ? 0 : 1;
  p.beardCol = 0;
  l.facePaint = encodePaint(p, g);
  return l;
}

// Block C2: heroFixedLook, underwearLook und styleIdOf stehen in editorLooks.ts (das Spiel braucht sie, bevor der Editor geladen ist)
export { heroFixedLook, styleIdOf, underwearLook } from './editorLooks';

export interface EditorResult {
  name: string;
  faction: Faction;
  style: FightStyle;
  blade: string;
  look: CharacterLook;
  /** 6.0: Kleiderschrank einer neuen Figur (gewähltes Aussehen je Platz; im Spiel schreibt der Spielstand selbst) */
  transmog?: Partial<Record<GearCat, string>>;
}

/** Was der Editor vom Spielstand braucht, um Ausrüstung anzulegen und zu färben (nur beim Ändern einer bestehenden Figur) */
export interface EditorGearHost {
  owned(): string[];
  worn(): Partial<Record<GearCat, string | null>>;
  equip(cat: GearCat, id: string | null): void;
  dyes(): Record<string, [string, string]>;
  dye(id: string, colors: [string, string] | null): void;
}

/** Kamera-Fokus (6.0: Kopf, Oberkörper, Ganzkörper) – Nahaufnahme des Gesichts, Beine und Rücken wählt der Editor je Bereich selbst */
export type CamPreset = 'gesicht' | 'kopf' | 'oberkoerper' | 'ganz' | 'beine' | 'ruecken';
export type StagePoseId = 'hafen' | 'kampf' | 'erwachen';
export type StageLightId = 'sonne' | 'tag' | 'laterne';

/** Die Haupt-Reiter des Editors (Block C2, seit 6.0 mit Kleiderschrank) */
export type Tab = 'gesicht' | 'augen' | 'haare' | 'koerper' | 'garderobe' | 'schrank' | 'waffen';
export const EDITOR_TABS: readonly { id: Tab; icon: IconId; label: string }[] = [
  { id: 'gesicht', icon: 'face', label: 'Gesicht & Herkunft' },
  { id: 'augen', icon: 'eye', label: 'Augen, Brauen & Narben' },
  { id: 'haare', icon: 'hair', label: 'Haare & Bärte' },
  { id: 'koerper', icon: 'body', label: 'Körperbau' },
  { id: 'garderobe', icon: 'coat', label: 'Garderobe' },
  { id: 'schrank', icon: 'chest', label: 'Kleiderschrank' },
  { id: 'waffen', icon: 'blades', label: 'Waffen' },
];
/** Kamera-Knöpfe auf der Bühne */
export const CAM_FOCUS: readonly { id: CamPreset; label: string }[] = [
  { id: 'kopf', label: 'Kopf' },
  { id: 'oberkoerper', label: 'Oberkörper' },
  { id: 'ganz', label: 'Ganzkörper' },
];
/** Haltungen auf dem Drehteller */
export const STAGE_POSES: readonly { id: StagePoseId; label: string }[] = [
  { id: 'hafen', label: 'Entspannte Hafen-Haltung' },
  { id: 'kampf', label: 'Kampfbereitschaft' },
  { id: 'erwachen', label: 'Sturm-Erwachen' },
];
/** Licht auf dem Schiffsdeck */
export const STAGE_LIGHTS: readonly { id: StageLightId; label: string }[] = [
  { id: 'tag', label: 'Tageslicht' },
  { id: 'sonne', label: 'Goldene Stunde' },
  { id: 'laterne', label: 'Kerzenlicht' },
];
/** Mimik zur Vorschau (nicht gespeichert: die Figur wechselt im Spiel selbst je nach Lage) */
export const MOOD_PREVIEW: readonly { id: ExpressionId; label: string }[] = [
  { id: 'hafen', label: 'Gelassen' }, { id: 'jubel', label: 'Freudig' }, { id: 'entschlossen', label: 'Entschlossen' },
  { id: 'grimmig', label: 'Grimmig' }, { id: 'erstaunt', label: 'Erstaunt' },
];
/** Bereiche der Beute-Ausrüstung (seit Block C2 hängen „Angelegt“ und „Rüstkammer“ an der Garderobe, die Waffen-Optik ist der Reiter „Waffen“) */
type Sub = 'waffe' | 'angelegt' | 'kammer';
export const ARMOR_SUBS: readonly { id: Sub; label: string }[] = [
  { id: 'waffe', label: 'Waffen-Optik' }, { id: 'angelegt', label: 'Angelegt' }, { id: 'kammer', label: 'Rüstkammer' },
];
/** Längste Beschriftung eines Knopfes, die ohne Kürzen in eine Zeile passt (Tests) */
export const EDITOR_LABEL_MAX = 26;

export const BLADES: Record<string, string> = { saebel: 'Säbel', langklinge: 'Langklinge', zweihaender: 'Zweihänder', doppel: 'Doppelklingen' };
export const STYLES: Record<FightStyle, string> = { faust: 'Faustkämpfer', schwert: 'Schwertkämpfer', effekt: 'Faji-Wirker' };
/** Kurzbeschreibung der Staturen (Schlüssel = Körperbau im Spielstand) */
export const BODY_INFO: Record<string, string> = { schmal: 'Schlank und flink', normal: 'Ausgewogen und sportlich', kraeftig: 'Breit und kräftig' };
const SLOT_ICON: Record<GearCat, string> = { head: '🪖', shoulder: '🛡', chest: '🦺', cloak: '🧣', hands: '🧤', legs: '👖', feet: '🥾', mainhand: '🗡', offhand: '🔪' };
/** Farben für Metall und Stoff, die man beim Färben zusätzlich sucht */
const DYE_COLORS = [...CLOTH_COLORS, '#9AA3AD', '#C9A13B', '#E3B04B', '#B070FF', '#7FD8FF', '#C8302A', '#F2F0EA', '#17121F'];
/** Größe der Grundfiguren in cm (Regler „Größe“ zeigt Grundgröße × Faktor; 4.9.5: Hero-Körper 1,76 m und 1,60 m) */
export const BASE_CM: Record<Gender, number> = { male: 176, female: 160 };
/** Anzeige eines Hero-Reglers (−1 … 1) */
export function sliderText(x: number): string { const p = Math.round(x * 100); return p === 0 ? 'Mitte' : `${p > 0 ? '+' : '−'}${Math.abs(p)}`; }

/** 4.6G.2: Kurzbeschreibung der Geschlechter (Karten im Reiter „Gesicht & Herkunft“) */
export const GENDER_INFO: Record<Gender, string> = { male: 'Breite Schultern, kantiges Kinn', female: 'Schmale Taille, eigene Haltung' };

/**
 * 4.6G.2: Aussehen auf ein anderes Geschlecht umstellen – Grundfrisur des Geschlechts, kein Bart bei Frauen, alles andere (Farben, Kleidung,
 * Hüte) bleibt. Rein (Tests).
 */
export function lookForGender(look: CharacterLook, g: Gender): CharacterLook {
  const out: CharacterLook = { ...look, gender: g };
  if (g === 'female') { out.beard = 'keiner'; out.height = Math.min(out.height, 1.02); }
  // 4.9.5b: Frisur des anderen Geschlechts → Gegenstück (Glatze bleibt beim Mann, bei der Frau wird sie zum Stufenschnitt)
  out.hair = heroHair(out.hair === 'glatze' && g === 'female' ? null : out.hair, g);
  return out;
}

export interface EditorOptions {
  /**
   * Neues Spiel (4.7D.1: Stufe B des Einstiegs): reiner Aussehens-Editor mit Name – Fraktion kommt aus dem Face-Off, Klasse, Formen und
   * Ultimate aus dem Showcase danach („Weiter zur Klassenwahl“). Keine Klassen-, Stil- oder Waffenwahl (der Reiter „Waffen“ ist nur Ansicht).
   */
  isNew: boolean;
  /** seit 4.9.5 gibt es nur noch Hero-Figuren – der Schalter bleibt für ältere Aufrufer und wirkt nicht mehr */
  anime?: boolean;
  initial: EditorResult;
  gear?: EditorGearHost;
  /** 6.0: Kleiderschrank (Aussehen getrennt von den Werten; auch bei einer neuen Figur) */
  wardrobe?: WardrobeHost;
  /** 6.0: Ort des Editors im Spiel (Spiegel der Kajüte, Schneiderei im Hafen) */
  place?: string;
  /** 4.7B: Klasse und Rolle der Figur im Spiel (Anzeige; die Klasse steht seit der Erschaffung fest) */
  classInfo?: string;
  /**
   * tryOn: Stücke, die nur zur Anprobe gezeigt werden (nicht angelegt); weapon (Block C2): Waffe, die nur zur Ansicht in der Hand bzw. im
   * Holster liegt (null = die eigene Waffe der Figur)
   */
  onChange: (r: EditorResult, styleId: StyleId, tryOn: string[] | null, weapon?: WeaponPreview | null) => void;
  onPreview: (kind: 'attack' | 'roll' | 'heavy') => void;
  /** Ziehen: dx dreht um die Figur, dy wandert auf dem Bogen nach oben/unten */
  onRotate: (dx: number, dy: number) => void;
  onZoom: (d: number) => void;
  onPreset: (p: CamPreset) => void;
  /** Farbiger Schein hinter der Figur (Seltenheit des gezeigten Stücks), null = aus */
  onAura: (color: string | null) => void;
  onSpin: (on: boolean) => void;
  /** 4.6G: Haltung, Licht, Mimik-Vorschau, Regler „Ausrüstungs-Aura“ (0 … 1) */
  onPose?: (p: StagePoseId) => void;
  onLight?: (l: StageLightId) => void;
  onMood?: (id: ExpressionId) => void;
  auraLevel?: number;
  onAuraLevel?: (v: number) => void;
  onDone: (r: EditorResult) => void;
  /** Einen Schritt zurück: in der Erschaffung zur Seitenwahl, im Spiel ins Pausenmenü */
  onCancel: () => void;
  /** Block C2: „Zurück zum Menü“ (fehlt der Rückruf, gilt `onCancel`) */
  onMenu?: () => void;
}

/** Sichtbare Sets der Rüstkammer: verborgene erst, wenn ein Stück im Besitz ist; die sichtbaren Socket-Sets hängen im Kleiderschrank (6.0) */
export function armorySets(owned: readonly string[]): GearSet[] {
  return SETS.filter((s) => !s.socketGear).filter((s) => !s.secret || Object.keys(s.pieces).some((c) => owned.includes(`${s.id}_${c}`)));
}

/** Unterbereiche der Garderobe: Hero-Teile, dazu Beute-Ausrüstung und Rüstkammer */
type WSub = WardrobeSub | 'angelegt' | 'kammer';
/** Kennungen der Reiter bis 4.9.5 (Prüfskripte, Lesezeichen) → neuer Reiter und Unterbereich */
const TAB_ALIAS: Readonly<Record<string, readonly [Tab, WSub?]>> = {
  kleidung: ['garderobe', 'oberteile'], accessoires: ['garderobe', 'huete'], ruestung: ['waffen'],
};
/** Kurze Beschriftungen der Bühnenleiste (die vollen Namen stehen als Titel am Knopf) */
const CAM_SHORT: Record<string, string> = {};
const POSE_SHORT: Record<StagePoseId, string> = { hafen: 'Stand', kampf: 'Kampfhaltung', erwachen: 'Erwachen' };
const LIGHT_SHORT: Record<StageLightId, string> = { tag: 'Tag', sonne: 'Goldene Stunde', laterne: 'Kerzenlicht' };
/** Gesten der Figur (Vorschau) */
const GESTURES = new Set(['attack', 'heavy', 'roll']);
/** Haut-Charakter, der beim Wechsel des Geschlechts bleibt – Wimpern, Lidstrich, Lippen und Brauenform folgen den Grundwerten des Geschlechts */
const KEEP_PAINT: readonly PaintId[] = ['freckles', 'mark', 'markSide', 'scar', 'warpaint', 'paintCol', 'tattoo', 'weather', 'blind', 'browCut'];
const SET_INFO: Record<string, string> = { leinen: 'Weißes Hemd, Hose mit roter Schärpe, Sandalen', kette: 'Kettenhemd, Kettenhose, Kettenstiefel', leder: 'Lederwams, Lederhose, Lederschuhe' };
const sec = themeSection;
const note = (html: string) => `<p class="skt-note">${html}</p>`;

/**
 * Charakter-Editor (Block C2): die Figur steht frei auf dem Schiffsdeck, die Oberfläche liegt als Theme „Schiefer & Messing“ (ui/uiTheme.ts,
 * css/theme.css) darüber – oben sechs Reiter, rechts das Options-Feld, unten die Bühnenleiste (Drehen, Kamera, Pose, Licht, Gesten) und die
 * Aktionen. Rein darstellend: Änderungen laufen über die Rückrufe in EditorOptions. Alle Knöpfe tragen `data-a` (Wahl), `data-p` (Bühne) oder
 * `data-z` (Zoom); ein einziger Lauscher an der Wurzel verteilt sie.
 */
export class CharacterEditor {
  private root: HTMLElement;
  private panel: HTMLElement;
  private banner: HTMLElement;
  private tab: Tab = 'gesicht';
  private wsub: WSub = 'sets';
  private r: EditorResult;
  /** Aussehen beim Öffnen („Zurücksetzen“) */
  private startLook: CharacterLook;
  private slot: GearCat = 'chest';
  /** Platz im Kleiderschrank */
  private wcat: GearCat = 'head';
  private tryOn: string[] | null = null;
  private tryName = '';
  private weapon: WeaponPreview | null = null;
  private spin = true;
  private cam: CamPreset = 'ganz';
  private pose: StagePoseId = 'hafen';
  /** Haltung vor dem Reiter „Waffen“ (der zeigt die Figur kampfbereit) */
  private poseBack: StagePoseId | null = null;
  private light: StageLightId = 'sonne';
  private mood: ExpressionId | null = null;
  private auraLevel: number;
  private pushT = 0;
  private turnT = 0;
  private viewKey = '';
  private readonly stopTurn = () => { if (this.turnT) { clearInterval(this.turnT); this.turnT = 0; } };

  /** 6.0: freie Fläche der Bühne als Anteile des Fensters (null = noch nicht gemessen) */
  free: FreeRect | null = null;
  private freeWatch: ResizeObserver | null = null;

  constructor(parent: HTMLElement, private o: EditorOptions) {
    this.r = structuredClone(o.initial);
    // Block C2: der Editor arbeitet immer mit der vollen Bemalung (alle Felder; damit trägt die Figur die Gesichts-Leinwand)
    this.r.look.facePaint = fullPaint(this.r.look);
    this.startLook = structuredClone(this.r.look);
    this.auraLevel = o.auraLevel ?? 0.7;
    this.root = document.createElement('div');
    this.root.className = `editor ed4 ${THEME_CLASS}${o.isNew ? '' : ' ed4-game'}`;
    const grp = (cap: string, html: string) => `<div class="ed4-grp"><span class="skt-kicker">${cap}</span>${html}</div>`;
    const short = <T extends string>(list: readonly { id: T; label: string }[], names: Record<string, string>) => list.map((b) => ({ id: b.id, label: names[b.id] ?? b.label, title: b.label }));
    this.root.innerHTML = `
      <div class="ed4-stage" aria-label="Vorschau – ziehen zum Drehen (auch nach oben und unten), Mausrad oder zwei Finger zum Zoomen"></div>
      <div class="ed4-shade"></div>
      <div class="ed4-frame">
        <header class="ed4-top">
          <div class="ed4-brand"><span class="skt-kicker">${o.isNew ? 'Schritt 2 von 3 · Dein Aussehen' : esc(o.place ?? 'Kapitänskajüte · Spiegel')}</span><h1 class="skt-h">${o.isNew ? 'Charakter-Erschaffung' : 'Aussehen &amp; Ausrüstung'}</h1></div>
          <nav class="ed4-tabs skt-panel" aria-label="Bereiche">${EDITOR_TABS.map((t) => `<button class="skt-tab" data-a="tab" data-v="${t.id}" aria-pressed="${t.id === this.tab}" title="${esc(t.label)}">${ICON[t.icon]}<span>${esc(t.label)}</span></button>`).join('')}</nav>
          ${o.isNew ? '<div class="ed4-step" aria-hidden="true"><span class="skt-kicker">Seite · Aussehen · Klasse</span><i class="done"></i><i class="on"></i><i></i></div>' : '<div class="ed4-step"></div>'}
        </header>
        <div class="ed4-free"><div class="skt-banner ed4-banner" hidden></div><span class="ed4-hint">Ziehen dreht · Mausrad zoomt</span></div>
        <aside class="ed4-panel skt-panel"></aside>
        <footer class="ed4-bottom">
          <div class="ed4-ctl">
            ${grp('Drehen', `<div class="ed4-icons"><button class="skt-icon" data-p="turn" data-v="-1" aria-label="Nach links drehen" title="Nach links drehen (halten)">${ICON.turnL}</button><button class="skt-icon" data-p="turn" data-v="1" aria-label="Nach rechts drehen" title="Nach rechts drehen (halten)">${ICON.turnR}</button><button class="skt-icon" data-p="spin" aria-pressed="true" aria-label="Langsam von selbst drehen" title="Langsam von selbst drehen">${ICON.spin}</button></div>`)}
            ${grp('Kamera', `<div class="ed4-icons">${themeSegment('Kamera', 'p', 'cam', short(CAM_FOCUS, CAM_SHORT), this.cam)}<button class="skt-icon" data-z="-0.12" aria-label="Näher" title="Näher">${ICON.plus}</button><button class="skt-icon" data-z="0.12" aria-label="Weiter weg" title="Weiter weg">${ICON.minus}</button></div>`)}
            ${grp('Pose', themeSegment('Pose', 'p', 'pose', short(STAGE_POSES, POSE_SHORT), this.pose))}
            ${grp('Licht', themeSegment('Licht', 'p', 'light', short(STAGE_LIGHTS, LIGHT_SHORT), this.light))}
            ${grp('Gesten', `<div class="skt-seg" role="group" aria-label="Gesten">${o.isNew ? '' : '<button class="mini" data-p="attack">Angriff</button><button class="mini" data-p="heavy">Schwer</button>'}<button data-p="roll">Rolle</button></div>`)}
          </div>
          <div class="ed4-actions">
            <button class="skt-btn" data-a="random" title="Würfelt ein neues Aussehen (das Geschlecht bleibt)">${ICON.dice}<span class="lbl">Zufalls-${o.initial.faction === 'marine' ? 'Rekrut' : 'Pirat'}</span></button>
            <button class="skt-btn" data-a="reset" title="Aussehen wie beim Öffnen des Editors" aria-label="Zurücksetzen">${ICON.reset}<span class="lbl ed4-opt">Zurücksetzen</span></button>
            ${o.isNew ? `<button class="skt-btn quiet" data-a="cancel" title="Einen Schritt zurück zur Wahl der Seite" aria-label="Zurück zur Seitenwahl">${ICON.prev}</button>` : ''}
            <button class="skt-btn" data-a="menu" title="${o.isNew ? 'Erschaffung abbrechen und zurück ins Hauptmenü' : o.place ? 'Änderungen verwerfen und zurück' : 'Änderungen verwerfen und zurück ins Menü'}" aria-label="${o.place ? 'Zurück' : 'Zurück zum Menü'}">${ICON.back}<span class="lbl">${o.place ? 'Zurück' : 'Zurück zum Menü'}</span></button>
            <button class="skt-btn primary" data-a="done">${o.isNew ? ICON.anchor : ICON.check}<span class="tx lbl"><small>${o.isNew ? 'Weiter zur Klassenwahl' : 'Aussehen übernehmen'}</small>${o.isNew ? 'In See stechen' : 'Bestätigen'}</span></button>
          </div>
        </footer>
      </div>`;
    parent.appendChild(this.root);
    // 6.0: die Bühne passt die Figur in die wirklich freie Fläche (zwischen Kopfleiste, Tafel und Fußleiste) – gemessen nur bei Größenwechsel
    const area = this.root.querySelector<HTMLElement>('.ed4-free')!;
    this.freeWatch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      const b = area.getBoundingClientRect(), w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
      this.free = b.width > 40 && b.height > 40 ? { x: Math.max(0, b.left / w), y: b.top / h, w: Math.min(w, b.width + Math.min(b.left, 0)) / w, h: b.height / h } : null;
    });
    this.freeWatch?.observe(area); this.freeWatch?.observe(this.root);
    this.panel = this.root.querySelector('.ed4-panel')!;
    this.banner = this.root.querySelector('.ed4-banner')!;

    const stage = this.root.querySelector<HTMLElement>('.ed4-stage')!;
    // Ziehen dreht (waagrecht rundum, senkrecht ein Stück über und unter die Figur), zwei Finger zoomen
    const pts = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    stage.addEventListener('pointerdown', (e) => {
      // der Hinweis „Ziehen dreht“ hat nach dem ersten Griff ausgedient
      this.root.classList.add('ed4-used');
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      stage.setPointerCapture(e.pointerId);
      pinch = 0;
    });
    stage.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) this.o.onZoom((pinch - d) * 0.004);
        pinch = d;
        p.x = e.clientX; p.y = e.clientY;
        return;
      }
      this.o.onRotate(e.clientX - p.x, e.clientY - p.y);
      p.x = e.clientX; p.y = e.clientY;
    });
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; };
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('wheel', (e) => { this.root.classList.add('ed4-used'); this.o.onZoom(Math.sign(e.deltaY) * 0.06); e.preventDefault(); }, { passive: false });

    this.root.addEventListener('click', (e) => this.onClick(e));
    // Dreh-Knöpfe: gedrückt halten dreht stufenlos
    this.root.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-p="turn"]');
      if (!b) return;
      const dir = +(b.dataset.v ?? 1) < 0 ? -1 : 1;
      this.stopTurn();
      this.o.onRotate(dir * 5, 0);
      this.turnT = window.setInterval(() => this.o.onRotate(dir * 3.4, 0), 16);
    });
    window.addEventListener('pointerup', this.stopTurn);
    window.addEventListener('pointercancel', this.stopTurn);
    window.addEventListener('blur', this.stopTurn);
    this.root.addEventListener('input', (e) => this.onInput(e.target as HTMLInputElement));
    this.root.addEventListener('change', (e) => {
      const el = e.target as HTMLInputElement;
      if (el.dataset.a === 'dyepick') this.dyePick(el.dataset.i === '1' ? 1 : 0, el.value);
    });
    this.render();
    this.changed(false);
  }

  // ---------- Zustand ----------

  private setCam(p: CamPreset) {
    this.cam = p;
    this.root.querySelectorAll<HTMLElement>('[data-p="cam"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === p)));
    this.o.onPreset(p);
  }

  private setPose(p: StagePoseId) {
    this.pose = p;
    this.mood = null;
    this.root.querySelectorAll<HTMLElement>('[data-p="pose"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === p)));
    this.o.onPose?.(p);
    if (this.tab === 'augen') this.render();
  }

  private setLight(l: StageLightId) {
    this.light = l;
    this.root.querySelectorAll<HTMLElement>('[data-p="light"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === l)));
    this.o.onLight?.(l);
  }

  /** Stil der Vorschau: in der Erschaffung unbewaffnet (die Klasse folgt erst im Showcase), sonst die Klasse der Figur */
  private stageStyle(): StyleId { return this.o.isNew ? 'faust' : styleIdOf(this.r.style, this.r.blade); }

  /** Stand an die Bühne geben (sofort; ein wartender Regler-Schub entfällt) */
  private push() {
    if (this.pushT) { clearTimeout(this.pushT); this.pushT = 0; }
    this.o.onChange(this.r, this.weapon ? this.weapon.style : this.stageStyle(), this.tryOn, this.weapon);
  }

  /** Regler ziehen: höchstens ein Schub je Bild an die Bühne (die Figur drosselt ihre Gesichts-Leinwand zusätzlich selbst) */
  private queuePush() {
    if (this.pushT) return;
    this.pushT = window.setTimeout(() => { this.pushT = 0; this.push(); }, 16);
  }

  private changed(rerender = true) {
    this.push();
    if (rerender) this.render(); else this.paintBanner();
  }

  private paintBanner() {
    const b = this.banner;
    const html = this.tryOn ? `<span>Anprobe: <b>${esc(this.tryName)}</b> – nicht angelegt</span><button class="skt-btn" data-a="tryoff">Beenden</button>`
      : this.weapon ? `<span>Waffen-Vorschau: <b>${esc(this.weapon.label)}</b> – nur Ansicht</span><button class="skt-btn" data-a="wpreview" data-v="-">Beenden</button>` : '';
    b.hidden = !html;
    if (b.innerHTML !== html) b.innerHTML = html;
  }

  private startTry(ids: string[], name: string) {
    this.tryOn = ids;
    this.tryName = name;
    const rar = ids.map((i) => EQUIP_BY_ID[i]?.rarity).find(Boolean);
    this.o.onAura(rar ? RARITY[rar].col : null);
    if (ids.length > 2) this.setCam('ganz');
    else if (ids.length === 1) { const c = catOf(EQUIP_BY_ID[ids[0]]); this.setCam(SOCKET_BY_ID[ids[0]] ? this.wardrobeCam(c) : this.camFor(c)); }
    this.changed();
  }

  private endTry() {
    this.tryOn = null;
    this.o.onAura(null);
    this.changed();
  }

  /** 4.9.5b: ein Feld der Gesichts-Bemalung setzen (Kodierung je Geschlecht) */
  private setPaint(f: PaintId, v: number) {
    const p: FacePaint = paintOf(this.r.look);
    p[f] = v;
    this.r.look.facePaint = encodePaint(p, genderOf(this.r.look));
  }

  private camFor(c: GearCat): CamPreset { return c === 'head' ? 'kopf' : c === 'legs' || c === 'feet' ? 'beine' : c === 'cloak' ? 'ruecken' : 'oberkoerper'; }

  /** passender Blick je Reiter und Unterbereich */
  private camForView(): CamPreset {
    switch (this.tab) {
      case 'gesicht': case 'augen': return 'gesicht';
      case 'haare': return 'kopf';
      case 'schrank': return this.wardrobeCam(this.wcat);
      case 'garderobe':
        switch (this.wsub) {
          case 'huete': return 'kopf';
          case 'oberteile': case 'umhaenge': case 'zubehoer': return 'oberkoerper';
          case 'hosen': case 'stiefel': return 'beine';
          case 'angelegt': return this.camFor(this.slot);
          default: return 'ganz';
        }
      default: return 'ganz';
    }
  }

  /** 6.0: Blick auf einen Platz des Kleiderschranks (Gürtel und Pistole sitzen an der Hüfte, Waffen brauchen die ganze Figur) */
  private wardrobeCam(c: GearCat): CamPreset {
    return c === 'head' ? 'kopf' : c === 'shoulder' ? 'oberkoerper' : c === 'cloak' ? 'ruecken' : c === 'legs' || c === 'offhand' ? 'beine' : 'ganz';
  }

  /** Offener Bereich (die Bühne richtet sich danach) */
  get section(): string { return this.tab; }

  private openTab(t: Tab, sub?: WSub) {
    const prev = this.tab;
    this.tab = t;
    if (sub) this.wsub = sub;
    if (prev === 'waffen' && t !== 'waffen') {
      // die Waffen-Vorschau gilt nur in ihrem Reiter: danach zeigt die Figur wieder ihren echten Stand und die Haltung von vorher
      const had = !!this.weapon;
      this.weapon = null;
      if (this.poseBack) { const p = this.poseBack; this.poseBack = null; this.setPose(p); }
      if (had) this.push();
    }
    if (t === 'waffen' && prev !== 'waffen') { this.poseBack = this.pose === 'hafen' ? 'hafen' : null; if (this.pose === 'hafen') this.setPose('kampf'); }
    // eine Anprobe aus dem Kleiderschrank oder der Rüstkammer endet mit dem Bereich
    if (this.tryOn && (t !== prev || !!sub)) { this.tryOn = null; this.o.onAura(null); this.push(); }
    // 6.0: ohne Kleidung zeigt die Figur ihre Ausrüstung nur im Kleiderschrank
    else if (t !== prev && (t === 'schrank' || prev === 'schrank')) this.push();
    this.setCam(this.camForView());
    this.render();
  }

  /** Gesichts-Vorlagen und Gesichtsregler: aus der Ganzkörper-Sicht an das Gesicht heranfahren */
  private focusFace() { if (this.cam === 'ganz' && (this.tab === 'gesicht' || this.tab === 'augen')) this.setCam('gesicht'); }

  private dyePick(i: 0 | 1, value: string) {
    const g = this.o.gear, id = g?.worn()[this.slot];
    if (!g || !id) return;
    const d = EQUIP_BY_ID[id];
    const cur = g.dyes()[id] ?? d.palette ?? ['#8A8F98', '#E3B04B'];
    const next: [string, string] = [cur[0], cur[1]];
    next[i] = value;
    g.dye(id, next);
    this.changed();
  }

  // ---------- Eingaben ----------

  private onInput(el: HTMLInputElement) {
    if (el.id === 'ed-name') { this.r.name = el.value; return; }
    const k = el.dataset.k;
    if (!k) return;
    const out = (text: string) => {
      el.style.setProperty('--v', sliderFill(+el.value, +el.min, +el.max));
      el.closest('label')?.querySelector('output')?.replaceChildren(text);
    };
    if (k === 'height') { this.r.look.height = +el.value / 100; out(`${Math.round(this.r.look.height * BASE_CM[genderOf(this.r.look)])} cm`); this.queuePush(); }
    if (k === 'shape') {
      // Regler der Hero-Figur (Shape Keys) – nur die Gewichte ändern sich, die Figur wird nicht neu angezogen
      const v = decodeShape(this.r.look.shape);
      const i = +(el.dataset.i ?? 0);
      v[i] = +el.value / 100;
      this.r.look.shape = encodeShape(v);
      out(sliderText(+el.value / 100));
      if (HERO_SLIDERS[i]?.group === 'gesicht') this.focusFace();
      else {
        // die Statur-Schnellwahl zeigt nur noch an, was die Regler wirklich hergeben (das Feld wird beim Ziehen nicht neu gebaut)
        const cur = bodyPresetOf(this.r.look);
        for (const b of this.panel.querySelectorAll<HTMLElement>('[data-a="bodypreset"]')) b.setAttribute('aria-pressed', String(b.dataset.v === cur));
      }
      this.queuePush();
    }
    if (k === 'paint') {
      // Gesichts-Bemalung – eine Leinwand je Figur, die Figur wird nicht neu angezogen
      this.setPaint(el.dataset.f as PaintId, +el.value / 100);
      out(`${el.value} %`);
      this.queuePush();
    }
    if (k === 'gearaura') { this.auraLevel = +el.value / 100; this.o.onAuraLevel?.(this.auraLevel); out(`${Math.round(this.auraLevel * 100)} %`); }
  }

  private onStage(p: string, v: string, e: Event) {
    switch (p) {
      case 'cam': this.setCam(v as CamPreset); return;
      case 'pose': this.poseBack = null; this.setPose(v as StagePoseId); if (this.tab === 'waffen') this.render(); return;
      case 'light': this.setLight(v as StageLightId); return;
      case 'spin':
        this.spin = !this.spin;
        this.root.querySelectorAll<HTMLElement>('[data-p="spin"]').forEach((b) => b.setAttribute('aria-pressed', String(this.spin)));
        this.o.onSpin(this.spin);
        return;
      // Maus und Finger drehen beim Halten (pointerdown); die Tastatur dreht je Druck um 30°
      case 'turn': if ((e as MouseEvent).detail === 0) this.o.onRotate((+v < 0 ? -1 : 1) * 52, 0); return;
      default: if (GESTURES.has(p)) this.o.onPreview(p as 'attack');
    }
  }

  private onClick(e: Event) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-a],[data-p],[data-z]');
    if (!el || !this.root.contains(el)) return;
    const v = el.dataset.v ?? '';
    if (el.dataset.z) { this.o.onZoom(+el.dataset.z); return; }
    if (el.dataset.p) { this.onStage(el.dataset.p, v, e); return; }
    const a = el.dataset.a!;
    const k = el.dataset.k as keyof CharacterLook;
    const look = this.r.look as unknown as Record<string, unknown>;
    switch (a) {
      case 'tab': {
        const alias = TAB_ALIAS[v];
        if (alias) this.openTab(alias[0], alias[1]);
        else if (EDITOR_TABS.some((t) => t.id === v)) this.openTab(v as Tab);
        return;
      }
      case 'sub': {
        // alte Kennung „waffe“ (Waffen-Optik) → Reiter „Waffen“
        if (v === 'waffe') { this.openTab('waffen'); return; }
        this.o.onAura(null);
        this.openTab('garderobe', v as WSub);
        return;
      }
      case 'set': look[k] = v; break;
      case 'toggle': look[k] = !look[k]; break;
      case 'cloth': if (v) look[k] = v; else delete look[k]; break;
      case 'mood': this.mood = v as ExpressionId; this.o.onMood?.(this.mood); this.render(); return;
      case 'gender': {
        // 4.6G.2: Geschlecht wechseln – Grundfigur, Haltung und Schnitte folgen, die übrigen Werte bleiben
        const g: Gender = v === 'female' ? 'female' : 'male';
        if (g === genderOf(this.r.look)) return;
        const old = paintOf(this.r.look);
        this.r.look = lookForGender(this.r.look, g);
        // die Schminke gehört zum Geschlecht (Wimpern, Lidstrich, Lippen), der Haut-Charakter (Narben, Wetterung, Tätowierung) bleibt
        const p = defaultPaint(g);
        for (const f of KEEP_PAINT) p[f] = old[f];
        this.r.look.facePaint = encodePaint(p, g);
        break;
      }
      case 'facepreset': {
        // Gesichts-Vorlage (Gesichtsregler, Augenfarbe, Hautton, Bemalung; Körperregler bleiben)
        const p = FACE_PRESETS[genderOf(this.r.look)].find((x) => x.id === v);
        if (!p) return;
        this.r.look = { ...this.r.look };
        applyFacePreset(this.r.look, p);
        this.focusFace();
        break;
      }
      case 'bodypreset': {
        // Körper-Schnellwahl (nur die Körperregler)
        const p = BODY_PRESETS.find((x) => x.id === v);
        if (!p) return;
        this.r.look = { ...this.r.look };
        applyBodyPreset(this.r.look, p);
        break;
      }
      case 'paint': this.setPaint(el.dataset.f as PaintId, +v); break;
      case 'heroset': {
        // 4.9.5: Starter-Set (Oberteil, Hose, Schuhe) oder zurück in die Unterwäsche
        const s = HERO_SETS.find((x) => x.id === v);
        this.r.look = s ? { ...this.r.look, top: s.top, legs: s.legs, feet: s.feet } : { ...this.r.look, top: 'keiner', legs: 'keiner', feet: 'keiner', hands: 'keiner', cape: 'keiner' };
        break;
      }
      case 'wpreview': {
        // Block C2: Waffe nur ansehen (Hand oder Holster) – die Waffe einer Figur bestimmt ihre Klasse, hier wird nichts gewählt
        this.weapon = HERO_WEAPON_PREVIEWS.find((w) => w.id === v) ?? null;
        break;
      }
      case 'random': this.r.look = heroRandomLook(Math.random, genderOf(this.r.look), this.r.faction); break;
      case 'reset': {
        this.r.look = structuredClone(this.startLook);
        this.tryOn = null;
        this.weapon = null;
        this.o.onAura(null);
        break;
      }
      case 'slot': this.slot = v as GearCat; this.setCam(this.camFor(this.slot)); this.o.onAura(null); this.render(); return;
      case 'wear': {
        const id = v === '-' ? null : v;
        this.o.gear?.equip(this.slot, id);
        const d = id ? EQUIP_BY_ID[id] : null;
        this.o.onAura(d?.rarity ? RARITY[d.rarity].col : null);
        break;
      }
      case 'dyeset': {
        const id = this.o.gear?.worn()[this.slot];
        if (!id) return;
        const [i, c] = v.split('|');
        const cur = this.o.gear!.dyes()[id] ?? EQUIP_BY_ID[id].palette ?? ['#8A8F98', '#E3B04B'];
        const next: [string, string] = [cur[0], cur[1]];
        next[+i as 0 | 1] = c;
        this.o.gear!.dye(id, next);
        break;
      }
      case 'dyereset': { const id = this.o.gear?.worn()[this.slot]; if (id) this.o.gear!.dye(id, null); break; }
      case 'try': {
        const set = SETS.find((s) => s.id === v);
        if (!set) return;
        this.startTry((Object.keys(set.pieces) as GearCat[]).map((c) => `${set.id}_${c}`), set.n);
        return;
      }
      case 'trypiece': { const d = EQUIP_BY_ID[v]; if (d) this.startTry([v], d.n); return; }
      case 'tryoff': this.endTry(); return;
      // 6.0: Kleiderschrank – Platz wählen, Aussehen wählen (erneut antippen = wieder wie angelegt), ganzes Set, Sprung zu einem Stück
      case 'wslot': this.wcat = v as GearCat; this.tryOn = null; this.setCam(this.wardrobeCam(this.wcat)); break;
      case 'wmode': this.o.wardrobe?.pick(this.wcat, v === '-' ? null : v); this.tryOn = null; break;
      case 'wlook': {
        const w = this.o.wardrobe, p = SOCKET_BY_ID[v];
        if (!w || !p) return;
        w.pick(p.cat, w.chosen()[p.cat] === v ? null : v);
        this.tryOn = null;
        break;
      }
      case 'wgoto': {
        const p = SOCKET_BY_ID[v];
        if (!p) return;
        this.wcat = p.cat;
        this.setCam(this.wardrobeCam(p.cat));
        this.panel.querySelector('.ed4-body')?.scrollTo({ top: 0 });
        if (!this.o.wardrobe?.looks().includes(v)) { this.startTry([v], p.n); return; }
        this.tryOn = null;
        break;
      }
      case 'wsetlook': {
        for (const p of SOCKET_PIECES) if (p.set === v) this.o.wardrobe?.pick(p.cat, p.id);
        this.tryOn = null;
        this.setCam('ganz');
        break;
      }
      case 'wearset': {
        const set = SETS.find((s) => s.id === v), owned = this.o.gear?.owned() ?? [];
        if (!set) return;
        for (const c of Object.keys(set.pieces) as GearCat[]) { const id = `${set.id}_${c}`; if (owned.includes(id)) this.o.gear!.equip(c, id); }
        this.endTry();
        return;
      }
      case 'done': {
        // leerer oder nur aus Leerzeichen bestehender Name: Standardname statt eines namenlosen Helden
        const name = this.r.name.replace(/\s+/g, ' ').trim().slice(0, 24);
        this.r.name = name || (this.r.faction === 'pirat' ? 'Fynn' : 'Rekrut');
        this.o.onAura(null);
        this.o.onDone(this.r);
        return;
      }
      case 'cancel': this.o.onAura(null); this.o.onCancel(); return;
      case 'menu': this.o.onAura(null); (this.o.onMenu ?? this.o.onCancel)(); return;
      default: return;
    }
    this.changed();
  }

  // ---------- Bausteine ----------

  private val(k: keyof CharacterLook): unknown { return (this.r.look as unknown as Record<string, unknown>)[k]; }

  /** Farbfelder einer benannten Palette; ein gespeicherter Wert außerhalb der Palette bleibt als eigenes Feld wählbar */
  private tones(k: 'skin' | 'hairColor' | 'eyeColor', list: readonly Tone[], label: string): string {
    const cur = String(this.val(k) ?? '').toUpperCase();
    const known = list.some((t) => t.hex.toUpperCase() === cur);
    const sw = (hex: string, name: string) => `<button class="skt-sw" style="--c:${hex}" data-a="set" data-k="${k}" data-v="${hex}" aria-pressed="${cur === hex.toUpperCase()}" aria-label="${label}: ${esc(name)}" title="${esc(name)}"></button>`;
    const own = !known && /^#[0-9A-F]{6}$/.test(cur);
    return `<div class="skt-sws">${list.map((t) => sw(t.hex, t.label)).join('')}${own ? sw(cur, 'Bisherige Farbe') : ''}</div><p class="skt-swname">${esc(known ? toneLabel(list, cur) : own ? 'Bisherige Farbe' : '')}</p>`;
  }

  private chip(a: string, attrs: string, label: string, on: boolean) { return `<button class="skt-chip" data-a="${a}" ${attrs} aria-pressed="${on}">${esc(label)}</button>`; }

  /** Auswahl eines Felds der Gesichts-Bemalung (Index) */
  private pick(f: PaintId, opts: readonly { label: string }[]) {
    const cur = Math.round(paintOf(this.r.look)[f]);
    return `<div class="skt-chips">${opts.map((o, i) => this.chip('paint', `data-f="${f}" data-v="${i}"`, o.label, cur === i)).join('')}</div>`;
  }

  /** Farbfelder eines Felds der Gesichts-Bemalung (Index in die Farbliste) */
  private paintSw(f: PaintId, cols: readonly string[], label: string, names?: readonly string[]) {
    const cur = Math.round(paintOf(this.r.look)[f]);
    return `<div class="skt-sws">${cols.map((c, i) => `<button class="skt-sw" style="--c:${c}" data-a="paint" data-f="${f}" data-v="${i}" aria-pressed="${cur === i}" aria-label="${label}: ${esc(names?.[i] ?? c)}" title="${esc(names?.[i] ?? label)}"></button>`).join('')}</div>`;
  }

  /** Anteils-Regler eines Felds der Gesichts-Bemalung (0 … 100 %) */
  private pct(f: PaintId, label: string, ends?: readonly [string, string]) {
    const v = Math.round(paintOf(this.r.look)[f] * 100);
    return themeSlider({ label, min: 0, max: 100, step: 3, value: v, out: `${v} %`, data: { k: 'paint', f }, ends });
  }

  /** Regler der Hero-Figur (Morph-Ziel; Frau-Regler nur bei der Frau) – beidseitig, Füllung von der Mitte */
  private shapeSlider(id: string): string {
    const i = HERO_SLIDERS.findIndex((s) => s.id === id);
    const s = HERO_SLIDERS[i];
    if (!s || (s.female && genderOf(this.r.look) !== 'female')) return '';
    const v = decodeShape(this.r.look.shape)[i];
    const ends = s.lo && s.hi ? [s.lo, s.hi] as const : BODY_SLIDER_ENDS[s.id] ?? null;
    return themeSlider({ label: s.label, min: -100, max: 100, step: 3, value: Math.round(v * 100), out: sliderText(v), data: { k: 'shape', i }, ends, mid: true });
  }

  /** Auswahl der Hero-Teile eines Platzes; `none` = Kennung für „nichts“ */
  private heroChips(slot: HeroSlot, k: keyof CharacterLook, none: string, noneLabel: string, skip: (id: string) => boolean = () => false) {
    const raw = this.val(k);
    const cur = raw === undefined ? none : raw;
    const list = heroChoices(slot, genderOf(this.r.look)).filter((i) => !skip(i.id) || cur === i.id);
    return `<div class="skt-chips">${this.chip('set', `data-k="${k}" data-v="${none}"`, noneLabel, cur === none)}${list.map((i) => this.chip('set', `data-k="${k}" data-v="${i.id}"`, i.label, cur === i.id)).join('')}</div>`;
  }

  private toggle(k: keyof CharacterLook, label: string) { return this.chip('toggle', `data-k="${k}"`, label, !!this.val(k)); }

  /** die drei Starter-Sets und die Unterwäsche als Karten */
  private heroSets() {
    const l = this.r.look;
    const bare = (!l.top || l.top === 'keiner') && (!l.legs || l.legs === 'keiner') && (!l.feet || l.feet === 'keiner');
    return `<div class="skt-cards two">${HERO_SETS.map((s) => `<button class="skt-card" data-a="heroset" data-v="${s.id}" aria-pressed="${l.top === s.top && l.legs === s.legs && l.feet === s.feet}"><b>${esc(s.label)}</b><small>${SET_INFO[s.id] ?? ''}</small></button>`).join('')}<button class="skt-card" data-a="heroset" data-v="-" aria-pressed="${bare}"><b>Unterwäsche</b><small>Nur Grundkleidung</small></button></div>`;
  }

  private rarityPill(r?: Rarity) { return r ? `<span class="ed4-rar" style="--c:${RARITY[r].col}">${RARITY[r].mark} ${RARITY[r].n}</span>` : ''; }

  private pieceCard(d: EquipDef, active: boolean, action: string) {
    const rc = d.rarity ? RARITY[d.rarity].col : '#8a8f98';
    const set = d.set ? SETS.find((s) => s.id === d.set) : null;
    return `<button class="ed4-item" style="--c:${rc}" data-a="${action}" data-v="${d.id}" aria-pressed="${active}">
      <span class="ic">${SLOT_ICON[catOf(d)]}</span>
      <span class="tx"><b>${esc(d.n)}</b><small>${esc(d.d ?? '')}</small><small>${this.rarityPill(d.rarity)} ${set ? esc(set.n) : ''}${d.level ? ` · ab Stufe ${d.level}` : ''}</small></span>
    </button>`;
  }

  // ---------- Reiter ----------

  /** 1 · Gesicht & Herkunft: Name, Geschlecht, zwölf Vorlagen (sechs je Grundfigur), Hautton, Wetterung, alle Gesichtsregler in Gruppen */
  private faceTab(): string {
    const r = this.r, g = genderOf(r.look);
    return (this.o.isNew ? sec('Name', `<input id="ed-name" class="skt-input" maxlength="24" value="${esc(r.name)}" autocomplete="off" spellcheck="false" aria-label="Name">`) : '')
      + sec('Geschlecht', `<div class="ed4-gender">${(Object.keys(GENDERS) as Gender[]).map((x) => `<button class="skt-card" data-a="gender" data-v="${x}" aria-pressed="${g === x}"><b>${GENDERS[x]}</b><small>${GENDER_INFO[x]}</small></button>`).join('')}</div>`)
      + sec('Gesichts-Vorlagen', `<div class="skt-cards two">${FACE_PRESETS[g].map((x) => `<button class="skt-card" data-a="facepreset" data-v="${x.id}"><b>${esc(x.label)}</b><small>${esc(FACE_PRESET_INFO[x.id] ?? '')}</small></button>`).join('')}</div>${note('Setzt Gesichtszüge, Augen, Haut und Haut-Charakter – danach frei anpassbar.')}`)
      + sec('Hautton', this.tones('skin', HERO_SKIN_TONES, 'Hautton'))
      + sec('Wetterung & Alter', this.pct('weather', 'Wettergegerbt', ['glatt', 'gegerbt']) + this.pct('freckles', 'Sommersprossen'))
      + FACE_SLIDER_GROUPS.map((grp) => sec(grp.label, grp.sliders.map((id) => this.shapeSlider(id)).join(''))).join('');
  }

  /** 2 · Augen, Brauen & Narben: Augenfarbe und Milchauge, Brauen, Narben, Kajal und Kriegsbemalung, Tätowierungen, Schminke, Mimik-Vorschau */
  private eyesTab(): string {
    const p = paintOf(this.r.look);
    const sided = Math.round(p.scar) > 0 || Math.round(p.tattoo) > 0 || Math.round(p.mark) > 0;
    const side = sided ? `<h4 class="skt-sub">Seite</h4><div class="skt-chips tight">${['Linke Seite', 'Rechte Seite'].map((t, i) => this.chip('paint', `data-f="markSide" data-v="${i}"`, t, Math.round(p.markSide) === i)).join('')}</div>` : '';
    return sec('Augenfarbe', this.tones('eyeColor', HERO_EYE_TONES, 'Augenfarbe') + `<h4 class="skt-sub">Milchauge (trübe Iris)</h4>${this.pick('blind', BLIND_EYES)}`)
      + sec('Brauen', this.pick('browShape', BROW_SHAPES) + `<div class="ed4-gap"></div>` + this.pct('browThick', 'Dichte', ['fein', 'dicht']) + `<h4 class="skt-sub">Kerbe in der Braue</h4>${this.pick('browCut', BROW_CUTS)}`)
      + sec('Narben', this.pick('scar', FACE_SCARS) + side)
      + sec('Kajal & Kriegsbemalung', this.pick('warpaint', WAR_PAINTS) + (Math.round(p.warpaint) > 0 ? `<h4 class="skt-sub">Farbe</h4>${this.paintSw('paintCol', PAINT_COLORS.map((c) => c.hex), 'Farbe der Bemalung', PAINT_COLORS.map((c) => c.label))}` : ''))
      + sec('Tätowierungen', this.pick('tattoo', FACE_TATTOOS))
      + sec('Wimpern & Lidstrich', this.pct('lashes', 'Wimpern') + this.pct('liner', 'Lidstrich'))
      + sec('Lidschatten', this.paintSw('shadowCol', SHADOW_COLORS, 'Lidschatten') + `<div class="ed4-gap"></div>` + this.pct('shadow', 'Stärke'))
      + sec('Lippen & Rouge', this.paintSw('lipCol', LIP_COLORS, 'Lippenfarbe') + `<div class="ed4-gap"></div>` + this.pct('lip', 'Lippenfarbe') + this.pct('blush', 'Rouge'))
      + sec('Alte Seemanns-Zeichen', this.pick('mark', FACE_MARKS) + note('Die schlichten Narben und Tätowierungen aus früheren Fassungen – mit den neuen frei mischbar.'))
      + sec('Mimik-Vorschau', `<div class="skt-chips">${MOOD_PREVIEW.map((m) => this.chip('mood', `data-v="${m.id}"`, m.label, this.mood === m.id)).join('')}</div>${note('Nur zur Vorschau – im Spiel wechselt die Miene von selbst.')}`);
  }

  /** 3 · Haare & Bärte: Frisur, Haarfarbe; beim Mann Stoppeln auf der Haut, 3D-Bärte und die Bartfarbe (Standard: wie das Haar) */
  private hairTab(): string {
    const female = genderOf(this.r.look) === 'female';
    let html = sec('Frisur', this.heroChips('hair', 'hair', 'glatze', 'Glatze')) + sec('Haarfarbe', this.tones('hairColor', HERO_HAIR_TONES, 'Haarfarbe'));
    if (female) return html;
    const bc = Math.round(paintOf(this.r.look).beardCol);
    html += sec('Bart', `<h4 class="skt-sub">Stoppeln (auf der Haut)</h4>${this.pick('stubble', STUBBLE_STYLES)}`
      + `<h4 class="skt-sub">Bart (3D)</h4>${this.heroChips('beard', 'beard', 'keiner', 'Kein Bart', (id) => id === 'stoppeln')}`
      + note('Stoppeln liegen direkt auf der Haut und lassen sich mit jedem Bart mischen.'));
    html += sec('Bartfarbe', `<div class="skt-sws"><button class="skt-sw link" data-a="paint" data-f="beardCol" data-v="0" aria-pressed="${bc === 0}" aria-label="Bartfarbe: wie das Haar" title="Wie das Haar">${ICON.link}</button>${HERO_HAIR_TONES.map((t, i) => `<button class="skt-sw" style="--c:${t.hex}" data-a="paint" data-f="beardCol" data-v="${i + 1}" aria-pressed="${bc === i + 1}" aria-label="Bartfarbe: ${esc(t.label)}" title="${esc(t.label)}"></button>`).join('')}</div><p class="skt-swname">${bc === 0 ? 'Wie das Haar' : esc(HERO_HAIR_TONES[bc - 1]?.label ?? '')}</p>`);
    return html;
  }

  /** 4 · Körperbau: Schnellwahl, Größe und die echten Körperregler */
  private bodyTab(): string {
    const l = this.r.look, g = genderOf(l), female = g === 'female';
    const cur = bodyPresetOf(l);
    const cm = Math.round(l.height * BASE_CM[g]);
    return sec('Statur', `<div class="skt-cards three">${BODY_PRESETS.map((p) => `<button class="skt-card" data-a="bodypreset" data-v="${p.id}" aria-pressed="${cur === p.id}"><b>${esc(p.label)}</b><small>${esc(p.info)}</small></button>`).join('')}</div>${note('Schnellwahl für die Regler darunter – danach frei anpassbar.')}`)
      + sec('Größe', themeSlider({ label: 'Größe', min: 90, max: 110, step: 1, value: Math.round(l.height * 100), out: `${cm} cm`, data: { k: 'height' }, ends: ['klein', 'groß'] }))
      + sec('Körper-Regler', ['gewicht', 'statur', 'taille', 'oberweite', 'huefte'].map((id) => this.shapeSlider(id)).join('')
        + note(female ? 'Gewicht, Muskeln, Taille, Oberweite und Hüfte – Kleidung, Rüstung und Umhänge folgen jeder Form.' : 'Gewicht und Muskeln – Kleidung, Rüstung und Umhänge folgen jeder Form.'));
  }

  private gearTab(): string {
    const g = this.o.gear!;
    const owned = g.owned(), worn = g.worn(), dyes = g.dyes();
    const doll = `<div class="ed4-doll">${GEAR_CATS.map((c) => {
      const d = worn[c] ? EQUIP_BY_ID[worn[c]!] : null;
      const rc = d?.rarity ? RARITY[d.rarity].col : '#6a6458';
      return `<button class="ed4-slot" style="--c:${rc}" data-a="slot" data-v="${c}" aria-pressed="${this.slot === c}" title="${CAT_LABEL[c]}"><span class="ic">${SLOT_ICON[c]}</span><small>${CAT_LABEL[c]}</small><em>${esc(d?.n ?? 'leer')}</em></button>`;
    }).join('')}</div>`;
    const mine = owned.map((id) => EQUIP_BY_ID[id]).filter((d): d is EquipDef => !!d && catOf(d) === this.slot);
    const list = `<h4 class="skt-sub">${CAT_LABEL[this.slot]} (${mine.length} im Beutel)</h4>
      <div class="ed4-list">
        <button class="ed4-item" data-a="wear" data-v="-" aria-pressed="${!worn[this.slot]}"><span class="ic">✕</span><span class="tx"><b>Nichts anlegen</b><small>Dein eigener Look aus der Garderobe zeigt sich.</small></span></button>
        ${mine.map((d) => this.pieceCard(d, worn[this.slot] === d.id, 'wear')).join('') || note('Hier liegt noch nichts. Besiege Gegner, öffne Truhen oder kaufe Sets beim Ausrüster – in der Rüstkammer siehst du, was es gibt.')}
      </div>`;
    const cur = worn[this.slot] ? EQUIP_BY_ID[worn[this.slot]!] : null;
    let dye = '';
    if (cur) {
      const pal = dyes[cur.id] ?? cur.palette ?? ['#8A8F98', '#E3B04B'];
      const row = (i: 0 | 1, label: string) => `<div class="ed4-dye"><h4 class="skt-sub">${label}</h4><div class="skt-sws">${DYE_COLORS.map((c) => `<button class="skt-sw" style="--c:${c}" data-a="dyeset" data-v="${i}|${c}" aria-pressed="${pal[i].toUpperCase() === c.toUpperCase()}" aria-label="${label}: ${c}"></button>`).join('')}<label class="skt-sw pick" style="--c:${pal[i]}" title="Eigene Farbe"><input type="color" data-a="dyepick" data-i="${i}" value="${pal[i]}" aria-label="Eigene Farbe ${label}"></label></div></div>`;
      dye = sec(`Farben · ${cur.n}`, `${row(0, 'Hauptfarbe')}${row(1, 'Zierfarbe (Borten, Metall, Leuchten)')}<button class="skt-btn" data-a="dyereset">Werksfarben</button>`);
    }
    const sb = setBonuses(GEAR_CATS.map((c) => worn[c]).filter(Boolean).map((id) => EQUIP_BY_ID[id!]));
    const bonus = sb.length ? sec('Setbonus', `<ul class="ed4-bonus">${sb.map((s) => { const set = SETS.find((x) => x.id === s.set)!; return `<li><b>${esc(set.n)}</b> ${s.n}/${s.total} ${s.bonus ? `<i>${esc(describeBonus(s.bonus))}</i>` : `<span>ab ${setSteps(set)[0].n} Teilen: ${esc(describeBonus(setSteps(set)[0].bonus))}</span>`}</li>`; }).join('')}</ul>`) : '';
    return doll + list + dye + bonus;
  }

  private setCard(set: GearSet): string {
    const owned = this.o.gear?.owned() ?? [];
    const cats = Object.keys(set.pieces) as GearCat[];
    const have = cats.filter((c) => owned.includes(`${set.id}_${c}`)).length;
    const rc = RARITY[set.rarity].col;
    const trying = this.tryOn?.length && this.tryOn.every((i) => EQUIP_BY_ID[i]?.set === set.id) && this.tryOn.length === cats.length;
    return `<div class="ed4-set${set.endgame ? ' endgame' : ''}" style="--c:${rc}">
      <div class="ed4-sethead"><b>${esc(set.n)}</b>${this.rarityPill(set.rarity)}<span class="skt-kicker">ab Stufe ${set.level}</span></div>
      <p>${esc(set.d)}</p>
      ${set.source ? `<p>${esc(set.source)}</p>` : ''}
      <div class="ed4-pieces">${cats.map((c) => { const id = `${set.id}_${c}`, d = EQUIP_BY_ID[id], own = owned.includes(id); return `<button class="ed4-piece${own ? ' own' : ''}" data-a="trypiece" data-v="${id}" title="${esc(d.n)} – anprobieren" aria-label="${esc(d.n)} anprobieren">${SLOT_ICON[c]}<i>${own ? '✓' : '🔒'}</i></button>`; }).join('')}</div>
      <p>Setbonus: ${setSteps(set).map((x) => `${x.n === cats.length ? 'komplett' : `ab ${x.n} Teilen`} ${esc(describeBonus(x.bonus))}`).join(' · ')}</p>
      <div class="ed4-row"><button class="skt-btn" data-a="${trying ? 'tryoff' : 'try'}" data-v="${set.id}">${trying ? 'Anprobe beenden' : 'Ganzes Set anprobieren'}</button>${have && this.o.gear ? `<button class="skt-btn" data-a="wearset" data-v="${set.id}">Anlegen (${have}/${cats.length})</button>` : ''}</div>
    </div>`;
  }

  /** Unterbereiche der Garderobe: „Angelegt“ nur mit Spielstand (Beute-Ausrüstung) */
  private wardrobeSubs(): { id: WSub; label: string }[] {
    const extra = ARMOR_SUBS.filter((s) => s.id === 'kammer' || (s.id === 'angelegt' && !!this.o.gear)) as { id: WSub; label: string }[];
    return [...WARDROBE_SUBS, ...extra];
  }

  /** 5 · Garderobe: Sets, Hüte, Oberteile, Hosen, Stiefel, Umhänge, Zubehör; dazu Beute-Ausrüstung und Rüstkammer */
  private wardrobeTab(): string {
    const r = this.r, female = genderOf(r.look) === 'female';
    switch (this.wsub) {
      case 'farben': return this.colorTab();
      case 'huete': return sec('Kopfbedeckung', this.heroChips('hat', 'hat', 'keiner', 'Keine') + note('Unter dem Hut liegt die Frisur flach an – der oben offene Kronenreif sitzt auf der vollen Frisur.'));
      case 'oberteile': return sec('Oberteil', this.heroChips('top', 'top', 'keiner', 'Keins'));
      case 'hosen': return sec('Hose', this.heroChips('legs', 'legs', 'keiner', 'Unterwäsche'));
      case 'stiefel': return sec('Stiefel & Schuhe', this.heroChips('feet', 'feet', 'keiner', 'Barfuß'));
      case 'umhaenge': return sec('Umhang', this.heroChips('cape', 'cape', 'keiner', 'Kein Umhang') + note('Umhänge und Schulterstücke liegen über jedem Oberteil.'));
      case 'zubehoer': {
        const glasses = !!r.look.glasses && r.look.glasses !== 'keine';
        return sec('Arme', this.heroChips('hands', 'hands', 'keiner', 'Frei'))
          + sec('Schmuck & Zubehör', `<div class="skt-chips">${this.chip('set', `data-k="glasses" data-v="${glasses ? 'keine' : 'rund'}"`, 'Brille', glasses)}${this.toggle('eyepatch', 'Augenklappe')}${this.toggle('earring', female ? 'Ohrringe' : 'Ohrring')}</div>`);
      }
      case 'angelegt': return this.gearTab();
      case 'kammer': {
        const owned = this.o.gear?.owned() ?? [];
        return note(this.o.gear ? 'Alle Rüstungssets des Spiels. Probiere jedes Stück an – auch das, was du noch nicht gefunden hast. Anprobe ändert nichts an deiner Ausrüstung.' : 'So sieht Ausrüstung später aus. Probiere die Sets an, um zu sehen, worauf du hinarbeitest.')
          + `<div class="ed4-gap"></div>` + armorySets(owned).map((s) => this.setCard(s)).join('');
      }
      default: return sec('Starter-Sets', this.heroSets() + note('Ein Set legt Oberteil, Hose und Schuhe auf einmal an – jedes Teil lässt sich danach einzeln tauschen.'));
    }
  }

  /** 6.0: zwei Farben des Grund-Outfits (Uniforms auf den vorhandenen Stoffen – Webung, Nähte und Abnutzung bleiben) */
  private colorTab(): string {
    const row = (k: 'clothA' | 'clothB', label: string, plain: string, info: string) => {
      const cur = String(this.val(k) ?? '').toUpperCase(), tone = CLOTH_TONES.find((t) => t.hex.toUpperCase() === cur);
      const gear = 'Wie die Ausrüstung', raw = cur === CLOTH_PLAIN.toUpperCase() || (this.o.isNew && !cur);
      return sec(label, `<div class="skt-chips">${this.o.isNew ? '' : `<button class="skt-chip" data-a="cloth" data-k="${k}" data-v="" aria-pressed="${!cur}">${gear}</button>`}<button class="skt-chip" data-a="cloth" data-k="${k}" data-v="${this.o.isNew ? '' : CLOTH_PLAIN}" aria-pressed="${raw}">${plain}</button></div><div class="ed4-gap"></div><div class="skt-sws">${CLOTH_TONES.map((t) =>
        `<button class="skt-sw" style="--c:${t.hex}" data-a="cloth" data-k="${k}" data-v="${t.hex}" aria-pressed="${cur === t.hex.toUpperCase()}" aria-label="${label}: ${esc(t.label)}" title="${esc(t.label)}"></button>`).join('')}</div>
        <p class="skt-swname">${esc(tone?.label ?? (raw ? plain : cur ? 'Eigene Farbe' : gear))}</p>${note(info)}`);
    };
    const L = this.r.look, bare = [L.top, L.legs, L.cape].every((v) => !v || v === 'keiner');
    return (bare ? note('Deine Figur trägt noch keine Kleidung. Wähle zuerst unter <b>Sets</b> oder <b>Oberteile</b> etwas aus, dann siehst du die Farben sofort.') + '<div class="ed4-gap"></div>' : '') + row('clothA', 'Hauptfarbe', 'Wie vom Schneider', 'Färbt den Stoff von Oberteil, Hose und Umhang – Falten, Nähte und Flicken bleiben, wie sie sind.')
      + row('clothB', 'Zierfarbe', 'Wie vom Schneider', 'Färbt Schärpen, Borten, Säume und Lederzeug.');
  }

  /** 6.0 · Kleiderschrank: das Aussehen der sichtbaren Ausrüstung, getrennt von ihren Werten */
  private closetTab(): string {
    const w = this.o.wardrobe;
    return w ? wardrobeHtml(w, { cat: this.wcat, tryOn: this.tryOn, style: this.o.isNew ? '' : this.stageStyle(), isNew: this.o.isNew }) : '';
  }

  /** 6 · Waffen: alle 15 Waffen zur Ansicht in der Hand oder im Holster – gewählt wird nichts (die Klasse bestimmt die Waffe) */
  private weaponTab(): string {
    const r = this.r;
    const carry = `<div class="skt-seg" role="group" aria-label="Tragweise"><button data-p="pose" data-v="hafen" aria-pressed="${this.pose === 'hafen'}">Im Holster</button><button data-p="pose" data-v="kampf" aria-pressed="${this.pose === 'kampf'}">Kampfbereit</button></div>`;
    return sec('Vorschau', carry + note(this.o.isNew
      ? 'Sieh dir jede Waffe an deiner Figur an – in der Hand oder im Holster. <b>Gewählt wird hier nichts:</b> Klasse, Formen und Ultimate folgen im nächsten Schritt.'
      : `Sieh dir jede Waffe an deiner Figur an. <b>${esc(this.o.classInfo ?? `${STYLES[r.style]}${r.style === 'schwert' ? ` · ${BLADES[r.blade as keyof typeof BLADES] ?? ''}` : ''}`)}</b> – deine Klasse steht seit Spielbeginn fest, ihr Klassenbaum wächst mit dir (Taste N).`))
      + `<div class="skt-chips ed4-own">${this.chip('wpreview', 'data-v="-"', this.o.isNew ? 'Ohne Vorschau' : 'Eigene Waffe', !this.weapon)}</div>`
      + WEAPON_GROUPS.map((grp) => sec(grp.label, `<div class="skt-cards two">${HERO_WEAPON_PREVIEWS.filter((w) => w.group === grp.id).map((w) => `<button class="skt-card" data-a="wpreview" data-v="${w.id}" aria-pressed="${this.weapon?.id === w.id}"><b>${esc(w.label)}</b><small>${esc(w.info)}</small></button>`).join('')}</div>`)).join('')
      + sec('Ausrüstungs-Aura', themeSlider({ label: 'Stärke', min: 0, max: 100, step: 5, value: Math.round(this.auraLevel * 100), out: `${Math.round(this.auraLevel * 100)} %`, data: { k: 'gearaura' } })
        + note('Funken, Glut und Sternenstaub der Kaiser- und Endgame-Sets samt leuchtender Säume. Im Kampf werden sie stärker.'));
  }

  private render() {
    let subs = '';
    let body = '';
    switch (this.tab) {
      case 'gesicht': body = this.faceTab(); break;
      case 'augen': body = this.eyesTab(); break;
      case 'haare': body = this.hairTab(); break;
      case 'koerper': body = this.bodyTab(); break;
      case 'garderobe': {
        const list = this.wardrobeSubs();
        if (!list.some((s) => s.id === this.wsub)) this.wsub = 'sets';
        subs = `<div class="skt-chips tight ed4-subs" role="tablist">${list.map((s) => this.chip('sub', `data-v="${s.id}"`, s.label, this.wsub === s.id)).join('')}</div>`;
        body = this.wardrobeTab();
        break;
      }
      case 'schrank': body = this.closetTab(); break;
      case 'waffen': body = this.weaponTab(); break;
    }
    const i = EDITOR_TABS.findIndex((t) => t.id === this.tab);
    // Rollposition und Tastatur-Fokus über den Neuaufbau retten (gleicher Bereich)
    const key = `${this.tab}/${this.tab === 'garderobe' ? this.wsub : ''}`;
    const y = key === this.viewKey ? this.panel.querySelector('.ed4-body')?.scrollTop ?? 0 : 0;
    this.viewKey = key;
    const act = document.activeElement instanceof HTMLElement && this.panel.contains(document.activeElement) ? document.activeElement : null;
    const fa = act?.dataset.a, fv = act?.dataset.v, fk = act?.dataset.k, ff = act?.dataset.f;
    this.panel.innerHTML = `<div class="ed4-phead"><span class="skt-kicker">Bereich ${i + 1} von ${EDITOR_TABS.length}</span><h2 class="skt-h sm">${esc(EDITOR_TABS[i].label)}</h2><hr class="skt-rule">${subs}</div><div class="ed4-body skt-scroll">${body}</div>`;
    const bodyEl = this.panel.querySelector('.ed4-body');
    if (bodyEl) bodyEl.scrollTop = y;
    if (fa) {
      for (const b of this.panel.querySelectorAll<HTMLElement>(`[data-a="${fa}"]`)) {
        if (b.dataset.v === fv && b.dataset.k === fk && b.dataset.f === ff) { b.focus({ preventScroll: true }); break; }
      }
    }
    this.root.querySelectorAll<HTMLElement>('.ed4-tabs [data-a="tab"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === this.tab)));
    // schmale Fenster: die Reiterleiste rollt, der offene Bereich steht in ihrer Mitte
    const nav = this.root.querySelector<HTMLElement>('.ed4-tabs'), on = nav?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (nav && on && nav.scrollWidth > nav.clientWidth + 2) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
    this.paintBanner();
  }

  dispose() {
    this.freeWatch?.disconnect();
    if (this.pushT) { clearTimeout(this.pushT); this.pushT = 0; }
    this.stopTurn();
    window.removeEventListener('pointerup', this.stopTurn);
    window.removeEventListener('pointercancel', this.stopTurn);
    window.removeEventListener('blur', this.stopTurn);
    this.root.remove();
  }
}
