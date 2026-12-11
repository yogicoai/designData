'use client';
/* 참고 프로젝트 (12-11 VMD) — 진행했던 요청을 참고 자료로 '링크만' 단다(파일은 복사하지 않음).
   요청서: [진행했던 프로젝트 불러오기] → 제목 · 번호 · 요청자로 찾기, 기본은 완료된 요청부터 → 골라 담기(5개까지)
   상세: '참고 프로젝트' 줄 — 누르면 그 요청이 열림. 지운 요청은 '삭제된 요청'으로 */
import { useMemo, useState } from 'react';
import { Icon } from './ui';
import { refTag, isDropped } from '@/lib/shared/model';
import { MAX_REF_REQS } from '@/lib/shared/forms';
import { fmt } from '@/lib/shared/dates';
import { teamsOf } from '@/lib/shared/constants';

const SHOW = 30;
const sub = (x) => [teamsOf(x.r).join(' + '), x.r.requestDate && `${fmt(x.r.requestDate)} 요청`, x.r.name].filter(Boolean).join(' · ');
const recent = (x) => String(x.r.updatedAt || x.r.createdAt || x.r.requestDate || '');

export function RefPicker({ value = [], onChange, rows = [], selfId = '', rowMap }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const map = useMemo(() => rowMap || new Map(rows.map((x) => [x.r.id, x])), [rowMap, rows]);
  const full = value.length >= MAX_REF_REQS;
  const list = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hay = (x) => [x.r.title, x.r.no, x.r.name, x.r.dept, ...teamsOf(x.r)].join(' ').toLowerCase();
    return rows
      .filter((x) => x.r.id !== selfId && !value.includes(x.r.id) && !isDropped(x.s))
      .filter((x) => words.every((w) => hay(x).includes(w)))
      // 완료된 요청 먼저, 그 안에서는 최근 것부터
      .sort((a, b) => (b.st === 'done') - (a.st === 'done') || recent(b).localeCompare(recent(a)));
  }, [rows, q, selfId, value]);
  const add = (id) => { if (full) return; onChange([...value, id]); setQ(''); setOpen(false); }; // 고르면 닫힘 — 더 고르려면 다시 누름
  const drop = (id) => onChange(value.filter((x) => x !== id));

  return (
    <div className="rfp">
      {value.length > 0 && (
        <ul className="rfp-sel" aria-label="고른 참고 프로젝트">
          {value.map((id) => {
            const x = map.get(id);
            return (
              <li key={id}>
                <Icon name="folder" size={16} />
                <span className="rfp-t">{x ? x.r.title : '삭제된 요청'}</span>
                {x && <small>{refTag(x)}</small>}
                <button type="button" className="x" aria-label="참고 프로젝트 빼기" onClick={() => drop(id)}>✕</button>
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" className="btn att-btn rfp-open" id="rfp-open" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? '닫기' : <><Icon name="search" size={16} />{value.length ? '진행했던 프로젝트 더 불러오기' : '진행했던 프로젝트 불러오기'}</>}
      </button>
      {open && (
        <div className="rfp-pan">
          <input type="search" className="rfp-q" id="rfp-q" placeholder="제목 · 요청 번호 · 요청자로 찾기" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          {full && <p className="rfp-note">{`참고 프로젝트는 ${MAX_REF_REQS}개까지예요.`}</p>}
          {!list.length ? <p className="rfp-none">{q.trim() ? '찾는 요청이 없어요.' : '불러올 요청이 없어요.'}</p> : (
            <ul className="rfp-list">
              {list.slice(0, SHOW).map((x) => (
                <li key={x.r.id}>
                  <button type="button" disabled={full} onClick={() => add(x.r.id)}>
                    <span className="rfp-t">{x.r.title}</span>
                    <small>{sub(x)}</small>
                    <em className={x.st === 'done' ? 'done' : ''}>{refTag(x)}</em>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {list.length > SHOW && <p className="rfp-note">{`${list.length - SHOW}건 더 있어요. 찾는 말을 더 적어 주세요.`}</p>}
          <p className="rfp-note">파일은 복사하지 않고 그 요청으로 가는 링크만 달아요.</p>
        </div>
      )}
    </div>
  );
}

/* 상세 [요청서] — 참고 프로젝트 줄. onOpen 이 있으면 눌러서 그 요청을 엶 */
export function RefList({ ids = [], rowMap, onOpen }) {
  if (!ids.length) return null;
  return (
    <ul className="rfp-sel view">
      {ids.map((id) => {
        const x = rowMap?.get(id);
        if (!x) return <li key={id} className="gone"><Icon name="folder" size={16} /><span className="rfp-t">삭제된 요청</span></li>;
        const body = <><Icon name="folder" size={16} /><span className="rfp-t">{x.r.title}</span><small>{refTag(x)}</small></>;
        return <li key={id}>{onOpen ? <button type="button" className="rfp-go" onClick={() => onOpen(id)}>{body}</button> : body}</li>;
      })}
    </ul>
  );
}
