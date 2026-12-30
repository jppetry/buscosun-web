/**
 * DWD GeoServer — lightning seen from space.
 *
 * The layer `Accumulated_Flash_Area` is, in the words of its own abstract, „the
 * Accumulated Flash Area based on the MTG Lightning Imager": the optical sensor
 * of EUMETSAT's weather satellite, NOT a ground network (no Sferics/Linet, no
 * strike positions). One picture per minute; measured on 30.12.2026 a flash
 * stays in it for 3–5 minutes, so one picture covers about five minutes.
 * Coverage: the whole field of view, DE, AT and CH alike.
 * CC BY 4.0, commercial OK, no API key.
 */

const WMS_BASE = 'https://maps.dwd.de/geoserver/dwd/wms';
const LAYER = 'dwd:Accumulated_Flash_Area';
/** GeoServer layer local name (ohne `dwd:`) für den TIME-Capabilities-Abruf (P2-2). */
export const LIGHTNING_LAYER_LOCAL = 'Accumulated_Flash_Area';

export function lightningTileTemplate(): string {
  return (
    `${WMS_BASE}` +
    `?service=WMS&version=1.1.0&request=GetMap` +
    `&layers=${encodeURIComponent(LAYER)}` +
    `&styles=` +
    `&bbox={bbox-epsg-3857}` +
    `&width=512&height=512` +
    `&srs=EPSG:3857` +
    `&format=image/png&transparent=true`
  );
}

export const LIGHTNING_ATTRIBUTION =
  'Blitze: <a href="https://www.dwd.de/EN/ourservices/opendata/opendata.html">DWD OpenData</a> ' +
  '(Satellit MTG, EUMETSAT) · CC BY 4.0';
/** Status line of the layer. */
export const LIGHTNING_MODEL = 'MTG Lightning Imager, EUMETSAT/DWD';
