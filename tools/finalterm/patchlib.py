"""기말 문항 제자리 수정 도우미 — id는 그대로 두고 보기·근거·해설을 바꾼다.

set_q(qid, question=None, opts=None, exp=None)
  opts: [(보기, 근거), ...] — 첫 보기가 정답. 정답 자리는 지금 정답 번호를 유지한다(분포 보존).
  근거 앞머리(옳다/틀리다 · 옳은 진술/틀린 진술(정답))는 질문이 「옳지 않은 것」형인지 보고 붙인다.
"""
import json
import re
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "questions" / "finalterm"
NEG = re.compile(r"(옳지 않은|틀린|잘못된|적절하지 않은|알맞지 않은|해당하지 않는|아닌 것|관련이 없는|보기 어려운)")
LABEL = re.compile(r"^(?:(?:틀린 진술\(정답\)|옳은 진술|틀리다|옳다) — )+")
_files = {}
_index = {}


def _load():
    if _files:
        return
    for p in sorted(OUT.glob("wk*.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        _files[p] = d
        for q in d["questions"]:
            _index[q["id"]] = q


def set_q(qid, question=None, opts=None, exp=None, order=None):
    _load()
    q = _index[qid]
    if question:
        q["question"] = question
    if exp:
        q["explanation"] = exp
    if opts:
        assert len(opts) == 4, qid
        neg = bool(NEG.search(q["question"]))
        if order is None:
            pos = q["answer"] - 1
            order = [1, 2, 3]
            order.insert(pos, 0)
        texts, notes = [], []
        for k in order:
            t, n = opts[k]
            n = LABEL.sub("", n)  # 이미 붙은 머리말은 떼고 다시 붙인다(겹침 방지)
            if k == 0:
                pre = "틀린 진술(정답) — " if neg else "옳다 — "
            else:
                pre = "옳은 진술 — " if neg else "틀리다 — "
            texts.append(t)
            notes.append(pre + n)
        q["choices"] = texts
        q["choiceNotes"] = notes
        q["answer"] = order.index(0) + 1


def save():
    for p, d in _files.items():
        p.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
