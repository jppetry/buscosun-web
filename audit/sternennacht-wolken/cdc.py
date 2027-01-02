import sys,re,json,gzip,math,os,urllib.request,concurrent.futures as cf
S=sys.argv[1];B='https://opendata.dwd.de/climate_environment/CDC/observations_germany/climate/hourly/cloudiness/recent/'
have=set(re.findall(r'href="(stundenwerte_N_\d+_akt\.zip)"',open(S+'/cdc_index.html').read()))
st=[]
for l in open(S+'/cdc_st.txt',encoding='latin-1').read().splitlines()[2:]:
    p=l.split()
    if len(p)>6: st.append((p[0].zfill(5),float(p[4]),float(p[5]),int(p[3])))
d=json.load(gzip.open(S+'/wolken/2026-11-10-2314.json.gz'));ob={o[0] for o in d['ob']};m={}
for i,c,la,lo,el,nm in d['pts']:
    if i not in ob or c!='DE': continue
    b=min((s for s in st if f'stundenwerte_N_{s[0]}_akt.zip' in have),key=lambda s:math.hypot(s[1]-la,(s[2]-lo)*.63))
    km=111.2*math.hypot(b[1]-la,(b[2]-lo)*.63)
    if km<3 and abs(b[3]-(el or 0))<60: m[i]=b[0]
print(len(m),'von',len(ob),'Stationen zugeordnet');json.dump(m,open(S+'/cdc_map.json','w'))
def g(c):
    f=f'{S}/cdc/{c}.zip'
    if not os.path.exists(f): open(f,'wb').write(urllib.request.urlopen(B+f'stundenwerte_N_{c}_akt.zip',timeout=40).read())
    return os.path.getsize(f)
with cf.ThreadPoolExecutor(6) as ex: print(sum(ex.map(g,sorted(set(m.values()))))/1e6,'MB')
