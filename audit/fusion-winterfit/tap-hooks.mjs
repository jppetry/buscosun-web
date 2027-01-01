// Extraction only: hands the input of the learned stage (`sit`) and the value after PAP 4 + height rule to the extractor. Changes no value of the engine.
const LINE = "const pr = predictLearned(learnedT, 'K', sit);";
const TAP = `${LINE} if (globalThis.__wTap) globalThis.__wTap.push({ ms: a.validAtMs, tier: a.tier, leadH, route: sit.route, sit, rule: vertical ? vertical.t : null, mu: { ...pr.mu }, sig: { ...pr.sigma } });`;
export async function load(url, context, nextLoad) {
  const r = await nextLoad(url, context);
  if (!/\/src\/pointForecast\/cubeSource\.ts$/.test(url)) return r;
  const src = String(r.source); if (!src.includes(LINE)) throw new Error('tap: line missing');
  return { ...r, source: src.replace(LINE, TAP) };
}
