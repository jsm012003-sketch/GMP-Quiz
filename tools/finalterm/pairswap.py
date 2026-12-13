"""짝 개념 '경계 바꿔치기' 유형 생성 — 기말 wk09~14.

헷갈리기 쉬운 짝 개념 둘 중, 한쪽의 설명을 다른 쪽 이름에 붙여 넣은 보기를
오답(또는 '옳지 않은 것' 문항에서는 정답)으로 쓴다. 작년 중간고사 기출(21번 약어-설명 짝,
34번 잘못 연결)에서 자주 나온 꼴이다.

근거: GMP 오픈북 자료집 기말 Final판 v4(통합색인) + WK09~14 교과서판. 시험 답은 교안 값을 우선한다.
각 문항에 "swap": true 를 달아 유형을 표시한다(앱은 기존 개념·연결 객관식과 똑같이 다룬다).
기존 문항과 같은 짝·같은 정답이 되는 것은 "family"로 묶어 한 시험지에 겹치지 않게 한다.
"""
from qlib import Bank, append

V = "GMP 오픈북 자료집 기말 Final판 v4"
BANKS = {}


def bank(w):
    if w not in BANKS:
        BANKS[w] = Bank(w, "", "", seed=1260 + w)
    return BANKS[w]


def swap(w, qid, question, opts, exp, src, concepts, kw, diff, part=2, typ="연결", family=None):
    b = bank(w)
    b.mc(qid, question, opts, exp, src, concepts, kw, diff, part=part, typ=typ)
    q = b.qs[-1]
    q["swap"] = True
    if family:
        q["family"] = family


# ===================================================================== 9주차 — Annex 1 생균 기준 숫자 바꿔치기
swap(9, "wk09-072",
     "무균의약품 청정 등급별 생균 허용 기준(Annex 1, cfu/m³)의 연결로 옳은 것은?",
     [("Grade A 1 미만 · Grade B 10 · Grade C 100 · Grade D 200",
       "교안 값 그대로이다. A < 1, B 10, C 100, D 200 cfu/m³."),
      ("Grade A 1 미만 · Grade B 5 · Grade C 50 · Grade D 100",
       "B·C·D 숫자를 절반으로 낮춘 값이다. 실제는 10·100·200이다."),
      ("Grade A 10 · Grade B 100 · Grade C 200 · Grade D 500",
       "한 등급씩 밀려 A에 B의 값을 붙였다. A는 1 미만이다."),
      ("Grade A 1 미만 · Grade B 10 · Grade C 200 · Grade D 100",
       "C와 D를 뒤바꿨다. C 100, D 200이 맞다.")],
     "**생균 허용 기준(Annex 1): A < 1, B 10, C 100, D 200 cfu/m³.** 등급이 낮아질수록 한 자릿수씩 커지고, A만 사실상 검출되지 않아야 한다.",
     f"{V} §9 · WK09 교과서판", ["Annex 1", "청정 등급", "생균 기준"], "9-3", 3)

# ===================================================================== 11주차
# Annex 11 ↔ Annex 15 (국내 별표 9 ↔ 별표 13)
swap(11, "wk11-062",
     "EU GMP 부속서(Annex)와 대상의 연결로 옳지 않은 것은?",
     [("Annex 11은 적격성평가·밸리데이션을, Annex 15는 컴퓨터화 시스템을 다룬다",
       "둘을 맞바꾼 진술이다. Annex 11 = 컴퓨터화 시스템, Annex 15 = 적격성평가·밸리데이션이다."),
      ("Annex 15는 적격성평가와 밸리데이션을 다루며 국내 별표 13에 대응한다",
       "맞다. Annex 15 = 적격성평가·밸리데이션, 국내 별표 13."),
      ("Annex 11은 컴퓨터화 시스템을 다루며 국내 별표 9에 대응한다",
       "맞다. Annex 11 = 컴퓨터화 시스템, 국내 별표 9."),
      ("개정 Annex 15는 컴퓨터화 시스템 부분을 Annex 11과 연결하도록 했다",
       "맞다. 개정 Annex 15가 Annex 11·ICH Q8~Q11을 함께 연결했다.")],
     "**Annex 11 = 컴퓨터화 시스템(국내 별표 9), Annex 15 = 적격성평가·밸리데이션(국내 별표 13).** 둘의 대상을 맞바꾸면 안 된다.",
     f"{V} §11 · WK11 교과서판", ["Annex 11", "Annex 15", "별표 13"], "11-1", 2)

# ICH Q9(QRM) ↔ Q10(PQS)
swap(11, "wk11-063",
     "ICH 품질 가이드라인과 주제의 연결로 옳은 것은?",
     [("Q9는 품질위험관리(QRM), Q10은 의약품 품질시스템(PQS)이다",
       "맞다. Q9 = QRM, Q10 = PQS."),
      ("Q9는 의약품 품질시스템(PQS), Q10은 품질위험관리(QRM)이다",
       "둘을 맞바꿨다. Q9 = QRM, Q10 = PQS이다."),
      ("Q9는 제제 개발(Pharmaceutical Development), Q10은 원료의약품 개발이다",
       "그것은 Q8과 Q11이다. Q9 = QRM, Q10 = PQS이다."),
      ("Q9와 Q10은 모두 규격(Specifications)을 정하는 가이드라인이다",
       "규격은 Q6A·Q6B이다. Q9 = QRM, Q10 = PQS이다.")],
     "**ICH Q8 제제 개발 · Q9 품질위험관리(QRM) · Q10 의약품 품질시스템(PQS) · Q11 원료의약품.** QbD 축은 Q8·Q9·Q10이다.",
     f"{V} §11 · WK11 교과서판", ["ICH Q9", "ICH Q10", "QRM", "PQS"], "11-6", 2)

# Concurrent ↔ Ongoing(Continued, CPV)
swap(11, "wk11-064",
     "공정 밸리데이션 용어와 뜻의 연결로 옳은 것은?",
     [("Concurrent는 부득이 제조·판매하며 검증하는 것, Ongoing(Continued)은 상업 생산 중 지속 검증(CPV)이다",
       "맞다. Concurrent = 동시적(판매하며), Ongoing/Continued = 지속적(CPV)."),
      ("Concurrent는 상업 생산 중 지속 검증(CPV), Ongoing은 부득이 판매하며 하는 검증이다",
       "둘을 맞바꿨다. 판매하며 하는 것이 Concurrent이다."),
      ("Concurrent는 생산 전 연속 3배치를 모두 적합 확인하는 예측적 방식이다",
       "그것은 Prospective(예측적)이다. Concurrent는 판매하며 하는 방식이다."),
      ("Ongoing은 허가 전 단 1배치로 끝내는 회고적 방식이다",
       "Ongoing은 상업 생산 내내 이어지는 지속 검증(CPV)이다.")],
     "**Concurrent(동시적) = 부득이해 제조·판매하며 검증, Ongoing/Continued(지속적) = 상업 생산 중 계속 감시(CPV).** 교안은 Ongoing으로 적었으나 규정 용어는 Concurrent이다.",
     f"{V} §11 · WK11 교과서판", ["Concurrent validation", "Ongoing", "CPV"], "11-6", 2, family="wk11-025")

# ===================================================================== 12주차
# OOS ↔ OOT
swap(12, "wk12-057",
     "시험 결과 판정 용어 OOS와 OOT의 연결로 옳은 것은?",
     [("OOS는 결과가 규격을 벗어난 것, OOT는 규격 안이지만 경향을 벗어난 것이다",
       "맞다. OOS = 규격 이탈, OOT = 경향 이탈."),
      ("OOS는 규격 안이지만 경향을 벗어난 것, OOT는 결과가 규격을 벗어난 것이다",
       "둘을 맞바꿨다. 규격 이탈이 OOS이다."),
      ("OOS와 OOT 모두 결과가 규격을 벗어나야만 성립한다",
       "OOT는 규격 안에 있어도 경향에서 벗어나면 성립한다."),
      ("OOS는 절차를 벗어난 행위, OOT는 시험 결과가 규격을 벗어난 것이다",
       "절차 이탈은 Deviation이다. OOS = 규격 이탈, OOT = 경향 이탈.")],
     "**OOS(Out of Specification) = 결과가 규격을 벗어남, OOT(Out of Trend) = 규격 안이지만 그동안의 경향을 벗어남.** 절차를 벗어난 행위는 Deviation이다.",
     f"{V} §12 · WK12 교과서판", ["OOS", "OOT"], "12-7", 2, family="wk12-026")

# PIC/S ↔ ICH
swap(12, "wk12-058",
     "국제 기구 PIC/S와 ICH의 성격 연결로 옳지 않은 것은?",
     [("PIC/S는 허가 요건을 규제조화하는 기구, ICH는 GMP 실사를 상호협력하는 기구이다",
       "둘을 맞바꾼 진술이다. PIC/S = 실사 상호협력, ICH = 허가 요건 규제조화이다."),
      ("PIC/S는 규제기관 사이의 GMP 실사 상호협력 기구이다",
       "맞다. PIC/S = 의약품 실사 상호협력 기구."),
      ("ICH는 규제기관과 산업계를 잇는 허가 요건 규제조화 협의체이다",
       "맞다. ICH = 허가·관리 요건의 국제 조화."),
      ("PIC/S와 ICH는 모두 각국을 직접 단속하는 규제기관이 아니다",
       "맞다. 둘 다 규제기관이 아니라 조화·협력 체계이다.")],
     "**PIC/S = 의약품 실사 상호협력 기구(실사 결과 상호 신뢰), ICH = 허가·관리 요건의 국제 규제조화 협의체.** 둘 다 규제기관 자체는 아니다.",
     f"{V} §12 · WK12 교과서판", ["PIC/S", "ICH"], "12-2", 2)

# ===================================================================== 14주차
# CPP ↔ CQA
swap(14, "wk14-076",
     "공정 변수 CPP와 품질 특성 CQA의 연결로 옳은 것은?",
     [("CPP는 바뀌면 품질을 흔드는 입력(공정 변수), CQA는 반드시 맞춰야 하는 출력(품질 특성)이다",
       "맞다. CPP = 입력(핵심 공정 변수), CQA = 출력(핵심 품질 특성)."),
      ("CPP는 반드시 맞춰야 하는 출력(품질 특성), CQA는 조절하는 입력(공정 변수)이다",
       "둘을 맞바꿨다. CPP가 입력, CQA가 출력이다."),
      ("CPP와 CQA 모두 실험자가 설정하는 입력 변수이다",
       "CQA는 결과로 확인하는 출력(품질 특성)이다."),
      ("CPP는 모니터링만 하는 비핵심 변수, CQA는 성능 지표이다",
       "CPP는 품질에 영향을 주어 엄격히 관리하는 핵심 변수이다.")],
     "**CPP(Critical Process Parameter) = 바뀌면 CQA를 흔드는 입력(공정 변수), CQA(Critical Quality Attribute) = 반드시 맞춰야 하는 출력(품질 특성).** 예: pH는 CPP, titer는 CQA.",
     f"{V} §14 · WK14 교과서판", ["CPP", "CQA"], "14-13", 2)

# CTD Module 4(비임상) ↔ Module 5(임상)
swap(14, "wk14-077",
     "허가 신청 문서 CTD의 모듈과 내용의 연결로 옳지 않은 것은?",
     [("Module 4는 임상(유효성), Module 5는 비임상(안전성) 자료이다",
       "둘을 맞바꾼 진술이다. Module 4 = 비임상(안전성), Module 5 = 임상(유효성)이다."),
      ("Module 3은 품질(Quality) 자료로 MSAT가 작성한다",
       "맞다. Module 3 = Quality, MSAT 작성."),
      ("Module 4는 비임상(안전성) 시험 자료이다",
       "맞다. Module 4 = 비임상(안전성)."),
      ("Module 5는 임상(유효성) 시험 자료이다",
       "맞다. Module 5 = 임상(유효성).")],
     "**CTD: Module 3 품질 · Module 4 비임상(안전성) · Module 5 임상(유효성).** 4와 5(비임상·임상)를 맞바꾸지 않는다.",
     f"{V} §14 · WK14 교과서판", ["CTD", "Module 4", "Module 5"], "14-15", 2)

# QbD 순서 뒤바꾸기
swap(14, "wk14-078",
     "QbD 수행 단계를 순서대로 바르게 나열한 것은?",
     [("QTPP → CQA → Risk Assessment → Design Space → Control Strategy",
       "맞다. 목표(QTPP)에서 출발해 CQA·위험평가·Design Space·관리 전략으로 간다."),
      ("CQA → QTPP → Risk Assessment → Control Strategy → Design Space",
       "QTPP와 CQA, Design Space와 Control Strategy의 앞뒤를 바꿨다. QTPP가 먼저이다."),
      ("QTPP → Risk Assessment → CQA → Control Strategy → Design Space",
       "CQA와 Risk Assessment 순서가 바뀌었다. CQA가 위험평가보다 먼저이다."),
      ("QTPP → CQA → Design Space → Risk Assessment → Control Strategy",
       "Risk Assessment는 Design Space보다 먼저이다.")],
     "**QbD: QTPP → CQA → Risk Assessment → Design Space → Control Strategy(→ MSPC).** 결론(QTPP)을 먼저 정하고 거꾸로 설계한다. 앞단(QTPP·CQA·위험평가)이 가장 중요하다.",
     f"{V} §14 · WK14 교과서판", ["QbD", "QTPP", "CQA"], "14-1", 2, family="wk14-003")


if __name__ == "__main__":
    for w, b in sorted(BANKS.items()):
        append(b)
