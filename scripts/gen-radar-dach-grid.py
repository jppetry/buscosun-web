"""Static grids of the DACH radar picture (audit/hd-regenradar.md): terrain height, country weights, country codes.

  python scripts/gen-radar-dach-grid.py        (numpy, scipy, Pillow; needs the network for the terrain tiles)

Writes to src/radar/dach/ (the producer checks out only src/ and scripts/):
  weights.png  900 x H   RGB = weight of the German / Austrian / Swiss radar x 255. The sum fades to 0 between 24 and 30 cells
                         outside the three countries, the change from one radar to the next spans about 5 cells.
  relief.png   450 x H/2 R = height >> 4, G = (height & 15) << 4 (metres, 0..4095), B = German weight inside Germany (250-m picture)
  land.png     450 x H/2 0 outside, 60 DE, 140 AT, 220 CH + LI
Grid: Mercator, 5.6..17.4 E, 45.6..55.2 N (src/sources/radarDach.ts carries the same numbers). Terrain: Terrarium tiles z8.
"""
import io, json, math, os, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as N

LO0, LO1, LA0, LA1, W, Z = 5.6, 17.4, 45.6, 55.2, 900, 8
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
out = os.path.join(root, 'src', 'radar', 'dach')
merc = lambda la: np.log(np.tan(np.pi / 4 + np.radians(la) / 2))
MT, MB = float(merc(LA1)), float(merc(LA0))
H = round(W * (MT - MB) / math.radians(LO1 - LO0))
lon = LO0 + (np.arange(W) + .5) / W * (LO1 - LO0)
my = MT - (np.arange(H) + .5) / H * (MT - MB)
print('grid', W, H)

n = 2 ** Z
fx, fy = (lon + 180) / 360 * n, (1 - my / math.pi) / 2 * n
X, Y = range(int(fx.min()), int(fx.max()) + 1), range(int(fy.min()), int(fy.max()) + 1)
def tile(q):
    req = urllib.request.Request(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{q[0]}/{q[1]}.png', headers={'User-Agent': 'radar-grid'})
    p = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=60).read())).convert('RGB')).astype('f4')
    return q, p[..., 0] * 256 + p[..., 1] + p[..., 2] / 256 - 32768
A = np.zeros((len(Y) * 256, len(X) * 256), 'f4')
with ThreadPoolExecutor(8) as ex:
    for (x, y), v in ex.map(tile, [(x, y) for x in X for y in Y]):
        A[(y - Y[0]) * 256:(y - Y[0] + 1) * 256, (x - X[0]) * 256:(x - X[0] + 1) * 256] = v
E = N.map_coordinates(A, np.meshgrid((fy - Y[0]) * 256 - .5, (fx - X[0]) * 256 - .5, indexing='ij'), order=1)

def mask(names):
    im = Image.new('L', (W * 2, H * 2)); d = ImageDraw.Draw(im)
    for k in names:
        q = json.load(open(os.path.join(root, 'public', 'countries', f'{k}.geojson'), encoding='utf8'))
        for g in ([f['geometry'] for f in q['features']] if 'features' in q else [q.get('geometry', q)]):
            for po in (g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]):
                d.polygon([((a - LO0) / (LO1 - LO0) * W * 2, (MT - float(merc(b))) / (MT - MB) * H * 2) for a, b, *_ in po[0]], fill=255)
    return np.asarray(im.resize((W, H), Image.BOX)) / 255.
M = [mask(['DE']), mask(['AT']), mask(['CH', 'LI'])]
D = sum(M).clip(0, 1); far = N.distance_transform_edt(D < .5)
own = np.argmin([N.distance_transform_edt(m < .5) for m in M], 0)
wt = np.stack([N.gaussian_filter((own == i) * 1., 2.5) for i in range(3)]); wt /= wt.sum(0)
keep = np.clip((30 - far) / 6, 0, 1)
png = lambda a, name: (Image.fromarray(a.astype('uint8')).save(os.path.join(out, name), optimize=True), print(name, os.path.getsize(os.path.join(out, name)) // 1024, 'KB'))
png(np.dstack([np.round(w * keep * 255) for w in wt]), 'weights.png')
h = np.clip(np.round(E), 0, 4095).astype(int)
png(np.dstack([h >> 4, (h & 15) << 4, np.round(wt[0] * (D > .5) * 255)])[::2, ::2], 'relief.png')
png(np.where(D > .5, np.array([60, 140, 220])[own], 0)[::2, ::2], 'land.png')
