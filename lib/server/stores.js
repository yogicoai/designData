import { MongoClient } from 'mongodb';
import { setVmdStores } from '@/lib/shared/forms';

/* 지금 운영 중인 오프라인 매장 (12-11 사용자 "그때그때 가져오게 · DB 연결해서 · 현재 라이브 중인 매장").
   운영 매장 = 통합관리시스템 직원 명단(yogibo.jwasu_managers)에 ON 직원이 있는 매장(매니저영업 제외 — 운영 중인 팝업 매장도 들어감.
   Desktop/오프라인 prizeRoutes.js 경품 관리의 '운영 매장'은 팝업도 빼지만, 여기선 팝업도 매장 이름으로 고르게).
   그 DB 는 데스크 DB 와 다른 클러스터라 접속 값을 따로: STORES_MONGODB_URI (+ STORES_DB, 기본 'yogibo').
   **읽기만** 함. 값이 없거나 못 읽으면 null → forms.js 의 VMD_STORES(12-11 에 읽어 둔 이름) 그대로.
   10분 기억, 실패하면 1분 뒤 다시. */
const TTL = 10 * 60e3;
const RETRY = 60e3;
let cache = null;
let at = 0;
let client = null;
let inflight = null;

// 팝업 매장도 ON 직원이 있으면 운영 중 — 그 이름 그대로 (같은 날 '진행 중인 팝업' 버튼을 뺌). 매니저영업만 뺌
const ok = (s) => s && !s.includes('매니저영업');

export function liveStores() {
  const uri = process.env.STORES_MONGODB_URI;
  if (!uri) return Promise.resolve(null);
  if (Date.now() - at < (cache ? TTL : RETRY)) return Promise.resolve(cache);
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      client ||= new MongoClient(uri, { serverSelectionTimeoutMS: 5000, maxPoolSize: 2 });
      await client.connect();
      const names = await client.db(process.env.STORES_DB || 'yogibo').collection('jwasu_managers')
        .distinct('storeName', { isActive: { $ne: false }, isHidden: { $ne: true } });
      const list = names.map((s) => String(s || '').trim()).filter(ok).sort((a, b) => a.localeCompare(b, 'ko'));
      if (list.length) cache = list;
    } catch (e) {
      console.error('[stores] 매장 목록을 읽지 못했어요:', e.message);
      client = null;
    } finally {
      at = Date.now();
      inflight = null;
    }
    return cache;
  })();
  return inflight;
}

/* VMD 양식의 '오프라인 매장' 줄을 지금 운영 매장으로 (접수 · 고치기 · /api/stores 전에) */
export async function syncStores() {
  const list = await liveStores();
  if (list) setVmdStores(list);
  return list;
}
