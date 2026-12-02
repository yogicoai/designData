import { after } from 'next/server';
import { getDb, nowIso } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { cleanReview, isInvalid, writeRequestDoc } from '@/lib/server/requests';
import { logEvent, diffReview } from '@/lib/server/events';
import { notifyOwner } from '@/lib/server/push';
import { requesterCompletes } from '@/lib/shared/revs';
import { LEGACY } from '@/lib/shared/constants';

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

/* 담당 팀 처리 정보 저장 (상태·담당·확정 일정·미팅·메모) — 바뀐 항목은 진행 이력에, 상태가 바뀌면 요청자에게 알림 */
export const PUT = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  if (!session.isAdmin) return fail('forbidden', '담당 팀(디자인·VMD·개발) 계정만 저장할 수 있어요.', 403);
  let d;
  try { d = cleanReview(await req.json().catch(() => ({}))); } catch (e) { if (isInvalid(e)) return fail('invalid', e.message); throw e; }
  const db = await getDb();
  const r = await db.collection('requests').findOne({ _id: id });
  if (!r) return fail('not_found', '요청서를 찾을 수 없어요.', 404);
  const before = await db.collection('reviews').findOne({ _id: id });
  // 간단 요청 · 오류 신고는 요청자가 '확인 완료'를 눌러야 완료 (담당 팀은 완성본 · 완료 보고까지)
  if (d.status === 'done' && (LEGACY[before?.status] || before?.status) !== 'done' && requesterCompletes(r) && !r.confirmedAt) {
    return fail('forbidden', '간단 요청 · 오류 신고는 요청자가 [확인 완료]를 눌러야 완료돼요. 완성본을 올리거나 ‘고친 곳 알리기’로 완료 보고를 보내면 요청자에게 확인 요청이 가요.', 403);
  }
  const changes = diffReview(before, d, r);
  const doc = { ...d, updatedAt: nowIso() };
  await db.collection('reviews').replaceOne({ _id: id }, doc, { upsert: true });
  const ev = changes.length ? await logReview(db, id, session, changes) : null;
  // 진행 상황 한 줄을 새로 적었으면 요청자에게도 알림 (상태 변경이 같이 없을 때)
  if (ev && !changes.some((c) => c.k === 'status') && changes.some((c) => c.k === 'now') && d.now) {
    const send = await notifyOwner(db, r, 'progress', session.uid, { eventId: String(ev._id), text: d.now, pct: d.pct, from: session.label });
    if (send) after(send);
  }
  if (ev && changes.some((c) => c.k === 'status')) {
    const note = ['cancel', 'hold'].includes(d.status) ? d.note : '';
    const send = await notifyOwner(db, r, 'status', session.uid, { eventId: String(ev._id), status: d.status, who: d.designer || r.assignee || '', note });
    if (send) after(send);
  }
  after(() => writeRequestDoc(db, id));
  return json(session, { review: doc });
});
