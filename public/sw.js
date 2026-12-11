/* 디자인 요청 데스크 — 서비스 워커 (2026-12-01)
   1) 알림: 서버가 보낸 푸시를 윈도우 알림 창으로 띄우고, 누르면 그 요청을 연다
   2) 첫 화면이 인터넷 끊김으로 안 열리면 안내 화면 (앱 설치 조건도 채움)
   데이터는 저장해 두지 않는다 — 늘 서버의 최신 내용을 본다. */
const OFFLINE = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>디자인 요청 데스크</title>
<body style="margin:0;display:grid;place-items:center;min-height:100vh;font-family:'Pretendard Variable',Pretendard,system-ui,'Malgun Gothic',sans-serif;color:#191F28;background:#fff">
<div style="text-align:center;padding:24px"><b style="font-size:18px">인터넷에 연결되어 있지 않아요</b><p style="color:#6B7684">연결을 확인한 뒤 다시 열어 주세요.</p>
<button onclick="location.reload()" style="height:44px;padding:0 18px;border:0;border-radius:12px;background:#3FA6D3;color:#fff;font:inherit;font-weight:600;cursor:pointer">다시 시도</button></div></body></html>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.mode !== 'navigate' || new URL(req.url).pathname !== '/') return;
  e.respondWith(fetch(req).catch(() => new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  const title = d.title || '디자인 요청 데스크';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: '/icons/icon-192.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    requireInteraction: true, // 누르거나 닫을 때까지 화면에 남음 (12-11 사용자: "확인할 때까지 뜨게")
    lang: 'ko',
    data: { url: d.url || '/' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const same = wins.filter((c) => new URL(c.url).origin === self.location.origin);
    if (same.length) {
      const c = same[0];
      try { await c.focus(); } catch {}
      c.postMessage({ type: 'open', url });
      return;
    }
    await self.clients.openWindow(url);
  })());
});
