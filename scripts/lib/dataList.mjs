/**
 * Directory listings of the data store (phase RP, V-RP-9). R2 has no public listing, and the old repo (whose contents API the
 * tools used) is private since 23.12.2026 — but every product of the pipeline publishes its manifest
 * `_pipeline/manifest/<product>.json` ({ files: { path: [sha256, bytes] } }). Only for tools and verifiers, never for the app.
 */
import { DATA_BASES, dataUrl } from './dataBase.mjs';

/** `{ files: { path: [sha256, bytes] } }` of one product (`point`, `radar`, `glacier-melt`, `static`, …). */
export async function dataManifest(product, fetchImpl = fetch) {
  if (DATA_BASES.source === 'gh') throw new Error('DATA_BASE=gh: the old repo has no manifests');
  const r = await fetchImpl(dataUrl(`_pipeline/manifest/${product}.json`), { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`Manifest ${product}: HTTP ${r.status}`);
  const m = await r.json();
  if (m?.schema !== 1 || typeof m.files !== 'object') throw new Error(`Manifest ${product}: nicht lesbar`);
  return m;
}

/** Names directly under `dir` (files and folders), sorted — what the contents API listed. */
export function namesUnder(files, dir) {
  const p = `${dir.replace(/\/+$/, '')}/`;
  return [...new Set(Object.keys(files).filter((f) => f.startsWith(p)).map((f) => f.slice(p.length).split('/')[0]))].sort();
}
export const listData = async (product, dir, fetchImpl = fetch) => namesUnder((await dataManifest(product, fetchImpl)).files, dir);
