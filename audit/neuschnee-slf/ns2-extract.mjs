#!/usr/bin/env node
/**
 * NS2 step 2 — day-0 series of the five t1 sources at the cells of the 83 far SLF sites, from Open-Meteo on AWS Open Data (CC BY 4.0), into the
 * second root C:\dev\buscosun-glacier-cache\slf\hc2 (never a repository). Runs extract_openmeteo.py --route series one (model, winter) after the
 * other in this process — one heavy run at a time; resumable (finished files are skipped). Stops when free memory falls below 3 GB.
 *
 *   node audit/neuschnee-slf/ns2-extract.mjs [--dry] [--models=dwd_icon_d2,…] [--winters=2023/24,…]
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';
import { CACHE, args } from './ns-lib.mjs';

const ROOT = join(CACHE, 'hc2').replace(/\\/g, '/');
const PY = 'C:/dev/buscosun-hindcast/.venv/Scripts/python.exe';
const MODELS = (args.models ?? 'dwd_icon_d2,dwd_icon_eu,ecmwf_ifs025,ecmwf_aifs025_single,meteoswiss_icon_ch1').split(',');
// D-1 of the first window and the day before (completeness guard of build-slots) up to the last reading day + 1
const RANGES = { '2023/24': ['2023-10-29', '2024-05-01'], '2024/25': ['2024-10-29', '2025-05-01'], '2025/26': ['2025-10-29', '2026-05-01'] };
const winters = (args.winters ?? Object.keys(RANGES).join(',')).split(',');
const LOG = join(ROOT, 'log', 'ns2-extract.jsonl'); mkdirSync(join(ROOT, 'log'), { recursive: true });

for (const w of winters) for (const m of MODELS) {
  const free = os.freemem() / 1024 ** 3;
  if (free < 3) { console.error(`stop before ${m} ${w}: free memory ${free.toFixed(1)} GB < 3 GB`); process.exit(3); }
  const [from, to] = RANGES[w];
  const t0 = Date.now();
  const r = spawnSync(PY, ['-I', '-X', 'utf8', 'scripts/hindcast/extract_openmeteo.py', '--model', m, '--route', 'series', '--from', from, '--to', to, '--workers', '3', ...(args.dry ? ['--dry'] : [])],
    { env: { ...process.env, HINDCAST_ROOT: ROOT }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const lines = `${r.stdout ?? ''}`.trim().split('\n');
  const summary = lines.reverse().find((l) => l.startsWith('{')) ?? null;
  const rec = { winter: w, model: m, from, to, status: r.status, s: Math.round((Date.now() - t0) / 1000), freeGb: Math.round(os.freemem() / 1024 ** 3 * 10) / 10, summary: summary ? JSON.parse(summary) : null, stderr: (r.stderr ?? '').trim().split('\n').slice(-3) };
  appendFileSync(LOG, `${JSON.stringify(rec)}\n`);
  console.log(`${w} ${m}: status ${r.status}, ${rec.s} s, ${rec.summary ? `planned ${rec.summary.planned}, skipped ${rec.summary.skipped}, read ${rec.summary.read}, failed ${rec.summary.failed ?? 0}, ${Math.round((rec.summary.bytes ?? 0) / 1048576)} MiB` : rec.stderr.join(' | ')}`);
  if (r.status !== 0) { console.error(`extractor failed for ${m} ${w}`); process.exit(2); }
}
