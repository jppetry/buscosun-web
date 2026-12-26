/**
 * Early requests for the base map of a feature page (goal 26.12.2026: every map is there within 2 s).
 *
 * MapLibre asks for the style first, then for the tile list, then for the label fonts — three rounds one after the other, and
 * the first one only once its own code has run. All of these addresses are known beforehand and cacheable, so the page shell
 * names them as preload hints (`scripts/generate-seo.mjs`) and in-app navigation adds the same hints (`router/prefetch.ts`).
 * Only hints: without them the map loads as before.
 */
const HOST = 'https://tiles.openfreemap.org';
const PLANET = `${HOST}/planet`;
const font = (face: string, range: string) => `${HOST}/fonts/Noto%20Sans%20${face}/${range}.pbf`;
const COMMON = [PLANET, font('Regular', '0-255'), font('Regular', '256-511')];
/** The overview tiles also carry names in other scripts (North Africa, the Balkans); a tile is drawn only once all its glyphs are in. */
const OVERVIEW_FONTS = ['512-767', '1536-1791', '8192-8447', '11520-11775'].map((r) => font('Regular', r));
const FONTS_BY_ROUTE: Readonly<Record<string, readonly string[]>> = {
  wetterkarte: OVERVIEW_FONTS, warnungen: OVERVIEW_FONTS, autobahnwetter: OVERVIEW_FONTS,
  gletscher: [font('Italic', '0-255'), font('Bold', '0-255')],
};

/** Base map style per route (the constant of the page's own map component; the Brandradar starts on satellite pictures). */
const STYLE_BY_ROUTE: Readonly<Record<string, string>> = {
  wetterkarte: 'dark', warnungen: 'dark', regenradar: 'dark', autobahnwetter: 'dark', seewetter: 'dark', gletscher: 'positron',
};

export function basemapUrls(routeId: string): readonly string[] {
  const style = STYLE_BY_ROUTE[routeId];
  return style ? [`${HOST}/styles/${style}`, ...COMMON] : [];
}

/** Further label fonts of the route, asked for early on wide screens only (`WIDE`); a phone's line has more urgent things to carry. */
export function basemapFonts(routeId: string): readonly string[] { return FONTS_BY_ROUTE[routeId] ?? []; }
export const WIDE = '(min-width: 768px)';

/** First view of a map: bounds to fit (`[w, s, e, n]`, padding top/right/bottom/left) or a camera. Same numbers as the page's map. */
interface StartView { fit?: number[]; pad?: number[]; padSmall?: number[]; at?: number[]; zoom?: number }
/** `place`: view with a place in the address; without the key such an address gets no early tiles (its camera is not known here). */
const START_VIEWS: Readonly<Record<string, { plain: StartView; place?: StartView }>> = {
  wetterkarte: { plain: { fit: [5.5, 45.5, 17.5, 55.5], pad: [58, 34, 130, 34], padSmall: [70, 14, 190, 14] }, place: { at: [10.5, 50.2], zoom: 5.3 } },
  warnungen: { plain: { fit: [5.5, 45.5, 17.5, 55.5], pad: [58, 34, 130, 34], padSmall: [70, 14, 190, 14] } },
  autobahnwetter: { plain: { fit: [5.5, 46.8, 15.5, 55.2], pad: [24, 24, 24, 24] } },
  seewetter: { plain: { fit: [6.4, 53.4, 12.0, 56.08], pad: [10, 10, 10, 10] } },
};

/**
 * Vector tiles (`z/x/y`) of a start view in a window of `w` × `h` CSS pixels, nearest to the middle first. The map field is the
 * window without header and, on a wide screen, the two side panels — an estimate, the tiles are far coarser than its error.
 * Self-contained (no outer names): the page shell carries its text as an inline script.
 */
export function startTiles(view: StartView, w: number, h: number): string[] {
  const small = w < 768, cw = small ? w : Math.max(320, w - 680), ch = h - 60;
  const px = (lon: number) => (lon + 180) / 360;
  const py = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
  let cx: number, cy: number, zoom: number;
  if (view.fit) {
    const [w0, s0, e0, n0] = view.fit, [t, r, b, l] = (small && view.padSmall) || view.pad || [0, 0, 0, 0];
    const x0 = px(w0), x1 = px(e0), y0 = py(n0), y1 = py(s0);
    zoom = Math.log2(Math.min((cw - l - r) / (512 * (x1 - x0)), (ch - t - b) / (512 * (y1 - y0))));
    const scale = 512 * 2 ** zoom;
    cx = (x0 + x1) / 2 + (r - l) / 2 / scale; cy = (y0 + y1) / 2 + (b - t) / 2 / scale;
  } else { zoom = view.zoom ?? 0; cx = px(view.at![0]); cy = py(view.at![1]); }
  const z = Math.floor(zoom), n = 2 ** z, hw = cw / 2 / (512 * 2 ** zoom), hh = ch / 2 / (512 * 2 ** zoom);
  const out: [number, string][] = [];
  for (let x = Math.floor((cx - hw) * n); x <= Math.floor((cx + hw) * n); x++) {
    for (let y = Math.floor((cy - hh) * n); y <= Math.floor((cy + hh) * n); y++) out.push([Math.hypot(x + 0.5 - cx * n, y + 0.5 - cy * n), `${z}/${x}/${y}`]);
  }
  return out.sort((a, b) => a[0] - b[0]).slice(0, 8).map((o) => o[1]);
}

/**
 * Inline script text for the page shell (`scripts/generate-seo.mjs`): asks for the tiles of the first view while the scripts
 * still load. Wide screens only: on a phone's line the 1 MB of tiles took the bandwidth of the scripts and weather pictures, the
 * page opened a second later (measured 26.12.). Not with a camera of its own in the address (`z=`) and not in data-saver mode. The map finds the tiles in the HTTP cache.
 */
export function earlyTilesScript(routeId: string): string {
  const v = START_VIEWS[routeId];
  if (!v) return '';
  const layerSub = routeId === 'wetterkarte';
  return `(function(){try{var q=new URLSearchParams(location.search),s=location.pathname.split("/").filter(Boolean),v=${JSON.stringify(v)},c=navigator.connection;`
    + `if(innerWidth<768||q.has("z")||c&&c.saveData)return;var p=q.has("olat")||s.length>${layerSub ? 2 : 1},w=p?v.place:v.plain;if(!w)return;`
    + `var t=(${startTiles.toString()})(w,innerWidth,innerHeight);`
    + `fetch(${JSON.stringify(PLANET)}).then(function(r){return r.json()}).then(function(j){t.forEach(function(k){fetch(j.tiles[0].replace("{z}/{x}/{y}",k)).then(function(r){return r.arrayBuffer()}).catch(function(){})})}).catch(function(){})`
    + `}catch(e){}})()`;
}

/** Adds the hints for an in-app visit; the shell of a direct visit has them already. */
export function warmBasemap(routeId: string): void {
  if (typeof document === 'undefined') return;
  const wide = window.matchMedia?.(WIDE).matches;
  for (const href of [...basemapUrls(routeId), ...(wide ? basemapFonts(routeId) : [])]) {
    if (document.querySelector(`link[rel="preload"][href="${href}"]`)) continue;
    const l = document.createElement('link');
    l.rel = 'preload'; l.as = 'fetch'; l.crossOrigin = ''; l.href = href;
    document.head.appendChild(l);
  }
}
