/* 자사몰 상품 정보 읽기 (12-08) — 대표 상품 줄에 자사몰 주소를 넣으면 화면이 GET /api/shop?url= 로 부름.
   상품 번호만 받아 https://yogibo.kr/product/detail.html?product_no=N 하나만 읽음(사용자가 준 주소로는 안 감).
   페이지 안의 상품 정보(JSON-LD ProductGroup · Product)에서 상품명 · 사진 · 색 옵션을 꺼냄.
   없으면 <title> · twitter:image · 마지막 og:image(첫 og:image 는 사이트 공통 그림이라 안 씀)로.
   없는 번호는 자사몰이 첫 화면으로 보내서 상품 정보가 없음 → 'not_found'. 30분 기억(같은 상품을 여러 번 읽지 않게). */
import { SHOP_HOSTS, shopImg } from '../shared/shop.js';

const TTL = 30 * 60_000;
const MAX_HTML = 4 * 1024 * 1024;
const cache = new Map();

const unesc = (s) => String(s || '').replace(/&(amp|lt|gt|quot|#39|#x27);/g, (_, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'" })[k]).trim();
/* 'Rainbow / 레인보우+30000원' → 'Rainbow / 레인보우' */
const colorName = (s) => unesc(s).replace(/\s*[+-]\s*[\d,]+\s*원$/, '').trim().slice(0, 60);
const firstImg = (v) => [v].flat().map((x) => shopImg(typeof x === 'string' ? x : x?.url)).find(Boolean) || '';
const metaAll = (html, key) => [...html.matchAll(/<meta\b[^>]*>/gi)]
  .map((m) => m[0])
  .filter((t) => new RegExp(`(?:property|name)=["']${key}["']`, 'i').test(t))
  .map((t) => unesc((t.match(/content=["']([^"']*)["']/i) || [])[1]));

/* 이 JSON 이 그 번호의 상품인지 — productGroupID 'cafe24_yogibo_1_39' · @id '…/39/' · url '…product_no=39'.
   번호를 가리키는 칸이 하나도 없으면 그대로 믿음 */
function sameNo(x, no) {
  const ids = [x.productGroupID, x.productID, x['@id'], x.url].filter(Boolean).map(String);
  if (!ids.length) return true;
  return ids.some((t) => t.endsWith('_' + no) || t.includes('/' + no + '/') || t.endsWith('/' + no)
    || new RegExp('[?&]product_no=' + no + '(&|$)').test(t) || new RegExp('^cafe24_[^_]+_\\d+_' + no + '(_|$)').test(t));
}

export function parseShop(html, no) {
  let name = '';
  let img = '';
  const colors = [];
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let j;
    try { j = JSON.parse(m[1]); } catch { continue; }
    for (const x of [j].flat()) {
      if (!x || !['ProductGroup', 'Product'].includes(x['@type'])) continue;
      if (no && !sameNo(x, String(no))) continue; // 다른 상품(추천 상품 등)은 건너뜀
      name ||= unesc(x.name).slice(0, 100);
      const vs = Array.isArray(x.hasVariant) ? x.hasVariant : [];
      img ||= firstImg(x.image) || vs.map((v) => firstImg(v?.image)).find(Boolean) || '';
      for (const v of vs) {
        const c = v?.color ? colorName(v.color) : '';
        if (c && !colors.includes(c)) colors.push(c);
      }
    }
  }
  /* 상품 정보 JSON 이 없을 때 — 이 번호의 상품 페이지인지(product:productId) 본 뒤 제목 · 그림으로 */
  if (!name && metaAll(html, 'product:productId').includes(String(no))) {
    name = unesc((html.match(/<title>([^<]*)<\/title>/i) || [])[1]).split(' - ')[0].slice(0, 100);
    const og = metaAll(html, 'og:image').map(shopImg).filter((u) => u && !/\/201704\/700x500\.jpg$/.test(u));
    img ||= shopImg(metaAll(html, 'twitter:image')[0]) || og[og.length - 1] || '';
  }
  return name ? { no: String(no), name, img, colors: colors.slice(0, 80) } : null;
}

async function readCapped(res) {
  const reader = res.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_HTML) { await reader.cancel(); break; }
    parts.push(value);
  }
  return new TextDecoder('utf-8').decode(Buffer.concat(parts));
}

/* → { product } | { code, error, status } */
export async function shopProduct(no) {
  if (!/^\d{1,9}$/.test(String(no))) return { code: 'not_shop', error: '자사몰 상품 주소가 아니에요.', status: 400 };
  const hit = cache.get(no);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  let res;
  try {
    res = await fetch(`https://yogibo.kr/product/detail.html?product_no=${no}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; design-desk)', Accept: 'text/html' },
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { code: 'shop_down', error: '자사몰에 연결하지 못했어요. 링크는 그대로 저장돼요.', status: 502 };
  }
  let host = '';
  try { host = new URL(res.url).hostname.toLowerCase(); } catch { /* 빈 값 */ }
  if (!res.ok || !SHOP_HOSTS.includes(host)) {
    res.body?.cancel().catch(() => {});
    return { code: 'shop_down', error: '자사몰에 연결하지 못했어요. 링크는 그대로 저장돼요.', status: 502 };
  }
  const product = parseShop(await readCapped(res), no);
  const v = product ? { product } : { code: 'not_found', error: '자사몰에서 이 상품을 찾지 못했어요. 링크는 그대로 저장돼요.', status: 404 };
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  cache.set(no, { at: Date.now(), v });
  return v;
}
