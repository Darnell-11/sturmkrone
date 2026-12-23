// Flaschenpost (Update 6.0): gläserne Flasche mit gerolltem Brief, Korken unter rotem Siegelwachs und Kordel am Hals. Netz aus gedrehten Umrissen
// (`tools/events600/flasche.json`, dieselben Zahlen wie in den gerechneten Karten aus `tools/events600/flasche.py`), Material und Zeichenweg wie das
// Floß (`raft600.ts`): kein weiteres Programm. Durchsichtig wirkt sie, weil der Blick durch das Glas in der Farbkarte steckt; Glanz rechnet das Licht.
import { BufferAttribute, LatheGeometry, Vector2, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { markShared } from '../render/dispose';
import { solidKitMaterial, solidTex } from './fauna600';
import { SolidField } from './raft600';
import form from '../../tools/events600/flasche.json';

/** Neigung der schwimmenden Flasche (rad: der Hals schaut schräg aus dem Wasser), höchstens gezeichnete Flaschen */
export const BOTTLE = { tilt: form.tilt, max: 4 } as const;

interface Part { v: number[]; profil: number[][] }

/** Netz der Flasche: drei Drehkörper mit eigenem Streifen der Karte */
export function bottleGeometry(seg = 40): BufferGeometry {
  const parts = ([form.glas, form.kork, form.kordel] as Part[]).map((q) => {
    // die Karten laufen über die Länge des Umrisses, `LatheGeometry` zählt nur Punkte
    const P = q.profil, L = [0];
    for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const g = new LatheGeometry(P.map(([r, y]) => new Vector2(r, y)), seg), uv = g.attributes.uv as BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setY(k, q.v[0] + (q.v[1] - q.v[0]) * (L[k % P.length] / L[P.length - 1]));
    g.setAttribute('aWind', new BufferAttribute(new Float32Array(uv.count), 1));
    return g;
  });
  const geo = mergeGeometries(parts, false)!;
  for (const g of parts) g.dispose();
  geo.computeBoundingSphere();
  return markShared(geo);
}

async function loadBottle() {
  const base = `${import.meta.env.BASE_URL}assets/world/events600/flasche`;
  const [c, n, orm] = await Promise.all([solidTex(`${base}_c.webp`, true), solidTex(`${base}_n.webp`, false), solidTex(`${base}_orm.webp`, false)]);
  return { geos: [bottleGeometry()], mat: solidKitMaterial(c, n, orm, 1), textures: [c, n, orm] };
}

export const bottleField = () => new SolidField('flasche', loadBottle, BOTTLE.max, 1e9, [1, 0.92, 1, 0.86]);
