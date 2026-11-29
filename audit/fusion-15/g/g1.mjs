// Fusion 15 G, step 1: the offset of the SWIS air temperature against W1 — the frozen rule of g-regel.md (hash in freeze.json).
// node --experimental-strip-types --disable-warning=ExperimentalWarning --import ./scripts/lib/register-ts.mjs audit/fusion-15/g/g1.mjs \
//      --freeze=<sha256 of freeze.json, LF> [--check] [--archive=C:/dev/buscosun-archiv/road/v1] [--w1=…/wahrheit/W1] [--catalog=…/stations.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ROBS, roadAirFits, roadCorrected, roadDewOf, roadHeldBack, roadOffsetBin, roadSeriesMask, roadVfb6Of } from '../../../scripts/obs/roadObsQc.mjs';
import { readBlock } from '../../../scripts/pruefstand/lib/common.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)=(.*)$/.exec(a); return m ? [m[1], m[2]] : [a.replace(/^--/, ''), true]; }));
const HERE = fileURLToPath(new URL('./', import.meta.url));
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const shaText = (p) => sha(readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
// ── the frozen rule ──────────────────────────────────────────────────────────────────────────────────────────────────
const freeze = JSON.parse(readFileSync(join(HERE, 'freeze.json'), 'utf8'));
const fSha = shaText(join(HERE, 'freeze.json'));
if (args.freeze !== fSha) throw new Error(`freeze.json sha256 ${fSha} ≠ --freeze`);
for (const [f, h] of Object.entries(freeze.files)) { const got = shaText(join(ROOT, f)); if (got !== h) throw new Error(`frozen file ${f} changed (${got.slice(0, 12)} ≠ ${h.slice(0, 12)})`); }
console.log(`freeze ${fSha.slice(0, 12)}: ${Object.keys(freeze.files).length} files match (LF)`);
if (args.check) process.exit(0);

const ARCH = args.archive ?? 'C:/dev/buscosun-archiv/road/v1';
const W1 = args.w1 ?? 'C:/dev/buscosun-pruefstand/wahrheit/W1';
const CATP = args.catalog ?? 'C:/dev/buscosun-data/road/v1/static/stations.json';
const PNET = join(ROOT, 'scripts/pruefstand/protokoll/p1/pruefnetz.json');
const J = (p) => JSON.parse(readFileSync(p, 'utf8'));
const km = (a, b, c, d) => { const r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r; const h = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const slotMs = (s) => Date.UTC(2000 + +s.slice(0, 2), +s.slice(2, 4) - 1, +s.slice(4, 6), +s.slice(6, 8), +s.slice(8, 10));
const out = []; const log = (s) => { out.push(s); console.log(s); };

const DAYS = freeze.window.days;
const cat = J(CATP).stations;
// ── series per station over the window ───────────────────────────────────────────────────────────────────────────────
const slots = []; const ser = new Map(); // id → { ta: [], td: [], rs: [] } aligned with `slots`
for (const d of DAYS) for (const half of ['00', '12']) {
  const a = JSON.parse(gunzipSync(readFileSync(join(ARCH, d, `${half}.json.gz`))));
  const base = slots.length;
  for (const s of a.slots) slots.push(slotMs(s));
  for (const [id, s] of Object.entries(a.stations)) {
    let e = ser.get(id); if (!e) { e = { ta: [], td: [], rs: [] }; ser.set(id, e); }
    for (let k = 0; k < a.slots.length; k++) { e.ta[base + k] = s.ta?.[k] ?? null; e.td[base + k] = s.td?.[k] ?? null; e.rs[base + k] = s.rs?.[k] ?? null; }
  }
}
const N = slots.length;
for (const e of ser.values()) for (const k of ['ta', 'td', 'rs']) for (let i = 0; i < N; i++) if (e[k][i] === undefined) e[k][i] = null;
log(`window ${DAYS[0]} … ${DAYS.at(-1)}: ${N} slots, ${ser.size} stations; catalogue ${Object.keys(cat).length} (${CATP}, sha256 ${sha(readFileSync(CATP)).slice(0, 12)})`);
// Q2
const rsta = new Map();
for (const [id, e] of ser) { let s = 0, n = 0; for (let i = 0; i < N; i++) if (e.rs[i] != null && e.ta[i] != null) { s += Math.abs(e.rs[i] - e.ta[i]); n++; } rsta.set(id, [s, n]); }
const vfb6 = roadVfb6Of(rsta);
log(`Q2 V-FB-6 stations (mean |rs − ta| > ${ROBS.vfb6K} K): ${vfb6.length} — ${vfb6.join(' ')}`);
// Q3/Q4
const mask = new Map(); let q34 = 0, q34n = 0;
for (const [id, e] of ser) { const m = roadSeriesMask(slots, e.ta); mask.set(id, m); for (let i = 0; i < N; i++) if (e.ta[i] != null) { q34n++; if (!m[i]) q34++; } }
log(`Q3/Q4: ${q34} of ${q34n} values dropped (${((100 * q34) / q34n).toFixed(2)} %)`);
// pairs with W1 (DE)
const w1m = J(join(W1, 'manifest.json'));
const pn = J(PNET).stations.filter((x) => x.w1);
if (pn.map((x) => x.id).join() !== w1m.stations.join()) throw new Error('W1 station order ≠ pruefnetz');
const NV = w1m.vars.length, iT = w1m.vars.indexOf('t'), iTd = w1m.vars.indexOf('td');
const w1de = pn.map((x, i) => ({ i, id: x.id, lat: x.lat, lon: x.lon, elev: x.elevM, country: x.country })).filter((x) => x.country === 'DE' && Number.isFinite(x.elev));
const pairs = new Map();
for (const [id, c] of Object.entries(cat)) {
  if (!Number.isFinite(c.h) || !ser.has(id)) continue;
  let best = null;
  for (const w of w1de) { const d = km(c.lat, c.lon, w.lat, w.lon); if (d <= 5 && Math.abs(w.elev - c.h) <= 50 && (!best || d < best.d)) best = { ...w, d }; }
  if (best) pairs.set(id, best);
}
const heldIds = [...pairs.keys()].filter(roadHeldBack);
log(`pairs: ${pairs.size} SWIS stations (${heldIds.length} held back) with ${new Set([...pairs.values()].map((w) => w.id)).size} W1 stations; distance median ${[...pairs.values()].map((w) => w.d).sort((a, b) => a - b)[pairs.size >> 1]?.toFixed(1)} km`);
// per full-hour slot: Q1 against all stations of the slot, then the pairs
const rows = []; let q1 = 0, q1n = 0, q5 = 0;
const blocks = new Map();
for (let i = 0; i < N; i++) {
  const ms = slots[i]; if (ms % 3_600_000 !== 0) continue;
  const day = new Date(ms).toISOString().slice(0, 10), hr = new Date(ms).getUTCHours();
  if (!blocks.has(day)) blocks.set(day, readBlock(join(W1, `${day}.f32`)).data);
  const blk = blocks.get(day);
  const all = [];
  for (const [id, e] of ser) { const c = cat[id]; if (c && e.ta[i] != null) all.push({ id, lat: c.lat, lon: c.lon, h: Number.isFinite(c.h) ? c.h : null, rs: e.rs[i], ta: e.ta[i] }); }
  for (const [id, w] of pairs) {
    const e = ser.get(id), ta = e.ta[i]; if (ta == null) continue;
    if (vfb6.includes(id) || !mask.get(id)[i]) continue;
    q1n++;
    const me = all.find((x) => x.id === id);
    if (!roadAirFits(me, all)) { q1++; continue; }
    const t = blk[(w.i * 24 + hr) * NV + iT], tdw = blk[(w.i * 24 + hr) * NV + iTd];
    const td = roadDewOf(ta, e.td[i]); if (e.td[i] != null && td == null) q5++;
    rows.push({ id, held: roadHeldBack(id), ms, bin: roadOffsetBin(ms), ta, t: t === t ? t : null, td, tdw: tdw === tdw ? tdw : null });
  }
}
log(`Q1: ${q1} of ${q1n} paired values outside the neighbour band · Q5: ${q5} dew points above the air`);
// offsets from the kept stations
const off = [], offN = [];
for (let b = 0; b < 8; b++) { const e = rows.filter((r) => !r.held && r.bin === b && r.t != null).map((r) => r.ta - r.t); offN.push(e.length); off.push(e.length >= ROBS.offMinN ? Math.round((e.reduce((p, x) => p + x, 0) / e.length) * 100) / 100 : 0); }
log(`offset per 3-h window (UTC 00–02 … 21–23), K: ${off.map((x) => (x >= 0 ? '+' : '') + x.toFixed(2)).join(' ')} · n ${offN.join(' ')}`);
// report
const f2 = (x) => (x >= 0 ? '+' : '') + x.toFixed(2);
const st = (e) => (e.length ? `n ${String(e.length).padStart(5)} bias ${f2(e.reduce((p, x) => p + x, 0) / e.length)} MAE ${(e.reduce((p, x) => p + Math.abs(x), 0) / e.length).toFixed(2)}` : 'n     0');
const errs = (sel, corr) => sel.filter((r) => r.t != null).map((r) => (corr ? roadCorrected(r.ta, r.ms, off) : r.ta) - r.t);
for (const [name, sel] of [['fit (kept)', rows.filter((r) => !r.held)], ['held-back fifth', rows.filter((r) => r.held)]]) {
  log(`— ${name}: ${new Set(sel.map((r) => r.id)).size} stations`);
  for (let b = 0; b < 8; b++) { const s = sel.filter((r) => r.bin === b); log(`  ${String(3 * b).padStart(2, '0')}–${String(3 * b + 2).padStart(2, '0')} UTC  raw ${st(errs(s, false))} · corrected ${st(errs(s, true))}`); }
  const raw = errs(sel, false), cor = errs(sel, true);
  log(`  all          raw ${st(raw)} · corrected ${st(cor)} · |ta − t| > 3 K raw ${((100 * raw.filter((x) => Math.abs(x) > 3).length) / (raw.length || 1)).toFixed(1)} % corrected ${((100 * cor.filter((x) => Math.abs(x) > 3).length) / (cor.length || 1)).toFixed(1)} %`);
  const tdE = sel.filter((r) => r.td != null && r.tdw != null).map((r) => r.td - r.tdw);
  log(`  td − td(W1)  ${st(tdE)}`);
}
log(`§3.4 (October, same days, no check chain, no held-back split): n 12 882 · bias +0.21 · MAE 0.60 · > 3 K 1.3 %; td n 12 405 · +0.37 · 0.72`);
const result = { kind: 'fusion15/g-offsets', freeze: fSha, rule: 'audit/fusion-15/g/g-regel.md', window: freeze.window, catalogSha256: sha(readFileSync(CATP)), binH: ROBS.binH, offsetK: off, n: offN, vfb6 };
writeFileSync(join(HERE, 'offsets.json'), JSON.stringify(result, null, 2) + '\n');
writeFileSync(join(HERE, 'g1.log'), out.join('\n') + '\n');
