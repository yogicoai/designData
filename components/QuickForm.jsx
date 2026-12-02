'use client';
/* 간단 요청 (2026-12-01) — 사이트 문구 수정 · 배너 교체 · 오류 수정처럼 작은 일.
   팀 고르기 → 할 일 한두 줄(+ 캡처 붙여 넣기) → 언제까지 → 보내기. 'AI로 정리하기'를 누르면 제목 · 어디 · 지금 · 바꿀 것으로 나눠 주고,
   빠진 걸 짧게 묻고, 큰 일이면 프로젝트 요청을 권함 (ANTHROPIC_API_KEY 가 있을 때만 버튼이 보임) */
import { useEffect, useRef, useState } from 'react';
import { Icon, RefImg, copyText } from './ui';
import { shareText, requestUrl } from '@/lib/shared/model';
import { api, uploadImage, deleteFile } from '@/lib/client/api';
import { DEPTS, MAX_IMG, IMG_TYPES, MAX_IMG_BYTES, teamsOf } from '@/lib/shared/constants';
import TeamPicker from './TeamPicker';
import MarkEditor, { MarksBlock, replaceMarks, startOf } from './MarkEditor';
import { todayStr, parse, ymd, fmt } from '@/lib/shared/dates';

let seq = 0;
const plusDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const thisFriday = (s) => { const d = parse(s); const w = d.getDay(); d.setDate(d.getDate() + (w <= 5 ? 5 - w : 12 - w)); return ymd(d); };
const personLabel = (p) => `${p.name} ${p.title}`;

export default function QuickForm({ active, me, roster, editing, onCancelEdit, onEditSaved, onSubmitted, onToProject, toast, setBanner, onZoom, go }) {
  const orig = editing?.orig;
  const [teams, setTeams] = useState(() => (orig ? teamsOf(orig) : [])); // 두 팀까지 — 먼저 고른 팀이 주 담당
  const team = teams[0] || '';
  const [who, setWho] = useState(orig ? `${orig.dept}|${orig.name}` : `${me.dept}|${me.label}`);
  const [text, setText] = useState(orig?.plan || '');
  const [title, setTitle] = useState(orig?.title || '');
  const [live, setLive] = useState(orig?.live || '');
  const [extra, setExtra] = useState({ where: orig?.where || '', now: orig?.now || '', change: orig?.change || '' });
  const [imgs, setImgs] = useState(() => (orig?.refImages || []).map((id) => ({ k: id, id })));
  const [marks, setMarks] = useState(() => (orig?.marks || []).map((m) => ({ ...m }))); // 캡처 위 '이 부분' 표시 (12-02)
  const [marking, setMarking] = useState(null); // 지금 표시하는 캡처 { src, name }
  const [ai, setAi] = useState(null); // { questions, isProject, projectReason }
  const [aiBusy, setAiBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [err, setErr] = useState({});
  const fileRef = useRef(null);
  const today = todayStr();
  const showSplit = !!(extra.where || extra.now || extra.change || ai);

  // 화면 어디서든 캡처 붙여 넣기 (이 화면이 보일 때만)
  useEffect(() => {
    if (done || !active || marking) return;
    const onPaste = (e) => {
      if (e.defaultPrevented) return;
      const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      addFiles(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  });

  async function addFiles(files) {
    const ok = files.filter((f) => IMG_TYPES.includes(f.type));
    if (ok.length < files.length) toast('PNG, JPG, GIF, WEBP 이미지만 올릴 수 있어요.');
    const room = MAX_IMG - imgs.length;
    if (room <= 0) { toast(`캡처는 ${MAX_IMG}장까지예요.`); return; }
    let first = true;
    for (const file of ok.slice(0, room)) {
      if (file.size > MAX_IMG_BYTES) { toast(`${file.name}: 20MB를 넘어서 올릴 수 없어요.`); continue; }
      const k = 'q' + ++seq;
      const local = URL.createObjectURL(file);
      setImgs((cur) => [...cur, { k, id: null, local, busy: true }]);
      try {
        const id = await uploadImage(file, 'ref');
        setImgs((cur) => cur.map((x) => (x.k === k ? { ...x, id, busy: false } : x)));
        if (first) { first = false; setMarking((m) => m || { src: '/api/files/' + id, name: '붙인 캡처' }); }
      } catch (e) {
        setImgs((cur) => cur.filter((x) => x.k !== k));
        toast(e?.message || '캡처를 올리지 못했어요.');
      }
    }
  }

  async function runAi() {
    if (text.trim().length < 3) { setErr({ text: '무엇을 해 드릴지 먼저 적어 주세요.' }); document.getElementById('q-text')?.focus(); return; }
    setAiBusy(true);
    try {
      const { draft } = await api('/api/ai/quick', { method: 'POST', body: { text: text.trim(), team, due: live } });
      if (draft.team && !teams.length) setTeams([draft.team]);
      if (draft.title) setTitle(draft.title);
      if (draft.due && !live) setLive(draft.due);
      setExtra({ where: draft.where, now: draft.now, change: draft.change });
      setAi({ questions: draft.questions, isProject: draft.isProject, projectReason: draft.projectReason });
      toast('AI 가 정리했어요. 맞는지 보고 고칠 곳만 고쳐 주세요.');
    } catch (e) {
      toast(e?.message || 'AI 정리를 하지 못했어요. 그대로 보내셔도 돼요.');
    } finally { setAiBusy(false); }
  }

  function reset() {
    imgs.forEach((x) => !editing && x.id && deleteFile(x.id));
    setTeams([]); setText(''); setTitle(''); setLive(''); setExtra({ where: '', now: '', change: '' }); setImgs([]); setMarks([]); setAi(null); setErr({});
  }

  async function submit(e) {
    e.preventDefault();
    const bad = {};
    if (!team) bad.team = '요청할 팀을 골라 주세요.';
    if (!text.trim()) bad.text = '무엇을 해 드릴지 적어 주세요.';
    if (!live) bad.live = '언제까지인지 골라 주세요.';
    else if ((!orig || live !== orig.live) && live < today) bad.live = '오늘 이후 날짜로 골라 주세요.';
    if (Object.keys(bad).length) { setErr(bad); return; }
    if (imgs.some((x) => x.busy)) { toast('캡처를 올리는 중이에요. 끝나면 다시 눌러 주세요.'); return; }
    const [dept, name] = who.split('|');
    const body = { kind: 'quick', team, teams, dept, name, title: title.trim(), text: text.trim(), live, ...extra, refImages: imgs.map((x) => x.id).filter(Boolean) };
    const live2 = new Set(body.refImages.map((id) => '/api/files/' + id));
    body.marks = marks.filter((m) => live2.has(m.src));
    setBusy(true);
    setBanner('');
    try {
      if (editing) {
        await api(`/api/requests/${editing.id}`, { method: 'PATCH', body: { action: 'edit', data: body } });
        toast('저장 완료 — 바뀐 항목은 진행 기록에 남았어요.');
        onEditSaved(editing.id);
      } else {
        const { request } = await api('/api/requests', { method: 'POST', body });
        setDone(request);
        setTeams([]); setText(''); setTitle(''); setLive(''); setExtra({ where: '', now: '', change: '' }); setImgs([]); setMarks([]); setAi(null);
        onSubmitted(request);
        window.scrollTo(0, 0);
      }
    } catch (e2) {
      setBanner(e2?.message || '보내지 못했어요. 잠시 후 다시 시도해 주세요. 쓴 내용은 그대로 있어요.');
    } finally { setBusy(false); }
  }

  if (done) {
    return (
      <div className="ticket done-card">
        <Icon name="check" size={30} cls="hero" />
        <div style={{ color: 'var(--muted)', fontSize: 14 }}>간단 요청이 접수됐어요</div>
        <div className="no">{done.no}</div>
        <p style={{ margin: 0, color: 'var(--muted)', maxWidth: '46ch' }}>{`${teamsOf(done).join(' · ')} 담당에게 알림이 갔어요. 진행 상황과 완성본은 ‘요청 현황’에서 그 요청을 열면 볼 수 있어요.`}</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button type="button" className="btn" onClick={() => copyText(shareText(done, {}, requestUrl(done.id, me.site || location.origin)), toast, 'Flow 공유용 요약을 복사했어요. 요청 링크도 들어 있어요.')}>Flow 공유용 요약 복사</button>
          <button type="button" className="btn" onClick={() => { setDone(null); go('list'); }}>요청 현황 보기</button>
          <button type="button" className="btn primary" onClick={() => setDone(null)}>새 요청</button>
        </div>
      </div>
    );
  }

  const deptPeople = (d) => roster.filter((p) => p.team === d);
  return (
    <form className="ticket qk-form" noValidate onSubmit={submit}>
      {editing && (
        <div className="editbar" style={{ margin: 0, borderRadius: 0 }}>
          <span><b>{orig.no}</b> 간단 요청을 고치고 있어요. 바뀐 내용은 진행 이력에 남아요.</span>
          <button type="button" className="btn" onClick={onCancelEdit}>수정 취소</button>
        </div>
      )}
      <div className="q-body">
        <div className={'f' + (err.team ? ' invalid' : '')}>
          <span className="lbl">어느 팀에 요청하나요?<span className="req">*</span></span>
          <TeamPicker value={teams} onChange={(v) => { setTeams(v); setErr({}); }} roster={roster} toast={toast} />
          {err.team ? <span className="err">{err.team}</span> : <span className="hint">두 팀이 같이 해야 하면 두 팀까지 고를 수 있어요 (먼저 고른 팀이 주 담당)</span>}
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
            {who !== `${me.dept}|${me.label}` && <span className="hint">말로 받은 요청을 대신 올려요. 알림은 요청자에게 가요.</span>}
          </div>
        )}

        <div className={'f' + (err.text ? ' invalid' : '')}>
          <label htmlFor="q-text">무엇을 해 드릴까요?<span className="req">*</span></label>
          <textarea
            id="q-text"
            value={text}
            onChange={(e) => { setText(e.target.value); if (err.text) setErr({}); }}
            placeholder={'한두 줄이면 돼요. 고칠 화면은 캡처해서 Ctrl+V 로 붙여 넣어 주세요.\n예) 자사몰 메인 배너 문구 오타 — ‘겨울엔요기보’를 ‘겨울엔 요기보’로 바꿔 주세요. 오늘 중으로요.'}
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
                  {x.busy ? <span className="busy">올리는 중…</span> : <button type="button" className="x" aria-label="캡처 빼기" onClick={() => { setImgs((cur) => cur.filter((y) => y.k !== x.k)); setMarks((cur) => cur.filter((m) => m.src !== src)); if (!editing && x.id) deleteFile(x.id); }}>✕</button>}
                  {x.id && <button type="button" className="mark-btn" onClick={() => setMarking({ src, name: '캡처' })}>{n ? `${n}곳 표시함` : '위치 표시'}</button>}
                </div>
              );
            })}
            <button type="button" className="btn ghost sm" onClick={() => fileRef.current?.click()}><Icon name="image" size={16} />캡처 첨부</button>
            <input type="file" ref={fileRef} accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden onChange={(e) => { addFiles([...e.target.files]); e.target.value = ''; }} />
          </div>
        </div>

        {me.ai && (
          <div className="q-ai">
            <button type="button" className="btn sm" disabled={aiBusy} onClick={runAi}><Icon name="spark" size={16} />{aiBusy ? 'AI 가 정리하는 중…' : ai ? 'AI로 다시 정리' : 'AI로 정리하기'}</button>
            <span className="hint">대충 써도 돼요. AI 가 제목 · 어디 · 지금 · 바꿀 것 · 날짜로 나눠 드려요.</span>
          </div>
        )}

        {ai?.isProject && (
          <div className="q-proj">
            <b>이 일은 프로젝트 요청이 더 맞아 보여요</b>
            <span>{ai.projectReason}</span>
            <button type="button" className="btn sm" onClick={() => onToProject({ teams, title, text })}>프로젝트 요청으로 쓰기</button>
          </div>
        )}

        {showSplit && (
          <div className="q-split">
            <div className="f"><label htmlFor="q-where">어디</label><input id="q-where" type="text" value={extra.where} placeholder="예: 자사몰 메인 배너 2번째" onChange={(e) => setExtra((c) => ({ ...c, where: e.target.value }))} /></div>
            <div className="f"><label htmlFor="q-now">지금</label><input id="q-now" type="text" value={extra.now} placeholder="예: ‘겨울엔요기보’" onChange={(e) => setExtra((c) => ({ ...c, now: e.target.value }))} /></div>
            <div className="f full"><label htmlFor="q-change">바꿀 것</label><textarea id="q-change" value={extra.change} placeholder="예: ‘겨울엔 요기보’로 띄어쓰기" onChange={(e) => setExtra((c) => ({ ...c, change: e.target.value }))} /></div>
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
            <label htmlFor="q-live">언제까지?<span className="req">*</span></label>
            <input id="q-live" type="date" value={live} min={today} onChange={(e) => { setLive(e.target.value); if (err.live) setErr({}); }} />
            <div className="q-days">
              {[['오늘', today], ['내일', plusDays(today, 1)], ['이번 주 금요일', thisFriday(today)]].map(([l, v]) => (
                <button key={l} type="button" aria-pressed={live === v} onClick={() => setLive(v)}>{l}</button>
              ))}
            </div>
            {err.live && <span className="err">{err.live}</span>}
          </div>
          <div className="f">
            <label htmlFor="q-title">제목 <span className="opt">(선택)</span></label>
            <input id="q-title" type="text" value={title} placeholder="비워 두면 첫 줄로 정해져요" onChange={(e) => setTitle(e.target.value)} />
          </div>
        </div>
      </div>
      <div className="submit-bar">
        <span className="note">{live ? `${fmt(live)}까지 · ` : ''}보내면 {teams.length ? teams.join(' · ') : '담당'} 팀에 바로 알림이 가요.</span>
        {!editing && <button type="button" className="btn ghost" onClick={reset}>비우기</button>}
        <button type="submit" className="btn primary" disabled={busy}>{busy ? '보내는 중…' : editing ? '수정 저장' : '요청 보내기'}</button>
      </div>
    </form>
  );
}
