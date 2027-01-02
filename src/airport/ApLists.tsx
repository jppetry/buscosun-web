/** Airport weather — the list of airports (rough ones first), the latest landings and take-offs, and the credits of the pictures. */
import { useMemo, useState } from 'react';
import type { AirFlight } from './airportContract';
import { Arrow, FlightIcon, MiniRunways, Wx } from './apDraw';
import { rankAps, type Ap } from './apModel';
import { airlineOf, clock, flightWind, kmh, lv, nf, r10, typeOf, type FlightWind } from './apWeather';

const MIN = 60_000;
type Open = (id: string) => void;

export function ApList({ aps, open }: { aps: Ap[]; open: Open }) {
  const [q, setQ] = useState(''), [land, setLand] = useState(''), t = q.trim().toLowerCase();
  const L = useMemo(() => rankAps(aps).filter((a) => (!land || a.p.cc === land) && (!t || `${a.city} ${a.p.iata} ${a.p.icao} ${a.p.name}`.toLowerCase().includes(t))), [aps, land, t]);
  return <div className="ap-wrap"><h1 tabIndex={-1}>Flughäfen</h1>
    <div className="ap-tools"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Flughafen suchen" aria-label="Flughafen suchen" autoComplete="off" />
      <div className="ap-seg" role="group" aria-label="Land">{[['', 'Alle'], ['DE', 'Deutschland'], ['AT', 'Österreich'], ['CH', 'Schweiz']].map(([k, n]) => <button key={k} type="button" aria-pressed={land === k} onClick={() => setLand(k)}>{n}</button>)}</div></div>
    {([['Raues Wetter', 2], ['Spürbares Wetter', 1], ['Ruhig', 0]] as const).map(([n, l]) => { const G = L.filter((a) => a.v.l === l); return G.length ? <section key={l} className="ap-group"><h2 data-l={l}><i />{n}</h2><div className="ap-aps">{G.map((a) => <button key={a.id} type="button" className="ap-card" data-l={a.v.l} onClick={() => open(a.id)}>
      <span className="ph"><img src={`/airport/${a.p.icao}-t.webp`} alt="" loading="lazy" width="108" height="108" /><MiniRunways a={a} /></span>
      <span><b>{a.city} <small>{a.p.iata}</small></b><small>{a.v.text}</small><span className="vals"><span><Wx m={a.now} />{a.now.t == null ? '–' : `${nf(Math.round(a.now.t))}°`}</span>{a.now.ff != null && <span><Arrow dd={a.now.dd} c="#5C5447" />{kmh(a.v.s)} km/h</span>}</span></span></button>)}</div></section> : null; })}
    {!L.length && <p className="ap-foot">Kein Flughafen gefunden.</p>}</div>;
}

export const FlightKey = () => <div className="ap-key is-top"><span>Balken: Wind von oben nach unten, der letzte ist der Boden</span><span data-l="0"><i />kaum quer</span><span data-l="1"><i />spürbar quer</span><span data-l="2"><i />stark quer</span></div>;
/** Still in the air when it was last seen, a few minutes ago at most. */
const flying = (f: AirFlight, now: number): boolean => now - f.at < 6 * MIN && (f.p[f.p.length - 1]?.[3] ?? 0) > 60;
export function FlightRow({ f, w, a, now, open }: { f: AirFlight; w: FlightWind; a: Ap; now: number; open?: Open }) {
  const line = airlineOf(f.f), most = Math.max(40, ...w.bars.map((b) => b.ff)), what = flying(f, now) ? (f.k === 'L' ? 'im Anflug' : 'im Steigflug') : f.k === 'L' ? 'Landung' : 'Start', type = f.t ? typeOf(f.t) : '';
  return <div className="ap-fl"><FlightIcon k={f.k} /><div><b>{line ?? (f.f || 'Kleinflugzeug')}</b><small>{[line ? f.f : '', type].filter(Boolean).join(', ') || 'ohne Angabe'}</small></div>
    <div>{open ? <button type="button" onClick={() => open(a.id)}><b>{a.city}</b></button> : <b>Bahn {f.r}</b>}<small>{open ? `Bahn ${f.r}, ` : ''}{what}, {clock(f.at)}</small></div>
    {w.top ? <><div className="wb" aria-hidden="true">{w.bars.map((b, i) => <i key={i} data-l={lv(b.x, 15, 25)} style={{ height: `${Math.round((b.ff / most) * 100)}%` }} />)}</div><div className="wv"><b>{kmh(w.top.ff)} km/h Wind</b><small>in {r10(w.top.h)} m{a.now.ff != null ? `, Boden ${kmh(a.now.ff)}` : ''}</small></div></> : <small className="wv is-none">kein Windwert empfangen</small>}</div>;
}

export function ApFeed({ aps, k, now, off, onKind, open }: { aps: Ap[]; k: 'L' | 'S'; now: number; off: boolean; onKind: (k: 'L' | 'S') => void; open: Open }) {
  const [n, setN] = useState(30), word = k === 'L' ? 'Landungen' : 'Starts';
  const M = useMemo(() => aps.flatMap((a) => a.flights.filter((f) => f.k === k && f.f).map((f) => ({ f, a, w: flightWind(f, a.ends, a.now) }))).filter((z) => z.w.top).sort((p, q) => q.f.at - p.f.at), [aps, k]);
  const at = new Set(M.map((z) => z.a.id)).size, hi = [...M].sort((p, q) => q.w.top!.ff - p.w.top!.ff)[0], air = M.filter((z) => flying(z.f, now)), down = M.filter((z) => !flying(z.f, now));
  return <div className="ap-wrap"><h1 tabIndex={-1}>{k === 'L' ? 'Gerade gelandet' : 'Gerade gestartet'}</h1>
    <p className="ap-lead">{off ? 'Flugdaten sind gerade nicht abrufbar.' : hi ? `${M.length} ${word} an ${at} Flughäfen mit gemessenem Wind. Am stärksten war er bei ${airlineOf(hi.f.f) ?? hi.f.f} in ${hi.a.city}: ${kmh(hi.w.top!.ff)} km/h in ${r10(hi.w.top!.h)} m Höhe.` : `Zurzeit sind keine ${word} mit Windwerten erfasst.`}</p>
    <div className="ap-tools"><div className="ap-seg" role="group" aria-label="Landungen oder Starts">{(['L', 'S'] as const).map((x) => <button key={x} type="button" aria-pressed={x === k} onClick={() => { setN(30); onKind(x); }}>{x === 'L' ? 'Landungen' : 'Starts'}</button>)}</div></div>
    {M.length > 0 && <FlightKey />}
    {[...air, ...down].slice(0, n).map(({ f, a, w }, i) => <div key={`${f.f}${a.id}${f.at}`}>{i === air.length && air.length > 0 && <h2 className="ap-sub">{k === 'L' ? 'Gelandet' : 'Gestartet'}</h2>}{i === 0 && air.length > 0 && <h2 className="ap-sub">{k === 'L' ? 'Noch im Anflug' : 'Noch im Steigflug'}</h2>}<FlightRow f={f} w={w} a={a} now={now} open={open} /></div>)}
    {M.length > n && <button type="button" className="ap-ghost" onClick={() => setN((x) => x + 40)}>Mehr anzeigen</button>}
    {M.length > 0 && <p className="ap-foot">Die Liste ist nicht vollständig: Sie zeigt, was freiwillige Empfänger alle fünf Minuten erfassen. Quelle: <a href="https://adsb.lol">adsb.lol</a>, Lizenz ODbL 1.0, von buscosun ausgewertet.</p>}</div>;
}

// --- credits of the aerial pictures (audit/flughafen-daten.md) ---------------------------------------------------------------------
const BY: Array<[string, string, string]> = [
  ['BER', 'GeoBasis-DE/LGB', '© GeoBasis-DE/LGB, dl-de/by-2-0 (Daten geändert); Geoportal Berlin / Digitale farbige Orthophotos 2025 (Frühjahr)'],
  ['STR MHG FDH FKB', 'LGL-BW', 'Datenquelle: LGL-BW (2026), Datenlizenz Deutschland – Namensnennung – Version 2.0, www.lgl-bw.de (bearbeitet)'],
  ['MUC NUE FMM', 'Bayerische Vermessungsverwaltung', '© Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0 (bearbeitet)'],
  ['BRE', 'Landesamt GeoInformation Bremen', 'Landesamt GeoInformation Bremen (bearbeitet)'],
  ['FRA MHG KSF', 'HVBG', '© HVBG (Hessische Verwaltung für Bodenmanagement und Geoinformation) (bearbeitet)'],
  ['HAJ BRE EME FCN', 'LGLN', 'LGLN (2026), CC BY 4.0 (bearbeitet)'],
  ['DUS CGN DTM FMO PAD NRN', 'Land NRW', 'Land NRW (2026), dl-de/zero-2-0'],
  ['HHN MHG', 'LVermGeoRP', 'GeoBasis-DE / LVermGeoRP (2026), dl-de/by-2-0, www.lvermgeo.rlp.de [Daten bearbeitet]'],
  ['HAM LBC GWT', 'LVermGeo SH', '© GeoBasis-DE/LVermGeo SH/CC BY 4.0 (bearbeitet)'],
  ['SCN', 'LVGL-SL', '© GeoBasis DE/LVGL-SL (2026)'], ['DRS LEJ', 'GeoSN', 'Quelle: GeoSN, dl-de/by-2-0 (bearbeitet)'], ['ERF', 'GDI-Th', '© GDI-Th (bearbeitet)'],
];
const SENTINEL = 'Sentinel-2 cloudless 2016 von EOX IT Services GmbH (enthält veränderte Copernicus-Sentinel-Daten 2016)';
export function PictureCredit({ a, long }: { a: Ap; long?: boolean }) {
  const hit = BY.filter((b) => b[0].split(' ').includes(a.p.iata)), own = a.p.cc === 'AT' ? [['', 'basemap.at', 'basemap.at, CC BY 4.0']] : a.p.cc === 'CH' ? [['', 'swisstopo', '© swisstopo']] : hit;
  return long ? <>Luftbild: {own.length ? `${own.map((b) => b[2]).join('; ')}. Umgebung und Karte: ` : ''}{SENTINEL}.</> : <span>Luftbild: {own.length ? own.map((b) => b[1]).join(', ') : 'Sentinel-2 cloudless, EOX'}</span>;
}
