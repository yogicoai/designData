/* 진행 이력 (2026-12-01)
   누가 · 언제 · 무엇을 했는지가 자동으로 쌓인다 — 접수(준 기간), 요청자 수정(특히 날짜), 상태·담당·확정 일정, 결과물, 수정 요청.
   언제 무엇이 오갔는지를 날짜로 남기는 기록이라, 화면에서 고치는 길은 없다.
   12-02: 손으로 남긴 처리 기록(담당 팀 처리 · 수정 단계)은 남긴 사람이 지울 수 있음 — lib/shared/history.js. 지운 줄은 hidden 표시로 DB 에 남음.
   (요청 자체를 담당 팀이 삭제할 때는 같이 지워짐) */
import { formOf, heroText, aimLabel, copyFields, copyAll, itemName, storesText, itemChanges, typeText, PAGE_URL } from '../shared/forms.js';
import { bizDays } from '../shared/dates.js';
import { chList } from '../shared/model.js';
import { fileIdsIn, LEGACY, teamsLabel } from '../shared/constants.js';

export async function logEvent(db, rid, type, session, data) {
  const doc = {
    rid, type, at: new Date().toISOString(),
    by: session?.uid || '', byName: session?.label || '', staff: session?.staff || '',
    ...(data && Object.keys(data).length ? { data } : {}),
  };
  await db.collection('events').insertOne(doc);
  return doc;
}

export async function listEvents(db, rid) {
  const list = await db.collection('events').find({ rid, hidden: { $ne: true } }).sort({ at: 1 }).limit(500).toArray();
  return list.map(({ _id, rid: _r, ...e }) => ({ id: String(_id), ...e }));
}

const itemsText = (r) => (r.items || []).map((x) => `${itemName(x)}|${x.size}|${x.qty}|${x.note}|${storesText(x)}`).join('\n');
const planKey = (r) => `${(r.plan || '').trim()}\n${fileIdsIn(r.planHtml).join(',')}`;
const clip = (s, n = 200) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

/* 요청서 수정 전후 비교 → 바뀐 항목 목록. 긴 글은 '바뀜'만, 날짜·짧은 값은 이전 → 이후
   12-09: 칸마다 act = add(비었던 칸에 적음) · del(지움) · edit(바꿈) — 진행 기록 '쿠폰 번호 추가' · 담당자 알림 '…님이 쿠폰 번호를 추가했어요'
   기획안 칸(copy)은 한 글에 모여 있어서 칸으로 나눠 칸마다 한 줄(k 'copy.<칸>'). 칸으로 못 나누는 예전 글은 '문구 · 카피' 한 칸 */
const norm = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const actOf = (from, to) => (!norm(from) ? 'add' : !norm(to) ? 'del' : 'edit');
function copyDiff(a, b, out) {
  if (norm(a.copy) === norm(b.copy)) return; // 띄어쓰기 · 줄바꿈만 다름
  const ca = formOf(a.team || b.team).copy;
  const cb = formOf(b.team || a.team).copy;
  const cp = cb || ca;
  if (!cp) { out.push({ k: 'copy', label: '필수 문구', act: actOf(a.copy, b.copy) }); return; }
  const fa = copyFields(ca || cp, a.copy);
  const fb = copyFields(cb || cp, b.copy);
  const before = out.length;
  for (const x of copyAll(cp)) {
    if (norm(fa[x.k]) !== norm(fb[x.k])) out.push({ k: `copy.${x.k}`, label: x.label, act: actOf(fa[x.k], fb[x.k]) });
  }
  if (out.length === before) out.push({ k: 'copy', label: cp.label || '기획안 내용', act: 'edit' });
}
export function diffRequest(a, b) {
  const cfg = formOf(b.team || a.team);
  const out = [];
  const add = (k, label, from, to, { values = true, extra } = {}) => {
    if (String(from ?? '') === String(to ?? '')) return;
    out.push({ k, label, act: actOf(from, to), ...(values ? { from: from ?? '', to: to ?? '' } : {}), ...(extra || {}) });
  };
  add('team', '요청할 팀', teamsLabel(a) || a.team, teamsLabel(b) || b.team);
  add('name', '요청자', `${a.name} (${a.dept})`, `${b.name} (${b.dept})`);
  add('title', '프로젝트명', a.title, b.title);
  add('type', '요청 유형', typeText(a), typeText(b));
  add('place', cfg.place?.label || '설치 장소', a.place, b.place, { values: false });
  add('channels', cfg.chips?.label || '노출 채널', chList(a).join(', '), chList(b).join(', '));
  add('refReqs', '참고 프로젝트', (a.refReqs || []).join(','), (b.refReqs || []).join(','), { values: false, extra: { n: (b.refReqs || []).length } }); // 12-11
  add('url', PAGE_URL.label, a.url, b.url, { values: false }); // 수정할 페이지 URL (12-10)
  add('goal', aimLabel(b.team || a.team, 'goal'), a.goal, b.goal, { values: false });
  add('target', aimLabel(b.team || a.team, 'target'), a.target, b.target, { values: false });
  // 대표 상품 (12-07) — 디자인 방향이 바뀐 것이라 진행 기록에 이전 → 이후 그대로 (품번 · 링크만 바뀌면 history.js 가 '품번 · 링크 수정')
  const hk = (r) => JSON.stringify((r.products || []).map((p) => [p.name, p.color, p.code]));
  if (hk(a) !== hk(b)) out.push({ k: 'products', label: '대표 상품', from: heroText(a.products), to: heroText(b.products) }); // 예전 대표 상품 줄(12-07 ~ 12-09) — 지금 화면은 안 바꿈
  add('plan', cfg.plan.label, planKey(a), planKey(b), { values: false });
  copyDiff(a, b, out);
  const lines = itemChanges(a.items, b.items); // VMD — 어느 매장 수량이 몇 장에서 몇 장으로 (12-28)
  add('items', cfg.items.label, itemsText(a), itemsText(b), { values: false, extra: lines.length ? { lines } : {} });
  const refOnly = (r) => (r.refImages || []).filter((x) => !r.heroImages?.includes(x));
  add('refImages', cfg.refs.short, refOnly(a).join(','), refOnly(b).join(','), { values: false, extra: { n: [refOnly(a).length, refOnly(b).length] } });
  add('heroImages', '대표 상품 이미지', (a.heroImages || []).join(','), (b.heroImages || []).join(','), { values: false, extra: { n: [(a.heroImages || []).length, (b.heroImages || []).length] } }); // 12-29
  const fk = (r) => (r.refFiles || []).map((x) => x.id).join(',');
  add('refFiles', cfg.source ? `${cfg.source.label} 파일` : '첨부 파일', fk(a), fk(b), { values: false, extra: { n: [(a.refFiles || []).length, (b.refFiles || []).length] } });
  add('draft', cfg.draft.label, a.draft, b.draft);
  // 바꾼 그 시점에 남은 영업일 · fromBy / toBy = 간단 요청 '작업자 지정'(12-10 — 날짜 없이 담당자에게 맡김)
  add('live', cfg.live.label, a.live, b.live, { extra: { left: bizDays(b.live), ...(!a.live && a.liveBy ? { fromBy: 1 } : {}), ...(!b.live && b.liveBy ? { toBy: 1 } : {}) } });
  add('urgent', '촉박 사유', a.urgent, b.urgent, { values: false });
  add('meet', '미팅 희망', a.meet ? '희망' : '없음', b.meet ? '희망' : '없음');
  add('files', cfg.source ? `${cfg.source.label} 링크` : '자료 링크', a.files, b.files, { values: false });
  add('ref', cfg.refs.desc, a.ref, b.ref, { values: false });
  const mk = (r) => JSON.stringify((r.marks || []).map(({ src, x, y, t, w, h, x2, y2, note }) => [src, x, y, t, w, h, x2, y2, note]));
  add('marks', '위치 표시', mk(a), mk(b), { values: false, extra: { n: [(a.marks || []).length, (b.marks || []).length] } });
  // 간단 요청(AI 정리) 칸
  add('where', '어디', a.where, b.where);
  add('now', '지금', a.now, b.now, { values: false });
  add('change', '바꿀 것', a.change, b.change, { values: false });
  return out;
}

/* 담당 팀 처리 정보 전후 비교 (상태 · 담당자 · 확정 일정 · 미팅 · 메모) */
export function diffReview(before, after, r) {
  const cfg = formOf(r.team);
  const b = before || {};
  const out = [];
  const add = (k, label, from, to, extra) => {
    if (String(from ?? '') === String(to ?? '')) return;
    out.push({ k, label, from: from ?? '', to: to ?? '', ...(extra || {}) });
  };
  add('status', '상태', LEGACY[b.status] || b.status || 'review', after.status);
  add('designer', '담당자', b.designer || r.assignee || '', after.designer);
  add('start', '작업 시작일', b.start, after.start);
  add('draft', `${cfg.draft.short} 확정`, b.draft, after.draft);
  add('live', `${cfg.live.short} 확정`, b.live, after.live, { left: bizDays(after.live) });
  add('meeting', '미팅', b.meeting, after.meeting);
  add('note', '메모', clip(b.note), clip(after.note));
  add('now', '진행 상황', b.now, after.now);
  add('pct', '진행률', b.pct == null ? '' : b.pct + '%', after.pct == null ? '' : after.pct + '%');
  return out;
}

export { clip };
