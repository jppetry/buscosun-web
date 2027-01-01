// Measurement only: lets the refitted entries (globalThis.__wNew) replace the learned T/Td of 0–48 h inside the engine. Changes no file.
const A = "const pr = predictLearned(learnedT, 'K', sit);", B = 'const share = useLearnedHeight && vertical ?';
export async function load(url, context, nextLoad) {
  const r = await nextLoad(url, context); if (!/\/src\/pointForecast\/cubeSource\.ts$/.test(url)) return r;
  const src = String(r.source); if (!src.includes(A) || !src.includes(B)) throw new Error('e2e: line missing');
  return { ...r, source: src.replace(A, `${A} const wNew = !!globalThis.__wNew && vertical != null && leadH <= 48 && globalThis.__wNew(pr, sit, vertical);`).replace(B, 'const share = useLearnedHeight && vertical && !wNew ?') };
}
