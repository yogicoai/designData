'use client';
/* 완성본 — 드롭박스 '결과물/1차완성본, 2차완성본 …' 을 최신 차수부터 보여 줌 (파일이 있는 차수만).
   담당 팀은 [완성본 올리기] 하나로 올림(끌어다 놓기 가능) — 몇 차에 들어갈지는 서버가 정함(target):
   최신 완성본을 보고 남긴 수정 요청이 아직 반영 전이면 다음 차수(수정 반영본), 아니면 같은 차수에 더함.
   (12-02 사용자: "수정 요청이 없는데 왜 2차 완성본까지 있어야 하니 · 생기면 1차·2차 둘 다 볼 수 있게")
   드롭박스 폴더에 직접 넣어도 보임. 요청자는 보기·받기만. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { H4, Icon, RefImg, copyText } from './ui';
import { api, uploadResult, dropboxLink } from '@/lib/client/api';
import { fmtDT } from '@/lib/shared/dates';
import { fmtSize } from '@/lib/shared/files';

const fileUrl = (id, p, dl) => `/api/requests/${id}/results/file?p=${encodeURIComponent(p)}${dl ? '&dl=1' : ''}`;

export default function ResultsPanel({ r, s, me, toast, onZoom, onChanged, onMark, bare }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [over, setOver] = useState(false);
  const fileRef = useRef(null);
  const admin = me.isAdmin;

  /* 여러 번 겹쳐 불러올 때 늦게 도착한 예전 응답이 최신 목록을 덮지 않게 — 마지막 요청만 반영 */
  const seq = useRef(0);
  const load = useCallback(async () => {
    const my = ++seq.current;
    try {
      const j = await api(`/api/requests/${r.id}/results`);
      if (my === seq.current) { setData(j); setErr(''); }
    } catch (e) {
      if (my === seq.current) setErr(e?.message || '결과물을 불러오지 못했어요.');
    }
  }, [r.id]);
  useEffect(() => { load(); }, [load, r.results?.at]);

  if (!r.hasFolder) return null;
  const latest = data?.latest || 0;
  const cur = data?.target || latest || 1; // 이번에 올릴 차수
  const isFix = cur > latest && latest > 0; // 수정 반영본(다음 차수)
  const rounds = (data?.rounds || []).filter((g) => g.files.length);

  async function upload(files) {
    if (!files.length || busy) return;
    const ok = files.filter((f) => f.size);
    if (ok.length < files.length) toast('빈 파일은 빼고 올려요.');
    let done = 0;
    for (const f of ok) {
      const say = (pct) => setBusy(`${cur}차 완성본${isFix ? '(수정 반영본)' : ''}으로 올리는 중… ${done + 1}/${ok.length} · ${f.name}${pct > 0 ? ` · ${pct}%` : ''}`);
      say(0);
      try { await uploadResult(r.id, cur, f, { onProgress: say }); done++; } catch (e) { toast(`${f.name}: ${e?.message || '올리지 못했어요.'}`); }
    }
    setBusy('');
    await load();
    onChanged?.();
    if (done) toast(`${cur}차 완성본에 ${done}개 올렸어요.`);
  }
  async function copyLink(f) {
    try {
      const j = await dropboxLink({ link: { url: `/api/requests/${r.id}/results/link`, body: { rel: f.p } } });
      await copyText(j.url, toast, `‘${f.name}’ 드롭박스 링크를 복사했어요.`);
    } catch (e) { toast(e?.message || '링크를 만들지 못했어요.'); }
  }
  async function del(f) {
    if (!window.confirm(`‘${f.name}’ 파일을 지울까요?\n드롭박스 휴지통에서 되살릴 수 있어요.`)) return;
    try { await api(`/api/requests/${r.id}/results/file?p=${encodeURIComponent(f.p)}`, { method: 'DELETE' }); await load(); onChanged?.(); }
    catch (e) { toast(e?.message || '지우지 못했어요.'); }
  }

  const dropProps = admin ? {
    onDragOver: (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setOver(true); } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); },
    onDrop: (e) => { e.preventDefault(); setOver(false); upload([...e.dataTransfer.files]); },
  } : {};

  return (
    <div className={'dsec results' + (over ? ' over' : '')} {...dropProps}>
      {!bare && <H4 ic="image">완성본{latest > 0 && <span className="r g">{`${latest > 1 ? `1~${latest}차` : '1차'} · 원본 그대로 드롭박스에 저장`}</span>}</H4>}
      {admin && (
        <div className="res-tools">
          <button type="button" className="btn sm primary" disabled={!!busy || !data} onClick={() => fileRef.current?.click()}><Icon name="upload" size={16} />{isFix ? `${cur}차 수정 반영본 올리기` : '완성본 올리기'}</button>
          {data?.osPath && <button type="button" className="btn sm ghost" onClick={() => copyText(data.osPath, toast, '폴더 경로를 복사했어요. 탐색기 주소창에 붙여 넣어 주세요.')}><Icon name="folder" size={16} />폴더 경로 복사</button>}
          {data?.webUrl && <a className="btn sm ghost" href={data.webUrl} target="_blank" rel="noopener"><Icon name="link" size={16} />드롭박스에서 열기</a>}
          <input id={`res-file-${r.id}`} type="file" multiple hidden ref={fileRef} onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} />
          <span className="hint hint-long">
            {isFix
              ? `반영할 수정 요청이 ${data.pendingRevs}건 있어요.\n지금 올리면 ${cur}차 완성본이 되고, ${latest}차는 그대로 남아요.`
              : latest
                ? `지금 올리면 ${cur}차 완성본에 더해져요.\n수정 요청이 오면 그다음부터 ${cur + 1}차가 돼요.`
                : '파일을 여기로 끌어다 놓아도 돼요.\n올리면 요청자에게 알림이 가요.'}
          </span>
        </div>
      )}
      {busy && <div className="hint res-busy">{busy}</div>}
      {err && <div className="hint" style={{ color: 'var(--warn)' }}>{err}</div>}
      {!data && !err && <div className="hint">불러오는 중…</div>}
      {data && !rounds.length && <div className="res-empty">{admin ? '아직 올린 완성본이 없어요.' : '아직 올라온 완성본이 없어요.\n담당 팀이 올리면 여기에 보이고 알림이 가요.'}</div>}
      {rounds.map((g) => {
        const imgs = g.files.filter((f) => f.image);
        const others = g.files.filter((f) => !f.image);
        const last = g.files.reduce((m, f) => (f.modified > m ? f.modified : m), '');
        const isLatest = g.n && g.n === latest;
        return (
          <div className="res-round" key={g.name || '_loose'}>
            <div className="res-head">
              <b>{g.n ? `${g.n}차 완성본` : g.name || '결과물 (차수 폴더 밖)'}</b>
              {g.n > 1 && <span className="res-tag">수정 반영본</span>}
              {isLatest && rounds.length > 1 && <span className="chip" style={{ '--c': s === 'done' ? 'var(--s-done)' : 'var(--s-progress)' }}>{s === 'done' ? '최종' : '최신'}</span>}
              <span className="hint">{`파일 ${g.files.length}개${last ? ' · ' + fmtDT(last) : ''}`}</span>
            </div>
            {!!imgs.length && (
              <div className="thumbs">
                {imgs.map((f) => (
                  <div className="thumb" key={f.p} title={f.name}>
                    <RefImg src={fileUrl(r.id, f.p)} onZoom={onZoom} />
                    {admin && <button type="button" className="x" aria-label={`${f.name} 지우기`} onClick={() => del(f)}>✕</button>}
                    {onMark && <button type="button" className="mark-btn" onClick={() => onMark(fileUrl(r.id, f.p), `${g.name ? g.name + ' · ' : ''}${f.name}`)}>수정 위치 표시</button>}
                  </div>
                ))}
              </div>
            )}
            {!!others.length && (
              <ul className="res-files">
                {others.map((f) => (
                  <li key={f.p}>
                    <a href={fileUrl(r.id, f.p, true)} target="_blank" rel="noopener">{f.name}</a>
                    <span className="mono">{fmtSize(f.size)}</span>
                    <button type="button" className="lnk" onClick={() => copyLink(f)}>링크 복사</button>
                    {admin && <button type="button" className="x" aria-label={`${f.name} 지우기`} onClick={() => del(f)}>✕</button>}
                  </li>
                ))}
              </ul>
            )}
            {!!imgs.length && (
              <div className="res-dl">
                {imgs.map((f) => <a key={f.p} href={fileUrl(r.id, f.p, true)} target="_blank" rel="noopener">{f.name}</a>)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
