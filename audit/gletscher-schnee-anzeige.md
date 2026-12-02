# Phase GV — Dossier-Ebene „Heute": Schneeanalyse (GN) und Schneefelder des Modells (GS) anzeigen

Stand 22.11.2026. Auftrag: Jan, Vorlage `mockups_glacier/dossier-neue-parameter.html`, **Variante A „Höhenleiter"** (Jans Wahl in
dieser Sitzung). Neuschnee bleibt in **mm Wasserwert** (Jans Wahl). Ohne Schalter, an für alle. Keine Sichtprüfung durch mich (Jan
prüft das Aussehen selbst).

## 1 Diagnose (vor dem Code)

**Was schon geladen wird**

- Das Dossier (`GlacierBrief.tsx`, `layout="dossier"`) rendert auf der Ebene Heute `GlacierHeuteBoard` mit `weather` = Karte
  „Wetter am Gletscher" (`GlacierWeatherCard.tsx`). Die Karte lädt das Tagesdokument `melt/wx/<lauf>.json` (`loadWeather`) und den
  Stunden-Chunk der Region (`loadWeatherHourly`); beide Leser sind in `glacierClient.ts` je Lauf bzw. Region gemerkt (`once`) — ein
  zweiter Leser derselben Dateien holt nichts neu.
- Die Schneefelder von GS stehen in genau diesen zwei Dateien: Tagesdokument `pq`, `snq` (je Höhe), `gq`, Regel `rules.spread`;
  Stunden-Chunk `sl` (120 Werte ab Laufstunde, `null` wo keiner) und `sn` (48 h je Höhe). Der Vertrag verlangt von einem Leser der
  Schneefelder `weatherSnowProblems` / `weatherHourlySnowProblems` zusätzlich zu den Prüfern der Karte. Gemessen am Lauf
  `2026112211` (Fusion 14): Hintereisferner `z` = 2 425 / 3 066 / 3 675 m, `f: own`, alle Felder da; Diem Ferner E1 läuft auf
  dem Antrieb des Nachbarn (nur Temperatur, `omit`).
- Die Stationen (DK-H) lädt `useStationView` im Brief; die Sicht `stnView` liegt dort schon vor — die Leiter kann sie ohne neuen Abruf
  benutzen. Die Stationsebene der Karte bleibt unverändert.
- SNOWGRID (GN): Zeiger `index.snow` = `{ day, builtAt, n, cells, clim }` (gelesen 22.11.: Tag `20261121`, 799 Gletscher, Zellen
  `20261120-1.1`). Tagesdokument je Tag 30 KB roh (≈ 7,7 KB gepackt), unveränderlich nach Veröffentlichung (E-GN-11) ⇒ CDN zuerst.
  Zellendatei 106 KB roh / 18 KB gepackt. Kein Leser im Client; `GlacierIndex` kennt `snow` nicht; `verify:glacier-snow` H2 verlangt,
  dass keine Datei der Seite das Produkt nennt.
- An den echten Tagen 15.–21.11. fehlt kein Gletscher (`missing` leer); Hintereisferner 26 → 38 cm, Lage 0 → 3 (bis 18.11. unter jedem
  Referenzjahr, Kennzeichen −1); 14 Zellen im Umriss, Diem Ferner E1 = nächste Zelle 0,18 km, die er mit einem Nachbarn teilt.

**Was fehlt**

1. Ein Leser für Tagesdokument und Zellendatei (durch `snowDayProblems` / `snowCellsProblems`) und der Zeiger `snow` im Index.
2. Reine Regeln der Anzeige (DOM-frei, damit der Prüfer dieselben liest): Abdeckung, „Keine Daten" mit Grund, Alter, Lage in Worten,
   Herkunft der Zelle in Worten, die letzten 7 Tage; Modell: Schneefallgrenze ab jetzt, Neuschnee und Böe je Tag mit Spanne.
3. Die Leiter (Variante A) als Lazy-Chunk unter der Karte „Wetter am Gletscher".
4. Eine Herkunftsfarbe „Analyse" (Schiefer). `GlacierOrigin` wird NICHT erweitert: `isGlacierOrigin` prüft Herkunften in Reihen und
   Quellen anderer Linien — eine vierte Herkunft dort würde Dokumente durchlassen, die heute verworfen werden. Die Leiter setzt
   `data-origin="analysis"` und den Chip selbst.

**Die Lage gegen 1991–2020 als Balken:** die Stützwerte in cm stehen nur in der Klimatologie je Region (bis 1,7 MB, V-GN-3). Für einen
Gletscher lädt die Leiter sie nicht; der Balken zeigt die Lage 0–100 mit den Bändern 10/25/75/90 % und die Worte, keine cm an den
Stützwerten (V-GV-1).

## 2 Plan

| Teil | Inhalt |
|---|---|
| `glacierClient.ts` | `GlacierIndex.snow`; `loadSnowDay(day)`, `loadSnowCells(file)` gemerkt, durch die Vertragsregeln |
| `glacierSnowView.ts` (neu, rein) | `snowAnalysisView` (außerhalb AT · kein Zeiger · zu alt · Tag nicht ladbar · Gletscher fehlt mit Grund · Wert), `snowPlaceWords`, `snowCellsWords`, `snowModelView` (Schneefallgrenze ab jetzt bis +120 h, Neuschnee je Tag und Höhe mit p10/p90, stärkste Böe je Tag mit p10/p90, Gründe), Texte als Konstanten |
| `GlacierSnowLadder.tsx` + `glacierSnow.css` (neu, Lazy-Chunk) | Karte „Am Gletscher, nach Höhe": Sprossen Oberkante · Mitte · Zunge (Neuschnee je Tag, Spanne), Schneefallgrenze an ihrer Höhe (Linie über 120 h vor dem Höhenband), Stationen an ihrer Höhe (Nummer, Name, Hauptwerte, gemessen); darunter abgesetzt „Im Gebiet, ohne Höhe" (SNOWGRID, Analyse) |
| `GlacierHeuteBoard.tsx` | neuer Platz `snow` NACH der Karte „Wetter am Gletscher" |
| `GlacierBrief.tsx`, `GlacierPage.tsx` | Zeiger durchreichen, Lazy-Import |
| `glacierDeck.css` | Tokens `--gl-prov-analysis-*`, Chip `.gl-chip.is-analysis` |
| `verify-glacier-snow.mjs` H2 | bewusst angepasst: genau die Dateien der Anzeige dürfen das Produkt nennen |
| `verify-glacier-snow-view.mjs` (neu) | echter Auszug Schneetage 15.–21.11. + Lauf `2026112211` |

## 3 Entscheidungen (E-GV)

- **E-GV-1 (Jan, diese Sitzung):** Variante A „Höhenleiter“.
- **E-GV-2 (Jan, diese Sitzung):** Neuschnee in mm Wasserwert, keine Dichte.
- **E-GV-3 (`set`, meine Wahl):** die Schneeanalyse wird gezeigt, solange ihr Tag höchstens 4 Tage zurückliegt (`SNOW_VIEW_MAX_AGE_DAYS`; der Vortag erscheint gegen 10:30 UTC, ein ausgefallener Lauf wird toleriert).
- **E-GV-4 (meine Wahl):** Lage in Worten nach den gespeicherten Stützwerten: unter/über jedem Winter (Kennzeichen), < 10 „weniger als in 9 von 10 Wintern“, < 25 „… 3 von 4“, 25–75 „mittlere Hälfte“, ≤ 90 „mehr als in 3 von 4“, darüber „9 von 10“. Beschreibend, ohne Urteil; der Vertrag selbst bleibt bei der Zahl.
- **E-GV-5 (meine Wahl, wie in Variante A):** die Leiter zeigt auch die Stationen der Karte (Nummer, Name, bis zu drei Werte, gemessen) an ihrer Höhe; Liste und Marker von DK-H bleiben unverändert.
- **E-GV-6 (meine Wahl):** fünf Modelltage ab dem Block von „jetzt“ (so weit reicht die Schneefallgrenze); die Summe der fünf Tage nur der Erwartungswerte, mit „ohne Spanne“.

## 4 Umsetzung (22.11.2026)

| Datei | Was |
|---|---|
| `src/glacier/glacierClient.ts` | `GlacierIndex.snow`; `loadSnowDay` (CDN zuerst, `'absent'` bei 404, `null` bei Regelverstoß) und `loadSnowCells`, beide gemerkt |
| `src/glacier/glacierSnowView.ts` (neu, rein) | Texte `SNOW_VIEW_TEXT`, `snowAnalysisView`, `snowPlaceWords`, `snowCellsWords` (mit geteilten Zellen), `snowModelView` (Tage, Summe nur Erwartung, Schneefallgrenze ab jetzt, Gründe; ruft `weatherSnowProblems` / `weatherHourlySnowProblems` und wertet nur die Verstöße dieses Gletschers), `ladderRungs` |
| `src/glacier/GlacierSnowLadder.tsx` + `glacierSnow.css` (neu, Lazy-Chunk) | Lader (dieselben gemerkten Wetterleser wie die Karte darüber, 7 Schneetage + Zellen nur für AT) und `SnowLadderBody`: Leiter, Tagesbalken mit Strich, Böe je Tag, Linie der Schneefallgrenze vor dem Band, Stationssprossen, Block „Im Gebiet, ohne Höhe“ mit Lage-Balken und Woche, Quellenzeile mit Lizenz, DOI und „bearbeitet“ |
| `GlacierHeuteBoard.tsx` | Platz `snow` direkt nach `gl-hb-wx` |
| `GlacierBrief.tsx`, `GlacierPage.tsx` | Zeiger `snowPointer`, Lazy-Import, nur Dossier/Heute |
| `glacierDeck.css` | Tokens `--gl-prov-analysis-*`, `--gl-ice*`, Chip `.gl-chip.is-analysis` |
| `scripts/verify-glacier-snow.mjs` | H2 bewusst umgestellt: genau Leser, Regeln, Leiter, Steckbrief und Seite dürfen das Produkt nennen (Gegenprobe: ein Kommentar „SNOWGRID“ in `glacierView.ts` macht H2 rot) |
| `scripts/verify-glacier-snow-view.mjs` (neu) + Fixture `scripts/lib/fixtures/glacier/snow/view-extract.json` | 19 Prüfungen auf echtem Auszug (Schneetage 15.–21.11., Zellen `20261120-1.1`, Lauf `2026112211`, Prüfsummen der Quelldateien im Fixture); `package.json`, CI |
| `budget.json` | totalJs 2 109 → 2 118 mit Notiz |

Kein Wechsel an Datenvertrag, Pfad oder Format: gelesen werden nur schon veröffentlichte Dateien. `GlacierOrigin` ist nicht erweitert.

## 5 Gate (22.11.2026)

| Prüfung | Ergebnis |
|---|---|
| `verify:glacier-snow-view` | **19/19**; Gegenproben im Code (je ein Lauf, danach byte-gleich zurück): Chip mit `measured` → E1 rot; Abdeckung aus → C1 rot; Summe der p10 im Text → F2 rot; Band-Kante 10 → 5 → B3 rot |
| `verify:glacier-snow` | **37/37** (H2 neu, Gegenprobe s. o.) |
| `verify:glacier-weather` 33/33 · `-dossier-heute` 21/21 · `-contract` 64/64 · `-static` 7/7 · `-publish` 34/34 · `-sat` 28/28 · `-melt` 41/41 · `-sheet` 45/45 · `-feed` 22/22 · `-hugonnet` 41/41 · `-stations` 77/77 | grün |
| `verify:glacier-ui` | nicht gelaufen (Browser, bricht an HEAD ab, V-GH-6) |
| `npm run typecheck` | grün |
| `npm run build` | grün (281/281); Chunk `GlacierSnowLadder` 20,5 KB roh / 7,6 KB gzip + 6,7 KB CSS |
| `npm run budget` | grün nach Anhebung: totalJs 2 117,2 / 2 118; eagerJs 116,2 / 117, largestChunk 278,4 / 302 unverändert |

**Fünf Fragen:** 1 Funktionserhalt — die Karte „Wetter am Gletscher“ ist unverändert (nicht im Diff), die Stationsebene und Liste von DK-H unverändert; die Leiter kommt nur hinzu. 2 Desktop pixelgleich außerhalb — nicht im Browser geprüft (Jans Vorgabe); geändert sind nur die Dossier-Ebene Heute (neuer Block) und zwei neue Tokens/eine Chip-Klasse. 3 Trefferflächen — die Leiter hat keine Knöpfe; die Quellenlinks sind mobil 44 px hoch. 4 Konsole — nicht geprüft. 5 Long Tasks — nicht gemessen; die Leiter rechnet nur über 5 Tage und 120 Stunden.

## 6 Befunde (V-GV)

- **V-GV-1** Der Lage-Balken zeigt die Bänder 0–100, aber keine cm an den Stützwerten: die stehen nur in der Klimatologie je Region (bis 1,7 MB). Mehrwert: „Median an diesem Tag 74 cm“ wie in der Vorlage. Skizze: Klimatologie je Gletscher schneiden (V-GN-3), dann die sieben Stützwerte des Kalendertags laden.
- **V-GV-2** Die Woche kostet 7 Abrufe à ≈ 8 KB gepackt (jeder Tag trägt alle 799 Gletscher). Skizze: eine Saisondatei je Region (V-GN-4).
- **V-GV-3** Die Zellendatei (106 KB roh, 18 KB gepackt) wird nur für den Satz „Mittel aus n Zellen“ geladen. Skizze: `how`/`n` in das Tagesdokument schreiben (Vertrag GN, Jans Entscheidung).
- **V-GV-4** Die Schneefallgrenze ist nach +46 h lückenhaft und endet bei +115 h (V-GS-3); die Sprosse steht nur, wenn es „jetzt“ einen Wert gibt, sonst steht die Linie unter der Leiter mit „—“.
- **V-GV-5** Liegt die Schneefallgrenze genau auf einer Gletscherhöhe, steht die Eissprosse zuerst (feste Reihenfolge). Die Leiter ist nicht maßstäblich (so beschriftet).
- **V-GV-6** Nicht im Browser gesehen, kein Real-Device (Jans Vorgabe); die Ecken der Eissäule hängen an `:has()` (in aktuellen Browsern vorhanden; ohne `:has` bleibt die Säule unten gerade).

## 7 NS5 — Spuren statt nackter Zahl, Vermerk aus der Messung (02.12.2026)

> Aufgabe NS5 (Jan): F17 zurückgenommen (`048e8bfa`: `alpineSnow` und Eintrag `fusion-17k` raus, `src/pointForecast` wieder gleich dem Stand vor F17); dann die Leiter nach dem gerichtet, was die Messung zeigte. Kein Eingriff in buscosun Fusion. Messdaten: WSL-Institut für Schnee- und Lawinenforschung SLF, <https://www.slf.ch>, CC BY 4.0.

**Messung (Regel eingefroren vor der Tabelle: `audit/neuschnee-slf/freeze5.json`, sha256 `49458638…`, Commit `c9f9b014`; Tabelle `tables5.md`, `cb170ef3`).** Fusion 15, kürzester Vorlauf, 102 SLF-Messfelder, drei Winter, 54 693 Tage, bedingt auf die Vorhersage:

| Vorhersage | Tage | gemessen Schnee | gemessen Median (p10–p90) | ≥ 2 000 m Schnee | Süd: gemessen / Vorhersage |
|---|---|---|---|---|---|
| 0–0,5 mm | 30 642 | 1 % | 0 (0–0) | 1 % | 0,13 |
| 0,5–1 mm | 3 438 | 10 % | 0 (0–1,1) | 15 % | 0,59 |
| 1–2 mm | 4 659 | 26 % | 0 (0–2,2) | 35 % | 0,58 |
| 2–5 mm | 6 800 | 57 % | 1,1 (0–6,7) | 64 % | 1,04 |
| 5–10 mm | 4 619 | 84 % | 5,6 (0–14) | 88 % | **1,41** |
| > 10 mm | 4 535 | 94 % | 15 (2,2–36,6) | 97 % | **1,26** |

Ab 5 mm fällt im Mittel 93 % der Vorhersage (ab 2 000 m 104–116 %). **Die Südlücke übersteht diese Sicht:** dort fallen 26–41 % mehr als vorhergesagt, sonst 9–11 % weniger (Regel: Süd ≥ 0,15 über dem Rest in beiden oberen Klassen). Schwelle nach der Regel: **2 mm**. Ein Fehler im ersten Lauf der Tabelle: die Richtung des Südvergleichs war im Skript gegen den Wortlaut des Freeze gedreht und meldete „übersteht nicht“; das Skript ist auf den Wortlaut gerichtet, der Freeze blieb unverändert.

**Anzeige (nur `glacierSnowView.ts`, `GlacierSnowLadder.tsx`, `glacierSnow.css`).**
- Ein Tag mit erwartetem Wert ab 0,05 mm (zeigt mehr als 0,0) und unter 2 mm, oder mit p90 unter 0,05 mm, ist ein Spurentag (`snowTraceOf`, Schwelle `SNOW_TRACE_BELOW_MM` = 2, Anteile `SNOW_TRACE_BINS`, `measured`). In der Zahl steht dann „Spuren möglich“, darunter die gemessene Häufigkeit in Worten („an etwa jedem vierten solchen Tag schneit es (gemessen an 102 Messfeldern)“). Darunter bleiben erwarteter Wert und Spanne in mm, in der Achse der Tagesbalken „Spur“; Balken, Whisker, Beschriftung je Tag und die Summe der Tage bleiben (Funktionserhalt, K3).
- Eine Spanne, deren p90 0,0 zeigt, heißt jetzt „in 8 von 10 Szenarien ohne Neuschnee“. Der Satz „in 8 von 10 Szenarien 0,0–0,0 mm“ neben einer Zahl über 0,0 kommt nicht mehr vor; im echten Ausschnitt stand er an 3 von 84 Tageswerten.
- Der Vermerk „im Hochgebirge noch nicht nachgemessen“ ist ersetzt durch `SNOW_VIEW_TEXT.measured`, mit Quelle SLF und CC BY 4.0 verlinkt.
- `verify:glacier-snow-view` **23/23** (neu K1–K4; I1 nimmt nur den Namen der Quelle aus, Gegenprobe „Lawinenwarnung“ schlägt weiter an). typecheck grün, `verify:glacier-weather` 41/41, Build grün. Budget totalJs 2 123,6 / 2 124 KB (nach der Rücknahme von F17 2 122,9 KB). Nicht im Browser gesehen.

**Befunde:**
- **V-GV-7** Die Häufigkeitsworte gelten für alle 102 Felder; ab 2 000 m schneit es bei kleinen Mengen öfter (0,5–1 mm: 15 % statt 10 %, 1–2 mm: 35 % statt 26 %). Die Leiter steht fast immer über 2 000 m. *Mehrwert:* „an etwa jedem dritten“ statt „vierten“ wäre oben näher an der Messung. *Skizze:* Anteile je Höhe der Sprosse (unter / ab 2 000 m), neue Regel einfrieren; 12 Felder ab 2 000 m tragen je Klasse 500–650 Tage.
- **V-GV-8** Auf der Alpensüdseite fallen an großen Tagen 26–41 % mehr als vorhergesagt; die Leiter nennt das nur im Vermerk. *Mehrwert:* an Südgletschern (`ch-sued`, Bernina, Tessin) eine Zeile „hier fiel bisher mehr“. *Skizze:* Satz an der Sprosse für Gletscher südlich der Linie, Wortlaut aus `tables5.md`; die Korrektur selbst gehört nicht in die Anzeige (F17: keine Form einschaltbar).
- **V-GV-9** Gemessen ist nur der kürzeste Vorlauf; die Worte stehen auch an den Tagen 2–5 der Leiter. Die Häufigkeit dort ist unbekannt (eher niedriger, die Spanne ist breiter). *Skizze:* nach 14 Tagen Sammler (E-NS-1) die Tabelle je Vorlauftag; bis dahin sagt der Vermerk „Vorlauf 1 bis 3 Tage noch nicht nachgemessen“.
- **V-GV-10** Die Wetterkarte und der Vertrag des Wetterlaufs sagen weiter „Modell, im Hochgebirge noch nicht nachgemessen“ (`GLACIER_WEATHER_NOTE`, `verified.highElevation: false`). Für den Neuschnee stimmt das bis 2 690 m nicht mehr ganz; für Temperatur, Wind und Gletscher über 2 700 m schon. *Skizze:* den Vermerk im Vertrag je Größe trennen (eigene Phase, Vertragsänderung = Jan).
- **V-GV-11** `src/pointForecast/fusion/alpineSnow.ts` und `alpineSnowTable.ts` liegen nach der Rücknahme ungenutzt in `src/` (die Skripte von F17 brauchen sie; kein Import aus der App, nicht im Bundle). *Skizze:* bei Bedarf nach `audit/fusion-17/` verschieben und die Importe der Skripte anpassen.

## 8 W1 — Texte vor dem Push (02.12.2026)

> Aufgabe W1 (Jan): die Befunde V-GV-7…11 beheben, soweit sie nur Text sind; an Gletschern der Südalpen-Klasse ein Satz mit dem Gemessenen. Kein Eingriff in buscosun Fusion, kein Vertrag, kein Producer.

**Umsetzung.**
- **V-GV-10 (Wetterkarte):** Unter der Tagestabelle stand „Modell, im Hochgebirge noch nicht nachgemessen“ direkt hinter „Niederschlag und Neuschnee“. Jetzt: „Temperatur, Wind und Niederschlag: Modell, im Hochgebirge noch nicht nachgemessen. Neuschnee: an 102 Messfeldern in der Schweiz bis 2 690 m über drei Winter nachgemessen (kürzester Vorlauf): Mengen ab 5 mm trafen im Mittel, kleine Mengen bleiben oft ohne Neuschnee.“ (`GLACIER_WEATHER_NOTE_NEW_SNOW`, nur Anzeige). Am Nachbar-Antrieb (nur Temperatur) und im Kopf der Karte (über der Temperaturtabelle) bleibt der alte Vermerk. Andere Stellen mit dem alten Satz neben Neuschnee gibt es in `src/` nicht (gesucht: „nachgemessen“).
- **V-GV-8 (Südseite):** `snowSouthNote` in `glacierSnowView.ts`. Die Klasse ist die der Messung (`alpineOf` = „south-alpine“; die Südlinie ist als `SNOW_SOUTH_LINE` kopiert, Herkunft `set`), der Satz steht EINMAL direkt unter den Sprossen, mit dem Zeichen „gemessen“ und `data-origin="measured"`: „An 11 Messfeldern des SLF auf der Alpensüdseite der Schweiz fiel bei deutlichem Schneefall (Vorhersage ab 5 mm, kürzester Vorlauf) über drei Winter 26 bis 41 % mehr als vorhergesagt; die Zahlen dieser Leiter sind nicht korrigiert.“ Die Zahlen hängen an `SNOW_SOUTH_MORE` und am eingefrorenen Bericht (`report5.json`: 1,406 und 1,264). Keine Zahl der Leiter ändert sich.
- **Eingrenzung (meine Entscheidung, bitte bestätigen):** der Satz steht nur an **Schweizer** Gletschern der Klasse. Am Katalog `20261120-1` gezählt: 361 von 2 094 Gletschern liegen südlich der Linie, davon 140 in der Schweiz (ch-sued 65, ch-mitte-west 30, ch-ost 24, ch-mitte-ost 13, ch-west 8) und 221 in Österreich. Alle 11 gemessenen Südfelder liegen in der Schweiz (Tessin, Misox, Bernina/Puschlav, 8,5–10,1° O); in Österreich ist südlich der Linie nichts gemessen, und die Linie zählt dort auch nordseitige Gletscher wie den Hintereisferner zur Klasse (V-GV-12).
- **V-GV-9 (Vorlauf):** In der Beschriftung der Tagesbalken stehen die Worte der Häufigkeit nur noch am ersten Tag; ein späterer Spurentag sagt „Spuren möglich“ ohne Häufigkeit (dort ist nichts gemessen). Werte und Spannen jedes Tages bleiben (K3).

**Gate.** typecheck grün. `verify:glacier-snow-view` **25/25** (neu K5: Klasse gleich `alpineOf` an 142 186 Gitterpunkten, Zahlen aus dem Bericht, Satz an einem Schweizer Südgletscher, nicht am Aletsch, nicht am Hintereisferner, nicht ohne Modellwerte; K6: Häufigkeit nur am ersten Tag; J1 prüft statt „Wetterkarte unverändert“ den neuen Vermerk). `verify:glacier-weather` **41/41** (F2 um den Vermerk erweitert). Build grün. Budget totalJs **2 123,9 / 2 128 KB** (Grenze von Hand 2 124 → 2 128, Jan 02.12., zusammen mit der Tageslicht-Prüfung). Nicht im Browser gesehen.

**Stand der Befunde:**
- **V-GV-7** bleibt: „jeder dritte“ statt „jeder vierte“ ab 2 000 m braucht eine neue eingefrorene Regel (Anteile je Höhe), das ist keine Textkorrektur.
- **V-GV-8** umgesetzt für Schweizer Gletscher der Klasse (oben).
- **V-GV-9** im Wortlaut behoben; die Tabelle je Vorlauftag wartet auf den Sammler (E-NS-1).
- **V-GV-10** in der Anzeige behoben; `verified.note` und `verified.highElevation` im Dokument des Wetterlaufs bleiben (Vertrag und Producer = Jan).
- **V-GV-11** bleibt: Dateien verschieben und Importe der F17-Skripte anpassen ist kein Text, und der Ordner ist `src/pointForecast`.
- **V-GV-12** (neu) Österreichische Gletscher südlich der Linie (221) tragen den Südseiten-Satz nicht. *Mehrwert:* dieselbe Auskunft an der Tauern-Südseite, wo Südstau ebenfalls vorkommt. *Skizze:* eine Messung an österreichischen Feldern südlich des Hauptkamms (GeoSphere-Neuschnee, eingefrorene Regel) und eine Linie, die dem Hauptkamm folgt; bis dahin `snowSouthNote` nur für `country === 'CH'`.
- **V-GV-13** (neu) 38 Walliser Gletscher der Klasse (ch-mitte-west, ch-west) liegen westlich der gemessenen Südfelder (8,5–10,1° O) und tragen den Satz trotzdem. *Skizze:* SLF-Felder im Saas- und Mattertal getrennt werten.
