/**
 * Phase R2 (`audit/data-r2.md`): where the browser reads the road lines — R2 under a plain path, base from
 * `src/sources/dataBase.ts`. Kept OUT of `roadContract.ts` / `roadFc.ts` on purpose: the archive workflow
 * (`road-archiv.yml` in buscosun-archiv) checks out only `scripts/road scripts/lib src/road`, and its archivers import those
 * contracts — a contract importing `src/sources/` would break them. Only the clients import this file.
 *
 * The „raw" names are the same base (formerly raw.githubusercontent, hedge NL-2/V-FI-5): R2 is ONE host, the `{ cdn, raw }`
 * readers then ask one way, no hedge.
 */
import { DATA_BASE } from '../sources/dataBase.ts';
import { ROAD_VERSION } from './roadContract';
import { ROAD_FC_REPO_DIR } from './roadFc';

export const ROAD_CDN_BASE = `${DATA_BASE}/road/${ROAD_VERSION}`;
export const ROAD_RAW_BASE = ROAD_CDN_BASE;
export const ROAD_FC_CDN_BASE = `${DATA_BASE}/${ROAD_FC_REPO_DIR}`;
export const ROAD_FC_RAW_BASE = ROAD_FC_CDN_BASE;
