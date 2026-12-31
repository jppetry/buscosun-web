/**
 * Verifier for the tabs "Lage" and "Forst" of the fire dossier (audit/brand-dossier-lage-forst.md). No network.
 *
 *   npm run verify:fire-lage
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { MAX_BLOCK_KM, bearingTo, blowsTo, distTo, frameFor, frontOf, inside, kmText, oct, rasterRings, ringOutline, signalOutline, toKm, toLatLon, turnOf } from '../src/fire/lage/lageGeo.ts';
import { HOUR, fireDays, isLive, windShift, wxAt } from '../src/fire/lage/lageWeather.ts';
import { around, dayStats, inWind, placesNear, sentence } from '../src/fire/lage/lageView.ts';
import { slopeStats } from '../src/fire/lage/ground.ts';
import { cellOf, cellsIn, decodeCell, encodeCells, kindOf } from '../src/fire/lage/osmFormat.ts';
import { classOf, dnbr, maskOf, severityGrid, tally } from '../src/fire/forst/severity.ts';
import { afterRain, noonUtc, rainFor, soilDays, soilWords } from '../src/fire/forst/soil.ts';
import { FWI_STARTUP, dailyFwi } from '../src/fire/fwi/fwi.ts';
import { sceneMap, whiteShare } from '../src/fire/detail/cogWindow.ts';
import { historyTarget } from '../src/fire/lage/target.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), src = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let bad = 0, n = 0;
const ok = (name, v, detail = '') => { n++; if (!v) bad++; console.log(`${v ? 'ok  ' : 'FAIL'} ${name}${v || detail === '' ? '' : `: ${detail}`}`); };
const near = (a, b, e) => Math.abs(a - b) <= e;

// --- frame and outline
const f = frameFor([6.37, 50.73, 6.41, 50.76]);
ok('[geo] km and back', (() => { const k = toKm(f, 50.755, 6.4), p = toLatLon(f, ...k); return near(p.lat, 50.755, 1e-6) && near(p.lon, 6.4, 1e-6); })());
ok('[geo] a small fire gets a small block, a huge one stays under the limit', near(frameFor([10, 50, 10.001, 50.001]).w, 4.6, 0.2) && frameFor([-6, 39, -4, 41]).w === MAX_BLOCK_KM);
const one = signalOutline([[0, 0]]), box = [[-2, -1], [2, -1], [2, 1], [-2, 1]], o = ringOutline([box]);
ok('[geo] one signal is an area of about its pixel', one.e.every((p) => Math.hypot(p.x, p.y) < 0.25) && one.e.length > 5);
ok('[geo] no signal, no outline', signalOutline([]) === null);
ok('[geo] distance: 0 inside, from the edge outside', distTo(o, 0, 0) === 0 && near(distTo(o, 5, 0), 3, 0.1), distTo(o, 5, 0));
ok('[geo] bearing: north 0, east 90', near(bearingTo(o, 0, 9), 0, 0.5) && near(bearingTo(o, 9, 0), 90, 0.5));
ok('[geo] wind from the west blows to the east and presses on the east side', near(blowsTo(270)[0], 1, 1e-9) && frontOf(o, 270, 0.62).every((p) => p.x > 1.5) && frontOf(o, 270, 0.62).length > 3);
const hole = [box, [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]], m = rasterRings(hole, -3, 2, 0.1, 60, 40);
let same = true; for (let k = 0; k < m.length; k++) if ((m[k] === 1) !== inside(hole, -3 + ((k % 60) + 0.5) * 0.1, 2 - (Math.floor(k / 60) + 0.5) * 0.1)) same = false;
ok('[geo] filling row by row = testing every point, holes stay open', same && m.reduce((s, v) => s + v, 0) === 700, m.reduce((s, v) => s + v, 0));
{ const N = 30_000, big = Array.from({ length: N }, (_, i) => { const a = (i / N) * 2 * Math.PI, r = 20 + Math.sin(a * 300); return [r * Math.cos(a), r * Math.sin(a)]; }), t = performance.now(); rasterRings([big], -25, 25, 0.08, 625, 625); ok('[geo] a 30,000-point outline fills in under a second', performance.now() - t < 1000, `${Math.round(performance.now() - t)} ms`); }
ok('[geo] text of a distance', kmText(0.02) === 'am Rand' && kmText(0.71) === '710\u00a0m' && kmText(2.61) === '2,6\u00a0km' && kmText(0.997) === '1,0\u00a0km', kmText(0.997));

// --- wind
const T0 = Date.UTC(2026, 7, 14), H = (d, w = 12) => Array.from({ length: 24 }, (_, i) => ({ ms: T0 + i * HOUR, t: 20 + i / 2, rh: 60 - i, w, d: typeof d === 'function' ? d(i) : d, g: w * 2 }));
const turn = H((i) => (i < 6 ? 225 : 315));
ok('[wind] turn found, on a full hour and with the new direction', (() => { const s = windShift(turn, T0 + 2 * HOUR, T0 + 23 * HOUR); return s && s.at === T0 + 6 * HOUR && oct(s.d) === 7; })(), JSON.stringify(windShift(turn, T0 + 2 * HOUR, T0 + 23 * HOUR)));
ok('[wind] steady or weak wind: no turn', windShift(H(200), T0, T0 + 23 * HOUR) === null && windShift(H((i) => i * 40, 2), T0, T0 + 23 * HOUR) === null);
ok('[wind] no guess outside the hours', wxAt(turn, T0 - 5 * HOUR) === null && wxAt([], T0) === null);
ok('[wind] 350° to 10° passes through north', near(Math.abs(turnOf(0, wxAt(H((i) => (i % 2 ? 10 : 350)), T0 + HOUR / 2).d)), 0, 1));
ok('[day] running fire goes to today, an old one ends with its last signal', isLive(T0, T0 + 47 * HOUR) && !isLive(T0, T0 + 49 * HOUR) && fireDays(T0, T0 + 26 * HOUR, T0 + 900 * HOUR).length === 2);
ok('[day] figures of the day name their hour', (() => { const d = new Date(T0); const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), s = dayStats(H(200), day); return s.length === 3 && /Uhr/.test(s[0].note) && /km\/h/.test(s[1].value); })());

// --- sentences and lists
const place = { x: 4, y: 0, name: 'Gey', rank: 2 }, pl = placesNear(o, [place, { x: 40, y: 0, name: 'Weit', rank: 2 }]);
ok('[list] places up to 5 km from the edge; in the wind only on the side the wind blows to', pl.length === 1 && inWind(pl[0], 270) && !inWind(pl[0], 90));
const say = (q) => sentence({ ms: T0, wx: { t: 20, rh: 30, w: 15, d: 270, g: 40 }, fire: o, next: null, lee: pl[0], firstSignalMs: T0, dayMs: T0, ...q });
ok('[text] wind sentence', say({}).head === 'Wind aus West treibt nach Ost' && /Gey, 2,0/.test(say({}).text), JSON.stringify(say({})));
ok('[text] turn, calm, no data, no fire', /dreht bis .* von West auf Nord/.test(say({ next: { at: T0 + HOUR, d: 0 } }).head) && say({ wx: { t: 1, rh: 1, w: 1, d: 0, g: 3 } }).head === 'Kaum Wind' && /Keine Winddaten/.test(say({ wx: null }).head) && /Noch kein Feuer/.test(say({ fire: null }).head));
const ar = around(o, [{ kind: 'pond', x: 5, y: 0, name: '' }, { kind: 'pond', x: 3, y: 0, name: '' }, { kind: 'hydrant', x: 2.2, y: 0, name: '' }, { kind: 'rescue', x: 3, y: 0, name: 'A-1' }, { kind: 'rescue', x: 3.1, y: 0, name: 'A-2' }, { kind: 'rescue', x: 3.2, y: 0, name: 'A-3' }, { kind: 'suction', x: 30, y: 0, name: '' }], []);
ok('[list] nearest of each kind, water by distance, two rescue points, nothing beyond reach', ar.map((x) => x.title).join() === 'Hydrant,Löschteich,Rettungspunkt,Rettungspunkt' && near(ar[1].km, 1, 0.1), ar.map((x) => x.title).join());

// --- ground, OSM cells
const plane = { nx: 11, ny: 11, z: Float32Array.from({ length: 121 }, (_, i) => (i % 11) * 100), min: 0, max: 1000 }, fr = { epsg: 32632, e0: 5e5, n0: 5.5e6, w: 10, h: 10 };
ok('[slope] even plane rising 10 % to the east falls to the west', (() => { const s = slopeStats(plane, fr, [[0, 0], [1, 1], [-2, 2]]); return near(s.mean, 10, 0.2) && near(s.falls, 270, 1) && s.steepShare === 0; })());
const pts = [{ kind: 'hydrant', lat: 50.7491, lon: 6.3908, name: '' }, { kind: 'pond', lat: 50.71, lon: 6.3, name: '' }, { kind: 'rescue', lat: 50.72, lon: 6.31, name: '049-10' }, { kind: 'station', lat: 50.73, lon: 6.32, name: 'Löschgruppe Gey' }];
const back = [...encodeCells(pts)].flatMap(([k, c]) => decodeCell(k, c));
ok('[osm] write and read back within a metre or two', back.length === 4 && pts.every((p) => back.some((q) => q.kind === p.kind && q.name === p.name && near(q.lat, p.lat, 2e-5) && near(q.lon, p.lon, 2e-5))));
ok('[osm] cell of a point lies in the cells of its box', cellsIn(50.7, 6.3, 50.8, 6.4).includes(cellOf(50.7491, 6.3908).key));
ok('[osm] tags', kindOf({ emergency: 'fire_hydrant' }) === 'hydrant' && kindOf({ amenity: 'fire_station' }) === 'station' && kindOf({ natural: 'water' }) === null);

// --- severity
ok('[sev] class edges 0.10 / 0.27 / 0.44 / 0.66', [0.09, 0.1, 0.27, 0.44, 0.66].map(classOf).join() === '0,1,2,3,4');
const d = dnbr([3000, 3000, 0, 3000], [1000, 1000, 1000, 1000], [1000, 3000, 1000, 1000], [2000, 1000, 2000, 2000], [4, 4, 4, 4], [5, 5, 5, 9]);
ok('[sev] burnt 0.83, unchanged 0, no data and cloud stay empty', near(d[0], 0.8333, 1e-3) && near(d[1], 0, 1e-6) && Number.isNaN(d[2]) && Number.isNaN(d[3]));
const tl = tally(Float32Array.from([0.7, 0.5, NaN, 0.05, 0.7]), Uint8Array.from([1, 1, 1, 1, 0]), 0.04, 100, null);
ok('[sev] classes add up to the mapped size, clouds stand on their own', near(tl.ha.reduce((a, b) => a + b, 0), 100, 1e-9) && tl.ha[5] === 25 && tl.ha[4] === 25);
ok('[sev] fields do not count without a mapping', tally(Float32Array.from([0.7, 0.7]), Uint8Array.from([1, 1]), 0.04, null, [40, 10]).ha.join() === '0.04,0,0,0,0.04,0');
{ const g = severityGrid(f, [box]), k = maskOf(g, f, [box]).reduce((a, b) => a + b, 0) * (g.stepM / 1000) ** 2; ok('[sev] mask has the area of the outline', near(k, 8, 0.2), k); }
ok('[cog] window of the same zone falls on the right share of the scene', (() => { const at = sceneMap({ epsg: 32632, e0: 550_000, n0: 5_450_000, w: 10, h: 10, stepM: 10 }, { epsg: 32632, transform: [10, 0, 500_000, 0, -10, 5_500_000], shape: [10_980, 10_980] }); const [u, v] = at(0, 0); return near(u, 50 / 109.8, 1e-9) && near(v, 50 / 109.8, 1e-9); })());
ok('[cog] clouds are judged in the picture itself', whiteShare({ data: Uint8ClampedArray.from([255, 250, 255, 255, 40, 60, 40, 255]) }) === 0.5);

// --- soil
const mk = (days, rain = () => 0) => Array.from({ length: days * 24 }, (_, i) => ({ ms: Date.UTC(2026, 5, 1) + i * HOUR, t: 24, rh: 40, r: rain(i), w: 12, fc: false }));
const sd = soilDays(mk(20), 10);
ok('[soil] same chain as fwi.ts', (() => { let c = { ...FWI_STARTUP }; for (const x of sd) { const v = dailyFwi(c, { t: 24, rh: 40, w: 12, r24: 0, month: 6 }); if (!near(v.ffmc, x.f, 1e-9) || !near(v.dmc, x.p, 1e-9) || !near(v.dc, x.q, 1e-9)) return false; c = v; } return sd.length > 15; })());
const last = sd.at(-1), dry = afterRain(last, 0);
ok('[soil] trying out rain matches the next-day equations of fwi.ts (humus, soil)', (() => { const cold = { t: -30, rh: 100, w: 0, month: 6 }; const v = dailyFwi({ ffmc: last.f, dmc: last.p, dc: last.q }, { ...cold, r24: 20 }), a = afterRain(last, 20); return near((Math.exp((244.72 - v.dmc) / 43.43) / 280) * 100, a.h, 1.5) && a.s > dry.s; })());
ok('[soil] more rain never dries', [1, 5, 10, 20, 40].every((r, i, l) => i === 0 || (afterRain(last, r).h >= afterRain(last, l[i - 1]).h && afterRain(last, r).m >= afterRain(last, l[i - 1]).m)));
ok('[soil] a gap ends the chain, nothing is filled in', (() => { const h = mk(20); h[240].t = null; h[251].r = null; const x = soilDays(h, 10); return x.length < sd.length && x.length > 5; })(), soilDays(mk(20), 10).length);
ok('[soil] noon in standard time', noonUtc(6.4) === 11 && noonUtc(-8) === 12 && noonUtc(26) === 10);
ok('[soil] words: dry humus can smoulder; wetting amount is named', /Humus/.test(soilWords({ ...last, p: 79, f: 95 }, 0, true).head) && /Glutnester/.test(soilWords({ ...last, p: 79, f: 95 }, 0, true).text) && rainFor({ ...last, p: 79 }, 42) > 5);

// --- targets and wiring
const entry = { id: 'bh:1', lat: 50, lon: 6, firstMs: T0, lastMs: T0, country: 'DE', effisId: '77', areaKind: 'mapped', areaHa: 339 };
ok('[target] failed shard: the mapping from the index stays, no signals are made up', (() => { const t = historyTarget(entry, null); return t.signals.length === 0 && t.mapped.id === '77' && t.mapped.areaHa === 339; })());
const live = src('src/fire/FireDossier.tsx'), hist = src('src/fire/FireHistoryPanel.tsx'), prim = src('src/fire/dossier/DossierPrimitives.tsx'), lage = src('src/fire/lage/LageTab.tsx'), forst = src('src/fire/forst/ForstTab.tsx'), css = src('src/fire/lage/lageForst.css'), all = lage + forst + src('src/fire/lage/LageForstTabs.tsx') + src('src/fire/lage/lageView.ts') + src('src/fire/forst/soil.ts');
ok('[wiring] both dossiers load the tabs lazily', [live, hist].every((s) => /lazy\(\(\) => import\('\.\/lage\/LageForstTabs'\)\)/.test(s) && /chapter === 4 \|\| chapter === 5/.test(s)) && !/from '\.\/lage\/(LageTab|scene|ground)|from '\.\/forst/.test(live + hist));
ok('[wiring] five chapters with their names', ['Brand', 'Satellit', 'Wetter', 'Lage', 'Forst'].every((t, i) => prim.includes(`{ id: ${i + 1}, title: '${t}'`)));
ok('[wiring] failed detections are said, not shown as "no signal"', /signalsMissing=/.test(live) && /signalsMissing=/.test(hist) && /konnten nicht geladen werden/.test(all));
ok('[honest] front is a direction, no forecast and no official message; severity not checked on site', /keine Vorhersage der Ausbreitung und keine Einsatzmeldung/.test(lage) && /nicht vor Ort geprüft/.test(forst) && /Keine Messung im Bestand/.test(forst));
ok('[honest] sources are named', /© OpenStreetMap-Mitwirkende, nicht vollständig/.test(lage) && /Copernicus Sentinel-2/.test(lage) && /Copernicus Sentinel-2/.test(forst) && /HOURS_LABEL/.test(lage) && /EFFIS/.test(forst) && /ESA WorldCover/.test(forst));
ok('[honest] outside the four countries the list says what is missing', /bisher nur für Deutschland, Österreich, Liechtenstein und die Schweiz/.test(lage) && /Das heißt nicht, dass dort nichts ist/.test(lage));
ok('[honest] a source that does not answer never reads as "none"', /groundL\.kind === 'error' \|\| osmL\.kind === 'error' \? 'nicht erreichbar'/.test(lage) && /!near\.length && groundL\.kind === 'ok'/.test(lage) && /throw new Error\('effis outline'\)/.test(lage));
ok('[words] never "sicher", no "NO-GO", no emoji', !/\b(un)?sicher\b|NO-GO|\p{Extended_Pictographic}/iu.test(all.replace(/©/g, '')));
ok('[ui] smallest type 13.5 px, buttons at least 44 px', [...css.matchAll(/font(?:-size)?:[^;]*?([\d.]+)px/g)].every((x) => +x[1] >= 13.5) && [...css.matchAll(/min-height: (\d+)px/g)].every((x) => +x[1] >= 34) && /\.lf-pill \{[^}]*min-height: 44px/.test(css));

console.log(`\n${n - bad}/${n} checks passed`);
process.exit(bad ? 1 : 0);
