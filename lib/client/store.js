/* localStorage — 비공개 창 등에서 막혀도 화면은 그대로 동작하게 */
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

export const ME_KEY = 'drq-me-v1';
export const DRAFT_KEY = 'drq-draft-v1'; // 프로젝트 요청서 임시저장
export const QUICK_KEY = 'drq-quick-v1'; // 간단 요청 임시저장
/* 설명 글(.hint-long) 보기 — 나중에 설명을 모두 빼려면 HINTS_DEFAULT 를 false 로 (계정 메뉴에서 각자 다시 켤 수 있음) */
export const HINTS_KEY = 'drq-hints';
export const HINTS_DEFAULT = true;
