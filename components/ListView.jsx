'use client';
/* 요청 목록 — 모두가 보는 화면 (2026-12-04 피드백으로 정리)
   위: [내 요청 | 전체 보기] — 처음엔 늘 내 요청(DeskApp whose · 12-29) · 아래 한 줄: 검색 · 상태 · 시간순 (이 셋만)
   부서는 따로 고르지 않고 검색에 부서 이름을 치면 나옴 */
import { useState } from 'react';
import { Icon } from './ui';
import RequestRow, { RowHead } from './RequestRow';
import { STAGES, stageGroup } from '@/lib/shared/constants';
import { isDropped, isOpenStatus, isMine, mineNote } from '@/lib/shared/model';

const SORTS = [
  { k: 'new', label: '최근 요청부터' },
  { k: 'old', label: '오래된 요청부터' },
  { k: 'live', label: '라이브 빠른 순' },
];
const made = (x) => x.r.createdAt || x.r.requestDate || '';
const ended = (x) => (x.s === 'done' || isDropped(x.s) ? 1 : 0);

export default function ListView({ rows, me, who, onWho, loaded, onOpen, onCompose }) {
  const [q, setQ] = useState('');
  const [stage, setStage] = useState('');
  const [sort, setSort] = useState('new');

  const mine = rows.filter((x) => isMine(x, me));
  const scope = who === 'mine' ? mine : rows;
  const counts = {};
  for (const x of scope) { const g = stageGroup(x.st); counts[g] = (counts[g] || 0) + 1; }

  const ql = q.trim().toLowerCase();
  const fits = (x) => {
    const r = x.r;
    if (stage && stageGroup(x.st) !== stage) return false;
    return !ql || [r.title, r.name, r.no, r.dept, r.type, (x.teams || [r.team]).join(' '), x.who].join(' ').toLowerCase().includes(ql);
  };
  const list = scope
    .filter(fits)
    .sort(sort === 'live'
      ? (a, b) => ended(a) - ended(b) || (a.live || '9').localeCompare(b.live || '9')
      : sort === 'old'
        ? (a, b) => made(a).localeCompare(made(b))
        : (a, b) => made(b).localeCompare(made(a)));
  const nOpen = list.filter((x) => isOpenStatus(x.s)).length;
  const nAll = who === 'mine' && !list.length ? rows.filter(fits).length : 0; // 내 요청엔 없고 전체엔 있는 것 — 다른 사람 요청을 검색했을 때 없는 줄 알지 않게

  return (
    <section id="view-list">
      <div className="lv-top">
        <div className="seg" role="group" aria-label="누구의 요청">
          <button type="button" aria-pressed={who === 'mine'} onClick={() => onWho('mine')}>{`내 요청${mine.length ? ' ' + mine.length : ''}`}</button>
          <button type="button" aria-pressed={who === 'all'} onClick={() => onWho('all')}>전체 보기</button>
        </div>
        <span className="lv-n mono">{`${list.length}건${nOpen && nOpen !== list.length ? ` · 진행 중인 요청 ${nOpen}건` : ''}`}</span>
        {who === 'mine' && mineNote(me) && <span className="who-note hint-long">{mineNote(me)}</span>}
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
            <Icon name={scope.length ? 'search' : 'inbox'} size={28} cls="hero" />
            {scope.length ? (
              <><b>조건에 맞는 요청이 없어요</b>{nAll ? '내 요청에는 없고, 전체에는 있어요.' : '상태를 바꾸거나 검색어를 지워 보세요.'}</>
            ) : (
              <b>{!loaded ? '요청을 불러오는 중이에요' : who === 'mine' ? (me.staff ? '아직 내 요청이 없어요' : '아직 내가 올린 요청이 없어요') : '아직 올라온 요청이 없어요'}</b>
            )}
            {loaded && (!scope.length || nAll > 0) && (
              <div className="empty-act">
                {!scope.length && <button type="button" className="btn primary" onClick={() => onCompose?.()}><Icon name="plus" size={18} />업무 요청하기</button>}
                {nAll > 0 && <button type="button" className="btn" onClick={() => onWho('all')}>{`전체에서 보기 · ${nAll}건`}</button>}
              </div>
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
