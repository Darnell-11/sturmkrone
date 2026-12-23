import {
  Data3DTexture,
  DataTexture,
  LinearFilter,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  ClampToEdgeWrapping,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGL3DRenderTarget,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { CLOUD_LAYER } from '../data/skyLook';
import { buildCoverField, COVER } from './cloudField';
import { markShared } from './dispose';

/**
 * Update 6.0 (1.2): plastische Wolken. Ein echter Strahlenmarsch durch eine gewölbte Wolkenschicht (Perlin-Worley-Rauschen, Eigenschatten in
 * Richtung Sonne oder Mond, Gewittertürme und Wolkenwände an ihrem echten Ort) – aber nicht je Bild, sondern Kachel für Kachel in ein
 * Himmels-Panorama. Zwei fertige Panoramen blenden ineinander, die Lesestelle wandert mit Wind und Kamera; je Bild kostet das eine Kachel
 * (≈ 0,1 – 0,2 ms). Ein Programm mit drei Betriebsarten: 0 = Rauschen anlegen (einmal), 1 = Wolken, 2 = Lichtstrahlen (God-Rays) aus den Lücken.
 *
 * Panorama: u = Richtung rundum, v = Wurzel der Höhe (am Horizont feiner). Kanäle: R direktes Licht, G Himmelslicht (Kuppe hell, Basis dunkel),
 * B Nähe (1 nah … 0 im Dunst), A Deckung; alles mit der Deckung vormultipliziert.
 */

const TILE = CLOUD_LAYER.tile;
/** Zahl als GLSL-Text: feste und wissenschaftliche Schreibweise (kleine Kehrwerte nie mit fester Stellenzahl runden) */
const F = (n: number) => n.toFixed(4);
const E = (n: number) => n.toExponential(8);

/** Höhe → v und zurück (gleich im Himmels-Shader und hier) */
export const PANO_GLSL = /* glsl */ `
  vec2 skPanoUv(vec3 d) { return vec2(atan(d.z, d.x) * 0.15915494 + 0.5, sqrt(max(d.y + 0.02, 0.0) / 1.02)); }
  vec3 skPanoDir(vec2 uv) {
    float y = uv.y * uv.y * 1.02 - 0.02, a = (uv.x - 0.5) * 6.2831853, r = sqrt(max(1.0 - y * y, 0.0));
    return vec3(cos(a) * r, y, sin(a) * r);
  }
  // Weg zur Wolkenschale in der Höhe H (gewölbte Schale: Wolkenbänke reichen bis an den Horizont)
  float skShell(float y, float H) {
    float b = ${F(CLOUD_LAYER.shell)} * y, q = 2.0 * ${F(CLOUD_LAYER.shell)} * H + H * H;
    float s = sqrt(max(b * b + q, 0.0));
    return b >= 0.0 ? q / max(b + s, 1.0) : s - b;
  }
`;

const FRAG = /* glsl */ `
  precision highp sampler3D;
  uniform float uMode, uSlice, uSeed;
  uniform vec2 uRes;
  uniform sampler3D uN3;
  uniform sampler2D uCov, uPrev;
  uniform vec3 uLight;
  uniform vec4 uCloudP;   // Schwelle, Dichte, Höhe der Wolken über der Basis (m), höchste Kante (m)
  uniform vec2 uOff;
  uniform vec4 uBank;     // Richtung x, z, Stärke, Mindestabstand
  uniform vec4 uCell[4];  // dx, dz, Halbmesser, Stärke
  uniform vec2 uDeck;     // tiefe Sturmdecke 0 … 1, tiefster Punkt der Rollen unter der Basis (m)
  ${PANO_GLSL}

  // ---- kachelbares Rauschen (Betriebsart 0) ----
  vec3 h33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  float worley(vec3 p, float per) {
    p *= per; vec3 id = floor(p), f = fract(p); float m = 1.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 o = vec3(float(x), float(y), float(z));
      vec3 q = o + h33(mod(id + o, per) + 7.0) - f;
      m = min(m, dot(q, q));
    }
    return 1.0 - sqrt(m);
  }
  float grad(vec3 id, vec3 f, float per) { vec3 g = h33(mod(id, per) + 41.0) * 2.0 - 1.0; return dot(g, f); }
  float perlin(vec3 p, float per) {
    p *= per; vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = mix(mix(grad(i, f, per), grad(i + vec3(1,0,0), f - vec3(1,0,0), per), u.x), mix(grad(i + vec3(0,1,0), f - vec3(0,1,0), per), grad(i + vec3(1,1,0), f - vec3(1,1,0), per), u.x), u.y);
    float b = mix(mix(grad(i + vec3(0,0,1), f - vec3(0,0,1), per), grad(i + vec3(1,0,1), f - vec3(1,0,1), per), u.x), mix(grad(i + vec3(0,1,1), f - vec3(0,1,1), per), grad(i + vec3(1,1,1), f - vec3(1,1,1), per), u.x), u.y);
    return mix(a, b, u.z);
  }
  vec4 makeNoise(vec3 p) {
    float w1 = worley(p, 4.0), w2 = worley(p, 8.0), w3 = worley(p, 16.0), w4 = worley(p, 32.0);
    float pf = perlin(p, 4.0) * 0.55 + perlin(p, 8.0) * 0.28 + perlin(p, 16.0) * 0.14;
    float pn = clamp(pf * 1.9 + 0.5, 0.0, 1.0);
    float wf = w1 * 0.6 + w2 * 0.27 + w3 * 0.13;
    // Perlin-Worley: runde, quellende Ballen mit zusammenhängenden Formen
    float pw = clamp((pn - (wf - 1.0)) / (2.0 - wf), 0.0, 1.0);
    // auf den ganzen Bereich gestreckt (gemessen lagen die Werte zwischen 0,45 und 0,85: die Wolken wurden glatte Kissen)
    pw = clamp((mix(pw, wf, 0.45) - 0.4) / 0.42, 0.0, 1.0);
    return vec4(pw, w2 * 0.6 + w3 * 0.27 + w4 * 0.13, w3 * 0.65 + w4 * 0.35, pn);
  }

  // ---- Wolkendichte ----
  // Unterseite: hängende Ballen in drei Größen (1 300, 370 und 90 m) statt einer ebenen Platte; 0 = tiefster Punkt, 1 = Rinne dazwischen.
  // Die Rollen der Sturmdecke liegen quer zum Feld (Gitterrichtungen (4, 2) und (−1, 2): kachelbar, rund 0,9 × 1,8 km), leicht verschlungen
  vec2 belly(vec2 q) {
    vec2 g = q + uOff;
    vec4 a = textureLod(uN3, vec3(g * ${E(3 / TILE)}, 0.37), 0.0);
    vec4 b = textureLod(uN3, vec3(g.yx * ${E(11 / TILE)}, 0.71), 0.0);
    float n = 1.0 - clamp(a.r * 0.46 + a.b * 0.16 + b.r * 0.26 + b.b * 0.12, 0.0, 1.0);
    float r = 0.0;
    if (uDeck.x > 0.001) {
      vec2 w = g + (vec2(a.a, a.g) - 0.5) * 900.0;
      vec4 e = textureLod(uN3, vec3(dot(w, vec2(4.0, 2.0)) * ${E(1 / TILE)}, 0.19, dot(w, vec2(-1.0, 2.0)) * ${E(1 / TILE)}), 0.0);
      r = clamp(e.r * 0.7 + e.a * 0.45 - 0.08, 0.0, 1.0);
    }
    return vec2(n, r);
  }
  // x = Bedeckung an dieser Säule (≤ 0 leer), y = Höhe der Säule über der Basis (m), z = Zuschlag Regendunkel, w = Höhe ihrer Unterseite (m)
  vec4 column(vec2 q) {
    float w = textureLod(uCov, (q + uOff) * ${E(1 / TILE)}, 0.0).r;
    float w2 = textureLod(uCov, (q.yx + uOff.yx) * ${E(3 / TILE)} + 0.31, 0.0).r;
    float c = (w - uCloudP.x) / max(1.0 - uCloudP.x, ${F(COVER.span)});
    // Kuppel: am Rand steil, zur Mitte hoch, jede Wolke mit eigener Wuchshöhe
    float top = mix(230.0, uCloudP.z * (0.62 + 0.75 * w2), smoothstep(0.0, mix(0.95, 0.66, smoothstep(0.55, 0.85, uCloudP.x)), c));
    // Über dem Betrachter wächst eine Wolke im Bild zum Scheitel hin in die Länge (Unterkante 900 m, Kopf bei 2 300 m: aus 1 200 m Abstand reicht
    // ein 500 m breiter Turm von 37 bis 62 Grad). Nahe Wolken bleiben darum flacher und zeigen ihren runden Bauch, in der Ferne türmen sie sich
    top *= mix(0.4, 1.0, smoothstep(1300.0, 6500.0, length(q)));
    float dark = 0.0;
    if (uBank.z > 0.001) {
      float l = length(q);
      float b = uBank.z * smoothstep(-0.15, 0.7, dot(q / max(l, 1.0), uBank.xy)) * smoothstep(uBank.w, uBank.w * 2.6, l);
      c = max(c, (b - 0.32 + (w - 0.5) * 0.5) * 1.6);
      top = max(top, b * (1700.0 + 1500.0 * w));
      dark = b;
    }
    for (int i = 0; i < 4; i++) {
      vec4 e = uCell[i];
      if (e.w <= 0.001) continue;
      float d = length(q - e.xy) / e.z;
      if (d > 1.9) continue;
      float k = e.w * (1.0 - smoothstep(0.75, 1.75, d + (w - 0.5) * 0.7));
      c = max(c, k * 1.25 - 0.12);
      // Turm in der Mitte, zum Rand flacher
      top = max(top, k * (900.0 + 2000.0 * (1.0 - smoothstep(0.0, 1.1, d))));
      dark = max(dark, k);
    }
    if (c <= 0.0 && uDeck.x <= 0.001) return vec4(c, top, dark, 0.0);
    vec2 u = belly(q);
    float low = min(170.0, top * 0.34) * u.x;
    if (uDeck.x > 0.001) {
      // geschlossene Decke: Rollen hängen tief, dazwischen dünne, hellere Risse
      float k = uDeck.x * smoothstep(0.18, 0.62, u.y + (w - 0.5) * 0.25);
      // (die Risse sind dünne Stellen, keine Löcher: bei voller Decke steht nirgends blauer Himmel)
      c = max(c, uDeck.x * (0.56 + 0.5 * u.y));
      top = max(top, uDeck.x * (420.0 + 1150.0 * u.y * u.y));
      low = mix(low, 150.0 * u.x - uDeck.y * (0.25 + 0.75 * k) * u.y, uDeck.x);
      dark = max(dark, uDeck.x * (0.5 + 0.38 * k));
    }
    return vec4(c, top, dark, low);
  }
  // Verwirbelung der Säulen mit der Höhe: Türme lehnen und quellen, statt als senkrechte Wände zu enden (die Basis bleibt liegen)
  vec2 bend(vec3 p, float h) {
    vec3 q = vec3(p.x + uOff.x, h * 1.1, p.z + uOff.y) * ${E(3 / TILE)};
    vec2 w = vec2(textureLod(uN3, q + 0.21, 0.0).a, textureLod(uN3, q.zyx + 0.67, 0.0).a) - 0.5;
    // zweite, kleinere Lage (Ballen von 150 bis 400 m), die sich schon über wenige Dutzend Meter Höhe ändert: ohne sie endeten nahe Wolken in glatten,
    // senkrechten Schnittflächen (Bedeckung und Wuchshöhe gelten je Säule), im Mond- und Seitenlicht wie mit dem Messer abgeschnitten
    vec4 v = textureLod(uN3, vec3(p.x + uOff.x, h * 1.7, p.z + uOff.y) * ${E(9 / TILE)} + 0.43, 0.0);
    float l = length(p.xz);
    return w * (170.0 + 430.0 * smoothstep(30.0, 900.0, h) * smoothstep(1500.0, 6500.0, l)) + (vec2(v.r, v.a) - 0.5) * mix(330.0, 240.0, smoothstep(1500.0, 6500.0, l)) * smoothstep(10.0, 170.0, h);
  }
  // Relief an der zuletzt gelesenen Stelle (0 Furche … 1 Ballen): die Furchen bekommen weniger Himmelslicht, sonst sind Wolken im Gegenlicht flach
  float skEr = 0.6;
  float dens(vec3 p, float h, vec4 col, bool fine, float detail) {
    float hn = (h - col.w) / max(col.y - col.w, 1.0);
    if (hn <= 0.0 || hn >= 1.0) return 0.0;
    // große Ballen, quellende Köpfe darauf; der Lagenversatz mit der Höhe bricht senkrechte Wände
    float lean = smoothstep(1500.0, 6500.0, length(p.xz));
    vec3 q = vec3(p.x + uOff.x + h * 0.35 * lean, h * 1.15, p.z + uOff.y - h * 0.22 * lean);
    vec4 n = textureLod(uN3, q * ${E(6 / TILE)}, 0.0);
    // nahe, flachere Wolken bekommen kleinere Ballen und stärker ausgefressene Ränder (sonst wirken sie wie glatter Zuckerguss)
    float nah = 1.0 - lean;
    float shape = n.r * (0.54 - 0.22 * nah) + n.g * (0.3 + 0.1 * nah) + n.b * (0.16 + 0.12 * nah);
    // zu den Köpfen hin wird das Rauschen ruhiger: runde Kuppen statt Zinnen und einzelner Krümel darüber
    shape = mix(shape, 0.56, smoothstep(0.45, 1.0, hn) * (0.62 - 0.3 * nah));
    // flache Basis, nach oben immer weniger Fülle: Ballen türmen sich, statt als Kissen zu enden
    // (zum Rand hin schnell geschlossen: ein breiter dünner Saum zerfiel in einzelne Fetzen)
    float cov = smoothstep(-0.03, mix(0.74, 0.46, smoothstep(0.55, 0.85, uCloudP.x)), col.x) * (0.55 * smoothstep(0.0, 0.05, hn) + 0.45 * smoothstep(0.02, 0.2, hn)) * pow(max(1.0 - hn, 1e-4), 0.45);
    // ferne Ränder: wo die Säule kaum gefüllt ist, zählt das Ballenrauschen weniger – sonst zerfällt der Saum in lauter einzelne Krümel
    shape = mix(shape, 0.54, 0.5 * lean * (1.0 - smoothstep(0.34, 0.72, cov)));
    // nahe Wolken laufen weich aus (dünner, fasriger Saum), ferne stehen scharf vor dem Himmel
    float d = clamp((shape - (1.0 - cov)) / mix(0.28, 0.47, nah), 0.0, 1.0);
    if (d <= 0.0) return 0.0;
    float d0 = d;
    if (fine) {
      vec4 m = textureLod(uN3, q.zxy * ${E(19 / TILE)} + 0.37, 0.0);
      vec4 m2 = textureLod(uN3, q * ${E(47 / TILE)} + 0.11, 0.0);
      float er = m.g * 0.54 + mix(0.62, m2.g, detail) * 0.46;
      // nah eine weitere, handgroße Lage (15 bis 4 m): Ränder und Bäuche zerfasern, statt als glatte Kissen zu stehen
      if (nah > 0.05) er = mix(er, er * 0.68 + textureLod(uN3, q.yzx * ${E(131 / TILE)} + 0.53, 0.0).g * 0.32, nah * detail);
      skEr = er;
      // unten fasrig, oben blumenkohlartig; dichte Kerne bleiben unangetastet
      er = mix(1.0 - er, er, clamp(hn * 5.0, 0.0, 1.0));
      d = clamp((d - (1.0 - er) * (1.12 + 0.3 * nah) * (1.0 - d * 0.45)) / mix(0.4, 0.54, nah), 0.0, 1.0);
      d = mix(d, d * d * (3.0 - 2.0 * d), nah);
      // was schon vor dem Ausfressen kaum noch Wolke war, bleibt nicht als einzelner Krümel über den Köpfen stehen
      d *= smoothstep(0.08, 0.40, d0);
    }
    return d * (0.6 + 0.4 * hn);
  }
  float hgt(vec3 p) { return p.y + dot(p.xz, p.xz) * ${(0.5 / CLOUD_LAYER.shell).toExponential(6)} - ${F(CLOUD_LAYER.base)}; }

  vec4 clouds(vec3 rd, float jit) {
    if (rd.y < -0.012) return vec4(0.0);
    float t = skShell(rd.y, ${F(CLOUD_LAYER.base)} - uDeck.y * uDeck.x);
    float t1 = min(skShell(rd.y, uCloudP.w), ${F(CLOUD_LAYER.far)});
    if (t >= t1) return vec4(0.0);
    float T = 1.0, dl = 0.0, am = 0.0, near = 0.0, fine = 0.0;
    bool inside = false;
    float fw = pow(max(dot(rd, uLight), 1e-4), 5.0);
    vec3 ao = normalize(vec3(-rd.x, 0.95 - rd.y, -rd.z));
    t += jit * max(38.0, t * 0.011);
    for (int i = 0; i < 240; i++) {
      if (t > t1 || T < 0.015) break;
      float st0 = max(38.0, t * 0.011), st = fine > 0.0 ? st0 * 0.3 : st0;
      vec3 p = rd * t;
      float h = hgt(p);
      vec2 bw = bend(p, h);
      vec4 col = column(p.xz + bw);
      if (col.x <= 0.02) { inside = false; fine = 0.0; t += st0 * 2.2; continue; }
      float dk = 1.0 - smoothstep(4500.0, 11000.0, t);
      float d = dens(p, h, col, true, dk);
      if (d <= 0.004 && fine <= 0.0) inside = false;
      // erste Berührung: einen Schritt zurück und die Oberfläche fein suchen – scharfe, plastische Ränder ohne Streifenmuster
      if (d > 0.004 && !inside) { inside = true; fine = 9.0; t -= st0 * 0.95; continue; }
      if (fine > 0.0) fine -= 1.0;
      if (d > 0.004) {
        float cv = smoothstep(0.38, 0.74, skEr);
        // Eigenschatten: fünf wachsende Schritte zum Licht, mehrfache Streuung als drei Stufen
        float od = 0.0, ls = 26.0;
        vec3 lp = p;
        for (int j = 0; j < 5; j++) {
          lp += uLight * ls;
          float lh = hgt(lp);
          if (lh < uCloudP.w) { vec4 lc = column(lp.xz + bw); if (lc.x > 0.0) od += dens(lp, lh, lc, j < 2, dk) * ls; }
          ls *= 2.1;
        }
        od *= uCloudP.y;
        float lt = exp(-od) * 0.66 + exp(-od * 0.3) * 0.25 + exp(-od * 0.08) * 0.09;
        float a = 1.0 - exp(-d * uCloudP.y * st);
        // Pulver-Effekt: dünne Säume dunkler, Ballen bekommen Kontur – nur gegen die Sonne glühen die Ränder (rundum gleich helle Säume wirkten gemalt)
        float pw = mix(0.34 + 0.66 * (1.0 - exp(-d * 4.2)), 1.0, fw);
        // Himmelslicht kommt von oben: je mehr Wolke darüber liegt, desto dunkler der Bauch – Ränder und Risse bleiben hell
        float hn = clamp((h - col.w) / max(col.y - col.w, 1.0), 0.0, 1.0);
        float over = max(col.y - h, 0.0) * clamp(col.x * 1.6, 0.0, 1.0) * uCloudP.y;
        float amb = mix(0.22 + 0.78 * hn * hn, 0.1 + 0.9 * exp(-over * 0.105), 0.72);
        // Sturmdecke: von unten zählt nur, wie dick sie über dieser Stelle ist – dünne Risse lassen Licht durch, die Rollen bleiben dunkel
        amb = mix(amb, exp(-max(col.y - h, 0.0) / 340.0), uDeck.x);
        // Umgebungslicht zum Betrachter hin: zwei Proben schräg nach oben und vorn. Kuppen liegen frei, Furchen und Überhänge im Schatten – ohne
        // das ist eine Wolke im Gegenlicht nur eine flache Fläche mit hellem Rand
        float oc = 0.0;
        for (int j = 0; j < 2; j++) {
          float os = j == 0 ? 75.0 : 230.0;
          vec3 op = p + ao * os;
          float oh = hgt(op);
          if (oh < uCloudP.w) { vec4 ov = column(op.xz + bw); if (ov.x > 0.0) oc += dens(op, oh, ov, false, 0.0) * os; }
        }
        amb *= mix(0.36, 1.2, exp(-oc * uCloudP.y * 0.42)) * mix(0.78, 1.08, cv);
        dl += T * a * lt * pw * (1.0 - 0.82 * col.z) * (1.0 - 0.85 * uDeck.x);
        am += T * a * amb * (1.0 - 0.68 * col.z);
        // dunkle Wände stehen satt vor dem Dunst, statt in ihm zu verblassen
        near += T * a * exp(-t * (1.0 - 0.6 * col.z) * ${(1 / 24000).toExponential(5)});
        T *= 1.0 - a;
      }
      t += st;
    }
    return vec4(dl, am, near, 1.0 - T);
  }

  // Lichtstrahlen: von der Richtung zur Lichtquelle wandern und zählen, wie frei der Himmel dazwischen ist
  float rays(vec3 rd, float jit) {
    vec3 s = normalize(uLight);
    float ang = acos(clamp(dot(rd, s), -1.0, 1.0));
    if (ang < 0.001) return 1.0;
    float n = 0.0, w = 0.0;
    float sa = max(sin(ang), 1e-3);
    float span = min(ang, 1.15);
    for (int i = 0; i < 40; i++) {
      float f = (float(i) + jit) / 40.0;
      float a = f * f * span;           // zur Lichtquelle hin dichter
      vec3 d = (rd * sin(a) + s * sin(ang - a)) / sa;
      float al = textureLod(uPrev, skPanoUv(normalize(d)), 0.0).a;
      float g = mix(1.0, 0.35, f);
      n += (1.0 - al) * g; w += g;
    }
    return n / max(w, 1e-3);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / uRes;
    if (uMode < 0.5) { gl_FragColor = makeNoise(vec3(uv, uSlice)); return; }
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uSeed * 5.588238, vec2(0.06711056, 0.00583715))));
    vec3 rd = skPanoDir(uv);
    if (uMode < 1.5) {
      gl_FragColor = clouds(rd, jit);
      // Rasterung: das Panorama hat 256 Stufen, der Orkanhimmel nutzt davon die untersten dreißig (sonst Höhenlinien in den Rissen)
      gl_FragColor.g += (fract(jit * 7.0 + 0.31) - 0.5) * step(0.01, gl_FragColor.a) / 255.0;
      return;
    }
    float r = rays(rd, 0.5);
    gl_FragColor = vec4(r, r, r, 1.0);
  }
`;

/** Was der Marsch über den Himmel wissen muss (die Umgebung füllt es je Bild, nichts Neues) */
export interface CloudState {
  /** Richtung zur Lichtquelle der Wolken (Sonne oder Mond), nie unter dem Horizont */
  light: Vector3;
  /** bedeckter Anteil (`cloudArea`), Dichte (1/m) und Höhe der Wolken (m) */
  area: number;
  density: number;
  height: number;
  /** Lage der Kamera (Welt) und Zug der Wolken (m/s) */
  camX: number; camZ: number; windX: number; windZ: number;
  /** dunkle Wolkenwand am Horizont: Richtung und Stärke */
  bankX: number; bankZ: number; bank: number;
  /** Tiefe, geschichtete Sturmdecke 0 … 1 */
  deck: number;
  /** Gewittertürme in Metern relativ zur Kamera: dx, dz, Halbmesser, Stärke */
  cells: Vector4[];
}
export const newCloudState = (): CloudState => ({
  light: new Vector3(0, 1, 0), area: 0.25, density: 0.02, height: 1100, camX: 0, camZ: 0, windX: 10, windZ: 3, bankX: 1, bankZ: 0, bank: 0, deck: 0,
  cells: [new Vector4(0, 0, 1, 0), new Vector4(0, 0, 1, 0), new Vector4(0, 0, 1, 0), new Vector4(0, 0, 1, 0)],
});

/** Größe des Panoramas je Stufe der Wolkenqualität (`TierUniforms.cloudOctaves` 4 / 5 / 6) */
export function panoSize(octaves: number): [number, number] { return octaves >= 6 ? [6144, 1280] : octaves >= 5 ? [4096, 896] : [2048, 512]; }

/** So tief hängen die Rollen der Sturmdecke unter der Wolkenbasis (m) */
const DECK_LOW = 330;
const COV_N = COVER.n;
const RAY_W = 1024, RAY_H = 256, NOISE = 96;

export class CloudPass {
  /** Zahlen für den Himmels- und den Meeres-Shader (geteilte Uniform-Objekte) */
  readonly u = {
    uCloudA: { value: null as unknown as DataTexture }, uCloudB: { value: null as unknown as DataTexture },
    uRayA: { value: null as unknown as DataTexture }, uRayB: { value: null as unknown as DataTexture },
    uCloudMix: { value: 0 },
    /** Verschiebung der Lesestelle beider Panoramen (m): A in xy, B in zw */
    uCloudShift: { value: new Vector4() },
    uCloudN3: { value: null as unknown as Data3DTexture },
    /** Versatz des Rauschens an der Kamera (m, modulo Kachel) */
    uCloudOrg: { value: new Vector2() },
  };
  /** Bedeckungsfeld als Textur (auch für die Wolkenschatten auf dem Meer) */
  readonly cover: DataTexture;
  readonly field = buildCoverField();
  /** Zähler für Prüfungen: fertige Panoramen, Vollaufnahmen */
  readonly stats = { cycles: 0, full: 0 };

  private readonly blank: DataTexture;
  private readonly blank3: Data3DTexture;
  private noise: WebGL3DRenderTarget | null = null;
  private maps: WebGLRenderTarget[] = [];
  private rays: WebGLRenderTarget[] = [];
  private readonly scene = new Scene();
  private readonly cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly material: ShaderMaterial;
  private w = 4096;
  private h = 896;
  private want: [number, number] = [4096, 896];
  /** Reihenfolge: [alt, neu, in Arbeit] */
  private order = [0, 1, 2];
  /** Lage des Rauschens an der Kamera bei der Aufnahme (m, ungekürzt) */
  private readonly capX = [0, 0, 0];
  private readonly capZ = [0, 0, 0];
  private tile = 0;
  private ready = false;
  private dirty = true;
  private seed = 0;
  /** Weg der Wolken (m) */
  private driftX = 0;
  private driftZ = 0;

  constructor() {
    this.blank = markShared(new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat)); this.blank.needsUpdate = true;
    this.blank3 = markShared(new Data3DTexture(new Uint8Array([128, 128, 128, 128]), 1, 1, 1)); this.blank3.format = RGBAFormat; this.blank3.needsUpdate = true;
    this.cover = markShared(new DataTexture(this.field, COV_N, COV_N, RedFormat));
    this.cover.wrapS = this.cover.wrapT = RepeatWrapping;
    this.cover.magFilter = this.cover.minFilter = LinearFilter;
    this.cover.needsUpdate = true;
    const u = this.u;
    u.uCloudA.value = u.uCloudB.value = u.uRayA.value = u.uRayB.value = this.blank;
    u.uCloudN3.value = this.blank3;
    this.material = new ShaderMaterial({
      name: 'sk-wolken',
      uniforms: {
        uMode: { value: 0 }, uSlice: { value: 0 }, uSeed: { value: 0 }, uRes: { value: new Vector2(1, 1) },
        uN3: { value: this.blank3 }, uCov: { value: this.cover }, uPrev: { value: this.blank },
        uLight: { value: new Vector3(0, 1, 0) }, uCloudP: { value: new Vector4(0.75, 0.02, 1100, 2400) }, uOff: { value: new Vector2() },
        uBank: { value: new Vector4(1, 0, 0, 4200) }, uDeck: { value: new Vector2(0, DECK_LOW) }, uCell: { value: [new Vector4(0, 0, 1, 0), new Vector4(0, 0, 1, 0), new Vector4(0, 0, 1, 0), new Vector4(0, 0, 1, 0)] },
      },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FRAG,
      depthTest: false, depthWrite: false, toneMapped: false, blending: NoBlending, fog: false,
    });
    const q = new Mesh(new PlaneGeometry(2, 2), this.material);
    q.frustumCulled = false;
    this.scene.add(q);
  }

  /** Auflösung nach Grafikstufe (Puffer entstehen beim nächsten Bild neu, kein neues Programm) */
  setDetail(octaves: number) { this.want = panoSize(octaves); }

  /** Sprung in Zeit, Wetter oder Ort: das nächste Bild nimmt den ganzen Himmel am Stück neu auf */
  refresh() { this.dirty = true; }

  /** Wolkenfeld festlegen (Startbildschirm: jede Szene hat immer dieselben Wolken): sein Ursprung liegt am Weltpunkt (x, z), der Wind zieht es von dort weiter */
  anchor(x: number, z: number) { this.driftX = x; this.driftZ = z; this.dirty = true; }

  /** Bedeckung 0 … 1 (weich) über einem Punkt der Welt – dieselbe Schwelle wie im Marsch; für die Sonne hinter Wolken und Prüfungen */
  coverAt(x: number, z: number, area: number): number {
    const n = COV_N, s = n / TILE;
    const fx = (x - this.driftX) * s - 0.5, fz = (z - this.driftZ) * s - 0.5, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const m = (a: number) => ((a % n) + n) % n, d = this.field;
    const a = d[m(j) * n + m(i)], b = d[m(j) * n + m(i + 1)], c = d[m(j + 1) * n + m(i)], e = d[m(j + 1) * n + m(i + 1)];
    const w = ((a + (b - a) * u) * (1 - v) + (c + (e - c) * u) * v) / 255;
    const thr = 1 - area, k = (w - thr) / Math.max(1 - thr, COVER.span);
    return Math.min(1, Math.max(0, k * 1.9 - 0.12));
  }
  /** Versatz des Bedeckungsfelds an einem Weltpunkt (m, modulo Kachel) – für den Meeres-Shader */
  coverOrigin(out: Vector4, thr: number): Vector4 {
    const m = (a: number) => ((a % TILE) + TILE) % TILE;
    return out.set(m(-this.driftX), m(-this.driftZ), 1 / TILE, thr);
  }

  private alloc() {
    [this.w, this.h] = this.want;
    for (const t of this.maps) t.dispose();
    for (const t of this.rays) t.dispose();
    const mk = (w: number, h: number) => new WebGLRenderTarget(w, h, { format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: ClampToEdgeWrapping, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    this.maps = [mk(this.w, this.h), mk(this.w, this.h), mk(this.w, this.h)];
    this.rays = [mk(RAY_W, RAY_H), mk(RAY_W, RAY_H), mk(RAY_W, RAY_H)];
    this.ready = false;
    this.dirty = true;
  }

  private draw(gl: WebGLRenderer, rt: WebGLRenderTarget, x: number, y: number, w: number, h: number, layer = 0) {
    rt.viewport.set(x, y, w, h);
    rt.scissor.set(x, y, w, h);
    rt.scissorTest = true;
    gl.setRenderTarget(rt, layer);
    gl.render(this.scene, this.cam);
  }

  private makeNoise(gl: WebGLRenderer) {
    const rt = new WebGL3DRenderTarget(NOISE, NOISE, NOISE, { format: RGBAFormat, depthBuffer: false, stencilBuffer: false });
    const t = rt.texture;
    t.minFilter = t.magFilter = LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
    t.generateMipmaps = false;
    const u = this.material.uniforms;
    u.uMode.value = 0; u.uN3.value = this.blank3; u.uPrev.value = this.blank;
    u.uRes.value.set(NOISE, NOISE);
    for (let i = 0; i < NOISE; i++) { u.uSlice.value = (i + 0.5) / NOISE; this.draw(gl, rt, 0, 0, NOISE, NOISE, i); }
    this.noise = rt;
    this.u.uCloudN3.value = t;
  }

  /** Werte des Himmels für einen Durchlauf festhalten (während der Kacheln ändert sich nichts, sonst entstünden Nähte) */
  private capture(s: CloudState, slot: number) {
    const u = this.material.uniforms;
    const m = (a: number) => ((a % TILE) + TILE) % TILE;
    const qx = s.camX - this.driftX, qz = s.camZ - this.driftZ;
    this.capX[slot] = qx; this.capZ[slot] = qz;
    u.uOff.value.set(m(qx), m(qz));
    u.uLight.value.copy(s.light);
    let top = CLOUD_LAYER.base + s.height * 1.4;
    if (s.bank > 0.001) top = Math.max(top, CLOUD_LAYER.base + 3200);
    if (s.deck > 0.001) top = Math.max(top, CLOUD_LAYER.base + 1600);
    u.uDeck.value.set(s.deck, DECK_LOW);
    const C = u.uCell.value as Vector4[];
    for (let i = 0; i < 4; i++) { C[i].copy(s.cells[i]); if (C[i].w > 0.001) top = Math.max(top, CLOUD_LAYER.tower); }
    u.uCloudP.value.set(1 - s.area, s.density, s.height, top);
    u.uBank.value.set(s.bankX, s.bankZ, s.bank, 4200);
    this.seed = (this.seed + 1) % 16;
    u.uSeed.value = this.seed;
  }

  private march(gl: WebGLRenderer, slot: number, x: number, y: number, w: number, h: number) {
    const u = this.material.uniforms;
    u.uMode.value = 1; u.uN3.value = this.noise!.texture; u.uPrev.value = this.blank;
    u.uRes.value.set(this.w, this.h);
    this.draw(gl, this.maps[slot], x, y, w, h);
  }

  private castRays(gl: WebGLRenderer, slot: number) {
    const u = this.material.uniforms;
    u.uMode.value = 2; u.uPrev.value = this.maps[slot].texture;
    u.uRes.value.set(RAY_W, RAY_H);
    this.draw(gl, this.rays[slot], 0, 0, RAY_W, RAY_H);
    u.uPrev.value = this.blank;
  }

  /** Programm parallel übersetzen (mit einem Puffer als Ziel: der Farbraum gehört zum Programm) */
  async compile(gl: WebGLRenderer): Promise<void> {
    const rt = new WebGLRenderTarget(4, 4, { depthBuffer: false }), prev = gl.getRenderTarget();
    try {
      gl.setRenderTarget(rt);
      const p = gl.compileAsync(this.scene, this.cam);
      gl.setRenderTarget(prev);
      await p;
    } catch { /* wird beim ersten Zeichnen übersetzt */ } finally { rt.dispose(); }
  }

  /** Je Bild (vor dem Hauptbild): Wolken ziehen lassen, eine Kachel rechnen, Blende und Lesestelle nachführen */
  update(gl: WebGLRenderer, dt: number, s: CloudState) {
    const step = Math.min(dt, 0.25);
    this.driftX += s.windX * step; this.driftZ += s.windZ * step;
    const prevRt = gl.getRenderTarget(), ac = gl.autoClear;
    gl.autoClear = false;
    if (!this.noise) this.makeNoise(gl);
    if (!this.maps.length || this.want[0] !== this.w || this.want[1] !== this.h) this.alloc();
    const o = this.order;
    // ein großer Ortswechsel verschiebt das Feld weiter, als die Lesestelle ausgleichen kann
    if (this.ready && Math.hypot(s.camX - this.driftX - this.capX[o[1]], s.camZ - this.driftZ - this.capZ[o[1]]) > 900) this.dirty = true;
    if (this.dirty) {
      this.dirty = false;
      this.capture(s, o[1]);
      // in Streifen: ein einziger, sekundenlanger Zeichenaufruf könnte auf schwachen Karten den Treiber-Wächter auslösen
      for (let y = 0; y < this.h; y += 256) for (let x = 0; x < this.w; x += 1024) this.march(gl, o[1], x, y, Math.min(1024, this.w - x), Math.min(256, this.h - y));
      this.castRays(gl, o[1]);
      this.stats.full++;
      this.ready = true;
      this.tile = 0;
      this.solo = true;
    } else {
      const TW = 256, TH = 256, nx = Math.ceil(this.w / TW), ny = Math.ceil(this.h / TH), n = nx * ny;
      if (this.tile === 0) this.capture(s, o[2]);
      const i = this.tile % nx, j = (this.tile / nx) | 0;
      this.march(gl, o[2], i * TW, j * TH, Math.min(TW, this.w - i * TW), Math.min(TH, this.h - j * TH));
      this.tile++;
      if (this.tile >= n) {
        this.castRays(gl, o[2]);
        const a = o[0]; o[0] = o[1]; o[1] = o[2]; o[2] = a;
        this.tile = 0;
        this.solo = false;
        this.stats.cycles++;
      }
      this.u.uCloudMix.value = this.solo ? 1 : this.tile / n;
    }
    if (this.solo) this.u.uCloudMix.value = 1;
    gl.setRenderTarget(prevRt);
    gl.autoClear = ac;
    const u = this.u, A = this.solo ? o[1] : o[0], B = o[1], qx = s.camX - this.driftX, qz = s.camZ - this.driftZ;
    u.uCloudA.value = this.maps[A].texture as DataTexture; u.uCloudB.value = this.maps[B].texture as DataTexture;
    u.uRayA.value = this.rays[A].texture as DataTexture; u.uRayB.value = this.rays[B].texture as DataTexture;
    u.uCloudShift.value.set(qx - this.capX[A], qz - this.capZ[A], qx - this.capX[B], qz - this.capZ[B]);
    const m = (a: number) => ((a % TILE) + TILE) % TILE;
    u.uCloudOrg.value.set(m(qx), m(qz));
  }
  /** Nur ein gültiges Panorama vorhanden (nach einer Vollaufnahme) */
  private solo = true;

  dispose() {
    for (const t of this.maps) t.dispose();
    for (const t of this.rays) t.dispose();
    this.noise?.dispose();
    this.maps = []; this.rays = []; this.noise = null;
    this.material.dispose();
  }
}
