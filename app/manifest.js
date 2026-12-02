/* PC·휴대폰에 앱으로 설치 (크롬·엣지 주소창의 '앱 설치' 또는 오른쪽 위 메뉴의 '앱으로 설치') — 2026-12-01 */
export default function manifest() {
  return {
    id: '/',
    name: '디자인 요청 데스크',
    short_name: '요청 데스크',
    description: '요기보 본사 디자인 · VMD · 개발 요청 — 요청부터 완성본까지 한곳에서',
    lang: 'ko',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
