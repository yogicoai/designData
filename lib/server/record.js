/* 진행 기록 모으기 (2026-12-04 피드백: "요청서를 내려받으면 누가 어느 날 요청했고, 언제 1차 시안 · 수정 · 확인 완료였는지도 나오게")
   엑셀 · 워드 내려받기와 요청 폴더에 저절로 저장되는 요청서가 같이 씀.
   화면의 '진행 기록'과 같은 줄(지운 줄은 뺌) + 수정 요청 · 완료 보고 글. 진행률만 바꾼 줄은 뺌 */
import { liveOf } from '../shared/model.js';
import { bizBetween } from '../shared/dates.js';
import { catLabel } from '../shared/posts.js';
import { describeEvent, isBig, progressOnly } from '../shared/history.js';
import { reportItem } from './report.js';

const kst = (iso) => {
  const d = new Date(iso);
  if (isNaN(d)) return { day: '', time: '' };
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};
export const kstDay = (iso) => kst(iso).day;

function rowsOf(r, rv, evs, posts, people) {
  const live = liveOf(r, rv);
  const dept = (x) => (x.staff ? (x.staff === '전체' ? '관리자' : `${x.staff}팀`) : people.get(x.by)?.dept || (x.byName === r.name ? r.dept : ''));
  const rows = [];
  if (!evs.some((e) => e.type === 'create')) rows.push({ at: r.createdAt, what: '요청 접수', who: r.name || '', dept: r.dept || '', text: '' });
  for (const e of evs) {
    if (e.type === 'post' || !isBig(e) || progressOnly(e)) continue; // 글은 아래에서 전체 내용으로
    const v = describeEvent(e, r);
    if (v) rows.push({ at: e.at, what: v.title, who: e.byName || (e.type === 'results' ? '담당 팀' : ''), dept: dept(e), text: v.lines.filter(Boolean).join('\n') });
  }
  for (const p of posts) {
    if (p.send || (!p.rev && p.cat !== 'done')) continue; // 보낸 완성본 · 수정본은 위 진행 기록 줄(send)에
    const more = [(p.marks || []).length && `위치 표시 ${p.marks.length}곳`, (p.images || []).length && `캡처 ${p.images.length}장`, (p.files || []).length && `파일 ${p.files.length}개`].filter(Boolean).join(' · ');
    rows.push({ at: p.at, what: p.rev ? `${catLabel(p.cat)}${p.n ? ` ${p.n}번째` : ''}` : '완료 보고', who: p.byName || '', dept: dept(p), text: [p.text, more && `(${more})`].filter(Boolean).join('\n') });
  }
  rows.sort((x, y) => String(x.at).localeCompare(String(y.at)));
  return rows.map((x) => { const t = kst(x.at); return { ...x, ...t, left: bizBetween(t.day, live) }; });
}

/* 짧게 볼 날짜들 — 요청 · 담당 확인 · 작업 시작 · 1차 완성본 · 수정 요청 · 마지막 완성본 · 요청자 확인 · 완료 */
function summaryOf(r, rv, item) {
  const last = item.rounds[item.rounds.length - 1];
  const firstRound = item.rounds[0];
  const firstReport = item.reports[0];
  const first = firstRound && (!firstReport || firstRound.at <= firstReport.at) ? kstDay(firstRound.at) : firstReport ? `${kstDay(firstReport.at)} (완료 보고)` : '';
  return {
    request: r.requestDate || kstDay(r.createdAt),
    ack: item.ack ? kstDay(item.ack.at) : '',
    start: rv.start || (item.start ? kstDay(item.start.at) : ''),
    first,
    revs: item.revs.length,
    last: last ? `${last.round}차 ${kstDay(last.at)}` : '',
    confirm: r.confirmedAt ? kstDay(r.confirmedAt) : '',
    done: item.done ? kstDay(item.done.at) : '',
  };
}

/* list = [{ r, rv }] → Map(요청 id → { rows, sum }) */
export async function loadRecords(db, list) {
  const ids = list.map(({ r }) => r._id);
  const [evs, posts, users] = await Promise.all([
    db.collection('events').find({ rid: { $in: ids }, hidden: { $ne: true } }).sort({ at: 1 }).toArray(),
    db.collection('posts').find({ rid: { $in: ids }, depth: 0, deleted: { $ne: true } }).sort({ at: 1 }).toArray(),
    db.collection('users').find({}, { projection: { dept: 1 } }).toArray(),
  ]);
  const people = new Map(users.map((u) => [u._id, u]));
  const group = (xs) => { const m = new Map(); for (const x of xs) { if (!m.has(x.rid)) m.set(x.rid, []); m.get(x.rid).push(x); } return m; };
  const ev = group(evs), po = group(posts);
  return new Map(list.map(({ r, rv }) => {
    const e = ev.get(r._id) || [], p = po.get(r._id) || [];
    return [r._id, { rows: rowsOf(r, rv || {}, e, p, people), sum: summaryOf(r, rv || {}, reportItem(r, rv || {}, e, p)) }];
  }));
}
