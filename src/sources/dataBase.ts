/**
 * dataBase.ts — THE base of our own data (phase R2, `audit/data-r2.md`).
 *
 * Every file the app reads from our data store (repack, radar mirror, point cube, obs, road, sea, glacier, atmo,
 * radiosonde, ruc, precipsum, citytemp …) is read from Cloudflare R2 under `https://cdn.buscosun-data.com/<path>` —
 * filled by `buscosun-pipeline` with the same paths as the old line. Every data URL of the app is built from the
 * constants below; no module carries a host of its own.
 *
 * Rules of the R2 path (no exceptions in production):
 *   - plain paths only: no `@<ref>` / `@<commit>`, no second host, no hedge timer, no raw-first, no purge;
 *   - fixed-path files (pointers, `latest`, `status`, catalogues) carry `max-age=30`, path-unique slot/run files
 *     `immutable` — a pointer names only files that exist under their own path, so the plain path is consistent;
 *   - a failure is a failure of R2 (the page shows its „no data" state); there is NO fallback to the old repo.
 *
 * Comparison with the old line (`jppetry/buscosun-data` on GitHub), for local testing only:
 *   - dev server (`npm run dev`): `?data=gh` reads the old repo over raw.githubusercontent (branch `main`, glacier
 *     static builds from branch `glacier`) for this browser tab (sessionStorage), `?data=r2` switches back. The whole
 *     branch sits inside `if (import.meta.env.DEV)` and is removed from the production build (`dist/` grep, audit §3).
 *   - Node (verifiers, build scripts): `DATA_BASE=gh` — the loader `scripts/lib/register-ts.mjs` sets
 *     `globalThis.__BUSCOSUN_DATA__` before any app module runs; without it the Node side reads R2 as well.
 */

/** The public R2 domain of the bucket `buscosun-data`. */
export const R2_DATA_BASE = 'https://cdn.buscosun-data.com';

export type DataSource = 'r2' | 'gh' | 'custom';
interface DataBases { main: string; glacierStatic: string; source: DataSource }

/** Node only: the base the loader put on `globalThis` (`DATA_BASE=gh`, or a fixture server). */
function nodeBases(): DataBases | null {
  const g = (globalThis as { __BUSCOSUN_DATA__?: { main?: unknown; glacierStatic?: unknown; source?: unknown } }).__BUSCOSUN_DATA__;
  if (!g || typeof g.main !== 'string' || !/^https?:\/\//.test(g.main)) return null;
  const main = g.main.replace(/\/+$/, '');
  const glacierStatic = typeof g.glacierStatic === 'string' ? g.glacierStatic.replace(/\/+$/, '') : main;
  return { main, glacierStatic, source: g.source === 'gh' ? 'gh' : g.source === 'r2' ? 'r2' : 'custom' };
}

const DEV_KEY = 'buscosun.data';

/** Dev server only: `?data=gh` (remembered per tab) reads the old repo for a side-by-side comparison. */
function devBases(): DataBases | null {
  try {
    if (import.meta.env.DEV) {
      let pick: string | null = null;
      try {
        const q = new URLSearchParams(window.location.search).get('data');
        if (q === 'gh' || q === 'r2') window.sessionStorage.setItem(DEV_KEY, q);
        pick = q ?? window.sessionStorage.getItem(DEV_KEY);
      } catch { /* no storage: only the query counts */ }
      if (pick === 'gh') {
        const raw = 'https://raw.githubusercontent.com/jppetry/buscosun-data';
        console.info('[data] Vergleichsmodus ?data=gh: Daten aus dem alten Repo (raw.githubusercontent), nicht von R2');
        return { main: `${raw}/main`, glacierStatic: `${raw}/glacier`, source: 'gh' };
      }
    }
  } catch { /* Node without Vite (`import.meta.env` undefined): no dev switch */ }
  return null;
}

const BASES: DataBases = (typeof window === 'undefined' ? nodeBases() : devBases())
  ?? { main: R2_DATA_BASE, glacierStatic: R2_DATA_BASE, source: 'r2' };

/** Base of every data path (no trailing slash). Production: always `R2_DATA_BASE`. */
export const DATA_BASE: string = BASES.main;
/**
 * Base of the glacier static builds `glacier/v1/static/<build>/…`. On R2 the branches `main` and `glacier` of the old
 * repo share one key space (their paths do not overlap) ⇒ the same base; only the old-repo comparison needs the branch.
 */
export const DATA_BASE_GLACIER_STATIC: string = BASES.glacierStatic;
/** Where the data comes from: `r2` in production. */
export const DATA_SOURCE: DataSource = BASES.source;
/** Origin of the data host (for `preconnect`). */
export const DATA_ORIGIN: string = new URL(DATA_BASE).origin;

/** URL of one data file, `path` relative to the root of the store (`point/index.json`, `radar/img/v1/rv/…`). */
export function dataUrl(path: string): string {
  return `${DATA_BASE}/${path.replace(/^\/+/, '')}`;
}
