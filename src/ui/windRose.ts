// Update 6.0 · Windrose am Steuer (rein, ohne DOM): Lage des Winds zum Schiff, Bogen der besten Segelstellung und die gezeichnete Rose.
// `windRel` = Windrichtung minus Kurs (Bogenmaß): 0 = der Wind weht genau in Fahrtrichtung (von achtern), π = genau von vorn.
import { clamp01, wrapAngle } from '../core/mathUtil';

/** Ab diesem Anteil des Winds (derselbe Anteil wie in `windSpeedK`: ½ + ½ · cos) stehen die Segel voll – das ist der leuchtende Bogen */
export const TRIM_FULL = 0.85;
/** halber Öffnungswinkel des Bogens (Bogenmaß) */
export const TRIM_ARC = Math.acos(2 * TRIM_FULL - 1);

export interface WindTrim {
  /** wie viel Wind das Tuch fängt: 1 = von achtern … 0 = genau von vorn */
  k: number;
  /** die Segel stehen im leuchtenden Bogen */
  best: boolean;
  /** Seemannswort für die Lage */
  name: string;
}

const COURSES: readonly [number, string][] = [[22, 'Vor dem Wind'], [68, 'Raumer Wind'], [112, 'Halber Wind'], [150, 'Am Wind'], [181, 'Gegen den Wind']];

export function windTrim(windRel: number): WindTrim {
  const a = Math.abs(wrapAngle(windRel));
  const k = clamp01(0.5 + 0.5 * Math.cos(a));
  const deg = (a * 180) / Math.PI;
  return { k, best: a <= TRIM_ARC + 1e-6, name: COURSES.find(([to]) => deg < to)![1] };
}

const P = (r: number, a: number): string => `${(32 + Math.sin(a) * r).toFixed(2)} ${(32 - Math.cos(a) * r).toFixed(2)}`;

/**
 * Die Rose: fester Ring mit dem Bogen der besten Segelstellung (oben = Fahrtrichtung), das eigene Schiff in der Mitte, ein drehender Kranz der
 * Himmelsrichtungen (`.nav-card-ring`) und der Windpfeil (`.nav-arrow`, zeigt, wohin der Wind weht).
 */
export function windRoseSvg(): string {
  const ticks = Array.from({ length: 24 }, (_, i) => { const a = (i * Math.PI) / 12; return `M${P(26.4, a)}L${P(i % 6 === 0 ? 22.6 : 24.8, a)}`; }).join('');
  const names = [['N', 0], ['O', 1], ['S', 2], ['W', 3]].map(([t, q]) => `<text x="32" y="16.4" transform="rotate(${(q as number) * 90} 32 32)"${t === 'N' ? ' class="n"' : ''}>${t}</text>`).join('');
  return `<svg class="nav-rose" viewBox="0 0 64 64" aria-hidden="true" focusable="false">`
    + '<circle class="r-bg" cx="32" cy="32" r="30.4"/><circle class="r-ring" cx="32" cy="32" r="29.6"/><circle class="r-in" cx="32" cy="32" r="27"/>'
    + `<path class="r-arc" d="M${P(28.3, -TRIM_ARC)}A28.3 28.3 0 0 1 ${P(28.3, TRIM_ARC)}"/>`
    + `<g class="nav-card-ring"><path class="r-ticks" d="${ticks}"/>${names}</g>`
    + '<path class="r-ship" d="M32 20.500c3.100 3.500 4.500 7.600 4.500 12.300 0 4-.700 7.600-1.700 10.200h-5.600c-1-2.600-1.700-6.200-1.700-10.200 0-4.700 1.400-8.800 4.500-12.300Z"/><path class="r-yard" d="M25.500 30.500h13M26.800 37h10.400"/>'
    + '<g class="nav-arrow"><path d="M32 2.800 37.200 12.500 33.500 11.300V19h-3V11.300L26.800 12.500Z"/><path class="tail" d="M32 61.500v-9M29.300 60.600l2.700-3 2.700 3M29.300 56.800l2.700-3 2.700 3"/></g></svg>';
}
