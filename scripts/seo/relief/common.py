"""Shared parts of the relief pictures of the SEO pages (numpy + Pillow, no GDAL).

Sources: elevation = Terrarium tiles (Mapzen / AWS Terrain Tiles); water, forest, settlements = ESA WorldCover 2021 v200
(CC BY 4.0, overview of about 40 m, fetched by worldcover.py). Both are cached under --cache; nothing of it is committed.
"""
import io, math, os, time, urllib.request
import numpy as np
from PIL import Image

WC_N = 9000  # pixels per 3-degree tile of the WorldCover overview


class Cache:
    def __init__(self, root):
        self.root = root
        os.makedirs(f'{root}/tiles', exist_ok=True)
        self.wc = {}

    def _tile(self, z, x, y):
        f = f'{self.root}/tiles/{z}_{x}_{y}.png'
        if not os.path.exists(f):
            for i in range(5):
                try:
                    b = urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', timeout=30).read()
                    break
                except Exception:
                    if i == 4: raise
                    time.sleep(1 + 2 * i)
            tmp = f'{f}.{os.getpid()}'
            with open(tmp, 'wb') as fh: fh.write(b)
            try: os.replace(tmp, f)
            except PermissionError: os.remove(tmp)  # Windows: another worker stored and opened the same tile
        a = np.asarray(Image.open(f).convert('RGB')).astype(np.float32)
        return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768

    def elevation(self, z, x0, y0, w, h):
        out = np.zeros((h, w), np.float32)
        for ty in range(y0 // 256, (y0 + h - 1) // 256 + 1):
            for tx in range(x0 // 256, (x0 + w - 1) // 256 + 1):
                t = self._tile(z, tx, ty)
                ax, ay = tx * 256 - x0, ty * 256 - y0
                sx, sy = max(0, -ax), max(0, -ay)
                ex, ey = min(256, w - ax), min(256, h - ay)
                out[ay + sy:ay + ey, ax + sx:ax + ex] = t[sy:ey, sx:ex]
        return out

    def _wc(self, la, lo):
        k = (la, lo)
        if k not in self.wc:
            f = f'{self.root}/wc/N{la:02d}E{lo:03d}.npy'
            self.wc[k] = np.load(f, mmap_mode='r') if os.path.exists(f) else None
        return self.wc[k]

    def cover(self, z, x0, y0, w, h, sub=3):
        """Shares per pixel: water, forest, built-up, ice (0..1)."""
        n = 2 ** z * 256
        xs = (x0 + (np.arange(w * sub) + .5) / sub) / n * 360 - 180
        ys = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * (y0 + (np.arange(h * sub) + .5) / sub) / n))))
        cls = np.zeros((h * sub, w * sub), np.uint8)
        for la in range(int(ys.min() // 3) * 3, int(ys.max() // 3) * 3 + 1, 3):
            for lo in range(int(xs.min() // 3) * 3, int(xs.max() // 3) * 3 + 1, 3):
                a = self._wc(la, lo)
                if a is None: continue
                iy = np.nonzero((ys >= la) & (ys < la + 3))[0]
                ix = np.nonzero((xs >= lo) & (xs < lo + 3))[0]
                if not len(iy) or not len(ix): continue
                r = np.clip(((la + 3 - ys[iy]) / 3 * WC_N).astype(int), 0, WC_N - 1)
                c = np.clip(((xs[ix] - lo) / 3 * WC_N).astype(int), 0, WC_N - 1)
                block = np.asarray(a[r.min():r.max() + 1, c.min():c.max() + 1])
                cls[iy[0]:iy[-1] + 1, ix[0]:ix[-1] + 1] = block[np.ix_(r - r.min(), c - c.min())]
        def share(m): return m.reshape(h, sub, w, sub).mean((1, 3)).astype(np.float32)
        return share((cls == 80) | (cls == 0)), share((cls == 10) | (cls == 95)), share(cls == 50), share(cls == 70)


def blur(a, r):
    k = np.exp(-.5 * (np.arange(-int(3 * r), int(3 * r) + 1) / r) ** 2)
    k /= k.sum()
    p = len(k) // 2
    b = np.pad(a, p, mode='edge')
    b = sum(w * b[i:i + a.shape[0]] for i, w in enumerate(k))
    return sum(w * b[:, i:i + a.shape[1]] for i, w in enumerate(k)).astype(np.float32)


def project(lat, lon, z):
    n = 2 ** z * 256
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n


STOPS = [0, .18, .38, .6, .8, 1]
COLS = np.array([[168, 180, 138], [190, 191, 148], [217, 200, 155], [205, 170, 124], [188, 158, 134], [246, 242, 234]], np.float32)


def render(e, cover, res, ex=None, lo=None, hi=None):
    """RGB array of a relief; `res` = metres per pixel."""
    water, forest, built, ice = cover
    land = water < .5
    ref = e[land] if land.any() else e
    p1, p99 = np.percentile(ref, [1, 99.3])
    lo = p1 if lo is None else lo
    hi = p99 if hi is None else hi
    relief = max(p99 - p1, 20)
    if ex is None: ex = float(np.clip(1.1 * (2000 / relief) ** .72, 1, 8)) * (res / 49)
    e = np.where(land, e, np.minimum(e, lo))
    s1 = blur(e, 1.1) if relief < 400 else e
    def shade(a, az, alt=42):
        gy, gx = np.gradient(a * ex, res)
        az, alt = math.radians(az), math.radians(alt)
        return np.clip((math.sin(alt) + math.cos(alt) * (-gx * math.sin(az) + gy * math.cos(az))) / np.sqrt(1 + gx ** 2 + gy ** 2), 0, 1)
    hs = .55 * shade(s1, 315) + .2 * shade(s1, 270) + .25 * shade(blur(e, 3), 315)
    # A flat area must not run through the whole colour scale: the range is at least 350 m.
    t = np.clip((e - lo) / max(hi - lo, 350), 0, 1)
    rgb = np.stack([np.interp(t, STOPS, COLS[:, i]) for i in range(3)], -1).astype(np.float32)
    f = forest[..., None]
    rgb = rgb * (1 - .5 * f) + np.array([104, 128, 92], np.float32) * .5 * f
    b = np.clip(blur(built, .8), 0, 1)[..., None]
    rgb = rgb * (1 - .62 * b) + np.array([176, 128, 108], np.float32) * .62 * b
    i = ice[..., None]
    rgb = rgb * (1 - .75 * i) + np.array([244, 246, 247], np.float32) * .75 * i
    k = np.clip(hs / math.sin(math.radians(42)), 0, 1.35)[..., None]
    dark = np.array([44, 46, 62], np.float32)
    rgb = np.where(k < 1, dark + (rgb - dark) * (.12 + .88 * k), rgb + (255 - rgb) * (k - 1) * 1.1)
    w = water[..., None]
    rgb = rgb * (1 - w) + np.array([84, 134, 158], np.float32) * w
    return np.clip(rgb, 0, 255).astype(np.uint8)
