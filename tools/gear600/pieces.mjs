// Socket-Ausrüstung 6.0 – je Teil: Rohdatei aus Meshy, Aufräumen (Streuteile, Fehlflächen) und Umrechnung in den Raum des Sockets.
// Räume (Meter der männlichen Grundfigur, +Y oben, +Z vorn, +X links der Figur):
//   head      Ursprung = Kopfgelenk (J_Bip_C_Head), Teil sitzt in der Bindungs-Lage fertig auf dem Schädel
//   shoulder  Ursprung = linkes Oberarmgelenk, +X = nach außen; rechts wird zur Laufzeit gespiegelt
//   back      Ursprung = Auflage am oberen Rücken (Mitte der Schulterblätter), Körper bei +Z, Teil ragt nach −Z
//   belt      Ursprung = Mitte der Hüfte, Ring um die Taille
//   weapon    Ursprung = Griffmitte, Klinge +Y, Schneide und Bügel −X (wie heroWeapons.ts)
//   pistol    Ursprung = Griffmitte, Griff entlang Y, Lauf −X
import { components, filterTris, flipWinding, merge, place, tube, warp } from './geo.mjs';

const dropIslands = (g, test) => { const { list, of } = components(g); const bad = new Set(list.filter(test).map((e) => e.id)); return bad.size ? filterTris(g, (t) => !bad.has(of[t])) : g; };
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const PIECES = {
  gear_hat_sturmkrone_captain: { raw: 'hat_sturmkrone_captain', socket: 'head', glow: 0,
    build: (g) => {
      // die herabhängende Zopfschnur unter dem Band (steckte im Kopf) fällt weg
      const cut = filterTris(g, (t) => !([0, 1, 2].every((k) => { const i = g.idx[t * 3 + k] * 3; return g.pos[i + 1] < -0.232 && g.pos[i] > 0.15; })));
      return place(cut, { from: [-0.01, -0.215, 0.128], rx: -6, s: 0.462, p: [0, 0.158, 0.062] });
    } },
  gear_crown_cursed_iron: { raw: 'crown_cursed_iron', socket: 'head', glow: 1,
    build: (g) => place(g, { from: [0, -0.28, 0], rx: -9, s: 0.315, sx: 1.03, sz: 0.93, p: [0, 0.168, 0.058] }) },
  gear_hat_admiral_bicorne: { raw: 'hat_admiral_bicorne', socket: 'head', glow: 0,
    build: (g) => place(g, { from: [0, -0.14, 0], rx: -6, s: 0.56, sz: 1.42, sy: 1.12, p: [0, 0.166, 0.066] }) },
  gear_mask_ghost_corsair: { raw: 'mask_ghost_corsair', socket: 'head', glow: 0, build: (g) => place(g, { from: [0, 0.12, 0.06], s: 0.47, p: [0, 0.115, 0.064] }) },
  gear_bandana_storm_brass: { raw: 'bandana_storm_brass', socket: 'head', glow: 0, build: (g) => place(g, { from: [0, 0.05, 0.06], rx: -6, s: 0.335, p: [0, 0.158, 0.062] }) },

  gear_pauldron_royal_epaulette: { raw: 'pauldron_royal_epaulette', socket: 'shoulder', glow: 0,
    build: (g) => {
      // innere Franse (zum Hals hin) gehört zu keiner Epaulette: nur Platte, Rand und äußere Franse bleiben
      const a = filterTris(g, (t) => { let z = 0, y = 0; for (let k = 0; k < 3; k++) { const i = g.idx[t * 3 + k] * 3; z += g.pos[i + 2] / 3; y += g.pos[i + 1] / 3; } return !(z < -0.22 && y < 0.24 - (z + 0.22) * 0.1); });
      return place(a, { from: [0, 0.2, 0.1], ry: 90, s: 0.225, p: [0.012, 0.088, 0] });
    } },
  gear_pauldron_kraken_bone: { raw: 'pauldron_kraken_bone', socket: 'shoulder', glow: 0, build: (g) => place(g, { from: [0, 0.05, 0], ry: 90, s: 0.33, p: [0.04, 0.05, 0] }) },
  gear_pauldron_iron_corsair: { raw: 'pauldron_iron_corsair', socket: 'shoulder', glow: 0, build: (g) => place(g, { from: [0, 0.05, 0], ry: 90, rz: -6, s: 0.262, p: [0.038, 0.04, 0] }) },
  gear_pauldron_abyss_gold: { raw: 'pauldron_abyss_gold', socket: 'shoulder', glow: 0,
    build: (g) => place(dropIslands(g, (e) => e.n < 150), { from: [0, 0.05, 0], ry: -90, s: 0.3, p: [0.03, 0.05, 0] }) },

  gear_back_navigator_pack: { raw: 'back_navigator_pack', socket: 'back', glow: 0, build: (g) => place(g, { from: [0, 0.1, -0.29], ry: 180, s: 0.42, p: [0, 0, 0] }) },
  gear_back_crossed_cutlasses: { raw: 'back_crossed_cutlasses', socket: 'back', glow: 0,
    build: (g) => {
      // Meshy füllte die Kreuzung mit einer Lederplatte: Platte weg, zwei schlanke Scheiden mit Messing-Mund und -Ortband an ihre Stelle
      const { list, of } = components(g);
      const plate = list[0].id;
      const rest = filterTris(g, (t) => of[t] !== plate);
      const leder = [0.03, 0.30, 0.16, 0.50], messing = [0.04, 0.88, 0.10, 0.95];
      const scab = (sg, z) => {
        const a = [0.235 * sg, 0.262], b = [-0.395 * sg, -0.47];
        const at = (f) => [a[0] + (b[0] - a[0]) * f + Math.sin(f * Math.PI) * 0.018 * sg, a[1] + (b[1] - a[1]) * f - Math.sin(f * Math.PI) * 0.012, z];
        const st = [[0, 0.05, 0.022, messing], [0.055, 0.05, 0.022, messing], [0.06, 0.044, 0.018, leder], [0.3, 0.043, 0.018, leder], [0.55, 0.041, 0.017, leder], [0.8, 0.038, 0.016, leder], [0.86, 0.042, 0.019, messing], [0.94, 0.036, 0.017, messing], [1, 0.008, 0.008, messing]];
        return tube(st.map(([f, ru, rv, box]) => ({ p: at(f), ru, rv, box })), { sides: 10, up: [0, 0, 1] });
      };
      return place(merge(rest, scab(1, 0.009), scab(-1, -0.013)), { from: [0, 0.02, -0.035], ry: 180, s: 0.8, p: [0, 0, -0.015] });
    } },
  gear_back_soul_lantern: { raw: 'back_soul_lantern', socket: 'back', glow: 1, build: (g) => place(g, { from: [0, -0.3, -0.02], ry: 180, s: 0.86, p: [0, -0.13, -0.03] }) },
  gear_belt_pirate_trophy: { raw: 'belt_pirate_trophy', socket: 'belt', glow: 0, build: (g) => place(g, { s: 0.36, p: [0, 0, 0] }) },

  gear_wpn_sturmkrone_greatsword: { raw: 'wpn_sturmkrone_greatsword', socket: 'weapon', glow: 1, 
    // Griff für zwei Hände: zwischen Parierstange und Knauf um 36 % gestreckt, der Knauf rückt mit
    build: (g) => warp(place(g, { from: [0, -0.315, 0], s: 1.5 }), (x, y, z) => [x, y > 0.09 ? y : y > -0.12 ? 0.09 + (y - 0.09) * 1.36 : y - 0.0756, z]) },
  gear_wpn_gilded_cutlass: { raw: 'wpn_gilded_cutlass', socket: 'weapon', glow: 0, 
    build: (g) => {
      // die Klinge war nach vorn (zum Bügel hin) gebogen: an ihrer Achse gespiegelt, damit die Schneide außen und der Bügel davor liegt
      const { of } = components(g), blade = 1, xc = -0.006, on = new Uint8Array(g.pos.length / 3);
      of.forEach((id, t) => { if (id === blade) for (let k = 0; k < 3; k++) on[g.idx[t * 3 + k]] = 1; });
      const pos = g.pos.slice(), nrm = g.nrm.slice();
      for (let i = 0; i < on.length; i++) if (on[i]) { pos[i * 3] = 2 * xc - pos[i * 3]; nrm[i * 3] = -nrm[i * 3]; }
      return place({ ...g, pos, nrm }, { from: [0.0, -0.31, 0], ry: 180, s: 0.98 });
    } },
  gear_wpn_flintlock_duel: { raw: 'wpn_flintlock_duel', socket: 'pistol', glow: 0, build: (g) => place(g, { from: [0.33, -0.02, 0], s: 0.46 }) },
  gear_wpn_storm_trident: { raw: 'wpn_storm_trident', socket: 'weapon', glow: 1, 
    build: (g) => {
      // der glatte Schaft unter der letzten Zwinge wird auf Mannslänge gezogen (Holzmaserung läuft längs), die Spitze am Ende bleibt
      const lo = -0.425, hi = -0.345, add = 0.46;
      const long = warp(g, (x, y, z) => [x, y < hi ? y - add * Math.min(1, (hi - y) / (hi - lo)) : y, z]);
      return place(long, { from: [0, -0.24, 0], s: 1.3 });
    } },
  gear_wpn_boarding_axe: { raw: 'wpn_boarding_axe', socket: 'weapon', glow: 0, build: (g) => place(g, { from: [-0.03, -0.3, 0], s: 0.86 }) },
};
export { dropIslands, smooth, warp, flipWinding };
