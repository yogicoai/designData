/* 협업 요청 = 팀마다 따로 진행 (2026-12-10, lib/shared/track.js) — 서버에서 팀 하나를 다룰 때 쓰는 자리 계산
   tk = 함께하는 팀 이름(그 팀 자리 tk.<팀>) 또는 ''(주 팀 · 협업이 아닌 요청 — 예전 자리)
   P(k)    = 요청 문서 · 검토 문서 안 저장 자리 ('sent' → 'tk.개발.sent')
   postQ   = 이 팀 글만 찾는 조건 (주 팀 글은 track 없음)
   ev      = 진행 기록 data 에 붙일 팀 이름 (협업 요청만) */
import { isSplit, trackParam, trackR, trackRv } from '../shared/track.js';
import { teamsOf } from '../shared/constants.js';

export function trackCtx(r, rv, want) {
  const tk = trackParam(r, want);
  const split = isSplit(r);
  const team = split ? (tk || teamsOf(r)[0]) : r.team;
  return {
    tk, split, team,
    R: split ? trackR(r, team) : r,
    RV: (split ? trackRv(r, rv || {}, team) : rv) || {},
    P: (k) => (tk ? `tk.${tk}.${k}` : k),
    postQ: { track: tk || null },
    post: tk ? { track: tk } : {},
    ev: split ? { team } : {},
  };
}
