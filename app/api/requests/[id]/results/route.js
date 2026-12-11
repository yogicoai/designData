import { after } from 'next/server';
import { getDb } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { listResults, saveResultSummary, writeRequestDoc } from '@/lib/server/requests';
import { sentRound } from '@/lib/shared/model';
import { trackParam, trackR } from '@/lib/shared/track';
import { store, join, OUT_DIR, roundName, uploadName, folderLinks, ensureRequestFolders } from '@/lib/server/storage';

/* 결과물 목록 — 드롭박스 '결과물' 폴더를 그대로 읽음 (직접 넣은 파일도 보임)
   12-09: 올리기만 한 차수는 담당 팀에게만 — 요청자 · 그 밖의 직원은 [보내기] · [수정 완료]로 보낸 차수까지(sent) */
export const GET = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  const db = await getDb();
  let r = await db.collection('requests').findOne({ _id: id });
  if (!r) return fail('not_found', '요청서를 찾을 수 없어요.', 404);
  const tk = trackParam(r, req.nextUrl.searchParams.get('track')); // 협업 요청의 함께하는 팀 (12-10) — '' 이면 주 팀
  const res = await listResults(r, tk);
  const grew = await saveResultSummary(db, r, res, session, tk);
  if (grew) {
    after(() => writeRequestDoc(db, id));
    r = (await db.collection('requests').findOne({ _id: id })) || r;
  }
  /* 보낸 차수 N · 올려 둔 마지막 차수 latest · 다음에 올릴 차수 target (12-09 사용자: "1차 완성 → 수정 요청 → 수정본 → 완료")
     아직 아무것도 안 보냈으면 1차(올려 둔 게 있으면 그 차수) · 안 보낸 차수가 있으면 그 차수 · 반영 전 수정 요청이 있으면 N+1차 수정본 · 아니면 보낸 N차에 더함.
     비어 있는 차수 폴더는 셈에서 뺌 */
  const n = sentRound(tk ? trackR(r, tk) : r.split ? trackR(r) : r);
  const latest = Math.max(0, ...res.rounds.filter((g) => g.n && g.files.length).map((g) => g.n));
  const pend = await db.collection('posts').countDocuments({ rid: id, depth: 0, rev: true, deleted: { $ne: true }, rs: { $in: ['open', 'seen', 'doing', null] }, track: tk || null });
  const target = n === 0 ? latest || 1 : latest > n ? latest : pend ? n + 1 : n;
  const rounds = session.isAdmin ? res.rounds : res.rounds.filter((g) => !g.n || g.n <= n);
  return json(session, {
    rounds,
    latest: session.isAdmin ? latest : Math.min(latest, n),
    sent: n,
    target,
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
  const tk = trackParam(r, b.track); // 협업 요청의 함께하는 팀이면 결과물/<팀>/N차완성본 (12-10)
  const st = store();
  if ((Number(b.size) || 0) > st.WHOLE_MAX) return json(session, { big: true });
  await ensureRequestFolders(r.folder);
  const out = join(r.folder, OUT_DIR);
  const dir = tk ? join(out, tk, roundName(n)) : join(out, roundName(n));
  await st.mkdir(dir);
  let p = join(dir, uploadName(b.name));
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
