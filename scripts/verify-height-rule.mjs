#!/usr/bin/env node
// verify:height-rule — buscosun Fusion 16, the height rule (`src/pointForecast/fusion/heightRule.ts`, option `freeAtmT`).
// Against a real point-archive slot (buscosun-archiv, origin/main): self test, negative control (option off / 0 = byte-identical to
// Fusion 15, with a counter-probe that the comparison sees a difference), effect only above the model ground, reader planes and key.
//   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/verify-height-rule.mjs [--archive=C:/dev/buscosun-archiv]
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const ARCH = arg('archive', 'C:/dev/buscosun-archiv');
const results = [];
const add = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'OK  ' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };

const hr = await import('../src/pointForecast/fusion/heightRule.ts');
const cs = await import('../src/pointForecast/cubeSource.ts');
const rel = await import('../src/pointForecast/fusion/fusionRelease.ts');
const A = await import('./fusionfit/lib/archiveAdapter.mjs');

// 1 — pure rule
const st = hr.heightRuleSelfTest();
add('1 Selbsttest der Regel (Rampe, Talpunkt, Kappe t3, freie Atmosphäre, ohne ps, unter 925 hPa, über 700 hPa)', st.ok, st.checks.filter((c) => !c.ok).map((c) => c.what).join('; '));

// 2 — the register: entry n 16 with the option, the road candidate on n 17, the switch `?hr=0`
const e16 = rel.FUSION_RELEASES.find((r) => r.n === 16), e17 = rel.FUSION_RELEASES.find((r) => r.n === 17);
add('2 Register: n 16 = Option freeAtmT mit Schalter ?hr=0, n 17 = Straßenwetter (obsRoad)', e16?.option === 'freeAtmT' && e16?.io?.key === 'freeAtmT' && e16?.io?.flag === '?hr=0' && e17?.option === 'obsRoad',
  `16 ${e16?.option} · 17 ${e17?.option} · Wert 16 = ${e16?.value}`);

// 3 — reader planes and cache key
const off = { stage: 'fs', freeAtmT: false }, test = { freeAtmT: true };
const stageOn = Number(rel.fusionStage().options.freeAtmT ?? 0) > 0;
add('3 Erstantwort: mit der Regel zusätzlich t850/t700, sonst die 39 Ebenen wie bisher',
  cs.CUBE_ANSWER_PLANES_HEIGHT.length === cs.CUBE_ANSWER_PLANES.length + 2 && ['t850', 't700'].every((p) => cs.CUBE_ANSWER_PLANES_HEIGHT.includes(p) && !cs.CUBE_ANSWER_PLANES.includes(p))
  && cs.heightRuleActive(test) && !cs.heightRuleActive(off) && cs.heightRuleActive({ stage: 'fs' }) === stageOn,
  `aktiv: Stufe ${cs.heightRuleActive({ stage: 'fs' })}, ?hr=1 ${cs.heightRuleActive(test)}, ?hr=0 ${cs.heightRuleActive(off)}`);
add('3b Cache-Schlüssel: ohne Feld unverändert, ?hr=1 / ?hr=0 je ein eigener Anhang',
  cs.cubeIoVariantKey({ stage: 'fs' }) === cs.cubeIoVariantKey({ stage: 'fs' }) && cs.cubeIoVariantKey({ stage: 'fs', freeAtmT: true }).endsWith('|hr') && cs.cubeIoVariantKey({ stage: 'fs', freeAtmT: false }).endsWith('|hr0')
  && !cs.cubeIoVariantKey({ stage: 'fs' }).includes('|hr'));

// 4 — engine on a real archive slot
const tree = execFileSync('git', ['-C', ARCH, 'ls-tree', '-r', 'origin/main'], { encoding: 'utf8', maxBuffer: 64 << 20 })
  .split('\n').map((l) => l.match(/^\d+ blob ([0-9a-f]{40})\t(\d{4}-\d{2}-\d{2}\/\d{4}\.json\.gz)$/)).filter(Boolean);
const [, blob, path] = tree.at(-1);
const slot = JSON.parse(gunzipSync(execFileSync('git', ['-C', ARCH, 'cat-file', 'blob', blob], { maxBuffer: 512 << 20 })).toString('utf8'));
const H = 3_600_000, floor = Math.floor(slot.slotAtMs / H) * H;
const inputOf = (p) => {
  const cube = {};
  for (const t of ['t1', 't2', 't3']) { const s = A.archiveSeries(slot, t, p.id); if (s) cube[t] = s; }
  return A.inputFromArchive(slot, { lat: p.lat, lon: p.lon, country: p.country, elevM: p.elev }, { cube, clima: null, nowMs: slot.slotAtMs, window: { fromMs: floor, toMs: floor + 240 * H, stepH: 1 } });
};
const tOf = (r) => r.steps.map((s) => s.vertical?.t ?? null);   // the cube member at the point after PAP 4 (+ rule)
const pick = (pred) => slot.points.find((p) => pred(p) && slot.cube.t2?.byPoint?.[p.id]);
const hi = pick((p) => p.elev >= 2400), flat = pick((p) => p.country === 'DE' && p.elev < 300 && Math.abs((slot.cube.t2.byPoint[p.id].hModEffM ?? 0) - p.elev) < 60);
if (!hi || !flat) { add('4 Archivpunkte gefunden (Gipfel ≥ 2 400 m, flacher DE-Punkt)', false, path); }
else {
  const run = (p, o) => cs.fuseCubePoint(inputOf(p), { hourly: true, ...o });
  const hBase = run(hi, {}), hZero = run(hi, { freeAtmT: 0 }), hOn = run(hi, { freeAtmT: 1 });
  const fBase = run(flat, {}), fOn = run(flat, { freeAtmT: 1 });
  const same = (a, b) => JSON.stringify(a.steps) === JSON.stringify(b.steps);
  add('4a Negativkontrolle: Option 0 = ohne Option, Byte für Byte (Gipfel)', same(hBase, hZero), `${hi.name} ${hi.elev} m, ${hBase.steps.length} Schritte, Slot ${path}`);
  add('4b Gegenprobe: derselbe Vergleich sieht die Regel am Gipfel (Option 1 ≠ ohne)', !same(hBase, hOn));
  const tb = tOf(hBase), to = tOf(hOn);
  const diffs = tb.map((v, i) => (v != null && to[i] != null ? to[i] - v : null)).filter((d) => d != null);
  const mean = diffs.reduce((s, d) => s + d, 0) / Math.max(1, diffs.length);
  add('4c Wirkung am Gipfel: Temperatur ändert sich, im Mittel um weniger als 6 K', diffs.some((d) => Math.abs(d) > 0.01) && Math.abs(mean) < 6, `Mittel ${mean.toFixed(2)} K über ${diffs.length} Stunden`);
  add('4d Flacher Punkt (|Höhe − Modellboden| < 60 m): Option 1 = ohne, Byte für Byte', same(fBase, fOn), `${flat.name} ${flat.elev} m`);
  add('4e Notiz nennt die Regel nur mit Option', hOn.notes.some((n) => n.startsWith('freeAtmT:')) && !hBase.notes.some((n) => n.startsWith('freeAtmT:')));
}

const ok = results.every((r) => r.ok);
console.log(`\nverify:height-rule — ${results.filter((r) => r.ok).length}/${results.length}`);
process.exit(ok ? 0 : 1);
