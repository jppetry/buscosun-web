# RP — `buscosun-web` privat stellen, `buscosun-data` ablösen, Archiv auf R2

Stand 2026-12-09. Aufträge Jan: „buscosun-web privat stellen, sodass es nicht mehr gesehen werden kann … mit nicht allzu großem Aufwand“ (Variante A: Repo privat + Lese-Token); dann „das buscosun-data soll abgelöst werden, weil alles jetzt von Cloudflare geladen werden soll … so dass buscosun-archiv trotzdem funktioniert“, gewählt: Archiv-Workflows bleiben in `buscosun-archiv`, dort R2-Lese-Secrets.

## 1. Diagnose

- `jppetry/buscosun-web` ist öffentlich, keine Forks, keine Sterne. Die Seite liest seit Phase R2 nur `cdn.buscosun-data.com` (`src/sources/dataBase.ts`); in `src/` liest in der Produktion nichts mehr `buscosun-data`. Ausnahme, kein Daten-Repo: `src/sea/seaWaterTemp.ts:321` liest den Wassertemperatur-Verlauf raw aus `buscosun-archiv`.
- **Wer `buscosun-web` von außen klont** (Live-Workflows 09.12., `buscosun-data` `b75b8cdd`, `buscosun-archiv` `e3228640`, `buscosun-pipeline` `f998a182`):
  - `buscosun-data`: 17 Workflows, anonym — **entfällt**, die alte Linie wird abgeschaltet.
  - `buscosun-archiv`: alle 5 Workflows, anonym.
  - `buscosun-pipeline`: 19 Workflows über `.github/actions/checkout-web` mit `secrets.WEB_READ_TOKEN`, ohne Secret anonym; **das Secret gibt es dort nicht**. Keine Dateiänderung nötig.
- **Woher das Archiv liest:**

| Workflow | Eingang | nach Abschalten von `buscosun-data` |
|---|---|---|
| `punktarchiv` | über `DATA_BASE` (R2) seit dem R2-Push | läuft |
| `road-archiv` | Git-Klon `buscosun-data`: `road/v1 road/fc/v1 road/vs/v1` | stünde |
| `sea-archiv` | Git-Klon `sea/v1`; dazu `sea-archive.mjs` `LAKE_OBS_BASE` fest auf raw `buscosun-data/obs/v1/series/` | stünde |
| `glacier-archiv` | Git-Klon `glacier/v1/index.json`, `melt/`, `snowpack/pairs/`; Katalog vom Zweig `glacier` | stünde |
| `glacier-stations-archiv` | Git-Klon `glacier/v1/stn/` | stünde |

  Die Archiv-Skripte lesen nur Dateien, nichts aus Git (kein `git`/`exec` in `glacier-archive`, `stations-archive`, `road-archive`, `road-fc-archive`, `archive-vs`, `swsmos-archive`, `sea-archive`). Über die öffentliche R2-Adresse gibt es keine Verzeichnisliste ⇒ Lesen mit S3-Schlüssel. Stichprobe 09.12. auf `cdn.buscosun-data.com`: `road/v1/status.json`, `road/fc/v1/index.json`, `road/vs/v1/index.json`, `road/v1/static/stations.json`, `sea/v1/status.json`, `glacier/v1/index.json`, Katalog `glacier/v1/static/20261120-1/catalog.json`, `obs/v1/series/{dwd10,smn,tawes}.json` — alle 200, `road/v1/status.json` vom selben Abend. Größe der Eingänge (lokaler Klon 26.11.): sea 38 MB, road 27 + 85 + 54 MB, Gletscher-Schmelze 337 MB (auf R2 nur 72 h), stn 13 MB.
- **Was privat NICHT verbirgt:** die Laufzeit-Hälfte von buscosun Fusion im Browser (minifiziert, keine Source-Maps), die Tabellen auf R2, die öffentlichen Repos `buscosun-pipeline` (mit `CLAUDE.md`, `docs/`) und `buscosun-archiv` samt Actions-Logs.
- **Actions-Minuten** (08.12., Laufzeit je Lauf, Untergrenze): data ≈ 4 300/Tag, pipeline ≈ 4 600/Tag, archiv ≈ 90/Tag, web ≈ 27/Tag (≈ 800/Monat). `buscosun-data` ohne Crons kostet privat nichts.

## 2. Umsetzung

**a) Lese-Token für `buscosun-web`** in jedem Archiv-Schritt, der es klont (5 Dateien):

```yaml
        env:
          WEB_READ_TOKEN: ${{ secrets.WEB_READ_TOKEN }}
        run: |
          if [ -n "${WEB_READ_TOKEN:-}" ]; then git config --global url."https://x-access-token:${WEB_READ_TOKEN}@github.com/jppetry/buscosun-web".insteadOf "https://github.com/jppetry/buscosun-web"; fi  # buscosun-web is private
```

Ohne Secret anonym wie bisher. `--global`, weil `--filter=blob:none` beim `checkout` nachlädt; Runner je Job frisch; Secret maskiert.

**b) Datenquelle umschaltbar, Repo-Variable `ARCHIVE_SOURCE`** (`git` = Voreinstellung = genau die alten Zeilen, `r2` = neu; Rule 2) in `road-archiv`, `sea-archiv`, `glacier-archiv`, `glacier-stations-archiv`: die vier Git-Zeilen (Klon, `cd data`, Sparse-Muster, Checkout) stehen im `else`; mit `r2` holt der Schritt dieselben Pfade per `aws s3 sync` (Verzeichnisse) bzw. `aws s3 cp` (Dateien) nach `data/` und macht `cd data` — jede folgende Zeile des Schritts ist unverändert. Der Katalog des Gletscher-Builds kommt mit `r2` von `glacier/v1/static/<build>/catalog.json` nach `static-branch/…` (gleicher Pfad wie vorher). Endpunkt `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`, Bucket `vars.R2_BUCKET` oder `buscosun-data` (wie `lib/r2.mjs` der Pipeline), Region `auto`, Prüfsummen `when_required`. Fehlen bei `r2` die Secrets ⇒ roter Lauf mit Grund. AWS-CLI ist auf `ubuntu-latest` vorinstalliert.

**c) `sea-archive.mjs`:** `LAKE_OBS_BASE = dataUrl('obs/v1/series/')` aus `scripts/lib/dataBase.mjs` (R2); der Sparse-Checkout des Workflows trägt `scripts/lib`.

**d) Vorlagen hier** (`scripts/glacier/workflow-glacier-{archiv,stations-archiv}.yml`, `scripts/punktarchiv-repo/workflow-{punktarchiv,road-archiv}.yml`, `scripts/sea/workflow-sea-archiv.yml`) tragen dieselben Änderungen; die Vorlagen der alten Linie (17) sind unverändert (eine erste Fassung mit Token dort ist zurückgenommen). Nebenbei behoben: `workflow-glacier-archiv.yml` (GM-11-Fassung, nicht eingespielt) hatte statt einer Zeilenfortsetzung ein wörtliches `\n` vor `--archive=` (V-RP-6).

**e) Fertige Dateien zum Einspielen:** `audit/repo-privat/workflows/buscosun-archiv/*.yml` (5) = Live-Stand vom 09.12. (`e3228640`; bis `846df8ed` keine Workflow-Änderung) + a + b. `glacier-archiv` ist die Live-Fassung, NICHT die GM-11-Vorlage mit `--forcing`/`--precipsum` (die bleibt Jans Gate §128/§129; sie trägt a + b ebenfalls). Werkzeuge: `patch_web_auth.py`, `patch_r2_source.py`, `check_runs.py`.

**f) Verifier:** vier Prüfungen „kein `secrets.` in der Vorlage“ nehmen die Zeilen mit `WEB_READ_TOKEN` bzw. `secrets.R2_*` heraus, alles andere bleibt verboten: `verify:glacier-publish` W3 (Daten-Repo-Vorlagen weiter ganz ohne Secret, Archiv muss das Token tragen), `verify:glacier-stations` I4, `verify:punktarchiv` (6).

## 3. Prüfung

- Alle 10 Dateien (5 Einspiel-Kopien, 5 Vorlagen): YAML ohne doppelte Schlüssel, jeder `run`-Block besteht `bash -n` (`check_runs.py`). Entfernt wurden gegenüber dem Live-Stand nur Schrittnamen und die eingerückten Git-Zeilen (jetzt im `else`).
- Einspiel-Kopie = Vorlage bei punktarchiv, road-archiv, sea-archiv (0 Zeilen Unterschied, vorher 0); glacier-stations-archiv 2 (vorher 2, Kommentar); glacier-archiv 15 (vorher 10: GM-11-Pfade, je Pfad eine R2-Zeile mehr).
- Gegenprobe der gelockerten Verbote: Vorlage + `${{ secrets.OTHER }}` bzw. + `GH_TOKEN` fällt durch.
- **Nicht geprüft:** ein echter Lauf mit `ARCHIVE_SOURCE=r2` (es gibt hier keinen R2-Leseschlüssel) und gegen ein privates `buscosun-web` — beides §145 Schritt 4/7.

### 3.1 Verifier (09.12., Endstand)

| Verifier | Ergebnis |
|---|---|
| `glacier-publish` | 34/34 |
| `glacier-stations` | 77/77 |
| `glacier-snow` | 37/37 (unverändert, Vorlage der alten Linie zurückgesetzt) |
| `punktarchiv` | 166/166 |
| `road-archive` | 35/35 (C3/C8 sehen den Schritt „Checkout road store …“ und das Sparse-Muster im `git`-Zweig) |
| `road-fc` | 105/107 — E6 und H7 scheitern an HEAD genauso (H7 gegen `git show HEAD:` nachgerechnet); keine der Zeilen ist von RP berührt |
| `sea-watertemp` | 136/136 |
| `sea-lakes` | 126/126 (lädt `sea-archive.mjs`) |
| `sea-current` | 129/129 (lädt `sea-archive.mjs`) |
| `typecheck` | grün |

`LAKE_OBS_BASE` = `https://cdn.buscosun-data.com/obs/v1/series/` (mit dem TS-Lader ausgegeben), `dwd10.json` dort 200. `sea-derive` und `repack` brechen nach 600 s ab (wie vor RP); ihre Workflow-Prüfungen betreffen Vorlagen, die RP nicht mehr ändert.

## 4. Jans Schritte

`MANUELLE-SCHRITTE.md` §145.

## 5. Befunde

- **V-RP-1** `gen-workflows.py` und `workflow-glacier-archiv.yml` sind auseinandergelaufen (Generator schreibt einen älteren Aufbau). Wer den Generator laufen lässt, überschreibt die Archiv-Vorlage unbemerkt. Skizze: Archiv-Block im Generator nachziehen, Gleichheitsprüfung in `verify:glacier-publish`.
- **V-RP-2** Pipeline privat kostet ≈ 139 000 Actions-Minuten/Monat. Mehrwert: auch ihre Beschreibungen wären verborgen. Skizze: `CLAUDE.md`/`docs/` dort ausdünnen oder eigener Runner.
- **V-RP-3** `buscosun-archiv` privat bricht den Wassertemperatur-Verlauf (`SEA_WT_DAILY_URL`, raw) und das Heilen der Streckenprognose (`scripts/road/road-fc-archive.mjs` `ROAD_FC_ARCHIVE_RAW`) und kostet ≈ 2 700 Minuten/Monat. Skizze: `wtemp-daily.json` und die Heil-Dateien über R2 ausliefern, dann privat (Pro-Plan).
- **V-RP-4** Das Token läuft spätestens nach einem Jahr ab, dann stehen Pipeline und Archiv. Skizze: Kalender; Alternative Deploy-Key.
- **V-RP-5** `drift` der Pipeline hasht die Workflows der alten Linie und die Vorlagen hier ⇒ nach dem Push dieser Vorlagen einmal rot; nach dem Abschalten der alten Linie ist der Vergleich mit `buscosun-data` gegenstandslos (`OLD_LINE_COMPARE=0`).
- **V-RP-6** `workflow-glacier-archiv.yml` hatte seit GM-11 (`b9d6119a`) ein wörtliches `\n` in der Befehlszeile (das Skript bekam ein Argument „n“) — behoben.
- **V-RP-7** Mit `ARCHIVE_SOURCE=r2` lädt jeder Archivlauf die ganzen Präfixe (Gletscher-Schmelze ≈ 72 h). R2 berechnet keinen Abfluss, aber je Datei eine Leseoperation (Klasse B). Skizze: falls die Zählung stört, `--exclude` auf schon archivierte Läufe.
- **V-RP-8** `road-archiv` klont `buscosun-web` vom Zweig in `vars.ROAD_VS_WEB_REF` = `feat/aw-6.2-virtueller-sensor` (gesetzt 28.10.; `GLACIER_PRODUCER_REF` steht dort schon auf `main`). Mit dem Token bleibt der Zweig lesbar; die Archiv-Skripte der Straße kommen aber vom Zweig, nicht von `main`. Skizze: nach dem Merge der Linie VS die Variable leeren (§79).
- **V-RP-9** (umgesetzt 23.12.) Werkzeuge mit fester Adresse auf `buscosun-data` lesen jetzt über `scripts/lib/dataBase.mjs` von R2, Verzeichnislisten über die Manifeste der Pipeline (`scripts/lib/dataList.mjs`, `_pipeline/manifest/<produkt>.json`): Gletscher (`column`, `snow`, `snowcal-bridge`, `snowpack-seed`, `station-columns`), `hindcast/cells`, `build-dense-obs`, `measure-availability`, `check-cdn` (jetzt sha256 gegen das Manifest), `radar-nc-skill`, `perf-fault`, Sonden und die `--live`-Teile von acht Verifiern. Unverändert: Producer, die die Pipeline selbst umleitet (`stations`, `sea-*`, `obs-mirror`, `mountain-obs`, `cdnSync`, `publish-repack`), und Werkzeuge der alten Linie (`radar-mirror-test`).
- **V-RP-10** (umgesetzt 23.12., Pipeline) Ursache: der t1-Lauf von 04:41 UTC lief auf einem Runner ohne Verbindung zu DWD und GeoSphere (138 von 141 bzw. 10 von 10 Abrufen gescheitert); der Producer übersprang die Quellen, der Job war grün, und der Rest überschrieb den vollständigen Lauf `2026122300` bis 08:00 UTC. Behoben mit `bin/point-gate.mjs` (keine Veröffentlichung ohne Kernquelle, der Wächter startet die Stufe neu), Sollzahlen aus den eigenen Läufen im `ledger` und einer Altersgrenze je Stufe (7/15/30 h, gesetzt) in `point-watch`. Nachgerechnet: 1 von 66 Stufenläufen gesperrt, genau dieser.
- **V-RP-11** C-LAEF fehlt in rund 4 von 10 t1-Läufen ganz oder teilweise (alte Linie 13 von 34, R2 16 von 38 unter 20 Dateien): GeoSphere ist langsam, das Budget steht auf 45 s (PT1). Beide Linien fragten gleichzeitig; ob es ohne die alte Linie besser wird, zeigt der `ledger` nach einigen Tagen. Skizze: danach über das Budget entscheiden.
- **V-RP-12** `verify:np0-radar --live` rot: RV-Verzögerung DWD→R2 Median 31 s, Grenze 12 s stammt aus der alten Linie. Skizze: Grenze an der R2-Linie neu messen.

## 6. Umsetzung Teil A und B (22./23.12.)

- **A:** Workflows im Archiv `433ca5d0` (22.12.), `ARCHIVE_SOURCE=r2` seit 22.12. 09:53 UTC, danach nur grüne Läufe; „Datenquelle: r2“ in allen vier umgestellten Workflows. `buscosun-web` `a1cf3394` gepusht 23.12. 19:09 UTC; der erste `sea-archiv`-Lauf mit den Seemessungen von R2 kommt danach und ist noch nicht angesehen.
- **B (Jans Auftrag 23.12.):** Drift-Basis neu, solange die alte Linie lesbar war (Pipeline `cc9b35e`; genau die 5 Archiv-Vorlagen wichen ab). 20 von 20 Workflows in `buscosun-data` `disabled_manually`, Dauerläufe `radar` und `obs` abgebrochen, `OLD_LINE_COMPARE=0` (19:13 UTC), Repo privat und archiviert (anonym 404).
- `compare`, `lag-probe`, `ledger`, `point-watchdog` bleiben an: mit `OLD_LINE_COMPARE=0` prüfen sie nur noch R2. `drift` lokal so geprüft: 0 Abweichungen, Exit 0.
- Ausgelieferte Seite: 117 Chunks, 0 Verweise auf `jppetry/buscosun-data`.
- **Rückweg:** `gh repo unarchive`, `gh repo edit --visibility public`, `gh workflow enable` je Workflow, `OLD_LINE_COMPARE` löschen.
