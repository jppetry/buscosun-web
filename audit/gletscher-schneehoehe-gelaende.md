# Schneehöhe im Gelände: zweite Rechnung ohne Niederschlagsfaktor

Stand 2026-12-29. Auftrag Jan: „Ja mache das, dann zeige mir die Werte für Beispielgletscher“. Schließt V-GD-1.

## 1. Diagnose

| Befund | Beleg |
|---|---|
| Die Schneedecke rechnet mit einem Faktor auf den Niederschlag (CH 1,79, AT 2,33, DE 1,85). Er ist an Winterbilanzen auf dem Eis geeicht und steht für Wind und Lawinen | `snow-calibration.json`, GM-3 |
| Neben dem Dossier steht eine Station im Gelände: gleiche Höhe, doppelt so viel Schnee im Modell | 39 Stationen innerhalb der Gletscherhöhen, 29.12. 05 UTC: Modell 176, gemessen 82 cm (Median) |
| Zwei Stationen liegen innerhalb eines Gletscherumrisses: Rettenbachferner (2 970 m), Daunferner (3 120 m, `gl_at_schaufel-ferner`). Beide im Skigebiet; ob sie auf Eis stehen, ist nicht belegt | `stn/map`, Abstand 0 |

## 2. Regel

- **E-SG-1** Eine zweite, eigene Rechnung ohne Faktor (`rules.precip.rule: 'open'`, Faktor 1): `snowpack/open/<lauf>.json`, `snowpack/open/state.json`. Gleicher Antrieb,
  gleicher Kern, eigener Zustand seit 1.10., nicht durch den Faktor geteilt. Die Rechnung mit Faktor und der Schmelzlauf bleiben Byte für Byte.
- **E-SG-2** Kein Schalter: sie läuft, sobald ihr Startzustand in der Datenlinie liegt. Ohne ihn wird nichts geschrieben und nichts geraten.
- **E-SG-3** Die Seite zeigt nur diese Rechnung und sagt, was gemeint ist: offenes Gelände auf dieser Höhe, auf dem Gletscher im Mittel mehr. Fehlt sie, steht der Grund da,
  nie der Wert mit Faktor. Eine Station im Umriss steht groß neben der Rechnung auf ihrer Höhe.
- **E-SG-4** Startwert-Werkzeug (`snowpack-seed.mjs`): `--open=1` schreibt nur den neuen Zustand; `--fusion-from` rechnet ab dieser Stunde mit den gespeicherten Läufen der
  Fusion wie der Lauf selbst; Höhenbezug der Temperatur aus mindestens zehn Tagen; MeteoSchweiz-Dateien direkt statt über den Katalog, Abbruch bei mehr als fünf fehlenden Tagen.

## 3. Was der erste Versuch falsch machte

| Startwert | Kontrolle mit Faktor gegen live (Mitte, Median) | ohne Faktor an 32 Schweizer Stationen (Fehler im Mittel / Betrag) |
|---|---|---|
| nur Analysen, Temperaturbezug aus drei milden Tagen (26.–29.12., im Median +1,5 K) | 0,76 | −51,5 / 52,4 cm |
| Analysen bis 23.11., danach Läufe der Fusion, Bezug aus 43 Tagen (Median 0 K) | **0,95** | **−3,7 / 29,7 cm** |

Dazu meldete der Katalog von MeteoSchweiz an diesem Tag für den 27.12. keine Dateien, obwohl sie da waren (30 s je Antwort, viele 503).

## 4. Prüfung an Messungen (29.12. 05 UTC)

| Vergleich | gemessen / Analyse | ohne Faktor | mit Faktor (live) |
|---|---|---|---|
| 39 Stationen, Median | 82 cm | 88 cm | 176 cm |
| Fehler im Mittel / Betrag | | −3,5 / 30,9 cm | +83,8 / 87,5 cm |
| 32 Schweiz, Fehler | 81 cm | −3,7 / 29,7 cm | +71,3 / 75,8 cm |
| 7 Österreich, Fehler | 138 cm | −2,6 / 36,4 cm | +141,0 / 141,0 cm |
| SNOWGRID, 785 Gletscher in Österreich, Mitte (28.12.) | 141 cm / 278 mm | 119 cm / 273 mm | 270 cm / 763 mm |
| Rettenbachferner, 2 970 m, im Umriss | 158 cm | 101 cm | 234 cm |
| Daunferner, 3 120 m, im Umriss | 139 cm | 126 cm | 287 cm |

**Grenzen.** Im Mittel richtig, am einzelnen Ort nicht: acht von zehn Stationen liegen zwischen −62 und +53 cm. Nur sieben Stationen in Österreich. Ein Tag, ein Winter. Auf dem
Eis ungeprüft; die zwei Stationen im Umriss messen mehr als die Rechnung, wie es für den Gletscher erwartet wird. Der Wasserwert passt besser als die Höhe: die Decke setzt sich etwas zu schnell.

## 5. Verifikation

`verify:glacier-snowpack` 85/85 (neu Block K, neun Prüfungen mit Gegenproben), `dossier-neu` 40/40, `publish` 34/34, `contract` 64/64, `melt` 96/96. Echter Lauf auf dem Würfel vom
5.12. (2 094 Gletscher): 2 084 Zeilen, 0 übersprungen; die zweite Spanne kostet dort 238 von 762 s (auf dem Runner schätzungsweise 2 bis 3 Minuten je Lauf). Seite im Browser gesehen:
1440 und 390 px, mit eingespielten Werten; die Vorhersagetage darin waren Platzhalter. Kein automatischer Test für die Abrufe des Startwert-Werkzeugs.

## 6. Vorschläge

| V-… | Befund | Mehrwert · Skizze |
|---|---|---|
| V-SG-1 | Die Decke setzt sich zu schnell | Schneehöhe an trockenen Tagen genauer · Setzung am Stationsnetz eichen, wenn mehr Schneefälle vorliegen |
| V-SG-2 | Die Statuszeile nennt je Lauf Modell gegen Stationen (`snowpack.open.check`) | Verlauf der Güte über den Winter · in die Ablage aufnehmen |
