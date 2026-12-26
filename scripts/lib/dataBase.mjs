/**
 * Node side of `src/sources/dataBase.ts` (phase R2, `audit/data-r2.md`): the base of our data for scripts and verifiers.
 *
 *   DATA_BASE unset | r2   → https://cdn.buscosun-data.com            (R2, the only base of the app)
 *   DATA_BASE=gh           → the old repo over raw.githubusercontent   (comparison only; branch `glacier` for the static builds)
 *   DATA_BASE=<http(s) URL> → a fixture server or another copy of the same tree
 *
 * `scripts/lib/register-ts.mjs` calls `installDataBase()` so app modules imported by a verifier see the same base.
 */
export const R2_DATA_BASE = 'https://cdn.buscosun-data.com';
const GH_RAW = 'https://raw.githubusercontent.com/jppetry/buscosun-data';

/** `{ main, glacierStatic, source }` for a `DATA_BASE` value. */
export function dataBasesFor(value = process.env.DATA_BASE) {
  const v = String(value ?? '').trim();
  if (!v || v === 'r2') return { main: R2_DATA_BASE, glacierStatic: R2_DATA_BASE, source: 'r2' };
  if (v === 'gh') return { main: `${GH_RAW}/main`, glacierStatic: `${GH_RAW}/glacier`, source: 'gh' };
  if (/^https?:\/\//.test(v)) { const b = v.replace(/\/+$/, ''); return { main: b, glacierStatic: b, source: 'custom' }; }
  throw new Error(`DATA_BASE=${v}: erlaubt sind r2, gh oder eine http(s)-URL`);
}

export const DATA_BASES = dataBasesFor();
/** Base of every data path (no trailing slash). */
export const DATA_BASE = DATA_BASES.main;
/** Base of `glacier/v1/static/<build>/…` (= DATA_BASE on R2). */
export const DATA_BASE_GLACIER_STATIC = DATA_BASES.glacierStatic;
/** URL of one data file (path from the root of the store). */
export const dataUrl = (path) => `${DATA_BASE}/${String(path).replace(/^\/+/, '')}`;

/** Makes the app modules (`src/sources/dataBase.ts`) read the same base. */
export function installDataBase() {
  globalThis.__BUSCOSUN_DATA__ = { ...DATA_BASES };
}
