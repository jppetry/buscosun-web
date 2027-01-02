"""ESA WorldCover 2021 v200 (CC BY 4.0), overview of 9000 px per 3-degree tile (about 40 m) as wc/<tile>.npy: worldcover.py --cache DIR [tile …]"""
import struct, zlib, sys, os, time, urllib.request
import numpy as np
from concurrent.futures import ThreadPoolExecutor
import argparse
ap = argparse.ArgumentParser(); ap.add_argument('--cache', required=True); ap.add_argument('tiles', nargs='*'); A = ap.parse_args(); here = A.cache; os.makedirs(f'{here}/wc', exist_ok=True)
def rng(u, a, b):
    for i in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u, headers={'Range': f'bytes={a}-{b-1}'}), timeout=60).read()
        except Exception as e:
            if getattr(e, 'code', 0) == 404: return None
            if i == 3: raise
            time.sleep(1 + i)
def load(name):
    f = f'{here}/wc/{name}.npy'
    if os.path.exists(f): return name, 'da'
    u = f'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{name}_Map.tif'
    h = rng(u, 0, 1 << 20)
    if h is None: return name, 'keine Kachel (Meer)'
    en = '<' if h[:2] == b'II' else '>'; off = struct.unpack(en + 'I', h[4:8])[0]
    while off:
        n = struct.unpack(en + 'H', h[off:off + 2])[0]; T = {}
        for i in range(n):
            t, ty, c, v = struct.unpack(en + 'HHII', h[off + 2 + i * 12:off + 14 + i * 12]); sz = {1: 1, 2: 1, 3: 2, 4: 4}.get(ty, 8) * c
            if ty in (3, 4) and sz > 4:
                raw = h[v:v + sz] if v + sz <= len(h) else rng(u, v, v + sz); T[t] = struct.unpack(en + ('H' if ty == 3 else 'I') * 0 + f'{c}' + ('H' if ty == 3 else 'I'), raw)
            elif ty == 3: T[t] = struct.unpack(en + 'HH', struct.pack(en + 'I', v))[:c]
            elif ty == 4: T[t] = (v,)
        if T[256][0] == 9000: break
        off = struct.unpack(en + 'I', h[off + 2 + n * 12:off + 6 + n * 12])[0]
    else: return name, 'keine 9000er-Ebene'
    tw, th, W, H = T[322][0], T[323][0], T[256][0], T[257][0]; O, C = T[324], T[325]; cols = (W + tw - 1) // tw
    a = np.zeros((((H + th - 1) // th) * th, cols * tw), np.uint8)
    def one(i):
        if not C[i]: return
        d = zlib.decompress(rng(u, O[i], O[i] + C[i])) if T[259][0] in (8, 32946) else None
        b = np.frombuffer(d, np.uint8).reshape(th, tw)
        if T.get(317, (1,))[0] == 2: b = np.cumsum(b, 1, dtype=np.uint8)
        y, x = divmod(i, cols); a[y * th:y * th + th, x * tw:x * tw + tw] = b
    with ThreadPoolExecutor(12) as p: list(p.map(one, range(len(O))))
    np.save(f, a[:H, :W]); return name, f'{sum(C) / 1e6:.1f} MB', np.unique(a[:H, :W]).tolist()
names = [f'N{la:02d}E{lo:03d}' for la in range(45, 57, 3) for lo in range(3, 21, 3)] if not A.tiles else A.tiles
t = time.time()
with ThreadPoolExecutor(3) as p:
    for r in p.map(load, names): print(*r, f'{time.time() - t:.0f}s', flush=True)
