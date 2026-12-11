/* 알림함 · 확인(읽음) 기록 (2026-12-01, 사용자: "누구누구 확인했는지, 언제 확인했는지까지")
   notices: { uid(받는 사람), rid(요청), eventId(진행 이력 한 줄), kind, title, body, at, readAt(null = 아직 확인 전) }
   - 알림을 보낼 때마다 받는 사람마다 한 줄 (푸시를 안 켠 사람도 알림함에 쌓임)
   - 받은 사람이 그 요청을 열면(알림 누르기 · 목록 · 알림함) 그 요청의 알림이 모두 '확인'으로 바뀌고 시각이 남음
   - 진행 이력에는 이력 한 줄마다 '누구에게 갔고, 언제 확인했는지'가 보임 (마스터 계정은 확인 목록에서 뺌) */
import { userLabel, MASTER } from '../shared/users.js';

export async function addNotices(db, to, n) {
  if (!to.length) return;
  const at = new Date().toISOString();
  await db.collection('notices').insertMany(to.map((uid) => ({ uid, rid: n.rid, eventId: n.eventId || '', kind: n.kind, title: n.title, body: n.body, at, readAt: null })));
}

/* 내 알림함: 안 읽은 수 + 최근 30개 — 확인한 알림은 확인하고 하루가 지나면 목록에서 빠짐(12-11 사용자: '계속 쌓이면 안 되니까').
   DB 에서는 안 지움 — 진행 기록의 '○○ 확인 12/10 14:22' 표시가 이 기록을 씀 */
export const READ_KEEP_H = 24;
export async function myNotices(db, uid) {
  const col = db.collection('notices');
  const [unread, items] = await Promise.all([
    col.countDocuments({ uid, readAt: null }),
    col.find({ uid, $or: [{ readAt: null }, { readAt: { $gte: new Date(Date.now() - READ_KEEP_H * 3600e3).toISOString() } }] }).sort({ at: -1 }).limit(30).toArray(),
  ]);
  return { unread, items: items.map(({ _id, uid: _u, ...x }) => ({ id: String(_id), ...x })) };
}

/* 폴링 rev 에 넣을 값 — 새 알림이 오거나 읽으면 바뀜 */
export async function noticeRev(db, uid) {
  const col = db.collection('notices');
  const [unread, last] = await Promise.all([
    col.countDocuments({ uid, readAt: null }),
    col.find({ uid }, { projection: { at: 1 } }).sort({ at: -1 }).limit(1).next(),
  ]);
  return `${unread}:${last?.at || ''}`;
}

/* 확인 처리 — rid 가 있으면 그 요청의 내 알림 전부, all 이면 전부 */
export async function markRead(db, uid, { rid, all } = {}) {
  const q = { uid, readAt: null, ...(all ? {} : { rid: String(rid || '') }) };
  if (!all && !rid) return 0;
  const r = await db.collection('notices').updateMany(q, { $set: { readAt: new Date().toISOString() } });
  return r.modifiedCount;
}

/* 요청 하나의 확인 기록: eventId → [{ name, readAt }] (마스터 계정은 뺌) */
export async function receiptsFor(db, rid) {
  const list = await db.collection('notices').find({ rid }, { projection: { uid: 1, eventId: 1, readAt: 1 } }).toArray();
  if (!list.length) return {};
  const ids = [...new Set(list.map((n) => n.uid))];
  const users = new Map((await db.collection('users').find({ _id: { $in: ids } }, { projection: { name: 1, title: 1, staff: 1 } }).toArray()).map((u) => [u._id, u]));
  const out = {};
  for (const n of list) {
    const u = users.get(n.uid);
    if (!n.eventId || !u || u.staff === MASTER) continue;
    (out[n.eventId] ||= []).push({ name: userLabel(u), readAt: n.readAt || '' });
  }
  return out;
}
