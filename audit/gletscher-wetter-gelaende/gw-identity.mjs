#!/usr/bin/env node
/**
 * Phase GW, step 3 — compares two output trees of the glacier job (`<dir>/out` and `<dir>/patch`) file by file, byte for byte.
 *
 *   node audit/gletscher-wetter-gelaende/gw-identity.mjs <tree A> <tree B> [--ignore-var]
 *
 * Prints per file: equal / differs / only in A / only in B, with sha256 (12 hex). For a JSON file that differs, the paths of the differing leaves
 * (at most 12). `--ignore-var` leaves the shadow files `melt/wx/<run>/var-*.json` out of the comparison (they exist only with a switch on).
 * Exit 0 when every compared file is equal, 1 otherwise.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const [A, B] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const ignoreVar = process.argv.includes('--ignore-var');
const walk = (root) => {
  const out = [];
  const go = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) go(p); else out.push(relative(root, p).replace(/\\/g, '/')); } };
  if (existsSync(root)) go(root);
  return out;
};
const skip = (f) => ignoreVar && /(^|\/)var-[^/]+\.json$/.test(f);
const fa = new Set(walk(A).filter((f) => !skip(f))), fb = new Set(walk(B).filter((f) => !skip(f)));
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 12);
function leaves(x, y, path = '', acc = []) {
  if (acc.length >= 12) return acc;
  if (x && y && typeof x === 'object' && typeof y === 'object') {
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) leaves(x[k], y[k], path ? `${path}.${k}` : k, acc);
  } else if (JSON.stringify(x) !== JSON.stringify(y)) acc.push(`${path}: ${JSON.stringify(x)?.slice(0, 60)} → ${JSON.stringify(y)?.slice(0, 60)}`);
  return acc;
}
let equal = 0, bad = 0;
for (const f of [...new Set([...fa, ...fb])].sort()) {
  if (!fa.has(f)) { console.log(`nur in B  ${f}`); bad++; continue; }
  if (!fb.has(f)) { console.log(`nur in A  ${f}`); bad++; continue; }
  const ha = sha(join(A, f)), hb = sha(join(B, f));
  if (ha === hb) { equal++; continue; }
  bad++;
  console.log(`anders    ${f}  ${ha} → ${hb}`);
  if (f.endsWith('.json')) {
    try { for (const l of leaves(JSON.parse(readFileSync(join(A, f), 'utf8')), JSON.parse(readFileSync(join(B, f), 'utf8')))) console.log(`            ${l}`); } catch { /* not JSON */ }
  }
}
console.log(`${equal} gleich, ${bad} verschieden`);
process.exit(bad ? 1 : 0);
