import { getDb } from '@/lib/server/db';
import { getSession, json, fail, handle, TEMP_PASSWORD } from '@/lib/server/auth';
import { dashEnabled } from '@/lib/server/dash';
import { resetPassword } from '@/lib/server/users';

/* 비밀번호 초기화 (담당 팀) — 임시 비밀번호로 되돌리고 그 사람의 로그인은 모두 끊음. 다음 로그인 때 새 비밀번호를 정함 */
export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  if (dashEnabled()) return fail('dash', '비밀번호는 대시보드에서 바꿔요. 이 앱은 대시보드 비밀번호로 로그인해요.');
  if (!session.isAdmin) return fail('forbidden', '담당 팀 계정만 비밀번호를 초기화할 수 있어요.', 403);
  if (id === session.uid) return fail('invalid', '내 비밀번호는 오른쪽 위 메뉴의 ‘비밀번호 바꾸기’로 바꿔 주세요.');
  const db = await getDb();
  if (!(await resetPassword(db, id))) return fail('not_found', '계정을 찾을 수 없어요.', 404);
  return json(session, { ok: true, temp: TEMP_PASSWORD() });
});
