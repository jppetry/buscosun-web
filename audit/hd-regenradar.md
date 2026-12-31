# HD-Regenradar für Regen, Schnee und Hagel (31.12.2026)

> Jan 31.12.: „Ich möchte, dass wir ein HD-Regenradar für Niederschlag, Hagel und Schnee machen. Der Anwender soll das leicht anwendbar sein, es soll innovativ sein, simplifiziert“, nach der Vorlage: **„Super setze das so um“** (Einbau in `main` samt Kartendarstellung und 5-Minuten-Radarjob).

## 1. Diagnose

`/regenradar` öffnete die Detailansicht: Ebenen-Schalter, Kennzahlen, Diagramme und Statuszeilen gleichzeitig, je Land eigene Radarbilder mit eigener Zeitachse. Ob Regen, Schnee oder Hagel fällt, stand nicht im Bild. Die Klassen von HymecNG galten als nicht belegt (`hagel.md`, F-13/V-153).

## 2. Aufbau

| Teil | Inhalt | Datei |
| --- | --- | --- |
| Vertrag | ein Bild für DE, AT und CH: Gitter Mercator 900 × 1154 (Zelle ≈ 850 m), Grau = Rate (Log-Skala des Radars), Alpha = Schneeanteil | `src/sources/radarDach.ts` |
| Hersteller | Kindprozess des Radar-Spiegels nach jedem 5-Minuten-Slot; Messung `a.png`, Vorhersage `f010…f120.png`, Zeiger `latest/meta.json` mit Bewegung, Schneegrenze, Hagel, Quellen | `scripts/radar-mirror/radar-dach.mjs` |
| Laden | Worker holt und entpackt, neuer Slot ohne Neuladen; Messung älter als 45 min gilt als ausgefallen | `src/nowcast/hd/hdFeed.ts`, `hdWorker.ts` |
| Rechnen | Wert je Ort und Minute, Verschiebung entlang der gemessenen Bewegung (rein, ohne DOM) | `hdStack.ts` |
| Sätze | Antwortsatz, Kacheln, Uhrzeile (rein) | `hdSay.ts` |
| Karte | eigene MapLibre-Karte mit der bisherigen dunklen Grundkarte, Sand außerhalb der drei Länder, WebGL2-Ebene, 250 m aus `rv-past/…/hd250`, Anfluglinie | `hdView.ts`, `hdLayer.ts` |
| Seite | Suche, Legende, Blatt mit Satz, Zeitband −2 h … +2 h, drei Kacheln, „Mehr“ | `HdRadar.tsx`, `hdRibbon.ts`, `HdMore.tsx`, `hdRadar.css` |

**Art des Niederschlags:** Deutschland gemessen (DWD HymecNG, 1 km, alle 5 min), Österreich aus INCA (`pt`), Schweiz und Liechtenstein geschätzt aus Geländehöhe und Schneegrenze. In der Vorhersage ist die Art in DE und CH ebenfalls geschätzt. Die Seite sagt das unter „Mehr“.

**Hagel:** nur, was das Radar in Deutschland gerade erkennt (Klassen 9 und 10). Keine Vorhersage, keine Warnung. AT und CH: „keine Daten“. Damit sind **F-13 und V-153 geschlossen**.

**Höhe des Ortes:** eine Kachel Terrain Tiles (Zoom 11, etwa 35 m je Bildpunkt). Das mitgelieferte Relief mittelt 1,7 km und ergab für Innsbruck 780 m statt rund 575 m; es dient nur noch dem Bild.

**250 m:** in Deutschland Standard beim Heranzoomen (**E-HDR-6 = ja**, mit der Vorlage freigegeben), unter „Mehr“ auf 1 km umstellbar.

## 3. Funktionserhalt

Die Detailansicht bleibt vollständig, lädt aber erst bei Bedarf. „Mehr“ öffnet Ereignisse, Minutenverlauf, Regensummen, Blitze, Gewitterzellen, Höhenbild und alle Kartenebenen (`?detail=ereignisse|verlauf|summen|blitze|zellen|hoehe|karte`); „HD-Regenradar“ und die Zurück-Taste führen zurück.

| Rückweg | Wirkung |
| --- | --- |
| automatisch | fehlt `dach`, ist es älter als 45 min oder gibt es kein WebGL2, erscheint die Detailansicht |
| `?rrhd=0` | Detailansicht je Aufruf |
| `?rr=legacy` | alte Radarkarte wie bisher |

Nicht unter „Mehr“: Regen-Benachrichtigungen. `NowcastAlertsPanel` war schon in der bisherigen Ansicht von nirgends erreichbar (V-HR-2).

Der Frühstart (`router/prefetch.ts`) lädt für `/regenradar` nichts mehr vorab, außer mit `detail=`, `rrhd=0` oder `rr=legacy`.

## 4. Prüfung

- `verify:hd-radar` 44/44 (Vertrag, Rechnung, Sätze, keine Warnwörter), `verify:np0-radar` 40/40, `verify:radar-nc` 39/39.
- Hersteller lokal mit echten Slots vom 31.12. 12:05 und 12:10 UTC gelaufen, Speicher nachgebildet.
- Bilder mit diesen Daten: 320, 360 und 390 px, Querformat 844 × 390, Tablet 820 × 1180 und 1024 × 768, Desktop 1440 × 900; kein waagerechtes Überlaufen. Alle Wege unter „Mehr“ und zurück, Ausfall des Produkts und der 250-m-Kacheln.
- Nicht geprüft: echtes Telefon, ein Hageltag, ein Sommergewitter.

## 5. Offen

- **V-HR-1:** Hagel für die Schweiz (MeteoSchweiz liefert April bis September) einbinden.
- **V-HR-2:** Regen-Benachrichtigungen wieder erreichbar machen oder entfernen (Jans Wort).
- **V-HR-3:** Schneeanteil in CH gegen Stationsmeldungen messen.
- **V-HR-4:** Leistung auf einem echten Mittelklasse-Telefon messen.
