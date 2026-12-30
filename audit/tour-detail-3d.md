# TD — Tour in 3D und „Die Tour im Detail“

Stand 2026-12-30. Auftrag Jan: 3D-Ansicht und ausführliche Ansicht auf das Niveau des neuen Tourenplaners heben, informativ und übersichtlich. Vorlage freigegeben („Ja bitte“), Umsetzung direkt in `main`.

## 1. Was sich ändert

| Vorher | Jetzt |
|---|---|
| Eigene Seite „3D-Karte“ mit technischer Leiste | „3D“ ist das dritte Bild der Bühne neben „Tour“ und „Karte“, mit derselben Uhr, Zeitleiste und denselben Werten |
| „Ausführliche Ansicht“ mit vielen Karten | „Die Tour im Detail“: ein Bild der Tour über der Uhrzeit, darunter Ablauf, Grenzen, Wind, Startzeit, alle 22 Werte, Mitnehmen |

`/tourenplanung/3d` öffnet weiter genau diese Ansicht. Die früheren Fassungen bleiben hinter `?tourv=2` und `?tourv=1`.

## 2. 3D (`src/route/route3d/TourStage3D.tsx`, `stageFx.ts`)

- Echtes Gelände, 1,5-fach überzeichnet (steht so in der Ansicht), Strecke nach Gesamt, Wind, Gefühlt oder Regen gefärbt.
- Schneezone als Höhenband über der Schneefallgrenze der gezeigten Uhrzeit, nur solange Niederschlag fällt. Abends wird das Bild dunkel.
- „Überblick“ und „Mitgehen“ (am Rad „Mitfahren“), Vollbild, Schalter für Schneefall, Windlinien und Wolken.
- „Mehr Ebenen“ behält alle bisherigen: Wind bis 300 m Höhe, Böen statt Wind, Temperaturschichten, Wolkenstockwerke, Windströmung, amtliche Warnzone.
- **Kein Shader neu oder geändert:** nur eingebaute MapLibre-Ebenen, die vorhandene `CurtainLayer` und eine 2D-Zeichenfläche darüber. Vor `map.remove()` wird das Gelände abgeschaltet (Speicherleck in MapLibre 5.24, siehe Gletscherkarten).

## 3. Die Tour im Detail (`src/route/TourDetail.tsx`, `tourDetailModel.ts`)

- Bahnen über einer Zeitachse: Weg, Temperatur, Wind mit eigener Grenze, Regen und Schnee, Wolken, am E-Bike der Akku. Ziehen stellt die Uhr der ganzen Seite.
- Ablauf mit höchstens 14 Punkten, eigene Grenzen (alle fünf bisherigen), Windrose zur Laufrichtung, Startzeiten nach Regen **und** Tageslicht.
- Alle 22 Werte mit Verlauf, Spanne und Verlässlichkeit. Fehlendes heißt „keine Daten“.
- Mitnehmen: Kalenderdatei, GPX, Teilen, Bild, Text, Drucken.

## 4. Befunde

- **V-TD-1** „Als Event“, „Speichern“ und „Tagesablauf“ der früheren Ansicht hatten keine Funktion. An ihre Stelle treten Kalenderdatei, GPX und der Ablauf.
- **V-TD-2** MapLibre 5.24 nimmt bei `jumpTo` ohne `elevation` die Geländehöhe 0, wenn der Zoom keine ganze Zahl ist. Marker und Kamera verrutschten dadurch um rund 110 Pixel. Behoben: Höhe wird mitgegeben, Marker werden gesetzt, sobald das Gelände vollständig ist.
- **V-TD-3** `imageExport.ts` übernahm `paint-order` nicht, helle Beschriftungen waren im gespeicherten Bild unlesbar. Behoben.
- **V-TD-4** Zwei Prüfungen (`verify:route-3d`, `verify:tour-live`) fragten den früheren Aufbau ab und sind angepasst.

## 5. Belege

Siehe Statuszeile in `CLAUDE.md`. `verify:tour-detail` 42/42, `verify:tour-live` 96/96, `verify:tour-result` 68/68, `verify:routing` 281/281, `verify:route-3d` 581/589 (dieselben acht bekannten Fehler wie vorher).
Im Browser mit echten Wetterdaten geprüft: 390, 820, 1280 und 1440 Pixel, zwei Bergtouren, E-Bike, Vollbild, Zurück-Taste, reduzierte Bewegung, Druckansicht, alle Ausgaben außer dem Teilen-Dialog, frühere Ansichten. Keine Skriptfehler.
**Nicht geprüft:** echtes Telefon, Safari.

## 6. Rückweg

Je Besucher `?tourv=2`, für alle `TOUR_LIVE` in `src/route/tourResultFlag.ts` auf `false`.
