/**
 * verify:sea-tripplan — Phase SN (`audit/seewetter-neu.md`): the pure engine of the page „Ausfahrt planen“
 * (`src/sea/seaTripPlan.ts`). No network, no DOM; every value below is worked out by hand from the made-up hours.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-sea-tripplan.mjs
 *
 *   A  positions and times: one way, stay, way back; the current never enters
 *   B  classes: the user's limits, the worst quarter of an hour, missing values, lake, land cells
 *   C  best departure and its window
 *   D  drawing: simplify, land stretches, the pieces of the line
 *   E  words and suggestions; wording rules of the module; wiring
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from '../src/sea/seaTripPlan.ts';
import { tripRoute } from '../src/sea/seaTrip.ts';
import { SEA_PROFILES } from '../src/sea/seaProfiles.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (f) => readFileSync(join(ROOT, 'src', 'sea', f), 'utf8').replace(/\r\n/g, '\n');
let n = 0, bad = 0;
const add = (name, ok, note = '') => { n++; if (!ok) bad++; console.log(`  ${ok ? '✓' : '✗'} ${name}${note ? ` — ${note}` : ''}`); };
const H = 3_600_000, KN = 1 / 1.943844, T0 = Date.UTC(2026, 5, 20, 6); // 8 h in Berlin, long day
const near = (a, b, e) => Math.abs(a - b) <= e;

// 30 km due east at 54.5° N; at 10 km/h (5.4 kn) that is three hours
const lon = 30 / (111.195 * Math.cos(54.5 * Math.PI / 180));
const route = tripRoute([{ lat: 54.5, lon: 10.5 }, { lat: 54.5, lon: 10.5 + lon }]);
const kn = 10 / 1.852;
const one = P.planOf({ route, pin: null, speedKn: kn, ret: -1, durH: 3 }), two = P.planOf({ route, pin: null, speedKn: kn, ret: 2, durH: 3 });
const LIM = { windMin: 8, windMax: 20, gustMax: 25, spreadMax: null, hsMax: 1.5, wsMax: 0.2, steepMinPerS: 9, steepHsM: 0, noOffshore: true };
const wind = (w, g, d = 270) => ({ windMs: w * KN, gustMs: g * KN, windDir: d });
const data = (o = {}) => ({ wind: () => wind(12, 15), wave: () => ({ hs: 0.5, dir: 270, per: 4 }), cur: () => ({ kn: 2, to: 90 }), lake: false, ...o });

console.log('A Weg und Zeit');
add('A1 30 km bei 10 km/h = 3 Stunden, hin und zurück mit 2 Stunden Aufenthalt = 8 Stunden', near(route.km, 30, 0.1) && near(one.totalH, 3, 0.02) && near(two.totalH, 8, 0.03), `${one.totalH.toFixed(2)} h / ${two.totalH.toFixed(2)} h`);
add('A2 nach 1,5 Stunden halber Weg; Rückweg ist dieselbe Linie, Kurs gedreht', near(P.planAt(one, 1.5).km, 15, 0.1) && near(P.planAt(two, 6.5).km, 15, 0.2) && P.planAt(two, 6.5).back && near(P.planAt(two, 6.5).course, 270, 1) && near(P.planAt(two, 1.5).course, 90, 1));
add('A3 Aufenthalt am Ziel hat keinen Kurs', P.planAt(two, 4).stop && P.planAt(two, 4).course === null && near(P.planAt(two, 4).km, 30, 0.1));
add('A4 ohne Ziel und ohne Fahrt kein Plan; ein Platz hat nur seine Dauer', P.planOf({ route: tripRoute([{ lat: 54, lon: 10 }]), pin: null, speedKn: 5, ret: -1, durH: 3 }) === null && P.planOf({ route, pin: null, speedKn: 0, ret: -1, durH: 3 }) === null && P.planOf({ route: null, pin: { lat: 54, lon: 10 }, speedKn: 5, ret: 2, durH: 4 }).totalH === 4);
{
  const calm = P.runTrip(0, T0, one, data({ cur: () => null }), LIM), strong = P.runTrip(0, T0, one, data({ cur: () => ({ kn: 3, to: 270 }) }), LIM);
  add('A5 die Strömung ändert weder Ankunft noch Einstufung', calm.rows.length === strong.rows.length && calm.cls === strong.cls && calm.rows.every((r, i) => r.at.km === strong.rows[i].at.km));
}

console.log('B Einstufung');
const run = (d, l = LIM, p = one, i = 0) => P.runTrip(i, T0, p, d, l);
add('B1 innerhalb der Grenzen: passt, drei Stunden', run(data()).cls === 'passt' && run(data()).rows.length === 3, run(data()).cls);
add('B2 auf der Route zählen Windsee, Steilheit, Ufer und Mindestwind nicht (Gegenprobe: an einem Punkt zählt der Mindestwind)', run(data({ wind: () => wind(3, 5) })).cls === 'passt' && P.runTrip(0, T0, P.planOf({ route: null, pin: { lat: 54.5, lon: 10.5 }, speedKn: 5, ret: -1, durH: 2 }), data({ wind: () => wind(3, 5) }), LIM).cls !== 'passt');
add('B3 Wind, Böen und Seegang über der Grenze: je außerhalb', run(data({ wind: () => wind(24, 24) })).cls === 'ausserhalb' && run(data({ wind: () => wind(12, 30) })).cls === 'ausserhalb' && run(data({ wave: () => ({ hs: 2.4, dir: 270, per: 5 }) })).cls === 'ausserhalb');
{
  const d = data({ wave: (km) => ({ hs: km > 16 && km < 18.5 ? 2.4 : 0.5, dir: 270, per: 5 }) }), r = run(d);
  add('B4 die schlechteste Viertelstunde spricht für die Stunde: hohe Welle nur bei km 17,5', r.cls === 'ausserhalb' && r.rows[1].cls === 'ausserhalb' && r.rows[0].cls === 'passt' && r.rows[1].wave.hs === 2.4, r.rows.map((x) => x.cls).join(', '));
}
add('B5 fehlt der Wind oder der Seegang: keine Daten, nie passt', run(data({ wind: () => null })).cls === 'keine' && run(data({ wave: () => null })).cls === 'keine');
add('B6 Zelle ohne Wasser im Modell: kein Seegang, der übrige Vergleich bleibt', run(data({ wave: () => 'land' })).cls === 'passt' && run(data({ wave: () => 'land' })).rows[0].wave === null && run(data({ wave: () => 'land', wind: () => wind(24, 24) })).cls === 'ausserhalb');
add('B7 ein See bekommt keine Einstufung, ohne Wind „keine Daten“', run(data({ lake: true })).cls === 'see' && run(data({ lake: true, wind: () => wind(40, 60) })).cls === 'see' && run(data({ lake: true, wind: () => null })).cls === 'keine' && run(data({ lake: true })).rows.every((r) => r.wave === null && r.cur === null));
add('B8 außerhalb schlägt keine Daten: eine bekannte Überschreitung wird genannt', P.worseCls('keine', 'ausserhalb') === 'ausserhalb' && P.worseCls('passt', 'keine') === 'keine');
{
  const u = P.craftLimits('ufer', LIM);
  add('B9 „Ufer“ = Profil Angeln ohne Welle; die Grenzen des Nutzers bleiben unverändert', P.craftProfile('ufer') === 'angeln' && u.hsMax === null && u.wsMax === null && u.gustMax === LIM.gustMax && LIM.hsMax === 1.5 && !!SEA_PROFILES);
}

console.log('C Beste Abfahrt');
{
  // hours 0–5 gust 30 (outside), 6–12 gust 14, later gust 30
  const d = data({ wind: (_k, t) => { const i = (t - T0) / H; return wind(12, i >= 6 && i <= 12 ? 14 : 30); } });
  const runs = Array.from({ length: 16 }, (_, i) => run(d, LIM, one, i)), b = P.bestRun(runs);
  add('C1 passende Abfahrten sind genau die, deren drei Stunden alle passen (6–10)', runs.map((r, i) => (P.fits(r.cls) ? i : -1)).filter((i) => i >= 0).join() === '6,7,8,9,10');
  add('C2 beste Abfahrt = die früheste gleich gute; das Fenster reicht von 6 bis 10', b === 6 && P.runWindow(runs, b).join() === '6,10', `Stunde ${b}`);
  add('C3 passt nichts, gibt es keine beste Abfahrt', P.bestRun(runs.slice(0, 5)) === -1);
  const all = Array.from({ length: 30 }, (_, i) => P.runTrip(i, T0 + 10 * H, one, data(), LIM));
  add('C4 bei gleichem Wetter gewinnt die Fahrt bei Tag vor der früheren im Dunkeln', all[P.bestRun(all)].rows.every((r) => r.daylight) && P.bestRun(all) >= 0);
}

console.log('D Karte');
{
  const pts = Array.from({ length: 200 }, (_, i) => ({ x: i, y: Math.sin(i / 9) * 30 + (i % 2) }));
  const q = P.simplifyTo(pts, 9);
  add('D1 gezeichnete Linie: höchstens 9 Punkte, Anfang und Ende bleiben; eine Gerade behält zwei', q.length <= 9 && q.length > 2 && q[0] === pts[0] && q[q.length - 1] === pts[199] && P.simplify(Array.from({ length: 50 }, (_, i) => ({ x: i, y: 2 * i })), 2).length === 2);
  const land = (p) => { const km = (p.lon - 10.5) / lon * 30; return !(km > 10 && km < 14); }, dry = P.dryStretches(route, land, 1.2);
  add('D2 Land auf der Linie: genau ein Stück von etwa km 10 bis 14; unbekannt (null) ist kein Land', dry.length === 1 && near(dry[0][0], 10, 0.4) && near(dry[0][1], 14, 0.4) && P.dryStretches(route, () => null, 1.2).length === 0, JSON.stringify(dry.map((x) => x.map((v) => +v.toFixed(2)))));
  const pc = P.planPieces(two, run(data(), LIM, two)), p1 = P.planPieces(one, run(data()));
  add('D3 ein Stück je Stunde; mit Rückfahrt liegen beide Wege nebeneinander', p1.length === 3 && p1.every((x) => x.side === 0) && pc.length >= 6 && pc.every((x) => x.side === 5));
}

console.log('E Worte und Vorschläge');
{
  const r = run(data()), txt = [];
  for (const kind of ['segel', 'motor', 'angel', 'brett']) for (const lake of [false, true]) {
    const q = run(data({ lake })); txt.push(...q.rows.flatMap((x) => P.rowText(x, kind, 'kn', lake, null)), ...P.planFindings(q, one, { kind, limits: LIM, unit: 'kn', lake, gauge: null, water: null }).map(([, t]) => t));
  }
  add('E1 kein „sicher“, keine Fangvorhersage, keine Drift, kein Kurs-Versprechen', !/\b(un)?sicher|gefahrlos|beißt|Fang|Drift|abgetrieben/i.test(txt.join(' ')) && txt.length > 40);
  add('E2 See: der Satz „kein Wellenmodell und kein Strömungsmodell“ steht da, nie eine Seegangszahl', txt.some((t) => t.includes('Für Seen gibt es kein Wellenmodell')) && P.rowText(run(data({ lake: true })).rows[0], 'motor', 'kn', true, null).every((t) => !/Seegang/.test(t)));
  add('E3 Segler lesen zuerst den Wind zum Kurs, Motorboote zuerst den Seegang, Angler zuerst die Strömung', /Böen/.test(P.rowText(r.rows[0], 'segel', 'kn', false, null)[0]) && /^Seegang/.test(P.rowText(r.rows[0], 'motor', 'kn', false, null)[0]) && /^Strömung/.test(P.rowText(r.rows[0], 'angel', 'kn', false, null)[0]));
  add('E4 fehlender Seegang heißt „keine Daten“, nie eine Null', /Seegang: keine Daten/.test(P.rowText(run(data({ wave: () => null })).rows[0], 'motor', 'kn', false, null)[0]));
  add('E5 Dauer in Worten', P.longDur(0.5) === '30 Minuten' && P.longDur(1) === '1 Stunde' && P.longDur(2) === '2 Stunden' && P.longDur(2.67) === '2 Std. 40 Min.');
  const curve = [-1, 0, 1].map((k) => ({ t: T0 + k * H, measured: null, forecast: 500 + 20 * k, tide: null }));
  add('E6 Wasserstand steigt/fällt aus der Kurve; ohne Kurve keine Aussage', P.levelTrend({ curve }, T0) === 'steigt' && P.levelTrend({ curve: curve.map((c) => ({ ...c, forecast: -c.forecast })) }, T0) === 'fällt' && P.levelTrend(null, T0) === null);
  const hours = (cls) => Array.from({ length: 24 }, () => ({ cls, gustMs: 6, daylight: true })), sp = (id, dLon, cls) => ({ id, name: id, at: { lat: 54.5, lon: 10.5 + dLon }, hours: hours(cls) });
  const me = sp('start', 0, 'passt'), base = { from: me, spots: [me, sp('gut', 0.2, 'passt'), sp('zu', 0.25, 'ausserhalb'), sp('weit', 3, 'passt')], route: true, reachKm: 40, speedKn: 5, ret: -1, durH: 3, lake: false, clear: () => true };
  add('E7 Vorschläge: nur in Reichweite, nur innerhalb der Grenzen, nie über Land', P.tripIdeas(base).map((i) => i.id).join() === 'gut' && P.tripIdeas({ ...base, clear: () => false }).length === 0);
  add('E8 am See Vorschläge ohne Einstufung und ohne Zeit', P.tripIdeas({ ...base, lake: true }).every((i) => i.cls === 'see' && i.best === -1));
}
{
  const page = src('SeaTripPage.tsx'), hook = src('useTripPlan.ts'), host = src('SeaPage.tsx');
  add('E9 Seite: Pflichtsätze stehen da, amtliche Meldung vor den Vorschlägen', page.includes('Keine amtliche Warnung, kein Ersatz für den amtlichen Seewetterbericht und keine Navigationsgrundlage. Amtliche Warnungen gehen vor.') && page.includes('Die Linie ist kein Kurs') && page.includes('Wind: buscosun Fusion.') && page.indexOf('{messages.map(') < page.indexOf('<h2>Vorschläge</h2>') && !/dangerouslySetInnerHTML/.test(page));
  add('E10 die Seite wird erst beim Öffnen geladen; ein fehlgeschlagener Abruf wird wiederholt, bevor die Stunde als „keine Daten“ gilt', /lazy\(\(\) => import\('\.\/SeaTripPage'\)\)/.test(host) && /go < 3/.test(hook) && /tripFieldStep\(x\.run\.runMs, t\) != null/.test(hook));
}
console.log(`verify:sea-tripplan — ${n - bad}/${n}${bad ? ` (${bad} FEHLER)` : ''}`);
process.exit(bad ? 1 : 0);
