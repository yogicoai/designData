import { getDb } from '@/lib/server/db';
import { getSession, json, handle } from '@/lib/server/auth';
import { markRead } from '@/lib/server/notices';

/* 알림 확인 처리 { rid } = 그 요청의 내 알림 전부(요청을 열었을 때) · { all: true } = 모두 읽음 */
export const POST = handle(async (req) => {
  const session = await getSession();
  const b = await req.json().catch(() => ({}));
  const n = await markRead(await getDb(), session.uid, { rid: b.rid, all: !!b.all });
  return json(session, { ok: true, read: n });
});
