import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AT_HELM, helmOffset } from '../src/world/deckSwap';

/** Update 6.0: beim Klassenwechsel mit der Figur an Deck bleibt der Kapitän hinter dem Steuerrad (jede Klasse trägt es an einer anderen Stelle) */
describe('Modelltausch mit der Figur an Deck', () => {
  it('hält am Steuerrad den Abstand zum Rad', () => {
    const d = helmOffset(0, -6.41, -6.26, true);
    expect(d).not.toBeNull();
    expect(-7.98 + d!).toBeCloseTo(-8.13, 2);
  });
  it('lässt alle anderen an ihrer Stelle: weiter weg, quer daneben, in der Kajüte unter dem Rad', () => {
    expect(helmOffset(0, -6.26 - AT_HELM.back - 0.1, -6.26, true)).toBeNull();
    expect(helmOffset(0, -6.26 + AT_HELM.ahead + 0.1, -6.26, true)).toBeNull();
    expect(helmOffset(AT_HELM.side + 0.1, -6.41, -6.26, true)).toBeNull();
    expect(helmOffset(0, -6.41, -6.26, false)).toBeNull();
  });
  it('ist in der Seewelt an Merken und Aufstellen angeschlossen', () => {
    const sea = readFileSync('src/world/seaWorld.ts', 'utf8');
    expect(sea).toMatch(/helm: helmOffset\(loc\.lx, loc\.lz, own\.model\.helm\.z, zone === \(own\.model\.quarter \? 1 : 0\)\)/);
    expect(sea).toMatch(/helm === null \? loc\.lz : M\.helm\.z \+ helm/);
  });
  it('verlässt der Kapitän das Steuer, zieht ihn keine alte Merkstelle vom Rad weg', () => {
    const sea = readFileSync('src/world/seaWorld.ts', 'utf8');
    const deck = sea.slice(sea.indexOf('private goDeck() {'), sea.indexOf('private toHelm() {'));
    expect(deck.indexOf('this.forgetRider();')).toBeGreaterThan(0);
    expect(deck.indexOf('this.forgetRider();')).toBeLessThan(deck.indexOf('this.foot.place('));
  });
});
