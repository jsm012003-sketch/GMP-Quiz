"""지문에 답이 드러난 기말 문항 정리 (사용자 요청, 2026.12.15 — "문제에 답이 있다").

재실행해도 같은 결과. 찾은 기준: 단답형 정답 표기가 지문에 그대로 있음, 지문의 영어 풀네임
머리글자가 정답 약어, 정답 보기만 지문 표현을 그대로 되풀이함, 다른 문항 지문에 이 문항 정답이 보임.
- wk14-012: 지문에 「Multivariate Statistical Process Control」 풀네임 → 뺌(풀네임은 정답 표기로 인정)
- wk14-002: QbD 순서 빈칸 문항 지문 끝의 「→ MSPC」가 wk14-012 답을 알려 줌 → 순서를 Control Strategy까지만
- wk11-011: 지문의 「무영향 … 평가」가 정답 「영향 평가」를 그대로 품음 → 표현 바꿈
- wk14-032: 지문 「스코어 플롯에 그려진」을 정답 보기만 되풀이(로딩 플롯 오답이 바로 지워짐) → 지문에서 뺌
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import patchlib as P

P._load()
Q = P._index

P.set_q("wk14-012", question="변수를 하나씩 따로 보는 관리도로는 놓치는, 여러 변수 사이 상관 패턴에서 벗어난 이상을 미리 잡는 QbD 마지막 단계의 약어를 쓰시오.")
a = Q["wk14-012"]["answers"]
for extra in ["Multivariate Statistical Process Control", "다변량 통계적 공정 관리"]:
    if extra not in a:
        a.append(extra)

P.set_q("wk14-002", question="QbD 단계 「( ) → CQA → Risk Assessment → Design Space → Control Strategy」에서 빈칸에 들어갈 첫 단계를 약어로 쓰시오.")

P.set_q("wk11-011", question="CQV 첫 단계에서 시스템마다 제품 품질에 직결되는지를 따져, Q&V까지 할 시스템과 Commissioning만 할 시스템을 가르는 활동을 쓰시오.")

P.set_q("wk14-032", question="PCA에서 Hotelling T² 타원에 대한 설명으로 옳은 것은?")

P.save()
