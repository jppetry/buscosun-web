// verify:hd-radar (audit/hd-regenradar.md) — contract, grids, drawing constants, picture choice and sentences of the HD rain radar.
// Offline: synthetic pictures, no network. Call: npm run verify:hd-radar
import { readFileSync } from 'node:fs';
import * as D from '../src/sources/radarDach.ts';
import * as R from '../src/scalar/RainLayer.ts';
import * as H from '../src/sources/radarHd250.ts';
import { rvStamp } from '../src/sources/radolanRuns.ts';
import { HD_CELL, HD_COLS, HD_ROWS, HD_TH, HD_TW, hdTex } from '../src/nowcast/hd/hdLayer.ts';
import { hdAt, hdEnd, hdPair, hdPastPick, hdSeries } from '../src/nowcast/hd/hdStack.ts';
import { hdChips, hdClock, hdClockRow, hdNear, hdRuns, hdSay } from '../src/nowcast/hd/hdSay.ts';

let passed = 0, failed = 0;
const add = (n, ok, note = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${note ? `  — ${note}` : ''}`); };
const near = (a, b, e) => Math.abs(a - b) <= e, MIN = 60_000;

// --- A contract
add('A1 log scale = the rain layer', D.PRECIP_LOG_MIN === R.PRECIP_LOG_MIN && D.PRECIP_LOG_MAX === R.PRECIP_LOG_MAX && D.PRECIP_LOG_STEPS === R.PRECIP_LOG_STEPS);
{
  let worst = 0; for (const mm of [0.1, 0.5, 2, 10, 50, 150]) worst = Math.max(worst, Math.abs(Math.log(D.dachMm(R.precipToU8Log(mm)) / mm)));
  add('A2 byte → mm/h undoes the producer within half a step', worst < D.DACH_LOG_SPAN / 254 / 2 + 1e-6, worst.toFixed(4));
}
{
  let w = 0; for (const [lo, la] of [[5.7, 45.7], [10.5, 50.2], [17.3, 55.1]]) w = Math.max(w, Math.abs(D.dachLon(D.dachX(lo)) - lo), Math.abs(D.dachLat(D.dachY(la)) - la));
  add('A3 position there and back', w < 1e-9);
}
const T0 = Date.UTC(2026, 11, 31, 12, 0), st = (m) => D.dachStamp(T0 + m * MIN);
add('A4 stamps there and back, and the stamp of the 250-m tiles', D.dachStampMs(st(-35)) === T0 - 35 * MIN && D.dachRvStamp(T0) === rvStamp(new Date(T0)));
const NX = 10, NY = 13, flow = (vx, vy) => ({ x0: 48, y0: 48, step: 96, nx: NX, ny: NY, vx: Array(NX * NY).fill(vx), vy: Array(NX * NY).fill(vy) });
const meta = (o = {}) => ({ schema: 1, stamp: st(0), validAtMs: T0, madeAtMs: T0 + 9e4, past: Array.from({ length: 25 }, (_, i) => st(-120 + 5 * i)), leads: [...D.DACH_LEADS], flow: flow(6, 0), snowLine: { nx: 2, ny: 2, v: [700, 700, 700, 700], measured: 9 }, hail: {}, src: { de: { kind: 'measured', classAt: st(0) }, at: { kind: 'inca', run: st(0) }, ch: { kind: 'height', slot: st(0) } }, ...o });
add('A5 a good pointer is read', D.parseDachMeta(JSON.parse(JSON.stringify(meta()))) !== null);
const bad = [{ schema: 2 }, { stamp: st(5) }, { past: [st(0), st(-5)] }, { leads: [10, 10] }, { flow: { ...flow(1, 1), vx: [1] } }, { snowLine: { nx: 2, ny: 2, v: [1, 2, 3, null] } }, { hail: { x: [[1, 2]] } }, { src: { de: { kind: 'x' }, at: {}, ch: {} } }];
add('A6 broken pointers are refused', bad.every((b) => D.parseDachMeta({ ...meta(), ...b }) === null), `${bad.length} cases`);

// --- B 250-m picture
add('B1 grid = the contract of the 250-m product', HD_COLS === H.HD250_COLS && HD_ROWS === H.HD250_ROWS && HD_TW === H.HD250_TILE_W && HD_TH === H.HD250_TILE_H && HD_CELL === H.HD250_CELL_M);
{
  const { psInv } = await import('../src/sources/radolanGeo.ts'); let w = 0;
  for (const [k, l] of [[0, 0], [1700, 2100], [2222, 3000], [4399, 4799]]) { const [lo, la] = psInv(...H.hd250CellXY(k, l)), [u, v] = hdTex(lo, la); w = Math.max(w, Math.abs(u * HD_COLS - k - 0.5), Math.abs(v * HD_ROWS - l - 0.5)); }
  add('B2 position of a cell = its middle in the texture', w < 1e-4, `${(w * 250).toFixed(3)} m`);
  // the mesh interpolates between its nodes: how far off is the middle of a mesh cell?
  let e = 0; const dx = D.DACH_W / 48, dy = D.DACH_H / 60;
  for (let j = 0; j < 60; j++) for (let i = 0; i < 48; i++) {
    const at = (x, y) => hdTex(D.dachLon(x * dx), D.dachLat(y * dy)), q = [at(i, j), at(i + 1, j + 1), at(i + 0.5, j + 0.5)];
    e = Math.max(e, Math.hypot(((q[0][0] + q[1][0]) / 2 - q[2][0]) * HD_COLS, ((q[0][1] + q[1][1]) / 2 - q[2][1]) * HD_ROWS) * 250);
  }
  add('B3 the mesh of the layer is right to a fraction of a 250-m cell', e < 60, `${e.toFixed(1)} m`);
}

// --- C pictures in time
const W = D.DACH_W, HH = D.DACH_H, byte = (mm) => R.precipToU8Log(mm);
/** a wet stripe from column a to b */
const pic = (a, b, mm = 1, sn = 0) => { const d = new Uint8Array(W * HH * 2); for (let j = 380; j < 520; j++) for (let i = Math.max(0, a); i < Math.min(W, b); i++) { d[(j * W + i) * 2] = byte(mm); d[(j * W + i) * 2 + 1] = sn; } return d; };
const stack = (m, list) => ({ meta: m, now: T0, frames: list.map(([t, data]) => ({ id: String(t), ms: T0 + t * MIN, data })) });
{
  const s = stack(meta(), [[-10, pic(100, 160)], [0, pic(106, 166)], [10, pic(112, 172)]]);
  const p = hdPair(s, 5); add('C1 between two pictures', p.a.id === '0' && p.b.id === '10' && near(p.f, 0.5, 1e-9) && near(p.dt, 1, 1e-9));
  add('C2 on a picture and beyond the last one: one picture, no movement', hdPair(s, 0).f === 0 && hdPair(s, 99).dt === 0 && hdPair(s, -99).a.id === '-10');
  // the stripe moves 6 cells per 10 min: its rear edge is at 103 in between, not blurred between 100 and 106
  const wet = (x) => hdAt(s, -5, x, 450).mm > 0.5; add('C3 the picture moves instead of fading', !wet(101) && wet(105) && wet(161) && !wet(166));
  const five = stack(meta(), [[-5, pic(103, 163)], [0, pic(106, 166)]]); add('C4 pictures 5 minutes apart move half as far', near(hdPair(five, -2.5).dt, 0.5, 1e-9) && hdAt(five, -2.5, 105.6, 450).mm > 0.5 && hdAt(five, -2.5, 102, 450).mm < 0.1);
  const gap = stack(meta(), [[-60, pic(1, 2)], [0, pic(3, 4)]]); add('C5 a hole in the pictures is not bridged', hdPair(gap, -25).a.id === '0' && hdPair(gap, -40).b.id === '-60' && hdPair(gap, -25).f === 0);
}
{
  const past = meta().past, a = hdPastPick(past, new Set()); add('C6 first choice: every 10 minutes back to −2 h', a.length === 13 && a[0] === st(0) && a[1] === st(-10) && a[12] === st(-120));
  const p2 = Array.from({ length: 25 }, (_, i) => st(-115 + 5 * i)), b = hdPastPick(p2, new Set(a)); add('C7 after a new slot only the new picture is missing', b[0] === st(5) && b.filter((x) => !a.includes(x)).length === 1 && b.every((x, i) => !i || D.dachStampMs(b[i - 1]) - D.dachStampMs(x) <= 10 * MIN), b.slice(0, 4).join(' '));
  const c = hdPastPick(Array.from({ length: 25 }, (_, i) => st(-110 + 5 * i)), new Set(b)); add('C8 and again: no pile of pictures', c.length <= 14 && c.filter((x) => !b.includes(x)).length <= 1, `${c.length}`);
}

// --- D sentences
const de = { x: 300, y: 450, height: 224, cc: 1 }, land = () => 1;
const ser = (f) => Array.from({ length: 49 }, (_, i) => { const t = -120 + 5 * i; return { t, mm: 0, snow: 0, hail: false, ...f(t) }; });
const full = (m = meta()) => stack(m, [[0, pic(0, 0)], [120, pic(0, 0)]]);
const say = (f, o = {}) => { const s = o.stack ?? full(); return hdSay({ stack: s, place: de, series: ser(f), near: { mx: 0, snow: null, hail: null, hailCount: 0 }, kind: null, clock: T0, ready: true, ...o }); };
const is = (n, got, h, sub) => add(n, got.h.replace(/\u00a0/g, ' ') === h && got.sub.replace(/\u00a0/g, ' ') === sub, `„${got.h}“ / „${got.sub}“`);
const wet = (a, b, mm = 1, snow = 0) => (t) => (t >= a && t <= b ? { mm, snow } : {});
is('D1 raining, dry afterwards', say(wet(-20, 28)), 'Noch 25 min leichter Regen', 'Danach trocken bis 15:00');
is('D2 raining, next shower', say((t) => (t <= 20 || (t >= 60 && t <= 80) ? { mm: 3 } : {})), 'Noch 20 min Regen', 'Nächster Schauer 14:00 bis 14:25');
is('D3 raining for more than an hour', say(wet(-20, 75)), 'Leichter Regen bis 14:20', 'Danach trocken bis 15:00');
is('D4 raining to the end', say(wet(-20, 120, 12)), 'Starker Regen bis mindestens 15:00', 'Am stärksten 12 mm/h');
is('D5 starts within ten minutes', say(wet(10, 40)), 'Gleich leichter Regen', 'Bis 13:45');
is('D6 dry, then snow', say(wet(40, 80, 0.8, 1)), 'Trocken bis 13:40', 'Dann leichter Schneefall bis 14:25');
is('D7 dry throughout', say(() => ({})), 'Trocken bis mindestens 15:00', 'Kein Niederschlag im Anflug');
is('D8 the time since the measurement counts', say(wet(-20, 28), { clock: T0 + 10 * MIN }), 'Noch 15 min leichter Regen', 'Danach trocken bis 15:00');
is('D9 an old measurement is named', say(() => ({}), { clock: T0 + 25 * MIN }), 'Trocken bis mindestens 15:00', 'Letzte Messung um 13:00');
is('D10 forecast still on its way: no sentence about the future', say(() => ({}), { ready: false }), 'Vorhersage wird geladen', 'Gemessen um 13:00');
is('D11 outside', say(() => ({}), { place: { ...de, cc: 0 } }), 'Hier keine Radardaten', 'Nur Deutschland, Österreich und Schweiz');
is('D12 without a place', say(() => ({}), { place: null }), 'Tippe auf deinen Ort', 'Dann siehst du, wann es regnet oder schneit.');
is('D13 snow', say(() => ({}), { kind: 'snow', near: { mx: 0, snow: { km: 23.4, dir: 'nördlich' }, hail: null, hailCount: 0 } }), 'Schnee ab etwa 700 m', 'Hier 220 m, Schnee 23 km nördlich');
is('D14 no snow line: said so', say(() => ({}), { kind: 'snow', stack: full(meta({ snowLine: null })) }), 'Schneegrenze: keine Angabe', 'Hier 220 m, in der Nähe schneit es nicht');
is('D15 no hail in Germany', say(() => ({}), { kind: 'hail' }), 'Gerade kein Hagel', 'In Deutschland gerade nirgends erkannt');
is('D16 hail picture missing: no "kein Hagel"', say(() => ({}), { kind: 'hail', stack: full(meta({ src: { ...meta().src, de: { kind: 'height', classAt: null } } })) }), 'Keine Hageldaten', 'Die Messung fehlt gerade');
is('D17 Austria', say(() => ({}), { kind: 'hail', place: { ...de, cc: 2 } }), 'Keine Hageldaten', 'Für Österreich gibt es keine freien Daten');
is('D18 Switzerland', say(() => ({}), { kind: 'hail', place: { ...de, cc: 3 } }), 'Keine Hageldaten', 'Für die Schweiz noch nicht eingebunden');
{
  const m = meta({ hail: { [st(0)]: [[299, 449, 2], [500, 100, 1]] } }), s = full(m), n = hdNear(s, de, land); is('D19 hail at the place', say(() => ({}), { kind: 'hail', stack: s, near: n }), 'Radar erkennt hier großen Hagel', 'Messung von 13:00');
  add('D20 hail counts in the series of the measurement, not in the forecast', hdAt(s, 0, 300, 450).hail && !hdAt(s, 30, 300, 450).hail && hdChips(s, de, n).hail === 'hier erkannt');
  const f = hdNear(s, { ...de, x: 330 }, land); is('D21 hail further away', say(() => ({}), { kind: 'hail', stack: s, near: f }), 'Hagel 28 km westlich', 'Vom Radar erkannt um 13:00');
}
add('D22 specks and short gaps', hdRuns(ser((t) => (t === 30 ? { mm: 0.2 } : {})), 0).length === 0 && hdRuns(ser((t) => (t === 20 || t === 30 ? { mm: 0.6 } : {})), 0).length === 1);
add('D23 clock row', hdClockRow({ t: 0, mm: 0.8, snow: 0, hail: false }, 1).how === 'zuletzt gemessen' && hdClockRow({ t: 30, mm: 0, snow: 0, hail: false }, 1).what === 'trocken' && hdClockRow({ t: -30, mm: 1, snow: 0.5, hail: false }, 2).how === 'Radaranalyse' && hdClockRow({ t: 0, mm: 1, snow: 0, hail: false }, 0).what === 'keine Daten');
add('D24 clock without a leading zero, summer and winter time', hdClock(Date.UTC(2026, 11, 31, 8, 5)) === '9:05' && hdClock(Date.UTC(2026, 6, 1, 8, 5)) === '10:05', hdClock(Date.UTC(2026, 11, 31, 8, 5)));
{
  const s = stack(meta(), [[0, pic(340, 400, 4, 255)], [120, pic(0, 0)]]), n = hdNear(s, de, land), c = hdChips(s, de, n);
  add('D25 what is near: snow in the east, strongest value', n.snow && n.snow.dir === 'östlich' && near(n.snow.km, 40.5 * D.dachKm(450), 1.5) && near(n.mx, 4, 0.1), `${n.snow?.km.toFixed(1)} km ${n.snow?.dir}, ${c.rain}`);
  add('D26 series covers what is loaded', hdSeries(s, 300, 450)[0].t === 0 && hdSeries(s, 300, 450).at(-1).t === 120 && hdEnd(s) === 120);
}
{
  const src = ['hdSay.ts', 'HdRadar.tsx', 'HdMore.tsx'].map((f) => readFileSync(new URL(`../src/nowcast/hd/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')).join('\n');
  add('D27 no warning words: hail is what the radar sees', !/Gefahr|Unwetter|sicher|NO-GO/.test(src) && (src.match(/Warnung/g) ?? []).length === 1 && src.includes('keine Warnung und keine Vorhersage'));
}
console.log(`\nverify:hd-radar — ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
