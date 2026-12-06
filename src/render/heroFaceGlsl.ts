// Patch 4.9.5b – Gesichts-Ebene der Hero-Haut (im Figuren-Programm, nur Uniforms: kein eigenes Programm).
// Arbeitet im Raum des Körpernetzes vor Morph und Skinning (vSkFxPos, Meter, y oben, −z vorn): alles klebt am Gesicht und folgt den Gesichtsreglern.
//  • Gesichts-Grundbild (Frontalprojektion, ≈ 0,17 mm je Pixel) ersetzt die grobe Körpertextur im Gesicht – ohne gemalte Augen und Brauen.
//  • Augen (Lederhaut, Iris mit Fasern, Limbus, Pupille, Lidschatten), Lidschlag und Blick; Wimpern, Lidstrich und Lidfalte.
//  • Brauen aus Härchen (fünf Formen, Dicke, Ausdruck), Lidschatten, Lippenfarbe, Rouge, Sommersprossen, Narben und Tätowierungen.
// Alle Maße in Metern. Ableitungen (fwidth, Textur-Mip) nur im gleichförmigen Teil oben – in Zweigen wird nur noch mit der Pixelgröße pxW
// gerechnet. Feine Muster blenden in der Ferne in ihren Mittelwert über (kein Flimmern). Keine umgekehrten smoothstep-Ränder, kein pow mit
// negativer Basis (NaN schwärzt das Bild über Bloom).

import { FACE_CAN } from '../data/heroFaceData';

const g6 = (n: number) => n.toFixed(6);
const CS = FACE_CAN.size;
/** Leinwand-Ausschnitte als UV (v läuft nach oben, die Zeichenfläche nach unten) */
const FW = g6(FACE_CAN.face.w / CS), FV0 = g6(1 - (FACE_CAN.face.y + FACE_CAN.face.h) / CS), FH = g6(FACE_CAN.face.h / CS);
const DU0 = g6(FACE_CAN.data.x / CS), DUW = g6(FACE_CAN.data.w / CS), DV0 = g6(1 - (FACE_CAN.data.y + FACE_CAN.data.h) / CS), DVH = g6(FACE_CAN.data.h / CS);

export const FACE_PARS_GLSL = /* glsl */ `
  uniform float uSkFaceOn;
  uniform sampler2D uSkFaceTex;
  uniform vec4 uSkFaceBox;
  uniform vec4 uSkEyeC;
  uniform vec4 uSkEyeShape;
  uniform vec4 uSkIris;
  uniform vec4 uSkGaze;
  uniform vec4 uSkBrow;
  uniform vec4 uSkBrowTh;
  uniform vec4 uSkBrowIn;
  uniform vec4 uSkBrowOut;
  uniform vec4 uSkBrowCol;
  uniform vec4 uSkShadowC;
  uniform vec4 uSkLip;
  uniform vec4 uSkMouth;
  uniform vec4 uSkPaint;
  uniform vec4 uSkMark;
  uniform float uSkReal;
  // Block C2: Gesichts-Leinwand der Figur (Bemalung + Datenfeld), Auge (Tiefe in m, Lid-/Wimpernschatten, blinde Seite ±1, Leinwand an),
  // Stoppeln (Farbe, Stärke), Gesicht (Haaransatz-Schatten, Kinn-Höhe y, gemalte Brauen aus, Ohr-Grenze z)
  uniform sampler2D uSkFaceCan;
  uniform vec4 uSkEye2;
  uniform vec4 uSkStub;
  uniform vec4 uSkFace2;
  // Block C1 – Zustände des Gesichts für spätere Stufen (gesetzt in FACE_FRAG_GLSL, gelesen von Feinrelief, Lichtmodell und Spiegelung):
  // Auge 0 … 1, Iris 0 … 1, Hornhaut-Normale und nach innen gewölbte Iris-Normale im Blickraum, Verdeckung (1 = frei)
  float skEyeK = 0.0;
  float skIrisK = 0.0;
  vec3 skEyeNv = vec3(0.0, 0.0, 1.0);
  vec3 skIrisNv = vec3(0.0, 0.0, 1.0);
  float skFaceAO = 1.0;
  // Block C2: Normale der Haut vor der Hornhaut-Wölbung (das Auge bekommt nie mehr Licht als die Haut ringsum)
  vec3 skSkinNv = vec3(0.0, 0.0, 1.0);
  // Block C2.5: Augenzone (0 … 1) und Blickrichtung des Gesichts im Blickraum – dort wird die Licht-Normale zum Gesicht hin geglättet
  float skEyeZoneK = 0.0;
  vec3 skFaceFwdV = vec3(0.0, 0.0, 1.0);
  /**
   * Richtung aus dem Netzraum (vor Morph und Skinning) in den Blickraum: der Rahmen kommt aus den Bildschirm-Ableitungen der Lage in beiden
   * Räumen (ox/oy und vx/vy, je Dreieck starr) – ohne Tangenten und ohne die Knochen zu kennen.
   */
  vec3 skFaceToView(vec3 v, vec3 ox, vec3 oy, vec3 vx, vec3 vy) {
    vec3 on = cross(ox, oy), vn = cross(vx, vy);
    float lo = max(dot(on, on), 1e-30), lv = max(dot(vn, vn), 1e-30);
    vec3 r = (dot(v, cross(oy, on)) * vx + dot(v, cross(on, ox)) * vy) / lo + vn * (dot(v, on) / lo) * sqrt(sqrt(lo / lv));
    return r * inversesqrt(max(dot(r, r), 1e-30));
  }
  float skFH(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float skFN(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(skFH(i), skFH(i + vec2(1.0, 0.0)), f.x), mix(skFH(i + vec2(0.0, 1.0)), skFH(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float skFSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-12), 0.0, 1.0); return length(pa - ba * h); }
  /** Linie mit weicher Kante: Abstand d, halbe Breite w, Kantenbreite aa (> 0) */
  float skFLine(float d, float w, float aa) { return 1.0 - smoothstep(w - aa, w + aa, d); }
  /** weiche Glocke ohne pow (x darf negativ sein) */
  float skFG(float x) { return exp(-x * x); }
  float skFH3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  /** Wertrauschen im Raum (Stoppel-Korn: klebt an der Haut, verzerrt nicht an Kiefer und Hals) */
  float skFN3(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(skFH3(i), skFH3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(skFH3(i + vec3(0.0, 1.0, 0.0)), skFH3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
               mix(mix(skFH3(i + vec3(0.0, 0.0, 1.0)), skFH3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(skFH3(i + vec3(0.0, 1.0, 1.0)), skFH3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
  }
`;

export const FACE_FRAG_GLSL = /* glsl */ `
  #ifdef SK_CHAR
  if (uSkFaceOn > 0.5) {
    vec3 fp = vSkFxPos;
    vec3 fnO = normalize(vSkObjN);
    vec2 fuv = vec2((fp.x - uSkFaceBox.x) * uSkFaceBox.z, (fp.y - uSkFaceBox.y) * uSkFaceBox.w);
    // gleichförmig: Textur und Pixelgröße vor allen Zweigen
    vec4 fm = texture2D(uSkFaceTex, clamp(fuv, vec2(0.0), vec2(1.0)));
    float pxW = max(length(fwidth(fp.xy)), 1e-6);
    // Block C1: Rahmen Netzraum → Blickraum (für die Wölbung der Hornhaut), gleichförmig vor allen Zweigen
    vec3 fOx = dFdx(fp), fOy = dFdy(fp);
    vec3 fVx = -dFdx(vViewPosition), fVy = -dFdy(vViewPosition);
    // Block C2 – Gesichts-Leinwand (eine Textur je Figur, vormultipliziert): Bemalung über dem Gesicht und Datenfeld; gleichförmig vor allen Zweigen
    vec4 fo = texture2D(uSkFaceCan, vec2(clamp(fuv.x, 0.0, 1.0) * ${FW}, ${FV0} + clamp(fuv.y, 0.0, 1.0) * ${FH}));
    vec2 fdu = vec2((fp.x - ${g6(FACE_CAN.dataX0)}) / ${g6(FACE_CAN.dataW)}, (fp.y - (uSkFace2.y - ${g6(FACE_CAN.dataBelow)})) / ${g6(FACE_CAN.dataH)});
    vec4 fd = texture2D(uSkFaceCan, vec2(${DU0} + clamp(fdu.x, 0.02, 0.98) * ${DUW}, ${DV0} + clamp(fdu.y, 0.02, 0.98) * ${DVH}));
    float fdIn = uSkEye2.w * step(0.0, fdu.x) * step(fdu.x, 1.0) * step(0.0, fdu.y) * step(fdu.y, 1.0);
    // Richtung zur Kamera im Netzraum (für die Tiefe des Auges hinter der Lidkante)
    vec3 fVo = skFaceToView(normalize(vViewPosition), fVx, fVy, fOx, fOy);
    // Block C2 – weicher Schatten am Haaransatz (Stirn oben, zu den Schläfen hin tiefer): das Haar verdeckt Himmel und Licht; läuft über den Rand
    // des Gesichtsbilds hinaus weiter. Ohne Frisur aus (uSkFace2.x)
    float fHl = uSkFace2.x * smoothstep(0.04, 0.082, fp.y - uSkEyeC.w + 0.45 * max(abs(fp.x) - 0.03, 0.0)) * (1.0 - smoothstep(0.1, 0.15, fp.y - uSkEyeC.w)) * smoothstep(-0.35, 0.2, -fnO.z);
    // Block C1 – Verdeckung am Kopf: was nach unten zeigt (Kinn- und Kieferunterseite, Nasenunterseite, Unterlippe, Brauenwulst über dem Auge),
    // sieht wenig Himmel; der Hals darunter bleibt frei (dort wirft der echte Schatten des Kinns)
    // Block C2.5: Augenzone (Unterlid-Wölbung, Unterseite des Brauenbogens) – dort folgen Verdeckung und Licht der geglätteten Gesichtsform
    float fEyeZ = skFG((abs(fp.x) - uSkEyeC.z) / 0.026) * skFG((fp.y - uSkEyeC.w - 0.004) / 0.02);
    skFaceAO = 1.0 - 0.36 * smoothstep(0.1, 0.85, -fnO.y) * (1.0 - 0.7 * fEyeZ) * smoothstep(uSkEyeC.w - 0.17, uSkEyeC.w - 0.12, fp.y);
    skFaceAO *= 1.0 - 0.3 * fHl;
    // 4.9.5b: unter Kinn und Kiefer zeigt die Haut nach unten – dort streckt die Frontalprojektion den hellen Kieferrand des Bildes zu einer Linie
    // (vom Ohr bis zum Kinn). Unterhalb des Mundes übernimmt bei abwärts gerichteter Haut weich wieder die Körpertextur.
    float fDown = smoothstep(0.28, 0.6, -fnO.y) * (1.0 - smoothstep(0.2, 0.28, fuv.y));
    // Block C2.5: rund um die Augen (Unterlid-Wölbung, Unterseite des Brauenbogens) kippt die Normale vom Frontalbild weg – dort blendete
    // das Gesicht eckig (je Dreieck) auf die gräulichere Körpertextur über: olivgraue Flecken über und dunkle Keile unter den Augen.
    // In dieser kleinen Zone bleibt das Gesichtsbild bis zu stark abgewandten Flächen bestehen (die Verzerrung ist dort klein).
    float fFront = max(smoothstep(0.12, 0.45, -fnO.z), smoothstep(-0.3, 0.05, -fnO.z) * fEyeZ) * (1.0 - fDown);
    skEyeZoneK = fEyeZ;
    skFaceFwdV = skFaceToView(vec3(0.0, 0.0, -1.0), fOx, fOy, fVx, fVy);
    float fw = fFront * smoothstep(0.0, 0.04, fuv.x) * (1.0 - smoothstep(0.96, 1.0, fuv.x)) * smoothstep(0.0, 0.04, fuv.y) * (1.0 - smoothstep(0.95, 1.0, fuv.y));
    float skFaceEye = 0.0;
    float skFaceRough = 1.0;
    if (fw > 0.002) {
      vec3 col = mix(diffuseColor.rgb, diffuse * fm.rgb, fw);
      // Block C2 – Bemalung der Leinwand (Brauen, Narben, Kajal/Kriegsbemalung, Tätowierungen, Wetterung): unter Augen, Wimpern und Lippen
      if (uSkEye2.w > 0.5) { vec3 oc = fo.rgb / max(fo.a, 1e-3); col = mix(col, oc * oc, fo.a * fw); }
      float sx = fp.x < 0.0 ? -1.0 : 1.0;
      float ax = abs(fp.x);
      vec2 ec = uSkEyeC.zw;
      float aaE = pxW * 0.9;
      // ---------- Auge ----------
      vec2 q0 = vec2(ax - ec.x, fp.y - ec.y);
      float tl = uSkEyeShape.w;
      vec2 q = vec2(q0.x * cos(tl) + q0.y * sin(tl), -q0.x * sin(tl) + q0.y * cos(tl));
      float hw = uSkEyeShape.x;
      float t = q.x / hw;
      float tt = clamp(t, -1.0, 1.0);
      float bell = max(1.0 - tt * tt, 1e-5);
      float upY = uSkEyeShape.y * pow(bell, 0.6) * (1.0 - 0.14 * tt);
      float loY = -uSkEyeShape.z * pow(bell, 0.85) * (1.0 + 0.12 * tt);
      float blink = uSkGaze.z;
      float lidY = mix(upY, loY + 0.00015, blink);
      float inOpen = smoothstep(-aaE, aaE, lidY - q.y) * smoothstep(-aaE, aaE, q.y - loY) * (1.0 - smoothstep(0.985, 1.0, abs(t)));
      if (inOpen > 0.001) {
        // Block C2 – das Auge liegt hinter der Lidkante (uSkEye2.x Meter tief): sein Inhalt verschiebt sich entlang der Blickrichtung
        // (Parallaxe) – die Lider stehen plastisch davor, statt dass der Augapfel vorgewölbt auf dem Gesicht sitzt
        vec2 qP = q0 + vec2(-sx * fVo.x, -fVo.y) * (uSkEye2.x / max(-fVo.z, 0.45));
        vec2 ic = vec2(uSkGaze.x * sx, uSkGaze.y + 0.0003);
        vec2 dI = qP - ic;
        float dl = length(dI);
        float r = dl / uSkIris.w;
        // Lederhaut: zu den Winkeln hin schattiger, innen die rosige Tränenkarunkel
        // 4.9.5b: etwas gedämpfter und an die Haut gebunden – bei dunkler Haut leuchtete das Weiß wie aufgemalt
        float skinL = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        // Block C2: Lederhaut gedämpfter (elfenbein statt Papierweiß), zu den Winkeln früher schattig
        vec3 scl = vec3(0.5, 0.468, 0.44) * mix(0.72, 1.0, smoothstep(0.04, 0.3, skinL)) * (1.0 - 0.5 * smoothstep(0.3, 1.0, abs(tt)));
        scl = mix(scl, vec3(0.62, 0.34, 0.32), (1.0 - smoothstep(-0.97, -0.72, tt)) * 0.85);
        // Iris: radiale Fasern (Rauschen auf dem Einheitskreis – keine Naht), heller Kranz um die Pupille, dunkler Limbus
        float pxR = pxW / uSkIris.w;
        float aaI = pxR * 1.3 + 0.012;
        float fibK = 1.0 - smoothstep(0.08, 0.3, pxR);
        vec2 dn = dI / max(dl, 1e-7);
        float fib = mix(0.5, skFN(dn * 7.0 + 3.0) * 0.55 + skFN(dn * 19.0 + vec2(r * 2.2, 7.0)) * 0.45, fibK);
        vec3 irc = uSkIris.rgb;
        vec3 iris = irc * (0.55 + 0.9 * fib);
        float pr = uSkGaze.w;
        // Block C2: der helle Kranz um die Pupille (Collarette) dezent und leicht warm – kein leuchtender Neon-Ring
        iris = mix(iris, min(irc * 1.45 + vec3(0.05, 0.04, 0.022), vec3(1.0)), (1.0 - smoothstep(pr + 0.05, pr + 0.26, r)) * 0.4);
        // Block C1: echte Iris statt Leuchtfarbe – etwas entsättigt und dunkler (sie liegt hinter der Hornhaut im Schatten der Lider),
        // der dunkle Limbus-Ring breiter und dichter
        // Block C2: natürliche Iris – klar entsättigt und tief (tiefes Blau statt Neon), Limbus breit
        iris = mix(vec3(dot(iris, vec3(0.3, 0.59, 0.11))), iris, 0.66) * 0.56;
        iris *= 1.0 - 0.88 * smoothstep(0.62, 1.0, r);
        // Block C2 – Milchauge (blinde Seite uSkEye2.z = ±1): trübe, graublaue Iris, die Pupille nur noch ein Schatten
        float blind = step(0.5, uSkEye2.z * sx);
        iris = mix(iris, vec3(0.3, 0.33, 0.35) * (0.7 + 0.4 * fib), blind * 0.92);
        iris = mix(iris, vec3(0.008), (1.0 - smoothstep(pr - aaI, pr + aaI, r)) * (1.0 - 0.82 * blind));
        float irisK = 1.0 - smoothstep(1.0 - aaI, 1.0 + aaI, r);
        // Block C1: der Limbus läuft weich in die Lederhaut aus (dunkler Hof um die Iris statt einer harten Scheibe)
        scl *= 1.0 - 0.3 * (1.0 - smoothstep(1.0, 1.22, r));
        // Block C1: warme, leicht gerötete Augenwinkel (innen wie außen)
        scl = mix(scl, scl * vec3(1.04, 0.8, 0.74), smoothstep(0.42, 1.0, abs(tt)) * 0.7);
        vec3 eyeC = mix(scl, iris, irisK);
        float eyeH = max(upY - loY, 1e-5);
        // Schatten des Oberlids: weiter Verlauf über das obere Auge und ein dichter, weicher Schlagschatten über die obersten ~20 %
        float lidSh = 0.28 * smoothstep(lidY - eyeH * 0.6, lidY, q.y) + 0.5 * smoothstep(lidY - eyeH * 0.28, lidY - eyeH * 0.03, q.y);
        eyeC *= 1.0 - lidSh;
        // Block C2 – Schattenwurf von Oberlid und Wimpernkranz in das tiefer liegende Auge (uSkEye2.y) und weiche Verdeckung rund um den Lidrand
        eyeC *= 1.0 - uSkEye2.y * 0.32 * smoothstep(lidY - eyeH * 0.55, lidY - eyeH * 0.05, q.y);
        eyeC *= 1.0 - 0.24 * (1.0 - smoothstep(0.0, 0.0012, min(lidY - q.y, q.y - loY)));
        // das Auge liegt in der Höhle: untere Lidkante kräftiger (kein heller Rand unten), darüber die feuchte Tränenlinie
        eyeC *= 1.0 - mix(0.45, 0.3, uSkBrowTh.z) * (1.0 - smoothstep(loY, loY + 0.0013, q.y));
        eyeC += vec3(0.1, 0.095, 0.09) * skFLine(abs(q.y - (loY + 0.0005)), 0.00016, aaE) * (1.0 - smoothstep(0.7, 0.98, abs(tt))) * (1.0 - blink);
        col = mix(col, eyeC, inOpen);
        skFaceEye = inOpen;
        skIrisK = irisK * inOpen * fw;
        // Block C1 – gedachte Wölbung: Lederhaut als Kugel um die Augenmitte, darüber die steilere Hornhaut um die Iris; die Iris-Schale
        // dahinter wölbt sich nach innen (ihr Licht liegt gegenüber dem Glanzpunkt)
        // Block C2: Wölbung um die versetzte Lage, die Lederhaut etwas flacher (Radius 16,5 mm)
        vec2 dS = vec2(sx * qP.x, qP.y);
        vec3 nS = normalize(vec3(dS, -sqrt(max(0.0165 * 0.0165 - dot(dS, dS), 1e-8))));
        vec2 dC = vec2(sx * dI.x, dI.y);
        vec3 nC = vec3(dC, -sqrt(max(0.0068 * 0.0068 - dot(dC, dC), 1e-8)));
        skEyeNv = skFaceToView(normalize(mix(nS, normalize(nC), 1.0 - smoothstep(0.92, 1.3, r))), fOx, fOy, fVx, fVy);
        skIrisNv = skFaceToView(normalize(vec3(-dC * 1.4, nC.z)), fOx, fOy, fVx, fVy);
      }
      // ---------- Lider: Kante, Wimpern, Falte, Lidschatten, Lidstrich ----------
      float lash = uSkBrowCol.w, liner = uSkPaint.x;
      float above = q.y - lidY;
      float sideK = 1.0 - smoothstep(1.0, 1.14, abs(t));
      // Wimpernkranz an der Oberlidkante (mit Lidstrich breiter), außen ein kleiner Schwung
      float rimW = 0.00032 + 0.0005 * lash + 0.0009 * liner;
      float lidRim = skFLine(above - rimW * 0.5, rimW * 0.5, aaE) * sideK * step(-0.0004, above);
      float wing = 0.0;
      if (liner > 0.01) {
        vec2 wa = vec2(hw * 0.92, 0.0002), wb = vec2(hw + 0.0045 * liner, 0.0024 * liner);
        float wd = skFSeg(q, wa, wb);
        float wt = clamp(dot(q - wa, wb - wa) / max(dot(wb - wa, wb - wa), 1e-12), 0.0, 1.0);
        wing = skFLine(wd, rimW * 0.55 * (1.0 - wt * 0.85) + 1e-5, aaE) * step(0.0, q.x - hw * 0.7);
      }
      // Wimpern: feine Härchen über der Kante, nach außen geneigt, innen kürzer
      float lashL = (0.0014 + 0.0038 * lash) * (0.45 + 0.55 * smoothstep(-1.0, -0.2, t));
      float lashA = 0.0;
      if (above > 0.0 && above < lashL * 1.1 && abs(t) < 1.08) {
        float sp = 0.00055;
        float s = (q.x - above * (0.25 + 0.55 * max(t, 0.0))) / sp;
        float id = floor(s);
        float len = lashL * (0.6 + 0.4 * skFH(vec2(id, 3.1)));
        float h = above / max(len, 1e-5);
        float wdt = 0.2 * (1.0 - min(h, 1.0) * 0.8);
        float pxS = pxW / sp;
        float strand = skFLine(abs(fract(s) - 0.5), wdt, pxS * 0.8 + 0.02) * (1.0 - smoothstep(0.85, 1.0, h));
        float farK = smoothstep(0.35, 0.9, pxS);
        lashA = mix(strand, 0.45 * (1.0 - min(h, 1.0)), farK) * (0.75 + 0.25 * lash);
      }
      // untere Wimpern: kurz und licht, dazu eine feine untere Lidlinie
      float below = loY - q.y;
      float lashB = 0.0;
      if (below > -0.0004 && below < 0.0016 && abs(t) < 0.95 && blink < 0.6) {
        float bp = max(below, 0.0);
        float s2 = (q.x + bp * 0.4 * t) / 0.0008;
        float h2 = bp / (0.0007 + 0.0009 * lash);
        lashB = skFLine(abs(fract(s2) - 0.5), 0.14, pxW / 0.0008 * 0.8 + 0.02) * (1.0 - smoothstep(0.6, 1.0, h2)) * 0.55 * smoothstep(-0.95, -0.4, t) * step(0.0, below);
        // 4.9.5b: bei der Frau feiner, weicher und lichter (der kräftige untere Lidstrich wirkte wie ein schwarzer Kajal-Rand)
        float femL = uSkBrowTh.z;
        lashB += skFLine(abs(below), mix(0.00018 + 0.0004 * liner, 0.00012 + 0.00014 * liner, femL), aaE * mix(1.0, 1.8, femL))
          * mix(0.35 + 0.5 * liner, 0.14 + 0.16 * liner, femL) * (1.0 - smoothstep(0.75, 1.0, abs(t)));
      }
      // Lidfalte (offen) und Lidschatten
      float creaseY = uSkEyeShape.y * pow(bell, 0.45) + 0.0027 + 0.0009 * bell;
      float crease = skFG((q.y - creaseY) / 0.0009) * (1.0 - smoothstep(0.6, 1.25, abs(t))) * (1.0 - blink);
      col *= 1.0 - 0.16 * crease;
      // Block C2.5 – leise Lid-Schattierung: das bewegliche Oberlid zwischen Wimpernkranz und Falte eine Spur tiefer, unter dem unteren
      // Wimpernkranz ein weicher, schmaler Schatten (ersetzt den Eindruck eines harten Keils; bei der Frau etwas deutlicher)
      {
        float lidSkin = smoothstep(-0.0002, 0.0006, q.y - lidY) * (1.0 - smoothstep(creaseY - 0.0012, creaseY + 0.0006, q.y)) * (1.0 - smoothstep(0.85, 1.15, abs(t)));
        float loSoft = skFG((loY - q.y - 0.0009) / 0.0011) * step(0.0, loY - q.y) * (1.0 - smoothstep(0.7, 1.05, abs(t)));
        col *= 1.0 - mix(0.05, 0.08, uSkBrowTh.z) * lidSkin * (1.0 - blink) - mix(0.035, 0.05, uSkBrowTh.z) * loSoft;
      }
      float shAmt = uSkShadowC.w;
      if (shAmt > 0.01) {
        float m = smoothstep(-0.0002, 0.0005, q.y - lidY) * (1.0 - smoothstep(0.0016, 0.0085 + 0.0022 * max(t, 0.0), q.y - upY)) * (1.0 - smoothstep(0.85, 1.4, abs(t)));
        col = mix(col, uSkShadowC.rgb * (0.65 + 0.7 * dot(col, vec3(0.3, 0.59, 0.11)) / 0.3), m * shAmt * 0.85);
      }
      vec3 lashC = uSkBrowCol.rgb * 0.35 + vec3(0.004);
      // Block C2 – weicher dunkler Wimpernansatz über der Lidkante (Oberlid-Schatten; bei der Frau deutlicher: uSkEye2.y)
      float lashRoot = uSkEye2.y * 0.5 * skFG((above - 0.0004) / 0.0008) * sideK * step(-0.0003, above) * (1.0 - 0.5 * blink);
      col = mix(col, lashC, clamp(max(max(lidRim, wing), max(max(lashA, lashB), lashRoot)), 0.0, 1.0) * 0.94);
      // ---------- Brauen (gemalt; Figuren mit Gesichts-Leinwand tragen sie dort: uSkFace2.z) ----------
      if (uSkFace2.z < 0.5) {
        vec2 bI = uSkBrowIn.xy, bP = uSkBrowIn.zw, bO = uSkBrowOut.xy;
        float expr = uSkBrowTh.w;
        float u = (ax - bI.x) / max(bO.x - bI.x, 1e-4);
        float pk = clamp(uSkBrow.y, 0.05, 0.95);
        float yIn = bI.y - expr * 0.0026;
        float yOut = bO.y + expr * 0.0006;
        float uc = clamp(u, 0.0, 1.0);
        float yLine = mix(yIn, yOut, uc);
        float archH = (bP.y - mix(bI.y, bO.y, pk)) * uSkBrow.x;
        float prof = uc < pk ? sin(1.5708 * uc / pk) : cos(1.5708 * (uc - pk) / (1.0 - pk));
        prof = pow(max(prof, 1e-4), mix(1.0, 0.6, uSkBrow.z));
        float yMid = ec.y + yLine + archH * prof;
        float th = mix(uSkBrowTh.x, uSkBrowTh.y, smoothstep(0.05, 1.0, uc));
        th *= smoothstep(-0.06, 0.07, u) * (1.0 - 0.75 * smoothstep(0.78, 1.04, u));
        float dy = fp.y - yMid;
        // Unterkante klarer als die Oberkante (die Härchen wachsen nach oben aus)
        float halfT = th * 0.5;
        float soft = mix(0.0006, 0.0002, uSkBrow.z);
        float band = smoothstep(-halfT - soft, -halfT + soft * 0.4, dy) * (1.0 - smoothstep(halfT - soft * 0.6, halfT + soft * 1.6, dy));
        band *= smoothstep(-0.03, 0.02, u) * (1.0 - smoothstep(1.0, 1.06, u));
        if (band > 0.002) {
          // Wuchsrichtung: innen steil nach oben, dann nach außen, am Ende leicht abwärts
          float a = mix(1.25, 0.28, smoothstep(0.0, 0.28, u)) - 0.25 * smoothstep(0.7, 1.0, u);
          vec2 hd = vec2(cos(a), sin(a));
          vec2 lp = vec2(ax, fp.y);
          float across = dot(lp, vec2(-hd.y, hd.x)) / 0.00022;
          float along = dot(lp, hd) / 0.0016;
          float jit = skFN(vec2(floor(across) * 1.7, floor(along + skFH(vec2(floor(across), 1.0)))));
          float pxA = pxW / 0.00022;
          float hair = skFLine(abs(fract(across + jit * 0.5) - 0.5), 0.2 + 0.12 * jit, pxA * 0.8 + 0.02);
          float farK = smoothstep(0.3, 0.85, pxA);
          hair = mix(hair * (0.6 + 0.4 * jit), 0.55, farK);
          // Block C2 – Büschel-Struktur (≈ 0,8 mm quer, lang gezogen in Wuchsrichtung): bleibt im Porträt-Abstand sichtbar, wenn die einzelnen
          // Härchen schon verschmelzen – die Braue liest sich als Haar statt als weicher Schatten
          float cl = skFN(vec2(across * 0.27, along * 0.9 + 3.7));
          float tuft = mix(1.0, 0.5 + 0.85 * smoothstep(0.22, 0.72, cl), 1.0 - smoothstep(0.45, 1.5, pxW / 0.0008));
          float ba = band * mix(0.35, 1.0, hair) * (0.55 + 0.45 * uSkBrow.w) * tuft;
          col = mix(col, uSkBrowCol.rgb, clamp(ba, 0.0, 1.0) * 0.93);
        }
      }
      // ---------- Lippen, Rouge, Sommersprossen ----------
      float lipK = fm.a * fw;
      if (uSkLip.w > 0.01 && lipK > 0.01) {
        float lumC = dot(col, vec3(0.3, 0.59, 0.11));
        vec3 lt = uSkLip.rgb * clamp(lumC / 0.2, 0.45, 1.6);
        col = mix(col, lt, lipK * uSkLip.w * 0.85);
      }
      skFaceRough = mix(1.0, 0.72 - 0.3 * uSkPaint.w * (0.4 + 0.6 * uSkLip.w), lipK);
      // Block C2 – Lippen-Mikrostruktur: feine senkrechte Fältchen (dunkler und matter in den Rillen), nur in der Nahaufnahme
      if (lipK > 0.02) {
        float lc = skFN(vec2(fp.x * 2400.0 + skFN(fp.xy * 300.0) * 2.0, fp.y * 170.0));
        float lcr = (1.0 - smoothstep(0.18, 0.5, lc)) * (1.0 - smoothstep(0.5, 1.6, pxW / 0.0004)) * lipK;
        col *= 1.0 - 0.2 * lcr;
        skFaceRough *= 1.0 + 0.35 * lcr;
      }
      if (uSkPaint.y > 0.01) {
        float bx = (ax - 0.041) / 0.017, by = (fp.y - (ec.y - 0.022)) / 0.012;
        float bl = exp(-0.5 * (bx * bx + by * by));
        col *= mix(vec3(1.0), vec3(1.05, 0.8, 0.78), bl * uSkPaint.y);
      }
      if (uSkPaint.z > 0.01) {
        float frx = fp.x / 0.034, fry = (fp.y - (ec.y - 0.013)) / 0.013;
        float fr = exp(-0.5 * (frx * frx + fry * fry));
        vec2 cell = floor(fp.xy / 0.0013);
        vec2 off = vec2(skFH(cell), skFH(cell + 7.3));
        float rr = 0.00018 + 0.00022 * skFH(cell + 3.1);
        float d = length(fp.xy - (cell + 0.2 + off * 0.6) * 0.0013);
        float dotOn = step(skFH(cell + 11.7), uSkPaint.z * fr * 1.3);
        col *= 1.0 - 0.3 * (1.0 - smoothstep(rr * 0.5, rr + pxW, d)) * dotOn;
      }
      // ---------- Narben und Tätowierungen ----------
      float mk = uSkMark.x;
      if (mk > 0.5) {
        vec2 mp = vec2(fp.x * uSkMark.y, fp.y - ec.y);
        float aa = pxW;
        float m = 0.0;
        if (mk < 1.5) {
          // Klingennarbe: über Braue und Wange, über dem Auge unterbrochen
          float d = skFSeg(mp, vec2(0.031, 0.031), vec2(0.04, -0.038));
          m = skFLine(d, 0.0005, aa) * (1.0 - inOpen) * smoothstep(0.0012, 0.004, abs(mp.y));
        } else if (mk < 2.5) {
          float d = skFSeg(mp, vec2(0.026, -0.024), vec2(0.056, -0.039));
          m = skFLine(d, 0.0006 * (1.0 - 0.5 * abs(skFN(mp * 900.0) - 0.5)), aa);
        } else if (mk < 3.5) {
          float my = uSkMouth.x - ec.y;
          float d = skFSeg(mp, vec2(0.007, my - 0.019), vec2(0.003, my - 0.033));
          m = skFLine(d, 0.00055, aa);
        } else if (mk < 4.5) {
          float n = skFN(mp * 420.0) * 0.6 + skFN(mp * 1300.0) * 0.4;
          float d = length((mp - vec2(0.056, -0.012)) / vec2(1.0, 1.25));
          m = (1.0 - smoothstep(0.006, 0.0095, d + (n - 0.5) * 0.004)) * (0.6 + 0.4 * n);
        } else if (mk < 5.5) {
          for (int i = 0; i < 3; i++) {
            float fi = float(i);
            float wv = -0.016 - fi * 0.0036 + 0.0008 * sin((mp.x - 0.024) * 1050.0);
            float inX = smoothstep(0.022, 0.025, mp.x) * (1.0 - smoothstep(0.052 - fi * 0.004, 0.055 - fi * 0.004, mp.x));
            m = max(m, skFLine(abs(mp.y - wv), 0.00042, aa) * inX);
          }
        } else if (mk < 6.5) {
          vec2 s0 = vec2(0.05, 0.013), s1 = vec2(0.057, 0.001), s2 = vec2(0.053, -0.012), s3 = vec2(0.046, -0.021), s4 = vec2(0.06, -0.019);
          float dLine = min(min(skFSeg(mp, s0, s1), skFSeg(mp, s1, s2)), min(skFSeg(mp, s2, s3), skFSeg(mp, s2, s4)));
          float dDot = min(min(length(mp - s0), length(mp - s1)), min(min(length(mp - s2), length(mp - s3)), length(mp - s4)));
          m = max(skFLine(dLine, 0.00018, aa) * 0.8, skFLine(dDot, 0.0011, aa));
        } else if (mk < 7.5) {
          vec2 c = vec2(ax, fp.y - ec.y - 0.036);
          float dia = abs(c.x / 0.0075 + abs(c.y) / 0.011 - 1.0) * 0.0075;
          vec2 cc = vec2(fp.x, c.y);
          float crs = min(skFSeg(cc, vec2(0.0, -0.014), vec2(0.0, 0.014)), skFSeg(cc, vec2(-0.01, 0.0), vec2(0.01, 0.0)));
          m = max(skFLine(dia, 0.0005, aa), skFLine(crs, 0.00028, aa)) * (1.0 - smoothstep(0.012, 0.015, length(c)));
        } else {
          float my = uSkMouth.x - ec.y;
          float dl = min(ax, abs(ax - 0.0062));
          m = skFLine(dl, 0.0005, aa) * smoothstep(my - 0.034, my - 0.031, mp.y) * (1.0 - smoothstep(my - 0.015, my - 0.012, mp.y));
        }
        m *= uSkMark.z;
        if (uSkMark.w > 0.5) col = mix(col, vec3(0.02, 0.035, 0.05), m * 0.82);
        else { col = mix(col, col * vec3(1.16, 0.94, 0.92) + vec3(0.025, 0.006, 0.006), m * 0.85); skFaceRough = mix(skFaceRough, 0.7, m); }
      }
      // ---------- Block C1: T-Zone und Verdeckung ----------
      {
        float ey = fp.y - ec.y, my = fp.y - uSkMouth.x;
        // T-Zone (Stirnmitte, Nasenrücken, Kinn): etwas glatter als Wangen und Kiefer – dort sitzt der Glanz echter Haut
        float tz = max(skFG(fp.x / 0.03) * smoothstep(0.02, 0.04, ey), skFG(fp.x / 0.0095) * smoothstep(-0.05, -0.035, ey) * (1.0 - smoothstep(0.012, 0.03, ey)));
        tz = max(tz, skFG(fp.x / 0.014) * skFG((my + 0.03) / 0.011));
        skFaceRough *= 1.0 - 0.24 * tz * (1.0 - skFaceEye);
        // Verdeckung: Augenhöhle (zur Nasenwurzel hin tiefer), Mundwinkel, Mundspalte, Falte unter der Unterlippe, Haaransatz
        float ao = 0.2 * skFG(q0.x / 0.021) * skFG((q0.y - 0.002) / 0.0125);
        ao += 0.2 * skFG((q0.x + hw + 0.003) / 0.006) * skFG((q0.y + 0.001) / 0.008);
        // Block C2.5: uSkMouth = (Lippenspalt Mitte, Mundwinkel |x|, Oberlippe, Unterlippe); der Spalt sinkt zu den Winkeln um ~1,2 mm
        float axM = ax / max(uSkMouth.y, 1e-3);
        float mySeam = fp.y - (uSkMouth.x - 0.0012 * axM * axM);
        ao += 0.24 * skFG((ax - uSkMouth.y) / 0.004) * skFG((mySeam + 0.0004) / 0.0035);
        ao += 0.16 * skFG(mySeam / 0.0011) * (1.0 - smoothstep(uSkMouth.y * 0.9, uSkMouth.y * 1.04, ax));
        // Falte unter der Unterlippe (der alte Term rechnete mit der absoluten Höhe der Unterlippe und war nie wirksam)
        ao += 0.12 * skFG((fp.y - uSkMouth.w + 0.0032) / 0.0024) * skFG(fp.x / 0.013);
        ao = min(ao, 0.5);
        skFaceAO *= 1.0 - ao * fw;
        // Block C2: das Auge liegt in der Höhle – Himmel und Fülllicht erreichen es gedämpft
        skFaceAO *= 1.0 - 0.3 * skFaceEye;
        col *= 1.0 - 0.3 * ao;
        // Block C2.5 – Lippenkontur: feine Schattenlinie im Spalt, zarter dunklerer Rand am Lippenrot (oben und unten), darüber ein Hauch Licht
        // auf der Oberlippenkante; Umriss als Parabel vom Mundwinkel zur Mitte (wie die Leinwand-Bärte)
        {
          float lin = 1.0 - smoothstep(0.86, 1.02, axM);
          float cyW = uSkMouth.x - 0.0012;
          float bell2 = max(1.0 - axM * axM, 0.0);
          float yUp = cyW + (uSkMouth.z - cyW) * bell2, yLo = cyW - (cyW - uSkMouth.w) * bell2;
          float aaM = pxW * 0.9 + 0.00012;
          float seamL = skFLine(abs(mySeam), 0.00022, aaM) * lin;
          float rim = (skFLine(abs(fp.y - yUp), 0.0003, aaM * 1.6) * 0.6 + skFLine(abs(fp.y - yLo), 0.00035, aaM * 2.2) * 0.35) * lin;
          float ridge = skFG((fp.y - yUp - 0.0009) / 0.0006) * lin * (1.0 - smoothstep(0.55, 0.95, axM));
          col *= (1.0 - 0.26 * seamL) * (1.0 - 0.1 * rim) * (1.0 + 0.05 * ridge);
        }
        // Block C2.5 – Hautzonen: Nase und Wangen eine Spur wärmer (durchblutet), die Augenhöhle (ohne Lidspalte) kühler
        float zWarm = max(skFG(fp.x / 0.011) * skFG((fp.y - ec.y + 0.041) / 0.018), 0.8 * skFG((ax - 0.046) / 0.017) * skFG((fp.y - ec.y + 0.03) / 0.016));
        float zCool = skFG(q0.x / 0.018) * skFG((q0.y + 0.0015) / 0.011) * (1.0 - skFaceEye);
        col *= mix(vec3(1.0), vec3(1.05, 0.975, 0.955), zWarm) * mix(vec3(1.0), vec3(0.955, 0.97, 1.03), 0.85 * zCool);
      }
      diffuseColor.rgb = col;
      skFaceEye *= fw;
    }
    diffuseColor.rgb *= 1.0 - 0.1 * fHl;
    // Block C2.5 – Hautzonen außerhalb des Frontalbilds: Ohren wärmer (dünne, durchblutete Haut), Unterseite von Kiefer und Kinn kühler
    {
      float zEar = smoothstep(0.064, 0.078, abs(fp.x)) * skFG((fp.y - uSkEyeC.w + 0.01) / 0.028) * skFG((fp.z - uSkFace2.w - 0.05) / 0.026);
      float zJaw = smoothstep(0.25, 0.7, -fnO.y) * smoothstep(uSkFace2.y - 0.07, uSkFace2.y - 0.04, fp.y) * (1.0 - smoothstep(uSkFace2.y + 0.015, uSkFace2.y + 0.04, fp.y))
        * (1.0 - smoothstep(uSkFace2.w + 0.01, uSkFace2.w + 0.04, fp.z));
      diffuseColor.rgb *= mix(vec3(1.0), vec3(1.07, 0.955, 0.93), zEar) * mix(vec3(1.0), vec3(0.95, 0.965, 1.025), zJaw);
    }
    // Block C2 – Stoppeln und Hals-Tinte aus dem Datenfeld der Leinwand. Die Maske (R) gibt die Dichte, das Korn entsteht im Netzraum (klebt an
    // der Haut, kein Verzerren an Kiefer und Hals, 0 Clipping); hinter der Ohr-Grenze (uSkFace2.w) endet der Bart
    if (fdIn > 0.5) {
      float stb = fd.r * uSkStub.w * (1.0 - smoothstep(uSkFace2.w - 0.014, uSkFace2.w + 0.004, fp.z));
      if (stb > 0.004) {
        vec3 sp = fp * 2300.0;
        float sg = skFN3(sp) * 0.6 + skFN3(sp * 2.13 + 7.7) * 0.4;
        float hairs = mix(0.42, smoothstep(0.5, 0.66, sg), 1.0 - smoothstep(0.35, 1.1, pxW * 2300.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, uSkStub.rgb, clamp(stb * (0.3 + 0.62 * hairs), 0.0, 0.9));
        skFaceRough *= 1.0 + 0.25 * stb;
      }
      // Block C2 Feinschliff – Leinwand-Bärte (B): dichte, fein gestrichelte Haare. Wuchsrichtung über dem Mund schräg nach außen und unten
      // (Scheitel am Philtrum), darunter zur Kinnspitze; Haare ≈ 0,1 mm breit und 2 – 3 mm lang im Netzraum (kleben an der Haut, folgen
      // Mimik und Reglern). Wurzelzone dunkler, Haar-Körper heller; wird ein Haar schmaler als ein Bildpunkt, blendet es in den Mittelwert.
      float sbd = fd.b * uSkStub.w * (1.0 - smoothstep(uSkFace2.w - 0.014, uSkFace2.w + 0.004, fp.z));
      if (sbd > 0.004) {
        float above = smoothstep(-0.003, 0.003, fp.y - uSkMouth.x);
        vec2 gd = mix(vec2(-fp.x * 9.0, -1.0), vec2(sign(fp.x) * (0.45 + 22.0 * abs(fp.x)), -1.0), above);
        gd *= inversesqrt(max(dot(gd, gd), 1e-8));
        vec2 pp = vec2(fp.x * -gd.y + fp.y * gd.x, dot(fp.xy, gd));
        // Haar-Büschel ≈ 0,9 mm breit, 5 – 6 mm lang (feinere Haare liegen schon im Editor unter einem Bildpunkt und werden zur glatten Fläche)
        vec3 sq = vec3(pp.x * 1100.0, pp.y * 165.0, fp.z * 300.0);
        float s1 = skFN3(sq), s2 = skFN3(sq * vec3(1.9, 1.4, 1.0) + 4.7);
        // dritte Lage: einzelne Haarlinien (≈ 0,35 mm) über den Büscheln
        float s3 = skFN3(vec3(pp.x * 2900.0, pp.y * 300.0, fp.z * 700.0) + 9.1);
        float far = smoothstep(0.55, 1.5, pxW * 1100.0), far3 = smoothstep(0.55, 1.5, pxW * 2900.0);
        float hv = mix(smoothstep(0.3, 0.74, s1 * 0.6 + s2 * 0.4), 0.55, far);
        float hl = mix(smoothstep(0.35, 0.8, s3), 0.5, far3);
        // Rand: geringe Dichte lässt nur die kräftigsten Haare stehen (franst aus statt hart zu enden); in der Mitte voll
        float edgeK = smoothstep(1.0 - sbd * 1.2, 1.1 - sbd * 1.2, s2 * 0.35 + hv * 0.4 + hl * 0.25);
        float cov = sbd * mix(0.72, 1.0, hv) * mix(edgeK, 1.0, smoothstep(0.6, 0.92, sbd));
        vec3 hc = uSkStub.rgb * 1.12;
        // Lücken zwischen den Büscheln tief (Schatten zur Haut), Büschel heller, darüber feine Einzelhaare mit Glanz
        vec3 hair = hc * mix(0.32, 1.35, hv) * mix(0.8, 1.32, hl * hv);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.7, sbd * 0.55);
        diffuseColor.rgb = mix(diffuseColor.rgb, hair, clamp(cov, 0.0, 0.97));
        skFaceRough *= 1.0 + 0.4 * sbd;
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.045, 0.06), fd.g * smoothstep(0.12, 0.5, -fnO.z) * 0.8);
    }
    // Augen glatt und feucht (Glanzpunkt des Hauptlichts), Lippen etwas glatter als die Haut
    skRoughK *= mix(1.0, 0.2, skFaceEye) * skFaceRough;
    skEyeK = skFaceEye;
  }
  #endif
`;
