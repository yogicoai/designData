/* 리포트 (2026-12-02) — 담당 팀 · 마스터 · 임원만
   사용자: "A 프로젝트 요청 며칠 · 디자인 완료 며칠 · 수정 요청 며칠 — 누가 실제 라이브 기준 며칠 전에 전달했는지 정확한 데이터가 남아야
            디자인 쪽이 병목이라는 얘기가 안 나온다" · "기획안이 Claude · PPT · 피그마 · 문서로 정리돼 들어왔는지도 관리자 단에서"
   요청 하나마다 진행 기록(events) · 글(posts)에서 날짜를 뽑아 '라이브까지 남은 영업일'로 적고,
   기다린 시간을 누구 차례였는지(담당 팀이 낼 차례 / 요청자가 볼 차례)로 나눈다.
   - 진행 기록은 화면에서 지운(숨긴) 상태 변경도 셈 — 실제로 있었던 일이라서. 지운 글(수정 요청 등)은 뺌 */
import { statusOf, stageOf, liveOf, isDropped } from '../shared/model.js';
import { bizBetween, kstToday } from '../shared/dates.js';
import { teamsOf, LEGACY } from '../shared/constants.js';
import { needsConfirm } from '../shared/revs.js';
import { editSummary } from '../shared/history.js';

/* 볼 수 있는 사람: 담당 팀(디자인 · VMD · 개발) · 마스터 · 임원 부서 */
export const canReport = (session) => !!session?.isAdmin || session?.user?.dept === '임원';

const kst = (iso) => (iso ?new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)) : '');
const biz = (a, b) => { const n = bizBetween(a, b); return n == null ? null : Math.max(0, n); };
export const INFO_CATS = ['sku', 'copy', 'material', 'direction', 'logic']; // 요청자 쪽 자료 전달

/* 기획 자료 — 요청서의 자료 링크 · 참고 글에서 */
const BRIEF = [
  ['피그마', /figma\.com/i],
  ['Claude', /claude\.ai/i],
  ['PPT', /\.(pptx?|key)(\b|$)|docs\.google\.com\/presentation|canva\.com/i],
  ['문서', /\.(txt|md|docx?|pdf|hwpx?|xlsx?)(\b|$)|docs\.google\.com\/(document|spreadsheets)|notion\.(so|site)/i],
  ['드롭박스', /dropbox\.com/i],
];
export function briefOf(r) {
  const att = r.refFiles || []; // 올린 문서 파일(PPT · 워드 · PDF …)도 이름으로 셈 (12-02)
  const txt = [r.files, r.ref, r.plan, r.planHtml, ...att.map((f) => f.name)].filter(Boolean).join('\n');
  const kinds = BRIEF.filter(([, re]) => re.test(txt)).map(([k]) => k);
  const plan = String(r.plan || '').replace(/\s+/g, '').length;
  const refs = (r.refImages || []).length;
  // 정리됨 = 기획 문서 링크(피그마 · Claude · PPT · 문서) / 글 · 이미지 = 요청서에 직접 쓴 기획(100자+)이나 첨부 이미지 / 부족
  const grade = kinds.some((k) => k !== '드롭박스') ? 'doc' : plan >= 100 || refs > 0 || att.length || kinds.length ? 'text' : 'none';
  return { kinds, plan, refs, files: att.length, marks: (r.marks || []).length, grade };
}

const statusTo = (e, to) => e.type === 'review' && (e.data?.changes || []).some((c) => c.k === 'status' && c.to === to);
/* 요청서 수정 중 일정 칸(시안 공유일 · 라이브 · 촉박 사유 · 미팅 희망) · 요청자 이름만 바꾼 건 기획 내용이 바뀐 게 아님 — '최종 기획'은 그 밖의 칸을 마지막으로 고친 때 */
const NOT_PLAN = new Set(['draft', 'live', 'urgent', 'meet', 'name']);

/* 요청 하나 */
export function reportItem(r, rv, evs, posts, today = kstToday()) {
  const s = statusOf(r, rv);
  const live = liveOf(r, rv);
  const reqDay = r.requestDate || kst(r.createdAt);
  const left = (iso) => bizBetween(kst(iso), live); // 라이브까지 남은 영업일 (-1 = 라이브 지난 뒤)
  const create = evs.find((e) => e.type === 'create');
  const lead = create?.data?.lead ?? bizBetween(reqDay, r.live);

  const ackEv = evs.find((e) => e.type === 'ack' || (e.type === 'review' && e.staff)); // 담당 팀이 처음 손댄 때
  const startEv = evs.find((e) => statusTo(e, 'progress'));
  // 요청자에게 간 완성본 · 수정본 = 12-09 부터 [보내기] · [수정 완료](send) / 예전엔 올라온 순간(results — 올리기만 한 upload 는 뺌)
  const results = evs.filter((e) => e.type === 'send' || (e.type === 'results' && !e.data?.upload && (e.data?.added || 0) > 0));
  const rounds = [];
  for (const e of results) { const n = (e.type === 'send' ? e.data?.n : e.data?.round) || 1; if (!rounds.some((x) => x.round === n)) rounds.push({ round: n, at: e.at }); }
  const reports = posts.filter((p) => p.cat === 'done' && p.staff && !p.send).map((p) => ({ at: p.at, by: p.byName })); // 예전 완료 보고 (보낸 글은 rounds 에)
  const firstAt = [rounds[0]?.at, reports[0]?.at].filter(Boolean).sort()[0] || null;
  const revs = posts.filter((p) => p.rev).map((p) => ({ at: p.at, n: p.n || 0, by: p.byName, staff: !!p.staff, left: p.left ?? null, rs: p.rs || 'open', again: !!p.follows, marks: (p.marks || []).length }));
  const infos = posts.filter((p) => INFO_CATS.includes(p.cat) && !p.staff).map((p) => ({ at: p.at, cat: p.cat, by: p.byName, left: p.left ?? null }));
  const lives = evs.filter((e) => ['edit', 'review'].includes(e.type)).flatMap((e) => (e.data?.changes || []).filter((c) => c.k === 'live' && c.from && c.to).map((c) => ({ at: e.at, from: c.from, to: c.to, by: e.byName, staff: !!e.staff })));
  const doneEvs = evs.filter((e) => statusTo(e, 'done'));
  const doneAt = s === 'done' ? doneEvs[doneEvs.length - 1]?.at || rv?.updatedAt || null : null;
  const confirms = evs.filter((e) => e.type === 'confirm').map((e) => ({ at: e.at, round: e.data?.round || 0, by: e.byName, proxy: !!e.data?.proxy }));
  const endAt = r.confirmedAt || doneAt || (isDropped(s) ? r.withdrawnAt || rv?.updatedAt || null : null);

  /* 요청서 수정 (12-10) — 고친 날 · 누가 · 어느 칸(쿠폰 번호 추가 · 메인 타이틀 수정) · 라이브까지 남은 영업일 · 작업 시작 / 첫 시안 뒤였는지.
     최종 기획 = 요청자 본인이 기획 내용을 마지막으로 고친 때(고친 적이 없으면 접수한 때) — 담당 팀이 대신 고친 건 기록에만 남고 셈에서 빠짐 */
  const editEvs = evs.filter((e) => e.type === 'edit' && (e.data?.changes || []).length);
  const edits = editEvs.map((e) => {
    const ch = e.data.changes;
    return {
      at: e.at, by: e.byName, own: r.ownerId ? e.by === r.ownerId : !e.staff, left: left(e.at),
      what: editSummary(ch), parts: ch.map((c) => c.label).filter(Boolean), plan: ch.some((c) => !NOT_PLAN.has(c.k)),
      fields: ch.filter((c) => c.label).map((c) => ({ k: c.k, label: c.label, act: c.act || 'edit' })), // 칸마다 — 리포트 '요청서에서 고친 칸'
      afterStart: !!startEv && e.at > startEv.at, afterFirst: !!firstAt && e.at > firstAt,
    };
  });
  const planEdits = edits.filter((x) => x.plan && x.own);
  const planAt = planEdits.length ? planEdits[planEdits.length - 1].at : r.createdAt;
  // 최종 기획 뒤 첫 시안 — 최종 기획 다음에 요청자에게 간 첫 차수(예전 완료 보고 포함). 시안을 받은 뒤에 기획을 또 고쳤으면 그다음 차수
  const deliveries = [...rounds.map((x) => ({ at: x.at, round: x.round })), ...reports.map((p) => ({ at: p.at, round: 0 }))].sort((a, b) => a.at.localeCompare(b.at));
  const planSent = deliveries.find((d) => d.at > planAt) || null;

  /* 누구 차례였나 — 접수 · 수정 요청 뒤 = 담당 팀 차례 / 완성본 · 완료 보고 · 반영 완료 뒤 = 요청자 차례 (확인 · 다음 요청) */
  const flips = [
    ...results.map((e) => ({ at: e.at, to: 'req' })),
    ...reports.map((p) => ({ at: p.at, to: 'req' })),
    ...evs.filter((e) => e.type === 'rev_state' && e.data?.to === 'done').map((e) => ({ at: e.at, to: 'req' })),
    ...revs.filter((p) => !p.staff).map((p) => ({ at: p.at, to: 'staff' })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const turns = { staff: 0, req: 0 };
  let turn = 'staff';
  let since = r.createdAt;
  for (const f of flips) {
    if (endAt && f.at > endAt) break;
    if (f.to === turn) continue;
    turns[turn] += biz(kst(since), kst(f.at)) || 0;
    turn = f.to;
    since = f.at;
  }
  turns[turn] += biz(kst(since), endAt ? kst(endAt) : today) || 0;

  const need = needsConfirm(r, s, rv);
  const lastDelivery = [rounds[rounds.length - 1]?.at, reports[reports.length - 1]?.at, ...evs.filter((e) => e.type === 'rev_state' && e.data?.to === 'done').map((e) => e.at), doneAt].filter(Boolean).sort().pop() || null;

  return {
    id: r._id, no: r.no, title: r.title, kind: r.kind === 'quick' ? 'quick' : 'project', type: r.type, team: r.team, teams: teamsOf(r),
    dept: r.dept, name: r.name, s, st: stageOf(r, rv), requestDate: reqDay, createdAt: r.createdAt, live0: r.live, live, lead,
    span: live ? biz(reqDay, live) : null, // 요청일 → 지금 라이브 (영업일)
    brief: briefOf(r),
    ack: ackEv ? { at: ackEv.at, by: ackEv.byName, left: left(ackEv.at), days: biz(reqDay, kst(ackEv.at)) } : null,
    start: startEv ? { at: startEv.at, by: startEv.byName, left: left(startEv.at), days: biz(reqDay, kst(startEv.at)) } : null,
    first: firstAt ? { at: firstAt, left: left(firstAt), days: biz(reqDay, kst(firstAt)) } : null,
    rounds: rounds.map((x) => ({ ...x, left: left(x.at) })),
    reports: reports.map((x) => ({ ...x, left: left(x.at) })),
    revs, infos, lives,
    edits,
    // 최종 기획 = 요청자가 기획 내용(일정 말고)을 마지막으로 고친 때 — 고친 적이 없으면 접수한 때
    // sent = 최종 기획 뒤 첫 시안 · days = 최종 기획 → 그 시안 (영업일)
    plan: {
      at: planAt, edited: planEdits.length > 0, left: left(planAt), days: biz(reqDay, kst(planAt)),
      sent: planSent ? { at: planSent.at, round: planSent.round, left: left(planSent.at), days: biz(kst(planAt), kst(planSent.at)) } : null,
    },
    done: doneAt ? { at: doneAt, left: left(doneAt), days: biz(reqDay, kst(doneAt)) } : null,
    confirms,
    confirmedAt: r.confirmedAt || null,
    turns: { ...turns, now: endAt ? null : turn },
    wait: need ? { what: need.label, since: lastDelivery, days: lastDelivery ? biz(kst(lastDelivery), today) : null } : null,
  };
}

/* 전체 — 요청 · 처리 · 진행 기록 · 글을 한 번에 읽어 요청마다 */
export async function buildReport(db) {
  const today = kstToday();
  const [reqs, reviews, evs, posts] = await Promise.all([
    db.collection('requests').find({}).toArray(),
    db.collection('reviews').find({}).toArray(),
    db.collection('events').find({ type: { $in: ['create', 'edit', 'ack', 'review', 'results', 'send', 'rev_state', 'confirm'] } }, { projection: { rid: 1, type: 1, at: 1, by: 1, byName: 1, staff: 1, data: 1 } }).sort({ at: 1 }).toArray(),
    db.collection('posts').find({ depth: 0, deleted: { $ne: true } }, { projection: { rid: 1, cat: 1, rev: 1, n: 1, byName: 1, staff: 1, at: 1, left: 1, rs: 1, follows: 1, marks: 1, send: 1 } }).sort({ at: 1 }).toArray(),
  ]);
  const rvMap = new Map(reviews.map((x) => [x._id, { ...x, status: LEGACY[x.status] || x.status }]));
  const group = (list) => { const m = new Map(); for (const x of list) { if (!m.has(x.rid)) m.set(x.rid, []); m.get(x.rid).push(x); } return m; };
  const evMap = group(evs);
  const poMap = group(posts);
  return reqs.map((r) => reportItem(r, rvMap.get(r._id) || {}, evMap.get(r._id) || [], poMap.get(r._id) || [], today));
}
