# Meshy-Credit-Protokoll 4.9.8c-13 (Deckel <= 75, nur Monats-Credits)
Start 21.12.2026: Kontostand 1 221 (Monat 446, dauerhaft 775). Die 775 dauerhaften Credits bleiben unberührt (Endstand muss >= 1 146 sein, dauerhaft 775).

| Nr | Baustein | Schritt | Modell | Task-ID | Credits | Summe |
|---|---|---|---|---|---|---|
| 1 | kit_skylight_ornate | Konzeptbild | nano-banana | 01a295f6-aa3b-76b0-bc05-d328cd10b0bb | 3 | 3 |
| 2 | kit_spyglass_pedestal | Konzeptbild | nano-banana | 01a295f6-abea-75ab-a159-6d29dbad70b0 | 3 | 6 |
| 3 | kit_cargo_barrels_chest | Konzeptbild | nano-banana | 01a295f6-adae-74b6-b28a-0595b9c139fa | 3 | 9 |
| 1 | kit_skylight_ornate | Bild→3D t2.5 Smart Topology, PBR | meshy-t2.5 + meshy-7 | 01a295f7-2f6f-73f9-af2f-d34856e48650 | 15 | 24 |
| 2 | kit_spyglass_pedestal | Bild→3D t2.5 Smart Topology, PBR | meshy-t2.5 + meshy-7 | 01a295f7-37ba-73fb-a2dd-756f789d5a6f | 15 | 39 |
| 3 | kit_cargo_barrels_chest | Bild→3D t2.5 Smart Topology, PBR | meshy-t2.5 + meshy-7 | 01a295f7-3cd1-75b2-b704-6ec12a2756c4 | 15 | 54 |

Summe: **54 Credits** (Deckel 75). Lesepult (optional) nicht gebaut.

Endstand laut `meshy_check_balance` (21.12.2026): 1 167 = Monat 392 + dauerhaft 775 → 1 221 − 1 167 = 54, dauerhafte Credits unberührt.

Ausgabe: `public/assets/ships/props/kit_{skylight_ornate,spyglass_pedestal,cargo_barrels_chest}_{ultra,high}.glb` (Modus `deck512`: Albedo 512,
Normalkarte 256, ORM 128 als WebP; 75 – 95 KB je Datei, 1 610 – 1 914 Dreiecke).
