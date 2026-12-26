# Ladezeit der Feature-Karten: Ziel 2 Sekunden (L2S)

> **Stand 2026-12-26, gebaut und mit dem Push live.** Jans Auftrag: „alle einzelnen Feature-Karten … innerhalb von 2 Sekunden
> fertig geladen, egal auf welchem Endgerät“. Messgerät: `scripts/perf-ready.mjs` (echter Grafikchip, kalter Cache, je Lauf ein
> neuer Browser; „Handy“ = Fast 4G und vierfach gebremster Prozessor).

## §0 Ergebnis

- **Die Seite ist nach rund 2 s offen**, am PC wie am gebremsten Handy (Handy: 2,0–2,9 s). Vorher blieb das Ladebild bis zu 20 s stehen.
- **Vollständig** (Daten und ganze Grundkarte) ist sie am PC im lokalen Build meist nach 1,8–3,0 s, live beim ersten Besuch nach 2,3–5,7 s. **Das Ziel „alles in 2 s“ ist damit nicht erreicht.**
- **Am Handy über 4G ist 2 s für alles nicht erreichbar**: je Karte 2,3–4 MB, davon Grundkarte 1,2 MB. Vollständig nach 3,3–5,0 s.
- Der allererste Besuch auf einem Gerät übersetzt zusätzlich die Grafikprogramme (Wind am PC 3,5 statt 1,8 s).

## §1 Messwerte (ms)

„Vorher“ = Live-Seite am 26.12. (Ladebild weg und Daten da). „Offen“ = Ladebild weg. „Vollständig“ = zusätzlich Grundkarte fertig
gezeichnet; das ist strenger als „vorher“. Nachher = lokaler Build unter der Live-Adresse. Wind, Autobahn, Niederschlag und See am PC:
Median aus 3 Läufen; alle anderen Werte sind Einzelläufe und schwanken.

| Karte | PC vorher | PC offen | PC vollständig | Handy vorher | Handy offen | Handy vollständig |
|---|---|---|---|---|---|---|
| Wind | 4803 | ≤ 1812 | 1812 | 5703 | 2452 | 3522 |
| Temperatur | 8560 | ≤ 1817 | 1817 | 11602 | 2154 | 4541 |
| Niederschlag | 4307 | 1814 | 2476 | 6823 | 2184 | 3826 |
| Regenradar | > 20000 | 2103 | 2461 | > 20000 | 2035 | 4207 |
| Warnungen | 2842 | ≤ 1780 | 1780 | 4098 | 2125 | 3348 |
| Brandradar | 7651 | 1812 | 3700–7000 | 9658 | 2116 | nicht gemessen |
| Autobahn | 4117 | 1925 | 2510 | 4844 | 2219–2923 | 4422 |
| Seewetter | 5177 | 2022 | 3036 | 6964 | 2900 | 4008 |
| Gletscher | 6035 | 1809 | 4509 | 6945 | 1976 | 4416 |
| Globus | 5535 | 2061 | 2774 | 9531 | 2250 | 4006 |

### Live nach dem Deploy (`679299a8`, 26.12. 16 Uhr)

„Erster Besuch“ = neuer Browser ohne übersetzte Grafikprogramme, PC Median aus 3 Läufen, Handy 1 Lauf. „Weiterer Besuch“ = Median
aus 3 Läufen im selben Browser, Datencache leer. Je Zelle: offen / vollständig.

| Karte | PC, erster Besuch | PC, weiterer Besuch | Handy, erster Besuch |
|---|---|---|---|
| Wind | 3200 / 5656 | 2814 / 4071 | 2298 / 5040 |
| Temperatur | 1899 / 2726 | – | 2052 / 3404 |
| Niederschlag | 1976 / 3570 | – | 2303 / 4017 |
| Regenradar | 1971 / 3871 | 1825 / 2894 | 2236 / 4300 |
| Warnungen | 1826 / 2296 | – | 2189 / 3266 |
| Brandradar | 1859 / 2407 | – | 2065 / 3282 |
| Autobahn | 2481 / 4245 | 1879 / 2653 | 1972 / 4009 |
| Seewetter | 2848 / 3994 | 2023 / 3002 | 2166 / 4609 |
| Gletscher | 1983 / 4247 | – | 1946 / 4997 |
| Globus | 2277 / 3753 | – | 1961 / 3634 |

Live ist also langsamer als der lokale Build; die Windkarte am PC lief als erste Seite des Browsers und trägt dessen Verbindungsaufbau
mit (Antwort im Browser 1,0–2,2 s, mit `curl` 0,15–0,4 s).

Atmosphäre, Touren und Archiv lagen schon vorher unter 2 s (PC 1,0–1,4 s, Handy 1,3–1,9 s).

## §2 Ursachen

- **D-L2S-1** Das Ladebild wartete auf jedes Detail (alle Kacheln, Ortsnamen, zweite Datenebenen), nicht auf die Karte.
- **D-L2S-2** Alles lief nacheinander: Seite, Programm, Stil, Kachelverzeichnis, Kacheln; ebenso Datenindex und erstes Bild.
- **D-L2S-3** Ebenen, die Grafikprogramme übersetzen, hielten die ersten Kachelabrufe auf.
- **D-L2S-4** Temperatur lud das Gelände als viele Kacheln und rechnete es im Browser um.
- **D-L2S-5** Globus: Umrisse mit 2,4 MB, Wetterdaten über einen langsamen Umweg in mehreren Runden.

## §3 Maßnahmen

- **L2S-1** Das Ladebild geht, sobald Daten und Grundkarte da sind, spätestens 1,8 s nach dem Aufruf. Was dann noch fehlt, zeigt ein
  kleiner Hinweis „Karte lädt …“ / „Daten laden …“ (`router/usePageCover.ts`, `AppLoader.tsx`). Fehlendes bleibt also sichtbar.
- **L2S-2** Stil, Kachelverzeichnis, Schriften und Datenindex starten schon mit der HTML-Seite (`scripts/generate-seo.mjs`,
  `map/basemapWarm.ts`), die ersten Wetterbilder mit dem Programm (`sources/warmField.ts`). Startkacheln nur ab 768 px Breite: am
  Handy bremsten sie die Seite um rund 1 s.
- **L2S-3** Rechenintensive Ebenen kommen erst nach den ersten Kachelabrufen dazu (`map/afterFirstTiles.ts`); ein unsichtbarer
  Platzhalter hält ihre Stelle in der Reihenfolge.
- **L2S-4** Fertiges Höhenbild für die Temperatur (`public/dem/`, `scripts/build-dem-image.mjs`, `sources/demImage.ts`); die Kacheln bleiben Rückfall.
- **L2S-5** Globus-Umrisse auf 2 Nachkommastellen gerundet (rund 1 km; 2,4 → 1,3 MB), früher Start (`globe/globeWarm.ts`).
- **L2S-6** Autobahn: Ausschnitt der Strecke sofort statt nach dem Laden der Deutschlandkarte.

Keine Änderung an Shadern, Fusion, Edge Functions, Crons oder Manifesten.

## §4 Prüfungen

CI grün. Lokal rote Prüfungen liefen zusätzlich auf dem alten Stand (`d2737d31`): keine neuen Fehler. Ohne Aussage bleiben
`verify:sea-ui` und `verify:glacier-ui` (brechen im Prüfskript ab, auch auf dem alten Stand) und `verify:sea-lakes-bytes` (nach 9 min
abgebrochen); beide Seiten sind stattdessen gemessen und angesehen. `verify:repo-only` zählte das
eigene Höhenbild als Abruf an die Datenbasis; es ist dort jetzt wie die Geländekacheln ausgenommen (61/61). `eagerJs` 117 → 118 KB
(gemessen 117,5), Begründung in `budget.json`.

## §5 Offen — Entscheidung Jan

- **V-L2S-1** Grafikprogramme (Wind u. a.) verkleinern oder später übersetzen — hilft beim ersten Besuch; Eingriff in die Shader.
- **V-L2S-2** Eigene, schlanke Grundkarte statt der OpenFreeMap-Kacheln — größter Hebel am Handy (1,2 MB).
- **V-L2S-3** Am Handy zuerst ein kleines Windbild, dann das scharfe (heute 2 × 0,7 MB).
- **V-L2S-4** Feuerdaten (FIRMS) und Globus-Daten (GFS) über die eigene Pipeline statt über langsame Umwege.
- **V-L2S-5** Messung an echten Handys steht aus; alle Handywerte sind nachgestellt.
