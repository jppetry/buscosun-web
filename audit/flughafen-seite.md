# Flughafenwetter: die Seite (`/flughafenwetter`)

Stand 02.01.2027. Auftrag Jan: „baue das Feature mit Feature Karte auf Startseite“. Datenstrang: `audit/flughafen-daten.md`.

## 1. Aufbau

| Adresse | Inhalt |
|---|---|
| `/flughafenwetter` (`?k=radar`, `wind`, `wolken`) | Karte mit 41 Flughäfen, Farbe = Lage (ruhig, spürbar, rau), dazu „Gerade auffällig“ |
| `/flughafenwetter/flughaefen` | Liste, rauestes Wetter zuerst, mit Suche und Land |
| `/flughafenwetter/landungen` (`?art=starts`) | letzte Landungen und Starts mit dem gemessenen Wind |
| `/flughafenwetter/<iata>` (`?b=bahnen`, `radar`, `himmel`, `ausblick`, `fluege`) | Dossier in sechs Teilen |

Unbekannte Kürzel zeigen die 404-Seite. `/flughafen` und `/flugwetter` leiten um. Auf der Startseite steht die Kachel „Flughafenwetter“ im Format von Waldbrand und Gletscher (Jan 02.01.2027): auf dem Desktop als vierte Kachel im Kopf, auf Tablet und Telefon neben Seewetter. Damit keine Lücke entsteht, geht auf dem Tablet die Tourenplanung über die ganze Breite, und auf dem Telefon schließt die Historie in voller Breite ab.

## 2. Dateien (`src/airport/`)

`apWeather.ts` Rechnung und Stufen · `apReport.ts` METAR und TAF · `apModel.ts` ein Flughafen aus allen Quellen · `apRain.ts` Radar · `apData.ts` Laden · `apMap.ts` Karte und Bahnbild (Canvas 2D, kein MapLibre, kein WebGL) · `apDraw.tsx` Zeichnungen · `ApDossier.tsx`, `ApLists.tsx`, `ApPage.tsx` · `apUrl.ts` Adressen · `ap.css`.

## 3. Woher die Werte kommen

- Wind, Temperatur, Feuchte: Messstation höchstens 8 km entfernt und 150 m höher oder tiefer (`obs/v1`), sonst METAR.
- Sicht, Wolken, Druck, Wettererscheinung: METAR, ersatzweise Sensoren des DWD (`airport/v1`).
- Radar `radar/img/v1/dach`, Vorhersage buscosun Fusion, Höhenwerte `atmo/v1`, Ballon, amtliche Warnungen im Wortlaut: dieselben Quellen wie auf den anderen Seiten.
- „Boden“ in der Höhenwind-Tabelle ist jetzt die Messung und später buscosun Fusion. Der unterste Wert des Höhenmodells ist dort zu schwach (Frankfurt 9 statt 24 km/h).
- Stufen, Bahnzustand und Enteisung sind aus dem Wetter gerechnet und als solche benannt. Keine amtlichen Grenzen, nicht für die Flugvorbereitung.

## 4. Geprüft (02.01.2027)

`verify:airport` 92/92 (35 davon für die Seite), `verify:share` 531/531, `verify:routing` 286/286 (mit Bau), `verify:seo` grün. Budget: `totalJs` 2 555,1 KB, Grenze auf 2 558 angehoben (nachgeladener Teil); der Start der Seite bleibt bei 116,6 KB. Im Browser mit echten Daten bei 390, 820 und 1440 px: alle Ansichten, sechs Teile, alle 41 Flughäfen einzeln geöffnet.

## 5. Offen

- Echtes Telefon, vor allem iPhone/Safari (V-FS-1).
- Seiten je Flughafen sind noch keine eigenen Suchseiten; der Canonical jedes Flughafens zeigt auf die Übersicht, damit keine doppelten Seiten entstehen (V-FS-2).
- Rostock: keine Station mit vollständiger 24-Stunden-Regenmenge in der Nähe, dort steht „keine Daten“.

Rückweg: den Commit zurücknehmen. Der Datenstrang läuft unabhängig davon.
