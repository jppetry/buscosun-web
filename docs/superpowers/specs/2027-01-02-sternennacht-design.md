# Sternennacht: Entwurf

Stand 02.01.2027. Freigegeben von Jan am 02.01.2027. Klickbarer Entwurf: https://claude.ai/artifact/2xunZQHAtKfYz2kNVCufx6 (privat, Wegwerf-Muster: Aussehen und Bedienung gelten, der Code nicht). Bei Widersprüchen gilt dieses Dokument.

Kennzeichnung: **[Jan]** = von Jan so gewünscht. **[Vorschlag]** = Festlegung im Entwurf, Jan kann sie ändern. „Sternennacht“ ist ein Arbeitsname. [Vorschlag]

## Warum

Je nach Wetter sieht man die Sterne unterschiedlich gut, und je nach Datum und Uhrzeit andere. Die Funktion soll zeigen, was man wann von wo wirklich sehen kann. [Jan] Viele wohnen auf dem Land oder würden 20 km weit fahren, deshalb zählen Dörfer und Regionen genauso wie Städte. [Jan] Richtige Daten sind das Wichtigste daran. [Jan]

## Ziele

- In wenigen Sekunden sehen, in welcher der nächsten Nächte und wo es sich lohnt.
- Für jeden Ort in DE, AT und CH: wann es aufklart, wie viele Sterne zu sehen sind, was genau am Himmel steht und in welcher Richtung.
- Zeigen, wohin man fahren kann, damit es dunkler wird.
- Jeder Wert ist gegen eine fremde Quelle geprüft, und Unsicheres wird als unsicher benannt.

## Keine Ziele

Teleskopsteuerung, Himmelsfotografie-Rechner, Konten, Benachrichtigungen, Horoskope, Orte außerhalb von DE, AT und CH.

## Was ein Fehlschlag wäre

- Die Seite verspricht einen klaren Himmel, und man steht unter Wolken, ohne dass die Unsicherheit dabeistand.
- Karte und Ort widersprechen sich.
- Eine Sternkarte für Fachleute, die Anfänger nicht verstehen.

## Ansätze

Aufbau: erst die Karte zum Anklicken, dann Dossiers, wie bei den bestehenden Karten. [Jan] Offen war, woher das Wetter für die ganze Karte kommt. Die vorhandene Wolkenkarte (`src/sources/iconD2Clouds.ts`) reicht nur 12 Stunden. Der Punkt-Cube reicht 14 Tage, ein Lauf ist aber rund 100 MB groß.

| | Idee | Vorteil | Nachteil |
|---|---|---|---|
| **A** | Ein Lauf im Daten-Repo schreibt aus dem Punkt-Cube eine kleine Nachtdatei für die Karte. Der einzelne Ort kommt direkt aus Fusion | schnell am Telefon, sechs Nächte, Karte und Ort haben dieselbe Quelle | ein zusätzlicher Lauf, der überwacht werden muss |
| B | Der Browser fragt viele Orte einzeln ab, wie im klickbaren Entwurf | kein neuer Lauf | langsam, zwischen den Orten nur geschätzt |
| C | Karte nur für heute, aus der vorhandenen Wolkenkarte | kaum Aufwand | keine Planung fürs Wochenende |

Empfohlen: **A**. [Vorschlag]

## Aufbau

Eigene Kachel auf der Startseite im Bereich „Planen“, eigene Seite, Topbar am Rechner, Bottombar am Telefon. [Jan, Bereich Vorschlag] Rahmen, Maße und Farben nach `src/road/ab/AbShell.tsx`, `ab.css`, `abTabs.css`. Adresse `/sternennacht`. [Vorschlag]

Hinter dem Schalter `?sn=1` nach dem Muster von `src/event/evFlag.ts` (`SN_LIVE`, anfangs aus). Betroffen sind Kachel samt Zähler und Suchpalette (`src/SearchPage.tsx`), Leiste (`src/nav/featureRail.tsx`), Route (`src/router/routes.ts`, noindex bis zur Freigabe), die Sperre in `scripts/generate-seo.mjs` und nach dem Einschalten `npm run edge:share`.

### Karte

- Nachtleiste: heute und die nächsten fünf Nächte, zusammen sechs. Der klickbare Entwurf zeigt sieben, die drei Wolkenschichten reichen aber nur rund 6,5 Tage sicher voraus (ICON global, 180 Stunden ab Lauf). Zeitleiste von Sonnenuntergang bis Sonnenaufgang mit Abspielen. Alle Zeiten in Ortszeit, auch über die Zeitumstellung.
- Drei Ansichten: **Sterne** (Wolken, Stadtlicht und Mond zusammen), **Wolken**, **Stadtlicht**.
- Auf der Karte: 8 Großstädte und 7 Sternenparks wie im klickbaren Entwurf. Antippen geht überall, auch zwischen den Orten.
- Seitenleiste am Rechner, Blatt am Telefon: Ort mit Urteil, Suche, „Am Himmel“, „Orte“ (bekannte Orte, Landkreise), „Termine“.
- Suche: die vorhandene Ortssuche (`suggestDACH` in `src/geocode.ts`), damit auch kleinste Dörfer gefunden werden. Dazu Landkreise aus der Ortsliste.
- Landkreis: Wetter und Helligkeit stehen für den mittleren Ort, der dunkelste Ort wird genannt. Die Liste zeigt die 25 besten in der gewählten Nacht.

### Dossier eines Ortes

Von oben nach unten: Himmelsansicht, Urteil in einem Satz, Kennzahlen (Sterne, Wolken in drei Höhen, Mond, Stadtlicht, Kälte und Wind, Tau auf der Linse), die nächsten sechs Nächte, was zu sehen ist, „Dunkler in deiner Nähe“ (Umkreis 10, 20 und 50 km), Herkunft der Angaben.

- Himmelsansicht: Blick in eine Richtung, mit dem Finger drehbar, dazu vier Knöpfe für die Himmelsrichtungen. Zeigt Sterne bis zur berechneten Grenze, Sternbildlinien, Planeten, Mond, Wolken und Lichtschein. Antippen öffnet das Objekt. Horizont und Häuser sind gezeichnet, das steht dabei.
- „Dunkler in deiner Nähe“ nennt den dunkelsten Punkt je Umkreis nur, wenn dort mindestens 8 % mehr Sterne zu sehen sind als im kleineren Umkreis. Sonst: „Du bist schon richtig.“ Ob man dort hinkommt oder parken darf, weiß buscosun nicht. Das steht dabei. Nur Punkte innerhalb von DE, AT und CH.
- **Rotlicht für draußen**: ganze Seite dunkelrot, damit die Augen angepasst bleiben.

### Dossier eines Objekts

Wann und wo zu sehen (Kurve über die Nacht), wie man es findet, womit (Auge, Fernglas, Teleskop) und wie es damit aussieht. Alle Bilder sind gezeichnet und so benannt.

Der klickbare Entwurf kennt nur den Winterhimmel. Für das ganze Jahr braucht es [Vorschlag]:

- Mond, Merkur, Venus, Mars, Jupiter, Saturn
- Sternbilder: Großer Wagen, Kassiopeia, Orion, Zwillinge, Löwe, Bootes, Schwan, Leier, Adler, Skorpion, Pegasus. Dazu das Sommerdreieck
- Sterne: Sirius, Arktur, Wega
- Schwache Ziele: Plejaden, Praesepe, Orionnebel, Andromedagalaxie, Doppelsternhaufen im Perseus, Kugelsternhaufen M13, Milchstraße

Die Liste zeigt nur, was in der gewählten Nacht zu sehen ist, das Lohnendste zuerst. Findehilfen dürfen nicht von der Jahreszeit oder der Lage am Himmel abhängen („die tiefere Spitze im W“, nicht „die rechte“).

### Termine

Die nächsten 12 Monate: Sternschnuppen (Quadrantiden, Lyriden, Perseiden, Geminiden), Oppositionen, Sonnen- und Mondfinsternisse, die hier zu sehen sind. Oppositionen und Finsternisse werden gerechnet, die Maxima der Sternschnuppen stehen in einer Tabelle je Jahr aus dem Kalender der International Meteor Organization. Bei Finsternissen gelten Beginn, Ende und Bedeckung für den gewählten Ort. Bei Sternschnuppen steht immer dabei, ob der Mond stört. Ein Termin bekommt erst Wetter, wenn er in den nächsten sechs Nächten liegt. Bei der Sonnenfinsternis steht groß: nie ohne Schutzbrille.

## Urteil

**Freier Himmel** = (1 − tief) × (1 − mittel) × (1 − 0,55 × hoch). Hohe Schleierwolken lassen einen Teil der Sterne durch. 0,55 ist eine Annahme, siehe „Erst die Wolken prüfen“.

**Karte und Ort rechnen mit denselben Werten**: den Wolkenschichten des Punkt-Cubes in seinen echten Zeitstufen. Die Stundenwerte der nächsten Station (MOSMIX), mit denen die normale Ortsvorhersage Lücken füllt, bleiben beim Urteil außen vor. Sonst würden Karte und Ort sich widersprechen: An sechs geprüften Orten lagen beide im Mittel 0,04 bis 0,19 auseinander, in einzelnen Stunden über 0,6.

**Dunkle Zeit** = Sonne tiefer als 12° unter dem Horizont. Im Norden kommt das um die Sommersonnenwende nicht vor. Dann gilt die Stunde vor und nach dem tiefsten Sonnenstand, mit dem Satz „Heute wird es nicht ganz dunkel“.

- **klar**: freier Himmel ab 0,55, mindestens eine Stunde am Stück. Der Satz nennt höchstens zwei Zeiträume: „Klar von 21 bis 23 und von 3 bis 5 Uhr.“
- **nur Lücken**: höchstens 0,3 bis 0,55. **Dicht**: darunter.
- **Drei Sterne** als Bewertung: 3 bei mindestens 3 klaren Stunden und einer Grenzgröße ab 5,6. 2 bei mindestens 1,5 Stunden und ab 4,6. Sonst 1, bei dichten Wolken 0. Die Grenzgröße gilt mit Mond und Dämmerung, als Mittel über die klaren Zeiträume dieser Nacht. „Dunkler in deiner Nähe“ vergleicht dagegen ohne Mond und Wolken. Immer mit Worten daneben, nie nur als Zeichen.
- **Fehlende Werte**: nie als klar werten. Der Satz heißt dann „Für diese Nacht fehlt die Vorhersage“.

Wie genau es ist, folgt den Stufen der Vorhersage: bis 48 Stunden stündlich, bis 120 Stunden alle 3 Stunden, danach alle 6 Stunden. Nächte, die in die 6-Stunden-Stufe reichen, tragen das Wort „grob“ und nennen keine Uhrzeiten, sondern „am Abend“, „um Mitternacht“, „gegen Morgen“.

Die Wolkenschichten tragen keine eigene Angabe zur Unsicherheit. Deshalb steht bei jeder Nacht, wie oft die Aussage bei diesem Abstand bisher gestimmt hat, zum Beispiel: „So weit voraus stimmt das in etwa 7 von 10 Nächten.“ Die Zahl kommt aus dem Wolkenvergleich unten.

## Dunkelheit und Sternzahl

Himmelshelligkeit im Zenit, ohne Mond, in einer klaren Nacht (mag/arcsec²):

`sb = 22 − 2,5 · log10(1 + 0,2 + 0,014 · S)` mit `S = Σ L · (d² + 1)^(−1,25)`

über alle Satellitenpunkte bis 150 km. L ist die Strahlung in nW/cm²/sr je Punkt von 15 Bogensekunden, d die Entfernung in km.

- Geeicht an 35 veröffentlichten Messpunkten: 23 Stationen in Oberösterreich (Posch, Binder, Puschnig 2018, arXiv 1803.09811) und 12 Punkte von Berlin-Mitte bis 58 km aufs Land (Jechow, Hölker 2020, Remote Sensing 12:3412). Fehler mit Auslassen einzelner Punkte: im Mittel 0,16, bei 97 % höchstens 0,5.
- 432 Messorte von Laien (Globe at Night) sind auf dem Land im Mittel 0,5 heller. Die Werte gelten also für eine gute Nacht. Das steht in der Herkunft.
- Für die Schweiz gibt es noch keinen geeichten Vergleich.
- **Mondlicht** nach Krisciunas und Schaefer (1991), im Zenit, Extinktion 0,25. Der klickbare Entwurf nutzt eine einfache Annahme, die nahe Vollmond bis zu 0,9 danebenliegt. Sie wird nicht übernommen.
- **Dämmerung**: Die Annahme im klickbaren Entwurf ist ungeprüft. Vor dem Bau gegen veröffentlichte Werte ersetzen.
- **Grenzgröße**: `7,93 − 5 · log10(10^(4,316 − sb/5) + 1)`. **Sternzahl**: Sterne bis zu dieser Größe im Yale-Katalog (Bright Star Catalogue), mal 0,36 (halber Himmel, Verlust am Horizont). Angezeigt als „rund“, mal freiem Himmel.

Nicht berücksichtigt und in der Herkunft genannt: Schnee, Dunst, Lampen direkt daneben, Berge, Meereshöhe.

## Daten

| Was | Quelle | Weg |
|---|---|---|
| Wetter am Ort | buscosun Fusion: Wolken `clcl`, `clcm`, `clch`, dazu Temperatur, Taupunkt, Wind. Die Wolkenschichten sind gemittelte Modellwerte, von Fusion nicht nachkorrigiert | neuer Eintrag `stars` in `FUSION_PARTS`. Kein Ersatz aus einem anderen Modell: `getFusionForecast` fällt bei Fehlern immer zurück, deshalb der Weg von `src/sea/seaTripData.ts`. `hours` angeben (Vorgabe sonst 24 oder 60), Werte aus `fc.cube.v2` lesen |
| Wetter auf der Karte | derselbe Punkt-Cube | neue Nachtdatei, siehe unten |
| Stadtlicht | NASA Black Marble VNP46A4, Jahresbild | einmal im Jahr gerechnet, feste Datei in der App |
| Sterne, Linien | d3-celestial, Olaf Frohn (BSD) | feste Datei, nachgeladen |
| Sonne, Mond, Planeten | selbst gerechnet | im Browser |
| Orte, Landkreise | GeoNames (CC BY 4.0), `public/fire/places-dach.json` | vorhanden |

Alles liegt wie bisher bei Cloudflare. Keine neue Datenbank, kein neuer Dienst.

**Nachtdatei**: Raster 0,1° über DE, AT und CH, je Nacht eine Datei mit den drei Wolkenschichten in den echten Zeitstufen. Ziel: höchstens 100 KB je Nacht, geladen wird nur die gewählte. Geschrieben unter einem eigenen Pfad `sky/v1/` mit Zeiger, im Takt des Punkt-Cubes. Vorlage für Ablauf, Auslöser, Zeiger und Aufräumen ist `scripts/road/road-forecast.mjs` mit `workflow-road-fc.yml`. Die Wolkenschichten werden direkt aus dem Cube gelesen (`decodeCubeChunk`, `cubeSeriesFrom`), eine Fusionsrechnung je Zelle ist nicht nötig. Überwacht wie die anderen Läufe (`health-watch.yml`).

**Stadtlicht-Datei**: Helligkeit im Raster von 1/60° (rund 1,8 × 1,2 km), ein Byte je Zelle. Die Daten kommen direkt von der NASA. Dafür braucht es ein kostenloses NASA-Konto (Earthdata), das Jan anlegt. Nutzungsbedingungen vor dem Bau auf der NASA-Seite selbst nachlesen, bisher nur aus zweiter Hand bestätigt. Der Falchi-Weltatlas scheidet aus (nicht für kommerzielle Nutzung).

**Kreisnamen**: In der Ortsliste stehen Schweizer Bezirke auf Englisch und Spree-Neiße auf Sorbisch. Korrigiert wird das im Erzeuger `scripts/build-places-dach.mjs`. Damit stimmen sie auch im Brandradar, das sie heute falsch anzeigt. Nur die Namen ändern, nicht neu laden: Ein neuer Abruf würde auch Orte ändern, und die Datei speist weitere Teile (`build-cell-places.mjs`, `road/build-corridors.mjs`, `seo/places.mjs`). Der Schlüssel für Kreise braucht zusätzlich das Land. Bezirke mit gleichem Namen in zwei Ländern (Baden) bleiben getrennt. Neuenburg hat seit 2018 keine Bezirke mehr und erscheint als Kanton.

## Fehlerfälle

- Nachtdatei fehlt oder der Lauf ist älter als 12 Stunden: Die Karte zeigt nur Stadtlicht, mit Hinweis. Orte gehen weiter.
- Keine Vorhersage am Ort: Himmel, Objekte, Stadtlicht und Termine bleiben, Wolken und Urteil stehen auf „fehlt“.
- Ortssuche nicht erreichbar: Suche in der Ortsliste (ab 1.500 Einwohnern).
- Punkt außerhalb von DE, AT und CH: klare Meldung.
- Langsames Gerät: Die Karte muss ohne Ruckeln ziehbar bleiben, notfalls mit weniger gezeichneten Sternen.

## Prüfung der Daten

Eigene Prüfung `verify:sky`, mit abgelegten Vergleichswerten, ohne Netz:

- Sonne, Mond und Planeten gegen NASA JPL Horizons: höchstens 0,1°. Mondphase höchstens 1 Prozentpunkt.
- Sonnenfinsternis 2. August 2027 gegen timeanddate.com für München und Berlin: höchstens 2 Minuten, 1 Prozentpunkt.
- Sterne heller als 4,5 gegen den Yale-Katalog: höchstens 0,05°. Die Helligkeit von Doppelsternen darf abweichen.
- Dunkelheit an den 35 Messpunkten: im Mittel höchstens 0,2, keiner über 0,7.
- Mondlicht gegen Tabellenwerte der Formel, Dämmerung gegen die gewählte Quelle.
- Kreisnamen: keine fremdsprachigen, keiner über zwei Länder.
- Karte gegen Ort: derselbe freie Himmel auf höchstens 0,1 genau, an mindestens 50 Orten, zu denselben Zeitstufen.
- Zeitumstellung, Sommernacht im Norden, fehlende Werte, grobe Nächte.

## Erst die Wolken prüfen

Der wichtigste offene Punkt ist die Wolkenvorhersage selbst. Ob „klar“ auch klar heißt, ist bisher nicht gemessen. Das wird der **erste Bauschritt**, vor jeder Oberfläche. [Vorschlag]

- **Grundlage**: das Punktarchiv `buscosun-archiv`. Es enthält seit dem 14.09.2026 täglich die Vorhersage aus dem Cube und die Messwerte, rund 110 Nächte. Die gemessene Gesamtbedeckung der DWD-Messwerte ist als `n` dabei (`scripts/punktarchiv/lib/truth.mjs`), für Österreich und die Schweiz ist die Abdeckung noch zu klären.
- **Gezählt wird** jede Stunde in der dunklen Zeit, an Stationen mit Wolkenmessung, getrennt nach 1 bis 6 Nächten Abstand. Vorhergesagt klar: freier Himmel ab 0,55. Gemessen klar: höchstens 3 von 8 Achteln.
- **Zwei Zahlen**: wie oft „klar“ stimmt, und wie viele klare Stunden die Vorhersage verpasst.
- **Mitgeprüft**: der Wert 0,55 für Schleierwolken und ob die Stationsvorhersage (MOSMIX) deutlich besser trifft als der Cube. Wenn ja, bekommt Jan das als Entscheidung vorgelegt.
- **Grenze**: Stimmt „klar“ für die nächste Nacht in weniger als 8 von 10 Stunden, geht die Seite nicht für alle an. Nächte, in denen es in weniger als 6 von 10 Stunden stimmt, werden gar nicht gezeigt. [Vorschlag]
- **Lücke**: Das Archiv deckt Herbst und Winter ab. Der Sommer wird nachgemessen, sobald es ihn gibt.

## Vorgaben

- Aussehen wie der klickbare Entwurf und die Autobahnseite: ruhig, League Spartan, Sand und Tinte, dunkle Karte. Keine Emojis. Einfache Sätze, Fachwörter nur mit Erklärung.
- Tippflächen mindestens 44 px, alles ohne Ziehen bedienbar, auch mit Tastatur.
- Eigener, nachgeladener Programmteil. Die Startseite wird nicht langsamer. Budgetgrenze darf mit Notiz steigen, nie `--update`.

## Fertig ist es, wenn

- `verify:sky`, `npm run typecheck`, `build`, `budget` und die Routenprüfung laufen durch.
- Alle Ansichten bei 390×844 und 1440×900 angesehen, dazu auf einem echten Telefon, einmal draußen im Dunkeln mit Rotlicht.
- Die Nachtdatei läuft sieben Tage ohne Ausfall.
- Der Wolkenvergleich liegt vor, die Grenze ist eingehalten und Jan hat freigegeben.

## Was Jan tun muss

1. Dieses Konzept freigeben.
2. Ein kostenloses NASA-Konto (Earthdata) anlegen, bevor das Stadtlicht gebaut wird.
3. Dem neuen Lauf im Daten-Repo `buscosun-data` zustimmen, wenn er fertig zum Einschalten ist.

## Später

Polarlicht, Raumstation ISS, Kometen, echter Berghorizont, Schnee, ein geeichter Vergleich für die Schweiz, Erinnerung an einen Termin.

## Offen für die Umsetzung

Aufteilung der Dateien, Dateiformat der Nachtdatei, Zeichentechnik der Karte und des Himmels, Quelle für die Dämmerung, Schlüsselnamen im Speicher, genaue Texte in diesem Ton, Reihenfolge der Bauschritte nach dem Wolkenvergleich.
