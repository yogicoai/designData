import { getDb } from '@/lib/server/db';
import { getSession, json, fail, handle } from '@/lib/server/auth';
import { aiEnabled, draftQuick } from '@/lib/server/ai';

export const maxDuration = 60;

/* 간단 요청 글 → AI 정리 { text, team?, due? } → { draft }
   로그인한 사람만 · 한 사람이 1시간에 30번까지(비용 보호) · 키(ANTHROPIC_API_KEY)가 없으면 503 no_ai */
const PER_HOUR = 30;
export const POST = handle(async (req) => {
  const session = await getSession();
  if (!aiEnabled()) return fail('no_ai', 'AI 정리 기능이 아직 켜져 있지 않아요.', 503);
  const b = await req.json().catch(() => ({}));
  const text = String(b.text || '').trim();
  if (text.length < 3) return fail('invalid', '무엇을 해 드릴지 조금 더 적어 주세요.');
  if (text.length > 3000) return fail('invalid', '글이 너무 길어요. 큰 일이면 프로젝트 요청으로 써 주세요.');
  const db = await getDb();
  const col = db.collection('ai_log');
  const used = await col.countDocuments({ uid: session.uid, at: { $gte: new Date(Date.now() - 3600_000) } });
  if (used >= PER_HOUR) return fail('limited', 'AI 정리는 1시간에 30번까지예요. 조금 뒤에 다시 해 주세요.', 429);
  await col.insertOne({ uid: session.uid, at: new Date(), kind: 'quick' });
  const out = await draftQuick({ text, team: String(b.team || ''), due: String(b.due || '') });
  if (out.error) return fail('ai_failed', out.error, 502);
  return json(session, out);
});
