/* 상태 자동 바꿈 (2026-12-04) — 완성본 · 완료 보고가 올라왔는데 아직 요청/예정이면 '진행'으로 저장.
   화면에는 요청자 차례라서 '검토'로 보인다 (lib/shared/model.js stageOf). 보류 · 완료 · 취소는 그대로 둠 */
import { LEGACY } from '../shared/constants.js';
import { logEvent } from './events.js';

export async function startOnDeliver(db, rid, session, why) {
  const rv = await db.collection('reviews').findOne({ _id: rid });
  const status = LEGACY[rv?.status] || rv?.status || 'review';
  if (status !== 'review') return false;
  const now = new Date().toISOString();
  const by = session?.isAdmin ? session : null;
  await db.collection('reviews').updateOne(
    { _id: rid },
    { $set: { status: 'progress', ackAt: rv?.ackAt || now, ackBy: rv?.ackBy || by?.label || '', updatedAt: now } },
    { upsert: true },
  );
  await logEvent(db, rid, 'review', by, { changes: [{ k: 'status', label: '상태', from: 'review', to: 'progress', fromSt: rv?.ackAt ? 'plan' : 'review', toSt: 'check' }], auto: why });
  return true;
}
