import { NextResponse } from 'next/server';
import { getDb } from '@/lib/server/db';
import { clearLoginCookie, handle } from '@/lib/server/auth';
import { dropSub } from '@/lib/server/push';

/* 로그아웃 — { endpoint } 를 주면 이 기기로 가던 알림도 끊음 (다른 사람이 같은 PC 로 로그인해도 내 알림이 가지 않게) */
export const POST = handle(async (req) => {
  const { endpoint } = await req.json().catch(() => ({}));
  if (endpoint) {
    try { await dropSub(await getDb(), endpoint); } catch {}
  }
  return clearLoginCookie(NextResponse.json({ ok: true }));
});
