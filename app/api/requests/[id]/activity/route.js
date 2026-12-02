import { getDb } from '@/lib/server/db';
import { getSession, json, handle } from '@/lib/server/auth';
import { listEvents } from '@/lib/server/events';
import { listPosts, postSummary } from '@/lib/server/posts';
import { receiptsFor } from '@/lib/server/notices';

/* 요청 상세의 '전달 사항'(게시글·댓글) + '진행 이력' — 로그인한 사람은 누구나 볼 수 있음.
   이력 한 줄·글마다 recv = 알림 받은 사람과 확인 시각 [{ name, readAt }] · summary = 수정·보완 요청 사람별 횟수 · 마지막 자료 전달 */
export const GET = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  const db = await getDb();
  const receipts = await receiptsFor(db, id);
  const [events, posts, summary] = await Promise.all([listEvents(db, id), listPosts(db, id, session.uid, receipts), postSummary(db, id)]);
  return json(session, { events: events.map((e) => ({ ...e, recv: receipts[e.id] || [] })), posts, summary });
});
