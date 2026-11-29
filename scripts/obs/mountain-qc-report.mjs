#!/usr/bin/env node
/**
 * mountain-qc-report.mjs — Fusion 15, tasks B1 and B3: the archived half-hourly/hourly station files of the glacier line
 * (`buscosun-archiv` `glacier/v1/<day>/stn-<slot>.json.gz`, read only) for the stations of `imis`, `tirol`, `bz` with temperature.
 *
 *   B1  how many stations deliver a temperature per slot (per network, per 500-m step, by UTC hour), the age of the value when
 *       the slot is written (median, p90), the stations that never deliver, what the producer rejected
 *   B3  the rules of `mountainQc.mjs` over every archived value: shares per rule × network × day/night, the ten stations that
 *       lose most, three example series, usable stations in a night and a noon slot per 500-m step
 *
 *   node --experimental-strip-types --disable-warning=ExperimentalWarning --import ./scripts/lib/register-ts.mjs scripts/obs/mountain-qc-report.mjs \
 *        --archive=<dir holding the day folders of glacier/v1> --catalog=<glacier/v1/stn/stations.json> --terrain=<station-terrain.json>
 *        [--night=02] [--noon=11] [--json=<out.json>] [--ex=<id>[@rule],…]
 *        [--obs-stations=<obs/v1/stations.json> --ref=<10-min temperatures of the reference stations: { t0Ms, stepMs, n, stations: { id: { t: [] } } }>]
 *
 * With `--obs-stations` and `--ref` (B2b point 4): the size of the radiation error against the nearest ventilated obs/v1 station.
 *
 * Read only; writes nothing but the optional JSON.
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { STN_REJECT_TEXT } from '../../src/glacier/glacierStationContract.ts';
import { MQC_CONSTANTS, MQC_RULES, MQC_MAX_AGE_MIN, MQC_LAPSE_K_PER_M, MQC_DEM_ABOVE_MAX_M, MQC_DEM_BELOW_MAX_M, qcOwn, withNeighbours, sunElevationDeg, freshnessOf, distanceKm } from './mountainQc.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)=?(.*)$/.exec(a); return m ? [m[1], m[2] === '' ? true : m[2]] : [a, true]; }));
for (const k of ['archive', 'catalog', 'terrain']) if (!args[k]) { console.error(`--${k}=… fehlt`); process.exit(2); }
const NIGHT_H = Number(args.night ?? 2), NOON_H = Number(args.noon ?? 11);
const NETS = ['imis', 'tirol', 'bz'];
const HOUR = 3_600_000, MIN = 60_000;

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const cat = readJson(args.catalog);
const stations = [...cat.stations, ...(cat.ext?.stations ?? [])].filter((s) => s.vars.includes('t') && NETS.includes(s.id.split(':')[0]));
const byId = new Map(stations.map((s) => [s.id, { ...s, net: s.id.split(':')[0] }]));
const terrain = readJson(args.terrain).stations;

// ── the archive ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const docs = [];
for (const day of readdirSync(args.archive).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()) {
  for (const f of readdirSync(join(args.archive, day)).filter((f) => /^stn-\d{10}(30)?\.json\.gz$/.test(f))) {
    const d = JSON.parse(gunzipSync(readFileSync(join(args.archive, day, f))));
    docs.push({ file: `${day}/${f}`, slot: d.hour, writtenMs: Date.parse(d.builtAt), entries: { ...d.stations, ...(d.ext?.stations ?? {}) }, rejected: d.rejected ?? [] });
  }
}
docs.sort((a, b) => a.writtenMs - b.writtenMs);
if (!docs.length) { console.error('keine Slot-Dateien unter --archive'); process.exit(1); }

const tOf = (e) => (typeof e?.v?.t === 'number' ? { t: e.v.t, ms: Date.parse(e.t), own: true } : typeof e?.older?.t?.v === 'number' ? { t: e.older.t.v, ms: Date.parse(e.older.t.t), own: false } : null);
const stepOf = (elev) => Math.floor(elev / 500) * 500;
const stepName = (s) => `${s}–${s + 500} m`;
const q = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)} %` : '—');
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);
const short = (id) => (id.startsWith('tirol:') ? id.slice(0, 14) : id);
const hhUtc = (ms) => new Date(ms).getUTCHours();

// ── B1 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const b1 = { slots: docs.length, from: docs[0].slot, to: docs.at(-1).slot, net: {}, step: {}, hour: {}, age: {}, rejected: {}, never: [] };
const delivered = new Map(stations.map((s) => [s.id, 0]));
for (const n of NETS) { b1.net[n] = { stations: 0, perSlot: [] }; b1.age[n] = []; b1.rejected[n] = {}; }
for (const s of byId.values()) { b1.net[s.net].stations++; const k = stepOf(s.elev); b1.step[k] ??= { stations: 0, perSlot: [] }; b1.step[k].stations++; }
for (const d of docs) {
  const cN = Object.fromEntries(NETS.map((n) => [n, 0])), cS = {};
  for (const [id, e] of Object.entries(d.entries)) {
    const s = byId.get(id); if (!s) continue;
    const x = tOf(e); if (!x) continue;
    cN[s.net]++; cS[stepOf(s.elev)] = (cS[stepOf(s.elev)] ?? 0) + 1; delivered.set(id, delivered.get(id) + 1);
    b1.age[s.net].push((d.writtenMs - x.ms) / MIN);
  }
  for (const n of NETS) b1.net[n].perSlot.push(cN[n]);
  for (const k of Object.keys(b1.step)) b1.step[k].perSlot.push(cS[k] ?? 0);
  const h = hhUtc(d.writtenMs);
  b1.hour[h] ??= Object.fromEntries(NETS.map((n) => [n, []]));
  for (const n of NETS) b1.hour[h][n].push(cN[n]);
  for (const [id, what, why] of d.rejected) { const s = byId.get(id); if (s && what === 't') b1.rejected[s.net][why] = (b1.rejected[s.net][why] ?? 0) + 1; }
}
b1.never = [...delivered].filter(([, n]) => n === 0).map(([id]) => byId.get(id));
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

console.log(`\n=== B1 — temperature per slot · ${b1.slots} archived slots ${b1.from} … ${b1.to} (written times ${new Date(docs[0].writtenMs).toISOString().slice(0, 16)} … ${new Date(docs.at(-1).writtenMs).toISOString().slice(0, 16)} UTC)`);
console.log(`catalogue ${cat.builtAt}: ${byId.size} stations with t (${NETS.map((n) => `${n} ${b1.net[n].stations}`).join(', ')})\n`);
console.log(`${pad('network', 8)} ${lpad('stations', 8)} ${lpad('mean/slot', 10)} ${lpad('share', 8)} ${lpad('min', 5)} ${lpad('max', 5)} ${lpad('age p50', 8)} ${lpad('age p90', 8)} ${lpad('> 90 min', 9)}  rejected t by the producer`);
for (const n of NETS) {
  const r = b1.net[n], a = b1.age[n];
  const rej = Object.entries(b1.rejected[n]).map(([k, v]) => `${k} ${v}`).join(', ') || '—';
  console.log(`${pad(n, 8)} ${lpad(r.stations, 8)} ${lpad(mean(r.perSlot).toFixed(1), 10)} ${lpad(pct(mean(r.perSlot), r.stations), 8)} ${lpad(Math.min(...r.perSlot), 5)} ${lpad(Math.max(...r.perSlot), 5)} ${lpad(Math.round(q(a, 0.5)) + ' min', 8)} ${lpad(Math.round(q(a, 0.9)) + ' min', 8)} ${lpad(pct(a.filter((x) => x > 90).length, a.length), 9)}  ${rej}`);
}
const allAge = NETS.flatMap((n) => b1.age[n]);
console.log(`${pad('all', 8)} ${lpad(byId.size, 8)} ${lpad(mean(docs.map((_, i) => NETS.reduce((s, n) => s + b1.net[n].perSlot[i], 0))).toFixed(1), 10)} ${lpad('', 8)} ${lpad('', 5)} ${lpad('', 5)} ${lpad(Math.round(q(allAge, 0.5)) + ' min', 8)} ${lpad(Math.round(q(allAge, 0.9)) + ' min', 8)} ${lpad(pct(allAge.filter((x) => x > 90).length, allAge.length), 9)}`);
console.log(`\n${pad('elevation', 13)} ${lpad('stations', 8)} ${lpad('mean/slot', 10)} ${lpad('share', 8)}`);
for (const k of Object.keys(b1.step).map(Number).sort((a, b) => a - b)) { const r = b1.step[k]; console.log(`${pad(stepName(k), 13)} ${lpad(r.stations, 8)} ${lpad(mean(r.perSlot).toFixed(1), 10)} ${lpad(pct(mean(r.perSlot), r.stations), 8)}`); }
console.log(`\nby UTC hour of the written slot (share of the network's stations, mean over the slots of that hour; n = slots):`);
console.log(`${pad('UTC', 4)} ${lpad('n', 3)} ${NETS.map((n) => lpad(n, 8)).join(' ')}`);
for (const h of Object.keys(b1.hour).map(Number).sort((a, b) => a - b)) console.log(`${pad(String(h).padStart(2, '0'), 4)} ${lpad(b1.hour[h].imis.length, 3)} ${NETS.map((n) => lpad(pct(mean(b1.hour[h][n]), b1.net[n].stations), 8)).join(' ')}`);
console.log(`\nnever deliver a temperature (${b1.never.length}):`);
for (const s of b1.never) console.log(`  ${pad(short(s.id), 15)} ${pad(s.name, 32)} ${lpad(s.elev, 5)} m  vars ${s.vars.join(',')}`);

// ── B3 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// per station: every archived value (one per stamp) with the entry, for history (contract), series (buried)
const hist = new Map(); // id → [{ ms, v }] accepted entries, ascending
const series = new Map(); // id → [{ ms, t }]
const values = []; // judged values
const lastFresh = new Map(); // id → freshnessOf(...) of the station's previous archived reading (B2b)
const freshCount = { unreliable: 0, rescued: 0, staleByRepeat: 0 };
for (const d of docs) {
  const slotVals = [];
  for (const [id, e] of Object.entries(d.entries)) {
    const s = byId.get(id); if (!s) continue;
    const x = tOf(e); if (!x) continue;
    const ser = series.get(id) ?? []; if (!ser.some((p) => p.ms === x.ms)) ser.push({ ms: x.ms, t: x.t }); series.set(id, ser);
    const h = (hist.get(id) ?? []).filter((p) => p.ms < Date.parse(e.t) && Date.parse(e.t) - p.ms <= 8 * HOUR).sort((a, b) => b.ms - a.ms);
    const reading = { id, ms: Date.parse(e.t), v: e.v ?? {}, ...(e.older ? { older: Object.fromEntries(Object.entries(e.older).map(([k, o]) => [k, { v: o.v, ms: Date.parse(o.t) }])) } : {}) };
    const ff = s.vars.includes('ff') && typeof e.v?.ff === 'number' && Date.parse(e.t) === x.ms ? e.v.ff : null;
    const fresh = freshnessOf({ stampMs: x.ms, t: x.t, writtenMs: d.writtenMs }, lastFresh.get(id) ?? null);
    lastFresh.set(id, fresh);
    const stampOld = d.writtenMs - x.ms > MQC_MAX_AGE_MIN * MIN, effOld = d.writtenMs - fresh.effMs > MQC_MAX_AGE_MIN * MIN;
    if (fresh.stampUnreliable) freshCount.unreliable++;
    if (stampOld && !effOld) freshCount.rescued++;
    if (!stampOld && effOld) freshCount.staleByRepeat++;
    const own = qcOwn({ reading, src: e.src ?? s.net, writtenMs: d.writtenMs, history: h, valueMs: x.ms, fresh, terrain: terrain[id], series: ser, snowCm: e.v?.snow ?? null, sensorHeightCm: null, st: { lat: s.lat, lon: s.lon, net: s.net }, ff });
    slotVals.push({ id, s, t: x.t, ms: x.ms, own });
  }
  // the producer's own rejections of t: values that existed, never archived
  for (const [id, what, why] of d.rejected) { const s = byId.get(id); if (s && what === 't') values.push({ id, s, slot: d.slot, writtenMs: d.writtenMs, ms: d.writtenMs, t: null, final: { verdict: 'drop', by: 'contract', why: `producer: ${why}`, results: [{ rule: 'contract', verdict: 'drop', why }] }, producer: true }); }
  const others = slotVals.filter((x) => x.own.verdict !== 'drop').map((x) => ({ id: x.id, lat: x.s.lat, lon: x.s.lon, elev: x.s.elev, t: x.t }));
  for (const x of slotVals) values.push({ ...x, slot: d.slot, writtenMs: d.writtenMs, final: withNeighbours(x.own, { id: x.id, lat: x.s.lat, lon: x.s.lon, elev: x.s.elev }, x.t, others) });
  for (const [id, e] of Object.entries(d.entries)) { if (!byId.has(id)) continue; const l = hist.get(id) ?? []; const ms = Date.parse(e.t); if (!l.some((p) => p.ms === ms)) l.push({ ms, v: e.v ?? {} }); hist.set(id, l); }
}
for (const v of values) v.day = sunElevationDeg(v.s.lat, v.s.lon, v.ms) > 0 ? 'day' : 'night';

console.log(`\n=== B3 — rules of scripts/obs/mountainQc.mjs over ${values.length} temperature values (${values.filter((v) => v.producer).length} of them rejected by the producer before the archive)`);
console.log(`constants: ${Object.entries(MQC_CONSTANTS).map(([k, c]) => `${k} ${typeof c.v === 'object' ? JSON.stringify(c.v) : c.v} (${c.origin})`).join(' · ')}`);
const grp = (fn) => { const m = new Map(); for (const v of values) { const k = fn(v); if (!m.has(k)) m.set(k, []); m.get(k).push(v); } return m; };
console.log(`\nunreliable stamps (B2b): ${freshCount.unreliable} readings changed their value under an unchanged stamp (marked stampUnreliable, age from the previous slot) at ${new Set(values.filter((v) => v.final.results.some((r) => r.stampUnreliable)).map((v) => v.id)).size} stations; ${freshCount.rescued} readings rescued (stamp older than ${MQC_MAX_AGE_MIN} min, the value is not); ${freshCount.staleByRepeat} readings newly stale (value and stamp unchanged for more than ${MQC_MAX_AGE_MIN} min although the stamp alone was younger)`);
const posDrop = [...byId.values()].filter((s) => { const d = terrain[s.id]?.demMinusCat; return typeof d === 'number' && (d > MQC_DEM_ABOVE_MAX_M || d < -MQC_DEM_BELOW_MAX_M); }).sort((a, b) => terrain[a.id].demMinusCat - terrain[b.id].demMinusCat);
console.log(`\nposition: ${posDrop.length} stations dropped (GLO-30 cell more than ${MQC_DEM_ABOVE_MAX_M} m above or ${MQC_DEM_BELOW_MAX_M} m below the catalogue); ${[...byId.values()].filter((s) => typeof terrain[s.id]?.demMinusCat !== 'number').map((s) => `${short(s.id)} without DEM verdict`).join(', ') || 'every station has a DEM verdict'}`);
for (const s of posDrop) console.log(`  ${pad(short(s.id), 15)} ${pad(s.name, 32)} catalogue ${lpad(s.elev, 5)} m  GLO-30 ${lpad(terrain[s.id].demZ.toFixed(0), 5)} m  (${terrain[s.id].demMinusCat > 0 ? '+' : ''}${terrain[s.id].demMinusCat.toFixed(0)} m)`);
console.log(`\nfinal verdict per network and day/night (day = sun above 0° at the station):`);
console.log(`${pad('network', 8)} ${pad('', 6)} ${lpad('values', 7)} ${lpad('keep', 8)} ${lpad('flag', 8)} ${lpad('drop', 8)}`);
for (const n of NETS) for (const dn of ['day', 'night']) {
  const vs = values.filter((v) => v.s.net === n && v.day === dn);
  const c = (k) => vs.filter((v) => v.final.verdict === k).length;
  console.log(`${pad(n, 8)} ${pad(dn, 6)} ${lpad(vs.length, 7)} ${lpad(pct(c('keep'), vs.length), 8)} ${lpad(pct(c('flag'), vs.length), 8)} ${lpad(pct(c('drop'), vs.length), 8)}`);
}
console.log(`\nper rule: share of the values the rule drops / flags / cannot judge (a value can be hit by several rules):`);
console.log(`${pad('rule', 11)} ${pad('network', 8)} ${pad('', 6)} ${lpad('drop', 8)} ${lpad('flag', 8)} ${lpad('no verdict', 11)}`);
for (const rule of MQC_RULES) for (const n of NETS) for (const dn of ['day', 'night']) {
  const vs = values.filter((v) => v.s.net === n && v.day === dn);
  const rs = vs.map((v) => v.final.results.find((r) => r.rule === rule));
  const c = (k) => rs.filter((r) => r && r.verdict === k).length;
  const nv = rs.filter((r) => r?.noVerdict).length;
  if (!c('drop') && !c('flag') && !nv) continue;
  console.log(`${pad(rule, 11)} ${pad(n, 8)} ${pad(dn, 6)} ${lpad(pct(c('drop'), vs.length), 8)} ${lpad(pct(c('flag'), vs.length), 8)} ${lpad(pct(nv, vs.length), 11)}`);
}
const ruleHit = (v, rule) => v.final.results.some((r) => r.rule === rule && r.verdict !== 'keep');
console.log(`\n(rules with no drop/flag/no-verdict at all are not listed; producer reasons: ${Object.entries(STN_REJECT_TEXT).map(([k, t]) => `${k} = ${t}`).join(', ')})`);

console.log(`\nthe ten stations that lose most (share of their values dropped; main rule = the first deciding rule):`);
const per = grp((v) => v.id);
const rows = [...per].map(([id, vs]) => {
  const dr = vs.filter((v) => v.final.verdict === 'drop');
  const by = {}; for (const v of dr) by[v.final.by] = (by[v.final.by] ?? 0) + 1;
  const main = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
  return { id, s: byId.get(id), n: vs.length, drop: dr.length, flag: vs.filter((v) => v.final.verdict === 'flag').length, main, ex: dr.find((v) => v.final.by === main?.[0])?.final.why };
}).sort((a, b) => b.drop / b.n - a.drop / a.n || b.drop - a.drop);
for (const r of rows.slice(0, 10)) console.log(`  ${pad(short(r.id), 15)} ${pad(r.s.name, 30)} ${lpad(r.s.elev, 5)} m  dropped ${lpad(pct(r.drop, r.n), 7)} of ${lpad(r.n, 3)}  ${r.main?.[0]} (${r.main?.[1]}): ${r.ex}`);

// examples: the given station ids (--ex=id,id,…), else per rule the first station of the loss list where it fires
const pick = (pred) => { for (const r of rows) { const vs = per.get(r.id); const v = vs.find(pred); if (v) return v; } return null; };
const exIds = typeof args.ex === 'string' ? args.ex.split(',') : [];
const ex = exIds.length
  ? exIds.map((x) => {
    // `id` or `id@rule` (the first value where that rule does not keep, after the middle of the archive so the history is full)
    const [id, rule] = x.split('@');
    const vs = (per.get(id) ?? []).filter((v) => !v.producer).sort((a, b) => a.ms - b.ms);
    const mid = docs[Math.floor(docs.length / 2)].writtenMs;
    const hit = (v) => v.final.results.some((r) => (rule ? r.rule === rule : true) && r.verdict !== 'keep');
    return [x, vs.find((v) => v.ms >= mid && hit(v)) ?? vs.find(hit) ?? vs[0]];
  })
  : [
    ['buried', pick((v) => !v.producer && v.final.results.some((r) => r.rule === 'buried' && r.verdict === 'drop'))],
    ['neighbours (drop)', pick((v) => !v.producer && v.final.by === 'neighbours' && v.final.verdict === 'drop')],
    ['radiation (flag)', pick((v) => !v.producer && v.final.verdict === 'flag' && v.final.by === 'radiation')],
  ];
for (const [name, v] of ex) {
  if (!v) { console.log(`\nexample ${name}: none in the archive`); continue; }
  console.log(`\nexample ${name}: ${short(v.id)} ${v.s.name} (${v.s.net}, ${v.s.elev} m${terrain[v.id]?.demZ != null ? `, GLO-30 ${terrain[v.id].demZ} m` : ''}) — ${v.final.results.filter((r) => r.verdict !== 'keep').map((r) => `${r.rule}: ${r.why}`).join(' | ') || 'keep'}`);
  const around = per.get(v.id).filter((x) => !x.producer && x.ms >= v.ms - 2 * HOUR && x.ms <= v.ms + 6 * HOUR).sort((a, b) => a.writtenMs - b.writtenMs);
  for (const x of around) console.log(`  slot ${x.slot}  value ${new Date(x.ms).toISOString().slice(5, 16)}Z  t ${lpad(x.t.toFixed(1), 6)} °C  neighbours ${x.final.nb?.ref != null ? lpad(x.final.nb.ref.toFixed(1), 6) + ` °C (n ${lpad(x.final.nb.n, 2)}, dz ${lpad(Math.round(x.final.nb.dzMedian), 5)} m)` : lpad('—', 6) + ' '.repeat(23)}  sun ${lpad(sunElevationDeg(x.s.lat, x.s.lon, x.ms).toFixed(0), 3)}°  ${pad(x.final.verdict, 4)} ${x.final.by ?? ''}`);
}

console.log(`\nusable stations per 500-m step in a night slot (${String(NIGHT_H).padStart(2, '0')} UTC) and a noon slot (${String(NOON_H).padStart(2, '0')} UTC), mean over the days; usable = keep + flag (keep alone in brackets):`);
const slotsAt = (h) => docs.filter((d) => hhUtc(d.writtenMs) === h && /^\d{10}$/.test(d.slot)).map((d) => d.slot);
const steps = Object.keys(b1.step).map(Number).sort((a, b) => a - b);
console.log(`${pad('elevation', 13)} ${lpad('stations', 8)} ${lpad(`night (${slotsAt(NIGHT_H).length} slots)`, 22)} ${lpad(`noon (${slotsAt(NOON_H).length} slots)`, 22)}`);
const usable = (h, k, strict) => { const sl = new Set(slotsAt(h)); const per = new Map([...sl].map((x) => [x, 0])); for (const v of values) if (sl.has(v.slot) && !v.producer && stepOf(v.s.elev) === k && (strict ? v.final.verdict === 'keep' : v.final.verdict !== 'drop')) per.set(v.slot, per.get(v.slot) + 1); return mean([...per.values()]); };
let tot = { s: 0, n: 0, nk: 0, d: 0, dk: 0 };
for (const k of steps) {
  const a = usable(NIGHT_H, k, false), ak = usable(NIGHT_H, k, true), b = usable(NOON_H, k, false), bk = usable(NOON_H, k, true);
  tot = { s: tot.s + b1.step[k].stations, n: tot.n + a, nk: tot.nk + ak, d: tot.d + b, dk: tot.dk + bk };
  console.log(`${pad(stepName(k), 13)} ${lpad(b1.step[k].stations, 8)} ${lpad(`${a.toFixed(1)} (${ak.toFixed(1)})`, 22)} ${lpad(`${b.toFixed(1)} (${bk.toFixed(1)})`, 22)}`);
}
console.log(`${pad('all', 13)} ${lpad(tot.s, 8)} ${lpad(`${tot.n.toFixed(1)} (${tot.nk.toFixed(1)})`, 22)} ${lpad(`${tot.d.toFixed(1)} (${tot.dk.toFixed(1)})`, 22)}`);

// the neighbour verdicts by sign and by the station's place above or below its neighbours (an inversion lifts a summit above a lapse-reduced valley)
console.log(`\nneighbour flags and drops by sign and position (dz = station − median neighbour elevation; the two inversion patterns of the first run = warmer and above / colder and below its neighbours by ≥ 300 m — impossible now inside the ±300-m band, so also counted at ≥ 150 m):`);
console.log(`${pad('', 6)} ${pad('verdict', 7)} ${lpad('values', 7)} ${lpad('stations', 8)} ${lpad('warmer', 8)} ${lpad('colder', 8)} ${lpad('≥300 m pattern', 15)} ${lpad('≥150 m pattern', 15)}`);
const inv = (v, m) => (v.final.nb.d > 0 && v.final.nb.dzMedian >= m) || (v.final.nb.d < 0 && v.final.nb.dzMedian <= -m);
for (const dn of ['day', 'night']) for (const k of ['flag', 'drop']) {
  const vs = values.filter((v) => v.day === dn && v.final.nb && v.final.results.some((r) => r.rule === 'neighbours' && r.verdict === k));
  const w = vs.filter((v) => v.final.nb.d > 0), c = vs.filter((v) => v.final.nb.d < 0);
  console.log(`${pad(dn, 6)} ${pad(k, 7)} ${lpad(vs.length, 7)} ${lpad(new Set(vs.map((v) => v.id)).size, 8)} ${lpad(pct(w.length, vs.length), 8)} ${lpad(pct(c.length, vs.length), 8)} ${lpad(pct(vs.filter((v) => inv(v, 300)).length, vs.length), 15)} ${lpad(pct(vs.filter((v) => inv(v, 150)).length, vs.length), 15)}`);
}
console.log(`\nstations with the most neighbour hits (day and night, |dz| < 150 m — candidates for a sensor or siting error):`);
const nbHits = [...per].map(([id, vs]) => {
  const h = vs.filter((v) => v.final.nb && v.final.results.some((r) => r.rule === 'neighbours' && r.verdict !== 'keep') && Math.abs(v.final.nb.dzMedian) < 150);
  const judged = vs.filter((v) => v.final.nb && v.final.nb.ref != null).length;
  return { id, s: byId.get(id), h, judged, day: h.filter((v) => v.day === 'day').length, night: h.filter((v) => v.day === 'night').length, md: h.length ? q(h.map((v) => v.final.nb.d), 0.5) : 0 };
}).filter((r) => r.h.length).sort((a, b) => b.h.length - a.h.length);
for (const r of nbHits.slice(0, 8)) console.log(`  ${pad(short(r.id), 15)} ${pad(r.s.name, 30)} ${lpad(r.s.elev, 5)} m  hits ${lpad(r.h.length, 3)} of ${lpad(r.judged, 3)} judged (day ${r.day}, night ${r.night}), median ${r.md > 0 ? '+' : ''}${r.md.toFixed(1)} K`);

// B2b point 4: the size of the radiation error against the nearest ventilated obs/v1 station (tawes, smn, dwd10) within 30 km and ±300 m
if (args['obs-stations'] && args.ref) {
  const REF_KM = 30, REF_DZ = 300;
  const obsSt = readJson(args['obs-stations']).stations;
  const ref = readJson(args.ref);
  const refs = obsSt.filter((r) => ref.stations[r.id]?.t?.some((x) => x != null));
  const pairOf = new Map();
  for (const s of byId.values()) {
    let best = null;
    for (const r of refs) { if (Math.abs(r.elev - s.elev) > REF_DZ) continue; const km = distanceKm(s.lat, s.lon, r.lat, r.lon); if (km <= REF_KM && (!best || km < best.km)) best = { r, km }; }
    if (best) pairOf.set(s.id, best);
  }
  const refAt = (rid, ms) => { const R = ref.stations[rid]; const i = Math.round((ms - ref.t0Ms) / ref.stepMs); return i >= 0 && i < ref.n && Math.abs(ref.t0Ms + i * ref.stepMs - ms) <= 5 * MIN ? R.t[i] : null; };
  const rows = []; // { net, id, grp, d }
  for (const v of values) {
    if (v.producer || v.final.verdict === 'drop') continue; // only values the other rules keep or flag
    const p = pairOf.get(v.id); if (!p) continue;
    const tr = refAt(p.r.id, v.ms); if (tr == null) continue;
    const d = v.t - (tr + (p.r.elev - v.s.elev) * MQC_LAPSE_K_PER_M);
    const radFlag = v.final.results.some((r) => r.rule === 'radiation' && r.verdict === 'flag');
    rows.push({ net: v.s.net, id: v.id, grp: v.day === 'night' ? 'night' : radFlag ? 'day, flag' : 'day, no flag', d });
  }
  console.log(`\nradiation — mountain minus the nearest ventilated obs/v1 station (tawes, smn, dwd10; ≤ ${REF_KM} km, ±${REF_DZ} m; both at the mountain station's elevation with 6,5 K/km; only values the other rules keep):`);
  console.log(`paired stations: ${NETS.map((n) => `${n} ${[...pairOf.keys()].filter((id) => byId.get(id).net === n).length}/${b1.net[n].stations}`).join(', ')} · ${new Set([...pairOf.values()].map((p) => p.r.id)).size} reference stations`);
  console.log(`${pad('network', 8)} ${pad('group', 13)} ${lpad('values', 7)} ${lpad('stations', 8)} ${lpad('median', 8)} ${lpad('p10', 7)} ${lpad('p90', 7)} ${lpad('IQR', 6)}`);
  for (const n of NETS) for (const g of ['day, flag', 'day, no flag', 'night']) {
    const ds = rows.filter((r) => r.net === n && r.grp === g).map((r) => r.d);
    if (!ds.length) { console.log(`${pad(n, 8)} ${pad(g, 13)} ${lpad(0, 7)}`); continue; }
    console.log(`${pad(n, 8)} ${pad(g, 13)} ${lpad(ds.length, 7)} ${lpad(new Set(rows.filter((r) => r.net === n && r.grp === g).map((r) => r.id)).size, 8)} ${lpad(q(ds, 0.5).toFixed(2), 8)} ${lpad(q(ds, 0.1).toFixed(2), 7)} ${lpad(q(ds, 0.9).toFixed(2), 7)} ${lpad((q(ds, 0.75) - q(ds, 0.25)).toFixed(2), 6)}`);
  }
  // per station: median(day, flag) − median(night) — the station's own siting offset cancels; then the median over the stations
  console.log(`per station, median(day with flag) − median(night), then across the stations (≥ 10 values in each group):`);
  for (const n of [...NETS, 'all']) {
    const ids = [...new Set(rows.filter((r) => n === 'all' || r.net === n).map((r) => r.id))];
    const ex = ids.map((id) => { const a = rows.filter((r) => r.id === id && r.grp === 'day, flag').map((r) => r.d), b = rows.filter((r) => r.id === id && r.grp === 'night').map((r) => r.d), c = rows.filter((r) => r.id === id && r.grp === 'day, no flag').map((r) => r.d); return a.length >= 10 && b.length >= 10 ? { f: q(a, 0.5) - q(b, 0.5), nf: c.length >= 10 ? q(c, 0.5) - q(b, 0.5) : null } : null; }).filter(Boolean);
    const f = ex.map((x) => x.f), nf = ex.map((x) => x.nf).filter((x) => x != null);
    console.log(`  ${pad(n, 6)} stations ${lpad(f.length, 4)}  flag − night: median ${f.length ? q(f, 0.5).toFixed(2) : '—'} K (p10 ${f.length ? q(f, 0.1).toFixed(2) : '—'}, p90 ${f.length ? q(f, 0.9).toFixed(2) : '—'})  ·  no flag − night: median ${nf.length ? q(nf, 0.5).toFixed(2) : '—'} K (${nf.length} stations)`);
  }
}

if (args.json && args.json !== true) writeFileSync(args.json, JSON.stringify({
  b1: { ...b1, never: b1.never.map((s) => s.id) }, constants: MQC_CONSTANTS, stations: rows.map((r) => ({ id: r.id, n: r.n, drop: r.drop, flag: r.flag, main: r.main })),
  values: values.filter((v) => !v.producer).map((v) => ({ id: v.id, slot: v.slot, w: v.writtenMs, ms: v.ms, t: v.t, day: v.day, verdict: v.final.verdict, by: v.final.by, nb: v.final.nb ? { ref: v.final.nb.ref, d: v.final.nb.d, n: v.final.nb.n, dz: v.final.nb.dzMedian } : null, r: v.final.results.filter((r) => r.verdict !== 'keep' || r.noVerdict).map((r) => [r.rule, r.verdict, r.why]) })),
}));
