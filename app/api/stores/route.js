import { getSession, json, handle } from '@/lib/server/auth';
import { liveStores } from '@/lib/server/stores';

/* 지금 운영 중인 오프라인 매장 이름 (12-11) — VMD 요청서의 매장 고르기. 매장 DB 를 못 읽으면 빈 목록(화면이 forms.js 의 STORES 를 씀) */
export const GET = handle(async () => {
  const session = await getSession(); // 로그인한 사람만
  return json(session, { stores: (await liveStores()) || [] });
});
