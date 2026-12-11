import { after } from 'next/server';
import { getDb, nowIso } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { attachPostFiles, fileInfos, fileRefs, isInvalid, listResults, saveResultSummary, writeRequestDoc } from '@/lib/server/requests';
import { newPostId, MAX_POST_IMG } from '@/lib/server/posts';
import { cleanMarks, marksText } from '@/lib/shared/marks';
import { MAX_POST_FILES } from '@/lib/shared/files';
import { logEvent, clip } from '@/lib/server/events';
import { notifyOwner } from '@/lib/server/push';
import { statusOf, liveOf, sentRound, roundTitle } from '@/lib/shared/model';
import { bizDays } from '@/lib/shared/dates';
import { josa } from '@/lib/shared/josa';
import { safeRel } from '@/lib/server/storage';
import { recountRevs } from '@/lib/server/revs';
import { startOnDeliver } from '@/lib/server/stage';
import { trackCtx } from '@/lib/server/track';
import { trackR } from '@/lib/shared/track';

/* N차 시안 보내기 (2026-12-09 사용자: "1차 완성 → 확인이면 완료 / 1차 완성 → 수정 요청 → 수정본 → 수정 완료 → 완료" · 12-10 이름 정리)
   담당 팀이 '시안' 탭에 올려 둔 파일은 여기서 보내야 요청자에게 보이고 알림이 감 — 버튼은 늘 [N차 시안 보내기](개발팀 주 담당이면 'N차 결과').
   { text?, images?(캡처 id), files?([{id}] 그 밖의 파일), marks?(고친 곳 표시) } — 파일을 안 올린 사이트 수정 · 오류 수정은 캡처 · 글만 보내도 됨(예전 '완료 보고')
   보내면: 이번 차수(n = 보낸 차수 + 1, 올려 둔 차수가 더 크면 그 차수까지) 공개 · 반영 전 수정 요청은 모두 'n차 시안에 반영' ·
           글 한 줄(cat 'done', send: n) · 진행 기록 'send' · 요청자 알림 · 요청이면 '진행'(화면은 '검토') · 요청자 확인은 다시 받음
   협업 요청(12-10)은 팀마다 — { track: 함께하는 팀 이름 } 이면 그 팀의 시안(결과) · 수정 요청 · 상태. url = 확인할 주소(테스트 · 라이브 · 피그마 등, 선택) */
export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  if (!session.isAdmin) return fail('forbidden', '담당 팀만 보낼 수 있어요.', 403);
  const db = await getDb();
  const r = await db.collection('requests').findOne({ _id: id });
  if (!r) return fail('not_found', '요청서를 찾을 수 없어요.', 404);
  const rv = (await db.collection('reviews').findOne({ _id: id })) || {};
  const b = await req.json().catch(() => ({}));
  const c = trackCtx(r, rv, b.track);
  const T = c.R; // 이 팀만 떼어 본 요청
  const s = statusOf(r, rv);
  if (s === 'withdrawn' || statusOf(T, c.RV) === 'cancel') return fail('forbidden', '철회 · 취소된 요청이에요.', 403);
  const url = String(b.url ?? '').trim().slice(0, 2000);

  // 올려 둔 파일 — 이번에 보낼 차수
  const res = await listResults(r, c.tk);
  await saveResultSummary(db, r, res, session, c.tk);
  const fresh = (await db.collection('requests').findOne({ _id: id })) || r;
  const before = sentRound(c.split ? trackR(fresh, c.team) : fresh);
  const latest = Math.max(0, ...res.rounds.filter((g) => g.n && g.files.length).map((g) => g.n));
  const n = Math.max(before + 1, latest);
  if (b.n != null && Number(b.n) !== n) return fail('stale', `보낼 차수가 바뀌었어요(${roundTitle(n, T)}). 새로 고친 뒤 다시 눌러 주세요.`, 409);
  const groups = res.rounds.filter((g) => g.n && g.n > before && g.n <= n && g.files.length);
  const shownFiles = groups.reduce((t, g) => t + g.files.length, 0);
  const last = groups.find((g) => g.n === n) || groups[0];
  const imgs = (last?.files || []).filter((f) => f.image);

  // 글 · 캡처 · 고친 곳 표시 · 파일 (글 칸과 같은 규칙 — app/api/requests/[id]/posts)
  const dec = (v) => { try { return decodeURIComponent(v); } catch { return ''; } };
  const okSrc = (src) => /^\/api\/files\/[a-f0-9]{24}$/.test(src) || (src.startsWith(`/api/requests/${id}/results/file?p=`) && !!safeRel(dec(src.split('?p=')[1] || '')));
  const marks = cleanMarks(b.marks, okSrc);
  let files = [];
  try { files = await fileInfos(db, fileRefs(b.files).slice(0, MAX_POST_FILES), { uid: session.uid }); } catch (e) { if (isInvalid(e)) return fail('invalid', e.message); throw e; }
  const ids = [...new Set((Array.isArray(b.images) ? b.images : []).filter((x) => /^[a-f0-9]{24}$/.test(x)))].slice(0, MAX_POST_IMG);
  const typed = String(b.text ?? '').trim();
  if (!shownFiles && !typed && !ids.length && !files.length && !marks.length && !url) {
    return fail('invalid', `보낼 것이 없어요. ${josa(roundTitle(n, T), '을')} 올리거나, 확인할 주소를 적거나, 고친 화면을 캡처해 붙여 넣어 주세요.`);
  }
  const text = (typed || marksText(marks) || (shownFiles ? `${roundTitle(n, T)} 파일 ${shownFiles}개` : '') || (url ? `${roundTitle(n, T)} 확인할 주소를 보냈어요.` : '') || '고친 곳을 확인해 주세요.').slice(0, 5000);

  const now = nowIso();
  // 반영 전 수정 요청 → 'n차 시안에 반영'
  const fixed = await db.collection('posts').updateMany(
    { rid: id, depth: 0, rev: true, deleted: { $ne: true }, rs: { $in: ['open', 'seen', 'doing', null] }, ...c.postQ },
    { $set: { rs: 'done', rsAt: now, rsRound: n }, $push: { stateLog: { to: 'done', by: session.uid, byName: session.label, at: now, round: n, auto: true } } },
  );
  const revs = fixed.modifiedCount;
  if (revs) await recountRevs(db, id, c.tk);

  const put = new Set(await attachPostFiles(db, fresh, [...ids, ...files.map((f) => f.id)], session.uid));
  const images = ids.filter((x) => put.has(x));
  files = files.filter((f) => put.has(f.id));
  const ev = await logEvent(db, id, 'send', session, {
    n, files: shownFiles, ...(revs ? { revs } : {}), ...(marks.length ? { marks: marks.length } : {}), ...(images.length ? { images: images.length } : {}), ...(typed ? { text: clip(typed, 120) } : {}), ...(url ? { url: clip(url, 300) } : {}), ...c.ev,
  });
  const pid = newPostId();
  await db.collection('posts').insertOne({
    _id: pid, rid: id, root: pid, parent: '', depth: 0, cat: 'done', send: n, round: n, text,
    by: session.uid, byName: session.label, staff: session.staff, at: now, left: bizDays(liveOf(r, rv)),
    images, ...(files.length ? { files } : {}), tags: r.ownerId ? [r.ownerId] : [], ...(marks.length ? { marks } : {}),
    ...(revs ? { revs } : {}), ...(url ? { url } : {}), ...c.post, eventId: String(ev._id),
  });
  const sent = { n, at: now, by: session.uid, byName: session.label, files: shownFiles, thumbs: imgs.slice(0, 4).map((f) => f.p), images: imgs.length, ...(images.length ? { caps: images.slice(0, 4) } : {}), ...(url ? { url } : {}) };
  await db.collection('requests').updateOne({ _id: id }, {
    $set: { [c.P('sent')]: sent, [c.P('reported')]: { at: now, by: session.label }, 'posts.at': now, 'chat.last': { byName: session.label, text: clip(text, 80), at: now, cat: 'done', send: n, ...(c.split ? { team: c.team } : {}) }, updatedAt: now },
    $inc: { 'posts.count': 1, 'chat.n': 1 },
    $unset: { [c.P('confirmedAt')]: '', [c.P('confirmedRound')]: '' },
  });
  if (!r.withdrawn) await startOnDeliver(db, id, session, `${josa(roundTitle(n, T), '을')} 보내 ‘검토’로`, c.tk, c.ev);
  const send = await notifyOwner(db, T, 'send', session.uid, { eventId: String(ev._id), n, from: session.label, text: typed });
  if (send) after(send);
  after(() => writeRequestDoc(db, id));
  return json(session, { ok: true, n, revs, id: pid });
});
