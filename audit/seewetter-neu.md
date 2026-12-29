# Phase SN — Seewetter neu: Startseite, Dossier „Auf einen Blick“, Ausfahrt planen

Stand 2026-12-29. Auftrag Jan: das Seewetter in drei Teile gliedern — Startseite mit Windpartikeln und Wetter an jeder angetippten Stelle,
ein einfacheres und moderneres Dossier, eine Ausfahrt mit selbst gezeichneter Route für Angler, Segler, Kiter und Motorboote. Entwurf 3
freigegeben („Richtig gut, kannst du das so umsetzen … Arbeite direkt in Main“), Dossier in Variante A.

## 1. Diagnose (gelesen am Stand `2847d0c0`)

| Befund | Beleg |
|---|---|
| Wetter gab es nur an den 134 Spots, nicht an einer beliebigen Stelle der Karte | `SeaPage.tsx`, `SeaMapCard.tsx` |
| Das Dossier zeigte alle Angaben gleich groß in Kapiteln untereinander | `SeaReadout.tsx`, `DS_CHAPTERS` |
| Der Planer war seit 22.11. ausgeblendet (drei Arten, mehrere Schritte) | `SEA_PLANNER_LIVE`, `seewetter-ausfahrt.md` |
| Rechnung und Abruf für eine Etappe waren vorhanden und geprüft | `seaTrip.ts`, `seaTripData.ts`, `verify:sea-trip` |

## 2. Entscheidungen

- **E-SN-1 Startseite:** Karte, Partikel, Ebenen, Schalter und Spotliste bleiben. Neu: Tippen auf eine Stelle öffnet eine Wetterkachel (Wind, Böen,
  Temperatur, Regenchance, Bewölkung, auf See Seegang und Strömung, 48-Stunden-Kurve). Die Legende ist auf eine Zeile eingeklappt. Knopf „Ausfahrt planen“.
- **E-SN-2 Dossier A:** Luftbild mit einem Satz, Stundenleiste, Kacheln, die ihre Einzelheiten aufklappen; für Küste und Seen. Die bisherigen
  Bausteine (Diagramme, amtliche Texte, Messwerte, Quellen) stehen in den Kacheln.
- **E-SN-3 Ausfahrt:** eine Seite über die volle Fläche. Route zeichnen, antippen oder Vorschlag nehmen; „Wann los?“ zeigt jede Abfahrt als Säule.
  Was zuerst gesagt wird, hängt vom Fahrzeug ab (Segel: Wind zum Kurs; Motor: Seegang; Angeln: Strömung und Tide; Brett: Wind zum Ufer).
- **E-SN-4** Auf der Route zählen Wind, Böen und der gesamte Seegang. Windsee und Steilheit gibt es dort nicht je Stunde; ihre Grenzen gelten nur am Spot
  (`openLimits`). Mindestwind und Uferlage zählen auf einer Route nicht. Die Seite sagt das.
- **E-SN-5** Angeln am Ufer = Grenzen des Profils „Angeln“ ohne die Welle. Der Entwurf hatte eigene Zahlen, die niemand belegt hat.
- **E-SN-6** Seegang je Stunde nur bis 48 Stunden nach dem Lauf: dort endet die Leiste einer Route auf See. An einem Spot reicht sie bis zum Ende der Reihe.
- **E-SN-7** Der alte Planer bleibt im Code und ist mit `?planer=1` da. `SeaMapCard.tsx` wird nicht mehr benutzt, ist aber nicht gelöscht.
- **E-SN-8** Kein Eingriff in Fusion, Shader, Datenwege oder Workflows der Daten; keine neue Bibliothek. Die Karte der Ausfahrt nutzt das Esri-Luftbild,
  das die Seite schon verwendet.

Unverändert gelten: amtliche Meldungen zuerst und wörtlich, kein „sicher“, fehlende Werte heißen „keine Daten“, Seen ohne Einstufung, die Linie ist kein Kurs.

## 3. Dateien

Rechnung `seaTripPlan.ts` (rein), `seaGlance.ts` · Laden `useTripPlan.ts` · Ansicht `SeaTripPage.tsx`, `SeaTripMap.tsx`, `SeaDossier.tsx`,
`SeaGlanceParts.tsx`, `SeaWeatherCard.tsx` · Stile `seaTripPage.css`, `seaDossier.css`, `seaWeatherCard.css`, `seaNotes.css`.

## 4. Verifikation

- **Neu `verify:sea-tripplan` 31/31** (auch in CI): Wege und Zeiten, Einstufung samt Gegenproben, beste Abfahrt, Landstücke, Wortlaut.
- **17 übrige `verify:sea-*` grün**, `sea-planner` 49/50 wie vor dem Umbau (H6 war schon rot). `verify:sea-ui` nicht nutzbar: bricht seit November ab (V-TF-5),
  auch dieses Mal ohne Ergebnis nach 400 s gestoppt.
- **Fünf Prüfungen an das Layout angepasst, Zweck unverändert:** ripples (die Karte ruht auch hinter der Ausfahrt), lakes I7 (Hinweis zur fehlenden
  Richtung an mindestens drei Stellen, Fetch-Rose eigens geprüft), particles D1 (neue Eigenschaft `onTap`), wind-band E3 (ohne Mittelpunkt),
  watertemp I8 (eigene Kachel statt Kapitel).
- **Im Browser angesehen** (Entwicklungsserver, echte Daten): 1440, 820 mit Touch und 390 px; Küste, See, Punkt auf See, Punkt ohne Fusion; Route
  zeichnen, Rückfahrt, Fahrzeugwechsel. Keine Seitenfehler. Kein echtes Telefon oder Tablet.
- **Gefundene Lücke in „Wann los?“:** eine einzelne schraffierte Säule war echt (buscosun Fusion ohne Böenwert an einem Punkt um 11 Uhr). Zusätzlich
  fragt der Lader eine fehlgeschlagene Stunde jetzt bis zu dreimal ab.
- **Budget:** totalJs 2 183,9 KB; Grenze von 2 151 auf 2 184 KB angehoben (Jan 29.12.).
- **Nachtrag 29.12., Fehler auf Jans iPhone** („Importing a module script failed.“): ein vor dem Deploy geöffneter Tab fragt nach Programmteilen,
  die es unter dem alten Namen nicht mehr gibt; fehlte der Routen-Teil selbst, blieb die Seite sogar leer. Jetzt lädt `router.tsx` die Seite dann
  einmal neu (höchstens einmal je Minute, nicht offline), danach erscheint die Fehlermeldung. Geprüft mit nachgestelltem Update in WebKit, mit und
  ohne Service Worker: ein Neuladen, dann das Seewetter; bei dauerhaft fehlendem Teil keine Schleife. totalJs 2 183,7 KB, Grenze 2 190 KB (Jan 29.12.).
  Zusätzlich gemessen: Netlify schickt `immutable` auch mit einem 404 unter `/assets/`; WebKit behält diese Antwort, teils über „Neu laden“ hinaus.
  Vor dem Neuladen (automatisch und über „Neu laden“) werden nicht angekommene Skripte und Stile deshalb frisch vom Netz geholt. totalJs 2 184,1 KB.

## 5. Offen

- **V-SN-2** echtes Telefon und Tablet. **V-SN-3** `verify:sea-ui` neu schreiben (V-TF-5).
- **V-SN-4** Fenster mit Maus unter etwa 1 000 px Breite: das bisherige dreispaltige Layout lässt der Karte kaum Platz (schon vorher so).
- **V-SN-5** Nördlich von etwa 55,5° N gibt es an freien Punkten keine buscosun Fusion; die Kachel zeigt dort nur Seegang und Strömung.
