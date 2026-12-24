'use client';
/* 간단 요청 (2026-12-01) — 사이트 문구 수정 · 배너 교체 · 오류 수정처럼 작은 일. 한 화면이면 끝남.
   요청 부서(팀) → 제목 → 요청 내용 한두 줄(+ 캡처 붙여 넣기) → 완료 요청 날짜 → 보내기.
   12-08 동료: 제목은 '요청 내용' 위 · 필수(Flow 처럼) · 문구는 프로젝트 요청처럼 짧게(요청 부서 · 요청 내용 · 완료 요청 날짜). 'AI로 정리하기'를 누르면 제목 · 어디 · 지금 · 바꿀 것으로 나눠 주고,
   빠진 걸 짧게 묻고, 큰 일이면 프로젝트 요청을 권함 (ANTHROPIC_API_KEY 가 있을 때만 버튼이 보임).
   쓰던 내용은 이 브라우저에 사람마다 임시 저장 (QUICK_KEY:<uid>) — 팀 · 날짜만 골라 둔 건 '쓰던 내용'으로 안 침 (12-10)
   개발을 고르면 '수정할 페이지 URL' 칸이 나오고 필수 (12-10 — 주소가 없는 일이면 '없음') */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, RefImg } from './ui';
import { api, deleteFile } from '@/lib/client/api';
import { store, QUICK_KEY, draftKey } from '@/lib/client/store';
import { DEPTS, teamsOf } from '@/lib/shared/constants';
import { PAGE_URL, urlQuick, urlQuickReq } from '@/lib/shared/forms';
import { useAttach, attachOf, droppedFiles, hasFiles, busyText, FileRows } from './Attach';
import TeamPicker from './TeamPicker';
import MarkEditor, { MarksBlock, replaceMarks, startOf } from './MarkEditor';
import { todayStr, parse, ymd } from '@/lib/shared/dates';

const plusDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
/* 날짜 바로 고르기: 오늘 · 내일 · 이번 주 금요일 (금요일이 오늘 · 내일이면 다음 주 금요일) */
function quickDays(today) {
  const w = parse(today).getDay();
  const toFri = w <= 5 ? 5 - w : 12 - w;
  return [['오늘', today], ['내일', plusDays(today, 1)], toFri < 2 ? ['다음 주 금요일', plusDays(today, toFri + 7)] : ['이번 주 금요일', plusDays(today, toFri)]];
}
const personLabel = (p) => `${p.name} ${p.title}`;
/* 임시저장에 적은 게 있는지 — 팀 · 완료 날짜만 골라 두고 닫은 건 다음에 열 때 안 이어 씀 (12-10 사용자: 처음 열었는데 부서가 골라져 있을 때가 있다).
   고른 팀 · 날짜는 적은 게 있을 때 같이 저장 · 되살림 */
const quickFilled = (d) => !!d && (['text', 'title', 'url', 'where', 'now', 'change'].some((k) => String(d[k] || '').trim()) || !!(d.refImages?.length || d.refFiles?.length));

export default function QuickForm({ active, openN, seed, me, roster, editing, onBack, onHas, onCancelEdit, onEditSaved, onSent, onToProject, toast, onZoom }) {
  const orig = editing?.orig;
  const dkey = useMemo(() => draftKey(QUICK_KEY, me.uid), [me.uid]);
  const saved = useRef(undefined);
  if (saved.current === undefined) { const d = editing || !dkey ? null : store.get(dkey); saved.current = quickFilled(d) ? d : null; }
  const init = orig || saved.current;
  const [teams, setTeams] = useState(() => (init ? teamsOf(init) : [])); // 두 팀까지 — 먼저 고른 팀이 주 담당
  const team = teams[0] || '';
  const [who, setWho] = useState(orig ? `${orig.dept}|${orig.name}` : `${me.dept}|${me.label}`);
  const [text, setText] = useState(orig?.plan || saved.current?.text || '');
  const [title, setTitle] = useState(init?.title || '');
  const [url, setUrl] = useState(init?.url || ''); // 수정할 페이지 URL (12-10 — 개발을 고르면)
  const [live, setLive] = useState(init?.live || '');
  const [byStaff, setByStaff] = useState(() => !init?.live && init?.liveBy === 'staff'); // '작업자 지정'(12-10) — 완료 날짜를 담당자에게 맡김
  const [extra, setExtra] = useState({ where: init?.where || '', now: init?.now || '', change: init?.change || '' });
  const at = useAttach({
    role: 'ref', toast, imgWord: '캡처', init: attachOf(init),
    onImage: (id, first) => { if (first) setMarking((m) => m || { src: '/api/files/' + id, name: '붙인 캡처' }); }, // 붙인 캡처는 바로 표시 화면으로
  });
  const imgs = at.imgs;
  const [marks, setMarks] = useState(() => (init?.marks || []).map((m) => ({ ...m }))); // 캡처 위 '이 부분' 표시 (12-02)
  const [marking, setMarking] = useState(null); // 지금 표시하는 캡처 { src, name }
  const [ai, setAi] = useState(null); // { questions, isProject, projectReason }
  const [aiBusy, setAiBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState({});
  const [msg, setMsg] = useState(''); // 보내지 못한 까닭
  const fileRef = useRef(null);
  const today = todayStr();
  const showSplit = !!(extra.where || extra.now || extra.change || ai);
  const urlShow = urlQuick(teams); // 개발을 고르면 보임
  const urlNeed = urlQuickReq(teams); // 필수인지 (12-11 선택)

  /* 쓰던 내용 임시 저장 + 고르는 화면에 '이어서 쓰기' 알림 — 팀 · 날짜만 고른 건 안 셈(적은 게 있을 때 같이 저장) */
  const dirty = !!(text.trim() || title.trim() || url.trim() || extra.where || extra.now || extra.change || imgs.length || at.files.length);
  useEffect(() => {
    if (editing || !dkey) return;
    if (!dirty) store.del(dkey);
    else store.set(dkey, { teams, text, title, url, live, liveBy: byStaff ? 'staff' : '', ...extra, marks, refImages: imgs.map((x) => x.id).filter(Boolean), refFiles: at.files.filter((x) => x.id).map(({ id, name, size }) => ({ id, name, size })) });
  }, [editing, dkey, dirty, teams, text, title, url, live, byStaff, extra, marks, imgs, at.files]);
  useEffect(() => { if (!editing) onHas?.(dirty); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [dirty, editing]);
  /* 팝업을 새로 열 때 · 닫을 때 — 팀 · 날짜만 골라 두고 닫았으면 그것도 비움 (처음엔 늘 아무것도 안 골라진 채로) */
  useEffect(() => {
    if (editing || dirty) return;
    setTeams((t) => (t.length ? [] : t)); setLive(''); setByStaff(false); setErr({});
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [openN]);

  /* 프로젝트 요청서의 안내(VMD)에서 넘어오면 거기서 고른 팀으로 — 쓰던 간단 요청에 팀이 있으면 그대로 */
  useEffect(() => { if (seed?.teams?.length) setTeams((t) => (t.length ? t : seed.teams)); }, [seed?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (active) setMsg(''); }, [active]);

  // 화면 어디서든 캡처 붙여 넣기 (이 화면이 보일 때만)
  useEffect(() => {
    if (!active || marking) return;
    const onPaste = (e) => {
      if (e.defaultPrevented) return;
      const files = [...(e.clipboardData?.files || [])];
      if (!files.length) return;
      e.preventDefault();
      at.add(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  });

  async function runAi() {
    if (text.trim().length < 3) { setErr({ text: '요청 내용을 먼저 적어 주세요.' }); document.getElementById('q-text')?.focus(); return; }
    setAiBusy(true);
    try {
      const { draft } = await api('/api/ai/quick', { method: 'POST', body: { text: text.trim(), team, due: live } });
      if (draft.team && !teams.length) setTeams([draft.team]);
      if (draft.title) setTitle(draft.title);
      if (draft.due && !live && !byStaff) setLive(draft.due);
      setExtra({ where: draft.where, now: draft.now, change: draft.change });
      setAi({ questions: draft.questions, isProject: draft.isProject, projectReason: draft.projectReason });
      toast('AI 가 정리했어요. 맞는지 보고 고칠 곳만 고쳐 주세요.');
    } catch (e) {
      toast(e?.message || 'AI 정리를 하지 못했어요. 그대로 보내셔도 돼요.');
    } finally { setAiBusy(false); }
  }

  function empty() {
    setTeams([]); setText(''); setTitle(''); setUrl(''); setLive(''); setByStaff(false); setExtra({ where: '', now: '', change: '' }); at.clear(); setMarks([]); setAi(null); setErr({}); setMsg('');
  }
  function reset() {
    if (!window.confirm('쓰던 내용을 모두 지울까요?')) return;
    [...at.imgs, ...at.files].forEach((x) => x.id && deleteFile(x.id));
    empty();
  }

  async function submit(e) {
    e.preventDefault();
    const bad = {};
    if (!team) bad.team = '요청 부서를 골라 주세요.';
    if (!title.trim()) bad.title = '제목을 적어 주세요.';
    if (!text.trim()) bad.text = '요청 내용을 적어 주세요.';
    if (urlNeed && !url.trim()) bad.url = PAGE_URL.miss;
    if (!live && !byStaff) bad.live = '완료 요청 날짜를 골라 주세요.';
    else if (live && (!orig || live !== orig.live) && live < today) bad.live = '오늘 이후 날짜로 골라 주세요.';
    if (Object.keys(bad).length) {
      setErr(bad);
      setTimeout(() => { const el = document.getElementById(bad.team ? 'q-teams' : bad.title ? 'q-title' : bad.text ? 'q-text' : bad.url ? 'q-url' : 'q-live'); el?.scrollIntoView({ block: 'center' }); el?.focus(); }, 0);
      return;
    }
    if (at.busy) { toast('파일을 올리는 중이에요. 다 올라가면 다시 눌러 주세요.'); return; }
    const [dept, name] = who.split('|');
    const body = { kind: 'quick', team, teams, dept, name, title: title.trim(), text: text.trim(), url: url.trim(), live: byStaff ? '' : live, liveBy: byStaff ? 'staff' : '', ...extra, refImages: imgs.map((x) => x.id).filter(Boolean), refFiles: at.files.filter((x) => x.id).map(({ id, name }) => ({ id, name })) };
    const srcs = new Set(body.refImages.map((id) => '/api/files/' + id));
    body.marks = marks.filter((m) => srcs.has(m.src));
    setBusy(true);
    setMsg('');
    try {
      if (editing) {
        await api(`/api/requests/${editing.id}`, { method: 'PATCH', body: { action: 'edit', data: body } });
        toast('저장했어요. 바뀐 항목은 진행 기록에 남았어요.');
        onEditSaved(editing.id);
      } else {
        const { request } = await api('/api/requests', { method: 'POST', body });
        empty();
        onSent(request);
      }
    } catch (e2) {
      setMsg(e2?.message || '보내지 못했어요. 잠시 후 다시 눌러 주세요.\n쓴 내용은 그대로 있어요.');
    } finally { setBusy(false); }
  }

  const deptPeople = (d) => roster.filter((p) => p.team === d);
  return (
    <form
      className="wz qk-form"
      noValidate
      onSubmit={submit}
      onDragOver={(e) => { if (hasFiles(e)) e.preventDefault(); }}
      onDrop={(e) => { if (!hasFiles(e)) return; e.preventDefault(); at.add(droppedFiles(e.dataTransfer, toast)); }}
    >
      <div className="wz-body q-body">
        <div className={'f' + (err.team ? ' invalid' : '')}>
          <span className="lbl">요청 부서<span className="req">*</span></span>
          <TeamPicker id="q-teams" value={teams} onChange={(v) => { setTeams(v); setErr({}); }} roster={roster} toast={toast} />
          {/* 고르는 법이라 '설명 글 보기'를 꺼도 늘 보임 (12-08) */}
          {err.team ? <span className="err">{err.team}</span> : <span className="hint">{'두 팀이 같이 해야 하면 두 팀을 골라 주세요.\n먼저 고른 팀이 주 담당이에요.'}</span>}
        </div>

        {me.isAdmin && !editing && (
          <div className="f">
            <label htmlFor="q-who">요청자</label>
            <select id="q-who" value={who} onChange={(e) => setWho(e.target.value)}>
              {DEPTS.map((d) => (
                <optgroup key={d} label={d}>
                  {deptPeople(d).map((p) => <option key={p.id} value={`${d}|${personLabel(p)}`}>{personLabel(p)}{personLabel(p) === me.label ? ' (나)' : ''}</option>)}
                </optgroup>
              ))}
            </select>
            {who !== `${me.dept}|${me.label}` && <span className="hint">{'말로 받은 요청을 대신 올려요.\n알림은 요청자에게 가요.'}</span>}
          </div>
        )}

        <div className={'f' + (err.title ? ' invalid' : '')}>
          <label htmlFor="q-title">제목<span className="req">*</span></label>
          <input id="q-title" type="text" value={title} placeholder="예) 자사몰 메인 배너 오타 수정" onChange={(e) => { setTitle(e.target.value); if (err.title) setErr({}); }} />
          {err.title && <span className="err">{err.title}</span>}
        </div>

        <div className={'f' + (err.text ? ' invalid' : '')}>
          <label htmlFor="q-text">요청 내용<span className="req">*</span></label>
          <textarea
            id="q-text"
            value={text}
            onChange={(e) => { setText(e.target.value); if (err.text) setErr({}); }}
            placeholder={'한두 줄이면 돼요. 캡처는 Ctrl+V 로 붙여 넣어요.\n예) 메인 배너 두 번째 장 문구\n‘겨울엔요기보’ → ‘겨울엔 요기보’'}
          />
          {err.text && <span className="err">{err.text}</span>}
          {marks.length > 0 && <MarksBlock marks={marks} onZoom={onZoom} />}
          {marking && <MarkEditor src={marking.src} name={marking.name} marks={marks.filter((m) => m.src === marking.src)} start={startOf(marks, marking.src)} onClose={() => setMarking(null)} onDone={(list) => { setMarks((cur) => replaceMarks(cur, marking.src, list)); setMarking(null); }} />}
          <div className="q-caps">
            {imgs.map((x) => {
              const src = '/api/files/' + x.id;
              const n = x.id ? marks.filter((m) => m.src === src).length : 0;
              return (
                <div className="thumb" key={x.k}>
                  <RefImg src={x.local || src} onZoom={onZoom} />
                  {x.busy && <span className="busy">{busyText(x)}</span>}
                  <button type="button" className="x" aria-label={x.busy ? '올리기 취소' : '캡처 빼기'} onClick={() => { at.removeImg(x, !editing); setMarks((cur) => cur.filter((m) => m.src !== src)); }}>✕</button>
                  {x.id && <button type="button" className="mark-btn" onClick={() => setMarking({ src, name: '캡처' })}>{n ? `${n}곳 표시함` : '위치 표시'}</button>}
                </div>
              );
            })}
            <button type="button" className="btn sm att-btn" onClick={() => fileRef.current?.click()}><Icon name="clip" size={16} />캡처 · 파일 첨부</button>
            <span className="hint hint-long">어떤 파일이든 되고, 용량 제한이 없어요.</span>
            <input type="file" ref={fileRef} multiple hidden onChange={(e) => { at.add([...e.target.files]); e.target.value = ''; }} />
          </div>
          <FileRows files={at.files} onRemove={(x) => at.removeFile(x, !editing)} />
        </div>

        {/* 수정할 페이지 URL (12-10) — 개발을 고르면 필수. 개발을 빼도 적어 둔 글은 남아 보임 */}
        {(urlShow || url.trim()) && (
          <div className={'f' + (err.url ? ' invalid' : '')}>
            <label htmlFor="q-url">{PAGE_URL.label}{urlNeed ? <span className="req">*</span> : <small className="opt">선택</small>}</label>
            <textarea id="q-url" className="url-ta" value={url} placeholder={PAGE_URL.ph} onChange={(e) => { setUrl(e.target.value); if (err.url) setErr({}); }} />
            {err.url ? <span className="err">{err.url}</span> : <span className="hint">{PAGE_URL.hint}</span>}
          </div>
        )}

        {me.ai && (
          <div className="q-ai">
            <button type="button" className="btn sm" disabled={aiBusy} onClick={runAi}><Icon name="spark" size={16} />{aiBusy ? 'AI 가 정리하는 중…' : ai ? 'AI로 다시 정리' : 'AI로 정리하기'}</button>
            <span className="hint hint-long">{'대충 써도 돼요.\nAI 가 제목 · 어디 · 지금 · 바꿀 것 · 날짜로 나눠 드려요.'}</span>
          </div>
        )}

        {ai?.isProject && (
          <div className="q-proj">
            <b>이 일은 프로젝트 요청이 더 맞아 보여요</b>
            <span>{ai.projectReason}</span>
            <button type="button" className="btn sm" onClick={() => onToProject({ teams, title, text, url })}>프로젝트 요청으로 쓰기</button>
          </div>
        )}

        {showSplit && (
          <div className="q-split">
            <div className="f"><label htmlFor="q-where">어디</label><input id="q-where" type="text" value={extra.where} placeholder="예) 자사몰 메인 배너 2번째" onChange={(e) => setExtra((c) => ({ ...c, where: e.target.value }))} /></div>
            <div className="f"><label htmlFor="q-now">지금</label><input id="q-now" type="text" value={extra.now} placeholder="예) ‘겨울엔요기보’" onChange={(e) => setExtra((c) => ({ ...c, now: e.target.value }))} /></div>
            <div className="f full"><label htmlFor="q-change">바꿀 것</label><textarea id="q-change" value={extra.change} placeholder="예) ‘겨울엔 요기보’로 띄어쓰기" onChange={(e) => setExtra((c) => ({ ...c, change: e.target.value }))} /></div>
            {!!ai?.questions?.length && (
              <div className="q-ask full">
                <b>이것도 적어 주시면 더 빨라요</b>
                <ul>{ai.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
              </div>
            )}
          </div>
        )}

        <div className="q-row">
          <div className={'f' + (err.live ? ' invalid' : '')}>
            <label htmlFor="q-live">완료 요청 날짜<span className="req">*</span></label>
            <input id="q-live" type="date" value={live} min={today} onChange={(e) => { setLive(e.target.value); if (e.target.value) setByStaff(false); if (err.live) setErr({}); }} />
            <div className="q-days">
              {quickDays(today).map(([l, v]) => (
                <button key={l} type="button" aria-pressed={!byStaff && live === v} onClick={() => { setLive(v); setByStaff(false); if (err.live) setErr({}); }}>{l}</button>
              ))}
              <button type="button" className="q-by" aria-pressed={byStaff} onClick={() => { setByStaff((v) => !v); setLive(''); if (err.live) setErr({}); }}>작업자 지정</button>
            </div>
            {byStaff && <span className="q-by-note">{'담당자가 일정을 보고 완료 날짜를 정해요.\n정해지면 알림이 가요.'}</span>}
            {err.live && <span className="err">{err.live}</span>}
          </div>
        </div>
      </div>
      {msg && <p className="wz-err" role="alert">{msg}</p>}
      <div className="wz-foot">
        <div className="wz-btns">
          {editing
            ? <button type="button" className="btn" onClick={onCancelEdit}>수정 취소</button>
            : <button type="button" className="btn" onClick={onBack}><Icon name="left" size={16} />이전</button>}
          {!editing && dirty && <button type="button" className="btn ghost sm" onClick={reset}>비우기</button>}
        </div>
        <span className="note hint-long">{editing ? '바뀐 항목은 진행 기록에 남아요.' : `${teams.length ? teams.join(' · ') : '담당'} 팀에 바로 알림이 가요.`}</span>
        <div className="wz-btns r">
          <button type="submit" className="btn primary" disabled={busy}>{busy ? (editing ? '저장 중…' : '보내는 중…') : editing ? '수정 저장' : '요청 보내기'}</button>
        </div>
      </div>
    </form>
  );
}
