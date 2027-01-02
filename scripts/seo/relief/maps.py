"""Relief maps of the region, country and overview pages: maps.py --cache DIR --out DIR --regions regions.json [--only key,key]

Each map shows one region (Natural Earth borders, scripts/seo/data/dach-admin1.json) on the page background. The frame of
every picture (Web Mercator pixels at zoom z) goes to scripts/seo/data/relief-maps.json; the pages place their dots with it.
"""
import argparse, json, math, os, sys, time
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from common import Cache, project, render
BG = (250, 246, 234); DATA = os.path.join(HERE, '..', 'data')

ap = argparse.ArgumentParser()
for k in ('cache', 'out', 'regions'): ap.add_argument(f'--{k}', required=True)
ap.add_argument('--only'); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
C = Cache(a.cache)
ADM = json.load(open(f'{DATA}/dach-admin1.json', encoding='utf8'))['regions']
wanted = json.load(open(a.regions, encoding='utf8'))  # [{key, country, slug|null}]
if a.only: wanted = [w for w in wanted if w['key'] in a.only.split(',')]
boxes_file = f'{DATA}/relief-maps.json'
boxes = json.load(open(boxes_file, encoding='utf8')) if os.path.exists(boxes_file) else {}
maps = boxes.setdefault('maps', {})
t0 = time.time()
for w in wanted:
    regs = [r for r in ADM if (not w.get('country') or r['country'] == w['country']) and (not w.get('slug') or r['slug'] == w['slug'])]
    if not regs: print('keine Grenze:', w['key']); continue
    rings = [[(lo, la) for lo, la in ring] for r in regs for poly in r['polygons'] for ring in poly]
    lons = [p[0] for r in rings for p in r]; lats = [p[1] for r in rings for p in r]
    # The largest zoom at which the region stays within 1200 x 1500 pixels.
    for z in range(11, 5, -1):
        (x0, y0), (x1, y1) = project(max(lats), min(lons), z), project(min(lats), max(lons), z)
        if x1 - x0 <= 1200 and y1 - y0 <= 1500: break
    pad = 20; X0, Y0 = int(x0) - pad, int(y0) - pad; W, H = int(x1 - x0) + 2 * pad, int(y1 - y0) + 2 * pad
    lat = (max(lats) + min(lats)) / 2; res = 156543.03 * math.cos(math.radians(lat)) / 2 ** z
    k = 3
    def mask(regs, lw):
        m = Image.new('L', (W * k, H * k), 0); d = ImageDraw.Draw(m); l = Image.new('L', (W * k, H * k), 0); dl = ImageDraw.Draw(l)
        for r in regs:
            one = Image.new('L', (W * k, H * k), 0); do = ImageDraw.Draw(one)
            for poly in r['polygons']:
                for i, ring in enumerate(poly):
                    pts = [((px - X0) * k, (py - Y0) * k) for px, py in (project(la, lo, z) for lo, la in ring)]
                    do.polygon(pts, fill=0 if i else 255); dl.line(pts + pts[:1], fill=255, width=lw, joint='curve')
            m.paste(255, (0, 0), one)
        return m.resize((W, H), Image.LANCZOS), l.resize((W, H), Image.LANCZOS)
    m, line = mask(regs, 4 if len(regs) == 1 else 3)
    e = C.elevation(z, X0, Y0, W, H); cov = C.cover(z, X0, Y0, W, H, sub=3 if z > 8 else 4)
    inside = np.asarray(m) > 128; land = inside & (cov[0] < .5)
    lo, hi = np.percentile(e[land] if land.any() else e, [1, 99.3])
    relief = max(hi - lo, 40); ex = float(np.clip(1.5 * (1800 / relief) ** .6, 1.2, 7)) * (res / 49) ** .55
    im = Image.fromarray(render(e, cov, res, ex=ex, lo=lo, hi=hi))
    base = Image.new('RGB', (W, H), BG)
    sh = m.filter(ImageFilter.GaussianBlur(9)).point(lambda v: int(v * .26)); base.paste((70, 62, 48), (4, 7), sh)
    base.paste(im, (0, 0), m); base.paste((60, 54, 44), (0, 0), line.point(lambda v: int(v * (.75 if len(regs) == 1 else .5))))
    f = f'{a.out}/{w["key"]}.webp'; base.save(f, quality=78, method=5)
    maps[w['key']] = {'z': z, 'x0': X0, 'y0': Y0, 'w': W, 'h': H}
    print(f'{w["key"]}: z{z} {W}x{H} {os.path.getsize(f) // 1024} KB · {time.time() - t0:.0f} s', flush=True)
json.dump(boxes, open(boxes_file, 'w', encoding='utf8', newline='\n'), ensure_ascii=False, indent=1, sort_keys=True)
