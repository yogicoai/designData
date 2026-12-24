'use client';
/* 문서 보관 (담당 팀) — 라이브 날짜 기준으로 달마다 엑셀(목록) · 워드(요청서 전체)
   12-04 피드백: 날짜 기준 고르기를 없애고(늘 라이브 날짜), 팀(디자인 · VMD · 개발)으로 나눠 봄. 협업 요청은 두 팀 모두에 셈 */
import { useState } from 'react';
import { Icon, Chip } from './ui';
import { SCOPES, TEAMS, teamColor } from '@/lib/shared/constants';
import { pad, fmt, monthKey, firstOfMonth } from '@/lib/shared/dates';
import { LIVE_BY_STAFF, liveWord } from '@/lib/shared/model';
import { josa } from '@/lib/shared/josa';

export default function ArchiveView({ rows, onOpen, onExport }) {
  const [amonth, setAmonth] = useState(() => firstOfMonth());
  const [team, setTeam] = useState('');
  const [scope, setScope] = useState('done');
  const [sel, setSel] = useState(() => new Set());

  const mk = monthKey(amonth);
  const inMonth = rows.filter((x) => (x.live || (x.tbd ? x.r.requestDate : '') || '').slice(0, 7) === mk); // '작업자 지정'으로 날짜가 없는 간단 요청은 요청일 달에 (12-10)
  const inTeam = (x, t) => !t || (x.teams || []).includes(t);
  const idsFor = (k, t = team) => {
    const ok = SCOPES.find((x) => x.k === k).ok;
    return inMonth.filter((x) => ok(x.s) && inTeam(x, t)).sort((a, b) => (a.live || '').localeCompare(b.live || ''));
  };
  const list = idsFor(scope);
  const live = new Set(list.map((x) => x.r.id));
  const picked = [...sel].filter((id) => live.has(id));
  const n = picked.length;
  const moveMonth = (d) => { setAmonth(new Date(amonth.getFullYear(), amonth.getMonth() + d, 1)); setSel(new Set()); };

  const targets = () => (n ? [list.filter((x) => sel.has(x.r.id)).map((x) => x.r.id), 'sel'] : [list.map((x) => x.r.id), 'month']);
  const meta = { amonth, scope, team };
  const scopeLabel = SCOPES.find((x) => x.k === scope).label;

  return (
    <section id="view-archive">
      <div className="arch-intro"><h2>문서 보관</h2><p className="hint-long">{'달마다 요청서를 모아 엑셀(목록)이나 워드(요청서 전체)로 받아 보관해요.\n라이브 날짜가 그 달인 요청이 모여요.'}</p></div>
      <div className="arch-head">
        <div className="month-nav">
          <button type="button" className="btn" aria-label="이전 달" onClick={() => moveMonth(-1)}>‹</button>
          <h2 className="mono">{`${amonth.getFullYear()}.${pad(amonth.getMonth() + 1)}`}</h2>
          <button type="button" className="btn" aria-label="다음 달" onClick={() => moveMonth(1)}>›</button>
        </div>
        <div className="seg arch-teams" role="group" aria-label="팀">
          {[['', '모든 팀'], ...TEAMS.map((t) => [t.k, t.k])].map(([k, l]) => (
            <button key={k || 'all'} type="button" aria-pressed={String(team === k)} onClick={() => { setTeam(k); setSel(new Set()); }}>
              {k && <i className="tdot" style={{ '--c': teamColor(k) }} />}{l}<span className="mono acnt">{idsFor(scope, k).length}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="seg arch-tabs" role="tablist" aria-label="보관할 요청 종류">
        {SCOPES.map((x) => (
          <button key={x.k} type="button" role="tab" aria-selected={String(scope === x.k)} aria-pressed={String(scope === x.k)} onClick={() => { setScope(x.k); setSel(new Set()); }}>
            {x.label}<span className="mono acnt">{idsFor(x.k).length}</span>
          </button>
        ))}
      </div>
      <div className="arch-bar">
        <label className="check" style={{ margin: 0 }}>
          <input
            type="checkbox"
            checked={n > 0 && n === list.length}
            ref={(el) => { if (el) el.indeterminate = n > 0 && n < list.length; }}
            onChange={(e) => setSel(e.target.checked ? new Set(list.map((x) => x.r.id)) : new Set())}
          />{' '}
          <span>{n ? `${list.length}건 중 ${n}건 선택` : `${list.length}건`}</span>
        </label>
        <div className="arch-btns">
          <button type="button" className="btn" disabled={!list.length} onClick={() => { const [ids, k] = targets(); onExport('xlsx', ids, k, meta); }}><Icon name="layers" size={17} />{n ? `선택 ${n}건 엑셀로 받기` : '이 달 엑셀로 받기'}</button>
          <button type="button" className="btn primary" disabled={!list.length} onClick={() => { const [ids, k] = targets(); onExport('docx', ids, k, meta); }}><Icon name="doc" size={17} />{n ? `선택 ${n}건 워드로 받기` : '이 달 워드로 받기'}</button>
        </div>
      </div>
      <div className="arows">
        {!list.length ? (
          <div className="empty">
            <Icon name="folder" size={28} cls="hero" />
            <b>{`${josa(liveWord({ team }), '이')} 이 달인 ${team ? team + ' ' : ''}${scope === 'all' ? '' : scopeLabel + ' '}요청이 없어요`}</b>달이나 팀을 바꿔 보세요.
          </div>
        ) : (
          <>
            <div className="arow head"><span /><span>요청번호</span><span>프로젝트</span><span>요청자</span><span>{liveWord({ team })}</span><span>상태</span><span>담당</span><span>개별 받기</span></div>
            {list.map(({ r, st, live: lv, who, tbd }) => (
              <div className="arow" key={r.id}>
                <input type="checkbox" aria-label={`${r.title} 선택`} checked={sel.has(r.id)} onChange={(e) => {
                  const next = new Set(sel);
                  e.target.checked ? next.add(r.id) : next.delete(r.id);
                  setSel(next);
                }} />
                <span className="no">{r.no || ''}</span>
                <button type="button" className="at" onClick={() => onOpen(r.id)}>{r.title}</button>
                <span className="ad"><b>{r.name}</b><span>{r.dept}</span></span>
                <span className="mono">{tbd ? LIVE_BY_STAFF : fmt(lv)}</span>
                <span><Chip s={st} /></span>
                <span className={'who' + (who ? '' : ' none')}>{who || '미배정'}</span>
                <span className="abtns">
                  <button type="button" className="btn sm" onClick={() => onExport('docx', [r.id], 'one')}>워드</button>
                  <button type="button" className="btn sm" onClick={() => onExport('xlsx', [r.id], 'one')}>엑셀</button>
                </span>
              </div>
            ))}
          </>
        )}
      </div>
      <p className="gnote hint-long">{'엑셀에는 요청 목록 · 산출물 · 진행 기록이, 워드에는 요청서 한 건마다 내용과 진행 기록이 들어가요.\n체크한 요청이 있으면 체크한 것만 받아요.'}</p>
    </section>
  );
}
