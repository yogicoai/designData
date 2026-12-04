import { getDb } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { cleanPeople, saveUsers, rosterOf } from '@/lib/server/users';

/* 계정 관리 (담당 팀만) — { people: [{ id?, name, title, dept, email, staff }] } 전체 목록을 받아 그대로 맞춤.
   새 줄은 임시 비밀번호로 만들어지고, 빠진 사람은 지워짐 */
export const PUT = handle(async (req) => {
  const session = await getSession();
  if (!session.isAdmin) return fail('forbidden', '담당 팀(디자인 · VMD · 개발) 계정만 계정을 관리할 수 있어요.', 403);
  const { people } = await req.json().catch(() => ({}));
  const c = cleanPeople(people);
  if (c.error) return fail('invalid', c.error);
  const db = await getDb();
  let res;
  try {
    res = await saveUsers(db, c.people, session.uid);
  } catch (e) {
    if (e?.code === 11000) return fail('invalid', '이미 다른 계정이 쓰는 이메일이 있어요. 이메일을 확인해 주세요.');
    throw e;
  }
  if (res.error) return fail('invalid', res.error);
  const users = await db.collection('users').find({}).toArray();
  return json(session, { ...res, roster: rosterOf(users, true) });
});
