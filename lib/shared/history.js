/* 진행 기록 한 줄 — 이름(title) · 내용(lines) · 아이콘. 화면의 '진행 기록'과 내려받기(엑셀 · 워드)가 같은 문장을 씀 (12-04) */
import { LEAD } from './constants.js';
import { formOf } from './forms.js';
import { fmt, fmtMeet } from './dates.js';
import { statusLabel } from './model.js';
import { catLabel, isRevCat } from './posts.js';
import { revLabel } from './revs.js';
import { josa } from './josa.js';

/* 남긴 사람이 지울 수 있는 것 (2026-12-02, 사용자: "본인이 올린 건 본인이 지울 수 있게")
   - 담당 팀 처리(확인 · 상태 · 담당 · 일정 · 진행률 · 메모) · 수정 요청 단계 바꿈 = 손으로 남긴 처리 기록 → 남긴 사람이 지울 수 있음
   - 접수 · 요청서 수정 · 철회 · 완성본 · 확인 완료 · 자동 기록 = 요청서 자체의 기록(무엇이 언제 바뀌었는지 아는 유일한 기록)이라 남김
   - 글(수정 요청 · 댓글) 기록은 그 글을 지우면 같이 지워짐
   지운 기록은 화면 · 알림함에서 빠지고, DB 에는 hidden 표시로 남음 (지금 상태 · 진행률 값은 그대로) */
export const HIDEABLE = ['review', 'rev_state', 'ack'];
export const canHideEvent = (e, uid) => !!uid && e?.by === uid && HIDEABLE.includes(e?.type) && !e?.data?.auto;

/* 보여 줄 큰 일. 요청자 확인 때 저절로 남는 '완료' 줄은 확인 줄과 같은 말이라 뺌 */
const SHOWN = ['create', 'ack', 'edit', 'withdraw', 'review', 'results', 'rev_state', 'confirm'];
const sameAsConfirm = (e) => e.type === 'review' && !!e.data?.auto && (e.data.changes || []).some((c) => c.k === 'status' && c.to === 'done');
export const isBig = (e) => (SHOWN.includes(e.type) && !sameAsConfirm(e)) || (e.type === 'post' && (isRevCat(e.data?.cat) || e.data?.cat === 'done'));
/* 진행률 · 지금 하는 일만 바꾼 줄 (내려받기에서는 뺌) */
export const progressOnly = (e) => e.type === 'review' && !e.data?.auto && (e.data?.changes || []).every((c) => ['pct', 'now'].includes(c.k));

const BIG_EDIT = new Set(['live', 'draft', 'team', 'title', 'name', 'products']); // 대표 상품(12-07)도 무엇이 바뀌었는지 그대로
function changeText(c) {
  if (c.k === 'products') return c.from === c.to ? `${c.label} 품번 · 링크 수정` : `${c.label}: ${c.from || '없음'} → ${c.to || '없음'}`;
  if (c.k === 'status') return `상태 ${statusLabel(c.fromSt || c.from)} → ${statusLabel(c.toSt || c.to)}`;
  if (c.k === 'turn') return `상태 ${c.from} → ${c.to}`;
  if (c.k === 'designer') return `담당자 ${c.from || '미배정'} → ${c.to || '미배정'}`;
  if (c.k === 'meeting') return c.to ? `미팅 ${fmtMeet(c.to)}` : '미팅 취소';
  if (c.k === 'note') return c.to ? `메모: ${c.to.length > 60 ? c.to.slice(0, 60) + '…' : c.to}` : '메모 지움';
  if (['draft', 'live', 'start'].includes(c.k)) {
    const left = c.k === 'live' && c.to && c.left != null && c.left >= 0 ? ` (그때 남은 영업일 ${c.left}일)` : '';
    return `${c.label} ${c.from ? fmt(c.from) : '미정'} → ${c.to ? fmt(c.to) : '미정'}${left}`;
  }
  return `${c.label}: ${c.from || '없음'} → ${c.to || '없음'}`;
}
/* 담당 팀이 손으로 바꾼 줄의 이름 — 무슨 일인지 바로 보이게 */
function reviewTitle(d) {
  const ch = d.changes || [];
  const c = ch.find((x) => x.k === 'status' || x.k === 'turn');
  if (!c) return progressOnly({ type: 'review', data: d }) ? '진행 상황' : '담당 · 일정 정리';
  const from = c.k === 'turn' ? c.from : statusLabel(c.fromSt || c.from);
  const to = c.k === 'turn' ? c.to : statusLabel(c.toSt || c.to);
  if (to === '진행') return ['보류', '취소'].includes(from) ? '다시 시작' : ['검토', '완료'].includes(from) ? '다시 진행' : '작업 시작';
  return { 완료: '완료 처리', 보류: '보류', 취소: '취소', 요청: '‘요청’으로 되돌림' }[to] || `‘${to}’${josa(to, '로').slice(to.length)} 바꿈`; // 예정으로 · 검토로
}

export function describeEvent(e, r) {
  const cfg = formOf(r.team);
  const d = e.data || {};
  switch (e.type) {
    case 'create': {
      const lead = d.lead ?? null;
      return { title: d.proxy ? `요청 접수 (${d.for} 대신 등록)` : '요청 접수', lines: [d.live ? `희망 ${cfg.live.short} ${fmt(d.live)} · 작업 기간 영업일 ${lead ?? '?'}일` : ''], warn: lead != null && lead < LEAD, flag: '기본 기간보다 짧음', ic: 'clipboard' };
    }
    case 'edit': {
      const ch = d.changes || [];
      const big = ch.filter((c) => BIG_EDIT.has(c.k));
      const rest = ch.filter((c) => !BIG_EDIT.has(c.k));
      return {
        title: '요청서 수정', ic: 'pencil',
        lines: [...big.map(changeText), rest.length ? `그 밖에 ${rest.slice(0, 2).map((c) => c.label).join(', ')}${rest.length > 2 ? ` 등 ${rest.length}개` : ''} 수정` : ''],
        warn: ch.some((c) => c.k === 'live' && c.from && c.to && c.to < c.from), flag: '일정 앞당김',
      };
    }
    case 'withdraw': return { title: '요청 철회', lines: [], ic: 'close' };
    case 'ack': return { title: '담당 팀 확인', lines: [d.start ? `요청 → 예정 · ${fmt(d.start)} 작업 시작 예정` : '요청 → 예정'], ic: 'eye', ok: true };
    case 'review': {
      if (!d.auto) return { title: reviewTitle(d), lines: (d.changes || []).map(changeText), ic: 'check' };
      // 저절로 바뀐 상태: 요청자 확인 → 완료 · 완료 뒤 수정 요청 → 다시 진행 · 완성본/완료 보고 → 검토
      const sc = (d.changes || []).find((c) => c.k === 'status');
      if (sc?.to === 'done') return { title: '완료', lines: [d.auto], ic: 'check', ok: true };
      if (sc?.from === 'done') return { title: '다시 진행', lines: [d.auto], ic: 'redo', rev: true };
      return { title: statusLabel(sc?.toSt || sc?.to) || '상태 바뀜', lines: [d.auto], ic: 'eye' };
    }
    case 'results': return { title: `${d.round}차 완성본`, lines: [d.added ? `파일 ${d.added}개` : ''], ic: 'image', ok: true };
    case 'post':
      if (d.cat === 'done') return { title: `완료 보고${d.marks ? ` · 위치 ${d.marks}곳` : ''}`, lines: [d.text ? `“${d.text}”` : ''], ic: 'check', ok: true };
      return { title: `${catLabel(d.cat)}${d.n ? ` · ${d.n}번째` : ''}${d.marks ? ` · 위치 ${d.marks}곳` : ''}`, lines: [d.text ? `“${d.text}”` : ''], ic: 'flag', rev: true };
    case 'rev_state': return { title: `수정 요청 ${d.n}번째 · ${revLabel(d.to)}${d.round ? ` (${d.round}차본)` : ''}`, lines: [d.text ? `“${d.text}”` : '', d.to === 'again' ? `→ ${d.next}번째 수정 요청으로 이어짐` : ''], ic: d.to === 'ok' || d.to === 'done' ? 'check' : 'flag', ok: d.to === 'ok', rev: d.to !== 'ok' };
    case 'confirm': return { title: d.proxy ? '확인 완료 (담당 팀이 대신)' : '요청자 확인 완료', lines: [`${d.round ? d.round + '차 완성본' : '결과'} 확인 → 완료`], ic: 'check', ok: true };
    default: return null;
  }
}
