# Credits

Herkunft und Lizenz jedes fremden Assets und jeder Bibliothek.

## Bibliotheken

| Name | Autor | Lizenz | Quelle |
|---|---|---|---|
| three.js | three.js-Autoren | MIT | https://github.com/mrdoob/three.js |
| postprocessing | Raoul van Rüschen (pmndrs) | Zlib | https://github.com/pmndrs/postprocessing |
| Vite / vite-plugin-pwa | Vite-Team, Anthony Fu u. a. | MIT | https://vitejs.dev |

## Schriften

| Name | Autor | Lizenz | Quelle |
|---|---|---|---|
| IM Fell English SC | Igino Marini | SIL Open Font License 1.1 | https://fontsource.org/fonts/im-fell-english-sc |
| Alegreya Sans | Juan Pablo del Peral (Huerta Tipográfica) | SIL Open Font License 1.1 | https://fontsource.org/fonts/alegreya-sans |
| Barlow Semi Condensed | Jeremy Tribby | SIL Open Font License 1.1 | https://fontsource.org/fonts/barlow-semi-condensed |

## 3D-Modelle und Animationen

| Was | Autor | Lizenz | Quelle |
|---|---|---|---|
| KayKit Character Animations 1.1: 132 Animationen und das Skelett „Rig_Medium“ (`public/assets/characters/kaykit/Rig_Medium_*.glb`) | Kay Lousberg (www.kaylousberg.com) | CC0 1.0 | Original: https://kaylousberg.itch.io/kaykit-character-animations · bezogen über die CC0-Kopie https://github.com/NoLimitNexus/game-models (`library/animations`) · Lizenztext: `public/assets/characters/kaykit/LICENSE-kaykit-character-animations.txt` |
| KayKit Mannequin_Medium (Skelett-Vorlage mit Bindungsdaten, `Mannequin_Medium.glb`) | Kay Lousberg | CC0 1.0 | wie oben (`tools/reference/Mannequin_Medium.glb`) |
| Anime-Grundfiguren „HairSample_Male“ und „HairSample_Female“ aus VRoid Studio (`public/assets/characters/vroid/male.glb`, `female.glb`; mit `scripts/build-vroid.mjs` verkleinert, Texturen als WebP) | VRoid Project (pixiv) | CC0 1.0 (laut offizieller VRoid-Hilfe und den Metadaten der Dateien) | Lizenz: https://vroid.pixiv.help/hc/en-us/articles/4402614652569 · Dateien: https://opengameart.org/content/vroid-studio-cc0-models (`hairsample_male.zip`, `hairsample_female.zip`) |
| Anime-Grundfiguren „Base Male“ und „Base Female“ aus VRoid Studio: Körper und Kleidung, Hemd und Weste (`public/assets/characters/vroid/base_male.glb`, `base_female.glb`; mit `scripts/build-vroid.mjs` verkleinert, Texturen als WebP; die Frisuren stammen von den HairSample-Figuren) | VRoid Project (pixiv) | CC0 1.0 (laut offizieller VRoid-Hilfe und den Metadaten der Dateien) | Lizenz: https://vroid.pixiv.help/hc/en-us/articles/4402614652569 · Dateien: https://opengameart.org/content/vroid-studio-cc0-models (`base_male.zip`, `base_female.zip`) |
| Hafen-Oberflächen (`public/assets/world/harbor_496d/tex/`, Patch 4.9.6d): Fotomaterial „weathered_brown_planks“, „cobblestone_floor_04“, „castle_wall_slates“, „painted_plaster_wall“, „clay_roof_tiles_02“, „roof_slates_02“, „rough_wood“, auf 2K/1K verkleinert und als WebP neu gepackt (`scripts/textures/build_harbor_textures.py`) | Poly Haven (Autoren je Satz auf der Quellseite) | CC0 1.0 | https://polyhaven.com/a/weathered_brown_planks · https://polyhaven.com/a/cobblestone_floor_04 · https://polyhaven.com/a/castle_wall_slates · https://polyhaven.com/a/painted_plaster_wall · https://polyhaven.com/a/clay_roof_tiles_02 · https://polyhaven.com/a/roof_slates_02 · https://polyhaven.com/a/rough_wood |
| Hafen-Oberflächen der Großinsel (`public/assets/world/harbor_496d/tex/koralle_*`, `terrakotta_*`, Patch 4.9.6e): Fotomaterial „coral_fort_wall_01“ und „terracotta_floor_tiles“, auf 2K/1K verkleinert und als WebP neu gepackt (`scripts/textures/build_harbor_textures.py`) | Poly Haven (Autoren je Satz auf der Quellseite) | CC0 1.0 | https://polyhaven.com/a/coral_fort_wall_01 · https://polyhaven.com/a/terracotta_floor_tiles |
| CC0-PBR-Basis für Schiffe (`tools/blender/textures/ship_pbr/`, Patch 4.9.8c-1, nur Blender-Quelle, nicht im Spiel-Bündel): „weathered_planks“ (Deck), „dark_wooden_planks“ (Rumpf), „metal_plate_02“ (Eisen), „hessian_380“ (Segeltuch), je Albedo, Normal (GL) und ARM in 2K; Einzelheiten in `LICENSES.md` daneben | Poly Haven (Dario Barresi, Dimitrios Savva, Amal Kumar, Rob Tuytel, colormass, Rico Cilliers) | CC0 1.0 | https://polyhaven.com/a/weathered_planks · https://polyhaven.com/a/dark_wooden_planks · https://polyhaven.com/a/metal_plate_02 · https://polyhaven.com/a/hessian_380 |
| glTF-Transform (Werkzeug zum Verkleinern der Modelle) | Don McCurdy | MIT | https://gltf-transform.dev |
| meshoptimizer | Arseny Kapoulkine | MIT | https://github.com/zeux/meshoptimizer |
| sharp (Bildverarbeitung beim Verkleinern) | Lovell Fuller u. a. | Apache-2.0 | https://sharp.pixelplumbing.com |
| Draco-Decoder (`public/libs/draco/`, entpackt komprimierte Geometrie im Browser) und Draco-Encoder `draco3dgltf` (Werkzeug) | Google | Apache-2.0 | https://github.com/google/draco (Decoder aus three.js `examples/jsm/libs/draco/gltf`) |
| Basis-Universal-Transcoder für KTX2-Texturen (`public/libs/basis/`) | Binomial LLC | Apache-2.0 | https://github.com/BinomialLLC/basis_universal (aus three.js `examples/jsm/libs/basis`) |
| meshopt-Decoder (im Spielcode, entpackt Meshopt-komprimierte Animationen) | Arseny Kapoulkine | MIT | https://github.com/zeux/meshoptimizer (aus three.js `examples/jsm/libs/meshopt_decoder.module.js`) |

Die Modelle sind komprimiert: Anime-Figuren und Mannequin mit Draco, die KayKit-Animationen mit Meshopt (`gltf-transform draco` bzw. `meshopt`). Die Animationen werden beim Laden von KayKit auf die Anime-Figuren übertragen. Kopfbedeckungen, Augenklappe, Ohrring, Waffen, Schiffe, Inseln und die Ersatzfiguren aus Bausteinen sind eigene Entwürfe für Sturmkrone, per Code erzeugt.

## Klang und Stimmen (Patch 4.93-Audio)

| Was | Autor | Lizenz | Quelle |
|---|---|---|---|
| Deutsche Sprachaufnahmen (`public/audio/voice/*.ogg`: Kampfrufe, Crew-Rufe, Waffenmeister Konrad) – erzeugt mit dem Sprachmodell Kokoro-82M und den deutschen Feinabstimmungen „Martin“ und „Victoria“ (Texte: `src/data/voiceLines.json`, eigene) | Modell: hexgrad (Kokoro-82M) · deutsche Stimmen: kikiri-tts (kikiri-german-martin, kikiri-german-victoria) | Apache-2.0 (Modelle) · Aufnahmen: eigene Erstellung für Sturmkrone | https://huggingface.co/hexgrad/Kokoro-82M · https://huggingface.co/kikiri-tts/kikiri-german-martin · https://huggingface.co/kikiri-tts/kikiri-german-victoria |
| Lautschrift beim Erzeugen der Stimmen (Werkzeug, nicht im Spiel) | misaki (hexgrad), espeak-ng | Apache-2.0 bzw. GPL-3.0 (nur Werkzeug) | https://github.com/hexgrad/misaki · https://github.com/espeak-ng/espeak-ng |
| Rechenwerk der Erzeugung (Werkzeug, nicht im Spiel) | PyTorch (CUDA), NumPy, SciPy, soundfile, ffmpeg 9.1 (libvorbis, EBU-R128-Messung) | BSD-3 / BSD / LGPL-2.1+ bzw. GPL (ffmpeg-Build, nur Werkzeug) | https://pytorch.org · https://ffmpeg.org |

Alle Soundeffekte (`public/audio/sfx/`) und die Musik (`public/audio/music/`: fünf Themen der 4-Stufen-Musik und die Orchester-Stems) sind
prozedural für Sturmkrone erzeugt (`scripts/audio/build_audio_bank.py`, `scripts/music_synth.py`) – keine fremden Aufnahmen.

## Eigene Werke

- App-Symbol (`public/favicon.svg`), Platzhalter-Boot und Testszene: eigene Erstellung für Sturmkrone.
- Hero-Figuren, Kleidung, Frisuren, Umhänge und die Meshy-Waffen (`public/assets/characters/hero495/`, Patch 4.9.5 und 4.9.5b): für Sturmkrone mit Meshy AI auf dem Konto des Projekts erzeugt und in Blender nachbearbeitet (`tools/blender/hero495/`).
- Hafen-Modelle von Ankerglück (`public/assets/world/harbor_496d/*.glb`, Patch 4.9.6d: Schmiede, Löwenbrunnen, Ziehbrunnen, Kisten, Fässer, Poller, Kanone, Felsen, Treibholz, Wrack): für Sturmkrone mit Meshy AI auf dem Konto des Projekts erzeugt und in Blender verkleinert und neu gebacken (`tools/blender/harbor496d/`).
- Einrichtung und Boote der Hafenhauptstadt (`public/assets/world/harbor_496d/*.glb`, Patch 4.9.6e: Taberna-Tresen, Tisch, Hocker, Bierkrug, Esse mit Werkbank, Amboss, Gewürzstand, Schiffsanker, Holzkarren, Ruderboot, zwei Segel-Fischerboote): für Sturmkrone mit Meshy AI auf dem Konto des Projekts erzeugt und in Blender verkleinert und neu gebacken (`tools/blender/harbor496d/`).
- Natur, Bauten und Einrichtung der Großinsel (`public/assets/world/harbor_496d/*.glb`, Patch 4.9.6e Teil 1b, 28 Modelle: Frangipani, Efeu, Farn, Dschungelbaum, Kokospalme, Blockhütte, Kolonialbau, Strohhütte, Toskana-Haus, Keramik-Stand, Galgen, Fleischerstand, Anschlagbrett, Eisen-Truhe, Prunktruhe, Steinkamin, Kerzen-Kronleuchter, Wandregal, rotes Banner, lange Tischgruppe, Feuerstelle, Schmiede-Werkbank, Waffenständer, Kerzen-Gruppe, Gold-Kelch, Engelsstatue, Stein-Lesepult, Kirchenbank): für Sturmkrone mit Meshy AI auf dem Konto des Projekts erzeugt (Bestand, keine neuen Aufträge) und in Blender verkleinert und neu gebacken (`tools/blender/harbor496d/`).
- Weitere Ausstattung der Großinsel (`public/assets/world/harbor_496d/*.glb`, Patch 4.9.6e Teil 1d, 8 Modelle: Backwaren, Getreidesäcke, Brotkorb, Holzschrank, Wandfesseln, Bücherregal, gotisches Maßwerkfenster, Rosen-Buntglasfenster): ebenso aus dem Meshy-Bestand des Projekts (keine neuen Aufträge), in Blender verkleinert und neu gebacken.
