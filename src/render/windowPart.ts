import type { ShaderPart } from './uberShader';

/**
 * 6.0 – Heckfenster der Gold-Master-Schiffe: hinter jeder Scheibe steht ein gerechneter Raum (Strahl gegen Kasten, „interior mapping“) statt einer
 * leuchtenden Fläche – Täfelung mit Bücherwand und Seekarte, Kartentisch, Kerzenleuchter und Hängelaterne mit Lichtabfall, Samtvorhänge und in der
 * Kapitänskajüte die Silhouette des Kapitäns, die langsam auf und ab geht. Das alte Glas verzerrt leicht und spiegelt den Himmel am flachen Blick.
 * Teil der gebündelten Effekt-Familie mit Nebel (`fxShaderParts.ts`): kein eigenes Programm, keine Textur, kein Licht.
 *
 * Eingang je Eckpunkt (`paneRooms` in `goldMasterModel.ts`): `position` relativ zur Scheibenmitte, `normal` nach außen, `uv` Lage in der Scheibe
 * (−1 … 1), `color` = [Mitte der Scheibe entlang der Fensterreihe (m), Höhe der Mitte über dem Fußboden (m), ± halbe Raumbreite (m; negativ = ohne
 * Kapitän)]. Raumachsen: x entlang der Fensterreihe, y nach oben, z nach außen (der Raum liegt bei z < 0).
 */
export const WINDOW_PART: ShaderPart = {
  vert: /* glsl */ `
  varying vec3 vCol;
  varying vec2 vUv;
  varying vec3 vLv;
  varying vec3 vW;
  varying vec3 vWp;
  #include <fog_pars_vertex>
  void main() {
    // Raumachsen: die Fensterreihe zeigt nach achtern oder zur Seite, die leichte Wölbung der Galerie zählt nicht
    vec3 az = abs(normal.z) > abs(normal.x) ? vec3(0.0, 0.0, sign(normal.z)) : vec3(sign(normal.x), 0.0, 0.0);
    vec3 ax = vec3(az.z, 0.0, -az.x);
    vec3 cam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
    vLv = vec3(dot(position, ax), position.y, dot(position, az));
    vW = vec3(dot(cam, ax), cam.y, dot(cam, az));
    vCol = color;
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vWp = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`,
  frag: /* glsl */ `
  uniform float uTime;
  uniform float uNight;
  uniform float uGhost;
  varying vec3 vCol;
  varying vec2 vUv;
  varying vec3 vLv;
  varying vec3 vW;
  varying vec3 vWp;
  #include <fog_pars_fragment>
  float winHash(float n) {
    return fract(sin(n * 12.9898) * 43758.5453);
  }
  // Kante mit weichem Saum (in Bildpunkten geglättet)
  float winBox(vec2 p, vec2 c, vec2 h, float aa) {
    vec2 d = smoothstep(h + aa, h - aa, abs(p - c));
    return d.x * d.y;
  }
  // Licht der zwei Quellen an einem Punkt des Raums: Leuchter auf dem Tisch, Hängelaterne im hinteren Drittel
  float winLight(vec3 p, vec3 a, vec3 b, float fa, float fb) {
    vec3 da = p - a, db = p - b;
    return fa * 1.5 / (0.55 + dot(da, da)) + fb * 1.15 / (0.7 + dot(db, db)) + 0.05;
  }
  void main() {
    float half0 = abs(vCol.z), seed = floor(vCol.x * 3.1) + half0;
    vec3 ro = vec3(vCol.x + vLv.x, vCol.y + vLv.y, vLv.z);
    vec3 rd = vLv - vW;
    float dist = length(rd);
    rd /= max(dist, 1e-4);
    float facing = max(-rd.z, 0.0);
    // mundgeblasenes Glas: jede kleine Scheibe bricht ein wenig anders
    vec2 cell = floor(vUv * vec2(1.5, 2.0));
    float cs = winHash(cell.x * 7.3 + cell.y * 3.1 + seed);
    rd.xy += (cs - 0.5) * vec2(0.035, 0.025) + 0.008 * vec2(sin(ro.y * 17.0 + cs * 6.0), sin(ro.x * 15.0 + cs * 9.0));
    rd.z = -max(-rd.z, 0.06);
    // Kerzen flackern unruhig, die Laterne schwingt mit dem Schiff
    float t = uTime;
    float fa = 0.88 + 0.07 * sin(t * 9.1 + seed) * sin(t * 5.3) + 0.05 * sin(t * 23.0);
    float fb = 0.92 + 0.05 * sin(t * 6.7 + 1.7);
    float room = half0 + 0.45, deep = 4.6, ceilY = 2.3;
    vec3 la = vec3(room * 0.1, 1.2, -2.15), lb = vec3(-room * 0.56 + 0.12 * sin(t * 0.9), 1.82, -3.2 + 0.05 * sin(t * 0.9));
    // Strahl gegen Rückwand, Boden/Decke und Seitenwände
    float tb = (deep + ro.z) / -rd.z;
    float ty = rd.y > 0.0 ? (ceilY - ro.y) / max(rd.y, 1e-4) : ro.y / max(-rd.y, 1e-4);
    float tx = (room - ro.x * sign(rd.x)) / max(abs(rd.x), 1e-4);
    // größer/kleiner statt „gleich“: der Vergleich gerundeter Werte sprenkelte die Wände
    bool onBack = tb <= ty && tb <= tx, onFlat = !onBack && ty <= tx;
    float tm = onBack ? tb : (onFlat ? ty : tx);
    vec3 p = ro + rd * tm;
    float aa = 0.004 + tm * 0.0012 + dist * 0.0012;
    vec3 alb;
    if (onBack) {
      // Rückwand: Täfelung mit Rahmen, dazwischen Bücherwand (rechts) und Seekarte (links)
      vec2 q = vec2(p.x, p.y);
      float pw = 0.92, px = fract(q.x / pw) * pw;
      float frame = max(smoothstep(0.075 + aa, 0.075 - aa, min(px, pw - px)), max(smoothstep(0.07 + aa, 0.07 - aa, abs(q.y - 0.82)), smoothstep(2.12 - aa, 2.12 + aa, q.y)));
      alb = mix(vec3(0.17, 0.085, 0.036), vec3(0.3, 0.155, 0.066), frame);
      alb *= 0.86 + 0.14 * sin(q.y * 41.0 + sin(q.x * 9.0) * 2.0);
      float bx = room * 0.55, shelf = winBox(q, vec2(bx, 1.42), vec2(0.95, 0.66), aa);
      if (shelf > 0.0) {
        float row = floor((q.y - 0.76) / 0.33), fy = fract((q.y - 0.76) / 0.33);
        float bk = floor(q.x / 0.062), h = winHash(bk + row * 37.0);
        vec3 book = mix(vec3(0.3, 0.07, 0.035), mix(vec3(0.07, 0.14, 0.11), vec3(0.34, 0.22, 0.09), step(0.66, h)), step(0.36, h));
        float gap = smoothstep(0.0, 0.14, fract(q.x / 0.062)) * step(fy, 0.6 + 0.24 * h) * step(0.1, fy);
        alb = mix(alb, mix(vec3(0.05, 0.026, 0.012), book, gap) + vec3(0.26, 0.17, 0.05) * gap * step(abs(fy - 0.5), 0.03), shelf);
      }
      vec2 mc = vec2(-room * 0.2, 1.5);
      alb = mix(alb, vec3(0.42, 0.26, 0.08), winBox(q, mc, vec2(0.66, 0.44), aa));
      float inner = winBox(q, mc, vec2(0.6, 0.38), aa);
      float coast = sin(q.x * 7.0 + 1.0) * 0.14 + sin(q.x * 17.0) * 0.05 + mc.y - 0.06;
      vec3 chart = mix(vec3(0.56, 0.44, 0.26), vec3(0.36, 0.26, 0.13), smoothstep(aa, -aa, q.y - coast));
      alb = mix(alb, chart, inner);
    } else if (onFlat) {
      // Boden: Dielen mit Teppich; Decke: Balken quer zur Fensterreihe
      float plank = smoothstep(0.02, 0.02 + aa, abs(fract(p.x / 0.24) - 0.5) * 0.24);
      float beam = smoothstep(0.11 + aa, 0.11 - aa, abs(fract(p.z / 1.1) - 0.5) * 1.1);
      alb = rd.y > 0.0 ? mix(vec3(0.2, 0.12, 0.06), vec3(0.09, 0.046, 0.02), beam) : mix(vec3(0.1, 0.05, 0.022), vec3(0.23, 0.12, 0.052), plank);
      if (rd.y <= 0.0) alb = mix(alb, vec3(0.17, 0.03, 0.02), winBox(p.xz, vec2(la.x, la.z), vec2(1.9, 1.25), aa));
    } else {
      float px = fract(p.z / 0.8) * 0.8;
      alb = mix(vec3(0.16, 0.08, 0.034), vec3(0.28, 0.145, 0.06), smoothstep(0.07 + aa, 0.07 - aa, min(px, 0.8 - px)));
    }
    vec3 warm = vec3(1.0, 0.5, 0.17);
    // Boden und Decke liegen im Streiflicht der Kerzen, dunkler als die Wände
    vec3 col = alb * warm * winLight(p, la, lb, fa, fb) * (onFlat ? 2.7 : 5.2);
    // Kartentisch: Platte mit ausgerollter Karte, davor die Tischdecke
    float tt = (ro.y - 0.8) / max(-rd.y, 1e-4), tf = (-1.55 - ro.z) / rd.z;
    vec3 pt = ro + rd * tt, pf = ro + rd * tf;
    if (rd.y < 0.0 && tt < tm) {
      float on = winBox(pt.xz, la.xz, vec2(1.35, 0.6), aa);
      vec3 top = mix(vec3(0.26, 0.13, 0.05), vec3(0.72, 0.58, 0.36), winBox(pt.xz, la.xz + vec2(-0.35, 0.1), vec2(0.62, 0.36), aa));
      col = mix(col, top * warm * min(winLight(pt, la, lb, fa, fb), 1.0) * 2.1, on);
    }
    if (tf > 0.0 && tf < tm) {
      float on = winBox(pf.xy, vec2(la.x, 0.4), vec2(1.35, 0.4), aa);
      col = mix(col, vec3(0.16, 0.024, 0.016) * warm * (1.4 + 0.5 * sin(pf.x * 23.0)) * (0.35 + 0.65 * smoothstep(0.0, 0.8, pf.y)), on);
    }
    // Flammen: drei Kerzen am Leuchter und die Laterne; weicher Hof, der helle Kern trägt den Bloom
    for (int i = 0; i < 4; i++) {
      vec3 l = i == 3 ? lb : la + vec3(float(i - 1) * 0.17, i == 1 ? 0.1 : 0.0, 0.0);
      vec3 w = l - ro;
      float al = dot(w, rd);
      vec3 off = w - rd * al;
      off.y *= off.y > 0.0 ? 0.9 : 0.5;
      float d2 = dot(off, off), f = i == 3 ? fb : fa;
      col += step(0.0, al) * f * (vec3(5.2, 3.1, 1.15) * exp(-d2 * (i == 3 ? 260.0 : 620.0)) + vec3(0.62, 0.29, 0.085) * (0.34 / (1.0 + d2 * 16.0)) * exp(-d2 * 1.1));
    }
    // Kerzenschäfte und Fuß des Leuchters gegen das Licht
    float tl = (la.z - ro.z) / rd.z;
    vec2 ql = (ro + rd * tl).xy - la.xy;
    float stem = max(winBox(vec2(abs(ql.x), ql.y), vec2(0.17, -0.13), vec2(0.016, 0.1), aa), winBox(ql, vec2(0.0, -0.2), vec2(0.02, 0.26), aa));
    stem = max(stem, winBox(ql, vec2(0.0, -0.24), vec2(0.19, 0.014), aa));
    col = mix(col, vec3(0.34, 0.2, 0.07), stem * 0.85);
    // Kapitän vor dem Licht: Dreispitz, Schultern, langer Rock; er geht langsam auf und ab und bleibt am Fenster stehen
    if (vCol.z > 0.0) {
      float walk = sin(t * 0.11 + half0) + 0.32 * sin(t * 0.27);
      float tc = (-1.05 - ro.z) / rd.z, cx = walk * room * 0.5;
      vec2 c = (ro + rd * tc).xy - vec2(cx, 0.0);
      float side = cos(t * 0.11 + half0) > 0.0 ? 1.0 : -1.0, s = c.x * side, ab = aa + 0.012;
      float body = smoothstep(ab, -ab, abs(c.x + 0.015) - mix(0.3, 0.215, smoothstep(0.1, 1.25, c.y)) - 0.02 * sin(c.y * 9.0)) * smoothstep(1.44 + ab, 1.44 - ab, c.y + abs(c.x) * abs(c.x) * 2.2);
      float neck = winBox(c, vec2(0.0, 1.47), vec2(0.058, 0.07), ab);
      float head = smoothstep(ab, -ab, length((c - vec2(0.0, 1.62)) * vec2(1.18, 1.0)) - 0.112);
      float brim = smoothstep(ab, -ab, abs(c.y - 1.71 - 0.7 * s * s - 0.05 * s) - 0.03) * smoothstep(0.27 + ab, 0.27 - ab, abs(s));
      float crown = smoothstep(ab, -ab, length((c - vec2(0.0, 1.735)) * vec2(0.82, 1.0)) - 0.108) * step(1.7, c.y);
      float fig = max(max(max(body, neck), head), max(brim, crown));
      col = mix(col, vec3(0.03, 0.013, 0.006) + warm * (1.0 - fig) * 1.6, fig * 0.97);
    }
    // Vorhänge: schwerer Samt, auf halber Höhe gerafft, oben ein Querbehang; das Licht scheint durch die Falten
    float au = abs(vUv.x), tie = vUv.y + 0.28;
    float open = 0.66 - 0.2 * smoothstep(0.1, 1.2, tie) - 0.1 * smoothstep(0.0, -0.75, tie) + 0.012 * sin(vUv.y * 21.0);
    float eu = 0.02 + fwidth(au) * 1.2;
    float cur = smoothstep(open - eu, open + eu, au);
    float val = smoothstep(-eu, eu, vUv.y - 0.74 - 0.1 * abs(sin(vUv.x * 4.71)));
    float fold = 0.5 + 0.5 * sin(au * 34.0 + tie * tie * 5.0 + sin(vUv.y * 3.0));
    float back = winLight(vec3(ro.xy, -0.12), la, lb, fa, fb);
    vec3 velvet = vec3(0.62, 0.06, 0.028) * (0.24 + 0.95 * fold * fold) * back * 1.55 + vec3(0.7, 0.36, 0.1) * smoothstep(0.05, 0.0, abs(au - open - 0.035)) * back * 0.55;
    vec3 swag = vec3(0.56, 0.055, 0.026) * (0.3 + 0.7 * (0.5 + 0.5 * sin(vUv.x * 26.0))) * back * 1.3;
    col = mix(col, velvet, cur * 0.94);
    col = mix(col, swag, val * 0.95);
    // aus der Ferne bleibt von allem das warme Leuchten der Fensterreihe
    float far = smoothstep(46.0, 170.0, dist);
    vec3 mean = vec3(1.95, 1.08, 0.38) * (0.62 + 0.5 * back) * fa;
    col = mix(col, mean, far);
    // Geisterschiff: Geisterfeuer statt Kerzen (gleiche Helligkeit, grüner Schein, bleiche Glanzlichter)
    if (uGhost > 0.5) { float gl = dot(col, vec3(0.45, 0.45, 0.1)); col = gl * vec3(0.16, 1.02, 0.7) + vec3(0.5, 0.9, 0.8) * max(gl - 1.1, 0.0) * 0.5; }
    // am Tag brennen weniger Kerzen, der Raum liegt im Schatten hinter dem spiegelnden Glas
    col *= mix(0.42, 1.0, uNight);
    vec3 sky = mix(vec3(0.62, 0.74, 0.9), vec3(0.07, 0.1, 0.2), uNight);
    #ifdef USE_FOG
      sky = mix(sky, fogColor, 0.75);
    #endif
    float fres = 0.05 + 0.95 * pow(max(1.0 - facing, 0.0), 4.0);
    col = mix(col, sky * (0.75 + 0.5 * cs), clamp(fres * (0.9 - 0.45 * far), 0.0, 0.85));
    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`,
};
