# F17 — gelernte Schneestufe für buscosun Fusion (Kandidat `fusion-17k`) — Nachtsitzung 01.12.2026, bei Schritt 2 gestoppt

> Jans Auftrag vom 01.12.: von null bis zu einem einschaltbaren, gemessenen und beurteilten Kandidaten. **Die Sitzung hat bei Schritt 2 an ihrer eigenen Stoppregel angehalten** (freier Arbeitsspeicher unter 3 GB, siehe 3.). Nichts ist eingeschaltet, `FUSION_CURRENT` bleibt 15, die Nummer 17 ist nicht vergeben, nichts gepusht, nichts in `buscosun-data` oder `buscosun-archiv`. Messdaten (noch nicht gelesen): WSL-Institut für Schnee- und Lawinenforschung SLF, <https://www.slf.ch>, CC BY 4.0. Gelände: Copernicus DEM GLO-30, © DLR e.V. 2010–2014 und © Airbus Defence and Space GmbH 2014–2018, bereitgestellt unter COPERNICUS von der Europäischen Union und der ESA.

## 1. Stand je Schritt

| Schritt | Stand | Beleg |
|---|---|---|
| 0 Urteil einfrieren | **fertig** | `fusion-17/freeze-f17.json`, sha256 **`eac0b3282856a6e2d0bbb3e48df6c7c3d7bce7ba876986a453a14be4eced124e`** (LF), Commit `796632c4`; vor jedem Merkmal und jeder Wertung von F17 |
| 1 Gates | **fertig** (im Freeze, vor dem Einfrieren gelesen: nur Listen und Dateiköpfe, 3 Proben) | 2. |
| 2 Merkmale | **angefangen, gestoppt**: Geländegradient gebaut, reine Funktionen und Tabelle geschrieben, Rückblick-Skript geschrieben; der Rückblick selbst ist nicht gelaufen (Speicher) | 3., 4. |
| 3–8 | nicht begonnen | — |
| 9 Bericht | dieses Dokument | — |

Fortsetzen: `audit/fusion-17/state.json` nennt die fertigen Schritte. Weiter geht es mit Schritt 2 (Rückblick near, dann far, Monat für Monat im Vordergrund), sobald der Rechner ≥ 3 GB frei hat.

## 2. Gates (Schritt 1)

**(a) Wind und Feuchte auf 700/850 hPa in den Quellarchiven: JA, aber nicht im Würfel.** Die Liste von `s3://openmeteo/data/<modell>/` führt `wind_u/v_component_850hPa` und `…_700hPa` für ICON-D2, ICON-EU, IFS und AIFS (ICON-CH1 nicht); die relative Feuchte auf 850/700 liegt schon im Hindcast. Kosten für 102 Felder und drei Winter, geschätzt aus dem Transferprotokoll von NS2 (Bytes je Modell und Variable): **≈ 0,3 GB, ≈ 5–10 min**. Der Würfel, den buscosun Fusion zur Laufzeit liest, trägt aber **keinen Wind in der Höhe** (`src/point/cubeFormat.ts`: nur T und rF auf 925/850/700). Ein Merkmal aus dem Höhenwind käme nur mit einer Producer-Änderung in den Motor (dein Gate). Deshalb ist im Freeze festgelegt: **Weg B für alle Formen**, also der 10-m-Wind der Antwort von Fusion 15 und rF 850 der Würfelzelle; beides sieht der Motor.

**(b) Tag 1 und Tag 2 aus den groben Modellen: lokal schon da für die 19 nahen Felder.** Die dynamical.org-Läufe im Hindcast tragen **alle Vorläufe** an den Zellen des Hindcast: IFS ENS (Kontrolllauf, 3-stündlich, ab 01.04.2024), AIFS single (6-stündlich, ab 01.04.2024), ICON-EU 5 Tage (stündlich, erst ab 10.02.2026). Für die 19 nahen Felder sind Tag 1/2 von IFS und AIFS also für zwei Winter ohne Transfer verfügbar (ICON-EU ein halber Winter). Für die 83 fernen Felder wären es dieselben Flächenstücke wie für Tag 3: **≈ 100 GB, 8–10 h** (NS §5.6). Nichts geladen; du entscheidest.

**Schritt 6 (Smith & Barstad)** braucht den Höhenwind als Antrieb. Sein Feld kann ohne die Producer-Änderung aus (a) nicht in den Motor. Der Freeze stellt ihn deshalb hinter Schritt 8 (nur Skript, höchstens 2 h). Er ist offen.

## 3. Warum die Sitzung stoppte

Die Sitzungsregel lautet „stop below 3 GB free memory“. Beim Start des Rückblicks lagen 2,8 GB frei; der Speicherwächter im Skript wartete. Danach habe ich fünf Minuten lang alle 30 s gemessen: **1,95–2,76 GB frei, nie über 3 GB**. Den Speicher belegen andere Sitzungen (Chrome-Prozesse mit je 0,4–0,6 GB, zwei Claude-Instanzen mit 1,2 und 0,4 GB, Vite-/MCP-Knoten). Mein Rückblick-Prozess selbst lag bei 108 MB. Ich habe ihn angehalten und keinen Prozess anderer beendet. Nach der Regel wird mit dem Vorhandenen berichtet und beendet.

## 4. Was gebaut ist (nichts davon verdrahtet)

| Datei | Inhalt | geprüft |
|---|---|---|
| `fusion-17/freeze-f17.json` + `.sha256` | eingefrorenes Urteil: Trennung (Training = 4/5 der Felder × 2023/24 + 2024/25; Test = zurückgehaltenes Fünftel + Winter 2025/26), LOWO als zweite Sicht, Maske, Merkmale, Formen A/B/C mit Fitverfahren, acht Marken „einschaltbar“, Permutationskontrolle, Motorkandidat, Identitätsbeweis | Hash geschrieben, Commit `796632c4` |
| `fusion-17/f17-lib.mjs` | Freeze-Prüfung, Checkpoint `state.json`, Trennung, Zufall mit Saat | — |
| `fusion-17/f17-grad.py` → `C:\dev\buscosun-glacier-cache\slf\f17\grad.json` | Gradient von GLO-30, gaußgeglättet mit FWHM 20 km und 5 km. Gelesen wurde je Kachel nur die interne Übersicht ×8 (22 lokale Kacheln, 26 als Bereichslesen aus dem öffentlichen Bucket, keine fehlt, 9 s). 20-km-Feld auf 0,1° (105 × 25), 5-km-Feld auf 0,02° (521 × 121, nur Skript) | Vorzeichen geprüft: Interlaken gy −26 m/km (steigt nach Süden), Domodossola +18 (steigt nach Norden); 20 km max. 63 m/km ⇒ int8 zu 0,5 m/km **ohne Abschneiden** |
| `fusion-17/f17-table.mjs` → `src/pointForecast/fusion/alpineSnowTable.ts` | erzeugte Tabelle: Gradient 20 km (5 250 Byte int8, 7 000 Zeichen base64, Datei 8,3 KB), Koeffizienten `null` bis zum Fit | — |
| `src/pointForecast/fusion/alpineSnow.ts` | reine Funktionen für Skript **und** Motor: Maske (`ALPINE_SNOW_BOX`, `ALPINE_SNOW_MIN_ELEV_M` 800 m, Linien von PG/NS, alles `set`), Stundenprotokoll `snowStageHour`, Tagesmerkmale `snowStageDay`, Formen A/B (`snowFactorOf`), vollständige Fenster W(D), Skalierung der Niederschlagsverteilung (`scalePrecipDist`: exakt für `hurdleLogNormal`, jede andere Familie ⇒ Fenster bleibt unberührt) | isolierter `tsc --strict` der beiden Dateien: fehlerfrei (einzige Meldung: das bestehende `import.meta.env` in `dist.ts`, weil die Vite-Typen fehlen); **nirgends importiert außer von F17-Skripten ⇒ der Motor ist unverändert**; volles `npm run typecheck` nicht gelaufen (Speicher) |
| `fusion-17/f17-replay.mjs` | Rückblick von Fusion 15, Tag 0, nach der Regel von NS (acht Ausgaben je Tag, Vorlauf 1–3 h), speichert je Stunde das Protokoll von `snowStageHour` in voller Genauigkeit und die Rohmember d2/ch1/eu/ifs/**aifs** | gestartet auf zwei Testtagen, sofort vom Speicherwächter angehalten; **nicht gelaufen** |

## 5. Was der Freeze festlegt (Kurzfassung, verbindlich ist die Datei)

- **Formen.** A = Probit P(Schneetag) mit Schnitt c = min(0,5; größtes c mit Trainings-POD ≥ 0,92), Menge bleibt. B = A + quasi-Poisson-GLM (log-Link, Offset ln SW) mit U20, Spanne lnR, dz, Region auf den Fenstern, die A behält; k auf [0,25; 4] begrenzt. C = B auf einer Membermischung je Windsektor × Region (NNLS). **C ist nur Skript**, weil der Würfel keine Einzelmember trägt.
- **Wirkung im Motor (nur A oder B).** Nur innerhalb der Maske, nur vollständige Fenster 06–06 UTC, nur Schneefenster (SW ≥ 0,96 mm und Schneeanteil ≥ 0,5). Ein Faktor je Fenster auf jede Stunden-Verteilung, damit bleibt die Stundenform und p10/p90 folgen. Rückweg `?asnow=0`. Registereintrag n 17 nur als Kandidat `fusion-17k`, Wert aus.
- **Einschaltbar** heißt: alle acht Marken grün — innerhalb ×1,5 um ≥ 8 Punkte, MAE −10 %, FAR −10 Punkte bei POD ≥ 90 %, Saison innerhalb ±10 %, Südbias mindestens halbiert, ab 2 000 m nirgends schlechter, Permutationskontrolle ohne Gewinn, Prüfstand (außerhalb der Maske bytegleich, W1 innen nicht schlechter).
- Eine Grenze, die erst beim Schreiben der Skalierung sichtbar wurde und im Freeze noch nicht stand: exakt skalierbar ist nur die Hürdenverteilung. Ob die Niederschlagsverteilung von Fusion 15 immer `hurdleLogNormal` ist, zählt der Rückblick mit (`stat.kinds`). Die Regel dafür steht im Code: ein Fenster mit anderer Familie bleibt ganz unberührt.

## 6. Urteil

**Kein Urteil.** Es gibt keinen gefitteten oder gewerteten Kandidaten. Das klare Wort nach Auftrag lautet **„not switchable“**, und zwar weil nichts gemessen ist, nicht weil eine Messung dagegen spräche. Identitätsbeweis, Prüfstand, Budget: nicht erreicht (der Motor ist unberührt; `alpineSnow*.ts` sind nicht im Bundle, weil nichts sie importiert).

Grenzen, die schon feststehen:
- Tag 0 ist fast eine Analyse.
- Tag 1/2 sind ungemessen.
- Die einzige Wahrheit liegt in der Schweiz.
- Der 10-m-Wind steht für den Höhenwind (Weg B).

## 7. Was der tägliche SLF-Sammler zeigen muss, bevor eingeschaltet wird

Unverändert aus dem Freeze: nach ≥ 14 gesammelten Tagen (`ns-collect.mjs`, E-NS-1 — **noch nicht eingeplant**) dieselben Marken an Tag 1. Der Kandidat darf dort nicht schlechter sein als Fusion 15 (innerhalb ×1,5, MAE, FAR bei POD ≥ 90 %, Saison). Ohne den Sammler gibt es keine Aussage über Tag 1.

## 8. Befunde

- **V-F17-1** — Der Würfel trägt keinen Wind in der Höhe; jede orographische Korrektur mit Höhenwind (und Smith & Barstad) braucht eine neue Würfelebene `u850/v850` (oder 700). *Mehrwert:* das physikalisch richtige Anströmungsmerkmal statt des talgeführten 10-m-Winds. *Skizze:* zwei int16-Ebenen in t1/t2/t3 (Producer, `V2C_VERSION`), ≈ 0,3 GB Hindcast-Nachzug — dein Gate.
- **V-F17-2** — Tag 1/2 von IFS und AIFS liegen für die 19 nahen Felder schon lokal (alle Vorläufe der dynamical-Läufe). *Mehrwert:* eine erste Messung jenseits von Tag 0 ohne Transfer. *Skizze:* Slots mit Stufe 2 ab Vorlauf 6 h für diese Punkte bauen; dünn (zwei Winter, 19 Felder).
- **V-F17-3** — Die Speichergrenze von 3 GB trifft auf diesem Rechner schon ohne eigene Last zu (andere Sitzungen). *Mehrwert:* Nachtläufe planbar. *Skizze:* Nachtaufträge erst starten, wenn Chrome-Fenster und alte Claude-Sitzungen geschlossen sind, oder die Grenze auf den Eigenbedarf des Laufs beziehen (der Rückblick braucht ≈ 0,1–0,3 GB).
- **V-F17-4** — `scalePrecipDist` ist nur für die Hürdenverteilung exakt. *Skizze:* im Rückblick zählen; tritt `logCensored` in Schneefenstern auf, eigene Regel einfrieren (nicht still annähern).

## 9. Belege und Commits

- Commit `796632c4` (Freeze, Schritt 0).
- Dieser Bericht, Skripte und die beiden `src`-Dateien stehen im Commit danach (lokal, nicht gepusht).
- Rohdaten nur in `C:\dev\buscosun-glacier-cache\slf\f17\`; der leere Testordner `…\slf\f17-test\` kann gelöscht werden.
