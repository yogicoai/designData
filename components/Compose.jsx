'use client';
/* 업무 요청하기 팝업 (2026-12-04 피드백: "둘 중 하나를 고르면 그에 맞는 요청서가 뜨게, 화면을 넘기는 방식으로 — 어렵지 않게")
   ① 고르기(간단 · 프로젝트) → ② 요청서(간단 = 한 화면, 프로젝트 = 한 단계씩) → ③ 보냈어요
   두 요청서는 늘 그려 두고 숨김 — 뒤로 가거나 팝업을 닫아도 쓰던 내용이 남음 (이 브라우저에도 임시 저장) */
import { useEffect, useRef, useState } from 'react';
import QuickForm from './QuickForm';
import RequestForm from './RequestForm';
import { Icon, copyText } from './ui';
import { teamsOf } from '@/lib/shared/constants';
import { shareText, requestUrl } from '@/lib/shared/model';

/* 고르는 카드 — 그림(.cz-ic)은 나중에 일러스트로 바꿔 끼울 수 있게 한 칸으로 */
const KINDS = [
  { k: 'quick', ic: 'bolt', name: '간단 요청', sub: '작은 수정이나 교체', ex: ['문구 · 오타 고치기', '배너 · 이미지 바꾸기', 'POP · 가격표 교체', '화면 오류 고치기'], foot: '한 화면이면 끝나요' },
  { k: 'project', ic: 'clipboard', name: '프로젝트 요청', sub: '기획이 필요한 일', ex: ['기획전 · 이벤트 페이지', '상세페이지 · 여러 배너', '새 기능 · 새 페이지 개발'], foot: '한 단계씩 적어요' },
];

function Choose({ has, onPick }) {
  return (
    <div className="cz">
      <h3>어떤 일을 요청할까요?</h3>
      <div className="cz-cards">
        {KINDS.map((c) => (
          <button key={c.k} type="button" className="cz-card" data-kind={c.k} onClick={() => onPick(c.k)}>
            <span className="cz-ic"><Icon name={c.ic} size={34} /></span>
            <b>{c.name}</b>
            <span className="cz-sub">{c.sub}</span>
            <span className="cz-ex">{c.ex.map((x) => <span key={x}>{x}</span>)}</span>
            <span className={'cz-go' + (has[c.k] ? ' has' : '')}>{has[c.k] ? '쓰던 내용 이어서 쓰기' : c.foot}<Icon name="right" size={16} /></span>
          </button>
        ))}
      </div>
      <p className="cz-tip hint-long">{'헷갈리면 ‘간단 요청’으로 보내 주세요.\n담당 팀이 보고 필요한 내용을 물어볼게요.'}</p>
    </div>
  );
}

function Sent({ r, me, toast, onAgain, onOpen }) {
  return (
    <div className="done-card">
      <span className="done-ic"><Icon name="check" size={34} /></span>
      <b>요청을 보냈어요</b>
      <div className="no">{r.no}</div>
      <p className="hint-long">{`${teamsOf(r).join(' · ')} 담당에게 알림이 갔어요.\n담당이 작업을 시작하면 ‘진행’으로 바뀌고 알림이 와요.`}</p>
      <div className="done-acts">
        <button type="button" className="btn" onClick={() => copyText(shareText(r, {}, requestUrl(r.id, me.site || location.origin)), toast, 'Flow 에 올릴 글을 복사했어요. 요청 링크도 들어 있어요.')}>Flow 에 올릴 글 복사</button>
        <button type="button" className="btn" onClick={onAgain}>하나 더 요청하기</button>
        <button type="button" className="btn primary" onClick={() => onOpen(r.id)}>보낸 요청 보기</button>
      </div>
    </div>
  );
}

export default function Compose({ compose, me, roster, rows, rowMap, editing, onClose, onCancelEdit, onEditSaved, onSubmitted, onOpen, toast, onZoom }) {
  const active = !!compose;
  const [mode, setMode] = useState(''); // '' 고르기 · quick · project
  const [back, setBack] = useState(false); // 뒤로 가는 중인지 (화면이 넘어가는 방향)
  const [sent, setSent] = useState(null); // 방금 보낸 요청
  const [seed, setSeed] = useState(null); // 간단 → 프로젝트로 옮겨 쓸 내용
  const [qSeed, setQSeed] = useState(null); // 프로젝트 → 간단으로 넘길 팀
  const [has, setHas] = useState({ quick: false, project: false }); // 쓰던 내용이 있는지
  const boxRef = useRef(null);
  const editKind = editing ? (editing.orig.kind === 'quick' ? 'quick' : 'project') : '';

  /* 열 때마다 고르는 화면부터 (고치기는 그 요청서로 바로) */
  useEffect(() => {
    if (!compose) return;
    setSent(null);
    setBack(false);
    setMode(editKind || compose.mode || '');
    boxRef.current?.focus({ preventScroll: true });
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [compose?.n]);

  const pick = (m) => { setBack(false); setMode(m); };
  const toChoose = () => { setBack(true); setMode(''); };
  const onSent = (r) => { setSent(r); onSubmitted(r); };
  /* 간단 요청에서 'AI: 프로젝트 요청이 더 맞아요' → 프로젝트 요청서로 옮겨 쓰기 */
  const toProject = (v) => { setSeed({ ...v, n: Date.now() }); pick('project'); };
  /* 프로젝트 요청서의 VMD 안내에서 [간단 요청] → 고른 팀을 그대로 가지고 간단 요청으로 */
  const toQuick = (teams) => { setQSeed({ teams, n: Date.now() }); pick('quick'); };
  const setHasOf = (k) => (v) => setHas((c) => (c[k] === v ? c : { ...c, [k]: v }));

  const title = editing ? '요청서 고치기' : mode === 'quick' ? '간단 요청' : mode === 'project' ? '프로젝트 요청' : '업무 요청하기';
  // openN = 팝업을 열 때마다 바뀜(닫으면 없음) — 팀만 골라 두고 닫은 요청서는 새로 열 때 팀을 비움 (12-10)
  const shared = { me, roster, rows, rowMap, onCancelEdit, onEditSaved, onSent, onBack: toChoose, toast, onZoom, openN: compose?.n };
  return (
    <div className={'drawer form-pop' + (mode === 'project' && !sent ? ' is-project' : '')} role="dialog" aria-modal="true" aria-label={editing ? '요청서 고치기' : '업무 요청하기'} tabIndex={-1} ref={boxRef}>
      <div className="dh-bar">
        <b>{title}{editing && <span className="mono">{editing.orig.no}</span>}</b>
        <button type="button" className="btn ghost icon-btn" aria-label="닫기" onClick={onClose}><Icon name="close" size={18} /></button>
      </div>
      {!mode && !sent && <div className={'wz-slot wz-in' + (back ? ' back' : '')}><Choose has={has} onPick={pick} /></div>}
      <div className="wz-slot wz-in" hidden={mode !== 'quick' || !!sent}>
        <QuickForm key={editKind === 'quick' ? editing.id : 'new'} active={active && mode === 'quick' && !sent} editing={editKind === 'quick' ? editing : null} onHas={setHasOf('quick')} onToProject={toProject} seed={qSeed} {...shared} />
      </div>
      <div className="wz-slot wz-in" hidden={mode !== 'project' || !!sent}>
        <RequestForm active={active && mode === 'project' && !sent} editing={editKind === 'project' ? editing : null} seed={seed} onHas={setHasOf('project')} onToQuick={toQuick} {...shared} />
      </div>
      {sent && <div className="wz-slot wz-in"><Sent r={sent} me={me} toast={toast} onAgain={() => { setSent(null); setBack(true); setMode(''); }} onOpen={onOpen} /></div>}
    </div>
  );
}
