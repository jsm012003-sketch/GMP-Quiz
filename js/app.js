/* =========================================================
   GMP 바이오공정 문제집
   - 빌드 도구 없는 정적 앱 (GitHub Pages 배포용)
   - 문제: questions/index.json 에 적힌 JSON 파일들을 불러옴
   - 기록: localStorage (오답 노트, 문항별 이력, 회차 기록, 설정, 진행 중 세션, 마지막 결과)
   ========================================================= */
(() => {
  'use strict';

  // ---------------------------------------------------------------- 설정
  const CONFIG = {
    course: 'GMP 바이오공정',
    courseEn: 'Bioprocess & GMP',
    questionsDir: 'questions/',
    minutesPer100: 90,          // 시험지 제한 시간: 100점 = 90분 비율 (실제 시험: 50문항 · 90분)
    choicesShown: 4,            // 객관식은 4지선다로 보여 준다(문항에 보기 5개가 있으면 오답 1개를 무작위로 뺀다)
    storagePrefix: 'gmpquiz.v1.',
    historyLimit: 300,
    // 만든 사람(주인) 확인용: 주인 링크 …#owner=<코드> 의 SHA-256. 코드 자체는 저장소에 두지 않는다.
    ownerHash: '620a09ea0faa2b46033fb566dbd53b4bc7b8ba7040c380470c8a8944462bc6f9',
  };
  // 주인이 아닌 사람(공유 링크로 들어온 사람)이 볼 수 있는 화면
  const GUEST_VIEWS = new Set(['shared', 'exam', 'result', 'print', 'locked', 'error']);
  // 시험지 PART 구성(2026.10.08 실제 시험 형식 발표: 객관식 4지선다 + 단답형, 50문항, 90분)
  // I 용어·개념 확인 55 % · II 헷갈리는 개념 구분 25 % · III 단답형 20 %, 모두 문항당 2점 (50문항 = 100점)
  const PARTS = {
    1: { roman: 'I', name: '용어 정의 및 개념 확인', note: '용어의 뜻과 기본 개념을 확인한다.', ratio: 0.55, points: 2 },
    2: { roman: 'II', name: '개념 구분과 원리 이해', note: '헷갈리기 쉬운 개념을 구분하고, 왜 그렇게 하는지(이유·작용 원리)를 확인한다. 간단한 계산 문항도 있다.', ratio: 0.25, points: 2 },
    3: { roman: 'III', name: '단답형', note: '용어·핵심 사실을 직접 쓴다. 영어·우리말 어느 쪽도 정답이고, 띄어쓰기·대소문자는 보지 않는다.', ratio: 0.20, points: 2 },
  };
  const ESSAY_POINTS = 5;
  // 보기 줄이 (가)·ⓐ·1) 같은 표지로 시작할 때만 내어쓰기(그 밖의 줄은 줄바꿈해도 들여쓰지 않음)
  const BOX_LABEL = /^\s*(\([가-힣A-Za-z0-9]\)|[ⓐ-ⓩ①-⑳㉠-㉭]|\d+\)|[A-Z]\.|[ㄱ-ㅎ]\.)\s/;
  const DEFAULT_PART = { 용어: 1, 개념: 2, 연결: 2, 계산: 2, 상황판단: 3, 서술형: 3, 단답: 3 };
  // 시험지 문항 모양 비율(2026.10.12 — 실제 시험처럼 줄글 선지 객관식 위주로)
  //  match: (가)(나)(다)(라) 짝짓기, termName: 설명을 보고 용어 이름 고르기, calc: 계산 문항
  const STYLE_MIX = { match: 0.04, termName: 0.16, calcMin: 0.12, comboMin: 0.1, combo: 0.12 }; // 계산 50문항에 6개 이상(2026.10.15)
  // 「옳은 것만 모두 고른 것은?(ㄱ~ㄹ)」·「(가)(나)(다) 짝」 문항("form": "combo"|"match")은 50문항에 5~6개(2026.10.20)
  // 시험 적중 파이널 모의고사 — FINAL 단원(questions/final.json, week "FINAL")만 쓰고 계산 문항을 30 % 이상 넣는다
  const FINAL_UNITS = ['기출']; // 2026.10.15: 파이널 모드 = 작년 2학기 중간고사 기출(questions/past.json)
  const FINAL_CALC_SHARE = 0;
  const isFixedScope = (mode) => mode === 'mock' || mode === 'final' || mode === 'finalSet' || mode === 'hardCalc' || mode === 'calcMix' || mode === 'unseen';
  // 시험지는 강의 주차 순서로(2026.10.15 사용자 요청): 문항의 "lec"(2~8), 없으면 키워드 절로 짐작
  const PAPER_WEEK_ORDER = true;
  const KW_LEC = { A: 3, B: 5, C: 2, D: 2, E: 6 };
  const KW_LEC_EXACT = { A8: 6, E1: 4, E2: 4, E4: 4, E5: 4, E6: 4, E8: 4, E10: 4, E12: 7, E13: 7, E14: 7, E15: 7 };
  const lecOf = (q) => q.lec || KW_LEC_EXACT[q.kw] || KW_LEC[(q.kw || ' ')[0]] || 9;
  // 키워드 절: 중간은 해설서 A0~E15, 기말은 「주차-번호」(예: 9-3 — 노트의 절)
  const kwRank = (q) => {
    const m = /^([A-E])(\d+)$/.exec(q.kw || '');
    if (m) return 'ABCDE'.indexOf(m[1]) * 100 + Number(m[2]);
    const m2 = /^(\d+)-(\d+)$/.exec(q.kw || '');
    return m2 ? Number(m2[1]) * 100 + Number(m2[2]) : 999;
  };
  // 출제자가 짚은 키워드(해설서 절 A0~E15)는 시험지마다 한 문항 이상(50문항 이상일 때)
  const KW_COVER_MIN_N = 40;
  // 여러 칸을 계산하는 고난도 계산 문항("level": "hard")은 20문항 이상 시험지마다 최소 이만큼(2026.10.17)
  const HARD_CALC_MIN = 1;
  // 고난도 계산은 Mass balance(E3)와 컬럼 부피(A8·A9)에서 주로 나온다(2026.10.18) — 시험지마다 두 갈래를 하나씩, Max 계산 모드도 이 둘을 먼저
  const HARD_CORE = [['E3'], ['A8', 'A9']];
  const isHardCore = (q) => HARD_CORE.some((ks) => ks.includes(q.kw));
  // 강의 슬라이드 「Impact of Protein A column volume」 형식(두 Scenario 비교·결과 표 역산) 세트는 20문항 이상 시험지마다 하나씩,
  // 같은 형식을 숫자만 바꾼 변형 중 덜 나온 것으로(2026.10.19 사용자 요청 — "매 세트 숫자를 바꿔 계산 메커니즘을 익히게")
  const SLIDE_MIN = 1;
  // 칸이 8개 이상인 긴 Mass balance 세트(슬라이드형·상황 A·B·C형) — 「전범위 계산」은 10문항마다 1개, Max 계산은 5문항마다 1개까지만(2026.10.20 사용자 요청)
  const isLongMB = (q) => q.hard && q.kw === 'E3' && (q.subs || []).length >= 8;
  const LONG_PER_CALCMIX = 10;
  const LONG_GAP_HARD = 5;
  // 20문항 이상 시험지는 주차(2~7)마다 계산 문항 1개 이상, 리뷰에서 계산으로 짚은 키워드마다 1개 이상(2026.10.17)
  //  C6 Tip speed 계산 · A8 Column 부피 계산 · E3 Mass balance 계산 (오픈북 자료집 「리뷰 키워드 위치 찾기」)
  const CALC_KWS = ['C6', 'A8', 'E3'];
  // 학기 범위(2026.12.01): 기말(9~13주차, questions/finalterm/)과 중간(2~7주차, questions/midterm/)을 홈에서 바꿔 푼다.
  //  기말은 중간 실제 시험 후기에 맞춘다 — 계산은 쉬운 1~2단계(시험지의 8 %), 제시문형·보기 묶음(ㄱ~ㄹ) 없이 한 문제에 하나만 묻고,
  //  객관식은 바로 보이는 문항(diff 1) 약 절반 · 생각해야 하는 문항(diff 2) 약 절반 · 헷갈리는 문항(diff 3) 50문항에 5개.
  const TERM_CFG = {
    fin: { calcMin: 0.08, comboMin: 0, calcWeeks: [9, 10, 11, 12, 13, 14], diffShare: { 1: 0.45, 2: 0.45, 3: 0.1 }, unitWord: '주차' },
    mid: { calcMin: 0.12, comboMin: 0.1, calcWeeks: [2, 3, 4, 5, 6, 7], diffShare: null, unitWord: '단원' },
  };
  const TERM_MODES = {
    fin: ['study', 'unitExam', 'mock', 'unseen', 'calcMix'],
    mid: ['finalSet', 'study', 'unitExam', 'mock', 'unseen', 'calcMix', 'hardCalc', 'final'],
  };
  const curTerm = () => (S.terms.some((t) => t.key === S.prefs.term) ? S.prefs.term : (S.terms[0] || { key: 'fin' }).key);
  const termCfg = () => TERM_CFG[curTerm()] || TERM_CFG.mid;
  const termInfo = () => S.terms.find((t) => t.key === curTerm()) || { key: curTerm(), label: '', desc: '' };
  // 모드 설명 — 기말 범위에서는 기말에 맞는 설명으로
  const TERM_MODE_TEXT = {
    fin: {
      study: { label: '주차별 학습', desc: '고르는 즉시 정답·해설·출처 확인 — 주차를 골라 풀기' },
      unitExam: { label: '주차별 시험지', desc: '고른 주차로 4지선다·단답형·OMR·타이머가 있는 시험' },
      mock: { label: '기말 전범위 모의고사', desc: '9~14주차 전체에서 출제하는 실전 시험 (50문항 · 90분)' },
      calcMix: { label: '기말 계산 모아 풀기', desc: '기말 범위 계산 문항만 (칸마다 채점·풀이)' },
    },
  };
  const modeText = (m) => Object.assign({}, MODES[m], (TERM_MODE_TEXT[curTerm()] || {})[m] || {});
  function questionStyle(id, type, form) {
    if (form === 'combo' || form === 'match') return 'combo';
    if (/^t[a-z]\d+m-/.test(id)) return 'match';
    if (/^t[a-z]\d+d-/.test(id)) return 'termName';
    if (type === '계산') return 'calc';
    return 'prose';
  }
  const STRATEGIES = {
    none: { label: '완전 미출제', review: 0, desc: '복습 0%', unseenOnly: true }, // 안 나온 문항으로만(모자라면 덜 나온 문항으로 채움)
    fresh: { label: '미출제 우선', review: 0.2, desc: '복습 20%' },
    balance: { label: '균형', review: 0.4, desc: '복습 40%' },
    weak: { label: '약점 집중', review: 0.7, desc: '복습 70%' },
  };
  const CIRCLED = ['ⓐ', 'ⓑ', 'ⓒ', 'ⓓ', 'ⓔ', 'ⓕ', 'ⓖ', 'ⓗ', 'ⓘ', 'ⓙ']; // 작년 기출처럼 ⓐ~ⓓ (2026.10.15)
  const COUNT_OPTIONS = [10, 20, 30, 40, 50];
  const MODES = {
    study: { label: '단원별 학습', icon: '📖', kind: 'study', desc: '고르는 즉시 정답·해설·출처 확인' },
    unitExam: { label: '실전 시험지', icon: '📝', kind: 'exam', desc: '선택한 범위로 4지선다·단답형·OMR·타이머가 있는 시험' },
    finalSet: { label: 'Final 모의고사', icon: '🏁', kind: 'exam', desc: '시험 직전 엄선 3세트 — 키워드 42개 전부 · 주차별 계산 · Mass balance (50문항 · 90분)' },
    mock: { label: '전범위 모의고사', icon: '🎓', kind: 'exam', desc: '전 단원에서 출제하는 실전 시험 (50문항 · 90분 권장)' },
    unseen: { label: '완전 미출제', icon: '🆕', kind: 'exam', desc: '한 번도 안 나온 문항만으로 만든 시험지 (복습 0%)' },
    calcMix: { label: '전범위 계산', icon: '🧪', kind: 'study', desc: '10문항마다 긴 Mass balance 1세트 + 주제별 계산 한 문제씩 (칸마다 채점)' },
    hardCalc: { label: 'Max 난이도 계산', icon: '🧮', kind: 'study', desc: '고난도 계산 세트만 골라 풀기 (칸마다 채점·풀이)' },
    final: { label: '작년 중간고사 기출', icon: '🎯', kind: 'exam', desc: '작년 2학기 중간고사 기출문제를 원문 그대로 푸는 시험 (해설 포함)' },
    review: { label: '오답 다시 풀기', icon: '🔁', kind: 'study', desc: '' },
    shared: { label: '공유 시험지', icon: '🔗', kind: 'exam', desc: '' },
  };

  // ---------------------------------------------------------------- 저장소
  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(CONFIG.storagePrefix + key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(CONFIG.storagePrefix + key, JSON.stringify(value)); return true; }
      catch (e) { return false; }
    },
    del(key) {
      try { localStorage.removeItem(CONFIG.storagePrefix + key); } catch (e) { /* 무시 */ }
    },
  };

  // ---------------------------------------------------------------- 상태
  const S = {
    units: [],          // 지금 학기 범위의 단원 [{key, week, title, files, questions, term}]
    allUnits: [],       // 모든 학기 범위의 단원(기록·공유 시험지·오답 노트는 범위와 상관없이 id로 연결)
    terms: [],          // [{key, label, desc, files, finalSets}]
    qById: new Map(),
    concepts: new Map(), // key -> {label, units:Set, qids:[]}
    warnings: [],
    loadError: null,
    view: 'loading',
    session: null,      // 진행 중 풀이
    result: null,       // 마지막 결과 {session, entry}
    wrong: store.get('wrong', {}),     // {id: {n, last}}
    qstats: store.get('qstats', {}),   // {id: {a, c, last}}
    history: store.get('history', []), // [{ts, mode, ...}]
    papers: store.get('papers', []),   // 제출한 시험지 보관 [{session, entry}] — 기록 화면에서 다시 열어 복기
    prefs: Object.assign({
      theme: 'auto', term: 'fin', mode: 'study', units: null, unitsBy: {}, count: 20, strategy: 'fresh',
      shuffleQ: true, shuffleC: true, timer: true, name: '', printUnseen: false,
    }, store.get('prefs', {})),
    owner: !!store.get('owner', false),
    akFilter: 'all',
    timerId: null,
    observer: null,
  };
  if (!STRATEGIES[S.prefs.strategy]) S.prefs.strategy = 'fresh';
  // 예전 단원 선택(prefs.units)은 중간 범위 선택으로 옮긴다(2026.12.01)
  if (!S.prefs.unitsBy || typeof S.prefs.unitsBy !== 'object') S.prefs.unitsBy = {};
  if (Array.isArray(S.prefs.units) && !('mid' in S.prefs.unitsBy)) S.prefs.unitsBy.mid = S.prefs.units;
  const $view = document.getElementById('view');

  // ---------------------------------------------------------------- 유틸
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  // **굵게** 와 줄바꿈만 지원하는 안전한 서식
  const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/__(.+?)__/g, '<u>$1</u>').replace(/\n/g, '<br>');
  const range = (n) => Array.from({ length: n }, (_, i) => i);
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const pct = (c, t) => (t ? Math.round((c / t) * 1000) / 10 : 0);
  const fmtNum = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  function fmtDur(sec) {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
  }
  function fmtDate(ts, withTime = true) {
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    const date = `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
    return withTime ? `${date} ${p(d.getHours())}:${p(d.getMinutes())}` : date;
  }
  const unitOf = (key) => S.allUnits.find((u) => u.key === key);
  const unitLabel = (key) => {
    const u = unitOf(key);
    return u ? u.week : key;
  };
  // 문항 출처 표시(사용자 요청, 2026.12.08): 작년 기출 → 「기출문제」, 그 밖의 출제 예상 문항 → 「예상문제」
  const originLabel = (q) => (q && q.past ? '기출문제' : '예상문제');
  const originTagHTML = (q) => `<span class="origin-tag ${q && q.past ? 'origin-past' : 'origin-expect'}">${originLabel(q)}</span>`;
  // 공유·인쇄용 시험지에서는 「기출문제/예상문제」 표시를 숨긴다(사용자 요청, 2026.12.14).
  const originHidden = () => !S.owner || S.view === 'print' || S.view === 'shared'
    || (S.view === 'exam' && S.session && S.session.mode === 'shared')
    || (S.view === 'result' && S.result && S.result.session && S.result.session.mode === 'shared');
  const originNote = (q) => (originHidden() ? '' : `${originLabel(q)} · `);
  const paperTag = (q, pts) => `${originHidden() ? '' : `${originTagHTML(q)} `}<span class="pq-tag">(${qUnitLabel(q) ? `${esc(qUnitLabel(q))} · ` : ''}${pts}점)</span>`;
  // 공유·인쇄 화면에서는 단원 이름·출처·해설에서도 기출임을 드러내지 않는다(사용자 요청, 2026.12.14).
  const PAST_RE = /기출|\b(?:past|pf)-\d/;
  const qUnitLabel = (q) => {
    const lab = unitLabel(q.unit);
    if (!originHidden() || !PAST_RE.test(lab)) return lab;
    return q.lec ? `${q.lec}주차` : '';
  };
  const scopeLabels = (keys) => keys.map(unitLabel).filter((l) => !(originHidden() && PAST_RE.test(l)));
  const scrubText = (t) => {
    if (!originHidden() || !t || !PAST_RE.test(t)) return t;
    return String(t)
      .replace(/\s*\([^()]*(?:기출|past-|pf-)[^()]*\)/g, '')
      .split(/(?<=[.。])\s+/)
      .filter((sent) => !PAST_RE.test(sent))
      .join(' ');
  };
  // 공유·인쇄 화면의 출처 줄은 주차만 남긴다 — 자료집·단권화노트·교안 쪽·녹음 시점은 빼기(사용자 요청, 2026.12.14).
  // 인쇄 해설은 머리에 이미 주차가 있어 출처 줄을 아예 뺀다.
  const sourceOf = (q) => (originHidden() ? `${lecOf(q)}주차` : q.source);
  const expOf = (q) => scrubText(q.explanation);
  const unitIndex = (key) => S.allUnits.findIndex((u) => u.key === key);
  const qMeta = (id) => S.qstats[id] || { a: 0, c: 0, last: 0 };
  const hasRecords = () => S.history.length > 0 || Object.keys(S.qstats).length > 0 || Object.keys(S.wrong).length > 0 || !!store.get('active', null);
  const wrongIdsInBank = () => Object.keys(S.wrong).filter((id) => S.qById.has(id));
  const conceptKey = (label) => String(label).split(' (')[0].toLowerCase().replace(/[^0-9a-z가-힣]/g, '');
  const isEssay = (q) => q.format === 'essay';
  const isShort = (q) => q.format === 'short';
  const isWritten = (q) => isEssay(q) || isShort(q); // 보기 없이 글로 답하는 문항
  const pointsOf = (q) => (isEssay(q) ? ESSAY_POINTS : PARTS[q.part].points);
  // 단답형 채점: 띄어쓰기·대소문자·문장부호를 무시하고 정답 목록 중 하나와 같으면 정답
  const normAns = (t) => String(t == null ? '' : t).normalize('NFKC').toLowerCase()
    .replace(/[\s.,·•()[\]{}'"`/\\:;~!?^_\-–—−=+*&%]/g, '');
  // 계산 단답형: "num"(정답 값)이 있으면 쓴 답의 첫 숫자가 오차(tol, 기본 2 %) 안이면 정답 — 단위·쉼표는 보지 않는다
  // 소문항(1) 2) …)은 "subs": [{label, answers, num, tol}] — 칸마다 따로 쓰고, 모두 맞아야 정답
  const SUB_SEP = '\u001f';
  const subTexts = (q, text) => { const a = String(text || '').split(SUB_SEP); return q.subs.map((_, k) => a[k] || ''); };
  const hasText = (text) => !!String(text || '').split(SUB_SEP).join('').trim();
  // 쓴 답의 첫 수를 읽는다 — 3.87 × 10^11, 3.87×10¹¹, 3.87e11, 387,000,000,000 모두 같은 값
  const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' };
  function parseNumAns(text) {
    let t = String(text || '').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, (m) => '^' + [...m].map((c) => SUP[c]).join(''));
    t = t.normalize('NFKC').replace(/(\d),(?=\d{3})/g, '$1').replace(/[×xX*·]/g, 'x').replace(/\s+/g, '');
    const m = t.match(/(-?\d+(?:\.\d+)?)(?:x10\^?([+-]?\d+)|[eE]([+-]?\d+))?/);
    if (!m) return null;
    const exp = m[2] != null ? m[2] : m[3];
    return parseFloat(m[1]) * (exp != null ? Math.pow(10, parseInt(exp, 10)) : 1);
  }
  function matchAnswer(spec, text) {
    const t = normAns(text);
    if (!t) return false;
    if ((spec.answers || []).some((a) => normAns(a) === t)) return true;
    if (typeof spec.num === 'number') {
      const v = parseNumAns(text);
      if (v != null) return Math.abs(v - spec.num) <= Math.abs(spec.num) * (typeof spec.tol === 'number' ? spec.tol : 0.02) + 1e-12;
    }
    return false;
  }
  function autoGrade(q, text) {
    if (q.subs) { const t = subTexts(q, text); return q.subs.every((sb, k) => matchAnswer(sb, t[k])); }
    return matchAnswer(q, text);
  }
  // 쓴 답 보여 주기(소문항이면 「1) 부피: 2400」처럼)
  function shortTextHTML(q, text) {
    if (!hasText(text)) return '<span class="muted">(쓰지 않음)</span>';
    if (!q.subs) return esc(text);
    return subTexts(q, text).map((t, k) => `<span class="sub-ans">${k + 1}) ${esc(q.subs[k].label)}: ${t.trim() ? esc(t) : '<span class="muted">—</span>'}</span>`).join(' ');
  }
  // 단답형 입력 칸(소문항이면 칸 여러 개)
  function shortInputsHTML(q, text, attrs, { readonly = false, placeholder = '' } = {}) {
    const common = 'maxlength="120" autocomplete="off" autocapitalize="off" spellcheck="false"';
    if (!q.subs) return `<input type="text" class="short-input" ${attrs} value="${esc(text)}" ${common} ${placeholder ? `placeholder="${esc(placeholder)}"` : ''} aria-label="단답형 답" ${readonly ? 'readonly' : ''}>`;
    const t = subTexts(q, text);
    return `<div class="short-subs">${q.subs.map((sb, k) => `
      <label class="short-sub"><span>${k + 1}) ${esc(sb.label)}</span>
        <input type="text" class="short-input" ${attrs} data-sub="${k}" value="${esc(t[k])}" ${common} aria-label="${k + 1}) ${esc(sb.label)}" ${readonly ? 'readonly' : ''}>
      </label>`).join('')}</div>`;
  }
  // 객관식 보기 순서: 보기가 CONFIG.choicesShown개보다 많으면 오답을 무작위로 빼고(정답은 늘 남김) 섞는다
  function makeOrder(q, shuffleOn = S.prefs.shuffleC) {
    if (isWritten(q)) return [];
    if (q.fixed) shuffleOn = false;
    let idx = range(q.choices.length);
    const extra = idx.length - CONFIG.choicesShown;
    if (extra > 0) {
      const drop = new Set(shuffle(idx.filter((i) => i !== q.answer - 1)).slice(0, extra));
      idx = idx.filter((i) => !drop.has(i));
    }
    return shuffleOn ? shuffle(idx) : idx;
  }

  function persist() {
    store.set('wrong', S.wrong);
    store.set('qstats', S.qstats);
    store.set('history', S.history);
  }
  const savePrefs = () => store.set('prefs', S.prefs);
  function saveActive() {
    if (S.session && !S.session.finished) store.set('active', S.session);
  }
  function saveResult() {
    if (S.result && !S.result.archived) store.set('result', S.result);
  }
  // 제출한 시험지를 보관한다(오래된 것부터 지움, 저장 공간이 모자라면 더 줄임)
  const PAPERS_LIMIT = 120;
  function savePapers() {
    if (S.papers.length > PAPERS_LIMIT) S.papers = S.papers.slice(-PAPERS_LIMIT);
    while (!store.set('papers', S.papers) && S.papers.length > 1) S.papers = S.papers.slice(Math.ceil(S.papers.length / 4));
  }
  function archivePaper(session, entry) {
    const i = S.papers.findIndex((x) => x.entry && x.entry.ts === entry.ts);
    const rec = { session, entry };
    if (i >= 0) S.papers[i] = rec; else S.papers.push(rec);
    savePapers();
  }
  const paperOf = (ts) => S.papers.find((x) => x.entry && x.entry.ts === ts);
  // 회차 하나 삭제(사용자 요청, 2026.12.15 — 풀지 않은 회차가 기록됨): 점수표 줄·보관 시험지를 지우고,
  // 보관 시험지가 있으면 그 회차가 더한 출제·정답 횟수와 오답 노트 표시만 되돌린다.
  // 그 회차에서 맞아 오답 노트에서 빠진 문항은 원래 상태를 알 수 없어 되돌리지 않는다.
  function deleteRound(ts) {
    const rec = paperOf(ts);
    let undone = 0;
    if (rec && rec.session) {
      const exam = rec.session.kind === 'exam';
      (rec.session.items || []).forEach((it) => {
        const q = S.qById.get(it.id);
        if (!q) return;
        const counted = exam ? !(isEssay(q) && it.self == null) : isDone(it);
        if (!counted) return;
        const ok = isCorrect(it);
        const m = S.qstats[it.id];
        if (m) {
          m.a -= 1;
          if (ok) m.c -= 1;
          if (m.a <= 0) delete S.qstats[it.id];
          else m.c = Math.max(0, Math.min(m.a, m.c));
        }
        const w = S.wrong[it.id];
        if (!ok && w) {
          w.n = (w.n || 1) - 1;
          if (w.n <= 0) delete S.wrong[it.id];
        }
        undone += 1;
      });
    }
    S.history = S.history.filter((h) => h.ts !== ts);
    S.papers = S.papers.filter((x) => !(x.entry && x.entry.ts === ts));
    savePapers();
    if (S.result && S.result.entry && S.result.entry.ts === ts) S.result = null;
    const last = store.get('result', null);
    if (last && last.entry && last.entry.ts === ts) store.del('result');
    persist();
    return { undone, hadPaper: !!rec };
  }

  // ---------------------------------------------------------------- 테마
  const THEMES = { auto: ['🌓', '자동'], light: ['☀️', '라이트'], dark: ['🌙', '다크'] };
  function applyTheme() {
    const t = S.prefs.theme;
    if (t === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', t);
    const [icon, label] = THEMES[t] || THEMES.auto;
    document.getElementById('themeIcon').textContent = icon;
    document.getElementById('themeLabel').textContent = label;
  }
  function cycleTheme() {
    const order = ['auto', 'light', 'dark'];
    S.prefs.theme = order[(order.indexOf(S.prefs.theme) + 1) % order.length];
    savePrefs();
    applyTheme();
  }

  // ---------------------------------------------------------------- 문제 불러오기
  function validateQuestion(q, file, seen) {
    const where = `${file}${q && q.id ? ` / ${q.id}` : ''}`;
    if (!q || typeof q !== 'object') return `${file}: 문항 형식이 객체가 아닙니다.`;
    if (typeof q.id !== 'string' || !q.id.trim()) return `${where}: id가 없습니다.`;
    if (seen.has(q.id)) return `${where}: 중복된 id라서 제외했습니다.`;
    if (typeof q.question !== 'string' || !q.question.trim()) return `${where}: question(문제 본문)이 없습니다.`;
    if (q.format === 'essay') {
      if (typeof q.modelAnswer !== 'string' || !q.modelAnswer.trim()) return `${where}: 서술형에 modelAnswer(모범답안)가 없습니다.`;
      return null;
    }
    if (q.format === 'short') {
      if (!Array.isArray(q.answers) || !q.answers.length || q.answers.some((a) => typeof a !== 'string' || !a.trim())) {
        return `${where}: 단답형에 answers(정답 목록)가 없습니다.`;
      }
      if (q.subs != null && (!Array.isArray(q.subs) || !q.subs.length || q.subs.some((sb) => !sb || typeof sb.label !== 'string'
        || !((Array.isArray(sb.answers) && sb.answers.length) || typeof sb.num === 'number')))) {
        return `${where}: subs(소문항)는 label과 answers 또는 num이 있어야 합니다.`;
      }
      return null;
    }
    if (!Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > CIRCLED.length) {
      return `${where}: choices는 2~${CIRCLED.length}개의 보기 배열이어야 합니다.`;
    }
    if (q.choices.some((c) => typeof c !== 'string' || !c.trim())) return `${where}: 비어 있는 보기가 있습니다.`;
    if (!Number.isInteger(q.answer) || q.answer < 1 || q.answer > q.choices.length) {
      return `${where}: answer는 1~${q.choices.length} 사이의 정수여야 합니다(1부터 시작).`;
    }
    return null;
  }

  async function fetchJSON(path) {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${path} 를 불러오지 못했습니다 (HTTP ${res.status}).`);
    try { return await res.json(); }
    catch (e) { throw new Error(`${path} 의 JSON 형식이 올바르지 않습니다: ${e.message}`); }
  }

  async function loadBank() {
    const index = await fetchJSON(CONFIG.questionsDir + 'index.json');
    // index.json: {"terms": [{key, label, desc, files, finalSets}]} — 예전 형식(파일 목록)은 학기 하나로 읽는다
    S.terms = (index && Array.isArray(index.terms) ? index.terms : [{ key: 'mid', label: '', files: Array.isArray(index) ? index : (index && index.files) || [] }])
      .filter((t) => t && typeof t.key === 'string' && Array.isArray(t.files))
      .map((t) => ({ key: t.key, label: String(t.label || ''), desc: String(t.desc || ''), files: t.files.filter((f) => typeof f === 'string' && f.trim()), finalSets: t.finalSets || '' }));
    const files = S.terms.flatMap((t) => t.files);
    const termOfFile = {};
    S.terms.forEach((t) => t.files.forEach((f) => { termOfFile[f] = t.key; }));
    if (!files.length) throw new Error('questions/index.json 에 문제 파일이 하나도 없습니다.');

    const settled = await Promise.allSettled(files.map((f) => fetchJSON(CONFIG.questionsDir + f)));
    const seen = new Set();
    settled.forEach((r, i) => {
      const file = files[i];
      if (r.status === 'rejected') { S.warnings.push(r.reason.message); return; }
      const data = r.value || {};
      const list = Array.isArray(data.questions) ? data.questions : [];
      const key = String(data.week || file.replace(/\.json$/i, '')).trim();
      let unit = S.units.find((u) => u.key === key);
      if (!unit) {
        unit = { key, week: key, title: data.title || '', files: [], questions: [], term: termOfFile[file] };
        S.units.push(unit);
      }
      unit.files.push(file);
      if (!unit.title && data.title) unit.title = data.title;
      list.forEach((q) => {
        const err = validateQuestion(q, file, seen);
        if (err) { S.warnings.push(err); return; }
        seen.add(q.id);
        const essay = q.format === 'essay';
        const shortQ = q.format === 'short';
        const written = essay || shortQ;
        const notes = !written && Array.isArray(q.choiceNotes) && q.choiceNotes.length === q.choices.length ? q.choiceNotes : null;
        if (!written && q.choiceNotes && !notes) S.warnings.push(`${file} / ${q.id}: choiceNotes 개수가 보기 개수와 달라 보기별 해설을 숨겼습니다.`);
        const type = q.type || (essay ? '서술형' : (shortQ ? '단답' : ''));
        let part = Number(q.part);
        if (![1, 2, 3].includes(part)) part = DEFAULT_PART[type] || 2;
        const labels = (Array.isArray(q.concepts) && q.concepts.length ? q.concepts
          : (Array.isArray(q.tags) ? q.tags : [])).filter((t) => typeof t === 'string' && t.trim() && t !== '용어');
        const item = {
          id: q.id,
          unit: key,
          type,
          part,
          format: essay ? 'essay' : (shortQ ? 'short' : 'mc'),
          question: q.question,
          box: Array.isArray(q.box) ? q.box.filter((b) => typeof b === 'string') : null,
          images: (Array.isArray(q.image) ? q.image : (q.image ? [q.image] : [])).filter((x) => typeof x === 'string'),
          choices: written ? [] : q.choices,
          answer: written ? 0 : q.answer,
          answers: shortQ ? q.answers : [],
          subs: shortQ && Array.isArray(q.subs) ? q.subs.map((sb) => ({ label: sb.label, answers: Array.isArray(sb.answers) ? sb.answers : [], num: sb.num, tol: sb.tol })) : null,
          num: shortQ ? q.num : undefined,
          tol: shortQ ? q.tol : undefined,
          modelAnswer: essay ? q.modelAnswer : '',
          keywords: essay && Array.isArray(q.keywords) ? q.keywords : [],
          explanation: q.explanation || '',
          notes,
          source: q.source || '',
          ref: q.ref && typeof q.ref === 'object' ? { book: (q.ref.book || []).filter((x) => typeof x === 'string'), note: (q.ref.note || []).filter((x) => typeof x === 'string') } : null,
          style: questionStyle(q.id, type, q.form),
          kw: typeof q.kw === 'string' ? q.kw : ((String(q.source || '').match(/해설서 ([A-E]\d{1,2})/) || [])[1] || ''),
          lec: Number(q.lec) || 0,
          diff: [1, 2, 3].includes(Number(q.diff)) ? Number(q.diff) : 0, // 기말: 1 바로 보임 · 2 생각해야 함 · 3 헷갈림
          hard: q.level === 'hard',
          fixed: q.fixedOrder === true, // 「옳은 것의 개수」「㉠~㉣」처럼 보기 순서가 뜻을 갖는 문항은 섞지 않는다
          slide: q.slide === true,
          fam: typeof q.family === 'string' && q.family ? q.family : String(q.id), // 같은 유형·다른 숫자 변형 묶음
          past: q.origin === '기출' || key.includes('기출') || /^(past|pf)-/.test(String(q.id)), // 기출문제 / 예상문제 표시(2026.12.08)
          ckeys: [],
        };
        labels.forEach((label) => {
          const k = conceptKey(label);
          if (!k || item.ckeys.includes(k)) return;
          item.ckeys.push(k);
          let c = S.concepts.get(k);
          if (!c) { c = { key: k, label: String(label).split(' (')[0], units: new Set(), qids: [] }; S.concepts.set(k, c); }
          c.units.add(key);
          c.qids.push(item.id);
        });
        unit.questions.push(item);
        S.qById.set(item.id, item);
      });
    });
    S.allUnits = S.units.filter((u) => u.questions.length);
    S.terms = S.terms.filter((t) => S.allUnits.some((u) => u.term === t.key));
    setTerm(S.prefs.term);
    S.fam = new Map();
    S.allUnits.forEach((u) => u.questions.forEach((q) => {
      if (!S.fam.has(q.fam)) S.fam.set(q.fam, []);
      S.fam.get(q.fam).push(q);
    }));
    if (!S.allUnits.length) throw new Error('불러온 문항이 없습니다. questions 폴더의 JSON 파일을 확인하세요.');
    // Final 모의고사 세트(2026.10.20, 중간 범위) — 고정 문항 목록, 없으면 모드만 비활성
    try {
      const fsPath = (S.terms.find((t) => t.finalSets) || {}).finalSets;
      if (!fsPath) throw new Error('no sets');
      const fs = await fetchJSON(CONFIG.questionsDir + fsPath);
      S.finalSets = (fs && Array.isArray(fs.sets) ? fs.sets : []).map((st) => ({
        title: String(st.title || ''),
        ids: (Array.isArray(st.ids) ? st.ids : []).filter((id) => S.qById.has(id)),
      })).filter((st) => st.ids.length);
    } catch (e) { S.finalSets = []; }
  }
  // 학기 범위를 바꾼다 — S.units는 그 범위의 단원만
  function setTerm(key) {
    if (!S.terms.some((t) => t.key === key)) key = (S.terms[0] || { key: 'fin' }).key;
    S.prefs.term = key;
    S.units = S.allUnits.filter((u) => u.term === key);
    if (!(TERM_MODES[key] || []).includes(S.prefs.mode)) S.prefs.mode = 'study';
  }
  const finalSetIdx = () => Math.min(Math.max(0, Number(S.prefs.fset) || 0), Math.max(0, (S.finalSets || []).length - 1));

  // ---------------------------------------------------------------- 출제 현황
  // 개념은 그 개념을 담은 문항이 한 번이라도 출제(채점)되면 '다룬 개념'이 된다
  function coveredConceptKeys() {
    const set = new Set();
    S.qById.forEach((q) => { if (qMeta(q.id).a) q.ckeys.forEach((k) => set.add(k)); });
    return set;
  }
  function coverageFor(pool) {
    const covered = coveredConceptKeys();
    const keys = new Set();
    pool.forEach((q) => q.ckeys.forEach((k) => keys.add(k)));
    const served = pool.filter((q) => qMeta(q.id).a).length;
    const minA = pool.length ? Math.min(...pool.map((q) => qMeta(q.id).a)) : 0;
    const inRound = pool.filter((q) => qMeta(q.id).a === minA).length;
    return {
      total: pool.length,
      served,
      conceptTotal: keys.size,
      conceptCovered: [...keys].filter((k) => covered.has(k)).length,
      uncovered: [...keys].filter((k) => !covered.has(k)),
      round: minA + 1,
      leftInRound: inRound,
    };
  }

  // ---------------------------------------------------------------- 출제 알고리즘
  // 단원 크기에 비례해 n개를 나눈다(각 단원 최소 1개, 여유 없으면 큰 나머지 순)
  function allocateBy(sizes, n) {
    const total = sizes.reduce((a, b) => a + b, 0);
    if (!total) return sizes.map(() => 0);
    if (n >= total) return sizes.slice();
    const exact = sizes.map((s) => (n * s) / total);
    const q = exact.map((x, i) => Math.min(sizes[i], Math.max(n >= sizes.length ? 1 : 0, Math.floor(x))));
    let sum = q.reduce((a, b) => a + b, 0);
    const byFrac = range(sizes.length).sort((a, b) => (exact[b] - Math.floor(exact[b])) - (exact[a] - Math.floor(exact[a])));
    let guard = 0;
    while (sum < n && guard++ < 1000) {
      for (const i of byFrac) { if (sum >= n) break; if (q[i] < sizes[i]) { q[i]++; sum++; } }
    }
    while (sum > n && guard++ < 2000) {
      const i = range(sizes.length).filter((k) => q[k] > 1).sort((a, b) => q[b] - q[a])[0];
      if (i == null) break;
      q[i]--; sum--;
    }
    return q;
  }

  function partQuotas(n) {
    let p3 = PARTS[3].ratio > 0 && n >= 4 ? Math.max(1, Math.round(n * PARTS[3].ratio)) : 0;
    let p1 = Math.round(n * PARTS[1].ratio);
    let p2 = n - p1 - p3;
    if (p2 < 0) { p1 += p2; p2 = 0; }
    return { 1: p1, 2: p2, 3: p3 };
  }

  // 정답률이 낮거나 오답 노트에 있는 문항일수록 큰 값
  function weakness(q) {
    const m = qMeta(q.id);
    if (!m.a) return 0;
    const w = S.wrong[q.id];
    return (w ? 2 + Math.min(w.n || 1, 3) : 0) + (1 - m.c / m.a) * 2;
  }
  // 변형 묶음(family): 같은 유형을 조건·숫자만 바꾼 문항들 — 가장 최근에 푼 변형의 약점을 묶음의 약점으로 본다
  const famOf = (q) => (S.fam && S.fam.get(q.fam)) || [q];
  function famWeak(q) {
    const fam = famOf(q);
    if (fam.length < 2) return weakness(q);
    const seen = fam.filter((m) => qMeta(m.id).a);
    if (!seen.length) return 0;
    return weakness(seen.reduce((x, y) => ((qMeta(y.id).last || 0) > (qMeta(x.id).last || 0) ? y : x)));
  }
  const famAsk = (q) => famOf(q).reduce((t, m) => t + qMeta(m.id).a, 0);
  // 덜 나온 묶음 → 그 안에서 덜 나온 문항만 남긴다
  function freshest(list) {
    if (!list.length) return list;
    const lowF = Math.min(...list.map(famAsk));
    const l2 = list.filter((q) => famAsk(q) === lowF);
    const lowA = Math.min(...l2.map((q) => qMeta(q.id).a));
    return l2.filter((q) => qMeta(q.id).a === lowA);
  }

  /*
   * 문항 묶음 구성
   *  1) 복습 칸: 전략 비율만큼 오답·약점 문항에서 먼저 고른다.
   *  2) 나머지: 범위 안에서 출제 횟수가 가장 적은 '이번 바퀴' 문항만 후보로 삼는다(바퀴는 PART별)
   *     → 같은 PART의 모든 문항이 한 번씩 나오기 전에는 같은 문항이 다시 나오지 않는다.
   *  3) 후보 점수: PART 비율·주차 비율이 모자란 쪽 가점, 처음 다루는 개념 가점,
   *     이미 시험지에 들어간 개념과 겹치면 감점, 약간의 무작위(매번 새 구성).
   */
  function compose(pool, n, strategy, opts = {}) {
    n = Math.min(n, pool.length);
    if (!n) return { picked: [], review: new Set() };
    // PART 할당량 — 범위에 없는 PART 몫은 다른 PART로 넘긴다
    const nominal = partQuotas(n);
    const quota = partQuotas(n);
    const avail = { 1: 0, 2: 0, 3: 0 };
    pool.forEach((q) => { avail[q.part] += 1; });
    let spare = 0;
    [1, 2, 3].forEach((p) => { if (quota[p] > avail[p]) { spare += quota[p] - avail[p]; quota[p] = avail[p]; } });
    for (const p of [2, 1, 3]) {
      const add = Math.min(spare, avail[p] - quota[p]);
      if (add > 0) { quota[p] += add; spare -= add; }
    }
    const essayCap = quota[3] >= 2 ? Math.max(1, Math.floor(quota[3] / 3)) : (quota[3] === 1 && n <= 3 ? 1 : 0);
    // 짝짓기·용어 이름 고르기는 상한, 계산 문항은 하한(문항이 모자라면 아래에서 상한을 푼다)
    const styleCap = { match: Math.round(n * STYLE_MIX.match), termName: Math.round(n * STYLE_MIX.termName), combo: Math.max(1, Math.ceil(n * STYLE_MIX.combo)) };
    const tc = termCfg();
    const comboMin = n >= 20 ? Math.round(n * tc.comboMin) : 0;
    const calcMin = n >= 20 ? Math.round(n * (opts.calcShare || tc.calcMin)) : 0;
    // 난이도 비율(기말): 헷갈리는 문항(diff 3)은 20문항 이상이면 비율만큼 꼭 넣고 그 이상은 넣지 않는다
    const dShare = tc.diffShare && pool.some((q) => q.diff) ? tc.diffShare : null;
    const diffQ = dShare ? { 1: Math.round(n * dShare[1]), 2: Math.round(n * dShare[2]), 3: Math.max(n >= 20 ? 1 : 0, Math.round(n * dShare[3])) } : null;
    const diffCnt = { 0: 0, 1: 0, 2: 0, 3: 0 };
    const styleCnt = { match: 0, termName: 0, calc: 0, prose: 0, combo: 0 };
    let capsOn = true;
    // 주차 할당량 — 범위 문항 수 비율
    const unitKeys = S.units.map((u) => u.key).filter((k) => pool.some((q) => q.unit === k));
    const sizes = unitKeys.map((k) => pool.filter((q) => q.unit === k).length);
    const uq = {};
    allocateBy(sizes, n).forEach((v, i) => { uq[unitKeys[i]] = v; });

    const covered = coveredConceptKeys();
    const picked = [];
    const pickedIds = new Set();
    const review = new Set();
    const partCnt = { 1: 0, 2: 0, 3: 0 };
    const unitCnt = {};
    const inPaper = new Set();
    let essays = 0;

    const famIn = new Set();
    const allowed = (q) => !pickedIds.has(q.id) && !famIn.has(q.fam) && (!isEssay(q) || essays < essayCap)
      && (!capsOn || !(q.style in styleCap) || styleCnt[q.style] < styleCap[q.style])
      && (!capsOn || !diffQ || q.diff !== 3 || diffCnt[3] < diffQ[3]);
    function score(q, isReview) {
      let s = Math.random() * 6;
      s += partCnt[q.part] < quota[q.part] ? 40 : -40;
      s += (unitCnt[q.unit] || 0) < (uq[q.unit] || 0) ? 25 : -25;
      let fresh = 0, dup = 0;
      q.ckeys.forEach((k) => { if (inPaper.has(k)) dup += 1; else if (!covered.has(k)) fresh += 1; });
      s += Math.min(fresh, 2) * 8 - dup * 18;
      if (isReview) s += famWeak(q) * 10;
      if (diffQ && q.diff) s += diffCnt[q.diff] < diffQ[q.diff] ? 15 : -15;
      if (isEssay(q) && essays === 0 && quota[3] >= 3) s += 35; // 20문항 이상이면 서술형 1개는 넣는다
      return s;
    }
    function take(cands, isReview) {
      if (picked.length >= n) return false; // 강제 삽입(키워드·계산·고난도)도 요청 문항 수를 넘지 않는다
      let best = null, bestS = -Infinity;
      cands.forEach((q) => {
        if (!allowed(q)) return;
        const s = score(q, isReview);
        if (s > bestS) { bestS = s; best = q; }
      });
      if (!best) return false;
      picked.push(best);
      pickedIds.add(best.id);
      famIn.add(best.fam);
      partCnt[best.part] += 1;
      styleCnt[best.style] = (styleCnt[best.style] || 0) + 1;
      unitCnt[best.unit] = (unitCnt[best.unit] || 0) + 1;
      diffCnt[best.diff] += 1;
      best.ckeys.forEach((k) => inPaper.add(k));
      if (isEssay(best)) essays += 1;
      if (isReview) review.add(best.id);
      return true;
    }

    // 복습 칸: 틀린 문항에 변형이 있으면 그 묶음에서 덜 푼 변형(조건·숫자가 다른 문항)을 낸다
    const weakFams = [...new Set(pool.filter((q) => famWeak(q) > 0).map((q) => q.fam))];
    const weak = weakFams.map((f) => {
      const c = freshest(pool.filter((q) => q.fam === f));
      return c[Math.floor(Math.random() * c.length)];
    });
    const nReview = opts.noReview ? 0 : Math.min(Math.round(n * (STRATEGIES[strategy] || STRATEGIES.fresh).review), weak.length);
    for (let i = 0; i < nReview; i++) if (!take(weak, true)) break;

    // 보기 묶음(ㄱ~ㄹ)·짝맞추기 문항 하한(키워드 칸보다 먼저 — 묶음 문항도 키워드를 채운다)
    while (styleCnt.combo < comboMin && picked.length < n) {
      const c = freshest(pool.filter((q) => q.style === 'combo' && allowed(q)));
      if (!c.length) break;
      if (!take(c, false)) break;
    }
    // 헷갈리는 문항(diff 3)을 비율만큼 먼저(덜 나온 것부터)
    if (diffQ && n >= 20) {
      while (diffCnt[3] < diffQ[3] && picked.length < n) {
        const c = freshest(pool.filter((q) => q.diff === 3 && allowed(q)));
        if (!c.length || !take(c, false)) break;
      }
    }
    // 키워드마다 한 문항(출제 횟수가 적은 것부터) — 계산 하한보다 먼저
    if (n >= KW_COVER_MIN_N) {
      const kws = shuffle([...new Set(pool.map((q) => q.kw).filter(Boolean))]);
      kws.forEach((k) => {
        if (picked.length >= n || picked.some((q) => q.kw === k)) return;
        const c = pool.filter((q) => q.kw === k && allowed(q));
        if (!c.length) return;
        const lowA = Math.min(...c.map((q) => qMeta(q.id).a));
        take(c.filter((q) => qMeta(q.id).a === lowA), false);
      });
    }
    // 고난도 계산 문항(제시문 + 여러 칸 계산)을 시험지마다 꼭 넣는다(출제 횟수가 적은 것부터)
    if (n >= 20) {
      // 갈래마다(Mass balance, 컬럼 부피) 고난도 세트를 하나씩, 그래도 모자라면 아무 고난도 세트로 HARD_CALC_MIN까지
      const takeHard = (cands) => {
        const c = freshest(cands.filter(allowed));
        if (!c.length) return false;
        const savedCaps = capsOn; capsOn = false;
        const ok = take(c, false);
        capsOn = savedCaps;
        return ok;
      };
      while (picked.filter((q) => q.slide).length < SLIDE_MIN) {
        if (!takeHard(pool.filter((q) => q.slide && !pickedIds.has(q.id)))) break;
      }
      HARD_CORE.forEach((ks) => {
        if (picked.some((q) => q.hard && !q.slide && ks.includes(q.kw))) return;
        takeHard(pool.filter((q) => q.hard && !q.slide && ks.includes(q.kw) && !pickedIds.has(q.id)));
      });
      while (picked.filter((q) => q.hard).length < HARD_CALC_MIN) {
        if (!takeHard(pool.filter((q) => q.hard && !pickedIds.has(q.id)))) break;
      }
    }
    // 계산 키워드마다, 그다음 강의 주차마다 계산 문항을 하나씩 꼭 넣는다(출제 횟수가 적은 것부터)
    if (n >= 20) {
      const takeCalc = (match) => {
        if (picked.some((q) => q.style === 'calc' && match(q))) return;
        const c = freshest(pool.filter((q) => q.style === 'calc' && match(q) && !pickedIds.has(q.id) && !famIn.has(q.fam)));
        if (!c.length) return;
        const savedCaps = capsOn; capsOn = false;
        take(c, false);
        capsOn = savedCaps;
      };
      CALC_KWS.forEach((k) => takeCalc((q) => q.kw === k));
      termCfg().calcWeeks.forEach((w) => takeCalc((q) => lecOf(q) === w));
    }
    // 계산 문항 몇 개는 꼭 넣는다(출제 횟수가 적은 것부터)
    while (styleCnt.calc < calcMin) {
      const calc = freshest(pool.filter((q) => q.style === 'calc' && allowed(q)));
      if (!calc.length) break;
      if (!take(calc, false)) break;
    }

    // 출제 바퀴는 PART마다 따로 센다 — PART II처럼 문항이 적은 PART가 한 바퀴를 먼저 돌아도
    // PART I이 다 돌 때까지 빠지지 않도록. 단, 시험지 한 장 몫보다 문항이 적은 PART는
    // 전체 바퀴를 따른다(같은 몇 문항이 매번 반복되지 않도록).
    const ownRound = (p) => avail[p] >= nominal[p];
    let guard = 0;
    while (picked.length < n && guard++ < n * 4) {
      let rest = pool.filter(allowed);
      if (!rest.length && capsOn) { capsOn = false; rest = pool.filter(allowed); }
      if (!rest.length) break;
      let all = Infinity;
      const low = {};
      rest.forEach((q) => {
        const a = qMeta(q.id).a;
        if (a < all) all = a;
        if (!(q.part in low) || a < low[q.part]) low[q.part] = a;
      });
      if (!take(rest.filter((q) => qMeta(q.id).a === (ownRound(q.part) ? low[q.part] : all)), false)) break;
    }
    return { picked, review };
  }

  function orderPicked(picked, kind) {
    const p = S.prefs;
    if (kind === 'study') {
      return p.shuffleQ ? shuffle(picked) : picked.slice().sort((a, b) => a.part - b.part || unitIndex(a.unit) - unitIndex(b.unit));
    }
    const base = p.shuffleQ ? shuffle(picked) : picked.slice().sort((a, b) => unitIndex(a.unit) - unitIndex(b.unit));
    // 2026.10.15: 실제 시험처럼 강의 주차 순서(lec) → 키워드 절 순서. 같은 주차 안은 섞인 순서 그대로
    if (PAPER_WEEK_ORDER) return base.map((q, k) => [q, k]).sort((x, y) => lecOf(x[0]) - lecOf(y[0]) || kwRank(x[0]) - kwRank(y[0]) || x[1] - y[1]).map((x) => x[0]);
    // 시험지: PART I → II → III, PART III 안에서는 객관식 다음 서술형
    return base.sort((a, b) => a.part - b.part || (isWritten(a) - isWritten(b)) || (isEssay(a) - isEssay(b)));
  }

  function buildSession(mode, pool, count) {
    const kind = MODES[mode].kind;
    const p = S.prefs;
    let picked;
    let review = new Set();
    if (mode === 'review') {
      picked = shuffle(pool);
    } else if (mode === 'final') {
      picked = pool.slice(); // 작년 기출: 원문 문항 전부를 원래 순서대로
    } else if (mode === 'hardCalc') {
      // 고난도 계산 세트만: 덜 푼 묶음·세트부터(같은 횟수끼리는 무작위), 같은 묶음은 다른 묶음을 한 번씩 낸 뒤에
      const order = shuffle(pool).sort((a, b) => (isHardCore(b) - isHardCore(a)) || famAsk(a) - famAsk(b) || qMeta(a.id).a - qMeta(b.id).a);
      const seenF = new Set();
      const first = [], later = [];
      order.forEach((q) => { if (seenF.has(q.fam)) later.push(q); else { seenF.add(q.fam); first.push(q); } });
      // 긴 Mass balance 세트는 LONG_GAP_HARD문항마다 하나씩만, 사이사이에(처음부터 긴 세트가 몰리지 않게)
      const all = first.concat(later);
      const n = Math.min(count, all.length);
      const longs = all.filter(isLongMB).slice(0, Math.ceil(n / LONG_GAP_HARD));
      const rest = all.filter((q) => !isLongMB(q));
      picked = spreadLong(rest, longs, n, LONG_GAP_HARD);
    } else if (mode === 'calcMix') {
      picked = composeCalcMix(pool, count);
    } else if (mode === 'finalSet') {
      picked = pool.slice(); // 고정 세트 전부(강의 주차 순으로 아래에서 정렬)
    } else if (count >= pool.length) {
      picked = pool.slice();
    } else {
      // 「완전 미출제」(모드 또는 전략 복습 0 %): 안 나온 문항이 충분하면 그 안에서만, 모자라면 전체에서 덜 나온 순으로 채운다
      const unseenOnly = mode === 'unseen' || (STRATEGIES[p.strategy] || {}).unseenOnly;
      const fresh = unseenOnly ? pool.filter((q) => !qMeta(q.id).a) : pool;
      const src = unseenOnly && fresh.length >= count ? fresh : pool;
      ({ picked, review } = compose(src, count, p.strategy, mode === 'final' ? { calcShare: FINAL_CALC_SHARE } : unseenOnly ? { noReview: true } : {}));
    }
    picked = (mode === 'review' || mode === 'final' || mode === 'hardCalc' || mode === 'calcMix') ? picked : orderPicked(picked, kind);
    return sessionFrom(mode, picked, { review, poolSize: pool.length });
  }

  // 고른 문항 목록으로 세션을 만든다(orders: 문항별 보기 순서를 정해 줄 때 — 공유 시험지)
  function sessionFrom(mode, picked, { review = new Set(), orders = null, poolSize = 0 } = {}) {
    const kind = MODES[mode].kind;
    const p = S.prefs;
    const covered = coveredConceptKeys();
    const newConcepts = [];
    const seenNew = new Set();
    picked.forEach((q) => q.ckeys.forEach((k) => {
      if (!covered.has(k) && !seenNew.has(k)) { seenNew.add(k); newConcepts.push(S.concepts.get(k).label); }
    }));
    const unitDist = {};
    const partDist = { 1: 0, 2: 0, 3: 0 };
    let totalPoints = 0;
    picked.forEach((q) => {
      unitDist[q.unit] = (unitDist[q.unit] || 0) + 1;
      partDist[q.part] += 1;
      totalPoints += pointsOf(q);
    });

    const items = picked.map((q, i) => ({
      id: q.id,
      order: isWritten(q) ? [] : (orders && orders[i] && orders[i].length ? orders[i].slice() : makeOrder(q, p.shuffleC)),
      pick: null,
      text: '',
      self: null,
      shown: false,
      isNew: !qMeta(q.id).a,
      review: review.has(q.id),
    }));
    const usedUnits = S.allUnits.map((u) => u.key).filter((k) => unitDist[k]);
    return {
      v: 2,
      mode,
      term: curTerm(),
      kind,
      strategy: p.strategy,
      units: usedUnits,
      items,
      idx: 0,
      createdAt: Date.now(),
      started: kind !== 'exam',
      startedAt: kind !== 'exam' ? Date.now() : 0,
      elapsedSec: 0,
      totalPoints,
      timeLimitSec: kind === 'exam' && p.timer ? Math.round(totalPoints * CONFIG.minutesPer100 * 60 / 100) : 0,
      report: {
        newCount: items.filter((it) => it.isNew).length,
        newConcepts,
        unitDist,
        partDist,
        reviewCount: items.filter((it) => it.review).length,
        poolSize,
      },
      finished: false,
    };
  }

  // ---------------------------------------------------------------- 채점/기록
  function recordAnswer(id, correct, ts) {
    const m = Object.assign({ a: 0, c: 0, last: 0 }, S.qstats[id]);
    m.a += 1;
    if (correct) m.c += 1;
    m.last = ts;
    S.qstats[id] = m;
    if (correct) delete S.wrong[id];
    else S.wrong[id] = { n: ((S.wrong[id] && S.wrong[id].n) || 0) + 1, last: ts };
  }
  // 이미 채점한 서술형의 ○/✗를 바꿀 때: 출제 횟수는 그대로, 정답 수·오답 노트만 고친다
  function regrade(id, correct, ts) {
    const m = Object.assign({ a: 1, c: 0, last: ts }, S.qstats[id]);
    m.c = Math.max(0, Math.min(m.a, m.c + (correct ? 1 : -1)));
    S.qstats[id] = m;
    if (correct) delete S.wrong[id];
    else S.wrong[id] = { n: ((S.wrong[id] && S.wrong[id].n) || 0) + 1, last: ts };
  }

  function isCorrect(item) {
    const q = S.qById.get(item.id);
    if (isWritten(q)) return item.self === true;
    return item.pick != null && item.pick === q.answer - 1;
  }
  // 학습 모드: 채점까지 끝났는지 / 시험 모드: 답을 적었는지
  function isDone(item) {
    const q = S.qById.get(item.id);
    return isWritten(q) ? item.self != null : item.pick != null;
  }
  function isAnswered(item) {
    const q = S.qById.get(item.id);
    return isWritten(q) ? hasText(item.text) : item.pick != null;
  }

  // 결과 요약(점수·파트별·단원별)을 세션 상태로부터 다시 계산한다
  function summarize(session) {
    const counted = session.kind === 'exam' ? session.items : session.items.filter(isDone);
    const byUnit = {};
    const byPart = {};
    let earned = 0, total = 0, correct = 0, pending = 0;
    counted.forEach((it) => {
      const q = S.qById.get(it.id);
      if (!q) return;
      const pts = pointsOf(q);
      total += pts;
      const bp = byPart[q.part] || (byPart[q.part] = { c: 0, t: 0, e: 0, p: 0 });
      bp.t += 1; bp.p += pts;
      const pend = isEssay(q) && it.self == null;
      if (pend) { pending += 1; return; }
      const ok = isCorrect(it);
      byUnit[q.unit] = byUnit[q.unit] || { c: 0, t: 0 };
      byUnit[q.unit].t += 1;
      if (ok) { byUnit[q.unit].c += 1; correct += 1; earned += pts; bp.c += 1; bp.e += pts; }
    });
    return { total: counted.length, correct, earned, points: total, pending, byUnit, byPart, score: pct(earned, total) };
  }

  function finishSession(opts = {}) {
    const s = S.session;
    if (!s) return;
    const now = Date.now();
    flushElapsed();
    if (s.kind === 'exam') {
      s.items.forEach((it) => {
        const q = S.qById.get(it.id);
        if (!q) return;
        if (isShort(q)) {
          it.self = autoGrade(q, it.text);
          recordAnswer(it.id, it.self, now);
        } else if (isEssay(q)) {
          if (!hasText(it.text)) { it.self = false; recordAnswer(it.id, false, now); }
        } else {
          recordAnswer(it.id, isCorrect(it), now);
        }
      });
    }
    const sum = summarize(s);
    const entry = {
      ts: now,
      mode: s.mode,
      term: s.term,
      units: s.units,
      total: sum.total,
      correct: sum.correct,
      score: sum.score,
      earned: sum.earned,
      points: sum.points,
      pending: sum.pending,
      durationSec: Math.round(s.kind === 'exam' ? s.elapsedSec : (now - s.startedAt) / 1000),
      newCount: s.report ? s.report.newCount : 0,
      byUnit: sum.byUnit,
      byPart: sum.byPart,
      auto: !!opts.auto,
      fset: typeof s.fset === 'number' ? s.fset : undefined,
    };
    s.finished = true;
    s.finishedAt = now;
    if (sum.total) {
      S.history.push(entry);
      if (S.history.length > CONFIG.historyLimit) S.history = S.history.slice(-CONFIG.historyLimit);
    }
    persist();
    store.del('active');
    S.result = { session: s, entry };
    saveResult();
    if (sum.total) archivePaper(s, entry);
    S.session = null;
    S.akFilter = 'all';
    go('result');
  }

  // 서술형 자가 채점(결과 화면) — 점수와 기록을 함께 고친다
  function gradeEssayInResult(i, val) {
    const r = S.result;
    if (!r) return;
    const it = r.session.items[i];
    const now = Date.now();
    if (it.self == null) recordAnswer(it.id, val, now);
    else if (it.self !== val) regrade(it.id, val, now);
    else return;
    it.self = val;
    const sum = summarize(r.session);
    Object.assign(r.entry, {
      correct: sum.correct, score: sum.score, earned: sum.earned, points: sum.points,
      pending: sum.pending, byUnit: sum.byUnit, byPart: sum.byPart, total: sum.total,
    });
    const h = S.history.find((x) => x.ts === r.entry.ts);
    if (h) Object.assign(h, r.entry);
    persist();
    saveResult();
    if (paperOf(r.entry.ts)) archivePaper(r.session, r.entry);
    const y = window.scrollY;
    renderResult();
    window.scrollTo(0, y);
  }

  function cumulativeByUnit() {
    const acc = {};
    S.history.forEach((h) => {
      Object.entries(h.byUnit || {}).forEach(([k, v]) => {
        acc[k] = acc[k] || { c: 0, t: 0 };
        acc[k].c += v.c;
        acc[k].t += v.t;
      });
    });
    return acc;
  }
  function cumulativeByPart() {
    const acc = {};
    S.history.forEach((h) => {
      Object.entries(h.byPart || {}).forEach(([k, v]) => {
        acc[k] = acc[k] || { c: 0, t: 0 };
        acc[k].c += v.c;
        acc[k].t += v.t;
      });
    });
    return acc;
  }

  // ---------------------------------------------------------------- 화면 전환
  function stopTimers() {
    if (S.timerId) { clearInterval(S.timerId); S.timerId = null; }
    if (S.observer) { S.observer.disconnect(); S.observer = null; }
  }

  function go(view, push = true) {
    if (S.view === 'exam') flushElapsed();
    stopTimers();
    if (!S.owner && !GUEST_VIEWS.has(view)) view = 'locked';
    S.view = view;
    if (push && view !== 'home') history.pushState({ view }, '');
    render();
    window.scrollTo(0, 0);
  }

  function render() {
    stopTimers();
    if (!S.owner && !GUEST_VIEWS.has(S.view)) S.view = 'locked';
    document.body.classList.toggle('is-guest', !S.owner);
    document.body.classList.toggle('is-exam', S.view === 'exam');
    switch (S.view) {
      case 'home': renderHome(); break;
      case 'coverage': renderCoverage(); break;
      case 'study': renderStudy(); break;
      case 'exam': renderExam(); break;
      case 'result': renderResult(); break;
      case 'history': renderHistory(); break;
      case 'print': renderPrint(); break;
      case 'shared': renderShared(); break;
      case 'locked': renderLocked(); break;
      case 'error': renderError(); break;
      default: break;
    }
  }

  function leaveSession() {
    if ((S.view === 'study' || S.view === 'exam') && S.session && !S.session.finished) {
      flushElapsed();
      saveActive();
      S.session = null;
    }
  }

  window.addEventListener('popstate', () => {
    if ((S.view === 'study' || S.view === 'exam') && S.session && !S.session.finished) {
      if (!confirm('풀이를 잠시 멈추고 처음 화면으로 갈까요?\n진행 상황은 저장되어 이어서 풀 수 있습니다.')) {
        history.pushState({ view: S.view }, '');
        return;
      }
      leaveSession();
    }
    go('home', false);
  });

  // ---------------------------------------------------------------- 홈
  // 긴 세트를 gap문항 묶음마다 하나씩, 묶음 가운데쯤에 끼운다(n문항)
  function spreadLong(rest, longs, n, gap) {
    const out = rest.slice(0, n - Math.min(longs.length, n));
    longs.slice(0, n).forEach((q, i) => out.splice(Math.min(out.length, i * gap + Math.floor(gap / 2)), 0, q));
    return out.slice(0, n);
  }
  // 「전범위 계산」(2026.10.20): 10문항마다 긴 Mass balance 세트 1개(슬라이드형부터), 나머지는 주제(해설서 절)마다 한 문제씩 돌아가며
  function composeCalcMix(pool, count) {
    const n = Math.min(count, pool.length);
    const famIn = new Set();
    const ids = new Set();
    const take = (q) => { famIn.add(q.fam); ids.add(q.id); return q; };
    const ok = (q) => !ids.has(q.id) && !famIn.has(q.fam);
    const longs = [];
    const nLong = Math.max(1, Math.round(n / LONG_PER_CALCMIX));
    for (let i = 0; i < nLong; i++) {
      const c = pool.filter((q) => isLongMB(q) && ok(q));
      const pref = c.filter((q) => (i === 0) === !!q.slide); // 첫 세트는 슬라이드형, 그다음은 상황형
      const f = freshest(shuffle(pref.length ? pref : c));
      if (!f.length) break;
      longs.push(take(f[0]));
    }
    const others = pool.filter((q) => !isLongMB(q));
    const topics = shuffle([...new Set(others.map((q) => q.kw || '기타'))])
      .sort((a, b) => Math.min(...others.filter((q) => (q.kw || '기타') === a).map(famAsk)) - Math.min(...others.filter((q) => (q.kw || '기타') === b).map(famAsk)));
    const rest = [];
    let added = true;
    while (rest.length < n - longs.length && added) {
      added = false;
      for (const t of topics) {
        if (rest.length >= n - longs.length) break;
        const f = freshest(shuffle(others.filter((q) => (q.kw || '기타') === t && ok(q))));
        if (f.length) { rest.push(take(f[0])); added = true; }
      }
    }
    rest.sort((a, b) => lecOf(a) - lecOf(b) || kwRank(a) - kwRank(b));
    return spreadLong(rest, longs, n, LONG_PER_CALCMIX);
  }

  function selectedUnitKeys() {
    const all = S.units.map((u) => u.key);
    const sel = S.prefs.unitsBy[curTerm()];
    return Array.isArray(sel) ? sel.filter((k) => all.includes(k)) : all;
  }

  const activePart = (q) => PARTS[q.part].ratio > 0;
  function poolFor(mode) {
    if (mode === 'mock') return S.units.flatMap((u) => u.questions).filter(activePart);
    if (mode === 'final') return S.units.filter((u) => FINAL_UNITS.includes(u.key)).flatMap((u) => u.questions).filter(activePart);
    if (mode === 'hardCalc') return S.units.flatMap((u) => u.questions).filter((q) => q.hard);
    if (mode === 'calcMix') return S.units.flatMap((u) => u.questions).filter((q) => q.style === 'calc');
    if (mode === 'finalSet') { const st = (S.finalSets || [])[finalSetIdx()]; return st ? st.ids.map((id) => S.qById.get(id)) : []; }
    if (mode === 'unseen') return S.units.flatMap((u) => u.questions).filter(activePart).filter((q) => !qMeta(q.id).a); // 한 번도 출제되지 않은 문항만
    if (mode === 'review') return wrongIdsInBank().map((id) => S.qById.get(id));
    const keys = selectedUnitKeys();
    return S.units.filter((u) => keys.includes(u.key)).flatMap((u) => u.questions).filter(activePart);
  }

  // 범위에 없는 PART 몫을 다른 PART로 넘긴 실제 구성(compose와 같은 규칙)
  function adjustedQuotas(pool, n) {
    const quota = partQuotas(n);
    const avail = { 1: 0, 2: 0, 3: 0 };
    pool.forEach((q) => { avail[q.part] += 1; });
    let spare = 0;
    [1, 2, 3].forEach((p) => { if (quota[p] > avail[p]) { spare += quota[p] - avail[p]; quota[p] = avail[p]; } });
    for (const p of [2, 1, 3]) {
      const add = Math.min(spare, avail[p] - quota[p]);
      if (add > 0) { quota[p] += add; spare -= add; }
    }
    return quota;
  }

  function estimatePoints(n) {
    const q = partQuotas(n);
    return q[1] * PARTS[1].points + q[2] * PARTS[2].points + q[3] * PARTS[3].points;
  }

  function renderHome() {
    const p = S.prefs;
    if (!MODES[p.mode] || p.mode === 'review' || !(TERM_MODES[curTerm()] || []).includes(p.mode)) p.mode = 'study';
    const mode = p.mode;
    const tcfg = termCfg();
    const tinfo = termInfo();
    const kind = MODES[mode].kind;
    const keys = selectedUnitKeys();
    const pool = poolFor(mode);
    const poolN = pool.length;
    const count = (p.count === 'all' || mode === 'finalSet') ? poolN : Math.min(p.count, poolN);
    const printUnseenN = poolFor(isFixedScope(mode) ? mode : 'study').filter((q) => !qMeta(q.id).a).length;
    const cov = coverageFor(pool);
    const wrongN = wrongIdsInBank().length;
    const active = store.get('active', null);
    const activeOk = active && active.v === 2 && Array.isArray(active.items) && active.items.length &&
      active.items.every((it) => S.qById.has(it.id));
    if (active && !activeOk) store.del('active');
    const last = store.get('result', null);
    const lastOk = last && last.session && last.entry && Array.isArray(last.session.items) &&
      last.session.items.every((it) => S.qById.has(it.id));
    const cum = cumulativeByUnit();
    const isMock = isFixedScope(mode);

    const unitRows = S.units.map((u) => {
      const checked = mode === 'final' ? FINAL_UNITS.includes(u.key) : (isMock || keys.includes(u.key)); // hardCalc는 전 단원의 고난도 세트
      const seenN = u.questions.filter((q) => qMeta(q.id).a).length;
      const c = cum[u.key];
      return `
        <label class="unit-item${isMock ? ' is-locked' : ''}">
          <input type="checkbox" data-action="unit" value="${esc(u.key)}" ${checked ? 'checked' : ''} ${isMock ? 'disabled' : ''}>
          <span class="unit-name">${esc(u.week)}<small>${esc(u.title)}</small></span>
          <span class="unit-meta">${u.questions.length}문항 · 출제 ${seenN}<br>${c && c.t ? `정답률 ${fmtNum(pct(c.c, c.t))}%` : '기록 없음'}</span>
        </label>`;
    }).join('');

    const countChips = COUNT_OPTIONS.filter((n) => n < poolN).map((n) => `
      <button type="button" class="chip" data-action="count" data-value="${n}" aria-pressed="${p.count === n}">${n}</button>`).join('') +
      `<button type="button" class="chip" data-action="count" data-value="all" aria-pressed="${p.count === 'all' || p.count >= poolN}">전체 ${poolN}</button>`;

    const setChips = (S.finalSets || []).map((st, i) => {
      const done = S.history.filter((h) => h.mode === 'finalSet' && h.fset === i);
      const best = done.length ? Math.max(...done.map((h) => h.score)) : null;
      return `<button type="button" class="chip chip-2line" data-action="fset" data-value="${i}" aria-pressed="${finalSetIdx() === i}">${i + 1}세트<small>${best == null ? '안 풂' : `최고 ${fmtNum(best)}점`}</small></button>`;
    }).join('');
    const estPts = estimatePoints(count);
    const minutes = Math.round(estPts * CONFIG.minutesPer100 / 100);
    const quota = adjustedQuotas(pool, count);
    const summary = poolN
      ? `${tinfo.label ? `${tinfo.label} · ` : ''}${modeText(mode).label}${mode === 'finalSet' ? ` ${finalSetIdx() + 1}세트` : ''} · ${count}문항${kind === 'exam' ? ` · 약 ${estPts}점${p.timer ? ` · 약 ${minutes}분` : ''}` : ''} · ${mode === 'unseen' ? `미출제 ${poolN}문항 중에서 · 복습 없음` : mode === 'finalSet' ? '키워드 42개 · 주차별 계산 · Mass balance 포함' : `${STRATEGIES[p.strategy].label}(${STRATEGIES[p.strategy].desc})`}`
      : (mode === 'unseen' ? '모든 문항을 한 번 이상 풀었습니다 — 다른 모드를 고르세요' : '범위를 하나 이상 선택하세요');

    $view.innerHTML = `
      <div class="wrap">
        <section class="hero">
          <h1>복습 문제집</h1>
          <p>강의 교안·녹음·단권화노트를 바탕으로 만든 문항입니다. 실제 시험 형식(객관식 4지선다 + 단답형, 50문항 · 90분)에 맞춰 용어·개념 확인(PART I), 개념 구분과 원리 이해(PART II), 단답형(PART III)을 연습하세요.</p>
        </section>

        ${S.terms.length > 1 ? `
        <section class="card">
          <div class="card-head"><h2>시험 범위</h2><span class="muted small">${esc(tinfo.desc)}</span></div>
          <div class="chip-row" role="group" aria-label="시험 범위">
            ${S.terms.map((t) => {
              const n = S.allUnits.filter((u) => u.term === t.key).reduce((a, u) => a + u.questions.length, 0);
              return `<button type="button" class="chip chip-2line" data-action="term" data-value="${esc(t.key)}" aria-pressed="${curTerm() === t.key}">${esc(t.label || t.key)}<small>${n}문항</small></button>`;
            }).join('')}
          </div>
        </section>` : ''}

        ${inAppNoticeHTML('인쇄·PDF 저장')}
        ${S.warnings.length ? `
        <details class="notice warnings">
          <summary>⚠️ 문제 파일 확인 필요 (${S.warnings.length}건)</summary>
          <ul>${S.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
        </details>` : ''}

        ${activeOk ? `
        <div class="resume">
          <p>진행 중인 ${esc(MODES[active.mode] ? modeLabelFor(active.mode, active.term) : '풀이')}가 있습니다
            (${active.items.filter((it) => (active.kind === 'exam' ? isAnswered(it) : isDone(it))).length} / ${active.items.length} 답함${active.kind === 'exam' && active.timeLimitSec ? ` · 남은 시간 ${fmtDur(active.timeLimitSec - (active.elapsedSec || 0))}` : ''})</p>
          <div class="btn-row">
            <button class="btn btn-primary" type="button" data-action="resume">이어서 풀기</button>
            <button class="btn btn-ghost" type="button" data-action="discard">버리기</button>
          </div>
        </div>` : ''}

        ${lastOk ? `
        <div class="last-result">
          <span>📋 지난 결과 · ${esc(MODES[last.entry.mode] ? modeLabelFor(last.entry.mode, last.entry.term) : '')} ${fmtNum(last.entry.score)}점${last.entry.pending ? ` · 서술형 채점 대기 ${last.entry.pending}` : ''}</span>
          <button class="btn" type="button" data-action="last-result">채점지 보기</button>
        </div>` : ''}

        <section class="card">
          <div class="card-head"><h2>1. 모드 선택</h2></div>
          <div class="mode-grid" role="group" aria-label="모드">
            ${(TERM_MODES[curTerm()] || TERM_MODES.mid).filter((m) => m !== 'calcMix' || S.units.some((u) => u.questions.some((q) => q.style === 'calc'))).map((m) => `
              <button type="button" class="mode-card" data-action="mode" data-value="${m}" aria-pressed="${mode === m}">
                <span class="mode-icon" aria-hidden="true">${MODES[m].icon}</span>
                <span class="mode-name">${modeText(m).label}</span>
                <span class="mode-desc">${modeText(m).desc}</span>
              </button>`).join('')}
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2>2. 범위 선택</h2>
            <span class="muted small">${mode === 'finalSet' ? '엄선 세트 문항 자동 선택' : mode === 'final' ? '기출 문항 자동 선택' : mode === 'hardCalc' ? '전범위 고난도 계산 세트만' : mode === 'calcMix' ? '전범위 계산 문항' : mode === 'unseen' ? `전범위 미출제 ${poolN}문항` : isMock ? '전범위 자동 포함' : `${keys.length} / ${S.units.length} ${tcfg.unitWord}`}</span>
          </div>
          <div class="unit-list">${unitRows}</div>
          ${isMock ? '' : `
          <div class="unit-tools">
            <button type="button" class="chip" data-action="units-all">전체 선택</button>
            <button type="button" class="chip" data-action="units-none">선택 해제</button>
            ${S.units.length > 1 ? S.units.map((u) => `<button type="button" class="chip" data-action="units-only" data-value="${esc(u.key)}" aria-pressed="${keys.length === 1 && keys[0] === u.key}">${esc(u.week)}만</button>`).join('') : ''}
          </div>`}
          <div class="coverage" style="margin-top:14px">
            <div class="cov-line"><span>출제된 문항</span><b>${cov.served} / ${cov.total}</b></div>
            <div class="coverage-bar" role="img" aria-label="문항 출제 비율 ${fmtNum(pct(cov.served, cov.total))}%"><span style="width:${pct(cov.served, cov.total)}%"></span></div>
            <div class="cov-line"><span>다룬 개념</span><b>${cov.conceptCovered} / ${cov.conceptTotal}</b></div>
            <div class="coverage-bar" role="img" aria-label="개념 출제 비율 ${fmtNum(pct(cov.conceptCovered, cov.conceptTotal))}%"><span style="width:${pct(cov.conceptCovered, cov.conceptTotal)}%"></span></div>
            <p class="muted small" style="margin:6px 0 0">${cov.total ? `지금 ${cov.round}바퀴째 — 이번 바퀴에 아직 안 나온 문항 ${cov.leftInRound}개. 범위의 모든 문항이 한 번씩 나오기 전에는 같은 문항을 다시 내지 않습니다(복습 칸 제외).` : ''}</p>
            <button type="button" class="btn btn-block" data-action="coverage" style="margin-top:10px">🗺 출제 현황 · 안 다룬 개념 ${cov.uncovered.length}개 보기</button>
            ${hasRecords() ? '<button type="button" class="btn btn-ghost btn-block" data-action="reset" data-what="all" style="margin-top:6px">↺ 풀이 기록 초기화 (처음 상태로)</button>' : ''}
          </div>
        </section>

        <section class="card">
          <div class="card-head"><h2>3. ${mode === 'finalSet' ? '세트 선택' : '문제 수'}</h2><span class="muted small">${mode === 'finalSet' ? '세트마다 50문항' : `선택 범위 ${poolN}문항`}</span></div>
          <div class="chip-row" role="group" aria-label="${mode === 'finalSet' ? '세트' : '문제 수'}">${mode === 'finalSet' ? (setChips || '<span class="muted">세트 파일이 없습니다.</span>') : poolN ? countChips : '<span class="muted">선택된 범위에 문항이 없습니다.</span>'}</div>
          ${poolN ? `<p class="muted small" style="margin:10px 0 0">구성: PART I ${quota[1]} · II ${quota[2]}문항${quota[3] ? ` · III ${quota[3]}` : ''}${kind === 'exam' ? ` → 약 ${estPts}점, ${p.timer ? `제한 ${minutes}분 (100점 = 90분)` : '시간 제한 없음'}` : ''}</p>` : ''}
        </section>

        <section class="card">
          <div class="card-head"><h2>4. 출제 전략</h2></div>
          <div class="chip-row" role="group" aria-label="출제 전략">
            ${Object.entries(STRATEGIES).map(([k, v]) => `
              <button type="button" class="chip chip-2line" data-action="strategy" data-value="${k}" aria-pressed="${p.strategy === k}">${v.label}<small>${v.desc}</small></button>`).join('')}
          </div>
          <p class="muted small" style="margin:10px 0 0">복습 칸은 오답 노트·정답률 낮은 문항에서 채우고, 나머지는 아직 안 나온 문항(처음 다루는 개념 우선)으로 새로 구성합니다. 「완전 미출제」는 복습 없이 한 번도 안 나온 문항으로만 만듭니다(모자라면 덜 나온 문항으로 채움).</p>
        </section>

        <section class="card">
          <div class="card-head"><h2>5. 옵션</h2></div>
          ${switchRow('shuffleQ', '문제 순서 섞기', kind === 'exam' ? 'PART 안에서 순서를 섞음' : '매번 다른 순서로 출제')}
          ${switchRow('shuffleC', '보기 순서 섞기', '보기를 섞어도 정답 판정은 정확히 유지')}
          ${kind === 'exam' ? switchRow('timer', '제한 시간', '100점 = 90분 비율, 시간이 끝나면 자동 제출') : ''}
        </section>

        <section class="card">
          <div class="card-head"><h2>오답 노트</h2><span class="muted small">${wrongN}문항</span></div>
          <p class="muted small" style="margin:0 0 12px">틀린 문제는 자동으로 저장되고, 다시 맞히면 오답 노트에서 빠집니다.</p>
          <button class="btn btn-block" type="button" data-action="review" ${wrongN ? '' : 'disabled'}>🔁 오답만 다시 풀기 (${wrongN})</button>
        </section>

        <section class="card">
          <div class="card-head"><h2>🖨 인쇄·공유용 시험지</h2></div>
          <p class="muted small" style="margin:0 0 12px">위에서 고른 범위·문제 수로 시험지를 만들어 <b>인쇄(PDF 저장)</b>하거나, <b>링크</b>를 보내 다른 사람이 같은 시험지를 풀게 합니다. 답안지(OMR)·정답표·해설을 함께 붙일 수 있고, 만들기만 해서는 내 기록에 남지 않습니다.</p>
          ${mode === 'finalSet' ? '' : switchRow('printUnseen', '미출제 문항만', `내가 한 번도 안 푼 문항으로만 만듭니다 — 지금 범위에 ${printUnseenN}문항${printUnseenN < count ? '(모자라면 덜 나온 문항으로 채움)' : ''}`)}
          <div class="btn-row">
            <button class="btn btn-block" type="button" data-action="make-print" ${poolN ? '' : 'disabled'}>🖨 인쇄·공유용 시험지 만들기 (${count}문항${p.printUnseen && mode !== 'finalSet' ? ' · 미출제' : ''})</button>
            ${store.get('print', null) ? '<button class="btn btn-ghost btn-block" type="button" data-action="open-print">지난 인쇄용 시험지 다시 보기</button>' : ''}
          </div>
        </section>

        <div class="start-bar">
          <p class="start-summary">${esc(summary)}</p>
          <button class="btn btn-primary btn-block" type="button" data-action="start" ${poolN ? '' : 'disabled'}>${kind === 'exam' ? '시험지 만들기' : '시작하기'}</button>
        </div>
      </div>`;
  }

  function switchRow(key, label, hint) {
    const id = `opt-${key}`;
    return `
      <div class="option-row">
        <label for="${id}">${esc(label)}<span class="hint">${esc(hint)}</span></label>
        <span class="switch"><input type="checkbox" id="${id}" data-action="opt" data-key="${key}" ${S.prefs[key] ? 'checked' : ''}><span></span></span>
      </div>`;
  }

  function startSession(mode) {
    if (!S.owner) return;
    const pool = poolFor(mode);
    if (!pool.length) return;
    const count = (mode === 'review' || mode === 'finalSet') ? pool.length
      : (S.prefs.count === 'all' ? pool.length : Math.min(S.prefs.count, pool.length));
    store.del('active');
    S.session = buildSession(mode, pool, count);
    if (mode === 'finalSet') S.session.fset = finalSetIdx();
    saveActive();
    go(S.session.kind === 'exam' ? 'exam' : 'study');
  }

  // ---------------------------------------------------------------- 출제 현황 화면
  function renderCoverage() {
    const mode = S.prefs.mode;
    const scopeKeys = (mode === 'mock' || mode === 'finalSet' || mode === 'hardCalc' || mode === 'calcMix' || mode === 'unseen') ? S.units.map((u) => u.key)
      : mode === 'final' ? S.units.map((u) => u.key).filter((k) => FINAL_UNITS.includes(k)) : selectedUnitKeys();
    const covered = coveredConceptKeys();
    const pool = S.units.filter((u) => scopeKeys.includes(u.key)).flatMap((u) => u.questions);
    const all = coverageFor(pool);
    const rows = S.units.filter((u) => scopeKeys.includes(u.key)).map((u) => {
      const c = coverageFor(u.questions);
      const keys = new Set();
      u.questions.forEach((q) => q.ckeys.forEach((k) => keys.add(k)));
      const unc = [...keys].filter((k) => !covered.has(k)).map((k) => S.concepts.get(k).label)
        .sort((a, b) => a.localeCompare(b, 'ko'));
      const byPart = [1, 2, 3].map((pp) => {
        const list = u.questions.filter((q) => q.part === pp);
        return `${PARTS[pp].roman} ${list.filter((q) => qMeta(q.id).a).length}/${list.length}`;
      }).join(' · ');
      return `
        <details class="cov-unit" ${unc.length && unc.length < 40 ? 'open' : ''}>
          <summary>
            <span class="cov-unit-name"><b>${esc(u.week)}</b> ${esc(u.title)}</span>
            <span class="cov-unit-meta">문항 ${c.served}/${c.total} · 개념 ${c.conceptCovered}/${c.conceptTotal}</span>
          </summary>
          <p class="muted small" style="margin:6px 0">PART별 출제 ${byPart} · ${c.round}바퀴째(남은 ${c.leftInRound})</p>
          ${unc.length ? `<div class="concept-chips">${unc.map((l) => `<span class="cchip">${esc(l)}</span>`).join('')}</div>`
            : '<p class="empty" style="padding:8px 0">이 단원의 개념을 모두 다뤘습니다.</p>'}
        </details>`;
    }).join('');
    $view.innerHTML = `
      <div class="wrap">
        <section class="card">
          <h2>출제 현황</h2>
          <p class="muted small" style="margin-top:0">범위: ${mode === 'mock' ? '전범위' : mode === 'final' ? '작년 중간고사 기출' : esc(scopeKeys.map(unitLabel).join(', ') || '선택 없음')}</p>
          <div class="stat-tiles">
            <div class="stat-tile"><div class="stat-label">출제된 문항</div><div class="stat-value">${all.served}<small> / ${all.total}</small></div></div>
            <div class="stat-tile"><div class="stat-label">다룬 개념</div><div class="stat-value">${all.conceptCovered}<small> / ${all.conceptTotal}</small></div></div>
            <div class="stat-tile"><div class="stat-label">현재 바퀴</div><div class="stat-value">${all.round}<small>바퀴</small></div></div>
          </div>
          <p class="muted small" style="margin:12px 0 0">아래는 <b>아직 한 번도 출제되지 않은 개념</b>입니다. 다음 시험지는 이 개념을 담은 문항에 가점을 주어 먼저 구성합니다.</p>
        </section>
        <section class="card">
          <h2>단원별 안 다룬 개념</h2>
          ${rows || '<p class="empty">범위를 선택하세요.</p>'}
        </section>
        <div class="btn-row"><button class="btn btn-block" type="button" data-action="home">처음으로</button></div>
      </div>`;
  }

  // ---------------------------------------------------------------- 공통 조각
  function boxHTML(q) {
    // 그림 문항(기출의 센서·그래프 등): "image": "img/past/…png" 또는 배열
    const imgs = (q.images || []).map((src) => `<figure class="qimg"><img src="${esc(src)}" alt="문항 그림"></figure>`).join('');
    if (!q.box || !q.box.length) return imgs;
    return `${imgs}<div class="qbox"><span class="qbox-title">&lt;보 기&gt;</span>${q.box.map((b) => `<p${BOX_LABEL.test(b) ? ' class="hang"' : ''}>${rich(b)}</p>`).join('')}</div>`;
  }
  function tagsHTML(q, item) {
    const u = unitOf(q.unit);
    return `
      <span class="tag ${q.past ? 'tag-past' : 'tag-expect'}">${originLabel(q)}</span>
      <span class="tag tag-unit">${esc(u ? u.week : q.unit)}</span>
      <span class="tag">PART ${PARTS[q.part].roman}</span>
      ${q.type ? `<span class="tag">${esc(q.type)}</span>` : ''}
      ${item && item.isNew ? '<span class="tag tag-new">미출제</span>' : ''}
      ${item && item.review ? '<span class="tag tag-review">복습</span>' : ''}`;
  }
  // 섞인 표시 순서 기준으로 보기별 해설을 만든다
  function notesHTML(q, item) {
    if (!q.notes) return '';
    return `<ul class="notes">${item.order.map((orig, disp) => `
      <li class="${orig === q.answer - 1 ? 'is-answer' : ''}"><span class="nnum">${CIRCLED[disp]}</span><span>${rich(scrubText(q.notes[orig]))}</span></li>`).join('')}</ul>`;
  }
  const dispOf = (item, orig) => item.order.indexOf(orig);
  // 주인 화면 해설: 오답 때 펼쳐 볼 자료집 소제목·쪽과 교과서판 단권화노트 절·쪽(사용자 요청, 2026.12.14). 공유·인쇄에는 내보내지 않는다.
  function refHTML(q) {
    if (originHidden() || !q.ref || !(q.ref.book.length || q.ref.note.length)) return '';
    const line = (label, xs) => (xs.length ? `<p class="ref-line"><b>${label}</b><span>${xs.map(esc).join('<br>')}</span></p>` : '');
    return `<div class="ref-box">${line('📘 자료집', q.ref.book)}${line('📗 단권화노트', q.ref.note.map((n) => n.replace(' 노트 ', ' 교과서판 ')))}</div>`;
  }
  function sourceHTML(q) {
    return refHTML(q) + (sourceOf(q) ? `<p class="source"><b>📄 ${q.ref && !originHidden() ? '출제 근거' : '출처'}</b><span>${esc(sourceOf(q))}</span></p>` : '');
  }
  function shortAnswerHTML(q, it, { mine = true } = {}) {
    const seen = new Set([normAns(q.answers[0])]);
    const others = q.answers.slice(1).filter((a) => { const k = normAns(a); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3);
    return `
      <div class="short-key">
        ${mine ? `<p class="short-mine"><span class="ma-title">내 답</span> ${shortTextHTML(q, it && it.text)}</p>` : ''}
        <p class="short-ans"><span class="ma-title">정답</span> <b>${esc(q.answers[0])}</b>${others.length ? ` <span class="muted small">(${others.map(esc).join(' · ')}도 정답)</span>` : ''}</p>
      </div>`;
  }
  function modelAnswerHTML(q) {
    return `
      <div class="model-answer">
        <p class="ma-title">모범답안</p>
        <p>${rich(q.modelAnswer)}</p>
        ${q.keywords.length ? `<p class="ma-title">채점 요소 (핵심어)</p><ul class="kw">${q.keywords.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}
      </div>`;
  }

  // ---------------------------------------------------------------- 학습 모드
  function renderStudy() {
    const s = S.session;
    if (!s) { go('home', false); return; }
    const item = s.items[s.idx];
    const q = S.qById.get(item.id);
    const n = s.items.length;
    const done = isDone(item);
    const answered = s.items.filter(isDone).length;
    const correctN = s.items.filter((it) => isDone(it) && isCorrect(it)).length;
    const last = s.idx === n - 1;
    let body;

    if (isShort(q)) {
      const ok = done && isCorrect(item);
      body = `
        <form class="short-form" data-action="short-form">
          ${shortInputsHTML(q, item.text, 'name="ans"', { readonly: done, placeholder: q.num != null ? '숫자로 쓰세요 (단위는 써도 되고 안 써도 됨)' : '답을 쓰세요 (영어·우리말 모두 정답)' })}
          ${done ? '' : '<button class="btn btn-primary" type="submit">확인</button>'}
        </form>
        ${done ? '' : '<button class="btn btn-ghost btn-block" type="button" data-action="short-giveup" style="margin-top:8px">모르겠어요 — 정답 보기</button>'}
        ${done ? `
        <section class="feedback ${ok ? 'ok' : 'bad'}" aria-live="polite">
          <p class="fb-title">${ok ? '✓ 정답입니다' : '✗ 오답입니다'}</p>
          ${shortAnswerHTML(q, item)}
          <p class="fb-exp">${rich(expOf(q))}</p>
          ${sourceHTML(q)}
          <div class="self-grade">
            <span>자동 채점 결과 (뜻이 같은데 틀림으로 나왔다면 바꾸세요)</span>
            <div class="btn-row">
              <button type="button" class="btn grade-o" data-action="study-grade" data-value="1" aria-pressed="${item.self === true}">○ 맞음</button>
              <button type="button" class="btn grade-x" data-action="study-grade" data-value="0" aria-pressed="${item.self === false}">✗ 틀림</button>
            </div>
          </div>
        </section>` : ''}`;
    } else if (isEssay(q)) {
      body = `
        <textarea class="essay-input" data-action="study-essay" rows="6" placeholder="답안을 적어 보세요 (적지 않고 모범답안을 봐도 됩니다)" ${item.shown ? 'readonly' : ''}>${esc(item.text)}</textarea>
        ${item.shown ? `
          <section class="feedback ${done ? (item.self ? 'ok' : 'bad') : ''}" aria-live="polite">
            ${modelAnswerHTML(q)}
            <p class="fb-exp">${rich(expOf(q))}</p>
            ${sourceHTML(q)}
            <div class="self-grade">
              <span>내 답안을 모범답안과 비교해 채점하세요</span>
              <div class="btn-row">
                <button type="button" class="btn grade-o" data-action="study-grade" data-value="1" aria-pressed="${item.self === true}">○ 맞음</button>
                <button type="button" class="btn grade-x" data-action="study-grade" data-value="0" aria-pressed="${item.self === false}">✗ 틀림</button>
              </div>
            </div>
          </section>` : `<button class="btn btn-block" type="button" data-action="show-model" style="margin-top:10px">모범답안과 비교하기</button>`}`;
    } else {
      const ansDisp = dispOf(item, q.answer - 1);
      const ok = done && isCorrect(item);
      const choices = item.order.map((orig, disp) => {
        let cls = '';
        let flag = '';
        if (done) {
          if (orig === q.answer - 1) { cls = 'is-correct'; flag = '<span class="cflag">✓ 정답</span>'; }
          else if (orig === item.pick) { cls = 'is-wrong'; flag = '<span class="cflag">✗ 내 답</span>'; }
          else cls = 'is-dim';
        }
        return `
          <li><button type="button" class="choice ${cls}" data-action="pick" data-disp="${disp}" ${done ? 'disabled' : ''}
               aria-label="${disp + 1}번 보기">
            <span class="cnum" aria-hidden="true">${CIRCLED[disp]}</span>
            <span class="ctext">${rich(q.choices[orig])}${flag}</span>
          </button></li>`;
      }).join('');
      body = `
        <ol class="choices">${choices}</ol>
        ${done ? `
        <section class="feedback ${ok ? 'ok' : 'bad'}" aria-live="polite">
          <p class="fb-title">${ok ? '✓ 정답입니다' : `✗ 오답입니다 — 정답은 ${CIRCLED[ansDisp]}`}</p>
          <p class="fb-exp">${rich(expOf(q))}</p>
          ${notesHTML(q, item)}
          ${sourceHTML(q)}
        </section>` : ''}`;
    }

    $view.innerHTML = `
      <div class="progress-head">
        <div class="progress-inner">
          <div class="pbar" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${answered}" aria-label="진행률">
            <span style="width:${(answered / n) * 100}%"></span>
          </div>
          <div class="prow">
            <span class="pcount">${s.idx + 1} <small>/ ${n}</small></span>
            <span class="pstat">정답 ${correctN} · 오답 ${answered - correctN}</span>
            <span class="ptools"><button class="btn" type="button" data-action="quit">그만하기</button></span>
          </div>
        </div>
      </div>
      <div class="wrap">
        <article class="qcard card">
          <div class="qmeta">${tagsHTML(q, item)}</div>
          <h2 class="qstem"><span class="qnum">${s.idx + 1}.</span>${rich(q.question)}</h2>
          ${boxHTML(q)}
          ${body}
        </article>
        <div class="study-actions">
          ${done ? `<button class="btn btn-primary btn-block" type="button" data-action="next">${last ? '결과 보기' : '다음 문제 →'}</button>` : ''}
          ${s.idx > 0 ? `<button class="btn btn-ghost btn-block" type="button" data-action="prev" style="margin-top:8px">← 이전 문제 보기</button>` : ''}
          ${isEssay(q) ? '' : (isShort(q) ? '<p class="kbd-hint">Enter로 확인 · 다시 Enter로 다음</p>' : `<p class="kbd-hint">PC: 숫자키 1–${item.order.length}로 선택, Enter로 다음</p>`)}
        </div>
      </div>`;
    if (done || item.shown) {
      const fb = $view.querySelector('.feedback');
      if (fb && fb.getBoundingClientRect().top > window.innerHeight * 0.75) fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    if (isShort(q) && !done && window.matchMedia('(hover: hover)').matches) {
      const inp = $view.querySelector('.short-input');
      if (inp) inp.focus({ preventScroll: true });
    }
  }

  // 학습 모드 단답형: 확인(빈 답은 '모르겠어요'로만 넘긴다)
  function studyShort(text, giveUp = false) {
    const s = S.session;
    const item = s.items[s.idx];
    if (isDone(item)) { studyNext(); return; }
    const t = String(text || '').slice(0, 400);
    if (!giveUp && !hasText(t)) { toast('답을 쓰거나 「모르겠어요」를 누르세요'); return; }
    const q = S.qById.get(item.id);
    item.text = giveUp ? '' : t;
    item.self = giveUp ? false : autoGrade(q, t);
    recordAnswer(item.id, item.self, Date.now());
    persist();
    saveActive();
    renderStudy();
  }

  function studyPick(disp) {
    const s = S.session;
    const item = s.items[s.idx];
    if (item.pick != null) return;
    item.pick = item.order[disp];
    recordAnswer(item.id, isCorrect(item), Date.now());
    persist();
    saveActive();
    renderStudy();
  }

  function studyGrade(val) {
    const s = S.session;
    const item = s.items[s.idx];
    const now = Date.now();
    if (item.self == null) recordAnswer(item.id, val, now);
    else if (item.self !== val) regrade(item.id, val, now);
    item.self = val;
    persist();
    saveActive();
    renderStudy();
  }

  function studyNext() {
    const s = S.session;
    if (!isDone(s.items[s.idx])) return;
    if (s.idx >= s.items.length - 1) { finishSession(); return; }
    s.idx += 1;
    saveActive();
    renderStudy();
    window.scrollTo(0, 0);
  }

  // ---------------------------------------------------------------- 시험 모드
  function examTitle(mode, title, term) {
    if (title) return `${esc(title)} / Practice Exam`;
    if (mode === 'shared') return '공유 시험지 / Shared Exam';
    if (mode === 'final') return '작년 2학기 중간고사 기출 / Past Exam';
    if (term === 'fin') return mode === 'mock' ? '기말 전범위 모의고사 / Final-Term Mock Exam' : '기말 실전 평가 / Final-Term Practice Exam';
    return mode === 'mock' ? '전범위 모의고사 / Full-Range Mock Exam' : '실전 평가 / Practice Exam';
  }
  // 기록·채점지에 쓰는 모드 이름(학기 범위 표시)
  const modeLabelFor = (mode, term) => {
    if (!MODES[mode]) return mode;
    const t = S.terms.find((x) => x.key === term);
    const label = Object.assign({}, MODES[mode], (TERM_MODE_TEXT[term] || {})[mode] || {}).label;
    return t && t.label && S.terms.length > 1 && mode !== 'shared' && mode !== 'review' ? `${t.label} ${label}` : label;
  };
  function partGroups(session) {
    const groups = { 1: [], 2: [], 3: [] };
    session.items.forEach((it, i) => {
      const q = S.qById.get(it.id);
      if (q) groups[PAPER_WEEK_ORDER ? 1 : q.part].push({ it, i, q });
    });
    groups[1].flat = PAPER_WEEK_ORDER;
    return groups;
  }
  function partTitleHTML(p, list, graded) {
    if (!list.length) return '';
    if (list.flat) {
      const pts0 = list.reduce((a, { q }) => a + pointsOf(q), 0);
      const nShort = list.filter(({ q }) => isShort(q)).length;
      const earned0 = graded ? list.reduce((a, { it, q }) => a + (isCorrect(it) ? pointsOf(q) : 0), 0) : 0;
      return `<h3 class="part-title">객관식(4지선다) ${list.length - nShort} · 단답형 ${nShort} <span class="part-pts">(${list.length}문항 = ${pts0}점)</span>${graded ? `<span class="part-score">${earned0} / ${pts0}점</span>` : ''}</h3>
      <p class="part-note">실제 시험처럼 강의 주차 순서(2주차 → 7주차)로 문항을 배치했다.</p>`;
    }
    const mc = list.filter(({ q }) => !isEssay(q));
    const es = list.filter(({ q }) => isEssay(q));
    const pts = list.reduce((a, { q }) => a + pointsOf(q), 0);
    const parts = [];
    if (mc.length) parts.push(`${mc.length} × ${PARTS[p].points}`);
    if (es.length) parts.push(`서술 ${es.length} × ${ESSAY_POINTS}`);
    let gradeTxt = '';
    if (graded) {
      const earned = list.reduce((a, { it, q }) => a + (isCorrect(it) ? pointsOf(q) : 0), 0);
      gradeTxt = `<span class="part-score">${earned} / ${pts}점</span>`;
    }
    return `<h3 class="part-title">PART ${PARTS[p].roman}. ${PARTS[p].name} <span class="part-pts">(${parts.join(' + ')} = ${pts}점)</span>${gradeTxt}</h3>
      <p class="part-note">${esc(PARTS[p].note)}</p>`;
  }
  function paperHeadHTML(s, scoreHTML, blank = false) {
    const n = s.items.length;
    const minutes = Math.round(s.timeLimitSec / 60);
    return `
      <header class="paper-head">
        <p class="paper-course">${esc(CONFIG.course)} <span style="font-weight:600">${esc(CONFIG.courseEn)}</span></p>
        <p class="paper-title">${examTitle(s.mode, s.title, s.term)}</p>
        <p class="paper-info">${esc(scopeLabels(s.units).join(' · '))} &nbsp;|&nbsp; ${s.timeLimitSec ? `Time: ${minutes}분 &nbsp;|&nbsp; ` : ''}${n}문항 &nbsp;|&nbsp; ${s.totalPoints}점</p>
        <table class="paper-id">
          <tr>
            <th scope="row">이름</th><td>${blank ? '&nbsp;' : `<input type="text" data-action="name" value="${esc(S.prefs.name)}" aria-label="이름" autocomplete="name">`}</td>
            <th scope="row">응시일</th><td>${blank ? '&nbsp;' : fmtDate(s.startedAt || s.createdAt, false)}</td>
            <th scope="row">점수</th><td class="score-cell">${scoreHTML || '&nbsp;'}</td>
          </tr>
        </table>
      </header>`;
  }

  function reportHTML(s) {
    const r = s.report;
    const units = s.units.filter((k) => !(originHidden() && PAST_RE.test(unitLabel(k)))).map((k) => `<tr><th scope="row">${esc(unitLabel(k))}</th><td>${r.unitDist[k]}문항</td><td class="num">${fmtNum(pct(r.unitDist[k], s.items.length))}%</td></tr>`).join('');
    const shown = r.newConcepts.slice(0, 18);
    return `
      <section class="report">
        <h3>출제 리포트</h3>
        <div class="report-grid">
          <div class="report-tile"><span>새 문항(미출제)</span><b>${r.newCount}<small> / ${s.items.length}</small></b></div>
          <div class="report-tile"><span>처음 다루는 개념</span><b>${r.newConcepts.length}<small>개</small></b></div>
          <div class="report-tile"><span>복습 문항</span><b>${r.reviewCount}<small>개 · ${esc(STRATEGIES[s.strategy] ? STRATEGIES[s.strategy].label : '')}</small></b></div>
        </div>
        ${shown.length ? `<p class="report-label">처음 다루는 개념</p><div class="concept-chips">${shown.map((l) => `<span class="cchip">${esc(l)}</span>`).join('')}${r.newConcepts.length > shown.length ? `<span class="cchip more">외 ${r.newConcepts.length - shown.length}개</span>` : ''}</div>` : ''}
        <div class="report-cols">
          <div>
            <p class="report-label">주차 배분</p>
            <table class="data mini"><tbody>${units}</tbody></table>
          </div>
          <div>
            <p class="report-label">PART 구성</p>
            <table class="data mini"><tbody>${[1, 2, 3].filter((p) => r.partDist[p]).map((p) => `<tr><th scope="row">PART ${PARTS[p].roman}</th><td>${r.partDist[p]}문항</td><td class="num">${fmtNum(pct(r.partDist[p], s.items.length))}%</td></tr>`).join('')}</tbody></table>
          </div>
        </div>
      </section>`;
  }

  function renderCover() {
    const s = S.session;
    const minutes = Math.round(s.timeLimitSec / 60);
    $view.innerHTML = `
      <div class="wrap-wide">
        <article class="paper cover" aria-label="시험지 표지">
          ${paperHeadHTML(s, '')}
          <div class="paper-inst">
            <p><b>Instructions</b></p>
            <ul>
              <li>객관식(4지선다)은 가장 적절한 답 하나를 고르시오. 시험지의 보기를 누르면 <span class="pen-blue">파란 펜</span>으로 표시되고 답안지(OMR)에 바로 옮겨집니다.</li>
              <li>단답형은 답을 칸에 쓰시오. 영어·우리말 어느 쪽도 정답이며 띄어쓰기·대소문자는 보지 않습니다(자동 채점, 결과 화면에서 바꿀 수 있음).</li>
              <li>배점: PART I 문항당 ${PARTS[1].points}점 · PART II ${PARTS[2].points}점${s.report && s.report.partDist[3] ? ` · PART III(단답형) ${PARTS[3].points}점` : ''}${s.items.some((it) => isEssay(S.qById.get(it.id))) ? ` · 서술형 ${ESSAY_POINTS}점` : ''}. 총 ${s.totalPoints}점${s.timeLimitSec ? `, 제한 시간 ${minutes}분(100점 = 90분). 시간이 끝나면 자동 제출됩니다` : ''}.</li>
              <li>짝짓기 문항은 네 쌍이 모두 맞아야 정답입니다.</li>
              <li>창을 닫아도 처음 화면의 「이어서 풀기」로 남은 시간 그대로 이어 풀 수 있습니다.</li>
            </ul>
          </div>
          ${reportHTML(s)}
          <div class="btn-row cover-actions">
            <button class="btn" type="button" data-action="quit">나가기 (저장됨)</button>
            <button class="btn btn-primary" type="button" data-action="begin">시험 시작${s.timeLimitSec ? ` · ${minutes}분` : ''}</button>
          </div>
        </article>
      </div>`;
  }

  function examQuestionHTML(it, i, q) {
    const pts = pointsOf(q);
    const stem = `<p class="pq-stem"><span class="pq-no">${i + 1}.</span> ${rich(q.question)} ${paperTag(q, pts)}
      <button type="button" class="unsure-btn no-print" data-action="unsure" data-i="${i}" aria-pressed="${!!it.unsure}" title="헷갈린 문항 표시 — 채점 후 모아 볼 수 있음">${it.unsure ? '★ 헷갈림' : '☆ 헷갈림'}</button></p>`;
    if (isShort(q)) {
      return `
        <div class="pq" id="pq-${i}" data-i="${i}">
          ${stem}
          ${boxHTML(q)}
          <label class="short-line"><span>답:</span>
            ${shortInputsHTML(q, it.text, `data-action="short" data-i="${i}"`)}
          </label>
        </div>`;
    }
    if (isEssay(q)) {
      return `
        <div class="pq" id="pq-${i}" data-i="${i}">
          ${stem}
          ${boxHTML(q)}
          <textarea class="essay-input" data-action="essay" data-i="${i}" rows="7" placeholder="답안을 작성하시오 (핵심어를 넣어 간결하게)">${esc(it.text)}</textarea>
        </div>`;
    }
    return `
      <div class="pq" id="pq-${i}" data-i="${i}">
        ${stem}
        ${boxHTML(q)}
        <ol class="pq-choices">
          ${it.order.map((orig, disp) => `
            <li><button type="button" class="pchoice" data-action="mark" data-i="${i}" data-disp="${disp}" aria-pressed="${it.pick === orig}"
                 aria-label="${i + 1}번 문항 ${disp + 1}번 보기">
              <span class="cnum" aria-hidden="true">${CIRCLED[disp]}</span><span>${rich(q.choices[orig])}</span>
            </button></li>`).join('')}
        </ol>
      </div>`;
  }

  function omrHTML(s) {
    const groups = partGroups(s);
    const answered = s.items.filter(isAnswered).length;
    return `
      <div class="omr-head">
        <h3>답안지 <small>OMR</small></h3>
        <span class="omr-count"><b id="omrCount">${answered}</b> / ${s.items.length}</span>
        <button class="btn omr-close" type="button" data-action="omr">닫기</button>
      </div>
      <div class="omr-body">
        ${[1, 2, 3].filter((p) => groups[p].length).map((p) => `
          <p class="omr-part">${groups[p].flat ? '전 문항' : `PART ${PARTS[p].roman}`}</p>
          ${groups[p].map(({ it, i, q }) => `
            <div class="omr-row" id="omr-${i}">
              <button type="button" class="omr-no" data-action="jump" data-i="${i}" aria-label="${i + 1}번 문항으로 이동">${i + 1}</button>
              ${isWritten(q)
                ? `<button type="button" class="omr-essay ${isAnswered(it) ? 'is-on' : ''}" data-action="jump" data-i="${i}">${writtenLabel(q, isAnswered(it))}</button>`
                : it.order.map((orig, disp) => `<button type="button" class="omr-b" data-action="mark" data-i="${i}" data-disp="${disp}" aria-pressed="${it.pick === orig}" aria-label="${i + 1}번 ${disp + 1}">${disp + 1}</button>`).join('')}
            </div>`).join('')}`).join('')}
      </div>
      <button class="btn btn-primary btn-block omr-submit" type="button" data-action="submit">제출하고 채점하기</button>`;
  }

  function renderExam() {
    const s = S.session;
    if (!s) { go('home', false); return; }
    if (!s.started) { renderCover(); return; }
    const n = s.items.length;
    const answered = s.items.filter(isAnswered).length;
    const groups = partGroups(s);

    $view.innerHTML = `
      <div class="progress-head progress-wide">
        <div class="progress-inner">
          <div class="pbar" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${answered}" aria-label="답안 작성 진행률">
            <span id="examBar" style="width:${(answered / n) * 100}%"></span>
          </div>
          <div class="prow">
            <span class="pcount"><span id="curQ">1</span> <small>/ ${n}번</small></span>
            <span class="pstat">답안 <b id="ansCount">${answered}</b>/${n}${s.timeLimitSec ? ` · <span class="timer" id="timer">--:--</span>` : ''}</span>
            <span class="ptools">
              <button class="btn omr-toggle" type="button" data-action="omr">답안지</button>
              <button class="btn btn-primary" type="button" data-action="submit">제출</button>
            </span>
          </div>
        </div>
      </div>
      <div class="exam-layout">
        <article class="paper" aria-label="시험지">
          ${paperHeadHTML(s, '')}
          ${[1, 2, 3].map((p) => groups[p].length ? `
          <section class="paper-part">
            ${partTitleHTML(p, groups[p], false)}
            <div class="paper-cols">${groups[p].map(({ it, i, q }) => examQuestionHTML(it, i, q)).join('')}</div>
          </section>` : '').join('')}
          <p class="paper-end">— 끝 —</p>
          <div class="btn-row no-print" style="margin-top:16px">
            <button class="btn" type="button" data-action="print">🖨 시험지 인쇄</button>
            <button class="btn" type="button" data-action="quit">나가기 (저장됨)</button>
            <button class="btn btn-primary" type="button" data-action="submit">제출하고 채점하기</button>
          </div>
        </article>
        <aside class="omr-panel" id="omrPanel" aria-label="답안지">${omrHTML(s)}</aside>
      </div>
      <button class="omr-fab" type="button" data-action="omr" aria-label="답안지 열기">🗒 답안지 <b id="fabCount">${answered}/${n}</b></button>`;
    startExamTimer();
    observeQuestions();
  }

  function updateAnswerCounts() {
    const s = S.session;
    const answered = s.items.filter(isAnswered).length;
    const n = s.items.length;
    const bar = document.getElementById('examBar');
    if (bar) bar.style.width = `${(answered / n) * 100}%`;
    ['ansCount', 'omrCount'].forEach((id) => { const el = document.getElementById(id); if (el) el.textContent = answered; });
    const fab = document.getElementById('fabCount');
    if (fab) fab.textContent = `${answered}/${n}`;
  }

  function examMark(i, disp) {
    const s = S.session;
    const item = s.items[i];
    const orig = item.order[disp];
    item.pick = item.pick === orig ? null : orig; // 같은 보기를 다시 누르면 선택 취소
    saveActive();
    const sync = (sel) => document.querySelectorAll(sel).forEach((b) => {
      b.setAttribute('aria-pressed', String(item.order[Number(b.dataset.disp)] === item.pick));
    });
    sync(`#pq-${i} .pchoice`);
    sync(`#omr-${i} .omr-b`);
    updateAnswerCounts();
  }

  const writtenLabel = (q, answered) => `${isShort(q) ? '단답' : '서술형'} ${answered ? '작성함' : '미작성'}`;
  function examEssayInput(i, value) {
    const s = S.session;
    const it = s.items[i];
    const q = S.qById.get(it.id);
    const before = isAnswered(it);
    it.text = value.slice(0, isShort(q) ? 400 : 4000);
    saveActive();
    if (before !== isAnswered(it)) {
      const b = document.querySelector(`#omr-${i} .omr-essay`);
      if (b) { b.classList.toggle('is-on', isAnswered(it)); b.textContent = writtenLabel(q, isAnswered(it)); }
      updateAnswerCounts();
    }
  }

  // 경과 시간: 실제로 시험지를 보고 있던 시간만 센다(창을 닫으면 멈춤)
  function currentElapsed(s) {
    return (s.elapsedSec || 0) + (s.runningSince ? (Date.now() - s.runningSince) / 1000 : 0);
  }
  function flushElapsed() {
    const s = S.session;
    if (!s || s.kind !== 'exam' || !s.started || !s.runningSince) return;
    s.elapsedSec = currentElapsed(s);
    s.runningSince = Date.now();
    if (S.view !== 'exam') s.runningSince = 0;
    saveActive();
  }

  function startExamTimer() {
    const s = S.session;
    if (!s || !s.started) return;
    s.runningSince = Date.now();
    const el = document.getElementById('timer');
    let lastSave = Date.now();
    const tick = () => {
      const elapsed = currentElapsed(s);
      if (Date.now() - lastSave > 10000) { s.elapsedSec = elapsed; s.runningSince = Date.now(); saveActive(); lastSave = Date.now(); }
      if (!s.timeLimitSec || !el) return;
      const left = s.timeLimitSec - elapsed;
      el.textContent = `남은 ${fmtDur(left)}`;
      el.classList.toggle('is-warn', left <= 300);
      if (left <= 0) {
        stopTimers();
        s.elapsedSec = s.timeLimitSec;
        s.runningSince = 0;
        alert('시험 시간이 끝났습니다. 답안을 자동으로 제출합니다.');
        finishSession({ auto: true });
      }
    };
    tick();
    S.timerId = setInterval(tick, 1000);
  }

  // 화면 가운데에 걸친 문항 번호를 "몇 번 / 전체"로 표시
  function observeQuestions() {
    if (!('IntersectionObserver' in window)) return;
    const visible = new Set();
    const cur = document.getElementById('curQ');
    S.observer = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        const i = Number(e.target.dataset.i);
        if (e.isIntersecting) visible.add(i); else visible.delete(i);
      });
      if (visible.size && cur) cur.textContent = Math.min(...visible) + 1;
    }, { rootMargin: '-35% 0px -55% 0px' });
    document.querySelectorAll('.pq').forEach((el) => S.observer.observe(el));
  }

  function submitExam() {
    const s = S.session;
    const left = s.items.filter((it) => !isAnswered(it)).length;
    const msg = left
      ? `아직 답하지 않은 문항이 ${left}개 있습니다. 미응답은 오답으로 처리됩니다.\n제출하고 채점할까요?`
      : '답안을 제출하고 채점할까요?';
    if (!confirm(msg)) return;
    finishSession();
  }

  // ---------------------------------------------------------------- 인쇄·공유용 시험지
  // 앱 안 브라우저(카카오톡·인스타그램 등)는 인쇄(window.print)를 막아 둔 경우가 많다
  function inAppBrowser() {
    const ua = navigator.userAgent || '';
    if (/KAKAOTALK/i.test(ua)) return 'kakao';
    if (/Instagram|FBAN|FBAV|FB_IAB|NAVER\(inapp|Line\/|DaumApps|everytimeApp|Whale\/.*inapp|; wv\)/i.test(ua)) return 'other';
    return null;
  }
  function externalOpenHref() {
    const url = location.href;
    const ua = navigator.userAgent || '';
    if (inAppBrowser() === 'kakao') return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
    if (/Android/i.test(ua)) return `intent://${url.replace(/^https?:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;end`;
    return '';
  }
  function inAppNoticeHTML(what) {
    if (!inAppBrowser()) return '';
    const href = externalOpenHref();
    return `
      <div class="notice inapp-notice no-print">
        <p><b>앱 안 브라우저에서는 ${esc(what)}이 막혀 있을 수 있습니다.</b> Chrome·Safari 같은 기본 브라우저로 열어 주세요.</p>
        ${href ? `<a class="btn btn-block" href="${esc(href)}">🌐 기본 브라우저로 열기</a>`
          : '<p class="small" style="margin:6px 0 0">오른쪽 위·아래의 ⋯ 또는 공유 버튼 → 「Safari로 열기」(또는 「다른 브라우저로 열기」)를 누르세요.</p>'}
      </div>`;
  }
  function doPrint() {
    if (inAppBrowser() || typeof window.print !== 'function') {
      const href = externalOpenHref();
      if (href && confirm('이 앱 안 브라우저에서는 인쇄가 막혀 있을 수 있습니다.\n기본 브라우저(Chrome·Safari)로 열까요?')) { location.href = href; return; }
      if (!href) { alert('이 앱 안 브라우저에서는 인쇄가 막혀 있을 수 있습니다.\n⋯ 메뉴에서 「Safari로 열기」(또는 「다른 브라우저로 열기」)를 누른 뒤 다시 인쇄하세요.'); return; }
    }
    try { window.print(); } catch (e) { alert('이 브라우저에서는 인쇄를 할 수 없습니다. Chrome·Safari로 열어 주세요.'); }
  }
  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.classList.add('is-on'), 10);
    setTimeout(() => { el.classList.remove('is-on'); setTimeout(() => el.remove(), 300); }, 2600);
  }

  // 공유 링크: #set=<id.id.…>&v=2&o=<문항마다 '보기 개수 + 보기 순서 숫자'를 이어 붙인 것>&t=<제목>
  // (v 없는 예전 링크는 문항마다 보기 전체 개수만큼 숫자를 이어 붙였다)
  function encodeSet(set) {
    const ids = set.items.map((it) => it.id).join('.');
    const o = set.items.map((it) => `${it.order.length}${it.order.join('')}`).join('');
    return `set=${ids}&v=2&o=${o}${set.title ? `&t=${encodeURIComponent(set.title)}` : ''}`;
  }
  function shareURL(set) {
    return `${location.origin}${location.pathname}#${encodeSet(set)}`;
  }
  function decodeSet(hash) {
    const params = new URLSearchParams(hash.replace(/^#/, ''));
    const ids = (params.get('set') || '').split('.').filter(Boolean);
    const o = params.get('o') || '';
    const title = (params.get('t') || '').slice(0, 60);
    const v2 = params.get('v') === '2';
    const items = [];
    let missing = 0;
    let pos = 0;
    ids.forEach((id) => {
      const q = S.qById.get(id);
      let n;
      if (v2) { n = Number(o[pos]) || 0; pos += 1; } else n = q && !isWritten(q) ? q.choices.length : 0;
      const digits = o.slice(pos, pos + n).split('').map(Number);
      pos += n;
      if (!q) { missing += 1; return; }
      if (isWritten(q)) { items.push({ id, order: [] }); return; }
      const len = q.choices.length;
      const valid = digits.length === n && n >= 2 && new Set(digits).size === n &&
        digits.every((d) => d >= 0 && d < len) && digits.includes(q.answer - 1);
      items.push({ id, order: valid ? digits : makeOrder(q, true) });
    });
    return { items, missing, title, createdAt: Date.now() };
  }
  function setMeta(set) {
    const qs = set.items.map((it) => S.qById.get(it.id));
    const unitDist = {};
    const partDist = { 1: 0, 2: 0, 3: 0 };
    let totalPoints = 0;
    qs.forEach((q) => { unitDist[q.unit] = (unitDist[q.unit] || 0) + 1; partDist[q.part] += 1; totalPoints += pointsOf(q); });
    return {
      units: S.allUnits.map((u) => u.key).filter((k) => unitDist[k]),
      unitDist, partDist, totalPoints,
      minutes: Math.round(totalPoints * CONFIG.minutesPer100 / 100),
    };
  }

  function makePrintSet() {
    if (!S.owner) return;
    const p = S.prefs;
    const pool = poolFor(isFixedScope(p.mode) ? p.mode : 'study');
    if (!pool.length) return;
    const count = p.count === 'all' ? pool.length : Math.min(p.count, pool.length);
    const opt = p.mode === 'final' ? { calcShare: FINAL_CALC_SHARE } : {};
    let picked;
    if (count >= pool.length || p.mode === 'finalSet') picked = pool.slice();
    else if (p.printUnseen) {
      // 미출제 문항만(사용자 요청, 2026.12.15): 내가 한 번도 안 푼 문항에서 고르고, 모자라면 덜 나온 문항으로 채운다
      const fresh = pool.filter((q) => !qMeta(q.id).a);
      if (fresh.length >= count) picked = compose(fresh, count, 'none', Object.assign({ noReview: true }, opt)).picked;
      else {
        const freshIds = new Set(fresh.map((q) => q.id));
        const rest = pool.filter((q) => !freshIds.has(q.id));
        picked = fresh.concat(compose(rest, count - fresh.length, 'none', Object.assign({ noReview: true }, opt)).picked);
      }
    } else picked = compose(pool, count, 'fresh', opt).picked;
    picked = orderPicked(picked, 'exam');
    const prev = store.get('print', null);
    S.print = {
      title: (prev && prev.title) || '',
      opts: Object.assign({ omr: true, key: true, exp: true }, prev && prev.opts),
      items: picked.map((q) => ({ id: q.id, order: makeOrder(q, p.shuffleC) })),
      createdAt: Date.now(),
    };
    store.set('print', S.print);
  }

  // 정답표: 객관식은 번호 칸, 단답형은 아래에 답을 따로 적는다
  const keyText = (q, it) => (isShort(q) ? q.answers[0] : (isEssay(q) ? '' : CIRCLED[it.order.indexOf(q.answer - 1)]));
  function printKeyHTML(set) {
    const cells = set.items.map((it, i) => {
      const q = S.qById.get(it.id);
      return `<div class="pkey-cell"><span>${i + 1}</span><b>${isWritten(q) ? (isShort(q) ? '단답' : '서술') : keyText(q, it)}</b></div>`;
    }).join('');
    const shorts = set.items.map((it, i) => ({ q: S.qById.get(it.id), i })).filter(({ q }) => isShort(q));
    return `<div class="pkey-grid">${cells}</div>${shorts.length ? `
      <p class="pkey-short-title">단답형 정답</p>
      <ol class="pkey-short">${shorts.map(({ q, i }) => `<li value="${i + 1}"><b>${esc(q.answers[0])}</b>${q.answers.length > 1 ? ` <span class="muted">(${q.answers.slice(1, 3).map(esc).join(' · ')})</span>` : ''}</li>`).join('')}</ol>` : ''}`;
  }

  function printPaperSession(set) {
    const m = setMeta(set);
    return { mode: 'shared', title: set.title, units: m.units, items: set.items, totalPoints: m.totalPoints, timeLimitSec: m.minutes * 60, createdAt: set.createdAt };
  }

  function printQuestionHTML(it, i, q) {
    return `
      <div class="pq">
        <p class="pq-stem"><span class="pq-no">${i + 1}.</span> ${rich(q.question)} ${paperTag(q, pointsOf(q))}</p>
        ${boxHTML(q)}
        ${isShort(q) ? (q.subs ? q.subs.map((sb, k) => `<p class="print-short">${k + 1}) ${esc(sb.label)}: <span></span></p>`).join('') : '<p class="print-short">답: <span></span></p>') : isEssay(q) ? '<div class="print-lines"></div>' : `<ol class="pq-choices print-choices">${it.order.map((orig, disp) => `
          <li><span class="cnum">${CIRCLED[disp]}</span><span>${rich(q.choices[orig])}</span></li>`).join('')}</ol>`}
      </div>`;
  }

  function renderPrint() {
    if (!S.print) S.print = store.get('print', null);
    const set = S.print;
    if (!set || !set.items || !set.items.length || !set.items.every((it) => S.qById.has(it.id))) { go('home', false); return; }
    const opts = set.opts || { omr: true, key: true, exp: true };
    const ps = printPaperSession(set);
    const m = setMeta(set);
    const groups = partGroups(ps);
    const n = set.items.length;
    const omrRows = set.items.map((it, i) => {
      const q = S.qById.get(it.id);
      return `<div class="pomr-row"><span class="pomr-no">${i + 1}</span>${isWritten(q) ? `<span class="pomr-essay">${isShort(q) ? '단답' : '서술'}</span>` : it.order.map((_, d) => `<span class="pomr-b">${d + 1}</span>`).join('')}</div>`;
    }).join('');
    const keyCells = printKeyHTML(set);
    const expList = set.items.map((it, i) => {
      const q = S.qById.get(it.id);
      const ans = keyText(q, it);
      return `<div class="pexp"><p><b>${i + 1}. 정답 ${ans}</b> <span class="muted small">(${originNote(q)}${esc(qUnitLabel(q))})</span></p><p>${rich(expOf(q))}</p>${!originHidden() && q.source ? `<p class="source"><b>📄</b><span>${esc(q.source)}</span></p>` : ''}</div>`;
    }).join('');

    $view.innerHTML = `
      <div class="wrap no-print">
        <section class="card print-tools">
          <h2>🖨 인쇄·공유용 시험지</h2>
          ${inAppNoticeHTML('인쇄·PDF 저장')}
          <p class="muted small" style="margin-top:0">${n}문항 · ${m.totalPoints}점 · 권장 시간 ${m.minutes}분 · 범위 ${esc(scopeLabels(m.units).join(', '))} · PART I ${m.partDist[1]} / II ${m.partDist[2]}${m.partDist[3] ? ` / III ${m.partDist[3]}` : ''}</p>
          <label class="field">시험지 제목 <input type="text" data-action="print-title" maxlength="40" placeholder="예: 중간고사 대비 1회" value="${esc(set.title || '')}"></label>
          <div class="check-row">
            <label><input type="checkbox" data-action="print-opt" data-key="omr" ${opts.omr ? 'checked' : ''}> 답안지(OMR)</label>
            <label><input type="checkbox" data-action="print-opt" data-key="key" ${opts.key ? 'checked' : ''}> 정답표</label>
            <label><input type="checkbox" data-action="print-opt" data-key="exp" ${opts.exp ? 'checked' : ''}> 해설</label>
          </div>
          <div class="btn-row">
            <button class="btn btn-primary" type="button" data-action="do-print">🖨 인쇄 / PDF 저장</button>
            <button class="btn" type="button" data-action="download-pdf">📄 PDF 파일로 받기</button>
            ${S.owner ? '<button class="btn" type="button" data-action="share-link">🔗 링크로 공유</button>' : ''}
          </div>
          <p class="small pdf-status" id="pdfStatus" role="status"></p>
          <div class="btn-row" style="margin-top:10px">
            <button class="btn" type="button" data-action="solve-print">✍️ 이 시험지 직접 풀기</button>
            ${S.owner ? '<button class="btn" type="button" data-action="make-print">🔄 다른 문제로 다시 만들기</button>' : ''}
          </div>
          <div id="shareBox"></div>
          <p class="muted small" style="margin:12px 0 0">인쇄 창에 「인쇄 미리보기에 실패했습니다」가 뜨면 대상(프린터)을 <b>「PDF로 저장」</b>으로 바꾸거나, 인쇄 창 없이 바로 만드는 <b>「📄 PDF 파일로 받기」</b>를 쓰세요.${S.owner ? ' 링크를 받은 사람은 이 시험지만 풀거나 인쇄할 수 있고, 문제집의 다른 화면에는 들어갈 수 없습니다.' : ''}</p>
        </section>
      </div>
      <div class="wrap-wide">
        <article class="paper print-paper" aria-label="인쇄용 시험지">
          ${paperHeadHTML(ps, '', true)}
          <p class="paper-inst"><b>Instructions:</b> 객관식(4지선다)은 가장 적절한 답 하나를 고르고, 단답형은 답을 쓰시오(영어·우리말 모두 정답). 「&lt;보기&gt;」가 있는 짝짓기 문항은 네 쌍이 모두 맞아야 정답입니다. 배점은 ( ) 안에 있습니다.${opts.omr ? ' 객관식 답은 답안지(OMR)에 표시하시오.' : ''}</p>
          ${[1, 2, 3].map((pp) => groups[pp].length ? `
          <section class="paper-part">
            ${partTitleHTML(pp, groups[pp], false)}
            <div class="paper-cols">${groups[pp].map(({ it, i, q }) => printQuestionHTML(it, i, q)).join('')}</div>
          </section>` : '').join('')}
          <p class="paper-end">— 끝 —</p>
        </article>
        ${opts.omr ? `
        <section class="paper print-sheet page-break" aria-label="답안지">
          <h3 class="sheet-title">답안지 (OMR) — ${esc(set.title || 'GMP 바이오공정')}</h3>
          <table class="paper-id"><tr><th scope="row">이름</th><td>&nbsp;</td><th scope="row">학번</th><td>&nbsp;</td><th scope="row">점수</th><td>&nbsp;</td></tr></table>
          <div class="pomr-grid">${omrRows}</div>
        </section>` : ''}
        ${opts.key || opts.exp ? `
        <section class="paper print-sheet page-break" aria-label="정답과 해설">
          <h3 class="sheet-title">정답${opts.exp ? ' 및 해설' : ''} — ${esc(set.title || 'GMP 바이오공정')}</h3>
          ${opts.key ? keyCells : ''}
          ${opts.exp ? `<div class="pexp-list">${expList}</div>` : ''}
        </section>` : ''}
      </div>`;
  }

  async function shareLink() {
    const set = S.print;
    if (!set) return;
    const url = shareURL(set);
    const box = document.getElementById('shareBox');
    if (navigator.share && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')) {
      try { await navigator.share({ title: set.title || 'GMP 바이오공정 시험지', text: `${set.title || 'GMP 바이오공정 시험지'} (${set.items.length}문항)`, url }); return; }
      catch (e) { /* 취소하면 아래 복사로 */ }
    }
    let copied = false;
    try { await navigator.clipboard.writeText(url); copied = true; } catch (e) { copied = false; }
    if (box) {
      box.innerHTML = `<div class="share-box"><p class="small" style="margin:0 0 6px">${copied ? '링크를 복사했습니다. 메신저에 붙여 넣어 보내세요.' : '아래 링크를 길게 눌러 복사해 보내세요.'}</p><input type="text" readonly value="${esc(url)}" aria-label="공유 링크"></div>`;
      const inp = box.querySelector('input');
      if (inp) { inp.focus(); inp.select(); }
    }
    if (copied) toast('공유 링크를 복사했습니다');
  }

  // 공유 링크로 들어온 사람에게 보여 주는 첫 화면
  function renderShared() {
    const set = S.shared;
    if (!set || !set.items.length) {
      $view.innerHTML = `<div class="wrap"><div class="notice notice-error"><p><b>공유 시험지를 열 수 없습니다.</b> 링크가 잘렸거나 문항이 바뀌었습니다.</p></div><button class="btn btn-block" type="button" data-action="home">처음 화면으로</button></div>`;
      return;
    }
    const m = setMeta(set);
    $view.innerHTML = `
      <div class="wrap">
        <section class="card result-hero">
          <p class="muted" style="margin:0">🔗 공유받은 시험지</p>
          <h1 style="margin:6px 0">${esc(set.title || 'GMP 바이오공정 시험지')}</h1>
          <p class="score-sub">${set.items.length}문항 · ${m.totalPoints}점 · 권장 시간 ${m.minutes}분<br>범위 ${esc(scopeLabels(m.units).join(', '))} · PART I ${m.partDist[1]} / II ${m.partDist[2]}${m.partDist[3] ? ` / III ${m.partDist[3]}` : ''}</p>
          ${set.missing ? `<p class="notice">문제집이 업데이트되어 ${set.missing}문항은 빠졌습니다.</p>` : ''}
          <div class="btn-row">
            <button class="btn btn-primary" type="button" data-action="solve-shared">✍️ 온라인으로 풀기</button>
            <button class="btn" type="button" data-action="print-shared">🖨 인쇄용으로 보기</button>
          </div>
          <p class="muted small" style="margin:12px 0 0">풀이 기록은 이 기기에만 저장됩니다.</p>
          ${S.owner ? '<button class="btn btn-ghost btn-block" type="button" data-action="home" style="margin-top:8px">처음 화면으로</button>' : ''}
        </section>
      </div>`;
  }

  function startFromSet(set) {
    const active = store.get('active', null);
    if (active && active.v === 2 && !confirm('진행 중인 풀이가 있습니다. 버리고 이 시험지를 시작할까요?')) return;
    const picked = set.items.map((it) => S.qById.get(it.id));
    store.del('active');
    S.session = sessionFrom('shared', picked, { orders: set.items.map((it) => it.order), poolSize: picked.length });
    S.session.title = set.title || '';
    saveActive();
    clearHash();
    go('exam');
  }
  function clearHash() {
    if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
  }

  // ---------------------------------------------------------------- 주인 확인 · 잠금 화면
  async function sha256Hex(text) {
    if (!(window.crypto && crypto.subtle)) return '';
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  async function tryOwnerCode(code) {
    const ok = !!code && (await sha256Hex(code.trim())) === CONFIG.ownerHash;
    if (ok) { S.owner = true; store.set('owner', true); }
    return ok;
  }
  async function checkOwner() {
    const m = location.hash.match(/^#owner=([^&]+)/);
    if (m) {
      const ok = await tryOwnerCode(decodeURIComponent(m[1]));
      clearHash();
      if (ok) setTimeout(() => toast('이 기기를 만든 사람(주인)으로 등록했습니다'), 300);
    }
    // 잠금 기능 이전부터 이 기기에서 문제집을 쓰던 사람은 주인으로 본다
    if (!S.owner && S.history.some((h) => h.mode && h.mode !== 'shared')) { S.owner = true; store.set('owner', true); }
  }

  function renderLocked() {
    const last = store.get('sharedLast', null);
    const lastOk = last && Array.isArray(last.items) && last.items.length && last.items.every((it) => S.qById.has(it.id));
    const active = store.get('active', null);
    const activeOk = active && active.v === 2 && active.mode === 'shared' && active.items.every((it) => S.qById.has(it.id));
    const res = store.get('result', null);
    const resOk = res && res.session && res.session.mode === 'shared' && res.session.items.every((it) => S.qById.has(it.id));
    $view.innerHTML = `
      <div class="wrap">
        <section class="card locked">
          <p class="lock-icon" aria-hidden="true">🔒</p>
          <h1>공유받은 시험지만 열 수 있습니다</h1>
          <p class="muted">이 문제집은 만든 사람만 전체를 쓸 수 있습니다. 받은 시험지 링크로 들어오면 그 시험지를 풀거나 인쇄할 수 있습니다.</p>
          ${activeOk ? `<div class="resume"><p>풀던 시험지가 있습니다 (${active.items.filter(isAnswered).length} / ${active.items.length} 답함)</p><div class="btn-row"><button class="btn btn-primary" type="button" data-action="resume">이어서 풀기</button></div></div>` : ''}
          ${lastOk ? `
          <div class="locked-set">
            <p><b>받은 시험지</b> · ${esc(last.title || 'GMP 바이오공정 시험지')} (${last.items.length}문항)</p>
            <div class="btn-row">
              <button class="btn" type="button" data-action="open-shared-last">✍️ 다시 풀기 / 🖨 인쇄</button>
              ${resOk ? '<button class="btn" type="button" data-action="last-result">📋 내 채점지 보기</button>' : ''}
            </div>
          </div>` : ''}
        </section>
        <details class="card owner-unlock">
          <summary>만든 사람이신가요?</summary>
          <p class="muted small">주인 링크로 한 번 열거나 주인 코드를 넣으면 이 기기(브라우저)에서 전체 문제집이 열립니다.</p>
          <form class="owner-form" data-action="owner-form">
            <input type="password" name="code" autocomplete="current-password" placeholder="주인 코드" aria-label="주인 코드">
            <button class="btn btn-primary" type="submit">열기</button>
          </form>
        </details>
      </div>`;
  }

  // ---------------------------------------------------------------- PDF 파일 만들기(인쇄 창 없이)
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.onload = resolve;
      el.onerror = () => reject(new Error(`${src} 를 불러오지 못했습니다.`));
      document.head.appendChild(el);
    });
  }
  async function ensurePdfLibs() {
    if (!(window.jspdf && window.jspdf.jsPDF)) await loadScript('js/vendor/jspdf-2.5.2.umd.min.js');
    if (!window.html2canvas) await loadScript('js/vendor/html2canvas-1.4.1.min.js');
  }

  async function downloadPdf(btn) {
    const set = S.print;
    if (!set || S.pdfBusy) return;
    const status = document.getElementById('pdfStatus');
    const say = (t) => { if (status) status.textContent = t; };
    S.pdfBusy = true;
    if (btn) btn.disabled = true;
    const host = document.createElement('div');
    host.className = 'pdf-host';
    document.body.appendChild(host);
    try {
      say('PDF 도구를 불러오는 중…');
      await ensurePdfLibs();
      const opts = set.opts || { omr: true, key: true, exp: true };
      const ps = printPaperSession(set);
      const groups = partGroups(ps);
      const titleTxt = set.title || 'GMP 바이오공정';
      // A4 세로, 여백 12 mm, 2단(단 사이 6 mm)
      const PW = 210, PH = 297, M = 12, GAP = 6, FW = PW - 2 * M, CW = (FW - GAP) / 2, SP = 2.5;
      const FULLPX = 840, COLPX = Math.round(FULLPX * CW / FW);
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
      let y = M;
      let total = 0, done = 0;
      const count = () => { total += 1; };
      const snap = async (html, widthPx) => {
        host.innerHTML = `<div class="pdf-block" style="width:${widthPx}px">${html}</div>`;
        const canvas = await window.html2canvas(host.firstElementChild, { scale: 1.5, backgroundColor: '#ffffff', logging: false, useCORS: true });
        done += 1;
        say(`PDF 만드는 중… ${Math.min(done, total)} / ${total}`);
        return canvas;
      };
      const add = (canvas, x, top, w, h) => doc.addImage(canvas.toDataURL('image/jpeg', 0.8), 'JPEG', x, top, w, h, undefined, 'FAST');
      const newPage = () => { doc.addPage(); y = M; };
      const full = async (html, { breakBefore = false } = {}) => {
        const c = await snap(html, FULLPX);
        let h = c.height * FW / c.width;
        if (breakBefore && y > M) newPage();
        if (y + h > PH - M && y > M) newPage();
        if (h > PH - 2 * M) h = PH - 2 * M;
        add(c, M, y, FW, h);
        y += h + SP;
      };
      // 2단 구역: 왼쪽 단을 먼저 채우고 오른쪽 단으로, 마지막 쪽은 양쪽 높이를 맞춘다
      const band = async (htmlList) => {
        const blocks = [];
        for (const html of htmlList) {
          const c = await snap(html, COLPX);
          blocks.push({ c, h: c.height * CW / c.width });
        }
        let i = 0;
        while (i < blocks.length) {
          let avail = PH - M - y;
          if (avail < Math.min(40, blocks[i].h)) { newPage(); avail = PH - M - y; }
          const fill = (start) => {
            let k = start, sum = 0;
            while (k < blocks.length && (sum + blocks[k].h <= avail || k === start)) { sum += Math.min(blocks[k].h, avail) + SP; k += 1; }
            return k;
          };
          const lEnd = fill(i);
          let rEnd = lEnd < blocks.length ? fill(lEnd) : lEnd;
          let split = lEnd;
          if (rEnd >= blocks.length) {
            // 이 쪽에서 구역이 끝나면 두 단 높이가 비슷해지도록 나눈다
            const pageBlocks = blocks.slice(i, rEnd);
            const heights = pageBlocks.map((b) => Math.min(b.h, avail) + SP);
            const totalH = heights.reduce((a, b) => a + b, 0);
            let best = lEnd, bestDiff = Infinity, acc = 0;
            for (let k = i; k < rEnd; k += 1) {
              acc += heights[k - i];
              const left = acc, right = totalH - acc;
              if (left <= avail + 0.01 && right <= avail + 0.01) {
                const diff = Math.abs(left - right) + (right > left ? 0.5 : 0);
                if (diff < bestDiff) { bestDiff = diff; best = k + 1; }
              }
            }
            split = best;
            rEnd = blocks.length;
          }
          let ly = y, ry = y;
          for (let k = i; k < split; k += 1) { const h = Math.min(blocks[k].h, avail); add(blocks[k].c, M, ly, CW, h); ly += h + SP; }
          for (let k = split; k < rEnd; k += 1) { const h = Math.min(blocks[k].h, avail); add(blocks[k].c, M + CW + GAP, ry, CW, h); ry += h + SP; }
          i = rEnd;
          if (i < blocks.length) newPage();
          else y = Math.max(ly, ry) + 1;
        }
      };

      // 블록 수(진행 표시용)
      count(); count();
      [1, 2, 3].forEach((p) => { if (groups[p].length) { count(); groups[p].forEach(count); } });
      if (opts.omr) count();
      if (opts.key) count();
      if (opts.exp) set.items.forEach(count);

      await full(paperHeadHTML(ps, '', true));
      await full(`<p class="paper-inst"><b>Instructions:</b> 객관식(4지선다)은 가장 적절한 답 하나를 고르고, 단답형은 답을 쓰시오(영어·우리말 모두 정답). 「&lt;보기&gt;」가 있는 짝짓기 문항은 네 쌍이 모두 맞아야 정답입니다. 배점은 ( ) 안에 있습니다.${opts.omr ? ' 객관식 답은 답안지(OMR)에 표시하시오.' : ''}</p>`);
      for (const p of [1, 2, 3]) {
        if (!groups[p].length) continue;
        await full(`<section class="paper-part">${partTitleHTML(p, groups[p], false)}</section>`);
        await band(groups[p].map(({ it, i, q }) => printQuestionHTML(it, i, q)));
      }
      if (opts.omr) {
        const rows = set.items.map((it, i) => {
          const q = S.qById.get(it.id);
          return `<div class="pomr-row"><span class="pomr-no">${i + 1}</span>${isWritten(q) ? `<span class="pomr-essay">${isShort(q) ? '단답' : '서술'}</span>` : it.order.map((_, d) => `<span class="pomr-b">${d + 1}</span>`).join('')}</div>`;
        });
        const per = Math.ceil(rows.length / 3);
        const cols = [0, 1, 2].map((c) => `<div class="pdf-omr-col">${rows.slice(c * per, (c + 1) * per).join('')}</div>`).join('');
        await full(`<h3 class="sheet-title">답안지 (OMR) — ${esc(titleTxt)}</h3>
          <table class="paper-id"><tr><th scope="row">이름</th><td>&nbsp;</td><th scope="row">학번</th><td>&nbsp;</td><th scope="row">점수</th><td>&nbsp;</td></tr></table>
          <div class="pdf-omr">${cols}</div>`, { breakBefore: true });
      }
      if (opts.key || opts.exp) {
        await full(`<h3 class="sheet-title">정답${opts.exp ? ' 및 해설' : ''} — ${esc(titleTxt)}</h3>${opts.key ? printKeyHTML(set) : ''}`, { breakBefore: true });
        if (opts.exp) {
          await band(set.items.map((it, i) => {
            const q = S.qById.get(it.id);
            const ans = keyText(q, it);
            return `<div class="pexp"><p><b>${i + 1}. 정답 ${ans}</b> <span class="muted small">(${originNote(q)}${esc(qUnitLabel(q))})</span></p><p>${rich(expOf(q))}</p>${!originHidden() && q.source ? `<p class="source"><b>📄</b><span>${esc(q.source)}</span></p>` : ''}</div>`;
          }));
        }
      }
      const pages = doc.getNumberOfPages();
      for (let k = 1; k <= pages; k += 1) {
        doc.setPage(k);
        doc.setFontSize(8);
        doc.setTextColor(120);
        doc.text(`${k} / ${pages}`, PW / 2, PH - 5, { align: 'center' });
      }
      const fname = `${titleTxt.replace(/[\\/:*?"<>|]+/g, '').trim() || 'GMP시험지'}_${set.items.length}문항.pdf`;
      const blob = doc.output('blob');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
      say(`PDF 파일을 만들었습니다 (${pages}쪽). 다운로드가 시작되지 않으면 기본 브라우저(Chrome·Safari)에서 다시 눌러 주세요.`);
    } catch (e) {
      say(`PDF를 만들지 못했습니다: ${e.message}`);
    } finally {
      host.remove();
      S.pdfBusy = false;
      if (btn) btn.disabled = false;
    }
  }

  // ---------------------------------------------------------------- 결과
  function hbarsHTML(rows) {
    if (!rows.length) return '<p class="empty">표시할 기록이 없습니다.</p>';
    return `<div class="hbars">${rows.map((r) => `
      <div class="hbar-row">
        <div class="hbar-label">${esc(r.label)}<small>${esc(r.sub || '')}</small></div>
        <div class="hbar-stack">
          ${r.bars.map((b) => `
          <div class="hbar" title="${esc(b.name)} ${fmtNum(b.p)}% (${b.c}/${b.t})">
            <div class="hbar-track"><div class="hbar-fill ${b.cls}" style="width:${b.p}%"></div></div>
            <span class="hbar-val">${fmtNum(b.p)}% <span class="muted">(${b.c}/${b.t})</span></span>
          </div>`).join('')}
        </div>
      </div>`).join('')}</div>`;
  }

  function scoreChartHTML(list) {
    const last = list.slice(-15);
    if (!last.length) return '<p class="empty">아직 기록이 없습니다.</p>';
    const grid = [0, 50, 100].map((v) => `<span style="bottom:${v}%"><em>${v}</em></span>`).join('');
    const startNo = list.length - last.length + 1;
    return `
      <div class="colchart" role="img" aria-label="최근 ${last.length}회 점수 막대 그래프">
        <div class="colchart-grid">${grid}</div>
        ${last.map((h, i) => `
          <div class="col" tabindex="0">
            <div class="col-bar" style="height:${Math.max(1, h.score)}%"></div>
            <span class="col-tip">${startNo + i}회 · ${fmtNum(h.score)}점 · ${esc(modeLabelFor(h.mode, h.term))}</span>
            ${(i === 0 || i === last.length - 1 || last.length <= 8) ? `<span class="col-x">${startNo + i}회</span>` : ''}
          </div>`).join('')}
      </div>`;
  }

  function historyTableHTML(list, limit) {
    const rows = list.slice(-limit).reverse();
    if (!rows.length) return '';
    const total = list.length;
    return `
      <div class="table-wrap">
        <table class="data">
          <thead><tr><th>회차</th><th>일시</th><th>모드</th><th>범위</th><th class="num">정답</th><th class="num">점수</th><th class="no-print">시험지</th></tr></thead>
          <tbody>${rows.map((h, i) => `
            <tr>
              <td>${total - i}회</td>
              <td>${fmtDate(h.ts)}</td>
              <td>${esc(modeLabelFor(h.mode, h.term))}</td>
              <td>${esc((h.units || []).map(unitLabel).join(', '))}</td>
              <td class="num">${h.correct}/${h.total}</td>
              <td class="num"><b>${fmtNum(h.score)}</b>${h.pending ? ' <span class="muted">(채점 대기)</span>' : ''}</td>
              <td class="no-print">${paperOf(h.ts) ? `<button type="button" class="chip" data-action="open-paper" data-value="${h.ts}">보기${(paperOf(h.ts).session.items || []).some((it) => it.unsure) ? ' ★' : ''}</button>` : '<span class="muted small">—</span>'}${S.owner ? ` <button type="button" class="chip" data-action="del-round" data-value="${h.ts}" data-no="${total - i}" title="이 회차 기록 삭제">삭제</button>` : ''}</td>
            </tr>`).join('')}</tbody>
        </table>
      </div>`;
  }

  // 학습 모드 결과: 정답 및 해설 목록
  function answerKeyHTML(session) {
    const items = session.items.map((it, i) => ({ it, i })).filter(({ it }) => isDone(it));
    const shown = S.akFilter === 'wrong' ? items.filter(({ it }) => !isCorrect(it)) : items;
    return `
      <section class="card answer-key">
        <div class="ak-head">
          <h2 class="ak-title">ANSWER KEY &amp; EXPLANATIONS · 정답 및 해설</h2>
          <div class="chip-row no-print">
            <button class="chip" type="button" data-action="akfilter" data-value="all" aria-pressed="${S.akFilter === 'all'}">전체 ${items.length}</button>
            <button class="chip" type="button" data-action="akfilter" data-value="wrong" aria-pressed="${S.akFilter === 'wrong'}">틀린 문제만 ${items.filter(({ it }) => !isCorrect(it)).length}</button>
          </div>
        </div>
        <div class="ak-list">
          ${shown.length ? shown.map(({ it, i }) => {
            const q = S.qById.get(it.id);
            const ok = isCorrect(it);
            if (isShort(q)) {
              return `
              <div class="ak-item ${ok ? 'ok' : 'bad'}">
                <div class="ak-top"><span class="ak-num">${i + 1}.</span><span class="ak-mark">${ok ? '○ 맞음' : '✗ 틀림'}</span>${tagsHTML(q, null)}</div>
                <p class="ak-q">${rich(q.question)}</p>
                ${boxHTML(q)}
                ${shortAnswerHTML(q, it)}
                <p class="ak-exp">${rich(expOf(q))}</p>
                ${sourceHTML(q)}
              </div>`;
            }
            if (isEssay(q)) {
              return `
              <div class="ak-item ${ok ? 'ok' : 'bad'}">
                <div class="ak-top"><span class="ak-num">${i + 1}.</span><span class="ak-mark">${ok ? '○ 맞음' : '✗ 틀림'}</span>${tagsHTML(q, null)}</div>
                <p class="ak-q">${rich(q.question)}</p>
                ${it.text ? `<div class="my-answer"><p class="ma-title">내 답안</p><p>${rich(it.text)}</p></div>` : ''}
                ${modelAnswerHTML(q)}
                <p class="ak-exp">${rich(expOf(q))}</p>
                ${sourceHTML(q)}
              </div>`;
            }
            const ans = dispOf(it, q.answer - 1);
            const mine = it.pick != null ? dispOf(it, it.pick) : -1;
            return `
            <div class="ak-item ${ok ? 'ok' : 'bad'}">
              <div class="ak-top">
                <span class="ak-num">${i + 1}.</span>
                <span class="ak-ans">정답 ${CIRCLED[ans]}</span>
                <span class="ak-mark">${ok ? '✓ 맞음' : (mine >= 0 ? `✗ 내 답 ${CIRCLED[mine]}` : '✗ 미응답')}</span>
                ${tagsHTML(q, null)}
              </div>
              <details ${ok ? '' : 'open'}>
                <summary>문제 다시 보기</summary>
                <p class="ak-q">${rich(q.question)}</p>
                ${boxHTML(q)}
                <ol class="ak-choices">${it.order.map((orig, disp) => `
                  <li class="${orig === q.answer - 1 ? 'is-correct' : (orig === it.pick ? 'is-wrong' : '')}">
                    <span>${CIRCLED[disp]}</span><span>${rich(q.choices[orig])}</span></li>`).join('')}</ol>
              </details>
              <p class="ak-exp">${rich(expOf(q))}</p>
              ${notesHTML(q, it)}
              ${sourceHTML(q)}
            </div>`;
          }).join('') : '<p class="empty">틀린 문제가 없습니다. 👏</p>'}
        </div>
      </section>`;
  }

  // 시험 결과: 빨간 펜으로 채점한 시험지
  function gradedQuestionHTML(it, i, q) {
    const ok = isCorrect(it);
    const pending = isEssay(q) && it.self == null;
    const mark = pending ? '<span class="red-mark mark-wait" aria-label="채점 대기">?</span>'
      : (ok ? '<span class="red-mark mark-o" aria-label="맞음"></span>' : '<span class="red-mark mark-slash" aria-label="틀림"></span>');
    const stem = `<p class="pq-stem"><span class="pq-no">${mark}${i + 1}.</span> ${rich(q.question)} ${paperTag(q, pointsOf(q))}${it.unsure ? ' <span class="unsure-tag">★ 헷갈림</span>' : ''}</p>`;
    if (isShort(q)) {
      return `
        <div class="pq graded ${ok ? 'is-ok' : 'is-bad'}" id="pq-${i}">
          ${stem}
          ${boxHTML(q)}
          <p class="short-line handwrite-blue"><span>답:</span> ${shortTextHTML(q, it.text)}</p>
          <details class="pq-exp" ${ok ? '' : 'open'}>
            <summary><b class="key-red">정답 ${esc(q.answers[0])}</b> · ${ok ? '맞음' : '틀림'} — 해설 ${ok ? '보기' : ''}</summary>
            ${shortAnswerHTML(q, it, { mine: false })}
            <p>${rich(expOf(q))}</p>
            ${sourceHTML(q)}
            ${hasText(it.text) ? `
            <div class="self-grade no-print">
              <span>자동 채점 결과 (뜻이 같은데 틀림으로 나왔다면 바꾸세요)</span>
              <div class="btn-row">
                <button type="button" class="btn grade-o" data-action="grade-essay" data-i="${i}" data-value="1" aria-pressed="${it.self === true}">○ 맞음 (+${pointsOf(q)}점)</button>
                <button type="button" class="btn grade-x" data-action="grade-essay" data-i="${i}" data-value="0" aria-pressed="${it.self === false}">✗ 틀림</button>
              </div>
            </div>` : ''}
          </details>
        </div>`;
    }
    if (isEssay(q)) {
      return `
        <div class="pq graded ${pending ? 'is-pending' : (ok ? 'is-ok' : 'is-bad')}" id="pq-${i}">
          ${stem}
          ${boxHTML(q)}
          <div class="my-answer handwrite-blue"><p class="ma-title">내 답안</p><p>${it.text ? rich(it.text) : '<span class="muted">(작성하지 않음)</span>'}</p></div>
          <div class="pq-exp">
            ${modelAnswerHTML(q)}
            <p>${rich(expOf(q))}</p>
            ${sourceHTML(q)}
            ${hasText(it.text) ? `
            <div class="self-grade no-print">
              <span>${pending ? '모범답안과 비교해 채점하세요 →' : '채점 결과 (바꿀 수 있음)'}</span>
              <div class="btn-row">
                <button type="button" class="btn grade-o" data-action="grade-essay" data-i="${i}" data-value="1" aria-pressed="${it.self === true}">○ 맞음 (+${pointsOf(q)}점)</button>
                <button type="button" class="btn grade-x" data-action="grade-essay" data-i="${i}" data-value="0" aria-pressed="${it.self === false}">✗ 틀림</button>
              </div>
            </div>` : '<p class="muted small">작성하지 않은 답안은 0점 처리되었습니다.</p>'}
          </div>
        </div>`;
    }
    const ansDisp = dispOf(it, q.answer - 1);
    const mine = it.pick != null ? dispOf(it, it.pick) : -1;
    return `
      <div class="pq graded ${ok ? 'is-ok' : 'is-bad'}" id="pq-${i}">
        ${stem}
        ${boxHTML(q)}
        <ol class="pq-choices">
          ${it.order.map((orig, disp) => `
            <li><div class="pchoice ${orig === q.answer - 1 ? 'is-key' : ''} ${orig === it.pick ? 'is-picked' : ''}">
              <span class="cnum">${CIRCLED[disp]}</span><span>${rich(q.choices[orig])}</span>
            </div></li>`).join('')}
        </ol>
        <details class="pq-exp" ${ok ? '' : 'open'}>
          <summary><b class="key-red">정답 ${CIRCLED[ansDisp]}</b> · ${ok ? '맞음' : (mine >= 0 ? `내 답 ${CIRCLED[mine]}` : '미응답')} — 해설 ${ok ? '보기' : ''}</summary>
          <p>${rich(expOf(q))}</p>
          ${notesHTML(q, it)}
          ${sourceHTML(q)}
        </details>
      </div>`;
  }

  function renderExamResult(r) {
    const { session: s, entry } = r;
    const groups = partGroups(s);
    const cum = cumulativeByUnit();
    const wrongN = wrongIdsInBank().length;
    const wrongInPaper = s.items.filter((it) => !isCorrect(it) && !(isEssay(S.qById.get(it.id)) && it.self == null)).length;
    const unitRows = Object.keys(entry.byUnit).filter((k) => !(originHidden() && PAST_RE.test(unitLabel(k)))).sort((a, b) => unitIndex(a) - unitIndex(b)).map((k) => {
      const now = entry.byUnit[k];
      const c = cum[k] || now;
      const u = unitOf(k);
      return {
        label: u ? u.week : k,
        sub: u ? u.title : '',
        bars: [
          { name: '이번 회차', cls: 'is-now', p: pct(now.c, now.t), c: now.c, t: now.t },
          { name: '누적', cls: 'is-cum', p: pct(c.c, c.t), c: c.c, t: c.t },
        ],
      };
    });
    const partRows = [1, 2, 3].filter((p) => entry.byPart[p]).map((p) => {
      const v = entry.byPart[p];
      return `<tr><th scope="row">PART ${PARTS[p].roman}</th><td>${esc(PARTS[p].name)}</td><td class="num">${v.c}/${v.t}문항</td><td class="num"><b>${v.e}</b> / ${v.p}점</td><td class="num">${fmtNum(pct(v.e, v.p))}%</td></tr>`;
    }).join('');
    const filter = S.akFilter;
    const visible = (it) => (filter === 'wrong' ? !isCorrect(it) : filter === 'unsure' ? !!it.unsure : filter === 'wrongOrUnsure' ? (!isCorrect(it) || !!it.unsure) : true);
    const unsureN = s.items.filter((it) => it.unsure).length;
    const scoreHand = `<span class="hand-score">${fmtNum(entry.score)}</span>`;

    $view.innerHTML = `
      <div class="wrap">
        <section class="card result-hero">
          ${r.archived ? '<p class="notice" style="margin:0 0 10px">📂 지난 시험지 다시 보기 — 내가 고른 답·채점·해설을 그대로 보여 줍니다.</p>' : ''}
          <p class="muted" style="margin:0">${esc(MODES[entry.mode] ? modeLabelFor(entry.mode, entry.term) : '')} 결과 · ${fmtDate(entry.ts)}${entry.auto ? ' · 시간 종료 자동 제출' : ''}</p>
          <div class="hand-big">${fmtNum(entry.score)}<small>점</small></div>
          <p class="score-sub">100점 환산 · 득점 ${entry.earned} / ${entry.points}점 · ${entry.total}문항 중 <b>${entry.correct}</b>문항 정답 · 소요 ${fmtDur(entry.durationSec)}${entry.newCount ? ` · 신규 ${entry.newCount}문항` : ''}</p>
          ${entry.pending ? `<p class="notice" style="margin:12px 0 0">서술형 ${entry.pending}문항이 채점 대기 중입니다. 아래 시험지에서 모범답안과 비교해 ○/✗를 누르면 점수에 반영됩니다.</p>` : ''}
          <div class="btn-row">
            ${S.owner ? `<button class="btn btn-primary" type="button" data-action="review" ${wrongN ? '' : 'disabled'}>🔁 오답만 다시 풀기 (${wrongN})</button>` : ''}
            <button class="btn" type="button" data-action="home">처음으로</button>
            ${r.archived ? '<button class="btn" type="button" data-action="history">📊 기록으로</button>' : ''}
            <button class="btn" type="button" data-action="print">🖨 인쇄</button>
          </div>
        </section>

        <section class="card">
          <h2>파트별 점수</h2>
          <div class="table-wrap"><table class="data"><thead><tr><th>파트</th><th>구성</th><th class="num">정답</th><th class="num">득점</th><th class="num">득점률</th></tr></thead><tbody>${partRows}</tbody></table></div>
        </section>

        <section class="card">
          <h2>주차(단원)별 정답률</h2>
          <div class="hbar-key"><span><i></i>이번 회차</span><span><i class="cum"></i>누적(전체 기록)</span></div>
          ${hbarsHTML(unitRows)}
        </section>
      </div>
      <div class="wrap-wide">
        <div class="graded-tools no-print">
          <div class="chip-row">
            <button class="chip" type="button" data-action="akfilter" data-value="all" aria-pressed="${filter === 'all'}">전체 ${s.items.length}</button>
            <button class="chip" type="button" data-action="akfilter" data-value="wrong" aria-pressed="${filter === 'wrong'}">틀린 문제만 보기 ${wrongInPaper}</button>
            <button class="chip" type="button" data-action="akfilter" data-value="unsure" aria-pressed="${filter === 'unsure'}">★ 헷갈린 문제 ${unsureN}</button>
            <button class="chip" type="button" data-action="akfilter" data-value="wrongOrUnsure" aria-pressed="${filter === 'wrongOrUnsure'}">틀림 + 헷갈림 ${s.items.filter((it) => !isCorrect(it) || it.unsure).length}</button>
          </div>
        </div>
        <article class="paper graded-paper" aria-label="채점된 시험지">
          ${paperHeadHTML(s, scoreHand)}
          ${[1, 2, 3].map((p) => {
            const list = groups[p];
            if (!list.length) return '';
            const shown = list.filter(({ it }) => visible(it));
            return `
            <section class="paper-part">
              ${partTitleHTML(p, list, true)}
              ${shown.length ? `<div class="paper-cols">${shown.map(({ it, i, q }) => gradedQuestionHTML(it, i, q)).join('')}</div>` : `<p class="empty">${filter === 'wrong' ? '이 파트는 모두 맞았습니다. 👏' : '해당하는 문항이 없습니다.'}</p>`}
            </section>`;
          }).join('')}
          <p class="paper-end">— 끝 —</p>
        </article>
      </div>`;
  }

  function renderResult() {
    const r = S.result;
    if (!r) { go('home', false); return; }
    if (r.session.kind === 'exam') { renderExamResult(r); return; }
    const { session, entry } = r;
    const cum = cumulativeByUnit();
    const wrongN = wrongIdsInBank().length;
    const rows = Object.keys(entry.byUnit).sort((a, b) => unitIndex(a) - unitIndex(b)).map((k) => {
      const now = entry.byUnit[k];
      const c = cum[k] || now;
      const u = unitOf(k);
      return {
        label: u ? u.week : k,
        sub: u ? u.title : '',
        bars: [
          { name: '이번 회차', cls: 'is-now', p: pct(now.c, now.t), c: now.c, t: now.t },
          { name: '누적', cls: 'is-cum', p: pct(c.c, c.t), c: c.c, t: c.t },
        ],
      };
    });

    $view.innerHTML = `
      <div class="wrap">
        <section class="card result-hero">
          <p class="muted" style="margin:0">${esc(MODES[entry.mode] ? modeLabelFor(entry.mode, entry.term) : '')} 결과 · ${fmtDate(entry.ts)}</p>
          ${entry.total ? `
          <div class="score-big">${fmtNum(entry.score)}<small>점</small></div>
          <p class="score-sub">${entry.total}문항 중 <b>${entry.correct}</b>문항 정답 · 소요 ${fmtDur(entry.durationSec)}${entry.newCount ? ` · 미출제 신규 ${entry.newCount}문항 포함` : ''}</p>`
          : '<p class="empty">푼 문항이 없어 점수를 계산하지 않았습니다.</p>'}
          <div class="btn-row">
            ${S.owner ? `<button class="btn btn-primary" type="button" data-action="review" ${wrongN ? '' : 'disabled'}>🔁 오답만 다시 풀기 (${wrongN})</button>` : ''}
            <button class="btn" type="button" data-action="home">처음으로</button>
            <button class="btn" type="button" data-action="print">🖨 인쇄</button>
          </div>
        </section>

        <section class="card">
          <h2>주차(단원)별 정답률</h2>
          <div class="hbar-key"><span><i></i>이번 회차</span><span><i class="cum"></i>누적(전체 기록)</span></div>
          ${hbarsHTML(rows)}
        </section>

        <section class="card">
          <div class="card-head"><h2>회차별 점수</h2><span class="muted small">최근 ${Math.min(15, S.history.length)}회</span></div>
          ${scoreChartHTML(S.history)}
          ${historyTableHTML(S.history, 10)}
        </section>

        ${answerKeyHTML(session)}
      </div>`;
  }

  // ---------------------------------------------------------------- 기록 화면
  function renderHistory() {
    const cum = cumulativeByUnit();
    const cumP = cumulativeByPart();
    const h = S.history;
    const avg = h.length ? h.reduce((a, x) => a + x.score, 0) / h.length : 0;
    const best = h.length ? Math.max(...h.map((x) => x.score)) : 0;
    const wrongIds = wrongIdsInBank();
    const rows = S.allUnits.map((u) => {
      const c = cum[u.key] || { c: 0, t: 0 };
      const seenN = u.questions.filter((q) => qMeta(q.id).a).length;
      return {
        label: u.week,
        sub: `${u.title} · 출제 ${seenN}/${u.questions.length}`,
        bars: [{ name: '누적 정답률', cls: 'is-now', p: pct(c.c, c.t), c: c.c, t: c.t }],
      };
    });
    const partRows = [1, 2, 3].map((p) => {
      const c = cumP[p] || { c: 0, t: 0 };
      return { label: `PART ${PARTS[p].roman}`, sub: PARTS[p].name, bars: [{ name: '누적 정답률', cls: 'is-now', p: pct(c.c, c.t), c: c.c, t: c.t }] };
    }).filter((r) => r.bars[0].t);
    const wrongByUnit = S.allUnits.map((u) => ({
      u, list: u.questions.filter((q) => wrongIds.includes(q.id)),
    })).filter((x) => x.list.length);

    $view.innerHTML = `
      <div class="wrap">
        <section class="card">
          <h2>학습 기록</h2>
          <div class="stat-tiles">
            <div class="stat-tile"><div class="stat-label">응시 회차</div><div class="stat-value">${h.length}</div></div>
            <div class="stat-tile"><div class="stat-label">평균 점수</div><div class="stat-value">${fmtNum(Math.round(avg * 10) / 10)}</div></div>
            <div class="stat-tile"><div class="stat-label">최고 점수</div><div class="stat-value">${fmtNum(best)}</div></div>
          </div>
        </section>

        <section class="card">
          <h2>주차(단원)별 누적 정답률</h2>
          ${hbarsHTML(rows)}
        </section>

        ${partRows.length ? `
        <section class="card">
          <h2>PART별 누적 정답률</h2>
          ${hbarsHTML(partRows)}
        </section>` : ''}

        <section class="card">
          <div class="card-head"><h2>회차별 점수</h2><span class="muted small">전체 ${h.length}회</span></div>
          ${scoreChartHTML(h)}
          ${historyTableHTML(h, 100)}
        </section>

        <section class="card">
          <div class="card-head"><h2>오답 노트</h2><span class="muted small">${wrongIds.length}문항</span></div>
          ${wrongByUnit.length ? wrongByUnit.map(({ u, list }) => `
            <details>
              <summary><b>${esc(u.week)}</b> ${esc(u.title)} — ${list.length}문항</summary>
              <ul class="small">${list.map((q) => {
                const text = q.box && q.type === '용어' && q.question.startsWith('다음 설명') ? q.box[0] : q.question;
                return `<li>${esc(text.length > 80 ? `${text.slice(0, 80)}…` : text)}
                <span class="muted">(틀린 횟수 ${S.wrong[q.id].n})</span></li>`;
              }).join('')}</ul>
            </details>`).join('') : '<p class="empty">오답 노트가 비어 있습니다.</p>'}
          <div class="btn-row" style="margin-top:12px">
            <button class="btn btn-primary" type="button" data-action="review" ${wrongIds.length ? '' : 'disabled'}>🔁 오답만 다시 풀기</button>
          </div>
        </section>

        <section class="card">
          <h2>초기화</h2>
          <p class="muted small" style="margin-top:0">문제는 그대로 두고, 이 기기(브라우저)에 저장된 풀이 기록만 지웁니다. 지우면 되돌릴 수 없습니다.</p>
          <div class="btn-row">
            <button class="btn btn-danger" type="button" data-action="reset" data-what="all">풀이 기록 모두 초기화</button>
            <button class="btn btn-ghost" type="button" data-action="reset" data-what="wrong">오답 노트만 비우기</button>
          </div>
        </section>
        <div class="btn-row"><button class="btn btn-block" type="button" data-action="home">처음으로</button></div>
      </div>`;
  }

  function renderError() {
    const local = location.protocol === 'file:';
    $view.innerHTML = `
      <div class="wrap">
        <div class="notice notice-error">
          <p><b>문제를 불러오지 못했습니다.</b></p>
          <p>${esc(S.loadError || '')}</p>
          ${local ? `<p>파일을 더블클릭해서 열면(file://) 브라우저 보안 정책 때문에 JSON을 읽을 수 없습니다.
            GitHub Pages 주소로 접속하거나, 폴더에서 <code>python3 -m http.server</code> 실행 후
            <code>http://localhost:8000</code> 으로 여세요.</p>` : ''}
          ${S.warnings.length ? `<ul>${S.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
        </div>
        <button class="btn btn-block" type="button" onclick="location.reload()">다시 시도</button>
      </div>`;
  }

  // ---------------------------------------------------------------- 이벤트
  function toggleOmr(force) {
    const panel = document.getElementById('omrPanel');
    if (!panel) return;
    const open = force != null ? force : !panel.classList.contains('is-open');
    panel.classList.toggle('is-open', open);
    document.body.classList.toggle('omr-open', open);
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const a = el.dataset.action;
    const p = S.prefs;
    switch (a) {
      case 'home':
        if ((S.view === 'study' || S.view === 'exam') && S.session && !S.session.finished) {
          if (!confirm('풀이를 잠시 멈추고 처음 화면으로 갈까요?\n진행 상황은 저장되어 이어서 풀 수 있습니다.')) return;
          leaveSession();
        }
        clearHash();
        go('home', false);
        break;
      case 'history':
        if ((S.view === 'study' || S.view === 'exam') && S.session && !S.session.finished) {
          if (!confirm('풀이를 잠시 멈추고 기록 화면으로 갈까요? (진행 상황은 저장됩니다)')) return;
          leaveSession();
        }
        go('history');
        break;
      case 'coverage': go('coverage'); break;
      case 'theme': cycleTheme(); break;
      case 'mode':
        p.mode = el.dataset.value;
        savePrefs();
        renderHome();
        break;
      case 'strategy':
        p.strategy = el.dataset.value;
        savePrefs();
        renderHome();
        break;
      case 'units-all': p.unitsBy[curTerm()] = S.units.map((u) => u.key); savePrefs(); renderHome(); break;
      case 'units-none': p.unitsBy[curTerm()] = []; savePrefs(); renderHome(); break;
      case 'units-only': p.unitsBy[curTerm()] = [el.dataset.value]; savePrefs(); renderHome(); break;
      case 'term':
        setTerm(el.dataset.value);
        savePrefs();
        renderHome();
        break;
      case 'fset':
        p.fset = Number(el.dataset.value) || 0;
        savePrefs();
        renderHome();
        break;
      case 'count':
        p.count = el.dataset.value === 'all' ? 'all' : Number(el.dataset.value);
        savePrefs();
        renderHome();
        break;
      case 'start': startSession(p.mode); break;
      case 'review': startSession('review'); break;
      case 'resume': {
        const act = store.get('active', null);
        if (!act || act.v !== 2) { renderHome(); return; }
        S.session = act;
        S.session.runningSince = 0;
        go(act.kind === 'exam' ? 'exam' : 'study');
        break;
      }
      case 'discard':
        if (confirm('진행 중인 풀이를 버릴까요? (이미 채점된 학습 모드 답안 기록은 남습니다)')) { store.del('active'); renderHome(); }
        break;
      case 'del-round': {
        if (!S.owner) return;
        const ts = Number(el.dataset.value);
        const h = S.history.find((x) => x.ts === ts);
        if (!h) return;
        const has = !!paperOf(ts);
        const msg = `${el.dataset.no}회 (${fmtDate(ts)} · ${modeLabelFor(h.mode, h.term)} · ${h.correct}/${h.total}) 기록을 삭제할까요?\n\n`
          + (has ? '이 회차의 점수·보관 시험지를 지우고, 이 회차가 더한 출제 횟수와 오답 노트 표시를 되돌립니다.\n(이 회차에서 맞아 오답 노트에서 빠진 문항은 되돌리지 않습니다.)'
            : '보관 시험지가 없는 오래된 회차라 점수표 줄만 지웁니다(출제 횟수·오답 노트는 그대로).')
          + '\n되돌릴 수 없습니다.';
        if (!confirm(msg)) return;
        const r = deleteRound(ts);
        toast(r.hadPaper ? `${el.dataset.no}회 기록을 삭제했습니다 (문항 ${r.undone}개 되돌림)` : `${el.dataset.no}회 점수 기록을 삭제했습니다`);
        const y = window.scrollY;
        render();
        window.scrollTo(0, y);
        break;
      }
      case 'open-paper': {
        const rec = paperOf(Number(el.dataset.value));
        if (!rec || !S.owner) return;
        // 문제 은행에서 빠진 문항(범위 제외 등)은 빼고 보여 준다
        const items = (rec.session.items || []).filter((it) => S.qById.has(it.id));
        if (!items.length) return;
        S.result = { session: Object.assign({}, rec.session, { items }), entry: rec.entry, archived: true };
        S.akFilter = 'all';
        go('result');
        window.scrollTo(0, 0);
        break;
      }
      case 'unsure': {
        const s = S.session;
        const i = Number(el.dataset.i);
        if (!s || !s.items[i]) return;
        s.items[i].unsure = !s.items[i].unsure;
        saveActive();
        el.setAttribute('aria-pressed', String(!!s.items[i].unsure));
        el.textContent = s.items[i].unsure ? '★ 헷갈림' : '☆ 헷갈림';
        break;
      }
      case 'last-result': {
        const last = store.get('result', null);
        if (!last || (!S.owner && last.session.mode !== 'shared')) { render(); return; }
        S.result = last;
        S.akFilter = 'all';
        go('result');
        break;
      }
      case 'begin': {
        const s = S.session;
        s.started = true;
        s.startedAt = Date.now();
        s.elapsedSec = 0;
        saveActive();
        render();
        window.scrollTo(0, 0);
        break;
      }
      case 'pick': studyPick(Number(el.dataset.disp)); break;
      case 'show-model': {
        const it = S.session.items[S.session.idx];
        const ta = document.querySelector('.essay-input');
        if (ta) it.text = ta.value.slice(0, 4000);
        it.shown = true;
        saveActive();
        renderStudy();
        break;
      }
      case 'study-grade': studyGrade(el.dataset.value === '1'); break;
      case 'short-giveup': studyShort('', true); break;
      case 'grade-essay': gradeEssayInResult(Number(el.dataset.i), el.dataset.value === '1'); break;
      case 'next': studyNext(); break;
      case 'prev':
        if (S.session.idx > 0) { S.session.idx -= 1; saveActive(); renderStudy(); window.scrollTo(0, 0); }
        break;
      case 'quit': {
        const s = S.session;
        if (s.kind === 'study') {
          const answered = s.items.filter(isDone).length;
          if (answered && confirm(`학습을 끝내고 지금까지 푼 ${answered}문항의 결과를 볼까요?\n(취소를 누르면 그대로 계속 풉니다)`)) finishSession();
          else if (!answered && confirm('학습을 끝내고 처음 화면으로 갈까요?')) { store.del('active'); S.session = null; go('home', false); }
        } else if (confirm('시험지를 저장하고 나갈까요? 처음 화면에서 "이어서 풀기"로 남은 시간 그대로 돌아올 수 있습니다.')) {
          leaveSession();
          go('home', false);
        }
        break;
      }
      case 'mark': examMark(Number(el.dataset.i), Number(el.dataset.disp)); break;
      case 'submit': submitExam(); break;
      case 'omr': toggleOmr(); break;
      case 'jump': {
        const t = document.getElementById(`pq-${el.dataset.i}`);
        if (window.matchMedia('(max-width: 1099px)').matches) toggleOmr(false);
        if (t) {
          t.scrollIntoView({ behavior: 'smooth', block: 'start' });
          const ta = t.querySelector('textarea, input.short-input');
          if (ta) setTimeout(() => ta.focus({ preventScroll: true }), 350);
        }
        break;
      }
      case 'print': doPrint(); break;
      case 'do-print': doPrint(); break;
      case 'make-print': makePrintSet(); go('print'); break;
      case 'open-print': S.print = store.get('print', null); go('print'); break;
      case 'share-link': shareLink(); break;
      case 'download-pdf': downloadPdf(el); break;
      case 'open-shared-last': {
        const last = store.get('sharedLast', null);
        if (last) { S.shared = Object.assign({ missing: 0 }, last); go('shared'); }
        break;
      }
      case 'solve-print': if (S.print) startFromSet(S.print); break;
      case 'solve-shared': if (S.shared) startFromSet(S.shared); break;
      case 'print-shared':
        if (S.shared) {
          S.print = { title: S.shared.title, opts: { omr: true, key: true, exp: true }, items: S.shared.items, createdAt: Date.now() };
          store.set('print', S.print);
          clearHash();
          go('print');
        }
        break;
      case 'akfilter': {
        S.akFilter = el.dataset.value;
        const y = window.scrollY;
        renderResult();
        window.scrollTo(0, y);
        break;
      }
      case 'reset':
        if (el.dataset.what === 'wrong') {
          if (!confirm('오답 노트를 모두 비울까요?')) return;
          S.wrong = {};
        } else {
          if (!confirm('지금까지 푼 기록(점수·오답 노트·출제 횟수·풀던 시험지)을 모두 지우고 처음 상태로 돌아갈까요?\n문제는 그대로 남고, 되돌릴 수 없습니다.')) return;
          S.wrong = {}; S.qstats = {}; S.history = []; S.result = null; S.session = null;
          store.del('active'); store.del('result');
        }
        persist();
        render();
        break;
      default: break;
    }
  });

  document.addEventListener('submit', async (e) => {
    const sf = e.target.closest('[data-action="short-form"]');
    if (sf) {
      e.preventDefault();
      if (S.session && S.view === 'study') studyShort([...sf.querySelectorAll('input.short-input')].map((x) => x.value.split(SUB_SEP).join('')).join(SUB_SEP));
      return;
    }
    const form = e.target.closest('[data-action="owner-form"]');
    if (!form) return;
    e.preventDefault();
    const code = form.querySelector('input').value;
    if (await tryOwnerCode(code)) { toast('전체 문제집을 열었습니다'); go('home', false); }
    else { toast('코드가 맞지 않습니다'); }
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!el.dataset || !el.dataset.action) return;
    const p = S.prefs;
    if (el.dataset.action === 'unit') {
      const keys = new Set(selectedUnitKeys());
      if (el.checked) keys.add(el.value); else keys.delete(el.value);
      p.unitsBy[curTerm()] = S.units.map((u) => u.key).filter((k) => keys.has(k));
      savePrefs();
      renderHome();
    } else if (el.dataset.action === 'print-opt' && S.print) {
      S.print.opts = Object.assign({}, S.print.opts, { [el.dataset.key]: el.checked });
      store.set('print', S.print);
      const y = window.scrollY;
      renderPrint();
      window.scrollTo(0, y);
    } else if (el.dataset.action === 'opt') {
      p[el.dataset.key] = el.checked;
      savePrefs();
      renderHome();
    }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t.dataset) return;
    if (t.dataset.action === 'print-title' && S.print) {
      S.print.title = t.value.slice(0, 40);
      store.set('print', S.print);
      const title = document.querySelector('.print-paper .paper-title');
      if (title) title.innerHTML = examTitle('shared', S.print.title);
      document.querySelectorAll('.sheet-title').forEach((h) => { h.textContent = h.textContent.replace(/— .*$/, `— ${S.print.title || 'GMP 바이오공정'}`); });
    } else if (t.dataset.action === 'name') {
      S.prefs.name = t.value.slice(0, 40);
      savePrefs();
    } else if (t.dataset.action === 'short' && t.dataset.sub != null && S.session) {
      const it = S.session.items[Number(t.dataset.i)];
      const q = S.qById.get(it.id);
      const parts = subTexts(q, it.text);
      parts[Number(t.dataset.sub)] = t.value.split(SUB_SEP).join('').slice(0, 120);
      examEssayInput(Number(t.dataset.i), parts.join(SUB_SEP));
    } else if ((t.dataset.action === 'essay' || t.dataset.action === 'short') && S.session) {
      examEssayInput(Number(t.dataset.i), t.value);
    } else if (t.dataset.action === 'study-essay' && S.session) {
      S.session.items[S.session.idx].text = t.value.slice(0, 4000);
      saveActive();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('omr-open')) { toggleOmr(false); return; }
    if (S.view !== 'study' || !S.session || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
    const s = S.session;
    const item = s.items[s.idx];
    const q = S.qById.get(item.id);
    if (!isWritten(q) && /^[1-9]$/.test(e.key) && item.pick == null) {
      const d = Number(e.key) - 1;
      if (d < item.order.length) { e.preventDefault(); studyPick(d); }
    } else if ((e.key === 'Enter' || e.key === 'ArrowRight') && isDone(item)) {
      if (e.target && e.target.tagName === 'BUTTON' && e.key === 'Enter') return;
      e.preventDefault();
      studyNext();
    }
  });

  // 창을 닫거나 다른 앱으로 갈 때 경과 시간을 저장(돌아오면 이어서 셈)
  const pause = () => {
    const s = S.session;
    if (S.view !== 'exam' || !s || !s.started || !s.runningSince) return;
    s.elapsedSec = currentElapsed(s);
    s.runningSince = document.visibilityState === 'hidden' ? 0 : Date.now();
    saveActive();
  };
  document.addEventListener('visibilitychange', () => {
    const s = S.session;
    if (document.visibilityState === 'hidden') pause();
    else if (S.view === 'exam' && s && s.started && !s.runningSince) s.runningSince = Date.now();
  });
  window.addEventListener('pagehide', pause);

  window.addEventListener('beforeprint', () => {
    document.querySelectorAll('details').forEach((d) => { d.dataset.wasOpen = d.open ? '1' : ''; d.open = true; });
  });
  window.addEventListener('afterprint', () => {
    document.querySelectorAll('details').forEach((d) => { if (d.dataset.wasOpen === '') d.open = false; });
  });

  // ---------------------------------------------------------------- 시작
  async function init() {
    applyTheme();
    history.replaceState({ view: 'home' }, '');
    try {
      await loadBank();
      await checkOwner();
      // 보관함이 비어 있으면 마지막 결과(예전 버전에서 저장된 유일한 시험지)를 첫 기록으로 옮긴다
      if (!S.papers.length) {
        const last = store.get('result', null);
        if (last && last.entry && last.session && Array.isArray(last.session.items) && last.session.mode !== 'shared') {
          S.papers.push({ session: last.session, entry: last.entry });
          savePapers();
        }
      }
      S.view = 'home';
      if (/^#set=/.test(location.hash)) {
        S.shared = decodeSet(location.hash);
        if (S.shared.items.length) store.set('sharedLast', { items: S.shared.items, title: S.shared.title, missing: 0, createdAt: S.shared.createdAt });
        S.view = 'shared';
      }
    } catch (err) {
      S.loadError = err.message;
      S.view = 'error';
    }
    render();
  }
  init();
})();
