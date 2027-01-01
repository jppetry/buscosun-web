#!/usr/bin/env node
/**
 * Airport weather (audit/flughafen-daten.md): reads what the data tree does not have yet, once for all visitors, and writes
 * `<root>/airport/v1/`:
 *   places.json   41 airports, their runways and observation stations (from scripts/airport/places.json), only when it changed
 *   weather.json  visibility, cloud base, cloud cover, pressure, weather code of the last 25 h (DWD, hourly, asked every 10 min);
 *                 METAR/TAF only with AIRPORT_METAR=1
 *   flights.json  wind measured by aircraft (last hour), landings and take-offs (last 3 h) from adsb.lol
 *   state.json    what the next run needs: wind readings and the time of the next allowed question to adsb.lol
 * One long run (pattern of scripts/road/road-traffic.mjs): RUN_MINUTES, publishing through `R2_PUBLISH_CMD <root> airport`, the
 * successor is dispatched at the end. A source that cannot be read keeps its last good values with their time.
 *
 *   node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/airport/airport-mirror.mjs <root> [--once]
 */
import { mkdirSync, writeFileSync, renameSync, readFileSync, existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DATA_BASE } from '../../src/sources/dataBase.ts';
import * as C from '../../src/airport/airportContract.ts';

const MIN = 60_000, HOUR = 3_600_000;
const POI = 'https://opendata.dwd.de/weather/weather_reports/poi/';
const ADSB = 'https://api.adsb.lol/v2/lat/';
const METAR = 'https://aviationweather.gov/api/data/metar';
/** Two circles [lat, lon, nautical miles] hold every airport with 30 km around it (checked by verify:airport). */
export const CIRCLES = Object.freeze([[52.4, 10.2, 230], [47.9, 11.1, 249]]);
const UA = 'airport-weather-mirror/1.0';
const KEEP_FLIGHTS = 3 * HOUR, KEEP_WIND = HOUR, MAX_FLIGHTS = 60;
const SRC_WX = 'Datenbasis: Deutscher Wetterdienst (CC BY 4.0), Werte der nächsten Messstation, Wolkenhöhe auf die Höhe des Flughafens bezogen';
const SRC_METAR = '; METAR/TAF über aviationweather.gov (NOAA/NWS)';
const SRC_FL = 'Flugzeugdaten: adsb.lol (ODbL 1.0), von buscosun ausgewertet; nicht vollständig';

const log = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function pool(items, n, f) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await f(items[i++]); })); }
export const loadPlaces = () => C.parseAirPlaces({ schema: 1, product: 'airport-places', places: JSON.parse(readFileSync(new URL('./places.json', import.meta.url), 'utf8')) });

/** The DWD files of all stations, with a memory of ETags: an unchanged file costs no body. */
export class Dwd {
  constructor(places, fetchFn = fetch) { this.places = places; this.fetch = fetchFn; this.tags = new Map(); this.got = new Map(); this.at = null; }
  async read(nowMs) {
    const ids = [...new Set(this.places.flatMap((p) => p.st.map((s) => s[0])))];
    let bad = 0;
    await pool(ids, 4, async (id) => {
      for (let i = 0; i < 2; i++) {
        try {
          const tag = this.tags.get(id);
          const r = await this.fetch(`${POI}${id}-BEOB.csv`, { headers: { 'user-agent': UA, ...(tag ? { 'if-none-match': tag } : {}) }, signal: AbortSignal.timeout(20_000) });
          if (r.status === 304) return;
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          this.got.set(id, C.parsePoi(await r.text()));
          const e = r.headers.get('etag'); if (e) this.tags.set(id, e);
          return;
        } catch { if (!i) await sleep(500); }
      }
      bad++;
    });
    // A few stations without an answer are normal; with more the reading does not count as new.
    if (bad <= ids.length * 0.2) this.at = nowMs;
    return bad;
  }
  /** Newest hour any station reports. */
  newest(nowMs) { let t = -Infinity; for (const m of this.got.values()) for (const h of m.keys()) if (h > t && h <= nowMs) t = h; return Number.isFinite(t) ? t : null; }
}

/** METAR and TAF of all airports in one question. */
export async function readMetar(places, nowMs, fetchFn = fetch) {
  const ids = places.map((p) => p.icao).join(',');
  const r = await fetchFn(`${METAR}?ids=${ids}&format=json&taf=true`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const out = {};
  for (const x of await r.json()) {
    const p = places.find((q) => q.icao === x.icaoId), m = p && typeof x.rawOb === 'string' ? C.parseMetar(x.rawOb, nowMs) : null;
    if (m && nowMs - m.at <= C.AIR_METAR_DEAD_MS) out[p.iata] = { ...m, ...(typeof x.rawTaf === 'string' && x.rawTaf ? { taf: x.rawTaf } : {}) };
  }
  if (!Object.keys(out).length) throw new Error('no METAR');
  return out;
}

export function weatherDoc(places, dwd, metar, nowMs) {
  const t0 = dwd.newest(nowMs), a = {};
  if (t0 === null) return null;
  for (const p of places) {
    const m = metar?.a[p.iata];
    a[p.iata] = { ...C.weatherOf(p, dwd.got, t0, nowMs), ...(m && nowMs - m.at <= C.AIR_METAR_DEAD_MS ? { m } : {}) };
  }
  return { schema: 1, product: 'airport-weather', at: nowMs, t0, src: { dwd: dwd.at, metar: metar?.at ?? null }, source: SRC_WX + (metar?.at ? SRC_METAR : ''), a };
}

/** Landings, take-offs and wind readings out of the aircraft positions. */
export class Flights {
  constructor(places, old = null, state = null, nowMs = Date.now()) {
    this.frames = places.map(C.frameOf); this.num = new Map(); this.open = new Map(); this.src = old?.src ?? null;
    this.a = Object.fromEntries(places.map((p) => [p.iata, { s: (state?.s?.[p.iata] ?? []).filter((x) => nowMs - x[0] <= KEEP_WIND), fl: (old?.a?.[p.iata]?.fl ?? []).filter((f) => nowMs - f.at <= KEEP_FLIGHTS) }]));
    // Numbers of this run start above the carried ones, so that two aircraft never share one.
    this.next = 1 + Math.max(0, ...Object.values(this.a).flatMap((x) => x.s.map((s) => s[4])));
  }
  no(hex) { let n = this.num.get(hex); if (!n) this.num.set(hex, n = this.next++); return n; }
  /** `ac` of one reading at `nowMs`; `qnhOf(iata)` sea-level pressure or null. */
  add(ac, nowMs, qnhOf) {
    const seen = new Set();
    for (const x of ac) {
      if (!x.hex || seen.has(x.hex) || typeof x.alt_baro !== 'number' || typeof x.lat !== 'number' || typeof x.lon !== 'number' || (x.seen_pos ?? 0) > 60) continue;
      seen.add(x.hex);
      let best = null;
      for (const f of this.frames) {
        const d = Math.hypot((x.lon - f.place.lo) * f.kx, (x.lat - f.place.la) * 111_320);
        if (d > 60_000) continue;
        const h = C.heightAbove(x.alt_baro, qnhOf(f.place.iata) ?? 1013.25, f.place.el);
        if (h < -120 || h > 3000) continue;
        const wind = typeof x.ws === 'number' && typeof x.wd === 'number' && x.ws < 120 && Math.abs(x.roll ?? 0) < 8;
        if (wind && h > 40) this.a[f.place.iata].s.push([nowMs, Math.round(h), Math.round(x.wd), Math.round(x.ws), this.no(x.hex), d <= 28_000 ? 1 : 0]);
        const u = d <= 30_000 ? C.runwayUse(f, x, Math.max(0, h)) : null;
        if (u && (!best || u.c < best.u.c)) best = { f, u, h: Math.max(0, Math.round(h)), wind };
      }
      if (!best) continue;
      // One aircraft counts at one airport only: the one whose runway axis it is closest to.
      const iata = best.f.place.iata, list = this.a[iata].fl, pub = C.publicFlight(x), at = nowMs - Math.round((x.seen_pos ?? 0) * 1000);
      const pt = [at, +x.lon.toFixed(4), +x.lat.toFixed(4), best.h, best.wind ? Math.round(x.wd) : null, best.wind ? Math.round(x.ws) : null];
      const key = `${x.hex}|${iata}|${best.u.k}`;
      let fl = this.open.get(key);
      // After a change of run the same airliner is found again by its callsign.
      if (!fl && pub.f) fl = list.find((q) => q.f === pub.f && q.k === best.u.k && at - q.at < 20 * MIN);
      if (fl && at - fl.at < 20 * MIN) { if (at > fl.at) { fl.at = at; fl.r = best.u.r; fl.p.push(pt); if (fl.p.length > 30) fl.p.shift(); } }
      else { fl = { ...pub, k: best.u.k, r: best.u.r, at, p: [pt] }; list.push(fl); }
      this.open.set(key, fl);
    }
    for (const x of Object.values(this.a)) { x.s = x.s.filter((s) => nowMs - s[0] <= KEEP_WIND); x.fl = x.fl.filter((f) => nowMs - f.at <= KEEP_FLIGHTS).sort((p, q) => q.at - p.at).slice(0, MAX_FLIGHTS); }
    for (const [k, f] of this.open) if (nowMs - f.at > 30 * MIN) this.open.delete(k);
    this.src = nowMs;
    return seen.size;
  }
  doc(nowMs, every, killed) {
    const a = {};
    if (!killed) for (const [iata, x] of Object.entries(this.a)) {
      const l = C.windLayers(x.s.filter((s) => nowMs - s[0] <= KEEP_WIND));
      a[iata] = { w: l.w, ...(l.wide ? { wide: 1 } : {}), fl: x.fl.filter((f) => nowMs - f.at <= KEEP_FLIGHTS) };
    }
    return { schema: 1, product: 'airport-flights', at: nowMs, src: this.src, every: Math.round(every * 10) / 10, killed, source: SRC_FL, a };
  }
  state(next) { return { schema: 1, product: 'airport-state', next, s: Object.fromEntries(Object.entries(this.a).map(([k, x]) => [k, x.s])) }; }
}

/** One reading of both circles. Over the quota the service says how long to wait. */
export async function readAircraft(fetchFn = fetch, key = process.env.ADSB_LOL_KEY) {
  const ac = [];
  for (const [la, lo, nm] of CIRCLES) {
    const r = await fetchFn(`${ADSB}${la}/lon/${lo}/dist/${nm}`, { headers: { accept: 'application/json', 'user-agent': UA, ...(key ? { 'x-api-key': key } : {}) }, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { waitMs: r.status === 429 ? Math.max(15 * MIN, 1000 * (Number(r.headers.get('retry-after')) || 0)) : 0 });
    const j = await r.json();
    if (!Array.isArray(j.ac)) throw new Error('answer without aircraft list');
    ac.push(...j.ac);
    await sleep(1_000);
  }
  // Not one aircraft over Central Europe: the service is broken, not the sky empty.
  if (!ac.length) throw new Error('no aircraft');
  return ac;
}

const berlinHour = (ms) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(ms));
export const everyMin = (nowMs, quota) => { const e = C.adsbEvery(quota, CIRCLES.length), h = berlinHour(nowMs); return h >= 23 || h < 5 ? e.night : e.day; };

function write(root, name, doc) {
  const p = join(root, C.AIR_DIR, name);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(`${p}.part`, JSON.stringify(doc));
  renameSync(`${p}.part`, p);
}
const readLocal = (root, name) => { try { return JSON.parse(readFileSync(join(root, C.AIR_DIR, name), 'utf8')); } catch { return null; } };

function publish(root, what) {
  const cmd = process.env.R2_PUBLISH_CMD;
  if (process.env.PUBLISH_TARGET !== 'r2' || !cmd) return Promise.resolve(true);
  return new Promise((resolve) => execFile(process.execPath, [cmd, root, 'airport'], { env: { ...process.env, R2_PUBLISH_MESSAGE: what }, timeout: 4 * MIN }, (e, out, err) => {
    if (e) log(`publish failed: ${String(err || e.message).trim().split('\n').pop()}`);
    resolve(!e);
  }));
}

async function successor() {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, WORKFLOW_FILE: wf } = process.env;
  if (!token || !repo || !wf) return;
  const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${wf}/dispatches`, { method: 'POST', headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json' }, body: JSON.stringify({ ref: process.env.BRANCH || 'main' }) });
  log(`successor: HTTP ${r.status}`);
}

async function main() {
  const root = process.argv[2], once = process.argv.includes('--once');
  if (!root) { console.error('usage: airport-mirror.mjs <root> [--once]'); process.exit(2); }
  const until = Date.now() + Number(process.env.RUN_MINUTES || 345) * MIN, quota = Number(process.env.ADSB_QUOTA) || 500;
  const flightsOff = process.env.AIRPORT_FLIGHTS_KILL === '1', metarOn = process.env.AIRPORT_METAR === '1';
  const places = loadPlaces();
  if (!places) throw new Error('places.json does not pass the client check');

  // The publisher deletes what is missing in the tree: start from the published files.
  const live = async (n) => { try { const r = await fetch(`${DATA_BASE}/${C.AIR_DIR}/${n}`, { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch { return null; } };
  const old = {};
  for (const n of [C.AIR_WEATHER, C.AIR_FLIGHTS, C.AIR_STATE]) { old[n] = readLocal(root, n); if (!old[n] && (old[n] = await live(n))) write(root, n, old[n]); }
  write(root, C.AIR_PLACES, { schema: 1, product: 'airport-places', source: 'Bahnen: OurAirports (gemeinfrei)', places });

  const dwd = new Dwd(places), F = new Flights(places, C.parseAirFlights(old[C.AIR_FLIGHTS]), old[C.AIR_STATE]);
  const next = { dwd: 0, metar: 0, ac: old[C.AIR_STATE]?.next ?? 0 };
  let metar = null, wx = C.parseAirWeather(old[C.AIR_WEATHER]), first = true, fails = 0, killedWritten = false;
  const qnhOf = (iata) => {
    const p = places.find((q) => q.iata === iata), own = wx && C.airNow(wx, p, 'p', Date.now());
    if (own) return own.v;
    // Without a station of its own: the nearest airport that has one (30 km per hPa at most matter little for a height layer).
    let b = null;
    if (wx) for (const q of places) { const v = C.airNow(wx, q, 'p', Date.now()), d = Math.hypot((q.lo - p.lo) * 0.67, q.la - p.la); if (v && (!b || d < b.d)) b = { d, v: v.v }; }
    return b?.v ?? null;
  };

  for (;;) {
    const now = Date.now(), did = [];
    if (now >= next.dwd || (metarOn && now >= next.metar)) {
      if (now >= next.dwd) { next.dwd = now + 10 * MIN; const bad = await dwd.read(now); did.push(`DWD${bad ? ` (${bad} stations failed)` : ''}`); }
      if (metarOn && now >= next.metar) { next.metar = now + 10 * MIN; try { metar = { at: now, a: await readMetar(places, now) }; did.push(`METAR ${Object.keys(metar.a).length}`); } catch (e) { log(`METAR: ${e.message}`); } }
      const doc = weatherDoc(places, dwd, metar, now);
      if (doc) { if (!C.parseAirWeather(doc)) throw new Error('weather does not pass the client check'); write(root, C.AIR_WEATHER, doc); wx = doc; }
    }
    if (flightsOff) { if (!killedWritten) { write(root, C.AIR_FLIGHTS, F.doc(now, 0, true)); write(root, C.AIR_STATE, { schema: 1, product: 'airport-state', next: 0, s: {} }); killedWritten = true; did.push('aircraft switched off'); } }
    else if (now >= next.ac) {
      const every = everyMin(now, quota);
      next.ac = now + every * MIN;
      try { const n = F.add(await readAircraft(), now, qnhOf); did.push(`${n} aircraft, ${Object.values(F.a).reduce((s, x) => s + x.fl.length, 0)} flights`); }
      catch (e) { if (e.waitMs) next.ac = now + e.waitMs; log(`aircraft: ${e.message}`); }
      const doc = F.doc(Date.now(), every, false);
      if (!C.parseAirFlights(doc)) throw new Error('flights do not pass the client check');
      write(root, C.AIR_FLIGHTS, doc); write(root, C.AIR_STATE, F.state(next.ac)); did.push('state');
    }
    if (did.length) log(did.join(' · '));
    const whole = [C.AIR_PLACES, C.AIR_WEATHER, C.AIR_FLIGHTS, C.AIR_STATE].every((n) => existsSync(join(root, C.AIR_DIR, n)));
    if (whole && (did.length || first)) { const ok = await publish(root, did.join(' ')); fails = ok ? 0 : fails + 1; if (ok) first = false; }
    if (fails >= 20) throw new Error('20 failed publishes in a row');
    if (once) { if (fails) throw new Error('not published'); if (!whole) throw new Error('not all files could be written'); return; }
    if (Date.now() >= until) break;
    await sleep(Math.max(1_000, 30_000 - (Date.now() - now)));
  }
  await successor();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
