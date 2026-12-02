'use client';
/* 요청 상세 팝업 — 12-02 다시 정리 (사용자: "팝업 안이 뒤죽박죽 · 아무것도 모르는 사람이 와도 바로 쓸 수 있게 · 탭별로 나눠서 들어가게")
   왼쪽 = 제목 + 탭 [진행 상황] [완성본] [수정 요청] [댓글] [요청 내용]
     진행 상황 = 단계 막대 + '지금 할 일'(보는 사람에 맞춘 한 줄과 버튼) + 진행 기록
     수정 요청 = 수정·보완 요청만 (쓰는 칸이 위에 늘 열려 있고, 최신 완성본에 바로 위치를 찍음) · 댓글 = 그 밖의 이야기
   오른쪽 = 한눈에 보기: 상태 · 요청자 · 담당 · 일정 · 작업 기간 · 미팅 · 메모 (담당 팀은 [정보 바꾸기]로 같은 자리에서 고침) + 요청서 버튼
   상태는 오른쪽 한 곳에만 보이고, 자주 하는 상태 변경(작업 시작 · 완료 처리 · 다시 진행)은 '지금 할 일' 버튼으로.
   탭 내용은 모두 그려 두고 숨김 — 탭을 옮겨도 쓰던 글이 남음 */
import { useEffect, useRef, useState } from 'react';
import { Chip, Icon, RefImg, copyText } from './ui';
import MeetPicker from './MeetPicker';
import { Talk, HistoryTab, useActivity, bigCount, ReadMark } from './Activity';
import { MarksBlock } from './MarkEditor';
import { FileList } from './Attach';
import ResultsPanel from './ResultsPanel';
import { Avatar, DateBadge, personColor, ProgressBar } from './FeedView';
import { api } from '@/lib/client/api';
import { sanitizeHtml } from '@/lib/client/sanitize';
import { STATUS, ASSIGNEES, LEAD, TEAM_MAP, teamColor, teamsOf } from '@/lib/shared/constants';
import { fmt, fmtDT, fmtMeet, fmtKst, bizDays, bizBetween, kstToday } from '@/lib/shared/dates';
import { chList, shareText, requestUrl, isOpenStatus, statusLabel } from '@/lib/shared/model';
import { requesterCompletes } from '@/lib/shared/revs';
import { formOf } from '@/lib/shared/forms';
import { josa } from '@/lib/shared/josa';
import { isRevCat, TALK } from '@/lib/shared/posts';

function linkify(txt) {
  return (txt || '').split(/(https?:\/\/[^\s]+)/g).map((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noopener">{p}</a> : p));
}
function KV({ pairs }) {
  const rows = pairs.filter((p) => p[1] && (!Array.isArray(p[1]) || p[1].length));
  if (!rows.length) return null;
  return (
    <dl className="kv">
      {rows.map(([k, v, link]) => [<dt key={k + 't'}>{k}</dt>, <dd key={k + 'd'}>{link ? linkify(v) : v}</dd>])}
    </dl>
  );
}

function PlanDoc({ r, onZoom }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (r.planHtml) {
      el.innerHTML = sanitizeHtml(r.planHtml);
      el.querySelectorAll('img').forEach((i) => {
        i.addEventListener('click', () => onZoom(i.src));
        i.addEventListener('error', () => { const s = document.createElement('span'); s.className = 'hint'; s.textContent = '[이미지를 불러올 수 없어요]'; i.replaceWith(s); });
      });
    } else el.textContent = r.plan || '';
  }, [r.planHtml, r.plan, onZoom]);
  return <div ref={ref} className={'doc doc-view doc-panel' + (r.planHtml ? '' : ' plain')} />;
}

/* 처리 정보 저장 본문 — 바꾸는 값만 patch 로 */
const reviewBody = (r, rv, s, patch = {}) => ({
  status: s === 'withdrawn' ? 'review' : s,
  designer: rv.designer || r.assignee || '', start: rv.start || '', draft: rv.draft || r.draft || '', live: rv.live || r.live || '',
  meeting: rv.meeting || '', note: rv.note || '', now: rv.now || '', pct: rv.pct ?? '',
  ...patch,
});

/* 오른쪽 '정보 바꾸기' (담당 팀) — 상태 · 담당자 · 일정 · 미팅 · 지금 하는 일 · 메모를 한 번에 저장 */
function EditInfo({ r, rv, s, onDone, toast }) {
  const cfg = formOf(r.team);
  const [v, setV] = useState(() => ({ status: s === 'withdrawn' ? 'review' : s, designer: rv.designer || r.assignee || '', start: rv.start || '', draft: rv.draft || r.draft || '', live: rv.live || r.live || '', meeting: rv.meeting || '', note: rv.note || '', now: rv.now || '', pct: rv.pct ?? '' }));
  const [saving, setSaving] = useState(false);
  const set = (k, val) => setV((c) => ({ ...c, [k]: val }));
  const designers = [...ASSIGNEES, ...(v.designer && !ASSIGNEES.includes(v.designer) ? [v.designer] : [])];

  async function save() {
    if (v.draft && v.live && v.draft > v.live) { toast(`${cfg.draft.short} 날짜는 ${cfg.live.short} 날짜보다 앞이어야 해요.`); return; }
    if (v.status === 'cancel' && !v.note.trim()) { toast('취소하려면 메모에 사유를 적어 주세요. 요청자에게 보여요.'); document.getElementById('a-note')?.focus(); return; }
    setSaving(true);
    try {
      await api(`/api/reviews/${r.id}`, { method: 'PUT', body: { ...v, designer: v.designer.trim(), note: v.note.trim(), now: v.now.trim() } });
      toast('저장했어요. 바뀐 내용은 진행 기록에 남고 요청자에게 알림이 가요.');
      onDone(true);
    } catch (e) {
      toast(e?.code === 'forbidden' ? '담당 팀 계정만 저장할 수 있어요.' : e?.message || '저장하지 못했어요. 다시 시도해 주세요.');
    } finally { setSaving(false); }
  }

  return (
    <div className="ed">
      <div className="f"><label htmlFor="a-status">상태</label>
        <select id="a-status" value={v.status} onChange={(e) => set('status', e.target.value)}>{STATUS.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}</select></div>
      <div className="f"><label htmlFor="a-designer">담당자</label>
        <select id="a-designer" value={v.designer} onChange={(e) => set('designer', e.target.value)}>
          <option value="">배정 전</option>
          {designers.map((n) => <option key={n} value={n}>{n}</option>)}
        </select></div>
      <div className="f"><label htmlFor="a-start">작업 시작일</label><input id="a-start" type="date" value={v.start} onChange={(e) => set('start', e.target.value)} /></div>
      <div className="f"><label htmlFor="a-draft">{cfg.draft.short} 날짜</label><input id="a-draft" type="date" value={v.draft} onChange={(e) => set('draft', e.target.value)} /></div>
      <div className="f"><label htmlFor="a-live">{cfg.live.short} 날짜</label><input id="a-live" type="date" value={v.live} onChange={(e) => set('live', e.target.value)} /></div>
      <div className="f"><span className="lbl">미팅 <span className="opt">(선택)</span></span><MeetPicker value={v.meeting} onChange={(m) => set('meeting', m)} /></div>
      <div className="f"><label htmlFor="a-now">지금 하는 일 <span className="opt">요청자에게 보여요</span></label>
        <div className="ed-now">
          <input id="a-now" type="text" maxLength={120} value={v.now} placeholder="예: 상세 3번 섹션 작업 중" onChange={(e) => set('now', e.target.value)} />
          <select value={v.pct} aria-label="진행률" onChange={(e) => set('pct', e.target.value === '' ? '' : Number(e.target.value))}>
            <option value="">진행률</option>
            {[10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((n) => <option key={n} value={n}>{n}%</option>)}
          </select>
        </div></div>
      <div className="f"><label htmlFor="a-note">메모 <span className="opt">요청자에게 보여요</span></label>
        <textarea id="a-note" placeholder={v.status === 'cancel' ? '취소 사유 — 예: 프로모션 일정이 없어져 요청자와 협의 후 취소' : '예: 카피 확정본 받으면 착수합니다'} value={v.note} onChange={(e) => set('note', e.target.value)} /></div>
      <div className="ed-btns">
        <button type="button" className="btn ghost" onClick={() => onDone(false)}>취소</button>
        <button type="button" className="btn primary" disabled={saving} onClick={save}>{saving ? '저장 중…' : '저장'}</button>
      </div>
    </div>
  );
}

function ConfirmBtn({ label, confirm, onConfirm }) {
  const [armed, setArmed] = useState(false);
  return (
    <button type="button" className="btn danger" onClick={() => { if (!armed) { setArmed(true); return; } onConfirm(); }}>
      {armed ? confirm : label}
    </button>
  );
}

/* '지금 할 일' — 보는 사람(담당 팀 · 요청자 · 그 밖의 직원)과 요청의 단계에 따라 한 줄 + 버튼 하나둘.
   tone: act(내가 할 일) · wait(기다리면 됨) · end(끝) · stop(멈춤) · info(보기만)
   nextFix = 고친 파일이 들어갈 다음 차수 (최신 완성본을 보고 남긴 수정 요청이 반영 전일 때만 — 서버 results.target 과 같은 규칙), 아니면 0 */
export function guideOf(r, rv, s, me, who, nextFix = 0) {
  const v = r.revs || {};
  const wait = (v.open || 0) + (v.doing || 0);
  const done = v.done || 0;
  const round = r.results?.round || 0;
  if (me.isAdmin) {
    switch (s) {
      case 'withdrawn': return { tone: 'stop', title: '요청자가 철회한 요청이에요', text: '더 할 일은 없어요.', acts: [] };
      case 'cancel': return { tone: 'stop', title: '취소한 요청이에요', text: rv.note ? `사유: ${rv.note}` : '다시 하게 되면 [다시 진행]을 눌러 주세요.', acts: [{ do: 'resume', label: '다시 진행' }] };
      case 'hold': return { tone: 'stop', title: '보류 중이에요', text: rv.note ? `메모: ${rv.note}` : '다시 시작할 때 [다시 진행]을 눌러 주세요. 요청자에게 알림이 가요.', acts: [{ do: 'resume', label: '다시 진행', primary: true }] };
      case 'review': return { tone: 'act', title: '새 요청이에요 — 내용을 읽고 작업을 시작해 주세요', text: '아래 ‘요청 내용’을 확인하고 [작업 시작]을 누르면 요청자에게 ‘진행중’ 알림이 가요. 궁금한 점은 댓글로 물어보세요.', acts: [{ do: 'start', label: '작업 시작', primary: true }, { do: 'body', label: '요청 내용 보기' }, { do: 'talk', label: '요청자에게 물어보기' }] };
      case 'done': return r.confirmedAt
        ? { tone: 'end', title: '완료된 요청이에요', text: `${fmtKst(r.confirmedAt)} 요청자 확인 완료. 요청자가 수정 요청을 남기면 자동으로 다시 ‘진행중’이 되고 알림이 와요.`, acts: [] }
        : { tone: 'wait', title: '완료 처리했어요 — 요청자 확인을 기다리는 중', text: '요청자 화면의 ‘확인할 일’에 계속 떠 있어요. 확인하면 알림이 와요.', acts: [] };
      default:
        if (wait) return { tone: 'act', title: `수정 요청 ${wait}건을 반영해 주세요`, text: `‘수정 요청·댓글’에서 [수정 시작] → 고친 파일 올리기 → [반영 완료] 순서로 눌러 주세요. ${nextFix ? `고친 파일은 ${nextFix}차 완성본(수정 반영본)으로 따로 모이고, ${nextFix - 1}차는 그대로 남아요.` : round ? `고친 파일은 ${round}차 완성본에 더해져요.` : '고친 파일은 1차 완성본으로 올라가요.'}`, acts: [{ do: 'revs', label: '수정 요청 보기', primary: true }, { do: 'upload', label: nextFix ? `${nextFix}차 수정 반영본 올리기` : '고친 완성본 올리기' }], note: true };
        if (done) return { tone: 'wait', title: `반영한 수정 요청 ${done}건 — 요청자 확인을 기다리는 중`, text: '요청자가 [확인 완료] 또는 [다시 수정 요청]을 누르면 알림이 와요.', acts: [], note: true };
        if (round || r.reported?.at) return { tone: 'wait', title: `${round ? round + '차 완성본' : '완료 보고'}를 보냈어요 — 요청자 확인을 기다리는 중`, text: `요청자가 [확인 완료]를 누르면 자동으로 완료돼요. 요청자 화면의 ‘확인할 일’에 계속 떠 있어요.${requesterCompletes(r) ? '' : ' 확인 없이 끝내야 하면 [완료 처리].'}`, acts: [{ do: 'upload', label: '완성본 더 올리기' }, { do: 'report', label: '고친 곳 알리기' }, ...(requesterCompletes(r) ? [] : [{ do: 'done', label: '완료 처리' }])], note: true };
        if (requesterCompletes(r)) return { tone: 'act', title: '고친 뒤 ‘고친 곳 알리기’로 보내 주세요', text: '고친 화면을 캡처해 붙여 넣고(Ctrl+V) 고친 곳에 표시해 보내면 요청자에게 확인 요청이 가요. 요청자가 [확인 완료]를 누르면 완료돼요. 파일로 내는 일이면 [완성본 올리기].', acts: [{ do: 'report', label: '고친 곳 알리기', primary: true }, { do: 'upload', label: '완성본 올리기' }, { do: 'share', label: 'Flow 에 올릴 글 복사' }], note: true };
        return { tone: 'act', title: '작업이 끝나면 완성본을 올려 주세요', text: '올리면 요청자에게 확인 요청이 가요. 작업하면서 진행률을 눌러 두면 요청자도 어디까지 왔는지 바로 봐요. Flow 에는 [Flow 에 올릴 글 복사] — 요청 링크가 같이 들어가요.', acts: [{ do: 'upload', label: '완성본 올리기', primary: true }, { do: 'share', label: 'Flow 에 올릴 글 복사' }], note: true };
    }
  }
  if (r.mine) {
    switch (s) {
      case 'withdrawn': return { tone: 'stop', title: '철회한 요청이에요', text: '다시 필요하면 새 요청으로 남겨 주세요.', acts: [] };
      case 'cancel': return { tone: 'stop', title: '담당 팀이 취소한 요청이에요', text: rv.note ? `사유: ${rv.note}` : '자세한 건 댓글로 물어보세요.', acts: [{ do: 'talk', label: '댓글로 묻기' }] };
      case 'hold': return { tone: 'stop', title: '담당 팀이 잠시 보류했어요', text: rv.note ? `메모: ${rv.note}` : '다시 시작하면 알림이 가요.', acts: [{ do: 'talk', label: '댓글로 묻기' }] };
      case 'review': return { tone: 'wait', title: '담당 팀이 요청을 확인하고 있어요', text: '지금은 기다리면 돼요. 작업이 시작되면 알림이 가요. 빠뜨린 내용이 있으면 [요청서 고치기].', acts: [{ do: 'edit', label: '요청서 고치기' }] };
      case 'done': return r.confirmedAt
        ? { tone: 'end', title: '완료된 요청이에요', text: `${fmtKst(r.confirmedAt)} 확인 완료. 나중에 고칠 곳이 생기면 [수정 요청하기] — 다시 ‘진행중’으로 바뀌고 담당 팀에 알림이 가요.`, acts: [{ do: 'fix', label: '수정 요청하기' }] }
        : { tone: 'act', title: '담당 팀이 완료 처리했어요 — 결과를 확인해 주세요', text: '보고 괜찮으면 [확인 완료]를 눌러 주세요. 고칠 곳이 있으면 [수정 요청하기]로 이미지 위에 표시해 보내요.', acts: [{ do: 'confirm', label: '확인 완료', primary: true }, { do: 'fix', label: '수정 요청하기' }] };
      default:
        if (done) return { tone: 'act', title: `수정 요청 ${done}건이 반영됐어요 — 확인해 주세요`, text: '‘수정 요청·댓글’에서 고친 내용을 보고 [확인 완료] 또는 [다시 수정 요청]을 눌러 주세요.', acts: [{ do: 'revs', label: '반영된 내용 보기', primary: true }] };
        if (wait) return { tone: 'wait', title: v.doing ? `보낸 수정 요청 ${wait}건을 고치고 있어요` : `보낸 수정 요청 ${wait}건 — 담당 팀이 곧 확인해요`, text: '반영되면 알림이 가요. 더 고칠 곳이 생기면 [수정 요청 더 하기].', acts: [{ do: 'fix', label: '수정 요청 더 하기' }] };
        if (r.confirmedAt) return { tone: 'end', title: '확인 완료했어요', text: `${fmtKst(r.confirmedAt)} 확인`, acts: [] };
        if (round || r.reported?.at) return { tone: 'act', title: `${round ? '완성본이 올라왔어요' : '담당 팀이 고친 곳을 알려 왔어요'} — 확인해 주세요`, text: `${round ? '‘완성본’ 탭' : '‘완성본’ 탭의 완료 보고'}를 보고, 괜찮으면 [확인 완료]를 눌러 주세요 — 누르면 완료돼요. 고칠 곳이 있으면 [수정 요청하기]로 이미지 위에 표시해 보내요.`, acts: [{ do: 'confirm', label: '확인 완료', primary: true }, { do: 'files', label: round ? '완성본 보기' : '완료 보고 보기' }, { do: 'fix', label: '수정 요청하기' }] };
        return { tone: 'wait', title: `${who ? who + '님이' : '담당 팀이'} 작업하고 있어요`, text: '완성본이 올라오면 알림이 가요. 그 사이 더 보낼 자료나 궁금한 점은 [댓글 남기기].', acts: [{ do: 'talk', label: '댓글 남기기' }] };
    }
  }
  return { tone: 'info', title: `${r.name} 요청 · ${who ? who + ' 담당' : '담당 배정 전'} · ${statusLabel(s)}`, text: '보기만 할 수 있어요. 의견이나 자료는 댓글로 남길 수 있어요.', acts: [{ do: 'talk', label: '댓글 남기기' }] };
}
const TONE = { act: { label: '지금 할 일', ic: 'flag' }, wait: { label: '지금은 기다리면 돼요', ic: 'clock' }, end: { label: '끝난 요청', ic: 'check' }, stop: { label: '멈춘 요청', ic: 'close' }, info: { label: '보기', ic: 'user' } };

/* 진행률 (담당 팀) — '지금 할 일' 상자 안에 늘 보임 (12-02 사용자: "지금 상황 알리기보다 진행률을 %로 바로")
   칸을 누르면 바로 저장 → 요청자 화면 · 피드 카드에 그대로 보임. 한 줄 메모(지금 하는 일)는 선택 — 적어 저장하면 요청자에게 알림 */
const PCTS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
function WorkProgress({ r, rv, s, toast, onSaved }) {
  const [pct, setPct] = useState(rv.pct ?? '');
  const [now, setNow] = useState(rv.now || '');
  const [busy, setBusy] = useState('');
  // 서버 값이 바뀌면 맞추되, 쓰는 중인 '지금 하는 일'은 덮지 않음 (새로고침이 쓰던 글을 지우던 문제 12-02)
  const synced = useRef(rv.now || '');
  useEffect(() => {
    if (busy) return;
    setPct(rv.pct ?? '');
    setNow((cur) => (cur.trim() === synced.current.trim() ? rv.now || '' : cur));
    synced.current = rv.now || '';
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [rv.updatedAt]);
  async function save(patch, msg, k) {
    setBusy(k);
    try {
      await api(`/api/reviews/${r.id}`, { method: 'PUT', body: reviewBody(r, rv, s, { pct, now: now.trim(), ...patch }) });
      toast(msg);
      onSaved();
    } catch (err) { toast(err?.message || '저장하지 못했어요.'); }
    finally { setBusy(''); }
  }
  const pick = (n) => { const v = pct === n ? '' : n; setPct(v); save({ pct: v }, v === '' ? '진행률을 지웠어요.' : `진행률 ${v}% — 요청자 화면에도 보여요.`, 'pct'); };
  return (
    <div className="wp">
      <div className="wp-row">
        <span className="wp-k">진행률</span>
        <div className="wp-bar" role="group" aria-label="진행률 (누르면 바로 저장)">
          {PCTS.map((n) => (
            <button key={n} type="button" className={pct !== '' && n <= pct ? 'on' : ''} aria-pressed={pct === n} disabled={!!busy} onClick={() => pick(n)}>{n}</button>
          ))}
        </div>
        <b className="wp-pct">{pct === '' ? '—' : `${pct}%`}</b>
      </div>
      <form className="wp-row" onSubmit={(e) => { e.preventDefault(); save({ now: now.trim() }, now.trim() ? '지금 하는 일을 저장했어요. 요청자에게 알림이 가요.' : '지금 하는 일을 지웠어요.', 'now'); }}>
        <label className="wp-k" htmlFor={`wp-now-${r.id}`}>지금 하는 일</label>
        <input id={`wp-now-${r.id}`} type="text" value={now} maxLength={120} placeholder="선택 — 예: 상세 3번 섹션 작업 중" onChange={(e) => setNow(e.target.value)} />
        <button type="submit" className="btn sm" disabled={!!busy || now.trim() === (rv.now || '')}>{busy === 'now' ? '…' : '저장'}</button>
      </form>
    </div>
  );
}

function Sec({ n, title, count, guide, innerRef, children, cls }) {
  return (
    <section className={'fs' + (n ? '' : ' nonum') + (cls ? ' ' + cls : '')} ref={innerRef}>
      <header className="fs-h">
        {n && <span className="fs-n" aria-hidden="true">{n}</span>}
        <h4>{title}{count > 0 && <span className="mono">{count}</span>}</h4>
      </header>
      {guide && <p className="fs-guide">{guide}</p>}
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
  const { r, rv, s, live, draft, who, team } = row;
  const [ask, setAsk] = useState(null); // 수정 요청 쓰기 칸을 그 항목으로 열기
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState('');
  const [tab, setTab] = useState('now');
  const act = useActivity(r, rv, onRead);
  const tabsRef = useRef(null);
  // 탭 옮기기 — 아래로 내려가 있었으면 팝업 맨 위(제목)부터 다시 보이게
  const go = (k) => {
    setTab(k);
    const box = tabsRef.current?.closest('.drawer');
    if (box && box.scrollTop > 0) box.scrollTo({ top: 0 });
  };
  const cfg = formOf(r.team);
  const L = cfg.live.short;
  const n = bizDays(live);
  const isOpen = isOpenStatus(s);
  const canEdit = s !== 'withdrawn' && (me.isAdmin || r.mine);
  const total = (r.items || []).reduce((a, x) => a + (Number(x.qty) || 0), 0);
  const lead = bizBetween(r.requestDate, r.live);
  const owner = roster.find((p) => `${p.name} ${p.title}` === r.name);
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
  const nextFix = latestRound && flat(act.data?.posts || []).some((p) => p.rev && ['open', 'seen', 'doing', undefined].includes(p.rs) && (p.round || 0) >= latestRound) ? latestRound + 1 : 0;
  const g = guideOf(r, rv, s, me, who, nextFix);
  const canMark = (r.mine || me.isAdmin) && !['cancel', 'withdrawn'].includes(s);
  // 쓰는 칸 열기: 수정·보완 요청 → '수정 요청' 탭, 그 밖(댓글) → '댓글' 탭
  const toTalk = (cat, mark) => {
    go(cat && isRevCat(cat) ? 'rev' : 'talk');
    if (cat) setAsk((a) => ({ cat, mark, n: (a?.n || 0) + 1 }));
  };

  async function saveReview(patch, msg) {
    setBusy(patch.status || 'x');
    try { await api(`/api/reviews/${r.id}`, { method: 'PUT', body: reviewBody(r, rv, s, patch) }); toast(msg); refresh(); }
    catch (e) { toast(e?.message || '바꾸지 못했어요.'); }
    finally { setBusy(''); }
  }
  async function confirmFinal() {
    setBusy('confirm');
    try { await api(`/api/requests/${r.id}`, { method: 'PATCH', body: { action: 'confirm' } }); toast('확인 완료 — 이 요청은 완료됐어요. 담당 팀에 알림이 갔어요.'); refresh(); }
    catch (e) { toast(e?.message || '보내지 못했어요.'); }
    finally { setBusy(''); }
  }
  async function withdraw() {
    try { await api(`/api/requests/${r.id}`, { method: 'PATCH', body: { action: 'withdraw' } }); toast('요청을 철회했어요.'); refresh(); }
    catch (e) { toast(e?.message || '철회하지 못했어요. 다시 시도해 주세요.'); }
  }
  async function remove() {
    try {
      const j = await api(`/api/requests/${r.id}`, { method: 'DELETE' });
      onClose();
      toast(j?.keptFolder ? '삭제했어요. 결과물이 들어 있는 드롭박스 폴더는 남겨 뒀어요.' : '삭제했어요.');
      refresh();
    } catch { toast('삭제하지 못했어요.'); }
  }
  const tryEdit = () => {
    if (!me.isAdmin && s === 'progress') { onAlert('진행 중인 요청이에요', '진행 중에는 요청서를 고치는 대신 ‘수정 요청’ 탭에 남겨 주세요. 담당 팀에 바로 알림이 가요.'); toTalk('fix'); return; }
    if (!me.isAdmin && s === 'done') { onAlert('완료된 요청이에요', '완성본에서 고칠 점은 ‘수정 요청’ 탭에, 추가 작업은 새 요청으로 남겨 주세요.'); toTalk('fix'); return; }
    if (!me.isAdmin && s === 'cancel') { onAlert('취소된 요청이에요', '다시 진행하려면 새 요청으로 남겨 주세요.'); return; }
    onEdit(r.id);
  };
  function doAct(k) {
    if (k === 'start') saveReview({ status: 'progress', designer: who || (me.staff && me.staff !== '전체' ? me.name : ''), start: rv.start || kstToday() }, '작업을 시작했어요. 요청자에게 ‘진행중’ 알림이 가요.');
    else if (k === 'done') saveReview({ status: 'done' }, '완료 처리했어요. 요청자에게 알림이 가요.');
    else if (k === 'resume') saveReview({ status: 'progress' }, '다시 진행중으로 바꿨어요. 요청자에게 알림이 가요.');
    else if (k === 'upload') { go('files'); document.getElementById(`res-file-${r.id}`)?.click(); }
    else if (k === 'fix') toTalk('fix');
    else if (k === 'talk') toTalk(TALK);
    else if (k === 'revs') go('rev');
    else if (k === 'body') go('body');
    else if (k === 'confirm') confirmFinal();
    else if (k === 'files') go('files');
    else if (k === 'report') { go('files'); setTimeout(() => document.getElementById(`report-${r.id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60); }
    else if (k === 'share') copyText(shareText(r, rv, link), toast, 'Flow 에 올릴 글을 복사했어요. 붙여 넣으면 요청 링크로 자세한 내용을 볼 수 있어요.');
    else if (k === 'edit') tryEdit();
  }

  const tl = teamsOf(r);
  const sub = [tl.length > 1 ? `${tl.join(' + ')} 협업 요청` : team ? `${team}팀에 요청` : '', r.type, r.kind === 'quick' ? '' : chList(r).join(', ')].filter(Boolean).join(' · ');
  const tone = TONE[g.tone] || TONE.info;
  const TABS = [['now', '진행 상황'], ...(s !== 'withdrawn' ? [['files', '완성본', nFiles]] : []), ['rev', '수정 요청', nRev, revPend > 0 && !['done', 'cancel', 'withdrawn'].includes(s)], ['talk', '댓글', nTalk], ['body', '요청 내용']];
  const revGuide = me.isAdmin
    ? '요청자가 보낸 수정 요청이에요. [확인했어요] → [수정 시작] → 고친 파일 올리기 → [반영 완료] 순서로 눌러 주세요. 누를 때마다 요청자에게 알림이 가요.'
    : canMark
      ? '고칠 곳을 적고 완성본 이미지에 위치를 찍어 보내 주세요. 담당 팀이 ‘확인함 → 수정 중 → 반영 완료’로 바꿀 때마다 알림이 가요. 반영되면 [확인 완료] 또는 [다시 수정 요청].'
      : '요청자와 담당 팀이 주고받은 수정 요청이에요. 의견은 ‘댓글’ 탭에 남겨 주세요.';

  return (
    <aside className="drawer fp fp2" role="dialog" aria-modal="true" aria-labelledby="d-title" tabIndex={-1}>
      <div className="dh-bar">
        <span className="no">{r.no}{r.kind === 'quick' ? ' · 간단 요청' : ''}</span>
        <button type="button" className="btn ghost icon-btn" aria-label="닫기" onClick={onClose}><Icon name="close" size={18} /></button>
      </div>

      <div className="fp-cols">
        <div className="fp-main">
          {/* 제목 */}
          <header className="fp-top">
            <div className="fc-head">
              <Avatar name={r.name} color={personColor(owner)} size={42} />
              <div className="fc-who">
                <span><b>{r.name}</b> <span className="fc-at">{`${fmtKst(r.createdAt)} 요청`}</span></span>
                <small>{r.dept}{r.proxy ? ` · ${r.proxy.name} 대신 등록` : ''}{r.editedAt ? ` · ${fmtDT(r.editedAt)} 수정됨` : ''}</small>
              </div>
            </div>
            <div className="fc-title">
              <DateBadge date={live} color={teamColor(team)} />
              <div>
                <h3 id="d-title">{r.title}</h3>
                <p>{sub}</p>
              </div>
            </div>
          </header>

          <nav className="fp-tabs" role="tablist" aria-label="상세 보기" ref={tabsRef}>
            {TABS.map(([k, label, c, dot]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => go(k)}>
                {label}{c > 0 && <span className="mono">{c}</span>}{dot && <i className="tab-dot" title="아직 끝나지 않은 수정 요청이 있어요" />}
              </button>
            ))}
          </nav>

          {/* 진행 상황: 단계 막대 + 지금 할 일 + 진행 기록 */}
          <div className="fp-panel" role="tabpanel" hidden={tab !== 'now'}>
            <Sec title="지금 상황" cls="fs-now">
              <ProgressBar r={r} rv={rv} s={s} noNow />
              <div className={'ns ns-' + g.tone}>
                <span className="ns-ic"><Icon name={tone.ic} size={20} /></span>
                <div className="ns-body">
                  <small>{tone.label}</small>
                  <b>{g.title}</b>
                  {g.text && <p>{g.text}</p>}
                  {g.acts.length > 0 && (
                    <div className="ns-acts">
                      {g.acts.map((a) => <button key={a.do} type="button" className={'btn' + (a.primary ? ' primary' : '')} disabled={!!busy} onClick={() => doAct(a.do)}>{busy && a.primary ? '…' : a.label}</button>)}
                    </div>
                  )}
                  {g.note && me.isAdmin && <WorkProgress r={r} rv={rv} s={s} toast={toast} onSaved={refresh} />}
                </div>
              </div>
            </Sec>
            <Sec title="진행 기록" count={nHist} cls="fs-hist" guide="언제 · 누가 · 무엇을 했는지 자동으로 남아요 (접수 · 일정 변경 · 상태 · 완성본 · 수정 요청 단계).">
              <HistoryTab r={r} act={act} me={me} toast={toast} />
            </Sec>
          </div>

          {/* 완성본 (1차 · 2차 … 최신 먼저) */}
          {s !== 'withdrawn' && (
            <div className="fp-panel" role="tabpanel" hidden={tab !== 'files'}>
              <Sec title="완성본" count={nFiles} cls="fs-files"
                guide={me.isAdmin ? '올린 파일은 줄이지 않고 원본 그대로 드롭박스에 저장돼요. 올리면 요청자에게 알림이 가요.' : '담당 팀이 올린 결과물이에요. 누르면 크게 보이고 원본으로 받을 수 있어요.' + (canMark ? ' 고칠 곳은 이미지의 [수정 위치 표시]로 찍어 보내요.' : '')}>
                <ResultsPanel bare r={r} s={s} me={me} toast={toast} onZoom={onZoom} onChanged={refresh} onMark={canMark ? (src, name) => toTalk('fix', { src, name }) : null} />
              </Sec>
              {(me.isAdmin || nReport > 0) && (
                <div id={`report-${r.id}`} className="report-anchor">
                  <Sec title="완료 보고 · 고친 곳" count={nReport} cls="fs-talk fs-report"
                    guide={me.isAdmin ? '고친 화면을 캡처해 붙이거나 완성본을 눌러, 고친 곳에 표시해 보내요. 요청자에게 확인 요청이 가고, 요청자가 [확인 완료]를 누르면 완료돼요.' : '담당 팀이 고친 곳을 표시해 보낸 보고예요. 보고 괜찮으면 [확인 완료]를 눌러 주세요.'}>
                    <Talk r={r} s={s} me={me} roster={roster} toast={toast} onZoom={onZoom} onChanged={refresh} act={act} ask={ask} withResults={false} only="done" />
                  </Sec>
                </div>
              )}
            </div>
          )}

          {/* 수정 요청: 쓰는 칸(위) + 수정·보완 요청과 단계 */}
          <div className="fp-panel" role="tabpanel" hidden={tab !== 'rev'}>
            <Sec title="수정 요청" count={nRev} cls="fs-talk fs-rev" guide={revGuide}>
              <Talk r={r} s={s} me={me} roster={roster} toast={toast} onZoom={onZoom} onChanged={refresh} act={act} ask={ask} withResults={false} only="rev" />
            </Sec>
          </div>

          {/* 댓글: 수정 요청이 아닌 이야기 */}
          <div className="fp-panel" role="tabpanel" hidden={tab !== 'talk'}>
            <Sec title="댓글" count={nTalk} cls="fs-talk" guide="궁금한 점 · 자료 전달 · 완료 보고처럼 수정 요청이 아닌 이야기를 남겨요. 남기면 담당 팀과 요청자에게 알림이 가요.">
              <Talk r={r} s={s} me={me} roster={roster} toast={toast} onZoom={onZoom} onChanged={refresh} act={act} ask={ask} withResults={false} only="talk" />
            </Sec>
          </div>

          {/* 요청 내용 */}
          <div className="fp-panel" role="tabpanel" hidden={tab !== 'body'}>
            <Sec title="요청 내용" guide={`${josa(r.name, '이')} 처음 보낸 요청서예요.`}>
              <div className="fp-body">
                <div className="fp-sec first">
                  <KV pairs={[
                    ['요청일', fmt(r.requestDate)],
                    ['희망 일정', [r.draft ? `${cfg.draft.short} ${fmt(r.draft)}` : '', r.live ? `${L} ${fmt(r.live)}` : ''].filter(Boolean).join(' · ')],
                    ['유형', [r.type, r.kind === 'quick' ? '' : chList(r).join(', ')].filter(Boolean).join(' · ')],
                  ]} />
                </div>
                {(r.planHtml || r.plan) && <div className="fp-sec"><h4>{r.kind === 'quick' ? '할 일' : cfg.plan.label}</h4><PlanDoc r={r} onZoom={onZoom} /></div>}
                {r.kind === 'quick' && (r.where || r.now || r.change) && <div className="fp-sec"><KV pairs={[['어디', r.where], ['지금', r.now], ['바꿀 것', r.change]]} /></div>}
                {[r.place, r.goal, r.target, r.copy, r.urgent, r.meet, r.files].some(Boolean) && (
                  <div className="fp-sec">
                    <KV pairs={[[cfg.place?.label || '설치 장소', r.place], [cfg.goal.label, r.goal], [cfg.target.label, r.target], [cfg.copy?.label || '필수 문구', r.copy], ['촉박 사유', r.urgent], ['미팅 희망', r.meet ? '착수 전 미팅 희망' : ''], ['자료 링크', r.files, true]]} />
                  </div>
                )}
                {!!r.items?.length && (
                  <div className="fp-sec">
                    <h4>{`${cfg.items.label} · ${r.items.length}종 · 총 ${total}개`}</h4>
                    <ul className="ditems">
                      {r.items.map((x, i) => <li key={i}><div><b>{x.kind}</b><small>{[x.size || '규격 미정', x.note].filter(Boolean).join(' · ')}</small></div><span className="q">{x.qty}개</span></li>)}
                    </ul>
                  </div>
                )}
                {(!!r.refImages?.length || !!r.refFiles?.length || r.ref) && (
                  <div className="fp-sec">
                    <h4>{[r.refImages?.length || r.ref ? (r.kind === 'quick' ? '캡처' : cfg.refs.short) : '', r.refFiles?.length ? `첨부 파일 ${r.refFiles.length}개` : ''].filter(Boolean).join(' · ')}</h4>
                    {!!r.marks?.length && <MarksBlock marks={r.marks} onZoom={onZoom} />}
                    {r.refImages?.some((id) => !(r.marks || []).some((m) => m.src === '/api/files/' + id)) && <div className="thumbs" style={{ marginTop: r.marks?.length ? 10 : 0, marginBottom: r.ref ? 12 : 0 }}>{r.refImages.filter((id) => !(r.marks || []).some((m) => m.src === '/api/files/' + id)).map((id) => <div className="thumb" key={id}><RefImg src={'/api/files/' + id} onZoom={onZoom} /></div>)}</div>}
                    <FileList files={r.refFiles} toast={toast} />
                    {r.ref && <div className="memo" style={{ marginTop: r.refFiles?.length ? 10 : 0 }}>{linkify(r.ref)}</div>}
                  </div>
                )}
              </div>
            </Sec>
          </div>
        </div>

        {/* 오른쪽: 한눈에 보기 + 요청서 버튼 */}
        <aside className="fp-side2" aria-label="한눈에 보기">
          <div className="sd-card">
            <div className="sd-h">
              <b>{editing ? '정보 바꾸기' : '한눈에 보기'}</b>
              {me.isAdmin && s !== 'withdrawn' && !editing && <button type="button" className="btn sm" onClick={() => setEditing(true)}>정보 바꾸기</button>}
            </div>
            {editing ? (
              <EditInfo r={r} rv={rv} s={s} toast={toast} onDone={(saved) => { setEditing(false); if (saved) refresh(); }} />
            ) : (
              <dl className="sd">
                <Row k="상태"><Chip s={s} />{rv.pct != null && rv.pct !== '' && isOpen && <span className="sd-pct">{`${rv.pct}%`}</span>}</Row>
                <Row k="요청자">
                  <span className="sd-who"><Avatar name={r.name} color={personColor(owner)} size={26} /><span><b>{r.name}</b><small>{r.dept}{r.proxy ? ` · ${r.proxy.name} 대신 등록` : ''}</small></span></span>
                </Row>
                <Row k="담당">
                  {who ? <span className="sd-who"><Avatar name={who} color={personColor(assignee) || teamColor(team)} size={26} /><span><b>{who}</b><small>{team ? `${team}팀` : ''}</small></span></span> : <span className="dim">{team ? `${team}팀 · 배정 전` : '배정 전'}</span>}
                  {createRecv?.length > 0 && <span className="sd-recv"><small>새 요청 알림</small><ReadMark recv={createRecv} /></span>}
                </Row>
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
                  {isOpen && n != null && <span className={'fp-dday' + (n < LEAD ? ' w' : '')}>{n < 0 ? '지남' : n === 0 ? '오늘' : `영업일 ${n}일 남음`}</span>}
                </Row>
                {draft && <Row k={cfg.draft.short}><span>{fmt(draft)}<small className="sd-tag">{rv.draft ? '확정' : '희망'}</small></span></Row>}
                <Row k="작업 시작">{rv.start ? fmt(rv.start) : <span className="dim">아직</span>}</Row>
                {lead != null && lead >= 0 && <Row k="작업 기간"><span className={lead < LEAD ? 'sd-w' : ''}>{`영업일 ${lead}일`}</span><small className="sd-sub">{`요청일 → 희망 ${L} (기본 ${LEAD}일)`}</small></Row>}
                {rv.meeting && <Row k="미팅">{fmtMeet(rv.meeting)}</Row>}
                {rv.now && isOpen && <Row k="지금 하는 일"><span className="sd-note">{rv.now}</span></Row>}
                {rv.note && <Row k="메모"><span className="sd-note">{rv.note}</span></Row>}
                {r.fb?.count > 0 && <Row k="수정 요청"><span className="fp-rev">{`${r.fb.count}회`}</span></Row>}
              </dl>
            )}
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
              {me.isAdmin && <ConfirmBtn label="요청 삭제" confirm="되돌릴 수 없어요. 한 번 더 누르세요" onConfirm={remove} />}
            </div>
          </div>
        </aside>
      </div>
    </aside>
  );
}
