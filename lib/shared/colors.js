/* 일정표 색 (2026-12-07, 사용자: "디자인팀은 각자 본인의 대표 컬러 — 내가 지정해 주는 게 아니라 본인 일정에 맞게 ·
   나머지는 팀별로 우리 쪽에서 넣을 수 있게, 그래야 분리가 될 듯")
   - 내 대표 색: 담당 팀 계정마다 직접 고름(users.color) → 일정표 막대(내가 담당인 요청) · 이름 동그라미. 안 고르면 팀 색.
   - 팀 색: 디자인 · VMD · 개발 — 담당 팀 누구나 바꿈(settings 'colors'.teams). 바꾸지 않은 팀은 TEAMS 의 기본 색.
   고를 수 있는 색은 PALETTE 8개뿐 — 빨강(촉박 · 지남 · 삭제) · 주황(검토) · 노랑(예정)은 뜻이 있는 색이라 빼고,
   막대 담당자 알약 글자 대비 5.7 이상 · 일반 시야 거리(OKLab ΔE) 11.8 이상으로 골랐음. 막대엔 담당자 이름이 늘 같이 찍혀 색약도 이름으로 구분.
   한 색은 한 사람(또는 한 팀)만 — 다른 사람이 고른 색 · 다른 팀 색은 못 고름(서버도 같은 규칙으로 막음) */
import { TEAMS, teamColor } from './constants.js';
import { josa } from './josa.js';

export const PALETTE = [
  { c: '#3FA6D3', n: '하늘' },
  { c: '#2563C9', n: '파랑' },
  { c: '#2E3D99', n: '남색' },
  { c: '#0D7F8C', n: '청록' },
  { c: '#22A05B', n: '초록' },
  { c: '#8262D9', n: '보라' },
  { c: '#A0309A', n: '자주' },
  { c: '#8C5A3C', n: '갈색' },
];
const SET = new Set(PALETTE.map((p) => p.c));
export const colorName = (c) => PALETTE.find((p) => p.c === c)?.n || '';
/* 받은 값 → 팔레트 색('#RRGGBB' 대문자) 또는 '' */
export function normColor(v) {
  const s = String(v || '').trim().toUpperCase();
  return SET.has(s) ? s : '';
}
/* 저장된 팀 색 → 팔레트에 있는 것만 { 디자인: '#…' } */
export function cleanTeamColors(m) {
  const out = {};
  for (const t of TEAMS) { const c = normColor(m?.[t.k]); if (c) out[t.k] = c; }
  return out;
}
/* 바꾼 팀 색까지 합친 지금 팀 색 */
export const fullTeamColors = (m) => Object.fromEntries(TEAMS.map((t) => [t.k, normColor(m?.[t.k]) || t.color]));

const who = (p) => `${p.name} ${p.title}`.trim();

/* 내 대표 색으로 c 를 고를 수 없는 까닭 ('' = 고를 수 있음). me = { id, staff }, teams = fullTeamColors, people = [{id, name, title, staff, color}] */
export function blockForPerson(c, me, teams, people) {
  const p = people.find((x) => x.id !== me.id && x.staff && x.color === c);
  if (p) return { why: `${josa(who(p), '가')} 고른 색이에요`, short: p.name };
  const t = TEAMS.find((x) => x.k !== me.staff && teams[x.k] === c);
  if (t) return { why: `${t.k} 팀 색이에요`, short: t.k };
  return null;
}
/* 팀 k 의 색으로 c 를 고를 수 없는 까닭 — 다른 팀 색 · 다른 팀 사람의 대표 색 */
export function blockForTeam(k, c, teams, people) {
  const t = TEAMS.find((x) => x.k !== k && teams[x.k] === c);
  if (t) return { why: `${t.k} 팀 색이에요`, short: t.k };
  const p = people.find((x) => x.staff && x.staff !== k && x.color === c);
  if (p) return { why: `${josa(who(p), '가')} 고른 색이에요`, short: p.name };
  return null;
}

/* ---------- 화면에서 쓰는 사람 색 (DeskApp 이 /api/state 를 받을 때마다 setPeopleColors) ---------- */
const BY_NAME = new Map(); // '박민정' → 색 (담당 팀 계정 중 대표 색을 고른 사람)
const BY_LABEL = new Map(); // '박민정 대리' → 색
let PEOPLE = []; // [{ name, title, staff, color }] — 일정표 범례
export function setPeopleColors(roster) {
  BY_NAME.clear(); BY_LABEL.clear();
  PEOPLE = (roster || []).filter((p) => p.staff && normColor(p.color));
  for (const p of PEOPLE) {
    if (!BY_NAME.has(p.name)) BY_NAME.set(p.name, p.color);
    BY_LABEL.set(who(p), p.color);
  }
}
export const peopleWithColor = () => PEOPLE;
/* 이름(담당자 '박민정') 또는 '이름 직급' → 그 사람이 고른 대표 색, 없으면 '' */
export const colorOfName = (name) => (name ? BY_NAME.get(name) || BY_LABEL.get(name) || '' : '');
/* 일정표 막대 색 = 담당자 대표 색 > 요청 팀 색 */
export const barColorOf = (x) => colorOfName(x?.who) || teamColor(x?.team);
