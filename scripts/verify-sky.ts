/**
 * verify-sky.ts — gate of the sky dashboard (audit/dashboard.md §14), pure: no browser, no network.
 *   npm run verify:sky
 * Sun against published times, sunshine hours, the real place from a hand-made tile, skyline against a drawn ridge, hours/days across the clock change, sentences, lanes, warnings.
 */
import { readFileSync } from 'node:fs';
import { moonAt, sunAt, sunDay } from '../src/dashboard/sky/skyAstro.ts';
import { AZ0, AZ_N, AZ_STEP, ridgeOf, skylineAt, skylineTop, type Skyline } from '../src/dashboard/sky/skyline.ts';
import { dayLanes, dayLine, deg, H, midnight, nextMidnight, pollenWord, skyDays, skyHours, skyWord, snowShare, spans, sunny, sunshine, sunWhen, sunWord, trendFrom, warnHeight, windFrom } from '../src/dashboard/sky/skyModel.ts';
import { readTile } from '../src/dashboard/sky/mvt.ts';
import { addChurch, buildTown, CAM_D, houseHeight, ringArea, soften, stepBack, tileMetres, tileXY, toHouse, type House } from '../src/dashboard/sky/skyTown.ts';
import { project, viewOf } from '../src/dashboard/sky/skyTownDraw.ts';
import { hhmm, localParts } from '../src/dashboard/format.ts';
import type { DayHour, DayVM } from '../src/dashboard/model/types.ts';

let n = 0; const bad: string[] = [];
const ok = (c: unknown, what: string) => { n++; if (!c) bad.push(what); };
const eq = (a: unknown, b: unknown, what: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: ${JSON.stringify(a)} statt ${JSON.stringify(b)}`);
const T = (s: string) => Date.parse(s);
const near = (ms: number | null, iso: string, min: number, what: string) => ok(ms != null && Math.abs(ms - T(iso)) <= min * 60_000, `${what}: ${ms == null ? 'nie' : new Date(ms).toISOString()}`);

// (1) Sun and moon. Berlin: 31.12. 8:17–16:02 CET, 21.6. 4:43–21:33 CEST (almanac).
const flat = () => -0.833, B: [number, number] = [52.52, 13.405];
const w = sunDay(midnight(T('2026-12-31T12:00Z')), nextMidnight(midnight(T('2026-12-31T12:00Z'))), ...B, flat), s = sunDay(midnight(T('2026-06-21T12:00Z')), nextMidnight(midnight(T('2026-06-21T12:00Z'))), ...B, flat);
near(w.up, '2026-12-31T07:17Z', 5, 'Berlin Winter Aufgang'); near(w.down, '2026-12-31T15:02Z', 5, 'Berlin Winter Untergang');
near(s.up, '2026-06-21T02:43Z', 5, 'Berlin Sommer Aufgang'); near(s.down, '2026-06-21T19:33Z', 5, 'Berlin Sommer Untergang');
ok(s.upAz > 44 && s.upAz < 52 && w.upAz > 125 && w.upAz < 132, `Azimut Aufgang ${s.upAz} / ${w.upAz}`);
ok(Math.abs(sunAt(T('2026-06-21T11:08Z'), ...B).alt - 60.9) < 0.6, 'Mittagshöhe Sommer 60,9°');
for (const [iso, p] of [['2026-12-24T01:28Z', 180], ['2026-08-12T17:37Z', 0], ['2026-12-17T05:43Z', 90]] as const) { const d = Math.abs(((moonAt(T(iso), ...B).phase - p + 540) % 360) - 180); ok(d < 8, `Mondphase ${iso}: ${d.toFixed(1)}° daneben`); }

// (2) Skyline: a wall 1000 m above the eye, 5–5.4 km to the south.
const wall = (_: number, lat: number) => (lat < 47.5 - 5 / 111.2 && lat > 47.5 - 5.4 / 111.2 ? 1740 : 700);
const r = ridgeOf(47.5, 11, 740, [3, 9, 0.1], wall), at = (az: number) => Math.round((az - AZ0) / AZ_STEP);
ok(r.a.length === AZ_N && Math.abs(r.a[at(180)] - 11.2) < 0.5 && r.h[at(180)] === 1740 && Math.abs(r.d[at(180)] - 5.1) < 0.2, `Wand im Süden ${r.a[at(180)]}° ${r.d[at(180)]} km`);
ok(r.a[at(90)] <= 0, 'nach Osten frei');
const sky: Skyline = { eye: 740, ridges: [r] };
ok(skylineAt(sky, 180) === r.a[at(180)] && skylineAt(sky, 90) === 0 && skylineAt(sky, 10) === 0 && skylineAt(null, 180) === 0 && skylineTop(null) === 0, 'Horizont lesen, außerhalb flach');
ok(ridgeOf(47.5, 11, 740, [3, 9, 0.1], () => NaN).a.every((a) => a === -2), 'fehlende Kacheln: flach, keine Zahl erfunden');
const hid = sunDay(midnight(T('2026-12-31T12:00Z')), nextMidnight(midnight(T('2026-12-31T12:00Z'))), 47.5, 11, (az) => (az > 170 && az < 190 ? 40 : 0));
ok(hid.seen.length === 2 && hid.up! < hid.seen[0][0] + 1 && hid.seen[1][0] > hid.seen[0][1], 'Berg im Süden teilt den Sonnentag');

// (3) Midnights across the clock changes.
for (const d of ['2026-03-29', '2026-10-25', '2026-12-31', '2026-06-30']) for (const h of ['00:30', '06:00', '22:30']) {
  const m = midnight(T(`${d}T${h}Z`)), p = localParts(m), e = localParts(nextMidnight(m));
  ok(p.h === 0 && p.mi === 0 && p.dayKey === localParts(T(`${d}T${h}Z`)).dayKey && e.h === 0 && e.dayKey !== p.dayKey, `Mitternacht ${d} ${h}`);
}
eq((nextMidnight(midnight(T('2026-03-29T12:00Z'))) - midnight(T('2026-03-29T12:00Z'))) / H, 23, 'Tag der Sommerzeit');
eq((nextMidnight(midnight(T('2026-10-25T12:00Z'))) - midnight(T('2026-10-25T12:00Z'))) / H, 25, 'Tag der Winterzeit');

// (4) Hours and days.
const hour = (t: number, x: Partial<DayHour> = {}): DayHour => ({ t, t10: 1, t50: 3, t90: 5, td: 0, rh: 80, w10: 1, w50: 2, w90: 3, gust: 5, dir: 225, pr: 0, prP90: 0, pWet: 0.1, pSnow: null, clct: 50, clcl: 20, clcm: 20, clch: 40, ps: 1000, snowline: null, ...x });
const now = T('2026-12-31T08:20Z'), t0 = T('2026-12-31T08:00Z');
const vmDay = (hours: DayHour[], i = 0, conf = 'hoch'): DayVM => ({ key: localParts(hours[0]?.t ?? t0 + i * 24 * H).dayKey, icon: { kind: 'cloud' }, text: { t: 'wechselhaft, etwas Regen', o: 'P01' }, conf: { pct: 80, text: { t: conf, o: 'P01' }, cls: 'good' }, detail: { hours } }) as unknown as DayVM;
const g = skyHours([vmDay([hour(t0 - H), hour(t0, { t50: 0 }), hour(t0 + 3 * H, { t50: 6, dir: 90, snowline: 900 }), hour(t0 + 12 * H)])], now);
eq(g.map((h) => (h.t - t0) / H), [0, 1, 2, 3], 'ab der laufenden Stunde, Lücke von 3 h gefüllt, nach 9 h Ende');
ok(g[1].t50 === 2 && g[2].t50 === 4 && g[1].snowline === null, 'linear dazwischen, Fehlendes bleibt leer');
eq(skyHours([], now), [], 'ohne Tage leer');
const long = Array.from({ length: 336 }, (_, i) => hour(t0 + i * H, { t50: 5 * Math.sin(i / 4), pr: i % 30 === 0 ? 1 : 0 })), vmDays = Array.from({ length: 14 }, (_, i) => vmDay(long.filter((h) => localParts(h.t).dayKey === localParts(t0 + i * 24 * H).dayKey), i, i < 3 ? 'hoch' : i < 6 ? 'mäßig' : i < 8 ? 'unsicher' : 'sehr unsicher'));
const hs = skyHours(vmDays, now), days = skyDays(hs, vmDays);
eq(hs.length, 14 * 24 - 9, '14 Kalendertage ab 9 Uhr, je Stunde'); ok(days.length === 14 && days[0].name === 'Heute' && days[1].name === 'Morgen' && days[2].name === 'Samstag' && days[2].date === '2.1.', `Tage ${days.map((d) => d.name + d.date)}`);
ok(days.every((d, i) => (i ? d.a === days[i - 1].b : d.a === 0) && d.b > d.a) && days[13].b <= 336, 'Tage ohne Lücke');
eq(trendFrom(days), 6, 'Trend spätestens ab Tag 7'); eq(trendFrom(days.map((d) => ({ ...d, conf: d.i >= 4 ? 'sehr unsicher' : 'hoch' }))), 4, 'Trend ab dem ersten „sehr unsicher"');

// (5) Sentences. Today from 9 Uhr; rain by index.
const say = (f: (i: number) => Partial<DayHour>, conf = 'hoch', from = t0, len = 40, at = from) => { const l = Array.from({ length: len }, (_, i) => hour(from + i * H, f(i))), v = [vmDay(l, 0, conf)], x = skyHours(v, at), d = skyDays(x, v)[0]; return dayLine(x, d, 6); };
eq(say(() => ({ t50: 3 })).text, 'Es bleibt trocken. Heute noch bis 3°.', 'trocken');
eq(say((i) => ({ pr: i < 3 ? 1 : 0, t50: 4 + (i % 2) })).text, 'Regen bis 12 Uhr, danach trocken. Heute noch bis 5°, nicht unter 4°.', 'Regen jetzt');
eq(say((i) => ({ pr: i >= 5 && i < 8 ? 1 : 0, pSnow: 0.5, t50: i % 2 ? -3 : 1 })).text, 'Regen und Schnee von 14 bis 17 Uhr. Heute noch bis 1°, Frost bis −3°.', 'Schneeregen später, Frost');
eq(say((i) => ({ pr: i < 2 || (i > 5 && i < 9) ? 1 : 0, t50: -2, pSnow: 1 })).text, 'Schnee bis 11 und von 15 bis 18 Uhr. Heute noch bis −2°, Frost bis −2°.', 'zwei Spannen');
eq(say((i) => ({ pr: i > 11 ? 1 : 0, t50: 6 })).text, 'Regen von 21 bis 24 Uhr. Heute noch bis 6°.', 'bis Mitternacht heißt 24 Uhr');
eq(say(() => ({ pr: 1, t50: 6 }), 'hoch', T('2026-12-31T14:00Z')).text, 'Regen, vorerst ohne Pause. Heute noch bis 6°.', 'Regen ohne Ende');
ok(/^Immer wieder Regen/.test(say((i) => ({ pr: i % 4 < 2 ? 1 : 0, t50: 6 })).text), 'viele Schauer');
eq(say((i) => ({ t50: i > 5 ? -4 : 1 }), 'hoch', T('2026-12-31T21:00Z')).text, 'Es bleibt trocken. In der Nacht bis −4°.', 'spät am Abend: die Nacht');
ok(/verlässlich|Verlässlichkeit/.test(['hoch', 'mäßig', 'unsicher'].map((c) => say(() => ({}), c).trust).join()) && ![...['hoch', 'mäßig', 'unsicher', 'sehr unsicher'].map((c) => Object.values(say(() => ({}), c)).join()), dayLine(hs, days[9], 6).text + dayLine(hs, days[9], 6).trust].join().match(/sicher/), 'kein „sicher/unsicher"');
ok(/^Eher wechselhaft, /.test(dayLine(hs, days[9], 6).text), 'Trendtag nur Richtung');
for (const d of days) ok(!/NaN|undefined|null/.test(JSON.stringify([dayLine(hs, d, 6), dayLanes(hs, d, { seen: [] })])), `Tag ${d.i} ohne Fehlwerte`);

// (6) Words, lanes, warnings.
eq([skyWord(hour(0, { clct: 10 }), false), skyWord(hour(0, { clct: 10 }), true), skyWord(hour(0, { clct: 95 }), false), skyWord(hour(0, { clct: null }), false), skyWord(hour(0, { pr: 3 }), false), skyWord(hour(0, { pr: 0.2, t50: -1 }), false), skyWord(hour(0, { pr: 1, t50: 1 }), false)], ['Sonnig', 'Klar', 'Bedeckt', '', 'Starker Regen', 'Leichter Schneefall', 'Schneeregen'], 'Zustandswörter');
eq([snowShare(hour(0, { pSnow: 0.2, t50: -5 })), deg(-0.4), deg(-7.6), deg(null), windFrom(359), windFrom(225)], [0.2, '0°', '−8°', '–', 'Nord', 'Südwest'], 'Kleinformate');
eq(spans(0, 8, (i) => [0, 1, 3, 6].includes(i)), [[0, 4], [6, 7]], 'Spannen, eine Stunde Pause trennt nicht');
const L = Array.from({ length: 15 }, (_, i) => hour(t0 + i * H, { pr: i < 4 ? 1 : 0, pSnow: i < 2 ? 1 : 0, t50: i > 9 ? -1 : 2, gust: i === 5 ? 12 : 3, clct: i > 3 ? 20 : 90 })), LV = [vmDay(L)], LX = skyHours(LV, now), LD = skyDays(LX, LV)[0];
const lanes = dayLanes(LX, LD, { seen: [[t0 + 2 * H, t0 + 6.5 * H]] });
eq(lanes.map((l) => l.bars.map((b) => [(b.from - t0) / H, (b.to - t0) / H, b.snow])), [[[0, 2, true], [2, 4, false]], [[4, 6.5, undefined]], [[10, 15, undefined]], [[5, 6, undefined]]], 'Bahnen');
eq([lanes[0].name, dayLanes(LX, { ...LD, b: 2 }, { seen: [] })[0].name, dayLanes(LX, { ...LD, a: 2 }, { seen: [] })[0].name], ['Regen, Schnee', 'Schnee', 'Regen'], 'Bahn nennt, was fällt');
eq(dayLanes([hour(t0, { gust: null, clct: null })], { ...LD, a: 0, b: 1 }, { seen: [] }).map((l) => l.none), ['bleibt trocken', 'keine Angabe', 'kein Frost', 'keine Angabe'], 'Fehlendes heißt „keine Angabe"');
eq(['Es treten oberhalb 1500 m Böen auf', 'oberhalb von 2.000 m', 'oberhalb 800 Meter', 'bis 1000 m', null].map(warnHeight), [1500, 2000, 800, null, null], 'Höhe aus dem Warntext');
eq([null, -1, 0, 0.5, 1, 2, 3].map(pollenWord), ['–', '–', 'keine', 'keine bis gering', 'gering', 'mittel', 'hoch'], 'Pollenstufen des DWD');
eq(hhmm(midnight(now)), '00:00', 'Uhr');

// (7) Sunshine: only where the lane „Sonne" has a bar, weighted by the clear part of the sky.
{
  const C = (f: (i: number) => number | null) => { const l = Array.from({ length: 15 }, (_, i) => hour(t0 + i * H, { clct: f(i) })), v = [vmDay(l)], x = skyHours(v, now); return [x, skyDays(x, v)[0]] as const; };
  const up = { seen: [[t0 + 1 * H, t0 + 6.5 * H]] as Array<[number, number]> };
  const dull = sunshine(...C(() => 95), up), clear = sunshine(...C(() => 0), up), part = sunshine(...C((i) => (i < 3 ? 90 : 50)), up), none = sunshine(...C(() => null), up), hill = sunshine(...C(() => 0), { seen: [] });
  eq([dull, clear, part, none, hill].map(sunWord), ['keine Sonne', 'etwa 5½\u00a0Std.', 'etwa 2\u00a0Std.', 'keine Angabe', 'keine Sonne'], 'Sonnenstunden: trüb, klar, halb bedeckt, ohne Angabe, hinter dem Berg');
  ok(dull.hours === 0 && clear.hours === 5.5 && part.hours === 1.75 && none.hours === null, 'Sonnenstunden als Zahl');
  eq([sunWhen(clear), sunWhen(dull), sunWhen(sunshine(...C(() => 0), { seen: [[t0 + 3 * H, t0 + 3.4 * H]] }))], ['zwischen 10 und 16 Uhr', '', 'gegen 12 Uhr'], 'wann die Sonne scheint');
  eq(sunshine(...C(() => 0), up, t0 + 5 * H).hours, 1.5, 'heute zählt nur, was noch kommt');
  eq([0, 50, 60, 65, 70, 95, null].map((c) => sunny(c)), [1, 1, 0.5, 0.25, 0, 0, 0], 'Sonnenscheibe verschwindet unter dichten Wolken');
  for (const c of [0, 30, 64, 66, 80, 100]) { const s = sunshine(...C(() => c), up), l = dayLanes(...C(() => c), up)[1]; ok((s.from != null) === (l.bars.length > 0), `Kachel und Bahn gleich bei ${c} %`); }
}

// (8) The real place: tile reader, outlines, churches, direction of view.
{
  const vi = (v: number): number[] => (v < 128 ? [v] : [(v & 127) | 128, ...vi(Math.floor(v / 128))]), zz = (v: number) => (v < 0 ? -2 * v - 1 : 2 * v), msg = (f: number, b: number[]) => [...vi((f << 3) | 2), ...vi(b.length), ...b], str = (s: string) => [...new TextEncoder().encode(s)];
  const poly = (rings: number[][][]) => { let x = 0, y = 0; return rings.flatMap((r) => r.flatMap(([a, b], i) => { const d = [...vi(zz(a - x)), ...vi(zz(b - y))]; x = a; y = b; return i === 0 ? [9, ...d] : i === 1 ? [...vi(((r.length - 1) << 3) | 2), ...d] : d; }).concat(15)); };
  const sq = (x: number, y: number, a: number, b: number) => [[x, y], [x + a, y], [x + a, y + b], [x, y + b]], hole = (x: number, y: number, a: number, b: number) => [[x, y], [x, y + b], [x + a, y + b], [x + a, y]];
  const lat = 50.685, lon = 8.29, [X, Y] = tileXY(lat, lon), M = tileMetres(lat) / 4096, tx = Math.floor(X), ty = Math.floor(Y), px = Math.round((X - tx) * 4096), py = Math.round((Y - ty) * 4096), m = (v: number) => Math.round(v / M);
  ok(Math.abs(tileMetres(lat) - 1549) < 3, 'Kachelbreite bei 50,7° Nord');
  const tags = msg(2, [...vi(0), ...vi(0)]), feat = (type: number, geom: number[], t = tags) => msg(2, [...t, 24, type, ...msg(4, geom)]);
  // one feature with two houses (one with a courtyard), as the tiles merge them: 100 m east, and 200 m south of the place
  const buildings = msg(3, [...msg(1, str('building')), ...feat(3, poly([sq(px + m(100), py, m(20), m(10)), sq(px, py + m(200), m(30), m(30)), hole(px + m(8), py + m(208), m(10), m(10))])), ...msg(3, str('render_height')), ...msg(4, [40, 12]), 40, ...vi(4096)]);
  const pois = msg(3, [...msg(1, str('poi')), ...msg(2, [...msg(2, [0, 0, 1, 1]), 24, 1, ...msg(4, [9, ...vi(zz(px + m(15))), ...vi(zz(py + m(215)))])]), ...msg(3, str('class')), ...msg(3, str('subclass')), ...msg(4, msg(1, str('place_of_worship'))), ...msg(4, msg(1, str('christian'))), 40, ...vi(4096)]);
  const read = readTile(new Uint8Array([...buildings, ...pois]).buffer, ['building', 'poi']);
  eq([read.building.features[0].tags, read.building.features[0].geom.length, read.building.extent, read.poi.features[0].tags], [{ render_height: 12 }, 3, 4096, { class: 'place_of_worship', subclass: 'christian' }], 'Kachel gelesen');
  const town = buildTown(lat, lon, [{ x: tx, y: ty, layers: read }], () => 0, 600), east = town.houses.find((h) => h.x > 50), south = town.houses.find((h) => h.kind === 'church');
  ok(town.houses.length === 3 && east && Math.abs(east.x - 110) < 1 && Math.abs(east.y + 5) < 1 && Math.abs(east.a - 10) < 0.6 && east.h === 12, 'zusammengefasste Umrisse werden einzelne Häuser, Innenhof ist keins');
  ok(south && Math.abs(south.y + 215) < 1 && town.houses.some((h) => h.kind === 'tower' && h.h > south.h && h.x < south.x), 'Kirche mit Turm im Westen');
  eq(buildTown(lat, lon, [], () => 0, 600).houses.length, 0, 'ohne Kacheln kein Haus');
  const v = viewOf(390, 380), at = (x: number, y: number, z = 0) => project(v, x, y, z);
  ok(at(100, 0)[0] < 195 && at(-100, 0)[0] > 195 && at(0, 0)[0] === 195, 'Blick nach Süden: Osten links, Westen rechts');
  ok(at(0, -500)[1] < at(0, 0)[1] && at(0, 200)[1] > at(0, 0)[1] && at(0, 0, 20)[1] < at(0, 0)[1] && Math.abs(at(0, 0)[1] - 351.5) < 0.1, 'fern oben, nah unten, Ort fest im Bild');
  const tower = (x: number): House => ({ ...(toHouse([0, 0, 0, 9, 9, 9, 9, 0, 0, 0], 30, null) as House), x, y: 0, kind: 'tower' });
  ok(viewOf(390, 380, [tower(210)]).x0 > 20 && viewOf(390, 380, [tower(-210)]).x0 < -20 && viewOf(390, 380, [tower(0)]).x0 === 0 && Math.abs(viewOf(390, 380, [tower(5000)]).x0) < 1, 'dreht sich nur so weit, dass der Kirchturm ins Bild kommt');
  const dom = (y: number, h = 150): House => ({ ...tower(-100), y, h });
  ok(stepBack([dom(370)], 370) >= 75 && stepBack([dom(-100)], 370) === 0 && stepBack([], 370) === 0 && stepBack([dom(370, 30), dom(0)], 370) <= 150, 'tritt zurück, wenn der Dom sonst zu nah steht, sonst nicht');
  eq([houseHeight(12, 100, 0.5), houseHeight(5, 30, 0.5), houseHeight(5, 100, 0.5), houseHeight(5, 900, 0)], [12, 3, 9, 9], 'bekannte Höhe bleibt, unbekannte wird angenommen');
  ok(soften(0) === 0 && soften(10) > 8 && soften(400) < 110 && soften(-20) === -soften(20) && ringArea([0, 0, 1, 0, 1, 1, 0, 1, 0, 0]) === 1 && CAM_D === 900, 'Hänge abgeflacht');
  const mosque = [toHouse([0, 0, 0, 20, 12, 20, 12, 0, 0, 0], 5, null) as House]; addChurch(mosque, 400, 400); eq(mosque.map((h) => h.kind), ['house'], 'keine Kirche in der Nähe, kein Turm');
}

// (9) Wording in the sources.
const src = ['SkyDashboard.tsx', 'tiles.tsx', 'parts.tsx', 'skyModel.ts'].map((f) => readFileSync(new URL(`../src/dashboard/sky/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')).join('\n');
ok(!/[>'"`][^<>'"`\n]*\b[Uu]?n?sicher(e[rnms]?)?\b/.test(src.replace(/startsWith\('sehr'\)/g, '')), 'Texte ohne „sicher/unsicher"');
ok(/gerade nicht abrufbar/.test(src) && /state === 'none' \? ' Keine amtliche Warnung/.test(src), 'Ausfall der Warnungen nie als „keine Warnung"');

console.log(bad.length ? `verify:sky — ${bad.length} von ${n} Prüfungen rot:\n - ${bad.join('\n - ')}` : `verify:sky — alle ${n} Prüfungen grün`);
process.exit(bad.length ? 1 : 0);
