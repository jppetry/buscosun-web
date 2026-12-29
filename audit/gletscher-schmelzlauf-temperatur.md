# Schmelzlauf auf den drei Temperaturen der buscosun Fusion (Zunge, Mitte, Oberkante)

Stand 2026-12-29. Auftrag Jan: „Wieso nehmen wir für den Schmelzlauf nicht diese Werte?“ und „du brauchst keinen Schalter, baue direkt ein und prüfe, ob die
Werte realistischer sind“. Schließt V-GD-4.

## 1. Diagnose

| Befund | Beleg |
|---|---|
| Der Schmelzlauf fragte EINE Temperatur (Mitte des Gletschers) und rechnete sie mit festem Gefälle (0,65 K je 100 m, bei Tauwetter 0,45–0,9) auf alle Höhen um | `melt.mjs`, `tempAt`/`lapseOf` |
| Der Wetterlauf fragt seit Phase GM drei Antworten (Zunge, Mitte, Oberkante); im selben Lauf standen also zwei verschiedene Zungentemperaturen | `WEATHER_LEVELS_RULE` |
| Folge im Winter: kalte Luft unten fehlt. Aletsch, Lauf 2026-12-05 08 UTC: 13 von 14 Nächten „über 0 °C“, Tiefstwerte an der Zunge −1,6 bis −9,6 °C | §4 |
| 1 127 kleine Gletscher rechnen mit dem Antrieb eines Nachbarn, dessen Mitte oft 1 000 m und mehr höher liegt: 10–11 °C Tageshöchstwert auf 1 700 m im Dezember (Chilchbalm, Boggenei-Kees) | §4 |

## 2. Regel

- **E-ST-1** Jedes 50-m-Band nimmt die Temperatur zwischen den drei Antworten (linear). Außerhalb gilt das Gefälle der nächsten zwei, begrenzt auf 0,3–0,9 K je
  100 m; dieselbe Rechnung wie in der Schneedecke (`tempAtElevation`). Datei `scripts/glacier/lib/meltlevels.mjs`.
- **E-ST-2** Ein Gletscher mit Nachbar-Antrieb liest die drei Antworten des Nachbarn auf seinen eigenen Höhen, im Schmelzlauf und in seiner Wetterzeile
  (`rules.levels.neighbour: 'placed'`).
- **E-ST-3** Die 40 Szenarien bewegen jede Höhe um ihre eigene Streuung.
- **E-ST-4** Die **Nullgradgrenze bleibt, wie sie war**. Sie ist eine Größe der freien Luft; aus den drei bodennahen Antworten geschätzt war sie deutlich schlechter (§4).
- **E-ST-5** Kein neuer Schalter. Rückweg ist der vorhandene `GLACIER_WEATHER_HEIGHTS=median`; fehlt eine Antwort, rechnet der Gletscher wie bisher (`lv: 'lapse'`).
- Vertrag: Block `temp` im Schmelzdokument, `pend.l` in `melt/state.json`; ältere Dateien bleiben gültig. Die Eichung (Gate C) behält ihre eigene Form.

## 3. Prüfung

`verify:glacier-melt` 96/96 (11 neue Prüfungen, Block M), `snowpack` 76/76, `publish` 34/34, `contract` 64/64, `sheet` 45/45, `stations` 77/77, `dossier-neu` 35/35;
`weather` 40/41 (G10, derselbe Fehlschlag wie vorher). Mit `median` sind alle 92 Dateien eines Laufs über 150 Gletscher Byte für Byte die von `HEAD`.
Rechenzeit unverändert (alle Gletscher ohne Schneedecke: 338 s vorher, 343 s nachher), keine zusätzlichen Abrufe.

## 4. Sind die Werte realistischer?

**Alt gegen neu, ein echter Lauf** (Würfel 2026-12-05 03 UTC, Laufstunde 08 UTC, 2 094 Gletscher, davon 2 084 mit Wetterzeile, buscosun Fusion 16):

| | alt | neu |
|---|---|---|
| Gletscher mit mehr warmen Nächten als Tagen, an denen die Zunge überhaupt über 0 °C kommt (echter Widerspruch) | 156 | 0 |
| Warme Nächte zusammen, eigener Antrieb (957 Gletscher × 14 Nächte) | 1 338 | 284 |
| Warme Nächte zusammen, Nachbar-Antrieb (1 127) | 1 044 | 477 |
| Aletsch: warme Nächte / mittlerer Schmelzindex 14 Tage | 13 / 5 | 1 / 2 |
| Nachbar-Gletscher mit mindestens 8 °C an der Zunge (Tageshöchstwert, Dezember) | 31 | 1 |
| Höchster mittlerer Schmelzindex eines Nachbar-Gletschers | 50 | 24 |
| Mittlerer Schmelzindex eigen / Nachbar | 1,5 / 2,3 | 1,3 / 1,4 |
| Nullgradgrenze, Eisanteil (alle 2 094 Zeilen); Wetterzeilen mit eigenem Antrieb (957) | — | unverändert |

**Gegen Messungen.** Es gibt keine Temperaturmessung an einer Gletscherzunge. Geprüft an Bergstationen: eigene Antwort auf Stationshöhe gegen die Antwort von
höher oder tiefer, umgerechnet mit der alten Regel.

40 Stationen (1 400–3 571 m, DE/AT/CH), Rückrechnung ohne Stationsprodukt und ohne Messung, je 30 Tage Sommer 2023 und Winter 2023/24, 57 483 Stunden. „Wärme“ = Summe über
der Schmelzschwelle, Rechnung : Messung.

| umgerechnet aus | Sommer: Fehler alt → neu | Wärme alt → neu | Winter: Fehler alt → neu | Wärme alt → neu |
|---|---|---|---|---|
| 800 m höher | 1,68 → 1,31 °C | 1,09 → 1,00 | 4,60 → 1,89 °C | 3,42 → 1,15 |
| 1 200 m höher | 2,08 → 1,32 °C | 1,13 → 1,00 | 6,27 → 1,88 °C | — |
| 600 m tiefer | 1,71 → 1,32 °C | — | 2,51 → 1,95 °C | — |

Besser an 33 von 39 (Sommer) und 35 von 39 Stationen (Winter); falsche Seite von 0 °C im Winter 36,0 → 17,9 %.

Stationen nahe an Gletschern, veröffentlichte Läufe — **gemischt**:
- 22.11.–05.12. (Fusion 15): bei ±150 m um die Zunge etwas schlechter (Fehler 2,28 → 2,43 °C), über der Mitte besser (2,82 → 2,61).
- 26.–29.12. (Fusion 16): Zunge gleich (1,88 → 1,92), falsche Seite von 0 °C 15,4 → 12,9 %; Nachbar-Gletscher besser (1,78 → 1,52); über der Mitte schlechter
  (1,67 → 1,98). Die neue Zungentemperatur liegt dort rund 1,2 °C zu tief, die alte lag 0,3 °C zu hoch.

**Nullgradgrenze** gegen die Druckflächenwerte des Würfels (241 Gletscher, 7 073 Stunden): bisherige Schätzung Fehler 162 m, aus den drei Antworten 567 m. Darum E-ST-4.
Der Vergleich begünstigt die alte Schätzung etwas, weil beide an derselben Antwort der Mitte hängen.

## 5. Grenzen und offen

- **V-ST-1** Die Stationen stehen auf Fels, nicht auf Eis, und haben am Lernen der Fusion teilgenommen (anderer Zeitraum).
- **V-ST-2** Die Eichung stammt aus der alten Umrechnung. Unten wird es im Sommer kühler, dort rechnet der Lauf also etwas weniger Schmelze. Ob die Massenbilanz besser wird, ist
  nicht geprüft (Messreihen fehlen lokal); Prüfung in der Schmelzsaison 2027 (Gate E). Gate C bleibt rot, die Einheit gesperrt.
- **V-ST-3** „Nächte über 0 °C“ zählt 22–05 UTC, der Tagestiefstwert die 24 Stunden ab Laufstunde. Eine milde Nacht kann deshalb neben einem Tiefstwert unter 0 °C stehen. Das ist kein
  Widerspruch der Temperaturen mehr.
- Prüfstand „Tresor“: ein Tag (2025-07-10) wurde nur für einen Funktionstest des Skripts gelesen, nicht ausgewertet.
