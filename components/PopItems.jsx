'use client';
/* VMD 산출물 — 제작물 종류 → 규격 → 매장 → 매장별 수량 (12-24 VMD 팀 순서도 3단계). 제작물마다 카드 하나.
   전사 프로모션 POP(fixed)는 전매장 고정이라 비고만 받음. 매장 이름은 매장 DB 에서(/api/stores), 없는 팝업은 이름을 적음.
   한 줄 = { kind, name?, size, qty(합계), note, stores: [{ k, n, pop? }] } — _ 로 시작하는 값은 화면에서만 씀.
   새로 생긴 칸의 커서는 autoFocus 로(칸이 그려지는 순간 들어가서 첫 글자가 안 빠짐) */
import { useEffect, useRef } from 'react';
import { Icon } from './ui';
import { SIDES, NO_STORE, splitSize, joinSize, itemName, itemMiss, storeName } from '@/lib/shared/forms';

let seq = 0;
const key = () => 'p' + ++seq;
export const popLoad = (x) => ({ ...x, stores: (x.stores || []).map((s) => ({ ...s, n: s.n || '', _s: key() })) });
export function popBody(x) {
  const stores = (x.stores || []).map((s) => ({ k: s.k.trim(), n: Number(s.n) || 0, ...(s.pop ? { pop: true } : {}) }));
  return {
    kind: x.kind, ...(x.name?.trim() ? { name: x.name.trim() } : {}), size: (x.size || '').trim(),
    qty: stores.length ? stores.reduce((a, s) => a + s.n, 0) : Number(x.qty) || 1,
    note: (x.note || '').trim(), ...(stores.length ? { stores } : {}),
  };
}
const sumOf = (x) => (x.stores || []).reduce((a, s) => a + (Number(s.n) || 0), 0);

const Pick = ({ type = 'checkbox', name, on, onChange, children }) => (
  <label><input type={type} name={name} checked={on} onChange={onChange} /><span>{children}</span></label>
);

function SizeCell({ it, kd, patch }) {
  const { base, side } = splitSize(it.size);
  const own = !!kd.own && (it._own || (!!base && !kd.sizes.includes(base)));
  const sd = side || it._side || '단면';
  const put = (b, s = sd) => joinSize(b, kd.side ? s : '');
  const old = !own && base && !kd.sizes.includes(base) ? [base] : []; // 예전 양식에서 고른 규격
  return (
    <div className="f full">
      <span className="lbl">규격</span>
      <div className="pk-size">
        <div className="chips" role="radiogroup" aria-label={`${itemName(it)} 규격`}>
          {[...kd.sizes, ...old].map((z) => <Pick key={z} type="radio" name={'sz-' + it._k} on={!own && base === z} onChange={() => patch({ size: put(z), _own: false, _base: undefined })}>{z}</Pick>)}
          {kd.own && <Pick type="radio" name={'sz-' + it._k} on={own} onChange={() => patch({ size: '', _own: true, _base: '', _side: sd })}>직접 입력</Pick>}
        </div>
        {kd.side && (
          <div className="chips side" role="radiogroup" aria-label={`${itemName(it)} 단면 · 양면`}>
            {SIDES.map((s) => <Pick key={s} type="radio" name={'sd-' + it._k} on={!!(base || own || it._side) && sd === s} onChange={() => patch({ size: put(own ? it._base ?? base : base, s), _side: s })}>{s}</Pick>)}
          </div>
        )}
      </div>
      {own && <input type="text" id={'sz-' + it._k} autoFocus={it._own} aria-label={`${itemName(it)} 규격 직접 입력`} placeholder="예) 600×900mm" value={it._base ?? base} onChange={(e) => patch({ size: put(e.target.value), _own: true, _base: e.target.value })} />}
    </div>
  );
}

function StoreCell({ it, type, stores, patch, old }) {
  const { fixed, pop } = stores;
  const list = it.stores || [];
  const rank = (s) => { const i = [...fixed, ...pop].indexOf(s.k); return s._own || i < 0 ? (s.k === NO_STORE && !s.pop ? 900 : 500) : i; };
  const put = (next) => patch({ stores: next.map((s, i) => [s, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([s]) => s) });
  const typed = (s) => s._own || (s.pop && !pop.includes(s.k)); // 이름을 적은 팝업
  const on = (k) => list.some((s) => s.k === k && !typed(s));
  const add = (k, more) => ({ k, n: '', _s: key(), ...more });
  const toggle = (k, more) => put(on(k) ? list.filter((s) => s.k !== k || typed(s)) : [...list, add(k, more)]);
  const all = fixed.length > 0 && fixed.every(on);
  const setOne = (id, p) => patch({ stores: list.map((s) => (s._s === id ? { ...s, ...p } : s)) });
  const ownNew = () => put([...list, add('', { pop: true, _own: true, _new: true })]);
  // 다른 매장으로 문을 닫은 곳 — 예전 요청을 고칠 때만
  const gone = list.filter((s) => !s.pop && !typed(s) && s.k !== NO_STORE && !fixed.includes(s.k) && !pop.includes(s.k));
  return (<>
    <div className="f full">
      <span className="lbl">매장 선택<span className="req">*</span><small className="opt">여러 곳을 고를 수 있어요</small></span>
      <div className="chips" role="group" aria-label={`${itemName(it)} 매장`}>
        {fixed.length > 0 && <Pick on={all} onChange={() => put(all ? list.filter((s) => typed(s) || !fixed.includes(s.k)) : [...list, ...fixed.filter((k) => !on(k)).map((k) => add(k))])}>전매장</Pick>}
        {fixed.map((k) => <Pick key={k} on={on(k)} onChange={() => toggle(k)}>{k}</Pick>)}
        {gone.map((s) => <Pick key={s.k} on onChange={() => toggle(s.k)}>{s.k}</Pick>)}
        {(type === '기타' || on(NO_STORE)) && <Pick on={on(NO_STORE)} onChange={() => toggle(NO_STORE)}>매장 외 (B2B 등)</Pick>}
      </div>
      <div className="pk-pop">
        <span className="pk-cap">팝업</span>
        <div className="chips" role="group" aria-label={`${itemName(it)} 팝업`}>
          {pop.map((k) => <Pick key={k} on={on(k)} onChange={() => toggle(k, { pop: true })}>{k}</Pick>)}
          <button type="button" className="pk-add" onClick={ownNew}>+ 이름 직접 입력</button>
        </div>
      </div>
      {list.filter(typed).map((s) => (
        <div className="pk-own" key={s._s}>
          <input type="text" id={'st-' + s._s} autoFocus={s._new} maxLength={40} aria-label="팝업 이름" placeholder="팝업 이름 — 예) 갤러리아 광교" value={s.k} onChange={(e) => setOne(s._s, { k: e.target.value, _own: true })} />
          <button type="button" className="btn ghost icon-btn" aria-label={`${s.k || '이름 없는'} 팝업 빼기`} onClick={() => put(list.filter((y) => y._s !== s._s))}><Icon name="close" size={16} /></button>
        </div>
      ))}
    </div>
    <div className="f full">
      <div className="f-row"><span className="lbl">매장별 수량<span className="req">*</span></span>{list.length > 0 && <b className="pk-sum">{`합계 ${sumOf(it)}장`}</b>}</div>
      {list.length ? (
        <div className="pk-qtys">
          {list.map((s) => (
            <label key={s._s}><span>{storeName(s)}</span>
              <input type="number" min="1" max="9999" inputMode="numeric" placeholder="0" value={s.n} onChange={(e) => setOne(s._s, { n: e.target.value })} /></label>
          ))}
        </div>
      ) : <span className="hint">{old ? `예전 양식으로 적은 수량은 ${it.qty}개예요.\n매장을 고르면 매장별로 적을 수 있어요.` : '매장을 고르면 매장마다 수량 칸이 나와요.'}</span>}
    </div>
  </>);
}

export default function PopItems({ cfg, items, setItems, err, was = [], type, stores, onTouch }) {
  const box = useRef(null);
  useEffect(() => { if (err) box.current?.querySelector('.pk-card.bad')?.scrollIntoView({ block: 'center' }); }, [err]);
  const patch = (k) => (p) => { setItems((c) => c.map((x) => (x._k === k ? { ...x, ...p } : x))); onTouch(); };
  const blank = (kind) => ({ _k: key(), _new: true, kind, size: cfg.kmap[kind].size || '', qty: 1, note: '', stores: [] });
  function add(kind, after) {
    const x = blank(kind);
    setItems((c) => { const i = after ? c.findIndex((y) => y._k === after) + 1 : c.length; return [...c.slice(0, i), x, ...c.slice(i)]; });
    onTouch();
    setTimeout(() => document.getElementById('pk-' + x._k)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 0);
  }
  const written = (x) => !!(x.name?.trim() || x.note?.trim() || x.stores?.length);
  function drop(list) {
    if (list.some(written) && !window.confirm(`‘${itemName(list[0])}’에 적은 매장과 수량을 지울까요?`)) return;
    setItems((c) => c.filter((x) => !list.includes(x)));
    onTouch();
  }
  const miss = new Map(err ? items.map((x) => [x._k, itemMiss(cfg, popBody(x), was)]) : []);
  const some = [...miss.values()].some(Boolean);
  const counted = items.filter((x) => !cfg.kmap[x.kind]?.fixed);
  const total = counted.reduce((a, x) => a + (x.stores?.length ? sumOf(x) : 0), 0);

  return (
    <div className="f full" id="items-field" ref={box}>
      <div className="f-row"><span className="lbl">제작물 종류<span className="req">*</span></span>
        <span className="items-sum">{[items.length && `${items.length}종`, total && `총 ${total}장`].filter(Boolean).join(' · ')}</span></div>
      <div className={'chips pk-kinds' + (err && !some ? ' bad' : '')} role="group" aria-label="제작물 종류">
        {cfg.kinds.filter((k) => !k.free).map((k) => {
          const mine = items.filter((x) => x.kind === k.k);
          return <Pick key={k.k} on={mine.length > 0} onChange={() => (mine.length ? drop(mine) : add(k.k))}>{k.k}</Pick>;
        })}
        {cfg.kinds.filter((k) => k.free).map((k) => <button key={k.k} type="button" className="pk-add" onClick={() => add(k.k)}>+ 직접 입력</button>)}
      </div>
      {err && !some && <span className="err" role="alert">{err}</span>}
      {items.map((it) => {
        const kd = cfg.kmap[it.kind];
        const bad = miss.get(it._k);
        const set = patch(it._k);
        const nm = kd?.free ? it.name?.trim() || '직접 입력' : itemName(it);
        return (
          <section key={it._k} id={'pk-' + it._k} className={'pk-card' + (bad ? ' bad' : '')} aria-label={nm}>
            <header>
              <b>{nm}</b><small>{kd?.fixed ? '전매장' : it.size}</small>
              {kd && !kd.fixed && !kd.free && <button type="button" className="linkbtn" onClick={() => add(it.kind, it._k)}>다른 규격 추가</button>}
              <button type="button" className="linkbtn dim" aria-label={`${nm} 빼기`} onClick={() => drop([it])}>빼기</button>
            </header>
            {kd?.free && (
              <div className="f full"><label htmlFor={'nm-' + it._k}>제작물 이름<span className="req">*</span></label>
                <input type="text" id={'nm-' + it._k} autoFocus={it._new} maxLength={60} placeholder="예) 현수막, 테이블 배너" value={it.name || ''} onChange={(e) => set({ name: e.target.value })} /></div>
            )}
            {kd?.fixed && <p className="pk-fix">{'전매장에 들어가요.\n규격과 수량은 매장별로 정해져 있어서 적지 않아도 돼요.'}</p>}
            {kd && !kd.fixed && <SizeCell it={it} kd={kd} patch={set} />}
            {kd && !kd.fixed && <StoreCell it={it} type={type} stores={stores} patch={set} old={!it.stores?.length && was.some((o) => o.kind === it.kind && !o.stores?.length)} />}
            {!kd && ( // 12-24 전 양식의 종류(예: '오프라인 매장 롯데안산') — 고칠 때만 나옴
              <div className="pk-old">
                <label><span>규격</span><input type="text" value={it.size || ''} onChange={(e) => set({ size: e.target.value })} /></label>
                <label><span>수량</span><input type="number" min="1" max="9999" value={it.qty} onChange={(e) => set({ qty: e.target.value })} /></label>
              </div>
            )}
            <div className="f full"><label htmlFor={'nt-' + it._k}>비고<small className="opt">선택</small></label>
              <input type="text" id={'nt-' + it._k} maxLength={300} placeholder={cfg.items.notePh} value={it.note || ''} onChange={(e) => set({ note: e.target.value })} /></div>
            {bad && <span className="err" role="alert">{bad}</span>}
          </section>
        );
      })}
    </div>
  );
}
