/**
 * verify:ab — the Autobahn page (audit/autobahn-neu.md): net and way, times and mapping of the operator's messages, the answer in
 * words (nothing missing is ever called "frei"), the road at a kilometre, addresses, and the producer with failing roads.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-ab.ts
 */
import { abTimes, berlinMs, buildAbNet, mapAbMessage, mapAbMessages, type AbCorridorIn, type AbRaw, type AbSegmentIn } from '../src/road/ab/abBuild.ts';
import { AB_DEAD_MS, abRouteKm, abServiceOk, abShort, parseAbLatest, parseAbNet, type AbLatest, type AbMsg, type AbNet, type LonLat } from '../src/road/ab/abNet.ts';
import { abAhead, abAnswer, abBest, abItems, abShares, type AbKnown } from '../src/road/ab/abSay.ts';
import { AB_SPEED, abDay, abEvents, abRoadOn, abTrip, type AbTrip } from '../src/road/ab/abTrip.ts';
import { abOldUrl, abEnabledFrom, buildAbUrl, parseAbUrl } from '../src/road/ab/abUrl.ts';
import { abNowRow, abWxAt, type AbCorrWx } from '../src/road/ab/abWeather.ts';
import { abCity } from '../src/road/ab/abCities.ts';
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
const say = (msg: AbMsg[], known: AbKnown = ALL, dep = 0, wx: (id: string) => AbCorrWx | undefined = dry, t = t1) => abAnswer(t, abDay(t, abEvents(t, msg), wx, dep, NOW), known);
const M = (x: Partial<AbMsg>): AbMsg => ({ k: 'stau', c: 'a1', a: 10, b: 14, d: 1, n: 'West - Mitte', ...x });
ok('answer: free only with everything read', say([]).head === 'Frei' && say([]).why === 'Kein Stau und keine Sperrung gemeldet.', say([]));
const lost: Array<[Partial<AbKnown>, string]> = [[{ live: false }, 'Stau und Unfälle: keine Daten.'], [{ closed: false }, 'Sperrungen: keine Daten.'], [{ live: false, closed: false }, 'Stau und Sperrungen: keine Daten.'], [{ gap: ['A2'] }, 'Für die A\u00a02 fehlen die Meldungen. Sonst ist nichts gemeldet.']];
for (const [k, why] of lost) { const a = say([], { ...ALL, ...k }); ok(`answer: never "frei" with ${JSON.stringify(k)}`, a.head !== 'Frei' && a.why === why, a); }
ok('answer: a gap on a road beside the way does not matter', say([], { ...ALL, gap: ['A3'] }).head === 'Frei');
ok('answer: a short piece without messages is named beside it', (() => { const t = T(abTrip(net, J('a1', 0, 'West'), J('a2', 48, 'x'))); const a = abAnswer(t, abDay(t, [], dry, 0, NOW), { ...ALL, gap: ['A2'] }); return t.legs.length === 2 && a.head === 'Frei' && a.why.endsWith('Für die A\u00a02 gibt es keine Meldungen.'); })());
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

// --- addresses -------------------------------------------------------------------------------------------------------------------
const muc = abCity('München'), nue = abCity('Nürnberg');
const back = parseAbUrl((buildAbUrl({ from: muc!, to: J('a8', 34.5, 'Irschenberg'), dep: 3, all: true }, null)).split('?')[1]);
ok('address: there and back', back.from?.n === 'München' && back.to?.c === 'a8' && back.to.k === 34.5 && back.dep === 3 && back.all, back);
ok('address: other town by place', Math.abs((parseAbUrl('von=Hoppst%C3%A4dten~49.62~7.20').from?.p?.[1] ?? 0) - 49.62) < 0.01);
ok('address: nonsense is dropped', parseAbUrl('von=<b>&nach=x~y~z&ab=99').from === null && parseAbUrl('ab=99').dep === 0 && nue != null);
ok('address: which surface', abEnabledFrom('') && abEnabledFrom('?von=München&nach=Nürnberg&ab=3') && !abEnabledFrom('?aw=alt') && !abEnabledFrom('?st=x') && !abEnabledFrom('?tab=quellen') && !abEnabledFrom('', 'km-034'));
ok('address: measuring view keeps its mark once', abOldUrl('/autobahnwetter/a8') === '/autobahnwetter/a8?aw=alt' && abOldUrl('/autobahnwetter/a8?aw=alt') === '/autobahnwetter/a8?aw=alt' && abOldUrl('/autobahnwetter/a8?st=x') === '/autobahnwetter/a8?st=x' && abOldUrl('/autobahnwetter/a8/km-034') === '/autobahnwetter/a8/km-034' && abOldUrl('/autobahnwetter?q=1') === '/autobahnwetter?q=1&aw=alt');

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
