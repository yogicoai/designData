'use client';
/* 피드 (2026-12-02, 사용자: "사람들이 Flow 에 익숙해서 레이아웃이 Flow 처럼 나와야 반응이 있다")
   Flow 프로젝트 화면의 짜임새를 따름 — 가운데: [업무 요청하기] 큰 버튼(12-02 사용자: 작성 칸 대신 버튼 하나 → 팝업) · 상단 고정 안내 · 요청 카드(게시물) 피드,
   카드를 누르면 가운데 팝업으로 상세. 요기보 색·글꼴(B+)은 그대로. 오른쪽 참여자 목록은 뺌(12-02 사용자: "채팅하는 게 아니라 필요 없음") */
import { useMemo, useState } from 'react';
import { Icon, Chip } from './ui';
import { teamColor, TEAMS, LEAD, TEAM_MAP } from '@/lib/shared/constants';
import { parse, fmt, fmtKst, bizBetween } from '@/lib/shared/dates';
import { isDropped, isOpenStatus, chList } from '@/lib/shared/model';
import { formOf } from '@/lib/shared/forms';
import { catLabel, isRevCat } from '@/lib/shared/posts';
import { api } from '@/lib/client/api';
import { progressOf } from '@/lib/shared/revs';
import GuideCard from './GuideCard';

/* 피드는 최근 활동 기준 2달씩 (12-02 사용자: "처음엔 2달치, 그 전 것은 더보기") */
const WINDOW = 2;
const monthsAgo = (n) => { const d = new Date(); d.setMonth(d.getMonth() - n); return d.toISOString(); };
const actAt = (x) => x.r.updatedAt || x.r.createdAt || '';
/* 사람 아이콘 = 사진 대신 이름 · 직함 (12-02 사용자: "직원 아이콘에는 직함 이름 들어가게")
   '박민정 대리' → 큰 동그라미엔 '박민정 / 대리', 작은 동그라미엔 '박민정' */
export function Avatar({ name, color, size = 40 }) {
  const [nm = '?', ...rest] = String(name || '?').trim().split(' ').filter(Boolean);
  const title = rest.join(' ');
  const big = size >= 34;
  return (
    <span className={'av' + (big ? ' big' : '')} title={name} style={{ '--ac': color || '#8B95A1', width: size, height: size }}>
      <b style={{ fontSize: Math.max(9, Math.round(size * (nm.length > 3 ? 0.22 : 0.28))) }}>{nm.slice(0, 4)}</b>
      {big && title && <small style={{ fontSize: Math.max(9, Math.round(size * 0.21)) }}>{title}</small>}
    </span>
  );
}

/* 큰 날짜 배지: 위 2026-12 / 아래 13 (팀 색) */
export function DateBadge({ date, color }) {
  const d = parse(date);
  return (
    <span className="dbadge" style={{ '--tc': color }}>
      <small>{d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : '미정'}</small>
      <b>{d ? String(d.getDate()).padStart(2, '0') : '—'}</b>
    </span>
  );
}

/* 요청 전체 진행 단계 막대 (12-02): 접수 → 담당 확인 → 작업 중 → 시안 공유 → 수정 반영 → 최종 확인 → 완료 + 지금 한 줄 · 진행 상황 · 진행률 */
/* noNow = 상세 팝업처럼 '지금 할 일' 상자가 따로 있으면 단계 이름 한 줄은 빼고 담당 팀이 적은 '지금 하는 일'만 */
export function ProgressBar({ r, rv, s, compact, noNow }) {
  const pg = progressOf(r, rv || {}, s);
  const stop = s === 'cancel' || s === 'withdrawn' || s === 'hold';
  // 끝난(완료) · 접은(취소 · 철회) 요청엔 담당 팀의 '지금 하는 일' · 진행률을 안 보임 —
  // '요청자 확인을 기다려요' 같은 지난 한 줄이 완료 뒤에도 남지 않게 (오른쪽 '한눈에 보기'와 같은 기준)
  const live = isOpenStatus(s);
  const showNote = !!rv?.now && live;
  const showPct = rv?.pct != null && rv.pct !== '' && live;
  return (
    <div className={'pg' + (compact ? ' compact' : '') + (stop ? ' stop' : '')}>
      <ol className="pg-steps" aria-label="진행 단계">
        {pg.steps.map((x) => <li key={x.k} className={x.state}><span className="pg-dot" /><span className="pg-l">{x.label}</span></li>)}
      </ol>
      {(!noNow || ((showNote || showPct) && !stop)) && (
        <div className="pg-now">
          {!noNow && <b>{pg.now}</b>}
          {showNote && <span className="pg-note">{noNow ? `담당 팀: ${rv.now}` : `· ${rv.now}`}</span>}
          {showPct && <span className="pg-pct"><span className="pg-track"><i style={{ width: `${rv.pct}%` }} /></span>{`${rv.pct}%`}</span>}
        </div>
      )}
    </div>
  );
}

/* 사람 색: 담당 팀이면 팀 색, 아니면 부서마다 다른 차분한 색 */
const DEPT_COLOR = { 마케팅디자인: '#3FA6D3', 온라인고객지원팀: '#7C6BD6', 영업: '#E0893E', 경영지원: '#4E9F8B', 임원: '#C0577A' };
export const personColor = (p) => (p?.staff && p.staff !== '전체' ? teamColor(p.staff) : DEPT_COLOR[p?.team] || '#8B95A1');

function FeedCard({ x, rosterByName, onOpen, me, toast, onChanged }) {
  const { r, rv, s, live, start, who, team, teams = [] } = x;
  const canRev = (r.mine || me.isAdmin) && !['cancel', 'withdrawn'].includes(s);
  const [kind, setKind] = useState('talk');
  const cfg = formOf(r.team);
  const owner = rosterByName.get(r.name);
  const lead = bizBetween(r.requestDate, r.live);
  const assignee = [...rosterByName.values()].find((p) => p.name === who);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const thumbs = r.results?.thumbs || [];
  const more = Math.max(0, (r.results?.images || 0) - thumbs.length);
  const last = r.chat?.last;

  async function send(e) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const j = await api(`/api/requests/${r.id}/posts`, { method: 'POST', body: { text: text.trim(), cat: kind } });
      setText('');
      setKind('talk');
      toast(`${kind === 'fix' ? '수정 요청을' : '댓글을'} 남겼어요.${j.notified ? ` ${j.notified}명에게 알림이 갔어요.` : ''}`);
      onChanged();
    } catch (err) { toast(err?.message || '남기지 못했어요.'); }
    finally { setBusy(false); }
  }

  return (
    <li className={'fc' + (s === 'done' ? ' fc-fin' : '')}>
      <button type="button" className="fc-open" onClick={() => onOpen(r.id)}>
        <div className="fc-head">
          <Avatar name={r.name} color={personColor(owner)} size={46} />
          <div className="fc-who">
            <span><b>{r.name}</b> <span className="fc-at">{fmtKst(r.createdAt)}</span></span>
            <small>{r.dept}{r.proxy ? ` · ${r.proxy.name} 대신 등록` : ''}</small>
          </div>
          <Chip s={s} />
        </div>
        <div className="fc-title">
          <DateBadge date={live} color={teamColor(team)} />
          <div>
            <h3>{r.kind === 'quick' && <span className="fc-kind">간단</span>}{r.title}</h3>
            <p>{`${start ? fmt(start) : '—'} — ${fmt(live)} ${cfg.live.short}`}{lead != null && lead >= 0 && lead < LEAD && <span className="fc-short">{` · 작업 기간 ${lead}일`}</span>}</p>
          </div>
        </div>
        <ProgressBar r={r} rv={rv} s={s} compact />
        <div className="fc-props">
          <div><Icon name="user" size={18} />{who ? <><Avatar name={who} color={personColor(assignee) || teamColor(team)} size={24} /><span>{who}</span></> : <span className="dim">담당 배정 전</span>}{teams.map((t) => <span key={t} className="fc-team" style={{ '--tc': teamColor(t) }}>{t}</span>)}{teams.length > 1 && <span className="fc-co">{`협업 · 함께 ${teams.slice(1).map((t) => TEAM_MAP[t]?.person).join(', ')}`}</span>}</div>
          <div><Icon name="layers" size={18} /><span>{[r.type, chList(r).join(', ')].filter(Boolean).join(' · ')}</span></div>
          {r.results?.round > 0 && <div><Icon name="image" size={18} /><span>{`${r.results.round}차 완성본 · 파일 ${r.results.count}개`}</span></div>}
        </div>
        {thumbs.length > 0 && (
          <div className="fc-thumbs" aria-label={`${r.results.round}차 완성본 미리보기`}>
            {thumbs.map((p, i) => (
              <span key={p} className="fc-th">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/requests/${r.id}/results/file?p=${encodeURIComponent(p)}`} alt="" loading="lazy" />
                {i === thumbs.length - 1 && more > 0 && <span className="fc-more">{`+${more}`}</span>}
              </span>
            ))}
          </div>
        )}
        <div className="fc-foot">
          <span><Icon name="chat" size={15} />{`댓글 ${r.chat?.n || 0}`}</span>
          {r.fb?.count > 0 && <span className="rev">{`수정 요청 ${r.fb.count}${r.revs?.total ? ` · 반영 ${(r.revs.done || 0) + (r.revs.ok || 0)}/${r.revs.total}` : ''}`}</span>}
          <span className="sp" />
          <span className="fc-at">{`최근 ${fmtKst(r.updatedAt)}`}</span>
        </div>
      </button>
      <div className="fc-talk">
        {last && (
          <button type="button" className="fc-last" onClick={() => onOpen(r.id)}>
            <Avatar name={last.byName} size={32} />
            <div>
              <span><b>{last.byName}</b> <span className="fc-at">{fmtKst(last.at)}</span>{last.cat && <span className={'po-cat' + (isRevCat(last.cat) ? ' rev' : '')}>{catLabel(last.cat)}</span>}</span>
              <p>{last.reply ? '↳ ' : ''}{last.text}</p>
            </div>
          </button>
        )}
        {(r.chat?.n || 0) > 1 && <button type="button" className="linkbtn fc-all" onClick={() => onOpen(r.id)}>{`댓글 ${r.chat.n}개 모두 보기`}</button>}
        <form className="fc-input" onSubmit={send}>
          <Avatar name={me.label} color={me.staff ? '#3FA6D3' : '#8B95A1'} size={32} />
          {canRev && (
            <select className={'fc-kind-sel' + (kind === 'fix' ? ' rev' : '')} aria-label="댓글 종류" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="talk">댓글</option>
              <option value="fix">수정 요청</option>
            </select>
          )}
          <input type="text" value={text} placeholder={kind === 'fix' ? '어디를 어떻게 고치면 되는지 적어 주세요 (위치 표시는 요청을 열어서)' : '댓글을 입력해 주세요'} aria-label={`${r.title}에 댓글`} onChange={(e) => setText(e.target.value)} />
          <button type="submit" className="btn sm primary" disabled={busy || !text.trim()}>{busy ? '…' : '남기기'}</button>
        </form>
      </div>
    </li>
  );
}

export default function FeedView({ rows, roster, me, loaded, onOpen, onCompose, onZoom, toast, onChanged }) {
  const [filter, setFilter] = useState('open'); // open | all | mine | done
  const [team, setTeam] = useState('');
  const [months, setMonths] = useState(WINDOW);
  const rosterByName = useMemo(() => new Map(roster.map((p) => [`${p.name} ${p.title}`, p])), [roster]);

  const list = useMemo(() => rows
    .filter((x) => {
      if (team && !(x.teams || [x.team]).includes(team)) return false; // 협업 요청은 두 팀 어느 쪽으로 골라도 보임
      if (filter === 'open') return !isDropped(x.s) && x.s !== 'done';
      if (filter === 'done') return x.s === 'done';
      if (filter === 'mine') return x.r.mine;
      return true;
    })
    .sort((a, b) => actAt(b).localeCompare(actAt(a))), [rows, filter, team]);
  const cutoff = monthsAgo(months);
  const shown = list.filter((x) => actAt(x) >= cutoff);
  const older = list.length - shown.length;
  const nextN = older ? list.filter((x) => actAt(x) < cutoff && actAt(x) >= monthsAgo(months + WINDOW)).length : 0;
  const moreBtn = older > 0 && (
    <button type="button" className="btn feed-more" onClick={() => setMonths((v) => v + WINDOW)}>
      {`이전 ${WINDOW}달 더 보기${nextN ? ` · ${nextN}건` : ''}`}<small>{`${months}달보다 오래된 요청 ${older}건`}</small>
    </button>
  );

  return (
    <div className="feed-wrap">
      <div className="feed-main">
        <div className="req-cta-wrap">
          <button type="button" className="req-cta" onClick={() => onCompose()}><Icon name="plus" size={20} />업무 요청하기</button>
          <p className="req-cta-sub">간단한 일도 여기로 요청해 주세요 — 요청부터 완성본 · 수정 · 확인까지 한곳에 남아요.</p>
        </div>

        <div className="feed-bar">
          <b>상단고정 <span className="mono">1</span></b>
          <select aria-label="보기" value={filter} onChange={(e) => { setFilter(e.target.value); setMonths(WINDOW); }}>
            <option value="open">진행 중인 요청</option>
            <option value="mine">내 요청</option>
            <option value="done">완료</option>
            <option value="all">전체 (취소·철회 포함)</option>
          </select>
          <div className="feed-teams" role="group" aria-label="팀">
            {[['', '전체'], ...TEAMS.map((t) => [t.k, t.k])].map(([k, l]) => (
              <button key={k || 'all'} type="button" aria-pressed={team === k} onClick={() => { setTeam(k); setMonths(WINDOW); }}>
                {k && <i className="tdot" style={{ '--c': teamColor(k) }} />}{l}
              </button>
            ))}
          </div>
        </div>

        {/* 상단고정: 사용 방법 · 따라 해 보기 (12-02 — 예전 '요청 방법 안내' 글은 그 안 '요청 규칙 자세히'로) */}
        <GuideCard me={me} rows={rows} onOpen={onOpen} onZoom={onZoom} />

        {!shown.length ? (
          <div className="empty feed-empty">
            <Icon name={rows.length ? 'search' : 'inbox'} size={28} cls="hero" />
            <b>{!loaded ? '불러오는 중이에요' : older ? `최근 ${months}달 동안 활동한 요청이 없어요` : rows.length ? '조건에 맞는 요청이 없어요' : '아직 올라온 요청이 없어요'}</b>
            {loaded && (older ? '아래 버튼으로 그 전 요청을 볼 수 있어요.' : rows.length ? '보기나 팀을 바꿔 보세요.' : '위 [업무 요청하기]로 첫 요청을 올려 보세요.')}
          </div>
        ) : (
          <ol className="feed">
            {shown.map((x) => <FeedCard key={x.r.id} x={x} rosterByName={rosterByName} onOpen={onOpen} me={me} toast={toast} onChanged={onChanged} />)}
          </ol>
        )}
        {moreBtn}
      </div>
    </div>
  );
}
