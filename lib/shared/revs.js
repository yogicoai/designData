/* 수정 요청 · 요청 전체 진행 단계
   12-09 사용자: "1차 완성 → 확인이면 완료 / 1차 완성 → 수정 요청 → 수정본 → 완료 — 중간 상태가 뒤죽박죽이라 헷갈려"
   수정 요청(rev 글) 하나: 반영 전(요청됨) → 'N차 시안에 반영'(담당 팀이 다음 시안을 보낼 때 한꺼번에) → 확정(요청자가 [이대로 확정]을 누를 때 한꺼번에 — 12-10 예전 '확인 완료')
   예전의 확인함 · 수정 중 · 재수정 요청됨(seen · doing · again)은 예전 글에만 남아 있음 — 새로 만들지 않음
   요청 전체(12-04 → 12-09 '예정' 없앰): 요청 → 진행 → 검토 → 완료 — 상태 이름표와 똑같은 4칸. 몇 차 수정 중인지는 칸 이름과 아래 한 줄에 */
import { stageOf, statusOf, turnAuto, turnOf, sentRound, roundTitle, pendingRevs } from './model.js';
import { fmt, kstToday } from './dates.js';

export const REV_STATES = [
  { k: 'open', label: '요청됨' },
  { k: 'seen', label: '확인함' },
  { k: 'doing', label: '수정 중' },
  { k: 'done', label: '반영 완료' },
  { k: 'ok', label: '확정' },
];
export const REV_LABEL = { ...Object.fromEntries(REV_STATES.map((x) => [x.k, x.label])), again: '재수정 요청됨' };
export const revLabel = (k) => REV_LABEL[k || 'open'] || '요청됨';
export const revIndex = (k) => (k === 'again' ? 4 : Math.max(0, REV_STATES.findIndex((x) => x.k === (k || 'open'))));
/* 아직 끝나지 않은 수정 요청 = 요청됨 · 확인함 · 수정 중 · 반영 완료(요청자 확인 전) */
export const revPending = (k) => ['open', 'seen', 'doing', 'done', undefined, ''].includes(k);
/* 반영 전(담당 팀 차례)인 수정 요청 */
export const revWaiting = (k) => ['open', 'seen', 'doing', undefined, null, ''].includes(k);

/* 수정 요청 글 하나의 표시 (12-09) — { k: wait | done | ok | again, label } */
export function revTag(p, r) {
  const k = p?.rs || 'open';
  if (k === 'again') return { k: 'again', label: '다시 수정 요청함' };
  if (k === 'ok') return { k: 'ok', label: '확정' };
  if (k === 'done') return { k: 'done', label: p.rsRound ? `${roundTitle(p.rsRound, r)}에 반영` : '반영됨' };
  return { k: 'wait', label: '반영 전' };
}

/* 요청자가 [이대로 확정]을 눌러야 끝나는 요청 (12-02 사용자: "오류 수정은 업무를 지시한 사람이 완료 처리해야 완료")
   = 간단 요청(사이트 수정 · 오류 수정 같은 작은 일) · 개발 '오류(버그) 신고'. 그 밖의 요청은 담당 팀도 완료 처리할 수 있지만 요청자 확인은 계속 요청함 */
export const requesterCompletes = (r) => r?.kind === 'quick' || r?.type === '오류(버그) 신고';

/* 요청자가 확인할 차례인지 (12-02 사용자: "완료됐으니 확인해 달라를 계속 전달해야 하는 상황을 없애고 싶다")
   보낸 시안(예전 요청은 올라온 완성본 · 완료 보고 · 반영된 수정 요청) · 담당 팀이 완료 처리한 것 중 요청자가 아직 [이대로 확정]을 안 누른 것.
   반영 전 수정 요청이 있으면 담당 팀 차례라 빼고, 12-02 이전에 끝난 요청은 빼서 예전 요청이 쏟아지지 않게 */
const CONFIRM_FROM = '2026-12-02';
export function needsConfirm(r, s, rv) {
  if (!r || r.confirmedAt || ['withdrawn', 'cancel', 'hold'].includes(s)) return null;
  const v = r.revs || {};
  if (pendingRevs(r) > 0) return null;
  if (s === 'progress' && rv && turnAuto(r) === 'check' && turnOf(r, rv) === 'progress') return null; // 담당 팀이 '진행'으로 돌려놓음 — 아직 담당 팀 차례
  const n = sentRound(r);
  const last = [r.sent?.at, r.results?.at, r.reported?.at, r.updatedAt].filter(Boolean).sort().pop() || '';
  if (last < CONFIRM_FROM) return null;
  if (s === 'done') return { k: 'done', round: n, label: n ? `${roundTitle(n, r)} · 완료 처리됨` : '완료 처리됨' };
  if (n > 0) return { k: 'round', round: n, label: roundTitle(n, r) };
  if (r.reported?.at) return { k: 'report', label: '완료 보고' };
  if ((v.done || 0) > 0) return { k: 'revs', n: v.done, label: `반영된 수정 요청 ${v.done}건` };
  return null;
}

/* 요청 전체의 진행 4칸 + 지금 한 줄. revs = 요청 문서의 수정 요청 집계 { total, open, doing, done, ok, at } (open = 요청됨+확인함) */
export function progressOf(r, rv, s = statusOf(r, rv)) {
  const st = stageOf(r, rv);
  const n = sentRound(r);
  const v = r.revs || {};
  const pend = pendingRevs(r);
  const steps = [
    { k: 'review', label: '요청' },
    { k: 'progress', label: st === 'progress' && pend && n ? `${n + 1}차 수정 중` : '진행' },
    // 12-10 시안이 오가는 동안은 모두 '검토' — 수정 요청을 반영하는 중이면 칸 이름이 'N+1차 수정 중'
    { k: 'check', label: st === 'check' && n ? (pend ? `${n + 1}차 수정 중` : `${n}차 검토`) : '검토' },
    { k: 'done', label: '완료' },
  ];
  // 어디까지 왔는지 — 보류 · 취소 · 철회는 멈춘 자리
  let at = steps.findIndex((x) => x.k === st);
  if (at < 0) at = turnAuto(r) === 'check' ? 2 : (rv?.start && rv.start <= kstToday()) || (v.total || 0) > 0 ? 1 : 0;
  // 지금 한 줄
  let now;
  if (s === 'cancel') now = '취소된 요청';
  else if (s === 'withdrawn') now = '철회된 요청';
  else if (s === 'hold') now = '보류 중';
  else if (s === 'done') now = r.confirmedAt ? '완료 · 요청자 확정' : '완료 처리 · 요청자 확정 대기';
  else if (pend && n) now = `${roundTitle(n, r)} 수정 요청 ${pend}건 · ${roundTitle(n + 1, r)} 작업 중`;
  else if (pend) now = `수정 요청 ${pend}건 · 작업 중`;
  else if (st === 'progress') now = '작업 중';
  else if (st === 'check' && n) now = `${roundTitle(n, r)} 보냄 · 요청자 확정 대기`;
  else if (st === 'check' && r.reported?.at) now = '완료 보고 · 요청자 확정 대기';
  else if (st === 'check') now = '요청자 확인 · 회신 대기';
  else now = rv?.start && rv.start > kstToday() ? `작업 시작 전 · ${fmt(rv.start)} 시작` : '작업 시작 전';
  return { steps: steps.map((x, i) => ({ ...x, state: i < at ? 'done' : i === at ? 'now' : 'todo' })), at, now, pend, st };
}
