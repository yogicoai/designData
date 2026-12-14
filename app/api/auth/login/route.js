import { NextResponse } from 'next/server';
import { getDb } from '@/lib/server/db';
import { fail, handle, setLoginCookie, verifyPassword, clientIp, loginBlocked, recordLoginFail, clearLoginFails } from '@/lib/server/auth';
import { normEmail } from '@/lib/shared/users';
import { dashEnabled, dashLogin } from '@/lib/server/dash';
import { newUserId } from '@/lib/server/users';

/* 로그인 — 이메일(Flow 에 쓰는 것) + 비밀번호. 임시 비밀번호로 들어오면 mustChange: true → 화면이 새 비밀번호 정하기로 */
export const POST = handle(async (req) => {
  const { email: raw, password } = await req.json().catch(() => ({}));
  const email = normEmail(raw);
  if (!email || !password) return fail('invalid', '이메일과 비밀번호를 적어 주세요.');
  const ip = clientIp(req);
  const db = await getDb();
  const lim = await loginBlocked(db, ip, email);
  if (lim.blocked) return fail('locked', '여러 번 틀려서 잠시 막혔어요. 10분 뒤에 다시 해 주세요.', 429);

  // 대시보드 계정 — 비밀번호는 dash 가 확인. 이 앱에 없던 사람은 '요청자'로 새로 만든다 (담당 팀 권한은 [계정 관리]에서)
  if (dashEnabled()) {
    const r = await dashLogin(email, password, ip);
    if (!r.ok) {
      if (r.status === 401) {
        await recordLoginFail(db, ip, email);
        await new Promise((res) => setTimeout(res, 400));
      }
      return fail(r.status === 401 ? 'bad_login' : 'dash', r.message, r.status);
    }
    await clearLoginFails(db, email);
    const now = new Date().toISOString();
    const users = db.collection('users');
    let u = await users.findOne({ email: r.id });
    if (!u) {
      u = { _id: newUserId(), name: r.name || r.id.split('@')[0], title: r.title, dept: r.dept, email: r.id, staff: '', fromDash: true, createdAt: now };
      await users.insertOne(u);
    }
    const set = { dashVer: r.ver, dashCheckedAt: now, lastLoginAt: now, tmp: false, ...(!u.name && r.name ? { name: r.name } : {}), ...(!u.title && r.title ? { title: r.title } : {}), ...(!u.dept && r.dept ? { dept: r.dept } : {}) };
    await users.updateOne({ _id: u._id }, { $set: set });
    return setLoginCookie(NextResponse.json({ ok: true, mustChange: false }), { ...u, ...set });
  }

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
