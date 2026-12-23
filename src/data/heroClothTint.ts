// ERZEUGT von tools/gear600/cloth_colors.mjs – nicht von Hand ändern. 6.0 Schicht 1: gemessene Haupt- (a) und Zierfläche (b) der Kleidungs-Texturen
// (Schlüssel = Textur-Name): Farbrichtung im Wurzelraum (x, y, z) und mittlere lineare Helligkeit; lo/hi = Mindest- und Höchsthelligkeit der Hauptfläche,
// tol = Farbabstand, ab dem ein Bildpunkt (Gold, Leder, Haut) unberührt bleibt, g = Kontrast (kleiner = Flecken der Textur treten zurück; der Shader dämpft Großflächiges stärker als Nähte).
export interface ClothRegion { a: readonly [number, number, number, number] | null; b: readonly [number, number, number, number] | null; lo: number; hi: number; tol: number; g: number }
export const HERO_CLOTH_TINT: Readonly<Record<string, ClothRegion>> = {
  top_leinenhemd: { a: [0.5872, 0.5761, 0.5686, 0.5131], b: [0.987, 0.0779, 0.1404, 0.0758], lo: 0.5, hi: 9, tol: 0.15, g: 0.82 },
  top_kette: { a: [0.588, 0.5836, 0.5601, 0.497], b: [0.6945, 0.5373, 0.4785, 0.0756], lo: 0.66, hi: 9, tol: 0.09, g: 0.82 },
  top_leder: { a: [0.7565, 0.5222, 0.3937, 0.0835], b: [0.9697, 0.1514, 0.1915, 0.0788], lo: 0, hi: 9, tol: 0.15, g: 0.66 },
  top_gehrock: { a: [0.7639, 0.5269, 0.3725, 0.0276], b: [0.9917, 0.0886, 0.0929, 0.0805], lo: 0, hi: 9, tol: 0.11, g: 0.82 },
  top_marine: { a: [0.5809, 0.5774, 0.5737, 0.5732], b: [0.9901, 0.099, 0.0994, 0.1076], lo: 0.55, hi: 9, tol: 0.15, g: 0.82 },
  top_robe: { a: [0.5986, 0.5818, 0.5507, 0.6277], b: [0.4394, 0.4513, 0.7767, 0.0044], lo: 0.5, hi: 9, tol: 0.13, g: 0.82 },
  top_waffenrock: { a: [0.5771, 0.5788, 0.5762, 0.5513], b: [0.9917, 0.0908, 0.0909, 0.0727], lo: 0.5, hi: 9, tol: 0.15, g: 0.82 },
  legs_schaerpe: { a: [0.5728, 0.5795, 0.5798, 0.6339], b: [0.9917, 0.0915, 0.0906, 0.0682], lo: 0.5, hi: 9, tol: 0.15, g: 0.82 },
  legs_stoffhose: { a: [0.5937, 0.5785, 0.5593, 0.5955], b: [0.6769, 0.5697, 0.4662, 0.0268], lo: 0.45, hi: 9, tol: 0.12, g: 0.82 },
  legs_leder: { a: [0.6753, 0.5507, 0.4906, 0.0293], b: null, lo: 0, hi: 9, tol: 0.26, g: 0.24 },
  legs_kette: { a: [0.5809, 0.5752, 0.5759, 0.0349], b: [0.6762, 0.5554, 0.484, 0.0525], lo: 0, hi: 0.27, tol: 0.12, g: 0.82 },
  legs_beinschienen: { a: [0.5804, 0.5772, 0.5744, 0.6284], b: [0.7771, 0.5141, 0.3631, 0.0394], lo: 0.62, hi: 9, tol: 0.12, g: 0.82 },
  cape_kapitaen: { a: [0.3233, 0.4192, 0.8484, 0.0086], b: [0.9613, 0.1573, 0.2261, 0.0262], lo: 0, hi: 9, tol: 0.2, g: 0.82 },
  cape_schal: { a: [0.5797, 0.5791, 0.5732, 0.5652], b: [0.9849, 0.1245, 0.1201, 0.1192], lo: 0.5, hi: 9, tol: 0.15, g: 0.82 },
  cape_schulterpanzer: { a: [0.7, 0.5614, 0.4415, 0.1421], b: [0.9911, 0.0928, 0.0958, 0.0887], lo: 0, hi: 9, tol: 0.13, g: 0.82 },
  hat_bandana: { a: [0.5936, 0.5635, 0.5745, 0.5977], b: [0.9945, 0.0712, 0.0769, 0.1578], lo: 0.5, hi: 9, tol: 0.15, g: 0.82 },
  hat_dreispitz: { a: [0.4311, 0.4896, 0.7579, 0.0106], b: [0.9945, 0.073, 0.0754, 0.1329], lo: 0, hi: 9, tol: 0.2, g: 0.82 },
  hat_kapitaen: { a: [0.9937, 0.0776, 0.0805, 0.0903], b: [0.5786, 0.5785, 0.5749, 0.0036], lo: 0, hi: 9, tol: 0.14, g: 0.82 },
  feet_stulpen: { a: null, b: [0.9878, 0.0956, 0.1231, 0.0992], lo: 0, hi: 9, tol: 0.16, g: 0.82 },
  hands_stulpen: { a: null, b: [0.9793, 0.1368, 0.1491, 0.087], lo: 0, hi: 9, tol: 0.16, g: 0.82 },
};
