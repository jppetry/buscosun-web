# Sternennacht, Stufe 2: Seite und Daten – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Die Seite `/sternennacht` mit Karte, Orts-, Objekt- und Terminseiten bauen, sichtbar nur mit `?sn=1`.

**Architecture:** Reine Module (Chance, Himmel, Dunkelheit, Nacht, Objekte, Termine) in `src/stars/`, ohne React und ohne Netz, alle in `verify:stars` geprüft. Ein Erzeuger schreibt je Nacht eine kleine Datei mit der Chance, der Ort liest dieselbe 0,1°-Zelle direkt aus dem Cube. Darüber dünne React-Ansichten und zwei Zeichenmodule (Karte, Himmel), übertragen aus dem klickbaren Entwurf.

**Tech Stack:** React, TypeScript, Canvas 2D, Node `--experimental-strip-types`, Punkt-Cube-Leser in `src/point/`.

**Spec:** `docs/superpowers/specs/2027-01-02-sternennacht-design.md`. Messung: `audit/sternennacht-wolken.md`.

## Global Constraints

- Stufen: „Gute Chance“ ab 0,70, „Offen“ ab 0,30, sonst „Eher bedeckt“. Nie „klar“ versprechen. Fehlender Eingangswert = keine Chance (`null`).
- Fünf Nächte (0 bis 4). Nacht = Mittag bis Mittag, Anzeige von Sonnenuntergang bis Sonnenaufgang, Uhrzeiten Europe/Berlin.
- Dunkel = Sonne unter −12°. Kommt das nicht vor: eine Stunde um den tiefsten Stand, „Heute wird es nicht ganz dunkel“.
- Karte und Ort lesen dieselbe 0,1°-Zelle. Kein Ersatz aus einem anderen Modell.
- Deutsch, einfache Sätze, keine Emojis, Tippflächen mindestens 44 px, alles ohne Ziehen und mit Tastatur bedienbar.
- `SN_LIVE = false`. Nichts pushen, kein Lauf im Daten-Repo ohne Jans Ja. Nie `budget --update`.
- Nur eigene Dateien committen, nie `tsconfig.app.tsbuildinfo`.

## Review Focus

- Öffnen zwischen Mitternacht und Mittag: „Heute Nacht“ ist die laufende Nacht, nicht die nächste.
- Nacht der Zeitumstellung (28.03. und 31.10.2027): Uhrzeiten und Zeitleiste bleiben richtig.
- Juni in Flensburg: kein dunkler Zeitraum, trotzdem ein Satz und kein leerer Bildschirm.
- Nachtdatei fehlt oder ist älter als 12 Stunden: Karte zeigt nur Stadtlicht mit Hinweis, der Ort geht weiter.
- Ort außerhalb von DE, AT und CH oder an der Cube-Grenze: klare Meldung statt falscher Werte.

### Task 1: Chance

**Files:** Create `src/stars/snChance.ts`; Modify `scripts/verify-stars.ts`, `src/stars/snClear.ts` (`skyWord` entfällt)

**Interfaces:** Produces `SnInput { lo, mi, hi, tot, t, td, wind, rh850, rh700 }` (Prozent, °C, m/s, je `number | null`), `snChance(x: SnInput, leadH: number): number | null`, `SnStage = 'gut' | 'offen' | 'dicht'`, `snStage(p)`, `snHit(leadH, stage): number` (gemessene Quote in Prozent), `SN_PLANES` (Ebenen des Cubes), `snCell(lat, lon): { lat, lon } | null` (0,1°-Zelle), `snLead(t1RunMs, validMs)`.

- [ ] Test: zwölf Vergleichswerte aus `eichen.py` auf 1e-4, `null` bei jedem fehlenden Eingang, Stufengrenzen 0,7 und 0,3, gleitender Übergang zwischen den Nächten ohne Sprung (Abstand 1 Stunde ändert höchstens 0,03). Rot, umsetzen, grün, Commit.

### Task 2: Himmel

**Files:** Create `src/stars/snAstro.ts`, `scripts/lib/fixtures/stars/jpl.json`

**Interfaces:** Produces `sunAt(ms)`, `moonAt(ms)` (mit `ill`, `wax`), `planetAt(id, ms)` (`merkur | venus | mars | jupiter | saturn`), `precess(ra, dec, ms)`, `sidereal(ms, lon)`, `altAz(ra, dec, lst, lat): [alt, az]`, `solarEclipse(ms, lat, lon)`, `moonShadow(ms)`.

- [ ] Test gegen abgelegte NASA-JPL-Werte (höchstens 0,1°, Mondphase 1 Prozentpunkt), Finsternis 02.08.2027 gegen timeanddate für München und Berlin (2 Minuten, 1 Prozentpunkt), Mondfinsternisse gegen den NASA-Katalog. Rot, umsetzen, grün, Commit.

### Task 3: Dunkelheit

**Files:** Create `src/stars/snDark.ts`, `scripts/lib/fixtures/stars/dunkel.json`

**Interfaces:** Produces `cityGlow(S)`, `moonGlow(moonAlt, phaseDeg)` (Krisciunas und Schaefer 1991), `twilightGlow(sunAlt)`, `skyBrightness(...)` in mag/arcsec², `limitMag(sb)`, `starCount(limit)`.

- [ ] Test: 35 Messpunkte im Mittel höchstens 0,2, keiner über 0,7; Mondlicht und Dämmerung gegen Werte der veröffentlichten Formeln; Sternzahl wächst mit der Dunkelheit. Rot, umsetzen, grün, Commit.

### Task 4: Nacht

**Files:** Create `src/stars/snTime.ts`, `src/stars/snNight.ts`

**Interfaces:** Consumes Task 1 bis 3. Produces `snNights(nowMs, lat, lon): SnNight[]` (fünf, mit `setMs`, `riseMs`, `darkFrom`, `darkTo`, `bright`), `nightName`, `snHm(ms)`, `judgeNight(night, steps, limitAt): SnJudge` mit `{ stage, windows, stars, sentence, hit }`.

- [ ] Test: 1 Uhr nachts gehört zur laufenden Nacht; Zeitumstellung; Flensburg 21.06.; Sätze für alle drei Stufen, zwei Zeiträume, fehlende Werte; „etwa“ ab der 3-Stunden-Stufe; Sternregel 3/2/1/0. Rot, umsetzen, grün, Commit.

### Task 5: Objekte und Termine

**Files:** Create `src/stars/snObjects.ts`, `src/stars/snEvents.ts`

**Interfaces:** Produces `SN_OBJECTS`, `objectNight(o, place, night, limitAt, steps)`, `objectsOf(...)` (nur Sichtbares, das Lohnendste zuerst), `snEvents(nowMs): SnEvent[]` (12 Monate).

- [ ] Test: Orion im Januar sichtbar und im Juli nicht, Schwan im Juli; Merkur nur in der Dämmerung; Oppositionen 11.02., 19.02., 18.10.2027 auf einen Tag; Sternschnuppentabelle; Findehilfen ohne „links“, „rechts“, Monats- oder Datumsangaben. Rot, umsetzen, grün, Commit.

### Task 6: Dateien

**Files:** Create `src/stars/snMapFile.ts`, `src/stars/snLight.ts`, `src/stars/snPlaces.ts`, `scripts/stars/build-night.mjs`, `scripts/stars/build-light.py`, `scripts/stars/build-stars.mjs`, `scripts/stars/workflow-sky.yml`; Modify `scripts/build-places-dach.mjs`, `public/fire/places-dach.json` (nur Namen)

**Interfaces:** Produces `packNight`/`readNight` (Raster 0,1°, ein Byte je Zelle und Stufe, 255 = fehlt), `loadNight(k)`, `glowAt(lat, lon)`, `darkerNear(lat, lon)`, `districtsOf(places)`, Ablage `sky/v1/<lauf>/n0..n4.bin` mit `sky/v1/index.json`.

- [ ] Test: Hin und zurück ohne Verlust über ein halbes Prozent, falsche Länge wird abgelehnt, Kreisnamen deutsch und je Land getrennt. Erzeuger mit dem echten Cube laufen lassen, an 50 Orten gegen `snWeather` prüfen (höchstens 5 Prozentpunkte), Größe höchstens 100 KB je Nacht. Commit.

### Task 7: Seite

**Files:** Create `src/stars/snFlag.ts`, `snWeather.ts`, `snView.ts`, `snDrawMap.ts`, `snDrawSky.ts`, `snDrawEye.ts`, `SnPage.tsx`, `SnMap.tsx`, `SnPlace.tsx`, `SnObject.tsx`, `SnEvent.tsx`, `snUi.tsx`, `sn.css`, `src/router/pages/StarsRoute.tsx`; Modify `SearchPage.tsx`, `featureRail.tsx`, `routes.ts`, `router.tsx`, `routeLeads.ts`, `generate-seo.mjs`, `netlify.toml`, `fusionRelease.ts`

- [ ] Test für `snFlag` und `snView` (Adresse hin und zurück). Umsetzen. `typecheck`, `verify:stars`, `verify:event`, `verify:fusion-release`, Routenprüfung, `build`, `budget`. Ansehen bei 390×844 und 1440×900: Karte, drei Ansichten, Ort, Objekt, Termin, Rotlicht, ohne Nachtdatei. Commit.

### Task 8: Abschluss

- [ ] Unabhängige Durchsicht des ganzen Umfangs, Befunde beheben, Notiz im Gedächtnis, Ergebnis an Jan mit den zwei Dingen, die nur Jan freigeben kann (NASA-Konto, Lauf im Daten-Repo).
