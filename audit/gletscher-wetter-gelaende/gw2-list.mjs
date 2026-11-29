#!/usr/bin/env node
/**
 * Phase GW2, step 4 — 20 glaciers, the published values of two runs side by side: today (`legacy`, `off`) and `check` + `obs on`.
 *   t now        weather chunk, median elevation, run hour (°C)
 *   tn/tx +1 d   weather document, median elevation, day 1 = hours 24–47 from the run hour (°C)
 *   snow tongue  weather document: Σ new snow at the tongue / Σ precipitation over the 14 days (%; „–" without precipitation)
 *   melt index   melt document `ix7` p50 (7-day mean of the daily index)
 *   0 °C level   melt document `zf[1]`, daily maximum of day 1 (m)
 *   warm nights  melt document `nf`: nights 22–05 UTC above 0 °C at the tongue in 14 days
 *
 *   node audit/gletscher-wetter-gelaende/gw2-list.mjs <run today> <run new> <catalog.json> <ids comma>
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const [A, B, catFile, idsArg] = process.argv.slice(2);
const J = (p) => JSON.parse(readFileSync(p, 'utf8'));
const cat = new Map(J(catFile).glaciers.map((g) => [g.id, g]));
function load(dir) {
  const melt = readdirSync(join(dir, 'out', 'melt')).find((f) => /^\d{10}\.json$/.test(f));
  const run = melt.replace('.json', '');
  const md = new Map(J(join(dir, 'out', 'melt', melt)).glaciers.map((r) => [r.id, r]));
  const wd = new Map(J(join(dir, 'out', 'melt', 'wx', `${run}.json`)).glaciers.map((r) => [r.id, r]));
  const hr = new Map();
  for (const f of readdirSync(join(dir, 'out', 'melt', 'wx', run)).filter((x) => !x.startsWith('var-') && !x.startsWith('col-'))) for (const [id, r] of Object.entries(J(join(dir, 'out', 'melt', 'wx', run, f)).glaciers)) hr.set(id, r);
  return { md, wd, hr };
}
const a = load(A), b = load(B);
const f1 = (v) => (v == null ? '–' : (Math.round(v * 10) / 10).toFixed(1).replace('.', ','));
const val = (x, id) => {
  const m = x.md.get(id), w = x.wd.get(id), h = x.hr.get(id);
  const p = w?.p?.reduce((s, v) => s + v, 0) ?? 0, sn = w?.sn?.[0]?.reduce((s, v) => s + v, 0) ?? 0;
  return { t: h?.t?.[1]?.[0], tn: w?.tn?.[1]?.[1], tx: w?.tx?.[1]?.[1], snow: p > 0.5 ? Math.round((100 * sn) / p) : null, ix: m?.ix7?.[1], zf: m?.zf?.[1], nf: m?.nf, f: m?.f };
};
console.log('| Gletscher | Land | km² | t jetzt | tn/tx +1 d | Schnee Zunge | Schmelzindex | 0-°C-Grenze +1 d | Nächte > 0 °C |');
console.log('|---|---|---|---|---|---|---|---|---|');
for (const id of idsArg.split(',')) {
  const g = cat.get(id), x = val(a, id), y = val(b, id);
  const pair = (u, v, fmt = f1) => `${fmt(u)} → ${fmt(v)}`;
  const pct = (v) => (v == null ? '–' : `${v} %`), int = (v) => (v == null ? '–' : String(v));
  console.log(`| ${g.name}${x.f && x.f !== 'own' ? ' ¹' : ''} | ${g.country} | ${f1(g.area?.km2)} | ${pair(x.t, y.t)} | ${f1(x.tn)}/${f1(x.tx)} → ${f1(y.tn)}/${f1(y.tx)} | ${pair(x.snow, y.snow, pct)} | ${pair(x.ix, y.ix, int)} | ${pair(x.zf, y.zf, int)} | ${pair(x.nf, y.nf, int)} |`);
}
