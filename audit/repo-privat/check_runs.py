"""YAML (no duplicate keys) + `bash -n` of every run block (with ${{ }} replaced by a word). Usage: check_runs.py <files...>"""
import re
import subprocess
import sys

import yaml


class Strict(yaml.SafeLoader):
    pass


def no_dups(loader, node, deep=False):
    keys = set()
    for k, _ in node.value:
        key = loader.construct_object(k, deep=deep)
        if key in keys:
            raise ValueError(f'duplicate key {key!r} line {k.start_mark.line + 1}')
        keys.add(key)
    return loader.construct_mapping(node, deep)


Strict.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, no_dups)
bad = 0
for f in sys.argv[1:]:
    doc = yaml.load(open(f, encoding='utf-8').read(), Loader=Strict)
    n = 0
    for job in doc['jobs'].values():
        for st in job.get('steps', []):
            run = st.get('run')
            if not run:
                continue
            n += 1
            src = re.sub(r'\$\{\{.*?\}\}', 'X', run)
            p = subprocess.run(['bash', '-n'], input=src, capture_output=True, text=True)
            if p.returncode:
                bad += 1
                print(f'BAD bash {f} step {st.get("name")}: {p.stderr.strip()[:200]}')
    print(f'ok  {f.replace(chr(92), "/").split("/")[-1]}: {n} run blocks')
sys.exit(1 if bad else 0)
