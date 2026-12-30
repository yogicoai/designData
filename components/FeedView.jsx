'use client';
/* 피드 — 첫 화면 (2026-12-02 Flow 처럼 · 2026-12-04 피드백으로 간단하게)
   요청이 지금 어디까지 왔는지만 보임: [내 요청 | 전체] · 보기 · 팀 → 카드(요청자 · 제목 · 일정 · 진행 5칸).
   [업무 요청하기]는 어느 화면에서나 보이게 머리(DeskApp — 프로필 밑, 스크롤하면 탭 줄에 작은 버튼)에, 사용 방법은 '?' 창(GuideModal)으로 옮김.
   댓글은 마지막 하나만 보이고 '댓글 N개 모두 보기'를 누르면 카드 아래에 다 펼침(팝업 안 엶 — 12-04 오후 피드백 2번).
   완료된 카드는 연초록(12-02 사용자) */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon, Chip } from './ui';
import { ReqTags } from './RequestRow';
import { teamColor, TEAMS, TEAM_MAP } from '@/lib/shared/constants';
import { solidOn } from '@/lib/shared/colors';
import { parse, fmt, fmtKst } from '@/lib/shared/dates';
import { isDropped, isOpenStatus, isMine, mineNote, roundTitle, LIVE_BY_STAFF, stageOf, statusOf } from '@/lib/shared/model';
import { isSplit, trackViews } from '@/lib/shared/track';
import { formOf } from '@/lib/shared/forms';
import { catLabel, isRevCat } from '@/lib/shared/posts';

/* 글 이름표 — 담당 팀이 보낸 시안(12-09 send)은 '2차 시안 보냄' */
const postLabel = (v, r) => (v.send ? `${roundTitle(v.send, r)} 보냄` : catLabel(v.cat));
import { api } from '@/lib/client/api';
import { store } from '@/lib/client/store';
import { progressOf } from '@/lib/shared/revs';

/* 피드는 최근 활동 기준 2달씩 (12-02 사용자: "처음엔 2달치, 그 전 것은 더보기") */
const WINDOW = 2;
const monthsAgo = (n) => { const d = new Date(); d.setMonth(d.getMonth() - n); return d.toISOString(); };
const actAt = (x) => x.r.updatedAt || x.r.createdAt || '';
/* 사람 아이콘 = 사진 대신 이름 · 직함 (12-02 사용자: "직원 아이콘에는 직함 이름 들어가게")
   '박민정 대리' → 큰 동그라미엔 '박민정 / 대리', 작은 동그라미엔 '박민정' */
/* 이름 동그라미 — 12-08 동료: "프로필 컬러가 디자인팀 파랑과 너무 겹쳐 보여서 전체 회색으로" → 사람 · 팀 상관없이 모두 회색(.av).
   (예전: 대표 색 > 팀 색 > 부서 색 — 사람 색은 이제 일정표 막대 · 담당자 칩에만) */
export function Avatar({ name, size = 40 }) {
  const [nm = '?', ...rest] = String(name || '?').trim().split(' ').filter(Boolean);
  const title = rest.join(' ');
  const big = size >= 34;
  return (
    <span className={'av' + (big ? ' big' : '')} title={name} style={{ width: size, height: size }}>
      <b style={{ fontSize: Math.max(9, Math.round(size * (nm.length > 3 ? 0.22 : 0.28))) }}>{nm.slice(0, 4)}</b>
      {big && title && <small style={{ fontSize: Math.max(9, Math.round(size * 0.21)) }}>{title}</small>}
    </span>
  );
}

/* 완료된 카드 색 = 그 요청의 주 팀 색 (12-10 동료 피드백: "초록은 팀 색 분류와 겹쳐 완료 느낌이 덜하고 헷갈림 → 팀 컬러 기준으로")
   --fc = 팀 색 · --fci = 글자(4.5 이상) · --fcs = 흰 글자를 올리는 바탕(4.5 이상) — 담당 팀이 팀 색을 바꾸면 따라감 */
const finVars = (c) => ({ '--fc': c, '--fci': `color-mix(in srgb, ${c} 52%, #191F28)`, '--fcs': solidOn(c, 4.5) });

/* 큰 날짜 배지: 위 2026-12 / 아래 13 (팀 색) */
export function DateBadge({ date, color }) {
  const d = parse(date);
  return (
    <span className="dbadge" style={{ '--tc': color, '--tcs': solidOn(color, 3) /* 큰 흰 글자 바탕 — 밝은 팀 색이면 조금 진하게 */ }}>
      <small>{d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : '미정'}</small>
      <b>{d ? String(d.getDate()).padStart(2, '0') : '—'}</b>
    </span>
  );
}

/* 요청 전체 진행 4칸 (12-04 → 12-09 '예정' 없앰): 요청 → 진행 → 검토 → 완료 + 지금 한 줄 — 상태 이름표와 같은 이름
   noNow = 상세 팝업처럼 '지금 할 일' 상자가 따로 있으면 한 줄은 뺌. 12-09 진행률 · '지금 하는 일'은 없앰(사용자 "진행률은 필요 없을 것 같아") */
export function ProgressBar({ r, rv, s, compact, noNow }) {
  const pg = progressOf(r, rv || {}, s);
  const stop = s === 'cancel' || s === 'withdrawn' || s === 'hold';
  return (
    <div className={'pg' + (compact ? ' compact' : '') + (stop ? ' stop' : '')}>
      <ol className="pg-steps" aria-label="진행 단계">
        {pg.steps.map((x) => <li key={x.k} className={x.state} aria-current={x.state === 'now' ? 'step' : undefined}><span className="pg-dot" /><span className="pg-l">{x.label}</span></li>)}
      </ol>
      {!noNow && <div className="pg-now"><b>{pg.now}</b></div>}
    </div>
  );
}


/* 댓글 모두 보기 (12-04 오후 피드백: 상세 창을 열지 말고 카드 아래에 펼쳐서) — 상세의 글 목록을 한 줄로 펴서
   게시글 → 그 글의 재수정 요청 · 답글 순서로, 오래된 것부터 */
const flatPosts = (list, d = 0, out = []) => {
  for (const v of list) {
    out.push({ v, d });
    flatPosts(v.followUps || [], d + 1, out);
    flatPosts(v.replies || [], d + 1, out);
  }
  return out;
};
function FeedComments({ r, onZoom }) {
  const [posts, setPosts] = useState(null);
  const [err, setErr] = useState('');
  const n = r.chat?.n || 0;
  useEffect(() => {
    let off = false;
    api(`/api/requests/${r.id}/activity`)
      .then((j) => { if (!off) { setPosts(flatPosts(j.posts || [])); setErr(''); } })
      .catch((e) => { if (!off) setErr(e?.message || '댓글을 불러오지 못했어요.'); });
    return () => { off = true; };
  }, [r.id, n]); // 새 댓글이 생기면 다시 불러옴
  if (err) return <p className="fcm-note">{err}</p>;
  if (!posts) return <p className="fcm-note">댓글을 불러오는 중이에요…</p>;
  if (!posts.length) return <p className="fcm-note">아직 댓글이 없어요.</p>;
  return (
    <ol className="fcm-list" aria-label={`${r.title} 댓글`}>
      {posts.map(({ v, d }) => {
        if (v.deleted) return <li key={v.id} className="fcm del" style={{ '--d': Math.min(d, 2) }}><p>삭제된 댓글이에요</p></li>;
        const marked = new Set((v.marks || []).map((m) => m.src));
        const imgs = (v.images || []).map((id) => '/api/files/' + id);
        const nMarks = (v.marks || []).length;
        return (
          <li key={v.id} className="fcm" style={{ '--d': Math.min(d, 2) }}>
            <Avatar name={v.byName} size={30} />
            <div>
              <span className="fcm-h">
                <b>{v.byName}</b>
                <span className="fc-at">{fmtKst(v.at)}</span>
                {v.cat && v.cat !== 'talk' && <span className={'po-cat' + (isRevCat(v.cat) ? ' rev' : '')}>{postLabel(v, r)}</span>}
              </span>
              {v.text && <p>{v.text}</p>}
              {(imgs.length > 0 || nMarks > 0 || (v.files || []).length > 0) && (
                <div className="fcm-att">
                  {imgs.slice(0, 4).map((u) => (
                    <button key={u} type="button" className="fcm-th" aria-label="이미지 크게 보기" onClick={() => onZoom?.(u)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={u} alt="" loading="lazy" />
                      {marked.has(u) && <span className="fcm-mk" title="위치 표시가 있는 이미지"><Icon name="target" size={12} /></span>}
                    </button>
                  ))}
                  {imgs.length > 4 && <span className="fcm-more">{`+${imgs.length - 4}`}</span>}
                  {nMarks > 0 && <small>{`위치 표시 ${nMarks}곳`}</small>}
                  {(v.files || []).length > 0 && <small>{`파일 ${v.files.length}개`}</small>}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function FeedCard({ x, onOpen, me, toast, onChanged, onZoom }) {
  const { r, rv, s, st, live, start, who, team, teams = [] } = x;
  const canRev = (r.mine || me.isAdmin) && !['cancel', 'withdrawn'].includes(s);
  const [talk, setTalk] = useState(false);
  const [all, setAll] = useState(false); // 댓글 모두 펼침
  const [kind, setKind] = useState('talk');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const cfg = formOf(r.team);
  // 미리보기 = 요청자에게 보낸 차수(12-09 sent — 담당 팀이 올리기만 한 파일은 안 보임). sent 가 없는 예전 요청은 올라온 완성본
  // 협업(팀마다 따로)이면 가장 최근에 보낸 팀의 시안 — 이름 앞에 팀
  const sr = isSplit(r) ? trackViews(r, rv).map((v) => v.r).filter((v) => v.sent?.n > 0).sort((a, b) => String(b.sent.at || '').localeCompare(String(a.sent.at || '')))[0] || r : r;
  const rt = (n) => (sr.inSplit ? `${sr.team} ${roundTitle(n, sr)}` : roundTitle(n, r));
  const dl = sr.sent
    ? { n: sr.sent.n || 0, thumbs: sr.sent.thumbs || [], caps: sr.sent.caps || [], images: sr.sent.images || 0, files: sr.sent.files || 0 }
    : { n: r.results?.round || 0, thumbs: r.results?.thumbs || [], caps: [], images: r.results?.images || 0, files: r.results?.count || 0 };
  const thumbs = dl.thumbs.length ? dl.thumbs.map((p) => `/api/requests/${r.id}/results/file?p=${encodeURIComponent(p)}`) : dl.caps.map((id) => '/api/files/' + id);
  const more = dl.thumbs.length ? Math.max(0, dl.images - thumbs.length) : 0;
  const last = r.chat?.last;
  const co = teams.slice(1).map((t) => TEAM_MAP[t]?.person).filter(Boolean);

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
    <li className={'fc' + (s === 'done' ? ' fc-fin' : '')} style={s === 'done' ? finVars(teamColor(team)) : undefined}>
      <button type="button" className="fc-open" onClick={() => onOpen(r.id)}>
        <div className="fc-head">
          <Avatar name={r.name} size={40} />
          <div className="fc-who">
            <b>{r.name}{r.mine && <em className="me">나</em>}</b>
            <small>{r.dept}{r.proxy ? ` · ${r.proxy.name} 대신 등록` : ''}{` · ${fmtKst(r.createdAt)} 요청`}</small>
          </div>
          <span className="fc-teams">{teams.map((t) => <span key={t} className="fc-team" style={{ '--tc': teamColor(t) }}>{t}</span>)}</span>
          <Chip s={st} />
        </div>
        <div className="fc-mid">
          <div className="fc-title">
            <DateBadge date={live} color={teamColor(team)} />
            <div>
              <h3>{r.title}</h3>
              <p>
                <span>{x.tbd ? `${start ? `${fmt(start)} 시작 · ` : ''}완료 날짜 ${LIVE_BY_STAFF}` : `${start ? fmt(start) : '—'} → ${fmt(live)} ${cfg.live.short}`}</span>
                <span className="fc-charge">{who ? `담당 ${who}${co.length ? ` · 함께 ${co.join(', ')}` : ''}` : '담당 배정 전'}</span>
                <ReqTags x={x} brief />
              </p>
            </div>
          </div>
          {isSplit(r)
            ? (
              <div className="fc-trks">
                {trackViews(r, rv).map((v) => (
                  <div key={v.team} className="fc-trk" style={{ '--tc': teamColor(v.team) }}>
                    <span className="fc-trk-n">{v.team}</span>
                    <ProgressBar r={v.r} rv={v.rv} s={statusOf(v.r, v.rv)} compact />
                  </div>
                ))}
              </div>
            )
            : <ProgressBar r={r} rv={rv} s={s} compact />}
        </div>
      </button>
      <div className="fc-foot">
        <button type="button" className="fc-talk-btn" aria-expanded={talk} onClick={() => { setTalk((v) => !v); setAll(false); }}><Icon name="chat" size={16} />{`댓글 ${r.chat?.n || 0}`}</button>
        {r.fb?.count > 0 && <span className="rev"><Icon name="redo" size={15} />{`수정 요청 ${r.fb.count}${r.revs?.total ? ` · 반영 ${(r.revs.done || 0) + (r.revs.ok || 0)}/${r.revs.total}` : ''}`}</span>}
        {dl.n > 0 && (
          <button type="button" className="fc-thumbs" title={`${rt(dl.n)}${dl.files ? ` · 파일 ${dl.files}개` : ''}`} aria-label={`${rt(dl.n)} 보기`} onClick={() => onOpen(r.id)}>
            <span className="fc-round">{rt(dl.n)}</span>
            {thumbs.map((p, i) => (
              <span key={p} className="fc-th">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p} alt="" loading="lazy" />
                {i === thumbs.length - 1 && more > 0 && <span className="fc-more">{`+${more}`}</span>}
              </span>
            ))}
          </button>
        )}
        <span className="sp" />
        <span className="fc-at">{`최근 ${fmtKst(r.updatedAt || r.createdAt)}`}</span>
      </div>
      {talk && (
        <div className="fc-talk">
          {all && <FeedComments r={r} onZoom={onZoom} />}
          {last && !all && (
            <button type="button" className="fc-last" onClick={() => onOpen(r.id)}>
              <Avatar name={last.byName} size={32} />
              <div>
                <span><b>{last.byName}</b> <span className="fc-at">{fmtKst(last.at)}</span>{last.cat && <span className={'po-cat' + (isRevCat(last.cat) ? ' rev' : '')}>{postLabel(last, r)}</span>}</span>
                <p>{last.reply ? '↳ ' : ''}{last.text}</p>
              </div>
            </button>
          )}
          {(r.chat?.n || 0) > 1 && <button type="button" className="linkbtn fc-all" aria-expanded={all} onClick={() => setAll((v) => !v)}>{all ? '댓글 접기' : `댓글 ${r.chat.n}개 모두 보기`}</button>}
          <form className="fc-input" onSubmit={send}>
            <Avatar name={me.label} size={32} />
            {canRev && (
              <select className={'fc-kind-sel' + (kind === 'fix' ? ' rev' : '')} aria-label="댓글 종류" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="talk">댓글</option>
                <option value="fix">수정 요청</option>
              </select>
            )}
            <input type="text" value={text} placeholder={kind === 'fix' ? '어디를 어떻게 고치면 되는지 적어 주세요' : '댓글을 입력해 주세요'} aria-label={`${r.title}에 댓글`} onChange={(e) => setText(e.target.value)} />
            <button type="submit" className="btn sm primary" disabled={busy || !text.trim()}>{busy ? '…' : '남기기'}</button>
          </form>
        </div>
      )}
    </li>
  );
}

/* 피드 묶음 순서 — 남은 일이 위, 끝난 일이 아래 (12-10) */
const GROUPS = [
  { k: 'live', label: '진행 중인 요청', of: (s) => isOpenStatus(s) },
  { k: 'done', label: '완료된 요청', of: (s) => s === 'done' },
  { k: 'drop', label: '취소 · 철회된 요청', of: (s) => isDropped(s) },
];

/* who = 'mine'(내 요청) | 'all'(전체) — 처음엔 늘 내 요청 (DeskApp whose · 12-29) */
export default function FeedView({ rows, me, who, onWho, loaded, onOpen, onCompose, toast, onChanged, onZoom }) {
  // 보기 — 12-10 사용자 "완료된 작업물이 사라짐 · 완료 처리돼서 남아야 하는데 · 완료된 건 아래쪽에, 남은 작업을 위에"
  //   → 기본 = 전체: '진행 중인 요청'(요청 · 진행 · 검토 · 보류)을 위에 모두, '완료된 요청' · '취소 · 철회된 요청'은 그 아래(연초록 완료 카드) · 고른 보기는 이 브라우저에 기억
  const viewKey = `drq-feed-view:${me?.uid || ''}`;
  const [filter, setFilter] = useState(() => { const v = store.get(viewKey); return ['open', 'done', 'all'].includes(v) ? v : 'all'; }); // open | done | all
  const [team, setTeam] = useState('');
  const [months, setMonths] = useState(WINDOW);
  useEffect(() => { store.set(viewKey, filter); }, [viewKey, filter]);

  const mine = useMemo(() => rows.filter((x) => isMine(x, me)), [rows, me]);
  const nMine = mine.filter((x) => isOpenStatus(x.s)).length;
  const fits = useCallback((x) => {
    if (team && !(x.teams || [x.team]).includes(team)) return false; // 협업 요청은 두 팀 어느 쪽으로 골라도 보임
    return filter === 'open' ? isOpenStatus(x.s) : filter === 'done' ? x.s === 'done' : true;
  }, [team, filter]);
  const list = useMemo(() => (who === 'mine' ? mine : rows).filter(fits).sort((a, b) => actAt(b).localeCompare(actAt(a))), [rows, mine, who, fits]);
  const narrowed = (who === 'mine' ? mine : rows).length > 0; // 요청은 있는데 보기 · 팀 때문에 안 보이는 것
  const nAll = who === 'mine' && !list.length ? rows.filter(fits).length : 0; // 내 요청엔 없고 전체엔 있는 것
  // 묶음 — 진행 중인 요청은 오래돼도 늘 다 보이고(남은 일이라), '이전 2달 더 보기'는 끝난 요청(완료 · 취소 · 철회)에만
  const cutoff = monthsAgo(months);
  const groups = GROUPS.map((g) => {
    const all = list.filter((x) => g.of(x.s));
    return { ...g, total: all.length, items: g.k === 'live' ? all : all.filter((x) => actAt(x) >= cutoff), all };
  }).filter((g) => g.total);
  const ended = groups.filter((g) => g.k !== 'live').flatMap((g) => g.all);
  const shownN = groups.reduce((n, g) => n + g.items.length, 0);
  const older = ended.filter((x) => actAt(x) < cutoff).length;
  const nextN = older ? ended.filter((x) => actAt(x) < cutoff && actAt(x) >= monthsAgo(months + WINDOW)).length : 0;
  const heads = filter === 'all'; // 전체 보기에서만 묶음 이름(진행 중인 요청 · 완료된 요청 …)
  const moreBtn = older > 0 && (
    <button type="button" className="btn feed-more" onClick={() => setMonths((v) => v + WINDOW)}>
      {`이전 ${WINDOW}달 더 보기${nextN ? ` · ${nextN}건` : ''}`}<small>{`${months}달보다 오래된 ${filter === 'done' ? '완료된 ' : '끝난 '}요청 ${older}건`}</small>
    </button>
  );
  const reset = (fn) => (v) => { fn(v); setMonths(WINDOW); };

  return (
    <div className="feed-wrap">
      <div className="feed-main">
        <div className="feed-bar">
          <div className="seg" role="group" aria-label="누구의 요청">
            <button type="button" aria-pressed={who === 'mine'} onClick={() => reset(onWho)('mine')}>{`내 요청${nMine ? ' ' + nMine : ''}`}</button>
            <button type="button" aria-pressed={who === 'all'} onClick={() => reset(onWho)('all')}>전체</button>
          </div>
          <select aria-label="보기" value={filter} onChange={(e) => reset(setFilter)(e.target.value)}>
            <option value="open">진행 중인 요청</option>
            <option value="done">완료된 요청</option>
            <option value="all">전체</option>
          </select>
          <div className="feed-teams" role="group" aria-label="팀">
            {[['', '모든 팀'], ...TEAMS.map((t) => [t.k, t.k])].map(([k, l]) => (
              <button key={k || 'all'} type="button" aria-pressed={team === k} onClick={() => reset(setTeam)(k)}>
                {k && <i className="tdot" style={{ '--c': teamColor(k) }} />}{l}
              </button>
            ))}
          </div>
          {who === 'mine' && mineNote(me) && <span className="who-note hint-long">{mineNote(me)}</span>}
        </div>

        {!shownN ? (
          <div className="empty feed-empty">
            <Icon name={narrowed ? 'search' : 'inbox'} size={28} cls="hero" />
            <b>{!loaded ? '불러오는 중이에요' : older ? `최근 ${months}달 동안 움직인 요청이 없어요` : narrowed ? '조건에 맞는 요청이 없어요' : who === 'mine' ? (me.staff ? '아직 내 요청이 없어요' : '아직 내가 올린 요청이 없어요') : '아직 올라온 요청이 없어요'}</b>
            {loaded && (older ? '아래 버튼으로 그 전 요청을 볼 수 있어요.' : narrowed ? '보기나 팀을 바꿔 보세요.' : null)}
            {loaded && !older && (!narrowed || nAll > 0) && (
              <div className="empty-act">
                {!narrowed && <button type="button" className="btn primary" onClick={() => onCompose()}><Icon name="plus" size={18} />업무 요청하기</button>}
                {nAll > 0 && <button type="button" className="btn" onClick={() => reset(onWho)('all')}>{`전체에서 보기 · ${nAll}건`}</button>}
              </div>
            )}
          </div>
        ) : (
          groups.filter((g) => g.items.length).map((g) => (
            <section key={g.k} className={'feed-grp ' + g.k} aria-label={g.label}>
              {heads && <h3 className="feed-grp-h">{g.label}<span className="mono">{`${g.total}건`}</span></h3>}
              <ol className="feed">
                {g.items.map((x) => <FeedCard key={x.r.id} x={x} onOpen={onOpen} me={me} toast={toast} onChanged={onChanged} onZoom={onZoom} />)}
              </ol>
            </section>
          ))
        )}
        {moreBtn}
      </div>
    </div>
  );
}
