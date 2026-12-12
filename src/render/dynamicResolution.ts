import { FrameWindow } from './frameStats';

/**
 * Dynamische Auflösung (Renderer-Watchdog).
 * Fällt die Bildrate mehrere Sekunden unter 50 fps, rechnet das Spiel mit etwas weniger Pixeln (in Schritten von
 * etwa 12 %, nie unter 85 % des Pixelverhältnisses der Stufe und nie unter 0,75); läuft es wieder lange flüssig, geht die
 * Auflösung zurück bis zum Wert der Grafikstufe – nie darüber.
 *
 * 4.9.8a-Hotfix: vorher galt nur die feste Untergrenze 0,75 – auf einem WQHD-Bildschirm mit 125 % Skalierung (Pixelverhältnis 1,25)
 * rechnete das Spiel dann mit 60 % der Kantenlänge (36 % der Pixel) und zog das Bild hoch: Pflaster, Stoffnähte und Glanzlichter
 * krisselten. Reicht die Leistung trotzdem nicht, spart der Leistungs-Wächter an Schatten, AO und Spiegelungen.
 *
 * Schutz gegen unnötige Unschärfe: Jede Absenkung ist ein Versuch. Bringt sie keine messbar höhere Bildrate
 * (z. B. Handy im Stromsparmodus mit festen 30 fps oder der Prozessor statt der Grafikkarte bremst), wird sie
 * zurückgenommen und erst nach einer immer längeren Pause (45 s, 90 s … bis 10 min) erneut probiert.
 */
export class DynamicResolution {
  /** Faktor auf das Pixelverhältnis der Grafikstufe (1 = volle Auflösung der Stufe) */
  scale = 1;
  /** kleinster erlaubter Faktor (`REL_FLOOR`, bei kleinem Pixelverhältnis die feste Untergrenze `FLOOR`) */
  private min = 1;
  private clock = 0;
  private warm = 0;
  private warmFor = 6;
  private win = new FrameWindow();
  private lowWins = 0;
  private highWins = 0;
  private lastChange = -99;
  /** laufender Versuch: vorheriger Faktor, Bildrate davor, Richtung */
  private probe: { from: number; fps: number; wins: number; down: boolean } | null = null;
  private blockDownUntil = 0;
  private blockUpUntil = 0;
  private downFails = 0;

  static readonly LOW_FPS = 50;
  static readonly HIGH_FPS = 57;
  static readonly FLOOR = 0.75;
  /** 4.9.8a-Hotfix: höchstens 15 % weniger Kantenlänge als die Grafikstufe vorgibt */
  static readonly REL_FLOOR = 0.85;

  /** Nach Stufenwechsel, Laden oder Szenenwechsel: neu messen (Shader-Übersetzung verfälscht die ersten Sekunden) */
  reset(basePixelRatio: number) {
    this.scale = 1;
    this.min = Math.min(1, Math.max(DynamicResolution.REL_FLOOR, DynamicResolution.FLOOR / Math.max(0.01, basePixelRatio)));
    this.warm = 0; this.win.reset(); this.lowWins = 0; this.highWins = 0; this.probe = null;
  }

  /** Messung neu beginnen, Faktor behalten (nach Pause, Ladebildschirm, Szenenwechsel); `grace` = Sekunden ohne Messung */
  rewarm(grace = 6) { this.warmFor = grace; this.warm = 0; this.win.reset(); this.lowWins = 0; this.highWins = 0; this.probe = null; }

  /** Kann die Auflösung noch weiter sinken? (Solange ja, senkt das Spiel nicht gleich die ganze Grafikstufe) */
  get hasRoom() { return this.scale > this.min + 0.001 && this.clock >= this.blockDownUntil; }

  /** Je Bild aufrufen; Rückgabe true = Faktor geändert (Renderer muss die Größe neu setzen) */
  sample(frameDt: number): boolean {
    if (frameDt <= 0 || frameDt > 0.2 || (typeof document !== 'undefined' && document.hidden)) return false;
    this.clock += frameDt;
    this.warm += frameDt;
    if (this.warm < this.warmFor) return false;
    this.win.push(frameDt);
    if (this.win.acc < 1) return false;
    // ohne die langsamsten 4 % der Bilder: ein Ruckler (Shader-Übersetzung, Nachladen) senkt die Auflösung nicht
    const fps = this.win.fps();
    this.win.reset();

    // Ergebnis eines Versuchs nach zwei Messfenstern auswerten
    if (this.probe) {
      const p = this.probe;
      if (++p.wins < 2) return false;
      this.probe = null;
      if (p.down && fps < p.fps + 3 && fps < DynamicResolution.LOW_FPS) {
        // weniger Pixel haben nicht geholfen: zurück, länger warten bis zum nächsten Versuch
        this.scale = p.from;
        this.downFails++;
        this.blockDownUntil = this.clock + Math.min(600, 45 * Math.pow(2, this.downFails - 1));
        this.lastChange = this.clock;
        return true;
      }
      if (!p.down && fps < DynamicResolution.LOW_FPS) {
        // höher ging nicht: zurück und eine Minute nicht erneut versuchen
        this.scale = p.from;
        this.blockUpUntil = this.clock + 60;
        this.lastChange = this.clock;
        return true;
      }
      if (p.down) this.downFails = 0;
      return false;
    }

    this.lowWins = fps < DynamicResolution.LOW_FPS ? this.lowWins + 1 : 0;
    this.highWins = fps >= DynamicResolution.HIGH_FPS ? this.highWins + 1 : 0;
    if (this.clock - this.lastChange < 1.5) return false;

    if (this.lowWins >= 2 && this.hasRoom) {
      const next = Math.max(this.min, Math.round(this.scale * 0.87 * 20) / 20);
      if (next < this.scale - 0.001) return this.change(next, fps, true);
    }
    if (this.highWins >= 6 && this.scale < 1 && this.clock >= this.blockUpUntil) {
      const next = Math.min(1, Math.round((this.scale + 0.08) * 20) / 20);
      return this.change(next, fps, false);
    }
    return false;
  }

  private change(next: number, fps: number, down: boolean) {
    this.probe = { from: this.scale, fps, wins: 0, down };
    this.scale = next;
    this.lowWins = 0; this.highWins = 0;
    this.lastChange = this.clock;
    return true;
  }
}
