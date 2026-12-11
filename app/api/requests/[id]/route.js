import { after } from 'next/server';
import { getDb, nowIso } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { cleanRequest, cleanQuick, isInvalid, attachFiles, fileInfos, refReqsOk, removeRequestFiles, publicRequest, writeRequestDoc } from '@/lib/server/requests';
import { statusOf, stageOf, sentRound, pendingRevs, roundWord } from '@/lib/shared/model';
import { josa } from '@/lib/shared/josa';
import { editSay, editSummary } from '@/lib/shared/history';
import { pickFolder, ensureRequestFolders } from '@/lib/server/storage';
import { findPerson } from '@/lib/server/users';
import { logEvent, diffRequest } from '@/lib/server/events';
import { LEGACY } from '@/lib/shared/constants';
import { notifyTeam, notifyWorkers } from '@/lib/server/push';
import { recountRevs } from '@/lib/server/revs';
import { trackCtx } from '@/lib/server/track';
import { syncStores } from '@/lib/server/stores';

/* 수정 { action:'edit', data } · 철회 { action:'withdraw' } · 확정 { action:'confirm' } (12-10 예전 '확인 완료')
   본인 요청(ownerId) 또는 담당 팀만. 바뀐 항목은 진행 이력에 남고, 요청자가 고치면 실제 일하는 사람에게 알림(12-09)
   12-09 사용자: 요청자는 완료 전까지 언제든 고칠 수 있음(예전엔 작업이 시작되면 막혔음) */
export const PATCH = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  const db = await getDb();
  const r = await db.collection('requests').findOne({ _id: id });
  if (!r) return fail('not_found', '요청서를 찾을 수 없어요.', 404);
  const rv = await db.collection('reviews').findOne({ _id: id });
  const s = statusOf(r, rv);
  const body = await req.json().catch(() => ({}));
  const mine = !!r.ownerId && r.ownerId === session.uid;

  if (body.action === 'confirm') {
    /* 요청자 '확인 완료' = 완료 (12-02 사용자: "요청자가 완료를 했다는 건 그 결과를 확인했다는 것으로 간주")
       업무를 준 사람(요청자)만 — 요청자가 로그인할 수 없는 계정이면 담당 팀이 대신 누를 수 있음(기록에 '대신') */
    if (!mine) {
      const owner = r.ownerId ? await db.collection('users').findOne({ _id: r.ownerId }, { projection: { email: 1, pwHash: 1 } }) : null;
      if (!session.isAdmin || (owner?.email && owner?.pwHash)) return fail('forbidden', '확정은 업무를 요청한 사람이 눌러요. 요청자 화면의 ‘확인할 일’에 떠 있어요.', 403);
    }
    // 협업 요청(12-10)은 팀마다 확정 — body.track = 함께하는 팀 이름 (없으면 주 팀). 두 팀 모두 확정해야 요청 전체가 '완료'
    const c = trackCtx(r, rv, body.track);
    const T = c.R, ts = statusOf(T, c.RV);
    if (s === 'withdrawn' || ts === 'cancel') return fail('invalid', '철회 · 취소된 요청이에요.');
    if (T.confirmedAt) return fail('invalid', '이미 확정한 요청이에요.');
    // 12-09: 반영 전 수정 요청만 막음. 반영된 수정 요청(받은 시안에 들어간 것)은 확정과 함께 '확정'으로
    if (pendingRevs(T) > 0) return fail('invalid', `아직 반영 전인 수정 요청이 있어요. 고친 ${josa(roundWord(T), '이')} 오면 확인해 주세요.`);
    const round = sentRound(T);
    if (!round && !((T.revs?.done || 0) > 0) && ts !== 'done') return fail('invalid', `${josa(roundWord(T), '을')} 받은 뒤에 확정할 수 있어요.`);
    const now = nowIso();
    await db.collection('requests').updateOne({ _id: id }, { $set: { [c.P('confirmedAt')]: now, [c.P('confirmedRound')]: round, updatedAt: now } });
    const okd = await db.collection('posts').updateMany(
      { rid: id, depth: 0, rev: true, deleted: { $ne: true }, rs: 'done', ...c.postQ },
      { $set: { rs: 'ok', rsAt: now }, $push: { stateLog: { to: 'ok', by: session.uid, byName: session.label, at: now, auto: true } } },
    );
    if (okd.modifiedCount) await recountRevs(db, id, c.tk);
    const ev = await logEvent(db, id, 'confirm', session, { round, ...(mine ? {} : { proxy: true }), ...c.ev });
    // 담당 팀이 따로 '완료 처리'를 누르지 않아도 완료
    const from = LEGACY[c.RV?.status] || c.RV?.status || 'review';
    if (from !== 'done') {
      await db.collection('reviews').updateOne({ _id: id }, { $set: { [c.P('status')]: 'done', [c.P('updatedAt')]: now, ...(c.tk ? { updatedAt: now } : {}) } }, { upsert: true });
      await logEvent(db, id, 'review', session, { changes: [{ k: 'status', label: '상태', from, to: 'done', fromSt: stageOf(T, c.RV), toSt: 'done' }], auto: '요청자 확정 → 완료', ...c.ev });
    }
    const send = await notifyTeam(db, T, 'confirm', session.uid, { eventId: String(ev._id), from: session.label, round });
    if (send) after(send);
    after(() => writeRequestDoc(db, id));
    return json(session, { ok: true });
  }

  if (body.action === 'withdraw') {
    if (!mine) return fail('forbidden', '본인이 쓴 요청서만 철회할 수 있어요.', 403);
    if (!['review', 'hold'].includes(s)) return fail('forbidden', '작업을 시작하기 전(요청)이거나 보류일 때만 철회할 수 있어요.', 403);
    const now = nowIso();
    await db.collection('requests').updateOne({ _id: id }, { $set: { withdrawn: true, withdrawnAt: now, updatedAt: now } });
    const ev = await logEvent(db, id, 'withdraw', session);
    const send = await notifyTeam(db, r, 'withdraw', session.uid, { eventId: String(ev._id) });
    if (send) after(send);
    after(() => writeRequestDoc(db, id));
    return json(session, { ok: true });
  }

  if (body.action === 'edit') {
    if (s === 'withdrawn') return fail('forbidden', '철회된 요청서는 수정할 수 없어요.', 403);
    if (!session.isAdmin && !mine) return fail('forbidden', '이 요청서를 수정할 권한이 없어요. 본인이 쓴 요청서만 수정할 수 있어요.', 403);
    if (!session.isAdmin && s === 'done') return fail('forbidden', `완료된 요청이에요. 고칠 곳은 ‘${roundWord(r)}’ 탭의 [수정 요청하기]로, 추가 작업은 새 요청으로 남겨 주세요.`, 403);
    if (!session.isAdmin && s === 'cancel') return fail('forbidden', '취소된 요청이에요. 다시 진행하려면 새 요청으로 남겨 주세요.', 403);
    const input = { ...(body.data || {}) };
    if (!session.isAdmin) { input.dept = r.dept; input.name = r.name; } // 요청자 칸은 본인 그대로 (바꿀 수 있는 건 담당 팀만)
    if (r.kind !== 'quick') await syncStores(); // VMD '오프라인 매장' = 지금 운영 매장 (12-11)
    let d;
    try {
      d = r.kind === 'quick' ? cleanQuick(input, r) : cleanRequest(input, r);
      d.refFiles = await fileInfos(db, d.refFiles, { rid: id, uid: session.uid, isAdmin: session.isAdmin });
      if (d.refReqs?.length && JSON.stringify(d.refReqs) !== JSON.stringify(r.refReqs || [])) d.refReqs = await refReqsOk(db, d.refReqs); // 참고 프로젝트 — 바꿨을 때만 확인 (12-11)
    } catch (e) { if (isInvalid(e)) return fail('invalid', e.message); throw e; }
    const changes = diffRequest(r, d);
    const now = nowIso();
    const set = { ...d, updatedAt: now, ...(changes.length ? { editedAt: now, editedBy: session.uid, editedByTeam: !!(session.isAdmin && !mine) } : {}) };
    const unset = {};
    if (d.dept !== r.dept || d.name !== r.name) {
      const p = await findPerson(db, d.dept, d.name);
      if (p) set.ownerId = p._id; else unset.ownerId = '';
    }
    if (!r.folder) set.folder = await pickFolder(db, r); // 폴더 이름은 처음 접수 때 것을 유지 (제목을 고쳐도 바꾸지 않음)
    await db.collection('requests').updateOne({ _id: id }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
    const next = { ...r, ...set };
    if (unset.ownerId !== undefined) delete next.ownerId;
    if (set.folder) await ensureRequestFolders(set.folder);
    await attachFiles(db, next, session);
    if (changes.length) {
      const ev = await logEvent(db, id, 'edit', session, { changes });
      // 요청자가 고치면 실제 일하는 사람에게 — 담당 팀 계정이라도 자기가 요청한 업무를 고친 거면 보냄 (12-10 사용자: 마스터가 요청자인 요청을 고쳐도
      // 작업자에게 '어느 부분이 수정됐다'는 알림이 가야 함 — 예전엔 담당 팀 계정이 고치면 알림을 안 보냈음). 담당 팀이 남의 요청을 대신 고친 건 그대로 안 보냄
      if (!session.isAdmin || mine) {
        // '김바르미 과장님이 쿠폰 번호를 추가했어요.' (여러 칸이면 + '메인 타이틀 수정 · 쿠폰 번호 추가' 한 줄)
        const send = await notifyWorkers(db, next, rv, 'edit', session.uid, { eventId: String(ev._id), say: editSay(session.label, changes), what: changes.length > 1 ? editSummary(changes) : '' });
        if (send) after(send);
      }
    }
    after(() => writeRequestDoc(db, id));
    return json(session, { request: publicRequest(next, session.uid, session.isAdmin), changed: changes.length });
  }

  return fail('bad_action', '알 수 없는 요청이에요.');
});

/* 삭제 (담당 팀) — 첨부 파일·요청서는 지우고, 결과물이 있으면 드롭박스 폴더는 남김.
   진행 이력·수정 요청 기록은 지우지 않고 '삭제' 한 줄을 더 남김 (나중에 월간 집계에서 확인할 수 있게) */
export const DELETE = handle(async (req, { params }) => {
  const { id } = await params;
  const session = await getSession();
  if (!session.isAdmin) return fail('forbidden', '담당 팀만 삭제할 수 있어요.', 403);
  const db = await getDb();
  const r = await db.collection('requests').findOne({ _id: id });
  if (!r) return fail('not_found', '요청서를 찾을 수 없어요.', 404);
  await db.collection('requests').deleteOne({ _id: id });
  await db.collection('reviews').deleteOne({ _id: id });
  await logEvent(db, id, 'delete', session, { no: r.no, title: r.title, dept: r.dept, name: r.name, team: r.team });
  const { kept } = await removeRequestFiles(db, r);
  return json(session, { ok: true, keptFolder: kept });
});
