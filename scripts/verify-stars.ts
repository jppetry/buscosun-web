/**
 * verify:stars — stargazing (docs/superpowers/specs/2027-01-02-sternennacht-design.md).
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-stars.ts
 */
import { readFileSync } from 'node:fs';
import { clearShare, nightAhead } from '../src/stars/snClear.ts';
import { snCell, snChance, snHit, snStage, type SnInput } from '../src/stars/snChance.ts';
import { altAz, moonAt, moonShadow, planetAt, sidereal, solarEclipse, solarLongitude, sunAt, type SnPlanet } from '../src/stars/snAstro.ts';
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
console.log(`verify:stars ${n - bad}/${n} ok`);
if (bad) process.exit(1);
