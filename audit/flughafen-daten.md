# FD — Flughafenwetter: Datenleitung `airport/v1/`

Stand 2027-01-01. Auftrag Jan: „nimmst du alle Werte von Cloudflare und alle fehlenden fügst du in die Pipeline ein?“

## 1. Was schon auf Cloudflare liegt (bleibt, wie es ist)

Wind, Temperatur, Feuchte, Regen, Schnee der Messstationen (`obs/v1/`), buscosun Fusion (`point/`), Höhenprofil (`atmo/v1/`), Wetterballon (`radiosonde/v1/`), Radar und Gewitterzellen (`radar/`). Amtliche Warnungen kommen wie bisher direkt von den Diensten.

## 2. Was neu dazukommt

`scripts/airport/airport-mirror.mjs` (Workflow `airport.yml` in buscosun-pipeline, Wächter stündlich um :52) → `airport/v1/`:

| Datei | Inhalt | Quelle | Takt |
|---|---|---|---|
| `places.json` | 41 Flughäfen, Bahnen, Messstationen in der Nähe | OurAirports (gemeinfrei) | nur bei Änderung |
| `weather.json` | Sicht, Wolkenhöhe, Bewölkung, Luftdruck, Wetter-Code, je 25 Stunden | DWD `weather_reports/poi` (CC BY 4.0) | stündlich neu, Abfrage alle 10 min |
| `flights.json` | Wind aus Flugzeugen (letzte Stunde, nach Höhe), Landungen und Starts (3 Stunden) | adsb.lol (ODbL 1.0) | tags alle 5 min, 23–5 Uhr alle 15 min |
| `state.json` | Übergabe an den nächsten Lauf | – | wie `flights.json` |

Vertrag und alle Regeln: `src/airport/airportContract.ts`. Tests: `npm run verify:airport` (ohne Netz, mit vier echten DWD-Dateien).

## 3. Regeln

- Jeder Wert kommt von der nächsten Station, die ihn misst, höchstens 35 km entfernt und 150 m höher oder tiefer. Name und Entfernung stehen dabei.
- Die Wolkenhöhe gilt über dem Flughafen, nicht über der Station.
- Älter als 2 h 45 min = keine Daten. Bei wolkenlosem Himmel steht keine Wolkenhöhe da, auch keine von vorher.
- Bewölkung „0 %“ bei gemeldetem Regen ist ein Sensorfehler und entfällt.
- Wind aus dem weiteren Umkreis (bis 60 km) nur ab 1050 m über dem Platz.
- **Datenschutz:** Rufzeichen und Typ nur bei Linien- und Frachtflügen. Private Flugzeuge bleiben namenlos, die Kennung des Senders steht in keiner Datei.
- Die Liste der Flüge ist nie vollständig. Das muss die Seite sagen.

## 4. Geprüft gegen die Flughafenmeldungen (METAR, 14 Stunden, 01.01.2027)

Sicht unter oder über 5 km: 99 % gleich (102 Paare). Wolken unter oder über 1000 m: 93 % gleich (97). Druck: im Mittel 1,1 hPa höher als QNH, das abgerundet gemeldet wird.

## 5. Lücken

- **Schweiz (GVA, ZRH, BRN, LUG, ACH):** Sicht und Wolkenhöhe gibt MeteoSchweiz nicht stündlich frei; die Augenbeobachtungen (`ogd-obs`) sind Tageswerte.
- **Österreich:** GeoSphere stellt SYNOP nur einmal am Tag bereit, deshalb kommen die Werte über den DWD. Wien: Hohe Warte, 22 km entfernt.
- **METAR/TAF:** seit 02.01.2027 an, für alle 41 Flughäfen (Repo-Variable `AIRPORT_METAR=1` in `buscosun-pipeline`, ausschalten mit `0`). Die Nutzungsrechte hat Jan geklärt (V-FD-1, 02.01.2027: „ich habe die Lizenz geklärt“). Damit haben auch die Schweizer Plätze Sicht und Wolken.
- **adsb.lol:** ohne Schlüssel 500 Abfragen am Tag, mit kostenlosem Schlüssel 1000. Schlüssel als Secret `ADSB_LOL_KEY`, Zahl als Variable `ADSB_QUOTA` (V-FD-2).
- **Bahn-Luftbilder:** einmalige Dateien in `public/airport/` (19 MB), kein Lauf. Nennungen in `src/airport/ApLists.tsx`.

- **Starts:** Alle 5 Minuten gelesen, werden Starts viel seltener erfasst als Landungen (Probelauf 01.01., 27 min: 95 Landungen, 28 Starts), weil sie den Nahbereich in rund zwei Minuten verlassen. Ein Schlüssel hilft.

## 6. Kosten

Rund 400 Veröffentlichungen am Tag, unter 50 000 Schreibvorgänge im Monat (Grenze 3 Mio.), unter 1 MB Speicher.

## 7. Livegang (freigegeben von Jan am 01.01.2027: „Ja, mach das.“)

1. Commit und Push `buscosun-web` `main` (nur diese Dateien; keine Seite ändert sich).
2. Probelauf: Push `r2-dry/airport` in buscosun-pipeline (schreibt unter `_dry/` und löscht wieder).
3. Push `buscosun-pipeline` `main`, `bootstrap --product airport --from empty --key-prefix '' --live`, dann `airport.yml` starten.

Rückweg: `airport.yml` und `airport-watchdog.yml` abschalten.
