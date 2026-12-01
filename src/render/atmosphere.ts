import { Color, ShaderChunk, Vector3 } from 'three';

/**
 * Atmosphärischer Distanznebel für die ganze Welt (ersetzt den linearen Nebel von three.js):
 *  - verdichtet sich exponentiell mit der Entfernung (natürlicher als eine lineare Rampe),
 *  - liegt über dem Meer dichter als in der Höhe (Berggipfel und Masten ragen heraus),
 *  - nimmt in Richtung Sonne deren Lichtfarbe auf (Dunst leuchtet im Gegenlicht, abends golden).
 * Reichweite steuert Fog.far der Szene (Wetter und Grafikstufe). Seit 4.4.1 trägt Fog.near die FORM des Nebels (0 … 1):
 *  0 = klare Luft (Luftperspektive: die Nähe bleibt klar, zum Ende der Weite schließt sich der Dunst), 1 = echter Nebel (dicht ab der Kamera,
 *  exponentiell). So bekommen alle Materialien mit Nebel denselben Verlauf, auch Effekte ohne eigene Uniforms.
 * Materialien ohne die Sonnen-Uniforms (Effekte) bekommen denselben Verlauf, nur ohne Sonnenleuchten.
 */
export const fogShared = {
  skFogSunDir: { value: new Vector3(0, 1, 0) },
  skFogSunCol: { value: new Color(1, 0.9, 0.7) },
  /** Stärke des Sonnenleuchtens im Dunst (0 nachts) */
  skFogHaze: { value: 0.5 },
  /** Bodennebel 0 … 1: dichter nahe der Wasserlinie (Morgen, Abend, Nacht, Sturm) */
  skFogGround: { value: 0.2 },
};

/** Im onBeforeCompile eines Materials: Sonnen-Uniforms für den Nebel anhängen */
export function fogUniforms(shader: { uniforms: Record<string, unknown> }) {
  Object.assign(shader.uniforms, fogShared);
}

let installed = false;
export function installAtmosphere() {
  if (installed) return;
  installed = true;
  ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vSkFogDir;
#endif`;
  ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  // Blickstrahl von der Kamera zum Punkt in Weltrichtung (Zeilenvektor × Matrix = umgekehrte Drehung)
  vSkFogDir = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;
#endif`;
  ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vSkFogDir;
  uniform vec3 skFogSunDir;
  uniform vec3 skFogSunCol;
  uniform float skFogHaze;
  uniform float skFogGround;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
  ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float skFogT = 0.0;
    float skShapeK = 1.0;
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float skFogT = max( vFogDepth, 0.0 ) / max( fogFar, 1.0 );
    float skShape = clamp( fogNear, 0.0, 1.0 );
    float skShapeK = skShape;
    float skT2 = skFogT * skFogT;
    float fogFactor = 1.0 - exp( - ( skFogT * mix( 0.62, 2.5, skShape ) + skT2 * skT2 * mix( 3.8, 1.2, skShape ) ) );
  #endif
  // Höhennebel: mittlere Höhe entlang des Blickstrahls. Zum Ende der Sichtweite schließt sich der Nebel auch in der
  // Höhe ganz – Berggipfel werden an der Kamera-Fernebene sonst halb sichtbar abgeschnitten.
  float skFogH = cameraPosition.y + vSkFogDir.y * 0.5;
  fogFactor *= mix( mix( 1.0, 0.6, smoothstep( 8.0, 140.0, skFogH ) ), 1.0, smoothstep( 0.7, 1.0, skFogT ) );
  // Bodennebel: nahe dem Meeresspiegel dichter, nach oben dünner (tiefe Täler und Wasserlinie füllen sich zuerst)
  float skLow = 1.0 - smoothstep( 0.0, 55.0, skFogH );
  fogFactor = mix( fogFactor, min( 1.0, fogFactor * 1.7 + 0.04 * skFogT ), skLow * skFogGround );
  vec3 skFogC = fogColor;
  float skFogLen = length( vSkFogDir );
  // 4.94A – weiche Rayleigh-/Mie-Streuung für ferne Inseln und Schiffe: abseits der Sonne streut die Luft Blau ein (Rayleigh: der Dunst über
  // fernen Silhouetten wird kühl-blau, Blau schließt sich zuerst), zur Sonne hin leuchtet ein enger, heller Hof (Mie, Henyey-Greenstein) –
  // abends golden. Nur im Dunst der klaren Luft (skFogHaze), nicht im echten Nebel.
  float skRay = 0.0;
  if ( skFogLen > 1e-3 ) {
    float skCos = dot( vSkFogDir / skFogLen, skFogSunDir );
    float skSun = max( skCos, 0.0 );
    float skG = 0.72;
    float skMie = ( 1.0 - skG * skG ) / pow( max( 1.0 + skG * skG - 2.0 * skG * skCos, 1e-3 ), 1.5 );
    skFogC = mix( skFogC, skFogSunCol, clamp( pow( skSun, 6.0 ) * 0.8 + skMie * 0.045, 0.0, 1.0 ) * skFogHaze );
    skRay = ( 1.0 - 0.75 * skSun * skSun ) * skFogHaze * ( 1.0 - skShapeK );
    skFogC = mix( skFogC, skFogC * vec3( 0.8, 0.93, 1.13 ), skRay * 0.7 );
  }
  vec3 skFog3 = clamp( fogFactor * mix( vec3( 1.0 ), vec3( 0.93, 1.0, 1.09 ), skRay ), 0.0, 1.0 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, skFogC, skFog3 );
#endif`;
}
