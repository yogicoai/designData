import { getDb } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { store, statSettled } from '@/lib/server/storage';

export const maxDuration = 300;

/* 파일 올리기 3단계: 저장소에 끝까지 들어갔는지 확인 (조각으로 올렸으면 한 파일로 합침 · 드롭박스 직접 올리기는 보일 때까지 잠깐 기다림) */
export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  const db = await getDb();
  const f = await db.collection('files').findOne({ _id: id });
  if (!f) return fail('not_found', '업로드 자리를 찾을 수 없어요.', 404);
  if (f.by !== session.uid && !session.isAdmin) return fail('forbidden', '권한이 없어요.', 403);
  const short = () => fail('size', '파일이 끝까지 올라가지 않았어요. 다시 올려 주세요.', 409);
  if (f.parts && !(await store().finishParts(f.path, f.size, f.partSession))) return short();
  const s = await statSettled(f.path);
  if (!s) return fail('missing', '파일이 저장소에 올라가지 않았어요. 다시 시도해 주세요.', 409);
  if (f.size && s.size !== f.size) return short();
  await db.collection('files').updateOne({ _id: id }, { $set: { uploaded: true, size: s.size }, $unset: { parts: '', partSession: '' } });
  return json(session, { id });
});
