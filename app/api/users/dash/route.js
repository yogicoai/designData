import { getSession, json, fail, handle } from '@/lib/server/auth';
import { dashEnabled, dashAccounts } from '@/lib/server/dash';

/* 계정 관리 [대시보드와 맞추기] — 담당 팀만. 대시보드 직원 명단을 읽어서 화면에 줌 (저장은 화면에서 [저장]) */
export const GET = handle(async () => {
  const session = await getSession();
  if (!session.user) return fail('login', '로그인이 필요해요.', 401);
  if (!session.staff) return fail('forbidden', '담당 팀만 볼 수 있어요.', 403);
  if (!dashEnabled()) return fail('dash', '대시보드에 연결돼 있지 않아요.', 400);
  const r = await dashAccounts();
  if (!r.ok) return fail('dash', r.message, 503);
  return json(session, { accounts: r.accounts });
});
