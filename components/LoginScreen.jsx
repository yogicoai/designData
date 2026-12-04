'use client';
/* 로그인 · 첫 비밀번호 정하기 (2026-12-01)
   첫 화면 소개는 중립적으로(사용자 12-01: '말이 아니라 프로젝트로' 는 싸우자는 것 같음) — 요청부터 완성본까지 한곳에서 */
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client/api';

const STEPS = [
  ['요청', '필요한 작업을 남기고'],
  ['담당', '맡은 사람과 일정을 보고'],
  ['진행', '상태와 수정 사항을 주고받고'],
  ['완성본', '결과물을 한 번에 받아요'],
];

function Brand() {
  return (
    <div className="lg-brand">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="logo" src="/yogibo-logo.png" alt="Yogibo" width={361} height={144} />
      <span className="brand-div" aria-hidden="true" />
      <b>디자인 요청 데스크</b>
    </div>
  );
}

export function PasswordFields({ needCurrent, onDone, submitLabel, onCancel }) {
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const first = useRef(null);
  useEffect(() => { first.current?.focus(); }, []);

  async function submit(e) {
    e.preventDefault();
    if (needCurrent && !cur) { setMsg('지금 비밀번호를 적어 주세요.'); return; }
    if (pw.length < 6) { setMsg('새 비밀번호는 6자 이상으로 정해 주세요.'); return; }
    if (pw !== pw2) { setMsg('새 비밀번호 두 칸이 서로 달라요.'); return; }
    setBusy(true);
    setMsg('');
    try {
      await api('/api/auth/password', { method: 'POST', body: { current: cur, next: pw } });
      onDone();
    } catch (err) {
      setMsg(err?.message || '바꾸지 못했어요. 다시 시도해 주세요.');
      setBusy(false);
    }
  }

  return (
    <form className="lg-form" onSubmit={submit} noValidate>
      {needCurrent && (
        <div className="f"><label htmlFor="pw-cur">지금 비밀번호</label>
          <input ref={first} id="pw-cur" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></div>
      )}
      <div className="f"><label htmlFor="pw-new">새 비밀번호</label>
        <input ref={needCurrent ? undefined : first} id="pw-new" type="password" autoComplete="new-password" placeholder="6자 이상" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
      <div className="f"><label htmlFor="pw-new2">새 비밀번호 한 번 더</label>
        <input id="pw-new2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
      <div className="lg-err" role="alert">{msg}</div>
      <button type="submit" className="btn primary" disabled={busy}>{busy ? '저장 중…' : submitLabel}</button>
      {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>{needCurrent ? '취소' : '다른 계정으로 로그인'}</button>}
    </form>
  );
}

export default function LoginScreen({ mode, me, onLoggedIn, onChanged, onLogout }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => { if (mode === 'login') ref.current?.focus(); }, [mode]);

  async function login(e) {
    e.preventDefault();
    if (!email.trim() || !pw) { setMsg('이메일과 비밀번호를 적어 주세요.'); return; }
    setBusy(true);
    setMsg('');
    try {
      const j = await api('/api/auth/login', { method: 'POST', body: { email: email.trim(), password: pw } });
      setPw('');
      onLoggedIn(j);
    } catch (err) {
      setMsg(err?.message || '로그인하지 못했어요.');
      setBusy(false);
    }
  }

  return (
    <div className="lg-page">
      <div className="lg-card">
        <Brand />
        {mode === 'change' ? (
          <>
            <h2>새 비밀번호를 정해 주세요</h2>
            <p className="lg-sub">{`${me?.label ? `${me.label}님, ` : ''}처음 로그인했어요.\n앞으로 쓸 비밀번호를 정하면 바로 시작해요.`}</p>
            <PasswordFields needCurrent={false} submitLabel="시작하기" onDone={onChanged} onCancel={onLogout} />
          </>
        ) : (
          <>
            <h2>요청부터 완성본까지, 한곳에서</h2>
            <p className="lg-sub">{'디자인 · VMD · 개발 요청을 여기서 주고받아요.\n누가 맡았는지, 어디까지 왔는지 언제든 볼 수 있어요.'}</p>
            <ol className="lg-flow" aria-label="요청이 흘러가는 순서">
              {STEPS.map(([k, v], i) => <li key={k}><span className="n mono">{i + 1}</span><b>{k}</b><small>{v}</small></li>)}
            </ol>
            <form className="lg-form" onSubmit={login} noValidate>
              <div className="f"><label htmlFor="lg-email">이메일</label>
                <input ref={ref} id="lg-email" type="text" inputMode="email" autoComplete="username" placeholder="Flow 에 쓰는 회사 이메일" value={email} onChange={(e) => { setEmail(e.target.value); if (msg) setMsg(''); }} /></div>
              <div className="f"><label htmlFor="lg-pw">비밀번호</label>
                <input id="lg-pw" type="password" autoComplete="current-password" value={pw} onChange={(e) => { setPw(e.target.value); if (msg) setMsg(''); }} /></div>
              <div className="lg-err" role="alert">{msg}</div>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? '확인 중…' : '로그인'}</button>
            </form>
            <p className="lg-help">{'처음이면 안내받은 임시 비밀번호로 들어와 새 비밀번호를 정해요.\n비밀번호를 잊었으면 디자인팀에 초기화를 요청해 주세요.'}</p>
          </>
        )}
      </div>
    </div>
  );
}
