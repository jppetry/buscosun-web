# buscosun Fusion 18 — Temperatur und Taupunkt der ersten 48 h, neu angelernt mit Wintertagen

Stand 01.01.2027. Auftrag Jan: „Ja, lernen Sie neue an und schaue dann auch nach den Ergebnissen“, danach „da hast du absolut mein Ja, Fusion 18 zu machen“. **An**, Rückfall `?ln=0` (= Fusion 17), Rückweg im Code `FUSION18_LEARNED_NEAR = 0`.

## 1. Was sich ändert

- Die Lernstufe bekommt für Temperatur und Taupunkt bis 48 h den Wert **nach** Höhenkorrektur und Höhenregel, nicht mehr den am Modellboden. Sie muss die Abnahme mit der Höhe damit nicht mehr selbst lernen.
- Gelernt an 193 Ausgabetagen vom 17.06. bis 31.12.2026 (bisher nur Sommertage), ohne die Jahresgang-Spalten.
- Die Tabelle steht als Abschnitt `near` in `point/fusion.client.json`; alle alten Abschnitte sind unverändert. Code ohne Fusion 18 übergeht den Abschnitt.
- Von 42 bis 49 h geht der Wert gleitend in die bisherige Tabelle über (`nearShare` in `src/point/fusionFit/near.ts`).
- Ab 49 h und für Wind, Böen, Wolken und Niederschlag gilt weiter Fusion 17.

## 2. Messung

Regel vor den Ergebnissen eingefroren: `fusion-winterfit/freeze-w.json`, sha256 `1560bbed…`. Gelernt bis 30.11., geurteilt an 23 ungesehenen Ausgabetagen vom 05. bis 30.12.2026. Mittlerer Fehler in K vor der Anpassung an Messungen:

| 0–48 h | Temperatur | Taupunkt |
|---|---|---|
| alle Stationen | 1,24 → **1,14** | 1,59 → **1,04** |
| mehr als 300 m unter dem Modellboden | 2,36 → **2,06** | 1,88 → 1,55 |
| 100–300 m darunter | 1,54 → 1,39 | 1,65 → 1,11 |
| ±100 m | 0,99 → 0,95 | 1,46 → 0,80 |
| 100–300 m darüber | 1,10 → 0,98 | 1,82 → 1,04 |
| 300–600 m darüber | 1,15 → 0,98 | 2,07 → 1,63 |
| mehr als 600 m darüber | 1,06 → 1,03 | 2,66 → 2,60 |
| CRPS | 0,904 → 0,829 | 1,109 → 0,758 |

- **Fremde Stationen** (fünf Gruppen, jede ohne sich selbst gelernt): Temperatur 1,24 → 1,15 K, Taupunkt 1,59 → 1,04 K.
- **Ganze Kette** mit Messungen und Stationswert (12 Dezembertage): an Stationen bleibt die Temperatur gleich (25–48 h 0,94 → 0,94), der Taupunkt wird besser (1,35 → 1,15). Ohne eigene Station Temperatur 1,24 → 1,13, Taupunkt 1,80 → 1,10 (25–48 h).
- **Frühling** (Tag-0-Daten, in den jetzigen Tabellen enthalten): Temperatur gleich, Taupunkt 1,06 → 0,93. **Sommer:** beide 0,04 K schlechter.
- **Nicht übernommen:** Temperatur und Taupunkt ab 49 h. In einzelnen Höhenbändern oder insgesamt wurden sie schlechter (Temperatur 121–240 h 2,57 → 3,26).
- Nur berichtet, nicht übernommen: Böen 0–48 h 1,89 → 1,85 m/s, 121–240 h 3,09 → 2,89; Wolken bis 120 h etwas besser, danach deutlich schlechter.

Die eingesetzte Tabelle ist danach mit allen Tagen bis 31.12. angelernt worden; für sie gibt es keine ungesehenen Tage mehr. Gegenprobe am Slot 31.12. an 405 Punkten: mittlere Änderung −0,5…+1,2 K, am meisten in tiefen Alpentälern (Elm +2,4 K, Zermatt +2,3 K, vorher im Mittel 1 K zu kalt).

## 3. Grenzen

- Ein Dezember und ein Ausgabetermin je Tag (rund 23 UTC). Vor dem Sommer nachmessen (V-WF-1).
- Kein Prüfstand-Urteil.
- Die Stationswert-Tabelle ist nicht neu angelernt (V-FH-2, zweiter Teil).

| V-… | Befund | Skizze |
|---|---|---|
| V-WF-1 | Sommer 0,04 K schlechter als die reine Sommertabelle | im Juni mit dann zwölf Monaten neu anlernen |
| V-WF-2 | Ab 49 h kennt die Tabelle nur 87–95 Sommertage | Ganzjahresdaten, siehe `fusion-ideen.md` |

Nachrechnen: `fusion-winterfit/extract.mjs` → `fit.mjs` → `judge.mjs` → `crps.mjs` → `final.mjs spatial|fit` → `real.mjs`, `plaus.mjs`; Prüfung `npm run verify:height-rule` (Abschnitt 6).
