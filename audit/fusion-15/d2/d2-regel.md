# D2 — Regel der Messung (eingefroren vor dem ersten gewerteten Lauf)

Stand 28.11.2026. Gilt zusammen mit `freeze.json` (sha256 dieser Datei, von `counts.json`, `groups.json`, `d2.mjs`,
`hooks.mjs` und den Konstanten `D2` aus `d2.mjs`). Der Lauf (`--mode=run`) bricht ab, wenn eine dieser Dateien
oder eine Konstante abweicht. Das Urteil rechnet das Skript.

## Was gerechnet wird

- **Version:** Register `fusion-12x` (= buscosun Fusion 13), Engine aus dem Prüfstand-Worktree des Commits
  `2d0eb64e`, Optionen und Tabellen des Registers (sha256 geprüft). Für die Temperatur ohne Messungen, RUC und
  Stationsprodukt rechnet Fusion 14 dieselben Zahlen.
- **Kette nur auf dem Cube:** ohne Stationsprodukt, Nowcast und Messungen (wie Spur R).
- **Wahrheit:** W1 (Prüfstand), Temperatur am Gültigkeitsstempel.
- **Tresor:** [2024-04-01, 2025-08-31] wird nie gelesen; das Skript bricht ab, wenn eine Ausgabe- oder Gültigkeitszeit hineinfällt.
- **Zeiträume:** Hindcast Winter 23/24 (Dez–Feb) und Sommer 2023 (Jun–Aug): Tag-0, 00 UTC, Vorlauf 1–2 h.
  Hindcast Winter 25/26 und Sommer 2026: Tag-0 00 UTC (Vorlauf 1–2 h); ab 16.06.2026 die Route „run“ um 00 und
  12 UTC, Vorlauf 1–48 h. Winter 25/26 und Sommer 2026 liegen im Fit-Zeitraum der Lerntabelle (in-sample).
  Punktarchiv 14.09.–27.10.2026, ein Slot je Tag, Vorlauf 1–48 h.
- **Stationen:** die 365 gewerteten Stationen des Prüfnetzes. dh = Stationshöhe − Median der hModEff der nächsten
  Zelle der Stufe 1 (erste Ausgabe der jeweiligen Spur). **Tal:** dh ≤ −200 m, Klassen 200–400, 400–600, > 600 m.
  **Kontrolle:** |dh| ≤ 100 m.
- **Stufen** (Wert am Punkt): Mischung = T̄ nach PAP 3 mit 6,5 K/km auf die Stationshöhe · nach PAP 4 · nach der
  Lernstufe · Ausgabe (Mittel der Verteilung). Varianten (je eigene Rechnung): Standard-Lapse statt PAP 4
  (PAP 4 aus, Lernstufe an) · PAP 4 ohne Lernstufe · Regel (a) · Regel (b) · (a) und (b).
- **Stabilitätsklasse der Zelle:** dTsfc = t2m − (t850 + 6,5 K/km · (1457 m − hModEff)) der nächsten Zelle
  (die Größe, die die Lernstufe selbst liest): stabil < −3 K, neutral −3…+1 K, labil > +1 K, sonst unbekannt.
- **Tagesstunde:** UTC-Stunde der Gültigkeit in Blöcken zu 3 h.

## Die zwei Kandidaten-Regeln (nur über den Lade-Hook, die Engine bleibt unverändert)

- **(a)** Liegt h_true unter der Basis einer **aufsitzenden** Inversion (z_base ≤ h_mod_eff + 50 m), dann gilt
  Fall A: T = T̄ − Γ_eff · (h_true − h_mod_eff) (Γ_eff aus dem Profil, ohne brauchbares Γ die Standard-Lapse).
  Abgehobene Inversionen und alle anderen Fälle bleiben, wie sie sind.
- **(b)** Die Lernstufe wird an einem Schritt nicht angewendet, wenn ihre Trainingszeilen in der Zelle
  (Stufe × dh-Klasse × Stabilitätsklasse) **unter 1 000** liegen; der Wert ist dann der nach PAP 4.
  - dh-Klassen: < −600, −600…−400, −400…−200, −200…−100, −100…+100, +100…+200, +200…+400, +400…+600, > 600 m.
  - dh ist die Größe, die die Lernstufe liest: PAP-4-dh (ohne PAP 4 h_true − h_mod).
  - Trainingszeilen sind die Zeilen der Fälle `cases/v1` (die Eingabe des Fits, die 13 Monate der Tabelle) mit
    gültiger Messung und gültigem Member; die Zählung steht in `counts.json`.

- **(c)** (Jan 28.11., nach dem Befund vor dem Einfrieren) PAP 4 aus vor der Lernstufe. Die Lernstufe bekommt
  damit den Eingang, auf dem sie gelernt wurde: Alle Trainingszeilen sind Fall „std“, dem Hindcast fehlen die
  Profilebenen. Das ist die Variante „Standard-Lapse statt PAP 4“. (a)+(c) entfällt: Ohne PAP 4 ändert (a) nichts.

## Befunde vor dem Einfrieren (nicht gewertet, aus Zählung und Probelauf)

- **(b) greift nirgends:** Die kleinste Talzelle der Stufe 1 (unter −600 m, stabil) hat 23 009 Trainingszeilen,
  alle anderen mehr. (b) bleibt wie entschieden eingefroren (Jan) und wird als leer berichtet.
- **Hindcast ohne Profil:** Der Hindcast trägt keine Profilebenen. PAP 4 rechnet dort mit Standard-Lapse, Fall C
  kommt nicht vor, (a) wirkt dort nicht.

## Urteil (rechnet das Skript)

- **Maß:** Für jede Regel (a), (b), (a)+(b), (c) und jede Spur (Hindcast, Punktarchiv) die Differenz des mittleren
  absoluten Fehlers der Ausgabe gegen die heutige Kette, gepaart auf denselben Zeilen.
- **Intervall:** 90 %, Block-Bootstrap über die Ausgabetage, 2 000 Ziehungen, Saat 20261128.
- **Es entscheidet das Punktarchiv** (Jan 28.11.); der Hindcast wird berichtet und entscheidet nichts.
- **Tal besser:** Die Obergrenze des Intervalls liegt unter 0.
- **Kontrolle nicht schlechter:** Der Schätzwert ist ≤ +0,02 K.
- **Urteil je Regel:** „trägt“, wenn beides gilt, sonst „trägt nicht“.
- Das Urteil ändert nichts an der Engine. Es ist eine Messung, kein Stand.
