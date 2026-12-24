// ERZEUGT — NICHT VON HAND AENDERN.
// Quelle: src/share/edgeShare.ts (und der Baum darunter).
// Neu bauen: npm run edge:share · Pruefen: npm run verify:share
// Warum ein Buendel: Deno verlangt Datei-Endungen an jedem Import, der
// App-Baum hat keine. Es ist DERSELBE Parser, nur zusammengezogen.

// src/fusionExplainer/fxFlag.ts
var FUSION_EXPLAINER_LIVE = true;

// src/map/layerTypes.ts
var ALL_LAYER_KEYS = [
  "wind",
  "gust",
  "nowcast",
  "temp",
  "clouds",
  "sat",
  "lightning",
  "lightningfc",
  "stations",
  "confidence",
  "snowline",
  "flownowcast",
  "poprob",
  "thunder",
  "snow",
  "rotation",
  "cells",
  "hail",
  "warnings"
];

// src/share/shareSchema.ts
var SHARE_URL_HARD_MAX = 1500;
var SHARE_BLOCKED_KEYS = /* @__PURE__ */ new Set([
  "lz",
  "radarcdn",
  "radarimg",
  "rvdwd",
  "precipdwd",
  "d2dwd",
  "konraddwd",
  "repackraw",
  "repackrun",
  "bh",
  "ta",
  "afEst",
  "tour",
  "anchor",
  "startnow",
  "fast",
  "embed",
  "debug",
  "qa"
]);
var TRACKING_RE = /^(utm_|fbclid$|gclid$|msclkid$|mc_eid$|igshid$|ref$|referrer$)/i;
function isShareableKey(key) {
  return !SHARE_BLOCKED_KEYS.has(key) && !TRACKING_RE.test(key);
}
function shareableExtras(extra) {
  return extra.filter(([k]) => isShareableKey(k));
}
var roundTo = (n, digits) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};
var TIME_GRID_MS = 6e5;
function formatValidTime(ms) {
  return new Date(Math.round(ms / TIME_GRID_MS) * TIME_GRID_MS).toISOString().slice(0, 16) + "Z";
}
function parseValidTime(s) {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2})(?::(\d{2}))?)?Z?$/.exec(s.trim());
  if (!m) return null;
  const h = m[4] ? +m[4] : 0, min = m[5] ? +m[5] : 0;
  if (h > 23 || min > 59) return null;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], h, min);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10) === `${m[1]}-${m[2]}-${m[3]}` ? ms : null;
}

// src/share/placeSlug.ts
function toSlug(name) {
  return name.normalize("NFC").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}
function isSlugShape(s) {
  return !!s && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && s.length <= 80;
}
function deSlugName(slug) {
  return slug.split("-").filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}
var PLACE_SNAP_KM = 0.5;
function distanceKm(aLat, aLon, bLat, bLon) {
  const kx = Math.cos((aLat + bLat) / 2 * (Math.PI / 180)) * 111.32;
  const dx = (bLon - aLon) * kx;
  const dy = (bLat - aLat) * 110.57;
  return Math.hypot(dx, dy);
}

// src/router/urlState.ts
var LAYER_SLUGS = {
  wind: "wind",
  gust: "boeen",
  nowcast: "niederschlag",
  temp: "temperatur",
  clouds: "bewoelkung",
  sat: "satellit",
  lightning: "blitze",
  lightningfc: "blitzprognose",
  stations: "stationen",
  confidence: "sicherheit",
  snowline: "schneegrenze",
  flownowcast: "flow-nowcast",
  poprob: "regen-chance",
  thunder: "gewitter",
  snow: "schnee",
  rotation: "rotation",
  cells: "zellbahnen",
  hail: "hagel",
  warnings: "warnungen"
};
var LAYER_SLUG_TITLE = {
  wind: "Windkarte",
  gust: "Böenkarte",
  nowcast: "Niederschlagskarte",
  temp: "Temperaturkarte",
  clouds: "Bewölkungskarte",
  sat: "Satellitenbild",
  lightning: "Blitzkarte",
  lightningfc: "Blitzprognose",
  stations: "Wetterstationen",
  confidence: "Vorhersage-Sicherheit",
  snowline: "Schneefallgrenze",
  flownowcast: "Flow-Nowcast",
  poprob: "Regenwahrscheinlichkeit",
  thunder: "Gewitterpotenzial",
  snow: "Schneekarte",
  rotation: "Rotationspotenzial",
  cells: "Zellbahnen",
  hail: "Hagelkarte",
  warnings: "Amtliche Warnungen"
};
var LAYER_SLUG_DESCRIPTION = {
  wind: "Wind in 10 m Höhe als animierte Partikel über einer Heatmap — DWD ICON-D2, 2,2 km, bis 12 h voraus; Höhenwind 850/700/500 hPa ebenfalls aus ICON-D2.",
  gust: "Spitzenböen bis 24 h voraus als Fläche über DACH — DWD ICON-D2 vmax_10m, 2,2 km; für Kran, Gerüst, Drohne, Segeln und Zeltaufbau.",
  nowcast: "Gemessenes Landesradar als DACH-Komposit: RADOLAN-RV (DE, bis 2 h), INCA (AT, bis 3 h), MeteoSchweiz — bewusst ohne Modellverlängerung.",
  temp: "2-m-Temperatur aus DWD ICON-D2, je Pixel auf das echte Gelände höhenkorrigiert — stündlich bis 24 h voraus für DE, AT und CH.",
  clouds: "Bewölkung in drei Stockwerken (tief, mittel, hoch) aus DWD ICON-D2 — für Foto-Licht, Astro-Nächte und die Frage, ob die Sonne durchkommt.",
  sat: "Meteosat-Satellitenbild über der Wetterkarte: Europa in Echtfarbe/Infrarot (1 km) oder Welt-Infrarot (3 km), alle 3 Stunden via DWD OpenData.",
  lightning: "Gemessene Blitzeinschläge der letzten 60 Minuten aus dem DWD-Blitzortungsnetz — die Messung zum Gewitter, etwa alle 10 Minuten erneuert.",
  lightningfc: "Blitzpotenzial bis 12 h voraus: der Lightning Potential Index (lpi_max) aus DWD ICON-D2 als Fläche über DACH — Prognose, nicht Messung.",
  stations: "Rund 1 000 amtliche Messstationen in DE, AT und CH mit Live-Werten: DWD, GeoSphere TAWES und MeteoSchweiz SMN — per Klick abrufbar.",
  confidence: "Wo die Wettervorhersage unsicher ist, als Schraffur: Ensemble-Spread beim Regen (DE) oder Klimatologie mal Laufvergleich bei der Temperatur.",
  snowline: "Die Linie zwischen Regen und Schnee über DE, AT und CH — aus dem höhenkorrigierten ICON-D2-Feld mit gelernter Orts-Korrektur, stündlich bis 24 h.",
  flownowcast: "Das RADOLAN-Radarbild eine Stunde weitergeschoben: Optical-Flow-Extrapolation ohne Training — nur Deutschland, nur beobachtete Bewegung.",
  poprob: "Regenwahrscheinlichkeit in Prozent für die nächste Stunde aus einem 15-Member-Flow-Ensemble auf RADOLAN — kalibriert, nur Deutschland.",
  thunder: "Gewitterpotenzial 0–100 aus CAPE, CIN und Blitzbereitschaft (LPI) — DWD ICON-D2, 2,2 km, bis 12 h voraus für DE, AT und CH.",
  snow: "Schneedecke und Neuschnee in Zentimetern als Fläche über DACH — DWD ICON-D2 h_snow und snow_gsp, umschaltbar; Modell, keine Messung.",
  rotation: "Experten-Layer: Modell-Verdachtsflächen für rotierende Gewitter aus ICON-D2 Updraft-Helicity und Supercell-Index — konservativ, kein Warnprodukt.",
  cells: "Gewitterzellen mit amtlicher Zugbahn, Zeitmarken und Unsicherheitstrichter aus DWD KONRAD3D — alle 5 Minuten, bis 60 Minuten voraus.",
  hail: "Hagelerkennung aus zwei Radarprodukten: MeteoSchweiz MESHS/POH als Fläche (Apr–Sep) und DWD-KONRAD-Hagelzellen — Ostösterreich ohne Quelle.",
  warnings: "Amtliche Wetterwarnungen von DWD und MeteoSchweiz wortwörtlich auf der Karte — landkreisgenau, alle 5 Minuten; Österreich folgt."
};
var SLUG_TO_LAYER = Object.fromEntries(
  Object.entries(LAYER_SLUGS).map(([k, s]) => [s, k])
);
function layerFromSlug(slug) {
  if (!slug) return null;
  return SLUG_TO_LAYER[slug] ?? null;
}
var NO_LAYERS = "-";
function layersFromRoute(primarySlug, l) {
  const invalid = [];
  const primary = primarySlug ? layerFromSlug(primarySlug) : null;
  if (primarySlug && !primary) invalid.push(primarySlug);
  const set = /* @__PURE__ */ new Set();
  if (primary) set.add(primary);
  let noLayers = false;
  if (l === NO_LAYERS) {
    noLayers = true;
  } else if (l) {
    for (const s of l.split(",")) {
      if (!s) continue;
      const k = layerFromSlug(s);
      if (k) set.add(k);
      else invalid.push(s);
    }
  }
  const all = ALL_LAYER_KEYS.filter((k) => set.has(k));
  return { primary, all, invalid, noLayers };
}
var QUERY_ORDER = ["lat", "lon", "z", "t", "l", "modell", "mode", "radar", "ort", "olat", "olon", "land"];
var KNOWN_KEYS = new Set(QUERY_ORDER);
var r4 = (n) => roundTo(n, 4);
var rz = (n) => roundTo(n, 1);
var ZOOM_MIN = 2;
var ZOOM_MAX = 18;
function finite(s) {
  if (s == null || s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
function hourFromValidTimeDetailed(t, nowMs) {
  const ms = parseValidTime(t) ?? Date.parse(t);
  if (!Number.isFinite(ms)) return { hour: null, past: false, atMs: null };
  const h = Math.round((ms - nowMs) / 36e5 * 10) / 10;
  return h < 0 ? { hour: 0, past: true, atMs: ms } : { hour: h, past: false, atMs: ms };
}
var COUNTRIES = ["DE", "AT", "CH"];
function countryFrom(s) {
  if (!s) return null;
  const up = s.toUpperCase();
  return COUNTRIES.includes(up) ? up : null;
}
function parseMapSearch(search, nowMs, isModel = () => true) {
  const p = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const invalid = [];
  const extra = [];
  for (const [k, v] of p.entries()) if (!KNOWN_KEYS.has(k)) extra.push([k, v]);
  let cam = null;
  const lat = finite(p.get("lat")), lon = finite(p.get("lon")), z = finite(p.get("z"));
  const hasCam = p.has("lat") || p.has("lon") || p.has("z");
  if (hasCam) {
    if (lat != null && lon != null && z != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && z >= ZOOM_MIN && z <= ZOOM_MAX) {
      cam = { lat: r4(lat), lon: r4(lon), zoom: rz(z) };
    } else {
      for (const k of ["lat", "lon", "z"]) if (p.has(k)) invalid.push(k);
    }
  }
  let hour;
  let timePast;
  let wantedAtMs;
  if (p.has("t")) {
    const { hour: h, past, atMs } = hourFromValidTimeDetailed(p.get("t") ?? "", nowMs);
    if (h == null) invalid.push("t");
    else {
      hour = h;
      wantedAtMs = atMs ?? void 0;
      if (past) timePast = true;
    }
  }
  const l = p.get("l");
  let model = null;
  if (p.has("modell")) {
    const m = p.get("modell") ?? "";
    if (m && m !== "native" && isModel(m)) model = m;
    else invalid.push("modell");
  }
  let point;
  if (p.has("mode")) {
    const m = p.get("mode");
    if (m === "fusion" || m === "native") point = m;
    else invalid.push("mode");
  }
  let radar;
  if (p.has("radar")) {
    const r = p.get("radar");
    if (r === "0") radar = false;
    else if (r === "1") radar = true;
    else invalid.push("radar");
  }
  let place = null;
  const country = countryFrom(p.get("land"));
  if (p.has("land") && !country) invalid.push("land");
  if (p.has("ort") || p.has("olat") || p.has("olon")) {
    const name = (p.get("ort") ?? "").trim();
    const olat = finite(p.get("olat")), olon = finite(p.get("olon"));
    if (olat != null && olon != null && Math.abs(olat) <= 90 && Math.abs(olon) <= 180) {
      place = { name, lat: r4(olat), lon: r4(olon), country: country ?? "DE" };
    } else {
      for (const k of ["ort", "olat", "olon"]) if (p.has(k)) invalid.push(k);
    }
  }
  return { cam, hour, timePast, wantedAtMs, l, model, point, radar, place, country, invalid, extra };
}

// src/share/ogCard.ts
var OG_APP_DIR = "/og/app";
var OG_WIDTH = 1200;
var OG_HEIGHT = 630;
var OG_CARD_ROUTES = [
  "wetterkarte",
  "warnungen",
  "regenradar",
  "tourenplanung",
  "wetterarchiv",
  "atmosphaere",
  "globus",
  "waldbrand",
  "feedback",
  "validierung",
  "seewetter",
  "gletscher",
  "autobahnwetter"
];
function hasOgCard(routeId) {
  return !!routeId && OG_CARD_ROUTES.includes(routeId);
}
function ogCardSlug(routeId, viewSlug) {
  return viewSlug ? `${routeId}-${viewSlug}` : routeId;
}
function ogCardPath(routeId, viewSlug) {
  if (!hasOgCard(routeId)) return null;
  return `${OG_APP_DIR}/${ogCardSlug(routeId, OG_CARD_ROUTE_ONLY.includes(routeId) ? null : viewSlug)}.png`;
}
var OG_CARD_ROUTE_ONLY = ["seewetter"];

// src/road/roadSeo.ts
var ROAD_SEO_MOTORWAYS = [
  ["a1", "A 1", "Heiligenhafen bis Saarbrücken"],
  ["a7", "A 7", "Flensburg bis Füssen"],
  ["a8", "A 8", "Karlsruhe, Stuttgart bis Salzburg"],
  ["a2", "A 2", "Oberhausen bis Berlin"],
  ["a9", "A 9", "Berlin bis München"],
  ["a3", "A 3", "Emmerich bis Passau"],
  ["a4", "A 4", "Aachen bis Görlitz"],
  ["a44", "A 44", "Aachen bis Kassel"],
  ["a6", "A 6", "Saarbrücken bis Waidhaus"],
  ["a45", "A 45", "Dortmund bis Seligenstädter Dreieck"],
  ["a96", "A 96", "Lindau bis München"],
  ["a93", "A 93", "Hof bis Kufstein"],
  ["a99", "A 99", "Autobahnring München"],
  ["a71", "A 71", "Sangerhausen bis Schweinfurt"],
  ["a5", "A 5", "Hattenbach bis Basel"],
  ["a61", "A 61", "Venlo bis Hockenheim"],
  ["a20", "A 20", "Bad Segeberg bis Uckermark"],
  ["a46", "A 46", "Düsseldorf bis Sauerland"],
  ["a73", "A 73", "Suhl bis Nürnberg"],
  ["a31", "A 31", "Emden bis Bottrop"]
];
function roadSeoQuery(slug) {
  return slug.toUpperCase();
}
function roadSeoSubs() {
  return ROAD_SEO_MOTORWAYS.map(([slug, , span]) => {
    const q = roadSeoQuery(slug);
    return {
      slug,
      title: `Autobahnwetter ${q} — Glätte, Wetter und Fahrbahntemperatur`,
      description: `Wetter und Glätte auf der ${q} (${span}): Fahrbahntemperatur und -zustand der Glättemeldeanlagen alle 15 Minuten, Prognose bis 48 h.`
    };
  });
}

// src/fire/fireLink.ts
var FIRE_LINK_SEGMENT = "brand";
var DET_RE = /^(-?\d{1,3}\.\d{5})_(-?\d{1,3}\.\d{5})_(\d{12,13})$/;
var EFFIS_RE = /^effis-([A-Za-z0-9._-]{1,40})$/;
var p2 = (n) => String(n).padStart(2, "0");
function decodeTime(s) {
  if (s.length === 13) {
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  const y = Number(s.slice(0, 4)), mo = Number(s.slice(4, 6)), d = Number(s.slice(6, 8));
  const h = Number(s.slice(8, 10)), mi = Number(s.slice(10, 12));
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const ms = Date.UTC(y, mo - 1, d, h, mi);
  const back = new Date(ms);
  return back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? ms : null;
}
function parseFireLink(slug) {
  if (!slug) return null;
  const e = EFFIS_RE.exec(slug);
  if (e) return { kind: "effis", slug, effisId: e[1] };
  const m = DET_RE.exec(slug);
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  const acqMs = decodeTime(m[3]);
  if (acqMs == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { kind: "detection", slug, lat, lon, acqMs, latStr: m[1], lonStr: m[2] };
}
function fireTimeText(ms) {
  const d = new Date(ms);
  return `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}, ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())} Uhr UTC`;
}
var deg = (v, pos, neg) => `${Math.abs(v).toFixed(2).replace(".", ",")}° ${v >= 0 ? pos : neg}`;
var fireCoordText = (lat, lon) => `${deg(lat, "N", "S")}, ${deg(lon, "E", "W")}`;
function describeFireLink(t) {
  if (t.kind === "effis") {
    return {
      title: "Brandfläche (EFFIS) — Brandradar",
      description: `Von EFFIS kartierte Brandfläche, Kennung ${t.effisId}. Die Seite zeigt Lage, Fläche und Quellen dieses Brandes. Datenseite des Brandradars, keine amtliche Warnung.`
    };
  }
  return {
    title: `Brand bei ${fireCoordText(t.lat, t.lon)} — Brandradar`,
    description: `Erste Satellitendetektion dieses Brandes: ${fireTimeText(t.acqMs)} (NASA FIRMS). Die Seite zeigt Lage, Verlauf und Quellen. Detektionen sind unbestätigt, solange keine Kartierung sie stützt — Datenseite des Brandradars, keine amtliche Warnung.`
  };
}

// src/share/hourOffset.ts
var HOUR = 36e5;
var baseHour = (nowMs) => Math.floor(nowMs / HOUR) * HOUR;
var hoursToParam = (t, nowMs) => formatValidTime(baseHour(nowMs) + t * HOUR);

// src/road/roadLink.ts
var ROAD_KM_SLUG_RE = /^km-(\d{3,4})$/;
var ROAD_CORRIDOR_SLUG_RE = /^[a-z][a-z0-9]{0,4}(?:-\d{1,2})?$/;
var SEG_ID_RE = /^([AB]\d{1,3}[A-Z]?)(?:\.(\d{1,2}))?-(\d{3,4})$/;
function roadLinkPartsOf(segId) {
  const m = segId ? SEG_ID_RE.exec(segId) : null;
  if (!m) return null;
  return { corridor: `${m[1].toLowerCase()}${m[2] ? `-${m[2]}` : ""}`, kmSlug: `km-${m[3]}`, km: Number(m[3]) };
}
var roadTimeToParam = hoursToParam;
function roadCorridorLabel(corridor) {
  if (!ROAD_CORRIDOR_SLUG_RE.test(corridor)) return null;
  const m = /^([a-z][a-z0-9]*?)(?:-(\d{1,2}))?$/.exec(corridor);
  return m ? `${m[1].toUpperCase()}${m[2] ? ` (Teilstrecke ${m[2]})` : ""}` : null;
}
function describeRoadLink(corridor, kmSlug, validAtMs, whenText) {
  const road = corridor ? roadCorridorLabel(corridor) : null;
  if (!road) return null;
  const km = kmSlug ? ROAD_KM_SLUG_RE.exec(kmSlug) : null;
  const where = km ? `${road}, Abschnitt ab km ${Number(km[1])}` : road;
  const when = validAtMs != null && whenText ? ` · Prognose ${whenText}` : "";
  return {
    title: `${where} — Autobahnwetter${when}`,
    description: km ? `Wetterbedingte Hinweise auf dem Abschnitt ab km ${Number(km[1])} der ${road}: Regeln über Messwerte der Glättemeldeanlagen und die Prognose von buscosun Fusion. Der Link zeigt immer die aktuelle Lage. Keine amtliche Verkehrs- oder Wetterwarnung.` : `Fahrbahn- und Wetterlage entlang der ${road}: Messwerte der Glättemeldeanlagen und Prognose von buscosun Fusion. Der Link zeigt immer die aktuelle Lage. Keine amtliche Verkehrs- oder Wetterwarnung.`
  };
}

// src/sea/seaSpotNames.ts
var SEA_SPOT_NAMES = {
  "borkum": ["Borkum Nordstrand", "nordsee"],
  "juist": ["Juist", "nordsee"],
  "norderney": ["Norderney Nordstrand", "nordsee"],
  "norddeich": ["Norddeich", "nordsee"],
  "langeoog": ["Langeoog", "nordsee"],
  "spiekeroog": ["Spiekeroog", "nordsee"],
  "wangerooge": ["Wangerooge", "nordsee"],
  "schillig": ["Schillig", "nordsee"],
  "wilhelmshaven": ["Wilhelmshaven Südstrand", "nordsee"],
  "dangast": ["Dangast (Jadebusen)", "nordsee"],
  "cuxhaven-duhnen": ["Cuxhaven-Duhnen", "nordsee"],
  "helgoland": ["Helgoland Düne", "nordsee"],
  "buesum": ["Büsum", "nordsee"],
  "st-peter-ording": ["St. Peter-Ording", "nordsee"],
  "pellworm": ["Pellworm", "nordsee"],
  "husum": ["Husum Dockkoog", "nordsee"],
  "amrum": ["Amrum Kniepsand", "nordsee"],
  "foehr-wyk": ["Föhr Wyk", "nordsee"],
  "sylt-hoernum": ["Sylt Hörnum", "nordsee"],
  "sylt-westerland": ["Sylt Westerland", "nordsee"],
  "sylt-list": ["Sylt List", "nordsee"],
  "elbe-wittenbergen": ["Elbe Wittenbergen", "nordsee"],
  "flensburg": ["Flensburg Solitüde", "ostsee"],
  "holnis": ["Glücksburg Holnis", "ostsee"],
  "schleimuende": ["Schleimünde", "ostsee"],
  "damp": ["Damp", "ostsee"],
  "eckernfoerde": ["Eckernförde", "ostsee"],
  "kiel-schilksee": ["Kiel-Schilksee", "ostsee"],
  "laboe": ["Laboe", "ostsee"],
  "schoenberger-strand": ["Schönberger Strand", "ostsee"],
  "hohwacht": ["Hohwacht", "ostsee"],
  "heiligenhafen": ["Heiligenhafen", "ostsee"],
  "grossenbrode": ["Großenbrode", "ostsee"],
  "fehmarn-gruener-brink": ["Fehmarn Grüner Brink", "ostsee"],
  "fehmarn-wulfen": ["Fehmarn Wulfener Hals", "ostsee"],
  "fehmarn-burgtiefe": ["Fehmarn Südstrand", "ostsee"],
  "groemitz": ["Grömitz", "ostsee"],
  "pelzerhaken": ["Pelzerhaken", "ostsee"],
  "scharbeutz": ["Scharbeutz", "ostsee"],
  "travemuende": ["Travemünde", "ostsee"],
  "boltenhagen": ["Boltenhagen", "ostsee"],
  "poel": ["Insel Poel", "ostsee"],
  "rerik": ["Rerik (Salzhaff)", "ostsee"],
  "kuehlungsborn": ["Kühlungsborn", "ostsee"],
  "warnemuende": ["Warnemünde", "ostsee"],
  "graal-mueritz": ["Graal-Müritz", "ostsee"],
  "ahrenshoop": ["Ahrenshoop", "ostsee"],
  "zingst": ["Zingst", "ostsee"],
  "hiddensee": ["Hiddensee Vitte", "ostsee"],
  "juliusruh": ["Juliusruh", "ostsee"],
  "binz": ["Binz", "ostsee"],
  "goehren": ["Göhren", "ostsee"],
  "lubmin": ["Lubmin (Greifswalder Bodden)", "ostsee"],
  "zinnowitz": ["Usedom Zinnowitz", "ostsee"],
  "heringsdorf": ["Usedom Heringsdorf", "ostsee"],
  "ueckermuende": ["Ueckermünde (Stettiner Haff)", "ostsee"],
  "roemoe": ["Rømø Lakolk", "nordsee", "DK"],
  "fanoe": ["Fanø Bad", "nordsee", "DK"],
  "hvide-sande": ["Hvide Sande", "nordsee", "DK"],
  "als-kegnaes": ["Als Kegnæs", "ostsee", "DK"],
  "langeland-bagenkop": ["Langeland Bagenkop", "ostsee", "DK"],
  "aeroe-marstal": ["Ærø Marstal", "ostsee", "DK"],
  "middelfart": ["Middelfart (Kleiner Belt)", "ostsee", "DK"],
  "gedser": ["Gedser", "ostsee", "DK"],
  "genfersee-genf": ["Genf", "binnensee", null, "Genfersee"],
  "genfersee-nyon": ["Nyon", "binnensee", null, "Genfersee"],
  "genfersee-lausanne": ["Lausanne", "binnensee", null, "Genfersee"],
  "genfersee-vevey-montreux": ["Vevey / Montreux", "binnensee", null, "Genfersee"],
  "genfersee-le-bouveret": ["Le Bouveret", "binnensee", null, "Genfersee"],
  "bodensee-konstanz": ["Konstanz", "binnensee", null, "Bodensee"],
  "bodensee-radolfzell": ["Radolfzell", "binnensee", null, "Bodensee"],
  "bodensee-ueberlingen": ["Überlingen", "binnensee", null, "Bodensee"],
  "bodensee-friedrichshafen": ["Friedrichshafen", "binnensee", null, "Bodensee"],
  "bodensee-lindau": ["Lindau", "binnensee", null, "Bodensee"],
  "bodensee-bregenz": ["Bregenz", "binnensee", null, "Bodensee"],
  "bodensee-romanshorn": ["Romanshorn", "binnensee", null, "Bodensee"],
  "bodensee-kreuzlingen": ["Kreuzlingen", "binnensee", null, "Bodensee"],
  "neusiedler-see-neusiedl": ["Neusiedl am See", "binnensee", null, "Neusiedler See"],
  "neusiedler-see-podersdorf": ["Podersdorf", "binnensee", null, "Neusiedler See"],
  "neusiedler-see-rust": ["Rust", "binnensee", null, "Neusiedler See"],
  "neusiedler-see-moerbisch": ["Mörbisch", "binnensee", null, "Neusiedler See"],
  "neuenburgersee-neuchatel": ["Neuchâtel", "binnensee", null, "Neuenburgersee"],
  "neuenburgersee-yverdon": ["Yverdon-les-Bains", "binnensee", null, "Neuenburgersee"],
  "neuenburgersee-estavayer": ["Estavayer-le-Lac", "binnensee", null, "Neuenburgersee"],
  "lago-maggiore-locarno": ["Locarno", "binnensee", null, "Lago Maggiore"],
  "lago-maggiore-ascona": ["Ascona", "binnensee", null, "Lago Maggiore"],
  "mueritz-waren": ["Waren", "binnensee", null, "Müritz"],
  "mueritz-roebel": ["Röbel", "binnensee", null, "Müritz"],
  "mueritz-klink": ["Klink", "binnensee", null, "Müritz"],
  "vierwaldstaettersee-luzern": ["Luzern", "binnensee", null, "Vierwaldstättersee"],
  "vierwaldstaettersee-kuessnacht": ["Küssnacht", "binnensee", null, "Vierwaldstättersee"],
  "vierwaldstaettersee-buochs": ["Buochs", "binnensee", null, "Vierwaldstättersee"],
  "vierwaldstaettersee-flueelen": ["Flüelen", "binnensee", null, "Vierwaldstättersee"],
  "zuerichsee-zuerich": ["Zürich", "binnensee", null, "Zürichsee"],
  "zuerichsee-waedenswil": ["Wädenswil", "binnensee", null, "Zürichsee"],
  "zuerichsee-rapperswil": ["Rapperswil", "binnensee", null, "Zürichsee"],
  "chiemsee-prien": ["Prien", "binnensee", null, "Chiemsee"],
  "chiemsee-seebruck": ["Seebruck", "binnensee", null, "Chiemsee"],
  "chiemsee-chieming": ["Chieming", "binnensee", null, "Chiemsee"],
  "schweriner-see-schwerin": ["Schwerin (Zippendorf)", "binnensee", null, "Schweriner See"],
  "schweriner-see-bad-kleinen": ["Bad Kleinen", "binnensee", null, "Schweriner See"],
  "starnberger-see-starnberg": ["Starnberg", "binnensee", null, "Starnberger See"],
  "starnberger-see-tutzing": ["Tutzing", "binnensee", null, "Starnberger See"],
  "starnberger-see-seeshaupt": ["Seeshaupt", "binnensee", null, "Starnberger See"],
  "luganersee-lugano": ["Lugano", "binnensee", null, "Luganersee"],
  "luganersee-morcote": ["Morcote", "binnensee", null, "Luganersee"],
  "thunersee-thun": ["Thun", "binnensee", null, "Thunersee"],
  "thunersee-spiez": ["Spiez", "binnensee", null, "Thunersee"],
  "ammersee-herrsching": ["Herrsching", "binnensee", null, "Ammersee"],
  "ammersee-diessen": ["Dießen", "binnensee", null, "Ammersee"],
  "ammersee-stegen": ["Stegen", "binnensee", null, "Ammersee"],
  "attersee-seewalchen": ["Seewalchen", "binnensee", null, "Attersee"],
  "attersee-attersee": ["Attersee am Attersee", "binnensee", null, "Attersee"],
  "attersee-weissenbach": ["Weißenbach", "binnensee", null, "Attersee"],
  "bielersee-biel": ["Biel", "binnensee", null, "Bielersee"],
  "bielersee-erlach": ["Erlach", "binnensee", null, "Bielersee"],
  "plauer-see-plau": ["Plau am See", "binnensee", null, "Plauer See"],
  "plauer-see-alt-schwerin": ["Alt Schwerin", "binnensee", null, "Plauer See"],
  "zugersee-zug": ["Zug", "binnensee", null, "Zugersee"],
  "zugersee-arth": ["Arth", "binnensee", null, "Zugersee"],
  "kummerower-see-kummerow": ["Kummerow", "binnensee", null, "Kummerower See"],
  "brienzersee-brienz": ["Brienz", "binnensee", null, "Brienzersee"],
  "brienzersee-boenigen": ["Bönigen", "binnensee", null, "Brienzersee"],
  "steinhuder-meer-steinhude": ["Steinhude", "binnensee", null, "Steinhuder Meer"],
  "steinhuder-meer-mardorf": ["Mardorf", "binnensee", null, "Steinhuder Meer"],
  "grosser-ploener-see-ploen": ["Plön", "binnensee", null, "Großer Plöner See"],
  "traunsee-gmunden": ["Gmunden", "binnensee", null, "Traunsee"],
  "traunsee-ebensee": ["Ebensee", "binnensee", null, "Traunsee"],
  "walensee-weesen": ["Weesen", "binnensee", null, "Walensee"],
  "walensee-walenstadt": ["Walenstadt", "binnensee", null, "Walensee"],
  "schaalsee-zarrentin": ["Zarrentin", "binnensee", null, "Schaalsee"],
  "murtensee-murten": ["Murten", "binnensee", null, "Murtensee"],
  "selenter-see-selent": ["Selent", "binnensee", null, "Selenter See"],
  "koelpinsee-klink": ["Kölpinsee Ostufer", "binnensee", null, "Kölpinsee"]
};

// src/sea/seaSeo.ts
var SEA_SEO_UPDATED = "2026-11-02";
var SEA_LAKE_SEO_UPDATED = "2026-11-21";
var SEA_SPOT_COUNT = Object.keys(SEA_SPOT_NAMES).length;
var REGION = { nordsee: "Nordsee", ostsee: "Ostsee" };
function seaSeoSubs() {
  return Object.entries(SEA_SPOT_NAMES).map(([slug, [name, region, country, lake]]) => lake ? {
    // Phase BS: a lake spot names its lake; no wave model and no sea weather report there — the description says what the page has.
    slug,
    label: name,
    title: `Seewetter ${name} (${lake}) — Wind, Böen, Windwelle`,
    description: `Seewetter ${name} (${lake}): Wind und Böen aus buscosun Fusion mit Spanne, geschätzte Windwelle, Sicht und Schauer, stündlich bis 78 h.`,
    updated: SEA_LAKE_SEO_UPDATED
  } : {
    slug,
    label: name,
    title: `Seewetter ${name} — Wind, Wellen, Böen`,
    // Phase DK: a Danish spot names its country instead of the sea (the description stays within 160 characters).
    description: `Seewetter ${name}${country === "DK" ? ", Dänemark" : ` (${REGION[region]})`}: Wind und Böen, Wellenhöhe mit Windsee und Dünung, Wasserstand und DWD-Seewetterbericht, stündlich bis 78 h.`,
    updated: SEA_SEO_UPDATED
  });
}

// src/router/routes.ts
var ROAD_INDEXABLE = true;
var SITE_URL = "https://buscosun.com";
var SITE_NAME = "buscosun";
var CONTENT_UPDATED = "2026-09-05";
var LAYER_SUBS = ALL_LAYER_KEYS.map((k) => ({
  slug: LAYER_SLUGS[k],
  title: `${LAYER_SLUG_TITLE[k]} DACH`,
  description: LAYER_SLUG_DESCRIPTION[k]
}));
var ATMOSPHERE_LENS_SLUGS = {
  section: "querschnitt"
};
var ATMOSPHERE_RETIRED_SLUGS = ["fliegen", "berg-und-weg", "arbeitsfenster"];
var RETIRED_ATMOSPHERE_RE = new RegExp(`^/atmosphaere/(?:${ATMOSPHERE_RETIRED_SLUGS.join("|")})(/[^/]+)?$`);
var ROUTES = [
  {
    id: "home",
    path: "/",
    aliases: [],
    featureId: null,
    subs: null,
    meta: {
      title: "Wetter DE · AT · CH",
      description: "DACH-Wetter: Karte, Regenradar, Tourenplanung, Historie, Atmosphäre und Brandradar — höhenkorrigiert, ohne Tracker.",
      h1: "Wetter für Deutschland, Österreich & die Schweiz",
      lead: "buscosun ist eine kostenlose, tracker-freie Wetter-Web-App für Deutschland, Österreich und die Schweiz: interaktive Wetterkarte, Regenradar, Tourenplanung, Klimahistorie, Atmosphäre und Brandradar — aus amtlichen Quellen (DWD, GeoSphere Austria, MeteoSwiss), über ein Geländemodell höhenkorrigiert, ohne Konto und ohne Werbung."
    }
  },
  {
    id: "wetterkarte",
    path: "/wetterkarte",
    aliases: ["/karte", "/map"],
    featureId: "map2d",
    subs: LAYER_SUBS,
    subParam: "layer",
    place: true,
    meta: {
      title: "Interaktive Wetterkarte DACH",
      description: "Wind, Niederschlag, Temperatur, Wolken, Böen, Gewitter und amtliche Warnungen für Deutschland, Österreich und die Schweiz auf einer Karte — aus DWD, GeoSphere und MeteoSchweiz.",
      h1: "Interaktive Wetterkarte für Deutschland, Österreich und die Schweiz",
      lead: "Die Wetterkarte von buscosun legt Wind, Niederschlagsradar, höhenkorrigierte Temperatur, Bewölkung, Böen, Gewitterpotenzial, Blitze, Stationen und amtliche Warnungen als frei kombinierbare Layer über eine flüssige Vektorkarte — mit Zeit-Schieber (beim Start auf die nächsten zwei Stunden begrenzt, beim ersten Ziehen bis 48 Stunden) und Modellwahl je Land, aus amtlichen Quellen, ohne Konto und ohne Tracker."
    }
  },
  {
    id: "warnungen",
    path: "/warnungen",
    aliases: ["/unwetterwarnungen", "/warnung"],
    featureId: "map2d",
    subs: null,
    place: true,
    meta: {
      title: "Amtliche Unwetterwarnungen DE · CH",
      description: "Amtliche Wetterwarnungen von DWD und MeteoSchweiz wortwörtlich auf der Karte — landkreisgenau, alle 5 Minuten, mit Zeit-Schieber. Österreich folgt.",
      h1: "Amtliche Unwetterwarnungen für Deutschland und die Schweiz",
      lead: "buscosun zeigt die amtlichen Wetterwarnungen des Deutschen Wetterdienstes und von MeteoSchweiz als Flächen auf der Karte — Überschrift, Beschreibung und Handlungshinweis wortwörtlich aus der amtlichen Meldung, alle fünf Minuten aktualisiert, mit dem Zeit-Schieber für die kommenden Stunden. Für Österreich warnt GeoSphere Austria; dieser Layer fehlt noch und wird als Lücke ausgewiesen."
    }
  },
  {
    id: "regenradar",
    path: "/regenradar",
    aliases: ["/niederschlagsradar", "/radar", "/regen"],
    featureId: "nowcast",
    subs: null,
    place: true,
    meta: {
      title: "Regenradar & Nowcast DACH",
      description: "Gemessenes Niederschlagsradar für Deutschland, Österreich und die Schweiz mit Nowcast bis 2 Stunden — RADOLAN, INCA und MeteoSchweiz, minutengenau.",
      h1: "Regenradar für Deutschland, Österreich und die Schweiz",
      lead: "Das Regenradar von buscosun zeigt den gemessenen Niederschlag der drei Landesradare — RADOLAN-RV in Deutschland, INCA in Österreich, das MeteoSchweiz-Radar in der Schweiz — als Animation mit Rückblick und amtlichem Nowcast bis zu zwei Stunden voraus, inklusive Regen, Schnee, Hagel und Sturmzellen."
    }
  },
  {
    id: "tourenplanung",
    path: "/tourenplanung",
    aliases: ["/touren", "/tour"],
    featureId: "route",
    subParam: "view",
    subs: [
      {
        slug: "3d",
        title: "3D-Ansicht — Wetter entlang der Route",
        description: "Die Strecke als Geländeschnitt: Windwand, Regen, Wolkenbasis und Warnzonen über dem Höhenprofil, gekoppelt an Kilometer und Ankunftszeit.",
        // Ohne hochgeladene Strecke zeigt die Sicht nichts — kein sinnvolles Suchergebnis.
        noindex: true
      }
    ],
    meta: {
      title: "Tourenplanung — Wetter entlang der Route",
      description: "GPX hochladen und das Wetter Kilometer für Kilometer entlang deiner Rad-, Wander- oder E-Bike-Tour sehen — mit Zeitplan und Höhenprofil.",
      h1: "Wetter entlang deiner Route",
      lead: "Die Tourenplanung von buscosun liest eine GPX-Datei ein und berechnet für jeden Streckenabschnitt, welches Wetter dich zur voraussichtlichen Ankunftszeit erwartet — Temperatur, Wind, Regen und Böen, höhenkorrigiert über das Geländemodell, für Wandern, Rennrad, Gravel und E-Bike."
    }
  },
  {
    id: "wetterarchiv",
    path: "/wetterarchiv",
    aliases: ["/historie", "/rueckblick"],
    featureId: "history",
    subs: null,
    place: true,
    meta: {
      title: "Wetterarchiv & Klima seit 1940",
      description: "Wie hat sich das Wetter an deinem Ort verändert? Rückblick und Klimatrends seit 1940 aus Reanalyse- und Stationsdaten.",
      h1: "Wetterarchiv: Wie hat sich das Wetter bei dir verändert?",
      lead: "Das Wetterarchiv von buscosun zeigt für jeden Ort in der DACH-Region, wie Temperatur, Niederschlag und Extremtage sich seit 1940 entwickelt haben — als Rückblick auf einzelne Jahre und Monate und als langfristige Veränderung gegenüber der Referenzperiode."
    }
  },
  {
    id: "atmosphaere",
    path: "/atmosphaere",
    aliases: ["/atmosph%C3%A4re", "/atmosphere"],
    featureId: "atmosphere",
    subParam: "lens",
    place: true,
    subs: [
      {
        slug: ATMOSPHERE_LENS_SLUGS.section,
        title: "Vertikalschnitt der Atmosphäre — Höhenwind im Querschnitt",
        description: "Höhenwind, Böen, Windscherung und Wolkenbasis entlang einer frei gezogenen Linie: der Querschnitt der Atmosphäre über dem Gelände in DE, AT und CH.",
        updated: "2026-11-01"
      }
    ],
    meta: {
      title: "Die Atmosphäre über dir — Vertikalschnitt & Höhenwind",
      description: "Höhenwind, Böen und Wolkenbasis als Vertikalschnitt entlang einer frei gezogenen Linie in DE, AT und CH. Kein amtliches Flugwetter.",
      h1: "Die Atmosphäre über dir",
      lead: "Die Atmosphäre-Ansicht von buscosun zeigt, was sich über dem Gelände in der Höhe abspielt: Du ziehst auf der Karte eine Linie und siehst entlang dieser Linie den Vertikalschnitt mit Höhenwind, Böen, Windscherung und Wolkenbasis, mit Zeit-Regler und genannter Herkunft. Kein amtliches Flugwetter.",
      updated: "2026-11-01"
    }
  },
  {
    id: "globus",
    path: "/globus",
    aliases: ["/3d-globus", "/3d"],
    featureId: "globe",
    subs: null,
    meta: {
      title: "3D-Globus — das Wetter der ganzen Erde",
      description: "Live-Wind, Temperatur und Druck weltweit auf einem drehbaren 3D-Globus aus GFS-Daten — bis 5 Tage voraus.",
      h1: "Das Wetter der ganzen Erde",
      lead: "Der 3D-Globus von buscosun zeigt das globale Windfeld als animierte Partikel auf einer drehbaren Erdkugel, dazu Temperatur und Luftdruck aus dem amerikanischen GFS-Modell — für jede Stunde bis fünf Tage voraus, direkt im Browser ohne Plugin."
    }
  },
  {
    id: "waldbrand",
    path: "/waldbrand",
    aliases: ["/waldbraende", "/feuer"],
    featureId: "fire",
    subParam: "view",
    subs: [
      {
        slug: "gefahrenindex",
        title: "Waldbrandgefahr DACH — Gefahrenindex",
        description: "Der europäische Fire Weather Index (GWIS/ECMWF) als Fläche über DE, AT und CH bis 9 Tage voraus, dazu die nationalen Skalen von DWD und BAFU."
      },
      {
        slug: "aktive-braende",
        title: "Aktive Waldbrände DACH",
        description: "Aktive Brände aus NASA-FIRMS-Detektionen mit EFFIS-Brandflächen, Stärke (FRP) und Verschiebung zwischen den Überflügen — unbestätigt ist der Normalfall."
      },
      {
        slug: "trockenheit",
        title: "Bodentrockenheit & Feuerwetter DACH",
        description: "Bodenfeuchte aus ICON-D2 in zwei Tiefen (Oberboden bis 9 cm, Wurzelzone bis 81 cm) und die Trockenheit der Luft als stündlicher Feuerwetter-Treiber."
      },
      {
        slug: "historie",
        title: "Waldbrand-Historie DACH — Monat und Saison",
        description: "Die laufende Saison und die Jahre seit 2020 aus dem eigenen FIRMS-Archiv: Ereignisse je Monat, Saisonverlauf und Einzelfälle mit Wetterlage.",
        updated: CONTENT_UPDATED
      },
      {
        slug: "thermalanomalien",
        title: "Thermalanomalien — Anlagen statt Brände",
        description: "Standorte, an denen Satelliten dauerhaft Wärme sehen: Stahlwerke, Zementwerke, Raffinerien — als eigene Klasse, damit sie nicht als Waldbrand zählen.",
        updated: CONTENT_UPDATED
      }
    ],
    // Phase WBS (audit/seo-waldbrand.md D8): Title mit den Suchzusätzen „aktuell" und „Karte", H1 bleibt davon getrennt (SN).
    meta: {
      title: "Waldbrand aktuell: Karte, Gefahr & aktive Brände in DE, AT, CH",
      description: "Waldbrand-Karte für DE, AT und CH: Feuerwettergefahr nach EU-Index, aktive Brände aus Satellitendaten der letzten 24 Stunden, Trockenheit, Brände seit 2020. Keine amtliche Warnung.",
      h1: "Waldbrandgefahr und aktive Brände in Deutschland, Österreich und der Schweiz",
      lead: "Das Brandradar von buscosun zeigt, wo in Deutschland, Österreich und der Schweiz gerade Feuer brennen und wie hoch die Feuerwettergefahr ist: aktive Brände aus Satellitendaten, von EFFIS kartierte Brandflächen, den europäischen Feuerwetterindex bis zu neun Tage voraus, Bodentrockenheit und die Brände jeder Saison seit 2020. Kein amtliches Warnprodukt — amtlich sind DWD und Länder, in der Schweiz die Kantone."
    }
  },
  {
    // Phase AW (audit/autobahnwetter.md): Pfadsegment = Korridor (`/autobahnwetter/a8`), entscheidet die Seite. Die
    // 20 Autobahn-Unterseiten (E-AW-4, `src/road/roadSeo.ts`) hängen an `ROAD_INDEXABLE` (an seit Phase SA). Title, H1 und
    // Description nennen die Suchwörter (Autobahnwetter, Glätte, Fahrbahntemperatur, Straßenwetter; audit/seo-autobahnwetter.md §2).
    id: "autobahnwetter",
    path: "/autobahnwetter",
    aliases: ["/strassenwetter", "/glaette"],
    featureId: "road",
    subParam: "road",
    subs: ROAD_INDEXABLE ? roadSeoSubs() : null,
    meta: {
      title: "Autobahnwetter — Glätte und Fahrbahntemperatur aktuell",
      description: "Wetter und Glätte auf deutschen Autobahnen: Fahrbahntemperatur, Fahrbahnzustand und Wasserfilm der Glättemeldeanlagen alle 15 Minuten vom DWD, je Autobahn als Streckenband, mit Prognose bis 48 h.",
      h1: "Autobahnwetter: Glätte und Fahrbahnzustand an deutschen Autobahnen",
      lead: "Das Autobahnwetter von buscosun zeigt, was die Glättemeldeanlagen an deutschen Autobahnen messen: Fahrbahntemperatur, Fahrbahnzustand, Wasserfilm, Luft und Taupunkt, alle 15 Minuten vom Deutschen Wetterdienst, geprüft und je Autobahn als Streckenband. Dazu kommen eine Gefahren-Leiste für Glätte, Aquaplaning, Nebel und Seitenwind von jetzt bis +6 Stunden und das Straßenwetter entlang der Strecke bis 48 Stunden voraus. Kein amtliches Warnprodukt und keine Verkehrsmeldung.",
      noindex: !ROAD_INDEXABLE
    }
  },
  {
    // Phase SW (audit/seewetter.md): Pfadsegment = Spot (`/seewetter/st-peter-ording`), entscheidet die Seite. Seit
    // 10.10.2026 für alle sichtbar (`SEA_LIVE`, `src/sea/seaFlag.ts`) und indexierbar (Jan 10.10., E-SW-32). Phase SS
    // (audit/seewetter-seo.md, 02.11.2026): jeder Spot ist eine eigene indexierbare Sub-Route mit eigener Shell, eigenem
    // Canonical und Steckbrief-Text (`src/sea/seaSeo.ts`, Texte lazy in `seaSeoText.ts`); vorher teilten die Spot-Pfade
    // Shell und Canonical der Route.
    id: "seewetter",
    path: "/seewetter",
    aliases: ["/kuestenwetter", "/segelwetter", "/wellen"],
    featureId: "sea",
    subParam: "spot",
    subs: seaSeoSubs(),
    meta: {
      title: "Seewetter Nord- und Ostsee: Wind, Wellen, Seewetterbericht",
      description: `Wind, Böen und Wellenhöhe stündlich bis 78 h für ${SEA_SPOT_COUNT} Spots an Nord- und Ostsee, Wasserstand der BSH-Pegel und der DWD-Seewetterbericht im Wortlaut.`,
      h1: "Seewetter für Nord- und Ostsee: Wind, Wellen und Wasserstand",
      lead: `Seegang mit Windsee und Dünung an Nord- und Ostsee aus dem Küstenwellenmodell CWAM des DWD, Wind und Böen an ${SEA_SPOT_COUNT} Spots aus buscosun Fusion, Wasserstand an den Pegeln des BSH, Seewetterbericht und Warnstatus des Seewetterdienstes Hamburg im Wortlaut — stündlich bis 78 Stunden, jeder Spot mit eigener Seite. Kein amtliches Warnprodukt, keine Sicherheitsbewertung.`,
      updated: "2026-11-02"
    }
  },
  {
    // Phase GL (audit/gletscher.md): Pfadsegment = Gletscher (`/gletscher/ch-grosser-aletschgletscher`), entscheidet die Seite. Für alle sichtbar seit
    // 13.10.2026 (`GLACIER_LIVE`), indexierbar seit 01.11.2026 (Jan, audit/seo-nischen.md): `/gletscher` in der Sitemap, Gletscher-Pfade teilen Shell und Canonical.
    id: "gletscher",
    path: "/gletscher",
    aliases: ["/gletscherradar", "/gletschermonitor"],
    featureId: "glacier",
    subParam: "glacier",
    subs: null,
    meta: {
      title: "Gletscher DACH — Lage, Schmelze und Messreihen",
      description: "Rund 2 200 Gletscher in Deutschland, Österreich und der Schweiz: amtliche Zahlen, Längen- und Massenreihen, Herkunft an jedem Wert.",
      h1: "Gletscher: Wie geht es dem Eis?",
      lead: "Alle rund 2 200 Gletscher in DE, AT und CH an einem Ort: Inventare mit Bezugsjahr, Längen- und Massenreihen der Messnetze, Satellitenszenen, ein Schmelzindex ohne Einheit und amtliche Berichte im Wortlaut. Jeder Wert nennt seine Herkunft (gemessen, Satellit, Modell, amtlich). Kein amtliches Warnprodukt, keine Tourenfreigabe."
    }
  },
  {
    // Phase FX-UI (audit/fusion-erklaerung.md): was das Postprocessing „buscosun Fusion" tut, ohne die Abstimmung zu verraten. Die Route gibt es nur
    // mit dem Flag (`FUSION_EXPLAINER_LIVE`, `?fx=1`); bis Jan es umlegt, ist sie noindex und in keiner Sitemap (E-FXU-4).
    id: "buscosun-fusion",
    path: "/buscosun-fusion",
    aliases: [],
    featureId: "fusion",
    subs: null,
    meta: {
      title: "buscosun Fusion — was zwischen Wettermodell und Vorhersage passiert",
      description: "Wie buscosun Fusion mehrere Wettermodelle bündelt, bekannte Fehler herausrechnet, aufs echte Gelände umrechnet, an Messungen anschließt und eine ehrliche Spanne liefert.",
      h1: "Was zwischen Wettermodell und deiner Vorhersage passiert",
      lead: "buscosun Fusion ist unser Postprocessing: Es bündelt mehrere Wettermodelle, rechnet ihre bekannten Fehler heraus, bringt sie auf die echte Lage deines Ortes und schließt sie an aktuelle Messungen an. Heraus kommt kein Scheinwert, sondern eine ehrliche Spanne. Kein amtliches Warnprodukt.",
      noindex: !FUSION_EXPLAINER_LIVE
    }
  },
  {
    id: "feedback",
    path: "/feedback",
    aliases: [],
    featureId: "feedback",
    subs: null,
    meta: {
      title: "Feedback — Ideen & Vorschläge",
      description: "Ideen, Wünsche und Fehlerberichte an buscosun — ohne Konto, ohne Tracker.",
      h1: "Ideen & Vorschläge für buscosun",
      lead: "buscosun wächst mit dem, was Nutzerinnen und Nutzer im DACH-Raum wirklich brauchen. Hier kannst du Ideen, Wünsche und Fehlerberichte hinterlassen — ohne Konto, ohne Tracker, ohne Formularzwang."
    }
  },
  {
    id: "validierung",
    path: "/validierung",
    aliases: [],
    featureId: "validation",
    subs: null,
    meta: {
      title: "Validierung — wie gut ist der KI-Nowcast?",
      description: "Messwerte statt Versprechen: wie gut der buscosun-Nowcast gegen das gemessene Radar abschneidet.",
      h1: "Wie gut ist der KI-Nowcast wirklich?",
      lead: "Diese Seite legt offen, wie gut der Nowcast von buscosun im Vergleich zum gemessenen Radar abschneidet — mit den Kennzahlen, die auch die Wetterdienste verwenden, und ohne die Fälle zu verschweigen, in denen er danebenliegt. Beim Aufruf rechnet sie ein echtes Hindcast: aus beobachteten RADOLAN-Analysen wird vorhergesagt und gegen die spätere Beobachtung verifiziert — Brier Skill Score, Kalibrierungsfehler, Trefferquote und Reliability-Diagramm je Vorlaufminute."
      // SEO/GEO 2026 (E3): indexierbar — die Seite ist der Beleg für die Nowcast-Aussagen.
    }
  },
  {
    id: "mobiletest",
    path: "/mobiletest",
    aliases: [],
    featureId: "mobiletest",
    subs: null,
    meta: {
      title: "Mobile-Primitives — Testroute",
      description: "Interne Testroute für die mobilen UI-Bausteine.",
      h1: "Mobile-Primitives — Testroute",
      lead: "Interne Testroute für die mobilen UI-Bausteine von buscosun. Diese Seite ist nicht für Suchmaschinen bestimmt und zeigt keine Wetterdaten, sondern die Bedienelemente in ihren Zuständen.",
      noindex: true
    }
  }
];
var ROUTE_BY_ID = Object.fromEntries(ROUTES.map((r) => [r.id, r]));

// src/map/layerCatalog.ts
var LAYER_CATALOG = {
  wind: {
    label: "Wind",
    title: "Wind (DWD ICON-D2 u/v 10m · 2,2 km)"
  },
  gust: {
    label: "Böen",
    title: "Windböen — Spitzen (DWD ICON-D2 vmax_10m · 2,2 km, 0–24 h). Sicherheitsrelevant für Drohne, Kran, Höhenarbeit."
  },
  nowcast: {
    label: "Niederschlag",
    title: "Niederschlag · jetzt–2 h in 5-Minuten-Schritten überall: DWD RADOLAN-RV (Deutschland, Nordschweiz, Westösterreich bis ≈ 14° E) · INCA-Nowcast, auf 5 min verfeinert (übriges Österreich) · Hochrechnung buscosun aus MeteoSwiss-Radar rzc (übrige Schweiz; grau = unbekannt). Nähte als Übergangszone, alles nach Gültigkeitszeit. Bewusst kurz & ehrlich: nur die gemessene Nahbereichs-Vorhersage, keine Modell-Verlängerung."
  },
  temp: {
    label: "Temperatur",
    title: "2-m-Temperatur (DWD ICON-D2 t_2m · 2,2 km, höhenkorrigiert)"
  },
  clouds: {
    label: "Wolken",
    title: "Bewölkung – tief/mittel/hoch geschichtet (DWD ICON-D2, 2,2 km, 0–12 h) — über den Slider"
  },
  sat: {
    label: "Satellit",
    title: "Meteosat (DWD OpenData, alle 3 h)"
  },
  lightning: {
    label: "Blitze",
    title: "Blitzortung letzte 60 Min (DWD Sferics)"
  },
  lightningfc: {
    label: "Blitzprognose",
    title: 'Blitz-Vorhersage — ICON-D2 Lightning Potential Index (lpi_max, 2,2 km, 0–12 h). Prognostiziertes Blitzrisiko über den Slider — NICHT die gemessenen Blitze der letzten Stunde (das ist der Layer „Blitze"). Prognose ≠ Messung. DACH, near-NWP-Horizont.'
  },
  stations: {
    label: "Stationen",
    title: "Wetterstationen DWD/TAWES/SMN — klicken für Live-Werte"
  },
  confidence: {
    label: "Sicherheit",
    title: "Vertrauens-Schleier (KI · Klima-MOS): Kreuzschraffur, je dichter desto unsicherer die Vorhersage — aus Vorlaufzeit × klimatologischer Plausibilität gegen 30 J. DWD-Stationsklimatologie"
  },
  snowline: {
    label: "Schneegrenze",
    title: "Schneefallgrenze (KI · ML #2): Linie — oberhalb fällt Niederschlag als Schnee. Physik-Anker ~+1 °C + gelernte Orts-Korrektur (DWD-Stationen), dem Gelände folgend (höhenkorrigiert)"
  },
  flownowcast: {
    label: "Flow-Nowcast",
    title: "Flow-Nowcast: Optical-Flow-Extrapolation des Radars (Horn-Schunck-Bewegungsfeld + Lagrange-Advektion). Bewegt den Regen intensitätserhaltend in die nahe Zukunft (~0–60 min). Nur DE (RADOLAN-RV), trainingsfrei."
  },
  poprob: {
    label: "Regen-Chance",
    title: 'Regenwahrscheinlichkeit (%): kalibriertes Flow-Ensemble — 15 Member advehieren das Radar mit gestörten Bewegungsfeldern; je Zelle der Anteil, der Regen bringt. „Wie wahrscheinlich" statt „wie viel". Nur DE, ~0–60 min.'
  },
  thunder: {
    label: "Gewitter",
    title: "Gewitterpotenzial — CAPE (Energie) × CIN (Deckel) × LPI (Blitzbereitschaft), ICON-D2 2,2 km, 0–12 h. Flächige Vorwarnung vor dem ersten Radarecho. DACH, near-NWP-Horizont. Potenzial ≠ Auslösung."
  },
  snow: {
    label: "Schnee",
    title: 'Schneehöhe & Neuschnee — ICON-D2 h_snow (Schneedecke, aktuelle Höhe) + abgeleiteter Neuschnee-Zuwachs (snow_gsp+snow_con → cm), 2,2 km. Die Schnee-MENGE als Fläche (cm), NICHT die Schneegrenzen-Linie (das ist „Schneegrenze"). Modus im Layer umschaltbar. DACH.'
  },
  rotation: {
    label: "Rotation",
    title: "Rotationspotenzial (Experten-Layer) — ICON-D2 Updraft-Helicity (uh_max + uh_max_low) + Supercell-Index (sdi_2), 2,2 km, 0–12 h, geglättet. Modell-VERDACHTSflächen für rotierende Gewitter (Superzellen: Großhagel, organisierte Schwergewitter). KEIN amtliches Warnprodukt, KEIN Warnersatz — maßgeblich sind die DWD-Warnungen. Verdacht ≠ Ereignis, hohe Fehlalarmrate. DACH."
  },
  cells: {
    label: "Zellbahnen",
    title: "Zellbahnen — DWD KONRAD3D: erkannte konvektive Zellen mit AMTLICHER Zugspur und amtlichem Unsicherheits-Trichter (jetzt bis +60 Min, 5-Minuten-Takt). Umriss = gemessen, Spur/Trichter = prognostiziert. Kein amtliches Warnprodukt und kein Warnersatz — maßgeblich sind die DWD-Warnungen. Abdeckung = Reichweite des deutschen Radarverbunds (reicht über die Grenze, dünnt dort aus)."
  },
  hail: {
    label: "Hagel",
    title: "Hagel — zwei amtliche Radarprodukte, bewusst nicht vermischt. FLÄCHE: MeteoSchweiz MESHS (maximal erwartete Korngröße in cm) bzw. POH (Hagelwahrscheinlichkeit in %), 1 km / 5 Min, nur 1. April–30. September — aus dem SCHWEIZER Radarverbund, dessen Reichweite über die Grenze nach Süddeutschland und Vorarlberg geht und dort ausdünnt. ZELLEN: DWD KONRAD3D — Zellen, in denen das Radar Hagel erkennt, mit Hagelfläche und Hinweis auf Großhagel, aus dem DEUTSCHEN Radarverbund (ebenfalls grenzüberschreitend). Österreich hat KEINE eigene offene Hagelquelle — im Osten Österreichs gibt es daher keine Abdeckung; das heißt NICHT, dass es dort nicht hagelt. Radarerkennung, keine Bodenmeldung. Kein amtliches Warnprodukt und kein Warnersatz."
  },
  warnings: {
    label: "Warnungen",
    title: 'Amtliche Wetterwarnungen von DWD (Deutschland, CAP, landkreisgenau), GeoSphere Austria (Österreich, Gemeinden) und MeteoSchweiz (Schweiz, Warnregionen, über den MeteoAlarm-Feed) — alle 5 Minuten. Das AMTLICHE Warnprodukt: alle anderen Layer dieser Karte verweisen darauf. Überschrift, Beschreibung und Handlungshinweis werden wortwörtlich übernommen. Die Flächenfarbe ist für Deutschland die amtliche Warnfarbe aus der Meldung; Österreich und die Schweiz führen keine Farbe mit, dort ist sie aus der amtlichen Warn- bzw. Gefahrenstufe ABGELEITET. Warnstufen werden quellenrein geführt — die Stufennummern der beiden Dienste bedeuten Verschiedenes. Der Layer folgt dem Zeit-Slider: gezeigt wird, was zur eingestellten Stunde gilt. Österreichische Warnungen gelten nur für den Dauersiedlungsraum, hochalpine Lagen sind ausgenommen — eine warnfreie Alpenfläche heißt NICHT „keine Gefahr". Fällt eine der Quellen aus, sagt die Karte ausdrücklich, welches Land fehlt. Kein Ersatz für die amtliche Bekanntmachung: maßgeblich bleiben dwd.de/warnungen und meteoschweiz.admin.ch.'
  }
};

// src/router/placeSlugs.json
var placeSlugs_default = [["berlin", "Berlin", 52.52, 13.405, "DE"], ["hamburg", "Hamburg", 53.551, 9.993, "DE"], ["muenchen", "München", 48.137, 11.575, "DE"], ["koeln", "Köln", 50.938, 6.96, "DE"], ["frankfurt-am-main", "Frankfurt am Main", 50.11, 8.682, "DE"], ["stuttgart", "Stuttgart", 48.776, 9.183, "DE"], ["duesseldorf", "Düsseldorf", 51.228, 6.773, "DE"], ["leipzig", "Leipzig", 51.34, 12.375, "DE"], ["dortmund", "Dortmund", 51.514, 7.466, "DE"], ["essen", "Essen", 51.456, 7.012, "DE"], ["bremen", "Bremen", 53.079, 8.802, "DE"], ["dresden", "Dresden", 51.051, 13.738, "DE"], ["hannover", "Hannover", 52.376, 9.733, "DE"], ["nuernberg", "Nürnberg", 49.452, 11.077, "DE"], ["duisburg", "Duisburg", 51.434, 6.762, "DE"], ["bochum", "Bochum", 51.482, 7.216, "DE"], ["wuppertal", "Wuppertal", 51.256, 7.15, "DE"], ["bielefeld", "Bielefeld", 52.03, 8.532, "DE"], ["bonn", "Bonn", 50.737, 7.098, "DE"], ["muenster", "Münster", 51.961, 7.626, "DE"], ["karlsruhe", "Karlsruhe", 49.007, 8.404, "DE"], ["mannheim", "Mannheim", 49.488, 8.466, "DE"], ["augsburg", "Augsburg", 48.371, 10.898, "DE"], ["wiesbaden", "Wiesbaden", 50.083, 8.24, "DE"], ["mainz", "Mainz", 49.992, 8.247, "DE"], ["kiel", "Kiel", 54.323, 10.122, "DE"], ["luebeck", "Lübeck", 53.866, 10.685, "DE"], ["rostock", "Rostock", 54.092, 12.099, "DE"], ["freiburg-im-breisgau", "Freiburg im Breisgau", 47.999, 7.842, "DE"], ["erfurt", "Erfurt", 50.984, 11.029, "DE"], ["magdeburg", "Magdeburg", 52.121, 11.627, "DE"], ["saarbruecken", "Saarbrücken", 49.24, 6.997, "DE"], ["potsdam", "Potsdam", 52.391, 13.064, "DE"], ["regensburg", "Regensburg", 49.013, 12.102, "DE"], ["ingolstadt", "Ingolstadt", 48.766, 11.425, "DE"], ["wuerzburg", "Würzburg", 49.792, 9.953, "DE"], ["heidelberg", "Heidelberg", 49.398, 8.672, "DE"], ["ulm", "Ulm", 48.401, 9.987, "DE"], ["kassel", "Kassel", 51.312, 9.48, "DE"], ["osnabrueck", "Osnabrück", 52.279, 8.047, "DE"], ["oldenburg", "Oldenburg", 53.144, 8.214, "DE"], ["trier", "Trier", 49.75, 6.638, "DE"], ["konstanz", "Konstanz", 47.66, 9.176, "DE"], ["garmisch-partenkirchen", "Garmisch-Partenkirchen", 47.492, 11.096, "DE"], ["berchtesgaden", "Berchtesgaden", 47.63, 13.004, "DE"], ["oberstdorf", "Oberstdorf", 47.41, 10.279, "DE"], ["mittenwald", "Mittenwald", 47.444, 11.262, "DE"], ["fuessen", "Füssen", 47.571, 10.702, "DE"], ["sylt-westerland", "Sylt (Westerland)", 54.907, 8.305, "DE"], ["norderney", "Norderney", 53.707, 7.155, "DE"], ["cuxhaven", "Cuxhaven", 53.858, 8.693, "DE"], ["garmisch-zugspitze", "Garmisch Zugspitze", 47.421, 10.985, "DE"], ["brocken", "Brocken", 51.799, 10.615, "DE"], ["feldberg-schwarzwald", "Feldberg (Schwarzwald)", 47.874, 8.004, "DE"], ["goerlitz", "Görlitz", 51.156, 14.989, "DE"], ["flensburg", "Flensburg", 54.792, 9.437, "DE"], ["passau", "Passau", 48.567, 13.431, "DE"], ["bamberg", "Bamberg", 49.892, 10.886, "DE"], ["wien", "Wien", 48.208, 16.373, "AT"], ["graz", "Graz", 47.071, 15.439, "AT"], ["linz", "Linz", 48.306, 14.286, "AT"], ["salzburg", "Salzburg", 47.811, 13.055, "AT"], ["innsbruck", "Innsbruck", 47.269, 11.404, "AT"], ["klagenfurt", "Klagenfurt", 46.624, 14.308, "AT"], ["villach", "Villach", 46.611, 13.856, "AT"], ["wels", "Wels", 48.157, 14.024, "AT"], ["sankt-poelten", "Sankt Pölten", 48.204, 15.625, "AT"], ["dornbirn", "Dornbirn", 47.413, 9.744, "AT"], ["bregenz", "Bregenz", 47.503, 9.747, "AT"], ["wiener-neustadt", "Wiener Neustadt", 47.814, 16.242, "AT"], ["steyr", "Steyr", 48.038, 14.42, "AT"], ["feldkirch", "Feldkirch", 47.239, 9.598, "AT"], ["wolfsberg", "Wolfsberg", 46.84, 14.844, "AT"], ["leoben", "Leoben", 47.382, 15.094, "AT"], ["krems-an-der-donau", "Krems an der Donau", 48.41, 15.614, "AT"], ["kufstein", "Kufstein", 47.583, 12.169, "AT"], ["zell-am-see", "Zell am See", 47.323, 12.795, "AT"], ["sankt-anton-am-arlberg", "Sankt Anton am Arlberg", 47.13, 10.264, "AT"], ["ischgl", "Ischgl", 47.011, 10.292, "AT"], ["soelden", "Sölden", 46.967, 11.008, "AT"], ["obergurgl", "Obergurgl", 46.867, 11.026, "AT"], ["kitzbuehel", "Kitzbühel", 47.446, 12.392, "AT"], ["mayrhofen", "Mayrhofen", 47.166, 11.868, "AT"], ["lech-am-arlberg", "Lech am Arlberg", 47.208, 10.143, "AT"], ["bad-gastein", "Bad Gastein", 47.115, 13.134, "AT"], ["schladming", "Schladming", 47.394, 13.687, "AT"], ["saalbach", "Saalbach", 47.39, 12.636, "AT"], ["seefeld-in-tirol", "Seefeld in Tirol", 47.329, 11.188, "AT"], ["hallstatt", "Hallstatt", 47.562, 13.649, "AT"], ["bad-ischl", "Bad Ischl", 47.711, 13.623, "AT"], ["eisenstadt", "Eisenstadt", 47.846, 16.524, "AT"], ["bruck-an-der-mur", "Bruck an der Mur", 47.41, 15.272, "AT"], ["spittal-an-der-drau", "Spittal an der Drau", 46.795, 13.499, "AT"], ["lienz", "Lienz", 46.829, 12.769, "AT"], ["imst", "Imst", 47.239, 10.738, "AT"], ["landeck", "Landeck", 47.139, 10.566, "AT"], ["zell-am-ziller", "Zell am Ziller", 47.232, 11.884, "AT"], ["gmunden", "Gmunden", 47.918, 13.799, "AT"], ["zuerich", "Zürich", 47.377, 8.541, "CH"], ["genf", "Genf", 46.204, 6.143, "CH"], ["basel", "Basel", 47.56, 7.588, "CH"], ["bern", "Bern", 46.948, 7.447, "CH"], ["lausanne", "Lausanne", 46.52, 6.633, "CH"], ["winterthur", "Winterthur", 47.5, 8.724, "CH"], ["luzern", "Luzern", 47.05, 8.305, "CH"], ["sankt-gallen", "Sankt Gallen", 47.424, 9.377, "CH"], ["lugano", "Lugano", 46.004, 8.951, "CH"], ["biel-bienne", "Biel/Bienne", 47.137, 7.247, "CH"], ["thun", "Thun", 46.758, 7.628, "CH"], ["koeniz", "Köniz", 46.924, 7.415, "CH"], ["la-chaux-de-fonds", "La Chaux-de-Fonds", 47.1, 6.826, "CH"], ["freiburg-fribourg", "Freiburg (Fribourg)", 46.806, 7.162, "CH"], ["schaffhausen", "Schaffhausen", 47.697, 8.635, "CH"], ["chur", "Chur", 46.851, 9.532, "CH"], ["neuenburg-neuchatel", "Neuenburg (Neuchâtel)", 46.992, 6.931, "CH"], ["sitten-sion", "Sitten (Sion)", 46.233, 7.359, "CH"], ["zug", "Zug", 47.166, 8.516, "CH"], ["davos", "Davos", 46.803, 9.836, "CH"], ["sankt-moritz", "Sankt Moritz", 46.498, 9.838, "CH"], ["zermatt", "Zermatt", 46.021, 7.749, "CH"], ["interlaken", "Interlaken", 46.686, 7.863, "CH"], ["grindelwald", "Grindelwald", 46.624, 8.034, "CH"], ["verbier", "Verbier", 46.096, 7.228, "CH"], ["arosa", "Arosa", 46.783, 9.679, "CH"], ["engelberg", "Engelberg", 46.821, 8.405, "CH"], ["locarno", "Locarno", 46.171, 8.799, "CH"], ["bellinzona", "Bellinzona", 46.195, 9.024, "CH"], ["andermatt", "Andermatt", 46.636, 8.594, "CH"], ["saas-fee", "Saas-Fee", 46.108, 7.927, "CH"], ["crans-montana", "Crans-Montana", 46.308, 7.481, "CH"], ["wengen", "Wengen", 46.605, 7.922, "CH"], ["gstaad", "Gstaad", 46.473, 7.286, "CH"], ["montreux", "Montreux", 46.431, 6.911, "CH"], ["brig", "Brig", 46.319, 7.988, "CH"], ["scuol", "Scuol", 46.797, 10.3, "CH"], ["flims", "Flims", 46.837, 9.285, "CH"], ["adelboden", "Adelboden", 46.493, 7.56, "CH"], ["pontresina", "Pontresina", 46.491, 9.899, "CH"], ["aachen", "Aachen", 50.777, 6.083, "DE"], ["braunschweig", "Braunschweig", 52.266, 10.527, "DE"], ["bremerhaven", "Bremerhaven", 53.554, 8.576, "DE"], ["chemnitz", "Chemnitz", 50.836, 12.929, "DE"], ["darmstadt", "Darmstadt", 49.872, 8.65, "DE"], ["dueren", "Düren", 50.804, 6.493, "DE"], ["erlangen", "Erlangen", 49.591, 11.008, "DE"], ["gera", "Gera", 50.88, 12.082, "DE"], ["giessen", "Gießen", 50.587, 8.676, "DE"], ["goettingen", "Göttingen", 51.534, 9.932, "DE"], ["guetersloh", "Gütersloh", 51.907, 8.379, "DE"], ["hagen", "Hagen", 51.361, 7.472, "DE"], ["halle-saale", "Halle (Saale)", 51.482, 11.979, "DE"], ["hamm", "Hamm", 51.68, 7.821, "DE"], ["hanau-am-main", "Hanau am Main", 50.134, 8.914, "DE"], ["heilbronn", "Heilbronn", 49.14, 9.221, "DE"], ["hildesheim", "Hildesheim", 52.151, 9.951, "DE"], ["iserlohn", "Iserlohn", 51.375, 7.703, "DE"], ["jena", "Jena", 50.929, 11.59, "DE"], ["kaiserslautern", "Kaiserslautern", 49.443, 7.772, "DE"], ["koblenz", "Koblenz", 50.354, 7.579, "DE"], ["krefeld", "Krefeld", 51.336, 6.554, "DE"], ["marl", "Marl", 51.657, 7.09, "DE"], ["moenchengladbach", "Mönchengladbach", 51.185, 6.442, "DE"], ["paderborn", "Paderborn", 51.719, 8.754, "DE"], ["pforzheim", "Pforzheim", 48.884, 8.699, "DE"], ["recklinghausen", "Recklinghausen", 51.614, 7.197, "DE"], ["reutlingen", "Reutlingen", 48.491, 9.204, "DE"], ["salzgitter", "Salzgitter", 52.157, 10.415, "DE"], ["schwerin", "Schwerin", 53.629, 11.413, "DE"], ["siegen", "Siegen", 50.875, 8.024, "DE"], ["tuebingen", "Tübingen", 48.523, 9.052, "DE"], ["wolfsburg", "Wolfsburg", 52.425, 10.782, "DE"], ["zwickau", "Zwickau", 50.727, 12.488, "DE"], ["amstetten", "Amstetten", 48.123, 14.872, "AT"], ["bludenz", "Bludenz", 47.155, 9.823, "AT"], ["enns", "Enns", 48.213, 14.476, "AT"], ["gaenserndorf", "Gänserndorf", 48.339, 16.72, "AT"], ["knittelfeld", "Knittelfeld", 47.217, 14.817, "AT"], ["korneuburg", "Korneuburg", 48.35, 16.333, "AT"], ["moedling", "Mödling", 48.086, 16.289, "AT"], ["purkersdorf", "Purkersdorf", 48.208, 16.175, "AT"], ["ried-im-innkreis", "Ried im Innkreis", 48.211, 13.489, "AT"], ["sankt-veit-an-der-glan", "Sankt Veit an der Glan", 46.768, 14.36, "AT"], ["stockerau", "Stockerau", 48.383, 16.217, "AT"], ["strasshof-an-der-nordbahn", "Strasshof an der Nordbahn", 48.317, 16.667, "AT"], ["tulln", "Tulln", 48.328, 16.059, "AT"], ["aarau", "Aarau", 47.393, 8.044, "CH"], ["buelach", "Bülach", 47.522, 8.54, "CH"], ["bulle", "Bulle", 46.618, 7.057, "CH"], ["burgdorf", "Burgdorf", 47.059, 7.628, "CH"], ["monthey", "Monthey", 46.255, 6.954, "CH"], ["nyon", "Nyon", 46.383, 6.24, "CH"], ["olten", "Olten", 47.35, 7.903, "CH"], ["rapperswil", "Rapperswil", 47.226, 8.822, "CH"], ["solothurn", "Solothurn", 47.208, 7.537, "CH"], ["wettingen", "Wettingen", 47.466, 8.327, "CH"], ["wetzikon", "Wetzikon", 47.326, 8.798, "CH"], ["wil", "Wil", 47.462, 9.046, "CH"], ["yverdon-les-bains", "Yverdon-les-Bains", 46.779, 6.641, "CH"]];

// src/share/placeTable.ts
var BY_SLUG = new Map(placeSlugs_default.map((r) => [r[0], r]));
var asCountry = (c) => c === "AT" || c === "CH" ? c : "DE";
function placeBySlug(slug) {
  if (!isSlugShape(slug)) return null;
  const r = BY_SLUG.get(slug);
  return r ? { name: r[1], lat: r[2], lon: r[3], country: asCountry(r[4]) } : null;
}
function slugForPlace(loc) {
  const slug = toSlug(loc.name);
  if (!isSlugShape(slug)) return null;
  const r = BY_SLUG.get(slug);
  const inTable = !!r && asCountry(r[4]) === loc.country && distanceKm(loc.lat, loc.lon, r[2], r[3]) <= PLACE_SNAP_KM;
  return { slug, inTable };
}
var PLACE_TABLE_SIZE = BY_SLUG.size;
function resolveRoutePlace(slug, queryPlace) {
  const s = isSlugShape(slug) ? slug : null;
  const table = s ? placeBySlug(s) : null;
  if (queryPlace) {
    const name = queryPlace.name || table?.name || (s ? deSlugName(s) : "");
    if (!name) return { place: null, slug: s, inTable: false, unresolved: !!s };
    return { place: { ...queryPlace, name }, slug: s, inTable: false, unresolved: false };
  }
  if (table) return { place: table, slug: s, inTable: true, unresolved: false };
  return { place: null, slug: s, inTable: false, unresolved: !!s };
}

// src/share/shareText.ts
var WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
function formatWhen(ms, locale = "de", timeZone) {
  if (ms == null || !Number.isFinite(ms)) return null;
  const d = new Date(ms);
  try {
    const p = new Intl.DateTimeFormat(locale === "de" ? "de-DE" : locale, {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      ...timeZone ? { timeZone } : {}
    }).formatToParts(d);
    const get = (t) => p.find((x) => x.type === t)?.value ?? "";
    return `${get("weekday")} ${get("day")}.${get("month")}. ${get("hour")}:${get("minute")}`;
  } catch {
    return `${WD[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}. ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
}
function shareCopy(s, locale = "de", timeZone) {
  const head = s.place?.name ? `${s.feature} ${s.place.name}` : s.feature;
  const topic = s.topic ? s.detail ? `${s.topic} (${s.detail})` : s.topic : null;
  const when = formatWhen(s.validAtMs, locale, timeZone);
  const tail = [topic, when].filter(Boolean).join(", ");
  const title = tail ? `${head} — ${tail}` : head;
  const description = s.description?.trim() || [
    topic ? `${topic} für ${s.place?.name ?? "Deutschland, Österreich und die Schweiz"}` : `${s.feature} für ${s.place?.name ?? "DE, AT und CH"}`,
    when ? `Stand ${when}` : "live",
    "aus amtlichen Quellen, ohne Konto und ohne Tracker."
  ].join(" · ");
  return { title, description, message: title };
}

// src/glacier/glacierState.ts
var SEG_RE = /^(ch|at|de)-[a-z0-9]+(?:-[a-z0-9]+)*$/;
var isGlacierSegment = (s) => !!s && s.length <= 78 && SEG_RE.test(s);
var COUNTRY_OF_SEG = { ch: "Schweiz", at: "Österreich", de: "Deutschland" };
function glacierSegmentLabel(seg) {
  if (!isGlacierSegment(seg)) return null;
  const [cc, ...words] = seg.split("-");
  return { name: words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "), country: COUNTRY_OF_SEG[cc] ?? cc.toUpperCase() };
}

// src/atmosphere/atmosphereLink.ts
var CUT_LINK_MAX_POINTS = 24;
var rad = (d) => d * Math.PI / 180;
function legKm(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
function parseCutLine(raw) {
  if (!raw) return null;
  const pts = [];
  for (const part of raw.split(";")) {
    const [a, b] = part.split(",");
    const lat = a === "" || a == null ? NaN : Number(a), lon = b === "" || b == null ? NaN : Number(b);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) pts.push({ lat, lon });
  }
  if (pts.length < 2) return null;
  const used = pts.slice(0, CUT_LINK_MAX_POINTS);
  let km = 0;
  for (let i = 1; i < used.length; i++) km += legKm(used[i - 1], used[i]);
  return { points: used, km };
}
var deg2 = (v, pos, neg) => `${Math.abs(v).toFixed(2).replace(".", ",")}° ${v >= 0 ? pos : neg}`;
var coord = (p) => `${deg2(p.lat, "N", "S")}, ${deg2(p.lon, "E", "W")}`;
var kmText = (km) => (km < 10 ? km.toFixed(1) : String(Math.round(km))).replace(".", ",");
function describeCutLink(placeName, cut, whenText) {
  const first = cut.points[0], last = cut.points[cut.points.length - 1];
  return {
    title: `Vertikalschnitt${placeName ? ` ${placeName}` : ""} — ${kmText(cut.km)} km Höhenwind${whenText ? ` · Prognose ${whenText}` : ""}`,
    description: `Höhenwind, Böen, Windscherung und Wolkenbasis entlang einer ${kmText(cut.km)} km langen Linie (${coord(first)} → ${coord(last)}) über dem Gelände: Modellwerte aus buscosun Fusion und ICON-D2. Der Link zeigt immer die aktuelle Prognose für diese Linie. Keine amtliche Warnung und keine Freigabe für Flug oder Bergtour.`
  };
}

// src/sea/seaLink.ts
var SEA_LINK_MAX_T = 78;
var SEA_SPOT_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var REGION_LABEL = { nordsee: "Nordsee", ostsee: "Ostsee" };
function seaSpotLabel(id) {
  if (!id || id.length > 40 || !SEA_SPOT_SLUG_RE.test(id)) return null;
  const row = SEA_SPOT_NAMES[id];
  if (!row) return null;
  if (row[1] === "binnensee") return { name: row[0], region: row[1], regionLabel: row[3] ?? "Binnensee", lake: true };
  return row[2] === "DK" ? { name: row[0], region: row[1], regionLabel: `${REGION_LABEL[row[1]]}, Dänemark`, dk: true } : { name: row[0], region: row[1], regionLabel: REGION_LABEL[row[1]] };
}
function describeSeaLink(id, whenText) {
  const l = seaSpotLabel(id);
  if (!l) return null;
  if (l.lake) return {
    title: `${l.name} — Seewetter ${l.regionLabel}${whenText ? ` · Prognose ${whenText}` : ""}`,
    description: `Wind und Böen am Spot ${l.name} (${l.regionLabel}) aus buscosun Fusion, dazu eine geschätzte Windwelle aus eigener Rechnung. Der Link zeigt immer die aktuelle Lage. Keine amtliche Warnung und kein Ersatz für die Meldungen des zuständigen Wetterdienstes.`
  };
  return {
    title: `${l.name} — Seewetter ${l.regionLabel}${whenText ? ` · Prognose ${whenText}` : ""}`,
    description: `Wind, Böen und Seegang am Spot ${l.name} (${l.regionLabel}): Modellwerte des DWD${l.dk ? ", des DMI" : ""} und buscosun Fusion, bewertet mit eigenen Grenzen je Profil. Der Link zeigt immer die aktuelle Lage. Keine amtliche Warnung, kein Ersatz für den Seewetterbericht des Seewetterdienstes Hamburg und nicht für die Navigation.`
  };
}

// src/share/shareAdapters.ts
var SHARE_ROUTES = [
  "wetterkarte",
  "warnungen",
  "regenradar",
  "waldbrand",
  "atmosphaere",
  "wetterarchiv",
  "globus",
  "gletscher",
  "autobahnwetter",
  "seewetter"
];
var PASSTHROUGH = /* @__PURE__ */ new Set([
  "waldbrand",
  "atmosphaere",
  "wetterarchiv",
  "globus",
  "gletscher",
  "autobahnwetter",
  "seewetter"
]);
var PLACE_SEGMENT = {
  atmosphaere: 2,
  // hinter der Linse
  wetterarchiv: 1
  // direkt hinter der Route
};
var VIEW_LABEL = {
  // Waldbrand
  gefahrenindex: "Gefahrenindex",
  "aktive-braende": "Aktive Brände",
  trockenheit: "Trockenheit",
  historie: "Historie",
  thermalanomalien: "Thermalanomalien",
  // Atmosphäre
  querschnitt: "Querschnitt"
};
var SHARE_FEATURE_LABEL = {
  wetterkarte: "Wetterkarte",
  warnungen: "Amtliche Warnungen",
  regenradar: "Regenradar",
  waldbrand: "Brandradar",
  atmosphaere: "Atmosphäre",
  wetterarchiv: "Wetterarchiv",
  globus: "Globus",
  gletscher: "Gletscher",
  autobahnwetter: "Autobahnwetter",
  seewetter: "Seewetter"
};
function parseShareUrl(pathname, search, nowMs = Date.now()) {
  const seg = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
  const head = seg[0] ?? "";
  const routeId = SHARE_ROUTES.includes(head) ? head : null;
  if (!routeId) return null;
  if (PASSTHROUGH.has(routeId)) {
    const q = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    const pairs = [...q.entries()];
    const placeAt = PLACE_SEGMENT[routeId];
    const isFireLink = routeId === "waldbrand" && seg[1] === FIRE_LINK_SEGMENT;
    const glacierSeg = routeId === "gletscher" ? isGlacierSegment(seg[1]) ? seg[1] : isGlacierSegment(q.get("sel")) && !seg[1] ? q.get("sel") : null : void 0;
    let road;
    let roadT = null;
    let roadTParam = null;
    if (routeId === "autobahnwetter") {
      const corridor = ROAD_CORRIDOR_SLUG_RE.test(seg[1] ?? "") ? seg[1] : null;
      let kmSlug = corridor && ROAD_KM_SLUG_RE.test(seg[2] ?? "") ? seg[2] : null;
      const legacy = !kmSlug ? roadLinkPartsOf(q.get("seg")) : null;
      road = { corridor: corridor ?? legacy?.corridor ?? null, kmSlug: kmSlug ?? (legacy && (!corridor || legacy.corridor === corridor) ? legacy.kmSlug : null) };
      kmSlug = road.kmSlug;
      const th = /^[0-6]$/.test(q.get("t") ?? "") ? Number(q.get("t")) : null;
      if (th != null && th > 0) {
        roadTParam = roadTimeToParam(th, nowMs);
        roadT = parseValidTime(roadTParam);
      }
    }
    let seaSpot;
    let seaTParam = null;
    if (routeId === "seewetter") {
      seaSpot = seg[1] && seg[1].length <= 40 && SEA_SPOT_SLUG_RE.test(seg[1]) ? seg[1] : null;
      const sh = /^\d{1,2}$/.test(q.get("t") ?? "") ? Number(q.get("t")) : null;
      if (sh != null && sh > 0 && sh <= SEA_LINK_MAX_T) {
        seaTParam = hoursToParam(sh, nowMs);
        roadT = parseValidTime(seaTParam);
      }
    }
    const viewSlug = placeAt === 1 || isFireLink || routeId === "gletscher" || routeId === "autobahnwetter" || routeId === "seewetter" ? null : seg[1] ?? null;
    const rp2 = resolveRoutePlace(placeAt ? seg[placeAt] : void 0, placeFromPairs(q));
    const t = parseValidTime(q.get("t"));
    return {
      routeId,
      place: rp2.place,
      layers: [],
      primary: null,
      cam: null,
      validAtMs: routeId === "autobahnwetter" || routeId === "seewetter" ? t != null && t > nowMs ? t : roadT : t != null && t > nowMs ? t : null,
      extra: shareableExtras(pairs),
      timePast: t != null && t <= nowMs ? true : void 0,
      placeUnresolved: rp2.unresolved,
      viewSlug,
      ...isFireLink ? { fireLink: parseFireLink(seg[2]) } : {},
      ...routeId === "gletscher" ? { glacierSeg } : {},
      ...road ? { roadLink: road } : {},
      ...routeId === "seewetter" ? { seaSpot } : {},
      ...routeId === "atmosphaere" ? { cut: parseCutLine(q.get("schnitt")) } : {},
      rawPath: routeId === "gletscher" && glacierSeg ? `/gletscher/${glacierSeg}` : road && road.corridor ? road.kmSlug ? `/autobahnwetter/${road.corridor}/${road.kmSlug}` : `/autobahnwetter/${road.corridor}` : routeId === "seewetter" && seaSpot ? `/seewetter/${seaSpot}` : "/" + seg.join("/"),
      // Lage-Seiten-Schlüssel (`sel`, `dossier`, `land`, `m`, `q`) gehören nicht an den Steckbrief-Link.
      rawQuery: routeId === "gletscher" && glacierSeg ? pairs.filter(([k]) => !["sel", "dossier", "land", "m", "q"].includes(k)) : road ? pairs.filter(([k]) => !(road.kmSlug && (k === "seg" || k === "ds")) && !(k === "t" && roadTParam != null)).concat(roadTParam != null ? [["t", roadTParam]] : []) : seaTParam != null ? pairs.filter(([k]) => k !== "t").concat([["t", seaTParam]]) : pairs
    };
  }
  const parsed = parseMapSearch(search, nowMs);
  const tExact = parseValidTime(new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("t"));
  const layerSlug = routeId === "wetterkarte" ? seg[1] : routeId === "warnungen" ? LAYER_SLUGS.warnings : void 0;
  const ortSlug = routeId === "wetterkarte" ? seg[2] : seg[1];
  const rp = resolveRoutePlace(ortSlug, parsed.place);
  const route = routeId === "regenradar" ? { primary: null, all: [] } : layersFromRoute(layerSlug, parsed.l);
  return {
    routeId,
    place: rp.place,
    layers: route.all,
    primary: route.primary,
    cam: parsed.cam,
    validAtMs: tExact != null && tExact > nowMs ? tExact : parsed.hour != null && parsed.hour > 0 ? nowMs + parsed.hour * 36e5 : null,
    model: parsed.model,
    point: parsed.point,
    radar: parsed.radar,
    extra: shareableExtras(parsed.extra),
    timePast: parsed.timePast,
    placeUnresolved: rp.unresolved
  };
}
function describeShareState(s, timeZone) {
  if (s.routeId === "waldbrand" && s.fireLink) {
    const d = describeFireLink(s.fireLink);
    return { title: d.title, description: d.description, message: d.title };
  }
  if (s.routeId === "gletscher" && s.glacierSeg) {
    const l = glacierSegmentLabel(s.glacierSeg);
    if (l) {
      return {
        title: `${l.name} — Gletscher (${l.country})`,
        description: `Steckbrief des Gletschers ${l.name} (${l.country}): Fläche mit Bezugsjahr, Längen- und Massenreihe, Satellitenszene, Herkunft an jedem Wert. Datenansicht, keine amtliche Warnung und keine Tourenfreigabe.`,
        message: `${l.name} — Gletscher (${l.country})`
      };
    }
  }
  if (s.routeId === "autobahnwetter" && s.roadLink?.corridor) {
    const d = describeRoadLink(s.roadLink.corridor, s.roadLink.kmSlug, s.validAtMs, formatWhen(s.validAtMs, "de", timeZone));
    if (d) return { title: d.title, description: d.description, message: d.title };
  }
  if (s.routeId === "atmosphaere" && s.cut) {
    const d = describeCutLink(s.place?.name || null, s.cut, formatWhen(s.validAtMs, "de", timeZone));
    return { title: d.title, description: d.description, message: d.title };
  }
  if (s.routeId === "seewetter" && s.seaSpot) {
    const d = describeSeaLink(s.seaSpot, formatWhen(s.validAtMs, "de", timeZone));
    if (d) return { title: d.title, description: d.description, message: d.title };
  }
  const feature = SHARE_FEATURE_LABEL[s.routeId];
  const topic = s.routeId === "wetterkarte" && s.primary ? LAYER_CATALOG[s.primary].label : s.viewSlug ? VIEW_LABEL[s.viewSlug] ?? null : null;
  const description = s.routeId === "wetterkarte" && s.primary ? LAYER_SLUG_DESCRIPTION[s.primary] : subRouteDescription(s.routeId, s.viewSlug);
  return shareCopy({
    feature,
    topic: topic || null,
    place: s.place,
    validAtMs: s.validAtMs,
    description
  }, "de", timeZone);
}
function subRouteDescription(routeId, viewSlug) {
  const def = ROUTE_BY_ID[routeId];
  if (!def) return null;
  const sub = viewSlug ? def.subs?.find((x) => x.slug === viewSlug) : null;
  return sub?.description ?? def.meta.description ?? null;
}
function placeFromPairs(q) {
  const latRaw = q.get("olat"), lonRaw = q.get("olon");
  if (!latRaw || !lonRaw) return null;
  const lat = Number(latRaw), lon = Number(lonRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const land = (q.get("land") ?? "").toUpperCase();
  return {
    name: (q.get("ort") ?? "").trim(),
    lat: roundTo(lat, 4),
    lon: roundTo(lon, 4),
    country: land === "AT" || land === "CH" ? land : "DE"
  };
}
function describeShareUrl(pathname, search, nowMs = Date.now(), timeZone) {
  const st = parseShareUrl(pathname, search, nowMs);
  return st ? describeShareState(st, timeZone) : null;
}
function ogCardForShare(s) {
  const view = s.viewSlug ?? (s.primary ? LAYER_SLUGS[s.primary] : null);
  if (s.routeId === "warnungen") return ogCardPath("warnungen");
  if (s.routeId === "gletscher") return ogCardPath("gletscher");
  if (s.routeId === "autobahnwetter") return ogCardPath("autobahnwetter");
  if (s.routeId === "seewetter") return ogCardPath("seewetter");
  if (s.routeId === "waldbrand" && s.fireLink) return ogCardPath("waldbrand", "aktive-braende");
  if (s.routeId === "wetterkarte" && view === LAYER_SLUGS.warnings) return ogCardPath("warnungen");
  return ogCardPath(s.routeId, view);
}
function canonicalShareKey(s) {
  const parts = [s.routeId];
  if (s.fireLink) parts.push(`f:${s.fireLink.slug}`);
  if (s.glacierSeg) parts.push(`g:${s.glacierSeg}`);
  if (s.seaSpot) parts.push(`s:${s.seaSpot}`);
  if (s.cut) parts.push(`c:${s.cut.points.length}@${s.cut.points[0].lat.toFixed(2)},${s.cut.points[0].lon.toFixed(2)}`);
  if (s.roadLink?.corridor) parts.push(`r:${s.roadLink.corridor}${s.roadLink.kmSlug ? `/${s.roadLink.kmSlug}` : ""}`);
  if (s.viewSlug) parts.push(`v:${s.viewSlug}`);
  if (s.primary) parts.push(`l:${LAYER_SLUGS[s.primary]}`);
  const rest = s.layers.filter((k) => k !== s.primary).map((k) => LAYER_SLUGS[k]).sort();
  if (rest.length) parts.push(`l+:${rest.join(",")}`);
  if (s.place) {
    const sl = slugForPlace(s.place);
    parts.push(sl?.inTable ? `o:${sl.slug}` : `o:${s.place.lat.toFixed(2)},${s.place.lon.toFixed(2)}`);
  }
  if (s.validAtMs != null) parts.push(`t:${new Date(Math.floor(s.validAtMs / 36e5) * 36e5).toISOString().slice(0, 13)}`);
  return parts.join("|");
}
export {
  OG_HEIGHT,
  OG_WIDTH,
  SHARE_ROUTES,
  SHARE_URL_HARD_MAX,
  SITE_NAME,
  SITE_URL,
  canonicalShareKey,
  describeShareState,
  describeShareUrl,
  ogCardForShare,
  ogCardPath,
  parseShareUrl
};
