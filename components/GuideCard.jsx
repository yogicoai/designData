'use client';
/* 사용 방법 · 따라 해 보기 (2026-12-02) — 피드 맨 위 상단고정 카드
   사용자: "상단에 사용 방법도 간단하게 체크해서 넣어 주고 — 실제 진행 상황별로 캡처해서 올려 주면 더 쉽게 이해할 것 같아"
   - 역할별 단계 [요청하는 분 | 담당 팀]: 왼쪽 단계 목록(번호 동그라미 = 해 봤어요 체크), 오른쪽 그 단계의 실제 화면(누르면 크게)
   - 그림 = Edge 로 [예시] 요청을 찍은 것 (빨간 네모 = 누를 곳). assets/guide/*.jpg → /api/guide/<이름>.jpg (로그인 필요)
     다시 찍으면 GUIDE_V 를 올릴 것 (브라우저가 하루 동안 기억함)
   - 체크 · 펼침 · 고른 역할은 이 브라우저에 사람마다 기억(localStorage) — 서버엔 남기지 않음. 처음 들어오면 펼쳐 둠
   - '예시로 해 보기' = 제목이 [예시] 로 시작하는 요청 바로가기 (예시를 지우면 저절로 사라짐) */
import { useEffect, useMemo, useState } from 'react';
import { Icon } from './ui';
import { teamColor } from '@/lib/shared/constants';
import { store } from '@/lib/client/store';

export const GUIDE_V = '1202b';
const shot = (n) => `/api/guide/${n}.jpg?v=${GUIDE_V}`;

const STEPS = {
  req: [
    { k: 'q1', img: 'req-1-quick', t: '간단 요청 올리기', d: '[업무 요청하기] → 간단 요청. 팀을 고르고 할 일 한두 줄, 언제까지만 적으면 돼요. 캡처는 Ctrl+V, 파일은 끌어다 놓으면 돼요.' },
    { k: 'q2', img: 'req-2-project', t: '프로젝트 요청서 쓰기', d: '기획전 · 상세페이지 · 신규 개발처럼 기획이 필요한 일. 팀 → 목표 · 기획 → 산출물 → 일정 순서로 채워요. 기본 작업 기간은 영업일 5일이에요.' },
    { k: 'q3', img: 'req-3-progress', t: '진행 상황 보기', d: '요청을 열면 [진행 상황] 탭에 지금 단계 · 진행률 · 지금 할 일이 보여요. 바뀌면 종 알림이 와요.' },
    { k: 'q4', img: 'req-4-mark', t: '수정 요청은 이미지 위에 표시', d: '[수정 요청] 탭에서 완성본을 누르고 고칠 곳을 점 · 네모 · 화살표로 찍은 뒤, 표시마다 한 줄씩 적어요.' },
    { k: 'q5', img: 'req-5-confirm', t: '[확인 완료]로 마무리', d: '완성본이나 완료 보고가 오면 ‘확인할 일’이 떠요. 보고 괜찮으면 [확인 완료] — 눌러야 완료돼요.' },
    { k: 'q6', img: 'req-6-flow', t: 'Flow 에는 링크로', d: '요청서 카드의 [Flow 공유용 요약 복사]를 Flow 에 붙여요. 자세한 내용은 링크를 누르면 여기서 바로 열려요.' },
  ],
  staff: [
    { k: 's1', img: 'staff-1-new', t: '새 요청 → [작업 시작]', d: '종 알림이나 피드에서 요청을 열고, [진행 상황] 탭 ‘지금 할 일’에서 [작업 시작]. 요청자에게 알림이 가요.' },
    { k: 's2', img: 'staff-2-progress', t: '진행률 · 지금 하는 일', d: '진행률 칸을 눌러 올리고 지금 하는 일을 한 줄로 적어요. 요청자가 어디까지 왔는지 바로 봐요.' },
    { k: 's3', img: 'staff-3-results', t: '완성본 올리기', d: '[완성본] 탭에서 올려요. 원본 그대로 드롭박스에 저장되고, 반영 전 수정 요청이 있으면 다음 차수로 모여요.' },
    { k: 's4', img: 'staff-4-revs', t: '수정 요청 처리', d: '[수정 요청] 탭에서 [확인했어요] → [수정 시작] → 고친 파일 올리기 → [반영 완료]. 단계마다 요청자에게 알림이 가요.' },
    { k: 's5', img: 'staff-5-report', t: '완료 보고 · 고친 곳 알리기', d: '사이트 수정처럼 파일이 아닌 일은 [완성본] 탭 아래 ‘고친 곳 알리기’에 캡처를 붙이고 고친 곳을 표시해 보내요.' },
    { k: 's6', img: 'staff-6-done', t: '요청자 확인 → 완료', d: '요청자가 [확인 완료]를 누르면 저절로 완료돼요. 간단 요청 · 오류 신고는 요청자 확인으로만 끝나요.' },
    { k: 's7', img: 'staff-7-report', t: '리포트 보기', d: '맨 위 [리포트]에서 요청일 · 작업 시작 · 완성본 · 수정 요청이 언제였는지 팀 · 부서별로 봐요.' },
  ],
};

/* 예시 요청마다 '무엇을 해 보면 되는지' — 지금 상태로 정함 (p = 보여 줄 순서) */
function hintOf(x, role) {
  const { r, s } = x;
  const v = r.revs || {};
  if (role === 'staff') {
    if (s === 'review') return { p: 0, h: '[작업 시작] 눌러 보기' };
    if ((v.open || 0) > 0) return { p: 1, h: '수정 요청 처리해 보기' };
    if (s === 'done') return { p: 5, h: '끝난 요청 모습' };
    if (r.reported?.at && !r.confirmedAt) return { p: 4, h: '요청자 확인 기다리는 모습' };
    if (r.kind === 'quick') return { p: 2, h: '[고친 곳 알리기] 해 보기' };
    return { p: 3, h: '진행률 올려 보기' };
  }
  if ((v.total || 0) > 0) return { p: 0, h: '수정 요청 · 위치 표시' };
  if (s === 'done') return { p: 1, h: '요청부터 완료까지' };
  if (r.reported?.at) return { p: 2, h: '완료 보고 받은 모습' };
  if (s === 'review') return { p: 3, h: r.kind === 'quick' ? '간단 요청 예시' : '요청서 예시' };
  return { p: 4, h: r.kind === 'quick' ? '간단 요청 진행 중' : '프로젝트 진행 중' };
}

function Check() {
  return <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 12.5l4 4 8-8.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export default function GuideCard({ me, rows, onOpen, onZoom }) {
  const key = `drq-guide-v1:${me?.uid || ''}`;
  const [st, setSt] = useState(() => {
    const v = store.get(key);
    return { open: v?.open ?? true, role: v?.role === 'staff' || v?.role === 'req' ? v.role : me?.isAdmin ? 'staff' : 'req', done: v?.done || {} };
  });
  useEffect(() => { store.set(key, st); }, [key, st]);
  const steps = STEPS[st.role];
  const firstTodo = (role, done) => Math.max(0, STEPS[role].findIndex((s) => !done[s.k]));
  const [cur, setCur] = useState(() => firstTodo(st.role, st.done));
  const step = steps[Math.min(cur, steps.length - 1)];
  const nDone = steps.filter((s) => st.done[s.k]).length;
  const all = nDone === steps.length;

  const examples = useMemo(() => rows
    .filter((x) => /^\[예시\]/.test(x.r.title || ''))
    .map((x) => ({ x, ...hintOf(x, st.role) }))
    .sort((a, b) => a.p - b.p), [rows, st.role]);

  const pickRole = (role) => { setSt((v) => ({ ...v, role })); setCur(firstTodo(role, st.done)); };
  function toggle(k, i) {
    const on = !st.done[k];
    const done = { ...st.done, [k]: on };
    if (!on) delete done[k];
    setSt((v) => ({ ...v, done }));
    if (on && i === cur) { // 해 봤으면 다음 안 해 본 단계로
      const next = steps.findIndex((s, j) => j > i && !done[s.k]);
      if (next >= 0) setCur(next);
    }
  }

  return (
    <section className={'pin gd' + (st.open ? ' open' : '')} aria-label="사용 방법">
      <button type="button" className="pin-head" aria-expanded={st.open} onClick={() => setSt((v) => ({ ...v, open: !v.open }))}>
        <Icon name="flag" size={16} /><b>사용 방법 · 따라 해 보기</b>
        <span className={'gd-badge' + (all ? ' all' : '')}>{all ? '다 해 봤어요' : `${nDone}/${steps.length} 해 봤어요`}</span>
        <span className="sp" /><span className="pin-more">{st.open ? '접기' : '펼치기'}</span>
      </button>
      {st.open && (
        <div className="gd-body">
          <div className="gd-top">
            <div className="seg" role="group" aria-label="누구의 사용 방법">
              <button type="button" aria-pressed={st.role === 'req'} onClick={() => pickRole('req')}>요청하는 분</button>
              <button type="button" aria-pressed={st.role === 'staff'} onClick={() => pickRole('staff')}>담당 팀 (디자인 · VMD · 개발)</button>
            </div>
            <div className="gd-prog" role="img" aria-label={`${steps.length}단계 중 ${nDone}단계 해 봤어요`}>
              <span className="gd-track"><i style={{ width: `${(nDone / steps.length) * 100}%` }} /></span>
            </div>
          </div>
          <p className="gd-rule"><b>디자인 · VMD · 개발 업무는 모두 여기로 요청해요 — 간단한 일도요.</b> 누가 언제 요청했고, 무엇이 언제 완성 · 수정 · 반영됐는지 그대로 남아요.</p>

          <div className="gd-main">
            <div className="gd-list">
              <ol className="gd-steps">
                {steps.map((s, i) => {
                  const done = !!st.done[s.k];
                  return (
                    <li key={s.k} className={(i === cur ? 'on' : '') + (done ? ' done' : '')}>
                      <button type="button" className="gd-chk" role="checkbox" aria-checked={done} aria-label={`${i + 1}. ${s.t} — 해 봤어요`} title={done ? '체크 풀기' : '해 봤으면 눌러 체크'} onClick={() => toggle(s.k, i)}>
                        <span className="gd-o">{done ? <Check /> : i + 1}</span>
                      </button>
                      <button type="button" className="gd-step" aria-current={i === cur ? 'step' : undefined} onClick={() => setCur(i)}>{s.t}</button>
                    </li>
                  );
                })}
              </ol>
              <p className="gd-tip">번호를 누르면 ‘해 봤어요’로 체크돼요. 체크는 이 PC 에만 남아요.</p>
            </div>

            <figure className="gd-shot">
              <button type="button" className="gd-img" onClick={() => onZoom?.(shot(step.img))} aria-label={`${step.t} — 화면 크게 보기`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img key={step.img} src={shot(step.img)} alt={`${step.t} 화면`} />
                <span className="gd-zoom"><Icon name="search" size={14} />크게 보기</span>
              </button>
              <figcaption className="gd-cap">
                <div>
                  <b>{`${cur + 1}. ${step.t}`}</b>
                  <p>{step.d}</p>
                  <small>실제 화면이에요 — 빨간 네모가 누를 곳</small>
                </div>
                <div className="gd-nav">
                  <button type="button" className="btn ghost sm" disabled={cur === 0} onClick={() => setCur(cur - 1)}>이전</button>
                  <button type="button" className={'btn sm' + (st.done[step.k] ? '' : ' primary')} onClick={() => toggle(step.k, cur)}>{st.done[step.k] ? '체크 풀기' : '해 봤어요'}</button>
                  <button type="button" className="btn ghost sm" disabled={cur >= steps.length - 1} onClick={() => setCur(cur + 1)}>다음</button>
                </div>
              </figcaption>
            </figure>
          </div>

          {examples.length > 0 && (
            <div className="gd-ex">
              <span className="gd-ex-h"><Icon name="spark" size={15} />예시로 해 보기</span>
              {examples.map(({ x, h }) => (
                <button key={x.r.id} type="button" title={x.r.title} onClick={() => onOpen(x.r.id)}>
                  <i className="tdot" style={{ '--c': teamColor(x.team) }} />
                  <b>{x.r.title.replace(/^\[예시\]\s*/, '')}</b>
                  <small>{h}</small>
                </button>
              ))}
              <p className="gd-tip">{st.role === 'staff' ? '예시 요청은 연습용이에요 — 열어서 버튼을 눌러 봐도 괜찮아요.' : '예시 요청을 열어 실제 화면을 둘러보세요. 요청자 확인은 요청한 사람만 할 수 있어요.'}</p>
            </div>
          )}

          <details className="gd-more">
            <summary>요청 규칙 자세히</summary>
            <div className="pin-body">
              <p><b>간단 요청</b> — 사이트 문구 수정, 배너 교체, 오류 수정처럼 작은 일. 팀을 고르고 한두 줄 + 캡처(Ctrl+V), 언제까지만 적으면 돼요. 캡처 위에 고칠 곳을 바로 표시할 수 있어요.</p>
              <p><b>프로젝트 요청</b> — 기획전, 상세페이지, 신규 개발처럼 기획이 필요한 일. 목표 · 기획 내용 · 일정을 적고, 기획안은 Claude · PPT · 피그마 링크나 문서(txt · 워드)로 정리해 붙여 주세요. PPT · PDF · 엑셀 · PSD 같은 파일도 그대로 올릴 수 있어요. 기본 작업 기간은 영업일 5일이에요.</p>
              <p><b>수정 요청</b> — 요청을 열고 [수정 요청] 탭에서 완성본이나 캡처를 누른 뒤, 고칠 곳에 점 · 네모 · 화살표로 표시해 보내요. 말로 길게 설명하지 않아도 돼요.</p>
              <p><b>완성 · 확인</b> — 담당 팀이 완성본을 올리면 알림이 와요. 보고 [확인 완료]를 누르면 끝, 고칠 게 있으면 수정 요청으로 남겨 주세요.</p>
              <p><b>Flow 공유</b> — Flow 에 올릴 땐 요청의 [Flow 공유용 요약 복사]를 붙여 주세요. 요청 링크가 같이 들어가서, 자세한 내용은 링크에서 바로 확인할 수 있어요.</p>
            </div>
          </details>
        </div>
      )}
    </section>
  );
}
