import { getDb } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { store } from '@/lib/server/storage';

export const maxDuration = 300;

/* 파일 올리기 2단계(조각, 12-02) — 큰 파일을 잘라서 차례대로. ?at=이 조각이 시작하는 자리 → { next: 다음에 보낼 자리 }.
   응답을 못 받아 같은 조각이 또 오거나 앞 조각이 빠졌으면 next 로 이어 붙일 자리를 알려 줌 */
export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  const at = Number(req.nextUrl.searchParams.get('at') || NaN);
  const db = await getDb();
  const f = await db.collection('files').findOne({ _id: id });
  if (!f) return fail('not_found', '업로드 자리를 찾을 수 없어요.', 404);
  if (f.by !== session.uid && !session.isAdmin) return fail('forbidden', '이 파일을 올릴 권한이 없어요.', 403);
  if (f.uploaded) return fail('already', '이미 올린 파일이에요.', 409);
  const st = store();
  const wrong = () => fail('size', '파일 크기가 처음과 달라요. 파일을 닫고 다시 올려 주세요.', 413);
  if (!Number.isSafeInteger(at) || at < 0 || at >= f.size || Number(req.headers.get('content-length')) > st.PART) return wrong();
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length || buf.length > st.PART || at + buf.length > f.size) return wrong();
  const r = await st.putPart(f.path, at, buf, f.partSession);
  if (!f.parts || r.session) await db.collection('files').updateOne({ _id: id }, { $set: { parts: true, ...(r.session ? { partSession: r.session } : {}) } });
  return json(session, { next: r.next });
});
