"""Fits the chance of a clear sky (`src/stars/snChance.ts`) on the table of `laden.py`: one logistic regression per night 0..5, blended by lead time.
   python -I -X utf8 eichen.py <dir with m.npy> <out.json>     prints the check on ten-day blocks the fit has not seen, writes the numbers of all days"""
import sys, json, numpy as np
from sklearn.linear_model import LogisticRegression as L
S, OUT = sys.argv[1:3]
a = np.load(S + '/m.npy'); a = a[a[:, 3] <= 5]
# id,h,day,night,n,human,tier, clcl clcm clch clct sd t2m td u v rh925 rh850 rh700 ...
use = [7, 8, 9, 10, 12, 13, 14, 15, 17, 18]; a = a[~np.isnan(a[:, use]).any(1)]
lo, mi, hi, ct, t, td, u, v, r8, r7 = (a[:, i] for i in use)
X = np.c_[lo/100, mi/100, hi/100, ct/100, (1-lo/100)*(1-mi/100)*(1-.55*hi/100), np.clip(t-td, 0, 30)/10, np.hypot(u, v)/10, r8/100, r7/100]
y = (a[:, 4] <= 38).astype(int); day, K = a[:, 2], a[:, 3].astype(int); blk = ((day-day.min())//10).astype(int)
# lead: the archive slot stands at 23 h UTC of its day; the cube run is about 2 h older
slot = (day-719163)*24+23; lead = a[:, 1]-slot; mid = np.array([lead[K == k].mean() for k in range(6)])
def fit(m):
    W = []
    for k in range(6):
        q = m & (K == k); c = L(C=1, max_iter=500).fit(X[q], y[q]); W.append([*c.coef_[0], c.intercept_[0]])
    return np.array(W)
def pred(W, X, lead):
    P = 1/(1+np.exp(-(X@W[:, :-1].T+W[:, -1]))); i = np.clip(np.searchsorted(mid, lead)-1, 0, 4); w = np.clip((lead-mid[i])/(mid[i+1]-mid[i]), 0, 1); r = np.arange(len(X))
    return P[r, i]*(1-w)+P[r, i+1]*w
p = np.full(len(y), np.nan)
for b in np.unique(blk):
    te = blk == b; p[te] = pred(fit((day < day[te].min()-7) | (day > day[te].max()+7)), X[te], lead[te])
print('Mitten der Nächte in h', mid.round(1)); hit = []
for k in range(6):
    q = K == k; row = [(y[q & (p >= l) & (p < h)].mean()*100, (p[q] >= l).mean()*100-(p[q] >= h).mean()*100) for l, h in ((0, .3), (.3, .7), (.7, 2))]; hit.append([round(r[0]) for r in row])
    print('Nacht', k, ' | '.join(f'{x:.0f} ({s:.0f}%)' for x, s in row), 'Brier', round(((p[q]-y[q])**2).mean(), 4), 'Mittel gesagt/gemessen', p[q].mean().round(3), y[q].mean().round(3))
W = fit(np.ones(len(y), bool)); json.dump({'mid': mid.round(1).tolist(), 'w': W.round(3).tolist(), 'hit': hit, 'n': len(y), 'probe': [[X[i].round(4).tolist(), float(lead[i]), float(pred(W.round(3), X[i:i+1].round(4), lead[i:i+1])[0].round(5))] for i in range(0, len(y), len(y)//12)][:12]}, open(OUT, 'w'))
print(W.round(2))
