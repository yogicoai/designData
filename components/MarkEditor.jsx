'use client';
/* 수정 위치 표시 (2026-12-02)
   사용자: "수정 요청할 때 완성된 시안이면 이미지를 가져와서 부분을 클릭하거나 위치를 잡아서" ·
           "말로 하는 것보다 항상 이미지 안에 '이 부분 수정 · 이 순서 수정' 으로 얘기해 주는 게 맞다"
   완성본이나 붙인 캡처 위에
     - 누르기 = 번호 점 · 끌기 = 영역(네모)
     - [옮기기 · 순서] 고르고 끌기 = 화살표 ('이걸 여기로', 순서 바꾸기)
   표시마다 메모 한 줄 → 수정 요청 글 · 간단 요청 · 요청서 첨부에 같이 붙음. 모양은 lib/shared/marks.js */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './ui';
import { circled, markType, MARK_MAX, MARK_TYPES } from '@/lib/shared/marks';

const r1 = (v) => Math.round(Math.min(100, Math.max(0, v)) * 10) / 10;
const PH = {
  pin: '어떻게 고칠까요? 예: 띄어쓰기 ‘겨울엔 요기보’',
  box: '이 영역을 어떻게? 예: 사진을 더 밝게 · 다른 컷으로',
  arrow: '어디로 옮길까요? 예: 이 버튼을 여기로 · 2번과 3번 순서 바꾸기',
};

/* 이미지 상자의 px 크기 — 화살표 머리가 늘어나 보이지 않게 SVG 는 px 로 그림 */
function useBoxSize(ref) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const upd = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

function Arrow({ m, w, h, cls }) {
  const x1 = (m.x / 100) * w, y1 = (m.y / 100) * h, x2 = (m.x2 / 100) * w, y2 = (m.y2 / 100) * h;
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 2) return null;
  const a = Math.atan2(y2 - y1, x2 - x1);
  const L = Math.min(16, len * 0.6), W = L * 0.55;
  const bx = x2 - L * Math.cos(a), by = y2 - L * Math.sin(a);
  const px = -Math.sin(a) * W, py = Math.cos(a) * W;
  return (
    <g className={'mk-arrow' + cls}>
      <line x1={x1} y1={y1} x2={bx} y2={by} />
      <polygon points={`${x2},${y2} ${bx + px},${by + py} ${bx - px},${by - py}`} />
    </g>
  );
}

/* 표시 그리기 — marks 는 [{ ...표시, no(보이는 번호) }] · hl = 강조할 번호 · draft = 끄는 중인 모양 */
function Shapes({ marks, size, hl, draft }) {
  const cls = (m) => (m.done ? ' done' : '') + (hl && hl === m.no ? ' hl' : '');
  const arrows = marks.filter((m) => markType(m) === 'arrow');
  return (
    <>
      {size.w > 0 && (arrows.length > 0 || draft?.t === 'arrow') && (
        <svg className="mk-svg" width={size.w} height={size.h} aria-hidden="true">
          {arrows.map((m) => <Arrow key={m.no} m={m} w={size.w} h={size.h} cls={cls(m)} />)}
          {draft?.t === 'arrow' && <Arrow m={draft} w={size.w} h={size.h} cls=" draft" />}
        </svg>
      )}
      {draft?.t === 'box' && <span className="mk-box draft" style={{ left: `${draft.x}%`, top: `${draft.y}%`, width: `${draft.w}%`, height: `${draft.h}%` }} />}
      {marks.map((m) => (markType(m) === 'box' ? (
        <span key={m.no} className={'mk-box' + cls(m)} style={{ left: `${m.x}%`, top: `${m.y}%`, width: `${m.w}%`, height: `${m.h}%` }}>
          <span className={'mk-pin' + cls(m)}>{m.done ? '✓' : m.no}</span>
        </span>
      ) : (
        <span key={m.no} className={'mk-pin' + (markType(m) === 'arrow' ? ' from' : '') + cls(m)} style={{ left: `${m.x}%`, top: `${m.y}%` }}>{m.done ? '✓' : m.no}</span>
      )))}
    </>
  );
}

/* 번호별 메모 (보기) */
function Notes({ list, onToggle, hl, setHl }) {
  return (
    <ol className="mk-notes">
      {list.map((m) => {
        const t = markType(m);
        return (
          <li key={m.no} className={(m.done ? 'done' : '') + (hl === m.no ? ' hl' : '')} onMouseEnter={() => setHl?.(m.no)} onMouseLeave={() => setHl?.(null)}>
            <b>{circled(m.no)}</b>
            <span>{t !== 'pin' && <em className={'mk-t ' + t}>{MARK_TYPES[t]}</em>}{m.note || '(메모 없음)'}{m.done && <small>{` · 반영 ${m.doneBy || ''}`}</small>}</span>
            {onToggle && <button type="button" className={'mk-check' + (m.done ? ' on' : '')} onClick={() => onToggle(m.idx, !m.done)}>{m.done ? '✓ 반영' : '반영 표시'}</button>}
          </li>
        );
      })}
    </ol>
  );
}

/* 보기: 이미지 위 표시 + 아래 번호별 메모 (start = 이 이미지 첫 번호). 이미지를 누르면 크게(표시 그대로) */
export function MarkView({ src, marks, start = 1, onZoom, small, onToggle }) {
  const ref = useRef(null);
  const size = useBoxSize(ref);
  const [big, setBig] = useState(false);
  const [hl, setHl] = useState(null);
  // 가로로 아주 긴 이미지(띠배너 · PC 배너 캡처, 가로:세로 2.5 이상)는 옆 칸(260px)에 두면 너무 납작해져서 칸 전체 너비로
  const [wide, setWide] = useState(false);
  const checkWide = (img) => { if (img?.naturalWidth) setWide(img.naturalWidth >= img.naturalHeight * 2.5); };
  useEffect(() => { checkWide(ref.current?.querySelector('img')); }, [src]);
  const list = marks.map((m, i) => ({ ...m, no: start + i }));
  return (
    <div className={'mk-view' + (small ? ' sm' : '') + (wide && !small ? ' wide' : '')}>
      <div className="mk-img" ref={ref}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="수정 위치 표시" title="눌러서 크게 보기" onClick={() => setBig(true)} onLoad={(e) => checkWide(e.currentTarget)} />
        <Shapes marks={list} size={size} hl={hl} />
      </div>
      {!small && <Notes list={list} onToggle={onToggle} hl={hl} setHl={setHl} />}
      {big && <MarkEditor readOnly src={src} marks={list} onToggle={onToggle} onZoom={onZoom} onClose={() => setBig(false)} />}
    </div>
  );
}

/* 글 하나의 표시를 이미지별로 묶어 차례로 (번호는 글 안에서 이어짐) */
export function MarksBlock({ marks, onZoom, onToggle, small }) {
  if (!marks?.length) return null;
  const groups = [];
  for (const [idx, m0] of marks.entries()) {
    const m = { ...m0, idx };
    let g = groups.find((x) => x.src === m.src);
    if (!g) { g = { src: m.src, list: [] }; groups.push(g); }
    g.list.push(m);
  }
  let n = 1;
  return (
    <div className="mk-block">
      {groups.map((g) => { const start = n; n += g.list.length; return <MarkView key={g.src} src={g.src} marks={g.list} start={start} onZoom={onZoom} onToggle={onToggle} small={small} />; })}
    </div>
  );
}

/* 표시 목록을 이미지 순서를 지키며 한 이미지 것만 바꿈 (번호가 뒤섞이지 않게) */
export function replaceMarks(cur, src, list) {
  const order = [...new Set(cur.map((m) => m.src))];
  if (!order.includes(src)) order.push(src);
  return order.flatMap((s) => (s === src ? list.map((m) => ({ ...m, src })) : cur.filter((m) => m.src === s)));
}
/* 그 이미지 표시의 첫 번호 */
export function startOf(cur, src) {
  const order = [...new Set(cur.map((m) => m.src))];
  let n = 1;
  for (const s of order) { if (s === src) return n; n += cur.filter((m) => m.src === s).length; }
  return n;
}

/* 찍기(readOnly 면 크게 보기)
   - 누르기 = 번호 점 · 끌기 = 영역 / [옮기기 · 순서] 끌기 = 화살표
   - 표시마다 메모, ✕ 로 빼기, Ctrl+Z = 마지막 표시 빼기 */
export default function MarkEditor({ src, name, marks: initial, start = 1, onDone, onClose, readOnly, onToggle, onZoom, max = MARK_MAX }) {
  const [marks, setMarks] = useState(() => (readOnly ? [] : (initial || []).map(({ no, idx, ...m }) => ({ ...m }))));
  const [tool, setTool] = useState('mark');
  const [draft, setDraft] = useState(null);
  const [hl, setHl] = useState(null);
  const [tall, setTall] = useState(false);
  const [tip, setTip] = useState('');
  const boxRef = useRef(null);
  const drag = useRef(null);
  const noteRefs = useRef([]);
  const focusNext = useRef(-1);
  const size = useBoxSize(boxRef);
  const list = readOnly ? initial || [] : marks.map((m, i) => ({ ...m, no: start + i }));
  const dirty = !readOnly && JSON.stringify(marks) !== JSON.stringify((initial || []).map(({ no, idx, ...m }) => m));

  const tryClose = () => { if (!dirty || window.confirm('표시한 내용을 넣지 않고 닫을까요?')) onClose(); };
  const closeRef = useRef(tryClose);
  closeRef.current = tryClose;
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closeRef.current(); return; }
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if (!readOnly && !typing && (e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); setMarks((cur) => cur.slice(0, -1)); }
    };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [readOnly]);
  useEffect(() => {
    if (focusNext.current < 0) return;
    noteRefs.current[focusNext.current]?.focus({ preventScroll: false });
    focusNext.current = -1;
  }, [marks.length]);

  const pt = (e) => {
    const b = boxRef.current.getBoundingClientRect();
    return { px: e.clientX - b.left, py: e.clientY - b.top, x: r1(((e.clientX - b.left) / b.width) * 100), y: r1(((e.clientY - b.top) / b.height) * 100) };
  };
  const shapeOf = (a, b) => (tool === 'arrow'
    ? { t: 'arrow', x: a.x, y: a.y, x2: b.x, y2: b.y }
    : { t: 'box', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: r1(Math.abs(b.x - a.x)), h: r1(Math.abs(b.y - a.y)) });
  function add(shape) {
    if (marks.length >= max) { setTip(`표시는 ${max}곳까지예요.`); return; }
    focusNext.current = marks.length;
    setMarks((cur) => [...cur, { src, note: '', ...shape }]);
    setTip('');
  }
  function down(e) {
    if (readOnly || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    try { boxRef.current.setPointerCapture(e.pointerId); } catch {}
    drag.current = { id: e.pointerId, a: pt(e), moved: false };
  }
  function move(e) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const b = pt(e);
    if (!d.moved && Math.hypot(b.px - d.a.px, b.py - d.a.py) < 8) return;
    d.moved = true;
    setDraft(shapeOf(d.a, b));
  }
  function up(e) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setDraft(null);
    const b = pt(e);
    if (!d.moved) {
      if (tool === 'arrow') setTip('옮기기는 옮길 것에서 옮길 곳까지 끌어서 그려요.');
      else add({ x: d.a.x, y: d.a.y });
      return;
    }
    const s = shapeOf(d.a, b);
    if (s.t === 'box' && (s.w < 1 || s.h < 1)) add({ x: r1((d.a.x + b.x) / 2), y: r1((d.a.y + b.y) / 2) }); // 거의 선이면 점으로
    else if (s.t === 'arrow' && Math.abs(s.x2 - s.x) + Math.abs(s.y2 - s.y) < 1.5) setTip('조금 더 길게 끌어 주세요.');
    else add(s);
  }
  const cancel = () => { drag.current = null; setDraft(null); };
  const set = (i, note) => setMarks((cur) => cur.map((m, j) => (j === i ? { ...m, note } : m)));
  const drop = (i) => setMarks((cur) => cur.filter((_, j) => j !== i));

  const guide = tool === 'arrow' ? '옮길 것에서 옮길 곳까지 끌어 주세요 — 위치 이동 · 순서 바꾸기' : '고칠 곳을 누르면 번호, 끌면 영역(네모)이 표시돼요';
  return (
    <div className="modal-bg mk-bg" role="dialog" aria-modal="true" aria-label={readOnly ? '수정 위치 보기' : '고칠 곳 표시'} onClick={(e) => { if (e.target === e.currentTarget) tryClose(); }}>
      <div className={'mk-editor' + (readOnly ? ' ro' : '')}>
        <div className="mk-top">
          <b>{readOnly ? '수정 위치 보기' : '고칠 곳 표시'}</b>
          {!readOnly && (
            <div className="mk-tools" role="group" aria-label="표시 도구">
              <button type="button" aria-pressed={tool === 'mark'} onClick={() => { setTool('mark'); setTip(''); }}><span className="tg">●▢</span>점 · 영역</button>
              <button type="button" aria-pressed={tool === 'arrow'} onClick={() => { setTool('arrow'); setTip(''); }}><span className="tg">→</span>옮기기 · 순서</button>
            </div>
          )}
          <span className={'hint' + (tip ? ' tip' : '')}>{tip || (readOnly ? name || '' : `${name ? name + ' — ' : ''}${guide}`)}</span>
          {readOnly && onZoom && <button type="button" className="btn ghost sm" onClick={() => { onClose(); onZoom(src); }}>원본 · 받기</button>}
          <button type="button" className="btn ghost icon-btn" aria-label="닫기" onClick={tryClose}><Icon name="close" size={18} /></button>
        </div>
        <div className="mk-body">
          <div className="mk-stage">
            <div
              ref={boxRef}
              className={'mk-img' + (readOnly ? '' : ' edit') + (tool === 'arrow' ? ' arrow' : '') + (tall ? ' tall' : '')}
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={name || '이미지'} draggable={false} onLoad={(e) => { const im = e.currentTarget; setTall(im.naturalWidth > 0 && im.naturalHeight / im.naturalWidth > 1.6); }} />
              <Shapes marks={list} size={size} hl={hl} draft={draft} />
            </div>
          </div>
          <div className="mk-side">
            {readOnly ? <Notes list={list} onToggle={onToggle} hl={hl} setHl={setHl} /> : (
              <>
                {!marks.length && (
                  <div className="mk-guide">
                    <p><span className="g-ic">●</span><span>고칠 곳을 <b>누르면</b> 번호가 찍혀요</span></p>
                    <p><span className="g-ic">▢</span><span>누른 채 <b>끌면</b> 그 영역이 네모로 표시돼요</span></p>
                    <p><span className="g-ic">→</span><span>위 <b>[옮기기 · 순서]</b>를 고르고 끌면 화살표 — ‘이걸 여기로’, 순서 바꾸기</span></p>
                    <p className="hint">표시마다 어떻게 고칠지 한 줄씩 적어 주세요.</p>
                  </div>
                )}
                <ol className="mk-edit-list">
                  {marks.map((m, i) => {
                    const t = markType(m);
                    return (
                      <li key={i} className={hl === start + i ? 'hl' : ''} onMouseEnter={() => setHl(start + i)} onMouseLeave={() => setHl(null)}>
                        <span className={'mk-pin static ' + t}>{start + i}</span>
                        <div className="mk-in">
                          <small className={'mk-t ' + t}>{MARK_TYPES[t]}</small>
                          <input ref={(el) => { noteRefs.current[i] = el; }} type="text" value={m.note} maxLength={300} placeholder={PH[t]} onChange={(e) => set(i, e.target.value)} aria-label={`${start + i}번 메모`} />
                        </div>
                        <button type="button" className="x" aria-label={`${start + i}번 빼기`} onClick={() => drop(i)}>✕</button>
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </div>
        </div>
        {!readOnly && (
          <div className="mk-foot">
            <span className="hint">{marks.length ? `${marks.length}곳 표시 · Ctrl+Z 로 마지막 표시 빼기` : ''}</span>
            <button type="button" className="btn ghost" onClick={tryClose}>취소</button>
            <button type="button" className="btn primary" onClick={() => onDone(marks)}>{marks.length ? `표시 ${marks.length}곳 넣기` : '표시 없이 닫기'}</button>
          </div>
        )}
      </div>
    </div>
  );
}
