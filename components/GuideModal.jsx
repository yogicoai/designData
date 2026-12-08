'use client';
/* 사용 방법 창 (2026-12-04 피드백: "피드 맨 위 안내 대신, 처음 시작할 때 한 번 띄우고 · 맨 위 '?' 로 언제든 보게")
   - 한 장 = 실제 화면 그림 + 제목 + 한두 줄. [이전] [다음] · 아래 점 · 키보드 ← →
   - 요청하는 분 5장 · 담당 팀 5장 (담당 팀 계정만 둘 다 볼 수 있음 — 요청자 계정엔 담당 팀 장이 아예 없음)
   - 12-04 오후: 늘 요청하는 분부터. 담당 팀 계정은 요청하는 분 마지막 장에서 [다음 · 담당 팀] → 담당 팀 1장
   - 마지막 장에 '예시로 해 보기' = 제목이 [예시] 로 시작하는 요청 바로가기 (예시를 지우면 저절로 사라짐)
   - 그림 = assets/guide/*.jpg → /api/guide/<이름>.jpg (로그인 필요). 다시 찍으면 GUIDE_V 를 올릴 것(브라우저가 하루 동안 기억함)
   - 본 적 있는지는 이 브라우저에 사람마다 기억(guideKey) — 서버엔 남기지 않음 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './ui';
import { teamColor } from '@/lib/shared/constants';

export const GUIDE_V = '1204b';
export const guideKey = (uid) => `drq-guide-seen-v2:${uid || ''}`;
const shot = (n) => `/api/guide/${n}.jpg?v=${GUIDE_V}`;

const SLIDES = {
  req: [
    // 1~4장 글 = 12-08 동료가 써 준 그대로 (그림은 예전 것 그대로 — 동료: "이미지는 우선 그냥 두고 내용만")
    { img: 'req-1-choose', t: '업무 요청하기', d: '어느 화면에서나 [업무 요청하기]를 눌러요.\n요청 내용에 따라 ‘간단 요청’ 또는 ‘프로젝트 요청’을 선택해요.' },
    { img: 'req-2-write', t: '요청서 작성하기', d: '요청을 보낼 팀을 선택하고, 요청하는 내용과 날짜 등 순서에 따라 상세하게 써넣고 요청해요.\n캡처한 이미지는 ‘Ctrl+V’로 붙여 넣을 수 있어요.' },
    { img: 'req-3-feed', t: '작업 상태 확인', d: '요청한 내용들의 진행 상태를 실시간으로 확인할 수 있어요.\n‘요청 → 예정 → 진행 → 검토 → 완료’ 순서로 요청 상태가 변경되면 알람이 와요.' },
    { img: 'req-4-mark', t: '수정 사항 체크', d: '전달받은 시안에 대해 체크하고, 피드백/수정 사항을 남겨요.' },
    { img: 'req-5-confirm', t: '괜찮으면 [확인 완료]', d: '결과가 오면 ‘확인할 일’이 떠요.\n[확인 완료]를 누르면 그 업무가 끝나요.' },
  ],
  staff: [
    { img: 'staff-1-ack', t: '새 요청 확인하기', d: '요청서를 읽고 [확인했어요]를 눌러요.\n상태가 ‘예정’으로 바뀌고 요청자에게 알림이 가요.' },
    { img: 'staff-2-start', t: '작업 시작하기', d: '[작업 시작]을 누르면 ‘진행’이 돼요.\n위쪽 상태 칸을 눌러서 바꿀 수도 있어요.' },
    { img: 'staff-3-results', t: '완성본 올리기', d: '[완성본] 탭에서 올리면 저절로 ‘검토’가 돼요.\n파일은 원본 그대로 드롭박스에 저장돼요.' },
    { img: 'staff-4-revs', t: '수정 요청 처리하기', d: '[확인했어요] → [수정 시작] → [반영 완료] 순서로 눌러요.\n누를 때마다 요청자에게 알림이 가요.' },
    { img: 'staff-5-done', t: '요청자가 확인하면 완료', d: '요청자가 [확인 완료]를 누르면 저절로 ‘완료’가 돼요.\n고칠 곳이 있으면 수정 요청이 와요.' },
  ],
};

/* 예시 요청마다 '무엇을 해 보면 되는지' — 지금 상태로 정함 (p = 보여 줄 순서) */
function hintOf(x, role) {
  const { r, st } = x;
  const v = r.revs || {};
  if (role === 'staff') {
    if (st === 'review') return { p: 0, h: '[확인했어요] 눌러 보기' };
    if ((v.open || 0) > 0) return { p: 1, h: '수정 요청 처리해 보기' };
    if (st === 'plan') return { p: 2, h: '[작업 시작] 눌러 보기' };
    if (st === 'progress') return { p: 3, h: r.kind === 'quick' ? '[고친 곳 알리기] 해 보기' : '진행률 올려 보기' };
    if (st === 'check') return { p: 4, h: '요청자 확인을 기다리는 모습' };
    return { p: 5, h: '끝난 요청 모습' };
  }
  if ((v.total || 0) > 0) return { p: 0, h: '수정 요청 · 위치 표시' };
  if (st === 'done') return { p: 1, h: '요청부터 완료까지' };
  if (st === 'check') return { p: 2, h: '결과를 받은 모습' };
  if (st === 'review' || st === 'plan') return { p: 3, h: r.kind === 'quick' ? '간단 요청 예시' : '요청서 예시' };
  return { p: 4, h: '작업 중인 모습' };
}

export default function GuideModal({ me, rows, onClose, onOpen }) {
  // 12-04 오후 피드백: 요청하는 분 → 담당 팀 순서. 담당 팀 계정은 요청하는 분 5장을 넘기면 담당 팀 5장이 이어짐
  const [pos, setPos] = useState({ role: 'req', i: 0 });
  const { role, i } = pos;
  const box = useRef(null);
  const slides = SLIDES[role];
  const s = slides[i];
  const last = i === slides.length - 1;
  const both = !!me.isAdmin; // 두 가지를 다 보는 계정 (요청자 계정은 요청하는 분 5장만)
  const toStaff = last && role === 'req' && both; // 이 장 다음이 담당 팀 첫 장
  const first = i === 0 && role === 'req';

  const examples = useMemo(() => rows
    .filter((x) => /^\[예시\]/.test(x.r.title || ''))
    .map((x) => ({ x, ...hintOf(x, role) }))
    .sort((a, b) => a.p - b.p), [rows, role]);

  useEffect(() => { box.current?.focus(); }, []);
  const next = () => setPos((p) => (p.i < SLIDES[p.role].length - 1 ? { ...p, i: p.i + 1 } : p.role === 'req' && both ? { role: 'staff', i: 0 } : p));
  const prev = () => setPos((p) => (p.i > 0 ? { ...p, i: p.i - 1 } : p.role === 'staff' ? { role: 'req', i: SLIDES.req.length - 1 } : p));
  useEffect(() => {
    const on = (e) => {
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [both]);
  const pickRole = (k) => setPos({ role: k, i: 0 });
  const setI = (n) => setPos((p) => ({ ...p, i: n }));

  return (
    <div className="modal-bg gm-bg">
      <div className="gm" role="dialog" aria-modal="true" aria-labelledby="gm-t" tabIndex={-1} ref={box}>
        <div className="gm-top">
          <b>사용 방법</b>
          {me.isAdmin && (
            <div className="seg" role="group" aria-label="누구의 사용 방법">
              <button type="button" aria-pressed={role === 'req'} onClick={() => pickRole('req')}>요청하는 분</button>
              <button type="button" aria-pressed={role === 'staff'} onClick={() => pickRole('staff')}>담당 팀</button>
            </div>
          )}
          <button type="button" className="btn ghost icon-btn" aria-label="닫기" onClick={onClose}><Icon name="close" size={18} /></button>
        </div>

        <div className="gm-shot">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={s.img} src={shot(s.img)} alt={`${s.t} 화면`} />
        </div>
        <div className="gm-text" aria-live="polite">
          <span className="gm-n mono">{`${i + 1} / ${slides.length}`}</span>
          <h3 id="gm-t">{s.t}</h3>
          <p>{s.d}</p>
        </div>

        {last && !toStaff && examples.length > 0 && (
          <div className="gm-ex">
            <span className="gm-ex-h"><Icon name="spark" size={16} />예시로 해 보기</span>
            {examples.map(({ x, h }) => (
              <button key={x.r.id} type="button" title={x.r.title} onClick={() => { onClose(); onOpen(x.r.id); }}>
                <i className="tdot" style={{ '--c': teamColor(x.team) }} />
                <b>{x.r.title.replace(/^\[예시\]\s*/, '')}</b>
                <small>{h}</small>
              </button>
            ))}
          </div>
        )}

        <div className="gm-foot">
          <div className="gm-dots" role="group" aria-label="장 고르기">
            {slides.map((x, n) => <button key={x.img} type="button" aria-label={`${n + 1}. ${x.t}`} aria-current={n === i ? 'step' : undefined} onClick={() => setI(n)} />)}
          </div>
          <button type="button" className="btn ghost" disabled={first} onClick={prev}><Icon name="left" size={16} />이전</button>
          {last && !toStaff
            ? <button type="button" className="btn primary" onClick={onClose}>시작하기</button>
            : <button type="button" className="btn primary" onClick={next}>{toStaff ? '다음 · 담당 팀' : '다음'}<Icon name="right" size={16} /></button>}
        </div>
        {first && <p className="gm-tip">이 안내는 맨 위 <Icon name="help" size={15} /> 를 누르면 언제든 다시 볼 수 있어요.</p>}
      </div>
    </div>
  );
}
