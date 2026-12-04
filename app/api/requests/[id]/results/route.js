import { after } from 'next/server';
import { getDb } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { listResults, saveResultSummary, writeRequestDoc } from '@/lib/server/requests';
import { notifyOwner } from '@/lib/server/push';
import { startOnDeliver } from '@/lib/server/stage';
import { store, join, OUT_DIR, roundName, uploadName, folderLinks, ensureRequestFolders } from '@/lib/server/storage';

/* 결과물 목록 — 드롭박스 '결과물' 폴더를 그대로 읽음 (직접 넣은 파일도 보임) */
export const GET = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  const db = await getDb();
  const r = await db.collection('requests').findOne({ _id: id });
  if (!r) return fail('not_found', '요청서를 찾을 수 없어요.', 404);
  const res = await listResults(r);
  const grew = await saveResultSummary(db, r, res, session);
  if (grew) {
    if (grew.round > 0 && !r.withdrawn) await startOnDeliver(db, id, session, `${grew.round}차 완성본이 올라와 ‘검토’로`);
    const send = await notifyOwner(db, r, 'results', session.uid, grew);
    if (send) after(send);
    after(() => writeRequestDoc(db, id));
  }
  /* 다음에 올릴 차수 (12-02 사용자: "수정 요청이 없는데 왜 2차 완성본까지 있어야 하니")
     최신 완성본을 보고 남긴 수정 요청이 아직 반영 전(요청됨·확인함·수정 중)이면 → 다음 차수(수정 반영본)
     아니면 → 지금 차수에 더함. 비어 있는 차수 폴더는 셈에서 뺌 */
  const latest = Math.max(0, ...res.rounds.filter((g) => g.n && g.files.length).map((g) => g.n));
  const pend = latest
    ? await db.collection('posts').countDocuments({ rid: id, depth: 0, rev: true, deleted: { $ne: true }, rs: { $in: ['open', 'seen', 'doing', null] }, round: { $gte: latest } })
    : 0;
  return json(session, {
    ...res,
    latest,
    target: pend ? latest + 1 : latest || 1,
    pendingRevs: pend,
    ...(session.isAdmin && r.folder ? { folder: r.folder, ...folderLinks(r.folder) } : {}),
  });
});

/* 결과물 올리기 1단계 (디자인팀) — { round?: 숫자, name, size } → 업로드 주소.
   큰 파일은 { big: true } → 화면이 /api/files 로 조각내 올린 뒤(role 'res') /confirm { fileId, round } 로 차수 폴더에 옮김 (용량 제한 없음, 12-02) */
export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  if (!session.isAdmin) return fail('forbidden', '디자인팀만 결과물을 올릴 수 있어요.', 403);
  const b = await req.json().catch(() => ({}));
  const db = await getDb();
  const r = await db.collection('requests').findOne({ _id: id });
  if (!r?.folder) return fail('not_found', '요청 폴더를 찾을 수 없어요.', 404);
  const n = Math.max(1, Math.min(999, parseInt(b.round) || 1));
  const st = store();
  if ((Number(b.size) || 0) > st.WHOLE_MAX) return json(session, { big: true });
  await ensureRequestFolders(r.folder);
  const out = join(r.folder, OUT_DIR);
  await st.mkdir(join(out, roundName(n)));
  let p = join(out, roundName(n), uploadName(b.name));
  let upload = { direct: false };
  if (st.kind === 'dropbox') {
    try {
      p = await st.freeName(p); // 같은 이름이면 '(1)' — 올린 뒤 /confirm 이 이 경로로 확인
      upload = await st.uploadTarget(p, { autorename: true });
    } catch (e) { console.error('[results] 업로드 주소 실패', e?.message); }
  }
  const rel = p.slice(out.length + 1);
  return json(session, { rel, upload: { ...(upload.direct ? upload : { direct: false, url: `/api/requests/${id}/results/content?p=${encodeURIComponent(rel)}` }), ...(st.kind === 'dropbox' ? { part: st.PART } : {}) } });
});
