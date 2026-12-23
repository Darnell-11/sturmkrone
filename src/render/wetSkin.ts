// Update 6.0 – nasse Haut großer Meerestiere (Wal). Kein eigenes Programm: Baustein im Welt-Shader (`toon.ts`, `patchWorld`), je Material über
// `uSkSkin` geschaltet (0 = aus, alle übrigen Flächen). Der Eckpunkt-Teil misst die Höhe über der gewölbten Wasserfläche (Ebene plus Krümmung
// entlang des Körpers, `whaleSea`, setzt `world/seaFauna.ts` je Bild), der Bildpunkt-Teil legt daran den spülenden Schaumsaum, das in Bahnen
// ablaufende Wasser und die feine Runzelhaut an, die für die gebackene Karte zu klein ist.
import { Vector4 } from 'three';

export const whaleSea = {
  /** Wasserhöhe an der Körpermitte (m), Steigung längs, Steigung quer, Krümmung längs (1/m) */
  uSkSea: { value: new Vector4(-1e4, 0, 0, 0) },
  /** Ort der Körpermitte (x, z), Kurs als sin, cos */
  uSkSeaO: { value: new Vector4(0, 0, 0, 1) },
  /** für alle Meerestiere (Delfine: nur das Leuchten): ablaufendes Wasser 0 … 1, Neigung (0 liegt … 1 steht senkrecht: die Bahnen laufen dann zur Fluke quer), Leuchten der See, Länge des Tiers (m) */
  uSkRun: { value: new Vector4(0, 0, 0, 14) },
};

/** nach dem Schwimm-Baustein (`WIND_VERTEX`): Höhe über dem Wasser reist im freien Kanal `vSkHv` */
export const WET_SKIN_VERT = /* glsl */ `
  #ifdef USE_INSTANCING
    if (uSkSkin > 0.5) {
      vec3 skSw = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      vec2 skSd = skSw.xz - uSkSeaO.xy;
      float skSa = dot(skSd, uSkSeaO.zw), skSl = dot(skSd, vec2(uSkSeaO.w, -uSkSeaO.z));
      vSkHv = skSw.y - (uSkSea.x + uSkSea.y * skSa + uSkSea.z * skSl + uSkSea.w * skSa * skSa);
    }
  #endif
`;
export const WET_SKIN_VERT_PARS = 'uniform float uSkSkin;\nuniform vec4 uSkSea;\nuniform vec4 uSkSeaO;\n';
export const WET_SKIN_PARS = /* glsl */ `
uniform float uSkSkin;
uniform vec4 uSkRun;
// Unterlicht der Leuchtenden See (worldLight.bio) auf nasser Haut: der Körper bleibt dunkel, nur was nach unten schaut, glimmt (weicher Übergang an der Flanke)
#define SK_BIO_K skBioK
float skFilm = 0.0, skFoamS = 0.0, skBioK = 1.0, skFoamLit = 0.0;
`;

/** Farbe, Relief (`skDetH`, Meter) und Wasseranteile; vor der Beleuchtung */
export const WET_SKIN_COLOR = /* glsl */ `
  if (uSkSkin > 0.5) {
    vec3 skP = vSkLoc * uSkRun.w;
    float skH = vSkHv, skT = uSkWetTime, skFw = max(length(fwidth(skP)), 1e-4);
    // quer zur Laufrichtung (liegt der Körper: längs des Tiers; steht er: über die Breite) und die Laufrichtung selbst
    float skU = mix(skP.z, skP.x * 1.15 + skP.z * 0.12, uSkRun.y) + skP.x * 0.02, skSd = skP.x * 0.7; // beide Flanken verschieden, aber ohne Sprung am Rückgrat (gab dort eine Punktlinie)
    float skV = skH + 0.3 * sqrt(skP.x * skP.x + 0.02) * (1.0 - uSkRun.y);
    // Haut aus der Nähe: Runzeln längs, Poren, kleine Dellen. Jede Größe blendet aus, bevor sie unter zwei Bildpunkte fällt (sonst flimmert das Relief)
    float skNe = 1.0 - smoothstep(0.004, 0.016, skFw), skN2 = 1.0 - smoothstep(0.0015, 0.006, skFw);
    if (skNe > 0.0) {
      vec3 skQ = vec3(skP.x * 21.0, skP.y * 21.0, skP.z * 8.0);
      float skA = skHvN(skQ + 3.0), skB = mix(0.5, skHvN(skQ * 2.7 + 11.0), skN2), skC = skHvN(skP * 5.5 + 7.0);
      float skWr = 1.0 - abs(2.0 * skA - 1.0), skW2 = 1.0 - abs(2.0 * skB - 1.0);
      skDetH -= (0.0042 * skWr * skWr * skNe + 0.0019 * skW2 * skW2 * skN2) * mix(0.45, 1.0, skC);
      skDetA = 1.0;
      diffuseColor.rgb *= mix(1.0, 0.72 + 0.34 * skB + 0.3 * (1.0 - skWr) * skC, skNe);
      skRoughK *= mix(1.0, 0.8 + 0.5 * skB, skNe);
    }
    // ablaufendes Wasser: eine klare, glatte Lage, die zu Rinnsalen aufreißt. Man sieht sie am Glanz; weiß sind nur die feinen Fäden darin
    // (Kamm eines längs gestreckten Rauschens, der Länge nach unterbrochen), am dichtesten kurz nach dem Auftauchen
    float skRn = uSkRun.x, skFr = 1.0 - smoothstep(0.006, 0.022, skFw), skFf = 1.0 - smoothstep(0.003, 0.011, skFw);
    if (skRn > 0.01) {
      // die Bahnen schlängeln sich, laufen zusammen und reißen ab (gerade, gleich breite Streifen sahen wie ein Vorhang aus)
      float skWa = skHvN(vec3(skU * 1.4, skV * 1.1 + skT * 0.3, 2.0 + skSd)) - 0.5, skWb = skHvN(vec3(skU * 4.2 + 3.0, skV * 3.4 + skT * 0.8, 6.0 + skSd)) - 0.5;
      float skUw = skU + skWa * 0.42 + skWb * 0.1;
      float skS1 = skHvN(vec3(skUw * 2.3, skV * 0.9 + skT, 5.0 + skSd));
      float skS2 = skHvN(vec3(skUw * 8.5 + skWb * 1.2, skV * 0.8 + skT * 1.3, 9.0 + skSd));
      float skS3 = mix(0.5, skHvN(vec3(skUw * 23.0 + skWa * 3.0, skV * 1.7 + skT * 2.1, 13.0 + skSd)), skFr);
      float skS4 = mix(0.5, skHvN(vec3(skUw * 57.0 + skWb * 4.0, skV * 2.6 + skT * 3.0, 17.0 + skSd)), skFf);
      float skTh = mix(0.9, 0.38, skRn);
      skFilm = smoothstep(skTh - 0.16, skTh + 0.16, skS1 * 0.52 + skS2 * 0.3 + skS3 * 0.18 + 0.1 * (1.0 - smoothstep(0.0, 0.7, skH)));
      float skBr = skHvN(vec3(skUw * 6.5, skV * 3.2 + skT * 2.2, 31.0 + skSd)) * 0.5 + skHvN(vec3(skUw * 17.0, skV * 6.5 + skT * 3.8, 33.0 + skSd)) * 0.5;
      float skK1 = 1.0 - smoothstep(0.0, 0.1, abs(skS2 - 0.5)), skK2 = skFr * (1.0 - smoothstep(0.0, 0.13, abs(skS3 - 0.5))), skK3 = skFf * (1.0 - smoothstep(0.0, 0.22, abs(skS4 - 0.5)));
      float skFd = max(skK1 * max(0.22 * (1.0 - skFr), max(skK2, 0.7 * skK3)) * 0.8, max(skK2 * 0.34, skK3 * 0.26) * mix(0.35, 1.0, smoothstep(0.5, 0.74, skS1 * 0.6 + skBr * 0.4)));
      skFoamS = skFd * smoothstep(0.46, 0.7, skBr) * skFilm * smoothstep(0.25, 1.0, skRn) * 0.7;
      skDetH += (0.004 + 0.0045 * skS2 + 0.0022 * skS3 * skFr + 0.0008 * skS4 * skFf) * skFilm * (1.0 - smoothstep(0.003, 0.012, skFw));
      skDetA = 1.0;
    }
    // die See spült am Körper: ein Wassersaum steigt und fällt, darin zerrissener Schaum in Nestern statt eines Bandes
    float skLp = 0.05 + 0.16 * skHvN(vec3(skU * 0.9, skT * 0.55, 21.0 + skSd)) + 0.07 * skHvN(vec3(skU * 4.1, skT * 1.25, 25.0 + skSd)), skHh = max(skH, 0.0) / skLp;
    float skRi = 1.0 - smoothstep(0.4, 1.15, skHh);
    if (skHh < 1.5) {
      vec2 skXz = vec2(skU, skH) + (vec2(skHvN(vec3(skU * 6.0 + 3.0, skH * 8.0 - skT * 0.5, 51.0 + skSd)), skHvN(vec3(skU * 6.0 + 9.0, skH * 8.0 - skT * 0.5, 57.0 + skSd))) - 0.5) * vec2(0.1, 0.08);
      float skFb = skHvN(vec3(skXz.x * 8.0, skXz.y * 13.0 - skT * 0.4, skT * 0.4 + skSd)) * 0.46 + mix(0.5, skHvN(vec3(skXz.x * 19.0, skXz.y * 27.0 - skT * 0.6, skT * 0.5 + 4.0 + skSd)), skFr) * 0.32
        + mix(0.5, skHvN(vec3(skXz.x * 43.0, skXz.y * 58.0, skT * 0.6 + 8.0 + skSd)), skFf) * 0.22;
      float skNt = skHvN(vec3(skU * 0.75, skT * 0.22, 41.0 + skSd)) * 0.6 + skHvN(vec3(skU * 2.9, skT * 0.5, 45.0 + skSd)) * 0.4;
      skFoamS = max(skFoamS, smoothstep(0.47, 0.72, skFb + 0.5 * (skNt - 0.5) - 0.26 * skHh + 0.07) * 0.72 * (1.0 - smoothstep(0.8, 1.5, skHh)));
    }
    // Wasserfilm bis über den Saum: die Haut darunter ist satt und spiegelglatt; unmittelbar am Wasser steht die See an der Haut hoch (Wölbung statt Schnittkante)
    skFilm = max(skFilm, 1.0 - smoothstep(skLp, skLp + 0.35, skH));
    float skMe = exp(-max(skH, 0.0) * 24.0);
    skDetH += 0.034 * skMe * (1.0 - smoothstep(0.012, 0.05, skFw));
    skDetA = 1.0;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.085, 0.135), 0.8 * max(skMe, 0.45 * skRi));
    skHvWet = max(skHvWet, skFilm * (1.0 - skFoamS));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.79, 0.81), skFoamS);
    skRoughK = mix(skRoughK, 4.0, skFoamS);
    // Leuchtende See: im ablaufenden Wasser glimmen einzelne Körner, der Schaum trägt das Licht
    // (runde Punkte verschiedener Größe in versetzten Zellen; ein Schwellwert über Rauschen gab eckige Schnipsel)
    float skGr = 0.0;
    if (uSkRun.z > 0.01 && skFr > 0.0) for (int i = 0; i < 2; i++) {
      vec3 skGq = vec3(skP.x, skP.y + skT * 0.09, skP.z) * (i == 0 ? 15.0 : 31.0) + float(i) * 7.3, skGi = floor(skGq);
      float skG1 = skHvH(skGi + 0.5), skG2 = skHvH(skGi + 17.5), skG3 = skHvH(skGi + 41.5);
      float skGd = length(skGq - skGi - 0.3 - 0.4 * vec3(skG1, skG2, skG3)), skGs = mix(0.07, 0.24, skG3 * skG3);
      skGr += step(0.5, skG2) * (1.0 - smoothstep(skGs * 0.25, skGs, skGd)) * (0.45 + 0.55 * sin(skT * (0.9 + 2.0 * skG1) + skG1 * 40.0) * sin(skT * 0.7 + skG3 * 21.0) + 0.25);
    }
    // Schaum trägt das Licht in feinen Körnern (eine glatte Fläche sah wie aufgeklebte Watte aus)
    float skFg = mix(0.33, skHvN(skP * 27.0 + vec3(0.0, skT * 0.3, 0.0)), skFr); skFg = skFg * skFg * (0.35 + 1.5 * mix(0.4, skHvN(skP * 71.0 + 9.0), skFf));
    skFoamLit = uSkRun.z;
    totalEmissiveRadiance += uSkRun.z * (vec3(0.03, 0.42, 0.56) * skFoamS * skFg + vec3(0.09, 0.95, 1.15) * skFr * min(skGr, 1.2) * skFilm * smoothstep(0.05, 0.5, uSkRun.x) * exp(-max(skH, 0.0) * 0.35));
  }
  if (uSkSkin > 0.1 && uSkRun.z > 0.01) {
    // Leuchtende See: nasse Haut ist nachts fast schwarzblau und lebt vom Glanz des Himmels; Licht kommt nur von unten (Kinn, Bauch, Unterseite der
    // Fluke, worldLight.bio), dazu ein schmaler Saum am Umriss
    vec3 skGn = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
    float skGy = dot(skGn, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), skGu = 1.0 - smoothstep(-0.95, 0.3, skGy), skGk = uSkRun.z;
    float skGf = 1.0 - clamp(abs(dot(skGn, normalize(vViewPosition))), 0.0, 1.0), skGh = uSkSkin > 0.5 ? exp(-max(vSkHv, 0.0) * 0.55) : 1.0;
    diffuseColor.rgb = mix(diffuseColor.rgb, (diffuseColor.rgb * vec3(0.5, 0.72, 0.95) + vec3(0.0, 0.002, 0.006)) * mix(0.2, 0.62, skGu) * (1.0 - 0.6 * skFoamS * skFoamLit), skGk);
    // (am Wal nimmt das Licht mit der Höhe über dem Wasser ab und liegt fleckig auf der nassen Haut: glatt sah die Unterseite der Fluke wie Plastik aus)
    skBioK = mix(1.0, (uSkSkin > 0.5 ? 0.5 * exp(-max(vSkHv, 0.0) * 0.4) * (0.35 + 1.1 * skHvN(vSkLoc * uSkRun.w * 1.9 + 3.0)) : 0.55) * skGu * skGu, skGk);
    float skGr2 = skGf * skGf; skGr2 *= skGr2 * skGf;
    totalEmissiveRadiance += skGk * skGh * vec3(0.025, 0.46, 0.6) * skGr2 * (0.16 + 0.84 * skGu);
    // Nachthimmel auf dem nassen Rücken: flach angeschaut hebt er die Rundung aus dem Dunkel
    totalEmissiveRadiance += skGk * vec3(0.05, 0.085, 0.17) * skGf * skGf * smoothstep(-0.1, 0.85, skGy) * (uSkSkin > 0.5 ? 0.55 + 0.45 * skFilm : 0.8);
    if (uSkSkin < 0.5) {
      // Lichtperlen laufen mit dem Wasser am Körper entlang nach hinten: längliche Tropfen zweier Größen, unten dichter
      vec3 skBq = vSkLoc * 2.6; float skBf = 1.0 - smoothstep(0.004, 0.02, length(fwidth(skBq))), skBs = 0.0;
      if (skBf > 0.0) for (int i = 0; i < 2; i++) {
        float skBt = uSkWetTime * (i == 0 ? 0.55 : 0.9);
        vec3 skBc = vec3(skBq.xy, (skBq.z + skBt) * 0.42) * (i == 0 ? 8.5 : 17.0) + float(i) * 5.7, skBi = floor(skBc);
        float skB1 = skHvH(skBi + 0.5), skB2 = skHvH(skBi + 17.5), skB3 = skHvH(skBi + 41.5);
        float skBd = length(skBc - skBi - 0.3 - 0.4 * vec3(skB1, skB2, skB3)), skBr = mix(0.09, 0.27, skB3 * skB3);
        skBs += step(0.62 - 0.3 * skGu, skB2) * (1.0 - smoothstep(skBr * 0.2, skBr, skBd)) * (0.45 + 0.55 * skB1);
      }
      totalEmissiveRadiance += skGk * vec3(0.10, 0.95, 1.12) * min(skBs, 1.2) * skBf * (0.3 + 0.7 * skGu);
    }
  }
`;
