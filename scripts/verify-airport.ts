/**
 * verify:airport — the data line of the airport weather (audit/flughafen-daten.md): the recorded DWD files (01.01.2027, byte-exact),
 * the choice of a station, METAR, landings and take-offs, wind layers, quota of adsb.lol, privacy, and the producer with failing
 * sources. No network.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-airport.ts
 */
import { readFileSync } from 'node:fs';
import { adsbEvery, airNow, frameOf, heightAbove, parseAirFlights, parseAirPlaces, parseAirWeather, parseMetar, parsePoi, publicFlight, runwayUse, weatherOf, windLayers, AIR_WW, type AcIn, type AirPlace, type AirSample, type AirWeather } from '../src/airport/airportContract.ts';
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
console.log(`verify:airport ${n - bad}/${n}`);
process.exit(bad ? 1 : 0);
