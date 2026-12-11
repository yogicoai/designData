/* 협업 요청 = 팀마다 따로 진행 (2026-12-10)
   사용자: "협업이면 각자 진행한 디자인 URL 을 보내야 · 디자인이 컨펌 났어도 개발은 진행 중일 수 있으니 분리"
         + 상세 상태 칸 위에 [디자인] [개발] 탭 — "2명의 협업이 들어갔을 때 그런 식으로" · 개발 결과도 요청자가 확정
   → 두 팀이 고른 요청(새로 접수한 것부터 r.split = true)은 팀마다 상태 · 담당 · 일정 · 보낸 시안(결과) · 수정 요청 · 확정이 따로.
     요청 전체 상태는 두 팀을 합쳐서(statusOf · stageOf) — 두 팀 모두 끝나야 '완료'.

   저장 자리 (DB 모양은 그대로 — 주 팀은 예전 자리를 그대로 씀)
     주 팀(teams[0]) = 예전 그대로: requests.sent · revs · confirmedAt · confirmedRound · reported · results / reviews.status · designer · start …
     함께하는 팀    = requests.tk.<팀> = { sent, revs, confirmedAt, confirmedRound, reported, results }
                      reviews.tk.<팀>  = { status, designer, start, draft, live, meeting, note, ackAt, ackBy, turn, updatedAt }
     글(posts)      = 함께하는 팀의 수정 요청 · 보낸 글에 track: '<팀>' (주 팀 글은 track 없음)
     드롭박스       = 함께하는 팀 시안은 결과물/<팀>/N차완성본 (주 팀은 예전처럼 결과물/N차완성본)

   화면 · 서버의 예전 계산(stageOf · guideOf · progressOf · needsConfirm …)은 한 팀짜리 요청을 보는 것처럼 그대로 쓰고,
   팀 하나만 떼어 낸 '보기'(trackR · trackRv)를 넘긴다. 보기에는 inSplit = true · track = 함께하는 팀 이름(주 팀이면 '') */
import { teamsOf, TEAM_MAP } from './constants.js';

export const isSplit = (r) => !!r?.split && teamsOf(r).length > 1;
export const tracksOf = (r) => (isSplit(r) ? teamsOf(r) : []);
/* 함께하는 팀(주 팀이 아닌 팀)인지 — 저장 자리가 tk.<팀> */
export const isCoTrack = (r, t) => isSplit(r) && !!t && teamsOf(r).indexOf(t) > 0;
/* 화면 · API 가 보내는 track 값 정리 — 협업 요청의 팀 이름만, 그 밖엔 '' (주 팀) */
export const trackParam = (r, t) => (isCoTrack(r, t) ? t : '');

const R_FIELDS = ['sent', 'revs', 'confirmedAt', 'confirmedRound', 'reported', 'results'];
/* 요청 문서에서 팀 하나만 — 주 팀은 예전 자리, 함께하는 팀은 tk.<팀> */
export function trackR(r, t) {
  if (!isSplit(r)) return r;
  const tl = teamsOf(r);
  const team = t && tl.includes(t) ? t : tl[0];
  const base = { ...r, split: false, inSplit: true, team, teams: [team], allTeams: tl, track: team === tl[0] ? '' : team };
  if (team === tl[0]) return base;
  const x = r.tk?.[team] || {};
  for (const k of R_FIELDS) base[k] = x[k];
  if (!base.sent) base.sent = { n: 0 };
  base.assignee = TEAM_MAP[team]?.person || '';
  base.draft = ''; // 요청서의 '시안 공유일'은 주 팀 것
  base.liveBy = ''; // '작업자 지정'은 주 팀 것
  return base;
}
const RV_KEYS = ['status', 'designer', 'start', 'draft', 'live', 'meeting', 'note', 'ackAt', 'ackBy', 'turn', 'now', 'pct', 'updatedAt'];
export function trackRv(r, rv, t) {
  if (!isSplit(r)) return rv;
  const tl = teamsOf(r);
  const team = t && tl.includes(t) ? t : tl[0];
  if (team === tl[0]) { const { tk, ...rest } = rv || {}; return rest; }
  const x = rv?.tk?.[team] || {};
  return Object.fromEntries(RV_KEYS.filter((k) => x[k] !== undefined).map((k) => [k, x[k]]));
}
/* 팀마다 { team, r, rv } */
export const trackViews = (r, rv) => tracksOf(r).map((t) => ({ team: t, r: trackR(r, t), rv: trackRv(r, rv, t) }));

/* 두 팀 상태 합치기 — 끝난 팀(완료 · 취소)은 빼고 본다. 둘 다 끝났으면 완료(하나라도 완료면) · 둘 다 보류면 보류 ·
   남은 팀이 모두 '요청'이고 끝난 팀이 없으면 요청 · 모두 '검토'면 검토 · 그 밖엔 진행 */
export function mergeStages(list) {
  const open = list.filter((x) => x !== 'done' && x !== 'cancel');
  if (!open.length) return list.includes('done') ? 'done' : 'cancel';
  const act = open.filter((x) => x !== 'hold');
  if (!act.length) return 'hold';
  if (act.every((x) => x === 'review') && open.length === list.length) return 'review';
  if (act.every((x) => x === 'check')) return 'check';
  return 'progress';
}
