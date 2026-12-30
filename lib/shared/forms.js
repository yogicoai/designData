/* 팀별 요청서 양식 (2026-11-18)
   첫 단계에서 고른 팀에 따라 요청 유형 · 두 번째 칩(채널/시스템) · 목표/기획 문구 · 산출물 종류 · 일정 이름이 바뀐다.
   디자인 = 원본 아티팩트 양식 그대로. 개발 = 11-18 적용. VMD = 12-24 VMD 팀 순서도로 따로(제작물 종류 → 매장별 수량 · POP 내용 · 도착 요청일 · 기본 10영업일).
   항목을 바꾸려면 이 파일만 고치면 된다. */
import { TYPES, OLD_TYPES, CHANNELS, KINDS, QUICK, LEAD, teamsOf } from './constants.js';
import { josa } from './josa.js';
import { fmtKst, parse, WD } from './dates.js';

/* 프로모션 페이지 (12-09) — 개발이 꼭 함께(needDev) · 기획안에 쿠폰 번호 · 이벤트페이지 노출상품 URL 칸(선택 — 등록 시각이 남음) */
const PROMO = ['프로모션 페이지'];

const kmap = (kinds) => Object.fromEntries(kinds.map((x) => [x.k, x]));

/* 노출 채널별 산출물 (12-09 사용자: "요청 채널에 따라 산출물 선택하는 창") — 기본 정보에서 고른 채널마다
   산출물 단계에 고르는 줄이 생김. 종류 이름 = '채널 산출물'(예: '자사몰 메인롤링')이라 서버 검사 · 엑셀 · 워드 · Flow 요약은 그대로.
   목록에 없는 채널(오픈마켓 · 오프라인 매장 · B2B · 기타)은 [직접 입력]만.
   규격 = 12-09 사용자가 준 값(자사몰 · 스마트스토어). 스마트스토어 상품상세페이지 · 인스타그램은 받은 값이 없어 원래 앱 값(상세페이지 860 · 인스타 표준)
   메인롤링은 웹 · 모바일 규격이 둘이라 이름을 '메인롤링 웹/모바일'로 (같은 날 사용자 — 항목이 늘지 않게 버튼은 하나, 규격 칸에 둘 다) */
const BY_CHANNEL = {
  자사몰: [
    { k: '메인롤링 웹/모바일', size: '웹 1920×600 / 모바일 750×900' },
    { k: '상세배너', size: '800×250' },
    { k: '혜택배너', size: '776×240' },
    { k: '상품상세페이지', size: '가로 800px' },
    // 메인롤링을 누르면 열리는 이벤트 페이지도 만듦(12-09 사용자: "메인롤링 안에서의 이벤트 페이지 제작도") — 규격은 안 적음(사용자)
    { k: '이벤트페이지 디자인 웹/모바일', size: '' },
    { k: '팝업이미지', size: '600×600' },
  ],
  스마트스토어: [
    { k: '메인롤링 웹/모바일', size: '웹 1920×860 / 모바일 750×1350' },
    { k: '상세배너', size: '800×650' },
    { k: '상품상세페이지', size: '가로 860px' },
    { k: '이벤트페이지', size: '가로 800px / 세로 유동' }, // 12-29 디자인팀
  ],
  인스타그램: [{ k: '피드(1:1)', size: '1080×1080' }, { k: '피드(4:5)', size: '1080×1350' }, { k: '스토리', size: '1080×1920 (9:16)' }],
};
export const chKind = (ch, sub) => `${ch} ${sub}`;
/* 채널 줄의 [직접 입력] = '<채널> 기타' (비고에 무엇인지) — 채널 '기타'는 그냥 '기타' */
export const chEtc = (ch) => (ch === '기타' ? '기타' : `${ch} 기타`);
const chKinds = (by) => CHANNELS.flatMap((ch) => [
  ...(by[ch] || []).map((x) => ({ ...x, k: chKind(ch, x.k), ch })), // paper · fixed 같은 표시도 그대로 (12-11 VMD)
  ...(ch === '기타' ? [] : [{ k: chEtc(ch), size: '', ch }]),
]);
/* 채널을 고른 뒤 '채널과 상관없는 산출물' 줄 (채널 줄과 겹치는 배너 · 피드는 뺌) */
const QUICK_ETC = ['이벤트·기획전 페이지', '상세페이지', '썸네일', '카카오·문자 이미지', '인쇄물(POP·리플렛)', '영상·모션'];

/* 기획안 내용 = 고정 칸 (12-09 사용자: "기획안 내용을 변경 — 각각의 요소를 하나의 입력창으로 고정, 필수는 아니지만 거기다 입력하게").
   같은 날 "메인 타이틀 · 서브 타이틀 · 기간은 필수로" → req 칸. 나머지(혜택 · 유의사항 · 프로모션 쿠폰 · 대표 상품)는 선택.
   대표 상품도 같은 날 "상품명 · 색상 · 품번 없이 상품명만 · 필수 아님 · 하나로 합치기" → 이 칸 하나(예전 대표 상품 줄 · 자사몰 읽기 · 상품 추가는 없앰).
   칸마다 따로 적고, 저장은 예전 '필수 문구 · 카피'(copy) 글 하나에 '메인 타이틀: …' 한 줄씩 — 엑셀 · 워드 · 진행 기록 · 예전 화면이 그대로 읽음.
   고칠 때 · 상세에서는 글을 다시 칸으로 나눔(copyFields). 예전에 자유롭게 쓴 글은 통째로 COPY_ETC 한 칸 */
const COPY_FIELDS = [
  { k: 'main', label: '메인 타이틀', req: true, ph: '예) 연말 단 한 번, 최대 50% 할인' },
  { k: 'sub', label: '서브 타이틀', req: true, ph: '예) 올해 가장 사랑받은 제품을 특별한 가격에' },
  // 12-29 디자인팀: 글로 적지 않고 달력에서 고름. free = 예전에 글로 적은 기간도 받음(그대로 보여 주고, 달력에서 고르면 바뀜)
  { k: 'period', label: '기간', req: true, ui: 'period', marks: ['상시', '미정'], free: true },
  /* 개발이 함께하는 요청에서만 보이고 그때는 필수(dev — copyOn · copyReq). 12-09 사용자: "개발자가 들어갔다면 그 개발에 뭐를 맡길지 —
     기간 아래 · 필수 · 비개발자도 알기 쉬운 이름 · 12월 이벤트 개발 요소를 예시로 회색 글자". 예시 = 12월 WINTER FESTA 개발 전달 README */
  {
    k: 'dev', label: '개발팀에 맡길 일', req: true, dev: true, by: ['개발'],
    ph: '예) 12월 ‘쇼핑지원금 뽑기’ — 로그인한 회원만, ID당 1회 + 카카오톡 공유하면 1회 더(처음 공유할 때만)\n'
      + '뽑으면 쿠폰 지급: 2,000원(2만 원 이상 구매) ~ 25,000원(40만 원 이상) · 추가 뽑기는 적립금 3,000원\n'
      + '무료배송 쿠폰 받기: 계정당 1회, 다시 누르면 ‘이미 발급된 쿠폰입니다’\n'
      + '결과 창 버튼: [쿠폰함에서 확인하기] · [적립금 사용하러 가기] 페이지로 이동',
    hint: '기능마다 누가 · 몇 번 · 무엇을 받는지, 버튼을 누르면 어떻게 되는지 정확히 적어 주세요.',
  },
  { k: 'benefit', label: '혜택 · 가격', by: ['디자인', '개발'], ph: '예) 전 품목 최대 50% 할인 · 2개 이상 사면 10% 더' },
  { k: 'notice', label: '유의사항', ph: '예) 일부 품목 제외 · 다른 쿠폰과 함께 쓸 수 없음' },
  { k: 'coupon', label: '프로모션 쿠폰', by: ['개발'], ph: '예) 5만 원 이상 구매 시 10% 할인 쿠폰 · 1인 1회' },
  /* 쿠폰 번호 · 이벤트페이지 노출상품 URL = 프로모션 페이지에서만 보임(types). 12-09 사용자(개발): "쿠폰 번호와 하단 이벤트 상품 URL 은
     프로모션이면 꼭 받아야 하는데 이벤트 전날 주곤 해서" → 처음엔 필수 · '미정' 안 받음 → 같은 날 "필수값은 아니고, 마지막 추가한 날짜가
     표시되게 — 언제 등록되었다고" → 선택 칸 + stamp: 적거나 바꾼 시각을 requests.copyAt 에 남겨 상세 [요청서] · 워드에 '12/23 15:20 등록'.
     이름도 같은 날 '이벤트 상품 URL' → '이벤트페이지 노출상품 URL', 자리는 쿠폰 번호 바로 아래 */
  {
    k: 'couponNo', label: '쿠폰 번호', by: ['개발'], types: PROMO, stamp: true,
    ph: '예) 쇼핑지원금 2,000원 — 6000000000000000001\n무료배송 쿠폰 — 6000000000000000002',
    hint: '다운로드 쿠폰마다 이름과 카페24 쿠폰 번호를 한 줄씩 적어 주세요.',
  },
  {
    k: 'urls', label: '이벤트페이지 노출상품 URL', by: ['개발'], types: PROMO, stamp: true,
    ph: '예) https://yogibo.kr/product/detail.html?product_no=39\nhttps://yogibo.kr/product/detail.html?product_no=40',
    hint: '이벤트 페이지에 노출할 상품 주소(또는 상품 번호)를 한 줄에 하나씩 적어 주세요.',
  },
  { k: 'hero', label: '대표 상품', ph: '예) 요기보 맥스 https://yogibo.kr/…\n요기보 서포트 https://yogibo.kr/…', hint: '상품마다 이름과 상품 링크를 한 줄에 적어 주세요.' },
];

/* 개발이 함께하는지 (12-09) — '개발팀에 맡길 일' 칸을 보이고 필수로 · 프로모션 페이지(needDev)는 개발이 꼭 함께 */
export const hasDev = (teams) => (teams || []).includes('개발');
export const needsDev = (cfg, type) => !!cfg?.needDev?.types.includes(type);

/* 수정할 페이지 URL (12-10 사용자: "개발 쪽 간단 요청이어도 수정 원하는 URL 링크를 받아야 해 — 개발자를 골랐을 때") → requests.url 글(여러 줄).
   간단 요청 = 개발을 고르면(주 담당이든 함께든) 필수 · 프로젝트 요청서 = 개발 양식(DEV.url)이면 필수 — 새로 만드는 일(opt 유형)만 선택.
   주소가 없는 일이면 '없음'이라고 적으면 됨. 화면 · 서버가 같은 함수로 검사
   12-11 사용자 "수정할 페이지 URL 필수는 아니야 · 개발단에서는" → 간단 요청 · 개발 요청서 모두 선택(칸은 그대로 보임). 다시 필수로 = required: true */
export const PAGE_URL = {
  label: '수정할 페이지 URL', short: '수정할 페이지', // short = 상세 · Flow 요약 · 확인 요약
  ph: '예) https://yogibo.kr/…\n여러 개면 한 줄에 하나씩 적어 주세요.',
  hint: '고칠 페이지가 있으면 주소를 적어 주세요.',
  required: false,
  opt: ['새 앱·도구 만들기'],
  miss: '수정할 페이지 URL을 적어 주세요.',
};
export const urlQuick = (teams) => hasDev(teams); // 간단 요청 — 보임
export const urlQuickReq = (teams) => !!PAGE_URL.required && hasDev(teams); // 간단 요청 — 필수 (12-11 선택)
export const urlForm = (cfg) => !!cfg?.url; // 프로젝트 요청서 — 보임
export const urlFormReq = (cfg, type) => !!PAGE_URL.required && !!cfg?.url && !cfg.url.opt?.includes(type); // 프로젝트 요청서 — 필수 (12-11 선택)
/* 칸이 이 요청에 해당하는지 — dev 칸은 개발이 함께할 때만, types 칸(쿠폰 번호 · 이벤트페이지 노출상품 URL)은 그 요청 유형일 때만,
   kinds 칸(VMD 행잉 배너)은 그 제작물을 골랐을 때만. old = 예전 양식의 칸(적어 둔 글이 있을 때만 보임) */
const copyFor = (x, teams, type, items) => !x.old && (!x.dev || hasDev(teams)) && (!x.types || x.types.includes(type)) && (!x.kinds || (items || []).some((it) => x.kinds.includes(it.kind)));
/* 보일 칸 — 해당하지 않아도 적어 둔 글이 있으면 보임(개발을 빼거나 유형을 바꿔도 글이 숨지 않게) */
export const copyOn = (x, teams, vals, type, items) => copyFor(x, teams, type, items) || !!String(vals?.[x.k] || '').trim();
/* 필수 칸 */
export const copyReq = (x, teams, type, items) => !!x.req && copyFor(x, teams, type, items);

/* 행사 기간 칸(ui: 'period', VMD) 글 = '2027-01-01 ~ 2027-01-17' 또는 '상시' ↔ { always, from, to } */
export const ALWAYS = '상시';
const PERIOD_RE = /^(\d{4}-\d{2}-\d{2})?\s*~\s*(\d{4}-\d{2}-\d{2})?$/;
/* other = 날짜로 읽을 수 없는 글('미정' · 예전에 글로 적은 기간) */
export function periodOf(v) {
  const t = String(v || '').trim();
  if (t === ALWAYS) return { always: true, from: '', to: '', other: '' };
  const m = PERIOD_RE.exec(t);
  return { always: false, from: m?.[1] || '', to: m?.[2] || '', other: m ? '' : t };
}
export const periodText = ({ always, from, to }) => (always ? ALWAYS : from || to ? `${from} ~ ${to}`.trim() : '');
export const dayText = (s) => { const d = parse(s); return d ? `${s} (${WD[d.getDay()]})` : s; };
function periodMiss(x, v) {
  const { always, from, to, other } = periodOf(v);
  if (always || (x.free && other)) return '';
  if (!from && !to) return `${josa(x.label, '을')} 골라 주세요.\n${x.marks?.includes('미정') ? '아직 정해지지 않았으면 ‘미정’을' : '기간이 없으면 ‘상시’를'} 골라 주세요.`;
  const nm = x.free ? '' : '행사가 ';
  if (!from || !to) return `${nm}${from ? '끝나는' : '시작하는'} 날도 골라 주세요.`;
  return from > to ? `${nm}끝나는 날이 시작하는 날보다 앞이에요.` : '';
}
/* 필수 칸 하나 검사 → 안내 글('' = 괜찮음). 비었으면 '…을 적어 주세요.' (‘미정’은 받음) */
export function copyMiss(x, v) {
  if (x.ui === 'period') return periodMiss(x, v);
  return String(v || '').trim() ? '' : `${josa(x.label, '을')} 적어 주세요.`;
}

const DESIGN = {
  team: '디자인',
  lead: LEAD, // 기본 작업 기간(영업일) — 이보다 짧으면 촉박 사유를 받음. VMD 는 10 (12-11)
  intro: '프로젝트 이름과 작업 종류를 알려 주세요.\n디자인팀이 확인하고, 필요하면 미팅을 요청해요.',
  titlePh: '예) 12월 연말 기획전 상세페이지',
  types: TYPES,
  typesOld: OLD_TYPES,
  // 프로모션 페이지는 개발 작업이 꼭 들어감(12-09 사용자) — 고르면 짧은 안내 + [개발 추가], 개발이 없으면 못 보냄(화면 · 서버).
  // 문구는 사용자 "개발자를 협업에 추가해 주세요 정도로 — 친절하게 넣을 필요 없음"
  needDev: { types: PROMO, note: '프로모션 페이지 진행 시 개발자를 협업에 추가해 주세요.' },
  chips: { label: '노출 채널', options: CHANNELS, etcPh: '기타 채널을 적어 주세요. 예) 카카오톡 채널, 유튜브' },
  place: null,
  step2: { title: '기획 내용', sub: '디자인팀이 미팅 없이도 이해할 수 있게 적어 주세요.\n기획안 파일 · 피그마 주소는 ‘기획안 · 원본 자료’에, 참고할 이미지는 아래 ‘참고 자료’에 넣어 주세요.' },
  // 12-08 사용자: '목표 및 목적 · 타깃' 칸은 뺌(기획안 '기획 배경'에 적으면 됨). 예전 요청에 남은 값은 aimLabel 이름으로 그대로 보여 줌
  goal: null,
  target: null,
  /* 대표 상품 줄(12-07 기획전 필수 · 12-08 자사몰 읽기)은 12-09 사용자 "상품명만 · 필수 아님 · 하나로 합치기"로 없앰 → 기획안 '대표 상품' 칸.
     예전 요청에 남은 줄(products)은 상세 · 엑셀 · 워드 · Flow 요약에 '대표 상품'으로 그대로 보임 */
  // 기획안 내용 = 위 고정 칸(copy — 메인 타이틀 · 서브 타이틀 · 기간만 필수) + 아래 자유 글(plan, '그 밖의 내용' — 선택)
  // [기획안 양식 넣기]는 없앰(12-09 사용자) — 기획안 파일 · 피그마 주소는 아래 source 칸, 여기는 자유롭게
  plan: { label: '기획안 내용', more: '그 밖의 내용', optional: true, ph: '기획안 칸에 없는 내용을 자유롭게 적어 주세요.\n이미지는 붙여 넣거나 끌어다 놓으면 바로 들어가요.' }, // 참고 자료 아래에 있어서 '위 칸'이라 안 함
  copy: { label: '기획안 항목', fields: COPY_FIELDS, hint: '* 칸이 아직 정해지지 않았으면 ‘미정’이라고 적어도 돼요.\n산출물마다 다르면 줄을 바꿔 산출물 이름을 앞에 붙여 주세요.' },
  /* 기획안 · 원본 자료 = 기획안 칸 '대표 상품' 바로 아래 (12-09 사용자: "피그마 URL 을 넣거나 PDF · 엑셀 · JPG 등 파일을 올려도 된다고 + 파일 첨부").
     링크 = 예전 '기획안 · 원본 자료 링크'(files 글), 파일 = 첨부 파일(refFiles — 여기서 올린 이미지도 썸네일 말고 파일 줄). 개발은 source 없음(예전처럼 참고 자료 안) */
  source: { label: '기획안 · 원본 자료', ph: '피그마 URL 주소를 넣거나, 기획안 파일(PDF · 엑셀 · JPG 등)을 첨부해 주세요.', note: 'PPT · PSD · AI · ZIP 등 어떤 파일이든 되고, 용량 제한이 없어요.' },
  /* 개발이 함께하는 요청 (12-29 디자인팀: "디자인 · 개발 필요 항목이 겹쳐 보여서 헷갈림 — 딱지 + 디자인 → 개발 순서로").
     기획 단계를 디자인 묶음(타이틀 · 기간 · 대표 상품 · 기획서 · 레퍼런스) → 개발 묶음으로 나누고 칸마다 팀 딱지. 어느 팀 칸인지 = COPY_FIELDS 의 by(없으면 디자인).
     디자인팀이 꼭 받아야 하는 것(대표 상품 · 기획서나 기획안 링크/파일 · 레퍼런스)은 이때만 필수 — splitMiss. 저장하는 글의 칸 순서는 그대로 */
  split: {
    parts: { 디자인: { title: '디자인에 필요한 내용', sub: '디자인팀이 시안을 만들 때 봐요.' }, 개발: { title: '개발에 필요한 내용', sub: '개발팀이 기능을 만들 때 봐요.' } },
    sub: '팀별로 필요한 내용을 나눠 두었어요. 칸 이름 옆 딱지가 그 내용을 볼 팀이에요.\n먼저 디자인에 필요한 내용을, 이어서 개발에 필요한 내용을 적어 주세요.',
    plan: '기획서 (상세)', planHint: '여기에 직접 적거나, 아래 ‘기획안 · 원본 자료’에 링크 · 파일을 넣어 주세요. 하나만 있어도 돼요.',
    planPh: '페이지 구성과 들어갈 내용을 자세히 적어 주세요.\n이미지는 붙여 넣거나 끌어다 놓으면 바로 들어가요.',
    first: ['main', 'sub', 'period', 'hero'], // 기획서 앞에 오는 칸
  },
  heroImages: true, // '대표 상품' 칸에 상품 이미지 (requests.heroImages — refImages 가운데 어느 것인지)
  step3: { title: '산출물 목록', sub: '기본 정보에서 고른 노출 채널마다 필요한 것을 골라 주세요.\n여러 개도 한 번에 요청할 수 있어요.' },
  items: { label: '산출물', size: '규격', notePh: '예) 썸네일 2종 A/B', empty: '위에서 필요한 산출물을 골라 주세요.\n예) 자사몰 메인롤링 웹/모바일 1 + 인스타그램 피드 3 + 스토리 2', hint: '규격은 종류에 맞춰 저절로 채워져요.\n비어 있거나 채널 가이드와 다르면 직접 적어 주세요.' },
  kinds: [...chKinds(BY_CHANNEL), ...KINDS],
  byChannel: BY_CHANNEL,
  quick: QUICK,
  quickEtc: QUICK_ETC,
  step4: { sub: '업로드(라이브) 날짜에 맞춰 디자인팀이 일정을 정해요.' },
  draft: { label: '1차 시안 공유일', hint: '1차 시안을 받고 싶은 날', short: '시안' }, // 12-09 사용자: '희망 시안 공유일' → '1차 시안 공유일'
  live: { label: '업로드(라이브) 날짜', hint: '실제로 올라가거나 인쇄가 들어가는 날', short: '라이브' },
  meet: '시작하기 전에 디자인팀과 미팅을 원해요',
  // 기획 단계 아래 '참고 자료' 묶음의 안내 (12-09 자료 단계를 기획 단계로 합침 — 예전 5단계 '자료'라서 이름이 step5)
  step5: { sub: '참고할 이미지를 넣고, 어디를 참고하면 되는지 적어 주세요.' },
  filesPh: '한 줄에 하나씩 적어 주세요.\n예) Flow 게시물 링크, 제품 사진 폴더',
  // 이미지 칸 이름 (작성 화면 · 상세 · 워드). note 가 있으면 이미지 칸 위에 안내로 보여 줌
  refs: { label: '레퍼런스 이미지', short: '레퍼런스', desc: '레퍼런스 설명 · 링크', note: '' },
  refPh: '이미지에서 참고할 점이나 사례 링크를 적어 주세요.\n예) 1번 이미지의 색감과 배치',
};

/* ── VMD ── 12-24 VMD 팀 의견 + 순서도로 다시 짬 (12-11 양식을 대신함).
   · 요청 유형 = 새로 제작 · 재제작 · 추가 출력 · 기타(무엇인지 한 줄 — typeEtc). 노출 채널은 안 물음(매장은 산출물에서 고름)
   · 산출물 = 제작물 종류 → 규격 → 매장 → 매장별 수량, 제작물마다 따로(byStore — components/PopItems.jsx).
     전사 프로모션 POP(fixed)는 전매장 고정이라 매장 · 규격 · 수량을 안 물음
   · 기획 단계 이름 = 'POP 내용' — 행사 기간 · 혜택(한 줄에 하나) · 행잉 배너 최대 할인율(전사 프로모션 POP 일 때만) · 하단 유의사항
   · 1차 시안 공유일은 안 물음(draft.ask) — VMD 담당이 상세의 '시안' 날짜에 적음
   · 보내기 전에 '발주한 뒤 바뀌면 늦어질 수 있어요' 확인 체크(agree)
   12-11 ~ 12-24 에 들어온 요청(유형 'POP·안내물 제작·변경' · 종류 '오프라인 매장 …' · 글 '내용: …')은 그대로 보이고, 고칠 때도 받음 */
export const FIXED_SIZE = '매장별 고정 (규격 · 수량)';
export const SIDES = ['단면', '양면'];
const PAPER = { size: '', sizes: ['A5', 'A4', 'A3', 'A2'], own: true, side: true }; // own = 규격 [직접 입력] · side = 단면/양면도 고름
const ALL_POP = '전사 프로모션 POP';
const VMD_KINDS = [
  { k: ALL_POP, size: FIXED_SIZE, fixed: true },
  { k: '팝업 프로모션 POP', ...PAPER },
  { k: '특가 POP', ...PAPER },
  { k: '기타 POP', ...PAPER },
  { k: '가격표', size: '', sizes: ['168×51mm', '168×68mm'] },
  { k: '리플렛', ...PAPER },
  { k: '기타', ...PAPER, free: true }, // [+ 직접 입력] — 무엇인지는 items[].name
];
const VMD = {
  ...DESIGN,
  team: 'VMD',
  lead: 10,
  /* 팀에서 VMD 를 고르면 바로 아래 안내. quick 줄은 누르면 간단 요청으로 */
  away: {
    title: '이런 일은 다른 곳으로 요청해 주세요',
    rows: [
      { what: '매장 이슈 (파손 · 수리 · 교체)', to: 'Flow ‘매장 VMD’' },
      { what: '팝업 공간 · 집기 준비', to: 'Flow' },
      { what: '기존 POP 문구 · 가격만 수정', to: '간단 요청', quick: true },
    ],
  },
  step1: { title: '누가, 어떤 작업을 요청하나요?' },
  intro: '프로젝트 이름과 작업 종류를 알려 주세요.\nVMD 담당이 확인하고, 필요하면 미팅을 요청해요.',
  titlePh: '예) 1월 전사 프로모션 POP',
  types: ['새로 제작', '재제작 · 추가 출력', '기타'],
  typeDesc: { '새로 제작': 'VMD가 시안부터 만들어요', '재제작 · 추가 출력': '이미 있는 시안으로 다시 뽑거나 수량을 늘려요', 기타: 'B2B용 제작물 등은 여기에 적어 주세요' },
  typeEtcPh: '예) B2B 행사용 배너, 제안용 리플렛',
  typesOld: ['POP·안내물 제작·변경', ...OLD_TYPES, ...TYPES],
  split: null,
  heroImages: false,
  needDev: null,
  chips: { ...DESIGN.chips, options: [], legacy: CHANNELS }, // 안 물음 — 예전 요청에서 고른 값만 그대로 남음
  step3: { title: '무엇을, 어느 매장에, 몇 장?', sub: '제작물 종류를 먼저 고르고, 규격 · 매장 · 수량을 정해 주세요.\n제작물이 여러 개면 매장과 수량을 제작물마다 따로 고를 수 있어요.' },
  items: { ...DESIGN.items, notePh: '예) 폼보드 부착, 계산대 옆 거치' },
  kinds: VMD_KINDS,
  byStore: true,
  byChannel: null,
  quick: [],
  quickEtc: [],
  step2: { label: 'POP 내용', title: 'POP에 무엇을 적나요?', sub: 'POP에 들어갈 내용을 칸마다 나눠 적어 주세요.\n시안 · 사진 · 기존 POP 파일은 아래 ‘첨부 파일’과 ‘참고 자료’에 넣어 주세요.' },
  copy: {
    label: 'POP 내용',
    fields: [
      { k: 'text', label: '내용', old: true }, // 12-11 양식의 글 한 칸 — 예전 요청에 적은 글만 보임
      { k: 'when', label: '행사 기간', req: true, ui: 'period' },
      COPY_FIELDS.find((x) => x.dev), // 개발이 함께할 때만
      { k: 'perks', label: '혜택', ui: 'list', ph: ['예) 드롭 20% OFF', '예) 전 제품 10% OFF (프리미엄 이상 5% 추가 할인)', '예) 구매 고객 전원 키링 증정'] },
      { k: 'hang', label: '행잉 배너 · 최대 할인율', req: true, kinds: [ALL_POP], ui: 'short', ph: '예) 20%', hint: '행잉 배너에는 최대 할인율만 크게 들어가요.' },
      { k: 'foot', label: '하단 유의사항', ph: '예) 키링은 현장에서 랜덤으로 증정됩니다.\n키링은 당일 결제 건당 1개 증정됩니다.', hint: 'POP 아래쪽에 작게 들어가는 문구예요. 한 줄에 하나씩 적어 주세요.' },
    ],
    hint: '',
  },
  plan: { ...DESIGN.plan, label: 'POP 내용', ph: '위 칸에 없는 내용만 적어 주세요.' },
  source: { label: '첨부 파일', ph: '시안 · 매장 사진 · 기존 POP 파일을 첨부하거나, 피그마 · 드롭박스 링크를 적어 주세요.', note: 'PDF · 이미지 · AI · ZIP 등 어떤 파일이든 되고, 용량 제한이 없어요.' },
  refProjects: true, // 참고 자료에 '참고 프로젝트'(진행했던 요청 링크, 12-11) — 다른 팀에도 쓰려면 그 양식에 이 줄
  refs: { label: '이미지', short: '이미지', desc: '이미지 설명 · 링크', note: '' }, // 참고 자료 = 시안 · 매장 사진 (12-11)
  refPh: '이미지에서 볼 점을 적어 주세요.\n예) 1번 사진 계산대 옆 자리에 설치',
  step5: { sub: '시안 · 매장 사진처럼 같이 볼 이미지를 넣어 주세요.' },
  step4: { title: '매장에 언제 도착해야 하나요?', sub: '도착 요청일에 맞춰 VMD 담당이 일정을 정해요.\n외주 제작 기간이 있어서 기본 작업 기간은 영업일 10일이에요.' },
  draft: { ...DESIGN.draft, ask: false },
  live: { label: '도착 요청일', hint: '매장에 제작물이 도착해야 하는 날', short: '도착' },
  meet: '시작하기 전에 VMD 담당과 미팅을 원해요',
  send: 'VMD에 요청 보내기',
  agree: '발주한 뒤 문구나 수량이 바뀌면 다시 제작해야 해서, 도착일이 늦어질 수 있어요. 확인했어요.',
};

/* 매장 고르기 — 이름은 매장 DB 에서 그때그때(/api/stores, 12-11). '전매장' = 고정 매장 5곳(순서 = VMD 팀), 나머지 운영 매장은 팝업 */
export const STORES = ['현대미아', '신세계센텀시티몰', '롯데안산', '롯데동탄', '스타필드하남', '갤러리아광교', '타임빌라스수원', '현대킨텍스']; // 매장 DB 를 못 읽을 때만 (12-11 에 읽은 이름)
const FIXED_STORES = ['미아', '센텀', '안산', '동탄', '하남'];
export function splitStores(names) {
  const pop = [...(names?.length ? names : STORES)];
  const fixed = FIXED_STORES.flatMap((k) => {
    const i = pop.findIndex((s) => s.includes(k) && !s.includes('팝업'));
    return i < 0 ? [] : pop.splice(i, 1);
  });
  return { fixed, pop };
}
export const NO_STORE = '매장 외'; // 요청 유형 '기타'(B2B 등)는 보낼 매장이 없을 수 있음

/* 규격 글 'A4 양면' ↔ { base: 'A4', side: '양면' } */
export function splitSize(v) {
  const m = /^(.*?)\s*(단면|양면)?$/.exec(String(v || '').trim());
  return { base: m[1], side: m[2] || '' };
}
export const joinSize = (base, side) => (String(base || '').trim() ? [String(base).trim(), side].filter(Boolean).join(' ') : '');

/* 산출물 한 줄 보여 주기 — name 은 [직접 입력] 제작물 이름, stores = [{ k: 매장, n: 수량, pop? }](qty 는 그 합계) */
export const itemName = (x) => x?.name || x?.kind || '';
export const itemFixed = (x) => x?.size === FIXED_SIZE;
export const storeName = (s) => (s.pop ? `팝업 (${s.k || '이름 없음'})` : s.k);
export const storesText = (x) => (x?.stores || []).map((s) => `${storeName(s)} ${s.n}`).join(' · ');
export const itemQty = (x) => (itemFixed(x) ? '매장별 고정' : `${x.qty}${x.stores?.length ? '장' : '개'}`);
export function itemLine(x) {
  if (itemFixed(x)) return `${itemName(x)} (전매장 · 매장별 고정)`;
  const more = [x.size || (x.stores?.length ? '규격 미정' : ''), storesText(x)].filter(Boolean).join(' / ');
  return `${itemName(x)} ${itemQty(x)}${more ? ` (${more})` : ''}`;
}
/* 총 수량 — '총 60장 + 전사 프로모션 POP(매장별 고정)'. 고정 제작물은 수량을 안 적으므로 빠진 것을 밝힘 (12-28) */
export function itemsTotal(items, unit = '장') {
  const n = (items || []).reduce((a, x) => a + (itemFixed(x) ? 0 : Number(x.qty) || 0), 0);
  const fixed = (items || []).filter(itemFixed).map(itemName).join(' · ');
  return n ? `총 ${n}${unit}${fixed ? ` + ${fixed}(매장별 고정)` : ''}` : '';
}
/* 매장별로 모아 보기 (12-28) → [{ name: 매장, qty: 합계, rows: [{ name, size, note, n }] }]. 매장 고정 제작물은 '전매장' 한 줄(qty · n 없음)
   매장 없이 수량만 적힌 예전 줄이 섞여 있으면 빠지는 것이 생기므로 [] */
export function byStores(items) {
  const list = items || [];
  if (!list.some((x) => x.stores?.length) || list.some((x) => !itemFixed(x) && !x.stores?.length)) return [];
  const map = new Map();
  for (const x of list) for (const s of x.stores || []) {
    const name = storeName(s);
    if (!map.has(name)) map.set(name, { name, pop: !!s.pop, qty: 0, rows: [] });
    const g = map.get(name);
    g.qty += Number(s.n) || 0;
    g.rows.push({ name: itemName(x), size: x.size || '', note: x.note || '', n: Number(s.n) || 0 });
  }
  const fixed = list.filter(itemFixed).map((x) => ({ name: itemName(x), size: '', note: x.note || '', n: null }));
  const all = [...map.values()];
  return [...(fixed.length ? [{ name: '전매장', qty: null, rows: fixed }] : []), ...all.filter((g) => !g.pop), ...all.filter((g) => g.pop)];
}
/* 요청서를 고쳤을 때 제작물 · 매장 수량이 어떻게 바뀌었는지 한 줄씩 (12-28) — '특가 POP · 스타필드하남 6장 → 8장'. 매장이 없는 양식(디자인 · 개발)은 [] */
export function itemChanges(was, now) {
  const a = [...(was || [])];
  const b = [...(now || [])];
  if (![...a, ...b].some((x) => x.stores?.length || itemFixed(x))) return [];
  const twice = (l) => new Set(l.map(itemName).filter((n, i, arr) => arr.indexOf(n) !== i));
  const dup = new Set([...twice(a), ...twice(b)]);
  const full = (x) => [itemName(x), !itemFixed(x) && x.size].filter(Boolean).join(' ');
  const pairs = new Map(); // 지금 줄 → 예전 줄: 똑같은 줄 > 이름 · 규격 같은 줄 > 이름만 같은 줄
  for (const same of [sameItem, (x, y) => itemName(x) === itemName(y) && (x.size || '') === (y.size || ''), (x, y) => itemName(x) === itemName(y)]) {
    for (const y of b) {
      if (pairs.has(y)) continue;
      const i = a.findIndex((x) => same(x, y));
      if (i >= 0) pairs.set(y, a.splice(i, 1)[0]);
    }
  }
  const out = [];
  for (const y of b) {
    const x = pairs.get(y);
    if (!x) { out.push(`${full(y)} 추가${itemFixed(y) ? ' (전매장)' : ` — ${storesText(y) || itemQty(y)}`}`); continue; }
    const nm = dup.has(itemName(y)) ? full(y) : itemName(y);
    if ((x.size || '') !== (y.size || '')) out.push(`${itemName(y)} 규격 ${x.size || '미정'} → ${y.size || '미정'}`);
    const old = new Map((x.stores || []).map((s) => [storeName(s), Number(s.n) || 0]));
    for (const s of y.stores || []) {
      const k = storeName(s);
      const n = Number(s.n) || 0;
      if (!old.has(k)) out.push(`${nm} · ${k} ${n}장 추가`);
      else if (old.get(k) !== n) out.push(`${nm} · ${k} ${old.get(k)}장 → ${n}장`);
      old.delete(k);
    }
    for (const [k, n] of old) out.push(`${nm} · ${k} 뺌 (${n}장)`);
    if ((x.note || '') !== (y.note || '')) out.push(`${nm} 비고 ${!x.note ? '추가' : !y.note ? '삭제' : '수정'}`);
  }
  for (const x of a) out.push(`${full(x)} 뺌${itemFixed(x) ? '' : ` (${itemQty(x)})`}`);
  return out;
}
/* 매장별 제작물 하나 검사 → 안내 글('' = 괜찮음). was = 고치는 요청에 있던 줄 — 그대로면 안 물음(예전 양식엔 매장이 없음). 화면 · 서버 공용 */
export const sameItem = (a, b) => ['kind', 'name', 'size', 'note'].every((k) => (a?.[k] || '') === (b?.[k] || '')) && Number(a?.qty) === Number(b?.qty) && storesText(a) === storesText(b);
export function itemMiss(cfg, x, was = []) {
  const kd = cfg.kmap[x.kind];
  if (!cfg.byStore || kd?.fixed || was.some((o) => sameItem(o, x))) return '';
  if (kd?.free && !String(x.name || '').trim()) return '무엇을 만들지 제작물 이름을 적어 주세요.';
  const nm = itemName(x);
  if (!x.stores?.length) return `${josa(nm, '을')} 보낼 매장을 골라 주세요.`;
  if (x.stores.some((s) => !String(s.k || '').trim())) return `${nm} — 팝업 이름을 적어 주세요.`;
  if (new Set(x.stores.map((s) => s.k.trim())).size !== x.stores.length) return `${nm} — 같은 매장이 두 번 들어 있어요.`;
  const q = x.stores.find((s) => !(Number(s.n) >= 1));
  return q ? `${nm} — ${storeName(q)} 수량을 적어 주세요.` : '';
}

/* ── 개발 ── 사용자 11-18 적용 확인 (기능 · 화면 · 데이터 · 자동화) */
/* dash(사내 대시보드) 화면 · 앱 — '대상 시스템'에서 사내 도구 · 앱을 고르면 어느 것인지 고름 (12-10 사용자: 개발 담당이 만든 것들).
   Desktop/dash 의 src/lib/links.js 에서 옮겨 적음 — dash 에 화면이 늘면 여기도 더하기. 이름을 바꾸면 예전 요청 값은 그대로 남고 목록에선 빠짐 */
const DASH_APPS = [
  { group: '오프라인', items: ['매장직원 통합관리', '오프라인 매출 시스템'] },
  { group: 'Y리그', items: ['Y리그', 'Y리그 누적 달성현황', '좌수 대량등록'] },
  { group: '오프라인 주문서', items: ['오프라인 주문서', '오프라인 주문서 관리자'] },
  { group: '재고', items: ['물류센터 재고', '매장 창고재고'] },
  { group: '영업', items: ['영업분석', '매장매니저 스케줄 관리', '수습직원 평가'] },
  { group: '온라인', items: ['온라인 판매분석', '온라인 일일매출'] },
  { group: '마케팅', items: ['광고 통합', '블로그 통계'] },
  { group: 'B2B', items: ['B2B 메일 마케팅'] },
  { group: '디자인', items: ['디자인 빌더', '가격표 이미지 생성', '이미지 생성', '명함 발주 관리', '영상 프로젝트'] },
  { group: '물류', items: ['집기 입출고 관리'] },
  { group: 'CS', items: ['CS 셀프가이드', '배송조회'] },
  { group: '데이터 · 자동화', items: ['MCP 이용 안내'] },
];
const DEV_KINDS = [
  { k: '화면(페이지)', size: 'PC / 모바일' },
  { k: '기능 추가·수정', size: '' },
  { k: '외부 연동(API)', size: '' },
  { k: '데이터 추출·리포트', size: '' },
  { k: '자동화 스크립트', size: '' },
  { k: '오류 수정', size: '' },
  { k: '기타', size: '' },
];
const DEV = {
  ...DESIGN,
  team: '개발',
  typesOld: null,
  split: null,
  heroImages: false,
  intro: '프로젝트 이름과 작업 종류를 알려 주세요.\n개발 담당이 확인하고, 필요하면 미팅을 요청해요.',
  titlePh: '예) 주문 확인 자동 알림, 이벤트 페이지 쿠폰 발급',
  // 12-10 사용자: 대상 시스템(자사몰 · 사내 도구·대시보드 · 앱 개발)에 맞게 유형 더함 — 새 앱·도구 · 이벤트·프로모션(자사몰) · 계정·권한(dash).
  // 예전 6개 이름은 그대로(서버 검사 · '오류(버그) 신고' = 요청자 확정으로만 완료 — revs.js requesterCompletes)
  // 12-30 사용자: '퍼블리싱 작업' 더함
  types: ['새 앱·도구 만들기', '새 기능·페이지', '퍼블리싱 작업', '기존 기능 수정', '이벤트·프로모션 기능', '데이터·리포트', '업무 자동화', '계정·권한', '오류(버그) 신고', '기타'],
  // 12-10 사용자: 개발은 스토어 · 외부몰이 없음 → 자사몰 · 사내 도구/대시보드 · 앱 개발. 뺀 두 값은 legacy(예전 요청에 있으면 그대로 보이고 남음 — 실제 DB 엔 0건)
  chips: {
    label: '대상 시스템', options: ['자사몰(카페24)', '사내 도구·대시보드', '앱 개발', '기타'], legacy: ['스마트스토어·외부몰', '관리자 페이지'],
    apps: { for: ['사내 도구·대시보드', '앱 개발'], label: '어느 화면 · 앱인가요?', none: '고르지 않음 · 새로 만들어요', list: DASH_APPS },
    etcPh: '기타 시스템을 적어 주세요. 예) 이카운트, 카카오 채널',
  },
  url: PAGE_URL, // 기본 정보 '대상 시스템' 아래 — 12-10 필수('새 앱·도구 만들기'만 선택) → 12-11 모두 선택(PAGE_URL.required)
  place: null,
  step2: { title: '문제와 요구사항', sub: '지금 어떻게 하는지, 어떻게 바뀌면 좋은지 적어 주세요.\n고칠 화면 캡처 · 파일 · 링크는 아래 ‘참고 자료’에 넣어 주세요.' },
  goal: { label: '해결하려는 문제 · 목적', ph: '무엇이 불편한가요?\n예) 주문 확인을 손으로 하느라 하루 1시간이 걸려요. 쿠폰을 자동으로 보내고 싶어요.',
    phBy: { '오류(버그) 신고': '어느 화면에서, 무엇을 눌렀을 때, 어떻게 되나요?\n예) 모바일 장바구니에서 쿠폰을 고르고 [적용]을 눌러도 할인이 안 돼요.' } }, // 12-30 유형별 회색 예시
  // 12-10 사용자(개발 담당): '주 사용자' 칸 필요 없음 → 뺌 · 요구사항도 필수 아님 — 꼭 적는 칸은 '해결하려는 문제 · 목적'(goal)만.
  // 예전 요청에 남은 주 사용자 값은 aimLabel '주 사용자'로 그대로 보임 (11-18 '쓰는 사람' → '주 사용자')
  target: null,
  plan: {
    label: '요구사항', optional: true, tplBtn: '요구사항 양식 넣기',
    tpl: '<h3>지금 방식</h3><p>지금은 어떻게 하고 있나요?</p><h3>원하는 방식</h3><ol><li>화면 · 흐름 1</li><li>화면 · 흐름 2</li></ol><h3>조건 · 예외</h3><ul><li>권한, 예외 상황</li></ul><h3>수정 · 오류라면</h3><p>어느 화면의 어디인지, 재현 순서, 기대한 결과와 실제 결과 (화면 캡처는 ‘수정할 화면 캡처’에 올려 주세요)</p>',
    ph: '지금 방식과 원하는 방식을 적어 주세요.\n고칠 곳이나 오류 화면은 캡처해서 아래 ‘수정할 화면 캡처’에 올려 주세요.',
  },
  copy: null,
  source: null, // 기획안 · 원본 자료 칸 없음 — 링크 · 파일은 예전처럼 참고 자료 안
  // 작업 범위(작업 항목) 단계 없음 — 개발 담당 피드백 11-18: "요구사항에 쓴 내용으로 충분, 어려워서 삭제".
  // step3 가 null 이면 작성 화면에서 그 단계가 빠지고, 서버도 항목을 요구하지 않음.
  // items·kinds 는 예전 개발 요청에 남은 항목을 상세·요약에 보여 줄 이름용으로만 둠.
  step3: null,
  items: { label: '작업 항목', size: '범위', notePh: '예) 관리자만 보이게', empty: '위의 버튼을 눌러 필요한 작업을 추가하세요. 예) 화면 1 + 기능 2', hint: '대략적인 범위만 적어도 돼요. 개발 담당이 확인 후 나눠 드려요.' },
  kinds: DEV_KINDS,
  byChannel: null,
  quick: DEV_KINDS.slice(0, 6).map((x) => x.k),
  step4: { sub: '오픈(배포) 날짜에 맞춰 개발 담당이 일정을 정해요.' },
  draft: { label: '중간 확인 희망일', hint: '테스트 화면을 먼저 보고 싶은 날', short: '중간 확인' },
  live: { label: '오픈(배포) 희망일', hint: '실제로 쓰기 시작해야 하는 날', short: '오픈' },
  lead: LEAD,
  meet: '시작하기 전에 개발 담당과 미팅을 원해요',
  step5: { sub: '고칠 화면 캡처, 엑셀 · 문서 파일이나 링크를 넣어 주세요.' },
  filesPh: '한 줄에 하나씩 적어 주세요.\n예) 관련 페이지 주소, 엑셀 예시 파일 링크',
  filesPhBy: { '퍼블리싱 작업': '한 줄에 하나씩 적어 주세요.\n예) 피그마 주소, 시안 이미지 링크' }, // 12-30
  // 사용자 11-18: "개발쪽에는 해당 수정부분 캡처해서 올려달란 것도"
  refs: {
    label: '수정할 화면 캡처', short: '화면 캡처', desc: '캡처 설명 · 관련 링크',
    note: '고칠 곳이나 오류가 난 화면을 캡처해서 올려 주세요.\n올린 캡처의 [위치 표시]로 고칠 곳을 찍어 주시면 더 빨라요.',
  },
  refPh: '캡처마다 무엇을 어떻게 바꾸면 되는지 적어 주세요.\n예) 1번 캡처: 버튼 문구를 ‘장바구니 담기’로 바꾸기',
};

export const FORMS = { 디자인: DESIGN, VMD, 개발: DEV };
for (const f of Object.values(FORMS)) f.kmap = kmap(f.kinds);

/* 팀이 없으면(예전 요청·아직 안 고름) 디자인 양식 */
export const formOf = (team) => FORMS[team] || DESIGN;
/* 참고 프로젝트 (12-11 VMD) — 지난 요청을 가리키는 링크만(파일은 복사하지 않음). 요청 id 목록, 5개까지 */
export const MAX_REF_REQS = 5;
export const cleanRefReqs = (list, selfId = '') => [...new Set((Array.isArray(list) ? list : []).filter((x) => typeof x === 'string' && /^r[a-z0-9]{6,20}$/.test(x) && x !== selfId))].slice(0, MAX_REF_REQS);
/* 기본 작업 기간(영업일) — 요청 하나 기준(주 팀 양식). 간단 요청은 팀과 상관없이 LEAD (12-11 VMD 10일은 프로젝트 요청서만) */
export const leadOf = (r) => (r?.kind === 'quick' ? LEAD : formOf(r?.team).lead || LEAD);
/* 같은 기획안 칸 양식인지 (칸 이름 순서) — 디자인 ↔ VMD 는 칸이 같고 필수만 다름 (12-11) */
export const sameCopy = (a, b) => a === b || (!!a && !!b && a.fields.map((x) => x.k).join() === b.fields.map((x) => x.k).join());
/* 요청 유형 — 지금 목록이거나, 고치는 요청이 원래 쓰던 예전 유형(typesOld — VMD) */
export const typeOk = (cfg, t, orig) => cfg.types.includes(t) || (!!orig && orig.type === t && !!cfg.typesOld?.includes(t));
/* 요청 유형 글 — VMD '기타'는 무엇인지(typeEtc)까지 */
export const typeText = (r) => (r?.typeEtc ? `${r.type} (${r.typeEtc})` : r?.type || '');
/* 칩(노출 채널 · 대상 시스템) 값 — 늘 보이는 options + 예전 값(legacy) + dash 화면 · 앱(apps, 12-10).
   화면 · 서버가 같은 함수로 거름. 앱은 apps.for 칩을 골랐을 때만 남음 */
export const chipApps = (chips) => (chips?.apps?.list || []).flatMap((g) => g.items);
export const chipOk = (chips, c) => !!chips && (chips.options.includes(c) || !!chips.legacy?.includes(c) || chipApps(chips).includes(c));
export function cleanChips(chips, list) {
  if (!chips) return [];
  const v = [...new Set((Array.isArray(list) ? list : []).filter((c) => chipOk(chips, c)))];
  const apps = chipApps(chips);
  const appOn = !!chips.apps && v.some((c) => chips.apps.for.includes(c));
  return v.filter((c) => !apps.includes(c) || appOn);
}

/* 목표 · 타깃 칸 이름 — 양식에서 뺀 팀(디자인 · VMD, 12-08)의 예전 요청 값은 예전 이름으로 */
const OLD_AIM = { goal: '목표 및 목적', target: '타깃' };
const OLD_AIM_TEAM = { 개발: { target: '주 사용자' } }; // 12-10 개발 양식에서 뺀 칸 — 예전 요청 값은 그때 이름 그대로
export const aimLabel = (team, k) => formOf(team)[k]?.label || OLD_AIM_TEAM[team]?.[k] || OLD_AIM[k];

/* ── 기획안 고정 칸 ↔ copy 글 (12-09) ──
   글 = '칸 이름: 값' 줄을 칸 순서대로(빈 칸은 뺌, 값이 여러 줄이면 다음 줄들도 그 칸). 맨 끝 COPY_ETC 칸 뒤는 무엇이든 그 칸.
   칸 이름 줄이 순서대로 한 번씩 나올 때만 칸으로 나누고, 아니면(예전 자유 글 · 순서가 다른 글) 통째로 COPY_ETC — 글을 잃지 않게 */
export const COPY_ETC = { k: 'etc', label: '문구 · 카피', ph: '' };
export const copyAll = (cp) => [...(cp?.fields || []), COPY_ETC];
const bare = (s) => String(s || '').replace(/\s+/g, '');
const LABEL_LINE = /^(?! )([^:：\n]{1,24})[:：][ \t]?(.*)$/;
/* 적은 글 안에 칸 이름으로 시작하는 줄(예: 하단 유의사항에 '행사 기간: …')이 있으면 앞에 빈칸 하나를 붙여 저장하고, 읽을 때 뗌 — 칸이 바뀐 걸로 읽지 않게 (12-24) */
const isLabel = (at, line) => { const m = LABEL_LINE.exec(line); return !!m && at.has(bare(m[1])); };
const labelsOf = (cp) => new Map(copyAll(cp).map((x, i) => [bare(x.label), i]));

/* copy 글 → { main: '…', period: '…', etc: '…' } (빈 칸은 키 없음) */
export function copyFields(cp, text) {
  const t = String(text || '').replace(/\r\n?/g, '\n').trim();
  if (!t) return {};
  const fs = copyAll(cp);
  const at = labelsOf(cp);
  const buf = [];
  let cur = -1;
  for (const line of t.split('\n')) {
    const m = cur < fs.length - 1 ? LABEL_LINE.exec(line) : null;
    const i = m ? at.get(bare(m[1])) : undefined;
    if (i === undefined) {
      if (cur < 0) return { etc: t }; // 첫 줄이 칸 이름이 아님
      buf[cur].push(line[0] === ' ' && isLabel(at, line.slice(1)) ? line.slice(1) : line);
    } else if (i <= cur) return { etc: t }; // 순서가 어긋나거나 두 번 나옴
    else { cur = i; buf[i] = [m[2]]; }
  }
  const out = {};
  fs.forEach((x, i) => { const v = (buf[i] || []).join('\n').trim(); if (v) out[x.k] = v; });
  return out;
}

/* 한 줄에 하나인 칸(ui: 'list', VMD 혜택)은 빈 줄을 뺌 */
const tidy = (x, v) => (x.ui === 'list' ? v.split('\n').map((s) => s.trim()).filter(Boolean).join('\n') : v);
/* 칸 → copy 글 */
export function copyJoin(cp, vals) {
  const at = labelsOf(cp);
  return copyAll(cp)
    .map((x) => [x.label, tidy(x, String(vals?.[x.k] ?? '').replace(/\r\n?/g, '\n')).trim()])
    .filter(([, v]) => v)
    .map(([label, v]) => `${label}: ${v.split('\n').map((l, i) => (i && isLabel(at, l) ? ' ' + l : l)).join('\n')}`)
    .join('\n');
}

/* 보여 줄 글 — 행사 기간은 요일까지, 혜택은 번호를 붙여서 */
export function showCopy(x, v) {
  if (x.ui === 'period') { const p = periodOf(v); return p.from && p.to ? `${dayText(p.from)} ~ ${dayText(p.to)}` : String(v || ''); }
  if (x.ui === 'list') return tidy(x, String(v || '')).split('\n').filter(Boolean).map((s, i) => `${i + 1}. ${s}`).join('\n');
  return String(v || '');
}
/* 보여 줄 줄 [[칸 이름, 값, 칸 key], …] — 상세 · 워드 */
export function copyRows(cp, text) {
  const v = copyFields(cp, text);
  return copyAll(cp).filter((x) => v[x.k]).map((x) => [x.label, showCopy(x, v[x.k]), x.k]);
}

/* 디자인 + 개발 요청의 기획 단계 나누기 (12-29) — 화면(작성 · 상세)이 같이 씀 */
export const splitOn = (cfg, teams) => !!cfg?.split && hasDev(teams);
export const byOf = (x) => x?.by || ['디자인'];
/* 칸 목록 → { first: 기획서 앞, rest: 기획서 뒤, dev: 개발 묶음 } */
export function splitFields(cfg, list) {
  const dev = (x) => byOf(x).includes('개발');
  const at = (x) => cfg.split.first.indexOf(x.k);
  return { first: list.filter((x) => at(x) >= 0).sort((a, b) => at(a) - at(b)), rest: list.filter((x) => at(x) < 0 && !dev(x)), dev: list.filter((x) => at(x) < 0 && dev(x)) };
}
/* 디자인팀이 꼭 받아야 하는 것 가운데 빠진 것 { 칸 id: 안내 } — r = 요청서 모양. 화면 · 서버 공용.
   was = 고치는 요청 — 그때도 비어 있던 것은 안 물음(예전 요청의 날짜만 바꾸는 수정 등) */
function splitLack(r) {
  const cfg = formOf(r?.team);
  if (!splitOn(cfg, teamsOf(r))) return null;
  const hero = r.heroImages || [];
  const has = (s) => !!String(s || '').trim();
  return {
    'cp-hero': !has(copyFields(cfg.copy, r.copy).hero),
    'f-plan': !(has(r.plan) || /<img/i.test(r.planHtml || '') || has(r.files) || r.refFiles?.length),
    'f-ref': !(has(r.ref) || (r.refImages || []).some((id) => !hero.includes(id))),
  };
}
const SPLIT_MSG = {
  'cp-hero': '대표 상품을 적어 주세요.\n정해진 상품이 없으면 ‘없음’이라고 적어 주세요.',
  'f-plan': '기획서를 적거나, 기획안 링크 · 파일을 넣어 주세요.',
  'f-ref': '참고할 이미지나 링크를 넣어 주세요.\n없으면 ‘없음’이라고 적어 주세요.',
};
export function splitMiss(r, was) {
  const now = splitLack(r) || {};
  const old = (was && splitLack(was)) || {};
  return Object.fromEntries(Object.keys(SPLIT_MSG).filter((k) => now[k] && !old[k]).map((k) => [k, SPLIT_MSG[k]]));
}

/* stamp 칸(쿠폰 번호 · 이벤트페이지 노출상품 URL)이 언제 등록됐는지 (12-09) — requests.copyAt[k] ISO 시각 → '12/23 15:20 등록' */
export const stampText = (iso) => { const t = iso ? fmtKst(iso) : ''; return t ? `${t} 등록` : ''; };

/* 예전 대표 상품 줄 [{ name, color, code }] (12-07 ~ 12-08, 지금은 기획안 '대표 상품' 칸) → '요기보 맥스 (아쿠아블루)'. code 를 켜면 품번 · 링크까지 */
export const heroLine = (p, code = false) => [`${p?.name || ''}${p?.color ? ` (${p.color})` : ''}`, code && p?.code].filter(Boolean).join(' · ');
export const heroText = (list, code = false) => (list || []).map((p) => heroLine(p, code)).join(', ');
