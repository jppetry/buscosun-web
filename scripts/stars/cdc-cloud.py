"""DWD hourly cloud cover (opendata CDC, `cloudiness/recent`, zips in <dir>/cdc, `cdc_map.json` = our id → DWD id) → <dir>/cdc.json for
`cloud-check.mjs --score --cdc=`. {id: {epoch hour: [eighths, "P"|"I"]}}; -1 = sky not visible. Run with `python -I`."""
import sys, json, zipfile, calendar
d = sys.argv[1]; out = {}
for pid, sid in json.load(open(f'{d}/cdc_map.json')).items():
    z = zipfile.ZipFile(f'{d}/cdc/{sid}.zip'); t = z.read(next(n for n in z.namelist() if n.startswith('produkt'))).decode('latin-1')
    o = out[pid] = {}
    for l in t.splitlines()[1:]:
        p = [x.strip() for x in l.split(';')]
        if p[1] < '2026091400' or p[4] == '-999': continue
        m = p[1]; o[calendar.timegm((int(m[:4]), int(m[4:6]), int(m[6:8]), int(m[8:10]), 0, 0)) // 3600] = [int(p[4]), p[3]]
json.dump(out, open(f'{d}/cdc.json', 'w'))
