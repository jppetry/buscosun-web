# buscosun Fusion 17 — Temperatur an Gipfeln ohne Station (V-VS-1)

Stand 01.01.2027. Auftrag Jan: „gehe dem nach und korrigiere ihn und pushe ihn“. **An**, Rückfall `?lh=0` (= Fusion 16), Rückweg im Code `FUSION17_LEARNED_HEIGHT = 0`.

## 1. Der Fehler

Am Treffauer (2 206 m) zeigte der Vertikalschnitt +2,4 °C; die Stationen ringsum passten zu rund −5 °C. Weitere Punkte ohne Station am selben Abend: Watzmann +1,5 °C, Hochkönig −1,6 °C. An Orten mit eigener Messung fiel es nicht auf, weil die Messung den Wert geraderückt.

## 2. Die Ursache

Zerlegt am 01.01.2027, 17 Uhr UTC, ohne Messungen gerechnet:

| Schritt | Treffauer |
|---|---|
| Modellboden 1 202 m | +0,7 °C |
| nach Höhenkorrektur und Höhenregel (Fusion 16) | **−3,7 °C** |
| nach der Lernstufe | **+3,4 °C** |

- Die Lernstufe (Form K) bekommt die Temperatur am **Modellboden** und muss die Abnahme bis zum Ort selbst lernen (Merkmale `dh`, `absDh`, `dh·dCos1`, `dh·hCos1`).
- Ihre Lauf-Route (0–120 h) hat 97 Tage gesehen, alle von Juni bis September. Der Jahresanteil wird in den Winter hinein hochgerechnet, und die Talstationen prägen die Steigung. Übrig bleiben im Winter rund 2 K je 1 000 m statt rund 6,5 K.
- Dazu schlägt `dTsfc·tpi500` (kalter Modellboden × Gipfellage) an scharfen Gipfeln rund 3 K auf.
- Die Messung zu Fusion 16 (GM-T7) lief ausdrücklich ohne Lernstufe; deshalb blieb es dort unentdeckt. Der Fehler ist älter als Fusion 16: auch davor setzte die Lernstufe die Höhenkorrektur zurück.

## 3. Die Korrektur

Über dem Modellboden tritt die gelernte Temperatur hinter den Wert nach Höhenkorrektur und Höhenregel zurück: bis 100 m wie bisher, ab 500 m ganz (`learnedHeightShare` in `fusion/heightRule.ts`, Option `learnedHeight`). Der Taupunkt wird nur auf die neue Temperatur begrenzt. Am Modellboden und im Tal ändert sich nichts. Die Regel wirkt nur zusammen mit der Höhenregel; `?hr=0` bleibt genau Fusion 15.

## 4. Messung

Regel vor dem Lauf eingefroren: `fusion-hoehe/freeze-h.json`, sha256 `6fdd1ae1…`. Auswahl der Variante auf jedem dritten Tag vom 14.09. bis 30.11., Urteil durch das Skript (`judge.mjs`) auf den ungesehenen Tagen 05.–29.12.2026. Stationen des Punktarchivs über dem Modellboden, ohne Messung und ohne Stationsprodukt gerechnet. Zur Wahl standen „zurücktreten“ und „Lernstufe mit dh = 0“; gewählt wurde „zurücktreten“.

Mittlerer Fehler der Temperatur im Dezember (Abweichung in Klammern), K:

| über dem Modellboden | t1, bis ≈ 48 h | t2, ≈ 51–120 h | t3, ab ≈ 126 h |
|---|---|---|---|
| 100–300 m | 1,33 → 1,16 | 1,40 → 1,24 | 2,51 → 2,52 |
| 300–600 m | 2,39 → 1,21 | 3,55 → 1,23 | 2,65 → 2,70 |
| über 600 m | 4,25 (+4,2) → **1,14** (+0,6) | 6,51 (+6,5) → **1,31** (+0,5) | 5,16 (+3,9) → **3,12** (−2,2) |

Urteil über 300 m: t1 −2,0 K [−2,4, −1,6], t2 −3,6 K [−4,2, −3,1], t3 −1,1 K [−1,7, −0,7] (90 %). Taupunkt t1 gleich, t2 −0,4 K, t3 −0,3 K.

Dieselben Punkte am 01.01.2027 ohne Messung, vorher → nachher: Treffauer +3,4 → −3,7 °C, Watzmann +1,5 → −5,6 °C, Hochkönig −1,6 → −9,5 °C, Zugspitze −7,8 → −10,7 °C (MOSMIX −11,8 °C).

## 5. Grenzen

- Der Sommer ist nicht gemessen (kein 700 hPa vor dem 14.09.2026). Kein Prüfstand-Urteil.
- 13–21 Stationen je Zeile ab 300 m, alle aus dem Trainingsnetz der Lernstufe. An fremden Gipfeln kann der alte Fehler größer gewesen sein.
- Die Streuung (σ) der Lernstufe bleibt unverändert, obwohl der Fehler jetzt kleiner ist.
- Ab dem sechsten Tag ist es hoch über dem Modellboden jetzt im Mittel 2 K zu kalt (vorher 4 K zu warm).
- Ohne nahe Messung bleibt das Modell die einzige Auskunft; eine örtliche Föhn- oder Warmluftlage kann abweichen.

| V-… | Befund | Skizze |
|---|---|---|
| V-FH-1 | Lernstufe im Tal: dieselbe Steigung wirkt unter dem Modellboden in die andere Richtung (Winter, zu kalt) | eigene Messung mit Wintertagen, dann neuer Fit mit getrennten Merkmalen über und unter dem Modellboden |
| V-FH-2 | Gelernte Tabelle 91 Tage alt (Grenze 120), Stationswert-Tabelle 94 Tage (Nachfit ab 45 fällig) | Nachfit mit Winterdaten; bis dahin wirken die Tabellen weiter und melden sich als veraltet |
