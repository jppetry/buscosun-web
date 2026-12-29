/**
 * Phase BS — the dossier of a lake spot (`audit/seewetter-binnenseen.md`). A lake spot has no wave model, no official sea
 * weather report, no tide and no current: this component takes the place of `SeaReadout` for it and shows only what a
 * lake has — wind, gusts and band of buscosun Fusion, the estimated wind wave (our own computation), the official DWD
 * lake warning in its own words where the DWD issues one, the measurement of the station at the lake, water temperature
 * (measurement and model side by side, never mixed) and the level as information.
 *
 * Design (Command-Deck, skill `frontend-design`): one new mark, the FETCH ROSE — the lake as the wind sees it from this
 * spot, 36 spokes, the spoke the wind comes along drawn in petrol with its length in words. Everything else uses the
 * cards and the seam of the water temperature card that the page already has. No new colour, no motion.
 *
 * SN (`audit/seewetter-neu.md`): the cards are the details of the tiles of `SeaDossier.tsx`; nothing of them was dropped.
 */
import type { ReactNode } from 'react';
import type { SeaSpot } from './seaContract';
import type { SeaPoiObs } from './seaClient';
import type { SeaReadoutHour } from './SeaReadout';
import { WindChart, type SeaChartHour } from './SeaCharts';
import { MS_TO_KN, fmtWind, unitLabel, type SeaUnit } from './seaProfiles';
import { compass16, dateTime, dayShort, hh, hm } from './seaView';
import { BAND_LEGEND, BAND_NOTE, mostText } from './windBand';
import {
  ALPLAKES, BAFU_CREDIT, BAFU_PAGE, DWD_LAKE_WARN_CREDIT, LAKE_GUST_HINT_NOTE, LAKE_LINK_ONLY, LAKE_NO_WARNING, LAKE_VERDICT_OFF_NOTE, LAKE_WAVE_LABEL, lakeNoDirText,
  WSV_CREDIT, WSV_PAGE, lakeGustHintText, type LakeWaterObs, type SeaLake,
} from './seaLakes';
import { LAKE_WAVE_SOURCE } from './lakeWave';
import { fetchKm, fetchRose, lakeGustAhead, lakeWaveAt, lakeWaveMax } from './lakeView';
import type { LakeWarnState } from './lakeWarn';
import { visClassOfCode } from './seaContract';
import type { SeaTab } from './seaState';
import type { SeaBandHour } from './SeaBand';
import SeaDossier, { Facts, type SeaDossierNav, type SeaDossierTile } from './SeaDossier';
import { ChartKey, GlanceChart, ShoreSketch, Spark, SparkCells, type ChartSeries } from './SeaGlanceParts';
import { cap, dirWord, lakeSentence, whenText, waveTx } from './seaGlance';

export interface LakeWaterView {
  /** Measured water temperature at the WSV gauge of the lake: `none` = no station near the spot. */
  wtObs: { state: 'none' } | { state: 'loading' | 'missing'; name: string; km: number } | { state: 'ok'; name: string; km: number; obs: LakeWaterObs };
  /** Modelled water temperature of the spot's basin (Alplakes): `none` = the model has no such lake. */
  wtModel: { state: 'none' } | { state: 'loading' } | { state: 'missing'; why: string } | { state: 'ok'; c: number | null; builtAt: string; next: { lo: number; hi: number } | null };
  /** Level: `none` = no gauge with a clear licence at this lake. */
  level: { state: 'none' } | { state: 'loading' | 'missing'; net: 'wsv' | 'bafu'; name: string; km: number } | { state: 'ok'; net: 'wsv' | 'bafu'; name: string; km: number; obs: LakeWaterObs };
}

interface Props {
  spot: SeaSpot; lake: SeaLake | null;
  hour: SeaReadoutHour | null; hours: readonly SeaReadoutHour[]; chartHours: readonly SeaChartHour[];
  unit: SeaUnit; nowMs: number; noData: string | null;
  windName: string; computedAt: string | null;
  /** Side of the wind to the shore at the chosen hour, in words (`null` = no direction). */
  shore: string | null;
  poi: SeaPoiObs | null | 'loading';
  warn: LakeWarnState;
  water: LakeWaterView;
  /** Hours, choice of spot and profile, ways out (`SeaDossier.tsx`); `tab` opens the fold a link asks for. */
  nav: SeaDossierNav; tab: SeaTab;
  band?: ReactNode; sight?: ReactNode;
}

const NET_NAME: Record<string, string> = { dwd10: 'DWD', dwdDay: 'DWD', tawes: 'GeoSphere Austria (TAWES)', smn: 'MeteoSchweiz (SwissMetNet)', smnp: 'MeteoSchweiz' };
const LAND_NAME: Record<string, string> = { DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz', FR: 'Frankreich', IT: 'Italien', HU: 'Ungarn' };
const m1 = (x: number) => x.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const title = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);

/** The fetch rose: the distance over the water per wind direction, seen from the spot's water point. North is up. */
export function FetchRose({ fetch, windFrom, normal, size = 230, noDir = 'Windrichtung nicht bestimmt' }: { fetch: readonly number[]; windFrom: number | null; normal: number; size?: number; noDir?: string }) {
  const rose = fetchRose(fetch), c = size / 2, R = c - 26;
  const pt = (x: number, y: number) => `${(c + x * R).toFixed(1)},${(c - y * R).toFixed(1)}`;
  const poly = rose.pts.map((p) => pt(p.x, p.y)).join(' ');
  const along = windFrom == null ? null : (() => {
    const d = ((windFrom % 360) + 360) % 360 / 10, k = Math.floor(d), f = d - k;
    const m = fetch[k % 36] + (fetch[(k + 1) % 36] - fetch[k % 36]) * f, r = Math.sqrt(Math.max(0, m) / rose.max), a = (windFrom * Math.PI) / 180;
    return { m, x: Math.sin(a) * r, y: Math.cos(a) * r };
  })();
  const na = (normal * Math.PI) / 180;
  const label = along ? `Wind aus ${compass16(windFrom)}: ${fetchKm(along.m)} km über den See bis zum Spot. Längste Strecke ${fetchKm(rose.max)} km.` : `Keine Windrichtung für diese Stunde. Längste Strecke über den See ${fetchKm(rose.max)} km.`;
  return (
    <figure className="sw-lk-rose">
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={label}>
        <circle cx={c} cy={c} r={R} className="sw-lk-rose-ring" />
        <circle cx={c} cy={c} r={R * Math.SQRT1_2} className="sw-lk-rose-ring is-half" />
        <polygon points={poly} className="sw-lk-rose-water" />
        {rose.pts.map((p) => <line key={p.deg} x1={c} y1={c} x2={c + p.x * R} y2={c - p.y * R} className="sw-lk-rose-spoke" />)}
        <line x1={c} y1={c} x2={c + Math.sin(na) * R} y2={c - Math.cos(na) * R} className="sw-lk-rose-normal" />
        {along && <line x1={c + along.x * R} y1={c - along.y * R} x2={c} y2={c} className="sw-lk-rose-wind" />}
        {along && <circle cx={c + along.x * R} cy={c - along.y * R} r={4} className="sw-lk-rose-tip" />}
        <circle cx={c} cy={c} r={3.5} className="sw-lk-rose-spot" />
        <text x={c} y={13} textAnchor="middle" className="sw-lk-rose-n">N</text>
      </svg>
      <figcaption>
        <strong>{along ? `${fetchKm(along.m)} km Wasser in Windrichtung` : noDir}</strong>
        <span>Fläche = Strecke über den See je Windrichtung, vom Spot aus gesehen (Rand = {fetchKm(rose.max)} km, halber Ring = ein Viertel davon). Gestrichelt: wohin das Ufer zeigt.</span>
      </figcaption>
    </figure>
  );
}

function WarnCard({ warn, lake, nowMs }: { warn: LakeWarnState; lake: SeaLake | null; nowMs: number }) {
  const services = (lake?.service ?? []).map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.name}</a>);
  if (warn.kind === 'alerts') {
    return (
      <>
        {warn.alerts.map((a) => (
          <section key={a.id} className="sw-card is-warn sw-lk-warn" aria-label="Amtliche Warnung des Deutschen Wetterdienstes">
            <div className="sw-card-head"><span className="sw-lk-kind is-official">Amtliche Warnung des Deutschen Wetterdienstes, im Wortlaut</span><span className="sw-unit">{a.area}</span></div>
            <h4 className="sw-ar-title">{a.headline || a.event}</h4>
            <p className="sw-lk-when">{a.active ? 'gilt' : 'angekündigt'} {a.onsetMs != null ? `ab ${dateTime(a.onsetMs)} Uhr` : ''}{a.expiresMs != null ? ` bis ${dateTime(a.expiresMs)} Uhr` : ' ohne angegebenes Ende, bis zur Aufhebung'}</p>
            {a.description && <p className="sw-official">{a.description}</p>}
            {a.instruction && <p className="sw-official">{a.instruction}</p>}
            <p className="sw-official-meta">{a.sender || 'Deutscher Wetterdienst'}{a.sentMs != null ? `, ausgegeben ${dateTime(a.sentMs)} Uhr` : ''}. {DWD_LAKE_WARN_CREDIT}.</p>
          </section>
        ))}
      </>
    );
  }
  if (warn.kind === 'clear') {
    const cell = lake?.warncells.find((c) => c.id === warn.cell)?.name ?? 'diesen See';
    return (
      <section className="sw-card sw-ar-card sw-lk-warn" aria-label="Amtlicher Warnstatus">
        <div className="sw-card-head"><span className="sw-lk-kind is-official">Amtlicher Warnstatus</span><span className="sw-unit">Deutscher Wetterdienst</span></div>
        <h4 className="sw-ar-title">Keine Warnung für „{cell}“ in der Warndatei</h4>
        <p className="sw-note">Der Deutsche Wetterdienst gibt für dieses Gebiet Warnungen für Binnenseen heraus{warn.publishedMs != null ? `; die Datei von ${hm(warn.publishedMs)} Uhr nennt es nicht` : ''}. Erscheint eine, steht sie hier im Wortlaut. {services.length ? <>Verbindlich: {services.reduce<ReactNode[]>((acc, x, i) => (i ? [...acc, ', ', x] : [x]), [])}.</> : null}</p>
      </section>
    );
  }
  if (warn.kind === 'loading' || warn.kind === 'error') {
    return (
      <section className="sw-card sw-ar-card sw-lk-warn" aria-label="Amtlicher Warnstatus">
        <div className="sw-card-head"><span className="sw-lk-kind is-official">Amtlicher Warnstatus</span><span className="sw-unit">Deutscher Wetterdienst</span></div>
        <h4 className="sw-ar-title">{warn.kind === 'loading' ? 'Warndatei lädt' : 'Warnstatus nicht lesbar'}</h4>
        {warn.kind === 'error' && <p className="sw-note">{warn.why} {services.length ? <>Bitte direkt nachsehen: {services.reduce<ReactNode[]>((acc, x, i) => (i ? [...acc, ', ', x] : [x]), [])}.</> : null}</p>}
      </section>
    );
  }
  void nowMs;
  return (
    <section className="sw-card sw-ar-card sw-dk-nowarn sw-lk-warn" aria-label={LAKE_NO_WARNING}>
      <div className="sw-card-head"><span className="sw-lk-kind">Warnstatus</span><span className="sw-unit">{lake?.name ?? 'See'}</span></div>
      <h4 className="sw-ar-title">{LAKE_NO_WARNING}</h4>
      <p className="sw-note">Für diesen See liegt uns keine amtliche Warnung in maschinenlesbarer Form mit geklärter Lizenz vor. Das heißt nicht, dass es keine Warnung gibt. Zuständig: {services.length ? services.reduce<ReactNode[]>((acc, x, i) => (i ? [...acc, ', ', x] : [x]), []) : 'der Wetterdienst des Landes'}.</p>
    </section>
  );
}

export default function SeaLakeReadout(p: Props) {
  const s = p.spot, l = s.lake!, h = p.hour;
  const wave = h ? lakeWaveAt(l, h.windMs, h.windDir) : null;
  const waveMax = lakeWaveMax(l, p.hours);
  const gust = lakeGustAhead(p.hours, p.nowMs);
  const windMost = h ? mostText(h.windQ, p.unit) : null, gustMost = h ? mostText(h.gustQ, p.unit) : null;
  const hasBand = p.chartHours.some((c) => c.windBand || c.gustBand);
  const st = l.stations.wind;
  const lands = (p.lake?.lands ?? [l.land]).map((x) => LAND_NAME[x] ?? x).join(', ');
  const linkOnly = LAKE_LINK_ONLY.filter((x) => x.lakes.includes(l.id));
  const w = p.water;

  const gustHint = gust && (
    <p className="sw-lk-gust" role="note">
      <strong>{lakeGustHintText(gust.cls)}</strong> {gust.t <= p.nowMs + 3_600_000 ? 'in dieser Stunde' : `ab ${dayShort(gust.t)} ${hh(gust.t)} Uhr`} am Spot ({LAKE_GUST_HINT_NOTE}).
    </p>
  );

  const times = p.nav.hours.map((x) => x.t), sel = p.nav.sel, u = unitLabel(p.unit), none = <p><strong>Keine Daten.</strong> {p.noData ?? 'Für diese Stunde liegen keine Werte vor.'}</p>;
  const inUnit = (ms: number | null) => (ms == null ? null : p.unit === 'kmh' ? ms * 3.6 : ms * MS_TO_KN), axisU = p.unit === 'kmh' ? 'km/h' : 'kn';
  const windS: ChartSeries[] = [{ v: p.nav.hours.map((x) => inUnit(x.windMs)), c: '#0F6A78', name: `Wind in ${axisU}` }, { v: p.nav.hours.map((x) => inUnit(x.gustMs)), c: '#0A4853', name: `Böen in ${axisU}` }];
  const waves = p.nav.hours.map((x) => { const q = lakeWaveAt(l, x.windMs, x.windDir); return q ? q.hsM : null; });
  const topGust = p.nav.hours.reduce<SeaBandHour | null>((m, x) => (x.gustMs != null && x.gustMs > (m?.gustMs ?? -1) ? x : m), null);
  const windChart = <><GlanceChart series={windS} times={times} sel={sel} nowMs={p.nowMs} onPick={p.nav.onPick} min={0} area label="Wind und Böen über die Stunden der Vorhersage" fmt={(v) => String(Math.round(v))} /><ChartKey series={windS} /></>;
  const measured: readonly [string, ReactNode, ReactNode?] | null = !st ? ['An Land gemessen', 'keine Station in der Nähe', 'keine liefernde Station bis 25 km auf Höhe des Sees']
    : p.poi === 'loading' ? ['An Land gemessen', 'lädt …']
      : p.poi ? ['An Land gemessen', `${fmtWind(p.poi.ffMs, p.unit)} ${u}, Böen ${fmtWind(p.poi.fxMs, p.unit)} ${u}`, `aus ${compass16(p.poi.ddDeg)}, ${hm(p.poi.t)} Uhr, ${NET_NAME[st.net] ?? st.net}, Station ${title(st.name)}, ${m1(st.km)} km vom Spot${st.dElevM ? `, ${Math.abs(st.dElevM)} m ${st.dElevM > 0 ? 'über' : 'unter'} dem See` : ''} (10-min-Mittel, Böe der letzten 10 Minuten), an Land, nicht auf dem Wasser`]
        : ['An Land gemessen', 'keine Messung', `${title(st.name)}, ${m1(st.km)} km: kein Wert der letzten 90 Minuten`];
  const windNote = <p className="sd-fine">Wind {p.windName} am Wasserpunkt {Math.round(l.pt.km * 1000)} m vor dem Ufer{p.computedAt ? `, gerechnet ${hm(Date.parse(p.computedAt))} Uhr` : ''}, auf Höhe des Seespiegels{l.fusion.note ? ` (${l.fusion.note})` : ''}.{(windMost || gustMost) && <span className="sw-su-note"> {BAND_NOTE}</span>}</p>;
  const shoreNode = h && <ShoreSketch normal={s.normal} windFrom={h.windDir} text={h.windMs == null ? 'Keine Winddaten für diese Stunde' : h.windDir == null ? lakeNoDirText(h.windMs) : p.shore ? `Wind weht ${p.shore}` : 'Keine Windrichtung'} label={`Wind aus ${compass16(h.windDir)}, Ufer zeigt nach ${compass16(s.normal)}`} />;
  const waveBox = h && (
    <div className="sw-lk-wavebox">
      <FetchRose fetch={l.fetch} windFrom={h.windMs == null ? null : h.windDir} normal={s.normal} noDir={h.windMs == null ? undefined : lakeNoDirText(h.windMs)} />
      <div className="sw-lk-wavetx">
        <p><strong>Die Windwelle ist geschätzt, nicht gemessen und nicht amtlich.</strong> Gerechnet aus dem Wind von buscosun Fusion, der Strecke über den See in Windrichtung und der mittleren Tiefe des Sees ({l.depthM.toLocaleString('de-DE')} m), für anhaltenden Wind. Hat der Wind gerade erst aufgefrischt, ist die Welle niedriger. Keine Dünung, keine Brandung am Ufer.</p>
        {waveMax && <p>Höchste Schätzung bis {dayShort(p.hours[p.hours.length - 1].t)} {hh(p.hours[p.hours.length - 1].t)} Uhr: {waveMax.wave.upper ? 'bis ' : ''}{m1(waveMax.wave.hsM)} m am {dayShort(waveMax.t)} um {hh(waveMax.t)} Uhr.</p>}
        <p className="sw-lk-src">Verfahren: <a href={LAKE_WAVE_SOURCE.url} target="_blank" rel="noreferrer">{LAKE_WAVE_SOURCE.title}</a>, Gleichungen {LAKE_WAVE_SOURCE.equations}.</p>
      </div>
    </div>
  );

  const chart = !p.noData && p.chartHours.length > 1 && (
    <section className="sw-card sw-chartpanel" aria-label="Verlauf Wind">
      <header className="sw-chartpanel-h">
        <div><span className="sw-tile-h"><span>Verlauf</span><em>bis {dayShort(p.chartHours[p.chartHours.length - 1].t)} {hh(p.chartHours[p.chartHours.length - 1].t)} Uhr</em></span><span className="sw-unit">Wind {p.windName}</span></div>
        <div className="sw-chartpanel-leg">
          <span><i style={{ background: '#2C2A26' }} />Wind</span><span><i className="is-band" />Böen-Band</span>
          {hasBand && <span className="sw-su-leg" title={BAND_NOTE}><i className="is-most is-wind" /><i className="is-most is-gust" />Wind und Böen meist ({BAND_LEGEND})</span>}
        </div>
      </header>
      <div className="sw-chartpanel-p"><span className="sw-chartpanel-l">Wind in kn</span><WindChart hours={p.chartHours} selMs={h?.t ?? p.chartHours[0].t} limitKn={null} limitLabel="" big /></div>
    </section>
  );

  const waterCard = (
    <section className="sw-card sw-wt sw-lk-water" aria-label="Wassertemperatur">
      <div className="sw-wt-pair">
        <div className="sw-wt-half">
          <span className="sw-wt-kind">Gemessen</span>
          {w.wtObs.state === 'ok' ? <span className="sw-wt-val">{m1(w.wtObs.obs.value)}<span>°C</span></span>
            : <span className="sw-wt-val is-text">{w.wtObs.state === 'none' ? 'keine Station in der Nähe' : w.wtObs.state === 'loading' ? 'lädt' : 'keine Messung'}</span>}
          {w.wtObs.state === 'none' ? <p className="sw-wt-where">Am See misst keine Station mit geklärter Lizenz die Wassertemperatur. Das Modell steht nicht an ihrer Stelle.</p>
            : <p className="sw-wt-where">WSV-Pegel {w.wtObs.name}, {m1(w.wtObs.km)} km vom Spot{w.wtObs.state === 'ok' ? `, gemessen ${hm(w.wtObs.obs.t)} Uhr` : w.wtObs.state === 'missing' ? ': kein Wert der letzten drei Stunden' : ''}</p>}
          {w.wtObs.state !== 'none' && <p className="sw-wt-src">{WSV_CREDIT}</p>}
        </div>
        <div className="sw-wt-half is-model">
          <span className="sw-wt-kind">Modell</span>
          {w.wtModel.state === 'ok' && w.wtModel.c != null ? <span className="sw-wt-val">{m1(w.wtModel.c)}<span>°C</span></span>
            : <span className="sw-wt-val is-text">{w.wtModel.state === 'none' ? 'kein Modell für diesen See' : w.wtModel.state === 'loading' ? 'lädt' : 'keine Daten'}</span>}
          {w.wtModel.state === 'ok' && <p className="sw-wt-where">Für das ganze Becken in 1 m Tiefe gerechnet, kein Wert am Ufer. {w.wtModel.c == null ? 'Für die gewählte Stunde trägt die Rechnung keinen Wert. ' : ''}{w.wtModel.next ? `In den nächsten Tagen ${m1(w.wtModel.next.lo)} bis ${m1(w.wtModel.next.hi)} °C.` : ''}</p>}
          {w.wtModel.state === 'missing' && <p className="sw-wt-where">{w.wtModel.why}</p>}
          {w.wtModel.state === 'none' && <p className="sw-wt-where">Das Seenmodell Alplakes rechnet diesen See nicht.</p>}
          {w.wtModel.state !== 'none' && <p className="sw-wt-src"><a href={ALPLAKES.page} target="_blank" rel="noreferrer">{ALPLAKES.model}</a>, <a href={ALPLAKES.licenceUrl} target="_blank" rel="noreferrer">{ALPLAKES.licence}</a>, eigene Darstellung{w.wtModel.state === 'ok' ? `, Stand ${dateTime(Date.parse(w.wtModel.builtAt))} Uhr` : ''}</p>}
        </div>
      </div>
    </section>
  );
  const levelCard = (
    <section className="sw-card sw-lk-level" aria-label="Wasserstand">
      <span className="sw-wt-kind">Wasserstand, zur Auskunft</span>
      {w.level.state === 'none' ? <p className="sw-lk-levelv is-text">kein Pegel mit geklärter Lizenz an diesem See</p>
        : w.level.state === 'ok' ? <p className="sw-lk-levelv">{w.level.net === 'wsv' ? `${Math.round(w.level.obs.value)} cm über Pegelnull` : `${w.level.obs.value.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m ü. M.`}</p>
          : <p className="sw-lk-levelv is-text">{w.level.state === 'loading' ? 'lädt' : 'keine Messung'}</p>}
      {w.level.state !== 'none' && <p className="sw-wt-where">{w.level.net === 'wsv' ? 'WSV-Pegel' : 'BAFU-Station'} {w.level.name}, {m1(w.level.km)} km vom Spot{w.level.state === 'ok' ? `, gemessen ${hm(w.level.obs.t)} Uhr` : w.level.state === 'missing' ? ': kein Wert der letzten drei Stunden' : ''}. Ein See hat keinen Gezeitenverlauf: gezeigt wird nur der gemessene Stand, keine Vorhersage.</p>}
      {w.level.state !== 'none' && <p className="sw-wt-src">{w.level.net === 'wsv' ? <a href={WSV_PAGE} target="_blank" rel="noreferrer">{WSV_CREDIT}</a> : <a href={BAFU_PAGE} target="_blank" rel="noreferrer">{BAFU_CREDIT}</a>}</p>}
      {linkOnly.length > 0 && <p className="sw-note">Nur verlinkt, nicht eingebunden (kein dokumentierter Abruf oder keine geklärte Lizenz): {linkOnly.map((x, i) => <span key={x.url}>{i ? ', ' : ''}<a href={x.url} target="_blank" rel="noreferrer">{x.name}</a> ({x.what})</span>)}.</p>}
    </section>
  );

  const sources = (
    <section className="sw-card sw-lk-sources" aria-label="Quellen dieses Sees">
      <ul>
        <li><strong>Wind, Böen, Spanne, Hinweise</strong> buscosun Fusion auf dem Punkt-Cube, am Wasserpunkt des Spots, auf Höhe des Seespiegels ({Math.round(l.elevM)} m), mit den Landesparametern für {LAND_NAME[l.fusion.country]}.</li>
        <li><strong>Windwelle</strong> eigene Schätzung nach dem {LAKE_WAVE_SOURCE.title} ({LAKE_WAVE_SOURCE.by}); Fetch aus dem Umriss, mittlere Tiefe aus <a href={l.depthFrom} target="_blank" rel="noreferrer">der genannten Quelle</a>.</li>
        <li><strong>Umriss des Sees</strong> {p.lake?.outline.credit ?? '–'}</li>
        <li><strong>Warnungen</strong> {l.warncell ? `${DWD_LAKE_WARN_CREDIT}; Warnzelle „${l.warncell.name}“` : 'keine amtliche Quelle im Datenbestand, nur der Link zum zuständigen Dienst'}</li>
        {st && <li><strong>Messung Wind</strong> {NET_NAME[st.net] ?? st.net}, Station {title(st.name)}, über den Datenspeicher von buscosun (obs/v1)</li>}
        {w.wtObs.state !== 'none' && <li><strong>Wassertemperatur gemessen</strong> {WSV_CREDIT}</li>}
        {w.wtModel.state !== 'none' && <li><strong>Wassertemperatur Modell</strong> {ALPLAKES.credit}</li>}
        {w.level.state !== 'none' && <li><strong>Wasserstand</strong> {w.level.net === 'wsv' ? WSV_CREDIT : BAFU_CREDIT}</li>}
      </ul>
    </section>
  );
  const disclaimer = <p className="sw-disclaimer">Kein amtliches Warnprodukt. Die Schätzung der Windwelle und der Böenhinweis ersetzen keine amtliche Warnung und keine eigene Beobachtung; die Entscheidung bleibt bei dir.</p>;

  const T = w.wtObs.state === 'ok' ? w.wtObs.obs.value : w.wtModel.state === 'ok' ? w.wtModel.c : null;
  const vis = visClassOfCode(h?.vis), conv = h?.conv ?? null, nextConv = p.nav.hours.findIndex((x, i) => i >= sel && (x.conv ?? 0) > 0);
  const tiles: SeaDossierTile[] = [
    {
      id: 'wind', label: 'Wind', value: h?.windMs == null ? '–' : `${fmtWind(h.windMs, p.unit)} ${u}`,
      context: h?.windMs == null ? 'für diese Stunde nicht berechnet' : h.windDir == null ? lakeNoDirText(h.windMs) : `aus ${dirWord(h.windDir)}${p.shore ? `, ${p.shore}` : ''}`,
      spark: <Spark v={windS[0].v} sel={sel} />,
      detail: !h || p.noData ? none : <>
        <div className="sd-two"><div><h3>Mittel und Böen</h3>{windChart}</div>{shoreNode}</div>
        <Facts rows={[['Gewählte Stunde', `${fmtWind(h.windMs, p.unit)} ${u}${h.windDir == null ? '' : ` aus ${compass16(h.windDir)} (${Math.round(h.windDir)}°)`}`, windMost ? `${windMost} · ${BAND_LEGEND}` : null], topGust && ['Stärkste Böen', `${fmtWind(topGust.gustMs, p.unit)} ${u}`, whenText(topGust.t, p.nowMs)], measured]} />
        {gustHint}{windNote}
      </>,
    },
    {
      id: 'boe', label: 'Böen', value: h?.gustMs == null ? '–' : `${fmtWind(h.gustMs, p.unit)} ${u}`,
      context: h?.gustMs != null && h.windMs != null ? `${fmtWind(h.gustMs - h.windMs, p.unit === 'bft' ? 'kn' : p.unit)} ${p.unit === 'bft' ? 'kn' : u} über dem Mittel` : 'für diese Stunde nicht berechnet',
      spark: <Spark v={windS[1].v} sel={sel} color="#0A4853" />,
      detail: !h || p.noData ? none : <>
        <h3>Mittel und Böen</h3>{windChart}
        <Facts rows={[['Böen', h.gustMs == null ? '–' : `${fmtWind(h.gustMs, p.unit)} ${u}`, gustMost ? `${gustMost} · ${BAND_LEGEND}` : null], topGust && ['Stärkste Böen', `${fmtWind(topGust.gustMs, p.unit)} ${u}`, whenText(topGust.t, p.nowMs)], measured]} />
        {gustHint}{windNote}
      </>,
    },
    {
      id: 'welle', label: 'Geschätzte Windwelle', value: wave ? `${wave.upper ? 'bis ' : ''}${waveTx(wave.hsM)}` : '–',
      context: !wave ? 'ohne Wind keine Schätzung' : wave.upper ? 'höchstens, eigene Rechnung' : `Periode ${m1(wave.periodS)} s, eigene Rechnung`,
      spark: <Spark v={waves} sel={sel} />,
      detail: !h || p.noData ? none : <>
        <h3>{cap(LAKE_WAVE_LABEL)} in m</h3>
        <GlanceChart series={[{ v: waves, c: '#0F6A78', name: 'Windwelle' }]} times={times} sel={sel} nowMs={p.nowMs} onPick={p.nav.onPick} min={0} height={150} label="Geschätzte Windwelle über die Stunden der Vorhersage" fmt={(x) => m1(x)} />
        {wave && <p className="sd-fine">{wave.upper ? `Höchstens, über die längste Strecke von ${fetchKm(wave.fetchM)} km gerechnet: ${lakeNoDirText(h.windMs)}.` : `Periode ${m1(wave.periodS)} s bei ${fetchKm(wave.fetchM)} km Wasser in Windrichtung.`}</p>}
        {waveBox}
      </>,
    },
    {
      id: 'stand', label: 'Wasserstand', value: w.level.state !== 'ok' ? '–' : w.level.net === 'wsv' ? `${Math.round(w.level.obs.value)} cm` : `${w.level.obs.value.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`,
      context: w.level.state === 'ok' ? `gemessen, ${w.level.net === 'wsv' ? 'über Pegelnull' : 'ü. M.'}` : w.level.state === 'none' ? 'kein Pegel mit geklärter Lizenz' : w.level.state === 'loading' ? 'lädt' : 'keine Messung', spark: null, detail: levelCard,
    },
    {
      id: 'temp', label: 'Wassertemperatur', value: T == null ? '–' : `${m1(T)} °C`,
      context: w.wtObs.state === 'ok' ? `gemessen ${hm(w.wtObs.obs.t)} Uhr` : T != null ? 'Modell, in 1 m Tiefe' : w.wtObs.state === 'loading' || w.wtModel.state === 'loading' ? 'lädt' : 'keine Daten', spark: null, detail: waterCard,
    },
    {
      id: 'sicht', label: 'Sicht', value: vis == null ? '–' : vis === 'gut' ? 'gut' : vis === 'nebel' ? 'Nebel möglich' : 'eingeschränkt',
      context: vis == null ? 'kein Hinweis für diese Stunde' : vis === 'eingeschraenkt' ? 'möglich, Hinweis aus dem Modell' : 'Hinweis aus dem Modell',
      spark: <SparkCells v={p.nav.hours.map((x) => { const c = visClassOfCode(x.vis); return c == null ? null : c === 'gut' ? 0 : c === 'nebel' ? 2 : 1; })} sel={sel} colors={['#BFDDE1', '#A9A48F', '#5F6A6A']} />, detail: p.sight ?? none,
    },
    {
      id: 'gewitter', label: 'Schauer und Gewitter', value: conv == null ? '–' : conv === 0 ? 'kein Hinweis' : conv === 1 ? 'Schauer möglich' : 'Gewitter möglich',
      context: conv == null ? 'reicht nicht bis zu dieser Stunde' : conv > 0 ? 'Hinweis, keine Warnung' : nextConv > sel ? `${p.nav.hours[nextConv].conv === 2 ? 'Gewitter' : 'Schauer'} möglich ab ${dayShort(times[nextConv])} ${hh(times[nextConv])} Uhr` : 'auch danach keiner',
      spark: <SparkCells v={p.nav.hours.map((x) => x.conv)} sel={sel} colors={['#E9E1CD', '#D99B2B', '#8A3216']} />, detail: p.sight ?? none,
    },
  ];
  const first = p.warn.kind === 'alerts' ? p.warn.alerts[0] : null;
  return (
    <SeaDossier spot={s} nav={p.nav} tiles={tiles} disclaimer={disclaimer}
      sub={<>{p.lake?.name ?? 'See'}, {lands}, Seespiegel {Math.round(l.elevM)} m ü. M., mittlere Tiefe {l.depthM.toLocaleString('de-DE')} m. Ufer zeigt nach {compass16(s.normal)} ({s.normal}°).</>}
      lead={p.noData ? `Keine Daten. ${p.noData}` : `${lakeSentence(p.nav.hours, p.unit, p.nowMs)}${gust ? ` ${lakeGustHintText(gust.cls)} ${gust.t <= p.nowMs + 3_600_000 ? 'in dieser Stunde' : `ab ${dayShort(gust.t)} ${hh(gust.t)} Uhr`}.` : ''}`}
      official={first ? { title: 'Amtliche Warnung', text: `${first.headline || first.event}${first.expiresMs != null ? `, bis ${dateTime(first.expiresMs)} Uhr` : ''}`, fold: 'sw-sec-seegebiet' } : null}
      note={<p className="sd-fine">{LAKE_VERDICT_OFF_NOTE}</p>}
      openFold={p.tab === 'gebiet' ? 'sw-sec-seegebiet' : p.tab === 'quellen' ? 'sw-sec-quellen' : null}
      folds={[
        { id: 'sw-sec-seegebiet', title: 'Amtlich: Warnungen für diesen See', body: <div className="sw-lk"><WarnCard warn={p.warn} lake={p.lake} nowMs={p.nowMs} /></div> },
        { id: 'sw-sec-verlauf', title: 'Verlauf und Stundenband: alle Werte', body: <>{chart}{p.band}</> },
        { id: 'sw-sec-quellen', title: 'Quellen dieses Sees', body: <div className="sw-lk">{sources}</div> },
      ]} />
  );
}
