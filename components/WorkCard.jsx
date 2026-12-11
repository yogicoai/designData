'use client';
/* 상세 팝업 위쪽 '업무 처리' 칸 — 담당 팀만 (2026-12-04 피드백: "위에서 일정 · 상태를 바꾸고, 그 아래에 요청서 내용이 자세히")
   ① 상태: 요청 → 진행 → 검토 → 완료 네 칸 + 작은 [보류 · 취소] 하나. ‘진행’으로 바꾸면 그게 작업 시작
      (12-09 사용자: "이거 그냥 바꾸면 작업 시작했다라고 가면 되지 않아 · 예정이란 말도 헷갈린다" — [확인했어요] · '예정' 없앰)
      12-10 동료 피드백: "잘못 누를 수 있으니 바꾼 뒤 [변경사항 저장]을 눌러야 반영" — 칸을 누르면 '고른 상태'로만 표시(want),
      [변경사항 저장]을 눌러야 저장 · 알림. 보류 · 취소는 "하나로 합치고 작게, 존재감 없게(자주 안 씀)" → 작은 버튼 하나 → 까닭 칸에서 고름
   ② 지금 할 일 한 줄 + 버튼 — 새 요청엔 없음(위 ‘진행’ 한 번이면 돼서). 12-09 "진행률은 필요 없을 것 같아" — 진행률 칸 없앰(예전 값은 DB 에 그대로)
   ③ 담당 · 일정: 늘 보이고, 바꾸면 [변경사항 저장]이 나타남. 상태를 골라 둔 채 저장하면 바꾼 칸도 같이 저장
      미팅 · 메모는 값이 있거나 [+ 미팅 · 메모]를 눌렀을 때만 (요청서가 더 잘 보이게) */
import { useEffect, useRef, useState } from 'react';
import { Icon, stageVars } from './ui';
import MeetPicker from './MeetPicker';
import { api } from '@/lib/client/api';
import { STAGES, ASSIGNEES } from '@/lib/shared/constants';
import { kstToday } from '@/lib/shared/dates';
import { progressOf, requesterCompletes } from '@/lib/shared/revs';
import { formOf } from '@/lib/shared/forms';
import { TONE } from '@/lib/shared/guide';
import { roundWord, LIVE_BY_STAFF } from '@/lib/shared/model';

/* 처리 정보 저장 본문 — 저장돼 있는 값 그대로 + 바꾸는 값만 patch 로 */
const reviewBody = (r, rv, s, patch = {}) => ({
  status: s === 'withdrawn' ? 'review' : s,
  designer: rv.designer || r.assignee || '', start: rv.start || '', draft: rv.draft || '', live: rv.live || '',
  meeting: rv.meeting || '', note: rv.note || '', now: rv.now || '', pct: rv.pct ?? '',
  ...(r.track ? { track: r.track } : {}), // 협업 요청의 함께하는 팀 (12-10)
  ...patch,
});

const STEPS = STAGES.filter((x) => x.k !== 'hold'); // 요청 · 진행 · 검토 · 완료
const STAGE_MSG = {
  review: '‘요청’으로 되돌렸어요.',
  progress: '작업을 시작했어요. ‘진행’이 됐고 요청자에게 알림이 가요.',
  check: '‘검토’로 바꿨어요. 요청자에게 알림이 가요.',
  done: '완료했어요. 요청자에게 알림이 가요.',
  hold: '보류했어요. 요청자에게 알림이 가요.',
  cancel: '취소했어요. 요청자에게 알림이 가요.',
};

/* '지금 할 일' 상자 — 담당 팀 · 요청자 화면이 같이 씀 */
export function NextStep({ g, busy, onAct, children }) {
  const tone = TONE[g.tone] || TONE.info;
  return (
    <div className={'ns ns-' + g.tone}>
      <span className="ns-ic"><Icon name={tone.ic} size={20} /></span>
      <div className="ns-body">
        <small>{tone.label}</small>
        <b>{g.title}</b>
        {g.text && <p>{g.text}</p>}
        {g.hint && <p className="hint-long">{g.hint}</p>}
      </div>
      {g.acts.length > 0 && (
        <div className="ns-acts">
          {g.acts.map((a) => <button key={a.do} type="button" className={'btn' + (a.primary ? ' primary' : '')} disabled={!!busy} onClick={() => onAct(a.do)}>{a.label}</button>)}
        </div>
      )}
      {children}
    </div>
  );
}

/* 일정 칸의 값 — 확정한 값이 없으면 요청자가 적은 희망 날짜 */
const formBase = (r, rv) => ({
  designer: rv.designer || r.assignee || '', start: rv.start || '', draft: rv.draft || r.draft || '', live: rv.live || r.live || '',
  meeting: rv.meeting || '', note: rv.note || '',
});

/* step = '지금 할 일' 상자를 바꿔 그리기 ({ busy, onAct }) => 상자 — 보낸 시안을 그 자리에서 보여 줄 때(Drawer SianCheck, 12-10)
   tabs = 협업 요청의 팀 탭 [디자인] [개발] (12-10) — r · rv 는 고른 팀만 떼어 본 것(lib/shared/track.js), 저장할 때 r.track 을 같이 보냄 */
export default function WorkCard({ r, rv, s, st, me, g, toast, refresh, onAct, busy: outerBusy, step, tabs }) {
  const cfg = formOf(r.team);
  const base = formBase(r, rv);
  const [f, setF] = useState(base);
  const [busy, setBusy] = useState(false);
  const [want, setWant] = useState(''); // 골라 둔 상태 — [변경사항 저장]을 눌러야 바뀜 (12-10 동료 피드백)
  const [stop, setStop] = useState(''); // '' | 'hold' | 'cancel' — 까닭 적는 칸
  const [why, setWhy] = useState('');
  const [more, setMore] = useState(false); // 미팅 · 메모 칸
  const whyRef = useRef(null);
  const set = (k, val) => setF((c) => ({ ...c, [k]: val }));
  const changed = Object.keys(base).filter((k) => String(f[k] || '').trim() !== String(base[k] || '').trim());
  const people = [...ASSIGNEES, ...(f.designer && !ASSIGNEES.includes(f.designer) ? [f.designer] : [])];
  const at = progressOf(r, rv, s).at; // 멈춘(보류 · 취소) 요청이면 멈춘 자리
  const stopped = st === 'hold' || st === 'cancel';
  const extra = more || !!(f.meeting || f.note || base.meeting || base.note || r.meet);

  // 다른 사람이 저장하면 따라 바꾸되, 내가 고치던 칸은 그대로
  const prev = useRef(base);
  useEffect(() => {
    const was = prev.current;
    setF((cur) => Object.fromEntries(Object.keys(base).map((k) => [k, String(cur[k] || '') !== String(was[k] || '') ? cur[k] : base[k]])));
    prev.current = base;
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [rv.updatedAt, r.updatedAt]);
  useEffect(() => { if (stop) whyRef.current?.focus(); }, [stop]);
  useEffect(() => { if (want && want === st) setWant(''); /* 다른 사람이 같은 상태로 바꿈 */ }, [st, want]);

  const values = (keys) => Object.fromEntries(keys.map((k) => [k, String(f[k] || '').trim()]));
  async function put(patch, msg) {
    if (f.draft && f.live && f.draft > f.live) { toast(`${cfg.draft.short} 날짜는 ${cfg.live.short} 날짜보다 앞이어야 해요.`); return false; }
    setBusy(true);
    try {
      await api(`/api/reviews/${r.id}`, { method: 'PUT', body: reviewBody(r, rv, s, patch) });
      toast(msg);
      await refresh();
      return true;
    } catch (e) {
      toast(e?.message || '저장하지 못했어요. 다시 시도해 주세요.');
      return false;
    } finally { setBusy(false); }
  }
  const blockDone = (k) => {
    if (k !== 'done' || !requesterCompletes(r) || r.confirmedAt) return false;
    toast(`이 요청은 요청자가 [이대로 확정]을 눌러야 끝나요. ‘${roundWord(r)}’ 탭에서 보내서 확정을 부탁해 주세요.`);
    return true;
  };
  /* 상태 칸 누르기 = 고르기만 (저장은 [변경사항 저장]) — 지금 상태를 다시 누르면 고른 걸 풂 */
  function choose(k) {
    if (busy) return;
    if (k === st || k === want) { setWant(''); return; }
    if (blockDone(k)) return;
    setStop('');
    setWant(k);
  }
  /* 상태 바꾸기(저장) — 고치던 일정 칸도 같이 저장 */
  function apply(k, extra = {}) {
    if (k === st || busy) return Promise.resolve(false);
    if (blockDone(k)) return Promise.resolve(false);
    if (s === 'done' && !window.confirm(`완료된 요청을 다시 열까요?${r.confirmedAt ? '\n요청자의 확정도 풀려서, 끝나면 다시 확정받아야 해요.' : ''}`)) return Promise.resolve(false);
    const patch = { stage: k, ...values(changed) };
    if (k === 'progress') patch.designer = f.designer || (me.staff && me.staff !== '전체' ? me.name : '');
    if (k === 'progress') {
      const t = kstToday();
      patch.start = f.start && f.start <= t ? f.start : t;
      if (s === 'review') { patch.draft = f.draft; patch.live = f.live; } // 시작하면 그 날짜로 정함
    }
    const msg = k === 'progress' && (s === 'done' || st === 'check') ? '‘진행’으로 되돌렸어요. 요청자에게 알림이 가요.'
      : k === 'progress' && stopped && at >= 1 ? '다시 시작했어요. 요청자에게 알림이 가요.' : STAGE_MSG[k];
    return put({ ...patch, ...extra }, msg);
  }
  /* [보류 · 취소] — 누르면 까닭 칸이 열리고 그 안에서 보류 / 취소를 고름 (지금 보류면 취소부터) */
  const toggleStop = () => { if (busy) return; if (stop) { setStop(''); return; } setWant(''); setWhy(f.note || ''); setStop(st === 'hold' ? 'cancel' : 'hold'); };
  function sendStop(e) {
    e.preventDefault();
    if (stop === 'cancel' && !why.trim()) { toast('취소하는 까닭을 적어 주세요. 요청자에게 보여요.'); whyRef.current?.focus(); return; }
    const k = stop;
    setStop('');
    setF((c) => ({ ...c, note: why.trim() }));
    apply(k, { note: why.trim() });
  }
  const tbd = r.liveBy === 'staff' && !r.live; // 간단 요청 '작업자 지정'(12-10) — 완료 날짜를 담당자가 정함
  const saveForm = () => put(values(Object.keys(base)), tbd && f.live && f.live !== base.live ? '저장했어요. 요청자에게 완료 날짜 알림이 가요.' : '저장했어요. 요청자 화면에도 보여요.');
  async function saveAll() {
    if (!want) { saveForm(); return; }
    if (await apply(want)) setWant('');
  }
  const act = (k) => {
    if (k === 'start') apply('progress');
    else if (k === 'resume') put({ status: 'progress', ...values(changed) }, '다시 시작했어요. 요청자에게 알림이 가요.');
    else onAct(k);
  };
  const off = busy || !!outerBusy;
  const wantLabel = want ? STAGES.find((x) => x.k === want)?.label : '';
  const dirty = !!want || changed.length > 0;
  const saveBar = dirty && (
    <div className={'wf-save' + (want ? ' want' : '')} role="status">
      <span>
        {[want && `상태 → ‘${wantLabel}’${want === 'progress' && st === 'review' ? ' (작업 시작)' : ''}`, changed.length > 0 && `바꾼 칸 ${changed.length}개`].filter(Boolean).join(' · ')}
        <small>저장해야 바뀌어요</small>
      </span>
      <button type="button" className="btn ghost sm" disabled={off} onClick={() => { setWant(''); setF(base); }}>되돌리기</button>
      <button type="button" className="btn primary sm" disabled={off} onClick={saveAll}>{busy ? '저장 중…' : '변경사항 저장'}</button>
    </div>
  );

  return (
    <section className={'wc' + (tabs ? ' has-trk' : '')} aria-label="업무 처리">
      {tabs}
      {s !== 'withdrawn' && (
        <div className="stg" role="group" aria-label="상태 고르기 — [변경사항 저장]을 눌러야 바뀌어요">
          <div className="stg-steps">
            {STEPS.map((x, i) => {
              const now = st === x.k;
              const past = !now && i < at;
              const picked = want === x.k;
              return (
                <button key={x.k} type="button" className={(now ? 'now' : past ? 'past' : '') + (picked ? ' pick' : '') + (stopped && i === at ? ' was' : '')} style={stageVars(x.k)}
                  aria-pressed={want ? picked : now} title={x.k === 'progress' && st === 'review' ? '고른 뒤 [변경사항 저장]을 누르면 작업을 시작해요. 요청자에게 알림이 가요.' : x.desc} disabled={off} onClick={() => choose(x.k)}>
                  <Icon name={past && !picked ? 'check' : x.icon} size={17} /><span>{x.label}</span>
                </button>
              );
            })}
          </div>
          <div className="stg-stop">
            <button type="button" className={stopped ? 'now' : ''} style={stopped ? stageVars(st) : undefined} aria-expanded={!!stop} disabled={off} onClick={toggleStop}>
              <Icon name={st === 'cancel' ? 'close' : 'pause'} size={13} /><span>{st === 'hold' ? '보류 중' : st === 'cancel' ? '취소됨' : '보류 · 취소'}</span>
            </button>
          </div>
        </div>
      )}
      {want && saveBar}
      {stop && (
        <form className="stg-why" onSubmit={sendStop}>
          <div className="seg stg-pick" role="group" aria-label="보류 또는 취소">
            {[['hold', '보류'], ['cancel', '취소']].map(([k, label]) => (
              <button key={k} type="button" aria-pressed={stop === k} disabled={st === k} onClick={() => setStop(k)}>{st === k ? `${label} 중` : label}</button>
            ))}
          </div>
          <label htmlFor="a-why">{stop === 'cancel' ? '취소하는 까닭' : '보류하는 까닭 (선택)'}<small>요청자에게 보여요</small></label>
          <textarea id="a-why" ref={whyRef} rows={2} value={why} placeholder={stop === 'cancel' ? '예) 프로모션 일정이 없어져 요청자와 이야기하고 취소' : '예) 카피가 확정되면 다시 시작해요'} onChange={(e) => setWhy(e.target.value)} />
          <div className="stg-why-btns">
            <button type="button" className="btn ghost sm" onClick={() => setStop('')}>닫기</button>
            <button type="submit" className={'btn sm ' + (stop === 'cancel' ? 'danger' : 'primary')} disabled={off}>{stop === 'cancel' ? '취소하기' : '보류하기'}</button>
          </div>
        </form>
      )}

      {g && (step ? step({ busy: off, onAct: act }) : <NextStep g={g} busy={off} onAct={act} />)}

      {s !== 'withdrawn' && (
        <div className="wf">
          <div className={'wf-grid' + (extra ? '' : ' slim')}>
            <div className="wf-f"><label htmlFor="a-designer">담당자</label>
              <select id="a-designer" value={f.designer} onChange={(e) => set('designer', e.target.value)}>
                <option value="">배정 전</option>
                {people.map((n) => <option key={n} value={n}>{n}</option>)}
              </select></div>
            <div className="wf-f"><label htmlFor="a-start">작업 시작</label><input id="a-start" type="date" value={f.start} onChange={(e) => set('start', e.target.value)} /></div>
            <div className="wf-f"><label htmlFor="a-draft">{cfg.draft.short}{!rv.draft && f.draft && <small>희망</small>}</label><input id="a-draft" type="date" value={f.draft} onChange={(e) => set('draft', e.target.value)} /></div>
            <div className={'wf-f' + (tbd && !f.live ? ' ask' : '')}><label htmlFor="a-live">{cfg.live.short}{!rv.live && f.live && !tbd && <small>희망</small>}{tbd && !f.live && <small className="wf-ask">{`${LIVE_BY_STAFF} · 정해 주세요`}</small>}</label><input id="a-live" type="date" value={f.live} onChange={(e) => set('live', e.target.value)} /></div>
            {extra ? (
              <>
                <div className="wf-f wf-meet"><span className="lbl">미팅{r.meet && !f.meeting && <small>요청자가 원해요</small>}</span><MeetPicker value={f.meeting} onChange={(m) => set('meeting', m)} /></div>
                <div className="wf-f wf-note"><label htmlFor="a-note">메모<small>요청자에게 보여요</small></label>
                  <textarea id="a-note" rows={1} value={f.note} placeholder="예) 카피 확정본을 받으면 시작해요" onChange={(e) => set('note', e.target.value)} /></div>
              </>
            ) : <button type="button" className="btn ghost wf-more" onClick={() => setMore(true)}>+ 미팅 · 메모</button>}
          </div>
          {!want && saveBar}
        </div>
      )}
    </section>
  );
}
