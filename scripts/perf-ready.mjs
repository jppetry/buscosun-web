/**
 * perf-ready.mjs — when is each feature map READY for the visitor? (Goal of Jan, 26.12.2026: 2 s on every device.)
 *
 *   node scripts/perf-ready.mjs [--base=https://buscosun.com] [--n=1] [--profiles=desktop,mobile4g] [--features=a,b]
 *        [--warm] [--dump=<n requests>] [--shots=<dir> [--film=2000,3000,6000]] [--out=<file.json>] [--soft] [--jsprofile]
 *        [--dist=<build> --cert=<pem> --key=<pem> [--doc-ms=330 --file-ms=60]]
 *
 * Per load, in ms from navigation start:
 *   cover   the full-page loading ring (`AppLoader`) is gone — from here on the visitor sees the page
 *   draw    first WebGL draw
 *   data    first data picture: the "[buscosun] Ladezeit" line of the weather map where there is one, else `buscosun:ready:data`
 *   map     the base map is drawn (mark `buscosun:ready:map`, builds since 26.12.2026)
 *   ready   max(cover, data, map)
 *   block   sum of the main-thread gaps over 50 ms up to `ready`
 * A fresh browser context per run (cold cache); `--warm` opens the same page a second time in the same context.
 * `--dist=<build>` measures a local build as if it were live: its server answers for buscosun.com (`--host-resolver-rules`, own
 * certificate `--cert/--key`), so the data hosts allow the origin and HTTP/2 is used; rewrites and edge functions come from the live site.
 * Chromium runs with the real GPU (`--headless=new`); `--soft` = SwiftShader.
 */
import { spawn } from 'node:child_process';
import { X509Certificate, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, findHeadlessChrome, NET_PROFILES } from './lib/cdpBrowser.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] ?? '1'] : [a, '1']; }));
const BASE = (args.base ?? 'https://buscosun.com').replace(/\/$/, '');
const N = Number(args.n ?? 1);
export const FEATURES = {
  wind: '/wetterkarte/wind/muenchen',
  temperatur: '/wetterkarte/temperatur/muenchen',
  niederschlag: '/wetterkarte/niederschlag/muenchen',
  regenradar: '/regenradar/muenchen',
  warnungen: '/warnungen',
  brand: '/waldbrand',
  autobahn: '/autobahnwetter/a8',
  see: '/seewetter/borkum',
  gletscher: '/gletscher',
  globus: '/globus',
  atmosphaere: '/atmosphaere',
  touren: '/tourenplanung',
  archiv: '/wetterarchiv',
};
const FEATS = (args.features ?? Object.keys(FEATURES).join(',')).split(',');
const PROF = {
  desktop: { width: 1440, height: 900, mobile: false, net: null, cpu: 1 },
  mobile4g: { width: 402, height: 874, mobile: true, net: NET_PROFILES.fast4g, cpu: 4 },
};
const PROFILES = (args.profiles ?? 'desktop,mobile4g').split(',');
const MAX_MS = Number(args.max ?? 20_000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const med = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

const INSTRUMENT = `(() => {
  const P = window.__ready = { cover: null, seen: false, draw: null, data: null, line: null, gaps: [], errors: [] };
  const info = console.info; console.info = function (...a) { const s = String(a[0] ?? ''); if (s.startsWith('[buscosun] Ladezeit')) { P.line = s; P.data = performance.now(); } return info.apply(this, a); };
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) { if (!C) continue; const p = C.prototype;
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const f = p[k]; if (!f) continue; p[k] = function (...a) { if (P.draw == null) P.draw = performance.now(); return f.apply(this, a); }; } }
  let last = 0;
  const tick = (t) => {
    if (last && t - last > 50 && P.gaps.length < 400) P.gaps.push([Math.round(last), Math.round(t - last)]); last = t;
    let on = false;
    for (const e of document.querySelectorAll('[role=status]')) { if (e.innerHTML.includes('app-spin') && e.getAttribute('aria-hidden') !== 'true') { const b = e.getBoundingClientRect(); if (b.width > 300 && b.height > 300) on = true; } }
    const root = document.getElementById('root');
    if (on) { P.seen = true; P.cover = null; } else if (P.cover == null && root && root.childElementCount) P.cover = performance.now();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  addEventListener('error', (e) => P.errors.push(String(e.message).slice(0, 160)));
  addEventListener('unhandledrejection', (e) => P.errors.push('rejection: ' + String(e.reason && (e.reason.message || e.reason)).slice(0, 160)));
})();`;
const STATE = `(() => { const P = window.__ready, m = performance.getEntriesByName('buscosun:ready:data')[0]; const nav = performance.getEntriesByType('navigation')[0];
  return { ...P, data: P.data ?? (m ? m.startTime : null), ttfb: nav?.responseStart ?? null, marks: performance.getEntriesByType('mark').filter((x) => x.name.startsWith('buscosun:')).map((x) => [x.name, Math.round(x.startTime)]) }; })()`;

function fullChromium() {
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  if (!existsSync(root)) return null;
  for (const d of readdirSync(root).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) for (const s of ['chrome-win64', 'chrome-win']) { const p = join(root, d, s, 'chrome.exe'); if (existsSync(p)) return p; }
  return null;
}
let mapped = [];
if (args.dist) {
  const der = new X509Certificate(readFileSync(args.cert)).publicKey.export({ type: 'spki', format: 'der' });
  const child = spawn(process.execPath, [join('scripts', 'lib', 'shellServer.mjs'), args.dist, `--cert=${args.cert}`, `--key=${args.key}`, '--upstream=https://buscosun.com', `--doc-ms=${args['doc-ms'] ?? 330}`, `--file-ms=${args['file-ms'] ?? 60}`], { stdio: ['ignore', 'pipe', 'inherit'] });
  process.on('exit', () => child.kill());
  const url = await new Promise((ok) => { let b = ''; child.stdout.on('data', (d) => { b += d; const m = /READY (\S+)/.exec(b); if (m) ok(m[1]); }); });
  mapped = [`--host-resolver-rules=MAP buscosun.com:443 127.0.0.1:${new URL(url).port}`, `--ignore-certificate-errors-spki-list=${createHash('sha256').update(der).digest('base64')}`];
}
const full = args.soft ? null : fullChromium();
const browser = await openBrowser(full ?? findHeadlessChrome(), full
  ? { gpu: true, timeoutMs: 60_000, extraArgs: ['--headless=new', '--ignore-gpu-blocklist', ...mapped] }
  : { timeoutMs: 60_000, extraArgs: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...mapped] });

/** Self and total time per function up to the end of the load, and the long main-thread tasks by their top entries. */
function printProfile(p) {
  const by = new Map(p.nodes.map((n) => [n.id, n])), parent = new Map(); for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const name = (n) => `${n.callFrame.functionName || '(anon)'} ${(n.callFrame.url.split('/').pop() || '').replace(/-[\w-]{8}\.js$/, '')}:${n.callFrame.lineNumber + 1}:${n.callFrame.columnNumber}`;
  const self = new Map(), total = new Map();
  p.samples.forEach((id, i) => {
    const dt = (p.timeDeltas[i + 1] ?? 0) / 1000; const k = name(by.get(id)); self.set(k, (self.get(k) ?? 0) + dt);
    const seen = new Set(); for (let n = id; n != null; n = parent.get(n)) { const q = name(by.get(n)); if (!seen.has(q)) { seen.add(q); total.set(q, (total.get(q) ?? 0) + dt); } }
  });
  const top = (m, n) => [...m].filter(([k]) => !/^\((idle|root)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `   ${Math.round(v)} ${k}`).join('\n');
  console.log(` self\n${top(self, 28)}\n total\n${top(total, 45)}`);
}

/**
 * Map tiles, geojson and the globe's fields load in workers — targets of their own, which the page's network brake and request list
 * do not cover. Attach to each worker before it runs, give it the same brake and collect its requests.
 */
async function watchWorkers(ctx, prof) {
  const reqs = new Map(), sessions = new Set();
  browser.on((msg) => {
    const p = msg.params;
    if (msg.method === 'Target.attachedToTarget' && msg.sessionId === ctx.sessionId) {
      const sid = p.sessionId; sessions.add(sid);
      const s = (m, x = {}) => browser.send(m, x, sid).catch(() => {});
      void s('Network.enable'); if (prof.net) void s('Network.emulateNetworkConditions', prof.net);
      void s('Runtime.runIfWaitingForDebugger');
      return;
    }
    if (!sessions.has(msg.sessionId)) return;
    const k = `${msg.sessionId}|${p.requestId}`, r = reqs.get(k);
    if (msg.method === 'Network.requestWillBeSent') reqs.set(k, { url: p.request.url, t0: p.timestamp });
    else if (r && msg.method === 'Network.responseReceived') r.status = p.response.status;
    else if (r && msg.method === 'Network.loadingFinished') { r.bytes = p.encodedDataLength; r.t1 = p.timestamp; }
    else if (r && msg.method === 'Network.loadingFailed') { r.failed = p.errorText; r.t1 = p.timestamp; }
  });
  await ctx.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  return { requests: () => [...reqs.values()].map((r) => ({ ...r, worker: true })), reset: () => reqs.clear() };
}

async function one(ctx, url, name, workers) {
  ctx.resetRequests(); workers.reset();
  if (args.jsprofile) { await ctx.send('Profiler.enable', {}); await ctx.send('Profiler.setSamplingInterval', { interval: 400 }); await ctx.send('Profiler.start', {}); }
  await ctx.send('Page.navigate', { url });
  const t0 = Date.now();
  let s = null, okSince = 0;
  while (Date.now() - t0 < MAX_MS) {
    await sleep(250);
    s = await ctx.evaluate(STATE).catch(() => null);
    if (!s || s.cover == null || s.draw == null && !/archiv/.test(url)) { okSince = 0; continue; }
    okSince ||= Date.now();
    if (Date.now() - okSince > (s.data != null && s.marks?.some(([k]) => k === 'buscosun:ready:map') ? 600 : 5000)) break;   // data and base map may still come
  }
  if (args.shots) { mkdirSync(args.shots, { recursive: true }); const { data } = await ctx.send('Page.captureScreenshot', { format: 'jpeg', quality: 60 }); writeFileSync(join(args.shots, `${name}.jpg`), Buffer.from(data, 'base64')); }
  for (const ms of args.shots && args.film ? String(args.film).split(',').map(Number) : []) {   // more pictures at fixed times after the start
    await sleep(Math.max(0, ms - (Date.now() - t0)));
    const { data } = await ctx.send('Page.captureScreenshot', { format: 'jpeg', quality: 60 }); writeFileSync(join(args.shots, `${name}-${ms}.jpg`), Buffer.from(data, 'base64'));
  }
  if (args.jsprofile) printProfile((await ctx.send('Profiler.stop', {})).profile);
  const r = (x) => (x == null ? null : Math.round(x));
  const base = s?.marks?.find(([k]) => k === 'buscosun:ready:map')?.[1] ?? null;   // base map drawn (builds since 26.12.2026)
  const ready = s?.cover == null ? null : Math.max(s.cover, s.data ?? 0, base ?? 0);
  const reqs = [...ctx.requests(), ...workers.requests()].filter((q) => !/^(data|blob):/.test(q.url));
  const d0 = reqs[0]?.t0 ?? 0;
  const until = reqs.filter((q) => (q.t0 - d0) * 1000 < (ready ?? 1e9));
  return {
    ttfb: r(s?.ttfb), cover: r(s?.cover), coverSeen: s?.seen, draw: r(s?.draw), data: r(s?.data), map: base, ready: r(ready),
    block: s ? s.gaps.filter(([t]) => t < (ready ?? 1e9)).reduce((a, [, d]) => a + d - 50, 0) : null,
    n: until.length, kb: Math.round(until.reduce((a, q) => a + (q.bytes ?? 0), 0) / 1024),
    line: s?.line, marks: s?.marks, errors: s?.errors, gaps: s?.gaps?.filter(([, d]) => d > 150),
    reqs: args.dump ? reqs.sort((a, b) => a.t0 - b.t0).slice(0, Number(args.dump)).map((q) => `${q.worker ? 'w ' : '  '}${Math.round((q.t0 - d0) * 1000)}…${q.t1 != null ? Math.round((q.t1 - d0) * 1000) : '—'} ${Math.round((q.bytes ?? 0) / 1024)}k ${q.failed ? 'FAIL ' : q.status >= 400 ? q.status + ' ' : ''}${q.url.replace(BASE, '').slice(0, 130)}`) : undefined,
  };
}

const results = [];
try {
  const warmup = await browser.newContext({}); await warmup.send('Page.navigate', { url: BASE + '/impressum' }); await sleep(1500);
  if (full) console.log('GPU:', await warmup.evaluate(`(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : String(!!g); })()`).catch((e) => e.message));
  await warmup.close();
  for (const pn of PROFILES) for (const f of FEATS) {
    const rs = [];
    for (let i = 0; i < N; i++) {
      const ctx = await browser.newContext(PROF[pn]);
      const workers = await watchWorkers(ctx, PROF[pn]);
      await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: INSTRUMENT });
      try {
        const cold = await one(ctx, BASE + FEATURES[f], `${pn}-${f}-${i}`, workers);
        rs.push(cold); results.push({ pn, f, i, phase: 'cold', ...cold });
        if (args.warm) { await ctx.send('Page.navigate', { url: 'about:blank' }); await sleep(400); const w = await one(ctx, BASE + FEATURES[f], `${pn}-${f}-${i}-warm`, workers); results.push({ pn, f, i, phase: 'warm', ...w }); console.log(`${pn} ${f} warm ready=${w.ready} cover=${w.cover} data=${w.data}`); }
      } catch (e) { console.log(`${pn} ${f} ERROR ${e.message}`); }
      await ctx.close();
    }
    const m = (k) => med(rs.map((r) => r[k]));
    console.log(`${(m('ready') ?? 1e9) <= 2000 ? 'OK ' : '-- '} ${pn.padEnd(8)} ${f.padEnd(12)} ready=${m('ready')} cover=${m('cover')} draw=${m('draw')} data=${m('data')} ttfb=${m('ttfb')} map=${m('map')} block=${m('block')} n=${m('n')} kb=${m('kb')}${rs[0]?.line ? '  ' + rs[0].line.slice(11) : ''}${rs[0]?.errors?.length ? '  ERR ' + rs[0].errors[0] : ''}`);
  }
} finally {
  if (args.out) writeFileSync(args.out, JSON.stringify({ at: new Date().toISOString(), base: BASE, results }, null, 1));
  await browser.close().catch(() => {});
}
process.exit(0);
