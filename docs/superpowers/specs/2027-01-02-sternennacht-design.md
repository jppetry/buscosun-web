# Sternennacht: Entwurf

Stand 02.01.2027. Freigegeben von Jan am 02.01.2027, am selben Tag nach der Wolkenprüfung umgestellt: Chance in drei Stufen statt „klar“, fünf statt sechs Nächte. [Jan] Klickbarer Entwurf: https://claude.ai/artifact/2xunZQHAtKfYz2kNVCufx6 (privat, Wegwerf-Muster: Aussehen und Bedienung gelten, der Code nicht). Bei Widersprüchen gilt dieses Dokument.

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
| **A** | Ein Lauf in der Daten-Pipeline schreibt aus dem Punkt-Cube eine kleine Nachtdatei für die Karte. Der einzelne Ort kommt direkt aus Fusion | schnell am Telefon, fünf Nächte, Karte und Ort haben dieselbe Quelle | ein zusätzlicher Lauf, der überwacht werden muss |
| B | Der Browser fragt viele Orte einzeln ab, wie im klickbaren Entwurf | kein neuer Lauf | langsam, zwischen den Orten nur geschätzt |
| C | Karte nur für heute, aus der vorhandenen Wolkenkarte | kaum Aufwand | keine Planung fürs Wochenende |

Empfohlen: **A**. [Vorschlag]

## Aufbau

Eigene Kachel auf der Startseite im Bereich „Planen“, eigene Seite, Topbar am Rechner, Bottombar am Telefon. [Jan, Bereich Vorschlag] Rahmen, Maße und Farben nach `src/road/ab/AbShell.tsx`, `ab.css`, `abTabs.css`. Adresse `/sternennacht`. [Vorschlag]

Hinter dem Schalter `?sn=1` nach dem Muster von `src/event/evFlag.ts` (`SN_LIVE`, anfangs aus). Betroffen sind Kachel samt Zähler und Suchpalette (`src/SearchPage.tsx`), Leiste (`src/nav/featureRail.tsx`), Route (`src/router/routes.ts`, noindex bis zur Freigabe), die Sperre in `scripts/generate-seo.mjs` und nach dem Einschalten `npm run edge:share`.

### Karte

- Nachtleiste: heute und die nächsten vier Nächte, zusammen fünf. [Jan] Der klickbare Entwurf zeigt sieben, ab der sechsten Nacht trägt die Aussage aber nicht mehr (`audit/sternennacht-wolken.md`). Zeitleiste von Sonnenuntergang bis Sonnenaufgang mit Abspielen. Alle Zeiten in Ortszeit, auch über die Zeitumstellung.
- Drei Ansichten: **Sterne** (Chance, Stadtlicht und Mond zusammen), **Klarer Himmel** (nur die Chance), **Stadtlicht**.
- Auf der Karte: 8 Großstädte und 7 Sternenparks wie im klickbaren Entwurf. Antippen geht überall, auch zwischen den Orten.
- Seitenleiste am Rechner, Blatt am Telefon: Ort mit Urteil, Suche, „Am Himmel“, „Orte“ (bekannte Orte, Landkreise), „Termine“.
- Suche: die vorhandene Ortssuche (`suggestDACH` in `src/geocode.ts`), damit auch kleinste Dörfer gefunden werden. Dazu Landkreise aus der Ortsliste.
- Landkreis: Wetter und Helligkeit stehen für den mittleren Ort, der dunkelste Ort wird genannt. Die Liste zeigt die 25 besten in der gewählten Nacht.

### Dossier eines Ortes

Von oben nach unten: Himmelsansicht, Urteil in einem Satz, Kennzahlen (Chance auf klaren Himmel, Sterne bei klarem Himmel, Wolken in drei Höhen, Mond, Stadtlicht, Kälte und Wind, Tau auf der Linse), die fünf Nächte, was zu sehen ist, „Dunkler in deiner Nähe“ (Umkreis 10, 20 und 50 km), Herkunft der Angaben.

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

Die nächsten 12 Monate: Sternschnuppen (Quadrantiden, Lyriden, Perseiden, Geminiden), Oppositionen, Sonnen- und Mondfinsternisse, die hier zu sehen sind. Oppositionen und Finsternisse werden gerechnet, die Maxima der Sternschnuppen stehen in einer Tabelle je Jahr aus dem Kalender der International Meteor Organization. Bei Finsternissen gelten Beginn, Ende und Bedeckung für den gewählten Ort. Bei Sternschnuppen steht immer dabei, ob der Mond stört. Ein Termin bekommt erst Wetter, wenn er in den fünf Nächten liegt. Bei der Sonnenfinsternis steht groß: nie ohne Schutzbrille.

## Urteil

**Chance auf klaren Himmel** = Wahrscheinlichkeit, dass höchstens 3 von 8 Achteln des Himmels bedeckt sind, in Prozent. Ein einfaches statistisches Verfahren (logistische Regression) macht sie aus Wolken in drei Höhen, Gesamtbedeckung, freiem Himmel nach der Regel (1 − tief) × (1 − mittel) × (1 − 0,55 × hoch), Abstand von Temperatur und Taupunkt, Wind und Feuchte in 850 und 700 hPa. Geeicht an 105 Archivtagen, je Abstand eigene Zahlen, dazwischen gleitend. Die Seite sagt nie „klar“, sondern eine von drei Stufen. [Jan]

| Stufe | Chance | tatsächlich klar, heute bis vierte Folgenacht |
|---|---|---|
| **Gute Chance** | ab 70 % | 69 bis 81 von 100 Stunden |
| **Offen** | 30 bis 70 % | 45 bis 48 von 100 Stunden |
| **Eher bedeckt** | unter 30 % | 7 bis 11 von 100 Stunden |

**Karte und Ort rechnen mit denselben Werten**: den Werten des Punkt-Cubes in seinen echten Zeitstufen und derselben Chance. Die Stundenwerte der nächsten Station (MOSMIX), mit denen die normale Ortsvorhersage Lücken füllt, bleiben beim Urteil außen vor. Sonst würden Karte und Ort sich widersprechen: An sechs geprüften Orten lagen beide im Mittel 0,04 bis 0,19 auseinander, in einzelnen Stunden über 0,6.

**Dunkle Zeit** = Sonne tiefer als 12° unter dem Horizont. Im Norden kommt das um die Sommersonnenwende nicht vor. Dann gilt die Stunde vor und nach dem tiefsten Sonnenstand, mit dem Satz „Heute wird es nicht ganz dunkel“.

- **Satz zur Nacht**: Bei mindestens einer Stunde am Stück mit guter Chance nennt er höchstens zwei Zeiträume: „Gute Chance von 21 bis 23 und von 3 bis 5 Uhr.“ Sonst: „Offen, am ehesten gegen 3 Uhr.“ oder „Eher bedeckt.“
- **Drei Sterne** als Bewertung: 3 bei mindestens 3 Stunden mit guter Chance und einer Grenzgröße ab 5,6. 2 bei mindestens 1,5 Stunden und ab 4,6. Sonst 1, bei „eher bedeckt“ 0. Die Grenzgröße gilt mit Mond und Dämmerung, als Mittel über die Stunden mit guter Chance dieser Nacht. „Dunkler in deiner Nähe“ vergleicht dagegen ohne Mond und Wolken. Immer mit Worten daneben, nie nur als Zeichen.
- **Fehlende Werte**: nie als Chance werten. Der Satz heißt dann „Für diese Nacht fehlt die Vorhersage“.

Wie genau die Uhrzeit ist, folgt den Stufen der Vorhersage: bis 48 Stunden stündlich, danach alle 3 Stunden. Zeiten aus der 3-Stunden-Stufe stehen mit „etwa“.

Bei jeder Nacht steht, wie oft die Stufe bei diesem Abstand bisher gestimmt hat, zum Beispiel: „So weit voraus war es dann in etwa 76 von 100 Stunden klar.“ Die Zahl kommt aus der Wolkenprüfung.

## Dunkelheit und Sternzahl

Himmelshelligkeit im Zenit, ohne Mond, in einer klaren Nacht (mag/arcsec²):

`sb = 22 − 2,5 · log10(1 + 0,2 + 0,014 · S)` mit `S = Σ L · (d² + 1)^(−1,25)`

über alle Satellitenpunkte bis 150 km. L ist die Strahlung in nW/cm²/sr je Punkt von 15 Bogensekunden, d die Entfernung in km.

- Geeicht an 35 veröffentlichten Messpunkten: 23 Stationen in Oberösterreich (Posch, Binder, Puschnig 2018, arXiv 1803.09811) und 12 Punkte von Berlin-Mitte bis 58 km aufs Land (Jechow, Hölker 2020, Remote Sensing 12:3412). Fehler mit Auslassen einzelner Punkte: im Mittel 0,16, bei 97 % höchstens 0,5.
- 432 Messorte von Laien (Globe at Night) sind auf dem Land im Mittel 0,5 heller. Die Werte gelten also für eine gute Nacht. Das steht in der Herkunft.
- Für die Schweiz gibt es noch keinen geeichten Vergleich.
- **Mondlicht** nach Krisciunas und Schaefer (1991), im Zenit, Extinktion 0,25. Der klickbare Entwurf nutzt eine einfache Annahme, die nahe Vollmond bis zu 0,9 danebenliegt. Sie wird nicht übernommen.
- **Dämmerung**: Die Annahme im klickbaren Entwurf ist ungeprüft. Vor dem Bau gegen veröffentlichte Werte ersetzen.
- **Grenzgröße**: `7,93 − 5 · log10(10^(4,316 − sb/5) + 1)`. **Sternzahl**: Sterne bis zu dieser Größe im Yale-Katalog (Bright Star Catalogue), mal 0,36 (halber Himmel, Verlust am Horizont). Angezeigt als „rund“, für klaren Himmel. Die Chance steht daneben und wird nicht hineingerechnet.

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

**Nachtdatei**: Raster 0,1° über DE, AT und CH, je Nacht eine Datei mit der Chance (ein Byte je Zelle und Zeitstufe) in den echten Zeitstufen. Ziel: höchstens 100 KB je Nacht, geladen wird nur die gewählte. Geschrieben unter einem eigenen Pfad `sky/v1/` mit Zeiger, im Takt des Punkt-Cubes. Der Lauf gehört in `buscosun-pipeline` nach dem Muster von `citytemp.yml` (Vorlagen `scripts/stars/workflow-sky.yml` und `product-sky.json`). Die Eingangswerte werden direkt aus dem Cube gelesen (`decodeCubeChunk`, `cubeSeriesFrom`), eine Fusionsrechnung je Zelle ist nicht nötig. Überwacht wie die anderen Läufe (`health-watch.yml`).

**Stadtlicht-Datei**: Helligkeit im Raster von 1/60° (rund 1,8 × 1,2 km), ein Byte je Zelle. Die Daten kommen direkt von der NASA. Dafür braucht es ein kostenloses NASA-Konto (Earthdata), das Jan anlegt. Nutzungsbedingungen vor dem Bau auf der NASA-Seite selbst nachlesen, bisher nur aus zweiter Hand bestätigt. Der Falchi-Weltatlas scheidet aus (nicht für kommerzielle Nutzung).

**Kreisnamen**: In der Ortsliste stehen Schweizer Bezirke auf Englisch und Spree-Neiße auf Sorbisch. Korrigiert wird das im Erzeuger `scripts/build-places-dach.mjs`. Damit stimmen sie auch im Brandradar, das sie heute falsch anzeigt. Nur die Namen ändern, nicht neu laden: Ein neuer Abruf würde auch Orte ändern, und die Datei speist weitere Teile (`build-cell-places.mjs`, `road/build-corridors.mjs`, `seo/places.mjs`). Der Schlüssel für Kreise braucht zusätzlich das Land. Bezirke mit gleichem Namen in zwei Ländern (Baden) bleiben getrennt. Neuenburg hat seit 2018 keine Bezirke mehr und erscheint als Kanton.

## Fehlerfälle

- Nachtdatei fehlt oder der Lauf ist älter als 12 Stunden: Die Karte zeigt nur Stadtlicht, mit Hinweis. Orte gehen weiter.
- Keine Vorhersage am Ort: Himmel, Objekte, Stadtlicht und Termine bleiben, Wolken und Urteil stehen auf „fehlt“.
- Ortssuche nicht erreichbar: Suche in der Ortsliste (ab 1.500 Einwohnern).
- Punkt außerhalb von DE, AT und CH: klare Meldung.
- Langsames Gerät: Die Karte muss ohne Ruckeln ziehbar bleiben, notfalls mit weniger gezeichneten Sternen.

## Prüfung der Daten

Eigene Prüfung `verify:stars`, mit abgelegten Vergleichswerten, ohne Netz:

- Sonne, Mond und Planeten gegen NASA JPL Horizons: höchstens 0,1°. Mondphase höchstens 1 Prozentpunkt.
- Sonnenfinsternis 2. August 2027 gegen timeanddate.com für München und Berlin: höchstens 2 Minuten, 1 Prozentpunkt.
- Sterne heller als 4,5 gegen den Yale-Katalog: höchstens 0,05°. Die Helligkeit von Doppelsternen darf abweichen.
- Dunkelheit an den 35 Messpunkten: im Mittel höchstens 0,2, keiner über 0,7.
- Mondlicht gegen Tabellenwerte der Formel, Dämmerung gegen die gewählte Quelle.
- Kreisnamen: keine fremdsprachigen, keiner über zwei Länder.
- Karte gegen Ort: dieselbe Chance auf höchstens 5 Prozentpunkte genau, an mindestens 50 Orten, zu denselben Zeitstufen.
- Zeitumstellung, Sommernacht im Norden, fehlende Werte.

## Wolkenprüfung

Erledigt am 02.01.2027, Bericht `audit/sternennacht-wolken.md`. „Klar“ nach der ersten Regel stimmte für die nächste Nacht nur in 60,5 % der Stunden, die Grenze von 80 % war verfehlt. Jan hat sie deshalb durch die Chance in drei Stufen ersetzt. [Jan] Neue Bedingungen vor dem Freischalten [Vorschlag]:

- Die Stufen werden an mindestens 21 neuen Archivtagen nachgeprüft, die nicht in die Eichung eingegangen sind: „Gute Chance“ trifft für heute und die nächsten drei Nächte in mindestens 65 % der Stunden zu, „Eher bedeckt“ ist höchstens in 15 % klar.
- Frühjahr und Sommer werden nachgemessen, sobald es sie gibt. Bis dahin steht in der Herkunft, dass die Zahlen aus Herbst und Winter stammen und fast nur aus Deutschland.

## Vorgaben

- Aussehen wie der klickbare Entwurf und die Autobahnseite: ruhig, League Spartan, Sand und Tinte, dunkle Karte. Keine Emojis. Einfache Sätze, Fachwörter nur mit Erklärung.
- Tippflächen mindestens 44 px, alles ohne Ziehen bedienbar, auch mit Tastatur.
- Eigener, nachgeladener Programmteil. Die Startseite wird nicht langsamer. Budgetgrenze darf mit Notiz steigen, nie `--update`.

## Fertig ist es, wenn

- `verify:stars`, `npm run typecheck`, `build`, `budget` und die Routenprüfung laufen durch.
- Alle Ansichten bei 390×844 und 1440×900 angesehen, dazu auf einem echten Telefon, einmal draußen im Dunkeln mit Rotlicht.
- Die Nachtdatei läuft sieben Tage ohne Ausfall.
- Die Nachprüfung an neuen Tagen ist bestanden und Jan hat freigegeben.

## Was Jan tun muss

1. Dieses Konzept freigeben. Erledigt.
2. Ein kostenloses NASA-Konto (Earthdata) anlegen, bevor das Stadtlicht gebaut wird.
3. Dem neuen Lauf in `buscosun-pipeline` zustimmen (das alte Daten-Repo `buscosun-data` ist seit R2 abgelöst), wenn er fertig zum Einschalten ist.

## Später

Polarlicht, Raumstation ISS, Kometen, echter Berghorizont, Schnee, ein geeichter Vergleich für die Schweiz, Erinnerung an einen Termin.

## Offen für die Umsetzung

Aufteilung der Dateien, Dateiformat der Nachtdatei, Zeichentechnik der Karte und des Himmels, Quelle für die Dämmerung, Schlüsselnamen im Speicher, genaue Texte in diesem Ton, Reihenfolge der Bauschritte nach dem Wolkenvergleich.
