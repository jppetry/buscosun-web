#!/usr/bin/env python3
"""
Phase GD (audit/gletscher-dossier-neu.md) - the still 3D picture at the top of the dossier: from where a glacier is seen best.

  python -X utf8 scripts/glacier/py/hero_views.py --build 20261120-1 --cache <dir> --out src/glacier/glacierViews.json [--only id,id] [--jobs 3]

For every glacier of the catalogue and 36 bearings x 4 pitches: which share of the surface is free of ridges between it and the camera (rays through
the Terrarium terrain the page itself draws, same exaggeration), and how much of the picture the visible surface fills. The best view goes into the
file; nothing in the page searches for it. One entry: [bearing deg, pitch deg, lon, lat, height m of the point looked at, half width m, half height m
of the glacier as it lies in the picture, half size m of its outline seen from above]. Static: rebuild it with a new outline build. Source of the terrain: Terrain Tiles (AWS), as in the page.
"""
import argparse, io, json, math, os, urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageDraw

Z, EXAG, CIRC = 12, 1.3, 40075016.686
CDN = 'https://cdn.buscosun-data.com/glacier/v1/static/'
DEM = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/%d/%d/%d.png'
BEARINGS, PITCHES = range(0, 360, 10), (60, 54, 48, 42)
ASPECT = 1.35        # free part of the picture, width : height (phone and desktop are close to each other)
NEAR_M = 1500.0      # distance of the camera at the closest zoom the page allows
CACHE = ''


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=90).read()


def px(lon, lat):
    n = 256 * 2 ** Z
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n


def lonlat(x, y):
    n = 256 * 2 ** Z
    return x / n * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))


def tile_file(t):
    p = os.path.join(CACHE, 'dem-%d-%d-%d.png' % (Z, *t))
    if not os.path.exists(p):
        b = get(DEM % (Z, *t))
        with open(p + '.tmp', 'wb') as f:
            f.write(b)
        os.replace(p + '.tmp', p)
    return p


def rings_of(geo):
    return [geo['coordinates']] if geo['type'] == 'Polygon' else geo['coordinates']


def crop_of(geo):
    pts = [px(*p[:2]) for poly in rings_of(geo) for p in poly[0]]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    lat = lonlat(xs[0], (min(ys) + max(ys)) / 2)[1]
    mpp = CIRC * math.cos(math.radians(lat)) / (256 * 2 ** Z)
    m = max(4000.0, 1.6 * mpp * max(max(xs) - min(xs), max(ys) - min(ys))) / mpp
    m = min(m, 9000 / mpp)
    return int(min(xs) - m), int(min(ys) - m), int(max(xs) + m) + 1, int(max(ys) + m) + 1, mpp


def radius_of(geo):
    pts = [px(*p[:2]) for poly in rings_of(geo) for p in poly[0]]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return round(max(max(xs) - min(xs), max(ys) - min(ys)) / 2 * crop_of(geo)[4])


def tiles_of(c):
    return [(x, y) for x in range(c[0] // 256, c[2] // 256 + 1) for y in range(c[1] // 256, c[3] // 256 + 1)]


def view_of(job):
    gid, geo, cache = job
    global CACHE
    CACHE = cache
    c = crop_of(geo)
    x0, y0, x1, y1, mpp = c
    tx0, ty0 = x0 // 256, y0 // 256
    big = np.zeros(((y1 // 256 - ty0 + 1) * 256, (x1 // 256 - tx0 + 1) * 256), np.float32)
    for t in tiles_of(c):
        a = np.asarray(Image.open(tile_file(t)).convert('RGB'), np.float32)
        big[(t[1] - ty0) * 256:(t[1] - ty0 + 1) * 256, (t[0] - tx0) * 256:(t[0] - tx0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    ox, oy = tx0 * 256, ty0 * 256
    dem = big[y0 - oy:y1 - oy, x0 - ox:x1 - ox] * EXAG
    h, w = dem.shape
    k = 4  # finer than the terrain, so a glacier of a few cells keeps its shape
    im = Image.new('L', (w * k, h * k))
    d = ImageDraw.Draw(im)
    for poly in rings_of(geo):
        for i, ring in enumerate(poly):
            q = [((px(*p[:2])[0] - x0) * k, (px(*p[:2])[1] - y0) * k) for p in ring]
            if len(q) > 2:
                d.polygon(q, fill=0 if i else 255)
    my, mx = np.nonzero(np.asarray(im))
    if not len(my):
        return gid, None
    pick = np.random.default_rng(1).permutation(len(my))[:500]
    fx, fy = (mx[pick] + .5) / k - .5, (my[pick] + .5) / k - .5
    gy, gx = np.gradient(dem, mpp)

    def at(a, X, Y):
        X, Y = np.clip(X, 0, w - 1.001), np.clip(Y, 0, h - 1.001)
        i, j = X.astype(np.int32), Y.astype(np.int32)
        u, v = X - i, Y - j
        return a[j, i] * (1 - u) * (1 - v) + a[j, i + 1] * u * (1 - v) + a[j + 1, i] * (1 - u) * v + a[j + 1, i + 1] * u * v

    z, sx, sy = at(dem, fx, fy), at(gx, fx, fy), -at(gy, fx, fy)     # slope to the east and to the north
    E, N = fx * mpp, -fy * mpp
    e0, n0 = E.mean(), N.mean()
    best = None
    for p in PITCHES:
        sp, cp = math.sin(math.radians(p)), math.cos(math.radians(p))
        for b in BEARINGS:
            sb, cb = math.sin(math.radians(b)), math.cos(math.radians(b))
            along, right = (E - e0) * sb + (N - n0) * cb, (E - e0) * cb - (N - n0) * sb
            up, depth = cp * along + sp * z, -sp * along + cp * z
            hw, hh = max(20.0, np.ptp(right) / 2), max(20.0, np.ptp(up) / 2)
            unit = max(hw / ASPECT, hh)                             # half height of the picture in metres
            dist = max(NEAR_M, 3.6 * unit) * sp                      # horizontal way to the camera
            s = np.geomspace(mpp * 1.5, dist, 34)[:, None]
            ground = at(dem, fx - s * sb / mpp, fy + s * cb / mpp)
            free = (ground < z + s * cp / sp + 6).all(axis=0)
            face = np.clip(cp + sp * (sx * sb + sy * cb), 0, None)   # visible area per horizontal area
            seen = float((free & (face > .05)).mean())
            fill = float((face * free).mean()) * len(my) * (mpp / k) ** 2 / (4 * unit * unit * ASPECT)
            score = seen ** 1.5 * (.35 + min(fill, .6)) * (1 + .12 * (p - 42) / 18)
            if best is None or score > best[0]:
                U, D = (up.max() + up.min()) / 2, (depth.max() + depth.min()) / 2
                R = (right.max() + right.min()) / 2
                al, zz = cp * U - sp * D, sp * U + cp * D
                best = (score, seen, fill, b, p, e0 + R * cb + al * sb, n0 - R * sb + al * cb, zz / EXAG, hw, hh)
    lon, lat = lonlat(x0 + .5 + best[5] / mpp, y0 + .5 - best[6] / mpp)
    return gid, ([best[3], best[4], round(lon, 5), round(lat, 5), round(best[7]), round(best[8]), round(best[9]), radius_of(geo)], round(best[1], 3), round(best[2], 3))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--build', required=True)
    ap.add_argument('--cache', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--only', default='')
    ap.add_argument('--jobs', type=int, default=3)
    a = ap.parse_args()
    global CACHE
    CACHE = os.path.abspath(a.cache)
    os.makedirs(CACHE, exist_ok=True)

    def doc(path):
        p = os.path.join(CACHE, a.build + '-' + path.replace('/', '-'))
        if not os.path.exists(p):
            with open(p, 'wb') as f:
                f.write(get(CDN + a.build + '/' + path))
        with open(p, encoding='utf8') as f:
            return json.load(f)

    cat = doc('catalog.json')['glaciers']
    regions = sorted({g['region'] for g in cat})
    with ThreadPoolExecutor(8) as ex:
        geo = {f['properties']['id']: f['geometry'] for fc in ex.map(lambda r: doc('outline/%s-L3.json' % r), regions) for f in fc['features']}
    only = set(filter(None, a.only.split(',')))
    jobs = [(g['id'], geo[g['id']], CACHE) for g in cat if g['id'] in geo and (not only or g['id'] in only)]
    tiles = sorted({t for j in jobs for t in tiles_of(crop_of(j[1]))})
    print(len(cat), 'glaciers,', len(jobs), 'with an outline,', len(tiles), 'terrain tiles', flush=True)
    with ThreadPoolExecutor(12) as ex:
        list(ex.map(tile_file, tiles))
    print('terrain ready', flush=True)
    with ProcessPoolExecutor(a.jobs) as ex:
        res = dict(ex.map(view_of, jobs, chunksize=8))
    ok = {k: v for k, v in res.items() if v}
    seen, fill = np.array([v[1] for v in ok.values()]), np.array([v[2] for v in ok.values()])
    print('free share of the surface: median %.2f, p10 %.2f, min %.2f; picture filled: median %.2f' % (np.median(seen), np.percentile(seen, 10), seen.min(), np.median(fill)))
    if only:
        for k, v in ok.items():
            print(k, v)
    with open(a.out, 'w', encoding='utf8', newline='\n') as f:
        f.write('{"schema":1,"build":"%s","views":{\n' % a.build)
        f.write(',\n'.join('"%s":%s' % (k, json.dumps(ok[k][0], separators=(',', ':'))) for k in sorted(ok)))
        f.write('\n}}\n')


if __name__ == '__main__':
    main()
