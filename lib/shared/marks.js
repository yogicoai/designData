/* 수정 위치 표시 (2026-12-02) — 사용자: "말로 하는 것보다 이미지 안에 '이 부분 수정 · 이 순서 수정' 으로 알려 주는 게 맞다"
   이미지(완성본 · 붙인 캡처) 위에 남기는 표시 하나:
   { src(이미지 주소), x, y(이미지 기준 %), note(메모),
     t: 없음 = 점 · 'box' = 영역(네모, x·y = 왼쪽 위, w·h = 크기) · 'arrow' = 옮기기(x·y → x2·y2, '이걸 여기로'),
     done · doneBy · doneAt(담당 팀 반영 표시) }
   번호는 글(또는 요청서) 안에서 1부터 차례로 — 이미지별로 묶어 보여 줌 */
export const MARK_MAX = 30;
export const MARK_TYPES = { pin: '점', box: '영역', arrow: '옮기기' };
export const markType = (m) => (m?.t === 'box' || m?.t === 'arrow' ? m.t : 'pin');
export const circled = (n) => (n <= 20 ? String.fromCharCode(0x2460 + n - 1) : `(${n})`);
const pct = (v) => Math.round(Math.min(100, Math.max(0, Number(v) || 0)) * 10) / 10;

/* 서버 검사 — 숫자 범위 · 종류 · 메모 길이를 맞추고, okSrc(src) 가 true 인 이미지(이 요청 것) 표시만 남김 */
export function cleanMarks(list, okSrc) {
  return (Array.isArray(list) ? list : []).slice(0, MARK_MAX).map((m) => {
    const o = { src: String(m?.src || ''), x: pct(m?.x), y: pct(m?.y), note: String(m?.note || '').trim().slice(0, 300) };
    const t = markType(m);
    if (t === 'box') {
      const w = pct(Math.min(Number(m.w) || 0, 100 - o.x));
      const h = pct(Math.min(Number(m.h) || 0, 100 - o.y));
      if (w >= 0.5 && h >= 0.5) Object.assign(o, { t, w, h });
    } else if (t === 'arrow') {
      const x2 = pct(m.x2), y2 = pct(m.y2);
      if (Math.abs(x2 - o.x) + Math.abs(y2 - o.y) >= 1) Object.assign(o, { t, x2, y2 });
    }
    return o;
  }).filter((m) => m.src && okSrc(m.src));
}

/* 요청서 첨부 이미지(/api/files/<id>) 중 이 요청서에 붙은 것만 */
export const refSrcOk = (ids) => (src) => {
  const m = /^\/api\/files\/([a-f0-9]{24})$/.exec(src);
  return !!m && (ids || []).includes(m[1]);
};

/* 글 없이 표시만 보냈을 때 본문 — '위치 표시 2곳 — ① 띄어쓰기 · ② 영역 표시' */
export function marksText(marks) {
  if (!marks?.length) return '';
  const parts = marks.map((m, i) => `${circled(i + 1)} ${m.note || MARK_TYPES[markType(m)] + ' 표시'}`);
  return `위치 표시 ${marks.length}곳 — ${parts.join(' · ')}`.slice(0, 5000);
}
