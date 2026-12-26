/**
 * Phase R2 (`audit/data-r2.md`): where the browser reads `sea/v1` — R2 under a plain path, base from
 * `src/sources/dataBase.ts`. Kept OUT of `seaContract.ts` on purpose: the archive workflow (`sea-archiv.yml` in
 * buscosun-archiv) checks out only `scripts/sea scripts/lib src/sea`, and `sea-archive.mjs` imports the contract — a contract
 * importing `src/sources/` would break it. Only the clients import this file.
 *
 * The „raw" name is the same base (formerly raw.githubusercontent, hedge NL-2/V-FI-5): one host, `fetchSea` asks one way.
 */
import { DATA_BASE } from '../sources/dataBase.ts';
import { SEA_VERSION } from './seaContract';

export const SEA_CDN_BASE = `${DATA_BASE}/sea/${SEA_VERSION}`;
export const SEA_RAW_BASE = SEA_CDN_BASE;
