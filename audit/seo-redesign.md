# Statische Suchseiten neu (`scripts/seo/`)

Stand 02.01.2027. Auftrag Jan: „Kannst du diese alle nochmal bearbeiten und in frischerem neuen Design und noch besser für SEO optimiert darstellen?“, Freigabe nach dem Entwurf: „Ja mach das“.

## 1. Was sich geändert hat

| Seiten | vorher | jetzt |
|---|---|---|
| 698 Orte `/wetter/<ort>/` | Text und Tabellen | eigenes Geländebild, Temperatur jetzt und für 48 Stunden, Klima, Sonnenzeiten und Höhenlage als Zeichnung (Tabellen aufklappbar), Nachbarorte |
| 40 Länder und Regionen, `/wetter/` | Linklisten | Geländekarte mit allen Orten und der Temperatur jetzt oder im Jahresmittel, sortierbare Liste |
| Wissen, Methodik, Wetterlage, Glossar, Funktionen, Zielgruppen, Recht | je eigener Aufbau | gemeinsame Leseseite mit Inhaltsverzeichnis; sechs Zeichnungen (Föhn, Inversion, Nebel, Schneefallgrenze, Thermik, Talwind); Werkzeugseiten mit Bildschirmfoto |
| Waldbrandgefahr je Region, Gletscher-Atlas | alte Hülle | gleiche Hülle |
| 404 | schlicht | Ortssuche und Wege zurück |

Auf jeder Seite: Menü, Ortssuche (738 Ziele), Fußzeile. Titel und Beschreibungen neu (Titel höchstens 62 Zeichen und einmalig, Beschreibung 70 bis 160). Jede Ortsseite wird von mindestens vier anderen verlinkt. Adressen, strukturierte Daten, Canonicals und Sitemaps sind geblieben; `lastmod` ist weiter das Git-Datum der Quelldateien.

Ehrlich bleiben: Ist die Temperaturdatei nicht erreichbar oder älter als drei Stunden, steht das da; es erscheint kein alter Wert als „jetzt“. Die Werte kommen per Skript, im HTML stehen Klima, Lage und Sonnenzeiten.

## 2. Dateien

- `ui.mjs` Hülle, Ortssuche, Bausteine, `placeGrammar()` („auf Juist“, „auf der Zugspitze“) · `assets/seo.css`, `assets/seo.js` (ein Skript, höchstens 16 000 Bytes) → `dist/seo-assets/<name>-<hash>` mit Jahres-Cache (`netlify.toml`)
- `placePage.mjs` Ortsseite · `geoUi.mjs` Karten und Zeichnungen · `regionPages.mjs` Länder und Regionen
- `snippets.mjs` Titel und Beschreibungen · `scenes.mjs` Zeichnungen · `content.mjs`, `audiences.mjs`, `glossary.mjs`, `legal.mjs`, `fireRegionPages.mjs`, `glacierPages.mjs` Inhalte auf der neuen Hülle
- `relief/` rechnet die Bilder; `data/relief-maps.json` enthält Kartenausschnitte und die Ortsliste, zu der die Bilder gehören

## 3. Bilder und Temperaturen auf Cloudflare

- `seo/v1/ort/<slug>.webp`, `-m.webp` (Telefon), `.jpg` (Linkvorschau) · `seo/v1/karte/<schlüssel>.webp` · `seo/v1/app/<werkzeug>-<datum>.webp`: 2 145 Dateien, 235 MB, Produkt `seo` in `buscosun-pipeline`, Sicherung unter `_backup/`. Höhen: Terrain Tiles, Landbedeckung: ESA WorldCover (beide unter `/lizenzen/` genannt).
- `citytemp/v1/places/<land>-<region>.json` und `now.json`: Temperatur für alle 698 Orte, stündlich im vorhandenen Lauf.

**Neue Orte:** zuerst Bilder, dann Seite. `export-points.mjs <ordner>`, dann `places.py` und `maps.py` (Aufrufe im Kopf von `export-points.mjs`), dann hochladen wie in der README von `buscosun-pipeline`, Abschnitt „Static files“. `verify-seo` wird rot, solange Ortsliste und Bilder nicht zusammenpassen.

**Geänderte Bilder** brauchen einen neuen Namen oder einen neuen Versionsordner, weil sie ein Jahr im Cache bleiben. Neue Bildschirmfotos der Werkzeuge: 1280 × 800 als WebP unter neuem Datum hochladen, `SHOT_DATE` in `content.mjs` setzen.

## 4. Geprüft (02.01.2027)

`verify:seo` 2 606 Prüfungen, 0 Fehler (neu: gemeinsame Hülle, Titel, Beschreibungen, tote interne Links, Bilder passend zur Ortsliste, Gipfel und Inseln). Überlauf an 214 Seiten bei 390 und 768 px: keiner. Bedienung bei 390 und 1280 px: Suche, Kartenumschalter, Sortierung, Menü, Ausfall der Temperaturdatei. `verify:routing`, `verify:share`, `verify:sea-seo` und Budget grün; `src/` ist unverändert.

Der Generator darf nur einmal auf denselben Bau laufen (`dist/index.html` wird verändert). Für Wiederholungen die rohe `index.html` aus `vite build` vorher sichern.

## 5. Offen

- Ansehen auf echtem Telefon und Sitemap in der Search Console neu einreichen (`MANUELLE-SCHRITTE.md` §169).
- Ob die Seiten in der Suche besser stehen, zeigt erst die Search Console nach einigen Wochen.

Rückweg: den Commit zurücknehmen; Bilder und Temperaturdateien stören nicht.
