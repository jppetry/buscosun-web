# Spalten: id,h,tag,nacht,n,mensch, tier, 17 Cube, 7 Station
import sys,numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier as G
from sklearn.linear_model import LogisticRegression as L
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
S=sys.argv[1];K=int(sys.argv[2]);a=np.load(S+'/m.npy');a=a[(a[:,3]==K)&~np.isnan(a[:,7:10]).any(1)]
y=(a[:,4]<=38).astype(int);day=a[:,2];C=a[:,7:24];O=a[:,24:31];blk=((day-day.min())//10).astype(int)
def regel(x): return (1-x[:,0]/100)*(1-x[:,1]/100)*(1-.55*x[:,2]/100)
base=C[:,:5];spr=(C[:,5]-C[:,6])[:,None];osp=(O[:,4]-O[:,5])[:,None];wind=np.hypot(C[:,7],C[:,8])[:,None]
fL=np.nan_to_num(np.c_[C[:,:4]/100,regel(C)[:,None],spr,wind,C[:,9:12]/100],nan=0)
fLO=np.nan_to_num(np.c_[fL,O[:,:4]/100,regel(O)[:,None],osp,np.log1p(np.nan_to_num(O[:,6],nan=2e4))],nan=0)
sets={'Regel Cube':None,'Regel Station':None,'einfach Cube':('L',fL),'einfach Cube+Station':('L',fLO),'Bäume Cube':('G',np.c_[C,spr,wind]),'Bäume Cube+Station':('G',np.c_[C,spr,wind,O,osp])}
def oof(kind,X):
    p=np.full(len(y),np.nan)
    for b in np.unique(blk):
        te=blk==b;d0,d1=day[te].min(),day[te].max();tr=(day<d0-K-1)|(day>d1+K+1)
        m=make_pipeline(StandardScaler(),L(C=1,max_iter=300)) if kind=='L' else G(max_iter=120,learning_rate=.06,max_leaf_nodes=15,min_samples_leaf=400,l2_regularization=5)
        p[te]=m.fit(X[tr],y[tr]).predict_proba(X[te])[:,1]
    return p
def ziel(p,q=.8):
    # Schwelle je Block nur aus den anderen Blöcken
    s=np.zeros(len(y),bool)
    for b in np.unique(blk):
        o=blk!=b;r=np.argsort(-p[o]);h=np.cumsum(y[o][r])/np.arange(1,o.sum()+1);ok=np.where(h>=q)[0];ok=ok[ok>200]
        if len(ok): s[blk==b]=p[blk==b]>=p[o][r][ok[-1]]
    return s
print(f'\nNacht {K}: {len(y)} Stunden, klar {y.mean():.3f}')
for n,v in sets.items():
    p=regel(C) if n=='Regel Cube' else np.nan_to_num(regel(O),nan=0) if v is None else oof(*v)
    top=np.argsort(-p)[:int((regel(C)>=.55).sum())]
    s=ziel(p);bs=((p-y)**2).mean()
    print(f'{n:22s} gleich oft gesagt: stimmt {y[top].mean():.3f} | Ziel 80 %: gesagt {s.mean():.3f} stimmt {y[s].mean() if s.any() else float("nan"):.3f} gefunden {(s&(y==1)).sum()/y.sum():.3f} | Brier {bs:.4f}',flush=True)
    if v is not None: np.save(f'{S}/p_{K}_{n.replace(" ","_").replace("+","_").replace("ä","ae")}.npy',np.c_[a[:,[0,1,2,4,5]],y,p])
