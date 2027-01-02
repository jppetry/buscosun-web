# Wie einig sind sich zwei Messstellen selbst? Obergrenze für jede Vorhersage.
import json,gzip,glob,sys,math,collections
S=sys.argv[1];ob=collections.defaultdict(dict);P={}
for f in glob.glob(S+'/wolken/*.json.gz'):
    d=json.load(gzip.open(f))
    for p in d['pts']:P[p[0]]=p
    for i,ms,n in d['ob']:ob[i][ms]=n<=38
I=list(ob);B={10:[0,0,0],20:[0,0,0],30:[0,0,0],50:[0,0,0]}
for a in range(len(I)):
    for b in range(len(I)):
        if a==b:continue
        p,q=P[I[a]],P[I[b]];km=111.2*math.hypot(p[2]-q[2],(p[3]-q[3])*math.cos(math.radians(p[2])))
        if km>50 or abs((p[4]or 0)-(q[4]or 0))>150:continue
        k=next(x for x in B if km<=x);B[k][2]+=1
        for ms,c in ob[I[a]].items():
            if c and ms in ob[I[b]]:B[k][0]+=1;B[k][1]+=ob[I[b]][ms]
for k,(n,h,s) in B.items():print(f'bis {k} km: {s//2} Paare, {n} klare Stunden, Nachbar auch klar {h/max(n,1):.3f}')
