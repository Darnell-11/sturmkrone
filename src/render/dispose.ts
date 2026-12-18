import { Object3D, type BufferGeometry, type InstancedMesh, type Material, type Mesh, type Texture } from 'three';

/**
 * Speicherverwaltung: Grafikspeicher (Geometrien, Materialien, Texturen) wird beim Entfernen eines Objekts
 * freigegeben – außer bei geteilten Ressourcen (Caches, Modul-Konstanten), die viele Objekte gleichzeitig nutzen.
 */
const shared = new WeakSet<object>();
const forgetHooks: ((o: Object3D) => void)[] = [];

/** Ressource als geteilt markieren: disposeObject gibt sie nie frei. */
export function markShared<T extends object>(r: T): T {
  shared.add(r);
  return r;
}

/**
 * 4.9.8c-5: Netz mit eigener Farbtextur (`map`), das Schatten wirft und dessen Textur später freigegeben wird (Modelle auf Abruf).
 * three.js schreibt `map` in den Uniform des gemeinsamen Schatten-Tiefenmaterials und leert ihn nie (`refreshUniformsCommon` setzt
 * `map` nur, wenn eine da ist): nach dem Freigeben lädt der nächste Schatten-Durchgang die Textur über den veralteten Uniform neu hoch,
 * und niemand gibt sie je wieder frei (gemessen: eine 1024²-Textur je Reede-Wechsel). Nach jedem Schatten-Zeichnen den Uniform leeren.
 */
export function clearShadowMapAfterDraw(o: Object3D) { o.onAfterShadow = scrubShadowMap; }
export const scrubShadowMap: Object3D['onAfterShadow'] = (renderer, _o, _c, _sc, _g, depthMaterial) => {
  // nur die eingebauten Tiefen-Materialien: bei einem ShaderMaterial wäre der Uniform die eigene Einstellung des Materials
  const d = depthMaterial as { isMeshDepthMaterial?: boolean; isMeshDistanceMaterial?: boolean } | null;
  if (!renderer || !d || !(d.isMeshDepthMaterial || d.isMeshDistanceMaterial)) return;
  const u = (renderer.properties.get(depthMaterial) as { uniforms?: { map?: { value: unknown } } }).uniforms;
  if (u?.map) u.map.value = null;
};

/**
 * 4.9.8c-6 Leck-Sweep: der Schutz gilt zentral für JEDEN Schattenwerfer, auch für künftige Modelle auf Abruf (Waffen-Kits, Ausrüstung,
 * Raid-Bosse, Schiffs-Kit, Galionsfiguren, Beiboot), ohne dass ein Lader daran denken muss: der Prototyp aller Objekte leert nach dem
 * Schatten-Zeichnen den Karten-Uniform des Tiefen-Materials. Eigene Haken (Instanz-Pools in `installShaderPool`, Lampen-Kachelung) rufen
 * ihn weiter auf. Kosten: ein WeakMap-Zugriff je Schatten-Zeichenaufruf. Einmal beim Anlegen des Renderers.
 */
export function installShadowMapScrub() {
  const p = Object3D.prototype as Object3D;
  if (p.onAfterShadow !== scrubShadowMap) p.onAfterShadow = scrubShadowMap;
}

/** Eigene GPU-Ressourcen eines Modells auf Abruf (Vorlage aus dem AssetStreamingPool) */
export interface OwnedGpu {
  geos?: Iterable<BufferGeometry | null | undefined>;
  mats?: Iterable<Material | null | undefined>;
  textures?: Iterable<Texture | null | undefined>;
}

/** Zähler des zentralen Safe-Dispose (Prüfungen: 20-Wechsel-Leaktest) */
export const releaseStats = { sets: 0, geos: 0, mats: 0, textures: 0 };

/**
 * 4.9.8c-6: zentraler Safe-Dispose für Modelle auf Abruf (`dispose` im AssetStreamingPool: Schiffs-Props und Galionsfiguren, Schiffs-Kit,
 * Beiboot, Meshy-Waffen, Ausrüstungsmodelle). Die Listen sind Eigentum des Satzes: alles darin wird freigegeben, AUCH was `markShared`
 * trägt – die Markierung schützt Vorlagen nur vor `disposeObject` ihrer Kopien (Schiffs-Umbau), nicht vor dem Besitzer (gemessen: mit
 * Überspringen blieben je Galionsfigur-Wechsel 3 Netze und 3 Karten im Grafikspeicher). Materialien geben ihre Texturen nicht mit frei
 * (die stehen in `textures`, falls sie dem Satz gehören). Listen (Arrays, Maps, Sets) werden danach geleert, ein zweiter Aufruf gibt nichts
 * doppelt frei.
 * Gegenstück beim Zeichnen: `installShadowMapScrub` (kein Schatten-Uniform hält eine freigegebene Textur fest).
 */
export function releaseOwned(r: OwnedGpu) {
  releaseStats.sets++;
  if (r.geos) for (const g of r.geos) if (g) { g.dispose(); releaseStats.geos++; }
  if (r.mats) for (const m of r.mats) if (m) { m.dispose(); releaseStats.mats++; }
  if (r.textures) for (const t of r.textures) if (t) { t.dispose(); releaseStats.textures++; }
  for (const l of [r.geos, r.mats, r.textures] as unknown[]) {
    if (Array.isArray(l)) l.length = 0;
    else if (l instanceof Map || l instanceof Set) l.clear();
  }
}

/** Registrierungen (z. B. Kontur-Liste) melden sich hier, damit entfernte Objekte nicht festgehalten werden. */
export function onForget(fn: (o: Object3D) => void) {
  forgetHooks.push(fn);
}

export function disposeTexture(t: Texture | null | undefined) {
  if (t && !shared.has(t)) t.dispose();
}

export function disposeMaterial(m: Material | Material[] | null | undefined) {
  if (!m) return;
  if (Array.isArray(m)) { for (const x of m) disposeMaterial(x); return; }
  if (shared.has(m)) return;
  // alle Texturen des Materials (map, emissiveMap, Uniform-Texturen …)
  for (const k in m) {
    const v = (m as unknown as Record<string, unknown>)[k];
    if (v && (v as Texture).isTexture) disposeTexture(v as Texture);
  }
  const u = (m as unknown as { uniforms?: Record<string, { value: unknown }> }).uniforms;
  if (u) for (const k in u) { const v = u[k]?.value; if (v && (v as Texture).isTexture) disposeTexture(v as Texture); }
  m.dispose();
}

export function disposeGeometry(g: BufferGeometry | null | undefined) {
  if (!g || shared.has(g)) return;
  // 4.9.8c-2: Teilstück einer geteilten Geometrie (Zerlegung eines Gold-Master-Schiffs): nur der eigene Index gehört ihm
  if (g.userData.attrsShared) releaseIndexOnly(g);
  else g.dispose();
}

/** Gehört die Geometrie (oder ihre Eckpunkt-Puffer) mehreren Nutzern? */
export function sharesAttributes(g: BufferGeometry): boolean { return shared.has(g) || !!g.userData.attrsShared; }

/**
 * Nur den Index-Puffer einer Geometrie freigeben, deren Eckpunkt-Attribute andere Geometrien weiter nutzen (Schiffs-Zerlegung, 4.6J):
 * `dispose()` löscht sonst auch die geteilten Puffer auf der Grafikkarte, und jede Nutzerin lädt sie im nächsten Bild neu hoch.
 */
export function releaseIndexOnly(g: BufferGeometry | null | undefined) {
  if (!g || shared.has(g)) return;
  for (const name of Object.keys(g.attributes)) g.deleteAttribute(name);
  const morph = g.morphAttributes as Record<string, unknown>;
  for (const name of Object.keys(morph)) delete morph[name];
  g.dispose();
}

/** Objekt aus der Szene nehmen und alles freigeben, was nur ihm gehört. */
export function disposeObject(root: Object3D | null | undefined) {
  if (!root) return;
  root.removeFromParent();
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.geometry) disposeGeometry(m.geometry);
    if (m.material) disposeMaterial(m.material as Material | Material[]);
    // Instanzmatrizen liegen im Grafikspeicher und gehören dem Netz, auch wenn Geometrie und Material geteilt sind
    if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose();
    for (const fn of forgetHooks) fn(o);
  });
}
