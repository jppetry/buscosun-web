# Phase R2 — buscosun-web liest Daten von R2 statt von `buscosun-data`

> Stand 04.12.2026. Auftrag: jede Feature-Seite lädt ihre Daten von `https://cdn.buscosun-data.com` (Cloudflare R2, gefüllt von
> `buscosun-pipeline`, dieselben Pfade wie das Daten-Repo). Danach liest der Produktions-Build nichts mehr aus
> `jppetry/buscosun-data` — kein jsDelivr `gh/jppetry/buscosun-data@…`, kein `raw.githubusercontent.com/jppetry/buscosun-data`,
> kein `data.jsdelivr.com`-Listing, kein Purge, kein Rückfall. Nur lokal committet, kein Push, kein Deploy (Jan).
> Außerhalb des Auftrags (bleiben): `jppetry/buscosun-archiv`, `jppetry/buscosun-worldcover` (SHA-gepinnt), die Netlify-Proxys
> `/_dwd_grib`, `/_dwd_opendata` u. a. `buscosun-pipeline` wurde nur gelesen, dort ist nichts geändert.

## 1 Feature-Liste (jede Zeile ist geprüft, §6.2)

Quelle: Router (`src/router/router.tsx`, Tabelle `ROUTES` in `src/router/routes.ts`), `FeatureId` in `src/App.tsx`, Start-Kacheln,
statische SEO-Seiten aus `scripts/generate-seo.mjs`. Feature-Schalter mit Schalter AN (`roadFlagFrom` `?road=1`, `seaFlagFrom`
`?sea=1`, `glacierFlagFrom` `?gl=1` — alle drei sind ab Werk an).

| # | Feature (`FeatureId`) | URL im Test | R2-Daten |
|---|---|---|---|
| 1 | Start | `/` | Index/Repack (Kacheln) |
| 2 | Wetterkarte (`map2d`) | `/wetterkarte` | Repack `index.json`, `runs/…`, Radar-Spiegel, `obs/v1`, `citytemp/v1`, Punkt-Cube |
| 3–20 | Wetterkarte, 18 Layer-Unterseiten | `/wetterkarte/<layer>` (temperatur, wind, boeen, niederschlag, bewoelkung, gewitter, blitze, blitzprognose, hagel, rotation, satellit, schnee, schneegrenze, sicherheit, stationen, zellbahnen, regen-chance, flow-nowcast) | je Layer |
| 21 | Wetterkarte, Layer Warnungen | `/wetterkarte/warnungen` | Repack-Index |
| 22 | Wetterkarte am Ort | `/wetterkarte/temperatur/muenchen` | + Punkt-Cube |
| 23 | Wetter-Dashboard | `…?ansicht=dashboard` | Punkt-Cube, `obs/v1`, Radar, RUC, Repack |
| 24 | Warnungen (`map2d`) | `/warnungen` | Repack-Index |
| 25–26 | Regenradar (`nowcast`) | `/regenradar`, `/regenradar/muenchen` | Radar-Spiegel (RV, rzc, INCA, NC, KONRAD3D, Blitze), `ruc/v1`, `precipsum/v1`, Punkt-Cube |
| 27–28 | Tourenplanung (`route`), 3D | `/tourenplanung`, `/tourenplanung/3d` | Punkt-Cube |
| 29 | Wetterarchiv (`history`) | `/wetterarchiv` | — (Fremdquellen) |
| 30–32 | Atmosphäre (`atmosphere`), Querschnitt, Ort | `/atmosphaere`, `/atmosphaere/querschnitt`, `/atmosphaere/muenchen` | `atmo/v1`, `radiosonde/v1` |
| 33 | Globus (`globe`) | `/globus` | Repack (Wind) |
| 34–39 | Waldbrand (`fire`) + 5 Sichten | `/waldbrand`, `/gefahrenindex`, `/aktive-braende`, `/trockenheit`, `/historie`, `/thermalanomalien` | Repack (Wind) |
| 40–43 | Autobahnwetter (`road`), Strecke, Abschnitt, Schalter + VS | `/autobahnwetter`, `/a8`, `/a8/km-100`, `/a8?road=1&roadvs=1` | `road/v1`, `road/fc/v1`, `road/vs/v1`, `obs/v1` |
| 44–47 | Seewetter (`sea`), Spot, Dänemark, Schalter + Planer | `/seewetter`, `/borkum`, `/aeroe-marstal`, `/borkum?sea=1&planer=1` | `sea/v1`, Repack, Punkt-Cube |
| 48–51 | Gletscher (`glacier`), Steckbrief, Schalter, Atlas | `/gletscher`, `/gletscher/at-alpeiner-ferner-3055`, `/gletscher?gl=1`, `/gletscher-atlas/` | `glacier/v1` (live + `static/<build>`), `obs/v1`, `obs/v1m` |
| 52 | buscosun Fusion (`fusion`) | `/buscosun-fusion` | Punkt-Cube |
| 53–55 | Feedback, Validierung, Mobiletest | `/feedback`, `/validierung`, `/mobiletest` | — / Punkt-Cube |
| 56–59 | Statische Seiten | `/wetter/muenchen/`, `/waldbrandgefahr/`, `/funktionen/gletscher/`, `/wissen/seegang-wellenhoehe/` | — |
| 60 | 404 | `/gibt-es-nicht` | — |

`/waldbrand/brand/<kennung>` ist dieselbe Route wie die Sichten (Daten FIRMS/EFFIS, nichts aus dem Daten-Repo); kein eigener Lauf.

## 2 Gate (Schritt 0)

`_status/compare.json` vom 03.12. 06:33 UTC war `ok:false` (Punkt-t3 `2026120200` fehlte auf R2, Byte-Abweichungen in `rv-past`
und `glacier-sat`); `drift` grün, alle Zeiger auf R2 mindestens so frisch wie die alte Linie. Jan: „die compare-Läufe kannst du
ignorieren" ⇒ weiter.

## 3 Inventar der Zugriffe (vorher → nachher)

Eine Stelle für die Basis: **`src/sources/dataBase.ts`** (`DATA_BASE = https://cdn.buscosun-data.com`, `dataUrl(path)`,
`DATA_ORIGIN`); Node-Seite `scripts/lib/dataBase.mjs` (`DATA_BASE=r2|gh|<url>`, Voreinstellung R2), über
`scripts/lib/register-ts.mjs` an die App-Module durchgereicht. Produkte nach `buscosun-pipeline/products/*.json`.

| Datei:Zeile (nachher) | vorher | lädt | R2-Produkt |
|---|---|---|---|
| `src/sources/liveManifest.ts:114` `DATA_CDN_BASE` | jsDelivr `@main` | Repack-`index.json`, Frühstart | `build` |
| `src/sources/repackSource.ts:233, 402–424, 549–557` | jsDelivr `@main` + `@<commit>`, raw-Hedge, raw-Rückfall | Repack-Index, `runs/<run>/index.json`, Layerbilder | `build` |
| `public/latest-grib.json:338` `repack.base` | jsDelivr | nur Rückfall `?repackrun=0` (Basis wird beim Lesen ohnehin ignoriert) | `build` |
| `src/sources/radolanRuns.ts:49, 235–261, 357` | jsDelivr `@main/radar`, raw-Basis, raw-first für junge RV-Slots | RV/rzc/INCA/NC/KONRAD/Blitze/Rückblick | `radar` |
| `src/sources/radarImg.ts:33, 351` | Re-Export `RADAR_RAW_BASE` | — | — |
| `src/sources/radolan.ts:578` | zweiter Versuch über raw | RV-Slot nach hartem Fehler | `radar` |
| `src/sources/meteoSwissRadar.ts:189` | junger rzc-Slot über raw | rzc-Frischprobe | `radar` |
| `src/sources/radarNowcast.ts:39` | junger Slot über raw | `rzc-nc/`, `inca-5m/` | `radar` |
| `src/sources/dwdKonrad3d.ts` (unverändert) | raw-first über `radarMarkRawFirst` | KONRAD3D | `radar` (raw-Weg ist jetzt `null`) |
| `src/sources/obsStore.ts:30, 144–199, 264, 320` | jsDelivr + raw (Hedge `OBS_HEDGE_MS`) | `obs/v1`, `obs/v1m`, `obs/v1r` | `obs`, `obs-mountain`, — (s. §5) |
| `src/precipSums/obsSumStore.ts:15, 33, 65` | raw zuerst, jsDelivr nach Hedge | `obs/v1` Reihen, `precipsum/v1` | `obs`, `precipsum` |
| `src/sources/cityTemps.ts:25` | raw | `citytemp/v1/latest.json` | `citytemp` |
| `src/point/client/warmPoint.ts:13–24` | jsDelivr `@main`, raw | Punkt-Cube, Index | `point`, `static` |
| `src/point/client/cubePoint.ts:83–119` | Manifest gepinnt `@<commit>` | Lauf-Manifeste | `point` |
| `src/point/client/warmCube.ts:55` | preconnect raw | — | — |
| `src/road/roadBases.ts` (neu; vorher `roadContract.ts:31`, `roadFc.ts:26`), `roadClient.ts:54–107` | jsDelivr + raw (Hedge `ROAD_RAW_HEDGE_MS`), Zeiger nur raw | `road/v1`, `road/fc/v1` | `radar` (Präfix `road/v1/`), `road-fc`, `static` |
| `src/road/vs/roadVsClient.ts:11` (Basen aus `roadBases.ts`) | jsDelivr + raw | `road/vs/v1` | `road-vs`, `static` |
| `src/sea/seaBases.ts` (neu; vorher `seaContract.ts:37`), `seaClient.ts:47–85` | jsDelivr + raw (Hedge `SEA_RAW_HEDGE_MS`), Kill-Schalter raw | `sea/v1` | `sea`, `static` |
| `src/glacier/glacierContract.ts:33–54` | jsDelivr/raw `@main` und `@glacier` | `glacier/v1` live + `static/<build>` | `glacier-*`, `static` |
| `src/glacier/glacierStationContract.ts:111` | Link `github.com/…/tree/main/obs/v1` | Quellenlink | `static` (`obs/README.md`) |
| `src/atmosphere/atmoSounding.ts:24, 50–62` | raw-Index, Kacheln jsDelivr + raw-Hedge | `atmo/v1` | `atmo` |
| `src/atmosphere/radiosonde.ts:13` | raw | `radiosonde/v1` | `radiosonde` |
| `public/sw.js:66, 87, 142` | jsDelivr durchgereicht, raw im Offline-Cache | — | R2 wird durchgereicht, raw-Einträge fallen beim Aktivieren |
| `scripts/generate-seo.mjs:444–457` | preconnect jsDelivr/raw | Route-Shells | R2 |
| `scripts/seo/glacierPages.mjs:457` | `contentUrl` jsDelivr `@glacier` | Gletscher-Atlas (JSON-LD) | `static` |
| `scripts/health-manifests.mjs:61–438` | raw/jsDelivr | Health-Prüfung | `build`, `point`, `radar`, `sea` |
| `scripts/seo/build-road-seo-facts.mjs:27`, `refresh-glacier-pages.mjs:27–44`, `refresh-place-glaciers.mjs:14–19` | raw `main`/`glacier` | SEO-Daten (Build-Zeit) | `road-fc`, `glacier-*` |
| `scripts/perf-load.mjs` | — | Messung: R2-Host als Datenklasse, `--cur-port/--cur-host`, Datenkennzahlen | — |
| `scripts/verify-routing.mjs:284, 393` | erwartete raw-Frühstart/jsDelivr-preconnect | Prüfungen auf R2 umgestellt | — |

Zählung der geänderten Zugriffsstellen (App + Build-Skripte, ohne Verifier/Messung; nachgezählt aus `git diff`): Basis-Konstanten
jsDelivr `@main`/`@glacier` 16, raw.githubusercontent 21, github.com-Link 1; Logik-Stellen gepinnt `@<commit>` 3
(`stepUrlPinned`, `repoUrlPinned`, `manifestStore`), raw-first/raw-Rückfall 6 (`radarRawUrl`/`rvImgRawFirst`, rzc-Frischprobe,
NC-`slotDir`, RV-Wiederholung, `repackRawUrl`, `fetchCdnJson`); preconnect 7 (6 Route-Shells, Punkt-Frühstart), Service Worker 1.

**Nicht geändert (Producer der alten Linie, laufen in der Pipeline über deren Umschreibung `lib/data-base.mjs`):**
`scripts/lib/repackManifest.mjs` (`CDN_BASE`, Purge), `src/point/manifest.ts` (`CDN_BASE`, `POINT_INDEX_URL` — Producer-Konstanten,
landen in `point/index.json`; die App importiert nur Typen daraus), `scripts/publish-*`, `obs-mirror.mjs`, `mountain-obs.mjs`
(Purges), `scripts/glacier/*` (GitHub-API-Listings, `column.mjs`), Workflow-Vorlagen `scripts/**/workflow-*.yml`, Spikes.

## 4 Entscheidungen

**Gepinnte Lesewege (`cubePoint.ts` `manifestStore`, `repackSource.ts` `stepUrlPinned`/`repoUrlPinned`):** auf R2 lesen beide den
festen Pfad, der Commit wird ignoriert. Begründung: auf der alten Linie hielt jsDelivr `@main` bis 7 Tage alte Fassungen am Edge
(V-FI-1), deshalb der Umweg über `@<commit>`. Auf R2 gibt es keinen Commit-Pfad; der Zeiger (`index.json`, `max-age=30`) nennt nur
Läufe, deren pfad-eindeutige Dateien schon liegen (Pipeline lädt Slot-Dateien vor dem Zeiger hoch), und diese Dateien sind
`immutable`. Das `commit` im Repack-Index ist ein Wegwerf-SHA der Pipeline. `manifestStore` pinnt weiter nur eine jsDelivr-`@main`-Basis
(für `?data=gh` nicht nötig: der Vergleichsweg ist raw); die Herkunft heißt bei einer HTTP-Basis ohne jsDelivr (R2) `plain` (neu in
`ManifestOrigin`), ohne den Hinweis „@main, möglicherweise veraltet"; Speicher-/Datei-Stores der Producer bleiben bei `main`.
`run.json` ist auf R2 KEIN pfad-eindeutiges Objekt: die Pipeline schreibt es beim Anfügen einer Stufe neu und führt es wie
`index`/`meta`/`status`/`state`/`latest*` immer als `max-age=30` (`lib/cachePolicy.mjs` `ALWAYS_MUTABLE`) — ein Manifest ist also
höchstens 30 s alt; fehlt eine Stufe, sagt der Leser es weiter („kennt die Stufe nicht").

**Gletscher-Zweig:** `main` und `glacier` teilen auf R2 einen Schlüsselraum ⇒ `GLACIER_STATIC_CDN_BASE` = `DATA_BASE/glacier/v1`.
Nur der Vergleichsschalter `?data=gh` liest die statischen Builds vom Zweig `glacier` (`DATA_BASE_GLACIER_STATIC`).

**Listings:** die App liest kein Listing (`data.jsdelivr.com`, GitHub-API) — Läufe kommen aus Zeigern/Indizes. Listings stehen nur
in Producern/Werkzeugen der alten Linie (`scripts/glacier/snowcal-bridge.mjs`, `snowpack-seed.mjs`, `station-columns.mjs`,
`radar-nc-skill.mjs`) — nicht im Build, nicht umgestellt.

**Hedges und Fristen:** raw-first, `radarRawFirst`, `RADAR_RAW_HEDGE_MS`, `OBS_HEDGE_MS`, `RAW_FALLBACK_HEDGE_MS`,
`ROAD_RAW_HEDGE_MS`, `SEA_RAW_HEDGE_MS`, `GLACIER_RAW_HEDGE_MS`, `OBS_SUM_HEDGE_MS` und der Atmosphären-Hedge greifen auf R2 nicht:
die „raw"-Basen sind dieselbe R2-Basis, jeder Zwei-Wege-Leser fragt dann EINEN Weg (kein Zeitgeber, keine zweite Anfrage;
`radarRawUrl`/`repackRawUrl`/`rawBaseOf` liefern `null`). Statt des zweiten Hosts: ein Wiederholungsversuch am selben R2-Pfad nach
400 ms (Repack-Bild und -JSON, Atmosphären-Kachel bei Netzfehler/5xx, RV-Slot nach hartem Fehler). Die Fristen `FIRST_TIMEOUT_MS`
(3 s) und `STEP_TIMEOUT_MS` des Repack-Lesers bleiben (Host-Fristen, nicht jsDelivr-spezifisch), ebenso die Bild-Gates der
Radar-Slots: R2 hält einen 404 am Edge fest (gemessen 03.12.: JSON 30 s, PNG ≥ 70 s, `cf-cache-status: HIT`) — die Leser fragen
deshalb wie bisher erst nach dem Gate bzw. zuerst `meta.json`.

**Vergleichsschalter `?data=gh`** (nur `import.meta.env.DEV`, im Produktions-Build herausgefallen — §6.3): liest denselben Baum von
raw.githubusercontent (`main`, statische Gletscher-Builds `glacier`), gemerkt in `sessionStorage`, `?data=r2` schaltet zurück.

**CSP/preconnect/Service Worker:** keine CSP im Repo (`netlify.toml`, `_headers`). preconnect: Route-Shells und Punkt-Frühstart
zeigen auf R2 statt jsDelivr/raw. Der Service Worker reicht `cdn.buscosun-data.com` wie bisher jsDelivr unangetastet durch
(Cache-Control übernimmt der Browser); jsDelivr bleibt für den Worldcover-Spiegel; beim Aktivieren der neuen Fassung fallen
Einträge von raw.githubusercontent aus `bsc-data`/`bsc-meta`.

**Producer-Rückwirkung:** die Pipeline holt die Producer aus `buscosun-web@main` (`checkout-web`). Producer, die über App-Module
Daten lesen (z. B. `scripts/glacier/lib/gwvariant.mjs` über `obsStore`, `sea-derive --data=cdn`, `fusionfit/features.mjs`),
lesen nach dem Push direkt R2 statt über die Umschreibung der Pipeline: gleiche Bytes, aber ohne `rewrite`-Zeile im Meter und ohne
`INPUT_LOG`-Eintrag (`bin/input-check.mjs` meldet dann „no input log"). Der Quellenlink der Gletscher-Stationen
(`stn/README.md` des Producers) zeigt künftig auf `https://cdn.buscosun-data.com/obs/README.md` (fest, unabhängig vom Schalter).

## 5 Befund: Sparse-Checkouts der Archiv-Workflows

Die Archiv-Workflows in `buscosun-archiv` (`road-archiv.yml`, `sea-archiv.yml`, Vorlagen hier unter `scripts/**/workflow-*.yml`)
holen aus `buscosun-web@main` nur `src/road` bzw. `src/sea` (sparse), nicht `src/sources`. Ein Vertrag, der
`src/sources/dataBase.ts` importiert, hätte dort beim Import abgebrochen. Deshalb stehen die Basen NICHT in den Verträgen:
`src/road/roadBases.ts` (`ROAD_CDN_BASE`, `ROAD_FC_CDN_BASE`, `…_RAW_BASE` = dieselbe Basis) und `src/sea/seaBases.ts`
(`SEA_CDN_BASE`, `SEA_RAW_BASE`); `roadContract.ts`, `roadFc.ts`, `seaContract.ts` importieren nichts Neues. Die Leser
(`roadClient.ts`, `vs/roadVsClient.ts`, `seaClient.ts`) und die Skripte, die die Basen brauchen (`road-fc-check.mjs`,
`verify-fusion-release.mjs`, `verify-road-*`, `verify-sea-contract`, Spikes), lesen sie aus den neuen Modulen. Der Quellenlink der
Gletscher-Stationen kommt über `glacierContract.ts` (`GLACIER_R2_DATA_BASE`), `glacierStationContract.ts` importiert weiter nur
den Gletscher-Vertrag (`verify:glacier-stations` H4). Pipeline-Workflows mit Sparse-Muster, die Verträge laden: atmo
(`atmoContract`, `countryProfiles`, `gribDecode` — unverändert), radiosonde (`rsContract`, `tempBufr` — unverändert), road-vs
(nimmt `src/sources` mit) — keiner bricht.

## 6 Prüfungen (04.12.2026)

### 6.1 Statisch

- `npm run typecheck` grün; `npm run build` grün; `npm run budget`: eagerJs 116,3 / 117, largestChunk 278,4 / 302, totalJs 2 123,6 / 2 128 KB
  (Grenzen unverändert).
- dist-grep: `jppetry/buscosun-data` 0 Dateien, `buscosun-data@` 0, `data.jsdelivr.com` 0, `purge.jsdelivr` 0; der Schalter `?data=gh`
  steht nicht im Build. Übrig (außerhalb des Auftrags): `cdn.jsdelivr.net/gh/jppetry/buscosun-worldcover` (1), 
  `raw.githubusercontent.com/jppetry/buscosun-archiv` (1); Netlify-Proxys `/_dwd_grib`, `/_dwd_opendata` u. a. unverändert.
- Der Service Worker nennt nur `cdn.buscosun-data.com` (`DATA_HOST`). Keine CSP im Repo.

### 6.2 Prüfer

Alle `verify:*` am Arbeitsbaum (`DATA_BASE=r2`) gegen den sauberen HEAD `f685ce29` (Worktree `C:\dev\buscosun-web-r2base`) verglichen.
Rot an HEAD UND hier, gleiche Prüfpunkte (nicht durch R2): layer-transport, wind-transport, aec, radar-runs, rain-window, live,
radar-repack (A31, B2c), np0-fields (B14), aicon, fire-* (außer fire-history), fusion10-identity, road-derive, sea-planner,
repack-publish, glacier-melt (G11: Diff `origin/main...HEAD`), fire-detail, repo-only (D1 Wind), road-fc (E6, H7),
layer-erstbild (B rzc-Fenster, zwei F-Textprüfungen — Code zeichengleich mit HEAD), pv-cube (9, Zeitprüfung unter Last; ohne Last
453/453). Erwartet rot bis zum Commit: regenradar-profile E7, snowcap G5 (Wächter „kein Diff in `src/point` gegen HEAD“; die
Änderung in `src/point/client` ist nur Transport: Basis, kein Pinnen auf R2, Herkunftsname `plain`).

Auf R2 umgestellt (Zwei-Wege-Erwartungen → ein Weg + Wiederholung am selben Pfad; die alte Mechanik bleibt an einer jsDelivr-Basis
geprüft): radar-fallback 59/59, repo-only 62/64 (= HEAD), precip-repo 19/19, sea-trip 82/82, obs-reader 74/74, point-client
181/181, glacier-stations 77/77, glacier-contract 64/64, health 70/70, road-fc 105/107 (= HEAD), road-contract 133/133,
sea-contract, punktarchiv 166/166, routing 281/281, radar-repack (A1 auf `DATA_BASE`).

Datenprüfer mit `DATA_BASE=r2` und `DATA_BASE=gh` (20 Prüfer: health, obs-reader, point-client, precip-repo, radar-fallback,
repo-only, road-fc, road-contract, sea-contract, sea-trip, glacier-contract, glacier-stations, punktarchiv, radar-repack, routing,
fusion-release, road-hazards, sea-lakes, glacier-weather, np0-fields): beide Basen gleich, rot nur die HEAD-Reste oben. Zwei
Prüferfehler unter `gh` behoben (radar-fallback zählte die Datenbasis selbst als „zweiten Host“, routing schrieb den R2-Host fest).

### 6.3 Netzwerk im Browser (Produktions-Build, `http://localhost:5173`, headless Chrome)

Alle 60 Zeilen der Feature-Liste (Desktop 1440 × 900): **0 Abrufe am alten Repo, 0 fehlgeschlagene Datenabrufe, 0 CORS/CSP-Fehler,
0 × 429, 0 Exceptions.** Die einzigen 404 sind `meta.json`-Proben des jüngsten Radar-Slots (RV/INCA/rzc), der noch nicht liegt —
der Leser nimmt dann den Slot davor (wie bisher). Seiten mit Daten aus R2 zeigen sie (z. B. Wetterkarte 40 Abrufe/2 MB, Regenradar
am Ort 184, Dashboard 57, Autobahn A8 21, Seewetter 28, Gletscher-Steckbrief 60). 25 Seiten holen ohne Klick nichts aus dem
Datenspeicher — am HEAD ebenso (Baseline-Build gegengeprüft: 0 Abrufe an `buscosun-data`). Die Fundstellen „nicht verfügbar“ /
„keine Daten“ im Text sind Legenden und Hinweise, neu und alt wortgleich.

Mobil (390 × 844) für Wetterkarte Wind und Niederschlag, Dashboard, Regenradar am Ort, Autobahn A8, Seewetter Borkum,
Gletscher-Steckbrief, Validierung: ebenso 0/0/0/0.

**Ausfall (R2 im Browser gesperrt), dieselben acht Seiten:** kein Absturz, 0 Exceptions, 0 Abrufe an einem anderen Host (kein
stiller Rückfall); die Seiten zeigen ihre Zustände: Dashboard „buscosun Fusion nicht erreichbar — Der Punkt-Cube konnte nicht
gelesen werden“, Autobahn „Keine Daten — derzeit keine Messdaten“, Seewetter „Keine Daten — kein gültiger Lauf“, Gletscher „Keine
Daten. Der Datenspeicher antwortet nicht (index.json).“; Wetterkarte, Regenradar und Validierung laden Seite und Karte
(1 285–1 397 Zeichen Text), eine Meldung zum ausgefallenen Datenspeicher hat die Textsuche dort nicht gefunden (V-R2-3).

### 6.4 Header

Zwei GETs je Pfad: feste Pfade (`index.json`, `point/index.json`, `obs/v1/latest.json`, `obs/v1/stations.json`, `road/v1/status.json`,
`road/fc/v1/index.json`, `sea/v1/status.json`, `glacier/v1/index.json`) alle `public, max-age=30`, keiner `immutable`;
pfad-eindeutige Dateien (Repack-PNG `runs/<lauf>/wind-000.png`, `radar/img/v1/rv/<slot>/f000.png`, Punkt-Chunk
`point/<lauf>/t1/00_00.bin`, `road/fc/v1/<lauf>/c/a8.json`, `glacier/v1/static/<build>/catalog.json`) alle
`public, max-age=31536000, immutable`; zweiter Abruf überall `cf-cache-status: HIT`; kein 429. `run.json` und `meta.json` sind
feste Namen (Pipeline `ALWAYS_MUTABLE`) und tragen richtig `max-age=30`.

**Aufgedeckt, nicht durch R2:** `verify:regenradar-profile` übersprang am HEAD den Block mit echten Radarbildern (jsDelivr antwortete
403 auf `radar/img/v1/rv/<slot>/f050.png`, „mirror not reachable“, 24/24 + 1 übersprungen). Über R2 läuft er: C1, C2, D* grün,
**C1b rot** — C1b vergleicht mit dem Compositor aus `git HEAD` als „Kastenregel“; seit V-FR-11 auf `main` trägt HEAD schon die
Länderaufteilung, es gibt keine verschobene Zelle (`trans` leer). Ein veralteter Prüfpunkt, unabhängig von dieser Phase (V-R2-4).

## 7 Entscheidungen und Befunde

- **E-R2-1 (Jan, offen):** bei R2-Ausfall kein Notweg — so beauftragt („no automatic fallback“). Folge: fällt R2 aus, zeigt jede
  Datenseite ihren „nicht erreichbar / keine Daten“-Zustand (§6.3), bis R2 wieder antwortet. Bestätigen.
- **V-R2-1** 404 am Edge: R2/Cloudflare hält einen 404 fest (JSON ≈ 30 s, PNG ≥ 70 s). Ein Slot, der zu früh gefragt wird, ist so lange
  „nicht da“; die Leser fragen deshalb erst nach dem Bild-Gate bzw. zuerst `meta.json`. Mehrwert einer Lösung: frischere Radarbilder
  um 1 Slot. Skizze: Pipeline lädt `meta.json` als letzte Datei eines Slots hoch und die App fragt Bilder nur nach einer `meta.json`.
- **V-R2-2** Producer-Konstanten der alten Linie (`point/index.json` trägt `base: https://cdn.jsdelivr.net/gh/…`, `repackManifest.mjs`,
  Purges) bleiben, bis die alte Linie abgeschaltet ist; die App liest `base` nicht. Mehrwert: ein Datenbaum ohne Hinweise auf jsDelivr.
  Skizze: mit der Abschaltung `CDN_BASE` der Producer auf `DATA_BASE` und Purges entfernen.
- **V-R2-3** Wetterkarte und Regenradar zeigen bei gesperrtem R2 Seite und Karte, aber keinen Satz zum ausgefallenen Datenspeicher
  (nur leere Ebenen). Mehrwert: Nutzer sehen, warum die Ebene fehlt. Skizze: Statuszeile der Karte nennt „Datenspeicher antwortet
  nicht“, wenn `index.json` scheitert (wie der Gletscher).
- **V-R2-4** `verify:regenradar-profile` C1b ist veraltet (§6.4 Nachtrag). Skizze: C1b auf eine eingefrorene Kastenregel-Kopie
  statt `git HEAD` stellen oder streichen (Jans Wort).
- **V-R2-5** Producer, die über App-Module lesen, lesen nach dem Push R2 direkt — ohne `INPUT_LOG` der Pipeline (§4). Skizze: die
  Pipeline setzt `DATA_BASE` für ihre Jobs ausdrücklich und protokolliert über `lib/data-base.mjs`.

## 8 Ladezeit alt (HEAD `f685ce29`, jsDelivr/raw) gegen neu (R2)

`scripts/perf-load.mjs`, Desktop, n = 3, p50 in ms ab Navigationsstart, beide Builds über `localhost` (R2 erlaubt CORS nur für
`localhost:5173`; ein erster Lauf mit dem alten Build auf 127.0.0.1 war unfair: `localhost` kostet unter Windows ≈ 310 ms
Dokument-TTFB). Erstes Datum = Ende der ersten Datendatei, gesamt = Ende der letzten; TTFB je Datenabruf (ohne Cache-Treffer).

| Seite | | erstes Datum | Daten gesamt | Abrufe | TTFB p50 | TTFB p95 | KB |
|---|---|---|---|---|---|---|---|
| Wetterkarte (München) | kalt alt / neu | 564 / 556 | 4 736 / 4 967 | 15 / 15 | 17 / 31 | 56 / 75 | 582 / 591 |
| | warm alt / neu | 158 / 173 | 2 208 / 1 846 | 15 / 15 | 11 / 22 | 11 / 22 | 11 / 10 |
| Seewetter (Borkum) | kalt alt / neu | 2 446 / 2 086 | 4 262 / 3 958 | 33 / 28 | 39 / 78 | 1 505 / 1 091 | 2 056 / 2 127 |
| | warm alt / neu | 3 219 / 3 237 | 4 834 / 4 781 | 28 / 28 | 24 / 39 | 24 / 58 | 11 / 12 |
| Gletscher | kalt alt / neu | 536 / 599 | 1 032 / 1 064 | 46 / 46 | 38 / 49 | 59 / 82 | 453 / 479 |
| | warm alt / neu | 140 / 136 | 568 / 554 | 46 / 46 | — / 50 | — / 51 | 0 / 6 |
| Autobahn A8 | kalt alt / neu | 568 / 572 | 2 878 / 2 926 | 24 / 21 | 70 / 78 | 110 / 98 | 579 / 664 |
| | warm alt / neu | 134 / 136 | 2 191 / 2 133 | 24 / 21 | — / 34 | — / 34 | 0 / 1 |

Brandradar holt nichts aus dem Datenspeicher (0 Abrufe in beiden). Lesart: gleich schnell innerhalb der Streuung; R2 ist je
Abruf 10–20 ms langsamer bis zur ersten Antwort (ein Edge-Knoten mit Revalidierung der festen Pfade nach 30 s gegen jsDelivr-HIT),
spart aber die Ausweich-Abrufe (Seewetter kalt 33 → 28, Autobahn 24 → 21; fehlgeschlagene Abrufe Seewetter 6 → 1, Autobahn 3 → 0).
Gemessen von einem Rechner, eine Tageszeit (04.12. ≈ 01–02 Uhr MEZ); Telefon/4G nicht gemessen.
