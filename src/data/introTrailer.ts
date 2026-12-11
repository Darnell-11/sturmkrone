// Patch 4.9.7a – Hülle für den künftigen CGI-Trailer (2:42). Solange `enabled` aus ist, entsteht kein <video>-Element und keine Anfrage an
// `src` (0 Konsolenfehler, 0 × 404 im veröffentlichten Spiel); die Hülle lässt sich mit `?testIntro=1` mit einem Testbild prüfen. Rein (Daten).

export interface IntroTrailerConfig {
  /** Trailer vorhanden und freigeschaltet (erst nach dem Rendern der Datei einschalten) */
  readonly enabled: boolean;
  /** Pfad unter `public/` (wird mit der Basis-URL des Spiels verbunden) */
  readonly src: string;
}

export const INTRO_TRAILER_CONFIG: IntroTrailerConfig = { enabled: false, src: 'media/intro_trailer.mp4' };

/** localStorage-Schlüssel: Trailer beim ersten Start schon gezeigt (danach nur noch über das Hauptmenü) */
export const INTRO_SEEN_KEY = 'sk-intro-seen';

/** geplante Länge in Sekunden (Anzeige im Hauptmenü) */
export const INTRO_TRAILER_SECONDS = 162;

/** Prüf-Parameter: `?testIntro=1` zeigt die Hülle mit einem synthetischen Testbild (ohne Datei, ohne Netzwerk) */
export const INTRO_TEST_PARAM = 'testIntro';

/** Soll der Trailer beim Start von selbst erscheinen? (rein: Werte werden übergeben) */
export function introAutoplay(cfg: IntroTrailerConfig, seen: boolean, test: boolean): boolean {
  if (test) return true;
  return cfg.enabled && !!cfg.src && !seen;
}

/** Länge als „2:42“ */
export function trailerLength(s = INTRO_TRAILER_SECONDS): string {
  const m = Math.floor(s / 60), r = Math.round(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
}
