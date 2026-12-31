/**
 * verify:ab — the Autobahn page (audit/autobahn-neu.md): net and way, times and mapping of the operator's messages, the answer in
 * words (weather first; nothing missing is ever called "frei"), the road at a kilometre, addresses, and the producer with failing roads.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-ab.ts
 */
import { abTimes, berlinMs, buildAbNet, mapAbMessage, mapAbMessages, type AbCorridorIn, type AbRaw, type AbSegmentIn } from '../src/road/ab/abBuild.ts';
import { AB_DEAD_MS, abOnce, abRouteKm, abServiceOk, abShort, parseAbLatest, parseAbNet, parseAbNow, type AbLatest, type AbMsg, type AbNet, type LonLat } from '../src/road/ab/abNet.ts';
import { abAhead, abAnswer, abBest, abItems, abShares, type AbKnown } from '../src/road/ab/abSay.ts';
import { AB_SPEED, abDay, abEvents, abRoadOn, abRoadsOf, abTrip, abWays, type AbTrip } from '../src/road/ab/abTrip.ts';
import { abShields } from '../src/road/ab/abDraw.ts';
import { abFcAt, abMotorwayOf, abMotorways, abPoints, abSegMsg, abSegName, abSegWx, abTempColor, type AbModel } from '../src/road/ab/abRoads.ts';
import { AB_DRIVE_URL, AB_SIGNS_URL, AB_TRIP_URL, abLevelOf, abOldUrl, abEnabledFrom, abPointUrl, abSegUrl, abValuesUrl, buildAbUrl, parseAbUrl } from '../src/road/ab/abUrl.ts';
import { abChecks, abHeadline, abLook, abLooks, abPicks, abRoadHead } from '../src/road/ab/abLook.ts';
import { abHazardsOf, abNowMore, abNowRow, abStationFcOf, abWindLetter, abWxAt, type AbCorrWx } from '../src/road/ab/abWeather.ts';
import { abCity } from '../src/road/ab/abCities.ts';
import { abFindPoints, abFindRoads, abFold, abNumber } from '../src/road/ab/abFind.ts';
import { abBinOf, abClean, abKind, abOdd, abSightText, abValueOf } from '../src/road/ab/abKinds.ts';
// @ts-expect-error plain module
import { Messages } from './road/road-traffic.mjs';

let bad = 0, n = 0;
const ok = (name: string, cond: boolean, got?: unknown) => { n++; if (!cond) { bad++; console.log(`FAIL ${name}${got === undefined ? '' : ` — ${JSON.stringify(got)}`}`); } };
const HR = 3_600_000, NOW = berlinMs(2026, 12, 30, 10, 0);

// --- a small net: A1 west → east along 50° N (72 km), A2 north → south crossing it, A3 far away -----------------------------------
const line = (a: LonLat, b: LonLat, k = 20): LonLat[] => Array.from({ length: k + 1 }, (_, i): LonLat => [a[0] + ((b[0] - a[0]) * i) / k, a[1] + ((b[1] - a[1]) * i) / k]);
const corr = (id: string, road: string, l: LonLat[], km: number, x: Partial<AbCorridorIn> = {}): AbCorridorIn => ({ id, road, from: `${id} Anfang`, to: `${id} Ende`, lengthKm: km, line: l, stations: [], ...x });
const seg = (c: string, a: number, b: number, from: string, to: string): AbSegmentIn => ({ id: `${c}/${a}`, corridor: c, from, to, kmFrom: a, kmTo: b, f: { forest: 0.3, h: [200] } });
const C = [corr('a1', 'A1', line([9, 50], [10, 50]), 71.5, { stations: [{ id: 's1', km: 10 }] }), corr('a2', 'A2', line([9.5, 50.4], [9.5, 49.6]), 89), corr('a3', 'A3', line([12, 52], [13, 52]), 68)];
const S = [seg('a1', 0, 20, 'West', 'Mitte'), seg('a1', 20, 36, 'Mitte', 'Autobahnkreuz Kreuz-Nord'), seg('a1', 36, 71.5, 'Autobahnkreuz Kreuz-Nord', 'Ost'), seg('a2', 0, 44, 'Nord', 'Autobahnkreuz Kreuz-Nord'), seg('a2', 44, 48, 'Autobahnkreuz Kreuz-Nord', 'Nah'), seg('a2', 48, 89, 'Nah', 'Süd'), seg('a3', 0, 68, 'Fern;Ferner', 'Weit')];
const ix = buildAbNet(C, S, '2026-12-30T00:00:00Z'), net = parseAbNet(JSON.parse(JSON.stringify(ix.net))) as AbNet;
ok('net: read back whole', net?.c.length === 3 && net.c[0].km.at(-1) === 71.5);
ok('net: one crossing of A1 and A2, none with A3', net.links.length >= 1 && net.links.every((l) => l[0] === 0 && l[2] === 1), net.links);
ok('net: of two names of a junction the first', net.c[2].j[0][1] === 'Fern', net.c[2].j);
ok('net: a broken file is refused', parseAbNet({ schema: 1, product: 'road-tr-net', c: [{}], links: [] }) === null && parseAbNet(null) === null);

const J = (c: string, k: number, name: string) => ({ n: name, c, k });
const T = (a: AbTrip | null): AbTrip => { if (!a) throw new Error('no trip'); return a; };
const t1 = T(abTrip(net, J('a1', 0, 'West'), J('a2', 89, 'Süd')));
ok('way: changes at the crossing', t1.legs.length === 2 && t1.legs[0].dir === 1 && t1.legs[1].dir === 1 && Math.abs(t1.len - 80.5) < 1.5, t1.legs);
const t2 = T(abTrip(net, J('a2', 89, 'Süd'), J('a1', 0, 'West')));
ok('way back: same length, other direction', Math.abs(t2.len - t1.len) < 0.01 && t2.legs.every((l) => l.dir === -1));
ok('way: none to an unconnected motorway', abTrip(net, J('a1', 0, 'West'), J('a3', 10, 'Fern')) === null);
ok('way: a town far from any motorway has none', abTrip(net, { n: 'x', p: [6, 54] }, J('a1', 0, 'West')) === null);
const ub = parseAbNet(JSON.parse(JSON.stringify(buildAbNet([{ ...C[0], unbuilt: [[25, 30]] }], S, '').net))) as AbNet;
ok('way: never over an unbuilt stretch', abTrip(ub, J('a1', 0, 'West'), J('a1', 71.5, 'Ost')) === null && abTrip(ub, J('a1', 36, 'Kreuz'), J('a1', 71.5, 'Ost')) !== null);
ok('names: "Autobahnkreuz" falls away', abShort('Autobahnkreuz München-Ost') === 'München-Ost');

// --- times -------------------------------------------------------------------------------------------------------------------
ok('time: Berlin winter and summer', berlinMs(2026, 12, 30, 10) === Date.UTC(2026, 11, 30, 9) && berlinMs(2026, 7, 1, 10) === Date.UTC(2026, 6, 1, 8));
ok('time: day after the clock change', berlinMs(2026, 3, 29, 12) === Date.UTC(2026, 2, 29, 10) && berlinMs(2026, 10, 25, 12) === Date.UTC(2026, 9, 25, 11));
ok('time: no line = always', abTimes(['Text'], NOW) === null);
ok('time: running to next year = always', abTimes(['Beginn: 01.06.26 um 08:00 Uhr', 'Ende: 30.06.27 um 20:00 Uhr'], NOW) === null);
ok('time: over = never', abTimes(['Beginn: 01.06.26 um 08:00 Uhr', 'Ende: 29.12.26 um 20:00 Uhr'], NOW)?.length === 0);
ok('time: next week = not yet', abTimes(['Beginn: 06.01.27 um 08:00 Uhr', 'Ende: 07.01.27 um 20:00 Uhr'], NOW)?.length === 0);
const night = abTimes(['30.12.26 von 21:00 bis 05:00 Uhr'], NOW);
ok('time: over midnight', night?.length === 1 && night[0][1] - night[0][0] === 8 * HR, night);
const daily = abTimes(['Jeden Mittwoch, Donnerstag zwischen dem 01.12.26 und dem 31.01.27 von 09:00 bis 15:00 Uhr'], NOW);
ok('time: weekdays only (Wed 30, Thu 31)', daily?.length === 2 && daily[0][0] === berlinMs(2026, 12, 30, 9) && daily[1][0] === berlinMs(2026, 12, 31, 9), daily);
ok('time: every day', abTimes(['Jeden Tag zwischen dem 01.12.26 und dem 31.01.27 von 09:00 bis 15:00 Uhr'], NOW)?.length === 3);

// --- mapping -----------------------------------------------------------------------------------------------------------------
const raw = (x: Partial<AbRaw>): AbRaw => ({ identifier: Math.random().toString(36), display_type: 'WARNING', title: 'A1 | Mitte - Ost', description: [], geometry: { type: 'LineString', coordinates: [[9.2, 50], [9.4, 50]] }, ...x });
const map = (s: 'warning' | 'closure' | 'roadworks', x: Partial<AbRaw>, road = 'A1') => mapAbMessage(ix, road, s, raw(x), NOW);
const jam = map('warning', { abnormalTrafficType: 'QUEUING_TRAFFIC', delayTimeValue: '12', startTimestamp: '2026-12-30T08:30:00Z' }) as AbMsg;
ok('map: jam with delay, place, direction', jam.k === 'stau' && jam.m === 12 && jam.d === 1 && Math.abs(jam.a - 14.3) < 0.5 && Math.abs(jam.b - 28.6) < 0.5 && jam.n === 'Mitte - Ost', jam);
ok('map: points the other way = other direction', (map('warning', { geometry: { type: 'LineString', coordinates: [[9.4, 50], [9.2, 50]] } }) as AbMsg).d === -1);
ok('map: a single point has no direction', (map('warning', { geometry: { type: 'Point', coordinates: [9.3, 50] } }) as AbMsg).d === 0);
ok('map: accident, obstruction', (map('warning', { description: ['- Unfall'] }) as AbMsg).k === 'unfall' && (map('warning', { description: ['- Gegenstände auf der Fahrbahn'] }) as AbMsg).k === 'hin');
ok('map: closed road, closed ramp, load limit', (map('closure', { display_type: 'CLOSURE' }) as AbMsg).k === 'zu' && (map('closure', { display_type: 'CLOSURE_ENTRY_EXIT' }) as AbMsg).k === 'as' && (map('closure', { display_type: 'WEIGHT_LIMIT_35' }) as AbMsg).k === 'lkw');
ok('map: roadworks long and short', (map('roadworks', { display_type: 'ROADWORKS' }) as AbMsg).k === 'bau' && (map('roadworks', { display_type: 'SHORT_TERM_ROADWORKS' }) as AbMsg).k === 'tag');
ok('map: off the net, wrong road, no place, later, emergency phone', map('warning', { geometry: { type: 'Point', coordinates: [9.3, 50.2] } }) === 'off-net' && map('warning', {}, 'A77') === 'road' && map('warning', { geometry: undefined }) === 'geometry'
  && map('closure', { description: ['Beginn: 06.01.27 um 08:00 Uhr'] }) === 'later' && map('warning', { description: ['- Notrufsäule gestört'] }) === 'emergency-phone');
const twice = raw({ identifier: 'x' });
ok('map: each message once', mapAbMessages(ix, { A1: { warning: [twice] }, A2: { warning: [twice] } }, NOW).msg.length === 1);

// --- what is known ------------------------------------------------------------------------------------------------------------
const file = (x: Partial<AbLatest>): AbLatest => ({ schema: 1, product: 'road-tr', at: NOW, src: { warning: NOW, closure: NOW, roadworks: NOW }, killed: false, source: '', msg: [], ...x });
ok('service: fresh, too old, never read, switched off, no file', abServiceOk(file({}), 'warning', NOW) && !abServiceOk(file({}), 'warning', NOW + AB_DEAD_MS.warning + 1) && abServiceOk(file({}), 'closure', NOW + AB_DEAD_MS.warning + 1)
  && !abServiceOk(file({ src: { warning: null, closure: NOW, roadworks: NOW } }), 'warning', NOW) && !abServiceOk(file({ killed: true }), 'closure', NOW) && !abServiceOk(null, 'warning', NOW));
ok('file: one broken message is dropped, the rest stays', parseAbLatest(file({ msg: [jam, { k: 'stau' } as AbMsg] }))?.msg.length === 1 && parseAbLatest({}) === null);

const hours = 60, fill = (v: number) => Array.from({ length: hours }, () => v);
const wxOf = (rr: number, t = 50, x: Partial<AbCorrWx> = {}): AbCorrWx => ({ fc: { t0: NOW, run: 'r', p: Array.from({ length: 19 }, (_, i) => ({ k: i * 5, t: fill(t), rr: fill(rr), pp: fill(rr ? 80 : 5), sn: fill(t <= 0 ? 90 : 0), fx: fill(80), vs: fill(9000), rs: fill(t) })) }, st: [], z: [], slotMs: null, ...x });
const dry = () => wxOf(0), ALL: AbKnown = { live: true, closed: true, works: true, gap: [] };
const say = (msg: AbMsg[], known: AbKnown = ALL, dep = 0, wx: (id: string) => AbCorrWx | undefined = dry, t = t1) => { const a = abAnswer(t, abDay(t, abEvents(t, msg), wx, dep, NOW), known); return { ...a.traffic, road: a.why, word: a.head, sum: a.sum }; };
const M = (x: Partial<AbMsg>): AbMsg => ({ k: 'stau', c: 'a1', a: 10, b: 14, d: 1, n: 'West - Mitte', ...x });
ok('answer: free only with everything read', say([]).head === 'Frei' && say([]).why === 'Kein Stau und keine Sperrung gemeldet.', say([]));
const lost: Array<[Partial<AbKnown>, string]> = [[{ live: false }, 'Stau und Unfälle: keine Daten.'], [{ closed: false }, 'Sperrungen: keine Daten.'], [{ live: false, closed: false }, 'Stau und Sperrungen: keine Daten.'], [{ gap: ['A2'] }, 'Für die A\u00a02 fehlen die Meldungen. Sonst ist nichts gemeldet.']];
for (const [k, why] of lost) { const a = say([], { ...ALL, ...k }); ok(`answer: never "frei" with ${JSON.stringify(k)}`, a.head !== 'Frei' && a.why === why, a); }
ok('answer: a gap on a road beside the way does not matter', say([], { ...ALL, gap: ['A3'] }).head === 'Frei');
ok('answer: a short piece without messages is named beside it', (() => { const t = T(abTrip(net, J('a1', 0, 'West'), J('a2', 48, 'x'))); const a = abAnswer(t, abDay(t, [], dry, 0, NOW), { ...ALL, gap: ['A2'] }); return t.legs.length === 2 && a.traffic.head === 'Frei' && a.traffic.why.endsWith('Für die A\u00a02 gibt es keine Meldungen.'); })());
ok('answer: later departure says what is known', say([], ALL, 3).head === 'Keine Sperrung' && say([], { ...ALL, closed: false }, 3).head === 'Keine Daten');
ok('answer: jam with minutes, arrival later', say([M({ m: 12 })]).head === '+12\u00a0min Stau' && say([M({ m: 12 })]).sum !== say([]).sum);
ok('answer: jam without minutes', say([M({})]).head === 'Stau');
ok('answer: jam of the other direction does not count', say([M({ d: -1, m: 12 })]).head === 'Frei' && say([M({ d: -1, m: 12 })], ALL, 0, dry, t2).head.includes('Stau'));
ok('answer: jam off the way does not count', say([M({ a: 60, b: 65 })]).head === 'Frei');
ok('answer: closed beats jam', say([M({ m: 5 }), M({ k: 'zu', c: 'a2', a: 60, b: 62, u: '02.01.2027' })]).head === 'Gesperrt');
ok('answer: closed only at night, driving by day', say([M({ k: 'zu', t: [[NOW + 11 * HR, NOW + 19 * HR]] })]).head === 'Frei' && say([M({ k: 'zu', t: [[NOW + 11 * HR, NOW + 19 * HR]] })], ALL, 12).head === 'Gesperrt');
ok('answer: old road damage is no headline, but on the list', say([M({ k: 'hin', e: ['Fahrbahnschäden'], s: NOW - 90 * 24 * HR })]).head === 'Frei' && abItems(t1, abDay(t1, abEvents(t1, [M({ k: 'hin', e: ['Fahrbahnschäden'], s: NOW - 90 * 24 * HR })]), dry, 0, NOW)).main.length === 1);
ok('answer: jams of now are not told for later', say([M({ m: 12 })], ALL, 3).head === 'Keine Sperrung');
ok('answer: no weather = no data, never dry', say([], ALL, 0, () => undefined).road === 'Fahrbahn: keine Daten.', say([], ALL, 0, () => undefined).road);
ok('answer: words of the road', say([]).road === 'Fahrbahn trocken.' && say([], ALL, 0, () => wxOf(100)).road.startsWith('Fahrbahn fast überall nass') && /^Schnee auf \d+\u00a0km/.test(say([], ALL, 0, () => wxOf(100, -20)).road), say([], ALL, 0, () => wxOf(100, -20)).road);
const works = abItems(t1, abDay(t1, abEvents(t1, [M({ k: 'bau', a: 5, b: 15 }), M({ k: 'bau', a: 10, b: 20 }), M({ k: 'as' })]), dry, 0, NOW));
ok('list: overlapping roadworks count once', works.works.length === 2 && works.worksKm === 15 && works.ramps.length === 1, works.worksKm);
const d1 = abDay(t1, abEvents(t1, [M({ m: 7 })]), dry, 0, NOW);
ok('board: next thing ahead, gone once passed', abAhead(d1, 0)?.head === 'Stau +7 min' && abAhead(d1, 0)?.far === 'in 10 km' && abAhead(d1, 12)?.far === 'jetzt' && abAhead(d1, 20) === null, abAhead(d1, 0));

// --- the road at a place --------------------------------------------------------------------------------------------------------
const c0 = net.c[0], st = (cls: string, rs = 1) => [{ k: 10, id: 's1', n: 'x', cls, rs, ta: 1, wg: null, vis: null }];
ok('road: measured value only for now and near', abWxAt(c0, wxOf(0, 50, { st: st('wet') }), 10, NOW, NOW).measured && !abWxAt(c0, wxOf(0, 50, { st: st('wet') }), 10, NOW + 2 * HR, NOW).measured && !abWxAt(c0, wxOf(0, 50, { st: st('wet') }), 40, NOW, NOW).measured);
ok('road: measured ice is said', abWxAt(c0, wxOf(0, 0, { st: st('ice', -2) }), 10, NOW, NOW).s === 'ice');
ok('road: station "unknown" paints nothing', abWxAt(c0, wxOf(0, 0, { fc: null, st: st('unknown') }), 10, NOW, NOW).s === 'none');
ok('road: beyond the forecast = no data', abWxAt(c0, wxOf(0), 10, NOW + 70 * HR, NOW).s === 'none');
ok('road: row of the map has one letter per 4 km', abNowRow(c0, wxOf(0), NOW) === 'd'.repeat(18), abNowRow(c0, wxOf(0), NOW));
const at = (o: number) => (r: number) => NOW + o * HR + (r / AB_SPEED) * HR, rain = wxOf(0);
if (rain.fc) for (const p of rain.fc.p) p.rr = Array.from({ length: hours }, (_, i) => (i < 5 ? 100 : 0));
if (rain.fc) for (const p of rain.fc.p) p.pp = Array.from({ length: hours }, (_, i) => (i < 5 ? 90 : 0));
const rows = [0, 1, 6].map((o) => abRoadOn(t1, () => rain, at(o), NOW));
ok('departures: waiting for the end of the rain is best; no gain = now', abBest(rows) === 2 && abBest([rows[2], rows[2]]) === 0, rows.map(abShares));
const holes = rows[2].map((w) => ({ ...w, s: 'none' as const }));
ok('departures: an hour without a forecast is never the calmest', abBest([rows[0], holes, rows[2]]) === 2 && abBest([rows[0], holes]) === null && abBest([holes, rows[2]]) === null && abBest([]) === null);

// --- addresses -------------------------------------------------------------------------------------------------------------------
const muc = abCity('München'), nue = abCity('Nürnberg');
const back = parseAbUrl((buildAbUrl({ from: muc!, to: J('a8', 34.5, 'Irschenberg'), dep: 3 })).split('?')[1]);
ok('address: there and back', back.from?.n === 'München' && back.to?.c === 'a8' && back.to.k === 34.5 && back.dep === 3, back);
ok('address: other town by place', Math.abs((parseAbUrl('von=Hoppst%C3%A4dten~49.62~7.20').from?.p?.[1] ?? 0) - 49.62) < 0.01);
ok('address: nonsense is dropped', parseAbUrl('von=<b>&nach=x~y~z&ab=99').from === null && parseAbUrl('ab=99').dep === 0 && nue != null);
ok('address: which surface', abEnabledFrom('') && abEnabledFrom('?von=München&nach=Nürnberg&ab=3') && !abEnabledFrom('?aw=alt') && !abEnabledFrom('?st=x') && !abEnabledFrom('?tab=quellen'));
ok('address: measuring view keeps its mark once', abOldUrl('/autobahnwetter/a8') === '/autobahnwetter/a8?aw=alt' && abOldUrl('/autobahnwetter/a8?aw=alt') === '/autobahnwetter/a8?aw=alt' && abOldUrl('/autobahnwetter/a8?st=x') === '/autobahnwetter/a8?st=x' && abOldUrl('/autobahnwetter/a8/km-034') === '/autobahnwetter/a8/km-034?aw=alt' && abOldUrl('/autobahnwetter?q=1') === '/autobahnwetter?q=1&aw=alt');

const lv = (road: string | null, seg: string | null, q = '') => { const p = abLevelOf(road, seg, q); return 'seg' in p ? `${p.level} ${p.seg}` : 'point' in p ? `${p.level} ${p.point}` : 'road' in p ? `${p.level} ${p.road}` : p.level; };
ok('address: the four levels and the trip', lv(null, null) === 'start' && lv(null, null, '?ansicht=alle') === 'start' && lv('a8', null) === 'road a8' && lv('a8', 'km-034') === 'segment A8-034' && lv('a8', 'x') === 'road a8' && lv('a8', null, '?punkt=P871') === 'point P871'
  && lv(null, null, '?von=München&nach=Nürnberg') === 'trip' && lv(null, null, '?ansicht=strecke') === 'trip' && lv('a8', null, '?punkt=<b>') === 'road a8');
ok('address: links the levels write', abSegUrl('A8.2-034') === '/autobahnwetter/a8-2/km-034' && abPointUrl('a8', 'P871') === '/autobahnwetter/a8?punkt=P871');

ok('address: the tabs, the second way and the drive', [AB_TRIP_URL, AB_DRIVE_URL, AB_SIGNS_URL, abValuesUrl('wg'), abValuesUrl()].map((u) => lv(null, null, u.split('?')[1])).join() === 'trip,drive,signs,values,values' && [AB_DRIVE_URL, AB_SIGNS_URL, abValuesUrl('wg')].every((u) => abEnabledFrom(`?${u.split('?')[1]}`))
  && (() => { const u = buildAbUrl({ from: muc!, to: nue!, dep: 2, way: 1, drive: true }).split('?')[1], b = parseAbUrl(u); return lv(null, null, u) === 'drive' && lv(null, null, u.replace('&fahrt=1', '')) === 'trip' && b.way === 1 && b.dep === 2 && parseAbUrl('weg=7').way === 0; })());

// --- the motorways and their levels ----------------------------------------------------------------------------------------------
const whole = M({ a: 10, b: 30, m: 34 }), part = M({ a: 14, b: 20, m: 14 });
ok('jam: the part inside a longer one does not count twice', abOnce([whole, part]).length === 1 && abOnce([part, whole])[0].m === 34);
ok('jam: other direction, other place, longer delay, equal twins stay', abOnce([whole, { ...part, d: -1 }]).length === 2 && abOnce([whole, M({ a: 28, b: 40, m: 5 })]).length === 2 && abOnce([whole, { ...part, m: 50 }]).length === 2 && abOnce([whole, { ...whole }]).length === 2);
const KN = { live: true, closed: true, gap: [] as string[] };
ok('jam: sign and trip add it once', abShields(net, [whole, part], KN, NOW)[0].word === '+34 min' && Math.round(abDay(t1, abEvents(t1, [whole, part]), dry, 0, NOW).delayH * 60) === 34);
const obsP = { id: 's1', g: 'g', n: 'GMA Bruecke Nord A1', cls: 'dry', rs: 1.2, ta: 2, td: 0, wg: 10, vis: 900, lat: 50, lon: 9.1 } as never;
const pts = abPoints(net, [obsP]), mws = abMotorways(net, [whole, part, M({ k: 'hin', c: 'a2', s: NOW - 90 * 24 * HR })], KN, pts, NOW);
ok('motorway: one per number, troubled first, messages once, old damage left out', mws.length === 3 && mws[0].id === 'a1' && mws[0].traffic.tone === 'zu' && mws[0].msg.length === 1 && mws[1].msg.length === 0, mws.map((r) => [r.id, r.msg.length]));
ok('motorway: point named and placed on its segment', mws[0].st[0]?.n === 'Brücke Nord' && mws[0].seg[0].st.length === 1 && mws[0].seg[1].st.length === 0 && abMotorwayOf(mws, 'a2')?.road === 'A 2' && abMotorwayOf(mws, 'a77') === null);
ok('segment: name and messages of the driven direction', abSegName(mws[0].seg[0]) === 'West – Mitte' && abSegName(mws[0].seg[0], true) === 'Mitte – West' && abSegMsg(mws[0], mws[0].seg[0], false).length === 1 && abSegMsg(mws[0], mws[0].seg[0], true).length === 0, abSegName(mws[0].seg[0]));
const two = abMotorways({ ...net, c: [net.c[0], { ...net.c[2], id: 'a1-2', road: 'A1' }] }, [], KN, pts, NOW);
ok('motorway: two corridors in a row, an odd number from north to south', two.length === 1 && two[0].cs.length === 2 && two[0].cs[0].c.id === 'a1-2' && two[0].cs[1].r0 === 74 && two[0].len === 74 + 71.5, two[0]?.cs.map((x) => x.r0));
const own = new Map(abStationFcOf({ t0Ms: NOW, points: [{ id: 's1', kind: 'station', v: { t: fill(-15), rs: fill(-31), rr: fill(25) } }, { id: 'x', kind: 'axis', v: {} }] }));
const model: AbModel = { net, now: NOW, slot: NOW, msg: [], roads: mws, st: pts, wx: () => wxOf(0, 50), fcOf: (id) => own.get(id), hz: null };
// --- the weather leads, traffic never decides a colour -----------------------------------------------------------------------------
const lv7 = (...v: number[]) => [...v, ...Array.from({ length: 7 - v.length }, () => 0)];
const hzM = (seg: Record<string, { lv: Record<string, number[]>; dir?: Record<string, 0 | 1> }>, x: Partial<AbModel> = {}): AbModel => ({ ...model, wx: (id) => { const c = net.c.find((q) => q.id === id); return c && { ...wxOf(0, 50), z: abHazardsOf(c, seg), slotMs: NOW }; }, hz: { slotMs: NOW, fc: true, of: (id) => abHazardsOf(net.c.find((c) => c.id === id) as AbNet['c'][number], seg) }, ...x });
const sg = mws[0].seg.map((s) => s.id), nowRow = parseAbNow({ schema: 1, product: 'road-tr-now', slotMs: NOW, c: { a1: 'd'.repeat(18) } }), calm = hzM({}), icy = hzM({ [sg[0]]: { lv: { nass: lv7(2, 0, 0) } }, [sg[1]]: { lv: { nebel: lv7(0, 0, 1), quer: lv7(1) } } });
ok('look: a jam does not colour the sign, it stays a side note', abLook(calm, nowRow, mws[0]).tone === '' && abLook(calm, nowRow, mws[0]).word === 'trocken' && mws[0].traffic.word === '+34 min', abLook(calm, nowRow, mws[0]).word);
ok('look: ice turns it red with its km, light wind is not named', (() => { const l = abLook(icy, nowRow, mws[0]); return l.tone === 'zu' && l.word === 'Glätte möglich' && l.z.length === 1 && l.z[0].km === 20 && abRoadHead(l).head === 'Glätte möglich auf 20\u00a0km'; })(), abLook(icy, nowRow, mws[0]).z.map((z) => [z.g, z.km]));
ok('look: another hour, another hazard', abLook(icy, nowRow, mws[0], 2).word === 'Nebel möglich' && abLook(icy, nowRow, mws[0], 2).tone === 'warn' && abLook(icy, nowRow, mws[0], 4).z.length === 0);
ok('look: without hazards and states no data, and the headline says so', abLook({ ...model, wx: () => undefined, st: new Map() }, null, { ...mws[0], st: [] }).tone === 'none' && abHeadline([abLook(model, nowRow, mws[0])]).sub.startsWith('Gefahren durch Wetter: keine Daten.'));
ok('headline: the hazard leads; nothing found is no all-clear', abHeadline(abLooks(icy, nowRow, 0)).head === 'Glätte möglich auf einer Autobahn' && abHeadline(abLooks(calm, nowRow, 0)).sub.endsWith('Das ist keine Entwarnung.') && abLooks(icy, nowRow, 0)[0].road.id === 'a1');
ok('signs: narrowed by weather, traffic last and only for now', abPicks(abLooks(icy, nowRow, 0), 0).map((p) => p.id).join() === 'g,jam' && abPicks(abLooks(icy, nowRow, 2), 2).map((p) => p.id).join() === 'n');
const sunny = hzM({ [sg[0]]: { lv: { sonne: lv7(0, 1, 2) }, dir: { sonne: 1 } } }), ask = (mo: AbModel, back: boolean, h = 0) => Object.fromEntries(abChecks(mo, [mws[0].seg[0]], back, h).map((c) => [c.id, c]));
ok('low sun: blinds one direction only', ask(sunny, true, 1).sun.head === 'kann blenden' && ask(sunny, false, 1).sun.head === 'blendet nicht' && ask(sunny, true).sun.bars.join() === '0,1,2,0,0,0,0' && ask(sunny, true).sun.head === 'kann ab 11 Uhr blenden', ask(sunny, true).sun);
ok('low sun: unknown without a forecast in the hazards', ask({ ...sunny, hz: { ...(sunny.hz as NonNullable<AbModel['hz']>), fc: false } }, true).sun.head === 'keine Daten' && ask(model, true).sun.tone === 'none');
ok('questions: without the hazard file never "none found"', ask(model, false).ice.head === 'nicht bewertet' && ask(model, false).ice.sub === 'Fahrbahn 1,2 °C' && ask(model, false).ice.bars.every((v) => v === null) && ask(model, false).wind.head === 'nicht bewertet', ask(model, false));
ok('low sun: on a trip only when driving towards it', (() => { const c = (id: string) => sunny.wx(id); const [a, b] = [abTrip(net, J('a1', 0, 'x'), J('a1', 71.5, 'y')), abTrip(net, J('a1', 20, 'y'), J('a1', 0, 'x'))].map(T); return !abDay(a, [], c, 1, NOW).patches.some((p) => p.g === 'l') && abDay(b, [], c, 1, NOW).patches.some((p) => p.g === 'l') && abAnswer(b, abDay(b, [], c, 1, NOW), ALL).head === 'Tiefe Sonne'; })());
ok('questions: coldest road measured, gust measured, words', ask(icy, false).ice.head === 'möglich' && ask(icy, false).ice.sub === 'Fahrbahn 1,2 °C' && ask(calm, false).wind.sub === 'Böen 36 km/h' && ask(calm, false).ice.head === 'keine Anzeichen', ask(icy, false));
ok('trip: weather is the word, the jam comes after', (() => { const c = (id: string) => icy.wx(id), a = abAnswer(t1, abDay(t1, abEvents(t1, [whole]), c, 0, NOW), ALL); return a.head === 'Glätte möglich' && a.traffic.head === '+34\u00a0min Stau'; })());
ok('point: own forecast in °C and mm/h, nothing beyond its end', own.size === 1 && abFcAt(own.get('s1'), 'rs', NOW + 2 * HR) === -3.1 && abFcAt(own.get('s1'), 'rr', NOW) === 0.25 && abFcAt(own.get('s1'), 't', NOW + 90 * HR) === null && abFcAt(undefined, 't', NOW) === null);
ok('segment: road temperature is that of its own points, now and later', abSegWx(model, mws[0].seg[0]).rs === 1.2 && abSegWx(model, mws[0].seg[0], 2).rs === -3.1);
ok('colour: no value is never a temperature', abTempColor(null) === '#8A8272' && abTempColor(-0.1) !== abTempColor(0.1));
const frosty = hzM({ [sg[0]]: { lv: { nass: lv7(2) } }, [sg[1]]: { lv: { schnee: lv7(2) } } });
ok('headline: ice and snow are named apart', /Glätte/.test(abHeadline(abLooks(frosty, nowRow, 0)).head) && abLook(frosty, nowRow, mws[0]).z.map((z) => z.g).sort().join() === 'g,s', [abHeadline(abLooks(frosty, nowRow, 0)), abLook(frosty, nowRow, mws[0]).z.map((z) => z.g)]);

// --- searching, the second way, measured values ----------------------------------------------------------------------------------
ok('search: numbers and spellings', abNumber('A 8') === '8' && abNumber('a8') === '8' && abNumber('8') === null && abNumber('8', true) === '8' && abFold('Brücke') === abFold('bruecke') && abFold('Straße') === 'strasse');
const TOWNS = [{ name: 'Kleinort', lat: 50.4, lon: 9.5, pop: 9000 }];
ok('search: a motorway by number, junction and town', abFindRoads(mws, '2')?.map((r) => r.id).join() === 'a2' && abFindRoads(mws, 'fern')?.map((r) => r.id).join() === 'a3' && abFindRoads(mws, 'kleinort', TOWNS)?.map((r) => r.id).join() === 'a2' && abFindRoads(mws, 'xyz')?.length === 0 && abFindRoads(mws, ' ') === null, abFindRoads(mws, 'fern')?.map((r) => r.id));
ok('search: a measuring point by name and motorway', abFindPoints([...pts.values()], mws, 'bruecke')?.length === 1 && abFindPoints([...pts.values()], mws, 'A 1')?.length === 1 && abFindPoints([...pts.values()], mws, 'A 2')?.length === 0 && abFindPoints([...pts.values()], mws, '') === null);
const ring = parseAbNet(JSON.parse(JSON.stringify(buildAbNet([corr('a10', 'A10', line([9, 50], [10, 50]), 71.5), corr('a11', 'A11', line([9, 50], [9, 50.1]), 11), corr('a12', 'A12', line([9, 50.1], [10, 50.1]), 71.5), corr('a13', 'A13', line([10, 50], [10, 50.1]), 11)], [], '').net))) as AbNet, both = abWays(ring, J('a10', 0, 'x'), J('a10', 71.5, 'y'));
ok('ways: the shortest first, the second over another road', both.length === 2 && abRoadsOf(both[0]).join() === 'A10' && abRoadsOf(both[1]).includes('A12') && both[1].len > both[0].len && both[1].net === ring, both.map((t) => [abRoadsOf(t), t.len]));
ok('ways: one where there is no other', abWays(net, J('a1', 0, 'West'), J('a2', 89, 'Süd')).length === 1 && abWays(net, J('a1', 0, 'x'), J('a3', 1, 'y')).length === 0);
const near = Array.from({ length: 6 }, (_, i) => ({ id: `n${i}`, lat: 50 + i * 0.05, lon: 9, h: 200, rs: 1 + i * 0.2, ta: 2, wg: 5, wf: 0, vis: 2000 })), wild = [...near, { ...near[0], id: 'bad', lat: 50.1, rs: 24 }, { ...near[0], id: 'high', lat: 50.12, h: 1200, rs: -5 }] as never as Parameters<typeof abOdd>[0], odd = abOdd(wild);
ok('sensors: far from all neighbours is broken, cold on a mountain is not', [...odd.rs].join() === 'bad' && !odd.ta.size && abClean(wild, odd).find((p) => p.id === 'bad')?.rs === null && abClean(wild, odd).find((p) => p.id === 'bad')?.ta === 2, [...odd.rs]);
const kr = abKind('rs', [-3.2, 0, 14.1]), kw = abKind('wg', [20, 97]);
ok('values: every one lies on the scale, below zero is said', kr.bins[0][0] <= -3.2 && kr.bins.at(-1)![1] > 14.1 && kr.bins[abBinOf(kr, 0)][0] === 0 && kr.bins[abBinOf(kr, -0.1)][1] === 0 && kr.sub([-3.2, 0, 14.1]).includes('Einer davon liegt unter null') && kr.head(-3.2).includes('−3,2 °C') && kw.bins.at(-1)![1] >= 100, kr.sub([-3.2, 0, 14.1]));
ok('values: gusts in km/h, long sight as "at least"', abValueOf({ ...near[0], wg: 10 } as never, 'wg') === 36 && abValueOf({ ...near[0], rs: null } as never, 'rs') === null && abSightText(400) === '400 m' && abSightText(2000) === 'ab 2 km');
const more = abNowMore(c0, wxOf(0, 0), NOW), now0 = { schema: 1, product: 'road-tr-now', slotMs: NOW, c: { a1: abNowRow(c0, wxOf(0, 0), NOW) } };
ok('map file: four views, seven hours each', more.every((r) => r.length === 18 * 7) && more[3][0] === 'd' && abWindLetter(90) === 'a' && abWindLetter(null) === '-', more.map((r) => r.slice(0, 3)));
ok('map file: old and new form are read, a broken addition is dropped', parseAbNow(now0) !== null && !parseAbNow(now0)?.x && !!parseAbNow({ ...now0, at: NOW, x: { a1: more } })?.x && parseAbNow({ ...now0, at: NOW, x: { a1: ['d', '', '', ''] } })?.x === undefined && parseAbNow({ ...now0, at: NOW, x: { a1: ['d'] } }) !== null);

// --- producer: failing roads -----------------------------------------------------------------------------------------------------
const roads = ['A1', 'A2', 'A3', ...Array.from({ length: 57 }, (_, i) => `A${100 + i}`)];
let down: (p: string) => unknown = () => undefined;
const m = new Messages(async (p: string) => { if (!p) return { roads }; const o = down(p); if (o !== undefined) return o; const s = p.split('/')[2]; return { [s]: p.startsWith('A1/') ? [twice] : [] }; });
await m.readRoads();
ok('producer: good reading', await m.readService('warning', NOW) === 0 && await m.readService('closure', NOW) === 0 && m.file(ix, NOW, false).doc.msg.length === 1 && !m.file(ix, NOW, false).doc.gap);
down = (p) => { if (p.startsWith('A2/')) throw new Error('500'); return undefined; };
await m.readService('warning', NOW + 5 * 60_000);
ok('producer: one failed road keeps its last reading …', !m.file(ix, NOW + 6 * 60_000, false).doc.gap && m.src.warning === NOW + 5 * 60_000);
await m.readService('warning', NOW + 40 * 60_000);
ok('producer: … and is named when that is too old', JSON.stringify(m.file(ix, NOW + 40 * 60_000, false).doc.gap) === '["A2"]', m.file(ix, NOW + 40 * 60_000, false).doc.gap);
down = () => { throw new Error('503'); };
await m.readService('warning', NOW + 50 * 60_000);
ok('producer: all failed = no new reading', m.src.warning === NOW + 40 * 60_000);
down = (p) => ({ [p.split('/')[2]]: [] });
await m.readService('warning', NOW + 60 * 60_000);
ok('producer: not one message in Germany = broken, not free', m.src.warning === NOW + 40 * 60_000);
down = () => ({});
await m.readService('closure', NOW + 60 * 60_000);
ok('producer: an answer without the list = broken', m.src.closure === NOW);
ok('producer: switched off = no messages', m.file(ix, NOW, true).doc.msg.length === 0 && !abServiceOk(m.file(ix, NOW, true).doc, 'warning', NOW));
m.roads = roads.slice(1);
ok('producer: a motorway the operator does not list is a gap', m.file(ix, NOW + 40 * 60_000, false).doc.gap?.includes('A1'));
ok('way: length of its legs', Math.abs(abRouteKm(t1.legs) - t1.len) < 1e-9);

console.log(`verify:ab: ${n - bad}/${n} pass`);
process.exit(bad ? 1 : 0);
