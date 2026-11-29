# GW — Wetter am Gletscher mit echtem Gelände und Messungen (Schatten)

Stand 29.11.2026. Lokal committet, nichts gepusht, nichts in `buscosun-data` oder `buscosun-archiv`. Unter `src/` ist nichts geändert, nur der Aufruf von buscosun Fusion im Gletscherjob. Belege liegen in `audit/gletscher-wetter-gelaende/`.

## §1 Ausgang

- **Wie der Job heute fragt:** Der Gletscherjob (`scripts/glacier/melt.mjs`) fragt buscosun Fusion je Gletscher an drei Höhen: Zunge, Median, Oberkante. Er fragt auf flachem Gelände (`terrainOverride` = `flatTerrain`) und ohne Messungen (`makeIo` setzt `obs: null`).
- **Diagnose D1 (Jan), 59 Stationen:**

| | +0 h | +24 h |
|---|---|---|
| Job | 2,50 K | 3,80 K |
| Station mit echtem Gelände | 1,36 K | 2,26 K |
| dazu Messungen | 1,26 K | 2,19 K |

## §2 Gelände (Schritt 1)

**Punktdatei** (`terrain_params.py --points-out`):
- **Höhen:** je Gletscher und Höhe der Wetterzeile. Zunge und Oberkante sind die unterste und oberste Bandmitte der Hypsometrie, der Median kommt aus dem Katalog.
- **Ort:** die Zelle der Höhe (Bandregel ±50 m, sonst `nearest`), deren Mittelpunkt dem Schwerpunkt der Zellen am nächsten liegt.
- **Gelände dort:** genau die Felder, die der Browser buscosun Fusion für einen Punkt gibt (`CubeTerrain`): Höhe, TPI 500/2000, Hangneigung, Exposition, Horizont (8 Oktanten), SVF, die Ringe (`scales`) und die Senkentiefe.
- **Rechnung:** `loadTerrainAtPoint` mit `terrainPoint.ts` und `terrainScale.ts`, Zeile für Zeile portiert (Konstanten, Schleifen, JavaScript-Rundung). Gerechnet wird auf GLO-30, bilinear zwischen Zellmitten, statt auf Terrarium z11/z8.
- **Ringwerte:** geschrieben auf 0,01 m bzw. 1e-5 rad.

**Parität:** `scripts/glacier/verify-glacier-terrain-points.mjs --dump=<…>` rechnet dieselben DEM-Fenster mit den TypeScript-Funktionen.
- **Ergebnis:** 63/63 Punkte an 21 Gletschern gleich, keiner an einer Rundungsgrenze.
- **Negativkontrollen:** ein Horizont-Wachstum von 1,13 statt 1,12 und ein Punkt eine Zelle östlich werden je 63/63 bemerkt.

**Ergebnis des Laufs** (Katalog `20261120-1`, 361 s lokal):
- **Abdeckung:** 2 088 von 2 094 Gletschern haben alle drei Höhen; 4 ohne Umriss, 2 ohne Zellen.
- **Lage:** 33 von 6 264 Höhen über die Regel `nearest`. dC p50/p90 = 11/26 m. DEM minus Höhe p10/p50/p90 = −40,5 / −3,5 / +34,4 m.
- **Horizont:** kein Horizontstrahl verlässt das DEM. Dafür wurden vorher die sechs GLO-30-Kacheln N45 E008–E013 in den Cache geladen (`raw/dem-n45`, 238 MB, AWS Open Data).
- **Datei:** 3 472 897 B (gz 919 944 B), `sha256 b5d7038e…`.
  - Liegt im Cache unter `C:\dev\buscosun-glacier-cache\gw\terrain-points.json`.
  - Der Runner läse sie als `glacier/v1/static/<build>/terrain-points.json`. Das ist die Voreinstellung von `--terrain-points` im Lese-Baum des Jobs; auf dem Runner kommt sie vom Zweig `glacier` des Daten-Repos. **Nicht eingespielt**, das ist Jans Gate.

## §3 Messungen und Schatten-Ausgabe (Schritte 2, 3)

**Schalter** (`lib/gwvariant.mjs`), beide ab Werk aus:
- **`GLACIER_TERRAIN` = `flat` | `shadow`** (`--terrain`). Die Punktdatei nennt `--terrain-points` bzw. `GLACIER_TERRAIN_POINTS`.
- **`GLACIER_OBS` = `off` | `shadow`** (`--obs`).
  - `obs/v1` des Checkouts geht über den Messungs-Haken des Motors: `obsHookOf` aus `citytemp/city-temps.mjs`, derselbe Aufruf wie `fetchCubeObs`, Zweig Produkt.
  - `obs/v1m` liest der Leser von Fusion 15 (`obsMountain` der Stufe). Seine URLs beantwortet `checkoutFetch` aus dem Checkout; eine fehlende Datei ist 404.
  - Es gelten die Altersgrenzen des Browsers (`OBS_PRODUCT_MAX_AGE_MS`, 75 min für `obs/v1m`).
  - Fehlt eine Datei oder ist sie zu alt: Es wird ohne sie gerechnet, die Statuszeile nennt es (`lines.weather.variant`). Es gibt nie einen Fehler.

**Wie das Gelände in den Motor kommt:** als Ergebnis des Geländelesers im Bündel (`terrainReaderOf`). Das ist ein Cache-Eintrag unter dem Schlüssel von `loadTerrainAtPoint`; Kachelabrufe enden mit 599, nie im Netz.
- **Grund:** `terrainOverride` wird in `forecastFromBundle` erst NACH dem Zusammenführen der Bergmessungen gesetzt, und `mountainObsOf` braucht h_true. Mit dem Override kam keine einzige Bergmessung an (V-GW-1).

**Ausgabe:** `melt/wx/<lauf>/var-<region>.json`, je Gletscher auf eigenen Antworten:
- die Höhen der drei Antworten (h_true)
- `t` je Höhe und Stunde (48 h), `tn`/`tx` je Höhe und Tag (14 d), `sn` je Höhe und Tag
- `a`/`m`: ob die Antwort verankert ist und wie viele Bergmessungen dazukamen
- im Kopf die Schalter, was angewandt wurde, die Punktdatei mit sha256 und die Messdateien mit Alter

Gletscher auf dem Antrieb eines Nachbarn bekommen keine Variante.

**Beweis „beide aus ⇒ jede veröffentlichte Datei Byte für Byte wie heute“** (`gw-identity.mjs`, je 300 Gletscher, Start A):

| Vergleich | Ergebnis |
|---|---|
| HEAD `3b516d3f` gegen neuer Code, beide aus | 22/23 Dateien gleich; anders nur `status-patch.json` in den Wanduhr- und Speicherfeldern (`seconds`, `mem`) |
| HEAD gegen HEAD (zweiter Lauf) | dieselben Felder anders, 22/23 gleich |
| Negativkontrolle: neuer Code mit `--phase=psnow` | 14 Dateien anders: `melt/wx/*`, `phase.json`, Status |
| HEAD gegen beide an | ohne die `var-*.json` 22/23 gleich; anders nur `status-patch.json` (Zeiten, `mem`, neuer Eintrag `lines.weather.variant`); 17 Dateien `var-*` nur im Lauf mit Schaltern |

Auch in den zwölf gewerteten Läufen (§4) sind die veröffentlichten Dateien der drei Varianten je Start gleich, 4/4 Starts. Bestehende Prüfer: `verify:glacier-melt` 85/85, `verify:glacier-weather` 41/41, `verify:glacier-snowpack` 76/76.

## §4 Prüfung (Schritt 4)

**Regel und Freeze:**
- **Regel:** `audit/gletscher-wetter-gelaende/gw-regel.md`.
- **Freeze:** `freeze.json` hat sha256 `87eaedc4cb926a8f232680d7de69288923e53a11b858bbcc563f01778e6283d4` (LF), committet als `622f9ecc`, vor dem ersten gewerteten Lauf. Es hält die Hashes von Regel, `gw-pairs.mjs` und `gw-score.mjs`, die Konstanten, die Eingänge je Start, die Punktdatei und den Code-Commit `9dc7a758`.
- **Werkzeuge:** Das Urteil rechnet `gw-score.mjs`. Ein Mechaniktest vorher setzte die Varianten gleich heute; ΔMAE war dann überall 0, nichts „trägt“.

**Aufbau:**
- **Paare:** 71 Stationen an 71 Gletschern je Start (held 11, product 50, obs-v1 10; AT 26, CH 45).
- **Starts:**
  - A 26.11. 21:10
  - B 28.11. 23:49
  - C 29.11. 12:13
  - D 29.11. 18:13 UTC
- **Wahrheit:** Stationsslots bis 29.11. 18:30 UTC.
- **Zeilen:** 632 gewertet, davon 395 entscheidend.
  - +24 h und +48 h gibt es nur aus Start A.
  - „48 h“ ist Stunde 47, weil die Dateien 48 Stunden tragen.

MAE/Bias in K (Vorhersage − Messung), entscheidende Zeilen (+0 h nur zurückgehaltene Stationen). Reihenfolge: heute · Gelände · Messungen · beide.

| Vorlauf | n | heute | Gelände | Messungen | beide |
|---|---|---|---|---|---|
| +0 h | 44 | 4,29/−3,57 | 2,01/+0,27 | 1,53/−0,41 | **1,45**/−0,03 |
| +6 h | 211 | 3,54/−2,95 | 2,26/−0,18 | **1,70**/−0,40 | 1,94/−0,19 |
| +24 h | 70 | 2,90/−2,11 | 1,99/−0,17 | 1,98/−1,18 | **1,92**/−0,81 |
| +48 h | 70 | 6,46/−6,27 | **3,75**/−3,74 | 4,39/−4,39 | 4,18/−4,18 |
| AT | 142 | 3,07/−2,38 | 2,26/+0,10 | **2,02**/−0,57 | 2,09/−0,18 |
| CH | 253 | 4,57/−4,07 | 2,56/−1,24 | **2,31**/−1,63 | 2,38/−1,44 |
| 2000–2500 m | 58 | 4,51/−3,97 | 2,84/−2,52 | 2,68/−2,24 | **2,66**/−2,21 |
| 2500–3000 m | 180 | 4,41/−3,92 | 2,54/−1,41 | **2,34**/−1,67 | 2,40/−1,63 |
| 3000–3500 m | 152 | 3,49/−2,87 | 2,19/+0,58 | **1,86**/−0,47 | 1,98/+0,12 |
| ≥ 3500 m | 5 | **1,00**/+1,00 | 2,66/+2,66 | 2,52/+1,74 | 2,46/+2,39 |

Alle Zeilen, auch die nicht entscheidenden: +0 h n 281, 3,45 · 1,95 · 1,04 · 0,97. Die nicht zurückgehaltenen Stationen stehen dort selbst im Messsatz, deshalb gehen sie in kein Urteil ein. Je Start (entscheidend): A 3,91 · 2,84 · 2,77 · 2,82; B 5,39 · 2,34 · 1,55 · 1,89; C 3,00 · 1,60 · 1,44 · 1,32; D (n 11) 3,94 · 1,59 · 1,34 · 1,14.

**Urteil nach der eingefrorenen Regel** (ΔMAE gegen heute, 90 %, Bootstrap über Stationen):

| Teil | ΔMAE | Intervall | Urteil |
|---|---|---|---|
| Gelände | −1,58 K | −2,29 … −0,89 | **trägt** |
| Messungen | −1,82 K | −2,54 … −1,10 | **trägt** |
| beide | −1,75 K | −2,46 … −1,05 | **trägt** |

**Zerlegung, beschreibend, nach dem Urteil** (`gw-decomp.mjs`, dieselben Zeilen und derselbe Bootstrap):
- **Der Pfad als fünfte Variante:** Die Prüfung des Aufbaus (`gw-path-check.mjs`) zeigte: Der Varianten-Pfad ohne Gelände und ohne Messungen ist NICHT gleich heute. 60 von 71 Gletschern sind anders, bis 19,8 K.
- **Ursache:** Mit dem Gelände im Bündel prüft `judgeStation` (`src/point/client/resolve.ts:189`) die Höhe der Station. Mit `terrainOverride` (der Job heute) steht keine Höhe im Bündel, und das Stationsmember wird „⚠ Höhenkriterium NICHT geprüft“ genommen; an der Aletsch ist das das Jungfraujoch mit Δh 424 m.
- **Variante „Pfad“:** flach, ohne Messungen, Gelände über den Leser. Sie unterscheidet sich von heute nur in dieser Regel.

| Vergleich | ΔMAE | Intervall |
|---|---|---|
| Pfad gegen heute | −1,64 K | −2,36 … −0,93 |
| Gelände gegen Pfad | +0,06 K | −0,07 … +0,18 |
| Messungen gegen Pfad | −0,19 K | −0,24 … −0,13 |
| beide gegen Pfad | −0,12 K | −0,23 … +0,00 |
| beide gegen Messungen | +0,07 K | −0,03 … +0,17 |

Der Gewinn von „Gelände“ ist fast ganz die Höhenregel des Stationsmembers, nicht das Gelände. Das Gelände selbst trägt an diesen Stationen nicht. Die Messungen tragen auch über den Pfad hinaus.

**Grenzen:**
- **Leads:** +24 h und +48 h kommen nur aus einem Start, einer Lage (26.–28.11.). Bei +48 h sind alle Varianten 3,7–4,4 K zu kalt.
- **Zurückgehaltene Stationen:** nur 11. Die übrigen gehen erst ab +6 h ein; auch dort wirkt der Anker auf die Truth-Station noch nach.
- **Station am Punkt:** Die Stationen liegen auf Fels oder Grat, nicht auf dem Eis.
- **Zuordnung:** Für B–D ist es die neueste Datei des Schnappschusses (`20261120-1.9`).
- **Schnappschüsse:**
  - Die Schnappschüsse B–D stammen aus einer anderen Sitzung (Aufgabe G). Ihre Hashes stehen in `freeze.json`.
  - Für D ist `obs/v1m` aus Slot 17:30 neu gebaut.

## §5 Kosten (Schritt 5)

**Lokal kein voller Lauf:**
- **Zwei Versuche,** beide vom Wächter bei < 3 GB frei angehalten:
  - 219 s, Arbeitsspeicher 2,37 GB
  - mit `--max-old-space-size=1536`: 493 s, 1,76 GB
- **Grund:** Der Rechner hat 19,7 GB, frei waren 5,3 GB; den Rest belegen andere Sitzungen, Editor und Browser.

**Gemessen an 300 Gletschern** (153 davon auf eigenen Antworten), Start A:

| Lauf | Sekunden | rss / heap (MB) |
|---|---|---|
| HEAD | 70 / 94 (zwei Läufe) | 1 201 / 954 · 1 188 / 947 |
| beide aus | 79 | 1 213 / 963 |
| beide an | 76 | 1 214 / 969 |

- **Teil der Variante:** 27 s für 153 Gletscher (3 Antworten je Gletscher), heutige Zusatzhöhen 22 s (2 Antworten).
- **Variantendateien:** 235 KB für 153 Gletscher.
- **Gewertete Läufe:** 71 Gletscher je Lauf, 39–74 s, höchstens 1 272 MB Arbeitsspeicher.

**Hochgerechnet auf den Runner** (Statuszeile 26.11. 17:24: 957 Gletscher auf eigenen Antworten, `levels.seconds` 59, Lauf 165 s, rss 3 384 MB, heap 2 888 / 4 144 MB):
- +72 … +89 s je Lauf
- +< 0,1 GB, im Rauschen der Messung
- ≈ 1,5 MB `var-*` je Lauf

Das ist eine **Schätzung**. Gemessen wird erst ein Lauf auf dem Runner (`lines.melt.mem`, `lines.weather.variant.seconds`).

## §6 Was sich am Workflow ändern würde (nicht geändert)

`workflow-glacier-melt.yml` bzw. `gen-workflows.py`:
1. **Cube-Checkout:** `git sparse-checkout set point ruc obs/v1 obs/v1m` statt `point ruc`.
2. **Punktdatei:** `terrain-points.json` nach `glacier/v1/static/20261120-1/` auf den Zweig `glacier` (3,5 MB). Sie muss bei jedem neuen Katalog-Build neu gerechnet werden; eine Datei eines anderen Builds wird abgelehnt und flach gerechnet.
3. **Umgebung:** `GLACIER_TERRAIN: shadow` und `GLACIER_OBS: shadow`.
4. **Veröffentlichen:** `glacier-publish.mjs` nimmt jede Datei unter dem Präfix `melt` der Linie (≤ 20 MB je Datei, ≤ 150 MB je Paket; `checkPackage`). Die `var-*` gehen damit ohne Änderung mit, wie heute die `col-*`. Das ist gelesen, aber nicht in einem Lauf geprüft (V-GW-6).

## §7 Befunde

- **V-GW-1 `terrainOverride` und Bergmessungen:**
  - Befund: `forecastFromBundle` setzt das Override-Gelände erst nach `mountainObsOf`. Mit Override bekommt ein Punkt nie Bergmessungen; die Notiz sagt dann „dazu 0 Messung(en)“.
  - Mehrwert: Jeder Producer, der Gelände per Override gibt und Messungen will, sieht den Fehler nicht.
  - Skizze: im Producer über den Geländeleser geben (wie hier). Oder in `src/pointForecast` die Reihenfolge tauschen; das ist Jans Entscheidung, die Engine bleibt sonst unberührt.
- **V-GW-2 der Job nimmt Stationsmember ohne Höhenprüfung:**
  - Befund: Mit `terrainOverride` steht keine Höhe im Bündel, `judgeStation` nimmt das nächste MOSMIX-Stationsmember bis zur Distanzgrenze ungeprüft. An den 71 Stationen kostet das 1,64 K MAE (−2,36 … −0,93).
  - Mehrwert: der größte Einzelgewinn am Gletscher, ohne neue Daten.
  - Skizze: dem veröffentlichten Aufruf die Höhe mitgeben (`elevationM` der Abfrage = Höhe der Wetterzeile) oder das flache Gelände über den Leser geben. Das ändert die veröffentlichten Werte, also nur mit Jans Wort und eigenem Test.
- **V-GW-3 Gelände allein trägt nicht:** Gegen den Pfad +0,06 K (−0,07 … +0,18). Mehrwert: Die Punktdatei muss nicht in den Betrieb, wenn nur die Höhenregel und die Messungen kommen.
- **V-GW-4 nur 11 zurückgehaltene Stationen qualifizieren:** Ein Urteil nur auf Unabhängigen braucht mehr zurückgehaltene Stationen im Gletscherband. Das ginge mit einem eigenen Satz für diese Prüfung (Salt), nur mit Jans Wort.
- **V-GW-5 „+48 h“:** Die Dateien tragen Stunden 0…47. Wer +48 h werten will, braucht 49 Stunden in beiden Dateien.
- **V-GW-6 Veröffentlichen der `var-*`:** Nach dem Code gehen sie mit, weil sie unter dem Präfix `melt` liegen. Ein Probelauf von `glacier-publish.mjs` auf einem Baum mit `var-*`, ohne `--push`, fehlt noch, bevor der Schatten auf den Runner geht.
- **V-GW-7 voller Lauf nicht lokal messbar:** Bei 5 GB frei und 3 GB Boden passt der Job nicht mehr. Kosten nur am Runner messen (Jans Dispatch).

## §8 Offen (Jan)

- Einspielen der Punktdatei und Schalten des Schattens auf dem Runner (§6), MANUELLE-SCHRITTE §138.
- V-GW-2: Höhenregel im veröffentlichten Aufruf, ja oder nein.
- Ob die Messungen (`GLACIER_OBS`) nach mehr Starts mit +24/+48 h in den veröffentlichten Lauf kommen.
- Commit/Push.
