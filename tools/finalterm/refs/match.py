import re, json, math, collections, glob
subs = json.load(open('/tmp/work/subs.json'))
for s in subs:
    w = s['notes'][0][0]
    if int(s['sec'].split('.')[0]) != w: s['sec'] = f'{w}.0'; s['sectitle'] = f'{w}장 도입'
    s['w'] = w
def toks(t):
    t = t.lower()
    out = re.findall(r'[a-z][a-z0-9/+\-]{1,}', t)
    for run in re.findall(r'[가-힣]+', t):
        out += [run[i:i+2] for i in range(len(run)-1)]
    out += re.findall(r'\d+(?:\.\d+)?', t)
    return out
docs = [collections.Counter(toks((s['sub']+' ')*3 + s['sectitle'] + ' ' + s['body'])) for s in subs]
N = len(docs); df = collections.Counter()
for d in docs: df.update(d.keys())
idf = {k: math.log((N+1)/(v+0.5)) for k, v in df.items()}
def vec(c):
    v = {k: (1+math.log(n))*idf.get(k, math.log(N+1)) for k, n in c.items()}
    norm = math.sqrt(sum(x*x for x in v.values())) or 1
    return {k: x/norm for k, x in v.items()}
dv = [vec(d) for d in docs]
def best(q, w, k=3):
    text = ' '.join([q.get('question',''), (lambda b: ' '.join(b) if isinstance(b, list) else (b or ''))(q.get('box')), ' '.join(q.get('choices') or []), q.get('explanation','') or '',
                     ' '.join(s.get('label','') for s in q.get('subs') or [])])
    qv = vec(collections.Counter(toks(text)))
    sc = [(sum(qv.get(t, 0)*x for t, x in dv[i].items()) * (1 if subs[i]['w'] == w else 0.8), i) for i in range(N)]
    sc.sort(reverse=True)
    return sc[:k]
if __name__ == '__main__':
    import random, sys
    random.seed(int(sys.argv[1]) if len(sys.argv)>1 else 0)
    for f in sorted(glob.glob('/home/user/GMP-Quiz/questions/finalterm/*.json')):
        qs = json.load(open(f))['questions']
        for q in random.sample(qs, 3):
            w = q.get('lec') or int(re.search(r'wk(\d+)', f).group(1))
            b = best(q, w)
            print(q['id'], q['question'][:45], '|', q.get('source','')[:40])
            for s, i in b[:2]: print(f'   {s:.2f} §{subs[i]["sec"]} p.{subs[i]["page"]} {subs[i]["sub"][:30]} {subs[i]["notes"]}')

def cited(q):
    s = q.get('source','')
    out = set()
    for m in re.finditer(r'(?:단권화노트|복습자료)\s*\.?\s*([\d.,~ ]+)', s):
        for a in re.findall(r'\d+\.\d+|\d+', m.group(1)):
            out.add(a)
    return out
def agree():
    for f in sorted(glob.glob('/home/user/GMP-Quiz/questions/finalterm/wk*.json')):
        qs = json.load(open(f))['questions']; w = int(re.search(r'wk(\d+)', f).group(1))
        n=a=0
        for q in qs:
            c = cited(q)
            if not c: continue
            n += 1; s, i = best(q, w, 1)[0]
            ns = {x[1] for x in subs[i]['notes']} | {x[1].split('.')[0] for x in subs[i]['notes']}
            a += bool(c & ns)
        print(w, a, n)

BOOST_WEEKS = {10, 11, 12, 14}
def pick(q, w):
    cand = best(q, w, 8)
    c = cited(q) if w in BOOST_WEEKS else set()
    res = []
    for s, i in cand:
        ns = {x[1] for x in subs[i]['notes']} | {x[1].split('.')[0] for x in subs[i]['notes']}
        res.append((s + (0.15 if c & ns else 0), s, i))
    res.sort(reverse=True)
    return res
def run():
    out = {}
    for f in sorted(glob.glob('/home/user/GMP-Quiz/questions/finalterm/*.json')):
        for q in json.load(open(f))['questions']:
            w = q.get('lec') or int(re.search(r'wk(\d+)', f).group(1))
            r = pick(q, w)
            out[q['id']] = [(round(a,3), round(b,3), i) for a, b, i in r[:3]]
    json.dump(out, open('/tmp/work/picks.json','w'))
    return out
