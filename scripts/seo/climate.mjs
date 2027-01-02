/**
 * Ortsseiten v2 — Klimatologie und Sonnenzeiten (SEO/GEO 2026, Etappe E8). Build-only.
 *
 * Bisher trugen die 138 Ortsseiten nur ableitbare Standort-Fakten und ein 138× wortgleiches
 * Description-Muster. Dieses Modul ergänzt zwei Blöcke, die **zeitlos gültig** sind und damit
 * Jans Regel „keine Live-Zahlen auf statischen Seiten" nicht verletzen:
 *
 *  1. **Klimatologie** aus `public/climaGrid.json` (178 DWD-/Meteostat-Stationen, 1995–2024,
 *     Fourier-Koeffizienten). Gerechnet wird mit DERSELBEN Klasse wie in der App
 *     (`src/ml/climaField.ts`, k-NN über die 3 nächsten Stationen, IDW, Höhenkorrektur mit
 *     6,5 K/km) — kein zweiter Rechenweg, der driften kann. Ausgewiesen wird das Ergebnis als
 *     Schätzung aus Stationsdaten, nicht als Messreihe des Ortes; die Entfernung zur nächsten
 *     Station steht dabei, weil sie die Belastbarkeit bestimmt.
 *  2. **Sonnenzeiten** je Monat (15.) aus `src/photo/sun.ts` — reine Astronomie, gültig für
 *     jedes Jahr bis auf wenige Minuten.
 *
 * Zeitzonen-Falle: Die Ortsseiten entstehen im Netlify-Build, dessen Uhr auf UTC steht, während
 * die Zeiten für DACH-Leser in mitteleuropäischer Zeit gelten müssen. Beides wird hier explizit
 * an `Europe/Berlin` verankert (Tagesgrenze UND Formatierung) statt an der Systemzeit — sonst
 * wären alle Zeiten lokal richtig und in Produktion um ein bis zwei Stunden falsch.
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ClimaField } from '../../src/ml/climaField.ts';
import { sunAltitudeDeg } from '../../src/photo/sun.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Datum der letzten inhaltlichen Änderung dieses Bausteins (Sitemap-lastmod der Ortsseiten). */
export const CLIMATE_UPDATED = '2026-09-05';

/** Referenzjahr der Sonnenzeiten — die Werte ändern sich von Jahr zu Jahr nur um Minuten. */
export const SUN_REFERENCE_YEAR = 2026;

const grid = JSON.parse(readFileSync(join(ROOT, 'public', 'climaGrid.json'), 'utf8'));
const field = new ClimaField(grid);

export const CLIMA_YEARS = grid.meta.years; // [1995, 2024]
export const CLIMA_STATION_COUNT = grid.meta.stationCount;

export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

/** Tag des Jahres für den 15. eines Monats (Nicht-Schaltjahr — der Unterschied liegt unter einem Tag). */
function doyOf(monthIndex) {
  const cum = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  return cum[monthIndex] + 15;
}


/**
 * Monatliche Klimatologie für einen Ort: mittleres Tagesmaximum und -minimum sowie die
 * klimatologische Regenwahrscheinlichkeit, jeweils am 15. des Monats.
 */
export function monthlyClimate(place) {
  const rows = [];
  let nearestKm = Infinity;
  for (let m = 0; m < 12; m++) {
    const s = field.sample(place.lat, place.lon, doyOf(m), place.ele);
    nearestKm = Math.min(nearestKm, s.nearestKm);
    rows.push({
      month: MONTHS[m],
      short: MONTH_SHORT[m],
      tmax: s.tempMean + s.diurnalAmp,
      tmin: s.tempMean - s.diurnalAmp,
      tmean: s.tempMean,
      wetPct: Math.round(s.wetProb * 100),
    });
  }
  return { rows, nearestKm };
}

// --- Sonnenzeiten, verankert an Europe/Berlin -------------------------------

const TZ = 'Europe/Berlin';
const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, hour12: false,
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});
const clockFmt = new Intl.DateTimeFormat('de-DE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

/** Abstand der Ortszeit zur UTC an einem Zeitpunkt (ms) — kennt Sommerzeit. */
function berlinOffsetMs(utcMs) {
  const p = partsFmt.formatToParts(new Date(utcMs));
  const get = (t) => Number(p.find((x) => x.type === t).value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
  return asUtc - utcMs;
}

/** Mitternacht Ortszeit als absoluter Zeitpunkt (zwei Durchläufe wegen der Zeitumstellung). */
function berlinMidnight(year, monthIndex, day) {
  const wall = Date.UTC(year, monthIndex, day);
  let t = wall - berlinOffsetMs(wall);
  t = wall - berlinOffsetMs(t);
  return t;
}

const clock = (ms) => (ms == null ? null : clockFmt.format(new Date(ms)));

/** Minutengenaue Übergänge der Sonnenhöhe über einen ganzen Ortstag (Standard: der 15. des Monats). */
export function sunDay(place, monthIndex, day = 15) {
  const start = berlinMidnight(SUN_REFERENCE_YEAR, monthIndex, day);
  const N = 1440;
  const alt = new Array(N + 1);
  let maxIdx = 0;
  for (let i = 0; i <= N; i++) {
    alt[i] = sunAltitudeDeg(new Date(start + i * 60_000), place.lat, place.lon);
    if (alt[i] > alt[maxIdx]) maxIdx = i;
  }
  const at = (i) => start + i * 60_000;
  /** Erster Übergang durch `level` im Bereich [from,to) — steigend oder fallend. */
  const cross = (from, to, level, rising) => {
    for (let i = from; i < to; i++) {
      const a0 = alt[i], a1 = alt[i + 1];
      if (rising && a0 < level && a1 >= level) return at(i + (level - a0) / (a1 - a0));
      if (!rising && a0 >= level && a1 < level) return at(i + (level - a0) / (a1 - a0));
    }
    return null;
  };
  const HORIZON = -0.833, GOLD_HI = 6, GOLD_LO = -4, BLUE_LO = -6;
  const sunrise = cross(0, maxIdx, HORIZON, true);
  const sunset = cross(maxIdx, N, HORIZON, false);
  const goldenEveningStart = cross(maxIdx, N, GOLD_HI, false);
  const goldenEveningEnd = cross(maxIdx, N, GOLD_LO, false);
  const blueEveningEnd = cross(maxIdx, N, BLUE_LO, false);
  const dayMin = sunrise != null && sunset != null ? Math.round((sunset - sunrise) / 60_000) : null;
  return {
    month: MONTHS[monthIndex],
    short: MONTH_SHORT[monthIndex],
    sunrise: clock(sunrise), sunset: clock(sunset),
    goldenEvening: goldenEveningStart != null && goldenEveningEnd != null ? `${clock(goldenEveningStart)}–${clock(goldenEveningEnd)}` : null,
    blueEvening: goldenEveningEnd != null && blueEveningEnd != null ? `${clock(goldenEveningEnd)}–${clock(blueEveningEnd)}` : null,
    dayLength: dayMin == null ? null : `${Math.floor(dayMin / 60)}:${String(dayMin % 60).padStart(2, '0')} h`,
    dayMinutes: dayMin,
    noonAltitude: Math.round(alt[maxIdx] * 10) / 10,
  };
}

export function monthlySun(place) {
  return MONTHS.map((_, m) => sunDay(place, m));
}
