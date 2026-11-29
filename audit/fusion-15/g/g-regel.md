# Fusion 15 G — eingefrorene Regel (Straßenwetter-Lufttemperatur als dritter Teil)

Eingefroren am 29.11.2026, vor jeder Rechnung. Der Hash steht in `freeze.json`; geprüft wird der Inhalt mit LF-Zeilenenden
(CRLF → LF vor dem Hash), wie bei den anderen eingefrorenen Dateien. Das Skript `g1.mjs` prüft den Hash, bevor es rechnet.

## G1 Versatz (Schritt 1)

- **Daten.** Straßenarchiv `buscosun-archiv/road/v1/<Tag>/{00,12}.json.gz`, Tage 2026-10-13 … 2026-10-26: die letzten
  14 vollen Tage, für die das Archiv (endet 28.10.) und W1 (endet 26.10.) beide da sind. Für die Bewertung nur volle Stunden
  (W1 ist stündlich); die Prüfungen Q3/Q4 laufen auf der 15-min-Reihe.
- **Wahrheit.** W1 (`buscosun-pruefstand/wahrheit/W1`), `t` und `td` am Stempel, nur Stationen des Prüfnetzes P1 mit `country: DE`.
- **Paar.** SWIS-Station (Katalog `road/v1/static/stations.json`: `lat`, `lon`, `h`) ↔ die nächste DE-Station von W1 mit
  Abstand ≤ 5 km und |Δh| ≤ 50 m.
- **Prüfkette je Wert (ta; fällt ta, fällt td mit):**
  - Q0 harte Regeln einschließlich Nachbarband V-AW-62: wie veröffentlicht — Archiv und Produkt tragen nur Werte, die
    `validateRoadSlot` durchgelassen hat.
  - Q1 Nachbarband der Luft: `roadNeighbourStat(me, alle Stationen des Slots, 'ta')`; |ta − med| > thr ⇒ verworfen. Ohne
    Nachbarn (< 3) bleibt der Wert.
  - Q2 V-FB-6: eine Station fällt ganz weg, wenn im Mittel |rs − ta| > 6 K über alle Slots des Fensters mit beiden Werten
    (mindestens 48 solcher Slots).
  - Q3 konstant: ta über ≥ 4 h unverändert (|Δ| ≤ 0,011 K, Lücken ≤ 1 h zwischen zwei Werten erlaubt) ⇒ jeder Wert des Laufs
    verworfen.
  - Q4 Sprung: |ta − letzter gültiger Wert| > 8 K je 15 min (`ROAD_JUMP_K`, höchstens 4 Slots zurück) ⇒ verworfen.
  - Q5 td > ta + 0,5 K (`ROAD_DEW_ABOVE_AIR_K`) ⇒ nur td verworfen.
- **Zurückgehaltenes Fünftel.** sha256(`'g-swis:' + id`), die ersten 4 Byte als uint32 (big-endian), mod 5 == 0 ⇒ zurückgehalten:
  nie im Fit, nie in `obs/v1r/latest.json`, nur in `held.json`.
- **Versatz.** Je 3-h-Fenster b (UTC-Stunde div 3): off_b = Mittel (ta − t_W1) über die Paare der nicht zurückgehaltenen
  Stationen nach der Prüfkette; mit n_b < 200 ist off_b = 0. Gerundet auf 0,01 K. Korrigiert: t = ta − off_b (Fenster der
  Stunde des Messstempels). td bleibt unkorrigiert.
- **Bericht.** Je Fenster Bias und MAE roh und korrigiert, getrennt für den Fit (behaltene Stationen) und das
  zurückgehaltene Fünftel; Anteil |ta − t| > 3 K; td Bias und MAE; Vergleich mit §3.4 (dort ohne Prüfkette: n 12 882,
  Bias +0,21 K, MAE 0,60 K, 1,3 % über 3 K).

## G4 Test (Schritt 4)

- **Starts.** Schnappschüsse des Daten-Repos (flacher Klon, nur gelesen): Nacht 28.11. 23:49 UTC, Mittag 29.11. ≈ 12:12 UTC,
  Abend 29.11. ≈ 18:12 UTC; der Motor rechnet mit `nowMs` = Abrufzeit des Schnappschusses, t0 = volle Stunde davor.
- **Vorläufe.** 0, 6, 12, 24 h.
- **Varianten.** Fusion 14 · mit Straßentemperatur (`CubeIo.obsRoad`) · mit Straße und Berg (`obsRoad` + `obsMountain`).
- **Zurückgehaltene DE-Stationen von obs/v1.** sha256(`'g-dwd:' + id`) mit der Produkt-Id (`de:00011`), uint32 big-endian mod 5 == 0,
  unter den DE-Stationen mit Temperatur in `latest.json` des Schnappschusses. Sie werden für ALLE Varianten aus `obs/v1`
  (Katalog und `latest.json`) entfernt.
- **Wahrheit.** DE-Fünftel: `t` der 10-min-Reihe `obs/v1/series/dwd10.json` am Stempel t0 + Vorlauf. SWIS-Fünftel: ta aus
  `road/v1/h24/<Gruppe>/` am Stempel, mit Q1 (alle Stationen des Slots), Q3, Q4, Q2 aus der Liste von G1, korrigiert mit off_b.
  Gesammelt aus allen späteren Abrufen (Reihen 26 h bzw. 24 h).
- **Gelände.** Höhe = Stationshöhe (wie D0), Form aus dem DEM am Ort.
- **Auswertung.** MAE und Bias (Vorhersage − Messung) mit n je Vorlauf und Variante; gepaart (ein Paar zählt nur, wenn alle
  drei Varianten und die Wahrheit da sind). Aufgeteilt nach Höhe (500-m-Stufen), Tal (dh < −200 m gegen die t1-Zelle) und
  Abstand zur nächsten behaltenen DE-Station von obs/v1 mit Temperatur (< 5, 5–10, > 10 km); getrennt für das DE- und das
  SWIS-Fünftel.
