import { LAMP_STAGE_GLSL } from './lampPhase';
import { WORLD_SCALE } from '../data/world';
import { mergeShaders, type MergedShader, type ShaderPart } from './uberShader';
import { LAVA_PART } from './lavaPart';
import { WINDOW_PART } from './windowPart';

/**
 * 4.9.6a – Pool C: die eigenständigen Effekt-Shader der Welt als Teile zweier gebündelter Uniform-Shader (`uberShader.ts`).
 *
 *  - `nofog`: ohne Nebel – Leuchtturm (Strahl, Linse, Kern, Staub), Brunnen (Becken, Wasserbögen, Tropfen), Regen, Regenbogen
 *  - `fog`:   mit Nebel   – Glut/Laternenkern, Laternenglas, Partikel (Gischt, Funken, Staub), Rauch, Wasserfall am Weltrand, Heckfenster und Lava (6.0)
 *
 * Jede Familie ist EIN Quelltext; die Materialien wählen ihren Teil über `uSkPart`. Programme entstehen je Familie nur noch nach den
 * Schaltern von three.js (ein- oder doppelseitig), statt je Effekt ein eigenes. Der Code der Teile ist unverändert aus den Modulen
 * übernommen (Leuchtturm `lighthouseBeam.ts`, Brunnen `fountain.ts`, Regen `weather.ts`, Weltrand `worldEdge.ts`, Glut/Glas
 * `lampMaterials.ts`, Partikel `particles.ts`, Rauch `smoke.ts`); geändert wurden nur:
 *  - Partikel: die zwei `defines`-Fassungen (additiv / Staub) sind eine Uniform `uAdd`,
 *  - Glut: `lanternCoal` ist dieselbe Glut mit `uNightK = 1` (nachts hell, am Tag 10 %),
 *  - Regen: das Attribut heißt `aSeed3` (der Brunnen nutzt `aSeed` als float).
 * Rein (ohne three.js): der Test baut beide Familien und prüft die Zusammenführung.
 */

/** Fallgeschwindigkeit des Regens (m/s) – Quelle für `weather.ts` */
export const RAIN_FALL = 28;

const ROT = /* glsl */ `
  uniform float uTime;
  vec3 skRot(vec3 p) {
    float a = uTime * 0.55;
    float c = cos(a), s = sin(a);
    return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  }
`;

// ---------------------------------------------------------------- ohne Nebel

const BEAM: ShaderPart = {
  vert: /* glsl */ `
      ${ROT}
      varying float vAlong;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      void main() {
        vec3 p = skRot(position);
        vec3 n = skRot(normal);
        vAlong = uv.y;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vW = wp.xyz;
        vN = normalize(mat3(modelMatrix) * n);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
  frag: /* glsl */ `
      uniform float uTime;
      uniform float uBeam;
      uniform float uCore;
      varying float vAlong;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      void main() {
        // Fresnel: Kegel von der Seite hell, zum Rand weich durchsichtig (keine harte Kante, kein schwarzer Saum)
        float side = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
        float fres = pow(max(side, 1e-4), mix(1.25, 2.3, uCore));
        // Länge: am Ansatz sanft einblenden (keine Scheibe an der Linse), nach außen kräftig verblassen
        float along = clamp(vAlong, 0.0, 1.0);
        float lenF = pow(max(1.0 - along, 1e-4), mix(1.25, 1.7, uCore)) * smoothstep(0.0, 0.05, along);
        // schwebender Dunst: langsam wandernde Dichte im Strahl
        float dust = 0.82 + 0.18 * sin(dot(vW, vec3(0.37, 0.21, 0.29)) * 1.3 + uTime * 0.55) * sin(vW.x * 0.11 - vW.z * 0.13 + uTime * 0.31);
        float a = fres * lenF * dust * uBeam * mix(0.15, 0.34, uCore);
        if (a < 0.002) discard;
        vec3 col = mix(vec3(1.0, 0.78, 0.42), vec3(1.0, 0.93, 0.74), uCore) * (1.5 + 1.1 * uCore);
        gl_FragColor = vec4(col, a);
      }`,
};

const LENS: ShaderPart = {
  vert: /* glsl */ `
      varying vec3 vN;
      varying float vY;
      void main() {
        vY = uv.y;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      }`,
  frag: /* glsl */ `
      uniform float uTime;
      uniform float uBeam;
      varying vec3 vN;
      varying float vY;
      void main() {
        float a = uTime * 0.55;
        vec3 dir = vec3(cos(a), 0.0, -sin(a));
        float al = abs(dot(normalize(vN), dir));
        float lit = pow(max(al, 1e-4), 3.5);
        // waagrechte Prismenringe der Linse
        float rings = 0.72 + 0.28 * sin(vY * 60.0);
        float v = (0.18 + lit * 3.2) * rings * uBeam;
        if (v < 0.01) discard;
        gl_FragColor = vec4(vec3(1.0, 0.86, 0.5) * v * 2.2, clamp(v, 0.0, 1.0));
      }`,
};

const CORE: ShaderPart = {
  vert: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
  frag: /* glsl */ `
      uniform float uBeam;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float f = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        float v = uBeam * (0.6 + 0.8 * f);
        if (v < 0.01) discard;
        gl_FragColor = vec4(vec3(1.0, 0.9, 0.62) * 5.0 * v, clamp(v, 0.0, 1.0));
      }`,
};

const DUST: ShaderPart = {
  vert: /* glsl */ `
      ${ROT}
      attribute float aSeed;
      varying float vTw;
      void main() {
        vec3 p = position;
        // Dunst und Gischt treiben langsam im Strahl umher
        p.y += sin(uTime * 0.35 + aSeed * 40.0) * 0.7;
        p.z += cos(uTime * 0.27 + aSeed * 23.0) * 0.7;
        p.x += sin(uTime * 0.2 + aSeed * 11.0) * 1.2;
        vec4 mv = viewMatrix * modelMatrix * vec4(skRot(p), 1.0);
        vTw = 0.55 + 0.45 * sin(uTime * (1.5 + aSeed * 2.5) + aSeed * 90.0);
        gl_PointSize = clamp(90.0 / max(-mv.z, 1.0), 1.5, 5.5);
        gl_Position = projectionMatrix * mv;
      }`,
  frag: /* glsl */ `
      uniform float uBeam;
      varying float vTw;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d) * vTw * uBeam * 0.85;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(1.0, 0.92, 0.7) * 1.8, a);
      }`,
};

const POOL: ShaderPart = {
  vert: /* glsl */ `
      varying vec2 vP;
      varying vec3 vW;
      void main() {
        vP = position.xz;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
  frag: /* glsl */ `
      uniform float uTime;
      uniform float uDay;
      uniform vec3 uSrc[8];
      uniform int uSrcN;
      uniform float uR;
      uniform float uHole;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSkyRef;
      uniform float uRefl;
      uniform float uCaust;
      varying vec2 vP;
      varying vec3 vW;
      float skRipple(vec2 p) {
        float h = 0.0;
        for (int i = 0; i < 8; i++) {
          if (i >= uSrcN) break;
          vec2 d = p - uSrc[i].xy;
          float r = length(d);
          float ph = r * 11.0 - uTime * 3.6 + uSrc[i].z;
          h += sin(ph) * exp(-r * 0.85) * 0.5;
        }
        // leichte Grundbewegung
        h += 0.12 * sin(p.x * 3.1 + uTime * 0.9) * sin(p.y * 2.7 - uTime * 0.7);
        return h;
      }
      void main() {
        float r = length(vP);
        if (r < uHole) discard;
        float e = 0.02;
        float h0 = skRipple(vP);
        float hx = skRipple(vP + vec2(e, 0.0)) - h0;
        float hy = skRipple(vP + vec2(0.0, e)) - h0;
        vec3 n = normalize(vec3(-hx / e * 0.07, 1.0, -hy / e * 0.07));
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0);
        // Tiefenfarbe: außen heller und türkis (flach), innen dunkler
        float t = clamp(r / uR, 0.0, 1.0);
        // Farben je Becken (Uniforms), Himmel aus der Tageszeit (Horizont/Zenit, updateFountains)
        vec3 col = mix(uDeep, uShallow, smoothstep(0.1, 1.0, t) * 0.8 + 0.1);
        // Lichtmuster (Brechung auf dem Beckenboden)
        float c1 = sin(vP.x * 9.0 + h0 * 6.0 + uTime * 1.1) * sin(vP.y * 8.0 - h0 * 5.0 - uTime * 0.9);
        col += vec3(0.05, 0.12, 0.12) * smoothstep(0.35, 0.95, c1) * uCaust;
        // Himmel im Wasser
        col = mix(col, uSkyRef, fres * uRefl);
        // Glanzlicht der Sonne
        vec3 L = normalize(vec3(0.45, 0.8, 0.35));
        float sp = pow(max(dot(reflect(-L, n), V), 0.0), 90.0);
        col += vec3(1.0, 0.96, 0.84) * sp * 1.6;
        // Schaum am Beckenrand und an der Säule
        float edge = smoothstep(uR - 0.2, uR, r) + (uHole > 0.0 ? smoothstep(uHole + 0.22, uHole, r) : 0.0);
        float foam = edge * (0.5 + 0.5 * sin(atan(vP.y, vP.x) * 24.0 + uTime * 1.5 + r * 30.0));
        col = mix(col, vec3(0.92, 0.97, 1.0), foam * 0.55);
        col *= mix(0.16, 1.0, uDay);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
};

const FLOW: ShaderPart = {
  vert: /* glsl */ `
      attribute float aU;
      attribute float aSeed;
      varying float vU;
      varying float vSeed;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vU = aU; vSeed = aSeed;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
  frag: /* glsl */ `
      uniform float uTime;
      uniform float uDay;
      varying float vU;
      varying float vSeed;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float s = 0.7 + 0.3 * sin(vU * 46.0 - uTime * 15.0 + vSeed * 6.28);
        s *= 0.8 + 0.2 * sin(vU * 17.0 - uTime * 8.0 + vSeed * 11.0);
        float side = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
        float ends = smoothstep(0.0, 0.06, vU) * (1.0 - smoothstep(0.92, 1.0, vU));
        float a = clamp(s * pow(max(side, 1e-4), 0.8) * ends * 0.55 * mix(0.3, 1.0, uDay), 0.0, 1.0);
        if (a < 0.02) discard;
        // 4.9.8a-Hotfix: das Wasser leuchtet nicht selbst – höchstens 1,0 am Tag (vorher bis 1,3: über der Bloom-Schwelle, weiß-blauer Schein),
        // nachts mit dem Tageslicht auf ein Zehntel (vorher volle Helligkeit bei 43 % Deckkraft: der Brunnen strahlte über den Markt)
        gl_FragColor = vec4(vec3(0.62, 0.78, 0.9) * (0.72 + 0.28 * s) * mix(0.1, 1.0, uDay), a);
      }`,
};

const DROPS: ShaderPart = {
  vert: /* glsl */ `
      uniform float uTime;
      attribute vec3 aVel;
      attribute vec4 aInfo; // x: Lebensdauer, y: Phase, z: Bodenhöhe, w: Größe
      varying float vA;
      void main() {
        float life = aInfo.x;
        float t = mod(uTime + aInfo.y * life, life);
        vec3 p = position + aVel * t;
        p.y -= 4.9 * t * t;
        float ground = aInfo.z;
        vA = (p.y > ground ? 1.0 : 0.0) * smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(life * 0.8, life, t));
        p.y = max(p.y, ground);
        vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(aInfo.w * 120.0 / max(-mv.z, 1.0), 1.0, 7.0);
        gl_Position = projectionMatrix * mv;
      }`,
  frag: /* glsl */ `
      uniform float uDay;
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.1, d) * vA * 0.9 * mix(0.3, 1.0, uDay);
        if (a < 0.02) discard;
        gl_FragColor = vec4(vec3(0.82, 0.9, 0.95) * mix(0.1, 1.0, uDay), a);
      }`,
};

const RAIN: ShaderPart = {
  vert: /* glsl */ `
          attribute vec3 aSeed3;
          uniform float uFall;
          uniform float uTime;
          uniform float uLen;
          uniform float uWidth;
          uniform float uPxH;
          uniform float uSunK;
          uniform vec3 uCenter;
          uniform vec3 uBox;
          uniform vec3 uWind;
          uniform vec3 uDrift;
          uniform vec3 uShift;
          uniform vec3 uFade;
          uniform vec3 uSunDir;
          uniform vec4 uRainLamp[4];
          varying vec2 vUv;
          varying float vNear;
          varying float vVar;
          varying float vGlint;
          varying float vLamp;
          void main() {
            vec3 s = fract(aSeed3 + uShift);
            float sp = 0.85 + s.y * 0.3;
            // Fall und Winddrift werden einzeln aufsummiert (CPU): ändert sich der Wind, treibt der Regen sanft mit statt zu springen
            vec3 rel = s * uBox + vec3(0.0, -${RAIN_FALL.toFixed(1)} * sp * uFall, 0.0) + uDrift;
            rel = mod(rel - uCenter + uBox * 0.5, uBox) - uBox * 0.5;
            vec3 p = rel + uCenter;
            // Böen: die Luft schwankt mit der Höhe leicht hin und her (glatt, ohne Sprünge)
            float gust = sin(uTime * 0.6 + p.y * 0.07 + p.x * 0.021) * 0.6 + sin(uTime * 1.3 + p.z * 0.03) * 0.4;
            p.xz += uWind.xz * 0.05 * gust;
            vec3 vel = vec3(uWind.x * (1.0 + 0.12 * gust), -${RAIN_FALL.toFixed(1)} * sp, uWind.z * (1.0 + 0.12 * gust));
            vec3 dir = normalize(vel);
            vec3 toCam = normalize(cameraPosition - p);
            vec3 side = normalize(cross(dir, toCam));
            float camD = distance(cameraPosition, p);
            // weiter weg etwas breiter, damit Tropfen nicht zu flimmernden Pixeln werden
            float w0 = uWidth * (1.0 + camD * 0.045);
            // Update 6.0: nie schmaler als 2 Bildpunkte – ferne Fäden lagen unter der Abtastung und zerfielen in gestrichelte Punktreihen. Was
            // breiter gezeichnet wird, verliert dafür Deckkraft: gleich viel Wasser im Bild, kein Tropfen weniger
            float w = max(w0, 2.0 * camD * uPxH / max(projectionMatrix[1][1], 0.1));
            // Tropfen direkt vor der Linse ausblenden, am Rand des Regenkastens weich ein- und ausblenden (kein Auftauchen aus dem Nichts)
            vec3 e = abs(rel) / (uBox * 0.5);
            float edge = 1.0 - smoothstep(0.7, 1.0, max(max(e.x, e.z), e.y));
            vNear = smoothstep(uFade.x, uFade.y, camD) * edge * pow(max(w0 / max(w, 1e-5), 1e-4), 0.5);
            vVar = 0.5 + 0.5 * fract(s.x * 7.31 + s.z * 3.77);
            // Gegenlicht: Tropfen vor der Sonne oder dem Mond leuchten auf
            vec3 view = normalize(p - cameraPosition);
            vGlint = uSunK * smoothstep(0.35, 0.97, dot(view, uSunDir));
            // 4.9.8a-Hotfix: Tropfen im Schein der nächsten Laternen leuchten bernsteinfarben auf (weich bis 7 m)
            vLamp = 0.0;
            for (int i = 0; i < 4; i++) {
              vec3 dl = p - uRainLamp[i].xyz;
              float fl = max(0.0, 1.0 - dot(dl, dl) / 49.0);
              vLamp += uRainLamp[i].w * fl * fl;
            }
            vLamp = min(vLamp, 1.5);
            float len = uLen * (0.75 + s.z * 0.5);
            vec3 q = p - dir * (position.y + 0.5) * len + side * position.x * w;
            vUv = uv;
            gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
          }`,
  frag: /* glsl */ `
          uniform float uAlpha;
          uniform vec3 uColor;
          uniform vec3 uRainLampCol;
          varying vec2 vUv;
          varying float vNear;
          varying float vVar;
          varying float vGlint;
          varying float vLamp;
          void main() {
            // Kopf hell, Schweif läuft aus; heller Kern mit weichem Rand (kein harter Strich)
            float along = vUv.y;
            float across = clamp(1.0 - abs(vUv.x - 0.5) * 2.0, 0.0, 1.0);
            float core = across * sqrt(across);
            float body = (1.0 - smoothstep(0.1, 1.0, along)) * smoothstep(0.0, 0.1, along);
            float a = uAlpha * (0.45 + 0.55 * vVar) * core * body * vNear * (1.0 + 1.1 * vGlint + 1.4 * vLamp);
            if (a < 0.003) discard;
            vec3 col = uColor * (0.8 + 0.4 * vVar) + vec3(0.9, 0.95, 1.0) * vGlint * 0.35 + uRainLampCol * vLamp;
            gl_FragColor = vec4(col, min(a, 0.9));
            #include <colorspace_fragment>
          }`,
};

const RAINBOW: ShaderPart = {
  vert: /* glsl */ `
        varying vec2 vP;
        void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  frag: /* glsl */ `
        uniform float uAlpha;
        varying vec2 vP;
        vec3 hue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
        void main() {
          float t = (length(vP) - 330.0) / 60.0;
          float edge = smoothstep(0.0, 0.15, t) * (1.0 - smoothstep(0.85, 1.0, t));
          vec3 c = hue(t * 0.8);
          float foot = smoothstep(-40.0, 120.0, vP.y);
          gl_FragColor = vec4(c * edge * uAlpha * 0.5 * foot, 1.0);
          #include <colorspace_fragment>
        }`,
};

// ---------------------------------------------------------------- mit Nebel

const COAL: ShaderPart = {
  vert: /* glsl */ `
  varying float vHeat;
  varying vec3 vWp;
  #include <fog_pars_vertex>
  void main() {
    vHeat = color.r;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vWp = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`,
  frag: /* glsl */ `
  uniform float uTime;
  uniform float uNight;
  uniform float uNightK;
  uniform float uDusk;
  varying float vHeat;
  varying vec3 vWp;
  #include <fog_pars_fragment>
  ${LAMP_STAGE_GLSL}
  void main() {
    // Nester pulsieren gegeneinander (Phase aus Hitze und Weltposition), nie ganz aus
    float ph = vHeat * 41.0 + vWp.x * 3.1 + vWp.z * 2.7;
    float pulse = 0.5 + 0.5 * sin(uTime * (1.1 + vHeat * 1.9) + ph);
    float t = clamp(vHeat * (0.68 + 0.4 * pulse), 0.0, 1.0);
    // Schwarzkörper: dunkelrot → orange → gelb → fast weiß
    vec3 col = mix(vec3(0.3, 0.035, 0.0), vec3(1.0, 0.3, 0.04), smoothstep(0.15, 0.55, t));
    col = mix(col, vec3(1.0, 0.72, 0.26), smoothstep(0.5, 0.85, t));
    col = mix(col, vec3(1.0, 0.93, 0.7), smoothstep(0.85, 1.05, t) * 0.7);
    // Laternenkern (uNightK = 1): nur ab der Dämmerung hell, am Tag 10 %; Feuerstellen (0) brennen immer
    // 6.0: jede Laterne an ihrem Ort mit eigener Schwelle (lampPhase.ts)
    float night = mix(1.0, mix(0.1, 1.0, skLampStage(uDusk, vWp.xz)), uNightK);
    gl_FragColor = vec4(col * (1.0 + 1.5 * t) * night, 1.0);
    #include <fog_fragment>
  }`,
};

const GLASS: ShaderPart = {
  vert: /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vWp;
  #include <fog_pars_vertex>
  void main() {
    vec4 lp = vec4(position, 1.0);
    vec3 ln = normal;
    #ifdef USE_INSTANCING
      lp = instanceMatrix * lp;
      ln = mat3(instanceMatrix) * ln;
    #endif
    vec4 mvPosition = modelViewMatrix * lp;
    vN = normalize(normalMatrix * ln);
    vV = -mvPosition.xyz;
    vWp = (modelMatrix * lp).xyz;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`,
  frag: /* glsl */ `
  uniform float uTime;
  uniform float uNight;
  uniform float uDusk;
  uniform float uStage;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vWp;
  #include <fog_pars_fragment>
  ${LAMP_STAGE_GLSL}
  void main() {
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    float ndv = abs(dot(n, normalize(vV)));
    float fres = pow(max(1.0 - ndv, 0.0), 2.6);
    // leises Flackern des Kerns, je Laterne verschoben (Weltposition als Phase)
    float ph = vWp.x * 1.7 + vWp.z * 2.3;
    float fl = 0.9 + 0.07 * sin(uTime * 7.3 + ph) + 0.05 * sin(uTime * 17.0 + ph * 2.1);
    // 6.0: feste Laternen (uStage 1) gehen nacheinander an, Laternen an Schiffen (0) mit dem gemeinsamen Nachtwert
    float on = mix(uNight, skLampStage(uDusk, vWp.xz), uStage) * fl;
    // Spiegelung am Rand: Himmel (tagsüber hell, nachts dunkelblau), dazu eine schmale helle Kante
    vec3 sky = mix(vec3(0.62, 0.74, 0.9), vec3(0.07, 0.1, 0.2), uNight);
    vec3 refl = sky * (0.2 + 0.8 * fres) + vec3(0.9, 0.95, 1.0) * pow(fres, 6.0) * 0.5;
    // Innenglühen: warm, in der Mitte der Scheibe am hellsten, am Rand vom Fresnel gedämpft
    vec3 inner = vec3(1.5, 0.74, 0.2) * on * (1.0 - fres * 0.7);
    // tagsüber ein Hauch Bernstein im Glas
    vec3 amber = vec3(0.55, 0.36, 0.12) * (1.0 - uNight) * 0.5 + vec3(0.32, 0.16, 0.04) * uNight;
    vec3 col = refl * (1.0 - on * 0.6) + inner + amber;
    float a = clamp(mix(0.2, 0.62, fres) + on * 0.55, 0.0, 0.92);
    gl_FragColor = vec4(col, a);
    #include <fog_fragment>
  }`,
};

const PARTICLE: ShaderPart = {
  vert: /* glsl */ `
  attribute vec3 iP0;
  attribute vec3 iV0;
  attribute vec4 iT;   // Startzeit, Lebensdauer, Schwerkraft, Größenfaktor (0 = 1)
  attribute vec3 iCol;
  uniform float uTime;
  uniform float uSize;
  uniform float uAdd;
  uniform float uKind;
  varying vec2 vUv;
  varying vec3 vCol;
  varying float vLife;
  varying float vCell;
  #include <fog_pars_vertex>
  void main() {
    float age = uTime - iT.x;
    if (age < 0.0 || age >= iT.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vLife = 0.0; return; }
    vLife = 1.0 - age / iT.y;
    float dr = (pow(0.25, age) - 1.0) / -1.3862944;
    vec3 p = iP0 + vec3(iV0.x * dr, iV0.y * age - 0.5 * iT.z * age * age, iV0.z * dr);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    // Größenkurve: Funken (additiv) schrumpfen, Staub quillt auf
    float sizeCurve = mix(mix(1.6, 0.7, vLife), mix(0.15, 1.0, vLife), uAdd);
    // Update 6.0 (1.4): keine runden Punkte mehr. Vier Formen im Kleinteile-Bild: 0 Glutstrich, 1 Tropfen-Traube, 2 Staubflocke, 3 Splitter.
    // Funken und Tropfen strecken sich entlang ihrer Flugbahn im Bild, Flocken und Splitter drehen sich
    float skH = fract(sin(dot(iP0.xz + iV0.xy, vec2(12.9898, 78.233)) + iT.x * 3.17) * 43758.5453);
    float skHeavy = step(6.0, iT.z);
    // Funken mit negativer Größe = runder Lichttropfen der Leuchtenden See (Kern und Hof rechnet der Bildpunkt-Teil); der Nachkomma-Anteil trägt den Zufall
    bool skDrop = uAdd > 0.5 && iT.w < 0.0;
    vCell = skDrop ? 4.0 + 0.95 * skH : uAdd > 0.5 ? 0.0 : (uKind > 0.5 ? mix(2.0, 3.0, skHeavy) : mix(2.0, 1.0, step(0.5, iT.z)));
    float skD = pow(0.25, age);
    vec2 skV = (modelViewMatrix * vec4(iV0.x * skD, iV0.y - iT.z * age, iV0.z * skD, 0.0)).xy;
    float skS = length(skV);
    float skFly = (vCell < 1.5 || skDrop ? 1.0 : 0.0) * smoothstep(0.35, 1.6, skS);
    float skR = skH * 6.2831853 + (skH - 0.5) * (vCell > 2.5 ? 14.0 : 1.6) * age;
    vec2 skUp = mix(vec2(sin(skR), cos(skR)), skV / max(skS, 1e-3), skFly);
    skUp /= max(length(skUp), 1e-3);
    float skLong = 1.0 + skFly * (skDrop ? min(skS * 0.075, 0.9) : min(skS * mix(0.045, 0.16, uAdd), mix(0.9, 3.2, uAdd)));
    vec2 skQ = vec2(position.x * (skH > 0.5 ? 1.0 : -1.0) / sqrt(skLong), position.y * skLong);
    if (skDrop) sizeCurve = mix(0.6, 1.0, vLife);
    float skGrow = skDrop ? 1.9 : uAdd > 0.5 ? 1.35 : (vCell > 2.5 ? 1.15 : 1.55);
    // Lichttropfen rücken um ihre eigene Größe zur Kamera: sonst schneidet die Wasserfläche den Hof als Halbmond ab
    if (skDrop) mvPosition.xyz *= 1.0 - min(0.4, uSize * skGrow * abs(iT.w) * 0.8 / max(length(mvPosition.xyz), 0.1));
    mvPosition.xy += (skUp * skQ.y + vec2(skUp.y, -skUp.x) * skQ.x) * uSize * sizeCurve * skGrow * (iT.w == 0.0 ? 1.0 : abs(iT.w));
    gl_Position = projectionMatrix * mvPosition;
    // Lichttropfen lesen kein Bild: ihr Zufallsanteil in vCell darf die Lage nicht verschieben (sonst schneidet das Viereck den Tropfen ab)
    vUv = (skDrop ? uv : uv + vec2(mod(vCell, 2.0), vCell < 1.5 ? 1.0 : 0.0)) * 0.5;
    vCol = iCol;
    #include <fog_vertex>
  }`,
  frag: /* glsl */ `
  uniform sampler2D uMap;
  uniform float uAdd;
  varying vec2 vUv;
  varying vec3 vCol;
  varying float vLife;
  varying float vCell;
  #include <fog_pars_fragment>
  void main() {
    float alphaCurve = mix(smoothstep(0.0, 0.6, vLife) * 0.75, vLife, uAdd);
    if (vCell > 3.5) {
      // Lichttropfen: schmaler, fast weißer Kern, weicher Hof in der Leuchtfarbe; glimmt unruhig und verlöscht zum Ende hin
      vec2 skP = vUv * 4.0 - 1.0;
      float skR2 = dot(skP, skP), skZ = fract(vCell) * 1.0526;
      if (skR2 >= 1.0) discard;
      float skC = exp(-skR2 * 24.0), skHo = exp(-skR2 * 5.0) * (1.0 - skR2);
      float skTw = 0.72 + 0.28 * sin(vLife * (18.0 + 30.0 * skZ) + skZ * 40.0);
      float skL = smoothstep(0.0, 0.5, vLife) * smoothstep(0.0, 0.06, 1.0 - vLife) * skTw;
      gl_FragColor = vec4(mix(vCol, vec3(0.62, 1.0, 1.06) * max(vCol.g, vCol.b), 0.62 * skC), min(1.0, skC + 0.2 * skHo) * skL);
      #include <fog_fragment>
      return;
    }
    vec4 skT = texture2D(uMap, vUv);
    // Flocken und Tropfen zerfallen am Lebensende (dünne Stellen zuerst), Splitter bleiben bis zuletzt ganz
    float skE = (1.0 - uAdd) * (vCell > 2.5 ? 0.0 : 0.55) * (1.0 - smoothstep(0.0, 0.7, vLife));
    float a = clamp((skT.a - skE) / (1.0 - skE), 0.0, 1.0);
    a *= vCell > 2.5 ? smoothstep(0.0, 0.18, vLife) : (vCell > 0.5 && vCell < 1.5 ? min(1.0, alphaCurve * 1.3) : alphaCurve);
    if (a < 0.004) discard;
    gl_FragColor = vec4(vCol * mix(1.0, 0.45 + 0.6 * skT.r, 1.0 - uAdd), a);
    #include <fog_fragment>
  }`,
};

const SMOKE: ShaderPart = {
  vert: /* glsl */ `
  // Startwerte je Wolke; Bahn, Größe, Drehung und Ausblenden rechnet die Grafikkarte geschlossen aus
  attribute vec3 iP0;
  attribute vec3 iV0;
  attribute vec4 iA;   // Startzeit, Lebensdauer, Startgröße, Endgröße
  attribute vec4 iB;   // Drehung, Drall, Deckkraft, Glut
  attribute vec4 iC;   // Auftrieb, Luftwiderstand, Windanteil, Ballen + Höhe über dem Boden/50 (Nachkomma, 0 = kein Boden)
  attribute vec3 iCol;
  uniform float uTime;
  uniform float uClear;
  uniform vec2 uWind;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vGlow;
  varying vec3 vCol;
  varying float vRot;
  varying vec3 vLv;
  varying float vAge;
  varying float vGnd;
  uniform vec3 uPuffSun;
  #include <fog_pars_vertex>
  #ifdef USE_FOG
  uniform float fogNear;
  #endif
  void main() {
    float age = uTime - iA.x;
    float L = iA.y;
    if (age < 0.0 || age >= L || iA.x < uClear) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vAlpha = 0.0; return; }
    float t = age / L;
    float k = max(iC.y, 1e-3);
    float e = exp(-k * age);
    float hor = (1.0 - e) / k;
    float r = iC.x / k;
    // Wind wirkt erst nach und nach (Anteil steigt im ersten Viertel des Lebens auf 1)
    float s1 = 0.26667 * L;
    float wi = age <= s1 ? 0.2 * age + 1.5 * age * age / L : 0.2 * s1 + 1.5 * s1 * s1 / L + (age - s1);
    vec3 p = iP0 + vec3(iV0.x * hor + uWind.x * iC.z * wi, r * age + (iV0.y - r) * hor, iV0.z * hor + uWind.y * iC.z * wi);
    float g = 1.0 - pow(1.0 - t, 3.5);
    float size = iA.z + (iA.w - iA.z) * g;
    // langlebige Fahnen stehen nach einer halben Sekunde voll: sonst klafft zwischen Herd und Rauch eine Lücke von vielen Metern
    float fade = min(1.0, max(t / 0.06, age * 2.2)) * pow(1.0 - t, 1.35);
    float rot = iB.x + iB.y * age;
    // Update 6.0 (1.4): vier gerechnete Rauchballen (Normalen, Eigenschatten, Dichte); die Ballen füllen zwei Drittel ihrer Zelle
    float skC = floor(iC.w);
    vUv = (uv + vec2(mod(skC, 2.0), floor(skC * 0.5))) * 0.5;
    vAge = t;
    // Licht: Sonne bzw. ihr Schein unter dem Horizont, immer mit Himmel von oben
    vLv = normalize((viewMatrix * vec4(uPuffSun.x, max(uPuffSun.y, 0.0) + 0.75, uPuffSun.z, 0.0)).xyz);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    float c = cos(rot), sn = sin(rot);
    vec2 skO = mat2(c, -sn, sn, c) * position.xy * size * 1.36;
    mvPosition.xy += skO;
    // Bodenkontakt: Höhe dieses Punkts der Wolke über Boden oder Wasser, in Anteilen der Wolke (weicher Auslauf statt gerader Schnittkante)
    float skF = fract(iC.w);
    vGnd = skF > 0.005 ? (p.y - iP0.y + (skF - 0.01) * 50.0 + dot(skO, viewMatrix[1].xy)) / (0.16 * size + 0.25) : 9.0;
    // Update 6.0: Rauch dicht vor der Linse blendet aus (Abstand 0,8 … 3,2 m, große Wolken ab ihrem eigenen Halbmesser). Eine Wolke, in der
    // die Kamera steht, legte sonst einen grauen Schleier über das ganze Bild: Gegner in 5 m Entfernung waren Schemen
    float skLens = -mvPosition.z;
    vAlpha = iB.z * fade * smoothstep(0.8, 3.2, skLens) * smoothstep(0.35 * size, 1.15 * size + 0.6, skLens);
    // Glut klingt in Sekunden ab, nicht in Anteilen des Lebens: sonst glimmt eine Rauchsäule noch zehn Meter über dem Feuer
    vGlow = iB.w * exp(-1.7 * age) * max(0.0, 1.0 - t * 2.5);
    // Ruß verdünnt sich beim Aufsteigen: dunkler Rauch wird nach oben heller und grauer, heller bleibt
    vCol = mix(iCol, max(iCol, vec3(0.44, 0.45, 0.47)), 0.72 * smoothstep(0.06, 0.85, t));
    vRot = rot;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
    #ifdef USE_FOG
    // große Rauchfahnen sind ein Seezeichen: der blaue Dunst der Ferne deckt sie weniger zu, echter Nebel (Nebelform 1) wie alles andere
    vFogDepth *= 1.0 - 0.55 * smoothstep(14.0, 30.0, iA.w) * (1.0 - clamp(fogNear, 0.0, 1.0));
    #endif
  }`,
  frag: /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uLit;
  uniform vec3 uShade;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vGlow;
  varying vec3 vCol;
  varying float vRot;
  varying vec3 vLv;
  varying float vAge;
  varying float vGnd;
  #include <fog_pars_fragment>
  void main() {
    vec4 t = texture2D(uMap, vUv);
    // Normale des Ballens, mit der Wolke gedreht: das Licht bleibt am Himmel stehen
    vec2 n = t.rg * 2.0 - 1.0;
    float c = cos(vRot), sn = sin(vRot);
    n = vec2(c * n.x + sn * n.y, c * n.y - sn * n.x);
    float nz = sqrt(max(1.0 - dot(n, n), 0.0));
    float skD = dot(vec3(n, nz), vLv);
    float skDense = smoothstep(0.3, 0.75, vAlpha);
    float lit = clamp(skD * 0.66 + 0.4, 0.0, 1.0) * (0.55 + 0.45 * t.b);
    lit = mix(0.42 + 0.5 * lit, lit, skDense);
    // Pulverdampf und Ruß sind neutral grau: der blaue Wolkenschatten des Himmels färbt sie nur zu einem Fünftel (sonst wirkt Rauch lila)
    vec3 skSh = mix(vec3(dot(uShade, vec3(0.2126, 0.7152, 0.0722))), uShade, 0.2);
    vec3 col = mix(skSh, uLit, lit) * vCol * (0.62 + 0.38 * t.b);
    // Glut von unten (brennende Schiffe, Mündungsfeuer): in den Falten und an der Unterseite
    float skU = clamp(0.55 - 0.75 * n.y, 0.0, 1.0);
    // schwache Glut wärmt den Rauch nur bräunlich (Orange auf Weiß addiert ergäbe Rosa), erst starke leuchtet selbst
    float skG = vGlow * skU * skU * (1.35 - t.b);
    col *= mix(vec3(1.0), vec3(0.98, 0.76, 0.52), min(1.0, skG * 2.2));
    col = mix(col, vec3(2.1, 0.74, 0.13), smoothstep(0.22, 1.1, skG));
    // zerfällt vom Rand her in Fetzen, statt als Ganzes blasser zu werden
    float th = smoothstep(0.3, 1.0, vAge) * 0.62;
    float a = smoothstep(th, th + 0.52 + 0.28 * smoothstep(0.1, 0.6, vAge), t.a) * vAlpha * smoothstep(-0.05, 1.0, vGnd);
    // dünner Rauch (Herdfeuer, Nachzügler) hat keine Blumenkohl-Kante: er läuft zum Rand hin weich aus und wird durchleuchtet
    a *= mix(1.0 - smoothstep(0.1, 0.8, length(fract(vUv * 2.0) * 2.0 - 1.0) + (0.55 - t.b) * 0.9), 1.0, skDense);
    if (a < 0.004) discard;
    gl_FragColor = vec4(col, a);
    #include <fog_fragment>
  }`,
};

const FALL: ShaderPart = {
  vert: /* glsl */ `
        varying vec2 vUv;
        #include <fog_pars_vertex>
        void main() {
          vUv = uv;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
  frag: /* glsl */ `
        uniform float uTime;
        uniform vec3 uWater;
        uniform vec3 uDeep;
        uniform vec3 uFoam;
        varying vec2 vUv;
        #include <fog_pars_fragment>
        float hh(float x) { x = fract(x * 0.1031); x *= x + 33.33; x *= x + x; return fract(x); }
        void main() {
          float col = floor(vUv.x * ${(2400 * WORLD_SCALE).toFixed(1)});
          float sp = 0.7 + hh(col) * 0.8;
          float s = fract(vUv.y * 7.0 * sp + uTime * 0.9 * sp + hh(col) * 9.0);
          float streak = smoothstep(0.45, 1.0, s);
          float top = smoothstep(0.93, 1.0, vUv.y);
          vec3 c = mix(mix(uDeep, uWater, smoothstep(0.3, 0.95, vUv.y)), uFoam, clamp(streak * 0.7 + top * 0.9, 0.0, 1.0));
          // unten löst sich das Wasser in Nebel auf
          float a = smoothstep(0.0, 0.55, vUv.y) * 0.96;
          c = mix(vec3(0.85, 0.9, 0.95) * uWater * 1.6, c, smoothstep(0.1, 0.6, vUv.y));
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
};

/** Teil-Nummern (= Wert von `uSkPart`) */
export const NOFOG_PART = { beam: 0, lens: 1, core: 2, dust: 3, pool: 4, flow: 5, drops: 6, rain: 7, rainbow: 8 } as const;
export const FOG_PART = { coal: 0, glass: 1, particle: 2, smoke: 3, fall: 4, window: 5, lava: 6 } as const;

export const NOFOG_PARTS: ShaderPart[] = [BEAM, LENS, CORE, DUST, POOL, FLOW, DROPS, RAIN, RAINBOW];
export const FOG_PARTS: ShaderPart[] = [COAL, GLASS, PARTICLE, SMOKE, FALL, WINDOW_PART, LAVA_PART];

let nofog: MergedShader | null = null;
let fog: MergedShader | null = null;
/** Gebündelter Effekt-Shader ohne Nebel (einmal gebaut, für alle Materialien derselbe Text) */
export const nofogFx = (): MergedShader => (nofog ??= mergeShaders(NOFOG_PARTS));
/** Gebündelter Effekt-Shader mit Nebel */
export const fogFx = (): MergedShader => (fog ??= mergeShaders(FOG_PARTS));
