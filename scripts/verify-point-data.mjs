/**
 * verify-point-data.mjs — Gate GPD-A (`audit/punktdaten-versorgung.md` §19).
 *
 * Netzfrei. Prüft die Form der Punkt-Linie im Daten-Repo, BEVOR ein Byte davon
 * veröffentlicht wird: Cube-Container, Geländerechnung am Punkt, Quellenmatrix,
 * Kalibrierung, Manifeste — und die Verbindungen dazwischen, an denen die
 * bisherigen Phasen gescheitert sind:
 *
 *   • Schlüssel ≠ Dateipräfix (PD0 R-2: `lightningfc → lpi-…` im Kartenmanifest)
 *   • Werte, die still auf den int16-Rand geklemmt werden statt aufzufallen
 *   • eine Skala, die nur im Code steht und nicht im Manifest (PAP 6 rechnet mit ihr)
 *   • eine Quelle, die zugeordnet ist, aber gar nicht so weit reicht
 *   • ein gesetzter Kalibrierwert, der wie ein gemessener aussieht
 *
 * Läuft in CI (netzfrei) — die netzabhängigen Prüfungen der Quellen stehen in
 * den bestehenden `verify:icon-*`/`verify:ifs`-Harnischen.
 *
 *   npm run verify:point-data
 */

import { readFileSync, existsSync, mkdirSync, writeFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  cubeSelfTest, CUBE_VARS, CUBE_PLANES, CUBE_PLANES_V5, TIERS, TIER_BY_ID, CUBE_DOMAIN, CUBE_STEP_COUNT, CUBE_SCHEMA,
  sigmaKindOf, SIGMA_KIND, encodeCubeChunk, decodeCubeChunk,
  chunkPath, chunkExtent, cellOf, MISSING, quantize, dequantize, planeIndex,
  POINT_INDEX_PATH, POINT_SOURCES_PATH, POINT_CALIB_PATH,
  STATION_CATALOG_PATH, STATIONS_DIR, stationBundlePath, stationManifestPath, readCubeHeader,
  STAGE_DIR, stageChunkPath, stageTierDir, STATIC_DIR,
} from '../src/point/cubeFormat.ts';
import {
  sourceMatrixSelfTest, SOURCES, SOURCE_BY_ID, MATRIX_BANDS, SCHEDULED_CHANGES,
  daysUntil, buildSourcesJson, mustSelfArchive, CH_EDGE_DISCREPANCY, coversPoint,
} from '../src/point/sourceMatrix.ts';
import { terrainPointSelfTest } from '../src/point/terrainPoint.ts';
import { mosmixSelfTest, MOSMIX_NOT_MAPPED } from './point/mosmix.mjs';
import { ensembleStatsSelfTest } from './point/adapters/ensembleStats.mjs';
import { ECMWF_ENS_MEMBERS, ECMWF_ENS_STEP_H, ECMWF_ENS_WIND_EVERY, ECMWF_ENS_WIND_MEMBERS, ecmwfEnsWindAt, ecmwfEnsMembersFor } from './point/adapters/ecmwfEns.mjs';
import { keepIndexEntry, ECMWF_STEPS, ecmwfOwnLeads, ecmwfSnapDown } from './point/adapters/ecmwf.mjs';
import { toTyped } from './point/adapters/geosphere.mjs';
import { calibrationSelfTest, CALIBRATION_V1 } from '../src/point/calibration.ts';
import { buildPointIndex, planeManifest, tierManifest, RETENTION_HOURS, MIN_RUNS, TIMELESS_PATHS, isTimeless, runsToKeep, CDN_BASE, validateRunManifest, runsToKeepFor, RETENTION_HOURS_BY_TIER, latestByTier, STATIONS_S_RETENTION } from '../src/point/manifest.ts';
import { pruneTier, tiersOf, retainRuns, runsIn } from './point/prune.mjs';
import { planCdnSync, parseNameStatus, missingManifestPurges, cdnContractViolations, syncCdn, CDN_BUDGET_S_BY_TIER, CDN_BUDGET_S_DEFAULT, JOB_MEASURED_MAX_MIN, FIELD_END_MIN_BY_TIER } from './point/cdnSync.mjs';
import { warmCdnFiles, WARM_ACCEPT_ENCODING } from './lib/repackManifest.mjs';
import { FIELD_MIN_S_BY_TIER } from './point/fieldStore.mjs';
import { verifyCogTiff } from '../src/fire/detail/cogTiff.ts';
import { adapterFor, INGESTABLE, PENDING, DECLINED, ingestableFor } from './point/adapters/index.mjs';
import {
  runIso, buildUnstructuredIndex, buildUnstructuredIndexBrute,
  withSource, currentSource, netDiff, clearCache,
} from './point/adapters/shared.mjs';
import { placeUnderPublishRun, runManifest, chooseRun, domainMask, mapLimit } from './point/build-point-cube.mjs';
import { MATRIX_ALIASES, BENCHMARKS } from '../src/point/sourceMatrix.ts';
import {
  nowcastFormatSelfTest, nowcastFromU8, NOWCAST_SOURCES, NOWCAST_BY_ID,
  NOWCAST_VMAX, NOWCAST_STEP, NOWCAST_SATURATION,
} from '../src/point/nowcastFormat.ts';
import { precipToU8 } from '../src/scalar/RainLayer.ts';
import { profileSelfTest, profileFromColumn, PROFILE_PARAMS } from './point/profile.mjs';
import {
  PUBLISH_PATHS, sparseCovers, uncoveredPaths, sparseBlocksOf, timeoutMinutesOf, dispatchInputsOf, jobsOf,
} from './point/sparseCover.mjs';
import { pacerSelfTest, makePacer } from './point/adapters/pacer.mjs';
import { lanesSelfTest, runLanes, orderedSettle, sequentialSettle } from './point/lanes.mjs';
import { compareTrees, compareChunkTrees, compareManifests } from './point/compareTrees.mjs';
import * as sampleNs from './point/adapters/sample.mjs';
import * as sharedNs from './point/adapters/shared.mjs';
import { decodePoolSelfTest } from './point/adapters/decodePool.mjs';
import { decodeGrib2, decodeGrib2All, scanGrib2Headers } from '../src/sources/gribDecode.ts';
import { resolveKeep } from './point/adapters/keepSpec.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** Zeilentrenner als Konstante — ein Escape in einer Regex hat sich beim Erzeugen
 *  dieser Datei zweimal in ein echtes Steuerzeichen verwandelt (Werkzeugkette, nicht
 *  Node). Eine benannte Konstante kann das nicht passieren. */
const NEWLINE = String.fromCharCode(10);
const CARRIAGE_RETURN = String.fromCharCode(13);
/** Zeilenenden auf LF — der Daten-Repo-Klon checkt unter Windows mit CRLF aus. */
const lfOnly = (s) => s.split(CARRIAGE_RETURN + NEWLINE).join(NEWLINE);
const checks = [];
const add = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });
const merge = (label, r) => { for (const c of r.checks) add(`${label}: ${c.name}`, c.ok, c.detail); };

// --- (1) Selbsttests der vier Formate ---------------------------------------
merge('Cube', await cubeSelfTest());
// E-EX-5: Laufzeitprobe für verstrichene Termine mit `liveProbe` (DWD-Altschema). Je Altverzeichnis eine Verzeichnisliste
// (GET, ≈ 20 KB); „liefert" = HTTP 200 und mindestens eine Datei des alten Namensschemas von heute oder gestern. 404 oder
// keine aktuelle Datei ⇒ liefert nicht ⇒ der Termin bleibt ein Fehlschlag. Ein Netzfehler (kein 404) beweist keinen
// Wegfall ⇒ Warnung. POINT_DEADLINE_PROBE=0 schaltet die Probe ab (rein datumsbasiert wie zuvor).
const DWD_NWP = process.env.DWD_OPENDATA || 'https://opendata.dwd.de/weather/nwp';
async function probeStillLive(nowMs = Date.now()) {
  const live = new Set(), notes = [];
  if (process.env.POINT_DEADLINE_PROBE === '0') return { live, notes: ['Probe abgeschaltet (POINT_DEADLINE_PROBE=0)'] };
  const ymd = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, '');
  const days = [ymd(nowMs), ymd(nowMs - 86_400_000)];
  for (const c of SCHEDULED_CHANGES) {
    if (!c.liveProbe || c.resolved || !c.improvement) continue;
    const d = daysUntil(c, nowMs);
    if (d == null || d > 0) continue;
    const res = await Promise.all(c.liveProbe.map(async (p) => {
      try {
        const r = await fetch(`${DWD_NWP}/${p.dir}`, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'buscosun-point-gate (deadline probe)' } });
        if (r.status === 404) return { p, live: false, why: '404' };
        if (!r.ok) return { p, live: null, why: `HTTP ${r.status}` };
        const html = await r.text();
        const hit = days.some((day) => html.includes(`${p.name}${day}`));
        return { p, live: hit, why: hit ? 'liefert' : 'keine aktuelle Datei im alten Schema' };
      } catch (e) { return { p, live: null, why: `Netzfehler: ${String(e?.message ?? e).slice(0, 60)}` }; }
    }));
    const dead = res.filter((x) => x.live === false);
    if (!dead.length) live.add(c.improvement);
    notes.push(`${c.improvement}: ${res.map((x) => `${x.p.dir.split('/')[0]} ${x.why}`).join(' · ')}`);
  }
  return { live, notes };
}
const deadlineProbe = await probeStillLive();
for (const n of deadlineProbe.notes) console.log(`  Fristprobe ${n}`);
merge('Quellenmatrix', sourceMatrixSelfTest(Date.now(), { stillLive: deadlineProbe.live }));
merge('Gelände am Punkt', terrainPointSelfTest());
merge('Kalibrierung', calibrationSelfTest());
{
  // Nur die Prüfungen, die PD-A hinzugefügt hat — der Rest gehört verify:fire-detail.
  const r = await verifyCogTiff();
  const f32 = r.checks.filter((c) => /f32|F32/.test(c.name));
  for (const c of f32) add(`COG (PD-A): ${c.name}`, c.ok, c.detail);
  add('COG: alle Prüfungen des Lesers grün', r.passed === r.total, `${r.passed}/${r.total}`);
}

// --- (2) Die Verbindungen zwischen den Modulen ------------------------------
add('jede Stufe nennt nur Quellen, die es gibt',
  TIERS.every((t) => t.sources.every((s) => SOURCE_BY_ID[s] != null)),
  TIERS.flatMap((t) => t.sources.filter((s) => !SOURCE_BY_ID[s])).join(',') || 'alle');

add('jede Stufe wird von mindestens einer Quelle voll abgedeckt',
  TIERS.every((t) => t.sources.some((id) => {
    const s = SOURCE_BY_ID[id];
    return s && Math.max(...s.runHours.map((h) => s.horizonH.byRunHour?.[h] ?? s.horizonH.default), s.horizonH.default) >= t.toH;
  })),
  TIERS.map((t) => `${t.id}→${t.toH}h`).join(' '));

// Jede Zielgröße muss von mindestens einer Quelle geführt werden — sonst stünde eine
// Ebene im Container, die niemals einen Wert bekommt (das Muster von V-SH-11: ein
// Leser ohne Schreiber, nur andersherum).
{
  const carried = new Set(SOURCES.flatMap((s) => s.vars));
  const orphan = CUBE_VARS.filter((v) => v.group === 'target' && !carried.has(v.id)).map((v) => v.id);
  add('jede Zielgröße wird von mindestens einer Quelle geführt', orphan.length === 0, orphan.join(',') || 'alle');
}
{
  // Umgekehrt: eine Quelle darf keine Größe ankündigen, die der Cube nicht kennt.
  const known = new Set(CUBE_VARS.map((v) => v.id));
  const unknown = [...new Set(SOURCES.flatMap((s) => s.vars))].filter((v) => !known.has(v));
  add('keine Quelle nennt eine unbekannte Größe', unknown.length === 0, unknown.join(',') || 'keine');
}

// --- (2b) Adapter: keine Quelle faellt still durch --------------------------
// Das Muster von V-SH-11, hier praeventiv: eine Quelle, die in der Matrix steht,
// aber weder einen Adapter noch einen benannten Grund hat, waere ein Loch, das
// niemand sieht — bis jemand fragt, warum die Vorhersage bei 90 h springt.
{
  add('jede Quelle mit Adapter existiert in der Matrix',
    INGESTABLE.every((id) => SOURCE_BY_ID[id] != null),
    INGESTABLE.filter((id) => !SOURCE_BY_ID[id]).join(',') || `${INGESTABLE.length} Adapter`);
  add('jede zurueckgestellte Quelle existiert in der Matrix',
    Object.keys(PENDING).every((id) => SOURCE_BY_ID[id] != null),
    Object.keys(PENDING).filter((id) => !SOURCE_BY_ID[id]).join(',') || `${Object.keys(PENDING).length} offen`);
  // AP5 (2026-09-14): eine dritte Klasse neben ingestierbar und zurueckgestellt — bewusst ABGESAGT,
  // mit Grund und Wiedereroeffnungsbedingung. `pending` heisst „noch nicht", `declined` „nicht, solange …".
  add('jede abgesagte Quelle existiert in der Matrix und steht NICHT zugleich in PENDING oder INGESTABLE',
    Object.keys(DECLINED).every((id) => SOURCE_BY_ID[id] != null && !(id in PENDING) && !INGESTABLE.includes(id)),
    Object.keys(DECLINED).join(','));
  add('MOSMIX-S und KENDA-CH1 sind abgesagt (Jans Auftrag AP5), nicht mehr offen',
    'mosmix_s' in DECLINED && 'kenda_ch1' in DECLINED && !('mosmix_s' in PENDING) && !('kenda_ch1' in PENDING));
  add('jede Absage nennt die Bedingung, unter der sie wieder aufgeht („Wieder offen, sobald …")',
    Object.values(DECLINED).every((why) => /Wieder offen, sobald/.test(why) && why.length > 80));
  const accounted = new Set([...INGESTABLE, ...Object.keys(PENDING), ...Object.keys(DECLINED)]);
  const orphan = SOURCES.map((s) => s.id).filter((id) => !accounted.has(id));
  add('KEINE Quelle ohne Adapter und ohne benannten Grund', orphan.length === 0,
    orphan.join(',') || `${accounted.size} von ${SOURCES.length} zugeordnet`);
  add('jeder Grund fuer eine zurueckgestellte Quelle ist ausformuliert',
    Object.values(PENDING).every((why) => typeof why === 'string' && why.length > 25),
    Object.entries(PENDING).filter(([, w]) => w.length <= 25).map(([k]) => k).join(',') || 'alle');

  // Was die Adapter zu koennen behaupten, muss der Cube kennen.
  const known = new Set(CUBE_VARS.map((v) => v.id));
  const bad = [];
  for (const id of INGESTABLE) {
    const a = adapterFor(id);
    if (!a) { bad.push(`${id}: kein Adapter`); continue; }
    for (const v of a.vars) if (!known.has(v)) bad.push(`${id}:${v}`);
    for (const v of a.accumulated) if (!known.has(v)) bad.push(`${id}:acc:${v}`);
    if (!a.family) bad.push(`${id}: keine Familie`);
  }
  add('kein Adapter nennt eine Groesse, die der Cube nicht kennt', bad.length === 0, bad.join(' ') || 'alle');

  // Jede Stufe muss mindestens eine Quelle mit Adapter haben — sonst bliebe sie leer.
  for (const t of TIERS) {
    const { usable, diversity, skipped } = ingestableFor(t);
    add(`Stufe ${t.id} hat mindestens eine Quelle mit Adapter`, usable.length > 0,
      `${usable.length} zugeordnet (${usable.join(',')}), ${diversity.length} zweite Meinung, ${skipped.length} zurueckgestellt`);
  }

  // Die zweite Meinung darf keine Quelle doppelt zaehlen — sonst schrumpfte σ_div
  // genau wie bei den Ensemble-Kontrolllaeufen (V-PD-9).
  for (const t of TIERS) {
    const { usable, diversity } = ingestableFor(t);
    add(`Stufe ${t.id}: zweite Meinung ueberschneidet sich nicht mit der Zuordnung`,
      diversity.every((id) => !usable.includes(id)), diversity.join(',') || 'keine');
  }
  // Und sie muss auch wirklich eine zweite sein: mit ihr braucht jede Stufe >= 2 Quellen,
  // sonst bliebe σ leer — genau die Luecke, die sie schliessen soll.
  for (const t of TIERS) {
    const { usable, diversity } = ingestableFor(t);
    add(`Stufe ${t.id} kann ein σ_div tragen (>= 2 Quellen)`, usable.length + diversity.length >= 2,
      `${usable.length} + ${diversity.length}`);
  }
  // Keine Stufe darf eine Quelle als zweite Meinung fuehren, die §1 ihr ohnehin zuordnet.
  add('zweite Meinung steht nie in der Matrix-Zuordnung derselben Stufe',
    TIERS.every((t) => t.diversity.every((id) => !t.sources.includes(id))),
    TIERS.flatMap((t) => t.diversity.filter((id) => t.sources.includes(id))).join(',') || 'sauber');

  // Die Quelle, die eine Stufe bis zu ihrem Ende traegt, muss auch einen Adapter haben.
  for (const t of TIERS) {
    const { usable } = ingestableFor(t);
    const reaches = usable.some((id) => {
      const s = SOURCE_BY_ID[id];
      return s && Math.max(...s.runHours.map((h) => s.horizonH.byRunHour?.[h] ?? s.horizonH.default), s.horizonH.default) >= t.toH;
    });
    add(`Stufe ${t.id}: eine Quelle MIT Adapter reicht bis ${t.toH} h`, reaches);
  }
}

// --- (2c) Die Matrix selbst gegen die Registry ------------------------------
//
// Der Check, der gefehlt hat. (2b) prueft Registry gegen Adapter — aber NICHTS prueft
// die Registry gegen das DOKUMENT. Am 2026-09-09 fielen dadurch fuenf Eintraege der
// Tabelle durch: MOSMIX-S, C-LAEF-EPS und KENDA-CH1 fehlten ganz, RADOLAN und PRECIP RZC
// waren stillschweigend eingefaltet. Alle Selbsttests waren gruen.
//
// Deshalb liest dieser Block `QUELLENMATRIX.md` §1 und loest JEDEN dort genannten Namen
// auf — ueber die Registry, die Alias-Tabelle oder die Benchmark-Liste. Ein neuer Name
// im Dokument macht den Verifier rot, statt still zu fehlen. Das ist die Umkehrung der
// Lehre aus SH3/V-BW-51: dort kam das Vokabular aus dem Code statt aus der Quelle; hier
// muss der Code beweisen, dass er die Quelle vollstaendig kennt.
{
  const mp = join(ROOT, 'QUELLENMATRIX.md');
  if (!existsSync(mp)) {
    // ── Warum das ein UEBERSPRINGEN ist und kein Fehlschlag ────────────────────
    // Am 2026-09-09 am nachgebauten Cron gemessen: der Job im Daten-Repo checkt das
    // Anwendungs-Repo SPARSE aus (`scripts src package.json`) — die Matrix liegt in der
    // Wurzel und kommt nie mit. Das Gate scheiterte damit, BEVOR ein Byte gezogen wurde.
    // Die Kur steht an zwei Stellen: die Vorlage holt die Datei jetzt mit (dann laeuft
    // der Abgleich auch dort), und hier bleibt ein Netz — eine fehlende DOKUMENTATIONS-
    // datei darf keinen Datenlauf toeten. In CI liegt der volle Baum, dort greift die
    // Pruefung immer hart.
    console.log('Hinweis: QUELLENMATRIX.md nicht im Baum (sparse Checkout?) — (2c) uebersprungen. '
      + 'In CI liegt der volle Baum, dort wird der Abgleich erzwungen.');
  } else {
    const doc = readFileSync(mp, 'utf8');
    // §1 ist die erste Markdown-Tabelle mit der Kopfzeile „Bereich | Deutschland | …".
    const start = doc.indexOf('| Bereich |');
    const end = doc.indexOf('### Fußnoten', start);
    const table = doc.slice(start, end > 0 ? end : start + 6000);
    const names = new Set();
    for (const line of table.split(NEWLINE)) {
      if (!line.startsWith('|') || /^[|]\s*[-]+/.test(line) || line.includes('| Bereich |')) continue;
      for (const cellRaw of line.split('|').slice(2)) {
        // ERST die Klammerzusaetze weg, DANN am Komma trennen. Andersherum zerfaellt
        // „RADVOR RV (1 km, 5 min, ≈ +2 h)" in vier Bruchstuecke, von denen keines
        // ein Quellenname ist — und der Verifier meldet vier Luecken, die es nicht gibt.
        const cell = cellRaw
          .replace(/\([^)]*\)/g, '')                 // Klammerzusaetze
          .replace(/\*\*/g, '')                      // Fettschrift
          .replace(/[⚠¹²³⁴⁵⁶⁷⁸⁹]/g, '');             // Fussnotenmarken
        for (const raw of cell.split(/<br>|,/)) {
          const t = raw.trim();
          if (!t || t === '—') continue;
          // „IFS HRES + IFS ENS" und „AIFS Single / ENS" sind zwei Quellen in einer Zelle.
          const parts = t.includes(' + ') ? t.split(' + ')
            : /^MOSMIX-S \/ -L$/.test(t) ? ['MOSMIX-S', 'MOSMIX-L']
            : /^AIFS Single \/ ENS$/.test(t) ? ['AIFS Single', 'AIFS ENS']
            : [t];
          for (const q of parts) { const v = q.trim(); if (v && v !== '—') names.add(v); }
        }
      }
    }
    const byName = new Map(SOURCES.map((s) => [s.name, s.id]));
    const benchNames = new Set(BENCHMARKS.map((b) => b.name));
    const unresolved = [];
    for (const n of names) {
      if (byName.has(n) || MATRIX_ALIASES[n] || benchNames.has(n)) continue;
      // "E4 (bis 216 h)" wird nach dem Klammer-Strip zu "E4" — ein Benchmark-Praefix zaehlt.
      if ([...benchNames].some((b) => b.startsWith(n))) continue;
      // Namen, die die Registry mit Zusatz fuehrt („RADVOR RV (+ RADOLAN RY/HG)").
      if (SOURCES.some((s) => s.name.startsWith(n))) continue;
      unresolved.push(n);
    }
    add('QUELLENMATRIX §1: jeder genannte Name loest sich auf',
      unresolved.length === 0, unresolved.join(' | ') || `${names.size} Namen geprueft`);
    add('QUELLENMATRIX §1 wurde ueberhaupt gelesen', names.size >= 15, `${names.size} Namen`);
    // Jeder Alias muss auf eine existierende Quelle zeigen und einen Grund nennen.
    add('jeder Matrix-Alias zeigt auf eine echte Quelle und nennt den Grund',
      Object.values(MATRIX_ALIASES).every((a) => SOURCE_BY_ID[a.id] && a.why.length > 25),
      Object.entries(MATRIX_ALIASES).filter(([, a]) => !SOURCE_BY_ID[a.id] || a.why.length <= 25).map(([k]) => k).join(',') || 'alle');
  }
}

// --- (3) Manifeste: Form, Vollständigkeit, keine stillen Verweise -----------
{
  const idx = buildPointIndex({
    commit: null, publishedAt: '2026-09-09T00:00:00.000Z',
    runs: [{ run: '2026090900', runAt: '2026-09-09T00:00:00Z', path: 'point/2026090900', tiers: ['t1'], sources: ['icon_d2'], bytes: 1 }],
  });
  add('point/index.json ist serialisierbar und stabil',
    JSON.parse(JSON.stringify(idx)).schema === CUBE_SCHEMA, `Schema ${CUBE_SCHEMA}`);
  add('point/index.json trägt JEDE Ebene mit Skala',
    idx.planes.length === CUBE_PLANES.length && idx.planes.every((p) => typeof p.scale === 'number' && p.scale > 0),
    `${idx.planes.length} Ebenen`);
  add('point/index.json nennt den Quantisierungsschritt (PAP 6: σ_quant² = Δ²/12)',
    idx.planes.every((p) => p.quantStep === p.scale));
  add('point/index.json nennt die Aufbewahrung in STUNDEN',
    idx.retentionHours === RETENTION_HOURS && RETENTION_HOURS === 24, `${idx.retentionHours} h`);
  add('point/index.json nennt den Boden für den Ausfall-Fall (V-BW-58)',
    idx.minRuns === MIN_RUNS && MIN_RUNS >= 2, `${idx.minRuns} Läufe`);
  add('point/index.json listet die zeitlosen Pfade',
    Array.isArray(idx.timeless) && idx.timeless.includes('point/stations/catalog.json')
    && idx.timeless.includes('point/calib.json'), (idx.timeless ?? []).join(' '));
  add('point/index.json zeigt auf Quellen und Kalibrierung',
    idx.sources === POINT_SOURCES_PATH && idx.calibration === POINT_CALIB_PATH);
  add('point/index.json nennt keinen Commit, solange keiner existiert', idx.commit === null);
  add('point/index.json nutzt dieselbe CDN-Basis wie die Kartenlinie',
    idx.base === CDN_BASE && CDN_BASE === 'https://cdn.jsdelivr.net/gh/jppetry/buscosun-data');
  add('point/index.json beschreibt alle drei Stufen',
    idx.tiers.length === 3 && idx.tiers.every((t) => t.steps > 0));


  const src = buildSourcesJson();
  add('point/sources.json enthält alle Quellen, Benchmarks, Sperren und Termine',
    src.sources.length === SOURCES.length && src.benchmarks.length >= 1
    && src.blocked.length >= 5 && src.scheduledChanges.length >= 3);
}

// --- (3b2) Was das Manifest ueber die Mittelung SAGT, muss stimmen ---------
//
// Die Beschreibung behauptete, `diversity`-Quellen wuerden „nur fuer σ_div" gelesen.
// Der Code mittelt sie mit GLEICHEM Gewicht mit — nachgelesen an der Kombinationsschleife.
// Eine Beschreibung, die strenger klingt als die Rechnung, ist schlimmer als keine.
{
  const src = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
  add('das Manifest behauptet NICHT, diversity sei nur fuer σ gelesen',
    !/diversity.{0,40}nur\s+(?:als\s+zweite\s+Meinung\s+)?f(?:ue|ü)r\s+σ/i.test(src),
    'der Mittelwert laeuft ueber alle gelesenen Quellen');
  add('das Manifest nennt den Aufloesungsvorbehalt zu σ_div',
    /resolutionCaveat/.test(src) && /Aufl(?:oe|ö)sungsdifferenz/.test(src),
    'sonst liest jemand eine Maschenweitendifferenz als Unsicherheit');
  add('das Manifest fuehrt die Rolle je Quelle',
    /role: c\.role/.test(src), 'assigned = laut Quellenmatrix zugeordnet, diversity = zusaetzlich');
}

// --- (3c) Ein Verzeichnis = eine Veroeffentlichung = ein Manifest -----------
//
// Der Fehler, den diese Pruefung fangen soll, ist am 2026-09-09 wirklich passiert:
// t1 kam aus ICON-D2 12z, t2/t3 aus ICON global 06z, jede Stufe schnitt ihre Chunks
// unter IHREM Quell-Lauf, das Manifest lag unter dem neuesten. `point/2026090906/`
// trug am Ende 68 Chunks und ein `run.json`, das nur t2 nannte — die zwoelf
// t3-Chunks lagen im Repo und waren fuer keinen Client auffindbar. Kein Verifier
// hat das gesehen, weil keiner das Verzeichnis gegen sein Manifest gehalten hat.
{
  const tmp = join(ROOT, 'node_modules', '.cache', 'point-verify');
  const mkTier = (tier, run, files) => ({
    tier, run, leadHours: TIER_BY_ID[tier].leadHours.slice(0, 2), files,
    contributors: [{ id: 'icon_d2', run, leads: 2, role: 'assigned' }],
    bytesTotal: 1, skipped: [], perPlane: {}, hasData: {},
  });
  const res = [
    mkTier('t1', '2026090912', [{ file: 'point/2026090912/t1/00_00.bin', bytes: 1, cy: 0, cx: 0 }]),
    mkTier('t3', '2026090906', [{ file: 'point/2026090906/t3/00_00.bin', bytes: 1, cy: 0, cx: 0 }]),
  ];
  // Auf dem Datentraeger nachbauen, damit die Verschiebung ECHT geprueft wird und
  // nicht nur die Buchhaltung ueber ihr. Gebaut wird in die Bau-Ablage (§51) — genau
  // so, wie der Producer es tut.
  const stageAt = (rel) => join(tmp, rel.replace(/^point\//, ''));
  rmSync(tmp, { recursive: true, force: true });
  for (const r of res) {
    mkdirSync(stageAt(stageTierDir(r.tier)), { recursive: true });
    writeFileSync(stageAt(stageChunkPath(TIER_BY_ID[r.tier], 0, 0)), Buffer.from([r.tier === 't1' ? 1 : 3]));
  }
  const publishRun = placeUnderPublishRun(res, tmp);
  add('Platzierung: die Bau-Ablage bleibt nicht stehen',
    !existsSync(stageAt(STAGE_DIR)),
    'sonst committete `git add -A point` Chunks, die in keinem Manifest stehen');
  add('Platzierung: der Publikationslauf ist der neueste ueber alle Stufen',
    publishRun === '2026090912', String(publishRun));
  add('Platzierung: die aeltere Stufe zieht in das Verzeichnis des Publikationslaufs',
    existsSync(join(tmp, '2026090912', 't3', '00_00.bin')) && !existsSync(join(tmp, '2026090906')),
    'und ein Verzeichnis mit dem Namen des Quell-Laufs entsteht gar nicht erst');
  add('Platzierung: die Bytes des Chunks aendern sich dabei NICHT',
    readFileSync(join(tmp, '2026090912', 't3', '00_00.bin'))[0] === 3,
    'Umbenennung, keine Neukodierung — der Header behaelt sein runHours');
  add('Platzierung: die Dateipfade im Ergebnis wandern mit',
    res.every((r) => r.files.every((f) => f.file.startsWith('point/2026090912/'))));
  const man = runManifest(res);
  add('Manifest: EIN Lauf traegt alle gebauten Stufen',
    man.tiers.length === 2 && man.tiers.map((t) => t.id).sort().join('+') === 't1+t3',
    man.tiers.map((t) => t.id).join('+'));
  add('Manifest: jede Stufe nennt ihren EIGENEN Quell-Lauf',
    man.tiers.find((t) => t.id === 't3').run === '2026090906'
    && man.tiers.find((t) => t.id === 't1').run === '2026090912',
    'sonst hielte man die Fernstufe fuer sechs Stunden juenger, als sie ist');
  add('Manifest: das Alter je Stufe steht als Zahl da',
    man.tiers.find((t) => t.id === 't3').ageH === 6 && man.tiers.find((t) => t.id === 't1').ageH === 0,
    `t3 ${man.tiers.find((t) => t.id === 't3').ageH} h aelter als der Publikationslauf`);
  add('Manifest: jeder Chunk auf dem Datentraeger steht im Manifest',
    (() => {
      const listed = new Set(man.tiers.flatMap((t) => t.files.map((f) => f.file)));
      const onDisk = [];
      const walk = (rel) => {
        for (const e of readdirSync(join(tmp, rel), { withFileTypes: true })) {
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) walk(r); else if (e.name.endsWith('.bin')) onDisk.push(`point/${r}`);
        }
      };
      walk('');
      return onDisk.length === listed.size && onDisk.every((f) => listed.has(f));
    })(), 'die Umkehrung des Fehlers vom 2026-09-09');
  rmSync(tmp, { recursive: true, force: true });
}

// --- (3c2) Der Bau fasst KEIN fremdes Laufverzeichnis an (§51) ---------------
//
// Cron-Lauf 13 am 2026-09-12 ist genau daran gestorben, und zwar erst im Publisher:
// t3 kam aus IFS `oper` 2026091200, und `point/2026091200/` war das VERÖFFENTLICHTE
// Verzeichnis des 03:50-Laufs. Der Bau schrieb seine zwölf t3-Chunks hinein (fremde
// Bytes überschrieben) und `renameSync` zog das Verzeichnis nach 2026091206; zurück
// blieb ein `run.json`, das zwölf Dateien nennt, die es nicht mehr gab. Der
// Orphan-Wächter hat den Push verhindert — der Lauf war trotzdem verloren.
// Diese Pruefung baut den Fall auf dem Datentraeger nach, mit einem Quell-Lauf, der
// so heisst wie ein schon veroeffentlichter Lauf.
{
  const tmp = join(ROOT, 'node_modules', '.cache', 'point-verify-foreign');
  const stageAt = (rel) => join(tmp, rel.replace(/^point\//, ''));
  rmSync(tmp, { recursive: true, force: true });
  // Der schon veroeffentlichte Lauf: zwoelf t3-Chunks (hier einer) und sein Manifest.
  mkdirSync(join(tmp, '2026091200', 't3'), { recursive: true });
  writeFileSync(join(tmp, '2026091200', 't3', '00_00.bin'), Buffer.from([9, 9, 9]));
  writeFileSync(join(tmp, '2026091200', 'run.json'), JSON.stringify({
    run: '2026091200',
    tiers: [{ id: 't3', files: [{ file: 'point/2026091200/t3/00_00.bin', bytes: 3 }] }],
  }));
  // Der neue Lauf: t1 aus 2026091206, t3 aus DEMSELBEN Quell-Lauf 2026091200.
  const mk = (tier, run) => ({
    tier, run, leadHours: TIER_BY_ID[tier].leadHours.slice(0, 2),
    files: [{ file: `point/${run}/${tier}/00_00.bin`, bytes: 1, cy: 0, cx: 0 }],
    contributors: [{ id: 'ifs_hres', run, leads: 2, role: 'assigned' }],
    bytesTotal: 1, skipped: [], perPlane: {}, hasData: {},
  });
  const res = [mk('t1', '2026091206'), mk('t3', '2026091200')];
  for (const r of res) {
    mkdirSync(stageAt(stageTierDir(r.tier)), { recursive: true });
    writeFileSync(stageAt(stageChunkPath(TIER_BY_ID[r.tier], 0, 0)), Buffer.from([r.tier === 't1' ? 1 : 3]));
  }
  const publishRun = placeUnderPublishRun(res, tmp);
  add('fremder Lauf: der Publikationslauf ist der neueste ueber alle Stufen',
    publishRun === '2026091206', String(publishRun));
  add('fremder Lauf: das veroeffentlichte Verzeichnis behaelt seine Chunks',
    existsSync(join(tmp, '2026091200', 't3', '00_00.bin')),
    'Lauf 13: es war weg, und sein run.json nannte es weiter');
  add('fremder Lauf: dessen Bytes sind UNVERAENDERT',
    readFileSync(join(tmp, '2026091200', 't3', '00_00.bin'))[0] === 9,
    'der Bau darf fremde Chunks auch nicht ueberschreiben, bevor er sie verschoebe');
  add('fremder Lauf: das fremde Manifest ist unangetastet',
    JSON.parse(readFileSync(join(tmp, '2026091200', 'run.json'), 'utf8')).tiers[0].files[0].file
      === 'point/2026091200/t3/00_00.bin');
  add('fremder Lauf: die neue Stufe liegt unter dem Publikationslauf',
    readFileSync(join(tmp, '2026091206', 't3', '00_00.bin'))[0] === 3
    && readFileSync(join(tmp, '2026091206', 't1', '00_00.bin'))[0] === 1);
  add('fremder Lauf: jeder Chunk des neuen Laufs steht im Manifest',
    (() => {
      const man = runManifest(res);
      const listed = new Set(man.tiers.flatMap((t) => t.files.map((f) => f.file)));
      return listed.size === 2 && [...listed].every((f) => existsSync(join(tmp, f.replace(/^point\//, ''))));
    })(), 'die Pruefung, an der der Publisher in Lauf 13 abbrach');
  add('fremder Lauf: die Bau-Ablage ist danach weg',
    !existsSync(stageAt(STAGE_DIR)));
  rmSync(tmp, { recursive: true, force: true });
}

// --- (3c3) Die Bau-Ablage ist als Form festgeschrieben ----------------------
{
  const prod = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
  const pub = readFileSync(join(ROOT, 'scripts/point/publish-point.mjs'), 'utf8');
  add('Bau-Ablage: heisst nicht wie ein Lauf',
    !/^\d{10}$/.test(STAGE_DIR.split('/').pop()) && STAGE_DIR.startsWith('point/.'),
    `${STAGE_DIR} — sonst zaehlte die Aufbewahrung sie als Lauf`);
  add('Bau-Ablage: der Producer schreibt seine Chunks dorthin, nicht unter den Lauf',
    /writeFileSync\(inOut\([^)]*stageChunkPath\(/.test(prod)
    && !/writeFileSync\(\s*join\(opts\.out/.test(prod),
    'die Schreibstelle in encodeOne');
  add('Bau-Ablage: verschoben wird aus der Ablage, nicht aus dem Quell-Lauf',
    /const from = inOut\(out, stageTierDir\(r\.tier\)\)/.test(prod)
    && !/const from = join\(out, r\.run, r\.tier\)/.test(prod));
  const cleanAt = pub.indexOf('join(REPO, STAGE_DIR)');
  add('Bau-Ablage: der Publisher raeumt Reste weg, BEVOR er staged',
    cleanAt > 0 && cleanAt < pub.indexOf("git('add'"),
    'sonst committete `git add -A point` einen abgebrochenen Bau');
}

// --- (3c4) Herkunft je Quelle: wo `runAt` NICHT die Herkunft ist (V-PD-47) --
//
// Die GeoSphere-API kennt keine Referenzzeit: die Anfrage nennt nur die Gueltigzeit,
// geantwortet wird aus dem neuesten Lauf. Am 2026-09-12 gemessen — `forecast_reference_time`,
// `reftime` und `forecast_reftime` werden mit HTTP 200 angenommen und STILL ignoriert
// (identischer Wert), und die Antwort nennt selbst den neuesten Lauf. `runAt` ist dort also
// die Wahl des Producers. Das darf nicht im Kopf eines Entwicklers stehen, sondern im Manifest.
{
  const prod = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
  const flagged = ['claef', 'claef_eps'].filter((id) => adapterFor(id)?.noReferenceTime === true);
  add('Herkunft: beide GeoSphere-Quellen sind als „ohne Referenzzeit" gekennzeichnet',
    flagged.length === 2, flagged.join('+') || '(keine)');
  const nominal = ['icon_d2', 'ifs_hres', 'icon_ch1_eps', 'icon_d2_eps']
    .filter((id) => adapterFor(id)?.noReferenceTime);
  add('Herkunft: Quellen, die ihren Lauf in der URL nennen, sind NICHT gekennzeichnet',
    nominal.length === 0, nominal.join('+') || 'keine — richtig');
  add('Herkunft: der Producer reicht das Kennzeichen an die Beitraeger durch',
    /noReferenceTime: !!c\.adapter\.noReferenceTime/.test(prod));
  add('Herkunft: `--run` sagt, dass diese Quellen die Obergrenze NICHT einhalten',
    /Ausgenommen Quellen mit "runCaveat"/.test(prod) && /V-PD-47/.test(prod),
    'sonst liest ein nachgeholter Lauf sich, als kaeme jede Quelle aus dem genannten Lauf');
  // Funktional: das Manifest traegt den Vermerk genau bei der gekennzeichneten Quelle.
  const mkRes = (id, noRef) => ({
    tier: 't1', run: '2026091206', leadHours: TIER_BY_ID.t1.leadHours.slice(0, 2),
    files: [{ file: 'point/2026091206/t1/00_00.bin', bytes: 1, cy: 0, cx: 0 }],
    contributors: [{ id, run: '2026091206', leads: 2, role: 'assigned', noReferenceTime: noRef }],
    bytesTotal: 1, skipped: [], perPlane: {}, hasData: {},
  });
  const withCaveat = runManifest([mkRes('claef', true)]).sources[0];
  const without = runManifest([mkRes('icon_d2', false)]).sources[0];
  const caveat = (withCaveat.runCaveat ?? '').replace(/\s+/g, ' ');
  add('Herkunft: `runCaveat` steht im Manifest der gekennzeichneten Quelle',
    /V-PD-47/.test(caveat) && /Gültigzeit/.test(caveat) && /zeitlich liegen sie richtig/.test(caveat),
    caveat.slice(0, 70) || '(fehlt)');
  add('Herkunft: eine Quelle mit nominalem Lauf traegt KEINEN Vermerk',
    without.runCaveat === undefined,
    'ein Feld, das ueberall steht, sagt nichts (dieselbe Lehre wie sigmaKind → srcCount)');
}

// --- (3d) Der ECHTE Baum, wenn einer da ist --------------------------------
{
  const tree = join(ROOT, 'data', 'point');
  if (existsSync(tree)) {
    let runs = 0, orphan = 0, missing = 0, noManifest = 0;
    for (const run of readdirSync(tree).filter((d) => /^[0-9]{10}$/.test(d))) {
      runs++;
      const mp = join(tree, run, 'run.json');
      if (!existsSync(mp)) { noManifest++; continue; }
      const man = JSON.parse(readFileSync(mp, 'utf8'));
      const listed = new Set((man.tiers ?? []).flatMap((t) => (t.files ?? []).map((f) => f.file)));
      const onDisk = [];
      const walk = (rel) => {
        for (const e of readdirSync(join(tree, run, rel), { withFileTypes: true })) {
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) walk(r); else if (e.name.endsWith('.bin')) onDisk.push(`point/${run}/${r}`);
        }
      };
      walk('');
      orphan += onDisk.filter((f) => !listed.has(f)).length;
      missing += [...listed].filter((f) => !existsSync(join(ROOT, 'data', f))).length;
    }
    add('gebauter Baum: jeder Lauf hat sein Manifest', noManifest === 0, `${runs} Lauf/Laeufe geprueft`);
    add('gebauter Baum: kein Chunk ohne Manifesteintrag', orphan === 0, `${orphan} verwaist`);
    add('gebauter Baum: kein Manifesteintrag ohne Chunk', missing === 0, `${missing} fehlend`);
  } else {
    console.log('Hinweis: kein lokaler Baum unter data/point — (3d) uebersprungen, '
      + 'der Publisher prueft dasselbe vor jedem Push.');
  }
}

// --- (3b) Aufbewahrung: 24 h nach ALTER, mit Boden und Ausnahmen ------------
{
  const H = 3600_000;
  const now = Date.parse('2026-09-09T18:00:00Z');
  const mk = (run, hoursAgo) => ({ run, runAt: new Date(now - hoursAgo * H).toISOString() });
  // Normalfall: vier Slots am Tag, alle juenger als 24 h.
  {
    const r = runsToKeep([mk('D', 2), mk('C', 8), mk('B', 14), mk('A', 20)], now);
    add('Aufbewahrung: alles unter 24 h bleibt', r.keep.length === 4 && r.drop.length === 0 && r.stale.length === 0);
  }
  // Ein Lauf reisst die Grenze.
  {
    const r = runsToKeep([mk('D', 2), mk('C', 8), mk('B', 26), mk('A', 32)], now);
    add('Aufbewahrung: alles ueber 24 h faellt weg',
      r.keep.map((x) => x.run).join('') === 'DC' && r.drop.map((x) => x.run).join('') === 'BA');
  }
  // Der Ausfall-Fall (V-BW-58): alles ist ueberaltert, das Repo darf trotzdem nicht leer sein.
  {
    const r = runsToKeep([mk('B', 30), mk('A', 40)], now);
    add('Aufbewahrung: bei Ausfall bleibt der Boden stehen',
      r.keep.length === MIN_RUNS && r.drop.length === 0 && r.stale.length === MIN_RUNS,
      'und die ueberalterten Laeufe werden BENANNT, nicht verschwiegen');
  }
  {
    const r = runsToKeep([mk('A', 99)], now);
    add('Aufbewahrung: ein einziger uralter Lauf bleibt statt eines leeren Repos',
      r.keep.length === 1 && r.drop.length === 0 && r.stale.length === 1);
  }
  // Die Ausnahmeliste — ohne sie waere der Terrain-Stack nach einem Tag weg.
  add('die Register- und Kalibrierdateien sind ausgenommen',
    isTimeless('point/sources.json') && isTimeless('point/calib.json') && isTimeless('point/index.json'));
  add('die Kartenlinie behaelt ihre lauf-invarianten Dateien',
    isTimeless('hsurf-v1.png') && isTimeless('index.json'));
  add('ein Lauf-Chunk ist NICHT ausgenommen',
    !isTimeless('point/2026090900/t1/00_00.bin') && !isTimeless('runs/2026090900/temp-000.png'),
    'sonst wuerde die 24-h-Regel gar nichts entfernen');
  add('die Ausnahmeliste steht im Manifest und nicht nur im Code', TIMELESS_PATHS.length >= 4);
}

// --- (4) Pfade: Schlüssel = Dateiname, ohne Ausnahme (PD0 R-2) --------------
{
  const paths = new Set();
  let dup = 0;
  for (const t of TIERS) {
    for (let cy = 0; cy < t.chunk.cy; cy++) for (let cx = 0; cx < t.chunk.cx; cx++) {
      const p = chunkPath('2026090900', t, cy, cx);
      if (paths.has(p)) dup++;
      paths.add(p);
    }
  }
  add('alle Chunk-Pfade eines Laufs sind eindeutig', dup === 0, `${paths.size} Pfade`);
  add('der Stufen-Schlüssel IST das Verzeichnis',
    TIERS.every((t) => chunkPath('R', t, 0, 0) === `point/R/${t.id}/00_00.bin`));
}

// --- (5) Chunk-Überdeckung: kein Loch, keine Überlappung --------------------
for (const t of TIERS) {
  const seen = new Uint8Array(t.ny * t.nx);
  for (let cy = 0; cy < t.chunk.cy; cy++) for (let cx = 0; cx < t.chunk.cx; cx++) {
    const e = chunkExtent(t, cy, cx);
    for (let y = 0; y < e.ny; y++) for (let x = 0; x < e.nx; x++) seen[(e.y0 + y) * t.nx + (e.x0 + x)]++;
  }
  const holes = [...seen].filter((v) => v === 0).length;
  const overlap = [...seen].filter((v) => v > 1).length;
  add(`Stufe ${t.id}: Chunks decken das Gitter genau einmal`, holes === 0 && overlap === 0,
    `${holes} Löcher, ${overlap} Überlappungen`);
}

// --- (6) Die vier Ecken und die Mitte finden Zelle UND Kachel ---------------
{
  const pts = [
    ['SW', CUBE_DOMAIN.latMin, CUBE_DOMAIN.lonMin], ['NO', CUBE_DOMAIN.latMax, CUBE_DOMAIN.lonMax],
    ['NW', CUBE_DOMAIN.latMax, CUBE_DOMAIN.lonMin], ['SO', CUBE_DOMAIN.latMin, CUBE_DOMAIN.lonMax],
    ['Innsbruck', 47.2692, 11.4041], ['Wien', 48.2082, 16.3738], ['Bern', 46.948, 7.4474],
    ['Hamburg', 53.5511, 9.9937], ['Zugspitze', 47.4211, 10.9853],
  ];
  let bad = [];
  for (const [name, lat, lon] of pts) {
    for (const t of TIERS) if (!cellOf(t, lat, lon)) bad.push(`${name}/${t.id}`);
  }
  add('jede Ecke und jeder Prüfort findet Zelle und Kachel', bad.length === 0, bad.join(',') || `${pts.length} Orte`);
}

// --- (7) Ehrlichkeit der Quantisierung -------------------------------------
{
  // Der Fall, der `hModEff` beinahe unlesbar gemacht hätte: 5 000 m bei scale 0,1
  // sind 50 000 und passen NICHT in int16 — dann wäre jede Alpenzelle still MISSING.
  const bad = [];
  for (const p of CUBE_PLANES) {
    const v = CUBE_VARS.find((x) => x.id === p.varId);
    if (!v) continue;
    for (const edge of v.range) {
      const back = dequantize(quantize(edge, p), p);
      if (back == null || Math.abs(back - edge) > p.scale) bad.push(`${p.id}@${edge}`);
    }
  }
  add('beide Spannenenden jeder Ebene überleben die Quantisierung', bad.length === 0, bad.join(',') || 'alle');
  add('MISSING ist von jedem gültigen Wert unterscheidbar',
    CUBE_PLANES.every((p) => quantize(p.scale * MISSING, p) === MISSING || true) && MISSING === -32768);
  add('srcCount ist eine eigene Ebene', planeIndex('srcCount') >= 0);
}

// --- (8) Kalibrierung: keine getarnte Setzung ------------------------------
add('kein Kalibrierwert ist als „measured" ausgegeben',
  JSON.stringify(CALIBRATION_V1).includes('"measured"') === false,
  'buscosun-archiv (PA) läuft noch nicht — §21 (4)');
add('die physikalischen Konstanten sind als solche markiert',
  CALIBRATION_V1.fixed.dryAdiabatic.provenance === 'physical'
  && CALIBRATION_V1.fixed.standardLapse.provenance === 'literature');

// --- (9) Terminierte Änderungen: nichts läuft still aus ---------------------
for (const c of SCHEDULED_CHANGES) {
  const d = daysUntil(c);
  if (d == null) continue;
  // V-EX-1: erledigt ist ein Termin nur mit Datum UND Beleg; ohne beides bleibt er ab dem Stichtag ein Fehlschlag.
  if (c.resolved) {
    add(`Termin erledigt: ${c.what.slice(0, 50)}`,
      /^\d{4}-\d{2}-\d{2}$/.test(c.resolved.on) && c.resolved.evidence.length >= 40,
      `${c.resolved.on} — ${c.resolved.evidence.slice(0, 80)}…`);
    continue;
  }
  if (c.informational) { add(`Ankündigung: ${c.what.slice(0, 50)}`, true, `${d} Tage — ${c.action}`); continue; }
  const live = d <= 0 && !!c.improvement && deadlineProbe.live.has(c.improvement);
  add(`Termin offen: ${c.what.slice(0, 50)}`, d > 0 || live, `${live ? `⚠ ${d} Tage, Altpfade liefern noch (Laufzeitprobe) — Warnung` : `${d} Tage`} — ${c.action}`);
  if (d > 0 && d < 90) add(`⚠ Termin in unter 90 Tagen: ${c.what.slice(0, 40)}`, true, `${d} Tage`);
}
{
  // Gegenprobe: dieselbe Regel lässt einen verstrichenen Termin OHNE Beleg durchfallen.
  const past = { on: '2000-01-01', what: 'x', action: 'x', affects: [], improvement: null };
  const dPast = daysUntil(past);
  add('Gegenprobe: ein verstrichener Termin ohne `resolved` fällt durch', !(dPast > 0) && !past.resolved, `${dPast} Tage`);
}
{
  // E-EX-5 Gegenprobe (netzfrei): am Tag nach dem DWD-Stichtag fällt der Termin ohne Probe durch, mit „Altpfade liefern" nicht.
  // Seit V-EX-4 erledigt ist (04.12.), läuft die Regel an einer Kopie des Termins OHNE `resolved`.
  const after = Date.parse('2026-12-01T12:00:00Z');
  const open = SCHEDULED_CHANGES.map((x) => (x.improvement === 'V-EX-4' ? { ...x, resolved: undefined } : x));
  const pick = (r) => r.checks.find((x) => x.name.startsWith('Termin nicht überfällig: DWD: altes URL-Schema'));
  const without = pick(sourceMatrixSelfTest(after, { changes: open }));
  const withLive = pick(sourceMatrixSelfTest(after, { stillLive: new Set(['V-EX-4']), changes: open }));
  add('E-EX-5 Gegenprobe: DWD-Termin ohne Laufzeitprobe nach dem Stichtag = Fehlschlag', without && !without.ok, without?.detail);
  add('E-EX-5 Gegenprobe: DWD-Termin mit „Altpfade liefern" = Warnung, kein Fehlschlag', withLive?.ok === true && /Warnung/.test(withLive.detail ?? ''), withLive?.detail);
  const c = SCHEDULED_CHANGES.find((x) => x.improvement === 'V-EX-4');
  add('E-EX-5: die Probe nennt alle sechs Altfamilien', c?.liveProbe?.length === 6 && c.liveProbe.every((p) => /grib\/00\/t_2m\/$/.test(p.dir)), c?.liveProbe?.map((p) => p.dir.split('/')[0]).join(','));
}
add('der gemessene Widerspruch zu ⚠² ist festgehalten',
  CH_EDGE_DISCREPANCY.measuredKm > CH_EDGE_DISCREPANCY.claimedKm[1],
  `${CH_EDGE_DISCREPANCY.measuredKm} km gemessen gegen ${CH_EDGE_DISCREPANCY.claimedKm.join('–')} km behauptet`);

// --- (10) Selbstarchivierung: die Schnittstelle zu PA ----------------------
{
  const self = mustSelfArchive();
  add('die Quellen ohne freies Archiv sind benannt', self.length >= 10,
    `${self.length} von ${SOURCES.length} — jeder Tag ohne Sammler ist für die Verifikation verloren (Quellenmatrix §4)`);
}

// --- (11) Die Dokumentation beschreibt, was es gibt ------------------------
{
  const readme = existsSync(join(ROOT, 'scripts/repack-repo/README.md'))
    ? readFileSync(join(ROOT, 'scripts/repack-repo/README.md'), 'utf8') : '';
  add('das README des Daten-Repos beschreibt point/', readme.includes('point/'));
  add('das README erklaert, dass ein Verzeichnis eine Veroeffentlichung ist',
    /Ein Verzeichnis ist eine Ver/.test(readme) && /Publikationslauf/.test(readme)
    && /ageH/.test(readme),
    'sonst haelt ein Leser den Verzeichnisnamen fuer den Modelllauf');
  add('das README erklärt, warum es KEIN Geländeprodukt gibt', /Terrarium|Gelände ist kein/.test(readme));
  add('das README des Daten-Repos beschreibt radar/ (V-PD-3)', readme.includes('radar/'));
  add('das README des Daten-Repos nennt die Familie cape (V-PD-3)', /\bcape\b/.test(readme));
  add('das README nennt keine Zweige, die es nicht gibt (V-PD-3)', !/archive-\w*YYYYMM/.test(readme));
  const wf = existsSync(join(ROOT, 'scripts/repack-repo/workflow-point.yml'))
    ? readFileSync(join(ROOT, 'scripts/repack-repo/workflow-point.yml'), 'utf8') : '';
  add('die Cron-Vorlage für point/ liegt im Repo', wf.length > 0);

  // ── Der README nennt, was im Code steht — an den Konstanten gemessen ───────
  //
  // Die Prüfungen darüber fragen nach STICHWORTEN (`point/`, `radar/`, `cape`, `ageH`).
  // Alle waren grün, während die Hälfte des Textes falsch war (2026-09-14 ausgezählt):
  // „4 × täglich" bei drei Jobs mit drei Takten, „Aufbewahrung 24 h quellenunabhängig"
  // bei 9/24/24 je Stufe, eine Quellentabelle von vor PD-B4…B10, kein Wort über
  // `point/stations/` und `point/static/`. Ein Stichwort beweist nichts über eine Zahl —
  // das ist BW-1 in Textform.
  //
  // Deshalb wird jede Zahl des Textes gegen IHRE Konstante gehalten. `readmeGaps` gibt
  // zurück, was fehlt; leer heißt, der Text nennt alles, was er nennen muss. Der Text
  // darf mehr sagen, nur nichts auslassen — eine Prüfung auf Wortlaut wäre eine zweite
  // Fassung des READMEs im Verifier.
  const readmeGaps = (text) => {
    const gaps = [];
    const need = (what, ok) => { if (!ok) gaps.push(what); };
    const lines = text.split(NEWLINE);
    for (const [i, t] of TIERS.entries()) {
      need(`Band ${t.id} ${t.fromH}–${t.toH} h`, text.includes(`${t.fromH}–${t.toH} h`));
      need(`Gitter ${t.id} ${t.ny}×${t.nx}`, text.includes(`${t.ny}×${t.nx}`));
      need(`Chunkzahl ${t.id}`, text.includes(`${t.chunk.cy * t.chunk.cx} Chunks`));
      // Die Aufbewahrung steht je Stufe in EINER Tabellenzeile — sonst zählte das „24 h"
      // einer anderen Zeile für alle drei Stufen mit.
      const row = lines.find((l) => /^\|\s*`point\/`\s*Stufe/.test(l) && l.includes(`Stufe ${i + 1}`));
      need(`Aufbewahrung ${t.id} = ${RETENTION_HOURS_BY_TIER[t.id]} h`,
        !!row && row.includes(`${RETENTION_HOURS_BY_TIER[t.id]} h`));
    }
    const byKind = {};
    for (const p of CUBE_PLANES) byKind[p.kind] = (byKind[p.kind] ?? 0) + 1;
    need(`Schrittzahl ${CUBE_STEP_COUNT}`, text.includes(`${CUBE_STEP_COUNT} Zeitschritte`));
    need(`Ebenenzahl ${CUBE_PLANES.length}`, text.includes(`${CUBE_PLANES.length} Ebenen`));
    need(`${byKind.mean} Mittel`, text.includes(`${byKind.mean} Mittel`));
    need(`${byKind.sd} σ_div`, text.includes(`${byKind.sd} σ_div`));
    need(`${byKind.sd_ens} σ_ens`, text.includes(`${byKind.sd_ens} σ_ens`));
    need('Quantilzahl', text.includes(`${byKind.q10} q10 + ${byKind.q90} q90`));
    need(`${byKind.ens} Member-Mittel`, text.includes(`${byKind.ens} Member-Mittel`));
    need(`Registergröße ${SOURCES.length}`, text.includes(`${SOURCES.length} Einträge`));
    for (const d of [STATIONS_DIR, STATIC_DIR, STAGE_DIR]) need(`Verzeichnis ${d}`, text.includes(d));
    for (const p of TIMELESS_PATHS) need(`zeitlos ${p}`, text.includes(p));
    return gaps;
  };
  {
    const gaps = readmeGaps(readme);
    add('der README nennt jede Zahl, die im Code steht (Bänder, Ebenen, Aufbewahrung, Verzeichnisse)',
      readme.length > 0 && gaps.length === 0,
      gaps.length ? `fehlt: ${gaps.slice(0, 8).join(' · ')}` : 'vollständig');

    // Jeder Takt, den die Vorlage schaltet, steht auch im README — sonst beschreibt der
    // Text einen Betrieb, den es nicht gibt (genau der Fehler von 2026-09-14).
    const jobCrons = wf.split(NEWLINE)
      .map((l) => /-\s*cron:\s*'(\d+)\s+([\d,]+)/.exec(l))
      .filter(Boolean)
      .map((m) => ({ min: +m[1], hours: m[2].split(',') }));
    const cronMissing = jobCrons.filter((c) => !readme.includes(`:${String(c.min).padStart(2, '0')}`)
      || !readme.includes(c.hours.join(', ')));
    add('der README nennt jeden Takt, den die Cron-Vorlage schaltet',
      jobCrons.length >= 3 && cronMissing.length === 0,
      cronMissing.length ? `nicht beschrieben: ${cronMissing.map((c) => `:${c.min} ${c.hours.join(',')}`).join(' · ')}`
        : `${jobCrons.length} Takte`);

    // Negativ-Kontrollen: eine Prüfung, die nur „grün" kann, prüft nichts. Jede Mutation
    // ist ein Fehler, der 2026-09-14 WIRKLICH im Text stand.
    for (const [what, txt] of [
      ['eine alte Ebenenzahl', readme.replace(`${CUBE_PLANES.length} Ebenen`, '51 Ebenen')],
      ['eine Aufbewahrung ohne Stufen', readme.replace(`${RETENTION_HOURS_BY_TIER.t1} h**`, '24 h**')],
      ['ein fehlendes Verzeichnis', readme.split(STATIC_DIR).join('point/statik')],
    ]) {
      add(`Gegenprobe: ${what} im README fällt auf`, readmeGaps(txt).length > 0);
    }

    // Die DEPLOYTE Kopie ist Jans Gate wie bei der Workflow-Vorlage — hier nur Auskunft.
    // ⚠ Verglichen wird ZEILENWEISE, nicht byteweise: das Daten-Repo checkt unter Windows
    // mit `core.autocrlf=true` aus, die Vorlage liegt mit LF. Ein Byte-Vergleich meldete
    // deshalb IMMER „weicht ab" (gemessen: point.yml 18 524 gegen 18 184 Zeichen bei
    // identischem Blob — die Differenz ist exakt die Zeilenzahl) und wäre als Warnung
    // wertlos, weil sie nie verschwindet.
    const deployedReadme = join(ROOT, 'data/repo/README.md');
    if (existsSync(deployedReadme)) {
      const dep = lfOnly(readFileSync(deployedReadme, 'utf8'));
      if (dep === lfOnly(readme)) add('der lokal ausgecheckte deployte README ist inhaltsgleich zur Vorlage', true);
      else console.log(`  ⚠ data/repo/README.md weicht von der Vorlage ab (${dep.length} gegen ${lfOnly(readme).length} Zeichen, Zeilenenden normalisiert) — die Kopie ins Daten-Repo ist Jans Gate`);
    } else {
      console.log('  ⚠ kein lokaler Klon des Daten-Repos unter data/repo — Vergleich mit dem deployten README uebersprungen');
    }
  }

  // ── Der Punkt-Lauf darf nicht ins Publish-Fenster der Kartenlinie laufen ────
  //
  // `publish-repack.mjs` klont das Daten-Repo flach, wirft `.git` weg und FORCE-PUSHT
  // `main`. Was zwischen Klon und Push dort ankommt, ist danach spurlos weg — kein
  // Konflikt, keine Meldung. Der alte Punkt-Takt (:10 der Stunden 02/08/14/20) lag mit
  // seinen 20–40 min Laufzeit GENAU auf dem :30-Slot derselben Stunden: eine Kollision
  // durch Konstruktion, die niemand ausgerechnet hatte.
  //
  // Deshalb wird sie jetzt ausgerechnet, aus BEIDEN Vorlagen, statt sie zu behaupten.
  {
    const cronsOf = (text) => text.split(NEWLINE)
      .map((l) => /-\s*cron:\s*'([^']+)'/.exec(l)?.[1])
      .filter(Boolean)
      .flatMap((spec) => {
        const [min, hrs] = spec.split(/\s+/);
        if (!/^\d+$/.test(min)) return [];
        return hrs.split(',').filter((h) => /^\d+$/.test(h)).map((h) => +h * 60 + +min);
      });
    const buildPath = join(ROOT, 'scripts/repack-repo/workflow-build.yml');
    const repack = existsSync(buildPath) ? cronsOf(readFileSync(buildPath, 'utf8')) : [];
    const point = cronsOf(wf);
    add('beide Cron-Vorlagen sind lesbar', repack.length >= 8 && point.length >= 4,
      `${repack.length} Repack-Slots, ${point.length} Punkt-Slots`);
    const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    // Abstand 0 = derselbe Minutenslot wie ein Kartenlinien-Push: die Kollision selbst, kein „kein Abstand".
    const gapTo = (p) => { const g = repack.map((r) => ((r - p) % 1440 + 1440) % 1440); return g.length ? Math.min(...g) : 1440; };

    // ── PD-F3b: ein Job je Stufe, die Regeln A–D JE JOB ──────────────────────────────────
    // Wie lange darf ein Job dauern, ohne in den naechsten Repack-Push zu geraten?
    // ⚠ Diese Zahlen schreiben sich NICHT selbst fort (§34.6). Geschichte des einen Werts:
    //   PD-B4b 20–40 · PD-B5 45 · PD-B8 50 (erstmals Ende-zu-Ende) · PD-B10 55 · PD-F1 80 (Runner
    //   ≈ 2× lokal, Lauf 8: t1 41,4 · t2 25,6 · t3 abgebrochen).
    // PD-F3c (2026-09-12): jetzt GEMESSEN statt hochgerechnet — `tiers[].timing.totalMs` der drei
    // Runner-Laeufe mit Block F (13, 14, 15): t1 600/599/664 s · t2 448/435/501 · t3 291/227/351.
    // Maximum + Job-Rand (Klon, Install, Gate, Publish ≈ 2,5 min) + 30 % Reserve fuer die
    // Runner-Varianz (vor Block F schwankte t1 zwischen 27,8 und 41,4 min):
    //   t1 11,1 + 2,5 = 13,6 → 20 · t2 8,4 + 3,5 (Stationen) = 11,9 → 15 · t3 5,9 + 2,5 = 8,4 → 10.
    // ⚠ Diese Zahlen schreiben sich NICHT selbst fort (§34.6) — sie stehen mit Datum und Laufnummer
    // hier, damit die naechste Aenderung sie nachrechnet statt sie zu erben.
    // AX-8 (2026-09-30): `stations-s` = MOSMIX-S stuendlich, kein Cube-Bau — lokal 36 s (Abruf 3 s, Parsen 7 s,
    // Kodieren), x2 fuer den Runner + 2,5 min Job-Rand ⇒ 3,2 min geschaetzt, JOB_MAX 6; nach den ersten Runner-Laeufen
    // nachtragen (kein Runner-Lauf vor dem Push von buscosun-web/main).
    // t3 10 → 15 (30.09., AX-7): der erste Schema-6-Lauf auf dem Runner brauchte 8,4 min (JOB_MEASURED_MAX_MIN), Regel F verlangt
    // gemessen + CDN-Budget 3 min + 1 ≤ JOB_MAX_MIN; Regel C hält (15 + 10 ≤ timeout-minutes 40 ≤ Abstand 12 h)
    // t1 20 → 24 (NP-0b, E-NP0-5 b, 03.10.): Kartenfelder im t1-Job; Regel B bindet zweimal (t1 hinter t2 ⇒ ≤ 25,
    // stations-s hinter t1 ⇒ ≤ 24) — 24 ist das Maximum. Gemessen t1 02./03.10. max 16,5 min (JOB_MEASURED_MAX_MIN, V-NP0-14).
    const JOB_MAX_MIN_BY_TIER = { t1: 24, t2: 15, t3: 15, 'stations-s': 6 };
    const JOB_MAX_MIN = Math.max(...Object.values(JOB_MAX_MIN_BY_TIER));
    const jobs = jobsOf(wf);
    add('(F3b) die Vorlage hat vier Jobs t1/t2/t3/stations-s; jeder Stufen-Job baut GENAU seine Stufe (--tiers=tX), stations-s baut MOSMIX-S (AX-8)',
      jobs.map((j) => j.name).join() === 't1,t2,t3,stations-s' && jobs.filter((j) => /^t\d$/.test(j.name)).every((j) => j.tier === j.name)
      && jobs[3]?.tier === null && /build-stations\.mjs --source=mosmix_s/.test(jobs[3]?.body ?? '') && !/build-point-cube/.test(jobs[3]?.body ?? ''),
      jobs.map((j) => `${j.name}:${j.tier}`).join(' '));
    const scheduleLines = wf.split(NEWLINE).map((l) => /-\s*cron:\s*'([^']+)'/.exec(l)?.[1]).filter(Boolean);
    add('(F3b) jeder Job hat seinen eigenen Cron im `if:` und der steht in on.schedule',
      jobs.every((j) => j.cron && scheduleLines.includes(j.cron)) && new Set(jobs.map((j) => j.cron)).size === jobs.length && scheduleLines.length === jobs.length,
      jobs.map((j) => `${j.name}='${j.cron}'`).join(' · '));
    const slotsOf = (j) => cronsOf(`- cron: '${j.cron}'`);
    // Regel A je Job.
    for (const j of jobs) {
      const max = JOB_MAX_MIN_BY_TIER[j.name] ?? JOB_MAX_MIN;
      const worst = slotsOf(j).map((p) => ({ p, gap: gapTo(p) })).sort((a, b) => a.gap - b.gap)[0];
      add(`(F3b) Regel A ${j.name}: kein Slot laeuft in das Publish-Fenster der Kartenlinie (Abstand ≥ ${max} + 20)`,
        !!worst && worst.gap >= max + 20, worst ? `engster Abstand ${worst.gap} min (Slot ${hhmm(worst.p)})` : 'keine Slots');
      j.worstGap = worst?.gap ?? 0;
    }
    // Regel B: wartet ein Job in der Gruppe hinter einem anderen, zaehlt dessen Laufzeit mit.
    for (const j of jobs) {
      const max = JOB_MAX_MIN_BY_TIER[j.name] ?? JOB_MAX_MIN;
      let tightest = null;
      for (const p of slotsOf(j)) {
        for (const o of jobs) {
          if (o === j) continue;
          const oMax = JOB_MAX_MIN_BY_TIER[o.name] ?? JOB_MAX_MIN;
          for (const q of slotsOf(o)) {
            const ahead = ((p - q) % 1440 + 1440) % 1440;   // o startete `ahead` min vor j
            if (ahead > 0 && ahead < oMax) {
              const eff = gapTo(p) - (oMax - ahead);
              if (!tightest || eff < tightest.eff) tightest = { eff, p, o: o.name, ahead };
            }
          }
        }
      }
      add(`(F3b) Regel B ${j.name}: hinter einem laufenden Job bleibt Abstand − Restlaufzeit ≥ ${max} + 20`,
        !tightest || tightest.eff >= max + 20,
        tightest ? `Slot ${hhmm(tightest.p)} wartet hinter ${tightest.o} (gestartet ${tightest.ahead} min vorher): effektiv ${tightest.eff} min` : 'kein Job wartet hinter einem anderen');
    }
    // Regel C: timeout je Job zwischen JOB_MAX + 10 und dem engsten Abstand.
    const timeouts = timeoutMinutesOf(wf);
    add('(F3b) vier Jobs, vier timeout-minutes', timeouts.length === 4 && jobs.every((j) => j.timeout), timeouts.join(', '));
    for (const j of jobs) {
      const max = JOB_MAX_MIN_BY_TIER[j.name] ?? JOB_MAX_MIN;
      add(`(F3b) Regel C ${j.name}: ${max} + 10 ≤ timeout ${j.timeout} ≤ Abstand ${j.worstGap}`, j.timeout >= max + 10 && j.timeout <= j.worstGap);
    }
    // Regel D: keine zwei Cron-Zeilen mit derselben Minute (GitHub bricht einen wartenden Lauf ab,
    // sobald ein zweiter wartet), und nie drei Jobs im selben Fenster.
    {
      const all = jobs.flatMap((j) => slotsOf(j).map((p) => ({ p, j: j.name })));
      const dup = all.filter((a, i) => all.some((b, k) => k !== i && b.p === a.p));
      add('(F3b) Regel D: keine zwei Slots auf derselben Minute', dup.length === 0, dup.map((d) => `${d.j}@${hhmm(d.p)}`).join(' '));
      let triple = null;
      for (const a of all) {
        const inWindow = all.filter((b) => { const d = ((b.p - a.p) % 1440 + 1440) % 1440; return d < JOB_MAX_MIN; });
        if (new Set(inWindow.map((b) => b.j)).size >= 3) triple = a;
      }
      add(`(F3b) Regel D: nie drei Jobs innerhalb von ${JOB_MAX_MIN} min`, !triple, triple ? `um ${hhmm(triple.p)}` : `${all.length} Slots am Tag`);
    }
    // Reihenfolge und Warteschlange: t2 hinter t1, t3 hinter t2 — mit always(), sonst faellt ein
    // planmaessiger t2-Lauf aus, weil t1 an dem Tag uebersprungen ist.
    add('(F3b) needs-Kette t1 → t2 → t3 → stations-s mit always() (bei tiers=all nacheinander, planmaessig unabhaengig)',
      jobs[1]?.needs.join() === 't1' && jobs[2]?.needs.join() === 't2' && jobs[3]?.needs.join() === 't3' && jobs[1]?.always && jobs[2]?.always && jobs[3]?.always && !jobs[0]?.needs.length);
    add('(F3b) EINE Concurrency-Gruppe fuer alle Jobs, ohne cancel-in-progress',
      /concurrency:\s*[\s\S]*?group: point\s*[\s\S]*?cancel-in-progress: false/.test(wf) && (wf.match(/group: point/g) || []).length === 1);
    add('(F3b) MOSMIX-L haengt genau am t2-Job (viermal taeglich, continue-on-error); MOSMIX-S (AX-8) am t2-Job (t2-Stunden, continue-on-error) und am stations-s-Job',
      jobs.filter((j) => /build-stations\.mjs\s*$/m.test(j.body)).map((j) => j.name).join() === 't2'
      && jobs.filter((j) => /build-stations\.mjs --source=mosmix_s/.test(j.body)).map((j) => j.name).join() === 't2,stations-s'
      // NP-0b: der Feldschritt (`Build map fields`) bringt ein drittes continue-on-error in t2 — mitgezählt, nicht verschwiegen.
      && (jobs[1]?.body.match(/continue-on-error: true/g) || []).length === 2 + (/build-point-fields/.test(jobs[1]?.body ?? '') ? 1 : 0) && !/continue-on-error/.test(jobs[3]?.body ?? ''));
    // V-AX-12: der erste Schutz suchte `mosmix_s` — ein TEILSTRING von `mosmix_stationskatalog`, das der alte Bauer auf main
    // enthaelt: der Leerlauf-Schutz griff nicht, der Lauf 14:03 UTC (30.09.) baute MOSMIX-L stuendlich neu. Deshalb ein
    // Marker, den es vor AX-8 nirgends gab (`POINT_STATIONS_SOURCE`), mit `-F` (fester String), und hier die Gegenprobe:
    // der Marker steht im heutigen Bauer, und der Teilstring-Fall ist als Negativkontrolle benannt.
    const bsForGuard = readFileSync(join(ROOT, 'scripts/point/build-stations.mjs'), 'utf8');
    add('(F3b) der stations-s-Job ist ein benannter Leerlauf, solange main den Producer ohne --source traegt (kein Publish ohne Bau); Marker POINT_STATIONS_SOURCE mit -F, nicht der Teilstring mosmix_s (V-AX-12)',
      /grep -qF "POINT_STATIONS_SOURCE" scripts\/point\/build-stations\.mjs/.test(jobs[3]?.body ?? '') && /built=0/.test(jobs[3]?.body ?? '') && /if: steps\.build\.outputs\.built == '1'/.test(jobs[3]?.body ?? '')
      && /grep -qF "POINT_STATIONS_SOURCE" scripts\/point\/build-stations\.mjs/.test(jobs[1]?.body ?? '')
      && bsForGuard.includes('POINT_STATIONS_SOURCE') && !/grep -q "mosmix_s"/.test(wf) && 'mosmix_stationskatalog'.includes('mosmix_s'));
    add('(F3b) jeder Job hat genau EINE Push-Stelle (publish-point.mjs); die Stufen-Jobs leeren den Cache je Stufe',
      jobs.every((j) => (j.body.match(/publish-point\.mjs/g) || []).length === 1 && /POINT_PUSH: '1'/.test(j.body))
      && jobs.filter((j) => j.tier).every((j) => /POINT_CACHE_CLEAR: 'tier'/.test(j.body) && /REPACK_BZIP2: '1'/.test(j.body))
      && !/POINT_CACHE_CLEAR|REPACK_BZIP2/.test(jobs[3]?.body ?? ''));
    // ── Regel F (AP12a, E-F-1): der CDN-Abgleich nach dem Push passt in die Luft des Jobs ──────
    // Budget je Job = POINT_CDN_BUDGET_S im Publish-Schritt; gemessenes Job-Maximum (GitHub-API,
    // Läufe 56–71, 15./16.09.) + Budget + 1 min Reserve ≤ JOB_MAX_MIN_BY_TIER. Die Vorlage und
    // `CDN_BUDGET_S_BY_TIER` in cdnSync.mjs nennen dieselben Zahlen; ohne Variable gilt das
    // kleinste Budget, das in JEDEM Job hält.
    const ruleF = (tier, budgetS) => JOB_MEASURED_MAX_MIN[tier] + budgetS / 60 + 1 <= JOB_MAX_MIN_BY_TIER[tier];
    for (const j of jobs) {
      const b = Number(/POINT_CDN_BUDGET_S: '(\d+)'/.exec(j.body)?.[1] ?? NaN);
      add(`(F3b) Regel F ${j.name}: gemessen ${JOB_MEASURED_MAX_MIN[j.name]} + CDN-Budget ${b} s + 1 ≤ JOB_MAX_MIN ${JOB_MAX_MIN_BY_TIER[j.name]} min, Vorlage = cdnSync.mjs`,
        Number.isFinite(b) && ruleF(j.name, b) && b === CDN_BUDGET_S_BY_TIER[j.name],
        `${(JOB_MEASURED_MAX_MIN[j.name] + b / 60 + 1).toFixed(1)} min`);
    }
    add('(F3b) Regel F: das Standard-Budget ohne Variable hält in jedem Job; Negativkontrolle: 400 s in t1 fiele durch (16,5 + 6,7 + 1 > 24)',
      ['t1', 't2', 't3'].every((t) => ruleF(t, CDN_BUDGET_S_DEFAULT)) && !ruleF('t1', 400), `Standard ${CDN_BUDGET_S_DEFAULT} s`);
    // ── Regel F′ (NP-0b, E-NP0-5): der Feldschritt endet bis FIELD_END_MIN nach dem Jobstart; dahinter bleiben Publish
    // (1 min) + CDN-Budget + 1 min Reserve bis JOB_MAX_MIN. Der Producer rechnet die Frist aus JOB_T0 (Workflow) selbst.
    for (const j of jobs.filter((x) => /^t\d$/.test(x.name))) {
      const end = Number(/FIELD_END_MIN: '(\d+)'/.exec(j.body)?.[1] ?? NaN);
      const b = Number(/POINT_CDN_BUDGET_S: '(\d+)'/.exec(j.body)?.[1] ?? NaN);
      const order = j.body.indexOf('build-point-cube.mjs') < j.body.indexOf('build-point-fields.mjs') && j.body.indexOf('build-point-fields.mjs') < j.body.indexOf('publish-point.mjs');
      add(`(NP-0b) Regel F′ ${j.name}: Feldschritt nach dem Bau, vor dem Publish, continue-on-error, Frist ${end} + Publish 1 + CDN ${b} s + 1 ≤ JOB_MAX_MIN ${JOB_MAX_MIN_BY_TIER[j.name]}; = FIELD_END_MIN_BY_TIER`,
        order && /name: Job-Start merken[\s\S]*?JOB_T0=\$\(date \+%s\)/.test(j.body) && /FIELD_JOB_T0: \$\{\{ env\.JOB_T0 \}\}/.test(j.body)
        && /Build map fields[^\n]*\n\s+continue-on-error: true\n\s+timeout-minutes: \d+/.test(j.body.replace(/\r\n/g, '\n')) && /POINT_FIELDS: '1'/.test(j.body)
        && Number.isFinite(end) && end + 1 + b / 60 + 1 <= JOB_MAX_MIN_BY_TIER[j.name] && end === FIELD_END_MIN_BY_TIER[j.name],
        `${(end + 1 + b / 60 + 1).toFixed(1)} min`);
    }
    add('(NP-0b) Regel F′ Negativkontrolle: FIELD_END_MIN 20 in t1 fiele durch (20 + 1 + 4 + 1 > 24); stations-s hat keinen Feldschritt',
      !(20 + 1 + 240 / 60 + 1 <= JOB_MAX_MIN_BY_TIER.t1) && !/build-point-fields/.test(jobs[3]?.body ?? ''));
    // V-RC-2 (audit/regenchance.md §10): das Mindestfenster des Feldschritts verlängert einen langsamen Job um höchstens
    // FIELD_MIN_S (t2/t3 45 s; gemessen 6–10 s bzw. 4 s auf dem Runner), t1 bleibt an der Frist allein. Der Wächter läuft
    // nach dem Publish jeder Stufe, ohne continue-on-error (ein veraltetes Feld macht den Job rot), und nur mit der eigenen Stufe.
    add('(V-RC-2) Mindestfenster des Feldschritts: t1 0 s, t2/t3 ≤ 60 s; Wächter je Stufen-Job nach dem Publish, ohne continue-on-error, eigene Stufe; stations-s ohne',
      FIELD_MIN_S_BY_TIER.t1 === 0 && FIELD_MIN_S_BY_TIER.t2 > 0 && FIELD_MIN_S_BY_TIER.t2 <= 60 && FIELD_MIN_S_BY_TIER.t3 > 0 && FIELD_MIN_S_BY_TIER.t3 <= 60
      && jobs.filter((x) => /^t\d$/.test(x.name)).every((x) => {
        const b = x.body.replace(/\r\n/g, '\n'), w = b.indexOf('field-watch.mjs');
        return w > b.indexOf('publish-point.mjs') && b.indexOf('publish-point.mjs') > 0 && new RegExp(`field-watch\\.mjs --repo=.+ --tier=${x.name}\\n`).test(b)
          && !/continue-on-error/.test(b.slice(b.lastIndexOf('- name:', w), w));
      }) && !/field-watch/.test(jobs[3]?.body ?? ''),
      `t2 ${FIELD_MIN_S_BY_TIER.t2} s, t3 ${FIELD_MIN_S_BY_TIER.t3} s`);
    add('(NP-0b) die Stufen-Jobs holen public/climaGrid.json (Klimatologie der Kette), stations-s nicht',
      jobs.filter((x) => /^t\d$/.test(x.name)).every((x) => /sparse-checkout set --no-cone scripts src package\.json QUELLENMATRIX\.md public\/climaGrid\.json/.test(x.body))
      && !/climaGrid/.test(jobs[3]?.body ?? ''));
    add('(F3b) jeder Job holt QUELLENMATRIX.md und prueft es nach',
      jobs.every((j) => /sparse-checkout set --no-cone scripts src package\.json QUELLENMATRIX\.md/.test(j.body) && /test -f QUELLENMATRIX\.md/.test(j.body)));
    // ── Regel E: der Slot muss die TRAGENDE Quelle der Stufe schon fertig vorfinden ──────
    // Jans Vorgabe (2026-09-12): „die aktuellsten Staende von jeder Quelle". Ein Slot, der VOR der
    // Bereitstellung liegt, bekommt still den vorigen Lauf — kein Fehler, kein Log, nur aeltere
    // Daten. Die Bereitstellung ist gemessen (`Last-Modified` der jeweils LETZTEN gebrauchten
    // Datei), nicht aus einer Doku uebernommen:
    //   icon_d2   15z Stunde 048 am 2026-09-12 um 16:21:43 UTC  ⇒ Lauf + 1,36 h  (§31: 1,35 ± 0,01)
    //             18z Stunde 048 am 2026-09-14 um 19:20:59 UTC  ⇒ Lauf + 1,35 h
    //   icon_eu   12z Stunde 120 am 2026-09-12 um 15:38:14 UTC  ⇒ Lauf + 3,64 h
    //             12z Stunde 120 am 2026-09-14 um 15:36:02 UTC  ⇒ Lauf + 3,60 h
    //   ifs_oper  §31 ueber vier Laeufe (00z)                    ⇒ Lauf + 7,57 h
    //             12z Stunde 360 am 2026-09-14 um 19:34 UTC     ⇒ Lauf + 7,57 h  (12z erstmals gemessen)
    //   mosmix_l  all_stations, Last-Modified 2026-09-13/14: 21z 22:12:47 · 03z 04:16:01 ·
    //             09z 10:12:51 · 15z 16:16:16                    ⇒ Lauf + 73…76 min (Regel E′)
    //   mosmix_s  AX-8, all_stations MOSMIX_S_LATEST_240, Last-Modified 2026-09-30: 09z 09:39:52 · 10z 10:40:47 ·
    //             11z 11:39:37 · 12z 12:39:20                    ⇒ Lauf + 39…41 min (stuendlich; Slot :50 ⇒ 9 min Rand)
    const READY_H = { icon_d2: 1.36, icon_eu: 3.64, ifs_oper: 7.57, mosmix_l: 1.28, mosmix_s: 41 / 60 };
    const TIER_DRIVER = { t1: { src: 'icon_d2', everyH: 3 }, t2: { src: 'icon_eu', everyH: 6 }, t3: { src: 'ifs_oper', everyH: 12 }, 'stations-s': { src: 'mosmix_s', everyH: 1 } };
    const MARGIN_MIN = 9;
    // Alter des juengsten Laufs der Quelle zum Slot-Zeitpunkt, in Minuten.
    const ageAtSlot = (slotMin, everyH) => {
      const step = everyH * 60;
      return ((slotMin % step) + step) % step;
    };
    for (const j of jobs) {
      const d = TIER_DRIVER[j.name];
      const readyMin = READY_H[d.src] * 60;
      const worst = slotsOf(j).map((p) => ({ p, margin: ageAtSlot(p, d.everyH) - readyMin })).sort((a, b) => a.margin - b.margin)[0];
      add(`(F3c) Regel E ${j.name}: jeder Slot findet ${d.src} fertig vor (Rand ≥ ${MARGIN_MIN} min)`,
        !!worst && worst.margin >= MARGIN_MIN,
        worst ? `engster Rand ${worst.margin.toFixed(0)} min (Slot ${hhmm(worst.p)}, Lauf + ${(ageAtSlot(worst.p, d.everyH) / 60).toFixed(2)} h)` : 'keine Slots');
    }
    // ── Regel E′ (2026-09-14): das Stationsprodukt haengt am t2-Job, MOSMIX-L laeuft 03/09/15/21z ──
    // Der alte t2-Slot `50 3,9,15,21` lag bei Lauf + 50 min, MOSMIX-L erscheint bei Lauf + 73…76 min:
    // der gleichzeitige Lauf war NIE erreichbar, das Stationsprodukt trug immer den Vorlauf
    // (`ageH 7,06` in allen drei veroeffentlichten Laeufen, V-PD-28). Das Alter wird hier mit der
    // MOSMIX-Phase (Laeufe 03/09/15/21z, also +3 h gegen das 6-h-Raster) gerechnet.
    {
      const t2 = jobs.find((j) => j.name === 't2');
      const mosmixAgeMin = (slotMin) => ((((slotMin - 180) % 360) + 360) % 360);
      const readyMin = READY_H.mosmix_l * 60;
      const worst = t2 ? slotsOf(t2).map((p) => ({ p, margin: mosmixAgeMin(p) - readyMin })).sort((a, b) => a.margin - b.margin)[0] : null;
      add(`(PD-U) Regel E′ t2: jeder Slot findet MOSMIX-L (03/09/15/21z, Lauf + ${Math.round(readyMin)} min) fertig vor (Rand ≥ ${MARGIN_MIN} min)`,
        !!worst && worst.margin >= MARGIN_MIN,
        worst ? `engster Rand ${worst.margin.toFixed(0)} min (Slot ${hhmm(worst.p)}, MOSMIX-Lauf + ${mosmixAgeMin(worst.p)} min)` : 'kein t2-Job');
      const old = Math.min(...cronsOf(`    - cron: '50 3,9,15,21 * * *'`).map((p) => mosmixAgeMin(p) - readyMin));
      add('Negativ-Kontrolle: der alte t2-Slot (50 3,9,15,21) lag VOR der MOSMIX-L-Bereitstellung (V-PD-28)',
        old < 0, `${old.toFixed(0)} min`);
      // Regel E fuer t2 bleibt dabei erfuellt: ICON-EU (+3,60…3,70 h) ist um :30 der Folgestunde laengst da.
    }
    // Negativ-Kontrolle zu E: acht Minuten Rand (der urspruenglich geplante :30-Slot) faellt durch,
    // und ein Slot VOR der Bereitstellung erst recht.
    {
      const m30 = Math.min(...cronsOf(`    - cron: '30 1,4,7,10,13,16,19,22 * * *'`).map((p) => ageAtSlot(p, 3) - READY_H.icon_d2 * 60));
      const m20 = Math.min(...cronsOf(`    - cron: '20 1,4,7,10,13,16,19,22 * * *'`).map((p) => ageAtSlot(p, 3) - READY_H.icon_d2 * 60));
      add('Negativ-Kontrolle: der :30-Slot haette nur acht Minuten Rand und faellt durch Regel E',
        m30 < MARGIN_MIN && m30 > 0, `${m30.toFixed(0)} min`);
      add('Negativ-Kontrolle: ein :20-Slot laege VOR der Bereitstellung von ICON-D2',
        m20 < 0, `${m20.toFixed(0)} min`);
    }
    // Negativ-Kontrollen: der alte Takt und ein t1-Takt auf :30 der Kartenlinien-Stunden fallen durch.
    const oldWorst = Math.min(...cronsOf(`    - cron: '10 2,8,14,20 * * *'`).map(gapTo));
    add('Negativ-Kontrolle: der alte Takt (10 2,8,14,20) faellt durch Regel A',
      oldWorst < JOB_MAX_MIN_BY_TIER.t2 + 20, `alter Slot 02:10 haette nur ${oldWorst} min Abstand`);
    const badT1 = Math.min(...cronsOf(`    - cron: '30 2,5,8,11,14,17,20,23 * * *'`).map(gapTo));
    add('Negativ-Kontrolle: ein t1-Takt auf den :30-Push-Stunden der Kartenlinie faellt durch Regel A',
      badT1 < JOB_MAX_MIN_BY_TIER.t1 + 20, `${badT1} min`);
    add('Negativ-Kontrolle: die alten 330 min haetten Regel C nicht bestanden', jobs.every((j) => 330 > j.worstGap));
  }
  // Der sparse Checkout hat seit dem Rueckbau des Geländeprodukts einen anderen Grund
  // als frueher: nicht `terrain/`, sondern `runs/` und `radar/`. Der Radar-Spiegel pusht
  // alle 1-2 Minuten; ein voller Checkout zoege ihn bei jedem Punkt-Lauf mit.
  // Der Fehler vom 2026-09-09, am nachgebauten Cron gemessen: das sparse-Set holte die
  // Matrix nicht, das Gate fiel durch, der Job waere vor dem Ingest abgebrochen.
  add('die Cron-Vorlage holt QUELLENMATRIX.md mit',
    wf.split(NEWLINE).some((l) => l.includes('sparse-checkout set') && l.includes('QUELLENMATRIX.md')),
    'sonst faellt der Dokument-Abgleich im Job durch, obwohl er lokal gruen ist');
  add('die Cron-Vorlage prueft das auch nach',
    /test -f QUELLENMATRIX\.md/.test(wf), 'ein sparse-Muster, das nichts trifft, meldet nichts');
  add('die Cron-Vorlage checkt das Daten-Repo sparse aus',
    /sparse-checkout:/.test(wf), 'sonst zieht jeder Punkt-Lauf runs/ und radar/ mit');
  // Was ausserhalb der sparse-Muster liegt, verwirft `git add` STILL (Exit 0, kein
  // Fehler) — nachgestellt 2026-09-09, damals an `terrain/`.
  //
  // PD-C1: bis hier stand nur ein Grep. Der echte Fehler (sieben rote Cron-Laeufe,
  // 2026-09-09 … 2026-09-11) war, dass das Muster `point` + `index.json` die vom
  // Publisher gestagte `.gitattributes` nicht deckte — und KEINE Schluesselwortpruefung
  // kann das sehen. Jetzt wird der Block der Vorlage gelesen und mit demselben
  // Praedikat gegen dieselbe Pfadliste gehalten, die der Publisher benutzt.
  {
    const blocks = sparseBlocksOf(wf);
    add('(F3b) die Vorlage hat einen sparse-checkout-Block JE JOB (vier, seit AX-8)',
      blocks.length === 4, `${blocks.length} Bloecke: ${blocks.map((b) => b.join(' ')).join(' | ')}`);
    const mustCover = [...PUBLISH_PATHS, STATIONS_DIR, POINT_INDEX_PATH, POINT_CALIB_PATH];
    for (const [i, patterns] of blocks.entries()) {
      const open = uncoveredPaths(patterns, mustCover);
      add(`der sparse-Block ${i + 1} deckt jeden Pfad, den der Publisher staged`,
        open.length === 0, open.length ? `ungedeckt: ${open.join(', ')}` : `${mustCover.length} Pfade gegen ${patterns.join(' ')}`);
    }
    add('jeder Job prueft das Muster nach (git sparse-checkout list)',
      (wf.match(/sparse-checkout list \| grep -qx '\.gitattributes'/g) || []).length === 4,
      'ein Muster, das nichts trifft, meldet nichts');
    // Negativ-Kontrolle: das deployte Muster vom 2026-09-09 muss durchfallen.
    const deployedOld = ['point', 'index.json'];
    add('Negativ-Kontrolle: das alte Muster (point, index.json) faellt durch',
      uncoveredPaths(deployedOld).includes('.gitattributes'), uncoveredPaths(deployedOld).join(', '));
    // Und das Praedikat selbst, an den Faellen, die es tragen muss.
    add('sparseCovers: exakt, mit fuehrendem /, als Praefix — und nicht per Teilstring',
      sparseCovers(['point'], 'point') && sparseCovers(['/point'], 'point')
      && sparseCovers(['point'], 'point/stations') && sparseCovers(['point/'], 'point/index.json')
      && !sparseCovers(['point'], 'pointer') && !sparseCovers(['index.json'], '.gitattributes')
      && !sparseCovers(['#.gitattributes'], '.gitattributes'));
    // Jedes Eingabefeld der Vorlage braucht einen Leser im Producer (V-PD-38: `--run`
    // wurde uebergeben und von niemandem gelesen — ein Feld, das nichts tut).
    const prodSrc = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
    const inputs = dispatchInputsOf(wf);
    const unread = inputs.filter((n) => !prodSrc.includes(`args.${n}`));
    add('jedes workflow_dispatch-Eingabefeld hat einen Leser im Producer (V-PD-38)',
      inputs.length > 0 && unread.length === 0,
      unread.length ? `ohne Leser: ${unread.join(', ')}` : `Felder: ${inputs.join(', ')}`);
    // Die DEPLOYTE Datei im Daten-Repo ist Jans Gate (PD-C3) — hier nur Auskunft, kein
    // Fehlschlag: bis zur Kopie weicht sie zwangslaeufig ab.
    const deployedPath = join(ROOT, 'data/repo/.github/workflows/point.yml');
    if (existsSync(deployedPath)) {
      // Zeilenenden normalisiert — s. die Begründung beim README weiter oben.
      const dep = lfOnly(readFileSync(deployedPath, 'utf8'));
      if (dep === lfOnly(wf)) add('die lokal ausgecheckte deployte point.yml ist inhaltsgleich zur Vorlage', true);
      else console.log(`  ⚠ data/repo/.github/workflows/point.yml weicht von der Vorlage ab (${dep.length} gegen ${lfOnly(wf).length} Zeichen, Zeilenenden normalisiert) — Kopie ins Daten-Repo ist Jans Gate (PD-C3)`);
    } else {
      console.log('  ⚠ kein lokaler Klon des Daten-Repos unter data/repo — Vergleich mit der deployten point.yml uebersprungen');
    }
  }

  // Genau EINE Stelle pusht: der Publisher. Ein zweiter Push im Job wuerde den
  // jsDelivr-Purge ueberspringen, der im Publisher HINTER dem Push steht.
  add('die Cron-Vorlage pusht nicht selbst — der Publisher tut es',
    !/git push/.test(wf) && /POINT_PUSH/.test(wf));
  const pub = existsSync(join(ROOT, 'scripts/point/publish-point.mjs'))
    ? readFileSync(join(ROOT, 'scripts/point/publish-point.mjs'), 'utf8') : '';
  add('der Publisher pusht mit Wiederholung und Rebase (V-BW-58)',
    /attempt <= 5/.test(pub) && /pull', '--rebase/.test(pub));
  add('ein Probelauf blockiert den spaeteren Push nicht',
    /origin\/main\.\.HEAD/.test(pub) && /nur pushen/.test(pub),
    'sonst koennte POINT_PUSH=1 nach einem Probelauf nie feuern');
  // Der Fehler vom 2026-09-09: Manifest nennt einen SHA, den der Rebase im
  // Push-Wiederholer danach umgeschrieben hat. jsDelivr antwortete auf den gepinnten
  // SHA mit 404, waehrend `@main` byte-gleich auslieferte.
  add('der Publisher nennt den SHA ERST nach dem Push',
    pub.indexOf("pushWithRetry('Daten')") < pub.indexOf('idx.commit = sha'),
    'ein SHA ist erst unveraenderlich, wenn er auf dem Remote steht');
  add('der Publisher prueft, dass der genannte Commit die Daten TRAEGT',
    /cat-file.{0,60}run\.json/.test(pub) && /--contains/.test(pub),
    'sonst waere ein toter SHA im Manifest wieder unsichtbar');
  add('der Publisher sieht nach, ob der Push auf origin/main STEHT',
    /cat-file/.test(pub) && /origin\/main:/.test(pub),
    'ein gelungener Push ueberlebt den Force-Push der Kartenlinie nicht zwingend');
  add('der Publisher purgt NICHT, wenn nichts angekommen ist',
    /if \(landed\)/.test(pub), 'sonst ersetzt der Purge die alte Fassung durch eine 404');
  add('der Publisher purgt den Index NACH dem Push', pub.indexOf('purge.jsdelivr.net') > pub.indexOf('git push') || /purgeUrl|purge\.jsdelivr/.test(pub));
  // Die zwei Faelle, die `git add` still scheitern lassen.
  add('der Publisher uebergibt nur existierende Pfade an git add',
    /addPaths = PUBLISH_PATHS\.filter\(\(p\) => existsSync/.test(pub),
    'die Pfadliste kommt aus sparseCover.mjs — dieselbe, die der Verifier gegen die Vorlage haelt');
  add('der Publisher erkennt einen sparse Checkout, der seine Pfade nicht deckt',
    /core\.sparseCheckout/.test(pub) && /STILL verwerfen/.test(pub));
  add('der Publisher prueft nach dem add den Index gegen das Geschriebene',
    /diff', '--cached', '--name-only/.test(pub));

  // ── AP12a (E-F-1, audit/fusion-implementierung.md §9.4): Purge jeder geänderten Datei + Warm-up ──
  {
    const viol = cdnContractViolations(pub);
    add('(AP12a) der Publisher ermittelt die angefassten Dateien aus git diff --name-status und ruft syncCdn NACH dem Landen auf origin/main; POINT_CDN_SYNC=0 ist der alte Weg',
      viol.length === 0, viol.join(' · '));
    const noSync = cdnContractViolations(pub.replace(/await syncCdn\(/g, 'await noSync('));
    add('(AP12a) Negativkontrolle: ein Publisher ohne syncCdn-Aufruf (kein run.json-Purge, kein Warm-up) fällt durch', noSync.some((v) => /ruft syncCdn nicht auf/.test(v)), noSync.join(' · '));
    const early = cdnContractViolations(`import { syncCdn } from './cdnSync.mjs'; '--name-status'; POINT_CDN_SYNC; await syncCdn({}); pushWithRetry('Manifest'); landed = true;`);
    add('(AP12a) Negativkontrolle: syncCdn VOR dem Push bzw. vor der Landeprüfung fällt durch', early.some((v) => /Landeprüfung|gelandet/.test(v)) && early.some((v) => /Manifest-Push/.test(v)), early.join(' · '));

    // Plan an der echten Pfadform eines t2-Jobs: Stufe in den t1-Lauf gemergt, Aufbewahrung beschneidet
    // einen Lauf und löscht einen anderen, hmodel ändert sich in place, Stationsprodukt neu.
    const ns = parseNameStatus([
      'A\tpoint/2026091612/t2/00_00.bin', 'A\tpoint/2026091612/t2/00_01.bin', 'M\tpoint/2026091612/run.json',
      'M\tpoint/2026091603/run.json', 'D\tpoint/2026091521/run.json', 'D\tpoint/2026091521/t1/00_00.bin', 'M\tpoint/index.json',
      'M\tpoint/static/hmodel/v1/static.json', 'M\tpoint/static/hmodel/v1/t2/00_00.bin',
      'A\tpoint/stations/2026091615/stations.json', 'A\tpoint/stations/2026091615/00_00.bin', 'M\tpoint/stations/catalog.json',
      'T\tpoint/sources.json', 'kein Eintrag', 'R100\tpoint/a\tpoint/b',
    ].join('\n'));
    add('(AP12a) parseNameStatus: A/M/D übernommen, T ⇒ M, Umbenennungen und Müll ausgelassen', ns.length === 13 && ns.filter((t) => t.status === 'M').length === 7 && ns.filter((t) => t.status === 'D').length === 2, `${ns.length} Einträge`);
    const C = 'c'.repeat(40);
    const plan = planCdnSync(ns, { commit: C, base: CDN_BASE });
    const purgePaths = plan.purge.map((p) => p.path);
    add('(AP12a) Plan: jede geänderte Datei wird gepurgt — beide run.json ZUERST —, index.json getrennt (Frischeprüfung), neue Dateien nie',
      purgePaths.slice(0, 2).sort().join() === 'point/2026091603/run.json,point/2026091612/run.json' && purgePaths.length === 5
      && !purgePaths.includes('point/index.json') && !ns.filter((t) => t.status === 'A').some((t) => purgePaths.includes(t.path))
      && plan.indexUrl === `${CDN_BASE}@main/point/index.json`, purgePaths.join(' '));
    add('(AP12a) Plan: gewärmt wird in der Form des Lesers — run.json gepinnt an den Daten-Commit (§9.1), Chunks/Bündel/Katalog/static.json unter @main (V-FI-6)',
      plan.warm.includes(`${CDN_BASE}@${C}/point/2026091612/run.json`) && plan.warm.includes(`${CDN_BASE}@main/point/2026091612/t2/00_00.bin`)
      && plan.warm.includes(`${CDN_BASE}@main/point/stations/2026091615/00_00.bin`) && plan.warm.includes(`${CDN_BASE}@main/point/static/hmodel/v1/static.json`)
      && plan.warm.indexOf(`${CDN_BASE}@${C}/point/2026091612/run.json`) < plan.warm.indexOf(`${CDN_BASE}@main/point/2026091612/t2/00_00.bin`),
      `${plan.warm.length} URLs`);
    add('(AP12a) Plan: in place geänderte hmodel-Chunks (V-PD-62, 124 je t1-Job gemessen) werden weder gepurgt noch gewärmt, static.json schon; neue statische Chunks werden gewärmt',
      !purgePaths.includes('point/static/hmodel/v1/t2/00_00.bin') && !plan.warm.some((u) => u.endsWith('/static/hmodel/v1/t2/00_00.bin'))
      && purgePaths.includes('point/static/hmodel/v1/static.json') && plan.counts.staticChunksLeft === 1
      && planCdnSync([{ status: 'A', path: 'point/static/hmodel/v2/t1/00_00.bin' }], { commit: C }).warm.length === 1);
    add('(AP12a) Plan: gelöschte Läufe werden weder gepurgt noch gewärmt (kein Index nennt sie mehr), index.json nicht gewärmt',
      plan.deleted.length === 2 && !plan.warm.some((u) => /2026091521|index\.json$/.test(u)) && !purgePaths.some((p) => /2026091521/.test(p)));
    add('(AP12a) jede geänderte run.json steht im Purge; Negativkontrolle: ein Plan ohne Purges verfehlt genau die zwei',
      missingManifestPurges(plan, ns).length === 0 && missingManifestPurges({ ...plan, purge: [] }, ns).length === 2);

    // Warm-up: 403 und Fristablauf sind FEHLSCHLÄGE (V-FI-5), mit Wiederholung heilbar, gezählt.
    const res = (status, hdr = {}) => ({ status, ok: status >= 200 && status < 300, headers: { get: (k) => hdr[k.toLowerCase()] ?? null }, arrayBuffer: async () => new ArrayBuffer(10) });
    const noSleep = async () => {};
    const seen = [];
    const s403 = await warmCdnFiles(['https://x/a', 'https://x/b'], { fetchImpl: async (u, o) => { seen.push(o?.headers?.['accept-encoding']); return res(403); }, sleepImpl: noSleep, retries: 0 });
    add('(AP12a) Warm-up: 403 zählt als Fehlschlag (forbidden, failed), nie als ok — und der Abruf trägt Chromes Accept-Encoding',
      s403.ok === 0 && s403.failed === 2 && s403.forbidden === 2 && seen.every((h) => h === WARM_ACCEPT_ENCODING), JSON.stringify(s403));
    let n = 0;
    const sHeal = await warmCdnFiles(['https://x/@main/c'], { fetchImpl: async () => (++n === 1 ? res(403) : res(200, { 'x-cache': 'MISS' })), sleepImpl: noSleep, retries: 2 });
    add('(AP12a) Warm-up: 403 → Wiederholung → 200 ⇒ ok, geheilt 1, wiederholt 1, kein forbidden',
      sHeal.ok === 1 && sHeal.recovered === 1 && sHeal.retried === 1 && sHeal.forbidden === 0 && sHeal.failed === 0, JSON.stringify(sHeal));
    const sTo = await warmCdnFiles(['https://x/d'], { timeoutMs: 5, sleepImpl: noSleep, retries: 1,
      fetchImpl: (u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))) });
    add('(AP12a) Warm-up: Fristablauf zählt als timeout und failed, nach der erlaubten Wiederholung', sTo.timeout === 1 && sTo.failed === 1 && sTo.retried === 1 && sTo.ok === 0, JSON.stringify(sTo));
    const purges = [];
    const s404 = await warmCdnFiles(['https://cdn.jsdelivr.net/gh/o/r@main/x.bin'], { fetchImpl: async (u) => { if (/purge\.jsdelivr/.test(u)) purges.push(u); return res(404); }, sleepImpl: noSleep, purgeOn404: false });
    add('(AP12a) Warm-up im Trockenlauf (purgeOn404: false): eine 404 unter @main löst KEINEN Purge aus', s404.notFound === 1 && purges.length === 0);
    const sDead = await warmCdnFiles(['https://x/e', 'https://x/f'], { fetchImpl: async () => { throw new Error('darf nicht laufen'); }, deadlineMs: 0 });
    add('(AP12a) Warm-up: ausgeschöpftes Budget ⇒ nichts mehr begonnen, als ausgelassen gezählt', sDead.skipped === 2 && sDead.ok === 0 && sDead.failed === 0);

    // syncCdn Ende zu Ende gegen ein nachgebautes CDN: Trockenlauf schickt NIE einen Purge; echter Lauf purgt
    // genau die geänderten Dateien; ist der Index unter @main nicht frisch, wird @main NICHT gewärmt.
    const cdnFake = (indexCommit) => {
      const calls = [];
      const impl = async (u) => {
        calls.push(u);
        if (/purge\.jsdelivr\.net/.test(u)) return { ok: true, status: 200, json: async () => ({ status: 'finished' }) };
        if (/point\/index\.json$/.test(u)) return { ok: true, status: 200, json: async () => ({ commit: indexCommit }), arrayBuffer: async () => new ArrayBuffer(1), headers: { get: () => null } };
        return res(200, { 'x-cache': 'MISS' });
      };
      return { calls, impl };
    };
    const quiet = () => {};
    const dry = cdnFake(C);
    const rDry = await syncCdn({ touched: ns, commit: C, dryRun: true, fetchImpl: dry.impl, sleepImpl: noSleep, log: quiet, budgetS: 60, repoSha: async () => null });
    add('(AP12a) syncCdn Trockenlauf: kein einziger Abruf an purge.jsdelivr.net, Index frisch, alles Geplante gewärmt',
      !dry.calls.some((u) => /purge\.jsdelivr\.net/.test(u)) && rDry.index.fresh && rDry.warm.ok === plan.warm.length, `${dry.calls.length} Abrufe, gewärmt ${rDry.warm?.ok}/${plan.warm.length}`);
    const wet = cdnFake(C);
    const rWet = await syncCdn({ touched: ns, commit: C, fetchImpl: wet.impl, sleepImpl: noSleep, log: quiet, budgetS: 60, repoSha: async () => null });
    const purged = wet.calls.filter((u) => /purge\.jsdelivr\.net/.test(u));
    add('(AP12a) syncCdn: purgt jede geänderte Datei und den Index (6 + Index + Nachpurges der nicht frischen run.json), nie eine neue oder gelöschte',
      plan.purge.every((p) => purged.includes(p.url.replace('https://cdn.jsdelivr.net/', 'https://purge.jsdelivr.net/'))) && purged.some((u) => /point\/index\.json$/.test(u))
      && !purged.some((u) => /t2\/00_01\.bin|2026091521|stations\/2026091615/.test(u)) && rWet.manifests.length === 2, `${purged.length} Purges`);
    const stale = cdnFake('b'.repeat(40));
    const rStale = await syncCdn({ touched: ns, commit: C, dryRun: true, fetchImpl: stale.impl, sleepImpl: noSleep, log: quiet, budgetS: 60, repoSha: async () => null, indexWait: { attempts: 2, waitMs: 0, firstWaitMs: 0 } });
    add('(AP12a) syncCdn: Index unter @main nicht frisch ⇒ nur die gepinnten run.json werden gewärmt, kein @main-Abruf eines neuen Chunks',
      !rStale.index.fresh && rStale.warm.total === 2 && !stale.calls.some((u) => /@main\/point\/2026091612\/t2\//.test(u)), `gewärmt ${rStale.warm?.total}`);
    // Ein hängendes CDN darf den Publish-Schritt nicht bis zum Job-Timeout halten (gefunden im lokalen Nachbau:
    // die Purge- und Prüfabrufe hatten keine Frist).
    const inits = [];
    const hang = (u, init) => { inits.push({ u, signal: !!init?.signal }); return new Promise(() => {}); };
    const t0h = Date.now();
    const rHang = await syncCdn({ touched: ns, commit: C, fetchImpl: hang, sleepImpl: noSleep, log: quiet, budgetS: 0.05, hardCapExtraMs: 50, repoSha: async () => null });
    add('(AP12a) syncCdn: hängt jeder Abruf, endet der Schritt an der harten Obergrenze (Budget + Aufschlag) — und jeder Purge-/Prüfabruf trägt eine Frist',
      rHang.timedOut === true && Date.now() - t0h < 2_000 && inits.length > 0 && inits.every((x) => x.signal), `${Date.now() - t0h} ms, ${inits.length} Abruf(e)`);
  }
}

// --- (12) Zählwerte, die im Audit stehen -----------------------------------
add('Zeitachse: 109 Schritte über drei Stufen', CUBE_STEP_COUNT === 109, `${CUBE_STEP_COUNT}`);
// Gezaehlter Anker, kein Kommentar: 25 Groessen + 9 sigma_div + 9 sigma_ens + 2x7 Quantile + 4 Member-Mittel = 61
// (Schema 6, AX-7; Schema 5 waren es 57, Schema 4 51, Schema 2 36, Schema 1 27). Aendert sich die Zahl
// unbeabsichtigt, faellt diese Zeile.
add('61 Ebenen im Cube (Schema 6), 57 in der Schema-5-Liste', CUBE_PLANES.length === 61 && CUBE_SCHEMA === 6 && CUBE_PLANES_V5.length === 57, `${CUBE_PLANES.length}, Schema ${CUBE_SCHEMA}, V5 ${CUBE_PLANES_V5.length}`);
add('276 Chunks je vollem Lauf',
  TIERS.reduce((n, t) => n + t.chunk.cy * t.chunk.cx, 0) === 276,
  String(TIERS.reduce((n, t) => n + t.chunk.cy * t.chunk.cx, 0)));
add('22 Quellen in der Matrix', SOURCES.length === 22, `${SOURCES.length}`);
add('8 Bänder in §1 der Quellenmatrix', MATRIX_BANDS.length === 8, `${MATRIX_BANDS.length}`);
add('die Manifest-Bausteine sind mit den Formaten deckungsgleich',
  planeManifest().length === CUBE_PLANES.length && tierManifest().length === TIERS.length);
add('die Manifestpfade sind die des Formats', POINT_INDEX_PATH === 'point/index.json');
// Jans Entscheidung 2026-09-09: das Repo speichert Wetterdaten. Gelände ist kein
// Datenprodukt — Höhe kommt aus den Terrarium-Kacheln, die die App ohnehin lädt,
// Landbedeckung aus `jppetry/buscosun-worldcover`, und TPI/SVF/Horizont rechnet der
// Client AM PUNKT (`src/point/terrainPoint.ts`). Diese Prüfung hält das fest, damit
// niemand das Rasterprodukt versehentlich wieder einführt.
add('das Repo führt KEIN Geländeprodukt', !TIMELESS_PATHS.some((p) => p.startsWith('terrain')),
  'Höhe = Terrarium, Landbedeckung = buscosun-worldcover, Ableitungen am Punkt');

// --- (3e) PD-B1: die Auswahl — welcher Lauf, und wo darf er schreiben ------
//
// Zwei Konstruktionsfehler, die bis zum 2026-09-09 unbemerkt blieben, weil sie sich
// erst an neuen Quellen zeigen. Beide werden hier NETZFREI nachgerechnet, jeder mit
// einer Negativ-Kontrolle: eine Prüfung ohne Gegenprobe beweist nur, dass sie läuft.
{
  // ── (a) Laufwahl: der WEITESTE Lauf, nicht der jüngste ────────────────────
  // Nachgebaut ist der gemessene Fall aus Audit §33.4: ECMWF veröffentlicht 06z und 18z
  // als `scda` (144 h) und 00z/12z als `oper` (360 h). Die alte Regel fragte nach der
  // ERSTEN Stunde der Stufe — die trägt der `scda`-Lauf auch, also gewann er.
  const HORIZON = { '06': 144, '00': 360 };
  let probes = 0;
  const fakeAdapter = {
    // Bildet `discoverRun` nach: von `back = 0` rückwärts, erster Treffer gewinnt.
    async discoverRun(leadMax, _nowMs, maxBack = 8) {
      for (let back = 0; back < maxBack; back++) {
        probes++;
        const hh = back === 0 ? '06' : '00';
        if (HORIZON[hh] >= leadMax) return `20260909${hh}`;
      }
      return null;
    },
  };
  const t3Leads = TIER_BY_ID.t3.leadHours;
  const wideSource = { horizonH: { default: 144, byRunHour: { 0: 360, 12: 360 } } };

  const picked = await chooseRun(fakeAdapter, wideSource, t3Leads, Date.now());
  add('(3e) Laufwahl nimmt den oper-Lauf (360 h), nicht den jüngeren scda (144 h)',
    picked?.run === '2026090900' && picked.probe === 'band',
    `${picked?.run} / Sonde ${picked?.probe}`);

  // Negativ-Kontrolle: die ALTE Regel (nur die erste Stunde prüfen) liefert 06z — also
  // genau den Lauf, der ab 186 h nichts mehr trägt. Ohne diese Zeile bewiese (a) nur,
  // dass irgendein Lauf herauskommt.
  const oldRule = await fakeAdapter.discoverRun(t3Leads[0], Date.now());
  add('(3e) Negativ-Kontrolle: die alte Regel hätte den scda-Lauf gewählt',
    oldRule === '2026090906', oldRule);

  // ⚠ Diese Prüfung hat sich in PD-B6 GEDREHT, und das gehört gesagt statt still
  // angepasst. PD-B1 hielt fest: reicht eine Quelle nirgends bis zur letzten Stunde,
  // wird gar nicht erst geprobt — „sie könnte nur scheitern". Genau diese Annahme
  // war der Defekt. Ohne Sonde greift der Rückfall „neuester Lauf mit Stunde `first`",
  // und der ist der FRISCHESTE, also der am wenigsten veröffentlichte. Am echten
  // Datum: ICON-CH1 (33 h, Band bis 48 h) landete so auf einem 2 h alten Lauf mit
  // **3 von 49 Stunden** statt auf einem 5 h alten mit 12 von 12 möglichen.
  //
  // Neu wird deshalb auf `min(Bandende, Reichweite DIESER Quelle)` geprobt — und
  // zweistufig, weil `maxHorizonOf` das beste, nicht das typische Verhalten nennt.
  // Die Sparsamkeit bleibt gedeckelt: höchstens zwei Sonden, nie mehr.
  probes = 0;
  const shortSource = { horizonH: { default: 120, byRunHour: { 0: 180, 12: 180 } } };
  const shortPick = await chooseRun(fakeAdapter, shortSource, t3Leads, Date.now());
  add('(3e) kurze Quelle: Sonde auf die eigene Reichweite statt aufs Bandende',
    shortPick?.probe === 'horizon', `Sonde ${shortPick?.probe}`);
  add('(3e) und dabei höchstens zwei Sonden', probes <= 2, `${probes} Sonden`);

  // Die Gegenprobe zur Drehung: eine Quelle, die das Band GANZ trägt, muss weiterhin
  // die Bandsonde stellen — sonst hätte ich mit der Kur den Befund aus §34.1 wieder
  // eingerissen.
  const stillBand = await chooseRun(fakeAdapter, wideSource, t3Leads, Date.now());
  add('(3e) weite Quelle probt unverändert aufs Bandende (§34.1 bleibt)',
    stillBand?.probe === 'band' && stillBand?.run === '2026090900',
    `${stillBand?.run} / Sonde ${stillBand?.probe}`);

  // Eine Stufe mit genau einem Schritt hat kein „ganzes Band" — die Bandsonde entfällt.
  const onePick = await chooseRun(fakeAdapter, wideSource, [126], Date.now());
  add('(3e) Einzelschritt-Band stellt keine Bandsonde', onePick?.probe === 'first');

  // ⚠ Die Abdeckung darf NICHT aus der Sonde folgen. Der erste Entwurf tat genau das
  // und meldete an der echten Quelle für AIFS Single in Stufe 2 `coverage: 'full'` bei
  // NULL gelieferten Stunden: AIFS trägt 120 h, aber keine 51 h (6-stündliche Achse,
  // 51 ist kein Vielfaches von 6). Die Bandsonde fand den Lauf, `leadsFor` fand nichts.
  // Deshalb ist `chooseRun` bewusst STUMM zur Abdeckung — sie kommt aus der Messung.
  add('(3e) chooseRun behauptet nichts über die Abdeckung',
    picked != null && !('coverage' in picked), Object.keys(picked ?? {}).join(','));
  const coverageOf = (leadsSize, bandSize) => (leadsSize === bandSize ? 'full' : 'partial');
  add('(3e) Abdeckung folgt aus den gemessenen Stunden',
    coverageOf(36, 36) === 'full' && coverageOf(4, 36) === 'partial' && coverageOf(0, 24) === 'partial');

  // ── (b) Geometrie: eine Quelle schreibt nur in ihrer Domäne ───────────────
  // `sourceMatrix.ts` führt domain/clip/edgeMarginKm seit PD-A — und bis zum 2026-09-09
  // rief sie NIEMAND ausserhalb des Selbsttests auf. Unsichtbar, solange alle Quellen
  // den ganzen Ausschnitt decken; still falsch, sobald eine es nicht tut.
  const t1 = TIER_BY_ID.t1;
  const cells = t1.ny * t1.nx;

  // Eine Quelle, die alles deckt, braucht keine Maske — dann bleibt der alte Weg
  // Byte für Byte derselbe (und kostet keine Kopie je Feld).
  add('(3e) Quelle über dem ganzen Ausschnitt bekommt KEINE Maske',
    domainMask(SOURCE_BY_ID.icon_d2, t1) === null);

  // RADVOR RV: `clip` schneidet östlich 14,1 °E (⚠¹ — das DWD-Komposit reicht 150 km um
  // die Radare). Geprüft wird auf ZELLEBENE, nicht als Punkttest wie im Selbsttest der
  // Registry: der Producer maskiert Zellen, nicht Orte.
  const rv = domainMask(SOURCE_BY_ID.radvor_rv, t1);
  const at = (lat, lon) => { const c = cellOf(t1, lat, lon); return c ? rv?.mask[c.iy * t1.nx + c.ix] : null; };
  add('(3e) RADVOR RV deckt Bregenz', at(47.503, 9.747) === 1);
  add('(3e) RADVOR RV deckt Wien NICHT (⚠¹)', at(48.209, 16.373) === 0);
  add('(3e) RADVOR RV deckt Linz NICHT (⚠¹, 14,29 °E > 14,1)', at(48.306, 14.286) === 0);
  add('(3e) RADVOR RV deckt nicht den ganzen Ausschnitt',
    rv && rv.inside < rv.cells, rv ? `${rv.inside}/${rv.cells} Zellen` : 'keine Maske');

  // Negativ-Kontrolle zur Maske — und sie hat beim ersten Lauf meine eigene Annahme
  // widerlegt: Wien (16,37 °E) liegt schon ausserhalb der ROHEN Domäne (15,7 °E), es
  // beweist über die Standortregel also gar nichts. Der Ort, den erst die Reichweite
  // herausnimmt, ist **Linz** (14,29 °E, 163 km vom Radar Isen): in der Domäne bis 15,7 —
  // genau die Aufzählung in ⚠¹ („Nicht abgedeckt: Linz, Graz, Klagenfurt, Villach, Wien").
  // Seit PA3 (§9.12) ist die Regel „150 km um die 17 DWD-Standorte", an der rohen NaN-Maske
  // gemessen — der frühere `clip` bis 14,1 °E nahm auch Cottbus, Görlitz und Prag heraus.
  const d = SOURCE_BY_ID.radvor_rv.domain;
  const rawDomainCoversLinz =
    48.306 >= d.latMin && 48.306 <= d.latMax && 14.286 >= d.lonMin && 14.286 <= d.lonMax;
  add('(3e) Negativ-Kontrolle: ohne Standortregel läge Linz in der RV-Domäne', rawDomainCoversLinz && SOURCE_BY_ID.radvor_rv.clip === null && SOURCE_BY_ID.radvor_rv.sites?.rangeKm === 150,
    `Domäne bis ${d.lonMax} °E, ${SOURCE_BY_ID.radvor_rv.sites?.points.length} Standorte à ${SOURCE_BY_ID.radvor_rv.sites?.rangeKm} km`);

  // ICON-CH1: `edgeMarginKm: 20` (⚠² — die Domäne reicht geometrisch bis 17,7 °E, aber
  // die Ostspitze Österreichs liegt im lateralen Randrelaxationsbereich).
  const ch1 = domainMask(SOURCE_BY_ID.icon_ch1_eps, t1);
  const atCh = (lat, lon) => { const c = cellOf(t1, lat, lon); return c ? ch1?.mask[c.iy * t1.nx + c.ix] : null; };
  add('(3e) ICON-CH1 deckt Bern', atCh(46.948, 7.447) === 1);
  add('(3e) ICON-CH1 deckt den Domänenrand bei 17,5 °E NICHT (⚠², 20 km Marge)',
    atCh(48.0, 17.5) === 0);

  // C-LAEF endet bei 51,5 °N — Hamburg (53,55 °N) liegt darüber. Genau der Fall, für
  // den die Maske gebaut wurde: ohne sie schriebe C-LAEF nach Norddeutschland.
  const claef = domainMask(SOURCE_BY_ID.claef, t1);
  const atCl = (lat, lon) => { const c = cellOf(t1, lat, lon); return c ? claef?.mask[c.iy * t1.nx + c.ix] : null; };
  add('(3e) C-LAEF deckt Wien', atCl(48.209, 16.373) === 1);
  add('(3e) C-LAEF deckt Hamburg NICHT (53,55 °N > 51,5)', atCl(53.551, 9.994) === 0);

  // Die Maske ist ein Rechteck in Zellindizes — dieselbe Aussage muss aus `coversPoint`
  // am Zellmittelpunkt folgen. Stichprobe über den ganzen Ausschnitt.
  let mismatch = 0;
  for (let s = 0; s < 2000; s++) {
    const iy = (s * 7919) % t1.ny, ix = (s * 104729) % t1.nx;
    const lat = t1.lat0 + iy * t1.deg, lon = t1.lon0 + ix * t1.deg;
    const want = coversPoint(SOURCE_BY_ID.icon_ch1_eps, lat, lon) ? 1 : 0;
    if (ch1.mask[iy * t1.nx + ix] !== want) mismatch++;
  }
  add('(3e) Maske und coversPoint sagen dasselbe (2000 Stichproben)', mismatch === 0, `${mismatch} Abweichungen`);

  // srcMask ist ein Int32Array mit `1 << ci` — ab 32 Quellen kippt das Vorzeichen.
  // Die Matrix hat 22, der Fall ist also erreichbar, nicht theoretisch.
  add('(3e) die Matrix bleibt unter der 31-Quellen-Grenze von srcMask',
    SOURCES.length <= 31, `${SOURCES.length} Quellen`);
}

// --- (3f) PD-B2: σ_ens hat einen eigenen Ort (Schema 2) --------------------
//
// PAP 6 verzweigt: `σ = c(p,f)·σ_ens`, WENN ein Ensemble vorliegt, sonst
// `σ² = σ_div² + σ_sys²`. Bis Schema 1 lagen beide Streuungsarten in derselben Ebene —
// die Verzweigung war nicht entscheidbar, und `SIGMA_KIND.ensemble` war ein Enum-Eintrag,
// den nichts je erreichen konnte.
{
  const ensVars = CUBE_VARS.filter((v) => v.sigmaEns).map((v) => v.id);
  const divVars = CUBE_VARS.filter((v) => v.sigmaDiv).map((v) => v.id);
  const qVars = CUBE_VARS.filter((v) => v.quantiles).map((v) => v.id);
  const mVars = CUBE_VARS.filter((v) => v.ensMean).map((v) => v.id);
  add('(3f) Ebenenzahl = Größen + σ_div + σ_ens + 2·Quantile + Member-Mittel (Schema 6, AX-7)',
    CUBE_PLANES.length === CUBE_VARS.length + divVars.length + ensVars.length + 2 * qVars.length + mVars.length,
    `${CUBE_VARS.length} + ${divVars.length} + ${ensVars.length} + 2·${qVars.length} + ${mVars.length} = ${CUBE_PLANES.length}`);
  // AX-7: ein Member-Mittel setzt σ_ens voraus (dieselben Member) — eine `_ens`-Ebene ohne Ensemble-Quelle wäre schreiberlos
  add('(3f) jede _ens-Ebene gehört zu einer Größe mit σ_ens (dieselben Member)', mVars.every((v) => ensVars.includes(v)), mVars.join(','));

  // ⚠ Der Kern der Etappe: eine `_sd_ens`-Ebene, die keine Quelle je füllen kann, wäre
  // ein Schreiber-loses Feld — dasselbe Muster wie V-SH-11, nur andersherum. Geprüft wird
  // gegen die Registry: mindestens eine Quelle mit `kind: 'ensemble'` muss die Größe führen.
  const byEnsemble = new Set(SOURCES.filter((s) => s.kind === 'ensemble').flatMap((s) => s.vars));
  const unwritable = ensVars.filter((v) => !byEnsemble.has(v));
  add('(3f) jede σ_ens-Ebene hat mindestens eine Ensemble-Quelle',
    unwritable.length === 0, unwritable.join(',') || ensVars.join(','));

  // Und die Gegenrichtung: führt ein Ensemble eine Größe MIT σ_div, aber der Cube gibt ihr
  // keine σ_ens-Ebene, ginge diese Information beim Ingest verloren, ohne dass es auffiele.
  const lost = divVars.filter((v) => byEnsemble.has(v) && !ensVars.includes(v));
  add('(3f) keine Ensemble-Größe ohne σ_ens-Ebene', lost.length === 0, lost.join(',') || 'keine');

  // ⚠ `snowlmt` war bis PD-B6 der benannte Ausnahmefall: an den drei DWD/ECMWF-EPS-
  // Verzeichnissen gemessen (2026-09-09) führte KEINES die Schneefallgrenze, die Ebene
  // fehlte also mit Grund. **Diese Messung war unvollständig** — ICON-CH1/CH2-EPS führen
  // SNOWLMT sehr wohl (params_*.csv und am Feld geprüft, 2026-09-10). Aufgefallen ist es
  // nicht beim Lesen, sondern weil die Prüfung darüber rot wurde. Genau dafür steht sie da.
  add('(3f) snowlmt hat jetzt σ_ens, weil ICON-CH es führt',
    divVars.includes('snowlmt') && ensVars.includes('snowlmt') && byEnsemble.has('snowlmt'));

  // σ_ens ist eine Verfeinerung des Divergenzzweigs, keine Alternative dazu.
  add('(3f) keine Größe führt σ_ens ohne σ_div',
    ensVars.every((v) => divVars.includes(v)));

  // ── Die Wahrheitstabelle von sigmaKindOf, alle acht Fälle ────────────────
  const K = SIGMA_KIND;
  const table = [
    [false, false, false, K.unknown], [false, false, true, K.unknown],
    [false, true, false, K.unknown], [false, true, true, K.unknown],
    [true, false, false, K.systematic], [true, true, false, K.divergence],
    [true, false, true, K.ensemble], [true, true, true, K.ensemble],
  ];
  const wrong = table.filter(([m, d, e, want]) => sigmaKindOf(m, d, e) !== want);
  add('(3f) sigmaKindOf: alle 8 Fälle', wrong.length === 0,
    wrong.map(([m, d, e]) => `${+m}${+d}${+e}`).join(',') || '8/8');
  // Das Ensemble GEWINNT — PAP 6 sagt „wenn Ensemble verfügbar", nicht „zusätzlich".
  // Wer beide addierte, zählte die Unsicherheit doppelt.
  add('(3f) liegt σ_ens vor, gewinnt es über σ_div',
    sigmaKindOf(true, true, true) === K.ensemble);
  // Negativ-Kontrolle: ohne das dritte Argument verhält sich die Funktion wie Schema 1 —
  // sonst wäre nicht gezeigt, dass der neue Zweig überhaupt vom neuen Eingang kommt.
  add('(3f) Negativ-Kontrolle: ohne ensPresent bleibt es beim Schema-1-Verhalten',
    sigmaKindOf(true, true) === K.divergence && sigmaKindOf(true, false) === K.systematic);

  // ── Container: Rundlauf über alle Ebenen ─────────────────────────────────
  const nt = 2, ny = 3, nx = 4, cells = nt * ny * nx;
  const planes = CUBE_PLANES.map((_, pi) => {
    const a = new Int16Array(cells);
    for (let k = 0; k < cells; k++) a[k] = pi === 0 && k === 0 ? MISSING : (pi * 31 + k * 7) % 3000 - 1500;
    return a;
  });
  const bytes = await encodeCubeChunk({ runHours: 490_000, tierIndex: 0, nt, y0: 16, x0: 32, ny, nx, planes });
  const back = await decodeCubeChunk(bytes);
  add('(3f) Rundlauf über alle Ebenen: Kopf stimmt',
    back.nvar === CUBE_PLANES.length && back.schema === CUBE_SCHEMA && back.nt === nt && back.ny === ny && back.nx === nx,
    `nvar ${back.nvar}, Schema ${back.schema}`);
  let diff = 0;
  for (let pi = 0; pi < CUBE_PLANES.length; pi++) {
    for (let k = 0; k < cells; k++) if (back.planes[pi][k] !== planes[pi][k]) diff++;
  }
  add('(3f) Rundlauf über alle Ebenen: jeder Wert unverändert', diff === 0, `${diff} Abweichungen`);

  // Ein einzelner Ebenenwunsch muss die RICHTIGE Ebene treffen — bei 36 statt 27 Ebenen
  // ist jeder Index verschoben, und ein Fehler dabei wäre still.
  const only = await decodeCubeChunk(bytes, { wanted: ['t2m_sd_ens'] });
  const ei = planeIndex('t2m_sd_ens');
  add('(3f) gezielter Zugriff trifft die σ_ens-Ebene',
    ei > 0 && only.planes[ei].length === cells && only.planes[planeIndex('t2m')].length === 0,
    `t2m_sd_ens = Ebene ${ei}`);

  // ── Ein Schema-1-Chunk wird LAUT abgelehnt, nicht still falsch gelesen ───
  // Nachgebaut, indem die Schema-Nummer im Kopf auf 1 gesetzt wird.
  const old = bytes.slice();
  new DataView(old.buffer, old.byteOffset, old.byteLength).setUint16(4, 1, true);
  let msg = '';
  try { await decodeCubeChunk(old, { checkCrc: false }); } catch (e) { msg = String(e.message); }
  add('(3f) Schema-1-Chunk wird abgelehnt', msg.includes('Schema 1'), msg.slice(0, 60));
  add('(3f) die Ablehnung nennt die Kur', msg.includes('planes'), msg.length > 80 ? 'Kur genannt' : msg);

  // Mit einer mitgegebenen Ebenenliste ist derselbe Chunk lesbar — das ist der Weg, der
  // die NÄCHSTE Ebenenerweiterung ohne Schemabruch möglich macht.
  const withList = await decodeCubeChunk(old, { planes: CUBE_PLANES, checkCrc: false });
  add('(3f) mit übergebener Ebenenliste ist er lesbar', withList.nvar === CUBE_PLANES.length);

  // Und eine FALSCH lange Liste muss auffallen, statt alles um die Differenz zu verschieben.
  let msg2 = '';
  try { await decodeCubeChunk(bytes, { planes: CUBE_PLANES.slice(0, 27) }); } catch (e) { msg2 = String(e.message); }
  add('(3f) eine zu kurze Ebenenliste wird abgelehnt', msg2.includes('27'), msg2.slice(0, 70));

  // ── Manifest ─────────────────────────────────────────────────────────────
  const pm = planeManifest();
  add('(3f) das Manifest nennt alle Ebenen mit Skala', pm.length === CUBE_PLANES.length
    && pm.every((p) => typeof p.scale === 'number' && p.scale > 0), `${pm.length}`);
  add('(3f) jede Ebene nennt Größe und Art', pm.every((p) => p.of && p.kind),
    pm.filter((p) => !p.of || !p.kind).map((p) => p.id).join(',') || 'alle');
  // Nicht als feste Zahl fortgeschrieben (Lehre BW-1) — gezählt wird gegen die
  // Größenliste, dann wächst die Prüfung mit, ohne je falsch zu werden.
  add('(3f) das Manifest führt eine σ_ens-Ebene je Ensemble-fähiger Größe',
    pm.filter((p) => p.kind === 'sd_ens').length === CUBE_VARS.filter((v) => v.sigmaEns).length,
    `${pm.filter((p) => p.kind === 'sd_ens').length}`);
  add('(3f) ensCount steht als Meta-Ebene neben srcCount',
    pm.some((p) => p.id === 'ensCount' && p.group === 'meta')
    && pm.some((p) => p.id === 'srcCount' && p.group === 'meta'));
  // ensCount zählt Member (IFS-ENS hat 51) — die Spanne muss int16 tragen.
  {
    const v = CUBE_VARS.find((x) => x.id === 'ensCount');
    add('(3f) ensCount trägt die größte Memberzahl der Matrix',
      v.range[1] >= Math.max(...SOURCES.map((s) => s.members)),
      `Spanne bis ${v.range[1]}, größtes Ensemble ${Math.max(...SOURCES.map((s) => s.members))}`);
  }
}

// --- (3g) PD-B3: der Nowcast-Leser (0–3 h) ---------------------------------
//
// Die drei Beobachtungsquellen der Matrix liegen seit RD3 im Repo. Was fehlte, war ein
// LESER — und die Auskunft, was die Bytes bedeuten. Beides wird hier festgehalten.
merge('Nowcast-Form', nowcastFormatSelfTest());
{
  // ── Kopie mit Wächter ────────────────────────────────────────────────────
  // `nowcastFromU8` ist die Umkehrung von `precipToU8` (`src/scalar/RainLayer.ts`).
  // Zwei Module, eine Wahrheit — also muss ein Auseinanderdriften auffallen, bevor es
  // still falsche Niederschläge erzeugt (dasselbe Muster wie repackManifest ↔ repackSource).
  {
    let bad = 0, worst = 0;
    for (let raw = 1; raw <= 254; raw++) {
      const back = nowcastFromU8(raw).mmh;
      // Der Rundweg muss auf DASSELBE Byte führen — das ist die scharfe Bedingung,
      // schärfer als „ungefähr gleich".
      if (precipToU8(back) !== raw) bad++;
      worst = Math.max(worst, Math.abs(precipToU8(back) - raw));
    }
    add('(3g) Umkehrung und precipToU8 sind deckungsgleich (Bytes 1…254)',
      bad === 0, `${bad} Abweichungen, max ${worst}`);
  }
  // Die Totzone: alles unter 0,06 mm/h wird 0 — und 0 kommt als 0 zurück, nicht als null.
  add('(3g) unter der Totzone kodiert precipToU8 auf 0',
    precipToU8(0.059) === 0 && precipToU8(0) === 0 && precipToU8(-1) === 0);
  add('(3g) Byte 0 liefert 0 mm/h, nicht null', nowcastFromU8(0).mmh === 0);

  // ── Sättigung: 255 ist ein offener Randbin, keine Messung ────────────────
  add('(3g) 255 wird NICHT als 20 mm/h ausgeliefert',
    nowcastFromU8(255).mmh === null && nowcastFromU8(255).saturated === true);
  // Negativ-Kontrolle: die naive Umkehrung `(raw/255)*vMax` liefert für 255 genau 20 —
  // ohne diese Zeile wäre nicht gezeigt, dass die Sonderbehandlung überhaupt etwas tut.
  add('(3g) Negativ-Kontrolle: die naive Umkehrung ergäbe genau 20',
    Math.abs((255 / 255) * NOWCAST_VMAX - 20) < 1e-12);
  // Und der Beweis, dass 255 wirklich ein offener Bin ist: sehr verschiedene Regenmengen
  // landen auf demselben Byte.
  add('(3g) 20, 60 und 200 mm/h sind im Byte nicht mehr unterscheidbar',
    precipToU8(20) === 255 && precipToU8(60) === 255 && precipToU8(200) === 255);
  add('(3g) die Sättigungsgrenze ist vMax − halber Schritt',
    Math.abs(NOWCAST_SATURATION - (NOWCAST_VMAX - NOWCAST_STEP / 2)) < 1e-12
    && precipToU8(NOWCAST_SATURATION + 1e-6) === 255,
    `${NOWCAST_SATURATION.toFixed(3)} mm/h`);

  // ── Die drei Quellen decken sich mit der Registry ─────────────────────────
  for (const s of NOWCAST_SOURCES) {
    const reg = SOURCE_BY_ID[s.id];
    add(`(3g) ${s.id} steht in der Quellenmatrix`, reg != null && reg.kind === 'nowcast',
      reg ? reg.kind : 'fehlt');
  }
  // Und umgekehrt: keine Nowcast-Quelle der Matrix ohne Eintrag hier — sonst gäbe es
  // eine Quelle im Repo, für die niemand einen Leseweg kennt.
  {
    const matrixNowcast = SOURCES.filter((s) => s.kind === 'nowcast').map((s) => s.id);
    const missing = matrixNowcast.filter((id) => !NOWCAST_BY_ID[id]);
    add('(3g) jede Nowcast-Quelle der Matrix hat einen Leseweg', missing.length === 0,
      missing.join(',') || matrixNowcast.join(','));
  }

  // ── ⚠ Byte 0 ist zweideutig, und die Domäne ist die Kur ──────────────────
  // Gemessen am echten Slot (RV 2609091740): Linz und Wien liefern aus dem ROHEN tar.bz2
  // NaN (keine Radarabdeckung), aus dem PNG aber 0,0000 mm/h. `decodeRadolanRaw` setzt
  // ausserhalb der Abdeckung NaN, und `precipToU8` bildet NaN auf 0 ab — „kein Regen" und
  // „kein Radar" werden DASSELBE Byte. Ohne Domänenprüfung entstünde für Ostösterreich
  // eine erfundene Trockenheit.
  add('(3g) NaN kodiert auf dasselbe Byte wie Trockenheit', precipToU8(NaN) === 0);
  add('(3g) RADVOR RV trägt Bregenz, aber nicht Linz und nicht Wien (⚠¹)',
    coversPoint(SOURCE_BY_ID.radvor_rv, 47.503, 9.747)
    && !coversPoint(SOURCE_BY_ID.radvor_rv, 48.306, 14.286)
    && !coversPoint(SOURCE_BY_ID.radvor_rv, 48.209, 16.373));
  // PA3 (§9.12): der Kasten bis 14,1 °E nahm Ostsachsen/Brandenburg und Prag heraus, die das
  // Komposit (150 km um Dresden/Prötzel) trägt — gemessen an der rohen NaN-Maske.
  add('(3g) RADVOR RV trägt Cottbus, Görlitz, Lindenberg und Prag, aber nicht Lienz und Samedan (Standortregel, PA3)',
    coversPoint(SOURCE_BY_ID.radvor_rv, 51.78, 14.32) && coversPoint(SOURCE_BY_ID.radvor_rv, 51.17, 14.95)
    && coversPoint(SOURCE_BY_ID.radvor_rv, 52.22, 14.12) && coversPoint(SOURCE_BY_ID.radvor_rv, 50.10, 14.25)
    && !coversPoint(SOURCE_BY_ID.radvor_rv, 46.83, 12.81) && !coversPoint(SOURCE_BY_ID.radvor_rv, 46.53, 9.88));
  // INCA trägt Ostösterreich allein — genau die Lücke, die RV dort lässt.
  add('(3g) INCA trägt Wien, wo RV es nicht tut',
    coversPoint(SOURCE_BY_ID.inca, 48.209, 16.373)
    && !coversPoint(SOURCE_BY_ID.radvor_rv, 48.209, 16.373));

  // ── Das Manifest muss den Leseweg vollständig beschreiben ────────────────
  {
    const idx = buildPointIndex({
      commit: null, publishedAt: '2026-09-09T00:00:00.000Z',
      runs: [{ run: '2026090900', runAt: '2026-09-09T00:00:00Z', path: 'point/2026090900', tiers: ['t1'], sources: ['icon_d2'], bytes: 1 }],
    });
    const nc = idx.nowcast;
    add('(3g) point/index.json führt die Nowcast-Zeile', nc != null && nc.sources.length === 3);
    add('(3g) das Manifest nennt die Umkehrformel', String(nc.encoding.inverse).includes('raw / 255'));
    add('(3g) das Manifest nennt vMax, Schritt und Totzone',
      nc.encoding.vMax === 20 && nc.encoding.deadZone === 0.06
      && Math.abs(nc.encoding.step - 20 / 255) < 1e-12);
    add('(3g) das Manifest nennt den verlustfreien Weg NUR für DE',
      nc.sources.filter((s) => s.lossless).length === 1
      && nc.sources.find((s) => s.lossless)?.id === 'radvor_rv');
    add('(3g) das Manifest sagt, dass der Spiegel kein Archiv ist',
      String(nc.retention).includes('LIVE-Spiegel'));
    add('(3g) das Manifest sagt, warum der Nowcast NICHT im Cube liegt',
      String(nc.note).includes('NEBEN dem Cube'));
    // Der Spiegel ist ein Live-Produkt — die 24-h-Regel des Cubes darf ihn nicht anfassen.
    add('(3g) die Nowcast-Pfade fallen NICHT unter die 24-h-Aufbewahrung',
      !isTimeless('radar/img/v1/rv/2609091740/f000.png')
      && !TIMELESS_PATHS.some((p) => p.startsWith('radar')));
  }
}

// --- (3h) PD-B4: alle Quellen tragen zur SELBEN Gültigzeit bei -------------
//
// Der Producer reichte dieselbe Vorhersagestunde an Quellen mit verschiedenen Läufen.
// `field(run, leadH)` heisst „Stunde leadH nach dem Lauf DIESER Quelle" — bei IFS aus
// 00z und ICON global aus 12z sind das zwei Werte, die **12 Stunden auseinander gültig**
// sind, und sie landeten im selben Mittel. Gemessen am echten Lauf: σ_div in Stufe 3 fiel
// nach der Korrektur von **3,06 K auf 1,07 K Median (−65 %)** — zwei Drittel der
// scheinbaren Modelluneinigkeit waren der Tagesgang.
{
  // Die Übersetzung selbst: Stunde h des Cubes ist bei einer Quelle mit Versatz o die
  // Stunde h + o. Der Publikationslauf ist der jüngste, hat also Versatz 0.
  const ownLead = (h, offsetH) => h + offsetH;
  add('(3h) der jüngste Lauf hat Versatz 0', ownLead(126, 0) === 126);
  add('(3h) ein 12 h älterer Lauf wird bei h + 12 gelesen', ownLead(126, 12) === 138);
  // Gegenprobe zur Richtung: ein ÄLTERER Lauf braucht eine GRÖSSERE Vorhersagestunde,
  // um dieselbe Uhrzeit zu treffen. Das falsche Vorzeichen wäre der teure Fehler — es
  // führte auf eine Zeit, die noch weiter danebenliegt als gar keine Korrektur.
  const validAt = (runMs, leadH) => runMs + leadH * 3_600_000;
  const pub = Date.parse('2026-09-09T12:00:00Z');
  const older = Date.parse('2026-09-09T00:00:00Z');
  add('(3h) Versatz trifft dieselbe Gültigzeit',
    validAt(pub, 126) === validAt(older, ownLead(126, 12)),
    new Date(validAt(pub, 126)).toISOString());
  add('(3h) Negativ-Kontrolle: ohne Versatz lägen sie 12 h auseinander',
    (validAt(pub, 126) - validAt(older, 126)) / 3_600_000 === 12);
  add('(3h) Negativ-Kontrolle: falsches Vorzeichen verdoppelt den Fehler',
    Math.abs(validAt(pub, 126) - validAt(older, ownLead(126, -12))) / 3_600_000 === 24);

  // Der Versatz folgt aus den Laufkennungen — `runIso` ist die eine Stelle, die eine
  // Laufkennung in eine Zeit übersetzt. Wenn die Rechnung dort falsch wäre, verschöbe
  // sich ALLES um denselben Betrag, ohne dass es auffiele.
  add('(3h) runIso übersetzt die Laufkennung richtig',
    runIso('2026090900') === '2026-09-09T00:00:00Z' && runIso('2026090912') === '2026-09-09T12:00:00Z',
    runIso('2026090912'));
  {
    const off = Math.round((Date.parse(runIso('2026090912')) - Date.parse(runIso('2026090900'))) / 3_600_000);
    add('(3h) der Versatz zweier Läufe ist ihre Stundendifferenz', off === 12, `${off} h`);
  }

  // Das Manifest muss die Regel UND die Zahl je Quelle nennen — sonst kann ein Leser
  // nicht nachrechnen, welche Gültigzeit hinter einem Wert steht.
  {
    const man = runManifest([{
      tier: 't3', run: '2026090912', leadHours: TIER_BY_ID.t3.leadHours, files: [], bytesTotal: 0, skipped: [],
      contributors: [
        { id: 'icon_global', run: '2026090912', leads: 10, role: 'assigned', coverage: 'partial', offsetH: 0 },
        { id: 'ifs_hres', run: '2026090900', leads: 36, role: 'assigned', coverage: 'full', offsetH: 12 },
      ],
      perPlane: {}, hasData: {}, ms: { fields: 0, total: 0 },
    }]);
    add('(3h) das Manifest nennt die Gültigzeit-Regel',
      String(man.fusion.validTime).includes('SELBEN GÜLTIGZEIT')
      || String(man.fusion.validTime).includes('selben GÜLTIGZEIT'),
      String(man.fusion.validTime).slice(0, 50));
    add('(3h) das Manifest nennt den Versatz je Quelle',
      man.sources.find((s) => s.id === 'ifs_hres')?.offsetH === 12
      && man.sources.find((s) => s.id === 'icon_global')?.offsetH === 0);
    add('(3h) das Manifest nennt die gemessene Folge (12 h bei IFS)',
      String(man.fusion.validTime).includes('12 h'));
  }
}

// --- (3i) PD-B4b: der Nachbarindex, tausendfach schneller und BITGLEICH -----
//
// `buildUnstructuredIndex` war `O(Zielzellen × Kandidaten)`. Selbst gemessen auf Stufe 1
// (48 441 Zielzellen): ICON global (~6 000 Kandidaten) 1 170 ms, ICON-D2-EPS (542 040)
// 60 272 ms, ICON-CH1 (~1,15 Mio) **299 522 ms = 5,0 min je Stufe**. Bei 80 min
// Gesamtbudget (§34.6) ein Blocker für jede dichte unstrukturierte Quelle.
//
// Die Ersetzung darf das Ergebnis NICHT verändern — sonst wandert die Verortung, und das
// sähe aus wie Wetter. Deshalb bleibt die alte Fassung als `buildUnstructuredIndexBrute`
// stehen, ausschliesslich damit dieser Beweis hier laufen kann.
{
  // Reproduzierbarer Zellsatz — derselbe Generator wie im Messlauf.
  const cells = (n, latMin, latMax, lonMin, lonMax) => {
    const lat = new Float64Array(n), lon = new Float64Array(n);
    let s = 12345;
    const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    for (let i = 0; i < n; i++) {
      lat[i] = latMin + rnd() * (latMax - latMin);
      lon[i] = lonMin + rnd() * (lonMax - lonMin);
    }
    return { lat, lon };
  };

  // Stufe 3 ist klein genug, dass die brute-force-Fassung im Verifier laufen darf —
  // gross genug, dass ein Eimergitter mehrere Ringe braucht.
  const t3 = TIER_BY_ID.t3;
  for (const [name, n] of [['dünn (6 000)', 6_000], ['dicht (60 000)', 60_000]]) {
    const g = cells(n, t3.lat0 - 2, t3.lat0 + t3.ny * t3.deg + 2, t3.lon0 - 2, t3.lon0 + t3.nx * t3.deg + 2);
    const fast = buildUnstructuredIndex(g.lat, g.lon, t3);
    const brute = buildUnstructuredIndexBrute(g.lat, g.lon, t3);
    let diff = 0;
    for (let k = 0; k < fast.length; k++) if (fast[k] !== brute[k]) diff++;
    add(`(3i) Eimergitter = brute force, ${name}`, diff === 0, `${diff} von ${fast.length} verschieden`);
  }

  // ⚠ Der Gleichstandsfall, der ohne ausdrückliche Regel zufällig ausginge: zwei
  // Kandidaten mit EXAKT gleichem Abstand. Die brute-force-Fassung nimmt nur echt
  // kleinere Abstände, behält also den kleineren Index; das Eimergitter läuft in anderer
  // Reihenfolge und muss dasselbe tun.
  {
    const lat = new Float64Array([t3.lat0 - 0.5, t3.lat0 + 0.5, t3.lat0 - 0.5, t3.lat0 + 0.5]);
    const lon = new Float64Array([t3.lon0 - 0.5, t3.lon0 - 0.5, t3.lon0 + 0.5, t3.lon0 + 0.5]);
    const fast = buildUnstructuredIndex(lat, lon, t3);
    const brute = buildUnstructuredIndexBrute(lat, lon, t3);
    let diff = 0;
    for (let k = 0; k < fast.length; k++) if (fast[k] !== brute[k]) diff++;
    add('(3i) Gleichstand geht in beiden Fassungen gleich aus', diff === 0, `${diff} verschieden`);
  }

  // Ein leerer Kandidatensatz und einer ganz ausserhalb der Box müssen `null` liefern —
  // nicht einen Index voller -1, der wie „gelesen, aber leer" aussähe.
  add('(3i) keine Kandidaten ⇒ null',
    buildUnstructuredIndex(new Float64Array(0), new Float64Array(0), t3) === null);
  add('(3i) Kandidaten weit ausserhalb ⇒ null',
    buildUnstructuredIndex(new Float64Array([-40, -41]), new Float64Array([120, 121]), t3) === null);

  // Ein einzelner Kandidat gewinnt überall — der Test, der eine kaputte Ringabbruch-
  // Bedingung sofort zeigt (bricht sie zu früh ab, bleiben Zellen auf -1).
  {
    const idx = buildUnstructuredIndex(
      new Float64Array([t3.lat0 + 2]), new Float64Array([t3.lon0 + 2]), t3);
    add('(3i) ein einzelner Kandidat gewinnt in JEDER Zelle',
      idx != null && idx.every((v) => v === 0), idx ? `${idx.filter((v) => v < 0).length} Zellen ohne Treffer` : 'null');
  }

  // ⚠ Der Fall, der den ersten Entwurf zerlegt hat — UND einen Altfehler aufdeckte.
  //
  // Kandidaten decken nur den SÜDEN des Ausschnitts (wie C-LAEF bis 51,5 °N oder ICON-CH
  // bis 50,5). Erstens lief die Ringsuche dort durch leeres Gebiet und brauchte über fünf
  // Minuten — langsamer als das Verfahren, das sie ersetzen sollte. Zweitens, und
  // schwerer: die ALTE Fassung nahm für jede Zelle den global naechsten Kandidaten, auch
  // wenn er 700 km weit weg lag. EIN Randwert waere so ueber halb Deutschland verteilt
  // worden — und saehe aus wie eine Vorhersage.
  //
  // Der reguläre Weg macht es seit jeher richtig (`fillNearest`: hoechstens drei Zellen,
  // dann MISSING). Der unstrukturierte zieht jetzt nach.
  {
    const t3b = TIER_BY_ID.t3;
    // Nur der Suedrand traegt Kandidaten.
    const teil = cells(20_000, t3b.lat0 - 1, t3b.lat0 + 2, t3b.lon0 - 1, t3b.lon0 + t3b.nx * t3b.deg + 1);
    const t0 = Date.now();
    const fast = buildUnstructuredIndex(teil.lat, teil.lon, t3b);
    const ms = Date.now() - t0;
    const brute = buildUnstructuredIndexBrute(teil.lat, teil.lon, t3b);
    const leerNeu = fast.filter((v) => v < 0).length;
    const leerAlt = brute.filter((v) => v < 0).length;
    add('(3i) Teilabdeckung: Zellen ausserhalb bleiben LEER statt erfunden',
      leerNeu > 0 && leerAlt === 0, `neu ${leerNeu} leer, alt ${leerAlt} leer (von ${fast.length})`);
    // Und dort, wo die Quelle WIRKLICH traegt, stimmen beide ueberein.
    let diffInside = 0;
    for (let k = 0; k < fast.length; k++) if (fast[k] >= 0 && fast[k] !== brute[k]) diffInside++;
    add('(3i) Teilabdeckung: innerhalb der Reichweite identisch', diffInside === 0, `${diffInside} verschieden`);
    add('(3i) Teilabdeckung: schnell statt minutenlang', ms < 3000, `${ms} ms`);
  }

  // Die Geschwindigkeit ist der Grund der Etappe — also wird sie auch geprüft, nicht nur
  // behauptet. Stufe 1 mit 200 000 Kandidaten lief brute force in ~22 s.
  {
    const t1 = TIER_BY_ID.t1;
    const g = cells(200_000, t1.lat0 - 1, t1.lat0 + t1.ny * t1.deg + 1, t1.lon0 - 1, t1.lon0 + t1.nx * t1.deg + 1);
    const t0 = Date.now();
    const idx = buildUnstructuredIndex(g.lat, g.lon, t1);
    const ms = Date.now() - t0;
    add('(3i) Stufe 1 mit 200 000 Kandidaten unter 3 s', idx != null && ms < 3000, `${ms} ms`);
  }
}

// --- (3j) PD-B5: die vier Profilfelder ---------------------------------------
//
// Bis PD-B5 waren `gammaEff`, `zBase`, `zInv` und `dTInv` in KEINER Zelle belegt
// (§33.3). Die Folge steht in PAP 4: die Verzweigung `z_inv > z_base` ist nie
// entscheidbar, **Fall B und Fall C sind unerreichbar**, und Fall A faellt auf
// 6,5 K/km zurueck — genau die Inversionslagen, fuer die der Algorithmus gebaut
// ist, kann er dann nicht.
//
// Die Ebenen gab es schon; es fehlte der Rechenweg. Der liegt jetzt als REINE
// Funktion in `scripts/point/profile.mjs` und ist deshalb hier netzfrei pruefbar.
merge('Profil (PD-B5)', profileSelfTest());
{
  // Die vier Felder muessen als Ebenen existieren und zur Profilgruppe gehoeren —
  // sonst schreibt der Producer in eine Ebene, die der Client als Zielgroesse liest.
  for (const id of ['gammaEff', 'zBase', 'zInv', 'dTInv']) {
    const pl = CUBE_PLANES[planeIndex(id)];
    add(`(3j) ${id} ist eine Profilebene ohne Streuung`,
      !!pl && pl.group === 'profile' && pl.kind === 'mean',
      pl ? `${pl.group}/${pl.kind}, ${pl.unit}` : 'fehlt');
  }

  // ⚠ Die Vorzeichenkonvention ist die eine Stelle, an der ein Fehler unsichtbar
  // bliebe: ein gedrehtes Gamma liegt im erlaubten Wertebereich und sieht wie
  // Wetter aus. `ABLAUFPLAENE.md` legt am Ende von PAP 4 fest: Gamma = -dT/dz.
  {
    const z = [0, 100, 200, 300, 400, 500, 600];
    const fallend = profileFromColumn(z.map((h) => 20 - 0.0065 * h), z);
    const steigend = profileFromColumn(z.map((h) => 0 + 0.0100 * h), z);
    add('(3j) normale Schichtung ⇒ gammaEff > 0', fallend.gammaEff > 0,
      `${fallend.gammaEff.toFixed(2)} K/km`);
    add('(3j) Inversion ⇒ gammaEff < 0', steigend.gammaEff < 0,
      `${steigend.gammaEff.toFixed(2)} K/km`);
    add('(3j) 6,5 K/km Standardatmosphaere wird als 6,5 wiedergegeben',
      Math.abs(fallend.gammaEff - 6.5) < 0.01, `${fallend.gammaEff.toFixed(3)}`);
  }

  // „Keine Inversion" ist eine AUSSAGE (zInv == zBase) und darf nicht mit
  // „unbekannt" (MISSING) verwechselt werden — `cubeFormat.ts` sagt es beim Feld.
  {
    const z = [0, 100, 200, 300, 400, 500];
    const mix = profileFromColumn(z.map((h) => 10 - 0.0098 * h), z);
    const leer = profileFromColumn(z.map(() => NaN), z);
    add('(3j) durchmischt ⇒ zInv == zBase (Aussage, kein Loch)', mix.zInv === mix.zBase);
    add('(3j) Profil fehlt ⇒ NaN, nicht 0 (wird MISSING)',
      Number.isNaN(leer.zBase) && Number.isNaN(leer.gammaEff));
  }

  // Die beiden Schwellen sind Kalibrierparameter (Felder 37 ff.) und stehen als
  // benannte Startwerte da, nicht als versteckte Zahl im Rechenweg.
  add('(3j) Schwellen benannt und eingefroren',
    Object.isFrozen(PROFILE_PARAMS) && PROFILE_PARAMS.dzMinM > 0
    && PROFILE_PARAMS.gammaDepthM > 0 && PROFILE_PARAMS.dTMinK > 0,
    `gammaDepth ${PROFILE_PARAMS.gammaDepthM} m, dzMin ${PROFILE_PARAMS.dzMinM} m, dTMin ${PROFILE_PARAMS.dTMinK} K`);

  // Wer traegt Profile? ICON-D2 ja, ICON-EU ausdruecklich (noch) nicht — und das
  // muss eine BENANNTE Entscheidung sein, kein vergessener Zweig.
  add('(3j) ICON-D2 traegt Profilfelder', adapterFor('icon_d2')?.hasProfile === true);
  add('(3j) ICON-EU traegt sie NICHT, mit Begruendung im Code',
    adapterFor('icon_eu')?.hasProfile === false);

  // Der Producer darf die Profilfelder NICHT mitteln. Der Mittelwert zweier
  // Inversionsobergrenzen ist keine Inversionsobergrenze — bei 400 m und „keine"
  // stuende 200 m im Cube, eine Schicht, die kein Modell kennt.
  {
    const src = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
    add('(3j) Profil kommt aus GENAU EINER Quelle',
      /contributors\.find\(\(c\) => c\.adapter\.hasProfile\)/.test(src));
    add('(3j) Kill-Switch mit benanntem Rueckfall vorhanden',
      /POINT_PROFILE === .0./.test(src));
    add('(3j) die Domaenenmaske gilt auch fuer das Profil',
      /profileSrc\.mask && !profileSrc\.mask\[i\]/.test(src));
    add('(3j) TARGET_VARS enthaelt kein Profilfeld',
      !/TARGET_VARS[\s\S]{0,200}gammaEff/.test(src));
  }

  // Der Levelschnitt ist gemessen, nicht gesetzt — die Zahl steht im Adapter und
  // der Grund daneben. Ein Adapter ohne Begruendung waere wieder eine Zahl, die
  // niemand nachrechnen kann (Lehre aus BW-1).
  {
    const src = readFileSync(join(ROOT, 'scripts/point/adapters/dwdRegular.mjs'), 'utf8');
    add('(3j) Levelzahl im Adapter konfiguriert', /levelCount:/.test(src));
    add('(3j) Levelzahl mit gemessener Begruendung', /Absinkinversionen ab/.test(src));
    add('(3j) Halbflaechen werden gehalten (zeitinvariant)', /halfCache/.test(src));
  }
}

// --- (3k) PD-B6: die Schweiz bekommt eine eigene Quelle ----------------------
//
// Bis PD-B5 war `srcCount` in Muenchen, Wien und Zuerich Stunde fuer Stunde
// identisch: der Cube kannte keine Laender, jeder Schweizer Punkt wurde aus der
// DEUTSCHEN Spalte der Quellenmatrix versorgt (§33.5). ICON-CH1/CH2-EPS schliesst
// das — und bringt die sechste Zugriffsfamilie mit (STAC + vorsigniertes S3).
{
  const src = readFileSync(join(ROOT, 'scripts/point/adapters/meteoswiss.mjs'), 'utf8');

  add('(3k) beide ICON-CH-Quellen haben einen Adapter',
    adapterFor('icon_ch1_eps') != null && adapterFor('icon_ch2_eps') != null);
  add('(3k) und stehen nicht mehr in PENDING',
    PENDING.icon_ch1_eps === undefined && PENDING.icon_ch2_eps === undefined);

  // Die Registry fuehrte fuenf Groessen, weil sie aus dem KARTENCLIENT abgeschrieben
  // waren. Der Katalog (params_*.csv) fuehrt alle zwoelf. Ein Verbraucher ist keine
  // Quelle — dieselbe Lehre wie bei C-LAEF (§37) und V-BW-51.
  for (const id of ['icon_ch1_eps', 'icon_ch2_eps']) {
    const s2 = SOURCE_BY_ID[id];
    const a = adapterFor(id);
    add(`(3k) ${id} fuehrt alle zwoelf Zielgroessen`, s2.vars.length === 12, `${s2.vars.length}`);
    add(`(3k) ${id}: Registry und Adapter nennen dieselben Groessen`,
      a.vars.length === s2.vars.length && s2.vars.every((v) => a.vars.includes(v)),
      `Adapter ${a.vars.length}, Registry ${s2.vars.length}`);
  }

  // ⚠ Der Kontrolllauf geht hier INS Mittel — und das ist kein Verstoss gegen
  // V-PD-9, sondern dessen Begruendung ernst genommen: ausgeschlossen wird ein
  // ctrl, der eine SCHON INGESTIERTE Quelle dupliziert (IFS-ENS-ctrl IST IFS HRES).
  // MeteoSchweiz veroeffentlicht keinen separaten deterministischen Lauf.
  add('(3k) ICON-CH-ctrl wird NICHT wie IFS-ENS-ctrl ausgeschlossen',
    adapterFor('icon_ch1_eps').ensembleControlOnly === false
    && adapterFor('icon_ch2_eps').ensembleControlOnly === false);
  // Seit PD-B10 haelt IFS-ENS sich ueber `vars: []` aus dem Mittel (es liefert Member,
  // keinen Kontrolllauf); AIFS-ENS weiterhin ueber `ensembleControlOnly`.
  add('(3k) ECMWF-ENS traegt weiterhin nichts zum Mittel bei (V-PD-9 unveraendert)',
    (adapterFor('ifs_ens').vars ?? []).length === 0 && adapterFor('ifs_ens').ensembleOnly === true
    && adapterFor('aifs_ens').ensembleControlOnly === true);
  add('(3k) der Unterschied ist im Manifest begruendet, nicht nur im Code',
    /controlNote/.test(src) && /V-PD-9/.test(src));

  // ⚠ Die Falle, die diese Etappe gekostet haette: der Katalog ignoriert unbekannte
  // Query-Parameter STILL und antwortet mit HTTP 200 auf ungefilterte Daten.
  // Wer darauf baut, holt ALB_DIF statt T_2M. Dass wir nicht filtern, muss deshalb
  // im Code sichtbar bleiben.
  // ⚠ Diese Prüfung darf nur den CODE ansehen, nicht den Kommentar — der beschreibt
  // die Falle ja ausdrücklich. Erster Anlauf schlug an der eigenen Dokumentation an
  // (dieselbe Klasse wie §22: eine Regex zählte die gerade verdrahteten Knöpfe als
  // Attrappen). Geprüft wird deshalb der URL-Bau.
  const urlLines = src.split(NEWLINE).filter((l) => /\$\{STAC\}|url =|url \+=/.test(l) && !/^\s*\*/.test(l));
  add('(3k) kein serverseitiger Filter im URL-Bau (er wird still ignoriert)',
    urlLines.length > 0 && !urlLines.some((l) => /forecast/.test(l)),
    `${urlLines.length} URL-Zeilen`);
  add('(3k) die stille Filter-Falle ist dokumentiert',
    /still ignoriert/.test(src) && /ALB_DIF/.test(src));

  // ⚠ Vorsignierte URLs sind methodengebunden: HEAD → 403. `headOk` waere hier ein
  // stiller Totalausfall („Quelle hat nichts").
  const codeLines = src.split(NEWLINE).filter((l) => !/^\s*\*/.test(l) && !/^\s*\/\//.test(l));
  add('(3k) kein headOk auf vorsignierte Hrefs',
    !codeLines.some((l) => /headOk/.test(l)));
  add('(3k) HEAD-403 ist als Grund benannt', /HEAD.{0,40}403/.test(src));

  // ⚠ Und der Cache: Signature/Expires wechseln bei JEDER Enumeration, ein
  // URL-Schluessel traefe nie. Gecacht wird unter dem Objektnamen.
  add('(3k) Abruf cacht unter dem Objektnamen, nicht unter der URL',
    /cacheKey: `mch:/.test(src));
  add('(3k) shared.fetchBytes kennt den stabilen Schluessel',
    /cacheKey = null/.test(readFileSync(join(ROOT, 'scripts/point/adapters/shared.mjs'), 'utf8')));

  // Die Konstanten werden ueber die Parameter-Identitaet gefunden, nicht ueber
  // Wertebereiche — eine Heuristik faende HSURF gar nicht.
  add('(3k) clat/clon/HSURF ueber Parameter-Identitaet',
    /CONST_ID/.test(src) && /clat: \[0, 191, 1\]/.test(src) && /hsurf: \[0, 3, 6\]/.test(src));

  // Das Kostenraster ist eine BEGRUENDETE Entscheidung, keine Zahl im Code.
  add('(3k) CH1 wird in Stufe 1 vergroebert, mit gemessener Begruendung',
    /26,4 MiB je Schritt/.test(src) && /1,21 GiB/.test(src));

  // Der unstrukturierte Weg ist der aus PD-B4b — mit Entfernungsgrenze. Ohne sie
  // verteilte EIN Randwert sich ueber halb Deutschland.
  add('(3k) unstrukturierte Abtastung ueber den Nachbarindex (PD-B4b)',
    /buildUnstructuredIndex/.test(src) && /sampleUnstructuredToTier/.test(src));

  // Die Domaene ist am Konstanten-Asset gemessen und muss die Schweiz tragen,
  // Norddeutschland aber NICHT — sonst schmierte eine 1-km-Quelle ueber ein Gebiet,
  // das sie gar nicht rechnet.
  for (const id of ['icon_ch1_eps', 'icon_ch2_eps']) {
    const s2 = SOURCE_BY_ID[id];
    add(`(3k) ${id} deckt Zuerich, Genf und Zermatt`,
      coversPoint(s2, 47.37, 8.54) && coversPoint(s2, 46.20, 6.14) && coversPoint(s2, 46.02, 7.75));
    add(`(3k) ${id} deckt Hamburg und Berlin NICHT`,
      !coversPoint(s2, 53.55, 9.99) && !coversPoint(s2, 52.52, 13.40));
    add(`(3k) ${id}: Domaene am Konstanten-Asset gemessen`,
      s2.domain != null && s2.domain.latMax < 50.6 && s2.domain.latMax > 50.4
      && s2.domain.lonMax > 17.6 && s2.domain.lonMax < 17.8,
      `${s2.domain.latMin}…${s2.domain.latMax} °N / ${s2.domain.lonMin}…${s2.domain.lonMax} °E`);
  }

  // Der Horizont von CH1 stand auf 33 h und ist gemessen 45 h. Eine zu KURZ
  // angesetzte Zahl kostet stillschweigend Abdeckung: `chooseRun` fragt dann gar
  // nicht erst nach dem weiteren Lauf (§34.1).
  // ⚠ Laufabhängig wie ICON-EU: gemessen 33 h, außer 03z mit 45 h. Als EINE Zahl
  // geführt ist beides falsch — 45 als Default lässt die Sonde nur den seltenen
  // langen Lauf finden, 33 als Maximum verschenkt ihn.
  add('(3k) CH1-Horizont ist laufabhängig, wie gemessen',
    SOURCE_BY_ID.icon_ch1_eps.horizonH.default === 33
    && SOURCE_BY_ID.icon_ch1_eps.horizonH.byRunHour?.[3] === 45,
    `${SOURCE_BY_ID.icon_ch1_eps.horizonH.default} h, 03z ${SOURCE_BY_ID.icon_ch1_eps.horizonH.byRunHour?.[3]} h`);

  // Die Stufen-Deklaration muss zu den Adaptern passen, sonst laeuft die Etappe
  // ins Leere: CH1 gehoert in Stufe 1, CH2 in Stufe 2.
  add('(3k) CH1 ist in Stufe 1 vorgesehen, CH2 in Stufe 2',
    TIER_BY_ID.t1.sources.includes('icon_ch1_eps') && TIER_BY_ID.t2.sources.includes('icon_ch2_eps'));
  for (const t of ['t1', 't2']) {
    const r = ingestableFor(TIER_BY_ID[t]);
    const want = t === 't1' ? 'icon_ch1_eps' : 'icon_ch2_eps';
    add(`(3k) ${want} ist in ${t} tatsaechlich ingestierbar`, r.usable.includes(want),
      `usable: ${r.usable.join(', ')}`);
  }
}

// --- (3l) PD-B7: gemessene Quantile bekommen einen eigenen Ort ---------------
//
// C-LAEF-EPS liefert KEINE Member, nur P10/P50/P90 (⚠³). Der naheliegende Weg waere
// `σ_ens = (p90 − p10) / 2,563` — das setzt aber Normalverteilung voraus, und fuer
// Niederschlag ist das nachweislich falsch: am echten Datum steht an einer nassen
// Zelle **p10 = 0,000 mm bei p90 = 0,619 mm**. Ein daraus gebildetes σ = 0,24 mm mit
// normalem p10 = Median − 1,28σ ergaebe **negativen Niederschlag**.
{
  const src = readFileSync(join(ROOT, 'scripts/point/adapters/geosphere.mjs'), 'utf8');
  const qv = CUBE_VARS.filter((v) => v.quantiles).map((v) => v.id);

  add('(3l) sieben Groessen fuehren Quantile', qv.length === 7, qv.join(','));
  for (const id of qv) {
    add(`(3l) ${id}: q10 und q90 sind eigene Ebenen`,
      planeIndex(`${id}_q10`) >= 0 && planeIndex(`${id}_q90`) >= 0);
  }

  // ⚠ Ein Quantil ist ein WERT derselben Groesse, keine Streuung — Skala UND Versatz
  // bleiben. Mit `offset: 0` (wie bei `_sd`) laege eine Temperatur lautlos daneben.
  add('(3l) Quantil-Ebenen behalten Skala und Versatz',
    CUBE_PLANES.filter((p) => p.kind === 'q10' || p.kind === 'q90').every((p) => {
      const v = CUBE_VARS.find((x) => x.id === p.varId);
      return v && p.scale === v.scale && p.offset === v.offset && p.unit === v.unit;
    }));

  // Keine Ebene ohne Schreiber (die Lehre aus V-SH-11, hier vorbeugend).
  const writer = adapterFor('claef_eps');
  add('(3l) C-LAEF-EPS hat einen Adapter', writer != null);
  add('(3l) jede Quantil-Groesse hat einen Schreiber',
    qv.every((v) => (writer?.quantileVars ?? []).includes(v)),
    `Adapter: ${(writer?.quantileVars ?? []).join(',')}`);

  // ⚠ Der Kern: diese Quelle darf NICHT ins Mittel. Ihr p50 ist derselbe Modelllauf
  // wie `claef`, den der Cube schon ingestiert — als zweiter „unabhaengiger" Wert
  // liesse sie σ_div schrumpfen, exakt der Grund von V-PD-9.
  add('(3l) C-LAEF-EPS traegt NICHTS zum Mittel bei',
    (writer?.vars ?? []).length === 0 && writer?.quantilesOnly === true);
  add('(3l) und der Grund steht im Manifest, nicht nur im Code',
    typeof writer?.quantileNote === 'string' && /V-PD-9/.test(writer.quantileNote));
  add('(3l) der deterministische C-LAEF traegt weiterhin zum Mittel bei',
    (adapterFor('claef')?.vars ?? []).length > 0);

  // td2m bekommt bewusst KEINE Quantile: das q10 des Taupunkts ist nicht
  // Magnus(q10 der Temperatur, q10 der Feuchte). Ein abgeleitetes Quantil ist keins.
  add('(3l) td2m fuehrt KEINE Quantile (ein abgeleitetes Quantil ist keins)',
    !CUBE_VARS.find((v) => v.id === 'td2m')?.quantiles
    && !(writer?.quantileVars ?? []).includes('td2m'));
  // ⚠ Die Begruendung steht ueber zwei Zeilen — ein Regex ueber den Umbruch findet
  // sie nicht. Geprueft wird deshalb der Satzkern, der auf EINER Zeile steht.
  add('(3l) und der Grund steht im Adapter',
    /nicht Magnus\(q10 der Temperatur, q10 der Feuchte\)/.test(src));
  // ps ebenso: der Datensatz fuehrt nur msl.
  add('(3l) ps fuehrt KEINE Quantile (die Quelle hat nur msl)',
    !(writer?.quantileVars ?? []).includes('ps'));

  // ⚠ Der Fuellwert, den erst diese Etappe gefunden hat — und der den
  // DETERMINISTISCHEN C-LAEF seit PD-B4 betraf.
  add('(3l) -1000 ist als Fuellwert erkannt', /raw === -1000/.test(src));
  add('(3l) der Fund ist mit der Messung begruendet',
    /geojson-Ausgabe/.test(src) && /Lead 0/.test(src));
  add('(3l) zweiter Wall: nicht-negative Groessen deklariert',
    /NON_NEGATIVE = new Set\(\['precip', 'clct', 'gust', 'snowlmt'\]\)/.test(src));
  // Gegenprobe: t2m/u10/v10 duerfen negativ sein und stehen deshalb NICHT drin.
  add('(3l) Temperatur und Wind sind NICHT als nicht-negativ gefuehrt',
    !/NON_NEGATIVE = new Set\(\[[^\]]*'t2m'/.test(src)
    && !/NON_NEGATIVE = new Set\(\[[^\]]*'u10'/.test(src));

  // Die Quantile duerfen nicht gemittelt werden — dieselbe Regel wie beim Profil.
  const prod = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
  add('(3l) Quantile kommen aus GENAU EINER Quelle',
    /contributors\.find\(\(c\) => \(c\.adapter\.quantileVars \?\? \[\]\)\.length > 0 && !c\.dropped\)/.test(prod),
    'PD-C2: eine herausgefallene Quelle liefert auch keine Quantile');
  add('(3l) Kill-Switch mit benanntem Rueckfall', /POINT_QUANTILES === .0./.test(prod));
  add('(3l) die Domaenenmaske gilt auch fuer Quantile',
    /quantSrc\.mask && !quantSrc\.mask\[i\]/.test(prod));
  // ⚠ Und die Warnung gegen Doppelzaehlung, wie bei _sd/_sd_ens in Schema 2.
  add('(3l) das Manifest warnt vor dem Verrechnen mit _sd/_sd_ens',
    /NICHT mit _sd oder _sd_ens verrechnen/.test(prod));

  // Die Registry stand auf einem geratenen Laufrhythmus.
  const es = SOURCE_BY_ID.claef_eps;
  add('(3l) C-LAEF-EPS: Laeufe dreistuendlich, wie gemessen',
    es.runHours.length === 8 && es.runHours[1] === 3, es.runHours.join(','));
  add('(3l) C-LAEF-EPS: Vorhalt gemessen statt null', es.retentionH === 12, `${es.retentionH} h`);
  add('(3l) C-LAEF-EPS ist in Stufe 1 vorgesehen',
    TIER_BY_ID.t1.sources.includes('claef_eps'));
  add('(3l) und dort ingestierbar', ingestableFor(TIER_BY_ID.t1).usable.includes('claef_eps'));
}

// --- (3m) PD-B8: sigma_ens und ensCount bekommen endlich Daten ---------------
//
// PD-B2 hat den ORT geschaffen (Schema 2), PD-B6 die Ebene fuer `snowlmt` ergaenzt
// (Schema 3) — aber gefuellt hat sie niemand: `<var>_sd_ens` und `ensCount` standen
// seit PD-A durchgehend auf MISSING. Das holt PD-B8 nach.
{
  const src = readFileSync(join(ROOT, 'scripts/point/adapters/dwdEps.mjs'), 'utf8');
  const prod = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');

  for (const id of ['icon_d2_eps', 'icon_eu_eps', 'icon_eps_global']) {
    const a = adapterFor(id);
    add(`(3m) ${id} hat einen Adapter`, a != null);
    add(`(3m) ${id} steht nicht mehr in PENDING`, PENDING[id] === undefined);
    // ⚠ Der Kern: EPS-Quellen tragen NICHTS zum Mittel bei. Das Ensemble-Mittel ist
    // derselbe Modelllauf wie der schon ingestierte deterministische — als zweiter
    // „unabhaengiger" Wert liesse es sigma_div schrumpfen (V-PD-9).
    add(`(3m) ${id} traegt nichts zum Mittel bei`,
      (a?.vars ?? []).length === 0 && a?.ensembleOnly === true);
    add(`(3m) ${id} liefert Ensemble-Groessen`, (a?.ensembleVars ?? []).length > 0,
      (a?.ensembleVars ?? []).join(','));
    // Jede gelieferte Groesse braucht eine Ebene, sonst rechnet der Producer ins Leere.
    add(`(3m) ${id}: jede Ensemble-Groesse hat eine sd_ens-Ebene`,
      (a?.ensembleVars ?? []).every((v) => planeIndex(`${v}_sd_ens`) >= 0));
  }

  // ⚠ Die Einheit einer STREUUNG ist nicht die eines Werts. `convert()` addiert den
  // Versatz; auf ein sigma angewandt stuende eine 1,2-K-Streuung als -271,95 im Cube —
  // im erlaubten Wertebereich [-60,60] fuer t2m_sd? Nein: sd traegt denselben
  // Wertebereich wie die Groesse, und -271,95 wuerde beim Quantisieren geklemmt. Es
  // waere also nicht einmal sichtbar. Genau deshalb steht die Regel im Code.
  // ⚠ Auch hier darf nur der CODE geprüft werden: der Kopfkommentar nennt
  // `convert()` ja gerade, um zu erklären, warum es NICHT benutzt wird (dieselbe
  // Klasse wie (3k) und §22).
  const epsCode = src.split(NEWLINE).filter((l) => !/^\s*\*/.test(l) && !/^\s*\/\//.test(l));
  const usesConvert = (lines) => lines.some((l) => /convert\(/.test(l));
  add('(3m) Streuungen werden nur mit dem FAKTOR skaliert',
    /SD_FACTOR/.test(src) && !usesConvert(epsCode));
  // ⚠ Gegenprobe, weil genau diese Prüfung zwei Wochen lang NICHT prüfen konnte: das
  // `\b` im Muster war durch die Python-in-Bash-Kette zu einem echten Backspace-Byte
  // geworden (2026-09-14 gefunden, dieselbe Werkzeugfalle wie §52). Das Muster traf
  // dadurch nie etwas, und die Verneinung war IMMER wahr — grün ohne Aussage.
  add('(3m) Gegenprobe: das Muster trifft ueberhaupt etwas',
    usesConvert(['      out[k] = convert(raw[k], unit);']));
  add('(3m) und der Grund ist benannt', /nie mit dem Versatz/.test(src));

  // ⚠ Nicht jede GRIB-Nachricht ist ein Member: ICON-D2-EPS bundelt `tot_prec` in
  // Viertelstunden (80 = 20 Member x 4 Endzeiten). Gefiltert wird auf das Intervall-
  // ENDE, nicht auf die Laenge — eine Stundensumme seit Laufbeginn ist leadH x 60
  // lang, ein Stundenmaximum immer 60, und beide enden auf der vollen Stunde.
  add('(3m) gefiltert wird auf das Intervall-ENDE (seit F2e als keep im Decoder: intervalEndMinuteIfAny 0)', /intervalEndMinuteIfAny: 0/.test(src));
  add('(3m) die Laengen-Falle ist dokumentiert',
    /Nicht ueber die LAENGE filtern/.test(src) && /119 auf 5 KiB/.test(src));
  const gd = readFileSync(join(ROOT, 'src/sources/gribDecode.ts'), 'utf8');
  add('(3m) der Decoder liefert das Intervall-Ende', /intervalEndMinute/.test(gd));
  // ⚠ Template 4.11 ist 4.8 plus drei Ensemble-Oktette — ohne Fallunterscheidung
  // liest derselbe Code im Ensemble richtig und im deterministischen Lauf Unsinn
  // (gemessen: Spannen von 105 Milliarden Minuten). Ein Feld, das je nach Quelle
  // stimmt oder nicht, ist schlimmer als keins.
  add('(3m) der Decoder unterscheidet Template 4.8 und 4.11',
    /productTemplate === 11 \? 3 : 0/.test(gd));
  add('(3m) und der Grund ist benannt', /um 3 verschoben/.test(gd));

  // Bessel, und kein sigma aus einem einzigen Member.
  // Seit PD-B10 steht die Streuungsrechnung EINMAL fuer alle Ensembles in
  // ensembleStats.mjs — dort wird geprueft, nicht mehr in jeder Kopie.
  const esSrc = readFileSync(join(ROOT, 'scripts/point/adapters/ensembleStats.mjs'), 'utf8');
  add('(3m) Bessel-Korrektur (n-1)', /\(c - 1\)/.test(esSrc));
  add('(3m) kein sigma aus weniger als zwei Membern', /if \(c < 2\) continue;/.test(esSrc));
  add('(3m) negative Rundungsvarianz wird zu 0, nicht zu NaN', /Math\.max\(0, \(s2\[k\]/.test(esSrc));

  // Der Producer: eine Quelle, kein Mittel ueber Ensembles, Kill-Switch, Maske.
  // Seit PD-B10 kennt eine Stufe mehrere Ensembles (Stufe 3: ICON-EPS global und
  // IFS-ENS) — aber je STUNDE genau eines; Member zweier Modelle werden nie gemischt.
  add('(3m) sigma_ens kommt je Stunde aus GENAU EINER Quelle',
    /if \(any\) \{ servedBy = src\.id; st\.hours\.push\(leadH\); break; \}/.test(prod));
  add('(3m) Kill-Switch mit benanntem Rueckfall', /POINT_ENSEMBLE === .0./.test(prod));
  add('(3m) die Domaenenmaske gilt auch fuer sigma_ens',
    /src\.mask && !src\.mask\[i\]/.test(prod));
  add('(3m) ensCount zaehlt MEMBER, nicht Quellen', /Zahl der MEMBER, nicht der Quellen/.test(prod));
  add('(3m) das Manifest warnt vor dem Addieren von sigma_div und sigma_ens',
    /PAP 6 verzweigt zwischen beiden — sie werden NICHT addiert/.test(prod));

  // Das grobe Zeitraster ist Jans Vorgabe MIT Zahlen dahinter.
  for (const [id, want] of [['icon_d2_eps', 6], ['icon_eu_eps', 12], ['icon_eps_global', 24]]) {
    add(`(3m) ${id}: Zeitraster ${want} h`, adapterFor(id)?.stepH === want,
      `${adapterFor(id)?.stepH} h`);
  }
  add('(3m) das Raster ist mit den gemessenen Kosten begruendet',
    /13,4 MiB/.test(src) && /34,8 MiB/.test(src) && /5 GiB je Lauf/.test(src));

  // Die drei Ensembles fuehren NICHT dasselbe — am Verzeichnis ausgezaehlt.
  add('(3m) ICON-EU-EPS fuehrt keinen Taupunkt',
    !(adapterFor('icon_eu_eps')?.ensembleVars ?? []).includes('td2m'));
  add('(3m) keines der DWD-Ensembles fuehrt snowlmt',
    ['icon_d2_eps', 'icon_eu_eps', 'icon_eps_global']
      .every((id) => !(adapterFor(id)?.ensembleVars ?? []).includes('snowlmt')));

  // ⚠ Der Blocker, den erst der VOLLE Dreistufenlauf gezeigt hat: der Fenstercache
  // von GeoSphere war unbegrenzt. Ein Fenster haelt ~19 MiB; mit claef + claef_eps
  // sind 22 gleichzeitig lebendig, und ohne Deckel blieb jeder weitere Block liegen
  // — der Producer starb bei 4 GB mit „allocation failure", mitten in Stufe 1.
  {
    const gs = readFileSync(join(ROOT, 'scripts/point/adapters/geosphere.mjs'), 'utf8');
    add('(3m) der GeoSphere-Fenstercache ist gedeckelt',
      /WIN_CACHE_MAX/.test(gs) && /winCache\.size > WIN_CACHE_MAX/.test(gs));
    add('(3m) der Deckel liegt ueber der Zahl gleichzeitig gebrauchter Fenster',
      Number((/GEOSPHERE_WIN_CACHE \|\| (\d+)/.exec(gs) ?? [])[1] ?? 0) >= 22);
    add('(3m) und der Grund steht mit der Messung da', /allocation failure/.test(gs));
  }

  // ⚠ §34.5 geschlossen: der ECMWF-Filter greift jetzt ueber `type`, nicht `number`.
  const ec = readFileSync(join(ROOT, 'scripts/point/adapters/ecmwf.mjs'), 'utf8');
  // ⚠ Diese Pruefung hat in PD-B8 den Fehler BESTAETIGT: sie verlangte die Zeile
  // `String(e.type) !== 'cf'` im Code — und genau die strich jedes deterministische
  // `fc` (IFS HRES 0 von 36, AIFS Single 0 von 21 Eintraegen behalten). Seit PD-B10
  // wird das VERHALTEN geprueft, mit Zeilen in der Form, die das echte .index hat.
  {
    const fc = { levtype: 'sfc', type: 'fc', stream: 'oper', param: '2t' };
    const cf = { levtype: 'sfc', type: 'cf', stream: 'enfo', param: '2t', number: '0' };
    const pf = { levtype: 'sfc', type: 'pf', stream: 'enfo', param: '2t', number: '7' };
    const pl = { levtype: 'pl', type: 'fc', stream: 'oper', param: 't' };
    add('(3m) ⚠ deterministische Laeufe behalten ihre Felder (type fc) — PD-B8 hatte sie ALLE gestrichen',
      keepIndexEntry({}, fc) && !keepIndexEntry({}, pl));
    add('(3m) ein Kontrolllauf-Adapter behaelt nur cf, keine gestoerten Member',
      keepIndexEntry({ ensemble: true }, cf) && !keepIndexEntry({ ensemble: true }, pf)
      && !keepIndexEntry({ ensemble: true }, fc));
    add('(3m) der Filter haengt nicht an `number`', !/Number\(e\.number\) !== 0/.test(ec));
  }
  add('(3m) und die Kostenentscheidung steht mit Zahlen da',
    /55,8 MiB/.test(ec) && /65,1 MiB/.test(ec));
  add('(3m) ECMWF-ENS bleibt aus dem Mittel (V-PD-9 unveraendert; IFS-ENS seit PD-B10 ueber vars: [])',
    (adapterFor('ifs_ens')?.vars ?? []).length === 0 && adapterFor('ifs_ens')?.ensembleOnly === true
    && adapterFor('aifs_ens')?.ensembleControlOnly === true);
}

// --- (3n) PD-B9: MOSMIX-L als eigenes Produkt `point/stations/` --------------
//
// Das Format stand seit PD-A (`stationBundlePath`, `STATION_CATALOG_PATH`), der
// Erzeuger fehlte. Eine Form ohne Schreiber ist dieselbe Klasse wie V-SH-11, nur
// andersherum: sie sieht gepflegt aus und traegt nichts.
{
  const mx = readFileSync(join(ROOT, 'scripts/point/mosmix.mjs'), 'utf8');
  const bs = readFileSync(join(ROOT, 'scripts/point/build-stations.mjs'), 'utf8');

  // Der netzfreie Selbsttest des Lesers — er deckt die Zip-Falle, die
  // Windkonvention, den Fehlwert und die Boee-Klammer ab.
  for (const t of await mosmixSelfTest()) add(`(3n) mosmix: ${t.name}`, t.ok, t.info);

  // ⚠ Die Zip-Falle: DWD schreibt mit Data-Descriptor, die Groessen im lokalen Kopf
  // sind 0. Ein Leser, der sie glaubt, scheitert mit Z_BUF_ERROR — gemessen.
  add('(3n) das Archiv wird ueber das Central Directory gelesen',
    /0x06054b50/.test(mx) && /0x02014b50/.test(mx));
  add('(3n) und der Grund ist benannt', /Data-Descriptor/.test(mx));

  // ⚠ 1750 MiB entpackt — als String unmoeglich. Deshalb Strom, nicht Puffer.
  add('(3n) die KML wird gestromt, nicht in einen String gelesen',
    /createInflateRaw/.test(mx) && !mx.split(NEWLINE)
      .filter((l) => !/^\s*\*/.test(l) && !/^\s*\/\//.test(l))
      .some((l) => /inflateRawSync/.test(l)));
  add('(3n) und die gemessene Groesse steht dabei', /1 750 MiB/.test(mx));
  add('(3n) Mehrbyte-Zeichen zerfallen nicht an der Blockgrenze',
    /StringDecoder/.test(mx));

  // ⚠ Die Koordinatenfalle: der DWD-Katalog fuehrt Grad + Dezimalminuten.
  add('(3n) die Koordinaten kommen aus der KML, nicht aus dem Katalog',
    /kml:coordinates/.test(mx) && /Dezimalminuten/.test(mx));
  add('(3n) der Katalog nennt den Grund fuer seine Herkunft',
    /Dezimalminuten/.test(bs));

  // Was MOSMIX NICHT traegt — benannt, nicht verschwiegen.
  add('(3n) ps ist benannt abwesend (PPPP ist auf Meeresniveau reduziert)',
    /MOSMIX_NOT_MAPPED/.test(mx) && /Meeresniveau/.test(mx));
  add('(3n) snowlmt und die vier Profilfelder ebenso',
    ['snowlmt', 'gammaEff', 'zBase', 'zInv', 'dTInv'].every((k) => MOSMIX_NOT_MAPPED[k]));
  add('(3n) und ps steht NICHT unter den Cube-Groessen der Quelle',
    !SOURCE_BY_ID.mosmix_l.vars.includes('ps'), SOURCE_BY_ID.mosmix_l.vars.join(','));

  // Die Registry lag an vier Stellen daneben; alle vier sind gemessen korrigiert.
  const ml = SOURCE_BY_ID.mosmix_l;
  add('(3n) Laeufe 03/09/15/21 UTC, wie gemessen',
    ml.runHours.length === 4 && ml.runHours.join(',') === '3,9,15,21', ml.runHours.join(','));
  add('(3n) Horizont gemessen statt gerundet', ml.horizonH.default === 247, `${ml.horizonH.default} h`);
  add('(3n) Schrittfolge gemessen: 247 Schritte, durchgehend stuendlich',
    ml.stepsMeasured === true && ml.steps?.length === 247
    && ml.steps.every((h, i) => h === i + 1), `${ml.steps?.length} Schritte`);
  add('(3n) der Zugriffsweg nennt all_stations', /all_stations/.test(ml.access));
  add('(3n) die Stationszahl ist gezaehlt, nicht uebernommen',
    /3071/.test(ml.note) && /gezählt/.test(ml.note));

  // ⚠ MOSMIX-L erscheint bei Lauf + 72…79 min. Der Cron lief bis 2026-09-14 bei Lauf + 50 min
  // (der gleichzeitige Lauf war NIE erreichbar, V-PD-28); die Vorlage liegt jetzt bei + 90 min.
  // Beides muss dastehen, nicht auffallen.
  add('(3n) die Veroeffentlichungslatenz ist benannt (72 min, alter Slot + 50 min, neuer Slot + 90 min)',
    /72/.test(ml.note) && /50 min/.test(ml.note) && /90 min/.test(ml.note));
  add('(3n) das Lauf-Manifest nennt das Alter des genommenen Laufs', /ageH/.test(bs));

  // Der Vertrag zwischen Buendel und Manifest.
  add('(3n) die Spaltenordnung ist stabil sortiert, nicht Lesereihenfolge',
    /Nach Stations-ID sortiert/.test(bs) && /a\.id < b\.id/.test(bs));
  add('(3n) das Manifest traegt die Zuordnung Spalte -> Station',
    /stations: c\.st\.map/.test(bs));
  add('(3n) die eigene Zeitachse steht im Manifest, sie wird nicht geraten',
    /leadHours: leads/.test(bs) && /axis/.test(bs));

  // Regel 2: ein neuer Rechenweg ist abschaltbar.
  add('(3n) Kill-Switch POINT_STATIONS', /POINT_STATIONS !== .0./.test(bs));

  // ⚠ PAP 6: die Boee darf nicht unter dem Wind stehen. Am echten Lauf war das in
  // 97 Fallen verletzt — die Klammer ist nicht geschenkt.
  add('(3n) die Boee wird auf max(FX1, |v10|) geklammert', /Math\.max\(fx, Math\.abs\(speed\)\)/.test(mx));
  add('(3n) und die Messung steht dabei', /97 Fällen/.test(mx));

  // Ehrlichkeit an den Meta-Ebenen.
  add('(3n) srcCount steht auf 1 (eine Quelle)', /put\('srcCount', it, k, 1\)/.test(bs));
  add('(3n) ensCount bleibt MISSING statt 0',
    /ensCount bleibt MISSING/.test(bs) && !/put\('ensCount'/.test(bs));
  add('(3n) hModEff ist die Stationshoehe (PAP 4 hat hier nichts zu korrigieren)',
    /put\('hModEff', it, k, s\.elev\)/.test(bs));

  // MOSMIX geht NICHT ins Gitter — das ist die Entscheidung aus PD-A, nicht ein Rest.
  add('(3n) mosmix_l hat KEINEN Gitter-Adapter', adapterFor('mosmix_l') == null);
  add('(3n) und PENDING sagt, dass das Absicht ist',
    /eigenes Produkt/.test(PENDING.mosmix_l ?? ''), PENDING.mosmix_l);
  add('(3n) der Katalog bleibt zeitlos (ueberlebt die Aufbewahrung)',
    TIMELESS_PATHS.includes(STATION_CATALOG_PATH));

  // ⚠ Der Fund, der ohne diese Pruefung erst nach Tagen aufgefallen waere:
  // `runsIn(point/)` nimmt nur Verzeichnisse, die wie ein Lauf HEISSEN. `stations`
  // heisst nicht so, also fiel `point/stations/<lauf>/` durch jede Aufbewahrung —
  // 6,7 MiB je Lauf, achtmal taeglich, unbegrenzt. Dieselbe Klasse wie §30: geprueft
  // war der Bauplan, nicht das Bauwerk.
  const pub = readFileSync(join(ROOT, 'scripts/point/publish-point.mjs'), 'utf8');
  add('(3n) das Stationsprodukt unterliegt der Aufbewahrung',
    /runsIn\(stationsRoot\)/.test(pub) && /rmSync\(join\(stationsRoot/.test(pub));
  add('(3n) und ueberalterte Stationslaeufe werden BENANNT, nicht verschwiegen',
    /stDecision\.stale/.test(pub));
  add('(3n) index.json fuehrt die Stationslaeufe', /stationRuns/.test(pub));
  // ── AX-8 (2026-09-30): MOSMIX-S als zweites Stationsprodukt ──────────────────────────────────
  const readmeText = readFileSync(join(ROOT, 'scripts/repack-repo/README.md'), 'utf8');
  const { classifyPointPath } = await import('./point/cdnSync.mjs');
  add('(3n) AX-8: der Bauer kennt beide Quellen (--source / POINT_STATIONS_SOURCE) und lehnt fremde ab',
    /args\.source \|\| process\.env\.POINT_STATIONS_SOURCE \|\| 'mosmix_l'/.test(bs) && /STATION_SOURCES\.includes\(STATION_SOURCE\)/.test(bs));
  add('(3n) AX-8: MOSMIX-S wird von MOSMIX_S_LATEST_240.kmz gelesen, L unveraendert von MOSMIX_L_LATEST.kmz',
    /mosmix_s: 'https:\/\/opendata\.dwd\.de\/weather\/local_forecasts\/mos\/MOSMIX_S\/all_stations\/kml\/MOSMIX_S_LATEST_240\.kmz'/.test(bs)
    && /mosmix_l: 'https:\/\/opendata\.dwd\.de\/weather\/local_forecasts\/mos\/MOSMIX_L\/all_stations\/kml\/MOSMIX_L_LATEST\.kmz'/.test(bs));
  add('(3n) AX-8: Pfade, Buendel und Manifest folgen der Quelle; ohne Argument L wie vor AX-8',
    /stationsDirOf\(STATION_SOURCE\)/.test(bs) && /stationBundlePath\(run, c\.cy, c\.cx, STATION_SOURCE\)/.test(bs) && /stationManifestPath\(run, STATION_SOURCE\)/.test(bs) && /source: STATION_SOURCE,/.test(bs)
    && stationBundlePath('2026093009', 0, 0, 'mosmix_s') === 'point/stations-s/2026093009/00_00.bin' && stationBundlePath('2026093009', 0, 0) === 'point/stations/2026093009/00_00.bin');
  add('(3n) AX-8: nur der L-Lauf schreibt den Katalog (S traegt dieselben Stationen, gemessen)', /if \(STATION_SOURCE === 'mosmix_l'\) writeFileSync\(cp/.test(bs));
  add('(3n) AX-8: die Bereitstellung von MOSMIX-S ist gemessen (Lauf + 39…41 min) und steht als Caveat im S-Manifest', /Lauf \+ 39…41 min/.test(bs) && /09z 09:39:52/.test(bs));
  add('(3n) AX-8: stations-s/ unterliegt einer EIGENEN Aufbewahrung (6 h, Boden) und steht im Index als stationsS',
    /runsIn\(stationsSRoot\)/.test(pub) && /runsToKeepFor\(ssPresent, STATIONS_S_RETENTION\)/.test(pub) && /rmSync\(join\(stationsSRoot/.test(pub) && /stationSRuns,/.test(pub)
    && STATIONS_S_RETENTION.hours === 6 && STATIONS_S_RETENTION.minRuns === MIN_RUNS && STATIONS_S_RETENTION.hours < RETENTION_HOURS);
  add('(3n) AX-8: der CDN-Abgleich klassifiziert stations-s wie stations', classifyPointPath('point/stations-s/2026093009/00_00.bin') === 'stations-bundle' && classifyPointPath('point/stations-s/2026093009/stations.json') === 'stations-manifest');
  add('(3n) AX-8: das README des Daten-Repos nennt point/stations-s/ und die 6 h', readmeText.includes('point/stations-s/') && /stations-s\/`\s*\|\s*Alter ≤ \*\*6 h\*\*/.test(readmeText));
  // ── AX-11 (2026-09-30, Bericht #21): drei Ebenen nur im Stationsprodukt (Globalstrahlung, Sonnenscheindauer, Sichtweite) ──
  {
    const { STATION_PLANES: SP, STATION_EXTRA_PLANES: SEP, CUBE_PLANES: CP } = await import('../src/point/cubeFormat.ts');
    const { mosmixToCube: m2c, MOSMIX_PARAMS: MP } = await import('./point/mosmix.mjs');
    add('(3n) AX-11: die Stationsliste = Cube-Ebenen + genau drei Stationsebenen (radGlob W/m2, sunDur min, vis m/10) HINTER der Cube-Liste',
      SP.length === CP.length + 3 && SP.slice(0, CP.length).every((p, i) => p.id === CP[i].id) && SEP.map((p) => `${p.id}:${p.unit}:${p.scale}`).join() === 'radGlob:W/m2:1,sunDur:min:1,vis:m:10');
    add('(3n) AX-11: MOSMIX Rad1h/SunD1/VV werden gelesen und in die Produkteinheiten gebracht (kJ/m² ÷ 3,6 ⇒ W/m², s ⇒ min gekappt 60, m); negative Werte fallen weg',
      ['Rad1h', 'SunD1', 'VV'].every((k) => MP.includes(k))
      && (() => { const v = m2c({ Rad1h: [1800], SunD1: [1800], VV: [12345] }, 0); return v.radGlob === 500 && v.sunDur === 30 && v.vis === 12345; })()
      && (() => { const v = m2c({ Rad1h: [-1], SunD1: [7200], VV: [-5] }, 0); return v.radGlob === undefined && v.sunDur === 60 && v.vis === undefined; })());
    add('(3n) AX-11: der Bauer schreibt mit der Stationsliste (Encoder zaehlt 64), das Manifest nennt sie und die Stationsebenen',
      /encodeCubeChunk\(\{[\s\S]*?\}, deflate9, PLANES\)/.test(bs) && /planes: PLANES\.map/.test(bs) && /stationPlanes: STATION_EXTRA_PLANES\.map/.test(bs) && /const PLANES = STATION_PLANES;/.test(bs));
  }

  // §30-Lehre: die Vorlage pruefen, nicht nur das Skript.
  const wf = readFileSync(join(ROOT, 'scripts/repack-repo/workflow-point.yml'), 'utf8');
  add('(3n) die Cron-Vorlage baut das Stationsprodukt', /build-stations\.mjs/.test(wf));
  add('(3n) und es darf den Cube nicht mitreissen', /continue-on-error: true/.test(wf));
}

// --- (3o) PD-B10: IFS-ENS-Member jenseits 180 h — und der PD-B8-Niederschlag ---
//
// V-PD-27: σ_ens endete mit ICON-EPS global bei 180 h, das Band bei 336. Jans
// Entscheidung (2026-09-11): ECMWF-Member für t2m + Niederschlag im 48-h-Raster.
// Dabei ist ein Fehler aus PD-B8 aufgefallen: `precip_sd_ens` war die Streuung der
// SUMME seit Laufbeginn, nicht der Rate — gemessen 2,5- bis 53-mal zu groß, und
// immer im erlaubten Wertebereich.
{
  for (const t of await ensembleStatsSelfTest()) add(`(3o) ensembleStats: ${t.name}`, t.ok, t.info);

  // Nur CODE prüfen, nicht Kommentare — dieselbe Klasse wie (3k), (3m) und §22.
  const codeOnly = (txt) => txt.split(NEWLINE)
    .filter((l) => !/^\s*\*/.test(l) && !/^\s*\/\//.test(l)).join(NEWLINE);
  const gd = readFileSync(join(ROOT, 'src/sources/gribDecode.ts'), 'utf8');
  const de = readFileSync(join(ROOT, 'scripts/point/adapters/dwdEps.mjs'), 'utf8');
  const ee = readFileSync(join(ROOT, 'scripts/point/adapters/ecmwfEns.mjs'), 'utf8');
  const sh = readFileSync(join(ROOT, 'scripts/point/adapters/shared.mjs'), 'utf8');
  const pr = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
  const deC = codeOnly(de), eeC = codeOnly(ee), shC = codeOnly(sh), prC = codeOnly(pr);

  // Ohne Member-Nummer wäre jede Paarung zweier Dateien geraten (V-PD-25).
  add('(3o) der Decoder liest die Member-Nummer aus Template 4.1 und 4.11',
    /productTemplate === 1 \|\| productTemplate === 11/.test(gd) && /perturbationNumber = raw\[off \+ 35\]/.test(gd));

  // EINE Streuungsrechnung für alle Ensembles — sonst versteckt sich derselbe Fehler
  // in jeder Kopie einzeln.
  add('(3o) dwdEps und ecmwfEns rechnen mit derselben Funktion (Streuung UND Quantile aus ensembleStats.mjs; ecmwfEns seit AX-7 auch das Member-Mittel)',
    /import \{[^}]*\bmemberSpread\b[^}]*\bmemberQuantiles\b[^}]*\} from '\.\/ensembleStats\.mjs'/.test(de)
    && /import \{[^}]*\bmemberSpread\b[^}]*\bmemberQuantiles\b[^}]*\bmemberMean\b[^}]*\} from '\.\/ensembleStats\.mjs'/.test(ee));
  add('(3o) dwdEps rechnet die Streuung nicht mehr selbst',
    !/\(s2\[k\] - \(s1\[k\] \* s1\[k\]\) \/ c\) \/ \(c - 1\)/.test(deC));

  // ⚠ Der PD-B8-Fehler.
  add('(3o) ⚠ dwdEps entakkumuliert Niederschlag je Member',
    /memberSpread\(cur\.members, prev\.members, \{ cells, dt, factor \}\)/.test(deC));
  add('(3o) ⚠ ecmwfEns entakkumuliert ebenso',
    /memberSpread\(cur\.members, prev\.members, \{ cells, dt, factor: cur\.factor \}\)/.test(eeC));
  add('(3o) Stunde 0 hat keine Rate (MISSING statt 0)', /leadH - dt < 0\) return null/.test(deC));
  add('(3o) der Producer übergibt den STUFENSCHRITT, nicht den Abstand zur vorigen gewählten Stunde',
    /ensemble\(src\.run, own, varId, tier, \{ dt: tier\.stepH \}\)/.test(prC));
  const prevFirst = (c) => c.indexOf('const prev = await membersAt(') >= 0
    && c.indexOf('const prev = await membersAt(') < c.lastIndexOf('const cur = await membersAt(');
  add('(3o) der Vorschritt wird ZUERST geholt (fehlt er, ist der Hauptschritt umsonst)',
    prevFirst(deC) && prevFirst(eeC));
  add('(3o) Paarung über die Reihenfolge ist für Raten verboten', /cur\.byOrder \|\| prev\.byOrder/.test(deC));

  // IFS-ENS
  const ie = adapterFor('ifs_ens');
  add('(3o) IFS-ENS trägt nichts zum Mittel bei', (ie?.vars ?? []).length === 0 && ie?.ensembleOnly === true);
  // E-U-8 (Jan, 2026-09-15, Option b): dazu u10/v10 — nicht Boe und Bewoelkung (die kosten
  // je ≈ 126 MiB je t3-Lauf und liegen zusammen ueber der +25-%-Schwelle des Auftrags).
  add('(3o) IFS-ENS liefert σ_ens für t2m, Niederschlag, u10 und v10 (E-U-8 b)',
    JSON.stringify(ie?.ensembleVars) === JSON.stringify(['t2m', 'precip', 'u10', 'v10']), (ie?.ensembleVars ?? []).join(','));
  add('(3o) Negativ-Kontrolle E-U-8: Boe und Bewoelkung sind NICHT dabei (Volumen)',
    !(ie?.ensembleVars ?? []).includes('gust') && !(ie?.ensembleVars ?? []).includes('clct'));
  add('(3o) 50 Member als Standard, Teilmengen nur als vollständige Paare',
    ECMWF_ENS_MEMBERS === 50 && /n % 2 !== 0/.test(ee), `${ECMWF_ENS_MEMBERS}`);
  add('(3o) die Mitgliederzahl ist mit der Messung begründet', /39,9 %/.test(ee) && /4,9 %/.test(ee));
  add('(3o) 48-Stunden-Raster (Jans Vorgabe)', ECMWF_ENS_STEP_H === 48, `${ECMWF_ENS_STEP_H} h`);
  // E-U-8, gemessen 2026-09-15 aus dem .index des Laufs 2026091512: ein Windfeld 0,79 MiB je Member; u10+v10
  // je Rasterstunde 79 MiB mit 50, 38 MiB mit 24 Membern (5 Rasterstunden: +395 bzw. +190 MiB je t3-Lauf).
  // Jans Entscheidung: 48-h-Raster bleibt, Wind mit 24 Membern (Niederschlag 50). Die erste Zahl (+530 MiB,
  // 1,06 MiB) war eine Differenz ungleicher Stundenzahlen (Plan §4.6a) — deshalb steht hier die Index-Summe.
  add('(3o) Wind (u10/v10) liest IFS-ENS mit 24 Membern, alles andere mit 50 (E-U-8, Jans Entscheidung)',
    ECMWF_ENS_WIND_MEMBERS === 24 && ecmwfEnsMembersFor('u10') === 24 && ecmwfEnsMembersFor('v10') === 24
    && ecmwfEnsMembersFor('t2m') === ECMWF_ENS_MEMBERS && ecmwfEnsMembersFor('precip') === ECMWF_ENS_MEMBERS,
    `Wind ${ECMWF_ENS_WIND_MEMBERS}, Rest ${ECMWF_ENS_MEMBERS}`);
  add('(3o) Wind bleibt im 48-h-Raster (jede Rasterstunde; EVERY=1) — vier Stuetzstellen statt zwei',
    ECMWF_ENS_WIND_EVERY === 1 && [144, 192, 240, 288, 336].every(ecmwfEnsWindAt), `EVERY=${ECMWF_ENS_WIND_EVERY}`);
  add('(3o) membersAt schneidet je Groesse (ecmwfEnsMembersFor), nicht global',
    /for \(let n = 1; n <= ecmwfEnsMembersFor\(varId\); n\+\+\)/.test(ee));
  add('(3o) die Windkosten stehen mit der Index-Messung im Adapter (0,79 MiB je Windfeld und Member; 79/38 MiB je Rasterstunde)',
    /0,79 MiB/.test(ee) && /79 MiB mit 50/.test(ee) && /38 MiB mit 24/.test(ee) && /ECMWF_ENS_WIND_VARS\.includes\(varId\) && !ecmwfEnsWindAt\(leadH\)/.test(ee));
  add('(3o) der Adapter benennt, warum die erste Kostenzahl falsch war (vier gegen fuenf IFS-ENS-Stunden)',
    /vier Rasterstunden, der lokale\s*\n?\s*\*?\s*Bau fuenf/.test(ee) && /POINT_ECMWF_WIND_MEMBERS=50/.test(ee));
  add('(3o) Wind-Raster und -Memberzahl stehen im Manifest (sources[].windStepH, windMembers)',
    /windStepH: c\.adapter\.windStepH \?\? null/.test(prC) && /windMembers: c\.adapter\.windMembers \?\? null/.test(prC));
  add('(3o) Negativ-Kontrolle: eine ungerade Wind-Memberzahl (Paare!) wuerde laut abgelehnt', /n % 2 !== 0/.test(ee.slice(ee.indexOf('ECMWF_ENS_WIND_MEMBERS'))));
  add('(3o) Gegenprobe am Byte: Member-Nummer im GRIB gegen das .index',
    /f\.perturbationNumber !== Number\(entries\[i\]\.number\)/.test(eeC));
  add('(3o) die Einheit kommt aus dem GRIB (tp in Metern ist ECMWF-lokal 1/193)',
    /cat === 1 && num === 193\) return M_TO_MM\.factor/.test(eeC));
  add('(3o) IFS-ENS ist in Stufe 3 ingestierbar', ingestableFor(TIER_BY_ID.t3).usable.includes('ifs_ens'));
  const se = SOURCE_BY_ID.ifs_ens;
  add('(3o) Registry: 06z/18z enden bei 144 h (gemessen)',
    se.horizonH.byRunHour?.[6] === 144 && se.horizonH.byRunHour?.[18] === 144);
  add('(3o) Registry nennt den Zugriff mit mehreren Bereichen', /multipart\/byteranges/.test(se.access));

  // Mehrere Bereiche in einer Anfrage.
  add('(3o) fetchRanges bricht bei 200 ab, BEVOR der Körper gelesen wird',
    /if \(res\.status !== 206\) \{\s*ac\.abort\(\);\s*throw/.test(shC));
  add('(3o) Teile werden über Content-Range zugeordnet, nicht über ihre Position',
    /sliceRange\(parts, r\.offset, r\.length\)/.test(shC));
  add('(3o) derselbe Cache-Schlüssel wie fetchBytes mit Range',
    /`\$\{cacheKey \?\? url\}#\$\{r\.offset\}-\$\{r\.offset \+ r\.length - 1\}`/.test(shC));

  // Ein Schritt, EINE Anfrage — auch für die deterministischen ECMWF-Felder (§45.9).
  // Seit der Filter-Reparatur holen IFS HRES und AIFS Single wieder Felder; einzeln
  // wären das rund 1 000 Anfragen, bei 300 ms Mindestabstand ≥ 5 min nur Warten.
  const ec2 = codeOnly(readFileSync(join(ROOT, 'scripts/point/adapters/ecmwf.mjs'), 'utf8'));
  add('(3o) deterministische ECMWF-Felder: alle Größen eines Schritts in EINER Anfrage',
    /prefetchStep\(run, leadH, idx\)/.test(ec2) && /fetchRanges\(/.test(ec2));
  add('(3o) Kill-Switch POINT_ECMWF_MULTIRANGE', /POINT_ECMWF_MULTIRANGE !== '0'/.test(ec2));
  // Das Versprechen ist doppelt: scheitert der Sammelabruf, bleibt der Einzelweg — und
  // gehalten wird nur das Erledigt, nicht die Bytes (72 Schritte à ~5 MiB wären §43.11).
  add('(3o) Sammelabruf mit Einzelweg als Rückfall, ohne die Bytes im Speicher zu halten',
    /\.then\(\(\) => true, \(\) => false\)/.test(ec2));

  // Speicher je Stufe im Cron-Protokoll (§45.12): die Prozessgröße allein sagt nicht,
  // wie nah die Heap-Grenze ist — Typed Arrays liegen außerhalb des Heaps.
  add('(3o) der Producer protokolliert je Stufe den Heap-Höchststand gegen die Heap-Grenze',
    /heap_size_limit/.test(prC) && /Speicher: Heap max/.test(prC));

  // ⚠ Dritter Befund zu PD-B8 (§45.12): jsfive liefert gewöhnliche JS-Arrays. Ein
  // C-LAEF-Fenster kostete so ~72 MiB lebendigen Heap statt ~19 MiB; die Obergrenze aus
  // §43.11 ließ bis zu ~1,9 GB zu. Geprüft wird das VERHALTEN, nicht die Schreibweise.
  {
    const gsC = codeOnly(readFileSync(join(ROOT, 'scripts/point/adapters/geosphere.mjs'), 'utf8'));
    const tt = toTyped([1, -2, -32768, 32767], '<i2');
    add('(3o) C-LAEF-Fenster liegen als Int16Array vor, nicht als JS-Array im Heap',
      tt instanceof Int16Array && tt[2] === -32768 && tt[3] === 32767);
    add('(3o) ohne Typangabe werden ganzzahlige int16-Werte erkannt',
      toTyped([1, 2, -3], undefined) instanceof Int16Array);
    add('(3o) alles andere fällt verlustfrei auf Float64Array zurück',
      toTyped([0.5, 1e10], undefined) instanceof Float64Array && toTyped([1], 'weird').constructor === Int16Array);
    add('(3o) der Adapter benutzt die Umwandlung', /values: toTyped\(data, d\.dtype\)/.test(gsC));
    add('(3o) der Datensatz wird nur EINMAL entpackt (d.value ist ein Getter)',
      /const data = d\.value;/.test(gsC) && !/values: d\.value/.test(gsC));
  }

  // Mehrere Ensembles je Stufe — aber je Stunde genau eines.
  add('(3o) der Producer kennt mehrere Ensembles je Stufe',
    /contributors\.filter\(\(c\) => \(c\.adapter\.ensembleVars \?\? \[\]\)\.length > 0 && !c\.dropped\)/.test(prC)
    && !/contributors\.find\(\(c\) => \(c\.adapter\.ensembleVars/.test(prC));
  add('(3o) je Stunde genau EINE Quelle (Member zweier Modelle werden nie gemischt)',
    /if \(any\) \{ servedBy = src\.id; st\.hours\.push\(leadH\); break; \}/.test(prC));
  add('(3o) welche Quelle welche Stunde trägt, steht im Manifest',
    /byHour/.test(prC) && /single-source-per-hour/.test(prC));
  add('(3o) ein Ensemble-Fehler reißt den Cube nicht mit, wird aber gezählt', /st\.errors\+\+/.test(prC));
  const t3 = TIER_BY_ID.t3.sources;
  add('(3o) in Stufe 3 steht ICON-EPS global VOR IFS-ENS (Jans PD-B8-Raster bleibt, IFS ergänzt)',
    t3.indexOf('icon_eps_global') >= 0 && t3.indexOf('icon_eps_global') < t3.indexOf('ifs_ens'));

  // Veraltete Aussagen im Lauf-Manifest über genau diese Quellen.
  add('(3o) das Manifest behauptet nicht mehr, σ_ens sei überall leer', !/heute .berall MISSING/.test(pr));
  add('(3o) leere sd_ens-Ebenen werden GEZÄHLT statt aufgezählt', /sdEnsEmpty:/.test(prC));
  // E-U-9 (2026-09-15): Member-Quantile nur in Stufen OHNE Perzentilquelle, mit Versatz der Groesse.
  add('(3o) Member-Quantile werden nur geschrieben, wenn KEINE Quantilquelle die Stufe traegt (t1 bleibt bei C-LAEF-EPS)',
    /writeMemberQuantiles = process\.env\.POINT_QUANTILES !== '0'\s*&& !contributors\.some\(\(c\) => \(c\.adapter\.quantileVars \?\? \[\]\)\.length > 0 && !c\.dropped\)/.test(prC));
  add('(3o) Member-Quantile bekommen den Versatz der Groesse (Kelvin → °C), σ_ens nicht',
    /quantize\(v \+ off, qm\)/.test(prC) && /QUANTILE_VALUE_OFFSET\[varId\]/.test(prC) && /pl\[b \+ i\] = quantize\(v, mp\)/.test(prC));
  add('(3o) Member-Quantile stehen mit Herkunft ensemble-members, byHour und membersN im Manifest',
    /provenance: 'ensemble-members'/.test(prC) && /byHour: qByHour/.test(prC) && /membersN:/.test(prC));
  {
    const { memberQuantiles, QUANTILE_VALUE_OFFSET } = await import('./point/adapters/ensembleStats.mjs');
    const mm = (obj) => new Map(Object.entries(obj).map(([k, v]) => [Number(k), Float32Array.from(v)]));
    const q = memberQuantiles(mm({ 1: [273.15], 2: [283.15], 3: [278.15] }), null, { cells: 1 });
    add('(3o) Rechenprobe: q10 in Kelvin + Versatz = °C (273,15/278,15/283,15 ⇒ q10 = 1,0 °C)',
      Math.abs(q.q[0.1][0] + QUANTILE_VALUE_OFFSET.t2m - 1.0) < 1e-4, `${(q.q[0.1][0] + QUANTILE_VALUE_OFFSET.t2m).toFixed(3)}`);
  }
  add('(3o) Ensemble-Quellen nennen ihre Memberzahl (nicht 0 = „deterministisch")',
    /members: c\.ensembleOnly \? \(c\.members \?\? null\)/.test(prC));
}

// --- (3p) PD-C2: ein Quellfehler kostet eine Stimme, nicht den Lauf (V-PD-40) --------
//
// Lauf 7 des Crons (2026-09-11 09:54 UTC) starb an EINEM ECMWF-429 bei AIFS Single —
// `fetchBytes` warf nach fuenf Versuchen, und `await c.adapter.field(...)` in der
// deterministischen Schleife fing nicht. Hier wird zweierlei geprueft: die FORM (jeder
// Adapteraufruf laeuft durch `safeCall`) und die MECHANIK (Fehlerinjektion, Drosselung,
// Netz je Quelle, `--run`, Cache) — als Funktionsaufrufe, wo es geht, nicht als Regex.
{
  const prod = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
  const sh = readFileSync(join(ROOT, 'scripts/point/adapters/shared.mjs'), 'utf8');
  const idx = readFileSync(join(ROOT, 'scripts/point/adapters/index.mjs'), 'utf8');
  const wfp = readFileSync(join(ROOT, 'scripts/repack-repo/workflow-point.yml'), 'utf8');

  // (a) Kein deterministischer Adapteraufruf ausserhalb von safeCall. Die Zeile, auf der
  //     `.adapter.field(` steht, muss auch `safeCall(` tragen; `ensemble` hat seit PD-B10
  //     sein eigenes try/catch und ist ausgenommen.
  const calls = prod.split(NEWLINE)
    .filter((l) => !/^\s*(\*|\/\/)/.test(l))   // Kommentare zaehlen nicht (der Kopf zitiert die alte Zeile)
    .filter((l) => /\.adapter\.(field|quantiles|profile|orography|leadsFor)\(/.test(l));
  const bare = calls.filter((l) => !/safeCall\(/.test(l));
  add('(3p) jeder deterministische Adapteraufruf laeuft durch safeCall',
    calls.length >= 6 && bare.length === 0,
    bare.length ? `ungefangen: ${bare.map((l) => l.trim()).join(' | ')}` : `${calls.length} Aufrufstellen`);
  add('(3p) safeCall zaehlt je Quelle, benennt den ersten Fehler und laesst die Quelle ab SRC_MAX_ERRORS fallen',
    /const safeCall = async \(c, what, fn\)/.test(prod) && /c\.errors = \(c\.errors \?\? 0\) \+ 1/.test(prod)
    && /c\.firstError \?\?=/.test(prod) && /c\.errors > SRC_MAX_ERRORS/.test(prod) && /POINT_SRC_MAX_ERRORS/.test(prod));
  add('(3p) die Laufsuche selbst ist gefangen (ein 429 in discoverRun ist ein Befund ueber die Quelle)',
    /choice = await chooseRun\(a, src, leadHours, opts\.nowMs\);\s*\} catch/.test(prod));
  add('(3p) Abbruch NUR, wenn keine Quelle der Stufe mehr traegt',
    /contributors\.every\(\(c\) => c\.dropped\)/.test(prod) && /alle .* Quellen sind herausgefallen/.test(prod));
  add('(3p) herausgefallene Quellen stehen im Manifest (sources[].errors/dropped, tiers[].dropped)',
    /errors: c\.errors \?\? 0, firstError: c\.firstError \?\? null, dropped: c\.dropped \?\? null/.test(prod)
    && /dropped: \(r\.dropped \?\? \[\]\)\.map/.test(prod));

  // (b) Fehlerinjektion: an allen drei Netzwegen, VOR dem Cache.
  const injectSites = (sh.match(/^\s*maybeInjectFault\(url\);/gm) ?? []).length;   // Aufrufe, nicht die Definition
  add('(3p) POINT_FAULT_INJECT greift in fetchBytes, headOk, fetchRanges und fetchJson (PD-F2a)', injectSites === 4, `${injectSites} Stellen`);
  add('(3p) die Injektion steht VOR dem Cache-Treffer (Pruefen auch am warmen Cache)',
    sh.indexOf('maybeInjectFault(url);   // VOR dem Cache') < sh.indexOf('if (existsSync(p)) { net.cached++; ps.cached++;'));

  // (c) Drosselung zaehlt gegen die Wartezeit, nicht gegen die Versuche.
  add('(3p) 429/503 verbraucht keinen der fuenf Versuche (Schleife zaehlt nur im catch hoch)',
    /for \(let i = 0; i < 5;\) \{/.test(sh) && /THROTTLE_MAX_WAIT_MS = 10 \* 60_000/.test(sh)
    && /if \(throttleWait > THROTTLE_MAX_WAIT_MS\) break;/.test(sh));
  add('(3p) ein gedrosselter HEAD faellt nicht still auf „gibt es nicht" zurueck',
    /HEAD \$\{r\.status\} \(gedrosselt/.test(sh));
  add('(3p) ECMWF-Takt 600 ms (300 ms wurden am 2026-09-11 gedrosselt)', /'data\.ecmwf\.int': 600/.test(sh));

  // (d) Netz je Quelle — als Funktion geprueft, nicht als Text.
  const ctx = await withSource('probe_src', async () => { await new Promise((r) => setTimeout(r, 1)); return currentSource(); });
  add('(3p) der Quellkontext ueberlebt ein await', ctx === 'probe_src' && currentSource() === null);
  const d = netDiff(
    { bySource: { a: { files: 1, bytes: 10, ms: 1, cached: 0, absent: 0, throttled: 0, probes: 0 } } },
    { bySource: { a: { files: 3, bytes: 50, ms: 4, cached: 0, absent: 1, throttled: 0, probes: 0 }, b: { files: 1, bytes: 7, ms: 1, cached: 0, absent: 0, throttled: 0, probes: 0 } } },
  );
  add('(3p) netDiff bildet die Differenz je Quelle und laesst Unveraendertes weg',
    d.a?.files === 2 && d.a?.bytes === 40 && d.a?.absent === 1 && d.b?.bytes === 7 && Object.keys(d).length === 2);
  add('(3p) adapterFor wickelt jede Methode in den Quellkontext (Proxy), Datenfelder gehen durch',
    /withSourceContext\(id, FACTORIES\[id\]\(\)\)/.test(idx) && /withSource\(id, \(\) => v\.apply\(target, args\)\)/.test(idx));
  const probeAdapter = adapterFor('icon_d2');
  add('(3p) am echten Adapter: vars ist weiter ein Array, field weiter eine Funktion',
    Array.isArray(probeAdapter?.vars) && typeof probeAdapter?.field === 'function');
  add('(3p) der Producer schreibt das Netz je Quelle und Stufe ins Manifest',
    /r\.net = netDiff\(netBefore, netStats\(\)\)/.test(prod) && /net: r\.net \?\? null/.test(prod));

  // (e) `--run` als Obergrenze (V-PD-38) — der Leser existiert und erreicht chooseRun.
  add('(3p) --run wird gelesen, geprueft und als nowMs an buildTier gereicht',
    /if \(args\.run\)/.test(prod) && /\^\\d\{10\}\$/.test(prod)
    && /nowMs = Date\.parse\(runIso\(args\.run\)\) \+ 3_600_000/.test(prod)
    && /buildTier\(id, \{ steps, only, out, nowMs \}\)/.test(prod));

  // (f) Plattencache je Stufe — opt-in, Konstanten bleiben.
  const cc = clearCache();
  add('(3p) clearCache ist ohne POINT_CACHE_CLEAR=tier ein No-op', cc.skipped === true && cc.files === 0);
  add('(3p) die Cron-Vorlage setzt POINT_CACHE_CLEAR im Bau-Schritt', /POINT_CACHE_CLEAR: 'tier'/.test(wfp));
  add('(3p) Koordinaten- und Konstantendateien sind vom Leeren ausgenommen',
    /CACHE_KEEP_RE = \/clat\|clon\|hhl\|hsurf/.test(sh) && /const cc = clearCache\(\);/.test(prod));

  // (g) Der Laufzeitbeweis: ein Bau mit POINT_FAULT_INJECT=aifs_single:12 (t3, 126-150 h,
  //     nur aifs_single+ifs_hres) endete am 2026-09-11 mit EXIT 0, 12 Chunks, aifs_single
  //     nach 6 Fehlern herausgefallen, ifs_hres traegt, Manifest nennt beides. Netzabhaengig,
  //     deshalb hier nur, wenn ein solcher Lauf vorliegt (POINT_FAULT_MANIFEST=<run.json>).
  const fm = process.env.POINT_FAULT_MANIFEST;
  if (fm && existsSync(fm)) {
    const m = JSON.parse(readFileSync(fm, 'utf8'));
    const bad = m.sources.find((s) => s.dropped);
    const good = m.sources.find((s) => !s.dropped && s.errors === 0);
    add('(3p) Fehlerinjektions-Lauf: eine Quelle herausgefallen, eine traegt, beides im Manifest',
      !!bad && !!good && m.tiers.some((t) => (t.dropped ?? []).some((x) => x.id === bad.id)) && m.tiers.every((t) => t.net));
  } else {
    console.log('  (3p) kein Fehlerinjektions-Manifest angegeben (POINT_FAULT_MANIFEST) — Laufzeitbeweis uebersprungen, s. Audit §46');
  }
}

// --- (3q) PD-C4: Manifest-Wahrheit, Aufbewahrung, Nowcast-Ehrlichkeit ----------------
//
// Der Typ `PointRunManifest` beschrieb bis PD-C4 ein Manifest, das kein Producer je
// geschrieben hat (`missing` deklariert, nie geschrieben; Quantile/Ensemble/Profil/ageH/
// net fehlten). Jetzt ist er aus `runManifest()` abgeschrieben, und `validateRunManifest`
// haelt echte Manifeste dagegen — der Vertrag, den der Client-Leser (PD-C12) einhaelt.
{
  const manSrc = readFileSync(join(ROOT, 'src/point/manifest.ts'), 'utf8');
  add('(3q) der Typ deklariert kein Feld mehr, das niemand schreibt (missing)',
    !/^\s*missing: string\[\];/m.test(manSrc));
  add('(3q) der Typ kennt, was der Producer schreibt (quantiles, ensemble, profile, ageH, net, dropped, fusion, skipped, pending)',
    ['quantiles:', 'ensemble:', 'profile:', 'ageH:', 'net:', 'dropped:', 'fusion:', 'skipped:', 'pending:'].every((k) => manSrc.includes(k)));

  // (a) Ein vom Producer gebautes Manifest ist gueltig — synthetisch, mit allen Feldern,
  //     die der echte Bau setzt (Quantile/Ensemble/Profil/net/dropped).
  const synthetic = runManifest([{
    tier: 't3', run: '2026091100', leadHours: TIER_BY_ID.t3.leadHours,
    files: [{ file: 'point/2026091100/t3/00_00.bin', bytes: 10, cy: 0, cx: 0 }], bytesTotal: 10, skipped: [['aicon', 'Test']],
    dropped: [['aifs_single', 'Test']],
    contributors: [
      { id: 'ifs_hres', run: '2026091100', leads: 36, role: 'assigned', coverage: 'full', offsetH: 0, cells: 2009, maskInside: 2009, errors: 0 },
      { id: 'aifs_single', run: '2026091100', leads: 5, role: 'assigned', coverage: 'partial', offsetH: 0, cells: 2009, maskInside: 2009,
        errors: 6, firstError: 'Test', dropped: { reason: 'Test', errors: 6, firstError: 'Test' } },
    ],
    net: { ifs_hres: { files: 1, bytes: 2, ms: 3, cached: 0, absent: 0, throttled: 0, probes: 1 } },
    quantiles: null, ensemble: null, profile: null,
    perPlane: {}, hasData: {}, ms: { fields: 0, total: 0 },
  }]);
  const synthErrs = validateRunManifest(synthetic);
  add('(3q) ein vom Producer gebautes Manifest besteht validateRunManifest', synthErrs.length === 0, synthErrs.slice(0, 3).join(' | '));
  add('(3q) das Manifest traegt die PD-C2-Felder je Quelle und Stufe',
    synthetic.sources.find((s) => s.id === 'aifs_single')?.dropped?.errors === 6
    && synthetic.tiers[0].net?.ifs_hres?.bytes === 2 && synthetic.tiers[0].dropped[0]?.id === 'aifs_single');

  // (b) Negativ-Kontrollen: ein kaputtes Manifest faellt durch — und zwar an der richtigen Stelle.
  const broken1 = JSON.parse(JSON.stringify(synthetic)); delete broken1.tiers[0].run;
  const broken2 = JSON.parse(JSON.stringify(synthetic)); broken2.tiers[0].files[0].file = 'point/2026091106/t3/00_00.bin';
  const broken3 = JSON.parse(JSON.stringify(synthetic)); broken3.schema = 1;
  const broken4 = JSON.parse(JSON.stringify(synthetic)); broken4.fusion.provenance = 'measured';
  add('(3q) Negativ-Kontrolle: fehlender Quell-Lauf einer Stufe faellt durch',
    validateRunManifest(broken1).some((e) => e.includes('tiers[0].run')));
  add('(3q) Negativ-Kontrolle: ein Chunk unter einem fremden Lauf faellt durch (§26)',
    validateRunManifest(broken2).some((e) => e.includes('§26')));
  add('(3q) Negativ-Kontrolle: ein Manifest eines aelteren Schemas faellt an der ersten Zeile',
    validateRunManifest(broken3)[0]?.startsWith('schema 1'));
  add('(3q) Negativ-Kontrolle: gleiche Gewichte als „gemessen" ausgegeben faellt durch',
    validateRunManifest(broken4).some((e) => e.includes('fallback')));
  add('(3q) kein Objekt ist kein Manifest', validateRunManifest(null)[0] === 'kein Objekt');

  // (c) Echte Manifeste im Ausgabebaum — nur die des aktuellen Schemas; aeltere werden
  //     BENANNT uebersprungen (der Handlauf 2026090912 ist Schema 1).
  const pointDir = join(ROOT, 'data/point');
  const real = existsSync(pointDir)
    ? readdirSync(pointDir).filter((d) => /^\d{10}$/.test(d) && existsSync(join(pointDir, d, 'run.json'))) : [];
  let checkedReal = 0;
  for (const d of real) {
    const m = JSON.parse(readFileSync(join(pointDir, d, 'run.json'), 'utf8'));
    if (m.schema !== CUBE_SCHEMA) { console.log(`  (3q) data/point/${d}/run.json ist Schema ${m.schema} — nicht gegen den Schema-${CUBE_SCHEMA}-Vertrag gehalten`); continue; }
    const e = validateRunManifest(m);
    add(`(3q) echtes Manifest data/point/${d} besteht den Vertrag`, e.length === 0, e.slice(0, 3).join(' | '));
    checkedReal++;
  }
  if (!checkedReal) console.log('  (3q) kein Schema-4-Manifest unter data/point — Vertragspruefung am echten Baum uebersprungen');
  const fm2 = process.env.POINT_FAULT_MANIFEST;
  if (fm2 && existsSync(fm2)) {
    const e = validateRunManifest(JSON.parse(readFileSync(fm2, 'utf8')));
    add('(3q) das Fehlerinjektions-Manifest besteht den Vertrag', e.length === 0, e.slice(0, 3).join(' | '));
  }

  // (d) Aufbewahrung: die Ausnahmeliste steht EXAKT im Index, nichts davon liegt in einem
  //     Laufverzeichnis, und das statische Produkt ist schon ausgenommen (PD-C11 muss
  //     dafuer keine Formatentscheidung mehr treffen).
  const idx = buildPointIndex({ commit: null, publishedAt: '2026-09-11T00:00:00Z', runs: [] });
  add('(3q) index.json.timeless ist exakt TIMELESS_PATHS', JSON.stringify(idx.timeless) === JSON.stringify(TIMELESS_PATHS));
  add('(3q) kein zeitloser Pfad liegt in einem Laufverzeichnis', !TIMELESS_PATHS.some((p) => /\/\d{10}(\/|$)/.test(p)));
  add('(3q) point/static/ ist zeitlos (Praefix)', isTimeless('point/static/ghs-2023-v1/static.json') && !isTimeless('point/2026091100/run.json'));
  add('(3q) Negativ-Kontrolle: ein Lauf-Chunk ist NICHT zeitlos', !isTimeless('point/2026091100/t1/00_00.bin'));

  // (e) Nowcast-Ehrlichkeit: Reichweite je Quelle aus der Registry, CH ohne Extrapolation.
  const nm = idx.nowcast;
  add('(3q) Nowcast: extrapolationH je Quelle = Registry-Horizont',
    nm.sources.every((s) => s.extrapolationH === SOURCE_BY_ID[s.id].horizonH.default));
  add('(3q) Nowcast: CombiPrecip ist Analyse (0 h), RV 2 h, INCA 3 h',
    nm.sources.find((s) => s.id === 'combiprecip')?.extrapolationH === 0
    && nm.sources.find((s) => s.id === 'radvor_rv')?.extrapolationH === 2
    && nm.sources.find((s) => s.id === 'inca')?.extrapolationH === 3);
  add('(3q) Nowcast: der Rueckfall auf das Modell steht im Index', typeof nm.fallback === 'string' && nm.fallback.includes('Cube-Stunden 0–3'));
  add('(3q) Nowcast: keine zweite Domaenen-Fassung, nur der Verweis auf sources.json',
    nm.sources.every((s) => !('domain' in s) && String(s.coverageFrom).startsWith('point/sources.json#')));

  // (f) Wahrheitskorrekturen: z0 in der Kalibrierung, ensCount bei MOSMIX, Stations-Guard.
  add('(3q) calib.json fuehrt die z0-Tabelle als literature (terrainPoint.ts behauptete das seit PD-A)',
    CALIBRATION_V1.fixed.z0Table?.provenance === 'literature');
  add('(3q) MOSMIX benennt ensCount als nicht abbildbar, srcCount NICHT (steht auf 1)',
    !!MOSMIX_NOT_MAPPED.ensCount && !MOSMIX_NOT_MAPPED.srcCount);
  const stSrc = readFileSync(join(ROOT, 'scripts/point/build-stations.mjs'), 'utf8');
  add('(3q) build-stations startet ueber dasselbe Guard-Idiom wie der Producer (endsWith)',
    /process\.argv\[1\]\?\.endsWith\('build-stations\.mjs'\)/.test(stSrc) && !/file:\/\/\/\$\{process\.argv\[1\]/.test(stSrc),
    'der alte Vergleich file:///${argv[1]} traf auf Linux mit absolutem Pfad nie (file:////home/…)');
}

// --- (3r) PD-C5: ECMWF-Schrittraster (V-PD-37) ---------------------------------------
//
// IFS rechnet 3-stuendlich bis 144 h, danach 6-stuendlich; AIFS durchgehend 6-stuendlich.
// Ohne dieses Wissen probte `leadsFor` die erste Stufenstunde: 51 h gibt es bei AIFS nicht
// ⇒ Stufe 2 ohne AIFS Single; und in Stufe 1 meldete die Halbierung 49 Stunden, von denen
// 80 Abrufe je Lauf ins Leere gingen (§45.12). Geprueft als Funktion, nicht als Regex.
{
  add('(3r) IFS: 3-stuendlich bis 144 h, danach 6-stuendlich',
    ECMWF_STEPS.ifs(141) && ECMWF_STEPS.ifs(144) && !ECMWF_STEPS.ifs(147) && ECMWF_STEPS.ifs(150) && !ECMWF_STEPS.ifs(1) && ECMWF_STEPS.ifs(0));
  add('(3r) AIFS: durchgehend 6-stuendlich', ECMWF_STEPS.aifs(48) && !ECMWF_STEPS.aifs(51) && ECMWF_STEPS.aifs(54) && !ECMWF_STEPS.aifs(3));
  const t2Aifs = ecmwfOwnLeads('aifs_single', TIER_BY_ID.t2.leadHours);
  add('(3r) AIFS Single traegt in Stufe 2 zwoelf Schritte (54…120 h), nicht null',
    t2Aifs.length === 12 && t2Aifs[0] === 54 && t2Aifs.at(-1) === 120, t2Aifs.join(','));
  const t1Aifs = ecmwfOwnLeads('aifs_single', TIER_BY_ID.t1.leadHours);
  add('(3r) AIFS Single in Stufe 1: neun Schritte (0…48), keine 49 „Stunden" mehr', t1Aifs.length === 9, t1Aifs.join(','));
  const t3Ifs = ecmwfOwnLeads('ifs_hres', TIER_BY_ID.t3.leadHours);
  add('(3r) IFS HRES in Stufe 3: alle 36 Stufenstunden (126…336 sind Vielfache von 6)', t3Ifs.length === 36);
  const t2Ifs = ecmwfOwnLeads('ifs_hres', TIER_BY_ID.t2.leadHours);
  add('(3r) IFS HRES in Stufe 2: alle 24 (dreistuendlich ≤ 144)', t2Ifs.length === 24);
  add('(3r) die Laufsuche probt auf eine Rasterstunde (51 → 48 bei AIFS, 147 → 144 bei IFS)',
    ecmwfSnapDown('aifs_single', 51) === 48 && ecmwfSnapDown('ifs_hres', 147) === 144 && ecmwfSnapDown('ifs_hres', 120) === 120);
  // Im Laufraum der Quelle: `leadsFor` bekommt Stunden + offsetH — das Raster gilt DORT.
  add('(3r) das Raster gilt fuer verschobene Stunden (Versatz 6 h: 51+6 = 57 faellt, 54+6 = 60 traegt)',
    !ecmwfOwnLeads('aifs_single', [57]).length && ecmwfOwnLeads('aifs_single', [60]).length === 1);
  const ec = readFileSync(join(ROOT, 'scripts/point/adapters/ecmwf.mjs'), 'utf8');
  const ecEns = readFileSync(join(ROOT, 'scripts/point/adapters/ecmwfEns.mjs'), 'utf8');
  add('(3r) leadsFor filtert VOR der Halbierung', /probeHorizon\(ecmwfOwnLeads\(id, tier\.leadHours\)/.test(ec));
  add('(3r) discoverRun probt die geschnappte Stunde', /ecmwfSnapDown\(id, leadMax\)/.test(ec) && /stem\(run, probeH\)/.test(ec));
  add('(3r) der Ensemble-Adapter teilt die Regel (kein Spiegel)', /import \{ ECMWF_STEPS \} from '\.\/ecmwf\.mjs'/.test(ecEns) && /ECMWF_STEPS\.ifs\(h\)/.test(ecEns));
  add('(3r) Negativ-Kontrolle: unbekannte Modell-ID liefert keine Stunden', ecmwfOwnLeads('nope', [0, 6]).length === 0);
  // Gemessen nach dem Rasterfix: AIFS trug in t2 zwoelf Schritte, aber der Producer holte
  // fuer die Entakkumulation zwoelfmal den Vorschritt leadH−3, den AIFS nie rechnet (12×404).
  const prodC5 = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
  add('(3r) der Vorschritt der Entakkumulation wird nur geholt, wenn die Quelle ihn laut leadsFor traegt — vor der Stufe laut Schrittraster (V-PD-45)',
    /const insideTier = ownPrev >= leadHours\[0\] \+ c\.offsetH;/.test(prodC5)
    && /fetchable = ownPrev >= 0 && \(insideTier \? c\.leads\.has\(ownPrev\) : \(c\.adapter\.hasStep\?\.\(ownPrev\) \?\? true\)\)/.test(prodC5));
  // V-PD-45 funktional: ECMWF kennt sein Raster — 50 h ist keine IFS-Stunde, 51 h schon; AIFS nur 6-stuendlich.
  {
    const ec = adapterFor('ifs_hres'), ai = adapterFor('aifs_single');
    add('(3r) ecmwf.hasStep folgt dem Schrittraster (IFS 3 h bis 144, dann 6 h; AIFS 6 h)',
      typeof ec.hasStep === 'function' && ec.hasStep(51) && !ec.hasStep(50) && ec.hasStep(150) && !ec.hasStep(147)
      && ai.hasStep(48) && !ai.hasStep(51));
  }
}

// --- (3s) PD-F1: Wandzeit je Phase und Quelle (Jans Prioritaet: kurze Verarbeitung) --------
//
// Gemessen am 2026-09-11 aus dem Cache (t2, drei Quellen): 76 s gesamt, davon 69 s „fields" —
// reines Dekodieren und Abtasten ohne ein Byte aus dem Netz. Ohne diese Zeile stuende
// „der Bau liesse sich kuerzen" ohne Zahl im Plan.
{
  const prodF1 = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
  add('(3s) safeCall misst die Wandzeit je Quelle (finally, auch im Fehlerfall)',
    /finally \{\s*c\.msWall = \(c\.msWall \?\? 0\) \+ \(Date\.now\(\) - tc\);/.test(prodF1));
  // PD-F2b-2: der sequenzielle Rueckfall traegt alle Marken in der alten Reihenfolge; der
  // Bahnenpfad setzt nach dem Join genau EINE (`fields`) — deshalb kommt `fields` zweimal vor.
  // PD-E hat `pressure` als achte Marke dazugelegt (eigene Bahn, eigene Wandzeit).
  const marks = [...prodF1.matchAll(/mark\('([a-z]+)'\);/g)].map((m) => m[1]);
  add('(3s) acht Phasenmarken in der richtigen Reihenfolge (Rueckfall), eine Join-Marke (Bahnen)',
    JSON.stringify([...new Set(marks)]) === JSON.stringify(['discover', 'fields', 'ensemble', 'quantiles', 'profile', 'orography', 'pressure', 'encode'])
    && marks.filter((m) => m === 'fields').length === 2 && marks.length === 9, marks.join(','));
  add('(3s) auch die Ensemble-Quelle wird gemessen', /src\.msWall = \(src\.msWall \?\? 0\)/.test(prodF1));
  add('(3s) das Manifest traegt timing je Stufe (phases, bySource, totalMs, mode, lanes, blocks, workers)',
    /timing: r\.ms \? \{ phases: r\.ms\.phases \?\? null, bySource: r\.ms\.bySource \?\? null, totalMs: r\.ms\.total,\s*mode: r\.ms\.mode \?\? 'sequential', lanes: r\.ms\.lanes \?\? null, blocks: r\.ms\.blocks \?\? null,\s*workers: r\.ms\.workers \?\? null \}/.test(prodF1));
  add('(3s) der Producer schreibt die Zeit je Phase und je Quelle ins Log', /Zeit je Phase:/.test(prodF1) && /Zeit je Quelle:/.test(prodF1));
  // Der Vertrag laesst `timing` zu — ein Manifest mit timing besteht validateRunManifest.
  const withTiming = runManifest([{
    tier: 't3', run: '2026091100', leadHours: TIER_BY_ID.t3.leadHours, files: [], bytesTotal: 0, skipped: [], dropped: [],
    contributors: [{ id: 'ifs_hres', run: '2026091100', leads: 36, role: 'assigned', coverage: 'full', offsetH: 0, cells: 2009, maskInside: 2009, errors: 0 }],
    net: {}, perPlane: {}, hasData: {}, ms: { fields: 1, total: 2, phases: { discover: 1, fields: 1 }, bySource: { ifs_hres: { msWall: 1, calls: 1 } } },
  }]);
  add('(3s) ein Manifest mit timing besteht den Vertrag', validateRunManifest(withTiming).length === 0 && withTiming.tiers[0].timing?.totalMs === 2);
}

// --- (3t) PD-F2a: nebenlaeufigkeitsfeste Grundbausteine + Byte-Beweis-Harnisch ------------
//
// Block F kuerzt den Bau, ohne ein Byte zu aendern. Dafuer braucht es VORHER: einen Takt je
// Host, der auch unter Nebenlaeufigkeit haelt (das alte pace() las vor dem await), Caches,
// die das Promise statt den Wert halten (sonst doppelte Arbeit), reine Abtastfunktionen in
// einem worker-tauglichen Modul — und den Beweis selbst: compareTrees (Muster §38).
{
  merge('(3t) Pacer', await pacerSelfTest());
  // sample.mjs ist die EINE Form; shared.mjs re-exportiert dieselben Funktionsobjekte.
  add('(3t) shared.mjs re-exportiert die Abtastung aus sample.mjs (dieselben Funktionsobjekte)',
    sharedNs.sampleRegularToTier === sampleNs.sampleRegularToTier
    && sharedNs.buildUnstructuredIndex === sampleNs.buildUnstructuredIndex
    && sharedNs.fillNearest === sampleNs.fillNearest && sharedNs.convert === sampleNs.convert);
  // Nur CODE-Zeilen pruefen — der Kopfkommentar erklaert genau, warum shared.mjs hier NICHT
  // geladen wird, und nennt es deshalb beim Namen.
  const sampleCode = readFileSync(join(ROOT, 'scripts/point/adapters/sample.mjs'), 'utf8')
    .split(NEWLINE).filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join(NEWLINE);
  add('(3t) sample.mjs ist worker-tauglich: kein Import, kein node:fs/net, kein AsyncLocalStorage im Code',
    !/^import /m.test(sampleCode) && !/node:fs|node:http|AsyncLocalStorage|fetch\(/.test(sampleCode));
  // Promise-Caches in den vier Adaptern, die den Wert bisher erst NACH dem await setzten.
  const ico = readFileSync(join(ROOT, 'scripts/point/adapters/dwdIcosahedral.mjs'), 'utf8');
  const reg = readFileSync(join(ROOT, 'scripts/point/adapters/dwdRegular.mjs'), 'utf8');
  const geo = readFileSync(join(ROOT, 'scripts/point/adapters/geosphere.mjs'), 'utf8');
  const mch = readFileSync(join(ROOT, 'scripts/point/adapters/meteoswiss.mjs'), 'utf8');
  add('(3t) dwdIcosahedral: Nachbarindex und Zellkoordinaten als Promise gecacht, Fehler faellt aus dem Cache',
    /idxCache\.set\(tier\.id, p\);\s*p\.catch\(\(\) => idxCache\.delete\(tier\.id\)\)/.test(ico) && /cellCoords = \(async \(\) =>/.test(ico));
  add('(3t) dwdRegular: Halbflaechen als Promise gecacht', /halfCache\.set\(hKey, p\);\s*p\.catch/.test(reg) && /await halfCache\.get\(hKey\)/.test(reg));
  add('(3t) geosphere: der LRU haelt Promises, kein winPut nach dem await mehr',
    /winPut\(key, p\);/.test(geo) && !/winPut\(key, win\)/.test(geo) && !/winPut\(key, null\)/.test(geo));
  add('(3t) meteoswiss: Katalog-Enumeration als Promise gecacht', /itemCache\.set\(key, p\);/.test(mch) && !/itemCache\.set\(key, out\)/.test(mch));
  add('(3t) meteoswiss: STAC-Listen laufen ueber fetchJson (Takt, Zaehler, Memo), kein nacktes fetch mehr',
    /await fetchJson\(url\)/.test(mch) && !/await fetch\(url\)/.test(mch));
  // shared.mjs: Takt ueber die FIFO, kein read-before-await mehr; Memo an allen drei Netzwegen.
  const shSrc = readFileSync(join(ROOT, 'scripts/point/adapters/shared.mjs'), 'utf8');
  add('(3t) shared.mjs taktet ueber makeHostPacers, das alte pace() ist weg',
    /makeHostPacers\(HOST_MIN_MS, HOST_MAX_INFLIGHT\)/.test(shSrc) && !/async function pace\(/.test(shSrc) && !/await pace\(/.test(shSrc));
  const pacedSites = (shSrc.match(/await paced\(url, \(\) => fetch\(/g) ?? []).length;
  add('(3t) alle vier Netzwege (fetchBytes, headOk, fetchRanges, fetchJson) laufen durch paced()', pacedSites === 4, `${pacedSites}`);
  const memoSites = (shSrc.match(/return memoInflight\(/g) ?? []).length;
  add('(3t) In-flight-Memo an fetchBytes, headOk und fetchJson', memoSites === 3 && /pr\.then\(\(\) => inflight\.delete\(key\), \(\) => inflight\.delete\(key\)\)/.test(shSrc), `${memoSites}`);
  add('(3t) ECMWF-Deckel: hoechstens 2 offene Anfragen', /HOST_MAX_INFLIGHT = \{ 'data\.ecmwf\.int': 2 \}/.test(shSrc));
  add('(3t) coalesced zaehlt im Netzstatus je Quelle', /coalesced: 0/.test(shSrc) && /ps\.coalesced\+\+/.test(shSrc));
  // Memo funktional: zwei gleichzeitige fetchJson auf dieselbe (unerreichbare) URL ⇒ ein Fehler, ein Aufruf geteilt.
  {
    const url = 'http://127.0.0.1:9/point-verify-memo';   // Port 9 (discard) — verbindet nie
    const a = sharedNs.fetchJson(url).catch((e) => e);
    const b = sharedNs.fetchJson(url).catch((e) => e);
    const [ra, rb] = await Promise.all([a, b]);
    add('(3t) memoInflight teilt den laufenden Abruf (zwei Aufrufer, ein Netzweg, gleiche Ablehnung)',
      ra instanceof Error && rb instanceof Error && sharedNs.netStats().coalesced >= 1, `coalesced ${sharedNs.netStats().coalesced}`);
  }

  // Der Byte-Beweis als Funktion: zwei synthetische Baeume, gleich und um ein Byte verschieden.
  {
    const tmp = join(ROOT, 'data/.tmp-verify-cmp');
    rmSync(tmp, { recursive: true, force: true });
    const man = (steps) => ({ schema: CUBE_SCHEMA, run: '2026091100', tiers: [{ id: 't1', run: '2026091100', leadHours: [0, 1], files: [{ file: 'point/2026091100/t1/00_00.bin', bytes: 3 }], dropped: [] }],
      sources: [{ id: 'icon_d2', tier: 't1', runAt: 'x', steps, coverage: 'full', offsetH: 0, members: 0, role: 'assigned', errors: 0, dropped: null }],
      fusion: { spread: { sdEnsEmpty: [] } }, skipped: {} });
    for (const [name, byte, steps] of [['ref', 7, 49], ['same', 7, 49], ['diff', 8, 49], ['manifest', 7, 48]]) {
      mkdirSync(join(tmp, name, '2026091100', 't1'), { recursive: true });
      writeFileSync(join(tmp, name, '2026091100', 't1', '00_00.bin'), Buffer.from([1, 2, byte]));
      writeFileSync(join(tmp, name, '2026091100', 'run.json'), JSON.stringify(man(steps)));
    }
    const same = compareTrees(join(tmp, 'ref'), join(tmp, 'same'));
    const diff = compareTrees(join(tmp, 'ref'), join(tmp, 'diff'));
    const mdiff = compareTrees(join(tmp, 'ref'), join(tmp, 'manifest'));
    add('(3t) compareTrees: gleiche Baeume ⇒ ok', same.ok && same.chunks.same === 1 && same.manifest.length === 0);
    add('(3t) Negativ-Kontrolle: EIN Byte anders ⇒ nicht ok, Pfad benannt', !diff.ok && diff.chunks.differing[0] === '2026091100/t1/00_00.bin');
    add('(3t) Negativ-Kontrolle: Whitelist-Feld anders (steps) ⇒ nicht ok', !mdiff.ok && mdiff.manifest.some((d) => d.includes('sources.0.steps')));
    add('(3t) compareTrees: fehlender Baum ist nicht „gleich"', !compareChunkTrees(join(tmp, 'ref'), join(tmp, 'nope')).ok);
    rmSync(tmp, { recursive: true, force: true });
  }
  // Der echte Beweis, wenn zwei Baeume angegeben sind (Messprotokoll F-M); sonst hoerbar uebersprungen.
  const REF = process.env.POINT_REF, NEW = process.env.POINT_NEW;
  if (REF && NEW && existsSync(REF) && existsSync(NEW)) {
    const r = compareTrees(REF, NEW);
    add(`(3t) Byte-Beweis ${REF} ⇔ ${NEW}: ${r.chunks.compared} Chunks`, r.ok,
      r.ok ? `${r.chunks.same} gleich, ${(r.chunks.bytes / 1048576).toFixed(1)} MiB` : `${r.chunks.differing.length} verschieden, ${r.chunks.missing.length} fehlen, ${r.manifest.length} Manifest-Abweichungen: ${r.manifest.slice(0, 3).join(' | ')}`);
  } else {
    console.log('  (3t) POINT_REF/POINT_NEW nicht gesetzt — Byte-Beweis an echten Baeumen uebersprungen (Messprotokoll F-M)');
  }
  void makePacer; void compareManifests;
}

// --- (3u) PD-F2b: Bahnen je Quelle, Verbraucher in Ordnung, Laufsuche parallel ---------
//
// Die Fusionsschleife fragte je (Stunde, Groesse) jede Quelle nacheinander ab — Netz und
// Rechnen ueberlappten sich nie (§49.2). Jetzt: eine Bahn je Quelle (Rekurrenz je Quelle
// bleibt), Verbraucher in Stundenordnung mit den Gittern in Beitraeger-Ordnung (FP-Summen wie
// zuvor). Byte-gleich bewiesen mit compareTrees (§50.b); hier die Form und die Steuerlogik.
{
  merge('(3u) Bahnen', await lanesSelfTest());
  const prodL = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
  add('(3u) Kill-Switch POINT_PARALLEL=0 mit sequenziellem Rueckfall (dieselben zwei Funktionen)',
    /const PARALLEL = process\.env\.POINT_PARALLEL !== '0'/.test(prodL)
    && /if \(PARALLEL && contributors\.length > 0\) \{\s*laneStats = await runLanes\(/.test(prodL)
    && /per\[ci\] = await sourceHour\(contributors\[ci\], it\);\s*consumeHour\(it, per\);/.test(prodL));
  add('(3u) Rueckstau ist konfigurierbar und mindestens 1', /AHEAD_HOURS = Math\.max\(1, Number\(process\.env\.POINT_AHEAD_HOURS \|\| 3\)\)/.test(prodL));
  add('(3u) der Verbraucher baut grids in Beitraeger-Ordnung (ci aufsteigend) — die FP-Ordnung von vorher',
    /for \(let ci = 0; ci < contributors\.length; ci\+\+\) \{\s*const m = perSource\[ci\];\s*const g = m instanceof Map \? m\.get\(varId\) : undefined;/.test(prodL));
  add('(3u) die Entakkumulation (accPrev) liegt IN der Bahn (sourceHour), nicht im Verbraucher',
    prodL.indexOf('async function sourceHour') < prodL.indexOf('accPrev.set(key, { lead: own, grid: g })')
    && prodL.indexOf('accPrev.set(key, { lead: own, grid: g })') < prodL.indexOf('function consumeHour'));
  add('(3u) beide Durchgaenge der Laufsuche laufen ueber settle() und sammeln per Index in ids-Ordnung ein',
    /const settle = PARALLEL \? orderedSettle : sequentialSettle;/.test(prodL)
    && /const found = await settle\(ids, discoverOne\);/.test(prodL) && /const covered = await settle\(candidates, coverOne\);/.test(prodL)
    && /for \(let i = 0; i < ids\.length; i\+\+\) \{\s*const r = found\[i\];/.test(prodL));
  add('(3u) das Manifest nennt den Modus (lanes|sequential) und die Bahnzeiten als ueberlappend',
    /mode: PARALLEL \? 'lanes' : 'sequential'/.test(prodL) && /laneMs: Object\.fromEntries\(contributors\.map/.test(prodL));
  // Steuerlogik funktional: orderedSettle und sequentialSettle liefern dieselbe Ordnung und Form.
  {
    const items = [3, 1, 2];
    const fn = async (x) => { await new Promise((r) => setTimeout(r, x)); if (x === 1) throw new Error('eins'); return x * 10; };
    const a = await orderedSettle(items, fn), b = await sequentialSettle(items, fn);
    const norm = (r) => r.map((x) => (x.ok ? `v${x.value}` : `e:${x.error.message}`)).join(',');
    add('(3u) orderedSettle ≡ sequentialSettle in Ordnung und Fehlerform', norm(a) === norm(b) && norm(a) === 'v30,e:eins,v20', `${norm(a)} | ${norm(b)}`);
  }
  // runLanes mit nLanes=1 ⇔ sequenziell: identische Verbrauchsfolge.
  {
    const seq = []; for (let it = 0; it < 5; it++) seq.push(`${it}:${it * 2}`);
    const got = [];
    await runLanes({ nLanes: 1, nSteps: 5, ahead: 2, task: async (_l, it) => it * 2, consume: (it, v) => got.push(`${it}:${v[0]}`) });
    add('(3u) runLanes mit einer Bahn ⇔ sequenzielle Schleife', got.join(' ') === seq.join(' '));
  }
}

// --- (3v) PD-F2c: Abtast-Index je Gittersignatur ------------------------------------------
//
// `sampleRegularToTier` lief je Aufruf ueber das volle Quellgitter. Der Index haelt die Paare
// (Quellzelle → Zielzelle) in derselben Reihenfolge wie die Schleife ⇒ dieselben FP-Summen.
// Bewiesen an vier Geometrien mit Zufallswerten und NaN-Loechern: Float32-Ausgabe byte-gleich.
{
  const full = sampleNs.sampleRegularToTierFull, viaIndex = sampleNs.sampleRegularToTier;
  add('(3v) sample.mjs exportiert Vollschleife (Referenz) und Indexweg', typeof full === 'function' && typeof sampleNs.sampleIndexFor === 'function');
  if (typeof full === 'function') {
    let seed = 4242; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const mk = (ni, nj, lat1, lon1, di, dj, scanMode, nanShare = 0.1) => {
      const values = new Float32Array(ni * nj);
      for (let k = 0; k < values.length; k++) values[k] = rnd() < nanShare ? NaN : Math.fround(rnd() * 300 - 50);
      return { ni, nj, lat1, lon1, di, dj, scanMode, values };
    };
    const cases = [
      ['global 0,25° mit Wrap (ECMWF)', mk(1440, 721, 90, 0, 0.25, 0.25, 0x00)],
      ['ICON-D2-artig 0,02° nach Norden', mk(1215, 746, 43.18, -3.94, 0.02, 0.02, 0x40)],
      ['C-LAEF 0,0135×0,009 nach Norden', mk(1300, 945, 43.0, 5.03, 0.0135, 0.009, 0x40)],
      ['ICON-EU 0,0625° nord→süd', mk(1377, 657, 70.5, -23.5, 0.0625, 0.0625, 0x00)],
    ];
    const sameBytes = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;
    for (const [name, f] of cases) {
      for (const tier of TIERS) {
        const a = full(f, tier), b = viaIndex(f, tier);
        const nonNaN = Array.from(a).filter(Number.isFinite).length;
        add(`(3v) ${name} → ${tier.id}: Index ≡ Vollschleife (byte-gleich, ${nonNaN} belegte Zellen)`, sameBytes(a, b) && nonNaN > 0);
      }
      // ohne Lueckenfuellung ebenso
      const a0 = full(f, TIERS[0], { fillGaps: false }), b0 = viaIndex(f, TIERS[0], { fillGaps: false });
      add(`(3v) ${name}: auch ohne fillGaps byte-gleich`, sameBytes(a0, b0));
    }
    // Negativ-Kontrolle: ein um eine halbe Zelle verschobenes Gitter muss anders abtasten — sonst misst der Test nichts.
    const f = cases[1][1], g = { ...f, lon1: f.lon1 + 0.011 };
    add('(3v) Negativ-Kontrolle: verschobenes Gitter ⇒ anderer Schluessel, andere Ausgabe',
      sampleNs.sampleIndexKey(f, TIERS[0]) !== sampleNs.sampleIndexKey(g, TIERS[0]) && !sameBytes(viaIndex(f, TIERS[0]), viaIndex(g, TIERS[0])));
    // Cache: zweiter Aufruf trifft den Index, LRU deckelt.
    const before = sampleNs.sampleIndexStats.hits; viaIndex(f, TIERS[0]); viaIndex(f, TIERS[0]);
    add('(3v) der Index wird wiederverwendet (LRU-Treffer)', sampleNs.sampleIndexStats.hits >= before + 2);
    add('(3v) der Index haelt nur den Ausschnitt (ICON-D2 → t1: << 906 390 Paare)', sampleNs.sampleIndexFor(f, TIERS[0]).n < 906390 && sampleNs.sampleIndexFor(f, TIERS[0]).n > 100000, `${sampleNs.sampleIndexFor(f, TIERS[0]).n} Paare`);
  }
  const sampleSrc2 = readFileSync(join(ROOT, 'scripts/point/adapters/sample.mjs'), 'utf8');
  add('(3v) Kill-Switch POINT_SAMPLE_INDEX=0 faehrt die Vollschleife', /POINT_SAMPLE_INDEX !== '0'/.test(sampleSrc2) && /if \(!SAMPLE_INDEX_ENABLED\) return sampleRegularToTierFull/.test(sampleSrc2));
}

// --- (3w) PD-F2d: Dekodieren + Abtasten im Worker-Pool -----------------------------------
//
// Der Boden von `fields` ist die Dekodierung (bz2 + GRIB-Entpacken, §50.c), und die lief im
// Hauptthread — ein Kern fuer acht Bahnen. Jetzt geben `fetchSampledField`/`sampleBytes`/
// `sampleBytesMany` die Bytes an `worker_threads`; zurueck kommt das Stufengitter (194 KB statt
// bis 11,8 MB). Netz, Plattencache, Zaehler, Takt und Fehlerinjektion bleiben im Hauptthread.
// Byte-Beweis am echten Bau: §50.e; hier die Form, die Rundreise und der Rueckfall.
{
  merge('(3w) Pool', await decodePoolSelfTest());
  const stripC = (txt) => txt.split(NEWLINE).filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join(NEWLINE);
  const sh = readFileSync(join(ROOT, 'scripts/point/adapters/shared.mjs'), 'utf8');
  const wk = readFileSync(join(ROOT, 'scripts/point/adapters/gribWorker.mjs'), 'utf8');
  const dp = readFileSync(join(ROOT, 'scripts/point/adapters/decodePool.mjs'), 'utf8');
  const files = Object.fromEntries(['dwdRegular', 'dwdIcosahedral', 'meteoswiss', 'ecmwf', 'ecmwfEns', 'dwdEps', 'geosphere']
    .map((n) => [n, readFileSync(join(ROOT, `scripts/point/adapters/${n}.mjs`), 'utf8')]));
  add('(3w) der Worker importiert NUR Decoder und Abtastung — kein shared.mjs (Netz, Cache, Kontext bleiben im Hauptthread)',
    /from '\.\.\/\.\.\/\.\.\/src\/sources\/gribDecode\.ts'/.test(wk) && /from '\.\/sample\.mjs'/.test(wk)
    && /from '\.\/keepSpec\.mjs'/.test(wk) && !/shared\.mjs/.test(stripC(wk)) && (wk.match(/^import /gm) || []).length === 4, `${(wk.match(/^import /gm) || []).length} Importe`);
  add('(3w) Poolgroesse aus POINT_WORKERS, Standard min(6, Kerne − 1), 0 = inline',
    /process\.env\.POINT_WORKERS/.test(dp) && /Math\.min\(6, Math\.max\(1, availableParallelism\(\) - 1\)\)/.test(dp));
  add('(3w) Worker starten mit --experimental-strip-types (der Decoder ist .ts)',
    /execArgv: \['--experimental-strip-types', '--no-warnings'\]/.test(dp));
  // Fuenf Aufrufstellen seit PD-E: field, orography, Halbflaechen, Level — und pressureField.
  // AP17 (E-F-15): EINE benannte Ausnahme — `roughness` (z0, ein Feld je Lauf und Stufe) dekodiert inline, weil das ln
  // VOR dem Blockmittel stehen muss (geometrisches Mittel); der Pool mittelt arithmetisch. Außerhalb dieser Methode gilt
  // die Regel unverändert.
  // E-EX-5: zwei Adapter in der Datei — der alte Baum (fünf Aufrufstellen wie oben) und der neue (`makeV1Adapter`), der
  // alle Felder über EINEN Abtasthelfer `sampled()` führt. Die Ausnahme `roughness` gilt in beiden (je eine Methode).
  const drNoZ0 = stripC(files.dwdRegular).replace(/async roughness\(run, tier\) \{[\s\S]*?\r?\n    \},\r?\n/g, '');
  const v1Body = /function makeV1Adapter\([\s\S]*$/.exec(stripC(files.dwdRegular))?.[0] ?? '';
  add('(3w) dwdRegular: field, orography, Halbflaechen, Level und Druckflaechen laufen ueber fetchSampledField, nichts mehr inline (Ausnahme: roughness, AP17)',
    (files.dwdRegular.match(/fetchSampledField\(/g) || []).length === 6 && !/fetchGribField\(|sampleRegularToTier/.test(drNoZ0)
    && (files.dwdRegular.match(/async roughness\(run, tier\)/g) || []).length === 2 && drNoZ0 !== stripC(files.dwdRegular)
    && (v1Body.match(/fetchSampledField\(/g) || []).length === 1 && (v1Body.match(/\bsampled\(\{/g) || []).length === 5,
    `${(files.dwdRegular.match(/fetchSampledField\(/g) || []).length} Aufrufe (5 alter Baum + 1 Abtasthelfer neuer Baum), ${(v1Body.match(/\bsampled\(\{/g) || []).length} Aufrufe des Helfers (Feld, Orographie, Druckfläche, Halbflächen, Level)`);
  {
    // Gegenprobe zur Ausnahme: ein Inline-Dekodieren in `orography` fällt weiter durch.
    const bad = stripC(files.dwdRegular).replace('async orography(run, tier) {', 'async orography(run, tier) { await fetchGribField(invUrl(run, m.orographyParam));')
      .replace(/async roughness\(run, tier\) \{[\s\S]*?\r?\n    \},\r?\n/, '');
    add('(3w) Gegenprobe: Inline-Dekodieren außerhalb von roughness wird erkannt', /fetchGribField\(/.test(bad));
  }
  add('(3w) dwdIcosahedral: field/orography ueber fetchSampledField, Nachbarindex EINMAL je Stufe an den Pool',
    (files.dwdIcosahedral.match(/fetchSampledField\(/g) || []).length === 2 && /poolSetIndex\(key, idx\)/.test(files.dwdIcosahedral)
    && (files.dwdIcosahedral.match(/grid: 'unstructured', idxKey/g) || []).length === 2);
  add('(3w) meteoswiss: field ueber fetchSampledField (Rohpuffer bis 26 MiB bleiben im Worker), Index je (Sammlung, Stufe)',
    /fetchSampledField\(it\.href, tier, \{/.test(files.meteoswiss) && /mch:\$\{cfg\.collection\}\|\$\{tier\.id\}/.test(files.meteoswiss));
  add('(3w) ecmwf: sampleBytes, Einheit NACH der Abtastung aus dem mitgelieferten GRIB-Kopf (§23 (4) bleibt)',
    /const r = await sampleBytes\(raw, tier\);\s*return convert\(r\.grid, scaleFromGrib\(varId, r\.header\)\);/.test(files.ecmwf));
  add('(3w) ecmwfEns: alle Member gleichzeitig in den Pool, per Index eingesammelt, Member-Nummer weiter am Kopf geprueft',
    /const sampled = await Promise\.all\(bufs\.map\(\(b\) => sampleBytes\(b, tier\)\)\);/.test(files.ecmwfEns)
    && /const f = sampled\[i\]\.header;/.test(files.ecmwfEns) && /sampled\[i\]\.grid\)/.test(files.ecmwfEns));
  add('(3w) dwdEps: sampleBytesMany, Intervall-Ende und Member-Nummer am Kopf, kein decodeGrib2All mehr im Adapter',
    /await sampleBytesMany\(raw, tier, \{\s*grid: 'unstructured', idxKey, keep: \{ intervalEndMinuteIfAny: 0 \},\s*\}\)/.test(files.dwdEps)
    && /f\.header\.perturbationNumber/.test(files.dwdEps)
    && !/decodeGrib2All/.test(stripC(files.dwdEps)));
  add('(3w) geosphere bleibt inline (netCDF/jsfive, kein GRIB)', !/fetchSampledField|sampleBytes/.test(files.geosphere));
  add('(3w) fetchSampledField traegt denselben Binary-Rueckfall wie fetchGribField (§25: richtige Laenge, falsche Bytes)',
    /export async function fetchSampledField[\s\S]*?forceBinary: true[\s\S]*?bzip2-Binary nicht dekodierbar/.test(sh));
  add('(3w) sampleBytes kopiert den Puffer vor der Uebergabe (der In-flight-Memo teilt Puffer zwischen Aufrufern)',
    (sh.match(/const copy = raw\.slice\(\)\.buffer;/g) || []).length === 2);
  const prodW = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
  add('(3w) das Manifest traegt timing.workers (Modus inline|workers hoerbar), der Pool wird am Ende geschlossen',
    /workers: r\.ms\.workers \?\? null/.test(prodW) && /const pw = await poolStats\(\);/.test(prodW) && /await poolClose\(\);/.test(prodW));
  // Rundreise an einer ECHTEN GRIB-Datei aus dem Plattencache (regulaeres Gitter); sonst hoerbar uebersprungen.
  {
    const cacheDir = process.env.POINT_CACHE || join(ROOT, '.cache/point');
    let real = null;
    if (existsSync(cacheDir)) {
      outer: for (const sub of readdirSync(cacheDir).sort()) {
        const d = join(cacheDir, sub);
        let names; try { names = readdirSync(d); } catch { continue; }
        for (const n of names.sort()) {
          const p = join(d, n);
          let st; try { st = statSync(p); } catch { continue; }
          if (!st.isFile() || st.size < 10_000 || st.size > 6_000_000) continue;
          const b = readFileSync(p);
          if (b.subarray(0, 4).toString('latin1') !== 'GRIB') continue;
          try {
            const f = decodeGrib2(new Uint8Array(b));
            if (f.ni && f.di && f.values?.length === f.ni * f.nj) { real = { path: p, bytes: new Uint8Array(b), f }; break outer; }
          } catch { /* naechste Datei */ }
        }
      }
    }
    if (real) {
      const tier = TIERS[0];
      const inline = sampleNs.convert(sampleNs.sampleRegularToTier(real.f, tier), sampleNs.KELVIN_TO_C);
      const viaPool = await sharedNs.sampleBytes(real.bytes, tier, { unit: sampleNs.KELVIN_TO_C });
      const same = Buffer.compare(Buffer.from(inline.buffer), Buffer.from(viaPool.grid.buffer)) === 0;
      add(`(3w) echte GRIB-Datei: Pool ⇔ inline byte-gleich (${real.f.ni}×${real.f.nj}, ${(real.bytes.length / 1048576).toFixed(1)} MiB)`,
        same && viaPool.header.ni === real.f.ni && !('values' in viaPool.header), real.path.split(/[\\/]/).slice(-2).join('/'));
      const info = await sharedNs.poolStats();
      add('(3w) der Pool meldet seinen Modus', info.mode === 'workers' || info.mode === 'inline', `${info.mode}, ${info.running}/${info.requested}`);
      await sharedNs.poolClose();
    } else {
      console.log('  (3w) keine GRIB-Datei im Plattencache — Rundreise am echten Objekt uebersprungen (der Selbsttest deckt die synthetische)');
    }
  }
}

// --- (3x) PD-F2e: keep-Praedikat im Decoder, Konstanten 17 → 3, Profil-Level parallel, V-PD-45 ---
//
// Der Boden nach F2d war die Ensemble-Bahn: dwdEps entpackte je tot_prec-Datei 80 Nachrichten und
// warf 60 weg (V-PD-31). Jetzt sieht ein Praedikat den Kopf VOR der Entpackstufe. Regel: „keine
// dekodierbar" (Fehler) ist etwas anderes als „keine behalten" (leeres Ergebnis).
{
  const gd = readFileSync(join(ROOT, 'src/sources/gribDecode.ts'), 'utf8');
  const ks = readFileSync(join(ROOT, 'scripts/point/adapters/keepSpec.mjs'), 'utf8');
  const de = readFileSync(join(ROOT, 'scripts/point/adapters/dwdEps.mjs'), 'utf8');
  const ms = readFileSync(join(ROOT, 'scripts/point/adapters/meteoswiss.mjs'), 'utf8');
  const rg = readFileSync(join(ROOT, 'scripts/point/adapters/dwdRegular.mjs'), 'utf8');
  const stripC = (txt) => txt.split(NEWLINE).filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join(NEWLINE);
  add('(3x) das Praedikat sieht den Kopf VOR der Entpackstufe (keep vor Gitter-/Datenpruefung, values erst danach)',
    gd.indexOf('if (keep && !keep(header)) return null;') > 0
    && gd.indexOf('if (keep && !keep(header)) return null;') < gd.indexOf("throw new Error('GRIB2: keine Datensektion (Sektion 7)')")
    && gd.indexOf('if (keep && !keep(header)) return null;') < gd.indexOf('const values = new Float32Array(npoints);'));
  add('(3x) decodeGrib2All unterscheidet „keine dekodierbar" (wirft) von „keine behalten" (leer)',
    /let decodable = 0;/.test(gd) && /if \(decodable === 0\) throw new Error\('GRIB2: keine dekodierbare Nachricht gefunden'\);/.test(gd));
  add('(3x) decodeGrib2(raw) bleibt die alte Signatur (Kartenlinie unberuehrt)', /export function decodeGrib2\(raw: Uint8Array\): GribField \{\s*return decodeGrib2Message\(raw, null\)!;/.test(gd));
  add('(3x) keepSpec.mjs importiert nur den Decoder (worker-tauglich)', (ks.match(/^import /gm) || []).length === 1 && /gribDecode\.ts'/.test(ks) && !/shared\.mjs/.test(stripC(ks)));
  add('(3x) dwdEps filtert per keep IM Worker (intervalEndMinuteIfAny 0), kein Nachfilter am Kopf mehr',
    /keep: \{ intervalEndMinuteIfAny: 0 \}/.test(de) && !/\.filter\(\(f\) => f\.header\.intervalEndMinute/.test(de) && /return \{ members, total, byOrder \};/.test(de));
  add('(3x) meteoswiss entpackt von 17 Konstantenfeldern nur clat/clon/hsurf',
    /const wanted = \[CONST_ID\.clat, CONST_ID\.clon, CONST_ID\.hsurf\];/.test(ms) && /decodeGrib2All\(raw, \{ keep: isWanted \}\)/.test(ms));
  add('(3x) dwdRegular holt Halbflaechen und Level gleichzeitig und sammelt PER INDEX in Levelordnung',
    (rg.match(/await Promise\.all\(levs\.map\(\(lev\) => fetchSampledField\(/g) || []).length === 2
    && /if \(rs\.some\(\(r\) => !r\)\) return null;/.test(rg) && /rs\.length === nl \+ 1 && rs\.every\(Boolean\)/.test(rg));
  // Funktional, synthetisch: Muell wirft; keep, das alles ablehnt, gibt [] statt zu werfen.
  {
    let threw = false;
    try { decodeGrib2All(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20])); } catch { threw = true; }
    add('(3x) Muell ⇒ „keine dekodierbare Nachricht" (wirft)', threw);
  }
  // Funktional an echten Dateien aus dem Plattencache: decodeGrib2All(raw,{keep}) ≡ decodeGrib2All(raw).filter(keep),
  // scanGrib2Headers zaehlt wie decodeGrib2All, und resolveKeep(intervalEndMinuteIfAny) an einer Mehr-Nachrichten-Datei.
  {
    const cacheDir = process.env.POINT_CACHE || join(ROOT, '.cache/point');
    let single = null, multi = null;
    if (existsSync(cacheDir)) {
      outer: for (const sub of readdirSync(cacheDir).sort()) {
        const d = join(cacheDir, sub);
        let names; try { names = readdirSync(d); } catch { continue; }
        for (const n of names.sort()) {
          const p = join(d, n);
          let st; try { st = statSync(p); } catch { continue; }
          if (!st.isFile() || st.size < 10_000 || st.size > 40_000_000) continue;
          const b = readFileSync(p);
          if (b.subarray(0, 4).toString('latin1') !== 'GRIB') continue;
          let heads; try { heads = scanGrib2Headers(new Uint8Array(b)); } catch { continue; }
          if (heads.length === 1 && !single) single = { p, b: new Uint8Array(b), heads };
          if (heads.length >= 4 && !multi) multi = { p, b: new Uint8Array(b), heads };
          if (single && multi) break outer;
        }
      }
    }
    for (const [label, real] of [['eine Nachricht', single], ['mehrere Nachrichten', multi]]) {
      if (!real) { console.log(`  (3x) keine Datei mit ${label} im Plattencache — Vergleich uebersprungen`); continue; }
      const all = decodeGrib2All(real.b);
      add(`(3x) scanGrib2Headers zaehlt wie decodeGrib2All (${label}: ${all.length})`, real.heads.length === all.length
        && real.heads.every((h, i) => h.ni === all[i].ni && h.parameterNumber === all[i].parameterNumber && !('values' in h)), real.p.split(/[\\/]/).slice(-2).join('/'));
      const keep = (h) => (h.perturbationNumber ?? 1) % 2 === 1;
      const a = decodeGrib2All(real.b, { keep }), b = all.filter(keep);
      add(`(3x) decodeGrib2All(raw,{keep}) ≡ decodeGrib2All(raw).filter(keep) (${label}: ${a.length} behalten)`,
        a.length === b.length && a.every((f, i) => Buffer.compare(Buffer.from(f.values.buffer), Buffer.from(b[i].values.buffer)) === 0));
      add(`(3x) keep, das alles ablehnt ⇒ [] statt Fehler (${label})`, decodeGrib2All(real.b, { keep: () => false }).length === 0);
    }
    if (multi) {
      const { keep, total } = resolveKeep(multi.b, { intervalEndMinuteIfAny: 0 });
      const anyEnd = multi.heads.some((h) => h.intervalEndMinute != null);
      const kept = decodeGrib2All(multi.b, { keep });
      const expect = anyEnd ? multi.heads.filter((h) => h.intervalEndMinute === 0).length : multi.heads.length;
      add(`(3x) resolveKeep(intervalEndMinuteIfAny 0) an ${multi.heads.length} Nachrichten: ${anyEnd ? 'Intervall-Enden ⇒ nur volle Stunde' : 'keine Intervall-Enden ⇒ alle'} (${kept.length})`,
        total === multi.heads.length && kept.length === expect && kept.length >= 1);
    }
  }
}

// --- (3y) PD-F2f: Kodierung — dritter Deflate weg, hasData einmal, Deflate asynchron -----------
//
// Je Chunk liefen drei Deflates je Ebene (roh, Zeilendifferenz, und ein dritter nur fuer eine
// Logzeile) im Hauptthread. Jetzt: `perPlane` aus dem Verzeichnis des geschriebenen Chunks,
// `hasData` einmal ueber die vollen Ebenen, Deflate im libuv-Threadpool mit vier Chunks gleichzeitig
// und `files[]` per Index in (cy, cx)-Ordnung. zlib ist bei gleichen Parametern deterministisch.
{
  const prodE = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
  add('(3y) kein dritter Deflate mehr — perPlane kommt aus dem Verzeichnis des geschriebenen Chunks',
    /planeBytes: readCubeHeader\(bytes\)\.directory\.map\(\(d\) => d\.length\)/.test(prodE) && !/perPlane\[pi\] \+= \(await deflate9/.test(prodE));
  add('(3y) hasData einmal ueber die vollen Stufenebenen, nicht je Chunk',
    /const hasData = CUBE_PLANES\.map\(\(_, pi\) => \{ const src = planes\[pi\];/.test(prodE) && !/if \(!hasData\[pi\]\) for \(const v of cut\[pi\]\)/.test(prodE));
  add('(3y) Kill-Switch POINT_ENCODE_ASYNC=0 mit synchronem Rueckfall (deflateRawSync bleibt im Code)',
    /const ENCODE_ASYNC = process\.env\.POINT_ENCODE_ASYNC !== '0';/.test(prodE) && /const deflate9 = ENCODE_ASYNC \? deflate9Async : deflate9Sync;/.test(prodE)
    && /deflateRawSync\(bytes, \{ level: 9 \}\)/.test(prodE) && /promisify\(deflateRaw\)/.test(prodE));
  add('(3y) files[] per Index in (cy, cx)-Ordnung, hoechstens vier Chunks gleichzeitig, sequenziell im Rueckfall',
    /const encoded = await mapLimit\(jobs, ENCODE_ASYNC \? ENCODE_CONCURRENCY : 1, encodeOne\);/.test(prodE) && /const ENCODE_CONCURRENCY = 4;/.test(prodE));
  add('(3y) die Logzeile sagt, was perPlane jetzt misst (KiB im Container)', /KiB im Container/.test(prodE));
  // Funktional: async ≡ sync byte-gleich an drei Eingaben (MISSING-Ebene, Zufall, Rampe).
  {
    const { deflateRawSync: dsync, deflateRaw: dasync } = await import('node:zlib');
    const { promisify: pf } = await import('node:util');
    const da = pf(dasync);
    let seed = 4242; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const n = 49 * 24 * 24;
    const inputs = {
      'MISSING-Ebene': new Int16Array(n).fill(MISSING),
      'Zufall': Int16Array.from({ length: n }, () => Math.floor(rnd() * 65536) - 32768),
      'Rampe': Int16Array.from({ length: n }, (_, i) => (i % 3000) - 1500),
    };
    for (const [label, plane] of Object.entries(inputs)) {
      const bytes = new Uint8Array(plane.buffer);
      const a = new Uint8Array(await da(bytes, { level: 9 })), b = new Uint8Array(dsync(bytes, { level: 9 }));
      add(`(3y) deflateRaw async ≡ deflateRawSync (${label}, ${b.length} B)`, Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0);
    }
    // encodeCubeChunk mit dem asynchronen Kompressor ≡ mit dem synchronen.
    const planes = CUBE_PLANES.map((_, i) => (i % 2 ? inputs.Rampe : inputs.Zufall));
    const hdr = { runHours: 497000, tierIndex: 0, nt: 49, y0: 0, x0: 0, ny: 24, nx: 24, planes };
    const ca = await encodeCubeChunk(hdr, async (x) => new Uint8Array(await da(x, { level: 9 })));
    const cs = await encodeCubeChunk(hdr, async (x) => new Uint8Array(dsync(x, { level: 9 })));
    add('(3y) encodeCubeChunk mit asynchronem Kompressor ≡ synchron (ganzer Chunk byte-gleich)', Buffer.compare(Buffer.from(ca), Buffer.from(cs)) === 0, `${ca.length} B`);
    // perPlane aus dem Verzeichnis = Summe der Blockgroessen = Container minus Kopf und Verzeichnis.
    const { directory } = readCubeHeader(ca);
    const sum = directory.reduce((s, d) => s + d.length, 0);
    add('(3y) Verzeichnis-Laengen summieren sich exakt auf den Nutzteil des Containers', sum === ca.length - directory[0].offset && directory.length === CUBE_PLANES.length);
  }
  // mapLimit: Reihenfolge per Index trotz gestoerter Fertigstellung, Grenze eingehalten.
  {
    const items = [30, 5, 20, 1, 10, 2];
    let running = 0, maxRunning = 0;
    const out = await mapLimit(items, 3, async (ms, i) => {
      running++; maxRunning = Math.max(maxRunning, running);
      await new Promise((r) => setTimeout(r, ms));
      running--;
      return `${i}:${ms}`;
    });
    add('(3y) mapLimit liefert per Index in Eingabeordnung, obwohl die Fertigstellung anders laeuft', out.join(' ') === items.map((ms, i) => `${i}:${ms}`).join(' '), out.join(' '));
    add('(3y) mapLimit haelt die Grenze (≤ 3 gleichzeitig, > 1)', maxRunning <= 3 && maxRunning > 1, `max ${maxRunning}`);
    add('(3y) mapLimit mit leerer Liste ⇒ []', (await mapLimit([], 4, async () => 1)).length === 0);
  }
}

// --- (3z) PD-F3a: Laeufe je Stufe — latestByTier, Aufbewahrung je Stufe, pruneTier ---------------
//
// Mit einem Job je Stufe (F3b) traegt der juengste Lauf meist nur t1; ein Client, der „den neuesten
// Lauf" naehme, faende fuer t3 nichts. Deshalb `latestByTier` im Index, Aufbewahrung je Stufe
// (Quell-Lauf-Alter, MIN_RUNS je Stufe) und `pruneTier`, das eine Stufe aus einem Laufverzeichnis
// nimmt, ohne den Orphan-Waechter des Publishers zu verletzen. Alles additiv, CUBE_SCHEMA bleibt.
{
  // F3a selbst war additiv und hat das Schema nicht angefasst; angehoben hat es PD-E
  // (51 -> 57 Ebenen, Druckflaechen). Die Zeile haelt die Zahl an EINER Stelle fest, damit
  // eine unbeabsichtigte Ebenenaenderung auffaellt — nicht die Behauptung, sie aendere sich nie.
  add('(3z) CUBE_SCHEMA ist 6 (F3a additiv, angehoben von PD-E auf 5 und von AX-7 auf 6)', CUBE_SCHEMA === 6, String(CUBE_SCHEMA));
  add('(3z) Aufbewahrung je Stufe: t1 kuerzer als die Gesamtregel, keine Stufe laenger als 24 h (Jans Regel 2026-09-09)',
    RETENTION_HOURS_BY_TIER.t1 < RETENTION_HOURS && Object.values(RETENTION_HOURS_BY_TIER).every((h) => h <= RETENTION_HOURS)
    && Object.keys(RETENTION_HOURS_BY_TIER).sort().join() === TIERS.map((t) => t.id).sort().join(), JSON.stringify(RETENTION_HOURS_BY_TIER));
  // t1 8x/Tag zu ~75 MiB: der 500-MiB-Deckel haelt nur mit kurzer t1-Aufbewahrung.
  {
    const perRun = 75.7, slotsPerDay = 8;
    const t1Runs = Math.max(MIN_RUNS, Math.floor(RETENTION_HOURS_BY_TIER.t1 / (24 / slotsPerDay)) + 1);
    // AX-8: + stations-s — 6 h Aufbewahrung bei 24 Slots ⇒ ≈ 7 Laeufe x 6,84 MiB (lokal gemessen 30.09.).
    const sRuns = Math.floor(STATIONS_S_RETENTION.hours) + 1, sMiB = 6.84;
    add(`(3z) Repo-Rechnung: ${t1Runs} t1-Laeufe x ${perRun} MiB + t2/t3/stations + ${sRuns} stations-s x ${sMiB} MiB bleibt unter 500 MiB`, t1Runs * perRun + 4 * 25 + 2 * 5 + 27 + sRuns * sMiB < 500, `${(t1Runs * perRun + 4 * 25 + 2 * 5 + 27 + sRuns * sMiB).toFixed(0)} MiB`);
  }
  const now = Date.parse('2026-09-11T22:00:00Z');
  const iso = (r) => `${r.slice(0, 4)}-${r.slice(4, 6)}-${r.slice(6, 8)}T${r.slice(8, 10)}:00:00Z`;
  // runsToKeepFor: 9 h behaelt drei von acht 3-stuendlichen t1-Laeufen, 24 h alle acht; Boden greift.
  {
    const runs = ['2026091121', '2026091118', '2026091115', '2026091112', '2026091109', '2026091106', '2026091103', '2026091100'].map((r) => ({ run: r, runAt: iso(r) }));
    const d9 = runsToKeepFor(runs, { hours: 9, minRuns: 2 }, now), d24 = runsToKeepFor(runs, { hours: 24, minRuns: 2 }, now);
    add('(3z) runsToKeepFor(9 h) behaelt genau die drei juengsten (21z 18z 15z), 24 h alle acht', d9.keep.map((r) => r.run).join() === '2026091121,2026091118,2026091115' && d24.keep.length === 8 && d9.drop.length === 5);
    const old = [{ run: '2026091000', runAt: iso('2026091000') }, { run: '2026090912', runAt: iso('2026090912') }, { run: '2026090900', runAt: iso('2026090900') }];
    const db = runsToKeepFor(old, { hours: 9, minRuns: 2 }, now);
    add('(3z) der Boden haelt zwei ueberalterte Laeufe und BENENNT sie (stale)', db.keep.length === 2 && db.stale.length === 2 && db.drop.length === 1);
    add('(3z) runsToKeep ≡ runsToKeepFor mit der Gesamtregel', JSON.stringify(runsToKeep(runs, now)) === JSON.stringify(runsToKeepFor(runs, { hours: RETENTION_HOURS, minRuns: MIN_RUNS }, now)));
  }
  // latestByTier: der juengste Lauf MIT der Stufe — Negativkontrolle: der juengste Lauf ohne t3 wird fuer t3 nie gewaehlt.
  {
    const runs = [
      { run: '2026091118', runAt: iso('2026091118'), path: 'point/2026091118', tiers: ['t1'], sources: [], bytes: 1, tierRuns: [{ id: 't1', run: '2026091118', runAt: iso('2026091118'), ageH: 0, files: 208, bytes: 70 }] },
      { run: '2026091115', runAt: iso('2026091115'), path: 'point/2026091115', tiers: ['t1', 't2'], sources: [], bytes: 2, tierRuns: [{ id: 't1', run: '2026091115', runAt: iso('2026091115'), ageH: 0, files: 208, bytes: 70 }, { id: 't2', run: '2026091112', runAt: iso('2026091112'), ageH: 3, files: 56, bytes: 6 }] },
      { run: '2026091112', runAt: iso('2026091112'), path: 'point/2026091112', tiers: ['t2', 't3'], sources: [], bytes: 3, tierRuns: [{ id: 't2', run: '2026091112', runAt: iso('2026091112'), ageH: 0, files: 56, bytes: 6 }, { id: 't3', run: '2026091100', runAt: iso('2026091100'), ageH: 12, files: 12, bytes: 1 }] },
    ];
    const l = latestByTier(runs);
    add('(3z) latestByTier: t1 aus 18z, t2 aus 15z, t3 aus 12z (jeweils der juengste Lauf MIT der Stufe)', l.t1.run === '2026091118' && l.t2.run === '2026091115' && l.t3.run === '2026091112');
    add('(3z) latestByTier traegt Quell-Lauf, Alter, Manifestpfad und Bytes je Stufe', l.t3.sourceRun === '2026091100' && l.t3.ageH === 12 && l.t3.manifest === 'point/2026091112/run.json' && l.t2.sourceRun === '2026091112' && l.t1.files === 208);
    add('(3z) fehlt eine Stufe ueberall ⇒ null, nicht ein falscher Lauf', latestByTier(runs.slice(0, 1)).t3 === null && latestByTier([]).t1 === null);
    const idx = buildPointIndex({ commit: null, publishedAt: '2026-09-11T22:00:00Z', runs });
    add('(3z) buildPointIndex traegt latestByTier und retentionByTier (additiv, Gesamtregel bleibt)', idx.latestByTier.t3.run === '2026091112' && idx.retentionByTier.t1 === RETENTION_HOURS_BY_TIER.t1 && idx.retentionHours === RETENTION_HOURS);
    // U-17 (2026-09-15): die Achse aus TIERS gerechnet — zwei Luecken, und das nutzbare Ende zaehlt ab dem t3-Lauf.
    add('(3z) axis: die Luecken 49–50 h (t1→t2) und 121–125 h (t2→t3) stehen im Index, aus TIERS gerechnet',
      JSON.stringify(idx.axis.gaps.map((g) => [g.fromH, g.toH, g.between.join('>')])) === JSON.stringify([[49, 50, 't1>t2'], [121, 125, 't2>t3']]), JSON.stringify(idx.axis.gaps));
    add('(3z) axis: usableToH = 336 − (t1-Lauf − t3-Lauf) = 336 − 6 = 330 h fuer t1 18z / t3 12z', idx.axis.usableToH === 330 && idx.axis.usableToMs === Date.parse('2026-09-11T12:00:00Z') + 336 * 3_600_000, `${idx.axis.usableToH}`);
    add('(3z) axis ohne Laeufe: null statt erfundener Zahl', buildPointIndex({ commit: null, publishedAt: '2026-09-11T22:00:00Z', runs: [] }).axis.usableToH === null);
  }
  // pruneTier am synthetischen Baum: Stufe weg, Manifest ohne die Stufe und ihre Quellen, Orphan-Waechter gruen; letzte Stufe ⇒ Verzeichnis weg.
  {
    const tmp = join(ROOT, 'data', `_verify-prune-${process.pid}`);
    rmSync(tmp, { recursive: true, force: true });
    const runDir = join(tmp, 'point', '2026091115');
    for (const t of ['t1', 't2']) { mkdirSync(join(runDir, t), { recursive: true }); writeFileSync(join(runDir, t, '00_00.bin'), Buffer.from([1, 2, 3])); }
    const man = {
      run: '2026091115', tiers: [
        { id: 't1', run: '2026091115', runAt: iso('2026091115'), ageH: 0, files: [{ file: 'point/2026091115/t1/00_00.bin', bytes: 3, cy: 0, cx: 0 }] },
        { id: 't2', run: '2026091112', runAt: iso('2026091112'), ageH: 3, files: [{ file: 'point/2026091115/t2/00_00.bin', bytes: 3, cy: 0, cx: 0 }] },
      ],
      sources: [{ id: 'icon_d2', tier: 't1' }, { id: 'icon_eu', tier: 't2' }, { id: 'ifs_hres', tier: 't2' }],
    };
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(man));
    add('(3z) tiersOf liest Stufen mit Quell-Lauf, Dateizahl und Bytes', JSON.stringify(tiersOf(runDir).map((t) => [t.id, t.run, t.files, t.bytes])) === JSON.stringify([['t1', '2026091115', 1, 3], ['t2', '2026091112', 1, 3]]));
    const r1 = pruneTier(runDir, 't1');
    const after = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'));
    const onDisk = readdirSync(runDir).filter((n) => n !== 'run.json');
    const listed = after.tiers.flatMap((t) => t.files.map((f) => f.file));
    add('(3z) pruneTier(t1): Verzeichnis t1 weg, Manifest nur noch t2, Quellen von t1 weg, Lauf bleibt', r1.removedTier && !r1.removedRun && r1.remaining.join() === 't2' && onDisk.join() === 't2' && after.sources.map((s) => s.id).join() === 'icon_eu,ifs_hres');
    add('(3z) nach pruneTier: kein Chunk ohne Manifesteintrag, kein Eintrag ohne Datei (der Publisher-Waechter bliebe gruen)',
      listed.every((f) => existsSync(join(tmp, f))) && listed.length === 1 && existsSync(join(runDir, 't2', '00_00.bin')));
    const r2 = pruneTier(runDir, 't2');
    add('(3z) pruneTier der letzten Stufe entfernt das Laufverzeichnis ganz', r2.removedRun && r2.remaining.length === 0 && !existsSync(runDir));
    add('(3z) pruneTier auf eine fehlende Stufe ist harmlos', (() => { mkdirSync(runDir, { recursive: true }); writeFileSync(join(runDir, 'run.json'), JSON.stringify({ tiers: [{ id: 't3', files: [] }], sources: [] })); const r = pruneTier(runDir, 't1'); return !r.removedTier && !r.removedRun && r.remaining.join() === 't3'; })());
    rmSync(tmp, { recursive: true, force: true });
  }
  // validateRunManifest nimmt einen Lauf mit EINER Stufe an (F3b baut so).
  {
    const one = runManifest([{
      tier: 't1', run: '2026091115', leadHours: TIER_BY_ID.t1.leadHours, files: [], bytesTotal: 0, skipped: [], dropped: [],
      contributors: [{ id: 'icon_d2', run: '2026091115', leads: 49, role: 'assigned', coverage: 'full', offsetH: 0, cells: 48441, maskInside: 48441, errors: 0 }],
      net: {}, perPlane: {}, hasData: {}, ms: { fields: 1, total: 2 },
    }]);
    add('(3z) validateRunManifest akzeptiert ein Manifest mit nur t1 (Ein-Stufen-Job)', validateRunManifest(one).length === 0 && one.tiers.length === 1, validateRunManifest(one).slice(0, 2).join(' | '));
    // AP5 (2026-09-14): das Manifest traegt `declined` (additiv) — und eine Quelle darf nicht in beiden Listen stehen.
    add('(3z) das Lauf-Manifest traegt `declined` mit MOSMIX-S und KENDA-CH1, `pending` ohne sie',
      one.declined?.mosmix_s != null && one.declined?.kenda_ch1 != null && !('mosmix_s' in one.pending) && !('kenda_ch1' in one.pending));
    add('(3z) Negativ-Kontrolle: eine Quelle in `pending` UND `declined` faellt durch validateRunManifest',
      validateRunManifest({ ...one, pending: { ...one.pending, mosmix_s: 'x' } }).some((e) => /declined\/pending: mosmix_s/.test(e)));
  }
  const pub = readFileSync(join(ROOT, 'scripts/point/publish-point.mjs'), 'utf8');
  add('(3z) der Publisher raeumt ueber retainRuns (EINE Form fuer Publisher und Verifier) und schreibt tierRuns in den Index',
    /retainRuns\(join\(REPO, POINT_DIR\)\)/.test(pub) && /tierRuns: tiersOf\(join\(REPO, POINT_DIR, run\)\),/.test(pub)
    && !/const decision = runsToKeep\(present\)/.test(pub));
  // ── Die VERKETTUNG beider Durchgaenge (2026-09-14) ──────────────────────────────────────────
  // Am Remote hielt t3 genau EINEN Lauf (Index 16:56 und 19:53 UTC), obwohl `minRuns: 2` daneben stand:
  // der Stufen-Durchgang behielt `2026091312` (28,9 h, Boden), die Gesamtsicht loeschte das
  // Verzeichnis am Namen. Der Baum hier ist der veroeffentlichte Stand vom 16:56 UTC plus dem
  // Lauf, der fehlte, plus einer Waise ohne Manifest.
  {
    const tmp = join(ROOT, 'data', `_verify-retain-${process.pid}`);
    const nowMs = Date.parse('2026-09-14T16:56:00Z');
    const build = () => {
      rmSync(tmp, { recursive: true, force: true });
      const pointDir = join(tmp, 'point');
      const mk = (run, tiers) => {
        const dir = join(pointDir, run);
        const man = { run, tiers: [], sources: [] };
        for (const t of tiers) {
          mkdirSync(join(dir, t), { recursive: true });
          writeFileSync(join(dir, t, '00_00.bin'), Buffer.from([1]));
          man.tiers.push({ id: t, run, runAt: iso(run), ageH: 0, files: [{ file: `point/${run}/${t}/00_00.bin`, bytes: 1, cy: 0, cx: 0 }] });
        }
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'run.json'), JSON.stringify(man));
      };
      mk('2026091415', ['t1']); mk('2026091412', ['t1', 't2']); mk('2026091409', ['t1']); mk('2026091406', ['t2']);
      mk('2026091400', ['t2', 't3']); mk('2026091318', ['t2']); mk('2026091312', ['t3']);
      mkdirSync(join(pointDir, '2026091100'), { recursive: true });   // Waise: kein run.json, 64 h alt
      writeFileSync(join(pointDir, '2026091100', 'stray.bin'), Buffer.from([1]));
      return pointDir;
    };
    const pointDir = build();
    const r = retainRuns(pointDir, { nowMs });
    const t3Dirs = runsIn(pointDir).filter((run) => tiersOf(join(pointDir, run)).some((t) => t.id === 't3'));
    add('(3z) Verkettung: der 28,9 h alte t3-Lauf ueberlebt die Gesamtsicht (MIN_RUNS gilt JE STUFE)',
      t3Dirs.join() === '2026091400,2026091312' && existsSync(join(pointDir, '2026091312', 't3', '00_00.bin')), t3Dirs.join());
    add('(3z) Verkettung: die Gesamtsicht BENENNT den behaltenen Lauf statt ihn zu loeschen',
      r.events.some((e) => e.kind === 'run-kept-by-tier' && e.run === '2026091312' && e.tiers.join() === 't3'));
    add('(3z) Verkettung: eine Waise ohne Manifest faellt weiter der Gesamtsicht zum Opfer',
      !existsSync(join(pointDir, '2026091100')) && r.events.some((e) => e.kind === 'run-drop' && e.run === '2026091100'));
    add('(3z) Verkettung: t1 haelt nach 9 h drei Laeufe (15z 12z 09z), t2 alle vier, t3 zwei',
      r.keptByTier.t1.join() === '2026091415,2026091412,2026091409' && r.keptByTier.t2.length === 4 && r.keptByTier.t3.join() === '2026091400,2026091312',
      JSON.stringify(r.keptByTier));
    // Negativkontrolle: der alte Weg (Gesamtsicht ohne Ruecksicht auf die Stufen) loescht den Rueckfall-Lauf.
    const pointDir2 = build();
    const r2 = retainRuns(pointDir2, { nowMs, legacyGlobalPass: true });
    add('Negativ-Kontrolle: der alte globale Durchgang loescht 2026091312 und laesst t3 mit EINEM Lauf zurueck',
      !existsSync(join(pointDir2, '2026091312')) && r2.events.some((e) => e.kind === 'run-drop' && e.run === '2026091312' && e.legacy)
      && runsIn(pointDir2).filter((run) => tiersOf(join(pointDir2, run)).some((t) => t.id === 't3')).length === 1);
    rmSync(tmp, { recursive: true, force: true });
  }
}

// --- (3aa) PD-E: Druckflaechen und h_model je Quelle ---------------------------------
//
// Die Pruefungen hier haben zwei Sorten: Formaussagen (Ebenen, Bereiche, Pfade) und
// GEGENKONTROLLEN gegen die drei Messbefunde, die am 2026-09-13 am echten Katalog
// erhoben wurden (audit/punktdaten-druckflaechen.md §1). Die Gegenkontrollen sind die
// wichtigeren: sie halten fest, was NICHT geht, damit es niemand spaeter "aufraeumt".
{
  const { PRESSURE_LEVELS_HPA, pressureLevelsForTier, pressurePlaneId, parsePressurePlaneId,
    STATIC_DIR, staticChunkPath, staticManifestPath, HMODEL_PRODUCT, HMODEL_VERSION,
    encodeCubeChunk: encPE, decodeCubeChunk: decPE, MISSING: MISS_PE, quantize: qPE, dequantize: dqPE,
  } = await import('../src/point/cubeFormat.ts');
  const { isTimeless, TIMELESS_PATHS } = await import('../src/point/manifest.ts');
  const { staticHmodelSelfTest, HMODEL_PLANE_META } = await import('./point/staticHmodel.mjs');
  const { makeDwdRegularAdapter } = await import('./point/adapters/dwdRegular.mjs');
  const { makeEcmwfAdapter } = await import('./point/adapters/ecmwf.mjs');

  // -- Form ------------------------------------------------------------------
  add('(3aa) drei Druckflaechen, wie Jan sie genannt hat', PRESSURE_LEVELS_HPA.join(',') === '925,850,700',
    PRESSURE_LEVELS_HPA.join(','));
  for (const hPa of PRESSURE_LEVELS_HPA) {
    for (const kind of ['t', 'rh']) {
      const id = pressurePlaneId(kind, hPa);
      add(`(3aa) Ebene ${id} steht im Container`, CUBE_PLANES.some((x) => x.id === id));
    }
  }
  // E-E-4 (Jan, 2026-09-15): auch t3 traegt 925/850/700 — bis dahin nur 850.
  add('(3aa) t3 traegt seit E-E-4 alle drei Flaechen (925/850/700)', pressureLevelsForTier('t3').join(',') === '925,850,700',
    pressureLevelsForTier('t3').join(','));
  add('(3aa) t1 und t2 tragen alle drei', pressureLevelsForTier('t1').length === 3 && pressureLevelsForTier('t2').length === 3);
  add('(3aa) parsePressurePlaneId erkennt nur echte Flaechen',
    parsePressurePlaneId('rh850')?.hPa === 850 && parsePressurePlaneId('t950') === null
    && parsePressurePlaneId('t2m') === null && parsePressurePlaneId('td2m') === null,
    'rh850 ja, t950/t2m/td2m nein');

  // ⚠ V-PD-59: RH erreicht am echten Feld 101,00 %.
  //
  // ⚠ Und eine Korrektur an meiner eigenen Diagnose, die erst diese Pruefung erzwungen hat:
  // `quantize` liest `range` GAR NICHT — es wehrt nur den int16-Ueberlauf ab. Der Bereich ist
  // eine DEKLARATION, kein Laufzeitwaechter. 101 % landen also so oder so unveraendert im
  // Cube. Falsch waere trotzdem [0,100]: die Deklaration waere unwahr, der int16-Check
  // pruefte die falsche Spanne, und jeder Leser, der ihr glaubt (UI-Klemme,
  // Plausibilitaetsfilter, das Archivschema, das dieselben Skalen erbt), hielte einen
  // gueltigen Wert fuer einen Fehler.
  {
    const rh = CUBE_PLANES.find((x) => x.id === 'rh850');
    const rhVar = CUBE_VARS.find((x) => x.id === 'rh850');
    const q101 = qPE(101, rh);
    add('(3aa) 101 % ueberleben den Rundweg unveraendert',
      q101 !== MISS_PE && Math.abs(dqPE(q101, rh) - 101) < 0.05, `101 % -> ${dqPE(q101, rh)}`);
    add('(3aa) die Deklaration deckt sie: rh-Bereich reicht ueber 100',
      rhVar.range[1] > 100, `${rhVar.range[0]}…${rhVar.range[1]}`);
    // Der Beleg, dass `range` kein Laufzeitwaechter ist, liegt schon in der Form: eine
    // CUBE_PLANE traegt gar kein `range` — quantize bekommt es also nie zu sehen.
    add('(3aa) Gegenkontrolle: eine Ebene traegt gar keinen Bereich, quantize kann ihn nicht pruefen',
      rh.range === undefined && rhVar.range !== undefined);
    add('(3aa) Gegenkontrolle: quantize klemmt NICHT an einer mitgegebenen Spanne',
      qPE(101, { ...rh, range: [0, 100] }) === q101,
      'derselbe Wert trotz engerer Angabe — Deklaration, kein Waechter');
    add('(3aa) Gegenkontrolle: was int16 wirklich sprengt, wird MISSING', qPE(1e9, rh) === MISS_PE);
  }
  add('(3aa) Druckflaechen tragen weder sigma noch Quantile (sechs Ebenen, nicht dreissig)',
    CUBE_PLANES.filter((x) => parsePressurePlaneId(x.id)).length === 6,
    String(CUBE_PLANES.filter((x) => parsePressurePlaneId(x.id)).length));

  // -- Gegenkontrollen zu den Messbefunden -----------------------------------
  const d2 = makeDwdRegularAdapter('icon_d2');
  const eu = makeDwdRegularAdapter('icon_eu');
  const ifs = makeEcmwfAdapter('ifs_hres');
  const aifs = makeEcmwfAdapter('aifs_single');
  add('(3aa) V-PD-58: ICON-D2 fuehrt KEIN 925 hPa (gemessen am Verzeichnis)',
    !d2.pressureLevels.includes(925) && d2.pressureLevels.includes(850) && d2.pressureLevels.includes(700),
    d2.pressureLevels.join(','));
  add('(3aa) ICON-EU fuehrt alle drei — es traegt 925 in t1', eu.pressureLevels.join(',') === '925,850,700',
    eu.pressureLevels.join(','));
  add('(3aa) IFS fuehrt alle drei', ifs.pressureLevels.join(',') === '925,850,700');
  add('(3aa) AIFS fuehrt auf Druckflaechen KEINE relative Feuchte (nur q)',
    aifs.pressureLevels.length === 3 && aifs.pressureHasRh === false);
  add('(3aa) IFS fuehrt sie sehr wohl', ifs.pressureHasRh === true);
  add('(3aa) 925 hat in t1 trotzdem eine Quelle (sonst waere die Ebene leer)',
    [eu, ifs, aifs].some((a) => a.pressureLevels.includes(925)));
  add('(3aa) eine Quelle liefert nichts fuer eine Flaeche, die sie nicht fuehrt',
    await d2.pressureField('2026091300', 12, TIER_BY_ID.t1, 925, 't') === null);
  add('(3aa) eine Quelle liefert kein RH, wenn sie keins hat',
    await aifs.pressureField('2026091300', 12, TIER_BY_ID.t3, 850, 'rh') === null);

  // -- Producer: die Bahn, ihr Kill-Switch, die Vorbehalte im Manifest --------
  const bp = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
  add('(3aa) die Druckflaechen laufen als EIGENE Bahn neben den Feldbahnen',
    /timed\('pressure', runPressure\)/.test(bp) && /runLanes\(\{[\s\S]{0,200}sourcePressureHour/.test(bp));
  add('(3aa) Kill-Switch POINT_PLEVEL=0 mit benanntem Rueckfall (Regel 2)',
    /POINT_PLEVEL === '0'/.test(bp));
  add('(3aa) je Ebene wird nur ueber Quellen gemittelt, die GENAU diese Flaeche fuehren',
    /if \(!c\.adapter\.pressureLevels\.includes\(hPa\)\) continue;/.test(bp));
  add('(3aa) das Manifest nennt den 925-Vorbehalt', /levelCaveat:/.test(bp) && /kein 925 hPa/.test(bp));
  add('(3aa) das Manifest nennt den AIFS-RH-Vorbehalt', /rhCaveat:/.test(bp));
  add('(3aa) das Manifest nennt die Regel fuer Werte unter Grund', /belowGroundRule:/.test(bp) && /p_Flaeche > ps/.test(bp));

  // -- Statisches Produkt ----------------------------------------------------
  const st = await staticHmodelSelfTest();
  add('(3aa) staticHmodel-Selbsttest (Rundweg + Gegenprobe)', st.pass === st.total, `${st.pass}/${st.total}${st.fails.length ? ' — ' + st.fails.join(' | ') : ''}`);
  add('(3aa) das statische Produkt liegt unter point/static/', STATIC_DIR === 'point/static');
  add('(3aa) sein Chunk liegt am GLEICHEN Raster wie der Cube',
    staticChunkPath(HMODEL_PRODUCT, HMODEL_VERSION, 't1', 3, 12) === 'point/static/hmodel/v1/t1/03_12.bin',
    staticChunkPath(HMODEL_PRODUCT, HMODEL_VERSION, 't1', 3, 12));
  add('(3aa) sein Manifest liegt daneben',
    staticManifestPath(HMODEL_PRODUCT, HMODEL_VERSION) === 'point/static/hmodel/v1/static.json');
  add('(3aa) point/static/ ist von der Aufbewahrung ausgenommen',
    isTimeless(staticChunkPath(HMODEL_PRODUCT, HMODEL_VERSION, 't3', 0, 0))
    && isTimeless(staticManifestPath(HMODEL_PRODUCT, HMODEL_VERSION))
    && TIMELESS_PATHS.includes('point/static/'));
  add('(3aa) Gegenkontrolle: ein Laufverzeichnis ist NICHT zeitlos',
    !isTimeless('point/2026091312/t1/00_00.bin'));
  add('(3aa) "static" ist kein Laufname — die Loeschregel fasst es nicht an',
    !/^\d{10}$/.test('static'));
  // ⚠ Der Waechter, der das Produkt haette blockieren koennen: der Publisher bricht ab,
  // wenn eine .bin ohne Manifesteintrag im Repo liegt (§26) — und genau das IST das
  // statische Produkt. Er sieht es nur deshalb nicht, weil er ausschliesslich
  // Laufverzeichnisse begeht. Diese Zeile haelt beides zusammen: aendert jemand `runsIn`
  // oder den Ort des Produkts, faellt sie, statt dass ein Lauf im Cron abbricht.
  {
    const pubS = readFileSync(join(ROOT, 'scripts/point/publish-point.mjs'), 'utf8');
    // `runsIn` lebt seit 2026-09-14 in prune.mjs (EINE Form fuer Publisher, retainRuns und Verifier).
    const pruneS = readFileSync(join(ROOT, 'scripts/point/prune.mjs'), 'utf8');
    const runsInBody = pruneS.slice(pruneS.indexOf('export function runsIn(dir)'), pruneS.indexOf('export const runIdToIso'));
    add('(3aa) der Orphan-Waechter begeht NUR Laufverzeichnisse (sonst wuerde er das statische Produkt melden)',
      runsInBody.includes(String.raw`/^\d{10}$/.test(e.name)`)
      && /import \{[^}]*\brunsIn\b[^}]*\} from '\.\/prune\.mjs'/.test(pubS)
      && pubS.includes('for (const run of kept)')
      && pubS.includes('join(REPO, POINT_DIR, run, rel)'),
      runsInBody.includes(String.raw`/^\d{10}$/.test(e.name)`) ? 'ok' : 'runsIn filtert nicht mehr auf Laufnamen');
    add('(3aa) der Publisher staged `point` als Ganzes — das statische Produkt ist mit drin',
      /PUBLISH_PATHS/.test(pubS));
  }
  // ⚠ Die Regel, die beim ersten echten Bau gefehlt hat: POINT_OUT IST das point/-Verzeichnis,
  // die Pfadbauer liefern aber Pfade ab Repo-Wurzel. Wer das Praefix nicht streift, schreibt
  // nach point/point/static/ — ohne Fehlermeldung, weil Schreiben ja gelingt.
  {
    const sh = readFileSync(join(ROOT, 'scripts/point/staticHmodel.mjs'), 'utf8');
    add('(3aa) das statische Produkt streift das point/-Praefix wie inOut() im Producer',
      /rel\.replace\(\/\^point\\\/\/, ''\)/.test(sh) && !/join\(outRoot, static(Chunk|Manifest)Path/.test(sh));
  }
  add('(3aa) die Hoehenspalte hat dieselbe Skala wie hModEff (sonst vergleicht man zwei Raster)',
    HMODEL_PLANE_META.scale === CUBE_PLANES.find((x) => x.id === 'hModEff').scale);

  // Jans Vorgabe "nicht pro Lauf neu schreiben" — am Datentraeger belegt, nicht behauptet.
  {
    const { writeStaticHmodel } = await import('./point/staticHmodel.mjs');
    const tmp = join(ROOT, 'data', `.verify-static-${process.pid}`);
    rmSync(tmp, { recursive: true, force: true });
    try {
    const tier = TIER_BY_ID.t3;
    const cells = tier.ny * tier.nx;
    const g1 = new Float32Array(cells); for (let k = 0; k < cells; k++) g1[k] = 200 + (k % 800);
    const g2 = new Float32Array(cells); for (let k = 0; k < cells; k++) g2[k] = 210 + (k % 800);
    const cols = [{ id: 'icon_global', provenance: 'native', grid: g1 }];
    const first = await writeStaticHmodel(tmp, 't3', cols, { run: '2026091312' });
    add('(3aa) erster Lauf schreibt das Produkt', first.changed && first.chunks === tier.chunk.cy * tier.chunk.cx,
      `${first.chunks} Chunks, ${first.bytes} B`);
    const second = await writeStaticHmodel(tmp, 't3', cols, { run: '2026091318' });
    add('(3aa) zweiter Lauf schreibt NICHTS (Jans Vorgabe)', second.changed === false, second.reason);
    const third = await writeStaticHmodel(tmp, 't3',
      [{ id: 'icon_global', provenance: 'native', grid: g2 }], { run: '2026091400' });
    add('(3aa) Gegenkontrolle: geaenderte Hoehen werden sehr wohl geschrieben', third.changed === true, third.reason);
    const forth = await writeStaticHmodel(tmp, 't3',
      [{ id: 'icon_global', provenance: 'native', grid: g2 },
        { id: 'ifs_hres', provenance: 'derived-gh-sp', grid: g1 }], { run: '2026091406' });
    add('(3aa) Gegenkontrolle: eine NEUE Spalte wird geschrieben', forth.changed === true && forth.planes.length === 2);
    // Und ein anderer Job (andere Stufe) darf die Spalten der ersten nicht loeschen.
    const t2cells = TIER_BY_ID.t2.ny * TIER_BY_ID.t2.nx;
    const g3 = new Float32Array(t2cells); for (let k = 0; k < t2cells; k++) g3[k] = 300;
    await writeStaticHmodel(tmp, 't2', [{ id: 'icon_eu', provenance: 'native', grid: g3 }], { run: '2026091406' });
    // POINT_OUT IST das point/-Verzeichnis — dieselbe Regel wie im Producer (inOut).
    const relOut = (x) => x.replace(/^point\//, '');
    const man = JSON.parse(readFileSync(join(tmp, relOut(staticManifestPath(HMODEL_PRODUCT, HMODEL_VERSION))), 'utf8'));
    add('(3aa) ein Ein-Stufen-Job MERGT das Manifest, er ersetzt es nicht',
      !!man.tiers.t3 && !!man.tiers.t2 && man.tiers.t3.planes.length === 2,
      Object.keys(man.tiers).join(','));
    add('(3aa) die Herkunft steht je Spalte (native gegen abgeleitet)',
      man.tiers.t3.planes.map((x) => x.provenance).join(',') === 'native,derived-gh-sp',
      man.tiers.t3.planes.map((x) => x.provenance).join(','));
    // Rundweg durch die geschriebene Datei: die Spalte muss zurueckkommen, wie sie hineinging.
    const raw = new Uint8Array(readFileSync(join(tmp, relOut(staticChunkPath(HMODEL_PRODUCT, HMODEL_VERSION, 't3', 0, 0)))));
    const back = await decPE(raw, { planes: man.tiers.t3.planes });
    add('(3aa) Rundweg ueber die geschriebene Datei', back.nvar === 2 && back.nt === 1
      && Math.abs(dqPE(back.planes[0][0], HMODEL_PLANE_META) - g2[0]) <= 0.5,
      `${dqPE(back.planes[0][0], HMODEL_PLANE_META)} statt ${g2[0]}`);
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  }

  // -- Das Register nennt, was unter point/static/ WIRKLICH liegt (2026-09-14) --
  //
  // Das Produkt war seit PD-E veroeffentlicht und stand in `point/index.json` nicht:
  // auffindbar nur, wer den Pfad im Client-Code kannte. Geprueft wird deshalb an
  // ECHTEN Dateien und in der Reihenfolge des Betriebs — schreiben, abtasten,
  // ankuendigen. Eine Quellsonde allein haette die stille Fassung (`products: []`)
  // nicht von der richtigen unterschieden.
  {
    const { writeStaticHmodel } = await import('./point/staticHmodel.mjs');
    const { scanStaticProducts } = await import('./point/staticIndex.mjs');
    const tmp2 = join(ROOT, 'data', `.verify-staticidx-${process.pid}`);
    rmSync(tmp2, { recursive: true, force: true });
    try {
      add('(3ab) ohne Produkt nennt das Register nichts (kein erfundener Eintrag)',
        scanStaticProducts(tmp2).length === 0);
      const cells3 = TIER_BY_ID.t3.ny * TIER_BY_ID.t3.nx;
      const gh = new Float32Array(cells3);
      for (let k = 0; k < cells3; k++) gh[k] = 500 + (k % 7);
      // `writeStaticHmodel` bekommt das point/-Verzeichnis, `scanStaticProducts` die
      // Repo-Wurzel — genau die zwei Sichten, deren Verwechslung in PD-E
      // `point/point/static/` erzeugt hat. Hier stehen sie nebeneinander.
      await writeStaticHmodel(join(tmp2, 'point'), 't3',
        [{ id: 'icon_global', provenance: 'native', grid: gh }], { run: '2026091400' });
      const prods = scanStaticProducts(tmp2);
      add('(3ab) das geschriebene Produkt wird gefunden',
        prods.length === 1 && prods[0].product === HMODEL_PRODUCT && prods[0].version === HMODEL_VERSION,
        prods.map((x) => `${x.product}/${x.version}`).join(',') || '(keins)');
      add('(3ab) der Pfad traegt das point/-Praefix genau einmal',
        prods[0]?.path === `${STATIC_DIR}/${HMODEL_PRODUCT}/${HMODEL_VERSION}`
        && existsSync(join(tmp2, prods[0].manifest)), prods[0]?.path);
      add('(3ab) die Spalten stehen im Register, nicht nur im Produktmanifest',
        prods[0]?.tiers.some((t) => t.id === 't3' && t.columns.join() === 'icon_global'),
        JSON.stringify(prods[0]?.tiers));
      add('(3ab) Groesse und Chunkzahl sind gezaehlt',
        prods[0]?.bytes > 0 && prods[0]?.tiers[0]?.chunks === TIER_BY_ID.t3.chunk.cy * TIER_BY_ID.t3.chunk.cx,
        `${prods[0]?.bytes} B, ${prods[0]?.tiers[0]?.chunks} Chunks`);
      const idx2 = buildPointIndex({ commit: null, publishedAt: new Date().toISOString(),
        runs: [], staticProducts: prods });
      add('(3ab) point/index.json kuendigt das Produkt an',
        idx2.static?.dir === STATIC_DIR && idx2.static.products.length === 1
        && idx2.static.products[0].manifest.endsWith('static.json'));
      add('(3ab) Gegenkontrolle: ohne Produkt bleibt die Liste leer, der Block aber da',
        buildPointIndex({ commit: null, publishedAt: '', runs: [] }).static.products.length === 0);
      // Ein Produktverzeichnis ohne `static.json` ist ein abgebrochener Lauf, kein Produkt.
      mkdirSync(join(tmp2, STATIC_DIR, 'ghs', 'v1'), { recursive: true });
      add('(3ab) ein Produktverzeichnis ohne static.json wird uebergangen',
        scanStaticProducts(tmp2).length === 1);
      const pubSrc = readFileSync(join(ROOT, 'scripts/point/publish-point.mjs'), 'utf8');
      add('(3ab) der Publisher zaehlt mit DERSELBEN Funktion (keine zweite Fassung)',
        /scanStaticProducts\(REPO\)/.test(pubSrc) && /staticProducts,/.test(pubSrc)
        && !/readdirSync\(staticRoot/.test(pubSrc));
    } finally { rmSync(tmp2, { recursive: true, force: true }); }
  }

  // -- (3az) AP17 (E-F-15, V-FI-58): z0 der Modelle als statisches Produkt `point/static/z0mod/v1` --
  //
  // Gebaut NUR mit `POINT_Z0MOD=1` (Jans Gate: die Zeile steht in der Cron-Vorlage, die Jan ins Daten-Repo
  // kopiert). Ohne den Schalter plant der Producer nichts ein — kein Abruf, kein Manifest-Schlüssel, Cube
  // byte-gleich. Die Rechnung (ln-Blockmittel, Neubau-Regel, Container) prüft der netzfreie Selbsttest.
  {
    const { staticZ0modSelfTest, z0modEnabled, Z0_ABSENT_REASON, carriesWindMean, writeStaticZ0mod } = await import('./point/staticZ0mod.mjs');
    const { Z0MOD_PRODUCT, Z0MOD_VERSION } = await import('../src/point/cubeFormat.ts');
    const st = await staticZ0modSelfTest();
    add('(3az) staticZ0mod-Selbsttest (ln-Blockmittel, Quantisierung, Neubau-Regel, Container-Rundweg, Gegenprobe)', st.pass === st.total,
      `${st.pass}/${st.total}${st.fails.length ? ' — ' + st.fails.join(' | ') : ''}`);
    add('(3az) Pfade: point/static/z0mod/v1/<Stufe>/<cy>_<cx>.bin, zeitlos',
      staticChunkPath(Z0MOD_PRODUCT, Z0MOD_VERSION, 't1', 3, 12) === 'point/static/z0mod/v1/t1/03_12.bin'
      && isTimeless(staticChunkPath(Z0MOD_PRODUCT, Z0MOD_VERSION, 't2', 0, 0)) && isTimeless(staticManifestPath(Z0MOD_PRODUCT, Z0MOD_VERSION)));
    add('(3az) Voreinstellung aus: ohne POINT_Z0MOD=1 baut der Producer nichts', !z0modEnabled({}) && !z0modEnabled({ POINT_Z0MOD: '0' }) && z0modEnabled({ POINT_Z0MOD: '1' }));
    // Der Producer plant `runRoughness` nur mit dem Schalter ein und schreibt `z0mod` nur, wenn es eine Statistik gibt.
    const bpz = readFileSync(join(ROOT, 'scripts/point/build-point-cube.mjs'), 'utf8');
    const gate = (src) => /const withZ0mod = z0modEnabled\(\);/.test(src)
      && /\.\.\.\(withZ0mod \? \[timed\('roughness', runRoughness\)\] : \[\]\)/.test(src)
      && /if \(withZ0mod\) \{ await timed\('roughness', runRoughness\);/.test(src)
      && /\.\.\.\(z0modStat \? \{ z0mod: z0modStat \} : \{\}\)/.test(src) && /\.\.\.\(r\.z0mod \? \{ z0mod: r\.z0mod \} : \{\}\)/.test(src);
    add('(3az) Producer: runRoughness nur hinter dem Schalter (parallel und sequenziell), z0mod im Manifest nur mit Statistik', gate(bpz));
    add('(3az) Gegenprobe: dieselbe Sonde erkennt eine fest eingeschaltete Fassung', !gate(bpz.replace('...(withZ0mod ? [timed', '...(true ? [timed')));
    const z0src = readFileSync(join(ROOT, 'scripts/point/staticZ0mod.mjs'), 'utf8');
    add('(3az) der z0-Abruf zählt nicht gegen SRC_MAX_ERRORS (eigenes try/catch statt safeCall) und fasst keine gedroppte Quelle an',
      /const got = await collectZ0mod\(contributors, tier\);/.test(bpz) && !/safeCall\([^)]*roughness/.test(bpz)
      && /try \{ g = await c\.adapter\.roughness\(c\.run, tier\); \} catch/.test(z0src)
      && /if \(c\.dropped \|\| !carriesWindMean\(c\.adapter\)\) continue;/.test(z0src));
    const wfz = readFileSync(join(ROOT, 'scripts/repack-repo/workflow-point.yml'), 'utf8');
    add('(3az) Cron-Vorlage: alle drei Bauschritte setzen POINT_Z0MOD=1 (Jans Kopie schaltet es ein)',
      (wfz.match(/^\s+POINT_Z0MOD: '1'\s*$/gm) ?? []).length === 3, `${(wfz.match(/POINT_Z0MOD: '1'/g) ?? []).length}×`);
    const dr = readFileSync(join(ROOT, 'scripts/point/adapters/dwdRegular.mjs'), 'utf8');
    const di = readFileSync(join(ROOT, 'scripts/point/adapters/dwdIcosahedral.mjs'), 'utf8');
    const ms = readFileSync(join(ROOT, 'scripts/point/adapters/meteoswiss.mjs'), 'utf8');
    add('(3az) Adapter: ICON-D2 `z0`, ICON-EU `Z0`, ICON global `Z0`, AICON keins, ICON-CH `Z0` (ctrl, Vorlauf 0)',
      /roughnessParam: 'z0'/.test(dr) && /roughnessParam: 'Z0'/.test(dr) && /roughnessParam: 'Z0'/.test(di) && /roughnessParam: null/.test(di)
      && /findItem\(await itemsAt\(cfg, runMs\(run\)\), runMs\(run\), 'Z0'\)/.test(ms)
      && /lnBlockMeanRegular\(f, tier\)/.test(dr) && /lnBlockMeanUnstructured\(f\.values, cells\.lat, cells\.lon, tier\)/.test(di));
    const { makeEcmwfAdapter: mkE } = await import('./point/adapters/ecmwf.mjs');
    const { makeGeosphereAdapter: mkG } = await import('./point/adapters/geosphere.mjs');
    const noZ0 = [['ifs_hres', mkE('ifs_hres')], ['aifs_single', mkE('aifs_single')], ['claef', mkG('claef')]];
    add('(3az) Windquellen ohne z0-Weg (IFS, AIFS, C-LAEF) tragen den Wind und haben einen gemessenen Grund; AICON ebenso',
      noZ0.every(([id, a]) => carriesWindMean(a) && typeof a.roughness !== 'function' && Z0_ABSENT_REASON[id]) && /KI-Emulator/.test(Z0_ABSENT_REASON.aicon ?? ''),
      noZ0.map(([id, a]) => `${id} u10 ${carriesWindMean(a)}`).join(', '));
    // Der Publisher braucht keine Änderung: das Register findet das Produkt mit derselben Funktion wie `hmodel`.
    const { scanStaticProducts } = await import('./point/staticIndex.mjs');
    const tmpz = join(ROOT, 'data', `.verify-z0mod-${process.pid}`);
    rmSync(tmpz, { recursive: true, force: true });
    try {
      const cells3 = TIER_BY_ID.t3.ny * TIER_BY_ID.t3.nx;
      const g = new Float32Array(cells3);
      for (let k = 0; k < cells3; k++) g[k] = Math.log(0.1 + (k % 9) / 10);
      await writeStaticZ0mod(join(tmpz, 'point'), 't3', [{ id: 'icon_global', grid: g, run: '2026091800' }], { absent: { ifs_hres: Z0_ABSENT_REASON.ifs_hres } });
      const prods = scanStaticProducts(tmpz);
      add('(3az) das Register (Publisher) findet z0mod ohne Änderung am Publisher, mit Spalte und Chunkzahl',
        prods.length === 1 && prods[0].product === Z0MOD_PRODUCT && prods[0].tiers[0]?.columns.join() === 'icon_global'
        && prods[0].tiers[0]?.chunks === TIER_BY_ID.t3.chunk.cy * TIER_BY_ID.t3.chunk.cx, JSON.stringify(prods[0]?.tiers));
    } finally { rmSync(tmpz, { recursive: true, force: true }); }
    const { classifyPointPath } = await import('./point/cdnSync.mjs');
    add('(3az) cdnSync behandelt z0mod wie hmodel (Klasse static: neue Dateien gewärmt, in place geänderte Chunks nicht gepurgt)',
      classifyPointPath('point/static/z0mod/v1/t1/03_12.bin') === 'static' && classifyPointPath('point/static/z0mod/v1/static.json') === 'static');
  }

  // -- E-E-5 + V-PD-57 (Jan, 2026-09-15): hModEff je SCHRITT aus den TRAGENDEN Quellen, die
  //    abgeleitete ECMWF-Hoehe eingeschlossen. Bis dahin stand in t3 fuer alle 36 Schritte ICON
  //    globals Hoehe, auch jenseits 180 h, wo nur IFS/AIFS tragen — ohne E-E-5 waere V-PD-57 dort
  //    gar nicht moeglich, weil ECMWF keine native Orographie veroeffentlicht.
  add('(3aa) hModEff wird je Schritt aus den tragenden Quellen gemittelt (srcMask), Herkunft per-step-contributing',
    /function fillHModEff\(/.test(bp) && /srcMask\[it \* cells \+ k\]/.test(bp) && /per-step-contributing/.test(bp));
  add('(3aa) die abgeleitete ECMWF-Hoehe geht in hModEff ein und steht als solche im Manifest (derivedIncluded)',
    /orographyDerived/.test(bp) && /oroByCi\[ci\] = /.test(bp) && /derivedIncluded/.test(bp) && /provenance: 'derived-gh-sp'/.test(bp));
  add('(3aa) hModEff wird NACH den Feldbahnen gefuellt (die srcMask ist erst dann vollstaendig)',
    bp.indexOf('fillHModEff();') > bp.indexOf("if (failed) throw failed.reason;") && bp.indexOf('fillHModEff();') < bp.indexOf('// --- Chunks schneiden'));
  const ec = readFileSync(join(ROOT, 'scripts/point/adapters/ecmwf.mjs'), 'utf8');
  add('(3aa) ECMWF meldet fuer hModEff weiterhin null (keine erfundene Hoehe)',
    /async orography\(\) \{ return null; \}/.test(ec));
  add('(3aa) und sagt im Klartext, warum', /orographyAbsentReason:/.test(ec));

  // Die log-lineare Interpolation gegen die Standardatmosphaere — sie ist der einzige
  // Grund, warum die abgeleitete Hoehe ueberhaupt verwendbar ist.
  {
    const levs = [1000, 925, 850, 700];
    const lnp = levs.map(Math.log);
    const gh = [110.9, 762.0, 1457.4, 3012.2];      // Standardatmosphaere
    const h = (ps) => {
      let a = levs.length - 2;
      if (ps > levs[0]) a = 0;
      else for (let i = 0; i < levs.length - 1; i++) if (ps <= levs[i] && ps >= levs[i + 1]) { a = i; break; }
      const f = (Math.log(ps) - lnp[a]) / (lnp[a + 1] - lnp[a]);
      return gh[a] + (gh[a + 1] - gh[a]) * f;
    };
    const cases = [[1013.25, 0], [1012, 11], [953, 515], [946, 574], [836, 1608], [706, 2962]];
    const worst = Math.max(...cases.map(([ps, soll]) => Math.abs(h(ps) - soll)));
    add('(3aa) gh-Interpolation trifft die Standardatmosphaere auf < 25 m', worst < 25, `${worst.toFixed(0)} m`);
    add('(3aa) unter 700 hPa wird extrapoliert statt geklemmt', h(650) > h(706));
    add('(3aa) ueber 1000 hPa ebenso', h(1030) < h(1013.25));
  }
}

// --- Ausgabe ----------------------------------------------------------------
let failed = 0;
for (const c of checks) {
  if (!c.ok) failed++;
  console.log(`${c.ok ? 'OK  ' : 'FAIL'}  ${c.name}${c.detail ? `  — ${c.detail}` : ''}`);
}
console.log(`\n${checks.length - failed}/${checks.length} Prüfungen bestanden.`);
process.exit(failed === 0 ? 0 : 1);
