# CC0-PBR-Basis für Schiffe (4.9.8c-1)

Quell-Texturen für Blender (Etappe 2 ff.). Sie liegen bewusst **außerhalb von `public/`**: weder `dist/` noch der Hafen-Transfer werden dadurch größer. Ins Spiel kommen sie nur gebacken über `tools/ships/optimize_glb.mjs` (Draco + WebP, Zielauflösung 4K/2K/1K).

**Lizenz:** alle Dateien stammen von [Poly Haven](https://polyhaven.com) und stehen unter **CC0 1.0 Universal** (gemeinfrei; https://polyhaven.com/license, https://creativecommons.org/publicdomain/zero/1.0/). Namensnennung ist nicht nötig, die Urheber stehen trotzdem unten.

Kartenformat: `albedo` = Diffuse (sRGB), `normal_gl` = Normalkarte im OpenGL-Format (+Y, wie three.js), `arm` = gepackt R = Ambient Occlusion, G = Roughness, B = Metalness (linear; passt direkt als glTF-ORM bzw. `aoMap`/`roughnessMap`/`metalnessMap`). 2K = 2048 × 2048, nahtlos kachelbar.

Heruntergeladen am 16.12.2026 über die öffentliche API (`https://api.polyhaven.com/files/<id>`), jede Datei per MD5 gegen die API geprüft. Rückfall-Anbieter (nicht gebraucht): ambientCG, ebenfalls CC0.

| Set | Poly-Haven-Asset | Urheber | Karte | Datei | Bytes | MD5 |
|---|---|---|---|---|---|---|
| `wood_deck_planks` | [weathered_planks](https://polyhaven.com/a/weathered_planks) | Dario Barresi, Dimitrios Savva | albedo | `wood_deck_planks_albedo_2k.jpg` | 2385451 | `dd5f91445812117d216ed962c2607b7d` |
| `wood_deck_planks` | [weathered_planks](https://polyhaven.com/a/weathered_planks) | Dario Barresi, Dimitrios Savva | normal_gl | `wood_deck_planks_normal_gl_2k.jpg` | 3184832 | `db8ad9ad21c8de018e009f9c27c2a63d` |
| `wood_deck_planks` | [weathered_planks](https://polyhaven.com/a/weathered_planks) | Dario Barresi, Dimitrios Savva | arm | `wood_deck_planks_arm_2k.jpg` | 2296561 | `dfe9c9bbefd9146d62852966f95ef096` |
| `wood_hull_tarred` | [dark_wooden_planks](https://polyhaven.com/a/dark_wooden_planks) | Amal Kumar | albedo | `wood_hull_tarred_albedo_2k.jpg` | 2884395 | `e6ae2fe585184c16343c56b833eddbf8` |
| `wood_hull_tarred` | [dark_wooden_planks](https://polyhaven.com/a/dark_wooden_planks) | Amal Kumar | normal_gl | `wood_hull_tarred_normal_gl_2k.jpg` | 2930852 | `c7b2e77045b0983cd7c9c408c0361a59` |
| `wood_hull_tarred` | [dark_wooden_planks](https://polyhaven.com/a/dark_wooden_planks) | Amal Kumar | arm | `wood_hull_tarred_arm_2k.jpg` | 3171369 | `7e25bc0cd9f2cb69bdd47b81c6b31a97` |
| `metal_iron_brass` | [metal_plate_02](https://polyhaven.com/a/metal_plate_02) | Rob Tuytel | albedo | `metal_iron_brass_albedo_2k.jpg` | 2604239 | `519b43cf88b4b6ea74bd259e976f2170` |
| `metal_iron_brass` | [metal_plate_02](https://polyhaven.com/a/metal_plate_02) | Rob Tuytel | normal_gl | `metal_iron_brass_normal_gl_2k.jpg` | 565185 | `59a2c571e7dd601276f0efbd9c75bb3a` |
| `metal_iron_brass` | [metal_plate_02](https://polyhaven.com/a/metal_plate_02) | Rob Tuytel | arm | `metal_iron_brass_arm_2k.jpg` | 4445975 | `4034385b453f33877eb7619bb834a8ea` |
| `fabric_sail_rope` | [hessian_380](https://polyhaven.com/a/hessian_380) | colormass, Rico Cilliers | albedo | `fabric_sail_rope_albedo_2k.jpg` | 3680469 | `4d5384ae026bfbe4aafe22c164e79e7a` |
| `fabric_sail_rope` | [hessian_380](https://polyhaven.com/a/hessian_380) | colormass, Rico Cilliers | normal_gl | `fabric_sail_rope_normal_gl_2k.jpg` | 3932047 | `e5bfe82c3ce5d2e8b651aba74af7747f` |
| `fabric_sail_rope` | [hessian_380](https://polyhaven.com/a/hessian_380) | colormass, Rico Cilliers | arm | `fabric_sail_rope_arm_2k.jpg` | 4753213 | `df0f76b2245077b85eba9a62866cd10e` |

Verwendung:
- `wood_deck_planks` (weathered_planks): Hauptdeck, Unterdeck, Treppen
- `wood_hull_tarred` (dark_wooden_planks): Außenhaut und Spanten
- `metal_iron_brass` (metal_plate_02): Beschläge, Kanonenpforten, Nägel (Messing über die Basisfarbe im Material)
- `fabric_sail_rope` (hessian_380): Segeltuch und Takelage
