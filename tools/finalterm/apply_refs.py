"""기말 문항에 「찾아볼 곳」(오픈북 자료집 소제목·쪽 + 교과서판 단권화노트 절·쪽)을 단다.

사용자 요청(2026.12.14): "내가 보는 해설에는 주차별 단권화노트랑 오픈북 자료집 주석 딱 달아서 어디 보고 오답할 수 있게".
근거: Drive 「GMP_오픈북_자료집_기말_Final판_v4_통합색인」(157쪽) — 소제목마다 붙은 초록 노트 꼬리표(W11 §6.2 p.64 = 교과서판 노트 쪽).
refs/ 아래 스크립트(subs.py → match.py → final.py, overrides.json은 손으로 고친 짝)가 PDF 글자로 refs_v4.json을 만들고,
이 스크립트가 그것을 문항의 "ref": {"book": [...], "note": [...]}로 옮긴다. 재실행해도 같다.
"""
import json, glob, re

refs = json.load(open("tools/finalterm/refs/refs_v4.json", encoding="utf-8"))
n = 0
for f in sorted(glob.glob("questions/finalterm/*.json")):
    d = json.load(open(f, encoding="utf-8"))
    for q in d["questions"]:
        r = refs.get(q["id"])
        if not r:
            continue
        book = [re.sub(r"^자료집 ", "", b) for b in r["book"].split(" · 자료집 ")]
        note = r["note"].split(" · ")
        q["ref"] = {"book": book, "note": note}
        n += 1
    open(f, "w", encoding="utf-8").write(json.dumps(d, ensure_ascii=False, indent=1) + "\n")
print(n)
