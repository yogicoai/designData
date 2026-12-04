/* 알림 (2026-12-01) — 받는 사람마다 알림함(notices)에 한 줄 + 설치한 앱/브라우저로 윈도우 알림(웹 푸시).
   알림함 기록은 푸시를 안 켠 사람에게도 남고, 그 사람이 요청을 열면 '확인' 시각이 찍힌다 (lib/server/notices.js).
   보내는 일 (사용자 결정):
   - 새 요청 · 요청자 수정 · 철회 · 수정 요청  → 그 팀 담당 계정(users.staff = 요청의 팀, 마스터 포함)
   - 담당자 확인 · 상태 변경 · 완성본 올라옴  → 요청자(요청의 ownerId)
   - 전달 사항 게시글(태그)                  → 태그한 사람 (+ 요청자의 수정·보완 요청이면 담당 팀)
   - 댓글 · 대댓글                          → 그 글을 쓴 사람과 게시글 쓴 사람
   라우트 사용법: const send = await notifyTeam(...); if (send) after(send);  — 알림함 기록은 바로, 푸시는 응답 뒤에.
   필요한 환경변수: VAPID_PUBLIC_KEY · VAPID_PRIVATE_KEY (· VAPID_SUBJECT). 없으면 푸시만 건너뜀(알림함은 그대로).
   PUSH_DRYRUN=1 이면 푸시 대신 push_log 컬렉션에 적음(시험용). */
import crypto from 'node:crypto';
import webpush from 'web-push';
import { staffIds } from './users.js';
import { teamsOf, teamsLabel } from '../shared/constants.js';
import { addNotices } from './notices.js';
import { formOf } from '../shared/forms.js';
import { fmt } from '../shared/dates.js';
import { statusLabel } from '../shared/model.js';
import { josa } from '../shared/josa.js';
import { catLabel } from '../shared/posts.js';

const env = (k) => String(process.env[k] || '').trim().replace(/^["']|["']$/g, '');
export const vapidPublic = () => env('VAPID_PUBLIC_KEY');

let ready = null;
function setup() {
  if (ready !== null) return ready;
  const pub = vapidPublic(), priv = env('VAPID_PRIVATE_KEY');
  if (!pub || !priv) return (ready = false);
  try {
    webpush.setVapidDetails(env('VAPID_SUBJECT') || 'https://design-data-gamma.vercel.app', pub, priv);
    ready = true;
  } catch (e) {
    console.error('[push] VAPID 설정 오류', e?.message);
    ready = false;
  }
  return ready;
}

export const subId = (endpoint) => crypto.createHash('sha256').update(String(endpoint)).digest('base64url').slice(0, 32);

/* 이 기기를 이 계정의 알림 받을 곳으로 (같은 기기에서 다른 사람이 로그인하면 그 사람으로 바뀜) */
export async function saveSub(db, uid, sub, ua) {
  const endpoint = String(sub?.endpoint || '');
  const keys = { p256dh: String(sub?.keys?.p256dh || ''), auth: String(sub?.keys?.auth || '') };
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !keys.p256dh || !keys.auth) return false;
  const now = new Date().toISOString();
  await db.collection('push_subs').updateOne(
    { _id: subId(endpoint) },
    { $set: { uid, endpoint, keys, ua: String(ua || '').slice(0, 200), updatedAt: now }, $setOnInsert: { createdAt: now } },
    { upsert: true },
  );
  return true;
}
export const dropSub = (db, endpoint) => db.collection('push_subs').deleteOne({ _id: subId(endpoint) });

/* 계정들에게 푸시 — 받지 않는(만료된) 기기는 정리 */
export async function pushTo(db, uids, payload) {
  const ids = [...new Set((uids || []).filter(Boolean))];
  if (!ids.length) return 0;
  if (process.env.PUSH_DRYRUN === '1') {
    await db.collection('push_log').insertMany(ids.map((uid) => ({ uid, ...payload, at: new Date().toISOString() })));
    return ids.length;
  }
  if (!setup()) return 0;
  const subs = await db.collection('push_subs').find({ uid: { $in: ids } }).toArray();
  const body = JSON.stringify(payload);
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, body, { TTL: 60 * 60 * 24 * 3, urgency: 'high' });
      sent++;
    } catch (e) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await db.collection('push_subs').deleteOne({ _id: s._id }).catch(() => {});
      else console.error('[push] 보내기 실패', e?.statusCode || '', e?.body || e?.message);
    }
  }));
  return sent;
}

/* ---------- 알림 문구 ---------- */
const openUrl = (r) => `/?open=${encodeURIComponent(r._id)}`;
const cut = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

function message(r, kind, x) {
  const cfg = formOf(r.team);
  const who = `${r.name} · ${r.dept}`;
  const st = statusLabel(x.status);
  switch (kind) {
    case 'new': return { title: `${teamsOf(r).length > 1 ? '새 협업 요청' : '새 요청'} · ${teamsLabel(r) || r.team}`, body: `${r.title}\n${who} · ${cfg.live.short} ${fmt(r.live)}` };
    case 'edit': return { title: `요청 수정 · ${teamsLabel(r) || r.team}`, body: `${r.title}\n${who}${x.what ? ' · ' + x.what : ''}` };
    case 'withdraw': return { title: `요청 철회 · ${teamsLabel(r) || r.team}`, body: `${r.title}\n${who}` };
    case 'ack': return { title: `요청 확인 · ${r.title}`, body: `${x.from || '담당자'} 님이 요청을 확인했어요.${x.start ? ` 작업 시작 ${fmt(x.start)}` : ''}` };
    case 'status': return { title: `${st} · ${r.title}`, body: [`${r.team || '디자인'} 담당${x.who ? ' ' + x.who : ''} · 상태가 ${josa(st, '로')} 바뀌었어요`, x.note ? cut(x.note, 80) : ''].filter(Boolean).join('\n') };
    case 'results': return { title: `${x.round}차 완성본 · ${r.title}`, body: `${x.added > 0 ? `완성본 파일 ${x.added}개가` : '완성본이'} 올라왔어요. 눌러서 확인해 주세요.` };
    case 'post': return { title: `${catLabel(x.cat)} · ${r.title}`, body: `${x.from || ''}: ${cut(x.text, 80)}` };
    case 'rev': return { title: `수정 요청 ${x.n}번째 · ${x.label}`, body: `${r.title}\n${x.from || ''} · ${cut(x.text, 60)}` };
    case 'confirm': return { title: `확인 완료 · ${r.title}`, body: `${x.from || ''} 님이 ${x.round ? x.round + '차 완성본' : '결과'}을 확인했어요 — 완료됐어요.` };
    case 'progress': return { title: `진행 상황 · ${r.title}`, body: `${x.from || ''}: ${cut(x.text, 80)}${x.pct != null ? ` (${x.pct}%)` : ''}` };
    case 'comment': return { title: `댓글 · ${r.title}`, body: `${x.from || ''}: ${cut(x.text, 80)}` };
    default: return null;
  }
}

/* 받는 사람들에게: 알림함 기록(바로) + 푸시(돌려주는 함수를 응답 뒤에 실행) */
async function deliver(db, r, kind, to, extra) {
  // 로그인할 수 있는 계정(이메일 · 비밀번호 있음)에만 — 이메일 없는 명단 사람은 확인할 길이 없어 '확인 전'으로 남기 때문
  const want = [...new Set(to.filter(Boolean))];
  const ids = want.length ? (await db.collection('users').find({ _id: { $in: want }, email: { $type: 'string' }, pwHash: { $exists: true } }, { projection: { _id: 1 } }).toArray()).map((u) => u._id) : [];
  const p = message(r, kind, extra);
  if (!ids.length || !p) return null;
  await addNotices(db, ids, { rid: r._id, eventId: extra.eventId, kind, title: p.title, body: p.body });
  const payload = { ...p, tag: `${r._id}:${kind}`, url: openUrl(r), kind };
  return () => pushTo(db, ids, payload).catch((e) => console.error('[push]', e?.message));
}

/* 담당 팀에게: kind = new | edit | withdraw */
export async function notifyTeam(db, r, kind, actorUid, extra = {}) {
  try {
    const to = (await staffIds(db, teamsOf(r))).filter((id) => id !== actorUid); // 협업 요청이면 두 팀 모두
    return await deliver(db, r, kind, to, extra);
  } catch (e) {
    console.error('[notice] 팀 알림 실패', e?.message);
    return null;
  }
}

/* 요청자에게: kind = ack(담당자 확인) | status | progress | results */
export async function notifyOwner(db, r, kind, actorUid, extra = {}) {
  try {
    if (!r.ownerId || r.ownerId === actorUid) return null;
    return await deliver(db, r, kind, [r.ownerId], extra);
  } catch (e) {
    console.error('[notice] 요청자 알림 실패', e?.message);
    return null;
  }
}

/* 정한 사람들에게: kind = post | comment */
export async function notifyPeople(db, r, kind, uids, actorUid, extra = {}) {
  try {
    return await deliver(db, r, kind, (uids || []).filter((id) => id !== actorUid), extra);
  } catch (e) {
    console.error('[notice] 태그 알림 실패', e?.message);
    return null;
  }
}
