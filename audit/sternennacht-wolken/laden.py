import json,gzip,glob,sys,numpy as np,datetime as dt
S=sys.argv[1];ob={}
for f in glob.glob(S+'/wolken/*.json.gz'):
    for i,ms,n in json.load(gzip.open(f))['ob']: ob[(i,ms)]=n
ids=json.load(open(S+'/ids.json'));ix={k:i for i,k in enumerate(ids)};c=json.load(open(S+'/cdc.json'));R=[]
for f in sorted(glob.glob(S+'/merkmale/*.json.gz')):
    day=dt.date.fromisoformat(f.replace('\\','/').split('/')[-1][:10]).toordinal()
    for r in json.load(gzip.open(f)):
        n=ob.get((r[0],r[1]))
        if n is None: continue
        v=c.get(r[0],{}).get(str(r[1]//3600000))
        R.append([ix[r[0]],r[1]/3.6e6,day,r[2],n,{'P':1,'I':0}.get(v and v[1],-1)]+[np.nan if x is None else x for x in r[3:]])
a=np.array(R,dtype=np.float64);np.save(S+'/m.npy',a);print(a.shape)
