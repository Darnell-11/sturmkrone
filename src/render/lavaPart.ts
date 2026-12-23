import type { ShaderPart } from './uberShader';

/**
 * 6.0 – Lava der Vulkane und Lavagräben: erkaltete Schollen treiben auf der Glut, gerechnet je Bildpunkt statt je Eckpunkt (ein Netz mit 0,8 m Maschenweite
 * verwischte Schollen und Fugen zu weichen Farbflecken). Am Ufer liegt eine feste Kruste, in der Mitte reißt der Strom auf, die Fugen glühen und atmen.
 * Teil der gebündelten Effekt-Familie mit Nebel (`fxShaderParts.ts`): kein eigenes Programm, keine Textur, kein Licht.
 *
 * Eingang je Eckpunkt: `color` = [Meter in Fließrichtung ÷ Schollengröße, Meter quer ÷ Schollengröße, Lage: 0 am Ufer … 1 in der Strommitte;
 * +2 = schmale Bodenspalte, nur ihre Mitte glüht].
 */
export const LAVA_PART: ShaderPart = {
  vert: /* glsl */ `
  varying vec3 vCol;
  varying vec3 vWp;
  #include <fog_pars_vertex>
  void main() {
    vCol = color;
    vWp = (modelMatrix * vec4(position, 1.0)).xyz;
    vec4 mvPosition = viewMatrix * vec4(vWp, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`,
  frag: /* glsl */ `
  uniform float uTime;
  uniform float uNight;
  varying vec3 vCol;
  varying vec3 vWp;
  #include <fog_pars_fragment>
  float lvH(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float lvN(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(lvH(i), lvH(i + vec2(1.0, 0.0)), f.x), mix(lvH(i + vec2(0.0, 1.0)), lvH(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float lvF(vec2 p) {
    return lvN(p) * 0.52 + lvN(p * 2.17 + 5.3) * 0.28 + lvN(p * 4.63 + 11.9) * 0.2;
  }
  // Höhe der Kruste: Stricklava (Wülste quer zur Fließrichtung, gebogen) und grobe Blasen
  float lvCrust(vec2 p, float id) {
    float w = lvF(p * 0.9 + id * 17.0);
    float rope = sin((p.x + 0.55 * p.y * p.y * (id - 0.5) + w * 1.9) * (9.0 + 5.0 * id));
    return rope * 0.2 * smoothstep(0.45, 0.75, lvN(p * 0.7 + id * 31.0)) + (lvF(p * 5.3 + id * 7.0) - 0.5) * 1.3 + (lvN(p * 19.0) - 0.5) * 0.3 + (w - 0.5) * 1.1;
  }
  // Schwarzkörper: schwarz → dunkles Rot → Orange → gelbe Glut
  vec3 lvHeat(float t) {
    vec3 c = mix(vec3(0.0), vec3(0.42, 0.016, 0.0), smoothstep(0.02, 0.3, t));
    c = mix(c, vec3(1.7, 0.15, 0.008), smoothstep(0.24, 0.52, t));
    c = mix(c, vec3(2.7, 0.52, 0.03), smoothstep(0.5, 0.78, t));
    return mix(c, vec3(3.4, 1.25, 0.16), smoothstep(0.78, 1.05, t));
  }
  void main() {
    bool gap = vCol.z > 1.5;
    float m = gap ? vCol.z - 2.0 : vCol.z;
    vec2 q0 = vCol.xy;
    float far = distance(vWp, cameraPosition), wob = lvF(q0 * vec2(0.55, 0.8));
    // Uferkruste steht still, der Strom dazwischen treibt langsam
    float lev = m + (wob - 0.5) * 0.3 - 0.27, stream = step(0.0, lev);
    vec2 q = q0 - vec2(uTime * 0.05 * stream, 0.0);
    q += (vec2(lvF(q * 0.75), lvF(q * 0.75 + 19.0)) - 0.5) * 1.1;
    // Schollen: Abstand zur nächsten Fuge aus den zwei nächsten Zellmitten
    vec2 g = q * mix(vec2(0.62, 0.8), vec2(0.4, 0.62), stream), c = floor(g), id2 = vec2(0.0), r1 = vec2(0.0);
    float d1 = 9.0, d2 = 9.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 n = c + vec2(float(i), float(j)), o = n + 0.12 + 0.76 * vec2(lvH(n), lvH(n + 47.0)) - g;
      float d = dot(o, o);
      if (d < d1) { d2 = d1; d1 = d; id2 = n; r1 = o; } else if (d < d2) d2 = d;
    }
    float edge = sqrt(d2) - sqrt(d1), id = lvH(id2 + 13.0), ih = lvH(id2 + 71.0);
    // ausgefranste Ränder: feines Rauschen auf dem Fugenabstand
    float fine = 1.0 - smoothstep(16.0, 48.0, far);
    edge += (lvN(q * 3.7) - 0.5) * 0.11 + (lvN(q * 11.0) - 0.5) * 0.05 * fine;
    float breath = 0.82 + 0.18 * sin(uTime * (0.35 + 0.5 * ih) + id * 6.28);
    // offene Stellen: zur Mitte hin mehr, dort zieht die Haut in Schlieren
    float open = stream * smoothstep(0.0, 0.1, m * 0.5 - id + 0.02);
    float crackW = mix(0.035, 0.15, stream * (0.35 + 0.65 * ih));
    float crack = 1.0 - smoothstep(crackW * 0.25, crackW, edge);
    float halo = exp(-max(edge, 0.0) * 13.0) * mix(0.16, 0.42, stream);
    // Naht zwischen Uferkruste und Strom
    float seam = 1.0 - smoothstep(0.0, 0.035 + 0.03 * wob, abs(lev));
    float skin = lvF(vec2(q.x * 0.9 - uTime * 0.06, q.y * 3.4) + lvF(q * 1.3) * 1.4);
    float rip = lvF(vec2(q.x * 2.6 - uTime * 0.1, q.y * 9.0));
    float molten = 0.44 + 0.5 * smoothstep(0.34, 0.76, skin) * (0.55 + 0.75 * rip) - 0.36 * smoothstep(0.5, 0.68, 1.0 - skin);
    float t = max(max(crack * (0.58 + 0.3 * stream), halo), seam * 0.66) * breath * smoothstep(0.02, 0.3, m + 0.12 * stream);
    t = mix(t, max(molten, crack * 0.7), open);
    if (gap) {
      // Bodenspalte: verbrannter Rand, glühender Grund, stellenweise zu
      float shut = smoothstep(0.3, 0.62, lvF(q0 * vec2(0.8, 0.3) + 3.0));
      t = smoothstep(0.52, 0.92, m + (lvN(q0 * 4.0) - 0.5) * 0.24) * mix(0.3, 0.92, shut) * breath;
      open = 0.0;
    }
    // Kruste im Tageslicht: Wulst und Blasen als Relief gegen eine feste Sonne, dazu Asche in den Senken
    float solid = 1.0 - open;
    vec3 col = lvHeat(t);
    if (solid > 0.01) {
      vec2 u = q * 1.6, e = vec2(0.05, 0.0);
      float h = lvCrust(u, id), k = mix(1.0, 0.35, smoothstep(20.0, 90.0, far));
      vec2 dh = vec2(lvCrust(u + e.xy, id) - h, lvCrust(u + e.yx, id) - h) / e.x * 0.17 * k;
      // Schollen wölben sich zur Mitte und fallen an der Fuge ab
      dh += normalize(r1 + 1e-4) * (0.5 * exp(-max(edge, 0.0) * 7.0)) * -1.0 + (vec2(ih, id) - 0.5) * 0.35;
      vec3 n = normalize(vec3(-dh.x, 1.0, -dh.y));
      float lit = 0.3 + 1.15 * max(dot(n, vec3(0.46, 0.72, -0.52)), 0.0);
      vec3 rock = mix(vec3(0.02, 0.017, 0.016), vec3(0.082, 0.068, 0.058), smoothstep(-0.7, 0.8, h + (ih - 0.5) * 0.7));
      rock = mix(rock, vec3(0.115, 0.07, 0.052), 0.45 * smoothstep(0.45, 0.8, lvN(u * 0.6 + 3.0)));
      vec3 v = normalize(cameraPosition - vWp);
      float gl = pow(max(dot(n, normalize(v + vec3(0.46, 0.72, -0.52))), 0.0), 26.0) * 0.045;
      col += (rock * lit * 1.55 + gl) * mix(1.0, 0.05, uNight) * solid * (1.0 - 0.85 * smoothstep(0.25, 0.7, t));
      // Glut schimmert aus den Wulsttälern dünner Schollen
      col += lvHeat(0.42 * smoothstep(-0.15, -0.75, h) * stream * smoothstep(0.35, 0.8, m)) * 0.55 * solid;
    }
    gl_FragColor = vec4(col, 1.0);
    #include <fog_fragment>
  }`,
};
