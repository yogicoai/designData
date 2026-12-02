'use client';
/* 오른쪽 위 계정 메뉴 — 내 이름 · 알림 켜기/끄기 · 앱으로 설치 · 비밀번호 바꾸기 · (담당 팀) 계정 관리 · 로그아웃 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui';
import { staffLabel } from '@/lib/shared/users';
import { Avatar } from './FeedView';

const PUSH_TEXT = {
  on: '켜짐 — 창을 닫아 둬도 윈도우 알림으로 와요',
  off: '꺼짐',
  denied: '브라우저에서 차단됨 — 주소창 왼쪽 자물쇠 → 알림 → 허용',
  insecure: 'http 주소라 윈도우 알림은 못 켜요 — 알림은 화면 위 종(알림함)에 모두 쌓여요',
  unsupported: '이 브라우저는 알림을 지원하지 않아요 (크롬·엣지 권장)',
  nokey: '서버 알림 설정 전이에요',
  busy: '바꾸는 중…',
};

export default function AccountMenu({ me, push, onPush, install, onInstall, onPassword, onUsers, onLogout }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const off = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', off);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  const pick = (fn) => () => { setOpen(false); fn(); };
  const pushOn = push === 'on';
  const canToggle = ['on', 'off'].includes(push);

  return (
    <div className="acct" ref={box}>
      <button type="button" className="acct-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Avatar name={me.label} color={me.staff ? '#3FA6D3' : '#8B95A1'} size={40} />
        <span className="acct-nm"><b>{me.label}</b><small>{me.staff ? staffLabel(me.staff) : me.dept}</small></span>
        {push === 'on' && <span className="acct-bell" title="알림 켜짐"><Icon name="bell" size={15} /></span>}
      </button>
      {open && (
        <div className="acct-pop" role="menu">
          <div className="acct-head">
            <b>{me.label}</b>
            <small>{[me.dept, me.email].filter(Boolean).join(' · ')}</small>
            <span className={'acct-role' + (me.staff ? ' staff' : '')}>{me.staff ? `${staffLabel(me.staff)} · 처리 권한` : '요청자'}</span>
          </div>
          <div className="acct-push">
            <div>
              <b><Icon name="bell" size={17} />알림</b>
              <small>{PUSH_TEXT[push] || ''}</small>
            </div>
            <button type="button" role="switch" aria-checked={pushOn} aria-label="알림 켜기" className="switch" disabled={!canToggle} onClick={() => onPush(!pushOn)}><span /></button>
          </div>
          {install !== 'hidden' && (
            <button type="button" role="menuitem" className="acct-item" disabled={install === 'installed'} onClick={pick(onInstall)}>
              <Icon name="install" size={17} />{install === 'installed' ? '앱으로 열려 있어요' : '앱으로 설치 (바탕화면·작업표시줄)'}
            </button>
          )}
          <button type="button" role="menuitem" className="acct-item" onClick={pick(onPassword)}><Icon name="key" size={17} />비밀번호 바꾸기</button>
          {me.isAdmin && <button type="button" role="menuitem" className="acct-item" onClick={pick(onUsers)}><Icon name="team" size={17} />계정 관리</button>}
          <button type="button" role="menuitem" className="acct-item" onClick={pick(onLogout)}><Icon name="logout" size={17} />로그아웃</button>
        </div>
      )}
    </div>
  );
}
