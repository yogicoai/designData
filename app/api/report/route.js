import { getDb } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { buildReport, canReport } from '@/lib/server/report';
import { kstToday } from '@/lib/shared/dates';

/* 리포트 — 담당 팀(디자인 · VMD · 개발 · 마스터) · 임원만 (12-02 사용자) */
export const GET = handle(async () => {
  const session = await getSession();
  if (!canReport(session)) return fail('forbidden', '리포트는 담당 팀 · 임원 계정만 볼 수 있어요.', 403);
  const db = await getDb();
  const items = await buildReport(db);
  return json(session, { items, today: kstToday() });
});
