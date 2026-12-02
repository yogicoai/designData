import { getDb, nowIso } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';

/* 수정 위치 핀 하나를 반영 ✓ / 해제 { i, done } — 담당 팀 */
export const PATCH = handle(async (req, { params }) => {
  const { id, pid } = await params;
  const session = await getSession();
  if (!session.isAdmin) return fail('forbidden', '반영 표시는 담당 팀이 해요.', 403);
  const db = await getDb();
  const p = await db.collection('posts').findOne({ _id: pid, rid: id, deleted: { $ne: true } });
  const b = await req.json().catch(() => ({}));
  const i = parseInt(b.i);
  if (!p?.marks || !(i >= 0 && i < p.marks.length)) return fail('not_found', '그 표시를 찾을 수 없어요.', 404);
  const now = nowIso();
  await db.collection('posts').updateOne({ _id: pid }, { $set: { [`marks.${i}.done`]: !!b.done, [`marks.${i}.doneBy`]: b.done ? session.label : '', [`marks.${i}.doneAt`]: b.done ? now : '' } });
  await db.collection('requests').updateOne({ _id: id }, { $set: { updatedAt: now } });
  return json(session, { ok: true });
});
