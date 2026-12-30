# TN: Tourenplaner neu, Wetter der Tour als Simulation (2026-12-30)

Auftrag Jan (30.12.): Entwurf v4 („Tour als Simulation“) direkt in `main` umsetzen und alle Wetterparameter von buscosun
Fusion 16 aufnehmen. Zielgruppe: Wanderer, Jogger, Radfahrer; hochvisuell, ohne Erklärung bedienbar.

## 1. Was sich ändert

**Startseite** (`TourStart.tsx`, `TourStartMap.tsx`): vier Tätigkeiten, „Strecke öffnen“ (GPX, TCX, FIT, KML, KMZ, auch per
Hineinziehen), neun Beispielstrecken auf der Karte, „Lieber selbst zeichnen“ mit Finger oder Maus.

**Ergebnis** (`TourLive.tsx`), ohne Zwischenschritte direkt nach dem Öffnen:

1. Amtliche Warnungen zuerst und im Wortlaut.
2. Ein Satz („Trocken, sehr windig“).
3. Simulation der Tour (`tourSim.ts`, 2D-Canvas) oder Karte mit farbiger Strecke. Regen, Schnee, Wolken, Wind samt Richtung,
   Tageslicht und Steigung folgen der Vorhersage; Bäume und Hügel sind gezeichnet, das steht auf der Seite.
4. Wind, Gefühlt und Regen an der gewählten Stelle, darunter das Höhenprofil als Zeitleiste.
5. „Das Wichtigste“ (höchstens drei Punkte) und „Wann willst du los?“ (beste Startzeit je Tag für drei Tage).
6. Aufklappbar: alle 22 Wetterwerte, Packliste, Strecke. Knöpfe: 3D-Karte, Ausführliche Ansicht, Teilen, Neue Strecke.

**Funktionserhalt:** nichts gelöscht. Das bisherige Ergebnis (TE) samt Planung ist über „Ausführliche Ansicht“ erreichbar.
Schalter `TOUR_LIVE` in `tourResultFlag.ts`; je Besucher `?tourv=2` (TE) und `?tourv=1` (ältestes Ergebnis).

## 2. Wetterwerte

Alle 14 Ausgaben von buscosun Fusion (`VAR_IDS_V2`) werden gezeigt, dazu die Höhenschichten und die Größen, die der
Tourenplaner schon hatte: zusammen 22 Werte, wo vorhanden mit 10–90-%-Spanne („meist 5 bis 9“) und Verlässlichkeit.

- `src/pointForecast/sampleFusion.ts` reicht die Werte je Streckenpunkt durch. An der Fusion selbst ist nichts geändert.
- Temperatur, Taupunkt, Wind und Druck stehen auf der Höhe der Strecke; Niederschlag gehört zu seiner Stunde.
- Lücken über 6 Stunden werden nicht überbrückt. Fehlt ein Wert, steht „keine Daten“, nie 0.
- Fehlt nur die Windrichtung (die Fusion hält sie bei schwachem, unstetem Wind zurück, E-FR-5), steht „wechselnd“.
- Nicht gezeigt: `gammaEff` und `hModEff` (Rechengrößen der Höhenkorrektur, keine Wetterwerte).

## 3. Gesetzte Schwellen (`set`, nicht kalibriert)

| Größe | Stufe 1 | Stufe 2 |
|---|---|---|
| Böen zu Fuß und Joggen | 45 km/h | 65 km/h |
| Böen Rad und E-Bike | 40 km/h | 60 km/h |
| Niederschlag | 0,1 mm/h | 1 mm/h, Schnee immer |
| Gefühlt | unter −6 °C, ab 32 °C | unter −12 °C, ab 38 °C |

Startzeiten: volle Stunden von 6 bis 19 Uhr. Mehr als 10 % der Zeit in Stufe 1 heißt „Mit Abstrichen“, in Stufe 2
„Ungemütlich“, mehr als 24 Minuten Dunkelheit „Zu dunkel“. Fehlen mehr als 10 % der Niederschlagswerte, wird die Startzeit
nicht empfohlen. Föhn wird erst ab 30 km/h Böen zum Punkt, weil die Heuristik auch bei schwachem, trockenem Südwind anschlägt.

## 4. Prüfung (30.12.)

| Prüfung | Ergebnis |
|---|---|
| `verify:tour-live` (neu) | 96/96 |
| `verify:tour-result` | 68/68 |
| `verify:fusion-release` | 33/33 |
| `verify:routing` | grün |
| `verify:route-3d` | 581/589; der letzte Commit ohne diese Phase hat 580/589 mit denselben acht Fehlern |
| Typprüfung, Build | grün |
| Budget | `eagerJs` 117,9 KB unverändert; `totalJs` 2 217,1 KB, Grenze von 2 190 auf 2 220 KB angehoben (Jan 30.12.) |

Im Browser mit echten Strecken und echter Vorhersage (Chromium, nachgestellte Bildschirme 390, 1024 und 1440 Pixel): erstes
Ergebnis nach 3 bis 8 Sekunden, neue Startzeit nach rund 1 Sekunde, 60 Bilder je Sekunde, keine Skriptfehler. Geprüft sind auch
kaputte Datei, Zeichnen, Neuladen, E-Bike, Joggen, umgekehrte Richtung, Tastatur, 3D und zurück, „weniger Bewegung“ und beide
alten Ansichten.

**Nicht geprüft:** echte Telefone und Tablets, Safari, eine Strecke mit einer gerade gültigen amtlichen Warnung.

## 5. Offen

- **V-TN-1:** „Hin und zurück“ aus dem Entwurf ist nicht gebaut; die Datei bestimmt den Weg. „Umgekehrt“ gibt es.
- **V-TN-2:** Amtliche Warnungen gibt es nur für Deutschland; für Österreich und die Schweiz verweist die Seite auf GeoSphere
  Austria und MeteoSchweiz.
- **V-TN-3:** Die Schwellen aus §3 sind gesetzt.
