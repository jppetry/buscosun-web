#!/usr/bin/env node
/**
 * PG-1 step 1 — station-days of the hindcast line (freeze.json `lineH`). Read only on the hindcast archive.
 * Pairs, hour by hour, the measured precipitation (truth/<day>.json.gz) with the precipitation of the hindcast cube
 * (slots/<day>/0000.json.gz, cube.t1) and writes every station-day with >= 22 paired stamps and M >= 5 mm or F >= 5 mm.
 * Computes NO ratio and prints none.
 *
 *   node audit/niederschlag-hoehe/pg-extract.mjs [--root=C:/dev/buscosun-hindcast] [--out=C:/dev/buscosun-glacier-cache/pg] [--jobs=4]
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)=(.*)$/.exec(a); return m ? [m[1], m[2]] : [a.replace(/^--/, ''), '1']; }));
const ROOT = args.root ?? 'C:/dev/buscosun-hindcast';
const OUT = args.out ?? 'C:/dev/buscosun-glacier-cache/pg';
const JOBS = Number(args.jobs ?? 4);
const SENT = -32768, MIN_PAIRED = 22, KEEP_MM = 5;
const J = (p) => JSON.parse((p.endsWith('.gz') ? gunzipSync(readFileSync(p)) : readFileSync(p)).toString('utf8'));
const COL = { cdc: 'rr1', tawes: 'rr1h', smn: 'rr1h' };

function extractDay(day) {
  const slotP = join(ROOT, 'slots', day, '0000.json.gz'), truthP = join(ROOT, 'truth', `${day}.json.gz`);
  if (!existsSync(slotP) || !existsSync(truthP)) return { day, rows: [], why: !existsSync(slotP) ? 'no slot' : 'no truth' };
  const truth = J(truthP), slot = J(slotP);
  const t1 = slot.cube?.t1;
  if (!t1) return { day, rows: [], why: 'no t1' };
  const ps = slot.scales.cube.t1.precip.scale, ts = truth.scales.truth;
  const stamps = t1.validAtMs.slice(0, 24);
  const d0 = Date.parse(`${day}T00:00:00Z`);
  if (stamps[0] !== d0) return { day, rows: [], why: 'slot does not start at 00 UTC' };
  const rows = []; let valid = 0;
  for (const [id, nets] of Object.entries(truth.byPoint)) {
    const cp = t1.byPoint[id];
    if (!cp || !nets) continue;
    const net = ['cdc', 'tawes', 'smn'].find((n) => nets[n]?.obsAtMs);
    if (!net) continue;
    const rec = nets[net], col = rec[COL[net]];
    if (!col) continue;
    const sc = ts[COL[net]].scale;
    const at = new Map(rec.obsAtMs.map((ms, i) => [ms, col[i]]));
    const pr = cp.planes.precip, hm = cp.planes.hModEff;
    let M = 0, F = 0, H = 0, n = 0;
    for (let i = 0; i < stamps.length; i++) {
      const m = at.get(stamps[i]), f = pr?.[i], h = hm?.[i];
      if (m == null || m === SENT || f == null || f === SENT || h == null || h === SENT) continue;
      M += m * sc; F += f * ps; H += h; n++;
    }
    if (n < MIN_PAIRED) continue;
    valid++;
    if (M >= KEEP_MM || F >= KEEP_MM) rows.push([id, net, Math.round(M * 100) / 100, Math.round(F * 100) / 100, Math.round(H / n), n]);
  }
  return { day, route: t1.route, rows, valid };
}

if (args.part) {
  const [k, n] = args.part.split('/').map(Number);
  const days = readdirSync(join(ROOT, 'slots')).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().filter((_, i) => i % n === k);
  const out = [];
  for (const d of days) out.push(extractDay(d));
  writeFileSync(join(OUT, `part-${k}.json`), JSON.stringify(out));
  process.exit(0);
}

mkdirSync(OUT, { recursive: true });
const self = fileURLToPath(import.meta.url);
const t0 = Date.now();
await Promise.all(Array.from({ length: JOBS }, (_, k) => new Promise((res, rej) => {
  const c = spawn(process.execPath, [self, `--part=${k}/${JOBS}`, `--root=${ROOT}`, `--out=${OUT}`], { stdio: 'inherit' });
  c.on('exit', (code) => (code === 0 ? res() : rej(new Error(`part ${k} exit ${code}`))));
})));
const all = [];
for (let k = 0; k < JOBS; k++) all.push(...J(join(OUT, `part-${k}.json`)));
all.sort((a, b) => (a.day < b.day ? -1 : 1));
const doc = {
  kind: 'pg/station-days', builtAt: new Date().toISOString(), root: ROOT,
  rule: { minPaired: MIN_PAIRED, keepMm: KEEP_MM, columns: ['id', 'net', 'M mm', 'F mm', 'hMod m', 'paired stamps'] },
  days: all.map((d) => ({ day: d.day, route: d.route ?? null, valid: d.valid ?? 0, why: d.why ?? null, rows: d.rows })),
};
const buf = gzipSync(Buffer.from(JSON.stringify(doc)));
writeFileSync(join(OUT, 'station-days.json.gz'), buf);
const nRows = all.reduce((s, d) => s + d.rows.length, 0), skipped = all.filter((d) => d.why).length;
const routes = {}; for (const d of all) routes[d.route ?? d.why] = (routes[d.route ?? d.why] ?? 0) + 1;
console.log(JSON.stringify({ days: all.length, skipped, routes, rows: nRows, validStationDays: all.reduce((s, d) => s + (d.valid ?? 0), 0), bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), seconds: Math.round((Date.now() - t0) / 1000) }));
