/**
 * verify-punktarchiv.mjs — Gate GPA1 (PA1), netzfrei.
 *
 *   npm run verify:punktarchiv
 *
 * Prüft die Form des Punktarchivs, bevor ein Byte davon gepusht wird: Schema-Rundweg,
 * Skalen und Sentinel, Lead-Raster gegen die Cube-Achse, Punktliste (eindeutig, DACH, DEM
 * endlich), Merge-Idempotenz, As-of-Wächter mit Negativkontrolle, Node-Shim, und die
 * Workflow-Vorlage (Slot nach dem letzten t1-Bau, eigene Concurrency-Gruppe, kein
 * Force-Push, kein Push aus dem Sammler selbst).
 */
import { readFileSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { punktarchivSelfTest, tierForLead, LIVE_SCALES, TRUTH_SCALES, SENTINEL, encodeValue, ARCHIVE_SCHEMA, ARCHIVE_SCHEMAS_READABLE } from './punktarchiv/lib/punktarchiv.mjs';
import { truthSelfTest } from './punktarchiv/lib/truth.mjs';
import { nodeShimsSelfTest } from './punktarchiv/lib/nodeShims.mjs';
import { pointsSelfTest, selectPoints, countryOfWmo, inCubeBox, COLOCATE, DACH, PROFILE_OF } from './punktarchiv/points.mjs';
import { extraSelfTest, EXTRA_KIND, SAME_SITE } from './punktarchiv/points-extra.mjs';
import { LIVE_BUDGET_MS, TRUTH_BUDGET_MS, INCA_BUDGET_MS, truthDueMs, smnDayStart, mapUntil, withRetry } from './punktarchiv/lib/budget.mjs';
import { TIERS, CUBE_STEP_COUNT } from '../src/point/cubeFormat.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, total = 0;
const add = (name, ok, detail) => { total++; if (ok) passed++; console.log(`${ok ? 'OK  ' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };
const suite = (label, r) => { for (const c of r.checks) add(`(${label}) ${c.name}`, c.ok, c.detail); };

// (1) Bibliothek, Wahrheit, Punkte, Shim — die Selbsttests der Module.
{
  const tmp = join(ROOT, 'data', `_verify-punktarchiv-${process.pid}`);
  rmSync(tmp, { recursive: true, force: true });
  suite('lib', punktarchivSelfTest(tmp));
  rmSync(tmp, { recursive: true, force: true });
  suite('truth', truthSelfTest());
  suite('points', pointsSelfTest());
  suite('extra', extraSelfTest());
  suite('shim', await nodeShimsSelfTest());
}

// (2) Lead-Raster: die Archiv-Achse ist GENAU die Cube-Achse — abgeleitet aus TIERS, nicht abgeschrieben.
{
  const fromTiers = new Map();
  for (const t of TIERS) for (const h of t.leadHours) fromTiers.set(h, t.id);
  let agree = 0, disagree = [];
  for (let h = 0; h <= 340; h++) {
    const a = tierForLead(h), b = fromTiers.get(h) ?? null;
    if (a === b) agree++; else disagree.push(`${h}:${a}≠${b}`);
  }
  add('(2) tierForLead stimmt an allen 341 Stunden mit TIERS[].leadHours überein', disagree.length === 0, disagree.slice(0, 5).join(' '));
  add('(2) die Achse hat CUBE_STEP_COUNT belegte Stunden und die zwei bekannten Lücken (49–50, 121–125)',
    [...fromTiers.keys()].length === CUBE_STEP_COUNT && tierForLead(49) === null && tierForLead(50) === null && tierForLead(121) === null && tierForLead(125) === null, `${fromTiers.size}`);
}

// (3) Skalen: kein Sentinel-Zusammenstoß, jede Live- und Wahrheits-Spalte hat Skala, Versatz, Einheit.
{
  const all = [...Object.entries(LIVE_SCALES), ...Object.entries(TRUTH_SCALES)];
  add('(3) jede Skala trägt scale > 0, offset und unit', all.every(([, s]) => s.scale > 0 && Number.isFinite(s.offset) && typeof s.unit === 'string'), `${all.length} Spalten`);
  add('(3) der größte plausible Wert je Spalte bleibt unter dem Sentinel-Betrag (kein stilles Klemmen)',
    encodeValue(60, LIVE_SCALES.temperature) < 32767 && encodeValue(1100, TRUTH_SCALES.p) < 32767 && encodeValue(100, LIVE_SCALES.precipitation) < 32767);
  add('(3) Sentinel ist -32768 wie im Cube (MISSING); Schema 5 (PA5), Schema 1–4 bleiben lesbar', SENTINEL === -32768 && ARCHIVE_SCHEMA === 5 && [1, 2, 3, 4, 5].every((n) => ARCHIVE_SCHEMAS_READABLE.includes(n)));
  add('(3) PA4: ps (Stationsdruck) neben p (reduziert) in TRUTH_SCALES, gleiche Skala', TRUTH_SCALES.ps?.scale === TRUTH_SCALES.p.scale);
}

// (4) Die materialisierte Punktliste (falls gebaut): eindeutig, DACH, in der Box, DEM endlich.
{
  const p = join(ROOT, 'scripts/punktarchiv/points.json');
  if (existsSync(p)) {
    const doc = JSON.parse(readFileSync(p, 'utf8'));
    const ids = doc.points.map((x) => x.id);
    const cnt = (k) => doc.points.filter((x) => x.country === k).length;
    add('(4) points.json: Schema 1, gebaut mit Datum, Zählwerte je Land summieren sich zur Punktzahl', doc.schema === 1 && doc.kind === 'punktarchiv/points' && !!doc.builtAt
      && Object.values(doc.counts.byCountry).reduce((a, b) => a + b, 0) === doc.points.length && Object.entries(doc.counts.byCountry).every(([k, v]) => cnt(k) === v),
      `${doc.points.length} Punkte (${Object.entries(doc.counts.byCountry).map(([k, v]) => `${k} ${v}`).join(' · ')})`);
    add('(4) points.json: Kennungen eindeutig', new Set(ids).size === ids.length);
    add('(4) points.json: Positionen eindeutig (3 Dezimalen)', new Set(doc.points.map((x) => `${x.lat.toFixed(3)}/${x.lon.toFixed(3)}`)).size === ids.length);
    // Land: ohne Netzpaar aus dem WMO-BEREICH der Kennung (nicht dem Block — PA1 nannte Prag „AT"); mit Netzpaar aus dem Netz (TAWES ⇒ AT, SMN ⇒ CH/LI).
    add('(4) points.json: jeder Punkt liegt in der Cube-Box; Land aus dem WMO-Bereich bzw. aus dem Netz der Messstelle', doc.points.every((x) => inCubeBox(x.lat, x.lon)
      && (x.mosmix ? (x.truth.tawes ? x.country === 'AT' : x.truth.smn ? ['CH', 'LI'].includes(x.country) : false) : countryOfWmo(x.id) === x.country)));
    add('(4) points.json: jeder Punkt hat eine endliche DEM-Höhe', doc.points.every((x) => Number.isFinite(x.demM)));
    // PA3: eine POI-Datei ohne einen Messwert ist keine Wahrheit — beim Bau gesondet, die Leeren gezählt.
    add('(4) PA3: die Liste wurde mit POI-Sonde gebaut (leere POI-Dateien gezählt und ausgeschlossen); profileWhy steht in der Datei',
      doc.from.poiProbe != null && Number.isInteger(doc.counts.poiEmpty) && typeof doc.profileWhy === 'string' && /E-F-11/.test(doc.profileWhy),
      doc.from.poiProbe ? `${doc.from.poiProbe.readable}/${doc.from.poiProbe.candidates} lesbar · leer: ${doc.from.poiProbe.empty.join(', ') || '—'}` : 'keine Sonde');
    add('(4) points.json: jeder Punkt hat mindestens eine Wahrheit; TAWES nur in AT, SMN nur in CH/LI; Punkte ohne POI tragen ein Katalog-Paar (mosmix)',
      doc.points.every((x) => (x.truth.poi === true || x.truth.tawes || x.truth.smn) && (!x.truth.tawes || x.country === 'AT') && (!x.truth.smn || ['CH', 'LI'].includes(x.country)) && (x.truth.poi === true || !!x.mosmix)),
      `POI ${doc.counts.withPoi} · TAWES ${doc.counts.withTawes} · SMN ${doc.counts.withSmn} · nur Netz ${doc.counts.networkOnly}`);
    add('(4) points.json: DEM und Punkthöhe weichen im Median < 100 m ab (Verortung)', (() => {
      const d = doc.points.map((x) => Math.abs(x.demM - x.elev)).sort((a, b) => a - b);
      return d.length ? d[Math.floor(d.length / 2)] < 100 : false;
    })());
    // PA2 (§9.3): DE unverändert, Nachbarn getrennt, AT/CH-Dichte, Paar-Grenzen.
    const de = doc.points.filter((x) => x.country === 'DE');
    add('(4) PA2: DE unverändert — nur POI, Katalogposition (kein mosmix-Feld), Profil DE, WMO 10000–10999', de.length > 0 && de.every((x) => x.truth.poi === true && !x.truth.tawes && !x.truth.smn && !x.mosmix && x.profile === 'DE' && countryOfWmo(x.id) === 'DE'), `${de.length} Punkte`);
    const nb = doc.points.filter((x) => !DACH.includes(x.country));
    add('(4) PA2/E-F-11: Nachbarn (CZ/SK/DK/NL/BE/LU) nur mit POI, ohne Netz; Profil CZ/SK ⇒ AT, DK/NL/BE/LU ⇒ DE (seit 17.09.), LI ⇒ CH',
      nb.every((x) => x.truth.poi === true && !x.truth.tawes && !x.truth.smn && x.profile === PROFILE_OF[x.country] && x.profile === (x.id.startsWith('11') ? 'AT' : 'DE'))
      && doc.points.filter((x) => x.country === 'LI').every((x) => x.profile === 'CH') && /E-F-11/.test(doc.profileWhy ?? ''), `${nb.length} Punkte`);
    add('(4) PA2 (GPA2/E-F-9): ≥ 60 AT-Punkte mit TAWES und ≥ 40 CH-Punkte mit SMN — mindestens die DE-Dichte (208 Punkte auf 357 000 km² ⇒ AT 49, CH 24)',
      doc.points.filter((x) => x.country === 'AT' && x.truth.tawes).length >= 60 && doc.points.filter((x) => x.country === 'CH' && x.truth.smn).length >= 40,
      `AT ${doc.points.filter((x) => x.country === 'AT' && x.truth.tawes).length} · CH ${doc.points.filter((x) => x.country === 'CH' && x.truth.smn).length}`);
    const pairs = doc.points.filter((x) => x.mosmix);
    add(`(4) PA2: jedes Katalog-Paar hält die gemessenen Grenzen (gleiche Kennung ≤ ${COLOCATE.idMaxKm} km, sonst ≤ ${COLOCATE.maxKm} km, |Δz| ≤ ${COLOCATE.maxDzM} m) und nennt die Katalogstation mit ihrer Kennung`,
      pairs.length > 0 && pairs.every((x) => x.mosmix.id === x.id && Math.abs(x.mosmix.dzM) <= COLOCATE.maxDzM && x.mosmix.distanceKm <= (x.mosmix.match === 'id' ? COLOCATE.idMaxKm : COLOCATE.maxKm)),
      `${pairs.length} Paare (id ${pairs.filter((x) => x.mosmix.match === 'id').length} · Ort ${pairs.filter((x) => x.mosmix.match === 'colocated').length})`);
    const netIds = doc.points.flatMap((x) => [x.truth.tawes && `tawes:${x.truth.tawes}`, x.truth.smn && `smn:${x.truth.smn}`].filter(Boolean));
    add('(4) PA2: keine TAWES- oder SMN-Station trägt zwei Punkte', new Set(netIds).size === netIds.length, `${netIds.length} Netzstationen`);

    // Negativkontrollen an der reinen Auswahl.
    const sel = selectPoints([...doc.points.slice(0, 3), doc.points[0], { id: '10001', name: 'ROM', lat: 41.9, lon: 12.5, elev: 20 }], new Set([...ids, '10001']));
    add('(4) Negativkontrolle: Duplikat und Punkt außerhalb der Box fallen aus der Auswahl', sel.points.length === 3 && sel.dropped.dupId === 1 && sel.dropped.outsideBox === 1);
    const pa2 = doc.points.find((x) => x.mosmix && !x.truth.poi && x.truth.tawes);
    if (pa2) {
      const cat = { id: pa2.mosmix.id, name: pa2.mosmix.name, lat: pa2.mosmix.lat, lon: pa2.mosmix.lon, elev: pa2.mosmix.elev };
      const netSt = { net: 'tawes', id: pa2.truth.tawes, wmo: pa2.wmo, name: pa2.name, country: 'AT', lat: pa2.lat, lon: pa2.lon, h: pa2.elev };
      const ok = selectPoints([cat], new Set(), { networkStations: [netSt] });
      add(`(4) Gegenprobe: ${pa2.id} ${pa2.mosmix.name} wird aus Katalogstation + TAWES ${pa2.truth.tawes} ohne POI wieder ausgewählt, an der Messstelle`, ok.points.length === 1 && ok.points[0].lat === pa2.lat && ok.points[0].truth.tawes === pa2.truth.tawes);
      const noTruth = selectPoints([cat], new Set(), {});
      add('(4) Negativkontrolle: dieselbe Station ohne Netzstation und ohne POI ⇒ keine Wahrheit ⇒ verworfen', noTruth.points.length === 0 && noTruth.dropped.noTruth === 1);
      const high = selectPoints([cat], new Set(), { networkStations: [{ ...netSt, h: pa2.mosmix.elev + COLOCATE.maxDzM + 10 }] });
      add(`(4) Negativkontrolle: Netzstation ${COLOCATE.maxDzM + 10} m über der Katalogstation ⇒ kein Paar ⇒ verworfen (Murau/Stolzalpe-Fall)`, high.points.length === 0 && high.dropped.colocateDz === 1);
      const far = selectPoints([cat], new Set(), { networkStations: [{ ...netSt, wmo: null, lat: pa2.mosmix.lat + 0.03 }] });
      add(`(4) Negativkontrolle: andere Kennung ${(0.03 * 111.2).toFixed(1)} km neben der Katalogstation (> ${COLOCATE.maxKm} km) ⇒ kein Paar ⇒ verworfen`, far.points.length === 0);
      const outside = selectPoints([{ ...cat, lat: 44.9 }], new Set(), { networkStations: [{ ...netSt, lat: 44.9 }] });
      add('(4) Negativkontrolle: dasselbe Paar außerhalb der Cube-Box ⇒ verworfen', outside.points.length === 0 && outside.dropped.outsideBox === 1);
      const dupPos = selectPoints([cat, { id: '10002', name: 'GLEICHE MESSSTELLE', lat: pa2.lat, lon: pa2.lon, elev: pa2.elev }], new Set(['10002']), { networkStations: [netSt] });
      add('(4) Negativkontrolle: eine zweite Station an derselben Position (3 Dezimalen) ⇒ verworfen', dupPos.points.length === 1 && dupPos.dropped.dupPos === 1);
    } else add('(4) PA2: points.json enthält einen AT-Punkt nur mit TAWES (für die Gegenprobe)', false);
  } else {
    console.log('  ⚠ scripts/punktarchiv/points.json nicht gebaut — Punktlisten-Prüfungen uebersprungen (npm run punktarchiv:points)');
  }
}

// (5) Der Sammler pusht nie und importiert den Publisher nicht.
{
  const src = readFileSync(join(ROOT, 'scripts/punktarchiv/collect.mjs'), 'utf8');
  add('(5) collect.mjs ruft kein git push/commit auf und importiert publish-point.mjs nicht', !/git\s+(push|commit)/.test(src) && !/publish-point/.test(src));
  add('(5) collect.mjs liest BEIDE Pfade: src/point/client UND getPointForecast', /point\/client\/cubePoint\.ts/.test(src) && /getPointForecast/.test(src));
  add('(5) collect.mjs installiert den Node-Shim VOR dem Import des Live-Pfads', src.indexOf('installNodeShims()') < src.indexOf("from '../../src/pointForecast/pointForecast.ts'"));
  add('(5) collect.mjs benennt die Grenzen des Live-Pfads (Radar, DEM-Shim, UV-Umschreibung, GFS-Schwanz) als caveats', /KEIN Radar-Nowcast/.test(src) && /nodeShims/.test(src) && /_dwd_opendata/.test(src) && /GFS-Schwanz/.test(src));
  add('(5) collect.mjs serialisiert über serialiseSlot (As-of-Wächter) und schreibt über mergeSlot (append-only)', /serialiseSlot\(slot\)/.test(src) && /mergeSlot\(outRoot/.test(src));
  add('(5) PA2: das Stationsprodukt kommt über die Katalogkennung (mosmix.id), nicht über die Nähe', /p\.mosmix\?\.id \?\? p\.id/.test(src) && !/nearestStations\(/.test(src));
  add('(5) PA2: POI wird nur für Punkte mit POI-Datei abgefragt; der Live-Pfad bekommt das Länderprofil', /truth\?\.poi !== false/.test(src) && /country: p\.profile \?\? p\.country/.test(src));
  add('(5) PA2: TAWES/SMN tragen rr1h aus den 10-min-Werten (tenMinColumns) und benennen es als die mit POI vergleichbare Größe', /tenMinColumns\(/.test(src) && /rr1h \(PA2\)/.test(src) && TRUTH_SCALES.rr1h?.unit === 'mm');
  // PA3 (§9.12) — die Befunde des Experten, je einer als Textanker an der Ursache:
  add('(5) PA3: der Plan bekommt die STATIONSHÖHE als Punkthöhe (elevationM: p.elev), nicht das DEM-Pixel', /elevationM: p\.elev,/.test(src) && !/elevationM: p\.demM/.test(src));
  add('(5) PA3: der Plan beginnt auf dem nächsten 6-h-Raster (00/06/12/18 UTC — alle Stufen auf ihrem Gitter), nicht auf der Slot-Minute', /Math\.ceil\(slotAtMs \/ \(stepH \* H\)\) \* stepH \* H/.test(src));
  add('(5) PA3: das Wahrheitsfenster beginnt am Stundenboden von Slot − 24 h (die 23-UTC-Stunde geht nicht mehr verloren)', /Math\.floor\(\(slotAtMs - 24 \* H\) \/ H\) \* H/.test(src));
  add('(5) PA3: TAWES/SMN kommen aus den eigenen 10-min-Spalten (tenMinHourStamps), nicht mehr über die App-Leser', /tenMinHourStamps\(/.test(src) && !/fetchTawesHistory|fetchSmnHistory|hourMapSeries/.test(src));
  add('(5) PA3: Cube-Stufen tragen ageAtSlotH und publishLagH (kein kopiertes ageH), stepsCoverage statt coverage, skipped/pending/declined und die zugeordneten, aber fehlenden Quellen',
    /ageAtSlotH:/.test(src) && /publishLagH: lb\.ageH/.test(src) && /stepsCoverage: s\.coverage/.test(src) && !/ageH: lb\.ageH/.test(src) && /skipped: manifest\.skipped/.test(src) && /assignedButAbsent\(/.test(src));
  add('(5) PA3: Nowcast — ein Slot je Quelle (findLatestSlot), außerhalb des Rasters benannt, validAtSuspect je Reihe statt je Frame', /findLatestSlot\(store, spec\.id, slotAtMs\)/.test(src) && /ausserhalb des Rasters/.test(src) && !/validAtSuspect: !!f\.validAtSuspect/.test(src));
  add('(5) PA3: stats.warnings sammelt Befunde ohne Abbruch (Quellen, Radar, Station, POI, Live-Höhe)', /warn\(slot, 'cubeSourcesAbsent'/.test(src) && /warn\(slot, 'nowcastUncovered'/.test(src) && /warn\(slot, 'planStationRejected'/.test(src) && /warn\(slot, 'poiEmpty'/.test(src) && /warn\(slot, 'liveElevation'/.test(src));
  add('(5) PA3: der Slot erklärt seine Schlüssel (pointsFrom.rules: id, wmo, profile, elev, demM) und die Live-Achse (t0Ms/tsMs)', /rules: \{/.test(src) && /PROFILE_WHY/.test(src) && /slot\.live\.axis = \{/.test(src) && /tsMs ist null/.test(src));
  add('(5) PA3: fxh (Stundenmaximum der Böe) wird für POI gesetzt (= fx) und für TAWES/SMN aus tenMinColumns übernommen', /s\.fxh = s\.fx/.test(src) && TRUTH_SCALES.fxh?.unit === 'm/s');
  // PA4 (§9.17) — die Befunde des zweiten Expertenberichts (Slot 21.09.), je einer als Textanker an der Kur:
  add('(5) PA4: finishedAt wird vor dem Serialisieren gesetzt (createdAt = Beginn)', /slot\.finishedAt = new Date\(\)\.toISOString\(\)/.test(src) && src.indexOf('slot.finishedAt = new Date()') < src.indexOf('const bytes = serialiseSlot(slot)'));
  add('(5) PA4: der Live-Pfad läuft als ERSTES nach dem Index (As-of = Abrufzeit), live.asOf nennt die Regel', src.indexOf('await collectLive(') < src.indexOf('await collectCube(') && /slot\.live\.asOf = \{/.test(src) && /fetchedAtMinMs/.test(src));
  add('(5) PA4: BEIDE Live-Aufrufe laufen über liveCallOptions mit elevationM: p.elev (V-FI-24); kein Aufruf ohne Höhe', /elevationM: p\.elev, hours/.test(src) && (src.match(/await getPointForecast\(/g) ?? []).length === 2 && (src.match(/await getPointForecast\(\{? ?\.{0,3}liveCallOptions\(p, /g) ?? []).length === 2);
  add('(5) PA4: fusion wird spaltenweise kodiert (encodeFusionColumns), nicht mehr als Objekt je Stunde', /encodeFusionColumns\(hours\.map/.test(src) && !/fusion: hours\.some\(\(h\) => h\.fusion\) \? hours\.map/.test(src));
  add('(5) PA4: live.products erklärt fields (B5) gegen fusion, rawMu als entdämpfte Schätzung, den Wind-Befund; live.keys bildet confidence/fusion auf fields ab', /slot\.live\.products = \{/.test(src) && /ENTDAEMPFTE/.test(src) && /windDrift:/.test(src) && /confidenceToFields:/.test(src) && /fusionToFields:/.test(src));
  add('(5) PA4: der V-FI-25-Vorbehalt ist ersetzt (MOSMIX trägt den Taupunkt), V-FI-31 bleibt benannt', !/dewPoint\/humidity der Live-Fusion sind ausserhalb der Ankerstunden Klimatologie/.test(src) && /V-FI-25, seit 17\.09\. behoben/.test(src) && /V-FI-31/.test(src));
  add('(5) PA4: die Plan-Achse ist am Ende exklusiv (toMs − 1 an planPointSources, 56 Schritte)', /toMs: toMs - 1, stepH/.test(src) && /steps: 336 \/ stepH/.test(src));
  add('(5) PA4: der Plan läuft VOR den Stationen; die Stationen tragen mapped/absent und die Plan-Station als nearest', src.indexOf('await collectPlan(') < src.indexOf('await collectStations(') && /rec\.nearest = near/.test(src) && /slot\[key\]\.mapped = /.test(src) && /slot\[key\]\.absent = /.test(src));
  add('(5) Schema 4: collect.mjs liest die MOSMIX-S-Reihe mit demselben Stationsleser (STATIONS_S, product mosmix_s, Warnung statt Fehler ohne Lauf) und schreibt die INCA-Analyse nur für AT-Punkte (fetchIncaAnalysisObsBatch des Motors, Gewicht aus INCA_ANCHOR_WEIGHT)',
    /collectStations\(store, index, points, slot, slotAtMs, STATIONS_S\)/.test(src) && /product: 'mosmix_s'/.test(src) && /stationsSAbsent/.test(src) && /fetchIncaAnalysisObsBatch\(batch, slotAtMs/.test(src) && /p\.country === 'AT'/.test(src) && /weight: INCA_ANCHOR_WEIGHT/.test(src) && /stationsS: index\.stationsS/.test(src));
  // V-AX-20 (02.10.): the first schema-4 slot had rows at 40 of 84 AT points — GeoSphere allows 5 requests/s; the collector now
  // batches ≤ INCA_BATCH_MAX points per request, runs the batches one after another, 90 s each, and names a non-200 status.
  add('(5) V-AX-20: INCA gebündelt — Batches zu INCA_BATCH_MAX Punkten nacheinander (kein mapLimit um den INCA-Abruf), Frist 90 s, HTTP-Status ≠ 200 als stats.errors mit Batch-Nummer und 429 als Rate-Limit benannt, Punkte des gescheiterten Batches null, stats.requests/httpErrors',
    /i \+= INCA_BATCH_MAX\) batches\.push\(at\.slice\(i, i \+ INCA_BATCH_MAX\)\)/.test(src) && /for \(const \[bi, batch\] of batches\.entries\(\)\)/.test(src) && /setTimeout\(\(\) => ac\.abort\(\), 90_000\)/.test(src)
    && /HTTP \$\{status\}\$\{status === 429 \? ' — Rate-Limit \(V-AX-20\)' : ''\}/.test(src) && /stats\.requests = batches\.length/.test(src) && /stats\.httpErrors \+= 1/.test(src)
    && !/mapLimit\(at, 3/.test(src) && !/fetchIncaAnalysisObs\(p\.lat/.test(src));
  add('(5) PA4: die Wahrheit nennt die Bezugsniveaus des Drucks (TAWES PRED 1 500/3 000 m, SMN QFF leer) und ps als vergleichbare Größe', /auf 1 500 m/.test(src) && /3 000 m/.test(src) && /ps = Druck auf STATIONSNIVEAU/.test(src));
  add('(5) PA4: cube.notes (Bezugshöhe, Sägezahn V-FI-104, gammaEff-Vorzeichen, Niederschlagsrate, rh > 100, Quantile) und scales[].why aus CUBE_PLANES', /notes: \{/.test(src) && /referenceHeight:/.test(src) && /V-FI-104/.test(src) && /gammaEff:/.test(src) && /precip: `/.test(src) && /whyOf\[p\.id\]/.test(src) && /CUBE_VARS\.map\(\(v\) => \[v\.id, v\.why/.test(src));
  add('(5) PA4: hmodel nennt Quellen ohne Höhe (CLAEF, V-FI-105) je Stufe und warnt', /absentBySlot/.test(src) && /warn\(slot, 'hmodelAbsent'/.test(src) && /V-FI-105/.test(src));
  add('(5) PA4: nowcast.note erklärt INCA ab +15 min und CombiPrecip als Analyse', /ab \+15 min/.test(src) && /NUR die Analyse/.test(src));
}

// (6) Workflow-Vorlage: Slot NACH dem letzten t1-Bau des Tages und vor Mitternacht, eigene Gruppe, kein Force-Push.
{
  const wfPath = join(ROOT, 'scripts/punktarchiv-repo/workflow-punktarchiv.yml');
  const pointWf = readFileSync(join(ROOT, 'scripts/repack-repo/workflow-point.yml'), 'utf8');
  const cronsOf = (text) => text.split(/\r?\n/).map((l) => /-\s*cron:\s*'([^']+)'/.exec(l)?.[1]).filter(Boolean)
    .flatMap((spec) => { const [min, hrs] = spec.split(/\s+/); return hrs.split(',').filter((h) => /^\d+$/.test(h)).map((h) => +h * 60 + +min); });
  const t1Slots = cronsOf(pointWf.split('\n').filter((l) => /# t1/.test(l)).join('\n'));
  const lastT1 = Math.max(...t1Slots);
  const T1_JOB_MAX_MIN = 20;   // JOB_MAX_MIN_BY_TIER.t1 im Punkt-Verifier
  if (existsSync(wfPath)) {
    const wf = readFileSync(wfPath, 'utf8');
    const slots = cronsOf(wf);
    add('(6) die Vorlage hat genau EINEN täglichen Slot', slots.length === 1, slots.map((m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`).join());
    add(`(6) der Slot liegt nach dem letzten t1-Bau des Tages (${Math.floor(lastT1 / 60)}:${String(lastT1 % 60).padStart(2, '0')} + ${T1_JOB_MAX_MIN} min + 5 min CDN) und vor Mitternacht UTC`,
      slots.length === 1 && slots[0] >= lastT1 + T1_JOB_MAX_MIN + 5 && slots[0] < 24 * 60, `${slots[0] - lastT1} min nach dem t1-Slot`);
    add('(6) Negativkontrolle: ein Slot um 22:45 läge im t1-Bau und fiele durch', !(22 * 60 + 45 >= lastT1 + T1_JOB_MAX_MIN + 5));
    add('(6) eigene Concurrency-Gruppe (nicht `point`, nicht `repack-build`, nicht `radar-mirror`), kein cancel-in-progress',
      /concurrency:\s*[\s\S]*?group:\s*punktarchiv/.test(wf) && !/group:\s*point\s*$/m.test(wf) && /cancel-in-progress:\s*false/.test(wf));
    const wfCode = wf.replace(/#[^\n]*/g, '');   // Kommentare raus — dort darf „PAT" als Wort stehen
    // Phase RP: the only secret is the read token for the private buscosun-web clone; the push uses the standard token
    add('(6) kein Force-Push, Push mit Wiederholung (pull --rebase) und Standard-Token (kein secrets.* außer dem Lese-Token WEB_READ_TOKEN)', !/push[^\n]*--force/.test(wfCode) && /pull --rebase/.test(wfCode) && !/secrets\./.test(wfCode.replace(/^.*WEB_READ_TOKEN.*$/gm, '')));
    add('(6) der Job klont buscosun-web sparse inkl. public/climaGrid.json (buscosun Fusion verweigert ohne Klimatologie)', /sparse-checkout set --no-cone[^\n]*public\/climaGrid\.json/.test(wf));
    add('(6) der Job ruft collect.mjs mit POINTARCHIVE_OUT auf das Archiv-Repo und nie auf buscosun-data', /POINTARCHIVE_OUT/.test(wf) && /scripts\/punktarchiv\/collect\.mjs/.test(wf) && !/buscosun-data/.test(wf.replace(/#[^\n]*/g, '')));
    add('(6) timeout-minutes gesetzt und ≤ 120', (() => { const m = /timeout-minutes:\s*(\d+)/.exec(wf); return !!m && Number(m[1]) <= 120; })());
  } else {
    add('(6) Workflow-Vorlage scripts/punktarchiv-repo/workflow-punktarchiv.yml vorhanden', false);
  }
}

// (7) V-FI-5 im Sammler (§9.3.2): ein 403 von jsDelivr ist verlorene Archivzeit — Ausweichweg raw, am SELBEN Ref.
{
  const { withRawSameRef, rawRefOf } = await import('./punktarchiv/lib/rawFallback.mjs');
  const { httpStore } = await import('../src/point/client/store.ts');
  const text = (b) => (b ? new TextDecoder().decode(b) : null);
  const echo = (status) => async (url) => (status(url) === 200
    ? { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode(url).buffer }
    : { ok: false, status: status(url), arrayBuffer: async () => new ArrayBuffer(0) });
  const cdn403 = echo((u) => (u.startsWith('https://cdn.jsdelivr.net/') ? 403 : 200));
  // Phase R2 (audit/data-r2.md): the collector reads R2 by default — the same-ref rule stays for a jsDelivr base and is tested on one
  const JSD = 'https://cdn.jsdelivr.net/gh/jppetry/buscosun-data@main';
  const s = withRawSameRef(httpStore({ base: JSD, fetchImpl: cdn403, retries: 0 }));
  const b = text(await s.bytes('point/2026091615/t1/07_06.bin'));
  add('(7) @main antwortet 403 ⇒ derselbe Pfad von raw.githubusercontent/main, als Ausweichweg gezählt',
    b === 'https://raw.githubusercontent.com/jppetry/buscosun-data/main/point/2026091615/t1/07_06.bin' && s.stats.fallbacks === 1, b);
  const pinned = s.withBase('https://cdn.jsdelivr.net/gh/jppetry/buscosun-data@abc1234');
  const b2 = text(await pinned.bytes('point/static/hmodel/v1/static.json'));
  add('(7) gepinnt (@abc1234) antwortet 403 ⇒ raw AM SELBEN COMMIT, nicht main (Manifest und Chunks aus EINEM Stand)',
    b2 === 'https://raw.githubusercontent.com/jppetry/buscosun-data/abc1234/point/static/hmodel/v1/static.json', b2);
  const seen = [];
  const s404 = withRawSameRef(httpStore({ fetchImpl: async (u) => { seen.push(u); return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }; }, retries: 0 }));
  add('(7) Negativkontrolle: 404 ist eine Antwort ⇒ null, kein Ausweichweg', (await s404.bytes('point/x.bin')) === null && seen.length === 1 && s404.stats.fallbacks === 0);
  const { POINT_CDN_BASE } = await import('../src/point/client/store.ts');
  const r2seen = [];
  const r2 = httpStore({ fetchImpl: async (u) => { r2seen.push(u); return { ok: false, status: 403, arrayBuffer: async () => new ArrayBuffer(0) }; }, retries: 0 });
  let r2err = null; try { await withRawSameRef(r2).bytes('point/x.bin'); } catch (e) { r2err = e; }
  add('(7) Phase R2: die Voreinstellung ist R2 — kein Ausweichweg (withRawSameRef gibt den Store unverändert zurück), ein 403 ist ein Fehler nach EINEM Abruf, nie raw',
    !POINT_CDN_BASE.includes('jsdelivr') && withRawSameRef(r2) === r2 && r2err !== null && r2seen.length === 1 && r2seen[0] === `${POINT_CDN_BASE}/point/x.bin`, r2seen.join(' '));
  add('(7) rawRefOf: nur jsDelivr-gh-Basen, sonst null', rawRefOf('https://cdn.jsdelivr.net/gh/o/r@main') === 'https://raw.githubusercontent.com/o/r/main' && rawRefOf('https://raw.githubusercontent.com/o/r/main') === null);
  const csrc = readFileSync(join(ROOT, 'scripts/punktarchiv/collect.mjs'), 'utf8');
  add('(7) collect.mjs liest über den Ausweichweg (außer mit --raw) und schreibt die Zahl der Ausweichwege in den Slot', /withRawSameRef\(httpStore\(\{\}\)\)/.test(csrc) && /fallbacks: store\.stats\.fallbacks/.test(csrc));
}

// (8) Wahrheits-Nachtrag (04.10.2026): der 03.10.-Lauf startete 00:01 UTC, SMN-Tagesdatei schon gerollt ⇒ Nachtrag neben den
// Slots, Leser füllen nur auf; der Sammler liest bei einem Fenster vor dem laufenden UTC-Tag das Ende der Jahresdatei.
{
  const { addSupplementTruth, archiveTruth, TRUTH_SUPPLEMENT_KIND: KIND_A, TRUTH_SUPPLEMENT_RE: RE_A } = await import('./fusionfit/lib/archiveAdapter.mjs');
  const { TRUTH_SUPPLEMENT_KIND: KIND_L, TRUTH_SUPPLEMENT_RE: RE_L } = await import('./punktarchiv/lib/punktarchiv.mjs');
  const { compareRecords, smnRecord } = await import('./punktarchiv/truth-supplement.mjs');
  add('(8) Nachtrag-Art und Dateimuster in Archiv-Bibliothek und Leser-Adapter gleich; ein Slot-Name (0001.json.gz) passt nicht', KIND_A === KIND_L && String(RE_A) === String(RE_L) && RE_L.test('truth-smn.json.gz') && !RE_L.test('0001.json.gz') && !/^\d{4}\.json\.gz$/.test('truth-smn.json.gz'));
  const h0 = Date.UTC(2026, 9, 4, 0, 0), h1 = h0 - 3_600_000, h2 = h0 - 2 * 3_600_000;
  const sc = { t: TRUTH_SCALES.t, ff: TRUTH_SCALES.ff, dd: TRUTH_SCALES.dd };
  const mkSlot = (byPoint) => ({ scales: { truth: sc }, truth: { byPoint } });
  const countryOf = () => 'CH';
  const pool = new Map();
  for (const [id, rec] of archiveTruth(mkSlot({ '06670': { smn: { obsAtMs: [h1, h0], count: 2, t: [SENTINEL, 1000], ff: [100, 200], dd: [90, 90] } } }), countryOf)) for (const r of rec.rows) pool.set(`${id}|${r.ms}`, { ...r });
  const supp = mkSlot({ '06670': { smn: { obsAtMs: [h2, h1, h0], count: 3, t: [800, 900, 1100], ff: [100, 100, 200], dd: [90, 90, 90] } } });
  const st = addSupplementTruth(pool, supp, countryOf);
  add('(8) Leser: Nachtrag füllt auf — neue Stunde dazu, Sentinel-T gefüllt, ein Slot-Wert (10,0 °C) bleibt trotz anderem Nachtrag (11,0), gezählt',
    st.added === 1 && pool.get(`06670|${h2}`)?.t === 8 && pool.get(`06670|${h1}`)?.t === 9 && pool.get(`06670|${h0}`)?.t === 10 && st.differing === 1 && st.kept === 2, JSON.stringify(st));
  const before = JSON.stringify([...pool]);
  addSupplementTruth(pool, mkSlot({}), countryOf);
  add('(8) Negativkontrolle Leser: ein leerer Nachtrag ändert den Pool nicht (ohne Nachtrag-Dateien bleiben die Bewerter byte-gleich)', JSON.stringify([...pool]) === before);
  const series = { t: new Map([[h1, 9], [h0, 10]]), ff: new Map([[h1, 1], [h0, 2]]) };
  const rec = smnRecord(series, h1, h0 + 60_000);
  add('(8) Nachtrag-Skript baut die Reihe wie der Sammler (Stempel, Skala 0,01, fehlende Spalte ⇒ Sentinel)', rec.count === 2 && rec.t.join() === '900,1000' && rec.dd.every((v) => v === SENTINEL));
  const cmp = compareRecords({ obsAtMs: [h0], t: [SENTINEL], ff: [200] }, rec), cmpNeg = compareRecords({ obsAtMs: [h0], t: [1001], ff: [200] }, rec);
  add('(8) Vergleich: Sentinel → Wert wird getrennt gezählt; Negativkontrolle: ein um 0,01 K anderer Wert ist eine Abweichung', cmp.sentinelToValue === 1 && cmp.differing.length === 0 && cmpNeg.differing.length === 1 && cmpNeg.differing[0].col === 't');
  const csrc = readFileSync(join(ROOT, 'scripts/punktarchiv/collect.mjs'), 'utf8');
  add('(8) Sammler: Jahresdatei nur, wenn das Fenster mehr als eine Stunde vor den laufenden UTC-Tag reicht (23:20-Slot unverändert); Tagesdatei gewinnt; Warnung smnTruthShort',
    /smnNeedsRecent = fromMs < smnDayStartMs - H/.test(csrc) && /mergeSmn10min\(parseSmn10min\(joinCsvRangeTail\(head, tail\)\), s\)/.test(csrc) && /'smnTruthShort'/.test(csrc));
  const regular = Date.UTC(2026, 9, 2, 23, 21), late = Date.UTC(2026, 9, 4, 0, 1);
  const needs = (slotAtMs) => { const fromMs = Math.floor((slotAtMs - 24 * 3_600_000) / 3_600_000) * 3_600_000; return fromMs < Math.floor(slotAtMs / 86_400_000) * 86_400_000 - 3_600_000; };
  add('(8) Regel nachgerechnet: 23:21-Slot (Fenster ab 23:00 Vortag) liest die Jahresdatei NICHT, der 00:01-Slot (ab 00:00 Vortag) schon', !needs(regular) && needs(late));
}

// (9) PA5 (05.10.2026, audit/punktarchiv-erweiterung.md): Eingabe-Punkte (E-PS-11) und 2×2-Block (E-PS-12), Schema 5.
{
  const pe = join(ROOT, 'scripts/punktarchiv/points-extra.json'), pb = join(ROOT, 'scripts/punktarchiv/points.json');
  if (existsSync(pe) && existsSync(pb)) {
    const ex = JSON.parse(readFileSync(pe, 'utf8')), base = JSON.parse(readFileSync(pb, 'utf8'));
    const ids = ex.points.map((p) => p.id), baseIds = new Set(base.points.map((p) => p.id));
    add('(9) points-extra.json: Art, Schema, Datum; Zählwerte je Netz summieren sich zur Punktzahl', ex.kind === EXTRA_KIND && ex.schema === 1 && !!ex.builtAt && Object.values(ex.counts.byNet).reduce((a, b) => a + b, 0) === ex.points.length && ex.counts.points === ex.points.length,
      `${ex.points.length} Eingabe-Punkte (${Object.entries(ex.counts.byNet).map(([k, v]) => `${k} ${v}`).join(' · ')})`);
    add('(9) Kennungen <Netz>:<Kennung>, eindeutig, keine stößt mit einer Katalogkennung zusammen', ids.every((id) => /^(tawes|smn|cdc|smnp):[0-9A-Za-z]+$/.test(id)) && new Set(ids).size === ids.length && ids.every((id) => !baseIds.has(id)));
    add('(9) jeder Eingabe-Punkt: role input, in der Cube-Box, Höhe und DEM endlich, Wahrheit nur aus dem eigenen Netz und nie POI',
      ex.points.every((p) => p.role === 'input' && inCubeBox(p.lat, p.lon) && Number.isFinite(p.elev) && Number.isFinite(p.demM) && p.truth.poi === false
        && (p.net === 'tawes' ? p.truth.tawes && !p.truth.smn && !p.truth.cdc : p.net === 'smn' ? p.truth.smn && !p.truth.tawes && !p.truth.cdc : p.net === 'smnp' ? p.truth.smnPrecip && !p.truth.smn && !p.truth.tawes && !p.truth.cdc : p.net === 'cdc' && p.truth.cdc && !p.truth.tawes && !p.truth.smn)));
    {
      // E-PA5-4: precipitation-only stations sit BEHIND the others (so `--no-precip-only` and a growing list never move the 620)
      const firstPo = ex.points.findIndex((p) => p.precipOnly), po = ex.points.filter((p) => p.precipOnly);
      add('(9) Niederschlagsstationen: precipOnly genau dort, wo weder Temperatur noch Wind gemessen wird, alle hinter den übrigen; MeteoSwiss-Niederschlag (smnp) ist nie eine SwissMetNet-Station der Liste',
        po.length === ex.counts.precipOnly && (firstPo < 0 || ex.points.slice(firstPo).every((p) => p.precipOnly === true))
        && ex.points.every((p) => !!p.precipOnly === (p.net === 'smnp' || (p.net === 'cdc' && !p.vars.includes('tu') && !p.vars.includes('ff'))))
        && !ex.points.some((p) => p.net === 'smnp' && ex.points.some((q) => q.net === 'smn' && q.truth.smn === p.truth.smnPrecip)),
        `${po.length} von ${ex.points.length}`);
    }
    const haveT = new Set(base.points.map((p) => p.truth?.tawes).filter(Boolean)), haveS = new Set(base.points.map((p) => p.truth?.smn).filter(Boolean));
    add('(9) kein Eingabe-Punkt doppelt eine Netzstation, die schon ein Katalogpunkt trägt; keine Position (3 Dezimalen) zweimal über beide Listen',
      ex.points.every((p) => !(p.truth.tawes && haveT.has(p.truth.tawes)) && !(p.truth.smn && haveS.has(p.truth.smn)))
      && new Set([...base.points, ...ex.points].map((p) => `${p.lat.toFixed(3)}/${p.lon.toFixed(3)}`)).size === base.points.length + ex.points.length);
    add('(9) die Gleicher-Ort-Regel ist die gemessene Ko-Lokation aus points.mjs (keine eigene Zahl)', SAME_SITE.maxKm === COLOCATE.maxKm && SAME_SITE.maxDzM === COLOCATE.maxDzM && ex.sameSite.maxKm === COLOCATE.maxKm);
  } else {
    add('(9) points-extra.json noch nicht gebaut — übersprungen (kein Fehler: der Sammler läuft dann auf points.json allein)', true);
  }
  const src = readFileSync(join(ROOT, 'scripts/punktarchiv/collect.mjs'), 'utf8');
  add('(9) Sammler: Eingabe-Punkte hinter den Katalogpunkten (points-extra.json, --no-extra/--extra-limit), im Slot mit role und net, Regel in pointsFrom.extra',
    src.includes("const extra = flags['no-extra'] ? null : loadExtraList();") && src.includes('points = [...points, ...extraPoints];') && src.includes('...(p.role ? { role: p.role, net: p.net } : {})') && src.includes("extra: extra ? { file: 'scripts/punktarchiv/points-extra.json'"));
  add('(9) Sammler: der Live-Pfad läuft nur an Katalogpunkten (kein getPointForecast für role input)', src.includes("const points = allPoints.filter((p) => p.role !== 'input');"));
  add('(9) Sammler: Block nach der Regel des Motors (blockOffsets, GRID_NEAREST_ONLY aus fusion/grid.ts — keine Kopie), Nachbar-Chunk desselben Laufs, Fehler im Block kostet die Hauptzelle nicht, --no-block',
    src.includes('blockOffsets(p.lat - ser.cell.lat, p.lon - ser.cell.lon)') && src.includes("import { GRID_NEAREST_ONLY } from '../../src/pointForecast/fusion/grid.ts';") && src.includes('encodeBlockCells(cells, manifest.planes, GRID_NEAREST_ONLY)')
    && src.includes('blockCellsOutsideChunk(tier, p.lat, p.lon)') && src.includes('chunkPath(run, tier, g.cy, g.cx)') && src.includes('/block: ${e.message}`') && src.includes("{ block: !flags['no-block'] }"));
  add('(9) Sammler: ein Eingabe-Punkt trägt die nächste Katalogstation als Verweis (ref.byPoint / ref.byStation), die Reihe steht einmal',
    src.includes("if (p.role === 'input') {") && src.includes('ref: owner != null ? { byPoint: owner } : { byStation: cs.id }') && src.includes('slot[key].byStation[cs.id] = rec ? { planes: rec.planes, empty: rec.empty } : null;'));
  add('(9) Sammler: jeder Chunk wird je Slot einmal dekodiert (Schlüssel = das Byte-Array des Memo-Stores), mit dem Dekoder des Lesers', src.includes('const decodedChunks = new WeakMap();') && src.includes('decodeCubeChunk(bytes, { planes: o.planes, wanted: o.wanted })') && src.includes('decodeChunk: decodeChunkOnce'));
  add('(9) Sammler: ein nicht lesbarer Chunk (Hauptzelle oder Blockzelle) wird nach einer Pause EINMAL neu gefragt (Pfad im Memo-Store vergessen), erst dann ist er ein Fehler; nicht lesbare Stationsreihen stehen als Warnung im Slot',
    src.includes('for (const path of againPaths) store.forget?.(path);') && src.includes('for (const pass of [1, 2]) {') && src.includes('if (b.missing.length && pass === 1)') && src.includes('forget(path) { bytes.delete(path); }')
    && src.includes('warn(slot, `${key}Unreadable`'));
  const asrc = readFileSync(join(ROOT, 'scripts/fusionfit/lib/archiveAdapter.mjs'), 'utf8');
  add('(9) Leser-Adapter der Bewerter liest Schema 5 (sonst bricht jeder Lauf am ersten neuen Slot — die Falle V-AX-4)', asrc.includes('ARCHIVE_SCHEMAS_READABLE = Object.freeze([1, 2, 3, 4, 5]);'));
}

// (10) 30.12.2026 (audit/punktarchiv-robust.md): Zeitbudgets — keine Netzphase darf den Slot mitreißen (Ausfall 29.12.).
{
  const at = (d, h, m) => Date.UTC(2026, 11, d, h, m), MIN = 60_000;
  add('(10) Messwerte: Slot 23:20 ⇒ spätestens 23:40, Slot 23:40 ⇒ 23:48 (12 min vor Mitternacht), Slot 23:55 ⇒ sofort, Slot 00:01 ⇒ 00:21',
    truthDueMs(at(29, 23, 20)) === at(29, 23, 40) && truthDueMs(at(29, 23, 40)) === at(29, 23, 48) && truthDueMs(at(29, 23, 55)) === at(29, 23, 55) && truthDueMs(at(30, 0, 1)) === at(30, 0, 21));
  const from = at(28, 23, 0), H1 = 3_600_000;
  add('(10) SMN: die Tagesdatei gehört zum Tag des ABRUFS — 23:20-Slot um 23:40 gelesen ohne Jahresdatei, um 00:05 oder am Folgetag gelesen mit',
    !(from < smnDayStart(at(29, 23, 20), at(29, 23, 40)) - H1) && from < smnDayStart(at(29, 23, 20), at(30, 0, 5)) - H1 && from < smnDayStart(at(29, 23, 20), at(30, 12, 0)) - H1);
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const seen = [];
  const t0 = Date.now();
  const late = await mapUntil([1, 2, 3, 4, 5, 6], 2, t0 + 150, async (i, stop, expired) => { if (i === 3) await nap(5_000).then(() => {}); else await nap(10); if (!expired()) seen.push(i); });
  add('(10) Budget: ein Abruf, der sein Abbruchsignal ignoriert, hält den Slot nicht auf; die übrigen Punkte laufen durch, der hängende ist benannt',
    Date.now() - t0 < 2_000 && late.join() === '3' && seen.join() === '1,2,4,5,6', `offen ${late.join() || '—'} · ${Date.now() - t0} ms`);
  const hang = await mapUntil([1, 2, 3, 4], 2, Date.now() + 60, () => nap(5_000));
  add('(10) Budget: nach Ablauf wird nichts Neues begonnen — alle vier Punkte offen, in Listenfolge', hang.join() === '1,2,3,4');
  add('(10) Negativkontrolle: ohne Zeitnot bleibt kein Punkt offen', (await mapUntil([1, 2, 3], 2, Date.now() + 5_000, () => nap(1))).length === 0);
  let n = 0;
  const r3 = await withRetry(async () => { if (++n < 3) throw new Error('HTTP 429'); return 'da'; }, { waits: [1, 1] });
  let gaveUp = 0; const failed = await withRetry(async () => { gaveUp++; throw new Error('HTTP 503'); }, { waits: [1, 1] }).catch((e) => e.message);
  let after = 0; const tooLate = await withRetry(async () => { after++; }, { deadlineMs: Date.now() - 1 }).catch((e) => e.message);
  add('(10) Messwerte: bis zu drei Versuche, dann der letzte Fehler; nach dem Zeitbudget kein Versuch mehr', r3 === 'da' && n === 3 && gaveUp === 3 && failed === 'HTTP 503' && after === 0 && /Zeitbudget/.test(tooLate));
  const src = readFileSync(join(ROOT, 'scripts/punktarchiv/collect.mjs'), 'utf8');
  add('(10) Sammler: Live-Pfad über mapUntil mit Budget (liveBudget benannt), Messwerte neben dem Live-Pfad ab truthDueMs, jeder Messwert-Abruf mit Wiederholung, INCA mit Budget',
    src.includes('await mapUntil(queue, opts.liveConcurrency, t0 + budgetMs') && src.includes('const queue = [...points.filter((p) => !viaGeosphere(p)), ...points.filter(viaGeosphere)];') && src.includes("warn(slot, 'liveBudget'") && src.includes('truthDueMs(slotAtMs) - Date.now()') && !/await fetchText\((POI_URL|SMN_|`\$\{TAWES)/.test(src) && src.includes('> INCA_BUDGET_MS'));
  const wfText = readFileSync(join(ROOT, 'scripts/punktarchiv-repo/workflow-punktarchiv.yml'), 'utf8');
  const jobMin = Number(/timeout-minutes:\s*(\d+)/.exec(wfText)?.[1]);
  const budgets = (LIVE_BUDGET_MS + TRUTH_BUDGET_MS + INCA_BUDGET_MS) / MIN;
  add('(10) die Obergrenze des Jobs lässt neben allen Budgets mindestens 30 min für Cube, Stationen, Radar und Schreiben (gemessen ≈ 10 min)', jobMin - budgets >= 30, `${jobMin} min − ${budgets} min`);
}

console.log(`\n${passed}/${total} Prüfungen bestanden.`);
process.exitCode = passed === total ? 0 : 1;
