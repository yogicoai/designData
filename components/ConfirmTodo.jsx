'use client';
/* 확인할 일 (2026-12-02) — 헤더 종 옆
   사용자: "요청을 완료 처리 안 한 건은 (피드백 이후) 완료 처리 안 한 게 있다는 걸 접속할 때마다 퀵메뉴 쪽에서 팝업으로 계속 노출 — 1차 · 2차 확인까지"
   내가 요청한 업무 중 담당 팀이 시안을 보냈는데(예전 요청은 완료 보고 · 수정 반영) 아직 [이대로 확정]을 안 누른 것 (needsConfirm).
   - 접속할 때마다(페이지를 새로 열 때) 한 번 자동으로 펼침 · 새 항목이 생기면(2차 완성본 등) 다시 펼침 · 닫으면 칩만 남음
   - 요청서 작성 · 요청 상세 · 사용 방법 창이 열려 있을 땐 기다렸다가 닫힌 뒤에 펼침
   - [이대로 확정]은 바로 누를 수 있음(12-09 부터 반영된 수정 요청도 한 번에 같이 확정됨 · 12-10 예전 [확인 완료]) · 고칠 곳이 있으면 열어서 [수정 요청하기] */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './ui';
import { api } from '@/lib/client/api';
import { needsConfirm } from '@/lib/shared/revs';
import { fmtKst } from '@/lib/shared/dates';
import { teamsLabel } from '@/lib/shared/constants';
import { isSplit, trackViews } from '@/lib/shared/track';
import { statusOf } from '@/lib/shared/model';

const keyOf = (id, n, t = '') => `${id}:${t}:${n.k}:${n.round ?? n.n ?? ''}`;
/* 협업 요청(팀마다 따로 · 12-10)은 팀마다 한 줄 — 디자인 시안 · 개발 결과를 따로 확정 */
const todoOf = (x) => (isSplit(x.r)
  ? trackViews(x.r, x.rv).map((v) => ({ x, v: v.r, t: v.r.track || '', team: v.team, n: needsConfirm(v.r, statusOf(v.r, v.rv), v.rv) }))
  : [{ x, v: x.r, t: '', team: '', n: needsConfirm(x.r, x.s, x.rv) }]);

export default function ConfirmTodo({ rows, loaded, hold, onOpen, toast, onChanged }) {
  const items = useMemo(() => rows
    .filter((x) => x.r.mine)
    .flatMap(todoOf)
    .filter((y) => y.n)
    .sort((a, b) => (b.x.r.updatedAt || '').localeCompare(a.x.r.updatedAt || '')), [rows]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const seen = useRef(null);
  const later = useRef(false);
  const box = useRef(null);

  // 접속할 때 한 번 · 새 항목이 생기면 다시 펼침 (다른 창이 열려 있으면 닫힌 뒤에)
  useEffect(() => {
    if (!loaded) return;
    if (!seen.current) seen.current = new Set();
    const keys = items.map((y) => keyOf(y.x.r.id, y.n, y.t));
    const fresh = keys.filter((k) => !seen.current.has(k));
    keys.forEach((k) => seen.current.add(k));
    if (!fresh.length) return;
    if (hold) later.current = true;
    else setOpen(true);
  }, [items, loaded, hold]);
  useEffect(() => {
    if (hold || !later.current) return;
    later.current = false;
    if (items.length) setOpen(true);
  }, [hold, items.length]);
  // 펼치자마자 다른 창이 덮으면(처음 들어올 때 사용 방법 창) 접어 두고 그 창이 닫힌 뒤에 다시 — 안 그러면 Esc 한 번에 둘 다 닫힘
  useEffect(() => {
    if (!hold || !open) return;
    later.current = true;
    setOpen(false);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [hold]);
  useEffect(() => { if (!items.length) setOpen(false); }, [items.length]);
  useEffect(() => {
    if (!open) return;
    const off = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', off);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);

  if (!items.length) return null;

  async function confirm(id, t = '', team = '') {
    setBusy(id + ':' + t);
    try {
      await api(`/api/requests/${id}`, { method: 'PATCH', body: { action: 'confirm', ...(t ? { track: t } : {}) } });
      toast(team ? `${team} 쪽을 확정했어요. 담당 팀에 알림이 갔어요.` : '확정했어요. 이 업무는 완료됐고, 담당 팀에 알림이 갔어요.');
      onChanged();
    } catch (e) {
      toast(e?.message || '확정하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="todo" ref={box}>
      <button type="button" className="todo-btn" aria-expanded={open} aria-label={`확인할 일 ${items.length}건`} onClick={() => setOpen((v) => !v)}>
        <Icon name="check" size={16} />
        <span className="todo-k">확인할 일</span>
        <span className="todo-n mono">{items.length}</span>
      </button>
      {open && (
        <div className="todo-pop" role="dialog" aria-label="확인할 일">
          <div className="todo-head">
            <b>확인할 일 <span className="mono">{items.length}</span>건</b>
            <button type="button" className="btn ghost icon-btn" aria-label="닫기" onClick={() => setOpen(false)}><Icon name="close" size={16} /></button>
          </div>
          <p className="todo-sub">{'담당 팀이 보낸 시안 · 결과예요.\n괜찮으면 [이대로 확정]을 눌러 주세요. 그러면 업무가 끝나요.\n고칠 곳이 있으면 열어서 [수정 요청하기]를 눌러 주세요.'}</p>
          <ul className="todo-list">
            {items.map(({ x, n, v, t, team }) => {
              const when = v.sent ? v.sent.at : [v.results?.at, v.reported?.at].filter(Boolean).sort().pop();
              return (
                <li key={x.r.id + ':' + t}>
                  <button type="button" className="todo-open" onClick={() => { setOpen(false); onOpen(x.r.id); }}>
                    <b>{x.r.title}</b>
                    <span>{team ? `${team} ${n.label} · 협업 요청` : `${n.label} · ${teamsLabel(x.r) || '담당 팀'}`}</span>
                    {when && <small className="mono">{fmtKst(when)} 받음</small>}
                  </button>
                  <button type="button" className="btn primary sm" disabled={!!busy} onClick={() => confirm(x.r.id, t, team)}>{busy === x.r.id + ':' + t ? '저장 중…' : '이대로 확정'}</button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
