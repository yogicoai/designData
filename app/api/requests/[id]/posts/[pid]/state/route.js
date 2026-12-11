import { after } from 'next/server';
import { getDb, nowIso } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { logEvent, clip } from '@/lib/server/events';
import { notifyPeople } from '@/lib/server/push';
import { staffIds } from '@/lib/server/users';
import { recountRevs } from '@/lib/server/revs';
import { revLabel } from '@/lib/shared/revs';
import { teamsOf } from '@/lib/shared/constants';
import { sentRound } from '@/lib/shared/model';

/* 수정 요청 단계 { to, round? } (12-02)
   담당 팀: 확인함(seen) · 수정 중(doing) · 반영 완료(done, 몇 차본에) — 요청자에게 알림
   요청자: 확인 완료(ok, 반영 완료일 때) — 담당 팀에 알림. '다시 수정 요청'은 글 쓰기(follows)로 */
const STAFF_TO = ['seen', 'doing', 'done'];
export const POST = handle(async (req, { params }) => {
  const { id, pid } = await params;
  const session = await getSession();
  const db = await getDb();
  const r = await db.collection('requests').findOne({ _id: id });
  if (!r) return fail('not_found', '요청서를 찾을 수 없어요.', 404);
  const p = await db.collection('posts').findOne({ _id: pid, rid: id, depth: 0, rev: true, deleted: { $ne: true } });
  if (!p) return fail('not_found', '수정 요청을 찾을 수 없어요.', 404);
  const b = await req.json().catch(() => ({}));
  const to = String(b.to || '');
  const cur = p.rs || 'open';
  if (cur === 'again') return fail('invalid', '재수정 요청으로 이어진 글이에요. 이어진 수정 요청에서 진행해 주세요.');
  const mine = !!r.ownerId && r.ownerId === session.uid;
  if (STAFF_TO.includes(to)) {
    if (!session.isAdmin) return fail('forbidden', '수정 단계는 담당 팀이 바꿔요.', 403);
  } else if (to === 'ok') {
    if (!mine && !session.isAdmin) return fail('forbidden', '확정은 요청자가 눌러요.', 403);
    if (cur !== 'done') return fail('invalid', '반영 완료된 뒤에 확인할 수 있어요.');
  } else return fail('invalid', '알 수 없는 단계예요.');
  if (to === cur) return json(session, { ok: true, same: true });
  const now = nowIso();
  const round = to === 'done' ? Math.max(0, parseInt(b.round) || sentRound(r)) : undefined;
  await db.collection('posts').updateOne({ _id: pid }, {
    $set: { rs: to, rsAt: now, ...(to === 'done' ? { rsRound: round } : {}) },
    $push: { stateLog: { to, by: session.uid, byName: session.label, at: now, ...(round ? { round } : {}) } },
  });
  const revs = await recountRevs(db, id, p.track || '');
  const ev = await logEvent(db, id, 'rev_state', session, { n: p.n, from: cur, to, ...(round ? { round } : {}), text: clip(p.text, 60) });
  const label = revLabel(to) + (round ? ` (${round}차본)` : '');
  const toWho = to === 'ok' ? await staffIds(db, teamsOf(r)) : [p.by, r.ownerId];
  const send = await notifyPeople(db, r, 'rev', toWho, session.uid, { eventId: String(ev._id), n: p.n, label, text: p.text, from: session.label });
  if (send) after(send);
  return json(session, { ok: true, rs: to, revs });
});
