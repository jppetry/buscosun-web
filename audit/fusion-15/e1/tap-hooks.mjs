// D1 (scratch only): observe the temperature chain of buscosun Fusion without changing it — text taps on cubeSource.ts at load time.
const REPL = [
  ['const cubeSample = cubeSampleOf(a.tier, stepForSample, a.series);', 'const cubeSample = cubeSampleOf(a.tier, stepForSample, a.series); const __tG = cubeSample.temperature;'],
  ["if (vertical) for (const f of vertical.flags) if (f !== 'gammaImplausible' && !flags.includes(f)) flags.push(f);", "if (vertical) for (const f of vertical.flags) if (f !== 'gammaImplausible' && !flags.includes(f)) flags.push(f); const __tV = cubeSample.temperature;"],
  ["let learnedMu: Prep['learnedMu'] = null, learnedSigma: Prep['learnedSigma'] = null;", "const __tT = cubeSample.temperature; let learnedMu: Prep['learnedMu'] = null, learnedSigma: Prep['learnedSigma'] = null;"],
  ['    return { a, leadH, flags, grid, cubeSample, vertical, spd,', "    globalThis.__tapPreps?.push({ ms: a.validAtMs, tier: a.tier, rawT: a.step.values.t2m, rawH: a.step.values.hModEff, rawT850: a.step.values.t850 ?? null, grid: grid ? { t: grid.values.t2m, h: grid.hModEffM, n: grid.weights?.length, w: grid.weights } : null, tGrid: __tG, tVert: __tV, tTerr: __tT, vertical, prof: cubeSample.profile ?? null, hModEff: cubeSample.hModEff ?? null, terr: terrainRes ? { dTcapK: terrainRes.dTcapK ?? null, dTuhiK: terrainRes.dTuhiK ?? null } : null, learned: learnedMu?.t ?? null, sit: learnedSit ? { dhM: learnedSit.dhM, dTsfcK: learnedSit.dTsfcK, muC: learnedSit.muC ?? null, route: learnedSit.route, kT: learnedSit.k.t, z: learnedSit.z } : null, learnedSigmaT: learnedSigma?.temperature ?? null, sources: a.series?.sources ?? null });\n    return { a, leadH, flags, grid, cubeSample, vertical, spd,"],
];
export async function load(url, context, nextLoad) {
  const r = await nextLoad(url, context);
  if (!/\/src\/pointForecast\/cubeSource\.ts$/.test(url)) return r;
  let src = String(r.source);
  for (const [a, b] of REPL) { if (!src.includes(a)) throw new Error(`tap: pattern missing: ${a.slice(0, 60)}`); src = src.replace(a, b); }
  const m = /(\n\s*const result = fuseCubePoint\(input,[^\n]*\);)/.exec(src);
  if (!m) throw new Error('tap: result line missing');
  src = src.replace(m[1], `${m[1]} globalThis.__tapResult = result;`);
  return { ...r, source: src };
}
