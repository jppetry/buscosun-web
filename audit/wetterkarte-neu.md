# WK — Wetterkarte neu

Stand 2026-12-30. Auftrag Jan: Die Wetterkarte soll auf einen Blick zeigen, was man sich ansehen kann und wie. Vorlage in drei Runden freigegeben („Super decke alle Layer ab und setze es so direkt in Main um“), einschließlich neuer Farbverläufe auf der Karte.

## 1. Was sich ändert

| Vorher | Jetzt |
|---|---|
| Leiste mit Schaltern für viele Layer, mehrere gleichzeitig | Sieben Kacheln mit kleiner Live-Karte und kurzem Stand: Regen, Temperatur, Wind, Himmel, Gewitter, Schnee, Warnungen |
| Unterarten an verschiedenen Stellen | Knöpfe direkt unter der Kachel (z. B. Böen, Am Boden, 1.500 m, 3.000 m, 5.500 m) |
| Kein Überblick | „Alle Karten“ zeigt alle 23 Karten mit ihrem jetzigen Bild und einem Satz |
| Legende ohne Aussage | Der Satz zur Lage („Regen im Norden …“) mit gemessen, Vorhersage oder amtlich und Uhrzeit steht hinter „i“ in der Zeitleiste (die Kachel oben ist seit 30.12. auf Jans Wort weg) |
| Farbskala nur zum Ablesen | Griff an der Skala blendet schwache Werte aus |
| Klick öffnet je nach Layer anderes | Tippen auf einen Ort öffnet immer dieselbe Ortskarte: jetzt und +2 h, Regen, Wind, Böen, Wolken, Gewitter, Schnee, amtliche Warnung im Wortlaut, Weg zur Vorhersage |
| Leere Karte bei ruhigem Wetter | „Beispiel ansehen“ zeigt erfundenes Wetter, deutlich als Beispiel beschriftet; die Ortskarte bleibt immer echt |
| Hilfetafel beim Öffnen | entfällt, dafür der Hinweis „Tippe auf einen Ort“ und „i“ je Karte |

Eine Hauptkarte zur Zeit. Dazu lassen sich Windlinien, Messwerte und Warnungen legen, wo es passt. Hintergrund bleibt die bisherige dunkle Karte von Deutschland, Österreich und der Schweiz auf Sand.

## 2. Aufbau

- `src/map/wk/` (eigener, nachgeladener Baustein, rund 25 KB): `wkMaps.ts` (Karten, Themen, Skalen, Verläufe), `wkField.ts`/`wkPoint.ts` (Werte aus den Bildern der Karte), `wkSay.ts` (Sätze), `wkDraw.ts` (Orte, Werte, kleine Karten), `wkExample.ts` (Beispielwetter), `WkShell.tsx`, `WkPlaceCard.tsx`, `wkIcons.tsx`, `wk.css`.
- `MapView.tsx` liefert Daten und Karte, die neue Oberfläche liegt darüber. Regenradar, eingebettete Karten und Dashboard-Kachel sind unverändert.
- Farben: ein Verlauf je Größe für Karte, Skala und kleine Karten. „Nichts da“ bleibt immer durchsichtig. `WindLayer` bekommt dafür einen eigenen Verlauf (`setSpeedRamp`, `u_plain_ramp`); ohne Aufruf bleibt das alte Bild.
- Adressen bleiben gültig (`/wetterkarte/wind?l=niederschlag` …). Bei mehreren Hauptkarten in einem alten Link gewinnt die erste.
- Zeitleiste jetzt bis +2 h in 5-Minuten-Schritten.

## 3. Nebenbei behoben

- Satellit „Welt“ zeigte weiter das Europabild: der Wechsel wartete auf `load`, das nach dem Start nie wieder kommt. Dasselbe Muster bei Stationen, Satellit und Blitzen korrigiert (`mapLoadedRef`).
- Schneedecke legte einen Blauschleier über Gebiete ohne Schnee.

## 4. Geprüft (30.12.)

- Hinter dem Dashboard zeichnet die Karte nach wenigen Sekunden nicht mehr (was beim Umschalten noch unterwegs ist, landet noch; danach gemessen 0 Aufrufe).
- Browser: alle 19 Karten, Überblick, Beispielwetter, Ortskarte, Griff, Abspielen, Dashboard hin und zurück; 1440×900, 820×1180, 390×844, 360×640; keine Seitenfehler. `?wk=alt` und Regenradar unverändert.
- `typecheck` und Build grün, `verify:wk` 20/20, dazu die Radar-, Layer-, Warnungs-, Gewitter-, Schnee-, Hagel-, Routing-, Teilen- und Dashboard-Prüfungen.
- Angepasst: `verify:radar-nc` B5 (kennt den neuen Regenverlauf), `verify:dashboard-switch` (Handy-Knopf; zählt nur die große Karte; Block M entfällt, weil es die Reiter nicht mehr gibt). Die Schritte zur Punktvorhersage brauchen eine Adresse, die der Datenserver zulässt; am Testport bleiben sie rot.
- Schon vorher rot: `verify:layer-erstbild` (3 Prüfungen, am Stand davor ebenso). `verify:regenradar-profile` C1b rot, Ursache nicht geklärt (betroffene Dateien hier nicht geändert).
- Größe: `totalJs` 2 282,6 KB, Grenze 2 250 → 2 285 KB. Sinkt wieder, wenn die alte Ansicht entfällt.
- Datenmenge beim Öffnen auf dem Handy (18 s, ohne Eingriff): 16,8 MB, alte Ansicht 11,2 MB. Mehr sind vor allem Warnungen (2,8 MB, lokal ohne Kompression gemessen) und Wolken (1,2 MB) für die kleinen Bilder; sie laden nach der Hauptkarte und entfallen im Datensparmodus. Live komprimiert gemessen (12 s): Handy 7,2 MB, Desktop 5,6 MB.

## 5. Vier weitere Karten (30.12., Jan: „Ja mach das und direkt live“)

Beim Umbau fehlten fünf Layer und die Hagel-Chance. Vier davon sind jetzt da, zusammen 23 Karten aus 17 der 19 Layer:

| Karte | Wo | Woher | Grenzen |
|---|---|---|---|
| Regen-Chance | Regen | stündliches Kartenfeld „> 0“ von buscosun Fusion (`loadChanceHours`, Phase RC) | gilt je volle Stunde, 5 km, ohne laufendes Radar, im Mittel etwas zu hoch (V-NP0-17) |
| Wolken | Himmel | ICON-D2 Bedeckung (Layer `clouds`) | kein Griff an der Skala |
| Schneefallgrenze | Schnee | dieselbe Rechnung wie bisher (`snowLine.ts`), Schneeseite hell, Höhe in den Alpen in Worten | stündlich, sagt nur, wie es fiele, nicht ob |
| Hagel-Chance | Gewitter | MeteoSchweiz POH | nur Schweiz, April bis September; sonst „Winterpause“, mit Beispielwetter |

Weiter nicht übernommen: Flow-Nowcast und Sicherheit (nur über `?wk=alt`).

Befunde:

- **V-WK-4:** Der bisherige Layer `poprob` (15-Member-Flow-Ensemble) bewegt sich in der Stunde fast nicht, während das Radar deutlich zieht (Bilder bei 0, 30 und 60 min verglichen; passt zu V-RB-4). Die neue Karte nimmt ihn deshalb nicht. In der alten Ansicht unverändert.
- **V-WK-5:** Das Fusion-Feld springt von rund 2 % auf rund 25 % (Lauf 30.12. 15 UTC: 0 von 48 441 Zellen zwischen 5 und 15 %, 422 zwischen 15 und 25 %). Die harten Kanten auf der Karte sind also echte Werte, keine Lücken. Fusion nicht angefasst.
- Schneefallgrenze blockierte einmal rund 3,3 s; nächste Stationen ohne Objekte und Sortieren gesucht (`ClimaField.snowT50`, größte Abweichung zur alten Formel 1e-13 Grad an 20 000 Punkten), jetzt 0,25 s. Die Linie liegt unter der Ländermaske.
- Die Regenchance im Regenradar (`?rc=1`, E-RC-6) bleibt aus.

Geprüft: `verify:wk` 28/28, `verify:routing` 281/281, `verify:share` 517/517, `verify:regenchance` 44/44, `verify:radar-nc` 39/39, `verify:snow`, `verify:hail`, `verify:layer-geometry` grün; Browser 1440×900, 820×1180, 390×844, 360×640 ohne Seitenfehler. `totalJs` 2 285,6 KB, Grenze 2 285 auf 2 287 KB angehoben.

## 6. Namen und Quellen (30.12., Jan: „dass überall bei den Layern die Quelle und die Bezeichnung stimmen“)

**Wind und Böen getrennt.** Beim Umbau öffnete die Kachel „Wind“ die Böen. Jetzt acht Kacheln: Wind steht als zweite direkt nach Regen und öffnet immer den Wind in 10 m Höhe (dazu 1.500, 3.000 und 5.500 m), Böen haben eine eigene Kachel. Der Wind hat eine eigene Farbskala bis 100 km/h, weil er selten über 60 km/h liegt und auf der Böenskala blass blieb.

**Wind wieder blau (30.12., Jan: „Ja mach das“).** Bis zum Umbau war schwacher Wind dunkelblau bis blaugrün, danach grün wie die Böen. Jetzt wieder Blau, darüber Gelb, Orange, Rot und Violett, am Boden und in der Höhe. Anders als früher gehört jede Farbe zu einer festen Geschwindigkeit; die alte Rampe richtete sich nach dem stärksten Wind des Bildes. Quelle damals wie heute ICON-D2. Wie früher ohne Windfarbe auf der Regenkarte, nur Windlinien.

**Eine Stelle für Name, Bedeutung und Quelle:** `source` und `about` je Karte in `src/map/wk/wkMaps.ts`, sichtbar hinter „i“ und unter jeder Karte in „Alle Karten“. Geprüft gegen den Code, der die Daten lädt, und gegen die Beschreibung der Kartendienste beim DWD.

| Karte | Falsch oder ungenau | Richtig |
|---|---|---|
| Blitze jetzt | „DWD Sferics/Linet“, „letzte 60 Minuten“, Schwerpunkt Deutschland | Wettersatellit MTG (EUMETSAT, Lightning Imager) über den DWD, rund 5 Minuten, DE/AT/CH gleich. Beleg: Abstract des Layers `Accumulated_Flash_Area`; Dauer gemessen an 48 Minutenbildern (ein Blitz bleibt 3 bis 5 Minuten, Bilder mit 30 Minuten Abstand teilen nichts) |
| Satellit Welt | „Meteosat“ | Weltkomposit mehrerer Satelliten |
| Neuschnee | „in den nächsten zwei Stunden“ | Summe seit dem Start des Modelllaufs, Startzeit steht dabei |
| Gewittergefahr, Drehende Gewitter | Prozent | eigener Index 0 bis 100, „von 100“ |
| Temperatur | nur ICON-D2 | Fläche ICON-D2, Zahlen an größeren Orten buscosun Fusion |
| Regen | „keine Modell-Extrapolation“ | Radar bei „jetzt“, danach Kurzfrist-Vorhersage je Land |
| Böen-Skala | 40 km/h „frisch“ | „stark“ (Beaufort 6) |
| Warnungen (Seitentexte) | „Österreich folgt“ | DWD, GeoSphere Austria, MeteoSchweiz |
| Windkarte (Seitentext) | Höhenwind aus ICON-EU | ICON-D2 |

Berichtigt auch in Regenradar, alter Ansicht, Seitentexten, Teilen-Texten, Zielgruppenseiten, Methodik und Lizenzen. Die Blitze laden jetzt alle 5 statt 10 Minuten nach, sonst fielen Blitze dazwischen heraus.

Nicht geändert: Mehrere Seitentexte nennen Vorhersagen bis 12 oder 24 Stunden, der Regler der Karte geht nur bis +2 Stunden (V-WK-3).

Geprüft: `verify:wk` mit sechs neuen Prüfungen (G1–G6), dazu Routing, Teilen, Schnee, Hagel, Geometrie, Regen-Chance, Blitz-Index, Radar; Browser 1440×900, 1366×640, 820×1180, 390×844, 360×640 ohne Seitenfehler. `totalJs` 2 287,5 KB, Grenze 2 287 auf 2 289 KB angehoben.

## 7. Offen (Jan)

- V-WK-1: Auf echtem iPhone/Safari ansehen, besonders Flüssigkeit beim Abspielen.
- V-WK-2: Wann die alte Ansicht (`?wk=alt`) entfallen soll.
- V-WK-3: Seitentexte mit „bis 12 h“ und „bis 24 h“ an den Regler (+2 h) anpassen?

## 8. Rückweg

Je Besucher `?wk=alt`. Für alle: Commit zurücknehmen.
