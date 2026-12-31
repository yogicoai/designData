'use client';
/* 사용 방법 창 (2026-12-04 피드백: "피드 맨 위 안내 대신, 처음 시작할 때 한 번 띄우고 · 맨 위 '?' 로 언제든 보게")
   - 한 장 = 실제 화면 그림 + 제목 + 한두 줄. [이전] [다음] · 아래 점 · 키보드 ← →
   - 요청하는 분 6장 · 담당 팀 7장 + 맨 끝에 '앱으로 설치하기' 1장 (담당 팀 계정만 둘 다 볼 수 있음 — 요청자 계정엔 담당 팀 장이 아예 없음)
   - 12-31 담당 팀 장을 지금 화면에 맞게 다시 씀 · 설치 장은 누구에게나 마지막 한 번(slidesOf)
   - 12-04 오후: 늘 요청하는 분부터. 담당 팀 계정은 요청하는 분 마지막 장에서 [다음 · 담당 팀] → 담당 팀 1장
   - 마지막 장에 '예시로 해 보기' = 제목이 [예시] 로 시작하는 요청 바로가기 (예시를 지우면 저절로 사라짐)
   - 그림 = assets/guide/*.jpg → /api/guide/<이름>.jpg (로그인 필요). 다시 찍으면 GUIDE_V 를 올릴 것(브라우저가 하루 동안 기억함)
   - 본 적 있는지는 이 브라우저에 사람마다 기억(guideKey) — 서버엔 남기지 않음
   - 12-10 동료 피드백 "장마다 이미지 높이가 조금씩 다름 → 2장 기준으로 고정": 창이 가운데 놓여 글 줄 수 · 첫 장 안내 · 마지막 장 예시에 따라
     그림이 위아래로 밀렸음 → 창 위치를 2장 높이 기준으로 고정(desk.css .gm --gm-base) · 글 칸 높이 고정 · 예시 목록은 버튼 아래로 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './ui';
import { teamColor } from '@/lib/shared/constants';

export const GUIDE_V = '1231'; // 12-31 그림 다시 찍음 · 앱 설치 장
export const guideKey = (uid) => `drq-guide-seen-v2:${uid || ''}`;
const shot = (n) => `/api/guide/${n}.jpg?v=${GUIDE_V}`;

const SLIDES = {
  req: [
    // 1~4장 글 = 12-08 동료가 써 준 그대로 (그림은 예전 것 그대로 — 동료: "이미지는 우선 그냥 두고 내용만")
    { img: 'req-1-choose', t: '업무 요청하기', d: '어느 화면에서나 [업무 요청하기]를 눌러요.\n요청 내용에 따라 ‘간단 요청’ 또는 ‘프로젝트 요청’을 선택해요.' },
    { img: 'req-2-write', t: '요청서 작성하기', d: '요청을 보낼 팀을 선택하고, 요청하는 내용과 날짜 등 순서에 따라 상세하게 써넣고 요청해요.\n캡처한 이미지는 ‘Ctrl+V’로 붙여 넣을 수 있어요.' },
    { img: 'req-3-feed', t: '작업 상태 확인', d: '요청한 내용들의 진행 상태를 실시간으로 확인할 수 있어요.\n‘요청 → 진행 → 검토 → 완료’ 순서로 요청 상태가 변경되면 알람이 와요.' },
    // 4 · 5장 글 = 12-10 동료가 써 준 그대로 — 단 버튼 이름 [확인 완료]는 12-10 부터 [이대로 확정]이라 앱에 맞춤
    { img: 'req-4-mark', t: '수정 사항 체크', d: '전달받은 시안을 확인하고 수정 사항이나 피드백과 같은 의견이 있는 경우\n그리기 도구를 활용해 영역을 표시, 쉽게 수정 사항을 전달할 수 있어요.' },
    { img: 'req-5-confirm', t: '최종 확정하기', d: '시안을 확인하고 수정 사항이 없다면 [이대로 확정]을 클릭해 프로젝트를 완료해요.\n진행 관련 결과는 알람을 통해 놓치지 않고 확인할 수 있어요.' },
    // 6장 협업 (12-11 사용자: "협업 관련해서 사용 방법에 · 디자인 개발 했을 때 탭으로 관리된다")
    { img: 'req-6-collab', t: '협업 요청은 팀마다 탭으로', d: '두 팀에 함께 요청하면 맨 위에 [디자인] [개발]처럼 팀마다 탭이 생겨요.\n탭을 눌러 팀별 진행 상황과 시안을 보고, 팀마다 따로 [이대로 확정]을 눌러요.' },
  ],
  staff: [
    { img: 'staff-1-mine', t: '우리 팀에 온 요청 보기', d: '‘내 업무’ 탭에서 우리 팀과 나에게 온 요청을 상태별로 모아 봐요.\n‘피드’와 ‘요청 목록’도 내 요청이 먼저 보이고, [전체]를 누르면 모든 요청이 보여요.' },
    { img: 'staff-2-read', t: '요청서 확인하기', d: '요청을 누르면 ‘요청서’ 탭에서 내용 · 산출물 · 첨부 자료를 볼 수 있어요.\nVMD 산출물은 [매장별]을 누르면 매장마다 무엇이 몇 장인지 보여요.' },
    // 12-09 [확인했어요] · '예정' 없앰 — 새 요청은 위 상태 칸에서 ‘진행’ · 12-10 상태도 [변경사항 저장]을 눌러야 바뀜
    { img: 'staff-3-start', t: '새 요청은 ‘진행’으로 시작', d: '상태 칸에서 ‘진행’을 고르고 담당자와 날짜를 확인한 뒤 [변경사항 저장]을 눌러요.\n작업 시작으로 기록되고, 요청자에게 알림이 가요.' },
    { img: 'staff-4-send', t: '1차 시안 보내기', d: '‘시안’ 탭에 파일을 올리고 [1차 시안 보내기]를 눌러야 요청자에게 보여요.\n개발 작업은 파일 없이 ‘확인할 주소’만 적어 보내도 돼요.' },
    { img: 'staff-5-revs', t: '고친 2차 시안 보내기', d: '수정 요청이 오면 맨 위 ‘지금 할 일’ 칸에서 고칠 곳을 보고 2차 시안을 올려요.\n[2차 시안 보내기]를 누르면 요청자에게 알림이 가요.' },
    { img: 'staff-6-done', t: '요청자가 확정하면 완료', d: '요청자가 [이대로 확정]을 누르면 저절로 ‘완료’가 돼요.\n고칠 곳이 있으면 수정 요청이 와요.' },
    { img: 'staff-7-collab', t: '협업 요청은 내 팀 탭에서', d: '두 팀이 함께하는 요청은 업무 처리 칸 위 [디자인] [개발] 탭에서 내 팀을 골라요.\n상태 · 시안 보내기 · 확정이 팀마다 따로 진행돼요.' },
  ],
};

/* 앱 설치 — 누구에게나 맨 마지막 장. 알림 이야기는 서버 알림 설정(VAPID)이 있을 때만 */
const appSlide = (me) => ({
  img: 'app-install', app: true, t: '앱으로 설치하기',
  d: '맨 위 내 이름을 누르고 [앱으로 설치 (바탕화면 · 작업표시줄)]를 눌러요.\n' + (me.vapid ? '설치한 뒤 같은 메뉴에서 ‘알림’을 켜면 새 소식이 윈도우 알림으로 와요.' : '설치하면 바탕화면의 ‘요청 데스크’로 바로 열 수 있어요.'),
});

/* 예시 요청마다 '무엇을 해 보면 되는지' — 지금 상태로 정함 (p = 보여 줄 순서) */
function hintOf(x, role) {
  const { r, st } = x;
  const v = r.revs || {};
  if (role === 'staff') {
    if (st === 'review') return { p: 0, h: '‘진행’ 눌러 보기' };
    if ((v.open || 0) > 0 || (v.doing || 0) > 0) return { p: 1, h: '수정 요청 처리해 보기' };
    if (st === 'progress') return { p: 3, h: r.kind === 'quick' ? '고친 곳 보내 보기' : '1차 시안 올리고 보내 보기' };
    if (st === 'check') return { p: 4, h: '요청자 확정을 기다리는 모습' };
    return { p: 5, h: '끝난 요청 모습' };
  }
  if ((v.total || 0) > 0) return { p: 0, h: '수정 요청 · 위치 표시' };
  if (st === 'done') return { p: 1, h: '요청부터 완료까지' };
  if (st === 'check') return { p: 2, h: '시안을 받은 모습' };
  if (st === 'review') return { p: 3, h: r.kind === 'quick' ? '간단 요청 예시' : '요청서 예시' };
  return { p: 4, h: '작업 중인 모습' };
}

export default function GuideModal({ me, rows, install, onInstall, onClose, onOpen }) {
  // 12-04 오후 피드백: 요청하는 분 → 담당 팀 순서. 담당 팀 계정은 요청하는 분 장을 넘기면 담당 팀 장이 이어짐
  const [pos, setPos] = useState({ role: 'req', i: 0 });
  const { role, i } = pos;
  const box = useRef(null);
  const both = !!me.isAdmin; // 두 가지를 다 보는 계정 (요청자 계정은 요청하는 분 장만)
  const slidesOf = (k) => (k === 'req' && both ? SLIDES.req : [...SLIDES[k], appSlide(me)]);
  const slides = slidesOf(role);
  const s = slides[i];
  const last = i === slides.length - 1;
  const toStaff = last && role === 'req' && both; // 이 장 다음이 담당 팀 첫 장
  const first = i === 0 && role === 'req';

  const examples = useMemo(() => rows
    .filter((x) => /^\[예시\]/.test(x.r.title || ''))
    .map((x) => ({ x, ...hintOf(x, role) }))
    .sort((a, b) => a.p - b.p), [rows, role]);

  useEffect(() => { box.current?.focus(); }, []);
  const next = () => setPos((p) => (p.i < slidesOf(p.role).length - 1 ? { ...p, i: p.i + 1 } : p.role === 'req' && both ? { role: 'staff', i: 0 } : p));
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
          {s.app && install !== 'hidden' && (
            <button type="button" className="btn gm-inst" disabled={install === 'installed'} onClick={onInstall}><Icon name="install" size={16} />{install === 'installed' ? '앱으로 열려 있어요' : '앱으로 설치'}</button>
          )}
          <p>{s.d}</p>
        </div>

        <div className="gm-foot">
          <div className="gm-dots" role="group" aria-label="장 고르기">
            {slides.map((x, n) => <button key={x.img} type="button" aria-label={`${n + 1}. ${x.t}`} aria-current={n === i ? 'step' : undefined} onClick={() => setI(n)} />)}
          </div>
          <button type="button" className="btn ghost" disabled={first} onClick={prev}><Icon name="left" size={16} />이전</button>
          {last && !toStaff
            ? <button type="button" className="btn primary" onClick={onClose}>시작하기</button>
            : <button type="button" className="btn primary" onClick={next}>{toStaff ? '다음 · 담당 팀' : '다음'}<Icon name="right" size={16} /></button>}
        </div>
        {/* 예시 목록은 버튼 아래 — 그림 · 글 · 버튼 자리가 장마다 같게 (12-10) */}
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
        {first && <p className="gm-tip">이 안내는 맨 위 <Icon name="help" size={15} /> 를 누르면 언제든 다시 볼 수 있어요.</p>}
      </div>
    </div>
  );
}
