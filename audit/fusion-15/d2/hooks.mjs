// D2 (scratch only): load-time text taps on the engine of the version under test. Nothing on disk changes; every switch is a
// global that is undefined by default, so with no switch set the engine computes byte-identically (checked by --selftest).
//   globalThis.__d2Preps            array → per native step the temperature chain (raw cell, grid, PAP 4, PAP 5, learned)
//   globalThis.__d2NoVertical       true  → PAP 4 off (the member stays at h_mod_eff; the engine's linear 6.5 K/km does the rest)
//   globalThis.__d2SkipLearned(ctx) fn    → true = the learned stage is not applied at this step (ctx: tier, dhM, dTsfcK)
//   globalThis.__d2RuleA            true  → rule (a): below the base of a SURFACE inversion no inversion, case A with Γ_eff
const CUBE = [
  ['const cubeSample = cubeSampleOf(a.tier, stepForSample, a.series);',
    'const cubeSample = cubeSampleOf(a.tier, stepForSample, a.series); const __d2G = cubeSample.temperature;'],
  ['const vertical = useVertical && hTrue != null ? applyVertical(cubeSample, hTrue, STANDARD_LAPSE_PER_M) : null;',
    'const vertical = useVertical && !globalThis.__d2NoVertical && hTrue != null ? applyVertical(cubeSample, hTrue, STANDARD_LAPSE_PER_M) : null;'],
  ['if (learnedT && geometryOk && input.terrain && hTrue != null) {',
    'const __d2Skip = !!(learnedT && geometryOk && input.terrain && hTrue != null && globalThis.__d2SkipLearned && globalThis.__d2SkipLearned({ tier: a.tier, dhM: vertical?.dhM ?? (((cubeSample.hModEff ?? cubeSample.sourceElevation ?? null) != null) ? hTrue - (cubeSample.hModEff ?? cubeSample.sourceElevation) : 0), dTsfcK: dTsfcProxy(num(v.t2m), num(v.t850), num(v.hModEff)) }));\n    if (learnedT && geometryOk && input.terrain && hTrue != null && !__d2Skip) {'],
  ['    return { a, leadH, flags, grid, cubeSample, vertical, spd,',
    "    globalThis.__d2Preps?.push({ ms: a.validAtMs, tier: a.tier, rawT: num(v.t2m), rawH: num(v.hModEff), gT: __d2G, gH: cubeSample.hModEff ?? null, vCase: vertical?.case ?? null, vT: vertical?.t ?? null, vDh: vertical?.dhM ?? null, vSurf: vertical?.surfaceBased ?? null, vPool: vertical?.poolDepthM ?? null, learned: learnedMu?.t ?? null, skip: __d2Skip, dTsfc: dTsfcProxy(num(v.t2m), num(v.t850), num(v.hModEff)) });\n    return { a, leadH, flags, grid, cubeSample, vertical, spd,"],
];
const VERT = [
  ['  const surfaceBased = zBase <= hModEff + DZ_SURFACE_M;',
    "  const surfaceBased = zBase <= hModEff + DZ_SURFACE_M;\n  if (globalThis.__d2RuleA && surfaceBased && hTrue < zBase) { globalThis.__d2RuleAHits = (globalThis.__d2RuleAHits ?? 0) + 1; return finish(tMean - gamma * dhM, 'A', gamma, null, null, null); }"],
];
function patch(src, reps, name) {
  for (const [a, b] of reps) {
    const n = src.split(a).length - 1;
    if (n !== 1) throw new Error(`d2 hook ${name}: pattern found ${n}× (need 1): ${a.slice(0, 70)}`);
    src = src.replace(a, b);
  }
  return src;
}
export async function load(url, context, nextLoad) {
  const r = await nextLoad(url, context);
  if (/\/src\/pointForecast\/cubeSource\.ts$/.test(url)) return { ...r, source: patch(String(r.source), CUBE, 'cubeSource') };
  if (/\/src\/pointForecast\/fusion\/vertical\.ts$/.test(url)) return { ...r, source: patch(String(r.source), VERT, 'vertical') };
  return r;
}
