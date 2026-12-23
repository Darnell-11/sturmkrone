import {
  Frustum,
  Group,
  Mesh,
  Vector3,
  type Material,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type Sprite,
  type WebGLRenderer,
} from 'three';
import { prepareTroops } from '../entities/troops/troopRender';
import { shadowWarmers, singlePass, warmList, warmWorldList } from '../render/shaderPool';
import { unregisterCulled } from '../render/matrixSkip';
import { ELEMENT_COLORS, type Element } from '../data/skills';
import { randomLook, type CharacterLook } from '../data/characterParts';
import { Character } from '../entities/character/character';
import { heroPrefetch, withHeroPbr } from '../entities/character/heroKit';
import { seeded } from '../world/waves';

/** 4.9.5: Aussehen der Vorwärm-Figuren – beide Körper, alle Platz-Arten (Kleidung, Hände, Hut mit Hut-Frisur, Bart, Brille, Klappe, Ohrring) */
const WARM_LOOKS: Partial<CharacterLook>[] = [
  { gender: 'male', top: 'leder', legs: 'leder', feet: 'lederschuh', hands: 'stulpen', hat: 'dreispitz', hair: 'm_rogue_crop', beard: 'vollbart', glasses: 'rund', eyepatch: false, earring: true },
  { gender: 'female', top: 'kette', legs: 'kette', feet: 'kettenstiefel', hands: 'bandagen', hat: 'stroh', hair: 'f_long_braid', beard: 'keiner', glasses: 'keine', eyepatch: true, earring: true },
  { gender: 'male', top: 'leinenhemd', legs: 'schaerpe', feet: 'sandale', hands: 'keiner', hat: 'keiner', hair: 'm_corsair_waves', beard: 'stoppeln', glasses: 'keine', eyepatch: false, earring: false },
  { gender: 'female', top: 'keiner', legs: 'keiner', feet: 'keiner', hands: 'keiner', hat: 'keiner', hair: 'f_curly_long', beard: 'keiner', glasses: 'keine', eyepatch: false, earring: false },
];
import { enemyWeapons } from '../entities/character/weapons';
import type { CharacterAssets } from '../entities/character/assets';
import type { CombatFx } from '../combat/fx';
import { ElementFx } from '../faji/elementFx';
import type { ParticleSystem } from '../world/particles';
import { cloneToon } from '../render/toon';
import { heatShared } from '../render/heat';
import { buildShip } from '../entities/ship/shipBuilder';
import { DEFAULT_SHIP_LOOK, SHIP_CLASSES, TITLE_SHIP, factionShipLook } from '../data/ships';
import { peekGoldMaster } from '../entities/ship/goldMasterModel';
import { hasGoldMaster } from '../data/shipGoldMaster';
import { FACTION_IDS } from '../data/factions';
import { disposeObject } from '../render/dispose';
import { tick } from './yield';
import { preload } from './preload';

/**
 * Shader vorkompilieren, damit nichts beim ersten Erscheinen ruckelt – seit 4.4B in zwei Stufen:
 *
 * 1. `warmupShaders` (hinter dem Ladebildschirm): alles, was das Titelbild zeigt – Inseln, Meer, Himmel, Prachtschiff, Spielfigur. Zuerst kommen
 *    die Lichter in ihren Endzustand (Kaskaden), dann übersetzt die Grafikkarte parallel (compileAsync), dann zeichnen einige Bilder Schatten-
 *    und Nachbearbeitungs-Programme.
 * 2. `warmupExtras` (im Hintergrund, während das Menü steht): von allem, was erst im Spiel auftaucht, einmal ein Exemplar – Anime-Figuren
 *    (männlich/weiblich, mit Waffen, Treffer-Leuchten, Auflösen, Waffenschweif), Rüstungssets, jede Schiffsklasse und die Schiffe der
 *    Weltmächte, Treffer- und Schwertbögen, Druckwellen, Warnkreise, Boden-Decals, die Einschläge aller Elemente. Alles liegt unter dem Meer
 *    auf einer Ebene, die keine Kamera zeigt (das Titelbild zeigt nichts davon); compileAsync erfasst auch das. Das Spiel beginnt erst, wenn
 *    diese Stufe fertig ist (`Game.awaitWarm`).
 *
 * Damit die Programme danach nicht wieder verworfen werden (three.js gibt ein Programm frei, sobald kein Material es mehr nutzt), hält ein
 * unsichtbarer „Bewahrer“ eine Kopie jedes neuen Materials.
 */
export interface WarmupDeps {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  /** ein Bild zeichnen (inklusive Nachbearbeitung) */
  renderFrame(): void;
  /** Szene parallel vorübersetzen (mit dem richtigen Zielpuffer, siehe GameRenderer.precompile); fehlt es, greift compileAsync */
  precompile?(only?: readonly Object3D[]): Promise<void>;
  /** Sichtweiten anwenden (welche Inseln, Kacheln und Figuren das Bild zeigt); fehlt es, übersetzt Stufe 1 wie früher die ganze Szene */
  cull?(): void;
  /** Kamera, Licht und Detailstufen des Startbilds einmal rechnen, ohne zu zeichnen (vor der Auswahl und den ersten Aufträgen) */
  prepare?(): void;
  /** Bäume, die ganz auf ihrer Ebene bleiben (das Titelschiff: seine Nah- und Fern-Stufe wechseln mit der Kamera) */
  whole?: readonly Object3D[];
  /** Namen der Szenen-Kinder, die das Startbild nie zeigt (nur zum Vorwärmen sichtbar) */
  later?: readonly string[];
  /** Meldet, dass gleich eine lange, nicht teilbare Arbeit beginnt (true) beziehungsweise vorbei ist (false) */
  onBlocking?(on: boolean): void;
}

export interface ExtrasDeps {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  assets: CharacterAssets;
  fx: CombatFx;
  particles: ParticleSystem;
  precompile?(): Promise<void>;
  /** Kataklysmus-Effekte (4.6B): je Grundform ein Teil, damit das gemeinsame Programm vor dem ersten Ultimate steht */
  cataclysm?: { prewarm(x: number, z: number): void; update(dt: number): void };
}

/** Ebene, die keine Kamera zeigt: die Vorwärm-Exemplare liegen dort, solange das Titelbild läuft */
export const HIDDEN_LAYER = 31;

let keeper: Group | null = null;

function materialsOf(o: Object3D): Material[] {
  const m = (o as Mesh).material as Material | Material[] | undefined;
  return !m ? [] : Array.isArray(m) ? m : [m];
}

async function compileScene(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, precompile?: () => Promise<void>) {
  if (precompile) { await precompile(); return; }
  try {
    await renderer.compileAsync(scene, camera);
  } catch {
    renderer.compile(scene, camera);
  }
}

/** Texturen auf die Grafikkarte laden (in Häppchen von etwa 20 ms, dazwischen bekommt der Browser Luft) */
async function uploadTextures(renderer: WebGLRenderer, root: Object3D, onSlice?: (k: number) => void, skip?: Set<string>) {
  const seenTex = new Set<string>();
  const texList: { isTexture?: boolean; uuid?: string; image?: unknown }[] = [];
  root.traverse((o) => {
    if (skip?.has(o.uuid)) return;
    for (const m of materialsOf(o)) {
      for (const k in m) {
        const v = (m as unknown as Record<string, unknown>)[k] as { isTexture?: boolean; uuid?: string; image?: unknown } | null;
        if (v && v.isTexture && v.image && v.uuid && !seenTex.has(v.uuid)) { seenTex.add(v.uuid); texList.push(v); }
      }
    }
  });
  let sliceStart = performance.now();
  for (let i = 0; i < texList.length; i++) {
    try { renderer.initTexture(texList[i] as never); } catch { /* Textur ohne Bild */ }
    if (performance.now() - sliceStart > 20) { onSlice?.(i / texList.length); await tick(); sliceStart = performance.now(); }
  }
}

/** So viel weiter als das Bild reicht die Auswahl des Startbilds: Reserve für Schwenk und Fahrt der ersten Sekunden */
const TITLE_WIDEN = 1.6;
const drawable = (o: Object3D) => !!((o as { isMesh?: boolean }).isMesh || (o as { isPoints?: boolean }).isPoints || (o as { isLine?: boolean }).isLine || (o as { isSprite?: boolean }).isSprite);

/**
 * Alles, was die Startbild-Kamera zeichnen kann: sichtbar, auf ihrer Ebene, im geweiteten Blickfeld (oder ohne Sichtprüfung). `later` = Namen von Kindern
 * der Szene, die nur zum Vorwärmen sichtbar sind (Ereignisse, Beute, Kanonenkugeln tief unter dem Meer)
 */
export function titleObjects(scene: Scene, camera: PerspectiveCamera, later: readonly string[] = []): Object3D[] {
  scene.updateMatrixWorld();
  camera.updateMatrixWorld();
  const p = camera.projectionMatrix.clone(), e = p.elements;
  for (let i = 0; i < 16; i += 4) { e[i] /= TITLE_WIDEN; e[i + 1] /= TITLE_WIDEN; }
  const fr = new Frustum().setFromProjectionMatrix(p.multiply(camera.matrixWorldInverse)), out: Object3D[] = [];
  for (const c of scene.children) if (!later.includes(c.name)) c.traverseVisible((o) => {
    // leere Instanz-Netze zeichnen nichts, übersetzten aber ihr Programm
    if (!drawable(o) || !o.layers.test(camera.layers) || (o as { isInstancedMesh?: boolean; count?: number }).isInstancedMesh && (o as { count?: number }).count === 0) return;
    if (!o.frustumCulled || ((o as { isSprite?: boolean }).isSprite ? fr.intersectsSprite(o as Sprite) : fr.intersectsObject(o))) out.push(o);
  });
  return out;
}

/** Objekte, deren Programme erst nach dem Menü entstehen: bis dahin auf der verborgenen Ebene (sonst übersetzte das erste Bild, das sie zeigt, am Stück) */
const parked: Object3D[] = [], parkedMask: number[] = [];
export function park(scene: Scene, camera: PerspectiveCamera, show: Set<Object3D>, whole: readonly Object3D[] = []) {
  for (const w of whole) w.traverse((o) => { show.add(o); });
  scene.traverse((o) => {
    if (!drawable(o) || show.has(o) || !o.layers.test(camera.layers)) return;
    parked.push(o); parkedMask.push(o.layers.mask);
    o.layers.set(HIDDEN_LAYER);
  });
}
export function unpark() {
  const hidden = (1 << HIDDEN_LAYER) >>> 0;
  for (let i = 0; i < parked.length; i++) {
    const l = parked[i].layers, now = l.mask >>> 0;
    // wer in der Zwischenzeit selbst eine Ebene gewählt hat, behält sie; dazugeschaltete Ebenen (Spiegelung) bleiben ebenfalls
    if (now & hidden) l.mask = ((now & ~hidden) | parkedMask[i]) >>> 0;
  }
  parked.length = 0; parkedMask.length = 0;
}

/** Zwischenstufe gleich nach dem Menü (6.0): der Rest der Szene, den das Startbild nicht zeigt. Danach ist alles wieder auf seiner Ebene */
export async function warmupRest(precompile: () => Promise<void>): Promise<void> {
  const t0 = performance.now(), n = parked.length;
  try { await precompile(); } finally { unpark(); }
  preload.mark(`warm: Rest der Szene ${Math.round(performance.now() - t0)} ms, ${n} Objekte`);
}

/** Stufe 1: das Titelbild (hinter dem Ladebildschirm) */
export async function warmupShaders(d: WarmupDeps, progress: (k: number) => void) {
  const { scene, camera } = d;
  progress(0.02);
  // ---- 6.0 – Kaltstart: die großen Programme zuallererst in Auftrag geben ----
  // Beim allerersten Start kostet jedes große Material-Programm mehrere Sekunden, und je mehr zugleich laufen, desto langsamer werden alle. Vor dem Menü
  // entsteht darum nur, was das Startbild zeigt; der Rest der Szene wartet auf der verborgenen Ebene, bis `warmupRest` ihn gleich nach dem Menü übersetzt hat
  // (vor dem Spielstart ist alles fertig: `Game.awaitWarm`). Die Aufträge gehen VOR den Texturen und vor dem ersten gezeichneten Bild hinaus: das leere Bild
  // unten wartete auf das erste fertige Programm und hielt Meer, Schiff und Segel rund 9 s lang zurück. Die Lichtzahl steht hier schon fest
  // (`Environment.ensureCsm` beim Einstellen der Grafikstufe).
  let jobs: Promise<void> | null = null;
  if (d.precompile && d.cull && d.prepare) {
    d.prepare();
    d.cull();
    const show = titleObjects(scene, camera, d.later);
    jobs = d.precompile(show);
    park(scene, camera, new Set(show), d.whole);
    preload.mark('warm: Aufträge #' + (d.renderer.info.programs?.length ?? 0));
  }
  // ---- Texturen schon jetzt auf die Grafikkarte laden (sonst ruckelt es, sobald eine Insel zum ersten Mal ins Bild kommt) ----
  await uploadTextures(d.renderer, scene, (k) => progress(0.02 + 0.38 * k));
  progress(0.4);
  preload.mark('warm: Texturen #' + (d.renderer.info.programs?.length ?? 0));

  // ---- Lichter in ihren Endzustand bringen, BEVOR übersetzt wird (4.4B) ----
  // Jedes Programm hängt von der Zahl der Lichter ab. Früher fehlten beim parallelen Übersetzen noch die vier Kaskaden-Lichter (sie entstehen
  // erst im ersten Bild), und beim gestaffelten Zeichnen unten verschwanden die Laternen des Schiffs mit dem Schiff: jedes Material wurde
  // dreimal übersetzt (rund 230 Programme zu viel). Ein leeres Bild legt die Kaskaden an; danach bleibt die Lichtzahl fest.
  const hidePre = scene.children.filter((o) => o.visible && !(o as { isLight?: boolean }).isLight && !(o as { isCamera?: boolean }).isCamera);
  for (const o of hidePre) o.visible = false;
  d.renderFrame();
  for (const o of hidePre) o.visible = true;

  // ---- Übersetzen (parallel, wenn der Browser es kann) und einige Bilder zeichnen ----
  if (jobs) await jobs;
  else await compileScene(d.renderer, scene, camera, d.precompile);
  progress(0.8);
  preload.mark('warm: compileAsync #' + (d.renderer.info.programs?.length ?? 0));
  await tick();
  // Das erste echte Bild übersetzt Schattentiefe und Nachbearbeitung (nicht parallel möglich). Damit es nicht ein einziger Block wird, zeichnen
  // wir die Szene in Gruppen: zuerst ist alles ausgeblendet, dann kommt Gruppe für Gruppe dazu. Gruppen mit Lichtern darin bleiben sichtbar
  // (sonst änderte sich die Lichtzahl und alles würde neu übersetzt).
  const hasLight = (o: Object3D) => { let found = false; o.traverse((c) => { if ((c as { isLight?: boolean }).isLight) found = true; }); return found; };
  const hideable = scene.children.filter((o) => o.visible && !(o as { isLight?: boolean }).isLight && !(o as { isCamera?: boolean }).isCamera && !hasLight(o));
  for (const o of hideable) o.visible = false;
  const batch = Math.max(1, Math.ceil(hideable.length / 10));
  d.onBlocking?.(true);
  await tick();
  d.renderFrame(); // Nachbearbeitung und Schattenkarte (ohne sichtbare Objekte)
  d.onBlocking?.(false);
  for (let i = 0; i < hideable.length; i += batch) {
    for (const o of hideable.slice(i, i + batch)) o.visible = true;
    d.renderFrame();
    progress(0.8 + 0.12 * Math.min(1, (i + batch) / hideable.length));
    await tick();
  }
  for (const o of hideable) o.visible = true;
  d.renderFrame();
  progress(0.92);
  preload.mark('warm: Bilder #' + (d.renderer.info.programs?.length ?? 0));
  await tick();
  heatShared.clear();
  progress(1);
}

/** Stufe 2: alles, was erst im Spiel auftaucht – unsichtbar im Hintergrund, während das Menü steht */
export async function warmupExtras(d: ExtrasDeps): Promise<void> {
  const { scene, camera } = d;
  const t0 = performance.now();
  const before = new Set<string>();
  scene.traverse((o) => before.add(o.uuid));
  camera.updateMatrixWorld();
  // weit unter dem Meer und auf einer Ebene, die keine Kamera zeigt
  const at = camera.position.clone();
  at.y -= 400;
  const root = new Group();
  root.name = 'warmExtras';
  scene.add(root);
  const hide = (o: Object3D) => o.traverse((c) => c.layers.set(HIDDEN_LAYER));

  // ---- Figuren: beide Hero-Grundfiguren mit Hut, Bart, Zubehör, Waffen und Effekt-Materialien ----
  // 4.9.5: feste Aussehen (ihre Teile werden vorher geladen – sonst zögen die Figuren sich erst nach dem Vorwärmen an); Kleidung, Hut und Zubehör
  // teilen ein Programm, der Bart hat ein eigenes
  const looks = WARM_LOOKS.map((p) => ({ ...randomLook(seeded(0x495), 'pirat'), ...p }) as CharacterLook);
  await heroPrefetch(looks);
  const figs: Character[] = [];
  for (const look of looks) {
    const c = new Character(d.assets, look, true, false, true);
    c.holder.position.copy(at).add(new Vector3(figs.length * 0.9 - 1.4, 0, 0));
    root.add(c.holder);
    const w = enemyWeapons(figs.length % 2 ? 'schild' : 'saebel');
    c.hold('r', w.right);
    c.hold('l', w.left);
    c.play('idle');
    c.update(0.016);
    c.enableFx();
    c.hitFlash('#ffffff');
    hide(c.holder);
    figs.push(c);
    await tick();
  }
  // ---- Schiffe: jede Klasse einmal (Rümpfe, Segel, Takelage, Kanonen, Schaum haben eigene Materialien) ----
  const ships: Group[] = [];
  // 4.9.8c-13: nur Gold-Master-Modelle, die schon geladen sind (die Titel-Galeone sicher) – nie mehr ein prozeduraler Alt-Rumpf im Szenengraph;
  // die sieben Klassen teilen die Materialien des Schiffs-Kits, ein geladenes Modell wärmt also alle Rumpf-, Segel- und Kanonen-Programme vor
  const gmWarm = (c: (typeof SHIP_CLASSES)[number]) => !hasGoldMaster(c.id) || peekGoldMaster(c.id) !== null;
  for (const cls of SHIP_CLASSES) {
    if (!gmWarm(cls)) continue;
    const m = buildShip(cls, DEFAULT_SHIP_LOOK(ships.length % 2 ? 'marine' : 'pirat'), false);
    // 4.93A-Fix: beim ersten Schiff die Segel wie beim Entern durchsichtig stellen (`SeaWorld.setSailFade`, ein Durchgang) – diese Variante
    // entstand sonst beim ersten Gang an Deck bzw. in der Vorschau „Auf See“ (die Segel dieses Warm-Schiffs gehören nur ihm)
    if (ships.length === 0) for (const sl of m.sails) { const mt = sl.material as Material; mt.transparent = true; mt.opacity = 0.12; mt.depthWrite = false; singlePass(mt); mt.needsUpdate = true; }
    m.group.position.copy(at);
    m.group.scale.setScalar(0.01);
    root.add(m.group);
    hide(m.group);
    ships.push(m.group);
    await tick();
  }
  // ---- Schiffe der Weltmächte (Phase 4.3C): Segelmuster, Wappen und Tuchflaggen jeder Macht werden einmal gemalt und hochgeladen ----
  for (const f of FACTION_IDS) {
    const m = buildShip(SHIP_CLASSES[gmWarm(SHIP_CLASSES[2]) ? 2 : TITLE_SHIP.tier], factionShipLook(f), false);
    m.group.position.copy(at);
    m.group.scale.setScalar(0.01);
    root.add(m.group);
    hide(m.group);
    ships.push(m.group);
    await tick();
  }

  // ---- Kampfeffekte und Boden-Decals (sie hängen in eigenen Gruppen der Szene) ----
  const fx = d.fx;
  fx.hit(at.clone().setY(at.y + 1), 'slash', '#ffffff', true);
  fx.hit(at.clone().setY(at.y + 1), 'magic', '#9fd8ff');
  fx.smear(at.clone().setY(at.y + 1), 0, 0.4, 2.2, 2, '#ffffff');
  fx.shockwave(at, 3, '#ffffff');
  fx.telegraph(at, 2, 1);
  fx.crack(at, 3); fx.burn(at, 2); fx.frost(at, 2); fx.sigil(at, 2, '#ffd166');
  fx.rise(at, '#ffd166', 4);
  d.cataclysm?.prewarm(at.x, at.z);
  // ---- Einschläge aller Elemente (Flammen, Splitter, Säulen, Ringe, Blitze …) ----
  const efx = new ElementFx(scene, fx, d.particles, { shake: () => {}, hitstop: () => {}, speedlines: () => {} });
  for (const el of Object.keys(ELEMENT_COLORS) as Element[]) efx.impact(at.clone(), el, 1);
  // Schweif einmal an und abtasten, damit sein Netz Punkte hat
  figs[0].setTrail(true, '#ff6a4a');
  Character.renderTrails(0.016);
  // alles Neue außerhalb der eigenen Gruppe (Effekt-Pools, Decals, Schweife) bis zum Aufräumen auf die verborgene Ebene; die alten Ebenen
  // merken (die Pools werden im Spiel wiederverwendet)
  const layerBack: [Object3D, number][] = [];
  scene.traverse((o) => {
    if (before.has(o.uuid) || o === root) return;
    let p: Object3D | null = o;
    while (p && p !== root) p = p.parent;
    if (p === root) return;
    layerBack.push([o, o.layers.mask]);
    o.layers.set(HIDDEN_LAYER);
  });
  await tick();

  // ---- Bewahrer: Kopie jedes neuen Materials hält sein Programm am Leben ----
  keeper ??= new Group();
  keeper.name = 'shaderKeeper';
  const seen = new Set<string>();
  scene.traverse((o) => {
    if (before.has(o.uuid) || o === keeper || o.parent === keeper) return;
    for (const m of materialsOf(o)) {
      if (seen.has(m.uuid)) continue;
      seen.add(m.uuid);
      const mesh = o as Mesh;
      // gleiche Objektart wie das Original (Netz/Skin/Instanz zählen zum Programm) – die Figuren selbst bleiben unten erhalten
      if ((o as { isSkinnedMesh?: boolean }).isSkinnedMesh || (o as { isInstancedMesh?: boolean }).isInstancedMesh) continue;
      if (!mesh.isMesh || !mesh.geometry) continue;
      // 4.9.6a: jede Kopie behält onBeforeCompile und Programm-Schlüssel (clone() verliert beides) – sonst hielt der Bewahrer ein fremdes,
      // nie gebrauchtes Programm am Leben (Fahnentuch ohne Wehen und Fransen) statt des Programms des Originals
      const copy = cloneToon(m);
      const k = new Mesh(mesh.geometry, copy);
      k.frustumCulled = false;
      k.position.copy(at);
      k.scale.setScalar(0.001);
      keeper!.add(k);
    }
  });
  keeper.visible = false;
  if (!keeper.parent) scene.add(keeper);
  await tick();

  // ---- 4.93A-Fix: vorgemerkte Netze des gemeinsamen Shader-Pools (Zielfächer der Breitseiten, Schusslöcher …) mit übersetzen ----
  const warmed: Object3D[] = [];
  for (const o of warmList()) {
    if (o.parent) continue;
    o.position.copy(at);
    o.scale.setScalar(0.001);
    root.add(o);
    hide(o);
    warmed.push(o);
  }
  // ---- Texturen hochladen und parallel übersetzen (die Grafikkarte arbeitet, das Titelbild läuft weiter) ----
  await uploadTextures(d.renderer, scene, undefined, before);
  await compileScene(d.renderer, scene, camera, d.precompile);
  for (const o of warmed) o.removeFromParent();
  preload.mark(`warm: Hintergrund ${Math.round(performance.now() - t0)} ms #${d.renderer.info.programs?.length ?? 0}`);

  // ---- Aufräumen: Effekte sofort ablaufen lassen, Ebenen zurück, Schiffe weg, Figuren unsichtbar ----
  fx.update(10);
  d.cataclysm?.update(10);
  fx.decals.update(60);
  d.particles.update(10);
  heatShared.clear();
  for (const [o, mask] of layerBack) o.layers.mask = mask;
  for (const g of ships) disposeObject(g);
  figs[0].setTrail(false);
  Character.renderTrails(1);
  for (const c of figs) {
    // Figur bleibt unsichtbar bestehen: ihre Effekt-Materialien halten die Programme der Gegner am Leben
    c.holder.visible = false;
  }
}

/**
 * 4.9.6c-2 – PBR-Programme der Weltfiguren (Hero-Teile, Bart, Effekt-Kopien) im Hintergrund übersetzen: zwei unsichtbare Figuren tragen PBR schon
 * vor dem Welt-Schalter (`withHeroPbr`), übersetzt wird parallel (`warmObj` = compileAsync, die Spielschleife läuft weiter). Startet im
 * Klassen-Showcase (oder spätestens beim Spielstart); Hauptmenü und Aussehens-Editor übersetzen so kein einziges zusätzliches Programm
 * (Budget Menü ≤ 92, Editor ≤ 108). Kalt kostet ein Figuren-Programm rund 3 s – darum nie erst im Moment des Spielstarts.
 */
export async function warmupHeroWorld(d: ExtrasDeps, warmObj: (o: Object3D) => Promise<void>, wakeLamp?: () => void): Promise<void> {
  const { scene, camera } = d;
  const t0 = performance.now();
  const looks = WARM_LOOKS.slice(0, 2).map((p) => ({ ...randomLook(seeded(0x495), 'pirat'), ...p }) as CharacterLook);
  await heroPrefetch(looks);
  const t1 = performance.now();
  const at = camera.position.clone();
  at.y -= 400;
  const root = new Group();
  root.name = 'warmHeroWorld';
  scene.add(root);
  for (const look of looks) {
    const c = withHeroPbr(() => new Character(d.assets, look, true));
    c.holder.position.copy(at);
    root.add(c.holder);
    c.play('idle');
    c.update(0.016);
    c.enableFx();
    c.hitFlash('#ffffff');
    c.holder.traverse((o) => o.layers.set(HIDDEN_LAYER));
  }
  // 6.0: vorgemerkte Netze der Raids und Beute (Massentruppen, Beutesäulen): im Raid entsteht so kein Programm mehr
  await prepareTroops(d.renderer);
  const extra = warmWorldList().map((make) => make());
  for (const o of extra) { o.position.copy(at); o.scale.setScalar(0.001); o.traverse((c) => c.layers.set(HIDDEN_LAYER)); root.add(o); }
  const t2 = performance.now();
  await uploadTextures(d.renderer, root);
  await warmObj(root);
  // 6.0: Schatten der Laterne (Figuren, Bauten, Laub) im nächsten Bild der Welt einmal aufnehmen lassen, statt in der ersten Nacht. Danach wie die
  // Vorwärm-Figuren des Menüs: unsichtbar bestehen lassen (ihre Effekt-Materialien halten die PBR-Programme der Gegner am Leben)
  if (wakeLamp) {
    const cull: Object3D[] = [];
    root.scale.setScalar(0.001);
    root.position.copy(at);
    // außerhalb des Kamerabilds blendet `updateCulledHolders` jede Figur beim Zeichnen aus, auch für die Laterne: diese beiden austragen (danach sind sie
    // ohnehin für immer verborgen)
    for (const c of root.children) { c.position.set(0, 0, 0); unregisterCulled(c); }
    root.traverse((o) => {
      o.layers.set(0);
      if (o.frustumCulled) { o.frustumCulled = false; cull.push(o); }
      // die Schatten-Detailstufe des Renderers hat den fernen Figuren den Schatten schon genommen: Werfer hier fest einschalten
      if ((o as { isSkinnedMesh?: boolean }).isSkinnedMesh && ((o.userData as { skCast?: boolean }).skCast ?? o.castShadow)) { o.userData.skOwn = true; o.castShadow = true; }
    });
    const w = shadowWarmers(() => { root.visible = false; for (const o of cull) o.frustumCulled = true; });
    w.position.copy(at); w.scale.setScalar(0.001);
    scene.add(w);
    wakeLamp();
  } else root.visible = false;
  const t3 = performance.now();
  preload.mark(`warm: Welt-Figuren PBR ${Math.round(t3 - t0)} ms (laden ${Math.round(t1 - t0)}, Figuren ${Math.round(t2 - t1)}, übersetzen ${Math.round(t3 - t2)}) #${d.renderer.info.programs?.length ?? 0}`);
}
