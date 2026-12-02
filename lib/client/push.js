/* 브라우저 쪽 알림 · 앱 설치 (2026-12-01)
   - 서비스 워커(/sw.js) 등록
   - 알림 켜기: 권한 묻기 → 푸시 구독 → 서버에 이 기기 등록(/api/push)
   - 이미 허용한 기기는 열 때마다 조용히 다시 등록(같은 PC 에서 다른 사람이 로그인해도 지금 사람에게 가게) */
import { api } from './api.js';

/* http 주소(사내 망 시험 주소 http://10.31.50.28:7200 같은 곳)면 브라우저가 서비스 워커 · 푸시를 막음 — 크롬 · 엣지여도 못 켬.
   예전엔 '이 브라우저는 지원하지 않아요'로 보여 헷갈려서 따로 알림 (12-02). https(Vercel) · localhost 는 됨 */
export const pushInsecure = () => typeof window !== 'undefined' && window.isSecureContext === false;

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function registerSW() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try { return await navigator.serviceWorker.register('/sw.js'); } catch { return null; }
}

function keyBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
const sameKey = (a, b) => {
  if (!a || !b) return false;
  const x = new Uint8Array(a), y = b;
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

async function ready() {
  const reg = (await navigator.serviceWorker.getRegistration()) || (await registerSW());
  if (!reg) throw new Error('알림을 쓸 수 없는 브라우저예요.');
  return navigator.serviceWorker.ready;
}

async function subscribe(vapid) {
  const reg = await ready();
  const key = keyBytes(vapid);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options?.applicationServerKey, key)) { await sub.unsubscribe().catch(() => {}); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api('/api/push', { method: 'POST', body: { sub: sub.toJSON() } });
  return sub;
}

/* 지금 상태: insecure | unsupported | nokey | denied | on | off */
export async function pushStatus(vapid) {
  if (pushInsecure()) return 'insecure';
  if (!pushSupported()) return 'unsupported';
  if (!vapid) return 'nokey';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && (await reg.pushManager.getSubscription());
    return sub ? 'on' : 'off';
  } catch { return 'off'; }
}

/* 알림 켜기 (버튼을 눌렀을 때만 — 브라우저가 권한 창을 띄움) */
export async function enablePush(vapid) {
  if (pushInsecure()) throw new Error('지금 주소(http)에서는 윈도우 알림을 켤 수 없어요. 알림은 화면 위 종(알림함)에 모두 쌓여요.');
  if (!pushSupported()) throw new Error('이 브라우저는 알림을 지원하지 않아요. 크롬이나 엣지에서 열어 주세요.');
  if (!vapid) throw new Error('서버에 알림 설정(VAPID 키)이 아직 없어요. 담당자에게 알려 주세요.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? '알림이 차단돼 있어요. 주소창 왼쪽 자물쇠 → 알림 → 허용으로 바꿔 주세요.' : '알림 권한을 허용해야 받을 수 있어요.');
  await subscribe(vapid);
}

export async function disablePush() {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) {
      await api('/api/push', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
  } catch {}
}

/* 이미 허용한 기기면 지금 로그인한 사람으로 다시 등록 (조용히) */
export async function syncPush(vapid) {
  if (!pushSupported() || !vapid || Notification.permission !== 'granted') return false;
  try { await subscribe(vapid); return true; } catch { return false; }
}

/* 로그아웃 전에: 이 기기 알림 주소 (서버가 이 사람과의 연결을 끊게) */
export async function currentEndpoint() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = reg && (await reg.pushManager.getSubscription());
    return sub?.endpoint || '';
  } catch { return ''; }
}
