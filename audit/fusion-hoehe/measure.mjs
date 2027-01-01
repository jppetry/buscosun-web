// fusion-hoehe: measurement after freeze-h.json (hash checked). Read-only on the archive.
//   node --experimental-strip-types --disable-warning=ExperimentalWarning --import ./scripts/lib/register-ts.mjs --import ./audit/fusion-hoehe/tap-register.mjs audit/fusion-hoehe/measure.mjs truth|run <part> <parts> <tmpDir>
import { createHash } from 'node:crypto'; import { readFileSync, writeFileSync, readdirSync } from 'node:fs'; import { join } from 'node:path';
const here = new URL('.', import.meta.url), txt = readFileSync(new URL('freeze-h.json', here), 'utf8').replace(/\r\n/g, '\n');
if (createHash('sha256').update(txt).digest('hex') !== readFileSync(new URL('freeze-h.sha256', here), 'utf8').split(/\s+/)[0]) throw new Error('freeze-h.json changed');
const F = JSON.parse(txt), [mode, part, parts, tmp] = process.argv.slice(2), ARCH = F.data.archive, H = 3_600_000;
const A = await import('../../scripts/fusionfit/lib/archiveAdapter.mjs'), RP = await import('../../scripts/pruefstand/lib/replay.mjs');
const feat = RP.features().byPoint;
const all = readdirSync(ARCH).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort().flatMap((d) => { const f = readdirSync(join(ARCH, d)).filter((x) => /^\d{4}\.json\.gz$/.test(x)).sort(); return f.length ? [{ day: d, path: join(ARCH, d, f.at(-1)) }] : []; });
const within = (d, [a, b]) => d >= a && d <= b;
if (mode === 'truth') {
  const out = {};
  for (const [i, s] of all.entries()) if (i % +parts === +part) for (const [id, r] of A.archiveTruth(A.readArchiveSlot(s.path), (x) => feat[x]?.country ?? null)) for (const q of r.rows) if (q.t != null) (out[id] ??= {})[q.ms] = [q.t, q.td];
  writeFileSync(join(tmp, `truth-${part}.json`), JSON.stringify(out)); process.exit(0);
}
const truth = {}; for (let i = 0; i < +parts; i++) for (const [id, m] of Object.entries(JSON.parse(readFileSync(join(tmp, `truth-${i}.json`))))) Object.assign(truth[id] ??= {}, m);
const { loadRegister, withTablePaths } = await import('../../scripts/pruefstand/lib/register.mjs');
const reg = withTablePaths(loadRegister('fusion-16')), tables = RP.loadTables(reg), eng = await RP.loadEngine('C:/dev/buscosun-web');
const { Z_INDEX } = await import('../../src/point/fusionFit/features.ts'); globalThis.__hIdx = Z_INDEX;
const slots = [...all.filter((s) => within(s.day, F.data.choose)).filter((_, i) => i % F.data.chooseEveryNthSlot === 0).map((s) => ({ ...s, period: 'choose' })), ...all.filter((s) => within(s.day, F.data.judge)).map((s) => ({ ...s, period: 'judge' }))].filter((_, i) => i % +parts === +part);
const acc = {}; // period|tier|band|station|day → [n, now, fade, flat, off, tdN, tdNow, tdClipFade, tdShiftFade, tdClipFlat, tdShiftFlat, bias now, fade, flat, off]
const ramp = (dh) => Math.min(1, Math.max(0, (dh - 100) / 400));
for (const s of slots) {
  const slot = A.readArchiveSlot(s.path), floor = Math.floor(slot.slotAtMs / H) * H;
  for (const id of Object.keys(feat)) {
    const row = feat[id], tr = truth[id]; if (!tr) continue;
    const cube = {}; let hi = false;
    for (const t of ['t1', 't2', 't3']) { const ser = A.archiveSeries(slot, t, id); if (ser) { cube[t] = ser; if (row.elevM - (ser.steps[0]?.values.hModEff ?? ser.hModEffM) > 100) hi = true; } }
    if (!hi) continue;
    globalThis.__hTap = [];
    eng.fuseCubePoint(A.inputFromArchive(slot, { ...row, id }, { cube, clima: eng.clima, learned: tables.learned, learnedClima: A.losoClimaProduct(tables.loso ?? tables.learned, { ...row, id }), nowMs: slot.slotAtMs, window: { fromMs: floor, toMs: floor + 336 * H, stepH: 1 } }), { ...reg.options });
    for (const x of globalThis.__hTap) {
      const y = tr[x.ms]; if (!y || x.L == null || x.leadH <= 0) continue;
      const r = ramp(x.dh), v = { now: x.L, fade: (1 - r) * x.L + r * x.rule, flat: (1 - r) * x.L + r * (x.L0 ?? x.rule), off: x.rule };
      const k = `${s.period}|${x.tier}|${x.dh > 600 ? '>600' : x.dh > 300 ? '300-600' : '100-300'}|${id}|${s.day}`, a = acc[k] ??= new Array(15).fill(0);
      a[0]++; ['now', 'fade', 'flat', 'off'].forEach((q, i) => { a[1 + i] += Math.abs(v[q] - y[0]); a[11 + i] += v[q] - y[0]; });
      if (y[1] != null && x.td != null) { a[5]++; a[6] += Math.abs(Math.min(x.td, x.L) - y[1]); ['fade', 'flat'].forEach((q, i) => { a[7 + 2 * i] += Math.abs(Math.min(x.td, v[q]) - y[1]); a[8 + 2 * i] += Math.abs(Math.min(x.td + v[q] - x.L, v[q]) - y[1]); }); }
    }
  }
  process.stderr.write(`${s.day} `);
}
writeFileSync(join(tmp, `acc-${part}.json`), JSON.stringify(acc));
