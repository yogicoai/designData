'use client';
/* 기획안 칸 가운데 글 상자가 아닌 것 (VMD 'POP 내용', 12-24) — 값은 다른 칸처럼 글 하나로 주고받음(forms.js periodOf · ui: 'list') */
import { useRef } from 'react';
import { ALWAYS, periodOf, periodText } from '@/lib/shared/forms';

/* 행사 기간 = 시작 ~ 끝 날짜, 기간이 없으면 상시 */
export function PeriodCell({ id, value, onChange, invalid }) {
  const p = periodOf(value);
  const last = useRef({ from: '', to: '' }); // '상시'를 껐을 때 되살릴 날짜
  const put = (n) => onChange(periodText({ ...p, ...n }));
  const cell = (k, label, more) => <input type="date" aria-label={label} aria-invalid={invalid || undefined} disabled={p.always} value={p[k]} onChange={(e) => put({ [k]: e.target.value })} {...more} />;
  return (
    <div className="cp-period">
      {cell('from', '행사가 시작하는 날', { id })}<span aria-hidden="true">~</span>{cell('to', '행사가 끝나는 날', { min: p.from || undefined })}
      <label className="check"><input type="checkbox" checked={p.always} onChange={(e) => { if (e.target.checked) last.current = p; put(e.target.checked ? { always: true } : { ...last.current, always: false }); }} />{ALWAYS}</label>
    </div>
  );
}

/* 한 칸에 하나씩 — 처음엔 3칸, [+ 추가]로 더함 */
export function ListCell({ id, label, value, ph = [], onChange }) {
  const lines = String(value || '').split('\n');
  const rows = [...lines, ...Array(Math.max(0, 3 - lines.length)).fill('')];
  const fresh = useRef(-1); // [+ 추가]로 방금 생긴 칸 — 그려지는 순간 커서를 넣음
  const add = () => { fresh.current = rows.length; onChange([...rows, ''].join('\n')); };
  return (
    <div className="cp-list-in">
      {rows.map((v, i) => (
        <label key={i}><span>{`${label} ${i + 1}`}</span>
          <input type="text" id={i ? `${id}-${i}` : id} autoFocus={fresh.current === i} placeholder={ph[i] || ''} value={v} onChange={(e) => onChange(rows.map((x, j) => (j === i ? e.target.value : x)).join('\n'))} /></label>
      ))}
      <button type="button" className="pk-add" onClick={add}>{`+ ${label} 추가`}</button>
    </div>
  );
}
