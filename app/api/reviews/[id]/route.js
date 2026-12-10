import { after } from 'next/server';
import { getDb, nowIso } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { cleanReview, isInvalid, writeRequestDoc } from '@/lib/server/requests';
import { logEvent, diffReview } from '@/lib/server/events';
import { notifyOwner } from '@/lib/server/push';
import { requesterCompletes } from '@/lib/shared/revs';
import { stageOf, statusLabel, isAcked, turnAuto, roundWord } from '@/lib/shared/model';
import { LEGACY, STAGE_PICK } from '@/lib/shared/constants';

/* 진행률 · 지금 하는 일만 바꾼 기록은, 같은 사람이 10분 안에 또 바꾸면 앞 줄에 합침 (12-02: '없음 → 50%', '50% → 80%' 두 줄 대신 '없음 → 80%' 한 줄).
   합쳤더니 바뀐 게 없으면(50% → 80% → 50%) 그 줄을 지움 */
const PROGRESS = ['pct', 'now'];
const progressOnly = (list) => list.length > 0 && list.every((c) => PROGRESS.includes(c.k));
async function logReview(db, id, session, changes) {
  if (progressOnly(changes)) {
    const prev = await db.collection('events').find({ rid: id, hidden: { $ne: true } }).sort({ at: -1 }).limit(1).next();
    const fresh = prev && prev.type === 'review' && prev.by === session.uid && !prev.data?.auto && progressOnly(prev.data?.changes || [])
      && Date.now() - new Date(prev.at).getTime() < 10 * 60 * 1000;
    if (fresh) {
      const merged = prev.data.changes.map((c) => ({ ...c }));
      for (const c of changes) { const o = merged.find((x) => x.k === c.k); if (o) o.to = c.to; else merged.push(c); }
      const keep = merged.filter((c) => String(c.from ?? '') !== String(c.to ?? ''));
      const now = nowIso();
      if (keep.length) {
        await db.collection('events').updateOne({ _id: prev._id }, { $set: { 'data.changes': keep, at: now } });
        return { ...prev, at: now, data: { ...prev.data, changes: keep } };
      }
      await db.collection('events').updateOne({ _id: prev._id }, { $set: { hidden: true, hiddenAt: now } });
      await db.collection('notices').deleteMany({ rid: id, eventId: String(prev._id) });
      return null;
    }
  }
  return logEvent(db, id, 'review', session, { changes });
}

/* 담당 팀 처리 정보 저장 (상태·담당·확정 일정·미팅·메모) — 바뀐 항목은 진행 이력에, 상태가 바뀌면 요청자에게 알림
   stage = 화면의 상태(요청 · 진행 · 검토 · 완료 · 보류 · 취소): 검토는 저장값(status)이 아니라 turn(손으로 바꾼 차례)으로 남긴다.
   12-09 '예정' 없앰 — 요청 → 진행 = 작업 시작(요청자에게 '작업 시작' 알림). 요청 상태에서 담당 · 일정 · 메모만 저장하면 상태는 그대로
   stage 없이 status 만 보내도 됨(일정만 저장할 때) */
export const PUT = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  if (!session.isAdmin) return fail('forbidden', '담당 팀(디자인 · VMD · 개발) 계정만 저장할 수 있어요.', 403);
  const body = (await req.json().catch(() => null)) || {};
  const stage = STAGE_PICK.includes(body.stage) ? body.stage : '';
  if (stage) body.status = stage === 'check' ? 'progress' : stage;
  let d;
  try { d = cleanReview(body); } catch (e) { if (isInvalid(e)) return fail('invalid', e.message); throw e; }
  const db = await getDb();
  const r = await db.collection('requests').findOne({ _id: id });
  if (!r) return fail('not_found', '요청서를 찾을 수 없어요.', 404);
  const before = await db.collection('reviews').findOne({ _id: id });
  // 간단 요청 · 오류 신고는 요청자가 [이대로 확정]을 눌러야 완료 (담당 팀은 시안 보내기까지)
  if (d.status === 'done' && (LEGACY[before?.status] || before?.status) !== 'done' && requesterCompletes(r) && !r.confirmedAt) {
    return fail('forbidden', `간단 요청 · 오류 신고는 요청자가 [이대로 확정]을 눌러야 완료돼요. ‘${roundWord(r)}’ 탭에서 보내면 요청자에게 확정 요청이 가요.`, 403);
  }
  const now = nowIso();
  const was = stageOf(r, before); // 저장 전 화면 상태
  const changes = diffReview(before, d, r);
  // 담당 팀이 처음 손댄 때 (기록용 — 12-09 '예정'을 없앤 뒤로 화면엔 안 씀). '요청'으로 되돌리면 지움
  let ackAt = isAcked(before) ? before.ackAt || before.updatedAt || now : '';
  let ackBy = ackAt ? before.ackBy || '' : '';
  if (stage === 'review') { ackAt = ''; ackBy = ''; } else if (!ackAt && (stage || d.status !== 'review' || changes.some((c) => c.k !== 'status'))) { ackAt = now; ackBy = session.label; }
  // 손으로 바꾼 차례 (저절로 정해지는 것과 다를 때만 남김)
  let turn = d.status === 'progress' ? before?.turn || null : null;
  if (stage === 'progress' || stage === 'check') turn = turnAuto(r) === stage ? null : { k: stage, at: now, by: session.label };
  const doc = { ...d, ackAt, ackBy, ...(turn ? { turn } : {}), updatedAt: now };
  await db.collection('reviews').replaceOne({ _id: id }, doc, { upsert: true });
  // 완료를 다시 열면 요청자 확인도 풀림 — 다시 끝나면 새로 확인받음
  if ((LEGACY[before?.status] || before?.status) === 'done' && d.status !== 'done' && r.confirmedAt) {
    await db.collection('requests').updateOne({ _id: id }, { $unset: { confirmedAt: '', confirmedRound: '' }, $set: { updatedAt: now } });
  }
  const st = stageOf(r, doc); // 저장 뒤 화면 상태
  const moved = st !== was;
  const sc = changes.find((c) => c.k === 'status');
  if (sc) { sc.fromSt = was; sc.toSt = st; } else if (moved) changes.push({ k: 'turn', label: '상태', from: statusLabel(was), to: statusLabel(st) });
  const ev = changes.length ? await logReview(db, id, session, changes) : null;
  let send = null;
  // '작업자 지정'(12-10) 간단 요청에 담당자가 완료 날짜를 정하거나 바꿈 — 요청자에게 그 날짜를 알림
  const dueSet = r.liveBy === 'staff' && !r.live && changes.some((c) => c.k === 'live' && c.to);
  // 요청 → 진행 = 작업 시작 — 요청자 알림도 '작업 시작'으로 (begin)
  if (ev && moved) send = await notifyOwner(db, r, 'status', session.uid, { eventId: String(ev._id), status: st, begin: was === 'review' && st === 'progress', live: dueSet ? d.live : '', who: d.designer || r.assignee || '', note: ['cancel', 'hold'].includes(d.status) ? d.note : '' });
  else if (ev && dueSet) send = await notifyOwner(db, r, 'due', session.uid, { eventId: String(ev._id), live: d.live, who: d.designer || r.assignee || '' });
  // 지금 하는 일을 새로 적었으면 요청자에게도 알림 (상태가 같이 바뀌지 않았을 때)
  else if (ev && changes.some((c) => c.k === 'now') && d.now) send = await notifyOwner(db, r, 'progress', session.uid, { eventId: String(ev._id), text: d.now, pct: d.pct, from: session.label });
  if (send) after(send);
  after(() => writeRequestDoc(db, id));
  return json(session, { review: doc });
});
