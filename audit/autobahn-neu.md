# AB — Autobahn neu: „Ist meine Strecke frei?“

Stand 2026-12-30. Auftrag Jan: das Autobahn-Feature für Autofahrer vereinfachen, die wissen wollen, ob ihre Strecke frei ist. Entwurf freigegeben mit „Setze um und füge die Daten der Autobahn gmbh auch direkt ein in cloudflare“.

## 1. Was sich ändert

| Vorher | Jetzt |
|---|---|
| Karte mit Messpunkten, Ebenen und Fachbegriffen | Blaues Schild mit „Von“ und „Nach“, darunter ein Wort: Frei, +12 min Stau, Gesperrt, Es hakt |
| Eine Autobahn wählen | Eine Fahrt: der Weg läuft über mehrere Autobahnen, Orte, Auffahrten oder der eigene Standort als Start |
| Werte je Messstelle | Blick durch die Windschutzscheibe zum Abfahren: Regen, Schnee, Nebel, Tageslicht und Fahrbahn zur Ankunftszeit an jeder Stelle |
| Stunden als Tabelle | „Wann losfahren?“: sieben Abfahrten als Bänder, die ruhigste benannt |
| Kein Verkehr | Stau, Unfälle, Sperrungen und Baustellen der Autobahn GmbH, auf der Strecke und auf der Karte aller Autobahnen |

Die bisherige Ansicht (Gefahren je Abschnitt, 48 Stunden, Radar, amtliche Warnungen) bleibt vollständig erhalten: Reiter „Messwerte“, Link „Alles zu dieser Stelle“ und jeder alte Link (`?st=`, `?tab=`, `/a8/km-034` …).

## 2. Aufbau

- `src/road/ab/` (nachgeladener Baustein, rund 23 KB): `abNet.ts` (Netz, Prüfung der Dateien, Weg), `abTrip.ts` (Fahrt, Meldungen auf dem Weg, Ankunftszeiten), `abWeather.ts` (Fahrbahn an einer Stelle zu einer Zeit), `abSay.ts` (alle Sätze), `abScene.ts` (Bild), `abDraw.ts` (Streifen, Bänder, Karte), `AbShell.tsx`, `AbPicker.tsx`, `abUrl.ts`.
- Adresse: `/autobahnwetter?von=Hamburg&nach=München&ab=3`, `/autobahnwetter/a8`, `?ansicht=alle`.
- Tests: `npm run verify:ab`.

## 3. Datenleitung

`verkehr.autobahn.de` → `scripts/road/road-traffic.mjs` (Workflow `road-traffic.yml` in buscosun-pipeline, Wächter stündlich) → Cloudflare R2 `road/tr/v1/`:

| Datei | Inhalt | Takt |
|---|---|---|
| `latest.json` | rund 1 400 Meldungen, je mit Strecke, Kilometer, Richtung, Zeitfenster | Warnungen 3 min, Sperrungen 15 min, Baustellen 60 min |
| `net.json` | 212 Strecken, Auffahrten, Kreuze | nur bei Änderung |
| `now.json` | Zustand der Fahrbahn im ganzen Netz | je Messung (15 min) |

Der Browser fragt nie bei der Autobahn GmbH an, nur bei der eigenen Adresse. Kosten auf R2: rund 40 000 Schreibvorgänge im Monat, unter 1 MB Speicher.

## 4. Regeln

- „Frei“ steht nur da, wenn Stau **und** Sperrungen gelesen wurden. Fehlt eines, sagt die Seite „keine Daten“ statt „nichts gemeldet“.
- Zu alt heißt: Warnungen nach 30 Minuten, Sperrungen nach 6 Stunden, Baustellen nach 24 Stunden.
- 20 kleinere Autobahnen (etwa A 113, A 26, A 37) führt der Betreiber nicht in seiner Liste. Dort steht „keine Daten“; ist es nur ein kurzes Stück der Fahrt, wird es neben der Antwort genannt.
- Eine Antwort ohne Liste oder ganz ohne Meldungen in Deutschland gilt als Störung, nicht als freie Straßen.
- Gerechnete Glätte heißt immer „möglich“. „Nicht gemessen“ wird nie als Zustand gemalt.
- Stau gilt nur für jetzt. Bei späterer Abfahrt zählen Sperrungen und Baustellen mit ihren Zeiten.

## 5. Nebenbei behoben

- `/autobahn` zeigte „Seite nicht gefunden“, leitet jetzt weiter.
- Eine Messstelle (Bockel) meldete Sturm, während alle Nachbarn ruhig waren. Neue Prüfregel `windLone`: Mittelwind ab 17 m/s wird verworfen, wenn an mindestens vier Stationen im Umkreis von 60 km jede Böe unter der Hälfte bleibt.

## 6. Grenzen und offene Punkte

- **Keine Lizenz angegeben.** Für die Schnittstelle der Autobahn App ist nirgends eine Nutzungsbedingung zu finden. Jan hat entschieden, die Daten gleich zu zeigen; die schriftliche Anfrage steht in `MANUELLE-SCHRITTE.md` §155.
- Die Autobahn GmbH meldet nicht jeden Stau. Das steht auf der Seite.
- Der Weg ist der kürzeste über Autobahnen, ohne Bundesstraßen; Fahrzeit mit Tempo 110 plus gemeldetem Zeitverlust.
- `verify:road-ui` (Browsertest der Messwerte-Ansicht) bricht ab: schon der erste Block ohne Karte meldet eine Zeitüberschreitung, danach kommen die Testdaten nicht an. Ursache offen. Stattdessen wurde die Messwerte-Ansicht mit der Live-Seite von vorher verglichen: gleiche Zahl an Messpunkten (30) und Gefahrenzeilen (463), gleicher Stand.
- Je zwei Fehlschläge in `verify:road-derive` (J1, J3) und `verify:road-fc` (E6, H7) gab es unverändert schon vorher.
- V-AB-1: echtes iPhone. V-AB-2: Browsertest `verify:road-ui` erneuern.
