"""F17 step 2 — terrain gradient of Copernicus DEM GLO-30, smoothed with a Gaussian of FWHM 20 km and 5 km (freeze-f17.json `features.U20/U5`).

Reads the internal overview (x8, about 240 m) of each 1x1 degree GLO-30 COG — local file when the glacier cache has it, otherwise a
range read over /vsicurl/ from the public bucket (no full tile is downloaded) — block-averages to 1/150 degree, smooths by FFT with
an anisotropic Gaussian (cells per km at 46.8 N), takes central differences in m/km with the cosine of each row, and samples
  * the 20-km field on the 0.1-degree nodes of the mask box (lon 5.9..16.3, lat 45.6..48.0)  -> the engine table (int8, 0.5 m/km)
  * the 5-km field on 0.02-degree nodes of the same box                                       -> script only (float, m/km)
Output: C:/dev/buscosun-glacier-cache/slf/f17/grad.json (outside every repository).
Copernicus DEM GLO-30: (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the
European Union and ESA; all rights reserved (free licence of the Copernicus DEM).

  C:/dev/buscosun-glacier-cache/.venv/Scripts/python.exe -I -X utf8 audit/fusion-17/f17-grad.py
"""
import json, math, os, sys, time
import numpy as np
import rasterio
from rasterio.enums import Resampling

LOCAL = ["C:/dev/buscosun-glacier-cache/raw/dem/", "C:/dev/buscosun-glacier-cache/raw/dem-n45/"]
BASE = "https://copernicus-dem-30m.s3.amazonaws.com/"
OUT = "C:/dev/buscosun-glacier-cache/slf/f17/grad.json"
LON0, LON1, LAT0, LAT1 = 5, 17, 45, 49           # tiles E005..E016, N45..N48 (margin for the smoothing)
RES = 150                                         # cells per degree (1/150 deg = 24 arc-seconds)
BOX = {"lon0": 5.9, "lon1": 16.3, "lat0": 45.6, "lat1": 48.0}
LAT_REF = 46.8
KM_LAT = 111.32
os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("CPL_VSIL_CURL_ALLOWED_EXTENSIONS", ".tif")

def tile_name(lat, lon):
    return f"Copernicus_DSM_COG_10_N{lat:02d}_00_E{lon:03d}_00_DEM"

nx, ny = (LON1 - LON0) * RES, (LAT1 - LAT0) * RES
H = np.zeros((ny, nx), dtype=np.float64)          # row 0 = northern edge (LAT1)
log = {"local": 0, "remote": 0, "missing": [], "bytesNote": "overview x8 only"}
t0 = time.time()
for lat in range(LAT0, LAT1):
    for lon in range(LON0, LON1):
        name = tile_name(lat, lon)
        path = next((p + name + ".tif" for p in LOCAL if os.path.exists(p + name + ".tif")), None)
        src = path or f"/vsicurl/{BASE}{name}/{name}.tif"
        try:
            with rasterio.open(src) as ds:
                w = ds.width // 8   # overview x8 (450 x 450 for 3600 columns; fewer columns above 50 N do not occur here)
                a = ds.read(1, out_shape=(450, 450), resampling=Resampling.average).astype(np.float64)
        except Exception as e:  # sea tiles do not exist in the bucket
            log["missing"].append(name); continue
        log["local" if path else "remote"] += 1
        a[~np.isfinite(a)] = 0; a[a < -100] = 0
        b = a.reshape(150, 3, 150, 3).mean(axis=(1, 3))
        r0 = (LAT1 - 1 - lat) * RES; c0 = (lon - LON0) * RES
        H[r0:r0 + RES, c0:c0 + RES] = np.maximum(b, 0)
        print(f"{name}: {'local' if path else 'remote'} {time.time() - t0:.0f} s", flush=True)

dy_km = KM_LAT / RES
dx_ref = KM_LAT * math.cos(math.radians(LAT_REF)) / RES

def smooth(Z, fwhm_km):
    s = fwhm_km / (2 * math.sqrt(2 * math.log(2)))
    sy, sx = s / dy_km, s / dx_ref
    pad = int(math.ceil(4 * max(sx, sy)))
    Zp = np.pad(Z, pad, mode="edge")
    fy = np.fft.fftfreq(Zp.shape[0])[:, None]; fx = np.fft.rfftfreq(Zp.shape[1])[None, :]
    G = np.exp(-2 * (math.pi ** 2) * ((fy * sy) ** 2 + (fx * sx) ** 2))
    return np.fft.irfft2(np.fft.rfft2(Zp) * G, s=Zp.shape)[pad:-pad, pad:-pad]

lats = LAT1 - (np.arange(ny) + 0.5) / RES
lons = LON0 + (np.arange(nx) + 0.5) / RES

def grad(Z):
    gy = np.zeros_like(Z); gx = np.zeros_like(Z)
    gy[1:-1, :] = (Z[:-2, :] - Z[2:, :]) / (2 * dy_km)     # north minus south (row 0 is north) -> dh/dy, y northward
    dx = (KM_LAT * np.cos(np.radians(lats)) / RES)[:, None]
    gx[:, 1:-1] = (Z[:, 2:] - Z[:, :-2]) / (2 * dx)
    return gx, gy                                         # m/km

def sample(F, lon, lat):
    fx = (lon - LON0) * RES - 0.5; fy = (LAT1 - lat) * RES - 0.5
    x0 = int(math.floor(fx)); y0 = int(math.floor(fy)); tx = fx - x0; ty = fy - y0
    return float((F[y0, x0] * (1 - tx) + F[y0, x0 + 1] * tx) * (1 - ty) + (F[y0 + 1, x0] * (1 - tx) + F[y0 + 1, x0 + 1] * tx) * ty)

def nodes(step):
    n_lon = int(round((BOX["lon1"] - BOX["lon0"]) / step)) + 1; n_lat = int(round((BOX["lat1"] - BOX["lat0"]) / step)) + 1
    return n_lon, n_lat, [round(BOX["lon0"] + i * step, 6) for i in range(n_lon)], [round(BOX["lat0"] + j * step, 6) for j in range(n_lat)]

out = {"kind": "f17/grad", "builtAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "source": "Copernicus DEM GLO-30, internal overview x8, block mean to 1/150 deg",
       "attribution": "Copernicus DEM GLO-30: (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA",
       "box": BOX, "log": log, "units": "m/km; x = east, y = north; row-major, latitude rows from lat0 (south) upward, longitude columns from lon0"}
for key, fwhm, step in (("g20", 20.0, 0.1), ("g5", 5.0, 0.02)):
    gx, gy = grad(smooth(H, fwhm))
    n_lon, n_lat, LO, LA = nodes(step)
    X = [sample(gx, lo, la) for la in LA for lo in LO]; Y = [sample(gy, lo, la) for la in LA for lo in LO]
    out[key] = {"fwhmKm": fwhm, "step": step, "nLon": n_lon, "nLat": n_lat, "gx": [round(v, 3) for v in X], "gy": [round(v, 3) for v in Y],
                "maxAbs": round(max(max(abs(v) for v in X), max(abs(v) for v in Y)), 2), "p99Abs": round(float(np.percentile(np.abs(np.array(X + Y)), 99)), 2)}
    print(key, n_lon, n_lat, "maxAbs", out[key]["maxAbs"], "p99", out[key]["p99Abs"], flush=True)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(out, open(OUT, "w", encoding="utf-8"))
print(json.dumps({"out": OUT, "local": log["local"], "remote": log["remote"], "missing": log["missing"], "s": round(time.time() - t0)}))
