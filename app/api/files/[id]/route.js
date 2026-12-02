import { Readable } from 'node:stream';
import { NextResponse } from 'next/server';
import { getDb } from '@/lib/server/db';
import { getSession, fail, handle } from '@/lib/server/auth';
import { store } from '@/lib/server/storage';
import { IMG_TYPES } from '@/lib/shared/constants';
import { extOf } from '@/lib/shared/files';

const BUF_MAX = 20 * 1024 * 1024; // 이보다 큰 파일은 메모리에 다 올리지 않고 흘려서 내려줌

/* 파일 보기·받기 — 드롭박스면 임시 링크로 넘기고(드롭박스가 '받기'로 내려주지만 <img> 에선 그냥 보임), 로컬이면 바로 내려줌.
   이미지 = 화면에 보임, ?dl=1 이면 받기(저장된 파일 이름) / 그 밖의 파일 = 늘 받기만(올린 이름 그대로) — 화면 안에서 열리지 않게 */
export const GET = handle(async (req, { params }) => {
  const { id } = await params;
  await getSession(); // 로그인한 사람만
  if (!/^[a-f0-9]{24}$/.test(id)) return fail('not_found', '파일을 찾을 수 없어요.', 404);
  const db = await getDb();
  const f = await db.collection('files').findOne({ _id: id });
  if (!f || !f.uploaded) return fail('not_found', '파일을 찾을 수 없어요.', 404);
  const st = store();
  const url = await st.link(f.path);
  if (url) {
    const res = NextResponse.redirect(url, 302);
    res.headers.set('Cache-Control', 'private, max-age=3000');
    return res;
  }
  const s = await st.stat(f.path);
  if (!s) return fail('not_found', '파일을 찾을 수 없어요. 드롭박스에서 옮기거나 지웠을 수 있어요.', 404);
  const image = IMG_TYPES.includes(f.type);
  const dl = !image || req.nextUrl.searchParams.get('dl') === '1';
  const name = image ? f.path.split('/').pop() : f.name;
  const enc = encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  const body = image && s.size <= BUF_MAX ? await st.read(f.path) : Readable.toWeb(st.readStream(f.path));
  return new NextResponse(body, {
    headers: {
      'Content-Type': image ? f.type : 'application/octet-stream', 'Content-Length': String(s.size), 'X-Content-Type-Options': 'nosniff',
      'Cache-Control': dl ? 'private, no-store' : 'private, max-age=31536000, immutable',
      ...(dl ? { 'Content-Disposition': `attachment; filename="${image ? 'image' : 'file'}.${extOf(name) || 'bin'}"; filename*=UTF-8''${enc}` } : {}),
      ...(image ? {} : { 'Content-Security-Policy': "default-src 'none'; sandbox" }),
    },
  });
});

/* 빼기 — 아직 요청서에 붙지 않은 내 파일, 또는 담당 팀 */
export const DELETE = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  const db = await getDb();
  const f = await db.collection('files').findOne({ _id: id });
  if (!f) return new NextResponse(null, { status: 204 });
  const ok = session.isAdmin || (!f.requestId && f.by === session.uid);
  if (!ok) return fail('forbidden', '이 파일을 뺄 권한이 없어요.', 403);
  if (f.parts) await store().dropParts(f.path);
  try { await store().remove(f.path); } catch (e) { console.error('[files] 삭제 실패', id, e?.message); }
  await db.collection('files').deleteOne({ _id: id });
  return new NextResponse(null, { status: 204 });
});
