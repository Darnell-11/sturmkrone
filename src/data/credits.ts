// Patch 4.9.7a – Mitwirkende für den Bildschirm im Hauptmenü: Kurzfassung von CREDITS.md (Herkunft und Lizenz bleiben dort vollständig).
// Nur Werke, Werkzeuge und ihre Urheber – keine persönlichen Daten. Rein (Daten).

export interface CreditLine { what: string; who: string }
export interface CreditSection { title: string; lines: readonly CreditLine[] }

export const CREDITS_INTRO = 'Sturmkrone ist ein eigenes Spiel. Diese Werke, Werkzeuge und Menschen haben es möglich gemacht:';

export const CREDIT_SECTIONS: readonly CreditSection[] = [
  {
    title: 'Spiel',
    lines: [
      { what: 'Idee, Welt, Geschichte, Design', who: 'Sturmkrone-Projekt' },
      { what: 'Programmierung, Regie, Effekte', who: 'Sturmkrone-Projekt mit Claude (Anthropic)' },
    ],
  },
  {
    title: 'Engine und Bibliotheken',
    lines: [
      { what: 'three.js', who: 'three.js-Autoren · MIT' },
      { what: 'postprocessing', who: 'Raoul van Rüschen (pmndrs) · Zlib' },
      { what: 'Vite, vite-plugin-pwa', who: 'Vite-Team, Anthony Fu u. a. · MIT' },
      { what: 'Draco, Basis Universal, meshoptimizer', who: 'Google, Binomial LLC, Arseny Kapoulkine' },
    ],
  },
  {
    title: 'Schriften',
    lines: [
      { what: 'IM Fell English SC', who: 'Igino Marini · SIL OFL 1.1' },
      { what: 'Alegreya Sans', who: 'Juan Pablo del Peral (Huerta Tipográfica) · SIL OFL 1.1' },
      { what: 'Barlow Semi Condensed', who: 'Jeremy Tribby · SIL OFL 1.1' },
    ],
  },
  {
    title: 'Figuren und Animationen',
    lines: [
      { what: 'Anime-Grundfiguren (VRoid Studio)', who: 'VRoid Project (pixiv) · CC0' },
      { what: 'KayKit Character Animations', who: 'Kay Lousberg · CC0' },
      { what: 'Helden, Kleidung, Frisuren, Hafen-Modelle', who: 'für Sturmkrone mit Meshy AI erzeugt, in Blender nachbearbeitet' },
    ],
  },
  {
    title: 'Oberflächen',
    lines: [{ what: 'Hafen-Fotomaterial (Planken, Pflaster, Mauern, Dächer)', who: 'Poly Haven · CC0' }],
  },
  {
    title: 'Klang',
    lines: [
      { what: 'Soundeffekte, Schritte, Meer, Wetter und Insel-Atmosphäre', who: 'erzeugt mit ElevenLabs (Sound Effects) für Sturmkrone' },
      { what: 'Musik sowie Ultimate-, Faust- und Säbel-Klangschichten', who: 'prozedural für Sturmkrone erzeugt' },
    ],
  },
  {
    title: 'Werkzeuge',
    lines: [{ what: 'Blender, glTF-Transform, sharp, ffmpeg, PyTorch', who: 'ihre jeweiligen Autorinnen und Autoren' }],
  },
];
