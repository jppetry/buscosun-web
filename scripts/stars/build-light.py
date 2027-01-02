"""Town light of the stargazing page -> public/stars/light.bin (contract src/stars/snLight.ts).

  python -I -X utf8 scripts/stars/build-light.py --tiles <folder with the VNP46A4 tiles h18v03 h18v04 h19v03 h19v04, one year>
  python -I -X utf8 scripts/stars/build-light.py --npy <array 1/240 deg, 57..44 N, 4..19 E>      (development only, see below)

Source: NASA Black Marble VNP46A4, yearly mean, layer AllAngle_Composite_Snow_Free (nW/cm2/sr, 15 arc seconds), from LAADS DAAC with a free
Earthdata account. Files from third-party map sites are for trying out only and must not be published with the app.
Brightness overhead: 22 - 2.5 log10(1.2 + 0.014 S), S = sum L (d^2 + 1)^-1.25 up to 150 km, fitted to 35 published measurements (docs/superpowers/
specs/2027-01-02-sternennacht-design.md). Prints known places; `npm run verify:stars` checks the formula. Read from the
file (1/60 deg) the 35 places are 0.17 off on average, one of them 0.73, because the grid evens out steep town edges.
"""
import argparse, glob, os, struct, zlib
import numpy as np
from scipy.signal import fftconvolve

N, S, W, E, PER = 57, 44, 4, 19, 240
ROWS, COLS, LAT0, LON0, ZERO, STEP = 612, 732, 55.6, 5.4, 12, .05

def tiles(folder):
    import h5py
    out = np.zeros(((N - S) * PER, (E - W) * PER), np.float32)
    for h in (18, 19):
        for v in (3, 4):
            f = glob.glob(os.path.join(folder, f'VNP46A4*h{h:02d}v{v:02d}*.h5'))
            if len(f) != 1: raise SystemExit(f'genau eine Datei für h{h}v{v} erwartet, gefunden: {len(f)}')
            with h5py.File(f[0], 'r') as x:
                d = x['HDFEOS/GRIDS/VIIRS_Grid_DNB_2d/Data Fields/AllAngle_Composite_Snow_Free']
                a = d[:].astype(np.float32); bad = a == float(np.ravel(d.attrs['_FillValue'])[0])
                a = a * float(np.ravel(d.attrs.get('scale_factor', 1))[0]); a[bad] = 0
            top, left = 90 - 10 * v, -180 + 10 * h
            y0, y1, x0, x1 = max(S, top - 10), min(N, top), max(W, left), min(E, left + 10)
            out[(N - y1) * PER:(N - y0) * PER, (x0 - W) * PER:(x1 - W) * PER] = a[(top - y1) * PER:(top - y0) * PER, (x0 - left) * PER:(x1 - left) * PER]
    return out

def light_sum(light):
    b = np.maximum(light, 0).astype(float).reshape((N - S) * 120, 2, (E - W) * 120, 2).mean((1, 3)) * 4
    rows, cols = b.shape; total = np.zeros_like(b); ky = 111.2 / 120; ny = int(150 / ky); u = (np.arange(12) + .5) / 12 - .5
    for a in range(0, rows, 60):
        kx = ky * np.cos(np.radians(N - (a + 30) / 120)); nx = int(150 / kx)
        y, x = np.mgrid[-ny:ny + 1, -nx:nx + 1]; d2 = (y * ky) ** 2 + (x * kx) ** 2
        k = np.where(d2 < 150 ** 2, (d2 + 1) ** -1.25, 0)
        for j in range(-6, 7):
            for i in range(-9, 10):
                Y, X = np.meshgrid((j + u) * ky, (i + u) * kx); k[ny + j, nx + i] = ((Y ** 2 + X ** 2 + 1) ** -1.25).mean()
        p, q = max(0, a - ny), min(rows, a + 60 + ny)
        r = fftconvolve(b[p:q], k, mode='same'); total[a:a + 60] = r[a - p:a - p + 60]
    return np.maximum(total, 0)

p = argparse.ArgumentParser(); p.add_argument('--tiles'); p.add_argument('--npy'); p.add_argument('--out', default='public/stars/light.bin'); o = p.parse_args()
total = light_sum(tiles(o.tiles) if o.tiles else np.load(o.npy))
r0, c0 = round((N - LAT0) * 120), round((LON0 - W) * 120)
# the mean of the light, not of the magnitudes: otherwise town centres come out too dark
g = 22 - 2.5 * np.log10(1.2 + .014 * total[r0:r0 + ROWS * 2, c0:c0 + COLS * 2].reshape(ROWS, 2, COLS, 2).mean((1, 3)))
v = np.clip(np.round((g - ZERO) / STEP), 0, 254).astype(np.uint8)
d = v.copy(); d[:, 1:] = v[:, 1:] - v[:, :-1]
z = zlib.compressobj(9, zlib.DEFLATED, -15); body = z.compress(d.tobytes()) + z.flush()
os.makedirs(os.path.dirname(o.out) or '.', exist_ok=True)
open(o.out, 'wb').write(b'SKYL' + struct.pack('<HHHH', 1, ROWS, COLS, 0) + body)
print(o.out, len(body) // 1024, 'KB, mag', g.min().round(2), 'bis', g.max().round(2))
for n, la, lo in (('Berlin', 52.52, 13.405), ('München', 48.137, 11.575), ('Wasserkuppe', 50.498, 9.938), ('Stechlin', 53.1435, 13.0285), ('Zürich', 47.377, 8.54)):
    print(n, round(float(g[int((LAT0 - la) * 60), int((lo - LON0) * 60)]), 2))
