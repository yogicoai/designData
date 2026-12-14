'use client';
/* 계정 관리 (담당 팀만, 2026-12-01) — 본사 직원 계정 겸 요청자 명단.
   새로 넣은 사람은 임시 비밀번호로 만들어지고, 첫 로그인 때 새 비밀번호를 정한다.
   담당 팀(디자인·VMD·개발)을 고르면 그 팀 요청의 처리 권한과 '새 요청·수정 요청' 알림을 받는다. */
import { useMemo, useState } from 'react';
import { api } from '@/lib/client/api';
import { Icon } from './ui';
import { DEPTS } from '@/lib/shared/constants';
import { STAFF_TEAMS, MASTER, EMAIL_RE, normEmail } from '@/lib/shared/users';
import { fmtKst } from '@/lib/shared/dates';

let seq = 0;
const key = () => 'n' + ++seq;
const LINE_RE = /^(\S+)\s+(\S+?)\s*\(\s*(.+?)\s*\)\s*(\S+@\S+)?\s*(디자인|VMD|개발|전체)?\s*$/;

function statusOf(p) {
  if (p.removed) return { t: '저장하면 지워져요', c: 'warn' };
  if (!p.id) return { t: '새 계정 — 저장하면 임시 비밀번호로 만들어져요', c: 'new' };
  if (!p.email) return { t: '이메일이 없어 로그인할 수 없어요', c: 'warn' };
  if (p.tmp) return { t: p.lastLoginAt ? '비밀번호 초기화됨 — 다음 로그인 때 새로 정함' : '첫 로그인 전', c: 'new' };
  return { t: p.lastLoginAt ? `사용 중 · 마지막 로그인 ${fmtKst(p.lastLoginAt)}` : '사용 중', c: 'ok' };
}

export default function UsersEditor({ roster, me, onClose, onSaved, toast }) {
  const [rows, setRows] = useState(() => roster.map((p) => ({ ...p, dept: p.team, _k: p.id })));
  const [q, setQ] = useState('');
  const [bulk, setBulk] = useState(null); // 붙여 넣기 칸 내용 (null = 닫힘)
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [armed, setArmed] = useState(''); // 초기화 두 번 눌러 확정
  const temp = me.tempPw || '1234';

  const set = (k, patch) => { setRows((cur) => cur.map((x) => (x._k === k ? { ...x, ...patch } : x))); setMsg(''); };
  const add = () => {
    const k = key();
    setRows((cur) => [...cur, { _k: k, id: '', name: '', title: '', dept: '', email: '', staff: '' }]);
    setTimeout(() => document.getElementById('u-name-' + k)?.focus(), 0);
  };

  /* [대시보드와 맞추기] — 대시보드 직원 명단(이름 · 직급 · 부서)을 같은 이메일 줄에 채우고, 없는 사람은 새 줄로. 저장은 [저장]을 눌러야 */
  const [syncing, setSyncing] = useState(false);
  async function fromDash() {
    setSyncing(true); setMsg('');
    try {
      const j = await api('/api/users/dash');
      const next = [...rows];
      let added = 0, updated = 0;
      const odd = [];
      const seen = new Set();
      for (const a of j.accounts || []) {
        const em = normEmail(a.id); if (!em) continue;
        seen.add(em);
        const dept = DEPTS.includes(a.dept) ? a.dept : '';
        if (a.dept && !dept) odd.push(`${a.name || em}(${a.dept})`);
        const i = next.findIndex((x) => normEmail(x.email) === em);
        if (i >= 0) {
          const cur = next[i];
          const patch = { ...(a.name && a.name !== cur.name ? { name: a.name } : {}), ...(a.title && a.title !== cur.title ? { title: a.title } : {}), ...(dept && dept !== cur.dept ? { dept } : {}) };
          if (Object.keys(patch).length) { next[i] = { ...cur, ...patch }; updated++; }
        } else if (a.active) {
          next.push({ _k: key(), id: '', name: a.name, title: a.title, dept, email: em, staff: '' }); added++;
        }
      }
      const notIn = next.filter((x) => x.id && x.email && EMAIL_RE.test(x.email) && x.email.includes('@') && !seen.has(normEmail(x.email))).map((x) => x.name);
      setRows(next);
      const lines = [`대시보드 ${(j.accounts || []).length}명과 맞췄어요 — ${updated}명 고침 · ${added}명 추가.`];
      if (odd.length) lines.push(`부서 이름이 데스크 부서와 달라 부서는 그대로 둔 사람: ${odd.join(', ')}`);
      if (notIn.length) lines.push(`데스크에만 있고 대시보드엔 없는 사람: ${notIn.join(', ')}`);
      lines.push('아래 [저장]을 눌러야 반영돼요.');
      setMsg(lines.join('\n'));
    } catch (e) {
      setMsg(e?.message || '대시보드 명단을 읽지 못했어요.');
    } finally { setSyncing(false); }
  }

  function applyBulk() {
    const bad = [];
    let added = 0, updated = 0;
    const next = [...rows];
    for (const line of (bulk || '').split('\n').map((l) => l.trim()).filter(Boolean)) {
      const m = line.match(LINE_RE);
      if (!m || !DEPTS.includes(m[3])) { bad.push(line); continue; }
      const [, name, title, dept, email = '', staff = ''] = m;
      const em = normEmail(email);
      const i = next.findIndex((x) => (em && normEmail(x.email) === em) || (x.name === name && x.title === title && x.dept === dept));
      if (i >= 0) { next[i] = { ...next[i], name, title, dept, ...(em ? { email: em } : {}), ...(staff ? { staff } : {}), removed: false }; updated++; }
      else { next.push({ _k: key(), id: '', name, title, dept, email: em, staff }); added++; }
    }
    setRows(next);
    if (bad.length) setMsg(`형식이 맞지 않는 줄은 넣지 않았어요: ${bad.slice(0, 3).join(' / ')}${bad.length > 3 ? ' …' : ''}`);
    else setBulk(null);
    toast(`${added}명 추가 · ${updated}명 고침 — 아래 ‘저장’을 눌러야 반영돼요.`);
  }

  async function reset(p) {
    if (armed !== p._k) { setArmed(p._k); return; }
    setArmed('');
    try {
      await api(`/api/users/${p.id}/reset`, { method: 'POST' });
      set(p._k, { tmp: true });
      toast(`${p.name} ${p.title}의 비밀번호를 임시 비밀번호(${temp})로 초기화했어요.`);
    } catch (e) { toast(e?.message || '초기화하지 못했어요.'); }
  }

  async function save() {
    const people = rows.filter((x) => !x.removed).map((x) => ({ id: x.id, name: x.name.trim(), title: x.title.trim(), dept: x.dept, email: normEmail(x.email), staff: x.staff }));
    const badRow = people.findIndex((p) => !p.name || !p.title || !DEPTS.includes(p.dept) || (p.email && !EMAIL_RE.test(p.email)));
    if (badRow >= 0) {
      const p = people[badRow];
      setMsg(`${badRow + 1}번째 줄${p.name ? `(${p.name})` : ''}: ${!p.name || !p.title ? '이름과 직급을 적어 주세요.' : !DEPTS.includes(p.dept) ? '부서를 골라 주세요.' : '이메일(아이디) 형식이 맞지 않아요.'}`);
      return;
    }
    setSaving(true);
    try {
      const j = await api('/api/users', { method: 'PUT', body: { people } });
      toast(`계정 명단을 저장했어요.${j.added ? ` 새 계정 ${j.added}개는 임시 비밀번호(${temp})로 로그인해요.` : ''}${j.removed ? ` ${j.removed}명을 지웠어요.` : ''}`);
      onSaved();
      onClose();
    } catch (e) {
      setMsg(e?.message || '저장하지 못했어요.');
      setSaving(false);
    }
  }

  const ql = q.trim().toLowerCase();
  const shown = useMemo(() => rows.filter((x) => !ql || [x.name, x.title, x.dept, x.email, x.staff].join(' ').toLowerCase().includes(ql)), [rows, ql]);
  const nLogin = rows.filter((x) => x.id && x.email && !x.tmp).length;

  return (
    <aside className="drawer wide" role="dialog" aria-modal="true" aria-labelledby="d-title">
      <div className="dh-bar">
        <b id="d-title">계정 관리</b>
        <button type="button" className="btn ghost icon-btn" aria-label="닫기" onClick={onClose}><Icon name="close" size={18} /></button>
      </div>
      <div className="drawer-head">
        <div className="dh-meta u-intro">
          <span className="hint-long">본사 직원 계정이자 요청서의 요청자 명단이에요.</span>
          <span className="hint-long">이메일은 Flow 에 쓰는 주소로 넣어 주세요.</span>
          <span className="hint-long">새로 넣거나 초기화한 사람은 임시 비밀번호 <b className="mono">{temp}</b> 로 들어와 새 비밀번호를 정해요.</span>
          <span className="hint-long">담당 팀을 고른 사람은 그 팀 요청을 처리하고, 새 요청 · 수정 요청 알림을 받아요.</span>
          <span className="u-count">{`전체 ${rows.filter((x) => !x.removed).length}명 · 로그인해서 쓰는 중 ${nLogin}명`}</span>
        </div>
      </div>
      <div className="dsec">
        <div className="u-tools">
          <input type="text" placeholder="이름 · 부서 · 이메일 검색" aria-label="계정 검색" value={q} onChange={(e) => setQ(e.target.value)} />
          {me?.dash && <button type="button" className="btn sm" onClick={fromDash} disabled={syncing}>{syncing ? '읽는 중…' : '대시보드와 맞추기'}</button>}
          <button type="button" className="btn sm" onClick={add}>사람 추가</button>
          <button type="button" className="btn sm" onClick={() => setBulk(bulk === null ? '' : null)}>{bulk === null ? '여러 명 붙여 넣기' : '붙여 넣기 닫기'}</button>
        </div>
        {bulk !== null && (
          <div className="u-bulk">
            <label htmlFor="u-bulk">한 줄에 한 명 · <span className="mono">이름 직급 (부서) 이메일 [담당 팀]</span></label>
            <textarea id="u-bulk" value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'예)\n김바르미 과장 (온라인고객지원팀) barmi@yogibo.kr\n이승환 대리 (마케팅디자인) sh@yogibo.kr 개발'} />
            <span className="hint">{`이미 있는 사람(같은 이메일이나 같은 이름 · 직급 · 부서)은 이메일 · 담당 팀만 채워져요.\n부서: ${DEPTS.join(' · ')}`}</span>
            <div><button type="button" className="btn sm primary" onClick={applyBulk}>목록에 넣기</button></div>
          </div>
        )}
        <div className="u-list">
          <div className="u-row head"><span>이름</span><span>직급</span><span>부서</span><span>이메일 (로그인 아이디)</span><span>담당 팀</span><span /></div>
          {shown.map((p) => {
            const st = statusOf(p);
            const self = p.id === me.uid;
            return (
              <div key={p._k} className={'u-row' + (p.removed ? ' removed' : '')}>
                <input id={'u-name-' + p._k} type="text" aria-label="이름" value={p.name} disabled={p.removed} onChange={(e) => set(p._k, { name: e.target.value })} />
                <input type="text" aria-label="직급" value={p.title} disabled={p.removed} onChange={(e) => set(p._k, { title: e.target.value })} />
                <select aria-label="부서" value={p.dept} disabled={p.removed} onChange={(e) => set(p._k, { dept: e.target.value })}>
                  <option value="">부서</option>
                  {DEPTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <input type="text" inputMode="email" aria-label="이메일" placeholder="이메일" value={p.email || ''} disabled={p.removed} onChange={(e) => set(p._k, { email: e.target.value })} />
                <select aria-label="담당 팀" value={p.staff || ''} disabled={p.removed || self} onChange={(e) => set(p._k, { staff: e.target.value })}>
                  <option value="">요청자</option>
                  {STAFF_TEAMS.map((t) => <option key={t} value={t}>{t} 담당</option>)}
                  <option value={MASTER}>전체 (마스터)</option>
                </select>
                <span className="u-act">
                  {p.id && !p.removed && p.email && !me?.dash && (
                    <button type="button" className="linkbtn" onClick={() => reset(p)} disabled={self} title={self ? '내 비밀번호는 계정 메뉴에서 바꿔요' : ''}>
                      {armed === p._k ? '한 번 더 누르면 초기화' : '비밀번호 초기화'}
                    </button>
                  )}
                  <button type="button" className="linkbtn dim" disabled={self} onClick={() => set(p._k, { removed: !p.removed })}>{p.removed ? '되살리기' : '빼기'}</button>
                </span>
                <span className={'u-st ' + st.c}>{self ? '나 · ' : ''}{st.t}</span>
              </div>
            );
          })}
          {!shown.length && <div className="hint" style={{ padding: '16px 4px' }}>{rows.length ? '검색에 맞는 사람이 없어요.' : '아직 계정이 없어요.\n‘사람 추가’나 ‘여러 명 붙여 넣기’로 넣어 주세요.'}</div>}
        </div>
        {msg && <div className="hint" style={{ color: 'var(--warn)', marginTop: 10 }}>{msg}</div>}
      </div>
      <div className="actions">
        <button type="button" className="btn primary" disabled={saving} onClick={save}>{saving ? '저장 중…' : '저장'}</button>
        <button type="button" className="btn ghost" onClick={onClose}>취소</button>
      </div>
    </aside>
  );
}
