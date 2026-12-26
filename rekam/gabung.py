"""Gabungkan rekaman per surat: <out>/a-NNN.mp3 (arti), t-NNN.mp3 (tafsir), cerita.json (batas byte tiap ayat), log.jsonl.
usage: gabung.py <clips dir> <out dir>"""
import glob, json, os, sys

D, O = sys.argv[1:3]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.makedirs(O, exist_ok=True)
C, total, missing = {'a': {}, 't': {}}, 0, []
for k, d in (('a', 'data'), ('t', 'tafsir')):
    for n in range(2, 67):
        b, c = b'', [0]
        for a in range(1, len(json.load(open(f'{ROOT}/{d}/{n:03d}.json', encoding='utf-8'))) + 1):
            p = f'{D}/{k}{n:03d}{a:03d}.mp3'
            if not os.path.exists(p): missing.append(p); continue
            x = open(p, 'rb').read()
            assert x[0] == 255 and x[1] >> 5 == 7 and len(x) % 72 == 0, p
            b += x; c.append(len(b))
        open(f'{O}/{k}-{n:03d}.mp3', 'wb').write(b); C[k][n] = c; total += len(b)
assert not missing, (len(missing), missing[:20])
json.dump(C, open(f'{O}/cerita.json', 'w'), separators=(',', ':'))
L = sorted(l for f in glob.glob(f'{D}/log-*.jsonl') for l in open(f, encoding='utf-8'))
open(f'{O}/log.jsonl', 'w', encoding='utf-8').writelines(L)
print(len(L), 'rekaman,', round(total / 1e6, 1), 'MB')
