# buscosun Fusion 15 — Kandidat

**Seit 29.11.2026 ist buscosun Fusion 15 an** (Jans Wort, Aufgabe H; §5): Talregel + Bergmessungen. Das Straßenwetter (§4) ist Kandidat n 16, aus.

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

## §3 Bestandsaufnahme: drei weitere Quellen für buscosun Fusion 15 (F1)

Nur gelesen und gemessen, nichts unter `src/` geändert. Fusion 14 wurde wie in D0/E2 lokal gerechnet: Start 26.11. 21:10 UTC, Checkout des Daten-Repos vom 26.11. 22:11, obs/v1 daraus, ohne Schalter von Fusion 15. Fremde APIs: 14 Abrufe bei DMI (1 Stationsliste, 10 Beobachtungen, 3 Lizenzseiten, davon 2 mit 404). An die Geländekacheln (AWS) ging kein Abruf hinaus; der Lauf hat sie gesperrt.

### 3.1 Was buscosun Fusion 14 heute aus obs/v1 verankert

- **Größen:** Ankerpaare gibt es nur für t, u/v (aus ff und dd) und die Böe (`cubeSource.ts:1732`, `:1782–1791`).
  - **Feuchte wird nicht verankert.** Ein gemessener Taupunkt geht mit `obsDense` nur als Innovation in den Stationswert (`cubeSource.ts:1505–1508`).
- **Einheiten:** t und td in °C, rh in %, ff und fx in m/s, dd in ° (`obsStore.ts:11`, `:80`).
  - Der Producer nennt „Lufttemperatur 2 m“, „Wind 10-min-Mittel“ und „Böenspitze im Intervall“. Der Zeitstempel ist das Ende des 10-min-Intervalls (`scripts/obs/obs-mirror.mjs:47–52`).
  - Die MeteoSwiss-Werte kommen in km/h und werden durch 3,6 geteilt.
- **Sensorhöhe:** nur für t genannt (2 m). Für den Wind gibt es weder eine Höhe noch eine Höhenkorrektur im Anker („Wind und Böe roh“, `:1729`).
  - T wird mit 0,0065 K/m auf die Punkthöhe gebracht.
  - Die Abtastung der Böe (3 s?) ist nicht dokumentiert. Im Prüfstand gilt als Böe das Maximum der Stundenmaxima vor dem Stempel.
- **Gewicht:** `spatialWeight` = 1/(1+(d/20 km)²) · 1/(1+(Δh/200 m)²) (`leadTimeWeights.ts:219–225`).
  - Der Wind wird zusätzlich mit exp(−(d/10 km)²) gedämpft (`:1787`, `FUSION7_ANCHOR_WIND_KM`).
  - Es gibt keine Höhengrenze. Mit `obsDense` zählen die sechs besten Stationen je Größe, Paare älter als 6 h fallen weg.
- **Länder:** `obsCountriesOf` gibt für CH [CH, LI] zurück, für jedes andere Land nur das eigene (`obsStore.ts:349`).
  - AT → [AT, IT] gibt es nur in der Bergdatei obs/v1m (`obsMountainCountriesOf`, `:272–273`), und dort nur für Temperatur.
  - Ein Punkt ist DE, AT oder CH. Dänemark fällt auf DE (`countryOfPoint.ts`, DE-Box bis 55,5° N).

### 3.2 A — Bergstationen (glacier/v1/stn: IMIS, Tirol, Bozen)

**A.1 Netze und Größen.** Die Zahlen „mit Wind“ und „rh / td“ stammen aus dem Katalog vom 26.11. In Klammern steht, wie viele Stationen die Größe in den Slots tatsächlich geliefert haben.

| Netz | Stationen | t | ff · fx · dd | rh / td | Einheit | Mittel | Böe | Sensorhöhe | Takt (Abstand neuer Messungen p50) | Alter bei Veröffentlichung p50 (p90) |
|---|---|---|---|---|---|---|---|---|---|---|
| Bozen | 98 | 98 | 84 · 84 · 84 (83) | 98 / 0 | m/s, %, °C | nicht belegt | nicht belegt | nicht belegt | 10 min Quelle, 30 min gesehen | 16 (20) min |
| IMIS | 207 | 202 | 195 · 195 · 195 (198) | 202 / 0 | m/s, %, °C | 30-min-Vektormittel | stärkste 5-s-Messung der letzten 30 min | nicht belegt | 30 min (:00/:30) | 17 (36) min |
| Tirol | 223 | 219 | 83 · 81 · 82 (84) | 171 / 173 | km/h → m/s, %, °C | nicht belegt | nicht belegt | nicht belegt | Datei alle ≈ 10 min, gesehen 40 min | 16 (39) min |

- **Belege:**
  - Größen und Umrechnung: `src/glacier/glacierStationContract.ts:299–309`, `:331–333`, `:400`.
  - IMIS-Böe und -Wind: `audit/gletscher-imis.md:47–48`, `:429`.
  - Takt: Cron `12,42 * * * *`. Die Slots bleiben im Daten-Repo 72 h liegen.
- **Höchstalter:** Eine Messung darf höchstens 3 h alt sein (`STN_MAX_AGE_MS`).
- **Siting:** Die einzige Angabe zur Lage ist „Station auf Fels oder Grat, nicht auf dem Eis“. Eine Messhöhe steht nirgends.
- **Was der Producer in 6,9 Tagen verworfen hat:**
  - IMIS: Wind 1 738-mal veraltet, rh 215-mal außerhalb des Wertebereichs.
  - Bozen: Wind 44-mal hängend.
  - Tirol: Wind 54-mal hängend.

**A.2 Lage.** `scripts/obs/mountain-terrain.json` trägt nur `demZ`. Die Klassen stammen deshalb aus der Quelldatei `station-terrain.json` (28.11., GLO-30, Felder `pos500` und `slope`).

Die Regel ist von mir gesetzt:
- Grat/Gipfel: TPI500 ≥ +30 m
- Mulde: TPI500 ≤ −30 m
- sonst Hang; „flach“ heißt Hang mit Neigung < 10°

| Netz | Grat/Gipfel | Hang (davon flach) | Mulde | ohne Gelände | mit Wind: Grat · Hang · Mulde |
|---|---|---|---|---|---|
| Bozen | 21 | 52 (35) | 25 | 0 | 20 · 47 · 16 |
| IMIS | 94 | 80 (68) | 27 | 6 | 90 · 79 · 27 |
| Tirol | 101 | 73 (29) | 45 | 4 | 72 · 5 · 5 |

Die Tiroler Windstationen stehen fast alle auf Grat oder Gipfel.

**A.3 Vereisung und hängende Fühler.** Ausgewertet sind die archivierten Slots vom 21.11. 08 bis 28.11. 06 UTC: 153 volle Stunden, 6,9 Tage. Das Archiv beginnt am 21.11., **14 Tage gibt es noch nicht**. Die Werte sind schon vom Producer gefiltert (hängend ≥ 6 h, veraltet, Wertebereich); die Anteile kommen also zu dessen Filter hinzu. Eine Messung zählt einmal, unter ihrem eigenen Stempel.

| Netz | Windstunden | ff = 0 ≥ 3 h bei t < 0 °C und rh > 90 % | rh-Stunden | rh = 100 % ≥ 12 h | gleicher Wert ≥ 3 h: t · rh · ff |
|---|---|---|---|---|---|
| Bozen | 12 411 | 2,7 % (20 Stationen) | 14 578 | 3,1 % (16) | 0,3 · 12,3 · 0,1 % |
| IMIS | 24 999 | 0,0 % (0) | 27 559 | **25,9 % (137)** | 1,2 · 0,5 · 0,0 % |
| Tirol | 12 269 | 1,7 % (14) | 25 267 | 1,5 % (17) | 0,4 · 6,7 · 0,0 % |

- Bei IMIS steht rh an 137 Stationen ein Viertel der Stunden in Läufen von mindestens 12 h auf 100 %. Der Producer verwirft dort zusätzlich 215 Werte über dem Wertebereich. Für Feuchte ist IMIS so nicht brauchbar.
- In Bozen und Tirol bleibt rh oft gleich (12,3 % bzw. 6,7 %). Ursache ist die Auflösung in ganzen Prozent, kein hängender Fühler.

**A.4 Fusion 14 an den 106 zurückgehaltenen Stationen.**
- **Wahrheit:** die archivierten Slots, und zwar die Messung, die dem Gültigkeitszeitpunkt am nächsten liegt (höchstens ±30 min). Für t ist es der Rohwert, ohne die Prüfungen von `buildMountainObs`. Deshalb weicht +0 h leicht von §2 ab (1,56 statt 1,60 K).
- **Wind und Böe:** Fusion gibt Wind in 10 m Höhe und die Böe als Stundenmaximum aus. Gemessen wird in unbekannter Höhe; bei IMIS ist die Böe das 30-min-Maximum aus 5 s.

Je Zelle stehen n und MAE / Bias (Vorhersage − Messung); ff und fx in m/s, rh in %.

| Gruppe | ff +0 | ff +6 | ff +24 | fx +0 | fx +6 | fx +24 | rh +0 | rh +6 | rh +24 |
|---|---|---|---|---|---|---|---|---|---|
| alle | 65 · 2,15/+1,09 | 68 · 1,90/+1,00 | 66 · 1,93/+1,53 | 66 · 2,94/+2,17 | 68 · 2,68/+1,78 | 66 · 2,54/+2,09 | 91 · 22,6/−13,9 | 91 · 22,2/−12,2 | 89 · 20,9/−8,5 |
| Bozen | 10 · 1,21/+0,54 | 12 · 1,72/+1,36 | 12 · 1,15/+0,76 | 11 · 2,80/+2,36 | 12 · 2,68/+2,68 | 12 · 1,94/+1,46 | 14 · 17,5/−10,2 | 15 · 21,2/−17,9 | 15 · 14,2/−0,4 |
| IMIS | 41 · 2,34/+1,07 | 42 · 1,82/+0,77 | 41 · 1,88/+1,35 | 41 · 3,01/+2,24 | 42 · 2,60/+1,50 | 41 · 2,44/+1,94 | 43 · 27,1/−14,3 | 43 · 23,9/−8,8 | 43 · 22,2/−8,2 |
| Tirol | 14 · 2,27/+1,53 | 14 · 2,27/+1,41 | 13 · 2,79/+2,79 | 14 · 2,85/+1,81 | 14 · 2,92/+1,82 | 13 · 3,38/+3,10 | 34 · 19,2/−14,8 | 33 · 20,3/−14,0 | 31 · 22,3/−12,8 |
| Grat/Gipfel (44) | 35 · 2,27/+0,63 | 37 · 2,17/+0,76 | 35 · 2,17/+1,60 | 36 · 3,03/+1,94 | 37 · 3,05/+2,02 | 35 · 3,17/+2,74 | 41 · 29,1/−24,2 | 42 · 28,5/−24,6 | 41 · 18,0/−9,9 |
| Hang (42) | 22 · 2,11/+2,05 | 23 · 1,66/+1,36 | 23 · 1,77/+1,54 | 22 · 3,05/+2,97 | 23 · 2,43/+1,87 | 23 · 1,88/+1,46 | 33 · 16,4/−9,0 | 32 · 18,2/−1,4 | 31 · 26,0/−6,0 |
| Mulde (20) | 8 · 1,71/+0,47 | 8 · 1,32/+1,08 | 8 · 1,33/+1,19 | 8 · 2,24/+0,99 | 8 · 1,69/+0,34 | 8 · 1,67/+1,02 | 17 · 19,1/+1,5 | 17 · 14,1/−1,6 | 17 · 18,4/−9,7 |
| dh < −200 m (23) | 7 · 1,08/+0,52 | 7 · 1,29/+1,29 | 7 · 0,95/+0,87 | 7 · 1,51/+0,82 | 7 · 1,17/+1,17 | 7 · 1,08/+0,86 | 18 · 14,2/−6,4 | 18 · 11,8/−4,3 | 17 · 21,4/−16,2 |
| \|dh\| ≤ 200 m (27) | 14 · 1,73/+1,43 | 14 · 1,78/+1,52 | 14 · 1,54/+1,54 | 14 · 3,57/+3,57 | 14 · 2,96/+2,96 | 14 · 2,15/+2,08 | 23 · 15,9/−5,2 | 22 · 19,3/−2,6 | 22 · 17,5/+0,5 |
| dh > +200 m (56) | 44 · 2,45/+1,07 | 47 · 2,02/+0,81 | 45 · 2,20/+1,63 | 45 · 2,97/+1,94 | 47 · 2,82/+1,51 | 45 · 2,88/+2,28 | 50 · 28,8/−20,6 | 51 · 27,1/−19,1 | 50 · 22,2/−9,9 |

Gemessen wurden im Mittel ff 3,0 / 2,9 / 1,9 m/s, fx 5,8 / 5,4 / 3,7 m/s und rh 84 / 65 / 52 % (+0 / +6 / +24 h).

- **Wind:** Fusion 14 liegt in jeder Gruppe über der Messung: ff um +0,5 … +2,8 m/s, fx um +0,3 … +3,6 m/s (im Mittel +1,0 … +1,5 bzw. +1,8 … +2,2 m/s bei gemessen 1,9–3,0 bzw. 3,7–5,8 m/s).
- **Feuchte:** Fusion 14 ist deutlich zu trocken, auf Grat und Gipfel um 24 %.
- **Fallzahlen:** Die Gruppen mit Wind sind klein (Mulde 8, dh < −200 m 7).

**A.5 Windstation im Umkreis.** Gezählt sind Windstationen der neuen Netze, die ff geliefert haben (364), im Umkreis von 10 km und ±300 m. Für die Gletscher gilt deren Medianhöhe `z[1]`.

| | Punkte | mit neuer Bergstation mit Wind | mit obs/v1-Windstation (700 mit ff) | nur neue |
|---|---|---|---|---|
| Gletscherpunkte (Wetterzeilen des Laufs 2026112617) | 2 084 | 1 213 | 264 | 1 122 |
| zurückgehaltene Stationen (ohne sich selbst) | 106 | 50 | 16 | 42 |

Bei den Gletscherpunkten erreicht die Dämpfung exp(−(d/10 km)²) der nächsten neuen Station (±300 m) an 994 Punkten mindestens 0,5 und an 454 mindestens 0,8.

### 3.3 B — Dänische Stationen (DMI metObs)

**B.1 Stationen.** Die Stationsliste vom 27.11. (aktiv) hat 273 Einträge, davon 222 in Dänemark: 73 Synop, 67 Pluvio, 81 Schneemessung von Hand.

| Auswahl | Stationen | t | Wind | Böe | rh | Druck | t + Wind + Böe |
|---|---|---|---|---|---|---|---|
| Dänemark gesamt | 222 | 69 | 70 | 67 | 66 | 62 | 64 |
| im Cube (≤ 55,5° N) | 79 | 25 | 25 | 25 | 25 | 23 | 25 |
| ≤ 100 km von der deutschen Landgrenze | 65 | 18 | 18 | 18 | 18 | 17 | 18 |
| beides | 51 | 15 | 15 | 15 | 15 | 14 | 15 |

- **Windmesshöhe** (Stationen im Cube mit Wind): 10 m an 19, 15 m an einer (Kegnæs Fyr), 9,3 m an einer, ohne Angabe an 4.
- **Takt:** 10 min für Temperatur, Wind und Böe.
- **Latenz** (`created` − `observed`, 20 942 Werte): p50 1,2 min, p90 1,6 min, p99 3,1 min.
- **Definitionen:** `wind_speed` ist das 10-min-Mittel, `wind_max` das höchste 3-s-Mittel der letzten 10 min. Es sind Rohdaten ohne Qualitätskontrolle (`docs/API.md`).

**B.2 Zugang.**
- **Schlüssel:** keiner; DMI verlangt seit dem 02.12.2025 keinen mehr (`docs/API.md`). Alle 11 Datenabrufe liefen ohne Schlüssel mit 200.
- **Ratenbegrenzung:** Die Seite sagt heute: „We will monitor traffic patterns and may apply rate limiting, if misuse is detected.“ Gemessen am 18.11.: 429 nach ≈ 40 Abrufen in einer Minute.
- **Lizenz:** Die Seite sagt heute (gelesen am 29.11. auf `www.dmi.dk/friedata/dokumentation/terms-of-use`): „DMI's Open Data are distributed under the Creative Commons License CC BY 4.0“ und „Attribution - You must give appropriate credit, provide a link to the license, and indicate if changes were made“.
  - Der Vermerk je Merkmal lautet bisher „DMI, CC BY 4.0“.
  - Der alte Doku-Host `opendatadocs.dmi.govcloud.dk` antwortet mit 404.
- **Runner oder Browser:** `scripts/sea/sea-dmi.mjs` holt im Runner nur Vorhersagen (DKSS-Wasserstand und -Wassertemperatur, HARMONIE-Wind). Die Messungen liest heute nur der Browser live (`loadDmiStationObs`, letzte Stunde). Einen metObs-Abruf im Runner gibt es nicht.

**B.3 Wer gewinnen würde.** Gezählt sind Stationen im Umkreis von 20 km.

| Punkt | obs/v1 heute (t / Wind) | DMI mit t + Wind | im Cube |
|---|---|---|---|
| Rømø | 1 / 1 | 1 | ja |
| Fanø | 0 / 0 | 2 | ja |
| Hvide Sande | 0 / 0 | 2 | nein |
| Als Kegnæs | 0 / 0 | 2 | ja |
| Langeland Bagenkop | 0 / 0 | 0 | ja |
| Ærø Marstal | 0 / 0 | 1 | ja |
| Middelfart | 0 / 0 | 0 | ja |
| Gedser | 0 / 0 | 1 | ja |

Deutsche Punkte bis 50 km von der Landgrenze:
- Punktarchiv: 6 Punkte, im Median 1 / 1 obs/v1-Station; 1 Punkt bekäme eine DMI-Station dazu.
- Deutsche Seespots: 13 Punkte, 1 / 1; 1 bekäme eine DMI-Station dazu.
- Autobahn-Prognosepunkte: 25 Punkte, 1 / 1; 1 ist heute ohne Windstation, 4 bekämen eine DMI-Station dazu.

Gewinnen würden also fast nur die dänischen Spots; an der deutschen Seite ist der Zugewinn klein.

**B.4 Länderregel.** Dänische Punkte rechnet die Engine als 'DE'. `nearestObsStations` lässt für DE nur DE-Stationen zu, und `obsModelOf` macht aus jedem Land außer DE und AT den Quell-Tag `smn`. Für DMI gibt es zwei Wege:
1. **DMI-Stationen direkt in obs/v1** (Land 'DK', eigener Tag, etwa `dmi_obs`), dazu `obsCountriesOf('DE')` → [DE, DK].
   - Dann lässt jeder DE-Punkt DK-Stationen zu; die Gewichte nach Abstand entscheiden.
   - Im Leser ist das eine Zeile plus der Tag. Die Arbeit liegt im Producer `obs-mirror.mjs`, einem neuen Netz im Runner.
2. **Eine eigene Datei, wie beim IT-Fall.** Die Bergdatei obs/v1m hat einen eigenen Leser mit eigener Länderregel (AT → [AT, IT]), eigenen Memo-Schlüsseln und eigener Altersgrenze.
   - Dort kommen höchstens sechs Stationen nur mit Temperatur zum Anker (`OBS_MTN_ADD`), nicht als volle Messpunkte.
   - Für Dänemark mit Wind und Böe müsste dieser Leser volle Messpunkte liefern. Das ist mehr Code als Weg 1.

In beiden Fällen bleibt: Dänemark rechnet mit den deutschen Landesparametern, „Kalibrierung für Deutschland, in Dänemark nicht geprüft“ (`audit/seewetter-daenemark.md`).

**B.5 Fusion 14 an den zehn grenznächsten DMI-Stationen.**
- **Stationen:** Store Jyndevad, Kegnæs Fyr, Sønderborg, Rømø/Juvre, Skrydstrup, Assens/Torø, Elvira Madigan, Nordby, Årslev, Kolding.
- **Gelände:** Kacheln habe ich nicht abgerufen. Fusion rechnet deshalb mit einem flachen Ersatzgelände in Stationshöhe (Ringe flach, Horizont 0), ohne Rauigkeit (WorldCover-Spiegel ohne Kachel).
- **Messwerte:** Nordby lieferte keine Werte, es bleiben 9 Stationen.
- **Wahrheit:** `temp_dry`, `wind_speed` und `humidity` am Stempel; die Böe als Maximum der sechs `wind_max` der Stunde vor dem Stempel. Die Böe bei +0 h ist nicht messbar, weil der Abruf erst um 20:30 beginnt.

| Größe | +0 h n · MAE · Bias | +6 h | +24 h |
|---|---|---|---|
| t (K) | 9 · 0,65 · +0,18 | 9 · 0,48 · +0,16 | 9 · 0,90 · −0,71 |
| Wind (m/s) | 9 · 0,63 · −0,31 | 9 · 0,76 · +0,01 | 9 · 0,99 · −0,51 |
| Böe (m/s) | — | 9 · 1,19 · −0,72 | 9 · 1,77 · −1,56 |
| rh (%) | 9 · 3,7 · −3,4 | 9 · 5,1 · −3,2 | 9 · 5,4 · +1,0 |

Jede Station hat heute schon 3 bis 6 Ankerpaare aus `dwd_obs`. Die Repräsentativität fällt von 0,89 an der Grenze (Store Jyndevad) auf 0,06–0,17 bei Skrydstrup, Årslev und Kolding.

### 3.4 C — Straßenwetterstationen (SWIS, road/v1)

**C.1 Stationen.** Der neueste Slot im Checkout hat 1 523 Punkte, der Katalog 1 688. Die Spalte „> 2 km“ zählt Stationen, die weiter als 2 km von jeder obs/v1-Station entfernt sind, also echte Zugänge. Die Spalten „gleiche Größe“ zählen den Abstand zur nächsten obs/v1-Station mit derselben Größe.

| Größe | Stationen (alle DE) | > 2 km | > 2 km, gleiche Größe | > 10 km, gleiche Größe |
|---|---|---|---|---|
| Lufttemperatur ta | 1 316 | 1 168 | 1 279 | 762 |
| Wind ws | 736 | 636 | 721 | 546 |
| Böe wg | 656 | 571 | 643 | 488 |
| rh | 1 302 | 1 157 | 1 265 | 755 |
| td | 1 290 | 1 145 | 1 252 | 747 |

- **Länder:** SWIS gibt es nur in Deutschland.
- **Stationen mit ta je Bundesland:** BY 418, NW 172, NI 144, BW 77, RP 76, SH 57, HE 56, TH 44, MV 29, SN 26, SL 25, BB 18, ST 18, HH 8, HB 3. 145 Stationen sind ohne Katalogeintrag.

**C.2 Lage, Messhöhe, bekannte Probleme, QC.**
- **Lage:** Der Katalog hat für alle 1 688 Stationen eine Höhe `h` (Median 320 m, höchstens 1 148 m) sowie Streckentyp und Streckenlage. Was die Lage-Codes bedeuten, steht nicht im Repo.
- **Messhöhe:** Ein Feld dafür gibt es nicht.
  - Laut Audit „messen die Masten nicht in 10 m“ (Prognose-Bias +0,8 m/s Wind, +1,2 m/s Böe, `audit/autobahnwetter.md:1050`).
  - `roadVsQc.ts` nennt einen 4-m-Sensor.
- **Bekannte Probleme:**
  - V-AW-62: Der Luftfühler N443 zeigte +41 °C. Seitdem gilt die Nachbarband-Regel (`roadContract.ts:801–829`).
  - V-FB-6: 20 Anlagen liegen im Mittel mehr als 6 K zwischen Fahrbahn und Luft (E774: 54–74 °C) und kommen durch die harten Regeln.
- **QC heute:**
  - harte Regeln
  - `ROAD_AIR_SOFT`: die Fahrbahn gegen die eigene Luft und die Nachbarn (8/15/6/4 K), greift nur mit Nachbarn
  - `ROAD_PRECIP_FILL`: Füllwerte 20,16 und 21,6 mm/h
  - `roadVsQc.ts` (nur für den virtuellen Sensor): konstant ≥ 4 h, Sprünge, Winterband −10 … +15 K, Tukey-Test auf den Residuen der Nachbarn, 4σ gegen das Modell
  - Im neuesten Slot tragen alle Punkte `q: unchecked`.

**C.3 Versatz gegen obs/v1.**
- **Paare:** SWIS-Station gegen die nächste W1-Station (DE) im Umkreis von 5 km und ±50 m (Höhe aus dem Katalog). W1 ist die Prüfstand-Wahrheit aus obs-Netzen, stündlich.
  - Es ergeben sich 93 SWIS- und 49 W1-Stationen, Abstand im Median 2,9 km.
  - Zeitraum: Straßenarchiv 13.10.–26.10. (14 Tage, 336 volle Stunden).

| Stunde (UTC) | 00–02 | 03–05 | 06–08 | 09–11 | 12–14 | 15–17 | 18–20 | 21–23 | alle |
|---|---|---|---|---|---|---|---|---|---|
| ta − t: Bias (K) | +0,22 | +0,17 | +0,10 | +0,12 | +0,26 | +0,40 | +0,31 | +0,16 | **+0,21** |
| ta − t: MAE (K) | 0,68 | 0,63 | 0,55 | 0,57 | 0,57 | 0,61 | 0,61 | 0,63 | 0,60 |

- **Temperatur:** n 12 882; an 1,3 % der Stunden weicht ta um mehr als 3 K ab.
- **Taupunkt:** td − td über dieselben Paare und Stunden: n 12 405, Bias +0,37 K, MAE 0,72 K.
- **Wind:** Das Archiv hält keinen Wind. Gemessen sind nur die 12 Slots des Checkouts (26.11. 18:00–20:45 UTC) gegen die 10-min-Reihe `obs/v1/series/dwd10.json`, gleiche Paarungsregel, gleiche Minute:
  - ws − ff: n 280, Bias −1,31 m/s, MAE 1,38
  - wg − fx: n 234, Bias −0,96 m/s, MAE 1,58
  - ta − t: n 635, Bias +0,45 K, MAE 0,63

**C.4 Lizenz.**
- Die Daten stehen unter GeoNutzV, „entgeltfrei, ohne Registrierung, Quellenvermerk DWD“ (`audit/autobahnwetter-konzept.md:17`).
- Der Vermerk im Produkt lautet „Deutscher Wetterdienst, Glättemeldeanlagen (SWIS) der Länder — opendata.dwd.de, GeoNutzV; verändert: dekodiert, geprüft, umkodiert“.
- `docs/API.md` hat keinen Abschnitt zu SWIS. Zur Nutzung außerhalb der Autobahnseite steht im Repo nichts.
- Eine Seite, die einen mit SWIS verankerten Wert zeigt, bräuchte diesen Vermerk.

**C.5 Takt, Latenz, Ablage.**
- **Takt:** 15-min-Slots.
- **Latenz:** Ankunft p50 31 s, p90 139 s, p99 200 s. Spätester Publish ist Slot + 12 min, der Client fragt ab Slot + 10 min.
- **Ablage im Daten-Repo:**
  - `road/v1/obs/<YYMMDDHHMM>.json`: alle Größen, rund 490 KB roh bzw. 71 KB gz, 24 h aufbewahrt
  - `h24/<Gruppe>/`: nur rs, ta, td, k
  - Archiv in `buscosun-archiv/road/v1/<Tag>/{00,12}.json.gz`: nur rs, ta, td, k, kein Wind

### 3.5 Abschluss

Die Größen der Messdateien und des Lesercodes sind **geschätzt** (gz-KB), nicht gebaut.
- **Bezug Messdateien:** obs/v1m latest hat heute 29,5 KB roh bzw. 6,1 KB gz (nur t), ein stn-Slot 87 KB bzw. 17 KB, obs/v1 latest 559 KB roh.
- **Budget:** Es sind noch 0,7 KB übrig.

| Quelle · Größe | Urteil | Stationen | Messdatei | Lesercode |
|---|---|---|---|---|
| Berg · ff | **mit Regel:** Vereisungsfilter (ff = 0 ≥ 3 h bei t < 0 °C und rh > 90 %) und ein Versatz je Station aus ≥ 14 Tagen vor dem Anker. Fusion 14 liegt heute 1–2 m/s über der Messung; ohne Versatz würde der Anker den Wind nur absenken, ob zu Recht, sagt eine Lage nicht. | 365 lieferten ff (Bozen 83, IMIS 198, Tirol 84), 364 davon im Katalog | obs/v1m + ff/fx/dd: ≈ +13 KB roh, +3 KB gz | ≈ 0,4–0,6 KB |
| Berg · fx | **IMIS mit Regel:** 30-min-Maximum aus 5 s, die Stundenböe also aus zwei Werten, mit eigenem Faktor gegen die 3-s-Böe. **Tirol und Bozen nicht nutzbar**, solange die Böendefinition nicht belegt ist. | 198 (IMIS) | in ff enthalten | ≈ +0,1 KB |
| Berg · rh/td | **Nicht nutzbar wie heute:** Die Engine verankert keine Feuchte, und IMIS steht 26 % der Stunden ≥ 12 h auf 100 %. **Mit Regel** ginge der Tiroler Taupunkt über den Stationswert; Fusion 14 ist dort 9–14 % zu trocken. | 175 (Tirol td) | ≈ +4 KB roh | ≈ 0,3 KB |
| DMI · t | **mit Regel:** Länderregel DE → [DE, DK], Vermerk „DMI, CC BY 4.0“ mit Lizenzlink, neues Netz im Producer (Runner) | 25 im Cube | obs/v1 ≈ +9 KB roh, +2 KB gz | ≈ 0,1 KB |
| DMI · Wind | **mit Regel:** nur Messhöhe 10 m (die anderen ohne Höhe oder mit 9,3 / 15 m auslassen) | 19 | in t enthalten | in t enthalten |
| DMI · Böe | **mit Regel:** Stundenböe = Maximum der sechs `wind_max` (3 s, wie DWD), nur mit voller Stunde | 25 | in t enthalten | in t enthalten |
| DMI · rh | wie Berg-rh: **nicht nutzbar wie heute** (kein Feuchte-Anker), mit Regel über den Taupunkt im Stationswert | 25 | in t enthalten | ≈ 0,1 KB |
| DMI · Druck | **nicht nutzbar:** Die Engine verankert keinen Druck | 23 | — | — |
| SWIS · ta | **mit Regel:** nur Werte nach der QC-Kette (harte Regeln, Nachbarband V-AW-62, Ausschluss der V-FB-6-Anlagen), Versatz +0,2 K (abends +0,4 K), Vermerk DWD/GeoNutzV | 1 316 (1 168 echte Zugänge) | eigene Datei ≈ 80 KB roh / 20 KB gz je Slot, Katalog ≈ 280 KB roh einmalig | ≈ 0,2 KB |
| SWIS · td/rh | wie ta, **mit Regel** (td +0,37 K); als Feuchte nur über den Stationswert | 1 290 / 1 302 | in ta enthalten | in ta enthalten |
| SWIS · ws/wg | **nicht nutzbar:** −1,3 m/s gegen DWD 10 m (nur 3 h gemessen), Masthöhe nicht 10 m und nirgends angegeben, kein Archiv für einen längeren Test | 736 / 656 | — | — |

Ins Budget von 0,7 KB passen nur DMI-t und SWIS-ta zusammen. Der Bergwind, also der größte Zugewinn mit 1 122 Gletscherpunkten ohne Windstation, passt nicht hinein.

### 3.6 Grenzen

- **Ein Start:** 26.11. 21:10 UTC, eine kalte Inversionsnacht, wie in §2.
- **Bergstationen:** 6,9 statt 14 Tage, weil das Archiv erst am 21.11. beginnt. Die Lage-Klassen folgen einer von mir gesetzten TPI-Regel. Die Windgruppen sind klein; die Messhöhe ist nicht bekannt.
- **DMI:** 9 Stationen, ein flaches Ersatzgelände statt DEM, ohne Rauigkeit.
- **SWIS:** Die Temperatur ist im Oktober gemessen (13.–26.10.), weil das lokale Straßenarchiv dort endet. Wind gibt es nur aus 3 h am 26.11.
- **Schätzungen:** Die Größen von Dateien und Code sind nicht gebaut.

### 3.7 Belege

Die Skripte und Logs liegen nur im Scratchpad dieser Sitzung (`…/scratchpad/f1/`), nicht im Repo:
- `a.mjs` / `a.log`: A.1–A.3 und A.5
- `fc.mjs` mit `tap.mjs` und `register.mjs`: die Läufe von Fusion 14
- `a4.mjs` / `a4.log`: A.4
- `b.mjs` / `b.log`, `b5.mjs` / `b5.log`: B
- `c.mjs` / `c.log`: C

Die Datenquellen:
- Archivkopie `glacier/v1` 21.–28.11. aus einer früheren Sitzung
- `buscosun-glacier-cache/gm11/station-terrain.json`
- Gletscherkatalog `20261120-1` aus `gm3c-snowpack/view-seed`
- `buscosun-pruefstand/wahrheit/W1`
- `buscosun-archiv/road/v1` mit Stand vom 28.10.

## §5 Einschalten (Aufgabe H, 29.11.2026)

**Jans Wort (29.11.):** Fusion 15 = Fusion 14 + Talregel + Bergmessungen (nur Temperatur), beide an, `FUSION_CURRENT` = 15. Das Straßenwetter wird ein eigener Eintrag n 16, aus. Rückweg: `FUSION_CURRENT` = 14 und ein Push.

### 5.1 Register

- `FUSION15_VALLEY_CASE_A = true`, `FUSION15_OBS_MOUNTAIN = 1`; Eintrag 15 trägt nur noch den Leser-Teil `obsMountain` (`?mtn=0`).
- **Eintrag 15 neu gefasst:** Er war nie an. Bis 29.11. war er ein Kandidat mit drei Teilen. Das steht im Kommentar und im Feld `ref` des Eintrags.
- **Eintrag 16** (`FUSION16_OBS_ROAD = 0`): Straßenwetter `obs/v1r`. Ein reiner Leser-Teil: `option: 'obsRoad'` ist der Name des Stands, die Engine kennt die Option nicht. Rückfall `io: { key: 'obsRoad', set: true, flag: '?swis=0' }`, zum Testen `?swis=1` wie bisher.
- Keine neue Rückfall-Logik: `?valley=0` und `?mtn=0` sind die Schalter aus C/E1. `?valley=0` allein nennt „buscosun Fusion 14 (Talregel per Schalter aus)“, rechnet aber die Bergmessungen weiter; erst mit `&mtn=0` ist es Fusion 14.
- **Rückweg:** `FUSION15_VALLEY_CASE_A = false` reicht. Der Stand ist dann per Wert aus, `fusionStageIo()` setzt auch `obsMountain` nicht mehr (der Leser-Teil hängt an `isOn` des Stands), `FUSION_CURRENT` = 14.

### 5.2 Nennung der Quellen

Wo die Messnetze hinter den Werten von buscosun Fusion heute genannt werden, stehen jetzt auch die Bergnetze mit der Lizenz aus `GLACIER_STN_SOURCES` (`src/glacier/glacierStationContract.ts`):
- `scripts/seo/licenses.mjs` (Seite „Quellen & Lizenzen“, Gruppe „Messnetze, Radar & Satellit“): drei Einträge IMIS/SLF (CC BY 4.0, www.slf.ch), Land Tirol (CC BY 4.0, Wortlaut „Datenquelle: Land Tirol - data.tirol.gv.at“), Provinz Bozen (CC0).
- `scripts/seo/methodik.mjs`: Zeile „Bergstationen …“ in der Quellentabelle des Punktforecasts (mit Link auf www.slf.ch).
- `src/dashboard/model/build.ts`: Quellenzeile `FOOTER` und die Anker-Herkunft P17 (`sourceNames`: `imis` → „SLF IMIS“, `tirol` → „Land Tirol“, `bz` → „Provinz Bozen“; vorher stand dort die rohe Kennung).
- `src/pointForecast/PointForecastOverview.tsx`: `formatSourceList` mit Lizenz.
- `src/fusionExplainer/copy.ts`: Quellenzeile `FOOTER` der Seite `/buscosun-fusion`.

Nicht geändert: die 3D-Bühne des Dashboards (`TerrainStage3D.tsx`) zeigt Stationswerte aus `obs/v1` direkt, nicht über buscosun Fusion, und liest `obs/v1m` nicht.

### 5.3 Aufrufer

Browser (alle über das Register, kein Fix nötig):
- `getFusionForecast` (`fusionForecast.ts`) → `getPointForecast({ pointSource: 'cube' })` → `getPointForecastFromCube(opts, defaultCubeIo())`. Aufrufer: `route/windSampling.ts` und `pointForecast/weatherEnrichment.ts` (beide Teil `route`), `threed/buildCrossSection.ts` und `atmosphere/TalwindPanel.tsx` (Teil `section`). Die Teile `event`, `notify` und `sea` haben im Code keinen eigenen Aufruf von `getFusionForecast` (`sea` fragt `fusionPathFor('sea')` und dann `getPointForecast`).
- `getPointForecast({ pointSource: 'cube' })` direkt: Punkt-Panel, Regenradar (`nowcastEngine.ts`), Höhen-Zeit-Schnitt, Punktsonde, Zellhinweis, Regenchance, Summen, Schneefallgrenze, Seewetter-Etappe (`seaTripData.ts`).
- `getPointForecastFromCube(…, defaultCubeIo())`: Dashboard (`forecastStore.ts`). `extras.ts` und `nowcastEngine.ts` nutzen `defaultCubeIo()` nur für Store und PNG-Dekoder.
- `defaultCubeIo()` spreizt `fusionStageIo()` und danach die URL-Schalter; `forecastFromBundle` ist intern und bekommt diese io.
- Kein Worker rechnet buscosun Fusion (`decodeWorker.ts` dekodiert nur Kacheln).

Runner-Jobs (so gelassen; alle über `makeIo` aus `scripts/road/road-forecast.mjs`, das `fusionStageIo()` spreizt, also Stand 15):
- `road-forecast.mjs` (road/fc): hat einen Anker (SWIS) ⇒ liest an Punkten in der Box (Südbayern) `obs/v1m` über das Netz mit.
- `citytemp/city-temps.mjs`: Anker aus `obs/v1` des Checkouts ⇒ ebenso.
- `glacier/melt.mjs` (Wetter am Gletscher): `obs: null` ⇒ Talregel ja, Bergmessungen nein (bleibt so, Jans Vorgabe).
- `sea/sea-derive.mjs` (Seewetter, Seen): `obs: null` ⇒ Talregel ja, keine Messungen.
- Werkzeuge ohne Betrieb (`road-fc-anchor-backtest.mjs`, `glacier/make-weather-*-fixture.mjs`, `*/spike/*`, `pv-latency/lab.ts`): wie oben.
- Jedes Produkt nennt den Stand, mit dem es gebaut ist; ein Produkt mit 14 gilt als zurück und wird beim nächsten Lauf neu gebaut (`fusionProductBehind`).

### 5.4 Beweis

**(a) Engine, Archiv und Hindcast** (`verify-fusion12-identity.mjs --base=C:/dev/buscosun-web-wt/f14-base`, Basis = `origin/main` `6bf9c239` = Fusion 14; Bank-Replay mit den Optionen des Registers, also ohne `valleyCaseA`): **17/18**. Die drei Archivtage 05.–07.10. und der Hindcast 15.06. sind byte-gleich zur Basis, mit denselben Hashes wie in C4/E1 (`8fa2ef683ce8`, `e8c94a8e1610`, `5ff066b179f2`, `4f2b70a51c94`). Rot ist wie dort nur die Strukturprüfung „die Basis trägt den Leser nicht“. Beleg `audit/fusion-15/h/ident.txt`.

**(b) Kette wie im Browser** (`audit/fusion-15/h/f15proof.mjs`, Log `f15proof.txt`): dieselben Eingänge wie E2 (Daten-Repo-Checkout 26.11. 22:11, `obs/v1m` vom 26.11. 20:45, Start 26.11. 21:10 UTC), Basis-Engine und Kandidat im selben Prozess. 116 Punkte: die 106 zurückgehaltenen Bergstationen (Stationshöhe als h_true, wie E2) und zehn Orte (Sölden, Innsbruck, Garmisch, Davos, Berlin, Hamburg, Köln, Wien, Zürich, München). Verglichen wird der ganze v2-Block und `hours`, ohne die Wanduhr-Felder (`timing.*`, `provenance.fetched.ms`) und ohne die Notizen; die Notizen werden getrennt geprüft.

| Prüfung | Ergebnis |
|---|---|
| P1 `valleyCaseA: false, obsMountain: false` (= `?valley=0&mtn=0`) gleich Fusion 14 | 116/116 gleich |
| P1n Notizen gleich bis auf „(Talregel per Schalter aus)“ im Stufen-Label | 116/116 |
| P2a ohne Schalter gleich E2 „beide“ (`obsMountain: true, valleyCaseA: true`) | 116/116 gleich |
| P2b ohne Schalter: T bei +0/6/12/24/48 h gleich den gespeicherten E2-Zeilen „beide“ | 106/106 |
| P3m `obs/v1m` fehlt (404) gleich Fusion 14 + Talregel (`obsMountain: false`) | 116/116 gleich, kein Fehler |
| P3s `obs/v1m/latest.json` 76 min alt gleich Fusion 14 + Talregel | 116/116 gleich, kein Fehler |
| P3n Notizen gleich bis auf die eine Zeile `obsMountain: …` | 116/116 |

Die Notiz sagt jeweils, warum: „obsMountain: obs/v1m: 404 … — ohne Bergmessungen gerechnet“, „obsMountain: obs/v1m/latest.json ist 76 min alt (Grenze 75 min) — ohne Bergmessungen gerechnet“, außerhalb der Box „Punkt außerhalb der Box von obs/v1m — kein Abruf“. Gegenprobe, dass die Teile wirken: die Bergmessungen ändern die Vorhersage an 111 von 116 Punkten, die Talregel an 24 (gegen Fusion 14).

### 5.5 Prüfläufe

Im Arbeitsbaum des Merge (`C:\devuscosun-web-wt15`): `typecheck` grün · `verify:fusion-release` 33/33 (neuester Stand Fusion 15; `?valley=0` ⇒ „buscosun Fusion 14 (Talregel per Schalter aus)“, n 16 per Wert aus) · `verify:obs-reader` 73/73 · `verify:pv-cube` 453/453 (ein erster Lauf unter der Last des Beweises 452/453, nur die Zeitprüfung (4) mit 127 ms) · `verify:glacier-stations` 77/77 · `build` grün (281/281) · `budget` grün, totalJs 2 121,7 / 2 124 KB.
