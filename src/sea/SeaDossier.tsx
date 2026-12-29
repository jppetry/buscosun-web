/**
 * SN (`audit/seewetter-neu.md`) — the spot dossier „Auf einen Blick“: one page instead of three chapters. Left (phone:
 * on top) an aerial picture with the spot and one sentence, right the official message, one time control and a tile per
 * quantity; a tap on a tile unfolds its details below the row. What is long (official texts, hour table, satellite
 * map, sources) is folded at the end. This file only arranges: every value, text and card comes from `SeaReadout` /
 * `SeaLakeReadout`, so nothing of the former chapters is lost.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SeaSpot } from './seaContract';
import { MS_TO_KN, SEA_PROFILES, type SeaLimits, type SeaProfileId } from './seaProfiles';
import type { SeaBandHour } from './SeaBand';
import { SeaLimitsEditor } from './SeaDock';
import { GLANCE_FILL, PROFILE_FOR, aerialUrl, cap, whenText } from './seaGlance';
import { PickBox, TimeStrip, WarnSign, WindStreaks } from './SeaGlanceParts';
import './seaDossier.css';

/** What the page hands to the dossier besides the content: hours, choice of spot and profile, ways out. */
export interface SeaDossierNav {
  hours: readonly SeaBandHour[]; sel: number; onPick: (i: number) => void; nowMs: number;
  profile: SeaProfileId; onProfile: (p: SeaProfileId) => void;
  limits: SeaLimits; onLimits: (l: SeaLimits | null) => void;
  spotGroups: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, string]>]>; onSpot: (id: string) => void;
  onMap: () => void; onTrip: () => void;
  /** Phone: the share button of the page's top row, which the dossier takes over. */
  share?: ReactNode;
}
export interface SeaDossierTile {
  id: string; label: string; value: string; context: string; spark: ReactNode; detail: ReactNode;
}
export interface SeaDossierFold { id: string; title: string; body: ReactNode; /** Heavy content (a map): built only while open. */ lazy?: boolean }

export default function SeaDossier({ spot, sub, lead, official, nav, tiles, folds, openFold, onFold, note, stale, disclaimer }: {
  spot: SeaSpot; sub: ReactNode; lead: string;
  official: { title: string; text: string; fold: string } | null;
  nav: SeaDossierNav; tiles: readonly SeaDossierTile[]; folds: readonly SeaDossierFold[];
  /** Fold asked for by the address (`tab=gebiet|quellen`). */
  openFold: string | null; onFold?: (id: string, open: boolean) => void;
  /** Under the tiles: at a lake the reason why there is no class. */
  note?: ReactNode; stale?: ReactNode; disclaimer: ReactNode;
}) {
  const [tile, setTile] = useState<string | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(openFold ? [openFold] : []));
  const root = useRef<HTMLDivElement | null>(null), dlg = useRef<HTMLDialogElement | null>(null);
  const lake = !!spot.lake, h = nav.hours[nav.sel] ?? null;
  const toFold = (id: string) => {
    setOpen((o) => new Set(o).add(id));
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'start' })));
  };
  useEffect(() => { if (openFold) toFold(openFold); }, [openFold]);
  // A new spot starts at the top with everything folded.
  const shown = useRef(spot.id);
  useEffect(() => {
    if (shown.current === spot.id) return;
    shown.current = spot.id;
    setTile(null);
    root.current?.closest('.sw-ds-scroll')?.scrollTo({ top: 0 });
  }, [spot.id]);
  const pickTile = (id: string) => {
    const next = tile === id ? null : id;
    setTile(next);
    if (next) requestAnimationFrame(() => root.current?.querySelector('.sd-detail')?.scrollIntoView({ block: 'nearest' }));
  };
  const strip = useMemo(() => {
    const top = Math.max(20, ...nav.hours.map((x) => (x.gustMs ?? 0) * MS_TO_KN));
    return nav.hours.map((x) => ({ t: x.t, h: x.gustMs == null ? 0.12 : Math.max(0.05, (x.gustMs * MS_TO_KN) / top), cls: lake && x.gustMs != null ? 'see' as const : x.cls, night: !x.daylight }));
  }, [nav.hours, lake]);
  const when = h ? whenText(h.t, nav.nowMs) : '';
  return (
    <div className="sd" ref={root} aria-label="Spot-Dossier">
      <Hero spot={spot} sub={sub} lead={lead} nav={nav} hour={h} warn={official ? () => toFold(official.fold) : null} />
      <div className="sd-main">
        {official && (
          <button type="button" className="sd-official" onClick={() => toFold(official.fold)}>
            <WarnSign /><span><b>{official.title}</b><em>{official.text}</em></span><u>Wortlaut</u>
          </button>
        )}
        {stale}
        {strip.length > 0 && h && (
          <div className="sd-time">
            <div className="sd-time-h">
              <b>{when}</b>
              {!lake && <span aria-live="polite"><i className={`sd-dot is-${h.cls}`} />{h.cls === 'passt' ? `Passt ${PROFILE_FOR[nav.profile]}` : h.cls === 'keine' ? `Keine Einstufung: ${h.reason}` : cap(h.reason)}</span>}
            </div>
            <TimeStrip hours={strip} sel={nav.sel} nowMs={nav.nowMs} onPick={nav.onPick} label="Stunde wählen" valueText={when} />
          </div>
        )}
        <div className="sd-tiles">
          {tiles.map((t) => [
            <button key={t.id} type="button" className="sd-tile" data-tile={t.id} aria-expanded={tile === t.id} aria-controls={tile === t.id ? 'sd-detail' : undefined} onClick={() => pickTile(t.id)}>
              <span>{t.label}</span><b className={t.value.length > 9 ? 'is-long' : ''}>{t.value}</b><small>{t.context}</small>{t.spark}
            </button>,
            tile === t.id && <section key={`${t.id}-d`} id="sd-detail" className="sd-detail" aria-label={t.label}>{t.detail}</section>,
          ])}
        </div>
        {note}
        {!lake && (
          <div className="sd-legend">
            <span><i className="sd-dot is-passt" />passt</span><span><i className="sd-dot is-knapp" />knapp</span><span><i className="sd-dot is-ausserhalb" />außerhalb</span><span><i className="sd-dot is-keine" />keine Daten</span>
            <button type="button" className="sd-link" onClick={() => dlg.current?.showModal()}>Meine Grenzen</button>
          </div>
        )}
        <div className="sd-folds">
          {folds.map((f) => (
            <details key={f.id} id={f.id} open={open.has(f.id)} onToggle={(e) => {
              const on = e.currentTarget.open;
              if (on !== open.has(f.id)) { setOpen((o) => { const s = new Set(o); if (on) s.add(f.id); else s.delete(f.id); return s; }); onFold?.(f.id, on); }
            }}>
              <summary>{f.title}</summary>
              {(!f.lazy || open.has(f.id)) && <div className="sd-fold">{f.body}</div>}
            </details>
          ))}
        </div>
        {disclaimer}
      </div>
      <dialog ref={dlg} className="sd-dialog" aria-label="Meine Grenzen" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div>
          <h2>Meine Grenzen {PROFILE_FOR[nav.profile]}</h2>
          <SeaLimitsEditor profile={nav.profile} limits={nav.limits} onLimits={nav.onLimits} />
          <button type="button" className="sd-btn" onClick={() => dlg.current?.close()}>Fertig</button>
        </div>
      </dialog>
    </div>
  );
}

/** Metres of ground per CSS pixel of the picture: wide enough to show shore and water, close enough to see the beach. */
const HERO_M_PER_PX = 3.4;
function Hero({ spot, sub, lead, nav, hour, warn }: { spot: SeaSpot; sub: ReactNode; lead: string; nav: SeaDossierNav; hour: SeaBandHour | null; warn: (() => void) | null }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pic, setPic] = useState<{ url: string; fx: number; fy: number } | null>(null), [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer = 0;
    // Asked once per spot and size class, not per pixel of a resize; the box is filled with `object-fit: cover`.
    const fit = () => {
      const w = Math.ceil(el.clientWidth / 80) * 80, hh = Math.ceil(el.clientHeight / 80) * 80;
      if (!w || !hh) return;
      const wide = w > 700, fx = wide ? 0.7 : 0.5, fy = wide ? 0.42 : 0.38;
      setPic({ url: aerialUrl(spot.lat, spot.lon, w, hh, HERO_M_PER_PX, fx, fy, Math.min(1.5, window.devicePixelRatio || 1)), fx, fy });
    };
    fit();
    const ro = new ResizeObserver(() => { window.clearTimeout(timer); timer = window.setTimeout(fit, 250); });
    ro.observe(el);
    return () => { window.clearTimeout(timer); ro.disconnect(); };
  }, [spot.id, spot.lat, spot.lon]);
  return (
    <div className="sd-hero" ref={ref}>
      {pic && <img key={pic.url} src={pic.url} alt={`Luftbild von ${spot.name}`} className={ready === pic.url ? 'is-in' : ''} style={{ objectPosition: `${pic.fx * 100}% ${pic.fy * 100}%` }} onLoad={() => setReady(pic.url)} onError={() => setReady(null)} />}
      <WindStreaks windKn={hour?.windMs == null ? null : hour.windMs * MS_TO_KN} from={hour?.windDir ?? null} />
      {pic && ready === pic.url && <span className="sd-pin" style={{ left: `${pic.fx * 100}%`, top: `${pic.fy * 100}%` }} />}
      <div className="sd-hero-top">
        <button type="button" className="sd-btn is-light" onClick={nav.onMap}>Zur Karte</button>
        <PickBox label="Spot wählen" value={spot.id} onChange={nav.onSpot} groups={nav.spotGroups} />
        {nav.share}
      </div>
      <div className="sd-hero-tx">
        {warn && <button type="button" className="sd-hero-warn" onClick={warn}><WarnSign />Amtliche Meldung, zuerst lesen</button>}
        <h1>{spot.name}</h1>
        <p className="sd-hero-sub">{sub}</p>
        <p className="sd-lead">{lead}</p>
        <div className="sd-row">
          {!spot.lake && <PickBox label="Mein Profil" value={nav.profile} onChange={(v) => nav.onProfile(v as SeaProfileId)} options={SEA_PROFILES.map((p) => [p.id, p.label] as const)} />}
          <button type="button" className="sd-btn" onClick={nav.onTrip}>Ausfahrt planen</button>
        </div>
      </div>
      <span className="sd-cred">Luftbild: Esri, Maxar, Earthstar Geographics</span>
    </div>
  );
}
/** A list of facts: name, value, one line of context; entries without a value are left out by the caller. */
export function Facts({ rows }: { rows: ReadonlyArray<readonly [string, ReactNode, ReactNode?] | null | false | undefined> }) {
  return <dl className="sd-facts">{rows.map((r) => r && <div key={r[0]}><dt>{r[0]}</dt><dd>{r[1]}{r[2] ? <small>{r[2]}</small> : null}</dd></div>)}</dl>;
}
export const LAKE_FILL = GLANCE_FILL.see;
