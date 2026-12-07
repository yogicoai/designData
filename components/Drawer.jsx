'use client';
/* 요청 상세 팝업 (12-02 탭으로 나눔 · 12-04 피드백으로 담당 팀 화면을 '요청서 위주'로)
   담당 팀  = 제목 → 업무 처리(상태 · 지금 할 일 · 일정) → 탭 [요청서] [완성본] [수정 요청] [댓글] [진행 기록]
   요청자 · 그 밖의 직원 = 제목 → 탭 [진행 상황] [완성본] [수정 요청] [댓글] [요청서]
   오른쪽 = 한눈에 보기(담당 팀은 요청 정보) + 요청서 버튼
   탭 내용은 모두 그려 두고 숨김 — 탭을 옮겨도 쓰던 글이 남음 */
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chip, Icon, copyText } from './ui';
import { Talk, HistoryTab, useActivity, bigCount, ReadMark } from './Activity';
import ResultsPanel from './ResultsPanel';
import RequestBody from './RequestBody';
import WorkCard, { NextStep } from './WorkCard';
import { ReqTags } from './RequestRow';
import { toMe } from './MyWorkView';
import { Avatar, DateBadge, personColor, ProgressBar } from './FeedView';
import { api } from '@/lib/client/api';
import { LEAD, TEAM_MAP, teamColor, teamsOf } from '@/lib/shared/constants';
import { fmt, fmtDT, fmtMeet, fmtKst, bizDays, bizBetween } from '@/lib/shared/dates';
import { chList, shareText, requestUrl, isOpenStatus } from '@/lib/shared/model';
import { formOf } from '@/lib/shared/forms';
import { guideOf } from '@/lib/shared/guide';
import { josa } from '@/lib/shared/josa';
import { isRevCat, TALK } from '@/lib/shared/posts';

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

function Row({ k, children }) {
  return <><dt>{k}</dt><dd>{children}</dd></>;
}

export default function Drawer(props) {
  if (!props.row) return null;
  return <DrawerBody key={props.row.r.id} {...props} />;
}

function DrawerBody({ row, me, roster, onClose, onEdit, onAlert, refresh, onRead, toast, onZoom, onExport }) {
  const { r, rv, s, st, live, draft, who, team } = row;
  // 담당 팀이라도 다른 팀에 낸 자기 요청은 요청자 화면으로
  const work = me.isAdmin && !(r.mine && !toMe(row, me));
  const [ask, setAsk] = useState(null); // 쓰는 칸을 그 항목으로 열기
  const [busy, setBusy] = useState('');
  const [deleting, setDeleting] = useState(false); // 요청 삭제 중 — 창을 잠그고 '삭제하는 중' 표시
  const [tab, setTab] = useState(work ? 'body' : 'now');
  const act = useActivity(r, rv, onRead);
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
  const cfg = formOf(r.team);
  const L = cfg.live.short;
  const n = bizDays(live);
  const isOpen = isOpenStatus(s);
  const running = s === 'review' || s === 'progress';
  const canEdit = s !== 'withdrawn' && (me.isAdmin || r.mine);
  const lead = bizBetween(r.requestDate, r.live);
  const owner = roster.find((p) => p.id === r.ownerRef) || roster.find((p) => `${p.name} ${p.title}` === r.name);
  const assignee = roster.find((p) => p.name === who);
  const posts = act.data?.posts || [];
  const nRev = act.data ? posts.filter((p) => p.rev).length : r.revs?.total || 0;
  const nTalk = act.data ? posts.filter((p) => !p.rev && p.cat !== 'done').length : 0;
  const nReport = act.data ? posts.filter((p) => p.cat === 'done').length : 0;
  const link = requestUrl(r.id, me.site || (typeof location !== 'undefined' ? location.origin : ''));
  const revPend = (r.revs?.open || 0) + (r.revs?.doing || 0) + (r.revs?.done || 0);
  const nHist = act.data ? bigCount(act.data) : 0;
  const nFiles = r.results?.count || 0;
  const createRecv = act.data?.events?.find((e) => e.type === 'create')?.recv;
  // 최신 완성본을 보고 남긴 수정 요청 중 아직 반영 전인 것이 있으면 고친 파일은 다음 차수로 (재수정 요청은 원래 글 안에 이어 붙어 있음)
  const flat = (list) => list.flatMap((p) => [p, ...flat(p.followUps || [])]);
  const latestRound = r.results?.round || 0;
  const nextFix = latestRound && flat(posts).some((p) => p.rev && ['open', 'seen', 'doing', undefined].includes(p.rs) && (p.round || 0) >= latestRound) ? latestRound + 1 : 0;
  const g = guideOf({ r, rv, s, st, who, work, nextFix, ownerLogin: !r.ownerRef || !!roster.find((p) => p.id === r.ownerRef)?.login });
  const canMark = (r.mine || me.isAdmin) && !['cancel', 'withdrawn'].includes(s);
  // 쓰는 칸 열기: 수정 · 보완 요청 → '수정 요청' 탭, 그 밖(댓글) → '댓글' 탭
  const toTalk = (cat, mark) => {
    go(cat && isRevCat(cat) ? 'rev' : 'talk');
    if (cat) setAsk((a) => ({ cat, mark, n: (a?.n || 0) + 1 }));
  };

  async function confirmFinal() {
    setBusy('confirm');
    try { await api(`/api/requests/${r.id}`, { method: 'PATCH', body: { action: 'confirm' } }); toast(r.mine ? '확인했어요. 이 요청은 완료됐고, 담당 팀에 알림이 갔어요.' : '요청자 대신 확인했어요. 이 요청은 완료됐어요.'); refresh(); }
    catch (e) { toast(e?.message || '보내지 못했어요.'); }
    finally { setBusy(''); }
  }
  async function withdraw() {
    try { await api(`/api/requests/${r.id}`, { method: 'PATCH', body: { action: 'withdraw' } }); toast('요청을 철회했어요.'); refresh(); }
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
    if (!me.isAdmin && s === 'progress') { onAlert('작업이 시작된 요청이에요', '요청서를 고치는 대신 ‘수정 요청’ 탭에 남겨 주세요.\n담당 팀에 바로 알림이 가요.'); toTalk('fix'); return; }
    if (!me.isAdmin && s === 'done') { onAlert('완료된 요청이에요', '고칠 점은 ‘수정 요청’ 탭에 남겨 주세요.\n추가 작업은 새 요청으로 남겨 주세요.'); toTalk('fix'); return; }
    if (!me.isAdmin && s === 'cancel') { onAlert('취소된 요청이에요', '다시 진행하려면 새 요청으로 남겨 주세요.'); return; }
    onEdit(r.id);
  };
  function doAct(k) {
    if (k === 'upload') { go('files'); document.getElementById(`res-file-${r.id}`)?.click(); }
    else if (k === 'fix') toTalk('fix');
    else if (k === 'talk') toTalk(TALK);
    else if (k === 'revs') go('rev');
    else if (k === 'confirm') confirmFinal();
    else if (k === 'files') go('files');
    else if (k === 'report') { go('files'); setTimeout(() => document.getElementById(`report-${r.id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60); }
    else if (k === 'share') copyText(shareText(r, rv, link), toast, 'Flow 에 올릴 글을 복사했어요. 요청 링크도 들어 있어요.');
    else if (k === 'edit') tryEdit();
  }

  const tl = teamsOf(r);
  const sub = [tl.length > 1 ? `${tl.join(' + ')} 협업 요청` : team ? `${team}팀에 요청` : '', r.type, r.kind === 'quick' ? '' : chList(r).join(', ')].filter(Boolean).join(' · ');
  const dot = revPend > 0 && !['done', 'cancel', 'withdrawn'].includes(s);
  const common = [...(s !== 'withdrawn' ? [['files', 'image', '완성본', nFiles]] : []), ['rev', 'redo', '수정 요청', nRev, dot], ['talk', 'chat', '댓글', nTalk]];
  const TABS = work ? [['body', 'doc', '요청서'], ...common, ['hist', 'clock', '진행 기록', nHist]] : [['now', 'target', '진행 상황'], ...common, ['body', 'doc', '요청서']];
  const revGuide = me.isAdmin
    ? '[확인했어요] → [수정 시작] → 고친 파일 올리기 → [반영 완료] 순서로 눌러 주세요.\n누를 때마다 요청자에게 알림이 가요.'
    : canMark
      ? '고칠 곳을 적고, 완성본 이미지에 위치를 찍어 보내 주세요.\n반영되면 [확인 완료]나 [다시 수정 요청]을 눌러 주세요.'
      : '요청자와 담당 팀이 주고받은 수정 요청이에요.\n의견은 ‘댓글’ 탭에 남겨 주세요.';
  const history = (
    <Sec title="진행 기록" count={nHist} cls="fs-hist" guide={'누가 · 언제 · 무엇을 했는지 저절로 남아요.'}>
      <HistoryTab r={r} act={act} me={me} toast={toast} />
    </Sec>
  );
  const talkProps = { r, s, me, roster, toast, onZoom, onChanged: refresh, act, ask, withResults: false };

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
              <Avatar name={r.name} color={personColor(owner)} size={42} />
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

          {work && <WorkCard r={r} rv={rv} s={s} st={st} me={me} g={g} toast={toast} refresh={refresh} onAct={doAct} busy={busy} />}

          <nav className="fp-tabs" role="tablist" aria-label="상세 보기" ref={tabsRef}>
            {TABS.map(([k, ic, label, c, d]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => go(k)}>
                <Icon name={ic} size={17} />{label}{c > 0 && <span className="mono">{c}</span>}{d && <i className="tab-dot" title="아직 끝나지 않은 수정 요청이 있어요" />}
              </button>
            ))}
          </nav>

          {/* 진행 상황 (요청자 · 그 밖의 직원): 진행 5칸 + 지금 할 일 + 진행 기록 */}
          {!work && (
            <div className="fp-panel" role="tabpanel" hidden={tab !== 'now'}>
              <Sec title="지금 상황" cls="fs-now">
                <ProgressBar r={r} rv={rv} s={s} noNow />
                <NextStep g={g} busy={busy} onAct={doAct} />
              </Sec>
              {history}
            </div>
          )}

          {/* 요청서 */}
          <div className="fp-panel" role="tabpanel" hidden={tab !== 'body'}>
            <Sec title="요청서" guide={`${josa(r.name, '이')} 처음 보낸 내용이에요.`}>
              <RequestBody r={r} toast={toast} onZoom={onZoom} />
            </Sec>
          </div>

          {/* 완성본 (1차 · 2차 … 최신 먼저) */}
          {s !== 'withdrawn' && (
            <div className="fp-panel" role="tabpanel" hidden={tab !== 'files'}>
              <Sec title="완성본" count={nFiles} cls="fs-files"
                guide={me.isAdmin ? '올리면 저절로 ‘검토’가 되고, 요청자에게 알림이 가요.\n파일은 줄이지 않고 원본 그대로 드롭박스에 저장돼요.' : '누르면 크게 보이고, 원본으로 받을 수 있어요.' + (canMark ? '\n고칠 곳은 이미지의 [수정 위치 표시]로 찍어 보내요.' : '')}>
                <ResultsPanel bare r={r} s={s} me={me} toast={toast} onZoom={onZoom} onChanged={refresh} onMark={canMark ? (src, name) => toTalk('fix', { src, name }) : null} />
              </Sec>
              {(me.isAdmin || nReport > 0) && (
                <div id={`report-${r.id}`} className="report-anchor">
                  <Sec title="완료 보고 · 고친 곳" count={nReport} cls="fs-talk fs-report"
                    guide={me.isAdmin ? '고친 화면을 캡처해 붙이거나 완성본을 눌러, 고친 곳에 표시해 보내요.\n요청자가 [확인 완료]를 누르면 완료돼요.' : '담당 팀이 고친 곳을 표시해 보냈어요.\n괜찮으면 [확인 완료]를 눌러 주세요.'}>
                    <Talk {...talkProps} only="done" />
                  </Sec>
                </div>
              )}
            </div>
          )}

          {/* 수정 요청: 쓰는 칸(위) + 수정 · 보완 요청과 단계 */}
          <div className="fp-panel" role="tabpanel" hidden={tab !== 'rev'}>
            <Sec title="수정 요청" count={nRev} cls="fs-talk fs-rev" guide={revGuide}><Talk {...talkProps} only="rev" /></Sec>
          </div>

          {/* 댓글: 수정 요청이 아닌 이야기 */}
          <div className="fp-panel" role="tabpanel" hidden={tab !== 'talk'}>
            <Sec title="댓글" count={nTalk} cls="fs-talk" guide={'궁금한 점이나 보낼 자료를 남겨요.\n담당 팀과 요청자에게 알림이 가요.'}><Talk {...talkProps} only="talk" /></Sec>
          </div>

          {work && <div className="fp-panel" role="tabpanel" hidden={tab !== 'hist'}>{history}</div>}
        </div>

        {/* 오른쪽: 한눈에 보기 + 요청서 버튼 */}
        <aside className="fp-side2" aria-label={work ? '요청 정보' : '한눈에 보기'}>
          <div className="sd-card">
            <div className="sd-h"><b>{work ? '요청 정보' : '한눈에 보기'}</b></div>
            <dl className="sd">
              {!work && <Row k="상태"><Chip s={st} />{rv.pct != null && rv.pct !== '' && isOpen && <span className="sd-pct">{`${rv.pct}%`}</span>}</Row>}
              <Row k="요청자">
                <span className="sd-who"><Avatar name={r.name} color={personColor(owner)} size={26} /><span><b>{r.name}</b><small>{r.dept}{r.proxy ? ` · ${r.proxy.name} 대신 등록` : ''}</small></span></span>
              </Row>
              {!work && (
                <Row k="담당">
                  {who ? <span className="sd-who"><Avatar name={who} color={personColor(assignee) || teamColor(team)} size={26} /><span><b>{who}</b><small>{team ? `${team}팀` : ''}</small></span></span> : <span className="dim">{team ? `${team}팀 · 배정 전` : '배정 전'}</span>}
                </Row>
              )}
              {tl.length > 1 && (
                <Row k="함께">
                  {tl.slice(1).map((t) => {
                    const nm = TEAM_MAP[t].person;
                    const p = roster.find((x) => x.name === nm);
                    return <span key={t} className="sd-who"><Avatar name={nm} color={personColor(p) || teamColor(t)} size={26} /><span><b>{nm}</b><small>{`${t}팀 · 협업`}</small></span></span>;
                  })}
                </Row>
              )}
              <Row k={L}>
                <span>{live ? fmt(live) : '미정'}<small className="sd-tag">{rv.live ? '확정' : '희망'}</small></span>
                {running && n != null && <span className={'fp-dday' + (n < LEAD ? ' w' : '')}>{n < 0 ? '지남' : n === 0 ? '오늘' : `영업일 ${n}일 남음`}</span>}
              </Row>
              {!work && draft && <Row k={cfg.draft.short}><span>{fmt(draft)}<small className="sd-tag">{rv.draft ? '확정' : '희망'}</small></span></Row>}
              {!work && <Row k="작업 시작">{rv.start ? fmt(rv.start) : <span className="dim">아직</span>}</Row>}
              {lead != null && lead >= 0 && <Row k="작업 기간"><span className={lead < LEAD ? 'sd-w' : ''}>{`영업일 ${lead}일`}</span><small className="sd-sub">{`요청일 → 희망 ${L} (기본 ${LEAD}일)`}</small></Row>}
              {!work && rv.meeting && <Row k="미팅">{fmtMeet(rv.meeting)}</Row>}
              {!work && rv.now && isOpen && <Row k="지금 하는 일"><span className="sd-note">{rv.now}</span></Row>}
              {!work && rv.note && <Row k="메모"><span className="sd-note">{rv.note}</span></Row>}
              {r.fb?.count > 0 && <Row k="수정 요청"><span className="fp-rev">{`${r.fb.count}회`}</span></Row>}
              {createRecv?.length > 0 && <Row k="알림 확인"><span className="sd-recv"><small>새 요청 알림</small><ReadMark recv={createRecv} /></span></Row>}
            </dl>
          </div>

          <div className="sd-card sd-doc">
            <div className="sd-h"><b>요청서</b></div>
            <div className="sd-btns">
              {canEdit && <button type="button" className="btn" onClick={tryEdit}><Icon name="pencil" size={16} />요청서 고치기</button>}
              <button type="button" className="btn" onClick={() => copyText(shareText(r, rv, link), toast, 'Flow 공유용 요약을 복사했어요. 요청 링크도 들어 있어요.')}><Icon name="link" size={16} />Flow 공유용 요약 복사</button>
              <button type="button" className="btn" onClick={() => copyText(link, toast, '요청 링크를 복사했어요. 누르면 이 요청이 바로 열려요.')}><Icon name="link" size={16} />링크만 복사</button>
              {me.isAdmin && (
                <>
                  <button type="button" className="btn" onClick={() => onExport('docx', [r.id], 'one')}><Icon name="doc" size={16} />워드로 받기</button>
                  <button type="button" className="btn" onClick={() => onExport('xlsx', [r.id], 'one')}><Icon name="layers" size={16} />엑셀로 받기</button>
                </>
              )}
              {r.mine && ['review', 'hold'].includes(s) && <ConfirmBtn label="요청 철회" confirm="철회하려면 한 번 더 누르세요" onConfirm={withdraw} />}
              {me.isAdmin && <ConfirmBtn label="요청 삭제" confirm="되돌릴 수 없어요. 한 번 더 누르세요" onConfirm={remove} busy={deleting} busyLabel="삭제하는 중…" />}
            </div>
          </div>
        </aside>
      </div>
    </aside>
  );
}
