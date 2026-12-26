"""PG-1 part B — cost probe of the linear orographic precipitation model (Smith & Barstad 2004, J. Atmos. Sci. 61, eq. 49).

NOT a build: synthetic terrain, one transfer function per tile and hour, timed. The FFT cost does not depend on the terrain,
so the numbers hold for the real GLO-30 grid. Prints JSON.

  C:\\dev\\buscosun-hindcast\\.venv\\Scripts\\python.exe -I audit/niederschlag-hoehe/pg-lt-cost.py
"""
import json
import time

import numpy as np


def lt_precip(h_hat, kx, ky, u, v, nm, hw, cw, tau_c, tau_f):
    """P_hat = Cw * i*sigma * h_hat / ((1 - i*m*Hw) (1 + i*sigma*tau_c) (1 + i*sigma*tau_f)), mm/h after the inverse FFT."""
    sigma = u * kx + v * ky
    sig2 = np.where(np.abs(sigma) < 1e-18, 1e-18, sigma * sigma)
    m2 = (nm * nm - sig2) / sig2 * (kx * kx + ky * ky)
    m = np.where(m2 >= 0, np.sign(sigma) * np.sqrt(np.abs(m2)), 1j * np.sqrt(np.abs(m2)))
    p_hat = cw * 1j * sigma * h_hat / ((1 - 1j * m * hw) * (1 + 1j * sigma * tau_c) * (1 + 1j * sigma * tau_f))
    return np.maximum(np.fft.ifft2(p_hat).real * 3600.0, 0.0)   # kg m-2 s-1 -> mm/h, negative = no evaporation of what is not there


def probe(dx_m, tile_km, pad_km, tiles, hours=3):
    n = int((tile_km + 2 * pad_km) * 1000 / dx_m)
    y, x = np.mgrid[0:n, 0:n] * dx_m
    c = n * dx_m / 2
    h = 2500.0 * np.exp(-((x - c) ** 2) / (2 * 25e3 ** 2)) * (1 + 0.3 * np.sin(y / 9e3))   # a ridge, wind from the west
    t0 = time.perf_counter(); h_hat = np.fft.fft2(h); t_fft = time.perf_counter() - t0
    k = 2 * np.pi * np.fft.fftfreq(n, dx_m)
    kx, ky = np.meshgrid(k, k)
    # constants of one sounding (T 270 K, gamma -5.8 K/km, Gamma_m -6.5 K/km): Hw ~ 2.5 km, Cw ~ 0.004 kg m-3
    t1 = time.perf_counter()
    for _ in range(hours):
        p = lt_precip(h_hat, kx, ky, 15.0, 2.0, 0.005, 2500.0, 0.0040, 1000.0, 1000.0)
    per_tile = (time.perf_counter() - t1) / hours
    col = p[n // 2]
    return {
        "dxM": dx_m, "tileKm": tile_km, "padKm": pad_km, "n": n, "tiles": tiles,
        "terrainFftS": round(t_fft, 3), "perTileHourS": round(per_tile, 3), "perHourAllTilesS": round(per_tile * tiles, 1),
        "run48hMin": round(per_tile * tiles * 49 / 60, 1), "memMB": round(n * n * 16 * 6 / 1e6),
        "sanity": {"maxMmH": round(float(p.max()), 2), "maxAtKmFromCrest": round(float((np.argmax(col) * dx_m - c) / 1000), 1)},
    }


if __name__ == "__main__":
    out = {
        "numpy": np.__version__,
        # Alps of DACH with upstream fetch: 5..17 E x 45..48.5 N ~ 900 x 390 km -> stride 128 km: 8 x 4 tiles; all DACH: 8 x 9
        "alps1km": probe(1000, 256, 128, 32),
        "dach1km": probe(1000, 256, 128, 72),
        "alps500m": probe(500, 256, 128, 32),
        "alps250m": probe(250, 256, 128, 32),
    }
    print(json.dumps(out, indent=1))
