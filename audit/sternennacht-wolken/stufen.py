import numpy as np,sys,json
S=sys.argv[1];rng=np.random.default_rng(1)
for name in('einfach_Cube','einfach_Cube_Station'):
    print('\n'+name)
    for K in range(6):
        a=np.load(f'{S}/p_{K}_{name}.npy');d,y,p=a[:,2],a[:,5],a[:,6];out=[]
        for l,h in((0,.3),(.3,.7),(.7,1.01)):
            m=(p>=l)&(p<h);u=np.unique(d);s=np.array([[y[m&(d==x)].sum(),(m&(d==x)).sum()] for x in u]);b=[(lambda q:q[0]/max(q[1],1))(s[rng.integers(0,len(u),len(u))].sum(0)) for _ in range(300)]
            out.append(f'{y[m].mean()*100:.0f} [{np.quantile(b,.05)*100:.0f}-{np.quantile(b,.95)*100:.0f}] bei {m.mean()*100:.0f}%, von den klaren {y[m].sum()/y.sum()*100:.0f}%')
        mo=(a[:,1]//720)
        print('Nacht',K,' | '.join(out))
    a=np.load(f'{S}/p_1_{name}.npy');p,y=a[:,6],a[:,5]
    for t,m in(('Dez',a[:,2]>=739000),):pass
    import datetime as dt
    mon=np.array([dt.date.fromordinal(int(x)).month for x in a[:,2]])
    print('Nacht 1, ab 70 % je Monat:',{int(x):f'{y[(mon==x)&(p>=.7)].mean()*100:.0f} ({((mon==x)&(p>=.7)).sum()} h)' for x in np.unique(mon)})
