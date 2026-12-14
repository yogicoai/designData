import { NextResponse } from 'next/server';
import { getDb } from '@/lib/server/db';
import { getSession, fail, handle, setLoginCookie, verifyPassword, hashPassword, passwordProblem } from '@/lib/server/auth';
import { dashEnabled } from '@/lib/server/dash';

/* 비밀번호 바꾸기 { current, next }
   - 임시 비밀번호 상태(첫 로그인·초기화 직후)면 지금 비밀번호는 묻지 않음 — 방금 임시 비밀번호로 들어왔으므로
   - 바꾸면 다른 기기의 로그인은 끊기고, 이 기기는 새 쿠키로 계속 로그인 */
export const POST = handle(async (req) => {
  const session = await getSession({ allowTmp: true });
  if (dashEnabled()) return fail('dash', '비밀번호는 대시보드에서 바꿔요. 이 앱은 대시보드 비밀번호로 로그인해요.');
  const { current, next } = await req.json().catch(() => ({}));
  const u = session.user;
  if (!u.tmp && !(await verifyPassword(current, u.pwHash))) return fail('bad_password', '지금 비밀번호가 맞지 않아요.', 401);
  const bad = passwordProblem(next);
  if (bad) return fail('invalid', bad);
  if (!u.tmp && next === current) return fail('invalid', '지금과 다른 비밀번호로 정해 주세요.');
  const now = new Date().toISOString();
  const set = { pwHash: await hashPassword(next), tmp: false, pwAt: now, updatedAt: now };
  const db = await getDb();
  await db.collection('users').updateOne({ _id: u._id }, { $set: set });
  return setLoginCookie(NextResponse.json({ ok: true }), { ...u, ...set });
});
