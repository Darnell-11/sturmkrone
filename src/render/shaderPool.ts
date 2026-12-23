// 4.93A-Fix – Gemeinsamer Shader-Pool: Regeln, die Programm-Varianten zusammenführen, damit im laufenden Spiel kein neues Shader-Programm
// entsteht (Budget `SHADER_BUDGET`, gemessen über `renderer.info.programs`).
//
// Woher die Lecks kamen (gemessen im Build, Klassenvorschau 172 → 182 Programme):
//  1. Durchscheinende doppelseitige Materialien (alle Effekt-Pools, Segel beim Überblenden, durchsichtige Figurenteile) zeichnete three.js in
//     ZWEI Durchgängen – erst die Rückseite, dann die Vorderseite. Jede Seite ist ein eigenes Programm, und je Durchgang setzt three.js
//     `needsUpdate` (zwei Programmsuchen samt Schlüssel-Bau je Netz und Bild). `singlePass` / das Sicherheitsnetz zeichnen sie in einem
//     Durchgang mit der doppelseitigen Variante: ein Programm statt zwei, halb so viele Zeichenaufrufe.
//  2. Instanz-Netze mit Instanzfarben (Palmen, Büsche, Trupps) brauchten in jedem Schattendurchgang (Kaskaden, Würfelkarte der Laterne)
//     eigene Tiefen- und Abstandsprogramme mit Instanzfarbe – die Farbe spielt für Schatten keine Rolle. `installShaderPool` nimmt sie für
//     den Schattendurchgang weg (`onBeforeShadow`/`onAfterShadow`): alle Instanz-Netze teilen dieselben Schattenprogramme.
//     4.9.6e-1b: ebenso die Farbtextur – three gibt sie dem Tiefen-/Abstandsmaterial immer mit (`mapUv` im Programm-Schlüssel), gebraucht
//     wird sie nur zum Ausstanzen (`alphaTest`). Instanzierte Hafen-Modelle mit Textur im Schatten der Titel-Kamera kosteten so +2 Programme im Menü.
//  3. Materialien der Vorschau-Bühne und Effekte, die erst beim ersten Einsatz übersetzt wurden, binden sich über `poolMaterial` an
//     vorhandene Materialien gleicher Art (ein Material je Schlüssel) bzw. über `registerWarm` an die Vorwärm-Stufe.
// Rein bis auf three.js-Typen; keine Speicheranforderung je Bild.
import { BackSide, BoxGeometry, DataTexture, DoubleSide, Group, InstancedMesh, Material, Mesh, MeshBasicMaterial, MultiplyOperation, Object3D, type InstancedBufferAttribute, type LineBasicMaterial, type MeshDepthMaterial, type Side } from 'three';
import { markShared, scrubShadowMap } from './dispose';

/**
 * Höchstzahl der Shader-Programme (Start, Vorschau, Kampf). 4.9.5b: 167 (Nutzer-Vorgabe) – gemessen über den ganzen Einstieg
 * Face-Off → Editor (alle Frisuren, Bärte, Hüte, Sets, Frau) → Vorschau Land/See → Spiel mit Kampf: 162 (`qa_tmp/b5b_progflow2.js`).
 */
export const SHADER_BUDGET = 167;

/** Zähler für Prüfungen */
export const shaderPoolStats = { singled: 0, shadowStrips: 0, pooled: 0, pooledHits: 0, warmed: 0 };

/** Durchscheinend und doppelseitig: in EINEM Durchgang zeichnen (gibt das Material zurück; `twoPass` im userData nimmt es aus) */
export function singlePass<T extends Material>(m: T): T {
  if (m.side === DoubleSide && !m.forceSinglePass && (m.userData as { twoPass?: boolean }).twoPass !== true) { m.forceSinglePass = true; shaderPoolStats.singled++; }
  return m;
}

/** Alle Materialien eines Baums auf einen Durchgang stellen (Bühnen, geladene Modelle) */
export function singlePassTree(root: Object3D) {
  root.traverse((o) => {
    const m = (o as { material?: Material | Material[] }).material;
    if (!m) return;
    if (Array.isArray(m)) { for (const x of m) singlePass(x); } else singlePass(m);
  });
}

/**
 * Linien-Material auf das Programm der einfarbigen Flächen legen: es unterscheidet sich nur durch das fehlende `combine` im Schlüssel
 * (die Linie braucht dafür Normalen wie die Flächen und darf keinen Nebel tragen)
 */
export function asFlat(m: LineBasicMaterial): LineBasicMaterial { (m as LineBasicMaterial & { combine: number }).combine = MultiplyOperation; return m; }

const POOL = new Map<string, Material>();

/**
 * Material aus dem gemeinsamen Pool: gleicher Schlüssel → dasselbe (geteilte, nie freigegebene) Material. Für Bühnenlichter-, Himmels- und
 * Effekt-Materialien, die früher bei jedem Öffnen neu entstanden (neue Materialien gleicher Art kosten kein Programm, aber Uniform-Pflege,
 * Speicher und – mit abweichenden Schaltern – neue Varianten).
 */
export function poolMaterial<T extends Material>(key: string, make: () => T): T {
  const hit = POOL.get(key);
  if (hit) { shaderPoolStats.pooledHits++; return hit as T; }
  const m = singlePass(markShared(make()));
  POOL.set(key, m);
  shaderPoolStats.pooled++;
  return m;
}

const WARM: Object3D[] = [];
/** Objekt für die Vorwärm-Stufe vormerken (seine Programme werden vor dem ersten Auftritt übersetzt) */
export function registerWarm(o: Object3D) { if (!WARM.includes(o)) WARM.push(o); }
/** Vorgemerkte Objekte (die Welt reicht sie in ihrer Vorwärm-Stufe an `Renderer.warmObjectAsync`) */
export function warmList(): readonly Object3D[] { return WARM; }

const WARM_WORLD: (() => Object3D)[] = [];
/** Wie `registerWarm`, aber erst für den Spielstart (`warmupHeroWorld`): Netze, die weder Menü noch Editor brauchen, zählen dort nicht mit. Gebaut wird erst dann */
export function registerWarmWorld(make: () => Object3D) { WARM_WORLD.push(make); }
export function warmWorldList(): readonly (() => Object3D)[] { return WARM_WORLD; }

interface ShadowStrip { __skCol?: InstancedBufferAttribute | null }
type ShadowMat = MeshDepthMaterial & { alphaToCoverage: boolean };
let installed = false;

/**
 * Einmal beim Start: Sicherheitsnetz gegen Zwei-Durchgangs-Varianten (`Material.prototype.onBeforeRender` läuft unmittelbar vor der Prüfung
 * in `WebGLRenderer.renderObject`) und kanonische Schattenprogramme für Instanz-Netze.
 */
export function installShaderPool() {
  if (installed) return;
  installed = true;
  const mp = Material.prototype as Material & { onBeforeRender: (...a: unknown[]) => void };
  const prevMat = mp.onBeforeRender;
  mp.onBeforeRender = function (this: Material, ...a: unknown[]) {
    if (this.transparent && this.side === DoubleSide && !this.forceSinglePass) singlePass(this);
    prevMat.apply(this, a);
  };
  // 6.0: auch Einzelnetze geben ihre Farbtextur nur zum Ausstanzen in den Schatten (vorher je zwei Fassungen: mit und ohne Textur)
  const op = Object3D.prototype as Object3D;
  op.onBeforeShadow = function (_r: unknown, _o: unknown, _c: unknown, _sc: unknown, _g: unknown, depth: ShadowMat) {
    if (depth && depth.map && !(depth.alphaTest > 0) && !depth.alphaToCoverage) depth.map = null;
  } as Object3D['onBeforeShadow'];
  const ip = InstancedMesh.prototype as InstancedMesh & ShadowStrip;
  ip.onBeforeShadow = function (this: InstancedMesh & ShadowStrip, _r: unknown, _o: unknown, _c: unknown, _sc: unknown, _g: unknown, depth: ShadowMat) {
    // ohne Ausstanzen braucht der Schatten keine Farbtextur (three setzt sie je Netz neu, darum genügt das Löschen hier)
    if (depth && depth.map && !(depth.alphaTest > 0) && !depth.alphaToCoverage) depth.map = null;
    if (this.instanceColor === null) return;
    this.__skCol = this.instanceColor;
    this.instanceColor = null;
    shaderPoolStats.shadowStrips++;
  };
  ip.onAfterShadow = function (this: InstancedMesh & ShadowStrip, r, o, cam, sc, g, depth, gr) {
    // 4.9.8c-6: auch Instanz-Netze leeren den Karten-Uniform des Tiefen-Materials (zentraler Schutz, siehe `installShadowMapScrub`)
    scrubShadowMap.call(this, r, o, cam, sc, g, depth, gr);
    const c = this.__skCol;
    if (!c) return;
    this.instanceColor = c;
    this.__skCol = null;
  };
}

/** Schattenfassungen, die sonst erst mitten im Spiel entstünden: Seite, Instanzen, ausgestanztes Laub (Tiefe der Sonne UND Abstand der Laterne) */
const SHADOW_KINDS: readonly { side: Side; inst: boolean; cut: boolean }[] = [
  { side: BackSide, inst: false, cut: false }, { side: DoubleSide, inst: false, cut: false },
  { side: BackSide, inst: true, cut: false }, { side: DoubleSide, inst: true, cut: true },
];

/**
 * 6.0: Schattenprogramme beim Spielstart übersetzen statt beim ersten Nachtlicht. Das Schattenmaterial von three.js ist EINES für alle Netze;
 * welche Fassung wann entsteht, hing an der Zeichenreihenfolge, die Abstandsfassungen der Laterne kamen erst mit der ersten Nacht (gemessen
 * beim dritten Raid am Stück: sieben Programme auf einmal). Vier winzige Werfer verlangen im nächsten Bild jede Fassung einmal und melden sich
 * danach über `done` ab (Aufrufer hängt sie aus). Farblich zeichnen sie mit vorhandenen Programmen.
 */
export function shadowWarmers(done: () => void): Group {
  const g = new Group(), box = new BoxGeometry(1, 1, 1), tex = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  tex.needsUpdate = true;
  g.name = 'warmShadows';
  const one = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, fog: false }), many = new MeshBasicMaterial({ side: DoubleSide, fog: false });
  let over = false;
  for (const k of SHADOW_KINDS) {
    const m = k.inst ? new InstancedMesh(box, many, 1) : new Mesh(box, one);
    m.castShadow = true; m.frustumCulled = false; m.userData.noOutline = true; m.userData.skOwn = true; // die Schatten-Detailstufe des Renderers lässt sie in Ruhe
    m.onBeforeShadow = (_r, _o, _c, _sc, _g, d) => { const depth = d as ShadowMat; depth.side = k.side; depth.map = k.cut ? tex : null; depth.alphaTest = k.cut ? 0.5 : 0; depth.needsUpdate = true; };
    m.onAfterShadow = (r, o, c, sc, ge, d, gr) => {
      scrubShadowMap.call(m, r, o, c, sc, ge, d, gr);
      d.needsUpdate = true; // das nächste Netz sucht seine eigene Fassung
      if (!over && (d as { isMeshDistanceMaterial?: boolean }).isMeshDistanceMaterial) { over = true; setTimeout(() => { g.removeFromParent(); box.dispose(); tex.dispose(); one.dispose(); many.dispose(); done(); }, 0); }
    };
    g.add(m);
  }
  return g;
}
