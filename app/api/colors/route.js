import { getDb } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { teamColorsDoc } from '@/lib/server/colors';
import { TEAM_MAP } from '@/lib/shared/constants';
import { normColor, ownsColor, fullTeamColors, blockForPerson, blockForTeam } from '@/lib/shared/colors';

/* 일정표 색 (12-07, 담당 팀만)
   { mine: '#…' | '' }            내 대표 색 ('' = 팀 색 그대로)
   { team: '디자인', color: '#…' | '' }  팀 색 ('' = 기본 색으로)
   한 색은 한 사람 · 한 팀만 — 이미 쓰는 색이면 409 와 누가 쓰는지 */
export const PUT = handle(async (req) => {
  const session = await getSession();
  if (!session.isAdmin) return fail('forbidden', '담당 팀(디자인 · VMD · 개발) 계정만 색을 바꿀 수 있어요.', 403);
  const body = await req.json().catch(() => ({}));
  const db = await getDb();
  const now = new Date().toISOString();
  const users = await db.collection('users').find({}, { projection: { name: 1, title: 1, staff: 1, color: 1 } }).toArray();
  const people = users.map((u) => ({ id: u._id, name: u.name, title: u.title, staff: u.staff || '', color: ownsColor(u.staff) ? normColor(u.color) : '' }));
  const { teams: saved } = await teamColorsDoc(db);
  const teams = fullTeamColors(saved);

  if ('mine' in body) {
    if (!ownsColor(session.staff)) return fail('forbidden', '마스터 계정은 대표 색이 없어요. 팀 색만 바꿀 수 있어요.', 403); // 12-08
    const c = normColor(body.mine);
    if (body.mine && !c) return fail('invalid', '고를 수 있는 색이 아니에요.');
    if (c) {
      const b = blockForPerson(c, { id: session.uid, staff: session.staff }, teams, people);
      if (b) return fail('taken', `${b.why}. 다른 색을 골라 주세요.`, 409);
    }
    await db.collection('users').updateOne({ _id: session.uid }, c ? { $set: { color: c, updatedAt: now } } : { $set: { updatedAt: now }, $unset: { color: '' } });
    return json(session, { ok: true, color: c });
  }

  if (typeof body.team === 'string') {
    const k = body.team;
    if (!TEAM_MAP[k]) return fail('invalid', '팀을 찾을 수 없어요.');
    const c = normColor(body.color);
    if (body.color && !c) return fail('invalid', '고를 수 있는 색이 아니에요.');
    const target = c || TEAM_MAP[k].color; // 비우면 기본 색
    const b = blockForTeam(k, target, teams, people);
    if (b) return fail('taken', `${b.why}. 다른 색을 골라 주세요.`, 409);
    const keep = c && c !== TEAM_MAP[k].color;
    await db.collection('settings').updateOne(
      { _id: 'colors' },
      keep ? { $set: { [`teams.${k}`]: c, updatedAt: now, by: session.uid } } : { $set: { updatedAt: now, by: session.uid }, $unset: { [`teams.${k}`]: '' } },
      { upsert: true },
    );
    return json(session, { ok: true, color: target });
  }

  return fail('invalid', '바꿀 색을 알려 주세요.');
});
