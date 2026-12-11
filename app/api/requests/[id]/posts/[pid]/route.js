import { after } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb, nowIso } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { logEvent, clip } from '@/lib/server/events';
import { catAllowed, isRevCat } from '@/lib/shared/posts';
import { LIVE, recountPosts } from '@/lib/server/posts';
import { recountRevs } from '@/lib/server/revs';
import { writeRequestDoc } from '@/lib/server/requests';

/* 전달 사항 고치기 { text, cat? } — 쓴 사람만. 이전 내용은 edits 에 그대로 남고(지우지 않음) '수정됨' 이 표시됨.
   항목을 수정·보완 요청으로(또는 그 반대로) 바꾸면 그 요청의 수정·보완 요청 횟수를 다시 셈 */
export const PATCH = handle(async (req, { params }) => {
  const { id, pid } = await params;
  const session = await getSession();
  const db = await getDb();
  const p = await db.collection('posts').findOne({ _id: pid, rid: id, ...LIVE });
  if (!p) return fail('not_found', '글을 찾을 수 없어요.', 404);
  if (p.by !== session.uid) return fail('forbidden', '내가 쓴 글만 고칠 수 있어요.', 403);
  const b = await req.json().catch(() => ({}));
  const text = String(b.text ?? '').trim().slice(0, 5000);
  if (!text) return fail('invalid', '내용을 비울 수는 없어요.');
  let cat = p.cat;
  if (p.send && b.cat && b.cat !== p.cat) return fail('invalid', '요청자에게 보낸 글은 항목을 바꿀 수 없어요.');
  if (!p.depth && b.cat && b.cat !== p.cat) {
    const r = await db.collection('requests').findOne({ _id: id }, { projection: { team: 1, ownerId: 1, name: 1 } });
    if (!catAllowed(r?.team, b.cat)) return fail('invalid', '항목을 골라 주세요.');
    // 수정·보완 요청으로 바꾸는 건 남길 때와 같은 규칙 (요청자 본인 또는 담당 팀)
    if (isRevCat(b.cat) && !isRevCat(p.cat) && !session.isAdmin && r?.ownerId !== session.uid) return fail('forbidden', `수정 요청은 요청자(${r?.name || ''})만 남길 수 있어요.`, 403);
    cat = b.cat;
  }
  if (text === p.text && cat === p.cat) return json(session, { ok: true, same: true });
  const now = nowIso();
  const set = { text, editedAt: now, ...(p.depth ? {} : { cat, ...(isRevCat(cat) ? { rev: true } : {}) }) };
  const update = { $set: set, $push: { edits: { at: p.editedAt || p.at, text: p.text, ...(p.cat ? { cat: p.cat } : {}) } } };
  if (!p.depth && p.rev && !isRevCat(cat)) update.$unset = { rev: '', n: '' };
  await db.collection('posts').updateOne({ _id: pid }, update);
  if (!p.depth && !!p.rev !== isRevCat(cat)) {
    const count = await db.collection('posts').countDocuments({ rid: id, depth: 0, rev: true, ...LIVE });
    await db.collection('requests').updateOne({ _id: id }, { $set: { 'fb.count': count, updatedAt: now } });
  } else {
    await db.collection('requests').updateOne({ _id: id }, { $set: { updatedAt: now } });
  }
  await logEvent(db, id, 'post_edit', session, { depth: p.depth || 0, cat, ...(cat !== p.cat ? { fromCat: p.cat } : {}), text: clip(text, 120) });
  return json(session, { ok: true });
});

/* 글 지우기 (12-02, 사용자: "본인이 올린 건 본인이 지울 수 있게") — 쓴 사람만.
   - 게시글을 지우면 달린 댓글·답글도 같이 빠짐 / 댓글에 다른 답글이 있으면 '삭제된 댓글' 자리만 남음
   - 수정·보완 요청은 담당 팀이 확인하기 전(요청됨)까지만 — 확인한 뒤엔 작업 기록이라 답글로 바뀐 내용을 남김
   - 그 글의 진행 기록 줄 · 알림함 알림도 같이 빠짐. DB 에는 deleted 표시로 남음(첨부 캡처 파일도 드롭박스에 그대로) */
export const DELETE = handle(async (req, { params }) => {
  const { id, pid } = await params;
  const session = await getSession();
  const db = await getDb();
  const posts = db.collection('posts');
  const p = await posts.findOne({ _id: pid, rid: id, ...LIVE });
  if (!p) return fail('not_found', '글을 찾을 수 없어요. 이미 지워졌을 수 있어요.', 404);
  if (p.by !== session.uid) return fail('forbidden', '내가 쓴 글만 지울 수 있어요.', 403);
  if (p.send) return fail('forbidden', '요청자에게 보낸 기록은 지울 수 없어요.', 403); // 요청자가 받은 기록 (12-09)
  if (!p.depth && p.rev && (p.rs || 'open') !== 'open') return fail('forbidden', '담당 팀이 이미 확인한 수정 요청은 지울 수 없어요. 바뀐 내용은 이 글에 답글로 남겨 주세요.', 403);
  const now = nowIso();
  const kids = p.depth ? [] : await posts.find({ rid: id, root: pid, _id: { $ne: pid }, ...LIVE }, { projection: { eventId: 1 } }).toArray();
  await posts.updateOne({ _id: pid }, { $set: { deleted: true, deletedAt: now } });
  if (kids.length) await posts.updateMany({ _id: { $in: kids.map((k) => k._id) } }, { $set: { deleted: true, deletedAt: now, deletedWith: pid } });
  // 진행 기록 줄 숨김 + 알림함에서 빼기
  const evIds = [p.eventId, ...kids.map((k) => k.eventId)].filter((x) => /^[a-f0-9]{24}$/.test(x || ''));
  if (evIds.length) {
    await db.collection('events').updateMany({ _id: { $in: evIds.map((x) => new ObjectId(x)) } }, { $set: { hidden: true, hiddenAt: now } });
    await db.collection('notices').deleteMany({ rid: id, eventId: { $in: evIds } });
  }
  // 다시 수정 요청(이어 붙은 글)을 지우면 원래 수정 요청은 '반영 완료'로 돌아감
  if (p.follows) {
    await posts.updateOne({ _id: p.follows, rs: 'again' }, { $set: { rs: 'done', rsAt: now }, $pull: { stateLog: { next: pid } } });
    await db.collection('events').updateMany({ rid: id, type: 'rev_state', 'data.to': 'again', 'data.next': p.n }, { $set: { hidden: true, hiddenAt: now } });
  }
  if (!p.depth && p.rev) await recountRevs(db, id, p.track || '');
  await recountPosts(db, id);
  after(() => writeRequestDoc(db, id));
  return json(session, { ok: true, removed: 1 + kids.length });
});
