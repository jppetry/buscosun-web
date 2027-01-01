# fusion-ideen: how much is left for a non-linear learner? Gradient boosting on the residual of the linear member, train valid < 2026-12-01, judge issues 05.-30.12.; table "near" (Hna, December-blind) as baseline for 0-48 h.
import json, sys, numpy as np, time
from sklearn.ensemble import HistGradientBoostingRegressor
d = sys.argv[1]; var = sys.argv[2]; lo, hi = int(sys.argv[3]), int(sys.argv[4]); rng = np.random.default_rng(1)
cols = json.load(open(f'{d}/rows-archive-0.json', encoding='utf8'))['cols']; C = {c: i for i, c in enumerate(cols)}; W = len(cols)
h = lambda s: np.datetime64(s, 'h').astype(int); TE, J0, J1 = h('2026-12-01'), h('2026-12-05'), h('2026-12-31')
parts = []
for f in ('archive-0', 'archive-1', 'archive-3', 'hindcast-0', 'hindcast-1'):
    a = np.memmap(f'{d}/rows-{f}.f32', dtype='<f4', mode='r').reshape(-1, W); step = 200000
    for i in range(0, len(a), step):
        b = np.asarray(a[i:i + step]); ld = b[:, C['lead']]; iss = b[:, C['issueH']]; vh = b[:, C['validH']]; arch = b[:, C['src']] == 1
        keep = (ld > lo) & (ld <= hi) & (b[:, C['src']] != 3); jud = arch & (iss >= J0) & (iss < J1); tr = vh < TE
        r = rng.random(len(b)); keep &= (jud & (r < .5)) | (tr & ~jud & (r < np.where(arch, .5, .12))); parts.append(b[keep])
X = np.concatenate(parts); del parts
y = X[:, C['y_' + var]]; m = X[:, C['m_' + var]].copy(); dh = X[:, C['dh']]; rule = X[:, C['rule']]
if var == 't': f = np.clip((dh - 100) / 400, 0, 1); m = (1 - f) * m + f * rule
if var == 'td': f = np.clip((dh - 100) / 400, 0, 1); m = np.minimum(m, (1 - f) * X[:, C['m_t']] + f * rule)
base = np.where(np.isfinite(rule), np.minimum(X[:, C['k_td']] - .0018 * dh, rule), np.nan) if var == 'td' else rule if var == 't' else X[:, C['k_' + var]]
bad = {C[c] for c in ('src', 'pt', 'issueH', 'validH')} | {i for c, i in C.items() if c.startswith(('y_', 'm_', 's_'))}; ann = {C['z0'] + k for k in ()}
feat = [i for i in range(W) if i not in bad]; F = np.column_stack([X[:, feat], base, m]); vh = X[:, C['validH']]; iss = X[:, C['issueH']]; jud = (X[:, C['src']] == 1) & (iss >= J0) & (iss < J1); ok = np.isfinite(y) & np.isfinite(m) & np.isfinite(base); tr = ok & ~jud & (vh < TE); te = ok & jud
pt = X[:, C['pt']].astype(int); g = HistGradientBoostingRegressor(loss='absolute_error', max_iter=250, learning_rate=.06, max_leaf_nodes=31, min_samples_leaf=400, l2_regularization=5, early_stopping=False, random_state=1)
t0 = time.time(); g.fit(F[tr], (y - base)[tr]); p = g.predict(F[te]) + base[te]
def mae(q, s): e = np.abs(q - y[te]); ids = pt[te]; n = np.bincount(ids[s], minlength=ids.max() + 1); w = np.bincount(ids[s], e[s], minlength=ids.max() + 1); k = n > 20; return (w[k] / n[k]).mean(), k.sum()
out = {}
# unseen stations: 2 halves
fold = (pt * 7919 % 2).astype(int); pu = np.full(len(F), np.nan)
for k in (0, 1): gg = HistGradientBoostingRegressor(**g.get_params()).fit(F[tr & (fold != k)], (y - base)[tr & (fold != k)]); s = te & (fold == k); pu[s] = gg.predict(F[s]) + base[s]
pu = pu[te]; line = [f'{var} {lo}-{hi} h Training {tr.sum()} Prüfung {te.sum()} {time.time() - t0:.0f} s']
d2 = dh[te]
for name, s in (('alle', np.ones(te.sum(), bool)), ('unter -300', d2 < -300), ('-300..-100', (d2 >= -300) & (d2 < -100)), ('+-100', np.abs(d2) <= 100), ('ueber 100', d2 > 100)):
    a, n = mae(m[te], s); b, _ = mae(p, s); c, _ = mae(pu, s); line.append(f'  {name}: {n} St. heute {a:.3f} | Baeume {b:.3f} | Baeume an fremden Stationen {c:.3f}')
np.savez_compressed(f'{d}/boost-{var}-{lo}.npz', p=p, pu=pu, y=y[te], m=m[te], pt=pt[te]); print('\n'.join(line), flush=True)
