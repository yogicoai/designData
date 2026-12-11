import { getDb } from '@/lib/server/db';
import { getSession, json, handle } from '@/lib/server/auth';
import { listEvents } from '@/lib/server/events';
import { listPosts, postSummary } from '@/lib/server/posts';
import { receiptsFor } from '@/lib/server/notices';
import { sentRound } from '@/lib/shared/model';
import { isSplit, trackR } from '@/lib/shared/track';

/* 요청 상세의 '전달 사항'(게시글·댓글) + '진행 이력' — 로그인한 사람은 누구나 볼 수 있음.
   이력 한 줄·글마다 recv = 알림 받은 사람과 확인 시각 [{ name, readAt }] · summary = 수정·보완 요청 사람별 횟수 · 마지막 자료 전달
   12-09: 담당 팀이 올리기만 하고 아직 안 보낸 차수의 '파일 올림' 줄은 담당 팀에게만 */
export const GET = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  const db = await getDb();
  const receipts = await receiptsFor(db, id);
  const [events, posts, summary, r] = await Promise.all([
    listEvents(db, id), listPosts(db, id, session.uid, receipts), postSummary(db, id),
    session.isAdmin ? null : db.collection('requests').findOne({ _id: id }, { projection: { sent: 1, results: 1, reported: 1, split: 1, team: 1, teams: 1, tk: 1 } }),
  ]);
  // 보낸 차수 — 협업 요청(12-10)은 그 줄의 팀(data.team)마다
  const sentOf = (e) => (!r ? 0 : isSplit(r) ? sentRound(trackR(r, e.data?.team)) : sentRound(r));
  const shown = session.isAdmin ? events : events.filter((e) => !(e.type === 'results' && e.data?.upload && (e.data.round || 0) > sentOf(e)));
  return json(session, { events: shown.map((e) => ({ ...e, recv: receipts[e.id] || [] })), posts, summary });
});
