# F17 — gelernte Schneestufe für buscosun Fusion (Kandidat `fusion-17k`)

> Jans Auftrag vom 01.12.2026: von null bis zu einem einschaltbaren, gemessenen und beurteilten Kandidaten. Erste Sitzung am Abend bei Schritt 2 an der Speicherregel gestoppt (frei 1,95–2,76 GB, andere Sitzungen); auf Jans Wort („Speicher ist jetzt frei“) ab Schritt 2 fortgesetzt. **Nichts eingeschaltet, `FUSION_CURRENT` bleibt 15, die Nummer 17 ist nur als Kandidat-Eintrag belegt (Wert 0), nichts gepusht, nichts in `buscosun-data` oder `buscosun-archiv`.**
>
> Messdaten: WSL-Institut für Schnee- und Lawinenforschung SLF, <https://www.slf.ch>, CC BY 4.0. Modelldaten: Open-Meteo.com (CC BY 4.0) über AWS Open Data; DWD, MeteoSchweiz, ECMWF. Gelände: Copernicus DEM GLO-30, © DLR e.V. 2010–2014 und © Airbus Defence and Space GmbH 2014–2018, bereitgestellt unter COPERNICUS von der Europäischen Union und der ESA.

## 0. Urteil in einem Wort: **nicht einschaltbar**

Keine der drei Formen besteht die eingefrorene Regel. **B**, der Motorkandidat, ist „teilweise besser“: nur die Saisonsumme (+15 → +2 %), dafür schlechter bei innerhalb ×1,5 (−5 Punkte) und bei der Ereignis-Abweichung (−24 → −31 %). Das ist kein Zustand, den der Sammler in 14 Tagen umdrehen könnte: schon der fast analysenahe Tag 0 sagt Nein.

## 1. Stand je Schritt

| Schritt | Stand | Beleg (Commit) |
|---|---|---|
| 0 Urteil einfrieren | fertig | `fusion-17/freeze-f17.json`, sha256 **`eac0b3282856a6e2d0bbb3e48df6c7c3d7bce7ba876986a453a14be4eced124e`** (LF) — `796632c4` |
| 1 Gates | fertig (im Freeze, nur Listen und Dateiköpfe) | §2 |
| 2 Merkmale | fertig: Rückblick 36 Monate (near + far), 0 Fehler, **55 488 Feld-Tage = NS-Rückblick auf 0,00 mm** (`f17-check.mjs`), Merkmalstabelle 54 693 Ablesungen an 102 Feldern (100 in der Maske) | `5a01220f`, `04dd6458` |
| 3 NS4 | fertig | `tables-f17.md` (NS4) — `43821732` |
| 4 Fit A, B, C (nur Training) | fertig, vor der ersten Testwertung committet | `fit.json` — `04dd6458` |
| 5 Urteil | fertig, vom Skript geschrieben | `report-f17.json`, `tables-f17.md` — `43821732` |
| 6 Smith & Barstad | **offen** (§7) | — |
| 7 Motor | fertig: Option `alpineSnow`, Eintrag n 17 (Wert 0), `?asnow=1/0`; **Identität gezeigt** | `b2139eb6`, `aa21757f` (`identity.json`) |
| 8 Messung wie ein Stand | 8a gezeigt, 8b **halb** (außerhalb der Maske gezeigt, W1 innen offen), 8c/8d strukturell beantwortet | §6 |
| 9 Bericht | dieses Dokument | — |

## 2. Gates (Schritt 1)

- **(a) Höhenwind:** liegt im Archiv. Wind und Feuchte auf 850/700 hPa gibt es in `s3://openmeteo/data/` für ICON-D2, ICON-EU, IFS und AIFS, Kosten ≈ 0,3 GB / 5–10 min für 102 Felder. **Der Würfel trägt aber keinen Höhenwind** (nur T/rF 925/850/700), deshalb rechnen alle Formen mit dem 10-m-Wind der Antwort (Weg B, im Freeze festgelegt).
- **(b) Tag 1/2 der groben Modelle:** liegen für die 19 nahen Felder schon lokal (dynamical.org-Läufe mit allen Vorläufen: IFS ENS und AIFS ab 04/2024, ICON-EU ab 10.02.2026). Für alle 102 Felder wären es ≈ 100 GB / 8–10 h; nichts geladen.

## 3. Was gemessen wird

Training: 77 Felder × Winter 2023/24 + 2024/25, das sind 27 813 Ablesungen und 10 556 Schneefenster; ρ_train 115 kg/m³. Test: das zurückgehaltene Fünftel in allen Wintern plus Winter 2025/26 an allen Feldern, zusammen 25 793 Ablesungen an 97 Feldern mit 1 358 Ereignissen (mit Wasserwert). Maske: Box 5,9–16,3° O / 45,6–48,0° N, alpin nach den Linien von PG/NS, Punkt ≥ 800 m (`set`). Außerhalb liegen Bellinzona (230 m) und Thusis (701 m).

**Die Formen (B ist der Motorkandidat):**

- **A** — Probit P(Schneetag) mit 15 Merkmalen; Schnitt 0,30 (größter mit Trainings-POD ≥ 0,92; erreicht 0,923).
- **B** — A + quasi-Poisson-Faktor auf die Menge behaltener Fenster: k = exp(−1,528 + 0,540·U20 + 1,146·lnR + 0,628·dz + 0,155·inner + 0,324·süd), begrenzt auf [0,25; 4]. Standardfehler in derselben Reihenfolge: 0,292 · 0,180 · 0,234 · 0,032 · 0,021 · 0,028; Streuungsfaktor φ 5,3.
- **C** — B auf einer Membermischung je Windsektor × Region (NNLS). Gilt nur im Skript, weil der Würfel keine Einzelmember trägt. Im Training gab es nur 850 Fenster mit allen fünf Membern (AIFS-Reihe fehlt in den Trainingswintern fast ganz).

Alle Koeffizienten mit Standardfehlern stehen in `fit.json`.

## 4. Urteil je Marke (Testsatz, Tag 0, gegen Fusion 15 ohne Korrektur)

Spanne = 90 % aus 2 000 Ziehungen über Felder (Kandidat − roh).

| Marke | roh | A | B (Motorkandidat) | C (nur Skript) |
|---|---|---|---|---|
| 1 innerhalb ×1,5 ≥ +8 Punkte | 54,8 % | 🔴 ±0 | 🔴 **−5** (−8 … −2) | 🔴 −2 (−5 … +1) |
| 2 MAE ≤ −10 % (alle Ablesungen) | 1,52 mm | 🔴 −4 % (−5 … −3) | 🔴 −8 % (−12 … −5) | 🔴 −2 % (−6 … +2) |
| 3 FAR ≤ −10 Punkte bei POD ≥ 90 % | 35,9 % · 95,9 % | 🔴 −9 (−10 … −8), POD 92 % | 🔴 −9 (−10 … −8), POD 92 % | 🟢 −11 (−12 … −10), POD 90,3 % |
| 4 Saison innerhalb ±10 % | +15 % | 🔴 +11 % | 🟢 **+2 %** (Δ −19 … −9) | 🔴 +18 % |
| 5 Süd-Abweichung mindestens halbiert (n 61) | −47 % | 🔴 −47 % | 🔴 −40 % | 🔴 −29 % |
| 6 ab 2 000 m nirgends schlechter | — | 🟢 | 🟢 (innerhalb +5 Punkte, Ereignis −30 → −25 %) | 🔴 MAE, POD, Saison |
| 7 Permutationskontrolle ohne Gewinn | — | 🟢 | 🟢 | 🟢 |
| 8 Prüfstand | — | — | außerhalb der Maske 🟢 bytegleich; W1 innen **offen** | — |
| **Wort** | | **nicht besser** | **teilweise besser (Saison)** | **teilweise besser (FAR)** |

Zur Kontrolle, Wintern einzeln ausgelassen (LOWO): B senkt die Saison in jedem Winter (+15 → +3, +24 → +12, +10 → −2 %) und verliert innerhalb ×1,5 in jedem Winter (−2 bis −4 Punkte). Das Bild ist stabil, kein Zufall eines Winters.

Nach Region (B): Nord Saison +21 → 0 %, innerhalb 61 → 57 %; inneralpin +13 → +1 %, 52 → 45 %; **Süd 31 → 41 %**, Ereignis −47 → −40 %, Saison −7 → +4 %. B hilft im Süden und oben (ab 2 000 m 48 → 53 %) und schadet im Norden und inneralpin bei den Ereignissen.

## 5. Die vorhersagebedingte Sicht (Testsatz) — der wichtigste Befund

| Vorhersage Wasser | n | Ø Vorhersage → gemessen | gemessen Schnee |
|---|---|---|---|
| 0,96–2 mm | 2 240 | 1,43 → 0,59 mm | 26 % |
| 2–5 mm | 2 991 | 3,28 → 2,43 | 58 % |
| 5–10 mm | 1 920 | 7,08 → 6,69 | 86 % |
| 10–20 mm | 1 334 | 13,9 → 13,7 | 94 % |
| ≥ 20 mm | 613 | 29,3 → 27,7 | 98 % |
| trocken (< 0,96) | 16 695 | — | 2 % |

**Wenn buscosun Fusion 15 ab 5 mm Schnee sagt, fällt im Mittel 94–98 % davon.** Die „−24 % an Ereignistagen“ aus NS sind zum großen Teil eine Auswahlfrage: wer die Tage nach der gemessenen Menge auswählt, sieht die Regression zur Mitte. Der echte Fehler liegt bei den kleinen Mengen. Bei 1–2 mm Vorhersage schneit es nur an jedem vierten Tag, und das ist der Fehlalarm, den A, B und C angreifen. Eine Form, die die Ereignis-Abweichung „repariert“, muss die großen Vorhersagetage weiter heben, und die sind schon richtig. Deshalb kann keine dieser Formen Marke 1 und Marke 4 zugleich treffen. Das ist eine Eigenschaft der Messung, kein Fehler der Fits.

NS4 (Training): Das Band p10–p90 (Summe der Stunden-Quantile × Schneeanteil, eine komonotone Schranke, nicht das Quantil der Summe) enthält die Messung an 94 % der nassen Vorhersagetage; das Band ist also weit. Im Süden fehlen bei Wind aus N/S/W −43 bis −54 %, bei Ost −23 %. Je Member im Süden: ICON-D2 −46 %, ICON-EU −41 %, IFS −37 %, AIFS −55 %; kein Member trifft den Südstau.

## 6. Der Motorkandidat

**Definition.** Option `FuseCubeOptions.alpineSnow` (0 aus = Voreinstellung, 1 = A, 2 = B), Registereintrag n 17 als Kandidat `fusion-17k` mit Wert 0 (`FUSION17_ALPINE_SNOW`, Form `FUSION17K_ALPINE_SNOW_FORM = 2`). Rückweg `?asnow=0`, Test `?asnow=1`. Die Tabelle `alpineSnowTable.ts` ist erzeugt (`f17-table.mjs`): Gradient 20 km (int8, 0,5 m/km, ohne Abschneiden) plus Koeffizienten aus `fit.json`. Wirkung: nur in der Maske, nur auf vollständigen Fenstern 06–06 UTC mit 24 stündlichen fusionierten Schritten, nur auf Schneefenstern. Ein Faktor je Fenster wird auf jede Stunden-Verteilung angewendet; die Hürdenverteilung skaliert exakt: Mittel und Quantile folgen, die Stundenform bleibt. Die Familie war im Rückblick an allen 1,31 Mio Stunden `hurdleLogNormal`.

**Identität (Schritt 7, `identity.json`).** Verglichen wurde der Motor vor der Änderung (Worktree `43821732`) mit dem geänderten Motor bei Option aus, JSON der ganzen Antwort ohne `timing`:
- An 5 Archivtagen (15.09., 05.10., 15.10., 24.10., 27.10.; alle Stationen von P1) sind **1 658 von 1 658 Antworten bytegleich**.
- An 4 Winter-Slots des Hindcast sind die Prüfstand-Blöcke 4/4 bytegleich.
- Negativkontrolle, Option an: 24 Antworten in der Maske ändern sich, **0 von 1 409 außerhalb**.
- 41 Schneefenster korrigiert (2 als kein Schneetag, 39 in der Menge), **0 Abweichungen** von der exakten Skalierung mit dem k aus den Stundenprotokollen der Antwort.

**Prüfungen.** typecheck grün; `verify:fusion-release` 33/33 (n 17 als „definiert, per Wert aus“ erkannt); `verify:pv-cube` 453/453; Build grün. **Budget rot: totalJs 2 132,2 KB > 2 124 KB.** Die Grenze ist nicht angehoben. F17 trägt ≈ 7 KB gzip bei (Gradient-Tabelle als base64 ≈ 5,3 KB plus Code), den Rest der Stand außerhalb von F17 im Arbeitsbaum.

**8a — Nachrechnung.** Die Urteilszahlen von Schritt 5 sind mit den Funktionen des Motors selbst gerechnet (`snowStageDay`, `snowFactorOf`) und auf den gespeicherten Stundenprotokollen in voller Genauigkeit. Die Konsistenzprüfung oben zeigt, dass der Motor genau diese Faktoren exakt anwendet. Die Zahlen sind also gleich bis auf die Rundung im Mittel der skalierten Hürde (relativ ≈ 1e-15). Ein einzelner Motorlauf über Tag 0 ist nicht möglich: Der Rückblick setzt jeden Tag aus acht 3-h-Aufrufen zusammen, und keiner davon trägt ein ganzes Fenster.

**8b — Prüfstand: offen.** Der Teil „außerhalb der Maske bytegleich“ ist durch die Identität gezeigt. Den Teil „W1 in der Maske nicht schlechter“ konnte die Routine nicht rechnen: `run.mjs --registriere=fusion-15` bricht ab mit „Register: unter src/ liegen nicht committete Änderungen — eine Version wird an einem Commit registriert (erst committen).“ Die Änderungen gehören zur Tour-Linie einer anderen Sitzung (`src/route/TourResultV2.tsx`, `tourResult.css`, `daylight.ts`), nicht zu F17; ich habe sie nicht angefasst. Selbst mit Prüfstand wäre die Aussage dünn: Das Archiv deckt 14.09.–27.10.2026 ab, also Herbst, mit 4–10 betroffenen Stationen je Tag.

**8c — Tag 3: der Kandidat wirkt dort nicht.** Stufe 2/3 (t2/t3) ist 3-stündlich, die Stunden dazwischen sind interpoliert und tragen keine fusionierte Verteilung. Damit gibt es nie ein vollständiges Fenster: Tag 3 = Fusion 15, Byte für Byte, an allen 19 Feldern, ab 2 000 m und im Süden. Live wirkt die Stufe nur, wo t1 stündlich ist (≤ 48 h): Tag 1 ganz, Tag 2 je nach Ausgabezeit.

**8d — Übertrag auf Tag 1–2 (Schätzung, so gekennzeichnet).** Tag 0: B senkt die Saison um 9–19 Punkte und kostet 2–8 Punkte bei innerhalb ×1,5. Tag 3: 0 (wirkt nicht). Für Tag 1–2 ist die Wirkung als Schätzung zwischen null und der Wirkung an Tag 0 zu erwarten; gemessen ist sie nicht. Erst der Sammler (E-NS-1) misst sie.

## 7. Offen

- **Schritt 6 (Smith & Barstad)** ist nicht gelaufen. Der Freeze stellt ihn hinter Schritt 8 und nur ins Skript, weil sein Antrieb (Höhenwind) nicht im Würfel liegt. Kosten des Antriebs: ≈ 0,3 GB / 10 min (Gate a), dazu ≈ 2 h Rechnung.
- **8b W1 in der Maske**: braucht einen sauberen `src/` (fremde Linie committen oder ablegen), dann `--registriere=fusion-15` und `fusion-17k`, danach `--kandidat=fusion-17k --modus=voll`.

## 8. Grenzen

- Tag 0 ist fast eine Analyse (Vorlauf 1–3 h).
- Tag 1/2 sind nicht gemessen; Tag 3 ist unberührt.
- Wahrheit gibt es nur in der Schweiz; die Maske reicht nach Österreich und Deutschland ohne eine Messung dort.
- Statt des Höhenwinds steht der 10-m-Wind. Die fusionierte Richtung fehlt in ≈ 70 % der Stunden, weil der Motor bei schwachem Wind keine Richtung nennt; 31 % der Fenster haben gar keine Richtung, dort ist U20 = 0. Die Regel stand im Code, bevor gefittet wurde.
- C hatte in den Trainingswintern nur 850 Fenster mit allen fünf Membern.
- Die σ-Diagnose (`uncertainty.precipitation.sigmaPost`) skaliert nicht mit (V-F17-8).

## 9. Was der Sammler zeigen müsste, bevor eingeschaltet wird

Dieses Urteil hängt nicht am Sammler: Der Kandidat ist an Tag 0 nicht einschaltbar. Würde eine neue Form später an Tag 0 bestehen, müsste der tägliche SLF-Sammler (E-NS-1, noch nicht eingeplant) nach ≥ 14 Tagen an Tag 1 dieselben Marken zeigen: innerhalb ×1,5 nicht schlechter, FAR −10 Punkte bei POD ≥ 90 %, Saison innerhalb ±10 %, Süd mindestens halbiert.

## 10. Befunde

- **V-F17-1** — Kein Höhenwind im Würfel. *Mehrwert:* das richtige Anströmungsmerkmal für jede orographische Korrektur und für Smith & Barstad. *Skizze:* Ebenen `u850/v850` in t1–t3 (Producer, `V2C_VERSION`) — dein Gate.
- **V-F17-2** — Tag 1/2 von IFS/AIFS liegen für 19 Felder lokal. *Skizze:* Slots mit Stufe 2 ab Vorlauf 6 h; dünn.
- **V-F17-3** — Die 3-GB-Regel trifft hier schon ohne eigene Last. *Skizze:* Nachtläufe nach dem Schließen alter Sitzungen starten; die Läufe selbst brauchen 0,1–0,3 GB.
- **V-F17-4** — Erledigt: die Niederschlagsverteilung ist an allen 1,31 Mio Stunden `hurdleLogNormal`, die Skalierung also exakt.
- **V-F17-5** — Die fusionierte Windrichtung fehlt in ≈ 70 % der Stunden. *Mehrwert:* Jede Anströmungsregel auf dem 10-m-Wind ist zu zwei Dritteln blind. *Skizze:* die Richtung der Würfelzelle (u10/v10) als eigene Merkmalsquelle (neue Frage, neuer Freeze).
- **V-F17-6** — **Bedingt auf die Vorhersage ist der Schnee ab 5 mm richtig** (94–98 % fallen). Die Ereignis-Lücke von NS ist vor allem Auswahl; der Fehler steckt in 1–2 mm Vorhersage mit 26 % Schneetagen. *Mehrwert:* keine weiteren Mengenfaktoren auf große Tage. *Skizze:* falls überhaupt, nur die Anzeige-Kante für kleine Mengen (E-NS-6) — dort halbiert A/B die Fehlalarme nicht ganz (−9 Punkte).
- **V-F17-7** — Eine Fensterregel auf stündlichen fusionierten Schritten wirkt nur in t1 (≤ 48 h). *Skizze:* bei jeder Tagesregel im Motor mitbedenken; für Tag 3+ bräuchte sie eine Regel auf 3-h-Schritten.
- **V-F17-8** — `uncertainty.precipitation.sigmaPost` wird bei Option an nicht skaliert. *Skizze:* vor einem Einschalten mit k skalieren (nur Diagnose).
- **V-F17-9** — Der Prüfstand registriert nur bei sauberem `src/`; geteilte Arbeitsbäume blockieren ihn. *Skizze:* Registrierung aus einem Worktree des Kandidaten-Commits zulassen (Routinenänderung, Jan).

## 11. Belege

| Datei | Inhalt |
|---|---|
| `fusion-17/freeze-f17.json` + `.sha256` | eingefrorene Regel |
| `f17-grad.py`, `f17-table.mjs` | Gradient GLO-30, erzeugte Tabelle |
| `f17-replay.mjs`, `f17-check.mjs`, `f17-features.mjs` | Rückblick, Abgleich mit NS, Merkmale (Rohdaten in `C:\dev\buscosun-glacier-cache\slf\f17\`) |
| `f17-forms.mjs`, `f17-fit.mjs` → `fit.json` | Formen, Fit (Haupttrennung, LOWO, Permutation) |
| `f17-judge.mjs` → `report-f17.json`, `tables-f17.md` | NS4 und Urteil |
| `f17-identity.mjs` → `identity.json` | Identitätsbeweis (Worktree `C:\dev\buscosun-pruefstand\worktrees\f17-base-43821732`) |
| `state.json` | Checkpoint |
