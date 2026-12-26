/**
 * Runs `fn` once the style is there AND the base map has asked for its first tiles (at the latest `WAIT_MS` after the style).
 *
 * MapLibre sends the tile requests from its first drawn frame after `style.load`. Work done in between — weather layers, their
 * programs, icons — held them back by up to a second on a phone, although the network was free (audit/ladezeit-2s.md). This way
 * both run at the same time. Not waiting for the tiles themselves: the layers still go in long before `load`.
 */
import type maplibregl from 'maplibre-gl';

const WAIT_MS = 250;

export function afterFirstTiles(map: maplibregl.Map, fn: () => void): void {
  map.once('style.load', () => {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      map.off('sourcedataloading', onLoading);
      window.setTimeout(fn, 0);   // after the running frame, so every tile of the view is asked for
    };
    const onLoading = (e: maplibregl.MapSourceDataEvent) => { if (e.tile) go(); };
    const timer = window.setTimeout(go, WAIT_MS);
    map.on('sourcedataloading', onLoading);
  });
}
