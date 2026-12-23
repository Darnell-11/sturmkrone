import { Sphere, Vector3, type Camera, type DirectionalLight, type Frustum, type Mesh, type Object3D } from 'three';
import { csmShared } from './csm';

/**
 * Schatten kleiner Dinge nur in den Kaskaden zeichnen, die sie auch zeigen (6.0).
 *
 * Die Ausschnitte der Kaskaden sind Quader um ihren Abschnitt des Bilds und überlappen sich weit: eine Figur drei Meter vor der Kamera lag in allen
 * dreien und wurde bis zu dreimal gezeichnet (gemessen am Endboss: 144 Schattenaufrufe und 1,8 Mio. Dreiecke allein für die Figuren). Der Shader liest
 * eine Kaskade aber nur im eigenen Tiefenabschnitt. Hier zählt darum zusätzlich, ob der Schatten (die Kugel des Netzes, entlang des Lichts bis auf den
 * Boden gezogen) den Abschnitt trifft. Große Netze (Bauten, Gelände, Bäume, Rümpfe) und Instanz-Netze bleiben unberührt: ihr Schatten reicht weit.
 */
export const SHADOW_CULL = {
  /** Kugelradius in m, ab dem ein Netz als groß gilt (gleiche Grenze wie die Schatten-Detailstufe des Renderers) */
  small: 1.6,
  /** so hoch über dem Boden darf ein kleines Ding stehen (Wehrgang, Sprung, Deck), sein Schatten bleibt trotzdem vollständig */
  lift: 9,
  /** Spielraum in m: ferne Kaskaden werden nur jedes zweite bis vierte Bild neu gezeichnet */
  slack: 3,
} as const;

/**
 * Trifft der Schatten den Tiefenabschnitt [start, end] (m vor der Kamera)? `d` = Tiefe der Kugelmitte, `r` = Radius, `along` = Anteil der Lichtrichtung
 * entlang des Blicks (−1 … 1), `down` = Gefälle des Lichts (0 waagerecht, 1 senkrecht).
 */
export function shadowReaches(d: number, r: number, along: number, down: number, start: number, end: number): boolean {
  const sweep = ((2 * r + SHADOW_CULL.lift) / Math.max(0.12, down)) * along;
  return Math.max(d, d + sweep) + r + SHADOW_CULL.slack >= start && Math.min(d, d + sweep) - r - SHADOW_CULL.slack <= end;
}

/** Abschnitt der Kaskade `i` in m vor der Kamera, samt Überblendung zum Nachbarn (`CSM_FADE`: 0,25 · Kante² je Kante) */
export function cascadeSpan(i: number, n: number, breaks: readonly { x: number; y: number }[], range: number, out: { start: number; end: number }) {
  const b = breaks[i];
  if (!b) { out.start = 0; out.end = Infinity; return out; }
  out.start = (b.x - 0.25 * b.x * b.x) * range;
  out.end = i === n - 1 ? Infinity : (b.y + 0.25 * b.y * b.y) * range;
  return out;
}

const _s = new Sphere(), _f = new Vector3(), _l = new Vector3(), _t = new Vector3(), _span = { start: 0, end: 0 };
const done = new WeakSet<DirectionalLight>();
/** Wie oft die Regel seit dem letzten Lesen gegriffen hat (Messung) */
export const shadowCullStats = { skipped: 0, drawn: 0 };

/** Kaskaden-Lichter einhängen (einmal je Licht; `camera` liefert die Kamera, der die Kaskaden folgen) */
export function installShadowCull(lights: readonly DirectionalLight[], camera: () => Camera | null) {
  lights.forEach((light, i) => {
    if (done.has(light)) return;
    done.add(light);
    const fr = (light.shadow as unknown as { _frustum: Frustum })._frustum, base = fr.intersectsObject;
    fr.intersectsObject = function (o: Object3D) {
      if (!base.call(this, o as Mesh)) return false;
      const m = o as Mesh & { isInstancedMesh?: boolean; boundingSphere?: Sphere | null }, cam = camera();
      if (!cam || m.isInstancedMesh) return true;
      const bs = m.boundingSphere ?? m.geometry.boundingSphere;
      if (!bs) return true;
      _s.copy(bs).applyMatrix4(m.matrixWorld);
      if (_s.radius >= SHADOW_CULL.small) return true;
      const u = csmShared.uniforms, near = u.cameraNear.value;
      cascadeSpan(i, lights.length, u.CSM_cascades.value, u.shadowFar.value - near, _span);
      const e = cam.matrixWorld.elements;
      _f.set(-e[8], -e[9], -e[10]).normalize();
      _l.setFromMatrixPosition(light.target.matrixWorld).sub(_t.setFromMatrixPosition(light.matrixWorld)).normalize();
      const d = (_s.center.x - e[12]) * _f.x + (_s.center.y - e[13]) * _f.y + (_s.center.z - e[14]) * _f.z;
      const ok = shadowReaches(d, _s.radius, _l.dot(_f), -_l.y, _span.start, _span.end);
      if (ok) shadowCullStats.drawn++; else shadowCullStats.skipped++;
      return ok;
    };
  });
}
