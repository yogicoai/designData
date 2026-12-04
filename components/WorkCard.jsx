'use client';
/* 상세 팝업 위쪽 '업무 처리' 칸 — 담당 팀만 (2026-12-04 피드백: "위에서 일정 · 상태를 바꾸고, 그 아래에 요청서 내용이 자세히")
   ① 상태: 요청 → 예정 → 진행 → 검토 → 완료 다섯 칸 + 보류 · 취소. 누르면 바로 저장되고 요청자에게 알림
   ② 지금 할 일 한 줄 + 버튼 · 진행률(작업 중일 때)
   ③ 담당 · 일정: 늘 보이고, 바꾸면 [저장]이 나타남. 저장 전에 상태를 누르면 바꾼 칸도 같이 저장
      미팅 · 메모는 값이 있거나 [+ 미팅 · 메모]를 눌렀을 때만 (요청서가 더 잘 보이게) */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui';
import MeetPicker from './MeetPicker';
import { api } from '@/lib/client/api';
import { STAGES, ASSIGNEES } from '@/lib/shared/constants';
import { kstToday } from '@/lib/shared/dates';
import { progressOf, requesterCompletes } from '@/lib/shared/revs';
import { formOf } from '@/lib/shared/forms';
import { TONE } from '@/lib/shared/guide';

/* 처리 정보 저장 본문 — 저장돼 있는 값 그대로 + 바꾸는 값만 patch 로 */
const reviewBody = (r, rv, s, patch = {}) => ({
  status: s === 'withdrawn' ? 'review' : s,
  designer: rv.designer || r.assignee || '', start: rv.start || '', draft: rv.draft || '', live: rv.live || '',
  meeting: rv.meeting || '', note: rv.note || '', now: rv.now || '', pct: rv.pct ?? '',
  ...patch,
});

const STAGE_MSG = {
  review: '‘요청’으로 되돌렸어요.',
  plan: '확인했어요. ‘예정’이 됐고 요청자에게 알림이 가요.',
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

/* 진행률 — 칸을 누르면 바로 저장되어 요청자 화면 · 피드 카드에 보임. '지금 하는 일'은 선택(적어 저장하면 요청자에게 알림) */
const PCTS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
function WorkProgress({ r, rv, s, toast, onSaved }) {
  const [pct, setPct] = useState(rv.pct ?? '');
  const [now, setNow] = useState(rv.now || '');
  const [busy, setBusy] = useState('');
  // 서버 값이 바뀌면 맞추되, 쓰는 중인 '지금 하는 일'은 덮지 않음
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
  const pick = (n) => { const v = pct === n ? '' : n; setPct(v); save({ pct: v }, v === '' ? '진행률을 지웠어요.' : `진행률 ${v}%. 요청자 화면에도 보여요.`, 'pct'); };
  return (
    <div className="wp">
      <div className="wp-l">
        <span className="wp-k">진행률</span>
        <div className="wp-bar" role="group" aria-label="진행률 (누르면 바로 저장)">
          {PCTS.map((n) => (
            <button key={n} type="button" className={pct !== '' && n <= pct ? 'on' : ''} aria-pressed={pct === n} disabled={!!busy} onClick={() => pick(n)}>{n}</button>
          ))}
        </div>
        {pct !== '' && <b className="wp-pct">{`${pct}%`}</b>}
      </div>
      <form className="wp-r" onSubmit={(e) => { e.preventDefault(); save({ now: now.trim() }, now.trim() ? '저장했어요. 요청자에게 알림이 가요.' : '지금 하는 일을 지웠어요.', 'now'); }}>
        <input id={`wp-now-${r.id}`} type="text" value={now} maxLength={120} aria-label="지금 하는 일" placeholder="지금 하는 일 (선택)" title="예) 상세 3번 섹션 작업 중. 저장하면 요청자에게 알림이 가요." onChange={(e) => setNow(e.target.value)} />
        <button type="submit" className="btn sm" disabled={!!busy || now.trim() === (rv.now || '')}>{busy === 'now' ? '…' : '저장'}</button>
      </form>
    </div>
  );
}

/* 일정 칸의 값 — 확정한 값이 없으면 요청자가 적은 희망 날짜 */
const formBase = (r, rv) => ({
  designer: rv.designer || r.assignee || '', start: rv.start || '', draft: rv.draft || r.draft || '', live: rv.live || r.live || '',
  meeting: rv.meeting || '', note: rv.note || '',
});

export default function WorkCard({ r, rv, s, st, me, g, toast, refresh, onAct, busy: outerBusy }) {
  const cfg = formOf(r.team);
  const base = formBase(r, rv);
  const [f, setF] = useState(base);
  const [busy, setBusy] = useState(false);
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
  /* 상태 바꾸기 — 고치던 일정 칸도 같이 저장 */
  function pick(k, extra = {}) {
    if (k === st || busy) return;
    if (k === 'done' && requesterCompletes(r) && !r.confirmedAt) {
      toast('이 요청은 요청자가 [확인 완료]를 눌러야 끝나요. [고친 곳 알리기]로 확인을 부탁해 주세요.');
      return;
    }
    if (s === 'done' && !window.confirm(`완료된 요청을 다시 열까요?${r.confirmedAt ? '\n요청자의 [확인 완료]도 풀려서, 끝나면 다시 확인받아야 해요.' : ''}`)) return;
    const patch = { stage: k, ...values(changed) };
    if (k === 'plan' || k === 'progress') patch.designer = f.designer || (me.staff && me.staff !== '전체' ? me.name : '');
    if (k === 'progress') {
      const t = kstToday();
      patch.start = f.start && f.start <= t ? f.start : t;
      if (s === 'review') { patch.draft = f.draft; patch.live = f.live; } // 시작하면 그 날짜로 정함
    }
    const msg = k === 'progress' && (s === 'done' || st === 'check') ? '‘진행’으로 되돌렸어요. 요청자에게 알림이 가요.'
      : k === 'progress' && stopped && at >= 2 ? '다시 시작했어요. 요청자에게 알림이 가요.'
        : k === 'plan' && st !== 'review' ? '‘예정’으로 바꿨어요. 요청자에게 알림이 가요.' : STAGE_MSG[k];
    put({ ...patch, ...extra }, msg);
  }
  const openStop = (k) => { if (st === k || busy) return; setWhy(f.note || ''); setStop(stop === k ? '' : k); };
  function sendStop(e) {
    e.preventDefault();
    if (stop === 'cancel' && !why.trim()) { toast('취소하는 까닭을 적어 주세요. 요청자에게 보여요.'); whyRef.current?.focus(); return; }
    const k = stop;
    setStop('');
    setF((c) => ({ ...c, note: why.trim() }));
    pick(k, { note: why.trim() });
  }
  const saveForm = () => put(values(Object.keys(base)), st === 'review' ? '저장했어요. 확인한 요청으로 보고 ‘예정’이 됐어요.' : '저장했어요. 요청자 화면에도 보여요.');
  const act = (k) => {
    if (k === 'ack') pick('plan');
    else if (k === 'start') pick('progress');
    else if (k === 'resume') put({ status: 'progress', ...values(changed) }, '다시 시작했어요. 요청자에게 알림이 가요.');
    else onAct(k);
  };
  const off = busy || !!outerBusy;

  return (
    <section className="wc" aria-label="업무 처리">
      {s !== 'withdrawn' && (
        <div className="stg" role="group" aria-label="상태 바꾸기 (누르면 바로 저장)">
          <div className="stg-steps">
            {STAGES.slice(0, 5).map((x, i) => {
              const now = st === x.k;
              const past = !now && i < at;
              return (
                <button key={x.k} type="button" className={(now ? 'now' : past ? 'past' : '') + (stopped && i === at ? ' was' : '')} style={{ '--c': `var(--s-${x.k})` }}
                  aria-pressed={now} title={x.desc} disabled={off} onClick={() => pick(x.k)}>
                  <Icon name={past ? 'check' : x.icon} size={17} /><span>{x.label}</span>
                </button>
              );
            })}
          </div>
          <div className="stg-stop">
            {[['hold', '보류', 'pause'], ['cancel', '취소', 'close']].map(([k, label, ic]) => (
              <button key={k} type="button" className={st === k ? 'now' : ''} style={{ '--c': `var(--s-${k})` }} aria-pressed={st === k} aria-expanded={stop === k} disabled={off} onClick={() => openStop(k)}>
                <Icon name={ic} size={15} /><span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {stop && (
        <form className="stg-why" onSubmit={sendStop}>
          <label htmlFor="a-why">{stop === 'cancel' ? '취소하는 까닭' : '보류하는 까닭 (선택)'}<small>요청자에게 보여요</small></label>
          <textarea id="a-why" ref={whyRef} rows={2} value={why} placeholder={stop === 'cancel' ? '예) 프로모션 일정이 없어져 요청자와 이야기하고 취소' : '예) 카피가 확정되면 다시 시작해요'} onChange={(e) => setWhy(e.target.value)} />
          <div className="stg-why-btns">
            <button type="button" className="btn ghost sm" onClick={() => setStop('')}>닫기</button>
            <button type="submit" className={'btn sm ' + (stop === 'cancel' ? 'danger' : 'primary')} disabled={off}>{stop === 'cancel' ? '취소하기' : '보류하기'}</button>
          </div>
        </form>
      )}

      <NextStep g={g} busy={off} onAct={act}>
        {g.note && <WorkProgress r={r} rv={rv} s={s} toast={toast} onSaved={refresh} />}
      </NextStep>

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
            <div className="wf-f"><label htmlFor="a-live">{cfg.live.short}{!rv.live && f.live && <small>희망</small>}</label><input id="a-live" type="date" value={f.live} onChange={(e) => set('live', e.target.value)} /></div>
            {extra ? (
              <>
                <div className="wf-f wf-meet"><span className="lbl">미팅{r.meet && !f.meeting && <small>요청자가 원해요</small>}</span><MeetPicker value={f.meeting} onChange={(m) => set('meeting', m)} /></div>
                <div className="wf-f wf-note"><label htmlFor="a-note">메모<small>요청자에게 보여요</small></label>
                  <textarea id="a-note" rows={1} value={f.note} placeholder="예) 카피 확정본을 받으면 시작해요" onChange={(e) => set('note', e.target.value)} /></div>
              </>
            ) : <button type="button" className="btn ghost wf-more" onClick={() => setMore(true)}>+ 미팅 · 메모</button>}
          </div>
          {changed.length > 0 && (
            <div className="wf-save">
              <span>{`바꾼 칸 ${changed.length}개`}</span>
              <button type="button" className="btn ghost sm" disabled={off} onClick={() => setF(base)}>되돌리기</button>
              <button type="button" className="btn primary sm" disabled={off} onClick={saveForm}>{busy ? '저장 중…' : '저장'}</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
