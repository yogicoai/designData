'use client';
/* 알림함 (2026-12-01) — 내게 온 알림 · 안 읽은 수. 누르면 그 요청이 열리고 '확인'으로 기록됨 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui';
import { fmtKst } from '@/lib/shared/dates';

export default function NoticeBell({ notices, onOpen, onReadAll }) {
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
  const unread = notices?.unread || 0;
  const items = notices?.items || [];

  return (
    <div className="bell" ref={box}>
      <button type="button" className="bell-btn" aria-label={`알림함${unread ? ` · 안 읽은 알림 ${unread}개` : ''}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="bell" size={20} />
        {unread > 0 && <span className="bell-n mono">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="bell-pop" role="dialog" aria-label="알림함">
          <div className="bell-head">
            <b>알림</b>
            {unread > 0 && <button type="button" className="linkbtn" onClick={() => onReadAll()}>모두 확인</button>}
          </div>
          {items.length ? (
            <ul className="bell-list">
              {items.map((n) => (
                <li key={n.id}>
                  <button type="button" className={n.readAt ? '' : 'new'} onClick={() => { setOpen(false); onOpen(n.rid); }}>
                    <b>{n.title}</b>
                    <span>{n.body}</span>
                    <small>{fmtKst(n.at)}{n.readAt ? ` · ${fmtKst(n.readAt)} 확인` : ''}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="bell-empty">새 알림이 없어요</div>
          )}
          <p className="bell-foot hint-long">{'확인한 알림은 하루가 지나면 여기서 사라져요.\n확인 전인 알림은 30분마다 다시 알려 드려요.'}</p>
        </div>
      )}
    </div>
  );
}
