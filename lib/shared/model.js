/* 요청서(r) + 디자인팀 회신(rv)에서 화면이 쓰는 값을 뽑는 헬퍼 */
import { SMAP, LEGACY, STAGES, teamsOf, coPeople } from './constants.js';
import { fmt, fmtMeet } from './dates.js';
import { formOf, heroText, aimLabel, copyFields, chipApps, itemLine, typeText, PAGE_URL } from './forms.js';
import { josa } from './josa.js';
import { isSplit, tracksOf, trackR, trackRv, mergeStages } from './track.js';

export const statusOf = (r, rv) => {
  if (!r) return 'review';
  if (r.withdrawn) return 'withdrawn';
  if (isSplit(r)) return mergeStages(tracksOf(r).map((t) => statusOf(trackR(r, t), trackRv(r, rv, t)))); // 협업 = 두 팀 합침 (12-10, lib/shared/track.js)
  const s = rv?.status || 'review';
  return LEGACY[s] || s;
};
export const statusLabel = (s) => SMAP[s]?.label || '';

/* ── 화면에 보이는 상태 (12-04 → 12-09 '예정' 없앰) ── DB 값(review · progress · done · hold · cancel)은 그대로 두고 여기서 나눔
   ackAt = 담당 팀이 처음 손댄 때. 12-04~12-09 에는 '예정'을 가르던 값 — 이제 화면엔 안 쓰고 기록으로만 남음.
     ackAt 이 없는 예전 기록은 담당 · 일정을 손으로 잡아 둔 게 있으면 손댄 것으로 봄. '요청'으로 되돌리면 ackAt 을 빈 값으로 */
export const isAcked = (rv) => (!rv ? false : rv.ackAt !== undefined ? !!rv.ackAt : !!(rv.designer || rv.start || rv.draft || rv.live || rv.meeting));
/* ── 보내는 것 = 'N차 시안' (12-09 완성본/수정본 하나로 → 12-10 이름 정리) ──
   12-10 사용자: "완성했다고 하는 거에서 수정 요청을 받고 수정완료본 — 이게 조금 헷갈려"
     → 1차든 2차든 모두 'N차 시안'(숫자 = 몇 번째로 보냈는지). 개발팀 요청도 같음 — 12-10 엔 'N차 결과'였는데 12-24 사용자 요청으로 '시안' 하나로
     → 담당 팀 버튼은 [N차 시안 보내기] 하나(예전 [보내기] · [수정 완료]) · '완료'란 말은 요청자만 — [이대로 확정](예전 [확인 완료]) → 상태 '완료'
     → 드롭박스 폴더 이름은 그대로 'N차완성본'(예전 요청과 섞이지 않게 — 화면 이름만 바꿈)
   담당 팀이 파일을 올려도 [N차 시안 보내기]를 누르기 전에는 요청자에게 안 보이고 알림도 안 감.
   sent = { n(보낸 차수 = 몇 번째로 보냈는지), at, by, byName, files, thumbs, images } — 새 요청은 { n: 0 } 으로 시작.
   sent 가 없는 예전 요청은 올라온 완성본 · 완료 보고를 모두 보낸 것으로 봄(예전엔 올리면 바로 갔음) */
export const sentRound = (r) => (r?.sent ? r.sent.n || 0 : (r?.results?.round || 0) || (r?.reported?.at ? 1 : 0));
export const roundWord = () => '시안'; // 팀 · 간단/프로젝트와 상관없이 하나 (부르는 곳은 요청을 넘겨 둠 — 팀마다 다른 이름이 다시 필요하면 여기만)
export const roundTitle = (n, r) => `${n}차 ${roundWord(r)}`;
/* 시안 탭 이름 — 완료된 요청은 '완성 시안'(숫자 없이), 그 밖엔 '시안' (12-10 사용자 "시안 3으로 뜨는 게 아니라 완성 시안") */
export const tabWord = (r, s) => (s === 'done' ? '완성 시안' : roundWord(r));
export const sendLabel = (n, r) => `${roundTitle(n, r)} 보내기`;
/* 반영 전 수정 요청 수 (요청됨 · 예전 확인함 · 수정 중) */
export const pendingRevs = (r) => (r?.revs?.open || 0) + (r?.revs?.doing || 0);

/* 진행 / 검토 — 시안(예전 요청은 올라온 것 · 완료 보고 · 반영된 수정 요청)을 한 번이라도 보냈으면 '검토', 아니면 '진행'
   12-10 사용자: "완성된 시안이 왔다 갔다 할 때는 검토 안에서 · 수정 요청이 들어간다고 다시 진행이 되는 게 아니라 둘 다 검토 안에서"
     → 1차 시안 보냄 → 수정 요청 → 2차 시안 보냄 → … → 확정 이 모두 '검토'. 누가 할 차례인지(수정 중 · 확정 대기)는 '지금 할 일' · 진행 한 줄에
     (예전 12-04 ~ 12-10: 반영 전 수정 요청이 남았으면 '진행'으로 돌아갔음) */
export function turnAuto(r) {
  const v = r?.revs || {};
  if ((v.done || 0) > 0 || sentRound(r) > 0 || r?.reported?.at) return 'check';
  return 'progress';
}
const turnAt = (r) => [r?.sent ? r.sent.at : (r?.results?.round || 0) > 0 ? r.results.at : '', r?.reported?.at, r?.revs?.at].filter(Boolean).sort().pop() || '';
/* 담당 팀이 손으로 바꾼 차례(turn = { k, at })는 그 뒤에 새 시안 · 완료 보고 · 수정 요청이 오면 저절로 풀림 */
export function turnOf(r, rv) {
  const t = rv?.turn;
  if (t && (t.k === 'progress' || t.k === 'check') && String(t.at || '') >= turnAt(r)) return t.k;
  return turnAuto(r);
}
/* 요청 · 진행 · 검토 · 완료 · 보류(+취소 · 철회) 중 무엇인지 */
export function stageOf(r, rv) {
  if (isSplit(r) && !r.withdrawn) return mergeStages(tracksOf(r).map((t) => stageOf(trackR(r, t), trackRv(r, rv, t))));
  const s = statusOf(r, rv);
  if (s === 'progress') return turnOf(r, rv);
  return s;
}
export const stageIndex = (st) => STAGES.findIndex((x) => x.k === st);
export const liveOf = (r, rv) => rv?.live || r?.live || '';
/* 간단 요청 '작업자 지정' (12-10 사용자: 완료 날짜를 협의하거나 기간을 물어볼 때 또 묻고 답하는 일이 생겨서) — 요청자가 완료 날짜를 담당자에게 맡김.
   r.live 는 비고 r.liveBy = 'staff'. 담당자가 처리 칸에서 날짜를 정하면(rv.live) 그 날짜로 보이고 요청자에게 알림 */
export const LIVE_BY_STAFF = '작업자 지정';
/* 목록 · 일정표의 '라이브' 이름 — VMD 요청은 '도착' (12-24 VMD 팀) */
export const liveWord = (r) => (r?.team === 'VMD' ? formOf('VMD').live.short : '라이브');
export const liveTbd = (r, rv) => r?.liveBy === 'staff' && !liveOf(r, rv);
export const liveText = (r, rv) => liveOf(r, rv) || (r?.liveBy === 'staff' ? LIVE_BY_STAFF : '');
export const startOf = (r, rv) => rv?.start || r?.requestDate || '';
export const draftOf = (r, rv) => rv?.draft || r?.draft || '';
/* 접힌 요청(취소·철회) — 목록 기본 보기와 일정표에서 빠짐 */
export const isDropped = (s) => s === 'cancel' || s === 'withdrawn';
/* 참고 프로젝트 줄의 상태 글 (12-11) — 완료면 확정한 차수('2차 시안 확정'), 아니면 상태 이름 */
export function refTag(x) {
  if (!x) return '';
  if (x.s === 'cancel') return '취소';
  if (x.s === 'withdrawn') return '철회';
  if (x.st === 'done') { const n = x.r.confirmedRound || 0; return n ? `${roundTitle(n, x.r)} 확정` : '완료'; }
  return STAGES.find((g) => g.k === x.st)?.label || '';
}
export const isOpenStatus = (s) => s !== 'done' && !isDropped(s);
/* [내 요청]에 넣을 요청 (12-29 — 피드 · 요청 목록 · 일정표가 같이 씀). 요청자 = 내가 올린 것.
   담당 팀 = 내가 올린 것 + 우리 팀(또는 나)에게 온 것 — 담당 팀은 직접 올리는 일이 드물어서, 올린 것만 넣으면 첫 화면이 비어 버림. x = DeskApp 의 줄 */
export const isMine = (x, me) => !!x.r.mine || (!!me?.staff && ((x.teams || []).includes(me.staff) || (!!x.who && x.who === me.name)));
/* 담당 팀에게만 보이는 설명 */
export const mineNote = (me) => (!me?.staff ? '' : `내가 올린 요청과 ${me.staff === '전체' ? '내가 담당인' : `${me.staff}팀에 온`} 요청이에요.`);
/* 담당자: 디자인팀이 정한 사람 > 요청할 때 고른 팀의 담당자 */
export const assigneeOf = (r, rv) => rv?.designer || r?.assignee || '';

/* 노출 채널 · 대상 시스템 글 — 개발 '사내 도구·대시보드'에 dash 화면을 골랐으면 '사내 도구·대시보드 › 오프라인 주문서' 한 칸으로 (12-10) */
export function chList(r) {
  const chips = formOf(r?.team).chips;
  const apps = chipApps(chips);
  const list = r?.channels || [];
  const app = list.find((c) => apps.includes(c));
  const host = app ? list.find((c) => chips.apps.for.includes(c)) : '';
  return list
    .filter((c) => !(app && host && c === app))
    .map((c) => (c === '기타' && r.channelEtc ? '기타(' + r.channelEtc + ')' : app && c === host ? `${c} › ${app}` : c));
}

/* 요청 하나를 바로 여는 주소 — 로그인 전이면 로그인 뒤에 열림 (12-02) */
export const requestUrl = (id, base) => `${String(base || '').replace(/\/$/, '')}/?open=${id}`;

/* Flow 공유용 요약 (12-02 사용자: "Flow 에 올릴 때 요청 URL 을 붙여서, 자세한 업무는 그 URL 에서 확인하게")
   link = 요청 바로가기 주소 → 제목 바로 아래 한 줄 */
export function shareText(r, rv = {}, link = '') {
  const s = stageOf(r, rv);
  const who = assigneeOf(r, rv);
  const tl = teamsOf(r);
  const co = coPeople(r);
  const cfg = formOf(r.team);
  const draft = draftOf(r, rv);
  // 대표 상품 = 예전 대표 상품 줄(12-07 ~ 12-09) 또는 기획안 '대표 상품' 칸 (12-09)
  const hero = r.products?.length ? heroText(r.products) : String(copyFields(formOf(r.team).copy, r.copy).hero || '').replace(/\s*\n\s*/g, ' ');
  return [
    `[${tl.length > 1 ? tl.join('+') + ' 협업' : r.team || '디자인'} 요청] ${r.no} ${r.title}`,
    link ? `▶ 자세한 업무 · 진행 상황 · ${josa(roundWord(r), '은')} 여기서 확인해 주세요: ${link}` : null,
    tl.length ? `· 요청 팀: ${tl.join(' + ')}${who ? ` (담당 ${who}${co.length ? ' · 함께 ' + co.join(', ') : ''})` : ''}` : null,
    `· 요청: ${r.name} / ${r.dept} (${r.requestDate})`,
    `· 유형: ${typeText(r)}${r.channels?.length ? ' / ' + chList(r).join(', ') : ''}`,
    hero ? `· 대표 상품: ${hero}` : null,
    r.url ? `· ${PAGE_URL.short}: ${r.url.replace(/\s*\n\s*/g, ' ')}` : null, // 수정할 페이지 URL (12-10)
    r.place ? `· ${formOf(r.team).place?.label || '설치 장소'}: ${r.place}` : null,
    r.items?.length ? `· ${formOf(r.team).items.label}: ${r.items.map(itemLine).join(', ')}` : null,
    r.goal && `· ${aimLabel(r.team, 'goal')}: ${r.goal}`,
    `· ${draft || cfg.draft.ask !== false ? `${cfg.draft.short}: ${fmt(draft)} / ` : ''}${cfg.live.short}: ${liveTbd(r, rv) ? LIVE_BY_STAFF : fmt(liveOf(r, rv))}`,
    `· 상태: ${statusLabel(s)}${who ? ' / 담당 ' + who : ''}`,
    rv.meeting ? `· 미팅: ${fmtMeet(rv.meeting)}` : null,
    rv.note ? `· 담당 메모: ${rv.note}` : null,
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
