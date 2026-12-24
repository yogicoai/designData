'use client';
/* 요청 한 줄 — '요청 목록' · '내 업무' 가 같이 씀 (2026-12-04)
   - 요청자 이름을 먼저 · 크게, 부서는 작게
   - 촉박 · 간단 같은 표시는 아이콘 + 글자 (빨강은 촉박 · 기한 지남에만) */
import { Chip, Tag } from './ui';
import { teamColor } from '@/lib/shared/constants';
import { leadOf, typeText } from '@/lib/shared/forms';
import { fmt, bizDays } from '@/lib/shared/dates';
import { isDropped, statusLabel, sentRound, roundTitle, liveWord, LIVE_BY_STAFF } from '@/lib/shared/model';
import { isSplit, tracksOf, trackR } from '@/lib/shared/track';
import { josa } from '@/lib/shared/josa';

/* 남은 날 — 끝났거나(완료) 멈춘(보류 · 취소 · 철회) 요청은 촉박 · 지남으로 보지 않음 */
export function timeLeft(x) {
  const n = bizDays(x.live);
  const running = x.s === 'review' || x.s === 'progress';
  return { n, running, late: running && n != null && n < 0, tight: running && n != null && n >= 0 && n < leadOf(x.r) }; // 기본 작업 기간 — VMD 프로젝트는 10영업일 (12-11)
}

/* 제목 아래 표시 (피드 · 목록 · 내 업무 공용). brief = 피드처럼 짧게(꼭 볼 것만) */
export function ReqTags({ x, brief }) {
  const { r, rv, s } = x;
  const { late, tight, n } = timeLeft(x);
  const w = liveWord(r); // VMD 요청은 '도착'
  return (
    <>
      {late && <Tag ic="clock" title={`${w} 날짜가 지났어요`}>지남</Tag>}
      {tight && <Tag ic="clock" title={n === 0 ? `${josa(w, '이')} 오늘이에요` : `${w}까지 영업일 ${n}일 남았어요`}>촉박</Tag>}
      {r.kind === 'quick' && <Tag ic="bolt" cls="q" title="간단 요청">간단</Tag>}
      {s === 'review' && r.meet && !rv.meeting && <Tag ic="team" cls="m" title="시작하기 전에 미팅을 원해요">미팅 희망</Tag>}
      {!brief && r.editedAt && <Tag ic="pencil" cls="e" title="요청서가 수정됐어요">수정됨</Tag>}
      {!brief && r.fb?.count > 0 && <Tag ic="redo" cls="m" title={`수정 · 보완 요청 ${r.fb.count}번`}>{`수정 ${r.fb.count}`}</Tag>}
      {!brief && r.proxy && <Tag ic="user" cls="e" title={`${r.proxy.name} 대신 등록`}>대신 등록</Tag>}
      {!brief && (isSplit(r)
        ? tracksOf(r).map((t) => trackR(r, t)).filter((v) => sentRound(v) > 0).map((v) => <Tag key={v.team} ic="image" cls="ok" title={`${v.team} 팀이 요청자에게 보낸 시안`}>{`${v.team} ${roundTitle(sentRound(v), v)}`}</Tag>)
        : sentRound(r) > 0 && <Tag ic="image" cls="ok" title="요청자에게 보낸 시안">{roundTitle(sentRound(r), r)}</Tag>)}
    </>
  );
}

/* 날짜 칸 이름 — 그 목록에 있는 요청에 맞춰 '라이브' · '도착'(VMD) · 섞였으면 둘 다 */
export function RowHead({ list = [] }) {
  const w = ['라이브', '도착'].filter((k) => list.some((x) => liveWord(x.r) === k)).join(' · ') || '라이브';
  return <div className="row head"><span>요청번호</span><span>프로젝트</span><span className="dept">요청자</span><span>시안</span><span>{w}</span><span>상태</span><span>담당</span></div>;
}

export default function RequestRow({ x, onOpen }) {
  const { r, s, st, live, draft, who, team } = x;
  const { n, late } = timeLeft(x);
  const gone = isDropped(s);
  const teams = x.teams?.length ? x.teams : team ? [team] : [];
  const w = liveWord(r);
  const pre = w === '라이브' ? '' : `${w} · `; // 여러 팀이 섞인 목록에서도 VMD 줄은 '도착'으로 (12-24)
  const left = s === 'done' ? '완료' : gone ? statusLabel(s) : s === 'hold' ? '보류' : late ? `${pre}지남` : n != null && n >= 0 ? `${pre}영업일 ${n}일` : x.tbd ? '완료 날짜' : w;
  // 간단 요청은 '간단' 표시가 있으니 유형 글자를 또 쓰지 않음
  const what = r.kind === 'quick' ? '' : [typeText(r), r.items?.length ? `산출물 ${r.items.length}종` : null].filter(Boolean).join(' · ');
  const leftM = s === 'done' ? `${w} 완료` : gone || s === 'hold' ? w : late ? `${w} 지남` : n != null && n >= 0 ? `${w} D-${n}` : x.tbd ? '완료 날짜' : w;
  return (
    <button type="button" className={'row' + (s === 'done' || gone ? ' done' : '')} onClick={() => onOpen(r.id)}>
      <span className="no">{r.no || ''}</span>
      <span className="main" style={{ minWidth: 0 }}>
        <div className="t">{r.title}</div>
        <div className="sub rtags"><ReqTags x={x} />{what && <span className="stx">{what}</span>}</div>
      </span>
      <span className="dept"><div className="dn">{r.name}{r.mine && <em className="me">나</em>}</div><div className="sub">{r.dept}</div></span>
      <span className="d d1">{fmt(draft)}<small>시안</small></span>
      <span className={'d d2' + (late ? ' late' : '')}>
        {x.tbd ? LIVE_BY_STAFF : fmt(live)}
        <small><span className="dk">{left}</span><span className="mpre">{leftM}</span></small>
      </span>
      <span className="chipcell"><Chip s={st} /></span>
      <span className={'who' + (who ? '' : ' none')}>{who || '미배정'}<small className="mcap">담당</small>{teams.map((t) => <small key={t} className="tm" style={{ '--tc': teamColor(t) }}>{t}</small>)}</span>
    </button>
  );
}
