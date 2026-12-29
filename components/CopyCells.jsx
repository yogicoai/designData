'use client';
/* 기획안 칸 가운데 글 상자가 아닌 것 (VMD 'POP 내용', 12-24) — 값은 다른 칸처럼 글 하나로 주고받음(forms.js periodOf · ui: 'list') */
import { useRef } from 'react';
import { ALWAYS, periodOf, periodText } from '@/lib/shared/forms';

/* 기간 = 시작 ~ 끝 날짜, 기간이 없으면 상시(VMD) · 상시나 미정(디자인, 12-29 marks). 예전에 글로 적은 기간은 아래에 그대로 보여 줌 */
export function PeriodCell({ id, value, onChange, invalid, marks = [ALWAYS] }) {
  const p = periodOf(value);
  const mark = marks.find((m) => m === String(value || '').trim()) || '';
  const last = useRef(''); // 상시 · 미정을 껐을 때 되살릴 값(고른 날짜나 예전에 글로 적은 기간)
  const put = (n) => onChange(periodText({ ...p, ...n }));
  const cell = (k, label, more) => <input type="date" aria-label={label} aria-invalid={invalid || undefined} disabled={!!mark} value={p[k]} onChange={(e) => put({ [k]: e.target.value })} {...more} />;
  return (
    <div className="cp-period">
      {cell('from', '행사가 시작하는 날', { id })}<span aria-hidden="true">~</span>{cell('to', '행사가 끝나는 날', { min: p.from || undefined })}
      {marks.map((m) => <label className="check" key={m}><input type="checkbox" checked={mark === m} onChange={(e) => { if (!mark) last.current = value || ''; onChange(e.target.checked ? m : last.current); }} />{m}</label>)}
      {p.other && !mark && <span className="hint cp-was">{`적어 둔 기간: ${p.other}\n달력에서 고르면 바뀌어요.`}</span>}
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
