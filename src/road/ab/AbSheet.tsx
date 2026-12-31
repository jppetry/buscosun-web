/** Autobahn page — the sheet from below, and in it everything a measuring point reports. */
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { AbRing } from './abPics';
import { useAbRings } from './abData';
import { AB_FONT, fit } from './abDraw';
import { abRoad } from './abNet';
import { abClsState, abClsWord, abVal, type AbPoint } from './abRoads';
import { abTime } from './abSay';
import { Go, Glyph } from './abUi';
import { abPointUrl } from './abUrl';
import { abSightText, abValueOf, type AbOdd } from './abKinds';

export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="abt-sheet" aria-label={label} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}><div>{children}</div></dialog>;
}
export const Close = ({ onClick }: { onClick: () => void }) => <button type="button" className="abt-x" aria-label="Schließen" onClick={onClick}><Glyph k="x" /></button>;

export const abStateText = (p: AbPoint): string => (abClsState(p.cls) === 'none' ? 'Zustand unbekannt' : abClsWord(p));

/** Road and air over the last 24 hours, with the line of freezing. */
function Day({ ring, size }: { ring: AbRing; size: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const f = cv.current && fit(cv.current), all = [...ring.rs, ...ring.ta].filter((x): x is number => x != null);
    if (!f || all.length < 4) return;
    const [g, w, h] = f, n = ring.rs.length - 1, lo = Math.min(...all, 0) - 0.6, top = Math.max(...all), hi = Math.max(top + 0.6, 1), X = (i: number) => 34 + (i / n) * (w - 42), Y = (t: number) => 6 + ((hi - t) / (hi - lo)) * (h - 28);
    g.clearRect(0, 0, w, h); g.font = `500 13px ${AB_FONT}`; g.textAlign = 'left';
    for (const t of new Set([0, Math.round(top)])) { g.fillStyle = '#5C5447'; g.fillText(`${t}°`.replace('-', '−'), 0, Y(t) + 4); g.strokeStyle = t ? '#E0D6BE' : '#4F8FE0'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(34, Y(t)); g.lineTo(w, Y(t)); g.stroke(); }
    g.textAlign = 'center'; g.fillStyle = '#5C5447'; for (const back of [20, 14, 8, 2]) g.fillText(abTime(ring.end - back * 3_600_000), X(n - back * 2), h - 4);
    const line = (v: ReadonlyArray<number | null>, c: string, b: number) => { g.strokeStyle = c; g.lineWidth = b; g.lineJoin = 'round'; g.beginPath(); let on = false; v.forEach((t, i) => { if (t == null) { on = false; return; } if (on) g.lineTo(X(i), Y(t)); else g.moveTo(X(i), Y(t)); on = true; }); g.stroke(); const e = v[n]; if (e != null) { g.fillStyle = c; g.beginPath(); g.arc(X(n), Y(e), b + 1.4, 0, 7); g.fill(); } };
    line(ring.ta, '#B9AE95', 2); line(ring.rs, '#2C2A26', 2.6);
  }, [ring, size]);
  return <div className="abt-day"><h3>Letzte 24 Stunden: Fahrbahn schwarz, Luft hell</h3><canvas ref={cv} role="img" aria-label="Verlauf der Temperatur von Fahrbahn und Luft in den letzten 24 Stunden" /></div>;
}

export function PointSheet({ point: p, roadId, slot, odd, size, onClose, onMap }: { point: AbPoint; roadId: string; slot: string | null; odd: AbOdd; size: number; onClose: () => void; /** missing when the map lies behind the sheet */ onMap?: () => void }) {
  const ring = useAbRings([p], slot)?.get(p.id), box = useRef<HTMLDivElement>(null), wg = abValueOf(p, 'wg');
  const facts = ([['Fahrbahn', p.rs == null || odd.rs.has(p.id) ? '' : `${abVal(p.rs)} °C`], ['Luft', p.ta == null || odd.ta.has(p.id) ? '' : `${abVal(p.ta)} °C`], ['Taupunkt', p.td == null ? '' : `${abVal(p.td)} °C`], ['Wasserfilm', p.wf == null ? '' : `${abVal(p.wf)} mm`], ['Böen', wg == null || odd.wg.has(p.id) ? '' : `${wg} km/h`], ['Sicht', p.vis == null ? '' : abSightText(p.vis)], ['Luftfeuchte', p.rh == null ? '' : `${Math.round(p.rh)} %`], ['Regen', p.pr == null ? '' : `${abVal(p.pr)} mm/h`], ['Höhe', p.h == null ? '' : `${Math.round(p.h)} m`]] as Array<[string, string]>).filter((x) => x[1]);
  const broken = odd.rs.has(p.id) || odd.ta.has(p.id) || odd.wg.has(p.id), shut = () => { box.current?.closest('dialog')?.close(); };
  return (
    <Sheet label={p.n} onClose={onClose}>
      <div className="abt-sh" ref={box}><div><h2>{p.n}</h2><p><i className="abt-sg">{abRoad(p.c.road)}</i> {abStateText(p)}, gemessen um {abTime(p.t)} Uhr</p></div><Close onClick={shut} /></div>
      <div className="abt-vals">{facts.map(([n, v]) => <div key={n}><b>{v}</b>{n}</div>)}</div>
      {broken && <p className="abt-note">Ein Wert dieser Messstelle passt nicht zur Umgebung und fehlt deshalb hier.</p>}
      {ring && ring.rs.filter((x) => x != null).length > 6 && <Day ring={ring} size={size} />}
      <div className="abt-cta"><Go to={abPointUrl(roadId, p.id)}>Verlauf und Vorhersage</Go><button type="button" onClick={() => { shut(); onMap?.(); }}>{onMap ? 'Auf der Karte' : 'Zurück zur Karte'}</button></div>
    </Sheet>
  );
}
