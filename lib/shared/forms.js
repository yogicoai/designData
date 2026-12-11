/* 팀별 요청서 양식 (2026-11-18)
   첫 단계에서 고른 팀에 따라 요청 유형 · 두 번째 칩(채널/시스템) · 목표/기획 문구 · 산출물 종류 · 일정 이름이 바뀐다.
   디자인 = 원본 아티팩트 양식 그대로. 개발 = 11-18 적용. VMD = 12-11 VMD 피드백으로 따로(요청 유형 · 산출물 · 규격 · 도착 요청일 · 기본 10영업일).
   항목을 바꾸려면 이 파일만 고치면 된다. */
import { TYPES, CHANNELS, KINDS, QUICK, LEAD } from './constants.js';
import { josa } from './josa.js';
import { fmtKst } from './dates.js';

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
  { k: 'period', label: '기간', req: true, ph: '예) 2026.12.01(화) ~ 12.07(월)' },
  /* 개발이 함께하는 요청에서만 보이고 그때는 필수(dev — copyOn · copyReq). 12-09 사용자: "개발자가 들어갔다면 그 개발에 뭐를 맡길지 —
     기간 아래 · 필수 · 비개발자도 알기 쉬운 이름 · 12월 이벤트 개발 요소를 예시로 회색 글자". 예시 = 12월 WINTER FESTA 개발 전달 README */
  {
    k: 'dev', label: '개발팀에 맡길 일', req: true, dev: true,
    ph: '예) 12월 ‘쇼핑지원금 뽑기’ — 로그인한 회원만, ID당 1회 + 카카오톡 공유하면 1회 더(처음 공유할 때만)\n'
      + '뽑으면 쿠폰 지급: 2,000원(2만 원 이상 구매) ~ 25,000원(40만 원 이상) · 추가 뽑기는 적립금 3,000원\n'
      + '무료배송 쿠폰 받기: 계정당 1회, 다시 누르면 ‘이미 발급된 쿠폰입니다’\n'
      + '결과 창 버튼: [쿠폰함에서 확인하기] · [적립금 사용하러 가기] 페이지로 이동',
    hint: '기능마다 누가 · 몇 번 · 무엇을 받는지, 버튼을 누르면 어떻게 되는지 정확히 적어 주세요.',
  },
  { k: 'benefit', label: '혜택 · 가격', ph: '예) 전 품목 최대 50% 할인 · 2개 이상 사면 10% 더' },
  { k: 'notice', label: '유의사항', ph: '예) 일부 품목 제외 · 다른 쿠폰과 함께 쓸 수 없음' },
  { k: 'coupon', label: '프로모션 쿠폰', ph: '예) 5만 원 이상 구매 시 10% 할인 쿠폰 · 1인 1회' },
  /* 쿠폰 번호 · 이벤트페이지 노출상품 URL = 프로모션 페이지에서만 보임(types). 12-09 사용자(개발): "쿠폰 번호와 하단 이벤트 상품 URL 은
     프로모션이면 꼭 받아야 하는데 이벤트 전날 주곤 해서" → 처음엔 필수 · '미정' 안 받음 → 같은 날 "필수값은 아니고, 마지막 추가한 날짜가
     표시되게 — 언제 등록되었다고" → 선택 칸 + stamp: 적거나 바꾼 시각을 requests.copyAt 에 남겨 상세 [요청서] · 워드에 '12/23 15:20 등록'.
     이름도 같은 날 '이벤트 상품 URL' → '이벤트페이지 노출상품 URL', 자리는 쿠폰 번호 바로 아래 */
  {
    k: 'couponNo', label: '쿠폰 번호', types: PROMO, stamp: true,
    ph: '예) 쇼핑지원금 2,000원 — 6000000000000000001\n무료배송 쿠폰 — 6000000000000000002',
    hint: '다운로드 쿠폰마다 이름과 카페24 쿠폰 번호를 한 줄씩 적어 주세요.',
  },
  {
    k: 'urls', label: '이벤트페이지 노출상품 URL', types: PROMO, stamp: true,
    ph: '예) https://yogibo.kr/product/detail.html?product_no=39\nhttps://yogibo.kr/product/detail.html?product_no=40',
    hint: '이벤트 페이지에 노출할 상품 주소(또는 상품 번호)를 한 줄에 하나씩 적어 주세요.',
  },
  { k: 'hero', label: '대표 상품', ph: '예) 요기보 맥스, 요기보 서포트' },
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
/* 칸이 이 요청에 해당하는지 — dev 칸은 개발이 함께할 때만, types 칸(쿠폰 번호 · 이벤트페이지 노출상품 URL)은 그 요청 유형일 때만 */
const copyFor = (x, teams, type) => (!x.dev || hasDev(teams)) && (!x.types || x.types.includes(type));
/* 보일 칸 — 해당하지 않아도 적어 둔 글이 있으면 보임(개발을 빼거나 유형을 바꿔도 글이 숨지 않게) */
export const copyOn = (x, teams, vals, type) => copyFor(x, teams, type) || !!String(vals?.[x.k] || '').trim();
/* 필수 칸 */
export const copyReq = (x, teams, type) => !!x.req && copyFor(x, teams, type);
/* 필수 칸 하나 검사 → 안내 글('' = 괜찮음). 비었으면 '…을 적어 주세요.' (‘미정’은 받음) */
export function copyMiss(x, v) {
  return String(v || '').trim() ? '' : `${josa(x.label, '을')} 적어 주세요.`;
}

const DESIGN = {
  team: '디자인',
  lead: LEAD, // 기본 작업 기간(영업일) — 이보다 짧으면 촉박 사유를 받음. VMD 는 10 (12-11)
  intro: '프로젝트 이름과 작업 종류를 알려 주세요.\n디자인팀이 확인하고, 필요하면 미팅을 요청해요.',
  titlePh: '예) 12월 연말 기획전 상세페이지',
  types: TYPES,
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

/* ── VMD 초안 (쓰지 않음) ── 사용자 11-18: "VMD 는 김성경 대리님께 따로 받아서 잡기".
   아래 VMD_DRAFT 는 대리님께 보여 드릴 출발점으로만 남겨 둠. 받은 내용으로 고친 뒤 FORMS 의 VMD 를 VMD_DRAFT 로 바꾸면 적용된다. */
const VMD_KINDS = [
  { k: 'POP (A4·A3)', size: 'A4 / A3' },
  { k: '배너·현수막', size: '가로×세로 cm' },
  { k: '시트지·래핑', size: '가로×세로 cm' },
  { k: '가격표·쇼카드', size: '' },
  { k: '집기 (선반·테이블·좌대)', size: '가로×세로×높이 cm' },
  { k: '연출 소품', size: '' },
  { k: '기타', size: '' },
];
export const VMD_DRAFT = {
  ...DESIGN,
  team: 'VMD',
  intro: '어느 매장에, 무엇을, 언제까지 설치할지 알려 주세요.\nVMD 담당이 현장을 확인하고, 필요하면 미팅을 요청해요.',
  titlePh: '예) 12월 스타필드 하남점 윈터 시즌 연출',
  types: ['매장 연출·디스플레이', 'POP·사인물', '집기 제작·수리', '시즌·프로모션 교체', '팝업·행사 부스', '기타'],
  chips: null,
  place: { label: '설치 매장 · 위치', ph: '예) 스타필드 하남점 입구 쇼윈도, 전 매장 계산대 옆' },
  step2: { title: '목표와 연출 계획', sub: 'VMD 담당이 현장에 가지 않아도 이해할 수 있게 적어 주세요.' },
  goal: { label: '목표 및 목적', ph: '예) 겨울 시즌 매장 분위기 전환, 신제품 진열 강조, 프로모션 안내' },
  target: { label: '대상 고객', ph: '예) 매장 방문 가족 고객, 쇼핑몰 유동 고객' },
  plan: {
    label: '연출 계획 · 요청 내용', tplBtn: '연출 양식 넣기',
    tpl: '<h3>설치 장소</h3><p>매장 · 위치, 공간 크기(가로×세로×높이)</p><h3>연출 방향</h3><ul><li>강조할 제품</li><li>분위기 · 컨셉</li></ul><h3>현장 조건</h3><p>설치 가능 시간, 벽면 · 전기 사용 가능 여부, 반입 경로</p>',
    ph: '공간 구성, 진열 방식, 강조할 제품을 적어 주세요.\n현장 사진이나 도면을 붙여 넣어도 돼요.',
  },
  copy: {
    label: 'POP · 사인물 문구',
    fields: [{ k: 'main', label: '메인 문구', ph: '예) 겨울엔 요기보' }, { k: 'sub', label: '서브 문구', ph: '' }, { k: 'benefit', label: '가격 · 혜택', ph: '예) 전 품목 20%' }, { k: 'period', label: '기간', ph: '' }],
    hint: 'POP · 현수막에 들어갈 정해진 문구만 적어 주세요.\n제작물마다 다르면 줄을 바꿔 제작물 이름을 앞에 붙여 주세요.',
  },
  step3: { title: '제작물 목록', sub: '필요한 POP · 집기 · 연출물을 모두 넣어 주세요.' },
  items: { label: '제작물', size: '규격', notePh: '예) 양면, 폼보드', empty: '위 버튼을 눌러 필요한 제작물을 넣어 주세요.\n예) POP 4 + 현수막 1 + 좌대 2', hint: '규격은 실측 기준(cm)으로 적어 주세요.' },
  kinds: VMD_KINDS,
  byChannel: null, // 채널별 산출물 줄 없음
  quick: VMD_KINDS.slice(0, 6).map((x) => x.k),
  step4: { sub: '설치(입고) 날짜에 맞춰 VMD 담당이 일정을 정해요.' },
  draft: { label: '시안 · 도면 확인 희망일', hint: '시안이나 도면을 받고 싶은 날', short: '시안' },
  live: { label: '설치(입고) 희망일', hint: '매장에 설치되거나 들어가야 하는 날', short: '설치' },
  meet: '시작하기 전에 VMD 담당과 미팅 · 현장 확인을 원해요',
  step5: { sub: '현장 사진, 실측 자료, 참고 매장 사진을 넣어 주세요.' },
  filesPh: '한 줄에 하나씩 적어 주세요.\n예) 매장 도면 파일, 현장 사진 폴더',
  refPh: '참고할 매장 · 연출 사례나 사진에서 볼 점을 적어 주세요.',
};

/* ── VMD (지금 쓰는 양식) ── 디자인 양식에서 출발, 12-11 VMD 팀 피드백으로 따로:
   · 요청 유형 = 'POP·안내물 제작·변경' · '기타' 둘만 (예전 VMD 요청의 디자인 유형은 typesOld — 그 요청을 고칠 때만 그대로 받음)
   · '오프라인 매장' 채널 산출물 = 지금 운영 중인 매장 이름 (VMD_STORES · 매장 DB — 운영 중인 팝업 매장도 그 이름으로)
   · 채널과 상관없는 산출물 = 디자인의 '인쇄물(POP·리플렛)'을 빼고 특가 POP · 전사 프로모션 POP · 기타 POP · 가격표 · 리플렛
   · 인쇄물 규격 = A5 · A4 · A3 · A2 × 단면 · 양면에서 고름(paper) — 전사 프로모션 POP 는 매장별 발주 규격 · 수량이 정해져 있어 안 받음(fixed)
   · '업로드(라이브) 날짜' → '도착 요청일' · 기본 작업 기간 = 외주 제작 기간 때문에 영업일 10일 */
export const PAPER_SIZES = ['A5', 'A4', 'A3', 'A2'].flatMap((a) => [`${a} 단면`, `${a} 양면`]);
export const FIXED_SIZE = '매장별 고정 (규격 · 수량)';
const VMD_PRINT = [
  { k: '특가 POP', size: '', paper: true },
  { k: '전사 프로모션 POP', size: FIXED_SIZE, fixed: true },
  { k: '기타 POP', size: '', paper: true },
  { k: '가격표', size: '', paper: true },
  { k: '리플렛', size: '', paper: true },
];
/* 매장 이름 = 지금 운영 매장 (12-11 사용자 "deliveryOFF 에서 오프라인 운영 매장을 끌어와서 · 매장명으로 · 전매장이 아니라").
   운영 매장 = 통합관리시스템 직원 명단(yogibo.jwasu_managers)에 ON 직원이 있는 매장(매니저영업 제외 · 운영 중인 팝업 매장은 그 이름으로 — lib/server/stores.js).
   그 DB 는 다른 클러스터라 실시간으로 안 읽고 12-11 에 읽은 이름 그대로 — 매장이 바뀌면 이 줄만(scratchpad peek-stores.mjs 로 다시 읽기).
   예전 이름(전매장 · 팝업 · 처음 넣은 '안산점' 같은 이름)은 VMD_STORES_OLD — 종류 목록엔 안 나오고 예전 값은 받음 */
export const VMD_STORES = ['갤러리아광교', '롯데동탄', '롯데안산', '스타필드하남', '신세계센텀시티몰', '타임빌라스수원', '현대미아', '현대킨텍스'];
// '진행 중인 팝업'(12-11 잠깐) — 매장 DB 에서 운영 중인 팝업 매장이 이름으로 나와서 뺌(같은 날 사용자 "진행 중인 팝업이 필요가 없지")
const VMD_STORES_OLD = ['전매장', '팝업', '진행 중인 팝업', '안산점', '미아점', '동탄점', '하남점', '센텀시티몰점'];
const VMD_BY_CHANNEL = { ...BY_CHANNEL, '오프라인 매장': VMD_STORES.map((k) => ({ k, size: '', paper: true })) };
// 디자인용(이벤트·기획전 페이지 · 상세페이지 · 썸네일 · 카카오·문자 이미지 · 영상·모션)은 뺌 (같은 날 사용자 "VMD 쪽에선 삭제")
const VMD_ETC = VMD_PRINT.map((x) => x.k);
const VMD = {
  ...DESIGN,
  team: 'VMD',
  lead: 10,
  // 노출 채널 — VMD 단독 요청이면 매장 쪽만 (12-11 사용자: "VMD 단독 업무일 때 자사몰 · 스마트스토어 · 오픈마켓 · 인스타그램은 없어도 될 듯").
  // 다른 팀과 함께하면 예전처럼 전체. 받는 값(options)은 그대로라 예전 요청 · 협업에서 고른 값도 남음 — 화면에만 solo 목록
  chips: { ...DESIGN.chips, solo: ['오프라인 매장', 'B2B·제안서', '기타'], always: ['오프라인 매장'] }, // always = 단독이면 안 골라도 산출물 단계에 그 채널 줄 (12-11)
  /* 기획안 = 글 한 칸 + 첨부 (12-11 사용자: "메인 타이틀 · 서브 타이틀 · 기간은 필수가 아니라서" → "프로모션 쿠폰도 필요 없어" →
     "POP 는 이미지를 첨부하거나 디자인 쪽에서 전달하는 게 맞을 수도 · 텍스트로 입력하는 걸로 넣고 첨부하기 기능만 남아도").
     디자인의 고정 칸 7개 대신 '내용' 한 칸(선택) + 아래 '첨부 파일'(source) — '그 밖의 내용' 편집기는 안 보임(planMin, 예전 글이 있으면 보임).
     '개발팀에 맡길 일'은 개발이 함께할 때 그대로 필수. 저장은 디자인처럼 copy 글('내용: …') */
  copy: {
    label: '기획안 항목',
    fields: [
      { k: 'text', label: '내용', ph: '예) 특가 POP — ‘겨울 한정 최대 30%’ · 12/20 ~ 12/31 · 요기보 맥스 · 서포트\n디자인팀에서 시안을 받을 예정이면 ‘디자인팀 전달’이라고 적어 주세요.' },
      COPY_FIELDS.find((x) => x.dev),
    ],
    hint: '', // 위 단계 안내('글로 적거나 파일 · 이미지를 첨부')와 겹쳐서 비움
  },
  planMin: true,
  refProjects: true, // 참고 자료에 '참고 프로젝트'(진행했던 요청 링크, 12-11) — 다른 팀에도 쓰려면 그 양식에 이 줄
  refs: { label: '이미지', short: '이미지', desc: '이미지 설명 · 링크', note: '' }, // 참고 자료 = 시안 · 매장 사진 (12-11)
  step5: { sub: '시안 · 매장 사진처럼 같이 볼 이미지를 넣어 주세요.' },
  refPh: '이미지에서 볼 점을 적어 주세요.\n예) 1번 사진 계산대 옆 자리에 설치',
  source: { label: '첨부 파일', ph: '시안 · 매장 사진 · 기존 POP 파일을 첨부하거나, 피그마 · 드롭박스 링크를 적어 주세요.', note: 'PDF · 이미지 · AI · ZIP 등 어떤 파일이든 되고, 용량 제한이 없어요.' },
  intro: '프로젝트 이름과 작업 종류를 알려 주세요.\nVMD 담당이 확인하고, 필요하면 미팅을 요청해요.',
  titlePh: '예) 12월 윈터 프로모션 매장 POP',
  types: ['POP·안내물 제작·변경', '기타'],
  typesOld: TYPES,
  needDev: null,
  step2: { title: '기획 내용', sub: 'VMD 담당이 미팅 없이도 이해할 수 있게 적어 주세요.\n모두 선택이에요 — 글로 적거나 파일 · 이미지를 첨부해 주세요.' },
  items: { ...DESIGN.items, notePh: '예) 매장별 수량, 후가공', empty: '위에서 필요한 산출물을 골라 주세요.\n예) 오프라인 매장 롯데안산 + 특가 POP 10 + 가격표 30', hint: '인쇄물 규격은 A5 ~ A2 · 단면/양면에서 골라 주세요. 목록에 없으면 [직접 입력]으로 적어요.\n전사 프로모션 POP는 매장별 규격 · 수량이 정해져 있어서 적지 않아요.' },
  // 산출물 종류 — 채널 산출물 + VMD 인쇄물 + 기타. 디자인 공용 종류(KINDS)는 모두 legacy — 종류 목록엔 안 나오고 예전 VMD 요청 값만 받음 (12-11)
  kinds: [...chKinds(VMD_BY_CHANNEL), ...VMD_PRINT, ...KINDS.filter((x) => x.k !== '기타' && !VMD_PRINT.some((v) => v.k === x.k)).map((x) => ({ ...x, legacy: true })), ...VMD_STORES_OLD.map((k) => ({ k: '오프라인 매장 ' + k, size: '', paper: true, legacy: true })), { k: '기타', size: '' }],
  byChannel: VMD_BY_CHANNEL,
  quick: VMD_ETC,
  quickEtc: VMD_ETC,
  step4: { sub: '도착 요청일에 맞춰 VMD 담당이 일정을 정해요.\n외주 제작 기간이 있어서 기본 작업 기간은 영업일 10일이에요.' },
  live: { label: '도착 요청일', hint: '매장에 제작물이 도착해야 하는 날', short: '도착' },
  meet: '시작하기 전에 VMD 담당과 미팅을 원해요',
};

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
  intro: '프로젝트 이름과 작업 종류를 알려 주세요.\n개발 담당이 확인하고, 필요하면 미팅을 요청해요.',
  titlePh: '예) 주문 확인 자동 알림, 이벤트 페이지 쿠폰 발급',
  // 12-10 사용자: 대상 시스템(자사몰 · 사내 도구·대시보드 · 앱 개발)에 맞게 유형 더함 — 새 앱·도구 · 이벤트·프로모션(자사몰) · 계정·권한(dash).
  // 예전 6개 이름은 그대로(서버 검사 · '오류(버그) 신고' = 요청자 확정으로만 완료 — revs.js requesterCompletes)
  types: ['새 앱·도구 만들기', '새 기능·페이지', '기존 기능 수정', '이벤트·프로모션 기능', '데이터·리포트', '업무 자동화', '계정·권한', '오류(버그) 신고', '기타'],
  // 12-10 사용자: 개발은 스토어 · 외부몰이 없음 → 자사몰 · 사내 도구/대시보드 · 앱 개발. 뺀 두 값은 legacy(예전 요청에 있으면 그대로 보이고 남음 — 실제 DB 엔 0건)
  chips: {
    label: '대상 시스템', options: ['자사몰(카페24)', '사내 도구·대시보드', '앱 개발', '기타'], legacy: ['스마트스토어·외부몰', '관리자 페이지'],
    apps: { for: ['사내 도구·대시보드', '앱 개발'], label: '어느 화면 · 앱인가요?', none: '고르지 않음 · 새로 만들어요', list: DASH_APPS },
    etcPh: '기타 시스템을 적어 주세요. 예) 이카운트, 카카오 채널',
  },
  url: PAGE_URL, // 기본 정보 '대상 시스템' 아래 — 12-10 필수('새 앱·도구 만들기'만 선택) → 12-11 모두 선택(PAGE_URL.required)
  place: null,
  step2: { title: '문제와 요구사항', sub: '지금 어떻게 하는지, 어떻게 바뀌면 좋은지 적어 주세요.\n고칠 화면 캡처 · 파일 · 링크는 아래 ‘참고 자료’에 넣어 주세요.' },
  goal: { label: '해결하려는 문제 · 목적', ph: '무엇이 불편한가요?\n예) 주문 확인을 손으로 하느라 하루 1시간이 걸려요. 쿠폰을 자동으로 보내고 싶어요.' },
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
  // 사용자 11-18: "개발쪽에는 해당 수정부분 캡처해서 올려달란 것도"
  refs: {
    label: '수정할 화면 캡처', short: '화면 캡처', desc: '캡처 설명 · 관련 링크',
    note: '고칠 곳이나 오류가 난 화면을 캡처해서 올려 주세요.\n올린 캡처의 [위치 표시]로 고칠 곳을 찍어 주시면 더 빨라요.',
  },
  refPh: '캡처마다 무엇을 어떻게 바꾸면 되는지 적어 주세요.\n예) 1번 캡처: 버튼 문구를 ‘장바구니 담기’로 바꾸기',
};

export const FORMS = { 디자인: DESIGN, VMD, 개발: DEV };
for (const f of [...Object.values(FORMS), VMD_DRAFT]) f.kmap = kmap(f.kinds);

/* 오프라인 매장 = 지금 운영 중인 매장 (12-11 사용자 "그때그때 가져오게 · DB 연결해서 · 현재 라이브 중인 매장") —
   서버가 매장 DB 에서 읽은 이름(lib/server/stores.js)으로 VMD '오프라인 매장' 줄을 바꿈. 화면은 /api/stores, 서버는 접수 · 고치기 전에 부름.
   운영이 끝난 매장 · 예전 이름은 legacy(종류 목록엔 안 나오고 예전 값은 받음). 바뀐 게 없으면 false */
const storesSeen = new Set([...VMD_STORES, ...VMD_STORES_OLD]);
export function setVmdStores(names) {
  const live = [...new Set((names || []).map((s) => String(s || '').trim()).filter(Boolean))];
  if (!live.length) return false;
  const now = live;
  const cur = VMD_BY_CHANNEL['오프라인 매장'].map((x) => x.k);
  if (cur.join('\n') === now.join('\n')) return false;
  now.forEach((k) => storesSeen.add(k));
  VMD_BY_CHANNEL['오프라인 매장'] = now.map((k) => ({ k, size: '', paper: true }));
  const old = [...storesSeen].filter((k) => !now.includes(k));
  const isStore = (x) => x.k.startsWith('오프라인 매장 ') && x.k !== chEtc('오프라인 매장');
  VMD.kinds = [
    ...chKinds(VMD_BY_CHANNEL),
    ...VMD.kinds.filter((x) => !x.ch && !isStore(x)), // 채널과 상관없는 것 · 디자인 공용(legacy) — 그대로
    ...old.map((k) => ({ k: '오프라인 매장 ' + k, size: '', paper: true, legacy: true })),
  ];
  const etc = VMD.kinds.findIndex((x) => x.k === '기타' && !x.ch);
  if (etc >= 0) VMD.kinds.push(VMD.kinds.splice(etc, 1)[0]); // '기타'는 맨 끝
  VMD.kmap = kmap(VMD.kinds);
  return true;
}

/* 팀이 없으면(예전 요청·아직 안 고름) 디자인 양식 */
export const formOf = (team) => FORMS[team] || DESIGN;
/* 참고 프로젝트 (12-11 VMD) — 지난 요청을 가리키는 링크만(파일은 복사하지 않음). 요청 id 목록, 5개까지 */
export const MAX_REF_REQS = 5;
export const cleanRefReqs = (list, selfId = '') => [...new Set((Array.isArray(list) ? list : []).filter((x) => typeof x === 'string' && /^r[a-z0-9]{6,20}$/.test(x) && x !== selfId))].slice(0, MAX_REF_REQS);
/* 기본 작업 기간(영업일) — 요청 하나 기준(주 팀 양식). 간단 요청은 팀과 상관없이 LEAD (12-11 VMD 10일은 프로젝트 요청서만) */
export const leadOf = (r) => (r?.kind === 'quick' ? LEAD : formOf(r?.team).lead || LEAD);
/* 요청 유형 — 지금 목록이거나, 고치는 요청이 원래 쓰던 예전 유형(typesOld — 12-11 VMD) */
/* 같은 기획안 칸 양식인지 (칸 이름 순서) — 디자인 ↔ VMD 는 칸이 같고 필수만 다름 (12-11) */
export const sameCopy = (a, b) => a === b || (!!a && !!b && a.fields.map((x) => x.k).join() === b.fields.map((x) => x.k).join());
export const typeOk = (cfg, t, orig) => cfg.types.includes(t) || (!!orig && orig.type === t && !!cfg.typesOld?.includes(t));
/* 칩(노출 채널 · 대상 시스템) 값 — 늘 보이는 options + 예전 값(legacy) + dash 화면 · 앱(apps, 12-10).
   화면 · 서버가 같은 함수로 거름. 앱은 apps.for 칩을 골랐을 때만 남음 */
export const chipApps = (chips) => (chips?.apps?.list || []).flatMap((g) => g.items);
/* 화면에 보일 칩 — 단독 요청 목록(solo)이 있으면 그것 (12-11 VMD). 고른 값은 chipList 에 없어도 화면이 따로 보여 줌 */
export const chipList = (chips, teams) => (chips?.solo && (teams || []).length === 1 ? chips.solo : chips?.options || []);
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
const LABEL_LINE = /^([^:：\n]{1,24})[:：][ \t]?(.*)$/;

/* copy 글 → { main: '…', period: '…', etc: '…' } (빈 칸은 키 없음) */
export function copyFields(cp, text) {
  const t = String(text || '').replace(/\r\n?/g, '\n').trim();
  if (!t) return {};
  const fs = copyAll(cp);
  const at = new Map(fs.map((x, i) => [bare(x.label), i]));
  const buf = [];
  let cur = -1;
  for (const line of t.split('\n')) {
    const m = cur < fs.length - 1 ? LABEL_LINE.exec(line) : null;
    const i = m ? at.get(bare(m[1])) : undefined;
    if (i === undefined) {
      if (cur < 0) return { etc: t }; // 첫 줄이 칸 이름이 아님
      buf[cur].push(line);
    } else if (i <= cur) return { etc: t }; // 순서가 어긋나거나 두 번 나옴
    else { cur = i; buf[i] = [m[2]]; }
  }
  const out = {};
  fs.forEach((x, i) => { const v = (buf[i] || []).join('\n').trim(); if (v) out[x.k] = v; });
  return out;
}

/* 칸 → copy 글 */
export function copyJoin(cp, vals) {
  return copyAll(cp)
    .map((x) => [x.label, String(vals?.[x.k] ?? '').replace(/\r\n?/g, '\n').trim()])
    .filter(([, v]) => v)
    .map(([label, v]) => `${label}: ${v}`)
    .join('\n');
}

/* 보여 줄 줄 [[칸 이름, 값, 칸 key], …] — 상세 · 워드 */
export function copyRows(cp, text) {
  const v = copyFields(cp, text);
  return copyAll(cp).filter((x) => v[x.k]).map((x) => [x.label, v[x.k], x.k]);
}

/* stamp 칸(쿠폰 번호 · 이벤트페이지 노출상품 URL)이 언제 등록됐는지 (12-09) — requests.copyAt[k] ISO 시각 → '12/23 15:20 등록' */
export const stampText = (iso) => { const t = iso ? fmtKst(iso) : ''; return t ? `${t} 등록` : ''; };

/* 예전 대표 상품 줄 [{ name, color, code }] (12-07 ~ 12-08, 지금은 기획안 '대표 상품' 칸) → '요기보 맥스 (아쿠아블루)'. code 를 켜면 품번 · 링크까지 */
export const heroLine = (p, code = false) => [`${p?.name || ''}${p?.color ? ` (${p.color})` : ''}`, code && p?.code].filter(Boolean).join(' · ');
export const heroText = (list, code = false) => (list || []).map((p) => heroLine(p, code)).join(', ');
