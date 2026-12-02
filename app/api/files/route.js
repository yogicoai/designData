import crypto from 'node:crypto';
import { after } from 'next/server';
import { getDb, nowIso } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { store, tempPath } from '@/lib/server/storage';
import { cleanupTemp } from '@/lib/server/requests';
import { IMG_TYPES } from '@/lib/shared/constants';
import { BLOCKED_MSG, blockedFile, cleanFileName } from '@/lib/shared/files';
import { kstToday } from '@/lib/shared/dates';

/* 파일 올리기 1단계: 자리 만들기 → { id, upload }
   upload.direct 면 브라우저가 upload.url(드롭박스 임시 업로드 주소)로 바로 올리고,
   아니면 /api/files/<id>/content 로 올린다. 그다음 /commit.
   어떤 확장자든(실행 파일만 빼고) · 용량 제한 없음 (12-02 사용자: "용량 자체가 큰 것도 있고 파일 확장자도 다양할 수 있어서").
   큰 파일(이 PC 64MB · 드롭박스 API 150MB 넘게)이나 직접 올리기가 막혔을 때는 upload.part 크기로 잘라 /part 로 차례대로 */
export const POST = handle(async (req) => {
  const session = await getSession();
  const b = await req.json().catch(() => ({}));
  const image = IMG_TYPES.includes(b.type);
  const role = ['plan', 'fb', 'res'].includes(b.role) ? b.role : 'ref'; // plan = 기획안 본문 이미지 · fb = 전달 사항 · ref = 요청서 첨부 · res = 큰 완성본(올라가면 결과물 폴더로 옮김)
  if (role === 'res' && !session.isAdmin) return fail('forbidden', '디자인팀만 결과물을 올릴 수 있어요.', 403);
  const name = cleanFileName(b.name, image ? 'image' : '파일');
  const size = Number(b.size);
  if (!(size > 0)) return fail('empty', '빈 파일은 올릴 수 없어요.');
  if (role === 'plan' && !image) return fail('bad_type', '기획안 본문에는 PNG, JPG, GIF, WEBP 이미지만 넣을 수 있어요.');
  if (role !== 'res' && blockedFile(name)) return fail('blocked', BLOCKED_MSG);
  const st = store();
  const type = image ? b.type : /^[\w.+-]{1,60}\/[\w.+-]{1,100}$/.test(String(b.type || '')) ? String(b.type) : 'application/octet-stream';
  const db = await getDb();
  const id = crypto.randomBytes(12).toString('hex');
  const path = tempPath(id, type, kstToday().slice(0, 7), name);
  await db.collection('files').insertOne({
    _id: id, name, type, size, role,
    storage: st.kind, path, by: session.uid, requestId: null, uploaded: false, createdAt: nowIso(),
  });
  let upload = { direct: false };
  if (size <= st.WHOLE_MAX) try { upload = await st.uploadTarget(path); } catch (e) { console.error('[files] 업로드 주소 실패', e?.message); }
  if (st.kind === 'dropbox' || size > st.WHOLE_MAX) upload = { ...upload, part: st.PART };
  after(() => cleanupTemp(db).catch(() => {}));
  return json(session, { id, upload });
});
