"""Insert a token rewrite for the (soon private) buscosun-web repo into every workflow step that clones it.

Per step that runs `git clone|ls-remote https://github.com/jppetry/buscosun-web.git` (non-comment line):
  - step env gets  WEB_READ_TOKEN: ${{ secrets.WEB_READ_TOKEN }}
  - first line of the step's `run: |` block becomes a git insteadOf rewrite, only when the token is set
    (without the secret the step behaves exactly as before, so the order secret/workflow/visibility is free).
URL lines stay untouched. Usage: patch_web_auth.py <in.yml> <out.yml>  -> prints a summary line.
"""
import re
import sys

URL = 'https://github.com/jppetry/buscosun-web.git'
ENV_LINE = 'WEB_READ_TOKEN: ${{ secrets.WEB_READ_TOKEN }}'
REWRITE = ('if [ -n "${WEB_READ_TOKEN:-}" ]; then git config --global '
           'url."https://x-access-token:${WEB_READ_TOKEN}@github.com/jppetry/buscosun-web".insteadOf '
           '"https://github.com/jppetry/buscosun-web"; fi  # buscosun-web is private')

STEP_RE = re.compile(r'^(\s*)- (name|uses|run|id|if|env|with|shell|timeout-minutes|continue-on-error|working-directory)\b')


def indent(s):
    return len(s) - len(s.lstrip(' '))


def main(src, dst):
    lines = open(src, encoding='utf-8', newline='').read().split('\n')
    if 'WEB_READ_TOKEN' in '\n'.join(lines):
        raise SystemExit(f'{src}: already patched')
    targets = [i for i, l in enumerate(lines) if URL in l and not l.lstrip().startswith('#')]
    steps = []
    for i in targets:
        j = i
        while j >= 0 and not STEP_RE.match(lines[j]):
            j -= 1
        if j < 0:
            raise SystemExit(f'{src}:{i + 1}: no enclosing step')
        if j not in steps:
            steps.append(j)
    # work bottom-up so earlier indices stay valid
    for s in sorted(steps, reverse=True):
        dash = indent(lines[s])
        key = dash + 2
        end = s + 1
        while end < len(lines) and (not lines[end].strip() or indent(lines[end]) > dash or
                                    (indent(lines[end]) == key and not lines[end].lstrip().startswith('-'))):
            end += 1
        body = range(s, end)
        run = [k for k in body if re.match(r'^\s*(- )?run: \|\s*$', lines[k]) and
               (indent(lines[k]) == key or (k == s and lines[k].lstrip().startswith('- run:')))]
        if len(run) != 1:
            raise SystemExit(f'{src}:{s + 1}: expected one `run: |` block, found {len(run)}')
        r = run[0]
        first = r + 1
        while not lines[first].strip():
            first += 1
        lines.insert(r + 1, ' ' * indent(lines[first]) + REWRITE)
        env = [k for k in body if indent(lines[k]) == key and lines[k].strip() == 'env:']
        if env:
            e = env[0]
            sub = e + 1
            lines.insert(e + 1, ' ' * (indent(lines[sub]) if indent(lines[sub]) > key else key + 2) + ENV_LINE)
        else:
            lines.insert(r, ' ' * key + 'env:')
            lines.insert(r + 1, ' ' * (key + 2) + ENV_LINE)
    open(dst, 'w', encoding='utf-8', newline='').write('\n'.join(lines))
    print(f'{src.split("/")[-1]}: {len(targets)} URL lines in {len(steps)} step(s)')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
