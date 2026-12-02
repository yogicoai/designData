import { ObjectId } from 'mongodb';
import { getDb, nowIso } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { canHideEvent } from '@/lib/shared/history';

/* 진행 기록 한 줄 지우기 (12-02, 사용자: "본인이 올린 건 본인이 지울 수 있게") — 남긴 사람만, 손으로 남긴 처리 기록만(lib/shared/history.js).
   기록 줄만 지워지고 지금 상태 · 진행률 값은 그대로. 그 줄로 간 알림도 알림함에서 빠짐. DB 에는 hidden 표시로 남음 */
export const DELETE = handle(async (req, { params }) => {
  const { id, eid } = await params;
  const session = await getSession();
  if (!/^[a-f0-9]{24}$/.test(eid)) return fail('not_found', '기록을 찾을 수 없어요.', 404);
  const db = await getDb();
  const e = await db.collection('events').findOne({ _id: new ObjectId(eid), rid: id, hidden: { $ne: true } });
  if (!e) return fail('not_found', '기록을 찾을 수 없어요. 이미 지워졌을 수 있어요.', 404);
  if (e.by !== session.uid) return fail('forbidden', '내가 남긴 기록만 지울 수 있어요.', 403);
  if (!canHideEvent(e, session.uid)) {
    const msg = e.type === 'post' || e.type === 'comment' ? '글 기록은 그 글을 지우면 같이 지워져요.' : '접수 · 요청서 수정 · 철회 · 완성본 · 최종 확인처럼 요청서 자체의 기록은 지울 수 없어요.';
    return fail('forbidden', msg, 403);
  }
  const now = nowIso();
  await db.collection('events').updateOne({ _id: e._id }, { $set: { hidden: true, hiddenAt: now } });
  await db.collection('notices').deleteMany({ rid: id, eventId: eid });
  await db.collection('requests').updateOne({ _id: id }, { $set: { updatedAt: now } });
  return json(session, { ok: true });
});
