/* 수정 요청 단계 · 요청 전체 진행 단계 (2026-12-02, 사용자: "Flow 는 진행 · 피드백 · 결론이 끝이라 싫다 —
   수정 중 같은 상태가 있어야 상대방도 '지금 내 재수정이 들어가고 있구나'를 정확히 안다")
   수정 요청(rev 글) 하나: 요청됨 → 확인함 → 수정 중 → 반영 완료(몇 차본) → 요청자 확인 완료 / 다시 수정 요청(이어 붙음)
   요청 전체: 접수 → 담당 확인 → 작업 중 → 시안 공유(N차) → 수정 반영 → 최종 확인 → 완료 */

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

/* 요청 전체 단계. revs = 요청 문서의 수정 요청 집계 { total, open, doing, done, ok } (open = 요청됨+확인함) */
/* 요청자가 '확인 완료'를 눌러야 끝나는 요청 (12-02 사용자: "오류 수정은 업무를 지시한 사람이 완료 처리해야 완료")
   = 간단 요청(사이트 수정 · 오류 수정 같은 작은 일) · 개발 '오류(버그) 신고'. 그 밖의 요청은 담당 팀도 완료 처리할 수 있지만 요청자 확인은 계속 요청함 */
export const requesterCompletes = (r) => r?.kind === 'quick' || r?.type === '오류(버그) 신고';

/* 요청자가 확인할 차례인지 (12-02 사용자: "완료됐으니 확인해 달라를 계속 전달해야 하는 상황을 없애고 싶다")
   반영 완료된 수정 요청 · 올라온 완성본 · 완료 보고 · 담당 팀이 완료 처리한 것 중 요청자가 아직 '확인 완료'를 안 누른 것.
   담당 팀이 수정 중이면(요청됨 · 확인함 · 수정 중) 담당 팀 차례라 빼고, 12-02 이전에 끝난 요청은 빼서 예전 요청이 쏟아지지 않게 */
const CONFIRM_FROM = '2026-12-02';
export function needsConfirm(r, s) {
  if (!r || r.confirmedAt || ['withdrawn', 'cancel', 'hold'].includes(s)) return null;
  const v = r.revs || {};
  if ((v.done || 0) > 0) return { k: 'revs', n: v.done, label: `반영된 수정 요청 ${v.done}건` };
  if ((v.open || 0) + (v.doing || 0) > 0) return null;
  const round = r.results?.round || 0;
  const last = [r.results?.at, r.reported?.at, r.updatedAt].filter(Boolean).sort().pop() || '';
  if (last < CONFIRM_FROM) return null;
  if (s === 'done') return { k: 'done', round, label: round ? `${round}차 완성본 · 완료 처리됨` : '완료 처리됨' };
  if (round > 0) return { k: 'round', round, label: `${round}차 완성본` };
  if (r.reported?.at) return { k: 'report', label: '완료 보고' };
  return null;
}

export function progressOf(r, rv, s) {
  const round = r.results?.round || 0;
  const reported = !!r.reported?.at;
  const v = r.revs || {};
  const pend = (v.open || 0) + (v.doing || 0) + (v.done || 0);
  const confirmed = !!r.confirmedAt || s === 'done';
  const steps = [
    { k: 'in', label: '접수' },
    { k: 'ack', label: '담당 확인' },
    { k: 'work', label: '작업 중' },
    { k: 'share', label: round ? `${round}차 공유` : reported ? '완료 보고' : '시안 공유' },
    { k: 'fix', label: '수정 반영' },
    { k: 'check', label: '요청자 확인' },
    { k: 'end', label: '완료' },
  ];
  // 어디까지 왔는지
  let at = 0;
  if (s !== 'review' || rv?.designer || rv?.start) at = 1;
  if (s === 'progress' || round > 0 || s === 'done') at = 2;
  if (round > 0 || reported) at = 3;
  if (pend > 0 || (v.total || 0) > 0) at = Math.max(at, pend > 0 ? 4 : 3);
  if (confirmed) at = 5;
  if (s === 'done') at = 6;
  // 지금 한 줄
  let now;
  if (s === 'cancel') now = '취소된 요청';
  else if (s === 'withdrawn') now = '철회된 요청';
  else if (s === 'hold') now = '보류 중';
  else if (s === 'done') now = r.confirmedAt ? '완료 · 요청자 확인 완료' : '완료 처리 · 요청자 확인 대기';
  else if (confirmed) now = '요청자 확인 완료';
  else if (v.doing) now = `${round ? round + '차 ' : ''}수정 중 · 수정 요청 ${v.total}건 중 ${(v.done || 0) + (v.ok || 0)}건 반영`;
  else if (v.open) now = `수정 요청 ${v.open}건 확인 대기`;
  else if (v.done) now = `반영 완료 ${v.done}건 · 요청자 확인 대기`;
  else if (round > 0) now = `${round}차 시안 공유됨 · 요청자 확인 대기`;
  else if (reported) now = '완료 보고 · 요청자 확인 대기';
  else if (at >= 2) now = '작업 중';
  else if (at === 1) now = '담당 확인 · 착수 전';
  else now = '접수 · 담당 확인 대기';
  return { steps: steps.map((x, i) => ({ ...x, state: i < at ? 'done' : i === at ? 'now' : 'todo' })), at, now, pend };
}
