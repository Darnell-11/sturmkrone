// Szenenklang des Startbildschirms (6.0): leises Bett je Kinoszene (Dünung, Bugwelle, Wind, Regen, Nachtgrillen, Hafen) und wenige Einzelklänge
// (Möwen, Böen, Donner, Glocke) aus der vorhandenen Klangbank – keine neuen Aufnahmen, kein eigener AudioContext. Erst nach der ersten Eingabe
// des Spielers (vorher läuft kein Klangtakt, und nichts wird geladen); mit dem Verlassen des Startbildschirms fällt alles aus dem Speicher.
import type { TitleSceneId } from '../world/titleDirector';
import { bank, type BankVoice } from './AudioSampleBank';

export interface TitleSound {
  /** Schleifen und ihre Lautstärke 0 … 1 */
  readonly beds: Readonly<Record<string, number>>;
  /** Einzelklänge: Pause von … bis (s) und Lautstärke */
  readonly calls?: readonly { id: string; every: readonly [number, number]; vol: number }[];
  /** Klänge, die die Szene selbst auslöst (Kanonen, Einschläge): nur vorladen */
  readonly also?: readonly string[];
}

const GULLS = { id: 'z.gull', every: [4, 9], vol: 0.2 } as const;

export const TITLE_SOUNDS: Readonly<Record<TitleSceneId, TitleSound>> = {
  abendgold: { beds: { 's.sea': 0.34, 's.bow': 0.26, 's.sailwind': 0.12, 's.creak': 0.1 }, calls: [GULLS] },
  leuchtnacht: { beds: { 's.sea': 0.26, 's.bow': 0.24, 's.creak': 0.07 }, calls: [{ id: 's.splash', every: [2.4, 4.6], vol: 0.14 }], also: ['s.splash'] },
  orkan: {
    beds: { 's.sea': 0.42, 'w.rain_heavy': 0.3, 'w.wind_deep': 0.4, 's.creak': 0.2 }, calls: [{ id: 'w.gust', every: [3, 6], vol: 0.3 }],
    also: ['w.thunder', 'w.strike', 's.cannon', 's.splash', 's.woodhit', 's.whistle'],
  },
  morgenrot: { beds: { 's.sea': 0.2, 'z.surf': 0.2, 'z.day': 0.22 }, calls: [{ ...GULLS, every: [3, 7], vol: 0.24 }] },
  ankerglueck: { beds: { 's.sea': 0.16, 'z.tavern': 0.18, 'z.night': 0.14, 's.creak': 0.1 }, calls: [{ id: 'z.creak', every: [4, 8], vol: 0.18 }, { id: 'z.bell', every: [15, 40], vol: 0.12 }] },
  kajuete: { beds: { 's.sea': 0.24, 's.bow': 0.2, 's.creak': 0.2, 'z.fire': 0.24 } },
  armada: { beds: { 's.sea': 0.34, 's.bow': 0.3, 's.sailwind': 0.3, 'w.wind_deep': 0.14 }, calls: [{ ...GULLS, every: [6, 12], vol: 0.12 }], also: ['w.thunder'] },
};

/** Gesamtpegel des Szenenklangs und Pegel der Kampfklänge auf der Bühne (Musik und Oberfläche bleiben im Vordergrund) */
export const TITLE_VOL = 0.75;
export const TITLE_FIGHT_VOL = 0.34;
/** Überblendung der Betten (Zeitmaß in s; zusammen mit der Bildblende) */
const FADE = 0.7;
const SCOPE = 'audio:title';

export class TitleAmbience {
  private scene: TitleSceneId | null = null;
  private readonly loops = new Map<string, BankVoice>();
  private readonly due = new Map<string, number>();
  private readonly asked = new Set<string>();
  private retryT = 0;
  readonly stats = { starts: 0, calls: 0 };

  /** Zahl der laufenden Schleifen (Prüfungen) */
  get voices(): number { return this.loops.size; }

  /** je Bild; `scene` = laufende Szene oder null (Startbildschirm verlassen) */
  update(dt: number, scene: TitleSceneId | null) {
    if (scene !== this.scene) this.change(scene);
    // vor der ersten Eingabe (kein laufender Klangtakt) wird weder geladen noch gespielt
    if (!scene || !bank.ctx || bank.ctx.state !== 'running') return;
    const S = TITLE_SOUNDS[scene];
    if ((this.retryT -= dt) <= 0) {
      this.retryT = 0.2;
      for (const id in S.beds) {
        if (this.loops.has(id) || !this.fetch(id)) continue;
        const v = bank.start(id, { vol: 0, organic: false });
        if (!v) continue;
        this.stats.starts++;
        v.setGain(S.beds[id] * TITLE_VOL, FADE);
        this.loops.set(id, v);
      }
      if (S.also) for (const id of S.also) this.fetch(id);
    }
    if (!S.calls) return;
    for (const c of S.calls) {
      let t = this.due.get(c.id) ?? c.every[0] * (0.4 + Math.random() * 0.6);
      if ((t -= dt) <= 0) {
        t = c.every[0] + Math.random() * (c.every[1] - c.every[0]);
        if (this.fetch(c.id)) { bank.start(c.id, { vol: c.vol * TITLE_VOL, rate: 0.95 + Math.random() * 0.1 }); this.stats.calls++; }
      }
      this.due.set(c.id, t);
    }
  }

  /** Donner nach einem Blitz der Regie: fern leise und spät */
  thunder(dist: number) {
    if (!this.scene || !bank.ctx || !bank.ready('w.thunder')) return;
    const far = Math.min(1, dist / 1400);
    bank.start('w.thunder', { vol: (0.5 - 0.3 * far) * TITLE_VOL, rate: 1 - 0.25 * far, when: bank.ctx.currentTime + Math.min(3, dist / 343) });
  }

  /** Klang bereit? Sonst einmal bestellen */
  private fetch(id: string): boolean {
    if (bank.ready(id)) return true;
    if (!this.asked.has(id)) { this.asked.add(id); void bank.load(id, SCOPE); }
    return false;
  }

  private change(scene: TitleSceneId | null) {
    this.scene = scene;
    this.due.clear();
    this.retryT = 0;
    const next = scene ? TITLE_SOUNDS[scene].beds : null;
    for (const [id, v] of this.loops) {
      if (next && next[id] !== undefined) { v.setGain(next[id] * TITLE_VOL, FADE); continue; }
      v.fadeStop(scene ? 2 : 0.6);
      this.loops.delete(id);
    }
    if (!scene) { this.asked.clear(); bank.releaseScope(SCOPE); }
  }
}
