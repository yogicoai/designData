/* 수정 요청 단계 · 요청 전체 진행 단계 (2026-12-02, 사용자: "Flow 는 진행 · 피드백 · 결론이 끝이라 싫다 —
   수정 중 같은 상태가 있어야 상대방도 '지금 내 재수정이 들어가고 있구나'를 정확히 안다")
   수정 요청(rev 글) 하나: 요청됨 → 확인함 → 수정 중 → 반영 완료(몇 차본) → 요청자 확인 완료 / 다시 수정 요청(이어 붙음)
   요청 전체(12-04): 요청 → 예정 → 진행 → 검토 → 완료 — 상태 이름표와 똑같은 5칸. 몇 차 수정 중인지는 칸 이름과 아래 한 줄에 */
import { stageOf, statusOf, turnAuto, turnOf, isAcked } from './model.js';
import { fmt } from './dates.js';

export const REV_STATES = [
  { k: 'open', label: '요청됨' },
  { k: 'seen', label: '확인함' },
  { k: 'doing', label: '수정 중' },
  { k: 'done', label: '반영 완료' },
  { k: 'ok', label: '확인 완료' },
];
export const REV_LABEL = { ...Object.fromEntries(REV_STATES.map((x) => [x.k, x.label])), again: '재수정 요청됨' };
export const revLabel = (k) => REV_LABEL[k || 'open'] || '요청됨';
export const revIndex = (k) => (k === 'again' ? 4 : Math.max(0, REV_STATES.findIndex((x) => x.k === (k || 'open'))));
/* 아직 끝나지 않은 수정 요청 = 요청됨 · 확인함 · 수정 중 · 반영 완료(요청자 확인 전) */
export const revPending = (k) => ['open', 'seen', 'doing', 'done', undefined, ''].includes(k);

/* 요청자가 '확인 완료'를 눌러야 끝나는 요청 (12-02 사용자: "오류 수정은 업무를 지시한 사람이 완료 처리해야 완료")
   = 간단 요청(사이트 수정 · 오류 수정 같은 작은 일) · 개발 '오류(버그) 신고'. 그 밖의 요청은 담당 팀도 완료 처리할 수 있지만 요청자 확인은 계속 요청함 */
export const requesterCompletes = (r) => r?.kind === 'quick' || r?.type === '오류(버그) 신고';

/* 요청자가 확인할 차례인지 (12-02 사용자: "완료됐으니 확인해 달라를 계속 전달해야 하는 상황을 없애고 싶다")
   반영 완료된 수정 요청 · 올라온 완성본 · 완료 보고 · 담당 팀이 완료 처리한 것 중 요청자가 아직 '확인 완료'를 안 누른 것.
   담당 팀이 수정 중이면(요청됨 · 확인함 · 수정 중) 담당 팀 차례라 빼고, 12-02 이전에 끝난 요청은 빼서 예전 요청이 쏟아지지 않게 */
const CONFIRM_FROM = '2026-12-02';
export function needsConfirm(r, s, rv) {
  if (!r || r.confirmedAt || ['withdrawn', 'cancel', 'hold'].includes(s)) return null;
  const v = r.revs || {};
  if ((v.done || 0) > 0) return { k: 'revs', n: v.done, label: `반영된 수정 요청 ${v.done}건` };
  if ((v.open || 0) + (v.doing || 0) > 0) return null;
  if (s === 'progress' && rv && turnAuto(r) === 'check' && turnOf(r, rv) === 'progress') return null; // 담당 팀이 '진행'으로 돌려놓음 — 아직 담당 팀 차례
  const round = r.results?.round || 0;
  const last = [r.results?.at, r.reported?.at, r.updatedAt].filter(Boolean).sort().pop() || '';
  if (last < CONFIRM_FROM) return null;
  if (s === 'done') return { k: 'done', round, label: round ? `${round}차 완성본 · 완료 처리됨` : '완료 처리됨' };
  if (round > 0) return { k: 'round', round, label: `${round}차 완성본` };
  if (r.reported?.at) return { k: 'report', label: '완료 보고' };
  return null;
}

/* 요청 전체의 진행 5칸 + 지금 한 줄. revs = 요청 문서의 수정 요청 집계 { total, open, doing, done, ok, at } (open = 요청됨+확인함) */
export function progressOf(r, rv, s = statusOf(r, rv)) {
  const st = stageOf(r, rv);
  const round = r.results?.round || 0;
  const reported = !!r.reported?.at;
  const v = r.revs || {};
  const pend = (v.open || 0) + (v.doing || 0) + (v.done || 0);
  const fixing = (v.open || 0) + (v.doing || 0) > 0;
  const steps = [
    { k: 'review', label: '요청' },
    { k: 'plan', label: '예정' },
    { k: 'progress', label: st === 'progress' && fixing ? `${round ? round + '차 ' : ''}수정 중` : '진행' },
    { k: 'check', label: st === 'check' && round ? `${round}차 검토` : '검토' },
    { k: 'done', label: '완료' },
  ];
  // 어디까지 왔는지 — 보류 · 취소 · 철회는 멈춘 자리
  let at = steps.findIndex((x) => x.k === st);
  if (at < 0) at = turnAuto(r) === 'check' ? 3 : rv?.start || (v.total || 0) > 0 ? 2 : isAcked(rv) ? 1 : 0;
  // 지금 한 줄
  let now;
  if (s === 'cancel') now = '취소된 요청';
  else if (s === 'withdrawn') now = '철회된 요청';
  else if (s === 'hold') now = '보류 중';
  else if (s === 'done') now = r.confirmedAt ? '완료 · 요청자 확인 완료' : '완료 처리 · 요청자 확인 대기';
  else if (v.doing) now = `${round ? round + '차 ' : ''}수정 중 · 수정 요청 ${v.total}건 중 ${(v.done || 0) + (v.ok || 0)}건 반영`;
  else if (v.open) now = `수정 요청 ${v.open}건 확인 대기`;
  else if (st === 'progress') now = '작업 중';
  else if (v.done) now = `반영 완료 ${v.done}건 · 요청자 확인 대기`;
  else if (st === 'check' && round > 0) now = `${round}차 완성본 올림 · 요청자 확인 대기`;
  else if (st === 'check' && reported) now = '완료 보고 · 요청자 확인 대기';
  else if (st === 'check') now = '요청자 확인 · 회신 대기';
  else if (st === 'plan') now = rv?.start ? `${fmt(rv.start)} 작업 시작 예정` : '담당자가 확인했어요 · 작업 시작 전';
  else now = '담당자 확인 대기';
  return { steps: steps.map((x, i) => ({ ...x, state: i < at ? 'done' : i === at ? 'now' : 'todo' })), at, now, pend, st };
}
