# Sturmkrone Fit-Studio – Anleitung

Mit dem Fit-Studio stellst du in Blender von Hand nach, was die automatischen Läufe nicht ganz treffen: die Passform von Kleidung, Frisuren, Hüten
und Extras, welche Haut unter einem Teil verschwindet, und bei den Waffen Größe, Halt, Holster und Finger. Du arbeitest immer an einer Kopie.
Das Spiel ändert sich erst, wenn du ausdrücklich **„Ins Spiel übernehmen“** drückst.

---

## 1. Einrichten (einmalig)

1. Blender 5.3 starten.
2. **Bearbeiten → Einstellungen → Add-ons → ▾ (oben rechts) → Von Datenträger installieren …**
3. Datei `qa_tmp/fit_studio/Sturmkrone-Fit-Studio.zip` aus dem Spiel-Ordner wählen und das Häkchen bei **„Sturmkrone Fit-Studio“** setzen.
   Fehlt die Datei oder hat sich das Addon geändert, baut `python tools/blender/fit_studio/pack_addon.py` sie neu.
4. Im aufgeklappten Eintrag des Addons steht **„Gefunden: …\sturmkrone“**. Steht dort ein Fehler, trägst du bei **Projektordner** den
   Spiel-Ordner ein (der Ordner mit `package.json`).
5. In der 3D-Ansicht die Taste **N** drücken, rechts den Reiter **„Fit-Studio“** öffnen.

Oben im Panel wählst du einen der drei Reiter: **Passform**, **Haut** (= Körper-Ebenen), **Waffen**. Die Schritte sind nummeriert und werden von oben nach
unten abgearbeitet.

---

## 2. Das Sicherheitsnetz – was wo liegt

| Was | Wo | Wann |
| --- | --- | --- |
| Sicherung des Originals | `qa_tmp/fit_studio/backup/` | beim ersten Laden eines Teils, wird nie überschrieben |
| Arbeitskopie + Entwürfe | `qa_tmp/fit_studio/arbeit/<datei>/` | bei „Teil laden“ und „Entwurf sichern“ (die letzten 10 Fassungen bleiben in `versionen/`) |
| Probelauf | `qa_tmp/fit_studio/stage/<datei>/` | „Probelauf (Sandkasten)“ – das Spiel bleibt unverändert |
| Spiel | `public/assets/characters/hero495/wear/` | **nur** bei „Ins Spiel übernehmen“ |
| Waffen-Werte | `src/data/heroHandTuned.ts` | **nur** bei „Ins Spiel übernehmen“ im Reiter Waffen |

- **Der Körper ist geschützt.** Er wird als echter Spielkörper gezeigt, lässt sich aber weder auswählen noch verformen. Versuchst du es doch,
  setzt das Studio ihn sofort zurück.
- **Netz-Struktur ist geschützt.** Löschen, Remesh und dynamische Topologie würden UV, Morphs und Gewichte zerstören. Das Studio macht so
  etwas sofort rückgängig und meldet es.
- **Handarbeits-Liste.** Jedes übernommene Teil steht danach in `tools/blender/hero495/hand_tuned.json` (und `HAND_TUNED` im Spiel).
  Die automatischen Läufe überschreiben es dann nicht mehr. In der Teile-Liste erkennst du es am ✎.
- **Auf Original zurücksetzen** holt die Spiel-Dateien aus der Sicherung zurück, entfernt das Teil aus der Handarbeits-Liste und legt den
  Entwurf in `arbeit/_papierkorb/`. Gelöscht wird dabei nichts.

---

## 3. Reiter „Passform“ (Kleidung, Frisuren, Hüte, Extras)

**1. Teil wählen**
- **Mann / Frau** – jedes Teil gibt es für beide Körper getrennt.
- **Kategorie**: Frisuren, Oberteile, Hosen, Stiefel, Hüte, Extras.
- **Teil** aus der Liste wählen.
- Optional darunter ein **Vergleichsteil** (z. B. die Hose, wenn du ein Oberteil anpasst). Es ist nur zum Ansehen da und lässt sich nicht
  verändern.
- **Teil laden.** Beim ersten Mal entsteht die Sicherung, dann die Arbeitskopie. Ein gesicherter Entwurf wird automatisch wieder geladen.

**2. Formen (Pinsel)** – nur in der Ruhelage „Grund“ und Statur „Normal“

| Knopf | Wirkung |
| --- | --- |
| **Ziehen** | Stoff greifen und verschieben (für Säume, Kragen, Längen) |
| **Enger** | Stoff an den Körper heranziehen |
| **Weiter** | Stoff vom Körper weg aufweiten |
| **Glätten** | Dellen und kleine Falten glätten |

- Danach malst du mit der linken Maustaste. **Strg+Z** nimmt einen Strich zurück.
- **Größe** und **Stärke** stellen den Pinsel ein. **X-Symmetrie** formt links und rechts gleichzeitig.
- **Pinsel ablegen** beendet das Formen.
- **Formänderungen verwerfen** setzt die Form auf den Stand beim ersten Laden zurück.

**Hüte und Extras** haben zusätzlich **Ausrichten (am Kopf)**:
- **Verschieben** in cm, **Drehen** in Grad, **Größe** in %.
- Gedreht und skaliert wird um die Schädelmitte. **Lage zurück** setzt die drei Werte auf null.

**3. Prüfen**
- **Haltung**: *Grund* (hier wird geformt), *Stand* (wie im Hafen), *Kampf* (Kampfhaltung mit gezogener Waffe).
- **Statur**: *Dünn / Normal / Breit* – oder fein über die Regler **Gewicht** und **Statur**, die genauso wirken wie im Editor des Spiels.
- **Haut-Durchstich zeigen** färbt das Teil:
  - **Rot**: Die Haut sticht durch. Dort weiter machen oder im Reiter „Haut“ (Körper-Ebenen) die Haut darunter ausblenden.
  - **Orange**: knapp (unter 2 mm) – meist in Ordnung, in der Kampfpose prüfen.
  - **Blau** (nur Kleidung): Der Stoff steht mehr als 3 cm ab.
- Die Prüfansicht rechnet auf Kopien. Deine Arbeit bleibt dabei unberührt. Zum Weiterformen auf *Grund* und *Normal* zurückschalten (das Studio
  tut das beim Wählen eines Pinsels von selbst).

**4. Sichern** (siehe Abschnitt 6)

---

## 4. Reiter „Haut“ – Körper-Ebenen (Haut unter Kleidung)

Unter Kleidung blendet das Spiel die Haut aus, damit sie nicht durchsticht. Hier stellst du ein, welche. Das gilt nur für Kleidung (Oberteile,
Hosen, Stiefel, Handschuhe); Frisuren, Hüte und Extras blenden im Spiel keine Haut aus.

1. **Spielansicht** an: Ausgeblendete Haut verschwindet wirklich, so wie im Spiel.
2. **Zonen**: Kopf, Hals, Schultern, Brust, Bauch, Rücken, Oberarm L/R, Unterarm L/R, Hand L/R, Becken/Unterwäsche, Oberschenkel L/R,
   Knie L/R, Wade L/R, Fuß L/R.
   - Das Symbol vor dem Namen zeigt den Zustand: geschlossenes Auge = ganz ausgeblendet, offenes = sichtbar, Punkt = teilweise.
   - Rechts daneben stehen die Knöpfe **ausblenden** und **zeigen**.
3. **Ring −1 / Ring +1** verkleinert bzw. vergrößert die ausgeblendete Fläche um einen Ring Hautpunkte. Das ist ideal für Säume.
4. **Haut-Pinsel**:
   - **Haut verstecken** malt rot (ausgeblendet), **Haut zeigen** malt blau (sichtbar).
   - Mit **X-Symmetrie** gilt jeder Strich für beide Seiten.
   - **Pinsel ablegen** beendet das Malen.
5. **Löcher suchen** findet ausgeblendete Haut, über der kein Stoff liegt. Dort sähe man durch die Figur. **Löcher wieder zeigen** behebt das
   mit einem Klick.
6. Über **Haltung** (Grund/Stand/Kampf) prüfst du die Maske auch in Bewegung.
7. **Handarbeit an der Maske verwerfen** geht zurück auf die automatische Abdeckung.

Gespeichert wird je Teil und Geschlecht. Beim Übernehmen rechnet das Studio die automatische Abdeckung frisch und setzt deine Handarbeit
(versteckt/gezeigt) darüber. Das kostet keine neuen Shader-Programme.

---

## 5. Reiter „Waffen“

**1. Waffe wählen**
- **Mann / Frau**, dann eine der 15 Waffen wählen und **Waffe laden**.
- Darunter stellst du die Ansicht um:

| Ansicht | Was du siehst |
| --- | --- |
| **Kampf** | Waffe in der Hand (Kampf- bzw. Wirkhaltung) |
| **Holster** | weggesteckt: Hüftscheide, Rücken bzw. Hüfte |
| **Ruhe** | freie Hände ohne Waffe |

**2. Größe**
- Der Regler gilt für die ganze Waffe (Klinge samt Scheide, Stablänge auf dem Rücken, Buch an der Hüfte).
- Die Prüfzeile darunter zeigt die Länge in der Hand und den Anteil der Körpergröße, jeweils mit Grenze:

| Waffenart | höchstens |
| --- | --- |
| kurzer Stab / Zepter | 50 % |
| großer Stab | 80 % |
| Großschwert | 85 % |
| Langschwert | 70 % |
| Säbel / Doppelklinge | 55 % |

  So bleiben kleine Stäbe kompakt, und nur echte große Stäbe wirken groß.
- **Größen aller Waffen** klappt eine Tabelle über alle 15 auf.

**3. Lage** – alles in cm und Grad, jede Gruppe hat einen ↺-Knopf zurück zum Spiel-Standard
- *Kampf*: Verschieben und Drehen in der rechten bzw. linken Hand.
- *Holster*: Lage auf dem Rücken bzw. an der Hüfte. Bei Säbel, Langschwert und Doppelklinge stellst du die **Hüftscheide** ein; die Klinge
  steckt darin und wandert mit. Bei der Doppelklinge gilt die linke Scheide gespiegelt.
- **Laterne**: Verschiebung der Hüft-Laterne zu dieser Waffe. Der orange Drahtkasten zeigt ihren Umriss.

**4. Finger** (in der Ansicht *Kampf*)
- **Griff schließen** beugt alle drei Fingerglieder zugleich.
- **Daumen**, **Finger spreizen** und **Handgelenk** (drei Achsen) stellst du einzeln ein.
- **Einzelne Fingerglieder** klappt Grundglied, Mittelglied und Endglied einzeln auf. Das sind die Fingerknochen der Spielhand.
- Bei Waffen in beiden Händen wählst du oben die Hand. **Auf die andere Hand übertragen** spiegelt den Griff hinüber.
- **Freie Hand** ist der Griff der leeren Hand bei allen Waffen und in Ruhe. Er gilt im Spiel für alle Waffen gemeinsam.

**5. Prüfen** – **Durchdringung prüfen** meldet, ob Waffe, Scheide oder Laterne im Körper stecken oder sich berühren. In der Faust ist
Berührung normal.

**6. Sichern**
- **Entwurf sichern**: nur für dich, das Spiel bleibt unverändert.
- **Ins Spiel übernehmen**: schreibt die Werte in `src/data/heroHandTuned.ts`, markiert die Waffe als von Hand angepasst und lässt den
  Vertrags-Test laufen. Schlägt der Test fehl, kommt die alte Datei automatisch zurück.
- **Auf Original zurücksetzen**: Waffe zurück auf den Spiel-Standard.
- **Freie Hand: Standard im Spiel**: entfernt deinen Griff der freien Hand.

Gespeichert werden nur Werte, die vom Spiel-Standard abweichen.

---

## 6. Sichern bei Kleidung, Frisuren, Hüten (Reiter 1 und 2)

| Knopf | Was passiert |
| --- | --- |
| **Entwurf sichern** | Form, Lage und Maske landen in `arbeit/`; die letzten 10 Fassungen bleiben erhalten. Das Spiel bleibt unverändert. |
| **Probelauf (Sandkasten)** | Der komplette Weg ins Spiel, nur in `stage/`. Ideal zum Testen. |
| **Ins Spiel übernehmen** | Der komplette Weg, danach Kopie ins Spiel und Eintrag in die Handarbeits-Liste. Vorher kommt eine Rückfrage. |
| **Auf Original zurücksetzen** | Siehe Abschnitt 2. |

Probelauf und Übernehmen laufen in einer eigenen Blender-Instanz im Hintergrund. Oben im Panel stehen Fortschritt, Prüfliste und der Knopf
**Abbrechen**. **Protokoll öffnen** zeigt jede Zeile im Text-Editor. Die Schritte:

1. **Frische Gewichte vom Zielkörper und alle 18 Körper-Morphs** (Gewicht, Dünn, Muskeln, Taille, Brust, Hüfte, Gesicht …). Es ist derselbe
   Weg wie bei den automatischen Läufen.
2. **Kleidung:** Haut-Abdeckung frisch gerechnet, plus deine Handarbeit aus Reiter 2. Stiefel decken den Fuß ganz ab. Fehlte im Original das
   Futter unter Rissen, wird es neu gelegt.
3. **Frisuren:** zusätzlich die **Fassung unter Hüten** (`…_hat_<g>.glb`), automatisch an die Hutkronen angepasst.
4. **Hüte:** ohne Haut-Abdeckung. Nach großen Änderungen an Stroh- oder Dreispitz die Frisuren mit Hut ansehen.
5. **Draco-Verdichtung** wie im Spiel.
6. **Prüfung**:
   - Draco
   - 18 Morphs in Spiel-Reihenfolge
   - Haut an mindestens 24 Knochen
   - ein Netz
   - **gleiche Shader-Signatur wie vorher**, also 0 neue Programme

   Schlägt ein Punkt fehl, bricht der Lauf ab und das Spiel bleibt unverändert.
7. Erst dann kommt die Kopie ins Spiel, dazu der Eintrag in die Handarbeits-Liste.

Danach das Spiel neu bauen bzw. die Seite neu laden. Der Charakter-Editor zeigt das Teil sofort.

---

## 7. Gut zu wissen

- **Die automatischen Läufe** (`wear495`, `weaponraw`, `fix495`) überspringen alles in der Handarbeits-Liste. Soll ein Teil wieder automatisch
  gebaut werden: **Auf Original zurücksetzen**.
- **Neustart von Blender**: Das Studio merkt sich die Arbeitsdaten nicht in der .blend-Datei. Nach einem Neustart einfach **Teil laden** bzw.
  **Waffe laden** drücken; dein gesicherter Entwurf ist sofort wieder da.
- **Langsam?** Beim allerersten Laden eines Körpers rechnet das Studio einmal Zonen und Hülle (gut 10 s) und legt sie in `qa_tmp/fit_studio/cache/` ab.
  Danach geht es schnell.
- **Nichts davon gehört ins Git:** `qa_tmp/` und `backup/` bleiben lokal.
