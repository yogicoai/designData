import { after } from 'next/server';
import { getDb, nowIso } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { attachPostFiles, fileInfos, fileRefs, isInvalid, writeRequestDoc } from '@/lib/server/requests';
import { newPostId, nextRevN, MAX_POST_IMG, MAX_TAGS, LIVE } from '@/lib/server/posts';
import { cleanMarks, marksText } from '@/lib/shared/marks';
import { MAX_POST_FILES, filesText } from '@/lib/shared/files';
import { logEvent, clip } from '@/lib/server/events';
import { notifyPeople } from '@/lib/server/push';
import { staffIds } from '@/lib/server/users';
import { statusOf, stageOf, liveOf, sentRound, roundWord } from '@/lib/shared/model';
import { userLabel } from '@/lib/shared/users';
import { catAllowed, isRevCat, catLabel, TALK } from '@/lib/shared/posts';
import { bizDays } from '@/lib/shared/dates';
import { teamsOf } from '@/lib/shared/constants';
import { safeRel } from '@/lib/server/storage';
import { recountRevs } from '@/lib/server/revs';
import { trackCtx } from '@/lib/server/track';

/* 전달 사항 남기기
   게시글 { cat(항목), text, images(이미지 id), files([{ id, name }] 그 밖의 파일), tags(알림 받을 계정) } · 댓글/대댓글 { parent, text }
   - 수정·보완 요청 항목: 요청자 본인 또는 담당 팀만 · 'N번째'로 셈 · 요청자가 남기면 담당 팀에 자동 알림
   - 그 밖의 항목·댓글: 로그인한 누구나
   - 알림: 게시글 = 태그한 사람(+수정·보완 요청이면 담당 팀) · 댓글 = 그 글을 쓴 사람과 게시글 쓴 사람
   - 올린 때 라이브까지 남은 영업일(left)을 같이 저장 — '자료가 언제 왔는지' 집계용 */
export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  const db = await getDb();
  const r = await db.collection('requests').findOne({ _id: id });
  if (!r) return fail('not_found', '요청서를 찾을 수 없어요.', 404);
  const rv = (await db.collection('reviews').findOne({ _id: id })) || {};
  const b = await req.json().catch(() => ({}));
  // 협업 요청(12-10)의 수정 요청은 팀마다 — { track: 함께하는 팀 이름 } 이면 그 팀 시안에 남기는 수정 요청 (lib/shared/track.js)
  const c = trackCtx(r, rv, b.track);
  const T = c.R;
  const s = statusOf(T, c.RV);
  // 수정 위치 표시: 이 요청의 완성본 또는 올린 이미지 위 점 · 영역 · 화살표(%) + 메모 — 게시글만, 표시만 있어도 보낼 수 있음(글은 표시 메모로)
  const dec = (v) => { try { return decodeURIComponent(v); } catch { return ''; } };
  const okSrc = (src) => /^\/api\/files\/[a-f0-9]{24}$/.test(src) || (src.startsWith(`/api/requests/${id}/results/file?p=`) && !!safeRel(dec(src.split('?p=')[1] || '')));
  const marks = b.parent ? [] : cleanMarks(b.marks, okSrc);
  // 이미지가 아닌 첨부 파일 — 파일만 보내도 됨(글은 '파일 보냄 — 이름')
  let files = [];
  try { files = b.parent ? [] : await fileInfos(db, fileRefs(b.files).slice(0, MAX_POST_FILES), { uid: session.uid }); } catch (e) { if (isInvalid(e)) return fail('invalid', e.message); throw e; }
  const text = (String(b.text ?? '').trim() || marksText(marks) || filesText(files)).slice(0, 5000);
  if (!text) return fail('invalid', marks.length || b.parent ? '남길 내용을 적어 주세요.' : '남길 내용을 적거나 이미지에 고칠 곳을 표시해 주세요.');
  const now = nowIso();
  const left = bizDays(liveOf(r, rv));
  const base = { _id: newPostId(), rid: id, text, by: session.uid, byName: session.label, staff: session.staff, at: now, left, round: sentRound(T) }; // round = 이 글을 남길 때 요청자가 받아 본 차수(12-09)

  /* ── 댓글 · 대댓글 ── */
  if (b.parent) {
    const par = await db.collection('posts').findOne({ _id: String(b.parent), rid: id, ...LIVE });
    if (!par) return fail('not_found', '댓글을 달 글을 찾을 수 없어요.', 404);
    // 2단계까지만: 대댓글에 단 답글은 같은 댓글 아래로
    const parent = (par.depth || 0) >= 2 ? par.parent : par._id;
    const depth = Math.min(2, (par.depth || 0) + 1);
    const root = par.root || par._id;
    const rootPost = root === par._id ? par : await db.collection('posts').findOne({ _id: root });
    const ev = await logEvent(db, id, 'comment', session, { text: clip(text, 120), to: par.byName, cat: rootPost?.cat || '' });
    const doc = { ...base, root, parent, depth, images: [], tags: [], eventId: String(ev._id) };
    await db.collection('posts').insertOne(doc);
    await db.collection('requests').updateOne({ _id: id }, { $inc: { 'chat.n': 1 }, $set: { 'chat.last': { byName: session.label, text: clip(text, 80), at: now, reply: true }, updatedAt: now } });
    const send = await notifyPeople(db, r, 'comment', [par.by, rootPost?.by], session.uid, { eventId: doc.eventId, text, from: session.label, cat: rootPost?.cat });
    if (send) after(send);
    return json(session, { ok: true, id: doc._id });
  }

  /* ── 게시글 ── */
  const cat = String(b.cat || TALK); // 항목을 안 고르면 그냥 댓글
  if (!catAllowed(r.team, cat)) return fail('invalid', '항목을 골라 주세요.');
  // 12-09: 고친 곳 알리기(예전 '완료 보고')도 '시안' 탭의 [N차 시안 보내기]로만 — 요청자 확인 차례가 '보낸 차수' 하나로만 생기게
  if (cat === 'done') return fail('invalid', `고친 곳은 ‘${roundWord(r)}’ 탭에서 보내 주세요.`);
  const rev = isRevCat(cat);
  const mine = !!r.ownerId && r.ownerId === session.uid;
  if (rev && !mine && !session.isAdmin) return fail('forbidden', `${catLabel(cat)}은 요청자(${r.name})만 남길 수 있어요. 고칠 점은 요청자에게 전해 주세요.`, 403);
  if (rev && (r.withdrawn || s === 'cancel')) return fail('forbidden', '철회 · 취소된 요청에는 수정 요청을 남길 수 없어요.', 403);
  // 알림 받을 사람: 보낸 목록이 없으면(피드에서 바로 단 댓글 등) 자동 — 담당 팀 → 요청자, 요청자 → 담당 팀, 다른 직원 → 둘 다
  const auto = Array.isArray(b.tags) ? null : session.isAdmin ? [r.ownerId] : [...(await staffIds(db, teamsOf(isRevCat(String(b.cat || '')) ? T : r))), ...(mine ? [] : [r.ownerId])];
  const want = [...new Set((auto || b.tags).filter((x) => /^p[a-f0-9]{16}$/.test(x || '') && x !== session.uid))].slice(0, MAX_TAGS);
  const tagUsers = await db.collection('users').find({ _id: { $in: want } }, { projection: { name: 1, title: 1 } }).toArray();
  const tags = tagUsers.map((u) => u._id);
  const ids = [...new Set((Array.isArray(b.images) ? b.images : []).filter((x) => /^[a-f0-9]{24}$/.test(x)))].slice(0, MAX_POST_IMG);

  // 재수정 요청(수정에 수정 요청): 원래 수정 요청 글에 이어 붙음 — 원래 글은 '재수정 요청됨'
  let follows = null;
  if (rev && b.follows) {
    follows = await db.collection('posts').findOne({ _id: String(b.follows), rid: id, depth: 0, rev: true, ...LIVE, ...c.postQ });
    if (!follows) return fail('not_found', '이어 붙일 수정 요청을 찾을 수 없어요.', 404);
  }

  let n = 0;
  if (rev) {
    n = await nextRevN(db, id); // 지운 수정 요청 번호도 다시 쓰지 않음
    await db.collection('requests').updateOne({ _id: id }, { $inc: { 'fb.count': 1, 'posts.count': 1 }, $set: { 'fb.at': now, 'posts.at': now, updatedAt: now } });
  } else {
    await db.collection('requests').updateOne({ _id: id }, { $inc: { 'posts.count': 1 }, $set: { 'posts.at': now, updatedAt: now } });
  }
  // 피드 카드의 '댓글 N · 마지막 댓글' 미리보기
  await db.collection('requests').updateOne({ _id: id }, { $inc: { 'chat.n': 1 }, $set: { 'chat.last': { byName: session.label, text: clip(text, 80), at: now, ...(cat !== TALK ? { cat } : {}) } } });
  const put = new Set(await attachPostFiles(db, r, [...ids, ...files.map((f) => f.id)], session.uid));
  const images = ids.filter((x) => put.has(x));
  files = files.filter((f) => put.has(f.id));
  const ev = await logEvent(db, id, 'post', session, {
    cat, ...(n ? { n } : {}), round: base.round, left, text: clip(text, 120), images: images.length, ...(files.length ? { files: files.length } : {}), ...(marks.length ? { marks: marks.length } : {}),
    ...(tagUsers.length ? { tags: tagUsers.map(userLabel) } : {}), ...(rev ? c.ev : {}),
  });
  const doc = { ...base, root: base._id, parent: '', depth: 0, cat, ...(rev ? { rev: true, n, rs: 'open', ...c.post } : {}), ...(follows ? { follows: follows._id } : {}), images, ...(files.length ? { files } : {}), tags, ...(marks.length ? { marks } : {}), eventId: String(ev._id) };
  await db.collection('posts').insertOne(doc);
  if (follows) {
    await db.collection('posts').updateOne({ _id: follows._id }, { $set: { rs: 'again', rsAt: now }, $push: { stateLog: { to: 'again', by: session.uid, byName: session.label, at: now, next: doc._id } } });
    await logEvent(db, id, 'rev_state', session, { n: follows.n, to: 'again', next: n, text: clip(follows.text, 60) });
  }
  if (rev) {
    await recountRevs(db, id, c.tk);
    // 새 수정 요청이 오면 '최종 확인'은 다시 열림
    await db.collection('requests').updateOne({ _id: id, [c.P('confirmedAt')]: { $exists: true } }, { $unset: { [c.P('confirmedAt')]: '' } });
    // 완료한 요청에 수정 요청이 오면 다시 엶 (12-02 사용자: "완료 처리했는데 재수정이 들어가면 다시 수정으로 돌아가고")
    // DB 는 progress — 시안을 보낸 요청이면 화면은 '검토'(12-10 시안이 오가는 동안은 검토 안에서), 아니면 '진행'
    if (s === 'done') {
      const u = await db.collection('reviews').updateOne({ _id: id, [c.P('status')]: 'done' }, { $set: { [c.P('status')]: 'progress', [c.P('updatedAt')]: now, ...(c.tk ? { updatedAt: now } : {}) } });
      const fresh = await db.collection('requests').findOne({ _id: id });
      const toSt = stageOf(trackCtx(fresh, {}, c.tk).R, { status: 'progress' });
      if (u.modifiedCount) await logEvent(db, id, 'review', session, { changes: [{ k: 'status', label: '상태', from: 'done', to: 'progress', fromSt: 'done', toSt }], auto: `${catLabel(cat)}이 와서 다시 ${toSt === 'check' ? '‘검토’로' : '‘진행’으로'}`, ...c.ev });
    }
  }

  // 알림 받을 사람: 태그 + (요청자가 남긴 수정·보완 요청이면) 담당 팀
  const to = [...tags, ...(rev && !session.isAdmin ? await staffIds(db, teamsOf(T)) : [])];
  const send = await notifyPeople(db, rev ? T : r, 'post', to, session.uid, { eventId: doc.eventId, text, from: session.label, cat });
  if (send) after(send);
  after(() => writeRequestDoc(db, id));
  return json(session, { ok: true, id: doc._id, notified: new Set(to.filter((x) => x !== session.uid)).size });
});
