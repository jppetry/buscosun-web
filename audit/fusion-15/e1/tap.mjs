// E1 (scratch only): load-time tap on the engine of THIS checkout (the candidate). Nothing on disk changes.
//   globalThis.__e1Preps   array → per native step { ms, tier, gT, gH, vT, vCase, vSurf } (read only, values unchanged)
//   globalThis.__e1HookA   true  → the D2 hook of rule (a), word for word (for the per-step comparison with the engine option)
const CUBE = [
  ['const cubeSample = cubeSampleOf(a.tier, stepForSample, a.series);',
    'const cubeSample = cubeSampleOf(a.tier, stepForSample, a.series); const __e1G = cubeSample.temperature;'],
  ['    return { a, leadH, flags, grid, cubeSample, vertical, spd,',
    "    globalThis.__e1Preps?.push({ ms: a.validAtMs, tier: a.tier, gT: __e1G, gH: cubeSample.hModEff ?? null, vT: vertical?.t ?? null, vCase: vertical?.case ?? null, vSurf: vertical?.surfaceBased ?? null });\n    return { a, leadH, flags, grid, cubeSample, vertical, spd,"],
];
const VERT = [
  ['  const surfaceBased = zBase <= hModEff + DZ_SURFACE_M;',
    "  const surfaceBased = zBase <= hModEff + DZ_SURFACE_M;\n  if (globalThis.__e1HookA && surfaceBased && hTrue < zBase) { globalThis.__e1HookHits = (globalThis.__e1HookHits ?? 0) + 1; return finish(tMean - gamma * dhM, 'A', gamma, null, null, null); }"],
];
function patch(src, reps, name) {
  for (const [a, b] of reps) {
    const n = src.split(a).length - 1;
    if (n !== 1) throw new Error(`e1 tap ${name}: pattern found ${n}× (need 1): ${a.slice(0, 70)}`);
    src = src.replace(a, b);
  }
  return src;
}
export async function load(url, context, nextLoad) {
  const r = await nextLoad(url, context);
  if (/\/buscosun-web\/src\/pointForecast\/cubeSource\.ts$/.test(url)) return { ...r, source: patch(String(r.source), CUBE, 'cubeSource') };
  if (/\/buscosun-web\/src\/pointForecast\/fusion\/vertical\.ts$/.test(url)) return { ...r, source: patch(String(r.source), VERT, 'vertical') };
  return r;
}
