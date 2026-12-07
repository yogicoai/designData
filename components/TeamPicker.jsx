'use client';
/* 요청할 팀 고르기 — 두 팀까지 (12-02 사용자: "개발 디자인 협업 업무를 부탁할 수도 있으니 두 명까지").
   먼저 고른 팀 = 주 담당(요청서 양식 · 일정 색 · 기본 담당자), 두 번째 = 함께하는 팀(알림 · 내 업무에 같이 보임).
   고른 팀을 다시 누르면 빠짐 */
import { TEAMS, MAX_TEAMS, teamColor } from '@/lib/shared/constants';
import { solidOn } from '@/lib/shared/colors';

export default function TeamPicker({ id, value, onChange, roster, toast }) {
  const toggle = (k) => {
    if (value.includes(k)) { onChange(value.filter((x) => x !== k)); return; }
    if (value.length >= MAX_TEAMS) { toast?.(`${MAX_TEAMS}팀까지 고를 수 있어요. 바꾸려면 고른 팀을 한 번 더 눌러 빼 주세요.`); return; }
    onChange([...value, k]);
  };
  return (
    <div className="q-teams" id={id} role="group" aria-label={`요청할 팀 (${MAX_TEAMS}팀까지)`} tabIndex={-1}>
      {TEAMS.map((t) => {
        const p = roster.find((x) => x.name === t.person);
        const i = value.indexOf(t.k);
        return (
          <button key={t.k} type="button" role="checkbox" aria-checked={i >= 0} style={{ '--tc': teamColor(t.k), '--tcs': solidOn(teamColor(t.k), 4.5) }} onClick={() => toggle(t.k)}>
            <b>{t.k}{i >= 0 && value.length > 1 && <em className="q-role">{i === 0 ? '주 담당' : '함께'}</em>}</b>
            <small>{`${t.person}${p ? ' ' + p.title : ''}`}</small>
            <small className="q-what">{t.what}</small>
          </button>
        );
      })}
    </div>
  );
}
