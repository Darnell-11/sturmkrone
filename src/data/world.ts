// Grundwerte der Welt. Regionen und echte Inseln kommen in Meilenstein 6.

/**
 * Längenfaktor der Welt gegenüber der ersten Karte (bis 2.9.26): 2 = doppelter Radius = vierfache Fläche.
 * Alle Inselabstände, Regionen und Grenzen leiten sich daraus ab (siehe data/regions.ts).
 */
export const WORLD_SCALE = 2;
/** Radius der Kernwelt (die Scheibe bis 2.9.89): Bernsteinsee und die fünf Ringmeere. Darüber liegen die äußeren Ringe (seit 4.3B). */
export const WORLD_CORE_RADIUS = 2000 * WORLD_SCALE;
/**
 * Spielbarer Ozean seit 4.5C (Phase 4.5C, 1,5-facher Radius und 2,25-fache Fläche gegenüber 4.5.1 mit 10 400 m): bis hier liegen alle Inseln,
 * Festungen und die Bauplätze der Kaiser-Zitadellen. Dahinter beginnt die Sturmsee (world/stormEdge.ts) mit Gegenströmung; die fünf Meeres-Ringe
 * stehen in data/worldRings.ts, die Entzerrung der alten Lagen in data/worldSpread.ts.
 */
export const PLAYABLE_RADIUS = 15600;
/**
 * Radius der Meeresscheibe in Metern: Ring 1 (Bernsteinsee) bis 2 800 m, Ring 2 (Handels-Archipele, Grenzfestungen bei rund 3 800 m) bis 6 600 m,
 * Ring 3 (Riff- und Sturmgürtel mit den sechs Mega-Inseln) bis 10 200 m, Ring 4 (Königs-Meere, Königsinseln bei 11 855 m, Marine-Hauptquartier
 * bei 12 100 m) bis 13 000 m, Ring 5 (Äußere Kaiser-Meere) bis 15 600 m, dahinter die Sturmsee bis zum vollen Stopp bei 15 850 m. Ganz außen stürzt
 * das Meer als Wasserfall in die Tiefe.
 */
export const WORLD_RADIUS = 15930;
/** Harte Grenze am Ende der Sturmsee (voller Stopp bei 15 850 m): so weit kommt kein Schiff (die Gegenströmung hält es vorher auf) */
export const EDGE_WALL = WORLD_RADIUS - 80;

/**
 * Heimatplatz des eigenen Schiffs: Spielstart eines neuen Spiels, „Zurück in den Hafen“ und Heimschleppen nach einem Untergang.
 * Er liegt im freien Wasser südwestlich vor dem Steg von Ankerglück (der Steg läuft bei x = 0 von der Küste bis etwa z = −5 hinaus),
 * der Bug zeigt auf den Stegansatz. Früher stand das Schiff bei (0, 12) mitten auf dem Stegende: die Planken ragten durch den Rumpf,
 * und die Stegkollision schob es beim ersten Fahren ruckartig zur Seite.
 */
export const HOME_SPAWN = { x: -42, z: -44, heading: 0.34 } as const;

export interface WaveDef {
  /** Richtung in Grad (0 = +X) */
  dir: number;
  /** Wellenlänge in Metern */
  length: number;
  /** Höhe (Amplitude) in Metern bei ruhiger See */
  amp: number;
  /** Spitzheit 0 … 1 (höher = schärfere Kämme) */
  steep: number;
}

/** Gerstner-Wellen, von groß nach klein. Höhe wird mit dem Wetter skaliert. */
export const WAVES: WaveDef[] = [
  // lange Dünung aus einer anderen Richtung: das Meer hebt und senkt sich unregelmäßig wie echte See
  { dir: -62, length: 170, amp: 0.38, steep: 0.25 },
  { dir: 20, length: 110, amp: 0.75, steep: 0.45 },
  { dir: -35, length: 64, amp: 0.42, steep: 0.49 },
  { dir: 75, length: 37, amp: 0.22, steep: 0.53 },
  { dir: 145, length: 21, amp: 0.11, steep: 0.49 },
  { dir: 112, length: 15.5, amp: 0.07, steep: 0.49 },
  { dir: 5, length: 11, amp: 0.05, steep: 0.41 },
  // mittlere Windsee und Kabbelwasser: bricht die großen Muster auf und lässt das Meer lebendig arbeiten
  { dir: -12, length: 46, amp: 0.17, steep: 0.51 },
  { dir: 52, length: 27, amp: 0.1, steep: 0.51 },
  { dir: -78, length: 8.5, amp: 0.034, steep: 0.41 },
];

/** Echte Minuten für einen ganzen Tag im Spiel */
export const DAY_MINUTES = 24;

export interface TimeKey {
  /** Uhrzeit 0 … 24 */
  h: number;
  name: string;
  zenith: number;
  horizon: number;
  /** Farbe der Sonne bzw. des Mondlichts */
  light: number;
  lightI: number;
  ambientSky: number;
  ambientGround: number;
  ambientI: number;
  seaDeep: number;
  /** Mitteltiefes Wasser: Azur zwischen Türkis (flach) und Saphir (tief) */
  seaMid: number;
  seaShallow: number;
  cloudLit: number;
  cloudShade: number;
  rim: number;
  stars: number;
}

/**
 * Farbstimmungen über den Tag. Dazwischen wird weich überblendet.
 * Karibik: sattes Azurblau im Zenit, warmes Türkis-Gold am Horizont, goldenes Sonnenlicht (#fff3d1), lichtblaues Himmelslicht und
 * ein warmer Sand-Türkis-Rückstrahl vom Boden. Das Meer geht von leuchtendem Türkis (flach) über Azur in Saphirblau (tief).
 * Abend und Nacht bleiben Abend und Nacht, aber der Abend ist golden-orange statt grau-violett.
 * 4.9.8a-Hotfix (Mondnacht): kühles, tiefblaues Himmelslicht (#4466c0, Blau/Grün 3,9 statt 2,9; gleiche Helligkeit nach dem Nacht-Schnitt) und
 * silbriges Mondlicht (#c8d2ea, weniger lila, Stärke so gesenkt, dass die Helligkeit bleibt) – Gegenpol zu den bernsteinfarbenen Laternen.
 */
export const TIME_KEYS: TimeKey[] = [
  { h: 0, name: 'Mondnacht', zenith: 0x040d2c, horizon: 0x1c3158, light: 0xc8d2ea, lightI: 0.68, ambientSky: 0x4466c0, ambientGround: 0x0a1428, ambientI: 0.94, seaDeep: 0x062648, seaMid: 0x0b3a64, seaShallow: 0x1a7090, cloudLit: 0x6474a8, cloudShade: 0x1c2542, rim: 0xb4c6ff, stars: 1 },
  { h: 4.6, name: 'Mondnacht', zenith: 0x060f2e, horizon: 0x22385e, light: 0xc8d2ea, lightI: 0.64, ambientSky: 0x4466c0, ambientGround: 0x0a1428, ambientI: 0.9, seaDeep: 0x07284a, seaMid: 0x0c3c68, seaShallow: 0x1b7292, cloudLit: 0x6474a8, cloudShade: 0x1c2542, rim: 0xb4c6ff, stars: 1 },
  // Morgengrauen (4.4C): blaue Stunde vor Sonnenaufgang – kühles Lavendel am Horizont, die Sterne verblassen
  { h: 5.5, name: 'Morgengrauen', zenith: 0x152a64, horizon: 0x8694bc, light: 0xb2c0e8, lightI: 0.95, ambientSky: 0x7888c2, ambientGround: 0x242a40, ambientI: 0.74, seaDeep: 0x0a2e5c, seaMid: 0x154c7e, seaShallow: 0x287e98, cloudLit: 0xa4a4cc, cloudShade: 0x2e365e, rim: 0xc0c8ff, stars: 0.35 },
  { h: 6.2, name: 'Morgenrot', zenith: 0x3f7fcb, horizon: 0xffc08a, light: 0xffd2a0, lightI: 1.8, ambientSky: 0xb7cde8, ambientGround: 0x8a7a62, ambientI: 0.8, seaDeep: 0x0a4f82, seaMid: 0x1a8fb8, seaShallow: 0x3cc9b4, cloudLit: 0xffd9bf, cloudShade: 0x8d90b8, rim: 0xffd0a0, stars: 0.1 },
  { h: 8.5, name: 'Tag', zenith: 0x1f86dc, horizon: 0xd9f2e4, light: 0xfff3d1, lightI: 2.55, ambientSky: 0xa8d3f5, ambientGround: 0x9ad0b4, ambientI: 1.14, seaDeep: 0x0b4a7c, seaMid: 0x0ea5e9, seaShallow: 0x2dd4bf, cloudLit: 0xffffff, cloudShade: 0x9db8dc, rim: 0xfff3d1, stars: 0 },
  // Mittagssonne: hoch, goldweiß, kräftig – kurze Schatten, tiefes Azur im Zenit, türkis-heller Horizont
  { h: 12.5, name: 'Mittag', zenith: 0x1272dc, horizon: 0xc9f1e8, light: 0xfff3d1, lightI: 2.65, ambientSky: 0xa0d2f8, ambientGround: 0x9cd3b6, ambientI: 1.14, seaDeep: 0x094578, seaMid: 0x0ea5e9, seaShallow: 0x2dd4bf, cloudLit: 0xffffff, cloudShade: 0x9db8dc, rim: 0xfff6dc, stars: 0 },
  { h: 16, name: 'Tag', zenith: 0x2084dc, horizon: 0xe2f0d4, light: 0xffeccb, lightI: 2.45, ambientSky: 0xa8d3f5, ambientGround: 0x9ad0b4, ambientI: 1.12, seaDeep: 0x0b4a7c, seaMid: 0x0ea5e9, seaShallow: 0x2dd4bf, cloudLit: 0xfffaf0, cloudShade: 0x9db8dc, rim: 0xfff0d0, stars: 0 },
  // Goldene Stunde (4.4C): tiefe, warme Sonne, lange Schatten, goldener Horizont – noch ohne das Rot des Abends; seit 4.9.6d kühles Fülllicht
  // von Himmel und Meer (blaue Schatten) und ein pfirsichfarbener statt gelber Horizontdunst
  { h: 17.3, name: 'Goldene Stunde', zenith: 0x2668be, horizon: 0xf4c898, light: 0xffc47a, lightI: 2.35, ambientSky: 0xa6b8d8, ambientGround: 0x8a7458, ambientI: 0.96, seaDeep: 0x0e5a90, seaMid: 0x1e88b0, seaShallow: 0x44c4ae, cloudLit: 0xffe0aa, cloudShade: 0x9a8aa8, rim: 0xffc68c, stars: 0 },
  { h: 18.4, name: 'Abendrot', zenith: 0x2f63b4, horizon: 0xff9a48, light: 0xff9a52, lightI: 2.2, ambientSky: 0xe0b0a8, ambientGround: 0x6a5248, ambientI: 0.85, seaDeep: 0x14487c, seaMid: 0x2a7ea2, seaShallow: 0x4fb4a2, cloudLit: 0xffb070, cloudShade: 0x8a5a80, rim: 0xffa862, stars: 0.06 },
  { h: 19.8, name: 'Dämmerung', zenith: 0x1a2f7a, horizon: 0xc06888, light: 0xd890b8, lightI: 1.1, ambientSky: 0x8c76a8, ambientGround: 0x201c30, ambientI: 0.7, seaDeep: 0x0c2a52, seaMid: 0x1a5a7c, seaShallow: 0x2a7088, cloudLit: 0xb87aa4, cloudShade: 0x34305c, rim: 0xd0a8ff, stars: 0.6 },
  { h: 21.2, name: 'Mondnacht', zenith: 0x040d2c, horizon: 0x1c3158, light: 0xc8d2ea, lightI: 0.68, ambientSky: 0x4466c0, ambientGround: 0x0a1428, ambientI: 0.94, seaDeep: 0x062648, seaMid: 0x0b3a64, seaShallow: 0x1a7090, cloudLit: 0x6474a8, cloudShade: 0x1c2542, rim: 0xb4c6ff, stars: 1 },
];

export const WEATHER_IDS = ['klar', 'bewoelkt', 'nebel', 'regen', 'sturm', 'orkan'] as const;
export type WeatherId = (typeof WEATHER_IDS)[number];

export interface WeatherDef {
  label: string;
  /** Anteil sichtbarer Wolken 0 … 1 */
  clouds: number;
  /** Verdunkelung der Wolken 0 … 1 */
  cloudDark: number;
  /** Sichtweite als Anteil der normalen Sichtweite */
  visibility: number;
  /** Graufärbung von Himmel und Nebel 0 … 1 */
  grey: number;
  rain: number;
  /** Wellenhöhe als Vielfaches */
  waves: number;
  /** Windstärke 0 … 1 (Regenschräge, Wolkenzug) */
  wind: number;
  /** Blitze pro Minute */
  lightning: number;
  /** Lichtstärke als Vielfaches */
  light: number;
  /** Relative Häufigkeit beim zufälligen Wetterwechsel */
  weight: number;
  /**
   * 4.9.8a-Polish: Orkan-Stärke 0 … 1 über dem Sturm – dichterer, stärker schräger Regen, Gischtschleier an Deck und durch die Gassen,
   * kräftigere Böen in Palmen und Flaggen, nassere Straßen, schwererer Donner, lautere Wind-, Meer- und Bugwellen-Schichten
   */
  fury: number;
}

export const WEATHER: Record<WeatherId, WeatherDef> = {
  // Karibik: meist sonnig mit Passat-Schäfchenwolken und sanften Wellen; Regen, Nebel und Sturm bleiben, kommen aber seltener
  klar: { label: 'Klar', clouds: 0.5, cloudDark: 0, visibility: 1, grey: 0, rain: 0, waves: 0.9, wind: 0.4, lightning: 0, light: 1, weight: 8, fury: 0 },
  bewoelkt: { label: 'Bewölkt', clouds: 0.9, cloudDark: 0.3, visibility: 0.84, grey: 0.3, rain: 0, waves: 1.25, wind: 0.55, lightning: 0, light: 0.76, weight: 3, fury: 0 },
  nebel: { label: 'Nebel', clouds: 0.6, cloudDark: 0.2, visibility: 0.22, grey: 0.75, rain: 0, waves: 0.7, wind: 0.1, lightning: 0, light: 0.66, weight: 1, fury: 0 },
  regen: { label: 'Regen', clouds: 1, cloudDark: 0.6, visibility: 0.52, grey: 0.6, rain: 0.65, waves: 1.7, wind: 0.7, lightning: 0.6, light: 0.52, weight: 1.6, fury: 0 },
  sturm: { label: 'Sturm', clouds: 1, cloudDark: 0.88, visibility: 0.4, grey: 0.8, rain: 1, waves: 2.7, wind: 1, lightning: 8, light: 0.36, weight: 0.8, fury: 0 },
  // 4.9.8a-Polish: Orkan über dem Sturm – selten (Gewicht 0,12 ≈ 0,8 % der Wechsel), fast schwarzer Himmel, Gischtwand, Monsterwellen
  // 4.9.8a-Hotfix: Monsterwellen 3,5 → 4,3 (Stampfen und Rollen folgen den Hängen), Blitze 15 → 18 je Minute
  orkan: { label: 'Orkan', clouds: 1, cloudDark: 0.97, visibility: 0.27, grey: 0.9, rain: 1, waves: 4.3, wind: 1, lightning: 18, light: 0.26, weight: 0.12, fury: 1 },
};

/**
 * 4.9.8a-Polish: Orkan an Land und auf See (Zuschläge bei voller Orkan-Stärke `fury`, alles nur Uniforms und vorhandene Teilchen):
 * `wet` = schnellere Nässe, `plantWind` = Biegung von Palmen, Bäumen und Wimpeln, `airWind` = Wind für Rauch, Treibgut und Tuchflaggen (m/s),
 * `deckSpray` = Gischt über das Deck (Ausstöße je s bei voller Fahrt), `veil` = Gischtschleier durch die Gassen (je s), `veilR` = Abstand
 * der Schleier zur Figur (m)
 * 4.9.8a-Hotfix (Orkan wie in einem Piratenfilm): `wet` 0,6 → 1,0 (in gut 10 s klatschnass), `puddle` = Pfützen-Anteil über 100 % (mehr und
 * größere Pfützen), `deckSpray` 7 → 12, `veil` 5 → 9, `flash` = Blitzhelligkeit ×(1 + flash) für Himmel, Licht und Regen, `heave` = Stampfen
 * und Rollen der Schiffe ×(1 + heave) zusätzlich zu den höheren Wellen, `veilAlpha` = Deckkraft der Gischtschleier in den Gassen (halb so dicht
 * wie auf See: vor Hauswänden spiegelte die nasse Straße sie sonst als milchige Fläche mit den harten Umrissen der Wand)
 */
export const ORKAN = { wet: 1.0, puddle: 0.4, plantWind: 0.6, airWind: 3.5, deckSpray: 12, veil: 9, veilR: [6, 22], veilAlpha: 0.5, flash: 0.6, heave: 0.35, dockLock: 0.5 } as const;
/**
 * 4.9.8a-Final: Orkan als Apokalypse rund um die Uhr – bei voller Orkan-Stärke (`fury`) ersetzen diese Werte Himmel, Licht, Nebel und
 * Umgebungsspiegelung zu JEDER Uhrzeit (Sonne, Mond, Sterne, Abendrot aus; pechschwarze, schnell ziehende Sturmwolken; trübes Minimum an
 * Sonnen- und Himmelslicht, das nur Blitze aufreißen). Nur Uniforms, keine neuen Shader. `sunI`/`hemiI` = Lichtstärken, `dayK` = Anteil, um
 * den die Nacht dunkler ist, `fogFar` = Sichtweite (m), `env` = Faktor der Umgebungsspiegelung, `cloudWind` = schnellere Wolken (×1 + Wert),
 * `sea`/`seaK` = Schieferton der See und sein Anteil
 */
export const ORKAN_SKY = {
  zenith: 0x05080d, horizon: 0x101720, cloudLit: 0x141c28, cloudShade: 0x0e151e, cloudDark: 1,
  sun: 0x7c8aa2, sunI: 0.34, hemiSky: 0x3c4a5e, hemiGround: 0x0e1318, hemiI: 0.9, dayK: 0.25,
  fogFar: 260, fogShape: 1, env: 0.4, envLow: 0x0a0f16, envHigh: 0x162030, cloudWind: 1.8, exposure: 1.16, sea: 0x0c161d, seaK: 0.6,
  /**
   * Schiffslaternen im Orkan gedämpft (×(1 − shipLamp)): sonst färben sie die Gischt der Kämme neben dem Rumpf großflächig orangebraun.
   * 4.9.8b-Polish: 0,6 → 0,35 und im Orkan zu jeder Uhrzeit an (`lampOn`), die Mastkorb-Laterne wandert als Buglaterne knapp vor den
   * Steven (`bowZ` = Anteil der halben Länge, `bowY` = Höhe über Deck in m) und brennt `bowK`-fach: ein warmer, gedämpfter Schein auf den
   * Kämmen vor dem Bug
   */
  shipLamp: 0.35, lampOn: 1, bowZ: 1.08, bowY: 1.2, bowK: 2.5,
  /**
   * 4.9.8b-Polish: Schaumkronen im Orkan in tiefdunklem Blaugrau (`crest`, ×`crestK` gegen das trübe Licht) – zwischen den Blitzen bleibt das
   * Meer schwach strukturiert statt einer toten Fläche; nur die Uniform `uFoam`, kein neues Programm. `crestFlash` = Zuschlag im Blitz (×(1 +
   * crestFlash · Blitz)): der Blitz reißt die Kämme weiter > 3× heller auf als das Restlicht dazwischen
   */
  crest: 0x93a3b5, crestK: 3.2, crestFlash: 2.2,
  /**
   * Update 6.0: das Orkan-Meer bleibt dunkel, aber lesbar. `seaLit` = Restlicht der Wolkendecke auf den Wellenrücken (linear, additiv, Form aus
   * der großen Wellenneigung), `seaLamp` = warmer Laternenglanz auf den Wellen rund ums Schiff (0 = aus)
   */
  seaLit: [0.046, 0.063, 0.080], seaLamp: 1,
} as const;
/**
 * 4.9.8a-Final: Orkan am Steuer (nur das eigene Schiff, nur in Fahrt): `rudder` = schwereres Ruder (Drehrate ×(1 − rudder)), `yawK` =
 * Gier-Stöße aus Böen und Kämmen als Anteil der eigenen (schon schwereren) Drehrate des Schiffs (weicher Verlauf aus einem langsamen Zug mit
 * ~37 s und einem schnellen mit ~12 s Periode: ohne Ruder treibt der Bug bis gut 20° ab, die Richtung wechselt immer wieder), `lat` = seitlicher
 * Druck der Böen (m/s), `crest` = Druck der Wellenhänge (m/s je Einheit Steigung, höchstens `crestMax`). Fair: `yawK` bleibt unter einem
 * Drittel – Gegenlenken hält jeden Kurs bei jeder Schiffsklasse, nichts dreht endlos.
 */
export const ORKAN_HELM = { rudder: 0.3, yawK: 0.3, lat: 1.3, crest: 2.2, crestMax: 1.6 } as const;

/**
 * 4.9.8a-Final: dezente Kamera-Stöße im Orkan – Bugschlag, wenn das Wasser am Bug schneller als `slamV` m/s steigt (Stärke `slam`, frühestens
 * alle `gap` s), Blitz näher als `boltR` m an der Kamera (Zittern bis `bolt`, nimmt mit dem Abstand ab)
 */
export const ORKAN_CAM = { slamV: 2.4, slam: 0.32, gap: 1.6, boltR: 320, bolt: 0.3 } as const;

/** 4.9.8a-Final: Meldung, wenn im Orkan (`fury` über `ORKAN.dockLock`) angelegt werden soll – Ablegen bleibt immer erlaubt */
export const ORKAN_DOCK_MSG = 'Anlegen im Orkan unmöglich – die See ist zu wild!';
/** 4.9.8a-Final: Anlegen gesperrt? (nur Orkan; Ablegen fragt das nie) */
export const orkanDockBlocked = (fury: number): boolean => fury > ORKAN.dockLock;
