# GW — eingefrorene Regel der Prüfung (Schritt 4)

Eingefroren vor dem ersten gewerteten Lauf. Gehasht wird dieser Text mit CRLF → LF; der Hash steht in `freeze.json`, dessen eigener Hash im Audit.

## 1 Frage

Trägt das Wetter am Gletscher mit echtem Gelände (Schalter `GLACIER_TERRAIN=shadow`), mit Messungen (`GLACIER_OBS=shadow`) oder mit beidem besser als heute (flach, ohne Messungen)? Gemessen wird die Temperatur.

## 2 Paare

- **Gletscher:** Katalog `20261120-1`, nur Gletscher auf eigenen Antworten des Laufs (Klasse A/B; C nur ohne A/B-Nachbarn der Region in 60 km), wie in `melt.mjs`.
- **Höhen:** die drei Höhen der Wetterzeile: Zunge = unterste, Oberkante = oberste Bandmitte mit Fläche, Mitte = Katalog-Median.
- **Station:** zuerst eine zurückgehaltene Bergstation (`heldBack` von `scripts/obs/mountain-obs.mjs`, nie in `obs/v1m`), die die Regel der Zuordnung erfüllt (≤ 5 km vom L1-Umriss) und INNERHALB Zunge … Oberkante liegt, die nächste zum Umriss. Sonst die Temperaturstation der GM-4a-Zuordnung (`ext.glaciers[id].t` der Zuordnungsdatei des Starts), nur wenn sie innerhalb Zunge … Oberkante liegt.
- **Je Station ein Gletscher:** der mit dem kleinsten Abstand zum Umriss, dann dem kleinsten |dz|, dann der kleineren id.
- **Gruppen:** `held` (zurückgehalten), `product` (Bergstation in `obs/v1m`), `obs-v1` (Station aus `obs/v1`).
- **Gezählt vor dem Einfrieren** (`gw-pairs.mjs`, keine Vorhersage gelesen): 71 Stationen an 71 Gletschern je Start (held 11, product 50, obs-v1 10; AT 26, CH 45; 2000–2500 m 10, 2500–3000 m 32, 3000–3500 m 28, ≥ 3500 m 1). Nur 11 zurückgehaltene Stationen erfüllen die Regel, die 51 Kandidaten-Paare fallen auf diese 11.

## 3 Starts und Vorläufe

| Start | Jetzt (UTC) | Lauf-Stunde | Cube t1 · t2 · t3 | Eingänge |
|---|---|---|---|---|
| A | 26.11. 21:10 | 21 | 2026112618 · 12 · 00 | Checkout `buscosun-data` 26.11. 22:11 (`74f77436`), `obs/v1` 21:09, `obs/v1m` Slot 20:30 (wie E2) |
| B | 28.11. 23:49 | 23 | 2026112821 · 18 · 12 | Schnappschuss „snap-night“, `obs/v1` 23:46, `obs/v1m` Slot 23:30 |
| C | 29.11. 12:13 | 12 | 2026112909 · 06 · 00 | Schnappschuss „snap-midday“, `obs/v1` 12:11, `obs/v1m` Slot 11:30 |
| D | 29.11. 18:13 | 18 | 2026112915 · 12 · 00 | Schnappschuss „snap-evening“, `obs/v1` 18:11, `obs/v1m` aus Slot 17:30 neu gebaut (`mountain-obs.mjs`) |

- **Vorläufe:** 0, 6, 24, 48 h ab der Lauf-Stunde. Gewertet wird, was zum Zeitpunkt der Wertung gemessen ist; fehlende Vorläufe werden gezählt, nie gefüllt. (+24 h und +48 h gibt es am 29.11. abends nur für Start A.)
- **„48 h“ ist Stunde 47:** Die Stundendatei und die Variantendatei tragen 48 Stunden (0 … 47). Der Vorlauf „48 h“ wird deshalb an Stunde 47 gewertet, der letzten Stunde, die beide tragen (Konstante `leads` = 0, 6, 24, 47).

## 4 Varianten

Jede Variante ist ein Lauf von `melt.mjs` mit `--only` = die Gletscher der Paare des Starts, `--always`, `--now` = Jetzt des Starts:

- **heute** = die veröffentlichte Stundendatei (`melt/wx/<lauf>/<region>.json`) des Laufs.
- **Gelände** = `--terrain=shadow --obs=off`.
- **Messungen** = `--terrain=flat --obs=shadow`.
- **beide** = `--terrain=shadow --obs=shadow`.

Die Variante wird aus `var-<region>.json` gelesen. **Prüfung nebenbei:** Die veröffentlichten Dateien der drei Läufe müssen Byte für Byte gleich sein.

**Vorhersage an der Station:** `atElevation` (snowpackcore) zwischen den drei Höhen der jeweiligen Datei, linear, ohne Extrapolation.

## 5 Wahrheit

- **Quelle:** die Messung der Station aus den Stationsslots `glacier/v1/stn/h` (beide Abschnitte), Rohwert `v.t`.
- **Zeit:** der Stempel, der dem Gültigkeitszeitpunkt am nächsten liegt, höchstens ±30 min.
- **Grenzen:** −50 … +40 °C.

## 6 Maß und Urteil

- **Fehler** = Vorhersage − Messung. Die Tabellen zeigen MAE und Bias mit n, je Variante und Vorlauf, je Land und je 500-m-Band (Stationshöhe), je Gruppe und je Start.
- **Entscheidende Zeilen:** zurückgehaltene Stationen bei jedem Vorlauf, alle anderen erst ab +6 h. Bei +0 h steht die Station selbst im Messsatz der Messungs-Varianten, sonst wäre das ein Leck.
- **Gepaarte Differenz:** ΔMAE (Variante − heute) auf denselben Zeilen.
- **Intervall:** 90 %, Bootstrap über Stationen (Cluster), 2000 Ziehungen, Saat 20261129.
- **„Trägt“:**
  - Die Obergrenze des Intervalls liegt unter 0.
  - Kein Vorlauf mit ≥ 20 Zeilen ist im Schätzwert um mehr als +0,10 K schlechter.
- **Sonst:** „trägt nicht“.
- **Teile:** Gelände, Messungen, beide (je gegen heute). Das Urteil rechnet `gw-score.mjs`.
