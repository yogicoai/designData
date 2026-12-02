'use client';
/* 요청 상세의 '전달 사항' 탭 · '진행 이력' 탭 (2026-12-01)
   사용자: "더 쉽게 — 하나의 프로젝트 안에서 요청하고 받고" · "상세가 길다 · 쓰기가 번거롭다 · 확인 표시가 많다 · 이력이 너무 자세하다"
   - 전달 사항 = 그 프로젝트의 주고받기: 맨 위 완성본(받기) → [수정 요청] [자료 전달] [완료 보고] … 버튼 하나로 쓰기 시작(요청하기)
     → 게시글(댓글·답글·수정). 알림 받는 사람은 자동(요청자 → 담당 팀, 담당 팀 → 요청자), 바꿀 때만 '바꾸기'.
   - 확인 표시는 짧게(한 사람이면 '○○ 확인 12/3 14:22', 여럿이면 '확인 1/2' → 누르면 이름·시각), 댓글엔 안 붙임.
   - 진행 이력은 큰 일만(접수 · 요청서 일정 변경 · 처리 · 완성본 · 수정·보완 요청 · 철회). 자세한 기록은 DB 에 그대로(리포트용). */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, RefImg } from './ui';
import ResultsPanel from './ResultsPanel';
import { Avatar } from './FeedView';
import MarkEditor, { MarksBlock, replaceMarks, startOf } from './MarkEditor';
import { canHideEvent } from '@/lib/shared/history';
import { REV_STATES, revLabel, revIndex } from '@/lib/shared/revs';
import { teamColor, teamsOf } from '@/lib/shared/constants';
import { api, uploadImage, deleteFile } from '@/lib/client/api';
import { IMG_TYPES, MAX_IMG_BYTES, LEAD } from '@/lib/shared/constants';
import { formOf } from '@/lib/shared/forms';
import { fmt, fmtKst, fmtMeet, bizBetween } from '@/lib/shared/dates';
import { statusLabel } from '@/lib/shared/model';
import { catsFor, catLabel, isRevCat, TALK } from '@/lib/shared/posts';

const MAX_IMG = 10;
const POLL_MS = 20000;
let seq = 0;
const staffTxt = (k) => (k === '전체' ? '마스터' : `${k} 담당`);
const whoColor = (staff) => (staff && staff !== '전체' ? teamColor(staff) : staff ? '#3FA6D3' : '#8B95A1');

/* ---------- 데이터: 열어 둔 동안 20초마다 · 열면 이 요청에 온 내 알림은 확인 ---------- */
export function useActivity(r, rv, onRead) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try { setData(await api(`/api/requests/${r.id}/activity`)); setErr(''); }
    catch (e) { setErr(e?.message || '기록을 불러오지 못했어요.'); }
  }, [r.id]);
  useEffect(() => { load(); }, [load, r.updatedAt, rv.updatedAt, r.results?.at]);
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

/* ---------- 알림 받을 사람 고르기 ---------- */
function TagPicker({ roster, value, onChange, meId }) {
  const people = useMemo(() => roster.filter((p) => p.login && p.id !== meId), [roster, meId]);
  const byDept = useMemo(() => {
    const m = new Map();
    for (const p of people) { if (!m.has(p.team)) m.set(p.team, []); m.get(p.team).push(p); }
    return [...m.entries()];
  }, [people]);
  const nameOf = (id) => { const p = roster.find((x) => x.id === id); return p ? `${p.name} ${p.title}` : '알 수 없음'; };
  return (
    <div className="tag-row">
      {value.map((id) => (
        <span key={id} className="tag">{nameOf(id)}<button type="button" aria-label={`${nameOf(id)} 빼기`} onClick={() => onChange(value.filter((x) => x !== id))}>✕</button></span>
      ))}
      <select aria-label="알림 받을 사람 추가" value="" onChange={(e) => { const id = e.target.value; if (id && !value.includes(id)) onChange([...value, id]); }}>
        <option value="">+ 사람 추가</option>
        {byDept.map(([dept, list]) => (
          <optgroup key={dept} label={dept}>
            {list.map((p) => <option key={p.id} value={p.id} disabled={value.includes(p.id)}>{`${p.name} ${p.title}${p.staff ? ` · ${staffTxt(p.staff)}` : ''}`}</option>)}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

/* ---------- 쓰기: Flow 댓글 칸 (12-02) — 기본은 그냥 '댓글', 필요할 때 항목(수정 요청·자료 전달·완료 보고 …)을 고름 ---------- */
function quickCats(r, me, canRev) {
  const team = r.team || '디자인';
  const pick = me.isAdmin && !r.mine
    ? ['done', 'material', 'schedule']
    : canRev
      ? ['fix', 'supplement', team === '개발' ? 'direction' : 'sku', 'material']
      : ['material', team === '개발' ? 'direction' : 'sku'];
  return pick.filter((k) => catsFor(team).includes(k));
}

/* mode: 'rev' = 수정 요청 탭 — 늘 펼침 · 수정/보완 요청만 · 이미지부터(완성본 차수를 골라 누르거나 캡처를 붙이면 바로 표시 화면)
         'talk' = 댓글 탭 (수정 요청 항목 없음) */
const resUrl = (id, p) => `/api/requests/${id}/results/file?p=${encodeURIComponent(p)}`;
const baseName = (p) => String(p).split('/').pop();
function Composer({ r, s, me, roster, toast, onZoom, onPosted, ask, mode }) {
  const closed = s === 'withdrawn' || s === 'cancel';
  const canRev = !closed && (r.mine || me.isAdmin);
  const doneMode = mode === 'done'; // 담당 팀 완료 보고 — 고친 곳 표시 (12-02 사용자: "사이트 수정은 완성본 올릴 때 캡처로 이 부분 수정까지 표시해서")
  const revMode = mode === 'rev' || doneMode; // 이미지부터 쓰는 칸
  const allowed = doneMode ? ['done'] : catsFor(r.team).filter((k) => (revMode ? canRev && isRevCat(k) : mode === 'talk' ? !isRevCat(k) && k !== 'done' : canRev || !isRevCat(k)));
  const quick = revMode ? allowed : quickCats(r, me, canRev).filter((k) => allowed.includes(k));
  const more = revMode ? [] : allowed.filter((k) => !quick.includes(k));
  const def = doneMode ? 'done' : revMode ? 'fix' : TALK;
  const login = (id) => roster.find((p) => p.id === id)?.login;
  const autoTo = useCallback(() => {
    const ids = new Set();
    if (me.isAdmin) { if (r.ownerRef && r.ownerRef !== me.uid) ids.add(r.ownerRef); } // 담당 팀 → 요청자
    else {
      roster.filter((p) => teamsOf(r).includes(p.staff) && p.id !== me.uid).forEach((p) => ids.add(p.id)); // 요청자 → 이 요청 담당 팀 (협업이면 두 팀)
      if (!r.mine && r.ownerRef && r.ownerRef !== me.uid) ids.add(r.ownerRef); // 다른 직원 → 요청자에게도
    }
    return [...ids].filter(login);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roster, r.ownerRef, r.team, r.teams, r.mine, me.uid, me.isAdmin]);

  const [cat, setCat] = useState(def);
  const [text, setText] = useState('');
  const [focus, setFocus] = useState(false);
  const [tags, setTags] = useState(autoTo);
  const [editTo, setEditTo] = useState(false);
  const [imgs, setImgs] = useState([]);
  const [marks, setMarks] = useState([]); // 수정 위치 표시 [{src, x, y, note, t?…}] — 이미지별로 붙어 있음
  const [marking, setMarking] = useState(null); // 지금 표시하는 이미지 { src, name }
  const [rounds, setRounds] = useState(null); // 수정 요청 탭: 이미지가 있는 완성본 차수 [{ n, imgs }] 최신 먼저
  const [pick, setPick] = useState(0); // 고른 차수 (0 = 최신)
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const taRef = useRef(null);
  const boxRef = useRef(null);
  const expanded = revMode || focus || !!text || cat !== TALK || imgs.length > 0 || marks.length > 0;

  // 항목을 고르면 그 칸이 보이게 — 위에 고정된 줄에 가리지 않게 scroll-padding 을 씀
  const open = (k) => { setCat(k); setFocus(true); setTimeout(() => { taRef.current?.focus({ preventScroll: true }); boxRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 0); };
  // 바깥(예: 진행 중 '요청서 수정')에서 '수정 요청으로 남겨 주세요' → 그 항목으로 열기
  // 완성본의 '수정 위치 표시' 를 누르고 왔으면 그 이미지로 바로 찍기
  useEffect(() => {
    if (!ask?.cat) return;
    if (ask.cat === TALK ? revMode : !allowed.includes(ask.cat)) return;
    open(ask.cat);
    if (ask.mark) setMarking(ask.mark);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [ask?.n]);

  // 수정 요청 탭: 완성본 차수 전부 (최신만이 아니라 1차 · 2차 … 골라서 표시)
  const hasRes = (r.results?.round || 0) > 0;
  const resAt = r.results?.at;
  useEffect(() => {
    if (!revMode || !(canRev || doneMode) || !hasRes) return undefined;
    let alive = true;
    api(`/api/requests/${r.id}/results`).then((j) => {
      if (!alive) return;
      setRounds((j.rounds || []).filter((g) => g.n && g.files.some((f) => f.image)).map((g) => ({ n: g.n, imgs: g.files.filter((f) => f.image).map((f) => f.p) })).sort((a, b) => b.n - a.n));
    }).catch(() => {});
    return () => { alive = false; };
  }, [revMode, canRev, doneMode, hasRes, r.id, resAt]);

  // 수정 요청 탭이 보이는 동안은 어디를 누른 상태든 Ctrl+V 로 캡처 붙이기 → 올라가면 바로 표시 화면
  const pasteRef = useRef(null);
  pasteRef.current = (e) => {
    const box = boxRef.current;
    if (e.defaultPrevented || marking || !box || box.offsetParent === null) return;
    const host = box.closest('.drawer') || document.body;
    const t = e.target;
    if (t && t !== document.body && !host.contains(t)) return;
    if (t && t !== document.body && !box.contains(t) && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
    const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    e.preventDefault();
    addFiles(files);
  };
  useEffect(() => {
    if (!revMode || !(canRev || (doneMode && me.isAdmin))) return undefined;
    const on = (e) => pasteRef.current?.(e);
    document.addEventListener('paste', on);
    return () => document.removeEventListener('paste', on);
  }, [revMode, canRev, doneMode, me.isAdmin]);

  function reset() { setCat(def); setText(''); setImgs([]); setMarks([]); setTags(autoTo()); setEditTo(false); setFocus(false); }
  const doneMarking = (list) => {
    const src = marking.src;
    setMarks((cur) => replaceMarks(cur, src, list));
    setMarking(null);
    if (list.length && cat === TALK && allowed.includes('fix')) setCat('fix');
  };
  const nOn = (src) => marks.filter((m) => m.src === src).length;
  const removeImg = (x) => { setImgs((cur) => cur.filter((y) => y.k !== x.k)); setMarks((cur) => cur.filter((m) => m.src !== '/api/files/' + x.id)); if (x.id) deleteFile(x.id); };

  async function addFiles(files) {
    const ok = files.filter((f) => IMG_TYPES.includes(f.type));
    if (ok.length < files.length) toast('PNG, JPG, GIF, WEBP 이미지만 올릴 수 있어요.');
    const room = MAX_IMG - imgs.length;
    if (room <= 0) { toast(`캡처는 한 번에 ${MAX_IMG}장까지예요.`); return; }
    let first = true;
    for (const file of ok.slice(0, room)) {
      if (file.size > MAX_IMG_BYTES) { toast(`${file.name}: 20MB를 넘어서 올릴 수 없어요.`); continue; }
      const k = 'i' + ++seq;
      const local = URL.createObjectURL(file);
      setImgs((cur) => [...cur, { k, id: null, local, busy: true }]);
      try {
        const id = await uploadImage(file, 'fb');
        setImgs((cur) => cur.map((x) => (x.k === k ? { ...x, id, busy: false } : x)));
        // 수정 요청 탭: 붙인 캡처는 올라가자마자 표시 화면으로 (말 대신 이미지 위에 '이 부분')
        if (revMode && first) { first = false; setMarking((m) => m || { src: '/api/files/' + id, name: '붙인 캡처' }); }
      } catch (e) {
        setImgs((cur) => cur.filter((x) => x.k !== k));
        toast(e?.message || '캡처를 올리지 못했어요.');
      }
    }
  }

  async function submit() {
    if (!text.trim() && !marks.length) { toast(doneMode ? '고친 곳을 이미지에 표시하거나, 무엇을 고쳤는지 적어 주세요.' : revMode ? '이미지에 고칠 곳을 표시하거나, 어떻게 고칠지 적어 주세요.' : '내용을 적어 주세요.'); taRef.current?.focus(); return; }
    if (imgs.some((x) => x.busy)) { toast('캡처를 올리는 중이에요. 끝나면 다시 눌러 주세요.'); return; }
    setBusy(true);
    try {
      const j = await api(`/api/requests/${r.id}/posts`, { method: 'POST', body: { cat, text: text.trim(), images: imgs.map((x) => x.id).filter(Boolean), tags, marks } });
      reset();
      toast(doneMode ? '완료 보고를 보냈어요. 요청자에게 확인 요청이 갔어요.' : j.notified ? `남겼어요. ${j.notified}명에게 알림이 갔어요.` : '남겼어요.');
      onPosted();
    } catch (e) {
      toast(e?.message || '보내지 못했어요. 다시 시도해 주세요.');
    } finally { setBusy(false); }
  }

  const nameOf = (id) => { const p = roster.find((x) => x.id === id); return p ? `${p.name} ${p.title}` : ''; };
  const rev = isRevCat(cat);
  if (doneMode && !me.isAdmin) return null;
  if (revMode && !doneMode && !canRev) return <p className="hint qc-no">{closed ? '철회·취소된 요청에는 수정 요청을 남길 수 없어요.' : `수정 요청은 요청자(${r.name})와 담당 팀만 남길 수 있어요. 의견은 ‘댓글’ 탭에 남겨 주세요.`}</p>;

  const shown = rounds?.length ? rounds : hasRes && r.results?.thumbs?.length ? [{ n: r.results.round, imgs: r.results.thumbs }] : [];
  const curRound = shown.find((g) => g.n === pick) || shown[0];
  const editor = marking && <MarkEditor src={marking.src} name={marking.name} marks={marks.filter((m) => m.src === marking.src)} start={startOf(marks, marking.src)} onClose={() => setMarking(null)} onDone={doneMarking} />;
  const fileInput = <input type="file" ref={fileRef} accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden onChange={(e) => { addFiles([...e.target.files]); e.target.value = ''; }} />;
  const marksBox = marks.length > 0 && (
    <div className="qc-marks">
      <MarksBlock marks={marks} onZoom={onZoom} />
      <div className="qc-marks-acts">
        {[...new Set(marks.map((m) => m.src))].map((src, i) => <button key={src} type="button" className="linkbtn" onClick={() => setMarking({ src, name: '' })}>{`${i + 1}번째 이미지 표시 고치기`}</button>)}
        <button type="button" className="linkbtn dim" onClick={() => setMarks([])}>표시 모두 지우기</button>
      </div>
    </div>
  );
  const toLine = (
    <div className="qc-to">
      <Icon name="bell" size={14} />
      {editTo ? (
        <TagPicker roster={roster} value={tags} onChange={setTags} meId={me.uid} />
      ) : (
        <span>
          {tags.length ? `알림: ${tags.map(nameOf).filter(Boolean).join(', ')}` : '알림 받을 사람 없음'}
          {rev && !me.isAdmin ? ' · 담당 팀에도 자동으로 가요' : ''}
          <button type="button" className="linkbtn" onClick={() => setEditTo(true)}>{tags.length ? '바꾸기' : '고르기'}</button>
        </span>
      )}
    </div>
  );
  const textArea = (ph, rows) => (
    <textarea
      ref={taRef}
      rows={rows}
      aria-label={revMode ? '덧붙일 말' : '댓글'}
      placeholder={ph}
      value={text}
      onFocus={() => setFocus(true)}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }}
      onPaste={(e) => {
        const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
        if (files.length) { e.preventDefault(); addFiles(files); }
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { const files = [...(e.dataTransfer?.files || [])]; if (files.length) { e.preventDefault(); addFiles(files); } }}
    />
  );

  /* ── 수정 요청 탭: ① 이미지에 표시 → ② 덧붙일 말(선택) → 보내기 ── */
  if (revMode) return (
    <div className={'qc on qc-rev' + (doneMode ? ' qc-done' : '')} ref={boxRef} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const files = [...(e.dataTransfer?.files || [])]; if (files.length) { e.preventDefault(); addFiles(files); } }}>
      <div className="qc-title"><Icon name={doneMode ? 'check' : 'flag'} size={16} />{doneMode ? '고친 곳 알리기 (완료 보고)' : '새 수정 요청 남기기'}</div>
      <div className="qc-step"><b>1</b><span>{doneMode ? '고친 곳을 이미지 위에 표시해 주세요' : '고칠 곳을 이미지 위에 표시해 주세요'}</span><small>{doneMode ? '고친 화면을 캡처해 붙여 넣거나(Ctrl+V) 올린 완성본을 누르면 바로 표시 화면이 열려요' : shown.length ? '완성본을 누르거나, 캡처를 붙여 넣으면(Ctrl+V) 바로 표시 화면이 열려요' : '화면을 캡처해 붙여 넣으면(Ctrl+V) 바로 표시 화면이 열려요'}</small></div>
      {shown.length > 1 && (
        <div className="qc-chips" role="group" aria-label="완성본 차수">
          <span className="qc-k">완성본</span>
          {shown.map((g, i) => <button key={g.n} type="button" aria-pressed={g.n === curRound?.n} onClick={() => setPick(g.n)}>{`${g.n}차${i === 0 ? ' · 최신' : ''}`}</button>)}
        </div>
      )}
      <div className="qc-pick-list">
        {curRound?.imgs.map((p) => {
          const src = resUrl(r.id, p);
          const n = nOn(src);
          return (
            <button key={p} type="button" className={'pk' + (n ? ' on' : '')} title={baseName(p)} onClick={() => setMarking({ src, name: `${curRound.n}차 완성본 · ${baseName(p)}` })}>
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
                <span>{x.busy ? '올리는 중…' : n ? `${n}곳 표시함` : '눌러서 표시'}</span>
              </button>
              {!x.busy && <button type="button" className="x" aria-label="캡처 빼기" onClick={() => removeImg(x)}>✕</button>}
            </div>
          );
        })}
        <button type="button" className="qc-add" onClick={() => fileRef.current?.click()}>
          <Icon name="image" size={20} />
          <b>캡처 붙이기</b>
          <small>Ctrl+V · 눌러서 고르기</small>
        </button>
      </div>
      {marksBox}
      <div className="qc-step"><b>2</b><span>덧붙일 말</span><small>{marks.length ? '선택 — 표시만 해도 보낼 수 있어요' : '이미지 없이 글로만 남겨도 돼요'}</small></div>
      {textArea(doneMode ? '예: 메인 배너 문구 고쳐서 사이트에 반영했어요. 확인 부탁드려요. (선택)' : marks.length ? '전체적으로 바랄 점이 있으면 적어 주세요 (선택)' : '어디를 어떻게 고치면 되는지 적어 주세요. 예: 메인 배너 문구 ‘겨울엔요기보’ → ‘겨울엔 요기보’', 2)}
      {!doneMode && allowed.length > 1 && (
        <div className="qc-chips" role="group" aria-label="종류">
          <span className="qc-k">종류</span>
          {allowed.map((k) => <button key={k} type="button" aria-pressed={cat === k} className="rev" onClick={() => setCat(k)}>{catLabel(k)}</button>)}
        </div>
      )}
      {toLine}
      <div className="qc-foot">
        <span className="sp" />
        {(text || imgs.length > 0 || marks.length > 0) && <button type="button" className="btn ghost sm" onClick={reset}>비우기</button>}
        <button type="button" className="btn primary sm" disabled={busy} onClick={submit}>{busy ? '보내는 중…' : doneMode ? (marks.length ? `완료 보고 보내기 · 표시 ${marks.length}곳` : '완료 보고 보내기') : marks.length ? `${catLabel(cat)} 보내기 · 표시 ${marks.length}곳` : `${catLabel(cat)} 보내기`}</button>
      </div>
      {fileInput}
      {editor}
    </div>
  );

  return (
    <div className={'qc' + (expanded ? ' on' : '')} ref={boxRef}>
      <div className="qc-line">
        <Avatar name={me.label} color={me.staff ? '#3FA6D3' : '#8B95A1'} size={40} />
        {textArea(cat === TALK ? '댓글을 입력해 주세요 (Ctrl+Enter 로 보내기)' : rev ? '어디를 어떻게 고치면 되는지 적어 주세요. 캡처를 붙이면(Ctrl+V) 그 위에 위치도 표시할 수 있어요.' : cat === 'done' ? '예: A 수정 완료해서 사이트에 올렸어요. 확인 부탁드려요.' : cat === 'sku' ? '예: YB-MAX-01 (블루), YB-MAX-02 (그레이)' : '내용을 적어 주세요. 캡처는 Ctrl+V 로 붙여 넣을 수 있어요.', expanded ? 3 : 1)}
      </div>
      {expanded && (
        <div className="qc-form">
          <div className="qc-chips" role="group" aria-label="항목">
            <span className="qc-k">항목</span>
            <button type="button" aria-pressed={cat === TALK} onClick={() => setCat(TALK)}>댓글</button>
            {quick.map((k) => (
              <button key={k} type="button" aria-pressed={cat === k} className={isRevCat(k) ? 'rev' : ''} onClick={() => open(k)}>{catLabel(k)}</button>
            ))}
            {more.length > 0 && (
              <select aria-label="다른 항목" value={more.includes(cat) ? cat : ''} onChange={(e) => e.target.value && open(e.target.value)}>
                <option value="">다른 항목</option>
                {more.map((k) => <option key={k} value={k}>{catLabel(k)}</option>)}
              </select>
            )}
          </div>
          {imgs.length > 0 && (
            <div className="thumbs sm">
              {imgs.map((x) => {
                const n = x.id ? nOn('/api/files/' + x.id) : 0;
                return (
                  <div className="thumb" key={x.k}>
                    <RefImg src={x.local || '/api/files/' + x.id} onZoom={onZoom} />
                    {x.busy ? <span className="busy">올리는 중…</span> : <button type="button" className="x" aria-label="캡처 빼기" onClick={() => removeImg(x)}>✕</button>}
                    {x.id && <button type="button" className="mark-btn" onClick={() => setMarking({ src: '/api/files/' + x.id, name: '캡처' })}>{n ? `${n}곳 표시함` : '위치 표시'}</button>}
                  </div>
                );
              })}
            </div>
          )}
          {marksBox}
          {rev && !marks.length && r.results?.round > 0 && <p className="hint qc-tip">‘수정 요청’ 탭에서 완성본 이미지를 누르면 고칠 곳을 바로 표시할 수 있어요.</p>}
          {editor}
          {fileInput}
          {toLine}
          <div className="qc-foot">
            <button type="button" className="btn ghost sm" onClick={() => fileRef.current?.click()}><Icon name="image" size={16} />캡처 첨부</button>
            <span className="sp" />
            <button type="button" className="btn ghost sm" onClick={reset}>취소</button>
            <button type="button" className="btn primary sm" disabled={busy} onClick={submit}>{busy ? '보내는 중…' : '보내기'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- 고치기 · 이전 내용 · 댓글 ---------- */
function EditBox({ r, p, onDone, onCancel, toast }) {
  const [text, setText] = useState(p.text);
  const [cat, setCat] = useState(p.cat || '');
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!text.trim()) { toast('내용을 비울 수는 없어요.'); return; }
    setBusy(true);
    try {
      await api(`/api/requests/${r.id}/posts/${p.id}`, { method: 'PATCH', body: { text: text.trim(), ...(p.depth ? {} : { cat }) } });
      toast('고쳤어요. 이전 내용도 남아 있어요.');
      onDone();
    } catch (e) { toast(e?.message || '고치지 못했어요.'); setBusy(false); }
  }
  return (
    <div className="po-edit">
      {!p.depth && (
        <select aria-label="항목" value={cat} onChange={(e) => setCat(e.target.value)}>
          {[TALK, ...catsFor(r.team)].map((k) => <option key={k} value={k}>{catLabel(k)}</option>)}
        </select>
      )}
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
          {[...p.edits].reverse().map((x, i) => <li key={i}><small>{`${fmtKst(x.at)}${x.cat ? ` · ${catLabel(x.cat)}` : ''}`}</small><div>{x.text}</div></li>)}
        </ol>
      )}
    </>
  );
}

function ReplyBox({ r, parent, onDone, onCancel, toast, placeholder }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api(`/api/requests/${r.id}/posts`, { method: 'POST', body: { parent, text: text.trim() } });
      setText('');
      onDone();
    } catch (e) { toast(e?.message || '남기지 못했어요.'); }
    finally { setBusy(false); }
  }
  return (
    <div className="re-box">
      <textarea value={text} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } }} />
      <div className="po-acts">
        {onCancel && <button type="button" className="btn ghost sm" onClick={onCancel}>취소</button>}
        <button type="button" className="btn sm primary" disabled={busy || !text.trim()} onClick={send}>{busy ? '남기는 중…' : '남기기'}</button>
      </div>
    </div>
  );
}

function Comment({ r, c, reload, toast }) {
  const [mode, setMode] = useState('');
  if (c.deleted) return (
    <li className={'cm gone' + (c.depth >= 2 ? ' d2' : '')}>
      <div className="cm-text">삭제된 댓글이에요.</div>
      {!!c.replies?.length && <ol className="cm-list">{c.replies.map((x) => <Comment key={x.id} r={r} c={x} reload={reload} toast={toast} />)}</ol>}
    </li>
  );
  async function del() {
    if (!window.confirm(c.replies?.length ? '이 댓글을 지울까요?\n달린 답글은 남고, 이 자리에 ‘삭제된 댓글’로 보여요.' : '이 댓글을 지울까요?')) return;
    try { await api(`/api/requests/${r.id}/posts/${c.id}`, { method: 'DELETE' }); toast('지웠어요.'); await reload(); }
    catch (e) { toast(e?.message || '지우지 못했어요.'); }
  }
  return (
    <li className={'cm' + (c.depth >= 2 ? ' d2' : '')}>
      <div className="cm-head">
        <Avatar name={c.byName} color={whoColor(c.staff)} size={26} />
        <b>{c.byName}</b>{c.staff && <span className="cm-staff">{staffTxt(c.staff)}</span>}
        <span className="cm-at">{fmtKst(c.at)}</span>
        {mode !== 'edit' && <button type="button" className="linkbtn" onClick={() => setMode(mode === 'reply' ? '' : 'reply')}>답글</button>}
        {c.mine && mode !== 'edit' && <button type="button" className="linkbtn dim" onClick={() => setMode('edit')}>수정</button>}
        {c.mine && mode !== 'edit' && <button type="button" className="linkbtn dim del" onClick={del}>삭제</button>}
      </div>
      {mode === 'edit'
        ? <EditBox r={r} p={c} toast={toast} onCancel={() => setMode('')} onDone={() => { setMode(''); reload(); }} />
        : <div className="cm-text">{c.text} <Edited p={c} /></div>}
      {mode === 'reply' && <ReplyBox r={r} parent={c.id} toast={toast} placeholder={`${c.byName}에게 답글 (Ctrl+Enter)`} onCancel={() => setMode('')} onDone={() => { setMode(''); reload(); }} />}
      {!!c.replies?.length && <ol className="cm-list">{c.replies.map((x) => <Comment key={x.id} r={r} c={x} reload={reload} toast={toast} />)}</ol>}
    </li>
  );
}

function Post({ r, p, me, reload, toast, onZoom, nested }) {
  const [mode, setMode] = useState('');
  const [showRe, setShowRe] = useState(false);
  const nRe = (p.replies || []).reduce((a, x) => a + (x.deleted ? 0 : 1) + (x.replies || []).filter((y) => !y.deleted).length, 0);
  const canDel = p.mine && (!p.rev || (p.rs || 'open') === 'open');
  const plainImgs = (p.images || []).filter((id) => !(p.marks || []).some((m) => m.src === '/api/files/' + id));
  async function del() {
    const tail = nRe ? `\n달린 답글 ${nRe}개도 같이 지워져요.` : '';
    if (!window.confirm((p.rev ? `${p.n}번째 ${catLabel(p.cat)}을 지울까요? 담당 팀 알림함에서도 빠져요.` : '이 글을 지울까요?') + tail)) return;
    try { await api(`/api/requests/${r.id}/posts/${p.id}`, { method: 'DELETE' }); toast('지웠어요.'); await reload(); }
    catch (e) { toast(e?.message || '지우지 못했어요.'); }
  }
  return (
    <li className={'po' + (p.rev ? ' rev' : '') + (p.cat === TALK ? ' talk' : '') + (nested ? ' nested' : '')}>
      {nested && <div className="po-follow">↳ 다시 수정 요청</div>}
      <div className="po-head">
        <Avatar name={p.byName} color={whoColor(p.staff)} size={42} />
        <b>{p.byName}</b>{p.staff && <span className="cm-staff">{staffTxt(p.staff)}</span>}
        <span className="po-at">{fmtKst(p.at)}</span>
        {p.cat !== TALK && <span className={'po-cat' + (p.rev ? ' rev' : '')}>{catLabel(p.cat)}{p.n ? ` · ${p.n}번째` : ''}</span>}
        {p.mine && mode !== 'edit' && <button type="button" className="linkbtn dim" onClick={() => setMode('edit')}>수정</button>}
        {canDel && mode !== 'edit' && <button type="button" className="linkbtn dim del" onClick={del}>삭제</button>}
      </div>
      {mode === 'edit'
        ? <EditBox r={r} p={p} toast={toast} onCancel={() => setMode('')} onDone={() => { setMode(''); reload(); }} />
        : <div className="po-text">{p.text}</div>}
      {/* 표시를 단 이미지는 아래 표시 보기에 나오니 썸네일로 또 보이지 않게 (요청서 '요청 내용'과 같은 방식) */}
      {plainImgs.length > 0 && <div className="thumbs sm">{plainImgs.map((id) => <div className="thumb" key={id}><RefImg src={'/api/files/' + id} onZoom={onZoom} /></div>)}</div>}
      <MarksBlock marks={p.marks} onZoom={onZoom} onToggle={me?.isAdmin ? async (i, done) => { try { await api(`/api/requests/${r.id}/posts/${p.id}/marks`, { method: 'PATCH', body: { i, done } }); await reload(); } catch (e) { toast(e?.message || '표시하지 못했어요.'); } } : null} />
      {p.rev && <RevFlow r={r} p={p} me={me} reload={reload} toast={toast} />}
      <div className="po-foot2">
        <ReadMark recv={p.recv} />
        <button type="button" className="linkbtn" onClick={() => setShowRe((v) => !v)}>{nRe ? `답글 ${nRe}` : '답글'}</button>
        <Edited p={p} />
      </div>
      {showRe && (
        <div className="po-re">
          {!!p.replies?.length && <ol className="cm-list">{p.replies.map((c) => <Comment key={c.id} r={r} c={c} reload={reload} toast={toast} />)}</ol>}
          <ReplyBox r={r} parent={p.id} toast={toast} placeholder={`${p.byName}에게 답글 (Ctrl+Enter)`} onDone={reload} />
        </div>
      )}
      {!!p.followUps?.length && <ol className="po-follows">{p.followUps.map((f) => <Post key={f.id} r={r} p={f} me={me} reload={reload} toast={toast} onZoom={onZoom} nested />)}</ol>}
    </li>
  );
}

/* ---------- 수정 요청 하나의 단계 (12-02): 요청됨 → 확인함 → 수정 중 → 반영 완료 → 확인 완료 / 다시 수정 요청 ---------- */
function RevFlow({ r, p, me, reload, toast }) {
  const [busy, setBusy] = useState('');
  const [again, setAgain] = useState(false);
  const [text, setText] = useState('');
  const [round, setRound] = useState(r.results?.round || 1);
  const cur = p.rs || 'open';
  const at = revIndex(cur);
  async function go(to) {
    setBusy(to);
    try {
      await api(`/api/requests/${r.id}/posts/${p.id}/state`, { method: 'POST', body: { to, ...(to === 'done' ? { round } : {}) } });
      toast(`${p.n}번째 수정 요청 → ${revLabel(to)}${to === 'done' ? ` (${round}차본)` : ''}. 알림이 갔어요.`);
      await reload();
    } catch (e) { toast(e?.message || '바꾸지 못했어요.'); }
    finally { setBusy(''); }
  }
  async function sendAgain() {
    if (!text.trim()) { toast('무엇을 다시 고치면 되는지 적어 주세요.'); return; }
    setBusy('again');
    try {
      await api(`/api/requests/${r.id}/posts`, { method: 'POST', body: { cat: p.cat || 'fix', text: text.trim(), follows: p.id } });
      setText(''); setAgain(false);
      toast('다시 수정 요청을 남겼어요. 담당 팀에 알림이 갔어요.');
      await reload();
    } catch (e) { toast(e?.message || '남기지 못했어요.'); }
    finally { setBusy(''); }
  }
  const staff = me.isAdmin;
  const owner = r.mine;
  const rounds = Math.max(1, r.results?.round || 1);
  return (
    <div className={'rv' + (cur === 'again' ? ' again' : '')}>
      <ol className="rv-steps" aria-label="수정 요청 단계">
        {REV_STATES.map((x, i) => <li key={x.k} className={i < at || cur === 'ok' ? 'done' : i === at && cur !== 'again' ? 'now' : ''}><span className="rv-dot" />{x.label}{x.k === 'done' && p.rsRound ? ` (${p.rsRound}차본)` : ''}</li>)}
      </ol>
      {cur === 'again' && <p className="rv-again">재수정 요청으로 이어졌어요 — 아래 글에서 진행해요.</p>}
      {!!p.stateLog?.length && (
        <ul className="rv-log">
          {p.stateLog.map((x, i) => <li key={i}><b>{revLabel(x.to)}{x.round ? ` · ${x.round}차본` : ''}</b><span>{`${x.byName} · ${fmtKst(x.at)}`}</span></li>)}
        </ul>
      )}
      {cur !== 'again' && cur !== 'ok' && (
        <div className="rv-acts">
          {staff && cur === 'open' && <button type="button" className="btn sm" disabled={!!busy} onClick={() => go('seen')}>확인했어요</button>}
          {staff && (cur === 'open' || cur === 'seen') && <button type="button" className="btn sm primary" disabled={!!busy} onClick={() => go('doing')}>수정 시작</button>}
          {staff && (cur === 'doing' || cur === 'seen' || cur === 'open') && (
            <span className="rv-done">
              <select value={round} aria-label="반영한 완성본 차수" onChange={(e) => setRound(Number(e.target.value))}>
                {Array.from({ length: rounds + 1 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{`${n}차본에`}</option>)}
              </select>
              <button type="button" className="btn sm primary" disabled={!!busy} onClick={() => go('done')}>반영 완료</button>
            </span>
          )}
          {cur === 'done' && owner && (
            <>
              <button type="button" className="btn sm primary" disabled={!!busy} onClick={() => go('ok')}>확인 완료</button>
              <button type="button" className="btn sm rv-again-btn" disabled={!!busy} onClick={() => setAgain((v) => !v)}>다시 수정 요청</button>
            </>
          )}
          {cur === 'done' && !owner && <span className="hint">{`${r.name}의 확인을 기다리는 중`}</span>}
          {(cur === 'open' || cur === 'seen' || cur === 'doing') && !staff && <span className="hint">{cur === 'doing' ? '담당 팀이 수정 중이에요' : cur === 'seen' ? '담당 팀이 확인했어요' : '담당 팀 확인을 기다리는 중'}</span>}
        </div>
      )}
      {again && (
        <div className="re-box rv-again-box">
          <textarea value={text} placeholder="무엇을 다시 고치면 되는지 적어 주세요 — 이 수정 요청에 이어 붙어요" aria-label="다시 수정 요청" onChange={(e) => setText(e.target.value)} />
          <div className="po-acts">
            <button type="button" className="btn ghost sm" onClick={() => setAgain(false)}>취소</button>
            <button type="button" className="btn primary sm" disabled={busy === 'again'} onClick={sendAgain}>{busy === 'again' ? '보내는 중…' : '다시 수정 요청 보내기'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- 탭: 전달 사항 (완성본 받기 + 요청하기 + 주고받은 글) ---------- */
/* only: 'rev' = 수정 요청 탭 (수정·보완 요청만, 최근 것부터, 쓰는 칸은 위) / 'talk' = 댓글 탭 (그 밖의 글, 오래된 것부터, 쓰는 칸은 아래) */
export function Talk({ r, s, me, roster, toast, onZoom, onChanged, act, ask, withResults = true, only }) {
  const { data, load } = act;
  const reload = async () => { await load(); onChanged?.(); };
  const all = data?.posts || [];
  const posts = only === 'rev' ? all.filter((p) => p.rev).reverse() : only === 'done' ? all.filter((p) => p.cat === 'done').reverse() : only === 'talk' ? all.filter((p) => !p.rev && p.cat !== 'done') : all;
  const sum = data?.summary;
  const empty = only === 'done' ? (me.isAdmin ? '' : '아직 완료 보고가 없어요.') : only === 'rev' ? '아직 수정 요청이 없어요.' : only === 'talk' ? '아직 댓글이 없어요. 궁금한 점이나 보낼 자료를 아래에 남겨 주세요.' : '아직 댓글이 없어요. 아래에 댓글을 남기거나, 항목에서 [수정 요청]을 골라 고칠 곳을 알려 주세요.';
  const composer = <Composer key={r.id + (only || '')} r={r} s={s} me={me} roster={roster} toast={toast} onZoom={onZoom} onPosted={reload} ask={ask} mode={only} />;
  return (
    <>
      {withResults && s !== 'withdrawn' && <ResultsPanel r={r} s={s} me={me} toast={toast} onZoom={onZoom} onChanged={onChanged} />}
      <div className="dsec talk">
        {(only === 'rev' || only === 'done') && composer}
        {only !== 'talk' && sum?.revTotal > 0 && <p className="po-sum">{`수정·보완 요청 ${sum.revTotal}회 · ${Object.entries(sum.revBy).map(([n, c]) => `${n} ${c}`).join(' · ')}`}</p>}
        {data && !posts.length && empty && <p className="hint talk-empty">{empty}</p>}
        {posts.length > 0 && <ol className="po-list">{posts.map((p) => <Post key={p.id} r={r} p={p} me={me} reload={reload} toast={toast} onZoom={onZoom} />)}</ol>}
        {only !== 'rev' && only !== 'done' && composer}
      </div>
    </>
  );
}

/* ---------- 탭: 진행 이력 (큰 일만) ---------- */
const BIG_EDIT = new Set(['live', 'draft', 'team', 'title', 'name']);
function describe(e, r) {
  const cfg = formOf(r.team);
  const d = e.data || {};
  const change = (c) => {
    if (c.k === 'status') return `상태 ${statusLabel(c.from)} → ${statusLabel(c.to)}`;
    if (c.k === 'designer') return `담당자 ${c.from || '미배정'} → ${c.to || '미배정'}`;
    if (c.k === 'meeting') return c.to ? `미팅 ${fmtMeet(c.to)}` : '미팅 취소';
    if (c.k === 'note') return c.to ? `메모: ${c.to.length > 60 ? c.to.slice(0, 60) + '…' : c.to}` : '메모 지움';
    if (['draft', 'live', 'start'].includes(c.k)) {
      const left = c.k === 'live' && c.to && c.left != null && c.left >= 0 ? ` (그때 남은 영업일 ${c.left}일)` : '';
      return `${c.label} ${c.from ? fmt(c.from) : '미정'} → ${c.to ? fmt(c.to) : '미정'}${left}`;
    }
    return `${c.label}: ${c.from || '없음'} → ${c.to || '없음'}`;
  };
  switch (e.type) {
    case 'create': {
      const lead = d.lead ?? null;
      return { title: d.proxy ? `요청 접수 (${d.for} 대신 등록)` : '요청 접수', lines: [d.live ? `희망 ${cfg.live.short} ${fmt(d.live)} · 작업 기간 영업일 ${lead ?? '?'}일` : ''], warn: lead != null && lead < LEAD, flag: '기본 기간보다 짧음', ic: 'clipboard' };
    }
    case 'edit': {
      const ch = d.changes || [];
      const big = ch.filter((c) => BIG_EDIT.has(c.k));
      const rest = ch.filter((c) => !BIG_EDIT.has(c.k));
      return {
        title: '요청서 수정', ic: 'pencil',
        lines: [...big.map(change), rest.length ? `그 밖에 ${rest.slice(0, 2).map((c) => c.label).join(', ')}${rest.length > 2 ? ` 등 ${rest.length}개` : ''} 수정` : ''],
        warn: ch.some((c) => c.k === 'live' && c.from && c.to && c.to < c.from), flag: '일정 앞당김',
      };
    }
    case 'withdraw': return { title: '요청 철회', lines: [], ic: 'close' };
    case 'review': return d.auto ? { title: '다시 진행중', lines: [d.auto], ic: 'flag', rev: true } : { title: '담당 팀 처리', lines: (d.changes || []).map(change), ic: 'check' };
    case 'results': return { title: `${d.round}차 완성본`, lines: [d.added ? `파일 ${d.added}개` : ''], ic: 'image', ok: true };
    case 'post': return { title: `${catLabel(d.cat)}${d.n ? ` · ${d.n}번째` : ''}${d.marks ? ` · 위치 ${d.marks}곳` : ''}`, lines: [d.text ? `“${d.text}”` : ''], ic: 'flag', rev: true };
    case 'rev_state': return { title: `수정 요청 ${d.n}번째 · ${revLabel(d.to)}${d.round ? ` (${d.round}차본)` : ''}`, lines: [d.text ? `“${d.text}”` : '', d.to === 'again' ? `→ ${d.next}번째 수정 요청으로 이어짐` : ''], ic: d.to === 'ok' || d.to === 'done' ? 'check' : 'flag', ok: d.to === 'ok', rev: d.to !== 'ok' };
    case 'confirm': return { title: d.proxy ? '확인 완료 (담당 팀이 대신)' : '요청자 확인 완료', lines: [`${d.round ? d.round + '차 완성본' : '결과'} 확인 → 완료`], ic: 'check', ok: true };
    default: return null;
  }
}
const isBig = (e) => ['create', 'edit', 'withdraw', 'review', 'results', 'rev_state', 'confirm'].includes(e.type) || (e.type === 'post' && isRevCat(e.data?.cat));

export function HistoryTab({ r, act, me, toast }) {
  const { data, err } = act;
  async function hide(e) {
    if (!window.confirm('이 기록을 지울까요?\n기록 줄만 지워지고, 지금 상태 · 진행률 값은 그대로예요.')) return;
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
            const v = describe(e, r);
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
      {legacy && <p className="hint" style={{ margin: '10px 0 0' }}>진행 이력 기능(2026-12-01) 전에 접수된 요청이라, 그 전의 변경 내용은 여기에 없어요.</p>}
    </div>
  );
}

export const bigCount = (data) => (data?.events || []).filter(isBig).length;
