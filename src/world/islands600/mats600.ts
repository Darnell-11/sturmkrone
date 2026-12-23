// Inseln 6.0 – Oberflächen des Geländes je Landschaft. Dieselben Merkmale wie Ankerglück (Sand mit Hangfels und Eckpunktfarben, Tropenboden mit weichem
// Rand in Sand): gleiche Programm-Schlüssel, kein neues Programm. Nur Farbwerte unterscheiden die Landschaften.
import { Color, DataTexture, NoColorSpace, RepeatWrapping, Texture, Vector3, type Material } from 'three';
import type { IslandStyle } from '../../data/regions';
import { harborMaterial, toon } from '../../render/toon';
import { markShared } from '../../render/dispose';
import { forgeSet, rockForgeKind } from '../../graphics/pbrMaterialForge';
import { rockOf, type Rock600 } from './plan600';

interface Pal { sand: number; rock: number; /** Verschiebung des Wiesengrüns gegen den Sandton (Faktoren) */ green: [number, number, number]; puddles: number; /** Himmelslicht auf dem Grund: dunkler Basalt spiegelt sonst wie nasser Lack */ env?: number }

const PAL: Record<IslandStyle, Pal> = {
  tropisch: { sand: 0xf0dfb8, rock: 0xc9bfa8, green: [0.86, 1.04, 0.8], puddles: 0.75 },
  atoll: { sand: 0xf8efda, rock: 0xdccdb4, green: [0.76, 1.02, 0.7], puddles: 0.75 },
  festland: { sand: 0xe6d6ae, rock: 0xbfb9a6, green: [0.88, 1.04, 0.8], puddles: 0.75 },
  weinland: { sand: 0xe8cf9b, rock: 0xd2a57c, green: [1.06, 0.98, 0.86], puddles: 0.7 },
  kreide: { sand: 0xe9e2cf, rock: 0xf4efe0, green: [0.82, 1.02, 0.7], puddles: 0.7 },
  nord: { sand: 0xcfc7b2, rock: 0xa6abae, green: [0.84, 1.0, 0.84], puddles: 0.75 },
  nebel: { sand: 0xbdb498, rock: 0x989d9a, green: [0.9, 1.0, 0.86], puddles: 0.8 },
  klippe: { sand: 0xa8a296, rock: 0xa8a69e, green: [0.96, 1.1, 0.84], puddles: 0.55, env: 0.42 },
  sturm: { sand: 0xa39c8a, rock: 0x7d8186, green: [0.9, 1.04, 0.86], puddles: 0.8 },
  glut: { sand: 0x6f6057, rock: 0x6a5e57, green: [1.12, 1.02, 0.95], puddles: 0.2, env: 0.3 },
  schlund: { sand: 0xc4bcc6, rock: 0x77708a, green: [0.72, 0.92, 0.82], puddles: 0.6, env: 0.42 },
};

/**
 * Hangfels aus Aufnahmen echter Wände (`tools/islands600/hangfels.mjs`: R Helligkeit, G und A Gefälle, B Tiefe der Klüfte) statt der gerechneten Risslinien. Die Texturen kommen mit
 * dem Insel-Kit; bis dahin zeigt derselbe Uniform-Platz den Startsatz. Nur Uniform-Werte: gleiches Programm.
 */
const ROCK: Record<Rock600, { tex: { value: Texture | null }; p: { value: Vector3 } }> = {
  // x = Kacheln je Meter, y = Relief (m), z = 1 − cos der Neigung, ab der Fels durchbricht (32°)
  kalk: { tex: { value: null }, p: { value: new Vector3(1 / 8.1, 0.34, 0.14) } },
  basalt: { tex: { value: null }, p: { value: new Vector3(1 / 7.6, 0.32, 0.13) } },
};
/** Nahkacheln aus Aufnahmen (`tools/islands600/nahboden.mjs`): Halme bzw. Krume und Steinchen, dazu Fels mit Rissen und Korn. Bis sie da sind, steht der Platz auf „neutral“ */
const neutral = (() => { const t = new DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1); t.needsUpdate = true; return markShared(t); })();
export const NEAR = { wiese: { value: neutral as Texture | null }, erde: { value: neutral as Texture | null }, stroh: { value: neutral as Texture | null }, putz: { value: neutral as Texture | null } };
/** Stärke der Nahkachel je Fläche */
const NEAR_K = { wiese: 0.85, erde: 0.9 };
let loading: Promise<Texture[]> | null = null;
/** Fels- und Bodentexturen laden (einmal, geteilt, mit dem Insel-Kit) */
export function loadRocks(base: string): Promise<Texture[]> {
  const load = async (file: string, slot: { value: Texture | null }): Promise<Texture> => {
    // Deckkraft-Kanal = Gefälle: ohne Vormultiplizieren und ohne Farbumrechnung entpacken
    const bmp = await createImageBitmap(await (await fetch(base + file)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new Texture(bmp as unknown as HTMLImageElement);
    t.colorSpace = NoColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; t.flipY = false; t.premultiplyAlpha = false; t.needsUpdate = true;
    slot.value = markShared(t);
    return t;
  };
  return (loading ??= Promise.all([load('hang_kalk.webp', ROCK.kalk.tex), load('hang_basalt.webp', ROCK.basalt.tex), load('nah_wiese.avif', NEAR.wiese), load('nah_erde.avif', NEAR.erde), load('nah_stroh.avif', NEAR.stroh), load('nah_putz.avif', NEAR.putz)]));
}
/** Geländematerial mit dem Fels der Insel (Uniform-Austausch am eigenen Klon) */
function withRock<T extends Material>(m: T, k: Rock600): T {
  const base = m.onBeforeCompile, R = ROCK[k];
  m.onBeforeCompile = (sh, r) => {
    base.call(m, sh, r);
    R.tex.value ??= forgeSet(k === 'basalt' ? 'fels_basalt' : 'fels_kalk').orm;
    sh.uniforms.uSkRock = R.tex; sh.uniforms.uSkSlopeP = R.p;
  };
  return m;
}

/** Rückstreuung vom besonnten Boden auf Schattenhänge (toon.ts, `grime` < 0): Gegenlicht-Hänge bleiben grün und grau statt blauschwarz */
const BOUNCE = -0.6;

/** Grundfarbe der Wiese (linear), wie sie der Boden-Shader bekommt: der Grasteppich färbt seine Halme danach */
export function meadowBase(style: IslandStyle): Color {
  const p = PAL[style] ?? PAL.tropisch, sand = new Color(p.sand);
  return new Color((sand.r / EDGE[0]) * p.green[0], (sand.g / EDGE[1]) * p.green[1], (sand.b / EDGE[2]) * p.green[2]);
}

/** Gesteinston der Landschaft (linear) für die Steinstreu */
export const rockTone = (style: IslandStyle): Color => new Color((PAL[style] ?? PAL.tropisch).rock);

export interface TerrainMats { ground: Material; grass: Material; sand: Color; rock: Color }
const cache = new Map<IslandStyle, TerrainMats>();

/** Rand-Faktoren des Tropenbodens (toon.ts, `skTs`): am Rand der Wiesendecke gilt Grundfarbe × (5,1 / 2,68 / 4,9) – daraus folgt das Grün aus dem Sand */
const EDGE = [5.1, 2.68, 4.9] as const;

export function terrainMats(style: IslandStyle): TerrainMats {
  const hit = cache.get(style);
  if (hit) return hit;
  const p = PAL[style] ?? PAL.tropisch, sand = new Color(p.sand), rock = new Color(p.rock);
  const g = meadowBase(style);
  const k = rockOf(style);
  const ground = withRock(harborMaterial(toon({ color: p.sand, detail: 'sand', slopeRock: rockForgeKind(style), slopeColor: p.rock, forge: 'sand', rim: 0.1, puddles: p.puddles, vertexColors: true }), { env: p.env ?? 0.48, grime: BOUNCE, near: { tex: NEAR.erde, k: NEAR_K.erde } }), k);
  const grass = withRock(harborMaterial(toon({ color: g.getHex(), detail: 'grass', slopeRock: rockForgeKind(style), slopeColor: p.rock, forge: 'boden', rim: 0.35, puddles: 0.45 }), { env: 0.48, ground: -2, grime: BOUNCE, near: { tex: NEAR.wiese, k: NEAR_K.wiese } }), k);
  grass.polygonOffset = true; grass.polygonOffsetFactor = 0; grass.polygonOffsetUnits = -4;
  const m: TerrainMats = { ground: markShared(ground), grass: markShared(grass), sand, rock };
  cache.set(style, m);
  return m;
}
