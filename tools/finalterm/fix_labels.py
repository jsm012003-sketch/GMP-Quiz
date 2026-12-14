"""기말 문항 choiceNotes의 겹친 머리말(「옳은 진술 — 옳은 진술 —」 등)을 하나로 줄인다.

fix_obvious.py가 이미 머리말이 붙은 근거에 다시 머리말을 붙여 생긴 문제(2026.12.14).
「옳지 않은 것」류 문항은 「옳은 진술 / 틀린 진술(정답)」, 그 밖은 「옳다 / 틀리다」만 남긴다.
재실행해도 같다.
"""
import json, re, glob

NEG = re.compile(r"(옳지 않은|틀린|잘못된|적절하지 않은|알맞지 않은|해당하지 않는|아닌 것|관련이 없는|보기 어려운)")
LAB = r"(틀린 진술\(정답\)|옳은 진술|틀리다|옳다)"
PAIR = re.compile(rf"^{LAB} — {LAB} — ")

for f in sorted(glob.glob("questions/finalterm/*.json")):
    d = json.load(open(f, encoding="utf-8"))
    changed = 0
    for q in d["questions"]:
        neg = bool(NEG.search(q.get("question", "")))
        notes = q.get("choiceNotes") or []
        for i, c in enumerate(notes):
            m = PAIR.match(c or "")
            if not m:
                continue
            want = ("틀린 진술(정답)" if i == q["answer"] - 1 else "옳은 진술") if neg else ("옳다" if i == q["answer"] - 1 else "틀리다")
            notes[i] = f"{want} — " + c[m.end():]
            changed += 1
    if changed:
        open(f, "w", encoding="utf-8").write(json.dumps(d, ensure_ascii=False, indent=1) + "\n")
        print(f, changed)
