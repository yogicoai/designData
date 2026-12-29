/* 진행 기록 한 줄 — 이름(title) · 내용(lines) · 아이콘. 화면의 '진행 기록'과 내려받기(엑셀 · 워드)가 같은 문장을 씀 (12-04) */
import { formOf, leadOf } from './forms.js';
import { fmt, fmtMeet } from './dates.js';
import { statusLabel, roundTitle, LIVE_BY_STAFF } from './model.js';
import { catLabel, isRevCat } from './posts.js';
import { revLabel } from './revs.js';
import { josa } from './josa.js';

/* 남긴 사람이 지울 수 있는 것 (2026-12-02, 사용자: "본인이 올린 건 본인이 지울 수 있게")
   - 담당 팀 처리(확인 · 상태 · 담당 · 일정 · 진행률 · 메모) · 수정 요청 단계 바꿈 = 손으로 남긴 처리 기록 → 남긴 사람이 지울 수 있음
   - 접수 · 요청서 수정 · 철회 · 보낸 시안 · 확정 · 자동 기록 = 요청서 자체의 기록(무엇이 언제 바뀌었는지 아는 유일한 기록)이라 남김
   - 글(수정 요청 · 댓글) 기록은 그 글을 지우면 같이 지워짐
   지운 기록은 화면 · 알림함에서 빠지고, DB 에는 hidden 표시로 남음 (지금 상태 · 진행률 값은 그대로) */
export const HIDEABLE = ['review', 'rev_state', 'ack'];
export const canHideEvent = (e, uid) => !!uid && e?.by === uid && HIDEABLE.includes(e?.type) && !e?.data?.auto;

/* 보여 줄 큰 일. 요청자 확인 때 저절로 남는 '완료' 줄은 확인 줄과 같은 말이라 뺌 */
const SHOWN = ['create', 'ack', 'edit', 'withdraw', 'review', 'results', 'send', 'rev_state', 'confirm'];
const sameAsConfirm = (e) => e.type === 'review' && !!e.data?.auto && (e.data.changes || []).some((c) => c.k === 'status' && c.to === 'done');
export const isBig = (e) => (SHOWN.includes(e.type) && !sameAsConfirm(e)) || (e.type === 'post' && (isRevCat(e.data?.cat) || e.data?.cat === 'done'));
/* 진행률 · 지금 하는 일만 바꾼 줄 (내려받기에서는 뺌) */
export const progressOnly = (e) => e.type === 'review' && !e.data?.auto && (e.data?.changes || []).every((c) => ['pct', 'now'].includes(c.k));

const BIG_EDIT = new Set(['live', 'draft', 'team', 'title', 'name', 'products']); // 대표 상품(12-07)도 무엇이 바뀌었는지 그대로
/* 상태 줄의 이전 · 이후 이름. 12-04~12-09 의 '예정'은 이제 '요청'으로 읽음(12-09 '예정' 없앰) — 그래서 예전 '예정 → 요청' 같은 줄은 빈 줄 */
const OLD_ST = { 예정: '요청' };
const stName = (x) => OLD_ST[x] || x;
const stPair = (c) => (c.k === 'turn' ? [stName(c.from), stName(c.to)] : [statusLabel(c.fromSt || c.from), statusLabel(c.toSt || c.to)]);
function changeText(c) {
  if (c.k === 'products') return c.from === c.to ? `${c.label} 품번 · 링크 수정` : `${c.label}: ${c.from || '없음'} → ${c.to || '없음'}`;
  if (c.k === 'status' || c.k === 'turn') { const [a, b] = stPair(c); return a === b ? '' : `상태 ${a} → ${b}`; }
  if (c.k === 'designer') return `담당자 ${c.from || '미배정'} → ${c.to || '미배정'}`;
  if (c.k === 'meeting') return c.to ? `미팅 ${fmtMeet(c.to)}` : '미팅 취소';
  if (c.k === 'note') return c.to ? `메모: ${c.to.length > 60 ? c.to.slice(0, 60) + '…' : c.to}` : '메모 지움';
  if (['draft', 'live', 'start'].includes(c.k)) {
    const left = c.k === 'live' && c.to && c.left != null && c.left >= 0 ? ` (그때 남은 영업일 ${c.left}일)` : '';
    const dv = (v, by) => (v ? fmt(v) : by ? LIVE_BY_STAFF : '미정'); // by = 간단 요청 '작업자 지정'(12-10)
    return `${c.label} ${dv(c.from, c.fromBy)} → ${dv(c.to, c.toBy)}${left}`;
  }
  return `${c.label}: ${c.from || '없음'} → ${c.to || '없음'}`;
}
/* 요청서 수정에서 무엇을 했는지 (12-09 사용자: "요청자가 요청서를 고친 날짜와 어느 부분을 수정 또는 추가했는지 진행 기록에")
   c.act = add(비었던 칸에 적음) · del(지움) · edit(바꿈) — lib/server/events.js diffRequest. 이미지 · 파일 · 위치 표시는 몇 장 늘었는지 줄었는지.
   act 가 없는 예전 기록은 '수정' */
const ACT = { add: '추가', del: '삭제', edit: '수정' };
const UNIT = { refImages: '장', heroImages: '장', refFiles: '개', marks: '곳' };
const countDiff = (c) => (c.n && UNIT[c.k] ? (c.n[1] || 0) - (c.n[0] || 0) : 0);
export function changeAct(c) {
  const d = countDiff(c);
  if (d) return `${c.label} ${Math.abs(d)}${UNIT[c.k]} ${d > 0 ? '추가' : '삭제'}`;
  return `${c.label} ${ACT[c.act] || '수정'}`;
}
/* 한 줄 요약 — 날짜 · 제목처럼 값이 남는 칸은 이전 → 이후, 나머지는 '쿠폰 번호 추가' */
export const editSummary = (changes) => (changes || []).map((c) => (BIG_EDIT.has(c.k) && 'to' in c ? changeText(c) : changeAct(c))).join(' · ');
/* 담당자 알림의 둘째 줄부터 — 여러 칸을 고쳤으면 요약, 매장 수량이 바뀌었으면 어디가 몇 장인지 세 줄까지 (12-28) */
export function editDetail(changes) {
  const ch = changes || [];
  const more = ch.flatMap((c) => c.lines || []);
  return [ch.length > 1 ? editSummary(ch) : '', ...more.slice(0, 3), more.length > 3 ? `외 ${more.length - 3}건` : ''].filter(Boolean).join('\n');
}
/* 알림 글 — '김바르미 과장님이 쿠폰 번호를 추가했어요.' (여럿이면 '요청서를 고쳤어요.' + 요약 줄) */
const VERB = { add: '추가했어요', del: '지웠어요', edit: '고쳤어요' };
export function editSay(name, changes) {
  const who = name ? `${name}님이` : '요청자가';
  const ch = changes || [];
  if (ch.length !== 1) return `${who} 요청서를 고쳤어요.`;
  const c = ch[0];
  const d = countDiff(c);
  if (d) return `${who} ${c.label} ${josa(`${Math.abs(d)}${UNIT[c.k]}`, '을')} ${d > 0 ? '추가했어요' : '지웠어요'}.`;
  if (c.k === 'live' && (c.fromBy || c.toBy)) return `${who} ${josa(c.label, '을')} ${c.toBy ? `‘${LIVE_BY_STAFF}’으로 바꿨어요` : `${fmt(c.to)}로 정했어요`}.`;
  if (['draft', 'live'].includes(c.k) && c.from && c.to) return `${who} ${josa(c.label, '을')} 고쳤어요 (${fmt(c.from)} → ${fmt(c.to)}).`;
  return `${who} ${josa(c.label, '을')} ${VERB[c.act] || '고쳤어요'}.`;
}

/* 담당 팀이 손으로 바꾼 줄의 이름 — 무슨 일인지 바로 보이게 */
function reviewTitle(d) {
  const ch = d.changes || [];
  const c = ch.find((x) => x.k === 'status' || x.k === 'turn');
  if (!c) return progressOnly({ type: 'review', data: d }) ? '진행 상황' : '담당 · 일정 정리';
  const [from, to] = stPair(c);
  // 보류 · 취소에서 다시 하면 — 보낸 시안을 기다리던 요청은 '검토'로 돌아가도 '다시 시작' (12-09)
  if (['보류', '취소'].includes(from) && ['진행', '검토'].includes(to)) return '다시 시작';
  if (to === '진행') return ['검토', '완료'].includes(from) ? '다시 진행' : '작업 시작';
  return { 완료: '완료 처리', 보류: '보류', 취소: '취소', 요청: '‘요청’으로 되돌림' }[to] || `‘${to}’${josa(to, '로').slice(to.length)} 바꿈`; // 검토로
}

export function describeEvent(e, r) {
  const cfg = formOf(r.team);
  const d = e.data || {};
  switch (e.type) {
    case 'create': {
      const lead = d.lead ?? null;
      return { title: d.proxy ? `요청 접수 (${d.for} 대신 등록)` : '요청 접수', lines: [d.live ? `희망 ${cfg.live.short} ${fmt(d.live)} · 작업 기간 영업일 ${lead ?? '?'}일` : d.liveBy ? `완료 날짜 ${LIVE_BY_STAFF} — 담당자가 정해요` : ''], warn: lead != null && lead < leadOf(r), flag: '기본 기간보다 짧음', ic: 'clipboard' };
    }
    case 'edit': {
      // 날짜 · 제목 같은 칸은 이전 → 이후 한 줄씩, 나머지는 '쿠폰 번호 추가 · 메인 타이틀 수정'처럼 무엇을 했는지 모두 (12-09)
      const ch = d.changes || [];
      const big = ch.filter((c) => BIG_EDIT.has(c.k));
      const rest = ch.filter((c) => !BIG_EDIT.has(c.k));
      return {
        title: e.staff ? '요청서 수정 (담당 팀)' : '요청서 수정', ic: 'pencil',
        lines: [...big.map(changeText), rest.map(changeAct).join(' · '), ...ch.flatMap((c) => c.lines || [])],
        warn: ch.some((c) => c.k === 'live' && c.from && c.to && c.to < c.from), flag: '일정 앞당김',
      };
    }
    case 'withdraw': return { title: '요청 철회', lines: [], ic: 'close' };
    // [확인했어요](12-04~12-09) 기록 — 이제 새로 안 생김. '예정'이란 말은 빼고 보여 줌
    case 'ack': return { title: '담당 팀 확인', lines: [d.start ? `작업 시작일 ${fmt(d.start)}` : ''], ic: 'eye', ok: true };
    case 'review': {
      if (!d.auto) return { title: reviewTitle(d), lines: (d.changes || []).map(changeText), ic: 'check' };
      // 저절로 바뀐 상태: 요청자 확인 → 완료 · 완료 뒤 수정 요청 → 다시 검토(시안을 보낸 요청, 12-10) · 다시 진행(예전 기록) · 시안/완료 보고 → 검토
      const sc = (d.changes || []).find((c) => c.k === 'status');
      if (sc?.to === 'done') return { title: '완료', lines: [d.auto], ic: 'check', ok: true };
      if (sc?.from === 'done') return { title: sc.toSt === 'check' ? '다시 검토' : '다시 진행', lines: [d.auto], ic: 'redo', rev: true };
      return { title: statusLabel(sc?.toSt || sc?.to) || '상태 바뀜', lines: [d.auto], ic: 'eye' };
    }
    // 파일 올림 — 12-09 부터는 올리기만 한 것(upload, 요청자에게는 [N차 시안 보내기] 뒤에 보임)과 예전 '올리면 바로 간' 것을 나눔
    case 'results': return d.upload
      ? { title: `${roundTitle(d.round, r)} 파일 올림`, lines: [d.added ? `파일 ${d.added}개` : ''], ic: 'upload' }
      : { title: roundTitle(d.round, r), lines: [d.added ? `파일 ${d.added}개` : ''], ic: 'image', ok: true };
    // 담당 팀이 [N차 시안 보내기]로 요청자에게 보냄 (12-09 · 12-10 예전 '(수정 완료)' 꼬리 뺌)
    case 'send': return {
      title: `${roundTitle(d.n, r)} 보냄`, ic: 'image', ok: true,
      lines: [[d.files ? `파일 ${d.files}개` : '', d.revs ? `수정 요청 ${d.revs}건 반영` : '', d.marks ? `고친 곳 ${d.marks}곳 표시` : ''].filter(Boolean).join(' · '), d.text ? `“${d.text}”` : ''],
    };
    case 'post':
      if (d.cat === 'done') return { title: `완료 보고${d.marks ? ` · 위치 ${d.marks}곳` : ''}`, lines: [d.text ? `“${d.text}”` : ''], ic: 'check', ok: true };
      return { title: `${catLabel(d.cat)}${d.n ? ` · ${d.n}번째` : ''}${d.marks ? ` · 위치 ${d.marks}곳` : ''}`, lines: [d.text ? `“${d.text}”` : ''], ic: 'flag', rev: true };
    case 'rev_state': return { title: `수정 요청 ${d.n}번째 · ${revLabel(d.to)}${d.round ? ` (${d.round}차본)` : ''}`, lines: [d.text ? `“${d.text}”` : '', d.to === 'again' ? `→ ${d.next}번째 수정 요청으로 이어짐` : ''], ic: d.to === 'ok' || d.to === 'done' ? 'check' : 'flag', ok: d.to === 'ok', rev: d.to !== 'ok' };
    case 'confirm': return { title: d.proxy ? '확정 (담당 팀이 대신)' : '요청자 확정', lines: [`${d.round ? `${roundTitle(d.round, r)} ` : ''}확정 → 완료`], ic: 'check', ok: true };
    default: return null;
  }
}
