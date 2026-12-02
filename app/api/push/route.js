import { getDb } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { saveSub, dropSub } from '@/lib/server/push';

/* 이 기기에서 알림 받기 { sub: PushSubscription.toJSON() } / 그만 받기 { endpoint } */
export const POST = handle(async (req) => {
  const session = await getSession();
  const { sub } = await req.json().catch(() => ({}));
  const db = await getDb();
  if (!(await saveSub(db, session.uid, sub, req.headers.get('user-agent')))) return fail('invalid', '알림 등록 정보가 올바르지 않아요.');
  return json(session, { ok: true });
});

export const DELETE = handle(async (req) => {
  const session = await getSession({ allowTmp: true });
  const { endpoint } = await req.json().catch(() => ({}));
  if (endpoint) await dropSub(await getDb(), endpoint);
  return json(session, { ok: true });
});
