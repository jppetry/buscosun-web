# Ganze Nächte: mindestens 3 klare dunkle Stunden vorhergesagt / gemessen (nur stündliche Stufe)
import sys,numpy as np
S=sys.argv[1]
a=np.load(S+'/m.npy')
for K in (0,1):
    b=a[(a[:,3]==K)&(a[:,6]==1)];f=(1-b[:,7]/100)*(1-b[:,8]/100)*(1-.55*b[:,9]/100)>=.55;y=b[:,4]<=38
    key=b[:,0]*1e6+b[:,2];u,i=np.unique(key,return_inverse=True);n=np.bincount(i);pf=np.bincount(i,f);py=np.bincount(i,y);ok=n>=6
    for h in (2,3,4):
        P,Y=pf[ok]>=h,py[ok]>=h;print(f'Nacht {K}, ab {h} klaren Stunden: {ok.sum()} Stationsnächte, gemessen {Y.mean():.3f}, gesagt {P.mean():.3f}, stimmt {Y[P].mean():.3f}, gefunden {P[Y].mean():.3f}; ohne jede klare Stunde trotz Zusage {(py[ok][P]==0).mean():.3f}')
