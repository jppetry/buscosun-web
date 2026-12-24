/**
 * repackManifest.mjs — die EINE Stelle, die den `repack`-Abschnitt formt
 * (Phase BW-2, `audit/bandbreite.md`).
 *
 * Drei Seiten müssen sich über die Form einig sein:
 *   • `scripts/publish-repack.mjs`  schreibt `index.json` ins Daten-Repo,
 *   • `scripts/warm-{wind,grib}.mjs` schreiben den Abschnitt ins Manifest,
 *   • der Client (BW-3) liest ihn und baut daraus URLs.
 * Dieselbe Bewegung wie bei `tempFrameBuild.ts` in BW-1: ein Modul statt drei
 * gleich gemeinter Kopien. `verify:repack` prüft die Form gegen dieses Modul.
 *
 * ── Warum der COMMIT und kein Tag ──────────────────────────────────────────
 * Der Plan sah ein Tag je Lauf vor. Gemessen am 2026-08-23 gegen jsDelivr:
 *
 *   Branch-Ref     `…@main/…`   → `max-age=604800, s-maxage=43200`
 *   Unveränderlich `…@<sha>/…`  → `max-age=31536000, immutable`
 *
 * Ein Commit-SHA ist bereits unveränderlich — er braucht kein Tag, kein
 * Aufräumen von Alt-Tags, und er kann keine alten Objekte am Leben halten
 * (siehe Retention in `publish-repack.mjs`). Das Tag wäre reine Zeremonie
 * gewesen; der SHA leistet dasselbe mit weniger Mechanik.
 *
 * ── Warum die Frische NUR den Cron trifft ──────────────────────────────────
 * `index.json` wird über `raw.githubusercontent.com` gelesen — von den
 * Warm-Crons, nicht vom Browser. Der Browser sieht ausschließlich
 * SHA-adressierte URLs aus dem Manifest. Die 12-h-Cache-Falle der Branch-Refs
 * kann den Client damit gar nicht erreichen.
 *
 * ── Die Anti-Drift-Regel ───────────────────────────────────────────────────
 * `repack.run === manifest.run`, sonst KEIN Abschnitt. Ein Manifest darf auf
 * einen neuen DWD-Lauf umlegen, bevor der Producer ihn gerechnet hat — dann
 * fehlt der Abschnitt und der Client nimmt GRIB. Was NIE passieren darf: das
 * Manifest nennt Lauf X und der Abschnitt zeigt auf die Bilder von Lauf X−1.
 * Das wäre eine stille Falschaussage über die Gültigkeitszeit jedes Frames.
 */

/** Basis des Daten-CDNs. Bewusst eine Konstante: ein Wechsel (R2, eigene
 *  Domain) ist damit ein Ein-Zeilen-Diff, kein Umbau — s. Risiko-Tabelle. */
export const CDN_BASE = 'https://cdn.jsdelivr.net/gh/jppetry/buscosun-data';
/** Index des Daten-Repos, gelesen SERVERSEITIG (Cron) — `raw.githubusercontent.com`
 *  cacht 5 min (`max-age=300`) und war zeitweise unlesbar (§21.7); für den Cron reicht das. */
export const INDEX_URL = 'https://raw.githubusercontent.com/jppetry/buscosun-data/main/index.json';
/**
 * Derselbe Index über das CDN — der Weg des BROWSERS (BW-9, §28.4). `@main` ist
 * ein Branch-Ref (`s-maxage=43200`); frisch ist er trotzdem, weil der Publisher
 * den Pfad nach jedem Push purgt (`purgeIndexUntilFresh`) und die Frische
 * nachprüft. Damit erfährt der Client einen neuen Lauf ≈ 1 min nach dem Push
 * statt nach Warm-Cron-Slot + Netlify-Build (gemessen 5–21 min, §28.2). Der
 * Client spiegelt die Konstante (`REPACK_INDEX_CDN_URL`), `verify:repack` prüft
 * die Gleichheit. Der Manifest-Abschnitt bleibt als benannter Fallback.
 */
export const INDEX_CDN_URL = `${CDN_BASE}@main/index.json`;
/**
 * BW-9, zweite Messung (2026-08-25 15:48–15:55): der jsDelivr-**Origin** hält den
 * Inhalt eines Branch-Pfads eigenständig — nach Purge kamen beide Fastly-Schichten
 * mit `MISS, MISS` zurück und lieferten TROTZDEM den Stand von 13:49, während das
 * Listing (`data.jsdelivr.com`) den neuen Hash längst kannte. Ein Purge erreicht
 * den Origin also nicht; `@main/index.json` kann Minuten alt sein.
 *
 * Was nachweislich frisch ist: ein Pfad, der noch NIE abgerufen wurde (13:50:10:
 * 35–57 s nach dem Push). Deshalb schreibt der Publisher je Lauf einen ZEIGER
 * `runs/<run>/index.json` (Commit + Index-Eintrag des Laufs): für einen neuen Lauf
 * ist das ein neuer Pfad — und der Client kennt ihn, weil er den Lauf aus dem
 * Manifest kennt. `@main/index.json` bleibt zweite Quelle, der Manifest-Abschnitt
 * dritte; die Wahl trifft der Client nach Schrittzahl.
 */
export const RUN_POINTER_FILE = 'index.json';
export function runPointerUrl(run, base = CDN_BASE) {
  return `${base}@main/${RUNS_DIR}/${run}/${RUN_POINTER_FILE}`;
}
/** Purge-Endpunkt von jsDelivr für einen CDN-Pfad (gemessen 2026-08-25: `finished`, nicht gedrosselt). */
export function purgeUrlOf(cdnUrl) {
  return cdnUrl.replace(/^https:\/\/cdn\.jsdelivr\.net\//, 'https://purge.jsdelivr.net/');
}
/** Verzeichnis der Läufe im Daten-Repo. */
export const RUNS_DIR = 'runs';
/** Lauf-unabhängige Orographie: an drei Läufen gemessen identisch (BW-1, §20.2),
 *  liegt deshalb im Wurzelverzeichnis statt in jedem Lauf. */
export const HSURF_FILE = 'hsurf-v1.png';

export const SCHEMA = 1;

/**
 * DIE Familienliste (BW-6b). Producer, Publisher, Warm-Crons und Verifier lesen
 * sie hier; der Client spiegelt sie typisiert in `src/sources/repackSource.ts`
 * (`REPACK_FAMILIES`) — `verify:repack` prüft, dass beide Listen gleich sind.
 *
 *   manifest   welches Manifest den Abschnitt trägt: `grib` → `latest-grib.json`
 *              (dort ALLE Familien in EINEM Abschnitt, weil sie am selben Lauf und
 *              Commit hängen). `null` = KEIN Manifest — seit BW-13 (§32) gilt das
 *              für `wind`: dieser Layer liest Lauf UND Bilder aus `index.json`.
 *   file       Dateipräfix im Lauf-Verzeichnis: `<file>-<SSS>.png`
 *   channels   PNG-Kanäle: 3 = RGB (Wind), 2 = Grau+Alpha (Wert + Maske),
 *              1 = Grau (Niederschlag: 0 ist dort „transparent", keine Maske)
 *   params     ICON-D2-Felder je Schritt — der Producer packt einen Schritt NUR mit
 *              ALLEN Feldern (§25.4 (2)); der Client behandelt fehlende Nebenfelder
 *              als 0, und ein so gebautes Bild sähe anders aus als seines
 *   minStep/maxStep  Horizont wie im jeweiligen Client-Loader
 *   fullRes    keine Abtastung (ss = 1): der Niederschlag-Kompositor liest das
 *              volle 1215×746-Raster (`decodeGridStep`)
 *   sequential Deakkumulation gegen den VORHERIGEN Schritt — jeder Schritt nennt
 *              seine Referenz (`ref`), der Client prüft sie (§25.4 (3))
 *   kind       Quantisierer von `decodeGridStep` (`precipToU8` / `capeToU8`) bei fullRes
 *   hd         Phase WH (audit/wind-2km.md): dieselben Felder wie `of`, aber JEDE Modellzelle (ss = 1, eigenes Gitter im
 *              Eintrag) — der Producer baut den Schritt aus den schon dekodierten Feldern der Familie `of`. Eine zweite
 *              Familie statt eines größeren Bilds, weil ein Client mit altem Bündel die Bildgröße gegen das Gitter des
 *              Abschnitts prüft und ein größeres `wind`-Bild verwürfe
 */
export const FAMILIES = Object.freeze({
  wind:        { manifest: null,   file: 'wind',      channels: 3, params: ['u_10m', 'v_10m'],                 minStep: 0, maxStep: 12 },
  windHd:      { manifest: null,   file: 'windhd',    channels: 3, params: ['u_10m', 'v_10m'],                 minStep: 0, maxStep: 12, hd: true, of: 'wind' },
  temp:        { manifest: 'grib', file: 'temp',      channels: 2, params: ['t_2m'],                           minStep: 0, maxStep: 24 },
  gust:        { manifest: 'grib', file: 'gust',      channels: 2, params: ['vmax_10m'],                       minStep: 0, maxStep: 24 },
  thunder:     { manifest: 'grib', file: 'thunder',   channels: 2, params: ['cape_ml', 'cin_ml', 'lpi'],       minStep: 0, maxStep: 12 },
  rotation:    { manifest: 'grib', file: 'rotation',  channels: 2, params: ['uh_max', 'uh_max_low', 'sdi_2'],  minStep: 1, maxStep: 12 },
  lightningfc: { manifest: 'grib', file: 'lpi',       channels: 2, params: ['lpi_max'],                        minStep: 1, maxStep: 12 },
  snowDepth:   { manifest: 'grib', file: 'snowdepth', channels: 2, params: ['h_snow'],                         minStep: 0, maxStep: 24 },
  snowFresh:   { manifest: 'grib', file: 'snowfresh', channels: 2, params: ['snow_gsp', 'snow_con', 'rho_snow'], minStep: 1, maxStep: 24 },
  precip:      { manifest: 'grib', file: 'precip',    channels: 1, params: ['tot_prec'],                       minStep: 0, maxStep: 27, fullRes: true, sequential: true, kind: 'precip' },
  // BW-7a: CAPE am Punkt (`/regenradar`, Event) — 12,65 MiB GRIB für EINE Zahl (V-BW-22).
  cape:        { manifest: 'grib', file: 'cape',      channels: 1, params: ['cape_ml'],                        minStep: 0, maxStep: 27, fullRes: true, kind: 'cape' },
});
export const FAMILY_KEYS = Object.freeze(Object.keys(FAMILIES));

/**
 * Extra families (`REPACK_EXTRA=1`): built in a SECOND pass, after the families above are published, and kept in their own
 * file `runs/<run>/repack-extra.json` — `repack.json` and `FAMILIES` stay as they are. `index.json` carries both.
 *   level   `{ lvt, lv }` of the new DWD tree (pressure in Pa, soil depth in m)
 *   model   DWD model, default `icon-d2`; another model has its own run and grid in the entry (`run`, `runAt`, `grid`)
 *   Every picture has an alpha channel: 0 = no value (never written as the value 0).
 * The client mirrors the keys (`REPACK_EXTRA_FAMILIES` in `src/sources/repackSource.ts`).
 */
const uvAt = (lv) => ({ channels: 4, params: ['u', 'v'], level: { lvt: 100, lv }, minStep: 0, maxStep: 12 });
export const EXTRA_FAMILIES = Object.freeze({
  clouds:  { file: 'clouds', channels: 4, params: ['clcl', 'clcm', 'clch'], minStep: 0, maxStep: 12 },
  wind850: { file: 'wind850', ...uvAt('85000') },
  wind700: { file: 'wind700', ...uvAt('70000') },
  wind500: { file: 'wind500', ...uvAt('50000') },
  // Soil moisture index at 9 cm and 81 cm; `mask` = SOILTYP, water/rock/ice stay empty.
  smi9:    { file: 'smi9', channels: 2, params: ['smi'], level: { lvt: 106, lv: '0.09' }, mask: 'soiltyp', minStep: 0, maxStep: 24 },
  smi81:   { file: 'smi81', channels: 2, params: ['smi'], level: { lvt: 106, lv: '0.81' }, mask: 'soiltyp', minStep: 0, maxStep: 24 },
  // Europe: ICON-EU comes later than ICON-D2 ⇒ its newest complete run, named in the entry and in the file name.
  relhum:  { file: 'relhum', channels: 2, params: ['relhum_2m'], model: 'icon-eu', minStep: 0, maxStep: 24 },
});
export const EXTRA_FAMILY_KEYS = Object.freeze(Object.keys(EXTRA_FAMILIES));
/** The extra families of a run, next to its `repack.json`. */
export const EXTRA_FILE = 'repack-extra.json';
/** Familien je Manifest. Seit BW-13 trägt nur noch `latest-grib.json` einen Abschnitt;
 *  `wind` hat `manifest: null` und kommt ausschließlich über `index.json`. */
export const familiesOf = (manifest) => FAMILY_KEYS.filter((f) => FAMILIES[f].manifest === manifest);
export const GRIB_FAMILIES = Object.freeze(familiesOf('grib'));

/**
 * Die Ref in der Bild-URL: `main` (LZ1/M2, audit/layer-ladezeit.md §4.2). Die
 * Pfade unter `runs/<lauf>/` sind inhaltlich unveränderlich (ein Schritt wird
 * genau einmal geschrieben, byte-gleich), deshalb darf die Branch-Ref sie
 * nennen — und überlebt damit den Force-Push des nächsten Publish am CDN
 * (24 h Edge-TTL), was die auf den Commit gepinnte URL nicht tat. Der Client
 * (`urlRef` in repackSource.ts) spiegelt die Regel; `verify:repack` prüft die
 * Gleichheit. Die gepinnte Form bleibt als Rückfall (404 direkt nach dem Push).
 */
export const URL_REF = 'main';
/** URL einer Schritt-Datei. DIE Regel — nirgends sonst zusammensetzen. */
export function stepUrl(section, file) {
  return `${section.base}@${URL_REF}/${section.path}/${file}`;
}
/** URL einer lauf-unabhängigen Datei (`hsurf`): ohne Lauf-Pfad. */
export function repoUrl(section, file) {
  return `${section.base}@${URL_REF}/${file}`;
}
/** Dieselben URLs, auf den Commit gepinnt (Rückfall; Warm-up beider Formen). */
export function stepUrlPinned(section, file) {
  return `${section.base}@${section.commit}/${section.path}/${file}`;
}
export function repoUrlPinned(section, file) {
  return `${section.base}@${section.commit}/${file}`;
}

/**
 * LZ1/M1 (audit/layer-ladezeit.md §4.3, V-LZ-1): alle URLs, die ein Warm-up
 * nach dem Publish einmal anfassen soll — Index, `hsurf`, jede Datei JEDER
 * Familie des jüngsten Laufs. In beiden Formen: `@main` (der Client seit LZ1)
 * und `@<commit>` (Clients mit altem Bundle, Rückfall). Reihenfolge: zuerst die
 * Schritte, die ein Klick JETZT braucht (kleine Schrittnummern), dann der Rest.
 */
export function warmUrlsFor(index, { pinned = true } = {}) {
  const runs = Array.isArray(index?.runs) ? index.runs : [];
  const newest = runs[0];
  if (!newest) return [];
  const commit = index.commit;
  const base = index.base ?? CDN_BASE;
  const urls = [`${base}@${URL_REF}/index.json`];
  const push = (rel) => {
    urls.push(`${base}@${URL_REF}/${rel}`);
    if (pinned && commit) urls.push(`${base}@${commit}/${rel}`);
  };
  if (typeof index.hsurf === 'string') push(index.hsurf);
  const perStep = new Map();
  for (const fam of FAMILY_KEYS) {
    const sec = newest[fam];
    if (!sec || !Array.isArray(sec.steps)) continue;
    for (const s of sec.steps) {
      if (!s || typeof s.file !== 'string') continue;
      const k = Number.isInteger(s.step) ? s.step : 999;
      if (!perStep.has(k)) perStep.set(k, []);
      perStep.get(k).push(`${newest.path}/${s.file}`);
    }
  }
  for (const k of [...perStep.keys()].sort((a, b) => a - b)) for (const rel of perStep.get(k)) push(rel);
  return urls;
}

/** `Accept-Encoding` wie Chrome — jsDelivr hält je Kodierungsvariante einen
 *  eigenen Cache-Eintrag (`Vary: Accept-Encoding`, V-LZ-10); ohne den Header
 *  füllte das Warm-up eine Variante, die kein Browser liest. */
export const WARM_ACCEPT_ENCODING = 'gzip, deflate, br, zstd';

/**
 * Fasst jede URL einmal an (Body wird gelesen, damit der Eintrag vollständig
 * ist). Nie fatal: ein Fehler ist nur ein nicht gewärmter Eintrag. Gibt eine
 * Zählung zurück (HIT/MISS/Fehler/ms), die der Publisher protokolliert.
 * Ein 404 unter `@main` wird gepurgt, damit jsDelivr die Antwort nicht festhält
 * (§28.9), und einmal wiederholt (`purgeOn404: false` lässt das aus — Trockenlauf).
 *
 * AP12a (E-F-1, V-FI-5, additiv — ohne die neuen Optionen verhält es sich wie bisher):
 * jsDelivr antwortet vorübergehend mit **403 nach 1–8 s** statt 200 oder 404, und ein
 * Abruf kann in die Frist laufen. Beides ist ein NICHT gewärmter Eintrag: gezählt als
 * `forbidden` bzw. `timeout` (beide Teil von `failed`, nie von `ok`). Mit `retries > 0`
 * werden 403, Fristablauf, 5xx und Netzfehler mit exponentiellem Abstand wiederholt
 * (`backoffMs · 2^k`); `recovered` zählt, was danach doch kam, `retried` die
 * Wiederholungen. `deadlineMs` begrenzt die Wandzeit (Job-Budget): was bis dahin nicht
 * begonnen wurde, steht in `skipped`, eine Wiederholung über die Frist hinaus entfällt.
 */
export async function warmCdnFiles(urls, {
  concurrency = 8, timeoutMs = 25_000, fetchImpl = fetch, log = () => {},
  retries = 0, backoffMs = 2_000, deadlineMs = Infinity, purgeOn404 = true, sleepImpl = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
  const stat = { total: urls.length, ok: 0, hit: 0, miss: 0, notFound: 0, failed: 0, bytes: 0, ms: 0, forbidden: 0, timeout: 0, retried: 0, recovered: 0, skipped: 0 };
  const t0 = Date.now();
  const left = () => (Number.isFinite(deadlineMs) ? deadlineMs - (Date.now() - t0) : Infinity);
  let next = 0;
  // Ein Versuch: 'ok' | '404' | '403' | 'timeout' | 'http' (anderer Status) | 'net' (Netzfehler)
  const attempt = async (url) => {
    const ctl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, Math.max(1, Math.min(timeoutMs, left())));
    try {
      const res = await fetchImpl(url, { headers: { 'accept-encoding': WARM_ACCEPT_ENCODING }, signal: ctl.signal });
      const body = await res.arrayBuffer();
      if (res.status === 404) return { kind: '404' };
      if (res.status === 403) return { kind: '403' };
      if (!res.ok) return { kind: 'http', status: res.status };
      const xc = (res.headers.get('x-cache') || '').toUpperCase();
      return { kind: 'ok', bytes: body.byteLength, hit: xc.includes('HIT') };
    } catch (e) {
      if (timedOut) return { kind: 'timeout' };
      log(`  warm ${url.slice(-48)}: ${e?.name || e}`);
      return { kind: 'net' };
    } finally {
      clearTimeout(timer);
    }
  };
  const one = async (url) => {
    let purged = false;
    for (let k = 0; ; k++) {
      const r = await attempt(url);
      if (r.kind === 'ok') {
        stat.ok++; stat.bytes += r.bytes;
        if (r.hit) stat.hit++; else stat.miss++;
        if (k > 0) stat.recovered++;
        return;
      }
      if (r.kind === '404') {
        if (!purged && purgeOn404 && url.includes(`@${URL_REF}/`) && left() > 8_000) {
          purged = true;
          stat.notFound++;
          try { await fetchImpl(purgeUrlOf(url), { signal: AbortSignal.timeout(timeoutMs) }); } catch { /* nur ein Versuch */ }
          await sleepImpl(8_000);
          const again = await attempt(url);
          if (again.kind === 'ok') { stat.ok++; stat.bytes += again.bytes; if (again.hit) stat.hit++; else stat.miss++; return; }
          if (again.kind === '404') { stat.notFound++; return; }
          stat.failed++;
          if (again.kind === '403') stat.forbidden++;
          if (again.kind === 'timeout') stat.timeout++;
          return;
        }
        stat.notFound++;
        return;
      }
      const retryable = r.kind === '403' || r.kind === 'timeout' || r.kind === 'net' || (r.kind === 'http' && r.status >= 500);
      const wait = backoffMs * 2 ** k;
      if (retryable && k < retries && left() > wait + 1_000) {
        stat.retried++;
        await sleepImpl(wait);
        continue;
      }
      stat.failed++;
      if (r.kind === '403') stat.forbidden++;
      if (r.kind === 'timeout') stat.timeout++;
      return;
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, async () => {
    while (next < urls.length) {
      const url = urls[next++];
      if (left() <= 0) { stat.skipped++; continue; }
      await one(url);
    }
  }));
  stat.ms = Date.now() - t0;
  return stat;
}

/**
 * Der Eintrag, den `index.json` je Lauf führt — die Producer-Ausgabe
 * (`repack.json`) ohne die Felder, die nur den Producer angehen.
 */
export function indexEntry(runManifest, extra = null) {
  const m = runManifest;
  const entry = {
    run: m.run,
    runAt: m.runAt,
    path: `${RUNS_DIR}/${m.run}`,
    targetWidth: m.targetWidth,
    grid: m.grid,
  };
  // Jede Familie, die der Producer abgelegt hat — und nur die (BW-6b: generisch
  // über FAMILY_KEYS statt `wind`/`temp` wörtlich).
  for (const f of FAMILY_KEYS) if (m[f]) entry[f] = m[f];
  if (m.missing) entry.missing = m.missing;
  for (const f of EXTRA_FAMILY_KEYS) if (extra?.run === m.run && extra[f]) entry[f] = extra[f];
  return entry;
}

/**
 * Baut den Manifest-Abschnitt für eine Familie ODER eine Liste von Familien aus
 * einem Index-Eintrag.
 *
 * `GRIB_FAMILIES` → `latest-grib.json`, dort alle
 * in EINEM Abschnitt (gleicher Lauf, gleicher Commit, gleiches Gitter). Jedes
 * Manifest bekommt nur seine eigenen Familien: das Wind-Manifest trägt keine
 * Temperatur-Normierung und umgekehrt. Die vier Wind-Normierungswerte stehen JE
 * SCHRITT — ohne sie ist das Bild bedeutungslos, und sie ändern sich mit jedem
 * Schritt (`buildWindRgba` normiert je Frame).
 *
 * Fehlt eine der gewünschten Familien im Eintrag, fehlt sie im Abschnitt — der
 * Client nimmt für sie GRIB. Kein Abschnitt gibt es erst, wenn KEINE da ist.
 */
export function sectionFor(entry, family, commit, base = CDN_BASE) {
  if (!entry || !commit) return null;
  const wanted = Array.isArray(family) ? family : [family];
  const present = wanted.filter((f) => {
    const fam = entry[f];
    return fam && Array.isArray(fam.steps) && fam.steps.length > 0;
  });
  if (present.length === 0) return null;
  const section = {
    schema: SCHEMA,
    base,
    commit,
    run: entry.run,
    runAt: entry.runAt,
    path: entry.path,
    targetWidth: entry.targetWidth,
    grid: entry.grid,
  };
  for (const f of present) section[f] = entry[f];
  return section;
}

/**
 * Wählt aus einem gelesenen `index.json` den Abschnitt für GENAU diesen Lauf.
 * Gibt `null` zurück, wenn der Index den Lauf (noch) nicht führt — der Aufrufer
 * lässt den Abschnitt dann weg, statt einen älteren stehen zu lassen.
 */
export function pickForRun(index, run, family, base = CDN_BASE) {
  if (!index || !Array.isArray(index.runs) || !index.commit) return null;
  const entry = index.runs.find((r) => r.run === run);
  if (!entry) return null;
  return sectionFor(entry, family, index.commit, base);
}

/**
 * Holt den Index und liefert den Abschnitt — oder `null` bei JEDEM Problem
 * (Netz, 404, kaputtes JSON, Lauf fehlt). Ein fehlender Repack-Abschnitt ist
 * kein Fehler, sondern der Normalfall vor dem ersten Producer-Lauf: der Client
 * nimmt dann den GRIB-Pfad. Deshalb wirft diese Funktion nie.
 *
 * `REPACK_INDEX_URL=''` schaltet den Abschnitt ab (Kill-Switch für den Cron).
 */
export async function fetchIndex(opts = {}) {
  const url = opts.indexUrl ?? process.env.REPACK_INDEX_URL ?? INDEX_URL;
  if (!url) return { ok: false, index: null, note: 'Repack-Abschnitt abgeschaltet (REPACK_INDEX_URL leer)' };

  // Ein zweiter Versuch, und zwar NUR bei Netzfehlern und 5xx.
  // Gemessen am 2026-08-23 auf der Entwicklungsmaschine: `raw.githubusercontent.com`
  // lief zweimal binnen zehn Minuten in `UND_ERR_CONNECT_TIMEOUT` (185.199.108.133:443),
  // während derselbe Abruf davor und danach in unter einer Sekunde durchging.
  // Ohne Wiederholung kostet so ein Aussetzer keinen Fehler — `carryRepack` (3)
  // behält den bestehenden Abschnitt —, aber einen ganzen Cron-Takt (~15 min),
  // bis ein NEUER Lauf seinen Abschnitt bekommt.
  // Bei 404 wird NICHT wiederholt: „noch nicht abgelegt" ist eine Antwort, keine
  // Störung; Wiederholen machte den Cron nur langsamer.
  const attempts = opts.attempts ?? 2;
  let note = 'Index nicht lesbar';
  for (let i = 1; i <= attempts; i++) {
    try {
      const signal = AbortSignal.timeout ? AbortSignal.timeout(opts.timeoutMs ?? 10_000) : undefined;
      const res = await fetch(url, { signal, cache: 'no-store' });
      if (!res.ok) {
        note = `Index HTTP ${res.status}`;
        if (res.status < 500 || i === attempts) return { ok: false, index: null, note };
      } else {
        const index = JSON.parse(await res.text());
        return { ok: true, index, note: `Daten-Repo führt [${(index.runs ?? []).map((r) => r.run).join(', ') || '—'}] @ ${String(index.commit).slice(0, 7)}` };
      }
    } catch (e) {
      note = `Index nicht lesbar (${e.message})`;
      if (i === attempts) return { ok: false, index: null, note };
    }
    note += ` · Versuch ${i}/${attempts}`;
    await new Promise((r) => setTimeout(r, opts.retryMs ?? 1500));
  }
  return { ok: false, index: null, note };
}

/**
 * Purgt `index.json` auf jsDelivr und prüft nach, ob das CDN danach den
 * erwarteten Commit liefert — bis zu `attempts` Mal (BW-9, §28.4).
 *
 * Warum nachprüfen statt nur purgen: 4 s nach einem Push löste jsDelivr `main`
 * noch auf den alten HEAD auf (GitHub-Propagation), nach 2:39 min auf den
 * neuen. Ein Purge zur falschen Sekunde wäre wirkungslos und niemand sähe es —
 * der Client läse bis zu 12 h den alten Index. Deshalb: purgen, lesen,
 * vergleichen, notfalls warten und wiederholen. Wirft nie: ein missglückter
 * Purge kostet Frische, keine Korrektheit (der Cron-Weg trägt den Abschnitt
 * weiterhin, und ein alter Index nennt höchstens einen älteren Lauf, den die
 * Anti-Drift-Regel im Client verwirft).
 */
export async function purgeIndexUntilFresh({ commit, url = INDEX_CDN_URL, ...rest } = {}) {
  const r = await purgeUntilFresh({
    url, ...rest,
    check: async (res) => {
      const idx = res.ok ? await res.json().catch(() => null) : null;
      const got = idx?.commit ?? null;
      return { fresh: got === commit, seen: `CDN-Index @ ${got ? got.slice(0, 7) : '—'}` };
    },
  });
  return r.fresh ? r : { ...r, note: `${r.note} — erwartet ${commit.slice(0, 7)}; der Cron-Weg trägt den Abschnitt weiter` };
}

/**
 * Die Schleife hinter `purgeIndexUntilFresh`, für JEDE veränderliche Datei (AP12a: auch
 * `point/<lauf>/run.json`, das je Stufe gemergt und beschnitten wird, V-FI-1): purgen,
 * lesen, `check(res)` fragen, notfalls warten und wiederholen. `check` liefert
 * `{ fresh, seen }`. `dryRun` schickt KEINEN Purge (nur das Lesen) — der Purge gegen das
 * echte CDN ist eine Produktionshandlung. Wirft nie.
 */
export async function purgeUntilFresh({ url, check, attempts = 3, waitMs = 20_000, firstWaitMs = 8_000, fetchImpl = fetch, log = () => {}, dryRun = false, timeoutMs = 0, sleepImpl = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let note = '';
  // `timeoutMs > 0`: Frist je Abruf (AP12a — ein hängendes CDN darf den Publish-Schritt nicht bis
  // zum Job-Timeout halten). 0 = wie bisher ohne Frist (Kartenlinie unverändert).
  const init = () => (timeoutMs > 0 ? { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) } : { cache: 'no-store' });
  if (firstWaitMs > 0) await sleepImpl(firstWaitMs);
  for (let i = 1; i <= attempts; i++) {
    try {
      let status = 'kein Purge (Trockenlauf)';
      if (!dryRun) {
        const p = await fetchImpl(purgeUrlOf(url), init());
        const body = p.ok ? await p.json().catch(() => null) : null;
        status = body?.status ?? `HTTP ${p.status}`;
      }
      const res = await fetchImpl(url, init());
      const c = await check(res);
      note = `Purge ${i}/${attempts}: ${status} · ${c.seen}`;
      log(note);
      if (c.fresh) return { fresh: true, attempts: i, note };
    } catch (e) {
      note = `Purge ${i}/${attempts} fehlgeschlagen: ${e.message}`;
      log(note);
    }
    if (i < attempts) await sleepImpl(waitMs);
  }
  return { fresh: false, attempts, note };
}

/** Index holen und gleich den Abschnitt für EINEN Lauf ziehen. */
export async function fetchSection(run, family, opts = {}) {
  const base = opts.base ?? process.env.REPACK_CDN_BASE ?? CDN_BASE;
  const r = await fetchIndex(opts);
  if (!r.ok) return { ok: false, section: null, note: r.note };
  const section = pickForRun(r.index, run, family, base);
  const fams = Array.isArray(family) ? family : [family];
  return {
    ok: true,
    section,
    note: section
      ? `Lauf ${run} im Daten-Repo (${fams.filter((f) => section[f]).map((f) => `${f} ${section[f].steps.length}`).join(' · ')}, Commit ${r.index.commit.slice(0, 7)})`
      : `Daten-Repo führt Lauf ${run} noch nicht — ${r.note}`,
  };
}

/**
 * Was der Abschnitt im neu geschriebenen Manifest sein soll — DIE Entscheidung,
 * einmal, für beide Warm-Skripte. Rein, damit `verify:repack` sie netzfrei
 * durchspielen kann.
 *
 * Drei Fälle, und der dritte ist der, den man leicht falsch macht:
 *   1. Index gelesen, führt den Lauf   → nimm ihn.
 *   2. Index gelesen, führt ihn NICHT  → weglassen. Der Producer hinkt hinterher,
 *      der Client nimmt für diesen Lauf GRIB. Ein alter Abschnitt wäre hier eine
 *      Falschaussage über die Gültigkeitszeit jedes Frames.
 *   3. Index NICHT lesbar (Netz, 404)  → den bestehenden Abschnitt behalten,
 *      aber nur wenn er zu DIESEM Lauf gehört. Ihn wegen eines Netzfehlers
 *      fallen zu lassen, würde bei jedem Aussetzer einen Commit auslösen und
 *      die Besucher grundlos auf GRIB zurückwerfen — die Bilder liegen ja noch
 *      (der SHA ist unveränderlich).
 */
export function carryRepack(existing, run, fetched) {
  if (fetched?.ok) return fetched.section ?? null;
  const prev = existing?.repack;
  return prev && prev.run === run ? prev : null;
}

/**
 * Gleichheit zweier Abschnitte — Lauf und Schrittzahl JEDER Familie sind die
 * Anker. **Der Commit-SHA ist bewusst NICHT dabei** (BW-12, `audit/bandbreite.md`
 * §31.9).
 *
 * Warum: der Repack-Batch rechnet stündlich neu (V-BW-38) und pusht das Ergebnis
 * als neuen Commit — die Bilder sind dabei byte-gleich (BW-1-Determinismus,
 * gemessen). Zählte der SHA als Änderung, legte jeder Warm-Cron das Manifest um,
 * committete es ins Site-Repo und löste einen vollen Netlify-Build aus, dessen
 * einziger Inhalt ein anderer Hex-String ist. Gemessen am 2026-09-03: die zwei
 * Wind-Manifeste 22:15:34 und 23:38:01 unterschieden sich in `updatedAt` und
 * `commit` — sonst in nichts. Ein Drittel der ~31 Deploys/Tag entstand so.
 *
 * Warum das gefahrlos ist: die URLs des Abschnitts sind commit-gepinnt und
 * damit unveränderlich — ein älterer SHA zeigt weiter auf dieselben Bytes. Genau
 * darauf verlässt sich `carryRepack` Fall 3 seit BW-3 („die Bilder liegen ja
 * noch, der SHA ist unveränderlich"); hier gilt dieselbe Annahme, nur länger:
 * bis zum nächsten Lauf, also höchstens ~3 h. Nachgemessen am 2026-09-04:
 * `@0626976…/runs/2026090321/wind-000.png` lieferte 200 und exakt dieselbe
 * Bytezahl wie derselbe Pfad unter dem neuen SHA, obwohl `0626976` im
 * (bei jedem Publish gestutzten) Verlauf des Daten-Repos nicht mehr erreichbar ist.
 *
 * Was weiterhin als Änderung zählt und deshalb umlegt: ein anderer Lauf und
 * jede geänderte Schrittzahl — also jeder Fall, in dem der Abschnitt dem Client
 * etwas ANDERES sagt.
 */
export function sameSection(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  const n = (s) => FAMILY_KEYS.map((f) => s[f]?.steps?.length ?? 0).join('/');
  return a.run === b.run && n(a) === n(b);
}
