# Niederschlag mit der Höhe (PG) — A: messen, B: Machbarkeit Luv/Lee

> **Stand: 2026-12-01.** Nur Messung und Plan. Kein Eingriff in `src/`, keiner in `src/pointForecast/**` (STOPP-Grenze), kein Schreiben in die Daten-Repos. Skripte und Ergebnisse unter `audit/niederschlag-hoehe/`. Lokal committet, nicht gepusht.

## 1. Frage

Der Gletscher-Job legt auf den Niederschlag von buscosun Fusion einen Faktor je Land (1,79 CH / 2,33 AT). Zwei Fragen dazu:

- **A** — Wie viel mehr fällt weiter oben, gemessen? Als Verhältnis *gemessen / Modell* in Abhängigkeit von (Stationshöhe − Höhe der Modellfläche) und von der Stationshöhe.
- **B** — Lässt sich Luv und Lee mit dem linearen Modell von Smith & Barstad (2004) aus dem rechnen, was wir haben? Nur Machbarkeit.

## 2. Daten

| Linie | Gemessen | Modell | Umfang |
|---|---|---|---|
| **H** Hindcast | `C:\dev\buscosun-hindcast\truth\` — Stundensummen DWD CDC (`rr1`), GeoSphere und MeteoSwiss (`rr1h`; `rr1` ist dort eine Rate und wird nicht gelesen), beheizte bzw. wägende Messer | Niederschlag des Hindcast-Cubes (`slots\<Tag>\0000.json.gz`, `cube.t1`, Mittel der Quellen), Modellfläche `hModEff` | 1 250 Tage (25.05.2023 – 26.10.2026; 2 ohne 00-UTC-Slot), 389 Stationen, 437 051 gültige Stationstage, **68 694 Ereignisse** (≥ 5 mm gemessen), 88 568 in Variante S |
| **S** Schnee | Anstieg der Schneehöhe in 24 h an IMIS- und Tiroler Stationen (Schattenpaare aus `buscosun-archiv`), × 0,96 mm je cm (96 kg/m³, E-GM-41, `set`) | Niederschlag von buscosun Fusion 14 im Gletscher-Wetterlauf (`melt/wx/<Lauf>`, Feld `p`, ohne Faktor), Modellfläche ICON-D2 `hsurf-v1.png` | 4 Fenster (24.–28.11.), 53 Stationen, **34 Ereignisse** |

Kein unbeheizter Messer: IMIS `rr` wird nirgends gelesen.

Was die Daten hergeben, bevor ein Verhältnis gerechnet ist: Von 389 Stationen liegen 126 in den Alpen (48 Nordalpen, 46 inneralpin, 32 Südalpen; 119 davon mit Ereignissen im Cube), **35 über 1 500 m, 17 über 2 000 m**. Die Stationen decken (Stationshöhe − Modellfläche) von −700 bis +450 m (10.–90. Perzentil); nur 14 Stationen des Fit-Satzes stehen mehr als 100 m über der Modellfläche.

## 3. Eingefrorene Regel

`audit/niederschlag-hoehe/freeze.json`, sha256 `d7f03307fdc90819441fae776401764779cbd31764c5e1c7b306b50a39a531b3` (LF), Commit `36c46cfd` — vor der ersten Rechnung eines Verhältnisses. Bis dahin war nur die Form der Daten gelesen (Schlüssel, Spalten, Zählungen). Die Skripte prüfen den Hash vor dem Lauf; die Urteile rechnet `pg-score.mjs`.

- **Ereignis:** Stationstag (24 Stempel 00–23 UTC, stundenweise gepaart, ≥ 22 Paare) mit ≥ 5 mm gemessen. **Variante S** (Nebenrechnung, ganze Kette): max(gemessen, Modell) ≥ 5 mm — nimmt die Auswahl über den Zähler heraus.
- **Größe:** je Station R = Σ gemessen / Σ Modell über ihre Ereignisse (≥ 10 Ereignisse); ln R = a + b · dz/100, gewichtet mit der Ereigniszahl; dazu dieselbe Form über der Stationshöhe und eine Konstante je Gruppe.
- **Streuung:** 5.–95. Perzentil aus 2 000 Ziehungen über die *Stationen* (die Station ist die unabhängige Einheit, nicht das Ereignis).
- **Zurückgehaltenes Fünftel:** je Klasse der Alpenteilung nach sha256 der Kennung; 78 Stationen, in keinem Fit.
- **Gewinn:** MAE der Ereignissummen am zurückgehaltenen Fünftel; *Gewinn des Höhenterms* = gegen eine Konstante je Gruppe (das ist die Zahl der Tabelle), daneben gegen das rohe Modell.
- **Regionen:** Gletscherregionen des Katalogs `20261120-1` (Station gehört zur Region des nächsten Katalog-Gletschers bis 25 km, `set`) und die Teilung Nordalpen / inneralpin / Südalpen über zwei von Hand gezogene Linien (`set`, in der Datei).
- **Dünn:** unter 30 Ereignissen im Fit oder im zurückgehaltenen Fünftel, unter 5 Fit-Stationen oder unter 2 zurückgehaltenen.
- **Brauchbar als Regel:** nicht dünn, Streuung der Steigung ohne die Null, Gewinn > 0 in beiden Varianten, gleiches Vorzeichen in Winter- und Sommerhalbjahr.
- **Gegenproben:** Höhen unter den Stationen vertauscht (darf keine Steigung und keinen Gewinn finden); eine eingebaute Steigung von 5 % je 100 m (muss wiedergefunden werden).

## 4. Ergebnis Teil A

### 4.1 Tabelle (Linie H, alle Jahreszeiten)

| Gruppe | je 100 m über der Modellfläche (5–95 %) | je 100 m Stationshöhe | Stationen Fit / zurück | Ereignisse Fit / zurück | Gewinn Höhenterm (5–95 %) | Gewinn gegen roh | Variante S: je 100 m · Gewinn | Winter · Sommer | Urteil |
|---|---|---|---|---|---|---|---|---|---|
| Nordalpen | +1,1 % (−0,1 … +2,8) | −0,1 % | 33 / 10 | 8 828 / 2 686 | +2,5 % (+0,0 … +4,7) | +2,5 % | +1,2 % · +1,8 % | +2,0 % · +0,5 % | zu unsicher |
| inneralpin | +0,5 % (−0,5 … +1,6) | −0,1 % | 35 / 9 | 7 000 / 1 888 | +0,7 % (−0,2 … +1,8) | −2,4 % | +1,0 % · +0,6 % | +0,4 % · +0,4 % | zu unsicher |
| Südalpen | +0,4 % (−0,5 … +1,6) | −0,2 % | 26 / 6 | 5 271 / 1 318 | +0,8 % (−0,3 … +2,7) | −1,3 % | +0,8 % · +0,8 % | −0,2 % · +0,9 % | zu unsicher (Vorzeichen Winter ≠ Sommer) |
| **Alpen gesamt** | **+0,6 % (−0,0 … +1,3)** | −0,0 % | 94 / 25 | 21 099 / 5 892 | +1,2 % (+0,4 … +2,1) | +0,3 % | +1,0 % · +1,0 % | +0,9 % · +0,5 % | zu unsicher |
| CH-Gletscherregionen gesamt | +1,0 % (+0,3 … +2,0) | +0,5 % | 35 / 10 | 8 034 / 2 582 | +2,8 % (+0,4 … +4,9) | +3,1 % | +1,3 % · +2,1 % | +1,8 % · +0,5 % | nach der Regel brauchbar — **Gegenprobe rot**, nicht belastbar |
| AT-Gletscherregionen gesamt | +1,1 % (−0,2 … +2,8) | −0,0 % | 22 / 5 | 5 329 / 1 057 | +0,4 % (−0,7 … +2,1) | −1,3 % | +1,5 % · −0,7 % | +0,2 % · +1,6 % | zu unsicher |
| ch-ost | +0,3 % (−1,0 … +1,9) | +0,1 % | 17 / 4 | 3 867 / 1 079 | +2,1 % (+1,2 … +2,5) | +2,0 % | +0,4 % · +2,1 % | +0,2 % · +0,4 % | zu unsicher |
| ch-mitte-ost | +1,6 % (−2,3 … +4,5) | +1,6 % | 6 / 3 | 1 612 / 782 | +0,3 % (−1,9 … +2,0) | −2,1 % | +1,9 % · +0,5 % | +3,3 % · +0,3 % | zu unsicher |

Die volle Tabelle (alle 32 Gruppen, drei Klassen, zwei Varianten) steht in `niederschlag-hoehe/report.md` und `report.json`.

### 4.2 Wo die Daten zu dünn sind

**24 der 26 Gletscherregionen** (Fit- + zurückgehaltene Stationen): at-allgaeuer-alpen 1+0 · at-ankogel-hochalmspitzgruppe 2+2 · at-dachstein 0 · at-defreggergruppe 0 · at-glocknergruppe 2+0 · at-goldberggruppe 1+1 · at-granatspitzgruppe 1+0 · at-hochkoenig 1+0 · at-karnische-alpen 2+0 · at-lechtaler-alpen 4+0 · at-oetztaler-alpen 1+0 · at-raetikon 1+1 · at-rieserfernergruppe 0 · at-samnaungruppe 1+0 · at-schobergruppe 0+1 · at-silvrettagruppe 0 · at-stubaier-alpen 1+0 · at-venedigergruppe 1+0 · at-verwallgruppe 1+0 · at-zillertaler-alpen 2+0 · ch-mitte-west 5+0 · ch-sued 3+2 · ch-west 4+1 · de 1+2. An Ereignissen fehlt es nirgends (je Station 150–400), es fehlt an **Stationen**: eine Steigung über die Höhe lässt sich aus ein bis vier Stationen nicht lesen. Die Ötztaler, Stubaier und Zillertaler Alpen und die Venedigergruppe — 507 der 799 österreichischen Gletscher — haben zusammen fünf Stationen im Hindcast.

Vorland (236 Stationen mit Ereignissen): kein Fit über dz, weil die Stationen dort nur 150 m um die Modellfläche streuen. Über der Stationshöhe fällt das Verhältnis dort leicht (−0,6 % je 100 m, −1,0 … −0,2).

### 4.3 Nach Höhenstufe (Alpen, Fit-Stationen, beschreibend)

| Station − Modellfläche | Stationen | Ereignisse | Verhältnis Median (10–90 %) | mittlere Stationshöhe |
|---|---|---|---|---|
| unter −600 m | 17 | 3 540 | 0,96 (0,82 … 1,08) | 1 036 m |
| −600 … −300 m | 25 | 5 559 | 1,04 (0,84 … 1,32) | 796 m |
| −300 … −100 m | 16 | 3 808 | 1,08 (0,94 … 1,20) | 561 m |
| −100 … +100 m | 22 | 4 601 | 1,15 (1,00 … 1,27) | 434 m |
| +100 … +300 m | 3 | 761 | 1,16 (1,02 … 1,18) | 2 327 m |
| +300 … +600 m | 3 | 966 | 1,05 (0,97 … 1,06) | 1 618 m |
| über +600 m | 8 | 1 864 | 0,99 (0,81 … 1,23) | 2 111 m |

Kein Anstieg nach oben: die acht Stationen, die mehr als 600 m über der Modellfläche stehen, messen im Mittel so viel, wie der Cube hält. Das Niveau selbst (1,0–1,15) ist kein Fehler des Modells — die Auswahl „≥ 5 mm gemessen“ zählt verpasste Ereignisse und lässt Fehlalarme weg. In Variante S liegt das Niveau der Alpen bei 0,92: der Cube hält dort rund 8 % mehr, als die Messer fangen.

### 4.4 Gegenproben

- **Eingebaute Steigung** (5 % je 100 m): in jeder Gruppe wiedergefunden (Verschiebung 0,0499–0,0501).
- **Vertauschte Höhen**, die eine eingefrorene Ziehung: grün in Nordalpen, inneralpin, AT-Gletscherregionen; **rot** in Südalpen, Alpen gesamt, ch-ost, ch-mitte-ost und CH-Gletscherregionen — dort bringt eine zufällige Zuordnung der Höhen denselben Gewinn wie die echte. Für die einzige Gruppe, die nach der Regel „brauchbar“ wäre (CH-Gletscherregionen), heißt das nach dem eingefrorenen Wortlaut: nicht belastbar.
- Dazu, nicht eingefroren und ohne Einfluss auf ein Urteil: 200 Vertauschungen. Anteil mit mindestens so großer Steigung wie der gemessenen — Alpen gesamt 11 %, Nordalpen 12 % (Winter 1,5 %), CH-Gletscherregionen 7,5 % (Winter 0,5 %), inneralpin 47 %, Südalpen 45 %.

Das einzige Signal, das in mehreren Lesarten wiederkehrt: **Nordseite im Winterhalbjahr, rund +2 % je 100 m** (Nordalpen Winter +2,0 %, −0,1 … +3,5; CH-Gletscherregionen Winter +1,8 %, +0,3 … +2,6). Auch das trägt die Regel nicht allein.

### 4.5 Linie S — Schneehöhe gegen buscosun Fusion

| Gruppe | Ereignisse (Fit / zurück) | Σ gemessen / Σ Fusion | je 100 m über der Modellfläche (5–95 %) | Urteil |
|---|---|---|---|---|
| CH (IMIS) | 18 (16 / 2) | 2,17 | +1,9 % (−1,7 … +6,4) | zu dünn |
| AT (Tirol) | 16 (12 / 4) | 1,33 | −4,0 % (−6,4 … −0,5) | zu dünn |
| alle | 34 (28 / 6) | 1,60 | +0,4 % (−2,6 … +3,7) | zu dünn |

Vier Fenster, im Kern ein Schneefall (25./26.11., 28 der 34 Ereignisse). Das Niveau hängt an der gesetzten Dichte und an der Auswahl; gelesen wird nur, dass auch hier keine Steigung zu sehen ist. Das Fenster 23.→24.11. fehlt (keine Paare zu Lauf A), die Fenster ab 28.11. fehlen, weil das Archiv am 29. und 30.11. keinen 17-UTC-Lauf hält (V-PG-2).

## 5. Urteil Teil A

- **Je Region:** keine Gletscherregion trägt eine eigene Regel — 24 zu dünn, ch-ost und ch-mitte-ost zu unsicher.
- **Nordalpen, inneralpin, Südalpen:** zu unsicher. Die Steigung liegt bei +0,4 bis +1,1 % je 100 m, die Null liegt in jeder Streuung; der Höhenterm nimmt am zurückgehaltenen Fünftel 0,7–2,5 % vom Fehler der Ereignissummen.
- **Ein alpenweiter Wert:** nein. Nach der eingefrorenen Regel fällt er an den Nordalpen durch (MAE 5,44 gegen 5,36 mit eigenem Fit, mehr als 1 % schlechter), und seine eigene Streuung (−0,0 … +1,3 %) schließt die Null ein.
- **Was daraus folgt:** An den Regenmessern steigt *gemessen / Modell* mit der Höhe über der Modellfläche nicht nachweisbar. Der Cube hält die Höhenabhängigkeit, die die Messer sehen, schon selbst. Selbst die obere Grenze (+1,3 % je 100 m) ergäbe bei 500–1 000 m über der Modellfläche +7 bis +14 % — die Gletscherfaktoren 1,79 und 2,33 erklärt das nicht.
- **Was daraus nicht folgt:** dass auf den Gletschern nicht mehr liegt. Die Messer reichen bis 2 300 m und stehen selten über der Modellfläche; im Schnee und im Wind fangen sie zu wenig, und das wächst mit der Höhe (wirkt gegen die Steigung). Was der Faktor am Gletscher abbildet — Schnee, den Wind und Lawinen in die Mulden tragen — misst kein Regenmesser. Die Wahrheit dafür bleibt die Winterbilanz und die Schneehöhe am Gletscher (Linie GM).

## 6. Teil B — Luv und Lee mit dem linearen Modell (Smith & Barstad 2004)

Nur Machbarkeit, nichts gebaut. `pg-lt-cost.py` misst die Kosten an einem künstlichen Rücken (die Kosten der FFT hängen nicht vom Gelände ab).

### 6.1 Was das Modell braucht

| Eingabe | Haben wir | Woher / was fehlt |
|---|---|---|
| Gelände h(x, y) mit Anströmstrecke | teilweise | GLO-30-Cache `buscosun-glacier-cache\raw\dem`: 16 Kacheln (640 MB), dazu 6 in `raw\dem-n45`, über den Gletschern. Für die Anströmung von Norden und Süden rund 60 Kacheln (N44–N49, E005–E017), einmal auf 1 km gemittelt = eine statische Datei von wenigen MB |
| Anströmung U, V (Schichtmittel bis ≈ 3 km) | ja | `atmo/v1`: u, v auf 43 Modellflächen, 0,1°, stündlich, 0–48 h |
| feuchte Stabilität N_m | ja, abgeleitet | aus t, p, rh von `atmo/v1`. Die Höhe der Modellflächen steht nicht im Produkt — hypsometrisch aus p und t ab der Modellfläche |
| Feuchte: Bezugstemperatur, Skalenhöhe des Wasserdampfs H_w, Empfindlichkeit C_w | ja, abgeleitet | aus t, rh, p derselben Säule |
| Sättigung (das Modell rechnet gesättigte Strömung) | ja | rh der Schicht als Schalter, dazu der Niederschlag von buscosun Fusion selbst (wo er null ist, bleibt er null) |
| Hintergrund-Niederschlag | ja | Niederschlag von buscosun Fusion in der Zelle (nur gelesen); das Modell verteilt ihn um, die Zellsumme bleibt |
| Umwandlungs- und Fallzeit τ_c, τ_f | nein | zu fitten |
| Wind in der Höhe für den Fit an vergangenen Jahren | **nein** | Der Hindcast hält T und rF auf 925/850/700 hPa, aber keinen Wind über 10 m; `atmo/v1` behält zwei Läufe und wird nicht archiviert (V-PG-3) |

### 6.2 Gitter, Zeitschritt, Kosten

- **Gitter 1 km**, Kacheln 256 km mit 128 km Rand (FFT 512²), jede Kachel mit der Säule ihrer eigenen Anströmung; Übergänge im Überlapp gemischt. Feiner bringt nichts: mit τ ≈ 1 000 s und 15 m/s verschmiert das Modell selbst über 15 km. 250 m kostet das Zwölffache.
- **Zeitschritt 1 h**, 0–48 h (so weit reicht `atmo/v1`); dahinter kein Luv/Lee aus dieser Quelle.
- **Kosten, gemessen** (dieser Rechner, numpy): Alpen (32 Kacheln) **3,7 s je Stunde, 3,0 min je 48-h-Lauf**, 25 MB; ganz DACH (72 Kacheln) 10,8 s je Stunde, 8,9 min je Lauf; Alpen 500 m 15 s je Stunde; Alpen 250 m 45 s je Stunde und 0,4 GB. Dazu 60 MB Lesen je `atmo`-Lauf. Auf dem Runner des Gletscher-Jobs läuft Python schon (`terrain_params.py`).

### 6.3 Was zu fitten ist

1. **τ_c** (Umwandlung) und 2. **τ_f** (Fallzeit), je 200–2 000 s — sie legen fest, wie weit der Niederschlag hinter den Kamm getragen wird. Aus den Daten sind sie kaum zu trennen; ein gemeinsames τ ist der ehrliche erste Fit.
3. **Der Feuchte-Schalter** (ab welcher rh der Schicht die Hebung Niederschlag macht) bzw. die Stärke, mit der das Muster auf den Niederschlag von buscosun Fusion wirkt (0 = aus, 1 = voll).

Mit den Daten aus Teil A allein geht das nicht: dem Hindcast fehlt der Höhenwind, und die Messer zeigen fast keine Höhenabhängigkeit, an der sich τ festmachen ließe (Abschnitt 5). Brauchbare Wahrheit für den Fit sind die Schneehöhen-Anstiege der IMIS- und Tiroler Stationen je Ereignis *mit* der Anströmung des Tages — die sammelt sich erst ab jetzt.

### 6.4 Grenzen des Modells

Linear und stationär: keine Umströmung (an den Alpen ist U / (N · h) ≈ 0,6 — die Strömung staut und teilt sich, das Modell überzeichnet dann das Luv), keine Konvektion (Sommer), keine Verfrachtung von Schnee am Boden. Es beschreibt Luv und Lee im Maßstab 10–100 km, nicht die Mulde hinter dem Grat.

### 6.5 Wo es sitzen würde

**Empfehlung: als eigenes Korrekturprodukt, das der Gletscher-Job anwendet — nicht in buscosun Fusion.** Gründe: (1) An den Stationen, an denen buscosun Fusion geprüft wird, zeigt Teil A keinen Bedarf; ein Eingriff in den Motor hätte dort nichts zu gewinnen und müsste durch den Prüfstand. (2) Die Wahrheit, an der sich Luv/Lee beweisen muss, liegt am Gletscher (Schneehöhe, Winterbilanz), also dort, wo der Gletscher-Job schon Schattenpaare schreibt. (3) Ein Feld „Verhältnis je Stunde, 1 km, Alpen“ lässt sich wie `GLACIER_TERRAIN` als Schatten neben den veröffentlichten Lauf legen und nach eingefrorener Regel gegen den Faktor je Land messen, ohne dass sich ein veröffentlichter Wert ändert. Es ersetzt nicht das Niveau des Faktors, nur seine Verteilung im Raum.

## 7. Entscheidungen (Jan)

- **E-PG-1** — Ergebnis A annehmen: keine Höhenregel aus den Regenmessern, weder je Region noch alpenweit.
- **E-PG-2** — Teil B als Schattenprodukt des Gletscher-Jobs bauen (ja / nein / später). Vorher nötig: E-PG-3.
- **E-PG-3** — die Anströmung archivieren: je Gletscherregion und Stunde eine Säule aus `atmo/v1` (U, V, N_m, T, rh der Schicht; wenige KB je Lauf) in `buscosun-archiv`, damit ein Fit in einigen Wochen Ereignisse *mit* Wind hat.

## 8. Befunde

- **V-PG-1** — Der Hindcast hält 35 Stationen über 1 500 m; 24 von 26 Gletscherregionen haben zu wenige Stationen für eine eigene Aussage. *Mehrwert:* mit allen TAWES- und SwissMetNet-Niederschlagsstationen (nicht nur den Archivpunkten) ließe sich je Region rechnen. *Skizze:* `extract_truth.mjs` um eine Liste „nur Niederschlag“ erweitern; die Modellseite bräuchte die Cube-Zellen dieser Punkte (neuer Extrakt, mehrere Stunden Transfer).
- **V-PG-2** — `buscosun-archiv` hält am 29.11. nur `pairs-2026112905` und am 30.11. `pairs-2026113016`; ein 17-UTC-Lauf fehlt an beiden Tagen. *Mehrwert:* die 24-h-Fenster der Linie GM (`gm11-windows.mjs`) und dieser Messung hängen an 17 UTC und reißen dort. *Skizze:* Laufzeiten des Gletscher-Jobs seit 28.11. ansehen; Fenster über „nächster Lauf zu 17 UTC ± 1 h“ definieren.
- **V-PG-3** — `atmo/v1` behält zwei Läufe, niemand archiviert sie; der Hindcast hat keinen Höhenwind. *Mehrwert:* ohne das lässt sich kein Luv/Lee-Modell an vergangenen Ereignissen fitten. *Skizze:* E-PG-3.
- **V-PG-4** — Bei symmetrischer Auswahl hält der Cube in den Alpen rund 8 % mehr Niederschlag, als die Messer fangen (Niveau 0,92), im Vorland gleich viel (1,01). *Mehrwert:* Größenordnung des bekannten Fangfehlers; ein Hinweis, dass das Niveau von buscosun Fusion im Gebirge nicht zu niedrig liegt. *Skizze:* nach fest/flüssig getrennt auswerten (Temperatur der Station liegt in der Wahrheit).
- **V-PG-5** — Die eingefrorene Gegenprobe „eine Vertauschung“ ist selbst ein Zufallswurf (rot in fünf Gruppen, darunter solche, in denen 200 Vertauschungen nichts Auffälliges zeigen). *Mehrwert:* eine Gegenprobe, die nicht würfelt. *Skizze:* in der nächsten Regel 200 Vertauschungen und eine Schwelle auf ihren Anteil einfrieren.
- **V-PG-6** — Vor dem 17.06.2026 ist die Modellseite die Tag-0-Reihe (Vorlauf 0–3 h), danach der 00-UTC-Lauf (0–23 h); der Sommer 2026 hat damit ein anderes Vorhersagealter. *Skizze:* bei einer Wiederholung nach Route getrennt ausweisen.

## 9. Belege

| Datei | Inhalt |
|---|---|
| `freeze.json`, `freeze.sha256` | eingefrorene Regel (Commit `36c46cfd`) |
| `pg-extract.mjs` | Stationstage aus Wahrheit und Slots; rechnet kein Verhältnis. Ausgabe `C:\dev\buscosun-glacier-cache\pg\station-days.json.gz` (sha256 `2f56e4a8…`, 158 s) |
| `pg-score.mjs` → `report.json`, `report.md` | Fit, Streuung, zurückgehaltenes Fünftel, Gegenproben, Urteile |
| `pg-snow.mjs` → `snow-report.json` | Linie S, liest Archiv und Daten-Repo nur per GET |
| `pg-lt-cost.py` → `lt-cost.json` | Kostenprobe Teil B |

Kein Eingriff in `src/`; typecheck, Build und Budget sind davon nicht berührt und nicht gelaufen. Die Selbstprüfung 1–5 (Funktionserhalt, Desktop, Touch, Konsole, Long Tasks) hat hier keinen Gegenstand.
