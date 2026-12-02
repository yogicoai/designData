'use client';
/* 내 업무 (2026-12-02, 사용자: "요청자는 내가 요청한 업무의 일정만 따로, 디자인팀은 나에게 요청한 업무를 몰아서")
   - 요청자: 내가 요청한 업무 / 담당 팀: 나에게 요청한 업무 ↔ 내가 요청한 업무
   - 목록 또는 일정(달력)으로 */
import { useState } from 'react';
import ListView from './ListView';
import ScheduleView from './ScheduleView';
import { isDropped, isOpenStatus } from '@/lib/shared/model';

/* 나에게 요청한 업무: 담당자가 나(처리에서 정한 사람 > 요청 때 팀 담당), 담당자가 비어 있으면 내 팀 요청,
   협업 요청이면 함께하는 팀도. 마스터는 전부 */
export const toMe = (x, me) => (me.staff === '전체' ? true : (x.who ? x.who === me.name : x.team === me.staff) || (x.teams || []).slice(1).includes(me.staff));

export default function MyWorkView({ rows, me, loaded, onOpen, go }) {
  const [who, setWho] = useState(me.isAdmin ? 'to' : 'by');
  const [mode, setMode] = useState('list');
  const [pipe, setPipe] = useState('');
  const mineTo = rows.filter((x) => toMe(x, me));
  const mineBy = rows.filter((x) => x.r.mine);
  const list = who === 'to' ? mineTo : mineBy;
  const live = list.filter((x) => !isDropped(x.s));
  const cnt = (k) => live.filter((x) => x.s === k).length;

  return (
    <section className="mywork">
      <div className="mw-top">
        <div className="seg" role="group" aria-label="누구의 업무">
          {me.isAdmin && <button type="button" aria-pressed={who === 'to'} onClick={() => setWho('to')}>{`나에게 요청한 업무 ${mineTo.filter((x) => isOpenStatus(x.s)).length}`}</button>}
          <button type="button" aria-pressed={who === 'by'} onClick={() => setWho('by')}>{`내가 요청한 업무 ${mineBy.filter((x) => isOpenStatus(x.s)).length}`}</button>
        </div>
        <div className="mw-sum">
          <span>{`검토중 ${cnt('review')}`}</span><span>{`진행중 ${cnt('progress')}`}</span><span>{`보류 ${cnt('hold')}`}</span><span>{`완료 ${cnt('done')}`}</span>
        </div>
        <div className="seg" role="group" aria-label="보기">
          <button type="button" aria-pressed={mode === 'list'} onClick={() => setMode('list')}>목록</button>
          <button type="button" aria-pressed={mode === 'cal'} onClick={() => setMode('cal')}>일정</button>
        </div>
      </div>
      {mode === 'list'
        ? <ListView key={who} rows={list} loaded={loaded} pipeFilter={pipe} setPipeFilter={setPipe} onOpen={onOpen} go={go} />
        : <ScheduleView key={who + 'c'} rows={list} onOpen={onOpen} />}
    </section>
  );
}
