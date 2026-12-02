import { NextResponse } from 'next/server';
import { getDb } from '@/lib/server/db';
import { fail, handle, setLoginCookie, verifyPassword, clientIp, loginBlocked, recordLoginFail, clearLoginFails } from '@/lib/server/auth';
import { normEmail } from '@/lib/shared/users';

/* 로그인 — 이메일(Flow 에 쓰는 것) + 비밀번호. 임시 비밀번호로 들어오면 mustChange: true → 화면이 새 비밀번호 정하기로 */
export const POST = handle(async (req) => {
  const { email: raw, password } = await req.json().catch(() => ({}));
  const email = normEmail(raw);
  if (!email || !password) return fail('invalid', '이메일과 비밀번호를 적어 주세요.');
  const ip = clientIp(req);
  const db = await getDb();
  const lim = await loginBlocked(db, ip, email);
  if (lim.blocked) return fail('locked', '여러 번 틀려서 잠시 막혔어요. 10분 뒤에 다시 해 주세요.', 429);

  const u = await db.collection('users').findOne({ email });
  const ok = !!u?.pwHash && (await verifyPassword(password, u.pwHash));
  if (!ok) {
    await recordLoginFail(db, ip, email);
    await new Promise((r) => setTimeout(r, 400));
    const left = lim.left - 1;
    return fail('bad_login', left <= 3 && left > 0 ? `이메일 또는 비밀번호가 맞지 않아요. ${left}번 더 틀리면 10분 동안 막혀요.` : '이메일 또는 비밀번호가 맞지 않아요.', 401);
  }
  await clearLoginFails(db, email);
  await db.collection('users').updateOne({ _id: u._id }, { $set: { lastLoginAt: new Date().toISOString() } });
  return setLoginCookie(NextResponse.json({ ok: true, mustChange: !!u.tmp }), u);
});
