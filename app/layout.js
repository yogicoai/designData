import './base.css';
import './desk.css';

export const metadata = {
  title: '디자인 요청 데스크',
  description: '요기보 본사 디자인 · VMD · 개발 요청 — 요청부터 완성본까지 한곳에서',
  applicationName: '디자인 요청 데스크',
  appleWebApp: { title: '요청 데스크', capable: true },
  icons: { apple: '/icons/apple-touch-icon.png' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffffff',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="" />
        {/* 회사 기본 글꼴: 프리텐다드 */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}
