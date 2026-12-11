'use client';
/* 리포트 (2026-12-02) — 담당 팀(디자인 · VMD · 개발) · 마스터 · 임원만. 헤더 종 옆 [리포트] → #report
   사용자: "A 프로젝트 요청 며칠 · 디자인 완료 며칠 · 수정 요청 며칠 — 누가 실제 라이브 기준 며칠 전에 전달했는지 정확한 데이터가 남아야"
           "프로젝트 기준으로 며칠에 업무 요청을 했고, 받아서 디자인 완료까지 처리 기간이 나오는 방식"
           "제안서는 Claude · PPT · 피그마 URL · txt 문서로 정리된 업무 지시가 들어갔는지도 관리자 단에서"
   - D-N = 그 일이 있던 날 기준 라이브(희망일)까지 남은 영업일 · 기간은 모두 영업일(주말 뺌)
   - 기다린 시간 나눔(lib/server/report.js): 접수 · 수정 요청 뒤 = 담당 팀 작업 / 시안 · 완료 보고 · 수정 반영 뒤 = 요청자 확인 · 회신
   - 문구는 중립적으로 — 날짜 · 기간만 보여 주고 평가하는 말은 쓰지 않음
   - 요청서 수정(12-10): 고친 날 · 누가 · 어느 칸 · D-N, 작업 시작 · 첫 시안 뒤에 고친 횟수,
     '최종 기획' = 요청자 본인이 기획 내용(일정 칸 말고)을 마지막으로 고친 날 (lib/server/report.js edits · plan)
   - 12-10 더함: 최종 기획 뒤 첫 시안 · '최종 기획 → 시안' 영업일(요청별 표 · 날짜별 기록 맨 위 요약 · CSV) · 부서별 작업 기간에 '최종 기획부터'
     · 수정 요청이 온 때에 '요청서 수정' · '요청서에서 고친 칸'(작업 시작 뒤 / 전) · '최종 기획이 정해진 때'. 파랑 = 기준, 보라 = 요청서 수정 · 최종 기획
   - 차트: 막대 20px · 끝만 4px 둥글게 · 쌓은 막대 사이 2px · 두 계열이면 범례 · 줄 전체에 마우스(또는 Tab) → 값 풍선 · 아래 표로 같은 값 */
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from './ui';
import { api } from '@/lib/client/api';
import { fmt, fmtKst } from '@/lib/shared/dates';
import { DEPTS, TEAMS, SMAP, LEAD } from '@/lib/shared/constants';
import { leadOf } from '@/lib/shared/forms';
/* 기본 작업 기간보다 짧게 들어온 요청 — 팀 양식마다(VMD 프로젝트 10영업일, 그 밖엔 5 — 12-11) */
const isShort = (x) => x.lead != null && x.lead < leadOf(x);
const LEAD_NOTE = '기본 작업 기간 = 영업일 5일 (VMD 프로젝트 요청은 10일)';
import { catLabel } from '@/lib/shared/posts';
import { revLabel } from '@/lib/shared/revs';

const C_STAFF = '#3FA6D3'; // 담당 팀 작업 (팔레트 검사 통과 — 글자는 늘 글자색, 색은 막대에만)
const C_REQ = '#6B5BB5'; // 요청자 확인 · 회신 (12-04: 주황은 경고 색이라 보라로 — 팔레트 검사 통과)
const C_ONE = '#3FA6D3'; // 계열 하나짜리 막대
const C_EDIT = '#6B5BB5'; // 요청서 수정 · 최종 기획 (파랑과 ΔE 19.8 · 색약 흉내 16 이상)
const C_EDIT_SOFT = '#A498DB'; // 작업 시작 전에 고친 것 (보라와 ΔE 18.9 · 흰 바탕 대비 2.6 — 막대 끝 숫자 · 풍선 · 표로 값을 같이)
const bd = (n) => (n == null ? '—' : n < 0 ? '라이브 후' : `${n}영업일`);
const actsText = (a) => [['add', '추가'], ['edit', '수정'], ['del', '삭제']].filter(([k]) => a?.[k]).map(([k, l]) => `${l} ${a[k]}`).join(' · ');
/* 요청 하나에서 요청자가 고친 칸 — '프로모션 쿠폰 2 · 유의사항 1' (CSV) */
const fieldsText = (x) => { const m = new Map(); for (const e of x.edits.filter((v) => v.own)) for (const c of e.fields || []) m.set(c.label, (m.get(c.label) || 0) + 1); return [...m].map(([l, n]) => `${l} ${n}`).join(' · '); };

const dayOf = (iso) => (iso ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)) : '');
const md = (v) => (v ? fmt(v.length > 10 ? dayOf(v) : v) : '—');
const dl = (n) => (n == null ? '' : n > 0 ? `D-${n}` : n === 0 ? 'D-day' : '라이브 후');
/* 표 칸 안에서 'D-1'이 'D-' / '1'로 끊기지 않게 (12-10) — 날짜와 D-N 사이에서는 줄이 바뀔 수 있음 */
const Dn = (n) => (n == null ? null : <span className="rp-nw">{dl(n)}</span>);
const avg = (list) => { const v = list.filter((x) => x != null && x >= 0); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
const one = (v) => (v == null ? '—' : String(Math.round(v * 10) / 10));
const STATUS_LABEL = (s) => SMAP[s]?.label || (s === 'withdrawn' ? '철회' : '');
/* 요청자 본인이 고친 요청서 수정만 (담당 팀이 대신 고친 건 날짜별 기록에만) */
const ownEdits = (x) => x.edits.filter((e) => e.own);

const PERIODS = [
  { k: 'm0', label: '이번 달' },
  { k: 'm1', label: '지난달' },
  { k: 'm3', label: '최근 3달' },
  { k: 'y', label: '올해' },
  { k: 'all', label: '전체 기간' },
];
const ymd1 = (y, m) => { const d = new Date(y, m - 1, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; };
function rangeOf(k, today) {
  const [y, m] = today.split('-').map(Number);
  if (k === 'm0') return [ymd1(y, m), '9999'];
  if (k === 'm1') return [ymd1(y, m - 1), ymd1(y, m)];
  if (k === 'm3') return [ymd1(y, m - 2), '9999'];
  if (k === 'y') return [`${y}-01-01`, '9999'];
  return ['', '9999'];
}

/* 수정 요청이 온 때 — 라이브까지 남은 영업일 묶음 */
const BUCKETS = [
  { label: 'D-10 이전', ok: (n) => n >= 10 },
  { label: 'D-5 ~ D-9', ok: (n) => n >= 5 && n < 10 },
  { label: 'D-3 ~ D-4', ok: (n) => n >= 3 && n < 5 },
  { label: 'D-1 ~ D-2', ok: (n) => n >= 1 && n < 3 },
  { label: 'D-day · 라이브 후', ok: (n) => n <= 0 },
];

const BRIEF_LABEL = { doc: '문서 · 링크', text: '글 · 이미지', none: '자료 없음' };

export default function ReportView({ onOpen }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [period, setPeriod] = useState('m3');
  const [team, setTeam] = useState('');
  const [dept, setDept] = useState('');
  const [kind, setKind] = useState('');
  const [dropped, setDropped] = useState(false);
  const [openRow, setOpenRow] = useState('');
  const [tip, setTip] = useState(null);

  const load = useCallback(async () => {
    setBusy(true);
    try { setData(await api('/api/report')); setErr(''); } catch (e) { setErr(e?.message || '리포트를 불러오지 못했어요.'); } finally { setBusy(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const off = () => setTip(null); window.addEventListener('scroll', off, { passive: true }); return () => window.removeEventListener('scroll', off); }, []);

  const today = data?.today || dayOf(new Date().toISOString());
  const all = useMemo(() => data?.items || [], [data]);
  const deptList = useMemo(() => [...DEPTS, ...[...new Set(all.map((x) => x.dept).filter((d) => d && !DEPTS.includes(d)))]], [all]);
  const list = useMemo(() => {
    const [from, to] = rangeOf(period, today);
    return all
      .filter((x) => (x.requestDate || '') >= from && (x.requestDate || '') < to)
      .filter((x) => !team || x.teams.includes(team))
      .filter((x) => !dept || x.dept === dept)
      .filter((x) => !kind || x.kind === kind)
      .filter((x) => dropped || !['withdrawn', 'cancel'].includes(x.s))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [all, period, team, dept, kind, dropped, today]);

  /* 숫자 타일 */
  const revsAll = list.flatMap((x) => x.revs);
  const st = {
    n: list.length,
    open: list.filter((x) => ['review', 'progress', 'hold'].includes(x.s)).length,
    done: list.filter((x) => x.s === 'done').length,
    lead: avg(list.map((x) => x.lead)),
    short: list.filter(isShort).length,
    first: avg(list.map((x) => x.first?.days)),
    firstLeft: avg(list.map((x) => x.first?.left)),
    revs: revsAll.length,
    lateRevs: revsAll.filter((p) => p.left != null && p.left < 3).length,
    wait: list.filter((x) => x.wait),
    edits: list.reduce((s, x) => s + ownEdits(x).length, 0),
    editsLate: list.reduce((s, x) => s + ownEdits(x).filter((e) => e.afterStart).length, 0),
    planLeft: avg(list.map((x) => x.plan.left)),
    planSent: avg(list.map((x) => x.plan.sent?.days)),
  };

  /* 부서별 */
  const byDept = deptList.map((d) => {
    const xs = list.filter((x) => x.dept === d);
    return { label: d, n: xs.length, staff: avg(xs.map((x) => x.turns.staff)) || 0, req: avg(xs.map((x) => x.turns.req)) || 0, lead: avg(xs.map((x) => x.lead)), short: xs.filter(isShort).length, revs: xs.reduce((s, x) => s + x.revs.length, 0), edits: xs.reduce((s, x) => s + ownEdits(x).length, 0), editsLate: xs.reduce((s, x) => s + ownEdits(x).filter((e) => e.afterStart).length, 0), planLeft: avg(xs.map((x) => x.plan.left)), planSent: avg(xs.map((x) => x.plan.sent?.days)) };
  }).filter((g) => g.n);
  const maxTurn = Math.max(1, ...byDept.map((g) => g.staff + g.req));
  const maxLead = Math.max(LEAD + 1, ...byDept.map((g) => Math.max(g.lead || 0, g.planLeft || 0)));
  const editsAll = list.flatMap((x) => ownEdits(x)); // 요청자 본인이 고친 요청서 수정
  const buckets = BUCKETS.map((b) => ({ label: b.label, n: revsAll.filter((p) => p.left != null && b.ok(p.left)).length, e: editsAll.filter((p) => p.left != null && b.ok(p.left)).length }));
  const noLeft = revsAll.filter((p) => p.left == null).length + editsAll.filter((p) => p.left == null).length;
  const maxBucket = Math.max(1, ...buckets.map((b) => Math.max(b.n, b.e)));
  /* 최종 기획이 정해진 때 — 요청마다 (요청서를 안 고쳤으면 요청일) */
  const planBuckets = BUCKETS.map((b) => { const xs = list.filter((x) => x.plan.left != null && b.ok(x.plan.left)); return { label: b.label, n: xs.length, e: xs.filter((x) => x.plan.edited).length }; });
  const planNoLeft = list.filter((x) => x.plan.left == null).length;
  const maxPlan = Math.max(1, ...planBuckets.map((b) => b.n));

  /* 요청자별 */
  const people = useMemo(() => {
    const m = new Map();
    for (const x of list) {
      const k = `${x.dept}|${x.name}`;
      if (!m.has(k)) m.set(k, { dept: x.dept, name: x.name, xs: [] });
      m.get(k).xs.push(x);
    }
    return [...m.values()].map((p) => {
      const revs = p.xs.flatMap((x) => x.revs.filter((r) => !r.staff));
      const proj = p.xs.filter((x) => x.kind === 'project');
      return {
        ...p,
        n: p.xs.length,
        lead: avg(p.xs.map((x) => x.lead)),
        planLeft: avg(p.xs.map((x) => x.plan.left)),
        short: p.xs.filter(isShort).length,
        revs: revs.length,
        revLeft: avg(revs.map((r) => r.left)),
        infos: p.xs.reduce((s, x) => s + x.infos.length, 0),
        req: avg(p.xs.map((x) => x.turns.req)),
        proj: proj.length,
        doc: proj.filter((x) => x.brief.grade === 'doc').length,
        wait: p.xs.filter((x) => x.wait).length,
        // 요청서 수정 — 이 사람이 자기 요청서를 고친 것만 (담당 팀이 대신 고친 건 뺌)
        edits: p.xs.reduce((s, x) => s + ownEdits(x).length, 0),
        editsLate: p.xs.reduce((s, x) => s + ownEdits(x).filter((e) => e.afterStart).length, 0),
      };
    }).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'ko'));
  }, [list]);

  /* 요청서에서 고친 칸 (12-10) — 요청자 본인이 고친 것만, 한 번에 여러 칸을 고치면 칸마다 셈 */
  const fieldRows = useMemo(() => {
    const m = new Map();
    for (const x of list) {
      for (const e of ownEdits(x)) {
        for (const c of e.fields || []) {
          if (!m.has(c.label)) m.set(c.label, { label: c.label, n: 0, late: 0, first: 0, ids: new Set(), acts: { add: 0, edit: 0, del: 0 } });
          const g = m.get(c.label);
          g.n += 1;
          if (e.afterStart) g.late += 1;
          if (e.afterFirst) g.first += 1;
          g.ids.add(x.id);
          g.acts[c.act] = (g.acts[c.act] || 0) + 1;
        }
      }
    }
    return [...m.values()].map(({ ids, ...g }) => ({ ...g, reqs: ids.size })).sort((a, b) => b.n - a.n || b.late - a.late || a.label.localeCompare(b.label, 'ko'));
  }, [list]);
  const FIELD_TOP = 8;
  const fieldShow = fieldRows.length > FIELD_TOP + 1
    ? [...fieldRows.slice(0, FIELD_TOP), fieldRows.slice(FIELD_TOP).reduce((t, g) => ({ ...t, n: t.n + g.n, late: t.late + g.late, first: t.first + g.first, more: t.more + 1 }), { label: '', n: 0, late: 0, first: 0, more: 0, rest: true })]
    : fieldRows;
  const maxField = Math.max(1, ...fieldShow.map((g) => g.n));

  /* 값 풍선 — 줄 전체가 마우스 · 키보드 대상 */
  const tipAt = (e, lines) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX ? e.clientX + 14 : r.left + 24;
    const y = e.clientY ? e.clientY + 16 : r.bottom + 6;
    setTip({ x: Math.min(x, window.innerWidth - 280), y: Math.min(y, window.innerHeight - 120), lines });
  };
  const tipProps = (lines) => ({ tabIndex: 0, onMouseMove: (e) => tipAt(e, lines), onMouseLeave: () => setTip(null), onFocus: (e) => tipAt(e, lines), onBlur: () => setTip(null) });

  function csv() {
    const head = ['요청번호', '프로젝트', '종류', '팀', '요청자', '부서', '상태', '요청일', '라이브(희망)', '작업 기간(영업일)', '작업 시작', '작업 시작 D-N', '첫 시안', '첫 시안 D-N', '요청→첫 시안(영업일)', '요청서 수정(번)', '작업 시작 뒤 요청서 수정(번)', '첫 시안 뒤 요청서 수정(번)', '최종 기획(마지막 요청서 수정)', '최종 기획 D-N', '요청→최종 기획(영업일)', '최종 기획 뒤 첫 시안', '최종 기획→시안(영업일)', '요청서 수정 내역', '고친 칸(요청자, 번)', '수정 요청(건)', '마지막 수정 요청', '마지막 수정 요청 D-N', '자료 전달(건)', '완료', '완료 D-N', '요청자 확정', '담당 팀 작업(영업일)', '요청자 확인 · 회신(영업일)', '기획 자료'];
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lastRev = (x) => x.revs[x.revs.length - 1];
    const lines = list.map((x) => [
      x.no, x.title, x.kind === 'quick' ? '간단' : '프로젝트', x.teams.join('+'), x.name, x.dept, STATUS_LABEL(x.st || x.s), x.requestDate, x.live, x.lead ?? '',
      x.start ? dayOf(x.start.at) : '', x.start ? dl(x.start.left) : '', x.first ? dayOf(x.first.at) : '', x.first ? dl(x.first.left) : '', x.first?.days ?? '',
      ownEdits(x).length, ownEdits(x).filter((e) => e.afterStart).length, ownEdits(x).filter((e) => e.afterFirst).length,
      x.plan.edited ? dayOf(x.plan.at) : '', x.plan.edited ? dl(x.plan.left) : '', x.plan.edited ? x.plan.days ?? '' : '',
      x.plan.edited && x.plan.sent ? `${dayOf(x.plan.sent.at)} ${x.plan.sent.round ? x.plan.sent.round + '차 시안' : '완료 보고'}` : '', x.plan.edited && x.plan.sent ? x.plan.sent.days ?? '' : '',
      x.edits.map((e) => `${dayOf(e.at)} ${e.by || ''}${e.own ? '' : '(담당 팀)'} — ${e.what}`).join(' / '), fieldsText(x),
      x.revs.length, lastRev(x) ? dayOf(lastRev(x).at) : '', lastRev(x) ? dl(lastRev(x).left) : '', x.infos.length,
      x.done ? dayOf(x.done.at) : '', x.done ? dl(x.done.left) : '', x.confirmedAt ? dayOf(x.confirmedAt) : '', x.turns.staff, x.turns.req,
      x.kind === 'quick' ? '' : [BRIEF_LABEL[x.brief.grade], ...x.brief.kinds].join(' '),
    ].map(q).join(','));
    const blob = new Blob(['﻿' + [head.map(q).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `요청데스크_리포트_${today}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  if (!data) {
    return (
      <div className="empty">
        <Icon name="chart" size={28} cls="hero" />
        <b>{err ? '리포트를 불러오지 못했어요' : '리포트를 만드는 중이에요'}</b>
        {err && <><span>{err}</span><div style={{ marginTop: 12 }}><button type="button" className="btn sm" onClick={load}>다시 불러오기</button></div></>}
      </div>
    );
  }

  return (
    <div className="rp">
      <div className="arch-intro rp-intro">
        <h2>리포트</h2>
        <p className="hint-long">{'요청부터 확인까지, 언제 무엇을 했는지 날짜로 모았어요.\n'}<b>D-N</b>{'은 그날 기준으로 라이브까지 남은 영업일이에요. 기간은 모두 주말을 뺀 영업일이에요.\n담당 팀과 임원 계정에서만 보여요.'}</p>
      </div>

      {/* 필터 — 한 줄 */}
      <div className="rp-filters" role="group" aria-label="리포트 조건">
        <select aria-label="기간 (요청일 기준)" value={period} onChange={(e) => setPeriod(e.target.value)}>
          {PERIODS.map((p) => <option key={p.k} value={p.k}>{p.label}</option>)}
        </select>
        <select aria-label="팀" value={team} onChange={(e) => setTeam(e.target.value)}>
          <option value="">모든 팀</option>
          {TEAMS.map((t) => <option key={t.k} value={t.k}>{t.k}</option>)}
        </select>
        <select aria-label="요청 부서" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">모든 부서</option>
          {deptList.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select aria-label="요청 종류" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">프로젝트 + 간단</option>
          <option value="project">프로젝트 요청</option>
          <option value="quick">간단 요청</option>
        </select>
        <label className="check rp-drop"><input type="checkbox" checked={dropped} onChange={(e) => setDropped(e.target.checked)} />철회 · 취소 포함</label>
        <span className="rp-fill" />
        <button type="button" className="btn sm" onClick={csv} disabled={!list.length}><Icon name="download" size={16} />CSV</button>
        <button type="button" className="btn ghost sm" onClick={load} disabled={busy}>{busy ? '불러오는 중…' : '새로 고침'}</button>
      </div>
      <p className="hint rp-basis">요청일 기준 {PERIODS.find((p) => p.k === period)?.label} · {list.length}건</p>

      {!list.length ? (
        <div className="empty"><Icon name="search" size={28} cls="hero" /><b>조건에 맞는 요청이 없어요</b>기간이나 팀 · 부서를 바꿔 보세요.</div>
      ) : (
        <>
          {/* 숫자 */}
          <div className="rp-tiles">
            <div className="rp-tile"><span className="k">요청</span><b className="v mono">{st.n}<small>건</small></b><span className="s">진행 {st.open} · 완료 {st.done}</span></div>
            <div className="rp-tile"><span className="k">작업 기간 (요청일 → 라이브)</span><b className="v mono">{one(st.lead)}<small>영업일</small></b><span className="s" title={LEAD_NOTE}>기본 작업 기간보다 짧게 들어온 요청 {st.short}건</span></div>
            <div className="rp-tile"><span className="k">첫 시안까지</span><b className="v mono">{one(st.first)}<small>영업일</small></b><span className="s">{[st.firstLeft == null ? '아직 첫 시안 없음' : `평균 라이브 ${one(st.firstLeft)}영업일 전에 공유`, st.edits && st.planSent != null ? `최종 기획 → 시안 평균 ${one(st.planSent)}영업일` : ''].filter(Boolean).join(' · ')}</span></div>
            <div className="rp-tile"><span className="k">수정 요청</span><b className="v mono">{st.revs}<small>건</small></b><span className="s">요청당 {one(st.n ? st.revs / st.n : 0)}건 · 라이브 2영업일 안 {st.lateRevs}건</span></div>
            <div className="rp-tile"><span className="k">요청서 수정</span><b className="v mono">{st.edits}<small>번</small></b><span className="s">{[st.edits ? `작업 시작 뒤 ${st.editsLate}번` : '접수한 요청서 그대로', st.planLeft != null ? `최종 기획 → 라이브 평균 ${one(st.planLeft)}영업일` : ''].filter(Boolean).join(' · ')}</span></div>
            <div className="rp-tile"><span className="k">요청자 확인 대기</span><b className="v mono">{st.wait.length}<small>건</small></b><span className="s">{st.wait.length ? `평균 ${one(avg(st.wait.map((x) => x.wait.days)))}영업일째` : '모두 확인됨'}</span></div>
          </div>

          {/* 부서별 — 누구 차례였나 */}
          <section className="rp-card">
            <div className="rp-ch">
              <h3>부서별 · 요청 하나에 걸린 시간 나눔 <small>평균 영업일</small></h3>
              <div className="rp-legend" aria-label="범례">
                <span><i style={{ background: C_STAFF }} />담당 팀 작업</span>
                <span><i style={{ background: C_REQ }} />요청자 확인 · 회신</span>
              </div>
            </div>
            <p className="rp-note hint-long"><b>담당 팀 작업</b>{' = 요청이나 수정 요청을 받고, 시안을 보낼 때까지\n'}<b>요청자 확인 · 회신</b>{' = 시안을 받고, 확정하거나 수정 요청을 남길 때까지'}</p>
            <div className="rp-bars">
              {byDept.map((g) => (
                <div className="rp-bar" key={g.label} {...tipProps([{ t: `${g.label} · ${g.n}건`, b: true }, { c: C_STAFF, t: `담당 팀 작업 ${one(g.staff)}영업일` }, { c: C_REQ, t: `요청자 확인 · 회신 ${one(g.req)}영업일` }])}>
                  <span className="rp-bl">{g.label}<small className="mono">{g.n}건</small></span>
                  <span className="rp-track">
                    {g.staff > 0 && <i style={{ width: `${(g.staff / maxTurn) * 100}%`, background: C_STAFF }} />}
                    {g.req > 0 && <i style={{ width: `${(g.req / maxTurn) * 100}%`, background: C_REQ }} />}
                    <b className="mono">담당 {one(g.staff)} · 요청자 {one(g.req)}</b>
                  </span>
                </div>
              ))}
            </div>
          </section>

          <div className="rp-two">
            <section className="rp-card">
              <div className="rp-ch">
                <h3>부서별 · 작업 기간 <small>라이브 희망일까지, 평균 영업일</small></h3>
                <div className="rp-legend" aria-label="범례">
                  <span><i style={{ background: C_ONE }} />요청일부터</span>
                  <span><i style={{ background: C_EDIT }} />최종 기획부터</span>
                </div>
              </div>
              <p className="rp-note">{`점선 = 기본 작업 기간 ${LEAD}영업일 (VMD 프로젝트 요청은 10영업일)\n최종 기획 = 요청자가 기획 내용을 마지막으로 고친 날 (안 고쳤으면 요청일)`}</p>
              <div className="rp-bars">
                {byDept.map((g) => (
                  <div className="rp-bar" key={g.label} {...tipProps([{ t: `${g.label} · ${g.n}건`, b: true }, { c: C_ONE, t: `요청일 → 라이브 평균 ${one(g.lead)}영업일` }, { c: C_EDIT, t: `최종 기획 → 라이브 평균 ${one(g.planLeft)}영업일` }, { t: `기본 기간보다 짧음 ${g.short}건` }])}>
                    <span className="rp-bl">{g.label}<small className="mono">{g.n}건</small></span>
                    <span className="rp-pair">
                      <em className="rp-ref" style={{ left: `calc((100% - 52px) * ${LEAD / maxLead})` }} aria-hidden="true" />
                      <span className="rp-track thin">{(g.lead || 0) > 0 && <i style={{ width: `${(g.lead / maxLead) * 100}%`, background: C_ONE }} />}<b className="mono">{one(g.lead)}</b></span>
                      <span className="rp-track thin">{(g.planLeft || 0) > 0 && <i style={{ width: `${(g.planLeft / maxLead) * 100}%`, background: C_EDIT }} />}<b className="mono">{one(g.planLeft)}</b></span>
                    </span>
                  </div>
                ))}
              </div>
            </section>
            <section className="rp-card">
              <div className="rp-ch">
                <h3>수정 요청 · 요청서 수정이 온 때 <small>라이브까지 남은 영업일</small></h3>
                <div className="rp-legend" aria-label="범례">
                  <span><i style={{ background: C_ONE }} />수정 요청</span>
                  <span><i style={{ background: C_EDIT }} />요청서 수정</span>
                </div>
              </div>
              <p className="rp-note">{`수정 · 보완 요청 ${revsAll.length}건 · 요청서 수정 ${editsAll.length}번 (요청자 본인)${noLeft ? `\n라이브 날짜가 없던 ${noLeft}건은 뺌` : ''}`}</p>
              <div className="rp-bars">
                {buckets.map((b) => (
                  <div className="rp-bar" key={b.label} {...tipProps([{ t: b.label, b: true }, { c: C_ONE, t: `수정 요청 ${b.n}건` }, { c: C_EDIT, t: `요청서 수정 ${b.e}번` }])}>
                    <span className="rp-bl">{b.label}</span>
                    <span className="rp-pair">
                      <span className="rp-track thin">{b.n > 0 && <i style={{ width: `${(b.n / maxBucket) * 100}%`, background: C_ONE }} />}<b className="mono">{b.n}</b></span>
                      <span className="rp-track thin">{b.e > 0 && <i style={{ width: `${(b.e / maxBucket) * 100}%`, background: C_EDIT }} />}<b className="mono">{b.e}</b></span>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <div className="rp-two">
            <section className="rp-card rp-fields">
              <div className="rp-ch">
                <h3>요청서에서 고친 칸 <small>요청자 본인이 고친 횟수</small></h3>
                <div className="rp-legend" aria-label="범례">
                  <span><i style={{ background: C_EDIT }} />작업 시작 뒤</span>
                  <span><i style={{ background: C_EDIT_SOFT }} />작업 시작 전</span>
                </div>
              </div>
              <p className="rp-note">{`요청서 수정 ${editsAll.length}번 · 한 번에 여러 칸을 고치면 칸마다 세요`}</p>
              {fieldShow.length ? (
                <div className="rp-bars">
                  {fieldShow.map((g) => {
                    const name = g.rest ? `그 밖의 칸 ${g.more}개` : g.label;
                    return (
                      <div className="rp-bar wl" key={name} {...tipProps([{ t: name, b: true }, { c: C_EDIT, t: `작업 시작 뒤 ${g.late}번${g.first ? ` (시안 받은 뒤 ${g.first}번)` : ''}` }, { c: C_EDIT_SOFT, t: `작업 시작 전 ${g.n - g.late}번` }, ...(g.rest ? [] : [{ t: `요청 ${g.reqs}건 · ${actsText(g.acts)}` }])])}>
                        <span className="rp-bl">{name}</span>
                        <span className="rp-track">
                          {g.late > 0 && <i style={{ width: `${(g.late / maxField) * 100}%`, background: C_EDIT }} />}
                          {g.n - g.late > 0 && <i style={{ width: `${((g.n - g.late) / maxField) * 100}%`, background: C_EDIT_SOFT }} />}
                          <b className="mono">{g.n}</b>
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : <p className="rp-none">이 기간에 요청자가 고친 요청서가 없어요.</p>}
            </section>
            <section className="rp-card rp-planat">
              <div className="rp-ch"><h3>최종 기획이 정해진 때 <small>라이브까지 남은 영업일, 요청 수</small></h3></div>
              <p className="rp-note">{`요청 ${list.length - planNoLeft}건 — 기획 내용을 마지막으로 고친 날, 안 고쳤으면 요청일${planNoLeft ? `\n라이브 날짜가 없던 ${planNoLeft}건은 뺌` : ''}`}</p>
              <div className="rp-bars">
                {planBuckets.map((b) => (
                  <div className="rp-bar" key={b.label} {...tipProps([{ t: b.label, b: true }, { c: C_EDIT, t: `요청 ${b.n}건` }, { t: `그중 요청서를 고친 요청 ${b.e}건` }])}>
                    <span className="rp-bl">{b.label}</span>
                    <span className="rp-track">
                      {b.n > 0 && <i style={{ width: `${(b.n / maxPlan) * 100}%`, background: C_EDIT }} />}
                      <b className="mono">{b.n}</b>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
          <details className="rp-raw">
            <summary>부서별 숫자를 표로 보기</summary>
            <div className="rp-tw">
              <table className="rp-t">
                <thead><tr><th>부서</th><th>요청</th><th>작업 기간 평균</th><th title={LEAD_NOTE}>기본 기간보다 짧음</th><th>요청서 수정</th><th>작업 시작 뒤</th><th>최종 기획 → 라이브 평균</th><th>최종 기획 → 시안 평균</th><th>수정 요청</th><th>담당 팀 작업</th><th>요청자 확인 · 회신</th></tr></thead>
                <tbody>{byDept.map((g) => <tr key={g.label}><td>{g.label}</td><td className="mono">{g.n}</td><td className="mono">{one(g.lead)}</td><td className="mono">{g.short}</td><td className="mono">{g.edits}</td><td className="mono">{g.editsLate}</td><td className="mono">{one(g.planLeft)}</td><td className="mono">{one(g.planSent)}</td><td className="mono">{g.revs}</td><td className="mono">{one(g.staff)}</td><td className="mono">{one(g.req)}</td></tr>)}</tbody>
              </table>
            </div>
          </details>
          {fieldRows.length > 0 && (
            <details className="rp-raw">
              <summary>요청서에서 고친 칸을 표로 보기</summary>
              <div className="rp-tw">
                <table className="rp-t">
                  <thead><tr><th>칸</th><th>고친 횟수</th><th>요청</th><th>작업 시작 뒤</th><th>시안 받은 뒤</th><th>추가 · 수정 · 삭제</th></tr></thead>
                  <tbody>{fieldRows.map((g) => <tr key={g.label}><td>{g.label}</td><td className="mono">{g.n}</td><td className="mono">{g.reqs}</td><td className="mono">{g.late}</td><td className="mono">{g.first}</td><td className="mono">{actsText(g.acts) || '—'}</td></tr>)}</tbody>
                </table>
              </div>
            </details>
          )}

          {/* 요청자 확인 대기 */}
          {st.wait.length > 0 && (
            <section className="rp-card">
              <div className="rp-ch"><h3>요청자 확인 대기 <small>{st.wait.length}건 — 시안을 보냈고 요청자의 [이대로 확정]을 기다리는 중</small></h3></div>
              <ul className="rp-wait">
                {st.wait.sort((a, b) => (b.wait.days || 0) - (a.wait.days || 0)).map((x) => (
                  <li key={x.id}>
                    <button type="button" className="linkbtn" onClick={() => onOpen(x.id)}>{x.title}</button>
                    <span><b>{x.name}</b> {x.dept}</span>
                    <span>{x.wait.what}</span>
                    <span className="mono">{x.wait.since ? `${md(x.wait.since)} 보냄 · ${x.wait.days}영업일째` : ''}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* 요청별 */}
          <section className="rp-card">
            <div className="rp-ch"><h3>요청별 기록 <small>줄을 누르면 날짜별 기록이 펼쳐져요</small></h3>
              <div className="rp-legend" aria-label="범례">
                <span><i style={{ background: C_STAFF }} />담당 팀 작업</span>
                <span><i style={{ background: C_REQ }} />요청자 확인 · 회신</span>
              </div>
            </div>
            <div className="rp-tw">
              <table className="rp-t rp-req">
                <thead>
                  <tr><th>요청</th><th>요청자</th><th>요청일 → 라이브</th><th>요청서 수정</th><th>작업 시작</th><th>첫 시안</th><th>수정 요청</th><th>완료 · 확인</th><th>걸린 시간</th><th>기획 자료</th></tr>
                </thead>
                <tbody>
                  {list.map((x) => {
                    const on = openRow === x.id;
                    const last = x.revs[x.revs.length - 1];
                    const tot = x.turns.staff + x.turns.req;
                    return (
                      <Fragment key={x.id}>
                        <tr className={on ? 'on' : ''}>
                          <td>
                            <button type="button" className="rp-tt" aria-expanded={on} onClick={() => setOpenRow(on ? '' : x.id)}>
                              <b>{x.title}</b>
                              <small>{[x.no, x.kind === 'quick' ? '간단' : x.type, x.teams.join(' + '), STATUS_LABEL(x.st || x.s)].filter(Boolean).join(' · ')}</small>
                            </button>
                          </td>
                          <td><b>{x.name}</b><small>{x.dept}</small></td>
                          <td className="mono"><b>{md(x.requestDate)} → {md(x.live)}</b><small>{x.lead == null ? '' : `작업 기간 ${x.lead < 0 ? '0' : x.lead}영업일`}{x.live0 && x.live !== x.live0 ? ` · 처음 ${md(x.live0)}` : ''}</small></td>
                          <td className="mono">{ownEdits(x).length ? <><b>{ownEdits(x).length}번</b><small>{x.plan.edited ? <>최종 기획 {md(x.plan.at)} {Dn(x.plan.left)}</> : '일정만 고침'}</small>{ownEdits(x).some((e) => e.afterStart) && <small>{`작업 시작 뒤 ${ownEdits(x).filter((e) => e.afterStart).length}번`}</small>}{x.plan.edited && x.plan.sent && <small>{`최종 기획 → ${x.plan.sent.round ? x.plan.sent.round + '차 시안' : '완료 보고'} ${x.plan.sent.days}영업일`}</small>}</> : <span className="rp-dash">0</span>}</td>
                          <td className="mono">{x.start ? <><b>{md(x.start.at)}</b><small>{dl(x.start.left)}{x.start.days != null ? ` · 요청 후 ${x.start.days}영업일` : ''}</small></> : <span className="rp-dash">—</span>}</td>
                          <td className="mono">{x.first ? <><b>{md(x.first.at)}</b><small>{dl(x.first.left)} · 요청 후 {x.first.days}영업일</small></> : <span className="rp-dash">—</span>}</td>
                          <td className="mono">{x.revs.length ? <><b>{x.revs.length}건</b><small>마지막 {md(last.at)} {Dn(last.left)}</small></> : <span className="rp-dash">0</span>}</td>
                          <td className="mono">{x.done || x.confirmedAt ? <><b>{md((x.done || {}).at || x.confirmedAt)}</b><small>{x.done ? dl(x.done.left) : ''}{x.confirmedAt ? ' · 요청자 확인' : x.wait ? ' · 확인 대기' : ''}</small></> : x.wait ? <small className="rp-wait-tag">확인 대기 {x.wait.days ?? 0}일째</small> : <span className="rp-dash">—</span>}</td>
                          <td>
                            <span className="rp-mini" aria-hidden="true">
                              {x.turns.staff > 0 && <i style={{ flex: x.turns.staff, background: C_STAFF }} />}
                              {x.turns.req > 0 && <i style={{ flex: x.turns.req, background: C_REQ }} />}
                              {!tot && <i style={{ flex: 1, background: 'var(--line)' }} />}
                            </span>
                            <small className="mono">담당 {x.turns.staff} · 요청자 {x.turns.req}</small>
                            {x.turns.now && <small>지금 {x.turns.now === 'staff' ? '담당 팀' : '요청자'} 차례</small>}
                          </td>
                          <td>{x.kind === 'quick' ? <span className="rp-dash">간단 요청</span> : <Brief b={x.brief} />}</td>
                        </tr>
                        {on && (
                          <tr className="rp-tl-row">
                            <td colSpan={10}><Timeline x={x} onOpen={onOpen} /></td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* 요청자별 */}
          <section className="rp-card">
            <div className="rp-ch"><h3>요청자별 <small>요청 · 작업 기간 · 수정 요청 · 기획 자료</small></h3></div>
            <div className="rp-tw">
              <table className="rp-t">
                <thead>
                  <tr><th>요청자</th><th>요청</th><th>작업 기간 평균</th><th title={LEAD_NOTE}>기본 기간보다 짧음</th><th>요청서 수정</th><th>수정 요청</th><th>수정 요청 때 남은 기간</th><th>자료 전달</th><th>확인 · 회신 평균</th><th>기획 문서 · 링크</th><th>확인 대기</th></tr>
                </thead>
                <tbody>
                  {people.map((p) => (
                    <tr key={p.dept + p.name}>
                      <td><b>{p.name}</b><small>{p.dept}</small></td>
                      <td className="mono">{p.n}</td>
                      <td className="mono">{one(p.lead)}{p.planLeft != null && p.lead != null && one(p.planLeft) !== one(p.lead) && <small>{`최종 기획 기준 ${one(p.planLeft)}`}</small>}</td>
                      <td className="mono">{p.short}</td>
                      <td className="mono">{p.edits}{p.editsLate > 0 && <small>{`작업 시작 뒤 ${p.editsLate}`}</small>}</td>
                      <td className="mono">{p.revs}</td>
                      <td className="mono">{p.revLeft == null ? '—' : `평균 D-${one(p.revLeft)}`}</td>
                      <td className="mono">{p.infos}</td>
                      <td className="mono">{one(p.req)}</td>
                      <td className="mono">{p.proj ? `${p.doc} / ${p.proj}` : '—'}</td>
                      <td className="mono">{p.wait}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="rp-note">{'요청서 수정 = 요청자가 자기 요청서를 고친 횟수예요(담당 팀이 대신 고친 건 빼요).\n최종 기획 기준 = 기획 내용을 마지막으로 고친 날부터 라이브까지 남은 영업일 평균이에요.\n기획 문서 · 링크 = 피그마 · Claude · PPT · 문서(txt · 워드 · PDF · 구글 문서 · 노션) 주소나 파일이 있는 프로젝트 요청 수예요.'}</p>
          </section>
        </>
      )}

      {tip && (
        <div className="rp-tip" style={{ left: tip.x, top: tip.y }} role="tooltip">
          {tip.lines.map((l, i) => <div key={i} className={l.b ? 'b' : ''}>{l.c && <i style={{ background: l.c }} />}{l.t}</div>)}
        </div>
      )}
    </div>
  );
}

function Brief({ b }) {
  if (b.grade === 'none') return <span className="rp-brief none">자료 없음</span>;
  if (b.grade === 'text') return <span className="rp-brief text">글 · 이미지<small>{[b.plan >= 100 ? `기획 ${b.plan}자` : '', b.refs ? `이미지 ${b.refs}장` : '', b.files ? `파일 ${b.files}개` : '', ...b.kinds].filter(Boolean).join(' · ')}</small></span>;
  return <span className="rp-brief doc">{b.kinds.filter((k) => k !== '드롭박스').join(' · ')}<small>{[b.kinds.includes('드롭박스') ? '드롭박스' : '', b.refs ? `이미지 ${b.refs}장` : '', b.files ? `파일 ${b.files}개` : ''].filter(Boolean).join(' · ') || '문서 · 링크'}</small></span>;
}

/* 요청 하나의 날짜별 기록 */
function Timeline({ x, onOpen }) {
  const ev = [{ at: x.createdAt, k: 'in', label: '요청 접수', by: `${x.name} · ${x.dept}`, left: x.lead }];
  if (x.ack && x.ack.at !== x.start?.at) ev.push({ at: x.ack.at, k: 'start', label: '담당 팀 확인', by: x.ack.by, left: x.ack.left });
  for (const l of x.lives) ev.push({ at: l.at, k: 'live', label: `라이브 날짜 ${md(l.from)} → ${md(l.to)}`, by: l.by });
  if (x.start) ev.push({ at: x.start.at, k: 'start', label: '작업 시작', by: x.start.by, left: x.start.left });
  // 요청서 수정 — 어느 칸을 고쳤는지 · 기획 내용을 마지막으로 고친 줄에 '최종 기획' (12-10)
  for (const e of x.edits) ev.push({ at: e.at, k: 'edit', label: `요청서 수정${e.own ? '' : ' (담당 팀)'}${e.own && x.plan.edited && e.at === x.plan.at ? ' · 최종 기획' : ''}${e.afterFirst ? ' · 시안 받은 뒤' : e.afterStart ? ' · 작업 시작 뒤' : ''} — ${e.what}`, by: e.by, left: e.left });
  const ps = x.plan.edited ? x.plan.sent : null; // 최종 기획 뒤 첫 시안 (12-10)
  for (const r of x.rounds) ev.push({ at: r.at, k: 'round', label: `${r.round}차 시안${ps && ps.at === r.at ? ' · 최종 기획 뒤 첫 시안' : ''}`, left: r.left });
  for (const r of x.reports) ev.push({ at: r.at, k: 'round', label: `완료 보고 (고친 곳)${ps && ps.at === r.at ? ' · 최종 기획 뒤 첫 시안' : ''}`, by: r.by, left: r.left });
  for (const p of x.revs) ev.push({ at: p.at, k: 'rev', label: `수정 요청 #${p.n}${p.again ? ' · 재수정' : ''}${p.marks ? ` · 표시 ${p.marks}곳` : ''} — 지금 ${revLabel(p.rs)}`, by: p.by, left: p.left });
  for (const p of x.infos) ev.push({ at: p.at, k: 'info', label: catLabel(p.cat), by: p.by, left: p.left });
  if (x.done) ev.push({ at: x.done.at, k: 'done', label: '완료 처리', left: x.done.left });
  for (const c of x.confirms) ev.push({ at: c.at, k: 'ok', label: `요청자 확정${c.round ? ` · ${c.round}차` : ''}${c.proxy ? ' (담당 팀이 대신)' : ''}`, by: c.by });
  ev.sort((a, b) => (a.at || '').localeCompare(b.at || ''));
  return (
    <div className="rp-tl">
      {x.plan.edited && (
        <dl className="rp-tl-sum" aria-label="기간 요약">
          <div><dt>요청일 → 라이브</dt><dd className="mono">{`${md(x.requestDate)} → ${md(x.live)}`}<b>{bd(x.span)}</b></dd></div>
          <div><dt>최종 기획 → 라이브</dt><dd className="mono">{`${md(x.plan.at)} → ${md(x.live)}`}<b>{bd(x.plan.left)}</b></dd></div>
          {ps && <div><dt>{`최종 기획 → ${ps.round ? `${ps.round}차 시안` : '완료 보고'}`}</dt><dd className="mono">{`${md(x.plan.at)} → ${md(ps.at)}`}<b>{bd(ps.days)}</b></dd></div>}
        </dl>
      )}
      <ol>
        {ev.map((e, i) => (
          <li key={i} className={`k-${e.k}`}>
            <span className="t mono">{fmtKst(e.at)}</span>
            <span className="l">{e.label}{e.by && <small>{e.by}</small>}</span>
            {e.left != null && <span className="d mono">{dl(e.left)}</span>}
          </li>
        ))}
      </ol>
      <div className="rp-tl-foot">
        <span className="hint">D-N = 그날 기준 라이브({md(x.live)})까지 남은 영업일</span>
        <button type="button" className="btn sm" onClick={() => onOpen(x.id)}>요청 열기</button>
      </div>
    </div>
  );
}
