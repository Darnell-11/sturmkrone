// Update 6.0 · Porträt-Unschärfe der Gespräche: die Tiefenunschärfe aus `postprocessing` füllt Lichter mit dem hellsten Nachbarn auf – bei kleinen
// Radien unauffällig, bei der offenen Blende eines Porträts wird daraus ein Mosaik mit harten Kanten. Im Gespräch rechnen dieselben vier Durchgänge
// (keine neuen Programme, keine neuen Bilder) stattdessen ein echtes, nach Unschärfe gewichtetes Mittel: weicher Hintergrund ohne dunklen Hof um die
// Figuren, weiche Schulter im Vordergrund. Außerhalb der Gespräche (`skP` = 0) bleibt das Bild unverändert.
import { KernelSize, type DepthOfFieldEffect } from 'postprocessing';
import { Vector4, type ShaderMaterial } from 'three';

/**
 * Objektiv: volle Unschärfe `min` Meter hinter dem Gesicht (bzw. `k` · Abstand), davor bleibt der Kopf in der Zone `zone` ganz scharf; `blur` =
 * Radius der Zerstreuungskreise als Anteil der Bildhöhe, `near` = Anteil davon für die Schulter im Vordergrund, `ao` = so viel Umgebungsverdeckung
 * verliert der unscharfe Hintergrund, `side` = so weit neben dem Gesicht (m, von … bis) wird auch weich, was genauso weit weg ist wie das Gesicht:
 * eine Hausecke neben der Figur stand sonst messerscharf im weichen Bild. Verdeckung verliert er ganz, denn sie wird nach der Unschärfe aufgetragen – schon ein Rest zeichnete haarfeine Kanten und Rillen hinein.
 */
export const PORTRAIT_DOF = { min: 1.15, k: 0.36, zone: 0.17, blur: 0.027, near: 0.5, ao: 1, side: [0.64, 0.98] as readonly [number, number] };

/** Blende 0 … 1, Vordergrund-Anteil, scharfe Zone (m), seitliche Grenze (x = Seitenlage des Gesichts je Meter Tiefe, y/z = `side`, w = Blende): geteilt von allen Durchgängen */
export const portraitU = { skP: { value: 0 }, skNear: { value: 0 }, skZone: { value: 0 }, skSide: { value: new Vector4(0, PORTRAIT_DOF.side[0], PORTRAIT_DOF.side[1], 0) } };

const COC_OLD = 'float magnitude=smoothstep(0.0,focusRange,abs(signedDistance));gl_FragColor.rg=magnitude*vec2(step(signedDistance,0.0),step(0.0,signedDistance));';
const COC_NEW = 'float magnitude=smoothstep(skZone,skZone+focusRange,abs(signedDistance));float skLat=skSide.w*smoothstep(skSide.y,skSide.z,abs(viewPosition.x-skSide.x*viewPosition.z))*step(-0.5,signedDistance);gl_FragColor.rg=vec2(skNear*magnitude*step(signedDistance,0.0),max(magnitude*step(0.0,signedDistance),skLat));';
/** `m` dreht das Muster je Bildpunkt ein wenig: ohne die Drehung zeichneten die 64 Punkte feine Linien parallel zu jedem Umriss in den weichen Grund */
const TAPS = (n: number, k: string, m = '') => `for(int i=0;i<${n};++i){vec4 kn=${k}[i];skTap(step*(${m}kn.xy)+vUv,skA,skW);skTap(step*(${m}kn.zw)+vUv,skA,skW);}`;
const TURN = 'float skR=0.8*(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))))-0.5);mat2 skM=mat2(cos(skR),sin(skR),-sin(skR),cos(skR));';

/** Quelltext der vier Unschärfe-Durchgänge ergänzen (Gewichte: hinten nur, was selbst unscharf ist; vorn alles) */
export function portraitBokeh(src: string): string {
  const head = `uniform float skP;
void skTap(vec2 uv,inout vec4 a,inout float w){
#ifdef FOREGROUND
a+=textureLod(inputBuffer,uv,0.0);w+=1.0;
#else
float c=min(textureLod(cocBuffer,uv,0.0).g*scale,1.0);vec4 t=textureLod(inputBuffer,uv,0.0);
#if PASS == 1
a+=t;
#else
a+=t*c;
#endif
w+=c;
#endif
}
void main(){`;
  const block = `vec4 skN=vec4(0.0);if(skP>0.0){vec4 skA=vec4(0.0);float skW=0.0;
#if PASS == 1
${TURN}${TAPS(32, 'kernel64', 'skM*')}
#else
skTap(vUv,skA,skW);${TAPS(8, 'kernel16')}
#endif
skN.rgb=skA.rgb/max(skW,1e-3);
#ifndef FOREGROUND
#if PASS == 2
skN.rgb*=min(coc,1.0);
#endif
#endif
skN.a=textureLod(inputBuffer,vUv,0.0).a;}
if(skP<1.0){
#if PASS == 1
vec4 acc`;
  const out = src.replace('void main(){', head).replace('#if PASS == 1\nvec4 acc', block).replace(/gl_FragColor=maxValue;\s*#endif/, 'gl_FragColor=maxValue;\n#endif\n}\ngl_FragColor=mix(gl_FragColor,skN,skP);');
  if (out.split('skP').length < 5) throw new Error('Porträt-Unschärfe: Quelltext der Bibliothek hat sich geändert');
  return out;
}
export function portraitCoc(src: string): string {
  if (!src.includes(COC_OLD)) throw new Error('Porträt-Unschärfe: Schärfeberechnung der Bibliothek hat sich geändert');
  return src.replace(COC_OLD, COC_NEW).replace('void main', 'uniform float skNear;uniform float skZone;uniform vec4 skSide;void main');
}

interface Passes { blurPass: { kernelSize: KernelSize }; bokehNearBasePass: Pass; bokehNearFillPass: Pass; bokehFarBasePass: Pass; bokehFarFillPass: Pass }
interface Pass { fullscreenMaterial: ShaderMaterial }

export function patchPortraitDof(dof: DepthOfFieldEffect) {
  const coc = dof.cocMaterial, d = dof as unknown as Passes;
  coc.fragmentShader = portraitCoc(coc.fragmentShader);
  coc.uniforms.skNear = portraitU.skNear; coc.uniforms.skZone = portraitU.skZone; coc.uniforms.skSide = portraitU.skSide;
  coc.needsUpdate = true;
  for (const p of [d.bokehNearBasePass, d.bokehNearFillPass, d.bokehFarBasePass, d.bokehFarFillPass]) {
    const m = p.fullscreenMaterial;
    m.fragmentShader = portraitBokeh(m.fragmentShader);
    m.uniforms.skP = portraitU.skP;
    m.needsUpdate = true;
  }
}

/**
 * Blende je Bild: `pk` 0 … 1, `base` = Zerstreuungskreis der normalen Kamera, `slope` = Seitenlage des Gesichts je Meter Tiefe im Blickraum (x ÷ z);
 * liefert die Größe in Bildpunkten des Unschärfe-Bilds
 */
export function portraitBlend(dof: DepthOfFieldEffect, pk: number, base: number, slope = 0): number {
  const p = pk < 0.015 ? 0 : pk > 0.985 ? 1 : pk;
  portraitU.skP.value = p; portraitU.skNear.value = PORTRAIT_DOF.near * p; portraitU.skZone.value = PORTRAIT_DOF.zone * p; portraitU.skSide.value.x = slope; portraitU.skSide.value.w = p;
  // weicher Rand der Schulter im Vordergrund: die Schärfekarte läuft weiter aus (mehr Durchgänge desselben Programms)
  const b = (dof as unknown as Passes).blurPass, want = p > 0 ? KernelSize.HUGE : KernelSize.MEDIUM;
  if (b.kernelSize !== want) b.kernelSize = want;
  return base + (PORTRAIT_DOF.blur * dof.resolution.height - base) * p;
}
