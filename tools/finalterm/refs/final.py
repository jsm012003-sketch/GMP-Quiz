import sys, re, json, glob, collections
sys.path.insert(0, '/tmp/work')
import match
subs = match.subs
pages = open('/tmp/src/v4/v4.txt').read().split('\f')
# 부록 3: 기출 문제 → 자료집 절
app = '\n'.join(pages[114:123])
blocks = re.split(r'\n(?=[^\n]*— (?:앞|뒷)부분)', app)
appx = []
for b in blocks:
    m = re.search(r'문제\s+(.+)', b); r = re.search(r'\[출제\][^\n]*', b)
    if m and r:
        secs = re.findall(r'§(\d+\.\d+)', r.group(0))
        appx.append((m.group(1), secs))
def sim(a, b):
    A = set(match.toks(a)); B = set(match.toks(b)); return len(A & B) / (len(A | B) or 1)
OVR = json.load(open('/tmp/work/overrides.json')) if __import__('os').path.exists('/tmp/work/overrides.json') else {}
def choose(q, w):
    if q['id'] in OVR:
        return [subs[i] for i in OVR[q['id']]], 1.0
    allowed = None
    if q['id'].startswith('pf-'):
        bs = max(appx, key=lambda x: sim(x[0], q['question']))
        if sim(bs[0], q['question']) > 0.3: allowed = set(bs[1])
    r = match.pick(q, w)
    if allowed:
        cand = [x for x in match.best(q, w, 400) if subs[x[1]]['sec'] in allowed]
        # 같은 점수 체계로 다시 계산 — 교차 주차 감점은 빼고
        r2 = []
        for sec in allowed:
            c = [x for x in cand if subs[x[1]]['sec'] == sec]
            if c: r2.append(max(c))
        r2.sort(reverse=True)
        return [subs[i] for s, i in r2], (r2[0][0] if r2 else 0)
    prim = next((x for x in r if subs[x[2]]['w'] == w), r[0])
    out = [subs[prim[2]]]
    for a, b, i in r:
        if subs[i]['sec'] != out[0]['sec'] and a >= 0.8 * prim[0]:
            out.append(subs[i]); break
    return out, prim[0]
def fmt(ss):
    parts = []
    for s in ss:
        parts.append(f"자료집 §{s['sec'] if not s['sec'].endswith('.0') else s['sec'][:-2]+'장 도입'} p.{s['page']} 「{s['sub']}」")
    seen = []; notes = []
    for s in ss:
        w, ns = s['notes'][0]; p = s['npages'][0]
        key = (w, ns)
        if key in seen: continue
        seen.append(key); notes.append(f"WK{w:02d} 노트 §{ns} p.{p}")
    return ' · '.join(parts), ' · '.join(notes)
if __name__ == '__main__':
    res = {}
    for f in sorted(glob.glob('/home/user/GMP-Quiz/questions/finalterm/*.json')):
        for q in json.load(open(f))['questions']:
            w = q.get('lec') or int(re.search(r'wk(\d+)', f).group(1))
            ss, sc = choose(q, w)
            res[q['id']] = dict(score=round(sc, 3), book=fmt(ss)[0], note=fmt(ss)[1], q=q['question'][:60])
    json.dump(res, open('/tmp/work/refs.json', 'w'), ensure_ascii=False, indent=1)
    print(len(res), len(appx))
