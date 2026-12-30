/**
 * verify:tour-live — phase TN (`audit/tourenplaner-neu.md`): the pure logic of the simple route view and the pass-through of
 * every quantity of buscosun Fusion to a sample of the route.
 *
 * Geometry and timing are REAL (`test-routes/*.gpx` through `buildTourTrack` + `computeTimingIterated`). Weather values are not
 * a made-up "typical day": each check sets exactly the field it tests at the edge of a threshold, with a negative control.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-tour-live.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const results = [];
const add = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });
const near = (a, b, eps = 1e-9) => a != null && Math.abs(a - b) <= eps;
const src = (p) => readFileSync(join(ROOT, p), 'utf8');

// movementTypes.tsx holds JSX icons: its defaults are read from the source text and served through a resolve hook (as verify:tour-result)
const MT = [...src('src/route/movementTypes.tsx').matchAll(/id: '([a-z]+)', label: '([^']*)', category: '(foot|bike)'[\s\S]*?defaults: profile\(\{([^}]*)\}\)/g)].map((m) => {
  const kv = Object.fromEntries(m[4].split(',').map((x) => x.split(':').map((y) => y.trim())).filter((x) => x.length === 2).map(([k, v]) => [k, Number(v)]));
  return { id: m[1], label: m[2], category: m[3], defaults: { flatSpeedKmh: kv.flat, ascentRateMh: kv.ascent ?? 400, descentRateMh: kv.descent ?? 500, climbStrength: kv.climb ?? 3, maxDownhillKmh: kv.maxDown ?? 50, paceFactor: 1 } };
});
const stub = `export const MOVEMENT_TYPES = ${JSON.stringify(MT)}; export function getMovementType(id) { return MOVEMENT_TYPES.find((m) => m.id === id); }`;
register('data:text/javascript,' + encodeURIComponent(`const STUB = ${JSON.stringify('data:text/javascript,' + encodeURIComponent(stub))};
export async function resolve(s, c, next) { if (/(^|[\\\\/])movementTypes(\\.tsx)?$/.test(s)) return { url: STUB, shortCircuit: true }; return next(s, c); }`));

const { buildTourTrack } = await import('../src/route/tourTrack.ts');
const { computeTimingIterated } = await import('../src/route/tourTiming.ts');
const { MODELS } = await import('../src/route/movementModels.ts');
const { BREAK_DEFAULTS, defaultBreakConfig } = await import('../src/route/breaks.ts');
const { TOUR_LIVE, tourLiveFrom, tourResultV2From } = await import('../src/route/tourResultFlag.ts');
const { TOUR_MODES, modeOf, kindFor, liveStartTimes, START_FROM_H, START_TO_H, LIVE_DAYS, LIVE_HOURS } = await import('../src/route/tourMode.ts');
const M = await import('../src/route/tourLiveModel.ts');
const { valueAt, sampleFusionAt } = await import('../src/pointForecast/sampleFusion.ts');
const { VAR_IDS_V2 } = await import('../src/pointForecast/fusion/output.ts');
const { TOUR_WET_MMH } = await import('../src/route/tourResultModel.ts');

/* ============================ real routes ============================ */
function parseGpx(text) {
  const points = [...text.matchAll(/<trkpt\s+lat="([-\d.]+)"\s+lon="([-\d.]+)"\s*>(?:\s*<ele>([-\d.]+)<\/ele>)?/g)].map((m) => ({ lat: +m[1], lon: +m[2], ele: m[3] != null ? +m[3] : undefined }));
  return { name: /<name>([^<]*)<\/name>/.exec(text)?.[1], points };
}
const START = new Date(2026, 5, 20, 9, 0).getTime(); // a long day: no darkness unless a check asks for it
const runs = [];
for (const r of ['de-hilly-schauinsland', 'at-alpine-patscherkofel', 'ch-alpine-scheidegg', 'de-flat-berlin']) {
  const track = await buildTourTrack(parseGpx(src(`test-routes/${r}.gpx`)), 'gpx');
  for (const id of ['wandern', 'jogging', 'gravel', 'ebike']) {
    const type = MT.find((m) => m.id === id);
    const { timing } = computeTimingIterated(track, { ...type.defaults }, MODELS[id], defaultBreakConfig(BREAK_DEFAULTS[id]), START, type.category, null);
    runs.push({ id, track, samples: timing.sampleEtas, timing });
  }
}
add('4 Testrouten × 4 Bewegungsarten gerechnet', runs.length === 16 && runs.every((x) => x.samples.length >= 2));
const base = runs[0], P = base.track.points, S = base.samples, mid = S.length >> 1;
const emptyFusion = () => ({
  dewPointC: null, cloudLowPct: null, cloudMidPct: null, cloudHighPct: null, pressureHpa: null, precipChance: null, snowChance: null,
  range: { temperatureC: null, dewPointC: null, relativeHumidityPct: null, windSpeedMps: null, gustMps: null, precipitationMmH: null, cloudCoverPct: null },
  snowLineM: null, inversion: null, hasProfile: false, upper: { t925C: null, t850C: null, t700C: null, rh925Pct: null, rh850Pct: null, rh700Pct: null },
});
const blank = () => ({
  temperatureC: null, apparentTempC: null, windSpeedMps: null, windDirectionDeg: null, gustMps: null, relativeHumidityPct: null,
  cloudCoverPct: null, uvIndex: null, precipitationMmH: null, precipitationSource: null, precipitationType: 'none', snowLineM: null,
  foehn: null, warnings: [], confidence: { temperature: 0, wind: 0, gust: 0, humidity: 0, precipitation: 0, clouds: 0, snowLine: 0, uvIndex: 0 },
  cellId: 0, sourcesUsed: [], isInterpolated: false, validityFlags: ['ok'], fusion: null,
});
const steps = (f, mode = 'fuss', run = base) => M.buildSteps(run.samples.map((s, i) => ({ ...s, weather: { ...blank(), ...f(s, i) } })), run.track.points, mode);
const calm = { temperatureC: 15, apparentTempC: 15, windSpeedMps: 2, gustMps: 5, precipitationMmH: 0, cloudCoverPct: 20, windDirectionDeg: 0 };
const OK = { status: 'ok', arrivalLight: 'day', sunsetMs: START + 12 * 3.6e6, reserveMin: 300, firstDark: null, startDark: null, latestStartMs: null };
const pts = (st, mode = 'fuss', daylight = OK, batteryEmptyM = null) => M.pointsOf({ steps: st, facts: M.factsOf(st), mode, daylight, batteryEmptyM });

/* ============================ switch, activities, start times ============================ */
add('Schalter: neue Ansicht ist Vorgabe, ?tourv=2 und ?tourv=1 schalten sie ab', TOUR_LIVE === true && tourLiveFrom('') && tourLiveFrom('?tourv=3', false) && !tourLiveFrom('?tourv=2', true) && !tourLiveFrom('?tourv=1', true));
add('Schalter: die beiden alten Ergebnisse bleiben erreichbar', tourResultV2From('?tourv=2', false) && !tourResultV2From('?tourv=1', true));
add('Alle 8 Bewegungsarten haben eine der 4 Tätigkeiten', MT.length === 8 && MT.every((m) => TOUR_MODES.some((x) => x.id === modeOf(m.id))));
{
  const t = (km, up, ok = true) => ({ totalDistanceM: km * 1000, ascentM: up, elevationAvailable: ok });
  add('Bewegungsart folgt der Steigung, ohne Höhen gilt eben', kindFor('fuss', t(10, 100)) === 'wandern' && kindFor('fuss', t(10, 1100)) === 'bergwandern' && kindFor('fuss', t(10, 1100, false)) === 'wandern'
    && kindFor('lauf', t(10, 100)) === 'jogging' && kindFor('lauf', t(10, 400)) === 'trail' && kindFor('rad', t(10, 0)) === 'gravel' && kindFor('ebike', t(10, 0)) === 'ebike');
  add('Bewegungsart passt immer zur gewählten Tätigkeit', TOUR_MODES.every((m) => [0, 500, 2000].every((up) => modeOf(kindFor(m.id, t(12, up))) === m.id)));
}
for (const h of [3, 12, 23]) {
  const now = new Date(2026, 5, 20, h, 20).getTime(), ts = liveStartTimes(now);
  const hours = ts.map((x) => new Date(x).getHours());
  add(`Startzeiten um ${h}:20 Uhr: volle Stunden, nie vorbei, 3 Tage, im Vorhersage-Zeitraum`, ts.length > 0 && ts.every((x) => x >= now && new Date(x).getMinutes() === 0) && hours.every((x) => x >= START_FROM_H && x <= START_TO_H)
    && new Set(ts.map((x) => new Date(x).getDate())).size === LIVE_DAYS && ts[ts.length - 1] - now < (LIVE_HOURS - 4) * 3.6e6);
}

/* ============================ levels ============================ */
const L = (x, mode = 'fuss') => M.levelOf({ rain: null, gust: null, feel: null, snow: false, ...x }, mode);
add('Stufe Regen: < 0,1 nichts, ab 0,1 Stufe 1, ab 1 mm/h Stufe 2', L({ rain: 0.09 }) === 0 && L({ rain: TOUR_WET_MMH }) === 1 && L({ rain: 0.99 }) === 1 && L({ rain: 1 }) === 2);
for (const { id } of TOUR_MODES) { const [a, b] = M.GUST_LIMIT[id]; add(`Stufe Böen (${id}): Grenzen ${a} und ${b} km/h`, L({ gust: a - 0.1 }, id) === 0 && L({ gust: a }, id) === 1 && L({ gust: b - 0.1 }, id) === 1 && L({ gust: b }, id) === 2); }
add('Stufe Gefühlt: −6 / −12 und 32 / 38 °C', L({ feel: -6 }) === 0 && L({ feel: -6.1 }) === 1 && L({ feel: -12.1 }) === 2 && L({ feel: 31.9 }) === 0 && L({ feel: 32 }) === 1 && L({ feel: 38 }) === 2);
add('Stufe: ohne jeden Wert keine Farbe statt „gut“', L({}) === null && L({ feel: 10 }) === 0);

/* ============================ steps ============================ */
{
  const st = steps(() => ({}));
  add('Fehlende Werte bleiben leer, nie 0', st.every((s) => [s.temp, s.feel, s.wind, s.gust, s.rain, s.cloud, s.from, s.rel, s.level].every((v) => v === null)));
  add('Fehlende Werte: Satz sagt „Keine Vorhersage“', M.sentenceOf(st, M.factsOf(st)) === 'Keine Vorhersage für diese Zeit');
  add('Fehlende Werte: nichts wird gelobt', !pts(st, 'fuss', { ...OK, status: 'unbekannt' }).some((p) => p.kind === 'gut'));
}
{
  const b = steps(() => ({}))[mid].bearing;
  const rel = (d) => steps(() => ({ ...calm, windDirectionDeg: (b + d + 360) % 360 }))[mid].rel;
  add('Windrichtung zur Fahrtrichtung: vorn 0, rechts +90, links −90, hinten ±180', near(rel(0), 0, 1e-6) && near(rel(90), 90, 1e-6) && near(rel(-90), -90, 1e-6) && near(Math.abs(rel(180)), 180, 1e-6));
  add('Wörter dazu: vorn, rechts, links, hinten', M.fromWord(0) === 'vorn' && /rechts/.test(M.fromWord(90)) && /links/.test(M.fromWord(-90)) && /hinten/.test(M.fromWord(180)), [0, 90, -90, 180].map(M.fromWord).join('|'));
  add('m/s werden zu km/h', near(steps(() => ({ ...calm, gustMps: 10 }))[0].gust, 36, 1e-9));
}
for (const r of runs.filter((_, i) => i % 4 === 0)) {
  const st = steps(() => calm, 'fuss', r);
  let ok = st[0].f === 0 && near(st[st.length - 1].f, 1);
  st.forEach((s, i) => { if (M.stepAt(st, s.f) !== i && st[M.stepAt(st, s.f)].f !== s.f) ok = false; });
  for (let i = 0; i < st.length - 1; i++) { const d = st[i + 1].f - st[i].f; if (d > 1e-6 && (M.stepAt(st, st[i].f + d * 0.4) !== i || M.stepAt(st, st[i].f + d * 0.6) !== i + 1)) ok = false; }
  add(`Einrasten: gezeigt wird immer der nächste echte Punkt (${st.length} Punkte)`, ok);
}
{
  const st = steps((_, i) => (i === S.length - 1 ? { ...calm, gustMps: 30 } : i === 0 ? {} : calm));
  const lr = M.levelRuns(st);
  add('Farbstreifen: lückenlos von 0 bis 1, auch der letzte Punkt zählt', lr[0].from === 0 && lr[lr.length - 1].to === 1 && lr.every((r, i) => r.to > r.from && (i === 0 || near(r.from, lr[i - 1].to))) && lr[0].level === null && lr[lr.length - 1].level === 2 && lr.length === 3, JSON.stringify(lr));
}

/* ============================ sentence and points ============================ */
const sent = (f, mode) => { const st = steps(f, mode); return M.sentenceOf(st, M.factsOf(st)); };
add('Satz: trocken', sent(() => calm) === 'Trocken');
add('Satz: 0,09 mm/h ist trocken, 0,1 überall ist Regen', sent(() => ({ ...calm, precipitationMmH: 0.09 })) === 'Trocken' && sent(() => ({ ...calm, precipitationMmH: 0.1, precipitationType: 'rain' })) === 'Regen');
add('Satz: Regen nur an einer Stelle ist „Zeitweise Regen“', sent((_, i) => ({ ...calm, precipitationMmH: i === mid ? 0.5 : 0, precipitationType: 'rain' })) === 'Zeitweise Regen');
add('Satz: Regen unten, Schnee oben nennt die Höhe', /^Regen, ab [\d.]+ m Schnee$/.test(sent((_, i) => ({ ...calm, precipitationMmH: 0.5, precipitationType: i > mid ? 'snow' : 'rain' }))));
add('Satz: Schneeart ohne Niederschlag ist kein Schnee', sent(() => ({ ...calm, precipitationType: 'snow' })) === 'Trocken');
add('Satz: Chance ab 50 % „Regen möglich“', sent(() => ({ ...calm, fusion: { ...emptyFusion(), precipChance: 0.5 } })) === 'Regen möglich' && sent(() => ({ ...calm, fusion: { ...emptyFusion(), precipChance: 0.49 } })) === 'Trocken');
add('Satz: Lücken werden genannt, nicht als trocken gezählt', sent((_, i) => (i > mid ? { ...calm, precipitationMmH: null } : calm)) === 'Vorhersage nicht vollständig');
add('Satz: Wind ab 45 km/h', sent(() => ({ ...calm, gustMps: 44.9 / 3.6 })) === 'Trocken' && sent(() => ({ ...calm, gustMps: 45.1 / 3.6 })) === 'Trocken, windig');
{
  const bad = steps((_, i) => ({ ...calm, apparentTempC: -14, temperatureC: -5, gustMps: 22, precipitationMmH: 2, precipitationType: i > mid ? 'snow' : 'rain', uvIndex: 8, windSpeedMps: 9, foehn: { isFoehn: true } }));
  for (const { id } of TOUR_MODES) {
    const p = pts(bad, id, { ...OK, status: 'nacht', firstDark: { km: 5, dist: 5000, etaMs: S[mid].etaMs, light: 'night' } }, id === 'ebike' ? 4000 : null);
    add(`Das Wichtigste (${id}): höchstens 3, die schwersten zuerst gewählt, in Reihenfolge der Strecke`, p.length === 3 && p.every((x) => x.level === 2) && p.every((x, i) => i === 0 || x.at >= p[i - 1].at), p.map((x) => x.title).join('|'));
  }
  const good = pts(steps(() => calm));
  add('Das Wichtigste: ruhiger Tag nennt, was gut ist', good.length === 3 && good.every((x) => x.level === 0 && x.at === null), good.map((x) => x.title).join('|'));
  add('Das Wichtigste: Gegenwind nur für Läufer und Radfahrer', (() => { const st = steps((s, i) => ({ ...calm, windSpeedMps: 5, windDirectionDeg: 0 })).map((s) => ({ ...s, rel: 0 })); return pts(st, 'rad').some((x) => /Gegenwind/.test(x.title)) && !pts(st, 'fuss').some((x) => /Gegenwind/.test(x.title)); })());
  add('Das Wichtigste: Föhn erst ab 30 km/h Böen', (() => { const f = (g) => pts(steps(() => ({ ...calm, gustMps: g / 3.6, foehn: { isFoehn: true } }))).some((x) => x.kind === 'foehn'); return f(31) && !f(29); })());
  add('Das Wichtigste: leerer Akku steht dabei, voller nicht', pts(steps(() => calm), 'ebike', OK, 3000).some((x) => x.kind === 'akku') && !pts(steps(() => calm), 'ebike').some((x) => x.kind === 'akku'));
  const words = JSON.stringify([bad, steps(() => calm)].flatMap((st) => TOUR_MODES.flatMap((m) => pts(st, m.id)))) + src('src/route/TourLive.tsx') + src('src/route/TourStart.tsx') + Object.values(M.START_WORD).join();
  add('Wortwahl: nirgends „sicher“ oder „gefahrlos“ als Zusage', !/\b(un)?sicher(e|er|es|en)?\b|gefahrlos|unbedenklich/i.test(words.replace(/absichern|sicherlich/g, '')));
}

/* ============================ start times ============================ */
{
  const st = steps(() => calm), one = { temperatureC: 15, apparentTempC: 15, windSpeedMps: 2, gustMps: 5, precipitationMmH: 0, precipitationType: 'none', cloudCoverPct: 20, warned: false };
  const se = (startMs, f = {}) => M.rateStart({ startMs, points: S.map(() => ({ ...one, ...f })) }, st, 'fuss');
  const D = 86_400_000;
  add('Startzeit: guter Tag „Passt gut“, Regen „Mit Abstrichen“, starker Regen „Ungemütlich“', se(START).cls === 0 && se(START, { precipitationMmH: 0.5, precipitationType: 'rain' }).cls === 1 && se(START, { precipitationMmH: 2, precipitationType: 'rain' }).cls === 2);
  add('Startzeit: Sturmböen sind immer „Ungemütlich“', se(START, { gustMps: 75.1 / 3.6 }).cls === 2);
  add('Startzeit: Tour in der Nacht ist „Zu dunkel“', se(new Date(2026, 5, 20, 22).getTime()).cls === 3);
  add('Beste Startzeit: der trockene Tag gewinnt', M.bestStart([se(START, { precipitationMmH: 2, precipitationType: 'rain' }), se(START + D)])?.startMs === START + D);
  add('Beste Startzeit: bei gleichem Wetter der frühere Tag', M.bestStart([se(START), se(START + D)])?.startMs === START);
  add('Beste Startzeit: eine amtliche Warnung verschiebt sie', M.bestStart([se(START, { warned: true }), se(START + D)])?.startMs === START + D && se(START, { warned: true }).warned);
  add('Beste Startzeit: unvollständige Vorhersage wird nie empfohlen', M.bestStart([se(START, { precipitationMmH: null })]) === null && M.bestStart([se(START, { precipitationMmH: null }), se(START + D, { precipitationMmH: 2, precipitationType: 'rain' })])?.startMs === START + D);
  const pd = M.bestPerDay([se(START), se(START + 3.6e6, { gustMps: 25 }), se(START + D)]);
  add('Je Tag eine Startzeit, die beste', pd.length === 2 && pd[0].startMs === START && pd[1].startMs === START + D);
}

/* ============================ packing list, words ============================ */
{
  const T = base.timing, list = (f, mode, l = OK) => { const st = steps(f, mode); return M.packingList(st, M.factsOf(st), mode, T, l); };
  add('Packliste: Regenjacke nur bei Regen oder hoher Chance', list(() => ({ ...calm, precipitationMmH: 0.3, precipitationType: 'rain' }), 'fuss').includes('Regenjacke') && !list(() => calm, 'fuss').some((x) => /Regen/.test(x)));
  add('Packliste: Licht nur, wenn es dunkel wird', list(() => calm, 'fuss', { ...OK, startDark: { sunriseMs: START } }).includes('Stirnlampe') && !list(() => calm, 'fuss').includes('Stirnlampe') && list(() => calm, 'rad', { ...OK, startDark: { sunriseMs: START } }).includes('Licht am Rad'));
  add('Packliste: ohne Temperatur keine Kleidung geraten', !list(() => ({}), 'fuss').some((x) => /Jacke|Mütze/.test(x)));
  const now = new Date(2026, 11, 31, 22).getTime();
  add('Tage: Heute, Morgen über Silvester, im Satz klein', M.dayName(now, now) === 'Heute' && M.dayName(now + 4 * 3.6e6, now) === 'Morgen' && M.dayInText(now, now) === 'heute' && M.dayInText(now + 3 * 86_400_000, now) === 'Sonntag', M.dayInText(now + 3 * 86_400_000, now));
}

/* ============================ every quantity ============================ */
{
  const F = {
    dewPointC: 3, cloudLowPct: 11, cloudMidPct: 22, cloudHighPct: 33, pressureHpa: 944, precipChance: 0.44, snowChance: 0.55, snowLineM: 1660,
    range: { temperatureC: [5, 9], dewPointC: [1, 5], relativeHumidityPct: [60, 80], windSpeedMps: [2, 6], gustMps: [5, 15], precipitationMmH: [0, 1.2], cloudCoverPct: [40, 90] },
    inversion: { baseM: 700, topM: 1100, deltaK: 2.5 }, hasProfile: true, upper: { t925C: 6, t850C: 1, t700C: -7, rh925Pct: 71, rh850Pct: 72, rh700Pct: 73 },
  };
  const s = steps(() => ({ temperatureC: 7, apparentTempC: 4, windSpeedMps: 4, windDirectionDeg: 225, gustMps: 10, relativeHumidityPct: 70, cloudCoverPct: 66, uvIndex: 2.5, precipitationMmH: 0.4, precipitationType: 'rain', foehn: { isFoehn: false }, fusion: F }))[0];
  const e = steps(() => ({ fusion: emptyFusion() }))[0], none = steps(() => ({}))[0];
  const want = {
    temp: '7,0 °C', feel: '4,0 °C', dew: '3,0 °C', rh: '70 %', wind: '14 km/h', gust: '36 km/h', dir: 'aus Südwesten', rain: '0,4 mm/h', chance: '44 %', psnow: '55 %', snowline: '1.660 m',
    cloud: '66 %', clow: '11 %', cmid: '22 %', chigh: '33 %', uv: '2,5', ps: '944 hPa', inv: '700 m bis 1.100 m', t925: '6,0 °C', t850: '1,0 °C', t700: '−7,0 °C', foehn: 'keine Hinweise',
  };
  add(`Jede der ${M.PARAMS.length} Größen hat einen Prüfwert`, M.PARAMS.length === Object.keys(want).length && M.PARAMS.every((p) => p.id in want));
  for (const p of M.PARAMS) add(`Größe „${p.label}“: Wert ${want[p.id]}, sonst keine Daten`, p.text(s) === want[p.id] && p.text(e) === null && p.text(none) === null, `${p.text(s)} | ${p.text(e)}`);
  add('Spanne: „meist 5 bis 9“, ohne Spanne nichts', M.bandText(M.PARAMS[0], s) === 'meist 5 bis 9' && M.bandText(M.PARAMS[0], e) === null);
  add('Windrichtung fehlt bei schwachem Wind: „wechselnd“, nicht Norden', M.PARAMS.find((p) => p.id === 'dir').text(steps(() => ({ ...calm, windDirectionDeg: null }))[0]) === 'wechselnd');
  add('Inversion: Profil ohne Umkehrschicht ist „keine“', M.PARAMS.find((p) => p.id === 'inv').text(steps(() => ({ fusion: { ...F, inversion: null } }))[0]) === 'keine');
  // completeness against the engine's own list of outputs: a new quantity makes this check red
  const shown = { t2m: 'temp', td2m: 'dew', rh: 'rh', wind: 'wind', windDir: 'dir', gust: 'gust', precip: 'rain', clct: 'cloud', clcl: 'clow', clcm: 'cmid', clch: 'chigh', ps: 'ps', snowline: 'snowline', pSnow: 'psnow' };
  add(`Vollständig: alle ${VAR_IDS_V2.length} Ausgaben von buscosun Fusion werden gezeigt`, VAR_IDS_V2.every((v) => M.PARAMS.some((p) => p.id === shown[v])), VAR_IDS_V2.filter((v) => !shown[v]).join());
}

/* ============================ pass-through of buscosun Fusion ============================ */
{
  const H = 3.6e6, T0 = START, d = (x) => ({ p10: x - 1, p50: x, p90: x + 1 });
  const row = (k) => ({ validAtMs: T0 + k * H, vars: { t2m: d(10 + k), td2m: d(4), rh: d(99.5), wind: d(5), gust: d(9), windDir: d(200), precip: { ...d(1 + k), p10: -0.2, dist: {} }, clct: d(50), clcl: d(10), clcm: d(20), clch: d(30), ps: d(1000), snowline: d(1500), pSnow: d(k / 10) } });
  const cell = (k, v = {}) => ({ validAtMs: T0 + k * H, tier: 'x', v: { t925: 5, t850: 0, t700: -8, rh925: 50, rh850: 60, rh700: 70, zBase: null, zInv: null, dTInv: null, ...v } });
  const pf = (cells = [0, 1, 2, 3].map((k) => cell(k))) => ({ cube: { v2: { axis: { steps: [0, 1, 2, 3].map(row) } }, cells } });
  const no = { dT: 0, windFactor: 1, dhM: 0, temperatureC: 10 };
  const at = (h, shift = no, p = pf()) => sampleFusionAt(p, T0 + h * H, shift, () => 0.3);
  add('Fusion → Streckenpunkt: zwischen zwei Stunden gerade verbunden', near(at(1.5).range.temperatureC[0], 10.5, 1e-9) && near(at(1.5).range.temperatureC[1], 12.5, 1e-9));
  add('Fusion → Streckenpunkt: Niederschlag gehört zu seiner Stunde, nie unter 0', near(at(1.5).range.precipitationMmH[1], 4) && at(1.5).range.precipitationMmH[0] === 0);
  add('Fusion → Streckenpunkt: Höhe verschiebt Temperatur, Wind und Druck', (() => { const a = at(1, { dT: -3, windFactor: 1.5, dhM: -500, temperatureC: 5 }), b = at(1); return near(a.dewPointC, b.dewPointC - 3) && near(a.range.gustMps[0], b.range.gustMps[0] * 1.5) && near(b.pressureHpa, 1000) && a.pressureHpa > 938 && a.pressureHpa < 943; })(), String(at(1, { dT: -3, windFactor: 1.5, dhM: -500, temperatureC: 5 }).pressureHpa));
  add('Fusion → Streckenpunkt: Prozentwerte bleiben zwischen 0 und 100', at(1).range.relativeHumidityPct[1] === 100);
  add('Fusion → Streckenpunkt: Chance kommt aus der Verteilung, ohne sie keine', at(1).precipChance === 0.3 && sampleFusionAt(pf(), T0 + H, no, null).precipChance === null);
  add('Fusion → Streckenpunkt: außerhalb der Vorhersage und ohne Fusion-Pfad nichts', at(3.6) === null && at(-0.6) === null && at(3.4) !== null && sampleFusionAt(null, T0, no, null) === null && sampleFusionAt({ cube: null }, T0, no, null) === null);
  add('Fusion → Streckenpunkt: Inversion nur, wenn es nach oben wärmer wird', (() => { const c = (v) => at(1, no, pf([cell(1, v)])); return c({ zBase: 500, zInv: 800, dTInv: 2 }).inversion?.topM === 800 && c({ zBase: 500, zInv: 800, dTInv: 0 }).inversion === null && c({ zBase: 800, zInv: 500, dTInv: 2 }).inversion === null && c({}).hasProfile; })());
  const rows = [{ validAtMs: 0, v: 1 }, { validAtMs: 2 * H, v: null }, { validAtMs: 6 * H, v: 7 }, { validAtMs: 13 * H, v: 9 }];
  add('Lücken: bis 6 Stunden verbunden, darüber nicht', near(valueAt(rows, 3 * H, (r) => r.v), 4) && valueAt(rows, 9.5 * H, (r) => r.v) === null && valueAt(rows, 14 * H, (r) => r.v) === 9 && valueAt(rows, 15 * H, (r) => r.v) === null);
}

/* ============================ kept features ============================ */
{
  const live = src('src/route/TourLive.tsx'), view = src('src/route/TourView.tsx'), page = src('src/route/RoutePage.tsx'), start = src('src/route/TourStart.tsx');
  add('Amtliche Warnungen: Überschrift und Text im Wortlaut', /headline/.test(live) && /tl-warn/.test(live));
  add('Funktionserhalt: ausführliche Ansicht, 3D-Karte, Teilen und neue Strecke erreichbar', /Ausführliche Ansicht/.test(live) && /3D-Karte/.test(live) && /Teilen/.test(live) && /Neue Strecke/.test(live));
  add('Funktionserhalt: beide alten Ergebnisse und der alte Planer sind noch eingebunden', /TourResultV2/.test(view) && /RouteResult/.test(page));
  add('Startseite nennt alle Dateiarten', ['GPX', 'TCX', 'FIT', 'KML', 'KMZ'].every((x) => start.includes(x)));
  const ex = JSON.parse(src('public/tour-beispiele.json'));
  add('Beispielstrecken: Quelle genannt, Punkte in Deutschland', /OpenStreetMap/.test(ex.attribution) && ex.routes.length >= 3 && ex.routes.every((r) => r.points.length > 20 && r.points.every(([x, y]) => x > 5 && x < 16 && y > 47 && y < 56)));
}

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${r.name}${r.detail && !r.ok ? ` — ${r.detail}` : ''}`);
console.log(`\nverify:tour-live ${results.length - failed.length}/${results.length}`);
process.exit(failed.length ? 1 : 0);
