#!/usr/bin/env python3
"""Apply tacgen unit edits: tacapply.py <repo_dir> <edits.json> [modpath-map as mod=dir ...]
Edits a CUnit's TacticalAIThink (value or removal) and TacticalAI in the file that defines it in that mod.
A unit defined in several files of one mod is edited in the last one that sets the field, else the first."""
import sys, re, glob, json

repo, edits = sys.argv[1], json.load(open(sys.argv[2]))
mods = dict(a.split('=', 1) for a in sys.argv[3:])


def files(mod):
    d = mods.get(mod, repo + '/mods/' + mod + '.SC2Mod')
    out = []
    for b in ('Base.SC2Data', 'base.sc2data'):
        out += sorted(glob.glob(d + '/' + b + '/GameData/**/*.xml', recursive=True))
        out += sorted(glob.glob(d + '/' + b + '/GameData*.xml'))
    return [f for f in dict.fromkeys(out)]


def blocks(mod, unit):
    res = []
    for f in files(mod):
        s = open(f, encoding='utf-8', errors='surrogateescape', newline='').read()
        for m in re.finditer(r'<CUnit\s+id="%s"(?:\s[^>]*)?(?:/>|>.*?</CUnit>)' % re.escape(unit), s, re.S):
            res.append((f, m.start(), m.end(), m.group(0)))
    return res


def set_field(b, tag, val):
    """val None -> remove; else set/insert."""
    pat = re.compile(r'\n?[ \t]*<%s\s+value="[^"]*"\s*/>' % tag)
    if b.endswith('/>') and not b.rstrip().endswith('</CUnit>'):
        if val is None:
            return b
        head = b[:-2].rstrip()
        return head + '>\n        <%s value="%s"/>\n    </CUnit>' % (tag, val)
    if val is None:
        return pat.sub('', b)
    if pat.search(b):
        return pat.sub(lambda m: m.group(0)[:m.group(0).index('<')] + '<%s value="%s"/>' % (tag, val), b, count=1)
    m = re.search(r'\n([ \t]+)<', b)
    ind = m.group(1) if m else '        '
    i = b.index('>') + 1
    return b[:i] + '\n' + ind + '<%s value="%s"/>' % (tag, val) + b[i:]


log = []
for mod, unit, kind, val in edits:
    if kind == 'note':
        continue
    tag = 'TacticalAIThink' if kind == 'think' else 'TacticalAI'
    bl = blocks(mod, unit)
    if not bl:
        log.append(('MISSING', mod, unit, kind, val))
        continue
    pick = None
    for f, a, e, b in bl:
        if re.search(r'<%s\s+value=' % tag, b):
            pick = (f, a, e, b)
    pick = pick or bl[0]
    f, a, e, b = pick
    nv = None if (kind == 'think' and val == '') else val
    nl = '\r\n' if '\r\n' in b else '\n'
    nb = set_field(b.replace('\r\n', '\n'), tag, nv).replace('\n', nl)
    if kind == 'think' and val == '':
        # removing: also from every other block of this unit in the mod
        pass
    if nb != b:
        s = open(f, encoding='utf-8', errors='surrogateescape', newline='').read()
        assert s[a:e] == b
        s = s[:a] + nb + s[e:]
        open(f, 'w', encoding='utf-8', errors='surrogateescape', newline='').write(s)
        log.append(('OK', mod, unit, tag, val, f.split('GameData/')[-1]))
    else:
        log.append(('SAME', mod, unit, tag, val))
for x in log:
    print(*x)
