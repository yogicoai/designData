import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 홈 폴더에도 package-lock.json 이 있어서 루트를 이 폴더로 못 박음.
// turbopack.root 와 outputFileTracingRoot 는 '같은 값'이어야 함 — 다르면(끝의 '/' 하나라도) Vercel 빌드가 경고하고
// 서버 함수에 실어 갈 파일 추적이 어긋나 /api/state 등이 불러오다 죽었음 (11-18)
const root = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: { root },
  outputFileTracingRoot: root,
  // sharp(네이티브)·exceljs 는 번들하지 않고 node_modules 에서 씀.
  // sanitize-html 은 번들에 넣음 — 최신판(2.18)이 ESM 전용 htmlparser2 를 require 해서, 밖에 두면 서버 Node 버전·파일 추적에 따라 불러오다 죽을 수 있음
  serverExternalPackages: ['exceljs', 'sharp'],
  // 사무실 망 시험 접속(http://10.31.50.28:7200, 이 PC 의 사내 IP) — Next 16 dev 는 localhost 말고 다른 주소에서 오는
  // dev 요청(/_next/webpack-hmr 등)을 기본으로 막아서 다른 PC 에서 열면 로그인 화면도 안 떴음 (12-02). dev(7200)에만 쓰이고 배포엔 영향 없음.
  // 이 PC 의 IP 가 바뀌면 여기도 바꿀 것 (ipconfig 의 IPv4 주소)
  allowedDevOrigins: ['10.31.50.28'],
  // 사용 방법 안내 그림 — /api/guide/[name] 이 파일을 직접 읽으므로(추적 안 됨) 함수에 같이 묶음 (12-02)
  outputFileTracingIncludes: { '/api/guide/*': ['./assets/guide/*.jpg'] },
  // 서비스 워커(알림·앱 설치)는 늘 새 판을 받게
  async headers() {
    return [{ source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }, { key: 'Content-Type', value: 'application/javascript; charset=utf-8' }] }];
  },
};

export default nextConfig;
