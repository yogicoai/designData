import { getDb } from '@/lib/server/db';
import { dashEnabled } from '@/lib/server/dash';
import { getSession, json, handle, fail, TEMP_PASSWORD } from '@/lib/server/auth';
import { publicRequest } from '@/lib/server/requests';
import { rosterOf } from '@/lib/server/users';
import { after } from 'next/server';
import { vapidPublic, remindDue } from '@/lib/server/push';
import { myNotices, noticeRev } from '@/lib/server/notices';
import { store } from '@/lib/server/storage';
import { aiEnabled } from '@/lib/server/ai';
import { canReport } from '@/lib/server/report';
import { teamColorsDoc } from '@/lib/server/colors';
import { normColor, ownsColor } from '@/lib/shared/colors';

export const dynamic = 'force-dynamic';

/* 화면 전체 상태 한 번에. ?rev= 가 같으면 바뀐 것 없음만 알려줌 (15초 폴링용).
   로그인 안 했으면 401 → 화면이 로그인 창으로. 임시 비밀번호 상태면 mustChange 만 알려 주고 데이터는 주지 않음 */
export const GET = handle(async (req) => {
  const session = await getSession({ optional: true, allowTmp: true });
  if (!session.user) return fail('login', '로그인이 필요해요.', 401);
  const u = session.user;
  const me = {
    uid: session.uid,
    name: u.name, title: u.title, dept: u.dept, email: u.email || '', label: session.label,
    staff: session.staff,
    isAdmin: session.isAdmin,
    storage: store().kind,
    dash: dashEnabled(), // 대시보드 비밀번호로 로그인 — 비밀번호 바꾸기 · 초기화 버튼 숨김
    vapid: vapidPublic(),
    ai: aiEnabled(), // 간단 요청 'AI로 정리하기' 버튼
    site: process.env.SITE_URL || '', // Flow 에 붙일 요청 링크의 주소 (비우면 지금 연 주소)
    report: canReport(session), // 리포트 버튼 (담당 팀 · 마스터 · 임원)
    color: ownsColor(session.staff) ? normColor(u.color) : '', // 내 대표 색 (12-07, 담당 팀만 · 마스터 빼고 — 안 골랐으면 팀 색)
    ...(session.isAdmin ? { tempPw: TEMP_PASSWORD() } : {}), // 계정 관리 화면 안내용
  };
  if (u.tmp) return json(session, { rev: '', me, mustChange: true });

  const db = await getDb();
  after(() => remindDue(db).catch((e) => console.error('[push] 다시 알림', e?.message))); // 확인 안 한 알림 30분마다 다시 (12-11)
  const [lastReq, nReq, lastRev, nRev, lastUser, nUser, nRevMine, colors] = await Promise.all([
    db.collection('requests').find({}, { projection: { updatedAt: 1 } }).sort({ updatedAt: -1 }).limit(1).next(),
    db.collection('requests').countDocuments({}),
    db.collection('reviews').find({}, { projection: { updatedAt: 1 } }).sort({ updatedAt: -1 }).limit(1).next(),
    db.collection('reviews').countDocuments({}),
    db.collection('users').find({}, { projection: { updatedAt: 1 } }).sort({ updatedAt: -1 }).limit(1).next(),
    db.collection('users').countDocuments({}),
    noticeRev(db, session.uid), // 내 알림함이 바뀌면(새 알림 · 확인) 다시 받음
    teamColorsDoc(db), // 팀 색 (12-07 — 담당 팀이 바꾸면 모두 다시 받음)
  ]);
  const rev = [lastReq?.updatedAt || '', nReq, lastRev?.updatedAt || '', nRev, lastUser?.updatedAt || '', nUser, nRevMine, colors.at, session.uid, session.staff || '-'].join('|');
  if (req.nextUrl.searchParams.get('rev') === rev) return json(session, { rev, me, unchanged: true });

  const [requests, reviews, users, notices] = await Promise.all([
    db.collection('requests').find({}).toArray(),
    db.collection('reviews').find({}).toArray(),
    db.collection('users').find({}).toArray(),
    myNotices(db, session.uid),
  ]);
  return json(session, {
    rev,
    me,
    requests: requests.map((r) => publicRequest(r, session.uid, session.isAdmin)),
    reviews: Object.fromEntries(reviews.map(({ _id, ...rv }) => [_id, rv])),
    roster: rosterOf(users, session.isAdmin),
    teamColors: colors.teams, // 바꾼 팀 색만 (나머지는 기본 색)
    notices,
  });
});
