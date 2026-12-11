/* 전달 사항 게시판 (2026-12-01) — 요청 하나 안에서 항목별 게시글 · 댓글 · 대댓글 · 수정 기록
   posts: { _id:'f…', rid, root(게시글 id, 게시글이면 자기 자신), parent(바로 위 글 id, 게시글이면 ''), depth(0 게시글 · 1 댓글 · 2 대댓글),
            cat(항목 key — 게시글만), rev(수정·보완 요청이면 true), n(그 요청의 몇 번째 수정·보완 요청),
            text, images[파일 id], files[{ id, name, size, type }](이미지가 아닌 첨부 — 12-02), tags[알림 받을 계정 id], marks[위치 표시 — lib/shared/marks.js], by, byName, staff, at,
            left(올린 때 라이브까지 남은 영업일 — '자료가 언제 왔는지' 집계용), round(그때 완성본 차수),
            editedAt, edits[{ at, text, cat }](이전 내용 — 지우지 않음), eventId(진행 이력 한 줄 = 알림 확인 기록),
            deleted · deletedAt · deletedWith(쓴 사람이 지운 글 — 12-02. 화면에서는 빠지고 DB 에는 남음. 게시글을 지우면 달린 댓글도 같이) }
   목적(사용자 12-01): 불확실한 자료 전달 뒤 디자인·개발 일정이 누구 때문에 밀렸는지 정확한 데이터로 남기기 */
import crypto from 'node:crypto';
import { clip } from './events.js';

export const newPostId = () => 'f' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
export const MAX_POST_IMG = 10;
export const MAX_TAGS = 20;
export const LIVE = { deleted: { $ne: true } }; // 지우지 않은 글

/* 화면용: 게시글·댓글을 오래된 것부터(Flow 댓글처럼, 입력칸은 맨 아래), 그 아래 대댓글.
   지운 글은 빠짐 — 단, 지운 댓글에 다른 사람 답글이 달려 있으면 '삭제된 댓글' 자리만 남김 */
export async function listPosts(db, rid, uid, receipts = {}) {
  const list = await db.collection('posts').find({ rid }).sort({ at: 1 }).limit(1000).toArray();
  const view = (p) => {
    const { _id, rid: _r, by, tags, eventId, ...rest } = p;
    if (p.deleted) return { id: _id, deleted: true, depth: p.depth || 0, parent: p.parent, at: p.at, replies: [], followUps: [] };
    return { id: _id, ...rest, mine: !!uid && by === uid, recv: (eventId && receipts[eventId]) || [], replies: [], followUps: [] };
  };
  const byId = new Map();
  const roots = [];
  for (const p of list) {
    if (p.deleted && (!p.depth || p.deletedWith)) continue; // 게시글째 지운 것
    const v = view(p);
    byId.set(v.id, v);
    if (!p.depth) roots.push(v);
  }
  for (const p of list) {
    if (!p.depth || !byId.has(p._id)) continue;
    const parent = byId.get(p.parent);
    if (parent) parent.replies.push(byId.get(p._id));
  }
  const prune = (arr) => arr.filter((v) => { v.replies = prune(v.replies); return !v.deleted || v.replies.length > 0; });
  for (const v of roots) v.replies = prune(v.replies);
  // 재수정 요청(follows)은 원래 수정 요청 안으로 (수정에 수정 요청)
  const top = [];
  for (const v of roots) {
    const orig = v.follows && byId.get(v.follows);
    if (orig) orig.followUps.push(v); else top.push(v);
  }
  return top;
}

/* 요청 하나의 요약: 수정·보완 요청 사람별 횟수 · 마지막 자료 전달 */
export async function postSummary(db, rid) {
  const list = await db.collection('posts').find({ rid, depth: 0, ...LIVE }, { projection: { cat: 1, rev: 1, byName: 1, staff: 1, at: 1, left: 1 } }).toArray();
  const revBy = {};
  let lastInfo = null;
  for (const p of list) {
    if (p.rev) revBy[p.byName] = (revBy[p.byName] || 0) + 1;
    if (['sku', 'copy', 'material', 'direction', 'logic'].includes(p.cat) && !p.staff && (!lastInfo || p.at > lastInfo.at)) lastInfo = { at: p.at, left: p.left ?? null, cat: p.cat, by: p.byName };
  }
  return { revTotal: Object.values(revBy).reduce((a, b) => a + b, 0), revBy, lastInfo };
}

/* 새 수정·보완 요청의 번호 — 지운 글 번호도 다시 쓰지 않음 */
export async function nextRevN(db, rid) {
  const last = await db.collection('posts').find({ rid, depth: 0, rev: true, n: { $gt: 0 } }, { projection: { n: 1 } }).sort({ n: -1 }).limit(1).next();
  return (last?.n || 0) + 1;
}

/* 요청 문서의 글 집계를 지금 글로 다시 셈 (글을 지운 뒤) — fb.count 수정·보완 요청 수 · posts.count 게시글 수 · chat.n 글 전체 수 · chat.last 피드 미리보기 */
export async function recountPosts(db, rid) {
  const list = await db.collection('posts').find({ rid, ...LIVE }, { projection: { depth: 1, rev: 1, cat: 1, byName: 1, text: 1, at: 1, staff: 1, track: 1 } }).sort({ at: 1 }).toArray();
  const top = list.filter((p) => !p.depth);
  const last = list[list.length - 1];
  const set = { 'fb.count': top.filter((p) => p.rev).length, 'posts.count': top.length, 'chat.n': list.length, updatedAt: new Date().toISOString() };
  const update = { $set: set };
  if (last) set['chat.last'] = { byName: last.byName, text: clip(last.text, 80), at: last.at, ...(last.depth ? { reply: true } : last.cat && last.cat !== 'talk' ? { cat: last.cat } : {}) };
  else update.$unset = { 'chat.last': '' };
  // 완료 보고(담당 팀)가 지워졌으면 그 전 것으로
  const rep = top.filter((p) => p.cat === 'done' && p.staff && !p.track).pop(); // 주 팀 것만 (협업 요청의 함께하는 팀은 tk.<팀>.reported — 12-10)
  if (rep) set.reported = { at: rep.at, by: rep.byName };
  else update.$unset = { ...(update.$unset || {}), reported: '' };
  await db.collection('requests').updateOne({ _id: rid }, update);
}
