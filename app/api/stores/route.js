import { getSession, json, handle } from '@/lib/server/auth';
import { syncStores } from '@/lib/server/stores';
import { formOf } from '@/lib/shared/forms';

/* 지금 운영 중인 오프라인 매장 (12-11) — VMD 요청서 '오프라인 매장' 줄. live = 매장 DB 에서 읽었는지(false 면 12-11 에 읽어 둔 이름) */
export const GET = handle(async () => {
  const session = await getSession(); // 로그인한 사람만
  const list = await syncStores();
  return json(session, { stores: formOf('VMD').byChannel['오프라인 매장'].map((x) => x.k), live: !!list });
});
