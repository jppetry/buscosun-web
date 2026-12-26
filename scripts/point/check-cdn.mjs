/**
 * check-cdn.mjs — kommt ein veroeffentlichter Chunk UNVERAENDERT beim Client an?
 *
 * Seit Phase R2 liegt der Datenbaum auf `cdn.buscosun-data.com`; jsDelivr und die gepinnten Commits gibt es nicht mehr
 * (`buscosun-data` ist seit 23.12.2026 privat und archiviert). Geprueft wird deshalb zweierlei:
 *   1. die Bytes gegen den sha256, den die Pipeline beim Hochladen ins Manifest schrieb (`_pipeline/manifest/point.json`),
 *   2. die CRC-32 im Container (`decodeCubeChunk` prueft sie standardmaessig).
 *
 * Aufruf:  node --experimental-strip-types --import ./scripts/lib/register-ts.mjs scripts/point/check-cdn.mjs [<lauf>]
 * Ohne Lauf: der juengste Lauf je Stufe aus `point/index.json`. Exit 1, sobald ein Chunk fehlt oder abweicht.
 */
import { createHash } from 'node:crypto';
import { readCubeHeader, decodeCubeChunk, planeIndex, CUBE_PLANES, MISSING, dequantize } from '../../src/point/cubeFormat.ts';
import { dataUrl } from '../lib/dataBase.mjs';
import { dataManifest } from '../lib/dataList.mjs';

const only = process.argv[2] ?? null;
const { files } = await dataManifest('point');
const index = await (await fetch(dataUrl('point/index.json'), { cache: 'no-store' })).json();
const targets = [];
for (const [tier, latest] of Object.entries(index.latestByTier)) {
  const dir = `point/${only ?? latest.run}/${tier}/`;
  const chunks = Object.keys(files).filter((f) => f.startsWith(dir) && f.endsWith('.bin')).sort();
  if (chunks.length) targets.push(chunks[Math.floor(chunks.length / 2)]);
}
if (!targets.length) { console.error(`kein Chunk im Manifest${only ? ` fuer Lauf ${only}` : ''}`); process.exit(1); }
let bad = 0;

for (const rel of targets) {
  const t0 = Date.now();
  const r = await fetch(dataUrl(rel));
  const buf = new Uint8Array(await r.arrayBuffer());
  console.log(rel);
  if (!r.ok) { console.log(`  ${r.status} — NICHT ausgeliefert`); bad++; continue; }
  const same = createHash('sha256').update(buf).digest('hex') === files[rel][0] && buf.length === files[rel][1];
  if (!same) bad++;
  console.log(`  ${r.status} · ${buf.length} B · ${Date.now() - t0} ms · cf-cache ${r.headers.get('cf-cache-status') ?? '—'}`);
  console.log(`  byte-gleich zum Manifest: ${same ? 'JA' : 'NEIN'}`);
  // Die Ebenenliste kommt aus DEM Lauf, nicht aus dem Code. Sonst laege dieses Werkzeug
  // nach jedem Schemasprung falsch — und zwar still, solange die Ebenenzahl zufaellig
  // passt. Genau dafuer traegt `run.json` die Ebenen mit Skala (PD-B2).
  const run = rel.split('/')[1];
  const mres = await fetch(dataUrl(`point/${run}/run.json`));
  const manifest = mres.ok ? await mres.json() : null;
  const planes = manifest?.planes ?? CUBE_PLANES;
  if (manifest) console.log(`  Manifest: Schema ${manifest.schema} · ${planes.length} Ebenen`);
  const { header } = readCubeHeader(buf, { allowOtherSchema: true });
  console.log(`  Kopf: Stufe ${header.tierIndex} · nt ${header.nt} · ${header.ny}x${header.nx} @ y${header.y0} x${header.x0} · runHours ${header.runHours} (${new Date(header.runHours * 3600e3).toISOString()})`);
  // checkCrc ist Standard: ein verfaelschtes Byte wuerde hier werfen.
  const chunk = await decodeCubeChunk(buf, { wanted: ['t2m', 't2m_sd'], planes });
  const idxOf = (id) => planes.findIndex((p) => p.id === id);
  for (const id of ['t2m', 't2m_sd']) {
    const p = chunk.planes[idxOf(id)];
    if (!p || p.length === 0) { console.log(`  ${id}: nicht entpackt`); continue; }
    const meta = planes[idxOf(id)] ?? CUBE_PLANES[planeIndex(id)];
    const fin = Array.from(p).filter((x) => x !== MISSING);
    if (!fin.length) { console.log(`  ${id}: durchgehend MISSING`); continue; }
    const mn = dequantize(Math.min(...fin), meta), mx = dequantize(Math.max(...fin), meta);
    console.log(`  ${id}: ${fin.length}/${p.length} gueltig · ${mn.toFixed(2)} … ${mx.toFixed(2)} ${meta.unit}`);
  }
}
process.exitCode = bad ? 1 : 0;
