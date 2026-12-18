import type { BufferGeometry, InstancedMesh, Material, Mesh, Object3D, Texture } from 'three';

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
export function clearShadowMapAfterDraw(o: Object3D) { o.onAfterShadow = clearDepthMap; }
const clearDepthMap: Object3D['onAfterShadow'] = (renderer, _o, _c, _sc, _g, depthMaterial) => {
  const u = (renderer.properties.get(depthMaterial) as { uniforms?: { map?: { value: unknown } } }).uniforms;
  if (u?.map) u.map.value = null;
};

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
