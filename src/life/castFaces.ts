// Update 6.0 · Gesichter der namentlichen Figuren (rein, ohne three.js). In den Gesprächs-Nahaufnahmen füllt ein Gesicht das halbe Bild: jede
// Hauptfigur bekommt eigene Züge über dieselben Regler wie der Editor (Kiefer, Nase, Brauen, Gesichtsform, Gewicht), natürliche Augen und – mit
// `paint` – die Gesichts-Leinwand: Wetterhaut, Fältchen, Brauen aus einzelnen Härchen, Stoppeln, gezeichneter Schnurr- oder Kinnbart und ein weicher
// Übergang unter dem Vollbart statt einer harten Netzkante. Keine neue Datei und kein neues Programm; die Leinwand ist eine Textur zu 512 × 512 je Figur.
import type { CharacterLook } from '../data/characterParts';
import { defaultPaint, encodePaint, type FacePaint } from '../data/heroFaceData';
import { encodeShape, HERO_SLIDERS } from '../data/heroWear';

export interface CastFace { shape: Readonly<Record<string, number>>; eye: string; paint?: Partial<FacePaint> }

export const CAST_FACES: Readonly<Record<string, CastFace>> = {
  // Bürgermeister: rundes, gütiges Gesicht, schwere Brauen, tiefe Falten
  gerstenkorn: { eye: '#5F7A8A', shape: { gewicht: 0.5, gesichtsform: -0.4, kiefer: 0.25, kinn: -0.1, wangen: -0.25, augen: -0.2, augenwinkel: -0.35, brauen: 0.1, brauenwinkel: -0.35, nase: 0.4, nasenruecken: 0.35, ohren: 0.45, lippen: -0.45, mund: 0.1 },
    paint: { browShape: 2, browThick: 0.7, weather: 0.75 } },
  // Hafenmeister: breiter Kiefer, kräftige Nase, vom Wind gegerbt
  hafenmeister: { eye: '#7FA3BC', shape: { gewicht: 0.35, gesichtsform: -0.3, kiefer: 0.8, kinn: 0.3, wangen: 0.1, augen: -0.35, brauen: -0.35, brauenwinkel: 0.2, nase: 0.6, nasenruecken: 0.55, ohren: 0.4, lippen: -0.25, mund: 0.25 },
    paint: { browShape: 2, browThick: 0.85, weather: 0.85, scar: 3, markSide: 1 } },
  // Wirt: kahl, mächtiger Schnurrbart, runde Wangen, freundliche Augen
  wirt: { eye: '#6B4426', shape: { gewicht: 0.7, statur: 0.35, gesichtsform: -0.55, kiefer: 0.7, kinn: 0.1, wangen: -0.15, augen: -0.15, augenwinkel: -0.2, brauen: 0.05, brauenwinkel: -0.15, nase: 0.7, nasenruecken: 0.3, ohren: 0.5, lippen: 0.05, mund: 0.35 },
    paint: { browShape: 2, browThick: 0.85, stubble: 1, weather: 0.5 } },
  // Hafenkapitänin: hager, hohe Wangenknochen, wettergegerbt
  ilse: { eye: '#5A6A78', shape: { gesichtsform: 0.45, wangen: 0.7, kiefer: 0.15, kinn: 0.35, augen: -0.1, augenwinkel: 0.25, brauenwinkel: 0.35, nasenruecken: 0.35, nase: -0.1, lippen: -0.1, mund: 0.05 },
    paint: { browShape: 4, browThick: 0.45, lashes: 0.6, liner: 0.15, shadow: 0, lip: 0.2, lipCol: 0, freckles: 0.25, weather: 0.45 } },
  // alter Fischer: lang und hager, tiefe Furchen
  hinnerk: { eye: '#8FB4CC', shape: { gewicht: -0.1, gesichtsform: 0.5, wangen: 0.55, kiefer: 0.1, kinn: 0.3, augen: -0.45, augenwinkel: -0.3, brauen: -0.25, nase: 0.35, nasenruecken: 0.7, ohren: 0.65, lippen: -0.5 },
    paint: { browShape: 2, browThick: 0.8, weather: 1 } },
  // Hüter des Schreins: schmal, ruhig, mandelförmige Augen, grauer Kinnbart
  ilyas: { eye: '#A87A3A', shape: { gesichtsform: 0.65, wangen: 0.75, kiefer: -0.15, kinn: 0.35, augenwinkel: 0.65, brauen: 0.2, nasenruecken: 0.6, nase: -0.15, lippen: 0.2 },
    paint: { browShape: 3, browThick: 0.5, weather: 0.6, tattoo: 3 } },
  // Schiffbaumeister: kantig, Drei-Tage-Bart
  jasper: { eye: '#6B4426', shape: { gewicht: 0.1, statur: 0.4, kiefer: 0.55, kinn: 0.5, wangen: 0.2, brauen: -0.2, brauenwinkel: 0.15, nase: 0.3, nasenruecken: 0.25, mund: 0.15 },
    paint: { browShape: 4, browThick: 0.65, stubble: 2, weather: 0.45 } },
  // Hammerschmied: Stiernacken, plattgedrückte Nase
  bodo: { eye: '#5A3A22', shape: { gewicht: 0.45, statur: 0.75, gesichtsform: -0.45, kiefer: 1, kinn: 0.45, augen: -0.35, brauen: -0.5, brauenwinkel: 0.45, nase: 0.85, nasenruecken: -0.3, ohren: 0.35, mund: 0.4 },
    paint: { browShape: 2, browThick: 0.8, stubble: 2, weather: 0.6, browCut: 1 } },
  konrad: { eye: '#4A2C1C', shape: { statur: 0.4, gesichtsform: 0.35, wangen: 0.65, kiefer: 0.35, kinn: 0.55, brauen: -0.25, brauenwinkel: 0.5, nasenruecken: 0.5, nase: 0.05, lippen: 0.2 },
    paint: { browShape: 4, browThick: 0.6, stubble: 1, scar: 2, weather: 0.35 } },
  grete: { eye: '#7A5A2E', shape: { statur: 0.4, kiefer: 0.45, kinn: 0.3, gesichtsform: -0.2, wangen: 0.35, brauenwinkel: 0.3, nase: 0.15, lippen: 0.1, mund: 0.2 },
    paint: { browShape: 4, browThick: 0.55, lashes: 0.5, liner: 0, shadow: 0, lip: 0.1, freckles: 0.5, weather: 0.35, blush: 0.3 } },
  mara: { eye: '#4A2C1C', shape: { gewicht: 0.35, gesichtsform: -0.5, wangen: 0.45, kiefer: -0.2, augen: 0.25, augenwinkel: 0.3, brauen: 0.3, brauenwinkel: -0.35, nase: 0.1, lippen: 0.6, mund: 0.25 },
    paint: { browShape: 1, browThick: 0.5, lashes: 0.85, liner: 0.45, shadow: 0.3, shadowCol: 1, lip: 0.5, lipCol: 3, blush: 0.3, weather: 0.15 } },
  ole: { eye: '#5F7A4A', shape: { gewicht: 0.1, gesichtsform: -0.3, wangen: 0.1, kiefer: -0.2, kinn: -0.25, augen: 0.35, brauen: 0.3, brauenwinkel: -0.4, nase: 0.3, nasenruecken: -0.3, ohren: 0.7, lippen: 0.15, mund: 0.3 },
    paint: { browShape: 0, browThick: 0.5, freckles: 0.6, weather: 0.25, blush: 0.25 } },
  // Dorfleute: eigene Züge, ohne Leinwand
  wanda: { eye: '#6B8A9A', shape: { gewicht: 0.45, gesichtsform: -0.4, wangen: 0.25, nase: 0.3, lippen: -0.1, brauenwinkel: -0.3 } },
  toni: { eye: '#7A5A2E', shape: { gesichtsform: 0.25, kinn: 0.2, nasenruecken: 0.35, ohren: 0.5, brauenwinkel: -0.25 } },
  kiri: { eye: '#4A2C1C', shape: { gesichtsform: -0.15, wangen: 0.5, augen: 0.3, augenwinkel: 0.6, lippen: 0.35 } },
  sven: { eye: '#7FA3BC', shape: { gesichtsform: 0.7, wangen: 0.75, kiefer: -0.1, augen: -0.3, brauen: -0.3, nasenruecken: 0.75, lippen: -0.45, ohren: 0.4 } },
  fenna: { eye: '#5F7A4A', shape: { statur: 0.4, kiefer: 0.35, kinn: 0.35, wangen: 0.55, brauenwinkel: 0.25, nase: -0.1, mund: 0.25 } },
};

/** Eigene Züge einer Hauptfigur auf ihr Aussehen legen (wer keinen Eintrag hat, behält das Gesicht aus dem Startwert) */
export function wearFace(look: CharacterLook, id: string): CharacterLook {
  const f = CAST_FACES[id];
  if (!f) return look;
  const g = look.gender === 'female' ? 'female' : 'male';
  look.shape = encodeShape(HERO_SLIDERS.map((s) => f.shape[s.id] ?? 0));
  look.eyeColor = f.eye;
  if (f.paint) look.facePaint = encodePaint({ ...defaultPaint(g), ...f.paint }, g);
  return look;
}
