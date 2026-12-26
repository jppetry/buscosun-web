#!/usr/bin/env node
// GM-T fetch — read only. Copies, pinned to one commit of each repo and checked against the git blob hash:
//   buscosun-archiv  glacier/v1/<day>/pairs-<run>.json.gz      (all runs 24.11. … newest)
//   buscosun-data    glacier/v1/melt/wx/<run>/<region>.json     (Fusion forcing chunks of every run from 2026112417 on)
//   buscosun-data    glacier/v1/snowpack/<run>.json             (rows: z, f owner) for the 17-UTC runs still there
// into <out>/ and writes <out>/manifest.json. Nothing is written to any repo.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2];
if (!out) throw new Error('usage: fetch.mjs <outDir>');
const UA = { 'User-Agent': 'buscosun-cache' };
const api = async (repo, p) => { const r = await fetch(`https://api.github.com/repos/jppetry/${repo}/${p}`, { headers: UA }); if (!r.ok) throw new Error(`API ${repo} ${p}: ${r.status}`); return r.json(); };
const blobSha = (b) => createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
const manifest = { builtAt: new Date().toISOString(), repos: {}, files: [] };
async function get(repo, head, e, dst) {
  mkdirSync(join(dst, '..'), { recursive: true });
  if (existsSync(dst) && blobSha(readFileSync(dst)) === e.sha) { manifest.files.push({ repo, path: e.path, sha: e.sha, cached: true }); return; }
  for (let i = 0; i < 3; i++) {
    const b = Buffer.from(await (await fetch(`https://raw.githubusercontent.com/jppetry/${repo}/${head}/${e.path}`)).arrayBuffer());
    if (blobSha(b) === e.sha) { writeFileSync(dst, b); manifest.files.push({ repo, path: e.path, sha: e.sha }); return; }
  }
  throw new Error(`hash mismatch ${repo} ${e.path}`);
}
// archive
const aHead = (await api('buscosun-archiv', 'commits/main')).sha; manifest.repos['buscosun-archiv'] = aHead;
const pairRuns = [];
for (let ms = Date.UTC(2026, 10, 24); ms <= Date.now(); ms += 86_400_000) {
  const day = new Date(ms).toISOString().slice(0, 10);
  let list = []; try { list = await api('buscosun-archiv', `contents/glacier/v1/${day}?ref=${aHead}`); } catch { continue; }
  for (const e of list.filter((x) => /^pairs-\d{10}\.json\.gz$/.test(x.name))) { await get('buscosun-archiv', aHead, e, join(out, 'archive', e.name)); pairRuns.push(e.name.slice(6, 16)); }
}
// data repo
const dHead = (await api('buscosun-data', 'commits/main')).sha; manifest.repos['buscosun-data'] = dHead;
const wx = await api('buscosun-data', `contents/glacier/v1/melt/wx?ref=${dHead}`);
const wxRuns = wx.filter((x) => x.type === 'dir' && x.name >= '2026112417').map((x) => x.name).sort();
for (const run of wxRuns) {
  const list = await api('buscosun-data', `contents/glacier/v1/melt/wx/${run}?ref=${dHead}`);
  for (const e of list.filter((x) => x.name.endsWith('.json'))) await get('buscosun-data', dHead, e, join(out, 'wx', run, e.name));
  console.error(`wx ${run}: ${list.length}`);
}
const sp = await api('buscosun-data', `contents/glacier/v1/snowpack?ref=${dHead}`);
for (const e of sp.filter((x) => /^\d{10}\.json$/.test(x.name) && x.name.slice(8, 10) === '17')) await get('buscosun-data', dHead, e, join(out, 'rows', e.name));
manifest.pairRuns = pairRuns.sort(); manifest.wxRuns = wxRuns;
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(JSON.stringify({ aHead, dHead, pairRuns: manifest.pairRuns, wxRuns, files: manifest.files.length }));
