'use client';
/* 내 업무 — 담당 팀(디자인 · VMD · 개발)만 보이는 화면 (2026-12-04 피드백)
   - 우리 팀에 온 요청만. 협업 요청은 함께하는 팀에도 보임. 마스터는 모든 팀(팀을 골라 볼 수 있음)
   - 상태 5칸(요청 · 진행 · 검토 · 완료 · 보류 — 12-09 '예정' 없앰)이 곧 거르개: 누르면 그 상태만, 다시 누르면 전체
   - 아무것도 안 고르면 '지금 할 일' = 요청 → 진행 → 검토 순서로 묶어 보임 */
import { useState } from 'react';
import { Icon, stageVars } from './ui';
import RequestRow, { RowHead } from './RequestRow';
import { STAGES, TEAMS, stageGroup, teamColor } from '@/lib/shared/constants';
import { isOpenStatus, statusOf, stageOf, liveOf, startOf, assigneeOf } from '@/lib/shared/model';
import { isSplit, trackR, trackRv } from '@/lib/shared/track';

/* 협업 요청(팀마다 따로 · 12-10)은 우리 팀 쪽 상태 · 일정 · 담당으로 묶음 — 디자인이 끝났어도 개발 담당에겐 '진행' */
const ownView = (x, t) => {
  if (!t || !isSplit(x.r) || !(x.teams || []).includes(t)) return x;
  const r = trackR(x.r, t), rv = trackRv(x.r, x.rv, t);
  return { ...x, s: statusOf(r, rv), st: stageOf(r, rv), live: liveOf(r, rv) || x.live, start: startOf(r, rv), who: assigneeOf(r, rv) };
};

/* 나에게 온 업무: 우리 팀이 받은 요청(함께하는 팀 포함) + 담당자가 나인 요청. 마스터는 전부 */
export const toMe = (x, me) => me.staff === '전체' || (x.teams || []).includes(me.staff) || (!!x.who && x.who === me.name);
/* 탭 숫자 = 끝나지 않은 업무 (보류 빼고) */
export const isTodo = (x) => isOpenStatus(x.s) && x.s !== 'hold';

const byLive = (a, b) => (a.live || '9').localeCompare(b.live || '9');
const byRecent = (a, b) => (b.r.updatedAt || b.r.createdAt || '').localeCompare(a.r.updatedAt || a.r.createdAt || '');

export default function MyWorkView({ rows, me, loaded, onOpen }) {
  const [pick, setPick] = useState(''); // '' = 지금 할 일(끝나지 않은 것)
  const [team, setTeam] = useState(''); // 마스터만 고름
  const mine = rows.filter((x) => toMe(x, me) && (!team || (x.teams || []).includes(team))).map((x) => ownView(x, team || (me.staff !== '전체' ? me.staff : '')));
  const groups = STAGES.map((s) => ({ ...s, list: mine.filter((x) => stageGroup(x.st) === s.k).sort(s.k === 'done' || s.k === 'hold' ? byRecent : byLive) }));
  const shown = groups.filter((g) => (pick ? g.k === pick : g.k !== 'done' && g.k !== 'hold')).filter((g) => g.list.length);
  const rest = groups.filter((g) => !pick && (g.k === 'done' || g.k === 'hold') && g.list.length);

  return (
    <section className="mywork">
      {me.staff === '전체' && (
        <div className="mw-teams fchips" role="group" aria-label="팀">
          {[['', '모든 팀'], ...TEAMS.map((t) => [t.k, t.k])].map(([k, l]) => (
            <button key={k || 'all'} type="button" aria-pressed={team === k} onClick={() => setTeam(k)}>{k && <i className="tdot" style={{ '--c': teamColor(k) }} />}{l}</button>
          ))}
        </div>
      )}
      <div className="mw-stages" role="group" aria-label="상태별로 보기">
        {groups.map((g) => (
          <button key={g.k} type="button" className={'mw-st' + (g.list.length ? '' : ' zero')} style={stageVars(g.k)} aria-pressed={pick === g.k} title={g.desc} onClick={() => setPick(pick === g.k ? '' : g.k)}>
            <span className="k"><Icon name={g.icon} size={16} />{g.label}</span>
            <b className="mono">{g.list.length}</b>
          </button>
        ))}
      </div>

      {!shown.length ? (
        <div className="rows">
          <div className="empty">
            <Icon name="check" size={28} cls="hero" />
            <b>{!loaded ? '불러오는 중이에요' : pick ? `‘${STAGES.find((s) => s.k === pick).label}’ 상태인 업무가 없어요` : '지금 할 일이 없어요'}</b>
            {loaded && (pick ? '위에서 다른 상태를 눌러 보세요.' : '새 요청이 오면 알림으로 알려 드려요.')}
          </div>
        </div>
      ) : shown.map((g) => (
        <section key={g.k} className="mw-group" style={stageVars(g.k)} aria-label={`${g.label} ${g.list.length}건`}>
          <h3><Icon name={g.icon} size={18} />{g.label}<span className="mono">{g.list.length}</span><small>{g.desc}</small></h3>
          <div className="rows">
            <RowHead list={g.list} />
            {g.list.map((x) => <RequestRow key={x.r.id} x={x} onOpen={onOpen} />)}
          </div>
        </section>
      ))}
      {rest.length > 0 && (
        <p className="gnote mw-rest">
          {rest.map((g) => <button key={g.k} type="button" className="linkbtn" onClick={() => setPick(g.k)}>{`${g.label} ${g.list.length}건 보기`}</button>)}
        </p>
      )}
    </section>
  );
}
