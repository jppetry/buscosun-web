# Phase GD — Gletscher-Dossier neu: übersichtlich, mit 3D-Karte und früheren Rändern

Stand 2026-12-29. Auftrag Jan: „sehr viele Informationen … übersichtlich, simplifiziert, für den Nutzer optimiert“; Entwurf 3 freigegeben
(„Finde ich richtig gut. Kannst du das so umsetzen?“), „Arbeite direkt in Main. Passe auch Desktop und Tablet Ansicht an“.

## 1. Diagnose (gelesen am Stand `9b84847a`)

| Befund | Beleg |
|---|---|
| Das Dossier steht am Rechner zwischen Dock (250) und Liste (400): bei 1440 px bleiben rund 730 px, Kacheltexte werden abgeschnitten | `GlacierPage.tsx`, Prüfung B1 „Karte 728“ |
| Drei Ebenen mit je 5–9 Karten, jede Zahl gleich groß; die Kernaussage muss man sich zusammensuchen | `GlacierBrief.tsx`, `LEVELS` |
| Frühere Umrisse liegen für alle Regionen vor (CH 1850/1931/1973/2010/2016, AT 2015), gezeigt wird immer nur einer | `report.json`, `SheetData.epochs` |
| Schneehöhe und Neuschnee in cm werden je Lauf für 2 084 Gletscher gerechnet (`snowpack/<lauf>.json`), aber auf keiner Seite gezeigt; 1 127 Zeilen ohne Spanne (Antrieb vom Nachbarn) | Lauf 2026122817 |
| Umrisse 1850/1931/1973 fassen teils mehrere heutige Gletscher zusammen (`properties.ids`) — Flächen nicht direkt vergleichbar | `outline/ch-mitte-west-e1850.json` |

## 2. Entscheidungen

- **E-GD-1** Neues Dossier `GlacierDossier.tsx` als Vorgabe für die Bühne „Dossier“ und für `/gletscher/<slug>`. Das bisherige (`GlacierBrief.tsx`) bleibt
  unverändert im Code und ist mit `?gldos=0` da (benannter Rückweg, Flag-Regel 2).
- **E-GD-2** Funktionserhalt: oben steht die Kurzfassung, darunter in Aufklappern die bisherigen Bausteine unverändert (Wetterkarte, Schneeleiter, Stationen,
  Schmelzindex, Saison, Tour, Langzeit mit CSV/PNG, Quellen).
- **E-GD-3** Keine neue Bibliothek, kein eigener Shader: die vorhandene MapLibre-Karte (`GlacierSheetMap`) bekommt nur zusätzliche, wahlfreie Eigenschaften.
- **E-GD-4** Schneehöhe und Neuschnee in cm aus dem Schneemodell, immer mit „berechnet, noch nicht nachgemessen“ und neben der gemessenen Station
  (Jan 29.12. mit dem Entwurf freigegeben; löst für diese Ansicht E-GV-2 „mm Wasserwert“ ab, die mm-Werte bleiben in „Alle Werte“).
- **E-GD-5** „Verlorene Fläche“ = früherer Umriss minus ALLES heutige Eis der Region, nicht nur der eigene Umriss; zusammengefasste Umrisse tragen einen Stern.
- **E-GD-6** Am Rechner nutzt das Dossier die volle Breite; Filter und Liste kommen über „Gletscher wechseln“ als Seitenblatt.
- **E-GD-7** Kein neuer Kachel-Host (swisstopo, basemap.at): Esri zeigt die Alpen scharf genug, neue Hosts bräuchten einen neuen Eintrag im Datenschutz.

## 3. Offen

- **V-GD-1** Modell 142 cm an der Aletschzunge (1 725 m) gegen 76 cm gemessen an der Station Flesch (2 500 m), 28.12.: vor dem Livegang klären (GM).
- **V-GD-2** Zwischen den drei Modellhöhen verteilt die Karte die Schneehöhe linear nach der Höhe — eine Darstellung, keine Messung.
- **V-GD-3** `v=2d` ist der Vorgabewert der Adresse und wird weggelassen; das neue Dossier öffnet ohne Angabe in 3D. Ein geteilter 2D-Link öffnet deshalb in 3D.
- **V-GD-4** „Nächte über 0 °C an der Zunge“ und die Nullgradgrenze des Schmelzlaufs rechnen mit festem Gefälle ab der Gletschermitte und widersprechen dem
  Wetterlauf bei 68 von 2 084 Gletschern (Aletsch: 9 warme Nächte, obwohl alle Tagestiefstwerte unter 0 °C liegen). Die neue Karte „Friert es an der Zunge?“,
  das Profil und die Tauwetter-Farbe nehmen den Wetterlauf; der alte Wert steht weiter in „Alle Werte“ und im Aufklapper „Schmelzindex im Detail“.
  **Behoben 29.12.** im Producer: `audit/gletscher-schmelzlauf-temperatur.md`.
- **V-GD-5** Das 10-m-Satellitenbild (bisheriger Baustein) zeigt Winterschnee überbelichtet weiß. Bestand schon vorher, nicht angefasst.

## 4. Umsetzung (29.12.2026)

- Neu: `GlacierDossier.tsx`, `GlacierDossierPanels.tsx`, `glacierDossierView.ts`, `glacierDossier.css`, `scripts/verify-glacier-dossier-neu.mjs`.
- Geändert: `GlacierPage.tsx` (Bühne, Seitenblatt mit der Liste), `GlacierSheetMap.tsx` (nur über die wahlfreie Eigenschaft `extra`), `glacierClient.ts`
  (`loadSnowpack`), `glacierFlag.ts`, kleine Ergänzungen in `glacierGeo.ts`, `glacierSheetData.ts`, `GlacierBrief.tsx`, `GlacierCharts.tsx`.
- **Schräge Kamera.** Bild für Bild nachgeführt, bis der Gletscher den freien Platz füllt. Drei Fallen: (1) MapLibre hält die Bildmitte am Boden; an Hängen,
  die steiler sind als der Blick, kehrt das jede Korrektur um, darum ist die Höhe der Bildmitte eingefroren. (2) `setZoom` fragt den Boden mit gebrochener
  Zoomstufe ab, erhält 0 und lässt die Mitte auf Meereshöhe fallen, darum `easeTo` mit `freezeElevation`. (3) `setTerrain` ein zweites Mal beginnt mit leerem
  Gelände. Bei Hängen über rund 20° blickt die Kamera von der Talseite, sonst läge ein Gletscher in der Nordwand hinter dem Grat. Betrifft viele: 1 160 von
  2 094 Gletschern sind kleiner als 0,1 km².

## 5. Prüfung

- `typecheck` grün. `verify:glacier-dossier-neu` 35/35 (neu, mit Gegenproben), `contract` 64/64, `sheet` 45/45, `hugonnet` 41/41, `dossier-heute` 21/21,
  `stations` 77/77, `snowpack` 76/76.
- `snow-view` 24/25 (E1) und `weather` 40/41 (G10): dieselben zwei Fehlschläge wie vor der Phase.
- `verify:glacier-ui`: prüft jetzt mit `gldos=0` die bisherige Ansicht und erkennt die Datenadresse `cdn.buscosun-data.com` (vorher liefen seine festen Testdaten seit
  dem Umzug auf R2 ins Leere). Ergebnis 31/62, bei Commit `HEAD` und in diesem Stand Prüfung für Prüfung gleich. Die Fehlschläge betreffen fast nur
  Lageseite und Startseite, deren Aufbau sich seit der letzten Pflege des Prüfers (21.11.) geändert hat: **V-GD-6**, Prüfer nachziehen.
- Im Browser angesehen (Chromium, nachgestellt) bei 390, 820, 1024, 1280 und 1440 px: keine Konsolenfehler, kein seitlicher Überlauf; große Ansicht, Zunge,
  Vergleich, Stationen, Schneehöhe, Tauwetter, Zoom, Drehen, Ziehen, Zurücksetzen, Seitenliste mit Suche, alle acht Aufklapper. Gletscher: Aletsch,
  Hintereisferner, Hintereiswände, Höllentalferner, Nördlicher Schneeferner, Abreder Kees, namenlos 9065, Eiger SE. Echte Geräte ungeprüft.

## 6. Startbild als Standbild (29.12.2026, Auftrag Jan)

**Diagnose.** Handy, Bifertengletscher, live: nach 2 s ein dunkles Feld, nach rund 3 s das Bild von oben, dann kippte und glitt die Kamera, fertig nach rund 6 s.
Auf dem Bild lagen acht Knöpfe, und seitliches Wischen drehte die Ansicht, statt die Seite zu rollen.

**E-GD-8** Im Startbild bewegt nichts die Kamera. Zoom, Drehen, Zurücksetzen und Höhe ablesen gibt es nur in der großen Ansicht; Antippen des Bilds oder der Knopf öffnet sie.
„Gletscher wechseln“, „Folgen“, „Eigene Seite“ und „Zur Karte“ stehen am Seitenende (Funktionserhalt).

- **Sofort ein Bild:** Luftbild von oben mit dem heutigen Umriss, einfache `<img>`-Kacheln vom vorhandenen Anbieter Esri (`stillTiles`), kein neuer Host.
- **Bester Blick je Gletscher:** `glacierViews.json` (2 094 Einträge) aus `scripts/glacier/py/hero_views.py`: Richtung und Neigung mit freier Sicht über das echte Gelände
  und möglichst gefülltem Bild. Frei sichtbarer Anteil der Fläche: Median 100 %, schlechtester Gletscher 82 %. Bei neuem Umriss-Stand neu rechnen (`MANUELLE-SCHRITTE.md` §149).
- **Kein Kameraflug:** Die Karte beginnt am Zielort, wird vor dem Zeigen ausgerichtet und blendet dann ein. Den Stil der Grundkarte lädt sie erst mit „Karte“.
- Rückfall: fehlt die Blick-Datei, zählt wie bisher die Hangrichtung; steht die 3D-Karte nach 9 s nicht, wird sie trotzdem gezeigt.
- Stationen eingeschaltet: Der Ausschnitt lässt oben Platz für das Schild (vorher abgeschnitten).

| Bifertengletscher, Build unter der echten Adresse, eigener Browser | Bild da | 3D fertig |
|---|---|---|
| vorher, Handy 390 px | rund 3 s | rund 6 s |
| Handy 390 px | 0,9 s | 4,5 s |
| Tablet 820 px | 0,9 s | 4,5 s |
| Rechner 1440 px | 1,1 s | 4,3 s |

Je eine Messung am Rechner, kein echtes Handy, kein Mobilfunk.

**Prüfung.** `typecheck` und Build grün, `verify:glacier-dossier-neu` 46/46 (neu H1–H5 mit Gegenprobe), `sheet` 45/45, `stations` 77/77, `dossier-heute` 21/21, `contract` 64/64,
`static` 7/7, `snowpack` 85/85, `sat` 28/28; `weather` 40/41 (G10) und `snow-view` 24/25 (E1) wie vorher. `totalJs` 2150,9 KB bei Grenze 2151: Die nächste Änderung braucht Platz.
Bedienung im Browser geprüft (390 und 1440 px): Wischen rollt die Seite, Ziehen dreht nicht, Antippen öffnet, alle Schalter der großen Ansicht, Schließen, eingebettete Seite, `?gldos=0`.

## 7. Grafikspeicher nach dem Schließen (29.12.2026, Meldung Jan: „lädt in Chrome ständig neu“)

**Diagnose.** Keine Seite lädt sich selbst neu (12 Seiten in WebKit, 11 in Chromium, je ein Aufruf). MapLibre 5.24 gibt in `remove()` das 3D-Gelände nicht frei
(bis zu 30 Puffer mit 1024 × 1024). Das neue Dossier startet in 3D, jeder geöffnete Gletscher ließ so mehrere hundert MB liegen. Ein iPhone beendet so schwere Seiten.

**Änderung.** `GlacierMap.tsx` und `GlacierSheetMap.tsx` nehmen das Gelände vor `remove()` heraus (`setTerrain(null)`). Aussehen und Bedienung unverändert.

| Grafikspeicher, WebKit am Rechner, iPhone-Maße | Anfang | nach 4 Gletschern |
|---|---|---|
| vorher | 424 MB | 2 569 MB |
| nachher | 422 MB | 712 MB |

Schnelles Öffnen und Schließen: keine Seitenfehler. **Offen:** Bestätigung auf Jans iPhone; ein einzelner Gletscher braucht weiter 300 bis 500 MB zusätzlich.
Andere Seiten mit 3D-Gelände (Zellen-Türme, 3D-Route, Thermik, 3D-Ansicht) sind nicht gemessen.
