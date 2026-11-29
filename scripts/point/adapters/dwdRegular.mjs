/**
 * dwdRegular.mjs — Zugriffsfamilie 1: DWD-Modelle im **regulären lat-lon-GRIB**
 * (`audit/punktdaten-versorgung.md` §14.2).
 *
 * ICON-D2 und ICON-EU. Beide liegen auf opendata.dwd.de als reguläres Gitter vor
 * (GDT 0), beide werden vom bestehenden `decodeGrib2` direkt gelesen — es braucht
 * **keine CDO-Gewichte**, anders als PAP 2 O1 vermutet. Gemessen am Verzeichnis
 * `icon-d2/grib/09/t/` (2026-09-09): 6 500 von 7 532 Dateien sind
 * `regular-lat-lon_model-level`, also selbst die Modelllevel.
 *
 * Der einzige Unterschied zwischen den beiden Modellen ist der Dateiname und die
 * Schreibweise der Parameter (D2 klein, EU groß). Deshalb EIN Adapter mit zwei
 * Konfigurationen statt zwei Skripten.
 */

import {
  fetchSampledField, fetchGribField, headOk, probeHorizon, pad3, runIdBack, poolSetIndex, buildUnstructuredBlockIndex,
  KELVIN_TO_C, PA_TO_HPA,
} from './shared.mjs';
import { profileGrid, fullLevelHeights, PROFILE_PARAMS } from '../profile.mjs';
import { lnBlockMeanRegular, lnBlockMeanUnstructured } from '../staticZ0mod.mjs';
import { v1Url, v1Cells } from './dwdV1.mjs';

/**
 * E-EX-5: ab 30.11.2026 gibt es ICON-D2 und ICON-EU nur noch unter `/v1/m/` auf dem Dreiecksgitter. Standard ist der neue
 * Baum; `POINT_DWD_V1=0` fährt den alten regulären Weg (Rückfall, solange die Altpfade liefern). Abgetastet wird als
 * Blockmittel über die Dreieckszellen je Cube-Zelle (`buildUnstructuredBlockIndex`) — dieselbe Regel wie beim regulären
 * Gitter, nicht der Nachbarindex.
 */
export const DWD_REGULAR_V1 = process.env.POINT_DWD_V1 !== '0';

const DWD = process.env.DWD_OPENDATA || 'https://opendata.dwd.de/weather/nwp';

/**
 * Modellkonfiguration. `params` bildet Cube-Größe → nativer Feldname ab; was hier
 * fehlt, führt die Quelle nicht und bleibt `MISSING` — nie 0.
 */
const MODELS = {
  icon_d2: {
    v1model: 'icon-d2',
    base: `${DWD}/icon-d2/grib`,
    file: (run, step, p) =>
      `icon-d2_germany_regular-lat-lon_single-level_${run}_${pad3(step)}_2d_${p}.grib2.bz2`,
    invariant: (run, p) => `icon-d2_germany_regular-lat-lon_time-invariant_${run}_000_0_${p}.grib2.bz2`,
    dir: (p) => p.toLowerCase(),
    runSlotH: 3,
    // ICON-D2 gibt die Feldnamen klein aus.
    params: {
      t2m: 't_2m', td2m: 'td_2m', u10: 'u_10m', v10: 'v_10m', gust: 'vmax_10m',
      precip: 'tot_prec', clct: 'clct', clcl: 'clcl', clcm: 'clcm', clch: 'clch',
      ps: 'ps', snowlmt: 'snowlmt',
    },
    orographyParam: 'hsurf',
    // AP17 (E-F-15): Rauhigkeitslänge, je Schritt veröffentlicht (`z0/…_000_2d_z0`, am Verzeichnis 18.09. gelesen).
    roughnessParam: 'z0',
    // ── Modelllevel (PD-B5) ───────────────────────────────────────────────
    // Am Verzeichnis gemessen (2026-09-10, Lauf 2026091009): `t` liegt auf
    // **65 Vollflächen** als `regular-lat-lon_model-level`, `hhl` auf **66
    // Halbflächen** — und zwar in BEIDEN Gitterformen, also auch regulär.
    // Level 65 = unterste Schicht, Level 1 = Modelloberkante.
    profile: {
      levelVar: 't',
      halfVar: 'hhl',
      bottomLevel: 65,
      // 20 statt der in E-11 vorgeschlagenen 15 — die Zahl ist gemessen, nicht
      // gesetzt. Die Level folgen dem Gelände (Abstand 20 m am Boden, ~150 m in
      // 2,5 km); 15 Level enden bei 1 030–1 135 m über Grund und schneiden damit
      // Absinkinversionen ab, 20 reichen bis 1 630–1 790 m und decken beide
      // Inversionstypen. Gemessen an hhl in Hamburg, München, Innsbruck, Zermatt.
      levelCount: Number(process.env.POINT_PROFILE_LEVELS || 20),
      file: (run, step, lev) =>
        `icon-d2_germany_regular-lat-lon_model-level_${run}_${pad3(step)}_${lev}_t.grib2.bz2`,
      halfFile: (run, lev) =>
        `icon-d2_germany_regular-lat-lon_time-invariant_${run}_000_${lev}_hhl.grib2.bz2`,
    },
    // ── Druckflächen (PD-E) ───────────────────────────────────────────────
    // ⚠ **ICON-D2 führt kein 925 hPa.** Am Verzeichnis ausgezählt (2026-09-13,
    // `icon-d2/grib/00/t/`): 200 250 300 400 500 600 700 850 **950 975** 1000. Die
    // Grenzschichtfläche des DWD-Kurzfristmodells heißt 950, die von ECMWF 925 — und
    // beide in DIESELBE Ebene zu schreiben wäre der Fehler aus §37 in vertikaler Form.
    // Deshalb trägt ICON-D2 hier nur 850 und 700; 925 kommt in t1 aus ICON-EU, IFS und
    // AIFS (V-PD-58). Gitter und Einheiten sind gemessen identisch zur Einzelfläche
    // (ni 1215 × nj 746, di 0,02, scan 64, T in K, RH in %).
    pressure: {
      levels: [850, 700],
      tVar: 't', rhVar: 'relhum',
      file: (run, step, hPa, p) =>
        `icon-d2_germany_regular-lat-lon_pressure-level_${run}_${pad3(step)}_${hPa}_${p}.grib2.bz2`,
    },
  },
  icon_eu: {
    v1model: 'icon-eu',
    base: `${DWD}/icon-eu/grib`,
    file: (run, step, p) =>
      `icon-eu_europe_regular-lat-lon_single-level_${run}_${pad3(step)}_${p}.grib2.bz2`,
    invariant: (run, p) => `icon-eu_europe_regular-lat-lon_time-invariant_${run}_${p}.grib2.bz2`,
    dir: (p) => p.toLowerCase(),
    runSlotH: 3,
    // ICON-EU gibt sie GROSS aus — derselbe Parameter, anderer Dateiname.
    params: {
      t2m: 'T_2M', td2m: 'TD_2M', u10: 'U_10M', v10: 'V_10M', gust: 'VMAX_10M',
      precip: 'TOT_PREC', clct: 'CLCT', clcl: 'CLCL', clcm: 'CLCM', clch: 'CLCH',
      ps: 'PS', snowlmt: 'SNOWLMT',
    },
    orographyParam: 'HSURF',
    // AP17 (E-F-15): `z0/…_000_Z0` (am Verzeichnis 18.09. gelesen).
    roughnessParam: 'Z0',
    // ICON-EU bekommt in PD-B5 KEINE Profilfelder, und das ist eine Entscheidung,
    // keine Lücke: es führt 74 statt 65 Level, also eine andere Levelzahl für
    // dieselbe Schichttiefe und ein eigenes Volumen. Ob Stufe 2 Profilfelder
    // trägt, wird gemessen, nicht angenommen (§40.6).
    profile: null,
    // Am Verzeichnis ausgezählt (2026-09-13): 50 70 100 150 200 250 300 400 500 600 700
    // 775 800 825 850 875 900 **925 950** 1000, stündlich bis 78 h, danach dreistündlich
    // bis 120 h — dasselbe Raster wie die Einzelflächen. ICON-EU ist damit die einzige
    // Quelle, die 925 hPa im Kurzfristband STÜNDLICH trägt (E-E-1).
    pressure: {
      levels: [925, 850, 700],
      tVar: 'T', rhVar: 'RELHUM',
      file: (run, step, hPa, p) =>
        `icon-eu_europe_regular-lat-lon_pressure-level_${run}_${pad3(step)}_${hPa}_${p}.grib2.bz2`,
    },
  },
};

/** Einheiten je Cube-Größe. Deklariert, nicht am Wertebereich erraten. */
const UNITS = {
  t2m: KELVIN_TO_C, td2m: KELVIN_TO_C, ps: PA_TO_HPA,
};

/** Größen, die als SUMME seit Laufbeginn kommen — der Orchestrator deakkumuliert. */
export const DWD_ACCUMULATED = new Set(['precip']);

/** Halbflächenhöhen je (Lauf, Stufe, Levelzahl) — zeitinvariant, also einmal geholt. */
const halfCache = new Map();

export function makeDwdRegularAdapter(id) {
  const m = MODELS[id];
  if (!m) throw new Error(`dwdRegular: unbekanntes Modell ${id}`);
  if (DWD_REGULAR_V1) return makeV1Adapter(id, m);

  const url = (run, step, p) => `${m.base}/${run.slice(8, 10)}/${m.dir(p)}/${m.file(run, step, p)}`;
  const invUrl = (run, p) => `${m.base}/${run.slice(8, 10)}/${m.dir(p)}/${m.invariant(run, p)}`;

  return {
    id,
    family: 'dwd-regular',
    accumulated: DWD_ACCUMULATED,
    vars: Object.keys(m.params),

    /** Jüngster Lauf, der `leadMax` schon trägt — geprüft am echten Objekt, nicht am Kalender. */
    async discoverRun(leadMax, nowMs = Date.now(), maxBack = 16) {
      for (let back = 0; back < maxBack; back++) {
        const run = runIdBack(nowMs, m.runSlotH, back);
        if (await headOk(url(run, leadMax, m.params.t2m))) return run;
      }
      return null;
    },

    /**
     * Welche Vorhersagestunden der Stufe diese Quelle liefern kann. Statt aus einer
     * Tabelle geraten (die Quellenmatrix nennt Vorhersage*längen*, keine Schrittfolgen,
     * §21 (7)) wird am Objekt geprüft — einmal je Stufe, nicht je Feld.
     */
    async leadsFor(run, tier) {
      return probeHorizon(tier.leadHours, (h) => headOk(url(run, h, m.params.t2m)));
    },

    async field(run, leadH, varId, tier) {
      const p = m.params[varId];
      if (!p) return null;
      // PD-F2d: Dekodieren + Abtasten im Worker-Pool; zurück kommt das Stufengitter (194 KB),
      // nicht das volle Feld (bis 3,6 MB). Einheit wandert mit — `convert` läuft im Worker.
      const r = await fetchSampledField(url(run, leadH, p), tier, { unit: UNITS[varId] ?? null });
      return r ? r.grid : null;
    },

    async orography(run, tier) {
      const r = await fetchSampledField(invUrl(run, m.orographyParam), tier);
      return r ? r.grid : null;
    },

    /**
     * AP17 (E-F-15): ln(z0) je Zelle aus dem Schritt 000 dieses Laufs — ln-Blockmittel der Quellpunkte
     * (`staticZ0mod.mjs`), nicht das arithmetische Mittel des Pools: z0 mittelt geometrisch. Über Land ist der Wert
     * innerhalb eines Laufs konstant (gemessen), Schritt 000 genügt.
     */
    async roughness(run, tier) {
      if (!m.roughnessParam) return null;
      const f = await fetchGribField(url(run, 0, m.roughnessParam));
      return f ? lnBlockMeanRegular(f, tier) : null;
    },

    /** Welche Druckflächen diese Quelle führt (hPa) — gemessen, nicht angenommen. */
    pressureLevels: m.pressure ? m.pressure.levels : [],
    /** Führt sie dort auch die relative Feuchte? (AIFS z. B. nicht.) */
    pressureHasRh: !!m.pressure?.rhVar,

    /**
     * Ein Feld auf einer Druckfläche (PD-E). `kind` ist `'t'` oder `'rh'`.
     *
     * Der Wächter auf `level` ist der Grund, warum hier nichts geraten wird: GRIB nennt die
     * Fläche in **Pa** (85000 für 850 hPa). Passt sie nicht, wird laut abgebrochen statt
     * eine fremde Fläche stumm in die richtige Ebene zu schreiben — dieselbe Klasse Wächter
     * wie `vMax` beim Nowcast.
     */
    async pressureField(run, leadH, tier, hPa, kind) {
      const cfg = m.pressure;
      if (!cfg || !cfg.levels.includes(hPa)) return null;
      const p = kind === 't' ? cfg.tVar : cfg.rhVar;
      if (!p) return null;
      const url = `${m.base}/${run.slice(8, 10)}/${m.dir(p)}/${cfg.file(run, leadH, hPa, p)}`;
      const r = await fetchSampledField(url, tier, { unit: kind === 't' ? KELVIN_TO_C : null });
      if (!r) return null;
      const lev = r.header?.level;
      if (lev != null && lev !== hPa * 100) {
        throw new Error(`${id}: ${url} trägt Fläche ${lev} Pa, erwartet ${hPa * 100} Pa`);
      }
      return r.grid;
    },

    /** Trägt diese Quelle überhaupt Profilfelder? Der Orchestrator fragt das, bevor
     *  er eine Stunde lang Level zieht. */
    hasProfile: !!m.profile,

    /** Wie viele Vollflächen das Profil benutzt — fürs Manifest, nicht für die Rechnung. */
    profileLevels: m.profile ? Math.max(3, m.profile.levelCount) : null,

    /**
     * Die vier Profilfelder für eine Vorhersagestunde (PD-B5).
     *
     * Die Halbflächenhöhen sind **zeitinvariant** — sie werden einmal je (Lauf, Stufe)
     * geholt und gehalten. Der teure Teil ist die Temperatur: `levelCount` Dateien à
     * ~0,95 MiB je Stunde.
     *
     * Fehlt auch nur EIN Level, gibt es kein Profil — `null` statt eines Profils aus
     * Löchern. Ein aus 12 statt 20 Leveln bestimmtes Γ sähe an keiner Stelle falsch
     * aus und wäre es doch.
     */
    async profile(run, leadH, tier) {
      const cfg = m.profile;
      if (!cfg) return null;
      const cells = tier.ny * tier.nx;
      const nl = Math.max(3, cfg.levelCount);
      const top = cfg.bottomLevel - nl + 1;               // z. B. 65 − 20 + 1 = 46

      // Halbflächen: von unten (bottom+1) nach oben (top) ⇒ Höhe aufsteigend.
      const hKey = `${run}|${tier.id}|${nl}`;
      // PD-F2a: das PROMISE cachen — unter Nebenläufigkeit holten sonst zwei Aufrufer die
      // 21 HHL-Felder doppelt (je 906 k Punkte), bevor der erste `set` kam.
      if (!halfCache.has(hKey)) {
        const p = (async () => {
          // PD-F2e: alle Halbflächen gleichzeitig holen, Ergebnisse PER INDEX in Levelordnung
          // (unten → oben) — jedes Level ist unabhängig, die Reihenfolge trägt die Rechnung.
          const levs = [];
          for (let lev = cfg.bottomLevel + 1; lev >= top; lev--) levs.push(lev);
          const rs = await Promise.all(levs.map((lev) => fetchSampledField(
            `${m.base}/${run.slice(8, 10)}/${cfg.halfVar}/${cfg.halfFile(run, lev)}`, tier)));
          return rs.length === nl + 1 && rs.every(Boolean) ? fullLevelHeights(rs.map((r) => r.grid), cells) : null;
        })();
        halfCache.set(hKey, p);
        p.catch(() => halfCache.delete(hKey));
      }
      const heights = await halfCache.get(hKey);
      if (!heights) return null;

      // Temperatur auf denselben Vollflächen, gleiche Reihenfolge (unten → oben) — PD-F2e: die
      // 20 Level gleichzeitig, per Index eingesammelt. Fehlt EIN Level, gibt es kein Profil.
      // Kelvin → °C an derselben Stelle wie bei t2m: die Ableitung ist gegen einen Versatz
      // unempfindlich, dTInv auch — aber ein Cube in gemischten Einheiten wäre eine Falle für
      // jeden späteren Leser.
      const levs = [];
      for (let lev = cfg.bottomLevel; lev >= top; lev--) levs.push(lev);
      const rs = await Promise.all(levs.map((lev) => fetchSampledField(
        `${m.base}/${run.slice(8, 10)}/${cfg.levelVar}/${cfg.file(run, leadH, lev)}`, tier, { unit: KELVIN_TO_C })));
      if (rs.some((r) => !r)) return null;
      return profileGrid(rs.map((r) => r.grid), heights, cells, PROFILE_PARAMS);
    },
  };
}

/**
 * E-EX-5: derselbe Adapter auf dem neuen Baum. Gleiche Größen, Druckflächen und Profilfelder wie oben; die Feldnamen stehen
 * im neuen Baum groß (`T_2M`, `HHL`), die Fläche im Pfad (`lvt1/100/lv1/<Pa>`, `lvt1/150/lv1/<n>`).
 */
function makeV1Adapter(id, m) {
  const P = (p) => p.toUpperCase();
  const slotH = m.runSlotH;
  const url = (run, step, p) => v1Url(m.v1model, P(p), run, step);

  /** Blockindex je Stufe — einmal gebaut, dann für alle Felder, Flächen und Schritte (Promise gecacht, PD-F2a). */
  const idxCache = new Map();
  function indexFor(run, tier) {
    if (idxCache.has(tier.id)) return idxCache.get(tier.id);
    const p = (async () => {
      const cells = await v1Cells(m.v1model, run, slotH);
      return cells ? buildUnstructuredBlockIndex(cells.lat, cells.lon, tier) : null;
    })();
    idxCache.set(tier.id, p);
    p.catch(() => idxCache.delete(tier.id));
    return p;
  }
  const idxSent = new Map();
  function idxKeyFor(tier, idx) {
    const key = `${id}|v1|${tier.id}`;
    if (!idxSent.has(key)) {
      const p = poolSetIndex(key, idx).then(() => key);
      idxSent.set(key, p);
      p.catch(() => idxSent.delete(key));
    }
    return idxSent.get(key);
  }
  async function sampled(u, tier, unit = null) {
    const idx = await indexFor(u.run, tier);
    if (!idx) return null;
    const idxKey = await idxKeyFor(tier, idx);
    return fetchSampledField(u.url, tier, { bz2: false, grid: 'unstructured', idxKey, unit });
  }

  return {
    id,
    family: 'dwd-regular',
    tree: 'v1',
    accumulated: DWD_ACCUMULATED,
    vars: Object.keys(m.params),

    async discoverRun(leadMax, nowMs = Date.now(), maxBack = 16) {
      for (let back = 0; back < maxBack; back++) {
        const run = runIdBack(nowMs, slotH, back);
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
      const r = await sampled({ run, url: url(run, leadH, p) }, tier, UNITS[varId] ?? null);
      return r ? r.grid : null;
    },

    async orography(run, tier) {
      const r = await sampled({ run, url: v1Url(m.v1model, P(m.orographyParam), run, 0) }, tier);
      return r ? r.grid : null;
    },

    /** AP17: ln-Blockmittel von z0 über alle Dreieckszellen je Cube-Zelle (wie ICON global / ICON-CH). */
    async roughness(run, tier) {
      if (!m.roughnessParam) return null;
      const cells = await v1Cells(m.v1model, run, slotH);
      if (!cells) return null;
      const f = await fetchGribField(url(run, 0, m.roughnessParam), { bz2: false });
      return f && f.values.length === cells.lat.length ? lnBlockMeanUnstructured(f.values, cells.lat, cells.lon, tier) : null;
    },

    pressureLevels: m.pressure ? m.pressure.levels : [],
    pressureHasRh: !!m.pressure?.rhVar,

    async pressureField(run, leadH, tier, hPa, kind) {
      const cfg = m.pressure;
      if (!cfg || !cfg.levels.includes(hPa)) return null;
      const p = kind === 't' ? cfg.tVar : cfg.rhVar;
      if (!p) return null;
      const u = v1Url(m.v1model, P(p), run, leadH, { pa: hPa * 100 });
      const r = await sampled({ run, url: u }, tier, kind === 't' ? KELVIN_TO_C : null);
      if (!r) return null;
      const lev = r.header?.level;
      if (lev != null && lev !== hPa * 100) throw new Error(`${id}: ${u} trägt Fläche ${lev} Pa, erwartet ${hPa * 100} Pa`);
      return r.grid;
    },

    hasProfile: !!m.profile,
    profileLevels: m.profile ? Math.max(3, m.profile.levelCount) : null,

    async profile(run, leadH, tier) {
      const cfg = m.profile;
      if (!cfg) return null;
      const cells = tier.ny * tier.nx;
      const nl = Math.max(3, cfg.levelCount);
      const top = cfg.bottomLevel - nl + 1;
      const hKey = `v1|${run}|${tier.id}|${nl}`;
      if (!halfCache.has(hKey)) {
        const p = (async () => {
          const levs = [];
          for (let lev = cfg.bottomLevel + 1; lev >= top; lev--) levs.push(lev);
          const rs = await Promise.all(levs.map((lev) => sampled({ run, url: v1Url(m.v1model, P(cfg.halfVar), run, 0, { ml: lev }) }, tier)));
          return rs.length === nl + 1 && rs.every(Boolean) ? fullLevelHeights(rs.map((r) => r.grid), cells) : null;
        })();
        halfCache.set(hKey, p);
        p.catch(() => halfCache.delete(hKey));
      }
      const heights = await halfCache.get(hKey);
      if (!heights) return null;
      const levs = [];
      for (let lev = cfg.bottomLevel; lev >= top; lev--) levs.push(lev);
      const rs = await Promise.all(levs.map((lev) => sampled({ run, url: v1Url(m.v1model, P(cfg.levelVar), run, leadH, { ml: lev }) }, tier, KELVIN_TO_C)));
      if (rs.some((r) => !r)) return null;
      return profileGrid(rs.map((r) => r.grid), heights, cells, PROFILE_PARAMS);
    },
  };
}
