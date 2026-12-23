import { Color, ShaderChunk, Vector3, Vector4 } from 'three';

/**
 * Atmosphärischer Distanznebel für die ganze Welt (ersetzt den linearen Nebel von three.js):
 *  - verdichtet sich exponentiell mit der Entfernung (natürlicher als eine lineare Rampe),
 *  - liegt über dem Meer dichter als in der Höhe (Berggipfel und Masten ragen heraus),
 *  - nimmt in Richtung Sonne deren Lichtfarbe auf (Dunst leuchtet im Gegenlicht, abends golden).
 * Reichweite steuert Fog.far der Szene (Wetter und Grafikstufe). Seit 4.4.1 trägt Fog.near die FORM des Nebels (0 … 1):
 *  0 = klare Luft (Luftperspektive: die Nähe bleibt klar, zum Ende der Weite schließt sich der Dunst), 1 = echter Nebel (dicht ab der Kamera,
 *  exponentiell). So bekommen alle Materialien mit Nebel denselben Verlauf, auch Effekte ohne eigene Uniforms.
 * Materialien ohne die Sonnen-Uniforms (Effekte) bekommen denselben Verlauf, nur ohne Sonnenleuchten.
 *
 * Update 6.0 (1.1/1.2): **ein Dunst für Himmel, Meer und Inseln.** `skHazeColor` rechnet die Dunstfarbe je Blickrichtung (warme Sonnenseite, kühle
 * Gegenseite, Mie-Hof) – der Himmels-Shader nimmt am Horizont genau dieselbe Funktion, darum versinken ferne Küsten nahtlos im Morgen-, Gold-
 * oder Monddunst. Nebelbänke und Regenvorhänge ferner Wetterzellen sind keine Körper mehr, sondern weiche Volumen (`skFogBanks`: Dichte
 * (1 − r²)², entlang des Blickstrahls geschlossen integriert) – ohne Kante, ohne Netz, in jedem Material und im Himmel gleich.
 * **Neue Uniforms hier müssen bei 0 neutral sein** (Materialien ohne `fogUniforms` lesen 0): Farben deshalb als Differenz zur Nebelfarbe.
 */
/** So viele Nebelbänke/Regenvorhänge kennt der Shader gleichzeitig (die nächsten zählen) */
export const FOG_BANKS = 4;
export const fogShared = {
  skFogSunDir: { value: new Vector3(0, 1, 0) },
  skFogSunCol: { value: new Color(1, 0.9, 0.7) },
  /** Stärke des Sonnenleuchtens im Dunst (0 nachts) */
  skFogHaze: { value: 0.5 },
  /** Bodennebel 0 … 1: dichter nahe der Wasserlinie (Morgen, Abend, Nacht, Sturm) */
  skFogGround: { value: 0.2 },
  /** Dunstfarbe zur Sonne hin und auf der Gegenseite, je als Differenz zur Nebelfarbe (0 = neutral) */
  skFogWarm: { value: new Vector3() },
  skFogCool: { value: new Vector3() },
  /** Himmelsrichtung der Sonne (x, z; auch unter dem Horizont: die Dämmerung glüht dort nach). y = dunkle Wolkendecke 0 … 1 (0 = neutral): ferne
   *  Gipfel stehen dann im Grau der Wolkenunterseite statt als helle Schablonen davor, nur ihr Fuß bleibt im lichten Dunst der Kimm */
  skFogAz: { value: new Vector3(1, 0, 0) },
  /** Dunkle Wolkenwand in Luv: Himmelsrichtung x, z und Stärke – darunter ist auch der Dunst über der Kimm dunkel (0 = neutral) */
  skFogBk: { value: new Vector3() },
  /** Nebelbänke: Mitte x, z (Welt), Halbmesser (m), Dichte (1/m) – und Farbe (linear) mit Höhe (m) */
  skBank: { value: Array.from({ length: FOG_BANKS }, () => new Vector4(0, 0, 1, 0)) }, // Achtung: `new Vector4()` hat w = 1
  /** 1 nur für die Horizont-Silhouetten (islandHorizon.ts setzt eine eigene 1); hier 0, damit ein geteiltes Programm nie den fremden Wert behält */
  skSil: { value: 0 },
  skBankC: { value: Array.from({ length: FOG_BANKS }, () => new Vector4(0, 0, 0, 60)) },
};

/** Im onBeforeCompile eines Materials: Sonnen-Uniforms für den Nebel anhängen */
export function fogUniforms(shader: { uniforms: Record<string, unknown> }) {
  Object.assign(shader.uniforms, fogShared);
}

/** Dunstfarbe je Blickrichtung `d` (Einheitsvektor) – dieselbe Rechnung für Nebel und Himmel */
export const HAZE_GLSL = /* glsl */ `
vec3 skHazeColor( vec3 d, vec3 base, vec3 warm, vec3 cool, vec3 az, vec3 sunDir, vec3 sunCol, float haze, vec3 bk ) {
  float skHl = max( length( d.xz ), 1e-3 ), skA = dot( d.xz, az.xz ) / skHl;
  float skW = pow( max( 0.5 + 0.5 * skA, 1e-4 ), 1.5 );
  vec3 c = max( base + mix( cool, warm, skW ), vec3( 0.0 ) );
  c *= mix( vec3( 1.0 ), vec3( 0.3, 0.355, 0.42 ), bk.z * smoothstep( -0.35, 0.85, dot( d.xz, bk.xy ) / skHl ) );
  float skCos = dot( d, sunDir );
  float skG = 0.72;
  float skMie = ( 1.0 - skG * skG ) / pow( max( 1.0 + skG * skG - 2.0 * skG * skCos, 1e-3 ), 1.5 );
  return mix( c, sunCol, clamp( pow( max( skCos, 1e-4 ), 6.0 ) * 0.42 + skMie * 0.03, 0.0, 1.0 ) * haze );
}
`;

/**
 * Nebelbänke entlang des Blickstrahls (Anfang `ro`, Einheitsrichtung `rd`, Länge `tm`): rgb = Eigenfarbe × Deckung, a = Durchlässigkeit.
 * Dichte (1 − r²)² im flachen Ellipsoid; mit s = t + B/C bleibt das Integral ein Polynom fünften Grades (auch auf Kilometer genau).
 */
export const FOG_BANK_GLSL = /* glsl */ `
uniform vec4 skBank[${FOG_BANKS}];
uniform vec4 skBankC[${FOG_BANKS}];
vec4 skFogBanks( vec3 ro, vec3 rd, float tm ) {
  vec4 acc = vec4( 0.0, 0.0, 0.0, 1.0 );
  for ( int i = 0; i < ${FOG_BANKS}; i ++ ) {
    vec4 b = skBank[ i ];
    if ( b.w <= 0.0 ) continue;
    vec3 ir = vec3( 1.0 / b.z, 1.0 / skBankC[ i ].w, 1.0 / b.z );
    vec3 o = vec3( ro.x - b.x, ro.y, ro.z - b.y ) * ir, v = rd * ir;
    float C = dot( v, v ), B = dot( o, v );
    float D = 1.0 - dot( o, o ) + B * B / C;
    if ( D <= 0.0 ) continue;
    float h = sqrt( D / C ), s0 = max( B / C, - h ), s1 = min( tm + B / C, h );
    if ( s1 <= s0 ) continue;
    vec2 s = vec2( s0, s1 ), s2 = s * s;
    vec2 F = s * ( D * D - s2 * ( 0.6666667 * D * C - 0.2 * C * C * s2 ) );
    float st = 1.0;
    if ( skBankC[ i ].w > 300.0 ) {
      // Regenvorhang: schräge Schauerbahnen mit helleren Lücken statt eines glatten Flecks
      vec2 c = b.xy - ro.xz; float u = ( rd.x * c.y - rd.z * c.x ) / max( length( c ), 1.0 ) + rd.y * 0.34;
      float R = length( c ) / b.z;
      st = 1.0 + 0.34 * sin( u * R * 9.0 + b.x ) * sin( u * R * 5.3 + 1.7 ) + 0.2 * sin( u * R * 23.0 + 0.9 ) + 0.1 * sin( u * R * 47.0 + b.y );
      st *= 1.0 - 0.3 * smoothstep( 0.0, 0.3, rd.y );
    }
    float T = exp( - b.w * st * max( F.y - F.x, 0.0 ) );
    acc.rgb = acc.rgb * T + skBankC[ i ].rgb * ( 1.0 - T );
    acc.a *= T;
  }
  return acc;
}
`;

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
  uniform vec3 skFogWarm;
  uniform vec3 skFogCool;
  uniform vec3 skFogAz;
  uniform vec3 skFogBk;
  uniform float skSil;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  ${HAZE_GLSL}
  ${FOG_BANK_GLSL}
#endif`;
  ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float skFogT = 0.0;
    float skShapeK = 1.0;
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float skShape = clamp( fogNear, 0.0, 1.0 );
    // Update 6.0: echter Nebel lässt die ersten rund 25 m klar (weich anlaufend: 10 m zählen als 2 m, 50 m als 29 m) – im Kampf behalten Figuren
    // ihren Kontrast, erst die Ferne versinkt
    float skFogZ = max( vFogDepth, 0.0 );
    skFogZ -= 24.0 * skShape * ( 1.0 - exp( - skFogZ / 24.0 ) );
    float skFogT = skFogZ / max( fogFar, 1.0 );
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
  // abends golden. Nur im Dunst der klaren Luft (skFogHaze), nicht im echten Nebel. Update 6.0: am Ende der Sichtweite läuft die Tönung aus,
  // damit die Farbe genau in den Himmel über der Wasserlinie mündet.
  float skRay = 0.0, skShade = 1.0;
  if ( skFogLen > 1e-3 ) {
    vec3 skFogD = vSkFogDir / skFogLen;
    skFogC = skHazeColor( skFogD, fogColor, skFogWarm, skFogCool, skFogAz, skFogSunDir, skFogSunCol, skFogHaze, skFogBk );
    // im Nebel wird es zum Boden hin dunkler (das Licht kommt von oben): Tiefe statt einer gleichmäßigen Fläche
    skFogC *= 1.0 - 0.22 * skShapeK * ( 1.0 - smoothstep( -0.42, 0.0, skFogD.y ) );
    // ferne Gipfel vor einer dunklen Decke oder Wolkenwand: ihr Dunst trägt deren Grau, sie sind nie heller als der Himmel dahinter
    float skBack = 1.0 - skShapeK * skShapeK;
    float skWallK = 0.95 * skFogBk.z * smoothstep( -0.35, 0.7, dot( skFogD.xz, skFogBk.xy ) / max( length( skFogD.xz ), 1e-3 ) );
    skFogC *= 1.0 - 0.68 * max( skFogAz.y, skWallK * ( 1.0 - skSil ) ) * skBack * smoothstep( 0.0, 0.012, skFogD.y );
    // Silhouetten am Horizont (skSil = 1, sonst 0) liegen vor einer aufziehenden Gewitterwand ganz in ihrem Schatten: Eigenfarbe und Dunst zusammen
    skShade = 1.0 - 0.62 * skSil * skWallK * skBack;
    float skSun = max( dot( skFogD, skFogSunDir ), 0.0 );
    skRay = ( 1.0 - 0.75 * skSun * skSun ) * skFogHaze * ( 1.0 - skShapeK ) * ( 1.0 - smoothstep( 0.45, 0.95, skFogT ) );
    skFogC = mix( skFogC, skFogC * vec3( 0.8, 0.93, 1.13 ), skRay * 0.7 );
  }
  vec3 skFog3 = clamp( fogFactor * mix( vec3( 1.0 ), vec3( 0.93, 1.0, 1.09 ), skRay ), 0.0, 1.0 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, skFogC, skFog3 ) * skShade;
  if ( skFogLen > 1e-3 ) {
    // Nebelbänke und Regenvorhänge zwischen Kamera und Punkt
    vec4 skBk = skFogBanks( cameraPosition, vSkFogDir / skFogLen, skFogLen );
    gl_FragColor.rgb = gl_FragColor.rgb * skBk.a + skBk.rgb;
  }
#endif`;
}

/**
 * Wetterzellen für Himmel und Dunst (Update 6.0, 1.1): die Ereignis-Darstellung (world/worldEventView.ts) trägt je Bild Lage, Art und Stärke ein,
 * die Umgebung macht daraus Gewittertürme im Wolken-Durchgang, Regenvorhänge und Nebelbänke. Feste Plätze, nichts Neues je Bild.
 */
export interface SkyCell { kind: 'gewitter' | 'nebel'; x: number; z: number; r: number; k: number }
export const SKY_CELLS = 8;
export const skyCells: SkyCell[] = Array.from({ length: SKY_CELLS }, () => ({ kind: 'nebel' as SkyCell['kind'], x: 0, z: 0, r: 1, k: 0 }));
