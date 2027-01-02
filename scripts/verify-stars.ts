/**
 * verify:stars — stargazing (docs/superpowers/specs/2027-01-02-sternennacht-design.md).
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-stars.ts
 */
import { readFileSync } from 'node:fs';
import { clearShare, nightAhead } from '../src/stars/snClear.ts';
import { snCell, snChance, snHit, snStage, type SnInput } from '../src/stars/snChance.ts';
import { altAz, moonAt, moonShadow, planetAt, sidereal, solarEclipse, solarLongitude, sunAt, type SnPlanet } from '../src/stars/snAstro.ts';
import { snHm, snHour } from '../src/stars/snTime.ts';
import { judgeNight, nightName, snNights, type SnStep } from '../src/stars/snNight.ts';
import { limitOf, skyAt } from '../src/stars/snSky.ts';
import { dirName, monthsOf, objectNight, objectsOf, SN_OBJECTS } from '../src/stars/snObjects.ts';
import { snEvents } from '../src/stars/snEvents.ts';
import { cityOf, darkerNear, packLight, readLight, sbAt } from '../src/stars/snLight.ts';
import { nightEntry, packNight, parseSkyIndex, readNight, SKY_GRID, skyStale, stepsAt } from '../src/stars/snMapFile.ts';
import { snAxis } from '../src/stars/snCube.ts';
import { countryAt, countryOf, districtsOf, pointName, SN_KNOWN } from '../src/stars/snPlaces.ts';
import { SN_LIVE, snFlagFrom } from '../src/stars/snFlag.ts';
import { snParse, snUrl } from '../src/stars/snView.ts';
import { mapView, starShare } from '../src/stars/snDrawMap.ts';
import { rankDistricts, startMs } from '../src/stars/snRank.ts';
import { buildLicensePage } from './seo/licenses.mjs';
import { buildPlaceIndex } from '../src/fire/footprint/places.ts';
import { cityBrightness, limitMag, moonGlow, skyBrightness, starCount, twilightGlow } from '../src/stars/snDark.ts';

let bad = 0, n = 0;
const ok = (name: string, cond: boolean, got?: unknown) => { n++; if (!cond) { bad++; console.log(`FAIL ${name}${got === undefined ? '' : ` — ${JSON.stringify(got)}`}`); } };
const near = (a: number | null, b: number, d = 1e-9) => a != null && Math.abs(a - b) <= d;
const U = Date.UTC;
const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./lib/fixtures/stars/${name}.json`, import.meta.url), 'utf8'));

// --- free sky
ok('clear: no cloud', clearShare(0, 0, 0) === 1);
ok('clear: a full veil lets part of the stars through', near(clearShare(0, 0, 100), 0.45), clearShare(0, 0, 100));
ok('clear: low and middle cloud overlap by chance', near(clearShare(50, 50, 0), 0.25), clearShare(50, 50, 0));
ok('clear: full low cloud', clearShare(100, 0, 0) === 0);
ok('clear: a missing layer is never clear', clearShare(null, 0, 0) === null && clearShare(0, undefined, 0) === null && clearShare(0, 0, NaN) === null);
ok('clear: values out of range stay in range', clearShare(-3, 0, 0) === 1 && clearShare(104, 0, 0) === 0);

// --- nights run from noon to noon
const slot = U(2026, 10, 10, 23, 14);
ok('night: the running one', nightAhead(slot, U(2026, 10, 11, 1), 10) === 0);
ok('night: the next evening', nightAhead(slot, U(2026, 10, 11, 18), 10) === 1);
ok('night: the morning after belongs to it', nightAhead(slot, U(2026, 10, 12, 4), 10) === 1);
ok('night: asked at noon, tonight is the running one', nightAhead(U(2026, 10, 10, 12), U(2026, 10, 10, 20), 10) === 0);

// --- chance of a clear sky
const probe: [number[], number, number][] = fixture('chance').probe;
const input = (x: number[]): SnInput => ({ lo: x[0] * 100, mi: x[1] * 100, hi: x[2] * 100, tot: x[3] * 100, t: 10, td: 10 - x[5] * 10, wind: x[6] * 10, rh850: x[7] * 100, rh700: x[8] * 100 });
const worst = Math.max(...probe.map(([x, lead, p]) => Math.abs((snChance(input(x), lead) ?? 9) - p)));
ok('chance: the numbers of the fit', probe.length === 12 && worst < 3e-4, worst);
const calm = input(probe[1][0]);
ok('chance: one missing input, no chance', (Object.keys(calm) as (keyof SnInput)[]).every((k) => snChance({ ...calm, [k]: null }, 20) === null));
ok('chance: no jump between the nights', Array.from({ length: 125 }, (_, h) => Math.abs(snChance(calm, h)! - snChance(calm, h + 1)!)).every((d) => d < 0.03));
ok('chance: stages', snStage(0.7) === 'gut' && snStage(0.699) === 'offen' && snStage(0.3) === 'offen' && snStage(0.299) === 'dicht' && snStage(null) === null);
ok('chance: measured rate of the stage', snHit(24, 'gut') === 76 && snHit(3, 'gut') === 81 && snHit(96, 'gut') === 69 && snHit(24, 'dicht') === 8);
ok('cell: 0.1° node, the same for neighbours', JSON.stringify(snCell(48.137, 11.575)) === JSON.stringify(snCell(48.14, 11.62)) && snCell(40, 11) === null, snCell(48.137, 11.575));

// --- sky against NASA JPL Horizons
const away: Record<string, number> = {};
let phase = 0, mag = 0;
for (const [, body, lat, lon, ms, az, alt, m, , ill] of fixture('jpl').rows as [string, string, number, number, number, number, number, string, string, string][]) {
  const s = sunAt(ms), mo = moonAt(ms), p = body === 'sonne' ? s : body === 'mond' ? mo : planetAt(body as SnPlanet, ms);
  let [a, z] = altAz(p.ra, p.dec, sidereal(ms, lon), lat);
  if (body === 'mond') { a = mo.seenAlt(a); phase = Math.max(phase, Math.abs(mo.ill * 100 - Number(ill))); }
  // not Saturn (ring) and not a planet lost in front of the sun, where the formulas end
  if (body !== 'sonne' && body !== 'mond' && body !== 'saturn' && planetAt(body as SnPlanet, ms).phase < 150) mag = Math.max(mag, Math.abs(planetAt(body as SnPlanet, ms).mag - Number(m)));
  const dz = Math.abs(z - az), d = Math.max(Math.abs(a - alt), Math.min(dz, 360 - dz) * Math.cos(alt * Math.PI / 180));
  away[body] = Math.max(away[body] ?? 0, d);
}
ok('sky: sun, moon and five planets within 0.1°', Object.keys(away).length === 7 && Object.values(away).every((d) => d <= 0.1), away);
ok('sky: moon phase within 1 point', phase <= 1, phase);
ok('sky: brightness of the planets within 0.35 mag', mag <= 0.35, mag);

// --- eclipses: timeanddate.com for the sun (local summer time), NASA decade table for the moon
for (const [city, lat, lon, from, peak, to, part] of [['München', 48.137, 11.575, 608, 671, 737, 50.48], ['Berlin', 52.52, 13.405, 617, 673, 731, 34.08]] as const) {
  const at = (min: number) => solarEclipse(U(2027, 7, 2, 0, 0) + (min - 120) * 60_000, lat, lon).covered;
  const on = Array.from({ length: 300 }, (_, i) => 540 + i).filter((m) => at(m) > 0), top = on.reduce((a, b) => (at(b) > at(a) ? b : a));
  ok(`eclipse of the sun: ${city}`, Math.abs(on[0] - from) <= 2 && Math.abs(on[on.length - 1] - to) <= 2 && Math.abs(top - peak) <= 2 && Math.abs(at(top) * 100 - part) <= 1, [on[0], top, on[on.length - 1], at(top)]);
}
for (const [ms, want] of [[U(2027, 1, 20, 23, 12, 57), -0.057], [U(2028, 0, 12, 4, 13, 2), 0.066], [U(2028, 6, 6, 18, 19, 45), 0.389], [U(2028, 11, 31, 16, 52, 3), 1.246]]) ok(`eclipse of the moon ${new Date(ms).toISOString().slice(0, 10)}`, Math.abs(moonShadow(ms) - want) < 0.03, moonShadow(ms));
ok('sun: longitude of the Quadrantids (IMO: 4 January 2027, 3:25 UT)', Math.abs(solarLongitude(U(2027, 0, 4, 3, 25)) - 283.15) < 0.02, solarLongitude(U(2027, 0, 4, 3, 25)));

// --- darkness
const dark = (fixture('dunkel').rows as [string, number, number][]).map(([, s, y]) => Math.abs(cityBrightness(s) - y));
ok('dark: 35 measured places', dark.length === 35 && dark.reduce((a, b) => a + b) / 35 <= 0.2 && Math.max(...dark) <= 0.7, [dark.reduce((a, b) => a + b) / 35, Math.max(...dark)]);
// Krisciunas & Schaefer 1991 at the zenith, computed separately (scratch check of 02.01.2027): full moon 60° high gives 56.7 units, half moon 5.2
ok('dark: the moon below the horizon adds nothing', moonGlow(-1, 1) === 0);
ok('dark: full moon far brighter than half moon', Math.abs(moonGlow(60, 1) - 56.7) < 0.3 && moonGlow(60, 1) > 7 * moonGlow(60, 0.5), [moonGlow(60, 1), moonGlow(60, 0.5)]);
// Patat et al. 2006, V: 11.84 + 1.518 x − 0.057 x² for a sun 5° + x below the horizon; low places are about 1/0.7 brighter
const un = (m: number) => 10 ** ((22 - m) / 2.5), tw = (x: number) => 22 - 2.5 * Math.log10(0.7 * twilightGlow(-5 - x) + un(21.6));
ok('dark: twilight of the paper, with its night level', [0, 3, 6, 9].every((x) => Math.abs(tw(x) - (11.84 + 1.518 * x - 0.057 * x * x)) < 0.02), [0, 3, 6, 9].map(tw));
ok('dark: twilight fades to nothing', twilightGlow(-18) < 0.01 && Array.from({ length: 300 }, (_, i) => twilightGlow(-i / 10) >= twilightGlow(-(i + 1) / 10)).every(Boolean));
ok('dark: darker sky, more stars', limitMag(22) > limitMag(20) && Math.abs(limitMag(22) - 6.6) < 0.25 && starCount(6.5) > starCount(5) && starCount(4) > 100 && starCount(4) < 250, [limitMag(22), starCount(4), starCount(6.5)]);
ok('dark: all light adds up', skyBrightness({ city: 0, moonAlt: 50, ill: 1, sunAlt: -40 }) < skyBrightness({ city: 0, moonAlt: -5, ill: 1, sunAlt: -40 }));

// --- summary
// --- night
const MUC = { lat: 48.137, lon: 11.575 }, HAM = { lat: 53.55, lon: 9.99 };
const five = snNights(U(2027, 0, 2, 16), MUC.lat, MUC.lon), five1 = snNights(U(2027, 0, 3, 0), MUC.lat, MUC.lon);
ok('night: tonight and four more', five.length === 5 && five.map((n) => n.dateISO).join() === '2027-01-02,2027-01-03,2027-01-04,2027-01-05,2027-01-06');
ok('night: one in the morning still belongs to the running night', five1[0].dateISO === '2027-01-02' && snNights(U(2027, 0, 3, 9), MUC.lat, MUC.lon)[0].dateISO === '2027-01-03');
ok('night: names', five.map((x) => nightName(x, U(2027, 0, 2, 16))).join('|') === 'Heute Nacht|Morgen|Mo auf Di|Di auf Mi|Mi auf Do', five.map((x) => nightName(x, U(2027, 0, 2, 16))));
ok('night: after midnight the coming evening is today, not tomorrow', five1.slice(0, 3).map((x) => nightName(x, U(2027, 0, 3, 0))).join('|') === 'Heute Nacht|Heute Abend|Mo auf Di', five1.map((x) => nightName(x, U(2027, 0, 3, 0))));
const hmNear = (ms: number, h: number, m: number) => { const [a, b] = snHm(ms).split(':').map(Number); return Math.abs(a * 60 + b - h * 60 - m) <= 3; };
ok('night: sunset and sunrise in Munich on 2 January (16:31, 8:04)', hmNear(five[0].setMs, 16, 31) && hmNear(five[0].riseMs, 8, 4), [snHm(five[0].setMs), snHm(five[0].riseMs)]);
ok('night: dark between 12° down and 12° up', Math.abs(skyAt(MUC.lat, MUC.lon, five[0].darkFrom).sun + 12) < 0.05 && Math.abs(skyAt(MUC.lat, MUC.lon, five[0].darkTo).sun + 12) < 0.05 && !five[0].bright);
const north = snNights(U(2027, 5, 21, 16), 54.78, 9.43)[0];
ok('night: midsummer in the north stays bright, two hours around the lowest sun', north.bright && Math.abs(north.darkTo - north.darkFrom - 7_200_000) < 60_000 && skyAt(54.78, 9.43, (north.darkFrom + north.darkTo) / 2).sun < skyAt(54.78, 9.43, north.darkFrom).sun, north);
const spring = snNights(U(2027, 2, 27, 15), MUC.lat, MUC.lon)[0], autumn = snNights(U(2027, 9, 30, 12), MUC.lat, MUC.lon)[0];
// sunrise from the NOAA worksheet, computed separately
ok('night: clock change in spring and autumn', snHm(U(2027, 2, 28, 0, 30)) === '1:30' && snHm(U(2027, 2, 28, 1, 30)) === '3:30' && snHm(U(2027, 9, 31, 1, 30)) === '2:30' && hmNear(spring.riseMs, 7, 3) && hmNear(autumn.riseMs, 6, 56), [snHm(spring.riseMs), snHm(autumn.riseMs)]);
ok('night: full hours without minutes', snHour(U(2027, 0, 2, 20)) === '21' && snHour(U(2027, 0, 2, 20, 30)) === '21:30');

const run = U(2027, 0, 2, 15), n0 = five[0], HR = 3_600_000, at0 = (utc: number) => U(2027, 0, 2, utc);
const steps = (f: (ms: number) => number | null, every = 1, about = false): SnStep[] => Array.from({ length: Math.ceil(20 / every) }, (_, i) => ({ ms: U(2027, 0, 2, 15) + i * every * HR, p: f(U(2027, 0, 2, 15) + i * every * HR), about }));
const dark6 = () => 6, pale = () => 5, judge = (f: (ms: number) => number | null, limit = dark6, every = 1, about = false, now = at0(15)) => judgeNight(n0, steps(f, every, about), limit, run, now);
const inH = (ms: number, a: number, b: number) => ms >= at0(a) && ms <= at0(b);
const two = judge((ms) => (inH(ms, 20, 22) || inH(ms, 26, 28) ? 0.8 : 0.4));
ok('verdict: two windows in one sentence', two.stage === 'gut' && two.sentence === 'Gute Chance von 21 bis 23 und von 3 bis 5 Uhr.', two);
ok('verdict: three windows, the two best are named', judge((ms) => (inH(ms, 18, 20) || inH(ms, 23, 24) || inH(ms, 26, 29) ? 0.8 : 0.1)).sentence === 'Gute Chance von 19 bis 21 und von 3 bis 6 Uhr.', judge((ms) => (inH(ms, 18, 20) || inH(ms, 23, 24) || inH(ms, 26, 29) ? 0.8 : 0.1)).sentence);
ok('verdict: the whole night', judge(() => 0.9).sentence === 'Die ganze Nacht gute Chance.', judge(() => 0.9).sentence);
{
  const hours = (x: typeof north): SnStep[] => Array.from({ length: 24 }, (_, i) => ({ ms: Math.floor(x.setMs / 3_600_000) * 3_600_000 + i * 3_600_000, p: 0.9, about: false }));
  const j = judgeNight(north, hours(north), () => 6, north.setMs, north.setMs - 3_600_000);
  ok('verdict: two hours around midsummer are not the whole night', j.sentence === 'In den zwei dunkelsten Stunden gute Chance.', j.sentence);
  const k = judgeNight(autumn, hours(autumn).map((x) => ({ ...x, p: x.ms >= U(2027, 9, 31, 0) && x.ms <= U(2027, 9, 31, 1) ? 0.9 : 0.1 })), () => 6, autumn.setMs, autumn.setMs);
  ok('verdict: the doubled hour of the clock change is not "von 2 bis 2"', k.sentence === 'Gute Chance gegen 2 Uhr.', k.sentence);
  ok('verdict: over and missing are two different things', judgeNight(five[0], hours(five[0]), () => 6, five[0].setMs, five[0].darkTo + 1).gone === 'vorbei' && judgeNight(five[0], [], () => 6, five[0].setMs, five[0].setMs).gone === 'fehlt' && j.gone === null);
}
ok('verdict: open', judge((ms) => (ms === at0(26) ? 0.6 : 0.35)).sentence === 'Offen, am ehesten gegen 3 Uhr.' && judge((ms) => (ms === at0(26) ? 0.6 : 0.35)).stage === 'offen');
ok('verdict: one good half hour is not a window', judge((ms) => (ms === at0(26) ? 0.72 : 0.35)).stage === 'offen');
ok('verdict: overcast', judge(() => 0.1).sentence === 'Eher bedeckt.' && judge(() => 0.1).stars === 0 && judge(() => 0.1).stage === 'dicht');
ok('verdict: three-hourly values say "etwa" and full hours', judge((ms) => (inH(ms, 21, 27) ? 0.9 : 0.1), dark6, 3, true).sentence === 'Gute Chance etwa von 22 bis 4 Uhr.', judge((ms) => (inH(ms, 21, 27) ? 0.9 : 0.1), dark6, 3, true).sentence);
ok('verdict: missing values are never a chance', judge(() => null).stage === null && judge(() => null).sentence === 'Für diese Nacht fehlt die Vorhersage.' && judge(() => null).stars === 0 && judgeNight(n0, [], dark6, run, at0(15)).stage === null);
ok('verdict: a gap is not bridged', judge((ms) => (inH(ms, 20, 21) || inH(ms, 24, 25) ? 0.9 : inH(ms, 22, 23) ? null : 0.1)).windows.length === 2);
ok('verdict: only what is still to come counts', judge((ms) => (inH(ms, 17, 22) ? 0.9 : 0.1), dark6, 1, false, at0(25)).stage === 'dicht' && judge((ms) => (inH(ms, 17, 22) ? 0.9 : 0.1), dark6, 1, false, at0(25)).windows.length === 0);
ok('verdict: three, two, one star', judge(() => 0.9).stars === 3 && judge(() => 0.9, pale).stars === 2 && judge(() => 0.9, () => 4).stars === 1 && judge((ms) => (inH(ms, 20, 22) ? 0.9 : 0.4)).stars === 2 && judge(() => 0.5).stars === 1);
ok('verdict: how often it held', two.hit === 81 && judgeNight(five[3], steps(() => 0.9).map((x) => ({ ...x, ms: x.ms + 72 * HR })), dark6, run, at0(15)).hit === 76);
ok('verdict: town and moon take stars away', limitOf(0, MUC.lat, MUC.lon)(at0(23)) > limitOf(2000, MUC.lat, MUC.lon)(at0(23)) + 1);

// --- objects
const obj = (id: string) => SN_OBJECTS.find((o) => o.id === id)!;
const seen = (id: string, ms: number, place = MUC) => { const n = snNights(ms, place.lat, place.lon)[0]; return objectNight(obj(id), place, n, limitOf(2, place.lat, place.lon), () => 0.8); };
const jan = U(2027, 0, 2, 16), jul = U(2027, 6, 5, 16);
ok('objects: 28 of them, each with a hint', SN_OBJECTS.length === 28 && SN_OBJECTS.every((o) => o.find.length > 30), SN_OBJECTS.length);
ok('objects: Orion in January, not in July', seen('orion', jan).windows.length > 0 && seen('orion', jul).windows.length === 0);
ok('objects: Scorpius in July, not in December', seen('skorpion', jul).windows.length > 0 && seen('skorpion', U(2027, 11, 5, 16)).windows.length === 0);
ok('objects: the swan high in July', seen('schwan', jul).top.alt > 70);
ok('objects: Sirius never in July', seen('sirius', jul).windows.length === 0);
ok('objects: the plough is always there', [0, 2, 4, 6, 8, 10].every((m) => seen('wagen', U(2027, m, 5, 16)).windows.length > 0));
const merkur = Array.from({ length: 360 }, (_, d) => seen('merkur', U(2027, 0, 2 + d, 15)).samples.filter((x) => x.ok)), days = merkur.filter((x) => x.length);
ok('objects: a few minutes before dawn are not worth a line', !objectsOf(MUC, five[0], limitOf(0, MUC.lat, MUC.lon), () => 0.8).some((x) => x.o.id !== 'merkur' && x.windows.reduce((a, w) => a + w.b - w.a, 0) < HR));
ok('objects: Mercury only now and then and only in twilight', days.length > 15 && days.length < 150 && days.every((d) => d.every((x) => x.alt < 16 && x.sun > -15)), [days.length, Math.max(...days.flat().map((x) => x.alt)), Math.min(...days.flat().map((x) => x.sun))]);
const town = objectsOf(MUC, five[0], limitOf(5000, MUC.lat, MUC.lon), () => 0.8), land = objectsOf(MUC, five[0], limitOf(0, MUC.lat, MUC.lon), () => 0.8);
ok('objects: no window without length', land.every((x) => x.o.id === 'merkur' || x.windows.every((w) => w.b > w.a)));
ok('objects: list only what can be seen, more of it in the country', land.length > town.length && land.every((x) => x.best) && !town.some((x) => x.o.id === 'milchstrasse') && land.some((x) => x.o.id === 'milchstrasse') && !land.some((x) => x.o.id === 'skorpion'), [town.map((x) => x.o.id), land.map((x) => x.o.id)]);
const words = /\b(links|rechts|linke\w*|rechte\w*|Winter\w*|Sommer(?!dreieck)\w*|Frühling\w*|Frühjahr\w*|Herbst\w*|Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|heute|morgen|zurzeit)\b/i;
ok('objects: hints hold all year', SN_OBJECTS.every((o) => !words.test(o.find) && !(o.see ?? []).some((t) => words.test(t))), SN_OBJECTS.filter((o) => words.test(o.find) || (o.see ?? []).some((t) => words.test(t))).map((o) => o.id));
ok('objects: directions', dirName(0) === 'Norden' && dirName(100) === 'Osten' && dirName(225) === 'Südwesten' && dirName(350) === 'Norden');

// --- events
const evs = snEvents(jan, MUC.lat, MUC.lon), ev = (id: string) => evs.find((e) => e.id === id);
ok('events: twelve months in order', evs.every((e, i) => !i || e.ms >= evs[i - 1].ms) && evs.every((e) => e.ms > jan - 86_400_000 && e.ms < jan + 367 * 86_400_000), evs.map((e) => [e.id, e.dateISO]));
ok('events: oppositions to the day', ev('jupiter')?.dateISO === '2027-02-11' && ev('mars')?.dateISO === '2027-02-19' && ev('saturn')?.dateISO === '2027-10-18', [ev('jupiter'), ev('mars'), ev('saturn')].map((e) => e?.dateISO));
ok('events: nights of the meteors', [ev('quadrantiden'), ev('lyriden'), ev('perseiden'), ev('geminiden')].map((e) => e?.dateISO).join() === '2027-01-03,2027-04-22,2027-08-12,2027-12-14', [ev('quadrantiden'), ev('lyriden'), ev('perseiden'), ev('geminiden')].map((e) => [e?.dateISO, e?.when]));
ok('events: the moon ruins the Geminids, not the Quadrantids', /stark/.test(ev('geminiden')!.moon!) && /nicht/.test(ev('quadrantiden')!.moon!), [ev('geminiden')?.moon, ev('quadrantiden')?.moon]);
const sofi = ev('sonnenfinsternis')!, sofiH = snEvents(jan, HAM.lat, HAM.lon).find((e) => e.id === 'sonnenfinsternis')!;
ok('events: eclipse of the sun at the place', hmNear(sofi.fromMs!, 10, 8) && hmNear(sofi.toMs!, 12, 17) && Math.abs(sofi.covered! - 0.505) < 0.01 && sofiH.covered! < 0.35 && /Schutzbrille/.test(sofi.text), [sofi, sofiH.covered]);
const later = snEvents(U(2028, 5, 20, 12), MUC.lat, MUC.lon);
ok('events: eclipses of the moon when it is up', later.filter((e) => e.id === 'mondfinsternis').map((e) => e.dateISO).join() === '2028-07-06,2028-12-31', later.map((e) => [e.id, e.dateISO]));
ok('events: none of the moon in 2027', !evs.some((e) => e.id === 'mondfinsternis'));

// --- files: night of the map
const cells = SKY_GRID.rows * SKY_GRID.cols, chance = Array.from({ length: 3 }, (_, t) => Float32Array.from({ length: cells }, (_, i) => (i % 7 === 0 ? NaN : ((i * 31 + t * 17) % 101) / 100)));
const packed = await packNight(chance), back = await readNight(packed);
ok('map file: there and back within half a percent, gaps stay gaps', back.steps === 3 && chance.every((c, t) => c.every((v, i) => { const b = back.p[t * cells + i]; return Number.isNaN(v) ? b === 255 : Math.abs(b / 100 - v) <= 0.005001; })));
const fails = async (f: () => Promise<unknown>) => { try { await f(); return false; } catch { return true; } };
ok('map file: damaged files are refused', await fails(() => readNight(packed.slice(0, packed.length - 40))) && await fails(() => readNight(new Uint8Array(20))) && await fails(() => packNight([new Float32Array(5)])));
const ptr = (run: string, runAt: string) => ({ run, runAt, path: '', manifest: '', sourceRun: run, sourceRunAt: runAt, ageH: 0, files: 1, bytes: 1 });
const cubeIndex = { latestByTier: { t1: ptr('a', '2027-01-02T09:00:00Z'), t2: ptr('b', '2027-01-02T06:00:00Z'), t3: ptr('c', '2027-01-02T00:00:00Z') } } as never;
const axis = snAxis(cubeIndex, U(2027, 0, 2, 9), U(2027, 0, 8, 12));
ok('cube: one axis, hourly, three-hourly, six-hourly, no time twice', axis.every((a, i) => !i || a.ms > axis[i - 1].ms) && axis[0].ms === U(2027, 0, 2, 9) && axis.filter((a) => a.tier === 't1').length === 49 && axis.find((a) => a.tier === 't2')!.ms === U(2027, 0, 4, 12) && axis.find((a) => a.tier === 't3')!.ms === U(2027, 0, 7, 12), axis.map((a) => `${a.tier}${new Date(a.ms).toISOString().slice(8, 13)}`).filter((_, i) => i > 46));
const entry = { run: '202701020955', runAt: '2027-01-02T09:00:00Z', nights: [{ date: '2027-01-02', file: 'n0.bin', steps: [U(2027, 0, 2, 15), U(2027, 0, 2, 16), U(2027, 0, 2, 17)], about: 0 }] }, idx = { schema: 1, updatedAt: 'x', runs: [entry] };
ok('map index: read, refused, old', parseSkyIndex(idx)?.runs.length === 1 && parseSkyIndex({ schema: 2, runs: [entry] }) === null && parseSkyIndex({ schema: 1, runs: [{ ...entry, run: '../x' }] }) === null && parseSkyIndex({ schema: 1, runs: [{ ...entry, nights: [{ ...entry.nights[0], file: '../../a' }] }] }) === null && !skyStale(entry, U(2027, 0, 2, 20)) && skyStale(entry, U(2027, 0, 2, 22)) && nightEntry(parseSkyIndex(idx)!, '2027-01-02')?.night.file === 'n0.bin' && nightEntry(parseSkyIndex(idx)!, '2027-01-05') === null);
const st = stepsAt(back, { ...entry.nights[0], about: 1 }, SKY_GRID.lat0 + 0.1 * 4, SKY_GRID.lon0 + 0.1 * 9);
ok('map file: steps of a place, about from the named step on', st!.length === 3 && Math.abs(st![1].p! - chance[1][4 * SKY_GRID.cols + 9]) < 0.006 && !st![0].about && st![1].about && stepsAt(back, entry.nights[0], 40, 9) === null);

// --- files: town light
const light = await readLight(await packLight((lat, lon) => 22 - 4 * Math.exp(-((lat - 50) ** 2 + (lon - 10) ** 2) * 20)));
ok('light: there and back', Math.abs(sbAt(light, 50, 10)! - 18) < 0.06 && Math.abs(sbAt(light, 50, 12)! - 22) < 0.06 && sbAt(light, 40, 10) === null);
ok('light: brightness to light sum and back', Math.abs(cityBrightness(cityOf(18)) - 18) < 1e-6 && cityOf(22.1) === 0);
const darker = darkerNear(light, 50, 10, () => true);
ok('light: darker places only where it pays', darker.length >= 2 && darker.every((d, i) => d.km <= d.radius && (!i || d.stars > darker[i - 1].stars * 1.08)) && darkerNear(light, 52, 15, () => true).length === 0 && darkerNear(light, 50, 10, () => false).length === 0, darker);

// --- districts
const placesRaw = JSON.parse(readFileSync(new URL('../public/fire/places-dach.json', import.meta.url), 'utf8')), districts = districtsOf(buildPlaceIndex(placesRaw));
ok('districts: German names', !placesRaw.districts.some((d: string) => /District|Wokrejs|^Geneva$|Rhodes|Bernese|Lucerne/.test(d)), placesRaw.districts.filter((d: string) => /District|Wokrejs|^Geneva$|Rhodes|Bernese|Lucerne/.test(d)).slice(0, 5));
ok('districts: one country each, Baden twice, Neuchâtel once', districts.every((d) => d.places.every((p) => p.country === d.cc)) && districts.filter((d) => d.name === 'Bezirk Baden').map((d) => d.cc).sort().join() === 'AT,CH' && districts.filter((d) => /Neuenburg/.test(d.name)).length === 1 && districts.length > 500, districts.length);
ok('districts: no official prefixes', !districts.some((d) => /^(Kreisfreie Stadt|Politischer Bezirk|Landeshauptstadt)/.test(d.name)));

// --- switch and address
ok('flag: off until Jan says so, query beats storage', SN_LIVE === false && !snFlagFrom('', null) && snFlagFrom('?sn=1', '0') && !snFlagFrom('?sn=0', '1') && snFlagFrom('', '1') && snFlagFrom('', null, true));
{
  const there = (u: string) => snUrl(snParse(u.split('?')[1] ?? ''));
  ok('address: every page comes back as it went', ['/sternennacht', '/sternennacht?ansicht=licht', '/sternennacht?ort=50.498,9.938&himmel=1', '/sternennacht?ort=50.498,9.938&nacht=2027-01-03&objekt=jupiter', '/sternennacht?ort=47.377,8.54&termin=perseiden-2027-08-12'].every((u) => there(u) === u));
  ok('address: a name with odd characters survives', snParse(snUrl({ ...snParse(''), page: 'place', at: { lat: 50, lon: 10, name: 'Bad & Öd, 5 %' } }).split('?')[1]).at?.name === 'Bad & Öd, 5 %');
  const odd = snParse('?ort=99,999&nacht=gestern&ansicht=quatsch&himmel=1');
  ok('address: nonsense falls back', odd.at === null && odd.date === null && odd.layer === 'sterne' && odd.page === 'place');
  ok('address: unknown object or broken place is the map', snParse('?objekt=quatsch').page === 'map' && snParse('?ort=abc').at === null && snParse('?ort=,').at === null);
}
// --- objects: what is over, the year, the moon in the shadow
{
  const night = five[0], limit = limitOf(2, MUC.lat, MUC.lon), all = objectNight(obj('saturn'), MUC, night, limit, () => 0.8), end = all.windows.at(-1)!.b;
  const mid = (all.windows[0].a + end) / 2, rest = objectNight(obj('saturn'), MUC, night, limit, () => 0.8, 15, mid), over = objectNight(obj('saturn'), MUC, night, limit, () => 0.8, 15, end + 3_600_000);
  ok('objects: the best hour of the running night is still to come', rest.best!.ms >= mid && !rest.past && rest.windows.length === all.windows.length, [all.best, rest.best]);
  ok('objects: what has set is over, not invisible', over.best === null && over.past && !all.past);
  const winter = U(2027, 0, 2, 16), of = (id: string) => Object.fromEntries(monthsOf(obj(id), MUC, winter).map((m) => [m.name, `${m.eve ? 'v' : '-'}${m.morn ? 'n' : '-'}`]));
  const sirius = of('sirius'), venus = of('venus'), saturn = of('saturn');
  ok('year: Sirius in December before and after midnight, in January both, in June never', sirius.Dezember === 'vn' && sirius.Januar === 'vn' && sirius.Juni === '--', sirius);
  ok('year: Venus is a morning star in January 2027', venus.Januar === '-n', venus);
  ok('year: Saturn in the evening in January, gone in April', saturn.Januar === 'v-' && saturn.April === '--', saturn);
  ok('year: Mercury and the moon change too fast for months', monthsOf(obj('merkur'), MUC, winter).length === 0 && monthsOf(obj('mond'), MUC, winter).length === 0);
  for (const e of [...snEvents(U(2028, 5, 20, 12), MUC.lat, MUC.lon), ...snEvents(U(2025, 8, 1), MUC.lat, MUC.lon)].filter((x) => x.id === 'mondfinsternis')) ok(`events: the moon is up all through what is said about ${e.dateISO}`, skyAt(MUC.lat, MUC.lon, e.fromMs!).moon >= 0 && skyAt(MUC.lat, MUC.lon, e.toMs!).moon >= 0, [e.when]);
}
// --- hidden: the licence page names nothing of a page that is not there yet
{
  const names = JSON.stringify(buildLicensePage({ stars: false })), shown = JSON.stringify(buildLicensePage({ stars: true }));
  ok('hidden: nothing of it on the licence page', !/d3-celestial|IMO Meteor|Sternennacht/.test(names) && /d3-celestial/.test(shown) && /IMO Meteor/.test(shown));
}
// --- places
ok('places: 8 cities and 7 parks, all inside their country', SN_KNOWN.length === 15 && SN_KNOWN.filter((p) => p.park).length === 7 && SN_KNOWN.every((p) => (p.name === 'Winklmoosalm' ? countryAt(p.lat, p.lon) !== null : countryAt(p.lat, p.lon) === p.cc)), SN_KNOWN.filter((p) => countryAt(p.lat, p.lon) !== p.cc).map((p) => p.name));
{
  const idx = buildPlaceIndex({ source: '', stamp: null, districts: ['Landkreis Fulda', 'Kreisfreie Stadt Gera'], places: [[50.5, 9.9, 'Gersfeld', 0, 'DE', 5000], [50.88, 12.08, 'Gera', 1, 'DE', 90000]] });
  ok('point: at a place it has its name and district', JSON.stringify(pointName(idx, 50.505, 9.905)) === JSON.stringify({ name: 'Gersfeld', sub: 'Landkreis Fulda' }), pointName(idx, 50.505, 9.905));
  ok('point: between places it says how far and where', pointName(idx, 50.59, 9.9).name === 'Nahe Gersfeld' && pointName(idx, 50.59, 9.9).sub === '10 km nördlich von Gersfeld', pointName(idx, 50.59, 9.9));
  ok('point: a town that is its own district names the country', pointName(idx, 50.88, 12.08).sub === 'Deutschland', pointName(idx, 50.88, 12.08));
  ok('point: far from everything or without a list', pointName(idx, 53, 7).name === 'Dein Punkt' && pointName(null, 53, 7).name === 'Dein Punkt');
}
{
  const real = buildPlaceIndex(placesRaw), off = real.places.filter((p) => countryOf(real, p.lat, p.lon) !== p.country);
  ok('places: every listed place lies in its country, also at the border', off.length === 0, off.map((p) => p.name));
  ok('places: far outside stays outside, without a list the outline counts', countryOf(real, 48.857, 2.35) === null && countryOf(real, 50.08, 14.43) === null && countryOf(null, 50.5, 9.9) === 'DE' && countryOf(null, 50.08, 14.43) === null);
  // the map file and the cube take the same cell everywhere
  const f = { steps: 1, p: Uint8Array.from({ length: SKY_GRID.rows * SKY_GRID.cols }, (_, i) => (i % SKY_GRID.cols) % 100) }, g = { steps: 1, p: Uint8Array.from({ length: SKY_GRID.rows * SKY_GRID.cols }, (_, i) => Math.floor(i / SKY_GRID.cols) % 100) }, e = { ...entry.nights[0], steps: [0] };
  const wrong = real.places.filter((p) => { const c = snCell(p.lat, p.lon)!; return Math.round(stepsAt(f, e, p.lat, p.lon)![0].p! * 100) !== Math.round((c.lon - SKY_GRID.lon0) / SKY_GRID.deg) % 100 || Math.round(stepsAt(g, e, p.lat, p.lon)![0].p! * 100) !== Math.round((c.lat - SKY_GRID.lat0) / SKY_GRID.deg) % 100; });
  ok('places: map file and cube read the same cell', wrong.length === 0, wrong.length);
}
// --- start of the clock, districts
{
  const now = U(2027, 0, 2, 12), night = snNights(now, 50.5, 9.9)[0], flat = (p: number): SnStep[] => Array.from({ length: 30 }, (_, i) => ({ ms: U(2027, 0, 2, 12) + i * 3_600_000, p, about: false }));
  const steps = flat(0.1).map((s) => (s.ms >= U(2027, 0, 3, 1) && s.ms <= U(2027, 0, 3, 3) ? { ...s, p: 0.9 } : s)), j = judgeNight(night, steps, limitOf(5, 50.5, 9.9), now, now);
  ok('clock: starts in the middle of the good time', startMs(night, j, now) === U(2027, 0, 3, 2), new Date(startMs(night, j, now)).toISOString());
  ok('clock: in the dark it starts now, on a quarter hour', startMs(night, j, U(2027, 0, 2, 21, 7)) === U(2027, 0, 2, 21, 0), new Date(startMs(night, j, U(2027, 0, 2, 21, 7))).toISOString());
  ok('clock: without a forecast in the middle of the dark time', Math.abs(startMs(night, null, now) - (night.darkFrom + night.darkTo) / 2) <= 450_000);
  const idx = buildPlaceIndex({ source: '', stamp: null, districts: ['Nord', 'Süd', 'Klein'], places: [[53, 10, 'N1', 0, 'DE', 9], [53.1, 10.1, 'N2', 0, 'DE', 9], [53.3, 10.4, 'N3', 0, 'DE', 9], [48, 10, 'S1', 1, 'DE', 9], [48.1, 10.1, 'S2', 1, 'DE', 9], [50, 8, 'K', 2, 'DE', 9]] });
  const light = { data: (await readLight(await packLight((la, lo) => (la > 53.2 && lo > 10.3 ? 21.8 : 21)))).data };
  const rows = rankDistricts(districtsOf(idx), { light, date: night.dateISO, n: 0, stepsAt: (la) => flat(la > 50.5 ? 0.9 : 0.2), runMs: now, nowMs: now });
  ok('districts: the best first, weather of the middle place, darkest place named', rows[0].name === 'Nord' && rows[0].mid.name === 'N2' && rows[0].dark.name === 'N3' && rows[0].judge.stage === 'gut' && rows[1].judge.stage === 'dicht', rows.map((r) => [r.name, r.mid.name, r.dark.name, r.judge.stage]));
  ok('districts: none without a forecast', rankDistricts(districtsOf(idx), { light, date: night.dateISO, n: 0, stepsAt: () => null, runMs: now, nowMs: now }).length === 0);
}
// --- map
ok('map: no stars where it is likely cloudy, all with a good chance', starShare(11) === 0 && starShare(70) === 1 && starShare(90) === 1 && Math.abs(starShare(45) - 0.5) < 1e-9 && starShare(NaN) === 0, [starShare(11), starShare(45), starShare(70)]);
{
  const q = mapView(390, 712, { t: 118, b: 276, x: 14 }, { z: 1, cx: 0.5, cy: 0.5 });
  ok('map: whole map inside the free area of a phone', q.y >= 118 - 1e-6 && q.x >= 14 - 1e-6 && q.x + 189.8 * q.s <= 390 - 14 + 0.5 && q.y + 245 * q.s <= 712 - 276 + 0.5, q);
}

console.log(`verify:stars ${n - bad}/${n} ok`);
if (bad) process.exit(1);
