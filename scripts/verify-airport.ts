/**
 * verify:airport — the data line of the airport weather (audit/flughafen-daten.md): the recorded DWD files (01.01.2027, byte-exact),
 * the choice of a station, METAR, landings and take-offs, wind layers, quota of adsb.lol, privacy, and the producer with failing
 * sources. No network.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-airport.ts
 */
import { readFileSync } from 'node:fs';
import { adsbEvery, airNow, frameOf, heightAbove, parseAirFlights, parseAirPlaces, parseAirWeather, parseMetar, parsePoi, publicFlight, runwayUse, weatherOf, windLayers, AIR_WW, type AcIn, type AirPlace, type AirSample, type AirWeather } from '../src/airport/airportContract.ts';
import { buildAp, rankAps } from '../src/airport/apModel.ts';
import { AP_NAMES } from '../src/airport/apNames.ts';
import { metarExtra, parseTaf, tafHours } from '../src/airport/apReport.ts';
import { buildApUrl, parseApUrl, type ApView } from '../src/airport/apUrl.ts';
import { endsOf, flightWind, fromDir, iceOf, judge, kmh, runways, skyOf, split, sunTimes, surfaceOf, uv, visText, type Now } from '../src/airport/apWeather.ts';
// @ts-expect-error plain module
import { CIRCLES, Dwd, everyMin, Flights, loadPlaces, readAircraft, readMetar, weatherDoc } from './airport/airport-mirror.mjs';

let bad = 0, n = 0;
const ok = (name: string, cond: boolean, got?: unknown): void => { n++; if (!cond) { bad++; console.log(`FAIL ${name}${got === undefined ? '' : ` — ${JSON.stringify(got)}`}`); } };
const throws = (f: () => unknown): boolean => { try { f(); return false; } catch { return true; } };
const rejects = async (f: () => Promise<unknown>): Promise<Error & { waitMs?: number } | null> => { try { await f(); return null; } catch (e) { return e as Error; } };
const HR = 3_600_000, MIN = 60_000, T0 = Date.UTC(2027, 0, 1, 16), NOW = T0 + 75 * MIN;
const fx = (id: string): string => readFileSync(new URL(`./lib/fixtures/airport/${id}-BEOB.csv`, import.meta.url), 'latin1');

// --- places ------------------------------------------------------------------------------------------------------------------
const places = loadPlaces() as AirPlace[], P = (i: string): AirPlace => places.find((p) => p.iata === i)!;
ok('places: 41 airports, each once', places.length === 41 && new Set(places.map((p) => p.iata)).size === 41 && new Set(places.map((p) => p.icao)).size === 41);
ok('places: every runway 600 to 4200 m, heading fits its ends, near the airport', places.every((p) => p.rw.every((r) => {
  const kx = 111_320 * Math.cos(p.la * Math.PI / 180), dx = (r.p[2] - r.p[0]) * kx, dy = (r.p[3] - r.p[1]) * 111_320, h = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
  return r.l >= 600 && r.l <= 4200 && Math.abs(((h - r.h + 540) % 360) - 180) < 3 && Math.hypot((r.p[0] - p.lo) * kx, (r.p[1] - p.la) * 111_320) < 6_000;
})), places.flatMap((p) => p.rw.map((r) => `${p.iata} ${r.a} ${r.h} ${r.l}`)).slice(0, 0));
ok('places: stations within 35 km and 150 m, nearest first', places.every((p) => p.st.every((s, i) => s[2] <= 35 && Math.abs(s[3] - p.el) <= 150 && (i === 0 || s[2] >= p.st[i - 1][2]))));
const nm = (a: number, b: number, c: number, d: number): number => { const R = Math.PI / 180, x = Math.sin((c - a) * R / 2) ** 2 + Math.cos(a * R) * Math.cos(c * R) * Math.sin((d - b) * R / 2) ** 2; return 2 * 3440.065 * Math.asin(Math.sqrt(x)); };
ok('places: 30 km around every airport lies in one of the two circles', places.every((p) => (CIRCLES as number[][]).some(([la, lo, r]) => nm(la, lo, p.la, p.lo) + 16.2 <= r)), places.map((p) => [p.iata, ...(CIRCLES as number[][]).map(([la, lo, r]) => Math.round(r - nm(la, lo, p.la, p.lo)))]).filter((x) => Math.max(x[1] as number, x[2] as number) < 16.2));
ok('places: no circle over the 250 nm of the service', (CIRCLES as number[][]).every((c) => c[2] <= 250));
ok('places: a broken list is refused', parseAirPlaces({ schema: 1, product: 'airport-places', places: [{ iata: 'FRA' }] }) === null && parseAirPlaces(null) === null);

// --- DWD files ----------------------------------------------------------------------------------------------------------------
const fra = parsePoi(fx('10637')), nue = parsePoi(fx('10763')), grz = parsePoi(fx('11240')), zrh = parsePoi(fx('06670'));
ok('dwd: Frankfurt 16 UTC as in the file', JSON.stringify(fra.get(T0)) === JSON.stringify({ vis: 15.6, cb: 340, n: 88, p: 982.4, ww: 8 }), fra.get(T0));
ok('dwd: 25 hours', fra.size >= 24, fra.size);
ok('dwd: rain out of 0 % cloud drops the cover (Nuremberg)', nue.get(T0)?.ww === 8 && nue.get(T0)?.n === undefined && nue.get(T0 - HR)?.n === 13, nue.get(T0));
ok('dwd: Zurich has pressure only', JSON.stringify(zrh.get(T0)) === JSON.stringify({ p: 991 }), zrh.get(T0));
ok('dwd: changed unit, other file, missing column are refused', throws(() => parsePoi(fx('10637').replace(';km;km/h', ';m;km/h'))) && throws(() => parsePoi('<html>')) && throws(() => parsePoi(fx('10637').replace('horizontal_visibility', 'x'))));
ok('dwd: a value out of range is no value', parsePoi(fx('10637').replace(';982,4;', ';82,4;')).get(T0)?.p === undefined);
ok('codes: 31 names of the DWD list', AIR_WW.length === 32 && AIR_WW[5] === 'Nebel' && AIR_WW[8] === 'Regen' && AIR_WW[15] === 'Schneefall' && AIR_WW[31] === 'Böen');

const files = new Map([['10637', fra], ['10763', nue], ['11240', grz], ['06670', zrh]]);
const docOf = (x: Map<string, ReturnType<typeof parsePoi>>, now = NOW): AirWeather => weatherDoc(places, { got: x, at: now, newest: () => T0 }, null, now) as AirWeather;
const wx = docOf(files);
ok('weather: passes the client check', parseAirWeather(JSON.parse(JSON.stringify(wx))) !== null && Object.keys(wx.a).length === 41);
ok('weather: Frankfurt now', airNow(wx, P('FRA'), 'vis', NOW)?.v === 15.6 && airNow(wx, P('FRA'), 'vis', NOW)?.station === 'Frankfurt/Main' && airNow(wx, P('FRA'), 'cb', NOW)?.at === T0);
ok('weather: cloudless Graz shows no base of an earlier hour', airNow(wx, P('GRZ'), 'n', NOW)?.v === 0 && airNow(wx, P('GRZ'), 'cb', NOW) === null, airNow(wx, P('GRZ'), 'cb', NOW));
ok('weather: nothing invented for an airport without a station', airNow(wx, P('LUG'), 'vis', NOW) === null && airNow(wx, P('ZRH'), 'vis', NOW) === null && airNow(wx, P('ZRH'), 'p', NOW)?.v === 991);
ok('weather: too old is no value', airNow(wx, P('FRA'), 'vis', T0 + 3 * HR) === null && airNow(wx, P('FRA'), 'vis', T0 + 2.5 * HR) !== null);
{
  const p: AirPlace = { ...P('FRA'), el: 100, st: [['a', 'A', 1, 100], ['b', 'B', 20, 160]] }, h = (v: object): Map<number, object> => new Map([[T0, v]]);
  const w = weatherOf(p, new Map([['a', h({ p: 1000 })], ['b', h({ vis: 4, cb: 200, n: 90, p: 1001 })]]), T0, NOW);
  ok('weather: each value from the nearest station that has it', w.p?.s === 0 && w.vis?.s === 1 && w.ww === undefined, w);
  ok('weather: cloud base counted from the height of the airport', w.cb?.h[0] === 260);
  ok('weather: base below the airport becomes 0, not negative', weatherOf({ ...p, el: 400 }, new Map([['b', h({ cb: 100, n: 90 })]]), T0, NOW).cb?.h[0] === 0);
  const old = weatherOf(p, new Map([['a', new Map([[T0 - 5 * HR, { vis: 1 }]])], ['b', h({ vis: 4 })]]), T0, NOW);
  ok('weather: a silent station gives way to the next', old.vis?.s === 1);
}

// --- METAR --------------------------------------------------------------------------------------------------------------------
const m = parseMetar('METAR EDDF 011550Z AUTO 11006KT 9999 -RA SCT008 BKN013 02/02 Q0981 RERA TEMPO 15015G25KT 3000 RA BKN008', NOW);
ok('metar: values before the trend only', m?.vis === 10 && m.q === 981 && JSON.stringify(m.cl) === '[["SCT",244],["BKN",396]]' && m.wx.join() === '-RA' && m.at === Date.UTC(2027, 0, 1, 15, 50), m);
ok('metar: CAVOK, fog, vertical sight', parseMetar('METAR LSZH 011550Z 00000KT CAVOK M02/M04 Q1012', NOW)?.vis === 10 && parseMetar('METAR LSZH 011550Z 00000KT 0300 R16/0550N FZFG VV001 M02/M02 Q1012', NOW)?.wx.join() === 'FZFG');
ok('metar: day of the month before', parseMetar('METAR LSZH 312350Z 00000KT CAVOK M02/M04 Q1012', Date.UTC(2027, 0, 1, 0, 10))?.at === Date.UTC(2026, 11, 31, 23, 50));
ok('metar: NIL and nonsense', parseMetar('METAR LSZH 011550Z NIL', NOW) === null && parseMetar('hello', NOW) === null);

// --- landings, take-offs, privacy -----------------------------------------------------------------------------------------------
const F = frameOf(P('MUC')), e = F.ends.find((x) => x.n === '26R')!, hd = (Math.atan2(e.ux, e.uy) * 180 / Math.PI + 360) % 360;
/** An aircraft `d` metres along the axis of 26R from its threshold (negative = before), `side` metres beside it. */
const ac = (d: number, ft: number, vr: number, x: Partial<AcIn> = {}, side = 0): AcIn => ({ hex: 'aaa001', flight: 'DLH1AB  ', t: 'A20N', alt_baro: ft, track: hd, baro_rate: vr, roll: 0, wd: 250, ws: 20, lon: P('MUC').lo + (e.x + e.ux * d + e.uy * side) / F.kx, lat: P('MUC').la + (e.y + e.uy * d - e.ux * side) / 111_320, seen_pos: 0, ...x });
const use = (a: AcIn): string => { const u = runwayUse(F, a, Math.max(0, heightAbove(a.alt_baro as number, 1013.25, P('MUC').el))); return u ? u.k + u.r : '-'; };
const ftAt = (mtr: number): number => (mtr + P('MUC').el) / 0.3048;
ok('runway: on final to 26R', use(ac(-8000, ftAt(420), -700)) === 'L26R', use(ac(-8000, ftAt(420), -700)));
ok('runway: 20 km out on the glide path', use(ac(-20_000, ftAt(1050), -700)) === 'L26R');
ok('runway: taking off', use(ac(4500, ftAt(500), 2200)) === 'S26R', use(ac(4500, ftAt(500), 2200)));
ok('runway: overflight, crossing track, other parallel', use(ac(-8000, ftAt(2500), 0)) === '-' && use(ac(-8000, ftAt(420), -700, { track: (hd + 90) % 360 })) === '-' && use(ac(-8000, ftAt(420), -700, {}, 2300)) !== 'L26R');
ok('runway: without a track no runway', use(ac(-8000, ftAt(420), -700, { track: undefined })) === '-');
ok('privacy: only airliners with an airline callsign are named', publicFlight(ac(0, 0, 0)).f === 'DLH1AB' && publicFlight({ flight: 'DEABC', t: 'C172' }).f === '' && publicFlight({ flight: 'DEABC', t: 'A320' }).t === '' && publicFlight({ flight: 'NJE123', t: 'C56X' }).f === '');
{
  const S = new Flights(places, null, null, NOW), q = (): number => 1013.25;
  S.add([ac(-20_000, ftAt(1050), -700), ac(4500, ftAt(500), 2200, { hex: 'bbb002', flight: 'DEXYZ', t: 'C172' })], NOW, q);
  S.add([ac(-2_000, ftAt(110), -700)], NOW + 5 * MIN, q);
  const d = S.doc(NOW + 5 * MIN, 5, false), s = JSON.stringify(d), st = S.state(NOW + 10 * MIN), fl = d.a.MUC.fl;
  ok('flights: one landing with two points, one unnamed take-off', fl.length === 2 && fl[0].f === 'DLH1AB' && fl[0].p.length === 2 && fl[1].k === 'S' && fl[1].f === '' && fl[1].t === '', fl);
  ok('flights: no aircraft address and no private callsign in any file', !/aaa001|bbb002|DEXYZ|C172/.test(s + JSON.stringify(st)));
  ok('flights: passes the client check', parseAirFlights(JSON.parse(s)) !== null && d.every === 5);
  const N = new Flights(places, JSON.parse(s), JSON.parse(JSON.stringify(st)), NOW + 8 * MIN);
  N.add([ac(300, ftAt(10), -300)], NOW + 8 * MIN, q);
  ok('handover: the next run goes on with the same landing', N.doc(NOW + 8 * MIN, 5, false).a.MUC.fl.length === 2 && N.doc(NOW + 8 * MIN, 5, false).a.MUC.fl[0].p.length === 3);
  ok('handover: aircraft numbers are not shared', N.no('ccc') > Math.max(...Object.values(st.s as Record<string, AirSample[]>).flat().map((x) => x[4])));
  N.add([ac(-9_000, ftAt(450), -700, { hex: 'ddd', flight: 'EWG1' })], NOW + 4 * HR, q);
  ok('flights: older than 3 h are gone', N.doc(NOW + 4 * HR, 5, false).a.MUC.fl.length === 1);
  ok('flights: switched off = no flights, no wind', Object.keys(N.doc(NOW, 5, true).a).length === 0 && parseAirFlights(N.doc(NOW, 5, true))?.killed === true);
  const G = new Flights(places, null, null, NOW);
  G.add([ac(-8000, ftAt(420), -700, { alt_baro: 'ground' }), ac(-8000, ftAt(420), -700, { seen_pos: 300, hex: 'x' }), ac(-8000, ftAt(420), -700, { roll: 25, hex: 'y', flight: 'SWR1' })], NOW, q);
  ok('flights: no old position, no wind out of a turn', G.doc(NOW, 5, false).a.MUC.fl.length === 1 && G.doc(NOW, 5, false).a.MUC.fl[0].p[0][4] === null && G.doc(NOW, 5, false).a.MUC.w.length === 0);
}
// --- wind layers -----------------------------------------------------------------------------------------------------------------
{
  const s = (h: number, dir: number, kt: number, a: number, near: 0 | 1 = 1): AirSample => [NOW, h, dir, kt, a, near];
  ok('wind: median over north', (() => { const w = windLayers([s(300, 350, 20, 1), s(300, 10, 20, 2), s(310, 0, 20, 3)]).w; return w.length === 1 && w[0][1] === 0 && Math.round(w[0][2]) === 20 && w[0][4] === 3; })());
  ok('wind: one aircraft alone is no layer further up', windLayers([s(1800, 200, 30, 1), s(1810, 200, 30, 1)]).w.length === 0);
  const far = windLayers([s(200, 90, 10, 1, 0), s(200, 90, 10, 2, 0), s(1800, 270, 40, 1, 0), s(1800, 270, 40, 2, 0)]);
  ok('wind: from far around only above 1050 m, and it says so', far.w.length === 1 && far.w[0][0] === 1800 && far.wide, far);
  ok('wind: enough aircraft of its own, nothing from around', !windLayers([1, 2, 3].flatMap((i) => [s(300, 200, 20, i), s(1800, 200, 30, i)]).concat([s(1800, 90, 90, 9, 0)])).wide);
}
// --- quota -----------------------------------------------------------------------------------------------------------------------
for (const quota of [500, 1000, 7200]) {
  let c = 0;
  for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2027, 0, 2); t += Math.max(30_000, everyMin(t, quota) * MIN)) c += CIRCLES.length;
  ok(`quota: ${quota} a day is kept`, c <= quota && (quota > 2000 || c > quota * 0.8), c);
}
ok('quota: 5 min by day without a key, never under a minute', Math.abs(adsbEvery(500, 2).day - 5) < 0.01 && adsbEvery(1e6, 2).day === 1);

// --- failing sources --------------------------------------------------------------------------------------------------------------
const res = (status: number, body: unknown = null, headers: Record<string, string> = {}): Response => new Response(body === null ? null : typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
{
  const two = [P('FRA'), P('NUE')].map((p) => ({ ...p, st: p.st.slice(0, 1) }));
  let mode = 'ok', bodies = 0;
  const D = new Dwd(two, async (u: string, o: { headers: Record<string, string> }) => { if (mode === 'down') return res(503); if (o.headers['if-none-match'] === 'x') return res(304); bodies++; return res(200, fx(/(\d{5})-/.exec(u)![1]), { etag: 'x' }); });
  await D.read(NOW); await D.read(NOW + 10 * MIN);
  ok('dwd: an unchanged file is not loaded again', bodies === 2 && D.at === NOW + 10 * MIN);
  mode = 'down';
  ok('dwd: down ⇒ the last values stay, with their time', (await D.read(NOW + 20 * MIN)) === 2 && D.at === NOW + 10 * MIN && D.got.size === 2 && D.newest(NOW) === T0);
  ok('dwd: nothing ever read ⇒ no file instead of an empty one', weatherDoc(two, new Dwd(two), null, NOW) === null);
  const over = await rejects(() => readAircraft(async () => res(429, {}, { 'retry-after': '7200' }), undefined));
  ok('adsb: over the quota it waits as told', over?.waitMs === 7200_000, over?.waitMs);
  ok('adsb: without a time at least 15 min', (await rejects(() => readAircraft(async () => res(429), undefined)))?.waitMs === 15 * MIN);
  ok('adsb: an empty sky is an error', (await rejects(() => readAircraft(async () => res(200, { ac: [] }), undefined)))?.message === 'no aircraft');
  let keyed = ''; await readAircraft(async (_u: string, o: { headers: Record<string, string> }) => { keyed = o.headers['x-api-key']; return res(200, { ac: [{ hex: 'a' }] }); }, 'k1');
  ok('adsb: a key is sent when there is one', keyed === 'k1');
  const M = await readMetar(two, NOW, async () => res(200, [{ icaoId: 'EDDF', rawOb: 'METAR EDDF 011650Z 11006KT CAVOK 02/02 Q0981', rawTaf: 'TAF EDDF …' }, { icaoId: 'EDDN', rawOb: 'METAR EDDN 011050Z 11006KT CAVOK 02/02 Q0981' }, { icaoId: 'XXXX', rawOb: 'METAR XXXX 011650Z 11006KT CAVOK 02/02 Q0981' }]));
  ok('metar: known airports only, old ones left out', Object.keys(M).join() === 'FRA' && M.FRA.taf === 'TAF EDDF …');
  ok('metar: off by default, then no source line for it', wx.src.metar === null && !/METAR/.test(wx.source) && /METAR/.test((weatherDoc(places, { got: files, at: NOW, newest: () => T0 }, { at: NOW, a: M }, NOW) as AirWeather).source));
}
// --- the page: address ---------------------------------------------------------------------------------------------------------------
for (const v of [{ v: 'karte', mode: 'wetter' }, { v: 'karte', mode: 'radar' }, { v: 'flughaefen' }, { v: 'landungen', k: 'L' }, { v: 'landungen', k: 'S' }, { v: 'flughafen', id: 'fra', tab: 'jetzt' }, { v: 'flughafen', id: 'zrh', tab: 'himmel' }] as ApView[]) {
  const u = new URL(buildApUrl(v), 'https://x'), seg = u.pathname.split('/')[2];
  ok(`url: ${u.pathname}${u.search} leads back to the same view`, JSON.stringify(parseApUrl(seg, u.search)) === JSON.stringify(v), parseApUrl(seg, u.search));
}
ok('url: unknown parts are no page, unknown tabs the first one', parseApUrl('frankfurt', '') === null && parseApUrl('../x', '') === null && (parseApUrl('FRA', '?b=quatsch') as { tab: string }).tab === 'jetzt' && (parseApUrl(null, '?k=quatsch') as { mode: string }).mode === 'wetter');
ok('names: every airport has a German name', places.every((p) => !!(AP_NAMES as Record<string, string>)[p.iata]), places.filter((p) => !(AP_NAMES as Record<string, string>)[p.iata]).map((p) => p.iata));

// --- the page: wind on a runway ----------------------------------------------------------------------------------------------------------
const near = (a: number, b: number, d = 0.01): boolean => Math.abs(a - b) <= d;
ok('wind: from ahead, from the right, from the left', near(split(uv(250, 20), 250).h, 20) && near(split(uv(250, 20), 250).x, 0) && near(split(uv(340, 20), 250).x, 20) && near(split(uv(160, 20), 250).x, -20) && near(split(uv(70, 20), 250).h, -20));
ok('wind: names where it comes from', fromDir(250) === 'West' && fromDir(225) === 'Südwest' && fromDir(359) === 'Nord' && kmh(10) === 19);
ok('runways: both directions lie opposite, in line, as long as published', places.every((p) => { const E = endsOf(p); return E.length === p.rw.length * 2 && p.rw.every((r, i) => { const [a, b] = E.filter((e) => e.i === i); return near(Math.abs(((a.hd - b.hd + 540) % 360) - 180), 180, 0.01) && near(a.x + a.ux * a.len, b.x, 1) && near(a.y + a.uy * a.len, b.y, 1) && Math.abs(a.len - r.l) < 700; }); }));
const calm: Now = { at: NOW, t: 8, td: 2, rh: 66, ff: 4, dd: 250, g: null, vis: 10_000, visMore: true, cl: [], base: null, sky: true, blind: false, wx: [], rvr: [], q: 1013, night: false };
{
  const F = P('FRA'), west = runways(F, { ...calm, ff: 20 }, {}), used = runways(F, { ...calm, ff: 20 }, { L07R: 9, S18: 4 });
  ok('runways: without flights the direction against the wind', west.every((r) => r.head >= 0) && west.some((r) => r.n === '25C'), west.map((r) => r.n));
  ok('runways: with flights the direction flown, most used first', used[0].n === '07R' && used[0].land === 9 && used[0].head < 0 && used[1].n === '18' && used[1].start === 4, used.map((r) => r.n));
  ok('runways: gusts count, a changing direction counts in full', near(runways(F, { ...calm, ff: 10, dd: 340, g: 30 }, {}).find((r) => r.n === '25C' || r.n === '07C')!.qx, 30, 0.3) && runways(F, { ...calm, ff: 16, dd: null }, {}).every((r) => r.qx === 16));
  const J = (m: Partial<Now>): ReturnType<typeof judge> => judge(F, { ...calm, ...m }, {});
  ok('level: calm', J({}).l === 0 && J({}).text === 'Ruhiges Flugwetter');
  ok('level: nothing reported is not called calm', J({ ff: null, dd: null, vis: null }).text === 'Keine Wetterwerte');
  ok('level: sight 5 km and 1500 m', J({ vis: 4900 }).r.vis === 1 && J({ vis: 1400 }).r.vis === 2 && J({ vis: 5000 }).r.vis === 0);
  ok('level: cloud 300 m and 90 m', J({ base: 290, cl: [['OVC', 290]] }).r.cloud === 1 && J({ base: 60, cl: [['OVC', 60]] }).r.cloud === 2);
  ok('level: freezing rain is rough, freezing fog is not called rain', /gefrierender Regen/i.test(J({ wx: ['FZRA'] }).text) && J({ wx: ['FZRA'] }).l === 2 && !/Regen/i.test(J({ wx: ['FZFG'], vis: 300 }).text), J({ wx: ['FZFG'], vis: 300 }).text);
  ok('level: thunder first, at most two things', /^Gewitter und /.test(J({ wx: ['TSRA'], ff: 40, g: 50, vis: 1000 }).text) && J({ wx: ['TSRA'] }).l === 2);
  ok('surface and ice', surfaceOf({ ...calm, t: -1, wx: ['-RA'] }).lv === 2 && surfaceOf({ ...calm, wx: ['RA'] }).t === 'wohl nass' && iceOf({ ...calm, t: 1, td: 0.5 }) === 1 && iceOf({ ...calm, t: null }) === null && iceOf(calm) === 0);
  ok('sky: snow before rain, fog by sight, few clouds', skyOf({ ...calm, wx: ['RASN'] }) === 'sn' && skyOf({ ...calm, vis: 800 }) === 'fg' && skyOf({ ...calm, cl: [['FEW', 900]] }) === 'pc' && skyOf(calm) === 'ok');
  ok('sight in words', visText(calm) === 'über 10 km' && visText({ vis: 64_000, visMore: false }) === '64 km' && visText({ vis: 800, visMore: false }) === '800 m' && visText({ vis: null, visMore: false }) === 'keine Daten');
  const w = flightWind({ f: 'DLH1', t: 'A320', k: 'L', r: '25C', at: NOW, p: [[8.7, 50, 0, 900, 250, 40], [8.6, 50, 0, 300, 340, 20], [8.58, 50, 0, 20, 250, 9]] } as unknown as Parameters<typeof flightWind>[0], endsOf(F), calm);
  ok('flight: bars from high to low, the ground last, the strongest named', w.bars.length === 3 && w.bars[0].h === 900 && w.bars[1].x > 19 && w.bars[2].h === 0 && w.bars[2].ff === 4 && w.top?.ff === 40, w);
}

// --- the page: reports ------------------------------------------------------------------------------------------------------------------
{
  const m = metarExtra('METAR EDDF 011650Z 25012G25KT 210V280 0600 R25C/P2000 R25L/0550N FZFG VV001 M02/M03 Q0981 TEMPO 30030KT 05/05');
  ok('report: wind with gust, frost, runway sight, hidden sky; the trend is not "now"', m.wind?.ff === 12 && m.wind.g === 25 && m.wind.dd === 250 && m.t === -2 && m.td === -3 && m.rvr.length === 1 && m.rvr[0][0] === '25L' && m.rvr[0][1] === 550 && m.blind, m);
  ok('report: still and changing wind have no direction', metarExtra('METAR X 011650Z 00000KT').wind?.dd === null && metarExtra('METAR X 011650Z VRB02KT').wind?.dd === null && near(metarExtra('METAR X 011650Z 25010MPS').wind!.ff, 19.4, 0.05));
  const now = Date.UTC(2026, 11, 31, 20), raw = 'TAF EDDF 311700Z 3118/0124 25010KT 9999 SCT030 BECMG 0100/0102 BKN008 3000 -RA PROB30 TEMPO 0104/0106 0400 FG VV001 FM011200 30025G40KT CAVOK', H12 = tafHours(raw, now, 24), h = (t: number) => H12.find((x) => x.t === t)!;
  ok('forecast: across the new year, every hour once', parseTaf(raw, now)!.length === 4 && H12.length === 24 && H12[0].t === now, parseTaf(raw, now)?.length);
  ok('forecast: basic weather, change, passing spell, new weather', h(now).vis === 10_000 && h(now).base === null && h(Date.UTC(2027, 0, 1, 3)).vis === 3000 && near(h(Date.UTC(2027, 0, 1, 3)).base!, 244, 1) && h(Date.UTC(2027, 0, 1, 5)).vis === 400 && h(Date.UTC(2027, 0, 1, 7)).vis === 3000 && h(Date.UTC(2027, 0, 1, 13)).vis === 10_000 && h(Date.UTC(2027, 0, 1, 13)).s === 40 && h(Date.UTC(2027, 0, 1, 13)).base === null, H12.map((x) => [new Date(x.t).getUTCHours(), x.vis, x.base, x.s]));
  ok('forecast: unreadable text gives nothing', tafHours('TAF EDDF NIL', now, 12).length === 0 && parseTaf('TAF EDDF 311700Z 3118/0124 25010KT BECMG kaputt', now) === null);
}

// --- the page: one airport out of the files ------------------------------------------------------------------------------------------------
{
  const bare = buildAp(P('FRA'), null, null, null, NOW);
  ok('airport: nothing read ⇒ nothing claimed', bare.now.ff === null && bare.now.t === null && bare.now.vis === null && bare.rain === null && bare.wind === null && bare.flights.length === 0 && bare.v.text === 'Keine Wetterwerte');
  const rep = (at: number): AirWeather => ({ ...wx, a: { ...wx.a, FRA: { ...wx.a.FRA, m: parseMetar('METAR EDDF 011650Z 25012KT 4000 -SN BKN005 M01/M02 Q0981', at) } } }) as AirWeather;
  const t = Date.UTC(2027, 0, 1, 16, 50), a = buildAp(P('FRA'), rep(t), null, null, NOW), old = buildAp(P('FRA'), rep(t), null, null, NOW + 6 * HR);
  ok('airport: the report fills wind, sight, cloud, weather and says so', a.now.ff === 12 && a.now.vis === 4000 && a.now.t === -1 && a.now.base !== null && near(a.now.base, 152, 2) && a.now.wx.includes('-SN') && a.from.wind?.km === 0 && a.from.vis?.name === 'EDDF' && a.v.l >= 1 && /Schnee/.test(a.v.text), [a.now, a.v.text]);
  ok('airport: an old report is not "now"', old.now.ff === null && old.raw === null);
  ok('list: rough weather first', rankAps([bare, a])[0] === a);
}
{
  const [up, down] = sunTimes(50.03, 8.56, Date.UTC(2027, 0, 1, 12)), m = (x: number) => new Date(x).getUTCHours() * 60 + new Date(x).getUTCMinutes();
  ok('sun: Frankfurt on 1 January 08:25 to 16:34', near(m(up), 7 * 60 + 25, 4) && near(m(down), 15 * 60 + 34, 4), [new Date(up).toISOString(), new Date(down).toISOString()]);
}
console.log(`verify:airport ${n - bad}/${n}`);
process.exit(bad ? 1 : 0);
