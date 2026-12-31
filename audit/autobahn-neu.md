# AB — Autobahn neu: „Ist meine Strecke frei?“

Stand 2026-12-30. Auftrag Jan: das Autobahn-Feature für Autofahrer vereinfachen, die wissen wollen, ob ihre Strecke frei ist. Entwurf freigegeben mit „Setze um und füge die Daten der Autobahn gmbh auch direkt ein in cloudflare“.

## 1. Was sich ändert

| Vorher | Jetzt |
|---|---|
| Karte mit Messpunkten, Ebenen und Fachbegriffen | Blaues Schild mit „Von“ und „Nach“, darunter ein Wort: Frei, +12 min Stau, Gesperrt, Es hakt |
| Eine Autobahn wählen | Eine Fahrt: der Weg läuft über mehrere Autobahnen, Orte, Auffahrten oder der eigene Standort als Start |
| Werte je Messstelle | Blick durch die Windschutzscheibe zum Abfahren: Regen, Schnee, Nebel, Tageslicht und Fahrbahn zur Ankunftszeit an jeder Stelle |
| Stunden als Tabelle | „Wann losfahren?“: sieben Abfahrten als Bänder, die ruhigste benannt |
| Kein Verkehr | Stau, Unfälle, Sperrungen und Baustellen der Autobahn GmbH, auf der Strecke und auf der Karte aller Autobahnen |

Die bisherige Ansicht (Gefahren je Abschnitt, 48 Stunden, Radar, amtliche Warnungen) bleibt vollständig erhalten: Reiter „Messwerte“, Link „Alles zu dieser Stelle“ und jeder alte Link (`?st=`, `?tab=`, `/a8/km-034` …).

## 2. Aufbau

- `src/road/ab/` (nachgeladener Baustein, rund 23 KB): `abNet.ts` (Netz, Prüfung der Dateien, Weg), `abTrip.ts` (Fahrt, Meldungen auf dem Weg, Ankunftszeiten), `abWeather.ts` (Fahrbahn an einer Stelle zu einer Zeit), `abSay.ts` (alle Sätze), `abScene.ts` (Bild), `abDraw.ts` (Streifen, Bänder, Karte), `AbShell.tsx`, `AbPicker.tsx`, `abUrl.ts`.
- Adresse: `/autobahnwetter?von=Hamburg&nach=München&ab=3`, `/autobahnwetter/a8`, `?ansicht=strecke`; alle Stufen in Abschnitt 7.
- Tests: `npm run verify:ab`.

## 3. Datenleitung

`verkehr.autobahn.de` → `scripts/road/road-traffic.mjs` (Workflow `road-traffic.yml` in buscosun-pipeline, Wächter stündlich) → Cloudflare R2 `road/tr/v1/`:

| Datei | Inhalt | Takt |
|---|---|---|
| `latest.json` | rund 1 400 Meldungen, je mit Strecke, Kilometer, Richtung, Zeitfenster | Warnungen 3 min, Sperrungen 15 min, Baustellen 60 min |
| `net.json` | 212 Strecken, Auffahrten, Kreuze | nur bei Änderung |
| `now.json` | Zustand der Fahrbahn im ganzen Netz | je Messung (15 min) |

Der Browser fragt nie bei der Autobahn GmbH an, nur bei der eigenen Adresse. Kosten auf R2: rund 40 000 Schreibvorgänge im Monat, unter 1 MB Speicher.

## 4. Regeln

- „Frei“ steht nur da, wenn Stau **und** Sperrungen gelesen wurden. Fehlt eines, sagt die Seite „keine Daten“ statt „nichts gemeldet“.
- Zu alt heißt: Warnungen nach 30 Minuten, Sperrungen nach 6 Stunden, Baustellen nach 24 Stunden.
- 20 kleinere Autobahnen (etwa A 113, A 26, A 37) führt der Betreiber nicht in seiner Liste. Dort steht „keine Daten“; ist es nur ein kurzes Stück der Fahrt, wird es neben der Antwort genannt.
- Eine Antwort ohne Liste oder ganz ohne Meldungen in Deutschland gilt als Störung, nicht als freie Straßen.
- Gerechnete Glätte heißt immer „möglich“. „Nicht gemessen“ wird nie als Zustand gemalt.
- Stau gilt nur für jetzt. Bei späterer Abfahrt zählen Sperrungen und Baustellen mit ihren Zeiten.

## 5. Nebenbei behoben

- `/autobahn` zeigte „Seite nicht gefunden“, leitet jetzt weiter.
- Eine Messstelle (Bockel) meldete Sturm, während alle Nachbarn ruhig waren. Neue Prüfregel `windLone`: Mittelwind ab 17 m/s wird verworfen, wenn an mindestens vier Stationen im Umkreis von 60 km jede Böe unter der Hälfte bleibt.

## 6. Grenzen und offene Punkte

- **Keine Lizenz angegeben.** Für die Schnittstelle der Autobahn App ist nirgends eine Nutzungsbedingung zu finden. Jan hat entschieden, die Daten gleich zu zeigen; die schriftliche Anfrage steht in `MANUELLE-SCHRITTE.md` §155.
- Die Autobahn GmbH meldet nicht jeden Stau. Das steht auf der Seite.
- Der Weg ist der kürzeste über Autobahnen, ohne Bundesstraßen; Fahrzeit mit Tempo 110 plus gemeldetem Zeitverlust.
- `verify:road-ui` (Browsertest der Messwerte-Ansicht) bricht ab: schon der erste Block ohne Karte meldet eine Zeitüberschreitung, danach kommen die Testdaten nicht an. Ursache offen. Stattdessen wurde die Messwerte-Ansicht mit der Live-Seite von vorher verglichen: gleiche Zahl an Messpunkten (30) und Gefahrenzeilen (463), gleicher Stand.
- Je zwei Fehlschläge in `verify:road-derive` (J1, J3) und `verify:road-fc` (E6, H7) gab es unverändert schon vorher.
- V-AB-1: echtes iPhone. V-AB-2: Browsertest `verify:road-ui` erneuern.

## 7. Vier Stufen: Übersicht, Autobahn, Abschnitt, Messpunkt (30.12., zweiter Schritt)

Auftrag Jan: „Setze es so um, mache es übersichtlich und modern“ (nach dem klickbaren Vorschlag).

**Leitsatz (Jan, 30.12.): Das Wetter auf der Autobahn ist die Hauptsache, Stau und Sperrungen sind eine gute Nebeninfo.** „Wir wollen etwas anderes bieten als Google Maps.“ Daraus folgt:

- Farbe und Wort eines Schildes, Überschriften und große Zeichen kommen nur vom Wetter (`abLook.ts`). Verkehr steht als kleines Zeichen am Schild, als dünner Strich neben der Fahrbahn und als eigene Zeile „Verkehr“.
- Rot: Glätte, Schnee, Gewitter, Nebel oder Hitze ab Stufe 2, Seitenwind oder viel Wasser ab Stufe 3. Gelb: darunter, sobald benannt. Blau: nichts benannt. Tiefe Sonne wird nie rot.
- Wetter-Check mit fünf Fragen (`abChecks`): Glätte, Nässe, Wind, Sicht, Sonne, je mit Wort, Zahl und sieben Balken von jetzt bis +6 Stunden.
- Tiefe Sonne (Gefahr `sonne`) zählt nur in der Fahrtrichtung, in der sie blendet; ohne Prognose in der Gefahrendatei steht „keine Daten“.
- Nichts gefunden heißt „Kein auffälliges Wetter“ mit dem Zusatz „Das ist keine Entwarnung“.
- „Meine Strecke“ antwortet zuerst mit dem Wetter, danach mit dem Verkehr.

| Stufe | Adresse | Was dort steht |
|---|---|---|
| Übersicht | `/autobahnwetter` | dunkle Karte aller Autobahnen (Fahrbahn, Temperatur, Sicht, Wind, Sonne; jetzt bis +6 h) mit Zeichen für Glätte, Schnee, Nebel, Wind, Sonne, dazu die Schilder in der Farbe des Wetters und Knöpfe zum Eingrenzen (Glätte, Nebel, Wind, Nass, Verkehr …) |
| Autobahn | `/autobahnwetter/a8` | Wetter-Check, Höhenprofil mit Zustand und Messpunkten, darunter Abschnitt für Abschnitt, Filter „Nur Auffälliges“ |
| Abschnitt | `/autobahnwetter/a8/km-034` | Blick auf die Fahrbahn, sieben Stunden, Wetter-Check, Verkehr, Lageplan mit Messpunkten, davor und danach |
| Messpunkt | `/autobahnwetter/a8?punkt=P871` | Messmast mit allen Werten, Abstand zum Gefrieren, 24 Stunden zurück und 48 voraus, Nachbarn |

- „Meine Strecke“ liegt unter `?ansicht=strecke` und mit `?von=&nach=` wie bisher. Gefahren-Tabelle, 48-Stunden-Verlauf, Radar und amtliche Warnungen stehen weiter in der bisherigen Ansicht (`?aw=alt`), die jeder Abschnitt und jeder Messpunkt verlinkt. Alte Adressen mit ihren Parametern öffnen sie direkt.
- Code: `abRoads.ts` (reines Modell), `abLook.ts` (Wetter je Autobahn und Wetter-Check), `abBigMap.ts` (Karte), `abPics.ts` (Profil, Lageplan, Mast, Kurven), `AbLevels.tsx`, `abLevels.css`, `abUi.tsx`.
- **Stau doppelt gezählt, behoben:** Die Autobahn GmbH meldet manchen Stau zweimal, einmal ganz und einmal als Teilstück. `abOnce` lässt das Teilstück weg (A 61 am 30.12.: +34 statt +48 Minuten).
- **Stunden auf der Karte:** `now.json` trägt dafür zusätzlich `at` und `x` (109 KB, gepackt 7,7 KB). Der laufende Job schreibt noch die alte Form, sein Nachfolger übernimmt den neuen Stand von `main` selbst. Bis dahin zeigt die Karte nur „Jetzt“.
- Budget: `totalJs` 2 336 KB, Grenze von 2 313 auf 2 338 KB angehoben.
- Geprüft: `verify:ab` 95/95, Klickweg durch alle Stufen, zehn alte und ungültige Adressen, fehlende Daten je Datei, Desktop, Tablet und Handy im Browser, dazu ein künstlicher Wintertag mit Schnee, Glätte, Nebel, Wind und tiefer Sonne. Nicht auf einem echten Telefon.

## 8. Vier Reiter, große Karte, gleiche Leiste überall (31.12., dritter Schritt)

Auftrag Jan: Karte wieder groß und breit, Leiste oben und unten, höchstens eine Infokachel, Messpunkte dick genug zum Antippen, Suchfeld für Autobahnen, eigener Reiter für Messwerte, und auf allen Unterseiten dieselbe Kopfzeile, „sodass man immer wieder zurückkommt“. Vorher als klickbare Vorlage gezeigt und freigegeben.

| Reiter | Adresse | Was dort steht |
|---|---|---|
| Karte | `/autobahnwetter` | randlose dunkle Karte mit allen Messpunkten. Antippen öffnet eine einzige Kachel unten mit vier Werten, Pfeilen zum nächsten Messpunkt derselben Autobahn und „Mehr“ (Blatt mit allen Werten und 24 Stunden). In den Stunden +1 bis +6 zeigt ein Tipp auf die Straße die Prognose |
| Autobahnen | `?ansicht=autobahnen` | Suche nach Nummer, Ort oder Auffahrt, Eingrenzen nach Wetter, Schilder |
| Strecke | `?ansicht=strecke`, `?von=&nach=&ab=&weg=2` | bis zu zwei Wege nebeneinander, sieben Abfahrten mit ruhigster Zeit, Zeitleiste; von dort Fahrt durch die Windschutzscheibe (`&fahrt=1`) mit allem, was „Meine Strecke“ vorher zeigte |
| Messwerte | `?ansicht=messwerte&wert=rs…vis` | Fahrbahn, Luft, Wasser, Wind, Sicht: jeder Messpunkt ist ein Punkt auf der Skala, Ziehen grenzt ein, dazu Suche und „Nähe“ (Standort erst nach dem Antippen) |

- **Kopfzeile auf jeder Seite:** links das buscosun-Zeichen (Startseite), rechts Teilen, dazwischen auf Unterseiten „zurück zu …“ (Messpunkt und Abschnitt → Autobahn, Autobahn → Alle Autobahnen, Fahrt → Meine Strecke). Unter 1000 px bleibt unten die Leiste mit den vier Reitern auch auf Unterseiten; ab 1000 px stehen die Reiter oben, darunter der Pfad.
- **Stau** ist auf der Karte aus und lässt sich unter „Was soll die Karte zeigen?“ zuschalten. Dort steht auch der Weg zu Radar, amtlichen Warnungen und Gefahren-Tabelle (`?aw=alt`).
- **Kaputte Fühler** (`abOdd`): Fahrbahn, Luft oder Böen, die weit von allen Messpunkten im Umkreis von 80 km abweichen (8 Grad nach Höhenausgleich, 60 km/h), zählen in Karte, Kachel, Liste und Streckenwetter nicht mit und werden in der Liste genannt.
- **Behoben:** Glätte und Schnee werden getrennt gezählt (die Überschrift nannte vorher nur Schnee); Namen der Messpunkte mit ä, ö, ü; die Symbole der Seitenleiste am PC waren unsichtbar.
- Code: `AbShell.tsx` (Rahmen), `AbMap.tsx`, `AbSigns.tsx`, `AbWay.tsx`, `AbDrive.tsx`, `AbValues.tsx`, `AbSheet.tsx`, `abTabs.css`; rein und getestet: `abFind.ts`, `abKinds.ts`, `abWays` in `abTrip.ts`; Zeichnen `abPointMap.ts`; Merken `abKeep.ts`.
- **Ruhigste Abfahrt** nur noch, wenn für mindestens 80 % der Strecke eine Prognose da ist; fehlende Daten sehen nie ruhiger aus.
- Budget: `totalJs` 2 352,8 KB, Grenze von 2 338 auf 2 355 KB angehoben.
- Geprüft: `verify:ab` 106/106, Rundgang durch alle Seiten mit Logo, Zurück und Teilen, fehlende Daten je Datei, 360 bis 1366 px im Browser. Nicht auf einem echten Telefon.
