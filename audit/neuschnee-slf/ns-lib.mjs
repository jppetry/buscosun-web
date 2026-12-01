/**
 * NS — shared helpers of the new-snow measurement against the SLF sites (audit/neuschnee-slf.md). Read only everywhere; nothing here writes
 * outside C:\dev\buscosun-glacier-cache\slf\ and audit/neuschnee-slf/.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const CACHE = process.env.NS_CACHE || 'C:/dev/buscosun-glacier-cache/slf';
export const HINDCAST_ROOT = process.env.HINDCAST_ROOT || 'C:/dev/buscosun-hindcast';
export const H = 3_600_000, DAY = 86_400_000;
export const SLF_ATTRIBUTION = Object.freeze({
  source: 'WSL-Institut für Schnee- und Lawinenforschung SLF',
  link: 'https://www.slf.ch',
  terms: 'https://www.slf.ch/en/services-and-products/slf-data-service',
  licence: 'CC BY 4.0',
  what: 'SLF data service: manual measurement sites (study plots), IMIS measurements, SNOWPACK values at IMIS',
});
export const sha256 = (b) => createHash('sha256').update(b).digest('hex');
export const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)=(.*)$/.exec(a); return m ? [m[1], m[2]] : [a.replace(/^--/, ''), '1']; }));
export const q = (arr, p) => { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y); const i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo); };
export const r1 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10) / 10);
export const r2 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
export const r3 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);
const R = 6371.0088, rad = Math.PI / 180;
export const distKm = (a1, o1, a2, o2) => { const x = Math.sin(((a2 - a1) * rad) / 2) ** 2 + Math.cos(a1 * rad) * Math.cos(a2 * rad) * Math.sin(((o2 - o1) * rad) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };

/** The alpine split of phase PG (audit/niederschlag-hoehe/freeze.json, origin `set`), copied so this measurement has one fixed definition. */
export const ALPINE = Object.freeze({
  lineNorth: [[6.92, 46.16], [7.19, 46.30], [7.53, 46.40], [8.00, 46.54], [8.42, 46.64], [8.91, 46.81], [9.40, 46.92], [9.70, 47.05], [10.20, 47.15], [10.48, 47.17], [10.95, 47.35], [11.40, 47.40], [12.30, 47.55], [13.00, 47.43], [13.60, 47.47], [15.10, 47.62], [15.80, 47.77]],
  lineSouth: [[7.17, 45.87], [7.66, 45.98], [7.87, 45.94], [8.11, 46.25], [8.39, 46.48], [8.57, 46.56], [8.80, 46.56], [9.17, 46.50], [9.33, 46.51], [9.70, 46.40], [10.02, 46.41], [10.45, 46.53], [10.51, 46.83], [11.10, 46.90], [11.51, 47.00], [12.20, 47.08], [12.70, 47.08], [13.25, 47.05], [13.60, 47.06], [14.40, 47.05], [15.00, 47.00], [16.00, 47.20]],
});
const lineLat = (line, lon) => { if (lon <= line[0][0]) return line[0][1]; for (let i = 1; i < line.length; i++) if (lon <= line[i][0]) { const [x0, y0] = line[i - 1], [x1, y1] = line[i]; return y0 + ((y1 - y0) * (lon - x0)) / (x1 - x0); } return line[line.length - 1][1]; };
export function alpineOf(lat, lon) {
  const n = lineLat(ALPINE.lineNorth, lon), s = lineLat(ALPINE.lineSouth, lon);
  if (lon < 6.8 || lon > 16.3 || lat > n + 0.5) return 'foreland';
  if (lat > n) return 'north-alpine';
  if (lat >= s) return 'inner-alpine';
  return 'south-alpine';
}
export const bandOf = (z) => { const lo = Math.floor(z / 500) * 500; return `${lo}-${lo + 499}`; };
/** Winter of a day: Nov–Apr, named by the two years ('2023/24'); null outside. */
export function winterOf(dayIso) {
  const y = +dayIso.slice(0, 4), m = +dayIso.slice(5, 7);
  if (m >= 11) return `${y}/${String(y + 1).slice(2)}`;
  if (m <= 4) return `${y - 1}/${String(y).slice(2)}`;
  return null;
}

/** CSV with a header line → array of objects (no quoted commas in the SLF files). */
export function readCsv(path) {
  const lines = readFileSync(path, 'utf8').split(/\r?\n/).filter(Boolean);
  const head = lines[0].split(',');
  return lines.slice(1).map((l) => { const f = l.split(','); const o = {}; head.forEach((h, i) => { o[h] = f[i] ?? ''; }); return o; });
}
const num = (s) => (s === '' || s == null ? null : Number(s));
/** Study-plot history → Map<code, [{ day, ms, HS, HN, HNW }]> from `fromDay` on. `day` = the UTC date of the reading. */
export function readStudyPlots(path, fromDay = '2023-10-01') {
  const out = new Map();
  const text = readFileSync(path, 'utf8');
  let i = text.indexOf('\n') + 1;
  while (i < text.length) {
    let j = text.indexOf('\n', i); if (j < 0) j = text.length;
    const l = text.slice(i, j); i = j + 1;
    const c1 = l.indexOf(','), day = l.slice(c1 + 1, c1 + 11);
    if (day < fromDay) continue;
    const f = l.replace('\r', '').split(',');
    const ms = Date.parse(f[1].replace(' ', 'T'));
    if (!out.has(f[0])) out.set(f[0], []);
    out.get(f[0]).push({ day, ms, hourUtc: new Date(ms).getUTCHours(), HS: num(f[3]), HN: num(f[4]), HNW: num(f[5]) });
  }
  for (const a of out.values()) a.sort((x, y) => x.ms - y.ms);
  return out;
}
export const loadFreeze = () => {
  const text = readFileSync(join(HERE, 'freeze.json'), 'utf8').replace(/\r\n/g, '\n');
  const hash = sha256(Buffer.from(text, 'utf8'));
  const want = readFileSync(join(HERE, 'freeze.sha256'), 'utf8').trim().split(/\s+/)[0];
  if (hash !== want) throw new Error(`freeze.json hash ${hash} != ${want}`);
  return { FZ: JSON.parse(text), hash };
};
