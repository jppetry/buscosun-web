"""Phase RP: archive workflows read their input from R2 (read-only key) instead of cloning buscosun-data.

In every step that clones buscosun-data, the git lines
    git clone ... https://github.com/jppetry/buscosun-data.git data / cd data / git sparse-checkout set --no-cone P... / git checkout --quiet
become an if/else on ARCHIVE_SOURCE (repo variable, default 'git' = exactly the old lines): 'r2' fetches the same paths P
with `aws s3 sync` (directories) or `aws s3 cp` (files) into data/ and then does `cd data`, so every following line of the
step is unchanged. The second clone of the glacier archive (branch `glacier` -> static-branch, one catalog file) gets the
same switch. The step gains env: ARCHIVE_SOURCE, R2 account/key secrets (read-only), region and checksum settings.
Usage: patch_r2_source.py <in.yml> <out.yml>
"""
import re
import sys

DATA_URL = 'https://github.com/jppetry/buscosun-data.git'
ENV = [
    "ARCHIVE_SOURCE: ${{ vars.ARCHIVE_SOURCE || 'git' }}",
    'R2_ACCOUNT_ID: ${{ secrets.R2_ACCOUNT_ID }}',
    'AWS_ACCESS_KEY_ID: ${{ secrets.R2_READ_ACCESS_KEY_ID }}',
    'AWS_SECRET_ACCESS_KEY: ${{ secrets.R2_READ_SECRET_ACCESS_KEY }}',
    'AWS_DEFAULT_REGION: auto',
    'AWS_REQUEST_CHECKSUM_CALCULATION: when_required',
    'AWS_RESPONSE_CHECKSUM_VALIDATION: when_required',
    "R2_BUCKET: ${{ vars.R2_BUCKET || 'buscosun-data' }}",
]
HELPER = [
    '# Phase RP: ARCHIVE_SOURCE=r2 reads the same paths from R2 (read-only key); git = the old data repo (being retired).',
    'r2() { aws s3 "$@" --endpoint-url "https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com" --only-show-errors; }',
    'echo "Datenquelle: ${ARCHIVE_SOURCE}"',
]
GUARD = 'if [ -z "${R2_ACCOUNT_ID:-}" ] || [ -z "${AWS_ACCESS_KEY_ID:-}" ]; then echo "ARCHIVE_SOURCE=r2, aber die R2-Secrets fehlen"; exit 1; fi'


def indent(s):
    return len(s) - len(s.lstrip(' '))


def fetch_lines(paths, dest):
    out = []
    for p in paths:
        p = p.strip('"').lstrip('/')
        if '.' in p.rstrip('/').split('/')[-1]:
            out.append(f'r2 cp "s3://$R2_BUCKET/{p}" "{dest}/{p}" || echo "{p} fehlt auf R2"')
        else:
            d = p.rstrip('/')
            out.append(f'r2 sync "s3://$R2_BUCKET/{d}/" "{dest}/{d}/"; echo "{d}: $(find "{dest}/{d}" -type f 2>/dev/null | wc -l) Dateien von R2"')
    return out


def main(src, dst):
    L = open(src, encoding='utf-8', newline='').read().split('\n')
    if 'ARCHIVE_SOURCE' in '\n'.join(L):
        raise SystemExit(f'{src}: already patched')
    clones = [i for i, l in enumerate(L) if DATA_URL in l and l.strip().startswith('git clone') and l.rstrip().endswith(' data')]
    if len(clones) != 1:
        raise SystemExit(f'{src}: expected one data clone, found {len(clones)}')
    i = clones[0]
    ind = ' ' * indent(L[i])
    # main data clone: clone / cd data / sparse-checkout set / checkout
    if not (L[i + 1].strip() == 'cd data' and L[i + 2].strip().startswith('git sparse-checkout set --no-cone ') and L[i + 3].strip() == 'git checkout --quiet'):
        raise SystemExit(f'{src}:{i + 1}: unexpected clone block')
    paths = L[i + 2].strip()[len('git sparse-checkout set --no-cone '):].split()
    block = [ind + 'if [ "$ARCHIVE_SOURCE" = r2 ]; then', ind + '  ' + GUARD]
    block += [ind + '  ' + l for l in fetch_lines(paths, 'data')]
    block += [ind + '  cd data', ind + 'else'] + ['  ' + l for l in L[i:i + 4]] + [ind + 'fi']
    L[i:i + 4] = block
    # glacier archive: second clone of the branch `glacier` (one catalog file)
    j = next((k for k, l in enumerate(L) if DATA_URL in l and '--branch glacier' in l and l.rstrip().endswith(' static-branch')), None)
    if j is not None:
        m = re.match(r'git -C static-branch sparse-checkout set --no-cone "(.+)"$', L[j + 1].strip())
        if not m or L[j + 2].strip() != 'git -C static-branch checkout --quiet':
            raise SystemExit(f'{src}:{j + 1}: unexpected static-branch block')
        p = m.group(1).lstrip('/')
        jnd = ' ' * indent(L[j])
        L[j:j + 3] = ([jnd + 'if [ "$ARCHIVE_SOURCE" = r2 ]; then',
                       jnd + f'  r2 cp "s3://$R2_BUCKET/{p}" "static-branch/{p}" || echo "{p} fehlt auf R2"', jnd + 'else']
                      + ['  ' + l for l in L[j:j + 3]] + [jnd + 'fi'])
    # the step: find its `run: |` and its key indent, add env + helper
    s = i
    while not re.match(r'^\s*- name: ', L[s]):
        s -= 1
    key = indent(L[s]) + 2
    r = next(k for k in range(s, i) if L[k].strip() == 'run: |' and indent(L[k]) == key)
    body_ind = ' ' * indent(L[r + 1])
    L[r + 1:r + 1] = [body_ind + h for h in HELPER]
    envk = next((k for k in range(s, r) if L[k].strip() == 'env:' and indent(L[k]) == key), None)
    if envk is not None:
        L[envk + 1:envk + 1] = [' ' * (key + 2) + e for e in ENV]
    else:
        L[r:r] = [' ' * key + 'env:'] + [' ' * (key + 2) + e for e in ENV]
    open(dst, 'w', encoding='utf-8', newline='').write('\n'.join(L))
    print(f'{src.replace(chr(92), "/").split("/")[-1]}: paths {paths}{" + static catalog" if j is not None else ""}')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
