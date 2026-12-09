"""기말 범위(questions/finalterm/) 문항 작성 도우미.

주차별 스크립트(tools/finalterm/wkNN.py)가 이 모듈로 문항을 만들어 questions/finalterm/wkNN.json을 쓴다.
- mc(): 객관식 4지선다. opts의 첫 보기가 정답이고, 정답 위치는 파일 안에서 고르게 돌린다(앱이 보기 순서를 섞어도 데이터 분포를 고르게).
- sa(): 단답형(계산 단답은 num·tol).
- diff: 1 바로 보이는 문항 · 2 생각해야 하는 문항 · 3 헷갈리는 문항(앱 compose가 50문항에 5개 안팎으로 넣는다).
- kw: 「주차-절」(예: 9-3). 시험지에서 절마다 한 문항 이상, 주차 순서로 배치하는 기준.
"""
import json
import random
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "questions" / "finalterm"


class Bank:
    def __init__(self, week_no, title, lecture, seed):
        self.week_no = week_no
        self.title = title
        self.lecture = lecture
        self.qs = []
        self.rng = random.Random(seed)
        self.pos_bag = []

    def _pos(self):
        if not self.pos_bag:
            self.pos_bag = [0, 1, 2, 3]
            self.rng.shuffle(self.pos_bag)
        return self.pos_bag.pop()

    def _base(self, qid, typ, part, question, exp, src, concepts, kw, diff):
        assert diff in (1, 2, 3), qid
        return {
            "id": qid,
            "type": typ,
            "part": part,
            "lec": self.week_no,
            "kw": kw,
            "diff": diff,
            "question": question,
        }, {
            "explanation": exp,
            "source": src,
            "concepts": concepts,
            "tags": concepts,
        }

    def mc(self, qid, question, opts, exp, src, concepts, kw, diff, part=1, typ="개념", neg=None):
        """opts: [(보기, 근거), ...] — 첫 보기가 정답. neg: 「옳지 않은 것」형(None이면 질문으로 판단)."""
        assert len(opts) == 4, qid
        if neg is None:
            neg = bool(re.search(r"(옳지 않은|틀린|잘못된|적절하지 않은|알맞지 않은|해당하지 않는|아닌 것)", question))
        pos = self._pos()
        notes = []
        for k, (text, note) in enumerate(opts):
            if k == 0:
                pre = "틀린 진술(정답) — " if neg else "옳다 — "
            else:
                pre = "옳은 진술 — " if neg else "틀리다 — "
            notes.append(pre + note)
        choices = [o[0] for o in opts]
        order = list(range(1, 4))
        order.insert(pos, 0)
        head, tail = self._base(qid, typ, part, question, exp, src, concepts, kw, diff)
        head["choices"] = [choices[i] for i in order]
        head["answer"] = pos + 1
        tail = {"explanation": tail["explanation"], "choiceNotes": [notes[i] for i in order], **{k: v for k, v in tail.items() if k != "explanation"}}
        self.qs.append({**head, **tail})

    def sa(self, qid, question, answers, exp, src, concepts, kw, diff, typ="단답", num=None, tol=None, subs=None):
        head, tail = self._base(qid, typ, 3, question, exp, src, concepts, kw, diff)
        head["format"] = "short"
        if subs:
            head["subs"] = subs
        head["answers"] = answers
        if num is not None:
            head["num"] = num
        if tol is not None:
            head["tol"] = tol
        self.qs.append({**head, **tail})

    def check(self):
        """지문에 단답 정답이 그대로 있는지, id 중복이 있는지 확인한다."""
        norm = lambda t: re.sub(r"[\s.,·•()\[\]{}'\"`/\\:;~!?^_\-–—−=+*&%]", "", unicodedata.normalize("NFKC", str(t)).lower())
        seen = set()
        probs = []
        for q in self.qs:
            assert q["id"] not in seen, q["id"]
            seen.add(q["id"])
            if q.get("format") == "short" and q["type"] != "계산":
                text = norm(q["question"] + " ".join(q.get("box", [])))
                for a in q["answers"]:
                    na = norm(a)
                    if len(na) >= 2 and na in text:
                        probs.append(f"{q['id']}: 정답 표기 '{a}'가 지문에 있음")
        return probs

    def write(self):
        probs = self.check()
        for p in probs:
            print("확인:", p)
        data = {
            "week": f"{self.week_no}주차",
            "title": self.title,
            "lecture": self.lecture,
            "questions": self.qs,
        }
        OUT.mkdir(parents=True, exist_ok=True)
        path = OUT / f"wk{self.week_no:02d}.json"
        path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        from collections import Counter
        print(path.name, len(self.qs), "문항", "diff", dict(Counter(q["diff"] for q in self.qs)),
              "part", dict(Counter(q["part"] for q in self.qs)), "계산", sum(q["type"] == "계산" for q in self.qs),
              "정답", dict(Counter(q.get("answer") for q in self.qs if "answer" in q)))


def append(bank):
    """bank.qs를 기존 wkNN.json 뒤에 덧붙인다(기존 문항·순서 유지, id 중복·지문 노출 검사)."""
    for p in bank.check():
        print("확인:", p)
    path = OUT / f"wk{bank.week_no:02d}.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    existing = {q["id"] for q in data["questions"]}
    added = 0
    for q in bank.qs:
        assert q["id"] not in existing, q["id"]
        data["questions"].append(q)
        existing.add(q["id"])
        added += 1
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    from collections import Counter
    print(path.name, "총", len(data["questions"]), "(+%d)" % added,
          "diff", dict(Counter(q["diff"] for q in data["questions"])),
          "계산", sum(q["type"] == "계산" for q in data["questions"]))
