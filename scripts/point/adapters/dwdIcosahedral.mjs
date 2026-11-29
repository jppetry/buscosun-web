/**
 * dwdIcosahedral.mjs — Zugriffsfamilie 2: DWD-Modelle auf dem **ikosaedrischen**
 * ICON-Gitter (`audit/punktdaten-versorgung.md` §14.2).
 *
 * ICON global und AICON. Beide liegen NUR unstrukturiert vor (GDT 101, 2 949 120
 * Zellen, `nj = 1`); die Zellkoordinaten kommen aus den zeitinvarianten Feldern
 * `CLAT`/`CLON`. Der erweiterte `decodeGrib2` liest das seit Phase 4.9, und der
 * Nachbarindex wird hier einmal je Stufe gebaut und dann für alle Felder und
 * Schritte wiederverwendet — ein Scan über 2,9 Millionen Zellen je Feld wäre
 * genau die Sorte Aufwand, die eine Pipeline unbrauchbar macht.
 *
 * ── AICON teilt sich das Gitter mit ICON global ────────────────────────────
 * AICON veröffentlicht **keine eigenen** `clat`/`clon`. Der Bestandsadapter
 * (`src/sources/aiconSource.ts`) leiht sich den Index von ICON global und hat das
 * als gitter-identisch verifiziert; dasselbe geschieht hier. Das ist eine
 * ANNAHME aus dem Bestand, keine eigene Messung — sie steht deshalb im Manifest.
 *
 * ── Was AICON NICHT hat ────────────────────────────────────────────────────
 * Am Verzeichnis gemessen (2026-09-09): `P PMSL PS QV RELHUM_2M T TOT_PREC T_2M
 * U U_10M V V_10M`. Also **keine** Bewölkung, **kein** Taupunkt, **keine** Böe,
 * **keine** Schneefallgrenze. Diese Größen bleiben aus dieser Quelle `MISSING`.
 */

import {
  fetchGribField, fetchSampledField, poolSetIndex, headOk, probeHorizon, pad3, runIdBack, buildUnstructuredIndex,
  KELVIN_TO_C, PA_TO_HPA,
} from './shared.mjs';
import { lnBlockMeanUnstructured } from '../staticZ0mod.mjs';
import { v1Url, v1Cells } from './dwdV1.mjs';

/** E-EX-5: ICON global aus `/v1/m/icon` (Standard); `POINT_DWD_V1=0` = alter Baum. AICON lag schon immer im neuen Baum. */
const ICO_V1 = process.env.POINT_DWD_V1 !== '0';

const DWD = process.env.DWD_OPENDATA || 'https://opendata.dwd.de/weather/nwp';

const MODELS = {
  icon_global: {
    v1model: 'icon',
    base: `${DWD}/icon/grib`,
    file: (run, step, p) => `icon_global_icosahedral_single-level_${run}_${pad3(step)}_${p}.grib2.bz2`,
    invariant: (run, p) => `icon_global_icosahedral_time-invariant_${run}_${p}.grib2.bz2`,
    runSlotH: 6,
    params: {
      t2m: 'T_2M', td2m: 'TD_2M', u10: 'U_10M', v10: 'V_10M', gust: 'VMAX_10M',
      precip: 'TOT_PREC', clct: 'CLCT', clcl: 'CLCL', clcm: 'CLCM', clch: 'CLCH', ps: 'PS',
      // snowlmt fuehrt ICON global nicht — am Verzeichnis geprueft.
    },
    orographyParam: 'HSURF',
    // AP17 (E-F-15): `z0/…_000_Z0`, ikosaedrisch wie die Felder (am Verzeichnis 18.09. gelesen).
    roughnessParam: 'Z0',
    ownGrid: true,
  },
  aicon: {
    // AICON hat ein voellig anderes Pfadschema: /p/<PARAM>/r/<ISO-Lauf>/s/<Schritt>
    base: `${DWD}/v1/m/aicon/p`,
    runSlotH: 6,
    params: {
      t2m: 'T_2M', u10: 'U_10M', v10: 'V_10M', precip: 'TOT_PREC', ps: 'PS',
    },
    orographyParam: null,
    roughnessParam: null,     // AP17: AICON veröffentlicht kein z0 (Parameterliste s. Kopf)
    ownGrid: false,           // leiht sich clat/clon von ICON global
    isoRun: true,
    raw: true,                // rohes GRIB2, KEIN bz2
  },
};

const UNITS = { t2m: KELVIN_TO_C, td2m: KELVIN_TO_C, ps: PA_TO_HPA };
export const ICO_ACCUMULATED = new Set(['precip']);

/** ICON-global-Zellkoordinaten, einmal je Prozess. */
let cellCoords = null;   // PD-F2a: Promise, nicht Wert — zwei 11,8-MB-Felder sollen genau einmal geholt werden
function iconGlobalCells(run) {
  if (ICO_V1) return v1Cells('icon', run, 6);
  if (cellCoords) return cellCoords;
  const base = MODELS.icon_global.base;
  const u = (p) => `${base}/${run.slice(8, 10)}/${p.toLowerCase()}/${MODELS.icon_global.invariant(run, p)}`;
  cellCoords = (async () => {
    const lat = await fetchGribField(u('CLAT'));
    const lon = await fetchGribField(u('CLON'));
    if (!lat || !lon) return null;
    return { lat: lat.values, lon: lon.values };
  })();
  cellCoords.then((v) => { if (v == null) cellCoords = null; }, () => { cellCoords = null; });
  return cellCoords;
}

/** AICON adressiert den Lauf als ISO-Zeit mit kodiertem Doppelpunkt. */
function aiconRunPath(run) {
  return `${run.slice(0, 4)}-${run.slice(4, 6)}-${run.slice(6, 8)}T${run.slice(8, 10)}%3A00`;
}

export function makeDwdIcosahedralAdapter(id) {
  const m = MODELS[id];
  if (!m) throw new Error(`dwdIcosahedral: unbekanntes Modell ${id}`);

  // AICON benennt den Schritt als ISO-8601-Dauer mit DREI Stellen und Minuten:
  // `PT003H00M.grib2`, nicht `PT3H.grib2`. Am Verzeichnis abgelesen (2026-09-09,
  // 62 Dateien = 3-stuendlich bis 183 h) — geraten haette es 404 gegeben, und der
  // Adapter haette die Quelle als „nicht vorhanden" gemeldet statt als falsch adressiert.
  const v1 = ICO_V1 && !!m.v1model;
  const url = (run, step, p) => (m.isoRun
    ? `${m.base}/${p}/r/${aiconRunPath(run)}/s/PT${pad3(step)}H00M.grib2`
    : v1 ? v1Url(m.v1model, p, run, step)
      : `${m.base}/${run.slice(8, 10)}/${p.toLowerCase()}/${m.file(run, step, p)}`);
  const raw = m.raw || v1;   // der neue Baum ist rohes GRIB2 (CCSDS), kein bz2

  /**
   * Nachbarindex je Stufe — einmal gebaut, dann wiederverwendet. PD-F2a: gecacht wird das
   * PROMISE, nicht der Wert — unter Nebenläufigkeit (Bahnen je Quelle, F2b) fragten sonst
   * mehrere Aufrufer vor dem ersten `set` und bauten den Index doppelt (ICON global ~1 s,
   * ICON-D2-EPS 60 s). Ein abgelehnter Promise wird entfernt, damit ein Netzfehler nicht
   * für den Rest des Laufs klebt.
   */
  const idxCache = new Map();
  function indexFor(run, tier) {
    if (idxCache.has(tier.id)) return idxCache.get(tier.id);
    const p = (async () => {
      const cells = await iconGlobalCells(m.ownGrid || ICO_V1 ? run : await siblingRun(run));
      return cells ? buildUnstructuredIndex(cells.lat, cells.lon, tier) : null;
    })();
    idxCache.set(tier.id, p);
    p.catch(() => idxCache.delete(tier.id));
    return p;
  }
  /** PD-F2d: den Nachbarindex EINMAL je Stufe an den Pool geben; der Schlüssel ist (Quelle, Stufe). */
  const idxSent = new Map();
  function idxKeyFor(tier, idx) {
    const key = `${id}|${tier.id}`;
    if (!idxSent.has(key)) {
      const p = poolSetIndex(key, idx).then(() => key);
      idxSent.set(key, p);
      p.catch(() => idxSent.delete(key));
    }
    return idxSent.get(key);
  }
  /** Fuer AICON: ein ICON-global-Lauf, dessen clat/clon abrufbar ist. */
  async function siblingRun(run) {
    for (let back = 0; back < 8; back++) {
      const r = runIdBack(Date.parse(`${run.slice(0, 4)}-${run.slice(4, 6)}-${run.slice(6, 8)}T${run.slice(8, 10)}:00:00Z`), 6, back);
      const g = MODELS.icon_global;
      if (await headOk(`${g.base}/${r.slice(8, 10)}/clat/${g.invariant(r, 'CLAT')}`)) return r;
    }
    return run;
  }

  return {
    id,
    family: 'dwd-icosahedral',
    tree: v1 || m.isoRun ? 'v1' : 'grib',
    accumulated: ICO_ACCUMULATED,
    vars: Object.keys(m.params),

    async discoverRun(leadMax, nowMs = Date.now(), maxBack = 12) {
      for (let back = 0; back < maxBack; back++) {
        const run = runIdBack(nowMs, m.runSlotH, back);
        if (await headOk(url(run, leadMax, m.params.t2m))) return run;
      }
      return null;
    },

    async leadsFor(run, tier) {
      return probeHorizon(tier.leadHours, (h) => headOk(url(run, h, m.params.t2m)));
    },

    async field(run, leadH, varId, tier) {
      const p = m.params[varId];
      if (!p) return null;
      const idx = await indexFor(run, tier);
      if (!idx) return null;
      // PD-F2d: Dekodieren + Abtasten im Pool; der Index liegt dort schon (idxKeyFor).
      const idxKey = await idxKeyFor(tier, idx);
      const r = await fetchSampledField(url(run, leadH, p), tier, { bz2: !raw, grid: 'unstructured', idxKey, unit: UNITS[varId] ?? null });
      return r ? r.grid : null;
    },

    // PD-E: AICON hat keine zeitinvariante Datei. Ihm ICON globals HSURF zu UNTERSTELLEN
    // (es leiht sich dessen Gitter) waere eine Annahme, keine Messung — und genau die Sorte
    // Annahme, die spaeter wie ein Messwert gelesen wird.
    orographyAbsentReason: m.orographyParam ? null
      : 'Der DWD legt fuer AICON keine time-invariant-Datei ab. AICON rechnet auf dem '
        + 'ikosaedrischen Gitter von ICON global; dessen HSURF zu unterstellen waere eine Annahme.',

    async orography(run, tier) {
      if (!m.orographyParam) return null;
      const idx = await indexFor(run, tier);
      if (!idx) return null;
      const u = v1 ? v1Url(m.v1model, m.orographyParam, run, 0)
        : `${m.base}/${run.slice(8, 10)}/${m.orographyParam.toLowerCase()}/${m.invariant(run, m.orographyParam)}`;
      const idxKey = await idxKeyFor(tier, idx);
      const r = await fetchSampledField(u, tier, { bz2: !v1, grid: 'unstructured', idxKey });
      return r ? r.grid : null;
    },

    /**
     * AP17 (E-F-15): ln(z0) je Zelle aus dem Schritt 000 — ln-Blockmittel über ALLE ICON-Zellen, deren Mittelpunkt in
     * die Cube-Zelle fällt (nicht der Nachbarindex der Felder: der nimmt EINE Zelle). AICON: `null` (kein z0).
     */
    async roughness(run, tier) {
      if (!m.roughnessParam) return null;
      const cells = await iconGlobalCells(run);
      if (!cells) return null;
      const f = await fetchGribField(url(run, 0, m.roughnessParam), { bz2: !raw });
      return f ? lnBlockMeanUnstructured(f.values, cells.lat, cells.lon, tier) : null;
    },
  };
}
