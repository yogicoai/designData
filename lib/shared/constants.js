/* 디자인 요청 데스크 — 원본 아티팩트의 상수를 그대로 옮김 */

export const DEPTS = ['마케팅디자인', '온라인고객지원팀', '영업', '경영지원', '임원', '매장지원', '물류센터', '입출하관리']; // 'MD·상품기획' → '온라인고객지원팀' (11-17) · 'CS' 없앰 → 온라인고객지원팀과 같이 감 (11-18)
// '프로모션 페이지' = 12-09 사용자 "기획전 · 이벤트 페이지 앞에 — 개발 요소가 무조건 들어감"(forms.js needDev)
// 대시보드 부서 이름 → 데스크 부서 (12-14) — '온라인고객지원'은 데스크 이름 '온라인고객지원팀', 'A/B' 처럼 둘이면 앞의 것. 모르는 이름이면 ''
export const DASH_DEPT = { '온라인고객지원': '온라인고객지원팀' };
export function deptFromDash(d) {
  const first = String(d || '').split(/[\/·,]/)[0].trim();
  const v = DASH_DEPT[first] || first;
  return DEPTS.includes(v) ? v : '';
}
// '기획전·이벤트 페이지'는 12-29 디자인팀 요청으로 뺌 — 예전 요청에 남은 값은 그대로 보이고, 그 요청을 고칠 때만 받음(forms.js typesOld)
export const OLD_TYPES = ['기획전·이벤트 페이지'];
export const TYPES = ['프로모션 페이지', '배너·AD·SNS콘텐츠', '상세페이지', '인쇄물(POP·리플렛 등)', '영상·모션', '기타'];
export const CHANNELS = ['자사몰', '스마트스토어', '오픈마켓', '인스타그램', '오프라인 매장', 'B2B·제안서', '기타'];

/* 화면에 보이는 상태 — 요청 · 진행 · 검토 · 완료 네 칸 + 보류 (12-04 피드백 · 사용자 확정 → 12-09 '예정' 없앰)
   요청 → 담당 팀이 위 상태 칸에서 ‘진행’을 누르면(= 작업 시작) → 진행 → [N차 시안 보내기]를 누르면 저절로 → 검토 → 요청자가 [이대로 확정]을 누르면 → 완료 (12-10 이름 정리)
   12-09 사용자: "이거 그냥 바꾸면 작업 시작했다라고 가면 되지 않아 · 예정이란 말도 헷갈린다 · 요청 예정 진행까지 너무 많아"
   보류 = 보류 · 취소 · 철회를 한곳에 (무엇인지는 이름으로 표시). 어느 상태인지는 lib/shared/model.js stageOf() 가 정함 */
export const STAGES = [
  { k: 'review', label: '요청', icon: 'inbox', desc: '아직 작업을 시작하기 전이에요' },
  { k: 'progress', label: '진행', icon: 'pencil', desc: '작업하고 있어요' },
  { k: 'check', label: '검토', icon: 'eye', desc: '시안을 보냈어요. 확정할 때까지 수정 요청 · 다음 시안이 오가요' },
  { k: 'done', label: '완료', icon: 'check', desc: '요청자가 확인했어요' },
  { k: 'hold', label: '보류', icon: 'pause', desc: '보류 · 취소 · 철회된 요청이에요' },
];
/* 상태 이름 · 아이콘 — 위 + 보류에 묶이는 취소(담당 팀이 접음, 사유 필수) · 철회(요청자가 거둠)
   plan = 12-04~12-09 의 '예정' — 이제 화면엔 없음. 예전 진행 기록 줄('예정 → 진행')만 '요청'으로 읽음 */
export const SMAP = Object.fromEntries([
  ...STAGES,
  { k: 'cancel', label: '취소', icon: 'close' },
  { k: 'withdrawn', label: '철회', icon: 'close' },
  { k: 'plan', label: '요청', icon: 'inbox' },
].map((s) => [s.k, s]));
/* DB(reviews.status)에 저장하는 값 — 검토는 저장값이 아니라 turn(차례)으로 나뉨.
   key 는 예전 데이터와 같으니 바꾸지 말 것 */
export const STATUS_KEYS = ['review', 'progress', 'done', 'hold', 'cancel'];
/* 담당 팀이 고를 수 있는 상태 (처리 화면 · 저장 API 의 stage) */
export const STAGE_PICK = ['review', 'progress', 'check', 'done', 'hold', 'cancel'];
/* 보류 묶음: 취소 · 철회 → 보류 */
export const stageGroup = (st) => (st === 'cancel' || st === 'withdrawn' ? 'hold' : st);
/* 예전 상태값 → 현재 4단계 */
export const LEGACY = { new: 'review', meeting: 'progress', draft: 'progress', revise: 'progress' };

/* 요청할 팀 (요청서 STEP 0, 사용자 지정 2026-11-17) — 고르면 그 팀 담당자에게 일정이 잡힘.
   디자인팀이 처리 화면에서 담당자를 바꾸면 그 값이 우선 */
export const TEAMS = [
  { k: '디자인', person: '박민정', color: '#3FA6D3', what: '배너 · 상세페이지 · 이벤트' },
  { k: 'VMD', person: '김성경', color: '#22A05B', what: 'POP · 가격표 · 리플렛 제작' }, // 11-18 사용자: 팀 색 차이 크게
  { k: '개발', person: '이승환', color: '#8262D9', what: '사이트 · 기능 · 오류' }, // 12-04 피드백: 빨강은 경고 색이라 보라로 (팔레트 검사 통과)
];
export const TEAM_MAP = Object.fromEntries(TEAMS.map((t) => [t.k, t]));
export const NO_TEAM_COLOR = '#B0B8C1';
/* 일정표 색: 고른 팀 > 담당자가 속한 팀 > 회색 */
export function teamOf(r, who) {
  if (r?.team && TEAM_MAP[r.team]) return r.team;
  return TEAMS.find((t) => t.person === who)?.k || '';
}
/* 팀 색은 담당 팀이 바꿀 수 있음(12-07, lib/shared/colors.js) — 화면이 /api/state 를 받을 때마다 setTeamColors 로 넣음.
   서버는 색을 안 씀. 위 TEAMS.color 는 바꾸지 않았을 때의 기본값 */
const TEAM_COLOR_SET = {};
export function setTeamColors(m) {
  for (const k of Object.keys(TEAM_COLOR_SET)) delete TEAM_COLOR_SET[k];
  for (const t of TEAMS) if (m?.[t.k]) TEAM_COLOR_SET[t.k] = m[t.k];
}
export const teamColor = (k) => TEAM_COLOR_SET[k] || TEAM_MAP[k]?.color || NO_TEAM_COLOR;
/* 협업 요청 (12-02, 사용자: "개발·디자인 협업 업무를 부탁할 수도 있으니 두 팀까지") — 요청 하나에 팀 두 개까지.
   teams[0] = 주 팀(= team · 요청서 양식 · 일정 색 · 기본 담당자), teams[1] = 함께하는 팀(알림 · 내 업무 · 일정 담당 고르기에 같이 보임).
   예전 요청은 teams 가 없으니 [team] */
export const MAX_TEAMS = 2;
export function teamsOf(r) {
  const list = Array.isArray(r?.teams) && r.teams.length ? r.teams : r?.team ? [r.team] : [];
  return [...new Set(list)].filter((k) => TEAM_MAP[k]).slice(0, MAX_TEAMS);
}
export const teamsLabel = (r) => teamsOf(r).join(' + ');
/* 함께하는 팀의 담당자들 (주 팀 담당은 assigneeOf) */
export const coPeople = (r) => teamsOf(r).slice(1).map((k) => TEAM_MAP[k].person);
/* 디자인팀 처리에서 고를 수 있는 담당자 — 팀 담당 3명 + 원본에 있던 박선화 */
export const ASSIGNEES = ['박민정', '김성경', '이승환', '박선화'];

/* 디자인팀 기본 소요 기간 (영업일) */
export const LEAD = 5;

export const KINDS = [
  { k: '이벤트·기획전 페이지', size: 'PC 1200px / 모바일 860px' },
  { k: '상세페이지', size: '가로 860px' },
  { k: '인스타그램 피드', size: '1080×1350 (4:5)' },
  { k: '인스타그램 스토리·릴스', size: '1080×1920 (9:16)' },
  { k: '자사몰 메인 배너', size: 'PC 1920×600 / 모바일 750×900' },
  { k: '외부몰 배너', size: '채널 가이드 링크 첨부' },
  { k: '썸네일', size: '1000×1000' },
  { k: '카카오·문자 이미지', size: '800×400' },
  { k: '인쇄물(POP·리플렛)', size: 'A4 / A3' },
  { k: '영상·모션', size: '1080×1920 · 15초' },
  { k: '기타', size: '' },
];
export const KMAP = Object.fromEntries(KINDS.map((x) => [x.k, x]));
export const QUICK = ['이벤트·기획전 페이지', '상세페이지', '인스타그램 피드', '인스타그램 스토리·릴스', '자사몰 메인 배너', '외부몰 배너', '썸네일'];

/* 예전 [기획안 양식 넣기] 글 — 12-09 버튼을 없앰(사용자: "이게 뭐지, 뭘 써야 하지 오해만 할 듯").
   그 전에 넣어 두고 손대지 않은 양식이 임시저장에 남아 있으면 열 때 지움(dropOldTpl). 손댄 글은 그대로 둠 */
const oldTpl = (why, dot, promo) => `<h3>기획 배경</h3><p>${why}</p><h3>페이지${dot}콘텐츠 구성</h3><ol><li>인트로 (메인 비주얼)</li><li>혜택 소개</li><li>제품 라인업</li><li>유의사항</li></ol><h3>강조 포인트</h3><ul><li>가장 크게 보여야 하는 것</li></ul>`
  + (promo ? `<h3>프로모션 조건</h3><p>기간, 대상, 쿠폰${dot}사은품 조건</p>` : '');
export const OLD_PLAN_TPLS = [
  oldTpl('왜 이 작업이 필요한지 적어 주세요.', '·', true),
  oldTpl('왜 이 작업이 필요한지 적어 주세요.', ' · ', true),
  oldTpl('왜 이 작업이 필요한지, 누구에게 보여 줄지 적어 주세요.', ' · ', true),
  oldTpl('왜 이 작업이 필요한지, 누구에게 보여 줄지 적어 주세요.', ' · ', false),
];
const bareText = (h) => String(h || '').replace(/<[^>]*>/g, '').replace(/&nbsp;|\s/g, '');
export function dropOldTpl(html) {
  let h = String(html || '');
  for (const t of OLD_PLAN_TPLS) h = h.split(t).join(''); // 쓰던 글 뒤에 붙인 양식
  if (!bareText(h) && !/<img\b/i.test(h)) return ''; // 양식만 있었음
  return OLD_PLAN_TPLS.some((t) => bareText(t) === bareText(h)) ? '' : h; // 띄어쓰기 · 태그만 다른 양식
}

/* 이미지 첨부 — 장수만 셈, 용량 제한은 없음(12-02). 이미지가 아닌 파일은 lib/shared/files.js */
export const MAX_IMG = 20;
export const IMG_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/* 문서 보관 탭 */
export const SCOPES = [
  { k: 'done', label: '완료', file: '완료', ok: (s) => s === 'done' },
  { k: 'open', label: '끝나지 않음', file: '진행', ok: (s) => s === 'review' || s === 'progress' },
  { k: 'stop', label: '보류', file: '보류', ok: (s) => s === 'hold' || s === 'cancel' || s === 'withdrawn' },
  { k: 'all', label: '전체', file: '전체', ok: () => true },
];

/* 이미지 주소: /api/files/<24자리 16진수> */
export const FILE_SRC_RE = /^\/api\/files\/[a-f0-9]{24}$/;
export const fileIdsIn = (html) => [...String(html || '').matchAll(/\/api\/files\/([a-f0-9]{24})/g)].map((m) => m[1]);
