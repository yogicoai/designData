'use client';
/* '시안' 탭 (2026-12-09 사용자: "완성본과 수정본 올리는 걸 합쳤으면 · 1차로 완성본을 올리면 실무자가 확인하고 확인을 누르면 완성으로 남고,
   수정 요청을 누르면 수정 부분을 입력하게, 수정이 끝나면 수정 완료로 — 1차 완성 → 완성 / 1차 완성 → 수정 → 수정본 → 완료 · 지금은 뒤죽박죽이라 헷갈려")
   12-10 이름 정리(사용자: "완성했다고 하는 거에서 수정 요청을 받고 수정완료본 — 헷갈려"): 보내는 건 모두 'N차 시안'(개발팀 주 담당이면 'N차 결과'),
     담당 팀 버튼은 [N차 시안 보내기] 하나, '완료'는 요청자만 — [이대로 확정] → 그 카드 '최종 확정' · 상태 '완료'
   담당 팀: 맨 위 '보낼 준비' 칸 = 이번에 보낼 시안 — 반영할 수정 요청 · 파일 올리기 · [N차 시안 보내기]
            올린 파일은 보내기 전에는 요청자에게 안 보임(서버가 거름) — 보내면 요청자에게 알림
   모두:    보낸 시안 카드(최신 먼저) = 파일 · 보낼 때 남긴 글 · 그 시안을 보고 남긴 수정 요청(반영 전 / N차 시안에 반영 / 확정)
   요청자:  최신 카드에 [이대로 확정] [수정 요청하기] — 수정 요청 칸은 그 카드 바로 아래에 열림
   드롭박스 폴더 이름은 예전 그대로 '1차완성본 · 2차완성본 …' (화면 이름만 '2차 시안') */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, RefImg, copyText } from './ui';
import { Composer, RevItem, SendNote } from './Activity';
import { api, uploadResult, dropboxLink } from '@/lib/client/api';
import { fmtKst } from '@/lib/shared/dates';
import { fmtSize } from '@/lib/shared/files';
import { roundTitle, roundWord, sendLabel, sentRound } from '@/lib/shared/model';
import { josa } from '@/lib/shared/josa';
import { revWaiting } from '@/lib/shared/revs';
import { TONE } from '@/lib/shared/guide';

const fileUrl = (id, p, dl) => `/api/requests/${id}/results/file?p=${encodeURIComponent(p)}${dl ? '&dl=1' : ''}`;
const flat = (list) => list.flatMap((p) => [p, ...flat(p.followUps || [])]);

/* 완성본 목록 (GET /results — 요청자에게는 보낸 차수까지만). 늦게 온 예전 응답이 최신을 덮지 않게 마지막 요청만 반영 */
export function useResults(r, on = true) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const seq = useRef(0);
  const load = useCallback(async () => {
    const my = ++seq.current;
    try {
      const j = await api(`/api/requests/${r.id}/results${r.track ? `?track=${encodeURIComponent(r.track)}` : ''}`); // 협업 요청의 함께하는 팀 (12-10)
      if (my === seq.current) { setData(j); setErr(''); }
    } catch (e) {
      if (my === seq.current) setErr(e?.message || '파일 목록을 불러오지 못했어요.');
    }
  }, [r.id, r.track]);
  useEffect(() => { if (on) load(); }, [load, on, r.results?.at, r.sent?.at, r.revs?.at]);
  return { data, err, load };
}

/* 한 차수의 파일 — 이미지는 썸네일(누르면 크게), 그 밖의 파일은 받기 · 링크 복사 */
function RoundFiles({ r, g, admin, toast, onZoom, onMark, onDel }) {
  const imgs = g.files.filter((f) => f.image);
  const others = g.files.filter((f) => !f.image);
  const imgSrcs = imgs.map((f) => fileUrl(r.id, f.p)); // 크게 보면 같은 차수 이미지를 ‹ › 로
  async function copyLink(f) {
    try {
      const j = await dropboxLink({ link: { url: `/api/requests/${r.id}/results/link`, body: { rel: f.p } } });
      await copyText(j.url, toast, `‘${f.name}’ 드롭박스 링크를 복사했어요.`);
    } catch (e) { toast(e?.message || '링크를 만들지 못했어요.'); }
  }
  return (
    <div className="dl-files">
      {imgs.length > 0 && (
        <div className="thumbs">
          {imgs.map((f) => (
            <div className="thumb" key={f.p} title={f.name}>
              <RefImg src={fileUrl(r.id, f.p)} onZoom={(src) => onZoom?.(src, imgSrcs)} />
              {admin && onDel && <button type="button" className="x" aria-label={`${f.name} 지우기`} onClick={() => onDel(f)}>✕</button>}
              {onMark && <button type="button" className="mark-btn" onClick={() => onMark(fileUrl(r.id, f.p), `${g.n ? roundTitle(g.n, r) + ' · ' : ''}${f.name}`)}>수정 위치 표시</button>}
            </div>
          ))}
        </div>
      )}
      {others.length > 0 && (
        <ul className="res-files">
          {others.map((f) => (
            <li key={f.p}>
              <a href={fileUrl(r.id, f.p, true)} target="_blank" rel="noopener">{f.name}</a>
              <span className="mono">{fmtSize(f.size)}</span>
              <button type="button" className="lnk" onClick={() => copyLink(f)}>링크 복사</button>
              {admin && onDel && <button type="button" className="x" aria-label={`${f.name} 지우기`} onClick={() => onDel(f)}>✕</button>}
            </li>
          ))}
        </ul>
      )}
      {imgs.length > 0 && (
        <div className="res-dl">
          {imgs.map((f) => <a key={f.p} href={fileUrl(r.id, f.p, true)} target="_blank" rel="noopener">{f.name}</a>)}
        </div>
      )}
    </div>
  );
}

/* '지금 할 일' 상자 안에 보낸 시안을 그 자리에서 (12-10)
   요청자: 받은 시안 → 그 아래 [수정 요청하기] / [이대로 확정] ("시안 보기 들어가는 게 아니라 · 시안이 보이고 아래 수정 요청 / 이대로 확정")
   담당 팀: 보낸 시안 → 요청자 확정을 기다림 ("실제 시안을 보낸 사람도 내가 보낸 시안을 볼 수 있게")
   여러 장이면 큰 그림 한 장 + 아래 썸네일 줄 — 누르면 그 장이 크게, 큰 그림을 누르면 크게 보기에서 ‹ › 로 넘겨 봄
   요청자는 보고 있는 장에 [이 이미지에 수정 위치 표시] → 그 장으로 수정 요청 칸이 열림("여러 장 중에서 골라 수정 요청")
   그 밖의 파일은 받기 · 담당 팀이 보낼 때 남긴 글(고친 곳 캡처 · 표시 포함). 지난 차수는 '시안' 탭에 */
export function SianCheck({ r, g, me, res, act, busy, onAct, onMark, onZoom, toast, fixRef }) {
  const [cur, setCur] = useState(0);
  const n = res.data ? res.data.sent || 0 : sentRound(r);
  const files = (res.data?.rounds || []).find((x) => x.n === n)?.files || [];
  const others = files.filter((f) => !f.image);
  const notes = (act.data?.posts || []).filter((p) => p.cat === 'done' && !p.depth && (p.send || Math.max(1, p.round || 0)) === n);
  // 그림 = 올린 시안 이미지 + 보낸 글에 붙은 이미지(파일 없이 캡처로만 보낸 차수도 크게)
  const noteIds = notes.flatMap((p) => p.images || []);
  const imgs = [
    ...files.filter((f) => f.image).map((f) => ({ key: f.p, src: fileUrl(r.id, f.p), name: f.name })),
    ...noteIds.map((id, k) => ({ key: id, src: '/api/files/' + id, name: noteIds.length > 1 ? `보낸 글의 이미지 ${k + 1}` : '보낸 글의 이미지' })),
  ];
  const srcs = imgs.map((x) => x.src);
  const i = Math.min(cur, Math.max(0, imgs.length - 1));
  const main = imgs[i];
  // '시안 보기' 버튼은 뺌(여기 보이므로) · 확정은 맨 오른쪽
  const acts = [...g.acts.filter((a) => a.do !== 'files' && a.do !== 'confirm'), ...g.acts.filter((a) => a.do === 'confirm')];
  const canMark = !!onMark && g.acts.some((a) => a.do === 'fix');
  const tone = TONE[g.tone] || TONE.info;
  return (
    <div className={'ns ns-' + g.tone + ' sc'}>
      <span className="ns-ic"><Icon name={tone.ic} size={20} /></span>
      <div className="ns-body">
        <small>{tone.label}</small>
        <b>{g.title}</b>
        {g.text && <p>{g.text}</p>}
        {g.hint && <p className="hint-long">{g.hint}</p>}
      </div>
      <div className="sc-view">
        {!res.data && <p className="hint">{`${josa(roundWord(r), '을')} 불러오는 중…`}</p>}
        {main && (
          <figure className="sc-img">
            <div className="sc-main" key={main.key}><RefImg src={main.src} onZoom={(src) => onZoom?.(src, srcs)} /></div>
            {imgs.length > 1 && (
              <div className="sc-thumbs" role="group" aria-label={`${roundTitle(n, r)} 이미지 ${imgs.length}장`}>
                {imgs.map((x, k) => (
                  <button key={x.key} type="button" aria-pressed={k === i} title={x.name} onClick={() => setCur(k)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={x.src} alt={`${k + 1}번째 이미지`} loading="lazy" />
                  </button>
                ))}
              </div>
            )}
            <figcaption className="sc-cap">
              {imgs.length > 1 && <span className="sc-count mono">{`${i + 1} / ${imgs.length}`}</span>}
              <span className="sc-name" title={main.name}>{main.name}</span>
              {canMark && (
                <button type="button" className="btn sm ghost sc-mark" onClick={() => onMark(main.src, `${roundTitle(n, r)} · ${main.name}`)}>
                  <Icon name="target" size={15} />이 이미지에 수정 위치 표시
                </button>
              )}
            </figcaption>
          </figure>
        )}
        {others.length > 0 && (
          <ul className="res-files">
            {others.map((f) => (
              <li key={f.p}><a href={fileUrl(r.id, f.p, true)} target="_blank" rel="noopener">{f.name}</a><span className="mono">{fmtSize(f.size)}</span></li>
            ))}
          </ul>
        )}
        {res.data && act.data && !files.length && !notes.length && <p className="hint">{`보낸 내용은 아래 ‘${roundWord(r)}’ 탭에서 볼 수 있어요.`}</p>}
        {notes.map((p) => <SendNote key={p.id} r={r} p={p} me={me} reload={act.load} toast={toast} onZoom={onZoom} noThumbs />)}
      </div>
      {canMark && fixRef && <div className="sc-fix" ref={fixRef} />}
      {acts.length > 0 && (
        <div className="sc-acts">
          {acts.map((a) => (
            <button key={a.do} type="button" className={'btn' + (a.primary ? ' primary' : '')} disabled={!!busy} onClick={() => onAct(a.do)}>
              {(a.do === 'confirm' || a.do === 'fix') && <Icon name={a.do === 'confirm' ? 'check' : 'flag'} size={16} />}{a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* 담당 팀 '지금 할 일' — 수정 요청이 왔거나 올려 둔 파일이 있으면 '보낼 준비' 칸(반영할 수정 요청 · 파일 올리기 · [N차 시안 보내기])을
   이 상자 안에 그림(Delivery 가 slot 으로 옮겨 그림). 12-10 사용자: "수정 요청이 오면 바로 상단에 수정 요청 사항이 보이게
   · 작업자도 여기서 수정 완료 후 보내면 요청자한테도 상단에" — 보내면 요청자 '지금 상황'에 새 시안이 바로 뜸(SianCheck) */
export function PrepSlot({ g, slotRef }) {
  const tone = TONE[g.tone] || TONE.info;
  return (
    <div className={'ns ns-' + g.tone + ' sc sc-prep'}>
      <span className="ns-ic"><Icon name={tone.ic} size={20} /></span>
      <div className="ns-body">
        <small>{tone.label}</small>
        <b>{g.title}</b>
        {g.text && <p>{g.text}</p>}
        {g.hint && <p className="hint-long">{g.hint}</p>}
      </div>
      <div className="sc-slot" ref={slotRef} />
    </div>
  );
}

/* ask = { k: 'fix' | 'send', mark?, n } — 바깥(지금 할 일 버튼)에서 수정 요청 칸 · 보내기 칸 열기
   slot = 담당 팀 '지금 할 일' 상자 안의 자리(PrepSlot) — 있으면 '보낼 준비' 칸을 거기에 그림 (12-10)
   fixSlot = 요청자 '지금 상황' 시안 상자 안의 자리 — 위 상자의 [수정 요청하기]로 연 수정 요청 칸은 거기에 (12-10 사용자: "이미 여기서
   수정 요청을 누른 거니 밑에 또 뜨니까 헷갈림 · 수정 요청하기 들어갔을 땐 수정 요청에 대한 정보만") — 탭 안에서 연 것은 탭에 */
export default function Delivery({ r, s, me, act, res, toast, onZoom, refresh, ask, ownerLogin = true, onConfirm, busy: outerBusy, slot, fixSlot }) {
  const admin = me.isAdmin;
  const { data, err } = res;
  const posts = act.data?.posts || [];
  const closed = s === 'withdrawn' || s === 'cancel';
  const N = data ? data.sent || 0 : sentRound(r); // 보낸 차수
  const latest = data?.latest || 0; // 올려 둔 마지막 차수 (요청자에게는 보낸 차수까지)
  const revs = flat(posts.filter((p) => p.rev));
  const pending = revs.filter((p) => revWaiting(p.rs));
  const pend = act.data ? pending.length : (r.revs?.open || 0) + (r.revs?.doing || 0);
  const nextN = Math.max(N + 1, latest); // 이번에 보낼 차수
  const prepare = admin && !closed && (N === 0 || latest > N || pend > 0);
  const word = sendLabel(nextN, r); // [N차 시안 보내기] — 12-10 예전 [보내기] · [수정 완료]
  const what = roundWord(r); // 시안 · 결과
  const canFix = (r.mine || admin) && !closed;

  const groups = (data?.rounds || []).filter((g) => g.files.length);
  const groupOf = (n) => groups.find((g) => g.n === n);
  const unsent = groups.filter((g) => g.n && g.n > N);
  const unsentFiles = unsent.reduce((t, g) => t + g.files.length, 0);
  const loose = groups.filter((g) => !g.n);
  const notes = posts.filter((p) => p.cat === 'done' && !p.depth); // 보낼 때 남긴 글(send) · 예전 완료 보고
  const noteRound = (p) => p.send || Math.max(1, p.round || 0);
  const noteImgs = notes.flatMap((p) => (p.images || []).map((id, k, all) => ({ n: noteRound(p), src: '/api/files/' + id, name: all.length > 1 ? `보낸 글의 이미지 ${k + 1}` : '보낸 글의 이미지' })));
  const revRound = (p) => Math.min(Math.max(1, p.round || 0), Math.max(1, N));
  const nums = new Set(N > 0 ? [N] : []); // 보낸 차수는 파일을 지웠어도 카드가 남게 ([확인 완료]가 그 카드에 있어서)
  groups.forEach((g) => { if (g.n && g.n <= N) nums.add(g.n); });
  notes.forEach((p) => { const n = noteRound(p); if (n <= Math.max(N, 1)) nums.add(n); });
  if (N > 0) revs.forEach((p) => nums.add(revRound(p)));
  const rounds = [...nums].sort((a, b) => b - a);
  const top = rounds[0] || 0;

  const [fix, setFix] = useState(null); // 수정 요청 칸 { mark?, n } — 열려 있으면 값이 있음
  const [sendAsk, setSendAsk] = useState(null);
  const [upBusy, setUpBusy] = useState('');
  const [over, setOver] = useState(false);
  // [작업물만 보기] — 완료된 요청('완성 시안' 탭): 수정 요청 · 확정 줄 · 쓰는 칸을 숨기고 차수별로 보낸 시안만 (12-10 사용자)
  const [only, setOnly] = useState(false);
  const upRef = useRef(null);
  const openFix = (mark, top = false) => setFix((c) => ({ mark, top, n: (c?.n || 0) + 1 }));
  useEffect(() => {
    if (!ask?.n) return;
    if (ask.k === 'fix') openFix(ask.mark, true);
    else if (ask.k === 'send') setSendAsk({ n: ask.n });
  }, [ask?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const after = async () => { await Promise.all([res.load(), act.load()]); refresh?.(); };
  // 올리기 — 준비 칸이면 이번에 보낼 차수, 아니면 보낸 차수에 더함(바로 보임)
  const upN = prepare ? nextN : Math.max(1, N);
  async function upload(files) {
    if (!files.length || upBusy) return;
    const ok = files.filter((f) => f.size);
    if (ok.length < files.length) toast('빈 파일은 빼고 올려요.');
    let done = 0;
    for (const f of ok) {
      const say = (pct) => setUpBusy(`${josa(roundTitle(upN, r), '로')} 올리는 중… ${done + 1}/${ok.length} · ${f.name}${pct > 0 ? ` · ${pct}%` : ''}`);
      say(0);
      try { await uploadResult(r.id, upN, f, { onProgress: say, track: r.track || '' }); done++; } catch (e) { toast(`${f.name}: ${e?.message || '올리지 못했어요.'}`); }
    }
    setUpBusy('');
    await after();
    if (done) toast(upN > N ? `${roundTitle(upN, r)}에 ${done}개 올렸어요.\n[${word}]를 누르면 요청자에게 보이고 알림이 가요.` : `보낸 ${roundTitle(upN, r)}에 ${done}개 더했어요. 요청자에게 바로 보여요.`);
  }
  async function del(f) {
    if (!window.confirm(`‘${f.name}’ 파일을 지울까요?\n드롭박스 휴지통에서 되살릴 수 있어요.`)) return;
    try { await api(`/api/requests/${r.id}/results/file?p=${encodeURIComponent(f.p)}`, { method: 'DELETE' }); await after(); }
    catch (e) { toast(e?.message || '지우지 못했어요.'); }
  }
  const dropProps = admin && !closed ? {
    onDragOver: (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setOver(true); } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); },
    onDrop: (e) => { e.preventDefault(); setOver(false); upload([...e.dataTransfer.files]); },
  } : {};

  const fixTop = !!(fix?.top && fixSlot); // 위 상자 안에 열림
  const fixEl = fix && canFix && (
    <Composer key={'fix' + r.id} mode="rev" r={r} s={s} me={me} toast={toast} onZoom={onZoom} res={data} ask={fix} noteImgs={noteImgs}
      onPosted={async () => { setFix(null); await after(); }} onCancel={() => setFix(null)} />
  );
  const fixBox = fixTop ? null : fixEl;

  // 최신 시안 카드 아래 — 요청자: [이대로 확정] [수정 요청하기] / 담당 팀: 기다림 + 대신 확정 · 파일 더 올리기
  function bar(n) {
    if (closed) return null;
    if (r.confirmedAt) {
      return (
        <div className="dl-act ok">
          <Icon name="check" size={16} /><span>{`${fmtKst(r.confirmedAt)} ${r.mine ? '확정했어요.' : '요청자가 확정했어요.'}`}</span>
          {r.mine && !fix && <button type="button" className="btn sm ghost" onClick={() => openFix()}>수정 요청하기</button>}
        </div>
      );
    }
    if (pend > 0) {
      return (
        <div className="dl-act wait">
          <Icon name="clock" size={16} />
          <span>{admin && !r.mine ? `반영할 수정 요청 ${pend}건 — 위 ‘${roundTitle(nextN, r)}’ 칸에서 올리고 [${word}]를 눌러 주세요.` : `보낸 수정 요청 ${pend}건을 반영하고 있어요. 고친 ${josa(roundTitle(N + 1, r), '이')} 오면 알림이 가요.`}</span>
          {r.mine && !fix && <button type="button" className="btn sm ghost" onClick={() => openFix()}>수정 요청 더 하기</button>}
        </div>
      );
    }
    if (r.mine) {
      return (
        <div className="dl-act do">
          <span>{`${josa(roundTitle(n, r), '을')} 확인해 주세요.\n괜찮으면 [이대로 확정], 고칠 곳이 있으면 [수정 요청하기]를 눌러요.`}</span>
          <div className="dl-btns">
            <button type="button" className="btn primary" disabled={!!outerBusy} onClick={onConfirm}><Icon name="check" size={16} />이대로 확정</button>
            {!fix && <button type="button" className="btn" onClick={() => openFix()}><Icon name="flag" size={16} />수정 요청하기</button>}
          </div>
        </div>
      );
    }
    return (
      <div className="dl-act wait">
        <Icon name="clock" size={16} /><span>요청자 확정을 기다려요.</span>
        {admin && (
          <span className="dl-btns">
            {!ownerLogin && <button type="button" className="btn sm" disabled={!!outerBusy} onClick={onConfirm}>요청자 대신 확정</button>}
            <button type="button" className="btn sm ghost" disabled={!!upBusy} onClick={() => upRef.current?.click()}>파일 더 올리기</button>
            {!fix && <button type="button" className="btn sm ghost" onClick={() => openFix()}>수정 요청 대신 남기기</button>}
          </span>
        )}
      </div>
    );
  }

  const workBlock = prepare && data ? (
    <section className="dl-work" aria-label={`${roundTitle(nextN, r)} 준비`}>
      <header className="dl-work-h">
        <span className="dl-step">보낼 준비</span>
        <b>{roundTitle(nextN, r)}</b>
        <small className="dl-lock"><Icon name="lock" size={13} />{`[${word}]를 누르기 전에는 요청자에게 안 보여요`}</small>
      </header>
      {pending.length > 0 && (
        <div className="dl-todo">
          <h5>{`반영할 수정 요청 ${pending.length}건`}</h5>
          <ol className="po-list">{pending.map((p) => <RevItem key={p.id} r={r} p={p} me={me} reload={act.load} toast={toast} onZoom={onZoom} nested={!!p.follows} />)}</ol>
        </div>
      )}
      <div className="dl-up">
        <div className="res-tools">
          <button type="button" className="btn sm" disabled={!!upBusy} onClick={() => upRef.current?.click()}><Icon name="upload" size={16} />{`${roundTitle(nextN, r)} 올리기`}</button>
          <span className="hint hint-long">{'파일을 끌어다 놓거나 캡처를 붙여 넣어도(Ctrl+V) 돼요.\n줄이지 않고 원본 그대로 드롭박스에 저장돼요.'}</span>
        </div>
        {upBusy && <div className="hint res-busy">{upBusy}</div>}
        {unsent.length ? unsent.map((g) => <RoundFiles key={g.name} r={r} g={g} admin toast={toast} onZoom={onZoom} onDel={del} />) : <div className="res-empty">아직 올린 파일이 없어요.</div>}
      </div>
      <div id={`dl-send-${r.id}`}>
        <Composer key={'send' + r.id + nextN} mode="send" r={r} s={s} me={me} toast={toast} onZoom={onZoom} res={data} ask={sendAsk}
          send={{ n: nextN, title: roundTitle(nextN, r), label: word, files: unsentFiles }} onPosted={after} onFiles={upload} />
      </div>
    </section>
  ) : null;

  return (
    <div className={'dsec dl' + (over ? ' over' : '')} {...dropProps}>
      {admin && !closed && <input id={`dl-up-${r.id}`} type="file" multiple hidden ref={upRef} onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} />}
      {admin && (data?.osPath || data?.webUrl) && (
        <div className="dl-tools">
          {data.osPath && <button type="button" className="btn sm ghost" onClick={() => copyText(data.osPath, toast, '폴더 경로를 복사했어요. 탐색기 주소창에 붙여 넣어 주세요.')}><Icon name="folder" size={16} />폴더 경로 복사</button>}
          {data.webUrl && <a className="btn sm ghost" href={data.webUrl} target="_blank" rel="noopener"><Icon name="link" size={16} />드롭박스에서 열기</a>}
        </div>
      )}
      {err && <p className="hint" style={{ color: 'var(--warn)' }}>{err}</p>}
      {!data && !err && <p className="hint">불러오는 중…</p>}

      {/* 담당 팀: 이번에 보낼 차수 준비 — 위 '지금 할 일' 상자에 자리가 있으면 거기에 (12-10) */}
      {workBlock && (slot ? createPortal(workBlock, slot) : workBlock)}
      {fixTop && fixEl && createPortal(fixEl, fixSlot)}
      {workBlock && slot && <p className="hint dl-moved">{`${roundTitle(nextN, r)} 준비(반영할 수정 요청 · 파일 올리기 · 보내기)는 위 ‘지금 할 일’ 칸에 있어요.`}</p>}

      {data && s === 'done' && rounds.length > 0 && (
        <div className="dl-only">
          {only && <span className="hint">{`수정 요청은 숨기고 ${rounds.length > 1 ? `${Math.min(...rounds)}차 ~ ${top}차` : `${top}차`} ${what}만 보여요.`}</span>}
          <button type="button" className="btn sm" aria-pressed={only} onClick={() => setOnly((v) => !v)}><Icon name={only ? 'check' : 'image'} size={15} />작업물만 보기</button>
        </div>
      )}

      {/* 보낸 차수 — 최신 먼저 */}
      {data && rounds.map((n) => {
        const g = groupOf(n);
        const ns = notes.filter((p) => noteRound(p) === n);
        const sentBy = ns.find((p) => p.send);
        const list = revs.filter((p) => revRound(p) === n && !(prepare && revWaiting(p.rs)));
        const isTop = n === top;
        const hide = only && s === 'done'; // 작업물만 보기
        return (
          <article key={n} className={'dl-round' + (isTop ? ' top' : '')}>
            <header className="dl-round-h">
              <b>{roundTitle(n, r)}</b>
              {isTop && <span className={'dl-badge' + (r.confirmedAt ? ' ok' : '')}>{r.confirmedAt ? '최종 확정' : '최신'}</span>}
              <small>{sentBy ? `${fmtKst(sentBy.at)} · ${sentBy.byName} 보냄` : g ? `파일 ${g.files.length}개` : ''}</small>
            </header>
            {g && <RoundFiles r={r} g={g} admin={admin} toast={toast} onZoom={onZoom} onDel={admin && !closed && !hide ? del : null} onMark={isTop && canFix && !hide && (r.mine || !ownerLogin) ? (src, name) => openFix({ src, name }) : null} />}
            {ns.map((p) => <SendNote key={p.id} r={r} p={p} me={me} reload={act.load} toast={toast} onZoom={onZoom} big />)}
            {list.length > 0 && !hide && (
              <div className="dl-revs">
                <h5>{`이 ${josa(what, '을')} 보고 남긴 수정 요청 ${list.length}건`}</h5>
                <ol className="po-list">{list.map((p) => <RevItem key={p.id} r={r} p={p} me={me} reload={act.load} toast={toast} onZoom={onZoom} nested={!!p.follows} />)}</ol>
              </div>
            )}
            {isTop && !hide && bar(n)}
            {isTop && !hide && fixBox}
          </article>
        );
      })}

      {/* 아무것도 안 보낸 요청 */}
      {data && !rounds.length && !prepare && (
        <>
          {!admin && <div className="res-empty">{`아직 받은 ${josa(what, '이')} 없어요.\n담당 팀이 보내면 여기에 보이고 알림이 가요.`}</div>}
          {pending.length > 0 && (
            <div className="dl-revs">
              <h5>{`보낸 수정 요청 ${pending.length}건`}</h5>
              <ol className="po-list">{pending.map((p) => <RevItem key={p.id} r={r} p={p} me={me} reload={act.load} toast={toast} onZoom={onZoom} nested={!!p.follows} />)}</ol>
            </div>
          )}
          {fixBox}
        </>
      )}

      {/* 차수 폴더 밖에 넣은 파일 (드롭박스에 직접 넣은 것) */}
      {loose.map((g) => (
        <article key={g.name || '_loose'} className="dl-round loose">
          <header className="dl-round-h"><b>{g.name || '결과물 폴더 (차수 폴더 밖)'}</b><small>{`파일 ${g.files.length}개`}</small></header>
          <RoundFiles r={r} g={g} admin={admin} toast={toast} onZoom={onZoom} onDel={admin && !closed ? del : null} />
        </article>
      ))}
    </div>
  );
}
