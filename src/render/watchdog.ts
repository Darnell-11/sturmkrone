import type { QualityConfig } from '../data/qualityTiers';
import { FrameWindow } from './frameStats';

/**
 * Leistungs-Wächter: Fällt die Bildrate unter 50 fps, nimmt er der Reihe nach Last weg, die man am wenigsten sieht
 * (Stufen 1 … 3: Schattenauflösung, Umgebungsverdeckung, Vegetationsdichte/Sichtweite, Partikel). Läuft es lange
 * wieder flüssig, gibt er die Stufen einzeln zurück. Erst wenn alle drei Stufen nicht reichen, greifen die
 * dynamische Auflösung und danach die Absenkung der ganzen Grafikstufe (siehe Game). 4.94A: geduldiger (drei statt zwei schlechte
 * Messfenster je Schritt), und jeder Schritt stellt nur Puffergrößen und Uniforms um.
 */
export class PerfWatchdog {
  static readonly LOW = 50;
  static readonly HIGH = 58;
  static readonly MAX = 3;

  /** aktuelle Sparstufe 0 (aus) … 3 */
  level = 0;
  private warm = 0;
  private warmFor = 8;
  private win = new FrameWindow();
  private bad = 0;
  private good = 0;
  /** nach einer Rücknahme, die sofort wieder zu langsam war, bis dahin nicht erneut zurückgeben (Spielzeit s) */
  private blockUpUntil = 0;
  private clock = 0;
  private lastUp = -99;

  /**
   * Nach Laden, Pause, Szenenwechsel (an Land gehen, Entern, Schnellreise) neu messen: Shader-Übersetzung, Figuren-Aufbau und Nachladen
   * verfälschen die ersten Sekunden. `grace` = Sekunden ohne Messung (Standard 4, nach dem Start 8).
   */
  rewarm(grace = 4) { this.warmFor = grace; this.warm = 0; this.win.reset(); this.bad = 0; this.good = 0; }

  reset() { this.level = 0; this.rewarm(); this.blockUpUntil = 0; this.lastUp = -99; }

  /** Je Bild aufrufen. Liefert die neue Stufe, wenn sie sich ändert, sonst null. */
  sample(frameDt: number): number | null {
    // sehr lange Bilder kommen von gedrosselten Hintergrund-Tabs, nicht von zu hoher Last
    if (frameDt <= 0 || frameDt > 0.2 || (typeof document !== 'undefined' && document.hidden)) return null;
    this.clock += frameDt;
    this.warm += frameDt;
    if (this.warm < this.warmFor) return null;
    this.win.push(frameDt);
    if (this.win.acc < 2.5) return null;
    // ohne die langsamsten 4 % der Bilder: einzelne Ruckler (Shader, Speicherbereinigung) zählen nicht als Dauerlast
    const fps = this.win.fps();
    this.win.reset();
    if (fps < PerfWatchdog.LOW) {
      this.good = 0;
      // wurde gerade erst zurückgegeben und es ruckelt wieder: Rücknahme war zu früh
      if (this.clock - this.lastUp < 20) this.blockUpUntil = this.clock + 90;
      if (++this.bad >= 3 && this.level < PerfWatchdog.MAX) {
        this.bad = 0;
        this.level++;
        this.warmFor = 4; this.warm = 2; // 2 s beruhigen lassen (Schattenkarten und Nachbearbeitung werden neu aufgebaut)
        return this.level;
      }
    } else if (fps >= PerfWatchdog.HIGH) {
      this.bad = 0;
      if (this.level > 0 && this.clock >= this.blockUpUntil && ++this.good >= 6) {
        this.good = 0;
        this.level--;
        this.lastUp = this.clock;
        this.warmFor = 4; this.warm = 2;
        return this.level;
      }
    } else {
      // zwischen 50 und 58: weder schlecht noch gut
      this.bad = 0;
      this.good = 0;
    }
    return null;
  }
}

/**
 * Qualitätsstufe mit Sparstufe: berechnet die wirksame Konfiguration. 4.94A: eine Sparstufe ändert nur noch Puffergrößen, Takte und Stärken –
 * nie die Zahl der Kaskaden, Lichter oder Durchgänge der Shader-Fassung (`PIPELINE`), es entsteht also kein einziges neues Programm.
 * Stufe 1 halbiert die Schattenkarten (mind. 512) und rechnet die Umgebungsverdeckung in halber Auflösung; Stufe 2 viertelt die Schattenkarten,
 * zeichnet sie im halben Takt und überspringt die Umgebungsverdeckung; Stufe 3 überspringt zusätzlich Tiefenunschärfe, Bildschirm- und
 * Planar-Spiegelung und kürzt die Partikel.
 */
export function budgetConfig(base: QualityConfig, level: number): QualityConfig {
  if (level <= 0) return base;
  const c: QualityConfig = { ...base, shadows: { ...base.shadows }, post: { ...base.post }, budget: level };
  c.shadows.mapSize = Math.max(512, Math.round(base.shadows.mapSize / (level >= 2 ? 4 : 2)));
  if (level >= 2) c.shadows.stride = Math.max(2, base.shadows.stride);
  c.shadows.soft = level >= 3 ? false : base.shadows.soft;
  const ao = base.post.ambientOcclusion;
  if (ao) c.post.ambientOcclusion = level >= 2 ? null : { ...ao, scale: Math.min(ao.scale, 0.5) };
  if (level >= 3) { c.post.depthOfField = false; c.post.ssr = null; c.planar = 0; }
  c.particles = base.particles * (level >= 3 ? 0.55 : level === 2 ? 0.8 : 1);
  return c;
}
