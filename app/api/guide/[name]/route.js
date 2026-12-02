import { NextResponse } from 'next/server';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getSession, fail, handle } from '@/lib/server/auth';

/* 사용 방법 안내 그림 (12-02) — 피드 맨 위 '사용 방법 · 따라 해 보기'의 화면 캡처 (assets/guide/*.jpg).
   예시 화면이지만 담당자 이름이 보여서 public/ 에 두지 않고 로그인한 사람에게만 내려줌.
   Vercel 에선 next.config.mjs 의 outputFileTracingIncludes 로 함수에 같이 묶임.
   그림을 다시 찍으면 components/GuideCard.jsx 의 GUIDE_V 를 올릴 것 (브라우저가 하루 동안 기억함) */
export const GET = handle(async (req, { params }) => {
  await getSession(); // 로그인한 사람만
  const { name } = await params;
  if (!/^[a-z0-9-]+\.jpg$/.test(name)) return fail('not_found', '그림을 찾을 수 없어요.', 404);
  let buf;
  try {
    buf = await readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), 'assets', 'guide', name));
  } catch {
    return fail('not_found', '그림을 찾을 수 없어요.', 404);
  }
  return new NextResponse(buf, {
    headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(buf.length), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400' },
  });
});
