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
import { DoubleSide, InstancedMesh, Material, type InstancedBufferAttribute, type MeshDepthMaterial, type Object3D } from 'three';
import { markShared } from './dispose';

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
export const pooledMaterialCount = (): number => POOL.size;

const WARM: Object3D[] = [];
/** Objekt für die Vorwärm-Stufe vormerken (seine Programme werden vor dem ersten Auftritt übersetzt) */
export function registerWarm(o: Object3D) { if (!WARM.includes(o)) WARM.push(o); }
/** Vorgemerkte Objekte (die Welt reicht sie in ihrer Vorwärm-Stufe an `Renderer.warmObjectAsync`) */
export function warmList(): readonly Object3D[] { return WARM; }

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
  const ip = InstancedMesh.prototype as InstancedMesh & ShadowStrip;
  ip.onBeforeShadow = function (this: InstancedMesh & ShadowStrip, _r: unknown, _o: unknown, _c: unknown, _sc: unknown, _g: unknown, depth: ShadowMat) {
    // ohne Ausstanzen braucht der Schatten keine Farbtextur (three setzt sie je Netz neu, darum genügt das Löschen hier)
    if (depth && depth.map && !(depth.alphaTest > 0) && !depth.alphaToCoverage) depth.map = null;
    if (this.instanceColor === null) return;
    this.__skCol = this.instanceColor;
    this.instanceColor = null;
    shaderPoolStats.shadowStrips++;
  };
  ip.onAfterShadow = function (this: InstancedMesh & ShadowStrip) {
    const c = this.__skCol;
    if (!c) return;
    this.instanceColor = c;
    this.__skCol = null;
  };
}

/** Programme im Renderer (null = unbekannt) */
export function programCount(r: { info: { programs: readonly unknown[] | null } }): number {
  return r.info.programs ? r.info.programs.length : 0;
}
