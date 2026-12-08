// Patch 4.9.5b – Studio-Licht für Editor, Face-Off, Klassenvorschau (alle Bühnen in `Game`, Zustand `editor`).
// Bis 4.9.5 erbten die Bühnen die geteilten Figuren-Werte der Welt (Kantenlicht, Terminator, Schattenfarbe, Himmelsverlauf, Umgebungskarte)
// von der letzten Tageszeit des Titelbilds – abends brannten Kantenlicht und Terminator Stirn, Nase und Schultern weiß aus.
// Hier: eine weiche, neutrale Studio-Umgebung (PMREM aus einer Kuppel mit drei Lichtflächen, einmal gebaut, gleiche Größe wie die
// Himmelskarte → gleiche Shader-Konstanten, kein neues Programm; die Kuppel-Materialien werden sofort wieder freigegeben) und ruhige
// Figuren-Werte.
// Beim Verlassen der Bühnen kommen die Werte der Welt unverändert zurück.
import {
  BackSide, BufferAttribute, Color, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, SphereGeometry, Vector3,
  type Material, type Texture, type WebGLRenderer, type WebGLRenderTarget,
} from 'three';
import { ENV_CUBE, envShared } from './ibl';
import { toonShared } from './toon';
import { wetShared } from './wetness';
import { markShared } from './dispose';
import { lampFx } from './lampMaterials';

/** Werte des Studios (linear) */
export const STUDIO_LOOK = {
  /** Stärke der Spiegelungen aus der Studio-Umgebung */
  envI: 0.62,
  /** Himmelsverlauf (Randlicht-Farbe der Figuren, Rückfall ohne Karte) – Block C1: Dämmerung, unten warm-dunkel, oben tiefes Blau */
  envLow: [0.12, 0.1, 0.09] as const,
  envHigh: [0.2, 0.27, 0.44] as const,
  /** Figuren-Kantenlicht hinter der Figur: nur ein Hauch (die Rücklichter der Bühne zeichnen die Silhouette physikalisch) */
  heroRim: [0.12, 0.09, 0.06] as const,
  heroFill: [0.03, 0.05, 0.1] as const,
  /** Block C1: weiche Aufhellung von der Kamera her (Rückstrahl des Decks) – hält die Schattenseite lesbar, ohne sie flach zu machen */
  heroFront: [0.07, 0.062, 0.055] as const,
  rimIntensity: 0.3,
  /** warmer Streusaum an der Hell-Dunkel-Grenze (Haut), leise */
  terminatorK: 0.45,
  /** Schattenfarbe: kaum kühl */
  shadowTint: [0.94, 0.96, 1.04] as const,
};

/** Block C1: Glimmen der Hüft-Laterne im Studio (Nachtwert des Laternenglases; die Bühne setzt ihn mit der Lichtstimmung) */
export const studioLamp = { night: 0.8 };

let studioRt: WebGLRenderTarget | null = null;

/**
 * Block C1 – Umgebung „Abendhafen" (linear): tiefblauer Zenit, Horizont hinten rechts golden (wie das Nachglühen im Hintergrund) und gegenüber kühl-dunstig,
 * dunkler, warmer Bodenrückstrahl. Metall, Leder, Augen und feuchte Planken spiegeln damit einen echten Abendhimmel statt grauer Kästen.
 */
const DOME_TOP = new Color(0.035, 0.075, 0.22), DOME_GOLD = new Color(0.82, 0.5, 0.25), DOME_HAZE = new Color(0.16, 0.2, 0.32), DOME_LOW = new Color(0.04, 0.03, 0.024);
/** Richtung des goldenen Horizonts (waagrecht; hinten rechts wie das Nachglühen im Bühnen-Hintergrund – Deck und Metall spiegeln es warm) */
const DOME_SUN = new Vector3(0.62, 0, -0.78).normalize();
/**
 * Weiche Lichtflächen der Studio-Umgebung (Richtung wie die Bühnenlichter, `STAGE_RIG`; Stärke linear): warmes Hauptlicht, tiefblaues
 * Kantenlicht, leises Fülllicht, dazu die kleine, warme Laterne. Weiter bewusst weit unter den 17 – 100 von three.js `RoomEnvironment`
 * (auf Haut gab das weiße, ölige Flecken).
 */
const SOFTBOXES: readonly { at: [number, number, number]; size: number; col: [number, number, number] }[] = [
  { at: [4.0, 4.3, 3.4], size: 6.5, col: [3.5, 2.85, 2.1] },
  { at: [-2.6, 2.3, -4.6], size: 5, col: [0.45, 0.85, 2.3] },
  { at: [-4, 1.5, 3], size: 5, col: [0.3, 0.38, 0.56] },
  { at: [1.1, 0.35, 1.5], size: 1.3, col: [4.2, 2.3, 0.85] },
];

/** Studio-Szene: Kuppel mit Eckpunkt-Verlauf und drei Lichtflächen (ein `MeshBasicMaterial`, nach dem Rendern freigegeben) */
function studioScene(): Scene {
  const s = new Scene();
  const dome = new SphereGeometry(20, 48, 24);
  const pos = dome.attributes.position, col = new Float32Array(pos.count * 3), c = new Color(), hor = new Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 20;
    // Horizont: golden zur Seite des Hauptlichts, gegenüber kühler Dunst
    const hx = pos.getX(i), hz = pos.getZ(i), hl = Math.hypot(hx, hz) || 1;
    const side = Math.max(0, (hx * DOME_SUN.x + hz * DOME_SUN.z) / hl);
    hor.copy(DOME_HAZE).lerp(DOME_GOLD, side * side);
    if (y >= 0) c.copy(hor).lerp(DOME_TOP, Math.pow(y, 0.42));
    else c.copy(hor).multiplyScalar(0.45).lerp(DOME_LOW, Math.pow(-y, 0.35));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  dome.setAttribute('color', new BufferAttribute(col, 3));
  s.add(new Mesh(dome, new MeshBasicMaterial({ vertexColors: true, side: BackSide })));
  for (const b of SOFTBOXES) {
    const v = new Vector3(...b.at).normalize().multiplyScalar(14);
    const m = new Mesh(new PlaneGeometry(b.size, b.size), new MeshBasicMaterial({ color: new Color(...b.col), side: DoubleSide }));
    m.position.copy(v);
    m.lookAt(0, 0, 0);
    s.add(m);
  }
  return s;
}

/** Studio-Umgebungskarte (einmal gebaut, danach geteilt) */
function studioEnv(gl: WebGLRenderer): Texture {
  if (!studioRt) {
    const pm = new PMREMGenerator(gl);
    const room = studioScene();
    const prev = gl.getRenderTarget();
    studioRt = pm.fromScene(room, 0.03, 0.1, 100, { size: ENV_CUBE });
    gl.setRenderTarget(prev);
    markShared(studioRt.texture);
    // Raum und Erzeuger sofort freigeben: ihre Programme leben nicht weiter (Shader-Budget)
    room.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mt of ([] as Material[]).concat(m.material)) mt.dispose();
    });
    pm.dispose();
  }
  return studioRt.texture;
}

interface Saved {
  map: Texture | null; envI: number; envOn: number; envLow: Color; envHigh: Color; heroRim: Color; heroFill: Color; heroFront: Color;
  heroWorld: [number, number, number, number];
  rimIntensity: number; terminator: Color; shadowTint: Color;
  wet: number; puddle: number; rain: number; deckWet: number; lampNight: number;
}
let saved: Saved | null = null;

/** Bühnen betreten: Werte der Welt sichern, Studio setzen */
export function enterStudio(gl: WebGLRenderer) {
  if (!saved) {
    saved = {
      map: envShared.map.value, envI: envShared.intensity.value, envOn: toonShared.envOn.value,
      envLow: toonShared.envLow.value.clone(), envHigh: toonShared.envHigh.value.clone(),
      heroRim: toonShared.heroRim.value.clone(), heroFill: toonShared.heroFill.value.clone(), heroFront: toonShared.heroFront.value.clone(),
      heroWorld: [toonShared.heroWorld.value.x, toonShared.heroWorld.value.y, toonShared.heroWorld.value.z, toonShared.heroWorld.value.w],
      rimIntensity: toonShared.rimIntensity.value, terminator: toonShared.terminator.value.clone(), shadowTint: toonShared.shadowTint.value.clone(),
      wet: wetShared.uWet.value, puddle: wetShared.uPuddle.value, rain: wetShared.uRain.value, deckWet: toonShared.deckWet.value,
      lampNight: lampFx.uNight.value,
    };
  }
  holdStudio(gl);
}

/** Je Bild auf den Bühnen: Studio-Werte halten (nichts Neues je Bild) */
export function holdStudio(gl: WebGLRenderer) {
  const L = STUDIO_LOOK;
  envShared.map.value = studioEnv(gl);
  envShared.intensity.value = L.envI;
  toonShared.envOn.value = 1;
  toonShared.envLow.value.setRGB(L.envLow[0], L.envLow[1], L.envLow[2]);
  toonShared.envHigh.value.setRGB(L.envHigh[0], L.envHigh[1], L.envHigh[2]);
  toonShared.heroRim.value.setRGB(L.heroRim[0], L.heroRim[1], L.heroRim[2]);
  toonShared.heroFill.value.setRGB(L.heroFill[0], L.heroFill[1], L.heroFill[2]);
  toonShared.heroFront.value.setRGB(L.heroFront[0], L.heroFront[1], L.heroFront[2]);
  // 4.9.6b: das Tageslicht-Gewicht der Welt (Umgebungslicht, Stoff-Schimmer, Himmelsspiegelung) gilt auf den Bühnen nicht
  toonShared.heroWorld.value.set(1, 1, 1, 1);
  toonShared.rimIntensity.value = L.rimIntensity;
  toonShared.terminator.value.set('#FF9A76').multiplyScalar(L.terminatorK);
  toonShared.shadowTint.value.setRGB(L.shadowTint[0], L.shadowTint[1], L.shadowTint[2]);
  // trocken: der Regen des Titelbilds (Sturmfront) ließ die Figuren im Studio wie eingeölt glänzen (Nässe senkt die Rauheit auf 0,1)
  wetShared.uWet.value = 0;
  wetShared.uPuddle.value = 0;
  wetShared.uRain.value = 0;
  toonShared.deckWet.value = 0;
  lampFx.uNight.value = studioLamp.night;
}

/** Bühnen verlassen: Werte der Welt zurück (`probeOn` = Himmelskarte der Welt noch aktiv; sonst ohne Karte, wie bei IBL aus) */
export function leaveStudio(probeOn: boolean) {
  const s = saved;
  if (!s) return;
  saved = null;
  envShared.map.value = probeOn ? s.map : null;
  envShared.intensity.value = s.envI;
  toonShared.envOn.value = s.envOn;
  toonShared.envLow.value.copy(s.envLow);
  toonShared.envHigh.value.copy(s.envHigh);
  toonShared.heroRim.value.copy(s.heroRim);
  toonShared.heroFill.value.copy(s.heroFill);
  toonShared.heroFront.value.copy(s.heroFront);
  toonShared.heroWorld.value.set(s.heroWorld[0], s.heroWorld[1], s.heroWorld[2], s.heroWorld[3]);
  toonShared.rimIntensity.value = s.rimIntensity;
  toonShared.terminator.value.copy(s.terminator);
  toonShared.shadowTint.value.copy(s.shadowTint);
  wetShared.uWet.value = s.wet;
  wetShared.uPuddle.value = s.puddle;
  wetShared.uRain.value = s.rain;
  toonShared.deckWet.value = s.deckWet;
  lampFx.uNight.value = s.lampNight;
}
