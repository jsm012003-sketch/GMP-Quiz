"""작년 2학기 중간고사 기출 중 기말 범위(9~14주차)에 드는 문항을 questions/finalterm/past.json으로 복사한다.
근거: 「GMP 오픈북 자료집 3판 기말」 부록 5 기출문제 대응표(절 §9~§14에 대응한 문항).
id는 pf-0xx(원 문항은 from에 적는다). 문장·보기·정답은 원본 그대로 둔다."""
import json, copy
MAP = [  # (원 id, 주차, 자료집 절)
 ('past-009', 9, '§9.10'),
 ('past-028', 10, '§10.1'),
 ('past-025', 11, '§11.1'), ('past-012', 11, '§11.10'), ('past-013', 11, '§11.9'), ('past-029', 11, '§11.12'),
 ('past-024', 12, '§12.2'), ('past-027', 12, '§12.2'),
 ('past-001', 13, '§13.10'), ('past-004', 13, '§13.3'), ('past-008', 13, '§13.4'), ('past-010', 13, '§13.4'),
 ('past-011', 13, '§13.7'), ('past-030', 13, '§13.10'), ('past-031', 13, '§13.10'), ('past-032', 13, '§13.11'),
 ('past-033', 13, '§13.11'), ('past-034', 13, '§13.11'),
 ('past-017', 14, '§14.1'), ('past-015', 14, '§14.2'), ('past-038', 14, '§14.2'), ('past-035', 14, '§14.2'),
 ('past-014', 14, '§14.5'), ('past-036', 14, '§14.5'), ('past-018', 14, '§14.5'), ('past-002', 14, '§14.7'),
 ('past-037', 14, '§14.7'), ('past-016', 14, '§14.12'),
]
src = {}
for f in ['questions/midterm/past.json', 'questions/midterm/archive/past.json']:
    for q in json.load(open(f))['questions']:
        src[q['id']] = q
out = []
for n, (pid, lec, sec) in enumerate(MAP, 1):
    q = copy.deepcopy(src[pid])
    q.pop('family', None)
    q['id'] = f'pf-{n:03d}'
    q['from'] = pid
    q['origin'] = '기출'
    q['lec'] = lec
    q['kw'] = f'{lec}-기출'
    q.setdefault('diff', 2)
    q['source'] = f"2학기 중간고사 기출({pid}) · 자료집 3판 기말 {sec}" + (' · ' + q['source'] if q.get('source') else '')
    out.append(q)
doc = {'week': '작년 기출', 'title': '작년 2학기 중간고사 기출 — 기말 범위(9~14주차) 28문항',
       'lecture': '작년 중간고사 기출 원문 중 자료집 3판 부록 5가 9~14주차 절에 대응시킨 문항(원문·정답 그대로, 해설은 midterm/past.json과 같음)',
       'questions': out}
json.dump(doc, open('questions/finalterm/past.json', 'w'), ensure_ascii=False, indent=1)
print(len(out))
