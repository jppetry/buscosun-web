# Brand-Dossier: Reiter „Lage“ und „Forst“ (Phase LF)

Stand 31.12.2026. Auftrag Jan: Dossiers für Feuerwehr und Forst ausbauen, Karte, Liste, Ebenen und die Reiter Brand, Satellit, Wetter bleiben. Vorlage freigegeben: „Vielleicht eine andere Bezeichnung für Feuerwehr ansonsten kannst du es umsetzen“. Der Reiter heißt deshalb **„Lage“**.

## 1. Was die Reiter zeigen

| Reiter | Inhalt | Quelle |
| --- | --- | --- |
| 4 Lage | Gelände als drehbarer Block mit Satellitenbild, Wärmesignalen, Wind und der Seite, auf die er drückt; Zeitband 0 Uhr bis 6 Uhr des Folgetags, je Brandtag | Höhen: Geländekacheln der App; Bild: Sentinel-2; Wind: Open-Meteo (ICON, sonst ERA5) |
| | Der Tag in Zahlen, Orte im Wind bis 5 km, Wasser und Zugang bis 8 km | OpenFreeMap-Kacheln; `fire/osm/v1/` |
| 5 Forst | Schwere in fünf Stufen mit Hektar, Vorher und Nachher | Sentinel-2, dNBR, US-Stufen 0,10 / 0,27 / 0,44 / 0,66 |
| | Betroffener Wald, Hang, Höhe, Schutzgebiet | EFFIS, Geländemodell; ohne Kartierung ESA WorldCover |
| | Waldboden: Streu, Humus, Boden je Tag, „Regen ausprobieren“ | FFMC, DMC, DC aus `fwi.ts`, Wetter ERA5 mit 115 Tagen Vorlauf |

Grenzen, die im Dossier stehen: Front ist eine Richtung, keine Vorhersage der Ausbreitung und keine Einsatzmeldung. Die Schwere ist nicht vor Ort geprüft. Der Waldboden ist gerechnet, nicht gemessen. OSM ist nicht vollständig; „nichts eingetragen“ heißt nicht „nichts da“.

## 2. Aufbau

- `src/fire/lage/`: `lageGeo` (Rahmen, Umriss), `lageWeather`, `ground` (Höhen, Orte, Gewässer, Wege), `osmPoints` + `osmFormat`, `scene` (WebGL), `lageView` (Sätze, Listen), `LageTab`, `parts`, `target` (Live-Eintrag oder Archiv-Ereignis → gemeinsame Eingabe).
- `src/fire/forst/`: `severity`, `soil`, `soilScene`, `ForstTab`. `src/fire/detail/cogWindow.ts` liest ein Fenster einer Sentinel-2-Datei auf ein eigenes Raster.
- Ein Lazy-Chunk (`LageForstTabs`), geladen erst beim Antippen eines der beiden Reiter. Keine neue Abhängigkeit.
- **Wasser und Zugang:** wöchentlicher Lauf `fire-osm` in buscosun-pipeline (Geofabrik-Auszüge DE, AT, CH, LI). Erster Lauf 31.12. mit 1 031 166 Hydranten, 26 005 Löschteichen, Behältern und Saugstellen, 48 923 Rettungspunkten, 34 564 Feuerwachen; 1 105 Dateien, 14,3 MB, rund 1 106 Schreibvorgänge je Woche. In anderen Ländern sagt das Dossier, dass diese Angaben fehlen, und zeigt nur das nächste größere Gewässer. Schalter: Repo-Variable `FIRE_OSM`.

### Entscheidungen

- **Nachher-Bild rund 25 Tage nach dem Brand**, soweit klar: Bäume sterben noch Wochen später ab. Direkt nach dem Brand zählt, was es gibt.
- **Wolken werden im Bild selbst beurteilt.** Die Wolkenangabe einer Szene gilt für 110 × 110 km; in Zerbst (24.07.) war das Bild mit der besten Angabe über dem Brand weiß.
- **Kleiner Brand, kleiner Block** (ab 4,6 km), großer Brand bis 75 km. Umrisse werden zeilenweise gefüllt; Punkt für Punkt stand der Browser bei 42 458 ha (Ávila) still.
- Ohne Kartierung zählt nur, was sich im Umriss der Wärmesignale deutlich verändert hat, ohne Äcker, Siedlung, Wasser.
- Schlägt der Abruf des kartierten Umrisses fehl, steht das da; der gemeinsame Abruf verschluckt Fehler, ein leeres Ergebnis gilt deshalb als Ausfall.

## 3. Korrektur im Reiter „Satellit“: Offset doppelt abgezogen

Der STAC-Katalog nennt seit Baseline 04.00 einen Offset von −0,1. Die Dateien des Archivs haben ihn bereits abgezogen (`earthsearch:boa_offset_applied: true`). Gemessen an 20 Szenen von 2021 bis 2026, Baselines 03.01 bis 05.12: dunkle B12-Pixel liegen überall gleich tief, weit unter 1 000. Skript: `brand-dossier-lage-forst/offset-check.mjs`.

Folge bisher: dunkler Wald fiel unter 0, die Schwere wurde zu hoch. Hürtgenwald: 152 ha „sehr schwer“ statt 72 ha; Narbenpixel dNBR 0,600 statt 0,484. `bandsOf` liefert jetzt immer Offset 0; der alte Goldwert bleibt im Verifier als Formelprobe.

## 4. Prüfung

- `verify:fire-lage` 47/47. `verify:fire-detail` 481/491; dieselben 10 Abweichungen gab es vorher schon (480/490).
- Hürtgenwald (339 ha, 14.08.): 73 / 125 / 64 / 28 / 21 ha, 27 ha unter Wolken, Bilder 25.07. und 15.09.
- Im Browser: Hürtgenwald, Gratwein (AT, 41 ha), Skyros (GR), Zerbst (2 Signale, Acker), Ávila (42 458 ha), Arouca (PT, 25.12., aktuell), Duisburg (aktuell); Breiten 320, 390, 820, 1024, 1280, 1440. Kein waagerechtes Überlaufen.
- Nicht geprüft: echtes Telefon, Safari.

## 5. Offen

- **V-LF-1:** Hydranten, Löschteiche und Rettungspunkte für weitere Länder (Kosten je Land etwa wie Österreich).
- **V-LF-2:** Schwere mit Forstleuten vor Ort vergleichen; die US-Stufen sind für mitteleuropäischen Wald nicht geeicht.
- **V-LF-3:** Stau auf dem Weg zum Brand und Zufahrten für schwere Fahrzeuge sind nicht enthalten.
