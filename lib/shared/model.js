/* 요청서(r) + 디자인팀 회신(rv)에서 화면이 쓰는 값을 뽑는 헬퍼 */
import { SMAP, LEGACY, teamsOf, coPeople } from './constants.js';
import { fmt, fmtMeet } from './dates.js';
import { formOf } from './forms.js';

export const statusOf = (r, rv) => {
  if (!r) return 'review';
  if (r.withdrawn) return 'withdrawn';
  const s = rv?.status || 'review';
  return LEGACY[s] || s;
};
export const statusLabel = (s) => (SMAP[s] || { label: '철회' }).label;
export const liveOf = (r, rv) => rv?.live || r?.live || '';
export const startOf = (r, rv) => rv?.start || r?.requestDate || '';
export const draftOf = (r, rv) => rv?.draft || r?.draft || '';
/* 접힌 요청(취소·철회) — 목록 기본 보기와 일정표에서 빠짐 */
export const isDropped = (s) => s === 'cancel' || s === 'withdrawn';
export const isOpenStatus = (s) => s !== 'done' && !isDropped(s);
/* 담당자: 디자인팀이 정한 사람 > 요청할 때 고른 팀의 담당자 */
export const assigneeOf = (r, rv) => rv?.designer || r?.assignee || '';

export const chList = (r) => (r.channels || []).map((c) => (c === '기타' && r.channelEtc ? '기타(' + r.channelEtc + ')' : c));

/* 요청 하나를 바로 여는 주소 — 로그인 전이면 로그인 뒤에 열림 (12-02) */
export const requestUrl = (id, base) => `${String(base || '').replace(/\/$/, '')}/?open=${id}`;

/* Flow 공유용 요약 (12-02 사용자: "Flow 에 올릴 때 요청 URL 을 붙여서, 자세한 업무는 그 URL 에서 확인하게")
   link = 요청 바로가기 주소 → 제목 바로 아래 한 줄 */
export function shareText(r, rv = {}, link = '') {
  const s = statusOf(r, rv);
  const who = assigneeOf(r, rv);
  const tl = teamsOf(r);
  const co = coPeople(r);
  return [
    `[${tl.length > 1 ? tl.join('+') + ' 협업' : r.team || '디자인'} 요청] ${r.no} ${r.title}`,
    link ? `▶ 자세한 업무 · 진행 상황 · 완성본은 여기서 확인해 주세요: ${link}` : null,
    tl.length ? `· 요청 팀: ${tl.join(' + ')}${who ? ` (담당 ${who}${co.length ? ' · 함께 ' + co.join(', ') : ''})` : ''}` : null,
    `· 요청: ${r.dept} / ${r.name} (${r.requestDate})`,
    `· 유형: ${r.type}${r.channels?.length ? ' / ' + chList(r).join(', ') : ''}`,
    r.place ? `· ${formOf(r.team).place?.label || '설치 장소'}: ${r.place}` : null,
    r.items?.length ? `· ${formOf(r.team).items.label}: ${r.items.map((x) => `${x.kind} ${x.qty}개${x.size ? ' (' + x.size + ')' : ''}`).join(', ')}` : null,
    `· ${formOf(r.team).goal.label}: ${r.goal}`,
    `· ${formOf(r.team).draft.short}: ${fmt(draftOf(r, rv))} / ${formOf(r.team).live.short}: ${fmt(liveOf(r, rv))}`,
    `· 상태: ${statusLabel(s)}${who ? ' / 담당 ' + who : ''}`,
    rv.meeting ? `· 미팅: ${fmtMeet(rv.meeting)}` : null,
    rv.note ? `· 디자인팀 메모: ${rv.note}` : null,
    r.files ? `· 자료: ${r.files.replace(/\n/g, ' ')}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

export const safeName = (s) =>
  String(s || '')
    .replace(/[\\/:*?"<>|\n\r\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
