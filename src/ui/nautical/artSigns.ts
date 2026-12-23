// Update 6.0 · Eigene Zeichen für jede Kraft (24 × 24, einfarbig über `currentColor`, zweiter Ton über Deckkraft; rein, ohne DOM).
// Jede Form eines Kampfstils und jede der vier Geistes-Kräfte hat ihr eigenes Bild: in einer Leiste kommt keines zweimal vor (Prüfung in
// `tests/ui600.test.ts`). Taktische Muster (Vorstoß, Heber, Konter, Rundumschlag, Welle) sehen in allen Stilen gleich aus, damit man sie nach
// dem Klassenwechsel wiedererkennt; alles andere ist je Form gezeichnet. Aufruf: `artSign(skill.id, skill.icon)`.
import type { ActionStyleId } from '../../data/actionKit';
import { GLYPHS } from './parts';
import { sign, signBody } from './signs';

const p = (d: string) => `<path d="${d}"/>`;
const l = (d: string, w = 1.8, o = 1) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${o < 1 ? ` opacity="${o}"` : ''}/>`;
const k = (d: string, w = 1.2) => `<path d="${d}" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const c = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const ci = (x: number, y: number, r: number, w = 1.8, o = 1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="currentColor" stroke-width="${w}"${o < 1 ? ` opacity="${o}"` : ''}/>`;
const el = (x: number, y: number, rx: number, ry: number, w = 1.8, o = 1, rot = 0) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="none" stroke="currentColor" stroke-width="${w}"${o < 1 ? ` opacity="${o}"` : ''}${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ''}/>`;
const a = (o: number, s: string) => `<g opacity="${o}">${s}</g>`;
const r = (deg: number, s: string, x = 12, y = 12) => `<g transform="rotate(${deg} ${x} ${y})">${s}</g>`;
const t = (x: number, y: number, s: number, i: string) => `<g transform="translate(${x} ${y}) scale(${s})">${i}</g>`;
const flip = (s: string) => `<g transform="matrix(-1 0 0 1 24 0)">${s}</g>`;
const turn = (n: number, s: string, off = 0) => Array.from({ length: n }, (_, i) => r(off + (360 / n) * i, s)).join('');

// Grundformen: Klinge (Spitze oben), Hieb-Bogen, Sichel, Bogenstück einer Drehung, Mond, vierzackiger Funke, Tropfen
const BLADE = p('M12 .8 13.700 4.600V14.800h3.100v1.900h-3.700v5.800h-2.200v-5.800H7.200v-1.900h3.100V4.600Z');
const SLASH = p('M2.300 2.800C9.500 5.500 18 13.500 21.700 21.700 13.500 17.800 5.500 10.500 2.300 2.800Z');
const SICKLE = p('M7.500 2c9 3 9 17 0 20 5-5.500 5-14.500 0-20Z');
const SWEEP = p('M12 1.300c6.200 0 10.700 4.500 10.700 10.700C20.700 7.600 17 5.300 12 5.200Z');
const MOON = p('M15.500 2A10.300 10.300 0 1 0 22 16.500 9 9 0 0 1 15.500 2Z');
const SPARK = p('M12 0c.900 5.400 2.600 7.100 8 8-5.400.900-7.100 2.600-8 8-.900-5.400-2.600-7.100-8-8 5.400-.900 7.100-2.600 8-8Z');
const DROP = p('M12 1.500c3 4 4.500 6.100 4.500 8.200a4.500 4.500 0 0 1-9 0c0-2.100 1.500-4.200 4.500-8.200Z');
const BOLT = signBody('blitz'), FIST = signBody('faust'), CLOUD = signBody('wolke'), SUN = signBody('sonne'), HEART = signBody('herz'), WINGS = signBody('schwinge'), BOOT = signBody('stiefel');
const FLAME = GLYPHS.flame, CROWN = GLYPHS.crown;

const ART = {
  // ---------- taktische Muster (alle Stile) ----------
  vorstoss: p('M9.500 3.500 22.500 12 9.500 20.500 13.700 12Z') + a(0.6, p('M3.500 6.500 12 12l-8.500 5.500L6.300 12Z')) + l('M1 9.300h2.200M1 14.700h2.200', 1.4, 0.45),
  heber: p('M12 1 19 9.300h-4.300V17H9.300V9.300H5Z') + a(0.6, p('M2.500 20c6.300-2.600 12.700-2.600 19 0-5 3-14 3-19 0Z')) + c(4.500, 14.500, 1.300) + c(19.500, 14, 1.300) + c(3, 9.500, 0.9),
  spiegel: p('M15 1.500c3.700 3 5.500 6.500 5.500 10.500s-1.800 7.500-5.500 10.500c1.600-7 1.600-14 0-21Z') + l('M1.800 5 12.300 12 6.500 16.300', 2) + p('M1.500 20 4.200 13.700l4.200 5.300Z') + l('M22.700 6.500v11', 1.1, 0.5),
  rundum: r(0, p('M12 1.700A10.300 10.300 0 0 1 22.300 12h1.400l-3.300 4.600L17.100 12h1.700A6.800 6.800 0 0 0 12 5.200Z')) + r(180, p('M12 1.700A10.300 10.300 0 0 1 22.300 12h1.400l-3.300 4.600L17.100 12h1.700A6.800 6.800 0 0 0 12 5.200Z')) + c(12, 12, 2.700),
  welle: l('M1.500 7.500q2.600-4.700 5.250 0t5.250 0 5.250 0 5.250 0', 2.300) + l('M1.500 13.500q2.600-4.700 5.250 0t5.250 0 5.250 0 5.250 0', 2.300, 0.7) + l('M1.500 19.500q2.600-4.700 5.250 0t5.250 0 5.250 0 5.250 0', 2.300, 0.42),
  // ---------- Klingen ----------
  kreuzschnitt: p('M1.500 4.500C10 1.500 20.500 8 22.500 21.500 18 13.500 11 7 1.500 4.500Z') + flip(p('M1.500 4.500C10 1.500 20.500 8 22.500 21.500 18 13.500 11 7 1.500 4.500Z')) + a(0.6, r(90, t(13, 5.800, 0.560, SICKLE))) + a(0.35, r(90, t(17, 7.600, 0.400, SICKLE))),
  finte: a(0.28, t(-4.500, 2, 0.86, r(38, BLADE))) + a(0.55, t(-1, 2, 0.86, r(38, BLADE))) + t(3, 2, 0.86, r(38, BLADE)),
  klingenkreis: turn(3, SWEEP) + c(12, 12, 2.400),
  klingenrad: a(0.55, turn(2, SWEEP, 100)) + t(2.200, 2.200, 0.820, r(45, BLADE)),
  stich: t(3, 0, 1, r(90, t(2, 0, 0.850, BLADE))) + l('M1 6.500h7M2.500 17.500h6', 1.500, 0.5),
  halbmonde: a(0.4, t(-3, 7, 0.420, SICKLE)) + a(0.7, t(1, 4.300, 0.640, SICKLE)) + t(6.500, 1, 0.920, SICKLE),
  trichter: l('M2.500 4.500c5 2.300 14 2.300 19 0', 2.500) + l('M4.800 9c4 1.900 10.700 1.900 14.200-.300', 2.400, 0.85) + l('M8 13.300c3 1.300 7 1.200 9.300-.300', 2.300, 0.75) + l('M10.300 17.400c1.700.7 3.700.6 5-.300', 2.200, 0.65) + l('M12.700 21.200l1.300-.300', 2.200, 0.6),
  parade: a(0.5, p('M2.500 5 10 2l7.500 3v5.500c0 5.300-3 9-7.500 11.300C5.500 19.500 2.500 15.800 2.500 10.500Z')) + t(4, 3.500, 0.820, r(45, BLADE)) + t(-0.500, 1, 0.360, SPARK),
  fuenfhieb: [0, 1, 2, 3, 4].map((i) => a([0.45, 0.7, 1, 0.7, 0.45][i], t(-1.500 + i * 3.800, 7.500 - i * 1.900, 0.520, SLASH))).join(''),
  flutriss: p('M1 15.500C4.500 14.500 5 5.500 12 4.300L7.700 19.800C4 20 1.800 18.300 1 15.500Z') + p('M15 4.200c4.700.5 8 3.700 8 7.800-2-1.900-4.500-2.300-6.300-1 2.400.9 3.900 3 3.900 6 0 1.200-.3 2-.8 2.800h-9.100Z'),
  klingentanz: turn(6, p('M12 .800 13.900 5l-.9 5.500h-2L10.100 5Z')) + a(0.55, turn(6, p('M12 3.500 12.900 6.500 12 9.500 11.100 6.500Z'), 30)) + c(12, 12, 1.700),
  grossklinge: t(3, 0, 0.750, r(180, BLADE)) + a(0.6, p('M1 22.500 6.500 12l3 10.500ZM23 22.500 17.500 12l-3 10.500Z')),
  tausendschnitt: [-3, -2, -1, 0, 1, 2, 3].map((i) => a(i % 2 ? 0.6 : 1, r(i * 13, p('M1.800 22.200 20.500 2.300 3.200 23Z'), 2.500, 21.500))).join(''),
  iai: p('M4.500 13.300C11 13.300 17.500 11.500 23 7.500c-4.500 7-11 9.300-18.500 8.500Z') + p('M3.300 11.300h1.900v7H3.300ZM.500 13.500h2.300v2.600H.500Z') + l('M2 6.500h14M7 3h11', 1.300, 0.5) + t(15, -0.500, 0.460, SPARK),
  scheidenblitz: t(-2.500, 1.500, 0.920, r(40, BLADE)) + t(11.500, 9, 0.620, BOLT),
  mondspiegel: t(4, -1, 0.620, MOON) + l('M2.500 15.800h19M5.500 19h13M9 22.200h6', 1.700, 0.65),
  mondphasen: t(4.600, 3.800, 0.680, MOON) + a(0.65, t(-0.500, 13.500, 0.400, MOON) + t(15.500, 0, 0.380, MOON)) + a(0.45, t(0.500, 0.500, 0.300, MOON) + t(17, 16, 0.300, MOON)),
  stillwasser: t(2.200, -1, 0.820, DROP) + el(12, 17.800, 5, 1.900, 1.700) + el(12, 17.800, 10, 4.200, 1.500, 0.55),
  // ---------- Doppelklingen ----------
  schwalbe: p('M1.500 3.500c5.500 0 9 2.200 11 6 2.300-4 6-5.500 10-4-3 1.200-4.500 3.300-5.500 6-1 3-3 4.800-6 5.200l-.8 5.800-2-4.800L3.500 21 6.500 16c1.500-1.500 2-3.500 1-5.800-1.100-2.900-3.200-5-6-6.700Z'),
  schlange: l('M4 21.500c8.500 0 13-1.300 13-4.600S6 13.800 6 9.300C6 6 9 4.300 13 4.300', 3.200) + p('M12.500 1.300 20 2.200l3 2.800-3 2.500-7.500-.400Z') + k('M18.200 4.200h.1', 1.600),
  dorn: t(-1.500, -1, 0.940, r(135, BLADE)) + t(1, 12, 0.460, DROP) + a(0.6, t(8, 15.500, 0.320, DROP)),
  falke: p('M23 1.500C15 2 10.500 4.700 8.500 9L1.500 8l4.300 4.700L1 22.500 11 17.800l4.800 4.200-1-6.800C19 13 21.500 8.500 23 1.500Z') + k('M20 4.500 11 13', 1.100),
  // ---------- Berg, Erde, Faust ----------
  berghieb: p('M.800 21.500 8 6.500l3 5-1.800 3.800 2.600 6.200ZM14.300 21.500l-2.400-6.300 2.700-5.400L16 8l7.200 13.500Z') + p('M12.500 .5 14 5.500l-1.500 3.700L11 5.500Z'),
  bollwerk: p('M4.500 1.800h15V14c0 3.500-3 6.300-7.500 8.500-4.500-2.200-7.500-5-7.500-8.500Z') + k('M12 4v15.500M7 9.500h10', 1.500) + k('M7.300 5h.1M16.600 5h.1M7.300 14h.1M16.600 14h.1', 1.900),
  ruestung: signBody('brust'),
  beben: l('M1 14h4.300L8 8l3.700 13L15.300 3l2.900 11H23', 2.300),
  weltbeben: ci(12, 12, 10, 1.900, 0.6) + ci(12, 12, 5.800, 1.500, 0.45) + l('M14 .8 10.500 7.500l4 3.300-5 3.200 3.300 3.500L10.500 23', 2.300),
  kettenbruch: r(-45, l('M8.500 8.500H5a3.500 3.500 0 0 0 0 7h3.500', 2.700) + l('M15.500 8.500H19a3.500 3.500 0 0 1 0 7h-3.500', 2.700)) + l('M9 5 8 2M5 9 2 8M15 19l1 3M19 15l3 1', 1.600, 0.65),
  einschlag: t(4.500, -1.500, 0.780, BOLT) + a(0.65, p('M1 22.500c2-3.500 5.500-5 11-5s9 1.500 11 5Z')) + l('M4 12.500l1.800 2.200M20 12.500l-1.800 2.200', 1.700),
  hammer: GLYPHS.hammer,
  druckstoss: t(-1.500, 20.500, 0.700, r(-90, FIST, 0, 0)) + l('M16 6.500c2.700 3.300 2.700 7.700 0 11', 2) + l('M19.700 3.500c4 5 4 12 0 17', 1.900, 0.55),
  blitztritt: t(-1.500, 5.500, 0.760, BOOT) + t(11, -0.500, 0.620, BOLT),
  windmuehle: turn(4, p('M12 12C10 7 12 2 18.500 1.300 18.800 7 16.500 10.500 12 12Z')) + k('M12 12h.1', 2.600),
  fausthagel: t(5.500, -0.500, 0.560, FIST) + a(0.7, t(-1, 9.500, 0.560, FIST)) + t(11.500, 11, 0.560, FIST) + l('M2 2.500v4M21.500 2v5', 1.500, 0.5),
  kugelblitz: ci(12, 12, 9.700, 1.700) + t(3.900, 3.700, 0.680, BOLT) + a(0.6, turn(6, p('M12 0 12.900 2.500h-1.800Z'), 30)),
  riesenfaust: a(0.55, t(1.500, -2.500, 0.880, CLOUD)) + r(180, t(4.500, 1.500, 0.640, FIST)),
  kanonenstoss: a(0.5, p('M6 12 23 3v18Z')) + p('M1 10.300h12l10-2v7.400l-10-2H1Z') + c(4.300, 12, 3.300),
  felsfaecher: [-42, 0, 42].map((d) => r(d, p('M12 1 15.700 7 14 15.500h-4L8.300 7Z'), 12, 21)).join('') + l('M8 21.800h8', 1.800, 0.6),
  fessel: p('M1.500 21.500 3.500 8l3.200 1.700L8 21.500ZM9 22 10.300 2.500l3.700 1.700L15 22ZM16 21.500 17.300 9.700l3.200-2L22.500 21.500Z') + k('M1 15.500c7 3 15 3 22 0', 1.900),
  spalte: p('M1 10h8.500L7 14l3.500 3-2 5.500H1ZM14.500 10H23v12.500H13l2.300-5.300-3.800-3.300Z') + a(0.75, t(6.800, -1, 0.430, FLAME)),
  // ---------- Faji ----------
  funkenfaecher: [-40, -20, 0, 20, 40].map((d, i) => a(i % 2 ? 0.7 : 1, r(d, t(6.500, i % 2 ? 4.500 : 0, 0.460, SPARK), 12, 21))).join('') + c(12, 21.300, 1.900),
  bannkreis: ci(12, 12, 10.400, 1.700) + ci(12, 12, 6.300, 1.300, 0.6) + turn(8, l('M12 3v1.300', 1.500, 0.8)) + turn(4, c(12, 5.700, 1.250), 45) + t(5.800, 7, 0.520, `<g transform="scale(1.200)">${SPARK}</g>`),
  feder: p('M22 1.500C12 1.500 5.800 7.500 5.300 15L2 21.300l1.700 1L6.900 17.500C14.500 17.500 21 12 22 1.500Z') + k('M6.500 16.500C10 11.500 14 7.500 19 4.500M11 11.200l-.5-3.500M14 8.500l3.200.5', 1.100),
  lanze: p('M22.800 1.200 20 10l-3.100-2.100L4.700 20.100l1 1-1.300 1.300-2.800-2.800 1.300-1.300 1 1L16.100 7.100 14 4Z') + a(0.55, l('M3 11.500 9 5.500M12.500 21 18.500 15', 1.700)),
  entfesselung: turn(8, p('M12 0 13.500 7.500h-3Z')) + a(0.55, turn(8, p('M12 3.500 12.800 8h-1.600Z'), 22.500)) + c(12, 12, 3.300),
  griff: turn(4, p('M12 9 8.200 3.700h2.300V.700h3v3h2.300Z')) + c(12, 12, 2.300) + a(0.5, turn(4, c(12, 4.500, 1.200), 45)),
  schwarzloch: ci(12, 12, 4.800, 2.700) + el(12, 12, 11, 3.300, 1.800, 0.75, -22),
  sturz: l('M4.500 2.500 12 8l7.500-5.500M4.500 9.300 12 14.800l7.500-5.500', 2.700) + p('M2 18.700h20v3H2Z'),
  spirale: l('M12.300 12.500c1.200-1.600 3.700-.2 3 2.300-.9 3-5.500 3.500-7.600.7C4.900 11.700 7.500 6 13 5.700c5.700-.3 9 4.600 8.300 9.500', 2.500) + c(4, 5, 1.300) + c(19.700, 20, 1.300) + c(4.700, 20.300, 0.9),
  schwerelos: p('M3.500 13.500l4.200-1.700 2.500 3.300-2.800 3.700-4.200-1.500ZM13 7.700l4.300-2.500L21.500 8l-1.200 5-5 .7ZM6.500 3.300 9.700 1.500 12 4l-1.200 3-3.500.2Z') + l('M6 23v-2M12.500 23v-4.500M18 23v-6.500', 1.700, 0.55),
  riss: p('M14 .8 9.700 8.300l2.800 2.700L8.500 15.300l2.300 7.900 6-9.400-2.900-2.900 3.800-4.800Z') + l('M4.700 4.500c-3 4.700-3 10.300 0 15M20 4.500c2.700 4.700 2.700 10.300 0 15', 1.700, 0.5),
  // ---------- Feuer, Eis, Wasser, Wind, Blitz ----------
  flammenfaecher: a(0.7, r(-38, t(6.200, 1, 0.490, FLAME), 12, 21) + r(38, t(6.200, 1, 0.490, FLAME), 12, 21)) + t(4.800, 0, 0.600, FLAME) + l('M7.500 21.500h9', 1.900, 0.6),
  phoenix: p('M12 9C11 4.700 7 1.800 1.500 1.700 1.500 7 3.500 10.700 7.700 12.300c-2 .9-3.700.8-5.700.3 2 3.200 4.700 4.300 7.800 4L7.500 23l4.500-3.500 4.500 3.500-2.300-6.400c3.100.3 5.800-.8 7.800-4-2 .5-3.700.6-5.700-.3 4.200-1.600 6.200-5.300 6.200-10.600C17 1.800 13 4.700 12 9Z') + c(12, 5, 1.700),
  flammensaeule: p('M8.500 21c-2-3.800.7-6-.5-9.700C6.700 7.500 10 5.300 9.700.800c4.300 2 6 5.500 5 9 1.300-.5 1.800-1.500 1.900-2.800 2.500 4.300 1 8.700-.9 14Z') + el(12, 21, 8.500, 1.900, 1.600, 0.55),
  feuerrad: turn(6, p('M11.500 .500c3.700 1.300 5 4 3.500 6.700-.6-1.400-1.700-1.900-3.300-1.700 1.200-1.500 1.200-3.300-.2-5Z')) + ci(12, 12, 4.300, 2.300),
  flammenherz: t(2, 6.200, 0.830, HEART) + t(7.200, -1, 0.400, FLAME) + `<g fill="#000" fill-opacity=".45">${t(8.300, 10.500, 0.310, FLAME)}</g>`,
  eislanzen: r(40, a(0.65, t(-6, 4, 0.850, p('M12 0 14.300 7.500 12 22 9.700 7.500Z')) + t(9.500, 4, 0.850, p('M12 0 14.300 7.500 12 22 9.700 7.500Z'))) + p('M12 0 14.500 7.500 12 23.500 9.500 7.500Z')),
  kristall: p('M12 .800 16 7v15.500H8V7ZM6.700 10v12.500H2.300V13ZM17.300 9l4.400 4.300v9.200h-4.400Z') + k('M12 1.500V22M8 7.500h8', 1.100),
  hagel: t(1.500, -2, 0.880, CLOUD) + c(6, 18.300, 1.700) + c(12, 20.500, 2) + c(18, 18, 1.700) + a(0.5, c(9, 22.500, 0.9) + c(16, 22.700, 0.9)),
  eispfad: p('M.800 21.500 3 14.500l2.300 7ZM6 21.500 9.300 9.500l3.400 12ZM13.500 21.500 18 2l4.800 19.500Z') + k('M18 5v15', 1.100),
  flutwand: p('M2 22.500V9.500c0-4.200 2.300-7 5.300-7 2 0 3.200 1.300 3.300 3 1-2 2.500-3 4.300-3 2 0 3.200 1.300 3.300 3.200 1-.8 2.300-1.200 3.800-1.200v18Z') + k('M6 9v10M10.500 10.500v10M15 9v10M19 11v8', 1.300),
  geysir: p('M9.700 22.500 10.800 9h2.400l1.100 13.500Z') + l('M12 9.500C11 4.300 7 3.700 4.300 7.300M12 9.500c1-5.200 5-5.800 7.700-2.200M12 8V1.800', 2.200) + c(3.500, 11.500, 1.200) + c(20.500, 11.500, 1.200) + a(0.55, p('M3 22.500c1.500-2 3.500-3 5.500-3v3ZM21 22.500c-1.500-2-3.500-3-5.500-3v3Z')),
  strudel: signBody('wirbel'),
  grosswelle: signBody('welle'),
  gegenstrom: signBody('kreislauf'),
  schallring: el(4.500, 12, 2.700, 10, 1.700, 0.45) + el(9.500, 12, 2.100, 7, 1.700, 0.7) + el(14, 12, 1.500, 4.300, 1.700) + p('M15.500 8.300 23.500 12l-8 3.700Z'),
  blitz: BOLT,
  kettenblitz: l('M3.500 18.500 8.300 12.300 6.300 10.700 10 5.500 13.300 10.300 11.700 12.300 15 17.500 18.700 11.500 17.300 9.800 21 4.500', 1.800) + c(3.300, 19, 2.200) + c(10, 5, 2.200) + c(15, 18, 2.200) + c(20.800, 4.300, 2.200),
  gewitter: signBody('gewitter'),
  erdung: t(4.500, -1.800, 0.700, BOLT) + l('M3.500 16.500h17M7 19.500h10M10.300 22.500h3.400', 1.900),
  frost: signBody('frost'),
  // ---------- Sonne, Mond, Licht ----------
  handsonne: t(3.700, 9.700, 0.640, signBody('handschuh')) + t(6.200, -1, 0.480, SUN),
  strahlen: signBody('strahlen'),
  mittagsglut: t(3.600, -1.500, 0.700, SUN) + l('M2 18.300q2.500-3 5 0t5 0 5 0 5 0M4.500 22.300q2.500-3 5 0t5 0 5 0', 1.800, 0.65),
  aufgang: p('M4.800 16a7.200 7.200 0 0 1 14.400 0Z') + l('M12 2.500v3M4.500 5.500l2 2.200M19.500 5.500l-2 2.200M1.300 12l2.500.8M22.700 12l-2.500.8', 1.900) + l('M1.500 18.700h21M5.500 22h13', 1.700, 0.65),
  lichtsaeule: a(0.45, p('M8 .500h8l2.500 19.500h-13Z')) + p('M10.700 .500h2.600l1.200 19.500h-5Z') + el(12, 20, 9.500, 2.500, 1.600, 0.75),
  sonne: SUN,
  mond: signBody('mond'),
  neumond: ci(12, 12, 8, 2.300) + `<circle cx="12" cy="12" r="6.800" fill="#000" fill-opacity=".5"/>` + a(0.6, turn(8, p('M12 .300 12.900 3h-1.800Z'))) + t(13, -0.500, 0.480, SPARK),
  vollmond: c(12, 12, 10) + '<g fill="#000" fill-opacity=".32"><circle cx="8.500" cy="8.500" r="2.600"/><circle cx="15.500" cy="10.500" r="1.600"/><circle cx="13" cy="16.300" r="2.900"/><circle cx="7" cy="14.500" r="1.200"/></g>',
  heilherz: HEART + '<path d="M10.500 6.500h3v3.400h3.400v3h-3.400v3.400h-3v-3.400H7.100v-3h3.400Z" fill="#000" fill-opacity=".62"/>',
  waage: GLYPHS.scales,
  gebet: signBody('wappenkreuz'),
  engel: a(0.7, t(0, 1, 1, WINGS)) + t(3.700, 1, 0.690, signBody('schwertkreuz')),
  // ---------- die vier Geistes-Kräfte ----------
  wille: a(0.5, t(-1.200, -1.500, 1.100, FLAME)) + c(12, 12.700, 2.600) + p('M6.700 22.500c0-4 2-6.300 5.300-6.300s5.300 2.300 5.300 6.300Z'),
  leben: signBody('bluete'),
  erwacht: p('M1 12.500C4.500 7.700 8 5.700 12 5.700s7.500 2 11 6.800c-3.500 4.800-7 6.800-11 6.800S4.500 17.300 1 12.500Z') + '<circle cx="12" cy="12.500" r="5" fill="#000" fill-opacity=".72"/>' + t(7.200, 7.300, 0.410, BOLT) + l('M12 .800v2.500M5.500 2l1.200 2.300M18.500 2l-1.200 2.300M12 21.700v1.700', 1.600, 0.7),
  koenig: t(2.900, -1.300, 0.760, CROWN) + l('M4.500 16.200 12 19l7.500-2.800', 2.200, 0.85) + l('M7.500 20.700 12 22.500l4.500-1.800', 2, 0.55),
} as const;
export type ArtSignId = keyof typeof ART;

/** Formen 1 … 10 je Stil (Reihenfolge = Platz in der Leiste) */
export const ART_KITS: Readonly<Record<ActionStyleId, readonly ArtSignId[]>> = {
  zweihaender: ['berghieb', 'klingenrad', 'ruestung', 'grossklinge', 'vorstoss', 'heber', 'bollwerk', 'beben', 'kettenbruch', 'einschlag'],
  saebel: ['kreuzschnitt', 'finte', 'klingenkreis', 'stich', 'halbmonde', 'trichter', 'parade', 'fuenfhieb', 'flutriss', 'klingentanz'],
  doppel: ['klingenkreis', 'schwalbe', 'finte', 'tausendschnitt', 'vorstoss', 'schlange', 'spiegel', 'klingentanz', 'dorn', 'falke'],
  langklinge: ['iai', 'mondspiegel', 'kreuzschnitt', 'mondphasen', 'vorstoss', 'heber', 'stillwasser', 'klingenkreis', 'halbmonde', 'scheidenblitz'],
  sturmfaust: ['druckstoss', 'blitztritt', 'windmuehle', 'vorstoss', 'einschlag', 'strudel', 'fausthagel', 'kugelblitz', 'riesenfaust', 'kanonenstoss'],
  erdspalter: ['druckstoss', 'felsfaecher', 'bollwerk', 'vorstoss', 'hammer', 'fessel', 'beben', 'spalte', 'riesenfaust', 'weltbeben'],
  effekt: ['funkenfaecher', 'bannkreis', 'feder', 'lanze', 'vorstoss', 'heber', 'spiegel', 'rundum', 'welle', 'entfesselung'],
  schwarzloch: ['griff', 'schwarzloch', 'sturz', 'spirale', 'vorstoss', 'schwerelos', 'spiegel', 'rundum', 'riss', 'entfesselung'],
  feuer: ['flammenfaecher', 'trichter', 'welle', 'phoenix', 'vorstoss', 'flammensaeule', 'spiegel', 'feuerrad', 'spalte', 'flammenherz'],
  eis: ['welle', 'eislanzen', 'kristall', 'fessel', 'vorstoss', 'heber', 'spiegel', 'hagel', 'eispfad', 'frost'],
  wasser: ['spiegel', 'strudel', 'kanonenstoss', 'flutwand', 'vorstoss', 'geysir', 'gegenstrom', 'trichter', 'flutriss', 'grosswelle'],
  wind: ['halbmonde', 'trichter', 'schallring', 'klingenkreis', 'vorstoss', 'heber', 'spiegel', 'strudel', 'welle', 'spirale'],
  blitz: ['blitz', 'blitztritt', 'kettenblitz', 'gewitter', 'vorstoss', 'heber', 'erdung', 'rundum', 'kugelblitz', 'einschlag'],
  sonne: ['handsonne', 'strahlen', 'mittagsglut', 'aufgang', 'vorstoss', 'lichtsaeule', 'spiegel', 'rundum', 'kanonenstoss', 'sonne'],
  mond: ['mond', 'halbmonde', 'klingenkreis', 'neumond', 'vorstoss', 'heber', 'mondspiegel', 'rundum', 'mondphasen', 'vollmond'],
  priester: ['heilherz', 'kanonenstoss', 'waage', 'bannkreis', 'vorstoss', 'heber', 'gebet', 'rundum', 'lanze', 'engel'],
};

/** Zeichen einer Kraft: `id` = Kennung der Form („saebel.k3“), der Geistes-Kraft („wille“) oder eines Bildes dieser Tafel; sonst das Schriftzeichen */
export function artId(id: string): ArtSignId | null {
  const m = /^([a-z]+)\.k(\d+)$/.exec(id);
  if (m) return ART_KITS[m[1] as ActionStyleId]?.[+m[2] - 1] ?? null;
  return id in ART ? id as ArtSignId : null;
}
export function artSign(id: string, icon = id): string {
  const n = artId(id);
  return n ? `<svg class="nt-g art" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ART[n]}</svg>` : sign(icon);
}
export const ART_IDS = Object.keys(ART) as ArtSignId[];
