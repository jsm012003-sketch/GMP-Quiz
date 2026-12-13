"""지문의 공식 힌트 제거 + 튀는 오답 교체 (2026.12.13 사용자 요청).

- "인자 5개를 2수준 1/2 부분요인설계(2^(5−1))로 …"처럼 지문에 계산식을 적은 문항에서
  공식을 뺀다(CLAUDE.md: 계산 문항 지문에는 조건만, 공식은 해설에).
- wk10-054의 「확인 – CE-SDS」는 보기만 보고도 틀린 짝이라 티가 나서,
  확인시험 방법(Peptide mapping)을 순도 항목에 붙인 바꿔치기로 바꾼다.
- wk13-059는 wk13-048과 숫자·답이 같아 숫자를 바꾸고 family로 묶는다.
"""
import json
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "questions" / "finalterm"

STEM = {
    "wk14-024": "인자 5개를 2수준 1/2 부분요인설계로 조사할 때 꼭짓점 실험 수는?",
    "wk14-041": "세포가 하루에 2배로 늘어날 때 비성장속도(μ, 하루당 growth rate)는? (ln 2 = 0.69)",
    "wk14-071": "2수준 완전요인설계로 인자 4개를 조사하고 중심점을 3번 반복할 때 총 실험 횟수는?",
    "wk13-048": "퍼퓨전 속도 P = 1 VVD(하루에 리액터 부피의 1배 교체), 세포 농도 VCD = 50 × 10⁶ cells/mL일 때 CSPR은 몇 pL/cell/day인가?",
    "wk12-046": "원료 30통이 입고되었다. EU/PIC/S Annex 8에서 쓰는 관행으로 검체를 채취할 용기 수는?",
    "wk12-053": "원료 10통이 입고되었다. EU/PIC/S Annex 8에서 쓰는 관행으로 검체를 채취할 용기 수는 몇 통인가?",
    "wk13-038": "전후 공정에 10일이 걸리는 공장에서 배양 기간을 40일에서 30일로 줄였다. 1년(365일) 가동 시 연간 배치 수는 약 몇 회에서 몇 회로 느는가? (소수 첫째 자리)",
}


def main():
    for w in ["10", "12", "13", "14"]:
        path = OUT / f"wk{w}.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        n = 0
        for q in data["questions"]:
            i = q["id"]
            if i in STEM:
                q["question"] = STEM[i]
                n += 1
            if i == "wk13-048":
                q["explanation"] = ("**CSPR = P ÷ VCD = 1 mL/mL/day ÷ (50 × 10⁶ cells/mL) = 2 × 10⁻⁸ mL/cell/day = 20 pL/cell/day.** "
                                    "(1 mL = 10⁹ pL.) CSPRmin은 약 10~20이고, 낮을수록 배지 사용량이 줄지만 영양 한계에 가까워진다. "
                                    "흔한 실수: mL → pL 환산(× 10⁹)을 빠뜨리거나 P와 VCD를 거꾸로 나눈다.")
            if i == "wk13-059":
                q["question"] = "퍼퓨전에서 하루 교체량 P = 2 VVD(리액터 부피의 2배/일), 생존세포밀도 VCD = 80 × 10⁶ cells/mL일 때 CSPR(pL/cell/day)은 얼마인가?"
                q["answers"] = ["25", "25 pL/cell/day", "25pL"]
                q["num"] = 25
                q["family"] = "wk13-048"
                q["explanation"] = ("**CSPR = P ÷ VCD = 2 mL/mL/day ÷ (80 × 10⁶ cells/mL) = 2.5 × 10⁻⁸ mL/cell/day = 25 pL/cell/day.** "
                                    "(1 mL = 10⁹ pL.) 흔한 실수: VVD를 1로 두고 계산(12.5), 또는 pL 환산을 빠뜨림.")
                n += 1
            if i == "wk12-053":
                q["family"] = "wk12-046"
            if i == "wk13-038":
                q["subs"] = [
                    {"label": "배양 40일일 때 연간 배치 수 (회)", "num": 7.3, "tol": 0.02, "answers": ["7.3", "7.3회", "약 7.3회"]},
                    {"label": "배양 30일일 때 연간 배치 수 (회)", "num": 9.1, "tol": 0.02, "answers": ["9.1", "9.1회", "약 9.1회"]},
                ]
                q["answers"] = ["1) 7.3회  2) 9.1회", "7.3회 → 9.1회"]
            if i == "wk10-054":
                k = q["answer"] - 1
                q["choices"][k] = "순도 – Peptide mapping"
                q["choiceNotes"][k] = ("틀린 진술(정답) — Peptide mapping은 확인(identity) 시험법이다. "
                                       "순도(Purity)는 SE-HPLC·IE-HPLC·CE-SDS로 본다.")
                q["explanation"] = ("**Peptide mapping은 확인시험, 순도는 SE-HPLC·IE-HPLC·CE-SDS.** "
                                    "CoA 항목: 성상(육안)·pH·삼투압·Sterility(무균시험)·Endotoxin(LAL)·불용성 이물(육안)·"
                                    "불용성 미립자(HIAC)·Purity·Content(UV)·Extractable volume(weighing).")
                n += 1
        path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(path.name, "수정", n)


if __name__ == "__main__":
    main()
