// Was einem Außenposten weicht (rein, Lage-Daten): Bäume, Büsche, Brocken und lose Kleinteile der Insel im Lager, an den Türmen und auf der Gasse zum
// Strand – samt ihren Hindernissen. Bauten, Ruinen, Kräne und alles mit eigenem Licht bleiben stehen, mit ihren Hindernissen.
import type { Blocker } from '../world/islandGround';
import { boundsOf } from '../world/islands600/kit600';
import type { Prop600 } from '../world/islands600/props600';

const LOOSE = /^[kh]:(kiefer|tanne|laubbaum|totbaum|zypresse|kokospalme|dschungelbaum|busch|farn|frangipani|treibholz|brocken|fels|findling|baumstamm|kiste|fass|getreidesaecke|karren|holzzaun|netzgestell|ruderboot|zelt)(_|$)/;
const TREE = /^[kh]:(kiefer|tanne|laubbaum|totbaum|zypresse|kokospalme|dschungelbaum)(_|$)/;
export const givesWay = (k: string): boolean => LOOSE.test(k);

/** `near(x, z, q)`: liegt ein Stück mit Halbmesser q (Inselkoordinaten) im Freiraum des Postens? */
export function clearFor(props: readonly Prop600[], blockers: readonly Blocker[], ox: number, oz: number, near: (x: number, z: number, q: number) => boolean): { gone: Set<Prop600>; cut: Set<Blocker> } {
  const gone = new Set<Prop600>(), cut = new Set<Blocker>(), at: { x: number; z: number; r: number }[] = [];
  for (const p of props) {
    if (!givesWay(p.k)) continue;
    const b = boundsOf(p.k), s = Math.max(p.sx ?? p.s, p.sz ?? p.s), r = b.r * s, tree = TREE.test(p.k);
    // Bäume zählen mit dem Stamm (eine Krone darf über das Lager ragen), alles andere mit seinem Fußabdruck
    if (!near(p.x, p.z, tree ? 1 : Math.min(4, r * 0.8))) continue;
    gone.add(p); at.push({ x: p.x + ox, z: p.z + oz, r: tree ? 0.7 : r });
  }
  for (const q of blockers) for (const g of at) if (q.r <= Math.max(0.9, g.r * 1.05) && Math.hypot(q.x - g.x, q.z - g.z) <= Math.max(0.35, g.r * 0.85)) { cut.add(q); break; }
  return { gone, cut };
}
