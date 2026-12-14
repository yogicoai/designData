/* 계정(users) — 본사 직원 명단 겸 로그인 계정 (예전 roster 를 대신함, 2026-12-01)
   { _id: 'p…'(16자리), name, title, dept(요청 부서), email?(소문자, 없으면 로그인 불가), staff('' | 디자인 | VMD | 개발),
     color?(일정표 대표 색 — 담당 팀이 직접 고름, 12-07), pwHash, tmp(임시 비밀번호 상태), pwAt, createdAt, updatedAt, lastLoginAt } */
import crypto from 'node:crypto';
import { DEPTS } from '../shared/constants.js';
import { normColor, ownsColor } from '../shared/colors.js';
import { userLabel, STAFF_ALL, MASTER, EMAIL_RE, normEmail } from '../shared/users.js';
import { hashPassword, TEMP_PASSWORD } from './password.js';

export const newUserId = () => 'p' + crypto.randomBytes(8).toString('hex');

/* 화면으로 보내는 명단 — 요청서의 요청자 고르기에 씀 (team = 부서: 예전 명단과 같은 이름).
   이메일·로그인 상태는 담당 팀에게만 */
export function rosterOf(users, isAdmin) {
  return users
    .slice()
    .sort((a, b) => DEPTS.indexOf(a.dept) - DEPTS.indexOf(b.dept) || (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name, 'ko'))
    .map((u) => ({
      id: u._id, name: u.name, title: u.title, team: u.dept, staff: u.staff || '', login: !!(u.email && (u.pwHash || u.dashVer)), // login = 로그인할 수 있는 계정(소식 태그 대상)
      ...(ownsColor(u.staff) && normColor(u.color) ? { color: normColor(u.color) } : {}), // 일정표 대표 색 (담당 팀이 고른 것만 · 마스터 빼고)
      ...(isAdmin ? { email: u.email || '', tmp: !!u.tmp, hasPw: !!u.pwHash, lastLoginAt: u.lastLoginAt || '' } : {}),
    }));
}

/* 계정 명단 저장(담당 팀) — 받은 목록 그대로 맞춤: id 있는 줄은 고치고, 없는 줄은 새로 만들고(임시 비밀번호), 빠진 사람은 지움 */
export function cleanPeople(list) {
  if (!Array.isArray(list) || list.length > 500) return { error: '명단 형식이 올바르지 않아요.' };
  const out = [];
  const seen = new Set();
  for (const [i, p] of list.entries()) {
    const row = {
      id: /^p[a-f0-9]{16}$/.test(p?.id || '') ? p.id : '',
      name: String(p?.name || '').trim().slice(0, 30),
      title: String(p?.title || '').trim().slice(0, 20),
      dept: String(p?.dept ?? p?.team ?? ''),
      email: normEmail(p?.email).slice(0, 120),
      staff: STAFF_ALL.includes(p?.staff) ? p.staff : '',
      order: i,
    };
    const where = `${i + 1}번째 줄${row.name ? `(${row.name})` : ''}`;
    if (!row.name || !row.title) return { error: `${where}: 이름과 직급을 적어 주세요.` };
    if (!DEPTS.includes(row.dept)) return { error: `${where}: 부서를 골라 주세요.` };
    if (row.email && !EMAIL_RE.test(row.email)) return { error: `${where}: 이메일(아이디) 형식이 맞지 않아요.` };
    if (row.email && seen.has(row.email)) return { error: `${where}: 같은 이메일(${row.email})이 두 번 들어 있어요.` };
    if (row.email) seen.add(row.email);
    out.push(row);
  }
  return { people: out };
}

export async function saveUsers(db, people, actorId) {
  const col = db.collection('users');
  const now = new Date().toISOString();
  const existing = await col.find({}).toArray();
  const byId = new Map(existing.map((u) => [u._id, u]));
  const keep = new Set(people.filter((p) => p.id && byId.has(p.id)).map((p) => p.id));
  if (!keep.has(actorId)) return { error: '내 계정은 지울 수 없어요.' };
  const me = people.find((p) => p.id === actorId);
  if (!me.staff) return { error: '내 계정의 담당 팀은 뺄 수 없어요. 다른 담당자가 바꿔 주세요.' };
  if (!me.email) return { error: '내 계정의 이메일은 비울 수 없어요.' };

  // 지울 사람 먼저(이메일을 다른 줄로 옮기는 경우 겹치지 않게)
  const gone = existing.filter((u) => !keep.has(u._id)).map((u) => u._id);
  if (gone.length) {
    await col.deleteMany({ _id: { $in: gone } });
    await db.collection('push_subs').deleteMany({ uid: { $in: gone } });
    // 지운 사람의 요청은 주인 없음으로 — 같은 부서·이름으로 다시 만들면 아래 linkOwners 가 다시 이어 줌
    await db.collection('requests').updateMany({ ownerId: { $in: gone } }, { $unset: { ownerId: '' } });
  }
  // 이메일을 서로 바꾸는 경우를 위해 바뀌는 줄의 이메일을 잠깐 비움
  const changing = people.filter((p) => p.id && byId.has(p.id) && (byId.get(p.id).email || '') !== p.email).map((p) => p.id);
  if (changing.length) await col.updateMany({ _id: { $in: changing } }, { $unset: { email: '' } });

  const tempHash = await hashPassword(TEMP_PASSWORD());
  let added = 0;
  for (const p of people) {
    const base = { name: p.name, title: p.title, dept: p.dept, staff: p.staff, order: p.order, updatedAt: now };
    if (p.id && byId.has(p.id)) {
      await col.updateOne({ _id: p.id }, p.email ? { $set: { ...base, email: p.email } } : { $set: base, $unset: { email: '' } });
    } else {
      await col.insertOne({ _id: newUserId(), ...base, ...(p.email ? { email: p.email } : {}), pwHash: tempHash, tmp: true, pwAt: now, createdAt: now });
      added++;
    }
  }
  await linkOwners(db);
  return { added, removed: gone.length };
}

/* 비밀번호 초기화 → 임시 비밀번호 (그 사람의 로그인은 모두 끊김) */
export async function resetPassword(db, id) {
  const now = new Date().toISOString();
  const r = await db.collection('users').updateOne({ _id: id }, { $set: { pwHash: await hashPassword(TEMP_PASSWORD()), tmp: true, pwAt: now, updatedAt: now } });
  return r.matchedCount === 1;
}

/* 요청서의 요청자(부서 + '이름 직급') → 계정 */
export async function findPerson(db, dept, label) {
  const users = await db.collection('users').find({ dept }).toArray();
  return users.find((u) => userLabel(u) === label) || null;
}

/* 아직 주인이 정해지지 않은 요청(로그인 전에 쓴 요청 등)을 같은 부서·이름의 계정에 연결 */
export async function linkOwners(db) {
  const users = await db.collection('users').find({}, { projection: { name: 1, title: 1, dept: 1 } }).toArray();
  let n = 0;
  for (const u of users) {
    const r = await db.collection('requests').updateMany({ ownerId: { $exists: false }, dept: u.dept, name: userLabel(u) }, { $set: { ownerId: u._id } });
    n += r.modifiedCount;
  }
  return n;
}

/* 이 팀 담당 계정 id 들 (새 요청·수정 요청 알림 받는 사람) — 마스터('전체')는 모든 팀.
   team 은 팀 하나 또는 팀 목록(협업 요청 = 두 팀 모두) */
export async function staffIds(db, team) {
  const list = (Array.isArray(team) ? team : [team]).filter(Boolean);
  if (!list.length) return [];
  return (await db.collection('users').find({ staff: { $in: [...list, MASTER] } }, { projection: { _id: 1 } }).toArray()).map((u) => u._id);
}
