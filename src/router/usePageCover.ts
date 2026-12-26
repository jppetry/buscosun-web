/**
 * Start cover of a feature page (buscosun mark + ring, `<AppLoader cover done={shown} />`): stays over the page until the page's
 * main data are in AND, if the page has a map, its base map is drawn — and never longer than `COVER_LIMIT_MS` after the view was
 * opened (goal 26.12.2026: every map is there within 2 s). What is still missing then comes in on the open page and is
 * named there (`pending`); the layer lists and cards show their own loading state. Shown once per page visit.
 *
 * "Base map drawn" asks only for the sources of the map STYLE. Before, every source had to be complete, so one slow foreign
 * picture service held a finished page back (Regenradar: radar drawn after 3.7 s, page free after 20 s).
 *
 * `map` null with `needMap` true = the map is not there yet (the cover waits); `needMap` false = a page without a map.
 */
import { useEffect, useState } from 'react';
import type maplibregl from 'maplibre-gl';
import { sinceViewStart } from '../map/loadTimes';

/** The cover leaves at the latest this long after the view was opened; with its fade-out (0.2 s) the page is free at 2 s. */
export const COVER_LIMIT_MS = 1800;

/** Ids of the base map's own sources: the vector tiles, for a picture base map (satellite) its raster tiles. */
function baseSources(map: maplibregl.Map): string[] {
  const sources = Object.entries(map.getStyle()?.sources ?? {});
  const vector = sources.filter(([, s]) => s.type === 'vector');
  return (vector.length ? vector : sources.filter(([, s]) => s.type === 'raster').slice(0, 1)).map(([id]) => id);
}

/** `done`: the cover is off. `pending`: what is still missing on the open page (the loader names it in a small hint), at most `HINT_MAX_MS`. */
export interface PageCover { done: boolean; pending: 'map' | 'data' | null }
const HINT_MAX_MS = 20_000;

export function usePageCover(map: maplibregl.Map | null, dataReady: boolean, needMap = true): PageCover {
  const [mapReady, setMapReady] = useState(!needMap);
  const [shown, setShown] = useState(false);
  const [hintOver, setHintOver] = useState(false);
  useEffect(() => {
    if (!needMap || !map || mapReady) return;
    let ids: string[] = [];
    // A source without any tile yet also counts as "loaded" for MapLibre, so one tile must have arrived first (`idle` needs no
    // such proof: it only comes when nothing is outstanding).
    let tileSeen = false;
    const loaded = () => {
      try {
        if (!ids.length) ids = baseSources(map);
        return ids.length > 0 && ids.every((id) => map.getSource(id) && map.isSourceLoaded(id));
      } catch { return false; /* style not there yet */ }
    };
    const onData = (e: maplibregl.MapSourceDataEvent) => { if (e.tile && ids.includes(e.sourceId)) tileSeen = true; };
    // Asked after a drawn frame, so what counts as loaded is on the screen as well.
    const onRender = () => { if (loaded() && tileSeen) setMapReady(true); };
    const onIdle = () => { if (loaded()) setMapReady(true); };
    map.on('sourcedata', onData);
    map.on('idle', onIdle);
    map.on('render', onRender);
    return () => { map.off('sourcedata', onData); map.off('idle', onIdle); map.off('render', onRender); };
  }, [map, needMap, mapReady]);
  const ready = mapReady && dataReady;
  // For `scripts/perf-ready.mjs`: when the data and the base map really were there, also after the time limit.
  useEffect(() => { if (dataReady) performance.mark('buscosun:ready:data'); }, [dataReady]);
  useEffect(() => { if (mapReady && needMap) performance.mark('buscosun:ready:map'); }, [mapReady, needMap]);
  useEffect(() => { if (ready) setShown(true); }, [ready]);
  useEffect(() => {
    const t = window.setTimeout(() => setShown(true), Math.max(0, COVER_LIMIT_MS - sinceViewStart()));
    const h = window.setTimeout(() => setHintOver(true), HINT_MAX_MS);
    return () => { window.clearTimeout(t); window.clearTimeout(h); };
  }, []);
  return { done: shown, pending: !shown || hintOver ? null : !mapReady ? 'map' : !dataReady ? 'data' : null };
}
