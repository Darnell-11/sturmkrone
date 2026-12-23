// Update 6.0 · Filmlicht der Gespräche in der Welt: leiht sich zwei Lampen des `LampPool`, setzt sie nach `graphics/talkLight.ts` und gibt sie nach dem
// Abblenden zurück. Bei einem Schnitt springt das Licht mit der Einstellung um (wie am Filmset), sonst folgt es den Köpfen.
import type { PointLight } from 'three';
import type { HeadPos, TalkSight } from '../graphics/talkCam';
import { insideK, lampSpot, lampTone, planLamp, sunOnFace, TALK_LIGHT, type LampSpot } from '../graphics/talkLight';
import { LAMP_LOOK, type LampPool } from '../render/lamps';
import type { TalkStage } from './talkStage';

const KINDS = ['key', 'back'] as const;
const tone = { r: 1, g: 1, b: 1, k: 0 }, spot: LampSpot = { x: 0, y: 0, z: 0 };

export class TalkLights {
  /** Blende 0 … 1, Sonne im Gesicht (negativ = Gegenlicht), freie Abstände der laufenden Einstellung */
  private k = 0;
  private lit = 0;
  private readonly room = [0, 0];
  /** unter einem Dach 0 … 1 (weich, damit ein Schritt über die Schwelle nicht springt) */
  private dach = 0;
  private dachZiel = 0;
  /** Lampenlicht am Gesicht: ein dunkler Raum (Schmiede am Tag) bekommt das volle Führungslicht, die helle Schankstube nur noch die Zeichnung */
  private lampen = 0;
  private lampenZiel = 0;
  private readonly innen = { key: 1, back: 1, fill: 1 };
  private planned = '';
  private held = false;

  readonly look = TALK_LIGHT;

  constructor(private readonly pool: LampPool, private readonly sight: TalkSight, private readonly sunFree: (p: HeadPos, dir: HeadPos) => boolean, private readonly roofed: (p: HeadPos) => boolean) {}

  /** Anteil der Grundaufhellung (`Environment.faceRoom`): unter einem Dach weniger */
  get fill() { return this.innen.fill; }

  /** Je gezeichnetem Bild nach der Gesprächskamera; `sun` = Sonne sichtbar 0 … 1, `gold` = goldene Stunde, `dir` = Richtung zur Sonne */
  frame(dt: number, stage: TalkStage, sun: number, gold: number, dir: HeadPos) {
    const on = stage.framed;
    if (!on && !this.held) return;
    if (on && !this.held) { this.held = true; this.k = 0; this.planned = ''; this.pool.lend(KINDS.length); }
    this.k = Math.max(0, Math.min(1, this.k + (on ? dt : -dt) / TALK_LIGHT.fade));
    if (!on && this.k <= 0) {
      this.held = false;
      for (let i = 0; i < KINDS.length; i++) { const l = this.pool.lent(i); if (l) { l.intensity = 0; l.decay = LAMP_LOOK.decay; } }
      this.pool.lend(0);
      return;
    }
    const sp = stage.speaker, li = stage.listener, cam = stage.camSide;
    if (on && this.planned !== stage.planKey) {
      this.planned = stage.planKey;
      this.lit = sun > 0.05 && dir.y > 0.04 ? sunOnFace(sp, li, dir, this.sunFree(sp, dir)) : 0;
      this.dachZiel = this.roofed(sp) ? 1 : 0;
      this.lampenZiel = this.dachZiel ? this.pool.lightAt(sp) : 0;
      if (this.k < 0.2) { this.dach = this.dachZiel; this.lampen = this.lampenZiel; }
      for (let i = 0; i < KINDS.length; i++) this.room[i] = planLamp(KINDS[i], sp, li, cam, this.sight);
    }
    this.dach += (this.dachZiel - this.dach) * Math.min(1, dt * 5);
    this.lampen += (this.lampenZiel - this.lampen) * Math.min(1, dt * 5);
    insideK(this.dach, this.lampen, this.innen);
    const e = this.k * this.k * (3 - 2 * this.k);
    for (let i = 0; i < KINDS.length; i++) {
      const l: PointLight | null = this.pool.lent(i);
      if (!l) continue;
      const L = TALK_LIGHT[KINDS[i]], r = this.room[i];
      lampTone(L, sun, gold, this.lit, tone);
      // näher herangerückt = im Quadrat schwächer: das Gesicht bleibt gleich hell
      l.intensity = tone.k * e * r * r * this.innen[KINDS[i]];
      const w = KINDS[i] === 'key' ? TALK_LIGHT.inside.warm * this.dach : 0;
      l.color.setRGB(tone.r + (L.night[0] - tone.r) * w, tone.g + (L.night[1] - tone.g) * w, tone.b + (L.night[2] - tone.b) * w);
      l.distance = L.reach;
      l.decay = 2;
      if (on) { lampSpot(KINDS[i], sp, li, cam, Math.max(0.2, r), spot); l.position.set(spot.x, spot.y, spot.z); }
    }
  }
  get state() { return { k: this.k, lit: this.lit, dach: this.dach, lampen: this.lampen, room: this.room.slice() }; }
}
