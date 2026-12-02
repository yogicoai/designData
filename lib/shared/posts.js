/* 전달 사항 — 게시글 항목 (2026-12-01, 사용자: "전달하기 전에 항목을 select 로 고르게 · 나중에 그래프화")
   key 는 집계(누가 몇 번 수정·보완 요청을 했는지 등)에 쓰이므로 바꾸지 말 것. 이름(label)·순서는 바꿔도 됨.
   rev: true = '수정·보완 요청'으로 셈 (요청자 본인 또는 담당 팀만 남길 수 있음, 담당 팀에 자동 알림) */
export const POST_CATS = {
  talk: { label: '댓글' }, // 항목 없이 그냥 다는 댓글 (12-02 Flow 처럼 '댓글 · 대댓글') — 고르는 항목 목록엔 안 나옴
  fix: { label: '수정 요청', rev: true },
  supplement: { label: '보완 요청', rev: true },
  sku: { label: '상품 품번 전달' },
  copy: { label: '문구 · 카피 전달' },
  material: { label: '자료 전달' },
  direction: { label: '개발 방향성' },
  logic: { label: '개발 로직 전달' },
  bug: { label: '오류 제보' },
  schedule: { label: '일정 조율' },
  done: { label: '완료 보고' },
  etc: { label: '기타' },
};

/* 팀마다 고를 수 있는 항목 (순서대로 보임) */
const BY_TEAM = {
  디자인: ['fix', 'supplement', 'sku', 'copy', 'material', 'schedule', 'done', 'etc'],
  VMD: ['fix', 'supplement', 'sku', 'copy', 'material', 'schedule', 'done', 'etc'],
  개발: ['fix', 'supplement', 'direction', 'logic', 'bug', 'sku', 'material', 'schedule', 'done', 'etc'],
};
export const catsFor = (team) => BY_TEAM[team] || BY_TEAM['디자인'];
export const catLabel = (k) => POST_CATS[k]?.label || '기타';
export const isRevCat = (k) => !!POST_CATS[k]?.rev;
export const TALK = 'talk';
export const catAllowed = (team, k) => k === TALK || catsFor(team).includes(k);
