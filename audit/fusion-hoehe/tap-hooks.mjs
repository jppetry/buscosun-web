// Measurement only: reads the learned stage's input at load time and records the candidates of freeze-h.json. Changes no value of the engine.
const LINE = "const pr = predictLearned(learnedT, 'K', sit);";
const TAP = `${LINE} if (globalThis.__hTap && dhM > 100 && cubeSample.temperature != null && vertical) { const I0 = globalThis.__hIdx, z0 = z.slice(); z0[I0.dh] = 0; z0[I0.absDh] = 0; z0[I0.dTsfc] = 0;
  const p0 = predictLearned(learnedT, 'K', { ...sit, z: z0, dhM: 0, dTsfcK: 0, k: { ...sit.k, t: vertical.t } });
  globalThis.__hTap.push({ ms: a.validAtMs, tier: a.tier, dh: dhM, leadH, rule: vertical.t, L: pr.mu.t, L0: p0.mu.t, td: pr.mu.td }); }`;
export async function load(url, context, nextLoad) {
  const r = await nextLoad(url, context);
  if (!/\/src\/pointForecast\/cubeSource\.ts$/.test(url)) return r;
  const src = String(r.source); if (!src.includes(LINE)) throw new Error('tap: line missing');
  return { ...r, source: src.replace(LINE, TAP) };
}
