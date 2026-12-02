import { NextResponse } from 'next/server';
import { getDb } from '@/lib/server/db';
import { getSession, fail, handle } from '@/lib/server/auth';
import { store } from '@/lib/server/storage';

export const maxDuration = 300;

/* 파일 올리기 2단계(서버 경유): 로컬 저장소이거나, 드롭박스 직접 업로드가 막혔을 때.
   로컬(이 PC 드롭박스 폴더)은 큰 파일도 메모리에 다 올리지 않고 흘려서 저장 — 처음에 알린 크기까지만 받음 */
export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  const db = await getDb();
  const f = await db.collection('files').findOne({ _id: id });
  if (!f) return fail('not_found', '업로드 자리를 찾을 수 없어요.', 404);
  if (f.by !== session.uid && !session.isAdmin) return fail('forbidden', '이 파일을 올릴 권한이 없어요.', 403);
  if (f.uploaded) return fail('already', '이미 올린 파일이에요.', 409);
  if (!req.body) return fail('empty', '빈 파일은 올릴 수 없어요.');
  const st = store();
  const wrong = () => fail('size', '파일 크기가 처음과 달라요. 파일을 닫고 다시 올려 주세요.', 413);
  if (st.putStream) {
    try { await st.putStream(f.path, req.body, { maxBytes: f.size }); } catch (e) {
      if (e?.message === 'too_large') return wrong();
      throw e;
    }
  } else {
    const buf = Buffer.from(await req.arrayBuffer());
    if (!buf.length || buf.length > f.size) return wrong();
    await st.putBytes(f.path, buf);
  }
  return new NextResponse(null, { status: 204 });
});
