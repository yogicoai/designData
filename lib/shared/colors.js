/* 일정표 색 (2026-12-07, 사용자: "디자인팀은 각자 본인의 대표 컬러 — 내가 지정해 주는 게 아니라 본인 일정에 맞게 ·
   나머지는 팀별로 우리 쪽에서 넣을 수 있게, 그래야 분리가 될 듯")
   - 내 대표 색: 담당 팀 계정마다 직접 고름(users.color) → 일정표 막대(내가 담당인 요청) · 이름 동그라미. 안 고르면 팀 색.
   - 팀 색: 디자인 · VMD · 개발 — 담당 팀 누구나 바꿈(settings 'colors'.teams). 바꾸지 않은 팀은 TEAMS 의 기본 색.
   고를 수 있는 색은 PALETTE 16개 (12-07 처음 8개 → 사용자 "더 다양하게, 저것보다 더 많이" 로 16개) — 빨강(촉박 · 지남 · 삭제) · 주황(검토) · 노랑(12-09 까지 '예정' 색)은
   뜻이 있는 색이라 빼고, 그 사이 색 · 진한 색 · 연한 색으로 채움. 일반 시야 거리(OKLab ΔE) 8.2 이상 · 빨강 · 주황 · 노랑과 12 이상 떨어짐.
   막대엔 담당자 이름이 늘 같이 찍혀서 비슷한 색(색약 포함)도 이름으로 구분됨. 밝은 색(민트 · 연두 · 연보라 · 분홍)도 글자가 읽히게
   팀 색 글자는 '색 52% + #191F28'(desk.css), 흰 글자를 올리는 바탕은 solidOn() 으로 필요한 만큼만 진하게.
   한 색은 한 사람(또는 한 팀)만 — 다른 사람이 고른 색 · 다른 팀 색은 못 고름(서버도 같은 규칙으로 막음) */
import { TEAMS, teamColor } from './constants.js';
import { josa } from './josa.js';

/* 대표 색을 가질 수 있는 계정 = 담당 팀(디자인 · VMD · 개발). 마스터('전체')는 업무를 맡지 않아서 뺌 —
   12-08 동료: "일정표에 뜨는 '마스터'는 뭔가요? 필요 없으면 숨김" (관리자 계정이 시험 삼아 고른 색이 범례에 사람처럼 떴음).
   DB 에 예전에 고른 값이 남아 있어도 화면 · 서버 모두 이 함수로 걸러서 안 씀 */
export const ownsColor = (staff) => !!staff && staff !== '전체';

/* 창에 8개씩 두 줄 — 위: 파랑 · 보라 쪽, 아래: 초록 · 갈색 · 분홍 쪽 */
export const PALETTE = [
  { c: '#3FA6D3', n: '하늘' },
  { c: '#4FC3C9', n: '민트' },
  { c: '#0D7F8C', n: '청록' },
  { c: '#2563C9', n: '파랑' },
  { c: '#2E3D99', n: '남색' },
  { c: '#A58BE8', n: '연보라' },
  { c: '#8262D9', n: '보라' },
  { c: '#6B2FA0', n: '진보라' },
  { c: '#7BA428', n: '연두' },
  { c: '#22A05B', n: '초록' },
  { c: '#2E6B3F', n: '진초록' },
  { c: '#7D7A3A', n: '올리브' },
  { c: '#8C5A3C', n: '갈색' },
  { c: '#DE6FB0', n: '분홍' },
  { c: '#A0309A', n: '자주' },
  { c: '#3F4A5A', n: '먹색' },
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

/* 흰 글자를 올리는 바탕(날짜 배지 · '주 담당' 표) — 흰 글자 대비가 min 이 될 때까지만 #191F28 을 섞음 (진한 색은 그대로) */
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lumOf = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
export function solidOn(c, min = 4.5) {
  if (!/^#[0-9a-f]{6}$/i.test(c || '')) return c;
  const A = rgb(c), D = [25, 31, 40];
  for (let q = 1; q >= 0.4; q -= 0.02) {
    const m = A.map((v, i) => Math.round(v * q + D[i] * (1 - q)));
    if (1.05 / (lumOf(m) + 0.05) >= min) return '#' + m.map((v) => v.toString(16).padStart(2, '0')).join('');
  }
  return '#191F28';
}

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
  PEOPLE = (roster || []).filter((p) => ownsColor(p.staff) && normColor(p.color));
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
