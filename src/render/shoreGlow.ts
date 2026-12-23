/**
 * Update 6.0 – Strandsaum der Leuchtenden See. Meer (`world/ocean.ts`) und Sand (`render/toon.ts`, Gezeitenzone) rechnen dieselbe Wellenphase: die Welle
 * bricht im Wasser und läuft auf dem Sand weiter. Zeit = `Environment.clock` (Meer `uBio.z`, Sand `uSkWetTime`), beide modulo 4000 s.
 */
export const SHORE_PH_GLSL = /* glsl */ `
  float skShorePh(vec2 p, float t) { return t * 0.145 + 0.20 * sin(dot(p, vec2(0.083, 0.057))) + 0.13 * sin(dot(p, vec2(-0.047, 0.126)) + 2.0) + 0.05 * sin(dot(p, vec2(0.31, -0.22)) + 1.0); }`;

/**
 * Auslauf auf dem Sand (nur in Leuchtnächten, `uSkBio.w`): die Kante steigt mit jeder Welle bis gut 60 cm Höhe, zieht sich zurück und lässt im nassen Sand
 * für zwei, drei Sekunden glimmende Punkte zurück. `p` = Weltlage (x, z), `skdN` = Wertrauschen des Geländes.
 */
export const SHORE_BIO_GLSL = /* glsl */ `
    if (uSkBio.w > 0.0 && vSkWorld.y < 2.0 && vSkWorld.y > -0.4) {
      vec2 sp = vSkWorld.xz;
      float sf = fract(skShorePh(sp, mod(uSkWetTime, 4000.0))), sy = max(vSkWorld.y, 0.0) + 0.045 * sin(dot(sp, vec2(0.62, 0.41))) + 0.03 * sin(dot(sp, vec2(-0.9, 1.13)) + 1.0) + (skdN(sp * 3.7) - 0.5) * 0.035;
      // hinauf in zwei Sekunden, zurück in vier
      float top = 0.08 + 0.58 * (sf < 0.28 ? sin(sf / 0.28 * 1.5708) : 1.0 - smoothstep(0.28, 0.92, sf)), fin = smoothstep(0.0, 0.07, sf), fd = distance(vSkWorld, cameraPosition) * 0.0005 + 1e-4;
      float ed = top - sy, wash = fin * smoothstep(0.0, 0.03 + fd, ed) * (1.0 - smoothstep(0.42, 0.85, sf));
      float line = (ed > 0.0 ? exp(-ed / 0.035) : exp(-ed * ed / (0.00008 + fd * fd))) * (1.0 - smoothstep(0.3, 0.75, sf)) * fin;
      // durchbrochene Spitze: Fäden aus zwei verwirbelten Graten, zur Kante hin dichter
      vec2 lw = sp + (vec2(skdN(sp * 0.8 + 3.0), skdN(sp * 0.8 + 29.0)) - 0.5) * 1.5;
      float g1 = 1.0 - abs(2.0 * skdN(lw * 1.3 + sf * 0.3) - 1.0), g2 = 1.0 - abs(2.0 * skdN(lw * 3.4 + 11.0) - 1.0);
      float la = pow(max(g1, 1e-4), 5.0) * 0.65 + pow(max(g2, 1e-4), 4.0) * 0.5, near = exp(-max(ed, 0.0) * 7.0);
      la = smoothstep(0.10, 0.75, la * (0.5 + 1.1 * near) * (0.45 + 0.9 * skdN(sp * 0.45 + 7.0)));
      vec2 gc = floor(sp * 9.0), gq = sp * 9.0 - gc - 0.5;
      float gh = skdH(gc), gt = skdH(gc + 17.0), wetT = (1.0 - smoothstep(0.1, 0.62, sy)) * smoothstep(0.1, 0.35, sf) * (1.0 - smoothstep(0.55, 1.0, sf));
      gq -= (vec2(gt, skdH(gc + 5.0)) - 0.5) * 0.6;
      float dot1 = step(0.80, gh) * (1.0 - smoothstep(0.0, 0.2, length(gq))) * (0.35 + 0.65 * sin(uSkWetTime * (1.0 + 3.0 * gt) + gh * 60.0)) * (1.0 - smoothstep(0.012, 0.05, fd));
      // der Saum wirft sein Licht auf den Sand, nasser Sand ist dunkler
      float spill = exp(-abs(sy - top) * 9.0) * fin * (1.0 - smoothstep(0.3, 0.9, sf)), wet = 1.0 - smoothstep(0.35, 0.85, sy);
      totalEmissiveRadiance += uSkBio.rgb * diffuseColor.rgb * vec3(0.02, 0.045, 0.075) * (0.12 + spill);
      diffuseColor.rgb *= 1.0 - 0.62 * wet; skRoughK *= 1.0 - 0.6 * wet;
      vec3 sb = uSkBio.rgb * ${(1 / 3.7).toFixed(4)};
      totalEmissiveRadiance += sb * vec3(0.4, 0.75, 1.0) * (line * (0.25 + 0.8 * skdN(sp * 1.7)) + wash * (0.012 + 0.035 * near + 0.05 * exp(-sy * 9.0) + 0.62 * la * (0.25 + 0.75 * max(near, 0.6 * exp(-sy * 9.0))))) + sb * vec3(1.6, 1.15, 1.05) * max(dot1, 0.0) * wetT * 0.9;
    }`;
