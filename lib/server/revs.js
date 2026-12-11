/* 수정 요청 단계 집계 (2026-12-02) — 요청 문서에 revs = { total, open(요청됨+확인함), doing(수정 중), done(반영 완료, 요청자 확인 전), ok(확인 완료), at(마지막으로 바뀐 때) }
   피드 카드·상세의 단계 막대와 '3건 중 2건 반영' 줄이 이걸 읽음. '재수정 요청됨'(again)은 새 수정 요청으로 이어져서 셈에서 뺌
   협업 요청(lib/shared/track.js)은 팀마다 — track = 함께하는 팀 이름이면 그 팀 글(posts.track)만 세어 tk.<팀>.revs 에, '' 이면 주 팀(track 없는 글) → revs */
export async function recountRevs(db, rid, track = '') {
  const list = await db.collection('posts').find({ rid, depth: 0, rev: true, deleted: { $ne: true }, track: track || null }, { projection: { rs: 1 } }).toArray();
  const c = { total: 0, open: 0, doing: 0, done: 0, ok: 0 };
  for (const p of list) {
    const k = p.rs || 'open';
    if (k === 'again') continue;
    c.total++;
    if (k === 'open' || k === 'seen') c.open++;
    else if (k === 'doing') c.doing++;
    else if (k === 'done') c.done++;
    else if (k === 'ok') c.ok++;
  }
  const now = new Date().toISOString();
  c.at = now; // 담당 팀이 손으로 바꾼 차례(진행/검토)보다 새로우면 그 손질은 풀림 — lib/shared/model.js turnOf
  await db.collection('requests').updateOne({ _id: rid }, { $set: { [track ? `tk.${track}.revs` : 'revs']: c, updatedAt: now } });
  return c;
}
