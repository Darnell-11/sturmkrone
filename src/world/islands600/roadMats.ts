// Inseln 6.0 – Oberflächen der Pflasterstraßen: kommen mit dem Insel-Kit; bis dahin bleiben die Netze verborgen und warten hier (eigene Datei, damit das
// Laden der Modelle den Straßenbau nicht kennt).
import type { Material, Mesh } from 'three';

export interface RoadMats { pave: Material; kerb: Material }
let mats: RoadMats | null = null;
/** Straßennetze, die noch auf ihre Oberfläche warten (Inseln, die vor dem Insel-Kit entstanden sind) */
const waiting = new Set<Mesh>();
export function setRoadMats(m: RoadMats) {
  mats = m;
  for (const w of waiting) { w.material = m[w.userData.road as keyof RoadMats]; w.visible = true; }
  waiting.clear();
}
/** Straßennetz einkleiden, sobald seine Oberfläche da ist */
export const dress = (m: Mesh, kind: keyof RoadMats, wait: Material) => {
  m.userData.road = kind;
  if (mats) m.material = mats[kind];
  else {
    m.material = wait; m.visible = false; waiting.add(m);
    // Insel wieder abgebaut, bevor das Kit da war: nicht festhalten
    m.geometry.addEventListener('dispose', () => waiting.delete(m));
  }
};
