# Neuschnee gegen die SLF-Messfelder (NS) — wie gut sagt buscosun Fusion 15 Neuschnee vorher?

> **Stand: 2026-12-01.** Nur Messung. Kein Eingriff in `src/`, keiner in `src/pointForecast/**` (STOPP-Grenze), kein Schreiben in `buscosun-data` oder `buscosun-archiv`. Skripte, eingefrorene Regel und Ergebnisse unter `audit/neuschnee-slf/`, Rohdaten in `C:\dev\buscosun-glacier-cache\slf\`. Lokal committet, nicht gepusht.
>
> Messdaten: **WSL-Institut für Schnee- und Lawinenforschung SLF**, <https://www.slf.ch> (SLF-Datenservice, CC BY 4.0). Der Vermerk steht in jeder Ergebnisdatei.

## 1. Was gemessen ist und was nicht

- **Gemessen (rückblickend):** buscosun Fusion 15 und 14 und vier Rohquellen an 19 SLF-Messfeldern, drei Winter (Nov–Apr 2023/24 – 2025/26), 10 334 gültige Ablesungen, 1 366 Ereignisse — mit dem **kürzesten Vorlauf, den der Hindcast hält (0–3 h, „Tag 0“)**, und mit „Tag 3“ aus der Stufe 2.
- **Nicht messbar im Hindcast:** Tag 1 und Tag 2 mit echten Läufen von ICON-D2 und ICON-CH1. Der Hindcast hält solche Läufe erst ab 17.06.2026, also für keinen Winter. Das misst ab jetzt der tägliche Sammler (Abschnitt 6); gewertet wird nach 14 Tagen.
- **Nicht gemessen:** die 83 Messfelder ohne Hindcast-Punkt in der Nähe (darunter 11 der 12 Messfelder ab 2 000 m). Was das Nachziehen kostet, steht in 5.6. **Seit NS2 (§13) für Tag 0 gemessen — alle 102 Felder.**

## 2. Schritt 0 — Bestand

### 2.1 Der SLF-Datenservice (15 Probe-Abrufe, Protokoll `slf\probe\log.txt`)

| Was | Endpunkt | Form |
|---|---|---|
| Messfelder, Stammdaten | `https://measurement-data.slf.ch/study-plot/stations.csv` | CSV: Kennung, Name, aktiv, Länge, Breite, Höhe (135 Zeilen, 6,8 KB) |
| Messfelder, Historie alle | `https://measurement-data.slf.ch/study-plot/data/all-stations.csv` | CSV 91 MB: `station_code, measure_date, hyear, HS, HN_1D, HNW_1D`; täglich ≈ 04:05 UTC neu |
| Messfelder, Historie je Feld | `…/study-plot/data/by_station/<Kennung>.csv` | 135 Dateien, 0,4–1,2 MB |
| Messfelder, aktuell | `https://measurement-api.slf.ch/public/api/study-plot/measurements` (alle, letzter Wert) · `…/study-plot/station/<Kennung>/measurements?period_in_days=1\|3\|7` · `…/study-plot/stations` | JSON; `Cache-Control: max-age=300`; mehr als 7 Tage gibt die API nicht her |
| IMIS, Stammdaten | `https://measurement-data.slf.ch/imis/stations.csv` | CSV mit Stationstyp (`SNOW_FLAT`, `WIND`, `SNOW_SLOPE`, `FLOWCAPT`) |
| IMIS, Tageswerte | `…/imis/data/daily_snow_values/daily_snow.csv` | CSV 54 MB: `HS` = Median der 24 h um 06 UTC, `HN_1D` = SNOWPACK-Modellwert |
| IMIS, 30-min-Werte | `…/imis/data/by_station/<Kennung>.csv` (+ `_pluvio.csv`) | 368 Dateien, zusammen 10,2 GB; HS, Temperatur, Feuchte, Wind, Schneetemperaturen |
| IMIS, aktuell | `https://measurement-api.slf.ch/public/api/imis/daily-snow?period_in_days=1\|3\|7` · `…/imis/measurements` · `…/imis/station/<Kennung>/measurements` | JSON |

Beschreibung der Schnittstelle: `https://measurement-api.slf.ch/openapi.json` (Version 1.1.0). Kein Schlüssel, kein Mengenlimit in den Antwortköpfen gesehen. Nutzungsbedingungen: <https://www.slf.ch/en/services-and-products/slf-data-service>.

**Messfelder:** 135, davon 100 aktiv. Gemessen werden `HS` (Schneehöhe, cm), `HN_1D` (Neuschnee der letzten 24 h, cm) und `HNW_1D` (Wasserwert des Neuschnees, mm). Jede Ablesung ist auf **06:00 UTC** gestempelt (100 % der Zeilen); abgelesen wird morgens zwischen 7 und 8 Uhr Ortszeit. Takt täglich (Median 1 Tag an allen Feldern), Reihen seit den 1930er-Jahren. Den Wasserwert messen die wenigsten täglich: 9–12 Felder je Winter an mindestens 90 Tagen, 72–75 Felder überhaupt (mindestens 5 positive Werte), meist erst ab rund 10 cm Neuschnee.

**IMIS:** 252 Stationen, 153 vom Typ `SNOW_FLAT`; Tageswerte für 169, davon 133–134 je Winter mit Schneehöhe an mindestens 90 Tagen. Neuschnee misst IMIS nicht (`HN_1D` ist ein Modellwert), der Niederschlagsmesser ist unbeheizt.

### 2.2 Die Messfelder in unserer Welt (102 Felder mit Neuschnee in den drei Wintern)

| Höhenband | Felder | | Lage | Felder | | Gletscherregion (nächster Gletscher ≤ 25 km) | Felder |
|---|---|---|---|---|---|---|---|
| unter 1 000 m | 7 | | Nordalpen | 33 | | ch-ost | 34 |
| 1 000–1 499 m | 40 | | inneralpin | 58 | | ch-mitte-ost | 19 |
| 1 500–1 999 m | 43 | | Südalpen | 11 | | ch-mitte-west | 17 |
| 2 000–2 499 m | 9 | | | | | ch-west | 13 |
| 2 500–2 999 m | 3 | | | | | ch-sued | 11 |
| | | | | | | at-raetikon 5 · at-samnaungruppe 1 · keine 2 | 8 |

Höhen 230–2 690 m, Median 1 522 m. **Ab 2 000 m und höchstens 15 km von einem Gletscher: 12 Felder** — Arolla, Egginer, Kühboden, Ruinettes, Simplon Hospiz, Juf, Weissfluhjoch, Alp Grüm, Berninapass, Corvatsch, Bernina Diavolezza, Motta Naluns. IMIS: 132 Stationen mit Tageswerten ab 2 000 m und im selben Abstand.

Nächster Punkt des Punktarchivs = nächster Punkt des Hindcast (dieselben 405 Punkte). **Nur 19 Messfelder haben einen Hindcast-Punkt innerhalb 10 km und ±200 m** (10 davon innerhalb 2 km und ±100 m), eines ab 2 000 m (Weissfluhjoch). Je Feld stehen Band, Lage, Region, Abstand zum Gletscher und zum Punkt in `inventory.json`.

### 2.3 Wie viel Wahrheit es gibt

| Winter | Felder mit HN | Felder mit HNW | Tage HN ≥ 5 cm | Ereignisse (HN ≥ 5 cm oder HNW ≥ 5 mm) | davon mit HNW |
|---|---|---|---|---|---|
| 2023/24 | 102 | 75 | 3 409 | 3 437 | 1 336 |
| 2024/25 | 102 | 72 | 2 029 | 2 036 | 745 |
| 2025/26 | 99 | 73 | 2 105 | 2 127 | 904 |
| 2026/27 bis 30.11. | 96 (laufend) | — | 360 | 363 | 132 |

An den 19 Feldern mit Hindcast-Punkt: 1 366 Ereignisse (624 / 362 / 380), 498 mit Wasserwert. An den 83 übrigen: 6 234.

## 3. Eingefrorene Regel

`audit/neuschnee-slf/freeze.json`, sha256 `566f93996ea5740c7ac502fffc5f343586b5985ee43d09b1ac78c4e255da014b` (LF), Commit `62af3937` — vor dem ersten Vorhersagewert neben einer Messung. Die Skripte prüfen den Hash; die Zahlen schreibt `ns-score.mjs`.

- **Wahrheit:** HN und HNW der Ablesung D 06:00 UTC, gültig für W(D) = 06 UTC des Vortags bis 06 UTC; unsere Fenster nehmen genau diese 24 Stundenstempel. Eine Ablesung zählt nur, wenn auch am Vortag abgelesen wurde.
- **Ereignis:** HN ≥ 5 cm oder HNW ≥ 5 mm. **Schneetag:** HN ≥ 1 cm. **Trockener Tag:** HN = 0 und kein positiver Wasserwert (bei neun von zehn Ablesungen mit HN = 0 führt der Dienst gar keinen Wasserwert; die strenge Teilmenge „HNW = 0 eingetragen“ steht daneben).
- **Vorhersagegröße:** Neuschnee als Wasserwert = Niederschlag × Schneeanteil, aus EINER Antwort von buscosun Fusion am Ort und in der Höhe des Messfelds, flaches Gelände in dieser Höhe — so rechnet die Gletscher-Leiter eine Höhenstufe. Anteil nach der Regel, die live ist (`temperature`: `solidFraction`, 0 °C bis 2 °C); `psnow` getrennt daneben. Tiefe in cm = Wasserwert × 100 / 96 (Neuschneedichte der Schneedecke), getrennt vom Wasserwert gewertet.
- **Zurückgehaltenes Fünftel:** sha256('ns-slf:' + Kennung) % 5 == 0 — an den 19 Feldern sind das Engelberg, Ulrichen, Zermatt, St. Moritz.
- **Marken, berichtet, nicht gestellt:** Anteil innerhalb ×1,5 · Median des Verhältnisses · Abweichung der Ereignissummen · POD und FAR der Schneetage · Anteil trockener Tage mit ≥ 1 mm Vorhersage. Unter 30 Ereignissen: markiert, nicht gelesen.

**Abweichungen von der eingefrorenen Form (vor jeder Wertung festgestellt):**
1. „Tag 3“ besteht aus acht 3-Stunden-Schritten (Vorlauf 57–78 h), nicht aus 24 Stundenstempeln: die Stufe 2 liefert im Hindcast nur 3-Stunden-Schritte. Menge = Rate × 3 h, Anteil aus der Mitteltemperatur beider Schrittenden.
2. Drei Kennzahlen sind **nach** dem Einfrieren dazugekommen, rein beschreibend, sie ändern keine Marke: die Saisonsumme über alle Ablesungen, die nach der *Vorhersage* ausgewählten Ereignisse, die Tiefe an genau den Ereignissen mit Wasserwert (Abschnitt 5.2).

## 4. Wie der Rückblick rechnet

`ns-replay.mjs` ruft den Motor des Repositories (`fuseCubePoint`, nur aufgerufen) über die Lader des Prüfstands auf den 00-UTC-Slots des Hindcast auf — Tabellen des Registereintrags `fusion-12x`, Klimatologie als Schätzung ohne die eigene Station. Fusion 15 = Optionen des Registers; Fusion 14 = dieselben ohne Eintrag 15.

- **Tag 0:** acht Ausgaben je Tag (00, 03, … 21 UTC), je die Schritte mit Vorlauf 1–3 h. Die Tag-0-Reihe des Hindcast hat einen wirksamen Vorlauf von 0–3 h; das ist **nicht Tag 1**, sondern der beste Fall.
- **Tag 3:** 00-UTC-Slot drei Tage vor der Ablesung, nur Stufen 2 und 3, Vorlauf ≥ 51 h (Regel des Prüfstands). Winter 2024/25 und 2025/26.
- **Rohquellen** (Tag-0-Reihe, Zellen der Cube-Zelle des Punkts): ICON-D2, ICON-EU (alle drei Winter), IFS (ab 25.01.2024, 3-stündlich), ICON-CH1 (ab 01.07.2025, also nur Winter 2025/26). Niederschlag × dieselbe Temperaturregel, Temperatur mit −6,5 K/km von der Modellhöhe auf die Höhe des Messfelds.
- Im Hindcast gibt es **kein Stationsprodukt, keine Messanker, kein Radar, keinen RUC-Member, keine Bergmessungen** (Spur R des Prüfstands). Was Fusion 15 live zusätzlich hat, fehlt hier.

Lauf: 18 Monate, 598 gelesene Slots (543 Wintertage mit je drei Tagen Vorlauf), 311 488 Motor-Aufrufe (5 ms je Aufruf), 0 Fehler, kein fehlender Slot, 21 Minuten. Der Lauf hat sich einmal selbst angehalten (freier Speicher 2,9 GB durch fremde Prozesse) und wartet seither, statt abzubrechen.

**Befund vorab (V-NS-1): Fusion 15 und Fusion 14 sind an allen 10 334 Tag-0-Fenstern und allen 7 372 Tag-3-Fenstern gleich**, auf die zweite Nachkommastelle. Die Talregel greift auf flachem Gelände nie, und die Bergmessungen gibt es im Hindcast nicht. Der Rückblick kann die beiden Stände an den Punkten der Leiter nicht unterscheiden; das kann nur der Live-Sammler.

## 5. Ergebnis Rückblick

Alle 19 Messfelder liegen in Schweizer Gletscherregionen — „gesamt“ und „CH-Gletscherregionen“ sind hier dieselbe Menge.

### 5.1 Tabelle A — Fusion 15 gegen Fusion 14 gegen die Rohquellen

Je Zelle: Anteil innerhalb ×1,5 · Median Vorhersage / Messung · Abweichung der Ereignissummen (5–95 % über die Messfelder).

**Tag 0, drei Winter, gemeinsame Menge (498 Ereignisse mit Wasserwert, 1 363 mit Neuschneehöhe, 10 334 Ablesungen)**

| Modell | Wasserwert (HNW) | Tiefe (HN) | POD | FAR | trockene Tage ≥ 1 mm | MAE mm · cm |
|---|---|---|---|---|---|---|
| **Fusion 15** | 49 % · 0,76 · **−31 %** (−45 … −16) | 52 % · 0,88 · −6 % (−12 … 0) | 96 % | 40 % | 18 % | 9,2 · 5,7 |
| Fusion 15 mit `psnow` | 47 % · 0,74 · −33 % | 52 % · 0,86 · −9 % | 96 % | 43 % | 20 % | 9,3 · 5,6 |
| Fusion 14 | wie Fusion 15 | wie Fusion 15 | 96 % | 40 % | 18 % | 9,2 · 5,7 |
| ICON-D2 | 43 % · 0,70 · −39 % | 42 % · 0,72 · −22 % | 80 % | 18 % | 5 % | 10,3 · 6,2 |
| ICON-EU | 45 % · 0,78 · −31 % | 49 % · 0,85 · −10 % | 83 % | 23 % | 7 % | 10,2 · 5,8 |
| IFS (ab 25.01.2024, eigene Menge: 351 / 959) | 39 % · 0,66 · −37 % (Fusion dort −35 %) | 43 % · 0,78 · −15 % (Fusion −10 %) | 87 % | 33 % | 10 % | 11,1 · 6,4 (Fusion 10,3 · 5,8) |

**Tag 0, Winter 2025/26, alle sechs (150 / 378 Ereignisse)**

| Modell | Wasserwert (HNW) | Tiefe (HN) | POD | FAR | trockene Tage ≥ 1 mm | MAE mm · cm |
|---|---|---|---|---|---|---|
| **Fusion 15** (= 14) | 40 % · 0,74 · −29 % | 49 % · 0,81 · −15 % | 95 % | 39 % | 14 % | 9,1 · 5,6 |
| ICON-CH1 | 42 % · 0,73 · −34 % | 38 % · 0,68 · −25 % | 72 % | 15 % | 3 % | 9,7 · 7,1 |
| ICON-D2 | 45 % · 0,81 · −27 % | 46 % · 0,77 · −17 % | 79 % | 17 % | 3 % | 8,8 · 5,9 |
| ICON-EU | 45 % · 0,93 · −14 % | 52 % · 0,90 · −4 % | 86 % | 23 % | 6 % | 9,1 · 5,5 |
| IFS | 39 % · 0,72 · −29 % | 39 % · 0,70 · −18 % | 88 % | 31 % | 9 % | 9,7 · 6,6 |

**Tag 3 gegen Tag 0, Winter 2024/25 und 2025/26, gemeinsame Menge (302 / 809 Ereignisse)**

| Vorlauf | Wasserwert (HNW) | Tiefe (HN) | POD | FAR | trockene Tage ≥ 1 mm | Saisonsumme Tiefe |
|---|---|---|---|---|---|---|
| Fusion 15, Tag 0 | 45 % · 0,77 · −29 % | 50 % · 0,85 · −10 % | 96 % | 40 % | 15 % | +29 % |
| Fusion 15, Tag 3 (Hindcast-Stufe 2) | **15 % · 0,30 · −68 %** | 23 % · 0,41 · −57 % | 91 % | 54 % | 26 % | −1 % |

**Zurückgehaltenes Fünftel** (4 Messfelder, 94 / 259 Ereignisse), Tag 0: Fusion 15 Wasserwert 48 % · 0,65 · −43 %, Tiefe 50 % · 0,85 · −8 %, POD 96 %, FAR 47 %, trockene Tage 24 %. ICON-D2 dort −61 % / −36 %, ICON-EU −53 % / −26 %. Dieselbe Rangfolge wie auf allen Feldern.

Die volle Tabelle (alle Teilmengen, alle Modelle) steht in `neuschnee-slf/tables.md`.

### 5.2 Was die Abweichung bedeutet — drei beschreibende Zahlen (nach dem Einfrieren)

Die Ereignisse sind nach der *Messung* ausgewählt. Eine Vorhersage, die im Mittel stimmt, liest an solchen Tagen zu niedrig. Deshalb daneben:

| Fusion 15, Tag 0 | Wert |
|---|---|
| Ereignisse nach der Messung ausgewählt (die Marke): Wasserwert · Tiefe | −31 % · −6 % |
| Tiefe an genau den 495 Ereignissen, die einen Wasserwert tragen | −16 % |
| gemessene Dichte des Neuschnees an diesen Ereignissen (Σ HNW / Σ HN) | **116 kg/m³** (gerechnet wird mit 96) |
| Ereignisse nach der *Vorhersage* ausgewählt (Vorhersage ≥ 5 cm, 1 660 Tage) | **+23 %** |
| Saisonsumme der Tiefe über alle 10 334 Ablesungen | **+36 %** (mit der gemessenen Dichte statt 96 rund +12 %) |

Gelesen: buscosun Fusion gibt an den großen Schneefalltagen ein Drittel zu wenig Wasser und verteilt dafür Schnee auf Tage, an denen keiner fällt (FAR 40 %, an 18 % der trockenen Tage mindestens 1 mm — die Rohquellen 5–10 %). Über den Winter liegt die Summe nicht zu niedrig. Der Erwartungswert von buscosun Fusion ist nie null (Beispiel Weissfluhjoch, 02.12.2025: alle vier Rohquellen 0 mm, buscosun Fusion 0,3 mm), und er dämpft die Spitzen. Dass die Tiefe besser aussieht als der Wasserwert, liegt an der Dichte: 96 kg/m³ machen aus demselben Wasser 21 % mehr Zentimeter, als das Brett misst.

Bei den Rohquellen dasselbe Muster schwächer: ICON-D2 Saisonsumme −10 %, nach Vorhersage ausgewählt 0 %; ICON-EU +5 % / +12 %; IFS +14 % / +17 %.

### 5.3 Tabelle B — Fusion 15, Tag 0: Lage × Höhenband (⚠ = unter 30 Ereignisse)

| Lage · Band | Felder | Wasserwert (HNW) | Tiefe (HN) | POD | FAR |
|---|---|---|---|---|---|
| Nordalpen · 1 000–1 499 m | 2 | 74 % · 1,12 · +5 % · n 35 | 64 % · 1,16 · +16 % · n 98 | 98 % | 51 % |
| inneralpin · 1 000–1 499 m | 5 | 49 % · 0,78 · −20 % · n 103 | 51 % · 0,91 · −5 % · n 351 | 98 % | 44 % |
| inneralpin · 1 500–1 999 m | 7 | 59 % · 0,78 · −27 % · n 121 | 52 % · 0,88 · −9 % · n 538 | 95 % | 38 % |
| inneralpin · 2 500–2 999 m | 1 | 46 % · 0,75 · −22 % · n 150 | 51 % · 0,87 · −9 % · n 150 | 91 % | 14 % |
| Südalpen · 1 500–1 999 m | 2 | **30 % · 0,43 · −56 %** · n 87 | 48 % · 0,79 · −14 % · n 217 | 98 % | 29 % |
| Südalpen · 1 000–1 499 m | 1 | n 2 ⚠ | n 8 ⚠ | — | — |
| Südalpen · unter 500 m | 1 | — | n 1 ⚠ | — | — |

Nach Gletscherregion (Wasserwert · Tiefe): ch-ost −24 % · −5 % (n 262 / 585) · ch-mitte-ost −20 % · +1 % (82 / 453) · ch-mitte-west −17 % · −7 % (61 / 107) · ch-west −28 % · −17 % (44 / 72) · **ch-sued −70 % · −23 %** (49 / 146).
Nach Winter (Wasserwert · Tiefe): 2023/24 −36 % · −5 % · 2024/25 −24 % · +1 % · 2025/26 −29 % · −15 %.
Je Messfeld reicht der Wasserwert von +49 % (Münster) bis −72 % (Robiei); Tabelle in `tables.md`.

**Mit der Höhe:** 1 000–1 499 m −13 % (n 140) · 1 500–1 999 m −43 % (n 208) · 2 500–2 999 m −22 % (n 150, ein Feld). Steigung über die Felder: Wasserwert −0,8 % je 100 m (−20,7 … +1,7; 11 Felder), Tiefe −1,4 % je 100 m (−5,6 … −0,3; 17 Felder). Das Loch bei 1 500–1 999 m sind die zwei Südfelder (Robiei, San Bernardino); ohne Lage gelesen gibt es keinen Höhengang.

### 5.4 Tabelle C — Phasenregime (Tagesmittel der Temperatur am Messfeld), `temperature` gegen `psnow`

| Regime | Regel | Wasserwert (HNW) | Tiefe (HN) | POD | FAR | trockene Tage ≥ 1 mm |
|---|---|---|---|---|---|---|
| kalt, unter −2 °C (4 170 Ablesungen) | `temperature` | 48 % · 0,77 · −28 % · n 360 | 55 % · 0,86 · −11 % · n 966 | 96 % | 32 % | 28 % |
| | `psnow` | 46 % · 0,74 · −29 % | 54 % · 0,84 · −13 % | 96 % | 32 % | 28 % |
| **mittel, −2 … +1 °C** (2 539) | `temperature` | 53 % · 0,79 · −36 % · n 123 | 44 % · 1,02 · +9 % · n 350 | 97 % | 48 % | 28 % |
| | `psnow` | 49 % · 0,75 · −40 % | 47 % · 0,94 · +1 % | 97 % | 49 % | 29 % |
| warm, über +1 °C (3 625) | `temperature` | n 15 ⚠ | 43 % · 0,79 · −17 % · n 47 | 87 % | 67 % | 6 % |
| | `psnow` | n 15 ⚠ | 38 % · 1,01 · +3 % · n 47 | 91 % | 76 % | 11 % |

Im mittleren Regime, wo `psnow` zählen müsste, trennt es nicht: beim Wasserwert etwas schlechter (−40 gegen −36 %), bei der Tiefe näher an null (+1 gegen +9 %), bei FAR und trockenen Tagen etwas schlechter. Kein Grund, die Regel zu wechseln. Keine Stunde ohne `pSnow` (0 Rückfälle).

### 5.5 IMIS-Schneehöhe (Nebenlinie, nie mit den Messfeldern gemischt)

13 `SNOW_FLAT`-Stationen mit Hindcast-Punkt, 794 Anstiege ≥ 5 cm. Fusion 15, Tag 0: innerhalb ×1,5 33 % · Median 0,76 · Summen −11 %. 2 000–2 499 m: −12 % (n 564, 9 Stationen) · 2 500–2 999 m: −14 % (n 152, 2 Stationen). Rohquellen: ICON-D2 −23 %, ICON-CH1 −16 % (n 196), ICON-EU −7 %, IFS −8 %. Tag 3: −64 %.
Grenze dieser Linie: der Tageswert ist der Median von 24 h — der Anstieg hinkt dem Fenster rund einen halben Tag nach (daher nur ein Drittel innerhalb ×1,5), und die Setzung macht ihn kleiner als den Neuschnee. Gelesen wird nur: auch auf 2 000–2 500 m liegt die Vorhersage an Schneefalltagen eher zu niedrig als zu hoch, in ähnlicher Größe wie am Weissfluhjoch.

### 5.6 Die 83 übrigen Messfelder — was das Nachziehen kostet (Schätzung, nichts geladen)

Aus dem Transfer-Protokoll des Hindcast, auf die Zellen von 83 Punkten und 543 Wintertage gerechnet:

| Teil | Transfer | Zeit |
|---|---|---|
| Tag-0-Reihen (ICON-D2 1,9 GB, ICON-CH1 1,3 GB, ICON-EU 0,4 GB, IFS/AIFS < 0,1 GB) | **≈ 3,6 GB** | ≈ 2 h Transfer + ≈ 1,5 h Zellen, Merkmale und Slots |
| Tag 3 (dynamical.org: IFS ENS ≈ 51 GB, AIFS ≈ 32 GB, ICON-EU ≈ 18 GB — die Archive liefern ganze Flächenstücke je Lauf) | **≈ 100 GB** | ≈ 8–10 h |

Tag 0 liegt unter der Grenze von 20 GB, braucht aber einen eigenen zweiten Hindcast-Ordner für diese Punkte (der bestehende wird nicht angefasst) — eine eigene Bauaufgabe, hier nicht begonnen. Tag 3 liegt über der Grenze: **nur mit Jans Go** (E-NS-2).

## 6. Live ab jetzt — der Sammler

`audit/neuschnee-slf/ns-collect.mjs`: an jedem aktiven Messfeld und jeder IMIS-`SNOW_FLAT`-Station eine Antwort von buscosun Fusion, wie sie läuft — Live-Cube über das CDN mit dem Leser des Clients, Stand aus dem Register, Messanker an (mit den Bergmessungen), flaches Gelände in der Höhe des Messfelds, Radar aus wie in der Leiter. Gespeichert je Messfeld für Tag 1–3: Niederschlag, Neuschnee-Wasserwert (Regel `temperature` und `psnow`), Anteil, Mitteltemperatur, p10/p90 aus 100 Szenarien; dazu die Ablesungen, die der SLF-Dienst in dem Moment hält. Ziel `C:\dev\buscosun-glacier-cache\slf\fc\<Datum>.json`, nie ein Repository.

- **Probelauf 01.12., 00:50 UTC:** 220 Orte (96 Messfelder, 124 IMIS-Stationen), 219 mit Antwort, **31 Sekunden**, 10 MB Transfer, 92 Dateien; buscosun Fusion 15, 217 mit Anker und Bergmessungen. Ein Feld (Sedrun) fiel durch: die Antwort nannte 1 400 m statt 1 413 m (V-NS-8; die Prüfung lässt jetzt 50 m zu und schreibt die Höhe der Antwort mit). Der Probelauf liegt in `slf\fc-test\`, damit die erste richtige Sammlung heute früh nicht blockiert ist.
- **Zeitpunkt:** Tag 1 = 06 UTC heute bis 06 UTC morgen. Gewertet wird eine Sammlung zwischen 03:00 und 06:00 UTC; außerhalb wird sie gespeichert und als `late` markiert. Die erste Datei eines Tages bleibt stehen.
- **Einplanen (Windows, einmal als Administrator in PowerShell):**

```powershell
$a = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c cd /d C:\dev\buscosun-web && node --experimental-strip-types --import ./scripts/lib/register-ts.mjs audit/neuschnee-slf/ns-collect.mjs >> C:\dev\buscosun-glacier-cache\slf\fc\collect.log 2>&1'
$t = New-ScheduledTaskTrigger -Daily -At 06:40
$s = New-ScheduledTaskSettingsSet -WakeToRun -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
Register-ScheduledTask -TaskName 'buscosun-ns-collect' -Action $a -Trigger $t -Settings $s
```

  06:40 Ortszeit ist im Winter 05:40 UTC, in der Sommerzeit 04:40 UTC — beides im Fenster. `-WakeToRun` weckt den Rechner; ohne Netz schreibt der Lauf nichts. Entfernen: `Unregister-ScheduledTask -TaskName 'buscosun-ns-collect'`.
- **Nach 14 gesammelten Tagen:** die beiden Historien-Dateien neu holen (`curl -o C:\dev\buscosun-glacier-cache\slf\raw\study-plot-all-stations.csv https://measurement-data.slf.ch/study-plot/data/all-stations.csv`, ebenso `imis-daily_snow.csv`), dann `node audit/neuschnee-slf/ns-score.mjs --source=live`. Das Skript wertet nach derselben eingefrorenen Regel, schreibt `report-live.json` und `tables-live.md` und verweigert unter 14 Tagen. Diese Zahlen stehen getrennt vom Rückblick und werden nie mit ihm zusammengelegt.

## 7. Gletscher

**Dieselben Marken ab 2 000 m und bis 15 km vom Gletscher.** Im Hindcast ist das ein einziges Messfeld, Weissfluhjoch (2 536 m, 10,5 km): Wasserwert 46 % · 0,75 · **−22 %** (n 150), Tiefe 51 % · 0,87 · −9 %, POD 91 %, FAR 14 %, trockene Tage 8 %, Saisonsumme +2 %. Dort ist ICON-D2 besser als buscosun Fusion (−13 %, 56 % innerhalb, MAE 4,8 gegen 5,3 mm), im Winter 2025/26 auch ICON-CH1 (0 %, 65 % innerhalb, MAE 4,3 gegen 5,9 mm, n 40). IMIS im selben Rahmen: 11 Stationen, 716 Anstiege, −12 %. Ein Feld und eine Nebenlinie — eine Ablesung, kein Urteil für die Höhe.

**Schnee am Messfeld und auf dem Eis.** Ein Messfeld ist eine ebene, windgeschützte Fläche, meist im Tal oder auf einer Terrasse, und misst den Schnee, der dort aus der Luft fällt, auf einem Brett — ohne Niederschlagsmesser und damit ohne dessen Fangfehler. Das ist die sauberste Wahrheit für „Niederschlag × Phase“, die es gibt, und genau das prüft diese Messung. Sie sagt nichts darüber, wie viel Schnee ein Gletscher bekommt: Dort trägt der Wind Schnee von Graten und Luvhängen in die Mulden, Lawinen laden ihn von den Flanken ab, und die Flächen liegen 500 bis 1 500 m über den meisten Messfeldern. Der Faktor des Gletscher-Jobs (1,79 in der Schweiz) steht für diese Umlagerung und lässt sich hier weder stützen noch widerlegen. Was die Messung dazu beiträgt: An Schneefalltagen bringt buscosun Fusion schon am Brett ein Drittel zu wenig Wasser (am Weissfluhjoch ein Fünftel), über den Winter aber nicht zu wenig. Ein Faktor, der die Tagesspitzen hebt, hebt auch die Saisonsumme — und die ist an den Messfeldern eher zu hoch.

## 8. Die vier Fragen

- **Liegt die Schweiz wirklich rund ein Drittel zu niedrig?** An den Tagen mit mindestens 5 cm oder 5 mm gemessen: ja, im Wasserwert −31 % (−45 … −16) schon beim kürzesten Vorlauf. Über den ganzen Winter: nein — die Summe liegt nicht darunter (Tiefe +36 %, mit gemessener Dichte rund +12 %). Zu wenig an den großen Tagen, zu viel an den kleinen und trockenen.
- **Wächst die Abweichung mit der Höhe?** Nicht nachweisbar: −13 % (1 000–1 499 m), −43 % (1 500–1 999 m), −22 % (2 500 m, ein Feld); Steigung −0,8 % je 100 m mit der Null in der Streuung. Sichtbar ist die Lage: Südseite −56 %, inneralpin −24 %, Nordseite +5 % (ein Feld). Über 2 000 m steht im Hindcast ein einziges Messfeld — dort ist die Frage offen.
- **Schlägt buscosun Fusion ICON-CH1 beim Schnee?** Im Winter 2025/26 beim kürzesten Vorlauf im Ganzen ja (MAE 9,1 gegen 9,7 mm und 5,6 gegen 7,1 cm, Summen −29 gegen −34 %, POD 95 gegen 72 %), bezahlt mit mehr Fehlalarm (FAR 39 gegen 15 %, trockene Tage 14 gegen 3 %). Am Weissfluhjoch nicht. Die beste Einzelquelle für die Ereignissummen war in dem Winter ICON-EU (−14 %).
- **Sind Tag 2 und 3 viel schlechter als Tag 1?** Tag 1 und 2 hält der Hindcast für keinen Winter. Tag 3, wie der Hindcast ihn hält, ist viel schlechter: 15 % statt 45 % innerhalb ×1,5, Ereignissummen −68 %, bei richtiger Saisonsumme (−1 %) — die Spitzen sind weg. Diese Stufe 2 besteht im Hindcast aber nur aus IFS und AIFS auf 0,25°; live trägt sie auch ICON-EU, ICON-CH2 und ICON global. Wie viel davon auf den dünneren Hindcast geht, zeigt erst der Sammler.

## 9. Wie eine Korrektur aussähe (nur Form, nichts gebaut)

Form nach der eingefrorenen Regel: ein Faktor je Lage × Höhenband = Σ gemessen / Σ Vorhersage an den 15 Feldern, die nicht zurückgehalten sind; unter 30 Ereignissen der Faktor der Lage, sonst einer für alle.

| Auf dem zurückgehaltenen Fünftel | Wasserwert: MAE · innerhalb ×1,5 · Summen | Tiefe: MAE · innerhalb ×1,5 · Summen |
|---|---|---|
| ohne Faktor | 10,7 mm · 48 % · −43 % | 6,2 cm · 50 % · −8 % |
| ein Faktor für alle (×1,38 bzw. ×1,06) | **8,3 mm · 62 % · −21 %** | 6,3 cm · 51 % · −2 % |
| Faktor je Lage × Band | 11,2 mm · 35 % · −42 % | 6,1 cm · 52 % · −6 % |

Ein einziger Faktor ×1,38 auf den Wasserwert nimmt an Ereignistagen 22 % vom Fehler. Die Faktoren je Lage × Band tragen nicht hinüber (schlechter als ohne) — mit 9 Feldern im Fit ist eine Zelle ein Messfeld. Und der eine Faktor wirkt nur an Ereignistagen richtig: auf jeden Tag gelegt, höbe er eine Saisonsumme, die schon zu hoch ist. Was die Daten zeigen, ist kein Niveaufehler, sondern eine Dämpfung — eine Korrektur müsste die Verteilung über die Tage ändern (weniger an trockenen Tagen, mehr an nassen), nicht den Betrag. Das zurückgehaltene Fünftel sind 3–4 Felder; die Zahl ist ein Hinweis, kein Beleg.

## 10. Entscheidungen (Jan)

- **E-NS-1** — den Sammler einplanen (Abschnitt 6). Ohne ihn gibt es in 14 Tagen keine Zahl für Tag 1 und Tag 2.
- **E-NS-2** — die 83 übrigen Messfelder nachziehen: Tag 0 (≈ 3,6 GB, ≈ 4 h, eigener Hindcast-Ordner) ja / nein; Tag 3 (≈ 100 GB) nur mit ausdrücklichem Go.
- **E-NS-3** — `psnow` bleibt aus: Tabelle C gibt keinen Grund für den Wechsel.
- **E-NS-4** — kein Faktor auf den Neuschnee der Leiter. Wenn etwas geändert wird, dann die Anzeige kleiner Mengen an trockenen Tagen (V-NS-2), nicht der Betrag.

## 11. Befunde

- **V-NS-1** — Fusion 15 = Fusion 14 an den Punkten der Leiter im Hindcast (flaches Gelände, keine Bergmessungen). *Mehrwert:* klar, wo der Stand 15 wirken kann und wo nicht. *Skizze:* den Live-Sammler einmal mit `?mtn=0`-Entsprechung daneben laufen lassen (zweite Antwort ohne Bergmessungen), dann ist der Teil messbar.
- **V-NS-2** — buscosun Fusion sagt nie „kein Niederschlag“: an 18 % der trockenen Tage mindestens 1 mm Neuschnee-Wasserwert (Rohquellen 5–10 %), FAR der Schneetage 40 %, Saisonsumme +36 %. *Mehrwert:* die Leiter zeigt weniger Schneetage, die es nicht gibt. *Skizze:* in der Anzeige eine Kante wie `nowcast/rainGate.ts` (Menge UND Wahrscheinlichkeit) auch für den Neuschnee je Tag; kein Eingriff in den Motor.
- **V-NS-3** — Gemessene Neuschneedichte an Ereignissen mit Wasserwert 116 kg/m³, gerechnet wird mit 96: die Tiefe liest 21 % zu hoch und verdeckt den fehlenden Wasserwert. *Skizze:* in der Linie GM nachsehen, ob 96 an Tagen ab 10 cm hält (GM-9 wertete alle Tage).
- **V-NS-4** — Südseite: −56 % im Wasserwert (Robiei −72 %, San Bernardino −33 %), ch-sued −70 %. *Mehrwert:* die größte Lücke liegt im Südstau. *Skizze:* mit den 9 weiteren Südfeldern prüfen (E-NS-2), dann erst deuten.
- **V-NS-5** — Tag 3 des Hindcast ist IFS + AIFS auf 0,25°; die Live-Stufe 2 ist reicher. Der Rückblick unterschätzt Tag 3 vermutlich. *Skizze:* der Sammler misst es.
- **V-NS-6** — IMIS-Tageswerte sind 24-h-Mediane und passen nicht auf ein 06–06-Fenster. *Skizze:* für Stationen ab 2 000 m die 30-min-Dateien lesen (10 GB für alle, je Station 6–37 MB) und die Schneehöhe um 06 UTC nehmen.
- **V-NS-7** — Nur 19 von 102 Messfeldern liegen an einem Hindcast-Punkt; 11 der 12 Felder ab 2 000 m fehlen. *Skizze:* E-NS-2.
- **V-NS-8** — Sedrun: die Antwort von buscosun Fusion nennt 1 400 m statt 1 413 m, obwohl das Gelände in 1 413 m übergeben ist. Ursache nicht gesucht. *Skizze:* eine Antwort an dem Punkt mit Notizen ausgeben.
- **V-NS-9** — Der Stempel 06:00 UTC ist eine Stunde ungenau (Ablesung 7–8 Uhr Ortszeit; im April mit Sommerzeit 05–06 UTC). Bei Schneefall am frühen Morgen landet eine Stunde im falschen Fenster. Nicht korrigiert.

## 12. Belege

| Datei | Inhalt |
|---|---|
| `freeze.json`, `freeze.sha256` | eingefrorene Regel (Commit `62af3937`) |
| `ns-inventory.mjs` → `inventory.json` | Bestand der Messfelder und IMIS-Stationen mit Zuordnung |
| `ns-replay.mjs` → `slf\replay\<Monat>.json` | Rückblick: Fusion 15, 14, Rohquellen je Messfeld und Tag; liest keine Messung |
| `ns-score.mjs` → `report.json`, `tables.md` | Wertung nach der Regel; `--source=live` für den Sammler |
| `ns-collect.mjs` → `slf\fc\<Datum>.json` | täglicher Sammler |
| `ns-lib.mjs` | Quellenvermerk, Lage-Regel (wie Phase PG), Leser der SLF-Dateien |

Rohdaten (nie in einem Repository): `slf\raw\study-plot-all-stations.csv` (sha256 `0e2dbf16…`), `imis-daily_snow.csv` (`8fc79a98…`), die beiden Stammdaten-Dateien; geholt 01.12.2026 00:17 UTC.

Kein Eingriff in `src/`; typecheck, Build und Budget sind nicht berührt und nicht gelaufen. Die Selbstprüfung 1–5 hat hier keinen Gegenstand.

## 13. NS2 — alle 102 Messfelder, Tag 0 (01.12.2026, E-NS-2 Tag 0)

> Nur Messung, dieselbe eingefrorene Regel `566f9399…` unverändert. Tag 3 bleibt draußen (≈ 100 GB, Jans Go). Messdaten: WSL-Institut für Schnee- und Lawinenforschung SLF, <https://www.slf.ch>, CC BY 4.0.

### 13.1 Was gebaut ist

Ein **zweiter Hindcast-Ordner** `C:\dev\buscosun-glacier-cache\slf\hc2\` (kein Repository; der Ordner `buscosun-hindcast` ist nur gelesen). Jedes der 83 Messfelder ohne Hindcast-Punkt ist ein eigener Punkt `slf-<Kennung>` mit seinen eigenen Koordinaten und seiner Höhe; die Werkzeuge des Hindcast laufen unverändert über `HINDCAST_ROOT`, dazu je ein Schalter `--points=<Datei>` in `scripts/hindcast/cells.mjs` und `scripts/fusionfit/features.mjs` (ohne Schalter Byte für Byte wie bisher).

| Schritt | Skript | Ergebnis |
|---|---|---|
| Punkte, Kopien der Orographie und des gepinnten hmodel (`beedc23b…`) | `ns2-setup.mjs` | 83 Punkte, alle CH |
| Zellen je Stufe | `cells.mjs --points` | t1: 285 Cube-Zellen; ICON-D2 1 785, ICON-EU 508, IFS/AIFS 68, ICON-CH1 285 Quellzellen (210 über die Orographie abgeglichen, 75 nächster Punkt — derselbe Anteil wie im ersten Ordner, 683/920) |
| Merkmale (Gelände, Landbedeckung, urban) | `features.mjs --points` | 83 Zeilen, keine ohne Gelände, Landbedeckung oder urban |
| Tag-0-Reihen, fünf Quellen, drei Winter (29.10.–01.05.) | `ns2-extract.mjs` | 4 876 Dateien, **≈ 1,16 GB** Transfer, 0 Fehler, ≈ 25 min (die Schätzung 3,6 GB / 4 h in 5.6 war zu hoch: gelesen werden nur die Zellen der 83 Punkte) |
| Slots (nur t1, 00 UTC, Tag 0) | `build-slots.mjs --tiers=t1 --hours=0 --route=day0` | 550 Tage, 0 unvollständig, 140 MB |
| Rückblick | `ns-replay.mjs --set=far` → `slf\replay2\` | 18 Monate, 744 000 Motor-Aufrufe, **0 Fehler**, ≈ 40 min |
| Wertung | `ns-score.mjs --with=far` → `report2.json`, `tables2.md` | alle 102 Felder |

**Belege der Treue.** (1) Zwei Punkte des Archivs (Adelboden 06735, Weissfluhjoch 06780) im eigenen Prüf-Ordner `hc2check` mit derselben Kette nachgebaut: alle 93 bzw. 91 gefüllten Ebenen des Slots 02.02.2024 **gleich dem ursprünglichen Slot, Quant für Quant** (0 Abweichungen); Gegenprobe (Punkt gegen den anderen Punkt): 90 von 91 Ebenen verschieden. Einziger Unterschied: der heutige Slot-Code führt vier Ebenen der ENS-Mittel (`t2m_ens`, `u10_ens`, `v10_ens`, `precip_ens`) als leer, die der ältere Ordner gar nicht nennt — leer ist in beiden Fällen leer. (2) `ns-replay.mjs` ohne Schalter nach dem Umbau: 96 Feld-Tage des Dezembers 2023 gleich der Datei von NS (Gegenprobe: 32 von 32 Feldern verschieden). (3) `ns-score.mjs` ohne Schalter: `tables.md` unverändert. (4) In `report2.json` gibt die Teilmenge der 19 Felder die Zahlen von NS wieder (−31 %, FAR 40 %, Saison +36 %).

**Abweichungen von der eingefrorenen Form, für die 83 Felder (festgelegt mit dem Code, bevor ein Vorhersagewert dieser Felder neben einer Messung stand):**
1. Die Cube-Reihe ist die der **eigenen Zelle des Messfelds**, nicht die eines Punkts in ≤ 10 km / ±200 m — die Regel (a) des Freeze kannte nur bestehende Punkte. Landbedeckung und urban sind die des Messfelds selbst.
2. Klimatologie: die Schätzung ohne die eigene Station (`loso`) des **nächsten Archivpunkts** (Median 10 km, 1–24 km), weil das Feld keinen eigenen Punkt im Fit hat — dieselbe Art Wert wie bei den 19 Feldern, aus größerer Entfernung.
3. Der zweite Ordner trägt keine Stufe 2/3: Tag 3 gibt es weiter nur an den 19 Feldern.

### 13.2 Tabelle A — 102 Felder, Tag 0, drei Winter

Je Zelle: innerhalb ×1,5 · Median Vorhersage / Messung · Abweichung der Ereignissummen (5–95 % über die Felder) · n. Saison = Summe der Tiefe über alle Ablesungen (Regel 96 kg/m³).

| Menge · Modell | Wasserwert (HNW) | Tiefe (HN) | POD | FAR | trockene Tage ≥ 1 mm | Saison Tiefe | gemessene Dichte |
|---|---|---|---|---|---|---|---|
| **102 Felder · Fusion 15** (= 14) | 54 % · 0,81 · **−23 %** (−28 … −19) · n 2 981 | 55 % · 0,94 · −2 % (−5 … 0) · n 7 586 | 96 % | 36 % | 17 % | **+35 %** | 111 kg/m³ |
| · Fusion 15 mit `psnow` | 53 % · 0,78 · −26 % | 55 % · 0,91 · −5 % | 97 % | 40 % | 21 % | +37 % | |
| · ICON-D2 | 46 % · 0,72 · −32 % (−36 … −28) | 48 % · 0,78 · −17 % | 82 % | 19 % | 6 % | −3 % | |
| · ICON-EU | 48 % · 0,80 · −24 % (−29 … −19) | 50 % · 0,90 · −6 % | 83 % | 22 % | 7 % | +10 % | |
| · IFS (ab 25.01.2024, eigene Menge n 2 120; Fusion dort −24 %) | 46 % · 0,75 · −27 % | 47 % · 0,85 · −9 % | 89 % | 30 % | 11 % | +19 % | |
| **ab 2 000 m** (12 Felder) · Fusion 15 | 47 % · 0,73 · **−28 %** (−41 … −17) · n 409 | 52 % · 0,89 · −3 % (−8 … +2) · n 1 169 | 95 % | 32 % | 20 % | +25 % | 122 |
| · ICON-D2 | 42 % · 0,68 · −38 % (−55 … −25) | 45 % · 0,76 · −16 % | 80 % | 20 % | 9 % | −2 % | |
| · ICON-EU | 50 % · 0,77 · −23 % (−35 … −13) | 50 % · 0,97 · +7 % | 85 % | 21 % | 10 % | +24 % | |
| **Südalpen** (11 Felder) · Fusion 15 | 40 % · 0,61 · **−44 %** (−58 … −27) · n 234 | 51 % · 0,84 · −9 % (−16 … 0) · n 768 | 98 % | 41 % | 17 % | +27 % | **142** |
| · ICON-D2 | 36 % · 0,54 · −46 % | 47 % · 0,74 · −17 % | 84 % | 22 % | 6 % | −5 % | |
| · ICON-EU | 41 % · 0,63 · −41 % | 52 % · 0,95 · +1 % | 87 % | 25 % | 7 % | +16 % | |
| 19 Felder von NS · Fusion 15 | 49 % · 0,76 · −31 % (−45 … −16) · n 498 | 52 % · 0,88 · −6 % | 96 % | 40 % | 18 % | +36 % | 116 |
| 83 neue Felder · Fusion 15 | 55 % · 0,82 · −22 % (−26 … −17) · n 2 483 | 56 % · 0,94 · −2 % | 96 % | 35 % | 17 % | +35 % | 110 |
| zurückgehaltenes Fünftel (23 Felder) · Fusion 15 | 57 % · 0,78 · −24 % (−31 … −17) · n 654 | 55 % · 0,92 · −4 % | 96 % | 36 % | 17 % | +34 % | 108 |

**Winter 2025/26, alle sechs (n 903 / 2 124):** Fusion 15 −25 % · −11 %, POD 96 %, FAR 35 %, MAE 9,0 mm · 5,5 cm; ICON-D2 −24 % · −14 % (FAR 16 %, MAE 8,9 · 5,6); **ICON-CH1 −33 % · −25 %** (POD 76 %, FAR 15 %, MAE 10,2 · 6,7); ICON-EU −15 % · −4 %; IFS −28 % · −16 %. Ab 2 000 m in diesem Winter (n 101): alle fünf zwischen −35 und −46 %.

**Die Dämpfung von NS hält auf 102 Feldern:** an Ereignistagen fehlt Wasser (−23 %, mit Streuung nie über −19 %), über den Winter liegt die Tiefe +35 % zu hoch (mit der gemessenen Dichte 111 statt 96 rund +17 %); nach der *Vorhersage* ausgewählte Ereignisse +23 %; FAR 36 %, an 17 % der trockenen Tage mindestens 1 mm (die Rohquellen 6–11 %). Die Tiefe an genau den Ereignissen mit Wasserwert: −11 %. Fusion 15 = Fusion 14 an allen 54 693 Tag-0-Fenstern (V-NS-1 gilt auch hier). Die Wasser-Lücke ist auf 102 Feldern kleiner als auf den 19 (−23 statt −31 %); unter den 19 waren mit Robiei und San Bernardino zwei der stärksten Südfelder.

### 13.3 Tabelle B — Lage × Höhenband (Fusion 15, Tag 0; ⚠ unter 30 Ereignisse)

| Lage · Band | Wasserwert (HNW) | Tiefe (HN) | POD | FAR | Saison |
|---|---|---|---|---|---|
| Nordalpen · 1 000–1 499 m | 63 % · 0,93 · −13 % · n 616 | 58 % · 1,03 · +5 % · n 1 294 | 97 % | 35 % | +44 % |
| Nordalpen · 1 500–1 999 m | 51 % · 0,85 · −23 % · n 504 | 56 % · 1,01 · +2 % · n 1 190 | 94 % | 26 % | +21 % |
| Nordalpen · 500–999 m | — | 39 % · 1,53 · +65 % · n 78 | 98 % | 67 % | +236 % |
| inneralpin · 500–999 m | n 21 ⚠ | 51 % · 0,94 · −14 % · n 71 | 100 % | 57 % | +97 % |
| inneralpin · 1 000–1 499 m | 63 % · 0,88 · −15 % · n 432 | 57 % · 0,95 · −2 % · n 1 222 | 97 % | 43 % | +53 % |
| inneralpin · 1 500–1 999 m | 52 % · 0,77 · −24 % · n 765 | 55 % · 0,87 · −10 % · n 1 969 | 96 % | 34 % | +26 % |
| inneralpin · 2 000–2 499 m | 53 % · 0,79 · −20 % · n 189 | 55 % · 0,92 · +1 % · n 627 | 95 % | 32 % | +33 % |
| inneralpin · 2 500–2 999 m | 42 % · 0,68 · −36 % · n 220 | 50 % · 0,83 · −7 % · n 367 | 93 % | 24 % | +11 % |
| Südalpen · 1 500–1 999 m | 40 % · 0,61 · −45 % · n 230 | 53 % · 0,82 · −10 % · n 576 | 98 % | 33 % | +15 % |
| Südalpen · 2 000–2 499 m | — | 49 % · 0,88 · −6 % · n 175 | 99 % | 44 % | +26 % |
| Südalpen unter 1 500 m (3 Felder) | n 4 ⚠ | n 17 ⚠ | — | 71–95 % | — |

**Mit der Höhe — jetzt messbar:** Steigung über die Felder Wasserwert **−1,8 % je 100 m (−4,1 … −0,5; 75 Felder, 942–2 690 m)**, Tiefe −1,1 % je 100 m (−1,9 … −0,4; 99 Felder). Bänder: 1 000–1 499 m −13 %, 1 500–1 999 m −28 %, 2 000–2 499 m −20 %, 2 500–2 999 m −36 %. Auf den 19 Feldern stand die Null in der Streuung (5.3); mit 75 Feldern nicht mehr. Unter 1 000 m und in den Tälern wird zu viel und zu oft Schnee vorhergesagt (FAR 57–67 %, Saison +97 bis +236 %) — dort fällt meist Regen.

Je Feld ab 2 000 m (Wasserwert · Tiefe): Weissfluhjoch −22 % · −9 % (n 150), Corvatsch −21 % · −2 %, Kühboden −26 % · +7 %, Ruinettes −16 % · −3 %, Simplon Hospiz −14 % · +7 %, Juf +3 % · +7 %, Motta Naluns −43 % · −31 %, Egginer n 19 ⚠ · −10 %, Arolla / Alp Grüm / Berninapass / Diavolezza nur Tiefe: +20 / +4 / −15 / 0 %.

### 13.4 Die Südseite

11 Felder, Wasserwert −44 % (−58 … −27), Tiefe nur −9 %. Der Unterschied ist zu einem guten Teil die **Dichte**: gemessen 142 kg/m³ im Süden (Robiei 202, Pesciüm 145, San Bernardino 142) gegen 107–110 im Norden und inneralpin — nasser, schwerer Schnee im Südstau, den die Tiefe mit 96 nicht sieht. Je Feld (Wasserwert · Tiefe): Robiei −72 % · −27 %, Pesciüm −48 % · −12 %, San Bernardino −33 % · +13 %, Ritom Piora −27 % · −6 %, Bosco Gurin −25 % · +1 %; Alp Grüm, Berninapass, Cavaglia nur Tiefe (+4 / −15 / −15 %). Die Lücke im Südstau ist also bestätigt (V-NS-4), aber nicht an jedem Südfeld gleich: am stärksten an Robiei und Pesciüm (beide Maggia-/Bavonatal), schwach am Ritom und in Bosco Gurin. Gletscherregion `ch-sued` −40 % · −9 % (n 179 / 708).

### 13.5 Tabelle C — Phasenregime (102 Felder)

| Regime | Regel | Wasserwert (HNW) | Tiefe (HN) | POD | FAR | trockene Tage ≥ 1 mm |
|---|---|---|---|---|---|---|
| kalt, unter −2 °C | `temperature` | 55 % · 0,82 · −21 % · n 1 931 | 57 % · 0,90 · −7 % · n 4 747 | 97 % | 29 % | 29 % |
| | `psnow` | 54 % · 0,81 · −23 % | 57 % · 0,88 · −9 % | 97 % | 29 % | 29 % |
| mittel, −2 … +1 °C | `temperature` | 55 % · 0,82 · −24 % · n 909 | 53 % · 1,03 · +9 % · n 2 332 | 97 % | 40 % | 27 % |
| | `psnow` | 50 % · 0,75 · −29 % | 53 % · 0,96 · +2 % | 97 % | 41 % | 28 % |
| warm, über +1 °C | `temperature` | 42 % · 0,66 · −43 % · n 141 | 49 % · 0,89 · −6 % · n 507 | 88 % | 58 % | 7 % |
| | `psnow` | 50 % · 0,70 · −39 % | 50 % · 0,95 · +5 % | 95 % | 70 % | 13 % |

Dasselbe Bild wie auf 19 Feldern: `psnow` trennt im mittleren Regime nicht besser (Wasser −29 gegen −24 %), im warmen Regime holt es etwas Wasser zurück und bezahlt mit FAR 70 %. E-NS-3 bleibt.

### 13.6 Gelesen

Auf 102 Feldern bestätigt sich die Dämpfung: an Schneefalltagen gibt buscosun Fusion ein Viertel zu wenig Wasser (−23 %), über den Winter eher zu viel (+35 % in der Tiefe, rund +17 % mit der gemessenen Dichte), und es schneit in der Vorhersage an zu vielen Tagen (FAR 36 %). Neu gegenüber NS: die Lücke wächst mit der Höhe (−1,8 % je 100 m, mit Streuung von null weg) und ist im Süden am größten (−44 %, getragen von schwerem Schnee). ICON-EU trifft die Ereignissummen gleich gut (−24 %) bei FAR 22 statt 36 %; ICON-CH1 ist im Winter 2025/26 die schwächste Quelle beim Schnee (−33 %, POD 76 %).

**Neue Befunde:**
- **V-NS-10** — Die Wasser-Lücke wächst mit der Höhe (−1,8 % je 100 m, 75 Felder). *Mehrwert:* oben am Gletscher fehlt mehr als am Brett im Tal. *Skizze:* in NS3 mitlesen, ob eine Korrektur je Höhe gebraucht würde (dort nicht als Form zugelassen — eine eigene, neu einzufrierende Frage).
- **V-NS-11** — Im Süden misst das Brett 142 kg/m³; mit 96 liest die Tiefe dort ein Drittel zu hoch. *Skizze:* V-NS-3 mit einer Dichte je Lage prüfen (Linie GM).
- **V-NS-12** — Unter 1 000 m Schnee an 57–67 % der vorhergesagten Schneetage falsch. *Mehrwert:* für die Leiter ohne Belang (sie liegt höher), für eine Schneeanzeige im Tal schon. *Skizze:* die Anzeige-Kante von V-NS-2 im Tal schärfer.
- **V-NS-13** — Der zweite Hindcast-Ordner ist ein Werkzeug für beliebige Punktlisten (83 Punkte, 1,2 GB, 25 min Transfer, 40 min Rückblick). *Skizze:* Tag 3 an denselben Punkten würde die Stufe 2/3 brauchen (dynamical, ≈ 100 GB — Jans Go).

Commit `d6b176d4` (vor dem Schreiben von `freeze3.json`).

## 14. NS3 — eine Verteilungskorrektur des Neuschnees, nur geprüft (01.12.2026)

> Nur Test: kein Eingriff in `src/pointForecast/**`, nichts in ein Produkt gebaut. Messdaten: WSL-Institut für Schnee- und Lawinenforschung SLF, <https://www.slf.ch>, CC BY 4.0.

### 14.1 Eingefrorene Regel

`audit/neuschnee-slf/freeze3.json`, sha256 **`e5906edc14c89941073f6ed0c1b5225a56ac05bc6e211cbb49a7bdde78f2d50e`** (LF), Commit `4fd76d0b` — nach dem Commit von Teil 1, vor jeder Wertung auf dem Testsatz. Der Freeze nennt den sha256 von `ns3-correct.mjs` (`a59757f8…`); das Skript verweigert jede andere Fassung.

- **Trennung:** Training = Felder, die nicht zurückgehalten sind, × Winter 2023/24 + 2024/25. Test = zurückgehaltenes Fünftel (Regel von NS, 23 Felder) in allen Wintern PLUS Winter 2025/26 an allen Feldern. Der Fit liest keine Testzeile.
- **Formen (fest, keine anderen):** (a) Spurenschwelle: Wasserwert < t → 0, t durch Häufigkeitsabgleich (nach der Schwelle gibt es im Training so viele Vorhersagetage mit Schnee wie gemessene Schneetage); (b) empirische Quantilabbildung der Mengen an nassen Tagen (Vorhersage ≥ 0,96 mm ≙ 1 cm → gemessener Wasserwert an Tagen mit HN ≥ 1 cm, HNW wo gemessen, sonst HN × gemessene Dichte des Trainings), 99 Stützstellen, eine Abbildung für alle; (c) wie (b) je Region Nord / inneralpin / Süd, nur mit ≥ 300 nassen Tagen; (d) (a) + (b). Je Vorlauf getrennt (Tag 0, Tag 3).
- **Urteil:** „deutlich besser“ = |Ereignis-Abweichung Wasser| höchstens halb so groß UND FAR −10 Punkte UND Saisonsumme Wasser innerhalb ±10 %; „etwas besser“ = zwei der drei besser und keine um mehr als 5 Punkte schlechter; sonst „nicht besser“.
- **Saisonsumme** in Wasser mit der gemessenen Dichte des gewerteten Satzes (die Form „rund +12 %“ aus 5.2). Die Tiefe mit 96 kg/m³ steht daneben, wird aber nicht geurteilt: eine Korrektur des Wassers kann die 96-Tiefe nicht zugleich richtig machen, solange das Brett 106–125 kg/m³ misst (V-NS-3, V-NS-11).
- **Vor dem Freeze** lief das Skript einmal mit `--smoke` nur auf den Trainingszeilen (in der Stichprobe, Codeprüfung: Häufigkeitsabgleich 7 768 gegen 7 756 Tage); keine Testzeile gelesen, keine Form danach geändert.

### 14.2 Gefittet (Training: 79 Felder, 28 539 Ablesungen)

Tag 0: t = **2,77 mm/Tag** (die Vorhersage hat an 41 % der Tage ≥ 0,96 mm, gemessen schneit es an 27 %); gemessene Dichte im Training 115 kg/m³; eigene Abbildungen für alle drei Regionen (Nord 3 165 / 2 231 nasse Tage, inneralpin 7 282 / 4 739, Süd 1 281 / 786). Tag 3 (15 Felder, ein Winter, dünn): t = 2,13 mm, eigene Abbildung nur inneralpin. Alle Parameter beider Vorläufe zusammen: **9 498 Byte** JSON.

### 14.3 Ergebnis auf dem Testsatz — Tag 0 (99 Felder, 26 154 Ablesungen, 1 358 Ereignisse mit Wasserwert)

Je Zelle: innerhalb ×1,5 · Median · Ereignis-Abweichung. Spanne = 5–95 % über die Felder (2 000 Ziehungen) der Änderung gegen unkorrigiert.

| Form | Wasserwert (HNW) | MAE mm | Tiefe (HN) | POD | FAR | trockene Tage ≥ 1 mm | Saison Wasser | Saison Tiefe 96 | Urteil |
|---|---|---|---|---|---|---|---|---|---|
| unkorrigiert | 55 % · 0,80 · −24 % | 8,6 | 56 % · 0,91 · −7 % | 96 % | 36 % | 16 % | +16 % | +28 % | |
| (a) Schwelle | 55 % · 0,80 · −24 % (Δ ±0) | 8,7 | 56 % · 0,91 · −8 % | 78 % | **18 %** (Δ −19 … −17) | 5 % | **0 %** (Δ −17 … −14) | +11 % | **etwas besser** |
| (b) Quantilabbildung | 55 % · 1,08 · **+4 %** (Δ\|·\| −26 … −8) | 9,2 | 54 % · 1,20 · +26 % | 96 % | 36 % (Δ 0) | 16 % | **+52 %** (Δ +33 … +40) | +68 % | nicht besser |
| (c) je Region | 57 % · 1,03 · **0 %** (Δ\|·\| −24 … −12) | 8,9 | 54 % · 1,20 · +23 % | 96 % | 36 % | 16 % | +49 % (Δ +30 … +38) | +65 % | nicht besser |
| (d) Schwelle + Abbildung | 50 % · 0,81 · −19 % (Δ\|·\| −6 … −4) | 9,2 | 48 % · 0,82 · −6 % | 78 % | **18 %** (Δ −19 … −17) | 5 % | −5 % (Δ −23 … −18) | +5 % | **etwas besser** |

**Ab 2 000 m** (n 198): unkorrigiert −30 % · FAR 33 % · Saison Wasser −2 % (Dichte 125). (a) −31 % · 18 % · **−15 %**; (b) −5 % · 33 % · +29 %; (c) −7 % · 33 % · +35 %; (d) −25 % · 18 % · **−19 %** — alle vier „nicht besser“: oben liegt die Saisonsumme schon richtig, und jede Schwelle nimmt dort Wasser weg.

**Nach Region** (unkorrigiert → (a) / (d), Wasser · FAR · Saison): Nord −18 % · 34 % · +21 % → (a) −18 · 18 · +10, (d) −11 · 18 · +9 — beide „etwas besser“; inneralpin −26 · 37 · +14 → (a) −26 · 17 · −4, (d) −22 · 17 · −12 — beide „etwas besser“; **Süd** −47 · 43 · −6 (n 61) → (a) −47 · 25 · −21, (d) −47 · 25 · −29, (c) −3 % Wasser aber Saison +65 % — alle „nicht besser“.

### 14.4 Tag 3 — DÜNN (19 Felder, Training ein Winter an 15 Feldern, Test 4 267 Ablesungen, 188 Ereignisse)

Unkorrigiert −70 % · FAR 57 % · Saison Wasser −9 %. (a) −71 · 44 · −33 → nicht besser; (b) −20 · 57 · +104 → nicht besser; (c) −26 · 57 · +93 → nicht besser; (d) −46 % (Δ\|·\| −32 … −17) · 44 % (Δ −15 … −11) · +5 % (Δ +4 … +25) → **etwas besser**. Ab 2 000 m sind es 40 Ereignisse an zwei Feldern. Kein Urteil daraus; Tag 3 des Hindcast ist die dünne Stufe 2 (V-NS-5).

### 14.5 Die Zeilen je Form (Tag 0)

- **(a) Spurenschwelle 2,77 mm — etwas besser.** FAR 36 → 18 % (−19 … −17), trockene Tage 16 → 5 %, Saison Wasser +16 → 0 % (−17 … −14); Ereignis-Abweichung unverändert −24 %; POD 96 → 78 %. Ab 2 000 m nicht besser (Saison −15 %).
- **(b) eine Quantilabbildung — nicht besser.** Ereignis-Abweichung −24 → +4 %, aber FAR bleibt 36 % und die Saisonsumme steigt auf +52 % (+33 … +40).
- **(c) je Region — nicht besser.** Wie (b): Ereignisse 0 %, Saison +49 %; im Süden Saison +65 %.
- **(d) Schwelle + Abbildung — etwas besser.** FAR 18 %, Saison −5 %, Ereignis-Abweichung nur −24 → −19 % (Betrag −6 … −4 Punkte, weit vom Halbieren); innerhalb ×1,5 fällt 55 → 50 %, MAE steigt 8,6 → 9,2 mm. Ab 2 000 m nicht besser.

**Keine Form ist deutlich besser.** Der Grund steht in den Zahlen: eine Abbildung der Verteilung hebt die Menge an jedem nassen Vorhersagetag, auch an den falschen — also steigt die Saisonsumme mit (b, c); eine Schwelle nimmt die falschen Tage weg, ändert an den echten Schneefalltagen aber nichts (a), und beides zusammen (d) holt an den Ereignissen nur 5 Punkte, weil die Vorhersagemenge nur lose mit der gemessenen geht (innerhalb ×1,5 nur 55 %): eine Abbildung über die ganze Verteilung trifft den einzelnen großen Tag nicht. Was an den Ereignissen fehlt, ist (so gelesen) eine Frage der Treffsicherheit je Tag, nicht der Verteilung.

### 14.6 Empfehlung

Nichts bauen. Die Regel von Punkt 8 greift nicht (keine Form deutlich besser); ein neuer Stand von buscosun Fusion ist aus dieser Messung nicht begründet. Was die Messung für die Anzeige hergibt: die Schwelle (a) halbiert die Fehlalarme und trifft die Saisonsumme im Mittel genau — das ist die Anzeige-Kante von V-NS-2, ohne Eingriff in den Motor. Sie gehört aber **nicht** in die Gletscher-Leiter: ab 2 000 m liegt die Saisonsumme unkorrigiert schon richtig (−2 %), mit der Schwelle −15 %.

**Entscheidungen (Jan):**
- **E-NS-5** — Ergebnis annehmen: keine Verteilungskorrektur des Neuschnees in buscosun Fusion oder in der Leiter.
- **E-NS-6** — die Schwelle (a) nur als Anzeige-Kante unter 2 000 m (V-NS-2) — ja / nein; wenn ja, als eigene Phase mit eigener Regel (die 2,77 mm sind am Hindcast-Tag-0 gefittet und müssten am Live-Sammler bestätigt werden).

**Befunde:**
- **V-NS-14** — Die Ereignis-Lücke ist bedingt, nicht verteilt: eine Quantilabbildung bringt die Ereignissumme auf 0 %, aber nur, weil sie jeden nassen Tag hebt (Saison +52 %). *Mehrwert:* kein weiterer Versuch mit Verteilungsformen. *Skizze:* wenn überhaupt, eine Korrektur, die an der Vorhersage-Sicherheit hängt (z. B. p90 der 100 Szenarien an Tagen mit hoher Regenchance) — eigene Frage, eigener Freeze.
- **V-NS-15** — Ab 2 000 m stimmt die Saisonsumme in Wasser schon (−2 %, Dichte 125); jede Schwelle schadet dort. *Mehrwert:* die Leiter braucht keine Spurenkappe. *Skizze:* keine.
- **V-NS-16** — Der Testsatz von Tag 3 ist zu dünn (zwei Felder ab 2 000 m); die Spannen dort sind entartet. *Skizze:* Tag 3 erst mit dem Live-Sammler (V-NS-5) oder mit Jans Go für 100 GB.

### 14.7 Belege

| Datei | Inhalt |
|---|---|
| `freeze3.json`, `freeze3.sha256` | eingefrorene Regel NS3 (Commit `4fd76d0b`) |
| `ns3-correct.mjs` → `report3.json`, `tables3.md` | Fit auf dem Training, Wertung auf dem Test, Urteile; `--smoke` nur Training |
| `ns2-setup.mjs`, `ns2-extract.mjs` | zweiter Hindcast-Ordner `slf\hc2\` (Teil 1) |
| `report2.json`, `tables2.md` | Tabellen A–C auf 102 Feldern (Commit `d6b176d4`) |

Kein Eingriff in `src/`; typecheck, Build und Budget nicht berührt. Die Änderungen an `scripts/hindcast/cells.mjs`, `scripts/fusionfit/features.mjs`, `scripts/punktarchiv/points.mjs` sind je ein optionaler Schalter, ohne ihn unverändert.
