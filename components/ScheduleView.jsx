'use client';
/* 일정표 — 달력 / 타임라인. 디자인 · VMD · 개발 막대가 함께 보임
   12-07: 막대 색 = 담당자가 고른 대표 색 > 요청 팀 색 (lib/shared/colors.js — 같은 팀 사람끼리 나뉘어 보이게). 담당 팀은 범례 옆 [색 바꾸기]
   12-04 피드백: 막대 = 연한 팀 색 바탕 + 진한 글자(다른 화면과 같은 톤). 완료도 색 · 담당자 이름은 그대로 두고 ✓ 와 취소선만.
   보류 = 흰 바탕 + 팀 색 점선. 빨강 · 주황은 쓰지 않음(급한 것에만). [내 요청만] = 피드 · 요청 목록의 [내 요청]과 같은 기준(model.js isMine) */
import { useEffect, useState } from 'react';
import { Chip, Icon } from './ui';
import { TEAMS, TEAM_MAP, teamColor } from '@/lib/shared/constants';
import { barColorOf, colorOfName, peopleWithColor } from '@/lib/shared/colors';
import { isDropped, isMine, statusLabel, liveWord } from '@/lib/shared/model';
import { WD, pad, ymd, parse, fmt, todayStr, firstOfMonth } from '@/lib/shared/dates';

const barColor = barColorOf;
/* 막대에 붙이는 클래스는 cbar- 로 시작하게 — 예전 ' rv' 가 수정 요청 상자 .rv 와 이름이 겹쳐 막대가 밀렸음(12-02) */
const barCls = (x) => (x.s === 'done' ? ' cbar-fin' : x.s === 'hold' ? ' cbar-hold' : '');
/* 협업 요청: 막대는 주 팀 색, 함께하는 팀은 막대 안 '+개발' 같은 작은 글자(팀 색) */
const coTeams = (x) => (x.teams || []).slice(1);
const teamsText = (x) => (x.teams?.length ? x.teams.join(' + ') : x.team || '');
const Fin = () => <span className="cbar-ok" title="완료"><Icon name="check" size={14} /></span>;

function Calendar({ month, ids, onOpen, empty }) {
  const y = month.getFullYear(), m = month.getMonth(), today = todayStr();
  const first = new Date(y, m, 1), last = new Date(y, m + 1, 0);
  const start = new Date(y, m, 1 - first.getDay()), end = new Date(y, m + 1, 6 - last.getDay());
  const weeks = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 7)) weeks.push(new Date(d));
  let any = false;

  const weekEls = weeks.map((ws, wi) => {
    const days = [...Array(7)].map((_, i) => new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + i));
    const dstr = days.map(ymd), wsS = dstr[0], weS = dstr[6];
    const evs = ids.map((x) => { let s = x.start || x.live, e = x.live; if (s > e) s = e; return { x, s, e }; })
      .filter((v) => v.s <= weS && v.e >= wsS)
      .sort((a, b) => a.s.localeCompare(b.s) || b.e.localeCompare(a.e));
    const lanes = [], placed = [];
    for (const ev of evs) {
      const sc = ev.s < wsS ? 0 : dstr.indexOf(ev.s), ec = ev.e > weS ? 6 : dstr.indexOf(ev.e);
      let L = lanes.findIndex((v) => v < sc);
      if (L < 0) { L = lanes.length; lanes.push(-1); }
      lanes[L] = ec;
      placed.push({ ...ev, sc, ec, L });
    }
    if (placed.length) any = true;
    return { days, dstr, wsS, weS, placed, lanes: Math.max(lanes.length, 2), wi };
  });

  return (
    <div className="cal">
      <div className="cal-head">{WD.map((w) => <span key={w}>{w}</span>)}</div>
      {weekEls.map(({ days, dstr, wsS, weS, placed, lanes, wi }) => (
        <div key={wi} className="cal-week" style={{ gridTemplateRows: `26px repeat(${lanes},24px) minmax(8px,1fr)` }}>
          {days.map((d, i) => (
            <div key={i} className={'cal-day' + (d.getMonth() !== m ? ' out' : '') + (dstr[i] === today ? ' today' : '') + (i === 0 ? ' sun' : '') + (i === 6 ? ' sat c7' : '')} style={{ gridColumn: i + 1 }}>
              <span className="n">{d.getDate()}</span>
            </div>
          ))}
          {placed.map((p) => {
            const { r, s, st, draft, who } = p.x;
            const dr = draft;
            const showDm = dr && dr >= p.s && dr <= p.e && dr >= wsS && dr <= weS;
            const dc = showDm ? dstr.indexOf(dr) : 0;
            const at = (c) => `${(((c - p.sc + 0.5) / (p.ec - p.sc + 1)) * 100).toFixed(1)}%`;
            return (
              <button
                key={r.id}
                type="button"
                className={'cbar' + (p.s < wsS ? ' cl' : '') + (p.e > weS ? ' cr' : ' cbar-end') + barCls(p.x)}
                style={{ '--c': barColor(p.x), gridColumn: `${p.sc + 1} / ${p.ec + 2}`, gridRow: p.L + 2 }}
                title={`${teamsText(p.x) ? '[' + teamsText(p.x) + '] ' : ''}${r.title} · ${fmt(p.s)} ~ ${fmt(p.e)} ${liveWord(r)} · ${who ? '담당 ' + who : '미배정'} · ${statusLabel(st)}`}
                onClick={() => onOpen(r.id)}
              >
                {s === 'done' && <Fin />}
                <span className="t">{r.title}</span>
                {coTeams(p.x).map((t) => <i key={t} className="co-tag" style={{ '--c2': teamColor(t) }} title={`${t} 함께`}>{`+${t}`}</i>)}
                <span className={'who' + (who ? '' : ' none')}>{s === 'hold' ? `보류 · ${who || '미배정'}` : who || '미배정'}</span>
                {showDm && <span className="dm" style={{ left: at(dc) }} />}
              </button>
            );
          })}
          {wi === 0 && !any && <div className="cal-empty">{empty}</div>}
        </div>
      ))}
    </div>
  );
}

function Agenda({ month, ids, onOpen }) {
  const m = month.getMonth();
  const mS = ymd(new Date(month.getFullYear(), m, 1)), mE = ymd(new Date(month.getFullYear(), m + 1, 0));
  const ag = ids.filter((x) => (x.start || x.live) <= mE && x.live >= mS)
    .sort((a, b) => (a.s === 'done') - (b.s === 'done') || a.live.localeCompare(b.live));
  return (
    <div className="agenda">
      <div className="ag-head">{`${m + 1}월 일정 ${ag.length}건`}</div>
      {ag.length ? ag.map((x) => { const { r, s, st, start, live, draft, who } = x; return (
        <button key={r.id} type="button" className={'ag' + (s === 'done' ? ' ag-fin' : '')} style={{ '--c': barColor(x) }} onClick={() => onOpen(r.id)}>
          <div className="ag-top"><b>{s === 'done' && <Fin />}<span className="t">{r.title}</span></b><Chip s={st} /></div>
          <div className="ag-meta">
            <span>{`${fmt(start)} → `}<strong>{`${fmt(live)} ${liveWord(r)}`}</strong></span>
            <span>{`${teamsText(x) ? teamsText(x) + ' · ' : ''}담당 ${who || '미배정'}`}</span>
            {draft && <span>{`시안 ${fmt(draft)}`}</span>}
          </div>
        </button>
      ); }) : <div className="ag-empty">이 달에 잡힌 작업이 없어요</div>}
    </div>
  );
}

function Timeline({ month, rows, onOpen }) {
  const [W, setW] = useState(32);
  useEffect(() => {
    const on = () => setW(window.innerWidth < 760 ? 26 : 32);
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const y = month.getFullYear(), m = month.getMonth(), days = new Date(y, m + 1, 0).getDate();
  const mStart = ymd(new Date(y, m, 1)), mEnd = ymd(new Date(y, m, days)), today = todayStr();
  const ids = rows.filter((x) => x.start <= mEnd && x.live >= mStart).sort((a, b) => a.start.localeCompare(b.start) || a.live.localeCompare(b.live));
  const dayInfo = [...Array(days)].map((_, i) => { const d = new Date(y, m, i + 1); return { s: ymd(d), we: d.getDay() === 0 || d.getDay() === 6, w: WD[d.getDay()], n: i + 1 }; });
  const idx = (s) => Math.round((parse(s) - new Date(y, m, 1)) / 864e5);
  const cells = dayInfo.map((d) => <div key={d.n} className={'cell' + (d.we ? ' we' : '')} />);
  return (
    <div className="gscroll">
      <div className="g" style={{ '--w': W + 'px' }}>
        <div className="lh">{`요청 ${ids.length}건`}</div>
        <div className="dh">{dayInfo.map((d) => <div key={d.n} className={(d.we ? 'we ' : '') + (d.s === today ? 'td' : '')}><span>{d.n}</span><span>{d.w}</span></div>)}</div>
        {!ids.length && (
          <>
            <div className="lc" style={{ cursor: 'default' }}><span className="s">이 달에 잡힌 작업 없음</span></div>
            <div className="track">{cells}</div>
          </>
        )}
        {ids.map((x) => { const { r, s, st, start, live, draft, who, team } = x;
          const a = Math.max(0, idx(start)), b = Math.min(days - 1, idx(live));
          const tiny = b - a < 1; // 하루짜리 막대: 끝 점과 ✓ 가 겹치지 않게 하나만
          return [
            <div key={r.id + 'l'} className="lc" title={r.title} onClick={() => onOpen(r.id)}>
              <span className="t">{r.title}</span><span className="s">{(x.teams?.length ? x.teams : [team]).map((t, i) => <i key={t || i} className="tdot" style={{ '--c': teamColor(t) }} />)}{`${teamsText(x) || '팀 미지정'} · ${statusLabel(st)}`}</span>
            </div>,
            <div key={r.id + 't'} className="track">
              {cells}
              {today >= mStart && today <= mEnd && <div className="tdl" style={{ left: idx(today) * W + W / 2 - 1 }} />}
              <div className={'bar' + (start < mStart ? ' cl' : '') + (live > mEnd ? ' cr' : tiny && s === 'done' ? '' : ' cbar-end') + (tiny ? ' cbar-tiny' : '') + barCls(x)} style={{ '--c': barColor(x), left: a * W + 2, width: Math.max(1, b - a + 1) * W - 4 }} title={`${r.title} · ${fmt(start)}~${fmt(live)} · ${statusLabel(st)}`} onClick={() => onOpen(r.id)}>
                {s === 'done' && <Fin />}
                <span className="t"><span className="tx">{r.title}</span>{` · ${s === 'hold' ? '보류 · ' : ''}${who || '미배정'}`}</span>
              </div>
              {/* ◆ 시안은 막대 위 그 날짜 칸 가운데 (막대 안에 있으면 제목 글자를 가려서). 라이브는 막대 끝 안쪽 점(.cbar-end) — 달력과 같게 */}
              {draft && draft >= mStart && draft <= mEnd && <div className="mk" style={{ left: idx(draft) * W + W / 2 - 3.5 }} title={`시안 ${fmt(draft)}`} />}
            </div>,
          ];
        })}
      </div>
    </div>
  );
}

export default function ScheduleView({ rows, me, onOpen, onColors }) {
  const [mode, setMode] = useState('cal'); // 들어올 때는 항상 달력부터 (11-17)
  const [month, setMonth] = useState(() => firstOfMonth());
  const [whoSel, setWhoSel] = useState('');
  const [mineOnly, setMineOnly] = useState(false);

  // 담당자 고르기: 협업 요청은 함께하는 팀 담당자로 골라도 보임
  const whoOk = (x) => { if (!whoSel) return true; return whoSel === '__none' ? !x.who : x.who === whoSel || coTeams(x).some((t) => TEAM_MAP[t]?.person === whoSel); };
  const teamPeople = TEAMS.map((t) => t.person);
  const others = [...new Set(rows.map((x) => x.who).filter((w) => w && !teamPeople.includes(w)))];
  const ids = rows.filter((x) => !isDropped(x.s) && x.live && whoOk(x) && (!mineOnly || isMine(x, me)));
  const empty = mineOnly ? '이 달에 잡힌 내 요청이 없어요' : whoSel ? '이 담당자의 작업이 이 달에는 없어요' : '이 달에 잡힌 작업이 없어요';
  const y = month.getFullYear(), m = month.getMonth();

  return (
    <section id="view-schedule">
      <div className="sched-tools">
        <div className="sched-l">
          <div className="seg" role="group" aria-label="보기 방식">
            <button type="button" aria-pressed={String(mode === 'cal')} onClick={() => setMode('cal')}>달력</button>
            <button type="button" aria-pressed={String(mode !== 'cal')} onClick={() => setMode('tl')}>타임라인</button>
          </div>
          <div className="fchips"><button type="button" className="sched-mine" aria-pressed={String(mineOnly)} onClick={() => setMineOnly((v) => !v)}><Icon name="user" size={16} />내 요청만</button></div>
        </div>
        <div className="who-wrap"><span className="who-lbl">담당자</span>
          <div className="fchips" role="group" aria-label="담당자">
            {[['', '전체'], ...TEAMS.map((t) => [t.person, `${t.k} · ${t.person}`, colorOfName(t.person) || teamColor(t.k)]), ...others.map((n) => [n, n, colorOfName(n)]), ['__none', '미배정']].map(([v, l, col]) => (
              <button key={v || 'all'} type="button" aria-pressed={String(whoSel === v)} onClick={() => setWhoSel(v)}>{col && <i className="tdot" style={{ '--c': col }} />}{l}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="gantt-bar">
        <div className="month-nav">
          <button type="button" className="btn" aria-label="이전 달" onClick={() => setMonth(new Date(y, m - 1, 1))}>‹</button>
          <h2>{`${y}.${pad(m + 1)}`}</h2>
          <button type="button" className="btn" aria-label="다음 달" onClick={() => setMonth(new Date(y, m + 1, 1))}>›</button>
          <button type="button" className="btn ghost" onClick={() => setMonth(firstOfMonth())}>오늘</button>
        </div>
        <div className="legend" aria-label="막대 보는 법">
          {TEAMS.map((t) => <span key={t.k}><i style={{ '--c': teamColor(t.k) }} />{t.k}</span>)}
          {/* 대표 색을 고른 사람 (막대는 담당자 색이 팀 색보다 먼저) */}
          {peopleWithColor().map((p) => <span key={p.id || p.name} className="lg-person"><i style={{ '--c': p.color }} />{p.name}</span>)}
          <span><i className="fin"><Icon name="check" size={13} /></i><s>완료</s></span>
          <span><i className="hold" />보류</span>
          <span><i className="dia" />시안</span><span><i className="live" />라이브 · 도착</span>
          {onColors && <button type="button" className="btn ghost sm lg-color" onClick={onColors}><Icon name="palette" size={16} />색 바꾸기</button>}
        </div>
      </div>
      {mode === 'cal' ? (
        <>
          <Calendar month={month} ids={ids} onOpen={onOpen} empty={empty} />
          <Agenda month={month} ids={ids} onOpen={onOpen} />
        </>
      ) : (
        <Timeline month={month} rows={ids} onOpen={onOpen} />
      )}
      <p className="gnote hint-long">{'막대는 작업을 시작한 날부터 라이브(VMD는 도착) 날짜까지예요.\n막대 색은 담당자가 고른 대표 색이에요. 고르지 않았으면 요청한 팀 색이에요.\n◆ 는 시안을 공유하는 날, 막대를 누르면 자세한 내용이 열려요.'}</p>
    </section>
  );
}
