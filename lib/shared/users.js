/* 계정(본사 직원) — 화면·서버 공용 헬퍼 */
import { TEAMS } from './constants.js';

/* 요청서·이력에 찍히는 이름: '김바르미 과장' (예전 명단의 '이름 직급' 과 같은 모양) */
export const userLabel = (u) => [u?.name, u?.title].filter(Boolean).join(' ');

/* 담당 팀 — 이 값이 있으면 처리 권한(상태·결과물·삭제·계정 관리)과 그 팀의 '새 요청·수정 요청' 알림.
   '전체' = 마스터(사용자 12-01) — 모든 팀 권한 · 모든 팀 알림 */
export const MASTER = '전체';
export const STAFF_TEAMS = TEAMS.map((t) => t.k); // 디자인 · VMD · 개발
export const STAFF_ALL = [...STAFF_TEAMS, MASTER];
export const staffLabel = (k) => (k === MASTER ? '전체 관리(마스터)' : k ? `${k} 담당` : '요청자');

/* 로그인 아이디 = 이메일(Flow 에 쓰는 것). 마스터 등은 간단한 아이디도 됨(영문 소문자·숫자 3자 이상, 예: admin) */
export const EMAIL_RE = /^([^\s@]+@[^\s@]+\.[^\s@]+|[a-z0-9][a-z0-9._-]{2,39})$/;
export const normEmail = (s) => String(s || '').trim().toLowerCase();
