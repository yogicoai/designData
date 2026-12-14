/* 대시보드(dash) 계정으로 로그인 (2026-12-14)
   - DASH_URL · DASH_APP_TOKEN 이 둘 다 있으면 비밀번호는 dash 가 확인한다 (이 앱의 pwHash 는 쓰지 않음).
   - dash 에 계정이 있는 사람은 누구나 들어올 수 있고, 처음엔 '요청자'. 담당 팀 권한(users.staff)은 이 앱이 정한다.
   - 공용 계정(shared)은 받지 않는다 — 요청자 이름이 사람마다 나뉘어야 하므로.
   - 둘 중 하나라도 없으면(로컬 시험 등) 예전처럼 이 앱 비밀번호로 로그인한다. */

import { deptFromDash } from '@/lib/shared/constants';

const base = () => String(process.env.DASH_URL || '').replace(/\/+$/, '');
const token = () => String(process.env.DASH_APP_TOKEN || '').trim();
export const dashEnabled = () => !!(base() && token());

export const RECHECK_MS = 60 * 1000; // 로그인 뒤 1분마다 dash 에 다시 확인 (퇴사·사용 중지·비밀번호 변경 반영)

async function call(path, body) {
  const res = await fetch(base() + path, {
    method: 'POST',
    headers: { authorization: `Bearer ${token()}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

/* { ok, id, name, ver } 또는 { ok:false, status, message } */
export async function dashLogin(id, password, ip) {
  let r;
  try {
    r = await call('/api/apps/login', { id, password, ip });
  } catch {
    return { ok: false, status: 503, message: '대시보드 서버에 연결하지 못했어요. 잠시 후 다시 해 주세요.' };
  }
  const d = r.data || {};
  if (r.status === 401 && (d.code === 'app_token' || d.code === 'app_off')) {
    return { ok: false, status: 503, message: '대시보드가 이 앱을 아직 허용하지 않았어요. 관리자에게 알려 주세요.' };
  }
  if (r.status === 503 && d.code === 'app_off') {
    return { ok: false, status: 503, message: '대시보드가 이 앱을 아직 허용하지 않았어요. 관리자에게 알려 주세요.' };
  }
  if (!d.success) return { ok: false, status: r.status === 403 ? 403 : r.status >= 500 ? 503 : 401, message: d.error || '아이디 또는 비밀번호가 맞지 않아요.' };
  if (d.shared) return { ok: false, status: 403, message: '공용 계정으로는 들어올 수 없어요. 본인 대시보드 아이디(이메일)로 로그인해 주세요.' };
  return { ok: true, id: String(d.id || id).toLowerCase(), name: d.name || '', title: String(d.title || '').trim(), dept: deptFromDash(d.dept), ver: String(d.ver || '') };
}

/* true = 계속 유효 · false = 끊어야 함 · null = 지금 확인 못 함(그대로 두고 나중에 다시) */
export async function dashCheck(id, ver) {
  try {
    const r = await call('/api/apps/check', { id, ver });
    if (r.status === 200 && r.data?.success) return r.data.valid !== false;
    return null;
  } catch {
    return null;
  }
}

/* 대시보드 직원 명단 [{ id, name, title, dept, active }] — 계정 관리의 [대시보드와 맞추기] (읽기만) */
export async function dashAccounts() {
  let r;
  try {
    r = await call('/api/apps/accounts', {});
  } catch {
    return { ok: false, message: '대시보드 서버에 연결하지 못했어요.' };
  }
  if (r.status === 404) return { ok: false, message: '대시보드가 아직 명단 주기를 지원하지 않아요. 대시보드를 배포해 주세요.' };
  if (!r.data?.success) return { ok: false, message: r.data?.error || '대시보드 명단을 읽지 못했어요.' };
  return { ok: true, accounts: (r.data.accounts || []).map((a) => ({ id: String(a.id || '').toLowerCase(), name: a.name || '', title: a.title || '', dept: a.dept || '', active: a.active !== false })) };
}
