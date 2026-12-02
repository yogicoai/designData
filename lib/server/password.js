/* 비밀번호 — 서버 라우트와 명령줄 스크립트(scripts/users.mjs)가 같이 씀 (next 를 불러오지 않음) */
import crypto from 'node:crypto';
import { promisify } from 'node:util';

/* 처음 만들거나 초기화한 계정의 비밀번호 (사용자 지정 2026-12-01: 1234). 첫 로그인 때 새로 정하게 함 */
export const TEMP_PASSWORD = () => process.env.TEMP_PASSWORD || '1234';

const scrypt = promisify(crypto.scrypt);
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = await scrypt(String(pw), salt, 32);
  return `s1$${salt.toString('base64url')}$${Buffer.from(h).toString('base64url')}`;
}

export async function verifyPassword(pw, stored) {
  const [v, salt, hash] = String(stored || '').split('$');
  if (v !== 's1' || !salt || !hash) return false;
  const h = Buffer.from(await scrypt(String(pw ?? ''), Buffer.from(salt, 'base64url'), 32)).toString('base64url');
  return same(h, hash);
}

/* 새 비밀번호 규칙 — 너무 까다롭지 않게: 6자 이상, 임시 비밀번호와 다르게 */
export function passwordProblem(pw) {
  const s = String(pw || '');
  if (s.length < 6) return '비밀번호는 6자 이상으로 정해 주세요.';
  if (s.length > 100) return '비밀번호가 너무 길어요.';
  if (s === TEMP_PASSWORD()) return '임시 비밀번호와 다른 비밀번호로 정해 주세요.';
  if (/^(.)\1+$/.test(s)) return '같은 글자만 반복하지 말아 주세요.';
  return '';
}
