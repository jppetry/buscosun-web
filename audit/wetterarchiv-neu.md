# Wetterarchiv neu (WA), 01.01.2027

Auftrag Jan: „Es kann vom Aufbau so ähnlich bleiben, aber es sollte moderner, simplifizierter und einfacher bedienbar sein für
jemanden, der das neu öffnet.“ Vorlage gezeigt, Freigabe: „Ja mach das“ auf die Frage, das neue Archiv so direkt in `main`
einzubauen, mit der besseren Stationswahl und ohne Windrose.

## 1. Was die Seite jetzt ist

Drei Reiter statt zweier Modi mit zwölf Diagrammtypen:

| Reiter | Inhalt | Datei |
|---|---|---|
| Überblick | „Hamburg ist 1,8 °C wärmer geworden“, Klimastreifen zum Ablesen, Datum wählen, sechs besondere Tage, „immer am 1. Januar“, vier Fragen | `Overview.tsx` |
| Nachschlagen | Tag (mit Urteil „Etwas kühler als sonst“, Stundenverlauf ERA5), Monat als Kalender, Jahr mit acht Zahlen, zwölf Monaten und allen Tagen | `Lookup.tsx` |
| Veränderung | acht Fragen in Alltagssprache, je eine Antwort als Satz und ein Bild; alles Weitere in aufklappbaren Zeilen | `Change.tsx`, `questions.ts` |

Der Zustand (`historyState.ts`, `historyUrl.ts`) ist derselbe, alte Links öffnen die gleichen Werte. `settle()` führt Diagramme mit
neuem Platz dorthin: Kalender → Jahr, Rekorde und Datum → Überblick, Windrose → Wind. Die Windrose hatte nie Daten, denn die
Tagesdateien enthalten keine Windrichtung.

Erhalten und umgezogen: Zeitraum (jetzt als Regler unter dem Bild), Jahreszeit, einzelne Monate, Vergleichszeitraum, Auflösung, Trend,
eigene Schwelle, Ortsvergleich, Garten/Heizung/Feld (frostfreie Zeit, Gradtage, Hitzewellen, Trockenphasen), PNG, CSV, Link,
Einbetten, Drucken, Ort merken. Neu: dunkle Ansicht, Station selbst wählen, Tabelle der Werte.

## 2. Fehler im Bestand, behoben

| Fehler | Beleg | Jetzt |
|---|---|---|
| Station war die nächste, auch wenn sie nicht mehr misst oder erst seit kurzem | Verzeichnis nennt für rund die Hälfte 2022 als Ende | `rankStations`: nur Stationen, die heute messen (`LIVE_SINCE`, gemessen mit `scripts/history/probe-stations.mjs`), lange Reihe und ähnliche Höhe zählen |
| Summen aus lückenhaften Jahren | 60 h Sonne für ein Jahr mit zwei gemessenen Monaten | Jahr zählt ab 95 % der Tage, Monat ab 85 %, Summen auf volle Länge gerechnet (`archive.ts`) |
| Böen und mittlerer Wind in einer Reihe; Mittel einmal gemessen, einmal aus Höchst- und Tiefstwert | `archive.ts` | eine Methode je Station |
| Modellwerte konnten Rekord werden | `modelFilled` | zählen nicht |
| Vorhersagetage in der Jahresdatei galten als Messung | laufendes Jahr | nach heute abgeschnitten, heute selbst zählt nicht |
| Ein Netzaussetzer blieb für die Sitzung als Lücke stehen | Cache | wird wiederholt; echte Lücken von fehlender Verbindung getrennt (`no-cors`-Probe, weil 404 dort ohne CORS-Kopf kommt) |
| Ortsvergleich: Trends aus verschieden langen Reihen nebeneinander | Hamburg ab 1931 gegen kurze Reihe | nur gemeinsame Jahre, unter 25 kein Trend |
| 21 Stationen fehlten (Österreich, Vaduz) | `--extend`, Abgleich mit Meteostats Liste | aufgenommen; Davos bekommt Galtür (33 km, 1 587 m, seit 1956) statt Samedan (seit 2015) |

Nicht aufgenommen: 77 weitere Stationen, darunter Davos, Chur und Wien Innere Stadt. Ihre Dateien enthalten vor 2026 nur
Vorhersagewerte (`dwd_mosmix`). Ein neuer Lauf des Skripts mit `--write --extend` nimmt sie auf, sobald drei Jahre gemessen sind.

## 3. Geprüft

- `verify:history` 105/105 (neu: Abdeckung, Vergleichsjahre, Fragen, alte Links, Stationswahl), mit `--live "Ort:lat,lon"` gegen echte Daten.
- `verify:share` 526/526, `verify:seo`, `verify:routing`, `verify:sky` 94/94, `verify:dashboard` 80/80 ohne Fehler.
- `verify:fire-history` 111/118 und `verify:fire-detail` 484/494: die offenen Fehler betreffen Dateien des Brandradars, die hier nicht
  geändert wurden (an `src/fire` nur ein Kommentar). Drei Quelltext-Prüfungen zur Historie sind an den neuen Aufbau angepasst.
- Browser: 360, 390, 820, 1010, 1040, 1280 und 1440 px, hell und dunkel; kein Überlauf, keine Schrift unter 14 px außer den Tageszahlen
  im Kalender. Bild, CSV und Einbettcode gespeichert und angesehen.
- Budget: `totalJs` 2 458,6 KB bei Grenze 2 460, Start unverändert.

Nicht geprüft: echtes Telefon, Safari, Firefox, Ausdruck auf Papier.

## 4. Offen

- V-WA-1: Ein Serverfehler bei Meteostat ohne CORS-Kopf ist im Browser nicht von „Datei gibt es nicht“ zu unterscheiden; es gibt einen
  zweiten Versuch, danach gilt das Jahr als nicht gemessen.
- V-WA-2: `probe-stations.mjs` einmal im Jahr laufen lassen (Anfang Januar, rund 30 s), sonst altert `LIVE_SINCE`.
- V-WA-3: Alte Dateien ohne Verwendung liegen noch da: `ExploreView.tsx`, `HistoryExtras.tsx`, `HistoryPro.tsx`, `MapPicker.tsx`, `charts/`,
  `history.css`, `historyDeck.css`, `historySummary.ts`. Löschen nur mit Jans Wort.
