# Eventplaner: Entwurf

Stand 01.01.2027. Freigegeben von Jan am 01.01.2027, mit neuer Kachel auf der Startseite. Gebaut am 02.01.2027, sichtbar nur mit `?ev=1`, bis Jan `EV_LIVE` in `src/event/evFlag.ts` umlegt (danach `npm run edge:share`). Bauplan: `docs/superpowers/plans/2027-01-01-eventplaner.md`. Klickbarer Entwurf: https://claude.ai/artifact/QRDj2A5kbCiyirAKxZ3fdx (privat). Bei Widersprüchen gilt dieses Dokument.

Kennzeichnung: **[Jan]** = von Jan so gewünscht oder ausgewählt. **[Vorschlag]** = Festlegung im Entwurf, Jan kann sie ändern.

## Warum

Jan möchte, dass man ein Event an einem bestimmten Ort mit buscosun-Daten genau planen und organisieren kann, von der Hochzeit bis zum Grillabend, einfach und abhängig vom Wetter. [Jan]

Der alte Planer (gelöscht am 11.11.2026) war im Prinzip in Ordnung, aber nicht gut genug. Er hatte einen Fragebogen in drei Schritten, eine Punktzahl von 0 bis 100 und 7 Tage Horizont. Der neue soll einfacher und innovativ sein. [Jan] Er wird neu gebaut, nichts wird aus Git zurückgeholt.

## Ziele

- Mit drei Angaben (Was, Wo, Wann) steht sofort ein fertiger Vorschlag da. Ändern ist freiwillig.
- Man sieht für jeden Programmpunkt, ob das Wetter passt und was sonst zu tun ist.
- Verschiebt man einen Punkt, ändern sich sein Wetter und sein Rat sofort.
- Wetterentscheidungen bekommen ein Datum und eine klare Grenze.
- Der Planer sagt ehrlich, wie genau die Vorhersage zu diesem Zeitpunkt ist.

## Keine Ziele

Gästelisten, Einladungen mit Zusagen, Budget, Dienstleister, Konten, gemeinsames Bearbeiten, Benachrichtigungen durch buscosun.

## Was ein Fehlschlag wäre

- Ein Fragebogen vor dem ersten Ergebnis oder eine Punktzahl, die niemand deuten kann.
- Stundenwerte vortäuschen, wo es nur 3- oder 6-Stunden-Werte gibt.
- Eine Seite, die aufgeregt wirkt oder fremd aussieht.

## Ansätze

| | Idee | Vorteil | Nachteil |
|---|---|---|---|
| **A** | Der Tag als Band: hinten das Wetter, vorne das Programm | Zusammenhang sofort sichtbar, Umplanen durch Schieben | Ziehen muss auch am Telefon und mit der Tastatur gehen |
| B | Countdown: jeden Tag nur das Nötige | sehr einfach | der Tagesablauf bleibt unsichtbar |
| C | Geführte Fragen | vertraut | nah am alten Planer |

Gewählt: **A, mit dem Countdown aus B im Bereich „Aufgaben“.** [Jan]

## Aufbau

Eigene Kachel auf der Startseite im Bereich „Planen“, eigene Seite, Topbar am Rechner, Bottombar am Telefon. [Jan] Vorlage für Rahmen, Maße und Farben ist `src/road/ab/AbShell.tsx` mit `ab.css` und `abTabs.css`.

Adresse `/eventplaner`. Die alten Adressen (`/eventplanung`, `/events` …) bleiben unbelegt, der Prüfpunkt in `src/router/routes.ts` dazu bleibt bestehen. [Vorschlag]

### Start

Ein Satz zum Antippen: „Ich plane eine **Hochzeit** in **Konstanz** am **Sa, 12. Juni**“. Jedes Wort öffnet darunter seine Auswahl. Knopf „Plan zeigen“. Darunter „Deine Pläne“ mit gespeicherten Plänen. [Vorschlag]

- Was: nur drei Anlässe: Hochzeit, Grillabend, „Etwas anderes“. Wenige Vorlagen, dafür selbst einstellbar. [Jan] Bei „Etwas anderes“ gibt man einen Namen ein und tippt Bausteine an: Essen, Musik, Kinder, Zelt, Aufbau, Feuer, Abend. [Vorschlag]
- Startprogramme (Beginn, Dauer in Stunden, Ort) [Vorschlag]:
  - Hochzeit: Trauung 14:00, 1, draußen · Empfang 15:00, 2, draußen · Essen 18:00, 2,5, Zelt · Tanz 21:00, 3, drinnen
  - Grillabend: Aufbauen 16:00, 1, draußen · Grillen 18:00, 2, draußen · Zusammensitzen 20:00, 3, draußen
  - Etwas anderes, aus Bausteinen hintereinander, in dieser Reihenfolge: Aufbau 1 · Spiele 1,5 (Kinder) · Essen 2 · Musik 2 · Lagerfeuer 2 (Feuer). Beginn 13:00, mit „Abend“ 17:00, spätestens so, dass alles bis 24 Uhr endet. „Zelt“ legt Essen und Musik ins Zelt. Ohne Inhalt: ein Programmpunkt von 2 Stunden
- Wo: vorhandene Ortssuche (`src/geocode.ts`), eigener Standort. Nur DE, AT, CH. Außerhalb: klare Meldung, kein Plan.
- Wann: die nächsten 14 Tage als Reihe, dazu ein Kalender bis 18 Monate voraus.
- Vorbelegt beim ersten Besuch: Grillabend, letzter in der App benutzter Ort (sonst leer), nächster Samstag.

### Tag

14 Tage im Vergleich: Höchstwert, höchstes Regenrisiko, Urteil. Alle Werte gelten nur für die Stunden des Ablaufs, Punkte „drinnen“ zählen nicht mit. Oben der am besten passende Tag mit „Diesen Tag nehmen“. Schalter „Nur Samstag und Sonntag vorschlagen“, anfangs an.

Bester Tag: kleinste Summe der Urteile über alle Punkte (passt 0, knapp 1, zu heikel 2), bei Gleichstand kleinstes Regenrisiko, dann früherer Tag. Ein Tag mit einem Punkt „noch offen“ wird nie vorgeschlagen. Bleibt keiner übrig, entfällt der Vorschlag. Liegt das Event mehr als 14 Tage entfernt, zeigt dieser Bereich statt des Vergleichs, was üblich ist und ab wann es eine Vorhersage gibt. Tage ab dem 6. tragen das Wort „grob“.

### Ablauf (Kern)

Das Band zeigt die Zeit mit dem Wetter dahinter. Am Telefon läuft es senkrecht, am Rechner waagrecht. Angezeigt werden 8 bis 24 Uhr; liegt ein Punkt davor oder danach, wächst das Band, höchstens 0 bis 30 Uhr (6 Uhr am Folgetag).

- Jede Wetterstufe erscheint so breit, wie sie wirklich ist, mit Temperatur, Regenrisiko, Böen. Je höher das Regenrisiko, desto dunkler das Blau.
- Punkte zieht man am Griff, in Schritten von 30 Minuten. Überlappen ist erlaubt, dann stehen sie nebeneinander.
- Ein Punkt angetippt öffnet: Name, Wetter, Rat, ein Vorschlag als Knopf, Beginn und Dauer mit Plus und Minus (das ist auch der Weg ohne Ziehen), Draußen / Im Zelt / Drinnen, Entfernen.
- **Antwort in einem Satz** ganz oben, für die Stunden, in denen etwas draußen oder im Zelt stattfindet: „Bis 16 Uhr gut, danach Regen möglich“, „Es bleibt trocken, aber kalt“. Darunter, welcher Punkt knapp oder zu heikel ist.
- **Beste Zeit finden:** verschiebt den ganzen Ablauf um höchstens 4 Stunden, Reihenfolge und Dauer bleiben, alles zwischen 8 und 24 Uhr. Bewertet werden Urteile, Regenrisiko, Böen über 25 km/h und Kälte unter 8°; kleine Verschiebungen werden bevorzugt. Bringt es nichts, steht da „Deine Zeiten sind schon die besten für diesen Tag“.
- **Licht auf dem Band:** Hinter den Punkten läuft das Tageslicht, von hell über Abendrot zu dunkel, nach dem echten Sonnenstand. Wetter und Licht liegen in getrennten Spuren.
- **Gute Zeiten leuchten auf:** Ist ein Punkt angetippt, zeigt ein grüner Streifen die Anfangszeiten, zu denen er passt.
- **Rückgängig:** nimmt jede Änderung am Ablauf oder Tag zurück, bis zu 20 Schritte.
- **Seit gestern geändert:** Beim Öffnen vergleicht der Planer mit dem Stand des letzten Besuchs (im Browser gespeichert) und nennt nur, was ein Urteil ändert oder Regen und Wind um mindestens 2 Stunden verschiebt. Im klickbaren Entwurf noch nicht zu sehen.

### Aufgaben

Abhakliste nach Datum. Die Aufgaben entstehen aus Ablauf und Wetter:

| Aufgabe | Wann | Bedingung |
|---|---|---|
| Zelt mit Gewichten reservieren | jetzt | ein Punkt im Zelt |
| Raum zum Ausweichen absprechen | jetzt | ein Punkt draußen oder im Zelt |
| Erste Vorhersage ansehen | 14 Tage vorher | mehr als 14 Tage Zeit |
| Entscheiden: Zelt ja oder nein / draußen oder drinnen (Stichtag) | 2 Tage vorher | Zelt bzw. draußen |
| Schatten und Wasser besorgen | 1 Tag vorher | draußen, ab 25°, Beginn vor 18 Uhr |
| Decken bereitlegen | 1 Tag vorher | draußen nach 21 Uhr |
| Licht für draußen besorgen | 1 Tag vorher | draußen oder im Zelt nach Sonnenuntergang |
| Allen Bescheid geben | 1 Tag vorher | immer |
| Letzter Blick aufs Regenradar | 2 Stunden vor Beginn | immer |

Liegt ein Termin schon in der Vergangenheit, rückt er auf „Jetzt“. Abgehakte Aufgaben bleiben sichtbar, auch wenn ihre Bedingung wegfällt. Dazu eigene Aufgaben (nur Text, unter „Jetzt“).

„In meinen Kalender“ erzeugt eine .ics-Datei mit dem Event und allen offenen Aufgaben. Ganztägig, außer Radarblick und Event. Der vorhandene Weg steht in `src/route/TourDetail.tsx` (`icsOf`).

### Plan B

Die Grenzen stehen als Satz da und öffnen sich erst über „Grenzen ändern“. Zwei Grenzen mit Plus und Minus: Böen (Start 50 km/h, 20 bis 90, draußen und im Zelt) und Regenrisiko (Start 40 %, 10 bis 90, nur draußen). Feld „Wohin ihr ausweicht“. Liegt ein Punkt über einer Grenze, steht das oben, und „Plan B übernehmen“ stellt genau diese Punkte auf drinnen. Darunter eine fertige Nachricht an alle zum Kopieren.

Die Startwerte sind Vorgaben, keine amtlichen Sicherheitswerte. Beim Zelt steht deshalb der Hinweis: „Was dein Zelt aushält, sagt der Verleiher.“

### Teilen

Der Link enthält den Plan selbst (im Teil hinter `#`, er erreicht den Server nicht). Wer ihn öffnet, sieht Ablauf, aktuelles Wetter und Plan B, kann nichts ändern und kann das Event in den Kalender übernehmen. Ändert man den Plan, muss man den Link neu schicken; das steht beim Teilen dabei. Aufgaben werden nicht geteilt.

## Urteil je Punkt

Maßgeblich ist der ungünstigste Wert aller Wetterstufen, die der Punkt berührt.

- **drinnen**: immer „passt“.
- **zu heikel**: Böen ab Grenze (draußen, Zelt) oder Regenrisiko ab Grenze (draußen).
- **knapp**: weniger als 8 km/h oder höchstens 10 Prozentpunkte darunter.
- **passt**: sonst.
- **noch offen**: keine Vorhersage, oder ein Wert fehlt, den der Punkt braucht, und kein vorhandener Wert liegt über der Grenze. Liegt einer darüber, gilt „zu heikel“. Ein fehlender Wert ergibt nie „passt“.

**Böen** [Vorschlag]: verglichen und angezeigt wird der vorsichtige Wert p90 aus der `v2`-Ausgabe, nicht der mittlere Wert, den die Stundenliste trägt. Die Böen der DWD- und MeteoSchweiz-Quellen gelten nur für die letzte Stunde vor dem Zeitpunkt (`scripts/point/adapters/dwdEps.mjs`, `meteoswiss.mjs`). Eine 3- oder 6-Stunden-Stufe kann dazwischen also Böen verpassen. Bei Punkten draußen oder im Zelt steht deshalb in diesen Stufen: „Böen dazwischen können stärker sein.“ Der Stichtag 2 Tage vorher liegt dort, wo es Stundenwerte gibt.

**Reine Klimawerte** (Kennung `clima`) gelten nicht als Vorhersage: „noch offen“.

Regenrisiko = Wahrscheinlichkeit für messbaren Regen in der ganzen Stufe: Schwelle `any` aus `src/precipChance/chanceSeries.ts`. Nie auf Stunden umrechnen. Fällt die Vorhersage auf den Ersatzweg ohne `v2` zurück, fehlen Regenrisiko und p90: Punkte draußen und im Zelt stehen auf „noch offen“, Temperatur wird weiter gezeigt.

Vorschlag als Knopf, in dieser Reihenfolge: 1. nächstgelegene Zeit innerhalb von 3 Stunden, die „passt“, ohne Reihenfolge zu ändern oder andere Punkte zu überlappen; 2. ins Zelt, falls das reicht; 3. nach drinnen.

Amtliche Warnungen für Ort und Zeit stehen wörtlich mit Link über dem Band und ändern das Urteil nicht.

## Wie genau es ist, je nach Abstand

| Abstand | Anzeige |
|---|---|
| mehr als 14 Tage | keine Vorhersage. Was an diesem Kalendertag üblich ist, aus dem Wetterarchiv (`src/history/archive.ts`): übliche Spanne, Extreme, Tage mit Regen. Kein Urteil |
| 126 bis 336 Stunden | 6-Stunden-Stufen, „noch grob“ |
| 51 bis 120 Stunden | 3-Stunden-Stufen |
| bis 48 Stunden | Stundenwerte |
| Tag selbst | zusätzlich Radar bis 2 Stunden voraus: „Regen in etwa 50 Minuten“, Knopf „Alles eine Stunde später“ (verschiebt nur Punkte, die noch nicht begonnen haben) |

Radar und Vorhersage werden getrennt benannt. Ein Tag kann zwei Stufenbreiten enthalten, das Band zeigt sie dann gemischt. Archivwerte nur von einer Station, die höchstens 40 km entfernt und höchstens 300 m höher oder tiefer liegt [Vorschlag]. Das Archiv selbst hat keine solche Grenze. Name und Entfernung der Station stehen dabei. Gibt es keine, entfällt die Übersicht mit einem Satz dazu.

In der Schweiz stammt die Radarvorschau aus der eigenen Hochrechnung (`rzc-nc`). Fehlt sie, steht dort nur „Es regnet gerade“ oder „Gerade trocken“ ohne Ankunftszeit und ohne den Knopf.

## Daten

- Alle Wetterdaten kommen aus den bestehenden buscosun-Daten bei Cloudflare (`cdn.buscosun-data.com`), über die vorhandene buscosun Fusion. [Jan, so verstanden] Keine neue Datenbank, kein neuer Dienst.
- Vorhersage: `getFusionForecast` (`src/pointForecast/fusionForecast.ts`), eine Abfrage für 14 Tage je Ort. Verschieben rechnet nur lokal.
- Kennung für die Fusion: der Teil `'event'` in `fusionRelease.ts` besteht noch und ist an.
- Sonne: `src/photo/sun.ts`. `computeLightWindows` rechnet den Tag in der Zeitzone des Browsers, hier zählt die des Ortes. Radar: vorhandene Nowcast-Auswertung für einen Punkt (`src/nowcast/`).
- Gespeichert wird im Browser (localStorage), höchstens 20 Pläne. Vergangene Pläne bleiben 30 Tage.
- Zeiten gelten in der Ortszeit des Events, auch über die Zeitumstellung.

## Fehlerfälle

- Kein Netz oder keine Vorhersage: Plan, Aufgaben und Plan B bleiben benutzbar, Urteile stehen auf „noch offen“, Knopf „Noch einmal laden“.
- Einzelner Wert fehlt (z. B. Böen): Zeile sagt „Böen fehlen“, der Rest gilt weiter.
- Kaputter Link: „Dieser Link ist unvollständig“, Weg zum Start.
- Speicher voll oder gesperrt: Plan geht, mit Hinweis, dass er nicht gespeichert wird.

## Vorgaben

- Aussehen nach der Autobahnseite: ruhig, League Spartan, Sand und Tinte, keine Emojis. Urteile immer mit Zeichen und Wort, nie nur Farbe.
- Tippflächen mindestens 44 px, alles ohne Ziehen bedienbar, Ziehen stört das Scrollen nicht.
- Eigener, nachgeladener Programmteil. Budgetgrenze darf mit Notiz steigen, nie `--update`.
- Anfangs hinter einem Schalter (`?ev=1`), sichtbar für alle erst nach Jans Freigabe. Die Kachel erscheint mit dem Schalter.
- Der klickbare Entwurf zeigt echte Fusion-Werte für vier Orte, als Momentaufnahme vom 01.01.2027. Radar am Tag selbst und die üblichen Werte im Juni sind dort Beispiele. In der App wird alles frisch geladen.

## Fertig ist es, wenn

- Eigene Prüfung `verify:event` deckt ab: Urteile an den Grenzen, Vorschlagslogik, Aufgaben je Bedingung und Abstand, gemischte Stufen, Zeitumstellung, Link hin und zurück, fehlende Werte.
- `npm run typecheck`, `build`, `budget` und die Routenprüfung laufen durch.
- Alle Bereiche bei 390×844 und 1440×900 angesehen, dazu Ziehen auf einem echten Telefon.

## Später

Rauchrichtung beim Grillen, Kleidungssatz für Gäste, Aushang als Bild, Erinnerungskarte nach dem Fest, eigener Plan als Vorlage.

## Offen für die Umsetzung

Aufteilung der Dateien, Ziehtechnik, Format des Links, Schlüsselnamen im Speicher, genaue Texte innerhalb dieses Tons, Reihenfolge der Bauschritte.
