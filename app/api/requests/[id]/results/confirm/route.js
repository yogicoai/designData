import { getDb } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { store, join, OUT_DIR, roundName, uploadName, safeRel, statSettled, ensureRequestFolders } from '@/lib/server/storage';
import { trackParam } from '@/lib/shared/track';

export const maxDuration = 300;

/* 결과물 올리기 3단계 (디자인팀)
   { rel } 드롭박스 직접 올리기 뒤 — 파일이 드롭박스에 보일 때까지 잠깐 기다림. 임시 업로드 주소는 응답 뒤 조금 지나야 파일이 보여서, 바로 목록을 읽으면 방금 올린 파일이 빠질 수 있음
   { fileId, round } 큰 파일(조각으로 올림, 12-02) — 임시 자리에서 그 차수 폴더로 옮김 */
export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  if (!session.isAdmin) return fail('forbidden', '디자인팀만 결과물을 올릴 수 있어요.', 403);
  const b = await req.json().catch(() => ({}));
  const rel = safeRel(b.rel);
  if (!rel && !b.fileId) return fail('invalid', '파일 위치가 올바르지 않아요.');
  const db = await getDb();
  const r = await db.collection('requests').findOne({ _id: id }, { projection: { folder: 1, split: 1, team: 1, teams: 1 } });
  if (!r?.folder) return fail('not_found', '요청 폴더를 찾을 수 없어요.', 404);
  if (b.fileId) {
    const f = await db.collection('files').findOne({ _id: String(b.fileId), role: 'res', by: session.uid, requestId: null, uploaded: true });
    if (!f) return fail('not_found', '올린 파일을 찾을 수 없어요. 다시 올려 주세요.', 404);
    const st = store();
    const n = Math.max(1, Math.min(999, parseInt(b.round) || 1));
    const out = join(r.folder, OUT_DIR);
    await ensureRequestFolders(r.folder);
    const tk = trackParam(r, b.track); // 협업 요청의 함께하는 팀 (12-10)
    const dir = tk ? join(out, tk, roundName(n)) : join(out, roundName(n));
    await st.mkdir(dir);
    const p = await st.move(f.path, join(dir, uploadName(f.name)));
    await db.collection('files').deleteOne({ _id: f._id });
    return json(session, { rel: p.slice(out.length + 1), size: f.size });
  }
  const s = await statSettled(join(r.folder, OUT_DIR, rel));
  if (!s) return fail('missing', '파일이 아직 드롭박스에 보이지 않아요. 잠시 뒤 새로고침해 주세요.', 409);
  return json(session, { rel, size: s.size });
});
