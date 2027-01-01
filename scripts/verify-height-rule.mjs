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

// 2 — the register: n 16, n 17 and n 18 with option and switch, the road candidate on n 19
const e16 = rel.FUSION_RELEASES.find((r) => r.n === 16), e17 = rel.FUSION_RELEASES.find((r) => r.n === 17), e18 = rel.FUSION_RELEASES.find((r) => r.n === 18), e19 = rel.FUSION_RELEASES.find((r) => r.n === 19);
add('2 Register: n 16 = freeAtmT (?hr=0), n 17 = learnedHeight (?lh=0), n 18 = learnedNear (?ln=0), n 19 = Straßenwetter (obsRoad)', e16?.option === 'freeAtmT' && e16?.io?.key === 'freeAtmT' && e16?.io?.flag === '?hr=0' && e17?.option === 'learnedHeight' && e17?.io?.flag === '?lh=0' && e18?.option === 'learnedNear' && e18?.io?.flag === '?ln=0' && e19?.option === 'obsRoad',
  `Werte 16 = ${e16?.value}, 17 = ${e17?.value}, 18 = ${e18?.value}, 19 = ${e19?.value}`);

// 3 — reader planes and cache key
const off = { stage: 'fs', freeAtmT: false }, test = { freeAtmT: true };
const stageOn = Number(rel.fusionStage().options.freeAtmT ?? 0) > 0;
add('3 Erstantwort: mit der Regel zusätzlich t850/t700, sonst die 39 Ebenen wie bisher',
  cs.CUBE_ANSWER_PLANES_HEIGHT.length === cs.CUBE_ANSWER_PLANES.length + 2 && ['t850', 't700'].every((p) => cs.CUBE_ANSWER_PLANES_HEIGHT.includes(p) && !cs.CUBE_ANSWER_PLANES.includes(p))
  && cs.heightRuleActive(test) && !cs.heightRuleActive(off) && cs.heightRuleActive({ stage: 'fs' }) === stageOn,
  `aktiv: Stufe ${cs.heightRuleActive({ stage: 'fs' })}, ?hr=1 ${cs.heightRuleActive(test)}, ?hr=0 ${cs.heightRuleActive(off)}`);
add('3b Cache-Schlüssel: ohne Feld unverändert, ?hr=1 / ?hr=0 je ein eigener Anhang',
  cs.cubeIoVariantKey({ stage: 'fs' }) === cs.cubeIoVariantKey({ stage: 'fs' }) && cs.cubeIoVariantKey({ stage: 'fs', freeAtmT: true }).endsWith('|hr') && cs.cubeIoVariantKey({ stage: 'fs', freeAtmT: false }).endsWith('|hr0')
  && !cs.cubeIoVariantKey({ stage: 'fs' }).includes('|hr') && !cs.cubeIoVariantKey({ stage: 'fs' }).includes('|lh')
  && cs.cubeIoVariantKey({ stage: 'fs', learnedHeight: false }).endsWith('|lh0') && cs.cubeIoVariantKey({ stage: 'fs', learnedHeight: true }).endsWith('|lh') && !cs.cubeIoVariantKey({ stage: 'fs' }).includes('|ln') && cs.cubeIoVariantKey({ stage: 'fs', learnedNear: false }).endsWith('|ln0') && cs.cubeIoVariantKey({ stage: 'fs', learnedNear: true }).endsWith('|ln'));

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

// 5 — buscosun Fusion 17: with the learned tables the summit keeps the height rule, the flat point and the fallbacks stay byte-identical
if (hi && flat) {
  const { loadRegister, withTablePaths } = await import('./pruefstand/lib/register.mjs');
  const RP = await import('./pruefstand/lib/replay.mjs');
  const { ClimaField } = await import('../src/ml/climaField.ts'); const { readFileSync } = await import('node:fs');
  const climaField = new ClimaField(JSON.parse(readFileSync(new URL('../public/climaGrid.json', import.meta.url), 'utf8')));
  const reg = withTablePaths(loadRegister('fusion-16')), tables = RP.loadTables(reg), feat = RP.features().byPoint;
  const run = (p, o) => { const row = { ...feat[p.id], id: p.id }, cube = {}; for (const t of ['t1', 't2', 't3']) { const s = A.archiveSeries(slot, t, p.id); if (s) cube[t] = s; }
    return cs.fuseCubePoint(A.inputFromArchive(slot, row, { cube, clima: climaField, learned: tables.learned, learnedClima: tables.clima, nowMs: slot.slotAtMs, window: { fromMs: floor, toMs: floor + 120 * H, stepH: 1 } }), { ...reg.options, ...o }); };
  const same = (a, b) => JSON.stringify(a.steps) === JSON.stringify(b.steps);
  // the summit that stands highest above its model ground (Säntis is only ≈ 460 m above it)
  const above = (p) => p.elev - (slot.cube.t2?.byPoint?.[p.id]?.hModEffM ?? Infinity);
  const top = slot.points.filter((p) => feat[p.id] && slot.cube.t1?.byPoint?.[p.id] && Number.isFinite(above(p))).sort((x, y) => above(y) - above(x))[0];
  const h16 = run(top, {}), h0 = run(top, { learnedHeight: 0 }), h17 = run(top, { learnedHeight: 1 }), h15 = run(top, { freeAtmT: 0 }), h15b = run(top, { freeAtmT: 0, learnedHeight: 1 });
  add('5a Negativkontrolle: learnedHeight 0 = Fusion 16, und ohne Höhenregel (?hr=0) bleibt es Fusion 15 (Byte für Byte)', same(h16, h0) && same(h15, h15b));
  const gap = (r) => { let s = 0, n = 0; for (const x of r.steps) { const mu = x.fused?.temperature?.dist?.mu; if (mu != null && x.vertical && x.vertical.dhM >= 500 && x.leadH <= 48 && x.flags.includes('learned')) { s += Math.abs(mu - x.vertical.t); n++; } } return n ? s / n : null; };
  const g16 = gap(h16), g17 = gap(h17);
  add('5b Gipfel ≥ 500 m über dem Modellboden: die Ausgabe bis 48 h (danach mischt die Langfrist Klima ein) folgt der Höhenregel (Abstand < 0,05 K), vorher nicht', g17 != null && g17 < 0.05 && g16 > 0.5, `${top.name} ${top.elev} m: ${g16?.toFixed(2)} → ${g17?.toFixed(3)} K`);
  add('5c Taupunkt nie über der Temperatur, Notiz nennt die Regel', h17.steps.some((x) => x.fused?.dewPoint) && h17.steps.every((x) => !x.fused?.dewPoint || !x.fused?.temperature || x.fused.dewPoint.dist.mu <= x.fused.temperature.dist.mu + 0.3) && h17.notes.some((n) => n.startsWith('learnedHeight:')) && !h16.notes.some((n) => n.startsWith('learnedHeight:')));
  add('5d Flacher Punkt: mit und ohne learnedHeight Byte für Byte gleich', same(run(flat, {}), run(flat, { learnedHeight: 1 })), flat.name);

  // 6 — buscosun Fusion 18: the winter table acts on T and Td up to 48 h and on nothing else
  const { validateTables } = await import('../src/point/fusionFit/tables.ts'), { nearShare } = await import('../src/point/fusionFit/near.ts');
  const doc = JSON.parse(readFileSync(process.env.F18_TABLE ?? 'C:/dev/buscosun-hindcast/publish/2027-01-01-f18/fusion.client.json', 'utf8')), { near, ...rest } = doc;
  add('6a Tabelle gültig, alte Abschnitte unverändert, kaputter Abschnitt wird abgelehnt', validateTables(doc).length === 0 && JSON.stringify(rest) === JSON.stringify(tables.learned) && validateTables({ ...doc, near: { ...near, vars: { ...near.vars, t: { ...near.vars.t, beta: [1] } } } }).length === 1);
  const old = tables.learned, with18 = (p, o) => { tables.learned = doc; try { return run(p, { learnedHeight: 1, ...o }); } finally { tables.learned = old; } };
  for (const p of [flat, top]) {
    const b = run(p, { learnedHeight: 1 }), n = with18(p, { learnedNear: 1 });
    add(`6b ${p.name}: Option 0, Tabelle ohne Abschnitt und ?lh=0 Byte für Byte wie vorher`, same(b, with18(p, { learnedNear: 0 })) && same(b, run(p, { learnedHeight: 1, learnedNear: 1 })) && same(run(p, {}), with18(p, { learnedHeight: 0, learnedNear: 1 })));
    const others = ['wind', 'windSpeed', 'gust', 'clouds', 'precipitation'], pick = (x) => JSON.stringify(others.map((k) => x.fused?.[k] ?? null));
    const late = n.steps.every((x, i) => x.leadH < 49 || JSON.stringify(x.fused) === JSON.stringify(b.steps[i].fused)), chg = n.steps.filter((x, i) => x.leadH <= 42 && x.fused?.temperature?.dist?.mu !== b.steps[i].fused?.temperature?.dist?.mu).length;
    add(`6c ${p.name}: nur T und Td, nur bis 48 h`, late && chg > 30 && n.steps.every((x, i) => pick(x) === pick(b.steps[i])), `${chg} Stunden geändert`);
    add(`6d ${p.name}: Taupunkt nie über der Temperatur, Notiz genannt`, n.steps.every((x) => !x.fused?.dewPoint || !x.fused?.temperature || x.fused.dewPoint.dist.mu <= x.fused.temperature.dist.mu + 0.3) && n.notes.some((q) => q.startsWith('learnedNear:')) && !b.notes.some((q) => q.startsWith('learnedNear:')));
  }
  add('6e Übergang: voll bis 42 h, 0 ab 49 h', nearShare(near, 0) === 1 && nearShare(near, 42) === 1 && nearShare(near, 45) > 0.5 && nearShare(near, 49) === 0);
}

const ok = results.every((r) => r.ok);
console.log(`\nverify:height-rule — ${results.filter((r) => r.ok).length}/${results.length}`);
process.exit(ok ? 0 : 1);
