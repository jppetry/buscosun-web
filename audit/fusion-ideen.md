# Was buscosun Fusion noch besser machen würde — Ideen mit Messwerten

Stand 01.01.2027, nach Fusion 18. Auftrag Jan: „Mach ein Brainstorming, was noch riesen Vorteile bieten würde … nur an konkreten Werten oder Tatsachen“. Nichts davon ist gebaut, außer wo es dabeisteht.

**Wichtig zum Lesen:** §1 und §2 messen den gelernten Wert **vor** der Anpassung an Messungen. An Stationen mit eigener Messung kommt davon weniger an (bei Fusion 18 blieb die Temperatur dort gleich, ohne Station wurde sie 0,1 K besser). Der Dezember wurde inzwischen mehrfach angesehen; ein Urteil zum Einschalten braucht frische Tage ab Januar.

## 1. Nichtlineares Verfahren (Entscheidungsbäume) statt Geraden — gemessen

`fusion-ideen/boost.py`: HistGradientBoosting, gelernt bis 30.11., geprüft an Ausgaben 05.–30.12.2026 (Stichprobe je 50 %). Mittlerer Fehler:

| | Fusion 17 | Fusion 18 | Bäume | Bäume an fremden Stationen |
|---|---|---|---|---|
| Temperatur 0–48 h | 1,24 | 1,14 | 1,00 | **1,05** |
| Taupunkt 0–48 h | 1,59 | 1,04 | 0,96 | **0,99** |
| Böen 0–48 h (m/s) | 1,85 | = 17 | 1,56 | **1,75** |
| Temperatur 49–120 h | 1,48 | = 17 | 1,32 | **1,36** |
| Böen 49–120 h | 2,32 | = 17 | 1,99 | **2,15** |

Der lineare Nachfit war bei der Temperatur 49–120 h schlechter als heute (1,56), die Bäume sind besser. Tiefe Täler (mehr als 300 m unter dem Modellboden): 2,41 → 1,89 an fremden Stationen. Die frühere Schätzung (V-FX-13: wenig zu holen) ist damit widerlegt. Offen: Größe der Datei und Rechenzeit im Browser, Verteilung (σ), ganze Kette, frische Tage.

## 2. Aus den Fehlern der letzten 20 Tage lernen — gemessen

`fusion-ideen/online.mjs`, Ausgaben 05.10.–30.12.2026, nur Messungen von vor der Ausgabe. Heute (Fusion 17) → Abzug je Höhenband (überall möglich) → je Station:

| | heute | Höhenband | Station |
|---|---|---|---|
| Wolken 0–48 h (Prozentpunkte) | 19,2 | 18,1 | 17,9 |
| Wolken 49–120 h | 23,5 | **21,1** | 21,0 |
| Taupunkt 49–120 h | 1,69 | 1,58 | 1,53 |
| Temperatur 121–240 h | 2,64 | 2,55 | 2,49 |
| Böen 121–240 h | 2,85 | 2,91 | **2,58** |

Ab Tag 11 schadet es (Temperatur 3,25 → 3,46). Im Dezember allein half es bei der Temperatur ab Tag 3 nicht (1,48 → 1,57): es muss gedämpft werden.

## 3. Tag 11–14 — gemessen

- Temperatur 241–336 h, Okt.–Dez.: Fusion 3,25 K, reine Klimatologie 3,07 K (Dezember 4,43 gegen 3,69). Der Langfrist-Schritt mischt bei der Temperatur dort bewusst nicht mit Klima (V-F10-7, Herbstdaten).
- Mit laufend gelernter Dämpfung 3,11 K, im Dezember 4,08 K.
- IFS-Ensemblemittel: gebaut, aus. Roh gegen einen Einzellauf bei 126–240 / 246–336 h: Temperatur 14 / 23 %, Wind 13 / 16 %, Böen 10 / 12 % besser; gegen das Mittel zweier Läufe bei der Temperatur erst ab Tag 11 (`fusion-ausbau.md`, AX-6).

## 4. Orte ohne eigene Messung — Lücke gemessen, Gewinn nicht

Prüfstand 22.10. (Fusion 13), Temperatur 0–6 h: an Stationen 0,64 K, ohne eigene Station 1,25 K. Straßenwetterstationen (1 168 neue Orte in Deutschland) sind gebaut und aus (Kandidat Fusion 19), Gewinn nie gemessen. Bergwind: 364 Stationen, erst nach mindestens 14 Tagen Versatzmessung.

## 5. Regen — Problem gemessen, Lösung offen

Rund die Hälfte aller Regenstunden liegt bei einer Wahrscheinlichkeit unter 10 % (`fusion-ausbau.md` §6l). Nachkalibrieren half in 0 von 24 Fällen; es fehlt Information. Kandidaten ohne Messwert: RUC-EPS (20 Mitglieder), Streuung von ICON-CH, flächige Radarwahrheit zum Lernen.

## 6. Schon gemessen und verworfen — nicht noch einmal

Klimaraster (0 von 72 Fällen anders), Hürde nachkalibrieren, Td-Parameter je Land, Nachbaranker dämpfen, σ-Skala je Stunde für Wind, gestutzte Normalverteilung an Stationen, linearer Nachfit ab 49 h (`fusion-winterfit.md`).

## Reihenfolge

1. Bäume für Temperatur, Taupunkt, Böen bis Tag 5, 2. laufendes Lernen für Wolken und Taupunkt, 3. Tag 11–14, 4. Straßenstationen messen, 5. Regen mit neuen Eingängen.
