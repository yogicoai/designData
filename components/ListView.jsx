'use client';
/* 요청 목록 — 모두가 보는 화면 (2026-12-04 피드백으로 정리)
   위: [전체 보기 | 내 요청] · 아래 한 줄: 검색 · 상태 · 시간순 (이 셋만)
   부서는 따로 고르지 않고 검색에 부서 이름을 치면 나옴 */
import { useState } from 'react';
import { Icon } from './ui';
import RequestRow, { RowHead } from './RequestRow';
import { STAGES, stageGroup } from '@/lib/shared/constants';
import { isDropped, isOpenStatus } from '@/lib/shared/model';

const SORTS = [
  { k: 'new', label: '최근 요청부터' },
  { k: 'old', label: '오래된 요청부터' },
  { k: 'live', label: '라이브 빠른 순' },
];
const made = (x) => x.r.createdAt || x.r.requestDate || '';
const ended = (x) => (x.s === 'done' || isDropped(x.s) ? 1 : 0);

export default function ListView({ rows, loaded, onOpen, onCompose }) {
  const [q, setQ] = useState('');
  const [whose, setWhose] = useState('all'); // all | mine
  const [stage, setStage] = useState('');
  const [sort, setSort] = useState('new');

  const scope = whose === 'mine' ? rows.filter((x) => x.r.mine) : rows;
  const nMine = rows.filter((x) => x.r.mine).length;
  const counts = {};
  for (const x of scope) { const g = stageGroup(x.st); counts[g] = (counts[g] || 0) + 1; }

  const ql = q.trim().toLowerCase();
  const list = scope
    .filter((x) => {
      const r = x.r;
      if (stage && stageGroup(x.st) !== stage) return false;
      return !ql || [r.title, r.name, r.no, r.dept, r.type, (x.teams || [r.team]).join(' '), x.who].join(' ').toLowerCase().includes(ql);
    })
    .sort(sort === 'live'
      ? (a, b) => ended(a) - ended(b) || (a.live || '9').localeCompare(b.live || '9')
      : sort === 'old'
        ? (a, b) => made(a).localeCompare(made(b))
        : (a, b) => made(b).localeCompare(made(a)));
  const nOpen = list.filter((x) => isOpenStatus(x.s)).length;

  return (
    <section id="view-list">
      <div className="lv-top">
        <div className="seg" role="group" aria-label="누구의 요청">
          <button type="button" aria-pressed={whose === 'all'} onClick={() => setWhose('all')}>전체 보기</button>
          <button type="button" aria-pressed={whose === 'mine'} onClick={() => setWhose('mine')}>{`내 요청${nMine ? ' ' + nMine : ''}`}</button>
        </div>
        <span className="lv-n mono">{`${list.length}건${nOpen && nOpen !== list.length ? ` · 진행 중인 요청 ${nOpen}건` : ''}`}</span>
      </div>
      <div className="toolbar">
        <input type="text" placeholder="제목 · 요청자 · 부서 · 요청번호 검색" aria-label="검색" value={q} onChange={(e) => setQ(e.target.value)} />
        <select id="l-status" aria-label="상태" value={stage} onChange={(e) => setStage(e.target.value)}>
          <option value="">{`모든 상태 · ${scope.length}`}</option>
          {STAGES.map((s) => <option key={s.k} value={s.k}>{`${s.label}${s.k === 'hold' ? ' (취소 · 철회 포함)' : ''} · ${counts[s.k] || 0}`}</option>)}
        </select>
        <select aria-label="시간순" value={sort} onChange={(e) => setSort(e.target.value)}>
          {SORTS.map((s) => <option key={s.k} value={s.k}>{s.label}</option>)}
        </select>
      </div>
      <div className="rows">
        {!list.length ? (
          <div className="empty">
            <Icon name={rows.length ? 'search' : 'inbox'} size={28} cls="hero" />
            {scope.length ? (
              <><b>조건에 맞는 요청이 없어요</b>상태를 바꾸거나 검색어를 지워 보세요.</>
            ) : (
              <>
                <b>{!loaded ? '요청을 불러오는 중이에요' : whose === 'mine' ? '아직 내가 올린 요청이 없어요' : '아직 올라온 요청이 없어요'}</b>
                {loaded && <div className="empty-act"><button type="button" className="btn primary" onClick={() => onCompose?.()}><Icon name="plus" size={18} />업무 요청하기</button></div>}
              </>
            )}
          </div>
        ) : (
          <>
            <RowHead list={list} />
            {list.map((x) => <RequestRow key={x.r.id} x={x} onOpen={onOpen} />)}
          </>
        )}
      </div>
    </section>
  );
}
