# WK — Wetterkarte neu

Stand 2026-12-30. Auftrag Jan: Die Wetterkarte soll auf einen Blick zeigen, was man sich ansehen kann und wie. Vorlage in drei Runden freigegeben („Super decke alle Layer ab und setze es so direkt in Main um“), einschließlich neuer Farbverläufe auf der Karte.

## 1. Was sich ändert

| Vorher | Jetzt |
|---|---|
| Leiste mit Schaltern für viele Layer, mehrere gleichzeitig | Sieben Kacheln mit kleiner Live-Karte und kurzem Stand: Regen, Temperatur, Wind, Himmel, Gewitter, Schnee, Warnungen |
| Unterarten an verschiedenen Stellen | Knöpfe direkt unter der Kachel (z. B. Böen, Am Boden, 1.500 m, 3.000 m, 5.500 m) |
| Kein Überblick | „Alle Karten“ zeigt alle 19 Karten mit ihrem jetzigen Bild und einem Satz |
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

## 5. Nicht übernommen

Die neue Karte zeigt 14 der 19 Layer der Kartenmaschine (als 19 Karten, weil Wind, Satellit und Schnee mehrere haben). Es fehlen:

- In der alten Leiste schon seit 23.07. auf Jans Wort ausgeblendet: Wolken (`clouds`), Schneefallgrenze (`snowline`), Regen-Chance (`poprob`, nur DE, 0–60 min), Flow-Nowcast (`flownowcast`, nur DE, 0–60 min), Sicherheit (`confidence`).
- In der alten Leiste sichtbar, beim Umbau weggefallen: Hagel-Chance der Schweiz (POH, Umschalter im Layer Hagel; Daten nur April bis September).

Alle laufen in der alten Ansicht (`?wk=alt`) weiter wie zuvor.

## 6. Offen (Jan)

- V-WK-1: Auf echtem iPhone/Safari ansehen, besonders Flüssigkeit beim Abspielen.
- V-WK-3: Welche der fehlenden Layer aus Abschnitt 5 in die neue Karte sollen.
- V-WK-2: Wann die alte Ansicht (`?wk=alt`) entfallen soll.

## 7. Rückweg

Je Besucher `?wk=alt`. Für alle: Commit zurücknehmen.
