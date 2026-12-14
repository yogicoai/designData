import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getDb } from './db.js';
import { userLabel } from '../shared/users.js';
import { dashEnabled, dashCheck, RECHECK_MS } from './dash.js';

export { TEMP_PASSWORD, hashPassword, verifyPassword, passwordProblem } from './password.js';

/* 접속자 구분 (2026-12-01 — 개인 계정 로그인으로 바꿈)
   - 본사 직원마다 계정(users): 이메일(Flow 에 쓰는 것) + 비밀번호. 처음엔 임시 비밀번호, 첫 로그인 때 새로 정함.
   - users.staff 가 '디자인'·'VMD'·'개발' 이면 담당 팀(예전 '디자인팀 PIN' 권한) — 처리·결과물·삭제·계정 관리.
   - drq_s 쿠키 = 계정 id · 만료 · 비밀번호 버전 · 서명. 비밀번호를 바꾸거나 초기화하면 예전 쿠키는 모두 무효. */

const COOKIE = 'drq_s';
const AGE = 60 * 60 * 24 * 90; // 90일 — 설치한 앱에서 자주 다시 로그인하지 않게
const RENEW_UNDER = 60 * 60 * 24 * 60; // 남은 기간이 60일 아래로 내려가면 응답마다 새로 발급

const secret = () => process.env.SESSION_SECRET || 'drq-dev-secret-change-me';
const sign = (v) => crypto.createHmac('sha256', secret()).update(v).digest('base64url');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/* 비밀번호 버전 — 비밀번호가 바뀌면 같이 바뀌어서 예전 로그인 쿠키가 끊김 */
// dash 로그인이면 dash 가 준 ver 도 섞는다 — dash 에서 비밀번호를 바꾸거나 막으면 이 값이 지워져 쿠키가 끊긴다
const verOf = (u) => crypto.createHash('sha256').update(String(u.pwHash || '') + '|' + String(u.pwAt || '') + '|' + String(u.dashVer || '')).digest('base64url').slice(0, 10);

function makeToken(u) {
  const exp = Math.floor(Date.now() / 1000) + AGE;
  const body = `${u._id}.${exp}.${verOf(u)}`;
  return `${body}.${sign('s:' + body)}`;
}
function readToken(t) {
  const parts = String(t || '').split('.');
  if (parts.length !== 4) return null;
  const [uid, exp, ver, sig] = parts;
  if (!/^p[a-f0-9]{16}$/.test(uid) || !same(sign(`s:${uid}.${exp}.${ver}`), sig)) return null;
  const left = Number(exp) - Date.now() / 1000;
  if (!(left > 0)) return null;
  return { uid, ver, left };
}

const cookieOpts = (maxAge) => ({ httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge });

export function setLoginCookie(res, u) {
  res.cookies.set(COOKIE, makeToken(u), cookieOpts(AGE));
  return res;
}
export function clearLoginCookie(res) {
  res.cookies.set(COOKIE, '', cookieOpts(0));
  // 예전 방식 쿠키도 정리
  res.cookies.set('drq_team', '', cookieOpts(0));
  return res;
}

class AuthError extends Error {
  constructor(code) { super(code); this.code = code; }
}

/* 지금 로그인한 사람.
   opts.optional — 로그인 안 했으면 user:null 로 돌려줌(오류 아님)
   opts.allowTmp — 임시 비밀번호 상태여도 통과(비밀번호 바꾸기·첫 화면 상태용) */
export async function getSession(opts = {}) {
  const jar = await cookies();
  const tok = readToken(jar.get(COOKIE)?.value);
  let user = null;
  if (tok) {
    const db = await getDb();
    const u = await db.collection('users').findOne({ _id: tok.uid });
    const can = dashEnabled() ? !!u?.dashVer : !!u?.pwHash;
    if (can && same(verOf(u), tok.ver)) user = u;
    // dash 계정 — 1분마다 dash 에 다시 묻는다. 끊으라면 dashVer 를 지워 모든 기기 로그인을 끊는다. 못 물으면 그대로 둔다.
    if (user && dashEnabled() && Date.now() - new Date(user.dashCheckedAt || 0).getTime() > RECHECK_MS) {
      const valid = await dashCheck(user.email || '', user.dashVer);
      if (valid === false) {
        await db.collection('users').updateOne({ _id: user._id }, { $unset: { dashVer: '' } });
        user = null;
      } else if (valid === true) {
        await db.collection('users').updateOne({ _id: user._id }, { $set: { dashCheckedAt: new Date().toISOString() } });
      }
    }
  }
  if (!user) {
    if (opts.optional) return { user: null, uid: '', isAdmin: false, staff: '' };
    throw new AuthError('login');
  }
  if (user.tmp && !dashEnabled() && !opts.allowTmp) throw new AuthError('pw_change');
  return {
    user,
    uid: user._id,
    label: userLabel(user),
    staff: user.staff || '',
    isAdmin: !!user.staff, // 담당 팀(디자인·VMD·개발) = 예전 '디자인팀(편집자)' 권한
    renew: tok.left < RENEW_UNDER,
  };
}

/* 응답 — 로그인 기간이 얼마 안 남았으면 쿠키를 새로 발급해 계속 로그인돼 있게 */
export function withSession(session, res) {
  if (session?.renew && session.user) setLoginCookie(res, session.user);
  return res;
}

export function json(session, data, init) {
  return withSession(session, NextResponse.json(data, init));
}

export function fail(code, message, status = 400) {
  return NextResponse.json({ code, message }, { status });
}

/* 라우트 공통 오류 처리 */
export function handle(fn) {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e?.code === 'login') return fail('login', '로그인이 필요해요.', 401);
      if (e?.code === 'pw_change') return fail('pw_change', '처음 로그인했어요. 새 비밀번호를 먼저 정해 주세요.', 403);
      if (e?.code === 'no_db') return fail('no_db', 'DB 연결 정보가 없어요. .env.local 의 MONGODB_URI 를 확인해 주세요.', 503);
      console.error('[api]', req.method, req.nextUrl?.pathname, e);
      return fail('server', '서버에서 처리하지 못했어요. 잠시 후 다시 시도해 주세요.', 500);
    }
  };
}

/* 로그인 시도 제한 (DB 기록이라 서버 여러 대여도 통함)
   - 같은 이메일로 10분 안에 10번 틀리면 그 이메일은 10분 동안 막음
   - 같은 곳(IP)은 40번 — 사무실 전체가 같은 IP 로 나가서, 낮게 잡으면 첫날 한꺼번에 막힐 수 있음
   성공하면 그 이메일 기록만 지움(IP 기록은 남김 — 내 계정 로그인으로 남의 계정 시도 횟수를 지우지 못하게) */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_EMAIL = 10;
const MAX_IP = 40;
export const clientIp = (req) => (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'local';
export async function loginBlocked(db, ip, email) {
  const since = new Date(Date.now() - WINDOW_MS);
  const col = db.collection('login_fails');
  const [a, b] = await Promise.all([
    col.countDocuments({ ip, at: { $gte: since } }),
    email ? col.countDocuments({ email, at: { $gte: since } }) : 0,
  ]);
  return { blocked: a >= MAX_IP || b >= MAX_EMAIL, left: Math.min(MAX_IP - a, MAX_EMAIL - b) };
}
export const recordLoginFail = (db, ip, email) => db.collection('login_fails').insertOne({ ip, email, at: new Date() });
export const clearLoginFails = (db, email) => db.collection('login_fails').deleteMany({ email });
