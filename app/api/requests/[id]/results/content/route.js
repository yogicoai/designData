import { getDb } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { store, join, OUT_DIR, safeRel } from '@/lib/server/storage';
import { isCoTrack } from '@/lib/shared/track';

export const maxDuration = 300;

/* 결과물 올리기 2단계(서버 경유, 디자인팀) — 로컬·이 PC 드롭박스 폴더는 흘려서 저장, 드롭박스 API 는 직접 업로드가 막혔을 때만 */
export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  if (!session.isAdmin) return fail('forbidden', '디자인팀만 결과물을 올릴 수 있어요.', 403);
  const rel = safeRel(req.nextUrl.searchParams.get('p'));
  if (!rel) return fail('invalid', '올릴 위치가 올바르지 않아요.');
  const db = await getDb();
  const r = await db.collection('requests').findOne({ _id: id }, { projection: { folder: 1, split: 1, team: 1, teams: 1 } });
  if (!r?.folder) return fail('not_found', '요청 폴더를 찾을 수 없어요.', 404);
  // N차완성본/파일 — 협업 요청(팀마다 따로 · 12-10)의 함께하는 팀은 <팀>/N차완성본/파일
  const seg = rel.split('/');
  if (!(seg.length === 2 || (seg.length === 3 && isCoTrack(r, seg[0])))) return fail('invalid', '올릴 위치가 올바르지 않아요.');
  const st = store();
  const p = join(r.folder, OUT_DIR, rel);
  const tooBig = () => fail('too_large', '파일이 커서 한 번에 못 받았어요. 새로고침(F5)한 뒤 다시 올려 주세요.', 413); // 조각 올리기 전의 예전 화면이 열려 있던 경우
  let saved;
  try {
    if (st.putStream) saved = await st.putStream(p, req.body, { autorename: true, maxBytes: st.WHOLE_MAX });
    else {
      const buf = Buffer.from(await req.arrayBuffer());
      if (buf.length > st.WHOLE_MAX) return tooBig();
      saved = await st.putBytes(p, buf, { autorename: true });
    }
  } catch (e) {
    if (e?.message === 'too_large') return tooBig();
    throw e;
  }
  return json(session, { saved });
});
