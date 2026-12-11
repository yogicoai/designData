import { after } from 'next/server';
import { getDb, nowIso } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { cleanRequest, cleanQuick, isInvalid, newIds, attachFiles, fileInfos, refReqsOk, publicRequest, writeRequestDoc } from '@/lib/server/requests';
import { pickFolder, ensureRequestFolders } from '@/lib/server/storage';
import { findPerson } from '@/lib/server/users';
import { logEvent } from '@/lib/server/events';
import { notifyTeam } from '@/lib/server/push';
import { bizDays } from '@/lib/shared/dates';
import { syncStores } from '@/lib/server/stores';

/* 요청서 제출 → 드롭박스에 <월>/<요청일>_<부서>_<프로젝트명>/요청사항 · 결과물/1차완성본 생성.
   요청자 = 로그인한 본인. 담당 팀 계정은 다른 사람 이름으로 '대신 등록'할 수 있음(말로 받은 요청을 데스크에 올릴 때) — 이력에 대신 등록으로 남음 */
export const POST = handle(async (req) => {
  const session = await getSession();
  const body = (await req.json().catch(() => null)) || {};
  if (!session.isAdmin) { body.dept = session.user.dept; body.name = session.label; }
  const db = await getDb();
  if (body.kind !== 'quick') await syncStores(); // VMD '오프라인 매장' = 지금 운영 매장 (12-11)
  let d;
  try {
    d = body.kind === 'quick' ? cleanQuick(body) : cleanRequest(body);
    d.refFiles = await fileInfos(db, d.refFiles, { uid: session.uid, isAdmin: session.isAdmin });
    if (d.refReqs?.length) d.refReqs = await refReqsOk(db, d.refReqs); // 참고 프로젝트 (12-11)
  } catch (e) { if (isInvalid(e)) return fail('invalid', e.message); throw e; }
  const self = d.dept === session.user.dept && d.name === session.label;
  const owner = self ? session.user : await findPerson(db, d.dept, d.name);
  const proxy = self ? null : { name: session.label, staff: session.staff };
  const { id, no, requestDate } = newIds();
  const now = nowIso();
  const doc = {
    _id: id, ...d, no,
    ...(owner ? { ownerId: owner._id } : {}),
    by: session.uid,
    ...(proxy ? { proxy } : {}),
    results: { round: 0, count: 0, at: now }, // 완성본이 올라오면 늘어남 → 이력·알림
    sent: { n: 0 }, // 담당 팀이 [보내기] · [수정 완료]를 누를 때마다 늘어남 → 요청자에게 보임 · 알림 (12-09)
    createdAt: now, requestDate, updatedAt: now,
  };
  doc.folder = await pickFolder(db, doc);
  await db.collection('requests').insertOne(doc);
  await ensureRequestFolders(doc.folder);
  await attachFiles(db, doc, session);
  // 접수 기록 — lead = 접수 시점에 라이브(오픈)까지 남은 영업일 = 작업 기간
  const ev = await logEvent(db, id, 'create', session, { team: d.team, ...(d.teams.length > 1 ? { teams: d.teams } : {}), live: d.live, ...(d.liveBy ? { liveBy: d.liveBy } : {}), draft: d.draft, lead: bizDays(d.live), ...(proxy ? { proxy: true, for: `${d.dept} ${d.name}` } : {}) });
  const send = await notifyTeam(db, doc, 'new', session.uid, { eventId: String(ev._id) });
  if (send) after(send);
  after(() => writeRequestDoc(db, id));
  return json(session, { request: publicRequest(doc, session.uid, session.isAdmin) });
});
