/* 계정 관리 (명령줄) — 처음 계정을 만들거나, 화면에 들어갈 수 없을 때 씀. 평소엔 화면의 '계정 관리'에서.
   DB 는 .env.local 의 MONGODB_URI · MONGODB_DB (시험 DB 는 MONGODB_DB=designdesk_test 를 앞에 붙임)

   node scripts/users.mjs list                                   계정 목록
   node scripts/users.mjs from-roster                            예전 '요청자 명단'(roster)으로 계정 만들기 (이메일 없이 — 이름만)
   node scripts/users.mjs add "이승환 대리 (마케팅디자인) a@b.com 개발"   한 명 넣기/고치기 (이름·직급·부서가 같거나 이메일이 같으면 고침)
   node scripts/users.mjs import <파일.txt>                       한 줄에 한 명 (위와 같은 모양) — 여러 명
   node scripts/users.mjs reset a@b.com                          비밀번호를 임시 비밀번호로
   node scripts/users.mjs link                                   주인 없는 요청을 같은 부서·이름 계정에 연결
   node scripts/users.mjs master <아이디> <비밀번호>                마스터(전체 관리) 계정 만들기/비밀번호 지정 — 첫 화면에 들어갈 계정이 없을 때

   새로 만들거나 초기화한 계정은 임시 비밀번호(기본 1234, TEMP_PASSWORD)로 로그인 → 새 비밀번호를 정함 */
import fs from 'node:fs/promises';

try { process.loadEnvFile('.env.local'); } catch {}

const { getDb } = await import('../lib/server/db.js');
const { newUserId, linkOwners, resetPassword } = await import('../lib/server/users.js');
const { hashPassword, TEMP_PASSWORD } = await import('../lib/server/password.js');
const { DEPTS, TEAMS, ASSIGNEES } = await import('../lib/shared/constants.js');
const { userLabel, STAFF_ALL, MASTER, EMAIL_RE, normEmail } = await import('../lib/shared/users.js');

const [cmd, arg] = process.argv.slice(2);
const db = await getDb();
const col = db.collection('users');
console.log(`DB: ${db.databaseName}`);
const now = () => new Date().toISOString();

const LINE_RE = /^(\S+)\s+(\S+?)\s*\(\s*(.+?)\s*\)\s*(\S+@\S+)?\s*(디자인|VMD|개발|전체)?\s*$/;
function parse(line) {
  const m = String(line || '').trim().match(LINE_RE);
  if (!m || !DEPTS.includes(m[3])) return null;
  const email = normEmail(m[4]);
  if (email && !EMAIL_RE.test(email)) return null;
  return { name: m[1], title: m[2], dept: m[3], email, staff: STAFF_ALL.includes(m[5]) ? m[5] : '' };
}

async function upsert(p) {
  const all = await col.find({}).toArray();
  const hit = all.find((u) => (p.email && u.email === p.email) || (u.name === p.name && u.title === p.title && u.dept === p.dept));
  if (hit) {
    const set = { name: p.name, title: p.title, dept: p.dept, updatedAt: now(), ...(p.email ? { email: p.email } : {}), ...(p.staff ? { staff: p.staff } : {}) };
    await col.updateOne({ _id: hit._id }, { $set: set });
    return `고침  ${userLabel(p)} (${p.dept}) ${p.email || hit.email || '이메일 없음'}${p.staff || hit.staff ? ' · ' + (p.staff || hit.staff) + ' 담당' : ''}`;
  }
  await col.insertOne({
    _id: newUserId(), name: p.name, title: p.title, dept: p.dept, staff: p.staff, order: all.length,
    ...(p.email ? { email: p.email } : {}),
    pwHash: await hashPassword(TEMP_PASSWORD()), tmp: true, pwAt: now(), createdAt: now(), updatedAt: now(),
  });
  return `새로  ${userLabel(p)} (${p.dept}) ${p.email || '이메일 없음'}${p.staff ? ' · ' + p.staff + ' 담당' : ''}`;
}

if (cmd === 'list') {
  for (const u of await col.find({}).sort({ dept: 1, order: 1 }).toArray()) {
    console.log(`${userLabel(u).padEnd(10)} ${u.dept.padEnd(10)} ${(u.email || '(이메일 없음)').padEnd(30)} ${u.staff ? u.staff + ' 담당' : '요청자'}${u.tmp ? ' · 임시 비밀번호' : ''}${u.lastLoginAt ? ' · 마지막 로그인 ' + u.lastLoginAt.slice(0, 16) : ''}`);
  }
} else if (cmd === 'from-roster') {
  const roster = (await db.collection('roster').findOne({ _id: 'list' }))?.people || [];
  if (!roster.length) console.log('예전 명단(roster)이 비어 있어요.');
  const teamOfPerson = Object.fromEntries(TEAMS.map((t) => [t.person, t.k]));
  for (const p of roster) {
    if (!DEPTS.includes(p.team)) { console.log(`건너뜀 ${p.name} ${p.title} — 부서(${p.team})가 지금 목록에 없음`); continue; }
    // 팀 담당자(박민정·김성경·이승환)는 그 팀 담당, 그 밖의 처리 담당자(박선화)는 디자인 담당으로
    const staff = teamOfPerson[p.name] || (ASSIGNEES.includes(p.name) ? '디자인' : '');
    console.log(await upsert({ name: p.name, title: p.title, dept: p.team, email: '', staff }));
  }
  console.log(`요청 ${await linkOwners(db)}건을 계정에 연결했어요.`);
} else if (cmd === 'add') {
  const p = parse(arg);
  if (!p) { console.error('모양: "이름 직급 (부서) 이메일 [디자인|VMD|개발]" — 부서: ' + DEPTS.join(', ')); process.exit(1); }
  console.log(await upsert(p));
  console.log(`요청 ${await linkOwners(db)}건을 계정에 연결했어요.`);
} else if (cmd === 'import') {
  const lines = (await fs.readFile(arg, 'utf8')).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  for (const l of lines) {
    const p = parse(l);
    console.log(p ? await upsert(p) : `건너뜀 (모양이 맞지 않음): ${l}`);
  }
  console.log(`요청 ${await linkOwners(db)}건을 계정에 연결했어요.`);
} else if (cmd === 'reset') {
  const u = await col.findOne({ email: normEmail(arg) });
  if (!u) { console.error('그 이메일의 계정이 없어요.'); process.exit(1); }
  await resetPassword(db, u._id);
  console.log(`${userLabel(u)} — 임시 비밀번호(${TEMP_PASSWORD()})로 초기화했어요.`);
} else if (cmd === 'master') {
  // 마스터 계정 (사용자 12-01: 'admin / admin 으로 잡아 줘' — 들어가서 같이 보기용. 직원에게 열기 전에 바꿀 것)
  const id = normEmail(arg);
  const pw = process.argv[4];
  if (!id || !EMAIL_RE.test(id) || !pw) { console.error('모양: node scripts/users.mjs master <아이디> <비밀번호>'); process.exit(1); }
  const set = { email: id, staff: MASTER, pwHash: await hashPassword(pw), tmp: false, pwAt: now(), updatedAt: now() };
  const hit = await col.findOne({ email: id });
  if (hit) await col.updateOne({ _id: hit._id }, { $set: set });
  else await col.insertOne({ _id: newUserId(), name: '마스터', title: '관리자', dept: '마케팅디자인', order: -1, createdAt: now(), ...set });
  console.log(`마스터 계정 ${hit ? '고침' : '만듦'}: 아이디 ${id} · 전체 관리 권한`);
} else if (cmd === 'link') {
  console.log(`요청 ${await linkOwners(db)}건을 계정에 연결했어요.`);
} else {
  console.log('명령: list | from-roster | add "<한 줄>" | import <파일> | reset <이메일> | link');
}
process.exit(0);
