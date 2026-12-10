/* localStorage — 비공개 창 등에서 막혀도 화면은 그대로 동작하게 */
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

export const ME_KEY = 'drq-me-v1';
export const DRAFT_KEY = 'drq-draft-v1'; // 프로젝트 요청서 임시저장
export const QUICK_KEY = 'drq-quick-v1'; // 간단 요청 임시저장
/* 임시저장 = 사람마다 따로 (12-10 — 예전엔 브라우저에 하나라, 같은 PC 에서 다른 계정으로 쓰던 내용 · 고른 팀이 그대로 떴음).
   예전 키(사람 구분 없음)에 남은 것은 처음 들어온 사람 것으로 한 번 옮김. 로그인 전(uid 없음)엔 '' → 읽지도 쓰지도 않음 */
export function draftKey(base, uid) {
  if (!uid) return '';
  const k = base + ':' + uid;
  const old = store.get(base);
  if (old != null) {
    if (store.get(k) == null) store.set(k, old);
    store.del(base);
  }
  return k;
}
/* 설명 글(.hint-long) 보기 — 나중에 설명을 모두 빼려면 HINTS_DEFAULT 를 false 로 (계정 메뉴에서 각자 다시 켤 수 있음) */
export const HINTS_KEY = 'drq-hints';
export const HINTS_DEFAULT = true;
