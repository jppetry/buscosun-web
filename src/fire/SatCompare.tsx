/**
 * Before and after in one picture: both Sentinel-2 originals on the same grid, a line to drag between them (dossier tab "Satellit").
 * Loads only when the reader opens the comparison; same range requests and decoders as the tabs "Lage" and "Forst" (`cogWindow.ts`).
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { fetchS2CogRef } from './detail/fireSatImagery';
import { readRgb, type UtmGrid } from './detail/cogWindow';
import { pixelOf, utmFwd } from './detail/sentinelGeo';

type Box = readonly [number, number, number, number];
const SIDE = 860, MIN_M = 3000;

async function load(lat: number, lon: number, days: readonly [string, string], box: Box, aspect: number): Promise<{ pics: [ImageData, ImageData]; grid: UtmGrid }> {
  const [a, b] = await Promise.all(days.map((d) => fetchS2CogRef(lat, lon, d, pixelOf)));
  if (!a || !b) throw new Error('no scene');
  const p = [[box[0], box[1]], [box[2], box[3]], [box[0], box[3]], [box[2], box[1]]].map(([x, y]) => utmFwd(y, x, b.epsg));
  const es = p.flatMap((q) => (q ? [q.e] : [])), ns = p.flatMap((q) => (q ? [q.n] : []));
  if (es.length < 4) throw new Error('no grid');
  const wM = Math.max(MIN_M, (Math.max(...es) - Math.min(...es)) * 1.35, (Math.max(...ns) - Math.min(...ns)) * 1.35 * aspect);
  const stepM = Math.max(10, wM / SIDE), w = Math.round(wM / stepM), h = Math.round(w / aspect);
  const grid: UtmGrid = { epsg: b.epsg, e0: (Math.min(...es) + Math.max(...es)) / 2 - (w * stepM) / 2, n0: (Math.min(...ns) + Math.max(...ns)) / 2 + (h * stepM) / 2, w, h, stepM };
  return { pics: await Promise.all([readRgb(a, grid), readRgb(b, grid)]), grid };
}

export default function SatCompare({ lat, lon, days, labels, box, rings, aspect }: {
  lat: number; lon: number; /** Before, after (`YYYY-MM-DD`). */ days: readonly [string, string]; labels: readonly [string, string];
  box: Box; rings: readonly number[][][]; aspect: number;
}) {
  const [st, setSt] = useState<{ kind: 'loading' } | { kind: 'error' } | { kind: 'ok'; pics: [ImageData, ImageData]; grid: UtmGrid }>({ kind: 'loading' }), [again, setAgain] = useState(0);
  const [pos, setPos] = useState(50), down = useRef(false), left = useRef<HTMLCanvasElement>(null), right = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    setSt({ kind: 'loading' });
    load(lat, lon, [days[0], days[1]], box, aspect).then((r) => { if (alive) setSt({ kind: 'ok', ...r }); }, () => { if (alive) setSt({ kind: 'error' }); });
    return () => { alive = false; };
  }, [lat, lon, days[0], days[1], box.join(), aspect, again]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (st.kind === 'ok') [left, right].forEach((c, i) => c.current?.getContext('2d')?.putImageData(st.pics[i], 0, 0)); }, [st]);
  const line = useMemo(() => {
    if (st.kind !== 'ok') return '';
    const g = st.grid;
    return rings.map((r) => r.flatMap(([x, y]) => { const q = utmFwd(y, x, g.epsg); return q ? [`${((q.e - g.e0) / g.stepM).toFixed(1)} ${((g.n0 - q.n) / g.stepM).toFixed(1)}`] : []; })).filter((r) => r.length > 2).map((r) => `M${r.join('L')}Z`).join('');
  }, [st, rings]);
  if (st.kind === 'loading') return <p className="br-sat-wait br-muted" role="status">Beide Bilder werden geladen …</p>;
  if (st.kind === 'error') return <p className="br-sat-wait br-muted"><span>Der Bild-Speicher ist gerade nicht erreichbar. <button type="button" className="br-link" onClick={() => setAgain((n) => n + 1)}>Nochmal laden</button></span></p>;
  const go = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); setPos(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100))); };
  const key = (e: KeyboardEvent) => { const d = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }[e.key]; if (d) { e.preventDefault(); setPos((p) => Math.max(0, Math.min(100, p + d))); } };
  return (
    <div
      className="dl-cmp" role="slider" tabIndex={0} aria-label="Trennlinie zwischen Vorher und Nachher" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pos)} aria-valuetext={`${Math.round(pos)} % vorher`}
      onKeyDown={key} onPointerDown={(e) => { down.current = true; e.currentTarget.setPointerCapture(e.pointerId); go(e); }} onPointerMove={(e) => { if (down.current) go(e); }}
      onPointerUp={() => { down.current = false; }} onPointerCancel={() => { down.current = false; }}
    >
      <canvas ref={left} width={st.grid.w} height={st.grid.h} />
      <canvas ref={right} width={st.grid.w} height={st.grid.h} style={{ clipPath: `inset(0 0 0 ${pos}%)` }} />
      {line && <svg className="dl-cmp-line" viewBox={`0 0 ${st.grid.w} ${st.grid.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d={line} /></svg>}
      <span className="dl-cmp-tag is-l">Vorher<br />{labels[0]}</span><span className="dl-cmp-tag is-r">Nachher<br />{labels[1]}</span>
      <div className="dl-cmp-bar" style={{ left: `${pos}%` }}><span><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6-6 6 6 6M15 6l6 6-6 6" /></svg></span></div>
      <span className="br-sat-credit">Copernicus Sentinel-2 · {days[1].slice(0, 4)}</span>
    </div>
  );
}
