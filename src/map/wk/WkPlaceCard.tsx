/** Everything about the chosen place: now, the next two hours, six values (each opens its map), official warnings word for word. */
import type { ReactNode } from 'react';
import type { WarnFeatureProperties } from '../../warnings/warnField';
import { WK_MAPS, WK_SCALES, de, type WkId } from './wkMaps';
import { dirWord, gustWord, rainText, rainWord, skyOf, type PointNow } from './wkPoint';
import { ParamGlyph, UiGlyph, WxGlyph, type ParamIcon } from './wkIcons';

export interface PlaceWarning { p: WarnFeatureProperties; active: boolean }
export interface PlaceCardProps {
  name: string;
  sub: string;
  saved: boolean;
  minutes: number;
  maxMinutes: number;
  point: (minutes: number) => PointNow;
  hhmm: (minutes: number) => string;
  current: WkId | null;
  warnings: PlaceWarning[];
  /** Countries whose warnings are missing, `null` = still loading. */
  warnGap: 'laden' | 'fehlt' | null;
  exampleOn: boolean;
  onMinutes: (m: number) => void;
  onMap: (id: WkId) => void;
  onSave: () => void;
  onClose: () => void;
  onForecast?: () => void;
}

const upper = (s: string) => s[0].toUpperCase() + s.slice(1);
const temp = WK_SCALES.temp.format;

/** "heute 18:00", "Do, 31.12. 06:00" */
function when(ms: number): string {
  const d = new Date(ms), t = new Date();
  const clock = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return `${d.toDateString() === t.toDateString() ? 'heute' : d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })} ${clock}`;
}

export default function WkPlaceCard(c: PlaceCardProps) {
  const q = c.point(c.minutes), sky = skyOf(q), wet = q.rain != null && q.rain >= 0.1;
  const tile = (icon: ParamIcon, id: WkId, name: string, accent: string, value: string | null, unit: string, note: ReactNode) => (
    <button type="button" className={`wk-pz${c.current === id ? ' on' : ''}`} style={{ '--a': accent } as React.CSSProperties} onClick={() => c.onMap(id)} title={`Karte „${WK_MAPS[id].title}“ zeigen`}>
      <ParamGlyph icon={icon} /><span>{name}</span>
      <b>{value ?? '–'}{value != null && unit && <i>{unit}</i>}</b><small>{value == null ? 'keine Daten' : note}</small>
    </button>
  );
  const slots = [0, 30, 60, 90, 120].filter((t) => t <= c.maxMinutes || t === 0);
  return (
    <section className="wk-card" data-wk-panel="card" aria-label={`Wetter in ${c.name}`}>
      <div className="wk-card-top">
        {sky && <WxGlyph icon={sky.icon} size={62} />}
        <div className="wk-card-nm"><h2>{c.name}</h2><p>{c.sub}</p></div>
        <button type="button" className={`wk-round wk-star${c.saved ? ' on' : ''}`} aria-pressed={c.saved} aria-label="Ort merken" title={c.saved ? 'Ort nicht mehr merken' : 'Ort merken'} onClick={c.onSave}><UiGlyph icon="star" /></button>
        <button type="button" className="wk-round" aria-label="Schließen" onClick={c.onClose}><UiGlyph icon="close" /></button>
      </div>
      <div className="wk-hero">
        <b>{q.temp == null ? '–' : `${temp(q.temp)}°`}</b>
        <p>{sky && <><strong>{upper(sky.word)}</strong><br /></>}{rainText((t) => c.point(t).rain, c.minutes, c.hhmm)}</p>
      </div>
      {slots.length > 1 && (
        <div className="wk-hrs" role="group" aria-label="Die nächsten zwei Stunden" style={{ gridTemplateColumns: `repeat(${slots.length},1fr)` }}>
          {slots.map((t) => {
            const h = c.point(t), s = skyOf(h);
            return (
              <button key={t} type="button" className={Math.abs(c.minutes - t) < 15 ? 'on' : ''} onClick={() => c.onMinutes(t)}>
                <span>{t ? c.hhmm(t) : 'jetzt'}</span>{s ? <WxGlyph icon={s.icon} size={30} /> : <span className="wk-wx" />}
                <b>{h.temp == null ? '–' : `${temp(h.temp)}°`}</b>
                <small>{h.rain == null ? 'keine Daten' : h.rain >= 0.1 ? `${WK_SCALES.rain.format(h.rain)} mm` : 'trocken'}</small>
              </button>
            );
          })}
        </div>
      )}
      <div className="wk-zz">
        {tile('rain', 'rain', 'Regen', '#3A6FA8', q.rain == null ? null : wet ? WK_SCALES.rain.format(q.rain) : '0', ' mm/h', wet ? rainWord(q.rain!) : 'trocken')}
        {tile('wind', 'w10', 'Wind', '#2F8799', q.wind == null ? null : de(Math.round(q.wind)), ' km/h', q.dir != null && <><svg className="wk-ar" style={{ transform: `rotate(${Math.round(q.dir + 180)}deg)` }} viewBox="0 0 14 14" aria-hidden="true"><path d="M7 12V2M3.6 5.4 7 2l3.4 3.4" /></svg>aus {dirWord(q.dir)}</>)}
        {tile('gust', 'gust', 'Böen', '#B0893A', q.gust == null ? null : de(Math.round(q.gust)), ' km/h', gustWord(q.gust ?? 0))}
        {tile('cloud', 'wolk', 'Wolken', '#6B7A8F', q.cloud == null ? null : de(q.cloud), ' %', (q.cloud ?? 0) > 85 ? 'bedeckt' : (q.cloud ?? 0) > 60 ? 'viele' : (q.cloud ?? 0) > 30 ? 'einige' : 'wenige')}
        {tile('thunder', 'thunder', 'Gewitter', '#7C6BC4', q.thunder == null ? null : q.thunder < 15 ? 'keine' : de(Math.round(q.thunder)), q.thunder != null && q.thunder >= 15 ? ' von 100' : '', (q.thunder ?? 0) < 15 ? 'keine Gefahr berechnet' : 'Gefahr')}
        {tile('snow', 'snowd', 'Schnee', '#5B8DBE', q.snow == null ? null : q.snow < 1 ? '0' : de(Math.round(q.snow)), ' cm', (q.snow ?? 0) < 1 ? 'kein Schnee' : (q.fresh ?? 0) >= 1 ? `+${de(Math.round(q.fresh!))} cm neu` : 'Schneedecke')}
      </div>
      {c.warnings.map(({ p, active }) => (
        <details key={`${p.sourceKey}|${p.id}|${p.areaDesc}`} className="wk-wa" style={{ '--w': p.color } as React.CSSProperties} open={c.current === 'warn' && c.warnings.length === 1 ? true : undefined}>
          <summary>
            <ParamGlyph icon="warn" />
            <span><b>{p.event || p.headline}</b><small>{active ? (p.expiresMs ? `bis ${when(p.expiresMs)}` : 'bis auf Weiteres') : p.onsetMs ? `ab ${when(p.onsetMs)}` : 'kommt noch'}{p.severityLabel ? `, ${p.severityLabel}` : ''}</small></span>
          </summary>
          <div className="wk-wa-body">
            {p.headline && p.headline !== p.event && <p><strong>{p.headline}</strong></p>}
            <p>{p.description || 'Zu dieser Warnung wurde kein Text geliefert.'}</p>
            {p.instruction && <p>{p.instruction}</p>}
            {p.heightNote && <p>{upper(p.heightNote)}.</p>}
            {p.languageNote && <p>{p.languageNote}</p>}
            <p className="wk-wa-src">{p.areaDesc}. Quelle: {p.issuer}{p.web && <> · <a href={p.web} target="_blank" rel="noopener noreferrer">amtliche Meldung</a></>}</p>
          </div>
        </details>
      ))}
      {!c.warnings.length && (c.warnGap === 'fehlt'
        ? <p className="wk-ok wk-gap"><ParamGlyph icon="warn" />Amtliche Warnungen sind hier gerade nicht abrufbar. Das heißt nicht, dass keine gelten.</p>
        : c.warnGap === 'laden' ? <p className="wk-ok wk-wait"><ParamGlyph icon="warn" />Warnungen werden geladen …</p>
          : <p className="wk-ok"><ParamGlyph icon="warn" />Keine amtliche Warnung</p>)}
      {c.exampleOn && <p className="wk-bh">Nur die Karte zeigt Beispielwetter. Diese Werte hier sind echt.</p>}
      {c.onForecast && <button type="button" className="wk-go" onClick={c.onForecast}>Vorhersage für die nächsten Tage</button>}
    </section>
  );
}
