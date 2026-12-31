#!/usr/bin/env python3
"""Cut the app's own fonts down to what the installer says. Run once per app; the result is committed.
usage: make-fonts.py <title.woff2> <weight> <text.woff2> <weight> <strong weight> <out folder>"""
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

def cut(src, weight, family, out):
    f = TTFont(src)
    if 'fvar' in f:
        axes = {a.axisTag: a.defaultValue for a in f['fvar'].axes}
        axes['wght'] = weight
        f = instancer.instantiateVariableFont(f, axes)
    o = subset.Options(); o.flavor = None; o.layout_features = ['kern']; o.hinting = False; o.name_IDs = [1, 2, 3, 4, 6, 13, 14]
    s = subset.Subsetter(o)
    s.populate(unicodes=list(range(0x20, 0x7f)) + list(range(0xa0, 0x180)) + [0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2026, 0x20ac])
    s.subset(f)
    for r in list(f['name'].names):
        if r.nameID in (1, 3, 4): r.string = family
        elif r.nameID == 6: r.string = family.replace(' ', '')
        elif r.nameID == 2: r.string = 'Regular'
    f['OS/2'].usWeightClass = 400
    f['OS/2'].fsSelection = (f['OS/2'].fsSelection & ~0x21) | 0x40
    f['head'].macStyle = 0
    f.flavor = None        # Windows reads plain TrueType only; other systems forgive this, so look at it on Windows
    f.save(out)

t, tw, b, bw, sw, d = sys.argv[1:7]
cut(t, float(tw), 'Setup Title', d + '/title.ttf')
cut(b, float(bw), 'Setup Text', d + '/text.ttf')
cut(b, float(sw), 'Setup Strong', d + '/strong.ttf')
