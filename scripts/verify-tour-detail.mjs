/**
 * verify:tour-detail — phase TD (`audit/tour-detail-3d.md`): the pure logic of „Die Tour im Detail“ and the wiring of the 3D
 * picture on the stage. Geometry and timing are REAL (`test-routes/*.gpx`); weather is set field by field at the edge of each
 * rule, with a negative control.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-tour-detail.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const results = [];
const add = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });
const src = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const code = (p) => src(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

// movementTypes.tsx holds JSX icons: its defaults are read from the source text (as verify:tour-live)
const MT = [...src('src/route/movementTypes.tsx').matchAll(/id: '([a-z]+)', label: '([^']*)', category: '(foot|bike)'[\s\S]*?defaults: profile\(\{([^}]*)\}\)/g)].map((m) => {
  const kv = Object.fromEntries(m[4].split(',').map((x) => x.split(':').map((y) => y.trim())).filter((x) => x.length === 2).map(([k, v]) => [k, Number(v)]));
  return { id: m[1], label: m[2], category: m[3], defaults: { flatSpeedKmh: kv.flat, ascentRateMh: kv.ascent ?? 400, descentRateMh: kv.descent ?? 500, climbStrength: kv.climb ?? 3, maxDownhillKmh: kv.maxDown ?? 45 } };
});
const stub = `export const MOVEMENT_TYPES = ${JSON.stringify(MT)}; export function getMovementType(id) { return MOVEMENT_TYPES.find((m) => m.id === id); }`;
register('data:text/javascript,' + encodeURIComponent(`const STUB = ${JSON.stringify('data:text/javascript,' + encodeURIComponent(stub))};
export async function resolve(s, c, next) { if (/(^|[\\\\/])movementTypes(\\.tsx)?$/.test(s)) return { url: STUB, shortCircuit: true }; return next(s, c); }`));

const { buildTourTrack } = await import('../src/route/tourTrack.ts');
const { computeTimingIterated } = await import('../src/route/tourTiming.ts');
const { MODELS } = await import('../src/route/movementModels.ts');
const { BREAK_DEFAULTS, defaultBreakConfig } = await import('../src/route/breaks.ts');
const L = await import('../src/route/tourLiveModel.ts');
const D = await import('../src/route/tourDetailModel.ts');
const { sunsetNear } = await import('../src/route/daylight.ts');
const { LIMITS } = await import('../src/route/route3d/gonogo.ts');

const gpx = (t) => ({ name: /<name>([^<]*)<\/name>/.exec(t)?.[1], points: [...t.matchAll(/<trkpt\s+lat="([-\d.]+)"\s+lon="([-\d.]+)"\s*>(?:\s*<ele>([-\d.]+)<\/ele>)?/g)].map((m) => ({ lat: +m[1], lon: +m[2], ele: m[3] != null ? +m[3] : undefined })) });
const WINTER = new Date(2026, 11, 31, 13, 0).getTime(), SUMMER = new Date(2026, 5, 20, 9, 0).getTime(), MIN = 60_000;
const tour = async (file, id, start) => {
  const track = await buildTourTrack(gpx(src(`test-routes/${file}.gpx`)), 'gpx'), type = MT.find((m) => m.id === id);
  const { timing } = computeTimingIterated(track, { ...type.defaults }, MODELS[id], defaultBreakConfig(BREAK_DEFAULTS[id]), start, type.category, null);
  return { track, timing, samples: timing.sampleEtas, map: D.timeMap(track, timing), mode: type.category === 'foot' ? 'fuss' : 'rad' };
};
const blank = { temperatureC: null, apparentTempC: null, windSpeedMps: null, windDirectionDeg: null, gustMps: null, relativeHumidityPct: null, cloudCoverPct: null, uvIndex: null, precipitationMmH: null, precipitationSource: null, precipitationType: 'none', snowLineM: null, foehn: null, warnings: [], confidence: {}, cellId: 0, sourcesUsed: [], isInterpolated: false, validityFlags: ['ok'], fusion: null };
const calm = { temperatureC: 12, apparentTempC: 11, windSpeedMps: 2, gustMps: 5, precipitationMmH: 0, cloudCoverPct: 20, windDirectionDeg: 0 };
const stepsOf = (t, f = () => calm) => L.buildSteps(t.samples.map((s, i) => ({ ...s, weather: { ...blank, ...f(s, i, t.samples.length) } })), t.track.points, t.mode);
const moments = (t, st, batteryEmptyM = null) => D.momentsOf({ steps: st, facts: L.factsOf(st), mode: t.mode, map: t.map, milestones: t.timing.milestones, batteryEmptyM });

const hike = await tour('de-hilly-schauinsland', 'wandern', WINTER), summer = await tour('de-hilly-schauinsland', 'wandern', SUMMER);
const all = [hike, summer, ...(await Promise.all([['at-alpine-patscherkofel', 'wandern'], ['ch-alpine-scheidegg', 'trail'], ['de-flat-berlin', 'gravel']].map(([f, id]) => tour(f, id, SUMMER))))];

/* ============================ time and place ============================ */
add('Zeit und Ort: Start und Ziel treffen genau', all.every((t) => Math.abs(t.map.timeAt(0) - t.map.t0) < 1 && Math.abs(t.map.timeAt(1) - t.timing.arrivalMs) < 1 && t.map.at(t.map.t0) === 0 && Math.abs(t.map.at(t.map.t1) - 1) < 1e-9));
add('Zeit und Ort: hin und zurück derselbe Ort', all.every((t) => [0.07, 0.31, 0.5, 0.77, 0.96].every((f) => Math.abs(t.map.at(t.map.timeAt(f)) - f) < 0.002)));
add('Zeit und Ort: läuft nie rückwärts', all.every((t) => { let p = -1; for (let i = 0; i <= 500; i++) { const v = t.map.at(t.map.t0 + ((t.map.t1 - t.map.t0) * i) / 500); if (v < p - 1e-9) return false; p = v; } return true; }));
{
  const b = hike.timing.milestones.filter((m) => m.departureMs != null);
  add('In der Pause bleibt der Ort stehen', b.length > 0 && b.every((m) => Math.abs(hike.map.at(m.arrivalMs + 30_000) - hike.map.at(m.departureMs - 30_000)) < 1e-6), `${b.length} Pausen`);
  add('Zeitpunkte der Stützstellen stimmen mit der Zeitrechnung (± 1 min)', all.every((t) => t.samples.every((s) => Math.abs(t.map.timeAt(s.dist / t.map.len) - s.etaMs) < MIN || t.timing.milestones.some((m) => m.departureMs != null && Math.abs(m.dist - s.dist) < 60))));
}
{
  const ok = [[1, 300], [6, 1000], [10, 340], [30, 340]].every(([h, w]) => { const t = D.hourTicks(WINTER + 7 * MIN, WINTER + h * 60 * MIN, w, 56); const px = t.slice(1).map((x, i) => ((x - t[i]) / (h * 60 * MIN)) * w); return t.length > 0 && t.length < 24 && px.every((x) => x >= 50) && t.every((x) => new Date(x).getMinutes() % 15 === 0); });
  add('Uhrzeiten an der Achse: runde Zeiten mit Abstand', ok);
}

/* ============================ the run of the day ============================ */
for (const t of all) {
  const m = moments(t, stepsOf(t));
  if (!(m[0].icon === 'los' && m[m.length - 1].icon === 'ziel' && m.every((x, i) => !i || x.at >= m[i - 1].at) && m.length <= D.MOMENTS_MAX && m.every((x) => x.f >= 0 && x.f <= 1 && x.at >= t.map.t0 - 1 && x.at <= t.map.t1 + 1))) add('Ablauf: beginnt mit dem Start, endet mit der Ankunft, nach Uhrzeit, nichts außerhalb der Tour', false, JSON.stringify(m.map((x) => [L.hm(x.at), x.title])));
}
add('Ablauf: Start zuerst, Ankunft zuletzt, nach Uhrzeit, höchstens 14', true);
{
  const n = hike.samples.length, st = stepsOf(hike, (s, i) => ({ ...calm, temperatureC: 5 - (i / n) * 9, gustMps: 6 + (i / n) * 18, precipitationMmH: i >= 2 ? 0.4 : 0, precipitationType: i > n / 2 ? 'snow' : 'rain' })), m = moments(hike, st), t = m.map((x) => x.title).join(' | ');
  add('Ablauf: Regen, Schnee, Böen, Frost, Sonnenuntergang stehen drin', /Regen beginnt/.test(t) && /Regen geht in Schnee über/.test(t) && /Stärkste Böe, 8\d km\/h/.test(t) && /Unter 0 °C/.test(t) && /Sonne geht unter/.test(t), t);
  add('Ablauf: jede Pause mit Dauer', hike.timing.milestones.filter((x) => x.departureMs != null).every((x) => m.some((y) => y.at === x.arrivalMs && /ause, \d+ Minuten/.test(y.title))));
  const set = sunsetNear(WINTER + 3 * 3.6e6, st[st.length - 1].lat, st[st.length - 1].lon), sun = m.find((x) => /geht unter/.test(x.title));
  add('Sonnenuntergang auf die Minute, nicht auf die nächste Stützstelle', sun && Math.abs(sun.at - set) <= 2 * MIN, sun && L.hm(sun.at));
}
{
  const t = moments(summer, stepsOf(summer)).map((x) => x.title).join(' | ');
  add('Ablauf: ruhiger Sommertag nennt weder Regen noch Schnee, Frost, Böen oder Sonnenuntergang', !/Regen|Schnee|0 °C|Böe|Sonne/.test(t), t);
  const none = moments(summer, stepsOf(summer, () => ({}))).map((x) => `${x.title} ${x.text}`).join(' | ');
  add('Ablauf ohne Wetterwerte: „keine Daten“ statt „trocken“', /keine Daten/.test(none) && !/trocken/.test(none), none);
}
{
  const st = stepsOf(summer, (s, i, n) => ({ ...calm, precipitationMmH: i < n / 3 ? 1 : i < n * 0.8 ? 0 : null, precipitationType: 'rain' }));
  add('„Ab hier bleibt es trocken“ nur, wenn der Rest bekannt ist', !moments(summer, st).some((x) => /trocken/.test(x.title)) && moments(summer, stepsOf(summer, (s, i, n) => ({ ...calm, precipitationMmH: i < n / 3 ? 1 : 0, precipitationType: 'rain' }))).some((x) => /trocken/.test(x.title)));
  add('Leerer Akku steht im Ablauf', moments(summer, stepsOf(summer), 6000).some((x) => x.title === 'Der Akku ist leer'));
}

/* ============================ own limits ============================ */
{
  const st = stepsOf(hike, (s, i, n) => ({ ...calm, gustMps: i < n / 2 ? 10 : 20 })), sum = st.reduce((a, s) => a + s.min, 0);
  const c = D.checkLimit(st, 'gust', 50, 'max', true), e = D.checkLimit(st, 'gust', 72, 'max', true), z = D.checkLimit(stepsOf(hike, () => ({})), 'gust', 50, 'max', true);
  add('Grenze Böen: zählt nur, was darüber liegt', c.overMin > 0 && c.overMin < sum && c.first === st.find((s) => s.gust > 50) && c.spans.length === 2 && c.spans[1].state === 'over');
  add('Grenze Böen: genau an der Grenze ist noch drin', e.overMin === 0 && e.first === null, `${st[st.length - 1].gust}`);
  add('Grenze ohne Werte: fehlt, statt „bleibt in der Grenze“', z.missingMin > 0 && Math.abs(z.missingMin - sum) < 1e-6 && z.spans.every((x) => x.state === 'none'));
  add('Abschnitte decken den ganzen Weg', [c, e, z].every((x) => x.spans[0].from === 0 && x.spans[x.spans.length - 1].to === 1 && x.spans.every((y, i) => !i || y.from === x.spans[i - 1].to)));
  const f = D.checkLimit(stepsOf(hike, () => ({ ...calm, apparentTempC: -7 })), 'apparent', -6, 'min', true);
  add('Grenze Gefühlt gilt nach unten', f.overMin > 0 && D.checkLimit(stepsOf(hike, () => ({ ...calm, apparentTempC: -6 })), 'apparent', -6, 'min', true).overMin === 0);
  add('Amtliche Warnung: ohne Quelle „keine Daten“, mit Quelle 0 ohne Warnung', D.limitValue('warn', st[0], false) === null && D.limitValue('warn', st[0], true) === 0);
  add('Alle fünf Grenzwerte sind lesbar', LIMITS.length === 5 && LIMITS.every((d) => D.limitValue(d.id, stepsOf(hike)[0], true) != null));
}

/* ============================ wind rose ============================ */
{
  const at = (rel) => { const b = stepsOf(hike); return D.roseOf(L.buildSteps(hike.samples.map((s, i) => ({ ...s, weather: { ...blank, ...calm, windDirectionDeg: (b[i].bearing + rel + 720) % 360 } })), hike.track.points, 'fuss')); };
  add('Windrose: vorn, Seite, hinten je 100 %', at(0).front === 100 && at(90).side === 100 && at(-90).side === 100 && at(180).back === 100);
  const m = D.roseOf(stepsOf(hike, (s, i) => ({ ...calm, windDirectionDeg: i % 3 ? 200 : null })));
  add('Windrose: Anteile ergeben zusammen 100 %, ohne Richtung zählt eigens', m.front + m.side + m.back + m.none === 100 && m.none > 0, JSON.stringify([m.front, m.side, m.back, m.none]));
}

/* ============================ start ============================ */
{
  const st = stepsOf(hike), entry = (offsetMin, wetMin, complete = true) => ({ offsetMin, wetMin, peakMmH: 1, totalMm: 1, peakGustMps: 10, peakWindMps: 5, minApparentC: 0, radarShare: 0, coverage: 1, complete });
  const o = D.startOptions({ steps: st, map: hike.map, startMs: WINTER, nowMs: WINTER - 90 * MIN, window: [entry(-120, 0), entry(-60, 30), entry(0, 200), entry(60, 90), entry(120, 20, false)], ratings: [], best: null });
  add('Startzeiten: nichts Vergangenes, nichts Unvollständiges', o.map((x) => (x.startMs - WINTER) / MIN).join() === '-60,0,60', o.map((x) => (x.startMs - WINTER) / MIN).join());
  add('Später starten heißt im Winter mehr Dunkelheit', o[2].darkMin >= o[1].darkMin + 50, `${o.map((x) => Math.round(x.darkMin))}`);
  const say = D.startSay(o[2], o[1]);
  add('Satz nennt Regen UND Dunkelheit im Vergleich', /kürzer im Regen/.test(say) && /länger im Dunkeln/.test(say), say);
  const dark = D.darkOf(st, 12 * 3.6e6, hike.map);
  add('Nachts ist die ganze Tour dunkel', dark.dark.length === 1 && dark.dark[0][0] === 0 && dark.dark[0][1] > 0.99);
  add('Mittags im Sommer ist nichts dunkel', D.darkOf(stepsOf(summer), 0, summer.map).darkMin === 0);
  const none = D.startOptions({ steps: st, map: hike.map, startMs: WINTER, nowMs: WINTER, window: [], ratings: [], best: null });
  add('Ohne Vorhersage bleibt der eigene Start stehen und nennt die Lücke', none.length === 1 && none[0].wetMin === null && /keine Daten/.test(D.wetText(none[0])) && !/trocken/.test(D.startSay(none[0], none[0])));
}

/* ============================ files ============================ */
{
  const ics = D.icsOf({ title: 'Tour, "Süd"; Gipfel', startMs: WINTER, endMs: hike.map.t1, text: `Zeile 1\nZeile 2 ${'ä'.repeat(120)}`, lat: 47.9, lon: 7.8, stampMs: WINTER });
  add('Kalender: Zeilen höchstens 75 Byte, CRLF, Sonderzeichen geschützt', ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75) && !/[^\r]\n/.test(ics) && ics.includes('SUMMARY:Tour\\, "Süd"\\; Gipfel') && ics.replace(/\r\n /g, '').includes('Zeile 1\\nZeile 2'));
  add('Kalender: Beginn und Ende in Weltzeit', ics.includes(`DTSTART:${new Date(WINTER).toISOString().replace(/[-:]|\.\d{3}/g, '')}`) && /DTEND:\d{8}T\d{6}Z/.test(ics) && ics.startsWith('BEGIN:VCALENDAR') && ics.endsWith('END:VCALENDAR\r\n'));
  const x = D.gpxOf('A & B <1>', hike.track.points), back = gpx(x);
  add('GPX: jeder Punkt kommt wieder heraus, Name geschützt', back.points.length === hike.track.points.length && x.includes('A &amp; B &lt;1&gt;') && Math.abs(back.points[5].lat - hike.track.points[5].lat) < 1e-6 && Math.abs(back.points[5].ele - hike.track.points[5].ele) < 0.06);
  add('GPX ohne Höhen bleibt ohne Höhen', !/<ele>/.test(D.gpxOf('x', [{ lat: 1, lon: 2, ele: NaN }])));
  add('Dateiname ohne Umlaute und Zeichen', D.fileName('Tour: Süd/Straße – Ä') === 'tour-sud-strasse-a', D.fileName('Tour: Süd/Straße – Ä'));
}

/* ============================ wiring ============================ */
{
  const live = code('src/route/TourLive.tsx'), view = code('src/route/TourView.tsx'), s3 = code('src/route/route3d/TourStage3D.tsx'), fx = code('src/route/route3d/stageFx.ts'), det = code('src/route/TourDetail.tsx');
  add('3D und Detailseite laden erst bei Bedarf', /lazy\(\(\) => import\('\.\/route3d\/TourStage3D'\)\)/.test(live) && /lazy\(\(\) => import\('\.\/TourDetail'\)\)/.test(live));
  add('Die Adresse /tourenplanung/3d öffnet den dritten Teil der Bühne', /p\.view === '3d' \? '3d'/.test(live) && /view=\{view\}/.test(view) && /view === '3d' && !liveReady/.test(view));
  add('Die älteren Ansichten sind noch da', /<Route3DView/.test(view) && /<TourResultV2/.test(view));
  add('Karte und Wetterwand tragen EINE Überhöhung', (s3.match(/const EXAGGERATION = /g) || []).length === 1 && /exaggeration: EXAGGERATION \},\n/.test(s3) && /new CurtainLayer\(\{ id: 'curtain', exaggeration: EXAGGERATION/.test(s3));
  add('Kein eigener Shader', !/gl_FragColor|gl_Position|attribute vec|varying vec|getContext\('webgl/.test(s3 + fx));
  add('Geländespeicher wird beim Schließen freigegeben', /map\.setTerrain\(null\)/.test(s3));
  add('Wind überall in km/h, keine Wörter wie „No-Go“ oder „sicher“', ![det, s3, live, src('src/route/tourDetailModel.ts')].some((t) => /['">` ]m\/s\b|No-Go|NO-GO|[Uu]nsicher|\bsicher\b/.test(t)));
  const buttons = [...det.matchAll(/<button\b[^]*?>/g)].length, wired = [...det.matchAll(/<button\b(?:(?!<\/button>)[^])*?onClick=/g)].length;
  add('Kein Knopf ohne Funktion', buttons === wired && buttons > 8, `${wired}/${buttons}`);
}

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.detail && !r.ok ? ` — ${r.detail}` : ''}`);
console.log(`\nverify:tour-detail ${results.length - failed.length}/${results.length}`);
process.exit(failed.length ? 1 : 0);
