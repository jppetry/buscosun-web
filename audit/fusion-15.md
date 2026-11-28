# buscosun Fusion 15 — Kandidat

Stand 28.11.2026, Zweig `feat/fusion-15-mountain`. Der Kandidat hat zwei Teile:

1. **Talregel** (Engine, PAP 4): dieses Dokument, §1.
2. **Bergmessungen** (Leser, `obs/v1m`): Aufträge B4/C; Code und Kommentare im Register, dazu `scripts/obs/mountainQc.mjs` und `scripts/obs/mountain-obs.mjs`.

Beide stehen als **ein** Registereintrag n 15 in `src/pointForecast/fusion/fusionRelease.ts`. Der Wert ist aus, es ist kein Stand, und `FUSION_CURRENT` bleibt 14.

## §1 Talregel — Messung D2 und Kandidat E1

### 1.1 Frage

An Talstationen, die viel tiefer liegen als ihre Modellzelle, war buscosun Fusion in kalten Nächten weit zu kalt. Beispiel Sölden am 27.11. 21 UTC, +24 h: Vorhersage −19,9 °C, gemessen −9,5 °C. Die Zerlegung D1 zeigte zwei Ursachen:

- PAP 4 setzt eine aufsitzende Inversion (Fall C) unter den Modellboden fort.
- Die Lernstufe kühlt danach noch einmal.

D2 misst das an allen Talstationen des Prüfnetzes, je Stufe der Kette, und prüft zwei Kandidaten-Regeln nach einer vorher eingefrorenen Regel.

### 1.2 Methode (D2)

- **Version:** Register `fusion-12x` (= buscosun Fusion 13), Engine aus dem Prüfstand-Worktree `2d0eb64e`, Optionen und Tabellen des Registers (sha256 geprüft). Für T ohne Messungen, RUC und Stationsprodukt rechnet Fusion 14 dieselben Zahlen.
- **Kette nur auf dem Cube** (wie Spur R): ohne Stationsprodukt, Nowcast und Messungen.
- **Wahrheit:** W1, Temperatur am Gültigkeitsstempel.
- **Tresor:** [2024-04-01, 2025-08-31] wurde nie gelesen. Das Skript bricht ab, wenn eine Ausgabe- oder Gültigkeitszeit hineinfällt.
- **Hindcast (`C:\dev\buscosun-hindcast`):**
  - Tag-0 um 00 UTC (Vorlauf 1–2 h) in Winter 23/24 und 25/26 sowie Sommer 2023 und 2026.
  - Ab 16.06.2026 zusätzlich die Route „run“ um 00 und 12 UTC, Vorlauf 1–48 h.
  - W25/26 und S2026 liegen im Fit-Zeitraum der Lerntabelle (in-sample).
  - Der Hindcast trägt **keine Profilebenen**. PAP 4 rechnet dort immer mit Standard-Lapse, Fall C kommt nicht vor.
- **Punktarchiv (`C:\dev\buscosun-archiv`):** 14.09.–27.10.2026, ein Slot je Tag, Vorlauf 1–48 h, mit Profilebenen. Gewertet wurden 42 Ausgabetage. Schema 1 vor dem 24.09. trägt 243 von 405 Punkten.
- **Stationen:** die 365 gewerteten Stationen des Prüfnetzes.
  - dh = Stationshöhe − Median der hModEff der nächsten Zelle der Stufe 1, gemessen an der ersten Ausgabe der Spur. Für das Archiv ist das die erste Ausgabe mit allen Punkten.
  - **Tal:** dh ≤ −200 m, in den Klassen 200–400, 400–600 und > 600 m.
  - **Kontrolle:** |dh| ≤ 100 m.
- **Stufen** (Wert am Punkt):
  - Mischung = T̄ nach PAP 3, mit 6,5 K/km auf die Stationshöhe gebracht.
  - nach PAP 4
  - nach der Lernstufe
  - Ausgabe (Mittel der Verteilung)
- **Varianten** (je eigene Rechnung, über einen Lade-Hook, die Engine bleibt unverändert):
  - Standard-Lapse statt PAP 4 (= (c))
  - PAP 4 ohne Lernstufe
  - Regel (a)
  - Regel (b)
  - (a) und (b) zusammen
- **Stabilität der Zelle:** dTsfc = t2m − (t850 + 6,5 K/km · (1457 m − hModEff)). Stabil heißt < −3 K, labil > +1 K. Ohne t850 ist die Klasse „unbekannt“ (Sommer 2023 im Hindcast).
- **Selbsttest:** Mit dem geladenen Hook, aber ohne gesetzten Schalter, rechnete die Engine an 25 Stationen byte-gleich zur Engine ohne Hook.
- **Ein Prozess,** ohne die Worker des Prüfstands. Unter 3 GB freiem Speicher sichert das Skript den Stand und bricht ab. Der Lauf wurde zweimal unterbrochen (einmal von außen bei 357, einmal selbst bei 356) und vom Zwischenstand fortgesetzt.

### 1.3 Eingefrorene Regel

- **Dateien:** Die Regel steht wörtlich in `audit/fusion-15/d2/d2-regel.md`, der Freeze in `audit/fusion-15/d2/freeze.json`.
- **Hash von `freeze.json`:** `90d36d8059922092641cc51de0e3c2c79e75e455dd636e4762f08627e1b48261`, eingefroren am 28.11.2026 um 13:37:17 UTC, vor dem ersten gewerteten Lauf.
- **Geprüfte Hashes:** `freeze.json` hält die Hashes von Regeltext, `counts.json`, `groups.json`, `d2.mjs`, `hooks.mjs` und `register.mjs` sowie die Konstanten. Der Lauf hat sie bei jedem Start geprüft.
- **Urteil:** Es rechnet das Skript. `result.json` liegt daneben.

**Jans Festlegungen vor dem Einfrieren:**
- **Zeiträume:** außerhalb des Tresors.
- **Regel (a):** „Fall A unter der Basis“ (die wörtliche Fassung des Auftrags war schon Code, V-FI-15).
- **Regel (b):** Grenze 1 000 Zeilen, beibehalten, auch nachdem die Zählung sie als leer zeigte.
- **Spuren:** Hindcast und Punktarchiv.
- **(c) dazu:** Es entscheidet das Punktarchiv, der Hindcast wird nur berichtet.

**Die Regeln:**
- **(a):** Liegt h_true unter der Basis einer **aufsitzenden** Inversion (z_base ≤ h_mod_eff + 50 m), gilt Fall A: T = T̄ − Γ_eff · (h_true − h_mod_eff). Γ_eff kommt aus dem Profil, ohne brauchbares Γ gilt die Standard-Lapse. Abgehobene Inversionen und alle anderen Fälle bleiben, wie sie sind.
- **(b):** Die Lernstufe wird an einem Schritt nicht angewendet, wenn ihre Trainingszeilen in der Zelle (Stufe × dh-Klasse × Stabilitätsklasse) unter 1 000 liegen.
- **(c):** PAP 4 ist vor der Lernstufe aus (Standard-Lapse).

**Maß:**
- Differenz des MAE der Ausgabe gegen die heutige Kette, gepaart auf denselben Zeilen.
- 90 %, Block-Bootstrap über die Ausgabetage, 2 000 Ziehungen, Saat 20261128.
- „Trägt“ heißt: Die Obergrenze des Tal-Intervalls liegt unter 0, und die Kontrolle ist im Schätzwert höchstens +0,02 K schlechter.

### 1.4 Ergebnisse

Fehler = Vorhersage − Messung, positiv heißt zu warm. Die Werte stehen als „MAE (Bias)“ in K.

**Talstationen**

| Spur | Anzahl | 200–400 m | 400–600 m | > 600 m | Land | dh |
|---|---|---|---|---|---|---|
| Hindcast | 64 | 26 | 18 | 20 | CH 33 · AT 29 · DE 2 | −201 … −1 073 m, Median −451 m |
| Punktarchiv | 65 | 27 | 17 | 21 | CH 34 · AT 29 · DE 2 | Median −455 m |

Am tiefsten liegen Elm (−1 073 m), Vicosoprano (−961 m), Andeer (−917 m), Quinten (−869 m), Visp (−801 m) und Piotta (−799 m).

**Fehler je Stufe, Punktarchiv Tal**

| Klasse | n | Mischung | PAP 4 | Ausgabe heute | Std-Lapse = (c) | PAP 4 ohne Lernstufe | (a) |
|---|---|---|---|---|---|---|---|
| 200–400 m | 44 439 | 1,92 (+1,31) | 1,76 (+0,47) | 1,82 (−0,34) | 1,63 (+0,49) | 1,76 (+0,47) | **1,54** (+0,16) |
| 400–600 m | 27 877 | 2,43 (+1,98) | 2,10 (+0,91) | 2,02 (−0,38) | 1,86 (+0,67) | 2,10 (+0,91) | **1,72** (+0,30) |
| > 600 m | 32 672 | 2,56 (+2,11) | 2,33 (+1,56) | 2,14 (−0,29) | **1,88** (+0,26) | 2,33 (+1,56) | 1,94 (+0,09) |
| Tal gesamt | 104 988 | 2,25 (+1,74) | 2,03 (+0,93) | 1,97 (−0,34) | 1,77 (+0,47) | 2,03 (+0,93) | **1,71** (+0,18) |
| stabil | 16 282 | – | 2,82 (+0,91) | 2,64 (−0,83) | 2,49 (+1,90) | 2,82 (+0,91) | **2,00** (+0,58) |
| neutral | 58 045 | – | 1,98 (+0,80) | 2,05 (−0,73) | 1,78 (+0,19) | 1,98 (+0,80) | **1,76** (−0,22) |
| labil | 30 661 | – | 1,70 (+1,18) | 1,48 (+0,67) | **1,37** (+0,23) | 1,70 (+1,18) | 1,47 (+0,70) |
| 00–03 UTC | 14 368 | – | 2,27 (+0,66) | 2,50 (−1,62) | 1,96 (+0,15) | 2,27 (+0,66) | **1,92** (−0,63) |
| 12–15 UTC | 13 854 | – | 1,56 (+0,90) | 1,46 (+0,74) | **1,29** (+0,19) | 1,56 (+0,90) | 1,44 (+0,77) |
| Vorlauf 1–2 h | 4 960 | 2,17 | 2,17 (+0,55) | 2,56 (−1,84) | 1,89 (+0,02) | 2,17 (+0,55) | 1,89 (−0,80) |
| Vorlauf 25–48 h | 48 158 | – | 2,07 (+1,06) | 1,94 (−0,11) | 1,82 (+0,53) | 2,07 (+1,06) | **1,76** (+0,26) |

Im Hindcast ist Mischung = PAP 4, weil es keine Profile gibt. Die Lernstufe senkt den Tal-MAE dort:
- W23/24: 2,79 → 2,31
- S2023: 1,80 → 1,40
- W25/26: 3,13 → 2,41
- S2026: 1,79 → 1,52

In stabilen Winternächten ist das Tal vor der Lernstufe +3,9 bis +4,1 K zu warm, danach +1,3 bis +1,4 K.

**Fall C (nur im Punktarchiv)**

Fall C tritt an 23,4 % der Tal-Schritte auf (24 567 von 104 988) und an 39,3 % der Kontroll-Schritte.

| Punktarchiv | Schritte | PAP 4 | PAP 4 mit Fall A | Ausgabe heute | Ausgabe mit (a) |
|---|---|---|---|---|---|
| Tal, aufsitzend (Pool im Mittel 72 m) | 19 428 | 2,53 (−1,01) | 2,39 (+1,79) | **3,27 (−2,73)** | **1,86 (+0,05)** |
| Tal, abgehoben | 5 139 | 2,26 (+1,48) | unverändert | 2,00 (+0,01) | unverändert |
| Kontrolle, aufsitzend | 77 079 | 1,29 (−0,16) | 1,20 (+0,22) | 1,32 (−0,25) | 1,20 (+0,12) |

**Training der Lernstufe (t1) und was sie zurückgibt**

| Zelle | Trainingszeilen | E im Training | addiert / nötig, Hindcast | addiert / nötig, Punktarchiv |
|---|---|---|---|---|
| −400 … −200 m, stabil | 205 028 | −2,04 | −1,26 / −2,22 | −1,33 / −0,52 |
| −600 … −400 m, stabil | 72 386 | −2,77 | −1,98 / −2,72 | **−2,05 / −0,86** |
| < −600 m, stabil | 23 009 | −2,59 | −2,71 / −2,26 | **−3,00 / −1,88** |

- E = Messung − Wert nach PAP 4 im Training (`cases/v1`, 40,4 Mio. Zeilen, 2025-09 … 2026-09). Die Zählung steht in `counts.json`.
- „Nötig“ heißt Messung minus Wert nach PAP 4 im gewerteten Lauf.
- Alle Trainingszeilen sind Fall „std“, weil dem Hindcast die Profile fehlen.
- Im Hindcast, also mit dem Eingang, auf dem die Lernstufe gelernt hat, passt die Größe der Korrektur. Im Punktarchiv bekommt sie einen Wert, den PAP 4 schon abgekühlt hat, und kühlt in stabiler Lage 1,1–1,2 K zu viel. Das ist ein **Bruch zwischen Training und Betrieb**, die wahrscheinliche Ursache des Talfehlers.

**Kontrollgruppe (|dh| ≤ 100 m, 241 Stationen)**

| Spur | Mischung | Ausgabe heute | (a) | (c) |
|---|---|---|---|---|
| Punktarchiv | 1,00 (+0,04) | 1,02 (+0,08) | 0,99 (+0,15) | 1,00 (+0,14) |
| Hindcast W23/24 · W25/26 (00 UTC, 1–2 h) | 0,74 · 0,70 | 0,78 · 0,83 | = heute | = heute |
| Hindcast S2023 · S2026 | 0,89 · 1,13 | 0,89 · 1,11 | = heute | = heute |

**Urteil des Skripts**

Differenz im MAE der Ausgabe, 90-%-Intervall:

| Regel | Tal Punktarchiv (42 Tage, n 104 988) | Kontrolle Punktarchiv (n 403 648) | Tal Hindcast (365 Tage, nur berichtet) | Urteil |
|---|---|---|---|---|
| (a) | **−0,260** (−0,288 … −0,233) | −0,024 (−0,026 … −0,021) | 0 | **trägt** |
| (b) | 0 | 0 | +0,010 (+0,007 … +0,013) | trägt nicht |
| (a)+(b) | −0,260 | −0,024 | +0,010 | trägt (wegen (a)) |
| (c) | **−0,204** (−0,251 … −0,150) | −0,019 (−0,026 … −0,013) | 0 | **trägt** |

**Korrektur zu (b):** Vor dem Einfrieren hieß es, (b) greife nirgends. Das gilt nur für das Punktarchiv. Im Hindcast hat (b) 56 399 Schritte ohne Stabilitätsklasse übersprungen, weil es für diese Zellen keine Trainingszeilen gibt: ganz Sommer 2023 (kein t850) und 1 192 Schritte aus W23/24. Am Urteil ändert das nichts.

### 1.5 Grenzen

- Das Punktarchiv deckt nur den Herbst ab (14.09.–27.10.), mit einem Slot je Tag um 23/00 UTC. Ein Winter mit Profilen fehlt; das Archiv trägt ihn ab Dezember.
- Der Hindcast hat keine Profile. (a) und (c) wirken dort nicht, er entscheidet nichts.
- Im Hindcast wird der Winter nur mit Vorlauf 1–2 h um 01–02 UTC gemessen.
- W25/26 und S2026 sind in-sample für die Lernstufe.
- Gemessen ist nur der MAE des Mittels, kein CRPS und keine Spanne.
- Die Kette lief ohne Stationsprodukt, Anker und Messungen; das Produkt im Browser rechnet mit ihnen.
- Kein Prüfstand-Urteil. Spur P hat diese Regel nie gesehen.

### 1.6 Nebenbefund: die Lernstufe an flachen Stationen in Winternächten

An den Kontrollstationen (|dh| ≤ 100 m) hilft die Lernstufe kaum. In den Winternächten des Hindcasts (00 UTC, Vorlauf 1–2 h) macht sie den Fehler sogar größer, obwohl W25/26 im Fit-Zeitraum liegt:

- W23/24: 0,74 → 0,78
- W25/26: 0,70 → 0,83, in stabiler Lage 0,76 → 0,90 (Bias +0,17 → −0,35)

Sie kühlt dort, wo vor ihr fast kein Fehler war. Im Sommer ist das ±0,02 K, im Punktarchiv 1,00 → 1,02. Diese Messung ist nicht darauf angelegt. Ob das am Merkmal dTsfc liegt, an der Zelle (dh ≈ 0, stabil) oder am Vorlauf 1–2 h, ist offen (V-F15-2).

### 1.7 Kandidat E1: die Regel (a) als Option in der Engine

**Umsetzung** (Jans Wort für diese eine Änderung in PAP 4, 28.11.):
- `VerticalInput.seatedCaseA` in `fusion/vertical.ts`: eine Zeile nach `surfaceBased`, wörtlich der D2-Hook.
- `FuseCubeOptions.valleyCaseA` reicht die Option über `applyVertical` durch. Voreinstellung aus.
- `CubeIo.valleyCaseA`: `?valley=1` schaltet zum Testen an, `?valley=0` ist der Rückfall, sobald der Stand an ist. Er steht im Cache-Schlüssel (`vca` / `vca0`).

**Register n 15:**
- Option `valleyCaseA`, Wert `FUSION15_VALLEY_CASE_A = false`, Rückfall `io: valleyCaseA` (`?valley=0`, Label „Talregel per Schalter aus“).
- Zweiter Teil `reader: { key: 'obsMountain', value: FUSION15_OBS_MOUNTAIN, flag: '?mtn=0' }`. Ist der Stand an, setzt `fusionStageIo()` dafür `CubeIo.obsMountain: true`. `?mtn=0` nimmt nur die Bergmessungen zurück, `?mtn=1` schaltet sie zum Testen an.
- Jeder Teil hat damit seinen eigenen Rückfall. `FUSION_CURRENT` bleibt 14.

**Beweis, Option aus:**
- **Identitätslauf aus C4** (`verify-fusion12-identity.mjs --base=C:/dev/buscosun-web-wt/e1-base`, Basis = Verzweigungspunkt `2b64074b`): 17/18. Die drei Archivtage und der Hindcast sind byte-gleich zur Basis, mit denselben Hashes wie in C4 (`8fa2ef683ce8`, `e8c94a8e1610`, `5ff066b179f2`, `4f2b70a51c94`). Rot ist wie in C4 nur die Strukturprüfung „die Basis trägt den Leser nicht“; seit Fusion 12 tragen ihn beide.
- `verify:pv-cube`: 453/453 auf Kandidat und Basis, Ausgabe zeilengleich bis auf Laufzeiten und Reihenfolge.
- `verify:fusion-release`: 33/33 (Basis 33/33).
- `verify:obs-reader`: 71/71.

**Beweis, Option an:** Der Punktarchiv-Teil von D2 wurde mit der echten Engine dieses Zweigs neu gewertet (`audit/fusion-15/e1/rescore.mjs`, Ergebnis `rescore.json`):
- **Gleiche Grundlage:** dieselben Tage, Gruppen und Wahrheit, derselbe Bootstrap und dieselbe eingefrorene Regel. Das Skript prüft den Hash `90d36d80…` und die Dateien.
- **Drei Rechnungen je Station und Ausgabe:**
  - Option aus
  - `FuseCubeOptions.valleyCaseA: true`
  - der D2-Hook wörtlich bei Option aus

  Ein Lade-Abgriff liest nur Mischung und PAP 4 für den Zeilenfilter von D2 und ändert keinen Wert.

| | E1, echte Engine | D2, Hook | |
|---|---|---|---|
| Tal, Differenz im MAE | −0,260424 (−0,2882 … −0,2326), n 104 988, 42 Tage | −0,260424 (−0,2882 … −0,2326), n 104 988 | gleich |
| Kontrolle | −0,023641 (−0,0263 … −0,0209), n 403 648 | −0,023641 (−0,0263 … −0,0209), n 403 648 | gleich |
| Tagessummen \|Fehler\| (heute, (a)) | 42/42 Tage gleiche Zeilenzahl, größte Abweichung 0 | | |
| Option gegen Hook, je Schritt (Verteilung T, Td, Wind, …) | 0 von 543 828 Schritten verschieden | | |
| Option gegen aus | 101 659 Schritte verschieden, 103 755 Schritte mit aufsitzendem Fall C | | |

Die Differenzen stimmen nicht nur auf drei Stellen, sondern exakt überein. Auch die Ausgabe ohne Option ist an jedem Tag gleich zur Engine von D2 (`fusion-12x`). Damit ist der Zusatz von D2 „Fusion 14 rechnet dieselben Zahlen“ für diesen Zweig belegt.

MAE der Ausgabe ohne → mit Option: 200–400 m 1,819 → 1,536 · 400–600 m 2,019 → 1,720 · > 600 m 2,141 → 1,944 · Kontrolle 1,017 → 0,993.

**Sölden, See im Paznaun, Ginzling** (Lauf 26.11. 21 UTC, gültig 27.11. 21 UTC, +24 h; Kette wie D1 mit Messungen und Anker, `CubeIo.valleyCaseA`):

| Punkt | gemessen | PAP 4 aus → an | Eingang Lernstufe aus → an | Lernstufe aus → an | Ausgabe aus → an |
|---|---|---|---|---|---|
| Sölden (1 349 m, dh −730 m) | −9,5 | C −16,00 → A −10,98 | −20,74 → −15,72 | −20,44 → −15,38 | **−19,92 → −14,86** |
| See im Paznaun (1 029 m, dh −725 m) | −4,4 | A (unverändert) | −12,53 | −11,66 | −11,26 → −11,63 |
| Ginzling (989 m, dh −349 m) | −3,2 | C abgehoben (unverändert) | −9,48 | −8,37 | −8,02 → −8,02 |

- **Sölden:** Die Inversion 1 938–1 992 m (2,42 K) sitzt auf, die Regel greift. Der Fehler halbiert sich von −10,4 auf −5,4 K. Den Rest erklärt die zu kalte Mischung und die Lernstufe (Bruch zwischen Training und Betrieb, §1.4).
- **See im Paznaun:** Bei +24 h ist es Fall A, die Regel greift dort nicht. Sie greift aber zur Zeit der Messung: +0 h ist Fall C, mit (a) −6,39 statt −8,61 °C. Der Anker sieht dann einen kleineren Versatz (0,18 statt 2,47 K) und hebt die Kurve weniger. +24 h wird 0,37 K kälter (V-F15-4).
- **Ginzling:** Die Inversion ist abgehoben und bleibt unverändert.

**typecheck, build, budget:** typecheck grün, build grün (281/281 im Nachlauf). budget: alle Grenzen eingehalten, totalJs 2 120,3 / 2 121 KB (C4: 2 120), eagerJs 116,2 / 117 KB, largestChunk 278,4 / 302 KB.

### 1.8 Befunde

- **V-F15-1 Bruch zwischen Training und Betrieb der Lernstufe:**
  - Befund: Sie ist nur auf Eingängen mit Standard-Lapse gefittet, im Betrieb kommt PAP 4 mit Profil. (a) und (c) umgehen das.
  - Sauber wäre ein Nachfit mit Profilebenen, also Fälle aus dem Punktarchiv statt aus dem Hindcast.
  - Mehrwert: Die Lernstufe korrigiert dann die Kette, die wirklich läuft.
- **V-F15-2 Lernstufe an flachen Stationen in Winternächten** (§1.6):
  - Befund: Sie macht den Fehler dort größer.
  - Nächster Schritt: an den Winterwochen mit Profil nachmessen, ab Dezember im Archiv.
- **V-F15-3 Regel (b) und „unbekannte“ Stabilität:**
  - Befund: Eine Zelle ohne t850 hat keine Trainingszeilen.
  - Falls (b) je wieder aufgegriffen wird, braucht „unbekannt“ eine eigene Regel.
- **V-F15-4 Wechselwirkung mit dem Anker:**
  - Befund: (a) ändert den Modellwert zur Zeit der Messung und damit den Versatz des Ankers (Paznaun).
  - D2 lief ohne Anker. Erst eine Messung mit Anker, also Spur P oder das Archiv mit Messungen, zeigt den Gewinn im Produkt.

### 1.9 Belege

- **`audit/fusion-15/d2/`:**
  - Regeltext, `freeze.json` (sha256 `90d36d80…`), `counts.json`, `groups.json`
  - `d2.mjs` und `hooks.mjs` (das Mess-Skript und der Lade-Hook) samt `register.mjs`, Hashes wie im Freeze
  - `result.json` mit dem Urteil und allen Summen, `report.mjs` (die Tabellen)
- **`audit/fusion-15/e1/`:**
  - `rescore.mjs`, `tap.mjs`, `register.mjs` und `rescore.json` (Neuwertung mit der echten Engine)
  - `decomp-e1.mjs`, `tap-hooks.mjs`, `tap-register.mjs`, dazu `decomp-v0.log` und `decomp-v1.log` (Sölden, Paznaun, Ginzling aus und an)
  - `ident.log` (Identitätslauf)
- **Aufrufe:** jeweils im Kopf der Skripte. Sie lesen `C:\dev\buscosun-hindcast`, `C:\dev\buscosun-archiv` und den Prüfstand nur.
- **Hash-Prüfung (E2):** `node audit/fusion-15/e1/rescore.mjs --check --freeze=90d36d80…` prüft `freeze.json` und alle sechs eingefrorenen Dateien.
  - Gehasht wird der Text mit CRLF → LF, wie bei den eingefrorenen Regeln des Gletscher-Schneemodells.
  - `d2.mjs` ist selbst eingefroren und hasht byteweise; seinen Check kann ich nicht ändern, ohne den Freeze zu brechen. Deshalb hält `.gitattributes` (`audit/fusion-15/d2/** -text`) die D2-Dateien bei jedem Checkout LF.
  - Der Lauf von `rescore.json` lief mit der Fassung vor E2, deren Hash im Feld `script` steht. E2 hat nur das Hashen und `--check` geändert.

### 1.10 Offen (Jan)

- Ob der Kandidat ein Stand wird, ob er vorher einen Winter mit Profilen sehen soll, und wie die Spur-P-Abnahme aussieht.
- (a) oder (c), oder ein Nachfit der Lernstufe (V-F15-1).
- Ob der Bergmessungen-Teil getrennt gemessen wird.

## §2 Beide Teile zusammen, mit Messungen wie im Browser (E2)

**Aufbau:** Der Test von D0 wurde für vier Varianten wiederholt:
- **Fusion 14:** buscosun Fusion 14 wie heute.
- **Berg:** nur die Bergmessungen (`CubeIo.obsMountain: true`).
- **Tal:** nur die Talregel (`CubeIo.valleyCaseA: true`).
- **beide:** beide Teile zusammen.

**Gerechnet:**
- Lauf 26.11.2026 21:10 UTC, Kette wie im Browser: Messungen aus `obs/v1` und, je nach Variante, `obs/v1m`, Anker, Stationsprodukt und Nowcast.
- An den 106 zurückgehaltenen Bergstationen (`held.json`, nie im Produkt), mit ihren eigenen Koordinaten und ihrer Höhe als h_true (die Geländeform bleibt aus dem DEM).
- **Wahrheit:** +0 h aus `held.json` (Ablesungen 20:30 UTC); +6, +12 und +24 h aus den archivierten Stationsdateien nach denselben Prüfregeln (`buildMountainObs`, Fenster 26 h, ±30 min um die volle Stunde).
- **Paarung:** Eine Station zählt in einem Vorlauf nur, wenn alle vier Varianten und die Messung da sind.
- **dh:** Stationshöhe − Median der hModEff der nächsten t1-Zelle, wie in D2. Er wird über einen Lese-Abgriff an der Engine gelesen, der keinen Wert ändert.
- **Skript:** im Scratchpad (`d0four.mjs`), nur lesend. Fusion 14 und „Berg“ ergeben dieselben Zahlen wie in D0.

**+48 h ist noch nicht messbar:** Die Vorhersage gilt am 28.11. um 21:10 UTC. Zum Zeitpunkt des Laufs (28.11. 17:15 UTC) gab es diese Messung noch nicht, der Slot `2026112821` fehlt im Archiv.

Jede Zelle zeigt MAE/Bias in K (Vorhersage − Messung) in der Reihenfolge Fusion 14 · Berg · Tal · beide, mit n gepaarten Stationen. Die Spalte +48 h ist weggelassen, weil es für sie noch keine Messung gibt.

| Gruppe | +0 h | +6 h | +12 h | +24 h |
|---|---|---|---|---|
| alle | 103: 1,60/+0,62 · 1,15/+0,26 · 1,59/+0,63 · **1,13**/+0,28 | 101: 2,61/−0,50 · 2,50/−0,63 · 2,55/−0,43 · **2,44**/−0,56 | 101: 2,15/−0,27 · 2,13/−0,29 · 2,15/−0,21 · **2,13**/−0,23 | 98: 2,24/−0,14 · 2,15/−0,28 · 2,21/−0,10 · **2,12**/−0,24 |
| 500–1000 m | 6: 1,01 · 0,84 · 1,01 · 0,84 | 6: 1,55 · 1,53 · 1,55 · 1,53 | 6: 1,40 · 1,40 · 1,40 · 1,40 | 6: 2,51/−2,42 · 2,45 · **1,84**/−1,75 · **1,78**/−1,74 |
| 1000–1500 m | 12: 1,03 · 0,80 · 0,92 · **0,70** | 11: 3,17/−3,17 · 3,12 · 2,83 · **2,77**/−2,77 | 11: **1,05** · 1,05 · 1,19 · 1,19 | 11: 2,62 · 2,62 · 2,66 · 2,65 |
| 1500–2000 m | 20: 1,50 · 1,16 · 1,50 · 1,16 | 20: 2,15 · 2,02 · 2,02 · **1,88** | 19: **2,14** · **2,11** · 2,18 · 2,15 | 18: 1,95 · **1,79** · 1,99 · 1,82 |
| 2000–2500 m | 41: 1,30 · 0,96 · 1,30 · 0,96 | 40: 2,23 · 2,20 · 2,23 · 2,20 | 41: 2,19 · 2,19 · 2,14 · 2,13 | 39: 2,08 · 2,08 · 2,08 · 2,08 |
| 2500–3000 m | 17: 2,38/+2,06 · **1,53**/+0,90 · 2,38 · 1,53 | 17: 3,76 · 3,54 · 3,76 · 3,54 | 18: 2,87 · 2,84 · 2,87 · 2,84 | 17: 2,45 · 2,28 · 2,45 · 2,28 |
| 3000–3500 m | 7: 3,26/+3,26 · **2,13**/+2,13 · 3,26 · 2,13 | 7: 3,34 · 3,00 · 3,34 · 3,00 | 6: 2,50 · 2,46 · 2,50 · 2,46 | 7: 2,50 · 2,16 · 2,50 · 2,16 |
| dh < −200 m | 22: 1,19/−0,89 · 0,82 · 1,14 · **0,76**/−0,55 | 21: 3,36/−3,18 · 3,27 · 3,05 · **2,95**/−2,74 | 21: **1,49**/−0,98 · 1,48 · 1,59 · 1,58/−0,75 | 20: 2,84/−2,15 · 2,71 · 2,69 · **2,57**/−1,83 |
| \|dh\| ≤ 200 m | 28: 0,92/−0,28 · **0,80**/−0,43 · 0,92 · 0,80 | 27: **2,02** · 2,04 · 2,02 · 2,04 | 27: 2,06 · 2,06 · **1,97** · 1,98 | 27: **1,83**/−1,05 · 1,90/−1,10 · 1,83 · 1,90 |
| dh > +200 m | 53: 2,14/+1,72 · **1,47**/+0,99 · 2,14 · 1,47 | 53: 2,61 · 2,44 · 2,61 · 2,44 | 53: 2,46 · 2,43 · 2,46 · 2,43 | 51: 2,22/+1,13 · 2,07/+0,84 · 2,22 · 2,07 |

**Verteilung von dh** an den 106 Stationen: 22 unter −200 m, 28 innerhalb ±200 m, 56 über +200 m (Median +261 m, −882 … +1 071 m). Die Bergstationen liegen meist ÜBER ihrer Zelle.

**Wo die Teile wirken** (Stationen mit anderem Wert als Fusion 14, je Vorlauf +0/6/12/24/48 h):
- Berg: 104/99/90/100/99
- Tal: 2/5/4/3/1
- beide: 105/102/92/102/100

**Sie addieren sich.** Die Änderung von „beide“ gegenüber Fusion 14 ist an jeder Station die Summe der beiden Einzeländerungen; die größte Lücke beträgt 0,01 K (+6 h), sonst 0,00. Sie überlappen kaum, weil sie an verschiedenen Stationen greifen:
- Die Bergmessungen helfen vor allem den hohen Stationen über ihrer Zelle bei +0 h (dh > +200 m: 2,14 → 1,47; 3 000–3 500 m: 3,26 → 2,13).
- Die Talregel greift nur an den wenigen Talstationen mit aufsitzender Inversion. Dort hilft sie bei +6 und +24 h (dh < −200 m: 3,36 → 3,05 und 2,84 → 2,69; 500–1 000 m bei +24 h: 2,51 → 1,84).

**Wo sie gegeneinander arbeiten:** Bei +12 h ist die Talregel unter −200 m etwas schlechter (1,49 → 1,59), mit der Erwärmung der Mittagszeit: Bias −0,98 → −0,77. In beiden Fällen ist das das Talglied. Bei ±200 m und +24 h ist das Bergglied etwas schlechter (1,83 → 1,90). Gegenseitig heben sie sich nirgends auf.

**Grenzen:**
- Ein Lauf, eine Wetterlage: eine kalte Inversionsnacht Ende November.
- 106 Stationen, davon nur 22 unter ihrer Zelle. Die Talregel wirkt dort an 1–5 Stationen.
- Wahrheit sind Bergstationen auf Fels oder Grat, keine Talstationen des Prüfnetzes.
- +48 h ist noch nicht messbar.
- Kein Intervall: Das ist ein erster Blick, kein Urteil.
