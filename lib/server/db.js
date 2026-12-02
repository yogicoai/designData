import { MongoClient } from 'mongodb';

/* 컬렉션
   requests  : 요청서 (_id = 요청 id, ownerId = 요청자 계정)
   reviews   : 담당 팀 처리 정보 (_id = 요청 id)
   users     : 본사 직원 계정 겸 요청자 명단 (2026-12-01, 예전 roster 대신)
   events    : 진행 이력 — 접수·수정·상태·결과물·수정 요청이 시각과 함께 쌓임(화면에서 고치거나 지울 수 없음)
   posts     : 전달 사항 — 요청 안의 항목별 게시글 · 댓글 · 대댓글 · 수정 기록 (수정·보완 요청 횟수 집계)
   push_subs : 알림 받을 기기 (계정별)
   notices   : 알림함 — 받는 사람마다 한 줄, readAt = 확인한 시각 (누가 언제 확인했는지)
   files     : 첨부 이미지 (_id = 24자리 16진수, 저장 위치는 path)
   roster    : (예전) 요청자 명단 — users 로 옮긴 뒤로는 읽지 않음 */

const g = globalThis;

export async function getDb() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    const e = new Error('MONGODB_URI 가 설정되지 않았어요.');
    e.code = 'no_db';
    throw e;
  }
  if (!g.__drqMongo) {
    const client = new MongoClient(uri, { maxPoolSize: 5 });
    g.__drqMongo = client.connect().then(async (c) => {
      const db = c.db(process.env.MONGODB_DB || 'designdesk');
      await Promise.all([
        db.collection('requests').createIndex({ updatedAt: -1 }),
        db.collection('reviews').createIndex({ updatedAt: -1 }),
        db.collection('files').createIndex({ requestId: 1 }),
        db.collection('login_fails').createIndex({ at: 1 }, { expireAfterSeconds: 3600 }),
        db.collection('users').createIndex({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } }),
        db.collection('users').createIndex({ staff: 1 }),
        db.collection('events').createIndex({ rid: 1, at: 1 }),
        db.collection('posts').createIndex({ rid: 1, at: 1 }),
        db.collection('push_subs').createIndex({ uid: 1 }),
        db.collection('notices').createIndex({ uid: 1, at: -1 }),
        db.collection('notices').createIndex({ uid: 1, readAt: 1 }),
        db.collection('notices').createIndex({ rid: 1 }),
        db.collection('ai_log').createIndex({ at: 1 }, { expireAfterSeconds: 86400 }),
      ]).catch(() => {});
      return db;
    });
    g.__drqMongo.catch(() => { g.__drqMongo = null; });
  }
  return g.__drqMongo;
}

export const nowIso = () => new Date().toISOString();

/* _id 를 id 로 바꿔 화면에 넘김 */
export const out = (doc) => {
  if (!doc) return doc;
  const { _id, ...rest } = doc;
  return { id: _id, ...rest };
};
