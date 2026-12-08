/* 자사몰(yogibo.kr · Cafe24) 상품 링크 (12-08)
   대표 상품 줄의 '품번 · 링크'에 자사몰 상품 주소를 넣으면 사진 · 상품명 · 색 옵션을 불러옴 (lib/server/shop.js).
   화면과 서버가 같은 함수를 씀 — 주소에서 상품 번호만 뽑고, 서버는 그 번호로 정해진 주소만 읽음(다른 곳은 안 감). */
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

/* 저장해도 되는 상품 사진 주소인지 — 자사몰 · Cafe24 의 /web/ 아래 그림만 (https 로 맞춤), 아니면 '' */
export function shopImg(v) {
  let u;
  try { u = new URL(String(v || '').trim()); } catch { return ''; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return '';
  const h = u.hostname.toLowerCase();
  if (!SHOP_HOSTS.includes(h) && !/\.cafe24(img)?\.com$/.test(h)) return '';
  if (!/^\/web\/[^?#]+\.(jpe?g|png|gif|webp)$/i.test(u.pathname)) return '';
  u.protocol = 'https:';
  u.hash = '';
  return u.href.slice(0, 500);
}
