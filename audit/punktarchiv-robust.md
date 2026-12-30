# PR — Punktarchiv: Ausfall 29.12., Rettung und Zeitbudgets (30.12.2026)

## 1. Befund

- Der Slot 29.12. (Beginn 23:20 UTC) fehlt im Archiv: der Job wurde nach 60 min abgebrochen. Zu diesem Zeitpunkt war alles geholt, aber nichts geschrieben.
- Der Live-Pfad brauchte 2 797 s statt 300–816 s. Knapp waren schon der 07.12. (3 338 s) und der 08.12. (2 968 s).
- Ursache sehr wahrscheinlich GeoSphere: `timeseries/forecast` antwortete am 30.12. im Mittel erst nach 12 s (AT) bzw. 20 s (CH), einmal gar nicht; der Cube-Producer meldete am Abend des 29.12. dort eine Frist von 30 s. Für die Nacht selbst gibt es keine Messung je Quelle.
- Zweiter Fehler, vom ersten ausgelöst: die Schweizer Messwerte wurden nach Mitternacht UTC gelesen. Die Tagesdatei trägt dann den neuen Tag, alle 159 Stationen hatten 0 Stunden.
- Dritter Befund: nach dem Sammeln las `rebuildIndexes` bei jedem Lauf alle bisherigen Tage neu und entpackte sie (105 Tage; auf Jans PC rund 10 min, im Job rund 4 min) — jeden Tag etwas mehr. Diese Minuten fehlten am 29.12. ebenfalls.

## 2. Änderung am Sammler

| Teil | Vorher | Jetzt |
|---|---|---|
| Live-Pfad | ohne Gesamtgrenze | 30 min; fehlende Punkte stehen in `stats.warnings.liveBudget` und als `error` am Punkt |
| Reihenfolge im Live-Pfad | Listenfolge | erst Punkte ohne GeoSphere, AT/CH zuletzt |
| Messwerte | nach allem anderen, ein Versuch | spätestens Slot + 20 min bzw. 23:48 UTC, notfalls neben dem Live-Pfad; bis zu drei Versuche, 15 min |
| SMN-Tagesdatei | Tag des Slots | Tag des Abrufs; sonst zusätzlich Jahresdatei |
| INCA-Analyse | bis 90 s je Anfrage, ohne Summe | 8 min |
| Verzeichnis schreiben | alle Tage entpacken, alle Tagesindexe neu | nur Dateien mit unbekanntem `sha256` entpacken; unveränderte Tagesindexe bleiben (gemessen 37 s statt ≈ 10 min) |
| Job | 60 min | 90 min |

Regeln in `scripts/punktarchiv/lib/budget.mjs`, geprüft in `verify:punktarchiv` (10); das Verzeichnis in den Selbsttests der Bibliothek. Der reguläre Slot ändert sich in der Form nur um `live.budget`.

Probe mit hängender GeoSphere (6 Punkte, Budget 24 s): 2 deutsche Punkte fertig, 4 AT/CH benannt, Messwerte vollständig, Lauf endet von selbst.

## 3. Der gerettete Slot `2026-12-29/2320.json.gz`

Nachgebaut am 30.12. mit demselben Sammler (`--now=2026-12-29T23:20Z --no-live`) aus den Originaldateien der damaligen Läufe. Was nachgebaut ist und was fehlt, steht im Slot unter `rescue`.

| Teil | Stand |
|---|---|
| Cube t2 (2026122918), t3 (2026122912) | 2 069 von 2 069 Punkten |
| Cube t1 (2026122921) | 2 014 von 2 069; vier Chunks waren gelöscht; 7 weitere Punkte mit beschnittenem Block |
| MOSMIX-L / -S (2026122921) | vollständig / 43 Reihen fehlen |
| TAWES, SMN | 284 von 286 (wie am 28.12.) / 159 von 159, davon 2 ohne Werte |
| DWD-POI | 238 Stationen, erst ab etwa 10 UTC (Median 15 statt 24 Stunden) |
| INCA-Analyse | 286 von 286 |
| Live-Pfad, Radar | fehlen ganz, nicht nachholbar |

Das t1-Manifest war gelöscht. Quellen, Laufzeiten und Schritte stammen aus dem Bauprotokoll, Ebenen und Skalen aus dem nächsten Lauf (gleiche 61 Ebenen).

Gegenprobe gegen die POI-Messungen vom 30.12., 01–10 UTC, deutsche Katalogpunkte: Temperatur t1 mittlerer Fehlerbetrag 0,64 K, Bias +0,09 K (n = 1 770); MOSMIX 0,51 K. `check-slot.mjs`: 15 von 17, die zwei Fehlschläge sind die genannten Lücken (t1-Chunks, MOSMIX-S).

## 4. Offen

- **V-PR-1:** Fällt GeoSphere länger aus, fehlen AT/CH-Punkte im Live-Pfad. Der Cube-Pfad und die Messwerte sind davon nicht betroffen.
- **V-PR-2:** Wer die Basislinie „App von heute“ (Live-Pfad) auswertet, hat für den 29.12. keine Reihe; der Leser liefert dort `null`.
