'use client';
/* 요청 상세 팝업 (12-02 탭으로 나눔 · 12-04 피드백으로 담당 팀 화면을 '요청서 위주'로 · 12-09 완성본/수정본 하나로 · 12-10 탭 이름 '시안')
   12-09 사용자: "요청서를 받았고 확인했다 하고 진행률은 필요가 없을 것 같아 · 완성본과 수정본 올리는 걸 합쳤으면 · 여기서 댓글은 삭제"
   담당 팀  = 제목 → 업무 처리(상태 · 지금 할 일 · 일정) → 탭 [요청서] [시안] [진행 기록]
   요청자 · 그 밖의 직원 = 제목 → 지금 상황(진행 4칸 · 지금 할 일) → 탭 [시안] [요청서] [진행 기록]
   (이름은 팀과 상관없이 '시안' — model.js roundWord)
   댓글은 피드 카드에만(상세에는 없음)
   오른쪽 = 한눈에 보기(담당 팀은 요청 정보) + 요청서 버튼
   탭 내용은 모두 그려 두고 숨김 — 탭을 옮겨도 쓰던 글이 남음
   협업 요청(12-10, lib/shared/track.js)은 업무 처리 칸 · 지금 상황 위에 팀 탭 [디자인] [개발] — 고른 팀의 상태 · 지금 할 일 · 담당/일정 · 시안 · 확정만 보임.
     요청 전체 상태 · 요청서 · 진행 기록은 두 팀 같이 */
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chip, Icon, copyText } from './ui';
import { HistoryTab, useActivity, bigCount, ReadMark } from './Activity';
import Delivery, { useResults, SianCheck, PrepSlot } from './Delivery';
import RequestBody from './RequestBody';
import WorkCard, { NextStep } from './WorkCard';
import { ReqTags } from './RequestRow';
import { toMe } from './MyWorkView';
import { Avatar, DateBadge, ProgressBar } from './FeedView';
import { api } from '@/lib/client/api';
import { TEAM_MAP, teamColor, teamsOf } from '@/lib/shared/constants';
import { fmt, fmtDT, fmtMeet, fmtKst, bizDays, bizBetween } from '@/lib/shared/dates';
import { chList, shareText, requestUrl, sentRound, pendingRevs, roundWord, tabWord, LIVE_BY_STAFF, statusOf, stageOf, statusLabel, assigneeOf } from '@/lib/shared/model';
import { isSplit, tracksOf, trackR, trackRv } from '@/lib/shared/track';
import { needsConfirm } from '@/lib/shared/revs';
import { formOf, leadOf } from '@/lib/shared/forms';
import { guideOf } from '@/lib/shared/guide';
import { josa } from '@/lib/shared/josa';

/* 두 번 눌러 확정하는 버튼 — busy 동안은 못 누르고 '…하는 중' + 도는 표시 */
function ConfirmBtn({ label, confirm, onConfirm, busy = false, busyLabel = '처리하는 중…' }) {
  const [armed, setArmed] = useState(false);
  return (
    <button type="button" className="btn danger" disabled={busy} aria-busy={busy} onClick={() => { if (busy) return; if (!armed) { setArmed(true); return; } onConfirm(); }}>
      {busy ? <><span className="ld-spin" aria-hidden="true" />{busyLabel}</> : armed ? confirm : label}
    </button>
  );
}

/* 흰 칸 하나 — 제목 + (긴 설명) + 내용 */
function Sec({ title, count, guide, children, cls }) {
  return (
    <section className={'fs' + (cls ? ' ' + cls : '')}>
      <header className="fs-h"><h4>{title}{count > 0 && <span className="mono">{count}</span>}</h4></header>
      {guide && <p className="fs-guide hint-long">{guide}</p>}
      <div className="fs-body">{children}</div>
    </section>
  );
}

function Row({ k, children, cls }) {
  return <><dt className={cls}>{k}</dt><dd className={cls}>{children}</dd></>;
}

export default function Drawer(props) {
  if (!props.row) return null;
  return <DrawerBody key={props.row.r.id} {...props} />;
}

/* 협업 요청의 팀 탭 — 팀 이름 + 그 팀 상태. 할 일이 있는 팀엔 점 */
function TrackTabs({ tabs, tk, onPick }) {
  return (
    <div className="trk-tabs" role="tablist" aria-label="팀마다 진행">
      {tabs.map((x) => (
        <button key={x.team} type="button" role="tab" aria-selected={x.team === tk} style={{ '--tc': teamColor(x.team) }} onClick={() => onPick(x.team)}>
          <b>{x.team}</b><span className={'trk-st st-' + x.st}>{statusLabel(x.st)}</span>{x.dot && <i className="tab-dot" title="할 일이 있어요" />}
        </button>
      ))}
    </div>
  );
}

function DrawerBody({ row, me, roster, onClose, onEdit, onAlert, refresh, onRead, toast, onZoom, onExport, rowMap, onOpen }) {
  const { r: whole, rv: rvAll, s: sAll, st: stAll, live, draft, team } = row;
  // 담당 팀이라도 다른 팀에 낸 자기 요청은 요청자 화면으로
  const work = me.isAdmin && !(whole.mine && !toMe(row, me));
  // 협업 요청 = 팀마다 따로 (12-10). 처음 고른 팀: 담당 팀은 내 팀, 요청자는 확정할 차례인 팀, 아니면 주 팀
  const split = isSplit(whole);
  const tl0 = tracksOf(whole);
  const tabs = tl0.map((t) => {
    const tr = trackR(whole, t), trv = trackRv(whole, rvAll, t), ts = statusOf(tr, trv);
    return { team: t, st: stageOf(tr, trv), dot: work ? pendingRevs(tr) > 0 && ts !== 'done' : !!(whole.mine && needsConfirm(tr, ts, trv)) };
  });
  const [tk, setTk] = useState(() => (!split ? '' : (work && tl0.includes(me.staff) ? me.staff : tabs.find((x) => x.dot)?.team) || tl0[0]));
  const r = split ? trackR(whole, tk) : whole; // 고른 팀만 떼어 본 요청 (협업이 아니면 그대로)
  const rv = split ? trackRv(whole, rvAll, tk) : rvAll;
  const s = split ? statusOf(r, rv) : sAll;
  const st = split ? stageOf(r, rv) : stAll;
  const who = split ? assigneeOf(r, rv) : row.who;
  const [ask, setAsk] = useState(null); // '시안' 탭의 수정 요청 칸 · 보내기 칸 열기 { k, mark?, n }
  const [busy, setBusy] = useState('');
  const [deleting, setDeleting] = useState(false); // 요청 삭제 중 — 창을 잠그고 '삭제하는 중' 표시
  const [picked, setTab] = useState(''); // 누른 탭 — 누르기 전엔 처음 연 때 정한 탭(tab0)
  const tab0 = useRef('');
  const actAll = useActivity(whole, rvAll, onRead);
  // 협업 요청이면 고른 팀의 글(수정 요청 · 보낸 글)만 — 주 팀 글은 track 없음
  const act = !split || !actAll.data ? actAll : { ...actAll, data: { ...actAll.data, posts: actAll.data.posts.filter((p) => !(p.rev || p.cat === 'done') || (p.track || '') === (r.track || '')) } };
  const res = useResults(r, s !== 'withdrawn');
  const tabsRef = useRef(null);
  // 탭 옮기기 — 아래로 내려가 있었으면 탭 줄이 있던 자리로 (붙어 있는 동안은 nav 의 자리가 달라지므로 바로 위 칸의 끝으로 셈)
  const go = (k) => {
    setTab(k);
    const nav = tabsRef.current;
    const box = nav?.closest('.drawer');
    if (!box) return;
    const y = nav.previousElementSibling.getBoundingClientRect().bottom - box.getBoundingClientRect().top + box.scrollTop - (box.querySelector('.dh-bar')?.offsetHeight || 0);
    if (box.scrollTop > y) box.scrollTo({ top: Math.max(0, y) });
  };
  const cfg = formOf(whole.team);
  const L = cfg.live.short;
  const LEAD = leadOf(whole); // 기본 작업 기간 — VMD 프로젝트는 10영업일 (12-11)
  const n = bizDays(live);
  const running = s === 'review' || s === 'progress';
  // 요청자는 완료 전까지 언제든 고칠 수 있음(12-09 사용자) — 고치면 실제 일하는 사람에게 알림
  const canEdit = sAll !== 'withdrawn' && (me.isAdmin || (whole.mine && !['done', 'cancel'].includes(sAll)));
  const lead = bizBetween(r.requestDate, r.live);
  const link = requestUrl(r.id, me.site || (typeof location !== 'undefined' ? location.origin : ''));
  const N = sentRound(r); // 요청자에게 보낸 차수
  const nHist = actAll.data ? bigCount(actAll.data) : 0;
  const createRecv = actAll.data?.events?.find((e) => e.type === 'create')?.recv;
  const ownerLogin = !r.ownerRef || !!roster.find((p) => p.id === r.ownerRef)?.login;
  const g = guideOf({ r, rv, s, st, who, work, upl: res.data?.latest || 0, ownerLogin });
  // 보낸 시안이 확정을 기다리면 '지금 할 일' 상자 안에 그 시안을 바로 보여 줌 (12-10) — 요청자: 확정할 차례 · 담당 팀: 보내고 기다리는 중
  const sentWait = N > 0 && !r.confirmedAt && !pendingRevs(r);
  const sian = !!g && sentWait && (work ? g.tone === 'wait' : g.acts.some((a) => a.do === 'confirm'));
  // 담당 팀: 보낸 뒤 수정 요청이 오면 '보낼 준비' 칸(반영할 수정 요청 · 파일 올리기 · 보내기)을 '지금 할 일' 상자 안에 (12-10 — Delivery 가 slot 으로 옮겨 그림)
  // 첫 시안(아직 보낸 게 없음)은 예전처럼 '시안' 탭에서 — 올리는 도중 칸이 위로 옮겨 가지 않게
  const [slot, setSlot] = useState(null);
  const [fixSlot, setFixSlot] = useState(null); // 요청자 시안 상자 안의 수정 요청 칸 자리
  const prepTop = work && !!g && !sian && N > 0 && !['withdrawn', 'cancel', 'hold'].includes(s) && !!res.data && ((res.data.latest || 0) > N || pendingRevs(r) > 0);
  const sianBox = (p) => <SianCheck r={r} g={g} me={me} res={res} act={act} onMark={(src, name) => open('fix', { src, name })} onZoom={onZoom} toast={toast} fixRef={work ? null : setFixSlot} {...p} />;
  // 처음 탭: 담당 팀 · 받은 게 없음 · 위에 시안이 이미 보이면 요청서, 아니면 시안 (처음 연 때 한 번 정하고 그대로)
  if (!tab0.current) tab0.current = work || !N || sian ? 'body' : 'files';
  const tab = picked || tab0.current;
  const fixUp = sian && !work; // 요청자: 위 시안 상자 안에서 수정 요청
  // 팀 탭을 바꾸면 열어 둔 수정 요청 · 보내기 칸은 닫음
  const pickTrack = (t) => { setTk(t); setAsk(null); setSlot(null); setFixSlot(null); };
  const open = (k, mark) => { if (!(prepTop && k === 'send') && !(fixUp && k === 'fix')) go('files'); setAsk((a) => ({ k, mark, n: (a?.n || 0) + 1 })); };

  async function confirmFinal() {
    setBusy('confirm');
    const rest = split ? tl0.filter((t) => t !== (r.track || tl0[0]) && statusOf(trackR(whole, t), trackRv(whole, rvAll, t)) !== 'done') : [];
    const doneMsg = rest.length ? `${r.team} 일을 확정했어요. ${rest.join(' · ')} 일이 끝나면 요청 전체가 완료돼요.` : '이 요청은 완료됐어요.';
    try { await api(`/api/requests/${r.id}`, { method: 'PATCH', body: { action: 'confirm', ...(r.track ? { track: r.track } : {}) } }); toast(rest.length ? `${r.mine ? '' : '요청자 대신 '}${doneMsg}` : r.mine ? '확정했어요. 이 요청은 완료됐고, 담당 팀에 알림이 갔어요.' : '요청자 대신 확정했어요. 이 요청은 완료됐어요.'); refresh(); }
    catch (e) { toast(e?.message || '보내지 못했어요.'); }
    finally { setBusy(''); }
  }
  async function withdraw() {
    try { await api(`/api/requests/${whole.id}`, { method: 'PATCH', body: { action: 'withdraw' } }); toast('요청을 철회했어요.'); refresh(); }
    catch (e) { toast(e?.message || '철회하지 못했어요. 다시 시도해 주세요.'); }
  }
  // 삭제 = 되돌릴 수 없는 일이라 토스트 말고 [확인]을 눌러야 닫히는 알림 창으로 알림 (12-07 사용자: "삭제가 완료됐다는 alert 창이라도")
  // 드롭박스 파일까지 지우느라 몇 초 걸려서, 그동안은 버튼 · 화면에 '삭제하는 중'을 띄우고 창을 잠금 → 끝나면 창을 닫고 알림 (12-07 사용자: "로딩 표시가 있어야")
  async function remove() {
    if (deleting) return;
    setDeleting(true);
    try {
      const j = await api(`/api/requests/${r.id}`, { method: 'DELETE' });
      onClose();
      onAlert('요청을 삭제했어요', `‘${r.title}’\n요청이 목록에서 지워졌어요.${j?.keptFolder ? '\n결과물이 들어 있는 드롭박스 폴더는 남겨 뒀어요.' : ''}`);
      refresh();
    } catch (e) {
      setDeleting(false);
      onAlert('삭제하지 못했어요', `${e?.message || '잠시 뒤 다시 시도해 주세요.'}`);
    }
  }
  const tryEdit = () => {
    if (!me.isAdmin && sAll === 'done') { onAlert('완료된 요청이에요', `고칠 곳은 ‘${tabWord(r, s)}’ 탭의 [수정 요청하기]로 남겨 주세요.\n추가 작업은 새 요청으로 남겨 주세요.`); open('fix'); return; }
    if (!me.isAdmin && sAll === 'cancel') { onAlert('취소된 요청이에요', '다시 진행하려면 새 요청으로 남겨 주세요.'); return; }
    onEdit(whole.id);
  };
  function doAct(k) {
    if (k === 'upload') { if (!prepTop) go('files'); document.getElementById(`dl-up-${r.id}`)?.click(); }
    else if (k === 'send' || k === 'fix') open(k);
    else if (k === 'files') go('files');
    else if (k === 'confirm') confirmFinal();
    else if (k === 'share') copyText(shareText(whole, rvAll, link), toast, 'Flow 에 올릴 글을 복사했어요. 요청 링크도 들어 있어요.');
    else if (k === 'edit') tryEdit();
  }

  const tl = teamsOf(whole);
  const sub = [tl.length > 1 ? `${tl.join(' + ')} 협업 요청` : team ? `${team}팀에 요청` : '', r.type, r.kind === 'quick' ? '' : chList(whole).join(', ')].filter(Boolean).join(' · ');
  const dot = pendingRevs(r) > 0 && !['done', 'cancel', 'withdrawn'].includes(s);
  const filesTab = s !== 'withdrawn' ? [['files', 'image', tabWord(r, s), s === 'done' ? 0 : N, dot]] : []; // 완료 = '완성 시안' (숫자 없이)
  const bodyTab = ['body', 'doc', '요청서'];
  const histTab = ['hist', 'clock', '진행 기록', nHist];
  const TABS = work ? [bodyTab, ...filesTab, histTab] : [...filesTab, bodyTab, histTab];
  const filesGuide = me.isAdmin
    ? '올린 파일은 보내기 전에는 요청자에게 안 보여요.\n파일은 줄이지 않고 원본 그대로 드롭박스에 저장돼요.'
    : '누르면 크게 보이고, 원본으로 받을 수 있어요.\n고칠 곳이 있으면 [수정 요청하기]로 이미지 위에 표시해 보내요.';

  return (
    <aside className="drawer fp fp2" role="dialog" aria-modal="true" aria-labelledby="d-title" tabIndex={-1}>
      <div className="dh-bar">
        <span className="no">{r.no}{r.kind === 'quick' ? ' · 간단 요청' : ''}</span>
        <button type="button" className="btn ghost icon-btn" aria-label="닫기" disabled={deleting} onClick={onClose}><Icon name="close" size={18} /></button>
      </div>
      {deleting && createPortal(
        <div className="del-busy" role="status" aria-live="polite">
          <div className="del-busy-card">
            <span className="ld-spin" aria-hidden="true" />
            <b>요청을 삭제하는 중이에요</b>
            <small>{'드롭박스 파일까지 지우느라 몇 초 걸릴 수 있어요.\n끝나면 창이 닫히고 알림이 떠요.'}</small>
          </div>
        </div>,
        document.body,
      )}

      <div className="fp-cols">
        <div className="fp-main">
          {/* 제목 */}
          <header className="fp-top">
            <div className="fc-head">
              <Avatar name={r.name} size={42} />
              <div className="fc-who">
                <b>{r.name}{r.mine && <em className="me">나</em>}</b>
                <small>{r.dept}{r.proxy ? ` · ${r.proxy.name} 대신 등록` : ''}{` · ${fmtKst(r.createdAt)} 요청`}{r.editedAt ? ` · ${fmtDT(r.editedAt)} 수정됨` : ''}</small>
              </div>
              <span className="fc-teams">{tl.map((t) => <span key={t} className="fc-team" style={{ '--tc': teamColor(t) }}>{t}</span>)}</span>
            </div>
            <div className="fc-title">
              {!work && <DateBadge date={live} color={teamColor(team)} />}
              <div>
                <h3 id="d-title">{r.title}</h3>
                <p><span>{sub}</span><ReqTags x={row} brief /></p>
              </div>
            </div>
          </header>

          {/* 담당 팀 = 업무 처리 칸 / 요청자 · 그 밖의 직원 = 지금 상황 (탭 위에 늘 보임) */}
          {work
            ? <WorkCard key={tk} r={r} rv={rv} s={s} st={st} me={me} g={g} toast={toast} refresh={refresh} onAct={doAct} busy={busy} tabs={split && <TrackTabs tabs={tabs} tk={tk} onPick={pickTrack} />} step={sian ? sianBox : prepTop ? () => <PrepSlot g={g} slotRef={setSlot} /> : null} />
            : (
              <Sec title="지금 상황" cls="fs-now">
                {split && <TrackTabs tabs={tabs} tk={tk} onPick={pickTrack} />}
                <ProgressBar r={r} rv={rv} s={s} noNow />
                {sian
                  ? sianBox({ busy, onAct: doAct })
                  : <NextStep g={g} busy={busy} onAct={doAct} />}
              </Sec>
            )}

          <nav className="fp-tabs" role="tablist" aria-label="상세 보기" ref={tabsRef}>
            {TABS.map(([k, ic, label, c, d]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => go(k)}>
                <Icon name={ic} size={17} />{label}{c > 0 && <span className="mono">{c}</span>}{d && <i className="tab-dot" title="아직 반영 전인 수정 요청이 있어요" />}
              </button>
            ))}
          </nav>

          {/* 요청서 */}
          <div className="fp-panel" role="tabpanel" hidden={tab !== 'body'}>
            <Sec title="요청서" guide={`${josa(r.name, '이')} 보낸 내용이에요.\n고친 곳은 ‘진행 기록’에 날짜와 함께 남아요.`}>
              <RequestBody r={whole} devFirst={work && (split ? tk : me.staff) === '개발'} toast={toast} onZoom={onZoom} rowMap={rowMap} onOpen={onOpen} />
            </Sec>
          </div>

          {/* 시안: 1차 시안 → (수정 요청 → 2차 시안 …) → 이대로 확정 */}
          {s !== 'withdrawn' && (
            <div className="fp-panel" role="tabpanel" hidden={tab !== 'files'}>
              <Sec title={tabWord(r, s)} count={s === 'done' ? 0 : N} cls="fs-files" guide={filesGuide}>
                <Delivery key={tk} r={r} s={s} me={me} act={act} res={res} toast={toast} onZoom={onZoom} refresh={refresh} ask={ask} ownerLogin={ownerLogin} onConfirm={confirmFinal} busy={busy} slot={prepTop ? slot : null} fixSlot={fixUp ? fixSlot : null} />
              </Sec>
            </div>
          )}

          {/* 진행 기록 */}
          <div className="fp-panel" role="tabpanel" hidden={tab !== 'hist'}>
            <Sec title="진행 기록" count={nHist} cls="fs-hist" guide={'누가 · 언제 · 무엇을 했는지 저절로 남아요.\n요청서를 고치면 어느 칸을 추가 · 수정했는지도 남아요.'}>
              <HistoryTab r={whole} act={actAll} me={me} toast={toast} />
            </Sec>
          </div>
        </div>

        {/* 오른쪽: 한눈에 보기 + 요청서 버튼 */}
        <aside className="fp-side2" aria-label={work ? '요청 정보' : '한눈에 보기'}>
          <div className="sd-card">
            <div className="sd-h"><b>{work ? '요청 정보' : '한눈에 보기'}</b></div>
            <dl className="sd">
              {!work && <Row k="상태"><Chip s={stAll} /></Row>}
              <Row k="요청자">
                <span className="sd-who"><Avatar name={r.name} size={26} /><span><b>{r.name}</b><small>{r.dept}{r.proxy ? ` · ${r.proxy.name} 대신 등록` : ''}</small></span></span>
              </Row>
              {!work && (
                <Row k="담당">
                  {/* 오른쪽 칸은 요청 전체 — 협업이면 주 팀 담당 (고른 팀 탭과 상관없이) */}
                  {row.who ? <span className="sd-who"><Avatar name={row.who} size={26} /><span><b>{row.who}</b><small>{whole.team ? `${whole.team}팀` : ''}</small></span></span> : <span className="dim">{whole.team ? `${whole.team}팀 · 배정 전` : '배정 전'}</span>}
                </Row>
              )}
              {tl.length > 1 && (
                <Row k="함께">
                  {tl.slice(1).map((t) => {
                    const nm = (split && assigneeOf(trackR(whole, t), trackRv(whole, rvAll, t))) || TEAM_MAP[t].person;
                    return <span key={t} className="sd-who"><Avatar name={nm} size={26} /><span><b>{nm}</b><small>{`${t}팀 · 협업`}</small></span></span>;
                  })}
                </Row>
              )}
              {/* 촉박 접수(촉박 사유가 있는 요청)면 라이브 날짜와 사유를 빨갛게 — 어느 탭에서나 보이게 (12-09) */}
              <Row k={L} cls={r.urgent ? 'sd-urg' : undefined}>
                <span>{live ? fmt(live) : row.tbd ? LIVE_BY_STAFF : '미정'}<small className="sd-tag">{row.tbd ? '담당자가 정해요' : rvAll.live ? '확정' : '희망'}</small></span>
                {running && n != null && <span className={'fp-dday' + (n < LEAD ? ' w' : '')}>{n < 0 ? '지남' : n === 0 ? '오늘' : `영업일 ${n}일 남음`}</span>}
              </Row>
              {!work && draft && <Row k={cfg.draft.short}><span>{fmt(draft)}<small className="sd-tag">{rvAll.draft ? '확정' : '희망'}</small></span></Row>}
              {!work && <Row k="작업 시작">{rv.start ? fmt(rv.start) : <span className="dim">아직</span>}</Row>}
              {lead != null && lead >= 0 && <Row k="작업 기간"><span className={lead < LEAD ? 'sd-w' : ''}>{`영업일 ${lead}일`}</span><small className="sd-sub">{`요청일 → 희망 ${L} (기본 ${LEAD}일)`}</small></Row>}
              {r.urgent && <Row k="촉박 사유" cls="sd-urg"><span className="sd-why">{r.urgent}</span></Row>}
              {!work && rv.meeting && <Row k="미팅">{fmtMeet(rv.meeting)}</Row>}
              {!work && rv.note && <Row k="메모"><span className="sd-note">{rv.note}</span></Row>}
              {whole.fb?.count > 0 && <Row k="수정 요청"><span className="fp-rev">{`${whole.fb.count}회`}</span></Row>}
              {createRecv?.length > 0 && <Row k="알림 확인"><span className="sd-recv"><small>새 요청 알림</small><ReadMark recv={createRecv} /></span></Row>}
            </dl>
          </div>

          <div className="sd-card sd-doc">
            <div className="sd-h"><b>요청서</b></div>
            <div className="sd-btns">
              {canEdit && <button type="button" className="btn" onClick={tryEdit}><Icon name="pencil" size={16} />요청서 고치기</button>}
              <button type="button" className="btn" onClick={() => copyText(shareText(whole, rvAll, link), toast, 'Flow 공유용 요약을 복사했어요. 요청 링크도 들어 있어요.')}><Icon name="link" size={16} />Flow 공유용 요약 복사</button>
              <button type="button" className="btn" onClick={() => copyText(link, toast, '요청 링크를 복사했어요. 누르면 이 요청이 바로 열려요.')}><Icon name="link" size={16} />링크만 복사</button>
              {me.isAdmin && (
                <>
                  <button type="button" className="btn" onClick={() => onExport('docx', [r.id], 'one')}><Icon name="doc" size={16} />워드로 받기</button>
                  <button type="button" className="btn" onClick={() => onExport('xlsx', [r.id], 'one')}><Icon name="layers" size={16} />엑셀로 받기</button>
                </>
              )}
              {whole.mine && ['review', 'hold'].includes(sAll) && <ConfirmBtn label="요청 철회" confirm="철회하려면 한 번 더 누르세요" onConfirm={withdraw} />}
              {me.isAdmin && <ConfirmBtn label="요청 삭제" confirm="되돌릴 수 없어요. 한 번 더 누르세요" onConfirm={remove} busy={deleting} busyLabel="삭제하는 중…" />}
            </div>
          </div>
        </aside>
      </div>
    </aside>
  );
}
