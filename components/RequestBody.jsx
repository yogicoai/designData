'use client';
/* 요청서 내용 — 상세 팝업의 [요청서] 탭 (2026-12-04 Drawer 에서 나눔 · 담당 팀은 이 탭이 첫 화면)
   요청 때 적은 그대로: 기본 → 목표 · 조건 → 기획안(고정 칸 + 그 밖의 내용 / 간단 요청은 할 일) → 산출물 → 이미지 · 첨부 */
import { useEffect, useRef, useState } from 'react';
import { RefImg, Tag } from './ui';
import { MarksBlock } from './MarkEditor';
import { FileList } from './Attach';
import { RefList } from './RefProjects';
import { sanitizeHtml } from '@/lib/client/sanitize';
import { tidyPlan } from '@/lib/client/plan';
import { formOf, aimLabel, copyRows, copyAll, splitOn, splitFields, byOf, stampText, typeText, itemName, itemFixed, itemQty, itemsTotal, byStores, storeName, PAGE_URL } from '@/lib/shared/forms';
import { fmt } from '@/lib/shared/dates';
import { chList, LIVE_BY_STAFF } from '@/lib/shared/model';
import { teamsOf, teamColor } from '@/lib/shared/constants';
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

/* 한 줄 = [이름, 값, 주소를 링크로, 등록 시각 글, 줄 클래스(빨간 촉박 표시 등)] */
function KV({ pairs }) {
  const rows = pairs.filter((p) => p[1] && (!Array.isArray(p[1]) || p[1].length));
  if (!rows.length) return null;
  return (
    <dl className="kv">
      {rows.map(([k, v, link, at, cls, id]) => [<dt key={(id || k) + 't'} className={cls || undefined}>{k}</dt>, <dd key={(id || k) + 'd'} className={cls || undefined}>{link ? linkify(v) : v}{at && <small className="kv-at">{at}</small>}</dd>])}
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
      tidyPlan(el);
      el.querySelectorAll('img').forEach((i) => {
        i.addEventListener('click', () => onZoom(i.src));
        i.addEventListener('error', () => { const s = document.createElement('span'); s.className = 'hint'; s.textContent = '[이미지를 불러올 수 없어요]'; i.replaceWith(s); });
      });
    } else el.textContent = r.plan || '';
  }, [r.planHtml, r.plan, onZoom]);
  return <div ref={ref} className={'doc doc-view doc-panel' + (r.planHtml ? '' : ' plain')} />;
}

export default function RequestBody({ r, toast, onZoom, rowMap, onOpen, devFirst }) {
  const cfg = formOf(r.team);
  const quick = r.kind === 'quick';
  const stores = byStores(r.items); // 매장별로 모아 보기 (VMD, 12-28) — 매장마다 포장 · 발송할 때
  const [perStore, setPerStore] = useState(false);
  // 위치 표시가 있는 이미지는 표시와 함께 크게 보이므로 작은 그림에서는 뺌
  const plainImgs = (r.refImages || []).filter((id) => !(r.marks || []).some((m) => m.src === '/api/files/' + id) && !r.heroImages?.includes(id));
  const refN = (r.refImages || []).filter((id) => !r.heroImages?.includes(id)).length;
  const tl = teamsOf(r);
  // 기획안 내용 = 고정 칸(copy 글을 칸으로 나눠 한 줄씩, 12-09) + 그 밖의 내용(자유 글). 예전 자유 글 copy 는 '문구 · 카피' 한 줄
  // 주소는 눌러서 열리게(이벤트페이지 노출상품 URL 등 — 12-09) · 쿠폰 번호 · 노출상품 URL 은 값 아래에 '12/23 15:20 등록'(copyAt)
  const split = !quick && splitOn(cfg, teamsOf(r)); // 디자인 + 개발 — 작성 화면처럼 팀별로 나눔 (12-29)
  // 두 팀이 같이 보는 칸(혜택 · 가격)만 딱지 — 나머지는 묶음 제목으로 알 수 있음
  const by = (list) => split && list.length > 1 && <span className="cp-by">{list.map((t) => <i key={t} style={{ '--tc': teamColor(t) }}>{t}</i>)}</span>;
  const raw = quick ? [] : copyRows(cfg.copy, r.copy);
  const heroImgs = r.heroImages || []; // 대표 상품 이미지 — '대표 상품' 줄에
  if (heroImgs.length && !raw.some((x) => x[2] === 'hero')) raw.push(['대표 상품', '', 'hero']);
  const cpRow = ([label, v, k]) => [split ? <>{label}{by(byOf(copyAll(cfg.copy).find((x) => x.k === k)))}</> : label, k === 'hero' && heroImgs.length ? <>
    {linkify(v)}
    <div className="thumbs sm">{heroImgs.map((id) => <div className="thumb" key={id}><RefImg src={'/api/files/' + id} onZoom={onZoom} /></div>)}</div>
  </> : v, !(k === 'hero' && heroImgs.length), stampText(r.copyAt?.[k]), '', k];
  const cpRows = raw.map(cpRow);
  const parts = split ? splitFields(cfg, raw.map((x) => ({ ...copyAll(cfg.copy).find((y) => y.k === x[2]), row: cpRow(x) }))) : null;
  // 기획안 · 원본 자료(12-09 — 디자인 · VMD): 링크(files) + 첨부 파일(refFiles)을 기획안 칸 바로 아래 한 줄로. 개발 · 간단 요청은 예전 자리
  const src = !quick && cfg.copy && cfg.source;
  const srcRow = src && (r.files || r.refFiles?.length) ? [[src.label, <>
    {r.files && <div>{linkify(r.files)}</div>}
    {!!r.refFiles?.length && <FileList files={r.refFiles} toast={toast} />}
  </>, false, '', '', 'src']] : [];
  const hasDoc = !!(r.planHtml || r.plan);
  const rowsOf = (list) => list.map((x) => x.row);
  const secs = split && (hasDoc || cpRows.length || srcRow.length) ? [
    <div className="fp-sec" key="plan"><h4>{cfg.split.parts.디자인.title}</h4>
      <KV pairs={rowsOf(parts.first)} />
      {hasDoc && <><p className="fp-cap">{cfg.split.plan}</p><PlanDoc r={r} onZoom={onZoom} /></>}
      {(parts.rest.length > 0 || srcRow.length > 0) && <div className={hasDoc ? 'fp-after' : undefined}><KV pairs={[...rowsOf(parts.rest), ...srcRow]} /></div>}
    </div>,
    parts.dev.length > 0 && <div className="fp-sec" key="plan-dev"><h4>{cfg.split.parts.개발.title}</h4><KV pairs={rowsOf(parts.dev)} /></div>,
  ] : null;
  // 개발 담당이 보면 '개발에 필요한 내용'부터 (12-30)
  const plan = secs ? (devFirst ? secs.reverse() : secs) : (hasDoc || cpRows.length || srcRow.length) ? (
    <div className="fp-sec" key="plan"><h4>{quick ? '할 일' : cfg.plan.label}</h4>
      <KV pairs={[...cpRows, ...srcRow]} />
      {hasDoc && (cpRows.length > 0 || srcRow.length > 0) && <p className="fp-cap">{cfg.plan.more || '그 밖의 내용'}</p>}
      {hasDoc && <PlanDoc r={r} onZoom={onZoom} />}
    </div>
  ) : null;
  const aim = [r.place, r.goal, r.target, r.meet, !src && r.files].some(Boolean) ? (
    <div className="fp-sec" key="aim">
      <KV pairs={[
        [cfg.place?.label || '설치 장소', r.place],
        [aimLabel(r.team, 'goal'), r.goal],
        [aimLabel(r.team, 'target'), r.target],
        ['미팅 희망', r.meet ? '시작하기 전에 미팅을 원해요' : ''],
        ['자료 링크', src ? '' : r.files, true],
      ]} />
    </div>
  ) : null;
  // 촉박 접수(요청 때 · 고칠 때 '일정이 촉박한 이유'를 적은 요청) — 희망 일정과 그 사유를 빨갛게, 사유는 일정 바로 아래 (12-09)
  const when = [r.draft ? `${cfg.draft.short} ${fmt(r.draft)}` : '', r.live ? `${cfg.live.short} ${fmt(r.live)}` : r.liveBy === 'staff' ? `완료 날짜 ${LIVE_BY_STAFF} (담당자가 정해요)` : ''].filter(Boolean).join(' · ');
  const urg = !!r.urgent;
  const items = !!r.items?.length && (
    <div className="fp-sec">
      <h4>{[`${cfg.items.label} · ${r.items.length}종`, itemsTotal(r.items, cfg.byStore ? '장' : '개')].filter(Boolean).join(' · ')}</h4>
      {stores.length > 0 && (
        <div className="seg ditems-by" role="group" aria-label="산출물 보기">
          <button type="button" aria-pressed={!perStore} onClick={() => setPerStore(false)}>제작물별</button>
          <button type="button" aria-pressed={perStore} onClick={() => setPerStore(true)}>매장별</button>
        </div>
      )}
      {stores.length > 0 && perStore ? (
        <ul className="ditems">
          {stores.map((g) => (
            <li key={g.name}>
              <div>
                <b>{g.name}</b>
                <span className="dstores">{g.rows.map((x, i) => <span key={i}>{[x.name, x.size].filter(Boolean).join(' ')}{x.n != null && <b>{x.n}</b>}</span>)}</span>
              </div>
              <span className="q">{g.qty == null ? '매장별 고정' : `${g.qty}장`}</span>
            </li>
          ))}
        </ul>
      ) : <ul className="ditems">
        {r.items.map((x, i) => (
          <li key={i}>
            <div>
              <b>{itemName(x)}</b>
              <small>{[itemFixed(x) ? '전매장' : x.size || '규격 미정', x.note].filter(Boolean).join(' · ')}</small>
              {!!x.stores?.length && <span className="dstores">{x.stores.map((s) => <span key={s.k}>{storeName(s)}<b>{s.n}</b></span>)}</span>}
            </div>
            <span className="q">{itemQty(x)}</span>
          </li>
        ))}
      </ul>}
    </div>
  );

  return (
    <div className="fp-body">
      <div className="fp-sec first">
        <KV pairs={[
          ['요청일', fmt(r.requestDate)],
          ['희망 일정', when && urg ? <>{when}<Tag ic="clock" title="일정이 촉박한 요청이에요">촉박</Tag></> : when, false, '', urg ? 'kv-urg' : ''],
          ['촉박 사유', r.urgent, false, '', 'kv-urg kv-why'],
          ['요청한 팀', tl.join(' + ')],
          ['유형', [typeText(r), quick ? '' : chList(r).join(', ')].filter(Boolean).join(' · ')],
          [PAGE_URL.short, r.url, true], // 수정할 페이지 URL (12-10 — 개발) · 누르면 새 창
          // 예전 대표 상품 줄(12-07 ~ 12-09 기획전 · 첫 줄 = 메인)이 남은 요청만 — 지금은 기획안 '대표 상품' 칸
          ['대표 상품', r.products?.length ? (
            <ol className="dheroes">
              {r.products.map((p, i) => <HeroItem key={i} p={p} i={i} n={r.products.length} />)}
            </ol>
          ) : null],
        ]} />
      </div>
      {cfg.byStore && items /* VMD 는 요청서처럼 제작물 · 매장 · 수량 먼저 */}
      {quick ? plan : aim}
      {quick && (r.where || r.now || r.change) && <div className="fp-sec"><KV pairs={[['어디', r.where], ['지금', r.now], ['바꿀 것', r.change]]} /></div>}
      {quick ? aim : plan}
      {!cfg.byStore && items}
      {(refN > 0 || (!src && !!r.refFiles?.length) || r.ref) && (
        <div className="fp-sec">
          <h4>{[refN || r.ref ? (quick ? '캡처' : cfg.refs.short) : '', !src && r.refFiles?.length ? `첨부 파일 ${r.refFiles.length}개` : ''].filter(Boolean).join(' · ')}</h4>
          {!!r.marks?.length && <MarksBlock marks={r.marks} onZoom={onZoom} />}
          {plainImgs.length > 0 && (
            <div className="thumbs" style={{ marginTop: r.marks?.length ? 10 : 0, marginBottom: r.ref ? 12 : 0 }}>
              {plainImgs.map((id) => <div className="thumb" key={id}><RefImg src={'/api/files/' + id} onZoom={onZoom} /></div>)}
            </div>
          )}
          {!src && <FileList files={r.refFiles} toast={toast} />}
          {r.ref && <div className="memo" style={{ marginTop: !src && r.refFiles?.length ? 10 : 0 }}>{linkify(r.ref)}</div>}
        </div>
      )}
      {/* 참고 프로젝트 (12-11) — 진행했던 요청 링크. 누르면 그 요청이 열림 */}
      {!!r.refReqs?.length && (
        <div className="fp-sec" id="d-refreqs">
          <h4>{`참고 프로젝트 ${r.refReqs.length}개`}</h4>
          <RefList ids={r.refReqs} rowMap={rowMap} onOpen={onOpen} />
        </div>
      )}
    </div>
  );
}
