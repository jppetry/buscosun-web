/**
 * Tab "Forst" of the fire dossier (audit/brand-dossier-lage-forst.md): how severely it burnt, which forest, and the state of the forest
 * floor. Everything is computed from satellite pictures and weather data; nothing here was checked on site, and the texts say so.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { NB, frameFor, nf, signalOutline, toKm, type DossierTarget, type Frame, type Km } from '../lage/lageGeo';
import { STEEP_PCT, loadHeights, slopeAt, slopeStats, type Heights } from '../lage/ground';
import { isLive } from '../lage/lageWeather';
import { mappedRings, pointsIn, targetBox } from '../lage/LageTab';
import { Band, Card, Failed, Stats, got, useLoad, useOnScreen, type Load } from '../lage/parts';
import { LANDCOVER_LABEL } from '../fireCorroboration';
import { prepareWcSampler, wcEnabled } from '../detail/worldCover';
import { cachedOutline } from '../sources/effisSeasonEurope';
import { SEVERITY, loadSeverity, maskOf, severityGrid, type Severity, type SeverityResult } from './severity';
import { SPINUP_DAYS, afterRain, dayName, humus, loadSoilDays, soilWords, type SoilDay } from './soil';
import { createSoilScene, type SoilScene } from './soilScene';

const ha = (v: number): string => `${nf(v < 10 && v > 0 ? Math.max(0.1, v) : v, v < 10 && v > 0 && v % 1 > 0.05 ? 1 : 0)}${NB}ha`;

export function ForstTab({ target: tg, nowMs }: { target: DossierTarget; nowMs: number }) {
  const key = `${tg.id}|${tg.signals.length}`, frame = useMemo(() => frameFor(targetBox(tg)), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ringsL, ringsAgain] = useLoad(frame && (() => mappedRings(tg, frame)), [frame, tg.mapped?.id]);
  const mapped = got(ringsL);
  const rings = useMemo((): Km[][] | null => {
    if (!frame || ringsL.kind === 'loading') return null;
    if (mapped?.length) return mapped;
    const o = signalOutline(tg.signals.flatMap((s): Km[] => { const k = toKm(frame, s.lat, s.lon); return k ? [k] : []; }), frame.w / 8.56);
    return o ? [o.e.map((p): Km => [p.x, p.y])] : [];
  }, [frame, ringsL]); // eslint-disable-line react-hooks/exhaustive-deps
  const isMapped = !!mapped?.length, late = tg.mapped ? cachedOutline(tg.mapped.id) : null, area = tg.mapped?.areaHa ?? late?.areaHa ?? null;
  const [sevL, sevAgain] = useLoad(frame && rings ? async (): Promise<SeverityResult> => (rings.length && tg.firstMs != null ? loadSeverity({ lat: tg.lat, lon: tg.lon, firstMs: tg.firstMs, lastMs: tg.lastMs ?? tg.firstMs }, frame, rings, isMapped ? area : null, isMapped, nowMs) : { kind: 'none', reason: 'Zu diesem Brand gibt es keine Fläche, in der sich rechnen ließe.' }) : null, [frame, rings]);
  const [heightsL] = useLoad(frame && ((s) => loadHeights(frame, s)), [frame]);
  const sev = got(sevL);
  return (
    <>
      <Card title="Wie schwer hat es gebrannt?" tone="red">
        {sevL.kind === 'loading' && <p className="lf-note">Satellitenbilder vor und nach dem Brand werden verglichen …</p>}
        {sevL.kind === 'error' && <Failed text="Die Satellitenbilder sind gerade nicht erreichbar." retry={sevAgain} />}
        {ringsL.kind === 'error' && <Failed text="Die kartierte Fläche ist gerade nicht erreichbar, verwendet wird der Umriss der Wärmesignale." retry={ringsAgain} />}
        {sev?.kind === 'none' && <p className="lf-note">{sev.reason}</p>}
        {sev?.kind === 'ok' && frame && rings && <SeverityView s={sev.data} frame={frame} rings={rings} />}
      </Card>
      <Wood tg={tg} lc={tg.mapped && Object.keys(tg.mapped.landcover).length ? tg.mapped.landcover : late?.landcover ?? null} na2k={tg.mapped?.percNa2k ?? late?.percNa2k ?? null} area={area} frame={frame} rings={rings} heights={heightsL} sev={sev?.kind === 'ok' ? sev.data : null} isMapped={isMapped} />
      {tg.firstMs != null && <Floor tg={tg} firstMs={tg.firstMs} nowMs={nowMs} />}
    </>
  );
}

function SeverityView({ s, frame, rings }: { s: Severity; frame: Frame; rings: readonly (readonly Km[])[] }) {
  const [pic, setPic] = useState<'sev' | 'after' | 'before'>('sev'), box = useRef<HTMLDivElement>(null), { grid: g } = s;
  useEffect(() => {
    const el = box.current; if (!el) return;
    const all: Array<[HTMLCanvasElement, string, boolean]> = [[pic === 'before' ? s.pics.before : s.pics.after, `Satellitenbild vom ${dayName(pic === 'before' ? s.before : s.after)}`, true], [s.pics.sev, '', pic === 'sev']];
    const on = all.filter((x) => x[2]).map(([c, label]) => { if (label) { c.setAttribute('role', 'img'); c.setAttribute('aria-label', label); } else c.setAttribute('aria-hidden', 'true'); return c; });
    el.prepend(...on);
    return () => { for (const c of on) c.remove(); };
  }, [pic, s]);
  const path = useMemo(() => rings.map((r) => `M${r.map(([x, y]) => `${(((x * 1000 + frame.e0 - g.e0) / g.stepM / g.w) * 1000).toFixed(1)} ${(((g.n0 - frame.n0 - y * 1000) / g.stepM / g.h) * ((1000 * g.h) / g.w)).toFixed(1)}`).join('L')}Z`).join(''), [rings, frame, g]);
  const severe = Math.round(s.ha[3]) + Math.round(s.ha[4]), seen = s.totalHa - s.ha[5], rows = [4, 3, 2, 1, 0, 5].filter((k) => (k !== 0 || s.mapped) && (k < 5 || s.ha[5] >= 0.5)), top = Math.max(...rows.map((k) => s.ha[k]), 1);
  const burnt = s.ha[1] + s.ha[2] + severe;
  const head = s.mapped ? (severe >= 1 ? `Auf ${nf(severe)} von ${nf(s.totalHa)}${NB}ha hat es schwer gebrannt` : 'Schwer verbrannte Flächen sind nicht zu erkennen') : burnt >= 1 ? `Verbrannt wirken ${nf(burnt)}${NB}ha, davon ${nf(severe)}${NB}ha schwer` : 'Im Satellitenbild ist keine klare Brandspur zu erkennen';
  const short = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <div className="lf-split">
      <div>
        <div className="lf-pic" ref={box} style={{ aspectRatio: `${g.w} / ${g.h}` }}><svg viewBox={`0 0 1000 ${((1000 * g.h) / g.w).toFixed(1)}`} aria-hidden="true"><path d={path} vectorEffect="non-scaling-stroke" /></svg></div>
        <div className="lf-chips" role="group" aria-label="Bild wählen">{([['sev', 'Schwere', 'gerechnet'], ['after', 'Nachher', short(s.after)], ['before', 'Vorher', short(s.before)]] as const).map(([k, n, v]) => <button type="button" key={k} aria-pressed={pic === k} onClick={() => setPic(k)}><b>{n}</b><span>{v}</span></button>)}</div>
      </div>
      <div>
        <h2>{head}</h2>
        {(s.mapped || burnt >= 1) && <ul className={`lf-bars${s.totalHa >= 9999 ? ' is-wide' : ''}`}>{rows.map((k) => <li key={k}><span>{SEVERITY[k].name}</span><span><i style={{ width: `${(s.ha[k] / top) * 100}%`, background: SEVERITY[k].colour }} /></span><em>{ha(s.ha[k])}</em></li>)}</ul>}
        <p className="lf-fine">Verglichen werden die Bilder vom {dayName(s.before)} und {dayName(s.after)}{s.fill ? `, Wolkenlücken gefüllt mit dem ${dayName(s.fill)}` : ''} (Copernicus Sentinel-2). Die Stufen folgen der üblichen US-Einteilung und sind nicht vor Ort geprüft.{s.ha[5] >= 0.5 ? ' Unter Wolken heißt: Auf einem der beiden Bilder lagen dort Wolken, Schatten oder Rauch.' : ''}{s.mapped ? '' : ' Gerechnet ist ohne kartierte Fläche: Gezählt wird, was sich im Umriss der Wärmesignale deutlich verändert hat, ohne Äcker, Siedlung und Wasser. Auch ein Kahlschlag kann so aussehen.'}{s.mapped && seen < s.totalHa * 0.6 ? ' Ein großer Teil lag unter Wolken, die Zahlen sind deshalb vorläufig.' : ''}</p>
      </div>
    </div>
  );
}

const TRUNK = '<path d="M10.5 27h3v6h-3z" fill="#6b4a2c"/>';
const TREE: Record<string, string> = {
  CONIFER: `<path d="M12 1l6 10h-3l5 8h-3.5l5 8H1.5l5-8H3l5-8H6z" fill="#3d5a34"/>${TRUNK}`,
  BROADLEA: '<circle cx="12" cy="12" r="10.5" fill="#8aa552"/><path d="M10.5 21h3v12h-3z" fill="#6b4a2c"/>',
  MIXED: `<circle cx="15" cy="14" r="8.5" fill="#8aa552"/><path d="M8 4l4 8h-2l4 7h-3l3 8H1l4-8H2l4-7H4z" fill="#3d5a34"/>${TRUNK}`,
};
const LAND: Record<string, string> = LANDCOVER_LABEL;
const WOODS = ['CONIFER', 'BROADLEA', 'MIXED'] as const;
/** Hectares one tree stands for, so that at most about 50 are drawn. */
export const treeUnit = (woodHa: number): number => { for (let e = 0.1; ; e *= 10) for (const k of [1, 2, 5]) if (woodHa / (k * e) <= 50) return Math.round(k * e * 10) / 10; };

function Wood({ tg, lc, na2k, area, frame, rings, heights, sev, isMapped }: { tg: DossierTarget; lc: Record<string, number> | null; na2k: number | null; area: number | null; frame: Frame | null; rings: Km[][] | null; heights: Load<Heights>; sev: Severity | null; isMapped: boolean }) {
  const h = got(heights), known = lc != null && area != null && Object.values(lc).some((v) => v > 0);
  const land = useMemo(() => {
    if (!frame || !h || !rings?.length) return null;
    const pts = pointsIn(rings), s = slopeStats(h, frame, pts);
    if (!s) return null;
    const steep = pts.filter(([x, y]) => slopeAt(h, frame, x, y).pct > STEEP_PCT);
    return { ...s, severe: sev && steep.length ? steep.filter(([x, y]) => sev.severeAt(x, y)).length / pts.length : null };
  }, [frame, h, rings, sev]);
  // Without a mapping: share of trees from ESA WorldCover inside the outline.
  const [treesL, again] = useLoad(!known && frame && rings?.length && wcEnabled() ? async () => {
    const g = severityGrid(frame, rings), m = maskOf(g, frame, rings), at = await prepareWcSampler(tg.lat, tg.lon, () => undefined), wc = await at?.(g.epsg, g.e0, g.n0, g.stepM, g.w, g.h, () => undefined);
    if (!wc) throw new Error('worldcover');
    let n = 0, t = 0;
    for (let i = 0; i < m.length; i++) if (m[i]) { n++; if (wc[i] === 10) t++; }
    return n ? t / n : 0;
  } : null, [known, frame, rings]);
  const woods = known ? WOODS.map((k) => ({ k, ha: ((lc![k] ?? 0) / 100) * area! })).filter((x) => x.ha > 0) : [], woodHa = woods.reduce((s, x) => s + x.ha, 0), forest = known && woodHa / area! >= 0.3;
  const unit = forest ? treeUnit(woodHa) : 1, trees = woods.flatMap((x) => Array.from({ length: Math.round(x.ha / unit) || (x.ha > unit / 3 ? 1 : 0) }, () => x.k));
  const lead = known ? Object.entries(lc!).sort((a, b) => b[1] - a[1])[0] : null, name = lead ? LAND[lead[0]] ?? lead[0] : '', total = isMapped ? area : null;
  const share = got(treesL), size = total ?? sev?.totalHa ?? null;
  const items = [
    ...(lead && area ? [{ label: name[0].toUpperCase() + name.slice(1), value: ha((lead[1] / 100) * area), note: `${nf(lead[1])}${NB}% der Fläche` }] : share != null ? [{ label: 'Wald', value: `${nf(share * 100)}${NB}%`, note: 'im Umriss der Wärmesignale' }] : []).slice(forest || !known ? 0 : 1),
    ...(land ? [{ label: `Hang über ${STEEP_PCT}${NB}%`, value: size ? ha(land.steepShare * size) : `${nf(land.steepShare * 100)}${NB}%`, note: size && land.severe != null && land.steepShare > 0 ? `davon ${ha(land.severe * size)} schwer verbrannt` : land.steepShare > 0 ? 'Regen spült dort leichter Boden ab' : 'überall flacher' }, { label: 'Höhe', value: Math.round(land.min / 10) === Math.round(land.top / 10) ? `${nf(land.min)}${NB}m` : `${nf(Math.round(land.min / 10) * 10)}–${nf(Math.round(land.top / 10) * 10)}${NB}m`, note: 'über dem Meer' }] : []),
    ...(na2k != null ? [{ label: 'Schutzgebiet', value: na2k < 0.5 ? 'keins' : `${nf(na2k)}${NB}%`, note: na2k < 0.5 ? 'Natura 2000' : 'der Fläche, Natura 2000' }] : []),
  ];
  return (
    <Card title={known && !forest ? 'Betroffene Flächen' : 'Betroffener Wald'} tone="sage">
      {forest && trees.length > 0 && (
        <div className="lf-wood">
          <div className="lf-trees" role="img" aria-label={`Rund ${woods.map((x) => `${ha(x.ha)} ${LANDCOVER_LABEL[x.k]}`).join(', ')}`}>{trees.map((k, i) => <svg key={i} viewBox="0 0 24 34" aria-hidden="true" dangerouslySetInnerHTML={{ __html: TREE[k] }} />)}</div>
          <p className="lf-sub">Ein Baum steht für rund {ha(unit)}</p>
        </div>
      )}
      {known && !forest && <ul className="lf-bars">{Object.entries(lc!).filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k}><span>{LAND[k] ?? k}</span><span><i style={{ width: `${v}%`, background: '#a8874a' }} /></span><em>{ha((v / 100) * area!)}</em></li>)}</ul>}
      {items.length > 0 && <Stats items={items} />}
      {!known && treesL.kind === 'error' && <Failed text="Die Waldkarte ist gerade nicht erreichbar." retry={again} />}
      {heights.kind === 'error' && <p className="lf-note">Hang und Höhe sind gerade nicht erreichbar.</p>}
      {!items.length && treesL.kind !== 'error' && heights.kind !== 'error' && <p className="lf-note">{rings && !rings.length ? 'Zu diesem Brand gibt es keine Fläche und damit keine Angaben zum Wald.' : 'Wird geladen …'}</p>}
      <p className="lf-fine">{known ? 'Flächenarten und Schutzgebiet: EFFIS (Copernicus). ' : share != null ? `Welche Baumarten betroffen sind, ist nicht bekannt. Waldanteil: ESA WorldCover 2021${size ? '' : ', auf den Umriss bezogen'}. ` : ''}{land ? 'Hang und Höhe aus dem Geländemodell, gerechnet.' : ''}</p>
    </Card>
  );
}

function Floor({ tg, firstMs, nowMs }: { tg: DossierTarget; firstMs: number; nowMs: number }) {
  const lastMs = tg.lastMs ?? firstMs, live = isLive(tg.lastMs, nowMs), D = 86_400_000, iso = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const [daysL, again] = useLoad(() => loadSoilDays(tg.lat, tg.lon, firstMs, lastMs, nowMs), [tg.id]);
  const days = got(daysL), a = iso(firstMs), b = iso(lastMs);
  const [pick, setPick] = useState<number | null>(null), [rain, setRain] = useState(0), host = useRef<HTMLDivElement>(null), scene = useRef<SoilScene | null>(null);
  const start = useMemo(() => { if (!days) return 0; const want = live ? iso(nowMs) : a, i = days.findIndex((x) => x.d >= want); return i < 0 ? days.length - 1 : i; }, [days]); // eslint-disable-line react-hooks/exhaustive-deps
  const i = pick ?? start, x = days?.[Math.min(i, days.length - 1)] ?? null;
  useEffect(() => {
    const el = host.current; if (!el || !days) return;
    const c = document.createElement('canvas'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Schnitt durch den Waldboden'); el.append(c);
    const s = createSoilScene(c); scene.current = s; s?.size();
    const ro = new ResizeObserver(() => s?.size()); ro.observe(el);
    void document.fonts?.ready.then(() => s?.size());
    return () => { ro.disconnect(); s?.destroy(); scene.current = null; c.remove(); };
  }, [days]);
  useOnScreen(host, (v) => scene.current?.show(v), [days]);
  useEffect(() => { if (x) scene.current?.set(afterRain(x, rain), rain); }, [x, rain]);
  const say = x ? soilWords(x, rain, x.d > b) : null, gone = nowMs - lastMs > 400 * D;
  return (
    <Card title="Waldboden" tone="terra">
      {daysL.kind === 'loading' && <p className="lf-note">Wetter der letzten {SPINUP_DAYS} Tage wird geladen …</p>}
      {daysL.kind === 'error' && <Failed text="Die Wetterdaten für den Waldboden sind gerade nicht erreichbar." retry={again} />}
      {days && x && say && (
        <>
          <div className="lf-stage is-soil" ref={host} />
          <label className="lf-rain"><span>Regen ausprobieren</span><input type="range" min={0} max={40} step={1} value={rain} onChange={(e) => setRain(+e.target.value)} aria-valuetext={`${rain} Millimeter`} /><b>{rain}{NB}mm</b></label>
          <div className="lf-say" aria-live="polite"><h2>{say.head}</h2><p>{say.text}</p></div>
          <DayBand days={days} i={i} a={a} b={b} year={gone} onPick={setPick} />
          <p className="lf-fine">Streu, Humus und Boden nach dem kanadischen Feuerwetter-System, gerechnet aus Wetterdaten (ERA5{days.some((d) => d.fc) ? ', ab heute Vorhersage' : ''}). Es ist für Kiefernwald gemacht. Keine Messung im Bestand. Blaue Balken: Regen. Braune Fläche: Wasser im Humus.</p>
        </>
      )}
    </Card>
  );
}

function DayBand({ days, i, a, b, year, onPick }: { days: readonly SoilDay[]; i: number; a: string; b: string; year: boolean; onPick: (i: number) => void }) {
  const n = days.length, lab = (d: string) => `${+d.slice(8)}.${+d.slice(5, 7)}.`;
  return (
    <Band
      label="Tag" value={`${dayName(days[i].d)}${year ? ` ${days[i].d.slice(0, 4)}` : ''}`} max={n - 1} now={i} deps={[days, i]}
      at={(f) => onPick(Math.min(n - 1, Math.floor(f * n)))} step={(d) => onPick(Math.max(0, Math.min(n - 1, i + d)))}
      draw={({ g, w, h, bh, text, knob, clip }) => {
        const bw = w / n, X = (i + 0.5) * bw, y = (v: number) => bh - (v / 100) * (bh - 14), hot = days.map((x, k) => (x.d >= a && x.d <= b ? k : -1)).filter((k) => k >= 0);
        clip(() => {
          if (hot.length) { g.fillStyle = 'rgba(226,85,31,.24)'; g.fillRect(hot[0] * bw, 0, hot.length * bw, bh); }
          g.beginPath(); g.moveTo(0, bh); days.forEach((q, k) => { const v = y(Math.min(100, humus(q.p))); if (!k) g.lineTo(0, v); g.lineTo((k + 0.5) * bw, v); if (k === n - 1) g.lineTo(w, v); }); g.lineTo(w, bh); g.fillStyle = '#b08a60'; g.fill();
          days.forEach((q, k) => { if (q.r >= 0.5) { const t = Math.min(1, q.r / 16) * (bh - 24) + 3; g.fillStyle = '#2f78b5'; g.beginPath(); g.roundRect(k * bw + bw * 0.24, bh - t, bw * 0.52, t + 5, 3); g.fill(); } });
          const fc = days.findIndex((q) => q.fc); if (fc >= 0) { g.fillStyle = 'rgba(250,246,234,.4)'; g.fillRect(fc * bw, 0, w, bh); }
        });
        if (hot.length) text('Brand', (hot[0] + hot.length / 2) * bw, 16, '#8a2a10', true);
        const every = Math.max(1, Math.ceil(52 / bw)); for (let k = Math.floor(every / 3); k < n; k += every) if (Math.abs((k + 0.5) * bw - X) > 40) text(lab(days[k].d), (k + 0.5) * bw, h - 3);
        text(lab(days[i].d), X, h - 3, '#2c2a26', true); knob(X);
      }}
    />
  );
}
