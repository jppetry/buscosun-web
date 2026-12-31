# Brandradar: Seiten „Brände“ und „Ebenen“ (Jans Auftrag 31.12.2026)

Auftrag: die Seite „Brände“ und die Seite „Ebenen“ sichtbar schöner machen. Die Karte und der Charakter des Brandradars bleiben, alle Funktionen bleiben.

## Diagnose

- Die Brandkarten waren reine Textkacheln: sechs Kennzahlen je Brand, kein Bild, Zeit und Stärke nur als Zahl.
- Die Ebenen waren eine Liste aus Icon, Name und Schalter. Was eine Ebene zeigt, sah man erst nach dem Einschalten auf der Karte.
- Die Zahl im Kopf („Brände · 80.007“) zählte Anlagen mit, die seit dem 13.11. nicht mehr in der Liste stehen.
- Die Ebene „Schutzgebiete“ war leer, ohne dass die Seite es sagte (siehe „Befund EEA“).

## Umsetzung

**Brände** (`src/fire/list/`, `FireHistoryPanel.tsx`, `FireFootprintPanel.tsx`, `FireAnomalyPanel.tsx`)

- Jede Karte trägt ein Luftbild des Ortes (dieselbe Grundkarte wie die Seite, Kacheln laden erst beim Hinscrollen) mit dem echten Umriss, sonst mit einem Kreis gleicher Fläche. Durchgezogen = kartiert, gestrichelt = geschätzt. Dazu ein Maßstab. Fällt das Luftbild aus, bleibt der Umriss auf Grün stehen.
- Stärke als fünfstufiger Balken in den Farben der Karte, Zeitraum als Strich auf der Saisonachse, im Live-Fenster die Überflüge als Säulen, bei Anlagen die Tage mit Signal je Jahr.
- Monatsregler mit Säulen (Brände je Monat). Antippen = nur dieser Monat, nochmals antippen = alle. Der Regler steht jetzt auch auf der Handy-Seite „Brände“, nicht nur in den Einstellungen.
- Die Zahl im Kopf zählt nur noch Brände. Säule, Liste und Kopf nennen dieselbe Zahl.
- Tablet: zwei Karten nebeneinander.

**Ebenen** (`src/fire/layerTiles.ts`, `layerTiles.css`, `FirePage.tsx`)

- Je Ebene eine Bildkachel mit einer Frage („Wie trocken ist die Luft?“) und dem Schalter auf dem Bild. Eingeschaltet wird die Kachel breit und zeigt Auswahl, Legende und Stand.
- Zwei Gruppen: „Gefahr und Trockenheit“, „Wald und Fläche“.
- Handy: feste Leiste unten mit „Alle aus“ und „… auf der Karte ansehen“.
- Das alte CSS der Layer-Zeilen ist entfernt (102 Regeln, 11,7 KB roh).

## Die Kachelbilder (`public/fire/ebenen/`)

Beispiele vom 8. August 2026, auf jeder Kachel als „Beispiel“ beschriftet, bis die Ebene an ist; der Fuß nennt Datum und Quellen.

| Bild | Quelle |
|---|---|
| `gefahr.webp` | GWIS/EFFIS WMS `ecmwf.fwi`, 08.08.2026 (CC BY 4.0) |
| `feuerwetter.webp` | DWD ICON-EU, relative Feuchte 08.08. 14 UTC, über Open-Meteo |
| `boden.webp` | ERA5-Land, Bodenfeuchte 0–7 cm als Index, über Open-Meteo |
| `brandflaechen.webp` | EFFIS, kartierte Brandflächen der Saison, Norden Portugals und Galicien |
| `brennmaterial.webp` | EFFIS Fuel Map |
| `schutzgebiete.webp` | OpenStreetMap, Bayerischer Wald und Šumava (ODbL) |

## Befund EEA

Die Kartendienste der Europäischen Umweltagentur (`bio.discomap.eea.europa.eu`, `image.discomap.eea.europa.eu`) antworteten am 31.12.2026 auf jede Anfrage mit 403, auch außerhalb der Seite. Damit ist die Ebene „Schutzgebiete“ (Natura 2000, CORINE) auf der Live-Seite leer. Neu: Kartenfehler der Ebenen „Schutzgebiete“ und „Brennmaterial“ werden gemeldet; die Kachel sagt „keine Daten“ und erklärt, dass das nicht „keine Schutzgebiete“ heißt. Sobald der Dienst wieder antwortet, verschwindet der Hinweis von selbst. Eine Ersatzquelle ist nicht Teil dieses Auftrags (V-LE-1).

## Prüfung

- `verify:fire-lists` 19/19 (neu); alle 18 Brand-Prüfungen mit demselben Ergebnis wie vor dem Umbau.
- Typecheck, Build, SEO und Routing grün. Budget: totalJs 2443,8 → 2448,4 KB, Grenze 2447 → 2452; eagerJs und eagerCss unverändert.
- Angesehen bei 320, 390, 820 (Touch), 1024 und 1440 px: nichts läuft über den Rand, keine Seitenfehler.

## Offen

- V-LE-1: Ersatzquelle für Natura 2000/CORINE, falls die EEA-Dienste gesperrt bleiben (Jan).
- V-LE-2: Blick auf echtem Handy (§162).
