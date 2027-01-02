/**
 * verify:stars — stargazing (docs/superpowers/specs/2027-01-02-sternennacht-design.md).
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-stars.ts
 */
import { clearShare, nightAhead, skyWord } from '../src/stars/snClear.ts';

let bad = 0, n = 0;
const ok = (name: string, cond: boolean, got?: unknown) => { n++; if (!cond) { bad++; console.log(`FAIL ${name}${got === undefined ? '' : ` — ${JSON.stringify(got)}`}`); } };
const near = (a: number | null, b: number, d = 1e-9) => a != null && Math.abs(a - b) <= d;
const U = Date.UTC;

// --- free sky
ok('clear: no cloud', clearShare(0, 0, 0) === 1);
ok('clear: a full veil lets part of the stars through', near(clearShare(0, 0, 100), 0.45), clearShare(0, 0, 100));
ok('clear: low and middle cloud overlap by chance', near(clearShare(50, 50, 0), 0.25), clearShare(50, 50, 0));
ok('clear: full low cloud', clearShare(100, 0, 0) === 0);
ok('clear: a missing layer is never clear', clearShare(null, 0, 0) === null && clearShare(0, undefined, 0) === null && clearShare(0, 0, NaN) === null);
ok('clear: values out of range stay in range', clearShare(-3, 0, 0) === 1 && clearShare(104, 0, 0) === 0);
ok('word: limits', skyWord(0.55) === 'klar' && skyWord(0.549) === 'lücken' && skyWord(0.3) === 'lücken' && skyWord(0.29) === 'dicht' && skyWord(null) === null);

// --- nights run from noon to noon
const slot = U(2026, 10, 10, 23, 14);
ok('night: the running one', nightAhead(slot, U(2026, 10, 11, 1), 10) === 0);
ok('night: the next evening', nightAhead(slot, U(2026, 10, 11, 18), 10) === 1);
ok('night: the morning after belongs to it', nightAhead(slot, U(2026, 10, 12, 4), 10) === 1);
ok('night: asked at noon, tonight is the running one', nightAhead(U(2026, 10, 10, 12), U(2026, 10, 10, 20), 10) === 0);

// --- summary
console.log(`verify:stars ${n - bad}/${n} ok`);
if (bad) process.exit(1);
