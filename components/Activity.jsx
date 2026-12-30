'use client';
/* 요청 상세의 글 · 진행 기록 (2026-12-01, 12-09 다시 짬)
   12-09 사용자: "1차 완성 → 확인이면 완료 / 1차 완성 → 수정 요청 → 수정본 → 완료 · 뒤죽박죽이라 헷갈려 · 여기서 댓글은 삭제"
   → 상세에는 댓글 · 답글 칸이 없음(피드 카드 댓글은 그대로). 글은 '시안' 탭(components/Delivery.jsx)에서만:
     - 수정 요청(요청자): 받은 시안 이미지 위에 고칠 곳 표시 + 글 → '반영 전'
     - 보내기(담당 팀): 올린 파일 + 한마디 · 고친 곳 캡처 → [N차 시안 보내기] — app/api/requests/[id]/send (12-10 예전 [보내기] · [수정 완료])
   수정 요청 하나 = 반영 전 → 'N차 시안에 반영'(보낼 때 한꺼번에) → 확정(요청자 [이대로 확정] 때 한꺼번에). 예전의 확인함 · 수정 중 단계 버튼은 없앰
   - 확인 표시는 짧게(한 사람이면 '○○ 확인 12/3 14:22', 여럿이면 '확인 1/2' → 누르면 이름·시각)
   - 진행 기록은 큰 일만(접수 · 요청서 수정(칸마다 추가 · 수정 · 삭제) · 처리 · 보냄 · 수정 요청 · 확정) */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, RefImg } from './ui';
import { Avatar } from './FeedView';
import MarkEditor, { MarksBlock, replaceMarks, startOf } from './MarkEditor';
import { teamsOf } from '@/lib/shared/constants';
import { canHideEvent, describeEvent, isBig } from '@/lib/shared/history';
import { revTag, revWaiting } from '@/lib/shared/revs';
import { roundTitle } from '@/lib/shared/model';
import { josa } from '@/lib/shared/josa';
import { api } from '@/lib/client/api';
import { MAX_POST_FILES } from '@/lib/shared/files';
import { useAttach, droppedFiles, busyText, FileRows, FileList } from './Attach';
import { fmtKst, bizBetween } from '@/lib/shared/dates';
import { catLabel } from '@/lib/shared/posts';

const MAX_IMG = 10;
const POLL_MS = 20000;
export const staffTxt = (k) => (k === '전체' ? '마스터' : `${k} 담당`);

/* ---------- 데이터: 열어 둔 동안 20초마다 · 열면 이 요청에 온 내 알림은 확인 ---------- */
export function useActivity(r, rv, onRead) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try { setData(await api(`/api/requests/${r.id}/activity`)); setErr(''); }
    catch (e) { setErr(e?.message || '기록을 불러오지 못했어요.'); }
  }, [r.id]);
  useEffect(() => { load(); }, [load, r.updatedAt, rv.updatedAt, r.results?.at, r.sent?.at]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, POLL_MS);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    api('/api/notices/read', { method: 'POST', body: { rid: r.id } }).then((j) => { if (j?.read) onRead?.(); }).catch(() => {});
  }, [r.id, r.updatedAt, onRead]);
  return { data, err, load };
}

/* ---------- 확인 표시 ---------- */
export function ReadMark({ recv }) {
  const [open, setOpen] = useState(false);
  if (!recv?.length) return null;
  if (recv.length === 1) {
    const x = recv[0];
    return <span className={'rm' + (x.readAt ? ' ok' : '')}>{x.readAt ? `✓ ${x.name} 확인 ${fmtKst(x.readAt)}` : `${x.name} 확인 전`}</span>;
  }
  const read = recv.filter((x) => x.readAt).length;
  return (
    <span className="rm-wrap">
      <button type="button" className={'rm' + (read === recv.length ? ' ok' : '')} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {`${read === recv.length ? '✓ ' : ''}확인 ${read}/${recv.length}`}<span aria-hidden="true">{open ? ' ▴' : ' ▾'}</span>
      </button>
      {open && (
        <span className="rm-list">
          {recv.map((x, i) => <span key={i} className={x.readAt ? 'ok' : ''}>{x.name}<small>{x.readAt ? `${fmtKst(x.readAt)} 확인` : '확인 전'}</small></span>)}
        </span>
      )}
    </span>
  );
}

/* ---------- 쓰는 칸: 수정 요청(mode 'rev') · 보내기(mode 'send') ----------
   이미지부터 — 완성본 · 수정본 이미지를 누르거나 캡처를 붙이면(Ctrl+V) 바로 표시 화면. 그다음 덧붙일 말(선택)
   res = 완성본 목록(GET /results, Delivery 가 읽음) · send = { n, title, label, files } 이번에 보낼 차수 */
const resUrl = (id, p) => `/api/requests/${id}/results/file?p=${encodeURIComponent(p)}`;
const baseName = (p) => String(p).split('/').pop();
/* noteImgs = 보낸 글에 붙은 이미지 [{ n, src }] — 파일 없이 캡처로만 보낸 차수도 그 차수 시안으로 골라 표시 (12-10)
   onFiles = 보내기 칸(send)에 붙여 넣거나 끌어다 놓은 파일을 받을 곳 — 'N차 시안 올리기'로 (12-10 사용자: 보내기 칸의
   '고친 곳이 있으면 이미지 위에 표시 (선택)'은 필요 없고 시안 올리기는 한 곳만 → 보내기 칸 = 요청자에게 한마디 + [N차 시안 보내기]) */
export function Composer({ r, s, me, toast, onZoom, onPosted, ask, mode, res, send, onCancel, noteImgs, onFiles }) {
  const sendMode = mode === 'send';
  const closed = s === 'withdrawn' || s === 'cancel';
  const [text, setText] = useState('');
  const [url, setUrl] = useState(''); // 결과를 볼 주소 (선택) — 협업 요청은 팀마다(12-10) · 개발이 맡은 요청은 혼자든 간단 요청이든 늘(12-30)
  const urlOn = sendMode && (!!r.inSplit || teamsOf(r).includes('개발'));
  const at = useAttach({
    role: 'fb', toast, imgWord: '캡처', maxImg: MAX_IMG, maxFiles: MAX_POST_FILES,
    // 붙인 캡처는 올라가자마자 표시 화면으로 (말 대신 이미지 위에 '이 부분')
    onImage: (id, first) => { if (first) setMarking((m) => m || { src: '/api/files/' + id, name: '붙인 캡처' }); },
  });
  const imgs = at.imgs;
  const addFiles = (files) => (sendMode && onFiles ? onFiles(files) : at.add(files));
  const [marks, setMarks] = useState([]); // 위치 표시 [{src, x, y, note, t?…}] — 이미지별로 붙어 있음
  const [marking, setMarking] = useState(null); // 지금 표시하는 이미지 { src, name }
  const [pick, setPick] = useState(0); // 고른 차수 (0 = 맨 앞)
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const taRef = useRef(null);
  const boxRef = useRef(null);

  // 표시할 수 있는 이미지 — 수정 요청: 받은 차수(최신 먼저, 보낸 글의 이미지 포함) / 보내기: 이번에 보낼(아직 안 보낸) 차수
  // 12-10 사용자: 캡처로만 보낸 2차에 [수정 요청하기]를 누르면 1차 시안이 나왔음 → 보낸 글의 이미지도 그 차수 것으로
  const sentN = res?.sent || 0;
  const byN = new Map();
  for (const g of res?.rounds || []) {
    if (!g.n || (sendMode && g.n <= sentN)) continue;
    const list = g.files.filter((f) => f.image).map((f) => ({ src: resUrl(r.id, f.p), name: baseName(f.p) }));
    if (list.length) byN.set(g.n, list);
  }
  if (!sendMode) {
    for (const x of noteImgs || []) {
      const list = byN.get(x.n) || [];
      if (!list.some((y) => y.src === x.src)) byN.set(x.n, [...list, { src: x.src, name: x.name || '보낸 글의 이미지' }]);
    }
  }
  const shown = [...byN].map(([n, list]) => ({ n, list })).sort((a, b) => b.n - a.n);
  const curRound = shown.find((g) => g.n === pick) || shown[0];

  // 바깥(지금 할 일 버튼 · 이미지의 [수정 위치 표시])에서 열기 — 그 이미지로 바로 표시
  useEffect(() => {
    if (!ask?.n) return;
    if (ask.mark) setMarking(ask.mark);
    setTimeout(() => { boxRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); if (!ask.mark) taRef.current?.focus({ preventScroll: true }); }, 60);
  }, [ask?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  // 이 칸이 보이는 동안은 어디를 누른 상태든 Ctrl+V 로 캡처 붙이기 → 올라가면 바로 표시 화면
  const pasteRef = useRef(null);
  pasteRef.current = (e) => {
    const box = boxRef.current;
    if (e.defaultPrevented || marking || !box || box.offsetParent === null) return;
    const host = box.closest('.drawer') || document.body;
    const t = e.target;
    if (t && t !== document.body && !host.contains(t)) return;
    if (t && t !== document.body && !box.contains(t) && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
    const files = [...(e.clipboardData?.files || [])];
    if (!files.length) return;
    e.preventDefault();
    addFiles(files);
  };
  useEffect(() => {
    if (closed) return undefined;
    const on = (e) => pasteRef.current?.(e);
    document.addEventListener('paste', on);
    return () => document.removeEventListener('paste', on);
  }, [closed]);

  function reset() { setText(''); setUrl(''); at.clear(); setMarks([]); }
  const doneMarking = (list) => {
    const src = marking.src;
    setMarks((cur) => replaceMarks(cur, src, list));
    setMarking(null);
  };
  const nOn = (src) => marks.filter((m) => m.src === src).length;
  const removeImg = (x) => { at.removeImg(x, true); setMarks((cur) => cur.filter((m) => m.src !== '/api/files/' + x.id)); };
  const filled = !!text.trim() || !!url.trim() || imgs.length > 0 || at.files.length > 0 || marks.length > 0;

  async function submit() {
    if (at.busy) { toast('파일을 올리는 중이에요. 다 올라가면 다시 눌러 주세요.'); return; }
    if (!sendMode && !text.trim() && !marks.length && !at.files.length) { toast('이미지에 고칠 곳을 표시하거나, 어떻게 고칠지 적어 주세요.'); taRef.current?.focus(); return; }
    if (sendMode && !filled && !(send?.files > 0)) { toast(`보낼 것이 없어요.\n${send.title} 파일을 올리거나, 고친 화면을 캡처해 붙여 넣거나, 글을 적어 주세요.`); return; }
    setBusy(true);
    try {
      const body = { text: text.trim(), images: imgs.map((x) => x.id).filter(Boolean), files: at.files.filter((x) => x.id).map(({ id, name }) => ({ id, name })), marks };
      if (sendMode) {
        const j = await api(`/api/requests/${r.id}/send`, { method: 'POST', body: { ...body, n: send.n, track: r.track || '', ...(urlOn && url.trim() ? { url: url.trim() } : {}) } });
        reset();
        toast(`${josa(roundTitle(j.n, r), '을')} 보냈어요. 요청자에게 알림이 갔어요.`);
      } else {
        await api(`/api/requests/${r.id}/posts`, { method: 'POST', body: { ...body, cat: 'fix', track: r.track || '' } });
        reset();
        toast(r.mine ? '수정 요청을 보냈어요. 담당 팀에 알림이 갔어요.' : '수정 요청을 남겼어요.');
      }
      onPosted();
    } catch (e) {
      toast(e?.message || '보내지 못했어요. 다시 시도해 주세요.');
    } finally { setBusy(false); }
  }

  if (closed) return null;
  const editor = marking && <MarkEditor src={marking.src} name={marking.name} marks={marks.filter((m) => m.src === marking.src)} start={startOf(marks, marking.src)} onClose={() => setMarking(null)} onDone={doneMarking} />;
  const word = sendMode ? '고친 곳' : '고칠 곳';
  return (
    <div className={'qc on qc-rev' + (sendMode ? ' qc-done' : '')} ref={boxRef} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const files = droppedFiles(e.dataTransfer, toast); if (files.length) { e.preventDefault(); addFiles(files); } }}>
      <div className="qc-title"><Icon name={sendMode ? 'check' : 'flag'} size={16} />{sendMode ? `${send.title} 보내기` : '수정 요청하기'}</div>
      {!(sendMode && onFiles) && (<>
      <div className="qc-step"><b>1</b><span>{sendMode ? `${word}이 있으면 이미지 위에 표시해 주세요 (선택)` : `${word}을 이미지 위에 표시해 주세요`}</span>
        <small className="hint-long">{shown.length ? '이미지를 누르거나, 캡처를 붙여 넣어 주세요(Ctrl+V)' : '화면을 캡처해 붙여 넣어 주세요(Ctrl+V)'}</small></div>
      {shown.length > 1 && (
        <div className="qc-chips" role="group" aria-label="차수">
          {shown.map((g, i) => <button key={g.n} type="button" aria-pressed={g.n === curRound?.n} onClick={() => setPick(g.n)}>{`${roundTitle(g.n, r)}${i === 0 && !sendMode ? ' · 최신' : ''}`}</button>)}
        </div>
      )}
      <div className="qc-pick-list">
        {curRound?.list.map(({ src, name }) => {
          const n = nOn(src);
          return (
            <button key={src} type="button" className={'pk' + (n ? ' on' : '')} title={name} onClick={() => setMarking({ src, name: `${roundTitle(curRound.n, r)} · ${name}` })}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" loading="lazy" />
              <span>{n ? `${n}곳 표시함` : '눌러서 표시'}</span>
            </button>
          );
        })}
        {imgs.map((x) => {
          const src = x.id ? '/api/files/' + x.id : '';
          const n = src ? nOn(src) : 0;
          return (
            <div key={x.k} className="qc-cap">
              <button type="button" className={'pk' + (n ? ' on' : '')} disabled={!x.id} onClick={() => setMarking({ src, name: '붙인 캡처' })}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={x.local || src} alt="" />
                <span>{x.busy ? busyText(x) : n ? `${n}곳 표시함` : '눌러서 표시'}</span>
              </button>
              <button type="button" className="x" aria-label={x.busy ? '올리기 취소' : '캡처 빼기'} onClick={() => removeImg(x)}>✕</button>
            </div>
          );
        })}
        <button type="button" className="qc-add" onClick={() => fileRef.current?.click()}>
          <Icon name="image" size={20} />
          <b>캡처 · 파일</b>
          <small>Ctrl+V · 눌러서 고르기</small>
        </button>
      </div>
      <FileRows files={at.files} onRemove={(x) => at.removeFile(x, true)} />
      {marks.length > 0 && (
        <div className="qc-marks">
          <MarksBlock marks={marks} onZoom={onZoom} />
          <div className="qc-marks-acts">
            {[...new Set(marks.map((m) => m.src))].map((src, i) => <button key={src} type="button" className="linkbtn" onClick={() => setMarking({ src, name: '' })}>{`${i + 1}번째 이미지 표시 고치기`}</button>)}
            <button type="button" className="linkbtn dim" onClick={() => setMarks([])}>표시 모두 지우기</button>
          </div>
        </div>
      )}
      </>)}
      <div className="qc-step">{!(sendMode && onFiles) && <b>2</b>}<span>{sendMode ? '요청자에게 한마디' : '덧붙일 말'}</span><small className="hint-long">{sendMode || marks.length ? '안 적어도 돼요' : '이미지 없이 글로만 남겨도 돼요'}</small></div>
      <textarea
        ref={taRef}
        rows={2}
        aria-label={sendMode ? '요청자에게 한마디' : '덧붙일 말'}
        placeholder={sendMode ? (send.n > 1 ? '예) 말씀하신 문구와 색을 고쳤어요. 확인 부탁드려요.' : '예) 1차로 만들어 봤어요. 확인 부탁드려요.') : marks.length ? '전체적으로 바랄 점이 있으면 적어 주세요 (선택)' : '어디를 어떻게 고치면 되는지 적어 주세요.\n예) 메인 배너 문구 ‘겨울엔요기보’ → ‘겨울엔 요기보’'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }}
        onPaste={(e) => { const files = [...(e.clipboardData?.files || [])]; if (files.length) { e.preventDefault(); addFiles(files); } }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { const files = droppedFiles(e.dataTransfer, toast); if (files.length) { e.preventDefault(); e.stopPropagation(); addFiles(files); } }}
      />
      {urlOn && (
        <label className="qc-url">
          <span>{`확인할 주소`}<small>선택</small></span>
          <input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={r.team === '개발' ? '예) 작업한 페이지 주소 · 테스트 주소' : '예) 피그마 · 시안 링크'} aria-label="확인할 주소" />
        </label>
      )}
      <div className="qc-foot">
        {sendMode && <span className="qc-note">{send.files > 0 ? `올린 파일 ${send.files}개와 함께 보내요.` : '올린 파일 없이 보내요.'}</span>}
        <span className="sp" />
        {onCancel && <button type="button" className="btn ghost sm" onClick={() => { reset(); onCancel(); }}>닫기</button>}
        {!onCancel && filled && <button type="button" className="btn ghost sm" onClick={reset}>비우기</button>}
        <button type="button" className="btn primary sm" disabled={busy} onClick={submit}>
          {busy ? '보내는 중…' : sendMode ? `${send.label}${marks.length ? ` · 표시 ${marks.length}곳` : ''}` : `수정 요청 보내기${marks.length ? ` · 표시 ${marks.length}곳` : ''}`}
        </button>
      </div>
      <input type="file" ref={fileRef} multiple hidden onChange={(e) => { addFiles([...e.target.files]); e.target.value = ''; }} />
      {editor}
    </div>
  );
}

/* ---------- 글 고치기 · 이전 내용 ---------- */
function EditBox({ r, p, onDone, onCancel, toast }) {
  const [text, setText] = useState(p.text);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!text.trim()) { toast('내용을 비울 수는 없어요.'); return; }
    setBusy(true);
    try {
      await api(`/api/requests/${r.id}/posts/${p.id}`, { method: 'PATCH', body: { text: text.trim() } });
      toast('고쳤어요. 이전 내용도 남아 있어요.');
      onDone();
    } catch (e) { toast(e?.message || '고치지 못했어요.'); setBusy(false); }
  }
  return (
    <div className="po-edit">
      <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label="고칠 내용" />
      <div className="po-acts">
        <button type="button" className="btn ghost sm" onClick={onCancel}>취소</button>
        <button type="button" className="btn primary sm" disabled={busy} onClick={save}>{busy ? '저장 중…' : '저장'}</button>
      </div>
    </div>
  );
}

function Edited({ p }) {
  const [open, setOpen] = useState(false);
  if (!p.editedAt) return null;
  return (
    <>
      <button type="button" className="linkbtn dim" onClick={() => setOpen((v) => !v)}>{open ? '이전 내용 닫기' : '수정됨 · 이전 내용'}</button>
      {open && !!p.edits?.length && (
        <ol className="po-hist">
          {[...p.edits].reverse().map((x, i) => <li key={i}><small>{fmtKst(x.at)}</small><div>{x.text}</div></li>)}
        </ol>
      )}
    </>
  );
}

/* 표시를 단 이미지는 표시 보기에 나오니 썸네일로 또 보이지 않게 */
const plainImgs = (p) => (p.images || []).filter((id) => !(p.marks || []).some((m) => m.src === '/api/files/' + id));

/* ---------- 수정 요청 하나 — 반영 전 / N차 시안에 반영 / 확정 ----------
   반영 전이면 쓴 사람이 고치고 지울 수 있음. 담당 팀은 표시마다 '반영 ✓'(고치면서 체크용) */
export function RevItem({ r, p, me, reload, toast, onZoom, nested }) {
  const [mode, setMode] = useState('');
  const tag = revTag(p, r);
  const waiting = revWaiting(p.rs);
  const canDel = p.mine && (p.rs || 'open') === 'open';
  async function del() {
    if (!window.confirm(`${p.n ? `${p.n}번째 ` : ''}수정 요청을 지울까요? 담당 팀 알림함에서도 빠져요.`)) return;
    try { await api(`/api/requests/${r.id}/posts/${p.id}`, { method: 'DELETE' }); toast('지웠어요.'); await reload(); }
    catch (e) { toast(e?.message || '지우지 못했어요.'); }
  }
  const toggle = me?.isAdmin && waiting
    ? async (i, done) => { try { await api(`/api/requests/${r.id}/posts/${p.id}/marks`, { method: 'PATCH', body: { i, done } }); await reload(); } catch (e) { toast(e?.message || '표시하지 못했어요.'); } }
    : null;
  const pi = plainImgs(p);
  return (
    <li className={'po rev rvi rvi-' + tag.k + (nested ? ' nested' : '')}>
      <div className="po-head">
        <Avatar name={p.byName} size={34} />
        <b>{p.byName}</b>{p.staff && <span className="cm-staff">{staffTxt(p.staff)}</span>}
        <span className="po-at">{fmtKst(p.at)}</span>
        <span className="po-cat rev">{`${nested ? '다시 ' : ''}${catLabel(p.cat)}${p.n ? ` · ${p.n}번째` : ''}`}</span>
        <span className={'rvi-tag ' + tag.k}>{tag.k === 'ok' || tag.k === 'done' ? <Icon name="check" size={13} /> : null}{tag.label}</span>
        {p.mine && waiting && mode !== 'edit' && <button type="button" className="linkbtn dim" onClick={() => setMode('edit')}>수정</button>}
        {canDel && mode !== 'edit' && <button type="button" className="linkbtn dim del" onClick={del}>삭제</button>}
      </div>
      {mode === 'edit'
        ? <EditBox r={r} p={p} toast={toast} onCancel={() => setMode('')} onDone={() => { setMode(''); reload(); }} />
        : <div className="po-text">{p.text}</div>}
      {pi.length > 0 && <div className="thumbs sm">{pi.map((id) => <div className="thumb" key={id}><RefImg src={'/api/files/' + id} onZoom={onZoom} /></div>)}</div>}
      <FileList files={p.files} toast={toast} />
      <MarksBlock marks={p.marks} onZoom={onZoom} onToggle={toggle} />
      <div className="po-foot2"><ReadMark recv={p.recv} /><Edited p={p} /></div>
    </li>
  );
}

/* 보낼 때 남긴 '확인할 주소' (협업 · 개발 요청) — http(s) 주소만 링크, 그 밖엔 글로 */
export function SendUrl({ url }) {
  const ok = /^https?:\/\//i.test(url);
  return (
    <p className="dl-url"><Icon name="link" size={14} /><span>확인할 주소</span>
      {ok ? <a href={url} target="_blank" rel="noopener noreferrer">{url}</a> : <b>{url}</b>}
    </p>
  );
}

/* ---------- 담당 팀이 보낼 때 남긴 글 (12-09 send) · 예전 '완료 보고' ---------- */
export function SendNote({ r, p, me, reload, toast, onZoom, noThumbs, big }) {
  const [mode, setMode] = useState('');
  const pi = noThumbs ? [] : plainImgs(p);
  const srcs = pi.map((id) => '/api/files/' + id);
  // big = '시안' 탭 차수 카드 — 보낸 이미지를 파일 시안과 같은 크기로 먼저, 글은 그 아래 (12-10 사용자 "텍스트가 있어도 이미지가 지금보다 크게 · 이미지 아래 글자")
  const imgs = pi.length > 0 && (big
    ? <div className="dl-shots"><div className="thumbs">{pi.map((id, k) => <div className="thumb" key={id}><RefImg src={srcs[k]} onZoom={(src) => onZoom?.(src, srcs)} /></div>)}</div></div>
    : <div className="thumbs sm">{pi.map((id) => <div className="thumb" key={id}><RefImg src={'/api/files/' + id} onZoom={onZoom} /></div>)}</div>);
  return (
    <div className={'dl-note' + (big ? ' big' : '')}>
      <div className="po-head">
        <Avatar name={p.byName} size={30} />
        <b>{p.byName}</b>{p.staff && <span className="cm-staff">{staffTxt(p.staff)}</span>}
        <span className="po-at">{fmtKst(p.at)}</span>
        <span className="po-cat">{p.send ? '보냄' : '완료 보고'}</span>
        {p.revs > 0 && <span className="dl-fixed">{`수정 요청 ${p.revs}건 반영`}</span>}
        {p.mine && me?.isAdmin && mode !== 'edit' && <button type="button" className="linkbtn dim" onClick={() => setMode('edit')}>수정</button>}
      </div>
      {big && imgs}
      {mode === 'edit'
        ? <EditBox r={r} p={p} toast={toast} onCancel={() => setMode('')} onDone={() => { setMode(''); reload(); }} />
        : <div className="po-text">{p.text}</div>}
      {p.url && <SendUrl url={p.url} />}
      {!big && imgs}
      <FileList files={p.files} toast={toast} />
      <MarksBlock marks={p.marks} onZoom={onZoom} />
      <div className="po-foot2"><ReadMark recv={p.recv} /><Edited p={p} /></div>
    </div>
  );
}

/* ---------- 진행 기록 (큰 일만) ---------- */
export function HistoryTab({ r, act, me, toast }) {
  const { data, err } = act;
  async function hide(e) {
    if (!window.confirm('이 기록을 지울까요?\n기록만 지워지고, 지금 상태는 그대로예요.')) return;
    try { await api(`/api/requests/${r.id}/events/${e.id}`, { method: 'DELETE' }); toast?.('기록을 지웠어요.'); await act.load(); }
    catch (x) { toast?.(x?.message || '지우지 못했어요.'); }
  }
  let events = (data?.events || []).filter(isBig);
  const legacy = data && !events.some((e) => e.type === 'create');
  if (legacy) events = [{ id: 'legacy', type: 'create', at: r.createdAt, byName: r.name, data: { live: r.live, lead: bizBetween(r.requestDate, r.live) } }, ...events];
  return (
    <div className="dsec">
      {err && <p className="hint">{err}</p>}
      {!data && !err && <p className="hint">불러오는 중…</p>}
      {data && (
        <ol className="tl">
          {events.map((e) => {
            const v = describeEvent(e, r);
            if (!v) return null;
            return (
              <li key={e.id} className={(v.warn ? 'warn ' : '') + (v.ok ? 'ok ' : '') + (v.rev ? 'rev' : '')}>
                <span className="tl-dot"><Icon name={v.ic} size={14} /></span>
                <div className="tl-body">
                  <div className="tl-top"><b>{v.title}</b>{v.warn && <span className="flag">{v.flag}</span>}</div>
                  {v.lines.filter(Boolean).map((l, i) => <div key={i} className="tl-line">{l}</div>)}
                  <div className="tl-meta">{fmtKst(e.at)} · {e.byName || (e.type === 'results' ? '담당 팀' : '—')}{canHideEvent(e, me?.uid) && <button type="button" className="linkbtn dim tl-del" onClick={() => hide(e)}>지우기</button>}</div>
                  <ReadMark recv={e.recv} />
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {legacy && <p className="hint" style={{ margin: '10px 0 0' }}>{'2026-12-01 전에 보낸 요청이에요.\n그 전에 바뀐 내용은 기록에 없어요.'}</p>}
    </div>
  );
}

export const bigCount = (data) => (data?.events || []).filter(isBig).length;
