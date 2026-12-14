import re, json
pages = open('/tmp/src/v4/v4.txt').read().split('\f')
TAG = re.compile(r'W(\d\d) §(\d+\.\d+) p\.(\d+)')
HEAD = re.compile(r'^(9|1[0-4])\.(\d{1,2})\s+(★*\s*)(\S.*)$')
subs = []; cur_sec = None; open_sub = False
for pi, pg in enumerate(pages, 1):
    if pi < 7 or pi > 107: continue
    for line in pg.split('\n'):
        st = line.strip()
        m = HEAD.match(line)  # body headings start at col 0
        if m and not TAG.search(line):
            cur_sec = (f"{m.group(1)}.{m.group(2)}", m.group(4).strip()); open_sub = False; continue
        tags = TAG.findall(line)
        if tags and not st.startswith('[단권화 노트]') and cur_sec:
            title = TAG.split(line)[0].strip()
            subs.append(dict(sec=cur_sec[0], sectitle=cur_sec[1], page=pi, sub=title,
                             notes=sorted({(int(w), s) for w, s, p in tags}, key=lambda x: [int(v) for v in x[1].split('.')]),
                             npages=[int(p) for w, s, p in tags], body=''))
            open_sub = True
            continue
        if subs and open_sub and st and 'GMP 바이오공정 오픈북 자료집' not in st:
            subs[-1]['body'] += ' ' + st
for s in subs: s['notes'] = [list(n) for n in s['notes']]
json.dump(subs, open('/tmp/work/subs.json','w'), ensure_ascii=False)
print(len(subs))
import collections; print(collections.Counter(s['sec'].split('.')[0] for s in subs))
for s in subs[:3]: print(s['sec'], s['page'], s['sub'], s['notes'], s['npages'], len(s['body']))
bad=[s for s in subs if int(s['sec'].split('.')[0])!=s['notes'][0][0]]
print('mismatch', len(bad), [(b['sec'],b['sub'][:20],b['notes']) for b in bad[:6]])
