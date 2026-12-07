/* 일정표 색 저장 (12-07) — 규칙은 lib/shared/colors.js (화면과 같은 검사)
   settings { _id: 'colors', teams: { 디자인: '#…' }(바꾼 팀만), updatedAt, by } · 사람 색은 users.color (담당 팀 계정만 의미 있음) */
import { cleanTeamColors } from '../shared/colors.js';

export async function teamColorsDoc(db) {
  const d = await db.collection('settings').findOne({ _id: 'colors' });
  return { teams: cleanTeamColors(d?.teams), at: d?.updatedAt || '' };
}
