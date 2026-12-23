/**
 * Lage der Figur an Deck beim Tausch des Schiffsmodells (rein, ohne three.js). Jede Klasse trägt das Steuerrad an einer
 * anderen Stelle (Klassenwechsel im Admin-Menü mit der Figur an Deck): Wer am Rad steht, behält darum seinen Abstand zum Rad statt seiner Stelle im Rumpf – sonst stünde er danach davor.
 */

/** So weit vor und hinter dem Rad (m) gilt die Figur als „am Steuer“, quer die halbe Breite */
export const AT_HELM = { back: 1.6, ahead: 0.6, side: 1.1 };

/** Abstand der Figur zum Rad entlang des Schiffs (m, negativ = dahinter); null, wenn sie nicht am Rad oder auf einem anderen Deck steht */
export function helmOffset(lx: number, lz: number, helmZ: number, onHelmDeck: boolean): number | null {
  const d = lz - helmZ;
  return onHelmDeck && Math.abs(lx) <= AT_HELM.side && d >= -AT_HELM.back && d <= AT_HELM.ahead ? d : null;
}
