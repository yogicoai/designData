/* 자사몰(yogibo.kr · Cafe24) 상품 링크 (12-08)
   예전 대표 상품 줄(12-08 ~ 12-09)의 '품번 · 링크'에서 자사몰 상품 주소를 알아봄 — 지금은 상세 [요청서]에 남은 예전 줄을 보여 줄 때만 씀
   (자사몰 상품 읽기 GET /api/shop · lib/server/shop.js 는 12-09 대표 상품 줄과 같이 없앰 — 필요하면 커밋 8bd92bd 에서 되살림).
   (예전 줄의 사진 주소 검사 shopImg 도 그때 뺌 — 저장된 사진 주소는 저장할 때 이미 걸렀음) */
export const SHOP_HOSTS = ['yogibo.kr', 'www.yogibo.kr', 'm.yogibo.kr'];

/* 글 안의 자사몰 상품 주소 → 상품 번호('39'), 아니면 ''
   /product/요기보-맥스/39/category/428/display/1/ · /product/detail.html?product_no=39 · /surl/P/39 */
export function shopNo(text) {
  const m = String(text || '').match(/https?:\/\/[^\s<>"']+/i);
  if (!m) return '';
  let u;
  try { u = new URL(m[0]); } catch { return ''; }
  if (!SHOP_HOSTS.includes(u.hostname.toLowerCase())) return '';
  const q = u.searchParams.get('product_no');
  if (q) return /^\d{1,9}$/.test(q) ? q : '';
  let p = u.pathname;
  try { p = decodeURIComponent(p); } catch { /* 그대로 */ }
  const hit = p.match(/^\/product\/(?:[^/]+\/)?(\d{1,9})(?:\/|$)/) || p.match(/^\/surl\/p\/(\d{1,9})(?:\/|$)/i);
  return hit ? hit[1] : '';
}
