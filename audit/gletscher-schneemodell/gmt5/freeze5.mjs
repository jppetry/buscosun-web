#!/usr/bin/env node
// GM-T5 freeze — wind, gusts (scored now) and the snowfall line (rule frozen now, scored when it is thick enough) of buscosun Fusion at the glacier,
// against the stations assigned to the glaciers. Written BEFORE any score; reads only run lists, hour lists and the assignment map (no value).
//   node freeze5.mjs <wxDir> <archiveDir> <mapFile> <outDir>   → <outDir>/freeze5.json (LF) + freeze5.sha256
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [wxDir, arch, mapFile, outDir] = process.argv.slice(2);
const mapRaw = readFileSync(mapFile);
const map = JSON.parse(mapRaw.toString('utf8'));
const runs = readdirSync(wxDir).filter((f) => /^\d{10}$/.test(f) && f >= '2026112417').sort();
const hours = readdirSync(arch).filter((f) => /^stn-\d{10}\.json\.gz$/.test(f)).map((f) => f.slice(4, 14)).sort();
const blob = createHash('sha1').update(`blob ${mapRaw.length}\0`).update(mapRaw).digest('hex');
const freeze = {
  test: 'GM-T5',
  what: 'Wind, gusts and snowfall line of buscosun Fusion in the published glacier weather rows against the stations assigned to the glaciers. A test, not a calibration: nothing in buscosun Fusion, the producer, a rule or switch is changed, fitted or proposed from these numbers.',
  frozenAt: new Date().toISOString(),
  sources: {
    weather: 'buscosun-data glacier/v1/melt/wx/<run>/<region>.json (region files only, never var-*.json), runs ' + runs[0] + ' … ' + runs.at(-1) + ` (${runs.length})`,
    stations: `buscosun-archiv glacier/v1/<day>/stn-<hour>.json.gz, hours ${hours[0]} … ${hours.at(-1)} (${hours.length}); stations + ext.stations`,
    map: { file: 'glacier/v1/stn/map/20261120-1.81.json', blob, rule: map.ext?.rule ?? map.rule, note: 'glaciers + ext.glaciers merged (ext wins per quantity)' },
    runs,
  },
  regimes: {
    rule: 'as GM-T3: ≤ 2026112905 f14-unchecked · 2026112917 … 2026113011 f15-checked-noobs · ≥ 2026113016 f15-checked-obs',
    judged: 'f15-checked-obs; the other two are reported, never judged',
  },
  W: {
    quantities: { wind: 'model w (km/h, wind of the free height at the median elevation, hourly) against station ff × 3.6 (m/s → km/h, mean)', gust: 'model g (km/h, hourly gust) against station fx × 3.6' },
    assignment: 'the station of the map for the quantity (wind → ff, gust → fx); a glacier without own forcing in the run (no w / g in its chunk) is left out',
    unit: 'station × run × lead; forecast = MEDIAN over the station\'s glaciers in that run',
    leads: [0, 6, 12, 24, 36, 47],
    judgedLeads: [24, 47],
    lead0: 'lead 0 judged only for stations of the networks tirol, bz, imis (not in obs/v1, so not in the anchor of buscosun Fusion); for all stations it is reported',
    truth: 'station value in the archived hour slot stn-<yyyymmddhh> of run hour + lead, stamp within 60 min before / 15 min after the valid hour',
    persistence: 'the station value at the run hour (same rule); a unit without it is left out',
    metrics: 'MAE and bias (forecast − measurement) in km/h; descriptive groups: network, country of the station, dz = station − glacier median elevation in bands (< −300, −300…−100, −100…+100, > +100 m), lead bins of 6 h; strong-wind table: station ≥ 50 km/h (wind) / ≥ 80 km/h (gust) against forecast ≥ the same',
    criterion: { text: 'per quantity and judged lead in f15-checked-obs: ΔMAE = MAE(Fusion) − MAE(persistence) over the same units, 90 % interval from a bootstrap over stations. Upper bound < 0 ⇒ "beats persistence"; lower bound > 0 ⇒ "worse than persistence"; else "not distinguishable". Under 10 stations or 50 units ⇒ "too thin". Same rule per country (AT, CH, IT for Südtirol).', draws: 2000, seed: 20261206, level: 0.9, minStations: 10, minUnits: 50 },
    limits: 'the stations stand on ridges and passes (exposed), the model value is the free-height wind at the median elevation: a bias is a statement about ridge against model, not about the glacier surface; gust periods differ between networks (named in the report)',
  },
  S: {
    status: 'frozen now, scored only when the thickness rule below is met — until then the report says "too thin" and shows nothing else',
    windows: 'greedy chain of 24-h windows between two weather runs exactly 24 h apart from the first run on (as freeze3); each hour of the window from the window\'s first run (leads 0–23)',
    units: 'snow station (map quantity snow) × window, for glaciers with own forcing; station rise dv = snow(end) − snow(start) from the hour slots (stamp rule as W)',
    wetWindow: 'a window is wet in a region (catalogue region of the glacier) when at least one snow station of that region rises ≥ 5 cm; only units in wet region-windows count',
    observed: 'snow at the station if dv ≥ +2 cm; no snow if dv ≤ 0 cm; between is left out',
    forecast: 'snow if the station elevation ≥ the model snowfall line, the line = MEDIAN over the window hours with model precipitation p ≥ 0.1 mm/h of `slo` where stated (kind 1, 2, 4), else `sl`; a unit without a wet model hour is left out. Second line descriptive: `sl` alone',
    reference: 'majority class of the observed units (always say the more frequent class)',
    criterion: { text: 'share of correct classes with a 90 % interval from a bootstrap over stations (2000 draws, seed 20261206); lower bound above the share of the majority class ⇒ "carries"; upper bound below it ⇒ "worse than the majority class"; else "not distinguishable". Thickness: at least 3 wet region-windows on at least 3 different days, 30 units and 10 stations; below ⇒ "too thin".', draws: 2000, seed: 20261206, level: 0.9, minDays: 3, minUnits: 30, minStations: 10 },
  },
  P: 'precipitation is not scored: no station of the glacier line carries a precipitation value in the archived slots (the map names precipitation stations for 104 glaciers)',
};
mkdirSync(outDir, { recursive: true });
const text = JSON.stringify(freeze, null, 1).replace(/\r\n/g, '\n') + '\n';
writeFileSync(join(outDir, 'freeze5.json'), text);
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(outDir, 'freeze5.sha256'), `${sha}  freeze5.json\n`);
console.log(sha, runs.length, hours.length, blob);
