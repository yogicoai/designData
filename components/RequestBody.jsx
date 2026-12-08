'use client';
/* 요청서 내용 — 상세 팝업의 [요청서] 탭 (2026-12-04 Drawer 에서 나눔 · 담당 팀은 이 탭이 첫 화면)
   요청 때 적은 그대로: 기본 → 목표 · 조건 → 기획안(할 일) → 산출물 → 이미지 · 첨부 */
import { useEffect, useRef } from 'react';
import { RefImg } from './ui';
import { MarksBlock } from './MarkEditor';
import { FileList } from './Attach';
import { sanitizeHtml } from '@/lib/client/sanitize';
import { formOf, aimLabel } from '@/lib/shared/forms';
import { fmt } from '@/lib/shared/dates';
import { chList } from '@/lib/shared/model';
import { teamsOf } from '@/lib/shared/constants';
import { shopNo } from '@/lib/shared/shop';

function linkify(txt) {
  return (txt || '').split(/(https?:\/\/[^\s]+)/g).map((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noopener">{p}</a> : p));
}

/* 대표 상품 줄 (12-07) — 자사몰 사진이 있으면 앞에(누르면 자사몰 상품 페이지, 12-08).
   자사몰 주소는 한글이 %EC… 로 길게 나와서 '자사몰 상품 페이지'로 줄여 보여 줌 */
function HeroItem({ p, i, n }) {
  const url = (p.code || '').match(/https?:\/\/[^\s]+/)?.[0] || '';
  // 자사몰에서 사진이 바뀌거나 지워지면 칸째 숨김 (.dh-img 가 display:block 이라 hidden 속성 대신 style)
  const img = p.img && <img src={p.img} alt={`${p.name} 상품 사진`} loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.parentNode.style.display = 'none'; }} />;
  return (
    <li>
      {img && (url ? <a className="dh-img" href={url} target="_blank" rel="noopener noreferrer" title="자사몰 상품 페이지 열기">{img}</a> : <span className="dh-img">{img}</span>)}
      <span className="dh-txt">
        {n > 1 && <em>{i ? i + 1 : '메인'}</em>}<b>{p.name}</b>{p.color && <span>{p.color}</span>}
        {p.code && <small>{p.code.split(/(https?:\/\/[^\s]+)/g).map((s, k) => (k % 2 ? <a key={k} href={s} target="_blank" rel="noopener">{shopNo(s) ? '자사몰 상품 페이지' : s}</a> : s))}</small>}
      </span>
    </li>
  );
}

function KV({ pairs }) {
  const rows = pairs.filter((p) => p[1] && (!Array.isArray(p[1]) || p[1].length));
  if (!rows.length) return null;
  return (
    <dl className="kv">
      {rows.map(([k, v, link]) => [<dt key={k + 't'}>{k}</dt>, <dd key={k + 'd'}>{link ? linkify(v) : v}</dd>])}
    </dl>
  );
}

function PlanDoc({ r, onZoom }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (r.planHtml) {
      el.innerHTML = sanitizeHtml(r.planHtml);
      el.querySelectorAll('img').forEach((i) => {
        i.addEventListener('click', () => onZoom(i.src));
        i.addEventListener('error', () => { const s = document.createElement('span'); s.className = 'hint'; s.textContent = '[이미지를 불러올 수 없어요]'; i.replaceWith(s); });
      });
    } else el.textContent = r.plan || '';
  }, [r.planHtml, r.plan, onZoom]);
  return <div ref={ref} className={'doc doc-view doc-panel' + (r.planHtml ? '' : ' plain')} />;
}

export default function RequestBody({ r, toast, onZoom }) {
  const cfg = formOf(r.team);
  const quick = r.kind === 'quick';
  const total = (r.items || []).reduce((a, x) => a + (Number(x.qty) || 0), 0);
  // 위치 표시가 있는 이미지는 표시와 함께 크게 보이므로 작은 그림에서는 뺌
  const plainImgs = (r.refImages || []).filter((id) => !(r.marks || []).some((m) => m.src === '/api/files/' + id));
  const tl = teamsOf(r);
  const plan = (r.planHtml || r.plan) ? <div className="fp-sec" key="plan"><h4>{quick ? '할 일' : cfg.plan.label}</h4><PlanDoc r={r} onZoom={onZoom} /></div> : null;
  const aim = [r.place, r.goal, r.target, r.copy, r.urgent, r.meet, r.files].some(Boolean) ? (
    <div className="fp-sec" key="aim">
      <KV pairs={[
        [cfg.place?.label || '설치 장소', r.place],
        [aimLabel(r.team, 'goal'), r.goal],
        [aimLabel(r.team, 'target'), r.target],
        [cfg.copy?.label || '필수 문구', r.copy],
        ['촉박 사유', r.urgent],
        ['미팅 희망', r.meet ? '시작하기 전에 미팅을 원해요' : ''],
        ['자료 링크', r.files, true],
      ]} />
    </div>
  ) : null;

  return (
    <div className="fp-body">
      <div className="fp-sec first">
        <KV pairs={[
          ['요청일', fmt(r.requestDate)],
          ['희망 일정', [r.draft ? `${cfg.draft.short} ${fmt(r.draft)}` : '', r.live ? `${cfg.live.short} ${fmt(r.live)}` : ''].filter(Boolean).join(' · ')],
          ['요청한 팀', tl.join(' + ')],
          ['유형', [r.type, quick ? '' : chList(r).join(', ')].filter(Boolean).join(' · ')],
          // 대표 상품 (12-07 프로모션 · 이벤트) — 첫 줄 = 메인
          [cfg.hero?.label || '대표 상품', r.products?.length ? (
            <ol className="dheroes">
              {r.products.map((p, i) => <HeroItem key={i} p={p} i={i} n={r.products.length} />)}
            </ol>
          ) : null],
        ]} />
      </div>
      {quick ? plan : aim}
      {quick && (r.where || r.now || r.change) && <div className="fp-sec"><KV pairs={[['어디', r.where], ['지금', r.now], ['바꿀 것', r.change]]} /></div>}
      {quick ? aim : plan}
      {!!r.items?.length && (
        <div className="fp-sec">
          <h4>{`${cfg.items.label} · ${r.items.length}종 · 총 ${total}개`}</h4>
          <ul className="ditems">
            {r.items.map((x, i) => <li key={i}><div><b>{x.kind}</b><small>{[x.size || '규격 미정', x.note].filter(Boolean).join(' · ')}</small></div><span className="q">{x.qty}개</span></li>)}
          </ul>
        </div>
      )}
      {(!!r.refImages?.length || !!r.refFiles?.length || r.ref) && (
        <div className="fp-sec">
          <h4>{[r.refImages?.length || r.ref ? (quick ? '캡처' : cfg.refs.short) : '', r.refFiles?.length ? `첨부 파일 ${r.refFiles.length}개` : ''].filter(Boolean).join(' · ')}</h4>
          {!!r.marks?.length && <MarksBlock marks={r.marks} onZoom={onZoom} />}
          {plainImgs.length > 0 && (
            <div className="thumbs" style={{ marginTop: r.marks?.length ? 10 : 0, marginBottom: r.ref ? 12 : 0 }}>
              {plainImgs.map((id) => <div className="thumb" key={id}><RefImg src={'/api/files/' + id} onZoom={onZoom} /></div>)}
            </div>
          )}
          <FileList files={r.refFiles} toast={toast} />
          {r.ref && <div className="memo" style={{ marginTop: r.refFiles?.length ? 10 : 0 }}>{linkify(r.ref)}</div>}
        </div>
      )}
    </div>
  );
}
