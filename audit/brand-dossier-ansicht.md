# Brand-Dossier: Reiter „Brand“, „Satellit“ und „Wetter“ (Phase LD)

Auftrag Jan, 31.12.2026: „Kannst du die Anzeige Brand, satelit wetter noch Verbesserung visuell?“ Vorgabe aus der Vorrunde: Charakter und Karte bleiben die Grundlage. Alle Werte und Funktionen sind geblieben, sie kommen aus denselben Modulen wie vorher. Gilt für laufende Brände (`FireDossier.tsx`) und für das Archiv (`HistoryDossierBody`).

## Was vorher störte

- Reiter am Handy in zwei Zeilen mit Nummern; auf „Wetter“ standen bei laufenden Bränden nur zugeklappte Karten.
- Viele gleich aussehende Textzeilen und Kacheln, kleine Schrift (12 bis 13 px).
- Satellitenbild: Texte lagen am Handy auf dem Bild und liefen über den Rand, die Bildarten (Echtfarbe, SWIR, verbrannt) fehlten dort. In der 30-m-Ansicht lag der Umriss gegen das Bild versetzt, weil Rahmen und Bild verschiedene Seitenverhältnisse hatten.
- Verlauf: dünne Balken, dasselbe Datum mehrfach auf der Achse, der höchste Balken manchmal ohne Zahl.

## Umbau

**Alle Reiter** (`dossier/FireLook.tsx`, `dossier/dossierLook.css`): Symbole statt Nummern, eine Zeile; Überschrift und darunter ein einfacher Satz; Einzelheiten aufklappbar statt als Textblock. Die Blöcke richten sich nach ihrer eigenen Breite (Container-Abfragen), weil das Dossier zwischen zwei Seitenleisten nur 200 px breit sein kann.

**Brand:** Karte groß direkt unter dem Namen. Vier Kacheln mit Grafik: Fläche auf einer Skala mit Vergleich in Fußballfeldern (0,714 ha), ein Punkt je Überflug, Stärkestreifen, Zeitraum im Jahr bzw. Tendenz. Einordnung mit zwei Balken (Konfidenz der Signale, Bewuchs). Verlauf mit breiteren Balken, eindeutiger Zeitachse (`timeTicks`) und größerer Tippfläche.

**Satellit:** Bild zuerst, alles Geschriebene darunter; Phasenknöpfe mit Datum und Bewölkung. Neu ist „Vergleich“: Vorher und Nachher in einem Bild mit ziehbarer Linie (`SatCompare.tsx`, eigener Chunk, lädt erst beim Antippen; auch mit Pfeiltasten bedienbar). Den Vergleich gibt es nur, wenn beide Bilder von Sentinel-2 stammen. Die Bildarten sind jetzt auch am Handy da.

**Wetter:** Feuerwetter zuerst: Tacho mit der Punktsumme und einem Satz dazu, darunter je Größe, wie stark sie treibt oder bremst. Stundenband zum Ziehen mit Temperatur, Regen, Windpfeilen und dem Zeitraum, in dem Feuer gesehen wurde. Regel, Schwellen und Punkte (`fireDrivers.ts`) sind unverändert. Im Archiv folgt die Wetterlage am Brandtag, dann das Brandprofil.

## Geänderte Prüfungen

- `verify:fire-detail`: die Zahl der am Handy offenen Karten ist 4 statt 2 (Verlauf, Einordnung, Satellitenbild, Feuerwetter). Merkmale und Brandprofil bleiben zu, das Profil wegen seines eigenen Abrufs über 31 Tage.
- Drei neue Prüfungen für die Zeitachse in `passTimeline.ts`.

## Prüfung

- `verify:fire-detail` 484/494 (vorher 481/491): dieselben 10 Altbefunde, kein neuer. Die übrigen 17 Brand-Prüfungen und `verify:fire-lists` (19/19) mit demselben Ergebnis wie vor dem Umbau.
- Typecheck, Build, SEO und Routing grün. Budget: totalJs 2448,4 → 2457,2 KB, Grenze 2452 → 2460; eagerJs und eagerCss unverändert.
- Angesehen bei 320, 390, 820 (Touch und Maus), 1024 und 1440 px, Archiv (Hürtgenwald) und laufend (Arouca): nichts läuft über den Rand, keine Seitenfehler. Regler, Bildarten, Vollbild und 30-m-Ansicht bedient.
- Nicht geprüft: echtes Telefon.

## Offen

- Blick auf echtem Handy (§163).
