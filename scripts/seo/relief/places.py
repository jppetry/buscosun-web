"""Relief pictures of the place pages: places.py --points points.json --cache DIR --out DIR [--only a,b] [--workers 4]

Per place: <slug>.webp (1600x760, the place at 66 % / 40 %), <slug>-m.webp (900x1000, 50 % / 30 %) and <slug>.jpg (1200x630
for link previews). The page puts the marker at the same percentages (object-position), so it stays on the place however
the picture is cropped. Existing files are kept (--force renders again).
"""
import argparse, json, math, os, sys, time
from multiprocessing import Pool
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import Cache, project, render

Z = 11
L, LP = (1600, 760), (.66, .40)
M, MP = (900, 1000), (.5, .30)
OG = (1200, 630)
X0 = int(max(L[0] * LP[0], M[0] * MP[0])); X1 = int(max(L[0] * (1 - LP[0]), M[0] * (1 - MP[0]), OG[0] / 2)) + 1
Y0 = int(max(L[1] * LP[1], M[1] * MP[1], OG[1] / 2)) + 1; Y1 = int(max(L[1] * (1 - LP[1]), M[1] * (1 - MP[1]), OG[1] / 2)) + 1
A = None
C = None


def init(a):
    global A, C
    A, C = a, Cache(a.cache)


def one(p):
    base = f'{A.out}/{p["slug"]}'
    files = [f'{base}.webp', f'{base}-m.webp', f'{base}.jpg']
    if not A.force and all(os.path.exists(f) for f in files): return p['slug'], 0, None
    try:
        px, py = project(p['lat'], p['lon'], Z)
        x0, y0 = round(px) - X0, round(py) - Y0
        w, h = X0 + X1, Y0 + Y1
        res = 156543.03 * math.cos(math.radians(p['lat'])) / 2 ** Z
        im = Image.fromarray(render(C.elevation(Z, x0, y0, w, h), C.cover(Z, x0, y0, w, h), res))
        def crop(size, at):
            x, y = round(X0 - size[0] * at[0]), round(Y0 - size[1] * at[1])
            return im.crop((x, y, x + size[0], y + size[1]))
        crop(L, LP).save(files[0], quality=66, method=5)
        crop(M, MP).save(files[1], quality=62, method=5)
        og = crop(OG, (.5, .5)); k = 3
        pin = Image.new('L', (40 * k, 40 * k), 0); ImageDraw.Draw(pin).ellipse((4 * k, 4 * k, 36 * k, 36 * k), fill=255)
        dot = Image.new('L', (40 * k, 40 * k), 0); ImageDraw.Draw(dot).ellipse((10 * k, 10 * k, 30 * k, 30 * k), fill=255)
        at = (OG[0] // 2 - 20, OG[1] // 2 - 20)
        og.paste((255, 255, 255), at, pin.resize((40, 40), Image.LANCZOS)); og.paste((196, 83, 42), at, dot.resize((40, 40), Image.LANCZOS))
        og.save(files[2], quality=74, optimize=True, progressive=True)
        return p['slug'], sum(os.path.getsize(f) for f in files), None
    except Exception as e:
        return p['slug'], 0, f'{type(e).__name__}: {e}'


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    for k in ('points', 'cache', 'out'): ap.add_argument(f'--{k}', required=True)
    ap.add_argument('--only'); ap.add_argument('--workers', type=int, default=4); ap.add_argument('--force', action='store_true')
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    pts = json.load(open(a.points, encoding='utf8'))
    if a.only: pts = [p for p in pts if p['slug'] in a.only.split(',')]
    # Neighbours after each other: the tiles are then shared through the cache.
    pts.sort(key=lambda p: (round(p['lat'] * 2), p['lon']))
    t, tot, bad = time.time(), 0, []
    with Pool(a.workers, init, (a,)) as pool:
        for i, (slug, size, err) in enumerate(pool.imap_unordered(one, pts, chunksize=4), 1):
            tot += size
            if err: bad.append(slug); print(f'{slug}: {err}', flush=True)
            if i % 50 == 0 or i == len(pts): print(f'{i}/{len(pts)} · {tot / 1e6:.0f} MB · {time.time() - t:.0f} s', flush=True)
    if bad: print('ohne Bild:', ', '.join(bad)); sys.exit(1)
