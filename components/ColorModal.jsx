'use client';
/* 일정표 색 (12-07, 담당 팀만 — 계정 메뉴 · 일정표 범례 옆 [색 바꾸기])
   사용자: "디자인팀은 각자 본인의 대표 컬러 — 내가 지정해 주는 게 아니라 본인 일정에 맞게 · 나머지는 팀별로 우리 쪽에서 넣을 수 있게"
   ① 내 대표 색: 내가 담당인 요청의 일정표 막대 · 담당자 칩(마스터는 없음, 12-08). 안 고르면 팀 색 — 이름 동그라미는 12-08 부터 모두 회색 ② 팀 색: 디자인 · VMD · 개발 (담당 팀 누구나)
   누르면 바로 저장. 다른 사람이 고른 색 · 다른 팀 색은 못 고름(누가 쓰는지 표시). X · Esc 로 닫힘(쓰는 칸이 없어서 Esc 도 됨), 배경으론 안 닫힘 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui';
import { api } from '@/lib/client/api';
import { TEAMS, teamColor } from '@/lib/shared/constants';
import { PALETTE, colorName, ownsColor, blockForPerson, blockForTeam } from '@/lib/shared/colors';
import { josa } from '@/lib/shared/josa';

function Swatches({ label, value, blockOf, onPick, busy, small }) {
  return (
    <div className={'cl-sws' + (small ? ' sm' : '')} role="radiogroup" aria-label={label}>
      {PALETTE.map(({ c, n }) => {
        const b = value === c ? null : blockOf(c);
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value === c}
            aria-label={`${n}${b ? ` — ${b.why}` : ''}`}
            title={b ? b.why : n}
            className="cl-sw"
            style={{ '--c': c }}
            disabled={!!b}
            aria-busy={!!busy}
            onClick={() => !busy && value !== c && onPick(c)}
          >
            <i>{value === c && <Icon name="check" size={small ? 14 : 16} />}</i>
            <span>{n}</span>
            {b && <small>{b.short}</small>}
          </button>
        );
      })}
    </div>
  );
}

export default function ColorModal({ me, roster, onClose, onSaved, toast }) {
  const [busy, setBusy] = useState('');
  const [openTeam, setOpenTeam] = useState(''); // 팀 색은 [바꾸기] 를 누른 팀만 16색을 펼침
  const box = useRef(null);
  useEffect(() => {
    box.current?.focus();
    const on = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [onClose]);

  const teams = Object.fromEntries(TEAMS.map((t) => [t.k, teamColor(t.k)])); // 지금 팀 색 (바꾼 값 또는 기본 색)
  const people = roster.map((p) => ({ id: p.id, name: p.name, title: p.title, staff: p.staff, color: p.color || '' }));
  const mineP = roster.find((p) => p.id === me.uid);
  const mine = mineP?.color || '';
  const myTeam = me.staff && me.staff !== '전체' ? me.staff : '';
  const shown = mine || (myTeam ? teamColor(myTeam) : '#3FA6D3');

  async function save(key, body, msg) {
    setBusy(key);
    try {
      await api('/api/colors', { method: 'PUT', body });
      await onSaved();
      toast(msg);
    } catch (e) {
      toast(e?.message || '색을 바꾸지 못했어요.');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="modal-bg">
      <div className="cl-box" role="dialog" aria-modal="true" aria-labelledby="cl-t" tabIndex={-1} ref={box}>
        <div className="cl-head">
          <b id="cl-t"><Icon name="palette" size={20} />일정표 색</b>
          <button type="button" className="btn ghost icon-btn" aria-label="닫기" onClick={onClose}><Icon name="close" size={18} /></button>
        </div>
        <p className="cl-lead hint-long">{'일정표 막대와 담당자 표시에 쓰는 색이에요.\n같은 팀끼리 서로 다른 색을 고르면 일정표에서 누구 일정인지 나뉘어 보여요.'}</p>

        {ownsColor(me.staff) && ( /* 마스터는 대표 색 없이 팀 색만 (12-08) */
        <section className="cl-sec" aria-labelledby="cl-mine">
          <h3 id="cl-mine">내 대표 색 <small>{`${me.label || ''}${myTeam ? ` · ${myTeam}` : ''}`}</small></h3>
          <div className="cl-prev" style={{ '--c': shown }} aria-hidden="true">
            <span className="t">내가 맡은 요청은 이렇게 보여요</span>
            <span className="who">{mineP?.name || me.name || '나'}</span>
          </div>
          <Swatches
            label="내 대표 색"
            value={mine}
            busy={busy}
            blockOf={(c) => blockForPerson(c, { id: me.uid, staff: me.staff }, teams, people)}
            onPick={(c) => save('mine', { mine: c }, `내 대표 색을 ${josa(colorName(c), '로')} 바꿨어요.`)}
          />
          <div className="cl-row">
            <button type="button" className="btn sm" aria-pressed={!mine} disabled={!mine || !!busy} onClick={() => save('mine', { mine: '' }, '팀 색으로 되돌렸어요.')}>
              {!mine && <Icon name="check" size={15} />}{myTeam ? `팀 색 그대로 (${myTeam} · ${colorName(teamColor(myTeam)) || '기본'})` : '고르지 않음'}
            </button>
          </div>
        </section>
        )}

        <section className="cl-sec" aria-labelledby="cl-team">
          <h3 id="cl-team">팀 색 <small>대표 색을 고르지 않은 사람 · 팀 표시에 써요. 담당 팀 누구나 바꿀 수 있어요.</small></h3>
          <div className="cl-teams">
            {TEAMS.map((t) => {
              const cur = teams[t.k];
              const isDefault = cur === t.color;
              const open = openTeam === t.k;
              return (
                <div key={t.k} className="cl-team">
                  <span className="cl-tn"><i className="tdot" style={{ '--c': cur }} />{t.k}<small>{`${colorName(cur)}${isDefault ? ' · 기본' : ''}`}</small></span>
                  <button type="button" className="btn ghost sm" disabled={isDefault || !!busy} onClick={() => save('t' + t.k, { team: t.k, color: '' }, `${t.k} 팀 색을 기본 색으로 되돌렸어요.`)}>기본으로</button>
                  <button type="button" className="btn sm" aria-expanded={open} onClick={() => setOpenTeam(open ? '' : t.k)}>{open ? '접기' : '바꾸기'}</button>
                  {open && (
                    <Swatches
                      small
                      label={`${t.k} 팀 색`}
                      value={cur}
                      busy={busy}
                      blockOf={(c) => blockForTeam(t.k, c, teams, people)}
                      onPick={(c) => save('t' + t.k, { team: t.k, color: c }, `${t.k} 팀 색을 ${josa(colorName(c), '로')} 바꿨어요.`)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
