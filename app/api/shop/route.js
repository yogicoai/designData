import { getSession, json, fail, handle } from '@/lib/server/auth';
import { shopNo } from '@/lib/shared/shop';
import { shopProduct } from '@/lib/server/shop';

export const maxDuration = 20;

/* 자사몰 상품 정보 (12-08) GET ?url=<자사몰 상품 주소> → { product: { no, name, img, colors } }
   로그인한 사람만 · 자사몰(yogibo.kr) 상품 주소만 — 대표 상품 줄에 링크를 넣으면 화면이 부름 */
export const GET = handle(async (req) => {
  const session = await getSession();
  const no = shopNo(new URL(req.url).searchParams.get('url'));
  if (!no) return fail('not_shop', '자사몰(yogibo.kr) 상품 주소가 아니에요.');
  const out = await shopProduct(no);
  if (out.error) return fail(out.code, out.error, out.status);
  return json(session, out);
});
