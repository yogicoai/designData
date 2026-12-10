'use client';
import { useEffect, useRef, useState } from 'react';
import { ICONS } from '@/lib/shared/icons';
import { fileActions, dropboxLink } from '@/lib/client/api';
import { SMAP } from '@/lib/shared/constants';

/* 선 아이콘 — 색은 글자색(currentColor)을 따른다 */
export function Icon({ name, size = 20, cls = '' }) {
  return (
    <span
      className={'ico' + (cls ? ' ' + cls : '')}
      dangerouslySetInnerHTML={{ __html: `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] || ''}</svg>` }}
    />
  );
}

export const H4 = ({ ic, children }) => (
  <h4>
    <Icon name={ic} size={18} />
    {children}
  </h4>
);

/* 상태 색 — --c = 바탕 · 테두리 색, --ci = 연한 바탕 위 글자 색 (노랑 · 주황은 따로 정한 진한 색, desk.css --s-*-ink) */
export const stageVars = (k) => ({ '--c': `var(--s-${k})`, '--ci': `var(--s-${k}-ink)` });

/* 상태 이름표 — 아이콘 + 이름. s = 화면 상태(요청 · 진행 · 검토 · 완료 · 보류/취소/철회, lib/shared/model.js stageOf) */
export function Chip({ s }) {
  const st = SMAP[s] || SMAP.withdrawn;
  return <span className="chip" style={stageVars(st.k)}><Icon name={st.icon} size={13} />{st.label}</span>;
}

/* 작은 표시(촉박 · 간단 · 수정 요청 …) — 아이콘 + 글자 (12-04 피드백: 글자만 있던 걸 아이콘과 같이) */
export const Tag = ({ ic, cls = '', title, children }) => (
  <span className={'flag' + (cls ? ' ' + cls : '')} title={title}><Icon name={ic} size={13} />{children}</span>
);

export function Toast({ msg }) {
  return <div className="toast" hidden={!msg}>{msg}</div>;
}

export function AlertBox({ title, msg, onClose }) {
  const okRef = useRef(null);
  useEffect(() => {
    okRef.current?.focus();
    const esc = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); onClose(); }
    };
    document.addEventListener('keydown', esc, true);
    return () => document.removeEventListener('keydown', esc, true);
  }, [onClose]);
  return (
    <div className="modal-bg" role="alertdialog" aria-modal="true" aria-label={title}>
      <div className="modal">
        <b>{title}</b>
        <p>{msg}</p>
        <button type="button" className="btn primary" ref={okRef} onClick={onClose}>확인</button>
      </div>
    </div>
  );
}

/* 이미지 크게 보기 — 앱이 저장한 이미지면 아래에 다운로드(원본) · 드롭박스 링크 복사
   list(같이 보는 이미지들)가 있으면 ‹ › 버튼 · 좌우 화살표 키로 넘겨 봄 (12-10 — 시안이 여러 장일 때) */
export function Lightbox({ src, list, onNav, onClose, toast }) {
  const [link, setLink] = useState({ src: '', url: '', busy: false });
  const at = src && list ? list.indexOf(src) : -1;
  const many = at >= 0 && list.length > 1 && !!onNav;
  const step = (d) => onNav(list[(at + d + list.length) % list.length]);
  useEffect(() => {
    if (!many) return undefined;
    const onKey = (e) => { if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
  if (!src) return null;
  const act = fileActions(src);
  const shown = link.src === src ? link : { url: '', busy: false };
  async function copyLink() {
    if (shown.url) return copyText(shown.url, toast, '드롭박스 링크를 복사했어요.');
    setLink({ src, url: '', busy: true });
    try {
      const j = await dropboxLink(act);
      setLink({ src, url: j.url, busy: false });
      const who = j.visibility === 'team_only' ? ' 회사 드롭박스 계정으로 열 수 있어요.' : j.visibility === 'public' ? ' 링크가 있으면 누구나 볼 수 있어요.' : '';
      await copyText(j.url, toast, '드롭박스 링크를 복사했어요.' + who);
    } catch (e) {
      setLink({ src, url: '', busy: false });
      toast(e?.message || '링크를 만들지 못했어요.');
    }
  }
  return (
    <div className="lightbox" role="dialog" aria-label="이미지 크게 보기" onClick={onClose}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="크게 본 이미지" />
      {many && (
        <>
          <button type="button" className="lb-nav prev" aria-label="이전 이미지" onClick={(e) => { e.stopPropagation(); step(-1); }}><Icon name="left" size={26} /></button>
          <button type="button" className="lb-nav next" aria-label="다음 이미지" onClick={(e) => { e.stopPropagation(); step(1); }}><Icon name="right" size={26} /></button>
          <span className="lb-count mono" onClick={(e) => e.stopPropagation()}>{`${at + 1} / ${list.length}`}</span>
        </>
      )}
      {act && (
        <div className="lb-bar" onClick={(e) => e.stopPropagation()}>
          <a className="btn sm" href={act.dl}><Icon name="download" size={16} />다운로드</a>
          <button type="button" className="btn sm" disabled={shown.busy} onClick={copyLink}><Icon name="link" size={16} />{shown.busy ? '링크 만드는 중…' : '드롭박스 링크 복사'}</button>
          <button type="button" className="btn sm ghost" onClick={onClose}>닫기</button>
          {shown.url && <input className="lb-url" readOnly value={shown.url} aria-label="드롭박스 링크" onFocus={(e) => e.target.select()} />}
        </div>
      )}
    </div>
  );
}

/* 레퍼런스 썸네일용 이미지 — 못 불러오면 안내 문구로 */
export function RefImg({ src, onZoom }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt="레퍼런스 이미지"
      loading="lazy"
      onClick={() => onZoom?.(src)}
      onError={(e) => {
        const s = document.createElement('span');
        s.className = 'miss';
        s.textContent = '이미지를 불러올 수 없어요';
        e.currentTarget.replaceWith(s);
      }}
    />
  );
}

/* 클립보드 복사 (막혀 있으면 예전 방식으로 한 번 더) */
export async function copyText(txt, toast, done = '복사했어요. Flow 게시물이나 댓글에 붙여 넣어 주세요.') {
  try {
    await navigator.clipboard.writeText(txt);
    toast(done);
    return;
  } catch {}
  const ta = document.createElement('textarea');
  ta.value = txt;
  ta.style.cssText = 'position:fixed;left:-9999px;top:0';
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  ta.remove();
  toast(ok ? done : '자동 복사가 막혀 있어요. 브라우저 권한을 확인해 주세요.');
}
