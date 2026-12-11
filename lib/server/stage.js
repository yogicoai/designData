/* 상태 자동 바꿈 (2026-12-04) — 완성본 · 완료 보고가 올라왔는데 아직 요청이면 '진행'으로 저장.
   화면에는 요청자 차례라서 '검토'로 보인다 (lib/shared/model.js stageOf). 보류 · 완료 · 취소는 그대로 둠
   협업 요청(12-10)은 팀마다 — tk = 함께하는 팀 이름이면 reviews.tk.<팀> 자리 (lib/server/track.js) */
import { LEGACY } from '../shared/constants.js';
import { logEvent } from './events.js';

export async function startOnDeliver(db, rid, session, why, tk = '', ev = {}) {
  const doc = await db.collection('reviews').findOne({ _id: rid });
  const rv = tk ? doc?.tk?.[tk] : doc;
  const status = LEGACY[rv?.status] || rv?.status || 'review';
  if (status !== 'review') return false;
  const now = new Date().toISOString();
  const by = session?.isAdmin ? session : null;
  const P = (k) => (tk ? `tk.${tk}.${k}` : k);
  await db.collection('reviews').updateOne(
    { _id: rid },
    { $set: { [P('status')]: 'progress', [P('ackAt')]: rv?.ackAt || now, [P('ackBy')]: rv?.ackBy || by?.label || '', [P('updatedAt')]: now, ...(tk ? { updatedAt: now } : {}) } },
    { upsert: true },
  );
  await logEvent(db, rid, 'review', by, { changes: [{ k: 'status', label: '상태', from: 'review', to: 'progress', fromSt: 'review', toSt: 'check' }], auto: why, ...ev });
  return true;
}
