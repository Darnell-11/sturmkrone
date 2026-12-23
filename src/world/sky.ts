import {
  BackSide,
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
  MeshBasicMaterial,
  RGBAFormat,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  Vector4,
  type Scene,
} from 'three';
import { seeded } from './waves';
import { CLOUD_LAYER } from '../data/skyLook';
import { RENDER_LOOK } from '../data/qualityTiers';
import { FOG_BANK_GLSL, fogShared, HAZE_GLSL } from '../render/atmosphere';
import { CloudPass, PANO_GLSL } from '../render/cloudPass';
import { markShared } from '../render/dispose';

/** Scheinbarer Halbmesser von Sonne und Mond (Radiant); tief über dem Wasser wirken beide größer (`uDiscK`) */
export const DISC = { sun: 0.0175, moon: 0.028, low: 0.45 } as const;

const SKY_FRAG = /* glsl */ `
  precision highp sampler3D;
  // Verlauf: fünf Farben zur Sonne hin, fünf auf der Gegenseite (data/skyLook.ts); Dunstsaum wie im Nebel (render/atmosphere.ts)
  uniform vec3 uSkyA[5];
  uniform vec3 uSkyB[5];
  uniform vec3 uHorizon, uSunDir, uSunCol, uMoonDir, uGlow, uFogCol;
  uniform vec3 skFogSunDir, skFogSunCol, skFogWarm, skFogCool, skFogAz, skFogBk;
  uniform float skFogHaze;
  uniform float uStars, uTime, uFlash, uSunVis, uMoonVis, uGrey, uHazeH, uDiscK;
  uniform mat3 uStarRot;
  uniform sampler2D uMoonTex;
  uniform vec4 uMoonL;      // Lichtrichtung auf dem Mond (Scheibenkoordinaten), Helligkeit
  uniform vec3 uCloudLit, uCloudShade, uAshGlow;
  uniform float uDark, uCloudQ, uFogK, uSkyCap, uCirrus, uGodK, uBow;
  uniform vec2 uDeckK;   // Sturmdecke 0 … 1, Restlicht in ihren Rissen
  uniform vec4 uBolt;       // Blitz: Richtung, Stärke
  uniform vec4 uGlow2;      // Wetterleuchten ohne Kanal: Richtung, Stärke
  // Wolken-Teilung über einem Ultimate (4.6B): Richtung zur Öffnung und Stärke, Farbe des Lichtsaums
  uniform vec4 uRift;
  uniform vec3 uRiftCol;
  uniform vec3 uCamW;
  // Wolken-Panoramen (render/cloudPass.ts)
  uniform sampler2D uCloudA, uCloudB, uRayA, uRayB;
  uniform float uCloudMix;
  uniform vec4 uCloudShift;
  uniform vec2 uCloudOrg;
  uniform sampler3D uCloudN3;
  varying vec3 vDir;
  ${PANO_GLSL}
  ${HAZE_GLSL}
  ${FOG_BANK_GLSL}
  float h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

  // Sterne auf Würfelflächen (keine Verzerrung am Pol), Größe in Bildpunkten: scharf, aber nie flimmernd
  vec3 skStars(vec3 d, float scale, float share, float px, float big) {
    vec3 a = abs(d);
    vec2 uv; float face;
    if (a.x >= a.y && a.x >= a.z) { uv = d.yz / a.x; face = d.x > 0.0 ? 1.0 : 2.0; }
    else if (a.y >= a.z) { uv = d.xz / a.y; face = d.y > 0.0 ? 3.0 : 4.0; }
    else { uv = d.xy / a.z; face = d.z > 0.0 ? 5.0 : 6.0; }
    uv = uv * scale + face * 71.3;
    vec2 cell = floor(uv);
    float r = h21(cell);
    if (r > share) return vec3(0.0);
    vec2 o = vec2(h21(cell + 7.1), h21(cell + 3.7)) * 0.7 + 0.15;
    float q = r / max(share, 1e-4), dd = length(uv - cell - o) / scale;
    // Helligkeiten wie am echten Himmel: sehr viele schwache, wenige helle Sterne (Potenzgesetz). Vorher waren zu viele gleich hell – Tupfen
    float mag = 0.016 / (q + 0.016);
    float w = px * (0.5 + big * sqrt(mag));
    float s = exp(-dd * dd / max(w * w, 1e-12)) + 0.05 * mag * exp(-dd / (px * 2.6));
    float tw = 0.78 + 0.22 * sin(uTime * (1.7 + 3.1 * h21(cell + 11.3)) + q * 91.0);
    float hue = h21(cell + 1.3);
    vec3 sc = hue < 0.7 ? mix(vec3(0.72, 0.83, 1.0), vec3(1.0, 0.98, 0.94), hue / 0.7) : mix(vec3(1.0, 0.9, 0.74), vec3(1.0, 0.74, 0.52), (hue - 0.7) / 0.3);
    return sc * s * tw * (0.11 + 2.3 * mag);
  }

  vec4 skCloudAt(vec3 d, sampler2D map, vec2 shift) {
    float t = skShell(d.y, 1500.0);
    vec2 q = d.xz * t + shift;
    float y = 1500.0 - dot(q, q) * ${(0.5 / CLOUD_LAYER.shell).toExponential(6)};
    return textureLod(map, skPanoUv(normalize(vec3(q.x, y, q.y))), 0.0);
  }

  // Regenbogen: Farbe nach dem Winkel zum Gegenpunkt der Sonne (0 innen violett … 1 außen rot)
  vec3 skBow(float x) {
    return vec3(smoothstep(0.45, 0.85, x) + 0.45 * (1.0 - smoothstep(0.0, 0.22, abs(x - 0.06))), 1.0 - smoothstep(0.12, 0.42, abs(x - 0.52)), 1.0 - smoothstep(0.1, 0.36, abs(x - 0.24)))
      * smoothstep(0.0, 0.16, x) * (1.0 - smoothstep(0.82, 1.0, x));
  }

  void main() {
    vec3 d = normalize(vDir);
    float y = max(d.y, 0.0);
    // unter der tiefen Sturmdecke liegt der Dunst nur an der Kimm: darüber zeichnen sich die Rollen und Risse der Wolken ab
    float fogK = uFogK * (1.0 - 0.86 * uDeckK.x * smoothstep(0.0, 0.2, y));
    vec3 sd = uSunDir;
    float px = max(length(fwidth(d)), 1e-5);

    // --- Rayleigh-Verlauf ---
    float hl = length(d.xz);
    float az = dot(d.xz, skFogAz.xz) / max(hl, 1e-3) * smoothstep(0.02, 0.6, hl);
    float wS = pow(max(0.5 + 0.5 * az, 1e-4), 1.5);
    float t = 4.0 * log(1.0 + 14.0 * y) / 2.7080502;
    vec3 c = vec3(0.0); float gw = 0.0;
    for (int i = 0; i < 5; i++) {
      float x = (t - float(i)) / 0.64, w = exp(-x * x);
      c += mix(uSkyB[i], uSkyA[i], wS) * w; gw += w;
    }
    c /= gw;
    // Dunst über der Wasserlinie: genau die Farbe des Nebels in dieser Richtung – ferne Inseln und das Meer laufen nahtlos hinein
    vec3 hz = skHazeColor(d, uFogCol, skFogWarm, skFogCool, skFogAz, skFogSunDir, skFogSunCol, skFogHaze, skFogBk);
    c = mix(c, hz, exp(-y * uHazeH));

    // --- Sonne: Abstand auf der Kugel (genau auch nahe 0) ---
    float as = length(d - sd), cs = 1.0 - as * as * 0.5;
    float ray = mix(textureLod(uRayA, skPanoUv(d), 0.0).r, textureLod(uRayB, skPanoUv(d), 0.0).r, uCloudMix);
    float skMieG = 0.76;
    float mie = (1.0 - skMieG * skMieG) / pow(max(1.0 + skMieG * skMieG - 2.0 * skMieG * cs, 1e-3), 1.5);
    float open = mix(1.0, smoothstep(0.12, 0.92, ray), 0.85);
    c += uSunCol * mie * 0.013 * uSunVis * (1.0 - 0.6 * uGrey) * open;
    // Lichtfächer (God-Rays): wo der Weg zur Sonne frei ist, leuchtet der Dunst, hinter Wolken liegt Schatten in der Luft
    float fan = pow(max(cs * 0.5 + 0.5, 1e-4), 9.0) * uGodK;
    // (der Schatten in der Luft dunkelt höchstens um ein Fünftel ab: bis zur Hälfte stand über der tiefen Sonne ein violettes Loch im Himmel)
    c = max(c + (uSunCol * 0.34 + c * 0.75) * fan * (ray - 0.56) * 1.5, c * 0.8);
    // breites Glutband am Horizont unter der tiefen Sonne
    c += uGlow * exp(-y * 8.0) * pow(max(cs, 1e-4), 3.0) * 0.4;

    // --- Nachthimmel ---
    float am = length(d - uMoonDir), cm = 1.0 - am * am * 0.5;
    float rm = ${DISC.moon.toFixed(4)} * uDiscK;
    float moonIn = (1.0 - smoothstep(rm - px * 0.75, rm + px * 0.75, am)) * step(0.002, uMoonVis);
    if (uStars > 0.005) {
      vec3 e = uStarRot * d;
      float ext = smoothstep(0.0, 0.22, d.y) * uStars * (1.0 - uGrey) * (1.0 - moonIn);
      ext *= 1.0 - smoothstep(0.05, 0.30, dot(c, vec3(0.2126, 0.7152, 0.0722)));
      // heller Mond überstrahlt die schwächsten Sterne in seiner Nähe
      ext *= 1.0 - 0.55 * uMoonVis * uMoonL.w * pow(max(cm, 1e-4), 8.0);
      // Milchstraße: helles, warmes Zentrum, kühle Arme, dunkle Staubbahnen; feinster Sternenstaub nur im Band
      vec3 bn = vec3(0.4115, 0.7682, -0.4905);
      float lat = dot(e, bn);
      float n1 = textureLod(uCloudN3, e * 0.55 + 0.21, 0.0).r, n2 = textureLod(uCloudN3, e * 1.45 + 0.63, 0.0).r;
      float bw = lat + (n1 - 0.5) * 0.24;
      float band = exp(-bw * bw * 26.0), core = exp(-bw * bw * 130.0);
      float dust = smoothstep(0.42, 0.72, n2 * 0.62 + n1 * 0.38 + 0.16 * core);
      float bulge = 0.55 + 0.45 * smoothstep(-0.3, 0.9, dot(e, vec3(0.77, -0.02, 0.62)));
      // feine Wolken und Risse im Band (dritte Größe): Sternwolken statt eines weichen Schleiers
      float n3 = textureLod(uCloudN3, e * 4.1 + 0.37, 0.0).r;
      float gran = 0.42 + 1.16 * smoothstep(0.22, 0.8, n3 * 0.6 + n2 * 0.4);
      vec3 mw = mix(vec3(0.20, 0.27, 0.46), vec3(0.62, 0.50, 0.44), core * bulge) * (band * 0.52 + core * 0.55) * (0.3 + 0.9 * n1) * gran * (1.0 - 0.85 * smoothstep(0.35, 0.8, dust * (0.7 + 0.6 * n3)) * core) * bulge;
      c += mw * 0.36 * ext;
      c += skStars(e, 34.0, 0.10 + 0.10 * n1, px, 0.7) * ext * 1.1;
      c += skStars(e, 95.0, 0.10 + 0.22 * band + 0.08 * n1, px, 0.3) * ext * 0.62;
      c += skStars(e, 230.0, 0.10 + 0.5 * band * gran, px, 0.0) * ext * 0.5;
    }
    // Mondhof: enger silberblauer Schein, weiter Schimmer im Dunst
    {
      float hm = uMoonVis * uMoonL.w * (1.0 - 0.75 * uGrey);
      c += (vec3(0.62, 0.76, 1.0) * exp(-max(am - rm, 0.0) * 30.0) * 0.16 + vec3(0.42, 0.56, 0.92) * pow(max(cm, 1e-4), 22.0) * 0.075) * hm * (1.0 - moonIn);
    }
    // Ascheschein (4.4C, Regions-Atmosphäre): Lavaglut und Glutfelder leuchten den Himmel über dem Horizont von unten an
    c += uAshGlow * exp(-y * 6.5) * 0.75;

    // --- Zirren: lange, dünne Eisfäden hoch über den Wolken ---
    if (uCirrus > 0.01 && d.y > 0.0) {
      vec2 zp = d.xz * skShell(d.y, 8200.0) + uTime * vec2(9.0, 3.5);
      vec2 zr = vec2(zp.x * 0.83 + zp.y * 0.56, -zp.x * 0.56 + zp.y * 0.83);
      float w0 = textureLod(uCloudN3, vec3(zr * 0.000021, 0.31), 0.0).r;
      vec2 zw = zr + vec2((w0 - 0.5) * 2600.0, (w0 - 0.5) * 3400.0);
      // hoch am Himmel stehen die Fäden nah: dort kürzer und weicher (lange gerade Striche lasen sich als Kratzer)
      float hi = smoothstep(0.3, 0.7, d.y);
      float f1 = textureLod(uCloudN3, vec3(zw.x * mix(0.000036, 0.00006, hi), zw.y * mix(0.00017, 0.00012, hi), 0.7), 0.0).r;
      float f2 = textureLod(uCloudN3, vec3(zw.x * mix(0.00014, 0.0002, hi), zw.y * mix(0.00052, 0.0004, hi), 0.2), 0.0).g;
      float ci = smoothstep(0.38, 0.9, w0) * smoothstep(0.26, 0.95, f1 * 0.72 + f2 * 0.42) * uCirrus * smoothstep(0.015, 0.16, d.y);
      vec3 cic = mix(uCloudLit, hz, 0.35 * exp(-y * 5.0)) * (0.72 + 0.5 * pow(max(cs, 1e-4), 6.0) * uSunVis);
      c = mix(c, cic, ci * 0.5);
    }

    // --- Regenbogen (Aufklaren): Haupt- und Nebenbogen, innen heller, dazwischen das dunkle Band ---
    vec3 bowC = vec3(0.0);
    if (uBow > 0.002) {
      float ba = acos(clamp(-dot(d, sd), -1.0, 1.0)) * 57.29578;
      vec3 bow = skBow((ba - 39.9) / 2.9) * 0.85 + skBow((54.4 - ba) / 4.2) * 0.26;
      float inner = 1.0 - smoothstep(30.0, 41.0, ba), gap = smoothstep(42.4, 43.4, ba) * (1.0 - smoothstep(49.4, 51.0, ba));
      float bk = uBow * smoothstep(-0.02, 0.05, d.y);
      bowC = bow * bk * 0.36 * (0.5 + 0.5 * uSunCol);
      c = c * (1.0 - gap * 0.09 * bk) + bowC + c * inner * smoothstep(12.0, 38.0, ba) * 0.1 * bk;
    }

    // unter der geschlossenen Sturmdecke ist auch der Himmel dahinter grau: ihre Risse zeigen höhere Wolken, nie Himmelsblau
    if (uDeckK.x > 0.001) c = mix(c, dot(c, vec3(0.2126, 0.7152, 0.0722)) * vec3(0.80, 0.86, 0.94), uDeckK.x * 0.92);

    // --- Wolken ---
    float cloudA = 0.0, cloudG = 0.45;
    vec3 lining = vec3(0.0);
    if (d.y > -0.01 && uCloudQ > 0.5) {
      vec4 k = mix(skCloudAt(d, uCloudA, uCloudShift.xy), skCloudAt(d, uCloudB, uCloudShift.zw), uCloudMix);
      if (k.a > 0.004) {
        float near = clamp(k.b / k.a, 0.0, 1.0), fz = 0.0;
        cloudG = mix(0.45, k.g, k.a);
        // feine Zerfaserung der Ränder in voller Bildauflösung (nur nah, sonst feiner als ein Bildpunkt)
        if (uCloudQ > 4.5) {
          float ts = skShell(d.y, 1350.0);
          vec3 q = vec3(d.x * ts + uCloudOrg.x, 1350.0, d.z * ts + uCloudOrg.y);
          float n = textureLod(uCloudN3, q * ${(60 / CLOUD_LAYER.tile).toExponential(8)}, 0.0).g * 0.6 + textureLod(uCloudN3, q * ${(185 / CLOUD_LAYER.tile).toExponential(8)}, 0.0).b * 0.4;
          fz = (n - 0.6) * smoothstep(0.35, 0.8, near);
          float edge = 4.0 * k.a * (1.0 - k.a);
          float a2 = clamp(k.a + (n - 0.62) * edge * 0.85 * smoothstep(0.35, 0.8, near), 0.0, 1.0);
          k *= a2 / k.a;
        }
        // im echten Nebel verschwimmen die Wolken, statt mit hellen Rändern herauszustechen
        k *= 1.0 - 0.85 * fogK;
        // Ultimate: die Wolkendecke reißt über der Figur auf (Loch mit leuchtendem Saum)
        k *= 1.0 - uRift.w * smoothstep(0.86, 0.965, dot(d, uRift.xyz));
        float a = k.a;
        // Zeichnung: besonnte Köpfe heller, Schattenseiten tiefer; dazu das feine Relief in voller Bildauflösung
        {
          float kr = k.r / max(a, 1e-3), kg = k.g / max(a, 1e-3);
          k.r *= (0.60 + 0.54 * smoothstep(0.06, 0.56, kr)) * (1.0 + 0.3 * fz);
          k.g *= (0.70 + 0.36 * smoothstep(0.12, 0.8, kg)) * (1.0 + 0.3 * fz);
        }
        // Vorwärtsstreuung: dünne, durchleuchtete Ränder an Sonne oder Mond glühen (Silbersaum)
        vec3 ld = uSunVis > 0.02 ? sd : uMoonDir;
        float cl = 1.0 - dot(d - ld, d - ld) * 0.5;
        float vis = max(uSunVis, uMoonVis * 0.55 * uMoonL.w);
        float fwd = pow(max(cl, 1e-4), 10.0), thin = 1.0 - smoothstep(0.25, 0.95, a);
        // Gegenlicht: der dichte Kern steht als Schattenriss vor der Sonne, nur der dünne Rand glüht
        float back = pow(max(cl, 1e-4), 4.0) * vis * smoothstep(0.5, 1.0, a);
        // Streuung nach Winkel: Wolken streuen nach vorn und ein wenig zurück. Quer und schräg zur Sonne glühen die Säume matter als dicht an ihr
        // (ringsum gleich helle Umrisse wirkten wie gemalt)
        float ct = 2.0 * cl - 1.0, phs = mix(1.0, 0.60 + 0.40 * smoothstep(0.25, -0.65, ct) + 0.40 * smoothstep(0.80, 0.985, ct), vis);
        vec3 lit = uCloudLit * (k.r * (0.96 * phs + 0.55 * fwd * vis) * (1.0 - 0.7 * back) + a * thin * fwd * vis * 0.8);
        vec3 shd = uCloudShade * (k.g * 0.95 + a * 0.24) * (1.0 - 0.42 * back);
        vec3 cc = (lit * mix(1.0, 0.42, uDark) + shd * mix(1.0, 0.4, uDark));
        // warme Unterseiten: tiefe Sonne und Lavaglut leuchten die Bäuche an
        // (nicht an der Gewitterwand: sie steht als dunkler Körper vor dem Abendlicht, nur ihre Ränder glühen)
        float wall = skFogBk.z * smoothstep(-0.2, 0.8, dot(d.xz, skFogBk.xy) / max(hl, 1e-3));
        // (erst kurz über der Kimm scheint die Sonne wirklich unter die Wolken; höher am Himmel wusch das Licht ihre Bäuche beige aus)
        float under = mix(0.22, 1.0, 1.0 - smoothstep(0.03, 0.2, sd.y));
        cc += uGlow * under * (k.r * 0.5 + max(a - k.g * 0.75, 0.0) * (0.10 + 0.5 * fwd)) * (1.0 - 0.8 * back) * (1.0 - 0.8 * wall) + uAshGlow * (a - k.g * 0.6) * 0.8;
        // Sturmdecke: durch die dünnen Risse sickert Tageslicht, die Rollen dazwischen bleiben schwarz – sonst ist der Orkanhimmel eine tote Fläche
        cc += uCloudShade * uDeckK.x * uDeckK.y * k.g;
        // Wetterleuchten: Blitze reißen Türme von innen auf
        float bo = uBolt.w * exp(-dot(d - uBolt.xyz, d - uBolt.xyz) * 9.0) + uGlow2.w * exp(-dot(d - uGlow2.xyz, d - uGlow2.xyz) * 16.0);
        cc += vec3(0.62, 0.72, 1.0) * (k.g * 0.75 + a * 0.25) * (bo * 1.6 + uFlash * 0.7);
        // Luftperspektive: ferne Bänke versinken im Dunst des Horizonts
        cc = mix(hz * a, cc, pow(max(near, 1e-4), 0.8));
        // der Bogen steht im Regen VOR den fernen Wolken
        c = c * (1.0 - a) + cc + bowC * a * 0.55;
        cloudA = a;
        lining = uSunCol * a * thin * pow(max(cs, 1e-4), 90.0) * uSunVis * 1.1;
      }
    }
    // Echter Nebel verschluckt auch den Himmel: von unten nach oben in die Nebelfarbe (die Sonne bleibt als heller Fleck)
    c = mix(c, hz, fogK * (1.0 - 0.4 * y));
    // Unter dem Horizont: der Abgrund hinter dem Weltrand
    if (d.y < 0.0) c = mix(hz, hz * 0.3, clamp(-d.y * 3.0, 0.0, 1.0));

    // Der Himmel bleibt unter der Bloom-Schwelle (4.4C), mit weicher Schulter statt hartem Anschlag: nur Sonne, Mond, Blitz leuchten nach
    float skL = dot(c, vec3(0.2126, 0.7152, 0.0722)), kn = uSkyCap * 0.72;
    if (skL > kn) c *= (kn + (uSkyCap - kn) * (1.0 - exp(-(skL - kn) / (uSkyCap - kn)))) / skL;

    float clear = pow(max(1.0 - cloudA, 0.0), 1.6) * (1.0 - uFogK * 0.9);
    // --- Sonnenscheibe: messerscharfe Kante, darum Glutsaum, Korona und weiter Schein ---
    {
      float rs = ${DISC.sun.toFixed(4)} * uDiscK;
      float disc = 1.0 - smoothstep(rs - px * 0.6, rs + px * 0.6, as);
      float limb = sqrt(max(1.0 - as * as / max(rs * rs, 1e-8), 0.0));
      float veil = pow(max(1.0 - cloudA, 0.0), 5.0) * (1.0 - uFogK * 0.9);
      // frei: Schein ab dem Scheibenrand; verdeckt: ein weicher Lichtfleck ohne runde Kante
      float o = mix(as * 0.8, max(as - rs, 0.0), veil);
      vec3 cor = uSunCol * (exp(-o * 210.0) * 0.95 + exp(-o * 62.0) * 0.34 + exp(-o * 19.0) * 0.12);
      // hinter einer Wolke verschwindet die scharfe Scheibe viel früher als ihr weicher Schein
      c += (mix(uSunCol, vec3(1.0, 0.97, 0.9), 0.35) * disc * (3.6 + 3.4 * limb) * veil + cor * mix(clear, clear * (1.0 - disc), veil)) * uSunVis * smoothstep(-0.012, 0.0, d.y + px);
      c += lining * (1.0 - uFogK);
    }
    // --- Mond: Relief aus Kratern und Meeren, beleuchtet nach der Phase, dazu der aschgraue Erdschein ---
    if (moonIn > 0.0) {
      vec3 mr = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir)), mu = cross(uMoonDir, mr);
      vec2 q = vec2(dot(d - uMoonDir, mr), dot(d - uMoonDir, mu)) / rm;
      float z = sqrt(max(1.0 - dot(q, q), 0.0));
      vec4 mt = textureLod(uMoonTex, q * 0.5 + 0.5, max(0.0, log2(128.0 * px / rm)));
      vec3 mn = normalize(vec3(q, z) + vec3((mt.xy - 0.5) * 2.4, 0.0));
      float ml = dot(mn, uMoonL.xyz), mg = dot(vec3(q, z), uMoonL.xyz);
      float lm = smoothstep(-0.03, 0.10, mg) * clamp(0.25 + ml * 1.05, 0.0, 1.2);
      vec3 mc = mix(vec3(0.62, 0.68, 0.80), vec3(1.0, 0.985, 0.95), mt.z) * (0.16 + 0.92 * mt.z * mt.z) * lm * 1.02 + vec3(0.020, 0.028, 0.045) * (0.4 + mt.z);
      // tief über dem Wasser schluckt der Dunst das Blau (großer Bernsteinmond), am hellen Dämmerungshimmel bleibt er blass; der Himmel davor leuchtet mit
      float mh = exp(-max(uMoonDir.y, 0.0) * 7.0);
      mc *= mix(vec3(1.0), vec3(0.92, 0.60, 0.36), mh * 0.85) * (1.0 - 0.5 * smoothstep(0.04, 0.4, dot(c, vec3(0.2126, 0.7152, 0.0722))));
      c = mix(c, c * 0.8 + mc, moonIn * uMoonVis * clear);
    }
    // Wetterleuchten: der Blitz zeigt die Gestalt der Wolkendecke (auch hinter Regendunst) und ist um den Einschlag am hellsten – kein glattes Weiß
    c += vec3(0.66, 0.76, 1.0) * uFlash * (0.07 + 0.72 * cloudG * cloudG + 0.5 * step(0.001, uBolt.w) * exp(-dot(d - uBolt.xyz, d - uBolt.xyz) * 5.0));
    if (uRift.w > 0.0) {
      // Saum der Öffnung und der Lichtschacht in ihrer Mitte (darf über die Bloom-Schwelle: die Aura soll leuchten)
      float rd = dot(d, uRift.xyz);
      c += uRiftCol * uRift.w * (smoothstep(0.84, 0.9, rd) - smoothstep(0.9, 0.95, rd)) * 1.3;
      c += uRiftCol * uRift.w * smoothstep(0.975, 0.999, rd) * 0.9;
    }
    // Nebelbänke und Regenvorhänge ferner Wetterzellen liegen vor dem Himmel
    vec4 bk = skFogBanks(uCamW, d, 1.0e5);
    c = c * bk.a + bk.rgb;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Mondoberfläche (256², Scheibenkoordinaten): xy = Neigung (0,5 = eben), z = Albedo. Krater mit Wall und Strahlen, dunkle Mare – einmal auf der
 * CPU gerechnet (≈ 10 ms), deterministisch.
 */
export function moonSurface(n = 256): Uint8Array {
  const rnd = seeded(4711);
  const h = new Float32Array(n * n), alb = new Float32Array(n * n).fill(0.8);
  const blob = (cx: number, cy: number, r: number, f: (q: number, i: number) => void) => {
    const x0 = Math.max(0, Math.floor((cx - r) * n)), x1 = Math.min(n - 1, Math.ceil((cx + r) * n)), y0 = Math.max(0, Math.floor((cy - r) * n)), y1 = Math.min(n - 1, Math.ceil((cy + r) * n));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const q = Math.hypot((x + 0.5) / n - cx, (y + 0.5) / n - cy) / r;
      if (q < 1) f(q, y * n + x);
    }
  };
  // Mare: weiche, verschmolzene dunkle Becken auf der linken und oberen Hälfte
  const SEAS: [number, number, number, number][] = [[0.34, 0.66, 0.17, 0.42], [0.55, 0.70, 0.12, 0.36], [0.67, 0.60, 0.11, 0.38], [0.26, 0.48, 0.2, 0.34], [0.73, 0.47, 0.09, 0.3], [0.42, 0.36, 0.13, 0.28], [0.18, 0.62, 0.12, 0.26], [0.82, 0.62, 0.05, 0.4]];
  for (const [cx, cy, r, k] of SEAS) for (let s = 0; s < 5; s++) {
    const a = rnd() * 6.28, o = r * 0.45 * rnd();
    blob(cx + Math.cos(a) * o, cy + Math.sin(a) * o, r * (0.7 + rnd() * 0.5), (q, i) => { alb[i] -= k * 0.32 * (1 - q * q * q) * (1 - q * 0.4); });
  }
  // Krater: viele kleine, wenige große; Schüssel mit Wall, junge mit hellem Auswurf und Strahlen
  for (let c = 0; c < 420; c++) {
    const r = 0.006 + 0.055 * Math.pow(rnd(), 5.5), a = rnd() * 6.28, d = Math.sqrt(rnd()) * 0.5, cx = 0.5 + Math.cos(a) * d, cy = 0.5 + Math.sin(a) * d, young = rnd() < 0.14;
    blob(cx, cy, r * 1.6, (q, i) => {
      const u = q * 1.6;
      h[i] += r * 9 * (u < 1 ? u * u * 1.35 - 1.05 : 0.3 * Math.exp(-(u - 1) * 6));
      alb[i] += u < 1 ? -0.03 : 0.05 * (1.6 - u);
    });
    if (young && r > 0.009) blob(cx, cy, r * 6, (q, i) => { alb[i] += 0.16 * (1 - q) * (1 - q); });
  }
  const ray = (cx: number, cy: number, len: number, count: number) => {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * 6.283 + rnd() * 0.4, L = len * (0.45 + 0.55 * rnd());
      for (let s = 0; s < 60; s++) { const t = s / 60; blob(cx + Math.cos(a) * L * t, cy + Math.sin(a) * L * t, 0.008 + 0.006 * t, (q, i) => { alb[i] += 0.035 * (1 - q) * (1 - t); }); }
    }
  };
  ray(0.46, 0.16, 0.5, 11); ray(0.3, 0.52, 0.16, 8);
  const out = new Uint8Array(n * n * 4);
  const at = (x: number, y: number) => h[Math.min(n - 1, Math.max(0, y)) * n + Math.min(n - 1, Math.max(0, x))];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4, gx = at(x - 1, y) - at(x + 1, y), gy = at(x, y - 1) - at(x, y + 1);
    out[i] = Math.max(0, Math.min(255, 127.5 + gx * 520)); out[i + 1] = Math.max(0, Math.min(255, 127.5 + gy * 520));
    out[i + 2] = Math.max(0, Math.min(255, alb[y * n + x] * 255)); out[i + 3] = 255;
  }
  return out;
}

/** Abstand der Sonnenscheibe zur Kamera – innerhalb der Kamera-Fernebene (CAMERA_PLANES.far), sonst würde sie abgeschnitten */
const SUN_DIST = 900;
/** Lichtquelle der Bildraum-Strahlen: etwas größer als die gezeichnete Scheibe */
const SUN_RADIUS = 0.026 * SUN_DIST;
const colors = (n: number) => Array.from({ length: n }, () => new Color());

export class Sky {
  readonly dome: Mesh;
  readonly sunMesh: Mesh;
  /** Plastische Wolken (Update 6.0): Panorama aus einem Strahlenmarsch, je Bild eine Kachel */
  readonly clouds = new CloudPass();
  readonly skyU = {
    /** Farbverlauf zur Sonne hin und auf der Gegenseite (je fünf Höhen, `SKY_STOPS`) */
    uSkyA: { value: colors(5) },
    uSkyB: { value: colors(5) },
    uZenith: { value: new Color() },
    uHorizon: { value: new Color() },
    /** Grundfarbe des Nebels (wie `Fog.color`): der Dunst am Horizont rechnet damit */
    uFogCol: { value: new Color() },
    uSunDir: { value: new Vector3(0, 1, 0) },
    uSunCol: { value: new Color() },
    uMoonDir: { value: new Vector3(0, -1, 0) },
    uGlow: { value: new Color() },
    uStars: { value: 0 },
    uStarRot: { value: new Matrix3() },
    uTime: { value: 0 },
    uFlash: { value: 0 },
    uSunVis: { value: 1 },
    uMoonVis: { value: 0 },
    /** Mondphase: Lichtrichtung in Scheibenkoordinaten (x rechts, y oben, z zum Betrachter) und Helligkeit */
    uMoonL: { value: new Vector4(0, 0, 1, 1) },
    uMoonTex: { value: null as unknown as DataTexture },
    uGrey: { value: 0 },
    /** Wie schnell der Dunst über dem Horizont ausdünnt (je Einheit Sinus der Höhe) */
    uHazeH: { value: 26 },
    /** Größe von Sonne und Mond (tief über dem Wasser größer) */
    uDiscK: { value: 1 },
    /** Wolkengüte (4 = ohne Rand-Zerfaserung, 5 Hoch, 6 Ultra) */
    uCloudQ: { value: 5 },
    /** Zirren 0 … 1, Lichtfächer 0 … 1, Regenbogen 0 … 1 */
    uCirrus: { value: 0.5 },
    uGodK: { value: 0 },
    uBow: { value: 0 },
    /** Wetterleuchten: Richtung (xyz) und Stärke (w) des letzten Blitzes in den Wolken */
    uBolt: { value: new Vector4(0, 1, 0, 0) },
    /** Nebelform 0 … 1 (wie Fog.near): echter Nebel graut den Himmel ein */
    uFogK: { value: 0 }, uDeckK: { value: new Vector2(0, 1) }, uGlow2: { value: new Vector4(0, 0.2, 1, 0) },
    /** Höchste Helligkeit des Himmels (ohne Sonnen- und Mondscheibe): bleibt unter der Bloom-Schwelle (4.4C) */
    uSkyCap: { value: RENDER_LOOK.skyCap },
    /** Wolken-Teilung (4.6B): Richtung zur Öffnung (xyz) und Stärke (w), Farbe des Saums */
    uRift: { value: new Vector4(0, 1, 0, 0) },
    uRiftCol: { value: new Color(1, 0.9, 0.6) },
    uCamW: { value: new Vector3() },
  };
  /** Wolken: Zug, Farben und Dunkelheit (die Umgebung schreibt sie je Bild) */
  readonly cloudU = {
    uWind: { value: new Vector2(3, 1) },
    uLit: { value: new Color(1, 1, 1) },
    uShade: { value: new Color(0.7, 0.75, 0.85) },
    uDark: { value: 0 },
    /** Ascheschein der Regions-Atmosphäre (Lavaglut von unten), 4.4C */
    uAshGlow: { value: new Color(0, 0, 0) },
  };

  constructor(scene: Scene) {
    const mt = markShared(new DataTexture(moonSurface(), 256, 256, RGBAFormat));
    mt.generateMipmaps = true; mt.minFilter = LinearMipmapLinearFilter; mt.magFilter = LinearFilter; mt.needsUpdate = true;
    this.skyU.uMoonTex.value = mt;
    this.dome = new Mesh(
      new SphereGeometry(1000, 32, 16),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        // Wolkenfarben teilt der Himmel mit dem Weltrand, die Panoramen kommen aus dem Wolken-Durchgang, der Dunst aus dem Nebel
        uniforms: { ...this.skyU, ...fogShared, ...this.clouds.u, uCloudLit: this.cloudU.uLit, uCloudShade: this.cloudU.uShade, uDark: this.cloudU.uDark, uAshGlow: this.cloudU.uAshGlow },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = position;
            vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_Position = p.xyww;
          }`,
        fragmentShader: SKY_FRAG,
      }),
    );
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    // Lichtquelle der Bildraum-Strahlen (render/renderer.ts). Die sichtbare Scheibe zeichnet der Himmel selbst, hinter seinen Wolken – im
    // Hauptbild schreibt diese Kugel deshalb keine Farbe.
    const sm = new MeshBasicMaterial({ color: new Color(6, 5.2, 4), transparent: true, depthWrite: false, fog: false });
    this.sunMesh = new Mesh(new SphereGeometry(SUN_RADIUS, 24, 12), sm);
    this.sunMesh.frustumCulled = false;
    this.sunMesh.renderOrder = -9;
    this.sunMesh.onBeforeRender = (_r, sc) => { sm.colorWrite = sc !== scene; };
    scene.add(this.sunMesh);
  }

  /** Jeden Frame: Himmel und Sonne um die Kamera zentrieren */
  follow(camPos: Vector3, sunDir: Vector3, sunVisible: number) {
    this.dome.position.copy(camPos);
    this.skyU.uCamW.value.copy(camPos);
    this.sunMesh.position.copy(camPos).addScaledVector(sunDir, SUN_DIST);
    this.sunMesh.visible = sunVisible > 0.05;
    (this.sunMesh.material as MeshBasicMaterial).opacity = sunVisible;
  }
}
